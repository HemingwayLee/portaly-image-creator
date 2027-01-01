import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text, update
from sqlalchemy.orm import Session

from app import jobs, models, schemas, studio
from app.claude import MODELS
from app.config import settings
from app.db import Base, engine, get_db

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Dev convenience: create tables on startup. Swap for Alembic migrations later.
    Base.metadata.create_all(bind=engine)
    if count := jobs.recover_interrupted():
        logger.warning("Marked %d answers interrupted by a restart as errors", count)
    yield
    await jobs.cancel_all()  # save partial answers of anything still running


app = FastAPI(title="portaly-image-creator API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(studio.router)

# Studio projects have a conversation too, but it belongs in their tab, not in the chat list.
_studio_conversations = select(models.Project.conversation_id)


def _get_conversation(db: Session, conversation_id: int) -> models.Conversation:
    conversation = db.get(models.Conversation, conversation_id)
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conversation


@app.get("/api/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "ok"}


@app.get("/api/models")
def list_models():
    return {"models": MODELS, "default": settings.claude_default_model}


@app.get("/api/prompts/history")
def prompt_history(limit: int = 200, db: Session = Depends(get_db)):
    """Recently sent prompts across all chats, newest first, for Up/Down recall in the composer."""
    stmt = (
        select(models.Turn.question)
        .where(models.Turn.conversation_id.not_in(_studio_conversations))
        .order_by(models.Turn.id.desc())
        .limit(min(max(limit, 1), 1000))
    )
    prompts: list[str] = []
    for question in db.scalars(stmt):
        if not prompts or prompts[-1] != question:  # drop consecutive repeats
            prompts.append(question)
    return prompts


@app.get("/api/conversations", response_model=list[schemas.ConversationRead])
def list_conversations(db: Session = Depends(get_db)):
    stmt = (
        select(models.Conversation)
        .where(models.Conversation.id.not_in(_studio_conversations))
        .order_by(models.Conversation.updated_at.desc())
    )
    return db.scalars(stmt).all()


@app.post("/api/conversations", response_model=schemas.ConversationRead, status_code=201)
def create_conversation(payload: schemas.ConversationCreate, db: Session = Depends(get_db)):
    conversation = models.Conversation(model=payload.model or settings.claude_default_model)
    db.add(conversation)
    db.commit()
    db.refresh(conversation)
    return conversation


@app.get("/api/conversations/{conversation_id}", response_model=schemas.ConversationDetail)
def get_conversation(conversation_id: int, db: Session = Depends(get_db)):
    return _get_conversation(db, conversation_id)


@app.patch("/api/conversations/{conversation_id}", response_model=schemas.ConversationRead)
def update_conversation(
    conversation_id: int, payload: schemas.ConversationUpdate, db: Session = Depends(get_db)
):
    conversation = _get_conversation(db, conversation_id)
    data = payload.model_dump(exclude_none=True)
    if data:
        # Setting updated_at to itself skips its onupdate, so renaming doesn't reorder the chat list.
        db.execute(
            update(models.Conversation)
            .where(models.Conversation.id == conversation_id)
            .values(**data, updated_at=models.Conversation.updated_at)
        )
        db.commit()
        db.refresh(conversation)
    return conversation


# Async because it cancels a background job on the event loop.
@app.delete("/api/conversations/{conversation_id}", status_code=204)
async def delete_conversation(conversation_id: int, db: Session = Depends(get_db)):
    conversation = _get_conversation(db, conversation_id)
    for turn in conversation.turns:  # stop an answer still being written; there's nowhere to save it
        if turn.status == "running":
            jobs.cancel(turn.id)
    db.delete(conversation)
    db.commit()


# Async because it starts a background job on the event loop.
@app.post("/api/conversations/{conversation_id}/messages")
async def send_message(conversation_id: int, payload: schemas.ChatRequest, db: Session = Depends(get_db)):
    """Ask a question in a chat and stream the answer. The first event is {"type": "turn", "turn_id"}."""
    conversation = _get_conversation(db, conversation_id)
    try:
        turn = jobs.start_turn(db, conversation, payload.content)
    except jobs.Busy as exc:
        raise HTTPException(409, str(exc)) from None
    return jobs.event_stream(turn.id)


@app.get("/api/turns/{turn_id}/stream")
def watch_turn(turn_id: int, db: Session = Depends(get_db)):
    """Watch an answer from its start: a running one live, a finished one as its saved copy."""
    if db.get(models.Turn, turn_id) is None:
        raise HTTPException(404, "Answer not found")
    return jobs.event_stream(turn_id)


@app.post("/api/turns/{turn_id}/cancel", status_code=202)
async def cancel_turn(turn_id: int, db: Session = Depends(get_db)):
    """Stop a running answer (the Stop button). The partial answer is saved as "stopped"."""
    turn = db.get(models.Turn, turn_id)
    if turn is None:
        raise HTTPException(404, "Answer not found")
    return {"stopping": jobs.cancel(turn_id), "status": turn.status}

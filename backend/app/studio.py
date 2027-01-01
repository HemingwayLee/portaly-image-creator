"""API for the Pixel Art and Donation Image tabs."""

from datetime import datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, StringConstraints, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import jobs, models, photos, schemas
from app.config import settings
from app.db import get_db
from app.studio_claude import check_photos, studio_runner
from app.studio_settings import merge

router = APIRouter(prefix="/api/projects")

Kind = Literal["pixel", "donation"]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class ProjectCreate(BaseModel):
    kind: Kind
    title: Title = "Untitled"
    settings: dict[str, Any] = {}


class ProjectUpdate(BaseModel):
    title: Title | None = None
    settings: dict[str, Any] = {}  # only the fields to change


class ProjectSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: str
    title: str
    updated_at: datetime


class ProjectRead(ProjectSummary):
    settings: dict[str, Any]


class ProjectDetail(ProjectRead):
    turns: list[schemas.TurnRead]


class StudioMessage(schemas.ChatRequest):
    preview: str | None = None  # the current preview as a data URL


def _get(db: Session, project_id: int, lock: bool = False) -> models.Project:
    project = db.get(models.Project, project_id, with_for_update=lock or None)
    if project is None:
        raise HTTPException(404, "Project not found")
    return project


def _merge(project_kind: str, current: dict, patch: dict) -> dict:
    try:
        return merge(project_kind, current, patch)
    except ValidationError as exc:
        first = exc.errors()[0]
        raise HTTPException(422, f"{'.'.join(map(str, first['loc']))}: {first['msg']}") from None


@router.get("", response_model=list[ProjectSummary])
def list_projects(kind: Kind, db: Session = Depends(get_db)):
    stmt = select(models.Project).where(models.Project.kind == kind).order_by(models.Project.updated_at.desc())
    return db.scalars(stmt).all()


@router.post("", response_model=ProjectRead, status_code=201)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db)):
    project = models.Project(
        kind=payload.kind,
        title=payload.title,
        settings=_merge(payload.kind, {}, payload.settings),
        conversation=models.Conversation(title=payload.title, model=settings.claude_default_model),
    )
    try:
        check_photos(project, payload.settings)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    db.add(project)
    db.commit()
    return project


@router.get("/{project_id}", response_model=ProjectDetail)
def get_project(project_id: int, db: Session = Depends(get_db)):
    project = _get(db, project_id)
    return {**ProjectRead.model_validate(project).model_dump(), "turns": project.conversation.turns}


@router.patch("/{project_id}", response_model=ProjectRead)
def update_project(project_id: int, payload: ProjectUpdate, db: Session = Depends(get_db)):
    project = _get(db, project_id, lock=True)
    try:
        check_photos(project, payload.settings)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    project.settings = _merge(project.kind, project.settings, payload.settings)
    if payload.title:
        project.title = payload.title
    db.commit()
    return project


# Async because it cancels a background job on the event loop.
@router.delete("/{project_id}", status_code=204)
async def delete_project(project_id: int, db: Session = Depends(get_db)):
    project = _get(db, project_id)
    for turn in project.conversation.turns:
        if turn.status == "running":
            jobs.cancel(turn.id)
    db.delete(project)  # takes its conversation and photo rows with it
    db.commit()
    photos.delete_all(project_id)


@router.post("/{project_id}/photos", status_code=201)
def upload_photo(project_id: int, file: UploadFile, db: Session = Depends(get_db)):
    _get(db, project_id)
    data = file.file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(413, f"Photos can be up to {settings.max_upload_bytes // 1024 // 1024} MB")
    try:
        cleaned, media_type = photos.clean(data)
    except photos.BadImage as exc:
        raise HTTPException(422, str(exc)) from None
    photo = models.Photo(project_id=project_id, media_type=media_type)
    db.add(photo)
    db.flush()
    photos.store(project_id, photo.id, cleaned)
    db.commit()
    return {"id": photo.id}


@router.get("/{project_id}/photos/{photo_id}")
def get_photo(project_id: int, photo_id: int, db: Session = Depends(get_db)):
    photo = db.get(models.Photo, photo_id)
    if photo is None or photo.project_id != project_id:
        raise HTTPException(404, "Photo not found")
    return FileResponse(
        photos.path(project_id, photo_id),
        media_type=photo.media_type,
        headers={"Cache-Control": "private, max-age=31536000, immutable"},
    )


# Async because it starts a background job on the event loop.
@router.post("/{project_id}/messages")
async def send_message(project_id: int, payload: StudioMessage, db: Session = Depends(get_db)):
    """Ask Claude to change the design and stream the answer, like a chat message."""
    project = _get(db, project_id)
    try:
        preview = photos.decode_data_url(payload.preview) if payload.preview else None
        turn = jobs.start_turn(
            db, project.conversation, payload.content, studio_runner(project.id, project.kind, preview)
        )
    except photos.BadImage as exc:
        raise HTTPException(422, str(exc)) from None
    except jobs.Busy as exc:
        raise HTTPException(409, str(exc)) from None
    return jobs.event_stream(turn.id)

# portaly-image-creator

Turns photos into pixel art and into images that ask for support, with Claude as art director. Also a chat GUI for
Claude Code. React + MUI frontend, FastAPI backend, PostgreSQL.

- **Pixel Art**: converts a photo with live controls, or has Claude redraw its subject as a game character.
- **Donation Image**: photos plus text in 繁體中文, 简体中文, English or 日本語, exported as 1:1, 9:16 and 16:9.
- **Chat**: a full Claude Code session.

The chat backend drives Claude Code through the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview),
so each chat is a real Claude Code session: it can read and edit files, run commands, and search the web
inside `./workspace`.

## Setup

```bash
cp .env.example .env          # then set ONE credential in it
docker compose -f docker-compose.dev.yml up --build
```

- **`CLAUDE_CODE_OAUTH_TOKEN`**: uses your Claude Pro/Max subscription. Create one with `claude setup-token`.
- **`ANTHROPIC_API_KEY`**: pay-as-you-go API billing. Per-reply cost is shown only in this mode.

Ports are the same inside and outside Docker:

| Service  | URL                          |
| -------- | ---------------------------- |
| Chat UI  | http://localhost:5682        |
| API      | http://localhost:8768/api    |
| API docs | http://localhost:8768/docs   |
| Postgres | localhost:5436 (app/app/app) |
| pgweb    | http://localhost:8084        |

## How it works

- `POST /api/conversations/{id}/messages` runs one Claude Code turn and streams it back as server-sent events
  (text deltas, tool calls, tool results, cost). Each question and answer is one row in `turns`.
- Each conversation keeps its Claude Code session id, and the next message resumes that session. Session
  transcripts live in the `claude-config` volume.
- Answers run as background jobs (`backend/app/jobs.py`): closing the page doesn't stop one, and reopening the
  chat shows it live. At most `MAX_CONCURRENT_TURNS` run at once. Stop keeps the partial reply.
- Tools are pre-approved, including Bash, which runs inside the backend container. The list is
  `claude_allowed_tools` in `backend/app/config.py`.
- There is no login, so don't expose these ports to a network you don't trust.

### Studio tabs

- A design is a settings object (`backend/app/studio_settings.py`). The browser draws it (`frontend/src/studio`), so
  the download matches the preview, and everything except asking Claude works without a credential.
- Claude gets the photos, the preview and the settings in each message, and can only change settings through the
  tools in `backend/app/studio_claude.py`. It has no files, shell or web in these tabs. The character is drawn by
  Claude as a grid of colored pixels; no image generation model is involved.
- Photos are stored in the `media` volume without their metadata, and sent to Anthropic only when you message
  Claude. Deleting a design deletes its photos, but Claude's session transcript, which includes photos it was shown,
  stays in the `claude-config` volume.

## Development

Both apps hot reload: edit files under `frontend/src` (Vite HMR) or `backend/app` (uvicorn `--reload`). A backend
reload stops any answer being written.

After changing dependencies (`package.json` or `requirements.txt`), rebuild with a fresh `node_modules` volume:

```bash
docker compose -f docker-compose.dev.yml up --build -V
```

Tables are created on startup, but changes to existing ones aren't migrated. Reset the database, photos
and Claude sessions with `docker compose -f docker-compose.dev.yml down -v`.

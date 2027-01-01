from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+psycopg://app:app@localhost:5436/app"
    cors_origins: list[str] = ["http://localhost:5682"]

    # Claude Code (Agent SDK) settings
    claude_workspace: str = "/workspace"
    claude_default_model: str = "claude-opus-5-6"
    claude_allowed_tools: list[str] = [
        "Read", "Write", "Edit", "Glob", "Grep", "Bash", "WebSearch", "WebFetch", "TodoWrite",
    ]
    # Largest single message accepted from the Claude Code CLI (SDK default is 1 MB).
    claude_max_buffer_bytes: int = 64 * 1024 * 1024
    # Tool output longer than this is cut off in the chat UI and database.
    tool_result_display_chars: int = 20_000

    # Answers run as background jobs; at most this many Claude Code processes run at once, the rest wait.
    max_concurrent_turns: int = 3

    # Photos uploaded in the studio tabs. Kept out of claude_workspace so the chat tab's Claude can't browse them.
    media_dir: str = "/media"
    max_upload_bytes: int = 30 * 1024 * 1024


settings = Settings()

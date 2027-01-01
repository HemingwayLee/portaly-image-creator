"""Uploaded photos: cleaned up, stored on disk, and prepared for Claude."""

import base64
import binascii
import io
import shutil
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener

from app.config import settings

register_heif_opener()  # iPhone photos

STORED_MAX_SIDE = 2048
CLAUDE_MAX_SIDE = 1024


class BadImage(Exception):
    """The file isn't an image we can read."""


def _open(data: bytes) -> Image.Image:
    try:
        image = Image.open(io.BytesIO(data))
        image.load()
        return ImageOps.exif_transpose(image)
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise BadImage("That file isn't an image this app can read") from exc


def _encode(image: Image.Image, max_side: int) -> tuple[bytes, str]:
    """PNG if the image has transparency, else JPEG. Only pixels are copied, so EXIF (location) is dropped."""
    has_alpha = "A" in image.getbands() or "transparency" in image.info
    image = image.convert("RGBA" if has_alpha else "RGB")
    if max(image.size) > max_side:
        image.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    clean = Image.new(image.mode, image.size)
    clean.paste(image)
    out = io.BytesIO()
    if has_alpha:
        clean.save(out, "PNG")
        return out.getvalue(), "image/png"
    clean.save(out, "JPEG", quality=92)
    return out.getvalue(), "image/jpeg"


def _project_dir(project_id: int) -> Path:
    return Path(settings.media_dir) / str(project_id)


def path(project_id: int, photo_id: int) -> Path:
    return _project_dir(project_id) / str(photo_id)


def clean(data: bytes) -> tuple[bytes, str]:
    return _encode(_open(data), STORED_MAX_SIDE)


def store(project_id: int, photo_id: int, data: bytes) -> None:
    target = path(project_id, photo_id)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)


def delete_all(project_id: int) -> None:
    shutil.rmtree(_project_dir(project_id), ignore_errors=True)


def image_block(data: bytes) -> dict:
    """An image as Claude message content."""
    encoded, media_type = _encode(_open(data), CLAUDE_MAX_SIDE)
    return {
        "type": "image",
        "source": {"type": "base64", "media_type": media_type, "data": base64.b64encode(encoded).decode()},
    }


def decode_data_url(url: str) -> bytes:
    try:
        return base64.b64decode(url.split(",", 1)[1], validate=True)
    except (IndexError, binascii.Error) as exc:
        raise BadImage("The preview isn't a valid image") from exc


def draw_sprite(palette: dict[str, str], rows: list[str]) -> bytes:
    """A sprite as an enlarged PNG on light gray, for Claude to check its drawing."""
    image = Image.new("RGB", (len(rows[0]), len(rows)), "#d8d8d8")
    for y, row in enumerate(rows):
        for x, key in enumerate(row):
            if key != ".":
                image.putpixel((x, y), tuple(bytes.fromhex(palette[key][1:])))
    scale = max(1, 640 // max(image.size))
    out = io.BytesIO()
    image.resize((image.width * scale, image.height * scale), Image.Resampling.NEAREST).save(out, "PNG")
    return out.getvalue()

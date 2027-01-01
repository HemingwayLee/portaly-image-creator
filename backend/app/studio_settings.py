"""The settings objects behind the two studio tabs.

A design is just its settings: the browser draws it, and both the controls and Claude change it by sending some of
these fields. The same models validate both and give Claude's tools their schemas.
"""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

Hex = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]
Unit = Annotated[float, Field(ge=0, le=1)]
Adjust = Annotated[int, Field(ge=-100, le=100)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Crop(Strict):
    x: Unit = Field(0.5, description="Horizontal position of the crop: 0 = left edge of the photo, 1 = right edge")
    y: Unit = Field(0.5, description="Vertical position of the crop: 0 = top, 1 = bottom")
    zoom: float = Field(1, ge=1, le=6, description="1 = the largest crop that fits; higher is closer")


class Sprite(Strict):
    """A character drawn by Claude: one letter per pixel, '.' is transparent."""

    palette: dict[Annotated[str, Field(min_length=1, max_length=1)], Hex]
    rows: list[str] = Field(min_length=8, max_length=64)


class PixelSettings(Strict):
    photo_id: int | None = None
    mode: Literal["convert", "character"] = Field(
        "convert", description="convert = the photo itself as pixel art; character = the sprite you drew"
    )
    aspect: Literal["1:1", "4:5", "9:16", "16:9"] = "1:1"
    crop: Crop = Crop()
    grid: int = Field(64, ge=16, le=256, description="Pixels along the longer side; lower is chunkier")
    palette: Literal["photo", "gameboy", "nes", "pico8", "grayscale", "sepia", "custom"] = Field(
        "photo", description="photo = picked from the photo, using `colors` colors"
    )
    custom_palette: list[Hex] = Field([], max_length=64, description="Used when palette is custom (2 or more)")
    colors: int = Field(16, ge=2, le=64)
    dither: Literal["none", "ordered", "diffusion"] = "none"
    dither_strength: Unit = 0.5
    outline: bool = Field(False, description="Dark outlines along strong edges")
    brightness: Adjust = 0
    contrast: Adjust = 0
    saturation: Adjust = 0
    background: Hex | Literal["transparent"] = Field("transparent", description="Behind the character")
    sprite: Sprite | None = None


class PlacedPhoto(Crop):
    id: int = Field(description="Photo id; only use ids you were shown")


Template = Literal["card", "overlay", "letter", "pixel"]


class Look(Strict):
    """What a proposed direction sets."""

    template: Template = Field(
        "card",
        description="card = photo beside or above the text; overlay = text over a full photo; "
        "letter = centered text with a round portrait; pixel = pixelated photo with a game dialog box",
    )
    headline: str = Field("", max_length=80)
    body: str = Field("", max_length=240)
    cta: str = Field("", max_length=30, description="Short text on the button")
    background: Hex = "#fff6ec"
    text: Hex = "#3b2a20"
    accent: Hex = "#c15f3c"


class Direction(Look):
    name: str = Field(max_length=40, description="Short name for this direction, in the user's language")


class DonationSettings(Look):
    photos: list[PlacedPhoto] = Field([], max_length=3)
    name: str = Field("", max_length=60, description="Signature or link, shown small")
    language: Literal["zh_TW", "zh_CN", "en", "ja_JP"] = "zh_TW"
    tone: Literal["warm", "playful", "sincere", "professional"] = "warm"
    purpose: str = Field("", max_length=500, description="What the support is for, in the user's words")
    directions: list[Direction] = Field([], max_length=3)


SETTINGS: dict[str, type[Strict]] = {"pixel": PixelSettings, "donation": DonationSettings}


def merge(kind: str, current: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    """`current` with the fields in `patch` replaced. Raises pydantic.ValidationError if the result is invalid."""
    return SETTINGS[kind].model_validate({**current, **patch}).model_dump()


def tool_schema(model: type[Strict], exclude: set[str]) -> dict[str, Any]:
    """JSON schema for a tool that changes some settings: nothing is required and defaults aren't mentioned,
    because a field left out keeps its current value."""
    schema = model.model_json_schema()
    schema["properties"] = {
        k: {a: b for a, b in v.items() if a != "default"}
        for k, v in schema["properties"].items()
        if k not in exclude
    }
    schema.pop("required", None)
    schema.pop("description", None)
    return schema

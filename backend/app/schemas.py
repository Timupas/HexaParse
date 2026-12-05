from datetime import datetime
from typing import Literal
import re

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ScanRequest(BaseModel):
    backdrop: str | None = Field(default=None, max_length=64)
    collection: str | None = Field(default=None, max_length=128)


class EntitlementsOut(BaseModel):
    plan: str
    scans_used: int
    scans_limit: int | None
    price_cap: int
    backdrop_filter: bool
    subscription_expires_at: datetime | None
    promo_enabled: bool


class LotOut(BaseModel):
    id: str
    gift_name: str
    gift_number: int | None
    backdrop: str | None
    price_stars: int
    floor_stars: int
    market_name: str
    buy_url: str | None
    image_url: str | None
    backdrop_image_url: str | None
    profit_percent: int
    is_locked: bool
    is_available: bool
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ScanResponse(BaseModel):
    lots: list[LotOut]
    entitlements: EntitlementsOut


class LotStatusRequest(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=3)

    @field_validator("ids")
    @classmethod
    def validate_ids(cls, values: list[str]) -> list[str]:
        if any(not value or len(value) > 128 for value in values):
            raise ValueError("lot ids must contain between 1 and 128 characters")
        if len(set(values)) != len(values):
            raise ValueError("lot ids must be unique")
        return values


class LotStatusOut(BaseModel):
    statuses: dict[str, bool]


class InvoiceRequest(BaseModel):
    plan: str = Field(pattern="^(lite|pro)$")


class SettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    language: Literal["ru", "en"] | None = None
    theme_preset: Literal["MONOCHROME", "VOID VIOLET", "TOXIC ACID", "CRIMSON", "SOLID", "CUSTOM"] | None = None
    solid_color: str | None = Field(default=None, pattern="^#[0-9A-Fa-f]{6}$")
    custom_theme: list[str] | None = Field(default=None, min_length=3, max_length=3)
    compact_mode: bool | None = None
    haptics: bool | None = None

    @field_validator("custom_theme")
    @classmethod
    def validate_custom_theme(cls, colors: list[str] | None) -> list[str] | None:
        if colors is not None and (
            len(colors) != 3 or any(re.fullmatch(r"#[0-9A-Fa-f]{6}", color) is None for color in colors)
        ):
            raise ValueError("custom_theme must contain exactly three hex colors")
        return colors


class SettingsOut(BaseModel):
    language: str
    theme_preset: str
    solid_color: str
    custom_theme: list[str] | None
    compact_mode: bool
    haptics: bool
    custom_theme_unlocked: bool


class PromoRequest(BaseModel):
    code: str = Field(min_length=1, max_length=32)


class PromoRedeemOut(BaseModel):
    status: Literal["redeemed"]
    plan: str
    expires_at: datetime

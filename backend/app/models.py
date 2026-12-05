from datetime import date, datetime, timezone

from sqlalchemy import BigInteger, Boolean, Date, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    username: Mapped[str | None] = mapped_column(String(64))
    first_name: Mapped[str | None] = mapped_column(String(128))
    plan: Mapped[str] = mapped_column(String(16), default="free", nullable=False)
    scans_used: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    scan_day: Mapped[date] = mapped_column(Date, default=lambda: utc_now().date(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    subscriptions: Mapped[list["Subscription"]] = relationship(back_populates="user")


class Subscription(Base):
    __tablename__ = "subscriptions"
    __table_args__ = (UniqueConstraint("telegram_payment_charge_id", name="uq_subscription_charge"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    plan: Mapped[str] = mapped_column(String(16), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    telegram_payment_charge_id: Mapped[str] = mapped_column(String(128), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    user: Mapped[User] = relationship(back_populates="subscriptions")


class NftLot(Base):
    __tablename__ = "nft_lots"

    id: Mapped[str] = mapped_column(String(128), primary_key=True)
    gift_name: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    gift_number: Mapped[int] = mapped_column(Integer, nullable=False)
    backdrop: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    price_stars: Mapped[int] = mapped_column(Integer, nullable=False)
    floor_stars: Mapped[int] = mapped_column(Integer, nullable=False)
    market_name: Mapped[str] = mapped_column(String(64), nullable=False)
    buy_url: Mapped[str] = mapped_column(String(512), nullable=False)
    image_url: Mapped[str | None] = mapped_column(String(1024))
    backdrop_image_url: Mapped[str | None] = mapped_column(String(1024))
    is_available: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False, index=True)


class ScanLog(Base):
    __tablename__ = "scan_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    backdrop: Mapped[str | None] = mapped_column(String(64))
    collection: Mapped[str | None] = mapped_column(String(128))
    scanned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)
    results_count: Mapped[int] = mapped_column(Integer, nullable=False)


class UserSettings(Base):
    __tablename__ = "user_settings"

    user_id: Mapped[int] = mapped_column(
        BigInteger,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    language: Mapped[str] = mapped_column(String(2), default="en", server_default="en", nullable=False)
    theme_preset: Mapped[str] = mapped_column(
        String(16),
        default="MONOCHROME",
        server_default="MONOCHROME",
        nullable=False,
    )
    solid_color: Mapped[str] = mapped_column(
        String(7),
        default="#030303",
        server_default="#030303",
        nullable=False,
    )
    custom_theme: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    compact_mode: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"), nullable=False)
    haptics: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )

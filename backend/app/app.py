import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from aiogram import Bot
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import authenticate_user
from app.bot.handlers import create_invoice_link
from app.bot.payments import PLAN_PRICES
from app.config import get_settings
from app.database import Base, engine, get_session
from app.models import NftLot, ScanLog, Subscription, User, UserSettings
from app.parser.worker import run_parser
from app.schemas import (
    EntitlementsOut,
    InvoiceRequest,
    LotStatusOut,
    LotStatusRequest,
    PromoRedeemOut,
    PromoRequest,
    ScanRequest,
    ScanResponse,
    SettingsOut,
    SettingsUpdate,
)
from app.services import PLAN_RULES, current_plan, entitlements


def setup_logging() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
        await connection.execute(
            text("ALTER TABLE nft_lots ADD COLUMN IF NOT EXISTS image_url VARCHAR(1024)")
        )
        await connection.execute(
            text("ALTER TABLE nft_lots ADD COLUMN IF NOT EXISTS backdrop_image_url VARCHAR(1024)")
        )
        await connection.execute(
            text("ALTER TABLE nft_lots ADD COLUMN IF NOT EXISTS is_available BOOLEAN NOT NULL DEFAULT TRUE")
        )
    stop_event = asyncio.Event()
    parser_task = asyncio.create_task(run_parser(stop_event), name="market-parser")
    yield
    stop_event.set()
    parser_task.cancel()
    try:
        await parser_task
    except asyncio.CancelledError:
        pass
    await engine.dispose()


settings = get_settings()
app = FastAPI(title="HexaParse API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Content-Type", "X-Telegram-Init-Data", "X-Dev-User-Id"],
)


async def available_lots(
    session: AsyncSession,
    plan: str,
    backdrop: str | None,
    collection: str | None,
    *,
    limit: int = 100,
    sort_by_profit: bool = False,
) -> list[dict[str, object]]:
    rules = PLAN_RULES[plan]
    if backdrop and not rules.backdrop_filter:
        raise HTTPException(status_code=403, detail="NFT backdrop filters require a paid subscription")
    now = datetime.now(timezone.utc)
    statement = select(NftLot).where(
        NftLot.is_available.is_(True),
        NftLot.price_stars < NftLot.floor_stars,
        NftLot.price_stars <= rules.price_cap,
        NftLot.updated_at >= now - timedelta(minutes=10),
    )
    if backdrop:
        normalized_backdrop = backdrop.removeprefix("BLACK / ").casefold()
        statement = statement.where(NftLot.backdrop.ilike(f"%{normalized_backdrop}%"))
    if collection:
        statement = statement.where(NftLot.gift_name.ilike(f"%{collection}%"))
    statement = statement.order_by(
        (
            (NftLot.floor_stars - NftLot.price_stars) * 1.0 / NftLot.price_stars
        ).desc()
        if sort_by_profit
        else NftLot.updated_at.desc()
    )
    market_lots = (await session.scalars(statement.limit(limit))).all()
    return [
        {
            "id": lot.id,
            "gift_name": lot.gift_name,
            "gift_number": lot.gift_number,
            "backdrop": lot.backdrop,
            "price_stars": lot.price_stars,
            "floor_stars": lot.floor_stars,
            "market_name": lot.market_name,
            "buy_url": lot.buy_url,
            "image_url": lot.image_url,
            "backdrop_image_url": lot.backdrop_image_url,
            "profit_percent": round((lot.floor_stars - lot.price_stars) / lot.price_stars * 100),
            "is_locked": False,
            "is_available": lot.is_available,
            "updated_at": lot.updated_at,
        }
        for lot in market_lots
    ]


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/me", response_model=EntitlementsOut)
async def get_me(
    user: User = Depends(authenticate_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    await session.refresh(user)
    return await entitlements(session, user)


async def settings_response(session: AsyncSession, user: User, settings_row: UserSettings) -> dict[str, object]:
    plan, _ = await current_plan(session, user)
    if settings_row.language not in {"ru", "en"}:
        settings_row.language = "en"
        await session.commit()
    return {
        "language": settings_row.language,
        "theme_preset": settings_row.theme_preset,
        "solid_color": settings_row.solid_color,
        "custom_theme": settings_row.custom_theme,
        "compact_mode": settings_row.compact_mode,
        "haptics": settings_row.haptics,
        "custom_theme_unlocked": plan in {"lite", "pro"},
    }


async def get_or_create_settings(session: AsyncSession, user: User) -> UserSettings:
    settings_row = await session.get(UserSettings, user.id)
    if settings_row is None:
        statement = insert(UserSettings).values(user_id=user.id).on_conflict_do_nothing(
            index_elements=[UserSettings.user_id]
        )
        await session.execute(statement)
        await session.commit()
        settings_row = await session.get(UserSettings, user.id)
        if settings_row is None:
            raise HTTPException(status_code=500, detail="Failed to initialize user settings")
    return settings_row


@app.get("/api/settings", response_model=SettingsOut)
async def get_user_settings(
    user: User = Depends(authenticate_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    settings_row = await get_or_create_settings(session, user)
    return await settings_response(session, user, settings_row)


@app.put("/api/settings", response_model=SettingsOut)
async def update_user_settings(
    request: SettingsUpdate,
    user: User = Depends(authenticate_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    fields = request.model_dump(exclude_unset=True)
    nullable_fields = {"language", "theme_preset", "solid_color", "compact_mode", "haptics"}
    if any(field in fields and fields[field] is None for field in nullable_fields):
        raise HTTPException(status_code=422, detail="Settings fields cannot be null")
    requests_custom_theme = (
        request.custom_theme is not None or request.theme_preset == "CUSTOM"
    )
    if requests_custom_theme:
        plan, _ = await current_plan(session, user)
        if plan not in {"lite", "pro"}:
            raise HTTPException(
                status_code=403,
                detail={
                    "status": "locked",
                    "message": "Custom themes require an active PRO LITE or HEXAPARSE PRO subscription.",
                },
            )

    settings_row = await get_or_create_settings(session, user)
    if "theme_preset" in fields and request.theme_preset not in {"CUSTOM", "SOLID"}:
        settings_row.custom_theme = None
    for field in ("language", "theme_preset", "solid_color", "custom_theme", "compact_mode", "haptics"):
        if field in fields:
            setattr(settings_row, field, fields[field])
    if request.custom_theme is not None:
        settings_row.theme_preset = "CUSTOM"
    await session.commit()
    await session.refresh(settings_row)
    return await settings_response(session, user, settings_row)


@app.post("/api/promo/redeem", response_model=PromoRedeemOut)
async def redeem_test_promo(
    request: PromoRequest,
    user: User = Depends(authenticate_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    if not settings.enable_test_promo or not settings.dev_mock_auth:
        raise HTTPException(status_code=403, detail="Test promo codes are disabled")
    if request.code.strip().upper() != settings.test_promo_code.strip().upper():
        raise HTTPException(status_code=400, detail="Invalid promo code")

    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=30)
    charge_id = f"PROMO:{settings.test_promo_code.strip().upper()}:{user.id}"
    existing = await session.scalar(
        select(Subscription).where(Subscription.telegram_payment_charge_id == charge_id)
    )
    if existing is None:
        existing = Subscription(
            user_id=user.id,
            plan="pro",
            starts_at=now,
            expires_at=expires_at,
            telegram_payment_charge_id=charge_id,
        )
        session.add(existing)
    else:
        existing.plan = "pro"
        existing.starts_at = now
        existing.expires_at = expires_at
    user.plan = "pro"
    await session.commit()
    return {"status": "redeemed", "plan": "pro", "expires_at": expires_at}


@app.get("/api/lots", response_model=ScanResponse)
async def get_lots(
    backdrop: str | None = Query(default=None, max_length=64),
    collection: str | None = Query(default=None, max_length=128),
    user: User = Depends(authenticate_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    await session.refresh(user)
    result_entitlements = await entitlements(session, user)
    return {
        "lots": await available_lots(session, str(result_entitlements["plan"]), backdrop, collection),
        "entitlements": result_entitlements,
    }


@app.post("/api/lots/status", response_model=LotStatusOut)
async def get_lot_statuses(
    request: LotStatusRequest,
    user: User = Depends(authenticate_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, dict[str, bool]]:
    rows = await session.execute(
        select(NftLot.id, NftLot.is_available).where(NftLot.id.in_(request.ids))
    )
    availability = {lot_id: is_available for lot_id, is_available in rows}
    return {
        "statuses": {
            lot_id: availability.get(lot_id, False)
            for lot_id in request.ids
        }
    }


@app.post("/api/scan", response_model=ScanResponse)
async def scan_market(
    request: ScanRequest,
    user: User = Depends(authenticate_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    locked_user = await session.scalar(select(User).where(User.id == user.id).with_for_update())
    if locked_user is None:
        raise HTTPException(status_code=401, detail="User session is no longer valid")
    await session.refresh(locked_user)
    result_entitlements = await entitlements(session, locked_user)
    rules = PLAN_RULES[str(result_entitlements["plan"])]
    if rules.scans_limit is not None and locked_user.scans_used >= rules.scans_limit:
        raise HTTPException(status_code=429, detail="Daily scan limit reached. Upgrade your plan or try again after 00:00 UTC.")

    locked_user.scans_used += 1
    lot_results = await available_lots(
        session,
        str(result_entitlements["plan"]),
        request.backdrop,
        request.collection,
        limit=3,
        sort_by_profit=str(result_entitlements["plan"]) == "pro",
    )
    session.add(
        ScanLog(
            user_id=locked_user.id,
            backdrop=request.backdrop,
            collection=request.collection,
            results_count=len(lot_results),
        )
    )
    await session.commit()
    result_entitlements["scans_used"] = locked_user.scans_used
    return {"lots": lot_results, "entitlements": result_entitlements}


@app.post("/api/create-invoice")
async def create_invoice(
    request: InvoiceRequest,
    user: User = Depends(authenticate_user),
) -> dict[str, str]:
    if not settings.bot_token:
        raise HTTPException(status_code=503, detail="Telegram Stars payments are unavailable: BOT_TOKEN is not configured")
    if request.plan not in PLAN_PRICES:
        raise HTTPException(status_code=422, detail="Unknown plan")
    bot = Bot(settings.bot_token)
    try:
        invoice_link = await create_invoice_link(bot, user.id, request.plan)
        return {"invoice_link": invoice_link}
    finally:
        await bot.session.close()


def main() -> None:
    import uvicorn

    setup_logging()
    uvicorn.run("app.app:app", host="0.0.0.0", port=8000, reload=False)


if __name__ == "__main__":
    main()

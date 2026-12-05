from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import SessionLocal
from app.models import Subscription, User

PLAN_PRICES = {"lite": 99, "pro": 299}


def parse_invoice_payload(payload: str) -> tuple[int, str] | None:
    parts = payload.split(":")
    if len(parts) != 3 or parts[0] != "hexaparse":
        return None
    try:
        user_id = int(parts[1])
    except ValueError:
        return None
    plan = parts[2].split(".", 1)[0]
    return (user_id, plan) if plan in PLAN_PRICES else None


async def activate_subscription(
    user_id: int,
    plan: str,
    payment_charge_id: str,
    session: AsyncSession | None = None,
) -> None:
    if plan not in PLAN_PRICES:
        raise ValueError("Unknown subscription plan")
    if session is None:
        async with SessionLocal() as owned_session:
            await activate_subscription(user_id, plan, payment_charge_id, owned_session)
            return

    existing = await session.scalar(
        select(Subscription).where(Subscription.telegram_payment_charge_id == payment_charge_id)
    )
    if existing:
        return
    user = await session.get(User, user_id)
    if user is None:
        user = User(id=user_id)
        session.add(user)
        await session.flush()
    now = datetime.now(timezone.utc)
    current_expiry = await session.scalar(
        select(Subscription.expires_at)
        .where(Subscription.user_id == user_id, Subscription.expires_at > now)
        .order_by(Subscription.expires_at.desc())
        .limit(1)
    )
    start = current_expiry or now
    session.add(
        Subscription(
            user_id=user_id,
            plan=plan,
            starts_at=start,
            expires_at=start + timedelta(days=30),
            telegram_payment_charge_id=payment_charge_id,
        )
    )
    await session.flush()
    user.plan = plan
    await session.commit()

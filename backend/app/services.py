from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import case, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models import Subscription, User


@dataclass(frozen=True)
class PlanRules:
    scans_limit: int | None
    price_cap: int
    backdrop_filter: bool


PLAN_RULES = {
    "free": PlanRules(scans_limit=3, price_cap=300, backdrop_filter=False),
    "lite": PlanRules(scans_limit=30, price_cap=2_000, backdrop_filter=True),
    "pro": PlanRules(scans_limit=None, price_cap=50_000, backdrop_filter=True),
}


async def current_plan(session: AsyncSession, user: User) -> tuple[str, datetime | None]:
    now = datetime.now(timezone.utc)
    subscription = await session.scalar(
        select(Subscription)
        .where(Subscription.user_id == user.id, Subscription.expires_at > now)
        .order_by(case((Subscription.plan == "pro", 2), else_=1).desc(), Subscription.expires_at.desc())
        .limit(1)
    )
    return (subscription.plan, subscription.expires_at) if subscription else ("free", None)


async def entitlements(session: AsyncSession, user: User) -> dict[str, object]:
    today = datetime.now(timezone.utc).date()
    if user.scan_day != today:
        user.scan_day = today
        user.scans_used = 0
        await session.flush()
    plan, expires_at = await current_plan(session, user)
    rules = PLAN_RULES[plan]
    return {
        "plan": plan,
        "scans_used": user.scans_used,
        "scans_limit": rules.scans_limit,
        "price_cap": rules.price_cap,
        "backdrop_filter": rules.backdrop_filter,
        "subscription_expires_at": expires_at,
        "promo_enabled": get_settings().enable_test_promo and get_settings().dev_mock_auth,
    }

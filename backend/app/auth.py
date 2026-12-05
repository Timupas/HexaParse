import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl

from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.database import get_session
from app.models import User


async def authenticate_user(
    init_data: str = Header(default="", alias="X-Telegram-Init-Data"),
    dev_user_id: str = Header(default="", alias="X-Dev-User-Id"),
    session: AsyncSession = Depends(get_session),
) -> User:
    settings = get_settings()
    user_data: dict[str, object]

    if settings.dev_mock_auth and dev_user_id.isdigit():
        user_id = int(dev_user_id)
        user_data = {"id": user_id, "first_name": "Local", "username": "dev_mock"}
    else:
        if not settings.bot_token or not init_data:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Valid Telegram initData is required")
        try:
            values = dict(parse_qsl(init_data, keep_blank_values=True))
            received_hash = values.pop("hash")
            auth_date = int(values["auth_date"])
            user_data = json.loads(values["user"])
            check_string = "\n".join(f"{key}={value}" for key, value in sorted(values.items()))
        except (KeyError, ValueError, TypeError, json.JSONDecodeError):
            raise HTTPException(status_code=401, detail="Malformed Telegram initData") from None

        secret_key = hmac.new(b"WebAppData", settings.bot_token.encode(), hashlib.sha256).digest()
        expected_hash = hmac.new(secret_key, check_string.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected_hash, received_hash):
            raise HTTPException(status_code=401, detail="Invalid Telegram initData signature")
        if time.time() - auth_date > settings.telegram_init_data_max_age_seconds or auth_date > time.time() + 60:
            raise HTTPException(status_code=401, detail="Telegram initData has expired")
        try:
            user_id = int(user_data["id"])
        except (KeyError, ValueError, TypeError):
            raise HTTPException(status_code=401, detail="Telegram user ID is missing") from None

    user = await session.get(User, user_id)
    if user is None:
        statement = insert(User).values(
            id=user_id,
            username=user_data.get("username"),
            first_name=user_data.get("first_name"),
        ).on_conflict_do_nothing(index_elements=[User.id])
        await session.execute(statement)
        await session.commit()
        user = await session.get(User, user_id)
        if user is None:
            raise HTTPException(status_code=500, detail="Failed to initialize user account")
    return user

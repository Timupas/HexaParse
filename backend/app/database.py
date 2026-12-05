from collections.abc import AsyncIterator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.config import get_settings


class Base(DeclarativeBase):
    pass


def normalize_database_url(database_url: str) -> tuple[str, dict[str, object]]:
    """Normalize hosted PostgreSQL URLs and move SSL mode into asyncpg connect args."""
    parts = urlsplit(database_url)
    if parts.scheme not in {"postgresql", "postgresql+asyncpg"}:
        raise ValueError("DATABASE_URL must use postgresql:// or postgresql+asyncpg://")

    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    ssl_mode = query.pop("sslmode", None)
    query.pop("ssl", None)
    normalized_query = urlencode(query)
    normalized = urlunsplit(
        ("postgresql+asyncpg", parts.netloc, parts.path, normalized_query, parts.fragment)
    )
    connect_args: dict[str, object] = {}
    remote_host = (parts.hostname or "").lower() not in {"localhost", "127.0.0.1", "::1"}
    if (ssl_mode and ssl_mode.lower() not in {"disable", "allow", "prefer"}) or (ssl_mode is None and remote_host):
        connect_args["ssl"] = "require" if ssl_mode is None or ssl_mode.lower() == "require" else True
    return normalized, connect_args


DATABASE_URL, CONNECT_ARGS = normalize_database_url(get_settings().database_url)
engine = create_async_engine(DATABASE_URL, pool_pre_ping=True, connect_args=CONNECT_ARGS)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session

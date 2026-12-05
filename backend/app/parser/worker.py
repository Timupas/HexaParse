import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, update
from sqlalchemy.dialects.postgresql import insert

from app.config import get_settings
from app.database import SessionLocal
from app.models import NftLot
from app.parser.base import BaseMarketParser
from app.parser.http_market import HttpMarketParser
from app.parser.mock import MockMarketParser

logger = logging.getLogger(__name__)


def get_parser() -> BaseMarketParser:
    return MockMarketParser() if get_settings().use_mock_feed else HttpMarketParser()


async def run_parser(stop_event: asyncio.Event) -> None:
    settings = get_settings()
    parser = get_parser()
    cycles = 0
    while not stop_event.is_set():
        try:
            lots = await parser.fetch_lots()
            async with SessionLocal() as session:
                if lots:
                    lot_ids = [lot.id for lot in lots]
                    await session.execute(
                        update(NftLot)
                        .where(NftLot.is_available.is_(True), NftLot.id.not_in(lot_ids))
                        .values(is_available=False)
                    )
                    rows = [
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
                            "is_available": True,
                            "updated_at": lot.updated_at,
                        }
                        for lot in lots
                    ]
                    statement = insert(NftLot).values(rows)
                    statement = statement.on_conflict_do_update(
                        index_elements=[NftLot.id],
                        set_={key: getattr(statement.excluded, key) for key in rows[0] if key != "id"},
                    )
                    await session.execute(statement)
                else:
                    await session.execute(
                        update(NftLot)
                        .where(NftLot.is_available.is_(True))
                        .values(is_available=False)
                    )
                cycles += 1
                if cycles % 100 == 0:
                    await session.execute(
                        delete(NftLot).where(
                            NftLot.updated_at < datetime.now(timezone.utc) - timedelta(days=1)
                        )
                    )
                await session.commit()
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Market parser cycle failed")
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=max(1, settings.parser_interval_seconds))
        except TimeoutError:
            pass

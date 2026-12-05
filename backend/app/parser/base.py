from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class MarketLot:
    id: str
    gift_name: str
    gift_number: int
    backdrop: str
    price_stars: int
    floor_stars: int
    market_name: str
    buy_url: str
    updated_at: datetime
    image_url: str | None = None
    backdrop_image_url: str | None = None


class BaseMarketParser(ABC):
    @abstractmethod
    async def fetch_lots(self) -> list[MarketLot]:
        """Return validated current listings from a market source."""

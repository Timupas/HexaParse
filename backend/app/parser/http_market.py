from datetime import datetime, timezone
from urllib.parse import urlparse

import httpx

from app.config import get_settings
from app.parser.base import BaseMarketParser, MarketLot


class HttpMarketParser(BaseMarketParser):
    """Adapter for a configured market-data API returning a JSON array of gift listings."""

    @staticmethod
    def _optional_image_url(item: dict[str, object], key: str) -> str | None:
        value = item.get(key)
        if value is None:
            return None
        if not isinstance(value, str) or len(value) > 1024:
            raise ValueError(f"{key} must be an HTTPS URL no longer than 1024 characters")
        parsed_url = urlparse(value)
        if parsed_url.scheme != "https" or not parsed_url.netloc or parsed_url.username or parsed_url.password:
            raise ValueError(f"{key} must be an HTTPS URL without embedded credentials")
        return value

    async def fetch_lots(self) -> list[MarketLot]:
        settings = get_settings()
        if not settings.market_api_url:
            raise RuntimeError("MARKET_API_URL is required when USE_MOCK_FEED=false")
        if urlparse(settings.market_api_url).scheme != "https":
            raise ValueError("MARKET_API_URL must use HTTPS")
        headers = {"Authorization": f"Bearer {settings.market_api_token}"} if settings.market_api_token else {}
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.get(settings.market_api_url, headers=headers)
            response.raise_for_status()
            payload = response.json()
        if not isinstance(payload, list):
            raise ValueError("Market API must return a JSON array")

        lots: list[MarketLot] = []
        for item in payload:
            if not isinstance(item, dict):
                raise ValueError("Market API listing must be a JSON object")
            required = {"id", "gift_name", "gift_number", "backdrop", "price_stars", "floor_stars", "market_name", "buy_url"}
            if not required.issubset(item):
                raise ValueError("Market API listing is missing required fields")
            price = int(item["price_stars"])
            floor = int(item["floor_stars"])
            if price <= 0 or floor <= price:
                continue
            buy_url = str(item["buy_url"])
            parsed_url = urlparse(buy_url)
            if parsed_url.scheme != "https" or parsed_url.netloc not in {"t.me", "telegram.me"}:
                raise ValueError("Market API buy_url must be an HTTPS Telegram link")
            lots.append(
                MarketLot(
                    id=str(item["id"])[:128],
                    gift_name=str(item["gift_name"])[:128],
                    gift_number=int(item["gift_number"]),
                    backdrop=str(item["backdrop"])[:64],
                    price_stars=price,
                    floor_stars=floor,
                    market_name=str(item["market_name"])[:64],
                    buy_url=buy_url[:512],
                    updated_at=datetime.now(timezone.utc),
                    image_url=self._optional_image_url(item, "image_url"),
                    backdrop_image_url=self._optional_image_url(item, "backdrop_image_url"),
                )
            )
        return lots

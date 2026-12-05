import random
from datetime import datetime, timezone

from app.parser.base import BaseMarketParser, MarketLot


class MockMarketParser(BaseMarketParser):
    """Generates plausible under-floor Telegram gift listings for local/demo environments."""

    gifts = [
        ("PlushPepe", "Plush Pepe", 1_850, ["Onyx Black", "Mint", "Gold"]),
        ("MagicPotion", "Magic Potion", 2_400, ["Purple", "Crimson", "Onyx Black"]),
        ("VintageCigar", "Vintage Cigar", 18_000, ["Gold", "Onyx Black", "Mint"]),
        ("HeartLocket", "Heart Locket", 460, ["Crimson", "Purple", "Gold"]),
        ("PerfumeBottle", "Perfume Bottle", 760, ["Mint", "Purple", "Onyx Black"]),
        ("DurovsCap", "Durov's Cap", 75_000, ["Onyx Black", "Gold", "Crimson"]),
        ("JellyBunny", "Jelly Bunny", 320, ["Mint", "Crimson", "Purple"]),
    ]

    def __init__(self) -> None:
        randomizer = random.SystemRandom()
        self.offers = [
            (slug, name, floor, randomizer.randint(100, 99_999), randomizer.choice(backdrops))
            for slug, name, floor, backdrops in self.gifts
        ]

    async def fetch_lots(self) -> list[MarketLot]:
        now = datetime.now(timezone.utc)
        randomizer = random.SystemRandom()
        lots: list[MarketLot] = []
        for slug, name, floor, number, backdrop in self.offers:
            price = max(50, int(floor * randomizer.uniform(0.58, 0.94)))
            lots.append(
                MarketLot(
                    id=f"mock-{slug.lower()}-{number}",
                    gift_name=name,
                    gift_number=number,
                    backdrop=backdrop,
                    price_stars=price,
                    floor_stars=floor,
                    market_name="Telegram Gifts",
                    buy_url=f"https://t.me/nft/{slug}-{number}",
                    updated_at=now,
                )
            )
        return lots

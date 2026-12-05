import asyncio
import logging

from aiogram import Bot, Dispatcher

from app.app import setup_logging
from app.bot.handlers import router
from app.config import get_settings


async def main() -> None:
    settings = get_settings()
    if not settings.bot_token:
        raise RuntimeError("BOT_TOKEN is required to run the Telegram bot")
    bot = Bot(settings.bot_token)
    dispatcher = Dispatcher()
    dispatcher.include_router(router)
    await dispatcher.start_polling(bot)


if __name__ == "__main__":
    setup_logging()
    logging.getLogger(__name__).info("Starting HexaParse Telegram bot")
    asyncio.run(main())

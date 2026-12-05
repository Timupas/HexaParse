from aiogram import Bot, F, Router
from aiogram.filters import CommandStart
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, LabeledPrice, Message, PreCheckoutQuery, WebAppInfo

from app.bot.payments import PLAN_PRICES, activate_subscription, parse_invoice_payload
from app.config import get_settings

router = Router()


@router.message(CommandStart())
async def start_handler(message: Message) -> None:
    settings = get_settings()
    if not settings.mini_app_url.startswith("https://"):
        await message.answer("HexaParse Mini App needs an HTTPS URL. Configure MINI_APP_URL and try again.")
        return
    keyboard = InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="OPEN HEXAPARSE", web_app=WebAppInfo(url=settings.mini_app_url))]
        ]
    )
    await message.answer(
        "HEXAPARSE\n\nTelegram gift market intelligence.\nFind below-floor listings and track your scans in one terminal.",
        reply_markup=keyboard,
    )


@router.pre_checkout_query()
async def pre_checkout_handler(query: PreCheckoutQuery) -> None:
    parsed = parse_invoice_payload(query.invoice_payload)
    if parsed is None:
        await query.answer(ok=False, error_message="Invalid HexaParse invoice.")
        return
    user_id, plan = parsed
    expected_price = PLAN_PRICES[plan]
    if query.from_user.id != user_id or query.currency != "XTR" or query.total_amount != expected_price:
        await query.answer(ok=False, error_message="Invoice details do not match this account.")
        return
    await query.answer(ok=True)


@router.message(F.successful_payment)
async def successful_payment_handler(message: Message) -> None:
    payment = message.successful_payment
    if payment is None:
        return
    parsed = parse_invoice_payload(payment.invoice_payload)
    if parsed is None:
        await message.answer("Payment received, but the subscription invoice could not be verified. Contact support.")
        return
    user_id, plan = parsed
    if (
        message.from_user is None
        or message.from_user.id != user_id
        or payment.currency != "XTR"
        or payment.total_amount != PLAN_PRICES[plan]
    ):
        await message.answer("Payment received, but invoice verification failed. Contact support.")
        return
    await activate_subscription(user_id, plan, payment.telegram_payment_charge_id)
    await message.answer(f"HEXAPARSE {plan.upper()} activated for 30 days. Open the Mini App to continue.")


async def create_invoice_link(bot: Bot, user_id: int, plan: str) -> str:
    if plan not in PLAN_PRICES:
        raise ValueError("Unknown subscription plan")
    payload = f"hexaparse:{user_id}:{plan}"
    return await bot.create_invoice_link(
        title=f"HexaParse {plan.upper()}",
        description="30 days of Telegram gift market scanning",
        payload=payload,
        currency="XTR",
        prices=[LabeledPrice(label=f"HexaParse {plan.upper()} - 30 days", amount=PLAN_PRICES[plan])],
    )

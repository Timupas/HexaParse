# HexaParse

HexaParse is an MVP Telegram Mini App and bot for monitoring below-floor Telegram gift listings. It includes a realistic **mock feed** for local development and an HTTP adapter for connecting a market-data provider. There is no supported public endpoint shared by all Telegram gift marketplaces, so the mock feed is enabled by default; configure a provider before presenting the data as live market data.

## Project layout

```text
HexaParse/
├── frontend/                 # React 18 + TypeScript + Vite + Tailwind
│   ├── public/fonts/         # Benzin Regular and Bold TTF assets
│   ├── public/img/           # Mini App logo
│   └── src/{components,lib}/
├── backend/                  # FastAPI + Aiogram 3 + async SQLAlchemy
│   ├── app/{bot,parser}/
│   ├── .env                  # Create from .env.example; do not commit secrets
│   └── schema.sql
└── img/                      # Existing source logo
```

## Requirements

- Node.js 20.19+ or 22.12+
- Python 3.11+
- A PostgreSQL database hosted by Supabase or Neon (no local MySQL/XAMPP)
- A Telegram bot token from [@BotFather](https://t.me/BotFather)
- An HTTPS URL for the deployed Mini App to use Telegram Web Apps and Stars invoices

## 1. Configure hosted PostgreSQL

1. Create a free PostgreSQL project in Supabase or Neon.
2. Copy its connection string from the database/connect panel. For Supabase, use the direct or session-pooler URL and the SSL-enabled connection string. For Neon, use the pooled URL if deploying serverless.
3. Create `backend/.env` from `backend/.env.example` and set `DATABASE_URL`, for example:

   ```dotenv
   DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require
   ```

   The backend normalizes `postgresql://` and `postgresql+asyncpg://` URLs and passes hosted SSL settings through to asyncpg. URL-encode special characters in the database password.
4. On API startup, SQLAlchemy creates the four MVP tables. Alternatively, paste `backend/schema.sql` into the Supabase SQL Editor or Neon SQL Editor. The tables are available in the provider's table browser.

## 2. Run the backend

In PowerShell:

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
# Edit .env and set DATABASE_URL, BOT_TOKEN, and MINI_APP_URL.
uvicorn app.app:app --reload --host 0.0.0.0 --port 8000
```

For local browser-only development, keep `DEV_MOCK_AUTH=true` in the local `.env`. The frontend sends a fixed development ID only when running under Vite without Telegram `initData`; this bypass is **not authentication** and must be disabled before exposing the API publicly. In deployment use `DEV_MOCK_AUTH=false` and a bot token so every API request is authenticated against Telegram's signed Web App `initData`.

The parser worker runs every five seconds as part of the API process. `USE_MOCK_FEED=true` supplies demo listings across multiple price ranges/backdrops, including Onyx Black. For real data, set `USE_MOCK_FEED=false`, `MARKET_API_URL` to a trusted HTTPS JSON endpoint, and optionally `MARKET_API_TOKEN`. That endpoint must return a JSON array with `id`, `gift_name`, `gift_number`, `backdrop`, `price_stars`, `floor_stars`, `market_name`, and HTTPS Telegram `buy_url` fields. Optional `image_url` and `backdrop_image_url` fields provide the NFT artwork and its backdrop; each must be an HTTPS URL without embedded credentials and no longer than 1024 characters. Listings without artwork, or whose images fail to load, use the built-in gray placeholder. The adapter rejects non-Telegram purchase links and ignores listings that are not below floor. The response must be a complete current snapshot: listings absent from a successful poll are marked sold, while failed polls leave availability unchanged.

## 3. Run the Telegram bot

Set these values in `backend/.env`:

```dotenv
BOT_TOKEN=123456:replace-with-your-bot-token
MINI_APP_URL=https://your-deployed-mini-app.example.com
```

Run the bot polling process in a second terminal (from `backend/`, with the virtual environment active):

```powershell
python -m app.bot.runner
```

Use `/start` to see the `OPEN HEXAPARSE` Web App button. Bot polling and the API should run as separate processes. Stars payment pre-checkout validates the payer, plan, currency, and amount; successful payments activate a 30-day subscription. Never run multiple polling bot processes for the same token.

## 4. Run the frontend

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

`frontend/.env.example` sets `VITE_API_URL=http://localhost:8000`. Open the Vite URL in a browser to test with the backend's local dev-mock auth. A Telegram Mini App must be served from HTTPS and launched from the bot's Web App button for real signed `initData` and Stars invoice flows.

Set `VITE_SOCIAL_TG_URL` and `VITE_SOCIAL_TIKTOK_URL` in `frontend/.env.local` or the deployment environment to the developers' real public profiles. The sample URLs in the frontend config are placeholders.

The app supports RU/EN, free ambient presets and solid backgrounds, compact mode, and server-validated custom themes for active paid plans. Its mobile navigation includes SCANNER, PLANS, PROFILE, and SETTINGS; desktop navigation stays in the fixed header. PROFILE shows Telegram account details, plan entitlements, and a development-only promo-code form. The scanner shows a continuously refreshed feed of currently available below-floor lots, plus up to three separate choices from each manual scan. Scan choices display live availability and link directly to their Telegram purchase page.

The New Year sale prices are 99 Stars for PRO LITE and 299 Stars for HEXAPARSE PRO; the bot invoice and pre-checkout validation use the same backend price map. Plan cards show a live UTC countdown to December 31.

To test full-access promo redemption locally, set `ENABLE_TEST_PROMO=true` in `backend/.env` (with local `DEV_MOCK_AUTH=true`). The configured neutral development code defaults to `HEXATEST` and can be changed through `TEST_PROMO_CODE`. Promo redemption grants 30 days of HEXAPARSE PRO and can be repeated in dev mode to renew the test period. Keep this disabled on any public deployment; this is a development testing feature, not a production promotion system.

Free users can view and scan lots priced up to 300 Stars, PRO LITE up to 2,000 Stars, and HEXAPARSE PRO up to 50,000 Stars. A successful scan returns at most three matching lots; the live feed updates independently and does not consume scan quota.

Production build:

```powershell
npm run build
npm run preview
```

Run Lighthouse against the preview server (normally `http://localhost:4173/`), not the Vite development server. The development server serves transformed source modules individually and React Strict Mode intentionally repeats effects, so its mobile performance score does not represent the production bundle.

## 5. Brand assets and font

- The existing logo is copied into `frontend/public/img/logo.jpg`; replace that file with your approved artwork to update the Mini App. `BrandLogo` falls back to a letter mark when the image is missing.
- `frontend/public/fonts/Benzin-Regular.ttf` and `Benzin-Bold.ttf` are used for weights 400 and 700. The CSS falls back to the system sans-serif stack if a font cannot be loaded. Confirm that your use of the supplied font files is covered by their license.

## 6. Deploy and secure

- Recommended setup: GitHub Pages for the static frontend, Render for the FastAPI API and separate Telegram polling worker, and Neon for PostgreSQL. GitHub Pages cannot host the Python API, bot, or database.
- Create a Neon database, then create a Render Blueprint from `render.yaml`. Provide `DATABASE_URL`, `BOT_TOKEN`, `MARKET_API_URL`, and `MARKET_API_TOKEN` when Render asks for them. The marketplace URL must be a trusted HTTPS JSON API following the format above; without a real provider the API has no market listings. The deployment deliberately disables mock data and development authentication.
- In GitHub repository **Settings → Pages**, select **GitHub Actions** as the build and deployment source. Every push to `main` then builds and deploys `frontend/` to `https://timupas.github.io/HexaParse/`. Without the repository Actions variable `VITE_API_URL`, the published frontend is a visual-only preview and its API requests go to a reserved, non-resolving `.invalid` URL, so scanning and account features will not work. Add `VITE_API_URL` with the public Render API origin (without a trailing slash) to enable those features.
- The Render Blueprint configures `MINI_APP_URL` and `FRONTEND_ORIGINS` for this repository's Pages URL. If the repository owner or deployment URL changes, update both values in `render.yaml`. Set the bot's Web App URL to the same HTTPS frontend address.
- Keep database, bot, and marketplace credentials in Render environment variables; never commit them. Set `DEV_MOCK_AUTH=false`, keep test promotions disabled, and only use `USE_MOCK_FEED=true` for clearly labelled local/demo environments.
- The API verifies Telegram `initData` using HMAC-SHA256 and rejects stale signatures. Free users receive 3 scans per UTC day and a 300-Star price cap. Lite and Pro entitlements are derived from unexpired database subscriptions, not client input. Price caps are 2,000 Stars for PRO LITE and 50,000 Stars for HEXAPARSE PRO.

## MVP limitations

Telegram gift marketplace data is not provided by a single documented public listing API. The mock feed is intentionally illustrative; a real provider must be selected and configured via `MARKET_API_URL`. Likewise, Telegram purchase availability and the exact marketplace purchase flow depend on the provider's current Telegram-supported URLs. Verify provider terms, prices, and purchase links before production use.

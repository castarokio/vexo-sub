# Architecture Quick Reference (Schema v10)

## Runtime
- **Node.js 22+**, **zero npm dependencies**, single entry point `node takila.cjs`.
- **Console (local loopback only):** `http://127.0.0.1:4781` (full Arabic RTL `lang="ar" dir="rtl"`, strict nonce CSP).
- **State file:** `takila-preview.json` (Windows/OneDrive-safe atomic writes + `.bak` recovery; secrets stay strictly in local `.env`).
- **Tests:** `node --test` (all isolated temp DBs; never loads `.env`).

## File Map
| File | Role |
| --- | --- |
| `takila.cjs` | Entry point, HTTP server (`/`, `/api`, `/emoji/*.webp`, `/assets/welcome-banner.jpg`), Telegram polling, live escrow checkout, shop/product rendering |
| `db.cjs` | Schema v10 store, lossless migrations, wallet ledger, `claimedRefs`, `topupIntents`, `withdrawals`, `redeemCodes`, `pendingProducts`, `pendingPriceDrops`, daily 90d stats |
| `fulfill.cjs` | Verified `POST /orders` builders & outcome classifiers for 6 suppliers (`hmk`, `assm`, `ds`, `tvr`, `bat`, `tiger`; `LIVE_FULFILLMENT_ENABLED=1` required); deterministic rejections auto-refund, uncertain/500 stay `Review` |
| `pricing.cjs` | Tiered formulas + **fixed-dollar-profit price drops** (`priceDropMode: 'keep_profit'` -> `newPrice = newCost + (oldPrice - oldCost)`) |
| `descriptions.cjs` | Untrusted supplier sanitizer + structured AR/EN/FR card extractor (`features`, `exclusions`, `warnings`, `requirements`, `warranty`) |
| `catalog-engine.cjs` | `normalizeProductTitle()` jargon/typo cleaner + Rule-of-2 `/shop` folder partitioner |
| `brands.cjs` | `92` recognized brands (`brand0..brand17` stable keys) + animated UI/alert custom emoji roles |
| `watcher.cjs` | 3s catalog diff watcher, separated queues (`stock` / `updates` / `channel` / `dm`), anti-spam cooldowns, new-product approval gate, fixed-profit drop dispatch |
| `storefront.cjs` | Fluent `createDoc()` Telegram entity builder (`blockquote`, `expandable_blockquote`, `code`, `custom_emoji`), `/start`, `/profile`, `/wallet`, `/help`, `/settings` |
| `telegram.cjs` | Raw UTF-8 multipart photo builder, `parseTelegramCommand()` state/deep-link parser, `createTelegramClient()` |
| `dashboard.cjs` | Full-Arabic RTL Console v3.0 (11 tabs, white/orange/blue theme, SVG curves, approval queues, duplicate detector, structured desc editor) |
| `backup.cjs` | CLI: `node backup.cjs [outDir]` — SHA-256 checksummed, secret-free JSON snapshot (no keys, no delivery codes) |
| `binance.cjs` / `bybit.cjs` | Strictly GET-only Binance (Pay + TRC20/BEP20/Aptos) & Bybit V5 (internal UID only) verifiers with clock sync |

## Key Limits & Telegram Quirks
- **Inline keyboard cap:** Telegram rejects `reply_markup` JSON over **10,000 bytes**. `takila.cjs` enforces `MAX_REPLY_MARKUP_BYTES = 8800` via `serializeButton()`, `keyboardBytes()`, and `packBytePages()`.
- **Callback data cap:** `<= 64` UTF-8 bytes.
- **Custom emojis:**
  - Supergroups (`@vexosubstock`, `@vexosubupdates`): render bot-sent animated custom emojis + inline buttons.
  - Broadcast channel (`@vexosub`): strips bot-sent custom emojis without boost level; owner-authored posts render custom emojis but cannot attach inline buttons.
  - Use `expandable_blockquote` for collapsible sections (e.g. guide box on `/start`, hidden English block on Arabic product cards).
- **Separate Preview vs Live Users:** `ADMIN_ID` and `PREVIEW_USER_IDS` stay in safe `Simulate order` preview mode (`DEMO-...`); all other `tg:<id>` users hit real-money wallet escrow + live fulfillment.
- **Channel Repartition (zero duplicates):**
  - `@vexosubstock` (`STOCK_CHANNEL_ID`): new **approved** products, big restocks (`>= +20` & `>= +50%`, or `0 -> >= 10`), sold out (`prev >= 5`), max `6 posts/hr`, 10m digest, 60m item CD.
  - `@vexosubupdates` (`UPDATES_CHAT_ID`): `order_completed`, `deposit_successful` (hidden amount icon `6089140105233044310`), `price_drop` (`>= 5%`).
  - `@vexosub` (`PUBLIC_CHANNEL_ID`): disabled for bot auto-posting (`channelBroadcastEnabled: false`) so owner posts curated flagship highlights with Premium emojis.

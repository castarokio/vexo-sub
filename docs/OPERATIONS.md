# Operations Playbook (Owner + AI)

## 1. Daily Routine (2–5 min)
1. Open `http://127.0.0.1:4781` (full Arabic RTL Console).
2. Check **المنتجات → بانتظار الموافقة**: review new discovered products, click **استيراد وإعادة صياغة من API** if needed, verify brand/delivery/price, click **اعتماد ونشر** (auto-announces to `@vexosubstock` when checked) or **تجاهل**.
3. Check **الطلبات**: resolve any `قيد الانتظار` / `قيد المراجعة` real-money orders (Deliver with optional code, or Cancel & Refund).
4. Check **المدفوعات**: review pending `BaridiMob` requests and manual USDT withdrawals (min `$1.00 USDT`).
5. Check **المصادر**: keep reseller wallets funded for your top-selling suppliers.

## 2. How Price Drops Work
- Policy: **`keep_profit`** (fixed dollar profit).
- Formula: `newPrice = newCost + (oldPrice - oldCost)`.
  - Example: Cost `$2.10`, Retail `$3.10` (`+$1.00` profit) → Cost drops to `$2.00` → Retail auto-drops to **`$3.00`** (`+$1.00` profit preserved), card shows **`$3.00`** ~~`$3.10`~~, and `@vexosubupdates` gets the drop alert (respecting `priceLocked` and cooldowns).
- Cost **increases** never raise retail price automatically; checkout pauses silently and only Admin gets alerted.

## 3. Emergency Pause Switches
- **Pause storefront immediately:** Click **إيقاف المتجر** in Console top bar.
- **Stop live supplier spending immediately:** In Console **الإعدادات → وضع الشراء**, switch `live` → `manual` (or `preview`), OR set `LIVE_FULFILLMENT_ENABLED=0` in `.env` and restart.
- **Make bot private again:** Set `PUBLIC_MODE=0` in `.env` and toggle **الوضع العام** off in Console **الإعدادات**.

## 4. Backups & 24/7 VPS Hosting
- Manual backup anytime: `node backup.cjs [outDir]` (SHA-256 checksummed, excludes `.env` keys and delivery codes).
- VPS deploy:
  1. Copy project + `.env` (never commit `.env` or `takila-preview.json`).
  2. Run `pm2 start takila.cjs --name vexo-sub` (or `systemd` service).
  3. Keep `127.0.0.1:4781` loopback-only; access Console via `ssh -L 4781:127.0.0.1:4781 user@vps`.
  4. Schedule daily cron: `node backup.cjs /var/backups/vexo-sub`.

## 5. Pre-Marketing Priority Checklist
1. Curate flagship 20–40 SKUs (hide clutter/weak margins, polish structured bilingual cards).
2. Fund top 2–3 supplier wallets + run 1 real `$0.10+` Binance Pay/Bybit deposit + 1 non-admin purchase test.
3. Move to 24/7 VPS + daily backups.
4. Rotate keys/tokens previously pasted in chat, IP-restrict read-only Binance/Bybit keys, and remove `telegram_session.env`.
5. Build P1/P2 next: background `Pending` order poller, `Invoice Strict: ON` decision, welcome redeem code, and `?start=ref_`/`?start=src_` campaign attribution.

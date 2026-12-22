# Owner Decision Log (Append-Only)

Record every explicit owner choice here so future AI agents never re-ask or reverse settled decisions.

| Date | Decision | Rationale / Detail |
| --- | --- | --- |
| 2026-12-22 | Currency is **USDT** (not Stars) | All retail prices, wallets, payouts, and reports use integer-cent USDT. |
| 2026-12-22 | Channel & group roles (zero duplicates) | `@vexosub` = flagship owner-authored Premium posts; `@vexosubstock` = approved new products, big restocks, sold out (`Notify me`); `@vexosubupdates` = completed orders, deposits (hidden amount icon `6089140105233044310`), price drops. |
| 2026-12-22 | Public channel/group updates are **English-only** | Bot storefront defaults to Arabic (`ar`), maintains `en`/`fr`. |
| 2026-12-22 | Flexible manual withdrawals (`سحب أموالي`, min `$1.00 USDT`) | Payout destinations are optional, editable, removable, and support unsaved one-time withdrawals. |
| 2026-12-22 | Force-to-join enabled (`@vexosub` + `@vexosubupdates`) | Fails open on API errors; primary `ADMIN_ID` bypasses. |
| 2026-12-22 | Fully public + live real-money mode authorized | `PUBLIC_MODE=1`, `LIVE_FULFILLMENT_ENABLED=1`, `checkoutMode: 'live'`; `ADMIN_ID` & `PREVIEW_USER_IDS` stay in preview mode. |
| 2026-12-22 | Admin panel is **full Arabic (`lang="ar" dir="rtl"`)** | White/orange/blue theme with expanded product & storefront controls. |
| 2026-12-22 | YouTube icon (`brand10`) = **light white-frame** icon | Selected from `https://t.me/addemoji/ApplicationEmojiCheapLuxuryAIBot`. |
| 2026-12-22 | Arabic product cards show **Arabic + collapsible hidden English** | Use Telegram `expandable_blockquote` (`English — اضغط للعرض`) below Arabic description; EN/FR users see single language. Zero Unicode emojis; rephrase supplier text in VEXO SUB's voice. |
| 2026-12-22 | **New products require admin approval** before showing | Newly discovered supplier items enter `pendingProducts[]` (hidden from `/shop`), trigger 1 batched Admin DM alert, and announce publicly only when approved & published. |
| 2026-12-22 | **Price drops auto-apply keeping exact `$` profit** | `newPrice = newCost + (oldPrice - oldCost)`; respects `priceLocked`; sets strikethrough `lastPriceCents` and announces to `@vexosubupdates`. |
| 2026-12-22 | **Keep existing 170 active products untouched** | Do not auto-overwrite existing product names/descriptions/prices during migration; apply new structured rephrasing only to new products or when admin explicitly clicks import/rephrase. |
| 2026-12-22 | Maintain modular `docs/*.md` knowledge base | Reduces token/context scanning across AI sessions and aligns owner + AI ops. |

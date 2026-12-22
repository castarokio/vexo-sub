# Internal Supplier Notes (Never Expose to Customers)

> Keep keys, balances, and raw costs out of this file. Record **reliability, quirks, rate limits, and sandbox results** so future agents debug in seconds.

| Key | Base URL | Auth Header | Rate Limits | Quirks & Verified Notes | Status / Rating |
| --- | --- | --- | --- | --- | --- |
| `hmk` | `https://api.hmk.digital/api/v1` | `X-API-Key` | `120 req/min`, `30 orders/min` | Supports `idempotency_key` in body, `may_wait: true` (`202 pending` + `deliver_by`), `delivery: manual`, `input_required`, `sandbox: true` (`id: 317`, `$0.01`). **Live `$0.01` sandbox purchase + same-key replay + `/orders/{id}` + `/orders/by-key/{key}` PASSED 2026-12-22** (no double-charge). | Primary — Fast, excellent docs, idempotency verified |
| `assm` | `https://api.assmofficial.store` | `Authorization: Bearer` + `Idempotency-Key` | Standard | `POST /v1/orders`, `GET /v1/products`, `GET /v1/balance`, `GET /v1/orders/{id}`. Balance in USDT. | Active — Needs funding + 1 live test |
| `bat` | `https://storebat.sarl/api/reseller` | `X-Reseller-Key` | Standard | Quote-mode pricing (`wallet_balance` returned on quote); `idempotency_key` inside JSON body; filters `api_test`. | Active — Quote mode, verify stock before order |
| `ds` | `https://bot.digit-spot.com` | `Authorization: Bearer` + `Idempotency-Key` | `60 req/min` read, `15 req/min` orders | Throttled `>= 3.2s` per poll; has `[API-TEST]` sandbox filtered from shop; error payloads use `detail.error`. | Active — Needs funding + 1 live test |
| `tvr` | `https://api.toolverio.com` | `Authorization: Bearer` + `Idempotency-Key` | `60 req/min` read | Halts 15 min on `401/403` to prevent IP lockout; `ok: false` errors use `error.code`. | Active — Needs funding + 1 live test |
| `qxr` | *Pending docs* | `QXR_KEY` saved in `.env` | Unknown | Awaiting base URL and API docs before wiring adapter. | Pending |
| `dp` | `https://digipoint.shop/api/reseller/v1` | `Authorization: Bearer` | Max `?limit=200` (default `50`) | Audited read-only `2026-12-22` (`154` SKUs, `81` in stock, `pricing_tier: wholesale`). Most overlapping SKUs are **higher** than existing 5 suppliers (some above its own `retail_price` field); ChatGPT/Gemini/CapCut FW were out of stock. Selective backup candidate only (`Crunchyroll`, `iLovePDF`, `LinkedIn`, `Notion Plus 12M`, `Prime Video`, `Apple Music 5M`, `Claude 10M 1D`). Key stored in `.env` (`DIGIPOINT_KEY`). | Audited — Not integrated (optional backup) |
| `tiger` | `https://bot-production-36e9d811.up.railway.app/api/v1` | `Authorization: Bearer` | `120 reads/min`, `30 purchases/min` | **Integrated (`2026-12-22`) with curated 21-SKU allowlist (`TIGER_ALLOWED_IDS`)** in `takila.cjs` + `fulfill.cjs` + `dashboard.cjs` (`tiger` tab & lookup). Filters out low-quality/mismatched/sketchy/Vibi-wrapper/Vietnamese-only SKUs. OpenAPI 3.1.0, integer `price_cents` (USD), `Idempotency-Key` (up to 80 chars), `202 processing` polling, automatic volume tiers (`-6%` after `$200`, `-11%` after `$500` via `GET /pricing`). Pauses 15 min on `401/403` (handles 90-day key expiry **`2027-03-22`**). Key stored in `.env` (`TIGER_KEY`). | Active (curated 21 SKUs) — Test `$1–$5` before larger funding |

## Fulfillment Fail-Safe Contract (`fulfill.cjs`)
- **Deterministic rejection (`refund`):** `402 insufficient_balance`, `409 out_of_stock`, `429 rate_limited`, `502 delivery_failed` (`charged: false`) -> atomically refunds customer wallet + private Admin DM alert.
- **Uncertain (`review`):** network timeout, dropped connection, `500/503`, missing delivery code -> **never auto-refunds blindly** (avoids double-refunding a charged order); lands in `Review` + Admin DM alert.
- **Pending (`pending`):** HMK `may_wait: true` or manual supplier item -> Admin DM alert; resolve in Console **الطلبات**.

## Adding Supplier Experience Notes
Append short dated bullets when a supplier is slow, unreliable, adds great SKUs, or changes an endpoint:
- `2026-12-22`: HMK `$0.01` sandbox (`id: 317`) passed end-to-end via `fulfill.cjs`.
- `2026-12-22`: DigiPoint read-only audit complete (`?limit=200` returns 154 SKUs; default 50). Weak primary pricing vs existing 5 suppliers; keep as optional selective backup only.
- `2026-12-22`: Tiger Store integrated with curated 21-SKU allowlist (`TIGER_ALLOWED_IDS`); zero junk/Vibi-wrapper/mismatched SKUs enter catalog or approval queue. Test with `$1–$5` first before parking larger balances on `up.railway.app`; rotate `TIGER_KEY` before `2027-03-22`.

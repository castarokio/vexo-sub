# VEXO SUB — AI & Owner Knowledge Base

Read these short, high-signal notes **before** scanning large source files (like `takila.cjs` or `dashboard.cjs`). Keep them updated whenever a rule, supplier quirk, brand icon, or architectural decision changes.

> **Security rule:** Never write API keys, bot tokens, RIP, UIDs, wallet addresses, private chat IDs, `TG_SESSION`, or supplier costs into `docs/`.

| File | What's Inside | Read When… |
| --- | --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | File map, Schema v10 layout, Telegram limits, watcher queues & live checkout safety | Editing backend, DB, bot rendering, or Console |
| [PRODUCT_STYLE.md](PRODUCT_STYLE.md) | VEXO SUB title/description card template, expandable AR+EN rule, custom emoji roles, zero-leak checklist | Editing product cards, descriptions, brands, or icons |
| [SUPPLIERS.md](SUPPLIERS.md) | Internal supplier API contracts, rate limits, quirks, sandbox test history & reliability notes | Adding, debugging, pinning, or rating suppliers |
| [OPERATIONS.md](OPERATIONS.md) | Day-to-day owner + AI workflows: approvals, drops, refunds, BaridiMob, backups, VPS & pause switches | Running store ops, incidents, or deployments |
| [DECISIONS.md](DECISIONS.md) | Append-only log of explicit owner decisions so agents never undo or re-ask settled choices | Before proposing any product/UX/pricing change |

## Core Golden Rules (Quick Recall)
1. **Zero Unicode emojis** in customer-facing text, labels, buttons, or fallbacks — verified animated Telegram custom emoji IDs (strings) only.
2. **VEXO SUB-only storefront** — zero supplier names, links, costs, internal refs, or credentials exposed to customers or public channels.
3. **Arabic default (`ar`)**, maintain `en` & `fr`; public channel/group updates are **English-only**; blue brands / green auto / blue manual / red OOS.
4. **Keep secrets private**; real outbound fulfillment stays controlled via `LIVE_FULFILLMENT_ENABLED=1` & `checkoutMode`.
5. **Update `README.md` (and relevant `docs/*.md`) on every change**; keep `AGENTS.md` identical to `README.md` lines 1–9.

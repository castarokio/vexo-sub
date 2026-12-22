# VEXO SUB Product Style & Description Guide

## Card Hierarchy (Customer-Facing Telegram Message)
Every product card must use **only verified animated Telegram custom emoji IDs** (zero standard Unicode emojis) and **zero supplier info**:

1. **Title line:** `[brand_icon] Clean Product Name`
2. **Stats blockquote:**
   - `[price] السعر: $3.00` (+ strikethrough `$3.10` when price dropped)
   - `[box] المخزون: 125 قطعة` (localized count)
   - `[link] توصلك: رابط تفعيل / كود / حساب جاهز / رصيد API`
   - `[shield] الضمان: بدون ضمان / ضمان حتى التفعيل / ضمان X يومًا / كامل`
3. **Description blockquote (`[doc] الوصف`):**
   - `[brand_icon] Product + duration summary`
   - `[link]` Delivery/access format line
   - `[check]` Feature bullets (what IS included)
   - `[cross]` Exclusion bullets (what is NOT included, e.g. YouTube Music)
   - `[alert]` Important caveats (e.g. Lite vs Full plan)
   - `[info] للتفعيل تحتاج:` followed by typed rows (`mail` fresh account, `region` VPN country, `card` $0.00 card check, `clock` redeem window, `bell` cancel reminder)
   - `[shield]` Warranty closing line
4. **Collapsible English copy on Arabic cards (`lang === 'ar'`):**
   - Rendered directly beneath inside a Telegram **`expandable_blockquote`** (`English — اضغط للعرض`) so the Arabic card stays crisp and English details open with 1 tap.
   - English users (`en`) see English only; French users (`fr`) see French only.
5. **Footer:** Escrow notice for real-money public buyers (`Instant wallet escrow · Auto-refund if unavailable`), never `Preview mode`.

## Custom Emoji Roles Used in Product Cards
| Role | Meaning | Notes |
| --- | --- | --- |
| `brand10` | YouTube Premium | Updated to `6239776067276513087` (`ApplicationEmojiCheapLuxuryAIBot`, light white-frame animated icon; stale `overrides.brand10` cleared so default applies) |
| `price` / `balance` | Price / Money | Verified animated Money Bag |
| `hidden_amount` | Hidden deposit amount | `6089140105233044310` (used on deposit cards only) |
| `box` | Stock quantity | Animated green box |
| `link` | Access / activation link | Verified animated link icon |
| `shield` | Warranty | Blue security shield |
| `doc` | Description header | Verified animated document/memo icon |
| `check` | Included feature | Green animated checkmark |
| `cross` | Excluded / not included | Red animated X mark |
| `alert` | Warning / caveat | Yellow animated warning triangle |
| `info` | Requirement header | Animated info circle |
| `mail` | Account / Gmail | Animated envelope icon |
| `region` | VPN / country | Wireframe globe icon |
| `card` | Card / payment check | Animated bank card |
| `clock` | Time window / expiry | Clock badge |
| `bell` | Cancel / restock reminder | Golden notification bell |

## Forbidden in Customer-Facing Text
- Any standard Unicode emoji (`\p{Extended_Pictographic}`).
- Supplier names (`HMK`, `ASSM`, `StoreBat`, `DigitSpot`, `Toolverio`, `QXR`, etc.), API links, supplier error codes, reseller terms, or import costs.
- Raw tags like `(NW)`, `(FW)`, `(UPI)`, `(VCC)`, `OTP MAIL`, `email:pass`, or typos like `Doulingo`.
- Raising retail prices silently or showing "price increased" messages publicly.

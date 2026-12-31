# Maker job alerts, push pop-ups, online switch and widening search

When a buyer request starts (homepage photo flow early-start or submit, buyer request form, or agent/MCP `request_part`), signed-up makers are alerted in widening steps. Code: `functions/_shared/jobs.js`, `functions/_shared/webpush.js`, `workers/search-widener/index.js`. Migrations: `0011_job_alerts.sql`, `0012_faster_search.sql`, `0013_raise_maker_caps.sql`.

## Maker page, online switch & phone pop-ups (Web Push)

- Makers have no login. Every maker sign-up confirmation (on-screen and by email) and every job email includes a personal signed link: `https://emitrun.com/maker?t=...`.
- `emitrun.com` is an installable web app (`manifest.webmanifest` + `sw.js`).
  - **iPhone (iOS 16.4+):** open the Maker link in Safari, tap Share → Add to Home Screen, open EmitRun from the Home Screen, and tap **Turn on phone pop-ups**.
  - **Android (Chrome):** open the Maker link and tap **Turn on phone pop-ups** (optionally Add to Home Screen / Install app).
- **Online switch:** makers tap **I'm online (8 hours)** on their Maker page. Online status automatically expires after 8 hours so nobody is pinged asleep.
- **Push targeting:** Web Push pop-ups (sound-capable notification: `New job near you: <part>, about $X–Y. Tap to accept.`) go **only to online makers**. Offline makers never get push notifications. They receive fallback email immediately if a step finds no eligible online makers, or at Step 3 if nobody online accepts first. Every job email contains the maker's personal signed Maker link, including for makers who signed up before Maker pages existed.

## Widening search steps & timings

A free Cloudflare Worker (`emitrun-search-widener`) runs every minute via Cron Trigger (`* * * * *`, 1,440/day out of 100,000/day free):

1. **Step 1 (0 min, immediate):** online makers in the same postal-code prefix (first 2 digits of numeric code, or UK letter area; same country if both specify one). Push if subscribed, otherwise email.
2. **Step 2 (+2 min if unclaimed):** wider region (first 1 digit of numeric code, or first letter of UK area; same country if both specify one), online makers only (push if subscribed, else email). Live status screen updates to "Widening the search to your region…".
3. **Step 3 (+5 more min, i.e. +7 min total if unclaimed):** whole country (same country; includes **offline makers by email** as well as any remaining online makers not yet pinged). Live status screen updates to "Widening the search across your country…".

- If Step 1 or Step 2 finds no eligible online makers, the search immediately emails the nearest offline makers: same postal prefix first, otherwise the wider region, otherwise the same country.
- The authenticated buyer status page also advances its own overdue search as a backup to the independent cron.
- Cloudflare can take up to 15 minutes to propagate a newly created or changed Cron Trigger.
- If the first step finds no eligible maker in the buyer's postal prefix or wider region, it immediately contacts makers anywhere in the same country (online first by push; offline makers by email when none are online).
- Country routing: the form's country, then the country written in the postal area, then a five-digit ZIP code (treated as US), then the Cloudflare country captured when the request started. A known country with an unrecognizable postal code starts a country-wide search. The same ZIP and stored-country rules apply to makers.
- Max 5 makers per step; never pings the same maker twice for the same request (`job_offers` primary key `(request_id, maker_id)`).
- Stops immediately as soon as any maker claims or the request is closed/cancelled.
- Printer-fit matching (size + material) still filters out makers whose stored printers cannot make the part.

## Early-start search (homepage photo flow)

- `GET /api/geo` returns Cloudflare's approximate `postalCode` and `country` (editable, nothing stored) to prefill the buyer's postal code right above the match cards.
- The moment the buyer taps **Make this part** or **None of these**, `POST /api/early-search` checks safety, creates a draft request (with no buyer contact), and immediately runs Step 1 while the buyer finishes urgency and email.
- If a maker claims a draft before the buyer finishes submitting, the job is reserved for that maker **without showing or emailing any buyer contact**. Once the buyer submits (`POST /api/intake` with `draft_id` + `draft_token`), the winning maker is emailed the buyer's contact and the buyer is emailed that a maker took it.
- Drafts not submitted within **10 minutes** are automatically cancelled; any maker opening the link sees "No longer needed".
- Unsafe requests (`functions/_shared/safety.js`) are blocked at both `/api/early-search` and `/api/intake` and never go to makers.

## Caps ($0)

- **Push:** max 50 pushes per maker per UTC day; max 200 pushes per UTC day globally.
- **Job email:** max 25 job emails per maker per UTC day; max 20 job emails per UTC day globally, inside the existing Resend free-tier caps (70 confirmation / 90 total per UTC day, 2,900 per UTC month).
- **Makers per step:** max 5 makers per step.

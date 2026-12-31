# Maker job-alert emails

When a buyer request is saved (homepage photo flow, buyer request form, or agent/MCP `request_part`), nearby signed-up makers get a "New job near you" email. Code: `functions/_shared/jobs.js`. Tables: `migrations/0011_job_alerts.sql`.

## Matching rule

1. Both the buyer's and the maker's "city / postal area" must contain a postal code. If either has none, there is no match.
2. The postal-code prefixes must be equal: the first 2 digits of a numeric postal code (for example `10` in `10115`), or the letter area of a UK-style postal code (for example `SW` in `SW1A 1AA`).
3. If both areas include a 2-letter country code (for example `DE`, `US`), the countries must be the same.
4. Only makers who signed up with the maker form, gave an email address, and did not use "Stop job emails". A maker with the same email as the buyer is skipped.
5. At most 5 makers per request, oldest sign-up first.

Makers see only the part, urgency, reference and a rough area ("postal area 10 (DE)"), never the buyer's full area or contact.

## Email

Subject: `New job near you: <part>`. Contents: part, needed-by, rough area, reference, the buyer's photo as an attachment when the homepage photo flow stored one, the part page and matched Printables model when known, an "I'll take it" button, and a "Stop job emails" link.

Open in Bambu Studio: there is no public link that opens a Printables model in Bambu Studio directly, and Printables downloads need a login. The email links to the Printables model page and says: pick the file and choose Printables' own "Open in Bambu Studio", or download the file and open it in Bambu Studio.

## Claiming

- The "I'll take it" link is a signed link (HMAC-SHA256 with the `JOB_LINK_SECRET` Pages secret), valid for 14 days. Opening it shows the job and a confirm button; pressing the button claims it. Mail scanners that only open links cannot claim.
- The first maker to claim wins (`job_claims.request_id` is the primary key). Other makers see "Already taken".
- The request status becomes `claimed`, visible through `check_request_status` and `GET /api/agent/request/{reference}`.
- Only the winning maker sees the buyer's contact, on the page and in one email. The buyer gets one email saying a nearby maker took the request. No payments.

## Caps

- All email shares the existing Resend caps (90 per UTC day, 2,900 per UTC month). Job emails and the buyer email count toward the confirmation budget, which stops at 70 per day, so the last 20 daily sends stay reserved for alerts.
- Per maker: at most 5 job emails per UTC day.
- Global: at most 20 job emails per UTC day.
- Unsafe requests (safety check) never go to makers. If `JOB_LINK_SECRET`, the Resend key or migration 0011 is missing, no job email is sent.

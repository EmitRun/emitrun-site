# Cost protection

## R2 zero-cost guard

These limits are mandatory and must not be removed, raised or bypassed without an explicit decision by the project owner. Cloudflare R2 has no hard spending cap, so the application enforces these limits itself.

| Protection | Hard limit |
| --- | --- |
| Stored file data | 8,000,000,000 bytes (8 GB), leaving headroom under the 10 GB-month free allowance |
| Uploads per UTC calendar month | 500,000, including failed write attempts |
| Size of one file | 25 * 1024 * 1024 bytes (25 MB) |
| Uploads per visitor per UTC day | 10 |
| Storage class | Standard only |
| Retention | Delete all objects after 30 days; abort incomplete multipart uploads after 1 day |
| Access | Private bucket only; no public URLs, public download route or public bucket domain |

### How it is enforced

- Before writing to R2, `/api/intake` atomically reserves space and one upload in D1. Database triggers enforce the same limits, including for simultaneous uploads.
- If the quota migration is missing, a quota check fails, or D1 returns an error, the file is not stored. There is no bypass or environment setting that raises a limit.
- A refused upload returns HTTP 503 with "Uploads are paused right now, please describe your part instead". If D1 can still save the request, its written details are saved and the response contains `saved: true` and the request ID.
- The lifecycle rules must remain enabled on `emitrun-intake-files`. Delete all objects (empty prefix) after 2,592,000 seconds and abort incomplete multipart uploads after 86,400 seconds. Do not add transitions to Infrequent Access storage.
- R2 lifecycle deletion can be delayed. An expired object continues to count against storage until it has been deleted. Each new upload first deletes up to 1,000 expired objects; R2 deletes are free.
- Only a daily salted HMAC of the visitor's IP address is stored in the quota ledger. The raw IP address is not stored there.
- When Cloudflare Turnstile keys are configured, every file upload requires a valid server-verified token. A partial configuration or verification failure refuses the file.
- All deployments and workers that write to this bucket must use the same D1 quota ledger. Do not add other writers, public bucket access or manual uploads that bypass this ledger. Do not delete or reset the quota ledger while the bucket contains files.

### Private buyer preview reads

The buyer's signed status link can retrieve only that buyer's own STL or 3MF through /api/job-model, within the 30-day retention period. The bucket remains private. A public part passport may read only the finished-part or caliper photos attached to that passport, through `/p/<id>/photo/<evidence>`, with a daily read cap. Passport photos use the `passport/` prefix and are not deleted by the 30-day application cleanup. Before each R2 read, D1 reserves one read: at most 20 per request per UTC day and 50,000 across the site per UTC month. If either limit is reached or the counter fails, no file is read and the page shows an icon. `/api/part-mesh` may read only a cached preview GLB under `preview-mesh/`, and only after the object is recorded in the same ledger. Preview meshes and optional training crops use the same storage and monthly upload caps. Training crops are stored only when the buyer ticks Help improve EmitRun, and they follow the 30-day deletion rule. All other application routes remain unable to read R2.

### Remaining limits

This guard controls uploads made by this website. It cannot limit writes or reads performed directly through Cloudflare credentials, or usage in other R2 buckets. The intake endpoint never reads stored files; keep it that way. The $1 USD account budget alert sends an email only and does not stop usage. The free allowances are shared across the Cloudflare account.

### Tests

```bash
node tests/intake.test.mjs
node tests/intake-files.test.mjs
node tests/r2-quota.test.mjs
```

The tests fail if storage is raised above 8 GB, monthly uploads above 500,000, or the file size above 25 MB. Keep these tests when changing intake or storage.

## Request emails ($0)

Notifications are sent through Resend only when `RESEND_API_KEY` is set. D1 migration `migrations/0006_mail_quota.sql` must be applied first.

| Protection | Hard limit |
| --- | --- |
| All email attempts per UTC day | 90 (Resend free tier: 100) |
| All email attempts per UTC month | 2,900 (Resend free tier: 3,000) |
| Confirmation emails per UTC day | Stop once 70 total emails have been attempted that day |

Every attempted send is counted before sending, including failed sends. The alert is always sent first. The last 20 daily sends are reserved for alerts. If the quota cannot be checked (for example, the migration is missing), no email is sent, but the request is still saved. Do not reset the counters, raise these limits or enable paid Resend usage without the project owner's approval.

## Photo vision ($0 target)

Homepage Snap still uses the existing Cloudflare Workers AI model `@cf/mistralai/mistral-small-3.1-24b-instruct` plus the picture embedding. No new paid provider was added. The daily caps stay at 10 photos per visitor and 300 AI calls across the site.

The vision reply is now a longer JSON parts list on that same call, so output tokens rose from 60 to at most 1400. `identify_parts` uses the same model and counts as one AI call toward the shared daily cap. If the free Workers AI allocation is exceeded, photo checks pause; they do not start paid usage from this code.

## AI design drafts

Production stays off unless `AI_DESIGN=on`. Live Grok calls need `XAI_API_KEY`. The daily spend cap is `AI_DESIGN_DAILY_USD` (default 1.00). Each request is limited to 3 Grok rounds. Estimated token cost is logged. If the key is missing, the spend ledger cannot be read, or the cap is hit, generation fails closed and the job stays on Print file coming. Preview hosts without a key use recorded replies and do not spend.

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

### Remaining limits

This guard controls uploads made by this website. It cannot limit writes or reads performed directly through Cloudflare credentials, or usage in other R2 buckets. The intake endpoint never reads stored files; keep it that way. The $1 USD account budget alert sends an email only and does not stop usage. The free allowances are shared across the Cloudflare account.

### Tests

```bash
node tests/intake.test.mjs
node tests/intake-files.test.mjs
node tests/r2-quota.test.mjs
```

The tests fail if storage is raised above 8 GB, monthly uploads above 500,000, or the file size above 25 MB. Keep these tests when changing intake or storage.

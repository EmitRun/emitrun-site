# Intake 3D file storage (R2) and D1 migration

Notes for binding private file storage to the `/api/intake` Pages Function. Nothing here is live until the steps below are done.

## What the code expects

| Binding | Type | Used for |
| --- | --- | --- |
| `DB` | D1 database `emitrun-intake` | Existing submissions table (unchanged) |
| `FILES` | R2 bucket `emitrun-intake-files` | Optional STL / 3MF / STEP uploads, stored privately |

If `FILES` is not bound, `/api/intake` keeps working exactly as before: the submission is saved, and for an uploaded file only its name, format, size and SHA-256 are recorded, with `stored: "not_stored"`.

Uploaded objects are stored under `intake/<submission id>/<sha256>.<ext>`. The bucket must stay private: no public bucket URL (`r2.dev`) and no public custom domain.

## 1. Create the bucket (private)

R2 must be enabled on the account first. In the Cloudflare dashboard: **Storage & databases > R2 > Overview**. The private bucket `emitrun-intake-files` already exists; do not recreate it.

```bash
npx wrangler r2 bucket create emitrun-intake-files
npx wrangler r2 bucket dev-url get emitrun-intake-files   # should show public access disabled
```

Configure lifecycle rules before binding: delete all objects with an empty prefix after 30 days, and abort incomplete multipart uploads after 1 day. Keep the default storage class **Standard**. Never enable `r2.dev` or attach a public custom domain.

## 2. Bind it to the Pages project

**Apply the required D1 migration in section 3 first.**

Dashboard: **Workers & Pages > emitrun > Settings > Bindings > Add > R2 bucket**

- Variable name: `FILES`
- R2 bucket: `emitrun-intake-files`
- Add it for both **Production** and **Preview**, then redeploy.

Optional `wrangler.toml` equivalent (the repository does not currently use one):

```toml
name = "emitrun"
pages_build_output_dir = "."

[[d1_databases]]
binding = "DB"
database_name = "emitrun-intake"
database_id = "<existing database id>"

[[r2_buckets]]
binding = "FILES"
bucket_name = "emitrun-intake-files"
```

Note: the deploy workflow runs `wrangler pages deploy` from the repository root, so a `wrangler.toml` placed there would be picked up. Bindings set in the dashboard are simpler and need no repository change.

## 3. Apply the D1 migrations

Apply both migrations **before** binding `FILES` or deploying this code with `FILES` bound:

```bash
npx wrangler d1 execute emitrun-intake --remote --file=migrations/0002_intake_files.sql
npx wrangler d1 execute emitrun-intake --remote --file=migrations/0003_r2_zero_cost_guard.sql
```

Migration 0002 is optional for recording file details: without it, the file details are still saved in `payload_json.file`. Run 0002 only once, because it adds columns.

Migration 0003 is **required**. If it is missing, file uploads are refused and only the written request is saved. All environments that write to this bucket must share the same D1 database so they share one quota. See [COST-GUARDS.md](../COST-GUARDS.md) for the mandatory limits.

## 3a. Cloudflare Turnstile (free)

Turnstile verification is implemented in the browser and on the server, but needs a Turnstile widget for `emitrun.com`:

1. In the EmitRun Cloudflare dashboard, open **Turnstile** and add a free widget in Managed mode for the site's hostnames. Include any preview hostname only if file uploads will be tested there.
2. In **Workers & Pages > emitrun > Settings > Variables and Secrets**, add `TURNSTILE_SITE_KEY` (the public site key) and `TURNSTILE_SECRET_KEY` (encrypted secret), for both Production and Preview.
3. Redeploy. Once either value is set, file uploads require successful verification. If only one value is set, file uploads are refused.

Before these keys are added, uploads remain limited to 10 per visitor per UTC day and by all global quotas. Text-only requests never require Turnstile.

## 4. Check

- Submit the buyer form without a file: response `201` with an id, as before.
- Submit with an STL under 25 MB: response `201` with `"file": { "stored": true, "sha256": "..." }` once `FILES` is bound.
- Submit a `.gcode` file: response `400`.
- When a quota is reached or the quota check fails: response `503`, file not stored, and `"saved": true` if the written request was saved.

# Fulfilment, maker dashboard, passports and ops

Apply `migrations/0016_fulfilment.sql` to D1 `emitrun-intake` before these routes can store data:

```bash
npx wrangler d1 execute emitrun-intake --remote --file=migrations/0016_fulfilment.sql
```

## Secrets the owner must set

Pages project **emitrun** → Settings → Variables and Secrets, for Production and Preview:

| Name | Purpose |
| --- | --- |
| `ADMIN_TOKEN` | Long random secret for `/ops`. If unset, `/ops` returns 404. |
| `RESEND_API_KEY` | Already used for hello@emitrun.com mail. Required for maker magic-link login. If unset, login fails closed. |
| `MAIL_FROM` | Optional. Defaults to `EmitRun <hello@emitrun.com>`. |
| `JOB_LINK_SECRET` | Already used for signed maker and status links. Also signs buyer fit links. |

Generate a token locally, then paste it in the dashboard (do not commit it):

```bash
openssl rand -hex 32
```

## R2

Finished-part and caliper photos use the existing private `FILES` bucket and the same $0 caps. EXIF is stripped on upload. Passport photos are stored under `passport/` and are skipped by the 30-day application cleanup. Update the bucket lifecycle so `passport/` objects are retained with the public passport; request photos can stay on the 30-day rule.

## Preview demo numbers

`/ops?demo=1` on a `*.pages.dev` preview host shows labelled demo metrics. Production never serves that demo set.

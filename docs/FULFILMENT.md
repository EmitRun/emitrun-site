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

## Printer cards (step 1)

Makers can declare each printer on `/maker`: catalog model, nozzle size and type, enclosure, auto-filled build volume, and AMS / CFS / MMU / single-spool slots. Status is set by the maker. The cards say when the maker last updated them. This is not a live printer connection.

Do **not** apply `migrations/0019_maker_printers.sql` to production until the owner asks. Until then `/maker` still loads and shows “Printers coming soon in early access.” Preview hosts (`*.pages.dev`, not production) can open `/maker?demo=1` for labelled demo cards.

```bash
npx wrangler d1 execute emitrun-intake --remote --file=migrations/0019_maker_printers.sql
```

A job matches a declared printer when the build volume fits, the loaded material matches or the printer can load it, grams left cover part grams × 1.15, and any required enclosure or hardened nozzle is present. Public maker pages show only an aggregate such as “2 enclosed printers, PETG and ASA loaded”.

## Fit fingerprint

A new printer is Ready for orders immediately and can take everyday parts such as hooks, brackets and organisers. Precision orders are optional. The maker prints the small test card and snaps a photo. Parts that must fit tightly only route to Precision ready printers. Measured millimetre values stay in the job record, dispatch export and admin views. Maker and buyer screens do not show them. Public maker pages may say Precision ready.

Do **not** apply `migrations/0021_printer_fit.sql` to production until the owner asks. Until then calibration controls stay hidden and routing keeps the previous printer match.

## EmitRun Link (step 2, not live)

Each printer card has a disabled **Connect live (EmitRun Link), coming soon** button. The planned link is a local, outbound-only connector: Bambu LAN MQTT, Moonraker and PrusaLink. Access codes never leave the LAN. EmitRun would receive status the maker chooses to share, not printer credentials.

## Preview demo numbers

`/ops?demo=1` on a `*.pages.dev` preview host shows labelled demo metrics. Production never serves that demo set.

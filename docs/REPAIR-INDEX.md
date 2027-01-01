# Repair Index v1

Public index: product → spare part → what you can do.

**INDEX, DON'T WAREHOUSE.** The index stores links, licence, short metadata and file sha256 only. It never stores copies of third-party model files. R2 is unused by this feature. Hard $0 limits stay in place.

## What is in the repo

| Path | Role |
| --- | --- |
| `data/repair-index.json` | Canonical seed and public JSON download |
| `data/repair-index.csv` | CSV download |
| `data/repair-index-file-checks.json` | Printables GraphQL checks: model exists, licence read from the API that backs the model page |
| `data/repair-index-enrichment.json` | Verified OEM part numbers and designer material hints from cited pages |
| `migrations/0017_repair_index.sql` | Additive D1 schema |
| `migrations/0018_repair_index_part_numbers.sql` | Additive columns for part numbers and designer material hints |
| `scripts/seed-repair-index.sql` | Seed rows for D1 |
| `scripts/build-repair-index.mjs` | Rebuilds JSON, CSV, SQL and the Functions data module |
| `/repair` | Public search page |
| `/repair/<part-slug>` | Pre-rendered indexable page for one part |
| `/repair/pn/<part-number>` | Part-number alias to the canonical part page |
| `/repair/dishwasher` and other category hubs | Pre-rendered category lists |
| `scripts/build-repair-pages.mjs` | Writes the static part, hub and alias pages |
| `GET /api/repair/search` | Search API |
| `GET /api/repair/parts/:id` and `.json` | One part |
| `GET /api/repair/download?format=csv\|json` | Full download |
| MCP `search_repair_index` | Agent search |

The public page and API read the bundled seed. They do not need the D1 tables to be present.

## How to apply the D1 migration

Do **not** apply this to production until the owner asks. Preview deploys of this PR do not run the migration.

```bash
npx wrangler d1 execute emitrun-intake --remote --file=migrations/0017_repair_index.sql
npx wrangler d1 execute emitrun-intake --remote --file=migrations/0018_repair_index_part_numbers.sql
npx wrangler d1 execute emitrun-intake --remote --file=scripts/seed-repair-index.sql
```

0017 is numbered to avoid colliding with open PR #21 (`0016_fulfilment.sql`). The migration is additive: new tables only.

## Licence

EmitRun metadata is CC BY 4.0. Linked files keep their own licences. NC files are `commercial_ok: false` and route through the designer-permission flow.

## Size budget

About 1.4 KB of D1 row data per part, about 140 KB for 100 parts, plus indexes. The JSON seed is about 191 KB. No file bytes are stored.

## Legal note

Information, not legal advice. Directive (EU) 2024/1799 applies from 31 July 2026. Article 5(6) and Annex II are cited on `/repair`. Annex II was checked on the Commission page and EUR-Lex, including domestic local space heaters added by Delegated Directive (EU) 2026/74.

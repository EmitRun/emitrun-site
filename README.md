# EmitRun website

Source for [https://emitrun.com](https://emitrun.com). EmitRun connects people who need a broken or missing part with local makers who have 3D printers.

Early access pilot. Nearby makers are alerted automatically when a request is sent, and the team confirms the match. A request is not a confirmed order. The buyer sees the full price upfront. During the pilot nothing is charged yet. The site opens in dark mode and has a light mode switch.

## What is live

### Find the part

- **Snap a photo:** choose a photo from the camera or your files, or drag, drop or paste one. On desktop, a QR code opens the same page on your phone.
- **Describe it instead:** type a description, or use the microphone inside the text field. Whisper turns the recording into text.
- Matching compares the input with a catalog of **250 household part types**, using both the picture and its description. Confirmed matches can help later photo checks.
- If the input is clearly not a broken household part, EmitRun says so and asks the visitor to describe the part.
- **Safety rule:** unsafe parts, such as heating elements, gas parts, electrical parts, weapons and other safety-critical items, are refused with an explanation.
- If the best matches are close together or uncertain, EmitRun asks **one clarifying question** and reorders the results from the answer.
- Parts that nobody has found a match for can appear as anonymous counts on the [Wanted parts](https://emitrun.com/wanted) board.

### Send a request

1. The buyer picks a match, requests a part that was not matched, or uses the request form to send a 3D file, a link, a photo or a part number.
2. EmitRun shows a **non-binding price estimate in US dollars**. See [docs/PRICE-ESTIMATE.md](docs/PRICE-ESTIMATE.md).
3. The buyer gives a city or postal area, chooses Pickup or Delivery, and adds contact details.
4. Nearby makers are alerted. If the homepage search starts a draft before the form is finished, the draft is cancelled automatically after 10 minutes unless the buyer submits it.

### For makers

- **Printer picker:** makers choose their printers. Each printer has a build volume and supported materials, so requests are not sent to makers whose printers cannot make the part.
- **Job alerts:** the first maker to confirm an offer claims the job, using a signed link that expires after 14 days.
- **Maker page:** each maker gets a personal link, with no login. EmitRun can be installed as a web app. Makers can turn on notification pop-ups and switch themselves online; online status ends automatically after 8 hours.
- **Widening search:** alerts start with online makers in the same postal-code area, widen to the region after 2 minutes, and reach the whole country after 7 minutes. If no eligible maker is nearby, makers elsewhere in the same country are contacted immediately. Offline makers receive email when no online maker is available. See [docs/JOB-ALERTS.md](docs/JOB-ALERTS.md).

### Live status

After sending a request, the buyer gets a personal link to a live status page. It shows the search progress, whether a maker claimed the job, that maker's printer model and the price estimate.

### 3D tools and designers

The homepage also has a 3D workbench that inspects and repairs mesh files entirely in the browser. [Designers](https://emitrun.com/designers) can link their public models, which are shown with the designer's name and licence.

### Repair Index

- **[/repair](https://emitrun.com/repair):** early-access index of Annex II products, spare parts and what you can do. Search by brand, model, part name, OEM part number or category. Each card answers whether you can buy it, print it, whether makers have proven it, and whether it is safe.
- The index stores links, licence, short metadata and file sha256 only. It does not warehouse third-party model files.
- Dataset metadata is CC BY 4.0. Linked files keep their own licences. Download [JSON](https://emitrun.com/data/repair-index.json) or [CSV](https://emitrun.com/data/repair-index.csv).
- Apply `migrations/0017_repair_index.sql` and `scripts/seed-repair-index.sql` to D1 `emitrun-intake` only when the owner asks. The public page and API work from the bundled seed before that.

### AI agents and MCP

The public EmitRun MCP server is **https://emitrun.com/mcp**. It uses Streamable HTTP and needs no API key or sign-in.

Find replacement parts for broken household items, get a USD price estimate, and send a request to nearby makers. Early access pilot. no API key needed. Nearby makers are alerted automatically and the team confirms the match. During the pilot nothing is charged yet.

Add it to an MCP client. Clients differ slightly; if one asks for a transport, choose Streamable HTTP.

```json
{
  "mcpServers": {
    "emitrun": {
      "url": "https://emitrun.com/mcp"
    }
  }
}
```

Claude Code:

```bash
claude mcp add --transport http emitrun https://emitrun.com/mcp
```

| Tool | Access | What it does |
| --- | --- | --- |
| `search_parts` | Read-only | Searches the catalog for a part and returns part pages and public 3D model links, with each model's designer and licence. Returns 10 by default; set `limit` for up to 25. |
| `search_repair_index` | Read-only | Searches the Repair Index of Annex II products and spare parts, including OEM part numbers. Returns buy, print, maker-proof and safety answers, plus indexed file links and licences. |
| `get_estimate` | Read-only | Returns an illustrative USD price estimate for a part, with emitrun.dispatch.v0.1-draft fields. Unknown fee and shipping are null. |
| `search_printers` | Read-only | Lists or searches 3D printers and their build volume, materials and features. Returns 10 by default; set `limit` for up to 25. |
| `request_part` | Write | Sends a text-only request to nearby makers and returns a reference number. Ask the user first. |
| `check_request_status` | Read-only | Checks a request by its reference number and returns its status and next steps. |
| `cancel_request` | Write | Cancels a request by its reference number. Ask the user first. |
| `identify_parts` | Read-only | Looks at one photo and returns the product, parts with a route, inferred material, risk, suggested files and confidence. Photos are not stored. |
| `discover_makers` | Read-only | Live. Coarse count and capability summary of approved makers near a city or postal area. |
| `compare_options` | Read-only | Live. Illustrative USD material, process, price and time options. |
| `create_request` | Write | Live. Returns an approval link. Makers are alerted only after a person opens it. |

#### Example prompts
- Use EmitRun to find a replacement wheel for my dishwasher rack.
- How much would it cost to 3D-print a small PLA drawer clip, about 40 x 25 x 10 mm?
- My dryer knob broke. I'm in postal code 10001. Show me the EmitRun request you would send, and wait for my approval.
- Use EmitRun to check the status of my request ER-AGT-XXXXXXXX.

#### Good to know
- Always ask the user before sending or cancelling a request.
- Send a city or postal area only, never a street address.
- `identify_parts` accepts a photo as base64 or an HTTPS image URL. Other MCP tools stay text-only. The photo is checked in memory and not stored.
- Early access pilot. Nearby makers are alerted automatically and the team confirms the match. Prices are illustrative. The buyer sees the full price upfront. During the pilot nothing is charged yet.
- Some models are for home printing only and cannot be requested from a maker.

See [connection guide](https://emitrun.com/connect), [llms.txt](https://emitrun.com/llms.txt), the [EmitRun protocol](https://github.com/EmitRun/protocol) (MIT) and the [Privacy Notice](https://emitrun.com/privacy). Contact: hello@emitrun.com.

## Privacy

- Location data and other metadata are removed from photos in the browser before they are sent. Photos are stored only if the visitor sends a request, and are deleted after 30 days.
- Voice recordings are discarded after transcription.
- Uploaded 3D files are private and are deleted after 30 days.
- Buyer contact details go only to the maker who claimed the request, after the buyer has submitted it.
- Missed searches and matching outcomes are counted as short anonymous labels.
- No tracking cookies. Visitors can ask for their data to be deleted.

Full details: [Privacy Notice](https://emitrun.com/privacy) (**privacy-v0.16**).

## Free-tier limits

The site runs within free hosting allowances. Hard daily limits can pause non-essential actions; they do not start paid usage.

| Area | Limit |
| --- | --- |
| Photo matching and voice | 10 photos and 10 voice descriptions per visitor per day; 300 AI calls per day shared across the site. Snap now asks the same vision model for a parts list, so each photo uses more output tokens on that one call (up to 1400). |
| Email and notifications | Daily caps per maker and across the site; at most 5 makers alerted per search step |
| File uploads | 25 MB per file and 10 uploads per visitor per day |
| R2 zero-cost guard | 8 GB of private stored data and 500,000 uploads per month; uploads stop if the quota cannot be checked |

Details: [COST-GUARDS.md](COST-GUARDS.md). Do not remove or raise these limits.

## Run the site and tests

Serve this folder with any static server to preview the pages. API endpoints need Cloudflare Pages Functions and the database bindings.

```bash
node --test tests/*.test.mjs
for f in *.js; do node --check "$f"; done
```

Other useful commands:

- `node scripts/build-parts-pages.mjs` regenerates the parts pages from the catalog.
- `node scripts/build-picture-index.mjs` rebuilds the photo matching index.

## Project layout

| Path | Role |
| --- | --- |
| `index.html`, `*.js`, `styles.css` | Homepage, request flows and browser scripts |
| `parts/`, `data/parts.json` | Generated parts catalog pages and data |
| `functions/` | Cloudflare Pages Functions: API, search, maker pages and MCP |
| `docs/AI-DESIGN.md` | Functional AI design drafts, Grok CSG engine, secrets and switch-on |
| `migrations/` | Database migrations |
| `workers/search-widener/` | Scheduled worker that widens unclaimed searches |
| `tests/` | Automated tests |

The site is hosted on Cloudflare Pages and `main` is the live branch. `.github/workflows/deploy-cloudflare-pages.yml` deploys it. Scripts must be same-origin files under the Content Security Policy in `_headers`; Cloudflare Turnstile is the only external script exception. When deploying through the Pages API, send `_headers` as a deployment form field, never as a normal asset. Production deployments notify IndexNow; preview this with `bash scripts/indexnow-ping.sh --dry-run`.

Open a pull request against `main` to contribute. Update the `?v=` query string when changing CSS or JavaScript, and never commit secrets or local backups.

See the [changelog](CHANGELOG.md) for recent changes.

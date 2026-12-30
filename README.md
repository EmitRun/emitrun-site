# EmitRun website

Source for [https://emitrun.com](https://emitrun.com): the public EmitRun site and the client-side 3D DFM / mesh-repair workbench.

The `main` branch is the site currently served at emitrun.com (asset version `?v=20261229-18` on this preview branch).

## Architecture

- **Hosting:** Cloudflare Pages (project `emitrun`). Static files in this repository are the Pages asset root.
- **Intake API:** `functions/api/intake.js` is a Cloudflare Pages Function. It accepts early-access maker and buyer submissions and stores them in Cloudflare D1 through the `DB` binding (database `emitrun-intake`).
- **Browser-only 3D workbench:** STL inspection, the spinning build-plate viewer (`viewer3d.js`), overhang and open-edge overlays, and one-click mesh repair (`mesh-repair.js`) all run in the visitor's browser. Dropped 3D files are not uploaded.
- **Theme:** `theme.js` defaults to dark and stores the Light / Dark choice in `localStorage`.
- **Agent docs:** `llms.txt` and `agent-setup/prompt.md` describe the pilot for AI agents. The open protocol lives separately at [EmitRun/protocol](https://github.com/EmitRun/protocol).

## Content Security Policy

`_headers` sets:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; ...
```

`script-src 'self'` means every script must be a same-origin file. Do not add inline `<script>` blocks, inline event handlers, or third-party CDN scripts. Keep JavaScript in the existing `.js` files. The homepage also contains a non-executable JSON-LD data block (`<script type="application/ld+json">`) for search engines.

When deploying with the Cloudflare Pages API, send `_headers` as a deployment form field. Uploading `_headers` as a normal asset can publish the file and drop the security headers.

## Layout

| Path | Role |
| --- | --- |
| `index.html` | Homepage, intake form, 3D workbench |
| `radar.html` | Public radar page |
| `terms.html`, `privacy.html`, `terms.json` | Pilot terms and privacy |
| `404.html` | Not-found page |
| `styles.css`, `theme.js` | Styles and theme toggle |
| `app.js`, `viewer3d.js`, `mesh-repair.js` | Client-side app, viewer, mesh repair |
| `functions/api/intake.js` | Pages Function for `/api/intake` |
| `_headers` | Security, CSP, and cache headers |
| `llms.txt`, `agent-setup/prompt.md` | Agent-facing pilot notes |

## Local preview

Serve this folder with any static server. The intake function needs Cloudflare Pages Functions and a D1 binding, so a plain static server will not run `/api/intake`.

## Contributing

Open a pull request against `main`. Keep the `?v=` query string consistent across pages when you change CSS or JavaScript, and do not commit `.wrangler/`, archives, secrets, or local backups.

## R2 zero-cost guard

File uploads have mandatory limits: 8 GB of stored data, 500,000 uploads per UTC calendar month, 25 MB per file and 10 uploads per visitor per UTC day. Files are private, use Standard storage and are deleted after 30 days. If the quota cannot be checked, files are not stored. Do not remove or raise these limits. See [COST-GUARDS.md](COST-GUARDS.md). The only external script exception to the Content Security Policy is Cloudflare Turnstile, loaded only when submitting a file while Turnstile is configured.

## Search discovery

Every production deployment to `main` notifies IndexNow with the URLs in `sitemap.xml`. Pull request deployments do not send notifications. The root IndexNow key file is a public domain-verification file and must stay published. To preview the payload without sending anything, run `bash scripts/indexnow-ping.sh --dry-run`. Run `node tests/seo.test.mjs` to check search metadata and crawler files.

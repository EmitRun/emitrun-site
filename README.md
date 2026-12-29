# EmitRun website

Source for [https://emitrun.com](https://emitrun.com): the public EmitRun site and the client-side 3D DFM / mesh-repair workbench.

The `main` branch is the site currently served at emitrun.com (asset version `?v=20261229-17` on this preview branch).

## Architecture

- **Hosting:** Cloudflare Pages (project `emitrun`). Static files in this repository are the Pages asset root.
- **Intake API:** `functions/api/intake.js` is a Cloudflare Pages Function. It accepts early-access maker and buyer submissions and stores them in Cloudflare D1 through the `DB` binding (database `emitrun-intake`).
- **Browser-only 3D workbench:** STL inspection, the spinning build-plate viewer (`viewer3d.js`), overhang and open-edge overlays, and one-click mesh repair (`mesh-repair.js`) all run in the visitor's browser. Dropped 3D files are not uploaded.
- **Theme:** `theme.js` stores the Light / Dark choice in `localStorage`.
- **Agent docs:** `llms.txt` and `agent-setup/prompt.md` describe the pilot for AI agents. The open protocol lives separately at [EmitRun/protocol](https://github.com/EmitRun/protocol).

## Content Security Policy

`_headers` sets:

```
Content-Security-Policy: default-src 'self'; script-src 'self'; ...
```

`script-src 'self'` means every script must be a same-origin file. Do not add inline `<script>` blocks, inline event handlers, or third-party CDN scripts. Keep JavaScript in the existing `.js` files.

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

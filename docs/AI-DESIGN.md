# AI design drafts

When a snap has no exact file, EmitRun can offer an **AI design (draft)** made from the buyer photo. The buyer does nothing extra: generation starts in the background. A maker can tap **Let AI design it** on the job screen, and the buyer can retry.

This stays **off on emitrun.com** unless `AI_DESIGN=on` is set. Branch preview hosts use recorded Grok CSG replies when `XAI_API_KEY` is missing, so the carousel and job screens can show a real knob or clip mesh. Production hosts, including deployment hashes such as `09a1e82d.emitrun.pages.dev`, are not preview hosts. Preview drafts still go through the R2 caps; if a cap is hit, the preview renders in memory and does not write another file. Production drafts count against the same caps and fail closed. Figurines and organic shapes stay out of scope and fall back to **Print file coming**.

A draft is offered only after a print check: the mesh must be closed, a single body, at least 1.2 mm walls, and it must fit a typical home printer. Overhangs are flagged. If the check fails, the job stays on **Print file coming**.

## Engine

1. For functional parts (knobs, clips, brackets, caps, cable clips, spacers) Grok vision receives the buyer photo, the matched label, synonym and fit-class hints, any ruler or scale hint, and a strict JSON schema.
2. The model returns a parametric CSG spec, not executable code. Allowed primitives: cylinder, box, sphere, torus, extruded polygon, thread approximation, knurl. Dimensions are millimetres. The spec also carries transforms, boolean ops, a fit class, and the assumptions it made.
3. The spec is validated (bbox ≤ 256 mm, node count, min wall 1.2 mm) and evaluated with [manifold-3d](https://github.com/elalish/manifold) (Apache-2.0 WASM) inside the Pages Function. The Worker exports STL plus a Bambu-ready 3MF using the existing print profile: 0.2 mm layers, 2 walls, 15% gyroid, 0.4 mm nozzle, PLA default.
4. A correction loop, max 3 rounds, renders orthographic silhouettes and asks Grok whether the draft matches the photo.
5. The draft is stored privately in R2 `emitrun-intake-files` and attached to the request so the maker email and job screen can show the real file.

No OpenSCAD, OpenSCAD WASM, or other AGPL/GPL code is used.

## Model and cost

Default model: **`grok-4.3`**. Checked on [docs.x.ai models](https://docs.x.ai/docs/models) and the [Grok 4.3 model page](https://docs.grok.com/developers/models/grok-4.3.md) on 2 January 2027.

| Model | Vision | Structured outputs | Input / 1M | Output / 1M |
| --- | --- | --- | --- | --- |
| `grok-4.3` (default) | Yes | Yes | $1.25 | $2.50 |
| `grok-4.20-0309-non-reasoning` | Yes | Yes | $1.25 | $2.50 |
| `grok-4.5` / `4.6` / `4.7` | Yes | Yes | $2.00 | $6.00 |

`grok-4.3` is the cheapest capable vision model that also supports structured JSON and a reasoning effort setting. Override with `AI_DESIGN_MODEL`. A typical functional part is one spec call plus one correction call. At about 4,000 input tokens and 800 output tokens per call, that is roughly **$0.01–$0.02 per part**. The daily cap `AI_DESIGN_DAILY_USD` defaults to **1.00**. Missing key, missing spend ledger, or a hit cap fails closed.

## Production secrets and vars

Do not put `XAI_API_KEY` in the repo, in chat, or in a plain Pages variable. Keep `AI_DESIGN` off in production until the owner turns it on.

Dashboard path:

1. Open [Cloudflare dashboard](https://dash.cloudflare.com/) → **Workers & Pages** → **emitrun**.
2. **Settings** → **Variables and Secrets**.
3. Production: add secret `XAI_API_KEY` (Encrypt). Add plain vars `AI_DESIGN=off` (or leave unset), `AI_DESIGN_DAILY_USD=1.00`, optional `AI_DESIGN_MODEL=grok-4.3`.
4. Preview can stay without the key; recorded replies are used.
5. Redeploy after saving.

CLI, typed locally so the value never goes on the command line or into chat:

```bash
npx wrangler pages secret put XAI_API_KEY --project-name=emitrun
```

Wrangler then prompts for the secret. For a plain production flag, use the dashboard **Variables and Secrets** form, or:

```bash
npx wrangler pages secret put AI_DESIGN --project-name=emitrun
```

only if you intend to store the flag as a secret. Prefer a plain variable `AI_DESIGN=off` until switch-on.

This agent cannot set a Pages secret from its environment without the value passing through chat or a command argument. No secret was set.

## Switch on

1. Set `XAI_API_KEY` as a Production secret.
2. Set `AI_DESIGN=on` on Production.
3. Leave `AI_DESIGN_DAILY_USD=1.00` unless the owner raises it.
4. Redeploy `main`.
5. Snap a functional part with no exact file and confirm the carousel shows **AI design (draft)** with a 3D preview.

To switch off: set `AI_DESIGN=off` and redeploy. Preview hosts still work without a key.

## Older hosted mesh providers

TRELLIS, Meshy, Tripo and Hunyuan3D are not used by this engine. Hunyuan3D remains out of scope while the EU, UK or South Korea are in scope.

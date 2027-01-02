# AI design drafts

When a snap has no exact file, EmitRun can offer an **AI design (draft)** made from the buyer photo. The buyer does nothing extra: generation starts in the background. A maker can tap **Let AI design it** on the job screen, and the buyer can retry.

This stays **off on emitrun.com** unless `AI_DESIGN=on` is set. Preview hosts (`*.pages.dev`, not `emitrun.pages.dev`) use the mock provider so the flow can be shown without a paid key. No paid API keys are stored in this repo.

A draft is offered only after a print check: the mesh must be closed, and it must fit a typical home printer.

## Providers

| Provider | Licence | Where it runs | Cost per model | Notes |
| --- | --- | --- | --- | --- |
| Microsoft TRELLIS / TRELLIS.2 | MIT for the model and most code | Self-hosted GPU, about 24 GB | GPU time only. A short cloud GPU job is roughly $0.05–$0.20 if the machine is already warm; idle GPU cost is extra. | Mesh export in the reference code uses NVIDIA packages that are not cleared for commercial use. A commercial deploy needs a replacement export path. |
| Tencent Hunyuan3D 2.0 | Tencent Hunyuan 3D 2.0 Community License | Self-hosted | GPU time only | **The licence does not apply in the European Union, the United Kingdom, or South Korea.** Do not use it for EmitRun while those regions are in scope. |
| Meshy | Paid plans: customer owns the output. Free plan output is CC BY 4.0. | Paid API | Pro is $20/month for 1,000 credits, about 100 assets, so about **$0.20 per model** before retries. | Needs a paid API key. Not added. |
| Tripo | Paid API users generally own the output. Free tier is non-commercial and Tripo keeps rights. | Paid API | Image to 3D is about **$0.20 untextured or $0.30 textured** at $0.01 per credit. | Needs a paid API key. Not added. Free-tier models are not suitable. |

## Recommendation

Use **self-hosted TRELLIS** when AI design is turned on for real jobs, after the mesh export path is replaced with a commercially usable one. Estimated cost is **about $0.10 per job** in GPU time at low volume, plus the cost of keeping a GPU available. Until that host exists, keep the flag off in production and use the mock provider on preview.

Meshy is the fallback if a hosted API is required sooner, at about **$0.20 per model** on the Pro plan. Do not use Hunyuan3D for this product while EU buyers or makers are in scope.

# Price estimate (non-binding)

All estimates are shown in US dollars. Label: "Estimate, not a quote". Early access pilot estimates exclude shipping and the unset platform fee.

Code: `functions/_shared/estimate.js` (server) and `estimate.js` (browser). Rates live in `pricing.config.json`.

## Formula

```
grams            = measured mesh grams, else size estimate, else category grams
support grams    = grams × 10% when supports are likely
material         = (grams + support grams) × material $/kg / 1000
machine hours    = grams / grams_per_hour, or a stated print time
machine          = machine hours × machine $/h for the printer class
setup            = $5 per job
supports         = $1.50 per part when supports are likely
optional         = sanding $5, resin wash and cure $4; basic cleanup is included
subtotal         = material + machine + setup + supports + optional
failure          = 10% for PLA, PETG, and the default material rate; 15% otherwise
raw              = subtotal × (1 + failure)
point            = max($8, raw)
low              = max($8, round(raw × 0.80))
high             = ceil(raw × 1.25)
```

Regional multipliers are stored at 1.0 for every region and are not applied yet.

## Rates

| Item | Value |
| --- | --- |
| PLA, PETG | $22/kg |
| ABS | $23/kg |
| ASA | $28/kg |
| TPU | $35/kg |
| Resin | $30/kg |
| PA / Nylon, PA-CF | default material rate in pricing.config.json unless a named rate is added |
| Compact bedslinger | $1.00/h |
| Enclosed CoreXY | $1.25/h |
| Large format | $2.00/h |
| Resin printer | $1.50/h |
| Setup | $5 per job |
| Supports | $1.50 per part + 10% filament |
| Minimum job | $8 |
| Displayed range | −20% / +25% of the computed point, before the $8 floor |
| Size to grams | mesh grams when known; otherwise bounding box × 25% effective fill × 1.24 g/cm³; otherwise catalog dims |

`grams_per_hour` is the planning rate that makes a 250 g PLA part on the default enclosed CoreXY class equal $27.56 after the 10% reprint allowance.

## Benchmark checks

- 15 g PLA bracket, no supports: **$8.00 ($8–9)**.
- bears-on-the-block, 51 g PLA, supports, 3.5 h on a P1S-class enclosed CoreXY: **$13.32 ($11–17)**.
- 250 g PLA part, no supports: **$27.56 ($22–35)**.

The estimate is not a quote. No payment is taken anywhere.

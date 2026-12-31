# Price estimate (non-binding)

Shown on photo match cards, the final photo-request step, the buyer confirmation and the live status screen. Label: "Estimate. You pay nothing now; the early-access pilot takes no payments."

Code: `functions/_shared/estimate.js` (server) and `estimate.js` (browser, same formula).

## Formula

```
grams  = if the request gives a size L × W × H in mm: max(2, round(L × W × H / 1000 × 0.25 × 1.24))
         else if the part category is known: category grams (below)
         else 20 g
hours  = 0.25 h setup + grams / 15 g per hour
cost   = grams × material cost per gram + hours × €25/h + €2 fixed fee
low    = max(€5, floor(cost × 0.85))
high   = max(low + 2, ceil(cost × 1.25))
```

## Assumptions

| Item | Value |
| --- | --- |
| Maker hourly rate | €25/h (the owner's floor; never lower) |
| Fixed fee | €2 (handling, packing) |
| Print speed | about 15 g per hour, plus 0.25 h setup |
| Material cost | €0.03/g (about €30 per kg filament); TPU €0.04/g; resin €0.06/g |
| Size to grams | bounding box × 25% effective fill × 1.24 g/cm³ |
| Range | −15% to +25% around the cost, rounded to whole euros |
| Category grams | appliance knob 15, dishwasher rack wheel 8, drawer/shelf clip 6, battery cover 12, cable/hose clip 5, small gear or bracket 25, other 20 |

Material is only known when the request text names one (for example "PETG"). Otherwise the default €0.03/g is used.

## Examples

- Drawer/shelf clip (6 g): material €0.18 + time 0.65 h × €25 = €16.25 + €2 = €18.43 → **about €15–24**.
- Small gear or bracket (25 g): material €0.75 + time 1.92 h × €25 = €47.92 + €2 = €50.67 → **about €43–64**.
- Part given as 40 × 25 × 10 mm: 10 cm³ × 0.25 × 1.24 = 3.1 → 3 g: €0.09 + 0.45 h × €25 = €11.25 + €2 = €13.34 → **about €11–17**.

The estimate is not a quote. No payment is taken anywhere.

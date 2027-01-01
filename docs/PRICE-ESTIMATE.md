# Price estimate (non-binding)

All estimates are shown in US dollars. Shown on photo match cards, the final photo-request step, the buyer confirmation and the live status screen. Label: "Estimate. You pay nothing now; the early-access pilot takes no payments."

Code: `functions/_shared/estimate.js` (server) and `estimate.js` (browser, same formula for a single part).

## Formula

```
grams per part = if the request gives a size L × W × H in mm: max(2, round(L × W × H / 1000 × 0.25 × 1.24))
                 else if the part category is known: category grams (below)
                 else 20 g
total grams    = grams per part × quantity
hands-on hours = (15 min + 5 min × (quantity − 1)) / 60
machine hours  = total grams / 30 g per hour
cost           = total grams × material cost per gram + hands-on hours × $27/h + machine hours × $3/h + $2 fixed fee
low            = max($5, floor(cost × 0.85))
high           = max(low, ceil(cost × 1.25))
```

## Reasoning

The previous estimate charged the maker's full hourly rate for every hour the printer ran, which made small household parts look far too expensive. Modern printers run unattended after setup. The maker now earns $27/h for every minute of actual hands-on work (setup, removal and packing), while unattended printing is costed separately at $3/h for electricity, wear and maintenance. The mid-point therefore includes at least $27 per hands-on hour. The lower end of the displayed range is 15% below that mid-point and is only the spread of a non-binding estimate, not a different wage.

## Assumptions

| Item | Value |
| --- | --- |
| Maker hands-on rate | $27/h |
| Hands-on time | 15 min for setup, removal and packing, plus 5 min for each extra part |
| Machine rate | $3/h of unattended printing |
| Print rate | 30 g per hour (planning average for PLA/PETG, also used for other materials) |
| Fixed fee | $2 |
| Material cost | $0.03/g; TPU $0.04/g; resin $0.06/g. Named snap-parts materials use the same rates: PLA, PETG, ABS, ASA, PA and PA-CF at the default rate. |
| Size to grams | bounding box × 25% effective fill × 1.24 g/cm³ |
| Range | 85% to 125% of the cost, rounded outward to whole dollars; low end at least $5 |
| Category grams | appliance knob 15, dishwasher rack wheel 8, drawer/shelf clip 6, battery cover 12, cable/hose clip 5, cable protector or charger cord saver 5, small gear or bracket 25, other 20 |

Print-rate check: Bambu Lab profiles allow up to about 12–25 mm³/s for PLA, roughly 54–112 g/h at 1.24 g/cm³, but actual parts average less because of acceleration, outer walls and heating. 30 g/h remains a reasonable planning value. No single authoritative average was found.

Material is only known when the request text names one (for example "PETG"). Otherwise the default $0.03/g is used.

## Examples

- Drawer/shelf clip: 6 g. Material $0.18 + hands-on $6.75 + machine $0.60 + fee $2.00 = $9.53 → **about $8–12**.
- USB or Lightning cable protector: 5 g. Material $0.15 + hands-on $6.75 + machine $0.50 + fee $2.00 = $9.40 → **about $7–12**.
- Small gear or bracket: 25 g. Material $0.75 + hands-on $6.75 + machine $2.50 + fee $2.00 = $12.00 → **about $10–15**.
- Two drawer/shelf clips: 12 g. Material $0.36 + hands-on $9.00 + machine $1.20 + fee $2.00 = $12.56 → **about $10–16**.

Even a very small single part costs $8.75 before material and machine time (15 min at $27/h plus the $2 fee), because every requested job includes hands-on setup and packing.

The estimate is not a quote. No payment is taken anywhere.

## Uploaded STL and 3MF files

The buyer browser measures the mesh before submission without uploading it for the check. Coordinates are millimetres, except 3MF files that declare another unit.

- Volume V (mm³) is the absolute sum of signed tetrahedra formed by the mesh triangles; surface area A is the sum of triangle areas.
- Wall and surface shell S = min(V, A × 0.8 mm), approximating two 0.4 mm walls.
- Printed volume = S + 20% × (V − S).
- Estimated grams = printed volume / 1000 × 1.24 g/cm³ for PLA. Supports, brim and purge material are not included.
- The price uses the same formula above with these grams instead of the bounding-box estimate. The displayed upload price is for one part; the submitted request applies its quantity.
- A printer fits when the three dimensions, sorted from smallest to largest, each fit within that printer's sorted build dimensions (the part may be rotated). Printers without known build dimensions are not counted.
- Warnings: an open, inconsistent or unreadable mesh; no fitting printer; a tiny STL (largest dimension under 10 mm, possibly inches); or a huge part (over 1000 mm or over 1000 g). Open-mesh volume and weight may be inaccurate.

The validated browser measurements are sent with the request. Maker matching uses the measured size, and stored estimates use the measured grams.

The unified upload panel uses one estimate everywhere. After a mesh repair, its price, details, copied agent data and transferred request measurements use the fixed mesh.

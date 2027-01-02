# Material table for snap-parts guidance

This table is EmitRun's own summary for the snap-parts material step. Values are copied from the named manufacturer technical data sheets or product pages below. They are typical test-bar figures, not a promise for a printed spare part.

The buyer takes a photo. Use is inferred from the identified product and part. There are no required questions.

Labels: **Early access pilot**, **Estimate, not a quote**, **Guidance, not a guarantee**.

Heat deflection temperature (HDT) is the ISO 75 or ASTM D648 value at 0.45 MPa unless noted.

| Material | HDT | UV | Water | Flexibility | Strength | Print difficulty | Enclosure | Hardened nozzle | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PLA | 55 °C (0.45 and 1.80 MPa) | Poor for long outdoor sun | Low uptake (0.13% in 24 h) | Rigid, low flex | Tensile yield 57 ± 1 MPa filament | Easy | No | No | [Prusament PLA TDS v1.1](https://prusament.com/wp-content/uploads/2022/10/PLA_Prusament_TDS_2021_10_EN.pdf) |
| PETG | 68 °C (0.45 and 1.80 MPa) | Better than PLA; not the outdoor pick | Low uptake (0.07% in 24 h) | Slightly tougher than PLA | Tensile yield 46 ± 1 MPa filament | Easy to medium | No | No | [Prusament PETG TDS v1.1](https://prusament.com/wp-content/uploads/2022/10/PETG_Prusament_TDS_2021_10_EN.pdf) |
| ABS | 87 °C at 0.45 MPa; 84 °C at 1.8 MPa | Limited; yellows in sun | Saturated uptake 0.65% at 25 °C, 55% RH | Tough | Tensile 33 ± 3 MPa XY | Hard; warps | Yes | No | [Bambu Lab ABS TDS V3.0](https://wiki.bambulab.com/filament-acc/abs-asa-pc/bambu_abs_technical_data_sheet_v3.pdf); enclosure required on the [Bambu ABS product page](https://us.store.bambulab.com/products/abs-filament) |
| ASA | 93 °C at 0.45 MPa; 86 °C at 1.80 MPa | High; Prusa lists outdoor use | Low uptake (0.16% in 24 h) | Medium | Tensile yield 40 ± 1 MPa filament | Medium to hard; warps | Recommended | No | [Prusament ASA TDS](https://prusament.com/wp-content/uploads/2022/10/ASA_Prusament_TDS_2022_16_EN.pdf); [Prusament ASA page](https://prusament.com/materials/prusament-asa/) |
| TPU | 78.6 °C at 1.80 MPa (0.45 MPa not listed) | Moderate | Very low uptake (0.02% in 24 h) | High; Shore A 92 | Filament tensile 64 ± 3 MPa | Medium; slow | No | No | [Prusament TPU 95A TDS v1.0](https://assets.prusa3d.com/media/file/69448e85-3569-4b68-a033-0fe9d36d0a61.pdf) |
| PA / Nylon | 58.7 °C at 0.45 MPa as printed; 122.5 °C after annealing | High | Hygroscopic; dry before printing | Medium | Tensile yield 38.3 MPa XY | Hard | Yes, 55 ± 5 °C chamber | No; brass nozzle listed | [Prusament PA11 page](https://prusament.com/materials/prusament-pa11/); [Prusa PA11 announcement](https://blog.prusa3d.com/prusament-pa11-natural-material-with-extreme-mechanical-and-chemical-resistance_137458/) |
| PA-CF | 192 °C at 0.45 MPa; 152 °C at 1.80 MPa | High, filled nylon | 0.20% in 24 h; still dry the spool | Stiffer than unfilled PA | Tensile yield 42–49 MPa printed | Hard | Recommended | Yes | [Prusament PA11 Carbon Fiber TDS](https://prusament.com/wp-content/uploads/2022/08/TDS_PA11CFB.pdf) |
| Standard resin | 73.1 °C at 0.45 MPa post-cured; 58.4 °C at 1.8 MPa | Indoor models; can age in sun | Wash and cure | Rigid, lower elongation | Ultimate tensile 65 MPa post-cured | Medium; wash and cure | Resin printer | No | [Formlabs Standard Resin MDS](https://formlabs-media.formlabs.com/datasheets/Standard-DataSheet.pdf) |
| Tough resin | 66 °C at 0.45 MPa; 53 °C at 1.8 MPa post-cured | Formlabs cites indoor aging data | Wash and cure | High; 155% elongation at break | Ultimate tensile 34 MPa post-cured | Medium; wash and cure | Resin printer | No | [Formlabs Tough 1500 Resin V2](https://formlabs.com/products/tough-1500-resin/) |

## Context map

Inference lives in `CONTEXT_MAP` in `functions/_shared/materials.js`. Each hit stores conditions and a source such as `inferred from: dishwasher rack`.

| Context | Inferred conditions | Default material |
| --- | --- | --- |
| Dishwasher | hot water 65–75 °C, detergent | ASA (PETG is an alternative; not PLA) |
| Washing machine | water, vibration | PETG |
| Fridge | cold 0–8 °C, humidity, brittleness | PETG |
| Car interior | up to ~80 °C, UV | ASA |
| Outdoor / garden | UV, rain | ASA |
| Vacuum | impact, clips | PETG |
| Kitchen utensil | food contact | Red, not printable |
| Toy | child safety caution | Amber caution |
| Gasket / flex | flexing | TPU |
| Decorative only | indoor decorative | PLA |
| Uncertain functional part | details uncertain | PETG, not PLA |

If inference confidence is low, the page may show one optional line, with the default already chosen: "We picked PETG for this part. Change?" The flow is never blocked.

## Maker check

The job sent to the maker includes the inferred conditions and the reason. On the claim page the maker can confirm the material or suggest another before printing. That sits next to the estimate versus the final price. Changes are logged in `material_feedback` when the table exists.

## Maker matching

If the material needs an enclosure or a hardened nozzle, the request carries `maker_requirements`, plus `enclosed` (the printer field on main and on PR #21) and `hardened_nozzle`.

Declared printer cards store `nozzle_type` (`brass` or `hardened`) and `enclosed`. Discovery and job routing use those fields when the maker has saved printers. Until the printer migration is applied, routing keeps the existing picker rules.

## Part Passport outcome feedback

TODO: store outcome feedback on the Part Passport, for example `held up after N months in X`, so later recommendations can learn from real results.

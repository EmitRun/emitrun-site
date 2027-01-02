# Changelog

## 2027-01-02

- Functional AI design drafts can be built from a Grok vision CSG spec and manifold-3d. Production stays off unless `AI_DESIGN=on`. Preview uses recorded replies when no key is set. Figurines stay on Print file coming. Production deployment hashes stay on the production R2 caps.
- Snap results that hold a real mesh show the photo first, then cross-fade into an auto-fitted 3D model, with a Photo | 3D switch. Printables matches stay photo-only. On a phone the photo or 3D viewer fills the sheet, with the option dots, price line and action bar kept at the bottom. A describe search drops the previous snap photo, and a made-for-you draft uses Yes, this one.
- Snap previews show a real model thumbnail, a public mesh, or a parametric cable sleeve. A generic box is not used as a stand-in, and the card camera fits the part. The sheet header stays “Your part”, and a Printables image fills the preview.
- Snap a photo keeps the mobile result on one screen: a small photo and match line, a 3D preview with numbered options, one price line, and a sticky action bar. Closing the sheet keeps the snap as a bottom chip, and refresh restores it. When a cable cannot be printed, the result says a local maker can print a clip, strain relief, or organiser. With no exact file, the route is AI design when that flag is on, otherwise "We'll have it designed for you".
- Hidden plain-words translator maps everyday descriptions in seven languages to canonical part terms for catalog search, Repair Index search, Printables queries, snap tie-break and MCP search. Buyers still see their own words. Phrase matches log to snap_match_events when 0020 is applied; extra columns in 0022 stay optional.
- Maker job emails always include a human part name and a way to get the printable file, including photo-only jobs. AI design drafts stay off in production.
- Added printer fit fingerprint under the hood. A new printer is Ready for orders for everyday parts. Precision orders stay optional: print a small test card and snap a photo. Maker and buyer screens do not show millimetre values. Calibration UI stays hidden until the fit migration is applied.
- Snap a photo shows a Best match and Other options carousel with real 3D previews, a Compare with my photo overlay, and a Made for you draft when there is no exact file. Match choices are logged only after migration 0020 is applied.
- Catalog previews use a public source thumbnail when the model file is not available through a normal public link. The carousel lists exact or close matches only.
- Added maker printer cards on /maker: catalog model, nozzle, enclosure, filament slots, maker-set status, and job matching from declared printers. Public pages show aggregate capability only. Production stays fail-soft until the printer migration is applied.

## 2027-01-01

- Homepage Snap a photo names a vacuum extension tube from the photo, ranks that object first, and keeps the last snap sheet after reload.
- Homepage Snap a photo can list every visible part, with a route and next step for each part, and a printable parts kit marked Early access pilot / Estimate, not a quote.
- Snap a photo infers material, risk and maker needs from the product and part. The buyer is not asked use questions. Guidance, not a guarantee.
- Added the `identify_parts` MCP and OpenAPI tool. Photos are checked with the existing vision model and not stored.
- Added a print facts strip on the request card and the 3D inspector: print time, parts, layer height, nozzle, material, weight, supports, and printer fit, labelled Estimate, not a quote.
- Added the Repair Index v1: a public product-to-spare-part index at /repair, with search, filters, JSON/CSV download, API endpoints and the MCP tool search_repair_index. The index stores links, licence and metadata only.
- Added verified OEM part numbers and designer material hints to the Repair Index. Search matches part numbers exactly after ignoring leading zeros, spaces and dashes.
- Added indexable Repair Index pages for each part, part-number aliases, category hubs, sitemap entries and Product structured data.
- Added an early-access fit check in the 3D inspector: a licensed reference board can be placed inside an uploaded case, with snap, 90-degree rotate, millimetre nudge, and an approximate clearance readout.
- Added maker capabilities, dashboard, job dataset, and part passports.

## 2026-12-31

- Added maker job alerts, one-time claims and job-email opt-out.
- Added the printer picker, live request status and non-binding USD price estimates.
- Added maker notification pop-ups, the online switch, early-start search, and widening search up to the whole country, with immediate email to offline makers when needed.
- Added photo upload options, drag and drop, a desktop QR code and voice descriptions. The homepage keeps one Snap a photo button and puts the microphone inside the description field.
- Added not-a-part detection, a clarifying question and broader safety checks; expanded the catalog to 250 part types.
- Made homepage panels closable and cleaned up the homepage layout.

## 2026-12-30

- Added private file uploads with fixed usage limits, and request alert and confirmation emails.
- Added parts search, the agent API and the MCP server.
- Added the homepage photo-to-request flow, using both picture and keyword matching.
- Expanded the catalog to 100 part types, added the Wanted parts board and learning from confirmed photos.
- Added refusal of unsafe part requests, and improved photo privacy.
- Added the designers page and the Agents page.

## 2026-12-29

- Decluttered the homepage and set US dollars as the default.
- Added local pickup intake and requests by file, photo or part number.

## 2026-12-28

- Initial public release of the website, with a 3D viewer and mesh repair, dark mode and automated deployment.
- Added maker and print-farm information for AI agents.

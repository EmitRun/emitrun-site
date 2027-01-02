# Maker and buyer job flow

Early access pilot. Estimates are not quotes. Nothing is charged. The buyer is never asked to answer extra questions.

## Why the job email lost the model

The older email for `ER-BUY-LTEMTU6S` was an early draft. That draft stored a catalog part and a Printables link, so the email could show the part page and the model button.

The later email for `ER-BUY-GLX5B7Z3` was a photo request. The buyer chose none of the suggestions. The saved request has the raw photo labels `orange, plastic, figurine, toy`, a stored photo, and no model link. The email template only printed a part page or Printables button when those fields were already present, and it had no photo-only fallback. The first alert also goes out when the search starts, before the photo is stored, so that email had no file and no photo.

The carousel and the training log did not remove a file from this request. The request never had one.

## Screens

### Job alert email and phone pop-up

Before: part name could be raw labels, and a photo job had only Accept, Maker page, and Stop emails.

After: human part name, rough earnings, area, material, grams, print time, a file path, and one Accept button. First maker to accept gets the job.

### Accept screen

Before: a form with price, payment methods, and I'll take it.

After: one card with the photo, the file path, and Accept as the main action. Price stays on the same screen so the buyer still sees it.

### Your job

Before: contact details and a model link only when a catalog match existed.

After: download the printable file, open it in Bambu Studio, and see the printer and filament. Let AI design it appears only when AI design is on.

### Printing

One action: Start printing, then Print finished.

### Photo proof

One action: send a photo of the finished part.

### Handoff

One action: mark handed off or picked up.

### Earnings

Show the estimate and that the pilot has not charged anything.

### Buyer status

Request received, maker found, printing, on the way. The buyer does not tap to answer questions.

## Deferred

Live printer progress still uses the time the maker enters. Photo proof on the claim page still uses the existing dashboard upload. Production AI design stays off until a provider is chosen and the flag is set.

// EmitRun parts catalog: the single source for /parts/ pages and GET /api/agent/parts.
// data/parts.json is generated from this file (see tests/ai-answer.test.mjs).
export const PILOT_NOTE =
  "EmitRun is an invite-only, unpaid early-access pilot. A request is an expression of interest only: no order is placed, nothing is printed or charged, and every request gets a human feasibility review.";

export const PARTS = [
  {
    slug: "appliance-knob",
    name: "Appliance knob",
    title: "Broken Dryer or Oven Knob",
    summary: "A cracked, stripped or missing knob on a dryer, oven, washing machine, hob or similar appliance.",
    keywords: ["knob", "dial", "dryer", "oven", "washing machine", "washer", "hob", "stove", "cooker", "timer knob", "control knob", "selector"],
    fit: "Knobs are usually small, rigid plastic parts, which makes them one of the most realistic parts to 3D print.",
    send: "A photo of the broken knob and of the shaft it sits on (take the broken knob off if you can), plus the appliance brand and model number from the rating label.",
    caution: "Knobs next to heat, such as oven or hob knobs, need a heat-resistant material. Say which appliance it is so this can be checked."
  },
  {
    slug: "dishwasher-rack-wheel",
    name: "Dishwasher rack wheel or clip",
    title: "Broken Dishwasher Rack Wheel",
    summary: "A dishwasher rack wheel, roller or rack clip that is cracked, worn flat or missing, so the rack no longer rolls.",
    keywords: ["dishwasher", "rack wheel", "rack roller", "rack clip", "dish rack", "wheel", "roller", "basket wheel"],
    fit: "Rack wheels and clips are small plastic parts with simple shapes, so they are often realistic to 3D print.",
    send: "A photo of the rack corner and the broken wheel or clip, with a ruler next to it if possible, plus the dishwasher brand and model number.",
    caution: "Dishwashers get hot and wet. Mention that it is for a dishwasher so a suitable material can be considered."
  },
  {
    slug: "drawer-shelf-clip",
    name: "Drawer or shelf clip",
    title: "Broken Drawer or Shelf Clip",
    summary: "A broken drawer runner clip, shelf support pin, cabinet clip or furniture connector, including many flat-pack furniture clips.",
    keywords: ["drawer", "drawer clip", "shelf", "shelf clip", "shelf pin", "shelf support", "cabinet", "runner", "flat-pack", "furniture clip", "bracket clip"],
    fit: "Clips and shelf supports are small and mostly rigid, so 3D printing is often realistic. Clips that must flex a lot may need a different material.",
    send: "A photo of the broken clip and where it sits, with a ruler or coin for scale, plus the furniture or product name and any model or article number.",
    caution: "If the clip carries heavy weight, say so, because strength and material matter."
  },
  {
    slug: "battery-cover",
    name: "Battery cover",
    title: "Lost or Broken Battery Cover",
    summary: "A lost, cracked or snapped battery cover or battery door for a remote control, toy, camera, keyboard, scale or similar device.",
    keywords: ["battery cover", "battery door", "battery lid", "remote", "remote control", "toy", "camera", "keyboard", "scale"],
    fit: "Battery covers are thin plastic parts. Many can be 3D printed, but very thin snap tabs can be fragile.",
    send: "A photo of the battery compartment without the cover, and of the cover if you still have it, plus the device brand and model number.",
    caution: "Small snap-fit tabs are the hardest part to reproduce. A photo of the compartment helps a lot."
  },
  {
    slug: "cable-hose-clip",
    name: "Cable or hose clip",
    title: "Broken Cable or Hose Clip",
    summary: "A broken cable clip, hose clip, pipe clamp, cord holder or vacuum hose clip.",
    keywords: ["cable clip", "hose clip", "hose clamp", "pipe clip", "cord holder", "cable holder", "vacuum hose", "clip", "clamp"],
    fit: "Cable and hose clips are small parts and are often realistic to 3D print.",
    send: "A photo of the broken clip and of the cable or hose it holds, with a ruler for scale, plus the product brand and model number if it belongs to an appliance.",
    caution: "Do not use a printed clip for gas lines, mains electrical safety parts or pressurised systems."
  },
  {
    slug: "small-gear-bracket",
    name: "Small gear or bracket",
    title: "Broken Small Gear or Bracket",
    summary: "A small broken plastic gear, cog, mounting bracket or holder from a printer, appliance, toy or household device.",
    keywords: ["gear", "cog", "small gear", "plastic gear", "bracket", "mount", "mounting bracket", "holder", "printer gear"],
    fit: "Small gears and brackets can often be 3D printed, but gears need accurate teeth and the right material to last.",
    send: "A photo of the broken gear or bracket, ideally with the intact part or its matching gear, plus the product brand and model number. A 3D file (STL, 3MF or STEP) helps if you have one.",
    caution: "Gears that carry high load or run at high speed may wear quickly when printed. Say what the part drives."
  },
  {
    "slug": "bosch-dishwasher-rack-wheel",
    "brand": "Bosch",
    "name": "Bosch dishwasher rack wheel",
    "title": "Broken Bosch Dishwasher Rack Wheel",
    "summary": "A rack wheel or roller on a Bosch dishwasher that is cracked, worn flat or missing, so the upper or lower rack no longer rolls smoothly.",
    "keywords": [
      "bosch",
      "bosch dishwasher",
      "bosch dishwasher rack wheel",
      "dishwasher",
      "rack wheel",
      "rack roller",
      "basket wheel"
    ],
    "fit": "Rack wheels and clips are small plastic parts with simple shapes, so they are often realistic to 3D print.",
    "send": "A photo of the rack corner and the broken wheel, with a ruler next to it if possible, plus the Bosch model number (and E-Nr, if shown) from the rating plate on the door edge or frame.",
    "caution": "Dishwashers get hot and wet. Mention that it is for a dishwasher so a suitable material can be considered.",
    "parent": "dishwasher-rack-wheel"
  },
  {
    "slug": "bosch-dishwasher-cutlery-basket-clip",
    "brand": "Bosch",
    "name": "Bosch dishwasher cutlery basket clip",
    "title": "Broken Bosch Dishwasher Cutlery Basket Clip",
    "summary": "A clip, handle clip or small holder on a Bosch dishwasher cutlery basket that is cracked or snapped, so the basket no longer holds together or hangs in place.",
    "keywords": [
      "bosch",
      "bosch dishwasher",
      "cutlery basket",
      "cutlery basket clip",
      "cutlery tray clip",
      "basket clip",
      "dishwasher"
    ],
    "fit": "Small basket clips are mostly rigid plastic, so 3D printing is often realistic.",
    "send": "A photo of the cutlery basket and the broken clip, with a ruler or coin for scale, plus the Bosch model number from the rating plate on the door edge or frame.",
    "caution": "Small clips can be under tension. Say whether the clip carries weight or only holds the basket together.",
    "parent": "dishwasher-rack-wheel"
  },
  {
    "slug": "miele-dishwasher-rack-wheel",
    "brand": "Miele",
    "name": "Miele dishwasher rack wheel",
    "title": "Broken Miele Dishwasher Rack Wheel",
    "summary": "A rack wheel or roller on a Miele dishwasher that is cracked, worn or missing, so the rack is hard to pull out.",
    "keywords": [
      "miele",
      "miele dishwasher",
      "miele dishwasher rack wheel",
      "dishwasher",
      "rack wheel",
      "rack roller",
      "basket wheel"
    ],
    "fit": "Rack wheels and clips are small plastic parts with simple shapes, so they are often realistic to 3D print.",
    "send": "A photo of the rack corner and the broken wheel, with a ruler next to it if possible, plus the Miele model number from the rating plate on the door edge or frame.",
    "caution": "Dishwashers get hot and wet. Mention that it is for a dishwasher so a suitable material can be considered.",
    "parent": "dishwasher-rack-wheel"
  },
  {
    "slug": "whirlpool-dryer-knob",
    "brand": "Whirlpool",
    "name": "Whirlpool dryer knob",
    "title": "Broken Whirlpool Dryer Knob",
    "summary": "A program or timer knob on a Whirlpool dryer that is cracked, stripped inside or missing, so the dial no longer turns the control.",
    "keywords": [
      "whirlpool",
      "whirlpool dryer",
      "whirlpool dryer knob",
      "dryer",
      "dryer knob",
      "knob",
      "dial",
      "timer knob"
    ],
    "fit": "Knobs are usually small, rigid plastic parts, which makes them one of the most realistic parts to 3D print.",
    "send": "A photo of the broken knob and of the shaft it sits on (take the broken knob off if you can), plus the Whirlpool model number from the rating plate, often inside the door opening or on the back.",
    "caution": "If the knob is loose because the shaft itself is broken, say so, because the shaft may not be a printable part.",
    "parent": "appliance-knob"
  },
  {
    "slug": "samsung-washer-knob",
    "brand": "Samsung",
    "name": "Samsung washing machine knob",
    "title": "Broken Samsung Washing Machine Knob",
    "summary": "A program selector knob on a Samsung washing machine that is cracked, stripped or missing.",
    "keywords": [
      "samsung",
      "samsung washer",
      "samsung washing machine",
      "samsung washer knob",
      "washing machine",
      "washer",
      "knob",
      "dial",
      "selector"
    ],
    "fit": "Knobs are usually small, rigid plastic parts, which makes them one of the most realistic parts to 3D print.",
    "send": "A photo of the broken knob and of the shaft it sits on, plus the Samsung model number from the rating plate, often on the back or inside the door.",
    "caution": "Some washer knobs also press in as a button. Mention this if yours does, because the inside shape matters.",
    "parent": "appliance-knob"
  },
  {
    "slug": "lg-washer-knob",
    "brand": "LG",
    "name": "LG washing machine knob",
    "title": "Broken LG Washing Machine Knob",
    "summary": "A program selector knob on an LG washing machine that is cracked, stripped or missing.",
    "keywords": [
      "lg",
      "lg washer",
      "lg washing machine",
      "lg washer knob",
      "washing machine",
      "washer",
      "knob",
      "dial",
      "selector"
    ],
    "fit": "Knobs are usually small, rigid plastic parts, which makes them one of the most realistic parts to 3D print.",
    "send": "A photo of the broken knob and of the shaft it sits on, plus the LG model number from the rating plate, often on the back or inside the door.",
    "caution": "Some washer knobs also press in as a button. Mention this if yours does, because the inside shape matters.",
    "parent": "appliance-knob"
  },
  {
    "slug": "ikea-drawer-clip-shelf-pin",
    "brand": "IKEA",
    "name": "IKEA drawer clip or shelf pin",
    "title": "Broken IKEA Drawer Clip or Shelf Pin",
    "summary": "A broken drawer runner clip, drawer stop, shelf support pin or connector on IKEA furniture such as a chest of drawers, wardrobe or shelf.",
    "keywords": [
      "ikea",
      "ikea drawer",
      "ikea drawer clip",
      "ikea shelf pin",
      "ikea shelf support",
      "drawer clip",
      "shelf pin",
      "shelf support",
      "flat-pack",
      "furniture clip"
    ],
    "fit": "Clips and shelf supports are small and mostly rigid, so 3D printing is often realistic.",
    "send": "A photo of the broken clip or pin and where it sits, with a ruler or coin for scale, plus the IKEA product name and article number from the label or stamp on the furniture.",
    "caution": "If the clip or pin carries heavy weight, say so, because strength and material matter.",
    "parent": "drawer-shelf-clip"
  },
  {
    "slug": "dyson-vacuum-clip",
    "brand": "Dyson",
    "name": "Dyson vacuum clip",
    "title": "Broken Dyson Vacuum Clip",
    "summary": "A broken clip, catch, tool holder or wand clip on a Dyson vacuum cleaner, so an attachment or the wand no longer stays in place.",
    "keywords": [
      "dyson",
      "dyson vacuum",
      "dyson clip",
      "dyson vacuum clip",
      "vacuum clip",
      "wand clip",
      "tool holder",
      "catch",
      "clip"
    ],
    "fit": "Vacuum clips are small parts and are often realistic to 3D print, though clips that must flex a lot may need a different material.",
    "send": "A photo of the broken clip and where it sits, with a ruler or coin for scale, plus the Dyson model name or number from the rating label, often on the body or near the battery.",
    "caution": "Clips that flex every time you use them can wear. Say how often the clip is opened.",
    "parent": "cable-hose-clip"
  },
  {
    "slug": "philips-shaver-trimmer-comb-clip",
    "brand": "Philips",
    "name": "Philips shaver or trimmer comb clip",
    "title": "Broken Philips Shaver or Trimmer Comb Clip",
    "summary": "A broken clip, click-on comb attachment or guard on a Philips shaver, beard trimmer or hair clipper, so the comb no longer clicks on or stays at the right length.",
    "keywords": [
      "philips",
      "philips shaver",
      "philips trimmer",
      "comb clip",
      "comb attachment",
      "trimmer comb",
      "clipper guard",
      "guard",
      "clip"
    ],
    "fit": "Comb clips and small attachments are often realistic to 3D print, but the click-on tabs must be accurate.",
    "send": "A photo of the broken comb or clip and of the shaver or trimmer head it clicks onto, with a ruler for scale, plus the Philips model number (often starting with letters such as QP, MG, BT or S) from the device or its packaging.",
    "caution": "Parts that touch skin should be smooth. Mention if the comb sets a cutting length.",
    "parent": "small-gear-bracket"
  },
  {
    "slug": "remote-control-battery-cover",
    "brand": null,
    "name": "remote control battery cover",
    "title": "Lost or Broken Remote Control Battery Cover",
    "summary": "A lost, cracked or snapped battery cover on a TV, audio, air conditioner or streaming remote control, of any brand.",
    "keywords": [
      "remote",
      "remote control",
      "remote battery cover",
      "tv remote",
      "battery cover",
      "battery door",
      "battery lid",
      "universal"
    ],
    "fit": "Battery covers are thin plastic parts. Many can be 3D printed, but very thin snap tabs can be fragile.",
    "send": "A photo of the battery compartment without the cover, and of the cover if you still have it, plus the remote or device brand and model number, often printed inside the battery compartment.",
    "caution": "Small snap-fit tabs are the hardest part to reproduce. A photo of the compartment helps a lot.",
    "parent": "battery-cover"
  },
  {
    "slug": "garden-hose-clip",
    "brand": null,
    "name": "garden hose clip or holder",
    "title": "Broken Garden Hose Clip or Holder",
    "summary": "A broken garden hose clip, hose guide, wall holder or connector clip, so the hose is no longer held or guided.",
    "keywords": [
      "garden hose",
      "garden hose clip",
      "hose clip",
      "hose holder",
      "hose guide",
      "hose hanger",
      "hose connector clip",
      "clip"
    ],
    "fit": "Hose clips and holders are small parts and are often realistic to 3D print, though outdoor parts need a material that copes with sun and weather.",
    "send": "A photo of the broken clip or holder and of the hose, with a ruler for scale, plus the brand and model number if it belongs to a hose reel or watering product.",
    "caution": "Outdoor parts are exposed to sunlight and frost. Say if it will be used outside.",
    "parent": "cable-hose-clip"
  },
  {
    "slug": "nespresso-drip-tray-part",
    "brand": "Nespresso",
    "name": "Nespresso drip tray part",
    "title": "Broken Nespresso Drip Tray Part",
    "summary": "A broken drip tray, drip tray grid, grid clip or small tray part on a Nespresso coffee machine.",
    "keywords": [
      "nespresso",
      "nespresso drip tray",
      "drip tray",
      "drip tray grid",
      "coffee machine",
      "tray clip",
      "tray"
    ],
    "fit": "Drip tray parts are often simple shapes, so 3D printing can be realistic, but parts that touch drinks need a suitable material.",
    "send": "A photo of the drip tray and the broken part, with a ruler for scale, plus the Nespresso machine model name or number from the label on the bottom or back.",
    "caution": "Parts that touch drinks or sit in water need a food-contact suitable material. Say if the part touches coffee or water.",
    "parent": "small-gear-bracket"
  }
];

// Curated links only: model files and images remain on their original sites.
const PUBLIC_MODELS = {
  "appliance-knob": [
    {"title": "Universal Knob", "designer": "Pieter.L", "license": "Standard Digital File License", "source": "Printables", "url": "https://www.printables.com/model/907886-universal-knob"},
    {"title": "Customizable Oven Knobs", "designer": "Kayden Asay", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/1346234-customizable-oven-knobs"},
    {"title": "Oven Knob (Beko Brand)", "designer": "Steven Robinson", "license": "CC BY-NC", "source": "Printables", "url": "https://www.printables.com/model/562847-oven-knob-beko-brand"},
  ],
  "dishwasher-rack-wheel": [
    {"title": "Bosch Dishwasher Wheel", "designer": "ScooterMAC", "license": "CC BY-NC", "source": "Printables", "url": "https://www.printables.com/model/509143-bosch-dishwasher-wheel"},
    {"title": "Top Rack Wheel and Clip for Bosch Dishwasher", "designer": "cedarrapidsboy", "license": "CC0", "source": "Printables", "url": "https://www.printables.com/model/174190-top-rack-wheel-and-clip-for-bosch-dishwasher"},
    {"title": "Dishwasher rack wheel holder - Miele 10 mm - Spülmaschine", "designer": "flow", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/533911-dishwasher-rack-wheel-holder-miele-10-mm-spulmasch"},
  ],
  "drawer-shelf-clip": [
    {"title": "Drawer track clip", "designer": "Wyldesyde007", "license": "CC BY-NC", "source": "Printables", "url": "https://www.printables.com/model/357785-drawer-track-clip"},
    {"title": "Ikea Nordli drawer fixation clips", "designer": "MOO", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/74029-ikea-nordli-drawer-fixation-clips"},
    {"title": "Ikea Komplement Shelf Pin super strong replacement", "designer": "Bob", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/603657-ikea-komplement-shelf-pin-super-strong-replacement"},
  ],
  "battery-cover": [
    {"title": "Hess Toy Truck Battery Cover", "designer": "Inevergiveup", "license": "CC BY", "source": "Printables", "url": "https://www.printables.com/model/454958-hess-toy-truck-battery-cover"},
    {"title": "Battery cover for a toy laptop", "designer": "tearandfix", "license": "GNU General Public License v2.0", "source": "Printables", "url": "https://www.printables.com/model/719845-battery-cover-for-a-toy-laptop"},
    {"title": "Sherwood Remote Control Battery Cover", "designer": "delecti", "license": "CC BY", "source": "Printables", "url": "https://www.printables.com/model/1485760-sherwood-remote-control-battery-cover"},
  ],
  "cable-hose-clip": [
    {"title": "Universal cable wall clip / holder / organizer", "designer": "ImproveMan", "license": "CC BY-SA", "source": "Printables", "url": "https://www.printables.com/model/411592-universal-cable-wall-clip-holder-organizer"},
    {"title": "Simple cable clip", "designer": "CharlesTownsend", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/1166747-simple-cable-clip"},
    {"title": "Simple Cable Clips", "designer": "Creative Mindz", "license": "CC BY-NC-ND", "source": "Printables", "url": "https://www.printables.com/model/1653430-simple-cable-clips"},
  ],
  "small-gear-bracket": [
    {"title": "Lomi2 Motor Gear Replacement", "designer": "SkyWolf", "license": "CC BY-NC", "source": "Printables", "url": "https://www.printables.com/model/1626815-lomi2-motor-gear-replacement"},
    {"title": "Plastic replacement gear in the Singer 786 sewing machine", "designer": "Yurii", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/715973-plastic-replacement-gear-in-the-singer-786-sewing-"},
    {"title": "CGEM RA/DEC Motor Gearbox Replacement Spur Gear (Internal Plastic Gear)", "designer": "guttyV", "license": "CC0", "source": "Printables", "url": "https://www.printables.com/model/1772919-cgem-radec-motor-gearbox-replacement-spur-gear-int"},
  ],
  "bosch-dishwasher-rack-wheel": [
    {"title": "Rack Wheel replacement - Suitable for Bosch Dishwasher", "designer": "Kubasda", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/1593332-rack-wheel-replacement-suitable-for-bosch-dishwash"},
    {"title": "Bosch Dishwasher Wheel", "designer": "ScooterMAC", "license": "CC BY-NC", "source": "Printables", "url": "https://www.printables.com/model/509143-bosch-dishwasher-wheel"},
    {"title": "Top Rack Wheel and Clip for Bosch Dishwasher", "designer": "cedarrapidsboy", "license": "CC0", "source": "Printables", "url": "https://www.printables.com/model/174190-top-rack-wheel-and-clip-for-bosch-dishwasher"},
    {"title": "Improved Bosch dishwasher wheel", "designer": "crazymittens", "license": "CC0", "source": "Printables", "url": "https://www.printables.com/model/1408363-improved-bosch-dishwasher-wheel"},
  ],
  "bosch-dishwasher-cutlery-basket-clip": [
  ],
  "miele-dishwasher-rack-wheel": [
    {"title": "Dishwasher rack wheel holder - Miele 10 mm - Spülmaschine", "designer": "flow", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/533911-dishwasher-rack-wheel-holder-miele-10-mm-spulmasch"},
    {"title": "Dishwasher Wheele Clip for Miele G2432-60 SCi and similar", "designer": "designerei", "license": "CC BY", "source": "Printables", "url": "https://www.printables.com/model/1818372-dishwasher-wheele-clip-for-miele-g2432-60-sci-and"},
    {"title": "Miele dishwasher top rack wheel stop clip", "designer": "Lo_squitto", "license": "CC BY", "source": "Printables", "url": "https://www.printables.com/model/358910-miele-dishwasher-top-rack-wheel-stop-clip"},
  ],
  "whirlpool-dryer-knob": [
    {"title": "Whirlpool Washer/Dryer Knob", "designer": "MakeCents", "license": "CC BY-SA", "source": "Printables", "url": "https://www.printables.com/model/60103-whirlpool-washerdryer-knob"},
    {"title": "Maytag / Whirlpool Washer & Dryer Knobs", "designer": "HappyKatz", "license": "CC BY", "source": "Printables", "url": "https://www.printables.com/model/1347673-maytag-whirlpool-washer-dryer-knobs"},
  ],
  "samsung-washer-knob": [
    {"title": "Samsung Washer or Dryer  Replacement Selector Knob", "designer": "mgranger114", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/1389351-samsung-washer-or-dryer-replacement-selector-knob"},
    {"title": "Knob for Samsung washer or dryer", "designer": "TJ Hunter", "license": "CC BY", "source": "Printables", "url": "https://www.printables.com/model/394930-knob-for-samsung-washer-or-dryer"},
    {"title": "Samsung Washer Knob", "designer": "Adam Blomfield", "license": "CC0", "source": "Printables", "url": "https://www.printables.com/model/593002-samsung-washer-knob"},
  ],
  "lg-washer-knob": [
  ],
  "ikea-drawer-clip-shelf-pin": [
    {"title": "Ikea Nordli drawer fixation clips", "designer": "MOO", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/74029-ikea-nordli-drawer-fixation-clips"},
    {"title": "Ikea Komplement Shelf Pin super strong replacement", "designer": "Bob", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/603657-ikea-komplement-shelf-pin-super-strong-replacement"},
    {"title": "IKEA Shelf Pin", "designer": "Grinn 3D", "license": "CC BY-NC", "source": "Printables", "url": "https://www.printables.com/model/1659128-ikea-shelf-pin"},
  ],
  "dyson-vacuum-clip": [
    {"title": "Dyson v6 dust bin clip fix", "designer": "tearandfix", "license": "GNU General Public License v2.0", "source": "Printables", "url": "https://www.printables.com/model/717691-dyson-v6-dust-bin-clip-fix"},
    {"title": "Dyson V7 battery clip", "designer": "Zneuzity", "license": "CC0", "source": "Printables", "url": "https://www.printables.com/model/598516-dyson-v7-battery-clip"},
    {"title": "Dyson clip on dual attachment holder", "designer": "richspencer71", "license": "CC BY", "source": "Printables", "url": "https://www.printables.com/model/185128-dyson-clip-on-dual-attachment-holder"},
  ],
  "philips-shaver-trimmer-comb-clip": [
    {"title": "Philips 7000: Long Hair Trimmer Clipper Comb", "designer": "zuern", "license": "CC BY-SA", "source": "Printables", "url": "https://www.printables.com/model/1410457-philips-7000-long-hair-trimmer-clipper-comb"},
    {"title": "Philips Fixables | Hair Clipper Comb 7-24 mm", "designer": "Philips", "license": "CC BY-NC-ND", "source": "Printables", "url": "https://www.printables.com/model/1344860-philips-fixables-hair-clipper-comb-7-24-mm"},
  ],
  "remote-control-battery-cover": [
    {"title": "Sherwood Remote Control Battery Cover", "designer": "delecti", "license": "CC BY", "source": "Printables", "url": "https://www.printables.com/model/1485760-sherwood-remote-control-battery-cover"},
    {"title": "Electra AC remote control battery covers", "designer": "The_Mad_Inventor", "license": "CC0", "source": "Printables", "url": "https://www.printables.com/model/1176973-electra-ac-remote-control-battery-covers"},
    {"title": "Naim NARCOM - Remote Control Battery Cover", "designer": "mwood77", "license": "CC BY-NC", "source": "Printables", "url": "https://www.printables.com/model/1456565-naim-narcom-remote-control-battery-cover"},
  ],
  "garden-hose-clip": [
    {"title": "Garden Water Hose Clip Holder", "designer": "NachoParty", "license": "CC BY", "source": "Printables", "url": "https://www.printables.com/model/581174-garden-water-hose-clip-holder"},
    {"title": "Double Garden Water Hose Clip Holder", "designer": "iapetus3D", "license": "CC BY-SA", "source": "Printables", "url": "https://www.printables.com/model/1392989-double-garden-water-hose-clip-holder"},
    {"title": "Greenstalk garden hose holder", "designer": "lowrizzle", "license": "CC BY-SA", "source": "Printables", "url": "https://www.printables.com/model/517873-greenstalk-garden-hose-holder"},
  ],
  "nespresso-drip-tray-part": [
    {"title": "Nespresso CitiZ Drip Tray", "designer": "Clampazzo", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/893757-nespresso-citiz-drip-tray"},
    {"title": "Nespresso Inissia Drip Tray", "designer": "Plastikinator", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/1236636-nespresso-inissia-drip-tray"},
    {"title": "Nespresso Vertuo Pop Drip tray (Lower and larger)", "designer": "B45op", "license": "CC BY-NC-SA", "source": "Printables", "url": "https://www.printables.com/model/910779-nespresso-vertuo-pop-drip-tray-lower-and-larger"},
  ],
};
// commercial_ok: true only for licenses that allow commercial printing with credit
// (CC0, CC BY, CC BY-SA, GPL). NC, ND, the Standard Digital File License and anything unknown are false.
export function isCommercialOk(license) {
  const l = String(license || "").trim().toLowerCase();
  if (!l || /\bnc\b|non-?commercial|\bnd\b|no-?deriv/.test(l)) return false;
  return l === "cc0" || /^cc0\b/.test(l) || /^cc by(-sa)?( \d(\.\d)?)?$/.test(l) || /gnu general public license|\bgpl\b/.test(l);
}

// Adds commercial_ok and lists free-to-use models first (stable within each group).
export function withLicenseFlags(models) {
  return (models || []).map((m) => ({ ...m, commercial_ok: isCommercialOk(m.license) }))
    .sort((a, b) => Number(b.commercial_ok) - Number(a.commercial_ok));
}

for (const part of PARTS) part.models = withLicenseFlags(PUBLIC_MODELS[part.slug] || []);

// Finds a catalog model by its public URL (ignores www and a trailing slash).
export function findModel(url) {
  const norm = (u) => String(u || "").trim().replace(/^https:\/\/www\./, "https://").replace(/\/+$/, "");
  const target = norm(url);
  for (const part of PARTS) for (const m of part.models) if (norm(m.url) === target) return m;
  return null;
}

export function modelSearchUrl(part) {
  return "https://www.printables.com/search/models?q=" + encodeURIComponent(part.name.toLowerCase());
}

export function partUrl(part) {
  return "https://emitrun.com/parts/" + part.slug;
}

export function publicPart(part) {
  return {
    slug: part.slug,
    name: part.name,
    summary: part.summary,
    page_url: partUrl(part),
    what_to_send: part.send,
    model_search_url: modelSearchUrl(part),
    models: part.models || [],
    request_url: "https://emitrun.com/#intake?tab=buyer"
  };
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "can", "get", "made", "make", "where", "how", "who", "you", "your", "near", "nearby", "local",
  "small", "plastic", "part", "parts", "broken", "broke", "break", "missing", "replacement", "replace", "repair", "fix", "printed",
  "print", "printing", "need", "want", "find", "buy", "new", "one", "that", "this", "from", "have", "has", "was", "are", "not", "any"
]);

// Returns catalog matches for a free-text query. A query with no specific part word
// (for example "where can I get a small plastic part made") returns the whole catalog.
export function searchParts(query) {
  const q = String(query || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").trim();
  if (!q) return PARTS.map((p) => ({ part: p, score: 0 }));
  const words = q.split(/\s+/).filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  if (!words.length) return PARTS.map((p) => ({ part: p, score: 0 }));
  const scored = [];
  for (const part of PARTS) {
    const hay = [part.name, part.title, part.summary, ...part.keywords].join(" ").toLowerCase();
    let score = 0;
    for (const kw of part.keywords) if (q.includes(kw)) score += 3;
    for (const w of words) if (hay.includes(w)) score += 1;
    if (score > 0) scored.push({ part, score });
  }
  // Brand/product pages rank first only when the query names their brand; otherwise the general page leads.
  const brandNamed = (p) => !!p.brand && new RegExp("\\b" + p.brand.toLowerCase() + "\\b").test(q);
  const group = (p) => (brandNamed(p) ? 0 : p.brand || p.parent ? 2 : 1);
  scored.sort((a, b) => group(a.part) - group(b.part) || b.score - a.score);
  return scored;
}

export function catalogJson() {
  return {
    name: "EmitRun parts catalog",
    description: "Common broken small plastic parts that can often be made nearby through EmitRun local manufacturing. " + PILOT_NOTE,
    parts: PARTS.map((p) => ({ ...publicPart(p), keywords: p.keywords }))
  };
}

// EmitRun parts catalog: the single source for /parts/ pages and GET /api/agent/parts.
// data/parts.json is generated from this file (see tests/ai-answer.test.mjs).
export const PILOT_NOTE =
  "Early access pilot. Nearby makers are alerted automatically when a request is sent, and the EmitRun team confirms the match. A request is not a confirmed order. You see the full price upfront. EmitRun takes a platform fee and the rest goes to the independent maker. During the pilot nothing is charged yet.";

import { EXTRA_PARTS } from "./parts-catalog-extra.js";
import { OFFICIAL_PARTS } from "./parts-catalog-official.js";
import { expandSearchQuery } from "./part-terms.js";

const BASE_PARTS = [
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
  },
  {
    "slug": "usb-lightning-cable-protector",
    "category": "Cables & desk",
    "name": "USB or Lightning cable protector",
    "title": "Frayed USB or iPhone Cable Protector",
    "summary": "A snap-on strain relief sleeve or cable saver for a frayed iPhone Lightning, USB-C or phone charging cable end.",
    "keywords": [
      "cable protector",
      "iphone cable",
      "lightning cable",
      "usb cable",
      "usb-c cable",
      "charging cable",
      "charger cable",
      "cable saver",
      "strain relief",
      "frayed cable",
      "phone cable",
      "cord protector",
      "cable end"
    ],
    "fit": "The electrical cable itself cannot be 3D printed, but a snap-on strain relief sleeve or bend guard around the neck is quick and practical to print.",
    "send": "A photo of the damaged cable end with a coin or ruler next to it, plus whether it is Lightning, USB-C or Micro-USB and the cable thickness.",
    "caution": "A protector only supports an intact jacket. If bare copper wires are exposed, replace the cable rather than wrapping it."
  },
  {
    "slug": "charger-cord-strain-relief",
    "category": "Cables & desk",
    "name": "Laptop charger cord saver",
    "title": "Laptop Charger Cord Strain Relief",
    "summary": "A bend-guard collar or strain relief clip for a laptop charger cord or DC power lead where it leaves the brick.",
    "keywords": [
      "laptop charger",
      "magsafe cable",
      "charger cord",
      "cord saver",
      "bend relief",
      "cable boot",
      "strain relief",
      "dc cable",
      "laptop cable"
    ],
    "fit": "Cord savers are small clip-on sleeves that stop a charger lead from kinking. Flexible TPU or snug PETG works well.",
    "send": "A photo of the charger lead where it bends, with the cable diameter measured in millimetres if possible.",
    "caution": "Only for reinforcing an unbroken outer jacket on low-voltage DC leads. Never print mains plug housings."
  },
  {
    "slug": "desk-cable-comb-organiser",
    "category": "Cables & desk",
    "name": "Desk cable comb or organiser",
    "title": "Desk Cable Comb and Cord Organiser",
    "summary": "A desk-edge cable holder, cord comb or multi-slot wire organiser that stops charging cables sliding behind a desk.",
    "keywords": [
      "cable organiser",
      "cable organizer",
      "cable comb",
      "desk cable holder",
      "cord holder",
      "wire organiser",
      "cable catch",
      "desk clip",
      "usb holder"
    ],
    "fit": "Desk cable combs and clip-on holders are rigid plastic parts with simple geometry, ideal for local 3D printing.",
    "send": "A photo of the desk edge and cables, plus the desk thickness in millimetres if it clips onto the edge.",
    "caution": "Mention if you want an adhesive-backed holder or a clamp-on clip and state the desk thickness."
  },
  {
    "slug": "under-desk-cable-clip",
    "category": "Cables & desk",
    "name": "Under-desk cable tray clip",
    "title": "Under-Desk Cable Clip and Channel",
    "summary": "A screw-on or clip-on under-desk cable bracket, raceway clip or power-brick holder for tidy desk wiring.",
    "keywords": [
      "under desk cable",
      "cable tray",
      "cable management",
      "cable channel",
      "cable bracket",
      "wire clip",
      "desk cable clip"
    ],
    "fit": "Under-desk brackets and cable channels print cleanly in PLA or PETG and hold bundles securely.",
    "send": "A photo of where the clip mounts and the bundle thickness or power-brick dimensions.",
    "caution": "Keep ventilation space around warm laptop power bricks."
  },
  {
    "slug": "headphone-desk-hook",
    "category": "Cables & desk",
    "name": "Under-desk headphone hook",
    "title": "Broken Headphone Stand or Desk Hook",
    "summary": "A clamp-on or screw-on under-desk headphone hanger, headset hook or desk-edge holder.",
    "keywords": [
      "headphone hook",
      "headphone stand",
      "headset holder",
      "headphone hanger",
      "desk headphone clip",
      "under desk hook"
    ],
    "fit": "Headphone hooks are sturdy single-piece prints that easily hold over-ear headphones.",
    "send": "A photo of the desk edge and headband width, plus the desk thickness in millimetres.",
    "caution": "Use a rounded cradle for soft leatherette headbands so the padding does not crease."
  },
  {
    "slug": "mouse-scroll-wheel",
    "category": "Mice & keyboards",
    "name": "Computer mouse scroll wheel",
    "title": "Broken Computer Mouse Scroll Wheel",
    "summary": "A snapped, stripped or worn scroll wheel or scroll axle for a wired or wireless computer mouse.",
    "keywords": [
      "mouse",
      "computer mouse",
      "scroll wheel",
      "mouse wheel",
      "mouse scroll",
      "scroll axle",
      "logitech mouse",
      "razer mouse",
      "gaming mouse"
    ],
    "fit": "Mouse scroll wheels are small precision plastic parts. Many models have community replacement wheels that print well with a fine nozzle.",
    "send": "A photo of the mouse and the broken scroll wheel (or axle) with a ruler, plus the exact mouse brand and model from the underside label.",
    "caution": "Scroll wheel encoder shafts are very small (often 1.5 to 2 mm hex). Mention the exact mouse model so fit can be checked."
  },
  {
    "slug": "mouse-battery-cover",
    "category": "Mice & keyboards",
    "name": "Wireless mouse battery cover",
    "title": "Lost Wireless Mouse Battery Cover",
    "summary": "A missing or cracked bottom battery cover, AA/AAA lid or USB dongle door for a wireless computer mouse.",
    "keywords": [
      "mouse",
      "computer mouse",
      "wireless mouse",
      "mouse battery cover",
      "mouse bottom cover",
      "mouse lid",
      "mouse door",
      "logitech battery cover",
      "dongle cover"
    ],
    "fit": "Thin clip-on battery covers for popular wireless mice are commonly 3D printed when the original lid goes missing.",
    "send": "A photo of the underside of the mouse showing the open battery bay and the model number label.",
    "caution": "Snap tabs are thin; let the maker know the exact mouse model printed on the base."
  },
  {
    "slug": "mouse-shell-button-part",
    "category": "Mice & keyboards",
    "name": "Computer mouse shell, side button or skate part",
    "title": "Computer Mouse Shell, Button or Glide Part",
    "summary": "A replacement side button, palm cover, base plate, thumb rest or mouse-foot spacer for a computer mouse.",
    "keywords": [
      "mouse",
      "computer mouse",
      "mouse shell",
      "mouse button",
      "mouse side button",
      "mouse feet",
      "mouse skates",
      "mouse base",
      "mouse cover",
      "gaming mouse",
      "trackball"
    ],
    "fit": "Mouse covers, thumb rests and replacement buttons are small rigid parts well suited to fine-detail 3D printing.",
    "send": "A photo of the mouse and the damaged or missing part, plus the brand and model number from the underside.",
    "caution": "Printed glides have higher friction than PTFE skates; for smooth gliding, pair a printed base with stick-on PTFE dots."
  },
  {
    "slug": "mouse-bungee-holder",
    "category": "Mice & keyboards",
    "name": "Mouse cable bungee or mouse stand",
    "title": "Mouse Cable Bungee or Desk Stand",
    "summary": "A desk mouse-cord bungee, vertical mouse dock or wireless mouse charging stand.",
    "keywords": [
      "mouse bungee",
      "mouse holder",
      "mouse stand",
      "mouse dock",
      "mouse cable holder",
      "computer mouse"
    ],
    "fit": "Mouse bungees and desk stands are straightforward single-piece prints with no tight tolerances.",
    "send": "A photo of your mouse and desk setup, plus the cable diameter if it is a cord bungee.",
    "caution": "A weighted base or non-slip pad underneath helps keep a light bungee from sliding."
  },
  {
    "slug": "keyboard-flip-foot",
    "category": "Mice & keyboards",
    "name": "Keyboard tilt foot or leg",
    "title": "Broken Keyboard Tilt Foot or Leg",
    "summary": "A snapped flip-out riser leg or tilt stand foot on the underside of a computer keyboard.",
    "keywords": [
      "keyboard foot",
      "keyboard leg",
      "keyboard stand",
      "keyboard tilt",
      "flip foot",
      "riser leg",
      "logitech keyboard",
      "keyboard feet"
    ],
    "fit": "Keyboard flip feet are one of the most popular 3D-printed replacement parts — small, rigid and quick to print.",
    "send": "A photo of the underside slot and the surviving foot on the other side, with a ruler, plus the keyboard model number.",
    "caution": "Measure the hinge pin width and length carefully so the new leg snaps cleanly into the housing."
  },
  {
    "slug": "mechanical-keycap",
    "category": "Mice & keyboards",
    "name": "Keyboard keycap",
    "title": "Missing or Broken Keyboard Keycap",
    "summary": "A replacement MX-stem keycap, spacebar stabiliser clip or custom function key for a mechanical keyboard.",
    "keywords": [
      "keycap",
      "keyboard key",
      "mechanical keyboard",
      "mx keycap",
      "spacebar",
      "key cap"
    ],
    "fit": "Cherry MX-style keycaps print well at fine layer heights and snap straight onto standard cross stems.",
    "send": "A photo of the exposed switch stem and neighbouring keys so height profile and key width match.",
    "caution": "Laptop scissor-switch clips are usually too tiny for FDM printing; mechanical stems are much more reliable."
  },
  {
    "slug": "game-controller-battery-cover",
    "category": "Remotes & batteries",
    "name": "Game controller battery cover",
    "title": "Lost Game Controller Battery Cover",
    "summary": "A missing or broken battery door for an Xbox, Wii or wireless gamepad controller.",
    "keywords": [
      "controller battery cover",
      "xbox battery cover",
      "gamepad battery door",
      "wii remote cover",
      "controller cover",
      "battery door"
    ],
    "fit": "Controller battery doors are widely modelled and print cleanly in PLA or PETG.",
    "send": "A photo of the open battery compartment on the back of the controller and the controller model.",
    "caution": "Xbox One and Xbox Series controllers use slightly different latch shapes — mention which generation you have."
  },
  {
    "slug": "game-controller-thumbstick",
    "category": "Remotes & batteries",
    "name": "Game controller thumbstick or trigger",
    "title": "Broken Controller Thumbstick or Grip Cap",
    "summary": "A worn thumbstick cap, extender grip, replacement D-pad or bumper button for a game controller.",
    "keywords": [
      "thumbstick",
      "joystick cap",
      "controller stick",
      "controller button",
      "gamepad trigger",
      "analog stick"
    ],
    "fit": "Thumbstick toppers and replacement caps are small, fast prints; flexible TPU adds extra grip.",
    "send": "A photo of the controller and the worn stick or button, plus the controller brand and model.",
    "caution": "Internal bumper hinges are thin and benefit from PETG or nylon for flex durability."
  },
  {
    "slug": "remote-control-wall-holder",
    "category": "Remotes & batteries",
    "name": "Remote control wall holder",
    "title": "Remote Control Wall Holder or Caddy",
    "summary": "A wall-mounted bracket or sofa-side caddy to hold TV, streaming or fan remote controls.",
    "keywords": [
      "remote holder",
      "remote wall mount",
      "tv remote holder",
      "remote caddy",
      "remote bracket",
      "remote control"
    ],
    "fit": "Remote wall mounts are sturdy, easy prints that mount with double-sided tape or small screws.",
    "send": "A photo of the remote with its width and thickness measured in millimetres.",
    "caution": "Allow 1 to 2 mm clearance so the remote slides in and out without scratching."
  },
  {
    "slug": "battery-box-lid",
    "category": "Remotes & batteries",
    "name": "Battery box cover or AA/AAA holder",
    "title": "Broken Battery Box Cover or Holder",
    "summary": "A missing battery compartment lid for a wall clock, kitchen scale, thermostat, LED strip box or flashlight.",
    "keywords": [
      "battery box",
      "battery lid",
      "aa battery cover",
      "aaa battery cover",
      "clock battery cover",
      "scale battery cover",
      "battery holder"
    ],
    "fit": "Flat sliding or snap-in battery lids are easy to print once the opening length and width are known.",
    "send": "A photo of the battery compartment opening with a ruler next to it and the device name.",
    "caution": "Measure both the outer lip and the tab position so the lid stays closed."
  },
  {
    "slug": "ac-remote-wall-bracket",
    "category": "Remotes & batteries",
    "name": "Air conditioner remote wall bracket",
    "title": "Broken AC or Heat Pump Remote Bracket",
    "summary": "A cracked or missing wall holder for an air conditioner, heat pump or ceiling fan remote control.",
    "keywords": [
      "ac remote holder",
      "air conditioner remote",
      "heat pump remote",
      "fan remote holder",
      "remote pocket",
      "wall bracket"
    ],
    "fit": "AC remote wall holders are simple open-front pockets that print reliably in PLA or PETG.",
    "send": "A photo of the remote and its width, depth and brand (such as Daikin, Mitsubishi, LG or Samsung).",
    "caution": "If the bracket sits in direct window sunlight, PETG resists warping better than PLA."
  },
  {
    "slug": "cabinet-knob-pull",
    "category": "Knobs & appliances",
    "name": "Cabinet knob or drawer pull",
    "title": "Broken Cabinet Knob or Drawer Pull",
    "summary": "A replacement knob, round handle or drawer pull for a kitchen cupboard, dresser, nightstand or bathroom cabinet.",
    "keywords": [
      "cabinet knob",
      "drawer knob",
      "drawer pull",
      "cupboard knob",
      "dresser knob",
      "furniture knob",
      "cabinet handle",
      "pull handle"
    ],
    "fit": "Cabinet knobs and drawer pulls are strong, everyday 3D prints that can match existing M4 screw threads or inserts.",
    "send": "A photo of a matching knob on the same cabinet, its diameter, and the screw hole spacing if it is a two-screw pull.",
    "caution": "For heavy drawers, a metal M4 nut or threaded insert pressed into the printed knob holds much better than plastic threads."
  },
  {
    "slug": "wardrobe-door-handle",
    "category": "Knobs & appliances",
    "name": "Wardrobe or cupboard door handle",
    "title": "Broken Wardrobe or Cupboard Handle",
    "summary": "A cracked or snapped plastic handle or finger pull on a wardrobe, sliding closet door or utility cupboard.",
    "keywords": [
      "wardrobe handle",
      "cupboard handle",
      "closet handle",
      "sliding door handle",
      "furniture handle",
      "door pull"
    ],
    "fit": "Wardrobe and sliding-door pulls print strongly in PETG or PLA with extra wall perimeters.",
    "send": "A photo of the broken handle or a matching one, plus the centre-to-centre screw hole distance in millimetres.",
    "caution": "Measure screw spacing accurately (commonly 96 mm, 128 mm or 160 mm) so no new holes are needed."
  },
  {
    "slug": "potentiometer-audio-knob",
    "category": "Knobs & appliances",
    "name": "Audio or potentiometer control knob",
    "title": "Missing Audio, Speaker or Mixer Knob",
    "summary": "A lost or cracked volume knob, tone dial or rotary encoder cap for a stereo, guitar amp, mixer or desk speaker.",
    "keywords": [
      "audio knob",
      "volume knob",
      "potentiometer knob",
      "rotary encoder knob",
      "amp knob",
      "guitar knob",
      "dial",
      "speaker knob",
      "d-shaft knob"
    ],
    "fit": "Potentiometer and rotary encoder knobs are small, crisp prints that fit standard 6 mm knurled or D-shafts.",
    "send": "A photo of the metal shaft with a ruler next to it, noting whether it is knurled (splined), round or D-shaped.",
    "caution": "Check shaft diameter (usually 6 mm or 6.35 mm) so the knob pushes on snugly without splitting."
  },
  {
    "slug": "fridge-shelf-bracket-clip",
    "category": "Knobs & appliances",
    "name": "Fridge or freezer shelf clip",
    "title": "Broken Fridge Shelf Clip or Bottle Rack Part",
    "summary": "A snapped plastic shelf support clip, door-bin end cap or freezer drawer runner clip inside a refrigerator.",
    "keywords": [
      "fridge shelf clip",
      "refrigerator clip",
      "freezer drawer clip",
      "fridge door shelf",
      "fridge bracket",
      "bottle rack clip",
      "fridge part"
    ],
    "fit": "Fridge clips and door-bin brackets are common failure points and print well in tough PETG.",
    "send": "A photo of the broken clip and the intact one on the opposite side, plus the fridge brand and model.",
    "caution": "PETG handles cold fridge temperatures better than brittle PLA. Avoid direct contact with unwrapped food."
  },
  {
    "slug": "washing-machine-handle-clip",
    "category": "Knobs & appliances",
    "name": "Washing machine handle or drawer clip",
    "title": "Broken Washing Machine Handle or Tray Clip",
    "summary": "A broken detergent drawer release tab, door latch lever or trim clip on a washing machine or tumble dryer.",
    "keywords": [
      "washing machine handle",
      "washer door handle",
      "detergent drawer clip",
      "dryer door latch",
      "laundry machine part",
      "washer clip"
    ],
    "fit": "Detergent tray tabs and external door levers are small rigid parts that can often be printed in strong PETG.",
    "send": "A photo of the broken lever or clip and where it attaches, plus the washer brand and model number.",
    "caution": "High-load door latches need strong infill and tough filament; internal electrical interlocks cannot be printed."
  },
  {
    "slug": "coffee-machine-lid-clip",
    "category": "Knobs & appliances",
    "name": "Coffee machine water tank lid or clip",
    "title": "Broken Coffee Machine Lid, Clip or Holder",
    "summary": "A cracked water-tank lid hinge, bean-hopper clip, pod holder or portafilter stand for a home coffee machine.",
    "keywords": [
      "coffee machine",
      "espresso holder",
      "portafilter stand",
      "water tank lid",
      "coffee pod holder",
      "coffee grinder",
      "drip tray"
    ],
    "fit": "External lids, dosing funnels and accessory holders are straightforward 3D prints.",
    "send": "A photo of the broken part and the machine model label.",
    "caution": "Only for external parts or cold-water accessories; parts exposed to boiling water or steam pressure are not suitable."
  },
  {
    "slug": "drawer-divider-clip",
    "category": "Drawers & furniture",
    "name": "Drawer divider or organiser clip",
    "title": "Broken Drawer Divider or Organiser Clip",
    "summary": "A plastic corner clip, divider bracket or modular tray connector for kitchen, desk or wardrobe drawers.",
    "keywords": [
      "drawer divider",
      "drawer organizer",
      "drawer clip",
      "divider bracket",
      "drawer insert",
      "cutlery tray clip"
    ],
    "fit": "Drawer divider clips and connectors are simple rigid shapes that print fast and accurately.",
    "send": "A photo of the drawer and divider thickness in millimetres.",
    "caution": "Measure the divider board thickness closely so the clip grips without wobbling."
  },
  {
    "slug": "cabinet-door-catch-stop",
    "category": "Drawers & furniture",
    "name": "Cabinet door catch, stop or bumper",
    "title": "Broken Cabinet Door Catch or Stop",
    "summary": "A snapped cabinet door roller catch, magnetic latch housing, soft-close spacer or door bumper.",
    "keywords": [
      "cabinet catch",
      "door catch",
      "cabinet latch",
      "cabinet stop",
      "door bumper",
      "cupboard latch",
      "magnetic catch"
    ],
    "fit": "Door stops, catch housings and spacers are compact parts that print reliably in PETG or PLA.",
    "send": "A photo of the broken catch and the screw hole positions with a ruler.",
    "caution": "Spring-loaded catches work best in PETG or flexible TPU depending on how much the latch bends."
  },
  {
    "slug": "furniture-leg-foot-glide",
    "category": "Drawers & furniture",
    "name": "Chair or table leg foot glide",
    "title": "Worn Chair or Table Leg Foot Glide",
    "summary": "A missing or cracked plastic floor glide, angled chair-leg cap or table-foot pad that protects wood and tile floors.",
    "keywords": [
      "chair foot",
      "chair leg cap",
      "table foot",
      "furniture glide",
      "chair glide",
      "furniture foot",
      "floor protector",
      "stool foot",
      "leg cap"
    ],
    "fit": "Chair and table leg caps are among the most useful everyday prints; TPU grips smooth floors while PETG slides easily.",
    "send": "A photo of a surviving foot and the leg cross-section (round or square) measured in millimetres.",
    "caution": "Measure the exact outer or inner diameter of the chair leg so the cap stays on tightly."
  },
  {
    "slug": "chair-caster-leveler-insert",
    "category": "Drawers & furniture",
    "name": "Chair caster sleeve or desk leveler",
    "title": "Office Chair Caster Insert or Bell Glide",
    "summary": "A replacement office-chair stem sleeve, fixed bell glide to stop rolling, or desk-leg levelling foot.",
    "keywords": [
      "chair caster",
      "caster socket",
      "bell glide",
      "chair wheel",
      "office chair foot",
      "desk leveler",
      "caster stopper",
      "wheel stopper"
    ],
    "fit": "Caster stoppers, wheel cups and stem inserts are thick, durable parts that print well with high infill.",
    "send": "A photo of the chair base socket or wheel and the stem diameter (commonly 11 mm).",
    "caution": "Load-bearing chair feet should be printed in strong PETG with heavy walls and infill."
  },
  {
    "slug": "shelf-support-pin",
    "category": "Drawers & furniture",
    "name": "Shelf support pin or peg",
    "title": "Missing Bookcase Shelf Support Pin",
    "summary": "A lost 5 mm or 6 mm cupboard shelf peg, bookcase support pin or glass-shelf bracket clip.",
    "keywords": [
      "shelf pin",
      "shelf peg",
      "shelf support",
      "bookcase pin",
      "cupboard peg",
      "5mm shelf pin",
      "cabinet shelf clip"
    ],
    "fit": "Shelf pegs are tiny parts that print in minutes and can be matched to exact hole diameters.",
    "send": "A photo of an existing peg and the hole diameter (usually 5 mm) in the cabinet side.",
    "caution": "Print pins horizontally for shear strength; for very heavy bookshelves, metal pins are safer."
  },
  {
    "slug": "wardrobe-rod-bracket",
    "category": "Drawers & furniture",
    "name": "Wardrobe clothes rail bracket",
    "title": "Broken Wardrobe Rod End Bracket",
    "summary": "A cracked oval or round closet rod end socket or centre support bracket for a wardrobe hanging rail.",
    "keywords": [
      "wardrobe rod bracket",
      "closet rod holder",
      "clothes rail bracket",
      "rod socket",
      "closet rail support",
      "oval rod bracket"
    ],
    "fit": "Closet rod brackets print cleanly with thick walls and screw cleanly into existing cabinet holes.",
    "send": "A photo of the broken bracket and the rail dimensions (round diameter or oval width and height).",
    "caution": "Heavy winter coats put real load on a rail; print in PETG with high wall count and use proper screws."
  },
  {
    "slug": "bed-slat-holder-cap",
    "category": "Drawers & furniture",
    "name": "Bed frame slat holder cap",
    "title": "Broken Bed Frame Slat Holder Cap",
    "summary": "A cracked plastic end pocket or centre-rail holder that keeps wooden bed slats from popping out.",
    "keywords": [
      "bed slat holder",
      "bed slat cap",
      "slat pocket",
      "bed frame clip",
      "wooden slat holder",
      "bed slat"
    ],
    "fit": "Bed slat holders are chunky plastic pockets that print strongly in PETG.",
    "send": "A photo of an unbroken holder, the wooden slat width and thickness, and the pin spacing on the bed rail.",
    "caution": "Use tough PETG with thick walls so the holder handles nightly movement without cracking."
  },
  {
    "slug": "table-leaf-alignment-clip",
    "category": "Drawers & furniture",
    "name": "Table latch or furniture connector clip",
    "title": "Broken Table Leaf Clip or Connector",
    "summary": "A plastic under-table alignment clip, patio-table clamp or sectional sofa connector bracket.",
    "keywords": [
      "table clip",
      "table latch",
      "sofa connector",
      "furniture clip",
      "tabletop clip",
      "folding table clip",
      "patio furniture clip"
    ],
    "fit": "Under-table clips and sofa connectors are straightforward rigid brackets to 3D print.",
    "send": "A photo of the broken clip and the frame bar or tabletop thickness.",
    "caution": "For outdoor patio furniture clips, request weather-resistant PETG or ASA."
  },
  {
    "slug": "folding-chair-joint-cap",
    "category": "Drawers & furniture",
    "name": "Folding chair or step-stool plastic cap",
    "title": "Broken Folding Chair or Stool Cap",
    "summary": "A cracked plastic armrest cap, folding-chair hinge spacer or step-stool foot pad.",
    "keywords": [
      "folding chair part",
      "chair spacer",
      "stool cap",
      "armrest cap",
      "chair plastic part",
      "beach chair clip"
    ],
    "fit": "Non-structural spacers, end caps and armrest covers are practical to print locally.",
    "send": "A photo of the broken piece alongside the intact one on the other side, with a ruler.",
    "caution": "Load-bearing folding hinges on ladders or high step-stools should not be replaced with plastic prints."
  },
  {
    "slug": "furniture-tube-end-cap",
    "category": "Drawers & furniture",
    "name": "Square or round tube end cap",
    "title": "Missing Metal Tube End Cap or Plug",
    "summary": "A lost push-in plastic bung or end plug for square or round metal tubing on desks, racks, gates or outdoor chairs.",
    "keywords": [
      "tube end cap",
      "pipe plug",
      "square tube plug",
      "round tube cap",
      "furniture plug",
      "metal tube cap",
      "end bung",
      "frame cap"
    ],
    "fit": "Push-in tube plugs with ribbed fins are quick, exact prints once the inner tube size is measured.",
    "send": "A photo of the open tube end with a ruler showing both outer and inner width or diameter.",
    "caution": "Measure the inner wall size accurately so the ribbed fins grip firmly."
  },
  {
    "slug": "coat-wall-hook",
    "category": "Hooks & organisers",
    "name": "Wall coat hook or key hanger",
    "title": "Broken Wall Coat Hook or Key Holder",
    "summary": "A snapped wall-mounted coat peg, entryway key hook or hallway bag hanger.",
    "keywords": [
      "wall hook",
      "coat hook",
      "key hook",
      "key holder",
      "bag hook",
      "coat peg",
      "hat hook",
      "hanger hook"
    ],
    "fit": "Wall hooks print strongly when laid on their side so the layer lines run along the load path.",
    "send": "A photo of the broken hook or the mounting screw spacing on the wall.",
    "caution": "For heavy winter coats or backpacks, mention the expected weight so wall thickness is sized accordingly."
  },
  {
    "slug": "over-door-hook",
    "category": "Hooks & organisers",
    "name": "Over-the-door hook",
    "title": "Over-the-Door Towel or Coat Hook",
    "summary": "A slip-over door hanger hook for towels, robes, jackets or bags — no drilling needed.",
    "keywords": [
      "over door hook",
      "door hanger",
      "door hook",
      "towel door hook",
      "cabinet door hook",
      "over the door"
    ],
    "fit": "Over-door hooks can be printed to the exact thickness of your interior or cabinet door so the door still shuts cleanly.",
    "send": "A photo of the top of the door and its exact thickness in millimetres (usually 35 to 45 mm for room doors, 16 to 20 mm for cabinets).",
    "caution": "Check the gap above the closed door so the top strap (usually 2 to 3 mm thick) clears the frame."
  },
  {
    "slug": "pegboard-hook-holder",
    "category": "Hooks & organisers",
    "name": "Pegboard hook or tool holder",
    "title": "Pegboard Hook, Clip or Bin Holder",
    "summary": "A replacement hook, shelf bracket or tool holder for IKEA Skadis or standard round-hole pegboards.",
    "keywords": [
      "pegboard hook",
      "skadis hook",
      "ikea skadis",
      "pegboard holder",
      "tool holder",
      "pegboard clip",
      "pegboard bracket"
    ],
    "fit": "Pegboard hooks and custom tool mounts are one of the strongest 3D printing categories, with thousands of proven fits.",
    "send": "A photo of your pegboard (Skadis slotted or round-hole) and the item you want to hang.",
    "caution": "State whether you have an IKEA Skadis board or a 6 mm / quarter-inch round-hole pegboard."
  },
  {
    "slug": "towel-bar-bracket",
    "category": "Hooks & organisers",
    "name": "Towel rail bracket or radiator hook",
    "title": "Broken Towel Rail Bracket or Hook",
    "summary": "A cracked towel-bar wall bracket, kitchen-rail hook or clip-on heated towel-rail peg.",
    "keywords": [
      "towel rail hook",
      "towel bar bracket",
      "radiator hook",
      "towel hook",
      "bathroom rail clip",
      "towel holder"
    ],
    "fit": "Towel hooks and rail end brackets are compact parts; PETG handles warm bathroom air well.",
    "send": "A photo of the rail and its tube diameter in millimetres.",
    "caution": "For hot radiator rails, request PETG or ASA rather than PLA so the hook does not soften."
  },
  {
    "slug": "broom-mop-wall-clip",
    "category": "Hooks & organisers",
    "name": "Broom, mop or tool wall clip",
    "title": "Broken Broom or Mop Wall Gripper Clip",
    "summary": "A snap-in wall clip for holding a broom, mop, dustpan or garden tool handle neatly off the floor.",
    "keywords": [
      "broom holder",
      "mop clip",
      "broom clip",
      "handle wall clip",
      "tool gripper",
      "mop holder",
      "wall clip"
    ],
    "fit": "Springy handle clips print well in PETG, which flexes cleanly without snapping.",
    "send": "A photo of the handle and its diameter in millimetres (commonly 22 to 28 mm).",
    "caution": "PETG is much better than PLA for flex-grip clips that open and close daily."
  },
  {
    "slug": "clothes-hanger-drying-clip",
    "category": "Hooks & organisers",
    "name": "Clothes hanger or drying rack clip",
    "title": "Broken Drying Rack Clip or Hanger Hook",
    "summary": "A snapped laundry drying-rack joint clip, sock peg, or space-saving clothes hanger connector hook.",
    "keywords": [
      "drying rack clip",
      "laundry rack part",
      "clothes hanger hook",
      "hanger connector",
      "clothespin",
      "laundry clip",
      "clothesline clip"
    ],
    "fit": "Drying-rack clips and hanger cascade hooks are lightweight, fast prints.",
    "send": "A photo of the broken clip and the drying-rack tube diameter.",
    "caution": "If used outdoors on a washing line, PETG resists UV and rain far better than PLA."
  },
  {
    "slug": "bag-sealing-clip",
    "category": "Hooks & organisers",
    "name": "Kitchen bag clip or clamp",
    "title": "Reusable Food Bag Clip or Clamp",
    "summary": "A hinged or slide-on plastic bag clip for sealing coffee, cereal, pasta or snack bags.",
    "keywords": [
      "bag clip",
      "chip clip",
      "food bag clip",
      "sealing clip",
      "coffee bag clip",
      "kitchen clip",
      "bag clamp"
    ],
    "fit": "Print-in-place hinged bag clips and slide-on bag sealers are proven everyday 3D prints.",
    "send": "A photo of the clip style you like and the width you need (typically 80 to 140 mm).",
    "caution": "Bag clips touch only the outside of packaging; wash by hand in warm water rather than a hot dishwasher."
  },
  {
    "slug": "toothpaste-tube-squeezer",
    "category": "Hooks & organisers",
    "name": "Tube squeezer clip",
    "title": "Toothpaste or Cream Tube Squeezer",
    "summary": "A slide-on roller or key squeezer for getting the last bit out of toothpaste, ointment, paint or glue tubes.",
    "keywords": [
      "toothpaste squeezer",
      "tube squeezer",
      "tube roller",
      "cream squeezer",
      "tube key"
    ],
    "fit": "Tube squeezers are sturdy, simple prints that last for years.",
    "send": "A photo of the tube or the width of the tube crimp.",
    "caution": "Standard 60 mm slot fits almost all household toothpaste tubes."
  },
  {
    "slug": "bottle-cap-replacement",
    "category": "Caps & hinges",
    "name": "Water bottle or spray bottle cap",
    "title": "Lost Water Bottle Lid Clip or Cap",
    "summary": "A replacement outer dust cap, carry-loop ring or lid-latch clip for a reusable cold-water bottle or sports flask.",
    "keywords": [
      "bottle cap",
      "water bottle lid",
      "bottle carry loop",
      "flask cap",
      "bottle clip",
      "bottle ring",
      "spray bottle cap"
    ],
    "fit": "Outer carry loops, lid-lock clips and dust caps are practical to print without touching drinking water directly.",
    "send": "A photo of the bottle neck or lid with a ruler, plus the bottle brand (such as Nalgene, Hydro Flask or CamelBak).",
    "caution": "Only for cold liquids and external loops/clips; standard FDM prints are not food-safe for hot drinks."
  },
  {
    "slug": "screw-hole-cover-cap",
    "category": "Caps & hinges",
    "name": "Furniture screw cover cap",
    "title": "Missing Furniture Screw or Cam-Lock Cap",
    "summary": "A push-in decorative cover cap for exposed furniture screws, IKEA cam locks or cabinet mounting holes.",
    "keywords": [
      "screw cover",
      "screw cap",
      "hole plug",
      "cam lock cover",
      "bolt cap",
      "furniture cap",
      "hex bolt cap"
    ],
    "fit": "Screw and cam-lock covers are tiny, fast prints that can be colour-matched to white, black, grey or wood-tone furniture.",
    "send": "A photo of the exposed screw head or hole with a ruler showing the diameter.",
    "caution": "Measure the hole or screw-head diameter to the nearest 0.5 mm for a snug press fit."
  },
  {
    "slug": "dust-cap-port-cover",
    "category": "Caps & hinges",
    "name": "USB or port dust cap",
    "title": "USB-C, Headphone or Port Dust Cover",
    "summary": "A tiny push-in dust plug or protective cap for an unused USB-C, USB-A, HDMI, SD card or headphone port.",
    "keywords": [
      "dust plug",
      "usb dust cover",
      "usb-c cap",
      "port cover",
      "headphone plug",
      "dust cap",
      "hdmi cover",
      "connector cap"
    ],
    "fit": "Port dust covers are quick precision prints; flexible TPU gives a gentle friction fit that will not scratch ports.",
    "send": "A photo of the port and its connector type (USB-C, USB-A, HDMI, 3.5 mm jack or SD slot).",
    "caution": "Use soft TPU for tight electronic ports so the plug pulls out easily without stressing pins."
  },
  {
    "slug": "light-duty-plastic-hinge",
    "category": "Caps & hinges",
    "name": "Small box or cabinet plastic hinge",
    "title": "Broken Small Box or Enclosure Hinge",
    "summary": "A light-duty print-in-place or pin hinge for a storage box, craft case, small cupboard door or pet-food bin.",
    "keywords": [
      "plastic hinge",
      "small hinge",
      "box hinge",
      "cabinet hinge",
      "print in place hinge",
      "lid hinge",
      "door hinge"
    ],
    "fit": "Light-duty hinges for small lids and enclosures print reliably in PETG or PLA.",
    "send": "A photo of the broken hinge and its screw-hole spacing with a ruler.",
    "caution": "For light lids and small doors only — not for heavy house doors or load-bearing gates."
  },
  {
    "slug": "hinge-cover-cap",
    "category": "Caps & hinges",
    "name": "Door or cabinet hinge cover cap",
    "title": "Missing Door or Cabinet Hinge Cover Cap",
    "summary": "A snap-on decorative plastic cover cap for a concealed kitchen cabinet hinge or interior door hinge.",
    "keywords": [
      "hinge cover",
      "hinge cap",
      "cabinet hinge cover",
      "blum hinge cover",
      "door hinge cap",
      "hinge trim"
    ],
    "fit": "Snap-on hinge trim caps carry no load and are easy to print in matching white, grey or black.",
    "send": "A photo of the exposed hinge and a surviving cover cap from another door, plus the hinge brand (e.g. Blum, Hettich).",
    "caution": "Snap tabs are thin; include a close-up of the underside of an intact cap if you have one."
  },
  {
    "slug": "storage-box-latch-clip",
    "category": "Caps & hinges",
    "name": "Storage box lid latch or buckle",
    "title": "Broken Storage Bin Lid Latch or Clip",
    "summary": "A snapped side-locking clip or snap buckle for a plastic storage tub, tool box or organiser case.",
    "keywords": [
      "storage box latch",
      "bin latch",
      "box clip",
      "toolbox latch",
      "lid latch",
      "tote clip",
      "snap latch",
      "case buckle"
    ],
    "fit": "Snap-over bin latches are very common breakage points on plastic tubs and print well in tough PETG.",
    "send": "A photo of an unbroken latch on the other side of the bin, with a ruler, plus the storage box brand.",
    "caution": "PETG flexes better than PLA for repeated snapping on and off."
  },
  {
    "slug": "curtain-track-glider-hook",
    "category": "Curtains & blinds",
    "name": "Curtain rail glider or hook",
    "title": "Broken Curtain Track Glider or Hook",
    "summary": "A snapped curtain rail runner, ceiling-track glider or curtain ring hook so curtains slide smoothly again.",
    "keywords": [
      "curtain glider",
      "curtain rail hook",
      "curtain track runner",
      "curtain hook",
      "curtain ring",
      "curtain clip",
      "ikea curtain"
    ],
    "fit": "Curtain gliders and hooks are small, simple parts that print cleanly in sets of 10 or 20.",
    "send": "A photo of an intact glider next to a ruler showing the T-head or wheel width.",
    "caution": "Mention whether it slides inside a channel track or hangs on a round pole."
  },
  {
    "slug": "curtain-rod-bracket-finial",
    "category": "Curtains & blinds",
    "name": "Curtain rod bracket or end finial",
    "title": "Broken Curtain Rod Bracket or End Cap",
    "summary": "A cracked curtain-pole end finial, decorative cap or light-duty wall support bracket.",
    "keywords": [
      "curtain rod finial",
      "curtain rod bracket",
      "curtain pole end cap",
      "curtain holder",
      "rod end cap"
    ],
    "fit": "End finials and light-curtain brackets are clean, decorative prints.",
    "send": "A photo of the pole end and its diameter in millimetres (commonly 16, 19, 25 or 28 mm).",
    "caution": "Heavy blackout curtains need metal brackets; printed brackets suit light sheer or net curtains."
  },
  {
    "slug": "venetian-blind-wand-hook",
    "category": "Curtains & blinds",
    "name": "Venetian blind wand hook or tilt clip",
    "title": "Broken Venetian Blind Wand Hook or Clip",
    "summary": "A snapped plastic tilt-wand hook, valance clip or slat ladder retainer for horizontal Venetian blinds.",
    "keywords": [
      "venetian blind",
      "blind wand hook",
      "blind clip",
      "valance clip",
      "blind tilt",
      "window blind part",
      "blinds hook"
    ],
    "fit": "Blind wand hooks and valance clips are tiny plastic parts that break in sunlight and are ideal to print in PETG.",
    "send": "A photo of the broken hook or clip and the wand/slat dimensions with a ruler.",
    "caution": "Window blinds get strong sun; request PETG or ASA so the clip does not warp in summer heat."
  },
  {
    "slug": "roller-blind-chain-connector",
    "category": "Curtains & blinds",
    "name": "Roller blind chain connector or bracket",
    "title": "Broken Roller Blind Chain Clip or Bracket",
    "summary": "A snapped bead-chain connector, chain tensioner wall clip or end-plug bracket for a roller blind.",
    "keywords": [
      "roller blind",
      "blind chain connector",
      "bead chain clip",
      "blind bracket",
      "shade bracket",
      "roller shade",
      "blind chain"
    ],
    "fit": "Chain connectors, wall tension clips and end brackets are compact, high-value replacement prints.",
    "send": "A photo of the broken part and the bead size or roller tube diameter.",
    "caution": "Keep blind cords and chains secured with a tension clip out of reach of young children."
  },
  {
    "slug": "vertical-blind-slat-hanger",
    "category": "Curtains & blinds",
    "name": "Vertical blind slat hanger or weight clip",
    "title": "Broken Vertical Blind Slat Hanger",
    "summary": "A snapped top hanger tab or bottom chain weight clip for 89 mm or 127 mm vertical window blind slats.",
    "keywords": [
      "vertical blind",
      "blind slat hanger",
      "vertical blind clip",
      "blind weight",
      "slat hanger",
      "vertical blinds"
    ],
    "fit": "Vertical blind top hangers break often and print quickly in batches.",
    "send": "A photo of an unbroken hanger next to a ruler showing the slat width (usually 89 mm or 127 mm).",
    "caution": "PETG handles sun-exposed windows better than PLA."
  },
  {
    "slug": "window-screen-corner-clip",
    "category": "Curtains & blinds",
    "name": "Window fly screen corner or retainer clip",
    "title": "Broken Window Screen Corner or Clip",
    "summary": "A cracked plastic corner key, turn-button retainer clip or pull tab for an insect fly-screen window frame.",
    "keywords": [
      "window screen clip",
      "fly screen corner",
      "mosquito screen clip",
      "screen frame corner",
      "window screen tab",
      "insect screen"
    ],
    "fit": "Fly-screen corner keys and turn-clips are simple flat parts that print accurately in weather-resistant PETG.",
    "send": "A photo of an intact corner or clip and the aluminium frame profile dimensions.",
    "caution": "Request PETG or ASA for sun-exposed exterior window frames."
  },
  {
    "slug": "vacuum-hose-adapter",
    "category": "Vacuum & garden",
    "name": "Vacuum hose adapter or reducer",
    "title": "Vacuum Cleaner Hose Adapter or Reducer",
    "summary": "A stepped hose coupler or diameter adapter to connect a vacuum cleaner hose to a different nozzle or power tool.",
    "keywords": [
      "vacuum adapter",
      "vacuum hose adapter",
      "hose reducer",
      "vacuum coupler",
      "shop vac adapter",
      "dust extraction adapter",
      "vacuum connector"
    ],
    "fit": "Custom-diameter vacuum hose adapters are one of the best uses of local 3D printing — exact inner and outer diameters in one piece.",
    "send": "A photo of both ends you want to join, with their exact inner and outer diameters in millimetres.",
    "caution": "Measure both ends with a ruler or calipers to within 0.5 mm for an airtight friction fit."
  },
  {
    "slug": "vacuum-crevice-nozzle",
    "category": "Vacuum & garden",
    "name": "Vacuum crevice nozzle or brush tool",
    "title": "Vacuum Crevice Nozzle or Small Attachment",
    "summary": "A replacement narrow crevice tool, sofa nozzle or mini radiator brush attachment for a household vacuum cleaner.",
    "keywords": [
      "vacuum nozzle",
      "crevice tool",
      "vacuum attachment",
      "vacuum crevice nozzle",
      "narrow nozzle",
      "cleaner nozzle"
    ],
    "fit": "Crevice nozzles are hollow tubes that print cleanly upright with no supports.",
    "send": "A photo of the wand end and its exact diameter (commonly 32 mm or 35 mm) plus the vacuum brand.",
    "caution": "State whether the nozzle slides over the outside of the wand or inside it."
  },
  {
    "slug": "vacuum-wall-mount-dock",
    "category": "Vacuum & garden",
    "name": "Cordless vacuum wall dock or tool holder",
    "title": "Cordless Vacuum Wall Mount or Accessory Holder",
    "summary": "A wall bracket or clip-on accessory caddy to hold cordless vacuum nozzles and wands neatly in a cupboard.",
    "keywords": [
      "vacuum wall mount",
      "vacuum holder",
      "vacuum accessory holder",
      "cordless vacuum dock",
      "dyson holder",
      "shark vacuum holder"
    ],
    "fit": "Accessory racks and wall clips print sturdily in PETG or PLA.",
    "send": "A photo of the vacuum attachments and the vacuum brand and model.",
    "caution": "For holding the full weight of a cordless vacuum body, use thick PETG and proper wall anchors."
  },
  {
    "slug": "vacuum-brush-latch-wheel",
    "category": "Vacuum & garden",
    "name": "Vacuum floor head wheel or bin latch",
    "title": "Broken Vacuum Head Wheel or Dust-Bin Latch",
    "summary": "A cracked roller-brush end cap, floor-head guide wheel or dust-bin release latch on a vacuum cleaner.",
    "keywords": [
      "vacuum wheel",
      "vacuum latch",
      "dust bin latch",
      "brush bar cap",
      "vacuum head clip",
      "vacuum roller"
    ],
    "fit": "Small floor-head wheels, end caps and bin latches are practical replacement prints in tough PETG.",
    "send": "A photo of the broken part and the vacuum brand and model number.",
    "caution": "Check whether a small metal spring or pin needs to be reused from the old latch."
  },
  {
    "slug": "robot-vacuum-ramp-wheel",
    "category": "Vacuum & garden",
    "name": "Robot vacuum threshold ramp or bumper part",
    "title": "Robot Vacuum Threshold Ramp or Wheel Part",
    "summary": "A door-threshold climbing ramp, caster wheel housing or bumper clip for a Roomba, Roborock or similar robot vacuum.",
    "keywords": [
      "robot vacuum",
      "roomba",
      "roborock",
      "threshold ramp",
      "robot vacuum ramp",
      "robot vacuum wheel",
      "dock ramp"
    ],
    "fit": "Door-threshold ramps and caster housings are popular prints tailored to your exact doorstep height.",
    "send": "A photo of the doorstep with its height in millimetres, or the broken robot vacuum part and model name.",
    "caution": "Measure the threshold height and width accurately so the robot climbs smoothly without slipping."
  },
  {
    "slug": "sink-drain-plug-strainer",
    "category": "Kitchen & bathroom",
    "name": "Sink or bathtub drain plug or hair strainer",
    "title": "Missing Sink Drain Plug or Hair Strainer",
    "summary": "A replacement sink drain strainer, shower hair catcher or decorative overflow cover ring.",
    "keywords": [
      "sink plug",
      "drain plug",
      "bathtub plug",
      "hair catcher",
      "drain strainer",
      "shower drain",
      "sink strainer"
    ],
    "fit": "Drain hair catchers and overflow rings print well in water-resistant PETG; flexible TPU works for push-in stoppers.",
    "send": "A photo of the drain opening with a ruler showing the exact inner diameter.",
    "caution": "PETG or TPU handles warm shower water much better than PLA."
  },
  {
    "slug": "shower-caddy-rail-clip",
    "category": "Kitchen & bathroom",
    "name": "Shower rail soap dish clip or caddy hook",
    "title": "Broken Shower Caddy Clip or Rail Hook",
    "summary": "A snapped clip-on hook, soap-dish bracket or bottle caddy clamp for a round bathroom shower rail.",
    "keywords": [
      "shower caddy clip",
      "shower rail hook",
      "soap dish clip",
      "shower hook",
      "bathroom rail clip",
      "shower shelf clip"
    ],
    "fit": "Clip-on shower rail hooks and soap-dish brackets print cleanly in moisture-resistant PETG.",
    "send": "A photo of the shower rail and its exact diameter in millimetres (commonly 18, 22 or 25 mm).",
    "caution": "Request PETG for warm, humid bathrooms so the clip stays strong."
  },
  {
    "slug": "shower-head-holder-bracket",
    "category": "Kitchen & bathroom",
    "name": "Shower head rail slider bracket",
    "title": "Broken Handheld Shower Head Holder",
    "summary": "A cracked sliding bracket or wall holder that holds a handheld shower head on a shower riser rail.",
    "keywords": [
      "shower head holder",
      "shower bracket",
      "shower slider",
      "shower rail bracket",
      "handheld shower holder"
    ],
    "fit": "Shower head brackets are chunky, functional prints that work well in PETG with high infill.",
    "send": "A photo of the broken bracket, the riser rail diameter and the shower hose cone diameter.",
    "caution": "Print in PETG with thick walls so it holds the shower head securely under water pressure."
  },
  {
    "slug": "toilet-seat-hinge-bumper",
    "category": "Kitchen & bathroom",
    "name": "Toilet seat bumper or hinge spacer",
    "title": "Missing Toilet Seat Bumper or Hinge Spacer",
    "summary": "A missing under-seat rubber bumper pad, lid buffer or toilet-seat hinge alignment bushing.",
    "keywords": [
      "toilet seat bumper",
      "toilet seat buffer",
      "toilet hinge spacer",
      "toilet lid bumper",
      "toilet seat pad",
      "toilet seat clip"
    ],
    "fit": "Toilet seat bumpers are small pads that print cleanly in soft TPU; hinge bushings print well in PETG.",
    "send": "A photo of a surviving bumper on the underside of the seat with a ruler showing its length, width and peg spacing.",
    "caution": "Flexible TPU gives a quiet, non-slip cushion on porcelain."
  },
  {
    "slug": "toothbrush-holder-clip",
    "category": "Kitchen & bathroom",
    "name": "Toothbrush stand or wall clip",
    "title": "Electric Toothbrush Stand or Wall Clip",
    "summary": "A drip-free stand, charger dock cover or wall-mounted head holder for manual or electric toothbrushes (such as Oral-B or Sonicare).",
    "keywords": [
      "toothbrush holder",
      "oral-b holder",
      "electric toothbrush stand",
      "toothbrush wall clip",
      "brush head holder",
      "bathroom holder"
    ],
    "fit": "Toothbrush stands and wall clips are popular, tidy prints in easy-to-clean PETG.",
    "send": "A photo of the toothbrush or charger base and the brand/model.",
    "caution": "Include drainage holes so water does not pool at the base."
  },
  {
    "slug": "sponge-sink-caddy-clip",
    "category": "Kitchen & bathroom",
    "name": "Kitchen sink sponge holder or tap clip",
    "title": "Kitchen Sink Sponge Holder or Faucet Clip",
    "summary": "A clip-on faucet sponge caddy, sink-divider saddle or dish-brush holder with drainage slots.",
    "keywords": [
      "sponge holder",
      "sink caddy",
      "faucet clip",
      "dish brush holder",
      "kitchen sponge holder",
      "sink organiser"
    ],
    "fit": "Sponge holders with slatted bases drain quickly and print cleanly in water-resistant PETG.",
    "send": "A photo of your sink edge or tap stem with the diameter or divider width in millimetres.",
    "caution": "Request PETG so warm dishwashing water does not soften the holder."
  },
  {
    "slug": "spice-jar-rack-clip",
    "category": "Kitchen & bathroom",
    "name": "Spice jar clip or foil roll holder",
    "title": "Cabinet Door Spice Jar Clip or Roll Holder",
    "summary": "A snap-in spice jar gripper clip, cabinet-door rack bracket or kitchen foil/cling-film roll holder.",
    "keywords": [
      "spice jar clip",
      "spice rack clip",
      "jar holder",
      "foil holder",
      "kitchen organiser clip",
      "cabinet door rack"
    ],
    "fit": "Spice clips and roll brackets print quickly in batches and turn empty cupboard doors into storage.",
    "send": "A photo of the spice jar with its diameter in millimetres.",
    "caution": "PETG flexes reliably for snap-in jar clips without cracking over time."
  },
  {
    "slug": "paper-towel-holder-bracket",
    "category": "Kitchen & bathroom",
    "name": "Paper towel roll holder bracket",
    "title": "Under-Cabinet Paper Towel Holder Bracket",
    "summary": "A pair of under-cabinet or wall-mounted end brackets for a kitchen paper-towel roll or toilet-paper holder.",
    "keywords": [
      "paper towel holder",
      "kitchen roll holder",
      "toilet paper holder",
      "towel roll bracket",
      "under cabinet holder"
    ],
    "fit": "Paper-towel roll brackets are simple, strong prints that mount with screws or adhesive strips.",
    "send": "A photo of the cabinet underside and the roll length.",
    "caution": "Allow enough clearance from the wall for a full fresh roll (about 75 mm radius)."
  },
  {
    "slug": "fridge-bottle-can-holder",
    "category": "Kitchen & bathroom",
    "name": "Fridge bottle stopper or can organiser",
    "title": "Fridge Bottle Stopper or Can Rack",
    "summary": "A low-profile fridge shelf bottle holder or stackable drink-can rail that stops bottles rolling.",
    "keywords": [
      "fridge bottle holder",
      "can organizer",
      "bottle rack",
      "fridge organiser",
      "drink can holder",
      "bottle stopper"
    ],
    "fit": "Bottle holders and can rails are clean, rigid prints that save fridge shelf space.",
    "send": "A photo of the fridge shelf and the bottle or can diameter.",
    "caution": "PETG handles cold fridge temperatures without becoming brittle."
  },
  {
    "slug": "garden-hose-nozzle-adapter",
    "category": "Vacuum & garden",
    "name": "Garden hose adapter or spray nozzle",
    "title": "Garden Hose Quick-Connect Adapter or Cap",
    "summary": "A replacement garden-hose connector ring, tap adapter, watering-can rose or hose end cap.",
    "keywords": [
      "garden hose adapter",
      "hose nozzle",
      "hose connector",
      "watering can rose",
      "gardena adapter",
      "hose cap",
      "sprinkler nozzle"
    ],
    "fit": "Hose end caps, watering roses and quick-connect accessories print well in tough, weather-resistant PETG.",
    "send": "A photo of the hose fitting and thread or connector size (for example standard 1/2 inch or Gardena style).",
    "caution": "High-pressure tap threads need a rubber O-ring or washer to seal without dripping."
  },
  {
    "slug": "garden-hose-reel-crank",
    "category": "Vacuum & garden",
    "name": "Garden hose reel handle or guide",
    "title": "Broken Garden Hose Reel Crank or Guide",
    "summary": "A snapped winding crank handle, hose-guide roller or wall-mount latch on a garden hose reel.",
    "keywords": [
      "hose reel handle",
      "hose reel crank",
      "hose guide",
      "hose reel clip",
      "garden reel part"
    ],
    "fit": "Reel crank handles and wall-latch clips are chunky parts that print strongly in outdoor PETG or ASA.",
    "send": "A photo of the broken crank and shaft shape with a ruler, plus the hose reel brand.",
    "caution": "Request UV-resistant PETG or ASA for year-round outdoor exposure."
  },
  {
    "slug": "plant-pot-trellis-clip",
    "category": "Vacuum & garden",
    "name": "Plant stem clip or trellis bracket",
    "title": "Plant Stem Support Clip or Greenhouse Clip",
    "summary": "A gentle snap-on climbing-plant stem clip, tomato trellis clip, pot-rim saucer clip or greenhouse glazing clip.",
    "keywords": [
      "plant clip",
      "trellis clip",
      "tomato clip",
      "orchid clip",
      "plant support",
      "greenhouse clip",
      "garden clip"
    ],
    "fit": "Plant stem clips and trellis connectors print fast in batches of 10 to 30.",
    "send": "A photo of the stake or trellis diameter and the plant stem size.",
    "caution": "PETG holds up outdoors in sun and watering much better than PLA."
  },
  {
    "slug": "rain-gutter-downspout-clip",
    "category": "Vacuum & garden",
    "name": "Rain gutter clip or leaf guard",
    "title": "Rain Gutter Clip, Leaf Guard or Downspout Bracket",
    "summary": "A clip-on gutter leaf strainer, downspout pipe spacer or string-light gutter hook.",
    "keywords": [
      "gutter clip",
      "gutter hook",
      "downspout bracket",
      "leaf guard",
      "gutter strainer",
      "rain pipe clip"
    ],
    "fit": "Gutter hooks and downspout strainers are durable outdoor prints in PETG or ASA.",
    "send": "A photo of the gutter lip or downspout diameter in millimetres.",
    "caution": "Use UV-resistant PETG or ASA for exterior gutters."
  },
  {
    "slug": "bike-accessory-mount-clip",
    "category": "Vacuum & garden",
    "name": "Bicycle light mount, bell or mudguard clip",
    "title": "Broken Bike Light Mount or Mudguard Clip",
    "summary": "A replacement handlebar light bracket, reflector clamp, bike-computer mount or mudguard stay clip.",
    "keywords": [
      "bike light mount",
      "handlebar mount",
      "mudguard clip",
      "fender clip",
      "bike mount",
      "bicycle clip",
      "reflector bracket"
    ],
    "fit": "Non-structural handlebar accessory clamps and mudguard clips print cleanly in tough PETG.",
    "send": "A photo of the broken mount and the handlebar or seatpost diameter (commonly 22.2, 25.4 or 31.8 mm).",
    "caution": "Only for light accessories and mudguards — never print brake, steering or structural bike parts."
  },
  {
    "slug": "patio-umbrella-ring-cap",
    "category": "Vacuum & garden",
    "name": "Patio table umbrella ring or pole cap",
    "title": "Missing Patio Table Umbrella Hole Ring",
    "summary": "A cracked or missing centre-hole reducer ring, blanking plug or base sleeve for a garden parasol table.",
    "keywords": [
      "umbrella ring",
      "parasol ring",
      "patio table plug",
      "umbrella hole cap",
      "table hole ring",
      "parasol sleeve"
    ],
    "fit": "Table umbrella rings and blanking caps are simple circular prints sized to your exact table hole and pole.",
    "send": "A photo of the table hole with its diameter and the parasol pole diameter in millimetres.",
    "caution": "Request PETG or ASA so summer sun does not warp the ring."
  },
  {
    "slug": "phone-desk-stand",
    "category": "Stands, toys & bags",
    "name": "Smartphone desk stand",
    "title": "Phone Desk Stand or Charging Dock",
    "summary": "An angled desk stand, bedside charging dock or kitchen recipe stand for a smartphone.",
    "keywords": [
      "phone stand",
      "phone holder",
      "smartphone stand",
      "iphone stand",
      "charging stand",
      "desk phone stand",
      "mobile stand"
    ],
    "fit": "Phone stands are one of the most reliable everyday 3D prints, with room for a charging cable slot.",
    "send": "A photo of your phone in its case and its thickness in millimetres.",
    "caution": "Mention if you use a thick protective case so the bottom lip fits comfortably."
  },
  {
    "slug": "tablet-desk-stand",
    "category": "Stands, toys & bags",
    "name": "Tablet or e-reader desk stand",
    "title": "Tablet or iPad Desk Stand",
    "summary": "A sturdy angled desk stand or wall dock for an iPad, Android tablet or Kindle e-reader.",
    "keywords": [
      "tablet stand",
      "ipad stand",
      "kindle stand",
      "e-reader stand",
      "tablet holder",
      "tablet wall mount"
    ],
    "fit": "Tablet stands print solidly with wide bases so larger screens do not tip backwards.",
    "send": "The tablet model or thickness with its case, plus whether you use it portrait or landscape.",
    "caution": "Add small rubber feet underneath if placing on a glossy desk."
  },
  {
    "slug": "laptop-riser-stand",
    "category": "Stands, toys & bags",
    "name": "Laptop riser stand or vertical dock",
    "title": "Laptop Desk Riser or Vertical Stand",
    "summary": "A pair of ventilated desk riser feet or a vertical clamshell dock to hold a laptop neatly on a desk.",
    "keywords": [
      "laptop stand",
      "laptop riser",
      "vertical laptop stand",
      "macbook stand",
      "laptop dock",
      "laptop feet"
    ],
    "fit": "Vertical laptop docks and two-piece risers are strong, practical prints sized to your laptop thickness.",
    "send": "The laptop model or closed thickness in millimetres.",
    "caution": "Use PETG or high-infill PLA and keep air vents uncovered."
  },
  {
    "slug": "monitor-webcam-clip",
    "category": "Stands, toys & bags",
    "name": "Monitor top shelf or webcam clip",
    "title": "Monitor Webcam Clip or Top Shelf",
    "summary": "A clip-on webcam mount, light-bar bracket or slim top shelf that perches on a flat-screen computer monitor.",
    "keywords": [
      "webcam mount",
      "monitor clip",
      "monitor shelf",
      "webcam stand",
      "monitor holder",
      "screen clip"
    ],
    "fit": "Monitor clips and light top shelves are simple rigid prints matched to your screen bezel thickness.",
    "send": "A photo of the top edge of the monitor and its thickness in millimetres.",
    "caution": "Keep top shelves for light items only (remotes, webcams, pens) so the monitor bezel is not stressed."
  },
  {
    "slug": "board-game-piece-holder",
    "category": "Stands, toys & bags",
    "name": "Board game piece, token or card holder",
    "title": "Missing Board Game Piece or Card Holder",
    "summary": "A replacement game token, meeple, playing-card stand or board-game tray insert (for ages 3 and up).",
    "keywords": [
      "board game piece",
      "meeple",
      "card holder",
      "game token",
      "board game organizer",
      "playing card stand",
      "catan piece"
    ],
    "fit": "Board game pieces, card racks and box organisers are crisp, fun local 3D prints.",
    "send": "A photo of a matching piece next to a ruler, plus the game name and colour.",
    "caution": "Small pieces are a choking hazard — not suitable for children under 3 years old."
  },
  {
    "slug": "chess-checkers-piece",
    "category": "Stands, toys & bags",
    "name": "Replacement chess piece or dice tray",
    "title": "Missing Chess Piece, Checker or Dice Tray",
    "summary": "A single missing chess pawn, knight, queen, backgammon checker or tabletop dice tray (for ages 3 and up).",
    "keywords": [
      "chess piece",
      "chess pawn",
      "chess knight",
      "checker piece",
      "backgammon piece",
      "dice tray",
      "tabletop game"
    ],
    "fit": "Replacement chess pieces and checkers print cleanly and can be scaled to match your board square size.",
    "send": "A photo of the surviving pieces next to a ruler showing base diameter and height.",
    "caution": "Not suitable for children under 3 years old due to small parts."
  },
  {
    "slug": "toy-track-connector-clip",
    "category": "Stands, toys & bags",
    "name": "Wooden train track or toy road connector",
    "title": "Wooden Train Track Adapter or Connector",
    "summary": "A male-to-male dogbone connector, bridge pier or adapter piece for Brio / IKEA wooden train tracks (ages 3+).",
    "keywords": [
      "train track connector",
      "brio track",
      "wooden train",
      "track adapter",
      "toy track",
      "train bridge",
      "duplo track"
    ],
    "fit": "Wooden train track adapters and bridge supports are durable, precision prints loved by families.",
    "send": "A photo of the track ends you want to join (such as Brio, IKEA Lillabo or Thomas).",
    "caution": "For children aged 3 and older only; inspect for smooth edges and no loose small parts."
  },
  {
    "slug": "picture-frame-stand-clip",
    "category": "Stands, toys & bags",
    "name": "Picture frame easel stand or back clip",
    "title": "Broken Picture Frame Stand or Back Clip",
    "summary": "A snapped photo-frame easel leg, turn-button backing clip or flush wall-hanger bracket.",
    "keywords": [
      "picture frame stand",
      "photo frame clip",
      "frame easel",
      "frame backing clip",
      "wall frame hanger",
      "picture hanger"
    ],
    "fit": "Frame stands and turn-button backing clips are flat, fast prints that rescue favourite photo frames.",
    "send": "A photo of the back of the frame and the frame height.",
    "caution": "For heavy glass wall frames, use metal wall fixings; printed stands suit tabletop frames."
  },
  {
    "slug": "luggage-handle-foot-part",
    "category": "Stands, toys & bags",
    "name": "Suitcase handle cap, foot stud or zipper pull",
    "title": "Broken Suitcase Foot Stud or Zipper Pull",
    "summary": "A missing luggage side-foot stud, telescopic handle end cap or replacement zipper pull tab.",
    "keywords": [
      "suitcase foot",
      "luggage foot",
      "zipper pull",
      "suitcase handle cap",
      "luggage part",
      "zip pull tab"
    ],
    "fit": "Zipper pulls and side-resting foot studs are tough, compact prints in PETG or TPU.",
    "send": "A photo of an intact foot stud or zipper slider with a ruler.",
    "caution": "Zipper pulls clip straight onto intact metal sliders; load-bearing main handles need metal reinforcement."
  },
  {
    "slug": "backpack-strap-buckle",
    "category": "Stands, toys & bags",
    "name": "Backpack strap buckle or webbing clip",
    "title": "Broken Backpack Strap Buckle or Slider",
    "summary": "A snapped side-release buckle, webbing triglide slider or strap-keeper clip for a backpack or tote bag.",
    "keywords": [
      "backpack buckle",
      "strap buckle",
      "webbing clip",
      "triglide slider",
      "bag buckle",
      "strap keeper",
      "side release buckle"
    ],
    "fit": "Replacement webbing sliders and light-duty side-release buckles print cleanly in tough PETG.",
    "send": "A photo of the broken buckle and the exact webbing strap width (commonly 20, 25 or 38 mm).",
    "caution": "For everyday bags and backpacks only — never for climbing, child seats, car harnesses or safety gear."
  }
];

export const PARTS = BASE_PARTS.concat(EXTRA_PARTS, OFFICIAL_PARTS);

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
  "usb-lightning-cable-protector": [
    {"title":"Apple Lightning to USB C cable protector","designer":"3dfancierprints","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/169435-apple-lightning-to-usb-c-cable-protector"},
    {"title":"Apple Magsafe USB C cable protector","designer":"Nusselt","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/265719-apple-magsafe-usb-c-cable-protector"}
  ],
  "charger-cord-strain-relief": [
    {"title":"Apple Magsafe USB C cable protector","designer":"Nusselt","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/265719-apple-magsafe-usb-c-cable-protector"},
    {"title":"MagSafe Cable Protector / Splint","designer":"LZ1FLY","license":"CC0","source":"Printables","url":"https://www.printables.com/model/31033-magsafe-cable-protector-splint"}
  ],
  "desk-cable-comb-organiser": [
    {"title":"Under-Desk Cable Holder","designer":"Gianni Born","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/309082-under-desk-cable-holder"},
    {"title":"Strong Locking Cable Clip, Universal Desk Cable Holder","designer":"neoyarus","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/1408377-strong-locking-cable-clip-universal-desk-cable-hol"}
  ],
  "under-desk-cable-clip": [
    {"title":"Under-desk cable management clip","designer":"cclifford","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/679914-under-desk-cable-management-clip"},
    {"title":"Minimal Cable Clips – Adhesive Under Desk Wire Organizer","designer":"TrueAngleCo","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/1602805-minimal-cable-clips-adhesive-under-desk-wire-organ"}
  ],
  "headphone-desk-hook": [
    {"title":"Under-desk headphone holder","designer":"Matvei","license":"CC0","source":"Printables","url":"https://www.printables.com/model/75530-under-desk-headphone-holder"},
    {"title":"Under-desk Headphone Holder for IKEA Adils and Linnom","designer":"Simon Erlic","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/194109-under-desk-headphone-holder-for-ikea-adils-and-lin"}
  ],
  "mouse-scroll-wheel": [
    {"title":"Microsoft 1850 mouse scroll wheel replacement guide","designer":"someoneonly","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/160074-microsoft-1850-mouse-scroll-wheel-replacement-guid"},
    {"title":"Logitech G502/G900/G903/G500 mouse Scroll wheel outer","designer":"Aksium","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/206243-logitech-g502g900g903g500-mouse-scroll-wheel-outer"}
  ],
  "mouse-battery-cover": [
    {"title":"Onn/Blackweb Bluetooth Mouse Battery Cover","designer":"Cam","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/298313-onnblackweb-bluetooth-mouse-battery-cover"},
    {"title":"ANKER Vertical Mouse Battery Cover","designer":"EaziG","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/360775-anker-vertical-mouse-battery-cover"}
  ],
  "mouse-shell-button-part": [
    {"title":"Lightweight Fingertip Mouse for GPW with Side Buttons","designer":"Yukari._.","license":"CC BY-NC-SA","source":"Printables","url":"https://www.printables.com/model/1397586-lightweight-fingertip-mouse-for-gpw-with-side-butt"},
    {"title":"Microsoft Sculpt Comfort Mouse Top Shell/Battery Cover Scan","designer":"SantyC93","license":"CC BY-NC-SA","source":"Printables","url":"https://www.printables.com/model/694058-microsoft-sculpt-comfort-mouse-top-shellbattery-co"}
  ],
  "mouse-bungee-holder": [
    {"title":"Mouse Bungee","designer":"TomHoyleDesign","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/90240-mouse-bungee"},
    {"title":"Mouse Bungee Screwable","designer":"TomusPrint","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/836968-mouse-bungee-screwable"}
  ],
  "keyboard-flip-foot": [
    {"title":"GMMK Keyboard Foot Replacement","designer":"Ehwar","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/86413-gmmk-keyboard-foot-replacement"},
    {"title":"Logitech K860 7 degree keyboard foot","designer":"dereksrose","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/131139-logitech-k860-7-degree-keyboard-foot"}
  ],
  "mechanical-keycap": [
    {"title":"Simple Cherry MX Keycap","designer":"3dNerdcave","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/118708-simple-cherry-mx-keycap"},
    {"title":"Flat MX Keycap","designer":"Shib Mc Ne","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/67474-flat-mx-keycap"}
  ],
  "game-controller-battery-cover": [
    {"title":"Xbox Series S/X Controller Battery Cover","designer":"GQinc","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/297166-xbox-series-sx-controller-battery-cover"},
    {"title":"Xbox Series X/S controller battery cover","designer":"Wyatt Luce","license":"CC0","source":"Printables","url":"https://www.printables.com/model/588588-xbox-series-xs-controller-battery-cover"}
  ],
  "game-controller-thumbstick": [
    {"title":"Xbox one controller thumbstick cap","designer":"Katona Edvard","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/621790-xbox-one-controller-thumbstick-cap"},
    {"title":"PS4 Controller Thumbstick replacement with flex cap","designer":"Stefan","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/871549-ps4-controller-thumbstick-replacement-with-flex-ca"}
  ],
  "remote-control-wall-holder": [
    {"title":"Wall Mountable Remote Control Holder - for 3 remotes!","designer":"Gorefish","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/26670-wall-mountable-remote-control-holder-for-3-remotes"},
    {"title":"Wall holder for remote control TV or Airco","designer":"JW693D","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/229642-wall-holder-for-remote-control-tv-or-airco"}
  ],
  "battery-box-lid": [
    {"title":"Xiaomi Mi Box - Remote battery cover","designer":"vermotr","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/702400-xiaomi-mi-box-remote-battery-cover"},
    {"title":"RC4WD Mojave II - Body Parts / Update 2026.08.29 - Shock-Tower Cover and Battery Box Combo","designer":"Revellio","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1150117-rc4wd-mojave-ii-body-parts-update-20260829-shock-t"}
  ],
  "ac-remote-wall-bracket": [
    {"title":"Mitsubishi AC Remote Holder","designer":"polmdm","license":"CC0","source":"Printables","url":"https://www.printables.com/model/312453-mitsubishi-ac-remote-holder"},
    {"title":"Gree AC Remote Holder (YAP1F7)","designer":"zofo007","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/922786-gree-ac-remote-holder-yap1f7"}
  ],
  "cabinet-knob-pull": [
    {"title":"Beautiful rose cabinet knob","designer":"mislavcuze","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/306226-beautiful-rose-cabinet-knob"},
    {"title":"Twisted Cabinet Knob","designer":"loidolt","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/157163-twisted-cabinet-knob"}
  ],
  "wardrobe-door-handle": [
    {"title":"Wardrobe handle Dino","designer":"Radek","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/844479-wardrobe-handle-dino"},
    {"title":"(parametric) variable handle (for wardrobe, closet and alike)","designer":"Yell","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/121587-parametric-variable-handle-for-wardrobe-closet-and"}
  ],
  "potentiometer-audio-knob": [
    {"title":"Potentiometer Knob - 6mm slotted","designer":"Glen Bayley","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/1198622-potentiometer-knob-6mm-slotted"},
    {"title":"Potentiometer knob","designer":"SamDe","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/99044-potentiometer-knob"}
  ],
  "fridge-shelf-bracket-clip": [
    {"title":"Clip-on fridge shelf labels","designer":"Minion","license":"CC0","source":"Printables","url":"https://www.printables.com/model/1283409-clip-on-fridge-shelf-labels"},
    {"title":"Airstream Basecamp Fridge Shelf Clip","designer":"mattesser","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1359879-airstream-basecamp-fridge-shelf-clip"}
  ],
  "washing-machine-handle-clip": [
    {"title":"Beko washing machine door handle replacement (282878)","designer":"pajdzik","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1031401-beko-washing-machine-door-handle-replacement-28287"},
    {"title":"Door Handle Lever Fix for Bosch/Siemens Washing Machine","designer":"vnb","license":"GNU General Public License v3.0","source":"Printables","url":"https://www.printables.com/model/180749-door-handle-lever-fix-for-boschsiemens-washing-mac"}
  ],
  "coffee-machine-lid-clip": [
    {"title":"Lelit Bianca portafilter holder","designer":"Alex Kolpa","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/707952-lelit-bianca-portafilter-holder"},
    {"title":"DF54 54mm Portafilter Holder","designer":"seventh7","license":"CC0","source":"Printables","url":"https://www.printables.com/model/978145-df54-54mm-portafilter-holder"}
  ],
  "drawer-divider-clip": [
    {"title":"Packout Drawer Divider Clips","designer":"PimpMyPackout","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/67518-packout-drawer-divider-clips"},
    {"title":"Clips for Drawer Dividers","designer":"RWood","license":"CC0","source":"Printables","url":"https://www.printables.com/model/1115145-clips-for-drawer-dividers"}
  ],
  "cabinet-door-catch-stop": [
    {"title":"Cabinet Door Latch","designer":"aleung","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/711198-cabinet-door-latch"},
  ],
  "furniture-leg-foot-glide": [
    {"title":"Chair Leg Cap / Plug","designer":"Hans","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1216201-chair-leg-cap-plug"},
    {"title":"Spherical Furniture Glider | Ball-End Chair Leg Cap (Parametric)","designer":"Rojo Rojito 3D","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1631321-spherical-furniture-glider-ball-end-chair-leg-cap"}
  ],
  "chair-caster-leveler-insert": [
    {"title":"Office Chair Wheel Stopper","designer":"Luoti","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/613828-office-chair-wheel-stopper"},
    {"title":"Low-Profile Chair Wheel Stopper (Remix)","designer":"Nicolas Castellanos","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1078570-low-profile-chair-wheel-stopper-remix"}
  ],
  "shelf-support-pin": [
    {"title":"IKEA Shelf Support Pin (HEMNES/BRIMNES) - 110525","designer":"Marius Bendsen","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/466785-ikea-shelf-support-pin-hemnesbrimnes-110525"},
    {"title":"Refrigerator Glass Shelf Support Pin","designer":"Jannik Kramer","license":"CC0","source":"Printables","url":"https://www.printables.com/model/626862-refrigerator-glass-shelf-support-pin"}
  ],
  "wardrobe-rod-bracket": [
    {"title":"Closet rod bracket","designer":"scmanjarrez","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/134285-closet-rod-bracket"},
    {"title":"Wardrobe closet rod bracket / bar holder","designer":"Ketil","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/65948-wardrobe-closet-rod-bracket-bar-holder"}
  ],
  "bed-slat-holder-cap": [
    {"title":"Bed Slat Holder","designer":"Guthers","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/845373-bed-slat-holder"},
    {"title":"Bed Slat Holder","designer":"Radovan Cechel","license":"CC0","source":"Printables","url":"https://www.printables.com/model/850613-bed-slat-holder"}
  ],
  "table-leaf-alignment-clip": [
    {"title":"Charging Cable Holder and Table Clip","designer":"Saminglis","license":"CC0","source":"Printables","url":"https://www.printables.com/model/57554-charging-cable-holder-and-table-clip"},
    {"title":"Folding slat camping table clip","designer":"1944GPW","license":"CC0","source":"Printables","url":"https://www.printables.com/model/165385-folding-slat-camping-table-clip"}
  ],
  "folding-chair-joint-cap": [
    {"title":"Office chair armrest fix","designer":"RobSmo","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/296556-office-chair-armrest-fix"},
    {"title":"Clips for Folding Camp Chair","designer":"batman","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/141245-clips-for-folding-camp-chair"}
  ],
  "furniture-tube-end-cap": [
    {"title":"End Cap, Square Tube 45mm OD","designer":"ATBOT","license":"CC0","source":"Printables","url":"https://www.printables.com/model/247571-end-cap-square-tube-45mm-od"},
    {"title":"Flexible Vierkantrohrendkappe / Flex Square Tube End Cap / Anpassbares / Customizable OpenSCAD- Script","designer":"kaytec","license":"CC0","source":"Printables","url":"https://www.printables.com/model/884287-flexible-vierkantrohrendkappe-flex-square-tube-end"}
  ],
  "coat-wall-hook": [
    {"title":"Wall Hooks, Coat Hooks","designer":"Stigern","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/695004-wall-hooks-coat-hooks"},
    {"title":"Cat key Hook - better wall fixation and customizable face plate","designer":"PapaYankee","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/810656-cat-key-hook-better-wall-fixation-and-customizable"}
  ],
  "over-door-hook": [
    {"title":"Over Door Hook","designer":"CG123","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/537810-over-door-hook"},
    {"title":"Over-door hook","designer":"Alex C","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/468870-over-door-hook"}
  ],
  "pegboard-hook-holder": [
    {"title":"IKEA SKADIS hook collection - kolekce háčků","designer":"Pavel","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/37082-ikea-skadis-hook-collection-kolekce-hacku"},
    {"title":"IKEA Skadis Hook","designer":"Macmade","license":"CC0","source":"Printables","url":"https://www.printables.com/model/107818-ikea-skadis-hook"}
  ],
  "towel-bar-bracket": [
    {"title":"Parametric radiator towel hook","designer":"vaxxi","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/48442-parametric-radiator-towel-hook"},
    {"title":"Drying Rack Bathroom Heater Radiator Towel Hook Hanger","designer":"sternli27","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/707538-drying-rack-bathroom-heater-radiator-towel-hook-ha"}
  ],
  "broom-mop-wall-clip": [
    {"title":"Broom holder - wall mounted bistable","designer":"Roops","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/1783352-broom-holder-wall-mounted-bistable"},
    {"title":"Broom Holder | Wall Mount Clamp","designer":"the freewheeler","license":"CC0","source":"Printables","url":"https://www.printables.com/model/64117-broom-holder-wall-mount-clamp"}
  ],
  "clothes-hanger-drying-clip": [
    {"title":"Repair Clip for Clothes Drying Rack - 190 Sizes","designer":"tljuniper","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/1783004-repair-clip-for-clothes-drying-rack-190-sizes"},
    {"title":"Drying rack clip","designer":"Godvik3D","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/360478-drying-rack-clip"}
  ],
  "bag-sealing-clip": [
    {"title":"Bag Clip (PRINT IN PLACE CAM)","designer":"Andrei","license":"GNU General Public License v3.0","source":"Printables","url":"https://www.printables.com/model/27216-bag-clip-print-in-place-cam"},
    {"title":"Zippy Bag Clip (print-in-place-ish)","designer":"LoboCNC","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/237467-zippy-bag-clip-print-in-place-ish"}
  ],
  "toothpaste-tube-squeezer": [
    {"title":"Toothpaste Squeezer","designer":"Spidersky1489","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/26897-toothpaste-squeezer"},
    {"title":"Hanging Toothpaste Squeezer","designer":"TinkrMakr","license":"CC0","source":"Printables","url":"https://www.printables.com/model/47106-hanging-toothpaste-squeezer"}
  ],
  "bottle-cap-replacement": [
    {"title":"5 Gallon Water Bottle Cap","designer":"DP","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/146632-5-gallon-water-bottle-cap"},
    {"title":"Water bottle cap","designer":"mkosiedowski","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/150098-water-bottle-cap"}
  ],
  "screw-hole-cover-cap": [
    {"title":"openGrid Torx T15 Screw Hole Cover/Cap","designer":"Michael Baisch","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/1654692-opengrid-torx-t15-screw-hole-covercap"},
    {"title":"Hairdryer Holder - Screw Hole Cap / Cover","designer":"gmlupatelli","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/436310-hairdryer-holder-screw-hole-cap-cover"}
  ],
  "dust-cap-port-cover": [
    {"title":"Micro-USB Dust Cover TPU","designer":"3DMegoldasok","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/667246-micro-usb-dust-cover-tpu"},
    {"title":"K1 USB Dust Cover","designer":"Armin","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/633809-k1-usb-dust-cover"}
  ],
  "light-duty-plastic-hinge": [
    {"title":"Print-in-place hinge","designer":"Kamil K","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/155332-print-in-place-hinge"},
    {"title":"Disposal Box with Print in Place Hinge – Various Sizes","designer":"Metikumi","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/131037-disposal-box-with-print-in-place-hinge-various-siz"}
  ],
  "hinge-cover-cap": [
    {"title":"Can cover with upgraded hinge","designer":"daniswidi","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/586304-can-cover-with-upgraded-hinge"},
    {"title":"Hinge Cap (Cover) for Dr Hahn KT-EN, KT-N 6R, KT-V 6R, KT-SN, KT-SV, and KT-B 6R - OpenJSCAD model","designer":"Taras Shevchenko / Ukraine","license":"GNU General Public License v3.0","source":"Printables","url":"https://www.printables.com/model/713439-hinge-cap-cover-for-dr-hahn-kt-en-kt-n-6r-kt-v-6r-"}
  ],
  "storage-box-latch-clip": [
    {"title":"Stackable Apple Watch Band Storage box","designer":"Glenn","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/48465-stackable-apple-watch-band-storage-box"},
    {"title":"SNAP LATCH STORAGE BOX (Parametric)","designer":"Дмитрий Макаров","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1851886-snap-latch-storage-box-parametric"}
  ],
  "curtain-track-glider-hook": [
    {"title":"Fast Print Shower Curtain Hooks - Fits Glider Rail Tracks","designer":"Franko3d","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/295186-fast-print-shower-curtain-hooks-fits-glider-rail-t"},
    {"title":"curtain track gliders stop end","designer":"hygy","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/212681-curtain-track-gliders-stop-end"}
  ],
  "curtain-rod-bracket-finial": [
    {"title":"Curtain Rod Bracket","designer":"Eirik Jeppesen","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/635892-curtain-rod-bracket"},
    {"title":"Curtain rod bracket (18mm rod)","designer":"RawDR","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/268313-curtain-rod-bracket-18mm-rod"}
  ],
  "venetian-blind-wand-hook": [
    {"title":"Hunter Douglas Woodmates Valence Clip 2-1/2'' | 63.5mm - Window Venetian Blind Decoration","designer":"TinkerTurtle","license":"CC0","source":"Printables","url":"https://www.printables.com/model/577551-hunter-douglas-woodmates-valence-clip-2-12-635mm-w"},
    {"title":"Venetian Blind Clip","designer":"Foden","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/491895-venetian-blind-clip"}
  ],
  "roller-blind-chain-connector": [
    {"title":"Replacement bracket and tube insert for roller blinds","designer":"PlaceboGazebo","license":"GNU General Public License v2.0","source":"Printables","url":"https://www.printables.com/model/678351-replacement-bracket-and-tube-insert-for-roller-bli"},
    {"title":"roller blind bracket","designer":"PeterK","license":"CC0","source":"Printables","url":"https://www.printables.com/model/4060-roller-blind-bracket"}
  ],
  "vertical-blind-slat-hanger": [
    {"title":"Vertical Blind Hanger","designer":"Drath1995","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/246858-vertical-blind-hanger"},
    {"title":"Hanger for vertical blinds","designer":"fd","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/481237-hanger-for-vertical-blinds"}
  ],
  "window-screen-corner-clip": [
    {"title":"Window Screen Clip – Replacement","designer":"Layer By Layer","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/236868-window-screen-clip-replacement"},
    {"title":"Window Screen Clip","designer":"Ken226","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/482214-window-screen-clip"}
  ],
  "vacuum-hose-adapter": [
    {"title":"Karcher vacuum hose adapter","designer":"Joshyu","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/34889-karcher-vacuum-hose-adapter"},
    {"title":"Ridgid Shop Vac to Ridgid Miter Saw Vacuum Hose Adapter","designer":"ChiTownMonty","license":"CC0","source":"Printables","url":"https://www.printables.com/model/147035-ridgid-shop-vac-to-ridgid-miter-saw-vacuum-hose-ad"}
  ],
  "vacuum-crevice-nozzle": [
    {"title":"Vacuum Crevice Tool for 32mm tube","designer":"DGA","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/115293-vacuum-crevice-tool-for-32mm-tube"},
    {"title":"Ryobi Evercharge Vacuum Crevice Tool","designer":"KrazeeKamikazee","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/504780-ryobi-evercharge-vacuum-crevice-tool"}
  ],
  "vacuum-wall-mount-dock": [
    {"title":"Dyson vacuum accessory holder/mount","designer":"Marius Helmer Larsen","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/236638-dyson-vacuum-accessory-holdermount"},
    {"title":"dewalt vacuum accessory holder","designer":"zebrew","license":"CC0","source":"Printables","url":"https://www.printables.com/model/1149963-dewalt-vacuum-accessory-holder"}
  ],
  "vacuum-brush-latch-wheel": [
    {"title":"Philips vacuum cleaner rear wheel repair","designer":"Mohammad Reza Moazami","license":"CC0","source":"Printables","url":"https://www.printables.com/model/473113-philips-vacuum-cleaner-rear-wheel-repair"},
    {"title":"Vacuum Cleaner Replacement Wheel (Siemens Z3.0)","designer":"andy","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/237650-vacuum-cleaner-replacement-wheel-siemens-z30"}
  ],
  "robot-vacuum-ramp-wheel": [
    {"title":"Robot Vacuum Cleaner Ramp","designer":"OJF","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/188159-robot-vacuum-cleaner-ramp"},
    {"title":"Robot Vacuum Ramp light","designer":"rg3d","license":"CC0","source":"Printables","url":"https://www.printables.com/model/1406648-robot-vacuum-ramp-light"}
  ],
  "sink-drain-plug-strainer": [
    {"title":"Shower Drain Hair Catcher","designer":"MrCarri","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/1125844-shower-drain-hair-catcher"},
    {"title":"Shower drain hair catcher","designer":"W B","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1363099-shower-drain-hair-catcher"}
  ],
  "shower-caddy-rail-clip": [
    {"title":"Fast Print Shower Curtain Hooks - Fits Glider Rail Tracks","designer":"Franko3d","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/295186-fast-print-shower-curtain-hooks-fits-glider-rail-t"},
    {"title":"Shower Rail Hook","designer":"slash66","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/367153-shower-rail-hook"}
  ],
  "shower-head-holder-bracket": [
    {"title":"Shower Head Holder","designer":"Lukáš Holoubek","license":"CC0","source":"Printables","url":"https://www.printables.com/model/514997-shower-head-holder"},
    {"title":"Adjustable shower head holder","designer":"Michael","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/38894-adjustable-shower-head-holder"}
  ],
  "toilet-seat-hinge-bumper": [
    {"title":"Toilet seat damper / WC Seat Bumper - Toilettensitzdämpfer / WC Sitz Puffer","designer":"5ch4b381","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1030743-toilet-seat-damper-wc-seat-bumper-toilettensitzdam"},
    {"title":"Toilet lid seat rubber bumper, shock absorber. borracha tampa da sanita","designer":"Filipeulv","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/356909-toilet-lid-seat-rubber-bumper-shock-absorber-borra"}
  ],
  "toothbrush-holder-clip": [
    {"title":"Oral-B Electric Toothbrush holder","designer":"Toxværd","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/393824-oral-b-electric-toothbrush-holder"},
    {"title":"Electric Toothbrush Holder - Oral B","designer":"David Watt","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1023419-electric-toothbrush-holder-oral-b"}
  ],
  "sponge-sink-caddy-clip": [
    {"title":"Perforated Sink Sponge Holder(s) - Single + Double Sided (15mm or 20mm Pinch)","designer":"Jake Reeves","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/167167-perforated-sink-sponge-holders-single-double-sided"},
    {"title":"Kitchen sink sponge holder","designer":"Siggy101","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/294205-kitchen-sink-sponge-holder"}
  ],
  "spice-jar-rack-clip": [
    {"title":"Spice rack jar clips","designer":"jeffcapeshop","license":"CC0","source":"Printables","url":"https://www.printables.com/model/51024-spice-rack-jar-clips"},
    {"title":"Spice Organizer holder spice rack spice stand kitchen easy printable without support for spicebags spice bags easy print without support","designer":"REDZC","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1138826-spice-organizer-holder-spice-rack-spice-stand-kitc"}
  ],
  "paper-towel-holder-bracket": [
    {"title":"Spiral Vertical Paper Towel Holder","designer":"Ken Mills","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/529983-spiral-vertical-paper-towel-holder"},
    {"title":"Paper towel holder","designer":"Nazar78","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/193755-paper-towel-holder"}
  ],
  "fridge-bottle-can-holder": [
    {"title":"Fridge Bottle Holder","designer":"Yordan","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/651444-fridge-bottle-holder"},
    {"title":"YAFBH Fridge Bottle Holder","designer":"Syspeg","license":"CC0","source":"Printables","url":"https://www.printables.com/model/72187-yafbh-fridge-bottle-holder"}
  ],
  "garden-hose-nozzle-adapter": [
    {"title":"Garden Hose Adapter / Connector (20mm hose)","designer":"PrismaPrints","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/556498-garden-hose-adapter-connector-20mm-hose"},
    {"title":"1/2 0.5 inch hose barb to male garden hose adapter","designer":"SmilingImpact","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/226471-12-05-inch-hose-barb-to-male-garden-hose-adapter"}
  ],
  "garden-hose-reel-crank": [
    {"title":"Gardena Hose Reel Replacement Handle","designer":"dblyu","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/889408-gardena-hose-reel-replacement-handle"},
    {"title":"Garden hose reel handle / rukojeť kliky navíjecího bubnu pro zahradní hadici","designer":"Jiří Šilhavík","license":"CC0","source":"Printables","url":"https://www.printables.com/model/497610-garden-hose-reel-handle-rukojet-kliky-navijeciho-b"}
  ],
  "plant-pot-trellis-clip": [
    {"title":"Plant Support Clip","designer":"Buchtomil","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/1195546-plant-support-clip"},
    {"title":"Plantenclip voor een rond steunstokje, Plant clip for a round support stick.","designer":"Ludo B","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/228479-plantenclip-voor-een-rond-steunstokje-plant-clip-f"}
  ],
  "rain-gutter-downspout-clip": [
    {"title":"Skadis hook for wire cutter (thicker and stronger clip)","designer":"thesambu","license":"CC0","source":"Printables","url":"https://www.printables.com/model/861539-skadis-hook-for-wire-cutter-thicker-and-stronger-c"},
    {"title":"Rain Gutter Leaf Guard","designer":"Gilles Fluhe","license":"GNU General Public License v2.0","source":"Printables","url":"https://www.printables.com/model/113345-rain-gutter-leaf-guard"}
  ],
  "bike-accessory-mount-clip": [
    {"title":"Bike light mount","designer":"4ib3r","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/138984-bike-light-mount"},
    {"title":"Hammerhead Karoo 2 - Bike Light Mount (Rockbros RHL 400)","designer":"Tim","license":"CC0","source":"Printables","url":"https://www.printables.com/model/368905-hammerhead-karoo-2-bike-light-mount-rockbros-rhl-4"}
  ],
  "patio-umbrella-ring-cap": [
    {"title":"Patio Table Umbrella Ring and Cap","designer":"SammyP","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/177295-patio-table-umbrella-ring-and-cap"},
    {"title":"Outdoor Table Umbrella Hole Plug with Hook","designer":"Lasergun","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/82300-outdoor-table-umbrella-hole-plug-with-hook"}
  ],
  "phone-desk-stand": [
    {"title":"Phone Holder Phone Stand smartphone holder smartphone stand easy print without support tested","designer":"REDZC","license":"CC0","source":"Printables","url":"https://www.printables.com/model/560322-phone-holder-phone-stand-smartphone-holder-smartph"},
    {"title":"Cat Phone Stand – Cute Desk Holder for Smartphone","designer":"Duo3DPrint","license":"CC0","source":"Printables","url":"https://www.printables.com/model/1777202-cat-phone-stand-cute-desk-holder-for-smartphone"}
  ],
  "tablet-desk-stand": [
    {"title":"Tablet stand","designer":"vilerage","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/376433-tablet-stand"},
    {"title":"Keyboard / Tablet Stand - Adjustable Tilt","designer":"Peter Martin","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/920094-keyboard-tablet-stand-adjustable-tilt"}
  ],
  "laptop-riser-stand": [
    {"title":"Adjustable Dual Vertical Laptop Stand","designer":"lukki15","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/179068-adjustable-dual-vertical-laptop-stand"},
    {"title":"Parametric Vertical Laptop Stand","designer":"nrp","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/517170-parametric-vertical-laptop-stand"}
  ],
  "monitor-webcam-clip": [
    {"title":"Bongo Cat Monitor Mount, Cute Webcam Kitty Buddy","designer":"bhamham","license":"CC0","source":"Printables","url":"https://www.printables.com/model/193879-bongo-cat-monitor-mount-cute-webcam-kitty-buddy"},
    {"title":"Webcam Monitor Mount","designer":"mathiaspl20","license":"GNU General Public License v3.0","source":"Printables","url":"https://www.printables.com/model/52659-webcam-monitor-mount"}
  ],
  "board-game-piece-holder": [
    {"title":"Board game card holder for 2 decks","designer":"Rato","license":"GNU General Public License v2.0","source":"Printables","url":"https://www.printables.com/model/227552-board-game-card-holder-for-2-decks"},
    {"title":"Board game card holder for 3 decks","designer":"Rato","license":"CC BY-SA","source":"Printables","url":"https://www.printables.com/model/200624-board-game-card-holder-for-3-decks"}
  ],
  "chess-checkers-piece": [
    {"title":"Chess Set","designer":"Jacob G","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/32741-chess-set"},
    {"title":"Elegoo Resin printer testing STL, chess piece, rook","designer":"auroratechchannel","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/201296-elegoo-resin-printer-testing-stl-chess-piece-rook"}
  ],
  "toy-track-connector-clip": [
    {"title":"Bridge pillar for Ikea/Brio train track","designer":"phi.gl","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/21272-bridge-pillar-for-ikeabrio-train-track"},
    {"title":"Train Station for Ikea/Brio train track","designer":"phi.gl","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/35051-train-station-for-ikeabrio-train-track"}
  ],
  "picture-frame-stand-clip": [
    {"title":"Picture Frame Stand","designer":"Bernie","license":"CC0","source":"Printables","url":"https://www.printables.com/model/290540-picture-frame-stand"},
    {"title":"Folding Picture Frame Stand","designer":"David@3DOMEngineering","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/38725-folding-picture-frame-stand"}
  ],
  "luggage-handle-foot-part": [
    {"title":"Robust Zipper pull replacement (Ratchet)","designer":"Dominsch","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/1467327-robust-zipper-pull-replacement-ratchet"},
    {"title":"Zipper pull","designer":"marqss","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/156296-zipper-pull"}
  ],
  "backpack-strap-buckle": [
    {"title":"Backpack buckle","designer":"Alfonz","license":"CC0","source":"Printables","url":"https://www.printables.com/model/579909-backpack-buckle"},
    {"title":"Exped Backpack Buckle","designer":"andrew","license":"CC BY","source":"Printables","url":"https://www.printables.com/model/580407-exped-backpack-buckle"}
  ]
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
for (const part of PARTS) {
  if (part.official && part.official_url && part.official_url.includes("printables.com/model/") && !part.models.some((m) => m.url === part.official_url)) {
    part.models = withLicenseFlags([{ title: part.official_label, designer: part.brand, license: part.brand === "Philips" ? "CC BY-NC-ND" : part.license_note, source: part.brand, url: part.official_url }, ...part.models]);
  }
}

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
    ...(part.official ? { official: true, official_label: part.official_label, official_url: part.official_url, license_note: part.license_note } : {}),
    request_url: "https://emitrun.com/#intake-buyer",
    ...(part.licence === "home-print-only" ? {
      ...printYourself(part),
      what_to_send: printYourself(part).message,
      request_url: part.official_url
    } : {})
  };
}

const licenceNorm = (v) => String(v).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Generic notice for any brand whose files are licensed for home printing only.
export function printYourself(part) {
  if (!part || part.licence !== "home-print-only") return null;
  return {
    licence: part.licence,
    print_yourself: true,
    message: (part.brand || "The designer") + " allows these files for home printing only, so EmitRun makers can't sell them.",
    print_yourself_url: part.official_url
  };
}

// Finds a home-print-only part from slugs, names, official links or descriptive text.
export function findHomePrintOnly(...values) {
  const text = values.filter((v) => typeof v === "string" && v).join(" ");
  if (!text) return null;
  const n = " " + licenceNorm(text) + " ";
  const tokens = n.trim().split(" ");
  const has = (v) => {
    const k = licenceNorm(v || "");
    return !!k && (n.includes(" " + k + " ") || n.includes(" " + k + "s "));
  };
  const hasWord = (w) => tokens.includes(w) || tokens.includes(w + "s");
  for (const p of PARTS) {
    if (p.licence !== "home-print-only") continue;
    const ids = [p.slug, p.name, p.title, p.official_url, ...(p.models || []).map((m) => m.url)];
    if (ids.some((id) => id && has(id))) return p;
  }
  for (const p of PARTS) {
    if (p.licence !== "home-print-only") continue;
    if ((!p.brand || has(p.brand)) && (p.licence_aliases || []).some((alias) =>
      has(alias) || licenceNorm(alias).split(" ").every(hasWord))) return p;
  }
  for (const p of PARTS) {
    if (p.licence === "home-print-only" && [p.official_url, p.licence_collection].some((id) => id && has(id))) return p;
  }
  return null;
}

export function homePrintOnlyPayload(payload) {
  const p = payload || {};
  return findHomePrintOnly(p.chosen_part, p.part, p.slug, p.part_slug, p.project, p.part_description,
    p.description, p.file_details, p.part_number, p.model_number, p.photo_description, p.measurements_mm,
    p.model_url, p.notes, p.note, p.file && p.file.name, p.photo && p.photo.name);
}

export function homePrintOnlyResponse(part) {
  const info = printYourself(part);
  return {
    ok: false,
    code: "home_print_only",
    ...info,
    error: info.message + " Print it yourself: " + info.print_yourself_url
  };
}

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "can", "get", "made", "make", "where", "how", "who", "you", "your", "near", "nearby", "local",
  "small", "plastic", "part", "parts", "broken", "broke", "break", "missing", "replacement", "replace", "repair", "fix", "printed",
  "print", "printing", "need", "want", "find", "buy", "new", "one", "that", "this", "from", "have", "has", "was", "are", "not", "any"
]);

function scoreCatalog(query) {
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

// Returns catalog matches for a free-text query. A query with no specific part word
// (for example "where can I get a small plastic part made") returns the whole catalog.
export function searchParts(query) {
  const original = String(query || "");
  const primary = scoreCatalog(original);
  const expanded = expandSearchQuery(original);
  if (!expanded || expanded === original.trim()) return primary;
  const extra = scoreCatalog(expanded);
  const primaryHits = primary.some((row) => row.score > 0);
  const extraHits = extra.some((row) => row.score > 0);
  if (!primaryHits && extraHits) return extra;
  if (!extraHits) return primary;
  const bySlug = new Map();
  for (const row of primary) bySlug.set(row.part.slug, { part: row.part, score: row.score });
  for (const row of extra) {
    const prev = bySlug.get(row.part.slug);
    if (!prev || row.score > prev.score) bySlug.set(row.part.slug, { part: row.part, score: Math.max(row.score, prev ? prev.score : 0) });
  }
  const scored = [...bySlug.values()].filter((row) => row.score > 0);
  const q = expanded.toLowerCase();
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

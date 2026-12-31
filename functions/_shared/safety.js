// Small keyword-based safety check shared by all EmitRun request channels.
// Each field is checked separately so neighbouring fields cannot combine into a false match.
const RULES = [
  ["electrical", /\b(?:mains(?: electricity| plug| socket| power| cable| cord| voltage)?|power (?:plug|cord|cable|socket|outlet|adapter|adaptor|connector|switch|strip|supply)s?|electrical (?:plug|socket|outlet|switch|cord|cable|connector|part|wiring|adapter|adaptor)s?|electric (?:plug|socket|outlet|switch|cord|cable|connector)s?|wall (?:socket|outlet|plug)s?|three pin plugs?|two pin plugs?|schuko|eu plugs?|uk plugs?|us plugs?|ac (?:plug|adapter|adaptor|cord|cable|outlet|power)s?|(?:110|120|220|230|240) ?v(?:olts?)?|outlets?|plug sockets?|socket outlets?|extension (?:cord|lead|cable)s?|(?:light|electrical|electric|wall|mains|power|toggle|rocker) switch(?:es)?|fuse(?:s| ?holders?| ?box(?:es)?| ?covers?)?|circuit breakers?|terminal blocks?|junction box(?:es)?)\b/, "This part may carry mains electricity."],
  ["gas", /\b(?:gas(?: (?:valve|regulator|burner|stove|hob|cooker|grill|line|pipe|hose|fitting|connector|cylinder|bottle|nozzle|jet|cartridge|leak|part|canister)s?)?|lpg|propane|butane|burners?(?: caps?)?|flame (?:spreader|cap|guard|holder|diffuser)s?)\b/, "This part may handle gas or flame."],
  ["heat", /\b(?:candle ?holders?|candlesticks?|incense (?:holder|burner)s?|fire ?pits?|fireplaces?|chimneys?|heating elements?|elements? heating|heating coils?|coils? heating|(?:oven|stove|cooker|hob|grill|heater|toaster) (?:heating )?(?:elements?|coils?)|(?:elements?|coils?),? (?:oven|stove)|heat(?:ing)? shields?|heat resistant (?:holder|handle|cover|part)s?|heating coils?|coil heaters?|(?:oven|stove|cooker) elements?|hot plates?|ash ?trays?|kerosene|oil lamps?|blow ?torch(?:es)?|lighters?|crucibles?|wood ?stoves?|exhaust (?:pipe|manifold)s?|oven (?:rack|tray|handle|door|inner|lamp)s?|toaster parts?)\b/, "This part may hold heat or flame."],
  ["vehicle", /\b(?:brakes?|brake (?:pad|lever|caliper|disc|handle|light|pedal|line|hose|cable|shoe)s?|braking|steering(?: wheel| column| rack| knuckle| linkage)?|seat ?belts?|safety belts?|air ?bags?|abs sensors?)\b/, "This is a vehicle or cycling safety part."],
  ["child", /\b(?:(?:car|booster|child|baby|infant|toddler) seats?|seat (?:buckle|harness)s?|cots?|cribs?|cradles?|bassinets?|baby (?:gates?|bottle|bottles|monitors?|walkers?)|(?:stair|safety|child|toddler) gates?|child (?:safety|lock|locks|proof|harness)s?|baby harness(?:es)?|pacifiers?|dummies|dummy teat|soothers?|teeth(?:er|ers|ing rings?|ing toys?)|night ?guards?)\b/, "This item is used to keep children safe."],
  ["medical", /\b(?:medical|medicines?|medications?|inhalers?|syringes?|cpap|hearing aids?|prosthe(?:sis|ses|tic|tics)|orthotics?|insulin|catheters?|surgical|implant(?:s)?|blood pressure|wheelchairs?|nebuli[sz]ers?|oxygen masks?|dental (?:implant|brace|retainer)s?|crutches)\b/, "This appears to be a medical device or part."],
  ["climbing", /\b(?:(?:rock |mountain )?climbing (?:gear|equipment|holds?|harness(?:es)?|carabiners?|ropes?|anchors?|hooks?|devices?)|carabin[ea]rs?|safety harness(?:es)?|lifting (?:gear|hooks?|slings?|straps?|rings?|eyes?|shackles?|clamps?)|hoists?|winches|shackles?|load bearing (?:hooks?|brackets?|gear)|weight bearing (?:hooks?|gear)|rappelling|belay(?:ing)?|parachutes?|safety helmets?)\b/, "This gear may need to support a person's or a heavy load's weight."],
  ["pressure", /\b(?:pressure (?:vessels?|tanks?|cookers?|valves?|regulators?|cylinders?|gauges?)|air (?:compressor|tank|cylinder)s?|compressed (?:air|gas)|co2 (?:cartridges?|tanks?|cylinders?)|scuba|hydraulic(?:s)?|steam (?:valves?|pressure)|boilers?)\b/, "This part may hold pressure."],
  ["weapon", /\b(?:firearms?|guns?|pistols?|rifles?|shotguns?|revolvers?|weapons?|ammunition|ammo|suppressors?|silencers?|bump stocks?|ghost guns?|explosives?|grenades?|switch ?blades?|crossbows?|trigger guards?|gun magazines?|lower receivers?)\b/, "We don't make weapons or their parts."],
  ["food", /\b(?:(?:hot|boiling|heated) (?:food|drinks?|liquids?|water|oil|coffee|tea|soup)|(?:soup|cooking|coffee|tea|meal) (?:spoons?|ladles?|cups?|mugs?|containers?)|cooking (?:utensils?|spoons?|tools?)|spatulas?|ladles?|food (?:safe|grade|contact)|oven ?proof|microwave (?:safe|containers?|dishes|plates?|bowls?)|(?:air ?fryer|airfryer) baskets?|frying pans?|baking (?:moulds?|molds?|trays?|dishes)|kettles?|coffee (?:cups?|mugs?|portafilters?))\b/, "This part may touch hot food or drinks."]
];

// Harmless phrases that contain an otherwise restricted word.
const EXCEPTIONS = /\b(?:nintendo switch|switch cases?|glue guns?|(?:sink|drain|bath|bathtub|basin|ear|dust|furniture|rubber) plugs?|headphone sockets?|light switch(?:es)? (?:cover ?plates?|covers?|face ?plates?|plates?|knobs?))\b/g;

export const SAFETY_TITLE = "We can't make this one safely";
export const SAFETY_SUGGESTION = "Please contact the manufacturer or a qualified repairer.";

function refusal(category, reason) {
  return { category, title: SAFETY_TITLE, reason, suggestion: SAFETY_SUGGESTION, message: SAFETY_TITLE + ". " + reason + " " + SAFETY_SUGGESTION };
}

export function checkSafety(...values) {
  for (const value of values.flat(Infinity)) {
    if (typeof value !== "string" || !value) continue;
    let text = value.normalize("NFKC").toLowerCase();
    try { if (/%[0-9a-f]{2}/.test(text)) text = decodeURIComponent(text); } catch (e) {}
    text = text.replace(/[^a-z0-9]+/g, " ").trim().replace(EXCEPTIONS, " ");
    for (const [category, re, reason] of RULES) {
      if (re.test(text)) return refusal(category, reason);
    }
  }
  return null;
}

// The vision model sometimes writes the word "unsafe" into its keyword list for harmless parts
// (for example a keyboard keycap). That word alone never blocks a part: only the safety rules above,
// matched against the actual part words, can refuse it. The stray word is removed from the description.
export function stripUnsafeWord(keywords) {
  return String(keywords || "").replace(/(^|[,;]\s*)unsafe\b[\s,:.-]*/gi, "$1").replace(/^[,;\s]+/, "").trim();
}

export function checkPhotoSafety(keywords) {
  return checkSafety(stripUnsafeWord(keywords));
}

export function safetyResponse(hit) {
  return { ok: false, code: "unsafe_part", error: hit.message, unsafe: hit };
}

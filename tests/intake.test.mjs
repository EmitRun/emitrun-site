import { onRequest } from "../functions/api/intake.js";

function mockDb() {
  const rows = [];
  return {
    rows,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() {
              if (!/INSERT INTO submissions/i.test(sql)) throw new Error("unexpected sql");
              const id = args[0];
              if (rows.some((r) => r.id === id)) throw new Error("UNIQUE constraint failed: submissions.id");
              rows.push({
                id,
                role: args[1],
                payload_json: args[2],
                contact: args[3],
                region: args[4],
                created_at: args[5],
              });
              return { success: true };
            },
          };
        },
      };
    },
  };
}

async function post(body, env) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const request = new Request("https://emitrun.com/api/intake", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(text)) },
    body: text,
  });
  const res = await onRequest({ request, env });
  return { status: res.status, json: await res.json() };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const env = { DB: mockDb() };

const legacyMaker = await post({
  role: "maker",
  contact: "maker@example.com",
  pilot_terms_accepted: true,
  data: {
    categories: ["Home 3D Printer (FDM/SLA/SLS)"],
    models: "Bambu X1C",
    region: "Austin, US",
  },
}, env);
assert(legacyMaker.status === 201 && legacyMaker.json.ok, "legacy maker payload should insert");

const waveMaker = await post({
  role: "maker",
  contact: "farm@example.com",
  pilot_terms_accepted: true,
  data: {
    categories: ["Home 3D Printer (FDM/SLA/SLS)"],
    models: "Prusa MK4S",
    region: "Austin 78701",
    local_pickup: "yes",
    turnaround: "24h",
    webhook_api_opt_in: true,
  },
}, env);
assert(waveMaker.status === 201 && waveMaker.json.ok, "wave 1 maker payload should insert");

const legacyBuyer = await post({
  role: "buyer",
  contact: "buyer@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Jig",
    quantity: 1,
    process: "3D Print",
    region: "Berlin, DE",
  },
}, env);
assert(legacyBuyer.status === 201 && legacyBuyer.json.ok, "legacy buyer payload should insert");

const waveBuyer = await post({
  role: "buyer",
  contact: "buyer2@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Bracket",
    quantity: 2,
    process: "3D Print",
    region: "Austin 78701",
    fulfillment: "Local pickup",
    photo: { name: "part.jpg", type: "image/jpeg", size_bytes: 12000, width: 800, height: 600 },
  },
}, env);
assert(waveBuyer.status === 201 && waveBuyer.json.ok, "wave 1 buyer payload should insert");

const photoOnly = await post({
  role: "buyer",
  contact: "shop@example.com",
  pilot_terms_accepted: true,
  data: {
    region: "Austin 78701",
    needed_within: "4h",
    fulfillment: "Local pickup",
    buyer_type: "business",
    supplier_quote_amount: 42.5,
    supplier_quote_currency: "USD",
    supplier_wait: "1-2_weeks",
    max_pay_amount: 60,
    max_pay_currency: "USD",
    photo: { name: "knob.jpg", type: "image/jpeg", size_bytes: 8000, width: 640, height: 480 },
  },
}, env);
assert(photoOnly.status === 201 && photoOnly.json.ok, "photo-only buyer request should insert");
const photoPayload = JSON.parse(env.DB.rows.find((r) => r.id === photoOnly.json.id).payload_json);
assert(photoPayload.needed_within === "4h", "needed_within stored");
assert(photoPayload.buyer_type === "business", "buyer_type stored");
assert(photoPayload.supplier_quote_amount === 42.5, "supplier quote stored");
assert(photoPayload.photo && photoPayload.photo.stored === "metadata_only", "photo metadata stored");

const partNumber = await post({
  role: "buyer",
  contact: "tech@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "ACME-2147",
    region: "Berlin 10115",
    needed_within: "24h",
    fulfillment: "Local shipping",
  },
}, env);
assert(partNumber.status === 201 && partNumber.json.ok, "part number request should insert");

const missingPart = await post({
  role: "buyer",
  contact: "buyer3@example.com",
  pilot_terms_accepted: true,
  data: {
    region: "Austin 78701",
    needed_within: "48h",
    fulfillment: "Local pickup",
  },
}, env);
assert(missingPart.status === 400, "missing part input rejected");

const badNeeded = await post({
  role: "buyer",
  contact: "buyer4@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Clip",
    region: "Austin 78701",
    needed_within: "tomorrow",
    fulfillment: "Local pickup",
  },
}, env);
assert(badNeeded.status === 400, "invalid needed_within rejected");

const badCurrency = await post({
  role: "buyer",
  contact: "buyer5@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Gear",
    region: "Austin 78701",
    needed_within: "no_rush",
    fulfillment: "Local pickup",
    supplier_quote_amount: 10,
    supplier_quote_currency: "JPY",
  },
}, env);
assert(badCurrency.status === 400, "invalid currency rejected");

const badType = await post({
  role: "buyer",
  contact: "buyer6@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Housing",
    region: "Austin 78701",
    needed_within: "24h",
    fulfillment: "Local pickup",
    buyer_type: "AI agent",
  },
}, env);
assert(badType.status === 400, "AI agent buyer type rejected");

const missingLicense = await post({
  role: "buyer",
  contact: "buyer-license@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Downloaded clip",
    region: "Austin 78701",
    needed_within: "24h",
    fulfillment: "Local pickup",
    file_details: "https://www.printables.com/model/123-clip",
  },
}, env);
assert(missingLicense.status === 400, "downloaded design without licence rejected");

const ncLicense = await post({
  role: "buyer",
  contact: "buyer-nc@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Downloaded clip",
    region: "Austin 78701",
    needed_within: "24h",
    fulfillment: "Local pickup",
    file_details: "https://www.printables.com/model/123-clip",
    design_license: "cc-by-nc",
  },
}, env);
assert(ncLicense.status === 201 && ncLicense.json.ok, "CC BY-NC accepted and stored");
const ncPayload = JSON.parse(env.DB.rows.find((r) => r.id === ncLicense.json.id).payload_json);
assert(ncPayload.needs_designer_permission === true, "NC without permission marked needs_designer_permission");

const unsureLicense = await post({
  role: "buyer",
  contact: "buyer-unsure@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Downloaded clip",
    region: "Austin 78701",
    needed_within: "24h",
    fulfillment: "Local pickup",
    file_details: "clip.stl",
    design_license: "unsure",
  },
}, env);
assert(unsureLicense.status === 201 && unsureLicense.json.ok, "unsure licence accepted and stored");
const unsurePayload = JSON.parse(env.DB.rows.find((r) => r.id === unsureLicense.json.id).payload_json);
assert(unsurePayload.needs_designer_permission === true, "unsure marked needs_designer_permission");

const claimedNc = await post({
  role: "buyer",
  contact: "buyer-claimed@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Downloaded clip",
    region: "Austin 78701",
    needed_within: "24h",
    fulfillment: "Local pickup",
    file_details: "https://www.printables.com/model/123-clip",
    design_license: "cc-by-nc",
    permission_claimed: true,
    permission_note: "Designer emailed written OK on 1 Jan",
  },
}, env);
assert(claimedNc.status === 201 && claimedNc.json.ok, "NC with permission_claimed accepted");
const claimedPayload = JSON.parse(env.DB.rows.find((r) => r.id === claimedNc.json.id).payload_json);
assert(claimedPayload.permission_claimed === true && !claimedPayload.needs_designer_permission, "permission_claimed routes normally");

const okLicense = await post({
  role: "buyer",
  contact: "buyer-ok@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Downloaded clip",
    region: "Austin 78701",
    needed_within: "24h",
    fulfillment: "Local pickup",
    file_details: "https://www.printables.com/model/123-clip",
    design_license: "cc-by",
  },
}, env);
assert(okLicense.status === 201 && okLicense.json.ok, "CC BY downloaded design accepted");

const photoBytes = await post({
  role: "buyer",
  contact: "buyer7@example.com",
  pilot_terms_accepted: true,
  data: {
    project: "Bracket",
    quantity: 1,
    process: "3D Print",
    region: "Austin 78701",
    photo: "data:image/jpeg;base64,aaaa",
  },
}, env);
assert(photoBytes.status === 400, "photo bytes rejected");

const oversized = await post("x".repeat(9000), env);
assert(oversized.status === 400, "oversized body rejected");

console.log("intake tests passed", env.DB.rows.length);

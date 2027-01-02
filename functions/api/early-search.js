// Starts searching nearby online makers as soon as a buyer taps "Make this part" or "None of these".
// Stores no buyer contact. Auto-cancels after 10 minutes if the buyer never submits. Refuses unsafe parts.
import { checkSafety, safetyResponse } from "../_shared/safety.js";
import { parseArea, captureLocation, routingArea, dispatchJobs, signDraftToken } from "../_shared/jobs.js";
import { statusToken } from "../_shared/status-link.js";
import { knownPart } from "../_shared/learned.js";
import { homePrintOnlyPayload, homePrintOnlyResponse } from "../_shared/parts-catalog.js";

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
});

function refId() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return "ER-BUY-" + s;
}

const clean = (v, max) => typeof v === "string" ? v.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, max) : "";

export async function onRequestPost(context) {
  const env = context.env || {};
  if (!env.DB || !env.JOB_LINK_SECRET) return json({ ok: false, error: "Not available." }, 503);
  let body;
  try { body = await context.request.json(); } catch (e) { return json({ ok: false, error: "Invalid JSON." }, 400); }
  const project = clean(body && body.project, 160);
  const region = clean(body && body.region, 120);
  const fileDetails = clean(body && body.file_details, 1000);
  const modelUrl = clean(body && body.model_url, 300);
  const chosenPart = typeof (body && body.chosen_part) === "string" && knownPart(body.chosen_part) ? body.chosen_part : null;

  if (!project) return json({ ok: false, error: "Part is required." }, 400);
  const restricted = body && typeof body === "object" ? homePrintOnlyPayload(body) : null;
  if (restricted) return json(homePrintOnlyResponse(restricted), 422);
  const unsafe = checkSafety(project, fileDetails, modelUrl);
  if (unsafe) return json(safetyResponse(unsafe), 422);
  const location = captureLocation({}, context.request, (body && body.country) || undefined);
  const routed = routingArea(region, location);
  if (!parseArea(routed).prefix && !/^([A-Z]{2})$/.test(routed)) return json({ ok: false, error: "Postal code is required to start searching." }, 400);

  const id = refId();
  const createdAt = new Date().toISOString();
  const payload = {
    draft: true,
    project,
    quantity: 1,
    process: "3D Print",
    needed_within: "asap",
    region,
    ...location,
    file_details: fileDetails,
    ...(chosenPart ? { chosen_part: chosenPart } : {}),
    ...(modelUrl ? { model_url: modelUrl } : {}),
    ...(typeof body.draft_kind === "string" && /^(tube|adapter|sleeve|knob|clip|block)$/.test(body.draft_kind) ? { draft_kind: body.draft_kind, made_for_you: true } : {}),
    ...(typeof body.ai_design_id === "string" && /^AI[A-Z0-9]{10}$/.test(body.ai_design_id) ? { ai_design: { id: body.ai_design_id, status: "ready" } } : {}),
    ...(body.await_photo === true ? { await_photo: true } : {})
  };
  await env.DB.prepare(
    "INSERT INTO submissions (id, role, payload_json, contact, region, created_at) VALUES (?1, 'buyer', ?2, '', ?3, ?4)"
  ).bind(id, JSON.stringify(payload), region, createdAt).run();

  const task = dispatchJobs(env, { id, payload, area: region, contact: "", photo: null, draft: true }).catch(() => {});
  if (typeof context.waitUntil === "function") context.waitUntil(task);
  else await task;

  const [draftToken, stTok] = await Promise.all([
    signDraftToken(env.JOB_LINK_SECRET, id),
    statusToken(env, id)
  ]);
  return json({
    ok: true,
    draft_id: id,
    draft_token: draftToken,
    status_url: stTok ? "/status?r=" + encodeURIComponent(id) + "&t=" + stTok : null
  }, 201);
}

// Labelled preview screens for the maker and buyer job flow. Preview hosts only.
import { isPreviewHost } from "../_shared/printer-fleet.js";
import { jobEmail, page, escapeHtml } from "../_shared/jobs.js";
import { jobFacts, jobFile } from "../_shared/job-file.js";
import { readJobFile } from "../_shared/job-file-store.js";
import { loadDesign, loadDesignStl, runProvider, saveDesign } from "../_shared/ai-design.js";
import { encodeGlb } from "../_shared/mesh-preview.js";

const e = escapeHtml;
const PHOTO_PAYLOAD = { project: "orange, plastic, figurine, toy", quantity: 1, file: { format: "JPEG", stored: "r2" }, draft: true, await_photo: true };
const KNOB_PAYLOAD = { project: "Broken Dryer or Oven Knob", chosen_part: "appliance-knob", model_url: "https://www.printables.com/model/907886-universal-knob", quantity: 1 };

function makerSteps(now) {
  const labels = ["Accept", "Print", "Photo", "Handoff", "Done"];
  return '<ol class="job-steps">' + labels.map((label, i) => '<li class="' + (i < now ? "is-done" : i === now ? "is-now" : "") + '">' + label + "</li>").join("") + "</ol>";
}

function buyerSteps(now) {
  const labels = ["Received", "Maker found", "Printing", "On the way"];
  return '<ol class="buyer-steps">' + labels.map((label, i) => '<li class="' + (i < now ? "is-done" : i === now ? "is-now" : "") + '">' + label + "</li>").join("") + "</ol>";
}

function photoTag() {
  return '<img class="job-photo" src="/jobs/preview?photo=1" alt="Buyer photo" />';
}

function card(title, body, step, buyer) {
  return '<link rel="stylesheet" href="/job-flow.css?v=3" /><div class="job-card">' + (buyer ? buyerSteps(step) : makerSteps(step)) + body + "</div>";
}

function offerBody() {
  const facts = jobFacts(PHOTO_PAYLOAD);
  return photoTag() +
    '<p class="job-earn"><strong>' + e(facts.pay) + "</strong></p>" +
    '<p class="job-meta">Area 90 · ' + e(facts.meta) + "</p>" +
    "<p>" + e(facts.name) + "</p>" +
    '<p><a class="btn-primary job-primary" href="#">Accept</a></p>' +
    '<p class="job-note">First maker to accept gets the job. Early access pilot. Nothing is charged.</p>';
}

const SCREENS = {
  accept: () => card("Accept this job", offerBody(), 0, false),
  job: () => card("Your job", photoTag() + '<div class="job-file-preview" hidden><div class="job-photo job-photo-fallback">Print file coming</div></div><p class="job-toggle"><button type="button" class="btn-ghost" data-show="photo">Buyer photo</button> <button type="button" class="btn-ghost" data-show="file">Print file</button></p><p>Printer: Bambu Lab P1S. Filament: orange PLA.</p><p>Print file coming: we\'re preparing it. We\'ll email you when it is ready.</p><p><button class="btn-ghost job-primary">Let AI design it</button></p><script src="/job-preview.js?v=1" defer></script>', 1, false),
  printing: () => {
    const facts = jobFacts(PHOTO_PAYLOAD);
    return card("Printing", "<p>About " + facts.minutes + " min. Your buyer can see progress.</p><p><button class=\"btn-primary job-primary\">Print finished</button></p>", 1, false);
  },
  proof: () => card("Photo of the finished part", "<p>Snap one photo of the finished part.</p><p><button class=\"btn-primary job-primary\">Send photo</button></p>", 2, false),
  handoff: () => card("Handoff", "<p>Buyer area 90. Arrange pickup or delivery.</p><p><button class=\"btn-primary job-primary\">Mark handed off</button></p>", 3, false),
  earnings: () => {
    const facts = jobFacts(PHOTO_PAYLOAD);
    return card("Job done", '<p class="job-earn"><strong>' + e(facts.pay) + "</strong></p><p>Estimate, not a quote. Early access pilot. Nothing is charged yet.</p>", 4, false);
  },
  "buyer-received": () => card("Request received", "<p>We are asking nearby makers. You do not need to do anything else.</p>", 0, true),
  "buyer-found": () => {
    const facts = jobFacts(PHOTO_PAYLOAD);
    return card("Maker found", photoTag() + "<p>A nearby maker took your part. They will email you about pickup or delivery.</p><p>Expected ready: about " + facts.minutes + " min of printing after the maker starts.</p>", 1, true);
  },
  "buyer-printing": () => card("Printing", "<p>Your part is printing.</p>", 2, true),
  "buyer-shipped": () => card("On the way", "<p>Your part is ready for pickup or delivery.</p>", 3, true)
};

async function previewPhoto(env) {
  const key = "intake/ER-BUY-GLX5B7Z3/5c4ecc39df921cacf4ecd4c934741b6098f9b182673c71f7299bc96d943ce995.jpg";
  const obj = await readJobFile(env, key, "preview-photo");
  if (!obj) return new Response("Photo not stored.", { status: 404 });
  return new Response(obj.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store" } });
}

export async function onRequestGet(context) {
  if (!isPreviewHost(context.request)) return page("Not found", "<p>This preview is only on the test site.</p>", 404);
  const url = new URL(context.request.url);
  if (url.searchParams.get("photo") === "1") return previewPhoto(context.env || {});
  if (url.searchParams.get("mesh") === "knob" || url.searchParams.get("mesh") === "clip") {
    return previewAiMesh(context, url.searchParams.get("mesh"), url.searchParams.get("file") || "glb");
  }
  const screen = url.searchParams.get("screen") || "accept";
  if (screen === "email" || screen === "email-photo") {
    const payload = screen === "email" ? KNOB_PAYLOAD : PHOTO_PAYLOAD;
    const msg = jobEmail({
      id: screen === "email" ? "ER-BUY-LTEMTU6S" : "ER-BUY-GLX5B7Z3",
      payload,
      area: screen === "email" ? "3011 NL" : "90706 US",
      claimUrl: url.origin + "/jobs/claim?t=preview",
      stopUrl: url.origin + "/jobs/stop?t=preview",
      makerUrl: url.origin + "/maker?t=preview",
      photo: null
    });
    const html = screen === "email-photo"
      ? msg.html.replace(/src="[^"]*\/jobs\/photo[^"]*"/, 'src="' + url.origin + '/jobs/preview?photo=1"')
      : msg.html;
    return new Response("<!doctype html><html><head><meta charset=\"utf-8\" /><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" /><title>" + e(msg.subject) + "</title></head><body style=\"margin:16px;background:#fff\">" + html + "</body></html>", {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
    });
  }
  if (screen === "carousel") {
    return Response.redirect(url.origin + "/#photoMatch", 302);
  }
  if (screen === "ai-knob" || screen === "ai-clip" || screen === "ai-job" || screen === "ai-carousel") {
    return previewAiDesign(context, screen);
  }
  const render = SCREENS[screen] || SCREENS.accept;
  const titles = { accept: "Accept this job", job: "Your job", printing: "Printing", proof: "Photo proof", handoff: "Handoff", earnings: "Job done", "buyer-received": "Request received", "buyer-found": "Maker found", "buyer-printing": "Printing", "buyer-shipped": "On the way" };
  return page(titles[screen] || "Accept this job", render());
}

function previewPhotoBytes() {
  // 1x1 JPEG is too small for the API; this is a tiny original JPEG larger than 32 bytes.
  const b64 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";
  const bin = atob(b64);
  const out = new Uint8Array(Math.max(bin.length, 64));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function previewAiDesign(context, screen) {
  const env = context.env || {};
  const kind = screen === "ai-clip" ? "cable clip" : "dryer knob";
  const id = screen === "ai-clip" ? "AIPREVIEWCLP" : "AIPREVIEWKNB";
  let made;
  try {
    made = await runProvider(env, context.request, previewPhotoBytes(), { label: kind });
  } catch (e) {
    return page("AI design preview", "<p>Print file coming</p>", 200);
  }
  if (!made || made.pending || !made.tris) return page("AI design preview", "<p>Print file coming</p>", 200);
  const existing = await loadDesign(env, id);
  const existingStl = existing && existing.status === "ready" ? await loadDesignStl(env, id) : null;
  if (!existingStl) {
    // Preview may store only through the same R2 caps. If the cap is hit, the screen still renders in memory.
    await saveDesign(env, context.request, id, { id, status: "ready", progress: 100, provider: made.provider, dfm: made.dfm }, made.stl, made.threemf);
  }
  const meshKind = screen === "ai-clip" ? "clip" : "knob";
  const mesh = "/jobs/preview?mesh=" + meshKind + "&file=glb";
  const print = "/jobs/preview?mesh=" + meshKind + "&file=3mf";
  const viewer = '<div class="job-file-preview"><canvas id="aiPreview" width="400" height="280" style="width:100%;height:auto;display:block" aria-label="AI design (draft)"></canvas></div>' +
    '<p>AI design (draft)</p>' +
    '<p><a class="btn-primary" href="' + print + '">Download print file (.3mf)</a></p>' +
    '<script src="/viewer3d.js?v=ai-fit" defer></script>' +
    '<script src="/mesh-orient.js" defer></script>' +
    "<script>window.addEventListener('load',function(){var n=0;function go(){fetch('" + mesh + "').then(function(r){if(!r.ok)throw new Error('mesh');return r.arrayBuffer();}).then(function(buf){var c=document.getElementById('aiPreview');if(!c||!window.EmitRunViewer3D)return;var v=window.EmitRunViewer3D.create(c,{cardPreview:true,fitMesh:true,color:[0.96,0.53,0.20]});var bytes=new Uint8Array(buf),dv=new DataView(buf),jsonLen=dv.getUint32(12,true),json=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jsonLen))),acc=json.accessors[0],view=json.bufferViews[acc.bufferView],start=20+jsonLen+8+(view.byteOffset||0),floats=new Float32Array(buf,start,acc.count*3),tris=[],min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];for(var i=0;i<acc.count;i+=3){var t=[];for(var k=0;k<3;k++){var p=[floats[(i+k)*3],floats[(i+k)*3+1],floats[(i+k)*3+2]];t.push(p);for(var a=0;a<3;a++){if(p[a]<min[a])min[a]=p[a];if(p[a]>max[a])max[a]=p[a];}}tris.push(t);}v.setMesh({rawTris:tris,min:min,max:max,dims:[max[0]-min[0],max[1]-min[1],max[2]-min[2]]});v.redraw();}).catch(function(){if(n++<6)setTimeout(go,400);});}go();});</script>";
  if (screen === "ai-job") {
    const payload = { project: kind, quantity: 1, ai_design: { id, status: "ready", provider: made.provider } };
    const file = jobFile(payload, { origin: new URL(context.request.url).origin, claimToken: "preview" });
    return page("Your job", card("Your job", viewer + "<p>Printer: Bambu Lab P1S. Filament: PLA.</p><p>" + escapeHtml(file.summary) + "</p>", 1, false));
  }
  const title = screen === "ai-clip" ? "AI design (draft) · cable clip" : "AI design (draft) · knob";
  return page(title, '<link rel="stylesheet" href="/job-flow.css?v=3" /><div class="job-card"><p class="pm-card-model">AI design (draft)</p>' + viewer + "</div>");
}

async function previewAiMesh(context, meshKind, file) {
  const made = await runProvider(context.env || {}, context.request, previewPhotoBytes(), { label: meshKind === "clip" ? "cable clip" : "dryer knob" });
  if (!made || !made.tris) return new Response("Print file coming", { status: 404 });
  if (file === "3mf") {
    return new Response(made.threemf, { headers: { "Content-Type": "model/3mf", "Content-Disposition": "attachment; filename=\"emitrun-ai-draft.3mf\"", "Cache-Control": "private, no-store" } });
  }
  const glb = encodeGlb(made.tris);
  return new Response(glb.bytes, { headers: { "Content-Type": "model/gltf-binary", "Cache-Control": "private, no-store" } });
}

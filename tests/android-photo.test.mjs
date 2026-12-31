import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../android-photo.js", import.meta.url), "utf8");

function setup(userAgent) {
  class Element {
    constructor(tag) { this.tagName = tag; this.children = []; this.attrs = {}; this.events = {}; this.hidden = false; this.files = []; }
    setAttribute(k, v) { this.attrs[k] = v; }
    getAttribute(k) { return this.attrs[k] ?? null; }
    appendChild(c) { this.children.push(c); if (c.id) ids[c.id] = c; return c; }
    addEventListener(type, fn) { (this.events[type] ||= []).push(fn); }
    emit(type, extra = {}) {
      const e = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
      for (const fn of this.events[type] || []) fn(e);
      return e;
    }
    click() { this.clicks = (this.clicks || 0) + 1; return this.emit("click"); }
    dispatchEvent(e) { return this.emit(e.type); }
    focus() { document.activeElement = this; }
    querySelector() { return this.children.find(c => c.className?.includes("android-photo-option")); }
    querySelectorAll() { return this.children.filter(c => c.className?.includes("android-photo-option")); }
  }
  const ids = {};
  const document = new Element("document");
  document.body = new Element("body");
  document.createElement = tag => new Element(tag);
  document.getElementById = id => ids[id] || null;
  for (const id of ["heroSnap", "photoMatchInput", "makerSnapBtn", "makerSnapInput"]) {
    ids[id] = new Element(id.endsWith("Input") ? "input" : "label");
    ids[id].id = id;
  }
  const received = [];
  class DataTransfer {
    constructor() {
      this.files = [];
      this.items = { add: f => this.files.push(f) };
    }
  }
  ids.makerSnapInput.addEventListener("change", () => received.push(["printer", ids.makerSnapInput.files[0]]));
  const window = { EmitRunPhoto: { photo: f => received.push(["part", f]) } };
  vm.runInNewContext(source, { document, window, navigator: { userAgent }, DataTransfer, Event: class { constructor(type) { this.type = type; } }, setTimeout: fn => fn() });
  return { ids, document, received };
}

test("Android photo buttons offer camera and gallery and pass files to the same flows", () => {
  const t = setup("Mozilla/5.0 (Linux; Android 14; Pixel 8)");
  for (const [trigger, id, kind] of [["heroSnap", "photoMatchInput", "part"], ["makerSnapBtn", "makerSnapInput", "printer"]]) {
    const camera = t.ids[id + "AndroidCamera"];
    const gallery = t.ids[id + "AndroidGallery"];
    assert.equal(camera.getAttribute("capture"), "environment");
    assert.equal(gallery.getAttribute("capture"), null);
    assert.equal(t.ids[trigger].click().defaultPrevented, true);
    const overlay = t.document.body.children.filter(c => c.className === "android-photo-overlay" && !c.hidden);
    assert.equal(overlay.length, 1);
    for (const input of [camera, gallery]) {
      const file = { name: input.id };
      input.files = [file];
      input.emit("change");
      assert.equal(t.received.at(-1)[0], kind);
      assert.equal(t.received.at(-1)[1], file);
      assert.equal(overlay[0].hidden, true);
    }
    t.ids[trigger].click();
    t.document.emit("keydown", { key: "Escape" });
    assert.equal(overlay[0].hidden, true);
    t.ids[trigger].click();
    overlay[0].emit("click");
    assert.equal(overlay[0].hidden, true);
  }
});

test("iPhone and desktop photo buttons keep their original behaviour", () => {
  for (const ua of ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"]) {
    const t = setup(ua);
    assert.equal(t.document.body.children.length, 0);
    assert.equal(t.ids.heroSnap.click().defaultPrevented, false);
    assert.equal(t.ids.makerSnapBtn.click().defaultPrevented, false);
  }
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes('<label class="photo-match-btn hero-snap-btn" id="heroSnap" for="photoMatchInput">&#128247; Snap a photo</label>'));
  assert.ok(html.includes('<input type="file" id="photoMatchInput" accept="image/*" hidden />'));
  assert.ok(html.includes('<input type="file" id="makerSnapInput" accept="image/*" hidden />'));
});

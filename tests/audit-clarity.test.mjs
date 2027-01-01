import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("file privacy states are explicit on the homepage, buyer form, and privacy page", () => {
  const home = read("index.html");
  const privacy = read("privacy.html");
  for (const page of [home, privacy]) {
    assert.match(page, /Quote preview/);
    assert.match(page, /stays in your browser/);
    assert.match(page, /never uploaded/);
    assert.match(page, /Sending a request/);
    assert.match(page, /only if you choose to attach/);
    assert.match(page, /deleted after 30 days/);
    assert.match(page, /location data is removed/);
  }
  assert.match(home, /id="buyerCadHelp"/);
  assert.match(home, /Printer and part photos/);
  assert.match(privacy, /Three file and photo states/);
  assert.match(privacy, /A printer photo is not stored/);
  assert.match(home, /Full inspection and mesh repair work on STL today/);
  assert.match(home, /3MF gets a size check/);
  assert.match(home, /STEP gets an approximate size check/);
});

test("buyer FAQ has five collapsible questions", () => {
  const home = read("index.html");
  const faq = home.slice(home.indexOf('id="faq"'), home.indexOf('id="stage"'));
  assert.match(faq, /Can you make my part\?/);
  assert.match(faq, /How much\?/);
  assert.match(faq, /How fast\?/);
  assert.match(faq, /Who makes it\?/);
  assert.match(faq, /What if it doesn't fit\?/);
  assert.equal((faq.match(/<details>/g) || []).length, 5);
  assert.match(faq, /full price upfront/);
  assert.match(faq, /Nothing is charged yet/);
  assert.match(faq, /Early access pilot/);
  assert.match(faq, /within 14 days with photos/);
  assert.match(home, /Early access pilot/);
  assert.doesNotMatch(home, /city by city/);
});

test("MCP estimate, OpenAPI tools, and agent prompt match Terms and privacy states", () => {
  const mcp = read("functions/mcp.js");
  const openapi = JSON.parse(read("openapi.json"));
  const discovery = JSON.parse(read(".well-known/mcp.json"));
  const prompt = read("agent-setup/prompt.md");
  const terms = read("terms.html");
  assert.match(terms, /full price upfront/);
  assert.match(terms, /nothing is charged yet/i);
  assert.doesNotMatch(mcp, /pays the maker directly/);
  assert.match(mcp, /full price upfront/);
  assert.match(mcp, /payment goes through EmitRun/);
  assert.match(mcp, /nothing is charged yet/i);
  const listed = openapi.paths["/mcp"].post.description;
  for (const name of discovery.tools) assert.match(listed, new RegExp(name));
  assert.equal(discovery.tools.length, 11);
  assert.match(listed, /identify_parts/);
  assert.match(listed, /discover_makers/);
  assert.match(listed, /search_repair_index/);
  assert.doesNotMatch(listed, /tools search_parts, request_part and check_request_status/);
  for (const text of [
    "Quote preview",
    "never uploaded",
    "only if the user chooses to attach",
    "deleted after 30 days",
    "location data is removed",
    "printer photo is not stored"
  ]) assert.ok(prompt.toLowerCase().includes(text.toLowerCase()), text);
  assert.match(prompt, /pilot-v0\.4/);
});


import { test } from "node:test";
import assert from "node:assert/strict";

test("refresh retains the last valid display after failed and malformed responses", async () => {
  const elements = new Map();
  /**
   * Creates the minimal DOM element needed for rendering.
   *
   * Returns:
   *   A mutable element substitute.
   */
  function element() {
    return {
      dataset: {}, children: [], textContent: "", className: "",
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      setAttribute() {},
    };
  }
  globalThis.document = {
    createElement: element,
    createTextNode: (text) => ({ textContent: text }),
    getElementById: (id) => {
      if (!elements.has(id)) elements.set(id, element());
      return elements.get(id);
    },
    addEventListener() {},
  };
  globalThis.location = { search: "" };
  let interval;
  globalThis.setInterval = (callback) => { interval = callback; };
  const status = {
    generated_at: new Date().toISOString(),
    items: Object.fromEntries(["server", "worker", "database", "scheduler"].map((name) =>
      [`prefect.${name}`, { ok: true, name, group: "prefect" }])),
    flows: [{ name: "flow", ok: true, last_state: "ok", next_run: "soon" }],
  };
  let response = status;
  globalThis.fetch = async () => {
    if (response instanceof Error) throw response;
    return { ok: true, json: async () => response };
  };
  await import("../index.js");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.get("banner").textContent, "All systems operational");
  response = new Error("offline");
  await interval();
  assert.equal(elements.get("banner").textContent, "All systems operational");
  response = { ...status, flows: {} };
  await interval();
  assert.equal(elements.get("banner").textContent, "All systems operational");
});

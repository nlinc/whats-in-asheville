// Exercise the real trip renderer, button callbacks, storage and Undo without Firebase.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const controller = (await readFile(new URL("../app.js", import.meta.url), "utf8"))
  .replace(/^import .*\n/, "").replace(/setup\(\);\s*$/, "");

function element() {
  const classes = new Set();
  return {
    dataset: {}, children: [], open: false,
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    addEventListener(event, handler) { this[event] = handler; },
    setAttribute(key, value) { this[key] = value; },
    classList: {
      contains: key => classes.has(key),
      toggle(key, on) { if (on) classes.add(key); else classes.delete(key); }
    }
  };
}

const key = "asheville-condo-tracker-v1";
const saved = {
  items: ["Out", "Running low", "Unknown", "In stock", "Out"].map((status, i) => ({
    id: String(i), name: ["Soap", "Coffee", "Bulbs", "Towels", "Milk"][i],
    status, homeId: i === 4 ? "morganton" : "asheville", packedForTrip: true, room: "Kitchen"
  })),
  tasks: [{ id: "task", text: "Charger", done: true, homeId: "asheville" }]
};

function fixture(storage = new Map([[key, JSON.stringify(saved)]])) {
  const nodes = new Map();
  const get = selector => {
    if (!nodes.has(selector)) nodes.set(selector, element());
    return nodes.get(selector);
  };
  const api = vm.runInNewContext(controller + `
    render = renderTasks;
    renderHomes = updateSyncStatus = () => {};
    showToast = (_, undo) => { undoAction = undo; };
    renderTasks();
    ({ location: selectLocation, view: switchView, undo: () => undoAction(), copy: checklistText })
  `, {
    document: { createElement: element, querySelector: get, querySelectorAll: () => [] },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    navigator: { onLine: false }, firebaseService: { user: null }, URL, structuredClone, clearTimeout
  });
  return { ...api, get, storage, items: () => JSON.parse(storage.get(key)).items };
}

test("packed needs stay separate from pending, copied, completed and return entries", () => {
  const h = fixture();
  assert.equal(h.get("#arrivalList").children.length, 3);
  assert.equal(h.get("#arrivalCheck").open, false);
  assert.match(h.get("#arrivalPreview").textContent, /Soap/);
  assert.equal(h.get("#packingList").children.length, 0);
  assert.equal(h.get("#completedList").children.length, 1);
  assert.equal(h.get("#tripTaskCount").textContent, 0);
  assert.equal(h.copy(), "");
  h.location("asheville");
  assert.equal(h.get("#arrivalCheck").open, true);
  h.view("return");
  assert(h.get("#arrivalCheck").classList.contains("hidden"));
  assert.equal(h.get("#arrivalList").children.length, 0);
  assert.deepEqual(h.items(), saved.items);
});

test("only explicit arrival updates one item and Undo restores its packed state", async () => {
  const h = fixture();
  h.location("asheville");
  const [soap] = h.get("#arrivalList").children;
  const confirm = soap.children.find(c => c.textContent === "Here now");
  await confirm.click();
  assert.equal(h.items()[0].status, "In stock");
  assert.equal(h.items()[0].packedForTrip, false);
  assert.equal(h.get("#arrivalList").children.length, 2);
  assert.equal(h.items()[1].status, "Running low");
  await h.undo();
  assert.equal(h.items()[0].status, "Out");
  assert.equal(h.items()[0].packedForTrip, true);
  assert.equal(h.get("#arrivalList").children.length, 3);
});

test("a deferred item is still actionable after returning home and reloading", async () => {
  const h = fixture();
  h.location("asheville");
  h.location("morganton");
  const next = fixture(h.storage);
  const [, coffee] = next.get("#arrivalList").children;
  await coffee.children.find(c => c.textContent === "Pack again").click();
  assert.match(next.copy(), /Coffee/);
  assert.equal(next.items()[1].status, "Running low");
  assert.equal(next.items()[1].packedForTrip, false);
  assert.equal(next.get("#tripTaskCount").textContent, 1);
  assert.equal(next.get("#arrivalList").children.length, 2);
  await next.undo();
  assert.equal(next.copy(), "");
  assert.equal(next.get("#arrivalList").children.length, 3);
});

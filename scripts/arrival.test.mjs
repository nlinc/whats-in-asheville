// Exercise the real trip renderer, button callbacks, storage and Undo without Firebase.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const controller = (await readFile(new URL("../app.js", import.meta.url), "utf8"))
  .replace(/^import .*\n/, "").replace(/setup\(\);\s*$/, "");

function element(doc) {
  const classes = new Set();
  return {
    dataset: {}, children: [], open: false,
    append(...children) { children.forEach(c => { c.parentElement = this; }); this.children.push(...children); },
    focus() { doc.activeElement = this; },
    matches(selector) { return selector === ":focus-visible"; },
    closest(selector) {
      if (selector === ".arrival-row" && this.className === "arrival-row") return this;
      return this.parentElement?.closest(selector);
    },
    replaceChildren(...children) { this.children = children; },
    addEventListener(event, handler) { this[event] = handler; },
    removeAttribute(key) { delete this[key]; },
    setAttribute(key, value) { this[key] = value; },
    classList: {
      contains: key => classes.has(key),
      add: key => classes.add(key), remove: key => classes.delete(key),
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
  const doc = { activeElement: null, createElement: () => element(doc) };
  const get = selector => {
    if (!nodes.has(selector)) nodes.set(selector, element(doc));
    return nodes.get(selector);
  };
  doc.querySelector = get;
  doc.querySelectorAll = () => [];
  let expire;
  const api = vm.runInNewContext(controller + `
    render = renderTasks;
    renderHomes = updateSyncStatus = () => {};
    renderTasks();
    ({ location: selectLocation, view: switchView, redraw: renderTasks, undo: event => useUndo(event?.detail === 0 && document.activeElement === $("#toastUndo")),
      key: arrivalShortcut, toast: showToast, copy: checklistText,
      partner: edit => { edit(state.items); renderTasks(); } })
  `, {
    document: doc, window: { setTimeout(fn) { expire = fn; } },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    navigator: { onLine: false }, firebaseService: { user: null }, URL, structuredClone, clearTimeout
  });
  return { ...api, expire: () => expire(), get, storage, doc, items: () => JSON.parse(storage.get(key)).items };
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

test("keyboard removal keeps the next group, previous at the end, then the capture form", async () => {
  const h = fixture();
  h.location("asheville");
  const list = h.get("#arrivalList");
  for (const [index, button, next] of [[1, 2, "Bulbs"], [1, 1, "Soap"], [0, 2, null]]) {
    const control = list.children[index].children[button];
    control.focus();
    await control.click();
    if (next) {
      assert.equal(h.doc.activeElement["aria-label"], `${next} · Kitchen`);
      assert.equal(h.doc.activeElement.role, "group");
      assert.equal(h.doc.activeElement.tabIndex, -1);
    } else assert.equal(h.doc.activeElement, h.get("#taskForm"));
  }
});

test("rerender preserves the same arrival control and leaves an unrelated draft alone", () => {
  const h = fixture();
  h.location("asheville");
  const list = h.get("#arrivalList");
  list.children[1].children[2].focus();
  h.redraw();
  assert.ok(h.doc.activeElement === list.children[1].children[2]);
  h.get("#taskText").focus();
  h.redraw();
  assert.ok(h.doc.activeElement === h.get("#taskText"));
});

test("keyboard Undo returns to the restored item or collapsed summary without reopening it", async () => {
  for (const open of [true, false]) {
    const h = fixture();
    h.location("asheville");
    const list = h.get("#arrivalList");
    const control = list.children[1].children[1];
    control.focus();
    await control.click();
    h.get("#arrivalCheck").open = open;
    h.get("#toastUndo").focus();
    await h.undo({ detail: 0 });
    assert.ok(h.doc.activeElement === (open ? list.children[1] : h.get("#arrivalSummary")));
    assert.equal(h.get("#arrivalCheck").open, open);
  }
});

test("Undo never retargets focus after the user has moved or used a pointer", async () => {
  for (const detail of [0, 1]) {
    const h = fixture();
    h.location("asheville");
    await h.get("#arrivalList").children[0].children[2].click();
    const control = h.get(detail ? "#toastUndo" : "#taskText");
    control.focus();
    await h.undo({ detail });
    assert.ok(h.doc.activeElement === control);
  }
});

function shortcut(h, overrides = {}) {
  let prevented = false;
  h.key({ key: "z", ctrlKey: true, metaKey: false, target: h.doc.activeElement, preventDefault() { prevented = true; }, ...overrides });
  return prevented;
}

test("arrival Undo is one chord only at the landing point, then consumed", async () => {
  for (const button of [1, 2]) {
    const h = fixture();
    h.location("asheville");
    const list = h.get("#arrivalList");
    const control = list.children[1].children[button];
    control.focus();
    await control.click();
    h.redraw();
    const destination = h.doc.activeElement;
    assert.equal(destination["aria-label"], "Bulbs · Kitchen");
    assert.equal(destination["aria-keyshortcuts"], "Control+Z Meta+Z");
    for (const key of [{ shiftKey: true }, { altKey: true }, { repeat: true }, { isComposing: true },
      { defaultPrevented: true }, { ctrlKey: false }, { metaKey: true }, { key: "x" }]) {
      assert.equal(shortcut(h, key), false);
    }
    assert.equal(h.items()[1].packedForTrip, false);
    assert.equal(shortcut(h, button === 1 ? { ctrlKey: false, metaKey: true } : {}), true);
    assert.equal(h.items()[1].packedForTrip, true);
    assert.equal(h.doc.activeElement["aria-label"], "Coffee · Kitchen");
    assert.equal(destination["aria-keyshortcuts"], undefined);
    assert.equal(shortcut(h), false);
  }
});

test("expired, superseded and unrelated Undo shortcuts never run", async () => {
  for (const scenario of ["expired", "different toast", "moved", "draft", "pointer"]) {
    const h = fixture();
    h.location("asheville");
    const list = h.get("#arrivalList");
    const control = list.children[0].children[2];
    if (scenario !== "pointer") control.focus();
    await control.click();
    if (scenario === "expired") h.expire();
    if (scenario === "different toast") h.toast("Other", () => assert.fail("unrelated action"));
    if (scenario === "moved") list.children[0].children[1].focus();
    if (scenario === "draft") h.get("#taskText").focus();
    if (scenario === "pointer") list.children[0].focus();
    assert.equal(shortcut(h), false, scenario);
    assert.equal(h.items()[0].status, "In stock");
  }
});

test("a partner restoring, revising or deleting the same supply retires its shortcut", async () => {
  for (const change of [
    items => { items[0].packedForTrip = true; },
    items => { items[0].checkedAt = "2026-12-15T22:00:00.000Z"; },
    items => { items.shift(); }
  ]) {
    const h = fixture();
    h.location("asheville");
    const control = h.get("#arrivalList").children[0].children[1];
    control.focus();
    await control.click();
    h.partner(change);
    assert.equal(shortcut(h), false);
    assert.equal(h.doc.activeElement["aria-label"], "Coffee · Kitchen");
    assert.equal(h.doc.activeElement["aria-keyshortcuts"], undefined);
  }
});

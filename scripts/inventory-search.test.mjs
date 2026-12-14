import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

// Run the browser controller against a synthetic saved list without starting the UI.
const controller = (await readFile(new URL("../app.js", import.meta.url), "utf8"))
  .replace(/^import .*\n/, "").replace(/setup\(\);\s*$/, "");
const saved = JSON.stringify({
  tasks: [],
  items: [{ id: "item", name: "Towels", homeId: "asheville", status: "Out" }],
  places: [
    { id: "photo", name: "South closet", notes: "Towels on shelf", homeId: "asheville" },
    { id: "other", name: "Bedroom", notes: "Towels", homeId: "morganton" }
  ]
});
const search = vm.runInNewContext(controller + "\nfilteredInventory", {
  localStorage: { getItem: () => saved }, structuredClone, URL
});

test("room photo notes and items match the same case-insensitive query in the selected home", () => {
  for (const query of ["towels", "Towels", "TOWELS", "  ToWeLs  "]) {
    const { items, places } = search(query, "All");
    assert.deepEqual(Array.from(items, item => item.id), ["item"]);
    assert.deepEqual(Array.from(places, place => place.id), ["photo"]);
  }
  assert.equal(search("Towels ON shelf", "All").places[0].notes, "Towels on shelf");
  assert.equal(search("SOUTH closet", "All").places.length, 1);
});

test("unmatched or blank searches and item status filters leave room photos out", () => {
  assert.equal(search("unmatched", "All").places.length, 0);
  assert.equal(search("   ", "All").places.length, 0);
  assert.equal(search("TOWELS", "Out").places.length, 0);
  assert.equal(search("TOWELS", "Out").items.length, 1);
});

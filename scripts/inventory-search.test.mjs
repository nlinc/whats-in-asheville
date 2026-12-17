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

function lookup() {
  const records = {
    tasks: [],
    items: [
      { id: "condo", name: "Coffee grinder", room: "Kitchen", homeId: "asheville", status: "In stock" },
      { id: "back", name: "Coffee grinder", room: "Kitchen", homeId: "morganton", status: "Out" },
      { id: "literal", name: "Postcard in Asheville", room: "Loft", homeId: "morganton" },
      { id: "custom", name: "Fan", room: "Guest bedroom", homeId: "asheville" },
      { id: "same", name: "Clock", room: "Bedroom", homeId: "asheville" }
    ],
    places: [{ id: "note", name: "Loft closet", notes: "Binoculars", homeId: "asheville" }]
  };
  return vm.runInNewContext(controller + `
    ({
      search(query, home = "asheville") { activeHome = home; return filteredInventory(query, "All"); },
      guide(selected) {
        activeHome = "asheville";
        const entries = roomEntries();
        return roomGuide(entries, new Set(entries.filter(e => e.name === selected)));
      }
    })`, { localStorage: { getItem: () => JSON.stringify(records) }, structuredClone, URL });
}

test("the question can narrow a home but never silently search elsewhere", () => {
  const { search } = lookup();
  const ids = (query, home) => Array.from(search(query, home).items, item => item.id);
  for (const q of ["coffee grinder", "Do we have a coffee grinder?", "DO WE HAVE A Coffee grinder IN ASHEVILLE?"]) {
    assert.deepEqual(ids(q), ["condo"]);
  }
  assert.deepEqual(ids("Do we have a coffee grinder in Morganton?"), []);
  assert.deepEqual(ids("Do we have a coffee grinder in Morganton?", "All"), ["back"]);
  assert.deepEqual(ids("Do we have a coffee grinder in Asheville?", "morganton"), []);
  assert.deepEqual(ids("Do we have the coffee grinder?", "All"), ["condo", "back"]);
  assert.deepEqual(ids("Postcard in Asheville", "morganton"), ["literal"]);
  assert.deepEqual(ids("Do we have a coffee grinder in Miami?", "All"), []);
  assert.equal(search("Do we have any binoculars in Asheville?").places[0].id, "note");
});

test("the drawing highlights a matching room, every other saved room stays accessible", () => {
  const { guide } = lookup();
  const { rooms, extra } = guide("Guest bedroom");
  assert.equal(rooms[0].name, "Guest bedroom");
  assert.equal(rooms[1].count, 0);
  assert.equal(rooms[2].count, 1);
  assert.deepEqual(Array.from(extra, entry => entry.name), ["Bedroom", "Loft closet"]);
});

// Synthetic clocks, storage, UI and Firebase transport. Execute the actual
// browser controller and transaction callback without loading the CDN or user data.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = name => readFile(new URL("../" + name, import.meta.url), "utf8");
const controller = (await read("app.js")).replace(/^import .*\n/, "").replace(/setup\(\);\s*$/, "");
const adapter = (await read("firebase-client.js"))
  .replace(/^import .*\n/, "")
  .replaceAll(/await import\(.*?\)/g, "transport")
  .replace("export { service as firebaseService };", "globalThis.firebaseService = service;");
const settle = () => new Promise(resolve => setImmediate(resolve));
const task = text => ({ id: text, text, type: "Bring", done: false, homeId: "morganton" });

async function fixture(initial = { items: [], tasks: [task("original")] }) {
  let server = structuredClone(initial);
  const storage = new Map(), choices = [], prompts = [], writes = [], statuses = [];
  const auth = { currentUser: { uid: "test" } };
  const snapshot = () => {
    const value = structuredClone(server);
    return { exists: () => Boolean(value), data: () => value };
  };
  const transport = {
    getDocFromServer: async () => snapshot(),
    async runTransaction(db, fn) {
      let pending;
      const tx = {
        get: async () => snapshot(),
        set: (_, data) => { pending = structuredClone(data); }
      };
      let result = await fn(tx);
      if (transport.beforeRetry) {
        await transport.beforeRetry();
        delete transport.beforeRetry;
        pending = undefined;
        result = await fn(tx);
      }
      if (pending) {
        writes.push(pending);
        server = pending;
      }
      return result;
    }
  };
  const context = vm.createContext({
    transport, authStub: auth, structuredClone, URL,
    firebaseConfig: {}, householdId: "synthetic",
    navigator: { onLine: true },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    },
    window: {}, document: { querySelector: () => ({}) },
    status: value => statuses.push(value.mode),
    choose: options => new Promise(resolve => { prompts.push(options); choices.push(resolve); })
  });
  vm.runInContext(adapter + `
    auth = authStub; docRef = {}; db = {};
    service.user = auth.currentUser; service.ready = true;
  `, context);
  vm.runInContext(controller + `
    render = () => {}; showToast = () => {}; updateSyncStatus = status;
    confirmAction = choose;
    globalThis.api = {
      receive: acceptSharedState, refresh: refreshSharedState, dirty: hasLocalChanges,
      add: task => { state.tasks.push(task); return saveState(); },
      change: fn => { fn(state); return saveState(); },
      local: () => structuredClone(durableState),
      disconnect: () => { navigator.onLine = false; invalidateSharedBase(); },
      reconnect: () => { navigator.onLine = true; },
      signOut: () => { authStub.currentUser = firebaseService.user = null; invalidateSharedBase(); }
    };
  `, context);
  const api = context.api;
  const parseSnapshot = vm.runInContext("householdFromSnapshot", context);
  const receive = () => api.receive(parseSnapshot(snapshot()));
  await receive();
  return {
    ...api, receive, transport, writes, choices, prompts, statuses,
    localTasks: () => api.local().tasks.map(t => t.text),
    sharedTasks: () => server.tasks.map(t => t.text),
    editShared: fn => fn(server),
    shared: () => structuredClone(server),
    partner: name => server.tasks.push(task(name))
  };
}

test("offline edits and an immediate online edit wait for an explicit list choice", async () => {
  const h = await fixture();
  h.disconnect();
  await h.add(task("offline"));
  h.partner("partner");
  h.reconnect();
  await h.add(task("online"));
  await settle();
  assert.deepEqual(h.sharedTasks(), ["original", "partner"]);
  assert.deepEqual(h.localTasks(), ["original", "offline", "online"]);
  assert.equal(h.writes.length, 0);
  assert.equal(h.dirty(), true);
  assert.equal(h.choices.length, 1);
  h.choices.shift()(true);
  await settle();
  assert.equal(h.dirty(), false);
  assert.deepEqual(h.sharedTasks(), ["original", "offline", "online"]);
});

test("Use shared list takes the newest partner update and preserves it on the next edit", async () => {
  const h = await fixture();
  h.disconnect();
  await h.add(task("local"));
  h.reconnect();
  const pending = h.receive();
  h.partner("take home");
  await h.receive();
  h.choices.shift()(false);
  await pending;
  assert.deepEqual(h.localTasks(), ["original", "take home"]);
  assert.equal(h.dirty(), false);
  assert.equal(await h.add(task("later")), true);
  assert.deepEqual(h.sharedTasks(), ["original", "take home", "later"]);
});

test("a retry against newer list content cannot reuse the decision to replace an older list", async () => {
  const h = await fixture();
  h.disconnect();
  await h.add(task("local"));
  h.reconnect();
  const pending = h.receive();
  h.transport.beforeRetry = () => h.partner("during transaction");
  h.choices.shift()(true);
  await pending;
  await settle();
  assert.equal(h.writes.length, 0);
  assert.equal(h.dirty(), true);
  assert.deepEqual(h.sharedTasks(), ["original", "during transaction"]);
  assert.equal(h.choices.length, 1);
  assert.match(h.prompts.at(-1).title, /changed again/);
  assert.ok(h.prompts.at(-1).review.rows.some(row => row.title === "during transaction" && row.device.includes("Omit")));
  h.choices.shift()(false);
  await settle();
  assert.deepEqual(h.localTasks(), h.sharedTasks());
});

test("unseen concurrent edits stop queued saves and keep the newer local draft", async () => {
  const h = await fixture();
  h.partner("unseen");
  await Promise.all([h.add(task("first")), h.add(task("second"))]);
  await settle();
  assert.deepEqual(h.sharedTasks(), ["original", "unseen"]);
  assert.deepEqual(h.localTasks(), ["original", "first", "second"]);
  assert.equal(h.dirty(), true);
  assert.equal(h.writes.length, 0);
  h.choices.shift()(false);
  await settle();
  assert.deepEqual(h.localTasks(), h.sharedTasks());
});

test("a failed shared read leaves device edits unacknowledged and recoverable", async () => {
  const h = await fixture();
  h.disconnect();
  await h.add(task("local"));
  h.reconnect();
  h.transport.getDocFromServer = async () => { throw new Error("offline"); };
  const pending = h.receive();
  h.choices.shift()(false);
  await pending;
  assert.equal(h.statuses.at(-1), "error");
  assert.equal(h.dirty(), true);
  assert.deepEqual(h.localTasks(), ["original", "local"]);
  assert.deepEqual(h.sharedTasks(), ["original"]);
});

test("signing out before retry prevents writes and acknowledgement", async () => {
  const h = await fixture();
  h.transport.beforeRetry = h.signOut;
  await h.add(task("local"));
  assert.equal(h.dirty(), true);
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.localTasks(), ["original", "local"]);
});

test("a delayed shared read cannot discard a later device edit", async () => {
  const h = await fixture();
  h.disconnect();
  await h.add(task("offline"));
  h.reconnect();
  const pending = h.receive();
  const read = h.transport.getDocFromServer;
  let release;
  h.transport.getDocFromServer = () => new Promise(resolve => { release = resolve; });
  h.choices.shift()(false);
  await settle();
  await h.add(task("newer"));
  h.transport.getDocFromServer = read;
  release(await read());
  await pending;
  await settle();
  assert.deepEqual(h.localTasks(), ["original", "offline", "newer"]);
  assert.equal(h.dirty(), true);
  assert.equal(h.choices.length, 1);
  h.choices.shift()(true);
  await settle();
  assert.deepEqual(h.localTasks(), h.sharedTasks());
});

test("ordinary successive writes advance the expected list and preserve both edits", async () => {
  const h = await fixture();
  assert.equal(await h.add(task("first")), true);
  assert.equal(await h.add(task("second")), true);
  assert.equal(h.choices.length, 0);
  assert.deepEqual(h.sharedTasks(), ["original", "first", "second"]);
  assert.equal(h.dirty(), false);
});

const supplies = {
  items: ["Hand soap", "Lamp bulb"].map(name => ({ name, id: name, status: "In stock", room: "Kitchen" })),
  tasks: [task("Laundry"), task("Charger")]
};

async function review(localEdit, partnerEdit) {
  const h = await fixture(supplies);
  h.disconnect();
  await h.change(localEdit);
  h.editShared(partnerEdit);
  h.reconnect();
  const pending = h.receive();
  assert.equal(h.writes.length, 0);
  assert.equal(h.prompts[0].requireChoice, true);
  const preview = h.prompts[0].review;
  assert.ok(preview, "Review must show the actual differing records");
  return { ...h, pending, preview };
}
const soapOut = list => { list.items[0].status = "Out"; };
const bulbLow = list => { list.items[1].status = "Running low"; };

test("two equal-count lists show actual inventory values and can keep both changes", async () => {
  const h = await review(soapOut, bulbLow);
  assert.equal(h.preview.rows.length, 2);
  const [soap, bulb] = h.preview.rows;
  assert.match(soap.title, /Hand soap/);
  assert.match(soap.device, /Out/);
  assert.match(soap.shared, /Have it/);
  assert.match(bulb.title, /Lamp bulb/);
  assert.match(bulb.shared, /Running low/);
  h.choices.shift()(["device", "shared"]);
  await h.pending;
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.shared().items.map(i => i.status), ["Out", "Running low"]);
  assert.deepEqual(h.local().items, h.shared().items);
  assert.equal(h.dirty(), false);
  await h.add(task("Later"));
  assert.deepEqual(h.shared().items.map(i => i.status), ["Out", "Running low"]);
});

test("show reminder completion, inventory packing and each destination without moving stock", async () => {
  const h = await review(list => { soapOut(list); list.items[0].packedForTrip = true; },
    list => { list.tasks[1].done = true; });
  const [item, reminder] = h.preview.rows;
  assert.match(item.device, /Packed/);
  assert.match(item.device, /Asheville/);
  assert.match(reminder.title, /Charger/);
  assert.match(reminder.shared, /Morganton/);
  assert.match(reminder.shared, /Done/);
  assert.match(reminder.device, /Open/);
  h.choices.shift()(["device", "shared"]);
  await h.pending;
  assert.equal(h.shared().items[0].status, "Out");
  assert.equal(h.shared().items[0].packedForTrip, true);
  assert.equal(h.local().tasks[1].done, true);
});

test("a same-item conflict keeps one complete version and omission is an explicit choice", async () => {
  const h = await review(list => { soapOut(list); list.tasks.pop(); },
    list => { list.items[0].status = "Unknown"; list.items[0].notes = "check shelf"; list.tasks[1].done = true; });
  assert.match(h.preview.rows[0].shared, /check shelf/);
  assert.match(h.preview.rows[1].device, /Omit/);
  h.choices.shift()(["shared", "device"]);
  await h.pending;
  assert.deepEqual(h.sharedTasks(), ["Laundry"]);
  assert.equal(h.local().items[0].status, "Unknown");
  assert.equal(h.local().items[0].notes, "check shelf");
});

test("a stale selection on transaction retry leaves both originals until fresh review", async () => {
  const h = await review(soapOut, bulbLow);
  h.transport.beforeRetry = () => h.partner("Added during review");
  h.choices.shift()(["device", "shared"]);
  await h.pending;
  await settle();
  assert.equal(h.writes.length, 0);
  assert.equal(h.dirty(), true);
  assert.equal(h.local().items[1].status, "In stock");
  assert.equal(h.shared().items[0].status, "In stock");
  assert.equal(h.prompts[1].review.rows.length, 3);
  h.choices.shift()(["device", "shared", "shared"]);
  await settle();
  assert.equal(h.local().tasks.at(-1).text, "Added during review");
  assert.deepEqual(h.shared().items.map(i => i.status), ["Out", "Running low"]);
});

test("queued local edit invalidates per-entry choices even on a transaction retry", async () => {
  const h = await review(soapOut, bulbLow);
  h.transport.beforeRetry = () => h.add(task("New device edit"));
  h.choices.shift()(["device", "shared"]);
  await h.pending;
  await settle();
  assert.equal(h.writes.length, 0);
  assert.equal(h.localTasks().at(-1), "New device edit");
  assert.equal(h.prompts[1].review.rows.length, 3);
  h.choices.shift()(true);
  await settle();
  assert.deepEqual(h.sharedTasks(), h.localTasks());
});

test("interrupted review save never stages a replacement over the offline copy", async () => {
  const h = await review(soapOut, bulbLow);
  h.transport.runTransaction = async () => { throw new Error("simulated outage"); };
  h.choices.shift()(["device", "shared"]);
  await h.pending;
  assert.equal(h.dirty(), true);
  assert.equal(h.statuses.at(-1), "error");
  assert.equal(h.local().items[1].status, "In stock");
  assert.equal(h.shared().items[0].status, "In stock");
  assert.equal(h.writes.length, 0);
});

test("photo and home changes allow only the existing whole-list fallback", async () => {
  for (const change of [
    list => { list.items[0].photo = "https://example.invalid/private"; },
    list => { list.homes[0].name = "Other"; },
    list => { list.places.push({ id: "room", name: "Pantry", photo: "" }); }
  ]) {
    const h = await review(change, bulbLow);
    assert.ok(h.preview.reason);
    assert.doesNotMatch(JSON.stringify(h.preview), /example.invalid/);
    h.choices.shift()(false);
    await h.pending;
    assert.equal(h.local().items[1].status, "Running low");
    assert.equal(h.writes.length, 0);
  }
});

test("different IDs cannot combine a repeated reminder for the same destination", async () => {
  const h = await review(list => list.tasks.push(task("Cable")), list => list.tasks.push(task("CABLE")));
  h.choices.shift()(["device", "shared"]);
  await h.pending;
  assert.equal(h.writes.length, 0);
  assert.equal(h.dirty(), true);
  const again = h.receive();
  h.choices.shift()(["device", "device"]);
  await again;
  assert.deepEqual(h.sharedTasks(), ["Laundry", "Charger", "Cable"]);
});

test("reject missing decisions and a disconnected review without accepting either side", async () => {
  const h = await review(soapOut, bulbLow);
  h.choices.shift()(["device"]);
  await h.pending;
  assert.equal(h.writes.length, 0);
  const again = h.receive();
  h.disconnect();
  h.choices.shift()(["device", "shared"]);
  await again;
  assert.equal(h.writes.length, 0);
  assert.equal(h.dirty(), true);
  h.reconnect();
  const retry = h.receive();
  h.choices.shift()(["device", "shared"]);
  await retry;
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.shared().items.map(i => i.status), ["Out", "Running low"]);
});

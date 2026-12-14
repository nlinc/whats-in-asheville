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

async function fixture() {
  let server = { items: [], tasks: [task("original")] };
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
        transport.beforeRetry();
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
  assert.match(h.prompts.at(-1).message, /during transaction/);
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

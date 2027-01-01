import assert from "node:assert/strict";
import { test } from "node:test";

function storage(seed = {}) {
  const data = structuredClone(seed);
  return {
    get: async key => ({ [key]: structuredClone(data[key]) }),
    set: async value => Object.assign(data, structuredClone(value)),
    remove: async key => { delete data[key]; }
  };
}

function event() {
  return { addListener(listener) { this.fire = listener; } };
}

let instance = 0;
async function start({ local = storage(), session = storage(), proxyType = "autoConfig" } = {}) {
  const state = { privateAllowed: false, hosts: false, proxy: true, owner: null, reject: false, own: false };
  const api = {
    storage: { local, session },
    extension: { isAllowedIncognitoAccess: async () => state.privateAllowed },
    permissions: { contains: async query => query.origins ? state.hosts : state.proxy },
    runtime: { id: "phase1", onMessage: event() },
    proxy: {
      onRequest: event(),
      onError: event(),
      settings: {
        get: async () => ({
          levelOfControl: state.owner ?? (state.own ? "controlled_by_this_extension" : "controllable_by_this_extension"),
          value: { proxyType: state.own ? "none" : proxyType }
        }),
        clear: async () => { state.own = false; return true; },
        set: async ({ value }) => {
          assert.equal(value.proxyType, "none");
          assert.ok(state.privateAllowed);
          if (state.reject) return false;
          state.own = true;
          return true;
        }
      }
    },
    webRequest: { onErrorOccurred: event() }
  };
  globalThis.browser = api;
  await import(`../background/background.js?instance=${instance++}`);
  const send = (action, fields = {}) => api.runtime.onMessage.fire({ action, ...fields }, { id: api.runtime.id });
  const read = async (...params) => {
    const reply = await send(...params);
    assert.equal(reply.ok, true, reply.error);
    return reply.state;
  };
  const request = api.proxy.onRequest.fire;
  await read("getState");
  return { state, api, read, request, send };
}

const node = { name: "Work", host: "proxy.example", port: "443", type: "https" };

test("Direct requires private access, shows control denial, and System restores prior PAC", async () => {
  const { state, read, request } = await start();
  assert.equal((await read("getState")).config.mode, "system");
  assert.equal((await read("setMode", { mode: "direct" })).effective, "system");
  state.privateAllowed = true;
  state.owner = "controlled_by_other_extensions";
  assert.equal((await read("setMode", { mode: "direct" })).access.level, state.owner);
  state.owner = null;
  state.reject = true;
  assert.ok((await read("setMode", { mode: "direct" })).settingsIssue);
  state.reject = false;
  assert.equal((await read("setMode", { mode: "direct" })).effective, "direct");
  const released = await read("setMode", { mode: "system" });
  assert.equal(released.effective, "system");
  assert.equal(released.access.browserMode, "autoConfig");
  assert.equal(await request(), undefined);
});

test("Global observes host and proxy permissions, yields to conflicting settings and retains strategy after errors", async () => {
  const { state, api, read, request, send } = await start();
  await read("saveNode", { node });
  assert.equal((await read("setMode", { mode: "global" })).effective, "system");
  assert.equal(await request(), undefined);
  state.hosts = true;
  const [proxyInfo, tail] = await request();
  assert.deepEqual(proxyInfo, { type: "https", host: node.host, port: 443 });
  assert.equal(tail, null);
  api.webRequest.onErrorOccurred.fire({ proxyInfo, error: "NS_ERROR_PROXY_CONNECTION_REFUSED" });
  let result = await read("getState");
  assert.equal(result.issue, "connection");
  assert.equal(result.effective, "global");
  assert.deepEqual(await request(), [proxyInfo, null]);
  api.proxy.onError.fire({ message: "sensitive text deliberately ignored" });
  result = await read("getState");
  assert.equal(result.issue, "rule");
  assert.equal((await read("setMode", { mode: "global" })).issue, null);
  state.owner = "controlled_by_other_extensions";
  assert.equal(await request(), undefined);
  state.owner = null;
  state.proxy = false;
  assert.equal(await request(), undefined);
  assert.equal((await send("unexpected")).ok, false);
  assert.equal(api.runtime.onMessage.fire({ action: "getState" }, { id: "elsewhere" }), undefined);
});

test("serialized messages preserve concurrent edits and persisted config survives reload", async () => {
  const local = storage();
  const first = await start({ local });
  await Promise.all([
    first.read("saveNode", { node }),
    first.read("saveNode", { node: { ...node, name: "Backup" } })
  ]);
  const previous = await first.read("setMode", { mode: "global" });
  const second = await start({ local });
  assert.deepEqual((await second.read("getState")).config, previous.config);
});

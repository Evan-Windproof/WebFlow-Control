import assert from "node:assert/strict";
import { test } from "node:test";
import { exportConfig, importConfiguration, parseConfiguration } from "../core/configuration.js";
import { validateMapping } from "../core/hosts.js";
import { nativeHelper } from "../core/native-messaging.js";
import { filterLogs, networkLogs } from "../core/network-logs.js";
import { compileRules } from "../core/rules.js";
import { applyAction, normalize } from "../core/storage.js";

const initial = normalize(null);
const sample = { name: "Portal", domain: "PORTAL.Example.Test.", ip: "[::1]", port: "8080" };
const map = { name: "Portal", type: "DOMAIN", value: "portal.example.test", action: "MAP", mappingId: "map" };
const apply = (config, action, fields, id = "map") => applyAction(config, { action, ...fields }, () => id);

test("mapping validation handles IPv6, IDN, optional port and repeated normalized domains", () => {
  assert.deepEqual(validateMapping(sample), {
    name: "Portal", domain: "portal.example.test", ip: "::1", port: 8080, enabled: true
  });
  assert.equal(validateMapping({ ...sample, domain: "bücher.example", ip: "192.168.0.1", port: "" }).port, null);
  for (const change of [{ domain: "127.0.0.1" }, { ip: "example.org" }, { port: "1e3" }, { port: 65536 }]) {
    assert.throws(() => validateMapping({ ...sample, ...change }));
  }
  const config = apply(initial, "saveMapping", { mapping: sample });
  assert.throws(() => apply(config, "saveMapping", { mapping: sample }, "duplicate"), /already/);
});

test("MAP is exact, ordered, bound to a mapping, and preserves disabled state", () => {
  let config = apply(initial, "saveMapping", { mapping: sample });
  assert.throws(() => apply(config, "saveRule", { rule: { ...map, type: "DOMAIN-SUFFIX" } }));
  assert.throws(() => apply(config, "saveRule", { rule: { ...map, value: "unrelated.example" } }));
  config = apply(config, "saveRule", { rule: map }, "rule");
  assert.equal(compileRules(config).test("https://PORTAL.example.test/").mapping.ip, "::1");
  assert.equal(compileRules(config).test("sub.portal.example.test").action, "SYSTEM");
  config = apply(config, "toggleMapping", { id: "map" });
  assert.equal(compileRules(config).test("portal.example.test").mapping.enabled, false);
  assert.throws(() => apply(config, "deleteMapping", { id: "map" }), /rebind/);
  config = apply(config, "saveRule", { rule: { name: "Block", type: "MATCH", action: "REJECT" } }, "block");
  config = apply(config, "moveRule", { id: "block", offset: -1 });
  assert.equal(compileRules(config).test("portal.example.test").action, "REJECT");
});

test("configuration export strips extra fields and merge preserves valid rule references", () => {
  let other = apply(initial, "saveMapping", { mapping: sample });
  other = apply(other, "saveRule", { rule: map }, "rule");
  const file = JSON.stringify(exportConfig({ ...other, logs: [{ url: "secret" }],
    helper: { authorization: "secret" }, mappings: [{ ...other.mappings[0], extra: "secret" }] }));
  assert.ok(!file.includes("secret"));
  assert.deepEqual(importConfiguration(initial, file, "replace"), other);
  const merged = importConfiguration(initial, file, "merge");
  assert.equal(merged.rules[0].mappingId, merged.mappings[0].id);
  assert.deepEqual(importConfiguration(merged, file, "merge"), merged);
  assert.throws(() => importConfiguration(other, file.replace("8080", "8081"), "merge"), /Conflicting/);
  assert.throws(() => importConfiguration(other, '{"version":9}', "replace"));
  assert.throws(() => importConfiguration(other, file.replace('"mappingId":"map"', '"mappingId":"missing"'), "replace"));
  assert.deepEqual(parseConfiguration('{"mode":"direct","nodes":[],"selectedId":null}'),
    { ...initial, mode: "direct" });
});

test("logs default off, limit capacity, exclude private and sensitive data, and can be filtered and cleared", async () => {
  const data = {};
  const session = { get: async () => structuredClone(data), set: async changes => Object.assign(data, structuredClone(changes)) };
  const logs = networkLogs(session, 2);
  const item = i => ({ requestId: String(i), url: `https://test${i}.example/private?q=password` });
  await logs.record(item(0), { action: "DIRECT" });
  assert.deepEqual(await logs.get(), { enabled: false, records: [] });
  await logs.setEnabled(true);
  await logs.record({ ...item(9), incognito: true }, null);
  await logs.record(item(1), { action: "SYSTEM" });
  await logs.record(item(2), { action: "DIRECT" });
  await logs.record(item(3), { action: "PROXY", node: { id: "a", name: "Office" } });
  await logs.outcome({ ...item(3), statusCode: 204 }, false);
  const { records } = await logs.get();
  assert.equal(records.length, 2);
  assert.equal(records[0].status, "completed");
  assert.equal(records[0].httpStatus, 204);
  assert.equal(filterLogs(records, { nodeId: "a", search: "office", action: "PROXY" }).length, 1);
  assert.ok(!JSON.stringify(records).includes("password"));
  await logs.setEnabled(false);
  await logs.record(item(4), null);
  assert.deepEqual((await logs.get()).records, records);
  await logs.clear();
  assert.equal((await logs.get()).records.length, 0);
});

test("Native Messaging verifies revision, invalidates pending changes and closes on disconnect", async () => {
  let onMessage;
  let onDisconnect;
  let revision;
  let running = false;
  const bridge = nativeHelper({
    connectNative: () => ({
      onMessage: { addListener: handler => { onMessage = handler; } },
      onDisconnect: { addListener: handler => { onDisconnect = handler; } },
      postMessage: message => {
        if (message.action === "sync") revision = message.revision;
        if (message.action === "start") running = true;
        queueMicrotask(() => onMessage({ id: message.id, ok: true, revision, version: "0.3.0",
          port: running ? 3456 : 0, authorization: "Basic token" }));
      }
    })
  });
  bridge.configure([]);
  await bridge.control("start");
  assert.equal(bridge.state().synchronized, true);
  assert.equal(bridge.route().port, 3456);
  bridge.configure([{ ...validateMapping(sample), id: "map" }]);
  assert.equal(bridge.route(), null);
  await bridge.control("status");
  assert.equal(bridge.route().port, 3456);
  onDisconnect();
  assert.equal(bridge.route(), null);
  assert.equal(bridge.state().connection, "unavailable");
});

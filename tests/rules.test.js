import assert from "node:assert/strict";
import { test } from "node:test";
import { compileRules, validateRule } from "../core/rules.js";
import { applyAction, readConfig } from "../core/storage.js";

const node = { id: "a", name: "A", host: "127.0.0.1", type: "http", port: 8080 };
const config = { version: 4, mappings: [], ui: { theme: "system", language: "system" }, mode: "rule", nodes: [node, { ...node, id: "b" }],
  selectedId: "a", rules: [], defaultAction: { action: "SYSTEM", nodeId: null } };
const rule = (type, value, action = "DIRECT", extra = {}) => validateRule(
  { name: type, type, value, action, ...extra }, config.nodes
);

test("domain rules normalize case, IDN and trailing dots and match only host boundaries", () => {
  const engine = compileRules({ ...config, rules: [
    rule("DOMAIN", "BÜCHER.Example."),
    rule("DOMAIN-SUFFIX", "example.org", "REJECT"),
    rule("DOMAIN-KEYWORD", "office")
  ] });
  for (const target of ["bücher.example", "https://XN--BCHER-KVA.EXAMPLE./test", "my-office.net"]) {
    assert.equal(engine.test(target).action, "DIRECT");
  }
  for (const target of ["example.org", "sub.EXAMPLE.org."]) assert.equal(engine.test(target).action, "REJECT");
  for (const target of ["notexample.org", "example.org.other", "https://elsewhere.net/office"]) {
    assert.equal(engine.test(target).action, "SYSTEM");
  }
});

test("CIDR uses literal IPv4/IPv6 hosts, with exact boundaries and no DNS", () => {
  const engine = compileRules({ ...config, rules: [rule("IP-CIDR", "192.168.1.7/24"),
    rule("IP-CIDR6", "fd00::/8"), rule("IP-CIDR6", "::ffff:192.0.2.5")] });
  for (const target of ["192.168.1.0", "192.168.1.255", "http://[fd99::2]:8080/",
    "::ffff:192.0.2.5"]) assert.equal(engine.test(target).action, "DIRECT");
  for (const target of ["192.168.2.0", "192.168.1.example", "192.0.2.5", "fe00::1"]) {
    assert.equal(engine.test(target).action, "SYSTEM");
  }
  const all = compileRules({ ...config, rules: [rule("IP-CIDR", "0.0.0.0/0")] });
  assert.equal(all.test("255.255.255.255").action, "DIRECT");
});

test("first enabled rule wins, then MATCH or the configured default", () => {
  const rules = [rule("DOMAIN", "example.org", "REJECT", { enabled: false }),
    rule("DOMAIN-SUFFIX", "example.org", "PROXY", { nodeId: "a" }),
    rule("DOMAIN", "example.org"), rule("MATCH", "", "REJECT")];
  const engine = compileRules({ ...config, rules });
  const result = engine.test("example.org");
  assert.equal(result.priority, 2);
  assert.equal(result.node.id, "a");
  assert.equal(engine.test("unrelated.org").priority, 4);
  const fallback = compileRules({ ...config, defaultAction: { action: "PROXY", nodeId: "b" } });
  assert.equal(fallback.test("example.org").node.id, "b");
  assert.equal(fallback.test("example.org").rule, null);
});

test("reject malformed matches and missing enabled proxy references", () => {
  for (const [type, value] of [["DOMAIN", "https://example.org"], ["DOMAIN-SUFFIX", "a..b"],
    ["DOMAIN-KEYWORD", "*"], ["IP-CIDR", "127.1/8"], ["IP-CIDR", "255.0.0.0/33"],
    ["IP-CIDR6", "fd00::/129"], ["IP-CIDR6", "1.1.1.1/24"]]) {
    assert.throws(() => rule(type, value));
  }
  assert.throws(() => rule("MATCH", "", "PROXY", { nodeId: "missing" }));
});

test("Phase 1 migration persists v4 and keeps selection and mode", async () => {
  let data = { proxyConfig: { nodes: [node], selectedId: node.id, mode: "global" } };
  const storage = { get: async () => structuredClone(data), set: async next => { data = structuredClone(next); } };
  const migrated = await readConfig(storage);
  assert.equal(migrated.version, 4);
  assert.equal(migrated.mode, "global");
  assert.deepEqual(migrated.nodes, [node]);
  assert.equal(migrated.selectedId, node.id);
  assert.deepEqual(data.proxyConfig, migrated);
});

test("rule copy, toggle, ordering and node deletion preserve references across reload", async () => {
  let current = config;
  const send = (action, fields, id) => {
    current = applyAction(current, { action, ...fields }, () => id);
  };
  send("saveRule", { rule: rule("MATCH", "", "PROXY", { nodeId: "a" }) }, "rule-a");
  send("copyRule", { id: "rule-a" }, "copy");
  send("moveRule", { id: "copy", offset: -1 });
  send("toggleRule", { id: "rule-a" });
  send("setDefault", { policy: { action: "PROXY", nodeId: "a" } });
  assert.throws(() => send("deleteNode", { id: "a" }));
  send("deleteNode", { id: "a", replacementId: "b" });
  assert.equal(current.rules[0].nodeId, "b");
  assert.equal(current.defaultAction.nodeId, "b");
  const saved = await readConfig({ get: async () => ({ proxyConfig: structuredClone(current) }) });
  assert.deepEqual(saved, current);
  assert.deepEqual(saved.rules.map(rule => rule.id), ["copy", "rule-a"]);
  send("deleteNode", { id: "b", replacementId: null });
  assert.equal(current.defaultAction.action, "SYSTEM");
  assert.ok(current.rules.every(rule => rule.enabled === false && rule.nodeId === null));
  assert.throws(() => send("toggleRule", { id: "copy" }));
});

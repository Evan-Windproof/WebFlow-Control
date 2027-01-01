import assert from "node:assert/strict";
import { test } from "node:test";
import { validateNode } from "../core/validation.js";
import { isProxyFailure, proxyChain } from "../core/proxy.js";
import { applyAction, readConfig, writeConfig } from "../core/storage.js";

const sample = { name: " Office ", type: "http", host: "Proxy.Example", port: "8080" };
const empty = { version: 4, mappings: [], ui: { theme: "system", language: "system" }, mode: "system", selectedId: null, nodes: [], rules: [], defaultAction: { action: "SYSTEM", nodeId: null } };

test("normalize hostnames, IPv4, IPv6, and IDN", () => {
  assert.deepEqual(validateNode(sample), { name: "Office", type: "http", host: "proxy.example", port: 8080 });
  for (const [address, normalized] of [
    ["127.0.0.1", "127.0.0.1"], ["[2001:0db8::1]", "2001:db8::1"],
    ["::1", "::1"], ["bücher.example", "xn--bcher-kva.example"]
  ]) {
    assert.equal(validateNode({ ...sample, host: address }).host, normalized);
  }
});

test("reject malformed addresses, ports, names and types", () => {
  for (const host of ["", "https://proxy.example", "site/path", "site:3128", "a@b", "x..y",
    "127.1", "0177.0.0.1", "0x7f000001", "256.1.1.1", "[a::z]", "host.test?x", "a b", "a%2eb"]) {
    assert.throws(() => validateNode({ ...sample, host }), Error, host);
  }
  for (const port of [0, 65536, "1e3", "12.1", -1, "", "0x50", [80], true]) {
    assert.throws(() => validateNode({ ...sample, port }));
  }
  assert.equal(validateNode({ ...sample, port: 1 }).port, 1);
  assert.equal(validateNode({ ...sample, port: 65535 }).port, 65535);
  assert.throws(() => validateNode({ ...sample, type: "ftp" }));
  assert.throws(() => validateNode({ ...sample, name: "  " }));
});

test("node CRUD, default selection and explicit Global exit before deleting active node", () => {
  let config = applyAction(empty, { action: "saveNode", node: sample }, () => "one");
  assert.equal(config.selectedId, "one");
  assert.equal(config.mode, "system");
  config = applyAction(config, { action: "saveNode", node: sample }, () => "two");
  config = applyAction(config, { action: "saveNode", id: "two", node: { ...sample, name: "Home" } });
  assert.equal(config.nodes[1].name, "Home");
  config = applyAction(config, { action: "selectNode", id: "two" });
  assert.equal(config.selectedId, "two");
  config = applyAction(config, { action: "setMode", mode: "global" });
  assert.throws(() => applyAction(config, { action: "deleteNode", id: "two" }));
  config = applyAction(config, { action: "deleteNode", id: "one" });
  assert.equal(config.nodes.length, 1);
  config = applyAction(config, { action: "setMode", mode: "direct" });
  config = applyAction(config, { action: "deleteNode", id: "two" });
  assert.deepEqual(config, { ...empty, mode: "direct" });
  assert.throws(() => applyAction(config, { action: "setMode", mode: "global" }));
});

test("storage round trips and drops corrupt records", async () => {
  let data = {};
  const storage = { get: async () => structuredClone(data), set: async value => { data = structuredClone(value); } };
  assert.deepEqual(await readConfig(storage), empty);
  const config = applyAction(empty, { action: "saveNode", node: sample }, () => "one");
  await writeConfig(storage, config);
  assert.deepEqual(await readConfig(storage), config);
  data.proxyConfig.nodes.push({ id: "bad", ...sample, port: 0 });
  assert.deepEqual(await readConfig(storage), config);
});

test("Firefox proxy types describe the proxy transport and terminate the fallback list", () => {
  const node = validateNode(sample);
  assert.deepEqual(proxyChain(node), [{ type: "http", host: node.host, port: node.port }, null]);
  assert.deepEqual(proxyChain({ ...node, type: "https" }), [{ type: "https", host: node.host, port: node.port }, null]);
  assert.deepEqual(proxyChain({ ...node, type: "socks5" }), [
    { type: "socks", host: node.host, port: node.port, proxyDNS: true }, null
  ]);
});

test("identify connection errors on the selected proxy, ignoring cancellation and other endpoints", () => {
  const node = validateNode(sample);
  const [proxyInfo] = proxyChain(node);
  assert.ok(isProxyFailure(node, { proxyInfo, error: "NS_ERROR_PROXY_CONNECTION_REFUSED" }));
  assert.ok(!isProxyFailure(node, { proxyInfo, error: "NS_BINDING_ABORTED" }));
  assert.ok(!isProxyFailure(node, { proxyInfo: { ...proxyInfo, port: 443 }, error: "NS_ERROR_NET_TIMEOUT" }));
});

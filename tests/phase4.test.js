import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { exportConfig, importConfiguration } from "../core/configuration.js";
import { nativeHelper } from "../core/native-messaging.js";
import { compileRules } from "../core/rules.js";
import { normalize } from "../core/storage.js";
import { formatMessage, languageFor, messageKey } from "../ui/i18n.js";

const readCatalog = name => JSON.parse(readFileSync(new URL(`../_locales/${name}/messages.json`, import.meta.url), "utf8"));

test("three locales share keys and placeholder parameters, including reordered substitutions", () => {
  const en = readCatalog("en");
  for (const name of ["zh_CN", "zh_TW"]) {
    const catalog = readCatalog(name);
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(en).sort());
    for (const [key, english] of Object.entries(en)) {
      const translated = catalog[key];
      assert.ok(translated.message.trim(), key);
      assert.deepEqual(translated.placeholders, english.placeholders, key);
      const tokens = message => [...message.matchAll(/\$arg[1-9]\$/gi)].map(match => match[0].toLowerCase()).sort();
      assert.deepEqual(tokens(translated.message), tokens(english.message), key);
    }
    const sentence = catalog[messageKey("$1 of $2 entries")];
    assert.match(formatMessage(sentence, "", ["FIRST", "SECOND"]), /SECOND.*FIRST/);
  }
  assert.equal(languageFor("system", "zh-HK"), "zh-TW");
  assert.equal(languageFor("system", "zh-Hans"), "zh-CN");
  assert.equal(languageFor("en", "zh-TW"), "en");
  assert.equal(languageFor("system", "fr-FR"), "en");
  assert.equal(formatMessage(null, "Proxy $1", ["A"]), "Proxy A");
});

test("old configurations migrate to v4 with default language and retain referenced settings", () => {
  const node = { id: "node", name: "Office", type: "http", host: "127.0.0.1", port: 8080 };
  const rule = { id: "first", name: "Test", type: "DOMAIN", value: "example.test", enabled: true,
    action: "PROXY", nodeId: node.id };
  const map = { id: "map", name: "Local", domain: "local.test", ip: "::1", port: 8000, enabled: true };
  const mappedRule = { id: "second", name: "Local", type: "DOMAIN", value: map.domain, enabled: true,
    action: "MAP", nodeId: null, mappingId: map.id };
  for (const old of [
    { nodes: [node], selectedId: node.id, mode: "global" },
    { version: 2, nodes: [node], selectedId: node.id, mode: "rule", rules: [rule],
      defaultAction: { action: "REJECT", nodeId: null } },
    { version: 3, nodes: [node], selectedId: node.id, mode: "rule", rules: [rule, mappedRule],
      mappings: [map], defaultAction: { action: "PROXY", nodeId: node.id }, ui: { theme: "dark" } }
  ]) {
    const migrated = normalize(old);
    assert.equal(migrated.version, 4);
    assert.equal(migrated.mode, old.mode);
    for (const key of ["nodes", "rules", "mappings", "defaultAction"]) {
      if (old[key]) assert.deepEqual(migrated[key], old[key]);
    }
    assert.deepEqual(migrated.ui, { theme: old.ui?.theme ?? "system", language: "system" });
    const roundtrip = { ...migrated, ui: { ...migrated.ui, language: "zh-TW" } };
    assert.deepEqual(importConfiguration(migrated, JSON.stringify(exportConfig(roundtrip)), "replace"), roundtrip);
  }
});

test("indexed matcher preserves priority across keyword, suffix, exact and catch-all rules", () => {
  const rules = [
    { type: "DOMAIN-KEYWORD", value: "lab", action: "REJECT" },
    { type: "DOMAIN-SUFFIX", value: "example.test", action: "DIRECT" },
    { type: "DOMAIN", value: "ok.example.test", action: "SYSTEM" },
    { type: "MATCH", value: "", action: "REJECT" },
    { type: "DOMAIN", value: "elsewhere.test", action: "DIRECT" }
  ].map(rule => ({ ...rule, enabled: true }));
  const engine = compileRules({ rules, nodes: [] });
  assert.equal(engine.test("lab.example.test").priority, 1);
  assert.equal(engine.test("ok.example.test").priority, 2);
  assert.equal(engine.test("elsewhere.test").priority, 4);
});

test("mixed Helper versions remain disconnected before configuration or URLs are sent", async () => {
  const sent = [];
  for (const version of ["0.3.0", "2.0.0"]) {
    let onMessage;
    const bridge = nativeHelper({ connectNative: () => ({
      onMessage: { addListener: listener => { onMessage = listener; } },
      onDisconnect: { addListener() {} }, disconnect() {},
      postMessage: message => {
        sent.push(message.action);
        queueMicrotask(() => onMessage({ id: message.id, ok: true, version, port: 0 }));
      }
    }) });
    bridge.configure([]);
    await assert.rejects(bridge.control("start"), /helper_version_mismatch/);
    assert.equal(bridge.route(), null);
    assert.equal(bridge.state().version, version);
  }
  assert.deepEqual(sent, ["status", "status"]);
});

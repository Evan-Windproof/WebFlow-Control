import { performance } from "node:perf_hooks";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const compiler = process.argv[2] ? await import(pathToFileURL(resolve(process.argv[2]))) :
  await import("../core/rules.js");
const { compileRules } = compiler;
const rules = Array.from({ length: 5000 }, (_, i) => ({
  id: String(i), type: i % 3 === 0 ? "DOMAIN-SUFFIX" : "DOMAIN",
  value: `host-${i}.example.test`, name: `Host ${i}`, enabled: true, action: "DIRECT"
}));
rules.splice(2500, 0, { name: "Keyword", type: "DOMAIN-KEYWORD", value: "keyword", enabled: true, action: "REJECT" });
const compileStart = performance.now();
const engine = compileRules({ rules, nodes: [] });
const compileMs = performance.now() - compileStart;
const requests = Array.from({ length: 1000 }, (_, i) => {
  if (i % 4 === 0) return ["http://missing.test/", "SYSTEM"];
  if (i % 4 === 1) return ["http://keyword.example.test/", "REJECT"];
  if (i % 4 === 2) return [`http://sub.host-${4998 - 3 * i}.example.test/`, "DIRECT"];
  return [`https://host-${i * 5}.example.test/path`, "DIRECT"];
});
function run() {
  for (const [url, action] of requests) assert.equal(engine.matchRequest(url).action, action);
}
run();
const times = [];
for (let i = 0; i < 7; i++) {
  const start = performance.now();
  for (let repeat = 0; repeat < 10; repeat++) run();
  times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
console.log(JSON.stringify({ rules: rules.length, requestsPerSample: 10000, compileMs, medianMs: times[3] }));

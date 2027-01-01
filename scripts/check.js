import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
assert.equal(manifest.manifest_version, 3);
assert.equal(manifest.background.type, "module");
assert.ok(manifest.browser_specific_settings.gecko.id);
const pages = [manifest.action.default_popup, manifest.options_ui.page];
for (const path of [...pages, ...manifest.background.scripts,
  ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)]) {
  assert.ok(existsSync(path), `Missing manifest resource: ${path}`);
}
for (const page of pages) {
  const html = readFileSync(page, "utf8");
  for (const [, asset] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (asset.startsWith("https://")) continue;
    if (asset.startsWith("#")) {
      assert.ok(html.includes(`id="${asset.slice(1)}"`), `Missing page anchor: ${asset}`);
      continue;
    }
    assert.ok(existsSync(join(page.split("/")[0], asset)), `Missing page resource: ${asset}`);
  }
}

const directories = ["background", "core", "options", "popup", "ui", "tests", "scripts"];
const sources = directories.flatMap(dir => readdirSync(dir)
  .filter(file => file.endsWith(".js")).map(file => join(dir, file)));
for (const file of sources) {
  const check = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  assert.equal(check.status, 0, `Syntax check failed for ${file}`);
}
console.log(`Manifest and page resources verified. Syntax checked ${sources.length} JavaScript files.`);

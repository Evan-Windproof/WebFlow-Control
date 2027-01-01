import { HOST_ACCESS } from "../core/proxy.js";
import { exportConfig } from "../core/configuration.js";
import { diagnosticReport } from "../core/diagnostics.js";
import { filterLogs } from "../core/network-logs.js";
import { RULE_ACTIONS } from "../core/rules.js";
import { call } from "../ui/client.js";

const byId = id => document.getElementById(id);
const hostForm = byId("host-editor");
const connection = byId("connection-test");
const importForm = byId("config-import");
let state;
let editing = null;
let importPreview;
let records = [];

function report(id, text, failed = false) {
  const output = byId(id);
  output.textContent = text;
  output.classList.toggle("error", failed);
}

function download(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setChoices(select, choices) {
  const previous = select.value;
  select.replaceChildren(...choices.map(([value, label]) => new Option(label, value)));
  if (choices.some(([value]) => value === previous)) select.value = previous;
}

function editHost(mapping = {}, copy = false) {
  editing = copy ? null : mapping.id ?? null;
  byId("host-form-heading").textContent = copy ? "Copy mapping · choose a new domain" :
    editing ? "Edit mapping" : "Add a mapping";
  for (const key of ["name", "domain", "ip", "port"]) {
    hostForm.elements[key].value = key === "domain" && copy ? "" : mapping[key] ?? "";
  }
  hostForm.elements.enabled.checked = mapping.enabled ?? true;
  byId("host-cancel").hidden = !editing && !copy;
}

async function changeHost(action, fields) {
  try {
    renderTools(await call(action, fields));
    report("host-result", "Mapping settings saved.");
    return true;
  } catch (error) {
    report("host-result", error.message, true);
    return false;
  }
}

function renderHosts() {
  const list = byId("host-list");
  const focus = list.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  const search = byId("host-search").value.trim().toLowerCase();
  const items = (state?.config.mappings ?? []).filter(mapping =>
    [mapping.name, mapping.domain, mapping.ip].some(value => value.toLowerCase().includes(search)));
  list.replaceChildren();
  for (const mapping of items) {
    const row = document.createElement("li");
    const title = document.createElement("span");
    title.textContent = `${mapping.name} · ${mapping.domain}`;
    const detail = document.createElement("small");
    const target = mapping.ip.includes(":") ? `[${mapping.ip}]` : mapping.ip;
    detail.textContent = `${mapping.enabled ? "Enabled" : "Disabled"} · ${target}${mapping.port ? `:${mapping.port}` : " · Default port"}`;
    title.append(detail);
    const controls = document.createElement("div");
    controls.className = "actions";
    const entries = [
      ["Edit", () => { editHost(mapping); hostForm.elements.name.focus(); }],
      ["Copy", () => { editHost(mapping, true); hostForm.elements.domain.focus(); }],
      [mapping.enabled ? "Disable" : "Enable", () => changeHost("toggleMapping", { id: mapping.id })],
      ["Delete", () => window.confirm(`Delete “${mapping.name}”?`) && changeHost("deleteMapping", { id: mapping.id })]
    ];
    entries.forEach(([label, handler], index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.dataset.focus = `${mapping.id}:${index}`;
      button.setAttribute("aria-label", `${label} ${mapping.name}`);
      button.addEventListener("click", handler);
      controls.append(button);
    });
    row.append(title, controls);
    list.append(row);
  }
  if (focus) ([...list.querySelectorAll("button")].find(button => button.dataset.focus === focus)
    ?? byId("host-search")).focus();
  if (!items.length) {
    const empty = document.createElement("li");
    empty.textContent = search ? "No matching mappings." : "No mappings yet.";
    list.append(empty);
  }
}

export function renderTools(next) {
  state = next;
  document.documentElement.dataset.theme = state.config.ui.theme;
  byId("theme").value = state.config.ui.theme;
  byId("logging-enabled").checked = state.logging;
  setChoices(connection.elements.profile, [["", "Choose a path"],
    ...state.config.nodes.map(node => [`node:${node.id}`, `${node.name} · ${node.type.toUpperCase()}`]),
    ...state.config.mappings.filter(mapping => mapping.enabled).map(mapping =>
      [`map:${mapping.id}`, `${mapping.name} · MAP`])]);
  const logNodes = new Map([...records.filter(record => record.nodeId).map(record => [record.nodeId, record.node]),
    ...state.config.nodes.map(node => [node.id, node.name])]);
  setChoices(byId("log-node"), [["", "All nodes"], ...logNodes]);
  if (editing && !state.config.mappings.some(mapping => mapping.id === editing)) editHost();
  renderHosts();
}

hostForm.addEventListener("submit", async event => {
  event.preventDefault();
  const mapping = { ...Object.fromEntries(new FormData(hostForm)), enabled: hostForm.elements.enabled.checked };
  if (await changeHost("saveMapping", { id: editing, mapping })) {
    editHost();
    hostForm.elements.name.focus();
  }
});
byId("host-search").addEventListener("input", renderHosts);
byId("host-cancel").addEventListener("click", () => { editHost(); hostForm.elements.name.focus(); });

async function runWithNative(action, fields) {
  // Prompt from the original click handler so Firefox preserves the user gesture.
  if (!await browser.permissions.request({ permissions: ["nativeMessaging"] })) {
    throw new Error("Native messaging permission was declined.");
  }
  return call(action, fields);
}

connection.addEventListener("submit", async event => {
  event.preventDefault();
  const profile = connection.elements.profile.value;
  const separator = profile.indexOf(":");
  const target = connection.elements.target.value;
  const button = connection.querySelector("button");
  button.disabled = true;
  report("connection-result", "Running test…");
  try {
    const result = await runWithNative("testConnection", { id: profile.slice(separator + 1), kind: profile.slice(0, separator), target });
    const verdict = result.ok ? `Connected · HTTP ${result.status}` : `Failed · ${result.error}`;
    report("connection-result", `${verdict} · ${result.type.toUpperCase()} · ${result.elapsedMs} ms\n${new Date(result.time).toLocaleString()}`, !result.ok);
  } catch (error) { report("connection-result", error.message, true); }
  finally { button.disabled = false; }
});

function filtered() {
  return filterLogs(records, { search: byId("log-query").value, action: byId("log-action").value,
    nodeId: byId("log-node").value });
}
function renderLogs() {
  const matches = filtered();
  byId("log-list").replaceChildren(...matches.map(entry => {
    const line = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = `${entry.host} · ${entry.action}`;
    const detail = document.createElement("small");
    detail.textContent = [new Date(entry.time).toLocaleTimeString(), entry.protocol, entry.rule,
      entry.node, entry.mapping && `${entry.mapping} port ${entry.targetPort}`, entry.status, entry.httpStatus,
      entry.error].filter(Boolean).join(" · ");
    line.append(title, detail);
    return line;
  }));
  report("logs-result", `${matches.length} of ${records.length} entries`);
}
async function logAction(action, fields) {
  try {
    const result = await call(action, fields);
    records = result.records;
    byId("logging-enabled").checked = result.enabled;
    if (state) renderTools({ ...state, logging: result.enabled });
    renderLogs();
  } catch (error) { report("logs-result", error.message, true); }
}
setChoices(byId("log-action"), [["", "All actions"], ...RULE_ACTIONS.map(action => [action, action])]);
byId("log-query").addEventListener("input", renderLogs);
for (const id of ["log-action", "log-node"]) byId(id).addEventListener("change", renderLogs);
byId("logs-refresh").addEventListener("click", () => logAction("getLogs"));
byId("logs-clear").addEventListener("click", () => logAction("clearLogs"));
byId("logs-export").addEventListener("click", () => download("webflow-network-logs.json", filtered()));
byId("logging-enabled").addEventListener("change", async event => {
  const input = event.target;
  const enabled = input.checked;
  input.disabled = true;
  try {
    if (enabled && !await browser.permissions.request(HOST_ACCESS)) {
      input.checked = false;
      report("logs-result", "Site access is required to observe requests.", true);
      return;
    }
    await logAction("setLogging", { enabled });
  } catch (error) {
    input.checked = state?.logging ?? false;
    report("logs-result", error.message, true);
  } finally {
    input.disabled = false;
  }
});

function resetPreview() {
  importPreview = null;
  byId("confirm-import").disabled = true;
}
importForm.addEventListener("change", resetPreview);
importForm.addEventListener("submit", async event => {
  event.preventDefault();
  resetPreview();
  try {
    const file = importForm.elements.file.files[0];
    const strategy = importForm.elements.strategy.value;
    if (!file || file.size > 1024 * 1024) throw new Error("Choose a JSON file up to 1 MiB.");
    const text = await file.text();
    const preview = await call("previewImport", { text, strategy });
    if (file !== importForm.elements.file.files[0] || strategy !== importForm.elements.strategy.value) return;
    importPreview = { text, strategy };
    byId("confirm-import").disabled = false;
    report("config-result", `${strategy === "merge" ? "Merge" : "Replace"} → ${preview.nodes} nodes, ${preview.rules} rules, ${preview.mappings} mappings\nMode after import: ${preview.mode}`);
  } catch (error) { report("config-result", error.message, true); }
});
byId("confirm-import").addEventListener("click", async () => {
  if (!importPreview) return;
  const fields = importPreview;
  resetPreview();
  try {
    renderTools(await call("importConfig", fields));
    report("config-result", "Configuration imported.");
  } catch (error) { report("config-result", error.message, true); }
});
byId("config-export").addEventListener("click", async () => {
  try { download("webflow-config.json", exportConfig((await call("getState")).config)); }
  catch (error) { report("config-result", error.message, true); }
});
byId("theme").addEventListener("change", async event => {
  try { renderTools(await call("setTheme", { theme: event.target.value })); }
  catch (error) { report("config-result", error.message, true); }
});

async function diagnostics() {
  const next = await call("getState");
  renderTools(next);
  const info = await browser.runtime.getBrowserInfo();
  const data = diagnosticReport(next, info, browser.runtime.getManifest().version);
  byId("diagnostic-report").replaceChildren(...Object.entries(data).flatMap(([key, value]) => {
    const term = document.createElement("dt");
    term.textContent = key.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`);
    const description = document.createElement("dd");
    description.textContent = String(value ?? "—");
    return [term, description];
  }));
  return data;
}

for (const button of document.querySelectorAll("[data-helper]")) {
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const result = await runWithNative("helper", { command: button.dataset.helper });
      report("helper-result", `Helper ${result.version} · ${result.running ? "Running" : "Stopped"} · ${result.synchronized ? "Synchronized" : "Not synchronized"}`);
    } catch (error) {
      report("helper-result", error.message, true);
    } finally {
      void diagnostics().catch(() => {});
      button.disabled = false;
    }
  });
}
byId("run-diagnostics").addEventListener("click", () =>
  diagnostics().catch(error => report("helper-result", error.message, true)));
byId("export-diagnostics").addEventListener("click", () => diagnostics()
  .then(data => download("webflow-diagnostics.json", data))
  .catch(error => report("helper-result", error.message, true)));
void logAction("getLogs");

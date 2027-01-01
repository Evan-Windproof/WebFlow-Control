import { compileRules, RULE_ACTIONS, RULE_TYPES } from "../core/rules.js";
import { call } from "../ui/client.js";

const editor = document.getElementById("rule-editor");
const defaults = document.getElementById("rule-default");
const list = document.getElementById("rule-list");
const search = document.getElementById("rule-search");
const feedback = document.getElementById("rules-feedback");
const cancel = document.getElementById("rule-cancel");
let config;
let editing = null;
let pending = false;

function options(select, choices, selected) {
  select.replaceChildren(...choices.map(([value, label]) => new Option(label, value)));
  select.value = selected;
}

function syncForm(form) {
  const { type, value, action, nodeId, mappingId } = form.elements;
  if (type) value.disabled = type.value === "MATCH";
  if (mappingId) mappingId.disabled = action.value !== "MAP";
  nodeId.disabled = action.value !== "PROXY";
}

function setEditor(rule) {
  editing = rule?.id ?? null;
  editor.elements.name.value = rule?.name ?? "";
  editor.elements.type.value = rule?.type ?? "DOMAIN";
  editor.elements.value.value = rule?.value ?? "";
  editor.elements.action.value = rule?.action ?? "SYSTEM";
  editor.elements.nodeId.value = rule?.nodeId ?? "";
  editor.elements.mappingId.value = rule?.mappingId ?? "";
  editor.elements.enabled.checked = rule?.enabled ?? true;
  document.getElementById("rule-form-heading").textContent = rule ? "Edit rule" : "Add a rule";
  cancel.hidden = !rule;
  syncForm(editor);
}

function renderRules() {
  if (!config) return;
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const query = search.value.trim().toLowerCase();
  const rows = config.rules.flatMap((rule, index) => {
    const node = config.nodes.find(node => node.id === rule.nodeId);
    const mapping = config.mappings.find(entry => entry.id === rule.mappingId);
    const text = [rule.name, rule.type, rule.value, rule.action, node?.name, mapping?.name].join(" ");
    if (!text.toLowerCase().includes(query)) return [];
    const row = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = `${index + 1}. ${rule.name}`;
    const meta = document.createElement("div");
    meta.className = "rule-meta";
    const badge = document.createElement("span");
    badge.className = "action-label";
    badge.dataset.action = rule.action;
    badge.textContent = rule.action;
    const description = document.createElement("small");
    description.textContent = [rule.enabled ? "Enabled" : "Disabled", rule.type,
      rule.value, mapping?.name, rule.action === "PROXY" ? node?.name ?? "No node" : ""].filter(Boolean).join(" · ");
    meta.append(badge, description);
    const controls = document.createElement("div");
    controls.className = "actions";
    function control(label, key, handler, disabled = false) {
      const button = document.createElement("button");
      button.textContent = label;
      button.setAttribute("aria-label", `${label} ${rule.name}`);
      button.dataset.key = `${rule.id}:${key}`;
      button.disabled = disabled;
      button.addEventListener("click", handler);
      controls.append(button);
    }
    control("Edit", "edit", () => { setEditor(rule); editor.elements.name.focus(); });
    control("Copy", "copy", () => void update("copyRule", { id: rule.id }));
    control(rule.enabled ? "Disable" : "Enable", "toggle", () => void update("toggleRule", { id: rule.id }));
    control("Move up", "up", () => void update("moveRule", { id: rule.id, offset: -1 }), index === 0);
    control("Move down", "down", () => void update("moveRule", { id: rule.id, offset: 1 }), index === config.rules.length - 1);
    control("Delete", "delete", () => {
      if (window.confirm(`Delete “${rule.name}”?`)) void update("deleteRule", { id: rule.id });
    });
    row.append(name, meta, controls);
    return [row];
  });
  list.replaceChildren(...rows);
  if (focused) {
    const target = [...list.querySelectorAll("button:not(:disabled)")].find(button => button.dataset.key === focused);
    (target ?? search).focus();
  }
  const empty = document.getElementById("rules-empty");
  empty.hidden = rows.length > 0;
  empty.textContent = query ? "No rules match your search." : "No rules yet.";
}

export function renderRuleSettings(next) {
  const defaultChanged = !config || config.defaultAction.action !== next.defaultAction.action ||
    config.defaultAction.nodeId !== next.defaultAction.nodeId;
  config = next;
  const nodeOptions = [["", "Choose a node"], ...config.nodes.map(node => [node.id, node.name])];
  options(editor.elements.nodeId, nodeOptions, editor.elements.nodeId.value);
  options(editor.elements.mappingId, [["", "Choose a mapping"], ...config.mappings.map(entry =>
    [entry.id, `${entry.name} · ${entry.domain}`])], editor.elements.mappingId.value);
  options(defaults.elements.nodeId, nodeOptions, defaultChanged ? config.defaultAction.nodeId ?? "" : defaults.elements.nodeId.value);
  if (defaultChanged) defaults.elements.action.value = config.defaultAction.action;
  if (editing && !config.rules.some(rule => rule.id === editing)) setEditor(null);
  syncForm(editor);
  syncForm(defaults);
  renderRules();
}

async function update(action, fields) {
  if (pending || !config) return false;
  pending = true;
  try {
    renderRuleSettings((await call(action, fields)).config);
    feedback.textContent = "Rules updated.";
    feedback.classList.remove("error");
    return true;
  } catch (error) {
    feedback.textContent = error.message;
    feedback.classList.add("error");
    return false;
  } finally {
    pending = false;
  }
}

options(editor.elements.type, RULE_TYPES.map(value => [value, value]), "DOMAIN");
for (const form of [editor, defaults]) {
  options(form.elements.action, RULE_ACTIONS.filter(action => form === editor || action !== "MAP").map(value => [value, value]), "SYSTEM");
  form.addEventListener("change", () => syncForm(form));
}
editor.addEventListener("submit", async event => {
  event.preventDefault();
  const rule = { ...Object.fromEntries(new FormData(editor)), enabled: editor.elements.enabled.checked };
  if (await update("saveRule", { id: editing, rule })) {
    setEditor(null);
    editor.elements.name.focus();
  }
});
defaults.addEventListener("submit", event => {
  event.preventDefault();
  // The message's action field identifies the command, so send the policy separately.
  void update("setDefault", { policy: Object.fromEntries(new FormData(defaults)) });
});
cancel.addEventListener("click", () => { setEditor(null); editor.elements.name.focus(); });
search.addEventListener("input", renderRules);
document.getElementById("rule-tester").addEventListener("submit", async event => {
  event.preventDefault();
  const output = document.getElementById("tester-result");
  try {
    if (!config) throw new Error("Rules are unavailable.");
    const target = event.currentTarget.elements.target.value;
    const state = await call("getState");
    const result = compileRules(state.config).test(target);
    const fallbackPort = /^(https|wss):/i.test(target) ? 443 : 80;
    const route = result.mapping ? [
      `Mapping: ${result.mapping.name}`,
      `Target IP: ${result.mapping.ip}`,
      `Target port: ${result.mapping.port ?? (target.includes("://") ? fallbackPort : "80 HTTP / 443 HTTPS")}`,
      `Helper: ${state.helper.running ? "Running" : "Stopped"} · ${state.helper.synchronized ? "Synced" : "Unsynced"}`,
      `Path: ${result.mapping.enabled && state.helper.running && state.helper.synchronized
        ? "Local Helper → mapped IP" : "Blocked while mapping or Helper is unavailable"}`
    ] : [];
    output.textContent = [
      `Normalized target: ${result.host}`,
      result.rule ? `Rule: ${result.rule.name} · Priority ${result.priority}` : "Matched the default action.",
      `Action: ${result.action}${result.node ? ` · ${result.node.name}` : ""}`, ...route
    ].join("\n");
    output.classList.remove("error");
  } catch (error) {
    output.textContent = error.message;
    output.classList.add("error");
  }
});

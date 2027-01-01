import { t, localizeError } from "../ui/i18n.js";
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
  document.getElementById("rule-form-heading").textContent = rule ? t("Edit rule") : t("Add a rule");
  cancel.hidden = !rule;
  syncForm(editor);
}

function renderRules() {
  if (!config) return;
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  const query = search.value.trim().toLowerCase();
  const nodesById = new Map(config.nodes.map(node => [node.id, node]));
  const mappingsById = new Map(config.mappings.map(mapping => [mapping.id, mapping]));
  const rows = config.rules.flatMap((rule, index) => {
    const node = nodesById.get(rule.nodeId);
    const mapping = mappingsById.get(rule.mappingId);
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
    description.textContent = [rule.enabled ? t("Enabled") : t("Disabled"), rule.type,
      rule.value, mapping?.name, rule.action === "PROXY" ? node?.name ?? t("No node") : ""].filter(Boolean).join(" · ");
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
    control(t("Edit"), "edit", () => { setEditor(rule); editor.elements.name.focus(); });
    control(t("Copy"), "copy", () => void update("copyRule", { id: rule.id }));
    control(rule.enabled ? t("Disable") : t("Enable"), "toggle", () => void update("toggleRule", { id: rule.id }));
    control(t("Move up"), "up", () => void update("moveRule", { id: rule.id, offset: -1 }), index === 0);
    control(t("Move down"), "down", () => void update("moveRule", { id: rule.id, offset: 1 }), index === config.rules.length - 1);
    control(t("Delete"), "delete", () => {
      if (window.confirm(t("Delete “$1”?", rule.name))) void update("deleteRule", { id: rule.id });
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
  empty.textContent = query ? t("No rules match your search.") : t("No rules yet.");
}

export function renderRuleSettings(next) {
  const defaultChanged = !config || config.defaultAction.action !== next.defaultAction.action ||
    config.defaultAction.nodeId !== next.defaultAction.nodeId;
  config = next;
  const nodeOptions = [["", t("Choose a node")], ...config.nodes.map(node => [node.id, node.name])];
  options(editor.elements.nodeId, nodeOptions, editor.elements.nodeId.value);
  options(editor.elements.mappingId, [["", t("Choose a mapping")], ...config.mappings.map(entry =>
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
    feedback.textContent = t("Rules updated.");
    feedback.classList.remove("error");
    return true;
  } catch (error) {
    feedback.textContent = localizeError(error);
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
      t("Mapping: $1", result.mapping.name),
      t("Target IP: $1", result.mapping.ip),
      t("Target port: $1", result.mapping.port ?? (target.includes("://") ? fallbackPort : "80 HTTP / 443 HTTPS")),
      t("Helper: $1 · $2", state.helper.running ? t("Running") : t("Stopped"), state.helper.synchronized ? t("Synced") : t("Unsynced")),
      t("Path: $1", result.mapping.enabled && state.helper.running && state.helper.synchronized
        ? t("Local Helper → mapped IP") : t("Blocked while mapping or Helper is unavailable"))
    ] : [];
    output.textContent = [
      t("Normalized target: $1", result.host),
      result.rule ? t("Rule: $1 · Priority $2", result.rule.name, result.priority) : t("Matched the default action."),
      t("Action: $1$2", result.action, result.node ? ` · ${result.node.name}` : ""), ...route
    ].join("\n");
    output.classList.remove("error");
  } catch (error) {
    output.textContent = localizeError(error);
    output.classList.add("error");
  }
});

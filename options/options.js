import { t, localizeError, reloadOnLanguageChange } from "../ui/i18n.js";
import { renderTools } from "./phase3-ui.js";
import { renderRuleSettings } from "./rules-ui.js";
import { call, endpoint } from "../ui/client.js";

const form = document.getElementById("editor");
const fields = document.getElementById("fields");
const nodes = document.getElementById("nodes");
const list = document.getElementById("list");
const feedback = document.getElementById("feedback");
const heading = document.getElementById("form-heading");
const save = document.getElementById("save");
const cancel = document.getElementById("cancel");
const inputs = form.elements;
let editing = null;
let busy = false;
let state;

function notify(message, failed = false) {
  feedback.textContent = message;
  feedback.classList.toggle("error", failed);
}

function setEditor(node) {
  editing = node?.id ?? null;
  inputs.name.value = node?.name ?? "";
  inputs.type.value = node?.type ?? "http";
  inputs.port.value = node?.port ?? "";
  inputs.host.value = node?.host ?? "";
  heading.textContent = node ? t("Edit node") : t("Add a node");
  save.textContent = node ? t("Save changes") : t("Add node");
  cancel.hidden = !node;
}

function button(text, name, action) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = text;
  element.setAttribute("aria-label", `${text} ${name}`);
  element.addEventListener("click", action);
  return element;
}

async function deletion(node) {
  const { config } = state;
  const count = config.rules.filter(rule => rule.nodeId === node.id).length;
  const usedByDefault = config.defaultAction.nodeId === node.id;
  const dialog = document.getElementById("node-delete-dialog");
  const select = document.getElementById("node-replacement");
  select.closest("label").hidden = !count && !usedByDefault;
  document.getElementById("node-delete-note").textContent =
    count || usedByDefault ? t("“$1” is used by $2 rule(s)$3.", node.name, count, usedByDefault ? t(" and the default action") : "") : t("Delete “$1”?", node.name);
  select.replaceChildren(new Option(usedByDefault ? t("Disable affected rules and reset default to System") :
    t("Disable affected rules"), ""), ...config.nodes.filter(other => other.id !== node.id)
    .map(other => new Option(t("Rebind to $1", other.name), other.id)));
  dialog.returnValue = "cancel";
  const closed = new Promise(resolve => dialog.addEventListener("close", resolve, { once: true }));
  dialog.showModal();
  await closed;
  return dialog.returnValue === "delete" ? { replacementId: select.value || null } : null;
}

function render() {
  const { config } = state;
  renderRuleSettings(config);
  renderTools(state);
  nodes.disabled = busy;
  fields.disabled = busy;
  document.getElementById("empty").hidden = config.nodes.length > 0;
  const focusedId = list.contains(document.activeElement) ? document.activeElement.dataset.focus : null;
  list.replaceChildren();
  for (const node of config.nodes) {
    const row = document.createElement("li");
    const label = document.createElement("label");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "default-node";
    radio.dataset.focus = node.id;
    radio.checked = config.selectedId === node.id;
    radio.addEventListener("change", () => void update("selectNode", { id: node.id }, t("Default node selected."), node.id));
    const name = document.createElement("span");
    name.textContent = node.name;
    const address = document.createElement("small");
    address.textContent = endpoint(node);
    name.append(address);
    label.append(radio, name);

    const actions = document.createElement("div");
    actions.className = "actions";
    const edit = button(t("Edit"), node.name, () => {
      setEditor(node);
      inputs.name.focus();
    });
    edit.dataset.focus = `edit-${node.id}`;
    const remove = button(t("Delete"), node.name, async () => {
      const choice = await deletion(node);
      if (!choice) return;
      if (await update("deleteNode", { id: node.id, ...choice }, t("Node deleted."))) {
        if (editing === node.id) setEditor(null);
        inputs.name.focus();
      } else {
        [...list.querySelectorAll("button")].find(item => item.dataset.focus === `delete-${node.id}`)?.focus();
      }
    });
    remove.dataset.focus = `delete-${node.id}`;
    actions.append(edit, remove);
    row.append(label, actions);
    list.append(row);
  }
  if (focusedId) restoreFocus(focusedId);
}

function restoreFocus(id) {
  [...list.querySelectorAll("[data-focus]")].find(item => item.dataset.focus === id)?.focus();
}

async function update(action, values, message, focusId) {
  if (busy) return false;
  busy = true;
  fields.disabled = true;
  nodes.disabled = true;
  let success = false;
  try {
    state = await call(action, values);
    notify(message);
    success = true;
  } catch (error) {
    notify(localizeError(error), true);
  } finally {
    busy = false;
    render();
    if (focusId) restoreFocus(focusId);
  }
  return success;
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const node = Object.fromEntries(new FormData(form));
  if (await update("saveNode", { id: editing, node }, editing ? t("Changes saved.") : t("Node added."))) {
    setEditor(null);
  }
  inputs.name.focus();
});
cancel.addEventListener("click", () => {
  const focusId = `edit-${editing}`;
  setEditor(null);
  restoreFocus(focusId);
});
reloadOnLanguageChange();
document.getElementById("version").textContent = browser.runtime.getManifest().version;
try {
  state = await call("getState");
  render();
} catch (error) {
  notify(localizeError(error), true);
}
browser.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || !changes.proxyConfig || busy) return;
  try {
    const next = await call("getState");
    if (!busy) {
      state = next;
      render();
    }
  } catch (error) {
    notify(localizeError(error), true);
  }
});

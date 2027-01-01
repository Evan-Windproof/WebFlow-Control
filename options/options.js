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
  heading.textContent = node ? "Edit node" : "Add a node";
  save.textContent = node ? "Save changes" : "Add node";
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

function render() {
  const { config } = state;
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
    radio.addEventListener("change", () => void update("selectNode", { id: node.id }, "Default node selected.", node.id));
    const name = document.createElement("span");
    name.textContent = node.name;
    const address = document.createElement("small");
    address.textContent = endpoint(node);
    name.append(address);
    label.append(radio, name);

    const actions = document.createElement("div");
    actions.className = "actions";
    const edit = button("Edit", node.name, () => {
      setEditor(node);
      inputs.name.focus();
    });
    edit.dataset.focus = `edit-${node.id}`;
    const remove = button("Delete", node.name, async () => {
      if (!window.confirm(`Delete “${node.name}”?`)) return;
      if (await update("deleteNode", { id: node.id }, "Node deleted.")) {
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
    notify(error.message, true);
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
  if (await update("saveNode", { id: editing, node }, editing ? "Changes saved." : "Node added.")) {
    setEditor(null);
  }
  inputs.name.focus();
});
cancel.addEventListener("click", () => {
  const focusId = `edit-${editing}`;
  setEditor(null);
  restoreFocus(focusId);
});
document.getElementById("version").textContent = browser.runtime.getManifest().version;
try {
  state = await call("getState");
  render();
} catch (error) {
  notify(error.message, true);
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
    notify(error.message, true);
  }
});

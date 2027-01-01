import { HOST_ACCESS } from "../core/proxy.js";
import { call, endpoint, modeNames } from "../ui/client.js";

const buttons = [...document.querySelectorAll("[data-mode]")];
const status = document.getElementById("status");
const detail = document.getElementById("detail");
const error = document.getElementById("error");
let state;
let busy = false;

function showError(message = "") {
  error.textContent = message;
  error.hidden = !message;
}

function render() {
  const { config, access, effective, settingsIssue, issue, helper, logging } = state;
  document.documentElement.dataset.theme = config.ui.theme;
  const enabled = config.rules.filter(item => item.enabled).length;
  const mappings = config.mappings.filter(item => item.enabled).length;
  document.getElementById("features").textContent =
    `${enabled} rules · ${mappings} mappings · Helper ${helper.running ? "running" : helper.connection} · Logs ${logging ? "on" : "off"}`;
  const node = config.nodes.find(entry => entry.id === config.selectedId);
  let detailText = "";
  if (settingsIssue) detailText = settingsIssue;
  else if (!access.proxy) detailText = "Proxy permission is unavailable.";
  else if (access.level === "controlled_by_other_extensions") detailText = "Another extension controls browser proxy settings.";
  else if (access.level === "not_controllable") detailText = "Browser policy prevents proxy control.";
  else if (access.level === "unavailable") detailText = "Browser proxy control could not be checked.";
  else if (config.mode === "direct" && !access.privateAllowed) {
    detailText = "Allow this extension in private windows in about:addons, then select Direct again.";
  } else if (["rule", "global"].includes(config.mode) && !access.hosts) {
    detailText = "Select the mode and grant access to all sites.";
  } else if (config.mode === "global" && !node) detailText = "Select a node in Settings.";
  else if (config.mode === "rule" && !access.blocking) detailText = "Request blocking permission is unavailable.";
  else if (issue === "mapping_unavailable") detailText = "A mapped request was blocked because its mapping or Helper is unavailable.";
  else if (issue === "mapping_connection") detailText = "A request through the mapping Helper failed.";
  else if (issue === "rule") detailText = "Firefox reported a proxy routing error.";
  else if (issue === "connection") detailText = "A request through this proxy failed. Select the mode again to retry and clear this status.";
  else if (effective !== config.mode) detailText = "Select the mode again to request control.";

  status.textContent = {
    system: "Browser proxy settings in use",
    direct: "Direct mode applied",
    global: "Global routing enabled",
    rule: "Rule routing and blocking enabled",
    unknown: "Effective settings unconfirmed"
  }[effective];
  status.dataset.tone = detailText ? "warning" : "normal";
  document.getElementById("mode").textContent = modeNames[config.mode];
  document.getElementById("node").textContent = config.mode === "rule" ? "By rule" : node ? `${node.name} · ${endpoint(node)}` : "None";
  document.getElementById("scope").textContent = access.privateAllowed
    ? "Private window access allowed"
    : "Private window access off";
  detail.textContent = detailText;
  buttons.forEach(button => {
    button.disabled = busy;
    button.setAttribute("aria-pressed", String(button.dataset.mode === config.mode));
  });
}

async function refresh() {
  if (busy) return;
  try {
    const next = await call("getState");
    if (!busy) {
      state = next;
      render();
    }
  } catch (failure) {
    if (!busy) showError(failure.message);
  }
}

for (const button of buttons) {
  button.addEventListener("click", async () => {
    const mode = button.dataset.mode;
    if (mode === "global" && !state.config.selectedId) {
      showError("Add or select a proxy node in Settings first.");
      return;
    }
    busy = true;
    render();
    showError();
    try {
      if (["global", "rule"].includes(mode) && !state.access.hosts) {
        await browser.permissions.request(HOST_ACCESS);
      }
      state = await call("setMode", { mode });
    } catch (failure) {
      showError(failure.message);
    } finally {
      busy = false;
      render();
    }
  });
}
document.getElementById("settings").addEventListener("click", async () => {
  try {
    await browser.runtime.openOptionsPage();
    window.close();
  } catch (failure) {
    showError(failure.message);
  }
});
await refresh();
setInterval(refresh, 2000);

import { t, localizeError, statusLabel, reloadOnLanguageChange } from "../ui/i18n.js";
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
    t("$1 rules · $2 mappings · Helper $3 · Logs $4", enabled, mappings, helper.running ? t("Running") : statusLabel(helper.connection), logging ? t("On") : t("Off"));
  const node = config.nodes.find(entry => entry.id === config.selectedId);
  let detailText = "";
  if (settingsIssue) detailText = t(settingsIssue);
  else if (!access.proxy) detailText = t("Proxy permission is unavailable.");
  else if (access.level === "controlled_by_other_extensions") detailText = t("Another extension controls browser proxy settings.");
  else if (access.level === "not_controllable") detailText = t("Browser policy prevents proxy control.");
  else if (access.level === "unavailable") detailText = t("Browser proxy control could not be checked.");
  else if (config.mode === "direct" && !access.privateAllowed) {
    detailText = t("Allow this extension in private windows in about:addons, then select Direct again.");
  } else if (["rule", "global"].includes(config.mode) && !access.hosts) {
    detailText = t("Select the mode and grant access to all sites.");
  } else if (config.mode === "global" && !node) detailText = t("Select a node in Settings.");
  else if (config.mode === "rule" && !access.blocking) detailText = t("Request blocking permission is unavailable.");
  else if (issue === "mapping_unavailable") detailText = t("A mapped request was blocked because its mapping or Helper is unavailable.");
  else if (issue === "mapping_connection") detailText = t("A request through the mapping Helper failed.");
  else if (issue === "rule") detailText = t("Firefox reported a proxy routing error.");
  else if (issue === "connection") detailText = t("A request through this proxy failed. Select the mode again to retry and clear this status.");
  else if (effective !== config.mode) detailText = t("Select the mode again to request control.");

  status.textContent = {
    system: t("Browser proxy settings in use"),
    direct: t("Direct mode applied"),
    global: t("Global routing enabled"),
    rule: t("Rule routing and blocking enabled"),
    unknown: t("Effective settings unconfirmed")
  }[effective];
  status.dataset.tone = detailText ? "warning" : "normal";
  document.getElementById("mode").textContent = modeNames[config.mode];
  document.getElementById("node").textContent = config.mode === "rule" ? t("By rule") : node ? `${node.name} · ${endpoint(node)}` : t("None");
  document.getElementById("scope").textContent = access.privateAllowed
    ? t("Private window access allowed")
    : t("Private window access off");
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
    if (!busy) showError(localizeError(failure));
  }
}

for (const button of buttons) {
  button.addEventListener("click", async () => {
    const mode = button.dataset.mode;
    if (mode === "global" && !state.config.selectedId) {
      showError(t("Add or select a proxy node in Settings first."));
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
      showError(localizeError(failure));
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
    showError(localizeError(failure));
  }
});
reloadOnLanguageChange();
await refresh();
setInterval(refresh, 2000);

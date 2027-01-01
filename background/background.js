import { ALL_URLS, HOST_ACCESS, canControl, isProxyFailure, proxyChain } from "../core/proxy.js";
import { applyAction, readConfig, selectedNode, writeConfig } from "../core/storage.js";

const settings = browser.proxy?.settings;
const local = browser.storage.local;
const session = browser.storage.session;
const errorKey = "proxyIssue";
let config;
let settingsIssue;
let pending = Promise.resolve();

function enqueue(operation) {
  const work = pending.then(operation);
  pending = work.catch(() => {});
  return work;
}

async function access() {
  const [proxy, hosts, privateAllowed] = await Promise.all([
    browser.permissions.contains({ permissions: ["proxy"] }),
    browser.permissions.contains(HOST_ACCESS),
    browser.extension.isAllowedIncognitoAccess()
  ]);
  let level = "unavailable";
  let browserMode = null;
  if (proxy && settings) {
    try {
      const current = await settings.get({});
      level = current.levelOfControl;
      browserMode = current.value.proxyType;
    } catch {
      // Keep permission and settings availability separate in the UI.
    }
  }
  return { proxy, hosts, privateAllowed, level, browserMode };
}

async function syncSettings() {
  settingsIssue = null;
  try {
    if (!settings) return;
    if (config.mode !== "direct") {
      await settings.clear({});
      return;
    }
    const state = await access();
    if (state.privateAllowed && canControl(state.level)) {
      const applied = await settings.set({ value: { proxyType: "none" } });
      if (!applied) settingsIssue = "Firefox did not apply the Direct setting.";
    }
  } catch {
    settingsIssue = "The browser rejected the proxy settings change.";
  }
}

function effectiveMode(state) {
  if (config.mode === "system") {
    return state.level === "controlled_by_this_extension" || settingsIssue ? "unknown" : "system";
  }
  if (config.mode === "direct" && state.level === "controlled_by_this_extension" &&
      state.browserMode === "none" && state.privateAllowed) return "direct";
  if (config.mode === "global" && state.proxy && state.hosts && canControl(state.level) &&
      !settingsIssue && selectedNode(config)) return "global";
  return state.level === "controlled_by_this_extension" || settingsIssue ? "unknown" : "system";
}

async function snapshot() {
  const state = await access();
  const effective = effectiveMode(state);
  const issue = (await session.get(errorKey))[errorKey] ?? null;
  return { config, access: state, effective, settingsIssue, issue };
}

const ready = enqueue(async () => {
  config = await readConfig(local);
  await syncSettings();
});

browser.proxy?.onRequest.addListener(async () => {
  try {
    await ready;
    await pending;
    if (config.mode !== "global") return undefined;
    const state = await access();
    if (effectiveMode(state) !== "global") return undefined;
    return proxyChain(selectedNode(config));
  } catch {
    void reportIssue("rule");
    return undefined;
  }
}, ALL_URLS);

function reportIssue(kind, failure) {
  return enqueue(async () => {
    await ready;
    const node = selectedNode(config);
    if (config.mode !== "global" || !node || (failure && !isProxyFailure(node, failure))) return;
    const current = (await session.get(errorKey))[errorKey];
    if (current !== kind) await session.set({ [errorKey]: kind });
  }).catch(() => {});
}

browser.proxy?.onError.addListener(() => void reportIssue("rule"));
browser.webRequest.onErrorOccurred.addListener(({ proxyInfo, error }) => {
  if (proxyInfo) void reportIssue("connection", { proxyInfo, error });
}, ALL_URLS);

browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== browser.runtime.id || !message || typeof message.action !== "string") return undefined;
  return enqueue(async () => {
    await ready;
    if (message.action !== "getState") {
      const oldNode = selectedNode(config);
      const next = applyAction(config, message, () => crypto.randomUUID());
      await writeConfig(local, next);
      config = next;
      if (message.action === "setMode" || selectedNode(next) !== oldNode) {
        await session.remove(errorKey);
      }
      if (message.action === "setMode") await syncSettings();
    }
    return { ok: true, state: await snapshot() };
  }).catch(error => ({ ok: false, error: error.message || "Could not update the extension." }));
});

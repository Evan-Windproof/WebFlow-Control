import { importConfiguration } from "../core/configuration.js";
import { nativeHelper } from "../core/native-messaging.js";
import { networkLogs } from "../core/network-logs.js";
import { compileRules } from "../core/rules.js";
import { ALL_URLS, HOST_ACCESS, canControl, isProxyFailure, proxyChain } from "../core/proxy.js";
import { applyAction, readConfig, selectedNode, writeConfig } from "../core/storage.js";

const settings = browser.proxy?.settings;
const local = browser.storage.local;
const session = browser.storage.session;
const errorKey = "proxyIssue";
const helper = nativeHelper(browser.runtime);
const logs = networkLogs(session);
const nativePermission = { permissions: ["nativeMessaging"] };
let autoStart = false;
let reconnectAfter = 0;
let config;
let engine;
let settingsIssue;
let pending = Promise.resolve();

function enqueue(operation) {
  const work = pending.then(operation);
  pending = work.catch(() => {});
  return work;
}

let accessInFlight;
function access() {
  accessInFlight ??= readAccess().finally(() => { accessInFlight = null; });
  return accessInFlight;
}

async function readAccess() {
  const [proxy, hosts, privateAllowed, blocking] = await Promise.all([
    browser.permissions.contains({ permissions: ["proxy"] }),
    browser.permissions.contains(HOST_ACCESS),
    browser.extension.isAllowedIncognitoAccess(),
    browser.permissions.contains({ permissions: ["webRequest", "webRequestBlocking"] })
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
  return { proxy, hosts, privateAllowed, blocking, level, browserMode };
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
  if (config.mode === "rule" && state.proxy && state.hosts && state.blocking &&
      state.level === "controllable_by_this_extension" && !settingsIssue) return "rule";
  return state.level === "controlled_by_this_extension" || settingsIssue ? "unknown" : "system";
}

async function snapshot() {
  const state = await access();
  const effective = effectiveMode(state);
  const issue = (await session.get(errorKey))[errorKey] ?? null;
  const logging = await logs.enabled();
  return { config, access: state, effective, settingsIssue, issue,
    helper: helper.state(), logging };
}

const ready = enqueue(async () => {
  config = await readConfig(local);
  engine = compileRules(config);
  helper.configure(config.mappings);
  autoStart = (await local.get("helperAutoStart")).helperAutoStart === true;
  if (autoStart) reconnect();
  await syncSettings();
});

function reconnect() {
  if (!autoStart || helper.route() || Date.now() < reconnectAfter) return;
  reconnectAfter = Date.now() + 15000;
  void browser.permissions.contains(nativePermission).then(granted => {
    if (granted && autoStart) return helper.control("start");
  }).catch(() => {});
}
browser.permissions.onRemoved?.addListener(({ permissions }) => {
  if (permissions?.includes("nativeMessaging")) helper.close();
});

function mappedRoute(policy, details) {
  if (policy?.action !== "MAP" || !policy.mapping?.enabled ||
      !/^https?:/i.test(details.url)) return null;
  return helper.route();
}

async function requestPolicy(details) {
  await ready;
  await pending;
  if (config.mode !== "global" && config.mode !== "rule") return null;
  const state = await access();
  if (details.incognito && !state.privateAllowed) return null;
  const mode = effectiveMode(state);
  if (mode === "global") return { action: "PROXY", node: selectedNode(config) };
  if (mode === "rule") return engine.matchRequest(details.url);
  return null;
}

browser.proxy?.onRequest.addListener(async (details = {}) => {
  try {
    const policy = await requestPolicy(details);
    if (policy?.action === "DIRECT") return null;
    if (policy?.action === "PROXY") return proxyChain(policy.node);
    if (policy?.action === "MAP") {
      const route = mappedRoute(policy, details);
      if (route) return [{ type: route.type, host: route.host, port: route.port }, null];
      if (policy.mapping?.enabled) reconnect();
      // The blocking listener cancels unavailable MAP requests. This loopback
      // route also prevents failover if the two browser callbacks straddle an update.
      return [{ type: "http", host: "127.0.0.1", port: 1 }, null];
    }
    // Firefox passes the current proxy through for an undefined result.
    return undefined;
  } catch {
    void reportIssue("rule");
    return undefined;
  }
}, ALL_URLS);

browser.webRequest.onBeforeRequest.addListener(async details => {
  try {
    const policy = await requestPolicy(details);
    const outcome = policy?.action === "REJECT" ? "rejected" :
      policy?.action === "MAP" && !mappedRoute(policy, details) ? "mapping_unavailable" : null;
    const decision = policy ?? (config?.mode === "direct" && effectiveMode(await access()) === "direct"
      ? { action: "DIRECT" } : null);
    void logs.record(details, decision, outcome).catch(() => {});
    if (outcome) {
      if (outcome === "mapping_unavailable") {
        void reportIssue("mapping_unavailable");
        if (policy.mapping?.enabled) reconnect();
      }
      return { cancel: true };
    }
  } catch {
    void reportIssue("rule");
    if (config?.mode === "rule") return { cancel: true };
  }
  return undefined;
}, ALL_URLS, ["blocking"]);

// Restrict disclosure of the ephemeral proxy credential to a challenge from
// the exact Helper listener, on a request that still matches an enabled MAP rule.
browser.webRequest.onAuthRequired?.addListener(async details => {
  if (!details.isProxy || details.realm !== "WebFlow Helper") return undefined;
  const policy = await requestPolicy(details);
  const route = mappedRoute(policy, details);
  if (!route || details.challenger?.host !== route.host || details.challenger.port !== route.port) {
    return { cancel: true };
  }
  const credentials = atob(route.proxyAuthorizationHeader.slice(6));
  const separator = credentials.indexOf(":");
  if (separator < 1) return { cancel: true };
  return { authCredentials: { username: credentials.slice(0, separator), password: credentials.slice(separator + 1) } };
}, ALL_URLS, ["blocking"]);

function reportIssue(kind, failure) {
  return enqueue(async () => {
    await ready;
    if (config.mode !== "global" && config.mode !== "rule") return;
    if (failure) {
      const decision = config.mode === "rule" ? engine.matchRequest(failure.url) :
        { action: "PROXY", node: selectedNode(config) };
      if (decision.action === "MAP") {
        if (failure.proxyInfo.host !== "127.0.0.1" ||
            !/PROXY|NET_TIMEOUT|NET_RESET|SEC_ERROR|SSL_ERROR/.test(failure.error)) return;
        kind = "mapping_connection";
      } else if (decision.action !== "PROXY" || !decision.node || !isProxyFailure(decision.node, failure)) return;
    }
    const current = (await session.get(errorKey))[errorKey];
    if (current !== kind) await session.set({ [errorKey]: kind });
  }).catch(() => {});
}

browser.proxy?.onError.addListener(() => void reportIssue("rule"));
browser.webRequest.onCompleted?.addListener(details => {
  void logs.outcome(details, false).catch(() => {});
  if (details.proxyInfo?.host === "127.0.0.1" && details.statusCode === 502) {
    void reportIssue("mapping_connection", { ...details, error: "PROXY_HTTP_502" });
  }
}, ALL_URLS);
browser.webRequest.onErrorOccurred.addListener(details => {
  const { proxyInfo, error, url } = details;
  if (proxyInfo) void reportIssue("connection", { proxyInfo, error, url });
  void logs.outcome(details, true).catch(() => {});
}, ALL_URLS);

async function persist(next, settingsChanged = false) {
  const nextEngine = compileRules(next);
  await writeConfig(local, next);
  if (JSON.stringify(next.mappings) !== JSON.stringify(config.mappings)) helper.configure(next.mappings);
  config = next;
  engine = nextEngine;
  if (settingsChanged) await syncSettings();
}

async function helperCommand(message) {
  if (!await browser.permissions.contains(nativePermission)) throw new Error("Native messaging permission is required.");
  if (message.action === "testConnection") {
    const url = new URL(message.target);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error("Enter an HTTP(S) URL without credentials.");
    }
    url.hash = "";
    if (message.kind === "map") {
      const mapping = config.mappings.find(item => item.id === message.id && item.enabled);
      if (!mapping || url.hostname.toLowerCase().replace(/\.$/, "") !== mapping.domain) {
        throw new Error("The URL must match the enabled mapping domain.");
      }
      return helper.test({ proxyType: "map", target: url.href });
    }
    const node = config.nodes.find(item => item.id === message.id);
    if (!node) throw new Error("This proxy node no longer exists.");
    return helper.test({ proxyType: node.type, host: node.host, port: node.port, target: url.href });
  }
  if (!["status", "start", "stop"].includes(message.command)) throw new Error("Unknown Helper command.");
  if (message.command !== "status") {
    autoStart = message.command === "start";
    await local.set({ helperAutoStart: autoStart });
  }
  return helper.control(message.command);
}

browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== browser.runtime.id || !message || Array.isArray(message) ||
      typeof message.action !== "string") return undefined;
  if (sender.url && !["options/options.html", "popup/popup.html"].some(page =>
    sender.url.split(/[?#]/, 1)[0] === browser.runtime.getURL(page))) return undefined;
  const success = data => ({ ok: true, data });
  const fail = error => ({ ok: false, error: error.message || "Could not update the extension." });
  if (["helper", "testConnection"].includes(message.action)) {
    return ready.then(() => helperCommand(message)).then(success, fail);
  }
  return enqueue(async () => {
    await ready;
    switch (message.action) {
      case "getLogs": return success(await logs.get());
      case "setLogging": await logs.setEnabled(message.enabled); return success(await logs.get());
      case "clearLogs": await logs.clear(); return success(await logs.get());
      case "previewImport": {
        const next = importConfiguration(config, message.text, message.strategy);
        return success({ nodes: next.nodes.length, mappings: next.mappings.length, rules: next.rules.length, mode: next.mode });
      }
      case "importConfig": {
        const next = importConfiguration(config, message.text, message.strategy);
        await persist(next, true);
        await session.remove(errorKey);
        break;
      }
      case "getState": break;
      default: {
        const oldNode = selectedNode(config);
        const next = applyAction(config, message, () => crypto.randomUUID());
        await persist(next, message.action === "setMode");
        if (message.action === "setMode" || selectedNode(next) !== oldNode || next.mode === "rule") {
          await session.remove(errorKey);
        }
      }
    }
    return { ok: true, state: await snapshot() };
  }).catch(fail);
});

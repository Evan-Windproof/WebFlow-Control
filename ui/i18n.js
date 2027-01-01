export function languageFor(preference, browserLanguage = "en") {
  if (["en", "zh-CN", "zh-TW"].includes(preference)) return preference;
  const locale = browserLanguage.toLowerCase().replaceAll("_", "-");
  if (locale.startsWith("zh")) return /-(tw|hk|mo|hant)(-|$)/.test(locale) ? "zh-TW" : "zh-CN";
  return "en";
}

// WebExtensions message keys are ASCII identifiers. Stable keys derived from
// English source text keep messages shared across pages without numeric IDs.
export function messageKey(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  }
  const prefix = text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 36);
  return `m_${prefix}_${(hash >>> 0).toString(36)}`;
}

export function formatMessage(entry, fallback, substitutions = []) {
  return (entry?.message ?? fallback).replace(/\$arg([1-9])\$|\$([1-9])/gi,
    (token, name, literal) => substitutions[Number(name ?? literal) - 1] ?? token);
}

let locale = "en";
let catalog;
let system;
if (typeof document !== "undefined" && typeof browser !== "undefined") {
  try {
    const { proxyConfig } = await browser.storage.local.get("proxyConfig");
    const preference = proxyConfig?.ui?.language ?? "system";
    const browserLanguage = browser.i18n.getUILanguage();
    locale = languageFor(preference, browserLanguage);
    system = preference === "system" && locale === browserLanguage.replaceAll("_", "-");
    const response = await fetch(browser.runtime.getURL(`_locales/${locale.replace("-", "_")}/messages.json`));
    if (response.ok) catalog = await response.json();
    document.documentElement.lang = locale;
  } catch {
    locale = "en";
  }
  localizeDocument(document);
}

export { locale };
export function t(text, ...args) {
  const key = messageKey(text);
  if (system && catalog?.[key]) {
    const native = browser.i18n.getMessage(key, args.map(String));
    if (native) return native;
  }
  return formatMessage(catalog?.[key], text, args);
}

function localizeDocument(doc) {
  // At module initialization these nodes contain only packaged UI copy.
  // Dynamic text and user data are rendered later by page controllers.
  const walker = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const source = node.nodeValue.trim();
    if (source && catalog?.[messageKey(source)]) node.nodeValue = node.nodeValue.replace(source, t(source));
  }
  for (const element of doc.querySelectorAll("[aria-label], [placeholder], [title]")) {
    for (const attribute of ["aria-label", "placeholder", "title"]) {
      const source = element.getAttribute(attribute);
      if (source && catalog?.[messageKey(source)]) element.setAttribute(attribute, t(source));
    }
  }
}

export const statusLabels = {
  idle: "Idle", connected: "Connected", unavailable: "Unavailable",
  controllable_by_this_extension: "Controllable",
  controlled_by_this_extension: "Controlled by this extension",
  controlled_by_other_extensions: "Controlled by another extension",
  not_controllable: "Not controllable",
  decision: "Decision recorded", completed: "Request completed", failed: "Request failed", rejected: "Request rejected",
  mapping_unavailable: "Mapping unavailable", proxy_failure: "Proxy failure",
  tls_failure: "TLS failure", network_failure: "Network failure",
  mapping_connection: "A request through the mapping Helper failed.",
  rule: "Firefox reported a proxy routing error.",
  connection: "Proxy failure",
  settings_error: "The browser rejected the proxy settings change."
};

export function statusLabel(code) {
  return code ? t(statusLabels[code] ?? "Unavailable") : "—";
}

const errorLabels = {
  native_disconnected_or_not_installed: "Native Helper disconnected or could not be found. Install it and check again.",
  native_disconnected: "Native Helper disconnected or could not be found. Install it and check again.",
  native_timeout: "Native Helper timed out. Check the installation and reconnect.",
  native_send_failed: "Unable to send a message to the Helper.",
  sync_unconfirmed: "Helper configuration could not be synchronized.",
  listen_failed: "Could not start the local proxy listener.",
  helper_stopped: "Start and synchronize the Helper first.",
  invalid_test_url: "Enter an HTTP(S) URL without credentials.",
  invalid_proxy: "Choose an existing proxy node.",
  invalid_proxy_type: "Choose HTTP, HTTPS, or SOCKS5.",
  timeout: "Connection test timed out.",
  proxy_or_tls_failure: "Proxy connection or TLS verification failed.",
  invalid_mapping: "The Helper rejected the supplied configuration.",
  duplicate_domain: "The Helper rejected the supplied configuration.",
  invalid_revision: "The Helper rejected the supplied configuration.",
  too_many_mappings: "The mapping limit is 2,000.",
  unknown_action: "Unknown Helper command."
};

export function localizeError(error) {
  const source = error?.message ?? String(error ?? "");
  if (errorLabels[source]) return t(errorLabels[source]);
  for (const [pattern, message] of [
    [/^helper_version_mismatch:([^:]+):([^:]+)$/, "Helper version $1 is incompatible. Install Helper $2 and restart the extension."],
    [/^Conflicting mapping for (.+)\. Edit the import or choose Replace\.$/, "Conflicting mapping for $1. Edit the import or choose Replace."],
    [/^Enter an IPv([46]) address or CIDR range\.$/, "Enter an IPv$1 address or CIDR range."]
  ]) {
    const match = source.match(pattern);
    if (match) return t(message, ...match.slice(1));
  }
  return catalog?.[messageKey(source)] ? t(source) : t("Could not complete the operation.");
}

export function reloadOnLanguageChange() {
  browser.storage.onChanged.addListener((changes, area) => {
    const config = changes.proxyConfig;
    if (area === "local" && config &&
        (config.oldValue?.ui?.language ?? "system") !== (config.newValue?.ui?.language ?? "system")) location.reload();
  });
}

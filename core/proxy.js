export const ALL_URLS = { urls: ["<all_urls>"] };
export const HOST_ACCESS = { origins: ALL_URLS.urls };

export function proxyInfo(node) {
  return node.type === "socks5"
    ? { type: "socks", host: node.host, port: node.port, proxyDNS: true }
    : { type: node.type, host: node.host, port: node.port };
}

export function canControl(level) {
  return level === "controllable_by_this_extension" || level === "controlled_by_this_extension";
}

// A terminal null prevents Gecko from appending the existing proxy as failover.
export function proxyChain(node) {
  return [proxyInfo(node), null];
}

export function isProxyFailure(node, { proxyInfo: info, error }) {
  if (typeof error !== "string" || !info) return false;
  const expected = proxyInfo(node);
  const host = info.host?.replace(/^\[|\]$/g, "");
  if (info.type !== expected.type || host !== expected.host || info.port !== expected.port) return false;
  return /PROXY|^(NS_ERROR_(NET_TIMEOUT|NET_RESET|CONNECTION_REFUSED|UNKNOWN_HOST)|SEC_ERROR_|SSL_ERROR_)/.test(error);
}

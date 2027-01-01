import { t } from "./i18n.js";
export const modeNames = { system: t("System"), direct: t("Direct"), global: t("Global"), rule: t("Rule"), unknown: t("Unconfirmed") };
export const typeNames = { http: "HTTP", https: "HTTPS", socks5: "SOCKS5" };

export function endpoint(node) {
  const host = node.host.includes(":") ? `[${node.host}]` : node.host;
  return `${typeNames[node.type]} · ${host}:${node.port}`;
}

export async function call(action, fields = {}) {
  const reply = await browser.runtime.sendMessage({ action, ...fields });
  if (!reply?.ok) throw new Error(reply?.error || "The extension background is unavailable.");
  return reply.state ?? reply.data;
}

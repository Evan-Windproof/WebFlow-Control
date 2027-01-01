export const MODES = ["system", "direct", "global", "rule"];
export const TYPES = ["http", "https", "socks5"];

function normalizeHost(value) {
  const host = typeof value === "string" ? value.trim() : "";
  if (!host) throw new Error("Enter a proxy hostname or IP address.");

  const ipv6 = host.includes(":");
  const address = ipv6 && host.startsWith("[") && host.endsWith("]")
    ? host.slice(1, -1)
    : host;
  if (ipv6) {
    if (!/^[0-9a-f:.]+$/i.test(address)) throw new Error("Enter a valid IPv6 address.");
    try {
      return new URL(`http://[${address}]/`).hostname.slice(1, -1);
    } catch {
      throw new Error("Enter a valid IPv6 address.");
    }
  }

  // Require dotted-decimal IPv4 rather than URL parser shorthand, octal or hex.
  if (/^[0-9.]+$/.test(host)) {
    const parts = host.split(".");
    if (parts.length === 4 && parts.every(part =>
      /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255
    )) return host;
    throw new Error("Enter a valid dotted-decimal IPv4 address.");
  }

  try {
    if (!/^[\p{L}\p{N}\p{M}.-]+$/u.test(host)) throw new Error();
    const result = new URL(`http://${host}/`).hostname;
    const domain = result.endsWith(".") ? result.slice(0, -1) : result;
    if (/^[0-9.]+$/.test(result) || domain.length > 253 || !domain.split(".").every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)
    )) throw new Error();
    return result;
  } catch {
    throw new Error("Enter a valid hostname without a scheme, port, or path.");
  }
}

export function validateNode(input) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) throw new Error("Enter a name of 1–80 characters.");
  if (!TYPES.includes(input.type)) throw new Error("Choose HTTP, HTTPS, or SOCKS5.");
  const host = normalizeHost(input.host);
  const portText = ["string", "number"].includes(typeof input.port) ? String(input.port).trim() : "";
  const port = Number(portText);
  if (!/^[0-9]{1,5}$/.test(portText) || port < 1 || port > 65535) {
    throw new Error("Enter a whole port number from 1 to 65535.");
  }
  return { name, type: input.type, host, port };
}

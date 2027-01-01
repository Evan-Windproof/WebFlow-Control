function ipv4(host) {
  const parts = host.split(".");
  if (parts.length !== 4 || !parts.every(part =>
    /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255
  )) return null;
  return parts.reduce((value, part) => (value << 8n) | BigInt(part), 0n);
}

export function parseIP(text) {
  const host = text.startsWith("[") && text.endsWith("]") ? text.slice(1, -1) : text;
  const v4 = ipv4(host);
  if (v4 !== null) return { host, bits: 32, value: v4 };
  if (!host.includes(":") || !/^[0-9a-f:.]+$/i.test(host)) return null;
  try {
    const canonical = new URL(`http://[${host}]/`).hostname.slice(1, -1);
    const [left, right] = canonical.split("::");
    const before = left ? left.split(":") : [];
    const after = right ? right.split(":") : [];
    const parts = right === undefined ? before :
      [...before, ...Array(8 - before.length - after.length).fill("0"), ...after];
    return { host: canonical, bits: 128, value: parts.reduce(
      (value, part) => (value << 16n) | BigInt(`0x${part}`), 0n
    ) };
  } catch {
    return null;
  }
}

export function normalizeDomain(input) {
  const text = input.trim();
  if (!/^[\p{L}\p{N}\p{M}.-]+$/u.test(text)) throw new Error("Enter a valid domain.");
  const domain = new URL(`http://${text}/`).hostname.toLowerCase().replace(/\.$/, "");
  if (parseIP(domain) || domain.length > 253 || !domain.split(".").every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)
  )) throw new Error("Enter a valid domain.");
  return domain;
}

export function parseCIDR(text, bits) {
  const [address, prefix, ...extra] = text.split("/");
  const ip = parseIP(address);
  if (!ip || ip.bits !== bits || extra.length ||
      (prefix !== undefined && (!/^[0-9]{1,3}$/.test(prefix) || Number(prefix) > bits))) {
    throw new Error(`Enter an IPv${bits === 32 ? 4 : 6} address or CIDR range.`);
  }
  const length = prefix === undefined ? bits : Number(prefix);
  const shift = BigInt(bits - length);
  return { text: `${ip.host}/${length}`, shift, network: ip.value >> shift };
}

export function requestHost(url) {
  const hostname = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) return { host: "", ip: null };
  const ip = parseIP(hostname);
  return { host: ip?.host ?? hostname, ip };
}

export function testerHost(input) {
  const text = input.trim();
  const ip = parseIP(text);
  if (ip) return { host: ip.host, ip };
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    const target = requestHost(text);
    if (target.host) return target;
    throw new Error("Enter a URL with a hostname.");
  }
  return { host: normalizeDomain(text), ip: null };
}

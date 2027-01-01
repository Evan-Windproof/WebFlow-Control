import { normalizeDomain, parseIP } from "./matcher.js";

export function validateMapping(input) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) throw new Error("Enter a mapping name of 1–80 characters.");
  const domain = normalizeDomain(String(input.domain ?? ""));
  const ip = parseIP(String(input.ip ?? "").trim());
  if (!ip) throw new Error("Enter a literal IPv4 or IPv6 address.");
  const text = String(input.port ?? "").trim();
  const port = text ? Number(text) : null;
  if (text && (!/^\d{1,5}$/.test(text) || port < 1 || port > 65535)) {
    throw new Error("Enter a port from 1 to 65535 or leave it blank.");
  }
  if (input.enabled != null && typeof input.enabled !== "boolean") throw new Error("Invalid mapping state.");
  return { name, domain, ip: ip.host, port, enabled: input.enabled !== false };
}

export function updateMappings(config, message, makeId) {
  const { action, id } = message;
  const existing = config.mappings.find(mapping => mapping.id === id);
  if (id != null && !existing) throw new Error("This mapping no longer exists.");
  const referenced = config.rules.some(rule => rule.mappingId === id && id != null);
  if (action === "deleteMapping") {
    if (referenced) throw new Error("Remove or rebind rules using this mapping before deleting it.");
    return { ...config, mappings: config.mappings.filter(mapping => mapping.id !== id) };
  }
  if (action === "toggleMapping" && !existing) throw new Error("This mapping no longer exists.");
  const mapping = validateMapping(action === "toggleMapping"
    ? { ...existing, enabled: !existing.enabled } : message.mapping);
  if (referenced && existing.domain !== mapping.domain) {
    throw new Error("Remove or rebind rules using this mapping before changing its domain.");
  }
  if (config.mappings.some(entry => entry.id !== id && entry.domain === mapping.domain)) {
    throw new Error("This domain already has a mapping. Choose a different domain for a copy.");
  }
  if (id == null && config.mappings.length >= 2000) throw new Error("The mapping limit is 2,000.");
  return { ...config, mappings: existing
    ? config.mappings.map(entry => entry.id === id ? { id, ...mapping } : entry)
    : [...config.mappings, { id: makeId(), ...mapping }] };
}

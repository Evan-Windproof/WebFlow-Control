import { normalizeDomain, parseCIDR, requestHost, testerHost } from "./matcher.js";

function ipType(bits) {
  return {
    prepare: text => parseCIDR(text, bits),
    matches: ({ ip }, range) => ip?.bits === bits && (ip.value >> range.shift) === range.network
  };
}

const types = new Map([
  ["DOMAIN", { prepare: normalizeDomain, matches: ({ host, ip }, domain) => !ip && host === domain }],
  ["DOMAIN-SUFFIX", { prepare: normalizeDomain,
    matches: ({ host, ip }, domain) => !ip && (host === domain || host.endsWith(`.${domain}`)) }],
  ["DOMAIN-KEYWORD", {
    prepare: text => {
      if (!/^[\p{L}\p{N}\p{M}.-]+$/u.test(text)) throw new Error("Enter a domain keyword.");
      return /[^\x00-\x7F]/.test(text) ? normalizeDomain(text) : text.toLowerCase();
    },
    matches: ({ host, ip }, keyword) => !ip && host.includes(keyword)
  }],
  ["IP-CIDR", ipType(32)],
  ["IP-CIDR6", ipType(128)],
  ["MATCH", { prepare: () => "", matches: () => true }]
]);

export const RULE_TYPES = [...types.keys()];
export const RULE_ACTIONS = ["DIRECT", "PROXY", "REJECT", "SYSTEM", "MAP"];
export const SYSTEM_ACTION = { action: "SYSTEM", nodeId: null };

export function validateAction(input, nodes, allowUnbound = false) {
  if (!RULE_ACTIONS.includes(input?.action)) throw new Error("Choose a rule action.");
  if (input.action === "MAP") throw new Error("MAP requires an exact DOMAIN rule.");
  const nodeId = input.action === "PROXY" ? (input.nodeId || null) : null;
  if (input.action === "PROXY" && !(allowUnbound && nodeId === null) &&
      !nodes.some(node => node.id === nodeId)) throw new Error("Choose an existing proxy node.");
  return { action: input.action, nodeId };
}

export function validateRule(input, nodes, mappings = []) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) throw new Error("Enter a rule name of 1–80 characters.");
  const type = types.get(input.type);
  if (!type) throw new Error("Choose a match type.");
  const text = typeof input.value === "string" ? input.value.trim() : "";
  if (text.length > 253) throw new Error("The match value is too long.");
  const value = type.prepare(text);
  const enabled = input.enabled !== false;
  const base = { name, type: input.type, value: value.text ?? value, enabled };
  if (input.action !== "MAP") return { ...base, ...validateAction(input, nodes, !enabled) };
  const mapping = mappings.find(entry => entry.id === input.mappingId);
  if (input.type !== "DOMAIN" || !mapping || mapping.domain !== value) {
    throw new Error("Choose an existing mapping with the same exact domain.");
  }
  return { ...base, action: "MAP", nodeId: null, mappingId: mapping.id };
}

export function compileRules(config) {
  const nodes = new Map(config.nodes.map(node => [node.id, node]));
  const mappings = new Map((config.mappings ?? []).map(mapping => [mapping.id, mapping]));
  const compiled = (config.rules ?? []).flatMap((rule, index) => {
    if (!rule.enabled) return [];
    const type = types.get(rule.type);
    return [{ rule, priority: index + 1, matches: type.matches, value: type.prepare(rule.value) }];
  });
  function match(target) {
    const entry = compiled.find(({ matches, value }) => matches(target, value));
    const { action, nodeId } = entry?.rule ?? config.defaultAction ?? SYSTEM_ACTION;
    return { host: target.host, rule: entry?.rule ?? null, priority: entry?.priority ?? null,
      action, node: nodes.get(nodeId) ?? null,
      ...(action === "MAP" ? { mapping: mappings.get(entry.rule.mappingId) ?? null } : {}) };
  }
  return {
    matchRequest: url => match(requestHost(url)),
    test: input => match(testerHost(input))
  };
}

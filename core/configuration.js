import { normalize } from "./storage.js";

export function exportConfig(config) {
  // Run through field validators so runtime state, credentials and logs stay private.
  return normalize(config, true);
}

export function parseConfiguration(text) {
  if (typeof text !== "string" || text.length > 1024 * 1024) throw new Error("Choose a JSON file up to 1 MiB.");
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("Invalid configuration JSON."); }
  if (!data || ![undefined, 1, 2, 3, 4].includes(data.version) || !Array.isArray(data.nodes) ||
      (data.version >= 2 && (!Array.isArray(data.rules) || !data.defaultAction)) ||
      (data.version >= 3 && !Array.isArray(data.mappings))) {
    throw new Error("Invalid or unsupported configuration version.");
  }
  if ((data.rules != null && !Array.isArray(data.rules)) ||
      (data.mappings != null && !Array.isArray(data.mappings))) throw new Error("Invalid configuration lists.");
  if (data.ui && !["system", "light", "dark"].includes(data.ui.theme)) throw new Error("Invalid UI theme.");
  if (data.ui?.language != null && !["system", "en", "zh-CN", "zh-TW"].includes(data.ui.language)) {
    throw new Error("Unknown language.");
  }
  return normalize(data, true);
}

export function importConfiguration(current, text, strategy) {
  const incoming = parseConfiguration(text);
  if (strategy === "replace") return incoming;
  if (strategy !== "merge") throw new Error("Choose Merge or Replace.");
  const nodeIds = new Map();
  const mappingIds = new Map();
  const nodes = [...current.nodes];
  const mappings = [...current.mappings];
  const rules = [...current.rules];
  const sameNode = (a, b) => ["name", "type", "host", "port"].every(key => a[key] === b[key]);
  for (const node of incoming.nodes) {
    const existing = nodes.find(entry => sameNode(entry, node));
    const id = existing?.id ?? crypto.randomUUID();
    if (!existing) nodes.push({ ...node, id });
    nodeIds.set(node.id, id);
  }
  for (const mapping of incoming.mappings) {
    const existing = mappings.find(entry => entry.domain === mapping.domain);
    if (existing && ["ip", "port", "enabled"].some(key => existing[key] !== mapping[key])) {
      throw new Error(`Conflicting mapping for ${mapping.domain}. Edit the import or choose Replace.`);
    }
    const id = existing?.id ?? crypto.randomUUID();
    if (!existing) mappings.push({ ...mapping, id });
    mappingIds.set(mapping.id, id);
  }
  for (const rule of incoming.rules) {
    const { id, ...entry } = rule;
    entry.nodeId = nodeIds.get(rule.nodeId) ?? null;
    if (rule.mappingId) entry.mappingId = mappingIds.get(rule.mappingId);
    const known = rules.some(existing => Object.keys(entry).every(key => existing[key] === entry[key]));
    if (!known) rules.push({ ...entry, id: crypto.randomUUID() });
  }
  return normalize({ ...current, nodes, mappings, rules }, true);
}

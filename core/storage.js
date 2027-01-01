import { updateMappings, validateMapping } from "./hosts.js";
import { SYSTEM_ACTION, validateAction, validateRule } from "./rules.js";
import { MODES, validateNode } from "./validation.js";

const KEY = "proxyConfig";

export function normalize(value, strict = false) {
  const invalid = error => { if (strict) throw error; };
  const nodes = [];
  const ids = new Set();
  for (const node of Array.isArray(value?.nodes) ? value.nodes : []) {
    if (typeof node?.id !== "string" || !node.id || ids.has(node.id)) {
      invalid(new Error("Duplicate or missing node ID."));
      continue;
    }
    try {
      nodes.push({ id: node.id, ...validateNode(node) });
      ids.add(node.id);
    } catch (error) {
      invalid(error);
    }
  }
  const selectedId = ids.has(value?.selectedId) ? value.selectedId : null;
  const mode = MODES.includes(value?.mode) ? value.mode : "system";
  if (value?.version != null && value.version > 4) throw new Error("This configuration requires a newer extension.");
  if (strict && (!MODES.includes(value?.mode) || (value.selectedId != null && !selectedId) ||
      (mode === "global" && !selectedId))) throw new Error("Invalid mode or selected node.");
  const mappings = [];
  const mappingIds = new Set();
  const domains = new Set();
  for (const mapping of value?.mappings ?? []) {
    try {
      const entry = validateMapping(mapping);
      if (typeof mapping.id !== "string" || !mapping.id || mappingIds.has(mapping.id) || domains.has(entry.domain)) {
        throw new Error("Duplicate or missing mapping ID or domain.");
      }
      if (mappings.length >= 2000) throw new Error("The mapping limit is 2,000.");
      mappings.push({ id: mapping.id, ...entry });
      mappingIds.add(mapping.id);
      domains.add(entry.domain);
    } catch (error) { invalid(error); }
  }
  const rules = [];
  const ruleIds = new Set();
  for (const rule of Array.isArray(value?.rules) ? value.rules : []) {
    if (typeof rule?.id !== "string" || !rule.id || ruleIds.has(rule.id)) {
      invalid(new Error("Duplicate or missing rule ID."));
      continue;
    }
    try {
      const normalized = !strict && rule.action === "PROXY" && !ids.has(rule.nodeId)
        ? { ...rule, enabled: false, nodeId: null } : rule;
      rules.push({ id: rule.id, ...validateRule(normalized, nodes, mappings) });
      ruleIds.add(rule.id);
    } catch (error) {
      invalid(error);
    }
  }
  let defaultAction = SYSTEM_ACTION;
  try {
    if (value?.defaultAction) defaultAction = validateAction(value.defaultAction, nodes);
  } catch (error) {
    invalid(error);
  }
  return { version: 4, nodes, selectedId, mode, rules, defaultAction, mappings,
    ui: { theme: ["light", "dark"].includes(value?.ui?.theme) ? value.ui.theme : "system",
      language: ["en", "zh-CN", "zh-TW"].includes(value?.ui?.language) ? value.ui.language : "system" } };
}

export async function readConfig(storage) {
  const stored = (await storage.get(KEY))[KEY];
  const config = normalize(stored);
  if (stored && stored.version !== config.version) await writeConfig(storage, config);
  return config;
}

export function writeConfig(storage, config) {
  return storage.set({ [KEY]: config });
}

export function selectedNode(config) {
  return config.nodes.find(node => node.id === config.selectedId) ?? null;
}

export function applyAction(config, message, makeId) {
  const { action, id } = message;
  switch (action) {
    case "saveMapping":
    case "deleteMapping":
    case "toggleMapping":
      return updateMappings(config, message, makeId);
    case "setLanguage":
      if (!["system", "en", "zh-CN", "zh-TW"].includes(message.language)) throw new Error("Unknown language.");
      return { ...config, ui: { ...config.ui, language: message.language } };
    case "setTheme":
      if (!["system", "light", "dark"].includes(message.theme)) throw new Error("Unknown theme.");
      return { ...config, ui: { ...config.ui, theme: message.theme } };
    case "setMode":
      if (!MODES.includes(message.mode)) throw new Error("Unknown proxy mode.");
      if (message.mode === "global" && !selectedNode(config)) {
        throw new Error("Select a proxy node in Settings before enabling Global.");
      }
      return { ...config, mode: message.mode };
    case "saveNode": {
      const node = validateNode(message.node);
      if (id == null) {
        const newId = makeId();
        return { ...config, nodes: [...config.nodes, { id: newId, ...node }],
          selectedId: config.selectedId ?? newId };
      }
      if (!config.nodes.some(entry => entry.id === id)) throw new Error("This node no longer exists.");
      return { ...config, nodes: config.nodes.map(entry => entry.id === id ? { id, ...node } : entry) };
    }
    case "selectNode":
      if (!config.nodes.some(node => node.id === id)) throw new Error("This node no longer exists.");
      return { ...config, selectedId: id };
    case "deleteNode": {
      if (!config.nodes.some(node => node.id === id)) throw new Error("This node no longer exists.");
      if (config.mode === "global" && config.selectedId === id) {
        throw new Error("Switch modes or select another node before deleting the active node.");
      }
      const rules = config.rules ?? [];
      const useDefault = config.defaultAction?.nodeId === id;
      const referenced = useDefault || rules.some(rule => rule.nodeId === id);
      const replacement = message.replacementId;
      if (referenced && replacement !== null &&
          (replacement === id || !config.nodes.some(node => node.id === replacement))) {
        throw new Error("Rebind or disable rules that use this node.");
      }
      const references = referenced ? {
        rules: rules.map(rule => rule.nodeId !== id ? rule : {
          ...rule, nodeId: replacement, enabled: replacement ? rule.enabled : false
        }),
        defaultAction: useDefault ? (replacement ? { action: "PROXY", nodeId: replacement } : SYSTEM_ACTION) : config.defaultAction
      } : {};
      return {
        ...config, ...references,
        nodes: config.nodes.filter(node => node.id !== id),
        selectedId: config.selectedId === id ? null : config.selectedId
      };
    }
    case "setDefault":
      return { ...config, defaultAction: validateAction(message.policy, config.nodes) };
    case "saveRule": {
      const rule = validateRule(message.rule, config.nodes, config.mappings);
      if (id == null) return { ...config, rules: [...config.rules, { id: makeId(), ...rule }] };
      if (!config.rules.some(entry => entry.id === id)) throw new Error("This rule no longer exists.");
      return { ...config, rules: config.rules.map(entry => entry.id === id ? { id, ...rule } : entry) };
    }
    case "deleteRule":
    case "copyRule":
    case "toggleRule":
    case "moveRule": {
      const rules = [...config.rules];
      const index = rules.findIndex(rule => rule.id === id);
      if (index < 0) throw new Error("This rule no longer exists.");
      const rule = rules[index];
      if (action === "deleteRule") rules.splice(index, 1);
      if (action === "copyRule") rules.splice(index + 1, 0, {
        ...rule, id: makeId(), name: `${rule.name.slice(0, 73)} (copy)`
      });
      if (action === "toggleRule") rules[index] = {
        id, ...validateRule({ ...rule, enabled: !rule.enabled }, config.nodes, config.mappings)
      };
      if (action === "moveRule") {
        if (message.offset !== -1 && message.offset !== 1) throw new Error("Invalid move.");
        const target = index + message.offset;
        if (target >= 0 && target < rules.length) [rules[index], rules[target]] = [rules[target], rules[index]];
      }
      return { ...config, rules };
    }
    default:
      throw new Error("Unknown action.");
  }
}

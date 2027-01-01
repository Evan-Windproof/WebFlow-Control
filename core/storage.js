import { MODES, validateNode } from "./validation.js";

const KEY = "proxyConfig";

function normalize(value) {
  const nodes = [];
  const ids = new Set();
  for (const node of Array.isArray(value?.nodes) ? value.nodes : []) {
    if (typeof node?.id !== "string" || !node.id || ids.has(node.id)) continue;
    try {
      nodes.push({ id: node.id, ...validateNode(node) });
      ids.add(node.id);
    } catch {
      // Skip malformed records without dropping other profiles.
    }
  }
  const selectedId = ids.has(value?.selectedId) ? value.selectedId : null;
  const mode = MODES.includes(value?.mode) ? value.mode : "system";
  return { nodes, selectedId, mode };
}

export async function readConfig(storage) {
  return normalize((await storage.get(KEY))[KEY]);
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
    case "deleteNode":
      if (!config.nodes.some(node => node.id === id)) throw new Error("This node no longer exists.");
      if (config.mode === "global" && config.selectedId === id) {
        throw new Error("Switch modes or select another node before deleting the active node.");
      }
      return {
        ...config,
        nodes: config.nodes.filter(node => node.id !== id),
        selectedId: config.selectedId === id ? null : config.selectedId
      };
    default:
      throw new Error("Unknown action.");
  }
}

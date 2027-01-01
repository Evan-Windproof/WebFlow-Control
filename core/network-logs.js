import { requestHost } from "./matcher.js";

export function filterLogs(records, { search = "", action = "", nodeId = "" } = {}) {
  const query = search.trim().toLowerCase();
  return records.filter(record => (!action || record.action === action) &&
    (!nodeId || record.nodeId === nodeId) &&
    (!query || [record.host, record.rule, record.node, record.mapping, record.error]
      .some(text => text?.toLowerCase().includes(query))));
}

export function networkLogs(session, capacity = 300) {
  let pending = Promise.resolve();
  let state;
  const recordsById = new Map();
  const index = new Map();
  function run(operation) {
    const task = pending.then(async () => {
      if (!state) {
        state = (await session.get("networkLogs")).networkLogs ?? { enabled: false, records: [] };
        for (const record of state.records) recordsById.set(record.id, record);
      }
      return operation();
    });
    pending = task.catch(() => {});
    return task;
  }
  const save = () => session.set({ networkLogs: state });
  return {
    enabled: () => run(() => state.enabled),
    get: () => run(() => ({ ...state, records: [...state.records].reverse() })),
    setEnabled: enabled => run(async () => {
      state.enabled = enabled === true;
      if (!state.enabled) index.clear();
      await save();
    }),
    clear: () => run(async () => {
      state.records = [];
      index.clear();
      recordsById.clear();
      await save();
    }),
    record(details, decision, outcome) {
      if (details.incognito || !details.url || state?.enabled === false) return Promise.resolve();
      return run(async () => {
        if (!state.enabled) return;
        const url = new URL(details.url);
        if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return;
        const { host } = requestHost(details.url);
        const record = {
          id: crypto.randomUUID(), time: new Date().toISOString(), host, protocol: url.protocol.slice(0, -1),
          rule: decision?.rule?.name ?? null, action: decision?.action ?? "SYSTEM",
          node: decision?.node?.name ?? null, nodeId: decision?.node?.id ?? null,
          mapping: decision?.mapping?.ip ?? null, targetPort: decision?.mapping
            ? decision.mapping.port ?? (["https:", "wss:"].includes(url.protocol) ? 443 : 80) : null,
          status: outcome ?? "decision", error: outcome === "mapping_unavailable" ? outcome : null
        };
        state.records.push(record);
        recordsById.set(record.id, record);
        if (state.records.length > capacity) recordsById.delete(state.records.shift().id);
        if (!outcome && details.requestId) index.set(details.requestId, record.id);
        if (index.size > capacity) index.delete(index.keys().next().value);
        await save();
      });
    },
    outcome(details, failed) {
      if (details.incognito || state?.enabled === false) return Promise.resolve();
      return run(async () => {
        if (!state.enabled || details.incognito) return;
        const id = index.get(details.requestId);
        index.delete(details.requestId);
        const record = recordsById.get(id);
        if (!record) return;
        record.status = failed ? "failed" : "completed";
        record.httpStatus = failed ? null : details.statusCode ?? null;
        record.error = failed ? (/PROXY/i.test(details.error) ? "proxy_failure" :
          /CERT|SSL|SEC_ERROR/i.test(details.error) ? "tls_failure" : "network_failure") : null;
        await save();
      });
    }
  };
}

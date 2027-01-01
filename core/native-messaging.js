const EXPECTED_HELPER = "1.0.0";
const HOST = "webflow_helper";

export function nativeHelper(runtime) {
  let port;
  let sequence = 0;
  let route = null;
  let revision = null;
  let verified = false;
  let desired = null;
  let queue = Promise.resolve();
  let state = { connection: "idle", running: false, synchronized: false, version: null, error: null };
  const waiting = new Map();
  function invalidate(error) {
    route = null;
    revision = null;
    verified = false;
    state = { ...state, connection: "unavailable", running: false, synchronized: false, error };
  }
  function disconnect(error, notify = true) {
    const connection = port;
    port = null;
    if (notify) connection?.disconnect();
    invalidate(error);
    for (const request of waiting.values()) {
      clearTimeout(request.timer);
      request.reject(new Error(error ?? "native_disconnected"));
    }
    waiting.clear();
  }
  function checkVersion(reply) {
    const version = typeof reply?.version === "string" && /^\d+\.\d+\.\d+$/.test(reply.version)
      ? reply.version : "unknown";
    if (!version.startsWith("1.")) {
      state = { ...state, version };
      const error = `helper_version_mismatch:${version}:${EXPECTED_HELPER}`;
      disconnect(error);
      throw new Error(error);
    }
    verified = true;
  }
  function rpc(action, fields = {}) {
    if (!port) {
      const connected = runtime.connectNative(HOST);
      port = connected;
      connected.onMessage.addListener(reply => {
        if (port !== connected || !reply || typeof reply.ok !== "boolean") return;
        const request = waiting.get(reply.id);
        if (!request) return;
        waiting.delete(reply.id);
        clearTimeout(request.timer);
        request.resolve(reply);
      });
      connected.onDisconnect.addListener(() => {
        if (port !== connected) return;
        disconnect("native_disconnected_or_not_installed", false);
      });
    }
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        disconnect("native_timeout");
      }, 12000);
      waiting.set(id, { resolve, reject, timer });
      try { port.postMessage({ id, action, ...fields }); }
      catch {
        disconnect("native_send_failed");
      }
    });
  }

  function run(operation) {
    const job = queue.then(operation);
    queue = job.catch(error => invalidate(error.message));
    return job;
  }
  function consume(reply) {
    checkVersion(reply);
    const valid = Number.isInteger(reply.port) && reply.port > 0 && reply.port <= 65535 &&
      typeof reply.authorization === "string" && /^Basic [A-Za-z0-9+/=]+$/.test(reply.authorization);
    route = valid && revision && reply.revision === revision && revision === desired?.revision
      ? { type: "http", host: "127.0.0.1", port: reply.port, proxyAuthorizationHeader: reply.authorization } : null;
    state = { connection: "connected", version: reply.version ?? null,
      running: Boolean(valid), synchronized: Boolean(revision && reply.revision === revision &&
        revision === desired?.revision), error: reply.error ?? null };
    return state;
  }
  async function sync() {
    const config = desired;
    if (!config || revision === config.revision) return;
    const reply = await rpc("sync", config);
    if (!reply.ok || reply.revision !== config.revision) {
      revision = null;
      consume(reply);
      throw new Error(reply.error ?? "sync_unconfirmed");
    }
    revision = config.revision;
    consume(reply);
  }

  return {
    state: () => state,
    route: () => route,
    close: () => disconnect(null),
    configure(mappings) {
      route = null;
      state = { ...state, synchronized: false };
      desired = { revision: crypto.randomUUID(),
        mappings: mappings.filter(item => item.enabled).map(({ domain, ip, port }) => ({ domain, ip, port: port ?? 0 })) };
      if (port) void run(sync).catch(() => {});
    },
    control(action) {
      return run(async () => {
        if (!verified && action === "stop") consume(await rpc("status"));
        const reply = await rpc(action === "start" ? "status" : action);
        consume(reply);
        if (!reply.ok) throw new Error(reply.error);
        if (action === "start") {
          await sync();
          const started = await rpc("start");
          consume(started);
          if (!started.ok) throw new Error(started.error);
        } else if (action === "status") {
          await sync();
        }
        return state;
      });
    },
    test(fields) {
      return run(async () => {
        if (fields.proxyType === "map" && !route) throw new Error("Start and synchronize the Helper first.");
        if (!verified) consume(await rpc("status"));
        const result = await rpc("test", fields);
        consume(result);
        return { ok: result.ok, status: result.status ?? null, elapsedMs: result.elapsedMs ?? 0,
          type: fields.proxyType, error: result.error ?? null, time: new Date().toISOString() };
      });
    }
  };
}

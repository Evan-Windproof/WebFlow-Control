# Privacy Policy

WebFlow Control performs rule matching, configuration management, diagnostics, and request logging locally. It has no analytics, telemetry, tracking, remote configuration, or background connectivity probes.

- Proxy profiles, mappings, rules, and preferences are stored locally in the browser.
- Logs are off by default. When enabled, the session stores up to 300 entries with domain, protocol, decision, and available network outcome. Logs exclude private windows, URL paths, query strings, request headers, and request bodies. Turning logging off stops collection. The existing session entries can be cleared manually.
- The optional Helper receives enabled mappings and user-initiated test requests over Native Messaging. It listens on loopback and forwards MAP traffic only to configured destinations. HTTPS tunnels preserve encrypted traffic and browser certificate verification.
- Selecting a proxy intentionally sends eligible traffic through that proxy. An explicit connection test sends one request to the user-entered URL. Proxy operators and destinations independently handle that traffic.
- Configuration, logs, and diagnostics are exported only by explicit user action. Configuration exports include the user-configured addresses and rules. Diagnostic exports omit those addresses, domains, credentials, and test URLs.

Uninstalling the extension removes its browser-managed data according to browser behavior. Downloaded exports and installed Helper files can be removed separately.

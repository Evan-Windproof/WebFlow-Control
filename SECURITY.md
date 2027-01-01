# Security

Report a security issue through [GitHub private vulnerability reporting](https://github.com/Evan-Windproof/WebFlow-Control/security/advisories/new) if enabled. Include the extension and Helper versions, platform, and minimal reproduction with sensitive values removed.

## v1.0.0 review

| Area | Controls and review outcomes |
| --- | --- |
| Extension privileges | Firefox MV3 with packaged scripts and default extension-page CSP. Host access and Native Messaging are optional. System remains the first-install mode. Permission and proxy-control status are checked when routing. |
| Messages and rendering | Runtime messages are restricted to the extension and the options or popup page when Firefox supplies a sender URL. UI uses text nodes and property assignment for user-controlled names, endpoints, and log data. |
| Configuration and storage | Imports are size and version checked, validated for duplicate IDs and references, and normalized through a field allowlist before applying. Merge retains the active preferences. Replace shows a confirmation. |
| Routing and private windows | Eligible PROXY and MAP routes terminate their failover chain. An unavailable MAP is blocked rather than delegated to the user's original proxy. Private requests are subject to Firefox permissions and excluded from request logs. |
| Native Messaging | Host manifest authorizes the existing extension ID. The extension checks a compatible Helper major version before sending mapping data or a probe URL. Reply IDs and sync revisions are checked. Native messages have bounded size and timeouts. |
| Local proxy | Bound to IPv4 loopback with a random port and per-start credential. Challenges receive credentials only on a matching MAP request from the current loopback listener. Targets are configured literal IPs. HTTP strips proxy credentials and hop-by-hop headers; CONNECT tunnels preserve browser TLS validation. |
| Resources | At most 128 accepted Helper TCP sockets including tunnels and idle clients. Reads, writes, dialing, and native probes are bounded. Stop closes listening and active connections. |

The review included source inspection, automated tests, and controlled Firefox testing. Local OS account compromise, browser-protected traffic, and arbitrary interference by other installed extensions are outside the protection this extension can provide.

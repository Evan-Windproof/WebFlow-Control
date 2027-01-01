# WebFlow Control

English · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md)

WebFlow Control is a dependency-free, local-first Firefox and LibreWolf extension for proxy profiles and request rules. Version 1.0.0 supports English, Simplified Chinese, and Traditional Chinese. Use **Settings → Configuration → Language** to follow the browser or choose a language. The same page has light, dark, and system theme options.

## Install the extension

Use desktop Firefox or LibreWolf 140 or later. For temporary testing, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select `webflow-control-1.0.0.zip` or an extracted `manifest.json`. Temporary installations are removed on restart. Permanent installation uses a Mozilla-signed XPI obtained through Mozilla Add-ons or the applicable official signing channel. The release ZIP is an unsigned test artifact.

## Proxy profiles and modes

Add named HTTP, HTTPS, or SOCKS5 profiles under **Proxy Nodes**. HTTP and HTTPS describe the transport to the proxy. SOCKS5 resolves target names at the proxy. A profile can be selected as the default, edited, or deleted.

| Mode | Behavior |
| --- | --- |
| System | Restores or preserves the browser's existing proxy policy. |
| Direct | Requests browser-wide direct routing. Firefox requires private-window access for this setting. |
| Global | Routes eligible requests through the selected proxy. |
| Rule | Evaluates enabled rules in priority order and takes the first match. |

Global, Rule, and optional request logs require explicit site access. Protected browser requests and inaccessible private windows remain under browser policy. If control is unavailable, inspect the effective mode and permissions in the popup.

Rules match `DOMAIN`, `DOMAIN-SUFFIX`, `DOMAIN-KEYWORD`, `IP-CIDR`, `IP-CIDR6`, or `MATCH`. CIDR uses literal IPs in the request URL. Actions are `DIRECT`, `PROXY`, `REJECT`, `SYSTEM`, and `MAP`. The initial default action is SYSTEM. **Rule Tester** simulates a decision locally.

## Install the Helper on Linux

Helper is optional for the original proxy modes and rules. It is required for MAP and connection tests. The release provides separate Linux x86-64 and ARM64 installer archives. Verify them against `SHA256SUMS`, extract the matching archive, and run these commands as your normal user:

```sh
sh install.sh install both
sh install.sh check both
```

Use `firefox` or `librewolf` for a single browser. Use `update` with a new archive, then restart the extension. Use `uninstall` after stopping Helper. In the extension, select **Diagnostics → Start Helper**, allow Native Messaging, and confirm synchronization. Sandboxed builds can require package-specific integration. See [Helper installation details](helper/native-messaging/INSTALL.md).

### Example local mapping

1. Run a test web server on the same machine, for example `python3 -m http.server 8000 --bind 127.0.0.1` from a directory of sample files.
2. Under **Hosts**, add `portal.example.test` → `127.0.0.1` with target port `8000`.
3. Create a **DOMAIN** rule for `portal.example.test`, choose **MAP**, and select that mapping. Move it above overlapping rules.
4. Start Helper, select **Rule**, grant site access, then visit `http://portal.example.test/`. The address bar and the upstream Host retain the mapped domain.
5. For HTTPS, run an HTTPS server with a certificate trusted by the browser and valid for the mapped domain. Helper passes the TLS connection through CONNECT; the browser validates the certificate.

## Logs, backups, and diagnostics

- **Network Logs** is off by default. It keeps up to 300 domain-level entries per session and excludes private windows. Search, filter, clear, or explicitly export entries.
- **Test Connection** sends one request through the selected node or mapping to the URL you provide. It does not follow redirects. System and browser trust stores can differ.
- **Configuration** previews JSON imports before Merge or Replace. Merge retains the current mode, theme, language, and default action. Upgrades from v0.1.0, v0.2.0, and v0.3.0 preserve supported settings.
- **Diagnostics** shows effective control, permissions, native connection, version, and mapping sync. Exported reports omit hostnames, proxy addresses, and credentials.

If MAP does not work, confirm the rule's priority, its mapping's enabled state, host permissions, the installed Helper version, and the connection status. If HTTPS reports a certificate error, verify the target certificate for the original domain. Review [privacy](PRIVACY.md) and [security](SECURITY.md) for behavior and limits.

## Build, test, and release

Use Node.js 20+, npm, Python 3, and Go 1.24+. Go race tests also require a supported C compiler.

```sh
npm test
npm run build
node scripts/benchmark.js
(cd helper && go test ./... && go test -race ./... && go vet ./...)
scripts/release-artifacts.sh
```

For browser packaging, run `web-ext lint` against a fresh extraction of the ZIP. For local testing, repeat the four modes, MAP with HTTP and trusted HTTPS, permission changes, and loading in Firefox and LibreWolf. See the [validation report](release/VALIDATION.md), [release workflow](release/RELEASE.md), and [changelog](CHANGELOG.md).

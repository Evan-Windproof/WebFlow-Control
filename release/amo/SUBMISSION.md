# Mozilla Add-ons submission

- **Name** WebFlow Control
- **Firefox ID** `webflow-control@evan-windproof`
- **Version** 1.0.0 · desktop Firefox 140+
- **Summary** Manage browser proxies, choose per-site request rules, and optionally map domains through a local Helper.
- **简体描述** 管理浏览器代理和网站请求规则，可通过本地 Helper 自定义域名映射。
- **繁體描述** 管理瀏覽器代理及網站請求規則，並可使用本機 Helper 自訂網域對應。

## Reviewer notes

The ZIP contains authored JavaScript, HTML, CSS, locale catalogs, and artwork. There is no transpilation, bundling, remote script, or runtime dependency. The full source and tests are in the repository. From the source root, run `npm run build` with Node.js 20+ and Python 3 to reproduce the upload ZIP. The Go Helper is built separately and does not ship in the extension ZIP.

- **storage** Local settings, opt-in session logs, and temporary status.
- **proxy** Explicit user-selected proxy modes and rule decisions.
- **webRequest**, **webRequestBlocking** Apply reject and unavailable-MAP decisions, deliver loopback proxy authentication for a matched MAP, and observe coarse outcomes.
- **optional <all_urls>** Requested only when a user enables Global, Rule, or request logs.
- **optional nativeMessaging** Requested when the user initiates Helper control or connection testing. The extension remains functional without Helper for non-MAP rules and the existing modes.
- Firefox requests private-window access separately. This is needed for Firefox's global Direct setting and may optionally let eligible Rule/Global traffic be processed there. The logger excludes private windows.

No data is transmitted to the developer. Optional user-selected proxies and test destinations receive the user's traffic as part of the feature. See [Privacy Policy](../../PRIVACY.md).

## Submission assets

- [Extension icon](../../icons/icon-128.png)
- [Rules screenshot](screenshots/rules-en.png)
- [Popup screenshot](screenshots/popup-en.png)

Screenshots use an isolated test profile and synthetic configuration. The ZIP is an unsigned test build. For permanent installation, install the signed XPI returned by Mozilla or use the official Add-ons listing after approval.

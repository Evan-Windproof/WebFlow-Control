# v1.0.0 validation report

## Cloud results

| Check | Result |
| --- | --- |
| JavaScript | 25 tests passed, including translation key and placeholder parity, first-match ordering, import handling, all three prior configuration versions, and incompatible Helper negotiation. |
| Go | Unit tests, race tests, and vet passed. Covered socket limits, proxy authorization and forwarding scope, concurrency, IPv6, CONNECT and certificate validation, framing, and probe deadlines. |
| Firefox ESR 153.9.0 | Ran in an isolated profile with local fixtures. Verified all four modes, HTTP/HTTPS/SOCKS5 and SOCKS5 remote DNS, manual and PAC routing, Native Messaging, MAP HTTP Host and HTTPS TLS, REJECT, Helper stop, permissions revocation, and three-language switching and persistence. Connection test passed for HTTP, HTTPS, SOCKS5, and MAP. Verified light and dark themes and domain-only request logs. |
| Mozilla web-ext lint | Zero errors, with one inherited Android minimum-version warning. The supported desktop minimum remains Firefox 140. |
| Installer | Install/check for both browsers, update Firefox, and separate uninstall verified against an isolated Linux x86-64 home directory. |
| Artifacts | Built the unsigned extension ZIP and both Linux architectures. SHA256SUMS verifies all five downloadable artifacts. |

The browser fixture supplied scoped test permissions and a temporary Native Messaging manifest. It used a test CA trusted only by the fixture, with normal certificate verification. The ARM64 binary was cross-compiled and inspected on x86-64.

## Performance

Node.js v24.22.3 in Codex Cloud, 5,001 mixed rules, seven samples with 10,000 requests each. The benchmark asserts decisions and reports the median. The compile sample includes loading and normalizing rule data in both revisions.

| Measurement | Phase 3 linear rules | Phase 4 indexed rules |
| --- | ---: | ---: |
| 10,000 requests, median | 890.02 ms | 22.35 ms |
| Compile, one cold sample | 47.55 ms | 65.42 ms |

In this predominantly domain-rule workload, median match time was about 40× faster after indexing. The workload does not measure browser network latency, memory, or a keyword/CIDR-heavy configuration. Log completion now uses ID lookup instead of scanning the ring, and the popup reads only the logging flag. There is no claim of a measured memory or CPU improvement in the Helper.

Reproduce the comparison from the repository root:

```sh
baseline=$(mktemp -d)
git archive 284a906 core package.json | tar -x -C "$baseline"
node scripts/benchmark.js "$baseline/core/rules.js"
node scripts/benchmark.js
```

## Local acceptance before publication

- Run Firefox 140 and LibreWolf on the target platforms. Test native permission dialogs, actual private windows, an independently controlling proxy extension, and keyboard navigation at narrow widths.
- Run the installer and Helper on native ARM64 and under any intended Linux browser sandbox. Exercise install, update, uninstall, and connection checks with a normal profile.
- Repeat config import/replace preview, logs and diagnostics export, and proxy/Hosts editing using all three locales.
- Sign through Mozilla and validate that the signed package installs and upgrades with the existing extension ID.

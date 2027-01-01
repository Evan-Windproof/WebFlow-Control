# WebFlow Helper 1.0.0

Extract the archive for your Linux architecture. Run these commands from the
extracted directory with your normal user account. The installer uses Python 3
and common Linux shell tools.

```sh
sh install.sh install both
sh install.sh check both
```

Use `firefox` or `librewolf` instead of `both` to target one browser. To upgrade,
run `sh install.sh update both`, then restart the extension so it reconnects to
the new process. To remove it, stop Helper in the extension and run
`sh install.sh uninstall both`.

In WebFlow Control, open **Settings → Diagnostics → Start Helper**, then grant
Native Messaging access. Sandboxed browser packages may require their own
Native Messaging setup. The installer checks the executable and manifest,
while **Check Helper** tests communication from the browser.

For cross-platform downloads, check the archive against `SHA256SUMS` before
extracting it.

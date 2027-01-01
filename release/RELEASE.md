# v1.0.0 release workflow

1. Review [the validation report](VALIDATION.md) and complete the local acceptance checklist.
2. Rebuild with `scripts/release-artifacts.sh` from the intended commit. Run `cd dist && sha256sum -c SHA256SUMS`.
3. Use the `v1.0.0` draft targeting the release commit and [trilingual notes](NOTES.md). Attach the unsigned extension ZIP, both raw Helper executables, both installer archives, and SHA256SUMS.
4. Use the official Mozilla Add-ons developer workflow for a listed or unlisted Firefox extension. Submit the extension ZIP and the [review material](amo/SUBMISSION.md). Use the existing extension ID. Share a signed XPI only after signing succeeds and verify the file in both supported browsers. If the XPI is added to the release, regenerate SHA256SUMS to include it.
5. After local acceptance, merge the release branch as appropriate, confirm the tag points to the accepted commit, and publish the GitHub Release from its draft. Keep the unsigned test ZIP and signed XPI separately named.

GitHub drafts and local tags are release preparation. They do not indicate signing or publication.

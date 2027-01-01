import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

root = Path(__file__).resolve().parents[1]
manifest = root / "manifest.json"
version = json.loads(manifest.read_text(encoding="utf-8"))["version"]
files = [manifest, root / "LICENSE"]
for directory in ("_locales", "background", "core", "icons", "options", "popup", "ui"):
    files.extend(path for path in (root / directory).rglob("*") if path.is_file())
dist = root / "dist"
dist.mkdir(exist_ok=True)
output = dist / f"webflow-control-{version}.zip"
with ZipFile(output, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
    for path in sorted(files):
        entry = ZipInfo(path.relative_to(root).as_posix(), date_time=(2020, 1, 1, 0, 0, 0))
        entry.compress_type = ZIP_DEFLATED
        entry.external_attr = 0o644 << 16
        archive.writestr(entry, path.read_bytes())
print(output.relative_to(root))

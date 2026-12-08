#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
version="${PACKAGE_VERSION:?Set PACKAGE_VERSION from the VOS release tag}"
[[ "$version" == "$(cat "$root/VERSION")" ]]
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+-vos\.(0[1-9]|[1-9][0-9])$ ]]

mkdir -p "$root/dist"
stage="$(mktemp -d "$root/dist/.staging.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
for target in amd arm; do
  image="$(python3 "$root/scripts/release_images.py" read "$target" "$version")"
  printf 'OPENCHAMBER_%s_IMAGE=%s\n' "$(printf '%s' "$target" | tr '[:lower:]' '[:upper:]')" "$image" >> "$stage/.env"
  printf '%s\n' "$image"
done
for file in manifest.yml docker-compose.yml configs.yml routers.yml README.zh-CN.md README.en.md; do
  sed "s/__APP_VERSION__/$version/g" "$root/src/$file" > "$stage/$file"
done
cp "$root/src/icon.png" "$stage/icon.png"
python3 "$root/scripts/resolve_dependencies.py" "$stage/manifest.yml" --repositories "$root/dependency-releases.json"
python3 - "$stage" "$version" <<'PY'
import re
import sys
from pathlib import Path

import yaml

root, version = Path(sys.argv[1]), sys.argv[2]
expected = {".env", "manifest.yml", "docker-compose.yml", "configs.yml", "routers.yml",
            "README.zh-CN.md", "README.en.md", "icon.png"}
assert {file.name for file in root.iterdir()} == expected
images = dict(line.split("=", 1) for line in (root / ".env").read_text().splitlines())
compose_path = root / "docker-compose.yml"
compose_text = re.sub(r"\$\{(OPENCHAMBER_[A-Z]+_IMAGE)\}", lambda match: images[match[1]], compose_path.read_text())
compose_path.write_text(compose_text)
for name in expected - {"icon.png"}:
    assert "__APP_VERSION__" not in (root / name).read_text(), name
assert not re.search(r"\$\{[^}]+_IMAGE\}", compose_text)
compose = yaml.safe_load(compose_text)
assert compose["networks"]["vos_default"]["external"] is True
manifest = yaml.safe_load((root / "manifest.yml").read_text())
assert manifest["version"] == version
for profile in manifest["profiles"]:
    for field in ("title", "description"):
        localized = profile.get(field) or {}
        assert all(localized.get(language) for language in ("zh-CN", "en")), (profile["name"], field)
profiles = {profile["name"] for profile in manifest["profiles"]}
assert profiles == {"amd-cpu", "arm-cpu"}
assert {p for svc in compose["services"].values() for p in svc["profiles"]} == profiles
for target in ("amd", "arm"):
    service = compose["services"][f"openchamber-{target}"]
    assert service["profiles"] == [f"{target}-cpu"]
    assert re.fullmatch(r"[a-z0-9.-]+\.[a-z]+/[^:]+:[\w.-]+", service["image"])
    assert service["image"] == images[f"OPENCHAMBER_{target.upper()}_IMAGE"]
    assert "openchamber" in service["networks"]["vos_default"]["aliases"]
routing = yaml.safe_load((root / "routers.yml").read_text())
assert routing["router-type"] == "structured"
routers = routing["routers"]
assert len(routers) == 5
page, guide, bot, operations, diagnostics = routers
assert (guide["kind"], guide["id"], guide["embed"]) == ("page", "vos-guide", True)
assert guide["iframe-src"] == "/app/com.ictrek.openchamber/_vos/help"
assert (bot["kind"], bot["id"], bot["embed"]) == ("page", "im-bot", True)
assert bot["iframe-src"] == "/app/com.ictrek.openchamber/_vos/bots"
assert (operations["kind"], operations["id"], operations["embed"]) == ("page", "api-operations", True)
assert operations["iframe-src"] == "/app/com.ictrek.openchamber/_vos/api-operations"
assert (diagnostics["kind"], diagnostics["id"], diagnostics["embed"]) == ("page", "diagnostics", True)
assert diagnostics["iframe-src"] == "/app/com.ictrek.openchamber/_vos/diagnostics"
assert (page["kind"], page["id"]) == ("page", "openchamber")
assert page["iframe-src"] == f"/app/com.ictrek.openchamber/?v={version}"
assert page["entry-point"] is True and page["embed"] is True
assert yaml.safe_load((root / "configs.yml").read_text()) == {"configs": []}
PY
tar -czf "$stage/app.tar.gz" -C "$stage" .env manifest.yml docker-compose.yml configs.yml routers.yml README.zh-CN.md README.en.md icon.png
package="$root/dist/openchamber_${version}_pull.tar"
tar -cf "$stage/package.tar" -C "$stage" app.tar.gz
[[ "$(tar -tf "$stage/package.tar")" == app.tar.gz ]]
mv "$stage/package.tar" "$package"
printf '%s\n' "$package"

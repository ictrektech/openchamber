#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

if [[ $# -gt 1 || ( $# == 1 && $1 != --dry-run ) ]]; then
  echo "Usage: $0 [--dry-run]" >&2
  exit 2
fi
current="$(cat ictrek.app/VERSION 2>/dev/null || true)"
upstream="$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')"
[[ "$upstream" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
next=1
if [[ "$current" == "$upstream"-vos.* ]]; then
  counter="${current##*.}"
  [[ "$counter" =~ ^(0[1-9]|[1-9][0-9])$ ]]
  next=$((10#$counter + 1))
fi
if (( next > 99 )); then
  echo "VOS counter exhausted for upstream $upstream" >&2
  exit 1
fi
version="$(printf '%s-vos.%02d' "$upstream" "$next")"
if [[ "${1:-}" == --dry-run ]]; then
  printf '%s\n' "$version"
  exit
fi
[[ -z "$(git status --porcelain)" ]] || { echo "Commit all release changes first" >&2; exit 1; }
trigger="vos-openchamber-v$version"
public="v$version"
[[ -z "$(git ls-remote --tags origin "refs/tags/$trigger" "refs/tags/$public")" ]] || {
  echo "Release tag already exists for $version" >&2; exit 1;
}
for tag in "$trigger" "$public"; do
  if git show-ref --verify --quiet "refs/tags/$tag"; then
    echo "Local tag already exists: $tag" >&2
    exit 1
  fi
done
printf '%s\n' "$version" > ictrek.app/VERSION
git add ictrek.app/VERSION
git commit -m "chore: release openchamber $version for VOS"
git tag "$trigger"
git push --atomic origin HEAD "refs/tags/$trigger"

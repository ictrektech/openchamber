#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 6 || $# -gt 7 || $1 != --target || $3 != --sheet || $5 != --version ]]; then
  echo "Usage: $0 --target amd|arm --sheet SHEET --version X.Y.Z-vos.NN [--local-only|--publish-existing]" >&2
  exit 2
fi
target="$2"
sheet="$4"
version="$6"
mode="${7:-}"
[[ -z "$mode" || "$mode" == --local-only || "$mode" == --publish-existing ]]
case "$target:$sheet:$(uname -m)" in
  amd:AMD_with_cuda:x86_64) platform=linux/amd64 ;;
  arm:ARM_without_cuda:aarch64|arm:ARM_without_cuda:arm64) platform=linux/arm64 ;;
  *) echo "Build host architecture and Feishu sheet must match the target" >&2; exit 2 ;;
esac
root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
upstream="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$root/package.json")"
[[ "$version" == "$upstream"-vos.* && "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+-vos\.(0[1-9]|[1-9][0-9])$ ]]
day="$(TZ=Asia/Shanghai date +%Y%m%d)"
image="swr.cn-southwest-2.myhuaweicloud.com/ictrek/openchamber:${target}_${day}_${version}"
if [[ "$mode" != --local-only && ! -r "${FEISHU_CONFIG_FILE:-$HOME/.feishu.json}" ]]; then
  echo "Missing write-capable Feishu configuration" >&2
  exit 1
fi
if [[ "$mode" == --publish-existing ]]; then
  actual="$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")"
  [[ "$actual" == "$platform" ]] || { echo "Tested image does not match $platform" >&2; exit 1; }
else
  docker buildx build --platform "$platform" --load --provenance=false --sbom=false \
    --build-arg "BUN_CONFIG_REGISTRY=${NPM_REGISTRY:-https://registry.npmjs.org}" \
    --build-arg OPENCHAMBER_WEB_BASE=/app/com.ictrek.openchamber/ \
    --target vos -f "$root/Dockerfile" -t "$image" "$root"
fi
if [[ "$mode" != --local-only ]]; then
  docker push "$image"
  docker manifest inspect "$image" >/dev/null
  registered="$(python3 "$root/ictrek.app/scripts/release_images.py" write "$target" "$version" --sheet "$sheet")"
  [[ "$registered" == "$image" ]]
fi
printf '%s\n' "$image"

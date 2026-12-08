#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
output_dir="$(realpath -m "${1:?usage: package-web-assets.sh OUTPUT_DIR}")"
stage_dir="$(mktemp -d)"
port="${NOSMO_ANDROID_PACK_PORT:-4181}"
cd "$project_dir"

cleanup() {
  if [[ -n "${web_pid:-}" ]]; then
    kill "$web_pid" 2>/dev/null || true
  fi
  rm -rf "$stage_dir"
}
trap cleanup EXIT

npm run build
WRANGLER_LOG_PATH=.wrangler/wrangler.log node_modules/.bin/vinext start --host 127.0.0.1 --port "$port" >"$stage_dir/work-server.log" 2>&1 &
web_pid=$!
for attempt in $(seq 1 30); do
  if ! kill -0 "$web_pid" 2>/dev/null; then
    cat "$stage_dir/work-server.log" >&2
    exit 1
  fi
  if curl -fsS --max-time 2 "http://127.0.0.1:$port/" -o "$stage_dir/index.html" 2>/dev/null; then
    break
  fi
  sleep 1
done

# Bundle public assets and the anonymous page shell only. API routes stay on the pilot server.
mkdir "$stage_dir/web"
cp -a dist/client/. "$stage_dir/web/"
node --input-type=module - "$stage_dir" <<'NODE'
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const directory = process.argv[2];
const html = readFileSync(join(directory, "index.html"), "utf8");
const assets = [...html.matchAll(/(?:href|src)="(\/assets\/[^"?#]+)"/g)].map(match => match[1]);
if (!html.includes("worker-bottom-nav") || !html.includes("</head>") ||
    !assets.some(asset => asset.endsWith(".js")) ||
    assets.some(asset => !existsSync(join(directory, "web", asset)))) {
  throw new Error("Worker page is missing its navigation or matching compiled assets");
}
writeFileSync(
  join(directory, "web", "index.html"),
  html.replace("</head>", '<meta name="nosmo-android-bundle" content="1"></head>'),
);
NODE
mkdir -p "$output_dir"
cp -a "$stage_dir/web" "$output_dir/"

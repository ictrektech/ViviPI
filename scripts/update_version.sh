#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(node -p 'require("./apps/desktop/package.json").version')
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && -z "$(git status --porcelain)" ]]
[[ "$(git branch --show-current)" == main ]]
[[ "$(git ls-remote origin refs/heads/main | cut -f1)" == "$(git rev-parse HEAD)" ]]
for tag in "v$version" "vivipi-v$version"; do
  existing=$(git ls-remote origin "refs/tags/$tag")
  if [[ -n "$existing" ]] || git show-ref --verify --quiet "refs/tags/$tag"; then
    echo "Existing release tag: $tag" >&2
    exit 1
  fi
done
git tag "vivipi-v$version"
git push origin "refs/tags/vivipi-v$version"

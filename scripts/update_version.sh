#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# == 0 || ( $# == 1 && $1 == --dry-run ) ]] || exit 2
version=$(node scripts/vivipi-version.mjs)
if [[ "${1:-}" == --dry-run ]]; then echo "$version"; exit 0; fi
[[ -z "$(git status --porcelain)" ]]
[[ "$(git branch --show-current)" == main ]]
[[ "$(git ls-remote origin refs/heads/main | cut -f1)" == "$(git rev-parse HEAD)" ]]
for tag in "v$version" "vivipi-v$version"; do
  existing=$(git ls-remote origin "refs/tags/$tag")
  if [[ -n "$existing" ]] || git show-ref --verify --quiet "refs/tags/$tag"; then
    echo "Existing release tag: $tag" >&2
    exit 1
  fi
done
printf '%s\n' "$version" > VERSION
git add -- VERSION
git commit --only -m "chore(release): prepare ViviPI $version" -m "Record the next desktop build for the imported PI Desktop source." -- VERSION
git push origin main
git tag "vivipi-v$version"
git push origin "refs/tags/vivipi-v$version"
# A newly registered workflow may miss a tag push. Dispatch that same tag
# only after checking GitHub for a matching run.
for attempt in 1 2 3 4; do
  sleep 5
  run=$(gh run list -R ictrektech/ViviPI --workflow vivipi.yml --branch "vivipi-v$version" --json url --jq '.[0].url // empty')
  if [[ -n "$run" ]]; then echo "$run"; exit 0; fi
done
gh workflow run vivipi.yml -R ictrektech/ViviPI --ref "vivipi-v$version"

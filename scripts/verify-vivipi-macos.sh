#!/usr/bin/env bash
set -euo pipefail
version="${1:?missing version}"
tag="v$version"
cd dist
shopt -s nullglob
proofs=("mac-$GITHUB_RUN_ID-"*.cms)
test "${#proofs[@]}" -eq 1
proof="${proofs[0]}"
attempt="${proof%.cms}"
attempt="${attempt##*-}"
[[ "$attempt" =~ ^[0-9]+$ && "$attempt" -le "$GITHUB_RUN_ATTEMPT" ]]
openssl cms -verify -binary -inform DER -in "$proof" -noverify -signer signer.pem -out manifest
test "$(grep -c 'BEGIN CERTIFICATE' signer.pem)" = 1
# Pin the Developer ID leaf that signs the release manifest.
test "$(openssl x509 -in signer.pem -outform DER | sha256sum | cut -d' ' -f1)" = '016da30a88c824f46e4fffa9d6e26e186a4005aa5d1f717683ae07b62d3b0932'
test "$(head -1 manifest)" = "$GITHUB_REPOSITORY $GITHUB_SHA $GITHUB_RUN_ID $attempt $version"
tail -n +2 manifest > checksums
for arch in arm64 x64; do
  for ext in dmg zip; do
    file="ViviPI-$version-mac-$arch.$ext"
    grep -Fxq "$file" < <(cut -c67- checksums)
    test -s "$file"
  done
done
test "$(wc -l < checksums)" -eq 4
sha256sum --strict --check checksums
test -s ViviPI-update.json

#!/usr/bin/env bash
# Validates the Bicep files with the official Microsoft Azure CLI container (no local az or bicep needed).
# Runs `az bicep build` (compile + type check against the bundled resource schemas) and `az bicep lint`.
# Does NOT contact Azure: no what-if, no subscription needed. Needs Docker.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
img="${AZ_CLI_IMAGE:-mcr.microsoft.com/azure-cli}"
echo "== az bicep build"
docker run --rm -v "$here":/work -w /work "$img" az bicep build --file main.bicep --stdout >/dev/null
echo "== az bicep lint"
docker run --rm -v "$here":/work -w /work "$img" az bicep lint --file main.bicep
echo "OK: main.bicep builds and lints"

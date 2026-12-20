#!/usr/bin/env bash
# Yalla Arabi — Build real yalla_arabi_tv.ipk and embed it inside Android APK assets
# Prerequisites:
#   npm install -g @webos-tools/cli

set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "${APP_DIR}/.." && pwd)"
OUT_DIR="${REPO_ROOT}/dist-webos"
ANDROID_ASSETS="${REPO_ROOT}/android-app/app/src/main/assets"

if ! command -v ares-package >/dev/null 2>&1; then
  echo "ERROR: ares-package not found. Install with: npm install -g @webos-tools/cli" >&2
  exit 1
fi

echo "1) Packaging LG webOS app from: ${APP_DIR}"
mkdir -p "${OUT_DIR}" "${ANDROID_ASSETS}"
rm -f "${OUT_DIR}"/com.yallaarabi.tv_*.ipk "${OUT_DIR}/yalla_arabi_tv.ipk"

ares-package "${APP_DIR}" -o "${OUT_DIR}"
BUILT_IPK="$(ls -t "${OUT_DIR}"/com.yallaarabi.tv_*.ipk | head -n 1)"

cp "${BUILT_IPK}" "${OUT_DIR}/yalla_arabi_tv.ipk"
cp "${BUILT_IPK}" "${ANDROID_ASSETS}/yalla_arabi_tv.ipk"

echo "2) Built package: ${OUT_DIR}/yalla_arabi_tv.ipk"
echo "3) Embedded into Android APK assets: ${ANDROID_ASSETS}/yalla_arabi_tv.ipk"

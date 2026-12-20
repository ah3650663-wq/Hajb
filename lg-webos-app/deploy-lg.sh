#!/usr/bin/env bash
# Yalla Arabi — LG webOS TV CLI Packaging & Installation Script
# Prerequisites:
#   npm install -g @webos-tools/cli
#   Enable Developer Mode + Key Server on your LG TV

set -euo pipefail

TV_ALIAS="${1:-lg-tv}"
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
OUT_DIR="${APP_DIR}/../dist-webos"

echo "1) Packaging LG webOS app from: ${APP_DIR}"
mkdir -p "${OUT_DIR}"
ares-package "${APP_DIR}" -o "${OUT_DIR}"

IPK_FILE="$(ls -t "${OUT_DIR}"/com.yallaarabi.tv_*.ipk | head -n 1)"
echo "2) Built package: ${IPK_FILE}"

echo "3) Installing onto device '${TV_ALIAS}'..."
ares-install "${IPK_FILE}" -d "${TV_ALIAS}"

echo "4) Launching com.yallaarabi.tv on '${TV_ALIAS}'..."
ares-launch com.yallaarabi.tv -d "${TV_ALIAS}"

echo "Done! Remember to press 'Extend Session' inside LG Developer Mode before it expires."

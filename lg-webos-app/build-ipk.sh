#!/usr/bin/env bash
# Yalla Arabi — Build real yalla_arabi_tv.ipk and embed it inside Android APK assets
# Prerequisites:
#   npm install -g @webos-tools/cli

set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "${APP_DIR}/.." && pwd)"
OUT_DIR="${REPO_ROOT}/dist-webos"
ANDROID_ASSETS="${REPO_ROOT}/android-app/app/src/main/assets"
PUBLIC_FONTS="${REPO_ROOT}/public/fonts"
LG_FONTS="${APP_DIR}/fonts"
FONT_FILES=(
  thmanyah-sans-Light.woff2
  thmanyah-sans-Regular.woff2
  thmanyah-sans-Medium.woff2
  thmanyah-sans-Bold.woff2
  thmanyah-sans-Black.woff2
)

if ! command -v ares-package >/dev/null 2>&1; then
  echo "ERROR: ares-package not found. Install with: npm install -g @webos-tools/cli" >&2
  exit 1
fi

echo "1) Packaging LG webOS app from: ${APP_DIR}"
mkdir -p "${OUT_DIR}" "${ANDROID_ASSETS}"
rm -f "${OUT_DIR}"/com.yallaarabi.tv_*.ipk "${OUT_DIR}/yalla_arabi_tv.ipk"

mkdir -p "${PUBLIC_FONTS}" "${LG_FONTS}"
for font in "${FONT_FILES[@]}"; do
  if [[ -s "${REPO_ROOT}/${font}" ]]; then
    mv "${REPO_ROOT}/${font}" "${PUBLIC_FONTS}/${font}"
    cp "${PUBLIC_FONTS}/${font}" "${LG_FONTS}/${font}"
  fi
  if [[ ! -s "${PUBLIC_FONTS}/${font}" || ! -s "${LG_FONTS}/${font}" ]]; then
    echo "ERROR: Missing Thmanyah Sans font ${font}; add the real font file at repository root or both font directories." >&2
    exit 1
  fi
  cmp -s "${PUBLIC_FONTS}/${font}" "${LG_FONTS}/${font}" || {
    echo "ERROR: Font copies differ: ${font}" >&2
    exit 1
  }
done

ares-package "${APP_DIR}" -o "${OUT_DIR}"
BUILT_IPK="$(ls -t "${OUT_DIR}"/com.yallaarabi.tv_*.ipk | head -n 1)"

IPK_FILES="$(mktemp)"
trap 'rm -f "${IPK_FILES}"' EXIT
if ar t "${BUILT_IPK}" >/dev/null 2>&1; then
  DATA_MEMBER="$(ar t "${BUILT_IPK}" | grep -E '^data\.tar(\.gz|\.xz|\.bz2)?$' | head -n 1)"
  [[ -n "${DATA_MEMBER}" ]] || {
    echo "ERROR: Could not find the app data archive inside ${BUILT_IPK}" >&2
    exit 1
  }
  case "${DATA_MEMBER}" in
    *.gz) ar p "${BUILT_IPK}" "${DATA_MEMBER}" | tar -tzf - > "${IPK_FILES}" ;;
    *.xz) ar p "${BUILT_IPK}" "${DATA_MEMBER}" | tar -tJf - > "${IPK_FILES}" ;;
    *.bz2) ar p "${BUILT_IPK}" "${DATA_MEMBER}" | tar -tjf - > "${IPK_FILES}" ;;
    *) ar p "${BUILT_IPK}" "${DATA_MEMBER}" | tar -tf - > "${IPK_FILES}" ;;
  esac
else
  tar -tf "${BUILT_IPK}" > "${IPK_FILES}"
fi
for font in "${FONT_FILES[@]}"; do
  grep -Eq "(^|/)fonts/${font}$" "${IPK_FILES}" || {
    echo "ERROR: ${font} is missing from the packaged webOS IPK." >&2
    exit 1
  }
done

cp "${BUILT_IPK}" "${OUT_DIR}/yalla_arabi_tv.ipk"
cp "${BUILT_IPK}" "${ANDROID_ASSETS}/yalla_arabi_tv.ipk"

echo "2) Built package: ${OUT_DIR}/yalla_arabi_tv.ipk"
echo "3) Embedded into Android APK assets: ${ANDROID_ASSETS}/yalla_arabi_tv.ipk"

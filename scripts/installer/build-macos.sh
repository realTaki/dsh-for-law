#!/usr/bin/env bash
set -euo pipefail

# Builds a macOS .dmg containing a .pkg installer that installs:
#   1. The untouched official DeepSeek Harness.app (preserving DeepSeek's signature)
#   2. @dsh-for-law/legal-suite pre-installed into the user's `desktop` profile
#
# Required env vars (typically populated by check-upstream.mjs):
#   DSH_MAC_URL       - Official DeepSeek Harness DMG URL
#   DSH_MAC_VERSION   - Official DeepSeek Harness version string
#   LAW_VERSION       - @dsh-for-law/legal-suite version from package.json
#
# Optional env vars:
#   DSH_MAC_SHA512                  - Expected base64 SHA-512 from stable-mac.yml
#   OUT_DIR                         - Output directory (defaults to ./dist-installer)
#   APPLE_INSTALLER_CERT_BASE64     - Base64-encoded Developer ID Installer .p12
#   APPLE_INSTALLER_CERT_PASSWORD   - Password for Installer .p12
#   APPLE_INSTALLER_IDENTITY        - e.g. "Developer ID Installer: Your Name (TEAMID)"
#   APPLE_APP_CERT_BASE64           - Optional Developer ID Application .p12 (for signing .dmg)
#   APPLE_APP_CERT_PASSWORD         - Password for Application .p12
#   APPLE_APP_IDENTITY              - e.g. "Developer ID Application: Your Name (TEAMID)"
#   APPLE_ID                        - Apple ID for notarytool
#   APPLE_APP_PASSWORD              - App-specific password for notarytool
#   APPLE_TEAM_ID                   - 10-char Apple Team ID for notarytool

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

: "${DSH_MAC_URL:?DSH_MAC_URL is required}"
: "${DSH_MAC_VERSION:?DSH_MAC_VERSION is required}"
: "${LAW_VERSION:?LAW_VERSION is required}"
node "${SCRIPT_DIR}/check-upstream.mjs" --assert-runtime "${DSH_MAC_VERSION}"

OUT_DIR="${OUT_DIR:-${REPO_ROOT}/dist-installer}"
ARCH_LABEL="${ARCH_LABEL:-mac-arm64}"

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/dsh-law-macos-build.XXXXXX")"
MOUNT_DIR="${WORK_DIR}/mnt"
KEYCHAIN_PATH=""

cleanup() {
  if [ -d "${MOUNT_DIR}" ] && mount | grep -q "${MOUNT_DIR}"; then
    hdiutil detach "${MOUNT_DIR}" -force >/dev/null 2>&1 || true
  fi
  if [ -n "${KEYCHAIN_PATH}" ] && [ -f "${KEYCHAIN_PATH}" ]; then
    security delete-keychain "${KEYCHAIN_PATH}" >/dev/null 2>&1 || true
  fi
  rm -rf "${WORK_DIR}"
}
trap cleanup EXIT

mkdir -p "${OUT_DIR}" "${MOUNT_DIR}"

echo "[build-macos] Packing @dsh-for-law/legal-suite tarball..."
PACK_DIR="${WORK_DIR}/pack"
mkdir -p "${PACK_DIR}"
TGZ_NAME="$(cd "${REPO_ROOT}" && npm pack --pack-destination "${PACK_DIR}" | tail -n 1 | tr -d '\r')"
node "${REPO_ROOT}/scripts/verify-rm2trash.mjs" --verify-archive "${PACK_DIR}/${TGZ_NAME}"
# Publish the exact verified payload installed by the desktop wrapper.
cp "${PACK_DIR}/${TGZ_NAME}" "${OUT_DIR}/${TGZ_NAME}"
(cd "${OUT_DIR}" && shasum -a 256 "${TGZ_NAME}" > "${TGZ_NAME}.sha256")

echo "[build-macos] Downloading official DeepSeek Harness DMG..."
UPSTREAM_DMG="${WORK_DIR}/deepseek-harness-upstream.dmg"
curl -fSL --retry 3 --retry-delay 5 -o "${UPSTREAM_DMG}" "${DSH_MAC_URL}"

if [ -n "${DSH_MAC_SHA512:-}" ]; then
  echo "[build-macos] Verifying upstream SHA-512..."
  ACTUAL_SHA512="$(openssl dgst -sha512 -binary "${UPSTREAM_DMG}" | openssl base64 -A)"
  if [ "${ACTUAL_SHA512}" != "${DSH_MAC_SHA512}" ]; then
    echo "[build-macos] ERROR: SHA-512 mismatch!"
    echo "  Expected: ${DSH_MAC_SHA512}"
    echo "  Actual:   ${ACTUAL_SHA512}"
    exit 1
  fi
  echo "[build-macos] SHA-512 verified."
fi

echo "[build-macos] Mounting official DMG and copying DeepSeek Harness.app untouched..."
hdiutil attach "${UPSTREAM_DMG}" -nobrowse -readonly -mountpoint "${MOUNT_DIR}" >/dev/null

APP_SRC="$(find "${MOUNT_DIR}" -maxdepth 2 -name "*.app" -type d | head -n 1)"
if [ -z "${APP_SRC}" ] || [ ! -d "${APP_SRC}" ]; then
  echo "[build-macos] ERROR: No .app bundle found inside upstream DMG"
  exit 1
fi
APP_NAME="$(basename "${APP_SRC}")"
echo "[build-macos] Found app bundle: ${APP_NAME}"
APP_VERSION="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "${APP_SRC}/Contents/Info.plist")"
node "${SCRIPT_DIR}/check-upstream.mjs" --assert-runtime "${APP_VERSION}"

PAYLOAD_ROOT="${WORK_DIR}/payload"
mkdir -p "${PAYLOAD_ROOT}/Applications" "${PAYLOAD_ROOT}/Library/Application Support/DSH Legal Suite"

# Use ditto so symlinks, xattrs, and DeepSeek's original code signature are preserved byte-for-byte.
ditto "${APP_SRC}" "${PAYLOAD_ROOT}/Applications/${APP_NAME}"
hdiutil detach "${MOUNT_DIR}" >/dev/null

echo "[build-macos] Verifying preserved upstream signature..."
codesign --verify --deep --strict --verbose=2 "${PAYLOAD_ROOT}/Applications/${APP_NAME}"

cp "${PACK_DIR}/${TGZ_NAME}" "${PAYLOAD_ROOT}/Library/Application Support/DSH Legal Suite/${TGZ_NAME}"

cat > "${PAYLOAD_ROOT}/Library/Application Support/DSH Legal Suite/bundle-meta.env" <<EOF
SUITE_TGZ_NAME="${TGZ_NAME}"
EOF

SCRIPTS_STAGE="${WORK_DIR}/scripts"
mkdir -p "${SCRIPTS_STAGE}"
cp "${SCRIPT_DIR}/macos/postinstall" "${SCRIPTS_STAGE}/postinstall"
chmod 755 "${SCRIPTS_STAGE}/postinstall"

# Disable bundle relocation so DeepSeek Harness.app always installs to /Applications.
COMPONENT_PLIST="${WORK_DIR}/component.plist"
pkgbuild --analyze --root "${PAYLOAD_ROOT}" "${COMPONENT_PLIST}" >/dev/null
/usr/libexec/PlistBuddy -c "Set :0:BundleIsRelocatable false" "${COMPONENT_PLIST}" 2>/dev/null || true

PKG_VERSION="${LAW_VERSION}"
COMPONENT_PKG="${WORK_DIR}/dsh-legal-suite-component.pkg"
DIST_XML="${WORK_DIR}/distribution.xml"
UNSIGNED_PKG="${WORK_DIR}/dsh-legal-suite-unsigned.pkg"

echo "[build-macos] Building component .pkg..."
pkgbuild \
  --root "${PAYLOAD_ROOT}" \
  --component-plist "${COMPONENT_PLIST}" \
  --scripts "${SCRIPTS_STAGE}" \
  --identifier "ai.dsh-for-law.legal-suite.desktop" \
  --version "${PKG_VERSION}" \
  --install-location "/" \
  "${COMPONENT_PKG}"

cat > "${DIST_XML}" <<EOF
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>DeepSeek Harness 法律工作台 (${LAW_VERSION} / DSH ${DSH_MAC_VERSION})</title>
  <options customize="never" require-scripts="false" hostArchitectures="arm64,x86_64"/>
  <domains enable_localSystem="true"/>
  <choices-outline>
    <line choice="default">
      <line choice="ai.dsh-for-law.legal-suite.desktop"/>
    </line>
  </choices-outline>
  <choice id="default"/>
  <choice id="ai.dsh-for-law.legal-suite.desktop" visible="false">
    <pkg-ref id="ai.dsh-for-law.legal-suite.desktop"/>
  </choice>
  <pkg-ref id="ai.dsh-for-law.legal-suite.desktop" version="${PKG_VERSION}" onConclusion="none">$(basename "${COMPONENT_PKG}")</pkg-ref>
</installer-gui-script>
EOF

echo "[build-macos] Building distribution .pkg..."
productbuild \
  --distribution "${DIST_XML}" \
  --package-path "${WORK_DIR}" \
  "${UNSIGNED_PKG}"

BASE_NAME="DSH-Legal-Suite-${LAW_VERSION}-dsh-${DSH_MAC_VERSION}-${ARCH_LABEL}"
FINAL_PKG="${WORK_DIR}/${BASE_NAME}.pkg"
FINAL_DMG="${OUT_DIR}/${BASE_NAME}.dmg"

setup_keychain() {
  if [ -n "${KEYCHAIN_PATH}" ]; then return; fi
  KEYCHAIN_PATH="${WORK_DIR}/build-signing.keychain-db"
  KEYCHAIN_PASS="$(openssl rand -hex 16)"
  security create-keychain -p "${KEYCHAIN_PASS}" "${KEYCHAIN_PATH}"
  security set-keychain-settings -lut 21600 "${KEYCHAIN_PATH}"
  security unlock-keychain -p "${KEYCHAIN_PASS}" "${KEYCHAIN_PATH}"
  security list-keychains -d user -s "${KEYCHAIN_PATH}" $(security list-keychains -d user | tr -d '"')
}

import_p12() {
  local b64="$1"
  local pass="$2"
  local label="$3"
  local p12_file="${WORK_DIR}/${label}.p12"
  printf '%s' "${b64}" | base64 --decode > "${p12_file}"
  security import "${p12_file}" -k "${KEYCHAIN_PATH}" -P "${pass}" -T /usr/bin/codesign -T /usr/bin/productsign -T /usr/bin/security >/dev/null
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "${KEYCHAIN_PASS}" "${KEYCHAIN_PATH}" >/dev/null
}

notarize_and_staple() {
  local target_file="$1"
  if [ -n "${APPLE_ID:-}" ] && [ -n "${APPLE_APP_PASSWORD:-}" ] && [ -n "${APPLE_TEAM_ID:-}" ]; then
    echo "[build-macos] Submitting $(basename "${target_file}") for Apple notarization..."
    xcrun notarytool submit "${target_file}" \
      --apple-id "${APPLE_ID}" \
      --password "${APPLE_APP_PASSWORD}" \
      --team-id "${APPLE_TEAM_ID}" \
      --wait
    xcrun stapler staple "${target_file}"
  else
    echo "[build-macos] Skipping notarization (APPLE_ID / APPLE_APP_PASSWORD / APPLE_TEAM_ID not set)."
  fi
}

if [ -n "${APPLE_INSTALLER_CERT_BASE64:-}" ] && [ -n "${APPLE_INSTALLER_IDENTITY:-}" ]; then
  echo "[build-macos] Signing .pkg with ${APPLE_INSTALLER_IDENTITY}..."
  setup_keychain
  import_p12 "${APPLE_INSTALLER_CERT_BASE64}" "${APPLE_INSTALLER_CERT_PASSWORD:-}" "installer"
  productsign --keychain "${KEYCHAIN_PATH}" --sign "${APPLE_INSTALLER_IDENTITY}" "${UNSIGNED_PKG}" "${FINAL_PKG}"
  notarize_and_staple "${FINAL_PKG}"
else
  echo "[build-macos] Skipping .pkg signing (APPLE_INSTALLER_CERT_BASE64 / APPLE_INSTALLER_IDENTITY not set)."
  mv "${UNSIGNED_PKG}" "${FINAL_PKG}"
fi

echo "[build-macos] Wrapping .pkg into .dmg..."
DMG_STAGE="${WORK_DIR}/dmg-stage"
mkdir -p "${DMG_STAGE}"
cp "${FINAL_PKG}" "${DMG_STAGE}/安装 DeepSeek Harness 法律工作台.pkg"

cat > "${DMG_STAGE}/安装说明.txt" <<EOF
DeepSeek Harness 法律工作台 (${LAW_VERSION})
内置官方 DeepSeek Harness Desktop ${DSH_MAC_VERSION}（保留官方原版签名）

安装步骤：
1. 双击「安装 DeepSeek Harness 法律工作台.pkg」并按提示完成安装。
2. 安装完成后，从「应用程序」打开 DeepSeek Harness 即可进入法律工作台。
3. 如未签名测试包触发 macOS 提示，请打开「系统设置 → 隐私与安全性」点击「仍要打开」。
EOF

rm -f "${FINAL_DMG}"
hdiutil create \
  -volname "DSH 法律工作台 ${LAW_VERSION}" \
  -srcfolder "${DMG_STAGE}" \
  -ov \
  -format UDZO \
  "${FINAL_DMG}" >/dev/null

if [ -n "${APPLE_APP_CERT_BASE64:-}" ] && [ -n "${APPLE_APP_IDENTITY:-}" ]; then
  echo "[build-macos] Signing .dmg with ${APPLE_APP_IDENTITY}..."
  setup_keychain
  import_p12 "${APPLE_APP_CERT_BASE64}" "${APPLE_APP_CERT_PASSWORD:-}" "application"
  codesign --keychain "${KEYCHAIN_PATH}" --sign "${APPLE_APP_IDENTITY}" --timestamp "${FINAL_DMG}"
  notarize_and_staple "${FINAL_DMG}"
fi

shasum -a 256 "${FINAL_DMG}" > "${FINAL_DMG}.sha256"
echo "[build-macos] Built: ${FINAL_DMG}"
cat "${FINAL_DMG}.sha256"

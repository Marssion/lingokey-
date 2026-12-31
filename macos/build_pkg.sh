#!/bin/bash
set -euo pipefail

# Build LingoKey.app (Universal arm64 + x86_64) and wrap into a macOS .pkg installer.
# Usage:
#   VERSION=1.0.0 bash macos/build_pkg.sh
# Optional signing environment variables:
#   APPLE_DEVELOPER_ID_APP        (e.g. "Developer ID Application: Name (TEAMID)")
#   APPLE_DEVELOPER_ID_INSTALLER  (e.g. "Developer ID Installer: Name (TEAMID)")

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

RAW_VERSION="${VERSION:-1.0.0}"
CLEAN_VERSION="${RAW_VERSION#v}"
BUNDLE_ID="com.lingokey.mac.overlay"
APP_NAME="LingoKey"
EXEC_NAME="LingoKeyMac"
DIST_DIR="$SCRIPT_DIR/dist"
WORK_DIR="$SCRIPT_DIR/.pkg-work"

rm -rf "$DIST_DIR" "$WORK_DIR"
mkdir -p "$DIST_DIR" "$WORK_DIR/payload" "$WORK_DIR/scripts"

echo "==> Building ${APP_NAME} v${CLEAN_VERSION}..."

ARCH_LABEL="Universal"
if swift build -c release --arch arm64 --arch x86_64; then
  BIN_PATH="$(swift build -c release --arch arm64 --arch x86_64 --show-bin-path)/${EXEC_NAME}"
else
  echo "==> Universal build unavailable on this host, falling back to native architecture..."
  swift build -c release
  BIN_PATH="$(swift build -c release --show-bin-path)/${EXEC_NAME}"
  ARCH_LABEL="$(uname -m)"
fi

if [ ! -f "$BIN_PATH" ]; then
  echo "Error: compiled binary not found at $BIN_PATH" >&2
  exit 1
fi

echo "==> Binary architecture info:"
lipo -info "$BIN_PATH" || file "$BIN_PATH"

APP_BUNDLE="$WORK_DIR/payload/${APP_NAME}.app"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"
cp "$BIN_PATH" "$APP_BUNDLE/Contents/MacOS/${EXEC_NAME}"
chmod +x "$APP_BUNDLE/Contents/MacOS/${EXEC_NAME}"

cat <<PLIST > "$APP_BUNDLE/Contents/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleIdentifier</key>
    <string>${BUNDLE_ID}</string>
    <key>CFBundleName</key>
    <string>${APP_NAME}</string>
    <key>CFBundleDisplayName</key>
    <string>${APP_NAME}</string>
    <key>CFBundleExecutable</key>
    <string>${EXEC_NAME}</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>${CLEAN_VERSION}</string>
    <key>CFBundleVersion</key>
    <string>${CLEAN_VERSION}</string>
    <key>LSMinimumSystemVersion</key>
    <string>13.0</string>
    <key>LSUIElement</key>
    <true/>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>NSAppTransportSecurity</key>
    <dict>
        <key>NSAllowsLocalNetworking</key>
        <true/>
        <key>NSAllowsArbitraryLoads</key>
        <true/>
    </dict>
</dict>
</plist>
PLIST

echo "==> Code signing ${APP_NAME}.app..."
if [ -n "${APPLE_DEVELOPER_ID_APP:-}" ]; then
  codesign --force --deep --options runtime --timestamp --sign "$APPLE_DEVELOPER_ID_APP" "$APP_BUNDLE"
else
  codesign --force --deep --sign - "$APP_BUNDLE"
fi

# Preinstall script: cleanly terminate any running LingoKeyMac before upgrading
cat <<'PREINSTALL' > "$WORK_DIR/scripts/preinstall"
#!/bin/bash
pkill -x LingoKeyMac 2>/dev/null || true
exit 0
PREINSTALL
chmod +x "$WORK_DIR/scripts/preinstall"

# Postinstall script: clear quarantine attribute on /Applications/LingoKey.app for smoother first launch
cat <<'POSTINSTALL' > "$WORK_DIR/scripts/postinstall"
#!/bin/bash
xattr -dr com.apple.quarantine "/Applications/LingoKey.app" 2>/dev/null || true
exit 0
POSTINSTALL
chmod +x "$WORK_DIR/scripts/postinstall"

COMPONENT_PKG="$WORK_DIR/${APP_NAME}-component.pkg"
FINAL_PKG="$DIST_DIR/${APP_NAME}-${CLEAN_VERSION}-macOS-${ARCH_LABEL}.pkg"
FINAL_ZIP="$DIST_DIR/${APP_NAME}-${CLEAN_VERSION}-macOS-${ARCH_LABEL}.zip"

echo "==> Building component package..."
pkgbuild \
  --root "$WORK_DIR/payload" \
  --identifier "$BUNDLE_ID" \
  --version "$CLEAN_VERSION" \
  --install-location "/Applications" \
  --scripts "$WORK_DIR/scripts" \
  "$COMPONENT_PKG"

cat <<DISTXML > "$WORK_DIR/distribution.xml"
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
    <title>${APP_NAME} ${CLEAN_VERSION}</title>
    <organization>${BUNDLE_ID}</organization>
    <domains enable_localSystem="true"/>
    <options customize="never" require-scripts="true" rootVolumeOnly="true"/>
    <volume-check>
        <allowed-os-versions>
            <os-version min="13.0"/>
        </allowed-os-versions>
    </volume-check>
    <choices-outline>
        <line choice="default">
            <line choice="${BUNDLE_ID}"/>
        </line>
    </choices-outline>
    <choice id="default"/>
    <choice id="${BUNDLE_ID}" visible="false">
        <pkg-ref id="${BUNDLE_ID}"/>
    </choice>
    <pkg-ref id="${BUNDLE_ID}" version="${CLEAN_VERSION}" onConclusion="none">${APP_NAME}-component.pkg</pkg-ref>
</installer-gui-script>
DISTXML

echo "==> Building final installer .pkg..."
PRODUCTBUILD_ARGS=(
  --distribution "$WORK_DIR/distribution.xml"
  --package-path "$WORK_DIR"
)
if [ -n "${APPLE_DEVELOPER_ID_INSTALLER:-}" ]; then
  PRODUCTBUILD_ARGS+=(--sign "$APPLE_DEVELOPER_ID_INSTALLER")
fi
productbuild "${PRODUCTBUILD_ARGS[@]}" "$FINAL_PKG"

echo "==> Creating backup .zip archive..."
ditto -c -k --sequesterRsrc --keepParent "$APP_BUNDLE" "$FINAL_ZIP"

echo "==> Generating SHA256SUMS.txt..."
(
  cd "$DIST_DIR"
  shasum -a 256 "$(basename "$FINAL_PKG")" "$(basename "$FINAL_ZIP")" > SHA256SUMS.txt
)

rm -rf "$WORK_DIR"

echo ""
echo "==> Build complete:"
ls -lh "$DIST_DIR"

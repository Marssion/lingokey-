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

echo "==> Building ${APP_NAME} v${CLEAN_VERSION} (Universal: arm64 + x86_64)..."

ARCH_LABEL="Universal"
UNIVERSAL_BIN="$WORK_DIR/${EXEC_NAME}"

build_slice() {
  local target_arch="$1"
  echo "==> Compiling ${target_arch} slice..." >&2
  swift build -c release --arch "$target_arch" >&2

  local candidate=".build/${target_arch}-apple-macosx/release/${EXEC_NAME}"
  if [ ! -f "$candidate" ]; then
    candidate="$(swift build -c release --arch "$target_arch" --show-bin-path)/${EXEC_NAME}"
  fi
  if [ ! -f "$candidate" ]; then
    echo "Error: compiled ${target_arch} binary not found (checked ${candidate})" >&2
    exit 1
  fi

  local found_archs
  found_archs="$(lipo -archs "$candidate")"
  echo "==> ${target_arch} slice ready: ${candidate} [${found_archs}]" >&2
  if [[ "$found_archs" != *"$target_arch"* ]]; then
    echo "Error: expected ${target_arch} slice in ${candidate}, got [${found_archs}]" >&2
    exit 1
  fi
  echo "$candidate"
}

ARM64_BIN="$(build_slice arm64)"
X86_64_BIN="$(build_slice x86_64)"

echo "==> Merging arm64 + x86_64 slices with lipo..."
lipo -create "$ARM64_BIN" "$X86_64_BIN" -output "$UNIVERSAL_BIN"

BIN_PATH="$UNIVERSAL_BIN"
FINAL_ARCHS="$(lipo -archs "$BIN_PATH")"
echo "==> Universal binary architecture info:"
lipo -info "$BIN_PATH"
file "$BIN_PATH"

if [[ "$FINAL_ARCHS" != *"arm64"* ]] || [[ "$FINAL_ARCHS" != *"x86_64"* ]]; then
  echo "Error: final binary is not Universal (found architectures: ${FINAL_ARCHS})" >&2
  exit 1
fi

APP_BUNDLE="$WORK_DIR/payload/${APP_NAME}.app"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources" "$WORK_DIR/resources"
cp "$BIN_PATH" "$APP_BUNDLE/Contents/MacOS/${EXEC_NAME}"
chmod +x "$APP_BUNDLE/Contents/MacOS/${EXEC_NAME}"

# Double-check binary inside .app bundle before signing
BUNDLED_ARCHS="$(lipo -archs "$APP_BUNDLE/Contents/MacOS/${EXEC_NAME}")"
if [[ "$BUNDLED_ARCHS" != *"arm64"* ]] || [[ "$BUNDLED_ARCHS" != *"x86_64"* ]]; then
  echo "Error: bundled binary missing architecture (${BUNDLED_ARCHS})" >&2
  exit 1
fi

ICON_SOURCE="$SCRIPT_DIR/Assets/AppIcon.png"
if [ -f "$ICON_SOURCE" ]; then
  echo "==> Generating Retina AppIcon.icns from Assets/AppIcon.png..."
  ICONSET_DIR="$WORK_DIR/AppIcon.iconset"
  mkdir -p "$ICONSET_DIR"
  sips -z 16 16     "$ICON_SOURCE" --out "$ICONSET_DIR/icon_16x16.png"      >/dev/null
  sips -z 32 32     "$ICON_SOURCE" --out "$ICONSET_DIR/icon_16x16@2x.png"   >/dev/null
  sips -z 32 32     "$ICON_SOURCE" --out "$ICONSET_DIR/icon_32x32.png"      >/dev/null
  sips -z 64 64     "$ICON_SOURCE" --out "$ICONSET_DIR/icon_32x32@2x.png"   >/dev/null
  sips -z 128 128   "$ICON_SOURCE" --out "$ICONSET_DIR/icon_128x128.png"    >/dev/null
  sips -z 256 256   "$ICON_SOURCE" --out "$ICONSET_DIR/icon_128x128@2x.png" >/dev/null
  sips -z 256 256   "$ICON_SOURCE" --out "$ICONSET_DIR/icon_256x256.png"    >/dev/null
  sips -z 512 512   "$ICON_SOURCE" --out "$ICONSET_DIR/icon_256x256@2x.png" >/dev/null
  sips -z 512 512   "$ICON_SOURCE" --out "$ICONSET_DIR/icon_512x512.png"    >/dev/null
  sips -z 1024 1024 "$ICON_SOURCE" --out "$ICONSET_DIR/icon_512x512@2x.png" >/dev/null
  iconutil -c icns "$ICONSET_DIR" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
  sips -z 160 160   "$ICON_SOURCE" --out "$WORK_DIR/resources/installer-logo.png" >/dev/null
fi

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
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundleIconName</key>
    <string>AppIcon</string>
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

touch "$APP_BUNDLE"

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

# Postinstall script: clear quarantine attribute on /Applications/LingoKey.app and refresh Finder/LaunchServices cache
cat <<'POSTINSTALL' > "$WORK_DIR/scripts/postinstall"
#!/bin/bash
xattr -dr com.apple.quarantine "/Applications/LingoKey.app" 2>/dev/null || true
touch "/Applications/LingoKey.app" 2>/dev/null || true
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "/Applications/LingoKey.app" 2>/dev/null || true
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

BG_XML=""
if [ -f "$WORK_DIR/resources/installer-logo.png" ]; then
  BG_XML='    <background file="installer-logo.png" mime-type="image/png" alignment="bottomleft" scaling="none"/>
    <background-darkAqua file="installer-logo.png" mime-type="image/png" alignment="bottomleft" scaling="none"/>'
fi

cat <<DISTXML > "$WORK_DIR/distribution.xml"
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
    <title>${APP_NAME} ${CLEAN_VERSION}</title>
    <organization>${BUNDLE_ID}</organization>
${BG_XML}
    <domains enable_localSystem="true"/>
    <options customize="never" require-scripts="true" rootVolumeOnly="true" hostArchitectures="x86_64,arm64"/>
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
  --resources "$WORK_DIR/resources"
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

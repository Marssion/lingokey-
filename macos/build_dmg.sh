#!/bin/bash
set -euo pipefail

# Build LingoKey.app (Universal arm64 + x86_64) and package into a drag-to-Applications .dmg.
# Usage:
#   VERSION=1.0.0 bash macos/build_dmg.sh
# Optional signing environment variables:
#   APPLE_DEVELOPER_ID_APP (e.g. "Developer ID Application: Name (TEAMID)")

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

RAW_VERSION="${VERSION:-1.0.0}"
CLEAN_VERSION="${RAW_VERSION#v}"
BUNDLE_ID="com.lingokey.mac.overlay"
APP_NAME="LingoKey"
EXEC_NAME="LingoKeyMac"
VOL_NAME="LingoKey"
DIST_DIR="$SCRIPT_DIR/dist"
WORK_DIR="$SCRIPT_DIR/.dmg-work"

rm -rf "$DIST_DIR" "$WORK_DIR"
mkdir -p "$DIST_DIR" "$WORK_DIR/stage"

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

FINAL_ARCHS="$(lipo -archs "$UNIVERSAL_BIN")"
echo "==> Universal binary architecture info:"
lipo -info "$UNIVERSAL_BIN"
file "$UNIVERSAL_BIN"

if [[ "$FINAL_ARCHS" != *"arm64"* ]] || [[ "$FINAL_ARCHS" != *"x86_64"* ]]; then
  echo "Error: final binary is not Universal (found architectures: ${FINAL_ARCHS})" >&2
  exit 1
fi

APP_BUNDLE="$WORK_DIR/stage/${APP_NAME}.app"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"
cp "$UNIVERSAL_BIN" "$APP_BUNDLE/Contents/MacOS/${EXEC_NAME}"
chmod +x "$APP_BUNDLE/Contents/MacOS/${EXEC_NAME}"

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
    <string>AppIcon.icns</string>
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

plutil -lint "$APP_BUNDLE/Contents/Info.plist"
touch "$APP_BUNDLE"

echo "==> Code signing ${APP_NAME}.app..."
if [ -n "${APPLE_DEVELOPER_ID_APP:-}" ]; then
  codesign --force --deep --options runtime --timestamp --sign "$APPLE_DEVELOPER_ID_APP" "$APP_BUNDLE"
else
  codesign --force --deep --sign - "$APP_BUNDLE"
fi

echo "==> Verifying bundle signature & Mach-O headers..."
codesign --verify --deep --strict "$APP_BUNDLE"
otool -hv "$APP_BUNDLE/Contents/MacOS/${EXEC_NAME}"

# Create drag-to-Applications symlink inside DMG staging folder
ln -s /Applications "$WORK_DIR/stage/Applications"
if [ -f "$APP_BUNDLE/Contents/Resources/AppIcon.icns" ]; then
  cp "$APP_BUNDLE/Contents/Resources/AppIcon.icns" "$WORK_DIR/stage/.VolumeIcon.icns"
fi

RW_DMG="$WORK_DIR/${APP_NAME}-rw.dmg"
FINAL_DMG="$DIST_DIR/${APP_NAME}-${CLEAN_VERSION}-macOS-${ARCH_LABEL}.dmg"
FINAL_ZIP="$DIST_DIR/${APP_NAME}-${CLEAN_VERSION}-macOS-${ARCH_LABEL}.zip"

echo "==> Creating drag-to-Applications DMG..."
hdiutil create \
  -srcfolder "$WORK_DIR/stage" \
  -volname "$VOL_NAME" \
  -fs HFS+ \
  -fsargs "-c c=64,a=16,e=16" \
  -format UDRW \
  -ov \
  "$RW_DMG"

# Mount RW image briefly to mark custom volume icon & apply Finder icon layout when GUI is available
ATTACH_OUT="$(hdiutil attach -readwrite -noverify -noautoopen "$RW_DMG")"
DEV_NODE="$(echo "$ATTACH_OUT" | awk '/\/dev\// {print $1; exit}')"
MOUNT_DIR="$(echo "$ATTACH_OUT" | sed -n 's/.*\(\/Volumes\/.*\)$/\1/p' | tail -n 1)"

if [ -n "$MOUNT_DIR" ] && [ -d "$MOUNT_DIR" ]; then
  if command -v SetFile >/dev/null 2>&1 && [ -f "$MOUNT_DIR/.VolumeIcon.icns" ]; then
    SetFile -c icnC "$MOUNT_DIR/.VolumeIcon.icns" || true
    SetFile -a C "$MOUNT_DIR" || true
  fi

  # Best-effort Finder window layout (skipped gracefully on headless CI without Finder GUI)
  if [ -z "${CI:-}" ] && osascript -e 'tell application "System Events" to (name of processes) contains "Finder"' 2>/dev/null | grep -qi true; then
    osascript <<APPLESCRIPT 2>/dev/null || true
tell application "Finder"
  tell disk "${VOL_NAME}"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set the bounds of container window to {260, 180, 800, 520}
    set viewOptions to the icon view options of container window
    set arrangement of viewOptions to not arranged
    set icon size of viewOptions to 108
    set position of item "${APP_NAME}.app" of container window to {155, 165}
    set position of item "Applications" of container window to {385, 165}
    close
    open
    update without registering applications
    delay 1
    close
  end tell
end tell
APPLESCRIPT
  fi
fi

sync
hdiutil detach "$DEV_NODE" -quiet || hdiutil detach "$MOUNT_DIR" -force -quiet

echo "==> Compressing final DMG (UDZO)..."
hdiutil convert "$RW_DMG" -format UDZO -imagekey zlib-level=9 -ov -o "$FINAL_DMG"

if [ -n "${APPLE_DEVELOPER_ID_APP:-}" ]; then
  echo "==> Code signing final DMG..."
  codesign --force --timestamp --sign "$APPLE_DEVELOPER_ID_APP" "$FINAL_DMG"
fi

echo "==> Verifying final DMG contents & dual-architecture binary..."
VERIFY_MNT="$WORK_DIR/verify-mnt"
mkdir -p "$VERIFY_MNT"
VERIFY_OUT="$(hdiutil attach -readonly -nobrowse -noverify -mountpoint "$VERIFY_MNT" "$FINAL_DMG")"
VERIFY_DEV="$(echo "$VERIFY_OUT" | awk '/\/dev\// {print $1; exit}')"

DMG_BIN="$VERIFY_MNT/${APP_NAME}.app/Contents/MacOS/${EXEC_NAME}"
DMG_ICON="$VERIFY_MNT/${APP_NAME}.app/Contents/Resources/AppIcon.icns"
if [ ! -f "$DMG_BIN" ] || [ ! -f "$DMG_ICON" ] || [ ! -L "$VERIFY_MNT/Applications" ]; then
  hdiutil detach "$VERIFY_DEV" -force -quiet || true
  echo "Error: DMG verification failed (missing binary, AppIcon.icns, or Applications symlink)" >&2
  exit 1
fi
DMG_ARCHS="$(lipo -archs "$DMG_BIN")"
echo "==> Verified DMG binary architectures: ${DMG_ARCHS}"
hdiutil detach "$VERIFY_DEV" -quiet || hdiutil detach "$VERIFY_MNT" -force -quiet

if [[ "$DMG_ARCHS" != *"arm64"* ]] || [[ "$DMG_ARCHS" != *"x86_64"* ]]; then
  echo "Error: DMG binary is missing arm64 or x86_64 (${DMG_ARCHS})" >&2
  exit 1
fi

echo "==> Creating backup .zip archive..."
ditto -c -k --sequesterRsrc --keepParent "$APP_BUNDLE" "$FINAL_ZIP"

echo "==> Generating SHA256SUMS.txt..."
(
  cd "$DIST_DIR"
  shasum -a 256 "$(basename "$FINAL_DMG")" "$(basename "$FINAL_ZIP")" > SHA256SUMS.txt
)

rm -rf "$WORK_DIR"

echo ""
echo "==> Build complete:"
ls -lh "$DIST_DIR"

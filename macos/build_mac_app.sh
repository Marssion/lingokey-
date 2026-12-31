#!/bin/bash
set -e

echo "正在使用 Swift 编译 LingoKeyMac..."
swift build -c release

APP_BUNDLE="LingoKey.app"
pkill -x LingoKeyMac 2>/dev/null || true
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"

cp ".build/release/LingoKeyMac" "$APP_BUNDLE/Contents/MacOS/LingoKeyMac"

if [ -f "Assets/AppIcon.png" ]; then
  ICONSET_DIR=".build/AppIcon.iconset"
  rm -rf "$ICONSET_DIR"
  mkdir -p "$ICONSET_DIR"
  sips -z 16 16     "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_16x16.png"      >/dev/null
  sips -z 32 32     "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_16x16@2x.png"   >/dev/null
  sips -z 32 32     "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_32x32.png"      >/dev/null
  sips -z 64 64     "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_32x32@2x.png"   >/dev/null
  sips -z 128 128   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_128x128.png"    >/dev/null
  sips -z 256 256   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_128x128@2x.png" >/dev/null
  sips -z 256 256   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_256x256.png"    >/dev/null
  sips -z 512 512   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_256x256@2x.png" >/dev/null
  sips -z 512 512   "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_512x512.png"    >/dev/null
  sips -z 1024 1024 "Assets/AppIcon.png" --out "$ICONSET_DIR/icon_512x512@2x.png" >/dev/null
  iconutil -c icns "$ICONSET_DIR" -o "$APP_BUNDLE/Contents/Resources/AppIcon.icns"
  rm -rf "$ICONSET_DIR"
fi

cat <<'PLIST' > "$APP_BUNDLE/Contents/Info.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleIdentifier</key>
    <string>com.lingokey.mac.overlay</string>
    <key>CFBundleName</key>
    <string>LingoKey</string>
    <key>CFBundleDisplayName</key>
    <string>LingoKey</string>
    <key>CFBundleExecutable</key>
    <string>LingoKeyMac</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundleIconName</key>
    <string>AppIcon</string>
    <key>CFBundleVersion</key>
    <string>1.6</string>
    <key>LSUIElement</key>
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
codesign --force --deep --sign - "$APP_BUNDLE" 2>/dev/null || true

echo ""
echo "打包完成：$PWD/$APP_BUNDLE"
echo "提示：重编译后请在「系统设置 > 隐私与安全性 > 辅助功能」中先关闭再重新勾选 LingoKey。"
echo "启动：open ./LingoKey.app"

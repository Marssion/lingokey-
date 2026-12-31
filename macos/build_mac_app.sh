#!/bin/bash
set -e

echo "正在使用 Swift 编译 LingoKeyMac..."
swift build -c release

APP_BUNDLE="LingoKey.app"
pkill -x LingoKeyMac 2>/dev/null || true
rm -rf "$APP_BUNDLE"
mkdir -p "$APP_BUNDLE/Contents/MacOS"

cp ".build/release/LingoKeyMac" "$APP_BUNDLE/Contents/MacOS/LingoKeyMac"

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
    <key>CFBundleVersion</key>
    <string>1.5</string>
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

codesign --force --deep --sign - "$APP_BUNDLE" 2>/dev/null || true

echo ""
echo "打包完成：$PWD/$APP_BUNDLE"
echo "提示：重编译后请在「系统设置 > 隐私与安全性 > 辅助功能」中先关闭再重新勾选 LingoKey。"
echo "启动：open ./LingoKey.app"

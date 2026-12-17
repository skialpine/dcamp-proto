#!/bin/bash
# Package separately so macOS presents the correct caller to the user.
set -eu
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
app="$work/dcamp Sign-in Test.app"
mkdir -p "$app/Contents/MacOS"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.decentespresso.dcamp.prototype.session-test</string>
<key>CFBundleName</key><string>dcamp Sign-in Test</string>
<key>CFBundleExecutable</key><string>probe</string>
<key>CFBundlePackageType</key><string>APPL</string>
</dict></plist>
PLIST
src=$(cd "$(dirname "$0")" && pwd)
cp -R "$src/../baseline/spa" "$app/Contents/Resources"
cp "$src/oauth-session-probe.swift" "$work/main.swift"
swiftc -swift-version 6 "$work/main.swift" "$src/oauth-spa.swift" -o "$app/Contents/MacOS/probe"
codesign --force --sign - "$app"
"$app/Contents/MacOS/probe" "$@"

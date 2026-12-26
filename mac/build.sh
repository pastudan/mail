#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/Mail.iconset
xcrun swift mac/Icon.swift
npm run build
xcrun swiftc -parse-as-library -O -target "$(uname -m)-apple-macosx14.0" mac/Mail.swift -o build/Mail
app=build/Mail.app
bundle="$app/Contents"
resources="$bundle/Resources"
rm -rf "$app"
mkdir -p "$bundle/MacOS" "$resources/node_modules" "$resources/licenses"
cp mac/Info.plist "$bundle/"
cp build/Mail "$bundle/MacOS/"
cp "$(command -v node)" "$bundle/MacOS/node"
cp "$(dirname "$(command -v node)")/../LICENSE" "$resources/licenses/node.txt"
cp -R dist server package.json "$resources/"
cp -R node_modules/tldts node_modules/tldts-core node_modules/parse5 node_modules/entities "$resources/node_modules/"
for dep in react react-dom scheduler lucide-react; do
  cp "node_modules/$dep/LICENSE" "$resources/licenses/$dep.txt"
done
iconutil -c icns build/Mail.iconset -o "$resources/Mail.icns"
codesign --force --sign - "$bundle/MacOS/node"
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
echo "Built $app"

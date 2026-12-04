#!/usr/bin/env bash
#
# Build and install the iOS development client on a physical device.
#
# `npx expo run:ios` is not used because Expo CLI looks up Simulator.app even
# for device builds, and this Xcode install does not ship it:
#   CommandError: Can't determine id of Simulator app
#
#   scripts/build-ios-device.sh [device-udid]
#
# The UDID defaults to the first physical device `xcrun xctrace` reports.

set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

DEVICE="${1:-}"
if [[ -z "$DEVICE" ]]; then
  DEVICE="$(
    xcrun xctrace list devices 2>/dev/null |
      sed -n '/== Devices ==/,/== Simulators ==/p' |
      grep -oE '[0-9A-F]{8}-[0-9A-F]{16}' |
      head -1
  )"
fi
if [[ -z "$DEVICE" ]]; then
  echo "No physical iOS device found. Plug the iPhone in and trust this Mac." >&2
  exit 1
fi

if [[ ! -d ios ]]; then
  echo "==> generating ios/ with expo prebuild"
  npx expo prebuild --platform ios
fi

node scripts/patch-ios-deployment-target.js
(cd ios && pod install)

TEAM="${APPLE_TEAM_ID:-$(security find-certificate -c 'Apple Development' -p 2>/dev/null \
  | openssl x509 -noout -subject 2>/dev/null \
  | tr ',' '\n' | sed -n 's/.*OU=//p' | head -1)}"
if [[ -z "$TEAM" ]]; then
  echo "No development team found. Sign in to Xcode with your Apple ID." >&2
  exit 1
fi

echo "==> building for device $DEVICE (team $TEAM)"
# Sentry source-map upload needs an org/project we do not have configured yet,
# and its failure aborts the bundle phase.
SENTRY_DISABLE_AUTO_UPLOAD=true \
  xcodebuild -workspace ios/echostream.xcworkspace \
    -scheme echostream \
    -configuration Debug \
    -destination "id=$DEVICE" \
    -derivedDataPath ios/build \
    DEVELOPMENT_TEAM="$TEAM" \
    CODE_SIGN_STYLE=Automatic \
    -allowProvisioningUpdates \
    -allowProvisioningDeviceRegistration \
    build

APP="ios/build/Build/Products/Debug-iphoneos/echostream.app"
echo "==> installing $APP"
xcrun devicectl device install app --device "$DEVICE" "$APP"

echo "==> launching"
xcrun devicectl device process launch --device "$DEVICE" com.utechit.echostreams || true

echo "Done. Metro must be running (npx expo start --dev-client) for the app to load."

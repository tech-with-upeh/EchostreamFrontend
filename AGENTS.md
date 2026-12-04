# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v54.0.0/ before writing any code.

## Conventions worth knowing before editing

- **Translations**: `locales/en.ts` is the source of truth; `fr`, `es`, `de` are typed
  `typeof en`, so a renamed or missing key fails `npx tsc --noEmit`. Add strings there,
  then use `const { t } = useTranslation()` and `t("section.key")`. Untranslated screens
  fall back to English — never leave a half-migrated string in a translated screen.
- **Language vs voice language** are independent settings. Changing the app language
  must not change the TTS voice (`user_preferences.voice`).
- **Voice previews** call `POST /v1/tts/preview` (any plan). `POST /v1/tts` is the paid
  generation endpoint and requires an active subscription.
- **Onboarding** state lives on the server (`users.onboarded_at`,
  `users.onboarding_skipped_at`) and is read from `/users/me`. `AuthRedirect` in
  `app/_layout.tsx` sends authenticated users with neither flag to `/onboarding`
  (from the app shell only — pricing/checkout are left alone). A skipped wizard
  leaves the dashboard "Finish setting up" card, which hides once
  `last_stream_at` is set or the user dismisses it (dismiss writes
  `onboarded_at`).
- **Network state** is JS-only (`lib/network.ts`): a failed fetch plus a
  `/health/live` probe. Do not add `@react-native-community/netinfo` or
  `expo-network` casually — both are native modules and force a dev-client rebuild.
- **Edge voices are keyed by `short_name`** (`en-AU-NatashaNeural`), not by the numeric
  `id`. `preferences.voice` stores the short name.

## iOS device builds

- `npx expo run:ios` fails on this machine: Expo CLI looks up `Simulator.app`,
  which this Xcode install does not ship. Use `scripts/build-ios-device.sh`
  instead — it patches `ios/Podfile` (Xcode 27 rejects pod deployment targets
  below 15.0, and its clang mis-compiles `fmt` 11.0.2's consteval `FMT_STRING`;
  the pod is forced to C++17), runs `pod install`, builds with
  `SENTRY_DISABLE_AUTO_UPLOAD=true` (no Sentry org configured), installs and
  launches on the attached iPhone.
- Run `node scripts/patch-ios-deployment-target.js` after any
  `expo prebuild --clean`; the Podfile is regenerated.

## OTA updates (EAS Update)

- Runtime version uses `{ "policy": "appVersion" }`, so the runtime is `app.json`'s
  `version`. **Bump `version` whenever native code, config plugins, permissions or the
  SDK change; never bump it for JS-only changes.** `appVersionSource` is `local`.
- Release binaries come from EAS Build, not the local script (which builds `Debug`):
  `npx eas-cli build -p ios --profile preview` then `--profile production`.
  EAS Build prebuilds in the cloud because `ios/` is gitignored, so the profile's
  `channel` is injected there. A local Release build would need
  `updates.requestHeaders["expo-channel-name"]` in `app.json`.
- Publish JS/assets only: `npx eas-cli update --channel preview --message "..."`.
  Promote the same bundle with `update:republish --destination-channel production`,
  roll back with `update:rollback --channel production`.
- `.env` is gitignored and **not uploaded to EAS Build**. Every `EXPO_PUBLIC_*` value
  the app needs must also be in the `preview`/`production` `env` blocks in `eas.json`.
  `eas update` runs locally and does read `.env`.
- `EXPO_PUBLIC_BACKEND_URL` is the public tunnel (`https://api.utechit.dev`). For LAN
  development override it on the command line:
  `EXPO_PUBLIC_BACKEND_URL=http://172.20.10.3:8000 npx expo start --dev-client`.
  Never put the LAN URL in `.env.local` — `eas update` would bake it into a bundle.

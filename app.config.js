/**
 * Expo config.
 *
 * `app.json` stays the single source of truth. This wrapper only exists so a
 * local Release build can switch expo-updates off:
 *
 *   LOCAL_RELEASE=1 npx expo prebuild --platform ios --clean
 *
 * Without that, a locally built Release app checks the production channel and
 * can download an older published bundle, which makes it look like the local
 * changes were never applied. EAS Build never sets LOCAL_RELEASE, so cloud
 * builds keep updates enabled.
 */
const appJson = require("./app.json");

module.exports = () => {
  const expo = { ...appJson.expo };

  if (process.env.LOCAL_RELEASE === "1") {
    expo.updates = { ...expo.updates, enabled: false };
  }

  return expo;
};

/**
 * Xcode 27 Podfile fixes, applied during `expo prebuild` (local and EAS Build).
 *
 * 1. `fmt` 11.0.2 (pinned by React Native) fails to compile on Xcode 27's clang
 *    with "call to consteval function … is not a constant expression". Building
 *    that pod as C++17 disables `FMT_USE_CONSTEVAL` and sidesteps the bug.
 *
 * 2. Xcode 27 no longer accepts deployment targets below 15.0. Expo SDK 54's
 *    template already raises pod targets, but this keeps the fix if a future
 *    template stops doing it.
 *
 * `ios/` is gitignored, so EAS Build regenerates it in the cloud; running this
 * as a config plugin means the cloud build gets the same fixes. The standalone
 * `scripts/patch-ios-deployment-target.js` remains for local rebuilds and is
 * idempotent with this plugin.
 */
const { withPodfile } = require("@expo/config-plugins");

const DEPLOY_MARKER = "# xcode27-deployment-target";
const FMT_MARKER = "# xcode27-fmt-consteval";

const deployBlock = `
    ${DEPLOY_MARKER}
    minimum_target = podfile_properties['ios.deploymentTarget'] || '15.1'
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        current = config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f
        if current < minimum_target.to_f
          config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = minimum_target
        end
      end
    end
`;

const fmtBlock = `
    ${FMT_MARKER}
    installer.pods_project.targets.each do |target|
      next unless target.name == 'fmt'
      target.build_configurations.each do |config|
        config.build_settings['CLANG_CXX_LANGUAGE_STANDARD'] = 'c++17'
      end
    end
`;

function inject(src) {
  const needsDeployFix = !src.includes("IPHONEOS_DEPLOYMENT_TARGET");
  const needsFmtFix = !src.includes(FMT_MARKER);
  if (!needsDeployFix && !needsFmtFix) return src;

  const match = src.match(/(\n  post_install do \|installer\|[\s\S]*?)(\n  end\n)/);
  if (!match) return src;

  let block = "";
  if (needsDeployFix) block += deployBlock;
  if (needsFmtFix) block += fmtBlock;

  return src.replace(match[0], `${match[1]}${block}${match[2]}`);
}

module.exports = function withXcode27Podfix(config) {
  return withPodfile(config, (cfg) => {
    cfg.modResults.contents = inject(cfg.modResults.contents);
    return cfg;
  });
};

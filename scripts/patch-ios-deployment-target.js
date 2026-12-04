#!/usr/bin/env node
/* global __dirname */
/**
 * Xcode 27 fixes for the generated `ios/Podfile`.
 *
 * 1. Deployment target
 *    Xcode 27 dropped support for iOS deployment targets below 15.0, but
 *    several CocoaPods dependencies (GoogleSignIn, Sentry, AppAuth, RNSVG…)
 *    still declare 9.0–12.4. Expo SDK 54's Podfile already raises pod targets
 *    to `podfile_properties['ios.deploymentTarget']`; this script re-adds the
 *    block if a future template stops doing it.
 *
 * 2. fmt consteval
 *    `fmt` 11.0.2 (pinned by React Native) fails on Xcode 27's clang with
 *    "call to consteval function 'fmt::basic_format_string…' is not a constant
 *    expression". Compiling that pod as C++17 disables `FMT_USE_CONSTEVAL`,
 *    which sidesteps the bug without touching app code.
 *
 * `expo prebuild` regenerates ios/Podfile, so this script is idempotent and
 * must be re-run after every prebuild.
 *
 *   node scripts/patch-ios-deployment-target.js
 */
const fs = require("fs");
const path = require("path");

const podfile = path.join(__dirname, "..", "ios", "Podfile");
const DEPLOY_MARKER = "# xcode27-deployment-target";
const FMT_MARKER = "# xcode27-fmt-consteval";

if (!fs.existsSync(podfile)) {
  console.error("ios/Podfile not found — run `npx expo prebuild -p ios` first.");
  process.exit(1);
}

let src = fs.readFileSync(podfile, "utf8");
let changed = false;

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

const needsDeployFix = !src.includes("IPHONEOS_DEPLOYMENT_TARGET");

if (!src.includes(FMT_MARKER) || needsDeployFix) {
  const match = src.match(/(\n  post_install do \|installer\|[\s\S]*?)(\n  end\n)/);
  if (!match) {
    console.error("Could not find the post_install block in ios/Podfile");
    process.exit(1);
  }

  let inject = "";
  if (needsDeployFix) inject += deployBlock;
  if (!src.includes(FMT_MARKER)) inject += fmtBlock;

  src = src.replace(match[0], `${match[1]}${inject}${match[2]}`);
  changed = true;
}

if (changed) {
  fs.writeFileSync(podfile, src, "utf8");
  console.log("Patched ios/Podfile (deployment target and/or fmt consteval)");
} else {
  console.log("ios/Podfile already patched");
}

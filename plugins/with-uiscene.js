/**
 * UIScene lifecycle adoption, applied during `expo prebuild` (local and EAS).
 *
 * iOS 27 terminates apps that have not adopted the UIScene lifecycle:
 *
 *   EXC_BREAKPOINT
 *   ___UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption_block_invoke
 *
 * Expo SDK 54 / React Native 0.81 still use the legacy `@UIApplicationMain`
 * path where `AppDelegate` builds its own `UIWindow`. This plugin adds the
 * scene manifest and a `SceneDelegate` that hands the window to the same
 * `ExpoReactNativeFactory`, so nothing else about the app changes.
 *
 * `ios/` is gitignored and regenerated, so this has to be a plugin rather than
 * an edit to AppDelegate.swift.
 */
const { withAppDelegate, withInfoPlist } = require("@expo/config-plugins");

const MARKER = "// MARK: - UIScene (with-uiscene plugin)";
const SCENE_DELEGATE = "$(PRODUCT_MODULE_NAME).SceneDelegate";

/** Anchors are matched verbatim against the Expo SDK 54 AppDelegate template. */
const ANCHOR_FACTORY = "    let delegate = ReactNativeDelegate()";
const ANCHOR_PROPS = "  var reactNativeFactory: RCTReactNativeFactory?";
const ANCHOR_WINDOW_BLOCK = `#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif`;
const ANCHOR_LINKING = "  // Linking API";

function fail(message) {
  throw new Error(
    `[with-uiscene] ${message}\n` +
      "The Expo AppDelegate template changed. Update plugins/with-uiscene.js " +
      "before shipping — without this patch the app crashes on launch on iOS 27.",
  );
}

function patchAppDelegate(contents) {
  if (contents.includes(MARKER)) return contents; // already applied

  for (const anchor of [ANCHOR_FACTORY, ANCHOR_PROPS, ANCHOR_WINDOW_BLOCK, ANCHOR_LINKING]) {
    if (!contents.includes(anchor)) fail(`anchor not found: ${JSON.stringify(anchor.slice(0, 48))}`);
  }

  // 1. Properties: keep launch options around and let SceneDelegate find us.
  contents = contents.replace(
    ANCHOR_PROPS,
    `${ANCHOR_PROPS}

  var launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  public static var shared: AppDelegate?`,
  );

  // 2. Publish the delegate as early as possible in the launch sequence.
  contents = contents.replace(
    ANCHOR_FACTORY,
    `    AppDelegate.shared = self
    self.launchOptions = launchOptions

${ANCHOR_FACTORY}`,
  );

  // 3. The scene owns the window now; the AppDelegate must not build one.
  contents = contents.replace(
    ANCHOR_WINDOW_BLOCK,
    "// Window creation moved to SceneDelegate (UIScene lifecycle).",
  );

  // 4. Expose the React start so the scene can call it with its own window.
  contents = contents.replace(
    ANCHOR_LINKING,
    `  /// Called by SceneDelegate once UIKit has a window scene for us.
  func startReactNative(in window: UIWindow) {
    reactNativeFactory?.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
  }

${ANCHOR_LINKING}`,
  );

  // 5. Append the scene delegate to the same file: AppDelegate.swift is
  //    already a compiled source, so no .pbxproj surgery is needed.
  contents += `
${MARKER}
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else { return }

    let window = UIWindow(windowScene: windowScene)
    self.window = window
    AppDelegate.shared?.startReactNative(in: window)
    window.makeKeyAndVisible()

    // Cold-start deep links: UIKit delivers these on the connection options,
    // not through the scene callbacks below.
    for context in connectionOptions.urlContexts {
      _ = RCTLinkingManager.application(
        UIApplication.shared, open: context.url, options: [:])
    }
    for activity in connectionOptions.userActivities {
      _ = RCTLinkingManager.application(
        UIApplication.shared, continue: activity) { _ in }
    }
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts {
      _ = RCTLinkingManager.application(
        UIApplication.shared, open: context.url, options: [:])
    }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    _ = RCTLinkingManager.application(
      UIApplication.shared, continue: userActivity) { _ in }
  }
}
`;

  return contents;
}

module.exports = function withUIScene(config) {
  config = withInfoPlist(config, (cfg) => {
    const plist = cfg.modResults;
    plist.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: "Default Configuration",
            UISceneDelegateClassName: SCENE_DELEGATE,
          },
        ],
      },
    };
    return cfg;
  });

  config = withAppDelegate(config, (cfg) => {
    cfg.modResults.contents = patchAppDelegate(cfg.modResults.contents);
    return cfg;
  });

  return config;
};

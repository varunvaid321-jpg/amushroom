import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Orangutany native shell (iOS now, Android next). One codebase: the app loads the live
 * https://orangutany.com, so every website PR updates the apps the moment it deploys.
 * Native-only behaviour is gated in frontend/lib/platform.ts and frontend/lib/app-review-policy.ts.
 * See docs/adr/001-mobile-app-capacitor.md.
 */
const config: CapacitorConfig = {
  appId: "com.orangutany.mushroomid",
  appName: "Orangutany",
  webDir: "native-shell",
  appendUserAgent: "OrangutanyApp/1",
  server: {
    // CAP_SERVER_URL lets a local simulator build load a local copy of the site (testing only).
    url: process.env.CAP_SERVER_URL || "https://orangutany.com",
    cleartext: !!process.env.CAP_SERVER_URL,
    allowNavigation: ["orangutany.com", "*.orangutany.com"],
    errorPath: "offline.html",
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 1200,
      backgroundColor: "#0e1a0e",
      showSpinner: false,
    },
    StatusBar: { style: "DARK", backgroundColor: "#0e1a0e" },
    // Capacitor's own bar handling follows the phone's theme unless told the app is dark.
    SystemBars: { style: "DARK" },
    Keyboard: { resize: "body", resizeOnFullScreen: true },
  },
  ios: {
    contentInset: "never",
    preferredContentMode: "mobile",
    scheme: "Orangutany",
    backgroundColor: "#0e1a0e",
    limitsNavigationsToAppBoundDomains: false,
  },
  android: { backgroundColor: "#0e1a0e" },
};

export default config;

/**
 * Google sign-in inside the Android app: the phone's own account picker gives us an ID token and
 * the server verifies it. Same account as "Continue with Google" on the website.
 */
import { nativeGoogleStart, nativeGoogleFinish, type User } from "./api";
import { isNativeApp, nativePlatform } from "./platform";

interface GoogleSignInPlugin {
  signIn(options: { serverClientId: string; nonce: string }): Promise<{ idToken: string }>;
}

/** False on the web, on iPhone, and in app builds made before the sign-in plugin was added. */
export function nativeGoogleAvailable(): boolean {
  if (!isNativeApp() || nativePlatform() !== "android") return false;
  const cap = (window as unknown as { Capacitor?: { isPluginAvailable?: (name: string) => boolean } }).Capacitor;
  return cap?.isPluginAvailable?.("GoogleSignIn") === true;
}

/** Returns the signed-in user, or null if the person closed the account picker. */
export async function signInWithGoogleNative(): Promise<User | null> {
  const { registerPlugin } = await import("@capacitor/core");
  const plugin = registerPlugin<GoogleSignInPlugin>("GoogleSignIn");
  const { clientId, nonce } = await nativeGoogleStart();
  let idToken: string;
  try {
    ({ idToken } = await plugin.signIn({ serverClientId: clientId, nonce }));
  } catch (err) {
    if ((err as { code?: string })?.code === "CANCELLED") return null;
    throw err;
  }
  return nativeGoogleFinish(idToken, nonce);
}

/**
 * Which account a Google sign-in may use. Google's "sub" is the identity; an email match is not.
 * https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
 */

// Google is the authority for an address only if it is a Gmail or a Google Workspace address.
function googleOwnsAddress(profile) {
  if (profile.emailVerified !== true) return false;
  return /@(gmail|googlemail)\.com$/i.test(profile.email) || Boolean(profile.hostedDomain);
}

// For a sign-in whose sub matches nobody, given the account with the same email (or none).
// Returns 'create', 'link' or 'refuse'. A linked identity is never replaced.
function decideGoogleLink(existing, profile) {
  // A new account needs an address Google has verified.
  if (!existing) return profile.emailVerified === true ? 'create' : 'refuse';
  if (existing.google_sub) return 'refuse';
  return googleOwnsAddress(profile) ? 'link' : 'refuse';
}

module.exports = { decideGoogleLink, googleOwnsAddress };

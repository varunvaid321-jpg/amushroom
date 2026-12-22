/**
 * Which account a Google sign-in may use when its "sub" matches nobody. Google's "sub" is the identity.
 * An existing account always wins: a matching email never links or replaces anything.
 */
function decideGoogleLink(existing, profile) {
  if (existing) return 'refuse';
  // A new account needs an address Google has verified.
  return profile.emailVerified === true ? 'create' : 'refuse';
}

module.exports = { decideGoogleLink };

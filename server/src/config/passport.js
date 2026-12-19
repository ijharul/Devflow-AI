const crypto = require('crypto');
const axios = require('axios');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const GitHubStrategy = require('passport-github2').Strategy;
const User = require('../models/User');

const DEFAULT_PROD_SERVER_URL = 'https://devflow-ai-91vt.onrender.com';

const getBaseServerUrl = () => {
  const explicit = (process.env.SERVER_URL || process.env.RENDER_EXTERNAL_URL || '').trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production') return DEFAULT_PROD_SERVER_URL;
  return `http://localhost:${process.env.PORT || 5000}`;
};

const sanitizeDisplayName = (rawName) => {
  const cleaned = typeof rawName === 'string' ? rawName.trim().slice(0, 50) : '';
  return cleaned.length >= 2 ? cleaned : 'Developer';
};

const resolveGitHubEmail = async (profile, accessToken) => {
  const emails = Array.isArray(profile.emails) ? profile.emails : [];
  const hasVerifiedFlag = emails.some((e) => typeof e?.verified === 'boolean');

  if (hasVerifiedFlag) {
    const verifiedPrimary = emails.find((e) => e?.value && e.verified === true && e.primary === true);
    const verifiedAny = verifiedPrimary || emails.find((e) => e?.value && e.verified === true);
    if (verifiedAny) {
      return { email: verifiedAny.value.trim().toLowerCase(), emailVerified: true };
    }
    return { email: null, emailVerified: false };
  }

  if (accessToken) {
    try {
      const response = await axios.get('https://api.github.com/user/emails', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'DevFlow-AI',
        },
        timeout: 5000,
      });
      if (Array.isArray(response.data)) {
        const verifiedPrimary = response.data.find((e) => e?.email && e.verified === true && e.primary === true);
        const verifiedAny = verifiedPrimary || response.data.find((e) => e?.email && e.verified === true);
        if (verifiedAny) {
          return { email: verifiedAny.email.trim().toLowerCase(), emailVerified: true };
        }
      }
    } catch (err) {
      console.warn('[passport] Could not verify GitHub email via API:', err.message);
    }
  }

  return { email: null, emailVerified: false };
};

const handleOAuthUser = async ({
  email,
  emailVerified = false,
  name,
  providerId,
  providerField,
  accessToken,
  githubUsername = null,
}) => {
  // Always look up by provider ID first so returning users sign in cleanly
  let user = await User.findOne({ [providerField]: providerId });
  if (user) {
    let changed = false;
    if (providerField === 'githubId') {
      if (accessToken) {
        user.githubAccessToken = accessToken;
        changed = true;
      }
      if (githubUsername && user.githubUsername !== githubUsername) {
        user.githubUsername = githubUsername;
        changed = true;
      }
    }
    if (changed) await user.save();
    return user;
  }

  // Only link to an existing account by email when the provider confirmed email_verified
  if (emailVerified && email) {
    user = await User.findOne({ email: email.trim().toLowerCase() });
    if (user) {
      user[providerField] = providerId;
      if (providerField === 'githubId') {
        user.githubAccessToken = accessToken;
        if (githubUsername) user.githubUsername = githubUsername;
      }
      await user.save();
      return user;
    }
  }

  const safeProviderId = String(providerId).replace(/\s+/g, '');
  const accountEmail =
    emailVerified && email
      ? email.trim().toLowerCase()
      : `${providerField === 'githubId' ? 'github' : 'oauth'}_${safeProviderId}@devflow.ai`;

  user = await User.create({
    name: sanitizeDisplayName(name),
    email: accountEmail,
    password: crypto.randomBytes(32).toString('hex'),
    [providerField]: providerId,
    ...(providerField === 'githubId' && {
      githubAccessToken: accessToken,
      githubUsername: githubUsername || null,
    }),
  });

  return user;
};

// Google Strategy (registered only when credentials are configured)
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL:
          process.env.GOOGLE_CALLBACK_URL || `${getBaseServerUrl()}/api/auth/google/callback`,
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          if (!profile?.id) {
            return done(null, false, { message: 'Missing Google profile ID' });
          }

          const rawEmail = profile.emails?.[0]?.value;
          const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
          if (!email) {
            return done(null, false, { message: 'No email returned from Google' });
          }

          const emailVerified =
            profile._json?.email_verified === true || profile.emails?.[0]?.verified === true;
          if (!emailVerified) {
            return done(null, false, { message: 'Google email address is not verified' });
          }

          const user = await handleOAuthUser({
            email,
            emailVerified: true,
            name: profile.displayName,
            providerId: profile.id,
            providerField: 'googleId',
          });
          return done(null, user);
        } catch (err) {
          return done(err, null);
        }
      }
    )
  );
} else {
  console.warn('[passport] Google OAuth disabled: GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET not set');
}

// GitHub Strategy (registered only when credentials are configured)
if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
  passport.use(
    new GitHubStrategy(
      {
        clientID: process.env.GITHUB_CLIENT_ID,
        clientSecret: process.env.GITHUB_CLIENT_SECRET,
        callbackURL:
          process.env.GITHUB_CALLBACK_URL || `${getBaseServerUrl()}/api/github/auth/callback`,
        scope: ['user:email', 'repo'],
        allRawEmails: true,
      },
      async (accessToken, _refreshToken, profile, done) => {
        try {
          if (!profile?.id) {
            return done(null, false, { message: 'Missing GitHub profile ID' });
          }

          const { email, emailVerified } = await resolveGitHubEmail(profile, accessToken);
          const user = await handleOAuthUser({
            email,
            emailVerified,
            name: profile.displayName || profile.username,
            providerId: profile.id,
            providerField: 'githubId',
            accessToken,
            githubUsername: profile.username || null,
          });
          return done(null, user);
        } catch (err) {
          return done(err, null);
        }
      }
    )
  );
} else {
  console.warn('[passport] GitHub OAuth disabled: GITHUB_CLIENT_ID/GITHUB_CLIENT_SECRET not set');
}

module.exports = passport;

import type { AuthIdentity, AuthProviderAdapter } from './types.js';

const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

export const googleAuthProvider: AuthProviderAdapter = {
  id: 'google',
  label: 'Google',

  isConfigured(): boolean {
    return Boolean(
      process.env['GOOGLE_CLIENT_ID']?.trim() &&
        process.env['GOOGLE_CLIENT_SECRET']?.trim()
    );
  },

  getAuthorizeUrl({ redirectUri, state }): string {
    const clientId = process.env['GOOGLE_CLIENT_ID']?.trim() || '';
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    return `${GOOGLE_AUTHORIZE_URL}?${params.toString()}`;
  },

  async exchangeCallback({ code, redirectUri }): Promise<AuthIdentity> {
    const clientId = process.env['GOOGLE_CLIENT_ID']?.trim() || '';
    const clientSecret = process.env['GOOGLE_CLIENT_SECRET']?.trim() || '';

    const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };

    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(
        tokenData.error_description || tokenData.error || 'Google token exchange failed'
      );
    }

    const userResp = await fetch(GOOGLE_USERINFO_URL, {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/json',
      },
    });

    const profile = (await userResp.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (!userResp.ok || !profile.sub || !profile.email) {
      throw new Error('Failed to load Google account profile');
    }

    return {
      provider: 'google',
      subject: profile.sub,
      email: profile.email.trim().toLowerCase(),
      emailVerified: Boolean(profile.email_verified),
      name: profile.name?.trim() || profile.email.split('@')[0],
    };
  },
};

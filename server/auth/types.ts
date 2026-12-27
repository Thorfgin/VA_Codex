export interface AuthIdentity {
  provider: string;
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export interface AuthProviderInfo {
  id: string;
  label: string;
  configured: boolean;
}

export interface AuthProviderAdapter {
  readonly id: string;
  readonly label: string;
  isConfigured(): boolean;
  getAuthorizeUrl(params: { redirectUri: string; state: string }): string;
  exchangeCallback(params: { code: string; redirectUri: string }): Promise<AuthIdentity>;
}

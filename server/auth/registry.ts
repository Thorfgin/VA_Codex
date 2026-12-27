import { googleAuthProvider } from './googleProvider.js';
import type { AuthProviderAdapter, AuthProviderInfo } from './types.js';

// Register active authentication providers here.
// Future UMS integrations (e.g., Eru OIDC / OAuth2) plug into this array
// without changing database tables or React components.
const PROVIDERS: AuthProviderAdapter[] = [googleAuthProvider];

export function getAuthProvider(id: string): AuthProviderAdapter | undefined {
  return PROVIDERS.find((p) => p.id === id);
}

export function listAuthProviders(): AuthProviderInfo[] {
  return PROVIDERS.map((p) => ({
    id: p.id,
    label: p.label,
    configured: p.isConfigured(),
  }));
}

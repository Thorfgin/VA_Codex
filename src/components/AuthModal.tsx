import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, ShieldCheck, X } from 'lucide-react';
import { VaCrestLogo } from './VaCrestLogo';

export interface AuthProviderOption {
  id: string;
  label: string;
  configured: boolean;
}

export interface PendingAuthNotice {
  status: string;
  email: string;
  name: string;
}

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  isLoading?: boolean;
  dbConfigured: boolean;
  authProviders: AuthProviderOption[];
  apiError?: string | null;
  pendingNotice: PendingAuthNotice | null;
  onClearNotice: () => void;
  onAuthCompleted: () => Promise<void>;
  onOpenLegal: (page: 'privacy' | 'terms') => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  isLoading = false,
  dbConfigured,
  authProviders,
  apiError,
  pendingNotice,
  onClearNotice,
  onAuthCompleted,
  onOpenLegal,
}) => {
  const [connectingProvider, setConnectingProvider] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        setError(null);
        if (typeof event.data.handoff === 'string' && event.data.handoff) {
          await fetch('/api/auth/session/claim', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ handoff: event.data.handoff }),
          }).catch(() => null);
        }
        await onAuthCompleted();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        setError(event.data.error || 'Authentication failed.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onAuthCompleted]);

  if (!isOpen) return null;

  const googleProvider = authProviders.find((p) => p.id === 'google') ?? {
    id: 'google',
    label: 'Google',
    configured: false,
  };

  const handleConnect = async (providerId: string) => {
    setError(null);
    onClearNotice();
    setConnectingProvider(providerId);

    try {
      const response = await fetch(`/api/auth/url?provider=${encodeURIComponent(providerId)}`, {
        credentials: 'include',
      });
      const payload = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !payload.url) {
        throw new Error(payload.error || 'Could not start sign-in flow.');
      }

      const popup = window.open(payload.url, 'oauth_popup', 'width=540,height=680');
      if (!popup) {
        setConnectingProvider(null);
        setError('Popups were blocked by your browser. Please allow popups to sign in.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        await onAuthCompleted();
      }, 500);
    } catch (err) {
      setConnectingProvider(null);
      setError(err instanceof Error ? err.message : 'Could not start sign-in.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="codex-auth-title"
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Left editorial panel */}
          <div className="flex flex-col justify-between border-b border-[#EBE6DF] bg-[#FAF9F7] p-7 md:col-span-5 md:border-b-0 md:border-r">
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <VaCrestLogo size={40} />
                <div>
                  <p className="font-serif text-2xl font-bold tracking-wider text-[#800020]">
                    CODEX
                  </p>
                  <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#6B6560]">
                    Vortex Adventures
                  </p>
                </div>
              </div>
              <p className="font-serif text-lg leading-snug text-[#1C1917]">
                Browse published rules and calculators freely, or sign in to participate in reviews and proposals.
              </p>
            </div>

            <div className="mt-8 border-t border-[#EBE6DF] pt-4 text-xs text-[#6B6560]">
              New Google sign-ins start as <span className="font-mono font-medium">Pending</span> until approved by an Admin or Moderator.
            </div>
          </div>

          {/* Right sign-in panel */}
          <div className="flex flex-col justify-between p-7 md:col-span-7">
            <div>
              <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] pb-3">
                <div>
                  <h2 id="codex-auth-title" className="font-serif text-xl font-semibold text-[#1C1917]">
                    Sign in to Codex
                  </h2>
                  <p className="mt-0.5 text-xs text-[#6B6560]">
                    Member authentication via Vortex Adventures identity providers
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close sign in dialog"
                  className="rounded-sm p-1 text-[#6B6560] transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {pendingNotice && (
                <div
                  className={`mt-4 flex items-start gap-2.5 rounded-sm border px-3.5 py-3 text-xs ${
                    pendingNotice.status === 'Pending'
                      ? 'border-[#D97706]/40 bg-[#D97706]/5 text-[#92400E]'
                      : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#991B1B]'
                  }`}
                >
                  {pendingNotice.status === 'Pending' ? (
                    <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <div className="space-y-1">
                    <p className="font-semibold">
                      {pendingNotice.status === 'Pending'
                        ? 'Account Awaiting Approval'
                        : pendingNotice.status === 'Denied'
                        ? 'Account Access Denied'
                        : 'Account Deactivated'}
                    </p>
                    <p>
                      {pendingNotice.status === 'Pending'
                        ? `${pendingNotice.name} (${pendingNotice.email}) is registered as Pending. An Admin or Moderator can activate your account in the Admin panel. You can still browse published rules.`
                        : pendingNotice.status === 'Denied'
                        ? `Your access request for ${pendingNotice.email} was denied. Contact an Admin or Moderator if you believe this was a mistake.`
                        : `Your account (${pendingNotice.email}) has been deactivated and signed out. Contact an Admin or Moderator to reactivate access.`}
                    </p>
                  </div>
                </div>
              )}

              {error && (
                <div className="mt-4 flex items-start gap-2.5 rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/5 px-3.5 py-2.5 text-xs text-[#991B1B]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {isLoading ? (
                <div className="mt-4 flex items-center gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3.5 py-3 text-xs text-[#6B6560]">
                  <Clock className="h-4 w-4 shrink-0 animate-pulse text-[#800020]" />
                  <span>Connecting to Codex… Please wait a moment.</span>
                </div>
              ) : apiError ? (
                <div className="mt-4 space-y-1 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs text-[#444444]">
                  <p className="font-semibold text-[#1C1917]">Temporarily Unavailable</p>
                  <p>
                    Sign-in is paused while Codex finishes reconnecting. This page will recover automatically once ready.
                  </p>
                </div>
              ) : (
                (!dbConfigured || !googleProvider.configured) && (
                  <div className="mt-4 space-y-1.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs text-[#444444]">
                    <p className="font-semibold text-[#1C1917]">Sign-in Unavailable</p>
                    <p>
                      Sign-in is not available on this deployment right now. You can continue browsing published rules as a visitor.
                    </p>
                  </div>
                )
              )}

              <div className="mt-6 space-y-3">
                <button
                  type="button"
                  onClick={() => handleConnect('google')}
                  disabled={
                    isLoading ||
                    connectingProvider !== null ||
                    !dbConfigured ||
                    !googleProvider.configured
                  }
                  className="inline-flex w-full items-center justify-center gap-2.5 rounded-sm border border-[#800020] bg-[#800020] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#650016] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    {isLoading
                      ? 'Connecting to Codex...'
                      : connectingProvider === 'google'
                      ? 'Waiting for Google sign-in...'
                      : 'Continue with Google'}
                  </span>
                </button>

                <div className="flex items-start gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2.5 text-[11px] text-[#6B6560]">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#800020]" />
                  <span>
                    No separate password is stored. Additional identity providers (such as Eru UMS) will appear here once connected.
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#EBE6DF] pt-4 text-xs">
              <div className="flex items-center gap-3 text-[#6B6560]">
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLegal('privacy');
                  }}
                  className="underline decoration-[#EBE6DF] underline-offset-4 transition-colors hover:text-[#800020] hover:decoration-[#800020]"
                >
                  Privacy Policy
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenLegal('terms');
                  }}
                  className="underline decoration-[#EBE6DF] underline-offset-4 transition-colors hover:text-[#800020] hover:decoration-[#800020]"
                >
                  Terms of Service
                </a>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="font-medium text-[#6B6560] transition-colors hover:text-[#1C1917]"
              >
                Continue browsing as visitor
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

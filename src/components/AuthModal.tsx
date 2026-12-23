import React, { useEffect, useState } from 'react';
import { X, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';
import { User } from '../types';
import { VaCrestLogo } from './VaCrestLogo';

interface AuthModalProps {
  isOpen: boolean;
  fullGate?: boolean;
  onClose?: () => void;
  users: User[];
  onSignIn: (user: User) => void;
  onRegister: (name: string, email: string, plin?: string) => { ok: boolean; message: string };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  fullGate = false,
  onClose,
  users,
  onSignIn,
  onRegister,
}) => {
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [plin, setPlin] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen || fullGate || !onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, fullGate, onClose]);

  if (!isOpen) return null;

  const handleSignInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmed = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setFeedback({ type: 'error', text: 'Enter a valid email address.' });
      return;
    }
    const found = users.find((u) => u.email.toLowerCase() === trimmed);
    if (!found) {
      setFeedback({
        type: 'error',
        text: 'No account found for that email. Register a new account or select a demo persona below.',
      });
      return;
    }
    if (found.status === 'Pending') {
      setFeedback({
        type: 'error',
        text: 'This registration is awaiting Moderator or Admin approval.',
      });
      return;
    }
    if (found.status === 'Denied') {
      setFeedback({
        type: 'error',
        text: 'Access for this account has been denied by a Moderator.',
      });
      return;
    }
    if (found.status === 'Inactive') {
      setFeedback({
        type: 'error',
        text: 'This account has been deactivated. Contact an Admin or Moderator to reactivate it.',
      });
      return;
    }
    onSignIn(found);
    setEmail('');
    if (onClose) onClose();
  };

  const handleRegisterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setFeedback({ type: 'error', text: 'Please enter your full name.' });
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setFeedback({ type: 'error', text: 'Enter a valid email address for account verification.' });
      return;
    }
    const result = onRegister(trimmedName, trimmedEmail, plin.trim() || undefined);
    if (!result.ok) {
      setFeedback({ type: 'error', text: result.message });
      return;
    }
    setFeedback({ type: 'success', text: result.message });
    setName('');
    setEmail('');
    setPlin('');
  };

  const content = (
    <div
      className={`w-full overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl ${
        fullGate ? 'max-w-4xl' : 'max-w-2xl'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="grid grid-cols-1 md:grid-cols-12">
        {/* Left editorial panel */}
        <div className="flex flex-col justify-between border-b border-[#EBE6DF] bg-[#FAF9F7] p-7 md:col-span-5 md:border-b-0 md:border-r">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <VaCrestLogo size={40} />
              <div>
                <p className="font-serif text-2xl font-bold tracking-wider text-[#800020]">CODEX</p>
                <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-[#6B6560]">
                  Vortex Adventures
                </p>
              </div>
            </div>
            <p className="font-serif text-lg leading-snug text-[#1C1917]">
              Codex is the Vortex Adventures ruleset hub for versioned rulings, committee reviews, reference calculators, and campaign records.
            </p>
          </div>

          <div className="mt-8 border-t border-[#EBE6DF] pt-4 text-xs text-[#6B6560]">
            An approved member account is required to browse drafts, propose changes, or participate in committee reviews.
          </div>
        </div>

        {/* Right form + persona switcher */}
        <div className="p-7 md:col-span-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex gap-5 border-b border-[#EBE6DF]">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setFeedback(null);
                }}
                className={`border-b-2 pb-2.5 text-sm font-medium transition-colors ${
                  mode === 'signin'
                    ? 'border-[#800020] text-[#800020]'
                    : 'border-transparent text-[#6B6560] hover:text-[#1C1917]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setFeedback(null);
                }}
                className={`border-b-2 pb-2.5 text-sm font-medium transition-colors ${
                  mode === 'register'
                    ? 'border-[#800020] text-[#800020]'
                    : 'border-transparent text-[#6B6560] hover:text-[#1C1917]'
                }`}
              >
                Request account
              </button>
            </div>
            {!fullGate && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close sign in dialog"
                className="rounded-sm p-1 text-[#6B6560] transition-colors hover:bg-[#FAF9F7] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {feedback && (
            <div
              className={`mt-4 flex items-start gap-2.5 rounded-sm border px-3.5 py-2.5 text-xs ${
                feedback.type === 'error'
                  ? 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#991B1B]'
                  : 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#166534]'
              }`}
            >
              {feedback.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {mode === 'signin' ? (
            <form onSubmit={handleSignInSubmit} className="mt-5 space-y-4">
              <div>
                <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-[#444444]">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@vortex.nl"
                  required
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#800020] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#650016]"
              >
                <span>Continue to Codex</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="mt-5 space-y-3.5">
              <div>
                <label htmlFor="reg-name" className="mb-1 block text-xs font-medium text-[#444444]">
                  Full name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Eva Janssen"
                  required
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label htmlFor="reg-email" className="mb-1 block text-xs font-medium text-[#444444]">
                    Email address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="eva@example.nl"
                    required
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="reg-plin" className="mb-1 block text-xs font-medium text-[#444444]">
                    PLIN (optional)
                  </label>
                  <input
                    id="reg-plin"
                    type="text"
                    value={plin}
                    onChange={(e) => setPlin(e.target.value)}
                    placeholder="2510-01"
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-sm bg-[#800020] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#650016]"
              >
                Submit Registration Request
              </button>
              <p className="text-[11px] text-[#6B6560]">
                New requests start as <span className="font-mono">Pending</span> until approved by a Moderator or Admin.
              </p>
            </form>
          )}

          {/* Quick Demo Persona Switcher */}
          <div className="mt-6 border-t border-[#EBE6DF] pt-4">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
              Quick Role Preview
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {users
                .filter((u) => u.status === 'Active')
                .map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      onSignIn(u);
                      if (onClose) onClose();
                    }}
                    className="flex flex-col items-start rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-left transition-colors hover:border-[#800020]/50 hover:bg-white"
                  >
                    <span className="text-xs font-semibold text-[#1C1917]">{u.name}</span>
                    <span className="font-mono text-[10px] text-[#800020]">
                      {u.roles.join(' · ')}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (fullGate) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F7] p-4 sm:p-6">
        {content}
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      {content}
    </div>
  );
};

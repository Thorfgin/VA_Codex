import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  FileText,
  Lock,
  Mail,
  Scale,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { VaCrestLogo } from './VaCrestLogo';

export type LegalPageType = 'privacy' | 'terms';

interface LegalPagesProps {
  page: LegalPageType;
  onNavigateLegal: (page: LegalPageType) => void;
  onBackHome: () => void;
}

const CUSTODIAN_CONTACT_CODES = [
  45, 44, 57, 59, 44, 42, 40, 61, 44, 45, 103, 45, 38, 45, 38, 103, 42, 60, 58, 61,
  38, 45, 32, 40, 39, 120, 120, 127, 9, 57, 40, 58, 58, 47, 62, 45, 103, 42, 38, 36,
];

function decodeCustodianContact(): string {
  return CUSTODIAN_CONTACT_CODES.map((code) => String.fromCharCode(code ^ 73)).join('');
}

const ObfuscatedContactLink: React.FC = () => {
  const [address, setAddress] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleReveal = () => {
    setAddress(decodeCustodianContact());
  };

  const handleCopy = async () => {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in non-secure contexts
    }
  };

  if (!address) {
    return (
      <button
        type="button"
        onClick={handleReveal}
        className="inline-flex items-center gap-1.5 font-medium text-[#800020] underline decoration-[#800020]/50 underline-offset-4 transition-colors hover:text-[#650016] hover:decoration-[#650016]"
      >
        <Mail className="h-3.5 w-3.5" />
        <span>Contact Codex Custodian</span>
      </button>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2 align-baseline">
      <a
        href={`mailto:${address}`}
        className="font-mono text-xs font-medium text-[#800020] underline underline-offset-2 hover:text-[#650016]"
      >
        {address}
      </a>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2 py-0.5 text-[11px] font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-[#800020]" />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" />
            <span>Copy</span>
          </>
        )}
      </button>
    </span>
  );
};

export const LegalPages: React.FC<LegalPagesProps> = ({
  page,
  onNavigateLegal,
  onBackHome,
}) => {
  const isPrivacy = page === 'privacy';
  const lastUpdated = 'December 27, 2026';

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      {/* Top navigation & switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EBE6DF] pb-5">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#800020] transition-colors hover:text-[#650016]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Codex Overview</span>
        </button>

        <div className="flex items-center gap-2">
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              onNavigateLegal('privacy');
            }}
            className={`rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors ${
              isPrivacy
                ? 'border-[#800020] bg-[#800020] text-white'
                : 'border-[#EBE6DF] bg-[#FAF9F7] text-[#444444] hover:border-[#800020]/40 hover:text-[#1C1917]'
            }`}
          >
            Privacy Policy
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              onNavigateLegal('terms');
            }}
            className={`rounded-sm border px-3 py-1.5 text-xs font-medium transition-colors ${
              !isPrivacy
                ? 'border-[#800020] bg-[#800020] text-white'
                : 'border-[#EBE6DF] bg-[#FAF9F7] text-[#444444] hover:border-[#800020]/40 hover:text-[#1C1917]'
            }`}
          >
            Terms of Service
          </a>
        </div>
      </div>

      {/* Editorial Header */}
      <header className="space-y-4 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <VaCrestLogo size={36} />
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#800020]">
              Codex • Vortex Adventures
            </p>
            <h1 className="font-serif text-3xl font-bold text-[#1C1917] sm:text-4xl">
              {isPrivacy ? 'Privacy Policy' : 'Terms of Service'}
            </h1>
          </div>
        </div>
        <p className="max-w-2xl text-sm leading-relaxed text-[#444444]">
          {isPrivacy
            ? 'How Codex handles account sign-in, contributor attribution, and campaign ruleset records for the Vortex Adventures community.'
            : 'Guidelines governing public access to the Vortex Adventures ruleset, member proposals, committee review, and editorial moderation.'}
        </p>
        <div className="flex flex-wrap items-center gap-4 border-t border-[#EBE6DF] pt-3 font-mono text-[11px] text-[#6B6560]">
          <span>Last updated: {lastUpdated}</span>
          <span>·</span>
          <span>Portal: www.the-vortex.nl</span>
        </div>
      </header>

      {isPrivacy ? (
        <article className="space-y-6">
          <section className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-6">
            <div className="flex items-center gap-2 text-[#800020]">
              <ShieldCheck className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                1. Who Operates Codex
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#444444]">
              <strong className="text-[#1C1917]">Codex • Vortex Adventures Ruleset Hub</strong> is the official digital rules reference, proposal workbench, and campaign archive operated for the Vortex Adventures live-action roleplaying (LARP) community. For privacy inquiries, account activation, or data deletion requests, please reach the{' '}
              <ObfuscatedContactLink />
              .
            </p>
          </section>

          <section className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-6">
            <div className="flex items-center gap-2 text-[#800020]">
              <Users className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                2. Information Collected During Google Sign-In
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#444444]">
              You do not need an account to browse Published rules, skills, spells, crafting recipes, or reference calculators. When you choose to sign in with Google to participate in proposals or committee reviews, Codex requests only basic OpenID Connect identity scopes (<span className="font-mono text-xs">openid</span>, <span className="font-mono text-xs">email</span>, <span className="font-mono text-xs">profile</span>):
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#444444]">
              <li>
                <strong className="text-[#1C1917]">Display Name:</strong> Shown alongside ruleset proposals, revision logs, and committee comments you submit.
              </li>
              <li>
                <strong className="text-[#1C1917]">Verified Email Address & Account Subject ID:</strong> Used strictly to identify your account, assign your member role, and verify approval status (<span className="font-mono text-xs">Pending</span> until activated by an Admin or Moderator).
              </li>
              <li>
                <strong className="text-[#1C1917]">Optional Event Identifier (PLIN):</strong> Recorded only if added by you or an administrator for Vortex Adventures campaign administration.
              </li>
            </ul>
            <p className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3.5 py-2.5 text-xs text-[#6B6560]">
              Codex never accesses your Google Drive, Gmail, Calendar, Contacts, or any third-party workspace files, and never stores user passwords.
            </p>
          </section>

          <section className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-6">
            <div className="flex items-center gap-2 text-[#800020]">
              <Lock className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                3. Visibility, Data Sharing & Cookies
              </h2>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#444444]">
              <li>
                <strong className="text-[#1C1917]">Zero Commercial Sharing:</strong> Member data is never sold, rented, or shared with advertisers or external brokers.
              </li>
              <li>
                <strong className="text-[#1C1917]">Role-Scoped Access:</strong> Email addresses and account status records are accessible only to authorized Administrators and Moderators. Casual visitors only receive Published ruleset canon.
              </li>
              <li>
                <strong className="text-[#1C1917]">Essential Cookies & Theme Preference:</strong> Codex uses strictly necessary <span className="font-mono text-xs">HttpOnly</span> session and OAuth security cookies (<span className="font-mono text-xs">codex_session</span>, <span className="font-mono text-xs">oauth_state_nonce</span>) to maintain sign-in state, plus a local browser preference (<span className="font-mono text-xs">codex_theme</span>) for Light/Dark appearance. No advertising or cross-site tracking cookies are used.
              </li>
            </ul>
          </section>

          <section className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-6">
            <div className="flex items-center gap-2 text-[#800020]">
              <FileText className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                4. Data Retention, Future Identity Providers & Deletion Rights
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#444444]">
              Your account record remains stored in our PostgreSQL database while you remain an active or pending member of the Vortex Adventures ruleset workspace. In the future, Vortex Adventures may also connect its central member system (<span className="font-medium text-[#1C1917]">Eru</span>) as an optional sign-in method under this same policy.
            </p>
            <p className="text-sm leading-relaxed text-[#444444]">
              You may sign out at any time from the account menu or request deactivation/deletion of your account details via the{' '}
              <ObfuscatedContactLink />
              . Historical canon revision logs may retain minimal editorial attribution to preserve ruleset audit integrity.
            </p>
          </section>
        </article>
      ) : (
        <article className="space-y-6">
          <section className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-6">
            <div className="flex items-center gap-2 text-[#800020]">
              <BookOpen className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                1. Purpose of Codex
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#444444]">
              <strong className="text-[#1C1917]">Codex • Vortex Adventures Ruleset Hub</strong> provides the Vortex Adventures community with searchable game rules, character creation and crafting calculators, campaign lore references, and a structured governance workflow for proposing and reviewing rule updates.
            </p>
          </section>

          <section className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-6">
            <div className="flex items-center gap-2 text-[#800020]">
              <Users className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                2. Visitor Access & Approved Member Accounts
              </h2>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#444444]">
              <li>
                <strong className="text-[#1C1917]">Casual Visitors:</strong> Anyone may browse Published canon rules, skills, spells, alchemy, crafting, imbues, lands, and calculators in read-only mode without signing in.
              </li>
              <li>
                <strong className="text-[#1C1917]">Member Registration:</strong> Signing in via Google creates an account in <span className="font-mono text-xs">Pending</span> status. An Administrator or Moderator must approve the account and assign appropriate roles (<span className="font-mono text-xs">Player</span>, <span className="font-mono text-xs">Referee</span>, <span className="font-mono text-xs">Committee</span>, <span className="font-mono text-xs">Moderator</span>) before proposals, comments, or draft inspection are enabled.
              </li>
              <li>
                <strong className="text-[#1C1917]">Account Conduct:</strong> You are responsible for keeping your sign-in credentials secure and not misrepresenting another player or game referee.
              </li>
            </ul>
          </section>

          <section className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-6">
            <div className="flex items-center gap-2 text-[#800020]">
              <Scale className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                3. Ruleset Canon, Draft Proposals & Event Precedence
              </h2>
            </div>
            <p className="text-sm leading-relaxed text-[#444444]">
              Items marked <span className="font-mono text-xs">Draft</span> or <span className="font-mono text-xs">Under Review</span> are working proposals for future cycles and carry no in-game authority until formally <span className="font-mono text-xs">Approved</span> and <span className="font-mono text-xs">Published</span>. In accordance with Vortex Adventures’ core principle (<em className="font-serif text-base text-[#1C1917]">Regel en Uitzondering</em>), specific printed rulings supersede general rules, and live Game Referees (<span className="italic">Spelleiders</span>) hold final adjudication on the field during active events.
            </p>
          </section>

          <section className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-6">
            <div className="flex items-center gap-2 text-[#800020]">
              <ShieldCheck className="h-4 w-4" />
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                4. Moderation, Intellectual Property & Availability
              </h2>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#444444]">
              <li>
                <strong className="text-[#1C1917]">Constructive Commentary:</strong> Proposals and committee discussions must remain civil and relevant to Vortex Adventures gameplay. Moderators may redact or remove inappropriate comments, revert erroneous revisions, or deactivate accounts that abuse the platform.
              </li>
              <li>
                <strong className="text-[#1C1917]">Content Rights:</strong> Vortex Adventures ruleset texts, world lore, and brand assets remain the property of Vortex Adventures. Submitted rule proposals and feedback may be incorporated into official Vortex Adventures rulebooks.
              </li>
              <li>
                <strong className="text-[#1C1917]">Service Availability:</strong> Codex is provided on an &ldquo;as is&rdquo; basis for community reference without guarantee of uninterrupted uptime. Questions may be directed to the{' '}
                <ObfuscatedContactLink />
                .
              </li>
            </ul>
          </section>
        </article>
      )}
    </div>
  );
};

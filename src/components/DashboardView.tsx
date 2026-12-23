import React from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import {
  ItemRevision,
  RoleDefinition,
  RulesetItem,
  RulesetVersion,
  User,
  canAccessCommitteePage,
  canAccessHistoryPage,
  canInspectItem,
  hasPermission,
  isRefereeOnlyDraftViewer,
} from '../types';
import { VaCrestLogo } from './VaCrestLogo';
import { NavTab } from './Navbar';
import codexHeroImg from '../assets/images/codex_hero_1797933698913.jpg';
import knightlyArmourImg from '../assets/images/knightly_armour_1797933696569.jpg';
import alchemicalApothecaryImg from '../assets/images/alchemical_apothecary_1797933697389.jpg';
import pentagonGroundsImg from '../assets/images/pentagon_grounds_1797933698811.jpg';

interface DashboardViewProps {
  versions: RulesetVersion[];
  items: RulesetItem[];
  revisions?: ItemRevision[];
  currentUser: User;
  roleDefinitions?: RoleDefinition[];
  setActiveTab: (tab: NavTab) => void;
  onOpenRulesSubTab: (subTab: string) => void;
  onOpenSuggestModal: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  versions,
  items,
  revisions = [],
  currentUser,
  roleDefinitions,
  setActiveTab,
  onOpenRulesSubTab,
  onOpenSuggestModal,
}) => {
  const activeVersion = versions.find((v) => v.status === 'Active') ?? versions[0];
  const draftVersion = versions.find((v) => v.status === 'Draft');

  const canPropose = hasPermission(currentUser, 'propose_rules', roleDefinitions);
  const canViewDrafts = hasPermission(currentUser, 'view_drafts', roleDefinitions);
  const isRefereeOnly = isRefereeOnlyDraftViewer(currentUser, roleDefinitions);
  const canCommittee = canAccessCommitteePage(currentUser, roleDefinitions);
  const canHistory = canAccessHistoryPage(currentUser, roleDefinitions);

  const inspectableItems = items.filter((i) =>
    canInspectItem(i, currentUser, roleDefinitions, revisions)
  );
  const publishedCount = inspectableItems.filter((i) => i.status === 'Published').length;
  const approvedCount = inspectableItems.filter((i) => i.status === 'Approved').length;
  const inReviewCount = inspectableItems.filter((i) => i.status === 'Under Review').length;
  const draftCount = inspectableItems.filter((i) => i.status === 'Draft').length;

  const portalCards = [
    {
      title: 'Armour & Casting',
      description: 'Coverage tiers, shield specs, and spell-casting limits in physical armour.',
      action: 'Open calculator',
      image: knightlyArmourImg,
      alt: 'Plate and mail armour pieces on a wooden stand',
      subTab: 'armour-calc',
    },
    {
      title: 'Alchemy & Apothecary',
      description: 'Concoction recipes, magical herbs, and the 3:1 core herb substitution tool.',
      action: 'Open grimoire',
      image: alchemicalApothecaryImg,
      alt: 'Glass vials and dried herbs on an apothecary workbench',
      subTab: 'alchemy',
    },
    {
      title: 'Lands & Rituals',
      description: 'Pentagon ritual grounds, regional yields, peoples, and campaign dispatches.',
      action: 'View records',
      image: pentagonGroundsImg,
      alt: 'Standing stones ritual circle on misty fields',
      subTab: 'lands',
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-12 px-4 py-10 sm:px-6 lg:px-8">
      {/* Section 1: Editorial 2-Column Hero */}
      <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="flex items-center gap-4">
            <VaCrestLogo size={48} />
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#800020]">
                Vortex Adventures
              </p>
              <h1 className="font-serif text-5xl font-bold tracking-tight text-[#1C1917] sm:text-6xl">
                CODEX
              </h1>
            </div>
          </div>

          <p className="max-w-2xl font-serif text-xl leading-relaxed text-[#444444] sm:text-2xl">
            Codex is the Vortex Adventures ruleset hub for versioned rulings, committee reviews, reference calculators, and campaign records.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onOpenRulesSubTab('rules')}
              className="inline-flex items-center gap-2 rounded-sm bg-[#800020] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#650016]"
            >
              <span>Browse Rules</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            {canPropose && (
              <button
                type="button"
                onClick={onOpenSuggestModal}
                className="inline-flex items-center gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-5 py-2.5 text-sm font-medium text-[#1C1917] transition-colors hover:border-[#800020]/50 hover:bg-white"
              >
                <Plus className="h-4 w-4 text-[#800020]" />
                <span>Suggest a Change</span>
              </button>
            )}

            {canCommittee && (
              <button
                type="button"
                onClick={() => setActiveTab('committee')}
                className="px-3 py-2.5 text-sm font-medium text-[#800020] underline-offset-4 transition-colors hover:text-[#650016] hover:underline"
              >
                Committee Review
              </button>
            )}
          </div>
        </div>

        <figure className="lg:col-span-5">
          <div className="overflow-hidden rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
            <img
              src={codexHeroImg}
              alt="Open leather-bound rulebook resting on a wooden council table"
              className="aspect-[4/3] w-full object-cover object-center"
            />
          </div>
          <figcaption className="mt-2.5 flex items-center justify-between text-xs text-[#6B6560]">
            <span>Active Canon · {activeVersion.version}</span>
            <span className="font-mono tabular-nums">{activeVersion.releaseDate}</span>
          </figcaption>
        </figure>
      </section>

      {/* Section 2: Concise Editions Strip */}
      <section className="grid grid-cols-1 divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] md:grid-cols-2 md:divide-x md:divide-y-0">
        {/* Active Canon */}
        <div className="flex flex-col justify-between gap-4 p-6 sm:p-7">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                {activeVersion.version}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#16A34A]/30 bg-white px-2 py-0.5 text-[11px] font-medium text-[#15803D]">
                <span className="h-1.5 w-1.5 rounded-sm bg-[#16A34A]" />
                Active Canon
              </span>
            </div>
            <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
              {activeVersion.title}
            </h2>
            <p className="text-sm leading-relaxed text-[#444444]">{activeVersion.summary}</p>
          </div>
          <div className="flex items-center justify-between border-t border-[#EBE6DF] pt-4 text-xs">
            <span className="font-mono text-[#6B6560] tabular-nums">
              {publishedCount} published · {approvedCount} approved
            </span>
            <button
              type="button"
              onClick={() => onOpenRulesSubTab('rules')}
              className="inline-flex items-center gap-1 font-semibold text-[#800020] hover:text-[#650016]"
            >
              Inspect canon
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Committee Draft */}
        <div className="flex flex-col justify-between gap-4 p-6 sm:p-7">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#1C1917]">
                {draftVersion?.version ?? 'V07-Draft'}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#D97706]/30 bg-white px-2 py-0.5 text-[11px] font-medium text-[#B45309]">
                <span className="h-1.5 w-1.5 rounded-sm bg-[#D97706]" />
                Committee Review
              </span>
            </div>
            <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
              {draftVersion?.title ?? 'Upcoming Refresher Cycle'}
            </h2>
            <p className="text-sm leading-relaxed text-[#444444]">
              {draftVersion?.summary ?? 'Open proposals awaiting referee and committee sign-off.'}
            </p>
          </div>
          <div className="flex items-center justify-between border-t border-[#EBE6DF] pt-4 text-xs">
            <span className="font-mono text-[#6B6560] tabular-nums">
              {canViewDrafts
                ? isRefereeOnly
                  ? `${inReviewCount} own in review · ${draftCount} own drafts`
                  : `${inReviewCount} in review · ${draftCount} drafts`
                : '0 active reviews visible'}
            </span>
            {canCommittee && (
              <button
                type="button"
                onClick={() => setActiveTab('committee')}
                className="inline-flex items-center gap-1 font-semibold text-[#800020] hover:text-[#650016]"
              >
                Open workbench
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Section 3: 3 Editorial Domain Portal Cards */}
      <section className="space-y-5">
        <div className="flex items-baseline justify-between border-b border-[#EBE6DF] pb-3">
          <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
            Reference Domains
          </h2>
          {canHistory && (
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className="text-xs font-medium text-[#800020] hover:underline"
            >
              View revision history
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {portalCards.map((card) => (
            <button
              key={card.subTab}
              type="button"
              onClick={() => onOpenRulesSubTab(card.subTab)}
              className="group flex flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white text-left transition-colors hover:border-[#800020]/50"
            >
              <div className="aspect-[16/10] w-full overflow-hidden border-b border-[#EBE6DF] bg-[#FAF9F7]">
                <img
                  src={card.image}
                  alt={card.alt}
                  className="h-full w-full object-cover object-center"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between space-y-4 p-5">
                <div className="space-y-1.5">
                  <h3 className="font-serif text-xl font-semibold text-[#1C1917] transition-colors group-hover:text-[#800020]">
                    {card.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#6B6560]">{card.description}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#800020]">
                  {card.action}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};

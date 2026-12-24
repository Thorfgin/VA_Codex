import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Pencil,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  MOCK_SKILLS,
  SKILL_DOMAIN_CATEGORIES,
  SkillCategoryType,
  SkillEntry,
  buildNewSkillCode,
  buildSkillCode,
  formatSkillBaseline,
} from '../data/skills';
import {
  MOCK_SPELL_TECHNIQUES,
  SpellTechniqueEntry,
} from './SpellsTechniquesSection';
import { RuleCategory, RulesetItem, User } from '../types';

export { MOCK_SKILLS };
export type { SkillCategoryType, SkillEntry };

function formatAbilityEnLabel(nameEn: string): string {
  return nameEn
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\bIi\b/g, 'II')
    .replace(/\bIii\b/g, 'III');
}

function getAbilityTypeLabel(entry: SpellTechniqueEntry): {
  nl: string;
  en: string;
} {
  if (entry.kind === 'spells') {
    return entry.tier === 'basic'
      ? { nl: 'Basisspreuk', en: 'Basic Spell' }
      : { nl: 'Extra spreuk', en: 'Extra Spell' };
  }
  return entry.tier === 'basic'
    ? { nl: 'Basistechniek', en: 'Basic Technique' }
    : { nl: 'Extra techniek', en: 'Extra Technique' };
}

interface ProposalModalState {
  mode: 'new' | 'edit' | 'delete';
  target?: SkillEntry;
}

interface SkillsSectionProps {
  category: SkillCategoryType;
  currentUser: User;
  canPropose: boolean;
  inspectableItems: RulesetItem[];
  onCreateItem: (draft: {
    code: string;
    titleNl: string;
    titleEn: string;
    category: RuleCategory;
    sourceBook: string;
    version: string;
    contentNl: string;
    contentEn: string;
    tags: string[];
  }) => string;
  onOpenProposal: (ruleId: string) => void;
}

export const SkillsSection: React.FC<SkillsSectionProps> = ({
  category,
  currentUser,
  canPropose,
  inspectableItems,
  onCreateItem,
  onOpenProposal,
}) => {
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [proposalModal, setProposalModal] =
    useState<ProposalModalState | null>(null);

  // Filter fields
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [costFilter, setCostFilter] = useState('All');
  const [prerequisiteFilter, setPrerequisiteFilter] = useState('All');
  const [abilitiesFilter, setAbilitiesFilter] = useState<
    'All' | 'WithAbilities' | 'WithoutAbilities'
  >('All');
  const [proposalFilter, setProposalFilter] = useState<
    'All' | 'WithProposal' | 'Standard'
  >('All');

  // Proposal form fields
  const [propCode, setPropCode] = useState('');
  const [propCodeTouched, setPropCodeTouched] = useState(false);
  const [formNameNl, setFormNameNl] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formCostPoints, setFormCostPoints] = useState<number>(2);
  const [formCategoryChoice, setFormCategoryChoice] = useState(
    SKILL_DOMAIN_CATEGORIES[0].id
  );
  const [formCategoryNl, setFormCategoryNl] = useState(
    SKILL_DOMAIN_CATEGORIES[0].nl
  );
  const [formCategoryEn, setFormCategoryEn] = useState(
    SKILL_DOMAIN_CATEGORIES[0].en
  );
  const [formPrereqIds, setFormPrereqIds] = useState<string[]>([]);
  const [formPrereqPicker, setFormPrereqPicker] = useState('');
  const [formPrereqError, setFormPrereqError] = useState('');
  const [formReqNl, setFormReqNl] = useState('');
  const [formReqEn, setFormReqEn] = useState('');
  const [formDescNl, setFormDescNl] = useState('');
  const [formDescEn, setFormDescEn] = useState('');
  const [deleteReasonNl, setDeleteReasonNl] = useState('');
  const [deleteReasonEn, setDeleteReasonEn] = useState('');

  useEffect(() => {
    setSearchQuery('');
    setCategoryFilter('All');
    setCostFilter('All');
    setPrerequisiteFilter('All');
    setAbilitiesFilter('All');
    setProposalFilter('All');
  }, [category]);

  useEffect(() => {
    if (!selectedSkillId && !proposalModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (proposalModal) {
          setProposalModal(null);
        } else {
          setSelectedSkillId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedSkillId, proposalModal]);

  const isBasic = category === 'basic';
  const isCommittee = currentUser.roles.includes('Committee');
  const title = isBasic ? 'Basic Skills' : 'Extra Skills';
  const subtitle = isBasic
    ? 'Foundation skills available to characters during creation and progression.'
    : 'Specialized and advanced skills requiring prerequisites or additional investment.';

  const entries = MOCK_SKILLS.filter((skill) => skill.category === category);
  const proposalMap = new Map(
    entries.map((skill) => {
      const editCode = buildSkillCode(skill.nameNl, false);
      const delCode = buildSkillCode(skill.nameNl, true);
      const match =
        inspectableItems.find((item) => {
          const codeUpper = item.code.toUpperCase();
          return (
            (codeUpper === editCode || codeUpper === delCode) &&
            (item.status === 'Under Review' || item.status === 'Draft')
          );
        }) ?? null;
      return [skill.id, match];
    })
  );
  const showActionsCol =
    isCommittee || Array.from(proposalMap.values()).some(Boolean);

  const linkedAbilitiesMap = new Map(
    entries.map((skill) => [
      skill.id,
      MOCK_SPELL_TECHNIQUES.filter((entry) => entry.skillId === skill.id),
    ])
  );

  const categoryOptions = Array.from(
    new Map(
      [
        ...SKILL_DOMAIN_CATEGORIES.map((cat) => [
          cat.nl,
          { nl: cat.nl, en: cat.en },
        ] as const),
        ...entries.map((skill) => [
          skill.skillCategoryNl,
          { nl: skill.skillCategoryNl, en: skill.skillCategoryEn },
        ] as const),
      ]
    ).values()
  );

  const costOptions = Array.from(
    new Set(entries.map((skill) => skill.costPoints))
  ).sort((a, b) => a - b);

  const prerequisiteOptions = isBasic
    ? []
    : MOCK_SKILLS.filter((skill) =>
        entries.some((entry) => entry.prerequisiteSkillIds?.includes(skill.id))
      );

  const searchLower = searchQuery.trim().toLowerCase();
  const filteredEntries = entries.filter((skill) => {
    if (categoryFilter !== 'All' && skill.skillCategoryNl !== categoryFilter) {
      return false;
    }
    if (costFilter !== 'All' && String(skill.costPoints) !== costFilter) {
      return false;
    }
    if (
      !isBasic &&
      prerequisiteFilter !== 'All' &&
      !skill.prerequisiteSkillIds?.includes(prerequisiteFilter)
    ) {
      return false;
    }

    const linkedAbilities = linkedAbilitiesMap.get(skill.id) ?? [];
    if (abilitiesFilter === 'WithAbilities' && linkedAbilities.length === 0) {
      return false;
    }
    if (abilitiesFilter === 'WithoutAbilities' && linkedAbilities.length > 0) {
      return false;
    }

    const hasProposal = Boolean(proposalMap.get(skill.id));
    if (proposalFilter === 'WithProposal' && !hasProposal) {
      return false;
    }
    if (proposalFilter === 'Standard' && hasProposal) {
      return false;
    }

    if (!searchLower) return true;
    return (
      skill.nameNl.toLowerCase().includes(searchLower) ||
      skill.nameEn.toLowerCase().includes(searchLower) ||
      skill.skillCategoryNl.toLowerCase().includes(searchLower) ||
      skill.skillCategoryEn.toLowerCase().includes(searchLower) ||
      skill.requirementsNl.toLowerCase().includes(searchLower) ||
      skill.requirementsEn.toLowerCase().includes(searchLower) ||
      skill.descriptionNl.toLowerCase().includes(searchLower) ||
      skill.descriptionEn.toLowerCase().includes(searchLower) ||
      linkedAbilities.some(
        (ability) =>
          ability.nameNl.toLowerCase().includes(searchLower) ||
          (ability.nameEn &&
            ability.nameEn.toLowerCase().includes(searchLower))
      )
    );
  });

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    categoryFilter !== 'All' ||
    costFilter !== 'All' ||
    (!isBasic && prerequisiteFilter !== 'All') ||
    abilitiesFilter !== 'All' ||
    proposalFilter !== 'All';

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('All');
    setCostFilter('All');
    setPrerequisiteFilter('All');
    setAbilitiesFilter('All');
    setProposalFilter('All');
  };

  const selectedSkill = selectedSkillId
    ? entries.find((skill) => skill.id === selectedSkillId) ?? null
    : null;
  const selectedLinkedAbilities = selectedSkill
    ? MOCK_SPELL_TECHNIQUES.filter((entry) => entry.skillId === selectedSkill.id)
    : [];
  const selectedActiveProposal = selectedSkill
    ? proposalMap.get(selectedSkill.id) ?? null
    : null;

  const openNewModal = () => {
    const defaultCat = SKILL_DOMAIN_CATEGORIES[0];
    setPropCode(buildNewSkillCode(''));
    setPropCodeTouched(false);
    setFormNameNl('');
    setFormNameEn('');
    setFormCostPoints(isBasic ? 2 : 4);
    setFormCategoryChoice(defaultCat.id);
    setFormCategoryNl(defaultCat.nl);
    setFormCategoryEn(defaultCat.en);
    setFormPrereqIds([]);
    setFormPrereqPicker('');
    setFormPrereqError('');
    setFormReqNl(isBasic ? 'Geen vereisten' : '');
    setFormReqEn(isBasic ? 'No requirements' : '');
    setFormDescNl('');
    setFormDescEn('');
    setProposalModal({ mode: 'new' });
  };

  const openEditModal = (skill: SkillEntry) => {
    const inferredPrereqs = !isBasic
      ? skill.prerequisiteSkillIds && skill.prerequisiteSkillIds.length > 0
        ? skill.prerequisiteSkillIds
        : MOCK_SKILLS.filter(
            (s) =>
              s.id !== skill.id &&
              skill.requirementsNl
                .toLowerCase()
                .includes(s.nameNl.toLowerCase())
          ).map((s) => s.id)
      : [];

    const matchedCat = SKILL_DOMAIN_CATEGORIES.find(
      (cat) =>
        cat.nl.toLowerCase() === skill.skillCategoryNl.trim().toLowerCase()
    );

    setPropCode(buildSkillCode(skill.nameNl, false));
    setPropCodeTouched(true);
    setFormNameNl(skill.nameNl);
    setFormNameEn(skill.nameEn);
    setFormCostPoints(skill.costPoints);
    setFormCategoryChoice(matchedCat ? matchedCat.id : '__custom__');
    setFormCategoryNl(skill.skillCategoryNl);
    setFormCategoryEn(skill.skillCategoryEn);
    setFormPrereqIds(inferredPrereqs);
    setFormPrereqPicker('');
    setFormPrereqError('');
    setFormReqNl(isBasic ? 'Geen vereisten' : skill.requirementsNl);
    setFormReqEn(isBasic ? 'No requirements' : skill.requirementsEn);
    setFormDescNl(skill.descriptionNl);
    setFormDescEn(skill.descriptionEn);
    setProposalModal({ mode: 'edit', target: skill });
  };

  const handleCategoryChoiceChange = (choiceId: string) => {
    setFormCategoryChoice(choiceId);
    if (choiceId === '__custom__') {
      return;
    }
    const preset = SKILL_DOMAIN_CATEGORIES.find((cat) => cat.id === choiceId);
    if (preset) {
      setFormCategoryNl(preset.nl);
      setFormCategoryEn(preset.en);
    }
  };

  const syncReqLabelsFromPrereqs = (ids: string[]) => {
    const matched = ids
      .map((id) => MOCK_SKILLS.find((s) => s.id === id))
      .filter((s): s is SkillEntry => Boolean(s));
    setFormReqNl(matched.map((s) => s.nameNl).join(', '));
    setFormReqEn(
      matched.map((s) => formatAbilityEnLabel(s.nameEn)).join(', ')
    );
  };

  const handleAddPrereq = (skillId: string) => {
    if (!skillId) return;
    if (!formPrereqIds.includes(skillId)) {
      const next = [...formPrereqIds, skillId];
      setFormPrereqIds(next);
      setFormPrereqError('');
      syncReqLabelsFromPrereqs(next);
    }
    setFormPrereqPicker('');
  };

  const handleRemovePrereq = (skillId: string) => {
    const next = formPrereqIds.filter((id) => id !== skillId);
    setFormPrereqIds(next);
    syncReqLabelsFromPrereqs(next);
  };

  const openDeleteModal = (skill: SkillEntry) => {
    const baseline = formatSkillBaseline(skill);
    setPropCode(buildSkillCode(skill.nameNl, true));
    setPropCodeTouched(true);
    setDeleteReasonNl(
      `Voorstel om vaardigheid "${skill.nameNl}" te verwijderen.\n\nHuidige tekst:\n${baseline.nl}`
    );
    setDeleteReasonEn(
      `Proposal to remove skill "${skill.nameEn}" (${skill.nameNl}).\n\nCurrent text:\n${baseline.en}`
    );
    setProposalModal({ mode: 'delete', target: skill });
  };

  const handleProposalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposalModal) return;

    const { mode, target } = proposalModal;

    if (mode === 'delete' && target) {
      if (!deleteReasonNl.trim()) return;
      onCreateItem({
        code:
          propCode.trim().toUpperCase() || buildSkillCode(target.nameNl, true),
        titleNl: `Verwijderingsvoorstel: ${target.nameNl}`,
        titleEn: `Removal proposal: ${target.nameEn}`,
        category: 'Vaardigheden',
        sourceBook: `${title} V07-Draft`,
        version: 'V07-Draft',
        contentNl: deleteReasonNl.trim(),
        contentEn: deleteReasonEn.trim() || deleteReasonNl.trim(),
        tags: [
          target.nameNl,
          target.nameEn,
          title,
          'Removal Proposal',
          'Vaardigheden',
        ],
      });
      setProposalModal(null);
      return;
    }

    if (!formNameNl.trim() || !formDescNl.trim() || !formCategoryNl.trim()) return;

    const selectedPrereqs = formPrereqIds
      .map((id) => MOCK_SKILLS.find((s) => s.id === id))
      .filter((s): s is SkillEntry => Boolean(s));

    if (!isBasic && selectedPrereqs.length === 0) {
      setFormPrereqError('Select at least one prerequisite skill.');
      return;
    }

    const finalCategoryNl = formCategoryNl.trim();
    const finalCategoryEn = formCategoryEn.trim() || finalCategoryNl;

    const finalReqNl = isBasic
      ? 'Geen vereisten'
      : formReqNl.trim() || selectedPrereqs.map((s) => s.nameNl).join(', ');
    const finalReqEn = isBasic
      ? 'No requirements'
      : formReqEn.trim() ||
        selectedPrereqs.map((s) => formatAbilityEnLabel(s.nameEn)).join(', ');

    const contentNl = [
      `Naam: ${formNameNl.trim()} (${formCostPoints})`,
      `Categorie: ${finalCategoryNl}`,
      `Kosten: ${formCostPoints} ${formCostPoints === 1 ? 'punt' : 'punten'}`,
      `Vereisten: ${finalReqNl}`,
      `Omschrijving: ${formDescNl.trim()}`,
    ].join('\n');

    const contentEn = [
      `Name: ${formNameEn.trim() || formNameNl.trim()} (${formCostPoints})`,
      `Category: ${finalCategoryEn}`,
      `Cost: ${formCostPoints} ${formCostPoints === 1 ? 'point' : 'points'}`,
      `Requirements: ${finalReqEn}`,
      `Description: ${formDescEn.trim() || formDescNl.trim()}`,
    ].join('\n');

    const isNew = mode === 'new';
    onCreateItem({
      code:
        propCode.trim().toUpperCase() ||
        (isNew
          ? buildNewSkillCode(formNameNl.trim())
          : buildSkillCode(target?.nameNl ?? formNameNl.trim(), false)),
      titleNl: isNew
        ? `Nieuwe Vaardigheid: ${formNameNl.trim()}`
        : formNameNl.trim(),
      titleEn: isNew
        ? `New Skill: ${formNameEn.trim() || formNameNl.trim()}`
        : formNameEn.trim() || formNameNl.trim(),
      category: 'Vaardigheden',
      sourceBook: `${title} — ${finalCategoryNl} V07-Draft`,
      version: 'V07-Draft',
      contentNl,
      contentEn,
      tags: Array.from(
        new Set([
          ...(target ? [target.nameNl] : []),
          formNameNl.trim(),
          finalCategoryNl,
          ...selectedPrereqs.map((s) => s.nameNl),
          title,
          'vaardigheid',
          'skill',
          ...(isNew ? ['New Skill'] : []),
          'Vaardigheden',
        ])
      ),
    });
    setProposalModal(null);
  };

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col justify-between gap-3 border-b border-[#EBE6DF] pb-5 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#800020]">
            01 · Core Rules · Skills
          </p>
          <h2 className="font-serif text-3xl font-semibold text-[#1C1917]">
            {title}
          </h2>
          <p className="text-xs text-[#6B6560]">
            {subtitle} Select any row to view the full bilingual rule text and linked abilities.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <p className="font-mono text-[11px] text-[#6B6560]">
            {entries.length}{' '}
            {entries.length === 1 ? 'preview entry' : 'preview entries'}
          </p>
          {canPropose && (
            <button
              type="button"
              onClick={openNewModal}
              className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Propose new Skill</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="space-y-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3">
        {/* Row 1: Expanded Search & Category */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
          <div className="relative md:col-span-8">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${isBasic ? 'basic' : 'extra'} skills, requirements, or linked spells...`}
              aria-label={`Search ${title}`}
              className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
            />
          </div>

          <div className="md:col-span-4">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by skill category"
              className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
            >
              <option value="All">All categories</option>
              {categoryOptions.map((cat) => (
                <option key={cat.nl} value={cat.nl}>
                  {cat.nl}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Cost, Prerequisite (Extra), Spells/Techniques & Proposal Status */}
        <div
          className={`grid grid-cols-1 gap-2.5 ${
            isBasic ? 'sm:grid-cols-3' : 'sm:grid-cols-2 md:grid-cols-4'
          }`}
        >
          <select
            value={costFilter}
            onChange={(e) => setCostFilter(e.target.value)}
            aria-label="Filter by point cost"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            <option value="All">All costs</option>
            {costOptions.map((cost) => (
              <option key={cost} value={String(cost)}>
                {cost} {cost === 1 ? 'pt' : 'pts'}
              </option>
            ))}
          </select>

          {!isBasic && (
            <select
              value={prerequisiteFilter}
              onChange={(e) => setPrerequisiteFilter(e.target.value)}
              aria-label="Filter by prerequisite skill"
              className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
            >
              <option value="All">All prerequisites</option>
              {prerequisiteOptions.map((prereq) => (
                <option key={prereq.id} value={prereq.id}>
                  Requires: {prereq.nameNl}
                </option>
              ))}
            </select>
          )}

          <select
            value={abilitiesFilter}
            onChange={(e) =>
              setAbilitiesFilter(
                e.target.value as 'All' | 'WithAbilities' | 'WithoutAbilities'
              )
            }
            aria-label="Filter by linked spells or techniques"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            <option value="All">All spells &amp; techniques</option>
            <option value="WithAbilities">Grants spells / techniques</option>
            <option value="WithoutAbilities">No linked spells / techniques</option>
          </select>

          <select
            value={proposalFilter}
            onChange={(e) =>
              setProposalFilter(
                e.target.value as 'All' | 'WithProposal' | 'Standard'
              )
            }
            aria-label="Filter by proposal status"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            <option value="All">All statuses</option>
            <option value="WithProposal">Active proposal</option>
            <option value="Standard">No active proposal</option>
          </select>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="flex items-center justify-between text-xs text-[#6B6560]">
          <span>
            Showing{' '}
            <strong className="text-[#1C1917]">{filteredEntries.length}</strong>{' '}
            of {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
          </span>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#800020] hover:underline"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset filters</span>
          </button>
        </div>
      )}

      {/* Compact Item List Table (matching Definitions style) */}
      {entries.length === 0 ? (
        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-14 text-center">
          <ScrollText className="mx-auto h-6 w-6 text-[#800020]/70" />
          <p className="mt-2.5 text-sm font-medium text-[#1C1917]">
            No skills added yet
          </p>
          <p className="mt-1 text-xs text-[#6B6560]">
            Entries for {title} will appear here once loaded from the
            Vaardigheden PDF.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
          <table className="w-full min-w-[820px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                <th className="py-2 pl-4 pr-3 font-semibold">Skill (NL / EN)</th>
                <th className="px-3 py-2 font-semibold">Category</th>
                <th className="px-3 py-2 text-center font-semibold">Cost</th>
                <th className="px-3 py-2 font-semibold">Requirements (NL / EN)</th>
                <th className="px-3 py-2 font-semibold">
                  Spells / Techniques
                </th>
                {showActionsCol && (
                  <th className="px-3 py-2 font-semibold">Actions</th>
                )}
                <th
                  className="w-8 py-2 pr-3"
                  aria-label="Open skill details"
                />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EBE6DF]">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={showActionsCol ? 7 : 6}
                    className="px-6 py-10 text-center text-xs text-[#6B6560]"
                  >
                    No skills match the current filters.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((skill) => {
                  const linkedAbilities =
                    linkedAbilitiesMap.get(skill.id) ?? [];
                  const activeProposal = proposalMap.get(skill.id) ?? null;

                return (
                  <tr
                    key={skill.id}
                    onClick={() => setSelectedSkillId(skill.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedSkillId(skill.id);
                      }
                    }}
                    tabIndex={0}
                    role="button"
                    aria-label={`View details for ${skill.nameNl}`}
                    className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                  >
                    <td className="max-w-[230px] py-2.5 pl-4 pr-3">
                      <p className="font-medium text-[#1C1917] group-hover:text-[#800020]">
                        {skill.nameNl}
                      </p>
                      <p className="font-mono text-[11px] italic text-[#6B6560]">
                        {formatAbilityEnLabel(skill.nameEn)}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs leading-snug">
                      <p className="font-medium text-[#1C1917]">
                        {skill.skillCategoryNl}
                      </p>
                      {skill.skillCategoryEn &&
                        skill.skillCategoryEn !== skill.skillCategoryNl && (
                          <p className="italic text-[#6B6560]">
                            {skill.skillCategoryEn}
                          </p>
                        )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-center font-mono text-xs tabular-nums">
                      <span className="font-semibold text-[#800020]">
                        {skill.costPoints}
                      </span>
                      <span className="ml-1 text-[10px] text-[#8C847B]">
                        pt
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs leading-relaxed">
                      <p className="text-[#444444]">{skill.requirementsNl}</p>
                      {skill.requirementsEn && (
                        <p className="mt-0.5 italic text-[#6B6560]">
                          {skill.requirementsEn}
                        </p>
                      )}
                    </td>
                    <td className="max-w-[240px] px-3 py-2.5 text-xs leading-relaxed">
                      {linkedAbilities.length > 0 ? (
                        <p className="text-[#444444]">
                          {linkedAbilities.map((ability, idx) => (
                            <React.Fragment key={ability.id}>
                              {idx > 0 && (
                                <span className="text-[#A8A29E]">, </span>
                              )}
                              <span>{ability.nameNl}</span>{' '}
                              <span className="font-mono text-[10px] text-[#800020] tabular-nums">
                                ({ability.levelOrManaCost})
                              </span>
                            </React.Fragment>
                          ))}
                        </p>
                      ) : (
                        <span className="font-mono text-[11px] text-[#A8A29E]">
                          —
                        </span>
                      )}
                    </td>
                    {showActionsCol && (
                      <td
                        className="whitespace-nowrap px-3 py-2.5 text-xs"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1.5">
                          {isCommittee && (
                            <button
                              type="button"
                              onClick={() => openEditModal(skill)}
                              className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                              title={`Propose edit for ${skill.nameNl}`}
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                          )}
                          {isCommittee && (
                            <button
                              type="button"
                              onClick={() => openDeleteModal(skill)}
                              className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                              title={`Propose removal of ${skill.nameNl}`}
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          )}
                          {activeProposal && (
                            <button
                              type="button"
                              onClick={() => onOpenProposal(activeProposal.id)}
                              className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-1 text-[10px] font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
                              title="Open active proposal"
                            >
                              <span>
                                Proposal (
                                {activeProposal.status === 'Draft'
                                  ? 'Draft'
                                  : 'In Review'}
                                )
                              </span>
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                    <td className="py-2.5 pr-3 text-right">
                      <ChevronRight className="inline-block h-4 w-4 text-[#A8A29E] transition-colors group-hover:text-[#800020]" />
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Skill Detail Modal */}
      {selectedSkill && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setSelectedSkillId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="skill-detail-modal-title"
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="min-w-0 space-y-0.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
                  Skills · {title}
                </p>
                <h3
                  id="skill-detail-modal-title"
                  className="font-serif text-2xl font-semibold text-[#1C1917]"
                >
                  {selectedSkill.nameNl}{' '}
                  <span className="font-mono text-base font-normal text-[#800020]">
                    ({selectedSkill.costPoints})
                  </span>
                </h3>
                <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#6B6560]">
                  ({selectedSkill.nameEn})
                </p>
              </div>
              <div className="flex shrink-0 items-start gap-3">
                <div className="text-right">
                  <p className="font-serif text-2xl font-semibold leading-none text-[#800020] tabular-nums">
                    {selectedSkill.costPoints}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6560]">
                    {selectedSkill.costPoints === 1 ? 'punt' : 'punten'}
                  </p>
                  <p className="font-mono text-[9px] italic text-[#8C847B]">
                    {selectedSkill.costPoints === 1 ? 'point' : 'points'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSkillId(null)}
                  aria-label="Close skill details"
                  className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="space-y-4 overflow-y-auto px-6 py-5">
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
                <div className="w-36 shrink-0">
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                    Categorie
                  </span>
                  <span className="block font-mono text-[10px] italic text-[#8C847B]">
                    Category
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-medium text-[#1C1917]">
                    {selectedSkill.skillCategoryNl}
                  </p>
                  {selectedSkill.skillCategoryEn &&
                    selectedSkill.skillCategoryEn !==
                      selectedSkill.skillCategoryNl && (
                      <p className="text-xs italic text-[#6B6560]">
                        {selectedSkill.skillCategoryEn}
                      </p>
                    )}
                </div>
              </div>

              <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
                <div className="w-36 shrink-0">
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                    Vereisten
                  </span>
                  <span className="block font-mono text-[10px] italic text-[#8C847B]">
                    Requirements
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-medium text-[#1C1917]">
                    {selectedSkill.requirementsNl}
                  </p>
                  {selectedSkill.requirementsEn && (
                    <p className="text-xs italic text-[#6B6560]">
                      {selectedSkill.requirementsEn}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
                <div className="w-36 shrink-0">
                  <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                    Omschrijving
                  </span>
                  <span className="block font-mono text-[10px] italic text-[#8C847B]">
                    Description
                  </span>
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="text-sm leading-relaxed text-[#444444]">
                    {selectedSkill.descriptionNl}
                  </p>
                  {selectedSkill.descriptionEn && (
                    <p className="text-xs italic leading-relaxed text-[#6B6560]">
                      {selectedSkill.descriptionEn}
                    </p>
                  )}
                </div>
              </div>

              {selectedLinkedAbilities.length > 0 && (
                <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
                  <div className="w-36 shrink-0">
                    <span className="block font-mono text-[10px] font-semibold uppercase leading-tight tracking-[0.12em] text-[#6B6560]">
                      Spreuken / Technieken
                    </span>
                    <span className="block font-mono text-[10px] italic text-[#8C847B]">
                      Spells / Techniques
                    </span>
                  </div>
                  <ul className="min-w-0 flex-1 divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
                    {selectedLinkedAbilities.map((ability) => {
                      const typeLabel = getAbilityTypeLabel(ability);
                      return (
                        <li
                          key={ability.id}
                          className="flex flex-col justify-between gap-1 px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-4"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#1C1917]">
                              {ability.nameNl}{' '}
                              <span className="font-mono text-xs font-normal text-[#800020] tabular-nums">
                                ({ability.levelOrManaCost})
                              </span>
                            </p>
                            {ability.nameEn && (
                              <p className="text-xs italic text-[#6B6560]">
                                {formatAbilityEnLabel(ability.nameEn)}
                              </p>
                            )}
                          </div>
                          <div className="shrink-0 sm:text-right">
                            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#6B6560]">
                              {typeLabel.nl}
                            </p>
                            <p className="font-mono text-[9px] italic text-[#8C847B]">
                              {typeLabel.en}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {isCommittee && (
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedSkill)}
                    className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                )}
                {isCommittee && (
                  <button
                    type="button"
                    onClick={() => openDeleteModal(selectedSkill)}
                    className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                )}
                {selectedActiveProposal && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSkillId(null);
                      onOpenProposal(selectedActiveProposal.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
                  >
                    <span>
                      Proposal (
                      {selectedActiveProposal.status === 'Draft'
                        ? 'Draft'
                        : 'In Review'}
                      )
                    </span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedSkillId(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New / Edit / Delete Skill Proposal Modal */}
      {proposalModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setProposalModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="skill-proposal-modal-title"
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
                  {proposalModal.mode === 'new'
                    ? `New Draft Proposal · ${title}`
                    : proposalModal.mode === 'edit'
                    ? `Edit Proposal · ${title}`
                    : `Removal Proposal · ${title}`}
                </p>
                <h3
                  id="skill-proposal-modal-title"
                  className="font-serif text-2xl font-semibold text-[#1C1917]"
                >
                  {proposalModal.mode === 'new'
                    ? `Propose New ${isBasic ? 'Basic' : 'Extra'} Skill`
                    : proposalModal.mode === 'edit'
                    ? `Edit ${proposalModal.target?.nameNl ?? ''}`
                    : `Remove ${proposalModal.target?.nameNl ?? ''}`}
                </h3>
                {proposalModal.target ? (
                  <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#6B6560]">
                    ({proposalModal.target.nameEn})
                  </p>
                ) : (
                  <p className="text-xs text-[#6B6560]">
                    Submitted as a <span className="font-mono">Draft</span>{' '}
                    proposal in{' '}
                    <span className="font-medium text-[#1C1917]">{title}</span>.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setProposalModal(null)}
                aria-label="Close proposal modal"
                className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Form Body */}
            <form
              id="skill-proposal-form"
              onSubmit={handleProposalSubmit}
              className="space-y-5 overflow-y-auto px-6 py-5"
            >
              {/* Proposal Code */}
              <div className="space-y-1">
                <label
                  htmlFor="skill-prop-code"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                >
                  Proposal Code
                </label>
                <input
                  id="skill-prop-code"
                  type="text"
                  value={propCode}
                  onChange={(e) => {
                    setPropCodeTouched(true);
                    setPropCode(e.target.value);
                  }}
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-xs uppercase text-[#1C1917] focus:border-[#800020] focus:outline-none"
                />
              </div>

              {proposalModal.mode !== 'delete' ? (
                <>
                  {/* Name NL / EN / Cost */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    <div className="space-y-1 sm:col-span-5">
                      <label
                        htmlFor="skill-prop-name-nl"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Name (NL)
                      </label>
                      <input
                        id="skill-prop-name-nl"
                        type="text"
                        required
                        value={formNameNl}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormNameNl(val);
                          if (proposalModal.mode === 'new' && !propCodeTouched) {
                            setPropCode(buildNewSkillCode(val));
                          }
                        }}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-5">
                      <label
                        htmlFor="skill-prop-name-en"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Name (EN)
                      </label>
                      <input
                        id="skill-prop-name-en"
                        type="text"
                        value={formNameEn}
                        onChange={(e) => setFormNameEn(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label
                        htmlFor="skill-prop-cost"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Cost (pt)
                      </label>
                      <input
                        id="skill-prop-cost"
                        type="number"
                        min={0}
                        max={20}
                        required
                        value={formCostPoints}
                        onChange={(e) =>
                          setFormCostPoints(
                            Math.max(0, Math.min(20, Number(e.target.value) || 0))
                          )
                        }
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-sm text-[#1C1917] tabular-nums focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Skill Category (Required for both Basic and Extra Skills) */}
                  <div className="space-y-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                    <div className="space-y-1">
                      <label
                        htmlFor="skill-prop-category"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Categorie{' '}
                        <span className="font-normal italic normal-case text-[#8C847B]">
                          / Category
                        </span>{' '}
                        <span className="text-[#800020]">*</span>
                      </label>
                      <select
                        id="skill-prop-category"
                        required
                        value={formCategoryChoice}
                        onChange={(e) =>
                          handleCategoryChoiceChange(e.target.value)
                        }
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      >
                        {SKILL_DOMAIN_CATEGORIES.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.nl} ({cat.en})
                          </option>
                        ))}
                        <option value="__custom__">Custom category…</option>
                      </select>
                    </div>

                    {formCategoryChoice === '__custom__' && (
                      <div className="grid grid-cols-1 gap-3 border-t border-[#EBE6DF] pt-2.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label
                            htmlFor="skill-prop-category-nl"
                            className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                          >
                            Category Name (NL) *
                          </label>
                          <input
                            id="skill-prop-category-nl"
                            type="text"
                            required
                            value={formCategoryNl}
                            onChange={(e) => setFormCategoryNl(e.target.value)}
                            placeholder="bijv. Kennisvaardigheden"
                            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label
                            htmlFor="skill-prop-category-en"
                            className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                          >
                            Category Name (EN)
                          </label>
                          <input
                            id="skill-prop-category-en"
                            type="text"
                            value={formCategoryEn}
                            onChange={(e) => setFormCategoryEn(e.target.value)}
                            placeholder="e.g. Knowledge Skills"
                            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs italic text-[#444444] focus:border-[#800020] focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Requirements — Disabled for Basic Skills, Required Multi-Select for Extra Skills */}
                  {isBasic ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label
                            htmlFor="skill-prop-req-nl"
                            className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8C847B]"
                          >
                            Vereisten (NL)
                          </label>
                          <input
                            id="skill-prop-req-nl"
                            type="text"
                            disabled
                            value="Geen vereisten"
                            className="w-full cursor-not-allowed rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-sm text-[#8C847B]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label
                            htmlFor="skill-prop-req-en"
                            className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8C847B]"
                          >
                            Requirements (EN)
                          </label>
                          <input
                            id="skill-prop-req-en"
                            type="text"
                            disabled
                            value="No requirements"
                            className="w-full cursor-not-allowed rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-sm italic text-[#8C847B]"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] italic text-[#8C847B]">
                        Basic skills never have prerequisite requirements.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                      <div className="space-y-1.5">
                        <label
                          htmlFor="skill-prop-prereq-select"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Prerequisite Skills{' '}
                          <span className="font-normal italic normal-case text-[#8C847B]">
                            / Vereiste vaardigheden
                          </span>{' '}
                          <span className="text-[#800020]">*</span>
                        </label>

                        {formPrereqIds.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {formPrereqIds.map((prereqId) => {
                              const skill = MOCK_SKILLS.find(
                                (s) => s.id === prereqId
                              );
                              if (!skill) return null;
                              return (
                                <span
                                  key={prereqId}
                                  className="inline-flex items-center gap-1 rounded-sm border border-[#800020]/30 bg-white px-2 py-0.5 text-xs font-medium text-[#800020]"
                                >
                                  <span>{skill.nameNl}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemovePrereq(prereqId)}
                                    aria-label={`Remove ${skill.nameNl}`}
                                    className="text-[#800020]/70 hover:text-[#800020]"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {(() => {
                          const availablePrereqs = MOCK_SKILLS.filter(
                            (s) =>
                              s.id !== proposalModal.target?.id &&
                              !formPrereqIds.includes(s.id)
                          );
                          const basicOptions = availablePrereqs.filter(
                            (s) => s.category === 'basic'
                          );
                          const extraOptions = availablePrereqs.filter(
                            (s) => s.category === 'extra'
                          );

                          return (
                            <select
                              id="skill-prop-prereq-select"
                              value={formPrereqPicker}
                              required={formPrereqIds.length === 0}
                              onChange={(e) => handleAddPrereq(e.target.value)}
                              className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-2 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                            >
                              <option value="">
                                {availablePrereqs.length > 0
                                  ? 'Add prerequisite skill…'
                                  : 'All available skills selected'}
                              </option>
                              {basicOptions.length > 0 && (
                                <optgroup label="Basic Skills">
                                  {basicOptions.map((skill) => (
                                    <option key={skill.id} value={skill.id}>
                                      {skill.nameNl} (
                                      {formatAbilityEnLabel(skill.nameEn)})
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {extraOptions.length > 0 && (
                                <optgroup label="Extra Skills">
                                  {extraOptions.map((skill) => (
                                    <option key={skill.id} value={skill.id}>
                                      {skill.nameNl} (
                                      {formatAbilityEnLabel(skill.nameEn)})
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                          );
                        })()}

                        {formPrereqError && (
                          <p className="text-[11px] font-medium text-[#DC2626]">
                            {formPrereqError}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3 border-t border-[#EBE6DF] pt-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label
                            htmlFor="skill-prop-req-nl"
                            className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                          >
                            Display Text (NL)
                          </label>
                          <input
                            id="skill-prop-req-nl"
                            type="text"
                            value={formReqNl}
                            onChange={(e) => setFormReqNl(e.target.value)}
                            placeholder="bijv. Wapengebruik I of Leiderschap I"
                            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label
                            htmlFor="skill-prop-req-en"
                            className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                          >
                            Display Text (EN)
                          </label>
                          <input
                            id="skill-prop-req-en"
                            type="text"
                            value={formReqEn}
                            onChange={(e) => setFormReqEn(e.target.value)}
                            placeholder="e.g. Weapon Use I or Leadership I"
                            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs italic text-[#444444] focus:border-[#800020] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Descriptions */}
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <label
                        htmlFor="skill-prop-desc-nl"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Omschrijving (NL)
                      </label>
                      <textarea
                        id="skill-prop-desc-nl"
                        rows={4}
                        required
                        value={formDescNl}
                        onChange={(e) => setFormDescNl(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="skill-prop-desc-en"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Description (EN)
                      </label>
                      <textarea
                        id="skill-prop-desc-en"
                        rows={4}
                        value={formDescEn}
                        onChange={(e) => setFormDescEn(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-xs italic leading-relaxed text-[#444444] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                  </div>
                </>
              ) : (
                /* Delete Proposal Body */
                <div className="space-y-4">
                  {proposalModal.target && (
                    <div className="rounded-sm border border-[#DC2626]/25 bg-[#FAF9F7] px-4 py-3 text-xs leading-relaxed text-[#444444]">
                      <p className="font-semibold text-[#1C1917]">
                        {proposalModal.target.nameNl} (
                        {proposalModal.target.costPoints} pt) —{' '}
                        <span className="font-normal text-[#6B6560]">
                          {proposalModal.target.skillCategoryNl} ·{' '}
                          {proposalModal.target.requirementsNl}
                        </span>
                      </p>
                      <p className="mt-1 text-[11px] italic text-[#6B6560]">
                        Submitting creates a removal proposal for Committee
                        review; the skill remains listed until approved.
                      </p>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label
                      htmlFor="skill-delete-nl"
                      className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                    >
                      Motivation &amp; Snapshot (NL)
                    </label>
                    <textarea
                      id="skill-delete-nl"
                      rows={5}
                      required
                      value={deleteReasonNl}
                      onChange={(e) => setDeleteReasonNl(e.target.value)}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-xs leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="skill-delete-en"
                      className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                    >
                      Motivation &amp; Snapshot (EN)
                    </label>
                    <textarea
                      id="skill-delete-en"
                      rows={5}
                      value={deleteReasonEn}
                      onChange={(e) => setDeleteReasonEn(e.target.value)}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-xs italic leading-relaxed text-[#444444] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </form>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
              <button
                type="button"
                onClick={() => setProposalModal(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="skill-proposal-form"
                className={`rounded-sm px-4 py-1.5 text-xs font-semibold text-white transition-colors ${
                  proposalModal.mode === 'delete'
                    ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                    : 'bg-[#800020] hover:bg-[#66001A]'
                }`}
              >
                {proposalModal.mode === 'delete'
                  ? 'Submit Removal Proposal'
                  : proposalModal.mode === 'new'
                  ? 'Submit as Draft Proposal'
                  : 'Submit Edit Proposal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

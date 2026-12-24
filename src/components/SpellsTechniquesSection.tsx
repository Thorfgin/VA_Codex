import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Pencil, Plus, RotateCcw, Search, Sparkles, Swords, Trash2, X } from 'lucide-react';
import {
  SPELL_DEFINITIONS,
  SpellTypeEntry,
} from '../data/spellTypes';
import { RuleCategory, RulesetItem, User } from '../types';
import { MOCK_SKILLS, SkillEntry } from '../data/skills';

export type AbilityKind = 'spells' | 'techniques';
export type AbilityTier = 'basic' | 'extra';
export type SpellLevelTier = 'A' | 'B' | 'C' | 'D';
export const SPELL_LEVEL_TIERS: SpellLevelTier[] = ['A', 'B', 'C', 'D'];

export interface SpellTechniqueEntry {
  id: string;
  kind: AbilityKind;
  tier: AbilityTier;
  skillId: string;
  nameNl: string;
  nameEn: string;
  levelOrManaCost: SpellLevelTier;
  incantationPart1: string;
  incantationPart2: string;
  descriptionNl: string;
  descriptionEn: string;
  spellTypes: string[];
  rangeDefId?: string;
  rangeNl: string;
  rangeEn: string;
  durationDefId?: string;
  durationNl: string;
  durationEn: string;
}

export function buildSpellTechniqueCode(
  name: string,
  kind: AbilityKind,
  isDeletion = false
): string {
  const prefix = kind === 'spells' ? 'VA-SPL' : 'VA-TEC';
  const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 16);
  return `${prefix}-${slug}${isDeletion ? '-DEL' : ''}`;
}

export const MOCK_SPELL_TECHNIQUES: SpellTechniqueEntry[] = [
  {
    id: 'mock-spell-basic-1',
    kind: 'spells',
    tier: 'basic',
    skillId: 'mock-basic-1',
    nameNl: 'Vuurbal',
    nameEn: 'FIREBALL',
    levelOrManaCost: 'B',
    incantationPart1: 'Bij de vonk van het oervuur',
    incantationPart2: 'ontbrand voor mijn ogen',
    descriptionNl:
      'Voorbeeldomschrijving voor een basisspreuk. Hier komt de volledige speltekst te staan, inclusief het effect, de toegepaste calls en eventuele beperkingen.',
    descriptionEn:
      'Sample description for a basic spell. The full English rules text, effects, applicable calls, and any limitations will appear here.',
    spellTypes: ['Direct'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 meters',
    durationDefId: 'def-spell-duration-direct',
    durationNl: 'Direct',
    durationEn: 'Instant',
  },
  {
    id: 'mock-spell-extra-1',
    kind: 'spells',
    tier: 'extra',
    skillId: 'mock-extra-1',
    nameNl: 'Stem van Gehoorzaamheid',
    nameEn: 'VOICE OF OBEDIENCE',
    levelOrManaCost: 'D',
    incantationPart1: 'Hoor mijn wil en buig uw geest',
    incantationPart2: 'volg dit bevel zonder verzet',
    descriptionNl:
      'Voorbeeldomschrijving voor een extra spreuk. Extra spreuken bevatten doorgaans zwaardere of gespecialiseerde effecten voor ervaren magiërs.',
    descriptionEn:
      'Sample description for an extra spell. Extra spells typically provide stronger or specialized effects for experienced spellcasters.',
    spellTypes: ['Enchantment', 'Geestbeïnvloedend'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 metres',
    durationDefId: 'def-spell-duration-fixed-or-use',
    durationNl: '10 minuten',
    durationEn: '10 minutes',
  },
  {
    id: 'mock-tech-basic-1',
    kind: 'techniques',
    tier: 'basic',
    skillId: 'mock-basic-1',
    nameNl: 'Ontwapenende Slag',
    nameEn: 'DISARMING STRIKE',
    levelOrManaCost: 'A',
    incantationPart1: 'Met vaste greep',
    incantationPart2: 'breek ik uw verweer',
    descriptionNl:
      'Voorbeeldomschrijving voor een basistechniek. Hier komt de volledige werking van de techniek te staan, inclusief vereiste handelingen en eventuele calls.',
    descriptionEn:
      'Sample description for a basic technique. The full mechanics of the technique, required actions, and applicable calls will appear here.',
    spellTypes: ['Direct'],
    rangeDefId: 'def-spell-range-aanraking',
    rangeNl: 'Aanraking / wapen',
    rangeEn: 'Touch / weapon',
    durationDefId: 'def-spell-duration-direct',
    durationNl: 'Direct',
    durationEn: 'Instant',
  },
  {
    id: 'mock-tech-extra-1',
    kind: 'techniques',
    tier: 'extra',
    skillId: 'mock-extra-1',
    nameNl: 'Dreigende Aanwezigheid',
    nameEn: 'MENACING PRESENCE',
    levelOrManaCost: 'C',
    incantationPart1: 'Vrees de schaduw van mijn staal',
    incantationPart2: 'wijk terug voor mijn blik',
    descriptionNl:
      'Voorbeeldomschrijving voor een extra techniek. Extra technieken bieden geavanceerde tactische of fysieke voordelen op het veld.',
    descriptionEn:
      'Sample description for an extra technique. Extra techniques offer advanced tactical or physical advantages on the field.',
    spellTypes: ['Concentratie', 'Geestbeïnvloedend'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 metres',
    durationDefId: 'def-spell-duration-fixed-or-use',
    durationNl: '5 minuten',
    durationEn: '5 minutes',
  },
];

function findSkillById(skillId: string): SkillEntry | null {
  return MOCK_SKILLS.find((skill) => skill.id === skillId) ?? null;
}

function formatSkillEnLabel(skill: Pick<SkillEntry, 'nameEn'>): string {
  return skill.nameEn
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\bIi\b/g, 'II')
    .replace(/\bIii\b/g, 'III');
}

function getSpellTypeOptions(): SpellTypeEntry[] {
  return SPELL_DEFINITIONS.filter((d) => d.ruleCategory === 'Spell Type');
}

function getSpellRangeOptions(): SpellTypeEntry[] {
  return SPELL_DEFINITIONS.filter((d) => d.ruleCategory === 'Spell Range');
}

function getSpellDurationOptions(): SpellTypeEntry[] {
  return SPELL_DEFINITIONS.filter((d) => d.ruleCategory === 'Spell Duration');
}

function findSpellType(name: string): SpellTypeEntry | null {
  const lower = name.trim().toLowerCase();
  return (
    getSpellTypeOptions().find(
      (st) =>
        st.name.toLowerCase() === lower ||
        (st.nameEn && st.nameEn.toLowerCase() === lower)
    ) ?? null
  );
}

function findRangeDefinition(entry: SpellTechniqueEntry): SpellTypeEntry | null {
  const options = getSpellRangeOptions();
  if (entry.rangeDefId) {
    const byId = options.find((d) => d.id === entry.rangeDefId);
    if (byId) return byId;
  }
  const lowerNl = entry.rangeNl.trim().toLowerCase();
  const lowerEn = entry.rangeEn.trim().toLowerCase();
  return (
    options.find(
      (d) =>
        d.name.toLowerCase() === lowerNl ||
        (d.nameEn && d.nameEn.toLowerCase() === lowerEn)
    ) ??
    options.find(
      (d) =>
        lowerNl.includes(d.name.toLowerCase()) ||
        (d.nameEn && lowerEn.includes(d.nameEn.toLowerCase()))
    ) ??
    null
  );
}

function findDurationDefinition(
  entry: SpellTechniqueEntry
): SpellTypeEntry | null {
  const options = getSpellDurationOptions();
  if (entry.durationDefId) {
    const byId = options.find((d) => d.id === entry.durationDefId);
    if (byId) return byId;
  }
  const lowerNl = entry.durationNl.trim().toLowerCase();
  const lowerEn = entry.durationEn.trim().toLowerCase();
  const exact = options.find(
    (d) =>
      d.name.toLowerCase() === lowerNl ||
      (d.nameEn && d.nameEn.toLowerCase() === lowerEn)
  );
  if (exact) return exact;
  if (lowerNl.includes('direct') || lowerEn.includes('instant')) {
    return options.find((d) => d.id === 'def-spell-duration-direct') ?? null;
  }
  if (lowerNl.includes('concentrat') || lowerEn.includes('concentrat')) {
    return (
      options.find((d) => d.id === 'def-spell-duration-concentratie') ?? null
    );
  }
  if (
    /(second|minuut|minuten|minute|uur|uren|hour|zonsop|zonsonder|sunrise|sunset|slag|strike|vaste duur|tot gebruik)/.test(
      `${lowerNl} ${lowerEn}`
    )
  ) {
    return (
      options.find((d) => d.id === 'def-spell-duration-fixed-or-use') ?? null
    );
  }
  return null;
}

export function formatSpellTechniqueBaseline(
  entry: SpellTechniqueEntry
): { nl: string; en: string } {
  const skill = findSkillById(entry.skillId);
  const rangeDef = findRangeDefinition(entry);
  const durationDef = findDurationDefinition(entry);

  const nl = [
    `Naam: ${entry.nameNl} (${entry.levelOrManaCost})`,
    `Level / Mana: ${entry.levelOrManaCost}`,
    `Vaardigheid: ${skill ? skill.nameNl : entry.skillId}`,
    `Incantatie: ${entry.incantationPart1}, ${entry.incantationPart2}`,
    `Omschrijving: ${entry.descriptionNl}`,
    `Type: ${entry.spellTypes.join(', ')}`,
    `Afstand: ${entry.rangeNl}${rangeDef ? ` [${rangeDef.name}]` : ''}`,
    `Duur: ${entry.durationNl}${durationDef ? ` [${durationDef.name}]` : ''}`,
  ].join('\n');

  const en = [
    `Name: ${entry.nameEn} (${entry.levelOrManaCost})`,
    `Level / Mana: ${entry.levelOrManaCost}`,
    `Skill: ${skill ? formatSkillEnLabel(skill) : entry.skillId}`,
    `Incantation: ${entry.incantationPart1}, ${entry.incantationPart2}`,
    `Description: ${entry.descriptionEn}`,
    `Type: ${entry.spellTypes.join(', ')}`,
    `Range: ${entry.rangeEn}${rangeDef ? ` [${rangeDef.nameEn ?? rangeDef.name}]` : ''}`,
    `Duration: ${entry.durationEn}${durationDef ? ` [${durationDef.nameEn ?? durationDef.name}]` : ''}`,
  ].join('\n');

  return { nl, en };
}

interface DefinitionModalState {
  entry: SpellTypeEntry;
  sourceLabel: string;
}

interface ProposalModalState {
  mode: 'new' | 'edit' | 'delete';
  target?: SpellTechniqueEntry;
}

interface SpellsTechniquesSectionProps {
  kind: AbilityKind;
  tier: AbilityTier;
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

export const SpellsTechniquesSection: React.FC<SpellsTechniquesSectionProps> = ({
  kind,
  tier,
  currentUser,
  canPropose,
  inspectableItems,
  onCreateItem,
  onOpenProposal,
}) => {
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selectedDefinition, setSelectedDefinition] =
    useState<DefinitionModalState | null>(null);
  const [proposalModal, setProposalModal] =
    useState<ProposalModalState | null>(null);

  // List filter fields
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'All' | string>('All');
  const [skillFilter, setSkillFilter] = useState<'All' | string>('All');
  const [typeFilter, setTypeFilter] = useState<'All' | string>('All');
  const [rangeFilter, setRangeFilter] = useState<'All' | string>('All');
  const [durationFilter, setDurationFilter] = useState<'All' | string>('All');

  useEffect(() => {
    setSearchQuery('');
    setLevelFilter('All');
    setSkillFilter('All');
    setTypeFilter('All');
    setRangeFilter('All');
    setDurationFilter('All');
  }, [kind, tier]);

  // Proposal form fields
  const [propCode, setPropCode] = useState('');
  const [propCodeTouched, setPropCodeTouched] = useState(false);
  const [formNameNl, setFormNameNl] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formLevel, setFormLevel] = useState<SpellLevelTier>('A');
  const [formSkillId, setFormSkillId] = useState('');
  const [formIncant1, setFormIncant1] = useState('');
  const [formIncant2, setFormIncant2] = useState('');
  const [formDescNl, setFormDescNl] = useState('');
  const [formDescEn, setFormDescEn] = useState('');
  const [formSpellTypes, setFormSpellTypes] = useState<string[]>([]);
  const [formTypePicker, setFormTypePicker] = useState('');
  const [formRangeDefId, setFormRangeDefId] = useState('');
  const [formRangeNl, setFormRangeNl] = useState('');
  const [formRangeEn, setFormRangeEn] = useState('');
  const [formDurationDefId, setFormDurationDefId] = useState('');
  const [formDurationNl, setFormDurationNl] = useState('');
  const [formDurationEn, setFormDurationEn] = useState('');
  const [deleteReasonNl, setDeleteReasonNl] = useState('');
  const [deleteReasonEn, setDeleteReasonEn] = useState('');

  const spellTypeOptions = useMemo(() => getSpellTypeOptions(), []);
  const rangeOptions = useMemo(() => getSpellRangeOptions(), []);
  const durationOptions = useMemo(() => getSpellDurationOptions(), []);
  const basicSkills = useMemo(
    () => MOCK_SKILLS.filter((s) => s.category === 'basic'),
    []
  );
  const extraSkills = useMemo(
    () => MOCK_SKILLS.filter((s) => s.category === 'extra'),
    []
  );

  useEffect(() => {
    if (!selectedDefinition && !proposalModal && !selectedEntryId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selectedDefinition) {
          setSelectedDefinition(null);
        } else if (proposalModal) {
          setProposalModal(null);
        } else {
          setSelectedEntryId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDefinition, proposalModal, selectedEntryId]);

  const isSpell = kind === 'spells';
  const isBasic = tier === 'basic';
  const isCommittee = currentUser.roles.includes('Committee');
  const Icon = isSpell ? Sparkles : Swords;

  const title = isSpell
    ? isBasic
      ? 'Basic Spells'
      : 'Extra Spells'
    : isBasic
      ? 'Basic Techniques'
      : 'Extra Techniques';

  const subtitle = isSpell
    ? isBasic
      ? 'Foundation spells available to spellcasters.'
      : 'Specialized and advanced spells requiring additional progression.'
    : isBasic
      ? 'Foundation techniques for combat, stealth, and tactical play.'
      : 'Specialized and advanced techniques requiring additional progression.';

  const entries = MOCK_SPELL_TECHNIQUES.filter(
    (entry) => entry.kind === kind && entry.tier === tier
  );

  const buildNewCode = (name: string) => {
    const prefix = kind === 'spells' ? 'VA-SPL-NEW' : 'VA-TEC-NEW';
    const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
    return slug ? `${prefix}-${slug}` : `${prefix}-ITEM`;
  };

  const openNewModal = () => {
    const defaultType = spellTypeOptions[0]?.name ?? 'Direct';
    const defaultRange =
      rangeOptions.find((r) => r.id === 'def-spell-range-5-meter') ??
      rangeOptions[0];
    const defaultDuration =
      durationOptions.find((d) => d.id === 'def-spell-duration-direct') ??
      durationOptions[0];

    setPropCode(buildNewCode(''));
    setPropCodeTouched(false);
    setFormNameNl('');
    setFormNameEn('');
    setFormLevel('A');
    setFormSkillId('');
    setFormIncant1('');
    setFormIncant2('');
    setFormDescNl('');
    setFormDescEn('');
    setFormSpellTypes([defaultType]);
    setFormTypePicker('');
    setFormRangeDefId(defaultRange?.id ?? '');
    setFormRangeNl(defaultRange?.name ?? '');
    setFormRangeEn(defaultRange?.nameEn ?? defaultRange?.name ?? '');
    setFormDurationDefId(defaultDuration?.id ?? '');
    setFormDurationNl(defaultDuration?.name ?? 'Direct');
    setFormDurationEn(
      defaultDuration?.id === 'def-spell-duration-direct'
        ? 'Instant'
        : defaultDuration?.nameEn ?? defaultDuration?.name ?? 'Instant'
    );
    setProposalModal({ mode: 'new' });
  };

  const openEditModal = (entry: SpellTechniqueEntry) => {
    const matchedRange = findRangeDefinition(entry);
    const matchedDuration = findDurationDefinition(entry);

    setPropCode(buildSpellTechniqueCode(entry.nameNl, entry.kind, false));
    setPropCodeTouched(true);
    setFormNameNl(entry.nameNl);
    setFormNameEn(entry.nameEn);
    setFormLevel(entry.levelOrManaCost);
    setFormSkillId(entry.skillId || '');
    setFormIncant1(entry.incantationPart1);
    setFormIncant2(entry.incantationPart2);
    setFormDescNl(entry.descriptionNl);
    setFormDescEn(entry.descriptionEn);
    setFormSpellTypes(entry.spellTypes);
    setFormTypePicker('');
    setFormRangeDefId(matchedRange?.id ?? rangeOptions[0]?.id ?? '');
    setFormRangeNl(entry.rangeNl);
    setFormRangeEn(entry.rangeEn);
    setFormDurationDefId(matchedDuration?.id ?? durationOptions[0]?.id ?? '');
    setFormDurationNl(entry.durationNl);
    setFormDurationEn(entry.durationEn);
    setProposalModal({ mode: 'edit', target: entry });
  };

  const openDeleteModal = (entry: SpellTechniqueEntry) => {
    const baseline = formatSpellTechniqueBaseline(entry);
    setPropCode(buildSpellTechniqueCode(entry.nameNl, entry.kind, true));
    setPropCodeTouched(true);
    setDeleteReasonNl(
      `Voorstel om ${isSpell ? 'spreuk' : 'techniek'} "${entry.nameNl}" te verwijderen.\n\nHuidige tekst:\n${baseline.nl}`
    );
    setDeleteReasonEn(
      `Proposal to remove ${isSpell ? 'spell' : 'technique'} "${entry.nameEn}" (${entry.nameNl}).\n\nCurrent text:\n${baseline.en}`
    );
    setProposalModal({ mode: 'delete', target: entry });
  };

  const handleRangeChange = (defId: string) => {
    setFormRangeDefId(defId);
    const chosen = rangeOptions.find((r) => r.id === defId);
    if (chosen) {
      setFormRangeNl(chosen.name);
      setFormRangeEn(chosen.nameEn ?? chosen.name);
    }
  };

  const handleDurationChange = (defId: string) => {
    setFormDurationDefId(defId);
    const chosen = durationOptions.find((d) => d.id === defId);
    if (!chosen) return;
    if (chosen.id === 'def-spell-duration-direct') {
      setFormDurationNl('Direct');
      setFormDurationEn('Instant');
    } else if (chosen.id === 'def-spell-duration-concentratie') {
      setFormDurationNl('Concentratie');
      setFormDurationEn('Concentration');
    } else if (
      formDurationNl.trim().toLowerCase() === 'direct' ||
      formDurationNl.trim().toLowerCase() === 'concentratie' ||
      !formDurationNl.trim()
    ) {
      setFormDurationNl('5 minuten');
      setFormDurationEn('5 minutes');
    }
  };

  const handleAddSpellType = (typeName: string) => {
    if (!typeName) return;
    if (!formSpellTypes.includes(typeName)) {
      setFormSpellTypes((prev) => [...prev, typeName]);
    }
    setFormTypePicker('');
  };

  const handleRemoveSpellType = (typeName: string) => {
    setFormSpellTypes((prev) => prev.filter((t) => t !== typeName));
  };

  const handleProposalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposalModal) return;

    const { mode, target } = proposalModal;
    const labelNl = isSpell ? 'spreuk' : 'techniek';
    const labelEn = isSpell ? 'spell' : 'technique';

    if (mode === 'delete' && target) {
      if (!deleteReasonNl.trim()) return;
      onCreateItem({
        code:
          propCode.trim().toUpperCase() ||
          buildSpellTechniqueCode(target.nameNl, target.kind, true),
        titleNl: `Verwijderingsvoorstel: ${target.nameNl}`,
        titleEn: `Removal proposal: ${target.nameEn}`,
        category: 'Spreuken & Technieken',
        sourceBook: `${title} V07-Draft`,
        version: 'V07-Draft',
        contentNl: deleteReasonNl.trim(),
        contentEn: deleteReasonEn.trim() || deleteReasonNl.trim(),
        tags: [
          target.nameNl,
          target.nameEn,
          title,
          `Removal Proposal`,
          'Spreuken & Technieken',
        ],
      });
      setProposalModal(null);
      return;
    }

    if (!formNameNl.trim() || !formDescNl.trim() || !formSkillId.trim()) return;

    const chosenSkill = findSkillById(formSkillId);
    if (!chosenSkill) return;

    const chosenRange = rangeOptions.find((r) => r.id === formRangeDefId);
    const chosenDuration = durationOptions.find(
      (d) => d.id === formDurationDefId
    );
    const selectedTypes =
      formSpellTypes.length > 0
        ? formSpellTypes
        : target?.spellTypes ?? [spellTypeOptions[0]?.name ?? 'Direct'];

    const finalRangeNl = formRangeNl.trim() || chosenRange?.name || '';
    const finalRangeEn =
      formRangeEn.trim() || chosenRange?.nameEn || finalRangeNl;
    const finalDurationNl = formDurationNl.trim() || chosenDuration?.name || '';
    const finalDurationEn =
      formDurationEn.trim() || chosenDuration?.nameEn || finalDurationNl;

    const contentNl = [
      `Naam: ${formNameNl.trim()} (${formLevel})`,
      `Level / Mana: ${formLevel}`,
      `Vaardigheid: ${chosenSkill.nameNl}`,
      `Incantatie: ${formIncant1.trim()}, ${formIncant2.trim()}`,
      `Omschrijving: ${formDescNl.trim()}`,
      `Type: ${selectedTypes.join(', ')}`,
      `Afstand: ${finalRangeNl}${chosenRange ? ` [${chosenRange.name}]` : ''}`,
      `Duur: ${finalDurationNl}${chosenDuration ? ` [${chosenDuration.name}]` : ''}`,
    ].join('\n');

    const contentEn = [
      `Name: ${formNameEn.trim() || formNameNl.trim()} (${formLevel})`,
      `Level / Mana: ${formLevel}`,
      `Skill: ${formatSkillEnLabel(chosenSkill)}`,
      `Incantation: ${formIncant1.trim()}, ${formIncant2.trim()}`,
      `Description: ${formDescEn.trim() || formDescNl.trim()}`,
      `Type: ${selectedTypes.join(', ')}`,
      `Range: ${finalRangeEn}${chosenRange ? ` [${chosenRange.nameEn ?? chosenRange.name}]` : ''}`,
      `Duration: ${finalDurationEn}${chosenDuration ? ` [${chosenDuration.nameEn ?? chosenDuration.name}]` : ''}`,
    ].join('\n');

    const isNew = mode === 'new';
    const singularLabel = isSpell ? 'Spell' : 'Technique';
    const singularLabelNl = isSpell ? 'Spreuk' : 'Techniek';
    onCreateItem({
      code:
        propCode.trim().toUpperCase() ||
        (isNew
          ? buildNewCode(formNameNl.trim())
          : buildSpellTechniqueCode(target?.nameNl ?? formNameNl.trim(), kind, false)),
      titleNl: isNew
        ? `Nieuwe ${singularLabelNl}: ${formNameNl.trim()}`
        : formNameNl.trim(),
      titleEn: isNew
        ? `New ${singularLabel}: ${formNameEn.trim() || formNameNl.trim()}`
        : formNameEn.trim() || formNameNl.trim(),
      category: 'Spreuken & Technieken',
      sourceBook: `${title} V07-Draft`,
      version: 'V07-Draft',
      contentNl,
      contentEn,
      tags: Array.from(
        new Set([
          ...(target ? [target.nameNl] : []),
          formNameNl.trim(),
          chosenSkill.nameNl,
          title,
          labelNl,
          labelEn,
          ...(isNew ? [`New ${singularLabel}`] : []),
          'Spreuken & Technieken',
        ])
      ),
    });
    setProposalModal(null);
  };

  const availableTypesToAdd = spellTypeOptions.filter(
    (opt) => !formSpellTypes.includes(opt.name)
  );

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="flex flex-col justify-between gap-3 border-b border-[#EBE6DF] pb-5 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#800020]">
            01 · Core Rules · Spells &amp; Techniques
          </p>
          <h2 className="font-serif text-3xl font-semibold text-[#1C1917]">
            {title}
          </h2>
          <p className="text-sm text-[#6B6560]">{subtitle}</p>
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
              <span>Propose new {isSpell ? 'Spell' : 'Technique'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Subtitle & Preview Notice */}
      <p className="text-xs italic text-[#6B6560]">
        Select any row to view the full bilingual entry. Click any Type, Range, or Duration link to open its definition.
      </p>

      {/* Search & Filter Bar */}
      {(() => {
        const searchLower = searchQuery.trim().toLowerCase();
        const levelChoices = SPELL_LEVEL_TIERS;

        const filteredEntries = entries.filter((entry) => {
          if (levelFilter !== 'All' && entry.levelOrManaCost !== levelFilter) {
            return false;
          }
          if (skillFilter !== 'All' && entry.skillId !== skillFilter) {
            return false;
          }
          if (
            typeFilter !== 'All' &&
            !entry.spellTypes.some(
              (t) => t.toLowerCase() === typeFilter.toLowerCase()
            )
          ) {
            return false;
          }
          if (rangeFilter !== 'All') {
            const matchedRange = findRangeDefinition(entry);
            if (!matchedRange || matchedRange.id !== rangeFilter) {
              return false;
            }
          }
          if (durationFilter !== 'All') {
            const matchedDuration = findDurationDefinition(entry);
            if (!matchedDuration || matchedDuration.id !== durationFilter) {
              return false;
            }
          }
          if (!searchLower) return true;
          const skill = findSkillById(entry.skillId);
          return (
            entry.nameNl.toLowerCase().includes(searchLower) ||
            entry.nameEn.toLowerCase().includes(searchLower) ||
            entry.incantationPart1.toLowerCase().includes(searchLower) ||
            entry.incantationPart2.toLowerCase().includes(searchLower) ||
            entry.descriptionNl.toLowerCase().includes(searchLower) ||
            entry.descriptionEn.toLowerCase().includes(searchLower) ||
            (skill &&
              (skill.nameNl.toLowerCase().includes(searchLower) ||
                skill.nameEn.toLowerCase().includes(searchLower))) ||
            entry.spellTypes.some((t) => t.toLowerCase().includes(searchLower)) ||
            entry.rangeNl.toLowerCase().includes(searchLower) ||
            entry.rangeEn.toLowerCase().includes(searchLower) ||
            entry.durationNl.toLowerCase().includes(searchLower) ||
            entry.durationEn.toLowerCase().includes(searchLower)
          );
        });

        const hasActiveFilters =
          searchQuery.trim().length > 0 ||
          levelFilter !== 'All' ||
          skillFilter !== 'All' ||
          typeFilter !== 'All' ||
          rangeFilter !== 'All' ||
          durationFilter !== 'All';

        const resetFilters = () => {
          setSearchQuery('');
          setLevelFilter('All');
          setSkillFilter('All');
          setTypeFilter('All');
          setRangeFilter('All');
          setDurationFilter('All');
        };

        const proposalMap = new Map(
          entries.map((entry) => {
            const editCode = buildSpellTechniqueCode(entry.nameNl, entry.kind, false);
            const delCode = buildSpellTechniqueCode(entry.nameNl, entry.kind, true);
            const match =
              inspectableItems.find((item) => {
                const codeUpper = item.code.toUpperCase();
                return (
                  (codeUpper === editCode || codeUpper === delCode) &&
                  (item.status === 'Under Review' || item.status === 'Draft')
                );
              }) ?? null;
            return [entry.id, match];
          })
        );
        const showActionsCol =
          isCommittee || Array.from(proposalMap.values()).some(Boolean);
        const selectedEntry = selectedEntryId
          ? entries.find((entry) => entry.id === selectedEntryId) ?? null
          : null;

        return (
          <>
            <div className="space-y-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3">
              {/* Row 1: Expanded Search & Skill */}
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
                <div className="relative md:col-span-8">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${isSpell ? 'spells' : 'techniques'}, incantation, or skill...`}
                    aria-label={`Search ${title}`}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-4">
                  <select
                    value={skillFilter}
                    onChange={(e) => setSkillFilter(e.target.value)}
                    aria-label="Filter by skill"
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  >
                    <option value="All">All skills</option>
                    {basicSkills.length > 0 && (
                      <optgroup label="Basic Skills">
                        {basicSkills.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nameNl}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {extraSkills.length > 0 && (
                      <optgroup label="Extra Skills">
                        {extraSkills.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nameNl}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              </div>

              {/* Row 2: Level, Type, Range & Duration */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4">
                <select
                  value={levelFilter}
                  onChange={(e) => setLevelFilter(e.target.value)}
                  aria-label="Filter by level"
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                >
                  <option value="All">All levels</option>
                  {levelChoices.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      Level {lvl}{lvl === 'D' ? ' (Highest)' : ''}
                    </option>
                  ))}
                </select>

                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  aria-label="Filter by spell type"
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                >
                  <option value="All">All types</option>
                  {spellTypeOptions.map((opt) => (
                    <option key={opt.id} value={opt.name}>
                      {opt.name}
                    </option>
                  ))}
                </select>

                <select
                  value={rangeFilter}
                  onChange={(e) => setRangeFilter(e.target.value)}
                  aria-label="Filter by range"
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                >
                  <option value="All">All ranges</option>
                  {rangeOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>

                <select
                  value={durationFilter}
                  onChange={(e) => setDurationFilter(e.target.value)}
                  aria-label="Filter by duration"
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                >
                  <option value="All">All durations</option>
                  {durationOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="flex items-center justify-between text-xs text-[#6B6560]">
                <span>
                  Showing <strong className="text-[#1C1917]">{filteredEntries.length}</strong> of{' '}
                  {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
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

            {entries.length === 0 ? (
              <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-14 text-center">
                <Icon className="mx-auto h-6 w-6 text-[#800020]/70" />
                <p className="mt-2.5 text-sm font-medium text-[#1C1917]">
                  No entries added yet
                </p>
                <p className="mt-1 text-xs text-[#6B6560]">
                  Entries for {title} will appear here once populated.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                <table className="w-full min-w-[780px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                      <th className="py-2 pl-4 pr-3 font-semibold">
                        Name (NL / EN)
                      </th>
                      <th className="px-3 py-2 text-center font-semibold">
                        Lvl
                      </th>
                      <th className="px-3 py-2 font-semibold">
                        Skill (NL / EN)
                      </th>
                      <th className="px-3 py-2 font-semibold">Type</th>
                      <th className="px-3 py-2 font-semibold">Range</th>
                      <th className="px-3 py-2 font-semibold">Duration</th>
                      {showActionsCol && (
                        <th className="px-3 py-2 font-semibold">Actions</th>
                      )}
                      <th
                        className="w-8 py-2 pr-3"
                        aria-label="Open entry details"
                      />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={showActionsCol ? 8 : 7}
                          className="px-6 py-10 text-center text-xs text-[#6B6560]"
                        >
                          No {isSpell ? 'spells' : 'techniques'} match the current filters.
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((entry) => {
                      const matchedSkill = findSkillById(entry.skillId);
                      const matchedRange = findRangeDefinition(entry);
                      const matchedDuration = findDurationDefinition(entry);
                      const activeProposal = proposalMap.get(entry.id) ?? null;

                      return (
                        <tr
                          key={entry.id}
                          onClick={() => setSelectedEntryId(entry.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedEntryId(entry.id);
                            }
                          }}
                          tabIndex={0}
                          role="button"
                          aria-label={`View details for ${entry.nameNl}`}
                          className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                        >
                          <td className="max-w-[200px] py-2.5 pl-4 pr-3">
                            <p className="font-medium text-[#1C1917] group-hover:text-[#800020]">
                              {entry.nameNl}
                            </p>
                            {entry.nameEn && (
                              <p className="font-mono text-[11px] italic text-[#6B6560]">
                                {formatSkillEnLabel({ nameEn: entry.nameEn })}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-center font-mono text-xs font-semibold text-[#800020] tabular-nums">
                            {entry.levelOrManaCost}
                          </td>
                          <td className="px-3 py-2.5 text-xs leading-snug">
                            <p className="font-medium text-[#1C1917]">
                              {matchedSkill ? matchedSkill.nameNl : entry.skillId}
                            </p>
                            {matchedSkill?.nameEn && (
                              <p className="italic text-[#6B6560]">
                                {formatSkillEnLabel(matchedSkill)}
                              </p>
                            )}
                          </td>
                          <td
                            className="px-3 py-2.5 text-xs leading-snug"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-col items-start gap-0.5">
                              {entry.spellTypes.map((typeName) => {
                                const matched = findSpellType(typeName);
                                if (!matched) {
                                  return (
                                    <span
                                      key={typeName}
                                      className="text-[#1C1917]"
                                    >
                                      {typeName}
                                    </span>
                                  );
                                }
                                return (
                                  <button
                                    key={typeName}
                                    type="button"
                                    onClick={() =>
                                      setSelectedDefinition({
                                        entry: matched,
                                        sourceLabel: `Definitions · ${matched.ruleCategory}`,
                                      })
                                    }
                                    className="text-left font-medium text-[#800020] underline decoration-[#800020]/30 underline-offset-2 transition-colors hover:decoration-[#800020]"
                                    title={`View definition for ${matched.name}`}
                                  >
                                    {matched.name}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td
                            className="whitespace-nowrap px-3 py-2.5 text-xs leading-snug"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {matchedRange ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedDefinition({
                                    entry: matchedRange,
                                    sourceLabel: `Definitions · ${matchedRange.ruleCategory}`,
                                  })
                                }
                                className="text-left"
                                title={`View definition for ${matchedRange.name}`}
                              >
                                <span className="block font-medium text-[#800020] underline decoration-[#800020]/30 underline-offset-2 transition-colors hover:decoration-[#800020]">
                                  {entry.rangeNl}
                                </span>
                                <span className="block italic text-[#6B6560]">
                                  {entry.rangeEn}
                                </span>
                              </button>
                            ) : (
                              <div>
                                <span className="block text-[#1C1917]">
                                  {entry.rangeNl}
                                </span>
                                <span className="block italic text-[#6B6560]">
                                  {entry.rangeEn}
                                </span>
                              </div>
                            )}
                          </td>
                          <td
                            className="whitespace-nowrap px-3 py-2.5 text-xs leading-snug"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {matchedDuration ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedDefinition({
                                    entry: matchedDuration,
                                    sourceLabel: `Definitions · ${matchedDuration.ruleCategory}`,
                                  })
                                }
                                className="text-left"
                                title={`View definition for ${matchedDuration.name}`}
                              >
                                <span className="block font-medium text-[#800020] underline decoration-[#800020]/30 underline-offset-2 transition-colors hover:decoration-[#800020]">
                                  {entry.durationNl}
                                </span>
                                <span className="block italic text-[#6B6560]">
                                  {entry.durationEn}
                                </span>
                              </button>
                            ) : (
                              <div>
                                <span className="block text-[#1C1917]">
                                  {entry.durationNl}
                                </span>
                                <span className="block italic text-[#6B6560]">
                                  {entry.durationEn}
                                </span>
                              </div>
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
                                    onClick={() => openEditModal(entry)}
                                    className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                                    title={`Propose edit for ${entry.nameNl}`}
                                  >
                                    <Pencil className="h-3 w-3" />
                                    <span>Edit</span>
                                  </button>
                                )}
                                {isCommittee && (
                                  <button
                                    type="button"
                                    onClick={() => openDeleteModal(entry)}
                                    className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                                    title={`Propose removal of ${entry.nameNl}`}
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

            {/* Spell / Technique Detail Modal */}
            {selectedEntry && (() => {
              const matchedSkill = findSkillById(selectedEntry.skillId);
              const matchedRange = findRangeDefinition(selectedEntry);
              const matchedDuration = findDurationDefinition(selectedEntry);
              const activeProposal = proposalMap.get(selectedEntry.id) ?? null;

              return (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
                  onClick={() => setSelectedEntryId(null)}
                >
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="spell-detail-modal-title"
                    className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
                          Spells &amp; Techniques · {title}
                        </p>
                        <h3
                          id="spell-detail-modal-title"
                          className="font-serif text-2xl font-semibold text-[#1C1917]"
                        >
                          {selectedEntry.nameNl}{' '}
                          <span className="font-mono text-base font-normal text-[#800020]">
                            ({selectedEntry.levelOrManaCost})
                          </span>
                        </h3>
                        <p className="font-mono text-xs uppercase tracking-[0.12em] text-[#6B6560]">
                          ({selectedEntry.nameEn})
                        </p>
                      </div>
                      <div className="flex shrink-0 items-start gap-3">
                        <div className="text-right">
                          <p className="font-serif text-2xl font-semibold leading-none text-[#800020] tabular-nums">
                            {selectedEntry.levelOrManaCost}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#6B6560]">
                            level / mana
                          </p>
                          <p className="font-mono text-[9px] italic text-[#8C847B]">
                            level / mana cost
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedEntryId(null)}
                          aria-label="Close entry details"
                          className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Body */}
                    <div className="space-y-4 overflow-y-auto px-6 py-5">
                      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-4">
                        <div className="w-32 shrink-0">
                          <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                            Vaardigheid
                          </span>
                          <span className="block font-mono text-[10px] italic text-[#8C847B]">
                            Skill
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="text-sm font-medium text-[#1C1917]">
                            {matchedSkill ? matchedSkill.nameNl : selectedEntry.skillId}
                          </p>
                          {matchedSkill?.nameEn && (
                            <p className="text-xs italic text-[#6B6560]">
                              {formatSkillEnLabel(matchedSkill)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
                        <div className="w-32 shrink-0">
                          <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                            Incantatie
                          </span>
                          <span className="block font-mono text-[10px] italic text-[#8C847B]">
                            Incantation
                          </span>
                        </div>
                        <p className="min-w-0 flex-1 font-serif text-lg italic leading-snug text-[#1C1917]">
                          {selectedEntry.incantationPart1},{' '}
                          <span className="text-[#444444]">
                            {selectedEntry.incantationPart2}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-col gap-1.5 border-t border-[#EBE6DF] pt-4 sm:flex-row sm:items-start sm:gap-4">
                        <div className="w-32 shrink-0">
                          <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                            Omschrijving
                          </span>
                          <span className="block font-mono text-[10px] italic text-[#8C847B]">
                            Description
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <p className="text-sm leading-relaxed text-[#444444]">
                            {selectedEntry.descriptionNl}
                          </p>
                          {selectedEntry.descriptionEn && (
                            <p className="text-xs italic leading-relaxed text-[#6B6560]">
                              {selectedEntry.descriptionEn}
                            </p>
                          )}
                        </div>
                      </div>

                      <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-sm border border-[#EBE6DF] bg-[#EBE6DF] sm:grid-cols-3">
                        <div className="bg-[#FAF9F7] px-4 py-3">
                          <dt>
                            <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]">
                              Type
                            </span>
                            <span className="block font-mono text-[9px] italic text-[#8C847B]">
                              Type
                            </span>
                          </dt>
                          <dd className="mt-1.5 flex flex-col items-start gap-1">
                            {selectedEntry.spellTypes.map((typeName) => {
                              const matched = findSpellType(typeName);
                              if (!matched) {
                                return (
                                  <span
                                    key={typeName}
                                    className="text-xs font-medium text-[#1C1917]"
                                  >
                                    {typeName}
                                  </span>
                                );
                              }
                              return (
                                <button
                                  key={typeName}
                                  type="button"
                                  onClick={() =>
                                    setSelectedDefinition({
                                      entry: matched,
                                      sourceLabel: `Definitions · ${matched.ruleCategory}`,
                                    })
                                  }
                                  className="text-left"
                                >
                                  <span className="block text-xs font-medium text-[#800020] underline decoration-[#800020]/30 underline-offset-2 hover:decoration-[#800020]">
                                    {matched.name}
                                  </span>
                                  {matched.nameEn && matched.nameEn !== matched.name && (
                                    <span className="block text-[11px] italic text-[#6B6560]">
                                      {matched.nameEn}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </dd>
                        </div>

                        <div className="bg-[#FAF9F7] px-4 py-3">
                          <dt>
                            <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]">
                              Afstand
                            </span>
                            <span className="block font-mono text-[9px] italic text-[#8C847B]">
                              Range
                            </span>
                          </dt>
                          <dd className="mt-1.5">
                            {matchedRange ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedDefinition({
                                    entry: matchedRange,
                                    sourceLabel: `Definitions · ${matchedRange.ruleCategory}`,
                                  })
                                }
                                className="text-left"
                              >
                                <span className="block text-xs font-medium text-[#800020] underline decoration-[#800020]/30 underline-offset-2 hover:decoration-[#800020]">
                                  {selectedEntry.rangeNl}
                                </span>
                                <span className="block text-[11px] italic text-[#6B6560]">
                                  {selectedEntry.rangeEn}
                                </span>
                              </button>
                            ) : (
                              <div>
                                <span className="block text-xs font-medium text-[#1C1917]">
                                  {selectedEntry.rangeNl}
                                </span>
                                <span className="block text-[11px] italic text-[#6B6560]">
                                  {selectedEntry.rangeEn}
                                </span>
                              </div>
                            )}
                          </dd>
                        </div>

                        <div className="bg-[#FAF9F7] px-4 py-3">
                          <dt>
                            <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]">
                              Duur
                            </span>
                            <span className="block font-mono text-[9px] italic text-[#8C847B]">
                              Duration
                            </span>
                          </dt>
                          <dd className="mt-1.5">
                            {matchedDuration ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedDefinition({
                                    entry: matchedDuration,
                                    sourceLabel: `Definitions · ${matchedDuration.ruleCategory}`,
                                  })
                                }
                                className="text-left"
                              >
                                <span className="block text-xs font-medium text-[#800020] underline decoration-[#800020]/30 underline-offset-2 hover:decoration-[#800020]">
                                  {selectedEntry.durationNl}
                                </span>
                                <span className="block text-[11px] italic text-[#6B6560]">
                                  {selectedEntry.durationEn}
                                </span>
                              </button>
                            ) : (
                              <div>
                                <span className="block text-xs font-medium text-[#1C1917]">
                                  {selectedEntry.durationNl}
                                </span>
                                <span className="block text-[11px] italic text-[#6B6560]">
                                  {selectedEntry.durationEn}
                                </span>
                              </div>
                            )}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => openEditModal(selectedEntry)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => openDeleteModal(selectedEntry)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                        {activeProposal && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEntryId(null);
                              onOpenProposal(activeProposal.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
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
                      <button
                        type="button"
                        onClick={() => setSelectedEntryId(null)}
                        className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </>
        );
      })()}

      {/* Linked Definition / Rule Detail Modal */}
      {selectedDefinition && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setSelectedDefinition(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="spell-definition-modal-title"
            className="flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
                  {selectedDefinition.sourceLabel}
                </p>
                <h3
                  id="spell-definition-modal-title"
                  className="font-serif text-2xl font-semibold text-[#1C1917]"
                >
                  {selectedDefinition.entry.name}
                </h3>
                {selectedDefinition.entry.nameEn &&
                  selectedDefinition.entry.nameEn !==
                    selectedDefinition.entry.name && (
                    <p className="font-mono text-xs italic text-[#6B6560]">
                      {selectedDefinition.entry.nameEn}
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedDefinition(null)}
                aria-label="Close definition details"
                className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-3 overflow-y-auto px-6 py-5">
              <p className="whitespace-pre-line text-sm leading-relaxed text-[#444444]">
                {selectedDefinition.entry.descriptionNl}
              </p>
              {selectedDefinition.entry.descriptionEn && (
                <p className="whitespace-pre-line border-t border-[#EBE6DF] pt-3 text-xs italic leading-relaxed text-[#6B6560]">
                  {selectedDefinition.entry.descriptionEn}
                </p>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
              <button
                type="button"
                onClick={() => setSelectedDefinition(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Delete Proposal Modal */}
      {proposalModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setProposalModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="spell-proposal-modal-title"
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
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
                  id="spell-proposal-modal-title"
                  className="font-serif text-2xl font-semibold text-[#1C1917]"
                >
                  {proposalModal.mode === 'new'
                    ? `Propose New ${isBasic ? 'Basic' : 'Extra'} ${isSpell ? 'Spell' : 'Technique'}`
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
                    Submitted as a <span className="font-mono">Draft</span> proposal in{' '}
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
              id="spell-proposal-form"
              onSubmit={handleProposalSubmit}
              className="space-y-5 overflow-y-auto px-6 py-5"
            >
              {/* Proposal Code */}
              <div className="space-y-1">
                <label
                  htmlFor="spell-prop-code"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                >
                  Proposal Code
                </label>
                <input
                  id="spell-prop-code"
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
                  {/* Name NL / EN / Level */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    <div className="space-y-1 sm:col-span-5">
                      <label
                        htmlFor="spell-prop-name-nl"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Name (NL)
                      </label>
                      <input
                        id="spell-prop-name-nl"
                        type="text"
                        required
                        value={formNameNl}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormNameNl(val);
                          if (proposalModal.mode === 'new' && !propCodeTouched) {
                            setPropCode(buildNewCode(val));
                          }
                        }}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-5">
                      <label
                        htmlFor="spell-prop-name-en"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Name (EN)
                      </label>
                      <input
                        id="spell-prop-name-en"
                        type="text"
                        value={formNameEn}
                        onChange={(e) => setFormNameEn(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label
                        htmlFor="spell-prop-level"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Level / Mana
                      </label>
                      <select
                        id="spell-prop-level"
                        required
                        value={formLevel}
                        onChange={(e) =>
                          setFormLevel(e.target.value as SpellLevelTier)
                        }
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      >
                        {SPELL_LEVEL_TIERS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}{lvl === 'D' ? ' (Highest)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Granting Skill (Required) */}
                  <div className="space-y-1">
                    <label
                      htmlFor="spell-prop-skill"
                      className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                    >
                      Vaardigheid{' '}
                      <span className="font-normal italic normal-case text-[#8C847B]">
                        / Skill
                      </span>{' '}
                      <span className="text-[#800020]">*</span>
                    </label>
                    <select
                      id="spell-prop-skill"
                      required
                      value={formSkillId}
                      onChange={(e) => setFormSkillId(e.target.value)}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      <option value="">Select granting skill…</option>
                      {basicSkills.length > 0 && (
                        <optgroup label="Basic Skills">
                          {basicSkills.map((skill) => (
                            <option key={skill.id} value={skill.id}>
                              {skill.nameNl} ({formatSkillEnLabel(skill)})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {extraSkills.length > 0 && (
                        <optgroup label="Extra Skills">
                          {extraSkills.map((skill) => (
                            <option key={skill.id} value={skill.id}>
                              {skill.nameNl} ({formatSkillEnLabel(skill)})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  {/* Incantation */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="spell-prop-incant-1"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Incantatie (deel 1)
                      </label>
                      <input
                        id="spell-prop-incant-1"
                        type="text"
                        value={formIncant1}
                        onChange={(e) => setFormIncant1(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-serif text-sm italic text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="spell-prop-incant-2"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Incantatie (deel 2)
                      </label>
                      <input
                        id="spell-prop-incant-2"
                        type="text"
                        value={formIncant2}
                        onChange={(e) => setFormIncant2(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-serif text-sm italic text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Descriptions */}
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <label
                        htmlFor="spell-prop-desc-nl"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Omschrijving (NL)
                      </label>
                      <textarea
                        id="spell-prop-desc-nl"
                        rows={3}
                        required
                        value={formDescNl}
                        onChange={(e) => setFormDescNl(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor="spell-prop-desc-en"
                        className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                      >
                        Description (EN)
                      </label>
                      <textarea
                        id="spell-prop-desc-en"
                        rows={3}
                        value={formDescEn}
                        onChange={(e) => setFormDescEn(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-xs italic leading-relaxed text-[#444444] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Three Lower Fields — Definition Comboboxes */}
                  <div className="space-y-4 border-t border-[#EBE6DF] pt-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
                      Linked Definitions
                    </p>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                      {/* 1. Type Combobox */}
                      <div className="space-y-1.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3">
                        <label
                          htmlFor="spell-prop-type-select"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Type <span className="font-normal italic normal-case text-[#8C847B]">/ Spell Type</span>
                        </label>
                        {formSpellTypes.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {formSpellTypes.map((typeName) => {
                              const def = findSpellType(typeName);
                              return (
                                <span
                                  key={typeName}
                                  className="inline-flex items-center gap-1 rounded-sm border border-[#800020]/30 bg-white px-2 py-0.5 text-xs font-medium text-[#800020]"
                                >
                                  <span>{def ? def.name : typeName}</span>
                                  {formSpellTypes.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRemoveSpellType(typeName)
                                      }
                                      aria-label={`Remove ${typeName}`}
                                      className="text-[#800020]/70 hover:text-[#800020]"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        <select
                          id="spell-prop-type-select"
                          value={formTypePicker}
                          onChange={(e) => handleAddSpellType(e.target.value)}
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                        >
                          <option value="">
                            {availableTypesToAdd.length > 0
                              ? 'Add Spell Type definition…'
                              : 'All Spell Types selected'}
                          </option>
                          {availableTypesToAdd.map((opt) => (
                            <option key={opt.id} value={opt.name}>
                              {opt.name}
                              {opt.nameEn && opt.nameEn !== opt.name
                                ? ` (${opt.nameEn})`
                                : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* 2. Range Combobox */}
                      <div className="space-y-1.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3">
                        <label
                          htmlFor="spell-prop-range-select"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Afstand <span className="font-normal italic normal-case text-[#8C847B]">/ Range</span>
                        </label>
                        <select
                          id="spell-prop-range-select"
                          value={formRangeDefId}
                          onChange={(e) => handleRangeChange(e.target.value)}
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                        >
                          {rangeOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.name}
                              {opt.nameEn && opt.nameEn !== opt.name
                                ? ` (${opt.nameEn})`
                                : ''}
                            </option>
                          ))}
                        </select>
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={formRangeNl}
                            onChange={(e) => setFormRangeNl(e.target.value)}
                            placeholder="NL label"
                            aria-label="Range label (NL)"
                            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[11px] text-[#1C1917] focus:border-[#800020] focus:outline-none"
                          />
                          <input
                            type="text"
                            value={formRangeEn}
                            onChange={(e) => setFormRangeEn(e.target.value)}
                            placeholder="EN label"
                            aria-label="Range label (EN)"
                            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[11px] italic text-[#6B6560] focus:border-[#800020] focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* 3. Duration Combobox */}
                      <div className="space-y-1.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3">
                        <label
                          htmlFor="spell-prop-duration-select"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Duur{' '}
                          <span className="font-normal italic normal-case text-[#8C847B]">
                            / Duration
                          </span>
                        </label>
                        <select
                          id="spell-prop-duration-select"
                          value={formDurationDefId}
                          onChange={(e) => handleDurationChange(e.target.value)}
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                        >
                          {durationOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.name}
                              {opt.nameEn && opt.nameEn !== opt.name
                                ? ` (${opt.nameEn})`
                                : ''}
                            </option>
                          ))}
                        </select>
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={formDurationNl}
                            onChange={(e) => setFormDurationNl(e.target.value)}
                            placeholder="bijv. 5 minuten"
                            aria-label="Duration label (NL)"
                            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[11px] text-[#1C1917] focus:border-[#800020] focus:outline-none"
                          />
                          <input
                            type="text"
                            value={formDurationEn}
                            onChange={(e) => setFormDurationEn(e.target.value)}
                            placeholder="e.g. 5 minutes"
                            aria-label="Duration label (EN)"
                            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[11px] italic text-[#6B6560] focus:border-[#800020] focus:outline-none"
                          />
                        </div>
                      </div>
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
                        {proposalModal.target.levelOrManaCost}) —{' '}
                        <span className="font-normal text-[#6B6560]">
                          {findSkillById(proposalModal.target.skillId)?.nameNl ??
                            proposalModal.target.skillId}{' '}
                          · {proposalModal.target.spellTypes.join(', ')} ·{' '}
                          {proposalModal.target.rangeNl} ·{' '}
                          {proposalModal.target.durationNl}
                        </span>
                      </p>
                      <p className="mt-1 text-[11px] italic text-[#6B6560]">
                        Submitting creates a removal proposal for Committee review;
                        the entry remains listed until approved.
                      </p>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label
                      htmlFor="spell-delete-nl"
                      className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                    >
                      Motivation &amp; Snapshot (NL)
                    </label>
                    <textarea
                      id="spell-delete-nl"
                      rows={5}
                      required
                      value={deleteReasonNl}
                      onChange={(e) => setDeleteReasonNl(e.target.value)}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-xs leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="spell-delete-en"
                      className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                    >
                      Motivation &amp; Snapshot (EN)
                    </label>
                    <textarea
                      id="spell-delete-en"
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
                form="spell-proposal-form"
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

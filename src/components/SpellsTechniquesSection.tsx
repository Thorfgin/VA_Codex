import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { RuleCategory, RulesetItem, User } from '../types';
import { MOCK_SKILLS, SkillEntry } from '../data/skills';
import { SPELL_DEFINITIONS, SpellTypeEntry } from '../data/spellTypes';
import {
  DefinitionModalState,
  SkillDetailModal,
  SpellTechniqueDetailModal,
  findDurationDefinition,
  findRangeDefinition,
  findSpellType,
  formatSkillEnLabel,
  getSpellDurationOptions,
  getSpellRangeOptions,
  getSpellTypeOptions,
} from './RuleDetailModals';
import {
  ActiveTableViewBar,
  GroupOption,
  HeaderContextMenuState,
  SortColumnOption,
  SortState,
  SortableHeaderCell,
  TableHeaderContextMenu,
  cycleSortState,
  usePersistedTableView,
} from './TableHeaderControls';

type AbilitySortKey =
  | 'name'
  | 'level'
  | 'mana'
  | 'skill'
  | 'type'
  | 'range'
  | 'duration';
type AbilityGroupBy = 'none' | 'level' | 'skill' | 'type' | 'range' | 'duration';

const ABILITY_SORT_COLUMNS: SortColumnOption<AbilitySortKey>[] = [
  { key: 'name', label: 'Name (NL / EN)' },
  { key: 'level', label: 'Lvl' },
  { key: 'mana', label: 'Mana' },
  { key: 'skill', label: 'Skill (NL / EN)' },
  { key: 'type', label: 'Type' },
  { key: 'range', label: 'Range' },
  { key: 'duration', label: 'Duration' },
];

const ABILITY_GROUP_OPTIONS: GroupOption<AbilityGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'level', label: 'Level' },
  { value: 'skill', label: 'Skill' },
  { value: 'type', label: 'Type' },
  { value: 'range', label: 'Range' },
  { value: 'duration', label: 'Duration' },
];

export type AbilityKind = 'spells' | 'techniques';
export type AbilityTier = 'basic' | 'extra';
export type AbilityLevel = 1 | 2 | 3 | 4;
export const ABILITY_LEVELS: AbilityLevel[] = [1, 2, 3, 4];

export function getAllowedAbilityLevels(_tier: AbilityTier): AbilityLevel[] {
  return ABILITY_LEVELS;
}

export function resolveAbilityManaCost(
  level: AbilityLevel,
  customCost?: number
): number {
  if (
    typeof customCost === 'number' &&
    Number.isFinite(customCost) &&
    customCost >= 0
  ) {
    return Math.round(customCost);
  }
  return level === 4 ? 5 : level;
}

export interface SpellTechniqueEntry {
  id: string;
  kind: AbilityKind;
  tier: AbilityTier;
  skillId: string;
  nameNl: string;
  nameEn: string;
  level: AbilityLevel;
  manaCost: number;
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
    nameNl: 'Lichtflits',
    nameEn: 'LIGHT FLASH',
    level: 1,
    manaCost: 1,
    incantationPart1: 'Bij de eerste straal van het ochtendlicht',
    incantationPart2: 'verblind en verdrijf de duisternis',
    descriptionNl:
      'Voorbeeld van een niveau 1 basisspreuk gekoppeld aan Magiërsspreuken A - Wit. Spreuken van niveau 1 kosten altijd 1 mana.',
    descriptionEn:
      'Sample Level 1 basic spell linked to Mage Spells A - White. Level 1 spells always cost 1 mana.',
    spellTypes: ['Direct'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 meters',
    durationDefId: 'def-spell-duration-direct',
    durationNl: 'Direct',
    durationEn: 'Instant',
  },
  {
    id: 'mock-spell-basic-2',
    kind: 'spells',
    tier: 'basic',
    skillId: 'mock-basic-4',
    nameNl: 'Zonneschild',
    nameEn: 'SUN SHIELD',
    level: 2,
    manaCost: 2,
    incantationPart1: 'Omring mij met zuivere stralen',
    incantationPart2: 'weersta de slagen van het kwaad',
    descriptionNl:
      'Voorbeeld van een niveau 2 basisspreuk gekoppeld aan Magiërsspreuken B - Wit. Spreuken van niveau 2 kosten altijd 2 mana.',
    descriptionEn:
      'Sample Level 2 basic spell linked to Mage Spells B - White. Level 2 spells always cost 2 mana.',
    spellTypes: ['Enchantment'],
    rangeDefId: 'def-spell-range-aanraking',
    rangeNl: 'Aanraking',
    rangeEn: 'Touch',
    durationDefId: 'def-spell-duration-fixed-or-use',
    durationNl: '5 minuten',
    durationEn: '5 minutes',
  },
  {
    id: 'mock-spell-extra-1',
    kind: 'spells',
    tier: 'extra',
    skillId: 'mock-extra-1',
    nameNl: 'Zuiverend Licht',
    nameEn: 'PURIFYING LIGHT',
    level: 3,
    manaCost: 3,
    incantationPart1: 'Bij de kracht van de hoogste vlam',
    incantationPart2: 'breek iedere vloek en smet',
    descriptionNl:
      'Voorbeeld van een niveau 3 extra spreuk gekoppeld aan Magiërsspreuken C - Wit. Spreuken van niveau 3 kosten altijd 3 mana.',
    descriptionEn:
      'Sample Level 3 extra spell linked to Mage Spells C - White. Level 3 spells always cost 3 mana.',
    spellTypes: ['Direct'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 metres',
    durationDefId: 'def-spell-duration-direct',
    durationNl: 'Direct',
    durationEn: 'Instant',
  },
  {
    id: 'mock-spell-extra-2',
    kind: 'spells',
    tier: 'extra',
    skillId: 'mock-extra-2',
    nameNl: 'Hemels Oordeel',
    nameEn: 'HEAVENLY JUDGMENT',
    level: 4,
    manaCost: 5,
    incantationPart1: 'Hoor mijn wil in het zuivere licht',
    incantationPart2: 'onderga het oordeel zonder verzet',
    descriptionNl:
      'Voorbeeld van een niveau 4 extra spreuk uit een D-vaardigheid. Niveau 4 spreuken hebben een variabele manakost (zoals 3, 5 of 10 mana) zoals door de commissie gebalanceerd.',
    descriptionEn:
      'Sample Level 4 extra spell from a Level D skill. Level 4 spells have variable mana costs (such as 3, 5, or 10 mana) balanced by the committee.',
    spellTypes: ['Enchantment', 'Geestbeïnvloedend'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 metres',
    durationDefId: 'def-spell-duration-fixed-or-use',
    durationNl: '10 minuten',
    durationEn: '10 minutes',
  },
  {
    id: 'mock-spell-extra-3',
    kind: 'spells',
    tier: 'extra',
    skillId: 'mock-extra-2',
    nameNl: 'Herrijzenis',
    nameEn: 'RESURRECTION',
    level: 4,
    manaCost: 10,
    incantationPart1: 'Keer terug uit de schaduw der doden',
    incantationPart2: 'adem opnieuw door dit witte licht',
    descriptionNl:
      'Voorbeeld van een zware niveau 4 spreuk (10 mana) uit een D-vaardigheid. De commissie bepaalt per niveau 4 spreuk de passende manakost.',
    descriptionEn:
      'Sample high-cost Level 4 spell (10 mana) from a Level D skill. The committee sets the balanced mana cost for each Level 4 spell.',
    spellTypes: ['Direct'],
    rangeDefId: 'def-spell-range-aanraking',
    rangeNl: 'Aanraking',
    rangeEn: 'Touch',
    durationDefId: 'def-spell-duration-direct',
    durationNl: 'Direct',
    durationEn: 'Instant',
  },
  {
    id: 'mock-tech-basic-1',
    kind: 'techniques',
    tier: 'basic',
    skillId: 'mock-basic-2',
    nameNl: 'Ontwapenende Slag',
    nameEn: 'DISARMING STRIKE',
    level: 1,
    manaCost: 1,
    incantationPart1: 'Met vaste greep',
    incantationPart2: 'breek ik uw verweer',
    descriptionNl:
      'Voorbeeld van een niveau 1 basistechniek gekoppeld aan Berserker A. Technieken van niveau 1 kosten 1 mana.',
    descriptionEn:
      'Sample Level 1 basic technique linked to Berserker A. Level 1 techniques cost 1 mana.',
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
    skillId: 'mock-extra-3',
    nameNl: 'Dreigende Aanwezigheid',
    nameEn: 'MENACING PRESENCE',
    level: 3,
    manaCost: 3,
    incantationPart1: 'Vrees de schaduw van mijn staal',
    incantationPart2: 'wijk terug voor mijn blik',
    descriptionNl:
      'Voorbeeld van een niveau 3 extra techniek gekoppeld aan Berserker C. Technieken van niveau 3 kosten 3 mana.',
    descriptionEn:
      'Sample Level 3 extra technique linked to Berserker C. Level 3 techniques cost 3 mana.',
    spellTypes: ['Concentratie', 'Geestbeïnvloedend'],
    rangeDefId: 'def-spell-range-5-meter',
    rangeNl: '5 meter',
    rangeEn: '5 metres',
    durationDefId: 'def-spell-duration-fixed-or-use',
    durationNl: '5 minuten',
    durationEn: '5 minutes',
  },
];

export function formatSpellTechniqueBaseline(
  entry: SpellTechniqueEntry,
  skills: SkillEntry[] = MOCK_SKILLS,
  spellDefinitions: SpellTypeEntry[] = SPELL_DEFINITIONS
): { nl: string; en: string } {
  const skill = skills.find((s) => s.id === entry.skillId) ?? null;
  const rangeDef = findRangeDefinition(entry, spellDefinitions);
  const durationDef = findDurationDefinition(entry, spellDefinitions);

  const nl = [
    `Naam: ${entry.nameNl} (Lvl ${entry.level} · ${entry.manaCost} mana)`,
    `Level: ${entry.level}`,
    `Mana: ${entry.manaCost} mana`,
    `Vaardigheid: ${skill ? skill.nameNl : entry.skillId}`,
    `Incantatie: ${entry.incantationPart1}, ${entry.incantationPart2}`,
    `Omschrijving: ${entry.descriptionNl}`,
    `Type: ${entry.spellTypes.join(', ')}`,
    `Afstand: ${entry.rangeNl}${rangeDef ? ` [${rangeDef.name}]` : ''}`,
    `Duur: ${entry.durationNl}${durationDef ? ` [${durationDef.name}]` : ''}`,
  ].join('\n');

  const en = [
    `Name: ${entry.nameEn} (Lvl ${entry.level} · ${entry.manaCost} mana)`,
    `Level: ${entry.level}`,
    `Mana: ${entry.manaCost} mana`,
    `Skill: ${skill ? formatSkillEnLabel(skill) : entry.skillId}`,
    `Incantation: ${entry.incantationPart1}, ${entry.incantationPart2}`,
    `Description: ${entry.descriptionEn}`,
    `Type: ${entry.spellTypes.join(', ')}`,
    `Range: ${entry.rangeEn}${rangeDef ? ` [${rangeDef.nameEn ?? rangeDef.name}]` : ''}`,
    `Duration: ${entry.durationEn}${durationDef ? ` [${durationDef.nameEn ?? durationDef.name}]` : ''}`,
  ].join('\n');

  return { nl, en };
}

interface ProposalModalState {
  mode: 'new' | 'edit' | 'delete';
  target?: SpellTechniqueEntry;
}

interface SpellsTechniquesSectionProps {
  kind: AbilityKind;
  tier: AbilityTier;
  currentUser: User | null;
  canPropose: boolean;
  inspectableItems: RulesetItem[];
  skills?: SkillEntry[];
  spellDefinitions?: SpellTypeEntry[];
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
  }) => string | Promise<string>;
  onOpenProposal: (ruleId: string) => void;
}

export const SpellsTechniquesSection: React.FC<SpellsTechniquesSectionProps> = ({
  kind,
  tier,
  currentUser,
  canPropose,
  inspectableItems,
  skills = MOCK_SKILLS,
  spellDefinitions = SPELL_DEFINITIONS,
  onCreateItem,
  onOpenProposal,
}) => {
  const findSkillById = (skillId: string): SkillEntry | null =>
    skills.find((skill) => skill.id === skillId) ?? null;
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [linkedSkillId, setLinkedSkillId] = useState<string | null>(null);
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
  const {
    sortState,
    setSortState,
    groupBy,
    setGroupBy,
    collapsedGroups,
    setCollapsedGroups,
  } = usePersistedTableView<AbilitySortKey, AbilityGroupBy>({
    storageKey: `codex_table_view_${kind}_${tier}`,
    sortColumns: ABILITY_SORT_COLUMNS,
    groupOptions: ABILITY_GROUP_OPTIONS,
    defaultGroupBy: 'none',
  });
  const [headerMenu, setHeaderMenu] =
    useState<HeaderContextMenuState<AbilitySortKey> | null>(null);

  useEffect(() => {
    setSearchQuery('');
    setLevelFilter('All');
    setSkillFilter('All');
    setTypeFilter('All');
    setRangeFilter('All');
    setDurationFilter('All');
    setHeaderMenu(null);
    setLinkedSkillId(null);
  }, [kind, tier]);

  // Proposal form fields
  const [propCode, setPropCode] = useState('');
  const [propCodeTouched, setPropCodeTouched] = useState(false);
  const [formNameNl, setFormNameNl] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formLevel, setFormLevel] = useState<AbilityLevel>(1);
  const [formManaCost, setFormManaCost] = useState<number>(1);
  const [manaCostTouched, setManaCostTouched] = useState(false);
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

  const spellTypeOptions = useMemo(
    () => getSpellTypeOptions(spellDefinitions),
    [spellDefinitions]
  );
  const rangeOptions = useMemo(
    () => getSpellRangeOptions(spellDefinitions),
    [spellDefinitions]
  );
  const durationOptions = useMemo(
    () => getSpellDurationOptions(spellDefinitions),
    [spellDefinitions]
  );
  const basicSkills = useMemo(
    () => skills.filter((s) => s.category === 'basic'),
    [skills]
  );
  const extraSkills = useMemo(
    () => skills.filter((s) => s.category === 'extra'),
    [skills]
  );

  useEffect(() => {
    if (!selectedDefinition && !proposalModal && !linkedSkillId && !selectedEntryId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selectedDefinition) {
          setSelectedDefinition(null);
        } else if (proposalModal) {
          setProposalModal(null);
        } else if (linkedSkillId) {
          setLinkedSkillId(null);
        } else {
          setSelectedEntryId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDefinition, proposalModal, linkedSkillId, selectedEntryId]);

  const isSpell = kind === 'spells';
  const isBasic = tier === 'basic';
  const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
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

  const allowedLevels = getAllowedAbilityLevels(tier);

  const handleFormLevelChange = (rawLevel: number) => {
    const clamped = Math.max(1, Math.min(4, Math.round(rawLevel) || 1)) as AbilityLevel;
    setFormLevel(clamped);
    if (!manaCostTouched) {
      setFormManaCost(clamped === 4 ? 5 : clamped);
    }
  };

  const openNewModal = () => {
    const defaultType = spellTypeOptions[0]?.name ?? 'Direct';
    const defaultRange =
      rangeOptions.find((r) => r.id === 'def-spell-range-5-meter') ??
      rangeOptions[0];
    const defaultDuration =
      durationOptions.find((d) => d.id === 'def-spell-duration-direct') ??
      durationOptions[0];
    const defaultLevel: AbilityLevel = isBasic ? 1 : 3;

    setPropCode(buildNewCode(''));
    setPropCodeTouched(false);
    setFormNameNl('');
    setFormNameEn('');
    setFormLevel(defaultLevel);
    setFormManaCost(resolveAbilityManaCost(defaultLevel));
    setManaCostTouched(false);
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
    const matchedRange = findRangeDefinition(entry, spellDefinitions);
    const matchedDuration = findDurationDefinition(entry, spellDefinitions);

    setPropCode(buildSpellTechniqueCode(entry.nameNl, entry.kind, false));
    setPropCodeTouched(true);
    setFormNameNl(entry.nameNl);
    setFormNameEn(entry.nameEn);
    setFormLevel(entry.level);
    setFormManaCost(resolveAbilityManaCost(entry.level, entry.manaCost));
    setManaCostTouched(true);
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

    const finalManaCost = resolveAbilityManaCost(formLevel, formManaCost);

    const contentNl = [
      `Naam: ${formNameNl.trim()} (Lvl ${formLevel} · ${finalManaCost} mana)`,
      `Level: ${formLevel}`,
      `Mana: ${finalManaCost} mana`,
      `Vaardigheid: ${chosenSkill.nameNl}`,
      `Incantatie: ${formIncant1.trim()}, ${formIncant2.trim()}`,
      `Omschrijving: ${formDescNl.trim()}`,
      `Type: ${selectedTypes.join(', ')}`,
      `Afstand: ${finalRangeNl}${chosenRange ? ` [${chosenRange.name}]` : ''}`,
      `Duur: ${finalDurationNl}${chosenDuration ? ` [${chosenDuration.name}]` : ''}`,
    ].join('\n');

    const contentEn = [
      `Name: ${formNameEn.trim() || formNameNl.trim()} (Lvl ${formLevel} · ${finalManaCost} mana)`,
      `Level: ${formLevel}`,
      `Mana: ${finalManaCost} mana`,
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
        const levelChoices = allowedLevels;

        const filteredEntries = entries.filter((entry) => {
          if (levelFilter !== 'All' && String(entry.level) !== levelFilter) {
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
            const matchedRange = findRangeDefinition(entry, spellDefinitions);
            if (!matchedRange || matchedRange.id !== rangeFilter) {
              return false;
            }
          }
          if (durationFilter !== 'All') {
            const matchedDuration = findDurationDefinition(entry, spellDefinitions);
            if (!matchedDuration || matchedDuration.id !== durationFilter) {
              return false;
            }
          }
          if (!searchLower) return true;
          const skill = findSkillById(entry.skillId);
          return (
            entry.nameNl.toLowerCase().includes(searchLower) ||
            entry.nameEn.toLowerCase().includes(searchLower) ||
            `level ${entry.level}`.includes(searchLower) ||
            `${entry.manaCost} mana`.includes(searchLower) ||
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
        const colSpan = showActionsCol ? 9 : 8;

        const sortedEntries = (() => {
          if (!sortState) return filteredEntries;
          const { key, direction } = sortState;
          const dir = direction === 'asc' ? 1 : -1;
          return [...filteredEntries].sort((a, b) => {
            if (key === 'type' || key === 'range' || key === 'duration') {
              const va =
                key === 'type'
                  ? a.spellTypes.join(', ')
                  : key === 'range'
                  ? a.rangeNl
                  : a.durationNl;
              const vb =
                key === 'type'
                  ? b.spellTypes.join(', ')
                  : key === 'range'
                  ? b.rangeNl
                  : b.durationNl;
              if (!va && !vb) {
                return a.nameNl.localeCompare(b.nameNl, 'nl', { sensitivity: 'base' });
              }
              if (!va) return 1;
              if (!vb) return -1;
              const cmp = va.localeCompare(vb, 'nl', { sensitivity: 'base' });
              return (
                (cmp !== 0
                  ? cmp
                  : a.nameNl.localeCompare(b.nameNl, 'nl', { sensitivity: 'base' })) * dir
              );
            }
            let cmp = 0;
            if (key === 'name') {
              cmp = a.nameNl.localeCompare(b.nameNl, 'nl', { sensitivity: 'base' });
            } else if (key === 'level') {
              cmp = a.level - b.level;
            } else if (key === 'mana') {
              cmp = a.manaCost - b.manaCost;
            } else if (key === 'skill') {
              const sa = findSkillById(a.skillId)?.nameNl ?? a.skillId;
              const sb = findSkillById(b.skillId)?.nameNl ?? b.skillId;
              cmp = sa.localeCompare(sb, 'nl', { sensitivity: 'base' });
            }
            if (cmp === 0) {
              cmp = a.nameNl.localeCompare(b.nameNl, 'nl', { sensitivity: 'base' });
            }
            return cmp * dir;
          });
        })();

        const groupedEntries = (() => {
          if (groupBy === 'none') return null;
          const buckets = new Map<
            string,
            { label: string; order: number; rows: SpellTechniqueEntry[] }
          >();
          const pushRow = (
            key: string,
            label: string,
            order: number,
            entry: SpellTechniqueEntry
          ) => {
            const existing = buckets.get(key);
            if (existing) existing.rows.push(entry);
            else buckets.set(key, { label, order, rows: [entry] });
          };
          for (const entry of sortedEntries) {
            if (groupBy === 'level') {
              pushRow(`lvl-${entry.level}`, `Level ${entry.level}`, entry.level, entry);
            } else if (groupBy === 'skill') {
              const skillLabel = findSkillById(entry.skillId)?.nameNl ?? entry.skillId;
              pushRow(skillLabel, skillLabel, 1, entry);
            } else if (groupBy === 'type') {
              const primaryType = entry.spellTypes[0] || 'Unspecified';
              pushRow(primaryType, primaryType, entry.spellTypes[0] ? 1 : 2, entry);
            } else if (groupBy === 'range') {
              const rangeLabel = entry.rangeNl || 'Unspecified';
              pushRow(rangeLabel, rangeLabel, entry.rangeNl ? 1 : 2, entry);
            } else if (groupBy === 'duration') {
              const durationLabel = entry.durationNl || 'Unspecified';
              pushRow(durationLabel, durationLabel, entry.durationNl ? 1 : 2, entry);
            }
          }
          return Array.from(buckets.entries())
            .sort(([, a], [, b]) => {
              if (a.order !== b.order) return a.order - b.order;
              return a.label.localeCompare(b.label, 'nl', { sensitivity: 'base' });
            })
            .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
        })();

        const activeSortLabel = sortState
          ? ABILITY_SORT_COLUMNS.find((c) => c.key === sortState.key)?.label ?? null
          : null;
        const activeGroupLabel =
          groupBy !== 'none'
            ? ABILITY_GROUP_OPTIONS.find((g) => g.value === groupBy)?.label ?? null
            : null;
        const allGroupsCollapsed =
          Boolean(groupedEntries?.length) &&
          groupedEntries!.every((g) => collapsedGroups.has(g.key));

        const openHeaderMenu = (
          e: React.MouseEvent,
          columnKey: AbilitySortKey,
          columnLabel: string
        ) => {
          e.preventDefault();
          e.stopPropagation();
          setHeaderMenu({ x: e.clientX, y: e.clientY, columnKey, columnLabel });
        };

        const handleSetGroupBy = (next: AbilityGroupBy) => {
          setGroupBy(next);
          setCollapsedGroups(new Set());
        };

        const toggleGroupCollapse = (groupKey: string) => {
          setCollapsedGroups((prev) => {
            const next = new Set(prev);
            if (next.has(groupKey)) next.delete(groupKey);
            else next.add(groupKey);
            return next;
          });
        };

        const selectedEntry = selectedEntryId
          ? entries.find((entry) => entry.id === selectedEntryId) ?? null
          : null;
        const linkedSkill = linkedSkillId ? findSkillById(linkedSkillId) : null;
        const linkedSkillAbilities = linkedSkill
          ? MOCK_SPELL_TECHNIQUES.filter((e) => e.skillId === linkedSkill.id)
          : [];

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
                    <option key={lvl} value={String(lvl)}>
                      Level {lvl} (
                      {lvl === 4 ? 'Variable mana · Skill D' : `${lvl} mana`})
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

            <ActiveTableViewBar
              sortLabel={activeSortLabel}
              sortDirection={sortState?.direction ?? null}
              groupLabel={activeGroupLabel}
              groupCount={groupedEntries?.length ?? 0}
              allCollapsed={allGroupsCollapsed}
              onClearSort={() => setSortState(null)}
              onClearGroup={() => handleSetGroupBy('none')}
              onToggleCollapseAll={() => {
                if (!groupedEntries) return;
                setCollapsedGroups(
                  allGroupsCollapsed
                    ? new Set()
                    : new Set(groupedEntries.map((g) => g.key))
                );
              }}
              onResetAll={() => {
                setSortState(null);
                handleSetGroupBy('none');
              }}
            />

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
                      <SortableHeaderCell
                        columnKey="name"
                        label="Name (NL / EN)"
                        sortState={sortState}
                        onToggleSort={(k) => setSortState((prev) => cycleSortState(prev, k))}
                        onOpenContextMenu={openHeaderMenu}
                        className="py-2 pl-4 pr-3 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="level"
                        label="Lvl"
                        sortState={sortState}
                        onToggleSort={(k) => setSortState((prev) => cycleSortState(prev, k))}
                        onOpenContextMenu={openHeaderMenu}
                        className="px-3 py-2 text-center font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="mana"
                        label="Mana"
                        sortState={sortState}
                        onToggleSort={(k) => setSortState((prev) => cycleSortState(prev, k))}
                        onOpenContextMenu={openHeaderMenu}
                        className="px-3 py-2 text-center font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="skill"
                        label="Skill (NL / EN)"
                        sortState={sortState}
                        onToggleSort={(k) => setSortState((prev) => cycleSortState(prev, k))}
                        onOpenContextMenu={openHeaderMenu}
                        className="px-3 py-2 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="type"
                        label="Type"
                        sortState={sortState}
                        onToggleSort={(k) => setSortState((prev) => cycleSortState(prev, k))}
                        onOpenContextMenu={openHeaderMenu}
                        className="px-3 py-2 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="range"
                        label="Range"
                        sortState={sortState}
                        onToggleSort={(k) => setSortState((prev) => cycleSortState(prev, k))}
                        onOpenContextMenu={openHeaderMenu}
                        className="px-3 py-2 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="duration"
                        label="Duration"
                        sortState={sortState}
                        onToggleSort={(k) => setSortState((prev) => cycleSortState(prev, k))}
                        onOpenContextMenu={openHeaderMenu}
                        className="px-3 py-2 font-semibold"
                      />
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
                    {sortedEntries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={colSpan}
                          className="px-6 py-10 text-center text-xs text-[#6B6560]"
                        >
                          No {isSpell ? 'spells' : 'techniques'} match the current filters.
                        </td>
                      </tr>
                    ) : (() => {
                      const renderEntryRow = (entry: SpellTechniqueEntry) => {
                        const matchedSkill = findSkillById(entry.skillId);
                        const matchedRange = findRangeDefinition(entry, spellDefinitions);
                        const matchedDuration = findDurationDefinition(entry, spellDefinitions);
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
                              {entry.level}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-center font-mono text-xs tabular-nums">
                              <span className="font-semibold text-[#1C1917]">
                                {entry.manaCost}
                              </span>
                              <span className="ml-1 text-[10px] text-[#8C847B]">
                                mana
                              </span>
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
                                  const matched = findSpellType(typeName, spellDefinitions);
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
                      };

                      return groupedEntries
                        ? groupedEntries.map((group) => {
                            const isCollapsed = collapsedGroups.has(group.key);
                            return (
                              <React.Fragment key={group.key}>
                                <tr className="bg-[#FAF9F7]">
                                  <td colSpan={colSpan} className="p-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleGroupCollapse(group.key)}
                                      aria-expanded={!isCollapsed}
                                      className="flex w-full items-center justify-between px-4 py-1.5 text-left transition-colors hover:bg-[#FAF9F7]/60"
                                    >
                                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#1C1917]">
                                        {isCollapsed ? (
                                          <ChevronRight className="h-3.5 w-3.5 text-[#6B6560]" />
                                        ) : (
                                          <ChevronDown className="h-3.5 w-3.5 text-[#6B6560]" />
                                        )}
                                        <span>{group.label}</span>
                                      </span>
                                      <span className="font-mono text-[10px] tabular-nums text-[#6B6560]">
                                        {group.rows.length}{' '}
                                        {group.rows.length === 1
                                          ? isSpell
                                            ? 'spell'
                                            : 'technique'
                                          : isSpell
                                          ? 'spells'
                                          : 'techniques'}
                                      </span>
                                    </button>
                                  </td>
                                </tr>
                                {!isCollapsed && group.rows.map(renderEntryRow)}
                              </React.Fragment>
                            );
                          })
                        : sortedEntries.map(renderEntryRow);
                    })()}
                  </tbody>
                </table>
              </div>
            )}

            <TableHeaderContextMenu
              menu={headerMenu}
              sortState={sortState}
              sortColumns={ABILITY_SORT_COLUMNS}
              groupBy={groupBy}
              groupOptions={ABILITY_GROUP_OPTIONS}
              noneGroupValue="none"
              onSetSort={setSortState}
              onSetGroupBy={handleSetGroupBy}
              onExpandAllGroups={() => setCollapsedGroups(new Set())}
              onCollapseAllGroups={() => {
                if (groupedEntries) {
                  setCollapsedGroups(new Set(groupedEntries.map((g) => g.key)));
                }
              }}
              onResetAll={() => {
                setSortState(null);
                handleSetGroupBy('none');
              }}
              onClose={() => setHeaderMenu(null)}
            />

            {/* Spell / Technique Detail Modal */}
            {selectedEntry && (
              <SpellTechniqueDetailModal
                entry={selectedEntry}
                matchedSkill={findSkillById(selectedEntry.skillId)}
                spellDefinitions={spellDefinitions}
                onClose={() => {
                  setLinkedSkillId(null);
                  setSelectedEntryId(null);
                }}
                onSelectSkill={(skill) => setLinkedSkillId(skill.id)}
                onSelectDefinition={setSelectedDefinition}
                isCommittee={isCommittee}
                onEdit={() => openEditModal(selectedEntry)}
                onDelete={() => openDeleteModal(selectedEntry)}
                activeProposal={proposalMap.get(selectedEntry.id) ?? null}
                onOpenProposal={(ruleId) => {
                  setLinkedSkillId(null);
                  setSelectedEntryId(null);
                  onOpenProposal(ruleId);
                }}
              />
            )}

            {/* Linked Skill Secondary Modal (max depth = 2) */}
            {selectedEntry && linkedSkill && (
              <SkillDetailModal
                skill={linkedSkill}
                linkedAbilities={linkedSkillAbilities}
                isSecondary
                parentAbilityId={selectedEntry.id}
                canSelectAbility={(ability) =>
                  ability.id === selectedEntry.id ||
                  (ability.kind === kind && ability.tier === tier)
                }
                onSelectAbility={(ability) => {
                  setLinkedSkillId(null);
                  if (ability.kind === kind && ability.tier === tier) {
                    setSelectedEntryId(ability.id);
                  }
                }}
                onClose={() => setLinkedSkillId(null)}
              />
            )}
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
                  {/* Name NL / EN / Level / Mana */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                      <div className="space-y-1 sm:col-span-4">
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
                      <div className="space-y-1 sm:col-span-4">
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
                          Level
                        </label>
                        <input
                          id="spell-prop-level"
                          type="number"
                          min={1}
                          max={4}
                          required
                          value={formLevel}
                          onChange={(e) =>
                            handleFormLevelChange(Number(e.target.value))
                          }
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-sm font-semibold text-[#1C1917] tabular-nums focus:border-[#800020] focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label
                          htmlFor="spell-prop-mana"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Mana Cost
                        </label>
                        <input
                          id="spell-prop-mana"
                          type="number"
                          min={0}
                          max={30}
                          required
                          value={formManaCost}
                          onChange={(e) => {
                            setManaCostTouched(true);
                            setFormManaCost(
                              Math.max(
                                0,
                                Math.min(30, Number(e.target.value) || 0)
                              )
                            );
                          }}
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-sm font-semibold text-[#800020] tabular-nums focus:border-[#800020] focus:outline-none"
                        />
                      </div>
                    </div>
                    <p className="text-[11px] italic text-[#6B6560]">
                      {formLevel === 4
                        ? 'Level 4 abilities (from Level D Extra Skills) have a variable mana cost balanced by the committee (e.g. 3, 5, or 10).'
                        : 'Levels 1–3 normally cost 1–3 mana by rule, and can be adjusted at any time.'}
                    </p>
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
                              const def = findSpellType(typeName, spellDefinitions);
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
                        {proposalModal.target.nameNl} (Lvl{' '}
                        {proposalModal.target.level} ·{' '}
                        {proposalModal.target.manaCost} mana) —{' '}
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

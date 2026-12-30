import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Shield,
  FlaskConical,
  Hammer,
  Globe,
  Megaphone,
  BookOpen,
  X,
  Check,
  ChevronRight,
  ChevronDown,
  Gem,
  Minus,
  RotateCcw,
  Trash2,
  Columns2,
  ScrollText,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { SkillsSection } from './SkillsSection';
import { SkillPointsSection } from './SkillPointsSection';
import { ParagraphMarkupFields } from './ParagraphMarkupFields';
import { SpellsTechniquesSection } from './SpellsTechniquesSection';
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
import {
  renderFormattedParagraph,
  stripParagraphMarkup,
} from '../utils/paragraphMarkup';
import {
  GENERAL_DEFINITIONS,
  IMBUE_DEFINITIONS,
  SPELL_DEFINITIONS,
  SPELL_TYPES,
  SpellTypeEntry,
  buildGeneralDefinitionCode,
  buildImbueDefinitionCode,
  buildSpellDefinitionCode,
  buildSpellTypeCode,
} from '../data/spellTypes';
import { inferSpellDefinitionGroup } from '../data/spellDefinitionsSeed';
import {
  SKILL_DEFINITIONS,
  MOCK_SKILLS,
  SkillEntry,
  AlchemyTrackName,
  buildSkillDefinitionCode,
  getAlchemySkillId,
} from '../data/skills';
import {
  MOCK_SPELL_TECHNIQUES,
  SpellTechniqueEntry,
} from './SpellsTechniquesSection';
import type {
  ContentBlockEntry,
  ContentPageEntry,
} from '../data/contentPagesSeed';
import type { DefinitionPageEntry } from '../data/definitionPagesSeed';
import {
  MaterialDetailModal,
  MundaneRecipeDetailModal,
  RecipeDetailModal,
  SkillDetailModal,
  formatSkillEnLabel,
} from './RuleDetailModals';
import {
  AlchemyRecipe,
  CombatCall,
  CraftingMaterial,
  GameSignal,
  HerbInfo,
  ImbueInscription,
  ItemRevision,
  LandInfo,
  MundaneCraftRecipe,
  PeopleInfo,
  RuleCategory,
  RoleDefinition,
  RuleStatus,
  RulesetItem,
  SubcategoryAccessRule,
  User,
  canAccessCommitteePage,
  canAccessSubcategory,
  canInspectCustomImbues,
  canInspectItem,
  getAllowedRolesForSubcategory,
  hasPermission,
  isRefereeOnlyDraftViewer,
} from '../types';
import {
  computeWordDiff,
  isDeletionProposal,
  resolveProposalBaseline,
} from '../utils/wordDiff';
import {
  AffectedMundaneRecipe,
  CRAFT_SKILL_OPTIONS,
  UNIVERSAL_CRAFT_SKILL,
  buildMaterialCode,
  buildMundaneCode,
  findAffectedMundaneItemsForMaterialProposal,
  findAffectedMundaneRecipesForMaterial,
  findLinkedMaterialsForRecipe,
  findLinkedMaterialsForRuleItem,
  formatMaterialProposalContent,
  formatMundaneProposalContent,
  parseCraftInsp,
  parseCraftMaterials,
} from '../utils/craftingMaterials';
import {
  ImbueTypeOption,
  buildImbueCode,
  formatImbueProposalContent,
} from '../utils/imbues';
import {
  ALCHEMY_RECIPES,
  ARMY_MECHANICS,
  COMBAT_CALLS,
  CRAFTING_MATERIALS,
  GAME_SIGNALS,
  HERBS_DATA,
  IMBUE_INSCRIPTIONS,
  CUSTOM_IMBUE_INSCRIPTIONS,
  INITIAL_LANDS,
  INITIAL_PEOPLES,
  MUNDANE_CRAFT_RECIPES,
} from '../data/larpData';

export type RulesSubTab =
  | 'general'
  | 'general-definitions'
  | 'calls'
  | 'skills'
  | 'skills-points'
  | 'skills-definitions'
  | 'skills-basic'
  | 'skills-extra'
  | 'spells'
  | 'spells-types'
  | 'spells-definitions'
  | 'spells-basic'
  | 'spells-extra'
  | 'techniques-basic'
  | 'techniques-extra'
  | 'armour-calc'
  | 'character-builder'
  | 'alchemy'
  | 'crafting'
  | 'imbues'
  | 'imbues-howto'
  | 'imbues-definitions'
  | 'imbues-basic'
  | 'imbues-custom'
  | 'lands';

interface RulesKnowledgeBaseProps {
  items: RulesetItem[];
  combatCalls?: CombatCall[];
  gameSignals?: GameSignal[];
  herbs?: HerbInfo[];
  alchemyRecipes?: AlchemyRecipe[];
  craftingMaterials?: CraftingMaterial[];
  craftingRecipes?: MundaneCraftRecipe[];
  skills?: SkillEntry[];
  definitionPages?: DefinitionPageEntry[];
  spellDefinitions?: SpellTypeEntry[];
  spellTechniques?: SpellTechniqueEntry[];
  contentPages?: ContentPageEntry[];
  contentBlocks?: ContentBlockEntry[];
  imbues?: ImbueInscription[];
  lands?: LandInfo[];
  peoples?: PeopleInfo[];
  revisions?: ItemRevision[];
  currentUser: User | null;
  roleDefinitions?: RoleDefinition[];
  subcategoryAccessRules?: SubcategoryAccessRule[];
  initialSubTab?: RulesSubTab;
  onOpenSuggest: () => void;
  onEditItem: (item: RulesetItem) => void;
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
  onUpdateItem?: (
    itemId: string,
    updates: Partial<RulesetItem>,
    changeSummary: string
  ) => void;
}

const STATUS_STYLES: Record<RuleStatus, string> = {
  Published: 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]',
  Approved: 'border-[#16A34A]/30 bg-[#FAF9F7] text-[#15803D]',
  'Under Review': 'border-[#D97706]/30 bg-[#D97706]/5 text-[#B45309]',
  Draft: 'border-[#D97706]/30 bg-[#FAF9F7] text-[#B45309]',
  Archived: 'border-[#EBE6DF] bg-[#FAF9F7] text-[#6B6560]',
};

const CATEGORIES: ('All' | RuleCategory)[] = [
  'All',
  'Spelregels',
  'Armour',
  'Vaardigheden',
  'Spreuken & Technieken',
  'Alchemie',
  'Ambacht & Imbues',
  'Landerijen & Legers',
];

interface SubTabChild {
  id: RulesSubTab;
  label: string;
}

interface SubTabEntry {
  id: RulesSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: SubTabChild[];
}

interface SubTabGroup {
  index: string;
  title: string;
  items: SubTabEntry[];
}

const SUB_TAB_GROUPS: SubTabGroup[] = [
  {
    index: '01',
    title: 'Core Rules',
    items: [
      {
        id: 'general',
        label: 'General',
        icon: BookOpen,
        children: [{ id: 'general-definitions', label: 'Definitions' }],
      },
      { id: 'calls', label: 'Calls & Signals', icon: Megaphone },
      {
        id: 'skills',
        label: 'Skills',
        icon: ScrollText,
        children: [
          { id: 'skills-points', label: 'Skill Points' },
          { id: 'skills-definitions', label: 'Definitions' },
          { id: 'skills-basic', label: 'Basic Skills' },
          { id: 'skills-extra', label: 'Extra Skills' },
        ],
      },
      {
        id: 'spells',
        label: 'Spells & Techniques',
        icon: Sparkles,
        children: [
          { id: 'spells-types', label: 'Spell Casting' },
          { id: 'spells-definitions', label: 'Definitions' },
          { id: 'spells-basic', label: 'Basic Spells' },
          { id: 'spells-extra', label: 'Extra Spells' },
          { id: 'techniques-basic', label: 'Basic Techniques' },
          { id: 'techniques-extra', label: 'Extra Techniques' },
        ],
      },
    ],
  },
  {
    index: '02',
    title: 'Tools',
    items: [
      { id: 'armour-calc', label: 'Armor Calculator', icon: Shield },
      { id: 'character-builder', label: 'Character Builder', icon: UserRound },
    ],
  },
  {
    index: '03',
    title: 'Loresheets',
    items: [
      { id: 'alchemy', label: 'Alchemy & Herbs', icon: FlaskConical },
      { id: 'crafting', label: 'Crafting', icon: Hammer },
      {
        id: 'imbues',
        label: 'Imbues',
        icon: Gem,
        children: [
          { id: 'imbues-howto', label: 'How to...' },
          { id: 'imbues-definitions', label: 'Definitions' },
          { id: 'imbues-basic', label: 'Basic Imbues' },
          { id: 'imbues-custom', label: 'Custom Imbues' },
        ],
      },
    ],
  },
  {
    index: '04',
    title: 'World & Campaign',
    items: [
      { id: 'lands', label: 'Lands & Armies', icon: Globe },
    ],
  },
];

type ArmourTier = 'None' | 'A' | 'B' | 'C' | 'D';

const ARMOUR_POINTS: Record<ArmourTier, { head: number; torso: number; arms: number; legs: number }> = {
  None: { head: 0, torso: 0, arms: 0, legs: 0 },
  A: { head: 0, torso: 0.5, arms: 0.5, legs: 0.5 },
  B: { head: 0.5, torso: 1, arms: 1, legs: 1 },
  C: { head: 1, torso: 2, arms: 1.5, legs: 1.5 },
  D: { head: 1, torso: 3, arms: 2, legs: 2 },
};

const ARMOUR_SKILL_LABELS: Record<ArmourTier, string> = {
  None: 'None',
  A: 'Harnas I (Armour I)',
  B: 'Harnas II (Armour II)',
  C: 'Harnas III (Armour III)',
  D: 'Harnas IV (Armour IV)',
};

type SpellLimitCell = '4+' | '3' | '2' | '1' | '0' | '-';

const ARMOUR_CASTING_COLUMNS = ['Normal', '1x AC', '2x AC', '3x AC'] as const;

const ARMOUR_CASTING_MATRIX: Array<{
  ap: number;
  label: string;
  limits: [SpellLimitCell, SpellLimitCell, SpellLimitCell, SpellLimitCell];
}> = [
  { ap: 0, label: '0 AP', limits: ['4+', '4+', '4+', '4+'] },
  { ap: 1, label: '1 AP', limits: ['2', '3', '3', '4+'] },
  { ap: 2, label: '2 AP', limits: ['2', '2', '3', '3'] },
  { ap: 3, label: '3 AP', limits: ['1', '2', '2', '3'] },
  { ap: 4, label: '4 AP', limits: ['0', '1', '2', '2'] },
  { ap: 5, label: '5 AP', limits: ['-', '1', '2', '2'] },
  { ap: 6, label: '6 AP', limits: ['-', '0', '1', '2'] },
];

const HERB_RARITY_STYLES: Record<'Common' | 'Scarce' | 'Rare', string> = {
  Common: 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]',
  Scarce: 'border-[#D97706]/30 bg-[#D97706]/5 text-[#B45309]',
  Rare: 'border-[#800020]/30 bg-[#800020]/5 text-[#800020]',
};

function recipeUsesHerb(recipeHerbs: string[], herbName: string): boolean {
  const target = herbName.toLowerCase();
  return recipeHerbs.some(
    (entry) => entry.replace(/^\d+\s+/, '').trim().toLowerCase() === target
  );
}

const BOOK_EN_MAP: Record<string, string> = {
  // Alchemy skills / tracks
  'Genezende Dranken': 'Healing Potions',
  'Kruiden Elixers': 'Herbal Elixirs',
  'Magische Elixers': 'Magical Elixers',
  'Hallucinerende Elixers': 'Hallucinogenic Elixirs',
  Giffen: 'Poisons',
  // Herb primary skill summaries
  'Meerdere vaardigheden': 'Multiple skills',
  'Meerdere boeken': 'Multiple skills',
  // Crafting books / skills
  Meestersmid: 'Master Smith',
  Houtbewerker: 'Woodworker',
  Kleermaker: 'Tailor',
  Boekbinder: 'Bookbinder',
  Leerbewerker: 'Leatherworker',
  Juwelier: 'Jeweler',
  Steenzetter: 'Gemsetter',
  'Elke crafting vaardigheid': 'Any crafting skill',
};

function isUniversalMaterial(requiredSkill: string): boolean {
  return requiredSkill === UNIVERSAL_CRAFT_SKILL;
}

function getMaterialNameEn(name: string): string | null {
  if (name === 'Extra Creativiteit') return 'Extra Creativity';
  return null;
}

function getBookEn(bookNl: string): string {
  return BOOK_EN_MAP[bookNl] ?? bookNl;
}

function getSkillEn(requiredSkill: string): string {
  const book = parseCraftBook(requiredSkill);
  const tier = parseCraftTier(requiredSkill);
  const bookEn = getBookEn(book);
  return tier !== '—' ? `${bookEn} ${tier}` : bookEn;
}

function parseCraftBook(requiredSkill: string): string {
  const match = requiredSkill.match(/^([A-Za-zÀ-ÿ\s]+?)\s+[ABC](?:\s*\/\s*[ABC])*$/);
  return match ? match[1].trim() : requiredSkill;
}

function parseCraftTier(requiredSkill: string): string {
  const match = requiredSkill.match(/\b([ABC](?:\s*\/\s*[ABC])*)$/);
  return match ? match[1].replace(/\s+/g, '') : '—';
}

function findSpecificRuleItem(
  name: string,
  items: RulesetItem[],
  cost?: string,
  mode?: 'imbue'
): RulesetItem | null {
  const rawName = name.trim().toLowerCase();
  if (mode === 'imbue') {
    if (!rawName) return null;
    const imbueCode = buildImbueCode(name).toLowerCase();
    const imbueCustCode = buildImbueCode(name, { isCustom: true }).toLowerCase();
    const matches = items.filter((i) => {
      const codeLower = i.code.toLowerCase();
      const exactTag = i.tags.some((t) => t.toLowerCase() === rawName);
      const exactCode =
        codeLower === imbueCode ||
        codeLower === `${imbueCode}-del` ||
        codeLower === imbueCustCode ||
        codeLower === `${imbueCustCode}-del`;
      return exactTag || exactCode;
    });
    return (
      matches.find((i) => i.status === 'Under Review' || i.status === 'Draft') ??
      matches[0] ??
      null
    );
  }

  const cleanName = name.replace(/\s*\([^)]+\)/g, '').replace(/[*]/g, '').trim().toLowerCase();
  if (!cleanName) return null;
  const normalizedCode = cleanName.replace(/[^a-z0-9]/g, '').slice(0, 8);
  const costKey = cost ? `${rawName} (${cost.trim().toLowerCase()})` : null;
  const variantCode = cost
    ? buildMundaneCode(name, cost).toLowerCase()
    : null;
  const matches = items.filter((i) => {
    const codeLower = i.code.toLowerCase();
    if (costKey && variantCode) {
      const exactVariantTag = i.tags.some((t) => t.toLowerCase() === costKey);
      const exactVariantCode =
        codeLower === variantCode || codeLower === `${variantCode}-del`;
      return exactVariantTag || exactVariantCode;
    }

    const tagMatch = i.tags.some((t) => {
      const tagLower = t.toLowerCase();
      return tagLower === rawName || tagLower === cleanName;
    });
    const codeMatch =
      normalizedCode.length >= 3 &&
      (codeLower === `va-call-${normalizedCode}` ||
        codeLower === `va-call-${normalizedCode}-del` ||
        codeLower === `va-sig-${normalizedCode}` ||
        codeLower === `va-sig-${normalizedCode}-del` ||
        codeLower === `va-herb-${normalizedCode}` ||
        codeLower === `va-herb-${normalizedCode}-del` ||
        codeLower === `va-alc-${normalizedCode}` ||
        codeLower === `va-alc-${normalizedCode}-del` ||
        codeLower === `va-mat-${normalizedCode}` ||
        codeLower === `va-mat-${normalizedCode}-del`);
    const exactTitleMatch =
      i.titleNl.toLowerCase().includes(cleanName) &&
      (i.code.startsWith('VA-CALL') ||
        i.code.startsWith('VA-SIG') ||
        i.code.startsWith('VA-HERB') ||
        i.code.startsWith('VA-MAT') ||
        (i.category === 'Spelregels' && i.code !== 'VA-CORE-04'));
    return tagMatch || codeMatch || exactTitleMatch;
  });
  return (
    matches.find((i) => i.status === 'Under Review' || i.status === 'Draft') ??
    matches[0] ??
    null
  );
}

function recipeUsesMaterial(
  cost: string,
  materialName: string,
  materialsList: CraftingMaterial[] = CRAFTING_MATERIALS
): boolean {
  let cleaned = cost.toLowerCase();
  const target = materialName.toLowerCase();
  for (const other of materialsList) {
    const otherLower = other.name.toLowerCase();
    if (otherLower !== target && otherLower.includes(target)) {
      const otherEscaped = otherLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`\\b${otherEscaped}s?\\b`, 'g'), '');
    }
  }
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}s?\\b`).test(cleaned);
}

type MaterialSortKey =
  | 'name'
  | 'rarity'
  | 'skill'
  | 'inspirationCost'
  | 'imbueCap'
  | 'recipeCount';
type MaterialGroupBy = 'none' | 'rarity' | 'skill' | 'tier';

const MATERIAL_SORT_COLUMNS: SortColumnOption<MaterialSortKey>[] = [
  { key: 'name', label: 'Material' },
  { key: 'rarity', label: 'Rarity' },
  { key: 'skill', label: 'Primary Skill' },
  { key: 'inspirationCost', label: 'Insp / unit' },
  { key: 'imbueCap', label: 'Cap / unit' },
  { key: 'recipeCount', label: 'Recipes' },
];

const MATERIAL_GROUP_OPTIONS: GroupOption<MaterialGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'rarity', label: 'Rarity' },
  { value: 'skill', label: 'Primary Skill' },
  { value: 'tier', label: 'Skill Tier' },
];

const MATERIAL_RARITY_ORDER: Record<string, number> = {
  Common: 1,
  Scarce: 2,
  Rare: 3,
};

type CraftRecipeSortKey = 'name' | 'skill' | 'insp' | 'materials' | 'effect';
type CraftRecipeGroupBy = 'none' | 'skill' | 'tier' | 'costType';

const CRAFT_RECIPE_SORT_COLUMNS: SortColumnOption<CraftRecipeSortKey>[] = [
  { key: 'name', label: 'Name' },
  { key: 'skill', label: 'Skill (NL / EN)' },
  { key: 'insp', label: 'Insp.' },
  { key: 'materials', label: 'Materials' },
  { key: 'effect', label: 'Effect (NL / EN)' },
];

const CRAFT_RECIPE_GROUP_OPTIONS: GroupOption<CraftRecipeGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'skill', label: 'Skill' },
  { value: 'tier', label: 'Skill Tier' },
  { value: 'costType', label: 'Cost Type' },
];

function parseInspSortNumber(cost: string): number | null {
  const display = parseCraftInsp(cost);
  if (display === '—') return null;
  const starMatch = display.match(/^(\d+(?:\.\d+)?)\*[a-z]/i);
  if (starMatch) return Number(starMatch[1]) + 0.01;
  const numMatch = display.match(/^(-?\d+(?:\.\d+)?)/);
  return numMatch ? Number(numMatch[1]) : null;
}

type HerbSortKey = 'name' | 'rarity' | 'primarySkill' | 'swapRule' | 'recipeCount';
type HerbGroupBy = 'none' | 'rarity' | 'primarySkill' | 'swapRule';

const HERB_SORT_COLUMNS: SortColumnOption<HerbSortKey>[] = [
  { key: 'name', label: 'Herb' },
  { key: 'rarity', label: 'Rarity' },
  { key: 'primarySkill', label: 'Primary Skill' },
  { key: 'swapRule', label: 'Swap Rule' },
  { key: 'recipeCount', label: 'Recipes' },
];

const HERB_GROUP_OPTIONS: GroupOption<HerbGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'rarity', label: 'Rarity' },
  { value: 'primarySkill', label: 'Primary Skill' },
  { value: 'swapRule', label: 'Swap Rule' },
];

type AlchemyRecipeSortKey = 'name' | 'skill' | 'inspiration' | 'herbs' | 'effect';
type AlchemyRecipeGroupBy = 'none' | 'skill' | 'tier' | 'herbUsage';

const ALCHEMY_RECIPE_SORT_COLUMNS: SortColumnOption<AlchemyRecipeSortKey>[] = [
  { key: 'name', label: 'Name' },
  { key: 'skill', label: 'Skill (NL / EN)' },
  { key: 'inspiration', label: 'Insp.' },
  { key: 'herbs', label: 'Herbs' },
  { key: 'effect', label: 'Effect (NL / EN)' },
];

const ALCHEMY_RECIPE_GROUP_OPTIONS: GroupOption<AlchemyRecipeGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'skill', label: 'Skill' },
  { value: 'tier', label: 'Tier' },
  { value: 'herbUsage', label: 'Herb Usage' },
];

type SpellRuleSortKey = 'name' | 'ruleCategory' | 'summary';
type SpellRuleGroupBy = 'none' | 'ruleCategory' | 'proposalStatus';

const SPELL_RULE_SORT_COLUMNS: SortColumnOption<SpellRuleSortKey>[] = [
  { key: 'name', label: 'Rule (NL / EN)' },
  { key: 'ruleCategory', label: 'Rule Category' },
  { key: 'summary', label: 'Summary (NL / EN)' },
];

const SPELL_RULE_GROUP_OPTIONS: GroupOption<SpellRuleGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'ruleCategory', label: 'Rule Category' },
  { value: 'proposalStatus', label: 'Proposal Status' },
];

type ImbueSortKey = 'name' | 'type' | 'cost' | 'requirements';
type ImbueGroupBy = 'none' | 'type' | 'costType' | 'proposalStatus';

const IMBUE_SORT_COLUMNS: SortColumnOption<ImbueSortKey>[] = [
  { key: 'name', label: 'Inscription (NL / EN)' },
  { key: 'type', label: 'Type' },
  { key: 'cost', label: 'Cost' },
  { key: 'requirements', label: 'Requirements (NL / EN)' },
];

const IMBUE_GROUP_OPTIONS: GroupOption<ImbueGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'type', label: 'Type' },
  { value: 'costType', label: 'Cost Type' },
  { value: 'proposalStatus', label: 'Proposal Status' },
];

const IMBUE_TYPE_ORDER: Record<ImbueInscription['type'], number> = {
  Rune: 1,
  Glyph: 2,
  Both: 3,
};

function parseImbueCostInfo(costText: string): {
  isFixed: boolean;
  numericValue: number | null;
} {
  const trimmed = costText.trim();
  const isFixed = /^\d+(?:[.,]\d+)?$/.test(trimmed);
  const leadingMatch = trimmed.match(/^\d+(?:[.,]\d+)?/);
  const numericValue = leadingMatch
    ? Number.parseFloat(leadingMatch[0].replace(',', '.'))
    : null;
  return {
    isFixed,
    numericValue: numericValue !== null && Number.isFinite(numericValue) ? numericValue : null,
  };
}

function sortImbueEntries(
  entries: ImbueInscription[],
  sortState: SortState<ImbueSortKey> | null
): ImbueInscription[] {
  if (!sortState) return entries;
  const { key, direction } = sortState;
  const dir = direction === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    if (key === 'cost') {
      const ca = parseImbueCostInfo(a.costText);
      const cb = parseImbueCostInfo(b.costText);
      if (ca.isFixed !== cb.isFixed) {
        return (ca.isFixed ? -1 : 1) * dir;
      }
      if (ca.numericValue !== null && cb.numericValue !== null && ca.numericValue !== cb.numericValue) {
        return (ca.numericValue - cb.numericValue) * dir;
      }
      if (ca.numericValue !== null && cb.numericValue === null) return -1;
      if (ca.numericValue === null && cb.numericValue !== null) return 1;
      const cmp = a.costText.localeCompare(b.costText, 'nl', { sensitivity: 'base' });
      return (
        (cmp !== 0
          ? cmp
          : a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' })) * dir
      );
    }
    let cmp = 0;
    if (key === 'name') {
      cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
    } else if (key === 'type') {
      cmp = (IMBUE_TYPE_ORDER[a.type] ?? 99) - (IMBUE_TYPE_ORDER[b.type] ?? 99);
    } else if (key === 'requirements') {
      cmp = a.requirementsNl.localeCompare(b.requirementsNl, 'nl', { sensitivity: 'base' });
    }
    if (cmp === 0) {
      cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
    }
    return cmp * dir;
  });
}

function groupImbueEntries(
  entries: ImbueInscription[],
  groupBy: ImbueGroupBy,
  hasActiveProposal: (ins: ImbueInscription) => boolean
): Array<{ key: string; label: string; rows: ImbueInscription[] }> | null {
  if (groupBy === 'none') return null;
  const buckets = new Map<
    string,
    { label: string; order: number; rows: ImbueInscription[] }
  >();
  const pushRow = (
    key: string,
    label: string,
    order: number,
    entry: ImbueInscription
  ) => {
    const existing = buckets.get(key);
    if (existing) existing.rows.push(entry);
    else buckets.set(key, { label, order, rows: [entry] });
  };
  for (const ins of entries) {
    if (groupBy === 'type') {
      pushRow(ins.type, ins.type, IMBUE_TYPE_ORDER[ins.type] ?? 99, ins);
    } else if (groupBy === 'costType') {
      const { isFixed } = parseImbueCostInfo(ins.costText);
      pushRow(
        isFixed ? 'fixed' : 'variable',
        isFixed ? 'Fixed Cost' : 'Formula / Variable Cost',
        isFixed ? 1 : 2,
        ins
      );
    } else if (groupBy === 'proposalStatus') {
      const active = hasActiveProposal(ins);
      pushRow(
        active ? 'active-proposal' : 'no-proposal',
        active ? 'Active Proposal' : 'No Active Proposal',
        active ? 1 : 2,
        ins
      );
    }
  }
  return Array.from(buckets.entries())
    .sort(([, a], [, b]) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.label.localeCompare(b.label, 'nl', { sensitivity: 'base' });
    })
    .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
}

export const RulesKnowledgeBase: React.FC<RulesKnowledgeBaseProps> = ({
  items,
  combatCalls = COMBAT_CALLS,
  gameSignals = GAME_SIGNALS,
  herbs = HERBS_DATA,
  alchemyRecipes = ALCHEMY_RECIPES,
  craftingMaterials = CRAFTING_MATERIALS,
  craftingRecipes = MUNDANE_CRAFT_RECIPES,
  skills = MOCK_SKILLS,
  definitionPages,
  spellDefinitions,
  spellTechniques = MOCK_SPELL_TECHNIQUES,
  contentPages,
  contentBlocks,
  imbues,
  lands = INITIAL_LANDS,
  peoples = INITIAL_PEOPLES,
  revisions = [],
  currentUser,
  roleDefinitions,
  subcategoryAccessRules,
  initialSubTab = 'general',
  onOpenSuggest,
  onEditItem,
  onCreateItem,
  onUpdateItem,
}) => {
  const isCommitteeUser = useMemo(
    () => canInspectCustomImbues(currentUser, subcategoryAccessRules),
    [currentUser, subcategoryAccessRules]
  );
  const canViewTab = useMemo(
    () => (tabId: RulesSubTab): boolean => {
      if (tabId === 'general') {
        return canAccessSubcategory('general-definitions', currentUser, subcategoryAccessRules);
      }
      if (tabId === 'skills') {
        return ['skills-points', 'skills-definitions', 'skills-basic', 'skills-extra'].some((k) =>
          canAccessSubcategory(k, currentUser, subcategoryAccessRules)
        );
      }
      if (tabId === 'spells') {
        return [
          'spells-types',
          'spells-definitions',
          'spells-basic',
          'spells-extra',
          'techniques-basic',
          'techniques-extra',
        ].some((k) => canAccessSubcategory(k, currentUser, subcategoryAccessRules));
      }
      if (tabId === 'imbues') {
        return ['imbues-howto', 'imbues-definitions', 'imbues-basic', 'imbues-custom'].some((k) =>
          canAccessSubcategory(k, currentUser, subcategoryAccessRules)
        );
      }
      return canAccessSubcategory(tabId, currentUser, subcategoryAccessRules);
    },
    [currentUser, subcategoryAccessRules]
  );

  const spellTypesEntries = useMemo(
    () =>
      spellDefinitions
        ? spellDefinitions.filter(
            (d) =>
              d.pageSlug === 'spells-types' ||
              (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) ===
                'spell_casting'
          )
        : SPELL_TYPES,
    [spellDefinitions]
  );
  const spellDefsEntries = useMemo(
    () =>
      spellDefinitions
        ? spellDefinitions.filter(
            (d) =>
              d.pageSlug === 'spells-definitions' ||
              (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) ===
                'spell_definition'
          )
        : SPELL_DEFINITIONS,
    [spellDefinitions]
  );
  const skillDefsEntries = useMemo(
    () =>
      spellDefinitions
        ? spellDefinitions.filter(
            (d) =>
              d.pageSlug === 'skills-definitions' ||
              (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) ===
                'skill_definition'
          )
        : SKILL_DEFINITIONS,
    [spellDefinitions]
  );
  const generalDefsEntries = useMemo(
    () =>
      spellDefinitions
        ? spellDefinitions.filter(
            (d) =>
              d.pageSlug === 'general-definitions' ||
              (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) ===
                'general_definition'
          )
        : GENERAL_DEFINITIONS,
    [spellDefinitions]
  );
  const imbueDefsEntries = useMemo(
    () =>
      spellDefinitions
        ? spellDefinitions.filter(
            (d) =>
              d.pageSlug === 'imbues-definitions' ||
              (d.definitionGroup ?? inferSpellDefinitionGroup(d.code)) ===
                'imbue_definition'
          )
        : IMBUE_DEFINITIONS,
    [spellDefinitions]
  );
  const allSpellDefinitions = useMemo(
    () => [
      ...spellTypesEntries,
      ...spellDefsEntries,
      ...skillDefsEntries,
      ...generalDefsEntries,
      ...imbueDefsEntries,
    ],
    [
      spellTypesEntries,
      spellDefsEntries,
      skillDefsEntries,
      generalDefsEntries,
      imbueDefsEntries,
    ]
  );
  const standardImbues = useMemo(
    () =>
      imbues
        ? imbues.filter((ins) => !ins.isCustom)
        : IMBUE_INSCRIPTIONS,
    [imbues]
  );
  const customImbues = useMemo(() => {
    if (!isCommitteeUser) return [];
    return imbues
      ? imbues.filter((ins) => Boolean(ins.isCustom))
      : CUSTOM_IMBUE_INSCRIPTIONS;
  }, [imbues, isCommitteeUser]);
  const [subTab, setSubTab] = useState<RulesSubTab>(initialSubTab);
  const [expandedMenus, setExpandedMenus] = useState<Record<string, boolean>>(() => ({
    general:
      initialSubTab === 'general' ||
      initialSubTab === 'general-definitions',
    skills:
      initialSubTab === 'skills' ||
      initialSubTab === 'skills-points' ||
      initialSubTab === 'skills-definitions' ||
      initialSubTab === 'skills-basic' ||
      initialSubTab === 'skills-extra',
    spells:
      initialSubTab === 'spells' ||
      initialSubTab === 'spells-types' ||
      initialSubTab === 'spells-definitions' ||
      initialSubTab === 'spells-basic' ||
      initialSubTab === 'spells-extra' ||
      initialSubTab === 'techniques-basic' ||
      initialSubTab === 'techniques-extra',
    imbues:
      initialSubTab === 'imbues' ||
      initialSubTab === 'imbues-howto' ||
      initialSubTab === 'imbues-definitions' ||
      initialSubTab === 'imbues-basic' ||
      initialSubTab === 'imbues-custom',
  }));

  useEffect(() => {
    setSubTab(initialSubTab);
    if (
      initialSubTab === 'general' ||
      initialSubTab === 'general-definitions'
    ) {
      setExpandedMenus((prev) => ({ ...prev, general: true }));
    } else if (
      initialSubTab === 'skills' ||
      initialSubTab === 'skills-points' ||
      initialSubTab === 'skills-definitions' ||
      initialSubTab === 'skills-basic' ||
      initialSubTab === 'skills-extra'
    ) {
      setExpandedMenus((prev) => ({ ...prev, skills: true }));
    } else if (
      initialSubTab === 'spells' ||
      initialSubTab === 'spells-types' ||
      initialSubTab === 'spells-definitions' ||
      initialSubTab === 'spells-basic' ||
      initialSubTab === 'spells-extra' ||
      initialSubTab === 'techniques-basic' ||
      initialSubTab === 'techniques-extra'
    ) {
      setExpandedMenus((prev) => ({ ...prev, spells: true }));
    }
  }, [initialSubTab]);

  const canViewDrafts = hasPermission(currentUser, 'view_drafts', roleDefinitions);
  const isRefereeOnly = isRefereeOnlyDraftViewer(currentUser, roleDefinitions);
  const canSeeRulesIndex = canAccessCommitteePage(currentUser, roleDefinitions);
  const canPropose = hasPermission(currentUser, 'propose_rules', roleDefinitions);
  const canEdit = hasPermission(currentUser, 'edit_rules', roleDefinitions);

  // Rules Index Filters
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | RuleCategory>('All');
  const [edition, setEdition] = useState<'All' | string>('All');
  const [showEnglish, setShowEnglish] = useState(true);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);

  // Armour Calculator State
  const [headTier, setHeadTier] = useState<ArmourTier>('C');
  const [torsoTier, setTorsoTier] = useState<ArmourTier>('C');
  const [armsTier, setArmsTier] = useState<ArmourTier>('B');
  const [legsTier, setLegsTier] = useState<ArmourTier>('B');
  const [armourCastingRank, setArmourCastingRank] = useState<0 | 1 | 2 | 3>(1);
  const [paladinRank, setPaladinRank] = useState<0 | 1 | 2 | 3>(0);
  const [underLayerAp, setUnderLayerAp] = useState(1);
  const [bonusHp, setBonusHp] = useState(0);
  const [bonusAp, setBonusAp] = useState(0);

  // Combat Calls Filter
  const [callSearch, setCallSearch] = useState('');
  const [callType, setCallType] = useState<'All' | 'Direct' | 'Enchantment' | 'Modifier' | 'Response'>('All');

  // Selected Spell Casting / Definitions rule & compact table filters
  const [selectedSpellTypeId, setSelectedSpellTypeId] = useState<string | null>(null);
  const [spellRulesSearch, setSpellRulesSearch] = useState('');
  const [spellRulesCategory, setSpellRulesCategory] = useState<'All' | string>('All');
  const [spellRulesProposalFilter, setSpellRulesProposalFilter] = useState<
    'All' | 'WithProposal' | 'Standard'
  >('All');
  const {
    sortState: spellRulesSort,
    setSortState: setSpellRulesSort,
    groupBy: spellRulesGroupBy,
    setGroupBy: setSpellRulesGroupBy,
    collapsedGroups: spellRulesCollapsedGroups,
    setCollapsedGroups: setSpellRulesCollapsedGroups,
  } = usePersistedTableView<SpellRuleSortKey, SpellRuleGroupBy>({
    storageKey: `codex_table_view_defs_${subTab}`,
    sortColumns: SPELL_RULE_SORT_COLUMNS,
    groupOptions: SPELL_RULE_GROUP_OPTIONS,
    defaultGroupBy: 'none',
  });
  const [spellRulesHeaderMenu, setSpellRulesHeaderMenu] =
    useState<HeaderContextMenuState<SpellRuleSortKey> | null>(null);

  useEffect(() => {
    setSpellRulesSearch('');
    setSpellRulesCategory('All');
    setSpellRulesProposalFilter('All');
    setSpellRulesHeaderMenu(null);
  }, [subTab]);

  const selectedSpellType = useMemo(
    () =>
      allSpellDefinitions.find((st) => st.id === selectedSpellTypeId) ?? null,
    [allSpellDefinitions, selectedSpellTypeId]
  );

  useEffect(() => {
    if (!selectedSpellTypeId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedSpellTypeId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedSpellTypeId]);

  // Rule Proposal Modal state for Calls & Signals / Alchemy Edit & Deletion Proposals
  const [proposingTarget, setProposingTarget] = useState<{
    name: string;
    type?: string;
    damageOrDuration?: string;
    damageOrDurationEn?: string;
    descriptionNl: string;
    descriptionEn: string;
    sourceType?: 'Call' | 'Signal' | 'Herb' | 'Recipe' | 'SpellType' | 'RuleDeletion';
    category?: RuleCategory;
    sourceBook?: string;
    materialName?: string;
    affectedMundaneItems?: AffectedMundaneRecipe[];
    isNew?: boolean;
  } | null>(null);

  const [propCode, setPropCode] = useState('');
  const [propCodeTouched, setPropCodeTouched] = useState(false);
  const [propTitleNl, setPropTitleNl] = useState('');
  const [propTitleEn, setPropTitleEn] = useState('');
  const [propContentNl, setPropContentNl] = useState('');
  const [propContentEn, setPropContentEn] = useState('');
  const [propTags, setPropTags] = useState('');
  const [propDefCategory, setPropDefCategory] = useState<'Spell Type' | 'Spell Range' | 'Spell Duration'>('Spell Type');

  const handleQuickProposalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!propTitleNl.trim() || !propContentNl.trim()) return;
    onCreateItem({
      code: propCode.trim().toUpperCase() || `VA-RULE-${Date.now().toString().slice(-4)}`,
      titleNl: propTitleNl.trim(),
      titleEn: propTitleEn.trim() || propTitleNl.trim(),
      category: proposingTarget?.category ?? 'Spelregels',
      sourceBook: proposingTarget?.sourceBook ?? 'Calls & Signals Loresheet V07-Draft',
      version: 'V07-Draft',
      contentNl: propContentNl.trim(),
      contentEn: propContentEn.trim() || propContentNl.trim(),
      tags: propTags.split(',').map((t) => t.trim()).filter(Boolean),
    });
    setProposingTarget(null);
  };

  // Alchemy Filter & Herb Swap Calculator (driven by herbs with replacesInspirationAt swap rule)
  const [alchemySearch, setAlchemySearch] = useState('');
  const [alchemyBook, setAlchemyBook] = useState<'All' | string>('All');
  const [alchemyTier, setAlchemyTier] = useState<'All' | 'A' | 'B' | 'C'>('All');

  const swappableHerbs = useMemo(
    () =>
      herbs.filter(
        (h) => h.replacesInspirationAt !== null && h.replacesInspirationAt > 0
      ),
    [herbs]
  );

  const [selectedSwapHerb, setSelectedSwapHerb] = useState<string>(
    () => swappableHerbs[0]?.name ?? ''
  );

  useEffect(() => {
    if (swappableHerbs.length === 0) {
      if (selectedSwapHerb !== '') setSelectedSwapHerb('');
      return;
    }
    if (!swappableHerbs.some((h) => h.name === selectedSwapHerb)) {
      setSelectedSwapHerb(swappableHerbs[0].name);
    }
  }, [swappableHerbs, selectedSwapHerb]);

  const [herbCount, setHerbCount] = useState(6);
  const [inspToConvert, setInspToConvert] = useState(1);
  const [selectedHerbName, setSelectedHerbName] = useState<string | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [linkedRecipeSkillId, setLinkedRecipeSkillId] = useState<string | null>(null);

  // Dedicated Alchemy & Herbs Proposal Modal state (New Herb / New Concoction Recipe)
  const ALCHEMY_SKILL_OPTIONS = [
    'Genezende Dranken',
    'Kruiden Elixers',
    'Magische Elixers',
    'Hallucinerende Elixers',
    'Giffen',
  ] as const;
  const HERB_PRIMARY_SKILL_OPTIONS = [
    'Genezende Dranken',
    'Kruiden Elixers',
    'Magische Elixers',
    'Hallucinerende Elixers',
    'Giffen',
    'Meerdere vaardigheden',
  ] as const;

  const primaryHerbBySkill = useMemo(() => {
    const map: Record<string, string> = {};
    for (const track of ALCHEMY_SKILL_OPTIONS) {
      const match =
        herbs.find((h) => h.primarySkill === track && h.rarity === 'Common') ??
        herbs.find((h) => h.primarySkill === track && Boolean(h.replacesInspirationAt)) ??
        herbs.find((h) => h.primarySkill === track);
      if (match) map[track] = match.name;
    }
    return map;
  }, [herbs]);

  const rareHerbsBySkill = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const track of ALCHEMY_SKILL_OPTIONS) {
      const rareSet = new Set<string>();
      for (const h of herbs) {
        if (h.rarity === 'Rare' && h.primarySkill === track) {
          rareSet.add(h.name);
        }
      }
      for (const rec of alchemyRecipes) {
        if (rec.skill !== track) continue;
        for (const h of herbs) {
          if (h.rarity === 'Rare' && recipeUsesHerb(rec.herbs, h.name)) {
            rareSet.add(h.name);
          }
        }
      }
      map[track] = Array.from(rareSet);
    }
    return map;
  }, [herbs, alchemyRecipes]);

  const [alchemyModal, setAlchemyModal] = useState<{
    mode: 'herb' | 'concoction';
    isNew: boolean;
    targetName?: string;
  } | null>(null);

  // Herb form fields (New & Edit)
  const [newHerbName, setNewHerbName] = useState('');
  const [newHerbCode, setNewHerbCode] = useState('');
  const [newHerbCodeTouched, setNewHerbCodeTouched] = useState(false);
  const [newHerbRarity, setNewHerbRarity] = useState<'Common' | 'Scarce' | 'Rare'>('Common');
  const [newHerbPrimaryBook, setNewHerbPrimaryBook] = useState<string>(HERB_PRIMARY_SKILL_OPTIONS[0]);
  const [newHerbSwapThreshold, setNewHerbSwapThreshold] = useState<string>('3');
  const [newHerbSwapOverride, setNewHerbSwapOverride] = useState(false);
  const [newHerbLoreNl, setNewHerbLoreNl] = useState('');
  const [newHerbLoreEn, setNewHerbLoreEn] = useState('');

  // New Concoction Recipe form fields
  const [newAlcName, setNewAlcName] = useState('');
  const [newAlcCode, setNewAlcCode] = useState('');
  const [newAlcCodeTouched, setNewAlcCodeTouched] = useState(false);
  const [newAlcBook, setNewAlcBook] = useState<string>(ALCHEMY_SKILL_OPTIONS[0]);
  const [newAlcTier, setNewAlcTier] = useState<'A' | 'B' | 'C'>('A');
  const [newAlcInsp, setNewAlcInsp] = useState('1');
  const [newAlcHerbs, setNewAlcHerbs] = useState<Array<{ name: string; qty: number }>>([]);
  const [newAlcHerbSearch, setNewAlcHerbSearch] = useState('');
  const [newAlcPickHerb, setNewAlcPickHerb] = useState<string>(
    herbs[0]?.name ?? HERBS_DATA[0].name
  );
  const [newAlcPickQty, setNewAlcPickQty] = useState<number>(1);
  const [newAlcEffectNl, setNewAlcEffectNl] = useState('');
  const [newAlcEffectEn, setNewAlcEffectEn] = useState('');

  const buildNewHerbCode = (name: string) => {
    const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10);
    return slug ? `VA-HERB-NEW-${slug}` : 'VA-HERB-NEW-CUSTOM';
  };

  const buildNewAlcCode = (name: string) => {
    const slug = name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10);
    return slug ? `VA-ALC-NEW-${slug}` : 'VA-ALC-NEW-RECIPE';
  };

  const buildEditHerbCode = (name: string) =>
    `VA-HERB-${name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}`;

  const defaultSwapForRarity = (rarity: 'Common' | 'Scarce' | 'Rare') =>
    rarity === 'Common' ? '3' : '';

  const openNewHerbModal = () => {
    const defaultSkill =
      alchemyBook !== 'All' &&
      ALCHEMY_SKILL_OPTIONS.includes(alchemyBook as (typeof ALCHEMY_SKILL_OPTIONS)[number])
        ? alchemyBook
        : HERB_PRIMARY_SKILL_OPTIONS[0];
    setNewHerbName('');
    setNewHerbCode('VA-HERB-NEW-CUSTOM');
    setNewHerbCodeTouched(false);
    setNewHerbRarity('Common');
    setNewHerbPrimaryBook(defaultSkill);
    setNewHerbSwapThreshold('3');
    setNewHerbSwapOverride(false);
    setNewHerbLoreNl('');
    setNewHerbLoreEn('');
    setAlchemyModal({ mode: 'herb', isNew: true });
  };

  const openEditHerbModal = (herb: HerbInfo) => {
    const defaultSwap = defaultSwapForRarity(herb.rarity);
    const currentSwap =
      herb.replacesInspirationAt !== null ? String(herb.replacesInspirationAt) : '';
    setNewHerbName(herb.name);
    setNewHerbCode(buildEditHerbCode(herb.name));
    setNewHerbCodeTouched(true);
    setNewHerbRarity(herb.rarity);
    setNewHerbPrimaryBook(herb.primarySkill);
    setNewHerbSwapThreshold(currentSwap);
    setNewHerbSwapOverride(currentSwap !== defaultSwap);
    setNewHerbLoreNl(herb.loreNl);
    setNewHerbLoreEn(herb.loreEn);
    setAlchemyModal({ mode: 'herb', isNew: false, targetName: herb.name });
  };

  const buildEditAlcCode = (name: string) =>
    `VA-ALC-${name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}`;

  const parseRecipeHerbs = (herbs: string[]): Array<{ name: string; qty: number }> =>
    herbs
      .map((entry) => {
        const match = entry.trim().match(/^(\d+)\s+(.+)$/);
        if (match) {
          return { qty: Math.max(1, Number(match[1]) || 1), name: match[2].trim() };
        }
        return { qty: 1, name: entry.trim() };
      })
      .filter((h) => Boolean(h.name));

  const openNewConcoctionModal = () => {
    const defaultSkill =
      alchemyBook !== 'All' &&
      ALCHEMY_SKILL_OPTIONS.includes(alchemyBook as (typeof ALCHEMY_SKILL_OPTIONS)[number])
        ? alchemyBook
        : ALCHEMY_SKILL_OPTIONS[0];
    const defaultTier = alchemyTier !== 'All' ? alchemyTier : 'A';
    const primaryHerb =
      primaryHerbBySkill[defaultSkill] ?? herbs[0]?.name ?? HERBS_DATA[0].name;
    setNewAlcName('');
    setNewAlcCode('VA-ALC-NEW-RECIPE');
    setNewAlcCodeTouched(false);
    setNewAlcBook(defaultSkill);
    setNewAlcTier(defaultTier);
    setNewAlcInsp('1');
    setNewAlcHerbs([{ name: primaryHerb, qty: 1 }]);
    setNewAlcHerbSearch('');
    setNewAlcPickHerb(primaryHerb);
    setNewAlcPickQty(1);
    setNewAlcEffectNl('');
    setNewAlcEffectEn('');
    setAlchemyModal({ mode: 'concoction', isNew: true });
  };

  const openEditConcoctionModal = (rec: AlchemyRecipe) => {
    const primaryHerb =
      primaryHerbBySkill[rec.skill] ?? herbs[0]?.name ?? HERBS_DATA[0].name;
    setNewAlcName(rec.name);
    setNewAlcCode(buildEditAlcCode(rec.name));
    setNewAlcCodeTouched(true);
    setNewAlcBook(rec.skill);
    setNewAlcTier(rec.tier);
    setNewAlcInsp(String(rec.inspiration));
    setNewAlcHerbs(parseRecipeHerbs(rec.herbs));
    setNewAlcHerbSearch('');
    setNewAlcPickHerb(primaryHerb);
    setNewAlcPickQty(1);
    setNewAlcEffectNl(rec.effectNl);
    setNewAlcEffectEn(rec.effectEn);
    setAlchemyModal({ mode: 'concoction', isNew: false, targetName: rec.name });
  };

  const addHerbToConcoction = (herbName: string, qty: number) => {
    if (!herbName) return;
    const safeQty = Math.max(1, Math.floor(qty || 1));
    setNewAlcHerbs((prev) => {
      const idx = prev.findIndex((h) => h.name.toLowerCase() === herbName.toLowerCase());
      if (idx >= 0) {
        return prev.map((h, i) => (i === idx ? { ...h, qty: Math.min(99, h.qty + safeQty) } : h));
      }
      return [...prev, { name: herbName, qty: Math.min(99, safeQty) }];
    });
  };

  const updateConcoctionHerbQty = (herbName: string, delta: number) => {
    setNewAlcHerbs((prev) =>
      prev
        .map((h) =>
          h.name === herbName ? { ...h, qty: Math.min(99, h.qty + delta) } : h
        )
        .filter((h) => h.qty > 0)
    );
  };

  const handleAlchemyProposalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!alchemyModal) return;

    if (alchemyModal.mode === 'herb') {
      const cleanName = newHerbName.trim();
      const cleanLoreNl = newHerbLoreNl.trim();
      if (!cleanName || !cleanLoreNl) return;
      const swapNum =
        newHerbSwapThreshold.trim() && Number(newHerbSwapThreshold) > 0
          ? Math.floor(Number(newHerbSwapThreshold))
          : null;
      const contentNl = `Zeldzaamheid: ${newHerbRarity}\nPrimaire vaardigheid: ${newHerbPrimaryBook}\nInspiratie-ruil: ${
        swapNum ? `${swapNum}:1` : 'Niet ruilbaar'
      }\n\n${cleanLoreNl}`;
      const contentEn = `Rarity: ${newHerbRarity}\nPrimary skill: ${getBookEn(
        newHerbPrimaryBook
      )}\nInspiration swap: ${
        swapNum ? `${swapNum}:1` : 'Not swappable'
      }\n\n${newHerbLoreEn.trim() || cleanLoreNl}`;
      onCreateItem({
        code:
          newHerbCode.trim().toUpperCase() ||
          (alchemyModal.isNew
            ? buildNewHerbCode(cleanName)
            : buildEditHerbCode(alchemyModal.targetName ?? cleanName)),
        titleNl: alchemyModal.isNew ? `Nieuw Kruid: ${cleanName}` : cleanName,
        titleEn: alchemyModal.isNew ? `New Herb: ${cleanName}` : cleanName,
        category: 'Alchemie',
        sourceBook: 'Alchemie & Kruiden V07-Draft',
        version: 'V07-Draft',
        contentNl,
        contentEn,
        tags: alchemyModal.isNew
          ? [cleanName, 'Magical Herbs', newHerbPrimaryBook, 'Alchemie', 'New Herb']
          : Array.from(
              new Set([
                alchemyModal.targetName ?? cleanName,
                cleanName,
                'Magical Herbs',
                newHerbPrimaryBook,
                'Alchemie',
              ])
            ),
      });
      setAlchemyModal(null);
      return;
    }

    const cleanName = newAlcName.trim();
    const cleanEffectNl = newAlcEffectNl.trim();
    if (!cleanName || !cleanEffectNl) return;
    const inspCost = Math.max(0, Math.floor(Number(newAlcInsp) || 0));
    const herbStrings = newAlcHerbs.map((h) => `${h.qty} ${h.name}`);
    const linkedSkillId = getAlchemySkillId(
      newAlcBook as AlchemyTrackName,
      newAlcTier
    );
    const linkedSkill = skills.find((s) => s.id === linkedSkillId);
    const skillLabelNl = linkedSkill
      ? linkedSkill.nameNl
      : `${newAlcBook} ${newAlcTier}`;
    const skillLabelEn = linkedSkill
      ? formatSkillEnLabel(linkedSkill)
      : `${getBookEn(newAlcBook)} ${newAlcTier}`;
    const contentNl = `Vaardigheid: ${skillLabelNl}\nInspiratie: ${inspCost}\nKruiden: ${
      herbStrings.length > 0 ? herbStrings.join(', ') : 'Geen'
    }\n\n${cleanEffectNl}`;
    const contentEn = `Skill: ${skillLabelEn}\nInspiration: ${inspCost}\nHerbs: ${
      herbStrings.length > 0 ? herbStrings.join(', ') : 'None'
    }\n\n${newAlcEffectEn.trim() || cleanEffectNl}`;
    onCreateItem({
      code:
        newAlcCode.trim().toUpperCase() ||
        (alchemyModal.isNew
          ? buildNewAlcCode(cleanName)
          : buildEditAlcCode(alchemyModal.targetName ?? cleanName)),
      titleNl: alchemyModal.isNew ? `Nieuw Recept: ${cleanName}` : cleanName,
      titleEn: alchemyModal.isNew ? `New Concoction Recipe: ${cleanName}` : cleanName,
      category: 'Alchemie',
      sourceBook: skillLabelNl,
      version: 'V07-Draft',
      contentNl,
      contentEn,
      tags: Array.from(
        new Set([
          ...(alchemyModal.targetName ? [alchemyModal.targetName] : []),
          cleanName,
          'Concoction Recipes',
          skillLabelNl,
          newAlcBook,
          'Alchemie',
          ...(alchemyModal.isNew ? ['New Concoction Recipe'] : []),
          ...newAlcHerbs.map((h) => h.name),
        ])
      ),
    });
    setAlchemyModal(null);
  };

  // Alchemy Table Sorting & Grouping State (persisted in localStorage)
  const {
    sortState: herbSort,
    setSortState: setHerbSort,
    groupBy: herbGroupBy,
    setGroupBy: setHerbGroupBy,
    collapsedGroups: herbCollapsedGroups,
    setCollapsedGroups: setHerbCollapsedGroups,
  } = usePersistedTableView<HerbSortKey, HerbGroupBy>({
    storageKey: 'codex_table_view_alchemy_herbs',
    sortColumns: HERB_SORT_COLUMNS,
    groupOptions: HERB_GROUP_OPTIONS,
    defaultGroupBy: 'none',
  });
  const [herbHeaderMenu, setHerbHeaderMenu] =
    useState<HeaderContextMenuState<HerbSortKey> | null>(null);
  const {
    sortState: alchemyRecipeSort,
    setSortState: setAlchemyRecipeSort,
    groupBy: alchemyRecipeGroupBy,
    setGroupBy: setAlchemyRecipeGroupBy,
    collapsedGroups: alchemyRecipeCollapsedGroups,
    setCollapsedGroups: setAlchemyRecipeCollapsedGroups,
  } = usePersistedTableView<AlchemyRecipeSortKey, AlchemyRecipeGroupBy>({
    storageKey: 'codex_table_view_alchemy_recipes',
    sortColumns: ALCHEMY_RECIPE_SORT_COLUMNS,
    groupOptions: ALCHEMY_RECIPE_GROUP_OPTIONS,
    defaultGroupBy: 'none',
  });
  const [alchemyRecipeHeaderMenu, setAlchemyRecipeHeaderMenu] =
    useState<HeaderContextMenuState<AlchemyRecipeSortKey> | null>(null);

  // Crafting & Imbues State (table sort & grouping persisted in localStorage)
  const [materialSearch, setMaterialSearch] = useState('');
  const [materialBook, setMaterialBook] = useState<'All' | string>('All');
  const [materialTier, setMaterialTier] = useState<'All' | 'A' | 'B' | 'C'>('All');
  const {
    sortState: materialSort,
    setSortState: setMaterialSort,
    groupBy: materialGroupBy,
    setGroupBy: setMaterialGroupBy,
    collapsedGroups: materialCollapsedGroups,
    setCollapsedGroups: setMaterialCollapsedGroups,
  } = usePersistedTableView<MaterialSortKey, MaterialGroupBy>({
    storageKey: 'codex_table_view_crafting_materials',
    sortColumns: MATERIAL_SORT_COLUMNS,
    groupOptions: MATERIAL_GROUP_OPTIONS,
    defaultGroupBy: 'none',
  });
  const [materialHeaderMenu, setMaterialHeaderMenu] =
    useState<HeaderContextMenuState<MaterialSortKey> | null>(null);
  const [selectedMaterialName, setSelectedMaterialName] = useState<string | null>(null);
  const [linkedMaterialSkillId, setLinkedMaterialSkillId] = useState<string | null>(null);
  const [selectedMundaneRecipeId, setSelectedMundaneRecipeId] = useState<string | null>(null);
  const [linkedMundaneSkillId, setLinkedMundaneSkillId] = useState<string | null>(null);
  const [craftRecipeSearch, setCraftRecipeSearch] = useState('');
  const [craftRecipeBook, setCraftRecipeBook] = useState<'All' | string>('All');
  const [craftRecipeTier, setCraftRecipeTier] = useState<'All' | 'A' | 'B' | 'C'>('All');
  const {
    sortState: craftRecipeSort,
    setSortState: setCraftRecipeSort,
    groupBy: craftRecipeGroupBy,
    setGroupBy: setCraftRecipeGroupBy,
    collapsedGroups: craftRecipeCollapsedGroups,
    setCollapsedGroups: setCraftRecipeCollapsedGroups,
  } = usePersistedTableView<CraftRecipeSortKey, CraftRecipeGroupBy>({
    storageKey: 'codex_table_view_crafting_recipes',
    sortColumns: CRAFT_RECIPE_SORT_COLUMNS,
    groupOptions: CRAFT_RECIPE_GROUP_OPTIONS,
    defaultGroupBy: 'none',
  });
  const [craftRecipeHeaderMenu, setCraftRecipeHeaderMenu] =
    useState<HeaderContextMenuState<CraftRecipeSortKey> | null>(null);
  const [masterCraftItems, setMasterCraftItems] = useState<Record<string, number>>({});
  const [calcMaterialName, setCalcMaterialName] = useState<string>(
    craftingMaterials[0]?.name ?? CRAFTING_MATERIALS[0].name
  );
  const [calcMaterialQty, setCalcMaterialQty] = useState<number>(1);
  const [imbueSearch, setImbueSearch] = useState('');
  const [imbueTypeFilter, setImbueTypeFilter] = useState<'All' | 'Rune' | 'Glyph' | 'Both'>('All');
  const [selectedImbueName, setSelectedImbueName] = useState<string | null>(null);
  const {
    sortState: imbueSort,
    setSortState: setImbueSort,
    groupBy: imbueGroupBy,
    setGroupBy: setImbueGroupBy,
    collapsedGroups: imbueCollapsedGroups,
    setCollapsedGroups: setImbueCollapsedGroups,
  } = usePersistedTableView<ImbueSortKey, ImbueGroupBy>({
    storageKey: 'codex_table_view_imbues_standard',
    sortColumns: IMBUE_SORT_COLUMNS,
    groupOptions: IMBUE_GROUP_OPTIONS,
    defaultGroupBy: 'none',
  });
  const [imbueHeaderMenu, setImbueHeaderMenu] =
    useState<HeaderContextMenuState<ImbueSortKey> | null>(null);
  const {
    sortState: customImbueSort,
    setSortState: setCustomImbueSort,
    groupBy: customImbueGroupBy,
    setGroupBy: setCustomImbueGroupBy,
    collapsedGroups: customImbueCollapsedGroups,
    setCollapsedGroups: setCustomImbueCollapsedGroups,
  } = usePersistedTableView<ImbueSortKey, ImbueGroupBy>({
    storageKey: 'codex_table_view_imbues_custom',
    sortColumns: IMBUE_SORT_COLUMNS,
    groupOptions: IMBUE_GROUP_OPTIONS,
    defaultGroupBy: 'none',
  });
  const [customImbueHeaderMenu, setCustomImbueHeaderMenu] =
    useState<HeaderContextMenuState<ImbueSortKey> | null>(null);

  useEffect(() => {
    setImbueHeaderMenu(null);
    setCustomImbueHeaderMenu(null);
  }, [subTab]);

  const inspectableItems = useMemo(
    () => items.filter((item) => canInspectItem(item, currentUser, roleDefinitions, revisions)),
    [items, currentUser, roleDefinitions, revisions]
  );

  const allAvailableHerbs = useMemo(() => {
    const base = herbs.map((h) => ({
      name: h.name,
      rarity: h.rarity as string,
      primarySkill: h.primarySkill,
      replacesInspirationAt: h.replacesInspirationAt,
      isPending: false,
    }));
    const existingNames = new Set(base.map((h) => h.name.toLowerCase()));
    const proposedHerbs = inspectableItems
      .filter(
        (item) =>
          item.code.toUpperCase().startsWith('VA-HERB-NEW-') &&
          (item.status === 'Draft' || item.status === 'Under Review')
      )
      .map((item) => {
        const cleanName = item.titleNl.replace(/^Nieuw Kruid:\s*/i, '').trim();
        const rarityMatch = item.contentNl.match(/^Zeldzaamheid:\s*(.+)$/m);
        const skillMatch = item.contentNl.match(/^(?:Primaire vaardigheid|Primair boek):\s*(.+)$/m);
        return {
          name: cleanName,
          rarity: rarityMatch ? rarityMatch[1].trim() : 'Proposed',
          primarySkill: skillMatch ? skillMatch[1].trim() : item.sourceBook,
          replacesInspirationAt: null as number | null,
          isPending: true,
        };
      })
      .filter((h) => h.name && !existingNames.has(h.name.toLowerCase()));
    return [...base, ...proposedHerbs];
  }, [herbs, inspectableItems]);

  const smartHerbGroups = useMemo(() => {
    const q = newAlcHerbSearch.trim().toLowerCase();
    const matchesSearch = (h: (typeof allAvailableHerbs)[number]) =>
      !q ||
      h.name.toLowerCase().includes(q) ||
      h.rarity.toLowerCase().includes(q) ||
      h.primarySkill.toLowerCase().includes(q);
    const filtered = allAvailableHerbs.filter(matchesSearch);
    const primaryName = primaryHerbBySkill[newAlcBook];
    const rareNames = rareHerbsBySkill[newAlcBook] ?? [];

    const isSuggested = (h: (typeof allAvailableHerbs)[number]) =>
      h.name === primaryName ||
      h.primarySkill === newAlcBook ||
      (newAlcTier === 'C' && rareNames.includes(h.name)) ||
      (h.rarity === 'Scarce' && newAlcTier !== 'A');

    const suggested = filtered
      .filter(isSuggested)
      .sort((a, b) => {
        if (a.name === primaryName) return -1;
        if (b.name === primaryName) return 1;
        const order: Record<string, number> = { Common: 0, Scarce: 1, Rare: 2, Proposed: 3 };
        return (order[a.rarity] ?? 9) - (order[b.rarity] ?? 9);
      });
    const others = filtered.filter((h) => !isSuggested(h));
    return { suggested, others, flat: [...suggested, ...others] };
  }, [allAvailableHerbs, newAlcBook, newAlcTier, newAlcHerbSearch, primaryHerbBySkill, rareHerbsBySkill]);

  const editions = useMemo(() => {
    if (!canSeeRulesIndex) return ['All'];
    const unique = Array.from(new Set(inspectableItems.map((i) => i.version)));
    return ['All', ...unique];
  }, [inspectableItems, canSeeRulesIndex]);

  const filteredItems = useMemo(() => {
    if (!canSeeRulesIndex) return [];
    const q = search.trim().toLowerCase();
    return inspectableItems.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (edition !== 'All' && item.version !== edition) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.titleNl.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        item.contentNl.toLowerCase().includes(q) ||
        item.contentEn.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [inspectableItems, canSeeRulesIndex, category, edition, search]);

  const [showRuleDiff, setShowRuleDiff] = useState(true);
  const [isEditingSkillPointsModal, setIsEditingSkillPointsModal] = useState(false);
  const [spEditTitleNl, setSpEditTitleNl] = useState('');
  const [spEditTitleEn, setSpEditTitleEn] = useState('');
  const [spEditContentNl, setSpEditContentNl] = useState('');
  const [spEditContentEn, setSpEditContentEn] = useState('');
  const [spEditSummary, setSpEditSummary] = useState('');

  const selectedRule = useMemo(
    () => inspectableItems.find((i) => i.id === selectedRuleId) ?? null,
    [inspectableItems, selectedRuleId]
  );

  const isSelectedRuleDeletion = useMemo(
    () => (selectedRule ? isDeletionProposal(selectedRule) : false),
    [selectedRule]
  );

  const isSkillPointsRule = useMemo(
    () => (selectedRule ? selectedRule.code.toUpperCase().startsWith('VA-SKPT-') : false),
    [selectedRule]
  );

  const isSkillPointsHeader = useMemo(() => {
    if (!selectedRule) return false;
    const upper = selectedRule.code.toUpperCase();
    return (
      upper.startsWith('VA-SKPT-HDR-') ||
      (upper.startsWith('VA-SKPT-EDIT-') && selectedRule.tags.includes('Header'))
    );
  }, [selectedRule]);

  const isSkillPointsReorder = useMemo(
    () =>
      selectedRule
        ? selectedRule.code.toUpperCase().startsWith('VA-SKPT-REORDER-')
        : false,
    [selectedRule]
  );

  const canInlineEditSkillPoints = Boolean(
    isSkillPointsRule &&
      !isSkillPointsReorder &&
      !isSelectedRuleDeletion &&
      selectedRule?.status === 'Draft' &&
      canEdit &&
      onUpdateItem
  );

  const summarizeSkillPointsText = (text: string, max = 48) => {
    const clean = stripParagraphMarkup(text).replace(/\s+/g, ' ').trim();
    if (!clean) return 'Untitled';
    return clean.length > max ? `${clean.slice(0, max)}…` : clean;
  };

  const openSkillPointsInlineEdit = () => {
    if (!selectedRule || !canInlineEditSkillPoints) return;
    setSpEditTitleNl(selectedRule.titleNl);
    setSpEditTitleEn(selectedRule.titleEn);
    setSpEditContentNl(selectedRule.contentNl);
    setSpEditContentEn(selectedRule.contentEn);
    setSpEditSummary('');
    setIsEditingSkillPointsModal(true);
  };

  const submitSkillPointsInlineEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRule || !onUpdateItem || selectedRule.status !== 'Draft') return;
    if (isSkillPointsHeader) {
      if (!spEditTitleNl.trim() || !spEditTitleEn.trim()) return;
      onUpdateItem(
        selectedRule.id,
        {
          titleNl: spEditTitleNl.trim(),
          titleEn: spEditTitleEn.trim(),
          contentNl: spEditTitleNl.trim(),
          contentEn: spEditTitleEn.trim(),
        },
        spEditSummary.trim() || 'Updated Skill Points header proposal'
      );
    } else {
      if (!spEditContentNl.trim() || !spEditContentEn.trim()) return;
      onUpdateItem(
        selectedRule.id,
        {
          titleNl: summarizeSkillPointsText(spEditContentNl.trim(), 48),
          titleEn: summarizeSkillPointsText(spEditContentEn.trim(), 48),
          contentNl: spEditContentNl.trim(),
          contentEn: spEditContentEn.trim(),
        },
        spEditSummary.trim() || 'Updated Skill Points paragraph proposal'
      );
    }
    setIsEditingSkillPointsModal(false);
  };

  const selectedRuleBaseline = useMemo(
    () =>
      selectedRule
        ? resolveProposalBaseline(selectedRule, items, revisions, {
            skills,
            spellDefinitions: allSpellDefinitions,
            spellTechniques,
            imbues: [...standardImbues, ...customImbues],
          })
        : null,
    [
      selectedRule,
      items,
      revisions,
      skills,
      allSpellDefinitions,
      spellTechniques,
      standardImbues,
      customImbues,
    ]
  );

  const selectedRuleDiff = useMemo(() => {
    if (!selectedRule || selectedRule.status !== 'Under Review') return null;
    const beforeNl = selectedRuleBaseline?.beforeNl ?? '';
    const beforeEn = selectedRuleBaseline?.beforeEn ?? '';
    const afterNl = isSelectedRuleDeletion ? '' : selectedRule.contentNl;
    const afterEn = isSelectedRuleDeletion ? '' : selectedRule.contentEn;
    return {
      beforeNl,
      beforeEn,
      nl: computeWordDiff(beforeNl, afterNl),
      en: beforeEn || afterEn ? computeWordDiff(beforeEn, afterEn) : null,
    };
  }, [selectedRule, selectedRuleBaseline, isSelectedRuleDeletion]);

  const selectedRuleLinkedMaterials = useMemo(
    () => (selectedRule ? findLinkedMaterialsForRuleItem(selectedRule) : []),
    [selectedRule]
  );

  const selectedRuleAffectedMundaneItems = useMemo(
    () => (selectedRule ? findAffectedMundaneItemsForMaterialProposal(selectedRule, items) : []),
    [selectedRule, items]
  );

  // Dedicated Crafting Material & Mundane Item Proposal Modal state
  const [craftingModal, setCraftingModal] = useState<{
    mode: 'material' | 'mundane';
    isNew: boolean;
    targetName?: string;
  } | null>(null);
  const [craftMatCode, setCraftMatCode] = useState('');
  const [craftMatCodeTouched, setCraftMatCodeTouched] = useState(false);
  const [craftMatName, setCraftMatName] = useState('');
  const [craftMatNameEn, setCraftMatNameEn] = useState('');
  const [craftMatSkill, setCraftMatSkill] = useState<string>(CRAFT_SKILL_OPTIONS[0]);
  const [craftMatTier, setCraftMatTier] = useState<'A' | 'B' | 'C'>('A');
  const [craftMatRarity, setCraftMatRarity] = useState<'Common' | 'Scarce' | 'Rare' | ''>('Common');
  const [craftMatInsp, setCraftMatInsp] = useState('1');
  const [craftMatCap, setCraftMatCap] = useState('3');
  const [craftMatNotesNl, setCraftMatNotesNl] = useState('');
  const [craftMatNotesEn, setCraftMatNotesEn] = useState('');

  const [craftItemCode, setCraftItemCode] = useState('');
  const [craftItemCodeTouched, setCraftItemCodeTouched] = useState(false);
  const [craftItemName, setCraftItemName] = useState('');
  const [craftItemSkill, setCraftItemSkill] = useState<string>(CRAFT_SKILL_OPTIONS[0]);
  const [craftItemTier, setCraftItemTier] = useState<'A' | 'B' | 'C'>('A');
  const [craftItemCost, setCraftItemCost] = useState('');
  const [craftItemEffectNl, setCraftItemEffectNl] = useState('');
  const [craftItemEffectEn, setCraftItemEffectEn] = useState('');
  const [craftInsertMatName, setCraftInsertMatName] = useState<string>(
    craftingMaterials[0]?.name ?? CRAFTING_MATERIALS[0].name
  );
  const [craftInsertMatQty, setCraftInsertMatQty] = useState<number>(1);

  const craftModalRequiredSkill = useMemo(() => {
    if (!craftingModal) return '';
    if (craftingModal.mode === 'material') {
      return craftMatSkill === UNIVERSAL_CRAFT_SKILL
        ? UNIVERSAL_CRAFT_SKILL
        : `${craftMatSkill} ${craftMatTier}`;
    }
    return `${craftItemSkill} ${craftItemTier}`;
  }, [craftingModal, craftMatSkill, craftMatTier, craftItemSkill, craftItemTier]);

  const craftModalLinkedMaterials = useMemo(() => {
    if (!craftingModal || craftingModal.mode !== 'mundane') return [];
    return findLinkedMaterialsForRecipe(craftItemCost, `${craftItemSkill} ${craftItemTier}`);
  }, [craftingModal, craftItemCost, craftItemSkill, craftItemTier]);

  const sortedInsertMaterials = useMemo(() => {
    const targetSkill = `${craftItemSkill} ${craftItemTier}`.toLowerCase();
    return [...craftingMaterials].sort((a, b) => {
      const aMatch = a.requiredSkill.toLowerCase() === targetSkill ? 0 : 1;
      const bMatch = b.requiredSkill.toLowerCase() === targetSkill ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [craftingMaterials, craftItemSkill, craftItemTier]);

  const openNewMaterialModal = () => {
    const defaultSkill =
      materialBook !== 'All' &&
      (CRAFT_SKILL_OPTIONS.includes(materialBook as (typeof CRAFT_SKILL_OPTIONS)[number]) ||
        materialBook === UNIVERSAL_CRAFT_SKILL)
        ? materialBook
        : CRAFT_SKILL_OPTIONS[0];
    const defaultTier =
      materialTier !== 'All' ? materialTier : 'A';
    setCraftingModal({ mode: 'material', isNew: true });
    setCraftMatName('');
    setCraftMatNameEn('');
    setCraftMatSkill(defaultSkill);
    setCraftMatTier(defaultTier);
    setCraftMatRarity(defaultTier === 'A' ? 'Common' : defaultTier === 'B' ? 'Scarce' : defaultTier === 'C' ? 'Rare' : 'Common');
    setCraftMatInsp('1');
    setCraftMatCap('3');
    setCraftMatNotesNl('');
    setCraftMatNotesEn('');
    setCraftMatCode('VA-MAT-NEW-CUSTOM');
    setCraftMatCodeTouched(false);
  };

  const openEditMaterialModal = (mat: CraftingMaterial) => {
    const book = parseCraftBook(mat.requiredSkill);
    const tier = parseCraftTier(mat.requiredSkill);
    setCraftingModal({ mode: 'material', isNew: false, targetName: mat.name });
    setCraftMatName(mat.name);
    setCraftMatNameEn(getMaterialNameEn(mat.name) ?? '');
    setCraftMatSkill(book);
    setCraftMatTier(tier === 'B' || tier === 'C' ? tier : 'A');
    setCraftMatRarity(mat.rarity ?? (tier === 'A' ? 'Common' : tier === 'B' ? 'Scarce' : tier === 'C' ? 'Rare' : 'Common'));
    setCraftMatInsp(String(mat.inspirationCost));
    setCraftMatCap(String(mat.imbueCap));
    setCraftMatNotesNl(mat.notesNl ?? '');
    setCraftMatNotesEn(mat.notesEn ?? '');
    setCraftMatCode(mat.code ?? buildMaterialCode(mat.name, false));
    setCraftMatCodeTouched(true);
  };

  const openNewMundaneModal = () => {
    const defaultSkill =
      craftRecipeBook !== 'All' &&
      CRAFT_SKILL_OPTIONS.includes(craftRecipeBook as (typeof CRAFT_SKILL_OPTIONS)[number])
        ? craftRecipeBook
        : CRAFT_SKILL_OPTIONS[0];
    const defaultTier = craftRecipeTier !== 'All' ? craftRecipeTier : 'A';
    const matchingMat = craftingMaterials.find(
      (m) => m.requiredSkill.toLowerCase() === `${defaultSkill} ${defaultTier}`.toLowerCase()
    );
    setCraftingModal({ mode: 'mundane', isNew: true });
    setCraftItemName('');
    setCraftItemSkill(defaultSkill);
    setCraftItemTier(defaultTier);
    setCraftItemCost(matchingMat ? `1 ${matchingMat.name}` : '2 insp');
    setCraftItemEffectNl('');
    setCraftItemEffectEn('');
    setCraftItemCode('VA-MCR-NEW-ITEM');
    setCraftItemCodeTouched(false);
    setCraftInsertMatName(
      matchingMat?.name ?? craftingMaterials[0]?.name ?? CRAFTING_MATERIALS[0].name
    );
    setCraftInsertMatQty(1);
  };

  const openEditMundaneModal = (rec: MundaneCraftRecipe) => {
    const book = parseCraftBook(rec.requiredSkill);
    const tier = parseCraftTier(rec.requiredSkill);
    const matchingMat = findLinkedMaterialsForRecipe(rec.cost, rec.requiredSkill)[0]?.material;
    setCraftingModal({ mode: 'mundane', isNew: false, targetName: rec.name });
    setCraftItemName(rec.name);
    setCraftItemSkill(book);
    setCraftItemTier(tier === 'B' || tier === 'C' ? tier : 'A');
    setCraftItemCost(rec.cost);
    setCraftItemEffectNl(rec.effectNl);
    setCraftItemEffectEn(rec.effectEn);
    setCraftItemCode(rec.code ?? buildMundaneCode(rec.name, rec.cost, false));
    setCraftItemCodeTouched(true);
    setCraftInsertMatName(
      matchingMat?.name ?? craftingMaterials[0]?.name ?? CRAFTING_MATERIALS[0].name
    );
    setCraftInsertMatQty(1);
  };

  const insertMaterialIntoCost = (materialName: string, qty: number) => {
    const safeQty = Math.max(1, Math.floor(qty || 1));
    const entry = `${safeQty} ${materialName}`;
    setCraftItemCost((prev) => {
      const trimmed = prev.trim();
      if (!trimmed || /^\d+(?:\*[a-z])?\s*insp$/i.test(trimmed)) {
        return entry;
      }
      if (new RegExp(`\\b${materialName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?\\b`, 'i').test(trimmed)) {
        return trimmed;
      }
      return `${trimmed} + ${entry}`;
    });
  };

  const handleCraftingProposalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!craftingModal) return;

    if (craftingModal.mode === 'material') {
      const cleanName = craftMatName.trim();
      if (!cleanName) return;
      const inspCost = Math.max(0, Number(craftMatInsp) || 0);
      const imbueCap = Math.max(0, Math.round(Number(craftMatCap) || 0));
      const { contentNl, contentEn } = formatMaterialProposalContent({
        name: cleanName,
        nameEn: craftMatNameEn.trim() || undefined,
        rarity: craftMatRarity || undefined,
        requiredSkill: craftModalRequiredSkill,
        inspirationCost: inspCost,
        imbueCap,
        notesNl: craftMatNotesNl,
        notesEn: craftMatNotesEn,
      });
      const tags = Array.from(
        new Set([
          cleanName,
          'Crafting Materials',
          craftModalRequiredSkill,
          'Ambacht & Imbues',
          ...(craftingModal.isNew ? ['New Material'] : []),
        ])
      );
      onCreateItem({
        code:
          craftMatCode.trim().toUpperCase() ||
          buildMaterialCode(cleanName, craftingModal.isNew),
        titleNl: craftingModal.isNew ? `Nieuw Materiaal: ${cleanName}` : cleanName,
        titleEn: craftingModal.isNew
          ? `New Material: ${craftMatNameEn.trim() || cleanName}`
          : craftMatNameEn.trim() || cleanName,
        category: 'Ambacht & Imbues',
        sourceBook: `Crafting Materials (${craftModalRequiredSkill})`,
        version: 'V07-Draft',
        contentNl,
        contentEn,
        tags,
      });
      setCraftingModal(null);
      return;
    }

    const cleanName = craftItemName.trim();
    const cleanCost = craftItemCost.trim();
    const cleanEffectNl = craftItemEffectNl.trim();
    if (!cleanName || !cleanCost || !cleanEffectNl) return;

    const linked = findLinkedMaterialsForRecipe(cleanCost, craftModalRequiredSkill);
    const { contentNl, contentEn } = formatMundaneProposalContent({
      name: cleanName,
      requiredSkill: craftModalRequiredSkill,
      cost: cleanCost,
      effectNl: cleanEffectNl,
      effectEn: craftItemEffectEn.trim() || cleanEffectNl,
      linkedMaterials: linked,
    });
    const tags = Array.from(
      new Set([
        cleanName,
        `${cleanName} (${cleanCost})`,
        'Mundane Item Crafting',
        craftModalRequiredSkill,
        'Ambacht & Imbues',
        ...linked.map((l) => l.material.name),
        ...(craftingModal.isNew ? ['New Mundane Item'] : []),
      ])
    );
    onCreateItem({
      code:
        craftItemCode.trim().toUpperCase() ||
        buildMundaneCode(cleanName, cleanCost, craftingModal.isNew),
      titleNl: craftingModal.isNew ? `Nieuw Voorwerp: ${cleanName}` : cleanName,
      titleEn: craftingModal.isNew ? `New Mundane Item: ${cleanName}` : cleanName,
      category: 'Ambacht & Imbues',
      sourceBook: `Mundane Item Crafting (${craftModalRequiredSkill})`,
      version: 'V07-Draft',
      contentNl,
      contentEn,
      tags,
    });
    setCraftingModal(null);
  };

  // Dedicated Imbue Inscription Proposal Modal state
  const [imbueModal, setImbueModal] = useState<{
    isCustom: boolean;
    isNew: boolean;
    targetName?: string;
  } | null>(null);
  const [imbueCode, setImbueCode] = useState('');
  const [imbueCodeTouched, setImbueCodeTouched] = useState(false);
  const [imbueName, setImbueName] = useState('');
  const [imbueNameEn, setImbueNameEn] = useState('');
  const [imbueType, setImbueType] = useState<ImbueTypeOption>('Both');
  const [imbueCostText, setImbueCostText] = useState('');
  const [imbueEffectNl, setImbueEffectNl] = useState('');
  const [imbueEffectEn, setImbueEffectEn] = useState('');
  const [imbueReqNl, setImbueReqNl] = useState('');
  const [imbueReqEn, setImbueReqEn] = useState('');
  const [imbueCallId, setImbueCallId] = useState('');
  const [imbueCategoryGroupDefId, setImbueCategoryGroupDefId] = useState('');

  const openNewImbueModal = (isCustom: boolean) => {
    setImbueModal({ isCustom, isNew: true });
    setImbueName('');
    setImbueNameEn('');
    setImbueType(imbueTypeFilter !== 'All' ? imbueTypeFilter : 'Both');
    setImbueCostText('');
    setImbueEffectNl('');
    setImbueEffectEn('');
    setImbueReqNl('');
    setImbueReqEn('');
    setImbueCallId('');
    setImbueCategoryGroupDefId('');
    setImbueCode(isCustom ? 'VA-IMB-CUST-CUSTOM' : 'VA-IMB-NEW-CUSTOM');
    setImbueCodeTouched(false);
  };

  const openEditImbueModal = (
    ins: ImbueInscription,
    isCustom: boolean
  ) => {
    setImbueModal({ isCustom, isNew: false, targetName: ins.name });
    setImbueName(ins.name);
    setImbueNameEn(ins.nameEn);
    setImbueType(ins.type);
    setImbueCostText(ins.costText);
    setImbueEffectNl(ins.effectNl);
    setImbueEffectEn(ins.effectEn);
    setImbueReqNl(ins.requirementsNl);
    setImbueReqEn(ins.requirementsEn);
    setImbueCallId(ins.callId ?? '');
    setImbueCategoryGroupDefId(ins.categoryGroupDefId ?? '');
    setImbueCode(buildImbueCode(ins.name, { isCustom, isNew: false }));
    setImbueCodeTouched(true);
  };

  const openDeleteImbueModal = (
    ins: ImbueInscription,
    isCustom: boolean
  ) => {
    const formatted = formatImbueProposalContent({
      name: ins.name,
      nameEn: ins.nameEn,
      type: ins.type,
      costText: ins.costText,
      effectNl: ins.effectNl,
      effectEn: ins.effectEn,
      requirementsNl: ins.requirementsNl,
      requirementsEn: ins.requirementsEn,
      isCustom,
    });
    setProposingTarget({
      name: `${ins.name} Removal`,
      descriptionNl: ins.effectNl,
      descriptionEn: ins.effectEn,
      sourceType: 'RuleDeletion',
      category: 'Ambacht & Imbues',
      sourceBook: isCustom
        ? `Custom Imbue Inscriptions (${ins.type})`
        : `Imbue Inscriptions (${ins.type})`,
    });
    setPropCode(`${buildImbueCode(ins.name, { isCustom })}-DEL`);
    setPropTitleNl(`Verwijderingsvoorstel: ${ins.name}`);
    setPropTitleEn(`Removal proposal: ${ins.nameEn || ins.name}`);
    setPropContentNl(
      `Voorstel om imbue-inscriptie "${ins.name}" (${ins.type}, kosten ${ins.costText}) te verwijderen.\n\nHuidige specificaties:\n${formatted.contentNl}`
    );
    setPropContentEn(
      `Proposal to remove imbue inscription "${ins.nameEn || ins.name}" (${ins.type}, cost ${ins.costText}).\n\nCurrent specs:\n${formatted.contentEn}`
    );
    setPropTags(
      Array.from(
        new Set([
          ins.name,
          isCustom ? 'Custom Imbue Inscriptions' : 'Imbue Inscriptions',
          ins.type,
          'Removal Proposal',
          'Ambacht & Imbues',
        ])
      ).join(', ')
    );
  };

  const handleImbueProposalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!imbueModal) return;

    const cleanName = imbueName.trim();
    const cleanCost = imbueCostText.trim();
    const cleanEffectNl = imbueEffectNl.trim();
    if (!cleanName || !cleanCost || !cleanEffectNl) return;

    const cleanNameEn = imbueNameEn.trim() || cleanName;
    const cleanEffectEn = imbueEffectEn.trim() || cleanEffectNl;
    const cleanReqNl = imbueReqNl.trim();
    const cleanReqEn = imbueReqEn.trim() || cleanReqNl;

    const selectedCallObj = imbueCallId
      ? combatCalls.find((c) => (c.itemId ?? c.name) === imbueCallId) ?? null
      : null;
    const selectedGroupDefObj = imbueCategoryGroupDefId
      ? imbueDefsEntries.find((d) => d.id === imbueCategoryGroupDefId) ?? null
      : null;

    const { contentNl, contentEn } = formatImbueProposalContent({
      name: cleanName,
      nameEn: cleanNameEn,
      type: imbueType,
      costText: cleanCost,
      effectNl: cleanEffectNl,
      effectEn: cleanEffectEn,
      requirementsNl: cleanReqNl,
      requirementsEn: cleanReqEn,
      isCustom: imbueModal.isCustom,
      callLabel: selectedCallObj?.name ?? null,
      categoryGroupLabel: selectedGroupDefObj?.name ?? null,
    });

    const sourceLabel = imbueModal.isCustom
      ? 'Custom Imbue Inscriptions'
      : 'Imbue Inscriptions';

    const tags = Array.from(
      new Set([
        cleanName,
        sourceLabel,
        imbueType,
        'Ambacht & Imbues',
        ...(imbueModal.isCustom ? ['Custom Imbue'] : []),
        ...(imbueModal.isNew && !imbueModal.isCustom ? ['New Imbue'] : []),
      ])
    );

    const resolvedCode =
      imbueCode.trim().toUpperCase() ||
      buildImbueCode(cleanName, {
        isCustom: imbueModal.isCustom,
        isNew: imbueModal.isNew,
      });

    onCreateItem({
      code: resolvedCode,
      titleNl: imbueModal.isNew
        ? imbueModal.isCustom
          ? `Nieuwe Custom Imbue: ${cleanName}`
          : `Nieuwe Imbue: ${cleanName}`
        : cleanName,
      titleEn: imbueModal.isNew
        ? imbueModal.isCustom
          ? `New Custom Imbue: ${cleanNameEn}`
          : `New Imbue: ${cleanNameEn}`
        : cleanNameEn,
      category: 'Ambacht & Imbues',
      sourceBook: `${sourceLabel} (${imbueType})`,
      version: 'V07-Draft',
      contentNl,
      contentEn,
      tags,
    });
    setImbueModal(null);
  };

  useEffect(() => {
    setShowRuleDiff(true);
    setIsEditingSkillPointsModal(false);
    if (!selectedRuleId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRuleId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRuleId]);

  const recipesByHerb = useMemo(() => {
    const map: Record<string, AlchemyRecipe[]> = {};
    for (const herb of herbs) {
      map[herb.name] = alchemyRecipes.filter((rec) => recipeUsesHerb(rec.herbs, herb.name));
    }
    return map;
  }, [herbs, alchemyRecipes]);

  const sortedHerbs = useMemo(() => {
    if (!herbSort) return herbs;
    const { key, direction } = herbSort;
    const dir = direction === 'asc' ? 1 : -1;
    return [...herbs].sort((a, b) => {
      if (key === 'swapRule') {
        const sa = a.replacesInspirationAt ?? null;
        const sb = b.replacesInspirationAt ?? null;
        if (sa === null && sb === null) {
          return a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
        }
        if (sa === null) return 1;
        if (sb === null) return -1;
        if (sa !== sb) return (sa - sb) * dir;
        return a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      }
      let cmp = 0;
      if (key === 'name') {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      } else if (key === 'rarity') {
        const ra = MATERIAL_RARITY_ORDER[a.rarity] ?? 9;
        const rb = MATERIAL_RARITY_ORDER[b.rarity] ?? 9;
        cmp = ra - rb;
      } else if (key === 'primarySkill') {
        cmp = a.primarySkill.localeCompare(b.primarySkill, 'nl', { sensitivity: 'base' });
      } else if (key === 'recipeCount') {
        cmp = (recipesByHerb[a.name]?.length ?? 0) - (recipesByHerb[b.name]?.length ?? 0);
      }
      if (cmp === 0) {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      }
      return cmp * dir;
    });
  }, [herbs, herbSort, recipesByHerb]);

  const groupedHerbs = useMemo(() => {
    if (herbGroupBy === 'none') return null;
    const buckets = new Map<string, { label: string; order: number; rows: HerbInfo[] }>();
    const pushRow = (key: string, label: string, order: number, herb: HerbInfo) => {
      const existing = buckets.get(key);
      if (existing) {
        existing.rows.push(herb);
      } else {
        buckets.set(key, { label, order, rows: [herb] });
      }
    };
    for (const herb of sortedHerbs) {
      if (herbGroupBy === 'rarity') {
        pushRow(herb.rarity, herb.rarity, MATERIAL_RARITY_ORDER[herb.rarity] ?? 9, herb);
      } else if (herbGroupBy === 'primarySkill') {
        const isMulti = herb.primarySkill.toLowerCase().includes('meerdere');
        pushRow(herb.primarySkill, herb.primarySkill, isMulti ? 2 : 1, herb);
      } else if (herbGroupBy === 'swapRule') {
        if (herb.replacesInspirationAt) {
          pushRow(
            `swap-${herb.replacesInspirationAt}`,
            `${herb.replacesInspirationAt}:1 Insp swap`,
            herb.replacesInspirationAt,
            herb
          );
        } else {
          pushRow('swap-none', 'No swap rule', 999, herb);
        }
      }
    }
    return Array.from(buckets.entries())
      .sort(([, a], [, b]) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label, 'nl', { sensitivity: 'base' });
      })
      .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
  }, [sortedHerbs, herbGroupBy]);

  const selectedHerb = useMemo(
    () => herbs.find((h) => h.name === selectedHerbName) ?? null,
    [herbs, selectedHerbName]
  );

  const selectedHerbRecipes = useMemo(
    () => (selectedHerb ? recipesByHerb[selectedHerb.name] ?? [] : []),
    [selectedHerb, recipesByHerb]
  );

  const selectedRecipe = useMemo(
    () => alchemyRecipes.find((r) => r.id === selectedRecipeId) ?? null,
    [alchemyRecipes, selectedRecipeId]
  );
  const linkedRecipeSkill = useMemo(
    () =>
      linkedRecipeSkillId
        ? skills.find((s) => s.id === linkedRecipeSkillId) ?? null
        : null,
    [linkedRecipeSkillId, skills]
  );

  useEffect(() => {
    if (!selectedHerbName) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedHerbName(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedHerbName]);

  useEffect(() => {
    if (!selectedRecipeId && !linkedRecipeSkillId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (alchemyModal || proposingTarget) return;
        if (linkedRecipeSkillId) {
          setLinkedRecipeSkillId(null);
        } else {
          setSelectedRecipeId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRecipeId, linkedRecipeSkillId, alchemyModal, proposingTarget]);

  const craftBooks = useMemo(() => {
    const names = Array.from(new Set(craftingRecipes.map((r) => parseCraftBook(r.requiredSkill))));
    return names;
  }, [craftingRecipes]);

  const materialBooks = useMemo(() => {
    return Array.from(new Set(craftingMaterials.map((m) => parseCraftBook(m.requiredSkill))));
  }, [craftingMaterials]);

  const recipesByMaterial = useMemo(() => {
    const map: Record<string, MundaneCraftRecipe[]> = {};
    for (const mat of craftingMaterials) {
      map[mat.name] = craftingRecipes.filter(
        (rec) =>
          recipeUsesMaterial(rec.cost, mat.name, craftingMaterials) ||
          rec.requiredSkill === mat.requiredSkill
      );
    }
    return map;
  }, [craftingMaterials, craftingRecipes]);

  const filteredCraftMaterials = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    return craftingMaterials.filter((mat) => {
      const book = parseCraftBook(mat.requiredSkill);
      const tier = parseCraftTier(mat.requiredSkill);
      const nameEn = getMaterialNameEn(mat.name) ?? '';
      if (materialBook !== 'All' && book !== materialBook) return false;
      if (materialTier !== 'All' && !tier.split('/').includes(materialTier)) return false;
      if (!q) return true;
      return (
        mat.name.toLowerCase().includes(q) ||
        nameEn.toLowerCase().includes(q) ||
        (mat.rarity?.toLowerCase().includes(q) ?? false) ||
        mat.requiredSkill.toLowerCase().includes(q) ||
        book.toLowerCase().includes(q) ||
        getBookEn(book).toLowerCase().includes(q)
      );
    });
  }, [craftingMaterials, materialSearch, materialBook, materialTier]);

  const sortedCraftMaterials = useMemo(() => {
    if (!materialSort) return filteredCraftMaterials;
    const { key, direction } = materialSort;
    const dir = direction === 'asc' ? 1 : -1;
    return [...filteredCraftMaterials].sort((a, b) => {
      let cmp = 0;
      if (key === 'name') {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      } else if (key === 'rarity') {
        const rankA = a.rarity ? (MATERIAL_RARITY_ORDER[a.rarity] ?? 4) : 4;
        const rankB = b.rarity ? (MATERIAL_RARITY_ORDER[b.rarity] ?? 4) : 4;
        cmp = rankA - rankB;
      } else if (key === 'skill') {
        const skillA = a.skillId
          ? skills.find((s) => s.id === a.skillId)?.nameNl ?? a.requiredSkill
          : a.requiredSkill;
        const skillB = b.skillId
          ? skills.find((s) => s.id === b.skillId)?.nameNl ?? b.requiredSkill
          : b.requiredSkill;
        cmp = skillA.localeCompare(skillB, 'nl', { sensitivity: 'base' });
      } else if (key === 'inspirationCost') {
        cmp = a.inspirationCost - b.inspirationCost;
      } else if (key === 'imbueCap') {
        cmp = a.imbueCap - b.imbueCap;
      } else if (key === 'recipeCount') {
        cmp =
          (recipesByMaterial[a.name]?.length ?? 0) -
          (recipesByMaterial[b.name]?.length ?? 0);
      }
      if (cmp === 0) {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      }
      return cmp * dir;
    });
  }, [filteredCraftMaterials, materialSort, recipesByMaterial, skills]);

  const groupedCraftMaterials = useMemo(() => {
    if (materialGroupBy === 'none') return null;
    const buckets = new Map<string, { label: string; order: number; rows: CraftingMaterial[] }>();
    const pushRow = (key: string, label: string, order: number, mat: CraftingMaterial) => {
      const existing = buckets.get(key);
      if (existing) {
        existing.rows.push(mat);
      } else {
        buckets.set(key, { label, order, rows: [mat] });
      }
    };
    for (const mat of sortedCraftMaterials) {
      if (materialGroupBy === 'rarity') {
        const key = mat.rarity ?? 'Unranked';
        const label = mat.rarity ?? 'Universal / Unranked';
        const order = mat.rarity ? (MATERIAL_RARITY_ORDER[mat.rarity] ?? 9) : 9;
        pushRow(key, label, order, mat);
      } else if (materialGroupBy === 'skill') {
        const book = parseCraftBook(mat.requiredSkill);
        const order = isUniversalMaterial(mat.requiredSkill) ? 2 : 1;
        pushRow(book, book, order, mat);
      } else if (materialGroupBy === 'tier') {
        const tier = parseCraftTier(mat.requiredSkill);
        if (tier.includes('A') && !tier.includes('B') && !tier.includes('C')) {
          pushRow('A', 'Tier A · Common', 1, mat);
        } else if (tier.includes('B') && !tier.includes('A') && !tier.includes('C')) {
          pushRow('B', 'Tier B · Scarce', 2, mat);
        } else if (tier.includes('C') && !tier.includes('A') && !tier.includes('B')) {
          pushRow('C', 'Tier C · Rare', 3, mat);
        } else {
          pushRow('All', 'All / Universal', 4, mat);
        }
      }
    }
    return Array.from(buckets.entries())
      .sort(([, a], [, b]) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label, 'nl', { sensitivity: 'base' });
      })
      .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
  }, [sortedCraftMaterials, materialGroupBy]);

  const masterCraftEntries = useMemo(() => {
    return Object.entries(masterCraftItems)
      .filter(([, qty]) => qty > 0)
      .map(([name, qty]) => {
        const material = craftingMaterials.find((m) => m.name === name);
        return material ? { material, qty } : null;
      })
      .filter(
        (entry): entry is { material: CraftingMaterial; qty: number } =>
          entry !== null
      );
  }, [craftingMaterials, masterCraftItems]);

  const lockedCraftBook = useMemo(() => {
    const firstBookEntry = masterCraftEntries.find(
      ({ material }) => !isUniversalMaterial(material.requiredSkill)
    );
    return firstBookEntry ? parseCraftBook(firstBookEntry.material.requiredSkill) : null;
  }, [masterCraftEntries]);

  const allowedCalcMaterials = useMemo(() => {
    if (!lockedCraftBook) return craftingMaterials;
    return craftingMaterials.filter(
      (mat) =>
        isUniversalMaterial(mat.requiredSkill) ||
        parseCraftBook(mat.requiredSkill) === lockedCraftBook
    );
  }, [craftingMaterials, lockedCraftBook]);

  useEffect(() => {
    if (
      allowedCalcMaterials.length > 0 &&
      !allowedCalcMaterials.some((m) => m.name === calcMaterialName)
    ) {
      setCalcMaterialName(allowedCalcMaterials[0].name);
    }
  }, [allowedCalcMaterials, calcMaterialName]);

  const masterCraftTotals = useMemo(() => {
    let rawInsp = 0;
    let totalCap = 0;
    let physicalMaterialCount = 0;
    let creativityUnits = 0;

    for (const { material, qty } of masterCraftEntries) {
      rawInsp += material.inspirationCost * qty;
      totalCap += material.imbueCap * qty;
      if (material.name === 'Extra Creativiteit') {
        creativityUnits += qty;
      } else {
        physicalMaterialCount += qty;
      }
    }

    return {
      rawInsp,
      roundedInsp: Math.ceil(rawInsp),
      totalCap,
      physicalMaterialCount,
      creativityUnits,
      creativityOnly: creativityUnits > 0 && physicalMaterialCount === 0,
    };
  }, [masterCraftEntries]);

  const addMasterCraftMaterial = () => {
    const qtyToAdd = Math.max(1, Math.floor(calcMaterialQty || 1));
    const mat = craftingMaterials.find((m) => m.name === calcMaterialName);
    if (!mat) return;
    if (
      lockedCraftBook &&
      !isUniversalMaterial(mat.requiredSkill) &&
      parseCraftBook(mat.requiredSkill) !== lockedCraftBook
    ) {
      return;
    }
    setMasterCraftItems((prev) => ({
      ...prev,
      [mat.name]: (prev[mat.name] ?? 0) + qtyToAdd,
    }));
    setCalcMaterialQty(1);
  };

  const adjustMasterCraftQty = (name: string, delta: number) => {
    setMasterCraftItems((prev) => {
      const next = (prev[name] ?? 0) + delta;
      if (next <= 0) {
        const updated = { ...prev };
        delete updated[name];
        return updated;
      }
      return { ...prev, [name]: next };
    });
  };

  const filteredCraftRecipes = useMemo(() => {
    const q = craftRecipeSearch.trim().toLowerCase();
    return craftingRecipes.filter((rec) => {
      const book = parseCraftBook(rec.requiredSkill);
      const tier = parseCraftTier(rec.requiredSkill);
      if (craftRecipeBook !== 'All' && book !== craftRecipeBook) return false;
      if (craftRecipeTier !== 'All' && !tier.split('/').includes(craftRecipeTier)) return false;
      if (!q) return true;
      return (
        rec.name.toLowerCase().includes(q) ||
        rec.requiredSkill.toLowerCase().includes(q) ||
        getSkillEn(rec.requiredSkill).toLowerCase().includes(q) ||
        book.toLowerCase().includes(q) ||
        getBookEn(book).toLowerCase().includes(q) ||
        rec.cost.toLowerCase().includes(q) ||
        rec.effectNl.toLowerCase().includes(q) ||
        rec.effectEn.toLowerCase().includes(q)
      );
    });
  }, [craftingRecipes, craftRecipeSearch, craftRecipeBook, craftRecipeTier]);

  const sortedCraftRecipes = useMemo(() => {
    if (!craftRecipeSort) return filteredCraftRecipes;
    const { key, direction } = craftRecipeSort;
    const dir = direction === 'asc' ? 1 : -1;
    return [...filteredCraftRecipes].sort((a, b) => {
      if (key === 'insp') {
        const na = parseInspSortNumber(a.cost);
        const nb = parseInspSortNumber(b.cost);
        if (na === null && nb === null) {
          return a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
        }
        if (na === null) return 1;
        if (nb === null) return -1;
        if (na !== nb) return (na - nb) * dir;
        return a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      }
      if (key === 'materials') {
        const ma = parseCraftMaterials(a.cost);
        const mb = parseCraftMaterials(b.cost);
        const aEmpty = ma === '—';
        const bEmpty = mb === '—';
        if (aEmpty && bEmpty) {
          return a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
        }
        if (aEmpty) return 1;
        if (bEmpty) return -1;
        const cmp = ma.localeCompare(mb, 'nl', { sensitivity: 'base' });
        return (cmp !== 0 ? cmp : a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' })) * dir;
      }
      let cmp = 0;
      if (key === 'name') {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      } else if (key === 'skill') {
        const sa = a.skillId
          ? skills.find((s) => s.id === a.skillId)?.nameNl ?? a.requiredSkill
          : a.requiredSkill;
        const sb = b.skillId
          ? skills.find((s) => s.id === b.skillId)?.nameNl ?? b.requiredSkill
          : b.requiredSkill;
        cmp = sa.localeCompare(sb, 'nl', { sensitivity: 'base' });
      } else if (key === 'effect') {
        cmp = a.effectNl.localeCompare(b.effectNl, 'nl', { sensitivity: 'base' });
      }
      if (cmp === 0) {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      }
      return cmp * dir;
    });
  }, [filteredCraftRecipes, craftRecipeSort, skills]);

  const groupedCraftRecipes = useMemo(() => {
    if (craftRecipeGroupBy === 'none') return null;
    const buckets = new Map<string, { label: string; order: number; rows: MundaneCraftRecipe[] }>();
    const pushRow = (key: string, label: string, order: number, rec: MundaneCraftRecipe) => {
      const existing = buckets.get(key);
      if (existing) {
        existing.rows.push(rec);
      } else {
        buckets.set(key, { label, order, rows: [rec] });
      }
    };
    for (const rec of sortedCraftRecipes) {
      if (craftRecipeGroupBy === 'skill') {
        const book = parseCraftBook(rec.requiredSkill);
        pushRow(book, book, 1, rec);
      } else if (craftRecipeGroupBy === 'tier') {
        const tier = parseCraftTier(rec.requiredSkill);
        if (tier.includes('A') && !tier.includes('B') && !tier.includes('C')) {
          pushRow('A', 'Tier A', 1, rec);
        } else if (tier.includes('B') && !tier.includes('A') && !tier.includes('C')) {
          pushRow('B', 'Tier B', 2, rec);
        } else if (tier.includes('C') && !tier.includes('A') && !tier.includes('B')) {
          pushRow('C', 'Tier C', 3, rec);
        } else {
          pushRow('Other', 'Multi-tier / Other', 4, rec);
        }
      } else if (craftRecipeGroupBy === 'costType') {
        const usesMaterials = parseCraftMaterials(rec.cost) !== '—';
        if (usesMaterials) {
          pushRow('materials', 'Material-based', 1, rec);
        } else {
          pushRow('insp', 'Inspiration only', 2, rec);
        }
      }
    }
    return Array.from(buckets.entries())
      .sort(([, a], [, b]) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label, 'nl', { sensitivity: 'base' });
      })
      .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
  }, [sortedCraftRecipes, craftRecipeGroupBy]);

  const selectedMaterial = useMemo(
    () => craftingMaterials.find((m) => m.name === selectedMaterialName) ?? null,
    [craftingMaterials, selectedMaterialName]
  );

  const linkedMaterialSkill = useMemo(
    () =>
      linkedMaterialSkillId
        ? skills.find((s) => s.id === linkedMaterialSkillId) ?? null
        : null,
    [linkedMaterialSkillId, skills]
  );

  const selectedMundaneRecipe = useMemo(
    () => craftingRecipes.find((r) => r.id === selectedMundaneRecipeId) ?? null,
    [craftingRecipes, selectedMundaneRecipeId]
  );

  const linkedMundaneSkill = useMemo(
    () =>
      linkedMundaneSkillId
        ? skills.find((s) => s.id === linkedMundaneSkillId) ?? null
        : null,
    [linkedMundaneSkillId, skills]
  );

  const selectedMaterialRecipes = useMemo(
    () => (selectedMaterial ? recipesByMaterial[selectedMaterial.name] ?? [] : []),
    [selectedMaterial, recipesByMaterial]
  );

  const selectedMaterialProposedRecipes = useMemo(() => {
    if (!selectedMaterial) return [];
    return inspectableItems.filter(
      (item) =>
        (item.status === 'Draft' || item.status === 'Under Review' || item.status === 'Approved') &&
        findLinkedMaterialsForRuleItem(item).some((m) => m.name === selectedMaterial.name)
    );
  }, [selectedMaterial, inspectableItems]);

  const filteredImbues = useMemo(() => {
    const q = imbueSearch.trim().toLowerCase();
    return standardImbues.filter((ins) => {
      if (imbueTypeFilter !== 'All' && ins.type !== imbueTypeFilter) return false;
      if (!q) return true;
      return (
        ins.name.toLowerCase().includes(q) ||
        ins.nameEn.toLowerCase().includes(q) ||
        ins.costText.toLowerCase().includes(q) ||
        ins.effectNl.toLowerCase().includes(q) ||
        ins.effectEn.toLowerCase().includes(q) ||
        ins.requirementsNl.toLowerCase().includes(q) ||
        ins.requirementsEn.toLowerCase().includes(q)
      );
    });
  }, [standardImbues, imbueSearch, imbueTypeFilter]);

  const filteredCustomImbues = useMemo(() => {
    if (!isCommitteeUser) return [];
    const q = imbueSearch.trim().toLowerCase();
    return customImbues.filter((ins) => {
      if (imbueTypeFilter !== 'All' && ins.type !== imbueTypeFilter) return false;
      if (!q) return true;
      return (
        ins.name.toLowerCase().includes(q) ||
        ins.nameEn.toLowerCase().includes(q) ||
        ins.costText.toLowerCase().includes(q) ||
        ins.effectNl.toLowerCase().includes(q) ||
        ins.effectEn.toLowerCase().includes(q) ||
        ins.requirementsNl.toLowerCase().includes(q) ||
        ins.requirementsEn.toLowerCase().includes(q)
      );
    });
  }, [isCommitteeUser, customImbues, imbueSearch, imbueTypeFilter]);

  const selectedImbue = useMemo(() => {
    const pool = isCommitteeUser
      ? [...standardImbues, ...customImbues]
      : standardImbues;
    return (
      pool.find((ins) => ins.itemId === selectedImbueName || ins.name === selectedImbueName) ??
      null
    );
  }, [selectedImbueName, isCommitteeUser, standardImbues, customImbues]);

  const selectedImbueLinkedCall = useMemo(() => {
    if (!selectedImbue?.callId) return null;
    return combatCalls.find((c) => c.itemId === selectedImbue.callId) ?? null;
  }, [selectedImbue, combatCalls]);

  const selectedImbueLinkedGroupDef = useMemo(() => {
    if (!selectedImbue?.categoryGroupDefId) return null;
    return (
      imbueDefsEntries.find((d) => d.id === selectedImbue.categoryGroupDefId) ??
      null
    );
  }, [selectedImbue, imbueDefsEntries]);

  const selectedImbueProposal = useMemo(() => {
    if (!selectedImbue) return null;
    const match = findSpecificRuleItem(selectedImbue.name, inspectableItems, undefined, 'imbue');
    if (match && (match.status === 'Draft' || match.status === 'Under Review')) {
      return match;
    }
    return null;
  }, [selectedImbue, inspectableItems]);

  const proposedNewStandardImbues = useMemo(() => {
    return inspectableItems.filter(
      (i) =>
        (i.status === 'Draft' || i.status === 'Under Review' || i.status === 'Approved') &&
        (i.code.toUpperCase().startsWith('VA-IMB-NEW-') ||
          i.tags.some((t) => t.toLowerCase() === 'new imbue'))
    );
  }, [inspectableItems]);

  const proposedCustomImbues = useMemo(() => {
    if (!isCommitteeUser) return [];
    const existingCustomCodes = new Set(
      customImbues.map((ins) => buildImbueCode(ins.name, { isCustom: true }))
    );
    return inspectableItems.filter((i) => {
      if (i.status !== 'Draft' && i.status !== 'Under Review' && i.status !== 'Approved') {
        return false;
      }
      const codeUpper = i.code.toUpperCase();
      const isCustom =
        codeUpper.startsWith('VA-IMB-CUST-') ||
        i.tags.some(
          (t) =>
            t.toLowerCase() === 'custom imbue' ||
            t.toLowerCase() === 'custom imbue inscriptions'
        );
      if (!isCustom) return false;
      const baseCode = codeUpper.endsWith('-DEL') ? codeUpper.slice(0, -4) : codeUpper;
      if (existingCustomCodes.has(baseCode)) return false;
      const matchesExistingRow = customImbues.some(
        (ins) =>
          Boolean(findSpecificRuleItem(ins.name, [i], undefined, 'imbue'))
      );
      return !matchesExistingRow;
    });
  }, [isCommitteeUser, customImbues, inspectableItems]);

  useEffect(() => {
    if (
      !selectedMaterialName &&
      !linkedMaterialSkillId &&
      !selectedMundaneRecipeId &&
      !linkedMundaneSkillId &&
      !selectedImbueName &&
      !craftingModal &&
      !imbueModal &&
      !alchemyModal
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (craftingModal) {
          setCraftingModal(null);
        } else if (imbueModal) {
          setImbueModal(null);
        } else if (alchemyModal) {
          setAlchemyModal(null);
        } else if (proposingTarget) {
          return;
        } else if (linkedMaterialSkillId) {
          setLinkedMaterialSkillId(null);
        } else if (linkedMundaneSkillId) {
          setLinkedMundaneSkillId(null);
        } else if (selectedMaterialName) {
          setSelectedMaterialName(null);
        } else if (selectedMundaneRecipeId) {
          setSelectedMundaneRecipeId(null);
        } else if (selectedImbueName) {
          setSelectedImbueName(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedMaterialName,
    linkedMaterialSkillId,
    selectedMundaneRecipeId,
    linkedMundaneSkillId,
    selectedImbueName,
    craftingModal,
    imbueModal,
    alchemyModal,
    proposingTarget,
  ]);

  const filteredCalls = useMemo(() => {
    const q = callSearch.trim().toLowerCase();
    return combatCalls.filter((c) => {
      if (callType !== 'All' && c.type !== callType) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.descriptionNl.toLowerCase().includes(q) ||
        c.descriptionEn.toLowerCase().includes(q)
      );
    });
  }, [combatCalls, callSearch, callType]);

  const callsRuleItem = useMemo(() => {
    return items.find((i) => i.code === 'VA-CORE-04') ?? items.find((i) => i.category === 'Spelregels') ?? items[0];
  }, [items]);

  const filteredRecipes = useMemo(() => {
    const q = alchemySearch.trim().toLowerCase();
    return alchemyRecipes.filter((r) => {
      if (alchemyBook !== 'All' && r.skill !== alchemyBook) return false;
      if (alchemyTier !== 'All' && r.tier !== alchemyTier) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.skill.toLowerCase().includes(q) ||
        getBookEn(r.skill).toLowerCase().includes(q) ||
        r.herbs.some((h) => h.toLowerCase().includes(q)) ||
        r.effectNl.toLowerCase().includes(q) ||
        r.effectEn.toLowerCase().includes(q)
      );
    });
  }, [alchemyRecipes, alchemySearch, alchemyBook, alchemyTier]);

  const sortedAlchemyRecipes = useMemo(() => {
    if (!alchemyRecipeSort) return filteredRecipes;
    const { key, direction } = alchemyRecipeSort;
    const dir = direction === 'asc' ? 1 : -1;
    return [...filteredRecipes].sort((a, b) => {
      if (key === 'herbs') {
        const ha = a.herbs.join(', ');
        const hb = b.herbs.join(', ');
        const aEmpty = !ha;
        const bEmpty = !hb;
        if (aEmpty && bEmpty) {
          return a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
        }
        if (aEmpty) return 1;
        if (bEmpty) return -1;
        const cmp = ha.localeCompare(hb, 'nl', { sensitivity: 'base' });
        return (cmp !== 0 ? cmp : a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' })) * dir;
      }
      let cmp = 0;
      if (key === 'name') {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      } else if (key === 'skill') {
        const sa = skills.find((s) => s.id === a.skillId)?.nameNl ?? a.skill;
        const sb = skills.find((s) => s.id === b.skillId)?.nameNl ?? b.skill;
        cmp = sa.localeCompare(sb, 'nl', { sensitivity: 'base' });
      } else if (key === 'inspiration') {
        cmp = a.inspiration - b.inspiration;
      } else if (key === 'effect') {
        cmp = a.effectNl.localeCompare(b.effectNl, 'nl', { sensitivity: 'base' });
      }
      if (cmp === 0) {
        cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
      }
      return cmp * dir;
    });
  }, [filteredRecipes, alchemyRecipeSort, skills]);

  const groupedAlchemyRecipes = useMemo(() => {
    if (alchemyRecipeGroupBy === 'none') return null;
    const buckets = new Map<string, { label: string; order: number; rows: AlchemyRecipe[] }>();
    const pushRow = (key: string, label: string, order: number, rec: AlchemyRecipe) => {
      const existing = buckets.get(key);
      if (existing) {
        existing.rows.push(rec);
      } else {
        buckets.set(key, { label, order, rows: [rec] });
      }
    };
    for (const rec of sortedAlchemyRecipes) {
      if (alchemyRecipeGroupBy === 'skill') {
        pushRow(rec.skill, rec.skill, 1, rec);
      } else if (alchemyRecipeGroupBy === 'tier') {
        if (rec.tier === 'A') pushRow('A', 'Tier A (Basic)', 1, rec);
        else if (rec.tier === 'B') pushRow('B', 'Tier B (Basic)', 2, rec);
        else pushRow('C', 'Tier C (Extra)', 3, rec);
      } else if (alchemyRecipeGroupBy === 'herbUsage') {
        if (rec.herbs.length > 0) pushRow('herbs', 'Herb-based', 1, rec);
        else pushRow('insp', 'Inspiration only', 2, rec);
      }
    }
    return Array.from(buckets.entries())
      .sort(([, a], [, b]) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label, 'nl', { sensitivity: 'base' });
      })
      .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
  }, [sortedAlchemyRecipes, alchemyRecipeGroupBy]);

  // Armour calculations
  const rawAp =
    ARMOUR_POINTS[headTier].head +
    ARMOUR_POINTS[torsoTier].torso +
    ARMOUR_POINTS[armsTier].arms +
    ARMOUR_POINTS[legsTier].legs;
  const basePhysicalAp = Math.floor(rawAp);
  const effectiveExtraAp = Math.min(bonusAp, 3, basePhysicalAp);
  const totalAp = Math.min(11, basePhysicalAp + effectiveExtraAp);
  const paladinAllowance = paladinRank === 0 ? 0 : 4 + (paladinRank - 1) * 2;
  const matchedCastingRow =
    ARMOUR_CASTING_MATRIX.find((row) => row.ap === basePhysicalAp) ?? null;
  const standardMaxSpellLimit: SpellLimitCell = matchedCastingRow
    ? matchedCastingRow.limits[armourCastingRank]
    : '-';
  const paladinOverridesCasting =
    paladinRank > 0 && basePhysicalAp <= paladinAllowance;

  const activeGroup =
    SUB_TAB_GROUPS.find((group) =>
      group.items.some(
        (item) =>
          item.id === subTab ||
          item.children?.some((child) => child.id === subTab)
      )
    ) ?? SUB_TAB_GROUPS[0];

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-[#EBE6DF] pb-6 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#800020]">
            Reference &amp; Rules
          </p>
          <h1 className="font-serif text-4xl font-bold text-[#1C1917]">
            Rules &amp; Tools
          </h1>
          <p className="text-sm text-[#6B6560]">
            Browse bilingual ruleset entries, verify mechanics, and propose or edit rulings.
          </p>
        </div>

        {canPropose && (
          <button
            type="button"
            onClick={onOpenSuggest}
            className="inline-flex items-center justify-center gap-2 self-start rounded-sm bg-[#800020] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#650016] sm:self-auto"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Suggest New Rule</span>
          </button>
        )}
      </div>

      {/* Grouped Category Navigation + Active Content */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
        {/* Mobile & Tablet Grouped Selector */}
        <div className="lg:hidden">
          <label
            htmlFor="rules-section-select"
            className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#6B6560]"
          >
            <span>Section</span>
            <span className="text-[#800020]">{activeGroup.title}</span>
          </label>
          <div className="relative">
            <select
              id="rules-section-select"
              value={subTab}
              onChange={(e) => setSubTab(e.target.value as RulesSubTab)}
              className="min-h-[44px] w-full appearance-none rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3.5 pr-10 text-sm font-medium text-[#1C1917] transition-colors focus:border-[#800020] focus:bg-white focus:outline-none"
            >
              {SUB_TAB_GROUPS.map((group) => {
                const visibleOptions = group.items.flatMap(({ id, label, children }) =>
                  children && children.length > 0
                    ? children
                        .filter((child) => canViewTab(child.id))
                        .map((child) => ({ id: child.id, label: `${label} — ${child.label}` }))
                    : canViewTab(id)
                      ? [{ id, label }]
                      : []
                );
                if (visibleOptions.length === 0) return null;
                return (
                  <optgroup key={group.title} label={group.title}>
                    {visibleOptions.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6560]" />
          </div>
        </div>

        {/* Desktop Grouped Sidebar Navigation */}
        <nav
          aria-label="Rules and calculators sections"
          className="hidden w-60 shrink-0 lg:sticky lg:top-20 lg:block lg:border-r lg:border-[#EBE6DF] lg:pr-6"
        >
          <div className="space-y-6">
            {SUB_TAB_GROUPS.map((group) => {
              const visibleGroupItems = group.items.filter(({ id, children }) =>
                children && children.length > 0
                  ? children.some((child) => canViewTab(child.id))
                  : canViewTab(id)
              );
              if (visibleGroupItems.length === 0) return null;

              return (
              <div key={group.title} className="space-y-1.5">
                <div className="flex items-baseline gap-2 px-3 pb-1">
                  <span className="font-mono text-[10px] text-[#8C847B]">
                    {group.index}
                  </span>
                  <h2 className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                    {group.title}
                  </h2>
                </div>
                <ul className="space-y-0.5">
                  {visibleGroupItems.map(({ id, label, icon: Icon, children }) => {
                    const visibleChildren = children?.filter((child) => canViewTab(child.id));
                    const hasChildren = Boolean(visibleChildren && visibleChildren.length > 0);
                    const isChildActive = Boolean(
                      visibleChildren?.some((child) => child.id === subTab)
                    );
                    const isActive = subTab === id || isChildActive;
                    const isExpanded = Boolean(expandedMenus[id]);

                    return (
                      <li key={id} className="space-y-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (hasChildren && visibleChildren) {
                              const nextOpen = !isExpanded;
                              setExpandedMenus((prev) => ({
                                ...prev,
                                [id]: nextOpen,
                              }));
                              if (nextOpen && !isChildActive && subTab !== id) {
                                setSubTab(visibleChildren[0].id);
                              }
                            } else {
                              setSubTab(id);
                            }
                          }}
                          aria-expanded={hasChildren ? isExpanded : undefined}
                          aria-current={subTab === id ? 'page' : undefined}
                          className={`group flex min-h-[40px] w-full items-center justify-between gap-2 rounded-sm px-3 py-2 text-left text-sm transition-colors ${
                            isActive
                              ? hasChildren
                                ? 'font-medium text-[#800020]'
                                : 'bg-[#800020]/[0.07] font-medium text-[#800020]'
                              : 'text-[#44403C] hover:bg-[#FAF9F7] hover:text-[#1C1917]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={`h-4 w-4 shrink-0 transition-colors ${
                                isActive
                                  ? 'text-[#800020]'
                                  : 'text-[#8C847B] group-hover:text-[#44403C]'
                              }`}
                            />
                            <span className="truncate whitespace-nowrap">{label}</span>
                          </span>
                          {hasChildren ? (
                            <ChevronDown
                              className={`h-3.5 w-3.5 shrink-0 text-[#8C847B] transition-transform ${
                                isExpanded ? 'rotate-180 text-[#800020]/70' : ''
                              }`}
                            />
                          ) : (
                            isActive && (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#800020]/70" />
                            )
                          )}
                        </button>

                        {hasChildren && isExpanded && visibleChildren && (
                          <ul className="space-y-0.5 pl-6">
                            {visibleChildren.map((child) => {
                              const childActive =
                                subTab === child.id ||
                                (subTab === id && child.id === visibleChildren[0]?.id);
                              return (
                                <li key={child.id}>
                                  <button
                                    type="button"
                                    onClick={() => setSubTab(child.id)}
                                    aria-current={childActive ? 'page' : undefined}
                                    className={`flex min-h-[34px] w-full items-center justify-between gap-2 rounded-sm px-3 py-1.5 text-left text-[13px] transition-colors ${
                                      childActive
                                        ? 'bg-[#800020]/[0.07] font-medium text-[#800020]'
                                        : 'text-[#6B6560] hover:bg-[#FAF9F7] hover:text-[#1C1917]'
                                    }`}
                                  >
                                    <span className="truncate whitespace-nowrap">
                                      {child.label}
                                    </span>
                                    {childActive && (
                                      <ChevronRight className="h-3 w-3 shrink-0 text-[#800020]/70" />
                                    )}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
              );
            })}
          </div>
        </nav>

        {/* Active Section Content */}
        <div className="min-w-0 flex-1 space-y-6">

      {!canViewTab(subTab) && (
        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-12 text-center">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#800020]">
            Restricted Section
          </p>
          <h3 className="mt-2 font-serif text-xl font-semibold text-[#1C1917]">
            Role Access Required
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-[#6B6560]">
            {(() => {
              const allowed = getAllowedRolesForSubcategory(subTab, subcategoryAccessRules);
              if (allowed.length === 0) {
                return 'Your current roles do not grant access to this section.';
              }
              return `This section is accessible to: ${allowed.join(', ')}.`;
            })()}
          </p>
        </div>
      )}

      {canViewTab(subTab) && (<>
      {/* Skills: Skill Points (block-based composer & proposals) */}
      {(subTab === 'skills' || subTab === 'skills-points') && (
        <SkillPointsSection
          pageSlug="skills-points"
          currentUser={currentUser}
          roleDefinitions={roleDefinitions}
          inspectableItems={inspectableItems}
          contentPages={contentPages}
          contentBlocks={contentBlocks}
          onCreateItem={onCreateItem}
          onOpenProposal={(ruleId) => setSelectedRuleId(ruleId)}
        />
      )}

      {/* Imbues: How to... (uses same reusable content page template as Skill Points) */}
      {(subTab === 'imbues' || subTab === 'imbues-howto') && (
        <SkillPointsSection
          pageSlug="imbues-howto"
          currentUser={currentUser}
          roleDefinitions={roleDefinitions}
          inspectableItems={inspectableItems}
          contentPages={contentPages}
          contentBlocks={contentBlocks}
          onCreateItem={onCreateItem}
          onOpenProposal={(ruleId) => setSelectedRuleId(ruleId)}
        />
      )}

      {/* Skills: Basic & Extra */}
      {subTab === 'skills-basic' && (
        <SkillsSection
          category="basic"
          currentUser={currentUser}
          canPropose={canPropose}
          inspectableItems={inspectableItems}
          skills={skills}
          spellDefinitions={spellDefsEntries}
          spellTechniques={spellTechniques}
          alchemyRecipes={alchemyRecipes}
          craftingMaterials={craftingMaterials}
          craftingRecipes={craftingRecipes}
          onCreateItem={onCreateItem}
          onOpenProposal={(ruleId) => setSelectedRuleId(ruleId)}
        />
      )}
      {subTab === 'skills-extra' && (
        <SkillsSection
          category="extra"
          currentUser={currentUser}
          canPropose={canPropose}
          inspectableItems={inspectableItems}
          skills={skills}
          spellDefinitions={spellDefsEntries}
          spellTechniques={spellTechniques}
          alchemyRecipes={alchemyRecipes}
          craftingMaterials={craftingMaterials}
          craftingRecipes={craftingRecipes}
          onCreateItem={onCreateItem}
          onOpenProposal={(ruleId) => setSelectedRuleId(ruleId)}
        />
      )}

      {/* General Definitions, Skills Definitions & Spells & Techniques (Spell Casting & Definitions) compact tables */}
      {(subTab === 'general' ||
        subTab === 'general-definitions' ||
        subTab === 'skills-definitions' ||
        subTab === 'spells' ||
        subTab === 'spells-types' ||
        subTab === 'spells-definitions' ||
        subTab === 'imbues-definitions') && (() => {
        const isGeneralDefinitions =
          subTab === 'general' || subTab === 'general-definitions';
        const isSkillDefinitions = subTab === 'skills-definitions';
        const isSpellDefinitions = subTab === 'spells-definitions';
        const isImbueDefinitions = subTab === 'imbues-definitions';
        const isDefinitions =
          isGeneralDefinitions ||
          isSkillDefinitions ||
          isSpellDefinitions ||
          isImbueDefinitions;
        const activePageSlug = isGeneralDefinitions
          ? 'general-definitions'
          : isSkillDefinitions
          ? 'skills-definitions'
          : isImbueDefinitions
          ? 'imbues-definitions'
          : isSpellDefinitions
          ? 'spells-definitions'
          : 'spells-types';
        const pageMeta = definitionPages?.find((p) => p.slug === activePageSlug) ?? null;
        const sectionCategoryLabel = isGeneralDefinitions
          ? 'General'
          : isSkillDefinitions
          ? 'Skills'
          : isImbueDefinitions
          ? 'Imbues'
          : 'Spells & Techniques';
        const sectionRuleCategory: RuleCategory =
          pageMeta?.categorySlug ??
          (isGeneralDefinitions
            ? 'Spelregels'
            : isSkillDefinitions
            ? 'Vaardigheden'
            : isImbueDefinitions
            ? 'Ambacht & Imbues'
            : 'Spreuken & Technieken');
        const sectionTitle =
          pageMeta?.titleEn || (isDefinitions ? 'Definitions' : 'Spell Casting');
        const sectionSubtitle =
          pageMeta?.subtitleEn ||
          'Select any row for full bilingual text. Click column headers to sort, or right-click for grouping & options.';
        const entries = isGeneralDefinitions
          ? generalDefsEntries
          : isSkillDefinitions
          ? skillDefsEntries
          : isImbueDefinitions
          ? imbueDefsEntries
          : isSpellDefinitions
          ? spellDefsEntries
          : spellTypesEntries;
        const codeBuilder = isGeneralDefinitions
          ? buildGeneralDefinitionCode
          : isSkillDefinitions
          ? buildSkillDefinitionCode
          : isImbueDefinitions
          ? buildImbueDefinitionCode
          : isSpellDefinitions
          ? buildSpellDefinitionCode
          : buildSpellTypeCode;

        const isCommittee = canEdit;
        const spellTypeProposalMap = new Map(
          entries.map((st) => {
            const editCode = codeBuilder(st.name, false, st.ruleCategory);
            const delCode = codeBuilder(st.name, true, st.ruleCategory);
            const match =
              inspectableItems.find((item) => {
                const codeUpper = item.code.toUpperCase();
                return (
                  (codeUpper === editCode || codeUpper === delCode) &&
                  (item.status === 'Under Review' || item.status === 'Draft')
                );
              }) ?? null;
            return [st.id, match];
          })
        );
        const showActionsCol =
          isCommittee || Array.from(spellTypeProposalMap.values()).some(Boolean);

        const ruleCategoryOptions = Array.from(
          new Set(entries.map((entry) => entry.ruleCategory))
        );
        const searchLower = spellRulesSearch.trim().toLowerCase();
        const filteredEntries = entries.filter((st) => {
          if (
            spellRulesCategory !== 'All' &&
            st.ruleCategory !== spellRulesCategory
          ) {
            return false;
          }
          const hasProposal = Boolean(spellTypeProposalMap.get(st.id));
          if (spellRulesProposalFilter === 'WithProposal' && !hasProposal) {
            return false;
          }
          if (spellRulesProposalFilter === 'Standard' && hasProposal) {
            return false;
          }
          if (!searchLower) return true;
          return (
            st.name.toLowerCase().includes(searchLower) ||
            (st.nameEn && st.nameEn.toLowerCase().includes(searchLower)) ||
            st.ruleCategory.toLowerCase().includes(searchLower) ||
            st.summaryNl.toLowerCase().includes(searchLower) ||
            st.summaryEn.toLowerCase().includes(searchLower) ||
            st.descriptionNl.toLowerCase().includes(searchLower) ||
            st.descriptionEn.toLowerCase().includes(searchLower)
          );
        });
        const hasActiveFilters =
          spellRulesSearch.trim().length > 0 ||
          spellRulesCategory !== 'All' ||
          spellRulesProposalFilter !== 'All';

        const sortedEntries = (() => {
          if (!spellRulesSort) return filteredEntries;
          const { key, direction } = spellRulesSort;
          const dir = direction === 'asc' ? 1 : -1;
          return [...filteredEntries].sort((a, b) => {
            let cmp = 0;
            if (key === 'name') {
              cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
            } else if (key === 'ruleCategory') {
              cmp = a.ruleCategory.localeCompare(b.ruleCategory, 'nl', { sensitivity: 'base' });
            } else if (key === 'summary') {
              cmp = a.summaryNl.localeCompare(b.summaryNl, 'nl', { sensitivity: 'base' });
            }
            if (cmp === 0) {
              cmp = a.name.localeCompare(b.name, 'nl', { sensitivity: 'base' });
            }
            return cmp * dir;
          });
        })();

        const groupedEntries = (() => {
          if (spellRulesGroupBy === 'none') return null;
          const buckets = new Map<
            string,
            { label: string; order: number; rows: typeof entries }
          >();
          const pushRow = (
            key: string,
            label: string,
            order: number,
            row: (typeof entries)[number]
          ) => {
            const existing = buckets.get(key);
            if (existing) existing.rows.push(row);
            else buckets.set(key, { label, order, rows: [row] });
          };
          for (const entry of sortedEntries) {
            if (spellRulesGroupBy === 'ruleCategory') {
              pushRow(entry.ruleCategory, entry.ruleCategory, 1, entry);
            } else if (spellRulesGroupBy === 'proposalStatus') {
              const hasProposal = Boolean(spellTypeProposalMap.get(entry.id));
              if (hasProposal) {
                pushRow('with-proposal', 'With active proposal', 1, entry);
              } else {
                pushRow('standard', 'No active proposal', 2, entry);
              }
            }
          }
          return Array.from(buckets.entries())
            .sort(([, a], [, b]) => {
              if (a.order !== b.order) return a.order - b.order;
              return a.label.localeCompare(b.label, 'nl', { sensitivity: 'base' });
            })
            .map(([key, value]) => ({ key, label: value.label, rows: value.rows }));
        })();

        const colSpan = showActionsCol ? 5 : 4;
        const activeSortLabel = spellRulesSort
          ? SPELL_RULE_SORT_COLUMNS.find((c) => c.key === spellRulesSort.key)?.label ?? null
          : null;
        const activeGroupLabel =
          spellRulesGroupBy !== 'none'
            ? SPELL_RULE_GROUP_OPTIONS.find((g) => g.value === spellRulesGroupBy)?.label ?? null
            : null;
        const allGroupsCollapsed =
          Boolean(groupedEntries?.length) &&
          groupedEntries!.every((g) => spellRulesCollapsedGroups.has(g.key));

        const openSpellRulesHeaderMenu = (
          e: React.MouseEvent,
          columnKey: SpellRuleSortKey,
          columnLabel: string
        ) => {
          e.preventDefault();
          e.stopPropagation();
          setSpellRulesHeaderMenu({ x: e.clientX, y: e.clientY, columnKey, columnLabel });
        };

        const handleSetSpellRulesGroup = (next: SpellRuleGroupBy) => {
          setSpellRulesGroupBy(next);
          setSpellRulesCollapsedGroups(new Set());
        };

        const toggleSpellRulesGroupCollapse = (groupKey: string) => {
          setSpellRulesCollapsedGroups((prev) => {
            const next = new Set(prev);
            if (next.has(groupKey)) next.delete(groupKey);
            else next.add(groupKey);
            return next;
          });
        };

        return (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#EBE6DF] pb-5">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#800020]">
                  01 · Core Rules · {sectionCategoryLabel}
                </p>
                <h2 className="mt-1 font-serif text-3xl font-semibold text-[#1C1917]">
                  {sectionTitle}
                </h2>
                <p className="mt-1 text-xs text-[#6B6560]">
                  {sectionSubtitle}
                </p>
              </div>
              {canPropose && (
                <button
                  type="button"
                  onClick={() => {
                    if (isGeneralDefinitions) {
                      setProposingTarget({
                        name: 'New General Definition',
                        descriptionNl: '',
                        descriptionEn: '',
                        sourceType: 'SpellType',
                        category: 'Spelregels',
                        sourceBook: 'General — Definitions V07-Draft',
                        isNew: true,
                      });
                      setPropCode('VA-GENDEF-NEW-ITEM');
                      setPropCodeTouched(false);
                      setPropTitleNl('');
                      setPropTitleEn('');
                      setPropContentNl('');
                      setPropContentEn('');
                      setPropTags('Definitions, General Definition, Spelregels, New Definition');
                    } else if (isSkillDefinitions) {
                      setProposingTarget({
                        name: 'New Skill Definition',
                        descriptionNl: '',
                        descriptionEn: '',
                        sourceType: 'SpellType',
                        category: 'Vaardigheden',
                        sourceBook: 'Skills — Definitions V07-Draft',
                        isNew: true,
                      });
                      setPropCode('VA-SKDEF-NEW-ITEM');
                      setPropCodeTouched(false);
                      setPropTitleNl('');
                      setPropTitleEn('');
                      setPropContentNl('');
                      setPropContentEn('');
                      setPropTags('Definitions, Skill Definition, Vaardigheden, New Definition');
                    } else if (isImbueDefinitions) {
                      setProposingTarget({
                        name: 'New Imbue Definition',
                        descriptionNl: '',
                        descriptionEn: '',
                        sourceType: 'SpellType',
                        category: 'Ambacht & Imbues',
                        sourceBook: 'Imbues — Definitions V07-Draft',
                        isNew: true,
                      });
                      setPropCode('VA-IMBDEF-NEW-ITEM');
                      setPropCodeTouched(false);
                      setPropTitleNl('');
                      setPropTitleEn('');
                      setPropContentNl('');
                      setPropContentEn('');
                      setPropTags('Definitions, Imbue Definition, Ambacht & Imbues, New Definition');
                    } else if (isSpellDefinitions) {
                      setPropDefCategory('Spell Type');
                      setProposingTarget({
                        name: 'New Definition',
                        descriptionNl: '',
                        descriptionEn: '',
                        sourceType: 'SpellType',
                        category: 'Spreuken & Technieken',
                        sourceBook: 'Definitions — Spell Type V07-Draft',
                        isNew: true,
                      });
                      setPropCode('VA-DEF-NEW-ITEM');
                      setPropCodeTouched(false);
                      setPropTitleNl('');
                      setPropTitleEn('');
                      setPropContentNl('');
                      setPropContentEn('');
                      setPropTags('Definitions, Spell Type, Spreuken & Technieken, New Definition');
                    } else {
                      setProposingTarget({
                        name: 'New Spell Casting Rule',
                        descriptionNl: '',
                        descriptionEn: '',
                        sourceType: 'SpellType',
                        category: 'Spreuken & Technieken',
                        sourceBook: 'Spell Casting — General V07-Draft',
                        isNew: true,
                      });
                      setPropCode('VA-SPT-NEW-RULE');
                      setPropCodeTouched(false);
                      setPropTitleNl('');
                      setPropTitleEn('');
                      setPropContentNl('');
                      setPropContentEn('');
                      setPropTags('Spell Casting, General, Spreuken & Technieken, New Rule');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isDefinitions ? 'Propose new Definition' : 'Propose new Item'}</span>
                </button>
              )}
            </div>

            {isSpellDefinitions && (
              <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4 space-y-3">
                <div className="space-y-1">
                  <p className="text-sm leading-relaxed text-[#1C1917]">
                    Er zijn 5 verschillende typen spreuken. Een spreuk is altijd van 1 of meerdere types.
                  </p>
                  <p className="text-xs italic leading-relaxed text-[#6B6560]">
                    There are 5 different spell types. A spell always belongs to 1 or more types.
                  </p>
                </div>
                <div className="space-y-1 border-t border-[#EBE6DF] pt-3">
                  <p className="text-sm leading-relaxed text-[#1C1917]">
                    Er zijn 3 verschillende afstanden waarop spreuken kunnen werken.
                  </p>
                  <p className="text-xs italic leading-relaxed text-[#6B6560]">
                    There are 3 different ranges at which spells can take effect.
                  </p>
                </div>
              </div>
            )}

            {/* Search & Filter Bar */}
            <div className="grid grid-cols-1 gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 md:grid-cols-12">
              <div className="relative md:col-span-6">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
                <input
                  type="text"
                  value={spellRulesSearch}
                  onChange={(e) => setSpellRulesSearch(e.target.value)}
                  placeholder={
                    isDefinitions
                      ? 'Search definitions or summary...'
                      : 'Search spell casting rules or summary...'
                  }
                  aria-label={`Search ${sectionTitle}`}
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  value={spellRulesCategory}
                  onChange={(e) => setSpellRulesCategory(e.target.value)}
                  aria-label="Filter by rule category"
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                >
                  <option value="All">All rule categories</option>
                  {ruleCategoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={spellRulesProposalFilter}
                  onChange={(e) =>
                    setSpellRulesProposalFilter(
                      e.target.value as 'All' | 'WithProposal' | 'Standard'
                    )
                  }
                  aria-label="Filter by proposal status"
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                >
                  <option value="All">All statuses</option>
                  <option value="WithProposal">With active proposal</option>
                  <option value="Standard">No active proposal</option>
                </select>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="flex items-center justify-between text-xs text-[#6B6560]">
                <span>
                  Showing <strong className="text-[#1C1917]">{filteredEntries.length}</strong> of{' '}
                  {entries.length} {entries.length === 1 ? 'rule' : 'rules'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSpellRulesSearch('');
                    setSpellRulesCategory('All');
                    setSpellRulesProposalFilter('All');
                  }}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[#800020] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset filters</span>
                </button>
              </div>
            )}

            <ActiveTableViewBar
              sortLabel={activeSortLabel}
              sortDirection={spellRulesSort?.direction ?? null}
              groupLabel={activeGroupLabel}
              groupCount={groupedEntries?.length ?? 0}
              allCollapsed={allGroupsCollapsed}
              onClearSort={() => setSpellRulesSort(null)}
              onClearGroup={() => handleSetSpellRulesGroup('none')}
              onToggleCollapseAll={() => {
                if (!groupedEntries) return;
                setSpellRulesCollapsedGroups(
                  allGroupsCollapsed
                    ? new Set()
                    : new Set(groupedEntries.map((g) => g.key))
                );
              }}
              onResetAll={() => {
                setSpellRulesSort(null);
                handleSetSpellRulesGroup('none');
              }}
            />

            {/* Compact Table */}
            <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                    <SortableHeaderCell
                      columnKey="name"
                      label="Rule (NL / EN)"
                      sortState={spellRulesSort}
                      onToggleSort={(k) => setSpellRulesSort((prev) => cycleSortState(prev, k))}
                      onOpenContextMenu={openSpellRulesHeaderMenu}
                      className="py-2 pl-4 pr-3 font-semibold"
                    />
                    <SortableHeaderCell
                      columnKey="ruleCategory"
                      label="Rule Category"
                      sortState={spellRulesSort}
                      onToggleSort={(k) => setSpellRulesSort((prev) => cycleSortState(prev, k))}
                      onOpenContextMenu={openSpellRulesHeaderMenu}
                      className="px-3 py-2 font-semibold"
                    />
                    <SortableHeaderCell
                      columnKey="summary"
                      label="Summary (NL / EN)"
                      sortState={spellRulesSort}
                      onToggleSort={(k) => setSpellRulesSort((prev) => cycleSortState(prev, k))}
                      onOpenContextMenu={openSpellRulesHeaderMenu}
                      className="px-3 py-2 font-semibold"
                    />
                    {showActionsCol && (
                      <th className="px-3 py-2 font-semibold">Actions</th>
                    )}
                    <th className="w-8 py-2 pr-3" aria-label="Open rule details" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DF]">
                  {sortedEntries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={colSpan}
                        className="px-6 py-10 text-center text-xs text-[#6B6560]"
                      >
                        {entries.length === 0
                          ? `No ${
                              isGeneralDefinitions
                                ? 'general definitions'
                                : isSkillDefinitions
                                ? 'skill definitions'
                                : 'definitions'
                            } added yet.`
                          : 'No rules match the current filters.'}
                      </td>
                    </tr>
                  ) : (() => {
                    const renderSpellTypeRow = (spellType: (typeof entries)[number]) => {
                      const editCode = codeBuilder(spellType.name, false, spellType.ruleCategory);
                      const delCode = codeBuilder(spellType.name, true, spellType.ruleCategory);
                      const specificRule = spellTypeProposalMap.get(spellType.id) ?? null;

                      return (
                        <tr
                          key={spellType.id}
                          onClick={() => setSelectedSpellTypeId(spellType.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedSpellTypeId(spellType.id);
                            }
                          }}
                          tabIndex={0}
                          role="button"
                          aria-label={`View details for ${spellType.name}`}
                          className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                        >
                          <td className="max-w-[230px] py-2.5 pl-4 pr-3">
                            <p className="font-medium text-[#1C1917] group-hover:text-[#800020]">
                              {spellType.name}
                            </p>
                            {spellType.nameEn && spellType.nameEn !== spellType.name && (
                              <p className="font-mono text-[11px] italic text-[#6B6560]">
                                {spellType.nameEn}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-[#6B6560]">
                            {spellType.ruleCategory}
                          </td>
                          <td className="px-3 py-2.5 text-xs leading-relaxed">
                            <p className="text-[#444444]">{spellType.summaryNl}</p>
                            <p className="mt-0.5 italic text-[#6B6560]">{spellType.summaryEn}</p>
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
                                    onClick={() => {
                                      setProposingTarget({
                                        name: spellType.name,
                                        descriptionNl: spellType.descriptionNl,
                                        descriptionEn: spellType.descriptionEn,
                                        sourceType: 'SpellType',
                                        category: sectionRuleCategory,
                                        sourceBook: `${sectionTitle} — ${spellType.ruleCategory} V07-Draft`,
                                      });
                                      setPropCode(editCode);
                                      setPropCodeTouched(true);
                                      setPropTitleNl(spellType.name);
                                      setPropTitleEn(spellType.nameEn ?? spellType.name);
                                      setPropContentNl(spellType.descriptionNl);
                                      setPropContentEn(spellType.descriptionEn);
                                      setPropTags(
                                        `${spellType.name}, ${sectionTitle}, ${spellType.ruleCategory}, ${sectionRuleCategory}`
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                                    title="Propose rule change"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    <span>Edit</span>
                                  </button>
                                )}
                                {isCommittee && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setProposingTarget({
                                        name: `${spellType.name} Removal`,
                                        descriptionNl: spellType.descriptionNl,
                                        descriptionEn: spellType.descriptionEn,
                                        sourceType: 'RuleDeletion',
                                        category: sectionRuleCategory,
                                        sourceBook: `${sectionTitle} — ${spellType.ruleCategory} V07-Draft`,
                                      });
                                      setPropCode(delCode);
                                      setPropTitleNl(`Verwijderingsvoorstel: ${spellType.name}`);
                                      setPropTitleEn(`Removal proposal: ${spellType.name}`);
                                      setPropContentNl(
                                        `Voorstel om regel "${spellType.name}" (${spellType.ruleCategory}) te verwijderen.\n\nHuidige tekst:\n${spellType.descriptionNl}`
                                      );
                                      setPropContentEn(
                                        `Proposal to remove rule "${spellType.name}" (${spellType.ruleCategory}).\n\nCurrent text:\n${spellType.descriptionEn}`
                                      );
                                      setPropTags(
                                        `${spellType.name}, ${sectionTitle}, ${spellType.ruleCategory}, Removal Proposal, ${sectionRuleCategory}`
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                                    title="Propose deletion"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>Delete</span>
                                  </button>
                                )}
                                {specificRule && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedRuleId(specificRule.id)}
                                    className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-1 text-[10px] font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
                                    title="Open proposal modal"
                                  >
                                    <span>
                                      Proposal ({specificRule.status === 'Draft' ? 'Draft' : 'In Review'})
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
                          const isCollapsed = spellRulesCollapsedGroups.has(group.key);
                          return (
                            <React.Fragment key={group.key}>
                              <tr className="bg-[#FAF9F7]">
                                <td colSpan={colSpan} className="p-0">
                                  <button
                                    type="button"
                                    onClick={() => toggleSpellRulesGroupCollapse(group.key)}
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
                                      {group.rows.length === 1 ? 'rule' : 'rules'}
                                    </span>
                                  </button>
                                </td>
                              </tr>
                              {!isCollapsed && group.rows.map(renderSpellTypeRow)}
                            </React.Fragment>
                          );
                        })
                      : sortedEntries.map(renderSpellTypeRow);
                  })()}
                </tbody>
              </table>
            </div>

            <TableHeaderContextMenu
              menu={spellRulesHeaderMenu}
              sortState={spellRulesSort}
              sortColumns={SPELL_RULE_SORT_COLUMNS}
              groupBy={spellRulesGroupBy}
              groupOptions={SPELL_RULE_GROUP_OPTIONS}
              noneGroupValue="none"
              onSetSort={setSpellRulesSort}
              onSetGroupBy={handleSetSpellRulesGroup}
              onExpandAllGroups={() => setSpellRulesCollapsedGroups(new Set())}
              onCollapseAllGroups={() => {
                if (groupedEntries) {
                  setSpellRulesCollapsedGroups(
                    new Set(groupedEntries.map((g) => g.key))
                  );
                }
              }}
              onResetAll={() => {
                setSpellRulesSort(null);
                handleSetSpellRulesGroup('none');
              }}
              onClose={() => setSpellRulesHeaderMenu(null)}
            />

            {/* Detail Modal */}
            {selectedSpellType && (() => {
              const editCode = codeBuilder(selectedSpellType.name, false, selectedSpellType.ruleCategory);
              const delCode = codeBuilder(selectedSpellType.name, true, selectedSpellType.ruleCategory);
              const matchingProposals = inspectableItems.filter((item) => {
                const codeUpper = item.code.toUpperCase();
                return codeUpper === editCode || codeUpper === delCode;
              });
              const specificRule =
                matchingProposals.find(
                  (item) => item.status === 'Under Review' || item.status === 'Draft'
                ) ?? null;

              return (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
                  onClick={() => setSelectedSpellTypeId(null)}
                >
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="spell-casting-modal-title"
                    className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
                      <div className="space-y-0.5">
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#800020]">
                          {sectionTitle} · {selectedSpellType.ruleCategory}
                        </p>
                        <h3
                          id="spell-casting-modal-title"
                          className="font-serif text-2xl font-semibold text-[#1C1917]"
                        >
                          {selectedSpellType.name}
                        </h3>
                        {selectedSpellType.nameEn &&
                          selectedSpellType.nameEn !== selectedSpellType.name && (
                            <p className="font-mono text-xs italic text-[#6B6560]">
                              {selectedSpellType.nameEn}
                            </p>
                          )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedSpellTypeId(null)}
                        aria-label="Close rule details"
                        className="rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="overflow-y-auto px-6 py-5 space-y-4">
                      <p className="whitespace-pre-line text-sm leading-relaxed text-[#444444]">
                        {selectedSpellType.descriptionNl}
                      </p>
                      {selectedSpellType.descriptionEn && (
                        <p className="whitespace-pre-line border-t border-[#EBE6DF] pt-4 text-xs italic leading-relaxed text-[#6B6560]">
                          {selectedSpellType.descriptionEn}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSpellTypeId(null);
                              setProposingTarget({
                                name: selectedSpellType.name,
                                descriptionNl: selectedSpellType.descriptionNl,
                                descriptionEn: selectedSpellType.descriptionEn,
                                sourceType: 'SpellType',
                                category: sectionRuleCategory,
                                sourceBook: `${sectionTitle} — ${selectedSpellType.ruleCategory} V07-Draft`,
                              });
                              setPropCode(editCode);
                              setPropTitleNl(selectedSpellType.name);
                              setPropTitleEn(selectedSpellType.nameEn ?? selectedSpellType.name);
                              setPropContentNl(selectedSpellType.descriptionNl);
                              setPropContentEn(selectedSpellType.descriptionEn);
                              setPropTags(
                                `${selectedSpellType.name}, ${sectionTitle}, ${selectedSpellType.ruleCategory}, ${sectionRuleCategory}`
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSpellTypeId(null);
                              setProposingTarget({
                                name: `${selectedSpellType.name} Removal`,
                                descriptionNl: selectedSpellType.descriptionNl,
                                descriptionEn: selectedSpellType.descriptionEn,
                                sourceType: 'RuleDeletion',
                                category: sectionRuleCategory,
                                sourceBook: `${sectionTitle} — ${selectedSpellType.ruleCategory} V07-Draft`,
                              });
                              setPropCode(delCode);
                              setPropTitleNl(`Verwijderingsvoorstel: ${selectedSpellType.name}`);
                              setPropTitleEn(`Removal proposal: ${selectedSpellType.name}`);
                              setPropContentNl(
                                `Voorstel om regel "${selectedSpellType.name}" (${selectedSpellType.ruleCategory}) te verwijderen.\n\nHuidige tekst:\n${selectedSpellType.descriptionNl}`
                              );
                              setPropContentEn(
                                `Proposal to remove rule "${selectedSpellType.name}" (${selectedSpellType.ruleCategory}).\n\nCurrent text:\n${selectedSpellType.descriptionEn}`
                              );
                              setPropTags(
                                `${selectedSpellType.name}, ${sectionTitle}, ${selectedSpellType.ruleCategory}, Removal Proposal, ${sectionRuleCategory}`
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                        {specificRule && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSpellTypeId(null);
                              setSelectedRuleId(specificRule.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
                          >
                            <span>
                              Proposal ({specificRule.status === 'Draft' ? 'Draft' : 'In Review'})
                            </span>
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedSpellTypeId(null)}
                        className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        );
      })()}
      {subTab === 'spells-basic' && (
        <SpellsTechniquesSection
          kind="spells"
          tier="basic"
          currentUser={currentUser}
          canPropose={canPropose}
          inspectableItems={inspectableItems}
          skills={skills}
          spellDefinitions={spellDefsEntries}
          spellTechniques={spellTechniques}
          onCreateItem={onCreateItem}
          onOpenProposal={(ruleId) => setSelectedRuleId(ruleId)}
        />
      )}
      {subTab === 'spells-extra' && (
        <SpellsTechniquesSection
          kind="spells"
          tier="extra"
          currentUser={currentUser}
          canPropose={canPropose}
          inspectableItems={inspectableItems}
          skills={skills}
          spellDefinitions={spellDefsEntries}
          spellTechniques={spellTechniques}
          onCreateItem={onCreateItem}
          onOpenProposal={(ruleId) => setSelectedRuleId(ruleId)}
        />
      )}
      {subTab === 'techniques-basic' && (
        <SpellsTechniquesSection
          kind="techniques"
          tier="basic"
          currentUser={currentUser}
          canPropose={canPropose}
          inspectableItems={inspectableItems}
          skills={skills}
          spellDefinitions={spellDefsEntries}
          spellTechniques={spellTechniques}
          onCreateItem={onCreateItem}
          onOpenProposal={(ruleId) => setSelectedRuleId(ruleId)}
        />
      )}
      {subTab === 'techniques-extra' && (
        <SpellsTechniquesSection
          kind="techniques"
          tier="extra"
          currentUser={currentUser}
          canPropose={canPropose}
          inspectableItems={inspectableItems}
          skills={skills}
          spellDefinitions={spellDefsEntries}
          spellTechniques={spellTechniques}
          onCreateItem={onCreateItem}
          onOpenProposal={(ruleId) => setSelectedRuleId(ruleId)}
        />
      )}

      {/* Character Builder (blank setup) */}
      {subTab === 'character-builder' && (
        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-16 text-center">
          <UserRound className="mx-auto h-7 w-7 text-[#800020]/70" />
          <h2 className="mt-3 font-serif text-xl font-semibold text-[#1C1917]">
            Character Builder
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#6B6560]">
            This page is currently empty and reserved for the character builder tool. Creation steps and build options will be added here later.
          </p>
        </div>
      )}

      {/* TAB 2: ARMOUR & CASTING CALCULATOR */}
      {subTab === 'armour-calc' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-sm border border-[#EBE6DF] bg-white p-6">
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                Physical Coverage (60% Rule)
              </h2>
              <p className="mt-1 text-sm text-[#6B6560]">
                Select the highest armour skill covering at least 60% of each location. Totals round down.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[
                  { key: 'head' as const, label: 'Hoofd (Head)', value: headTier, set: setHeadTier, opts: ['None', 'B', 'C', 'D'] as ArmourTier[] },
                  { key: 'torso' as const, label: 'Torso', value: torsoTier, set: setTorsoTier, opts: ['None', 'A', 'B', 'C', 'D'] as ArmourTier[] },
                  { key: 'arms' as const, label: 'Beide Armen (Arms)', value: armsTier, set: setArmsTier, opts: ['None', 'A', 'B', 'C', 'D'] as ArmourTier[] },
                  { key: 'legs' as const, label: 'Beide Benen (Legs)', value: legsTier, set: setLegsTier, opts: ['None', 'A', 'B', 'C', 'D'] as ArmourTier[] },
                ].map((loc) => (
                  <div key={loc.label}>
                    <label className="mb-1.5 block text-xs font-medium text-[#444444]">
                      {loc.label}
                    </label>
                    <select
                      value={loc.value}
                      onChange={(e) => loc.set(e.target.value as ArmourTier)}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      {loc.opts.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt === 'None'
                            ? 'None (0 AP)'
                            : `${ARMOUR_SKILL_LABELS[opt]} — ${ARMOUR_POINTS[opt][loc.key]} AP`}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[#EBE6DF] pt-5 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#444444]">
                    Armour Casting Rank
                  </label>
                  <select
                    value={armourCastingRank}
                    onChange={(e) => setArmourCastingRank(Number(e.target.value) as 0 | 1 | 2 | 3)}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917]"
                  >
                    <option value={0}>0× (None)</option>
                    <option value={1}>1× Armour Casting</option>
                    <option value={2}>2× Armour Casting</option>
                    <option value={3}>3× Armour Casting</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#444444]">
                    Paladijn Rank
                  </label>
                  <select
                    value={paladinRank}
                    onChange={(e) => setPaladinRank(Number(e.target.value) as 0 | 1 | 2 | 3)}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917]"
                  >
                    <option value={0}>None</option>
                    <option value={1}>1× (4 AP)</option>
                    <option value={2}>2× (6 AP)</option>
                    <option value={3}>3× (8 AP)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#444444]">
                    Under-layer AP
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={8}
                    value={underLayerAp}
                    onChange={(e) => setUnderLayerAp(Math.max(0, Math.min(8, Number(e.target.value))))}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-sm text-[#1C1917] tabular-nums"
                  />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#444444]">
                    Extra HP Effect (max 3)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    value={bonusHp}
                    onChange={(e) => setBonusHp(Math.max(0, Math.min(3, Number(e.target.value))))}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-sm text-[#1C1917] tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#444444]">
                    Extra AP Effect (max 3)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    value={bonusAp}
                    onChange={(e) => setBonusAp(Math.max(0, Math.min(3, Number(e.target.value))))}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-sm text-[#1C1917] tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Casting matrix */}
            <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                    Maximaal niveau spreuken dat je kan gebruiken:
                  </h3>
                  <p className="mt-0.5 text-xs text-[#6B6560]">
                    Maximum spell level based on Physical AP and AC (Armour Casting).
                  </p>
                </div>
                <span className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2.5 py-1 font-mono text-[11px] font-medium text-[#800020] tabular-nums">
                  {basePhysicalAp} AP · {ARMOUR_CASTING_COLUMNS[armourCastingRank]}
                </span>
              </div>

              <table className="mt-4 w-full border-collapse text-left text-xs">
                <thead>
                  <tr>
                    <th className="border border-[#D6CFC7] bg-[#FAF9F7] px-3 py-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6B6560]">
                      AP
                    </th>
                    {ARMOUR_CASTING_COLUMNS.map((colLabel, colIdx) => {
                      const isSelectedCol = colIdx === armourCastingRank;
                      return (
                        <th
                          key={colLabel}
                          className={`border border-[#D6CFC7] px-3 py-2.5 font-semibold transition-colors ${
                            isSelectedCol
                              ? 'bg-[#800020]/15 text-[#800020]'
                              : 'bg-[#FAF9F7] text-[#1C1917]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span>{colLabel}</span>
                            {isSelectedCol && (
                              <span className="rounded-sm bg-[#800020] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-white">
                                Selected
                              </span>
                            )}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {ARMOUR_CASTING_MATRIX.map((row) => {
                    const isSelectedRow = row.ap === basePhysicalAp;
                    const isPaladinCovered =
                      paladinRank > 0 && row.ap <= paladinAllowance;
                    return (
                      <tr key={row.ap}>
                        <th
                          scope="row"
                          className={`border border-[#D6CFC7] px-3 py-2.5 text-left font-sans font-semibold transition-colors ${
                            isSelectedRow
                              ? 'bg-[#800020]/15 text-[#800020]'
                              : 'bg-[#FAF9F7]/60 text-[#1C1917]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>{row.label}</span>
                            <div className="flex items-center gap-1">
                              {isPaladinCovered && (
                                <span
                                  title={`Covered by Paladijn Rank ${paladinRank} (up to ${paladinAllowance} AP)`}
                                  className={`rounded-sm border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                                    isSelectedRow
                                      ? 'border-[#15803D]/40 bg-[#16A34A]/15 text-[#15803D]'
                                      : 'border-[#16A34A]/25 bg-[#16A34A]/5 text-[#15803D]/80'
                                  }`}
                                >
                                  Pal.
                                </span>
                              )}
                              {isSelectedRow && (
                                <span className="rounded-sm bg-[#800020] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-white">
                                  You
                                </span>
                              )}
                            </div>
                          </div>
                        </th>
                        {row.limits.map((val, colIdx) => {
                          const isSelectedCol = colIdx === armourCastingRank;
                          const isIntersection = isSelectedRow && isSelectedCol;
                          return (
                            <td
                              key={colIdx}
                              className={`border border-[#D6CFC7] px-3 py-2.5 text-sm transition-colors ${
                                isIntersection
                                  ? 'bg-[#800020] font-bold text-white ring-2 ring-inset ring-[#650016]'
                                  : isSelectedRow || isSelectedCol
                                  ? 'bg-[#800020]/[0.07] font-semibold text-[#800020]'
                                  : 'bg-white text-[#1C1917]'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span>{val}</span>
                                {isIntersection &&
                                  paladinOverridesCasting &&
                                  val !== '4+' && (
                                    <span className="rounded-sm bg-white/20 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-white">
                                      4+ Paladijn
                                    </span>
                                  )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Active Selection Breakdown */}
              <div className="mt-4 flex flex-col gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-0.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Active Selection
                  </p>
                  <p className="text-[#1C1917]">
                    {matchedCastingRow ? (
                      <>
                        Row <strong className="text-[#800020]">{matchedCastingRow.label}</strong>{' '}
                        × Column{' '}
                        <strong className="text-[#800020]">
                          {ARMOUR_CASTING_COLUMNS[armourCastingRank]}
                        </strong>{' '}
                        → Max standard spell level:{' '}
                        <strong className="font-mono text-[#800020]">
                          {standardMaxSpellLimit === '-'
                            ? '- (Cannot cast)'
                            : `Level ${standardMaxSpellLimit}`}
                        </strong>
                      </>
                    ) : (
                      <>
                        Physical AP (<strong className="font-mono text-[#800020]">{basePhysicalAp} AP</strong>) exceeds the 0–6 AP table → Standard casting:{' '}
                        <strong className="font-mono text-[#800020]">- (Cannot cast)</strong>
                      </>
                    )}
                  </p>
                </div>

                {paladinRank > 0 && (
                  <span
                    className={`inline-flex shrink-0 items-center rounded-sm border px-2.5 py-1 text-[11px] font-medium ${
                      paladinOverridesCasting
                        ? 'border-[#16A34A]/30 bg-[#16A34A]/10 text-[#15803D]'
                        : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#B91C1C]'
                    }`}
                  >
                    {paladinOverridesCasting
                      ? `Paladijn ${paladinRank}× active (≤ ${paladinAllowance} AP): 4+ Healing & Paladin`
                      : `Paladijn ${paladinRank}× limit (${paladinAllowance} AP) exceeded`}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Summary Sidebar */}
          <aside className="space-y-4 lg:col-span-5">
            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-6">
              <p className="font-mono text-xs uppercase tracking-wider text-[#6B6560]">
                Calculated Totals
              </p>
              <div className="mt-4 grid grid-cols-2 gap-4 border-b border-[#EBE6DF] pb-5">
                <div>
                  <span className="block font-serif text-5xl font-bold text-[#800020] tabular-nums">
                    {basePhysicalAp}
                  </span>
                  <span className="mt-1 block text-xs text-[#6B6560]">
                    Physical AP (raw {rawAp.toFixed(1)})
                  </span>
                </div>
                <div>
                  <span className="block font-serif text-5xl font-bold text-[#1C1917] tabular-nums">
                    {totalAp}
                  </span>
                  <span className="mt-1 block text-xs text-[#6B6560]">
                    Effective AP (max 11)
                  </span>
                </div>
              </div>

              <div className="mt-5 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#6B6560]">Max Spell Level ({ARMOUR_CASTING_COLUMNS[armourCastingRank]})</span>
                  <span className="font-mono font-semibold text-[#800020] tabular-nums">
                    {standardMaxSpellLimit === '-' ? '—' : `Lvl ${standardMaxSpellLimit}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B6560]">Hard Caps</span>
                  <span className="font-mono text-[#1C1917] tabular-nums">9 HP / 11 AP</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B6560]">Active Extra HP / AP</span>
                  <span className="font-mono text-[#1C1917] tabular-nums">
                    +{bonusHp} HP / +{effectiveExtraAp} AP
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6B6560]">Paladijn Threshold</span>
                  <span className="font-mono text-[#1C1917] tabular-nums">
                    {paladinAllowance > 0
                      ? `${paladinAllowance} AP (${paladinOverridesCasting ? 'Active' : 'Exceeded'})`
                      : '—'}
                  </span>
                </div>
              </div>

              <div className="mt-5 border-t border-[#EBE6DF] pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#6B6560]">
                  Under-layer Bonuses (2×/day)
                </p>
                <ul className="space-y-1.5 text-xs text-[#444444]">
                  <li className={underLayerAp >= 1 ? 'font-medium text-[#15803D]' : 'text-[#A8A29E]'}>
                    {underLayerAp >= 1 ? 'Active · ' : ''}Harnas II (≥1 AP under): Strike immunity
                  </li>
                  <li className={underLayerAp >= 3 ? 'font-medium text-[#15803D]' : 'text-[#A8A29E]'}>
                    {underLayerAp >= 3 ? 'Active · ' : ''}Harnas III (≥3 AP under): Resist Blast
                  </li>
                  <li className={underLayerAp >= 4 ? 'font-medium text-[#15803D]' : 'text-[#A8A29E]'}>
                    {underLayerAp >= 4 ? 'Active · ' : ''}Harnas IV (≥4 AP under): Resist Crush
                  </li>
                </ul>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* TAB 3: CALLS & SIGNALS */}
      {subTab === 'calls' && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">Calls &amp; Signals</h2>
              <p className="text-xs text-[#6B6560]">Standaard strijdkreten, direct schade, enchantments en veldsignalen.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4 sm:grid-cols-12">
            <div className="relative sm:col-span-8">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A8A29E]" />
              <input
                type="text"
                value={callSearch}
                onChange={(e) => setCallSearch(e.target.value)}
                placeholder="Search combat calls..."
                className="w-full rounded-sm border border-[#EBE6DF] bg-white py-2 pl-9 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E]"
              />
            </div>
            <div className="sm:col-span-4">
              <select
                value={callType}
                onChange={(e) => setCallType(e.target.value as typeof callType)}
                className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917]"
              >
                <option value="All">All call types</option>
                <option value="Direct">Direct</option>
                <option value="Enchantment">Enchantment</option>
                <option value="Modifier">Modifier</option>
                <option value="Response">Response</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] text-xs text-[#6B6560]">
                  <th className="px-4 py-3 font-medium">Call</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Damage / Duration (NL / EN)</th>
                  <th className="px-4 py-3 font-medium">Effect (NL / EN)</th>
                  <th className="px-4 py-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DF]">
                {filteredCalls.map((call, idx) => {
                  const specificRule = findSpecificRuleItem(call.name, inspectableItems);
                  const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
                  const hasProposal = specificRule && (specificRule.status === 'Under Review' || specificRule.status === 'Draft');
                  return (
                    <tr key={call.itemId ?? `${call.name}-${idx}`}>
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-[#800020]">
                        {call.name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-[#6B6560]">
                        {call.type}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <p className="font-mono text-[#1C1917]">{call.damageOrDuration}</p>
                        <p className="mt-0.5 italic text-[#6B6560]">{call.damageOrDurationEn}</p>
                      </td>
                      <td className="px-4 py-3 text-xs leading-relaxed">
                        <p className="text-[#444444]">{call.descriptionNl}</p>
                        <p className="mt-0.5 italic text-[#6B6560]">{call.descriptionEn}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <div className="flex items-center gap-1.5">
                          {isCommittee && (
                            <button
                              type="button"
                              onClick={() => {
                                setProposingTarget({
                                  name: call.name,
                                  type: call.type,
                                  damageOrDuration: call.damageOrDuration,
                                  damageOrDurationEn: call.damageOrDurationEn,
                                  descriptionNl: call.descriptionNl,
                                  descriptionEn: call.descriptionEn,
                                  sourceType: 'Call',
                                });
                                setPropCode(`VA-CALL-${call.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}`);
                                setPropTitleNl(call.name);
                                setPropTitleEn(call.name);
                                setPropContentNl(`Type: ${call.type}\nDamage/Duration: ${call.damageOrDuration}\n\n${call.descriptionNl}`);
                                setPropContentEn(`Type: ${call.type}\nDamage/Duration: ${call.damageOrDurationEn}\n\n${call.descriptionEn}`);
                                setPropTags(`${call.name}, Combat Calls, Spelregels`);
                              }}
                              className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] hover:border-[#800020]/40 hover:text-[#800020]"
                              title="Propose rule change"
                            >
                              <Pencil className="h-3 w-3" />
                              <span>Edit</span>
                            </button>
                          )}
                          {isCommittee && (
                            <button
                              type="button"
                              onClick={() => {
                                setProposingTarget({
                                  name: `${call.name} Removal`,
                                  type: call.type,
                                  damageOrDuration: call.damageOrDuration,
                                  damageOrDurationEn: call.damageOrDurationEn,
                                  descriptionNl: call.descriptionNl,
                                  descriptionEn: call.descriptionEn,
                                  sourceType: 'RuleDeletion',
                                  category: 'Spelregels',
                                  sourceBook: 'Calls & Signals Loresheet V07-Draft',
                                });
                                setPropCode(`VA-CALL-${call.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}-DEL`);
                                setPropTitleNl(`Verwijderingsvoorstel: ${call.name}`);
                                setPropTitleEn(`Removal proposal: ${call.name}`);
                                setPropContentNl(
                                  `Voorstel om combat call "${call.name}" (${call.type}, ${call.damageOrDuration}) te verwijderen.\n\nHuidige tekst:\n${call.descriptionNl}`
                                );
                                setPropContentEn(
                                  `Proposal to remove combat call "${call.name}" (${call.type}, ${call.damageOrDurationEn}).\n\nCurrent text:\n${call.descriptionEn}`
                                );
                                setPropTags(`${call.name}, Combat Calls, Removal Proposal, Spelregels`);
                              }}
                              className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                              title="Propose deletion"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          )}
                          {hasProposal && (
                            <button
                              type="button"
                              onClick={() => setSelectedRuleId(specificRule.id)}
                              className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                              title="Open proposal modal"
                            >
                              <Megaphone className="h-3 w-3" />
                              <span>Proposal</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-3">
            <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">Safety &amp; Field Signals</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {gameSignals.map((sig, idx) => {
                const specificRule = findSpecificRuleItem(sig.name, inspectableItems);
                const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
                const hasProposal = specificRule && (specificRule.status === 'Under Review' || specificRule.status === 'Draft');
                return (
                  <div key={sig.itemId ?? `${sig.name}-${idx}`} className="flex flex-col justify-between rounded-sm border border-[#EBE6DF] bg-white p-5">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-mono text-sm font-semibold text-[#800020]">{sig.name}</h3>
                        <span className="text-[11px] text-[#6B6560]">{sig.whoCanCall}</span>
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-[#444444]">{sig.descriptionNl}</p>
                      <p className="mt-1 text-xs italic text-[#6B6560]">{sig.descriptionEn}</p>
                    </div>

                    <div className="mt-4 flex items-center justify-end gap-1.5 border-t border-[#EBE6DF] pt-3">
                      {isCommittee && (
                        <button
                          type="button"
                          onClick={() => {
                            setProposingTarget({
                              name: sig.name,
                              damageOrDuration: sig.whoCanCall,
                              descriptionNl: sig.descriptionNl,
                              descriptionEn: sig.descriptionEn,
                              sourceType: 'Signal',
                            });
                            setPropCode(`VA-SIG-${sig.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}`);
                            setPropTitleNl(sig.name);
                            setPropTitleEn(sig.name);
                            setPropContentNl(`Who can call: ${sig.whoCanCall}\n\n${sig.descriptionNl}`);
                            setPropContentEn(`Who can call: ${sig.whoCanCall}\n\n${sig.descriptionEn}`);
                            setPropTags(`${sig.name}, Safety Signals, Spelregels`);
                          }}
                          className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] hover:border-[#800020]/40 hover:text-[#800020]"
                          title="Propose rule change"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>Edit</span>
                        </button>
                      )}
                      {isCommittee && (
                        <button
                          type="button"
                          onClick={() => {
                            setProposingTarget({
                              name: `${sig.name} Removal`,
                              damageOrDuration: sig.whoCanCall,
                              descriptionNl: sig.descriptionNl,
                              descriptionEn: sig.descriptionEn,
                              sourceType: 'RuleDeletion',
                              category: 'Spelregels',
                              sourceBook: 'Calls & Signals Loresheet V07-Draft',
                            });
                            setPropCode(`VA-SIG-${sig.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}-DEL`);
                            setPropTitleNl(`Verwijderingsvoorstel: ${sig.name}`);
                            setPropTitleEn(`Removal proposal: ${sig.name}`);
                            setPropContentNl(
                              `Voorstel om veldsignaal "${sig.name}" (${sig.whoCanCall}) te verwijderen.\n\nHuidige tekst:\n${sig.descriptionNl}`
                            );
                            setPropContentEn(
                              `Proposal to remove field signal "${sig.name}" (${sig.whoCanCall}).\n\nCurrent text:\n${sig.descriptionEn}`
                            );
                            setPropTags(`${sig.name}, Safety Signals, Removal Proposal, Spelregels`);
                          }}
                          className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                          title="Propose deletion"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>Delete</span>
                        </button>
                      )}
                      {hasProposal && (
                        <button
                          type="button"
                          onClick={() => setSelectedRuleId(specificRule.id)}
                          className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                          title="Open proposal modal"
                        >
                          <Megaphone className="h-3 w-3" />
                          <span>Proposal</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ALCHEMY & 3:1 HERB-SWAP CALCULATOR */}
      {subTab === 'alchemy' && (
        <div className="space-y-6">
          {/* Compact Herb Swap Bar */}
          {(() => {
            const activeSwapHerb =
              swappableHerbs.find((h) => h.name === selectedSwapHerb) ?? swappableHerbs[0] ?? null;

            if (!activeSwapHerb) {
              return (
                <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-3 text-xs text-[#6B6560]">
                  No herbs currently have an Inspiration swap rule configured.
                </div>
              );
            }

            const swapRate = activeSwapHerb.replacesInspirationAt!;

            return (
              <div className="flex flex-col gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="shrink-0">
                  <h2 className="font-serif text-lg font-semibold leading-tight text-[#1C1917]">
                    {swapRate}:1 Herb Swap
                  </h2>
                  <p className="text-[11px] text-[#6B6560]">
                    {swapRate} {swapRate === 1 ? 'herb' : 'herbs'} = 1 Insp · 1 Insp = 1 swappable herb
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-[#444444]">
                    <span className="font-medium">Herb</span>
                    <select
                      value={activeSwapHerb.name}
                      onChange={(e) => setSelectedSwapHerb(e.target.value)}
                      className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      {swappableHerbs.map((h) => (
                        <option key={h.itemId ?? h.name} value={h.name}>
                          {h.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center gap-1.5 text-xs text-[#444444]">
                    <span className="font-medium">Herbs</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={herbCount}
                      onChange={(e) => setHerbCount(Math.max(0, Number(e.target.value)))}
                      aria-label={`${activeSwapHerb.name} count`}
                      className="w-16 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 font-mono text-xs tabular-nums focus:border-[#800020] focus:outline-none"
                    />
                  </label>

                  <label className="flex items-center gap-1.5 text-xs text-[#444444]">
                    <span className="font-medium">Insp.</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={inspToConvert}
                      onChange={(e) => setInspToConvert(Math.max(0, Number(e.target.value)))}
                      aria-label="Inspiration to spend"
                      className="w-16 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 font-mono text-xs tabular-nums focus:border-[#800020] focus:outline-none"
                    />
                  </label>

                  <div className="flex items-center gap-3 border-t border-[#EBE6DF] pt-2 text-xs lg:border-l lg:border-t-0 lg:pl-3 lg:pt-0">
                    <div>
                      <span className="text-[#6B6560]">Herbs → </span>
                      <span className="font-mono font-semibold text-[#800020] tabular-nums">
                        {Math.floor(herbCount / swapRate)} Insp
                      </span>
                      <span className="ml-1 font-mono text-[10px] text-[#6B6560] tabular-nums">
                        ({herbCount % swapRate} left)
                      </span>
                    </div>
                    <span className="text-[#EBE6DF]">·</span>
                    <div>
                      <span className="text-[#6B6560]">Insp → </span>
                      <span className="font-mono font-semibold text-[#1C1917] tabular-nums">
                        {inspToConvert} {inspToConvert === 1 ? 'herb' : 'herbs'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Compact Magical Herbs Table */}
          {(() => {
            const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
            const showHerbActions =
              isCommittee ||
              herbs.some((herb) => {
                const specificRule = findSpecificRuleItem(herb.name, inspectableItems);
                return (
                  specificRule &&
                  (specificRule.status === 'Under Review' || specificRule.status === 'Draft')
                );
              });
            const herbColSpan = showHerbActions ? 7 : 6;
            const activeHerbSortLabel = herbSort
              ? HERB_SORT_COLUMNS.find((c) => c.key === herbSort.key)?.label ?? null
              : null;
            const activeHerbGroupLabel =
              herbGroupBy !== 'none'
                ? HERB_GROUP_OPTIONS.find((g) => g.value === herbGroupBy)?.label ?? null
                : null;
            const allHerbGroupsCollapsed =
              Boolean(groupedHerbs?.length) &&
              groupedHerbs!.every((g) => herbCollapsedGroups.has(g.key));
            const openHerbHeaderMenu = (
              e: React.MouseEvent,
              columnKey: HerbSortKey,
              columnLabel: string
            ) => {
              e.preventDefault();
              e.stopPropagation();
              setAlchemyRecipeHeaderMenu(null);
              setHerbHeaderMenu({
                x: e.clientX,
                y: e.clientY,
                columnKey,
                columnLabel,
              });
            };
            const handleSetHerbGroup = (next: HerbGroupBy) => {
              setHerbGroupBy(next);
              setHerbCollapsedGroups(new Set());
            };
            const toggleHerbGroupCollapse = (groupKey: string) => {
              setHerbCollapsedGroups((prev) => {
                const next = new Set(prev);
                if (next.has(groupKey)) next.delete(groupKey);
                else next.add(groupKey);
                return next;
              });
            };
            const renderHerbRow = (herb: HerbInfo) => {
              const count = recipesByHerb[herb.name]?.length ?? 0;
              const specificRule = findSpecificRuleItem(herb.name, inspectableItems);
              const hasProposal =
                specificRule &&
                (specificRule.status === 'Under Review' ||
                  specificRule.status === 'Draft');
              return (
                <tr
                  key={herb.itemId ?? herb.name}
                  onClick={() => setSelectedHerbName(herb.name)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedHerbName(herb.name);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`View details and recipes for ${herb.name}`}
                  className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                >
                  <td className="whitespace-nowrap py-2 pl-4 pr-3 font-medium text-[#1C1917] group-hover:text-[#800020]">
                    {herb.name}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span
                      className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${HERB_RARITY_STYLES[herb.rarity]}`}
                    >
                      {herb.rarity}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">
                    <p className="text-[#444444]">{herb.primarySkill}</p>
                    <p className="text-[11px] italic text-[#6B6560]">
                      {getBookEn(herb.primarySkill)}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-[#6B6560] tabular-nums">
                    {herb.replacesInspirationAt
                      ? `${herb.replacesInspirationAt}:1 Insp`
                      : '—'}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-[#444444] tabular-nums">
                    {count} {count === 1 ? 'recipe' : 'recipes'}
                  </td>
                  {showHerbActions && (
                    <td
                      className="whitespace-nowrap px-3 py-2 text-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => openEditHerbModal(herb)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] hover:border-[#800020]/40 hover:text-[#800020]"
                            title="Propose rule change"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => {
                              setProposingTarget({
                                name: `${herb.name} Removal`,
                                descriptionNl: herb.loreNl,
                                descriptionEn: herb.loreEn,
                                sourceType: 'RuleDeletion',
                                category: 'Alchemie',
                                sourceBook: 'Alchemie & Kruiden V07-Draft',
                              });
                              setPropCode(
                                `VA-HERB-${herb.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}-DEL`
                              );
                              setPropTitleNl(`Verwijderingsvoorstel: ${herb.name}`);
                              setPropTitleEn(`Removal proposal: ${herb.name}`);
                              setPropContentNl(
                                `Voorstel om kruid "${herb.name}" (${herb.rarity}, ${herb.primarySkill}) te verwijderen.\n\nHuidige tekst:\n${herb.loreNl}`
                              );
                              setPropContentEn(
                                `Proposal to remove herb "${herb.name}" (${herb.rarity}, ${getBookEn(
                                  herb.primarySkill
                                )}).\n\nCurrent text:\n${herb.loreEn}`
                              );
                              setPropTags(
                                `${herb.name}, Magical Herbs, Removal Proposal, Alchemie`
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                            title="Propose deletion"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        )}
                        {hasProposal && (
                          <button
                            type="button"
                            onClick={() => setSelectedRuleId(specificRule.id)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                            title="Open proposal modal"
                          >
                            <Megaphone className="h-3 w-3" />
                            <span>Proposal</span>
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                  <td className="py-2 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                    <ChevronRight className="ml-auto h-4 w-4" />
                  </td>
                </tr>
              );
            };
            return (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-serif text-xl font-semibold text-[#1C1917]">Magical Herbs</h2>
                    <span className="text-xs text-[#6B6560]">
                      Select a herb for full details. Click column headers to sort, or right-click for grouping &amp; options.
                    </span>
                  </div>
                  {canPropose && (
                    <button
                      type="button"
                      onClick={openNewHerbModal}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Propose new Herb</span>
                    </button>
                  )}
                </div>

                <ActiveTableViewBar
                  sortLabel={activeHerbSortLabel}
                  sortDirection={herbSort?.direction ?? null}
                  groupLabel={activeHerbGroupLabel}
                  groupCount={groupedHerbs?.length ?? 0}
                  allCollapsed={allHerbGroupsCollapsed}
                  onClearSort={() => setHerbSort(null)}
                  onClearGroup={() => handleSetHerbGroup('none')}
                  onToggleCollapseAll={() => {
                    if (!groupedHerbs) return;
                    setHerbCollapsedGroups(
                      allHerbGroupsCollapsed
                        ? new Set()
                        : new Set(groupedHerbs.map((g) => g.key))
                    );
                  }}
                  onResetAll={() => {
                    setHerbSort(null);
                    handleSetHerbGroup('none');
                  }}
                />

                <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                  <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                        <SortableHeaderCell
                          columnKey="name"
                          label="Herb"
                          sortState={herbSort}
                          onToggleSort={(k) => setHerbSort((prev) => cycleSortState(prev, k))}
                          onOpenContextMenu={openHerbHeaderMenu}
                          className="py-2 pl-4 pr-3 font-semibold"
                        />
                        <SortableHeaderCell
                          columnKey="rarity"
                          label="Rarity"
                          sortState={herbSort}
                          onToggleSort={(k) => setHerbSort((prev) => cycleSortState(prev, k))}
                          onOpenContextMenu={openHerbHeaderMenu}
                          className="px-3 py-2 font-semibold"
                        />
                        <SortableHeaderCell
                          columnKey="primarySkill"
                          label="Primary Skill"
                          sortState={herbSort}
                          onToggleSort={(k) => setHerbSort((prev) => cycleSortState(prev, k))}
                          onOpenContextMenu={openHerbHeaderMenu}
                          className="px-3 py-2 font-semibold"
                        />
                        <SortableHeaderCell
                          columnKey="swapRule"
                          label="Swap Rule"
                          sortState={herbSort}
                          onToggleSort={(k) => setHerbSort((prev) => cycleSortState(prev, k))}
                          onOpenContextMenu={openHerbHeaderMenu}
                          className="px-3 py-2 font-semibold"
                        />
                        <SortableHeaderCell
                          columnKey="recipeCount"
                          label="Recipes"
                          sortState={herbSort}
                          onToggleSort={(k) => setHerbSort((prev) => cycleSortState(prev, k))}
                          onOpenContextMenu={openHerbHeaderMenu}
                          className="px-3 py-2 font-semibold"
                        />
                        {showHerbActions && <th className="px-3 py-2 font-semibold">Actions</th>}
                        <th className="w-8 py-2 pr-3" aria-label="Open herb details" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBE6DF]">
                      {groupedHerbs
                        ? groupedHerbs.map((group) => {
                            const isCollapsed = herbCollapsedGroups.has(group.key);
                            return (
                              <React.Fragment key={group.key}>
                                <tr className="bg-[#FAF9F7]">
                                  <td colSpan={herbColSpan} className="p-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleHerbGroupCollapse(group.key)}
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
                                        {group.rows.length === 1 ? 'herb' : 'herbs'}
                                      </span>
                                    </button>
                                  </td>
                                </tr>
                                {!isCollapsed && group.rows.map(renderHerbRow)}
                              </React.Fragment>
                            );
                          })
                        : sortedHerbs.map(renderHerbRow)}
                    </tbody>
                  </table>
                </div>

                <TableHeaderContextMenu
                  menu={herbHeaderMenu}
                  sortState={herbSort}
                  sortColumns={HERB_SORT_COLUMNS}
                  groupBy={herbGroupBy}
                  groupOptions={HERB_GROUP_OPTIONS}
                  noneGroupValue="none"
                  onSetSort={setHerbSort}
                  onSetGroupBy={handleSetHerbGroup}
                  onExpandAllGroups={() => setHerbCollapsedGroups(new Set())}
                  onCollapseAllGroups={() => {
                    if (groupedHerbs) {
                      setHerbCollapsedGroups(new Set(groupedHerbs.map((g) => g.key)));
                    }
                  }}
                  onResetAll={() => {
                    setHerbSort(null);
                    handleSetHerbGroup('none');
                  }}
                  onClose={() => setHerbHeaderMenu(null)}
                />
              </div>
            );
          })()}

          {/* Recipe Index */}
          {(() => {
            const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
            const showRecipeActions =
              isCommittee ||
              filteredRecipes.some((rec) => {
                const specificRule = findSpecificRuleItem(rec.name, inspectableItems);
                return (
                  specificRule &&
                  (specificRule.status === 'Under Review' || specificRule.status === 'Draft')
                );
              });
            const recipeColSpan = showRecipeActions ? 7 : 6;
            const activeAlchemySortLabel = alchemyRecipeSort
              ? ALCHEMY_RECIPE_SORT_COLUMNS.find((c) => c.key === alchemyRecipeSort.key)?.label ??
                null
              : null;
            const activeAlchemyGroupLabel =
              alchemyRecipeGroupBy !== 'none'
                ? ALCHEMY_RECIPE_GROUP_OPTIONS.find((g) => g.value === alchemyRecipeGroupBy)
                    ?.label ?? null
                : null;
            const allAlchemyGroupsCollapsed =
              Boolean(groupedAlchemyRecipes?.length) &&
              groupedAlchemyRecipes!.every((g) => alchemyRecipeCollapsedGroups.has(g.key));
            const openAlchemyHeaderMenu = (
              e: React.MouseEvent,
              columnKey: AlchemyRecipeSortKey,
              columnLabel: string
            ) => {
              e.preventDefault();
              e.stopPropagation();
              setHerbHeaderMenu(null);
              setAlchemyRecipeHeaderMenu({
                x: e.clientX,
                y: e.clientY,
                columnKey,
                columnLabel,
              });
            };
            const handleSetAlchemyGroup = (next: AlchemyRecipeGroupBy) => {
              setAlchemyRecipeGroupBy(next);
              setAlchemyRecipeCollapsedGroups(new Set());
            };
            const toggleAlchemyGroupCollapse = (groupKey: string) => {
              setAlchemyRecipeCollapsedGroups((prev) => {
                const next = new Set(prev);
                if (next.has(groupKey)) next.delete(groupKey);
                else next.add(groupKey);
                return next;
              });
            };
            const renderAlchemyRecipeRow = (rec: AlchemyRecipe) => {
              const matchedSkill =
                skills.find((s) => s.id === rec.skillId) ?? null;
              const specificRule = findSpecificRuleItem(rec.name, inspectableItems);
              const hasProposal =
                specificRule &&
                (specificRule.status === 'Under Review' ||
                  specificRule.status === 'Draft');
              return (
                <tr
                  key={rec.id}
                  onClick={() => setSelectedRecipeId(rec.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedRecipeId(rec.id);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`View details for ${rec.name}`}
                  className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                >
                  <td className="px-4 py-2.5 font-semibold text-[#1C1917] group-hover:text-[#800020]">
                    {rec.name}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <p className="font-medium text-[#1C1917]">
                      {matchedSkill ? matchedSkill.nameNl : rec.skill}
                    </p>
                    <p className="mt-0.5 italic text-[#6B6560]">
                      {matchedSkill
                        ? formatSkillEnLabel(matchedSkill)
                        : `${getBookEn(rec.skill)} ${rec.tier}`}
                    </p>
                  </td>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-[#800020]">
                    {rec.inspiration}
                  </td>
                  <td className="px-4 py-2.5 text-[#444444]">
                    {rec.herbs.length > 0 ? rec.herbs.join(', ') : '—'}
                  </td>
                  <td className="px-4 py-2.5 leading-relaxed">
                    <p className="text-[#444444]">{rec.effectNl}</p>
                    <p className="mt-0.5 italic text-[#6B6560]">{rec.effectEn}</p>
                  </td>
                  {showRecipeActions && (
                    <td
                      className="whitespace-nowrap px-4 py-2.5 text-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => openEditConcoctionModal(rec)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] hover:border-[#800020]/40 hover:text-[#800020]"
                            title="Propose rule change"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => {
                              const delSkillName = matchedSkill
                                ? matchedSkill.nameNl
                                : `${rec.skill} ${rec.tier}`;
                              const delSkillNameEn = matchedSkill
                                ? formatSkillEnLabel(matchedSkill)
                                : `${getBookEn(rec.skill)} ${rec.tier}`;
                              setProposingTarget({
                                name: `${rec.name} Removal`,
                                descriptionNl: rec.effectNl,
                                descriptionEn: rec.effectEn,
                                sourceType: 'RuleDeletion',
                                category: 'Alchemie',
                                sourceBook: delSkillName,
                              });
                              setPropCode(
                                `VA-ALC-${rec.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}-DEL`
                              );
                              setPropTitleNl(`Verwijderingsvoorstel: ${rec.name}`);
                              setPropTitleEn(`Removal proposal: ${rec.name}`);
                              setPropContentNl(
                                `Voorstel om alchemierecept "${rec.name}" (${delSkillName}) te verwijderen.\n\nHuidige tekst:\n${rec.effectNl}`
                              );
                              setPropContentEn(
                                `Proposal to remove alchemy recipe "${rec.name}" (${delSkillNameEn}).\n\nCurrent text:\n${rec.effectEn}`
                              );
                              setPropTags(
                                `${rec.name}, Concoction Recipes, Removal Proposal, Alchemie`
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                            title="Propose deletion"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        )}
                        {hasProposal && (
                          <button
                            type="button"
                            onClick={() => setSelectedRuleId(specificRule.id)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                            title="Open proposal modal"
                          >
                            <Megaphone className="h-3 w-3" />
                            <span>Proposal</span>
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                  <td className="py-2.5 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                    <ChevronRight className="ml-auto h-4 w-4" />
                  </td>
                </tr>
              );
            };
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                      Concoction Recipes
                    </h2>
                    <span className="text-xs text-[#6B6560]">
                      Select any recipe for full details. Click column headers to sort, or right-click for grouping &amp; options.
                    </span>
                  </div>
                  {canPropose && (
                    <button
                      type="button"
                      onClick={openNewConcoctionModal}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Propose new Concoction</span>
                    </button>
                  )}
                </div>

                {/* Concoction Recipes Search & Filter Bar */}
                <div className="grid grid-cols-1 gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 md:grid-cols-12">
                  <div className="relative md:col-span-6">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
                    <input
                      type="text"
                      value={alchemySearch}
                      onChange={(e) => setAlchemySearch(e.target.value)}
                      placeholder="Search recipes, herbs, or skill..."
                      aria-label="Search concoction recipes"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <select
                      value={alchemyBook}
                      onChange={(e) => setAlchemyBook(e.target.value)}
                      aria-label="Filter by alchemy skill"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      <option value="All">All skills</option>
                      <option value="Genezende Dranken">Genezende Dranken</option>
                      <option value="Kruiden Elixers">Kruiden Elixers</option>
                      <option value="Magische Elixers">Magische Elixers</option>
                      <option value="Hallucinerende Elixers">Hallucinerende Elixers</option>
                      <option value="Giffen">Giffen</option>
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={alchemyTier}
                      onChange={(e) => setAlchemyTier(e.target.value as typeof alchemyTier)}
                      aria-label="Filter by tier"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      <option value="All">All tiers</option>
                      <option value="A">Tier A (Basic)</option>
                      <option value="B">Tier B (Basic)</option>
                      <option value="C">Tier C (Extra)</option>
                    </select>
                  </div>
                </div>

                <ActiveTableViewBar
                  sortLabel={activeAlchemySortLabel}
                  sortDirection={alchemyRecipeSort?.direction ?? null}
                  groupLabel={activeAlchemyGroupLabel}
                  groupCount={groupedAlchemyRecipes?.length ?? 0}
                  allCollapsed={allAlchemyGroupsCollapsed}
                  onClearSort={() => setAlchemyRecipeSort(null)}
                  onClearGroup={() => handleSetAlchemyGroup('none')}
                  onToggleCollapseAll={() => {
                    if (!groupedAlchemyRecipes) return;
                    setAlchemyRecipeCollapsedGroups(
                      allAlchemyGroupsCollapsed
                        ? new Set()
                        : new Set(groupedAlchemyRecipes.map((g) => g.key))
                    );
                  }}
                  onResetAll={() => {
                    setAlchemyRecipeSort(null);
                    handleSetAlchemyGroup('none');
                  }}
                />

                <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] text-[#6B6560]">
                        <SortableHeaderCell
                          columnKey="name"
                          label="Name"
                          sortState={alchemyRecipeSort}
                          onToggleSort={(k) =>
                            setAlchemyRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openAlchemyHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        <SortableHeaderCell
                          columnKey="skill"
                          label="Skill (NL / EN)"
                          sortState={alchemyRecipeSort}
                          onToggleSort={(k) =>
                            setAlchemyRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openAlchemyHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        <SortableHeaderCell
                          columnKey="inspiration"
                          label="Insp."
                          sortState={alchemyRecipeSort}
                          onToggleSort={(k) =>
                            setAlchemyRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openAlchemyHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        <SortableHeaderCell
                          columnKey="herbs"
                          label="Herbs"
                          sortState={alchemyRecipeSort}
                          onToggleSort={(k) =>
                            setAlchemyRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openAlchemyHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        <SortableHeaderCell
                          columnKey="effect"
                          label="Effect (NL / EN)"
                          sortState={alchemyRecipeSort}
                          onToggleSort={(k) =>
                            setAlchemyRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openAlchemyHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        {showRecipeActions && <th className="px-4 py-2.5 font-medium">Actions</th>}
                        <th className="w-8 py-2.5 pr-3" aria-label="Open recipe details" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBE6DF]">
                      {sortedAlchemyRecipes.length === 0 ? (
                        <tr>
                          <td
                            colSpan={recipeColSpan}
                            className="px-4 py-8 text-center text-xs text-[#6B6560]"
                          >
                            No concoction recipes match your search or filters.
                          </td>
                        </tr>
                      ) : groupedAlchemyRecipes ? (
                        groupedAlchemyRecipes.map((group) => {
                          const isCollapsed = alchemyRecipeCollapsedGroups.has(group.key);
                          return (
                            <React.Fragment key={group.key}>
                              <tr className="bg-[#FAF9F7]">
                                <td colSpan={recipeColSpan} className="p-0">
                                  <button
                                    type="button"
                                    onClick={() => toggleAlchemyGroupCollapse(group.key)}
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
                                      {group.rows.length === 1 ? 'recipe' : 'recipes'}
                                    </span>
                                  </button>
                                </td>
                              </tr>
                              {!isCollapsed && group.rows.map(renderAlchemyRecipeRow)}
                            </React.Fragment>
                          );
                        })
                      ) : (
                        sortedAlchemyRecipes.map(renderAlchemyRecipeRow)
                      )}
                    </tbody>
                  </table>
                </div>

                <TableHeaderContextMenu
                  menu={alchemyRecipeHeaderMenu}
                  sortState={alchemyRecipeSort}
                  sortColumns={ALCHEMY_RECIPE_SORT_COLUMNS}
                  groupBy={alchemyRecipeGroupBy}
                  groupOptions={ALCHEMY_RECIPE_GROUP_OPTIONS}
                  noneGroupValue="none"
                  onSetSort={setAlchemyRecipeSort}
                  onSetGroupBy={handleSetAlchemyGroup}
                  onExpandAllGroups={() => setAlchemyRecipeCollapsedGroups(new Set())}
                  onCollapseAllGroups={() => {
                    if (groupedAlchemyRecipes) {
                      setAlchemyRecipeCollapsedGroups(
                        new Set(groupedAlchemyRecipes.map((g) => g.key))
                      );
                    }
                  }}
                  onResetAll={() => {
                    setAlchemyRecipeSort(null);
                    handleSetAlchemyGroup('none');
                  }}
                  onClose={() => setAlchemyRecipeHeaderMenu(null)}
                />
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 5: CRAFTING */}
      {subTab === 'crafting' && (
        <div className="space-y-6">
          {/* Master Crafted Item Calculator */}
          <div className="space-y-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-semibold leading-tight text-[#1C1917]">
                  Master Crafted Item Calculator
                </h2>
                <p className="mt-0.5 text-[11px] text-[#6B6560]">
                  Select materials to calculate total Imbue Cap and Inspiration cost (rounded up).
                  {lockedCraftBook
                    ? ` Locked to ${lockedCraftBook} (${getBookEn(lockedCraftBook)}) — all tiers & universal options available.`
                    : ' Picking a skill material locks further picks to that skill (any tier) plus universal options.'}
                </p>
              </div>
              {masterCraftEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMasterCraftItems({});
                    setCalcMaterialQty(1);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1 text-xs font-medium text-[#444444] transition-colors hover:border-[#800020] hover:text-[#800020]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>

            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex flex-wrap items-end gap-2.5">
                <label className="min-w-[240px] flex-1 space-y-1 text-xs text-[#444444]">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Material
                  </span>
                  <select
                    value={calcMaterialName}
                    onChange={(e) => setCalcMaterialName(e.target.value)}
                    aria-label="Select material for master crafted item"
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  >
                    {allowedCalcMaterials.map((mat) => {
                      const book = parseCraftBook(mat.requiredSkill);
                      const tier = parseCraftTier(mat.requiredSkill);
                      const en = getMaterialNameEn(mat.name);
                      const label = en ? `${mat.name} (${en})` : mat.name;
                      const bookLabel = isUniversalMaterial(mat.requiredSkill)
                        ? 'Any crafting skill'
                        : `${book} ${tier}`;
                      return (
                        <option key={mat.name} value={mat.name}>
                          {label} — {bookLabel} ({mat.inspirationCost} Insp, +{mat.imbueCap} Cap)
                        </option>
                      );
                    })}
                  </select>
                </label>

                <label className="w-20 space-y-1 text-xs text-[#444444]">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Qty
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={calcMaterialQty}
                    onChange={(e) =>
                      setCalcMaterialQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))
                    }
                    aria-label="Quantity of material to add"
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums focus:border-[#800020] focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={addMasterCraftMaterial}
                  className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3.5 py-1.5 text-sm font-medium text-white transition-colors hover:bg-[#66001A]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>

              {/* Totals Readout */}
              <div className="flex items-center gap-5 border-t border-[#EBE6DF] pt-3 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                    Imbue Cap
                  </p>
                  <p className="font-mono text-2xl font-bold leading-tight text-[#1C1917] tabular-nums">
                    {masterCraftTotals.totalCap}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                    Insp. Cost
                  </p>
                  <div className="flex items-baseline gap-1.5">
                    <p className="font-mono text-2xl font-bold leading-tight text-[#800020] tabular-nums">
                      {masterCraftTotals.roundedInsp}
                    </p>
                    {masterCraftTotals.rawInsp !== masterCraftTotals.roundedInsp && (
                      <span className="font-mono text-[11px] text-[#6B6560] tabular-nums">
                        ({masterCraftTotals.rawInsp} ↑)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {masterCraftTotals.creativityOnly && (
              <p className="rounded-sm border border-[#D97706]/30 bg-[#FEF3C7]/40 px-3 py-2 text-xs text-[#92400E]">
                Extra Creativiteit requires at least 1 crafting material (minimaal 1 materiaal verplicht).
              </p>
            )}

            {masterCraftEntries.length > 0 && (
              <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                      <th className="py-2 pl-3.5 pr-2 font-semibold">Selected Material</th>
                      <th className="px-2.5 py-2 font-semibold">Primary Skill</th>
                      <th className="px-2.5 py-2 font-semibold">Qty</th>
                      <th className="px-2.5 py-2 font-semibold">Insp.</th>
                      <th className="px-2.5 py-2 font-semibold">Cap</th>
                      <th className="w-8 py-2 pr-3" aria-label="Remove material" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {masterCraftEntries.map(({ material, qty }) => {
                      const matchedSkill = material.skillId
                        ? skills.find((s) => s.id === material.skillId) ?? null
                        : null;
                      const nameEn = getMaterialNameEn(material.name);
                      return (
                        <tr key={material.name}>
                          <td className="py-2 pl-3.5 pr-2">
                            <p className="font-medium text-[#1C1917]">{material.name}</p>
                            {nameEn && (
                              <p className="text-[11px] italic text-[#6B6560]">{nameEn}</p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2">
                            <p className="font-medium text-[#1C1917]">
                              {matchedSkill ? matchedSkill.nameNl : material.requiredSkill}
                            </p>
                            <p className="text-[11px] italic text-[#6B6560]">
                              {matchedSkill
                                ? formatSkillEnLabel(matchedSkill)
                                : getSkillEn(material.requiredSkill)}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2">
                            <div className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-0.5">
                              <button
                                type="button"
                                onClick={() => adjustMasterCraftQty(material.name, -1)}
                                aria-label={`Decrease ${material.name} quantity`}
                                className="rounded-sm p-1 text-[#444444] hover:bg-white hover:text-[#800020]"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="min-w-[1.5rem] text-center font-mono font-semibold text-[#1C1917] tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => adjustMasterCraftQty(material.name, 1)}
                                aria-label={`Increase ${material.name} quantity`}
                                className="rounded-sm p-1 text-[#444444] hover:bg-white hover:text-[#800020]"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[#800020] tabular-nums">
                            {material.inspirationCost * qty}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[#1C1917] tabular-nums">
                            +{material.imbueCap * qty}
                          </td>
                          <td className="py-2 pr-3 text-right">
                            <button
                              type="button"
                              onClick={() => adjustMasterCraftQty(material.name, -qty)}
                              aria-label={`Remove ${material.name}`}
                              className="rounded-sm p-1 text-[#A8A29E] hover:text-[#800020]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Compact Crafting Materials Table (mirrors Magical Herbs) */}
          {(() => {
            const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
            const showMaterialActions =
              isCommittee ||
              filteredCraftMaterials.some((mat) => {
                const specificRule = findSpecificRuleItem(mat.name, inspectableItems);
                return (
                  specificRule &&
                  (specificRule.status === 'Under Review' || specificRule.status === 'Draft')
                );
              });
            const materialColSpan = showMaterialActions ? 8 : 7;
            const activeMatSortLabel = materialSort
              ? MATERIAL_SORT_COLUMNS.find((c) => c.key === materialSort.key)?.label ?? null
              : null;
            const activeMatGroupLabel =
              materialGroupBy !== 'none'
                ? MATERIAL_GROUP_OPTIONS.find((g) => g.value === materialGroupBy)?.label ?? null
                : null;
            const allMatGroupsCollapsed =
              Boolean(groupedCraftMaterials?.length) &&
              groupedCraftMaterials!.every((g) => materialCollapsedGroups.has(g.key));
            const openMatHeaderMenu = (
              e: React.MouseEvent,
              columnKey: MaterialSortKey,
              columnLabel: string
            ) => {
              e.preventDefault();
              e.stopPropagation();
              setCraftRecipeHeaderMenu(null);
              setMaterialHeaderMenu({
                x: e.clientX,
                y: e.clientY,
                columnKey,
                columnLabel,
              });
            };
            const handleSetMaterialGroup = (next: MaterialGroupBy) => {
              setMaterialGroupBy(next);
              setMaterialCollapsedGroups(new Set());
            };
            const toggleMatGroupCollapse = (groupKey: string) => {
              setMaterialCollapsedGroups((prev) => {
                const next = new Set(prev);
                if (next.has(groupKey)) next.delete(groupKey);
                else next.add(groupKey);
                return next;
              });
            };
            const renderMaterialRow = (mat: CraftingMaterial) => {
              const matchedSkill = mat.skillId
                ? skills.find((s) => s.id === mat.skillId) ?? null
                : null;
              const recipeCount = recipesByMaterial[mat.name]?.length ?? 0;
              const specificRule = findSpecificRuleItem(mat.name, inspectableItems);
              const hasProposal =
                specificRule &&
                (specificRule.status === 'Under Review' ||
                  specificRule.status === 'Draft');
              return (
                <tr
                  key={mat.itemId ?? mat.name}
                  onClick={() => setSelectedMaterialName(mat.name)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedMaterialName(mat.name);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`View details and recipes for ${mat.name}`}
                  className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                >
                  <td className="whitespace-nowrap py-2 pl-4 pr-3">
                    <p className="font-medium text-[#1C1917] group-hover:text-[#800020]">
                      {mat.name}
                    </p>
                    {getMaterialNameEn(mat.name) && (
                      <p className="text-[11px] italic text-[#6B6560]">
                        {getMaterialNameEn(mat.name)}
                      </p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {mat.rarity ? (
                      <span
                        className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${HERB_RARITY_STYLES[mat.rarity]}`}
                      >
                        {mat.rarity}
                      </span>
                    ) : (
                      <span className="font-mono text-[11px] text-[#6B6560]">—</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">
                    <p className="font-medium text-[#1C1917]">
                      {matchedSkill ? matchedSkill.nameNl : mat.requiredSkill}
                    </p>
                    <p className="text-[11px] italic text-[#6B6560]">
                      {matchedSkill
                        ? formatSkillEnLabel(matchedSkill)
                        : getSkillEn(mat.requiredSkill)}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-[#444444] tabular-nums">
                    {mat.inspirationCost}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-[#444444] tabular-nums">
                    {mat.imbueCap}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-[#444444] tabular-nums">
                    {recipeCount} {recipeCount === 1 ? 'recipe' : 'recipes'}
                  </td>
                  {showMaterialActions && (
                    <td
                      className="whitespace-nowrap px-3 py-2 text-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => openEditMaterialModal(mat)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] hover:border-[#800020]/40 hover:text-[#800020]"
                            title="Propose rule change"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => {
                              const formatted = formatMaterialProposalContent({
                                name: mat.name,
                                nameEn: getMaterialNameEn(mat.name) ?? undefined,
                                requiredSkill: mat.requiredSkill,
                                inspirationCost: mat.inspirationCost,
                                imbueCap: mat.imbueCap,
                              });
                              const affected = findAffectedMundaneRecipesForMaterial(
                                mat.name,
                                items
                              );
                              const affectedBlockNl =
                                affected.length > 0
                                  ? `\n\nGekoppelde Mundane Items in gebruik (${affected.length}):\n${affected
                                      .map(
                                        (rec) =>
                                          `- ${rec.name} [${rec.code}] (${rec.requiredSkill} · ${rec.cost})${
                                            rec.source === 'proposal'
                                              ? ` [${rec.proposalStatus ?? 'Proposal'}]`
                                              : ''
                                          }`
                                      )
                                      .join('\n')}`
                                  : '\n\nGebruikscheck: geen Mundane Item recepten gebruiken deze grondstof momenteel.';
                              const affectedBlockEn =
                                affected.length > 0
                                  ? `\n\nLinked Mundane Items using this material (${affected.length}):\n${affected
                                      .map(
                                        (rec) =>
                                          `- ${rec.name} [${rec.code}] (${getSkillEn(
                                            rec.requiredSkill
                                          )} · ${rec.cost})${
                                            rec.source === 'proposal'
                                              ? ` [${rec.proposalStatus ?? 'Proposal'}]`
                                              : ''
                                          }`
                                      )
                                      .join('\n')}`
                                  : '\n\nIn-use check: no Mundane Item recipes currently reference this material.';
                              const affectedTags = Array.from(
                                new Set(affected.map((rec) => rec.name))
                              );
                              setProposingTarget({
                                name: `${mat.name} Removal`,
                                descriptionNl: formatted.contentNl,
                                descriptionEn: formatted.contentEn,
                                sourceType: 'RuleDeletion',
                                category: 'Ambacht & Imbues',
                                sourceBook: `Crafting Materials (${mat.requiredSkill})`,
                                materialName: mat.name,
                                affectedMundaneItems: affected,
                              });
                              setPropCode(`${buildMaterialCode(mat.name, false)}-DEL`);
                              setPropTitleNl(`Verwijderingsvoorstel: ${mat.name}`);
                              setPropTitleEn(`Removal proposal: ${mat.name}`);
                              setPropContentNl(
                                `Voorstel om grondstof "${mat.name}" (${mat.requiredSkill}) te verwijderen.${affectedBlockNl}`
                              );
                              setPropContentEn(
                                `Proposal to remove crafting material "${mat.name}" (${getSkillEn(
                                  mat.requiredSkill
                                )}).${affectedBlockEn}`
                              );
                              setPropTags(
                                [
                                  mat.name,
                                  'Crafting Materials',
                                  'Removal Proposal',
                                  'Ambacht & Imbues',
                                  ...affectedTags,
                                ].join(', ')
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                            title="Propose deletion"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        )}
                        {hasProposal && (
                          <button
                            type="button"
                            onClick={() => setSelectedRuleId(specificRule.id)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                            title="Open proposal modal"
                          >
                            <Megaphone className="h-3 w-3" />
                            <span>Proposal</span>
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                  <td className="py-2 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                    <ChevronRight className="ml-auto h-4 w-4" />
                  </td>
                </tr>
              );
            };
            return (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                      Crafting Materials
                    </h2>
                    <span className="text-xs text-[#6B6560]">
                      Select a material for full details. Click column headers to sort, or right-click for grouping &amp; options.
                    </span>
                  </div>
                  {canPropose && (
                    <button
                      type="button"
                      onClick={openNewMaterialModal}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Propose new Crafting Material</span>
                    </button>
                  )}
                </div>

                {/* Materials Search & Filter Bar */}
                <div className="grid grid-cols-1 gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 md:grid-cols-12">
                  <div className="relative md:col-span-6">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
                    <input
                      type="text"
                      value={materialSearch}
                      onChange={(e) => setMaterialSearch(e.target.value)}
                      placeholder="Search materials or skill..."
                      aria-label="Search crafting materials"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <select
                      value={materialBook}
                      onChange={(e) => setMaterialBook(e.target.value)}
                      aria-label="Filter materials by skill"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      <option value="All">All skills</option>
                      {materialBooks.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={materialTier}
                      onChange={(e) => setMaterialTier(e.target.value as typeof materialTier)}
                      aria-label="Filter materials by tier"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      <option value="All">All tiers</option>
                      <option value="A">Tier A · Common</option>
                      <option value="B">Tier B · Scarce</option>
                      <option value="C">Tier C · Rare</option>
                    </select>
                  </div>
                </div>

                <ActiveTableViewBar
                  sortLabel={activeMatSortLabel}
                  sortDirection={materialSort?.direction ?? null}
                  groupLabel={activeMatGroupLabel}
                  groupCount={groupedCraftMaterials?.length ?? 0}
                  allCollapsed={allMatGroupsCollapsed}
                  onClearSort={() => setMaterialSort(null)}
                  onClearGroup={() => handleSetMaterialGroup('none')}
                  onToggleCollapseAll={() => {
                    if (!groupedCraftMaterials) return;
                    setMaterialCollapsedGroups(
                      allMatGroupsCollapsed
                        ? new Set()
                        : new Set(groupedCraftMaterials.map((g) => g.key))
                    );
                  }}
                  onResetAll={() => {
                    setMaterialSort(null);
                    handleSetMaterialGroup('none');
                  }}
                />

                {sortedCraftMaterials.length === 0 ? (
                  <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-8 text-center text-xs text-[#6B6560]">
                    No materials match your search or filters.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                    <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                          <SortableHeaderCell
                            columnKey="name"
                            label="Material"
                            sortState={materialSort}
                            onToggleSort={(k) => setMaterialSort((prev) => cycleSortState(prev, k))}
                            onOpenContextMenu={openMatHeaderMenu}
                            className="py-2 pl-4 pr-3 font-semibold"
                          />
                          <SortableHeaderCell
                            columnKey="rarity"
                            label="Rarity"
                            sortState={materialSort}
                            onToggleSort={(k) => setMaterialSort((prev) => cycleSortState(prev, k))}
                            onOpenContextMenu={openMatHeaderMenu}
                            className="px-3 py-2 font-semibold"
                          />
                          <SortableHeaderCell
                            columnKey="skill"
                            label="Primary Skill"
                            sortState={materialSort}
                            onToggleSort={(k) => setMaterialSort((prev) => cycleSortState(prev, k))}
                            onOpenContextMenu={openMatHeaderMenu}
                            className="px-3 py-2 font-semibold"
                          />
                          <SortableHeaderCell
                            columnKey="inspirationCost"
                            label="Insp / unit"
                            sortState={materialSort}
                            onToggleSort={(k) => setMaterialSort((prev) => cycleSortState(prev, k))}
                            onOpenContextMenu={openMatHeaderMenu}
                            className="px-3 py-2 font-semibold"
                          />
                          <SortableHeaderCell
                            columnKey="imbueCap"
                            label="Cap / unit"
                            sortState={materialSort}
                            onToggleSort={(k) => setMaterialSort((prev) => cycleSortState(prev, k))}
                            onOpenContextMenu={openMatHeaderMenu}
                            className="px-3 py-2 font-semibold"
                          />
                          <SortableHeaderCell
                            columnKey="recipeCount"
                            label="Recipes"
                            sortState={materialSort}
                            onToggleSort={(k) => setMaterialSort((prev) => cycleSortState(prev, k))}
                            onOpenContextMenu={openMatHeaderMenu}
                            className="px-3 py-2 font-semibold"
                          />
                          {showMaterialActions && (
                            <th className="px-3 py-2 font-semibold">Actions</th>
                          )}
                          <th className="w-8 py-2 pr-3" aria-label="Open material details" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBE6DF]">
                        {groupedCraftMaterials
                          ? groupedCraftMaterials.map((group) => {
                              const isCollapsed = materialCollapsedGroups.has(group.key);
                              return (
                                <React.Fragment key={group.key}>
                                  <tr className="bg-[#FAF9F7]">
                                    <td colSpan={materialColSpan} className="p-0">
                                      <button
                                        type="button"
                                        onClick={() => toggleMatGroupCollapse(group.key)}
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
                                          {group.rows.length === 1 ? 'material' : 'materials'}
                                        </span>
                                      </button>
                                    </td>
                                  </tr>
                                  {!isCollapsed && group.rows.map(renderMaterialRow)}
                                </React.Fragment>
                              );
                            })
                          : sortedCraftMaterials.map(renderMaterialRow)}
                      </tbody>
                    </table>
                  </div>
                )}

                <TableHeaderContextMenu
                  menu={materialHeaderMenu}
                  sortState={materialSort}
                  sortColumns={MATERIAL_SORT_COLUMNS}
                  groupBy={materialGroupBy}
                  groupOptions={MATERIAL_GROUP_OPTIONS}
                  noneGroupValue="none"
                  onSetSort={setMaterialSort}
                  onSetGroupBy={handleSetMaterialGroup}
                  onExpandAllGroups={() => setMaterialCollapsedGroups(new Set())}
                  onCollapseAllGroups={() => {
                    if (groupedCraftMaterials) {
                      setMaterialCollapsedGroups(
                        new Set(groupedCraftMaterials.map((g) => g.key))
                      );
                    }
                  }}
                  onResetAll={() => {
                    setMaterialSort(null);
                    handleSetMaterialGroup('none');
                  }}
                  onClose={() => setMaterialHeaderMenu(null)}
                />
              </div>
            );
          })()}

          {/* Mundane Item Crafting Table (mirrors Concoction Recipes) */}
          {(() => {
            const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
            const showCraftRecipeActions =
              isCommittee ||
              filteredCraftRecipes.some((rec) => {
                const specificRule = findSpecificRuleItem(rec.name, inspectableItems, rec.cost);
                return (
                  specificRule &&
                  (specificRule.status === 'Under Review' || specificRule.status === 'Draft')
                );
              });
            const recipeColSpan = showCraftRecipeActions ? 7 : 6;
            const activeRecipeSortLabel = craftRecipeSort
              ? CRAFT_RECIPE_SORT_COLUMNS.find((c) => c.key === craftRecipeSort.key)?.label ??
                null
              : null;
            const activeRecipeGroupLabel =
              craftRecipeGroupBy !== 'none'
                ? CRAFT_RECIPE_GROUP_OPTIONS.find((g) => g.value === craftRecipeGroupBy)?.label ??
                  null
                : null;
            const allRecipeGroupsCollapsed =
              Boolean(groupedCraftRecipes?.length) &&
              groupedCraftRecipes!.every((g) => craftRecipeCollapsedGroups.has(g.key));
            const openRecipeHeaderMenu = (
              e: React.MouseEvent,
              columnKey: CraftRecipeSortKey,
              columnLabel: string
            ) => {
              e.preventDefault();
              e.stopPropagation();
              setMaterialHeaderMenu(null);
              setCraftRecipeHeaderMenu({
                x: e.clientX,
                y: e.clientY,
                columnKey,
                columnLabel,
              });
            };
            const handleSetRecipeGroup = (next: CraftRecipeGroupBy) => {
              setCraftRecipeGroupBy(next);
              setCraftRecipeCollapsedGroups(new Set());
            };
            const toggleRecipeGroupCollapse = (groupKey: string) => {
              setCraftRecipeCollapsedGroups((prev) => {
                const next = new Set(prev);
                if (next.has(groupKey)) next.delete(groupKey);
                else next.add(groupKey);
                return next;
              });
            };
            const renderCraftRecipeRow = (rec: MundaneCraftRecipe) => {
              const matchedSkill = rec.skillId
                ? skills.find((s) => s.id === rec.skillId) ?? null
                : null;
              const specificRule = findSpecificRuleItem(
                rec.name,
                inspectableItems,
                rec.cost
              );
              const hasProposal =
                specificRule &&
                (specificRule.status === 'Under Review' ||
                  specificRule.status === 'Draft');
              return (
                <tr
                  key={rec.id}
                  onClick={() => setSelectedMundaneRecipeId(rec.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedMundaneRecipeId(rec.id);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`View details for ${rec.name}`}
                  className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                >
                  <td className="px-4 py-2.5 font-semibold text-[#1C1917] group-hover:text-[#800020]">
                    {rec.name}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <p className="font-medium text-[#1C1917]">
                      {matchedSkill ? matchedSkill.nameNl : rec.requiredSkill}
                    </p>
                    <p className="mt-0.5 italic text-[#6B6560]">
                      {matchedSkill
                        ? formatSkillEnLabel(matchedSkill)
                        : getSkillEn(rec.requiredSkill)}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[#800020] tabular-nums">
                    {parseCraftInsp(rec.cost)}
                  </td>
                  <td className="px-4 py-2.5 text-[#444444]">
                    {parseCraftMaterials(rec.cost)}
                  </td>
                  <td className="px-4 py-2.5 leading-relaxed">
                    <p className="whitespace-pre-line text-[#444444]">{rec.effectNl}</p>
                    <p className="mt-0.5 whitespace-pre-line italic text-[#6B6560]">
                      {rec.effectEn}
                    </p>
                  </td>
                  {showCraftRecipeActions && (
                    <td
                      className="whitespace-nowrap px-4 py-2.5 text-xs"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-1.5">
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => openEditMundaneModal(rec)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] hover:border-[#800020]/40 hover:text-[#800020]"
                            title="Propose rule change"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {isCommittee && (
                          <button
                            type="button"
                            onClick={() => {
                              const linked = findLinkedMaterialsForRecipe(
                                rec.cost,
                                rec.requiredSkill
                              );
                              const formatted = formatMundaneProposalContent({
                                name: rec.name,
                                requiredSkill: rec.requiredSkill,
                                cost: rec.cost,
                                effectNl: rec.effectNl,
                                effectEn: rec.effectEn,
                                linkedMaterials: linked,
                              });
                              setProposingTarget({
                                name: `${rec.name} Removal`,
                                descriptionNl: rec.effectNl,
                                descriptionEn: rec.effectEn,
                                sourceType: 'RuleDeletion',
                                category: 'Ambacht & Imbues',
                                sourceBook: `Mundane Item Crafting (${rec.requiredSkill})`,
                              });
                              setPropCode(
                                `${rec.code ?? buildMundaneCode(rec.name, rec.cost, false)}-DEL`
                              );
                              setPropTitleNl(`Verwijderingsvoorstel: ${rec.name}`);
                              setPropTitleEn(`Removal proposal: ${rec.name}`);
                              setPropContentNl(
                                `Voorstel om voorwerp "${rec.name}" (${rec.requiredSkill}, ${rec.cost}) te verwijderen.\n\nHuidige details:\n${formatted.contentNl}`
                              );
                              setPropContentEn(
                                `Proposal to remove mundane item "${rec.name}" (${getSkillEn(
                                  rec.requiredSkill
                                )}, ${rec.cost}).\n\nCurrent details:\n${formatted.contentEn}`
                              );
                              setPropTags(
                                Array.from(
                                  new Set([
                                    rec.name,
                                    `${rec.name} (${rec.cost})`,
                                    'Mundane Item Crafting',
                                    'Removal Proposal',
                                    'Ambacht & Imbues',
                                    ...linked.map((l) => l.material.name),
                                  ])
                                ).join(', ')
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                            title="Propose deletion"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        )}
                        {hasProposal && (
                          <button
                            type="button"
                            onClick={() => setSelectedRuleId(specificRule.id)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                            title="Open proposal modal"
                          >
                            <Megaphone className="h-3 w-3" />
                            <span>Proposal</span>
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                  <td className="py-2.5 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                    <ChevronRight className="ml-auto h-4 w-4" />
                  </td>
                </tr>
              );
            };
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                      Mundane Item Crafting
                    </h2>
                    <p className="mt-0.5 text-xs text-[#6B6560]">
                      Normale voorwerpen gemaakt met ambachtsvaardigheden (geen meesterwerk systeem). Click column headers to sort, or right-click for grouping &amp; options.
                    </p>
                  </div>
                  {canPropose && (
                    <button
                      type="button"
                      onClick={openNewMundaneModal}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Propose new Mundane Item</span>
                    </button>
                  )}
                </div>

                {/* Loresheet Notes Box */}
                <div className="space-y-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-4 text-xs text-[#444444]">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Mundane Crafting Rules &amp; Duration Notice
                  </p>
                  <p className="leading-relaxed">
                    Er zijn geen kaartjes voor deze voorwerpen, dus moeten ze gebruikt worden op dezelfde dag dat deze gemaakt zijn (slechts 1 dag houdbaar, zelfs als het effect van het voorwerp langer duurt dan een dag). Als een voorwerp een effect heeft dat langer dan een dag duurt (bijv. huwelijks juweel of boekbinder items), moet er een spelleider bij zijn om het effect te documenteren.
                  </p>
                  <p className="italic leading-relaxed text-[#6B6560]">
                    Note: These items have no physical cards and must be used on the same day they are crafted (valid for 1 day only, even if the effect lasts longer). If an item has an effect lasting longer than a day (e.g., Wedding Jewel or Bookbinder items), a Game Referee must be present to document the effect.
                  </p>
                </div>

                {/* Mundane Item Search & Filter Bar */}
                <div className="grid grid-cols-1 gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 md:grid-cols-12">
                  <div className="relative md:col-span-6">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
                    <input
                      type="text"
                      value={craftRecipeSearch}
                      onChange={(e) => setCraftRecipeSearch(e.target.value)}
                      placeholder="Search items, materials, or skill..."
                      aria-label="Search mundane item crafting recipes"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <select
                      value={craftRecipeBook}
                      onChange={(e) => setCraftRecipeBook(e.target.value)}
                      aria-label="Filter mundane item crafting recipes by skill"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      <option value="All">All skills</option>
                      {craftBooks.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <select
                      value={craftRecipeTier}
                      onChange={(e) => setCraftRecipeTier(e.target.value as typeof craftRecipeTier)}
                      aria-label="Filter crafting recipes by tier"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      <option value="All">All tiers</option>
                      <option value="A">Tier A</option>
                      <option value="B">Tier B</option>
                      <option value="C">Tier C</option>
                    </select>
                  </div>
                </div>

                <ActiveTableViewBar
                  sortLabel={activeRecipeSortLabel}
                  sortDirection={craftRecipeSort?.direction ?? null}
                  groupLabel={activeRecipeGroupLabel}
                  groupCount={groupedCraftRecipes?.length ?? 0}
                  allCollapsed={allRecipeGroupsCollapsed}
                  onClearSort={() => setCraftRecipeSort(null)}
                  onClearGroup={() => handleSetRecipeGroup('none')}
                  onToggleCollapseAll={() => {
                    if (!groupedCraftRecipes) return;
                    setCraftRecipeCollapsedGroups(
                      allRecipeGroupsCollapsed
                        ? new Set()
                        : new Set(groupedCraftRecipes.map((g) => g.key))
                    );
                  }}
                  onResetAll={() => {
                    setCraftRecipeSort(null);
                    handleSetRecipeGroup('none');
                  }}
                />

                <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] text-[#6B6560]">
                        <SortableHeaderCell
                          columnKey="name"
                          label="Name"
                          sortState={craftRecipeSort}
                          onToggleSort={(k) =>
                            setCraftRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openRecipeHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        <SortableHeaderCell
                          columnKey="skill"
                          label="Skill (NL / EN)"
                          sortState={craftRecipeSort}
                          onToggleSort={(k) =>
                            setCraftRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openRecipeHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        <SortableHeaderCell
                          columnKey="insp"
                          label="Insp."
                          sortState={craftRecipeSort}
                          onToggleSort={(k) =>
                            setCraftRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openRecipeHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        <SortableHeaderCell
                          columnKey="materials"
                          label="Materials"
                          sortState={craftRecipeSort}
                          onToggleSort={(k) =>
                            setCraftRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openRecipeHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        <SortableHeaderCell
                          columnKey="effect"
                          label="Effect (NL / EN)"
                          sortState={craftRecipeSort}
                          onToggleSort={(k) =>
                            setCraftRecipeSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openRecipeHeaderMenu}
                          className="px-4 py-2.5 font-medium"
                        />
                        {showCraftRecipeActions && (
                          <th className="px-4 py-2.5 font-medium">Actions</th>
                        )}
                        <th className="w-8 py-2.5 pr-3" aria-label="Open recipe details" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBE6DF]">
                      {sortedCraftRecipes.length === 0 ? (
                        <tr>
                          <td
                            colSpan={recipeColSpan}
                            className="px-4 py-8 text-center text-xs text-[#6B6560]"
                          >
                            No crafting recipes match your selected filters.
                          </td>
                        </tr>
                      ) : groupedCraftRecipes ? (
                        groupedCraftRecipes.map((group) => {
                          const isCollapsed = craftRecipeCollapsedGroups.has(group.key);
                          return (
                            <React.Fragment key={group.key}>
                              <tr className="bg-[#FAF9F7]">
                                <td colSpan={recipeColSpan} className="p-0">
                                  <button
                                    type="button"
                                    onClick={() => toggleRecipeGroupCollapse(group.key)}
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
                                      {group.rows.length === 1 ? 'recipe' : 'recipes'}
                                    </span>
                                  </button>
                                </td>
                              </tr>
                              {!isCollapsed && group.rows.map(renderCraftRecipeRow)}
                            </React.Fragment>
                          );
                        })
                      ) : (
                        sortedCraftRecipes.map(renderCraftRecipeRow)
                      )}
                    </tbody>
                  </table>
                </div>

                <TableHeaderContextMenu
                  menu={craftRecipeHeaderMenu}
                  sortState={craftRecipeSort}
                  sortColumns={CRAFT_RECIPE_SORT_COLUMNS}
                  groupBy={craftRecipeGroupBy}
                  groupOptions={CRAFT_RECIPE_GROUP_OPTIONS}
                  noneGroupValue="none"
                  onSetSort={setCraftRecipeSort}
                  onSetGroupBy={handleSetRecipeGroup}
                  onExpandAllGroups={() => setCraftRecipeCollapsedGroups(new Set())}
                  onCollapseAllGroups={() => {
                    if (groupedCraftRecipes) {
                      setCraftRecipeCollapsedGroups(
                        new Set(groupedCraftRecipes.map((g) => g.key))
                      );
                    }
                  }}
                  onResetAll={() => {
                    setCraftRecipeSort(null);
                    handleSetRecipeGroup('none');
                  }}
                  onClose={() => setCraftRecipeHeaderMenu(null)}
                />
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 6: IMBUES (Basic & Custom Subcategories) */}
      {(subTab === 'imbues-basic' || subTab === 'imbues-custom') && (() => {
        const showBasicSection = subTab === 'imbues-basic';
        const showCustomSection = subTab === 'imbues-custom';
        const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
        const getImbueProposal = (name: string) => {
          const specificRule = findSpecificRuleItem(
            name,
            inspectableItems,
            undefined,
            'imbue'
          );
          return specificRule &&
            (specificRule.status === 'Under Review' || specificRule.status === 'Draft')
            ? specificRule
            : null;
        };

        const standardProposalMap = new Map(
          filteredImbues.map((ins) => [ins.name, getImbueProposal(ins.name)])
        );
        const customProposalMap = new Map(
          filteredCustomImbues.map((ins) => [ins.name, getImbueProposal(ins.name)])
        );

        const showStandardImbueActions =
          isCommittee || Array.from(standardProposalMap.values()).some(Boolean);
        const showCustomImbueActions =
          isCommittee || Array.from(customProposalMap.values()).some(Boolean);
        const standardColSpan = showStandardImbueActions ? 6 : 5;
        const customColSpan = showCustomImbueActions ? 6 : 5;

        const sortedStandardImbues = sortImbueEntries(filteredImbues, imbueSort);
        const groupedStandardImbues = groupImbueEntries(
          sortedStandardImbues,
          imbueGroupBy,
          (ins) => Boolean(standardProposalMap.get(ins.name))
        );
        const activeImbueSortLabel = imbueSort
          ? IMBUE_SORT_COLUMNS.find((c) => c.key === imbueSort.key)?.label ?? null
          : null;
        const activeImbueGroupLabel =
          imbueGroupBy !== 'none'
            ? IMBUE_GROUP_OPTIONS.find((g) => g.value === imbueGroupBy)?.label ?? null
            : null;
        const allImbueGroupsCollapsed =
          Boolean(groupedStandardImbues?.length) &&
          groupedStandardImbues!.every((g) => imbueCollapsedGroups.has(g.key));

        const openImbueHeaderMenu = (
          e: React.MouseEvent,
          columnKey: ImbueSortKey,
          columnLabel: string
        ) => {
          e.preventDefault();
          e.stopPropagation();
          setImbueHeaderMenu({ x: e.clientX, y: e.clientY, columnKey, columnLabel });
        };

        const handleSetImbueGroupBy = (next: ImbueGroupBy) => {
          setImbueGroupBy(next);
          setImbueCollapsedGroups(new Set());
        };

        const toggleImbueGroupCollapse = (groupKey: string) => {
          setImbueCollapsedGroups((prev) => {
            const next = new Set(prev);
            if (next.has(groupKey)) next.delete(groupKey);
            else next.add(groupKey);
            return next;
          });
        };

        const sortedCustomImbues = sortImbueEntries(
          filteredCustomImbues,
          customImbueSort
        );
        const groupedCustomImbues = groupImbueEntries(
          sortedCustomImbues,
          customImbueGroupBy,
          (ins) => Boolean(customProposalMap.get(ins.name))
        );
        const activeCustomImbueSortLabel = customImbueSort
          ? IMBUE_SORT_COLUMNS.find((c) => c.key === customImbueSort.key)?.label ?? null
          : null;
        const activeCustomImbueGroupLabel =
          customImbueGroupBy !== 'none'
            ? IMBUE_GROUP_OPTIONS.find((g) => g.value === customImbueGroupBy)?.label ?? null
            : null;
        const allCustomImbueGroupsCollapsed =
          Boolean(groupedCustomImbues?.length) &&
          groupedCustomImbues!.every((g) => customImbueCollapsedGroups.has(g.key));

        const openCustomImbueHeaderMenu = (
          e: React.MouseEvent,
          columnKey: ImbueSortKey,
          columnLabel: string
        ) => {
          e.preventDefault();
          e.stopPropagation();
          setCustomImbueHeaderMenu({ x: e.clientX, y: e.clientY, columnKey, columnLabel });
        };

        const handleSetCustomImbueGroupBy = (next: ImbueGroupBy) => {
          setCustomImbueGroupBy(next);
          setCustomImbueCollapsedGroups(new Set());
        };

        const toggleCustomImbueGroupCollapse = (groupKey: string) => {
          setCustomImbueCollapsedGroups((prev) => {
            const next = new Set(prev);
            if (next.has(groupKey)) next.delete(groupKey);
            else next.add(groupKey);
            return next;
          });
        };

        const renderImbueRow = (
          ins: ImbueInscription,
          isCustom: boolean,
          showActions: boolean,
          proposalMap: Map<string, RulesetItem | null>,
          rowIndex: number
        ) => {
          const specificRule = proposalMap.get(ins.name) ?? null;
          const imbueKey =
            ins.itemId ?? `${isCustom ? 'custom' : 'basic'}-${ins.code ?? ins.name}-${rowIndex}`;
          return (
            <tr
              key={imbueKey}
              onClick={() => setSelectedImbueName(ins.itemId ?? ins.name)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedImbueName(ins.itemId ?? ins.name);
                }
              }}
              tabIndex={0}
              role="button"
              aria-label={`View details for ${ins.name}`}
              className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
            >
              <td className="w-[200px] max-w-[200px] py-2 pl-4 pr-3 align-top">
                <p className="font-medium leading-snug text-[#1C1917] group-hover:text-[#800020]">
                  {ins.name}
                </p>
                <p className="mt-0.5 text-[11px] italic leading-snug text-[#6B6560]">
                  {ins.nameEn}
                </p>
              </td>
              <td className="w-16 whitespace-nowrap px-2.5 py-2 align-top text-xs text-[#444444]">
                {ins.type}
              </td>
              <td className="w-[105px] max-w-[115px] px-2.5 py-2 align-top font-mono text-xs leading-snug text-[#800020] tabular-nums">
                {ins.costText}
              </td>
              <td className="min-w-[260px] px-3 py-2 align-top text-xs leading-relaxed">
                <p className="text-[#444444]">{ins.requirementsNl}</p>
                <p className="mt-0.5 italic text-[#6B6560]">{ins.requirementsEn}</p>
              </td>
              {showActions && (
                <td
                  className="w-1 whitespace-nowrap px-2.5 py-2 align-top text-xs"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1.5">
                    {isCommittee && (
                      <button
                        type="button"
                        onClick={() => openEditImbueModal(ins, isCustom)}
                        className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] hover:border-[#800020]/40 hover:text-[#800020]"
                        title="Propose rule change"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                    )}
                    {isCommittee && (
                      <button
                        type="button"
                        onClick={() => openDeleteImbueModal(ins, isCustom)}
                        className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-[10px] font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                        title="Propose deletion"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    )}
                    {specificRule && (
                      <button
                        type="button"
                        onClick={() => setSelectedRuleId(specificRule.id)}
                        className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                        title="Open proposal modal"
                      >
                        <Megaphone className="h-3 w-3" />
                        <span>Proposal</span>
                      </button>
                    )}
                  </div>
                </td>
              )}
              <td className="py-2 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                <ChevronRight className="ml-auto h-4 w-4" />
              </td>
            </tr>
          );
        };

        return (
          <div className="space-y-6">
            {/* Loresheet Imbue Inscriptions (Basic) */}
            {showBasicSection && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                    Imbue Inscriptions
                  </h2>
                  <span className="text-xs text-[#6B6560]">
                    Select an inscription for full cost, effect, and requirements.
                  </span>
                </div>
                {canPropose && (
                  <button
                    type="button"
                    onClick={() => openNewImbueModal(false)}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Propose new Imbue Inscription</span>
                  </button>
                )}
              </div>

              {/* Search & Type Filter Bar */}
              <div className="grid grid-cols-1 gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 md:grid-cols-12">
                <div className="relative md:col-span-9">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
                  <input
                    type="text"
                    value={imbueSearch}
                    onChange={(e) => setImbueSearch(e.target.value)}
                    placeholder="Search inscriptions, effects, or requirements..."
                    aria-label="Search imbue inscriptions"
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                  />
                </div>

                <div className="md:col-span-3">
                  <select
                    value={imbueTypeFilter}
                    onChange={(e) => setImbueTypeFilter(e.target.value as typeof imbueTypeFilter)}
                    aria-label="Filter inscriptions by type"
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  >
                    <option value="All">All types</option>
                    <option value="Rune">Rune</option>
                    <option value="Glyph">Glyph</option>
                    <option value="Both">Both</option>
                  </select>
                </div>
              </div>

              <ActiveTableViewBar
                sortLabel={activeImbueSortLabel}
                sortDirection={imbueSort?.direction ?? null}
                groupLabel={activeImbueGroupLabel}
                groupCount={groupedStandardImbues?.length ?? 0}
                allCollapsed={allImbueGroupsCollapsed}
                onClearSort={() => setImbueSort(null)}
                onClearGroup={() => handleSetImbueGroupBy('none')}
                onToggleCollapseAll={() => {
                  if (!groupedStandardImbues) return;
                  setImbueCollapsedGroups(
                    allImbueGroupsCollapsed
                      ? new Set()
                      : new Set(groupedStandardImbues.map((g) => g.key))
                  );
                }}
                onResetAll={() => {
                  setImbueSort(null);
                  handleSetImbueGroupBy('none');
                }}
              />

              {filteredImbues.length === 0 ? (
                <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-8 text-center text-xs text-[#6B6560]">
                  No imbue inscriptions match your search or filter.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                  <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                        <SortableHeaderCell
                          columnKey="name"
                          label="Inscription (NL / EN)"
                          sortState={imbueSort}
                          onToggleSort={(k) =>
                            setImbueSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openImbueHeaderMenu}
                          className="w-[200px] max-w-[200px] py-2 pl-4 pr-3 font-semibold"
                        />
                        <SortableHeaderCell
                          columnKey="type"
                          label="Type"
                          sortState={imbueSort}
                          onToggleSort={(k) =>
                            setImbueSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openImbueHeaderMenu}
                          className="w-16 px-2.5 py-2 font-semibold"
                        />
                        <SortableHeaderCell
                          columnKey="cost"
                          label="Cost"
                          sortState={imbueSort}
                          onToggleSort={(k) =>
                            setImbueSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openImbueHeaderMenu}
                          className="w-[105px] max-w-[115px] px-2.5 py-2 font-semibold"
                        />
                        <SortableHeaderCell
                          columnKey="requirements"
                          label="Requirements (NL / EN)"
                          sortState={imbueSort}
                          onToggleSort={(k) =>
                            setImbueSort((prev) => cycleSortState(prev, k))
                          }
                          onOpenContextMenu={openImbueHeaderMenu}
                          className="min-w-[260px] px-3 py-2 font-semibold"
                        />
                        {showStandardImbueActions && (
                          <th className="w-1 whitespace-nowrap px-2.5 py-2 font-semibold">Actions</th>
                        )}
                        <th className="w-7 py-2 pr-3" aria-label="Open inscription details" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBE6DF]">
                      {groupedStandardImbues
                        ? groupedStandardImbues.map((group) => {
                            const isCollapsed = imbueCollapsedGroups.has(group.key);
                            return (
                              <React.Fragment key={group.key}>
                                <tr className="bg-[#FAF9F7]">
                                  <td colSpan={standardColSpan} className="p-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleImbueGroupCollapse(group.key)}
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
                                        {group.rows.length === 1 ? 'inscription' : 'inscriptions'}
                                      </span>
                                    </button>
                                  </td>
                                </tr>
                                {!isCollapsed &&
                                  group.rows.map((ins, idx) =>
                                    renderImbueRow(
                                      ins,
                                      false,
                                      showStandardImbueActions,
                                      standardProposalMap,
                                      idx
                                    )
                                  )}
                              </React.Fragment>
                            );
                          })
                        : sortedStandardImbues.map((ins, idx) =>
                            renderImbueRow(
                              ins,
                              false,
                              showStandardImbueActions,
                              standardProposalMap,
                              idx
                            )
                          )}
                    </tbody>
                  </table>
                </div>
              )}

              <TableHeaderContextMenu
                menu={imbueHeaderMenu}
                sortState={imbueSort}
                sortColumns={IMBUE_SORT_COLUMNS}
                groupBy={imbueGroupBy}
                groupOptions={IMBUE_GROUP_OPTIONS}
                noneGroupValue="none"
                onSetSort={setImbueSort}
                onSetGroupBy={handleSetImbueGroupBy}
                onExpandAllGroups={() => setImbueCollapsedGroups(new Set())}
                onCollapseAllGroups={() => {
                  if (!groupedStandardImbues) return;
                  setImbueCollapsedGroups(
                    new Set(groupedStandardImbues.map((g) => g.key))
                  );
                }}
                onResetAll={() => {
                  setImbueSort(null);
                  handleSetImbueGroupBy('none');
                }}
                onClose={() => setImbueHeaderMenu(null)}
              />

              {proposedNewStandardImbues.length > 0 && (
                <div className="space-y-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#800020]">
                    Proposed New Imbue Inscriptions ({proposedNewStandardImbues.length})
                  </p>
                  <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-white">
                    {proposedNewStandardImbues.map((prop) => (
                      <div
                        key={prop.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-[#800020]">
                              {prop.code}
                            </span>
                            <span className="font-medium text-[#1C1917]">{prop.titleNl}</span>
                            <span
                              className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-medium ${STATUS_STYLES[prop.status]}`}
                            >
                              {prop.status}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[#6B6560]">{prop.sourceBook}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedRuleId(prop.id)}
                          className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                        >
                          <Megaphone className="h-3 w-3" />
                          <span>Proposal</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Custom Imbue Inscriptions (Committee & Moderator) */}
            {showCustomSection && isCommitteeUser && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                    Custom Imbue Inscriptions
                  </h2>
                  <p className="text-xs text-[#6B6560]">
                    Custom inscriptions submitted for rules-committee review.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[11px] text-[#6B6560] tabular-nums">
                    {filteredCustomImbues.length}{' '}
                    {filteredCustomImbues.length === 1 ? 'entry' : 'entries'}
                  </span>
                  {canPropose && (
                    <button
                      type="button"
                      onClick={() => openNewImbueModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Propose new Custom Imbue</span>
                    </button>
                  )}
                </div>
              </div>

              <ActiveTableViewBar
                sortLabel={activeCustomImbueSortLabel}
                sortDirection={customImbueSort?.direction ?? null}
                groupLabel={activeCustomImbueGroupLabel}
                groupCount={groupedCustomImbues?.length ?? 0}
                allCollapsed={allCustomImbueGroupsCollapsed}
                onClearSort={() => setCustomImbueSort(null)}
                onClearGroup={() => handleSetCustomImbueGroupBy('none')}
                onToggleCollapseAll={() => {
                  if (!groupedCustomImbues) return;
                  setCustomImbueCollapsedGroups(
                    allCustomImbueGroupsCollapsed
                      ? new Set()
                      : new Set(groupedCustomImbues.map((g) => g.key))
                  );
                }}
                onResetAll={() => {
                  setCustomImbueSort(null);
                  handleSetCustomImbueGroupBy('none');
                }}
              />

              <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                      <SortableHeaderCell
                        columnKey="name"
                        label="Inscription (NL / EN)"
                        sortState={customImbueSort}
                        onToggleSort={(k) =>
                          setCustomImbueSort((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openCustomImbueHeaderMenu}
                        className="w-[200px] max-w-[200px] py-2 pl-4 pr-3 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="type"
                        label="Type"
                        sortState={customImbueSort}
                        onToggleSort={(k) =>
                          setCustomImbueSort((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openCustomImbueHeaderMenu}
                        className="w-16 px-2.5 py-2 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="cost"
                        label="Cost"
                        sortState={customImbueSort}
                        onToggleSort={(k) =>
                          setCustomImbueSort((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openCustomImbueHeaderMenu}
                        className="w-[105px] max-w-[115px] px-2.5 py-2 font-semibold"
                      />
                      <SortableHeaderCell
                        columnKey="requirements"
                        label="Requirements (NL / EN)"
                        sortState={customImbueSort}
                        onToggleSort={(k) =>
                          setCustomImbueSort((prev) => cycleSortState(prev, k))
                        }
                        onOpenContextMenu={openCustomImbueHeaderMenu}
                        className="min-w-[260px] px-3 py-2 font-semibold"
                      />
                      {showCustomImbueActions && (
                        <th className="w-1 whitespace-nowrap px-2.5 py-2 font-semibold">Actions</th>
                      )}
                      <th className="w-7 py-2 pr-3" aria-label="Open inscription details" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {sortedCustomImbues.length === 0 ? (
                      <tr>
                        <td
                          colSpan={customColSpan}
                          className="px-4 py-8 text-center text-xs text-[#6B6560]"
                        >
                          No custom imbue inscriptions added yet.
                        </td>
                      </tr>
                    ) : groupedCustomImbues ? (
                      groupedCustomImbues.map((group) => {
                        const isCollapsed = customImbueCollapsedGroups.has(group.key);
                        return (
                          <React.Fragment key={group.key}>
                            <tr className="bg-[#FAF9F7]">
                              <td colSpan={customColSpan} className="p-0">
                                <button
                                  type="button"
                                  onClick={() => toggleCustomImbueGroupCollapse(group.key)}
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
                                    {group.rows.length === 1 ? 'inscription' : 'inscriptions'}
                                  </span>
                                </button>
                              </td>
                            </tr>
                            {!isCollapsed &&
                              group.rows.map((ins, idx) =>
                                renderImbueRow(
                                  ins,
                                  true,
                                  showCustomImbueActions,
                                  customProposalMap,
                                  idx
                                )
                              )}
                          </React.Fragment>
                        );
                      })
                    ) : (
                      sortedCustomImbues.map((ins, idx) =>
                        renderImbueRow(
                          ins,
                          true,
                          showCustomImbueActions,
                          customProposalMap,
                          idx
                        )
                      )
                    )}
                  </tbody>
                </table>
              </div>

              <TableHeaderContextMenu
                menu={customImbueHeaderMenu}
                sortState={customImbueSort}
                sortColumns={IMBUE_SORT_COLUMNS}
                groupBy={customImbueGroupBy}
                groupOptions={IMBUE_GROUP_OPTIONS}
                noneGroupValue="none"
                onSetSort={setCustomImbueSort}
                onSetGroupBy={handleSetCustomImbueGroupBy}
                onExpandAllGroups={() => setCustomImbueCollapsedGroups(new Set())}
                onCollapseAllGroups={() => {
                  if (!groupedCustomImbues) return;
                  setCustomImbueCollapsedGroups(
                    new Set(groupedCustomImbues.map((g) => g.key))
                  );
                }}
                onResetAll={() => {
                  setCustomImbueSort(null);
                  handleSetCustomImbueGroupBy('none');
                }}
                onClose={() => setCustomImbueHeaderMenu(null)}
              />

              {proposedCustomImbues.length > 0 && (
                <div className="space-y-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#800020]">
                    Proposed Custom Imbue Inscriptions ({proposedCustomImbues.length})
                  </p>
                  <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-white">
                    {proposedCustomImbues.map((prop) => (
                      <div
                        key={prop.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-[#800020]">
                              {prop.code}
                            </span>
                            <span className="font-medium text-[#1C1917]">{prop.titleNl}</span>
                            <span
                              className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-medium ${STATUS_STYLES[prop.status]}`}
                            >
                              {prop.status}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[#6B6560]">{prop.sourceBook}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedRuleId(prop.id)}
                          className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1 text-[10px] font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                        >
                          <Megaphone className="h-3 w-3" />
                          <span>Proposal</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            )}
            {showCustomSection && !isCommitteeUser && (
              <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-8 text-center text-xs text-[#6B6560]">
                {(() => {
                  const allowed = getAllowedRolesForSubcategory(
                    'imbues-custom',
                    subcategoryAccessRules
                  );
                  if (allowed.length === 0) {
                    return 'Custom Imbue Inscriptions are currently restricted.';
                  }
                  return `Custom Imbue Inscriptions are accessible to: ${allowed.join(', ')}.`;
                })()}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB 6: LANDS, PEOPLES & ARMIES */}
      {subTab === 'lands' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {lands.map((land) => (
              <div key={land.id} className="space-y-3 rounded-sm border border-[#EBE6DF] bg-white p-6">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-[#800020]">
                      {land.realm}
                    </p>
                    <h3 className="font-serif text-2xl font-semibold text-[#1C1917]">
                      {land.name}
                    </h3>
                  </div>
                  <span className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[10px] text-[#444444]">
                    {land.armyStrength}
                  </span>
                </div>
                <p className="text-xs text-[#444444]">
                  <span className="font-semibold text-[#1C1917]">Ruler:</span> {land.rulerTitle}
                </p>
                <p className="text-xs text-[#444444]">
                  <span className="font-semibold text-[#1C1917]">Owner benefit:</span>{' '}
                  {land.ownerBenefit}
                </p>
                <p className="text-xs text-[#444444]">
                  <span className="font-semibold text-[#1C1917]">Representative:</span>{' '}
                  {land.repBenefit}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {land.produces.map((p) => (
                    <span
                      key={p}
                      className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[10px] text-[#444444]"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-sm border border-[#EBE6DF] bg-white p-6">
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">Peoples</h2>
              <div className="mt-4 divide-y divide-[#EBE6DF] text-xs">
                {peoples.map((ppl) => (
                  <div key={ppl.id} className="py-3">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-[#1C1917]">{ppl.name}</span>
                      <span className="text-[#800020]">{ppl.homeland}</span>
                    </div>
                    <p className="mt-1 text-[#444444]">{ppl.traits}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-[#6B6560]">
                      Produce: {ppl.primaryProduce}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-6">
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">Army Mechanics</h2>
              <div className="mt-4 space-y-4">
                {ARMY_MECHANICS.map((step) => (
                  <div key={step.phase} className="border-b border-[#EBE6DF] pb-4 last:border-b-0 last:pb-0">
                    <h3 className="font-mono text-xs font-semibold text-[#800020]">{step.phase}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#444444]">{step.ruleNl}</p>
                    <p className="mt-0.5 text-xs italic text-[#6B6560]">{step.ruleEn}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      </>)}
        </div>
      </div>

      {/* Rule Detail Modal */}
      {selectedRule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setSelectedRuleId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rule-modal-title"
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-semibold text-[#800020]">
                    {selectedRule.code}
                  </span>
                  <span className="text-[#EBE6DF]">·</span>
                  <span className="font-mono text-[#6B6560]">{selectedRule.version}</span>
                  <span className="text-[#EBE6DF]">·</span>
                  <span className="text-[#6B6560]">{selectedRule.category}</span>
                  <span
                    className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLES[selectedRule.status]}`}
                  >
                    {selectedRule.status}
                  </span>
                </div>
                <h2
                  id="rule-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {selectedRule.titleNl}
                </h2>
                {selectedRule.titleEn && (
                  <p className="text-xs italic text-[#6B6560]">{selectedRule.titleEn}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedRuleId(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {isEditingSkillPointsModal ? (
                <form
                  id="sp-proposal-edit-form"
                  onSubmit={submitSkillPointsInlineEdit}
                  className="space-y-4"
                >
                  {isSkillPointsHeader ? (
                    <>
                      <div>
                        <label
                          htmlFor="sp-prop-header-nl"
                          className="mb-1 block text-xs font-medium text-[#444444]"
                        >
                          Title (Dutch / Primary) *
                        </label>
                        <input
                          id="sp-prop-header-nl"
                          type="text"
                          required
                          value={spEditTitleNl}
                          onChange={(e) => setSpEditTitleNl(e.target.value)}
                          placeholder="e.g. Startpunten en Progressie"
                          className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="sp-prop-header-en"
                          className="mb-1 block text-xs font-medium text-[#444444]"
                        >
                          English Subtext *
                        </label>
                        <input
                          id="sp-prop-header-en"
                          type="text"
                          required
                          value={spEditTitleEn}
                          onChange={(e) => setSpEditTitleEn(e.target.value)}
                          placeholder="e.g. Starting Points and Progression"
                          className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                        />
                      </div>
                    </>
                  ) : (
                    <ParagraphMarkupFields
                      contentNl={spEditContentNl}
                      contentEn={spEditContentEn}
                      onChangeNl={setSpEditContentNl}
                      onChangeEn={setSpEditContentEn}
                      idPrefix="sp-prop-edit"
                    />
                  )}
                  <div>
                    <label
                      htmlFor="sp-prop-edit-summary"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Revision Note (Optional)
                    </label>
                    <input
                      id="sp-prop-edit-summary"
                      type="text"
                      value={spEditSummary}
                      onChange={(e) => setSpEditSummary(e.target.value)}
                      placeholder="What changed in this proposal?"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </form>
              ) : (
                <>
              {isSelectedRuleDeletion && (
                <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/[0.04] px-3.5 py-2.5 text-xs text-[#991B1B]">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                    Deletion Proposal — Existing Item Removal
                  </p>
                  <p className="mt-0.5 text-[#444444]">
                    This proposal requests removing the existing item from the ruleset. The current item text is shown as <span className="font-medium">Before</span> and proposed removal as <span className="font-medium">After</span>.
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    {isSelectedRuleDeletion ? 'Existing Item & Removal (NL)' : 'Ruling Text (NL)'}
                  </p>
                  {selectedRule.status === 'Under Review' && selectedRuleDiff && (
                    <div className="flex items-center gap-2.5">
                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                        <span className="font-semibold text-[#15803D]">
                          +{selectedRuleDiff.nl.addedWords}
                        </span>
                        <span className="font-semibold text-[#B91C1C]">
                          −{selectedRuleDiff.nl.removedWords}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowRuleDiff((prev) => !prev)}
                        aria-pressed={showRuleDiff}
                        className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          showRuleDiff
                            ? 'border-[#800020] bg-[#800020] text-white hover:bg-[#650016]'
                            : 'border-[#EBE6DF] bg-white text-[#444444] hover:border-[#800020] hover:text-[#800020]'
                        }`}
                      >
                        <Columns2 className="h-3 w-3" />
                        <span>{showRuleDiff ? 'Hide Diff' : 'Show Diff'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {selectedRule.status === 'Under Review' &&
                showRuleDiff &&
                selectedRuleDiff ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2">
                      <div className="rounded-sm border border-[#DC2626]/25 bg-[#DC2626]/[0.03] p-3.5">
                        <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                          {isSelectedRuleDeletion ? 'Before (Existing Item)' : 'Before'}
                        </p>
                        {selectedRuleDiff.beforeNl ? (
                          <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                            {selectedRuleDiff.nl.tokens
                              .filter((t) => t.type !== 'added')
                              .map((t, idx) =>
                                t.type === 'removed' ? (
                                  <mark
                                    key={idx}
                                    className="rounded-sm bg-[#DC2626]/15 px-0.5 text-[#991B1B] line-through decoration-[#DC2626]/60"
                                  >
                                    {t.value}
                                  </mark>
                                ) : (
                                  <React.Fragment key={idx}>{t.value}</React.Fragment>
                                )
                              )}
                          </p>
                        ) : (
                          <p className="italic text-[#A8A29E]">No previous content (new entry)</p>
                        )}
                      </div>

                      <div className={`rounded-sm border p-3.5 ${
                        isSelectedRuleDeletion
                          ? 'border-[#DC2626]/25 bg-[#FAF9F7]'
                          : 'border-[#16A34A]/25 bg-[#16A34A]/[0.03]'
                      }`}>
                        <p className={`mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                          isSelectedRuleDeletion ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}>
                          {isSelectedRuleDeletion ? 'After (Proposed Deletion)' : 'Proposed'}
                        </p>
                        {!isSelectedRuleDeletion && selectedRule.contentNl ? (
                          <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                            {selectedRuleDiff.nl.tokens
                              .filter((t) => t.type !== 'removed')
                              .map((t, idx) =>
                                t.type === 'added' ? (
                                  <mark
                                    key={idx}
                                    className="rounded-sm bg-[#16A34A]/15 px-0.5 text-[#14532D]"
                                  >
                                    {t.value}
                                  </mark>
                                ) : (
                                  <React.Fragment key={idx}>{t.value}</React.Fragment>
                                )
                              )}
                          </p>
                        ) : (
                          <p className={`italic ${isSelectedRuleDeletion ? 'text-[#991B1B]' : 'text-[#A8A29E]'}`}>
                            {isSelectedRuleDeletion
                              ? 'Proposed for deletion — existing item will be removed.'
                              : 'Removed content'}
                          </p>
                        )}
                      </div>
                    </div>

                    {isSkillPointsRule && !isSelectedRuleDeletion && selectedRule.contentNl && (
                      <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                        <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                          Formatted Preview (NL)
                        </p>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-[#1C1917]">
                          {renderFormattedParagraph(selectedRule.contentNl)}
                        </p>
                      </div>
                    )}

                    {isSelectedRuleDeletion && selectedRule.contentNl && (
                      <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs">
                        <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                          Proposal Note &amp; Linked Details (NL)
                        </p>
                        <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                          {isSkillPointsRule
                            ? renderFormattedParagraph(selectedRule.contentNl)
                            : selectedRule.contentNl}
                        </p>
                      </div>
                    )}
                  </div>
                ) : isSelectedRuleDeletion && selectedRuleBaseline?.beforeNl ? (
                  <div className="space-y-3">
                    <div className="rounded-sm border border-[#DC2626]/25 bg-[#DC2626]/[0.03] p-3.5 text-sm">
                      <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                        Existing Item Proposed for Deletion
                      </p>
                      <p className="whitespace-pre-wrap leading-relaxed text-[#991B1B] line-through decoration-[#DC2626]/50">
                        {isSkillPointsRule
                          ? renderFormattedParagraph(selectedRuleBaseline.beforeNl)
                          : selectedRuleBaseline.beforeNl}
                      </p>
                    </div>
                    <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs">
                      <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                        Proposal Note &amp; Linked Details (NL)
                      </p>
                      <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                        {isSkillPointsRule
                          ? renderFormattedParagraph(selectedRule.contentNl)
                          : selectedRule.contentNl}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#1C1917]">
                    {isSkillPointsRule
                      ? renderFormattedParagraph(selectedRule.contentNl)
                      : selectedRule.contentNl}
                  </p>
                )}
              </div>

              {selectedRule.contentEn && (
                <div className="space-y-1.5 border-t border-[#EBE6DF] pt-4">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    {isSelectedRuleDeletion
                      ? 'Existing Item & Removal (EN)'
                      : isSkillPointsRule && !isSkillPointsHeader
                      ? 'Ruling Text (EN)'
                      : 'English Subtext'}
                  </p>
                  {selectedRule.status === 'Under Review' &&
                  showRuleDiff &&
                  selectedRuleDiff?.en ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 gap-3 text-sm italic md:grid-cols-2">
                        <div className="rounded-sm border border-[#DC2626]/25 bg-[#DC2626]/[0.03] p-3.5">
                          <p className="mb-2 font-mono text-[10px] font-semibold not-italic uppercase tracking-wider text-[#B91C1C]">
                            {isSelectedRuleDeletion ? 'Before (Existing Item)' : 'Before'}
                          </p>
                          {selectedRuleDiff.beforeEn ? (
                            <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                              {selectedRuleDiff.en.tokens
                                .filter((t) => t.type !== 'added')
                                .map((t, idx) =>
                                  t.type === 'removed' ? (
                                    <mark
                                      key={idx}
                                      className="rounded-sm bg-[#DC2626]/15 px-0.5 text-[#991B1B] line-through decoration-[#DC2626]/60"
                                    >
                                      {t.value}
                                    </mark>
                                  ) : (
                                    <React.Fragment key={idx}>{t.value}</React.Fragment>
                                  )
                                )}
                            </p>
                          ) : (
                            <p className="text-[#A8A29E]">No previous content (new entry)</p>
                          )}
                        </div>

                        <div className={`rounded-sm border p-3.5 ${
                          isSelectedRuleDeletion
                            ? 'border-[#DC2626]/25 bg-[#FAF9F7]'
                            : 'border-[#16A34A]/25 bg-[#16A34A]/[0.03]'
                        }`}>
                          <p className={`mb-2 font-mono text-[10px] font-semibold not-italic uppercase tracking-wider ${
                            isSelectedRuleDeletion ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}>
                            {isSelectedRuleDeletion ? 'After (Proposed Deletion)' : 'Proposed'}
                          </p>
                          {!isSelectedRuleDeletion && selectedRule.contentEn ? (
                            <p className="whitespace-pre-wrap leading-relaxed text-[#444444]">
                              {selectedRuleDiff.en.tokens
                                .filter((t) => t.type !== 'removed')
                                .map((t, idx) =>
                                  t.type === 'added' ? (
                                    <mark
                                      key={idx}
                                      className="rounded-sm bg-[#16A34A]/15 px-0.5 text-[#14532D]"
                                    >
                                      {t.value}
                                    </mark>
                                  ) : (
                                    <React.Fragment key={idx}>{t.value}</React.Fragment>
                                  )
                                )}
                            </p>
                          ) : (
                            <p className={isSelectedRuleDeletion ? 'text-[#991B1B]' : 'text-[#A8A29E]'}>
                              {isSelectedRuleDeletion
                                ? 'Proposed for deletion — existing item will be removed.'
                                : 'Removed content'}
                            </p>
                          )}
                        </div>
                      </div>

                      {isSkillPointsRule && !isSelectedRuleDeletion && selectedRule.contentEn && (
                        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 not-italic">
                          <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                            Formatted Preview (EN)
                          </p>
                          <p className="whitespace-pre-line text-sm leading-relaxed text-[#1C1917]">
                            {renderFormattedParagraph(selectedRule.contentEn)}
                          </p>
                        </div>
                      )}

                      {isSelectedRuleDeletion && selectedRule.contentEn && (
                        <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs not-italic">
                          <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                            Proposal Note &amp; Linked Details (EN)
                          </p>
                          <p className="whitespace-pre-wrap italic leading-relaxed text-[#444444]">
                            {isSkillPointsRule
                              ? renderFormattedParagraph(selectedRule.contentEn)
                              : selectedRule.contentEn}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p
                      className={`whitespace-pre-wrap text-sm leading-relaxed ${
                        isSkillPointsRule && !isSkillPointsHeader
                          ? 'text-[#1C1917]'
                          : 'italic text-[#444444]'
                      }`}
                    >
                      {isSkillPointsRule
                        ? renderFormattedParagraph(selectedRule.contentEn)
                        : selectedRule.contentEn}
                    </p>
                  )}
                </div>
              )}
                </>
              )}

              {selectedRuleLinkedMaterials.length > 0 && (
                <div className="space-y-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Linked Crafting Materials ({selectedRuleLinkedMaterials.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedRuleLinkedMaterials.map((mat) => (
                      <div
                        key={mat.name}
                        className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-semibold text-[#1C1917]">{mat.name}</span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="text-[#6B6560]">{mat.requiredSkill}</span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="font-mono text-[11px] text-[#800020] tabular-nums">
                          {mat.inspirationCost} Insp, +{mat.imbueCap} Cap
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedRuleAffectedMundaneItems.length > 0 && (
                <div className={`space-y-2 rounded-sm border p-3.5 ${
                  isSelectedRuleDeletion
                    ? 'border-[#D97706]/40 bg-[#D97706]/[0.05]'
                    : 'border-[#EBE6DF] bg-[#FAF9F7]'
                }`}>
                  <p className={`font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    isSelectedRuleDeletion ? 'text-[#B45309]' : 'text-[#6B6560]'
                  }`}>
                    {isSelectedRuleDeletion
                      ? `Affected / Linked Mundane Items (${selectedRuleAffectedMundaneItems.length})`
                      : `Linked Mundane Items Using This Material (${selectedRuleAffectedMundaneItems.length})`}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedRuleAffectedMundaneItems.map((rec) => (
                      <div
                        key={rec.key}
                        className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs"
                      >
                        <span className="font-mono text-[10px] font-semibold text-[#800020]">
                          {rec.code}
                        </span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="font-semibold text-[#1C1917]">{rec.name}</span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="text-[#6B6560]">{rec.requiredSkill}</span>
                        <span className="mx-1.5 text-[#EBE6DF]">·</span>
                        <span className="font-mono text-[11px] text-[#444444]">{rec.cost}</span>
                        {rec.source === 'proposal' && (
                          <span className="ml-1.5 rounded-sm border border-[#D97706]/30 bg-[#D97706]/10 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-[#B45309]">
                            {rec.proposalStatus ?? 'Proposal'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs sm:grid-cols-4">
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Source Book</p>
                  <p className="mt-0.5 font-medium text-[#1C1917]">{selectedRule.sourceBook}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Updated By</p>
                  <p className="mt-0.5 text-[#444444]">{selectedRule.updatedBy}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Updated</p>
                  <p className="mt-0.5 font-mono text-[#444444] tabular-nums">
                    {selectedRule.updatedAt}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Edition</p>
                  <p className="mt-0.5 font-mono text-[#1C1917]">{selectedRule.version}</p>
                </div>
              </div>

              {selectedRule.tags.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Tags
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedRule.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-2 py-0.5 font-mono text-[10px] text-[#6B6560]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              {isEditingSkillPointsModal ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsEditingSkillPointsModal(false)}
                    className="rounded-sm border border-[#EBE6DF] bg-white px-3.5 py-1.5 text-xs font-medium text-[#6B6560] hover:text-[#1C1917]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    form="sp-proposal-edit-form"
                    className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Save Changes</span>
                  </button>
                </>
              ) : (
                <>
              <div className="flex flex-wrap items-center gap-2">
                {canInlineEditSkillPoints && (
                  <button
                    type="button"
                    onClick={openSkillPointsInlineEdit}
                    className="inline-flex items-center gap-1.5 rounded-sm bg-[#800020] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#66001A]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Proposal</span>
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const ruleToEdit = selectedRule;
                      setSelectedRuleId(null);
                      onEditItem(ruleToEdit);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[#800020] bg-white px-3 py-1.5 text-xs font-semibold text-[#800020] transition-colors hover:bg-[#800020]/5"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>{canInlineEditSkillPoints ? 'Open in Workbench' : 'Edit Ruling'}</span>
                  </button>
                )}

                {canPropose &&
                  (selectedRule.status === 'Published' || selectedRule.status === 'Approved') && (
                    <button
                      type="button"
                      onClick={() => {
                        const ruleToProposeDelete = selectedRule;
                        setSelectedRuleId(null);
                        setProposingTarget({
                          name: `${ruleToProposeDelete.code} Removal`,
                          descriptionNl: ruleToProposeDelete.contentNl,
                          descriptionEn: ruleToProposeDelete.contentEn,
                          sourceType: 'RuleDeletion',
                          category: ruleToProposeDelete.category,
                          sourceBook: ruleToProposeDelete.sourceBook,
                        });
                        setPropCode(`${ruleToProposeDelete.code}-DEL`);
                        setPropTitleNl(`Verwijderingsvoorstel: ${ruleToProposeDelete.titleNl}`);
                        setPropTitleEn(
                          `Removal proposal: ${ruleToProposeDelete.titleEn || ruleToProposeDelete.titleNl}`
                        );
                        setPropContentNl(
                          `Voorstel om regel ${ruleToProposeDelete.code} (${ruleToProposeDelete.titleNl}) te verwijderen of archiveren.\n\nHuidige tekst:\n${ruleToProposeDelete.contentNl}`
                        );
                        setPropContentEn(
                          `Proposal to remove or archive rule ${ruleToProposeDelete.code} (${ruleToProposeDelete.titleEn || ruleToProposeDelete.titleNl}).\n\nCurrent text:\n${ruleToProposeDelete.contentEn}`
                        );
                        setPropTags(
                          [...ruleToProposeDelete.tags, 'Removal Proposal'].join(', ')
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                    >
                      <Megaphone className="h-3.5 w-3.5" />
                      <span>Propose Deletion</span>
                    </button>
                  )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedRuleId(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#800020]/50"
              >
                Close
              </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Herb Detail Modal */}
      {selectedHerb && (() => {
        const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
        const specificRule = findSpecificRuleItem(selectedHerb.name, inspectableItems);
        const activeProposal =
          specificRule &&
          (specificRule.status === 'Under Review' || specificRule.status === 'Draft')
            ? specificRule
            : null;
        return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setSelectedHerbName(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="herb-modal-title"
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${HERB_RARITY_STYLES[selectedHerb.rarity]}`}
                  >
                    {selectedHerb.rarity}
                  </span>
                  <span className="text-[#EBE6DF]">·</span>
                  <span className="text-[#6B6560]">{selectedHerb.primarySkill}</span>
                  {selectedHerb.replacesInspirationAt && (
                    <>
                      <span className="text-[#EBE6DF]">·</span>
                      <span className="font-mono font-semibold text-[#800020]">
                        {selectedHerb.replacesInspirationAt}:1 Swap
                      </span>
                    </>
                  )}
                </div>
                <h2
                  id="herb-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {selectedHerb.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedHerbName(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              <div className="space-y-1.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                  Herb Notes (NL / EN)
                </p>
                <p className="text-sm leading-relaxed text-[#1C1917]">{selectedHerb.loreNl}</p>
                <p className="text-xs italic leading-relaxed text-[#6B6560]">
                  {selectedHerb.loreEn}
                </p>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Rarity</p>
                  <p className="mt-0.5 font-medium text-[#1C1917]">{selectedHerb.rarity}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Primary Skill</p>
                  <p className="mt-0.5 font-medium text-[#1C1917]">{selectedHerb.primarySkill}</p>
                  <p className="text-[11px] italic text-[#6B6560]">
                    {getBookEn(selectedHerb.primarySkill)}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Inspiration Swap</p>
                  <p className="mt-0.5 font-mono text-[#444444] tabular-nums">
                    {selectedHerb.replacesInspirationAt
                      ? `${selectedHerb.replacesInspirationAt} herbs = 1 Insp`
                      : 'Not swappable'}
                  </p>
                </div>
              </div>

              {/* Known Recipes */}
              <div className="space-y-2">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                  Known Recipes Using {selectedHerb.name} ({selectedHerbRecipes.length})
                </p>

                {selectedHerbRecipes.length === 0 ? (
                  <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-6 text-center text-xs text-[#6B6560]">
                    No listed concoction recipes use this herb.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                    <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                          <th className="py-2 pl-3.5 pr-2 font-semibold">Recipe</th>
                          <th className="px-2.5 py-2 font-semibold">Skill (NL / EN)</th>
                          <th className="px-2.5 py-2 font-semibold">Insp.</th>
                          <th className="px-2.5 py-2 font-semibold">Herbs</th>
                          <th className="py-2 pl-2.5 pr-3.5 font-semibold">Effect (NL / EN)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBE6DF]">
                        {selectedHerbRecipes.map((rec) => {
                          const matchedSkill =
                            skills.find((s) => s.id === rec.skillId) ?? null;
                          return (
                          <tr key={rec.id}>
                            <td className="whitespace-nowrap py-2.5 pl-3.5 pr-2 font-semibold text-[#1C1917]">
                              {rec.name}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5">
                              <p className="text-[#444444]">
                                {matchedSkill ? matchedSkill.nameNl : rec.skill}
                              </p>
                              <p className="mt-0.5 italic text-[#6B6560]">
                                {matchedSkill
                                  ? formatSkillEnLabel(matchedSkill)
                                  : `${getBookEn(rec.skill)} ${rec.tier}`}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5 font-mono text-[#800020] tabular-nums">
                              {rec.inspiration}
                            </td>
                            <td className="px-2.5 py-2.5 text-[#444444]">
                              {rec.herbs.map((entry, idx) => {
                                const isMatch =
                                  entry.replace(/^\d+\s+/, '').trim().toLowerCase() ===
                                  selectedHerb.name.toLowerCase();
                                return (
                                  <React.Fragment key={`${rec.id}-${entry}`}>
                                    {idx > 0 && ', '}
                                    <span
                                      className={
                                        isMatch ? 'font-semibold text-[#800020]' : undefined
                                      }
                                    >
                                      {entry}
                                    </span>
                                  </React.Fragment>
                                );
                              })}
                            </td>
                            <td className="py-2.5 pl-2.5 pr-3.5 leading-relaxed">
                              <p className="text-[#444444]">{rec.effectNl}</p>
                              <p className="mt-0.5 italic text-[#6B6560]">{rec.effectEn}</p>
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {isCommittee && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedHerb;
                      setSelectedHerbName(null);
                      openEditHerbModal(target);
                    }}
                    className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
                    title="Propose rule change"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                )}
                {isCommittee && (
                  <button
                    type="button"
                    onClick={() => {
                      const herb = selectedHerb;
                      setSelectedHerbName(null);
                      setProposingTarget({
                        name: `${herb.name} Removal`,
                        descriptionNl: herb.loreNl,
                        descriptionEn: herb.loreEn,
                        sourceType: 'RuleDeletion',
                        category: 'Alchemie',
                        sourceBook: 'Alchemie & Kruiden V07-Draft',
                      });
                      setPropCode(
                        `VA-HERB-${herb.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}-DEL`
                      );
                      setPropTitleNl(`Verwijderingsvoorstel: ${herb.name}`);
                      setPropTitleEn(`Removal proposal: ${herb.name}`);
                      setPropContentNl(
                        `Voorstel om kruid "${herb.name}" (${herb.rarity}, ${herb.primarySkill}) te verwijderen.\n\nHuidige tekst:\n${herb.loreNl}`
                      );
                      setPropContentEn(
                        `Proposal to remove herb "${herb.name}" (${herb.rarity}, ${getBookEn(
                          herb.primarySkill
                        )}).\n\nCurrent text:\n${herb.loreEn}`
                      );
                      setPropTags(
                        `${herb.name}, Magical Herbs, Removal Proposal, Alchemie`
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                    title="Propose deletion"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                )}
                {activeProposal && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedHerbName(null);
                      setSelectedRuleId(activeProposal.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B45309] transition-colors hover:bg-[#D97706]/20"
                  >
                    <span>
                      Proposal (
                      {activeProposal.status === 'Draft' ? 'Draft' : 'In Review'})
                    </span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedHerbName(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] transition-colors hover:border-[#800020]/40 hover:text-[#800020]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Concoction Recipe Detail Modal */}
      {selectedRecipe && (() => {
        const matchedSkill =
          skills.find((s) => s.id === selectedRecipe.skillId) ?? null;
        const specificRule = findSpecificRuleItem(
          selectedRecipe.name,
          inspectableItems
        );
        const activeProposal =
          specificRule &&
          (specificRule.status === 'Under Review' ||
            specificRule.status === 'Draft')
            ? specificRule
            : null;
        const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
        return (
          <RecipeDetailModal
            recipe={selectedRecipe}
            matchedSkill={matchedSkill}
            onClose={() => {
              setLinkedRecipeSkillId(null);
              setSelectedRecipeId(null);
            }}
            onSelectSkill={(skill) => setLinkedRecipeSkillId(skill.id)}
            isCommittee={isCommittee}
            onEdit={() => {
              const target = selectedRecipe;
              setLinkedRecipeSkillId(null);
              setSelectedRecipeId(null);
              openEditConcoctionModal(target);
            }}
            onDelete={() => {
              const rec = selectedRecipe;
              const delSkillName = matchedSkill
                ? matchedSkill.nameNl
                : `${rec.skill} ${rec.tier}`;
              const delSkillNameEn = matchedSkill
                ? formatSkillEnLabel(matchedSkill)
                : `${getBookEn(rec.skill)} ${rec.tier}`;
              setLinkedRecipeSkillId(null);
              setSelectedRecipeId(null);
              setProposingTarget({
                name: `${rec.name} Removal`,
                descriptionNl: rec.effectNl,
                descriptionEn: rec.effectEn,
                sourceType: 'RuleDeletion',
                category: 'Alchemie',
                sourceBook: delSkillName,
              });
              setPropCode(
                `VA-ALC-${rec.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8)}-DEL`
              );
              setPropTitleNl(`Verwijderingsvoorstel: ${rec.name}`);
              setPropTitleEn(`Removal proposal: ${rec.name}`);
              setPropContentNl(
                `Voorstel om alchemierecept "${rec.name}" (${delSkillName}) te verwijderen.\n\nHuidige tekst:\n${rec.effectNl}`
              );
              setPropContentEn(
                `Proposal to remove alchemy recipe "${rec.name}" (${delSkillNameEn}).\n\nCurrent text:\n${rec.effectEn}`
              );
              setPropTags(
                `${rec.name}, Concoction Recipes, Removal Proposal, Alchemie`
              );
            }}
            activeProposal={activeProposal}
            onOpenProposal={(ruleId) => {
              setLinkedRecipeSkillId(null);
              setSelectedRecipeId(null);
              setSelectedRuleId(ruleId);
            }}
          />
        );
      })()}

      {/* Linked Skill Secondary Modal from Concoction Recipe (max depth = 2) */}
      {selectedRecipe && linkedRecipeSkill && (
        <SkillDetailModal
          skill={linkedRecipeSkill}
          linkedAbilities={spellTechniques.filter(
            (e) => e.skillId === linkedRecipeSkill.id
          )}
          linkedRecipes={alchemyRecipes.filter(
            (r) => r.skillId === linkedRecipeSkill.id
          )}
          isSecondary
          parentRecipeId={selectedRecipe.id}
          onSelectRecipe={(rec) => {
            setLinkedRecipeSkillId(null);
            setSelectedRecipeId(rec.id);
          }}
          onClose={() => setLinkedRecipeSkillId(null)}
        />
      )}

      {/* Material Detail Modal */}
      {selectedMaterial && (() => {
        const matchedSkill = selectedMaterial.skillId
          ? skills.find((s) => s.id === selectedMaterial.skillId) ?? null
          : null;
        const specificRule = findSpecificRuleItem(
          selectedMaterial.name,
          inspectableItems
        );
        const activeProposal =
          specificRule &&
          (specificRule.status === 'Under Review' ||
            specificRule.status === 'Draft')
            ? specificRule
            : null;
        const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
        return (
          <MaterialDetailModal
            material={selectedMaterial}
            matchedSkill={matchedSkill}
            recipes={selectedMaterialRecipes}
            proposedRecipes={selectedMaterialProposedRecipes}
            onClose={() => {
              setLinkedMaterialSkillId(null);
              setSelectedMaterialName(null);
            }}
            onSelectSkill={(skill) => setLinkedMaterialSkillId(skill.id)}
            onSelectRecipe={(rec) => {
              setLinkedMaterialSkillId(null);
              setSelectedMaterialName(null);
              setSelectedMundaneRecipeId(rec.id);
            }}
            isCommittee={isCommittee}
            onEdit={() => {
              const target = selectedMaterial;
              setLinkedMaterialSkillId(null);
              setSelectedMaterialName(null);
              openEditMaterialModal(target);
            }}
            onDelete={() => {
              const mat = selectedMaterial;
              setLinkedMaterialSkillId(null);
              setSelectedMaterialName(null);
              const formatted = formatMaterialProposalContent({
                name: mat.name,
                nameEn: getMaterialNameEn(mat.name) ?? undefined,
                requiredSkill: mat.requiredSkill,
                inspirationCost: mat.inspirationCost,
                imbueCap: mat.imbueCap,
              });
              const affected = findAffectedMundaneRecipesForMaterial(
                mat.name,
                items
              );
              const affectedBlockNl =
                affected.length > 0
                  ? `\n\nGekoppelde Mundane Items in gebruik (${affected.length}):\n${affected
                      .map(
                        (rec) =>
                          `- ${rec.name} [${rec.code}] (${rec.requiredSkill} · ${rec.cost})${
                            rec.source === 'proposal'
                              ? ` [${rec.proposalStatus ?? 'Proposal'}]`
                              : ''
                          }`
                      )
                      .join('\n')}`
                  : '\n\nGebruikscheck: geen Mundane Item recepten gebruiken deze grondstof momenteel.';
              const affectedBlockEn =
                affected.length > 0
                  ? `\n\nLinked Mundane Items using this material (${affected.length}):\n${affected
                      .map(
                        (rec) =>
                          `- ${rec.name} [${rec.code}] (${getSkillEn(
                            rec.requiredSkill
                          )} · ${rec.cost})${
                            rec.source === 'proposal'
                              ? ` [${rec.proposalStatus ?? 'Proposal'}]`
                              : ''
                          }`
                      )
                      .join('\n')}`
                  : '\n\nIn-use check: no Mundane Item recipes currently reference this material.';
              const affectedTags = Array.from(
                new Set(affected.map((rec) => rec.name))
              );
              setProposingTarget({
                name: `${mat.name} Removal`,
                descriptionNl: formatted.contentNl,
                descriptionEn: formatted.contentEn,
                sourceType: 'RuleDeletion',
                category: 'Ambacht & Imbues',
                sourceBook: `Crafting Materials (${mat.requiredSkill})`,
                materialName: mat.name,
                affectedMundaneItems: affected,
              });
              setPropCode(`${buildMaterialCode(mat.name, false)}-DEL`);
              setPropTitleNl(`Verwijderingsvoorstel: ${mat.name}`);
              setPropTitleEn(`Removal proposal: ${mat.name}`);
              setPropContentNl(
                `Voorstel om grondstof "${mat.name}" (${mat.requiredSkill}) te verwijderen.${affectedBlockNl}`
              );
              setPropContentEn(
                `Proposal to remove crafting material "${mat.name}" (${getSkillEn(
                  mat.requiredSkill
                )}).${affectedBlockEn}`
              );
              setPropTags(
                [
                  mat.name,
                  'Crafting Materials',
                  'Removal Proposal',
                  'Ambacht & Imbues',
                  ...affectedTags,
                ].join(', ')
              );
            }}
            activeProposal={activeProposal}
            onOpenProposal={(ruleId) => {
              setLinkedMaterialSkillId(null);
              setSelectedMaterialName(null);
              setSelectedRuleId(ruleId);
            }}
          />
        );
      })()}

      {/* Linked Skill Secondary Modal from Crafting Material (max depth = 2) */}
      {selectedMaterial && linkedMaterialSkill && (
        <SkillDetailModal
          skill={linkedMaterialSkill}
          linkedAbilities={spellTechniques.filter(
            (e) => e.skillId === linkedMaterialSkill.id
          )}
          linkedRecipes={alchemyRecipes.filter(
            (r) => r.skillId === linkedMaterialSkill.id
          )}
          linkedMaterials={craftingMaterials.filter(
            (m) => m.skillId === linkedMaterialSkill.id
          )}
          linkedMundaneRecipes={craftingRecipes.filter(
            (r) => r.skillId === linkedMaterialSkill.id
          )}
          isSecondary
          parentMaterialName={selectedMaterial.name}
          onSelectMaterial={(mat) => {
            setLinkedMaterialSkillId(null);
            setSelectedMaterialName(mat.name);
          }}
          onSelectMundaneRecipe={(rec) => {
            setLinkedMaterialSkillId(null);
            setSelectedMaterialName(null);
            setSelectedMundaneRecipeId(rec.id);
          }}
          onClose={() => setLinkedMaterialSkillId(null)}
        />
      )}

      {/* Mundane Item Crafting Detail Modal */}
      {selectedMundaneRecipe && (() => {
        const matchedSkill = selectedMundaneRecipe.skillId
          ? skills.find((s) => s.id === selectedMundaneRecipe.skillId) ??
            null
          : null;
        const specificRule = findSpecificRuleItem(
          selectedMundaneRecipe.name,
          inspectableItems,
          selectedMundaneRecipe.cost
        );
        const activeProposal =
          specificRule &&
          (specificRule.status === 'Under Review' ||
            specificRule.status === 'Draft')
            ? specificRule
            : null;
        const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
        return (
          <MundaneRecipeDetailModal
            recipe={selectedMundaneRecipe}
            matchedSkill={matchedSkill}
            onClose={() => {
              setLinkedMundaneSkillId(null);
              setSelectedMundaneRecipeId(null);
            }}
            onSelectSkill={(skill) => setLinkedMundaneSkillId(skill.id)}
            isCommittee={isCommittee}
            onEdit={() => {
              const target = selectedMundaneRecipe;
              setLinkedMundaneSkillId(null);
              setSelectedMundaneRecipeId(null);
              openEditMundaneModal(target);
            }}
            onDelete={() => {
              const rec = selectedMundaneRecipe;
              setLinkedMundaneSkillId(null);
              setSelectedMundaneRecipeId(null);
              const linked = findLinkedMaterialsForRecipe(
                rec.cost,
                rec.requiredSkill
              );
              const formatted = formatMundaneProposalContent({
                name: rec.name,
                requiredSkill: rec.requiredSkill,
                cost: rec.cost,
                effectNl: rec.effectNl,
                effectEn: rec.effectEn,
                linkedMaterials: linked,
              });
              setProposingTarget({
                name: `${rec.name} Removal`,
                descriptionNl: rec.effectNl,
                descriptionEn: rec.effectEn,
                sourceType: 'RuleDeletion',
                category: 'Ambacht & Imbues',
                sourceBook: `Mundane Item Crafting (${rec.requiredSkill})`,
              });
              setPropCode(`${rec.code ?? buildMundaneCode(rec.name, rec.cost, false)}-DEL`);
              setPropTitleNl(`Verwijderingsvoorstel: ${rec.name}`);
              setPropTitleEn(`Removal proposal: ${rec.name}`);
              setPropContentNl(
                `Voorstel om voorwerp "${rec.name}" (${rec.requiredSkill}, ${rec.cost}) te verwijderen.\n\nHuidige details:\n${formatted.contentNl}`
              );
              setPropContentEn(
                `Proposal to remove mundane item "${rec.name}" (${getSkillEn(
                  rec.requiredSkill
                )}, ${rec.cost}).\n\nCurrent details:\n${formatted.contentEn}`
              );
              setPropTags(
                Array.from(
                  new Set([
                    rec.name,
                    `${rec.name} (${rec.cost})`,
                    'Mundane Item Crafting',
                    'Removal Proposal',
                    'Ambacht & Imbues',
                    ...linked.map((l) => l.material.name),
                  ])
                ).join(', ')
              );
            }}
            activeProposal={activeProposal}
            onOpenProposal={(ruleId) => {
              setLinkedMundaneSkillId(null);
              setSelectedMundaneRecipeId(null);
              setSelectedRuleId(ruleId);
            }}
          />
        );
      })()}

      {/* Linked Skill Secondary Modal from Mundane Item Crafting (max depth = 2) */}
      {selectedMundaneRecipe && linkedMundaneSkill && (
        <SkillDetailModal
          skill={linkedMundaneSkill}
          linkedAbilities={spellTechniques.filter(
            (e) => e.skillId === linkedMundaneSkill.id
          )}
          linkedRecipes={alchemyRecipes.filter(
            (r) => r.skillId === linkedMundaneSkill.id
          )}
          linkedMaterials={craftingMaterials.filter(
            (m) => m.skillId === linkedMundaneSkill.id
          )}
          linkedMundaneRecipes={craftingRecipes.filter(
            (r) => r.skillId === linkedMundaneSkill.id
          )}
          isSecondary
          parentMundaneRecipeId={selectedMundaneRecipe.id}
          onSelectMaterial={(mat) => {
            setLinkedMundaneSkillId(null);
            setSelectedMundaneRecipeId(null);
            setSelectedMaterialName(mat.name);
          }}
          onSelectMundaneRecipe={(rec) => {
            setLinkedMundaneSkillId(null);
            setSelectedMundaneRecipeId(rec.id);
          }}
          onClose={() => setLinkedMundaneSkillId(null)}
        />
      )}

      {/* Imbue Inscription Detail Modal */}
      {selectedImbue && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/55 p-4 backdrop-blur-[2px]"
          onClick={() => setSelectedImbueName(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="imbue-modal-title"
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#D8D1C7] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Accent Bar */}
            <div className="h-1 w-full bg-[#800020]" />

            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-5">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-semibold uppercase tracking-[0.14em] text-[#800020]">
                    {selectedImbue.isCustom ? 'Custom Imbue' : 'Imbue Inscription'}
                  </span>
                  {selectedImbue.code && (
                    <>
                      <span className="text-[#C8C0B6]">·</span>
                      <span className="font-mono text-[10px] text-[#6B6560]">
                        {selectedImbue.code}
                      </span>
                    </>
                  )}
                </div>
                <h2
                  id="imbue-modal-title"
                  className="font-serif text-2xl font-bold leading-tight text-[#1C1917]"
                >
                  {selectedImbue.name}
                </h2>
                {selectedImbue.nameEn && selectedImbue.nameEn !== selectedImbue.name && (
                  <p className="text-sm italic text-[#6B6560]">{selectedImbue.nameEn}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedImbueName(null)}
                aria-label="Close modal"
                className="shrink-0 rounded-sm border border-[#EBE6DF] bg-white p-1.5 text-[#6B6560] transition-colors hover:border-[#800020]/40 hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Metadata Strip */}
              <div className="grid grid-cols-3 divide-x divide-[#EBE6DF] overflow-hidden rounded-sm border border-[#EBE6DF] bg-[#FAF9F7]">
                <div className="px-4 py-3">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Type
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#1C1917]">
                    {selectedImbue.type}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Cost
                  </p>
                  <p className="mt-1 font-mono text-base font-bold text-[#800020] tabular-nums">
                    {selectedImbue.costText || '—'}
                  </p>
                </div>
                <div className="px-4 py-3">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Registry
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#1C1917]">
                    {selectedImbue.isCustom ? 'Custom' : 'Basic'}
                  </p>
                </div>
              </div>

              {/* Effect Block */}
              <div className="rounded-sm border border-[#EBE6DF] border-l-[3px] border-l-[#800020] bg-[#FAF9F7]/70 p-4 space-y-2.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#800020]">
                  Effect
                </p>
                <div className="space-y-2">
                  <div>
                    <span className="mr-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                      NL
                    </span>
                    <span className="text-sm leading-relaxed text-[#1C1917]">
                      {selectedImbue.effectNl || '—'}
                    </span>
                  </div>
                  {selectedImbue.effectEn && (
                    <div className="border-t border-[#EBE6DF]/80 pt-2">
                      <span className="mr-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                        EN
                      </span>
                      <span className="text-xs italic leading-relaxed text-[#444444]">
                        {selectedImbue.effectEn}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Linked Call & Imbue Category Group */}
              <div className="space-y-2.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                  Linked Call &amp; Grouping Category
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div
                    className={`rounded-sm border p-3.5 text-xs ${
                      selectedImbueLinkedCall
                        ? 'border-[#800020]/30 bg-white'
                        : 'border-dashed border-[#D8D1C7] bg-[#FAF9F7]/50'
                    }`}
                  >
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                      Linked Call
                    </p>
                    {selectedImbueLinkedCall ? (
                      <div className="mt-1.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-sm font-bold text-[#800020]">
                            {selectedImbueLinkedCall.name}
                          </span>
                          <span className="rounded-sm bg-[#FAF9F7] px-1.5 py-0.5 font-mono text-[10px] text-[#6B6560] border border-[#EBE6DF]">
                            {selectedImbueLinkedCall.type}
                          </span>
                        </div>
                        <p className="leading-relaxed text-[#444444]">
                          {selectedImbueLinkedCall.descriptionNl}
                        </p>
                        {selectedImbueLinkedCall.descriptionEn &&
                          selectedImbueLinkedCall.descriptionEn !==
                            selectedImbueLinkedCall.descriptionNl && (
                            <p className="italic leading-relaxed text-[#6B6560]">
                              {selectedImbueLinkedCall.descriptionEn}
                            </p>
                          )}
                      </div>
                    ) : (
                      <p className="mt-1 italic text-[#8A827A]">Not linked to a Call</p>
                    )}
                  </div>

                  <div
                    className={`rounded-sm border p-3.5 text-xs ${
                      selectedImbueLinkedGroupDef
                        ? 'border-[#800020]/30 bg-white'
                        : 'border-dashed border-[#D8D1C7] bg-[#FAF9F7]/50'
                    }`}
                  >
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                      Imbue Category Group
                    </p>
                    {selectedImbueLinkedGroupDef ? (
                      <div className="mt-1.5 space-y-1">
                        <p className="text-sm font-semibold text-[#1C1917]">
                          {selectedImbueLinkedGroupDef.name}
                        </p>
                        <p className="leading-relaxed text-[#444444]">
                          {selectedImbueLinkedGroupDef.descriptionNl ||
                            selectedImbueLinkedGroupDef.summaryNl}
                        </p>
                        {selectedImbueLinkedGroupDef.descriptionEn &&
                          selectedImbueLinkedGroupDef.descriptionEn !==
                            selectedImbueLinkedGroupDef.descriptionNl && (
                            <p className="italic leading-relaxed text-[#6B6560]">
                              {selectedImbueLinkedGroupDef.descriptionEn}
                            </p>
                          )}
                      </div>
                    ) : (
                      <p className="mt-1 italic text-[#8A827A]">
                        Not linked to a Category Group
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Requirements Block */}
              <div className="space-y-2 border-t border-[#EBE6DF] pt-4">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6B6560]">
                  Requirements
                </p>
                <div className="space-y-1.5 text-sm">
                  <p className="leading-relaxed text-[#444444]">
                    {selectedImbue.requirementsNl || '—'}
                  </p>
                  {selectedImbue.requirementsEn &&
                    selectedImbue.requirementsEn !== selectedImbue.requirementsNl && (
                      <p className="text-xs italic leading-relaxed text-[#6B6560]">
                        {selectedImbue.requirementsEn}
                      </p>
                    )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {Boolean(currentUser?.roles.includes('Committee')) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedImbue;
                      const isCustom = Boolean(
                        target.isCustom ??
                          customImbues.some((c) => c.name === target.name)
                      );
                      setSelectedImbueName(null);
                      openEditImbueModal(target, isCustom);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[#800020] bg-white px-3 py-1.5 text-xs font-semibold text-[#800020] hover:bg-[#800020]/5"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                )}
                {Boolean(currentUser?.roles.includes('Committee')) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedImbue;
                      const isCustom = Boolean(
                        target.isCustom ??
                          customImbues.some((c) => c.name === target.name)
                      );
                      setSelectedImbueName(null);
                      openDeleteImbueModal(target, isCustom);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#6B6560] hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                )}
                {selectedImbueProposal && (
                  <button
                    type="button"
                    onClick={() => {
                      const propId = selectedImbueProposal.id;
                      setSelectedImbueName(null);
                      setSelectedRuleId(propId);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-sm border border-[#D97706]/40 bg-[#D97706]/10 px-3 py-1.5 text-xs font-semibold text-[#B45309] hover:bg-[#D97706]/20"
                  >
                    <Megaphone className="h-3.5 w-3.5" />
                    <span>Proposal ({selectedImbueProposal.status})</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedImbueName(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#800020]/50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Propose Rule Change Pre-filled Modal */}
      {proposingTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setProposingTarget(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="propose-target-modal-title"
            onSubmit={handleQuickProposalSubmit}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#800020]">
                  {proposingTarget.sourceType === 'RuleDeletion'
                    ? 'New Draft Deletion Proposal'
                    : 'New Draft Proposal'}
                </p>
                <h2
                  id="propose-target-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {proposingTarget.sourceType === 'RuleDeletion'
                    ? `Propose Deletion: ${proposingTarget.name.replace(/ Removal$/, '')}`
                    : proposingTarget.isNew
                    ? `Propose New Item: ${proposingTarget.name.replace(/^New\s+/i, '')}`
                    : `Propose Rule Change: ${proposingTarget.name}`}
                </h2>
                <p className="text-xs text-[#6B6560]">
                  {proposingTarget.isNew ? (
                    <>
                      Submitted as a <span className="font-mono">Draft</span> proposal in{' '}
                      <span className="font-medium text-[#1C1917]">
                        {proposingTarget.category ?? 'Spreuken & Technieken'}
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      Submitted as <span className="font-mono">Draft</span> proposal. Once submitted, the Proposal button will appear.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProposingTarget(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {proposingTarget.sourceType === 'RuleDeletion' && (
                <div className="rounded-sm border border-[#DC2626]/30 bg-[#DC2626]/[0.04] p-3.5 text-xs">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                    Existing Item Proposed for Deletion
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap leading-relaxed text-[#991B1B] line-through decoration-[#DC2626]/50">
                    {proposingTarget.descriptionNl}
                  </p>
                </div>
              )}

              {proposingTarget.sourceType === 'RuleDeletion' &&
                proposingTarget.materialName && (
                  proposingTarget.affectedMundaneItems &&
                  proposingTarget.affectedMundaneItems.length > 0 ? (
                    <div className="space-y-2 rounded-sm border border-[#D97706]/40 bg-[#D97706]/[0.06] p-3.5 text-xs">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#B45309]">
                        Material In Use — Linked Mundane Items (
                        {proposingTarget.affectedMundaneItems.length})
                      </p>
                      <p className="text-[#444444]">
                        <span className="font-semibold text-[#1C1917]">
                          {proposingTarget.materialName}
                        </span>{' '}
                        is currently used by the following Mundane Item recipes. They are automatically listed and linked in this deletion proposal:
                      </p>
                      <div className="space-y-1.5 pt-1">
                        {proposingTarget.affectedMundaneItems.map((rec) => (
                          <div
                            key={rec.key}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-[10px] font-semibold text-[#800020]">
                                {rec.code}
                              </span>
                              <span className="font-semibold text-[#1C1917]">{rec.name}</span>
                              {rec.source === 'proposal' && (
                                <span className="rounded-sm border border-[#D97706]/30 bg-[#D97706]/10 px-1 py-0.5 font-mono text-[9px] font-semibold uppercase text-[#B45309]">
                                  {rec.proposalStatus ?? 'Proposal'}
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[11px] text-[#6B6560]">
                              {rec.requiredSkill} · {rec.cost}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3.5 py-2.5 text-xs text-[#6B6560]">
                      In-use check: no Mundane Item recipes currently reference{' '}
                      <span className="font-semibold text-[#1C1917]">
                        {proposingTarget.materialName}
                      </span>
                      .
                    </div>
                  )
                )}

              {proposingTarget.isNew && proposingTarget.name === 'New Definition' && (
                <div>
                  <label
                    htmlFor="prop-def-category"
                    className="mb-1 block text-xs font-medium text-[#444444]"
                  >
                    Rule Category *
                  </label>
                  <select
                    id="prop-def-category"
                    value={propDefCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as 'Spell Type' | 'Spell Range' | 'Spell Duration';
                      setPropDefCategory(nextCat);
                      setProposingTarget((prev) =>
                        prev ? { ...prev, sourceBook: `Definitions — ${nextCat} V07-Draft` } : prev
                      );
                      setPropTags(`Definitions, ${nextCat}, Spreuken & Technieken, New Definition`);
                    }}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  >
                    <option value="Spell Type">Spell Type</option>
                    <option value="Spell Range">Spell Range</option>
                    <option value="Spell Duration">Spell Duration</option>
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">Rule Code</label>
                  <input
                    type="text"
                    value={propCode}
                    onChange={(e) => {
                      setPropCodeTouched(true);
                      setPropCode(e.target.value);
                    }}
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 font-mono text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">Tags (comma separated)</label>
                  <input
                    type="text"
                    value={propTags}
                    onChange={(e) => setPropTags(e.target.value)}
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">Dutch Title</label>
                  <input
                    type="text"
                    required
                    value={propTitleNl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPropTitleNl(val);
                      if (proposingTarget.isNew && !propCodeTouched) {
                        const slug = val.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12);
                        const isGeneralDef = proposingTarget.name === 'New General Definition';
                        const isSkillDef = proposingTarget.name === 'New Skill Definition';
                        const isImbueDef = proposingTarget.name === 'New Imbue Definition';
                        const isDef = proposingTarget.name === 'New Definition';
                        const prefix = isGeneralDef
                          ? 'VA-GENDEF-NEW-'
                          : isSkillDef
                          ? 'VA-SKDEF-NEW-'
                          : isImbueDef
                          ? 'VA-IMBDEF-NEW-'
                          : isDef
                          ? 'VA-DEF-NEW-'
                          : 'VA-SPT-NEW-';
                        const fallback = isGeneralDef
                          ? 'VA-GENDEF-NEW-ITEM'
                          : isSkillDef
                          ? 'VA-SKDEF-NEW-ITEM'
                          : isImbueDef
                          ? 'VA-IMBDEF-NEW-ITEM'
                          : isDef
                          ? 'VA-DEF-NEW-ITEM'
                          : 'VA-SPT-NEW-RULE';
                        setPropCode(slug ? `${prefix}${slug}` : fallback);
                      }
                    }}
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">English Title</label>
                  <input
                    type="text"
                    value={propTitleEn}
                    onChange={(e) => setPropTitleEn(e.target.value)}
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#444444]">
                  {proposingTarget.sourceType === 'RuleDeletion'
                    ? 'Deletion Rationale & Linked Details (NL)'
                    : 'Dutch Rule Text'}
                </label>
                <textarea
                  required
                  rows={4}
                  value={propContentNl}
                  onChange={(e) => setPropContentNl(e.target.value)}
                  className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#444444]">
                  {proposingTarget.sourceType === 'RuleDeletion'
                    ? 'Deletion Rationale & Linked Details (EN)'
                    : 'English Rule Text'}
                </label>
                <textarea
                  rows={3}
                  value={propContentEn}
                  onChange={(e) => setPropContentEn(e.target.value)}
                  className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setProposingTarget(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#444444]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-sm bg-[#800020] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#650016]"
              >
                Submit as Draft Proposal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Structured Crafting Material & Mundane Item Proposal Modal */}
      {craftingModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setCraftingModal(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="crafting-proposal-modal-title"
            onSubmit={handleCraftingProposalSubmit}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#800020]">
                  {craftingModal.isNew
                    ? 'New Draft Proposal'
                    : 'Propose Change (Draft)'}
                </p>
                <h2
                  id="crafting-proposal-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {craftingModal.mode === 'material'
                    ? craftingModal.isNew
                      ? 'Propose New Crafting Material'
                      : `Edit Crafting Material: ${craftingModal.targetName}`
                    : craftingModal.isNew
                    ? 'Propose New Mundane Item'
                    : `Edit Mundane Item: ${craftingModal.targetName}`}
                </h2>
                <p className="text-xs text-[#6B6560]">
                  Submitted as a <span className="font-mono">Draft</span> proposal in{' '}
                  <span className="font-medium text-[#1C1917]">Ambacht &amp; Imbues</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCraftingModal(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {craftingModal.mode === 'material' ? (
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Material Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={craftMatName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCraftMatName(val);
                        if (!craftMatCodeTouched) {
                          setCraftMatCode(buildMaterialCode(val, craftingModal.isNew));
                        }
                      }}
                      placeholder="e.g. Adamantite"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      English Name (optional)
                    </label>
                    <input
                      type="text"
                      value={craftMatNameEn}
                      onChange={(e) => setCraftMatNameEn(e.target.value)}
                      placeholder="If different from NL name"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-7">
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Required Crafting Skill *
                    </label>
                    <select
                      value={craftMatSkill}
                      onChange={(e) => {
                        const nextSkill = e.target.value;
                        setCraftMatSkill(nextSkill);
                        if (nextSkill !== UNIVERSAL_CRAFT_SKILL) {
                          setCraftMatRarity(craftMatTier === 'A' ? 'Common' : craftMatTier === 'B' ? 'Scarce' : 'Rare');
                        }
                      }}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                    >
                      {CRAFT_SKILL_OPTIONS.map((skill) => (
                        <option key={skill} value={skill}>
                          {skill} ({getBookEn(skill)})
                        </option>
                      ))}
                      <option value={UNIVERSAL_CRAFT_SKILL}>
                        {UNIVERSAL_CRAFT_SKILL} (Any crafting skill)
                      </option>
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Tier *
                    </label>
                    <select
                      value={craftMatSkill === UNIVERSAL_CRAFT_SKILL ? '—' : craftMatTier}
                      disabled={craftMatSkill === UNIVERSAL_CRAFT_SKILL}
                      onChange={(e) => {
                        const nextTier = e.target.value as 'A' | 'B' | 'C';
                        setCraftMatTier(nextTier);
                        setCraftMatRarity(nextTier === 'A' ? 'Common' : nextTier === 'B' ? 'Scarce' : 'Rare');
                      }}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm disabled:bg-[#FAF9F7] disabled:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                    >
                      {craftMatSkill === UNIVERSAL_CRAFT_SKILL ? (
                        <option value="—">Any / Universal</option>
                      ) : (
                        <>
                          <option value="A">Tier A</option>
                          <option value="B">Tier B</option>
                          <option value="C">Tier C</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Rarity
                    </label>
                    <select
                      value={craftMatRarity}
                      onChange={(e) => setCraftMatRarity(e.target.value as 'Common' | 'Scarce' | 'Rare' | '')}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                    >
                      <option value="">None / N/A</option>
                      <option value="Common">Common</option>
                      <option value="Scarce">Scarce</option>
                      <option value="Rare">Rare</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Inspiration / Unit *
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      step="0.5"
                      value={craftMatInsp}
                      onChange={(e) => setCraftMatInsp(e.target.value)}
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 font-mono text-sm tabular-nums focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Imbue Cap / Unit *
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      step="1"
                      value={craftMatCap}
                      onChange={(e) => setCraftMatCap(e.target.value)}
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 font-mono text-sm tabular-nums focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Rule Code
                    </label>
                    <input
                      type="text"
                      value={craftMatCode}
                      onChange={(e) => {
                        setCraftMatCodeTouched(true);
                        setCraftMatCode(e.target.value);
                      }}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 font-mono text-sm uppercase text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Rationale / Notes NL (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={craftMatNotesNl}
                    onChange={(e) => setCraftMatNotesNl(e.target.value)}
                    placeholder="Optional lore, balance motivation, or edge cases..."
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Rationale / Notes EN (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={craftMatNotesEn}
                    onChange={(e) => setCraftMatNotesEn(e.target.value)}
                    placeholder="Optional English summary..."
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Mundane Item Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={craftItemName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCraftItemName(val);
                        if (!craftItemCodeTouched) {
                          setCraftItemCode(
                            buildMundaneCode(val, craftItemCost, craftingModal.isNew)
                          );
                        }
                      }}
                      placeholder="e.g. Lvl 1 Wetsteen"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Rule Code
                    </label>
                    <input
                      type="text"
                      value={craftItemCode}
                      onChange={(e) => {
                        setCraftItemCodeTouched(true);
                        setCraftItemCode(e.target.value);
                      }}
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 font-mono text-sm focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Required Crafting Skill *
                    </label>
                    <select
                      value={craftItemSkill}
                      onChange={(e) => setCraftItemSkill(e.target.value)}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                    >
                      {CRAFT_SKILL_OPTIONS.map((skill) => (
                        <option key={skill} value={skill}>
                          {skill} ({getBookEn(skill)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Tier *
                    </label>
                    <select
                      value={craftItemTier}
                      onChange={(e) =>
                        setCraftItemTier(e.target.value as 'A' | 'B' | 'C')
                      }
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                    >
                      <option value="A">Tier A</option>
                      <option value="B">Tier B</option>
                      <option value="C">Tier C</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#444444]">
                      Recipe Cost (Materials &amp;/or Inspiration) *
                    </label>
                    <input
                      type="text"
                      required
                      value={craftItemCost}
                      onChange={(e) => setCraftItemCost(e.target.value)}
                      placeholder="e.g. 1 Metal + 5 koper or 2 insp"
                      className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                    />
                  </div>

                  {/* Quick Existing Material Linker */}
                  <div className="flex flex-wrap items-end gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-2.5 text-xs">
                    <div className="min-w-[180px] flex-1">
                      <label className="mb-1 block font-mono text-[10px] uppercase text-[#6B6560]">
                        Insert Existing Material into Cost
                      </label>
                      <select
                        value={craftInsertMatName}
                        onChange={(e) => setCraftInsertMatName(e.target.value)}
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      >
                        {sortedInsertMaterials.map((mat) => (
                          <option key={mat.name} value={mat.name}>
                            {mat.name} ({mat.requiredSkill})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="w-16">
                      <label className="mb-1 block font-mono text-[10px] uppercase text-[#6B6560]">
                        Qty
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={craftInsertMatQty}
                        onChange={(e) =>
                          setCraftInsertMatQty(
                            Math.max(1, Math.floor(Number(e.target.value) || 1))
                          )
                        }
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 font-mono text-xs tabular-nums focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        insertMaterialIntoCost(craftInsertMatName, craftInsertMatQty)
                      }
                      className="inline-flex items-center gap-1 rounded-sm border border-[#800020] bg-white px-2.5 py-1 text-xs font-medium text-[#800020] hover:bg-[#800020]/5"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add Material</span>
                    </button>
                  </div>

                  {/* Automatically Linked Existing Materials Preview */}
                  <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3">
                    <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                      Automatically Linked Existing Materials ({craftModalLinkedMaterials.length})
                    </p>
                    {craftModalLinkedMaterials.length === 0 ? (
                      <p className="text-xs italic text-[#6B6560]">
                        No matching materials detected yet — mention a material name in Cost or pick a matching Skill &amp; Tier.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {craftModalLinkedMaterials.map(({ material, matchType }) => (
                          <span
                            key={material.name}
                            className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1 text-xs"
                          >
                            <span className="font-semibold text-[#1C1917]">{material.name}</span>
                            <span className="text-[#6B6560]">{material.requiredSkill}</span>
                            <span className="rounded-sm border border-[#16A34A]/30 bg-[#16A34A]/5 px-1.5 py-0.5 font-mono text-[10px] text-[#15803D]">
                              {matchType === 'cost' ? 'In cost' : 'Skill & Tier'}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Effect (NL) *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={craftItemEffectNl}
                    onChange={(e) => setCraftItemEffectNl(e.target.value)}
                    placeholder="Dutch mechanical effect & usage notes..."
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Effect (EN)
                  </label>
                  <textarea
                    rows={2}
                    value={craftItemEffectEn}
                    onChange={(e) => setCraftItemEffectEn(e.target.value)}
                    placeholder="English translation (defaults to NL if omitted)..."
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setCraftingModal(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#444444]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-sm bg-[#800020] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#650016]"
              >
                Submit as Draft Proposal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Structured Alchemy & Herbs Proposal Modal (New Herb / New Concoction Recipe) */}
      {alchemyModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setAlchemyModal(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="alchemy-proposal-modal-title"
            onSubmit={handleAlchemyProposalSubmit}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#800020]">
                  {alchemyModal.isNew
                    ? 'New Draft Proposal'
                    : 'Propose Change (Draft)'}
                </p>
                <h2
                  id="alchemy-proposal-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {alchemyModal.mode === 'herb'
                    ? alchemyModal.isNew
                      ? 'Propose New Magical Herb'
                      : `Edit Magical Herb: ${alchemyModal.targetName}`
                    : alchemyModal.isNew
                    ? 'Propose New Concoction Recipe'
                    : `Edit Concoction Recipe: ${alchemyModal.targetName}`}
                </h2>
                <p className="text-xs text-[#6B6560]">
                  Submitted as a <span className="font-mono">Draft</span> proposal in{' '}
                  <span className="font-medium text-[#1C1917]">Alchemie &amp; Kruiden</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAlchemyModal(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {alchemyModal.mode === 'herb' ? (
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="new-herb-name"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Herb Name *
                    </label>
                    <input
                      id="new-herb-name"
                      type="text"
                      required
                      value={newHerbName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewHerbName(val);
                        if (!newHerbCodeTouched && alchemyModal.isNew) {
                          setNewHerbCode(buildNewHerbCode(val));
                        }
                      }}
                      placeholder="e.g. Moonwort"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-herb-code"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Rule Code
                    </label>
                    <input
                      id="new-herb-code"
                      type="text"
                      value={newHerbCode}
                      onChange={(e) => {
                        setNewHerbCodeTouched(true);
                        setNewHerbCode(e.target.value);
                      }}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 font-mono text-sm uppercase text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="new-herb-rarity"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Rarity *
                    </label>
                    <select
                      id="new-herb-rarity"
                      value={newHerbRarity}
                      onChange={(e) => {
                        const next = e.target.value as 'Common' | 'Scarce' | 'Rare';
                        setNewHerbRarity(next);
                        if (!newHerbSwapOverride) {
                          setNewHerbSwapThreshold(defaultSwapForRarity(next));
                        }
                      }}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      <option value="Common">Common</option>
                      <option value="Scarce">Scarce</option>
                      <option value="Rare">Rare</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="new-herb-book"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Primary Skill *
                    </label>
                    <select
                      id="new-herb-book"
                      value={newHerbPrimaryBook}
                      onChange={(e) => setNewHerbPrimaryBook(e.target.value)}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      {HERB_PRIMARY_SKILL_OPTIONS.map((skillName) => (
                        <option key={skillName} value={skillName}>
                          {skillName} ({getBookEn(skillName)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="new-herb-swap"
                      className="block text-xs font-medium text-[#444444]"
                    >
                      Inspiration Swap Rule
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#444444]">
                      <input
                        id="new-herb-swap-override"
                        type="checkbox"
                        checked={newHerbSwapOverride}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setNewHerbSwapOverride(checked);
                          if (checked) {
                            if (!newHerbSwapThreshold.trim()) {
                              setNewHerbSwapThreshold('3');
                            }
                          } else {
                            setNewHerbSwapThreshold(defaultSwapForRarity(newHerbRarity));
                          }
                        }}
                        className="h-3.5 w-3.5 rounded-sm border border-[#EBE6DF] accent-[#800020]"
                      />
                      <span>Override rarity default</span>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      id="new-herb-swap"
                      type="number"
                      min={1}
                      max={10}
                      disabled={!newHerbSwapOverride}
                      value={newHerbSwapThreshold}
                      onChange={(e) => setNewHerbSwapThreshold(e.target.value)}
                      placeholder="Not swappable"
                      className="w-32 rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 font-mono text-sm tabular-nums text-[#1C1917] disabled:bg-[#FAF9F7] disabled:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                    />
                    <span className="text-xs text-[#6B6560]">
                      {newHerbSwapThreshold.trim() && Number(newHerbSwapThreshold) > 0
                        ? `herbs = 1 Inspiration (${Math.floor(Number(newHerbSwapThreshold))}:1)`
                        : 'Not swappable'}
                    </span>
                  </div>
                  <p className="text-[11px] italic text-[#6B6560]">
                    {newHerbSwapOverride
                      ? 'Custom override active — changing Rarity will keep this swap rate. Clear the number to mark as not swappable.'
                      : 'Following rarity default (Common = 3:1, Scarce/Rare = not swappable). Check override to customize.'}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="new-herb-lore-nl"
                    className="mb-1 block text-xs font-medium text-[#444444]"
                  >
                    Description / Lore (NL) *
                  </label>
                  <textarea
                    id="new-herb-lore-nl"
                    required
                    rows={3}
                    value={newHerbLoreNl}
                    onChange={(e) => setNewHerbLoreNl(e.target.value)}
                    placeholder="Korte beschrijving van herkomst, uiterlijk en toepassing van het kruid..."
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-herb-lore-en"
                    className="mb-1 block text-xs font-medium text-[#444444]"
                  >
                    Description / Lore (EN)
                  </label>
                  <textarea
                    id="new-herb-lore-en"
                    rows={2}
                    value={newHerbLoreEn}
                    onChange={(e) => setNewHerbLoreEn(e.target.value)}
                    placeholder="English translation (defaults to NL if omitted)..."
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="new-alc-name"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Concoction Name *
                    </label>
                    <input
                      id="new-alc-name"
                      type="text"
                      required
                      value={newAlcName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewAlcName(val);
                        if (!newAlcCodeTouched && alchemyModal.isNew) {
                          setNewAlcCode(buildNewAlcCode(val));
                        }
                      }}
                      placeholder="e.g. Greater Antidote"
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-alc-code"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Rule Code
                    </label>
                    <input
                      id="new-alc-code"
                      type="text"
                      value={newAlcCode}
                      onChange={(e) => {
                        setNewAlcCodeTouched(true);
                        setNewAlcCode(e.target.value);
                      }}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 font-mono text-sm uppercase text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="new-alc-book"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Alchemy Skill *
                    </label>
                    <select
                      id="new-alc-book"
                      value={newAlcBook}
                      onChange={(e) => {
                        const nextBook = e.target.value;
                        setNewAlcBook(nextBook);
                        const primary = primaryHerbBySkill[nextBook];
                        if (primary) setNewAlcPickHerb(primary);
                      }}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      {ALCHEMY_SKILL_OPTIONS.map((skillTrack) => (
                        <option key={skillTrack} value={skillTrack}>
                          {skillTrack} ({getBookEn(skillTrack)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="new-alc-tier"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Tier *
                    </label>
                    <select
                      id="new-alc-tier"
                      value={newAlcTier}
                      onChange={(e) => setNewAlcTier(e.target.value as 'A' | 'B' | 'C')}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    >
                      <option value="A">Tier A</option>
                      <option value="B">Tier B</option>
                      <option value="C">Tier C</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="new-alc-insp"
                      className="mb-1 block text-xs font-medium text-[#444444]"
                    >
                      Inspiration *
                    </label>
                    <input
                      id="new-alc-insp"
                      type="number"
                      required
                      min={0}
                      max={20}
                      value={newAlcInsp}
                      onChange={(e) => setNewAlcInsp(e.target.value)}
                      className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 font-mono text-sm tabular-nums text-[#1C1917] focus:border-[#800020] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Smart Herb Selector */}
                <div className="space-y-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                      Recipe Herbs · Smart Selection
                    </p>
                    <span className="font-mono text-[10px] text-[#6B6560]">
                      {newAlcHerbs.reduce((acc, h) => acc + h.qty, 0)} total unit
                      {newAlcHerbs.reduce((acc, h) => acc + h.qty, 0) === 1 ? '' : 's'}
                    </span>
                  </div>

                  {/* Filter + Dropdown + Qty + Add */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="relative sm:col-span-4">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
                      <input
                        type="text"
                        value={newAlcHerbSearch}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewAlcHerbSearch(val);
                          const q = val.trim().toLowerCase();
                          const firstMatch = allAvailableHerbs.find(
                            (h) =>
                              !q ||
                              h.name.toLowerCase().includes(q) ||
                              h.rarity.toLowerCase().includes(q) ||
                              h.primarySkill.toLowerCase().includes(q)
                          );
                          if (firstMatch) setNewAlcPickHerb(firstMatch.name);
                        }}
                        placeholder="Filter herbs..."
                        aria-label="Filter herbs for recipe"
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <select
                        value={
                          smartHerbGroups.flat.some((h) => h.name === newAlcPickHerb)
                            ? newAlcPickHerb
                            : smartHerbGroups.flat[0]?.name ?? ''
                        }
                        onChange={(e) => setNewAlcPickHerb(e.target.value)}
                        aria-label="Select herb to add"
                        className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      >
                        {smartHerbGroups.suggested.length > 0 && (
                          <optgroup label={`Suggested for ${newAlcBook} (Tier ${newAlcTier})`}>
                            {smartHerbGroups.suggested.map((h) => (
                              <option key={h.name} value={h.name}>
                                {h.name} — {h.rarity}
                                {h.isPending ? ' (New Draft)' : ''}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {smartHerbGroups.others.length > 0 && (
                          <optgroup label="Other Herbs">
                            {smartHerbGroups.others.map((h) => (
                              <option key={h.name} value={h.name}>
                                {h.name} — {h.rarity}
                                {h.isPending ? ' (New Draft)' : ''}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {smartHerbGroups.flat.length === 0 && (
                          <option value="">No matching herbs</option>
                        )}
                      </select>
                    </div>
                    <div className="flex gap-1.5 sm:col-span-3">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={newAlcPickQty}
                        onChange={(e) =>
                          setNewAlcPickQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))
                        }
                        aria-label="Herb quantity"
                        className="w-14 rounded-sm border border-[#EBE6DF] bg-white px-2 py-1.5 font-mono text-xs tabular-nums text-[#1C1917] focus:border-[#800020] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={smartHerbGroups.flat.length === 0}
                        onClick={() => {
                          const selectedName = smartHerbGroups.flat.some(
                            (h) => h.name === newAlcPickHerb
                          )
                            ? newAlcPickHerb
                            : smartHerbGroups.flat[0]?.name ?? '';
                          addHerbToConcoction(selectedName, newAlcPickQty);
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-sm border border-[#800020] bg-white px-2.5 py-1.5 text-xs font-medium text-[#800020] transition-colors hover:bg-[#800020]/5 disabled:opacity-50"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>

                  {/* Selected Herbs List */}
                  {newAlcHerbs.length === 0 ? (
                    <p className="text-xs italic text-[#6B6560]">
                      No herbs selected — recipe will be saved as <span className="font-medium">Geen / None</span>.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#EBE6DF] rounded-sm border border-[#EBE6DF] bg-white">
                      {newAlcHerbs.map((item) => {
                        const info = allAvailableHerbs.find(
                          (h) => h.name.toLowerCase() === item.name.toLowerCase()
                        );
                        return (
                          <div
                            key={item.name}
                            className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-[#1C1917]">{item.name}</span>
                              {info && (
                                <span className="ml-2 font-mono text-[10px] text-[#6B6560]">
                                  {info.rarity}
                                  {info.replacesInspirationAt
                                    ? ` · ${info.replacesInspirationAt}:1 swap`
                                    : ''}
                                  {info.isPending ? ' · New Draft' : ''}
                                </span>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                onClick={() => updateConcoctionHerbQty(item.name, -1)}
                                aria-label={`Decrease quantity of ${item.name}`}
                                className="h-6 w-6 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] font-mono text-xs text-[#444444] hover:border-[#800020]/40 hover:text-[#800020]"
                              >
                                −
                              </button>
                              <span className="w-7 text-center font-mono text-xs font-semibold text-[#1C1917] tabular-nums">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateConcoctionHerbQty(item.name, 1)}
                                aria-label={`Increase quantity of ${item.name}`}
                                className="h-6 w-6 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] font-mono text-xs text-[#444444] hover:border-[#800020]/40 hover:text-[#800020]"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={() => updateConcoctionHerbQty(item.name, -item.qty)}
                                aria-label={`Remove ${item.name}`}
                                className="ml-1 rounded-sm p-1 text-[#6B6560] hover:text-[#DC2626]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {newAlcHerbs.some((item) => {
                    const info = allAvailableHerbs.find(
                      (h) => h.name.toLowerCase() === item.name.toLowerCase()
                    );
                    return Boolean(info?.replacesInspirationAt);
                  }) && (
                    <p className="text-[11px] italic text-[#6B6560]">
                      Note: Common herbs with a 3:1 rule can also substitute for 1 Inspiration when brewing.
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="new-alc-effect-nl"
                    className="mb-1 block text-xs font-medium text-[#444444]"
                  >
                    Effect (NL) *
                  </label>
                  <textarea
                    id="new-alc-effect-nl"
                    required
                    rows={3}
                    value={newAlcEffectNl}
                    onChange={(e) => setNewAlcEffectNl(e.target.value)}
                    placeholder="Nederlands speleffect, duur en beperkingen..."
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="new-alc-effect-en"
                    className="mb-1 block text-xs font-medium text-[#444444]"
                  >
                    Effect (EN)
                  </label>
                  <textarea
                    id="new-alc-effect-en"
                    rows={2}
                    value={newAlcEffectEn}
                    onChange={(e) => setNewAlcEffectEn(e.target.value)}
                    placeholder="English translation (defaults to NL if omitted)..."
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm leading-relaxed text-[#1C1917] focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setAlchemyModal(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#444444] hover:border-[#800020]/40 hover:text-[#1C1917]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-sm bg-[#800020] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#650016]"
              >
                Submit as Draft Proposal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Structured Imbue Inscription Proposal Modal */}
      {imbueModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setImbueModal(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="imbue-proposal-modal-title"
            onSubmit={handleImbueProposalSubmit}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-0.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#800020]">
                  {imbueModal.isNew ? 'New Draft Proposal' : 'Propose Change (Draft)'}
                </p>
                <h2
                  id="imbue-proposal-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {imbueModal.isNew
                    ? imbueModal.isCustom
                      ? 'Propose New Custom Imbue'
                      : 'Propose New Imbue Inscription'
                    : `Edit Imbue: ${imbueModal.targetName}`}
                </h2>
                <p className="text-xs text-[#6B6560]">
                  Submitted as a <span className="font-mono">Draft</span> proposal in{' '}
                  <span className="font-medium text-[#1C1917]">Ambacht &amp; Imbues</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImbueModal(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {imbueModal.isNew && isCommitteeUser && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-xs">
                  <span className="font-medium text-[#444444]">Target Registry</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setImbueModal({ ...imbueModal, isCustom: false });
                        if (!imbueCodeTouched) {
                          setImbueCode(
                            buildImbueCode(imbueName || 'CUSTOM', {
                              isCustom: false,
                              isNew: true,
                            })
                          );
                        }
                      }}
                      className={`rounded-sm border px-2.5 py-1 text-xs font-medium ${
                        !imbueModal.isCustom
                          ? 'border-[#800020] bg-[#800020] text-white'
                          : 'border-[#EBE6DF] bg-white text-[#444444]'
                      }`}
                    >
                      Imbue Inscriptions
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImbueModal({ ...imbueModal, isCustom: true });
                        if (!imbueCodeTouched) {
                          setImbueCode(
                            buildImbueCode(imbueName || 'CUSTOM', {
                              isCustom: true,
                              isNew: true,
                            })
                          );
                        }
                      }}
                      className={`rounded-sm border px-2.5 py-1 text-xs font-medium ${
                        imbueModal.isCustom
                          ? 'border-[#800020] bg-[#800020] text-white'
                          : 'border-[#EBE6DF] bg-white text-[#444444]'
                      }`}
                    >
                      Custom Imbue Inscriptions
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Inscription Name (NL) *
                  </label>
                  <input
                    type="text"
                    required
                    value={imbueName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setImbueName(val);
                      if (!imbueCodeTouched) {
                        setImbueCode(
                          buildImbueCode(val, {
                            isCustom: imbueModal.isCustom,
                            isNew: imbueModal.isNew,
                          })
                        );
                      }
                    }}
                    placeholder="e.g. Graveer schildslag"
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    English Name
                  </label>
                  <input
                    type="text"
                    value={imbueNameEn}
                    onChange={(e) => setImbueNameEn(e.target.value)}
                    placeholder="e.g. Inscribe Shield Bash"
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Type *
                  </label>
                  <select
                    value={imbueType}
                    onChange={(e) => setImbueType(e.target.value as ImbueTypeOption)}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  >
                    <option value="Both">Both (Rune &amp; Glyph)</option>
                    <option value="Rune">Rune</option>
                    <option value="Glyph">Glyph</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Cap Cost *
                  </label>
                  <input
                    type="text"
                    required
                    value={imbueCostText}
                    onChange={(e) => setImbueCostText(e.target.value)}
                    placeholder="e.g. 16 or 16 × XP-kosten"
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 font-mono text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Rule Code
                  </label>
                  <input
                    type="text"
                    value={imbueCode}
                    onChange={(e) => {
                      setImbueCodeTouched(true);
                      setImbueCode(e.target.value);
                    }}
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-1.5 font-mono text-sm focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Linked Call (optional)
                  </label>
                  <select
                    value={imbueCallId}
                    onChange={(e) => setImbueCallId(e.target.value)}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  >
                    <option value="">None</option>
                    {combatCalls.map((call) => {
                      const val = call.itemId ?? call.name;
                      return (
                        <option key={val} value={val}>
                          {call.name}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Imbue Category Group (optional)
                  </label>
                  <select
                    value={imbueCategoryGroupDefId}
                    onChange={(e) => setImbueCategoryGroupDefId(e.target.value)}
                    className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-sm focus:border-[#800020] focus:outline-none"
                  >
                    <option value="">None</option>
                    {imbueDefsEntries.map((def) => (
                      <option key={def.id} value={def.id}>
                        {def.name}
                      </option>
                    ))}
                  </select>
                  {imbueDefsEntries.length === 0 && (
                    <p className="mt-1 text-[11px] italic text-[#6B6560]">
                      Add category groupings under Imbues → Definitions to select them here.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#444444]">
                  Effect (NL) *
                </label>
                <textarea
                  required
                  rows={3}
                  value={imbueEffectNl}
                  onChange={(e) => setImbueEffectNl(e.target.value)}
                  placeholder="Dutch mechanical effect, activation trigger, and frequency..."
                  className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#444444]">
                  Effect (EN)
                </label>
                <textarea
                  rows={2}
                  value={imbueEffectEn}
                  onChange={(e) => setImbueEffectEn(e.target.value)}
                  placeholder="English translation (defaults to NL if omitted)..."
                  className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Requirements (NL) *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={imbueReqNl}
                    onChange={(e) => setImbueReqNl(e.target.value)}
                    placeholder="e.g. 1 imbuer kent een spreuk die..."
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#444444]">
                    Requirements (EN)
                  </label>
                  <textarea
                    rows={2}
                    value={imbueReqEn}
                    onChange={(e) => setImbueReqEn(e.target.value)}
                    placeholder="English requirement (defaults to NL if omitted)..."
                    className="w-full rounded-sm border border-[#EBE6DF] px-3 py-2 text-sm leading-relaxed focus:border-[#800020] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setImbueModal(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#444444]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-sm bg-[#800020] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#650016]"
              >
                Submit as Draft Proposal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

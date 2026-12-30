import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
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
  SkillLevel,
  buildNewSkillCode,
  buildSkillCode,
  composeSkillName,
  formatSkillBaseline,
  getAllowedSkillLevels,
  splitSkillName,
} from '../data/skills';
import type { SpellTypeEntry } from '../data/spellTypes';
import {
  MOCK_SPELL_TECHNIQUES,
  SpellTechniqueEntry,
} from './SpellsTechniquesSection';
import {
  MaterialDetailModal,
  MundaneRecipeDetailModal,
  RecipeDetailModal,
  SkillDetailModal,
  SpellTechniqueDetailModal,
} from './RuleDetailModals';
import {
  ALCHEMY_RECIPES,
  CRAFTING_MATERIALS,
  MUNDANE_CRAFT_RECIPES,
} from '../data/larpData';
import { recipeUsesMaterial } from '../utils/craftingMaterials';
import {
  RuleCategory,
  RulesetItem,
  User,
  AlchemyRecipe,
  CraftingMaterial,
  MundaneCraftRecipe,
} from '../types';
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

type SkillSortKey =
  | 'name'
  | 'level'
  | 'category'
  | 'cost'
  | 'requirements'
  | 'linked';
type SkillGroupBy =
  | 'none'
  | 'category'
  | 'level'
  | 'cost'
  | 'linked'
  | 'proposal';

const SKILL_SORT_COLUMNS: SortColumnOption<SkillSortKey>[] = [
  { key: 'name', label: 'Skill (NL / EN)' },
  { key: 'level', label: 'Lvl' },
  { key: 'category', label: 'Category' },
  { key: 'cost', label: 'Cost' },
  { key: 'requirements', label: 'Requirements (NL / EN)' },
  { key: 'linked', label: 'Spells / Techniques / Recipes' },
];

const SKILL_GROUP_OPTIONS: GroupOption<SkillGroupBy>[] = [
  { value: 'none', label: 'None (default)' },
  { value: 'category', label: 'Category' },
  { value: 'level', label: 'Level' },
  { value: 'cost', label: 'Cost' },
  { value: 'linked', label: 'Linked Items' },
  { value: 'proposal', label: 'Proposal Status' },
];

const SKILL_LEVEL_ORDER: Record<SkillLevel, number> = {
  A: 1,
  B: 2,
  C: 3,
  D: 4,
};

export { MOCK_SKILLS };
export type { SkillCategoryType, SkillEntry, SkillLevel };

function formatAbilityEnLabel(nameEn: string): string {
  return nameEn
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

interface ProposalModalState {
  mode: 'new' | 'edit' | 'delete';
  target?: SkillEntry;
}

interface SkillsSectionProps {
  category: SkillCategoryType;
  currentUser: User | null;
  canPropose: boolean;
  inspectableItems: RulesetItem[];
  skills?: SkillEntry[];
  spellDefinitions?: SpellTypeEntry[];
  spellTechniques?: SpellTechniqueEntry[];
  alchemyRecipes?: AlchemyRecipe[];
  craftingMaterials?: CraftingMaterial[];
  craftingRecipes?: MundaneCraftRecipe[];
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

export const SkillsSection: React.FC<SkillsSectionProps> = ({
  category,
  currentUser,
  canPropose,
  inspectableItems,
  skills = MOCK_SKILLS,
  spellDefinitions,
  spellTechniques = MOCK_SPELL_TECHNIQUES,
  alchemyRecipes = ALCHEMY_RECIPES,
  craftingMaterials = CRAFTING_MATERIALS,
  craftingRecipes = MUNDANE_CRAFT_RECIPES,
  onCreateItem,
  onOpenProposal,
}) => {
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);
  const [linkedAbilityId, setLinkedAbilityId] = useState<string | null>(null);
  const [linkedRecipeId, setLinkedRecipeId] = useState<string | null>(null);
  const [linkedMaterialName, setLinkedMaterialName] = useState<string | null>(
    null
  );
  const [linkedMundaneRecipeId, setLinkedMundaneRecipeId] = useState<
    string | null
  >(null);
  const [proposalModal, setProposalModal] =
    useState<ProposalModalState | null>(null);

  // Filter fields
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [levelFilter, setLevelFilter] = useState<'All' | 'None' | SkillLevel>(
    'All'
  );
  const [costFilter, setCostFilter] = useState('All');
  const [prerequisiteFilter, setPrerequisiteFilter] = useState('All');
  const [abilitiesFilter, setAbilitiesFilter] = useState<
    'All' | 'WithAbilities' | 'WithoutAbilities'
  >('All');
  const [proposalFilter, setProposalFilter] = useState<
    'All' | 'WithProposal' | 'Standard'
  >('All');
  const {
    sortState,
    setSortState,
    groupBy,
    setGroupBy,
    collapsedGroups,
    setCollapsedGroups,
  } = usePersistedTableView<SkillSortKey, SkillGroupBy>({
    storageKey: `codex_table_view_skills_${category}`,
    sortColumns: SKILL_SORT_COLUMNS,
    groupOptions: SKILL_GROUP_OPTIONS,
    defaultGroupBy: 'none',
  });
  const [headerMenu, setHeaderMenu] =
    useState<HeaderContextMenuState<SkillSortKey> | null>(null);

  // Proposal form fields
  const [propCode, setPropCode] = useState('');
  const [propCodeTouched, setPropCodeTouched] = useState(false);
  const [formBaseNameNl, setFormBaseNameNl] = useState('');
  const [formBaseNameEn, setFormBaseNameEn] = useState('');
  const [formSkillLevel, setFormSkillLevel] = useState<SkillLevel | ''>('');
  const [formSuffixNl, setFormSuffixNl] = useState('');
  const [formSuffixEn, setFormSuffixEn] = useState('');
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
    setLevelFilter('All');
    setCostFilter('All');
    setPrerequisiteFilter('All');
    setAbilitiesFilter('All');
    setProposalFilter('All');
    setHeaderMenu(null);
    setLinkedAbilityId(null);
    setLinkedRecipeId(null);
    setLinkedMaterialName(null);
    setLinkedMundaneRecipeId(null);
  }, [category]);

  useEffect(() => {
    if (
      !selectedSkillId &&
      !linkedAbilityId &&
      !linkedRecipeId &&
      !linkedMaterialName &&
      !linkedMundaneRecipeId &&
      !proposalModal
    ) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (proposalModal) {
          setProposalModal(null);
        } else if (linkedAbilityId) {
          setLinkedAbilityId(null);
        } else if (linkedRecipeId) {
          setLinkedRecipeId(null);
        } else if (linkedMaterialName) {
          setLinkedMaterialName(null);
        } else if (linkedMundaneRecipeId) {
          setLinkedMundaneRecipeId(null);
        } else {
          setSelectedSkillId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedSkillId,
    linkedAbilityId,
    linkedRecipeId,
    linkedMaterialName,
    linkedMundaneRecipeId,
    proposalModal,
  ]);

  const isBasic = category === 'basic';
  const isCommittee = Boolean(currentUser?.roles.includes('Committee'));
  const title = isBasic ? 'Basic Skills' : 'Extra Skills';
  const subtitle = isBasic
    ? 'Foundation skills available to characters during creation and progression.'
    : 'Specialized and advanced skills requiring prerequisites or additional investment.';

  const entries = skills.filter((skill) => skill.category === category);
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
      spellTechniques.filter((entry) => entry.skillId === skill.id),
    ])
  );
  const linkedRecipesMap = new Map(
    entries.map((skill) => [
      skill.id,
      alchemyRecipes.filter((rec) => rec.skillId === skill.id),
    ])
  );
  const linkedMaterialsMap = new Map(
    entries.map((skill) => [
      skill.id,
      craftingMaterials.filter((mat) => mat.skillId === skill.id),
    ])
  );
  const linkedMundaneRecipesMap = new Map(
    entries.map((skill) => [
      skill.id,
      craftingRecipes.filter((rec) => rec.skillId === skill.id),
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

  const allowedLevels = getAllowedSkillLevels(category);
  const composedFormNameNl = composeSkillName(
    formBaseNameNl,
    formSkillLevel,
    formSuffixNl
  );
  const composedFormNameEn = composeSkillName(
    formBaseNameEn || formBaseNameNl,
    formSkillLevel,
    formSuffixEn || formSuffixNl
  );

  const costOptions = Array.from(
    new Set(entries.map((skill) => skill.costPoints))
  ).sort((a, b) => a - b);

  const prerequisiteOptions = isBasic
    ? []
    : skills.filter((skill) =>
        entries.some((entry) => entry.prerequisiteSkillIds?.includes(skill.id))
      );

  const searchLower = searchQuery.trim().toLowerCase();
  const filteredEntries = entries.filter((skill) => {
    if (categoryFilter !== 'All' && skill.skillCategoryNl !== categoryFilter) {
      return false;
    }
    if (levelFilter === 'None' && skill.skillLevel) {
      return false;
    }
    if (
      levelFilter !== 'All' &&
      levelFilter !== 'None' &&
      skill.skillLevel !== levelFilter
    ) {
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
    const linkedRecipes = linkedRecipesMap.get(skill.id) ?? [];
    const linkedMaterials = linkedMaterialsMap.get(skill.id) ?? [];
    const linkedMundaneRecipes = linkedMundaneRecipesMap.get(skill.id) ?? [];
    const totalLinked =
      linkedAbilities.length +
      linkedRecipes.length +
      linkedMaterials.length +
      linkedMundaneRecipes.length;
    if (abilitiesFilter === 'WithAbilities' && totalLinked === 0) {
      return false;
    }
    if (abilitiesFilter === 'WithoutAbilities' && totalLinked > 0) {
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
      (skill.skillLevel &&
        `level ${skill.skillLevel}`.toLowerCase().includes(searchLower)) ||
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
      ) ||
      linkedRecipes.some(
        (rec) =>
          rec.name.toLowerCase().includes(searchLower) ||
          rec.skill.toLowerCase().includes(searchLower)
      ) ||
      linkedMaterials.some(
        (mat) =>
          mat.name.toLowerCase().includes(searchLower) ||
          mat.requiredSkill.toLowerCase().includes(searchLower)
      ) ||
      linkedMundaneRecipes.some(
        (rec) =>
          rec.name.toLowerCase().includes(searchLower) ||
          rec.requiredSkill.toLowerCase().includes(searchLower) ||
          rec.cost.toLowerCase().includes(searchLower)
      )
    );
  });

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    categoryFilter !== 'All' ||
    levelFilter !== 'All' ||
    costFilter !== 'All' ||
    (!isBasic && prerequisiteFilter !== 'All') ||
    abilitiesFilter !== 'All' ||
    proposalFilter !== 'All';

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('All');
    setLevelFilter('All');
    setCostFilter('All');
    setPrerequisiteFilter('All');
    setAbilitiesFilter('All');
    setProposalFilter('All');
  };

  const getLinkedCount = (skillId: string) =>
    (linkedAbilitiesMap.get(skillId)?.length ?? 0) +
    (linkedRecipesMap.get(skillId)?.length ?? 0) +
    (linkedMaterialsMap.get(skillId)?.length ?? 0) +
    (linkedMundaneRecipesMap.get(skillId)?.length ?? 0);

  const sortedEntries = (() => {
    if (!sortState) return filteredEntries;
    const { key, direction } = sortState;
    const dir = direction === 'asc' ? 1 : -1;
    return [...filteredEntries].sort((a, b) => {
      if (key === 'level') {
        const la = a.skillLevel ? SKILL_LEVEL_ORDER[a.skillLevel] : null;
        const lb = b.skillLevel ? SKILL_LEVEL_ORDER[b.skillLevel] : null;
        if (la === null && lb === null) {
          return a.nameNl.localeCompare(b.nameNl, 'nl', { sensitivity: 'base' });
        }
        if (la === null) return 1;
        if (lb === null) return -1;
        const cmp = la - lb;
        return (
          (cmp !== 0
            ? cmp
            : a.nameNl.localeCompare(b.nameNl, 'nl', { sensitivity: 'base' })) *
          dir
        );
      }
      let cmp = 0;
      if (key === 'name') {
        cmp = a.nameNl.localeCompare(b.nameNl, 'nl', { sensitivity: 'base' });
      } else if (key === 'category') {
        cmp = a.skillCategoryNl.localeCompare(b.skillCategoryNl, 'nl', {
          sensitivity: 'base',
        });
      } else if (key === 'cost') {
        cmp = a.costPoints - b.costPoints;
      } else if (key === 'requirements') {
        cmp = a.requirementsNl.localeCompare(b.requirementsNl, 'nl', {
          sensitivity: 'base',
        });
      } else if (key === 'linked') {
        cmp = getLinkedCount(a.id) - getLinkedCount(b.id);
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
      { label: string; order: number; rows: SkillEntry[] }
    >();
    const pushRow = (
      key: string,
      label: string,
      order: number,
      entry: SkillEntry
    ) => {
      const existing = buckets.get(key);
      if (existing) existing.rows.push(entry);
      else buckets.set(key, { label, order, rows: [entry] });
    };
    for (const skill of sortedEntries) {
      if (groupBy === 'category') {
        const label = skill.skillCategoryNl || 'Uncategorized';
        pushRow(label, label, skill.skillCategoryNl ? 1 : 2, skill);
      } else if (groupBy === 'level') {
        if (skill.skillLevel) {
          pushRow(
            `lvl-${skill.skillLevel}`,
            `Level ${skill.skillLevel}`,
            SKILL_LEVEL_ORDER[skill.skillLevel],
            skill
          );
        } else {
          pushRow('lvl-none', 'No Level', 99, skill);
        }
      } else if (groupBy === 'cost') {
        pushRow(
          `cost-${skill.costPoints}`,
          `${skill.costPoints} ${skill.costPoints === 1 ? 'pt' : 'pts'}`,
          skill.costPoints,
          skill
        );
      } else if (groupBy === 'linked') {
        const hasLinked = getLinkedCount(skill.id) > 0;
        pushRow(
          hasLinked ? 'with-linked' : 'no-linked',
          hasLinked
            ? 'Grants Spells, Techniques or Recipes'
            : 'No Linked Items',
          hasLinked ? 1 : 2,
          skill
        );
      } else if (groupBy === 'proposal') {
        const hasProposal = Boolean(proposalMap.get(skill.id));
        pushRow(
          hasProposal ? 'with-proposal' : 'no-proposal',
          hasProposal ? 'Active Proposal' : 'No Active Proposal',
          hasProposal ? 1 : 2,
          skill
        );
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
    ? SKILL_SORT_COLUMNS.find((c) => c.key === sortState.key)?.label ?? null
    : null;
  const activeGroupLabel =
    groupBy !== 'none'
      ? SKILL_GROUP_OPTIONS.find((g) => g.value === groupBy)?.label ?? null
      : null;
  const allGroupsCollapsed =
    Boolean(groupedEntries?.length) &&
    groupedEntries!.every((g) => collapsedGroups.has(g.key));

  const openHeaderMenu = (
    e: React.MouseEvent,
    columnKey: SkillSortKey,
    columnLabel: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setHeaderMenu({ x: e.clientX, y: e.clientY, columnKey, columnLabel });
  };

  const handleSetGroupBy = (next: SkillGroupBy) => {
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
  const colSpan = showActionsCol ? 8 : 7;

  const selectedSkill = selectedSkillId
    ? entries.find((skill) => skill.id === selectedSkillId) ?? null
    : null;
  const selectedLinkedAbilities = selectedSkill
    ? spellTechniques.filter((entry) => entry.skillId === selectedSkill.id)
    : [];
  const selectedLinkedRecipes = selectedSkill
    ? alchemyRecipes.filter((rec) => rec.skillId === selectedSkill.id)
    : [];
  const selectedLinkedMaterials = selectedSkill
    ? craftingMaterials.filter((mat) => mat.skillId === selectedSkill.id)
    : [];
  const selectedLinkedMundaneRecipes = selectedSkill
    ? craftingRecipes.filter((rec) => rec.skillId === selectedSkill.id)
    : [];
  const selectedActiveProposal = selectedSkill
    ? proposalMap.get(selectedSkill.id) ?? null
    : null;
  const linkedAbility = linkedAbilityId
    ? spellTechniques.find((entry) => entry.id === linkedAbilityId) ?? null
    : null;
  const linkedRecipe = linkedRecipeId
    ? alchemyRecipes.find((rec) => rec.id === linkedRecipeId) ?? null
    : null;
  const linkedMaterial = linkedMaterialName
    ? craftingMaterials.find((mat) => mat.name === linkedMaterialName) ?? null
    : null;
  const linkedMundaneRecipe = linkedMundaneRecipeId
    ? craftingRecipes.find((rec) => rec.id === linkedMundaneRecipeId) ?? null
    : null;

  const openNewModal = () => {
    const defaultCat = SKILL_DOMAIN_CATEGORIES[0];
    setPropCode(buildNewSkillCode(''));
    setPropCodeTouched(false);
    setFormBaseNameNl('');
    setFormBaseNameEn('');
    setFormSkillLevel(isBasic ? 'A' : 'C');
    setFormSuffixNl('');
    setFormSuffixEn('');
    setFormCostPoints(isBasic ? 4 : 5);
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
        : skills.filter(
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

    const parsedNl = splitSkillName(skill.nameNl);
    const parsedEn = splitSkillName(skill.nameEn);
    const initialLevel = skill.skillLevel ?? parsedNl.skillLevel ?? '';
    const clampedLevel: SkillLevel | '' =
      initialLevel && allowedLevels.includes(initialLevel)
        ? initialLevel
        : initialLevel && isBasic
        ? 'B'
        : initialLevel;

    setPropCode(buildSkillCode(skill.nameNl, false));
    setPropCodeTouched(true);
    setFormBaseNameNl(skill.baseNameNl ?? parsedNl.baseName);
    setFormBaseNameEn(skill.baseNameEn ?? parsedEn.baseName);
    setFormSkillLevel(clampedLevel);
    setFormSuffixNl(skill.nameSuffixNl ?? parsedNl.suffix);
    setFormSuffixEn(skill.nameSuffixEn ?? parsedEn.suffix);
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
      .map((id) => skills.find((s) => s.id === id))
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

    if (
      !formBaseNameNl.trim() ||
      !formDescNl.trim() ||
      !formCategoryNl.trim()
    ) {
      return;
    }

    const finalNameNl = composeSkillName(
      formBaseNameNl,
      formSkillLevel,
      formSuffixNl
    );
    const finalNameEn = composeSkillName(
      formBaseNameEn.trim() || formBaseNameNl.trim(),
      formSkillLevel,
      formSuffixEn.trim() || formSuffixNl.trim()
    );

    const selectedPrereqs = formPrereqIds
      .map((id) => skills.find((s) => s.id === id))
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
      `Naam: ${finalNameNl} (${formCostPoints})`,
      `Niveau: ${formSkillLevel || 'Geen'}`,
      `Categorie: ${finalCategoryNl}`,
      `Kosten: ${formCostPoints} ${formCostPoints === 1 ? 'punt' : 'punten'}`,
      `Vereisten: ${finalReqNl}`,
      `Omschrijving: ${formDescNl.trim()}`,
    ].join('\n');

    const contentEn = [
      `Name: ${finalNameEn} (${formCostPoints})`,
      `Level: ${formSkillLevel || 'None'}`,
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
          ? buildNewSkillCode(finalNameNl)
          : buildSkillCode(target?.nameNl ?? finalNameNl, false)),
      titleNl: isNew ? `Nieuwe Vaardigheid: ${finalNameNl}` : finalNameNl,
      titleEn: isNew ? `New Skill: ${finalNameEn}` : finalNameEn,
      category: 'Vaardigheden',
      sourceBook: `${title} — ${finalCategoryNl} V07-Draft`,
      version: 'V07-Draft',
      contentNl,
      contentEn,
      tags: Array.from(
        new Set([
          ...(target ? [target.nameNl] : []),
          finalNameNl,
          ...(formSkillLevel ? [`Level ${formSkillLevel}`] : []),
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
              placeholder={`Search ${isBasic ? 'basic' : 'extra'} skills, requirements, spells, or recipes...`}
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

        {/* Row 2: Level, Cost, Prerequisite (Extra), Spells/Techniques & Proposal Status */}
        <div
          className={`grid grid-cols-1 gap-2.5 ${
            isBasic ? 'sm:grid-cols-2 md:grid-cols-4' : 'sm:grid-cols-2 md:grid-cols-5'
          }`}
        >
          <select
            value={levelFilter}
            onChange={(e) =>
              setLevelFilter(
                e.target.value as 'All' | 'None' | SkillLevel
              )
            }
            aria-label="Filter by skill level"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            <option value="All">All levels</option>
            <option value="None">No level</option>
            {allowedLevels.map((lvl) => (
              <option key={lvl} value={lvl}>
                Level {lvl}
                {lvl === 'D' ? ' (Max)' : ''}
              </option>
            ))}
          </select>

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
            aria-label="Filter by linked spells, techniques, or recipes"
            className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
          >
            <option value="All">All spells, techniques &amp; recipes</option>
            <option value="WithAbilities">Grants spells, techniques or recipes</option>
            <option value="WithoutAbilities">No linked spells, techniques or recipes</option>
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
                <SortableHeaderCell
                  columnKey="name"
                  label="Skill (NL / EN)"
                  sortState={sortState}
                  onToggleSort={(k) =>
                    setSortState((prev) => cycleSortState(prev, k))
                  }
                  onOpenContextMenu={openHeaderMenu}
                  className="py-2 pl-4 pr-3 font-semibold"
                />
                <SortableHeaderCell
                  columnKey="level"
                  label="Lvl"
                  sortState={sortState}
                  onToggleSort={(k) =>
                    setSortState((prev) => cycleSortState(prev, k))
                  }
                  onOpenContextMenu={openHeaderMenu}
                  className="px-3 py-2 text-center font-semibold"
                />
                <SortableHeaderCell
                  columnKey="category"
                  label="Category"
                  sortState={sortState}
                  onToggleSort={(k) =>
                    setSortState((prev) => cycleSortState(prev, k))
                  }
                  onOpenContextMenu={openHeaderMenu}
                  className="px-3 py-2 font-semibold"
                />
                <SortableHeaderCell
                  columnKey="cost"
                  label="Cost"
                  sortState={sortState}
                  onToggleSort={(k) =>
                    setSortState((prev) => cycleSortState(prev, k))
                  }
                  onOpenContextMenu={openHeaderMenu}
                  className="px-3 py-2 text-center font-semibold"
                />
                <SortableHeaderCell
                  columnKey="requirements"
                  label="Requirements (NL / EN)"
                  sortState={sortState}
                  onToggleSort={(k) =>
                    setSortState((prev) => cycleSortState(prev, k))
                  }
                  onOpenContextMenu={openHeaderMenu}
                  className="px-3 py-2 font-semibold"
                />
                <SortableHeaderCell
                  columnKey="linked"
                  label="Spells / Techniques / Recipes"
                  sortState={sortState}
                  onToggleSort={(k) =>
                    setSortState((prev) => cycleSortState(prev, k))
                  }
                  onOpenContextMenu={openHeaderMenu}
                  className="px-3 py-2 font-semibold"
                />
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
              {sortedEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={colSpan}
                    className="px-6 py-10 text-center text-xs text-[#6B6560]"
                  >
                    No skills match the current filters.
                  </td>
                </tr>
              ) : (() => {
                const renderSkillRow = (skill: SkillEntry) => {
                  const linkedAbilities =
                    linkedAbilitiesMap.get(skill.id) ?? [];
                  const linkedRecipes =
                    linkedRecipesMap.get(skill.id) ?? [];
                  const linkedMaterials =
                    linkedMaterialsMap.get(skill.id) ?? [];
                  const linkedMundaneRecipes =
                    linkedMundaneRecipesMap.get(skill.id) ?? [];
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
                      <td className="whitespace-nowrap px-3 py-2.5 text-center font-mono text-xs">
                        {skill.skillLevel ? (
                          <span className="inline-flex min-w-[24px] items-center justify-center rounded-sm border border-[#800020]/30 bg-[#800020]/5 px-1.5 py-0.5 font-semibold text-[#800020]">
                            {skill.skillLevel}
                          </span>
                        ) : (
                          <span className="text-[#A8A29E]">—</span>
                        )}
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
                      <td className="max-w-[260px] px-3 py-2.5 text-xs leading-relaxed">
                        {linkedAbilities.length > 0 ? (
                          <p className="text-[#444444]">
                            {linkedAbilities.map((ability, idx) => (
                              <React.Fragment key={ability.id}>
                                {idx > 0 && (
                                  <span className="text-[#A8A29E]">, </span>
                                )}
                                <span>{ability.nameNl}</span>{' '}
                                <span className="font-mono text-[10px] text-[#800020] tabular-nums">
                                  (Lvl {ability.level} · {ability.manaCost} mana)
                                </span>
                              </React.Fragment>
                            ))}
                          </p>
                        ) : linkedRecipes.length > 0 ? (
                          <p className="text-[#444444]">
                            {linkedRecipes.map((rec, idx) => (
                              <React.Fragment key={rec.id}>
                                {idx > 0 && (
                                  <span className="text-[#A8A29E]">, </span>
                                )}
                                <span>{rec.name}</span>{' '}
                                <span className="font-mono text-[10px] text-[#800020] tabular-nums">
                                  ({rec.inspiration} Insp)
                                </span>
                              </React.Fragment>
                            ))}
                          </p>
                        ) : linkedMaterials.length > 0 ||
                          linkedMundaneRecipes.length > 0 ? (
                          <div className="space-y-1 text-[#444444]">
                            {linkedMaterials.length > 0 && (
                              <p>
                                {linkedMaterials.map((mat, idx) => (
                                  <React.Fragment key={mat.name}>
                                    {idx > 0 && (
                                      <span className="text-[#A8A29E]">, </span>
                                    )}
                                    <span>{mat.name}</span>{' '}
                                    <span className="font-mono text-[10px] text-[#800020] tabular-nums">
                                      ({mat.inspirationCost} Insp · +{mat.imbueCap} Cap)
                                    </span>
                                  </React.Fragment>
                                ))}
                              </p>
                            )}
                            {linkedMundaneRecipes.length > 0 && (
                              <p>
                                {linkedMundaneRecipes.map((rec, idx) => (
                                  <React.Fragment key={rec.id}>
                                    {idx > 0 && (
                                      <span className="text-[#A8A29E]">, </span>
                                    )}
                                    <span>{rec.name}</span>{' '}
                                    <span className="font-mono text-[10px] text-[#800020] tabular-nums">
                                      ({rec.cost})
                                    </span>
                                  </React.Fragment>
                                ))}
                              </p>
                            )}
                          </div>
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
                                  {group.rows.length === 1 ? 'skill' : 'skills'}
                                </span>
                              </button>
                            </td>
                          </tr>
                          {!isCollapsed && group.rows.map(renderSkillRow)}
                        </React.Fragment>
                      );
                    })
                  : sortedEntries.map(renderSkillRow);
              })()}
            </tbody>
          </table>
        </div>
      )}

      <TableHeaderContextMenu
        menu={headerMenu}
        sortState={sortState}
        sortColumns={SKILL_SORT_COLUMNS}
        groupBy={groupBy}
        groupOptions={SKILL_GROUP_OPTIONS}
        noneGroupValue="none"
        onSetSort={setSortState}
        onSetGroupBy={handleSetGroupBy}
        onExpandAllGroups={() => setCollapsedGroups(new Set())}
        onCollapseAllGroups={() => {
          if (!groupedEntries) return;
          setCollapsedGroups(new Set(groupedEntries.map((g) => g.key)));
        }}
        onResetAll={() => {
          setSortState(null);
          handleSetGroupBy('none');
        }}
        onClose={() => setHeaderMenu(null)}
      />

      {/* Skill Detail Modal */}
      {selectedSkill && (
        <SkillDetailModal
          skill={selectedSkill}
          linkedAbilities={selectedLinkedAbilities}
          linkedRecipes={selectedLinkedRecipes}
          linkedMaterials={selectedLinkedMaterials}
          linkedMundaneRecipes={selectedLinkedMundaneRecipes}
          onClose={() => {
            setLinkedAbilityId(null);
            setLinkedRecipeId(null);
            setLinkedMaterialName(null);
            setLinkedMundaneRecipeId(null);
            setSelectedSkillId(null);
          }}
          onSelectAbility={(ability) => {
            setLinkedRecipeId(null);
            setLinkedMaterialName(null);
            setLinkedMundaneRecipeId(null);
            setLinkedAbilityId(ability.id);
          }}
          onSelectRecipe={(recipe) => {
            setLinkedAbilityId(null);
            setLinkedMaterialName(null);
            setLinkedMundaneRecipeId(null);
            setLinkedRecipeId(recipe.id);
          }}
          onSelectMaterial={(material) => {
            setLinkedAbilityId(null);
            setLinkedRecipeId(null);
            setLinkedMundaneRecipeId(null);
            setLinkedMaterialName(material.name);
          }}
          onSelectMundaneRecipe={(recipe) => {
            setLinkedAbilityId(null);
            setLinkedRecipeId(null);
            setLinkedMaterialName(null);
            setLinkedMundaneRecipeId(recipe.id);
          }}
          isCommittee={isCommittee}
          onEdit={() => openEditModal(selectedSkill)}
          onDelete={() => openDeleteModal(selectedSkill)}
          activeProposal={selectedActiveProposal}
          onOpenProposal={(ruleId) => {
            setLinkedAbilityId(null);
            setLinkedRecipeId(null);
            setLinkedMaterialName(null);
            setLinkedMundaneRecipeId(null);
            setSelectedSkillId(null);
            onOpenProposal(ruleId);
          }}
        />
      )}

      {/* Linked Spell / Technique Secondary Modal (max depth = 2) */}
      {selectedSkill && linkedAbility && (
        <SpellTechniqueDetailModal
          entry={linkedAbility}
          matchedSkill={
            skills.find((s) => s.id === linkedAbility.skillId) ??
            selectedSkill
          }
          spellDefinitions={spellDefinitions}
          isSecondary
          parentSkillId={selectedSkill.id}
          onClose={() => setLinkedAbilityId(null)}
        />
      )}

      {/* Linked Concoction Recipe Secondary Modal (max depth = 2) */}
      {selectedSkill && linkedRecipe && (
        <RecipeDetailModal
          recipe={linkedRecipe}
          matchedSkill={
            skills.find((s) => s.id === linkedRecipe.skillId) ??
            selectedSkill
          }
          isSecondary
          parentSkillId={selectedSkill.id}
          onClose={() => setLinkedRecipeId(null)}
        />
      )}

      {/* Linked Crafting Material Secondary Modal (max depth = 2) */}
      {selectedSkill && linkedMaterial && (
        <MaterialDetailModal
          material={linkedMaterial}
          matchedSkill={
            skills.find((s) => s.id === linkedMaterial.skillId) ??
            selectedSkill
          }
          recipes={craftingRecipes.filter(
            (rec) =>
              recipeUsesMaterial(rec.cost, linkedMaterial.name) ||
              rec.requiredSkill === linkedMaterial.requiredSkill
          )}
          isSecondary
          parentSkillId={selectedSkill.id}
          onClose={() => setLinkedMaterialName(null)}
        />
      )}

      {/* Linked Mundane Craft Recipe Secondary Modal (max depth = 2) */}
      {selectedSkill && linkedMundaneRecipe && (
        <MundaneRecipeDetailModal
          recipe={linkedMundaneRecipe}
          matchedSkill={
            skills.find((s) => s.id === linkedMundaneRecipe.skillId) ??
            selectedSkill
          }
          isSecondary
          parentSkillId={selectedSkill.id}
          onClose={() => setLinkedMundaneRecipeId(null)}
        />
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
                  {/* Two-part Name: Base Name + Optional Level + Optional Suffix + Cost */}
                  <div className="space-y-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="space-y-1 sm:col-span-5">
                        <label
                          htmlFor="skill-prop-name-nl"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Base Name (NL) <span className="text-[#800020]">*</span>
                        </label>
                        <input
                          id="skill-prop-name-nl"
                          type="text"
                          required
                          value={formBaseNameNl}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormBaseNameNl(val);
                            if (proposalModal.mode === 'new' && !propCodeTouched) {
                              setPropCode(
                                buildNewSkillCode(
                                  composeSkillName(
                                    val,
                                    formSkillLevel,
                                    formSuffixNl
                                  )
                                )
                              );
                            }
                          }}
                          placeholder="bijv. Magiërsspreuken of Berserker"
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-5">
                        <label
                          htmlFor="skill-prop-name-en"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Base Name (EN)
                        </label>
                        <input
                          id="skill-prop-name-en"
                          type="text"
                          value={formBaseNameEn}
                          onChange={(e) => setFormBaseNameEn(e.target.value)}
                          placeholder="e.g. Mage Spells or Berserker"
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

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                      <div className="space-y-1 sm:col-span-4">
                        <label
                          htmlFor="skill-prop-level"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Level (Optional)
                        </label>
                        <select
                          id="skill-prop-level"
                          value={formSkillLevel}
                          onChange={(e) => {
                            const lvl = e.target.value as SkillLevel | '';
                            setFormSkillLevel(lvl);
                            if (proposalModal.mode === 'new' && !propCodeTouched) {
                              setPropCode(
                                buildNewSkillCode(
                                  composeSkillName(
                                    formBaseNameNl,
                                    lvl,
                                    formSuffixNl
                                  )
                                )
                              );
                            }
                          }}
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 font-mono text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                        >
                          <option value="">No level</option>
                          {allowedLevels.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              Level {lvl}
                              {lvl === 'D' ? ' (Max)' : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1 sm:col-span-4">
                        <label
                          htmlFor="skill-prop-suffix-nl"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Suffix NL (Optional)
                        </label>
                        <input
                          id="skill-prop-suffix-nl"
                          type="text"
                          value={formSuffixNl}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormSuffixNl(val);
                            if (proposalModal.mode === 'new' && !propCodeTouched) {
                              setPropCode(
                                buildNewSkillCode(
                                  composeSkillName(
                                    formBaseNameNl,
                                    formSkillLevel,
                                    val
                                  )
                                )
                              );
                            }
                          }}
                          placeholder="bijv. Wit (voor - Wit)"
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-4">
                        <label
                          htmlFor="skill-prop-suffix-en"
                          className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6B6560]"
                        >
                          Suffix EN (Optional)
                        </label>
                        <input
                          id="skill-prop-suffix-en"
                          type="text"
                          value={formSuffixEn}
                          onChange={(e) => setFormSuffixEn(e.target.value)}
                          placeholder="e.g. White (for - White)"
                          className="w-full rounded-sm border border-[#EBE6DF] bg-white px-3 py-2 text-xs italic text-[#444444] focus:border-[#800020] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1 border-t border-[#EBE6DF] pt-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-[11px] italic text-[#6B6560]">
                        {isBasic
                          ? 'Basic skills can have no level or Level A–B. Levels C and D are always Extra Skills.'
                          : 'Maximum skill level is D. Levels C and D are always Extra Skills.'}
                      </p>
                      {composedFormNameNl && (
                        <p className="font-mono text-[11px] text-[#1C1917]">
                          Preview:{' '}
                          <span className="font-semibold text-[#800020]">
                            {composedFormNameNl}
                          </span>
                          {composedFormNameEn &&
                            composedFormNameEn !== composedFormNameNl && (
                              <span className="ml-1.5 italic text-[#6B6560]">
                                ({formatAbilityEnLabel(composedFormNameEn)})
                              </span>
                            )}
                        </p>
                      )}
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
                              const skill = skills.find(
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
                          const availablePrereqs = skills.filter(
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
                            placeholder="bijv. Magiërsspreuken B - Wit of Berserker A"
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
                            placeholder="e.g. Mage Spells B - White or Berserker A"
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

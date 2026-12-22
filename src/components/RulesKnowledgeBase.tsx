import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Shield,
  FlaskConical,
  Hammer,
  Globe,
  Megaphone,
  BookOpen,
  Check,
  X,
  ChevronRight,
  Gem,
  Minus,
  RotateCcw,
} from 'lucide-react';
import {
  RuleCategory,
  RoleDefinition,
  RuleStatus,
  RulesetItem,
  User,
  hasPermission,
} from '../types';
import {
  ALCHEMY_RECIPES,
  ARMY_MECHANICS,
  COMBAT_CALLS,
  CRAFTING_MATERIALS,
  GAME_SIGNALS,
  HERBS_DATA,
  IMBUE_EFFECT_GROUPS,
  IMBUE_INSCRIPTIONS,
  CUSTOM_IMBUE_INSCRIPTIONS,
  INITIAL_LANDS,
  INITIAL_PEOPLES,
  MUNDANE_CRAFT_RECIPES,
} from '../data/larpData';

export type RulesSubTab =
  | 'rules'
  | 'armour-calc'
  | 'calls'
  | 'alchemy'
  | 'crafting'
  | 'imbues'
  | 'lands';

interface RulesKnowledgeBaseProps {
  items: RulesetItem[];
  currentUser: User;
  roleDefinitions?: RoleDefinition[];
  initialSubTab?: RulesSubTab;
  onOpenSuggest: () => void;
  onEditItem: (item: RulesetItem) => void;
  onDeleteItem: (itemId: string) => void;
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

const SUB_TABS: { id: RulesSubTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'rules', label: 'Rules Index', icon: BookOpen },
  { id: 'armour-calc', label: 'Armour & Casting', icon: Shield },
  { id: 'calls', label: 'Calls & Signals', icon: Megaphone },
  { id: 'alchemy', label: 'Alchemy & Herbs', icon: FlaskConical },
  { id: 'crafting', label: 'Crafting', icon: Hammer },
  { id: 'imbues', label: 'Imbues', icon: Gem },
  { id: 'lands', label: 'Lands & Armies', icon: Globe },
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

const CASTING_LIMITS: number[][] = [
  [3, 5, 7, 8], // Level 1
  [2, 3, 5, 7], // Level 2
  [0, 1, 2, 3], // Level 3
  [0, 0, 0, 1], // Level 4+
];

const CORE_HERBS = ['Catnip', 'Bobost', "Allysa's bane", "Noden's veil", 'Spiderleaf'];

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
  // Alchemy books
  'Genezende Dranken': 'Healing Potions',
  'Kruiden Elixers': 'Herbal Elixirs',
  'Magische Elixers': 'Magical Elixirs',
  'Hallucinerende Elixers': 'Hallucinogenic Elixirs',
  Giffen: 'Poisons',
  // Herb primary book summaries
  'Meerdere boeken': 'Multiple books',
  'Genezende & Kruiden C': 'Healing & Herbal C',
  'Giffen C / Kruiden C': 'Poisons C / Herbal C',
  'Magische & Hallucinerende': 'Magical & Hallucinogenic',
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

const UNIVERSAL_CRAFT_SKILL = 'Elke crafting vaardigheid';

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

function parseCraftInsp(cost: string): string {
  const pureInspMatch = cost.match(/^(\d+(?:\*[a-z])?)\s*insp(?:\s*(\([^)]+\)))?$/i);
  if (pureInspMatch) {
    return pureInspMatch[2] ? `${pureInspMatch[1]} ${pureInspMatch[2]}` : pureInspMatch[1];
  }
  const redMatch = cost.match(/reduceerbaar met\s+(\d+(?:\/\d+)*)\s*insp/i);
  if (redMatch) return `-${redMatch[1]}`;
  return '—';
}

function parseCraftMaterials(cost: string): string {
  if (/^\d+(?:\*[a-z])?\s*insp(?:\s*\([^)]+\))?$/i.test(cost.trim())) {
    return '—';
  }
  return cost.replace(/\s*\(reduceerbaar met [^)]+\)/i, '').trim();
}

function recipeUsesMaterial(cost: string, materialName: string): boolean {
  let cleaned = cost.toLowerCase();
  const target = materialName.toLowerCase();
  for (const other of CRAFTING_MATERIALS) {
    const otherLower = other.name.toLowerCase();
    if (otherLower !== target && otherLower.includes(target)) {
      const otherEscaped = otherLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      cleaned = cleaned.replace(new RegExp(`\\b${otherEscaped}s?\\b`, 'g'), '');
    }
  }
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}s?\\b`).test(cleaned);
}

export const RulesKnowledgeBase: React.FC<RulesKnowledgeBaseProps> = ({
  items,
  currentUser,
  roleDefinitions,
  initialSubTab = 'rules',
  onOpenSuggest,
  onEditItem,
  onDeleteItem,
}) => {
  const [subTab, setSubTab] = useState<RulesSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const canViewDrafts = hasPermission(currentUser, 'view_drafts', roleDefinitions);
  const canPropose = hasPermission(currentUser, 'propose_rules', roleDefinitions);
  const canEdit = hasPermission(currentUser, 'edit_rules', roleDefinitions);
  const canDelete = hasPermission(currentUser, 'delete_items', roleDefinitions);

  // Rules Index Filters
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | RuleCategory>('All');
  const [edition, setEdition] = useState<'All' | string>('All');
  const [showEnglish, setShowEnglish] = useState(true);
  const [selectedRuleId, setSelectedRuleId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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

  // Alchemy Filter & 3:1 Herb Swap Calculator
  const [alchemyBook, setAlchemyBook] = useState<'All' | string>('All');
  const [alchemyTier, setAlchemyTier] = useState<'All' | 'A' | 'B' | 'C'>('All');
  const [selectedCoreHerb, setSelectedCoreHerb] = useState<string>(CORE_HERBS[0]);
  const [herbCount, setHerbCount] = useState(6);
  const [inspToConvert, setInspToConvert] = useState(1);
  const [selectedHerbName, setSelectedHerbName] = useState<string | null>(null);

  // Crafting & Imbues State
  const [materialSearch, setMaterialSearch] = useState('');
  const [materialBook, setMaterialBook] = useState<'All' | string>('All');
  const [materialTier, setMaterialTier] = useState<'All' | 'A' | 'B' | 'C'>('All');
  const [selectedMaterialName, setSelectedMaterialName] = useState<string | null>(null);
  const [craftRecipeBook, setCraftRecipeBook] = useState<'All' | string>('All');
  const [craftRecipeTier, setCraftRecipeTier] = useState<'All' | 'A' | 'B' | 'C'>('All');
  const [masterCraftItems, setMasterCraftItems] = useState<Record<string, number>>({});
  const [calcMaterialName, setCalcMaterialName] = useState<string>(CRAFTING_MATERIALS[0].name);
  const [calcMaterialQty, setCalcMaterialQty] = useState<number>(1);
  const [imbueSearch, setImbueSearch] = useState('');
  const [imbueTypeFilter, setImbueTypeFilter] = useState<'All' | 'Rune' | 'Glyph' | 'Both'>('All');
  const [selectedImbueName, setSelectedImbueName] = useState<string | null>(null);

  const editions = useMemo(() => {
    const unique = Array.from(new Set(items.map((i) => i.version)));
    return ['All', ...unique];
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (!canViewDrafts && (item.status === 'Draft' || item.status === 'Under Review')) {
        return false;
      }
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
  }, [items, canViewDrafts, category, edition, search]);

  const selectedRule = useMemo(
    () => items.find((i) => i.id === selectedRuleId) ?? null,
    [items, selectedRuleId]
  );

  useEffect(() => {
    if (!selectedRuleId) {
      setConfirmDeleteId(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRuleId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRuleId]);

  const recipesByHerb = useMemo(() => {
    const map: Record<string, typeof ALCHEMY_RECIPES> = {};
    for (const herb of HERBS_DATA) {
      map[herb.name] = ALCHEMY_RECIPES.filter((rec) => recipeUsesHerb(rec.herbs, herb.name));
    }
    return map;
  }, []);

  const selectedHerb = useMemo(
    () => HERBS_DATA.find((h) => h.name === selectedHerbName) ?? null,
    [selectedHerbName]
  );

  const selectedHerbRecipes = useMemo(
    () => (selectedHerb ? recipesByHerb[selectedHerb.name] ?? [] : []),
    [selectedHerb, recipesByHerb]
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

  const craftBooks = useMemo(() => {
    const names = Array.from(new Set(MUNDANE_CRAFT_RECIPES.map((r) => parseCraftBook(r.requiredSkill))));
    return names;
  }, []);

  const materialBooks = useMemo(() => {
    return Array.from(new Set(CRAFTING_MATERIALS.map((m) => parseCraftBook(m.requiredSkill))));
  }, []);

  const recipesByMaterial = useMemo(() => {
    const map: Record<string, typeof MUNDANE_CRAFT_RECIPES> = {};
    for (const mat of CRAFTING_MATERIALS) {
      map[mat.name] = MUNDANE_CRAFT_RECIPES.filter(
        (rec) => recipeUsesMaterial(rec.cost, mat.name) || rec.requiredSkill === mat.requiredSkill
      );
    }
    return map;
  }, []);

  const filteredCraftMaterials = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    return CRAFTING_MATERIALS.filter((mat) => {
      const book = parseCraftBook(mat.requiredSkill);
      const tier = parseCraftTier(mat.requiredSkill);
      const nameEn = getMaterialNameEn(mat.name) ?? '';
      if (materialBook !== 'All' && book !== materialBook) return false;
      if (materialTier !== 'All' && !tier.split('/').includes(materialTier)) return false;
      if (!q) return true;
      return (
        mat.name.toLowerCase().includes(q) ||
        nameEn.toLowerCase().includes(q) ||
        mat.requiredSkill.toLowerCase().includes(q) ||
        book.toLowerCase().includes(q) ||
        getBookEn(book).toLowerCase().includes(q)
      );
    });
  }, [materialSearch, materialBook, materialTier]);

  const masterCraftEntries = useMemo(() => {
    return Object.entries(masterCraftItems)
      .filter(([, qty]) => qty > 0)
      .map(([name, qty]) => {
        const material = CRAFTING_MATERIALS.find((m) => m.name === name);
        return material ? { material, qty } : null;
      })
      .filter(
        (entry): entry is { material: (typeof CRAFTING_MATERIALS)[number]; qty: number } =>
          entry !== null
      );
  }, [masterCraftItems]);

  const lockedCraftBook = useMemo(() => {
    const firstBookEntry = masterCraftEntries.find(
      ({ material }) => !isUniversalMaterial(material.requiredSkill)
    );
    return firstBookEntry ? parseCraftBook(firstBookEntry.material.requiredSkill) : null;
  }, [masterCraftEntries]);

  const allowedCalcMaterials = useMemo(() => {
    if (!lockedCraftBook) return CRAFTING_MATERIALS;
    return CRAFTING_MATERIALS.filter(
      (mat) =>
        isUniversalMaterial(mat.requiredSkill) ||
        parseCraftBook(mat.requiredSkill) === lockedCraftBook
    );
  }, [lockedCraftBook]);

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
    const mat = CRAFTING_MATERIALS.find((m) => m.name === calcMaterialName);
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
    return MUNDANE_CRAFT_RECIPES.filter((rec) => {
      const book = parseCraftBook(rec.requiredSkill);
      const tier = parseCraftTier(rec.requiredSkill);
      if (craftRecipeBook !== 'All' && book !== craftRecipeBook) return false;
      if (craftRecipeTier !== 'All' && !tier.split('/').includes(craftRecipeTier)) return false;
      return true;
    });
  }, [craftRecipeBook, craftRecipeTier]);

  const selectedMaterial = useMemo(
    () => CRAFTING_MATERIALS.find((m) => m.name === selectedMaterialName) ?? null,
    [selectedMaterialName]
  );

  const selectedMaterialRecipes = useMemo(
    () => (selectedMaterial ? recipesByMaterial[selectedMaterial.name] ?? [] : []),
    [selectedMaterial, recipesByMaterial]
  );

  const filteredImbues = useMemo(() => {
    const q = imbueSearch.trim().toLowerCase();
    return IMBUE_INSCRIPTIONS.filter((ins) => {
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
  }, [imbueSearch, imbueTypeFilter]);

  const filteredCustomImbues = useMemo(() => {
    const q = imbueSearch.trim().toLowerCase();
    return CUSTOM_IMBUE_INSCRIPTIONS.filter((ins) => {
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
  }, [imbueSearch, imbueTypeFilter]);

  const selectedImbue = useMemo(
    () =>
      [...IMBUE_INSCRIPTIONS, ...CUSTOM_IMBUE_INSCRIPTIONS].find(
        (ins) => ins.name === selectedImbueName
      ) ?? null,
    [selectedImbueName]
  );

  const selectedImbueEffectGroups = useMemo(() => {
    if (!selectedImbue) return [];
    const text = `${selectedImbue.name} ${selectedImbue.costText} ${selectedImbue.effectNl}`.toLowerCase();
    return IMBUE_EFFECT_GROUPS.filter((g) => {
      const key = g.group.replace(/\*$/, '').toLowerCase();
      return text.includes(key) || (key.startsWith('freedom') && text.includes('freedom'));
    });
  }, [selectedImbue]);

  useEffect(() => {
    if (!selectedMaterialName && !selectedImbueName) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedMaterialName(null);
        setSelectedImbueName(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedMaterialName, selectedImbueName]);

  const filteredCalls = useMemo(() => {
    const q = callSearch.trim().toLowerCase();
    return COMBAT_CALLS.filter((c) => {
      if (callType !== 'All' && c.type !== callType) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.descriptionNl.toLowerCase().includes(q) ||
        c.descriptionEn.toLowerCase().includes(q)
      );
    });
  }, [callSearch, callType]);

  const filteredRecipes = useMemo(() => {
    return ALCHEMY_RECIPES.filter((r) => {
      if (alchemyBook !== 'All' && r.book !== alchemyBook) return false;
      if (alchemyTier !== 'All' && r.tier !== alchemyTier) return false;
      return true;
    });
  }, [alchemyBook, alchemyTier]);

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

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#800020]">
            Reference &amp; Rules
          </p>
          <h1 className="font-serif text-4xl font-bold text-[#1C1917]">
            Rules &amp; Calculators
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

      {/* Clean Underline Sub-Tabs */}
      <div className="overflow-x-auto border-b border-[#EBE6DF]">
        <div className="flex min-w-max gap-1">
          {SUB_TABS.map(({ id, label, icon: Icon }) => {
            const isActive = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                  isActive
                    ? 'border-[#800020] text-[#800020]'
                    : 'border-transparent text-[#6B6560] hover:text-[#1C1917]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: RULES INDEX */}
      {subTab === 'rules' && (
        <div className="space-y-4">
          {/* Compact Filters */}
          <div className="grid grid-cols-1 gap-2.5 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#A8A29E]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by code, title, tag, or rule text..."
                className="w-full rounded-sm border border-[#EBE6DF] bg-white py-1.5 pl-8 pr-3 text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#800020] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as 'All' | RuleCategory)}
                aria-label="Filter by category"
                className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c === 'All' ? 'All categories' : c}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <select
                value={edition}
                onChange={(e) => setEdition(e.target.value)}
                aria-label="Filter by edition"
                className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
              >
                {editions.map((ed) => (
                  <option key={ed} value={ed}>
                    {ed === 'All' ? 'All editions' : ed}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-start md:col-span-2 md:justify-end">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#444444]">
                <input
                  type="checkbox"
                  checked={showEnglish}
                  onChange={(e) => setShowEnglish(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#800020]"
                />
                <span>English subtext</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6560]">
            <span className="font-mono tabular-nums">
              Showing {filteredItems.length} {filteredItems.length === 1 ? 'entry' : 'entries'}
            </span>
            {!canViewDrafts && (
              <span>Unpublished Draft and Under Review entries are hidden for your role.</span>
            )}
          </div>

          {/* Compact Rules Table */}
          {filteredItems.length === 0 ? (
            <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-10 text-center">
              <p className="font-serif text-lg text-[#1C1917]">No matching rules found</p>
              <p className="mt-1 text-xs text-[#6B6560]">
                Try clearing your filters or search query.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                    <th className="py-2.5 pl-4 pr-3 font-semibold">Rule</th>
                    <th className="px-3 py-2.5 font-semibold">Title</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 font-semibold">Category</th>
                    <th className="px-3 py-2.5 font-semibold">Edition</th>
                    <th className="px-3 py-2.5 font-semibold">Updated</th>
                    <th className="w-8 py-2.5 pr-3" aria-label="Open details" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DF]">
                  {filteredItems.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedRuleId(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedRuleId(item.id);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-label={`View details for ${item.code} ${item.titleNl}`}
                      className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                    >
                      <td className="whitespace-nowrap py-2.5 pl-4 pr-3">
                        <span className="font-mono text-xs font-semibold text-[#800020]">
                          {item.code}
                        </span>
                      </td>
                      <td className="max-w-xs px-3 py-2.5">
                        <p className="truncate font-medium text-[#1C1917] group-hover:text-[#800020]">
                          {item.titleNl}
                        </p>
                        {showEnglish && item.titleEn && (
                          <p className="truncate text-xs italic text-[#6B6560]">{item.titleEn}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span
                          className={`rounded-sm border px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLES[item.status]}`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs text-[#444444]">
                        {item.category}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-[#6B6560]">
                        {item.version}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[#6B6560] tabular-nums">
                        {item.updatedAt}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                        <ChevronRight className="ml-auto h-4 w-4" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
              <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                Spell Casting in Armour Limits
              </h3>
              <table className="mt-4 w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EBE6DF] text-[#6B6560]">
                    <th className="py-2 pr-4 font-medium">Spell Level</th>
                    <th className="px-3 py-2 font-medium">0× Skill</th>
                    <th className="px-3 py-2 font-medium">1× Skill</th>
                    <th className="px-3 py-2 font-medium">2× Skill</th>
                    <th className="px-3 py-2 font-medium">3× Skill</th>
                    <th className="py-2 pl-3 font-medium">Your Fit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DF] font-mono tabular-nums">
                  {CASTING_LIMITS.map((row, idx) => {
                    const maxAllowed = Math.max(row[armourCastingRank], paladinAllowance);
                    const allowed = basePhysicalAp <= maxAllowed;
                    return (
                      <tr key={idx}>
                        <td className="py-2.5 pr-4 font-sans font-medium text-[#1C1917]">
                          {idx < 3 ? `Level ${idx + 1}` : 'Level 4+'}
                        </td>
                        {row.map((val, col) => (
                          <td
                            key={col}
                            className={`px-3 py-2.5 ${
                              col === armourCastingRank ? 'bg-[#800020]/5 font-semibold text-[#800020]' : 'text-[#444444]'
                            }`}
                          >
                            {val} AP
                          </td>
                        ))}
                        <td className="py-2.5 pl-3 font-sans">
                          <span
                            className={`inline-block rounded-sm border px-2 py-0.5 text-[10px] font-medium ${
                              allowed
                                ? 'border-[#16A34A]/30 bg-[#16A34A]/5 text-[#15803D]'
                                : 'border-[#DC2626]/30 bg-[#DC2626]/5 text-[#B91C1C]'
                            }`}
                          >
                            {allowed ? 'Allowed' : 'Too heavy'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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
                    {paladinAllowance > 0 ? `${paladinAllowance} AP` : '—'}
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
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EBE6DF]">
                {filteredCalls.map((call) => (
                  <tr key={call.name}>
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-[#800020]">
                      {call.name}
                      {call.mindAffecting && (
                        <span className="ml-1.5 text-[10px] font-normal text-[#6B6560]">*</span>
                      )}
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3">
            <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">Safety &amp; Field Signals</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {GAME_SIGNALS.map((sig) => (
                <div key={sig.name} className="rounded-sm border border-[#EBE6DF] bg-white p-5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-mono text-sm font-semibold text-[#800020]">{sig.name}</h3>
                    <span className="text-[11px] text-[#6B6560]">{sig.whoCanCall}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#444444]">{sig.descriptionNl}</p>
                  <p className="mt-1 text-xs italic text-[#6B6560]">{sig.descriptionEn}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ALCHEMY & 3:1 HERB-SWAP CALCULATOR */}
      {subTab === 'alchemy' && (
        <div className="space-y-6">
          {/* Compact 3:1 Herb Swap Bar */}
          <div className="flex flex-col gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="shrink-0">
              <h2 className="font-serif text-lg font-semibold leading-tight text-[#1C1917]">
                3:1 Herb Swap
              </h2>
              <p className="text-[11px] text-[#6B6560]">
                3 core herbs = 1 Insp · 1 Insp = 1 core herb
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-[#444444]">
                <span className="font-medium">Herb</span>
                <select
                  value={selectedCoreHerb}
                  onChange={(e) => setSelectedCoreHerb(e.target.value)}
                  className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1 text-xs text-[#1C1917] focus:border-[#800020] focus:outline-none"
                >
                  {CORE_HERBS.map((h) => (
                    <option key={h} value={h}>
                      {h}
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
                  aria-label={`${selectedCoreHerb} count`}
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
                    {Math.floor(herbCount / 3)} Insp
                  </span>
                  <span className="ml-1 font-mono text-[10px] text-[#6B6560] tabular-nums">
                    ({herbCount % 3} left)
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

          {/* Compact Magical Herbs Table */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">Magical Herbs</h2>
              <span className="text-xs text-[#6B6560]">
                Select a herb to view full details and known recipes.
              </span>
            </div>

            <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
              <table className="w-full min-w-[640px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                    <th className="py-2 pl-4 pr-3 font-semibold">Herb</th>
                    <th className="px-3 py-2 font-semibold">Rarity</th>
                    <th className="px-3 py-2 font-semibold">Primary Book</th>
                    <th className="px-3 py-2 font-semibold">Swap Rule</th>
                    <th className="px-3 py-2 font-semibold">Recipes</th>
                    <th className="w-8 py-2 pr-3" aria-label="Open herb details" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DF]">
                  {HERBS_DATA.map((herb) => {
                    const count = recipesByHerb[herb.name]?.length ?? 0;
                    return (
                      <tr
                        key={herb.name}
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
                          <p className="text-[#444444]">{herb.primaryBook}</p>
                          <p className="text-[11px] italic text-[#6B6560]">
                            {getBookEn(herb.primaryBook)}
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
                        <td className="py-2 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                          <ChevronRight className="ml-auto h-4 w-4" />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recipe Index */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">Concoction Recipes</h2>
              <div className="flex gap-2">
                <select
                  value={alchemyBook}
                  onChange={(e) => setAlchemyBook(e.target.value)}
                  className="rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs text-[#1C1917]"
                >
                  <option value="All">All books</option>
                  <option value="Genezende Dranken">Genezende Dranken</option>
                  <option value="Kruiden Elixers">Kruiden Elixers</option>
                  <option value="Magische Elixers">Magische Elixers</option>
                  <option value="Hallucinerende Elixers">Hallucinerende Elixers</option>
                  <option value="Giffen">Giffen</option>
                </select>
                <select
                  value={alchemyTier}
                  onChange={(e) => setAlchemyTier(e.target.value as typeof alchemyTier)}
                  className="rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs text-[#1C1917]"
                >
                  <option value="All">All tiers</option>
                  <option value="A">Tier A</option>
                  <option value="B">Tier B</option>
                  <option value="C">Tier C</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] text-[#6B6560]">
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium">Book / Tier (NL / EN)</th>
                    <th className="px-4 py-2.5 font-medium">Insp.</th>
                    <th className="px-4 py-2.5 font-medium">Herbs</th>
                    <th className="px-4 py-2.5 font-medium">Effect (NL / EN)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DF]">
                  {filteredRecipes.map((rec) => (
                    <tr key={rec.id}>
                      <td className="px-4 py-2.5 font-semibold text-[#1C1917]">{rec.name}</td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <p className="text-[#444444]">
                          {rec.book} · <span className="font-mono">{rec.tier}</span>
                        </p>
                        <p className="mt-0.5 italic text-[#6B6560]">
                          {getBookEn(rec.book)} · <span className="font-mono">{rec.tier}</span>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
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
                    : ' Picking a book material locks further picks to that book (any tier) plus universal options.'}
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
                        ? 'Any book'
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
                      <th className="px-2.5 py-2 font-semibold">Book / Tier (NL / EN)</th>
                      <th className="px-2.5 py-2 font-semibold">Qty</th>
                      <th className="px-2.5 py-2 font-semibold">Insp.</th>
                      <th className="px-2.5 py-2 font-semibold">Cap</th>
                      <th className="w-8 py-2 pr-3" aria-label="Remove material" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {masterCraftEntries.map(({ material, qty }) => {
                      const book = parseCraftBook(material.requiredSkill);
                      const tier = parseCraftTier(material.requiredSkill);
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
                            <p className="text-[#444444]">
                              {book} · <span className="font-mono">{tier}</span>
                            </p>
                            <p className="text-[11px] italic text-[#6B6560]">
                              {getBookEn(book)} · <span className="font-mono">{tier}</span>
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
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Crafting Materials
              </h2>
              <span className="text-xs text-[#6B6560]">
                Select a material to view full details and matching recipes.
              </span>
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
                  aria-label="Filter materials by book"
                  className="w-full rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-sm text-[#1C1917] focus:border-[#800020] focus:outline-none"
                >
                  <option value="All">All books</option>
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
                  <option value="A">Tier A</option>
                  <option value="B">Tier B</option>
                  <option value="C">Tier C</option>
                </select>
              </div>
            </div>

            {filteredCraftMaterials.length === 0 ? (
              <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-8 text-center text-xs text-[#6B6560]">
                No materials match your search or filters.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                      <th className="py-2 pl-4 pr-3 font-semibold">Material</th>
                      <th className="px-3 py-2 font-semibold">Book / Tier (NL / EN)</th>
                      <th className="px-3 py-2 font-semibold">Insp / unit</th>
                      <th className="px-3 py-2 font-semibold">Cap / unit</th>
                      <th className="px-3 py-2 font-semibold">Recipes</th>
                      <th className="w-8 py-2 pr-3" aria-label="Open material details" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {filteredCraftMaterials.map((mat) => {
                      const book = parseCraftBook(mat.requiredSkill);
                      const tier = parseCraftTier(mat.requiredSkill);
                      const recipeCount = recipesByMaterial[mat.name]?.length ?? 0;
                      return (
                        <tr
                          key={mat.name}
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
                          <td className="whitespace-nowrap px-3 py-2 text-xs">
                            <p className="text-[#444444]">
                              {book} · <span className="font-mono">{tier}</span>
                            </p>
                            <p className="text-[11px] italic text-[#6B6560]">
                              {getBookEn(book)} · <span className="font-mono">{tier}</span>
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
                          <td className="py-2 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                            <ChevronRight className="ml-auto h-4 w-4" />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Mundane Item Crafting Table (mirrors Concoction Recipes) */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-serif text-2xl font-semibold text-[#1C1917]">
                Mundane Item Crafting
              </h2>
              <div className="flex gap-2">
                <select
                  value={craftRecipeBook}
                  onChange={(e) => setCraftRecipeBook(e.target.value)}
                  aria-label="Filter mundane item crafting recipes by book"
                  className="rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs text-[#1C1917]"
                >
                  <option value="All">All books</option>
                  {craftBooks.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <select
                  value={craftRecipeTier}
                  onChange={(e) => setCraftRecipeTier(e.target.value as typeof craftRecipeTier)}
                  aria-label="Filter crafting recipes by tier"
                  className="rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs text-[#1C1917]"
                >
                  <option value="All">All tiers</option>
                  <option value="A">Tier A</option>
                  <option value="B">Tier B</option>
                  <option value="C">Tier C</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] text-[#6B6560]">
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium">Book / Tier (NL / EN)</th>
                    <th className="px-4 py-2.5 font-medium">Insp.</th>
                    <th className="px-4 py-2.5 font-medium">Materials</th>
                    <th className="px-4 py-2.5 font-medium">Effect (NL / EN)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DF]">
                  {filteredCraftRecipes.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-xs text-[#6B6560]"
                      >
                        No crafting recipes match your selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredCraftRecipes.map((rec) => {
                      const book = parseCraftBook(rec.requiredSkill);
                      const tier = parseCraftTier(rec.requiredSkill);
                      return (
                        <tr key={`${rec.name}-${rec.requiredSkill}-${rec.cost}`}>
                          <td className="px-4 py-2.5 font-semibold text-[#1C1917]">
                            {rec.name}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5">
                            <p className="text-[#444444]">
                              {book} · <span className="font-mono">{tier}</span>
                            </p>
                            <p className="mt-0.5 italic text-[#6B6560]">
                              {getBookEn(book)} · <span className="font-mono">{tier}</span>
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono tabular-nums text-[#800020]">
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
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: IMBUES */}
      {subTab === 'imbues' && (
        <div className="space-y-6">
          {/* Loresheet Imbue Inscriptions */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Imbue Inscriptions
              </h2>
              <span className="text-xs text-[#6B6560]">
                Select an inscription for full cost, effect, and requirements.
              </span>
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

            {filteredImbues.length === 0 ? (
              <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-6 py-8 text-center text-xs text-[#6B6560]">
                No imbue inscriptions match your search or filter.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                      <th className="py-2 pl-4 pr-3 font-semibold">Inscription (NL / EN)</th>
                      <th className="px-3 py-2 font-semibold">Type</th>
                      <th className="px-3 py-2 font-semibold">Cost</th>
                      <th className="px-3 py-2 font-semibold">Requirements (NL / EN)</th>
                      <th className="w-8 py-2 pr-3" aria-label="Open inscription details" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBE6DF]">
                    {filteredImbues.map((ins) => (
                      <tr
                        key={ins.name}
                        onClick={() => setSelectedImbueName(ins.name)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedImbueName(ins.name);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-label={`View details for ${ins.name}`}
                        className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                      >
                        <td className="whitespace-nowrap py-2 pl-4 pr-3">
                          <p className="font-medium text-[#1C1917] group-hover:text-[#800020]">
                            {ins.name}
                          </p>
                          <p className="text-[11px] italic text-[#6B6560]">{ins.nameEn}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-[#444444]">
                          {ins.type}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-[#800020] tabular-nums">
                          {ins.costText}
                        </td>
                        <td className="max-w-sm px-3 py-2 text-xs leading-relaxed">
                          <p className="text-[#444444]">{ins.requirementsNl}</p>
                          <p className="mt-0.5 italic text-[#6B6560]">{ins.requirementsEn}</p>
                        </td>
                        <td className="py-2 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                          <ChevronRight className="ml-auto h-4 w-4" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Custom Imbue Inscriptions */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-serif text-xl font-semibold text-[#1C1917]">
                Custom Imbue Inscriptions
              </h2>
              <span className="font-mono text-[11px] text-[#6B6560] tabular-nums">
                {filteredCustomImbues.length}{' '}
                {filteredCustomImbues.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                    <th className="py-2 pl-4 pr-3 font-semibold">Inscription (NL / EN)</th>
                    <th className="px-3 py-2 font-semibold">Type</th>
                    <th className="px-3 py-2 font-semibold">Cost</th>
                    <th className="px-3 py-2 font-semibold">Requirements (NL / EN)</th>
                    <th className="w-8 py-2 pr-3" aria-label="Open inscription details" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE6DF]">
                  {filteredCustomImbues.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-4 py-8 text-center text-xs text-[#6B6560]"
                      >
                        No custom imbue inscriptions added yet.
                      </td>
                    </tr>
                  ) : (
                    filteredCustomImbues.map((ins) => (
                      <tr
                        key={ins.name}
                        onClick={() => setSelectedImbueName(ins.name)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedImbueName(ins.name);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        aria-label={`View details for ${ins.name}`}
                        className="group cursor-pointer transition-colors hover:bg-[#FAF9F7] focus:bg-[#FAF9F7] focus:outline-none"
                      >
                        <td className="whitespace-nowrap py-2 pl-4 pr-3">
                          <p className="font-medium text-[#1C1917] group-hover:text-[#800020]">
                            {ins.name}
                          </p>
                          <p className="text-[11px] italic text-[#6B6560]">{ins.nameEn}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-xs text-[#444444]">
                          {ins.type}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-[#800020] tabular-nums">
                          {ins.costText}
                        </td>
                        <td className="max-w-sm px-3 py-2 text-xs leading-relaxed">
                          <p className="text-[#444444]">{ins.requirementsNl}</p>
                          <p className="mt-0.5 italic text-[#6B6560]">{ins.requirementsEn}</p>
                        </td>
                        <td className="py-2 pr-3 text-right text-[#A8A29E] group-hover:text-[#800020]">
                          <ChevronRight className="ml-auto h-4 w-4" />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Compact Effect Groups Reference */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
              Effect Groups Reference
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {IMBUE_EFFECT_GROUPS.map((g) => (
                <div
                  key={g.group}
                  className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3.5 py-2.5 text-xs"
                >
                  <p className="font-mono font-semibold text-[#1C1917]">{g.group}</p>
                  <p className="mt-1 leading-relaxed text-[#444444]">{g.effects.join(', ')}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: LANDS, PEOPLES & ARMIES */}
      {subTab === 'lands' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {INITIAL_LANDS.map((land) => (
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
                {INITIAL_PEOPLES.map((ppl) => (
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
              <div className="space-y-1.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                  Ruling Text (NL)
                </p>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#1C1917]">
                  {selectedRule.contentNl}
                </p>
              </div>

              {selectedRule.contentEn && (
                <div className="space-y-1.5 border-t border-[#EBE6DF] pt-4">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    English Subtext
                  </p>
                  <p className="whitespace-pre-wrap text-sm italic leading-relaxed text-[#444444]">
                    {selectedRule.contentEn}
                  </p>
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
              <div className="flex items-center gap-2">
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
                    <span>Edit Ruling</span>
                  </button>
                )}

                {canDelete &&
                  (confirmDeleteId === selectedRule.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteItem(selectedRule.id);
                          setConfirmDeleteId(null);
                          setSelectedRuleId(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-sm bg-[#DC2626] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#B91C1C]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Confirm delete</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-sm border border-[#EBE6DF] bg-white px-2.5 py-1.5 text-xs text-[#444444] hover:text-[#1C1917]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedRule.id)}
                      className="inline-flex items-center gap-1.5 rounded-sm border border-[#EBE6DF] bg-white px-3 py-1.5 text-xs font-medium text-[#6B6560] transition-colors hover:border-[#DC2626]/40 hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Rule</span>
                    </button>
                  ))}
              </div>

              <button
                type="button"
                onClick={() => setSelectedRuleId(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#800020]/50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Herb Detail Modal */}
      {selectedHerb && (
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
                  <span className="text-[#6B6560]">{selectedHerb.primaryBook}</span>
                  {selectedHerb.replacesInspirationAt && (
                    <>
                      <span className="text-[#EBE6DF]">·</span>
                      <span className="font-mono font-semibold text-[#800020]">
                        {selectedHerb.replacesInspirationAt}:1 Core Herb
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
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Primary Book</p>
                  <p className="mt-0.5 font-medium text-[#1C1917]">{selectedHerb.primaryBook}</p>
                  <p className="text-[11px] italic text-[#6B6560]">
                    {getBookEn(selectedHerb.primaryBook)}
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
                          <th className="px-2.5 py-2 font-semibold">Book / Tier (NL / EN)</th>
                          <th className="px-2.5 py-2 font-semibold">Insp.</th>
                          <th className="px-2.5 py-2 font-semibold">Herbs</th>
                          <th className="py-2 pl-2.5 pr-3.5 font-semibold">Effect (NL / EN)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBE6DF]">
                        {selectedHerbRecipes.map((rec) => (
                          <tr key={rec.id}>
                            <td className="whitespace-nowrap py-2.5 pl-3.5 pr-2 font-semibold text-[#1C1917]">
                              {rec.name}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2.5">
                              <p className="text-[#444444]">
                                {rec.book} · <span className="font-mono">{rec.tier}</span>
                              </p>
                              <p className="mt-0.5 italic text-[#6B6560]">
                                {getBookEn(rec.book)} ·{' '}
                                <span className="font-mono">{rec.tier}</span>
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
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setSelectedHerbName(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#800020]/50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Material Detail Modal */}
      {selectedMaterial && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setSelectedMaterialName(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="material-modal-title"
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-[#6B6560]">
                    {parseCraftBook(selectedMaterial.requiredSkill)}
                    {parseCraftTier(selectedMaterial.requiredSkill) !== '—' && (
                      <>
                        {' · '}
                        <span className="font-mono">
                          {parseCraftTier(selectedMaterial.requiredSkill)}
                        </span>
                      </>
                    )}
                  </span>
                  <span className="text-[#EBE6DF]">·</span>
                  <span className="font-mono font-semibold text-[#800020] tabular-nums">
                    +{selectedMaterial.imbueCap} Cap / unit
                  </span>
                </div>
                <h2
                  id="material-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {selectedMaterial.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMaterialName(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {/* Metadata Grid */}
              <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Required Skill</p>
                  <p className="mt-0.5 font-medium text-[#1C1917]">
                    {selectedMaterial.requiredSkill}
                  </p>
                  <p className="text-[11px] italic text-[#6B6560]">
                    {getSkillEn(selectedMaterial.requiredSkill)}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Insp / unit</p>
                  <p className="mt-0.5 font-mono text-[#444444] tabular-nums">
                    {selectedMaterial.inspirationCost}
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Imbue Cap / unit</p>
                  <p className="mt-0.5 font-mono text-[#800020] tabular-nums">
                    +{selectedMaterial.imbueCap}
                  </p>
                </div>
              </div>

              {/* Known Recipes */}
              <div className="space-y-2">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                  Known Recipes for {selectedMaterial.name} ({selectedMaterialRecipes.length})
                </p>

                {selectedMaterialRecipes.length === 0 ? (
                  <div className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-4 py-6 text-center text-xs text-[#6B6560]">
                    No mundane crafting recipes are listed for this material.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-sm border border-[#EBE6DF] bg-white">
                    <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#EBE6DF] bg-[#FAF9F7] font-mono text-[10px] uppercase tracking-wider text-[#6B6560]">
                          <th className="py-2 pl-3.5 pr-2 font-semibold">Name</th>
                          <th className="px-2.5 py-2 font-semibold">Book / Tier (NL / EN)</th>
                          <th className="px-2.5 py-2 font-semibold">Insp.</th>
                          <th className="px-2.5 py-2 font-semibold">Materials</th>
                          <th className="py-2 pl-2.5 pr-3.5 font-semibold">Effect (NL / EN)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBE6DF]">
                        {selectedMaterialRecipes.map((rec) => {
                          const book = parseCraftBook(rec.requiredSkill);
                          const tier = parseCraftTier(rec.requiredSkill);
                          return (
                            <tr key={`${rec.name}-${rec.requiredSkill}-${rec.cost}`}>
                              <td className="whitespace-nowrap py-2.5 pl-3.5 pr-2 font-semibold text-[#1C1917]">
                                {rec.name}
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-2.5">
                                <p className="text-[#444444]">
                                  {book} · <span className="font-mono">{tier}</span>
                                </p>
                                <p className="mt-0.5 italic text-[#6B6560]">
                                  {getBookEn(book)} · <span className="font-mono">{tier}</span>
                                </p>
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-2.5 font-mono text-[#800020] tabular-nums">
                                {parseCraftInsp(rec.cost)}
                              </td>
                              <td className="px-2.5 py-2.5 text-[#444444]">
                                {parseCraftMaterials(rec.cost)}
                              </td>
                              <td className="py-2.5 pl-2.5 pr-3.5 leading-relaxed">
                                <p className="whitespace-pre-line text-[#444444]">{rec.effectNl}</p>
                                <p className="mt-0.5 whitespace-pre-line italic text-[#6B6560]">
                                  {rec.effectEn}
                                </p>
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
            <div className="flex justify-end border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
              <button
                type="button"
                onClick={() => setSelectedMaterialName(null)}
                className="rounded-sm border border-[#EBE6DF] bg-white px-4 py-1.5 text-xs font-medium text-[#1C1917] hover:border-[#800020]/50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Imbue Inscription Detail Modal */}
      {selectedImbue && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4 backdrop-blur-[1px]"
          onClick={() => setSelectedImbueName(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="imbue-modal-title"
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-[#EBE6DF] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EBE6DF] bg-[#FAF9F7] px-6 py-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono font-semibold uppercase tracking-wider text-[#800020]">
                    Imbue Inscription
                  </span>
                  <span className="text-[#EBE6DF]">·</span>
                  <span className="text-[#6B6560]">Type: {selectedImbue.type}</span>
                </div>
                <h2
                  id="imbue-modal-title"
                  className="font-serif text-2xl font-bold text-[#1C1917]"
                >
                  {selectedImbue.name}
                </h2>
                <p className="text-xs italic text-[#6B6560]">{selectedImbue.nameEn}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedImbueName(null)}
                aria-label="Close modal"
                className="rounded-sm border border-transparent p-1.5 text-[#6B6560] transition-colors hover:border-[#EBE6DF] hover:bg-white hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-1 gap-3 rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] p-3.5 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Type</p>
                  <p className="mt-0.5 font-medium text-[#1C1917]">{selectedImbue.type}</p>
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase text-[#6B6560]">Cost</p>
                  <p className="mt-0.5 font-mono font-semibold text-[#800020] tabular-nums">
                    {selectedImbue.costText}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                  Effect (NL / EN)
                </p>
                <p className="text-sm leading-relaxed text-[#1C1917]">{selectedImbue.effectNl}</p>
                <p className="text-xs italic leading-relaxed text-[#6B6560]">
                  {selectedImbue.effectEn}
                </p>
              </div>

              <div className="space-y-1.5 border-t border-[#EBE6DF] pt-4">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                  Requirements (NL / EN)
                </p>
                <p className="text-sm leading-relaxed text-[#444444]">
                  {selectedImbue.requirementsNl}
                </p>
                <p className="text-xs italic leading-relaxed text-[#6B6560]">
                  {selectedImbue.requirementsEn}
                </p>
              </div>

              {selectedImbueEffectGroups.length > 0 && (
                <div className="space-y-2 border-t border-[#EBE6DF] pt-4">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#6B6560]">
                    Referenced Effect Groups
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {selectedImbueEffectGroups.map((g) => (
                      <div
                        key={g.group}
                        className="rounded-sm border border-[#EBE6DF] bg-[#FAF9F7] px-3 py-2 text-xs"
                      >
                        <p className="font-mono font-semibold text-[#1C1917]">{g.group}</p>
                        <p className="mt-0.5 text-[#444444]">{g.effects.join(', ')}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-[#EBE6DF] bg-[#FAF9F7] px-6 py-3.5">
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
    </div>
  );
};

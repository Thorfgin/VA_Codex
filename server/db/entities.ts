import { and, eq } from 'drizzle-orm';
import { normalizeAllowedRoles } from '../../src/types.js';
import type {
  AlchemyRecipe,
  CombatCall,
  CraftingMaterial,
  GameSignal,
  HerbInfo,
  ImbueInscription,
  LandInfo,
  MundaneCraftRecipe,
  PeopleInfo,
  Role,
  RuleCategory,
  RuleStatus,
  RulesetItem,
  SubcategoryAccessRule,
  User,
} from '../../src/types.js';
import {
  DomainEntityType,
  alchemyRecipeHerbsTable,
  alchemyRecipesTable,
  combatCallsTable,
  contentBlocksTable,
  contentPagesTable,
  craftingMaterialsTable,
  craftingRecipeMaterialsTable,
  craftingRecipesTable,
  entityTagsTable,
  gameSignalsTable,
  herbsTable,
  imbuesTable,
  landProducesTable,
  landsTable,
  peoplesTable,
  reviewVotesTable,
  roleDefinitionsTable,
  rulesTable,
  rulesetVersionsTable,
  skillPrerequisitesTable,
  skillsTable,
  definitionPagesTable,
  spellDefinitionsTable,
  spellTechniqueTypesTable,
  spellTechniquesTable,
  subcategoryAccessRulesTable,
  tagsTable,
  userRolesTable,
  usersTable,
} from '../../src/db/schema.js';
import { slugifyTagId } from '../../src/data/callsSignalsSeed.js';
import {
  ALCHEMY_SKILL_NAMES,
  RecipeHerbIngredient,
  formatHerbRequirementList,
  parseHerbRequirementList,
} from '../../src/data/alchemyRecipesSeed.js';
import {
  RecipeMaterialRequirement,
  parseCostMaterialRequirements,
} from '../../src/data/craftingRecipesSeed.js';
import {
  SkillCategoryType,
  SkillEntry,
  SkillLevel,
  getAlchemySkillId,
  getCraftingSkillId,
  splitSkillName,
} from '../../src/data/skills.js';
import type { SpellDefinitionGroup, SpellTypeEntry } from '../../src/data/spellTypes.js';
import {
  DefinitionPageEntry,
  inferDefinitionPageSlug,
} from '../../src/data/definitionPagesSeed.js';
import { inferSpellDefinitionGroup } from '../../src/data/spellDefinitionsSeed.js';
import {
  AbilityKind,
  AbilityLevel,
  AbilityTier,
  SpellTechniqueEntry,
  inferSpellTechniqueKind,
  inferSpellTechniqueTier,
} from '../../src/data/spellTechniquesSeed.js';
import {
  ContentBlockEntry,
  ContentBlockType,
  ContentPageEntry,
  inferContentBlockPageSlug,
  inferContentBlockType,
} from '../../src/data/contentPagesSeed.js';
import type { CodexDatabase } from './client.js';

type DbExecutor = Pick<
  CodexDatabase,
  'select' | 'insert' | 'update' | 'delete'
>;

export function formatDateOnly(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (typeof val === 'string') return val.slice(0, 10);
  return val.toISOString().slice(0, 10);
}

export function formatDateTimeStamp(val: Date | string | null | undefined): string {
  const d = val ? (typeof val === 'string' ? new Date(val) : val) : new Date();
  if (Number.isNaN(d.getTime())) {
    return typeof val === 'string' ? val : new Date().toISOString().slice(0, 16).replace('T', ' ');
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

export function entityKey(entityType: DomainEntityType, entityId: string): string {
  return `${entityType}::${entityId}`;
}

export function parseCallMetaFromText(
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    callType: CombatCall['type'];
    damageOrDurationNl: string;
    damageOrDurationEn: string;
    mindAffecting: boolean;
  }>
): {
  callType: CombatCall['type'];
  damageOrDurationNl: string;
  damageOrDurationEn: string;
  mindAffecting: boolean;
  descriptionNl: string;
  descriptionEn: string;
} {
  const typeMatch = contentNl.match(/^Type:\s*(Direct|Enchantment|Modifier|Response)\s*$/im);
  const dmgNlMatch = contentNl.match(/^Damage\/Duration:\s*(.+)$/im);
  const dmgEnMatch = contentEn.match(/^Damage\/Duration:\s*(.+)$/im);

  const stripMeta = (text: string) =>
    text
      .replace(/^Type:\s*.*\n?/gim, '')
      .replace(/^Damage\/Duration:\s*.*\n?/gim, '')
      .replace(/^\s+/, '');

  const callType = (typeMatch?.[1] as CombatCall['type'] | undefined) ?? fallback?.callType ?? 'Direct';
  return {
    callType,
    damageOrDurationNl: dmgNlMatch?.[1]?.trim() ?? fallback?.damageOrDurationNl ?? '',
    damageOrDurationEn:
      dmgEnMatch?.[1]?.trim() ??
      dmgNlMatch?.[1]?.trim() ??
      fallback?.damageOrDurationEn ??
      '',
    mindAffecting: fallback?.mindAffecting ?? false,
    descriptionNl: typeMatch || dmgNlMatch ? stripMeta(contentNl) : contentNl,
    descriptionEn: typeMatch || dmgEnMatch ? stripMeta(contentEn) : contentEn,
  };
}

export function parseSignalMetaFromText(
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{ whoCanCall: string }>
): {
  whoCanCall: string;
  descriptionNl: string;
  descriptionEn: string;
} {
  const whoMatch = contentNl.match(/^Who can call:\s*(.+)$/im);
  const stripMeta = (text: string) =>
    text.replace(/^Who can call:\s*.*\n?/gim, '').replace(/^\s+/, '');
  return {
    whoCanCall: whoMatch?.[1]?.trim() ?? fallback?.whoCanCall ?? '',
    descriptionNl: whoMatch ? stripMeta(contentNl) : contentNl,
    descriptionEn: /^Who can call:/im.test(contentEn) ? stripMeta(contentEn) : contentEn,
  };
}

export function parseHerbMetaFromText(
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    rarity: HerbInfo['rarity'];
    primarySkill: string;
    replacesInspirationAt: number | null;
  }>
): {
  rarity: HerbInfo['rarity'];
  primarySkill: string;
  replacesInspirationAt: number | null;
  loreNl: string;
  loreEn: string;
} {
  const rarityMatch = contentNl.match(/^(?:Zeldzaamheid|Rarity):\s*(Common|Scarce|Rare)\s*$/im);
  const skillMatch = contentNl.match(
    /^(?:Primaire vaardigheid|Primair boek|Primary skill):\s*(.+)$/im
  );
  const swapMatch = contentNl.match(/^(?:Inspiratie-ruil|Inspiration swap):\s*(.+)$/im);

  let replacesInspirationAt: number | null = fallback?.replacesInspirationAt ?? null;
  if (swapMatch?.[1]) {
    const num = swapMatch[1].match(/(\d+)\s*:\s*1/);
    replacesInspirationAt = num ? Number(num[1]) : null;
  }

  const stripMeta = (text: string) =>
    text
      .replace(/^(?:Zeldzaamheid|Rarity):\s*.*\n?/gim, '')
      .replace(/^(?:Primaire vaardigheid|Primair boek|Primary skill):\s*.*\n?/gim, '')
      .replace(/^(?:Kernkruid|Core herb):\s*.*\n?/gim, '')
      .replace(/^(?:Inspiratie-ruil|Inspiration swap):\s*.*\n?/gim, '')
      .replace(/^\s+/, '');

  const hasMetaNl = Boolean(rarityMatch || skillMatch || swapMatch || /^(?:Kernkruid|Core herb):/im.test(contentNl));
  const hasMetaEn = /^(?:Rarity|Primary skill|Core herb|Inspiration swap):/im.test(contentEn);

  return {
    rarity: (rarityMatch?.[1] as HerbInfo['rarity'] | undefined) ?? fallback?.rarity ?? 'Common',
    primarySkill: skillMatch?.[1]?.trim() ?? fallback?.primarySkill ?? 'Meerdere vaardigheden',
    replacesInspirationAt,
    loreNl: hasMetaNl ? stripMeta(contentNl) : contentNl,
    loreEn: hasMetaEn ? stripMeta(contentEn) : contentEn,
  };
}

export function parseRecipeMetaFromText(
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    skillName: AlchemyRecipe['skill'];
    tier: AlchemyRecipe['tier'];
    inspiration: number;
    ingredients: RecipeHerbIngredient[];
  }>
): {
  skillName: AlchemyRecipe['skill'];
  tier: AlchemyRecipe['tier'];
  skillId: string;
  inspiration: number;
  ingredients: RecipeHerbIngredient[];
  effectNl: string;
  effectEn: string;
} {
  const skillMatch = contentNl.match(/^(?:Vaardigheid|Boek|Skill):\s*(.+)$/im);
  const tierMatch = contentNl.match(/^(?:Tier|Niveau):\s*(A|B|C)\s*$/im);
  const inspMatch = contentNl.match(/^(?:Inspiratie|Inspiration):\s*(\d+)/im);
  const herbsMatch = contentNl.match(/^(?:Kruiden|Herbs):\s*(.+)$/im);

  const matchedSkillRaw = skillMatch?.[1]?.trim() ?? '';
  const skillFromText = ALCHEMY_SKILL_NAMES.find((s) =>
    matchedSkillRaw.toLowerCase().startsWith(s.toLowerCase())
  );
  const skillName = skillFromText ?? fallback?.skillName ?? 'Genezende Dranken';
  const tierFromSkill = matchedSkillRaw.match(/\b(A|B|C)\s*$/i)?.[1]?.toUpperCase();
  const tier = ((tierMatch?.[1]?.toUpperCase() || tierFromSkill) as AlchemyRecipe['tier'] | undefined) ??
    fallback?.tier ??
    'A';

  const inspiration = inspMatch
    ? Math.max(0, Number(inspMatch[1]) || 0)
    : (fallback?.inspiration ?? 1);

  let ingredients: RecipeHerbIngredient[] = fallback?.ingredients ?? [];
  if (herbsMatch?.[1]) {
    const rawList = herbsMatch[1].trim();
    if (/^(geen|none|—|-)$/i.test(rawList)) {
      ingredients = [];
    } else {
      ingredients = parseHerbRequirementList(rawList.split(','));
    }
  }

  const stripMeta = (text: string) =>
    text
      .replace(/^(?:Vaardigheid|Boek|Skill):\s*.*\n?/gim, '')
      .replace(/^(?:Tier|Niveau):\s*.*\n?/gim, '')
      .replace(/^(?:Inspiratie|Inspiration):\s*.*\n?/gim, '')
      .replace(/^(?:Kruiden|Herbs):\s*.*\n?/gim, '')
      .replace(/^(?:Effect):\s*\n?/gim, '')
      .replace(/^\s+/, '');

  const hasMetaNl = Boolean(skillMatch || tierMatch || inspMatch || herbsMatch);
  const hasMetaEn = /^(?:Skill|Tier|Inspiration|Herbs|Effect):/im.test(contentEn);

  return {
    skillName,
    tier,
    skillId: getAlchemySkillId(skillName, tier),
    inspiration,
    ingredients,
    effectNl: hasMetaNl ? stripMeta(contentNl) : contentNl,
    effectEn: hasMetaEn ? stripMeta(contentEn) : contentEn,
  };
}

export function parseMaterialMetaFromText(
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    rarity: CraftingMaterial['rarity'];
    inspirationCost: number;
    imbueCap: number;
    requiredSkill: string;
    skillId: string | null;
  }>
): {
  rarity: NonNullable<CraftingMaterial['rarity']> | null;
  inspirationCost: number;
  imbueCap: number;
  requiredSkill: string;
  skillId: string | null;
  notesNl: string;
  notesEn: string;
} {
  const matLineMatch = contentNl.match(/^(?:Materiaal|Material):\s*(.+)$/im);
  const rarityMatch = contentNl.match(
    /^(?:Zeldzaamheid\s*\/\s*Rarity|Zeldzaamheid|Rarity):\s*(Common|Scarce|Rare|None|N\/A|—|-)?\s*$/im
  );
  const skillMatch = contentNl.match(/^(?:Vaardigheid|Required skill):\s*(.+)$/im);
  const inspMatch = contentNl.match(
    /^(?:Inspiratie\s*\/\s*eenheid|Inspiration\s*\/\s*unit):\s*([\d.,]+)/im
  );
  const capMatch = contentNl.match(
    /^(?:Imbue Cap\s*\/\s*eenheid|Imbue Cap\s*\/\s*unit):\s*\+?(\d+)/im
  );

  const requiredSkill =
    skillMatch?.[1]?.trim() ?? fallback?.requiredSkill ?? 'Elke crafting vaardigheid';

  let rarity: NonNullable<CraftingMaterial['rarity']> | null;
  if (rarityMatch) {
    const raw = rarityMatch[1]?.trim().toLowerCase();
    if (raw === 'common') rarity = 'Common';
    else if (raw === 'scarce') rarity = 'Scarce';
    else if (raw === 'rare') rarity = 'Rare';
    else rarity = null;
  } else if (fallback && 'rarity' in fallback && fallback.rarity !== undefined) {
    rarity = fallback.rarity ?? null;
  } else {
    const tierMatch = requiredSkill.trim().match(/\b([ABC])$/);
    rarity =
      tierMatch?.[1] === 'A'
        ? 'Common'
        : tierMatch?.[1] === 'B'
        ? 'Scarce'
        : tierMatch?.[1] === 'C'
        ? 'Rare'
        : null;
  }

  let inspirationCost = fallback?.inspirationCost ?? 1;
  if (inspMatch?.[1]) {
    const parsedNum = Number(inspMatch[1].replace(',', '.'));
    if (Number.isFinite(parsedNum) && parsedNum >= 0) {
      inspirationCost = parsedNum;
    }
  }

  let imbueCap = fallback?.imbueCap ?? 0;
  if (capMatch?.[1]) {
    const parsedCap = Number(capMatch[1]);
    if (Number.isFinite(parsedCap) && parsedCap >= 0) {
      imbueCap = Math.floor(parsedCap);
    }
  }

  const skillId = getCraftingSkillId(requiredSkill) ?? fallback?.skillId ?? null;

  const stripMeta = (text: string) =>
    text
      .replace(/^(?:Materiaal|Material):\s*.*\n?/gim, '')
      .replace(/^(?:Zeldzaamheid\s*\/\s*Rarity|Zeldzaamheid|Rarity):\s*.*\n?/gim, '')
      .replace(/^(?:Vaardigheid|Required skill):\s*.*\n?/gim, '')
      .replace(/^(?:Inspiratie\s*\/\s*eenheid|Inspiration\s*\/\s*unit):\s*.*\n?/gim, '')
      .replace(/^(?:Imbue Cap\s*\/\s*eenheid|Imbue Cap\s*\/\s*unit):\s*.*\n?/gim, '')
      .replace(/^\s+/, '');

  const hasMetaNl = Boolean(matLineMatch || rarityMatch || skillMatch || inspMatch || capMatch);
  const hasMetaEn =
    /^(?:Material|Rarity|Required skill|Inspiration\s*\/\s*unit|Imbue Cap\s*\/\s*unit):/im.test(
      contentEn
    );

  return {
    rarity,
    inspirationCost,
    imbueCap,
    requiredSkill,
    skillId,
    notesNl: hasMetaNl ? stripMeta(contentNl) : contentNl,
    notesEn: hasMetaEn ? stripMeta(contentEn) : contentEn,
  };
}

export function parseCraftingRecipeMetaFromText(
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    requiredSkill: string;
    skillId: string;
    cost: string;
    materials: RecipeMaterialRequirement[];
  }>,
  knownMaterialNames?: string[]
): {
  requiredSkill: string;
  skillId: string;
  cost: string;
  materials: RecipeMaterialRequirement[];
  effectNl: string;
  effectEn: string;
} {
  const itemLineMatch = contentNl.match(/^(?:Voorwerp|Item):\s*(.+)$/im);
  const skillMatch = contentNl.match(/^(?:Vaardigheid|Required skill):\s*(.+)$/im);
  const costMatch = contentNl.match(/^(?:Kosten|Cost):\s*(.+)$/im);
  const linkedMatch = contentNl.match(/^(?:Gekoppelde materialen|Linked materials):\s*(.+)$/im);

  const requiredSkill =
    skillMatch?.[1]?.trim() ?? fallback?.requiredSkill ?? 'Meestersmid A';
  const cost = costMatch?.[1]?.trim() ?? fallback?.cost ?? '1 insp';
  const skillId = getCraftingSkillId(requiredSkill) ?? fallback?.skillId ?? '';

  const materials = costMatch
    ? parseCostMaterialRequirements(cost, knownMaterialNames)
    : (fallback?.materials ?? parseCostMaterialRequirements(cost, knownMaterialNames));

  const stripMeta = (text: string) =>
    text
      .replace(/^(?:Voorwerp|Item):\s*.*\n?/gim, '')
      .replace(/^(?:Vaardigheid|Required skill):\s*.*\n?/gim, '')
      .replace(/^(?:Kosten|Cost):\s*.*\n?/gim, '')
      .replace(/^(?:Gekoppelde materialen|Linked materials):\s*.*\n?/gim, '')
      .replace(/^\s+/, '');

  const hasMetaNl = Boolean(itemLineMatch || skillMatch || costMatch || linkedMatch);
  const hasMetaEn = /^(?:Item|Required skill|Cost|Linked materials):/im.test(contentEn);

  return {
    requiredSkill,
    skillId,
    cost,
    materials,
    effectNl: hasMetaNl ? stripMeta(contentNl) : contentNl,
    effectEn: hasMetaEn ? stripMeta(contentEn) : contentEn,
  };
}

export async function syncCraftingRecipeMaterials(
  db: DbExecutor,
  recipeId: string,
  materials: RecipeMaterialRequirement[]
): Promise<void> {
  await db
    .delete(craftingRecipeMaterialsTable)
    .where(eq(craftingRecipeMaterialsTable.recipeId, recipeId));

  if (materials.length === 0) return;

  const existingMats = await db
    .select({ id: craftingMaterialsTable.id, name: craftingMaterialsTable.name })
    .from(craftingMaterialsTable);
  const matIdByName = new Map(
    existingMats.map((m) => [m.name.trim().toLowerCase(), m.id])
  );
  const validMatIds = new Set(existingMats.map((m) => m.id));

  await db
    .insert(craftingRecipeMaterialsTable)
    .values(
      materials.map((mat) => ({
        recipeId,
        materialId:
          (mat.materialId && validMatIds.has(mat.materialId) ? mat.materialId : null) ??
          matIdByName.get(mat.materialName.trim().toLowerCase()) ??
          null,
        materialName: mat.materialName,
        quantity: Math.max(1, Math.floor(mat.quantity || 1)),
        quantityExpr: mat.quantityExpr ?? null,
      }))
    )
    .onConflictDoNothing();
}

export async function syncRecipeHerbs(
  db: DbExecutor,
  recipeId: string,
  ingredients: RecipeHerbIngredient[]
): Promise<void> {
  await db
    .delete(alchemyRecipeHerbsTable)
    .where(eq(alchemyRecipeHerbsTable.recipeId, recipeId));

  if (ingredients.length === 0) return;

  const existingHerbs = await db
    .select({ id: herbsTable.id, name: herbsTable.name })
    .from(herbsTable);
  const herbIdByName = new Map(
    existingHerbs.map((h) => [h.name.trim().toLowerCase(), h.id])
  );
  const validHerbIds = new Set(existingHerbs.map((h) => h.id));

  await db
    .insert(alchemyRecipeHerbsTable)
    .values(
      ingredients.map((ing) => ({
        recipeId,
        herbId:
          (ing.herbId && validHerbIds.has(ing.herbId) ? ing.herbId : null) ??
          herbIdByName.get(ing.herbName.trim().toLowerCase()) ??
          null,
        herbName: ing.herbName,
        quantity: Math.max(1, Math.floor(ing.quantity || 1)),
      }))
    )
    .onConflictDoNothing();
}

export function parseSkillMetaFromText(
  titleNl: string,
  titleEn: string,
  contentNl: string,
  contentEn: string,
  tags: string[] = [],
  fallback?: Partial<{
    skillType: SkillCategoryType;
    skillCategoryNl: string;
    skillCategoryEn: string;
    skillLevel: SkillLevel | null;
    costPoints: number;
    requirementsNl: string;
    requirementsEn: string;
    prerequisiteSkillIds: string[];
  }>
): {
  skillType: SkillCategoryType;
  skillCategoryNl: string;
  skillCategoryEn: string;
  baseNameNl: string;
  baseNameEn: string;
  skillLevel: SkillLevel | null;
  nameSuffixNl: string;
  nameSuffixEn: string;
  nameNl: string;
  nameEn: string;
  costPoints: number;
  requirementsNl: string;
  requirementsEn: string;
  descriptionNl: string;
  descriptionEn: string;
  prerequisiteSkillIds: string[];
} {
  const cleanTitleNl = titleNl.replace(/^(?:Nieuwe Vaardigheid|Vaardigheid|Verwijder(?:ing)?):\s*/i, '').trim();
  const cleanTitleEn = (titleEn || cleanTitleNl)
    .replace(/^(?:New Skill|Skill|Deletion):\s*/i, '')
    .trim();

  const nameNlMatch = contentNl.match(/^Naam:\s*(.+?)(?:\s*\(\d+\s*(?:pt|punt|punten)?\))?\s*$/im);
  const nameEnMatch = contentEn.match(/^Name:\s*(.+?)(?:\s*\(\d+\s*(?:pt|point|points)?\))?\s*$/im);
  const levelMatch = contentNl.match(/^(?:Niveau|Level):\s*(A|B|C|D|Geen|None)\s*$/im);
  const catNlMatch = contentNl.match(/^(?:Categorie|Category):\s*(.+)$/im);
  const catEnMatch = contentEn.match(/^(?:Category|Categorie):\s*(.+)$/im);
  const costMatch =
    contentNl.match(/^(?:Kosten|Cost):\s*(\d+)/im) ??
    contentEn.match(/^(?:Cost|Kosten):\s*(\d+)/im);
  const reqNlMatch = contentNl.match(/^(?:Vereisten|Requirements):\s*(.+)$/im);
  const reqEnMatch = contentEn.match(/^(?:Requirements|Vereisten):\s*(.+)$/im);
  const descNlMatch = contentNl.match(/(?:^|\n)(?:Omschrijving|Description):\s*([\s\S]*)$/i);
  const descEnMatch = contentEn.match(/(?:^|\n)(?:Description|Omschrijving):\s*([\s\S]*)$/i);

  const nameNl = nameNlMatch?.[1]?.trim() || cleanTitleNl || 'Unnamed Skill';
  const nameEn = nameEnMatch?.[1]?.trim() || cleanTitleEn || nameNl;
  const splitNl = splitSkillName(nameNl);
  const splitEn = splitSkillName(nameEn);

  const rawLevel = levelMatch?.[1]?.trim().toUpperCase();
  const parsedLevel: SkillLevel | null =
    rawLevel === 'A' || rawLevel === 'B' || rawLevel === 'C' || rawLevel === 'D'
      ? rawLevel
      : (fallback?.skillLevel ?? splitNl.skillLevel ?? splitEn.skillLevel ?? null);

  const tagsLower = tags.map((t) => t.trim().toLowerCase());
  const skillType: SkillCategoryType = tagsLower.includes('extra skills')
    ? 'extra'
    : tagsLower.includes('basic skills')
    ? 'basic'
    : parsedLevel === 'C' || parsedLevel === 'D'
    ? 'extra'
    : (fallback?.skillType ?? 'basic');

  const costPoints = costMatch
    ? Math.max(0, Number(costMatch[1]) || 0)
    : (fallback?.costPoints ?? 1);

  const stripSkillMeta = (text: string) =>
    text
      .replace(/^(?:Naam|Name):\s*.*\n?/gim, '')
      .replace(/^(?:Niveau|Level):\s*.*\n?/gim, '')
      .replace(/^(?:Categorie|Category):\s*.*\n?/gim, '')
      .replace(/^(?:Kosten|Cost):\s*.*\n?/gim, '')
      .replace(/^(?:Vereisten|Requirements):\s*.*\n?/gim, '')
      .replace(/^(?:Omschrijving|Description):\s*/gim, '')
      .trim();

  const descriptionNl = descNlMatch?.[1]?.trim() ?? (nameNlMatch || costMatch ? stripSkillMeta(contentNl) : contentNl.trim());
  const descriptionEn =
    descEnMatch?.[1]?.trim() ??
    (nameEnMatch || /^(?:Cost|Requirements|Description):/im.test(contentEn)
      ? stripSkillMeta(contentEn)
      : contentEn.trim() || descriptionNl);

  return {
    skillType,
    skillCategoryNl: catNlMatch?.[1]?.trim() ?? fallback?.skillCategoryNl ?? 'Kennis & Algemeen',
    skillCategoryEn: catEnMatch?.[1]?.trim() ?? fallback?.skillCategoryEn ?? 'Knowledge & General',
    baseNameNl: splitNl.baseName || nameNl,
    baseNameEn: splitEn.baseName || nameEn,
    skillLevel: parsedLevel,
    nameSuffixNl: splitNl.suffix,
    nameSuffixEn: splitEn.suffix,
    nameNl,
    nameEn,
    costPoints,
    requirementsNl: reqNlMatch?.[1]?.trim() ?? fallback?.requirementsNl ?? 'Geen vereisten',
    requirementsEn: reqEnMatch?.[1]?.trim() ?? fallback?.requirementsEn ?? 'No requirements',
    descriptionNl,
    descriptionEn,
    prerequisiteSkillIds: fallback?.prerequisiteSkillIds ?? [],
  };
}

export async function syncSkillPrerequisites(
  db: DbExecutor,
  skillId: string,
  prerequisiteSkillIds: string[],
  requirementsText?: string
): Promise<void> {
  await db
    .delete(skillPrerequisitesTable)
    .where(eq(skillPrerequisitesTable.skillId, skillId));

  const existingSkills = await db
    .select({ id: skillsTable.id, nameNl: skillsTable.nameNl, nameEn: skillsTable.nameEn })
    .from(skillsTable);
  const validIds = new Set(existingSkills.map((s) => s.id));
  const resolved = new Set<string>();

  for (const pid of prerequisiteSkillIds) {
    const clean = pid.trim();
    if (clean && clean !== skillId && validIds.has(clean)) {
      resolved.add(clean);
    }
  }

  if (resolved.size === 0 && requirementsText && !/^(?:geen|no requirements|none|-|—)/i.test(requirementsText.trim())) {
    const reqLower = requirementsText.toLowerCase();
    for (const s of existingSkills) {
      if (s.id === skillId) continue;
      if (
        (s.nameNl && reqLower.includes(s.nameNl.toLowerCase())) ||
        (s.nameEn && reqLower.includes(s.nameEn.toLowerCase()))
      ) {
        resolved.add(s.id);
      }
    }
  }

  if (resolved.size === 0) return;

  await db
    .insert(skillPrerequisitesTable)
    .values(
      Array.from(resolved).map((prerequisiteSkillId) => ({
        skillId,
        prerequisiteSkillId,
      }))
    )
    .onConflictDoNothing();
}

export function parseSpellDefinitionMetaFromText(
  code: string,
  sourceBook: string | undefined,
  tags: string[] = [],
  titleNl: string,
  titleEn: string,
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    definitionGroup: SpellDefinitionGroup;
    ruleCategory: string;
    summaryNl: string;
    summaryEn: string;
  }>
): {
  definitionGroup: SpellDefinitionGroup;
  name: string;
  nameEn: string;
  ruleCategory: string;
  summaryNl: string;
  summaryEn: string;
  descriptionNl: string;
  descriptionEn: string;
} {
  const definitionGroup =
    fallback?.definitionGroup ?? inferSpellDefinitionGroup(code, sourceBook);

  const catMatch = contentNl.match(/^(?:Categorie|Category|Rule Category):\s*(.+)$/im);
  const sumNlMatch = contentNl.match(/^(?:Samenvatting|Summary):\s*(.+)$/im);
  const sumEnMatch = contentEn.match(/^(?:Summary|Samenvatting):\s*(.+)$/im);

  let ruleCategory = fallback?.ruleCategory || catMatch?.[1]?.trim() || '';
  if (!ruleCategory) {
    const knownCatTag = tags.find((t) =>
      ['Spell Type', 'Spell Range', 'Spell Duration', 'General'].includes(t.trim())
    );
    if (knownCatTag) ruleCategory = knownCatTag.trim();
    else if (sourceBook?.includes('Spell Type')) ruleCategory = 'Spell Type';
    else if (sourceBook?.includes('Spell Range')) ruleCategory = 'Spell Range';
    else if (sourceBook?.includes('Spell Duration')) ruleCategory = 'Spell Duration';
    else ruleCategory = 'General';
  }

  const stripMeta = (text: string) =>
    text
      .replace(/^(?:Categorie|Category|Rule Category):\s*.*\n?/gim, '')
      .replace(/^(?:Samenvatting|Summary):\s*.*\n?/gim, '')
      .trim();

  const descriptionNl = catMatch || sumNlMatch ? stripMeta(contentNl) : contentNl.trim();
  const descriptionEn =
    /^(?:Category|Rule Category|Summary):/im.test(contentEn)
      ? stripMeta(contentEn)
      : contentEn.trim() || descriptionNl;

  const firstSentence = (txt: string) =>
    txt.split(/\n+/)[0]?.trim().slice(0, 180) ?? '';

  return {
    definitionGroup,
    name: titleNl.trim() || 'Definition',
    nameEn: (titleEn || titleNl).trim() || 'Definition',
    ruleCategory,
    summaryNl: sumNlMatch?.[1]?.trim() || fallback?.summaryNl || firstSentence(descriptionNl),
    summaryEn:
      sumEnMatch?.[1]?.trim() ||
      fallback?.summaryEn ||
      firstSentence(descriptionEn) ||
      sumNlMatch?.[1]?.trim() ||
      '',
    descriptionNl,
    descriptionEn,
  };
}

export function parseSpellTechniqueMetaFromText(
  code: string,
  sourceBook: string | undefined,
  tags: string[] = [],
  titleNl: string,
  titleEn: string,
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    kind: AbilityKind;
    tier: AbilityTier;
    skillId: string | null;
    level: AbilityLevel;
    manaCost: number;
    incantationPart1: string;
    incantationPart2: string;
    descriptionNl: string;
    descriptionEn: string;
    spellTypes: string[];
    rangeDefId: string | null;
    rangeNl: string;
    rangeEn: string;
    durationDefId: string | null;
    durationNl: string;
    durationEn: string;
  }>
): {
  kind: AbilityKind;
  tier: AbilityTier;
  skillId: string | null;
  nameNl: string;
  nameEn: string;
  level: AbilityLevel;
  manaCost: number;
  incantationPart1: string;
  incantationPart2: string;
  descriptionNl: string;
  descriptionEn: string;
  spellTypes: string[];
  rangeDefId: string | null;
  rangeNl: string;
  rangeEn: string;
  durationDefId: string | null;
  durationNl: string;
  durationEn: string;
} {
  const kind = fallback?.kind ?? inferSpellTechniqueKind(code, sourceBook);
  const levelMatch =
    contentNl.match(/^Level:\s*([1-4])\s*$/im) ??
    contentEn.match(/^Level:\s*([1-4])\s*$/im);
  const parsedLevel = levelMatch ? (Number(levelMatch[1]) as AbilityLevel) : undefined;
  const level: AbilityLevel =
    fallback?.level ?? (parsedLevel && parsedLevel >= 1 && parsedLevel <= 4 ? parsedLevel : 1);

  const tier = fallback?.tier ?? inferSpellTechniqueTier(sourceBook, tags, level);

  const manaMatch =
    contentNl.match(/^Mana:\s*(\d+)/im) ??
    contentEn.match(/^Mana:\s*(\d+)/im);
  const manaCost =
    fallback?.manaCost ?? (manaMatch ? Number(manaMatch[1]) : level === 4 ? 5 : level);

  const incantMatch =
    contentNl.match(/^Incantatie:\s*(.+)$/im) ??
    contentEn.match(/^Incantation:\s*(.+)$/im);
  let incantationPart1 = fallback?.incantationPart1 ?? '';
  let incantationPart2 = fallback?.incantationPart2 ?? '';
  if (!fallback?.incantationPart1 && incantMatch?.[1]) {
    const parts = incantMatch[1].split(',').map((s) => s.trim());
    incantationPart1 = parts[0] ?? '';
    incantationPart2 = parts.slice(1).join(', ').trim();
  }

  const descNlMatch = contentNl.match(/^Omschrijving:\s*([\s\S]*?)(?=\n(?:Type|Afstand|Duur):|\s*$)/im);
  const descEnMatch = contentEn.match(/^Description:\s*([\s\S]*?)(?=\n(?:Type|Range|Duration):|\s*$)/im);
  const typeMatch =
    contentNl.match(/^Type:\s*(.+)$/im) ??
    contentEn.match(/^Type:\s*(.+)$/im);
  const rangeNlMatch = contentNl.match(/^Afstand:\s*(.+)$/im);
  const rangeEnMatch = contentEn.match(/^Range:\s*(.+)$/im);
  const durationNlMatch = contentNl.match(/^Duur:\s*(.+)$/im);
  const durationEnMatch = contentEn.match(/^Duration:\s*(.+)$/im);

  const cleanBracket = (raw?: string | null) =>
    (raw ?? '').replace(/\s*\[[^\]]*\]\s*$/, '').trim();

  const spellTypes =
    fallback?.spellTypes && fallback.spellTypes.length > 0
      ? fallback.spellTypes
      : typeMatch?.[1]
      ? typeMatch[1]
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

  const cleanNameNl = titleNl.replace(/^(?:Nieuwe\s+(?:spreuk|techniek):\s*)/i, '').trim() || code;
  const cleanNameEn =
    titleEn.replace(/^(?:New\s+(?:spell|technique):\s*)/i, '').trim() || cleanNameNl;

  return {
    kind,
    tier,
    skillId: fallback?.skillId ?? null,
    nameNl: cleanNameNl,
    nameEn: cleanNameEn,
    level,
    manaCost,
    incantationPart1,
    incantationPart2,
    descriptionNl:
      fallback?.descriptionNl ?? descNlMatch?.[1]?.trim() ?? contentNl.trim(),
    descriptionEn:
      fallback?.descriptionEn ??
      descEnMatch?.[1]?.trim() ??
      contentEn.trim() ??
      contentNl.trim(),
    spellTypes,
    rangeDefId: fallback?.rangeDefId ?? null,
    rangeNl: fallback?.rangeNl ?? cleanBracket(rangeNlMatch?.[1]),
    rangeEn: fallback?.rangeEn ?? (cleanBracket(rangeEnMatch?.[1]) || cleanBracket(rangeNlMatch?.[1])),
    durationDefId: fallback?.durationDefId ?? null,
    durationNl: fallback?.durationNl ?? cleanBracket(durationNlMatch?.[1]),
    durationEn:
      fallback?.durationEn ??
      (cleanBracket(durationEnMatch?.[1]) || cleanBracket(durationNlMatch?.[1])),
  };
}

export async function syncSpellTechniqueTypes(
  db: DbExecutor,
  spellTechniqueId: string,
  spellTypes: string[],
  defIdByName?: Map<string, string>
): Promise<void> {
  await db
    .delete(spellTechniqueTypesTable)
    .where(eq(spellTechniqueTypesTable.spellTechniqueId, spellTechniqueId));

  const cleaned = Array.from(
    new Map(
      spellTypes
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => [t.toLowerCase(), t])
    ).values()
  );
  if (cleaned.length === 0) return;

  let lookup = defIdByName;
  if (!lookup) {
    const defRows = await db
      .select({
        id: spellDefinitionsTable.id,
        name: spellDefinitionsTable.name,
        nameEn: spellDefinitionsTable.nameEn,
      })
      .from(spellDefinitionsTable);
    lookup = new Map<string, string>();
    for (const d of defRows) {
      lookup.set(d.name.trim().toLowerCase(), d.id);
      if (d.nameEn) lookup.set(d.nameEn.trim().toLowerCase(), d.id);
    }
  }

  await db
    .insert(spellTechniqueTypesTable)
    .values(
      cleaned.map((typeName, idx) => ({
        spellTechniqueId,
        typeName,
        definitionId: lookup!.get(typeName.toLowerCase()) ?? null,
        sortOrder: idx + 1,
      }))
    )
    .onConflictDoNothing();
}

export function parseImbueMetaFromText(
  code: string,
  tags: string[] = [],
  titleNl: string,
  titleEn: string,
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    imbueType: ImbueInscription['type'];
    costText: string;
    effectNl: string;
    effectEn: string;
    requirementsNl: string;
    requirementsEn: string;
    isCustom: boolean;
    callId: string | null;
    categoryGroupDefId: string | null;
  }>
): {
  name: string;
  nameEn: string;
  imbueType: ImbueInscription['type'];
  costText: string;
  effectNl: string;
  effectEn: string;
  requirementsNl: string;
  requirementsEn: string;
  isCustom: boolean;
  callRef: string | null;
  categoryGroupRef: string | null;
} {
  const upperCode = code.trim().toUpperCase();
  const isCustom =
    fallback?.isCustom ??
    (upperCode.startsWith('VA-IMB-CUST-') ||
      tags.some((t) => t.trim().toLowerCase().includes('custom imbue')));

  const nameNlMatch = contentNl.match(/^(?:Custom Inscriptie|Inscriptie|Custom Inscription|Inscription):\s*(.+)$/im);
  const nameEnMatch = contentEn.match(/^(?:Custom Inscription|Inscription|Custom Inscriptie|Inscriptie):\s*(.+)$/im);
  const typeMatch = contentNl.match(/^Type:\s*(Rune|Glyph|Both)\s*$/im);
  const costMatch =
    contentNl.match(/^(?:Imbue-kosten|Imbue cost):\s*(.+)$/im) ??
    contentEn.match(/^(?:Imbue cost|Imbue-kosten):\s*(.+)$/im);
  const callMatch =
    contentNl.match(/^(?:Gekoppelde Call|Linked Call|Call):\s*(.+)$/im) ??
    contentEn.match(/^(?:Linked Call|Call|Gekoppelde Call):\s*(.+)$/im);
  const groupMatch =
    contentNl.match(/^(?:Categoriegroep|Imbue Category Group|Category Group):\s*(.+)$/im) ??
    contentEn.match(/^(?:Imbue Category Group|Category Group|Categoriegroep):\s*(.+)$/im);

  const effectNlMatch = contentNl.match(/(?:^|\n)Effect:\s*\n?([\s\S]*?)(?:\n{1,2}(?:Vereisten|Requirements):|$)/i);
  const effectEnMatch = contentEn.match(/(?:^|\n)Effect:\s*\n?([\s\S]*?)(?:\n{1,2}(?:Requirements|Vereisten):|$)/i);
  const reqNlMatch = contentNl.match(/(?:^|\n)(?:Vereisten|Requirements):\s*\n?([\s\S]*)$/i);
  const reqEnMatch = contentEn.match(/(?:^|\n)(?:Requirements|Vereisten):\s*\n?([\s\S]*)$/i);

  const cleanTitleNl = titleNl.replace(/^(?:Nieuwe Imbue|Imbue|Custom Imbue):\s*/i, '').trim();
  const cleanTitleEn = (titleEn || cleanTitleNl).replace(/^(?:New Imbue|Imbue|Custom Imbue):\s*/i, '').trim();

  const effectNl = effectNlMatch?.[1]?.trim() || fallback?.effectNl || contentNl.trim();
  const effectEn = effectEnMatch?.[1]?.trim() || fallback?.effectEn || contentEn.trim() || effectNl;

  const rawCallRef = callMatch?.[1]?.trim() || null;
  const rawGroupRef = groupMatch?.[1]?.trim() || null;

  return {
    name: nameNlMatch?.[1]?.trim() || cleanTitleNl || 'Imbue',
    nameEn: nameEnMatch?.[1]?.trim() || cleanTitleEn || nameNlMatch?.[1]?.trim() || cleanTitleNl || 'Imbue',
    imbueType: (typeMatch?.[1] as ImbueInscription['type'] | undefined) ?? fallback?.imbueType ?? 'Both',
    costText: costMatch?.[1]?.trim() ?? fallback?.costText ?? '0',
    effectNl,
    effectEn,
    requirementsNl: reqNlMatch?.[1]?.trim() ?? fallback?.requirementsNl ?? '',
    requirementsEn: reqEnMatch?.[1]?.trim() ?? fallback?.requirementsEn ?? reqNlMatch?.[1]?.trim() ?? '',
    isCustom,
    callRef: rawCallRef === 'none' || rawCallRef === '-' ? null : rawCallRef,
    categoryGroupRef: rawGroupRef === 'none' || rawGroupRef === '-' ? null : rawGroupRef,
  };
}

export function parseLandMetaFromText(
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    realm: string;
    rulerTitle: string;
    ownerBenefit: string;
    repBenefit: string;
    produces: string[];
    armyStrength: string;
    specialNotes: string;
  }>
): {
  realm: string;
  rulerTitle: string;
  ownerBenefit: string;
  repBenefit: string;
  produces: string[];
  armyStrength: string;
  specialNotes: string;
} {
  const txt = `${contentNl}\n${contentEn}`;
  const realmMatch = txt.match(/^(?:Realm|Rijk):\s*(.+)$/im);
  const rulerMatch = txt.match(/^(?:Ruler|Heerser):\s*(.+)$/im);
  const ownerMatch = txt.match(/^(?:Owner benefit|Landbezitter):\s*(.+)$/im);
  const repMatch = txt.match(/^(?:Representative|Rep benefit|Vertegenwoordiger):\s*(.+)$/im);
  const armyMatch = txt.match(/^(?:Army strength|Leger|Legers):\s*(.+)$/im);
  const prodMatch = txt.match(/^(?:Produces|Productie|Grondstoffen):\s*(.+)$/im);
  const notesMatch = txt.match(/(?:^|\n)(?:Special notes|Notes|Opmerkingen):\s*([\s\S]*)$/i);

  const produces = prodMatch?.[1]
    ? prodMatch[1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : (fallback?.produces ?? []);

  return {
    realm: realmMatch?.[1]?.trim() ?? fallback?.realm ?? '',
    rulerTitle: rulerMatch?.[1]?.trim() ?? fallback?.rulerTitle ?? '',
    ownerBenefit: ownerMatch?.[1]?.trim() ?? fallback?.ownerBenefit ?? '',
    repBenefit: repMatch?.[1]?.trim() ?? fallback?.repBenefit ?? '',
    produces,
    armyStrength: armyMatch?.[1]?.trim() ?? fallback?.armyStrength ?? '',
    specialNotes: notesMatch?.[1]?.trim() ?? fallback?.specialNotes ?? (realmMatch || rulerMatch ? '' : contentNl.trim()),
  };
}

export async function syncLandProduces(
  db: DbExecutor,
  landId: string,
  produces: string[]
): Promise<void> {
  await db
    .delete(landProducesTable)
    .where(eq(landProducesTable.landId, landId));

  const cleaned = Array.from(
    new Map(
      produces
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => [p.toLowerCase(), p])
    ).values()
  );
  if (cleaned.length === 0) return;

  await db
    .insert(landProducesTable)
    .values(
      cleaned.map((resourceName, idx) => ({
        landId,
        resourceName,
        sortOrder: idx + 1,
      }))
    )
    .onConflictDoNothing();
}

export function parsePeopleMetaFromText(
  contentNl: string,
  contentEn: string,
  fallback?: Partial<{
    homeland: string;
    primaryProduce: string;
    traits: string;
  }>
): {
  homeland: string;
  primaryProduce: string;
  traits: string;
} {
  const txt = `${contentNl}\n${contentEn}`;
  const homeMatch = txt.match(/^(?:Homeland|Thuisland):\s*(.+)$/im);
  const prodMatch = txt.match(/^(?:Primary produce|Produce|Productie):\s*(.+)$/im);
  const traitsMatch = txt.match(/(?:^|\n)(?:Traits|Eigenschappen):\s*([\s\S]*)$/i);

  return {
    homeland: homeMatch?.[1]?.trim() ?? fallback?.homeland ?? '',
    primaryProduce: prodMatch?.[1]?.trim() ?? fallback?.primaryProduce ?? '',
    traits: traitsMatch?.[1]?.trim() ?? fallback?.traits ?? (homeMatch || prodMatch ? '' : contentNl.trim()),
  };
}

export async function syncEntityTags(
  db: DbExecutor,
  entityType: DomainEntityType,
  entityId: string,
  rawTags: string[]
): Promise<void> {
  const cleaned = Array.from(
    new Map(
      rawTags
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => [slugifyTagId(t), t])
    ).entries()
  );

  await db
    .delete(entityTagsTable)
    .where(
      and(
        eq(entityTagsTable.entityType, entityType),
        eq(entityTagsTable.entityId, entityId)
      )
    );

  if (cleaned.length === 0) return;

  await db
    .insert(tagsTable)
    .values(cleaned.map(([id, name]) => ({ id, name })))
    .onConflictDoNothing();

  await db
    .insert(entityTagsTable)
    .values(cleaned.map(([tagId]) => ({ entityType, entityId, tagId })))
    .onConflictDoNothing();
}

export async function resolveVersionId(
  db: DbExecutor,
  versionLabel: string
): Promise<string> {
  const trimmed = versionLabel.trim();
  const rows = await db.select().from(rulesetVersionsTable);
  const exact = rows.find(
    (v) => v.version.toLowerCase() === trimmed.toLowerCase() || v.id === trimmed
  );
  if (exact) return exact.id;

  const fallbackActive = rows.find((v) => v.status === 'Active') ?? rows[0];
  if (!trimmed) {
    if (!fallbackActive) {
      throw new Error('No ruleset_versions exist in database.');
    }
    return fallbackActive.id;
  }

  // Create a version entry if a brand-new edition label is imported or requested
  const id = `ver-${slugifyTagId(trimmed)}`;
  await db
    .insert(rulesetVersionsTable)
    .values({
      id,
      version: trimmed,
      title: `Edition ${trimmed}`,
      status: trimmed.toLowerCase().includes('draft') ? 'Draft' : 'Archived',
      releaseDate: new Date().toISOString().slice(0, 10),
      summary: 'Created automatically for referenced ruleset edition.',
      editorName: 'Codex System',
    })
    .onConflictDoNothing();

  const updatedRows = await db.select().from(rulesetVersionsTable);
  const created = updatedRows.find(
    (v) => v.version.toLowerCase() === trimmed.toLowerCase() || v.id === id
  );
  return created?.id ?? fallbackActive.id;
}

export async function loadUsersWithRoles(db: CodexDatabase): Promise<User[]> {
  const [userRows, roleRows] = await Promise.all([
    db.select().from(usersTable),
    db.select().from(userRolesTable),
  ]);

  const rolesByUser = new Map<string, string[]>();
  for (const r of roleRows) {
    const list = rolesByUser.get(r.userId) ?? [];
    list.push(r.roleName);
    rolesByUser.set(r.userId, list);
  }

  return userRows.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    plin: u.plin ?? undefined,
    roles: rolesByUser.get(u.id)?.length ? rolesByUser.get(u.id)! : ['Player'],
    status: u.status,
    createdAt: formatDateOnly(u.createdAt),
    lastActive: u.lastActive ? formatDateOnly(u.lastActive) : undefined,
  }));
}

export async function loadUserById(
  db: CodexDatabase,
  userId: string
): Promise<User | null> {
  const [userRow] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  if (!userRow) return null;
  const roles = await db
    .select({ roleName: userRolesTable.roleName })
    .from(userRolesTable)
    .where(eq(userRolesTable.userId, userId));
  return {
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    plin: userRow.plin ?? undefined,
    roles: roles.length > 0 ? roles.map((r) => r.roleName) : ['Player'],
    status: userRow.status,
    createdAt: formatDateOnly(userRow.createdAt),
    lastActive: userRow.lastActive ? formatDateOnly(userRow.lastActive) : undefined,
  };
}

export async function setUserRoles(
  db: DbExecutor,
  userId: string,
  roles: string[]
): Promise<string[]> {
  const validRoleRows = await db.select({ name: roleDefinitionsTable.name }).from(roleDefinitionsTable);
  const validSet = new Set(validRoleRows.map((r) => r.name));
  let filtered = Array.from(new Set(roles.filter((r) => validSet.has(r))));
  if (filtered.length === 0) {
    filtered = validSet.has('Player') ? ['Player'] : validRoleRows.slice(0, 1).map((r) => r.name);
  }

  await db.delete(userRolesTable).where(eq(userRolesTable.userId, userId));
  if (filtered.length > 0) {
    await db
      .insert(userRolesTable)
      .values(filtered.map((roleName) => ({ userId, roleName })))
      .onConflictDoNothing();
  }
  return filtered;
}

export interface LoadedDomainCatalog {
  items: RulesetItem[];
  skills: SkillEntry[];
  combatCalls: CombatCall[];
  gameSignals: GameSignal[];
  definitionPages: DefinitionPageEntry[];
  spellDefinitions: SpellTypeEntry[];
  spellTechniques: SpellTechniqueEntry[];
  contentPages: ContentPageEntry[];
  contentBlocks: ContentBlockEntry[];
  herbs: HerbInfo[];
  alchemyRecipes: AlchemyRecipe[];
  craftingMaterials: CraftingMaterial[];
  craftingRecipes: MundaneCraftRecipe[];
  imbues: ImbueInscription[];
  lands: LandInfo[];
  peoples: PeopleInfo[];
  entityTypeById: Map<string, DomainEntityType>;
  versionLabelById: Map<string, string>;
  rawRules: (typeof rulesTable.$inferSelect)[];
  rawSkills: (typeof skillsTable.$inferSelect)[];
  skillPrereqsById: Map<string, string[]>;
  rawCalls: (typeof combatCallsTable.$inferSelect)[];
  rawSignals: (typeof gameSignalsTable.$inferSelect)[];
  rawDefinitionPages: (typeof definitionPagesTable.$inferSelect)[];
  rawSpellDefinitions: (typeof spellDefinitionsTable.$inferSelect)[];
  rawSpellTechniques: (typeof spellTechniquesTable.$inferSelect)[];
  spellTechniqueTypesById: Map<string, string[]>;
  rawContentPages: (typeof contentPagesTable.$inferSelect)[];
  rawContentBlocks: (typeof contentBlocksTable.$inferSelect)[];
  rawHerbs: (typeof herbsTable.$inferSelect)[];
  rawRecipes: (typeof alchemyRecipesTable.$inferSelect)[];
  rawMaterials: (typeof craftingMaterialsTable.$inferSelect)[];
  rawCraftingRecipes: (typeof craftingRecipesTable.$inferSelect)[];
  rawImbues: (typeof imbuesTable.$inferSelect)[];
  rawLands: (typeof landsTable.$inferSelect)[];
  landProducesById: Map<string, string[]>;
  rawPeoples: (typeof peoplesTable.$inferSelect)[];
  recipeHerbsById: Map<string, RecipeHerbIngredient[]>;
  craftingRecipeMaterialsById: Map<string, RecipeMaterialRequirement[]>;
  tagsByEntity: Map<string, string[]>;
}

function normalizeRoleArray(raw: unknown): Role[] {
  const arr = Array.isArray(raw) ? raw : [];
  return normalizeAllowedRoles(arr.filter((v): v is string => typeof v === 'string'));
}

export async function loadSubcategoryAccessRules(
  db: CodexDatabase
): Promise<SubcategoryAccessRule[]> {
  const rows = await db.select().from(subcategoryAccessRulesTable);
  return rows
    .map((r) => ({
      subcategoryKey: r.subcategoryKey,
      allowedRoles: normalizeRoleArray(r.allowedRoles),
      updatedByName: r.updatedByName,
      updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt),
    }))
    .sort((a, b) => a.subcategoryKey.localeCompare(b.subcategoryKey));
}

export async function loadSubcategoryAccessRulesFromPool(pool: {
  query: (sql: string) => Promise<{ rows: Record<string, unknown>[] }>;
}): Promise<SubcategoryAccessRule[]> {
  const result = await pool.query(
    `SELECT subcategory_key, allowed_roles, updated_by_name, updated_at FROM subcategory_access_rules`
  );
  return result.rows.map((r) => ({
    subcategoryKey: String(r.subcategory_key),
    allowedRoles: normalizeRoleArray(r.allowed_roles),
    updatedByName: String(r.updated_by_name),
    updatedAt:
      r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at ?? ''),
  }));
}

export async function loadDomainCatalog(db: CodexDatabase): Promise<LoadedDomainCatalog> {
  const [
    versionRows,
    ruleRows,
    skillRows,
    skillPrereqRows,
    callRows,
    signalRows,
    definitionPageRows,
    spellDefRows,
    spellTechniqueRows,
    spellTechniqueTypeRows,
    contentPageRows,
    contentBlockRows,
    herbRows,
    recipeRows,
    recipeHerbRows,
    materialRows,
    craftingRecipeRows,
    craftingRecipeMaterialRows,
    imbueRows,
    landRows,
    landProduceRows,
    peopleRows,
    tagRows,
    entityTagRows,
    voteRows,
  ] = await Promise.all([
    db.select().from(rulesetVersionsTable),
    db.select().from(rulesTable),
    db.select().from(skillsTable),
    db.select().from(skillPrerequisitesTable),
    db.select().from(combatCallsTable),
    db.select().from(gameSignalsTable),
    db.select().from(definitionPagesTable),
    db.select().from(spellDefinitionsTable),
    db.select().from(spellTechniquesTable),
    db.select().from(spellTechniqueTypesTable),
    db.select().from(contentPagesTable),
    db.select().from(contentBlocksTable),
    db.select().from(herbsTable),
    db.select().from(alchemyRecipesTable),
    db.select().from(alchemyRecipeHerbsTable),
    db.select().from(craftingMaterialsTable),
    db.select().from(craftingRecipesTable),
    db.select().from(craftingRecipeMaterialsTable),
    db.select().from(imbuesTable),
    db.select().from(landsTable),
    db.select().from(landProducesTable),
    db.select().from(peoplesTable),
    db.select().from(tagsTable),
    db.select().from(entityTagsTable),
    db.select().from(reviewVotesTable),
  ]);

  const versionLabelById = new Map(versionRows.map((v) => [v.id, v.version]));
  const tagNameById = new Map(tagRows.map((t) => [t.id, t.name]));

  const tagsByEntity = new Map<string, string[]>();
  for (const et of entityTagRows) {
    const tagName = tagNameById.get(et.tagId);
    if (!tagName) continue;
    const k = entityKey(et.entityType, et.entityId);
    const list = tagsByEntity.get(k) ?? [];
    list.push(tagName);
    tagsByEntity.set(k, list);
  }

  const votesByEntity = new Map<
    string,
    {
      votesFor: number;
      votesAgainst: number;
      votesAbstain: number;
      votedBy: Record<string, 'for' | 'against' | 'abstain'>;
    }
  >();

  for (const v of voteRows) {
    const k = entityKey(v.entityType, v.entityId);
    const entry = votesByEntity.get(k) ?? {
      votesFor: 0,
      votesAgainst: 0,
      votesAbstain: 0,
      votedBy: {},
    };
    entry.votedBy[v.userId] = v.vote;
    if (v.vote === 'for') entry.votesFor += 1;
    if (v.vote === 'against') entry.votesAgainst += 1;
    if (v.vote === 'abstain') entry.votesAbstain += 1;
    votesByEntity.set(k, entry);
  }

  const entityTypeById = new Map<string, DomainEntityType>();

  const ruleItems: RulesetItem[] = ruleRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
    .map((row) => {
      entityTypeById.set(row.id, 'rule');
      const k = entityKey('rule', row.id);
      const votes = votesByEntity.get(k);
      return {
        id: row.id,
        code: row.code,
        titleNl: row.titleNl,
        titleEn: row.titleEn,
        category: row.categorySlug as RuleCategory,
        itemKind: 'rule',
        sourceBook: row.sectionRef || 'Core Rulebook',
        importBatchId: row.importBatchId ?? undefined,
        version: versionLabelById.get(row.versionId) ?? row.versionId,
        status: row.status,
        contentNl: row.bodyNl,
        contentEn: row.bodyEn,
        tags: tagsByEntity.get(k) ?? [],
        updatedAt: formatDateOnly(row.updatedAt),
        updatedBy: row.updatedByName,
        createdById: row.createdById ?? undefined,
        votesFor: votes?.votesFor ?? 0,
        votesAgainst: votes?.votesAgainst ?? 0,
        votesAbstain: votes?.votesAbstain ?? 0,
        votedBy: votes?.votedBy ?? {},
      };
    });

  const sortedCalls = callRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const callItems: RulesetItem[] = sortedCalls.map((row) => {
    entityTypeById.set(row.id, 'combat_call');
    const k = entityKey('combat_call', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'combat_call',
      sourceBook: row.sectionRef || 'Calls & Signals Reference V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.descriptionNl,
      contentEn: row.descriptionEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const sortedSignals = signalRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const signalItems: RulesetItem[] = sortedSignals.map((row) => {
    entityTypeById.set(row.id, 'game_signal');
    const k = entityKey('game_signal', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'game_signal',
      sourceBook: row.sectionRef || 'Calls & Signals Reference V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.descriptionNl,
      contentEn: row.descriptionEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const sortedHerbs = herbRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const herbItems: RulesetItem[] = sortedHerbs.map((row) => {
    entityTypeById.set(row.id, 'herb');
    const k = entityKey('herb', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'herb',
      sourceBook: row.sectionRef || 'Alchemy Herbs Reference V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.loreNl,
      contentEn: row.loreEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const recipeHerbsById = new Map<string, RecipeHerbIngredient[]>();
  for (const rh of recipeHerbRows) {
    const list = recipeHerbsById.get(rh.recipeId) ?? [];
    list.push({ herbName: rh.herbName, quantity: rh.quantity, herbId: rh.herbId ?? null });
    recipeHerbsById.set(rh.recipeId, list);
  }
  for (const list of recipeHerbsById.values()) {
    list.sort((a, b) => a.herbName.localeCompare(b.herbName));
  }

  const sortedRecipes = recipeRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const recipeItems: RulesetItem[] = sortedRecipes.map((row) => {
    entityTypeById.set(row.id, 'alchemy_recipe');
    const k = entityKey('alchemy_recipe', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'alchemy_recipe',
      sourceBook: row.sectionRef || 'Alchemy Recipes Reference V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.effectNl,
      contentEn: row.effectEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const sortedMaterials = materialRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const materialItems: RulesetItem[] = sortedMaterials.map((row) => {
    entityTypeById.set(row.id, 'crafting_material');
    const k = entityKey('crafting_material', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'crafting_material',
      sourceBook: row.sectionRef || 'Crafting Materials Reference V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.notesNl,
      contentEn: row.notesEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const craftingRecipeMaterialsById = new Map<string, RecipeMaterialRequirement[]>();
  for (const rm of craftingRecipeMaterialRows) {
    const list = craftingRecipeMaterialsById.get(rm.recipeId) ?? [];
    list.push({
      materialName: rm.materialName,
      quantity: rm.quantity,
      quantityExpr: rm.quantityExpr ?? null,
      materialId: rm.materialId ?? null,
    });
    craftingRecipeMaterialsById.set(rm.recipeId, list);
  }
  for (const list of craftingRecipeMaterialsById.values()) {
    list.sort((a, b) => a.materialName.localeCompare(b.materialName));
  }

  const sortedCraftingRecipes = craftingRecipeRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const craftingRecipeItems: RulesetItem[] = sortedCraftingRecipes.map((row) => {
    entityTypeById.set(row.id, 'crafting_recipe');
    const k = entityKey('crafting_recipe', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'crafting_recipe',
      sourceBook: row.sectionRef || 'Crafting Recipes Reference V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.effectNl,
      contentEn: row.effectEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  // Only show the canonical published baseline (or latest non-draft) in the reference tables;
  // Draft / Under Review proposals are attached via inspectableItems in the UI.
  const combatCalls: CombatCall[] = sortedCalls
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      name: row.name,
      damageOrDuration: row.damageOrDurationNl,
      damageOrDurationEn: row.damageOrDurationEn,
      type: row.callType,
      mindAffecting: row.mindAffecting,
      descriptionNl: row.descriptionNl,
      descriptionEn: row.descriptionEn,
    }));

  const gameSignals: GameSignal[] = sortedSignals
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      name: row.name,
      whoCanCall: row.whoCanCall,
      descriptionNl: row.descriptionNl,
      descriptionEn: row.descriptionEn,
    }));

  const herbs: HerbInfo[] = sortedHerbs
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      name: row.name,
      rarity: row.rarity,
      primarySkill: row.primarySkill,
      replacesInspirationAt: row.replacesInspirationAt ?? null,
      loreNl: row.loreNl,
      loreEn: row.loreEn,
    }));

  const alchemyRecipes: AlchemyRecipe[] = sortedRecipes
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      id: row.id,
      skillId: row.skillId,
      skill: row.skillName,
      tier: row.tier,
      name: row.name,
      inspiration: row.inspiration,
      herbs: formatHerbRequirementList(recipeHerbsById.get(row.id) ?? []),
      effectNl: row.effectNl,
      effectEn: row.effectEn,
    }));

  const craftingMaterials: CraftingMaterial[] = sortedMaterials
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      name: row.name,
      rarity: row.rarity ?? null,
      inspirationCost: Number(row.inspirationCost),
      imbueCap: row.imbueCap,
      requiredSkill: row.requiredSkill,
      skillId: row.skillId ?? undefined,
      notesNl: row.notesNl,
      notesEn: row.notesEn,
    }));

  const craftingRecipes: MundaneCraftRecipe[] = sortedCraftingRecipes
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      id: row.id,
      name: row.name,
      requiredSkill: row.requiredSkill,
      skillId: row.skillId,
      cost: row.cost,
      effectNl: row.effectNl,
      effectEn: row.effectEn,
    }));

  const skillPrereqsById = new Map<string, string[]>();
  for (const sp of skillPrereqRows) {
    const list = skillPrereqsById.get(sp.skillId) ?? [];
    list.push(sp.prerequisiteSkillId);
    skillPrereqsById.set(sp.skillId, list);
  }

  const sortedSkills = skillRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.nameNl.localeCompare(b.nameNl));

  const skillItems: RulesetItem[] = sortedSkills.map((row) => {
    entityTypeById.set(row.id, 'skill');
    const k = entityKey('skill', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.nameNl,
      titleEn: row.nameEn,
      category: row.categorySlug as RuleCategory,
      itemKind: 'skill',
      sourceBook: row.sectionRef || 'Vaardigheden Referentie V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.descriptionNl,
      contentEn: row.descriptionEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const sortedSpellDefs = spellDefRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const spellDefinitionItems: RulesetItem[] = sortedSpellDefs.map((row) => {
    entityTypeById.set(row.id, 'spell_definition');
    const k = entityKey('spell_definition', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.nameEn || row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'spell_definition',
      sourceBook: row.sectionRef || 'Spreuken & Definities Referentie V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.descriptionNl,
      contentEn: row.descriptionEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const spellTechniqueTypesById = new Map<string, string[]>();
  for (const row of spellTechniqueTypeRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.typeName.localeCompare(b.typeName))) {
    const list = spellTechniqueTypesById.get(row.spellTechniqueId) ?? [];
    list.push(row.typeName);
    spellTechniqueTypesById.set(row.spellTechniqueId, list);
  }

  const sortedSpellTechniques = spellTechniqueRows
    .slice()
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        a.level - b.level ||
        a.nameNl.localeCompare(b.nameNl)
    );

  const spellTechniqueItems: RulesetItem[] = sortedSpellTechniques.map((row) => {
    entityTypeById.set(row.id, 'spell_technique');
    const k = entityKey('spell_technique', row.id);
    const votes = votesByEntity.get(k);
    const labelGroup =
      row.kind === 'spells'
        ? row.tier === 'basic'
          ? 'Basic Spells'
          : 'Extra Spells'
        : row.tier === 'basic'
        ? 'Basic Techniques'
        : 'Extra Techniques';
    return {
      id: row.id,
      code: row.code,
      titleNl: row.nameNl,
      titleEn: row.nameEn || row.nameNl,
      category: row.categorySlug as RuleCategory,
      itemKind: 'spell_technique',
      sourceBook: row.sectionRef || `${labelGroup} Referentie V06`,
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.descriptionNl,
      contentEn: row.descriptionEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const sortedImbues = imbueRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const imbueItems: RulesetItem[] = sortedImbues.map((row) => {
    entityTypeById.set(row.id, 'imbue');
    const k = entityKey('imbue', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.nameEn || row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'imbue',
      sourceBook: row.sectionRef || (row.isCustom ? 'Custom Imbue Inscriptions' : 'Imbues & Inscripties V06'),
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.effectNl,
      contentEn: row.effectEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const landProducesById = new Map<string, string[]>();
  const sortedProduces = landProduceRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.resourceName.localeCompare(b.resourceName));
  for (const lp of sortedProduces) {
    const list = landProducesById.get(lp.landId) ?? [];
    list.push(lp.resourceName);
    landProducesById.set(lp.landId, list);
  }

  const sortedLands = landRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const landItems: RulesetItem[] = sortedLands.map((row) => {
    entityTypeById.set(row.id, 'land');
    const k = entityKey('land', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'land',
      sourceBook: row.sectionRef || 'Landerijen Referentie V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.specialNotes,
      contentEn: row.specialNotes,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const sortedPeoples = peopleRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  const peopleItems: RulesetItem[] = sortedPeoples.map((row) => {
    entityTypeById.set(row.id, 'people');
    const k = entityKey('people', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.name,
      titleEn: row.name,
      category: row.categorySlug as RuleCategory,
      itemKind: 'people',
      sourceBook: row.sectionRef || 'Volkeren Referentie V06',
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.traits,
      contentEn: row.traits,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const skills: SkillEntry[] = sortedSkills
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      id: row.id,
      category: row.skillType,
      skillCategoryNl: row.skillCategoryNl,
      skillCategoryEn: row.skillCategoryEn,
      baseNameNl: row.baseNameNl || undefined,
      baseNameEn: row.baseNameEn || undefined,
      skillLevel: row.skillLevel ?? undefined,
      nameSuffixNl: row.nameSuffixNl || undefined,
      nameSuffixEn: row.nameSuffixEn || undefined,
      nameNl: row.nameNl,
      nameEn: row.nameEn,
      costPoints: row.costPoints,
      prerequisiteSkillIds: skillPrereqsById.get(row.id) ?? [],
      requirementsNl: row.requirementsNl,
      requirementsEn: row.requirementsEn,
      descriptionNl: row.descriptionNl,
      descriptionEn: row.descriptionEn,
    }));

  const sortedDefinitionPages = definitionPageRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));

  const definitionPages: DefinitionPageEntry[] = sortedDefinitionPages.map((row) => ({
    slug: row.slug,
    definitionGroup: row.definitionGroup,
    categorySlug: row.categorySlug as RuleCategory,
    titleNl: row.titleNl,
    titleEn: row.titleEn || row.titleNl,
    subtitleNl: row.subtitleNl,
    subtitleEn: row.subtitleEn,
    codePrefix: row.codePrefix,
    sortOrder: row.sortOrder,
  }));

  const spellDefinitions: SpellTypeEntry[] = sortedSpellDefs
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      definitionGroup: row.definitionGroup,
      pageSlug:
        row.pageSlug ||
        inferDefinitionPageSlug(row.code, row.sectionRef ?? undefined, row.definitionGroup),
      id: row.id,
      name: row.name,
      nameEn: row.nameEn || undefined,
      ruleCategory: row.ruleCategory,
      summaryNl: row.summaryNl,
      summaryEn: row.summaryEn,
      descriptionNl: row.descriptionNl,
      descriptionEn: row.descriptionEn,
    }));

  const spellTechniques: SpellTechniqueEntry[] = sortedSpellTechniques
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      id: row.id,
      code: row.code,
      kind: row.kind,
      tier: row.tier,
      skillId: row.skillId ?? '',
      nameNl: row.nameNl,
      nameEn: row.nameEn || row.nameNl,
      level: row.level,
      manaCost: row.manaCost,
      incantationPart1: row.incantationPart1,
      incantationPart2: row.incantationPart2,
      descriptionNl: row.descriptionNl,
      descriptionEn: row.descriptionEn,
      spellTypes: spellTechniqueTypesById.get(row.id) ?? [],
      rangeDefId: row.rangeDefId ?? undefined,
      rangeNl: row.rangeNl,
      rangeEn: row.rangeEn,
      durationDefId: row.durationDefId ?? undefined,
      durationNl: row.durationNl,
      durationEn: row.durationEn,
    }));

  const sortedContentPages = contentPageRows
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));

  const contentPages: ContentPageEntry[] = sortedContentPages.map((row) => ({
    slug: row.slug,
    categorySlug: row.categorySlug as RuleCategory,
    titleNl: row.titleNl,
    titleEn: row.titleEn || row.titleNl,
    subtitleNl: row.subtitleNl,
    subtitleEn: row.subtitleEn,
    codePrefix: row.codePrefix,
    sortOrder: row.sortOrder,
  }));

  const sortedContentBlocks = contentBlockRows
    .slice()
    .sort(
      (a, b) =>
        a.pageSlug.localeCompare(b.pageSlug) ||
        a.sortOrder - b.sortOrder ||
        a.code.localeCompare(b.code)
    );

  const contentBlockItems: RulesetItem[] = sortedContentBlocks.map((row) => {
    entityTypeById.set(row.id, 'content_block');
    const k = entityKey('content_block', row.id);
    const votes = votesByEntity.get(k);
    return {
      id: row.id,
      code: row.code,
      titleNl: row.titleNl,
      titleEn: row.titleEn || row.titleNl,
      category: row.categorySlug as RuleCategory,
      itemKind: 'content_block',
      sourceBook: row.sectionRef || row.pageSlug,
      importBatchId: row.importBatchId ?? undefined,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      status: row.status,
      contentNl: row.contentNl,
      contentEn: row.contentEn,
      tags: tagsByEntity.get(k) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
      createdById: row.createdById ?? undefined,
      votesFor: votes?.votesFor ?? 0,
      votesAgainst: votes?.votesAgainst ?? 0,
      votesAbstain: votes?.votesAbstain ?? 0,
      votedBy: votes?.votedBy ?? {},
    };
  });

  const contentBlocks: ContentBlockEntry[] = sortedContentBlocks
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      id: row.id,
      pageSlug: row.pageSlug,
      code: row.code,
      blockType: row.blockType,
      titleNl: row.titleNl,
      titleEn: row.titleEn || row.titleNl,
      contentNl: row.contentNl,
      contentEn: row.contentEn,
      categorySlug: row.categorySlug as RuleCategory,
      version: versionLabelById.get(row.versionId) ?? row.versionId,
      sectionRef: row.sectionRef ?? undefined,
      status: row.status,
      sortOrder: row.sortOrder,
      insertAfterCode: row.insertAfterCode,
      tags: tagsByEntity.get(entityKey('content_block', row.id)) ?? [],
      updatedAt: formatDateOnly(row.updatedAt),
      updatedBy: row.updatedByName,
    }));

  const imbues: ImbueInscription[] = sortedImbues
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      isCustom: row.isCustom,
      name: row.name,
      nameEn: row.nameEn || '',
      type: row.imbueType,
      costText: row.costText,
      effectNl: row.effectNl,
      effectEn: row.effectEn,
      requirementsNl: row.requirementsNl,
      requirementsEn: row.requirementsEn,
      callId: row.callId ?? null,
      categoryGroupDefId: row.categoryGroupDefId ?? null,
    }));

  const lands: LandInfo[] = sortedLands
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      id: row.id,
      name: row.name,
      realm: row.realm,
      rulerTitle: row.rulerTitle,
      ownerBenefit: row.ownerBenefit,
      repBenefit: row.repBenefit,
      produces: landProducesById.get(row.id) ?? [],
      armyStrength: row.armyStrength,
      specialNotes: row.specialNotes,
    }));

  const peoples: PeopleInfo[] = sortedPeoples
    .filter((row) => row.status === 'Published')
    .map((row) => ({
      itemId: row.id,
      code: row.code,
      status: row.status,
      id: row.id,
      name: row.name,
      homeland: row.homeland,
      primaryProduce: row.primaryProduce,
      traits: row.traits,
    }));

  return {
    items: [
      ...ruleItems,
      ...skillItems,
      ...callItems,
      ...signalItems,
      ...spellDefinitionItems,
      ...spellTechniqueItems,
      ...contentBlockItems,
      ...herbItems,
      ...recipeItems,
      ...materialItems,
      ...craftingRecipeItems,
      ...imbueItems,
      ...landItems,
      ...peopleItems,
    ],
    skills,
    combatCalls,
    gameSignals,
    definitionPages,
    spellDefinitions,
    spellTechniques,
    contentPages,
    contentBlocks,
    herbs,
    alchemyRecipes,
    craftingMaterials,
    craftingRecipes,
    imbues,
    lands,
    peoples,
    entityTypeById,
    versionLabelById,
    rawRules: ruleRows,
    rawSkills: sortedSkills,
    skillPrereqsById,
    rawCalls: sortedCalls,
    rawSignals: sortedSignals,
    rawDefinitionPages: sortedDefinitionPages,
    rawSpellDefinitions: sortedSpellDefs,
    rawSpellTechniques: sortedSpellTechniques,
    spellTechniqueTypesById,
    rawContentPages: sortedContentPages,
    rawContentBlocks: sortedContentBlocks,
    rawHerbs: sortedHerbs,
    rawRecipes: sortedRecipes,
    rawMaterials: sortedMaterials,
    rawCraftingRecipes: sortedCraftingRecipes,
    rawImbues: sortedImbues,
    rawLands: sortedLands,
    landProducesById,
    rawPeoples: sortedPeoples,
    recipeHerbsById,
    craftingRecipeMaterialsById,
    tagsByEntity,
  };
}

export interface LocatedDomainEntity {
  entityType: DomainEntityType;
  id: string;
  item: RulesetItem;
  versionId: string;
  skillRow?: typeof skillsTable.$inferSelect;
  prerequisiteSkillIds?: string[];
  callRow?: typeof combatCallsTable.$inferSelect;
  signalRow?: typeof gameSignalsTable.$inferSelect;
  spellDefinitionRow?: typeof spellDefinitionsTable.$inferSelect;
  spellTechniqueRow?: typeof spellTechniquesTable.$inferSelect;
  spellTypes?: string[];
  contentBlockRow?: typeof contentBlocksTable.$inferSelect;
  herbRow?: typeof herbsTable.$inferSelect;
  recipeRow?: typeof alchemyRecipesTable.$inferSelect;
  materialRow?: typeof craftingMaterialsTable.$inferSelect;
  craftingRecipeRow?: typeof craftingRecipesTable.$inferSelect;
  imbueRow?: typeof imbuesTable.$inferSelect;
  landRow?: typeof landsTable.$inferSelect;
  landProduces?: string[];
  peopleRow?: typeof peoplesTable.$inferSelect;
  recipeIngredients?: RecipeHerbIngredient[];
  craftingRecipeMaterials?: RecipeMaterialRequirement[];
}

async function loadSingleEntityMeta(
  db: CodexDatabase,
  entityType: DomainEntityType,
  id: string,
  versionId: string
): Promise<{
  versionLabel: string;
  tags: string[];
  votesFor: number;
  votesAgainst: number;
  votesAbstain: number;
  votedBy: Record<string, 'for' | 'against' | 'abstain'>;
}> {
  const [versionRows, tagRows, voteRows] = await Promise.all([
    db
      .select({ version: rulesetVersionsTable.version })
      .from(rulesetVersionsTable)
      .where(eq(rulesetVersionsTable.id, versionId)),
    db
      .select({ name: tagsTable.name })
      .from(entityTagsTable)
      .innerJoin(tagsTable, eq(entityTagsTable.tagId, tagsTable.id))
      .where(
        and(
          eq(entityTagsTable.entityType, entityType),
          eq(entityTagsTable.entityId, id)
        )
      ),
    db
      .select({
        userId: reviewVotesTable.userId,
        vote: reviewVotesTable.vote,
      })
      .from(reviewVotesTable)
      .where(
        and(
          eq(reviewVotesTable.entityType, entityType),
          eq(reviewVotesTable.entityId, id)
        )
      ),
  ]);

  let votesFor = 0;
  let votesAgainst = 0;
  let votesAbstain = 0;
  const votedBy: Record<string, 'for' | 'against' | 'abstain'> = {};
  for (const v of voteRows) {
    votedBy[v.userId] = v.vote;
    if (v.vote === 'for') votesFor += 1;
    else if (v.vote === 'against') votesAgainst += 1;
    else if (v.vote === 'abstain') votesAbstain += 1;
  }

  return {
    versionLabel: versionRows[0]?.version ?? versionId,
    tags: tagRows.map((t) => t.name),
    votesFor,
    votesAgainst,
    votesAbstain,
    votedBy,
  };
}

export async function findDomainEntityById(
  db: CodexDatabase,
  id: string
): Promise<LocatedDomainEntity | null> {
  const trimmedId = id.trim();
  if (!trimmedId) return null;

  // Fast-path by common ID prefix first, then fallback to parallel PK lookup
  const tryRule = async () =>
    (await db.select().from(rulesTable).where(eq(rulesTable.id, trimmedId)))[0] ?? null;
  const trySkill = async () =>
    (await db.select().from(skillsTable).where(eq(skillsTable.id, trimmedId)))[0] ?? null;
  const tryCall = async () =>
    (await db.select().from(combatCallsTable).where(eq(combatCallsTable.id, trimmedId)))[0] ?? null;
  const trySignal = async () =>
    (await db.select().from(gameSignalsTable).where(eq(gameSignalsTable.id, trimmedId)))[0] ?? null;
  const trySpellDef = async () =>
    (await db.select().from(spellDefinitionsTable).where(eq(spellDefinitionsTable.id, trimmedId)))[0] ?? null;
  const trySpellTechnique = async () =>
    (await db.select().from(spellTechniquesTable).where(eq(spellTechniquesTable.id, trimmedId)))[0] ?? null;
  const tryContentBlock = async () =>
    (await db.select().from(contentBlocksTable).where(eq(contentBlocksTable.id, trimmedId)))[0] ?? null;
  const tryHerb = async () =>
    (await db.select().from(herbsTable).where(eq(herbsTable.id, trimmedId)))[0] ?? null;
  const tryRecipe = async () =>
    (await db.select().from(alchemyRecipesTable).where(eq(alchemyRecipesTable.id, trimmedId)))[0] ?? null;
  const tryMaterial = async () =>
    (await db.select().from(craftingMaterialsTable).where(eq(craftingMaterialsTable.id, trimmedId)))[0] ?? null;
  const tryCraftingRecipe = async () =>
    (await db.select().from(craftingRecipesTable).where(eq(craftingRecipesTable.id, trimmedId)))[0] ?? null;
  const tryImbue = async () =>
    (await db.select().from(imbuesTable).where(eq(imbuesTable.id, trimmedId)))[0] ?? null;
  const tryLand = async () =>
    (await db.select().from(landsTable).where(eq(landsTable.id, trimmedId)))[0] ?? null;
  const tryPeople = async () =>
    (await db.select().from(peoplesTable).where(eq(peoplesTable.id, trimmedId)))[0] ?? null;

  let ruleRow: typeof rulesTable.$inferSelect | null = null;
  let skillRow: typeof skillsTable.$inferSelect | null = null;
  let callRow: typeof combatCallsTable.$inferSelect | null = null;
  let signalRow: typeof gameSignalsTable.$inferSelect | null = null;
  let spellDefinitionRow: typeof spellDefinitionsTable.$inferSelect | null = null;
  let spellTechniqueRow: typeof spellTechniquesTable.$inferSelect | null = null;
  let contentBlockRow: typeof contentBlocksTable.$inferSelect | null = null;
  let herbRow: typeof herbsTable.$inferSelect | null = null;
  let recipeRow: typeof alchemyRecipesTable.$inferSelect | null = null;
  let materialRow: typeof craftingMaterialsTable.$inferSelect | null = null;
  let craftingRecipeRow: typeof craftingRecipesTable.$inferSelect | null = null;
  let imbueRow: typeof imbuesTable.$inferSelect | null = null;
  let landRow: typeof landsTable.$inferSelect | null = null;
  let peopleRow: typeof peoplesTable.$inferSelect | null = null;

  if (trimmedId.startsWith('rule-')) ruleRow = await tryRule();
  else if (
    trimmedId.startsWith('skill-') ||
    trimmedId.startsWith('mock-basic-') ||
    trimmedId.startsWith('mock-extra-')
  )
    skillRow = await trySkill();
  else if (trimmedId.startsWith('call-')) callRow = await tryCall();
  else if (trimmedId.startsWith('sig-')) signalRow = await trySignal();
  else if (
    trimmedId.startsWith('spell-casting-') ||
    trimmedId.startsWith('def-spell-') ||
    trimmedId.startsWith('spdef-')
  )
    spellDefinitionRow = await trySpellDef();
  else if (
    trimmedId.startsWith('mock-spell-') ||
    trimmedId.startsWith('mock-tech-') ||
    trimmedId.startsWith('st-')
  )
    spellTechniqueRow = await trySpellTechnique();
  else if (
    trimmedId.startsWith('skpt-seed-') ||
    trimmedId.startsWith('cblk-')
  )
    contentBlockRow = await tryContentBlock();
  else if (trimmedId.startsWith('herb-')) herbRow = await tryHerb();
  else if (trimmedId.startsWith('alc-')) recipeRow = await tryRecipe();
  else if (trimmedId.startsWith('mat-')) materialRow = await tryMaterial();
  else if (trimmedId.startsWith('mcr-')) craftingRecipeRow = await tryCraftingRecipe();
  else if (trimmedId.startsWith('imb-')) imbueRow = await tryImbue();
  else if (trimmedId.startsWith('land-')) landRow = await tryLand();
  else if (trimmedId.startsWith('ppl-')) peopleRow = await tryPeople();

  if (
    !ruleRow &&
    !skillRow &&
    !callRow &&
    !signalRow &&
    !spellDefinitionRow &&
    !spellTechniqueRow &&
    !contentBlockRow &&
    !herbRow &&
    !recipeRow &&
    !materialRow &&
    !craftingRecipeRow &&
    !imbueRow &&
    !landRow &&
    !peopleRow
  ) {
    [
      ruleRow,
      skillRow,
      callRow,
      signalRow,
      spellDefinitionRow,
      spellTechniqueRow,
      contentBlockRow,
      herbRow,
      recipeRow,
      materialRow,
      craftingRecipeRow,
      imbueRow,
      landRow,
      peopleRow,
    ] = await Promise.all([
      tryRule(),
      trySkill(),
      tryCall(),
      trySignal(),
      trySpellDef(),
      trySpellTechnique(),
      tryContentBlock(),
      tryHerb(),
      tryRecipe(),
      tryMaterial(),
      tryCraftingRecipe(),
      tryImbue(),
      tryLand(),
      tryPeople(),
    ]);
  }

  if (callRow) {
    const meta = await loadSingleEntityMeta(db, 'combat_call', callRow.id, callRow.versionId);
    return {
      entityType: 'combat_call',
      id: callRow.id,
      versionId: callRow.versionId,
      callRow,
      item: {
        id: callRow.id,
        code: callRow.code,
        titleNl: callRow.name,
        titleEn: callRow.name,
        category: callRow.categorySlug as RuleCategory,
        itemKind: 'combat_call',
        sourceBook: callRow.sectionRef || 'Calls & Signals Reference V06',
        importBatchId: callRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: callRow.status,
        contentNl: callRow.descriptionNl,
        contentEn: callRow.descriptionEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(callRow.updatedAt),
        updatedBy: callRow.updatedByName,
        createdById: callRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (signalRow) {
    const meta = await loadSingleEntityMeta(db, 'game_signal', signalRow.id, signalRow.versionId);
    return {
      entityType: 'game_signal',
      id: signalRow.id,
      versionId: signalRow.versionId,
      signalRow,
      item: {
        id: signalRow.id,
        code: signalRow.code,
        titleNl: signalRow.name,
        titleEn: signalRow.name,
        category: signalRow.categorySlug as RuleCategory,
        itemKind: 'game_signal',
        sourceBook: signalRow.sectionRef || 'Calls & Signals Reference V06',
        importBatchId: signalRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: signalRow.status,
        contentNl: signalRow.descriptionNl,
        contentEn: signalRow.descriptionEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(signalRow.updatedAt),
        updatedBy: signalRow.updatedByName,
        createdById: signalRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (herbRow) {
    const meta = await loadSingleEntityMeta(db, 'herb', herbRow.id, herbRow.versionId);
    return {
      entityType: 'herb',
      id: herbRow.id,
      versionId: herbRow.versionId,
      herbRow,
      item: {
        id: herbRow.id,
        code: herbRow.code,
        titleNl: herbRow.name,
        titleEn: herbRow.name,
        category: herbRow.categorySlug as RuleCategory,
        itemKind: 'herb',
        sourceBook: herbRow.sectionRef || 'Alchemy Herbs Reference V06',
        importBatchId: herbRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: herbRow.status,
        contentNl: herbRow.loreNl,
        contentEn: herbRow.loreEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(herbRow.updatedAt),
        updatedBy: herbRow.updatedByName,
        createdById: herbRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (recipeRow) {
    const [meta, herbRows] = await Promise.all([
      loadSingleEntityMeta(db, 'alchemy_recipe', recipeRow.id, recipeRow.versionId),
      db
        .select()
        .from(alchemyRecipeHerbsTable)
        .where(eq(alchemyRecipeHerbsTable.recipeId, recipeRow.id)),
    ]);
    const recipeIngredients: RecipeHerbIngredient[] = herbRows
      .map((rh) => ({
        herbName: rh.herbName,
        quantity: rh.quantity,
        herbId: rh.herbId ?? null,
      }))
      .sort((a, b) => a.herbName.localeCompare(b.herbName));
    return {
      entityType: 'alchemy_recipe',
      id: recipeRow.id,
      versionId: recipeRow.versionId,
      recipeRow,
      recipeIngredients,
      item: {
        id: recipeRow.id,
        code: recipeRow.code,
        titleNl: recipeRow.name,
        titleEn: recipeRow.name,
        category: recipeRow.categorySlug as RuleCategory,
        itemKind: 'alchemy_recipe',
        sourceBook: recipeRow.sectionRef || 'Alchemy Recipes Reference V06',
        importBatchId: recipeRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: recipeRow.status,
        contentNl: recipeRow.effectNl,
        contentEn: recipeRow.effectEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(recipeRow.updatedAt),
        updatedBy: recipeRow.updatedByName,
        createdById: recipeRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (materialRow) {
    const meta = await loadSingleEntityMeta(
      db,
      'crafting_material',
      materialRow.id,
      materialRow.versionId
    );
    return {
      entityType: 'crafting_material',
      id: materialRow.id,
      versionId: materialRow.versionId,
      materialRow,
      item: {
        id: materialRow.id,
        code: materialRow.code,
        titleNl: materialRow.name,
        titleEn: materialRow.name,
        category: materialRow.categorySlug as RuleCategory,
        itemKind: 'crafting_material',
        sourceBook: materialRow.sectionRef || 'Crafting Materials Reference V06',
        importBatchId: materialRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: materialRow.status,
        contentNl: materialRow.notesNl,
        contentEn: materialRow.notesEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(materialRow.updatedAt),
        updatedBy: materialRow.updatedByName,
        createdById: materialRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (craftingRecipeRow) {
    const [meta, matRows] = await Promise.all([
      loadSingleEntityMeta(
        db,
        'crafting_recipe',
        craftingRecipeRow.id,
        craftingRecipeRow.versionId
      ),
      db
        .select()
        .from(craftingRecipeMaterialsTable)
        .where(eq(craftingRecipeMaterialsTable.recipeId, craftingRecipeRow.id)),
    ]);
    const craftingRecipeMaterials: RecipeMaterialRequirement[] = matRows
      .map((rm) => ({
        materialName: rm.materialName,
        quantity: rm.quantity,
        quantityExpr: rm.quantityExpr ?? null,
        materialId: rm.materialId ?? null,
      }))
      .sort((a, b) => a.materialName.localeCompare(b.materialName));
    return {
      entityType: 'crafting_recipe',
      id: craftingRecipeRow.id,
      versionId: craftingRecipeRow.versionId,
      craftingRecipeRow,
      craftingRecipeMaterials,
      item: {
        id: craftingRecipeRow.id,
        code: craftingRecipeRow.code,
        titleNl: craftingRecipeRow.name,
        titleEn: craftingRecipeRow.name,
        category: craftingRecipeRow.categorySlug as RuleCategory,
        itemKind: 'crafting_recipe',
        sourceBook: craftingRecipeRow.sectionRef || 'Crafting Recipes Reference V06',
        importBatchId: craftingRecipeRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: craftingRecipeRow.status,
        contentNl: craftingRecipeRow.effectNl,
        contentEn: craftingRecipeRow.effectEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(craftingRecipeRow.updatedAt),
        updatedBy: craftingRecipeRow.updatedByName,
        createdById: craftingRecipeRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (skillRow) {
    const [meta, prereqRows] = await Promise.all([
      loadSingleEntityMeta(db, 'skill', skillRow.id, skillRow.versionId),
      db
        .select({ prerequisiteSkillId: skillPrerequisitesTable.prerequisiteSkillId })
        .from(skillPrerequisitesTable)
        .where(eq(skillPrerequisitesTable.skillId, skillRow.id)),
    ]);
    return {
      entityType: 'skill',
      id: skillRow.id,
      versionId: skillRow.versionId,
      skillRow,
      prerequisiteSkillIds: prereqRows.map((p) => p.prerequisiteSkillId),
      item: {
        id: skillRow.id,
        code: skillRow.code,
        titleNl: skillRow.nameNl,
        titleEn: skillRow.nameEn,
        category: skillRow.categorySlug as RuleCategory,
        itemKind: 'skill',
        sourceBook: skillRow.sectionRef || 'Vaardigheden Referentie V06',
        importBatchId: skillRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: skillRow.status,
        contentNl: skillRow.descriptionNl,
        contentEn: skillRow.descriptionEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(skillRow.updatedAt),
        updatedBy: skillRow.updatedByName,
        createdById: skillRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (spellDefinitionRow) {
    const meta = await loadSingleEntityMeta(
      db,
      'spell_definition',
      spellDefinitionRow.id,
      spellDefinitionRow.versionId
    );
    return {
      entityType: 'spell_definition',
      id: spellDefinitionRow.id,
      versionId: spellDefinitionRow.versionId,
      spellDefinitionRow,
      item: {
        id: spellDefinitionRow.id,
        code: spellDefinitionRow.code,
        titleNl: spellDefinitionRow.name,
        titleEn: spellDefinitionRow.nameEn || spellDefinitionRow.name,
        category: spellDefinitionRow.categorySlug as RuleCategory,
        itemKind: 'spell_definition',
        sourceBook: spellDefinitionRow.sectionRef || 'Spreuken & Definities Referentie V06',
        importBatchId: spellDefinitionRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: spellDefinitionRow.status,
        contentNl: spellDefinitionRow.descriptionNl,
        contentEn: spellDefinitionRow.descriptionEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(spellDefinitionRow.updatedAt),
        updatedBy: spellDefinitionRow.updatedByName,
        createdById: spellDefinitionRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (spellTechniqueRow) {
    const [meta, typeRows] = await Promise.all([
      loadSingleEntityMeta(
        db,
        'spell_technique',
        spellTechniqueRow.id,
        spellTechniqueRow.versionId
      ),
      db
        .select({
          typeName: spellTechniqueTypesTable.typeName,
          sortOrder: spellTechniqueTypesTable.sortOrder,
        })
        .from(spellTechniqueTypesTable)
        .where(eq(spellTechniqueTypesTable.spellTechniqueId, spellTechniqueRow.id)),
    ]);
    const labelGroup =
      spellTechniqueRow.kind === 'spells'
        ? spellTechniqueRow.tier === 'basic'
          ? 'Basic Spells'
          : 'Extra Spells'
        : spellTechniqueRow.tier === 'basic'
        ? 'Basic Techniques'
        : 'Extra Techniques';
    return {
      entityType: 'spell_technique',
      id: spellTechniqueRow.id,
      versionId: spellTechniqueRow.versionId,
      spellTechniqueRow,
      spellTypes: typeRows
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder || a.typeName.localeCompare(b.typeName))
        .map((t) => t.typeName),
      item: {
        id: spellTechniqueRow.id,
        code: spellTechniqueRow.code,
        titleNl: spellTechniqueRow.nameNl,
        titleEn: spellTechniqueRow.nameEn || spellTechniqueRow.nameNl,
        category: spellTechniqueRow.categorySlug as RuleCategory,
        itemKind: 'spell_technique',
        sourceBook: spellTechniqueRow.sectionRef || `${labelGroup} Referentie V06`,
        importBatchId: spellTechniqueRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: spellTechniqueRow.status,
        contentNl: spellTechniqueRow.descriptionNl,
        contentEn: spellTechniqueRow.descriptionEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(spellTechniqueRow.updatedAt),
        updatedBy: spellTechniqueRow.updatedByName,
        createdById: spellTechniqueRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (contentBlockRow) {
    const meta = await loadSingleEntityMeta(
      db,
      'content_block',
      contentBlockRow.id,
      contentBlockRow.versionId
    );
    return {
      entityType: 'content_block',
      id: contentBlockRow.id,
      versionId: contentBlockRow.versionId,
      contentBlockRow,
      item: {
        id: contentBlockRow.id,
        code: contentBlockRow.code,
        titleNl: contentBlockRow.titleNl,
        titleEn: contentBlockRow.titleEn || contentBlockRow.titleNl,
        category: contentBlockRow.categorySlug as RuleCategory,
        itemKind: 'content_block',
        sourceBook: contentBlockRow.sectionRef || contentBlockRow.pageSlug,
        importBatchId: contentBlockRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: contentBlockRow.status,
        contentNl: contentBlockRow.contentNl,
        contentEn: contentBlockRow.contentEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(contentBlockRow.updatedAt),
        updatedBy: contentBlockRow.updatedByName,
        createdById: contentBlockRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (imbueRow) {
    const meta = await loadSingleEntityMeta(db, 'imbue', imbueRow.id, imbueRow.versionId);
    return {
      entityType: 'imbue',
      id: imbueRow.id,
      versionId: imbueRow.versionId,
      imbueRow,
      item: {
        id: imbueRow.id,
        code: imbueRow.code,
        titleNl: imbueRow.name,
        titleEn: imbueRow.nameEn || imbueRow.name,
        category: imbueRow.categorySlug as RuleCategory,
        itemKind: 'imbue',
        sourceBook:
          imbueRow.sectionRef ||
          (imbueRow.isCustom ? 'Custom Imbue Inscriptions' : 'Imbues & Inscripties V06'),
        importBatchId: imbueRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: imbueRow.status,
        contentNl: imbueRow.effectNl,
        contentEn: imbueRow.effectEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(imbueRow.updatedAt),
        updatedBy: imbueRow.updatedByName,
        createdById: imbueRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (landRow) {
    const [meta, prodRows] = await Promise.all([
      loadSingleEntityMeta(db, 'land', landRow.id, landRow.versionId),
      db
        .select({ resourceName: landProducesTable.resourceName, sortOrder: landProducesTable.sortOrder })
        .from(landProducesTable)
        .where(eq(landProducesTable.landId, landRow.id)),
    ]);
    const landProduces = prodRows
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder || a.resourceName.localeCompare(b.resourceName))
      .map((p) => p.resourceName);
    return {
      entityType: 'land',
      id: landRow.id,
      versionId: landRow.versionId,
      landRow,
      landProduces,
      item: {
        id: landRow.id,
        code: landRow.code,
        titleNl: landRow.name,
        titleEn: landRow.name,
        category: landRow.categorySlug as RuleCategory,
        itemKind: 'land',
        sourceBook: landRow.sectionRef || 'Landerijen Referentie V06',
        importBatchId: landRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: landRow.status,
        contentNl: landRow.specialNotes,
        contentEn: landRow.specialNotes,
        tags: meta.tags,
        updatedAt: formatDateOnly(landRow.updatedAt),
        updatedBy: landRow.updatedByName,
        createdById: landRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (peopleRow) {
    const meta = await loadSingleEntityMeta(db, 'people', peopleRow.id, peopleRow.versionId);
    return {
      entityType: 'people',
      id: peopleRow.id,
      versionId: peopleRow.versionId,
      peopleRow,
      item: {
        id: peopleRow.id,
        code: peopleRow.code,
        titleNl: peopleRow.name,
        titleEn: peopleRow.name,
        category: peopleRow.categorySlug as RuleCategory,
        itemKind: 'people',
        sourceBook: peopleRow.sectionRef || 'Volkeren Referentie V06',
        importBatchId: peopleRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: peopleRow.status,
        contentNl: peopleRow.traits,
        contentEn: peopleRow.traits,
        tags: meta.tags,
        updatedAt: formatDateOnly(peopleRow.updatedAt),
        updatedBy: peopleRow.updatedByName,
        createdById: peopleRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  if (ruleRow) {
    const meta = await loadSingleEntityMeta(db, 'rule', ruleRow.id, ruleRow.versionId);
    return {
      entityType: 'rule',
      id: ruleRow.id,
      versionId: ruleRow.versionId,
      item: {
        id: ruleRow.id,
        code: ruleRow.code,
        titleNl: ruleRow.titleNl,
        titleEn: ruleRow.titleEn,
        category: ruleRow.categorySlug as RuleCategory,
        itemKind: 'rule',
        sourceBook: ruleRow.sectionRef || 'Core Rulebook',
        importBatchId: ruleRow.importBatchId ?? undefined,
        version: meta.versionLabel,
        status: ruleRow.status,
        contentNl: ruleRow.bodyNl,
        contentEn: ruleRow.bodyEn,
        tags: meta.tags,
        updatedAt: formatDateOnly(ruleRow.updatedAt),
        updatedBy: ruleRow.updatedByName,
        createdById: ruleRow.createdById ?? undefined,
        votesFor: meta.votesFor,
        votesAgainst: meta.votesAgainst,
        votesAbstain: meta.votesAbstain,
        votedBy: meta.votedBy,
      },
    };
  }

  return null;
}

export async function updateDomainStatus(
  db: CodexDatabase,
  entityType: DomainEntityType,
  id: string,
  status: RuleStatus,
  updatedByName: string
): Promise<void> {
  const now = new Date();
  if (entityType === 'skill') {
    await db
      .update(skillsTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(skillsTable.id, id));
  } else if (entityType === 'combat_call') {
    await db
      .update(combatCallsTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(combatCallsTable.id, id));
  } else if (entityType === 'game_signal') {
    await db
      .update(gameSignalsTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(gameSignalsTable.id, id));
  } else if (entityType === 'spell_definition') {
    await db
      .update(spellDefinitionsTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(spellDefinitionsTable.id, id));
  } else if (entityType === 'spell_technique') {
    await db
      .update(spellTechniquesTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(spellTechniquesTable.id, id));
  } else if (entityType === 'content_block') {
    await db
      .update(contentBlocksTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(contentBlocksTable.id, id));
  } else if (entityType === 'herb') {
    await db
      .update(herbsTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(herbsTable.id, id));
  } else if (entityType === 'alchemy_recipe') {
    await db
      .update(alchemyRecipesTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(alchemyRecipesTable.id, id));
  } else if (entityType === 'crafting_material') {
    await db
      .update(craftingMaterialsTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(craftingMaterialsTable.id, id));
  } else if (entityType === 'crafting_recipe') {
    await db
      .update(craftingRecipesTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(craftingRecipesTable.id, id));
  } else if (entityType === 'imbue') {
    await db
      .update(imbuesTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(imbuesTable.id, id));
  } else if (entityType === 'land') {
    await db
      .update(landsTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(landsTable.id, id));
  } else if (entityType === 'people') {
    await db
      .update(peoplesTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(peoplesTable.id, id));
  } else {
    await db
      .update(rulesTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(rulesTable.id, id));
  }
}

export async function deleteDomainEntity(
  db: CodexDatabase,
  entityType: DomainEntityType,
  id: string
): Promise<void> {
  if (entityType === 'skill') {
    await db.delete(skillsTable).where(eq(skillsTable.id, id));
  } else if (entityType === 'combat_call') {
    await db.delete(combatCallsTable).where(eq(combatCallsTable.id, id));
  } else if (entityType === 'game_signal') {
    await db.delete(gameSignalsTable).where(eq(gameSignalsTable.id, id));
  } else if (entityType === 'spell_definition') {
    await db.delete(spellDefinitionsTable).where(eq(spellDefinitionsTable.id, id));
  } else if (entityType === 'spell_technique') {
    await db.delete(spellTechniquesTable).where(eq(spellTechniquesTable.id, id));
  } else if (entityType === 'content_block') {
    await db.delete(contentBlocksTable).where(eq(contentBlocksTable.id, id));
  } else if (entityType === 'herb') {
    await db.delete(herbsTable).where(eq(herbsTable.id, id));
  } else if (entityType === 'alchemy_recipe') {
    await db.delete(alchemyRecipesTable).where(eq(alchemyRecipesTable.id, id));
  } else if (entityType === 'crafting_material') {
    await db.delete(craftingMaterialsTable).where(eq(craftingMaterialsTable.id, id));
  } else if (entityType === 'crafting_recipe') {
    await db.delete(craftingRecipesTable).where(eq(craftingRecipesTable.id, id));
  } else if (entityType === 'imbue') {
    await db.delete(imbuesTable).where(eq(imbuesTable.id, id));
  } else if (entityType === 'land') {
    await db.delete(landsTable).where(eq(landsTable.id, id));
  } else if (entityType === 'people') {
    await db.delete(peoplesTable).where(eq(peoplesTable.id, id));
  } else {
    await db.delete(rulesTable).where(eq(rulesTable.id, id));
  }
  await db
    .delete(entityTagsTable)
    .where(and(eq(entityTagsTable.entityType, entityType), eq(entityTagsTable.entityId, id)));
  await db
    .delete(reviewVotesTable)
    .where(and(eq(reviewVotesTable.entityType, entityType), eq(reviewVotesTable.entityId, id)));
}

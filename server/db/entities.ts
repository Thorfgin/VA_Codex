import { and, eq } from 'drizzle-orm';
import type {
  AlchemyRecipe,
  CombatCall,
  CraftingMaterial,
  GameSignal,
  HerbInfo,
  MundaneCraftRecipe,
  RuleCategory,
  RuleStatus,
  RulesetItem,
  User,
} from '../../src/types.js';
import {
  DomainEntityType,
  alchemyRecipeHerbsTable,
  alchemyRecipesTable,
  combatCallsTable,
  craftingMaterialsTable,
  craftingRecipeMaterialsTable,
  craftingRecipesTable,
  entityTagsTable,
  gameSignalsTable,
  herbsTable,
  reviewVotesTable,
  roleDefinitionsTable,
  rulesTable,
  rulesetVersionsTable,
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
import { getAlchemySkillId, getCraftingSkillId } from '../../src/data/skills.js';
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
      .replace(/^(?:Inspiratie-ruil|Inspiration swap):\s*.*\n?/gim, '')
      .replace(/^\s+/, '');

  const hasMetaNl = Boolean(rarityMatch || skillMatch || swapMatch);
  const hasMetaEn = /^(?:Rarity|Primary skill|Inspiration swap):/im.test(contentEn);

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
  combatCalls: CombatCall[];
  gameSignals: GameSignal[];
  herbs: HerbInfo[];
  alchemyRecipes: AlchemyRecipe[];
  craftingMaterials: CraftingMaterial[];
  craftingRecipes: MundaneCraftRecipe[];
  entityTypeById: Map<string, DomainEntityType>;
  versionLabelById: Map<string, string>;
  rawRules: (typeof rulesTable.$inferSelect)[];
  rawCalls: (typeof combatCallsTable.$inferSelect)[];
  rawSignals: (typeof gameSignalsTable.$inferSelect)[];
  rawHerbs: (typeof herbsTable.$inferSelect)[];
  rawRecipes: (typeof alchemyRecipesTable.$inferSelect)[];
  rawMaterials: (typeof craftingMaterialsTable.$inferSelect)[];
  rawCraftingRecipes: (typeof craftingRecipesTable.$inferSelect)[];
  recipeHerbsById: Map<string, RecipeHerbIngredient[]>;
  craftingRecipeMaterialsById: Map<string, RecipeMaterialRequirement[]>;
  tagsByEntity: Map<string, string[]>;
}

export async function loadDomainCatalog(db: CodexDatabase): Promise<LoadedDomainCatalog> {
  const [
    versionRows,
    ruleRows,
    callRows,
    signalRows,
    herbRows,
    recipeRows,
    recipeHerbRows,
    materialRows,
    craftingRecipeRows,
    craftingRecipeMaterialRows,
    tagRows,
    entityTagRows,
    voteRows,
  ] = await Promise.all([
    db.select().from(rulesetVersionsTable),
    db.select().from(rulesTable),
    db.select().from(combatCallsTable),
    db.select().from(gameSignalsTable),
    db.select().from(herbsTable),
    db.select().from(alchemyRecipesTable),
    db.select().from(alchemyRecipeHerbsTable),
    db.select().from(craftingMaterialsTable),
    db.select().from(craftingRecipesTable),
    db.select().from(craftingRecipeMaterialsTable),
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

  return {
    items: [
      ...ruleItems,
      ...callItems,
      ...signalItems,
      ...herbItems,
      ...recipeItems,
      ...materialItems,
      ...craftingRecipeItems,
    ],
    combatCalls,
    gameSignals,
    herbs,
    alchemyRecipes,
    craftingMaterials,
    craftingRecipes,
    entityTypeById,
    versionLabelById,
    rawRules: ruleRows,
    rawCalls: sortedCalls,
    rawSignals: sortedSignals,
    rawHerbs: sortedHerbs,
    rawRecipes: sortedRecipes,
    rawMaterials: sortedMaterials,
    rawCraftingRecipes: sortedCraftingRecipes,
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
  callRow?: typeof combatCallsTable.$inferSelect;
  signalRow?: typeof gameSignalsTable.$inferSelect;
  herbRow?: typeof herbsTable.$inferSelect;
  recipeRow?: typeof alchemyRecipesTable.$inferSelect;
  materialRow?: typeof craftingMaterialsTable.$inferSelect;
  craftingRecipeRow?: typeof craftingRecipesTable.$inferSelect;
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
  const tryCall = async () =>
    (await db.select().from(combatCallsTable).where(eq(combatCallsTable.id, trimmedId)))[0] ?? null;
  const trySignal = async () =>
    (await db.select().from(gameSignalsTable).where(eq(gameSignalsTable.id, trimmedId)))[0] ?? null;
  const tryHerb = async () =>
    (await db.select().from(herbsTable).where(eq(herbsTable.id, trimmedId)))[0] ?? null;
  const tryRecipe = async () =>
    (await db.select().from(alchemyRecipesTable).where(eq(alchemyRecipesTable.id, trimmedId)))[0] ?? null;
  const tryMaterial = async () =>
    (await db.select().from(craftingMaterialsTable).where(eq(craftingMaterialsTable.id, trimmedId)))[0] ?? null;
  const tryCraftingRecipe = async () =>
    (await db.select().from(craftingRecipesTable).where(eq(craftingRecipesTable.id, trimmedId)))[0] ?? null;

  let ruleRow: typeof rulesTable.$inferSelect | null = null;
  let callRow: typeof combatCallsTable.$inferSelect | null = null;
  let signalRow: typeof gameSignalsTable.$inferSelect | null = null;
  let herbRow: typeof herbsTable.$inferSelect | null = null;
  let recipeRow: typeof alchemyRecipesTable.$inferSelect | null = null;
  let materialRow: typeof craftingMaterialsTable.$inferSelect | null = null;
  let craftingRecipeRow: typeof craftingRecipesTable.$inferSelect | null = null;

  if (trimmedId.startsWith('rule-')) ruleRow = await tryRule();
  else if (trimmedId.startsWith('call-')) callRow = await tryCall();
  else if (trimmedId.startsWith('sig-')) signalRow = await trySignal();
  else if (trimmedId.startsWith('herb-')) herbRow = await tryHerb();
  else if (trimmedId.startsWith('alc-')) recipeRow = await tryRecipe();
  else if (trimmedId.startsWith('mat-')) materialRow = await tryMaterial();
  else if (trimmedId.startsWith('mcr-')) craftingRecipeRow = await tryCraftingRecipe();

  if (
    !ruleRow &&
    !callRow &&
    !signalRow &&
    !herbRow &&
    !recipeRow &&
    !materialRow &&
    !craftingRecipeRow
  ) {
    [ruleRow, callRow, signalRow, herbRow, recipeRow, materialRow, craftingRecipeRow] =
      await Promise.all([
        tryRule(),
        tryCall(),
        trySignal(),
        tryHerb(),
        tryRecipe(),
        tryMaterial(),
        tryCraftingRecipe(),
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
  if (entityType === 'combat_call') {
    await db
      .update(combatCallsTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(combatCallsTable.id, id));
  } else if (entityType === 'game_signal') {
    await db
      .update(gameSignalsTable)
      .set({ status, updatedByName, updatedAt: now })
      .where(eq(gameSignalsTable.id, id));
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
  if (entityType === 'combat_call') {
    await db.delete(combatCallsTable).where(eq(combatCallsTable.id, id));
  } else if (entityType === 'game_signal') {
    await db.delete(gameSignalsTable).where(eq(gameSignalsTable.id, id));
  } else if (entityType === 'herb') {
    await db.delete(herbsTable).where(eq(herbsTable.id, id));
  } else if (entityType === 'alchemy_recipe') {
    await db.delete(alchemyRecipesTable).where(eq(alchemyRecipesTable.id, id));
  } else if (entityType === 'crafting_material') {
    await db.delete(craftingMaterialsTable).where(eq(craftingMaterialsTable.id, id));
  } else if (entityType === 'crafting_recipe') {
    await db.delete(craftingRecipesTable).where(eq(craftingRecipesTable.id, id));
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

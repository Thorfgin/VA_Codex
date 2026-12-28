import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  ALL_PERMISSIONS,
  ALL_RULE_CATEGORIES,
  ALL_RULE_STATUSES,
  AlchemyRecipe,
  AlchemyRecipeHerbSnapshot,
  AlchemyRecipeSnapshot,
  CanonImportMode,
  CanonImportSummary,
  CodexCanonSnapshot,
  CombatCall,
  CombatCallSnapshot,
  CraftingMaterialSnapshot,
  CraftingRecipeMaterialSnapshot,
  CraftingRecipeSnapshot,
  GameSignalSnapshot,
  HerbInfo,
  HerbSnapshot,
  Permission,
  RoleDefinition,
  RuleCategory,
  RuleStatus,
  RulesetChangelog,
  RulesetItem,
  RulesetVersion,
  User,
} from '../../src/types.js';
import {
  alchemyRecipesTable,
  combatCallsTable,
  craftingMaterialsTable,
  craftingRecipesTable,
  gameSignalsTable,
  herbsTable,
  importBatchesTable,
  itemRevisionsTable,
  roleDefinitionsTable,
  rulesTable,
  rulesetChangelogsTable,
  rulesetVersionsTable,
} from '../../src/db/schema.js';
import {
  inferEntityType,
} from '../../src/data/callsSignalsSeed.js';
import { ALCHEMY_SKILL_NAMES } from '../../src/data/alchemyRecipesSeed.js';
import { getAlchemySkillId, getCraftingSkillId } from '../../src/data/skills.js';
import type { CodexDatabase } from '../db/client.js';
import {
  formatDateOnly,
  loadDomainCatalog,
  parseCallMetaFromText,
  parseCraftingRecipeMetaFromText,
  parseHerbMetaFromText,
  parseMaterialMetaFromText,
  parseRecipeMetaFromText,
  parseSignalMetaFromText,
  resolveVersionId,
  syncCraftingRecipeMaterials,
  syncEntityTags,
  syncRecipeHerbs,
} from '../db/entities.js';

const MAX_ITEMS = 5000;
const MAX_META_ROWS = 250;

function asNonEmptyString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 100);
}

export async function buildCanonSnapshot(
  db: CodexDatabase,
  exportedBy: string,
  includeNonPublishedItems: boolean
): Promise<CodexCanonSnapshot> {
  const [roleRows, versionRows, changelogRows, catalog] = await Promise.all([
    db.select().from(roleDefinitionsTable),
    db.select().from(rulesetVersionsTable),
    db.select().from(rulesetChangelogsTable),
    loadDomainCatalog(db),
  ]);

  const filterStatus = (status: RuleStatus) =>
    includeNonPublishedItems || status === 'Published';

  const ruleItems = catalog.items.filter(
    (item) => (item.itemKind ?? 'rule') === 'rule' && filterStatus(item.status)
  );

  const combatCalls: CombatCallSnapshot[] = catalog.rawCalls
    .filter((c) => filterStatus(c.status))
    .map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      callType: c.callType,
      damageOrDurationNl: c.damageOrDurationNl,
      damageOrDurationEn: c.damageOrDurationEn,
      mindAffecting: c.mindAffecting,
      descriptionNl: c.descriptionNl,
      descriptionEn: c.descriptionEn,
      category: c.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(c.versionId) ?? c.versionId,
      sectionRef: c.sectionRef ?? undefined,
      status: c.status,
      sortOrder: c.sortOrder,
      tags: catalog.tagsByEntity.get(`combat_call::${c.id}`) ?? [],
    }));

  const gameSignals: GameSignalSnapshot[] = catalog.rawSignals
    .filter((s) => filterStatus(s.status))
    .map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      whoCanCall: s.whoCanCall,
      descriptionNl: s.descriptionNl,
      descriptionEn: s.descriptionEn,
      category: s.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(s.versionId) ?? s.versionId,
      sectionRef: s.sectionRef ?? undefined,
      status: s.status,
      sortOrder: s.sortOrder,
      tags: catalog.tagsByEntity.get(`game_signal::${s.id}`) ?? [],
    }));

  const herbs: HerbSnapshot[] = catalog.rawHerbs
    .filter((h) => filterStatus(h.status))
    .map((h) => ({
      id: h.id,
      code: h.code,
      name: h.name,
      rarity: h.rarity,
      primarySkill: h.primarySkill,
      replacesInspirationAt: h.replacesInspirationAt ?? null,
      loreNl: h.loreNl,
      loreEn: h.loreEn,
      category: h.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(h.versionId) ?? h.versionId,
      sectionRef: h.sectionRef ?? undefined,
      status: h.status,
      sortOrder: h.sortOrder,
      tags: catalog.tagsByEntity.get(`herb::${h.id}`) ?? [],
    }));

  const alchemyRecipes: AlchemyRecipeSnapshot[] = catalog.rawRecipes
    .filter((r) => filterStatus(r.status))
    .map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      skillId: r.skillId,
      skill: r.skillName,
      tier: r.tier,
      inspiration: r.inspiration,
      herbs: (catalog.recipeHerbsById.get(r.id) ?? []).map((ing) => ({
        herbName: ing.herbName,
        quantity: ing.quantity,
        herbId: ing.herbId ?? null,
      })),
      effectNl: r.effectNl,
      effectEn: r.effectEn,
      category: r.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(r.versionId) ?? r.versionId,
      sectionRef: r.sectionRef ?? undefined,
      status: r.status,
      sortOrder: r.sortOrder,
      tags: catalog.tagsByEntity.get(`alchemy_recipe::${r.id}`) ?? [],
    }));

  const craftingMaterials: CraftingMaterialSnapshot[] = catalog.rawMaterials
    .filter((m) => filterStatus(m.status))
    .map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      rarity: m.rarity ?? null,
      inspirationCost: Number(m.inspirationCost),
      imbueCap: m.imbueCap,
      requiredSkill: m.requiredSkill,
      skillId: m.skillId ?? null,
      notesNl: m.notesNl,
      notesEn: m.notesEn,
      category: m.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(m.versionId) ?? m.versionId,
      sectionRef: m.sectionRef ?? undefined,
      status: m.status,
      sortOrder: m.sortOrder,
      tags: catalog.tagsByEntity.get(`crafting_material::${m.id}`) ?? [],
    }));

  const craftingRecipes: CraftingRecipeSnapshot[] = catalog.rawCraftingRecipes
    .filter((r) => filterStatus(r.status))
    .map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      requiredSkill: r.requiredSkill,
      skillId: r.skillId,
      cost: r.cost,
      materials: (catalog.craftingRecipeMaterialsById.get(r.id) ?? []).map((mat) => ({
        materialName: mat.materialName,
        quantity: mat.quantity,
        quantityExpr: mat.quantityExpr ?? null,
        materialId: mat.materialId ?? null,
      })),
      effectNl: r.effectNl,
      effectEn: r.effectEn,
      category: r.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(r.versionId) ?? r.versionId,
      sectionRef: r.sectionRef ?? undefined,
      status: r.status,
      sortOrder: r.sortOrder,
      tags: catalog.tagsByEntity.get(`crafting_recipe::${r.id}`) ?? [],
    }));

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    exportedBy,
    includeNonPublishedItems,
    data: {
      roleDefinitions: roleRows.map((r) => ({
        name: r.name,
        description: r.description,
        permissions: r.permissions,
        isSystem: r.isSystem,
      })),
      versions: versionRows.map((v) => ({
        id: v.id,
        version: v.version,
        title: v.title,
        status: v.status,
        releaseDate: formatDateOnly(v.releaseDate),
        summary: v.summary,
        editorName: v.editorName,
      })),
      changelogs: changelogRows.map((c) => ({
        id: c.id,
        rulesetVersion: catalog.versionLabelById.get(c.versionId) ?? c.versionId,
        releaseDate: formatDateOnly(c.releaseDate),
        title: c.title,
        authorName: c.authorName,
        summary: c.summary,
        changedItemCodes: c.changedItemCodes,
        highlights: c.highlights,
      })),
      items: ruleItems.map((i) => ({
        ...i,
        votesFor: 0,
        votesAgainst: 0,
        votesAbstain: 0,
        votedBy: {},
      })),
      combatCalls,
      gameSignals,
      herbs,
      alchemyRecipes,
      craftingMaterials,
      craftingRecipes,
    },
  };
}

export function validateCanonSnapshotPayload(
  raw: unknown
): { ok: true; snapshot: CodexCanonSnapshot } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Snapshot payload must be a JSON object.' };
  }

  const obj = raw as Record<string, unknown>;
  if (obj['schemaVersion'] !== 1) {
    return { ok: false, error: 'Unsupported snapshot schemaVersion (expected 1).' };
  }

  const dataRaw = obj['data'];
  if (!dataRaw || typeof dataRaw !== 'object') {
    return { ok: false, error: 'Snapshot is missing the data object.' };
  }
  const data = dataRaw as Record<string, unknown>;

  const rawRoles = Array.isArray(data['roleDefinitions']) ? data['roleDefinitions'] : [];
  const rawVersions = Array.isArray(data['versions']) ? data['versions'] : [];
  const rawChangelogs = Array.isArray(data['changelogs']) ? data['changelogs'] : [];
  const rawItems = Array.isArray(data['items']) ? data['items'] : [];
  const rawCalls = Array.isArray(data['combatCalls']) ? data['combatCalls'] : [];
  const rawSignals = Array.isArray(data['gameSignals']) ? data['gameSignals'] : [];
  const rawHerbs = Array.isArray(data['herbs']) ? data['herbs'] : [];
  const rawRecipes = Array.isArray(data['alchemyRecipes']) ? data['alchemyRecipes'] : [];
  const rawMaterials = Array.isArray(data['craftingMaterials']) ? data['craftingMaterials'] : [];
  const rawCraftingRecipes = Array.isArray(data['craftingRecipes']) ? data['craftingRecipes'] : [];

  if (
    rawRoles.length > MAX_META_ROWS ||
    rawVersions.length > MAX_META_ROWS ||
    rawChangelogs.length > MAX_META_ROWS ||
    rawItems.length +
      rawCalls.length +
      rawSignals.length +
      rawHerbs.length +
      rawRecipes.length +
      rawMaterials.length +
      rawCraftingRecipes.length >
      MAX_ITEMS
  ) {
    return { ok: false, error: 'Snapshot exceeds maximum allowed record limits.' };
  }

  const roleDefinitions: RoleDefinition[] = [];
  for (const entry of rawRoles) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    const name = asNonEmptyString(r['name']);
    if (!name) continue;
    const permissions = Array.isArray(r['permissions'])
      ? r['permissions'].filter((p): p is Permission =>
          ALL_PERMISSIONS.includes(p as Permission)
        )
      : [];
    if (name === 'Admin' && !permissions.includes('manage_users')) {
      permissions.push('manage_users');
    }
    roleDefinitions.push({
      name,
      description: asNonEmptyString(r['description'], 'Imported role'),
      permissions,
      isSystem: Boolean(r['isSystem']),
    });
  }

  const versions: RulesetVersion[] = [];
  for (const entry of rawVersions) {
    if (!entry || typeof entry !== 'object') continue;
    const v = entry as Record<string, unknown>;
    const id = asNonEmptyString(v['id']);
    const version = asNonEmptyString(v['version']);
    const title = asNonEmptyString(v['title']);
    const statusRaw = v['status'];
    const status: RulesetVersion['status'] =
      statusRaw === 'Active' || statusRaw === 'Draft' || statusRaw === 'Archived'
        ? statusRaw
        : 'Draft';
    if (!id || !version || !title) continue;
    versions.push({
      id,
      version,
      title,
      status,
      releaseDate: asNonEmptyString(v['releaseDate'], new Date().toISOString().slice(0, 10)),
      summary: asNonEmptyString(v['summary']),
      editorName: asNonEmptyString(v['editorName'], 'Codex Admin'),
    });
  }

  const changelogs: RulesetChangelog[] = [];
  for (const entry of rawChangelogs) {
    if (!entry || typeof entry !== 'object') continue;
    const c = entry as Record<string, unknown>;
    const id = asNonEmptyString(c['id']);
    const rulesetVersion = asNonEmptyString(c['rulesetVersion']);
    const title = asNonEmptyString(c['title']);
    if (!id || !rulesetVersion || !title) continue;

    const rawHighlights = Array.isArray(c['highlights']) ? c['highlights'] : [];
    const highlights: RulesetChangelog['highlights'] = [];
    for (const h of rawHighlights) {
      if (!h || typeof h !== 'object') continue;
      const hr = h as Record<string, unknown>;
      const code = asNonEmptyString(hr['code']);
      const category = hr['category'] as RuleCategory;
      const note = asNonEmptyString(hr['note']);
      const typeRaw = hr['type'];
      const type: 'Added' | 'Modified' | 'Deprecated' | 'Balanced' =
        typeRaw === 'Added' ||
        typeRaw === 'Modified' ||
        typeRaw === 'Deprecated' ||
        typeRaw === 'Balanced'
          ? typeRaw
          : 'Modified';
      if (!code || !ALL_RULE_CATEGORIES.includes(category)) continue;
      highlights.push({ code, category, note, type });
    }

    changelogs.push({
      id,
      rulesetVersion,
      releaseDate: asNonEmptyString(c['releaseDate'], new Date().toISOString().slice(0, 10)),
      title,
      authorName: asNonEmptyString(c['authorName'], 'Codex Admin'),
      summary: asNonEmptyString(c['summary']),
      changedItemCodes: asStringArray(c['changedItemCodes']),
      highlights,
    });
  }

  const items: RulesetItem[] = [];
  for (let idx = 0; idx < rawItems.length; idx += 1) {
    const entry = rawItems[idx];
    if (!entry || typeof entry !== 'object') {
      return { ok: false, error: `Invalid item entry at index ${idx}.` };
    }
    const i = entry as Record<string, unknown>;
    const id = asNonEmptyString(i['id']);
    const code = asNonEmptyString(i['code']);
    const titleNl = asNonEmptyString(i['titleNl']);
    const category = i['category'] as RuleCategory;
    const status = (i['status'] ?? 'Draft') as RuleStatus;

    if (!id || !code || !titleNl) {
      return { ok: false, error: `Item at index ${idx} is missing id, code, or titleNl.` };
    }
    if (!ALL_RULE_CATEGORIES.includes(category)) {
      return { ok: false, error: `Item "${code}" has invalid category "${String(category)}".` };
    }
    if (!ALL_RULE_STATUSES.includes(status)) {
      return { ok: false, error: `Item "${code}" has invalid status "${String(status)}".` };
    }

    items.push({
      id,
      code,
      titleNl,
      titleEn: asNonEmptyString(i['titleEn'], titleNl) || titleNl,
      category,
      itemKind:
        typeof i['itemKind'] === 'string' && i['itemKind'].trim()
          ? (i['itemKind'].trim() as RulesetItem['itemKind'])
          : 'rule',
      sourceBook: asNonEmptyString(i['sourceBook'], 'Core Rulebook') || 'Core Rulebook',
      version: asNonEmptyString(i['version'], 'V06') || 'V06',
      status,
      contentNl: typeof i['contentNl'] === 'string' ? i['contentNl'] : '',
      contentEn: typeof i['contentEn'] === 'string' ? i['contentEn'] : '',
      tags: asStringArray(i['tags']),
      updatedAt: asNonEmptyString(i['updatedAt'], new Date().toISOString().slice(0, 10)),
      updatedBy: asNonEmptyString(i['updatedBy'], 'Codex Admin'),
      votesFor: 0,
      votesAgainst: 0,
      votesAbstain: 0,
      votedBy: {},
    });
  }

  const combatCalls: CombatCallSnapshot[] = [];
  for (const entry of rawCalls) {
    if (!entry || typeof entry !== 'object') continue;
    const c = entry as Record<string, unknown>;
    const id = asNonEmptyString(c['id']);
    const code = asNonEmptyString(c['code']);
    const name = asNonEmptyString(c['name']);
    const category = (c['category'] ?? 'Spelregels') as RuleCategory;
    const callTypeRaw = c['callType'];
    const callType: CombatCall['type'] =
      callTypeRaw === 'Direct' ||
      callTypeRaw === 'Enchantment' ||
      callTypeRaw === 'Modifier' ||
      callTypeRaw === 'Response'
        ? callTypeRaw
        : 'Direct';
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    combatCalls.push({
      id,
      code,
      name,
      callType,
      damageOrDurationNl: asNonEmptyString(c['damageOrDurationNl']),
      damageOrDurationEn: asNonEmptyString(c['damageOrDurationEn']),
      mindAffecting: Boolean(c['mindAffecting']),
      descriptionNl: typeof c['descriptionNl'] === 'string' ? c['descriptionNl'] : '',
      descriptionEn: typeof c['descriptionEn'] === 'string' ? c['descriptionEn'] : '',
      category,
      version: asNonEmptyString(c['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(c['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(c['status'] as RuleStatus)
        ? (c['status'] as RuleStatus)
        : 'Draft',
      sortOrder: typeof c['sortOrder'] === 'number' && Number.isFinite(c['sortOrder']) ? c['sortOrder'] : 0,
      tags: asStringArray(c['tags']),
    });
  }

  const gameSignals: GameSignalSnapshot[] = [];
  for (const entry of rawSignals) {
    if (!entry || typeof entry !== 'object') continue;
    const s = entry as Record<string, unknown>;
    const id = asNonEmptyString(s['id']);
    const code = asNonEmptyString(s['code']);
    const name = asNonEmptyString(s['name']);
    const category = (s['category'] ?? 'Spelregels') as RuleCategory;
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    gameSignals.push({
      id,
      code,
      name,
      whoCanCall: asNonEmptyString(s['whoCanCall']),
      descriptionNl: typeof s['descriptionNl'] === 'string' ? s['descriptionNl'] : '',
      descriptionEn: typeof s['descriptionEn'] === 'string' ? s['descriptionEn'] : '',
      category,
      version: asNonEmptyString(s['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(s['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(s['status'] as RuleStatus)
        ? (s['status'] as RuleStatus)
        : 'Draft',
      sortOrder: typeof s['sortOrder'] === 'number' && Number.isFinite(s['sortOrder']) ? s['sortOrder'] : 0,
      tags: asStringArray(s['tags']),
    });
  }

  const herbs: HerbSnapshot[] = [];
  for (const entry of rawHerbs) {
    if (!entry || typeof entry !== 'object') continue;
    const h = entry as Record<string, unknown>;
    const id = asNonEmptyString(h['id']);
    const code = asNonEmptyString(h['code']);
    const name = asNonEmptyString(h['name']);
    const category = (h['category'] ?? 'Alchemie') as RuleCategory;
    const rarityRaw = h['rarity'];
    const rarity: HerbInfo['rarity'] =
      rarityRaw === 'Common' || rarityRaw === 'Scarce' || rarityRaw === 'Rare'
        ? rarityRaw
        : 'Common';
    const swapRaw = h['replacesInspirationAt'];
    const replacesInspirationAt =
      typeof swapRaw === 'number' && Number.isFinite(swapRaw) ? swapRaw : null;
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    herbs.push({
      id,
      code,
      name,
      rarity,
      primarySkill: asNonEmptyString(h['primarySkill'], 'Meerdere vaardigheden'),
      replacesInspirationAt,
      loreNl: typeof h['loreNl'] === 'string' ? h['loreNl'] : '',
      loreEn: typeof h['loreEn'] === 'string' ? h['loreEn'] : '',
      category,
      version: asNonEmptyString(h['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(h['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(h['status'] as RuleStatus)
        ? (h['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof h['sortOrder'] === 'number' && Number.isFinite(h['sortOrder']) ? h['sortOrder'] : 0,
      tags: asStringArray(h['tags']),
    });
  }

  const alchemyRecipes: AlchemyRecipeSnapshot[] = [];
  for (const entry of rawRecipes) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    const id = asNonEmptyString(r['id']);
    const code = asNonEmptyString(r['code']);
    const name = asNonEmptyString(r['name']);
    const category = (r['category'] ?? 'Alchemie') as RuleCategory;
    const skillRaw = asNonEmptyString(r['skill']);
    const skill: AlchemyRecipe['skill'] = ALCHEMY_SKILL_NAMES.includes(
      skillRaw as AlchemyRecipe['skill']
    )
      ? (skillRaw as AlchemyRecipe['skill'])
      : 'Genezende Dranken';
    const tierRaw = r['tier'];
    const tier: AlchemyRecipe['tier'] =
      tierRaw === 'A' || tierRaw === 'B' || tierRaw === 'C' ? tierRaw : 'A';
    const inspRaw = r['inspiration'];
    const inspiration =
      typeof inspRaw === 'number' && Number.isFinite(inspRaw) && inspRaw >= 0
        ? Math.floor(inspRaw)
        : 0;
    const rawIngs = Array.isArray(r['herbs']) ? r['herbs'] : [];
    const recipeHerbs: AlchemyRecipeHerbSnapshot[] = [];
    for (const ingEntry of rawIngs) {
      if (!ingEntry || typeof ingEntry !== 'object') continue;
      const ing = ingEntry as Record<string, unknown>;
      const herbName = asNonEmptyString(ing['herbName']);
      const qtyRaw = ing['quantity'];
      const quantity =
        typeof qtyRaw === 'number' && Number.isFinite(qtyRaw) && qtyRaw >= 1
          ? Math.floor(qtyRaw)
          : 1;
      if (!herbName) continue;
      recipeHerbs.push({
        herbName,
        quantity,
        herbId: asNonEmptyString(ing['herbId']) || null,
      });
    }
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    alchemyRecipes.push({
      id,
      code,
      name,
      skillId: asNonEmptyString(r['skillId']) || getAlchemySkillId(skill, tier),
      skill,
      tier,
      inspiration,
      herbs: recipeHerbs,
      effectNl: typeof r['effectNl'] === 'string' ? r['effectNl'] : '',
      effectEn: typeof r['effectEn'] === 'string' ? r['effectEn'] : '',
      category,
      version: asNonEmptyString(r['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(r['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(r['status'] as RuleStatus)
        ? (r['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof r['sortOrder'] === 'number' && Number.isFinite(r['sortOrder']) ? r['sortOrder'] : 0,
      tags: asStringArray(r['tags']),
    });
  }

  const craftingMaterials: CraftingMaterialSnapshot[] = [];
  for (const entry of rawMaterials) {
    if (!entry || typeof entry !== 'object') continue;
    const m = entry as Record<string, unknown>;
    const id = asNonEmptyString(m['id']);
    const code = asNonEmptyString(m['code']);
    const name = asNonEmptyString(m['name']);
    const category = asNonEmptyString(m['category']) as RuleCategory;
    const requiredSkill = asNonEmptyString(m['requiredSkill'], 'Elke crafting vaardigheid');
    const rarityRaw = m['rarity'];
    const rarity: CraftingMaterialSnapshot['rarity'] =
      rarityRaw === 'Common' || rarityRaw === 'Scarce' || rarityRaw === 'Rare'
        ? rarityRaw
        : null;
    const inspRaw = m['inspirationCost'];
    const inspirationCost =
      typeof inspRaw === 'number' && Number.isFinite(inspRaw) && inspRaw >= 0 ? inspRaw : 0;
    const capRaw = m['imbueCap'];
    const imbueCap =
      typeof capRaw === 'number' && Number.isFinite(capRaw) && capRaw >= 0
        ? Math.floor(capRaw)
        : 0;
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    craftingMaterials.push({
      id,
      code,
      name,
      rarity,
      inspirationCost,
      imbueCap,
      requiredSkill,
      skillId: asNonEmptyString(m['skillId']) || getCraftingSkillId(requiredSkill) || null,
      notesNl: typeof m['notesNl'] === 'string' ? m['notesNl'] : '',
      notesEn: typeof m['notesEn'] === 'string' ? m['notesEn'] : '',
      category,
      version: asNonEmptyString(m['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(m['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(m['status'] as RuleStatus)
        ? (m['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof m['sortOrder'] === 'number' && Number.isFinite(m['sortOrder']) ? m['sortOrder'] : 0,
      tags: asStringArray(m['tags']),
    });
  }

  const craftingRecipes: CraftingRecipeSnapshot[] = [];
  for (const entry of rawCraftingRecipes) {
    if (!entry || typeof entry !== 'object') continue;
    const r = entry as Record<string, unknown>;
    const id = asNonEmptyString(r['id']);
    const code = asNonEmptyString(r['code']);
    const name = asNonEmptyString(r['name']);
    const category = (r['category'] ?? 'Ambacht & Imbues') as RuleCategory;
    const requiredSkill = asNonEmptyString(r['requiredSkill'], 'Meestersmid A');
    const cost = asNonEmptyString(r['cost'], '1 insp');
    const rawMats = Array.isArray(r['materials']) ? r['materials'] : [];
    const recipeMaterials: CraftingRecipeMaterialSnapshot[] = [];
    for (const matEntry of rawMats) {
      if (!matEntry || typeof matEntry !== 'object') continue;
      const mat = matEntry as Record<string, unknown>;
      const materialName = asNonEmptyString(mat['materialName']);
      const qtyRaw = mat['quantity'];
      const quantity =
        typeof qtyRaw === 'number' && Number.isFinite(qtyRaw) && qtyRaw >= 1
          ? Math.floor(qtyRaw)
          : 1;
      if (!materialName) continue;
      recipeMaterials.push({
        materialName,
        quantity,
        quantityExpr: asNonEmptyString(mat['quantityExpr']) || null,
        materialId: asNonEmptyString(mat['materialId']) || null,
      });
    }
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    craftingRecipes.push({
      id,
      code,
      name,
      requiredSkill,
      skillId: asNonEmptyString(r['skillId']) || getCraftingSkillId(requiredSkill) || '',
      cost,
      materials: recipeMaterials,
      effectNl: typeof r['effectNl'] === 'string' ? r['effectNl'] : '',
      effectEn: typeof r['effectEn'] === 'string' ? r['effectEn'] : '',
      category,
      version: asNonEmptyString(r['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(r['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(r['status'] as RuleStatus)
        ? (r['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof r['sortOrder'] === 'number' && Number.isFinite(r['sortOrder']) ? r['sortOrder'] : 0,
      tags: asStringArray(r['tags']),
    });
  }

  return {
    ok: true,
    snapshot: {
      schemaVersion: 1,
      exportedAt: asNonEmptyString(obj['exportedAt'], new Date().toISOString()),
      exportedBy: asNonEmptyString(obj['exportedBy'], 'Codex Admin'),
      includeNonPublishedItems: Boolean(obj['includeNonPublishedItems']),
      data: {
        roleDefinitions,
        versions,
        changelogs,
        items,
        ...(combatCalls.length > 0 ? { combatCalls } : {}),
        ...(gameSignals.length > 0 ? { gameSignals } : {}),
        ...(herbs.length > 0 ? { herbs } : {}),
        ...(alchemyRecipes.length > 0 ? { alchemyRecipes } : {}),
        ...(craftingMaterials.length > 0 ? { craftingMaterials } : {}),
        ...(craftingRecipes.length > 0 ? { craftingRecipes } : {}),
      },
    },
  };
}

function codeVersionKey(code: string, version: string): string {
  return `${code.trim().toLowerCase()}::${version.trim().toLowerCase()}`;
}

export async function applyCanonSnapshot(
  db: CodexDatabase,
  snapshot: CodexCanonSnapshot,
  options: {
    mode: CanonImportMode;
    dryRun: boolean;
    actor: User;
    batchLabel?: string;
  }
): Promise<CanonImportSummary> {
  const { mode, dryRun, actor, batchLabel } = options;

  const [existingRoles, existingVersions, existingChangelogs, catalog] = await Promise.all([
    db.select().from(roleDefinitionsTable),
    db.select().from(rulesetVersionsTable),
    db.select().from(rulesetChangelogsTable),
    loadDomainCatalog(db),
  ]);

  const roleByName = new Map(existingRoles.map((r) => [r.name, r]));
  const versionById = new Map(existingVersions.map((v) => [v.id, v]));
  const versionByLabel = new Map(existingVersions.map((v) => [v.version.toLowerCase(), v]));
  const changelogById = new Map(existingChangelogs.map((c) => [c.id, c]));

  const ruleById = new Map(catalog.rawRules.map((r) => [r.id, r]));
  const ruleByKey = new Map(
    catalog.rawRules.map((r) => [
      codeVersionKey(r.code, catalog.versionLabelById.get(r.versionId) ?? r.versionId),
      r,
    ])
  );
  const callById = new Map(catalog.rawCalls.map((c) => [c.id, c]));
  const callByKey = new Map(
    catalog.rawCalls.map((c) => [
      codeVersionKey(c.code, catalog.versionLabelById.get(c.versionId) ?? c.versionId),
      c,
    ])
  );
  const sigById = new Map(catalog.rawSignals.map((s) => [s.id, s]));
  const sigByKey = new Map(
    catalog.rawSignals.map((s) => [
      codeVersionKey(s.code, catalog.versionLabelById.get(s.versionId) ?? s.versionId),
      s,
    ])
  );
  const herbById = new Map(catalog.rawHerbs.map((h) => [h.id, h]));
  const herbByKey = new Map(
    catalog.rawHerbs.map((h) => [
      codeVersionKey(h.code, catalog.versionLabelById.get(h.versionId) ?? h.versionId),
      h,
    ])
  );
  const recipeById = new Map(catalog.rawRecipes.map((r) => [r.id, r]));
  const recipeByKey = new Map(
    catalog.rawRecipes.map((r) => [
      codeVersionKey(r.code, catalog.versionLabelById.get(r.versionId) ?? r.versionId),
      r,
    ])
  );
  const materialById = new Map(catalog.rawMaterials.map((m) => [m.id, m]));
  const materialByKey = new Map(
    catalog.rawMaterials.map((m) => [
      codeVersionKey(m.code, catalog.versionLabelById.get(m.versionId) ?? m.versionId),
      m,
    ])
  );
  const craftingRecipeById = new Map(catalog.rawCraftingRecipes.map((r) => [r.id, r]));
  const craftingRecipeByKey = new Map(
    catalog.rawCraftingRecipes.map((r) => [
      codeVersionKey(r.code, catalog.versionLabelById.get(r.versionId) ?? r.versionId),
      r,
    ])
  );

  // Merge standalone domain arrays + any legacy items[] routed by entityType
  const incomingRules: RulesetItem[] = [];
  const incomingCalls: CombatCallSnapshot[] = [...(snapshot.data.combatCalls ?? [])];
  const incomingSignals: GameSignalSnapshot[] = [...(snapshot.data.gameSignals ?? [])];
  const incomingHerbs: HerbSnapshot[] = [...(snapshot.data.herbs ?? [])];
  const incomingRecipes: AlchemyRecipeSnapshot[] = [...(snapshot.data.alchemyRecipes ?? [])];
  const incomingMaterials: CraftingMaterialSnapshot[] = [
    ...(snapshot.data.craftingMaterials ?? []),
  ];
  const incomingCraftingRecipes: CraftingRecipeSnapshot[] = [
    ...(snapshot.data.craftingRecipes ?? []),
  ];

  for (const item of snapshot.data.items) {
    const et = inferEntityType(item.code, item.itemKind);
    if (et === 'combat_call') {
      const parsed = parseCallMetaFromText(item.contentNl, item.contentEn);
      incomingCalls.push({
        id: item.id,
        code: item.code,
        name: item.titleNl,
        callType: parsed.callType,
        damageOrDurationNl: parsed.damageOrDurationNl,
        damageOrDurationEn: parsed.damageOrDurationEn,
        mindAffecting: parsed.mindAffecting,
        descriptionNl: parsed.descriptionNl,
        descriptionEn: parsed.descriptionEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'game_signal') {
      const parsed = parseSignalMetaFromText(item.contentNl, item.contentEn);
      incomingSignals.push({
        id: item.id,
        code: item.code,
        name: item.titleNl,
        whoCanCall: parsed.whoCanCall,
        descriptionNl: parsed.descriptionNl,
        descriptionEn: parsed.descriptionEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'herb') {
      const parsed = parseHerbMetaFromText(item.contentNl, item.contentEn);
      incomingHerbs.push({
        id: item.id,
        code: item.code.toUpperCase().startsWith('VA-HRB-')
          ? `VA-HERB-${item.code.slice('VA-HRB-'.length)}`
          : item.code,
        name: item.titleNl.replace(/^Nieuw Kruid:\s*/i, '').trim() || item.titleNl,
        rarity: parsed.rarity,
        primarySkill: parsed.primarySkill,
        replacesInspirationAt: parsed.replacesInspirationAt,
        loreNl: parsed.loreNl,
        loreEn: parsed.loreEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'alchemy_recipe') {
      const parsed = parseRecipeMetaFromText(item.contentNl, item.contentEn);
      incomingRecipes.push({
        id: item.id,
        code: item.code,
        name: item.titleNl.replace(/^Nieuw Recept:\s*/i, '').trim() || item.titleNl,
        skillId: parsed.skillId,
        skill: parsed.skillName,
        tier: parsed.tier,
        inspiration: parsed.inspiration,
        herbs: parsed.ingredients.map((ing) => ({
          herbName: ing.herbName,
          quantity: ing.quantity,
          herbId: ing.herbId,
        })),
        effectNl: parsed.effectNl,
        effectEn: parsed.effectEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'crafting_material') {
      const parsed = parseMaterialMetaFromText(item.contentNl, item.contentEn);
      incomingMaterials.push({
        id: item.id,
        code: item.code,
        name:
          item.titleNl.replace(/^(?:Nieuw Materiaal|Materiaal):\s*/i, '').trim() ||
          item.titleNl,
        rarity: parsed.rarity,
        inspirationCost: parsed.inspirationCost,
        imbueCap: parsed.imbueCap,
        requiredSkill: parsed.requiredSkill,
        skillId: parsed.skillId,
        notesNl: parsed.notesNl,
        notesEn: parsed.notesEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'crafting_recipe') {
      const parsed = parseCraftingRecipeMetaFromText(item.contentNl, item.contentEn);
      incomingCraftingRecipes.push({
        id: item.id,
        code: item.code,
        name:
          item.titleNl.replace(/^(?:Nieuw Voorwerp|Nieuw Recept|Voorwerp):\s*/i, '').trim() ||
          item.titleNl,
        requiredSkill: parsed.requiredSkill,
        skillId: parsed.skillId,
        cost: parsed.cost,
        materials: parsed.materials.map((mat) => ({
          materialName: mat.materialName,
          quantity: mat.quantity,
          quantityExpr: mat.quantityExpr ?? null,
          materialId: mat.materialId ?? null,
        })),
        effectNl: parsed.effectNl,
        effectEn: parsed.effectEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else {
      incomingRules.push(item);
    }
  }

  const summary: CanonImportSummary = {
    dryRun,
    mode,
    rolesAdded: 0,
    rolesUpdated: 0,
    rolesSkipped: 0,
    versionsAdded: 0,
    versionsUpdated: 0,
    versionsSkipped: 0,
    changelogsAdded: 0,
    changelogsUpdated: 0,
    changelogsSkipped: 0,
    itemsAdded: 0,
    itemsUpdated: 0,
    itemsSkipped: 0,
  };

  for (const role of snapshot.data.roleDefinitions) {
    if (!roleByName.has(role.name)) summary.rolesAdded += 1;
    else if (mode === 'upsert') summary.rolesUpdated += 1;
    else summary.rolesSkipped += 1;
  }
  for (const ver of snapshot.data.versions) {
    if (!versionById.has(ver.id) && !versionByLabel.has(ver.version.toLowerCase())) {
      summary.versionsAdded += 1;
    } else if (mode === 'upsert') summary.versionsUpdated += 1;
    else summary.versionsSkipped += 1;
  }
  for (const log of snapshot.data.changelogs) {
    if (!changelogById.has(log.id)) summary.changelogsAdded += 1;
    else if (mode === 'upsert') summary.changelogsUpdated += 1;
    else summary.changelogsSkipped += 1;
  }

  for (const r of incomingRules) {
    const match = ruleById.get(r.id) ?? ruleByKey.get(codeVersionKey(r.code, r.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const c of incomingCalls) {
    const match = callById.get(c.id) ?? callByKey.get(codeVersionKey(c.code, c.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const s of incomingSignals) {
    const match = sigById.get(s.id) ?? sigByKey.get(codeVersionKey(s.code, s.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const h of incomingHerbs) {
    const match = herbById.get(h.id) ?? herbByKey.get(codeVersionKey(h.code, h.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const rec of incomingRecipes) {
    const match = recipeById.get(rec.id) ?? recipeByKey.get(codeVersionKey(rec.code, rec.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const mat of incomingMaterials) {
    const match =
      materialById.get(mat.id) ?? materialByKey.get(codeVersionKey(mat.code, mat.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const cr of incomingCraftingRecipes) {
    const match =
      craftingRecipeById.get(cr.id) ??
      craftingRecipeByKey.get(codeVersionKey(cr.code, cr.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }

  if (dryRun) return summary;

  const importBatchId = `batch-${crypto.randomUUID().slice(0, 12)}`;
  const cleanBatchLabel = (batchLabel?.trim() || 'Canon Snapshot Import').slice(0, 120);
  summary.importBatchId = importBatchId;

  await db.transaction(async (tx) => {
    await tx.insert(importBatchesTable).values({
      id: importBatchId,
      label: cleanBatchLabel,
      mode,
      importedById: actor.id,
      importedByName: actor.name,
      itemsAdded: summary.itemsAdded,
      itemsUpdated: summary.itemsUpdated,
      itemsSkipped: summary.itemsSkipped,
    });

    for (const role of snapshot.data.roleDefinitions) {
      const match = roleByName.get(role.name);
      if (!match) {
        await tx.insert(roleDefinitionsTable).values(role).onConflictDoNothing();
      } else if (mode === 'upsert') {
        const nextPerms =
          role.name === 'Admin' && !role.permissions.includes('manage_users')
            ? (['manage_users', ...role.permissions] as Permission[])
            : role.permissions;
        await tx
          .update(roleDefinitionsTable)
          .set({ description: role.description, permissions: nextPerms })
          .where(eq(roleDefinitionsTable.name, match.name));
      }
    }

    for (const ver of snapshot.data.versions) {
      const match = versionById.get(ver.id) ?? versionByLabel.get(ver.version.toLowerCase());
      if (!match) {
        await tx.insert(rulesetVersionsTable).values(ver).onConflictDoNothing();
      } else if (mode === 'upsert') {
        await tx
          .update(rulesetVersionsTable)
          .set({
            version: ver.version,
            title: ver.title,
            status: ver.status,
            releaseDate: ver.releaseDate,
            summary: ver.summary,
            editorName: ver.editorName,
          })
          .where(eq(rulesetVersionsTable.id, match.id));
      }
    }

    for (const log of snapshot.data.changelogs) {
      const match = changelogById.get(log.id);
      const versionId = await resolveVersionId(tx, log.rulesetVersion);
      if (!match) {
        await tx
          .insert(rulesetChangelogsTable)
          .values({
            id: log.id,
            versionId,
            releaseDate: log.releaseDate,
            title: log.title,
            authorName: log.authorName,
            summary: log.summary,
            changedItemCodes: log.changedItemCodes,
            highlights: log.highlights,
          })
          .onConflictDoNothing();
      } else if (mode === 'upsert') {
        await tx
          .update(rulesetChangelogsTable)
          .set({
            versionId,
            releaseDate: log.releaseDate,
            title: log.title,
            authorName: log.authorName,
            summary: log.summary,
            changedItemCodes: log.changedItemCodes,
            highlights: log.highlights,
          })
          .where(eq(rulesetChangelogsTable.id, match.id));
      }
    }

    const existingRevs = await tx
      .select({
        entityId: itemRevisionsTable.entityId,
        revisionNumber: itemRevisionsTable.revisionNumber,
      })
      .from(itemRevisionsTable);
    const maxRevById = new Map<string, number>();
    for (const r of existingRevs) {
      const cur = maxRevById.get(r.entityId) ?? 0;
      if (r.revisionNumber > cur) maxRevById.set(r.entityId, r.revisionNumber);
    }

    const recordRev = async (
      entityType:
        | 'rule'
        | 'combat_call'
        | 'game_signal'
        | 'herb'
        | 'alchemy_recipe'
        | 'crafting_material'
        | 'crafting_recipe',
      entityId: string,
      code: string,
      title: string,
      versionId: string,
      versionLabel: string,
      isUpdate: boolean,
      beforeValue: string | null,
      afterValue: string,
      previousSnapshot: Partial<RulesetItem> | null
    ) => {
      const nextRev = (maxRevById.get(entityId) ?? 0) + 1;
      maxRevById.set(entityId, nextRev);
      await tx.insert(itemRevisionsTable).values({
        id: `rev-${crypto.randomUUID().slice(0, 12)}`,
        entityType,
        entityId,
        itemCode: code,
        itemTitle: title,
        versionId,
        rulesetVersion: versionLabel,
        revisionNumber: nextRev,
        changeType: isUpdate ? 'Content Edit' : 'Created',
        summary: isUpdate
          ? `Updated as Draft (${code}) in batch "${cleanBatchLabel}".`
          : `Imported as Draft (${code}) in batch "${cleanBatchLabel}".`,
        beforeValue,
        afterValue,
        previousSnapshot,
        authorId: actor.id,
        authorName: actor.name,
        authorRoles: actor.roles,
        reverted: false,
      });
    };

    // Apply Rules (always land as Draft)
    for (const r of incomingRules) {
      const match = ruleById.get(r.id) ?? ruleByKey.get(codeVersionKey(r.code, r.version));
      const versionId = await resolveVersionId(tx, r.version);
      if (!match) {
        await tx
          .insert(rulesTable)
          .values({
            id: r.id,
            code: r.code,
            titleNl: r.titleNl,
            titleEn: r.titleEn,
            bodyNl: r.contentNl,
            bodyEn: r.contentEn,
            categorySlug: r.category,
            versionId,
            sectionRef: r.sourceBook || null,
            status: 'Draft',
            sortOrder: 0,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncEntityTags(tx, 'rule', r.id, r.tags);
        await recordRev('rule', r.id, r.code, r.titleNl, versionId, r.version, false, null, r.contentNl, null);
      } else if (mode === 'upsert') {
        await tx
          .update(rulesTable)
          .set({
            code: r.code,
            titleNl: r.titleNl,
            titleEn: r.titleEn,
            bodyNl: r.contentNl,
            bodyEn: r.contentEn,
            categorySlug: r.category,
            versionId,
            sectionRef: r.sourceBook || match.sectionRef,
            status: 'Draft',
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(rulesTable.id, match.id));
        await syncEntityTags(tx, 'rule', match.id, r.tags);
        await recordRev('rule', match.id, r.code, r.titleNl, versionId, r.version, true, match.bodyNl, r.contentNl, {
          titleNl: match.titleNl,
          titleEn: match.titleEn,
          contentNl: match.bodyNl,
          contentEn: match.bodyEn,
          status: match.status,
        });
      }
    }

    // Apply Combat Calls (always land as Draft)
    for (const c of incomingCalls) {
      const match = callById.get(c.id) ?? callByKey.get(codeVersionKey(c.code, c.version));
      const versionId = await resolveVersionId(tx, c.version);
      if (!match) {
        await tx
          .insert(combatCallsTable)
          .values({
            id: c.id,
            code: c.code,
            name: c.name,
            callType: c.callType,
            damageOrDurationNl: c.damageOrDurationNl,
            damageOrDurationEn: c.damageOrDurationEn,
            mindAffecting: c.mindAffecting,
            descriptionNl: c.descriptionNl,
            descriptionEn: c.descriptionEn,
            categorySlug: c.category,
            versionId,
            sectionRef: c.sectionRef ?? null,
            status: 'Draft',
            sortOrder: c.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncEntityTags(tx, 'combat_call', c.id, c.tags);
        await recordRev('combat_call', c.id, c.code, c.name, versionId, c.version, false, null, c.descriptionNl, null);
      } else if (mode === 'upsert') {
        await tx
          .update(combatCallsTable)
          .set({
            code: c.code,
            name: c.name,
            callType: c.callType,
            damageOrDurationNl: c.damageOrDurationNl,
            damageOrDurationEn: c.damageOrDurationEn,
            mindAffecting: c.mindAffecting,
            descriptionNl: c.descriptionNl,
            descriptionEn: c.descriptionEn,
            categorySlug: c.category,
            versionId,
            sectionRef: c.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: c.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(combatCallsTable.id, match.id));
        await syncEntityTags(tx, 'combat_call', match.id, c.tags);
        await recordRev('combat_call', match.id, c.code, c.name, versionId, c.version, true, match.descriptionNl, c.descriptionNl, {
          titleNl: match.name,
          titleEn: match.name,
          contentNl: match.descriptionNl,
          contentEn: match.descriptionEn,
          status: match.status,
        });
      }
    }

    // Apply Game Signals (always land as Draft)
    for (const s of incomingSignals) {
      const match = sigById.get(s.id) ?? sigByKey.get(codeVersionKey(s.code, s.version));
      const versionId = await resolveVersionId(tx, s.version);
      if (!match) {
        await tx
          .insert(gameSignalsTable)
          .values({
            id: s.id,
            code: s.code,
            name: s.name,
            whoCanCall: s.whoCanCall,
            descriptionNl: s.descriptionNl,
            descriptionEn: s.descriptionEn,
            categorySlug: s.category,
            versionId,
            sectionRef: s.sectionRef ?? null,
            status: 'Draft',
            sortOrder: s.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncEntityTags(tx, 'game_signal', s.id, s.tags);
        await recordRev('game_signal', s.id, s.code, s.name, versionId, s.version, false, null, s.descriptionNl, null);
      } else if (mode === 'upsert') {
        await tx
          .update(gameSignalsTable)
          .set({
            code: s.code,
            name: s.name,
            whoCanCall: s.whoCanCall,
            descriptionNl: s.descriptionNl,
            descriptionEn: s.descriptionEn,
            categorySlug: s.category,
            versionId,
            sectionRef: s.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: s.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(gameSignalsTable.id, match.id));
        await syncEntityTags(tx, 'game_signal', match.id, s.tags);
        await recordRev('game_signal', match.id, s.code, s.name, versionId, s.version, true, match.descriptionNl, s.descriptionNl, {
          titleNl: match.name,
          titleEn: match.name,
          contentNl: match.descriptionNl,
          contentEn: match.descriptionEn,
          status: match.status,
        });
      }
    }

    // Apply Herbs (always land as Draft)
    for (const h of incomingHerbs) {
      const match = herbById.get(h.id) ?? herbByKey.get(codeVersionKey(h.code, h.version));
      const versionId = await resolveVersionId(tx, h.version);
      if (!match) {
        await tx
          .insert(herbsTable)
          .values({
            id: h.id,
            code: h.code,
            name: h.name,
            rarity: h.rarity,
            primarySkill: h.primarySkill,
            replacesInspirationAt: h.replacesInspirationAt,
            loreNl: h.loreNl,
            loreEn: h.loreEn,
            categorySlug: h.category,
            versionId,
            sectionRef: h.sectionRef ?? null,
            status: 'Draft',
            sortOrder: h.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncEntityTags(tx, 'herb', h.id, h.tags);
        await recordRev('herb', h.id, h.code, h.name, versionId, h.version, false, null, h.loreNl, null);
      } else if (mode === 'upsert') {
        await tx
          .update(herbsTable)
          .set({
            code: h.code,
            name: h.name,
            rarity: h.rarity,
            primarySkill: h.primarySkill,
            replacesInspirationAt: h.replacesInspirationAt,
            loreNl: h.loreNl,
            loreEn: h.loreEn,
            categorySlug: h.category,
            versionId,
            sectionRef: h.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: h.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(herbsTable.id, match.id));
        await syncEntityTags(tx, 'herb', match.id, h.tags);
        await recordRev('herb', match.id, h.code, h.name, versionId, h.version, true, match.loreNl, h.loreNl, {
          titleNl: match.name,
          titleEn: match.name,
          contentNl: match.loreNl,
          contentEn: match.loreEn,
          status: match.status,
        });
      }
    }

    // Apply Alchemy Recipes (always land as Draft)
    for (const rec of incomingRecipes) {
      const match = recipeById.get(rec.id) ?? recipeByKey.get(codeVersionKey(rec.code, rec.version));
      const versionId = await resolveVersionId(tx, rec.version);
      const ingredients = rec.herbs.map((ing) => ({
        herbName: ing.herbName,
        quantity: Math.max(1, Math.floor(ing.quantity || 1)),
        herbId: ing.herbId ?? null,
      }));
      if (!match) {
        await tx
          .insert(alchemyRecipesTable)
          .values({
            id: rec.id,
            code: rec.code,
            name: rec.name,
            skillId: rec.skillId || getAlchemySkillId(rec.skill, rec.tier),
            skillName: rec.skill,
            tier: rec.tier,
            inspiration: Math.max(0, Math.floor(rec.inspiration || 0)),
            effectNl: rec.effectNl,
            effectEn: rec.effectEn,
            categorySlug: rec.category,
            versionId,
            sectionRef: rec.sectionRef ?? null,
            status: 'Draft',
            sortOrder: rec.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncRecipeHerbs(tx, rec.id, ingredients);
        await syncEntityTags(tx, 'alchemy_recipe', rec.id, rec.tags);
        await recordRev(
          'alchemy_recipe',
          rec.id,
          rec.code,
          rec.name,
          versionId,
          rec.version,
          false,
          null,
          rec.effectNl,
          null
        );
      } else if (mode === 'upsert') {
        await tx
          .update(alchemyRecipesTable)
          .set({
            code: rec.code,
            name: rec.name,
            skillId: rec.skillId || getAlchemySkillId(rec.skill, rec.tier),
            skillName: rec.skill,
            tier: rec.tier,
            inspiration: Math.max(0, Math.floor(rec.inspiration || 0)),
            effectNl: rec.effectNl,
            effectEn: rec.effectEn,
            categorySlug: rec.category,
            versionId,
            sectionRef: rec.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: rec.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(alchemyRecipesTable.id, match.id));
        await syncRecipeHerbs(tx, match.id, ingredients);
        await syncEntityTags(tx, 'alchemy_recipe', match.id, rec.tags);
        await recordRev(
          'alchemy_recipe',
          match.id,
          rec.code,
          rec.name,
          versionId,
          rec.version,
          true,
          match.effectNl,
          rec.effectNl,
          {
            titleNl: match.name,
            titleEn: match.name,
            contentNl: match.effectNl,
            contentEn: match.effectEn,
            status: match.status,
          }
        );
      }
    }

    // Apply Crafting Materials (always land as Draft)
    for (const mat of incomingMaterials) {
      const match =
        materialById.get(mat.id) ?? materialByKey.get(codeVersionKey(mat.code, mat.version));
      const versionId = await resolveVersionId(tx, mat.version);
      const nextInspirationCost =
        typeof mat.inspirationCost === 'number' &&
        Number.isFinite(mat.inspirationCost) &&
        mat.inspirationCost >= 0
          ? mat.inspirationCost
          : 0;
      const nextImbueCap = Math.max(0, Math.floor(mat.imbueCap || 0));
      const nextSkillId = mat.skillId ?? getCraftingSkillId(mat.requiredSkill) ?? null;
      if (!match) {
        await tx
          .insert(craftingMaterialsTable)
          .values({
            id: mat.id,
            code: mat.code,
            name: mat.name,
            rarity: mat.rarity ?? null,
            inspirationCost: nextInspirationCost,
            imbueCap: nextImbueCap,
            requiredSkill: mat.requiredSkill,
            skillId: nextSkillId,
            notesNl: mat.notesNl,
            notesEn: mat.notesEn,
            categorySlug: mat.category,
            versionId,
            sectionRef: mat.sectionRef ?? null,
            status: 'Draft',
            sortOrder: mat.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncEntityTags(tx, 'crafting_material', mat.id, mat.tags);
        await recordRev(
          'crafting_material',
          mat.id,
          mat.code,
          mat.name,
          versionId,
          mat.version,
          false,
          null,
          mat.notesNl,
          null
        );
      } else if (mode === 'upsert') {
        await tx
          .update(craftingMaterialsTable)
          .set({
            code: mat.code,
            name: mat.name,
            rarity: mat.rarity ?? null,
            inspirationCost: nextInspirationCost,
            imbueCap: nextImbueCap,
            requiredSkill: mat.requiredSkill,
            skillId: nextSkillId,
            notesNl: mat.notesNl,
            notesEn: mat.notesEn,
            categorySlug: mat.category,
            versionId,
            sectionRef: mat.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: mat.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(craftingMaterialsTable.id, match.id));
        await syncEntityTags(tx, 'crafting_material', match.id, mat.tags);
        await recordRev(
          'crafting_material',
          match.id,
          mat.code,
          mat.name,
          versionId,
          mat.version,
          true,
          match.notesNl,
          mat.notesNl,
          {
            titleNl: match.name,
            titleEn: match.name,
            contentNl: match.notesNl,
            contentEn: match.notesEn,
            status: match.status,
          }
        );
      }
    }

    // Apply Crafting Recipes (always land as Draft)
    for (const cr of incomingCraftingRecipes) {
      const match =
        craftingRecipeById.get(cr.id) ??
        craftingRecipeByKey.get(codeVersionKey(cr.code, cr.version));
      const versionId = await resolveVersionId(tx, cr.version);
      const nextSkillId = cr.skillId || getCraftingSkillId(cr.requiredSkill) || '';
      const requirements = cr.materials.map((mat) => ({
        materialName: mat.materialName,
        quantity: Math.max(1, Math.floor(mat.quantity || 1)),
        quantityExpr: mat.quantityExpr ?? null,
        materialId: mat.materialId ?? null,
      }));
      if (!match) {
        await tx
          .insert(craftingRecipesTable)
          .values({
            id: cr.id,
            code: cr.code,
            name: cr.name,
            requiredSkill: cr.requiredSkill,
            skillId: nextSkillId,
            cost: cr.cost,
            effectNl: cr.effectNl,
            effectEn: cr.effectEn,
            categorySlug: cr.category,
            versionId,
            sectionRef: cr.sectionRef ?? null,
            status: 'Draft',
            sortOrder: cr.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncCraftingRecipeMaterials(tx, cr.id, requirements);
        await syncEntityTags(tx, 'crafting_recipe', cr.id, cr.tags);
        await recordRev(
          'crafting_recipe',
          cr.id,
          cr.code,
          cr.name,
          versionId,
          cr.version,
          false,
          null,
          cr.effectNl,
          null
        );
      } else if (mode === 'upsert') {
        await tx
          .update(craftingRecipesTable)
          .set({
            code: cr.code,
            name: cr.name,
            requiredSkill: cr.requiredSkill,
            skillId: nextSkillId,
            cost: cr.cost,
            effectNl: cr.effectNl,
            effectEn: cr.effectEn,
            categorySlug: cr.category,
            versionId,
            sectionRef: cr.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: cr.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(craftingRecipesTable.id, match.id));
        await syncCraftingRecipeMaterials(tx, match.id, requirements);
        await syncEntityTags(tx, 'crafting_recipe', match.id, cr.tags);
        await recordRev(
          'crafting_recipe',
          match.id,
          cr.code,
          cr.name,
          versionId,
          cr.version,
          true,
          match.effectNl,
          cr.effectNl,
          {
            titleNl: match.name,
            titleEn: match.name,
            contentNl: match.effectNl,
            contentEn: match.effectEn,
            status: match.status,
          }
        );
      }
    }
  });

  return summary;
}

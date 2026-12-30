import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  ALL_PERMISSIONS,
  ALL_RULE_CATEGORIES,
  ALL_RULE_STATUSES,
  RULES_SUBCATEGORY_OPTIONS,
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
  ImbueSnapshot,
  ImbueType,
  LandSnapshot,
  PeopleSnapshot,
  Permission,
  RoleDefinition,
  RuleCategory,
  RuleStatus,
  RulesetChangelog,
  RulesetItem,
  RulesetVersion,
  SkillSnapshot,
  DefinitionPageSnapshot,
  SpellDefinitionSnapshot,
  SpellTechniqueSnapshot,
  ContentBlockSnapshot,
  ContentPageSnapshot,
  SubcategoryAccessRule,
  User,
  normalizeAllowedRoles,
} from '../../src/types.js';
import {
  DomainEntityType,
  alchemyRecipesTable,
  combatCallsTable,
  contentBlocksTable,
  contentPagesTable,
  craftingMaterialsTable,
  craftingRecipesTable,
  gameSignalsTable,
  herbsTable,
  imbuesTable,
  importBatchesTable,
  itemRevisionsTable,
  landsTable,
  peoplesTable,
  roleDefinitionsTable,
  rulesTable,
  rulesetChangelogsTable,
  rulesetVersionsTable,
  skillsTable,
  definitionPagesTable,
  spellDefinitionsTable,
  spellTechniquesTable,
  subcategoryAccessRulesTable,
} from '../../src/db/schema.js';
import {
  inferEntityType,
} from '../../src/data/callsSignalsSeed.js';
import { ALCHEMY_SKILL_NAMES } from '../../src/data/alchemyRecipesSeed.js';
import {
  SkillCategoryType,
  SkillLevel,
  getAlchemySkillId,
  getCraftingSkillId,
  splitSkillName,
} from '../../src/data/skills.js';
import type { SpellDefinitionGroup } from '../../src/data/spellTypes.js';
import {
  AbilityKind,
  AbilityLevel,
  AbilityTier,
  inferSpellTechniqueKind,
  inferSpellTechniqueTier,
} from '../../src/data/spellTechniquesSeed.js';
import {
  ContentBlockType,
  inferContentBlockPageSlug,
  inferContentBlockType,
} from '../../src/data/contentPagesSeed.js';
import {
  definitionGroupToPageSlug,
  inferDefinitionPageSlug,
  pageSlugToDefinitionGroup,
  resolveDefinitionCategorySlug,
} from '../../src/data/definitionPagesSeed.js';
import type { CodexDatabase } from '../db/client.js';
import {
  formatDateOnly,
  loadDomainCatalog,
  loadSubcategoryAccessRules,
  parseCallMetaFromText,
  parseCraftingRecipeMetaFromText,
  parseHerbMetaFromText,
  parseImbueMetaFromText,
  parseLandMetaFromText,
  parseMaterialMetaFromText,
  parsePeopleMetaFromText,
  parseRecipeMetaFromText,
  parseSignalMetaFromText,
  parseSkillMetaFromText,
  parseSpellDefinitionMetaFromText,
  parseSpellTechniqueMetaFromText,
  resolveVersionId,
  syncCraftingRecipeMaterials,
  syncEntityTags,
  syncLandProduces,
  syncRecipeHerbs,
  syncSkillPrerequisites,
  syncSpellTechniqueTypes,
} from '../db/entities.js';

const MAX_ITEMS = 5000;
const MAX_META_ROWS = 250;
const VALID_SUBCATEGORY_KEYS = new Set(RULES_SUBCATEGORY_OPTIONS.map((o) => o.key));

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
  const [roleRows, versionRows, changelogRows, subcategoryAccessRules, catalog] = await Promise.all([
    db.select().from(roleDefinitionsTable),
    db.select().from(rulesetVersionsTable),
    db.select().from(rulesetChangelogsTable),
    loadSubcategoryAccessRules(db),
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

  const skills: SkillSnapshot[] = catalog.rawSkills
    .filter((s) => filterStatus(s.status))
    .map((s) => ({
      id: s.id,
      code: s.code,
      skillCategory: s.skillType,
      skillCategoryNl: s.skillCategoryNl,
      skillCategoryEn: s.skillCategoryEn,
      baseNameNl: s.baseNameNl,
      baseNameEn: s.baseNameEn,
      skillLevel: s.skillLevel ?? null,
      nameSuffixNl: s.nameSuffixNl,
      nameSuffixEn: s.nameSuffixEn,
      nameNl: s.nameNl,
      nameEn: s.nameEn,
      costPoints: s.costPoints,
      prerequisiteSkillIds: catalog.skillPrereqsById.get(s.id) ?? [],
      requirementsNl: s.requirementsNl,
      requirementsEn: s.requirementsEn,
      descriptionNl: s.descriptionNl,
      descriptionEn: s.descriptionEn,
      category: s.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(s.versionId) ?? s.versionId,
      sectionRef: s.sectionRef ?? undefined,
      status: s.status,
      sortOrder: s.sortOrder,
      tags: catalog.tagsByEntity.get(`skill::${s.id}`) ?? [],
    }));

  const definitionPages: DefinitionPageSnapshot[] = catalog.rawDefinitionPages.map((p) => ({
    slug: p.slug,
    definitionGroup: p.definitionGroup,
    category: p.categorySlug as RuleCategory,
    titleNl: p.titleNl,
    titleEn: p.titleEn || p.titleNl,
    subtitleNl: p.subtitleNl,
    subtitleEn: p.subtitleEn,
    codePrefix: p.codePrefix,
    sortOrder: p.sortOrder,
  }));

  const spellDefinitions: SpellDefinitionSnapshot[] = catalog.rawSpellDefinitions
    .filter((d) => filterStatus(d.status))
    .map((d) => ({
      id: d.id,
      code: d.code,
      pageSlug:
        d.pageSlug ||
        inferDefinitionPageSlug(d.code, d.sectionRef ?? undefined, d.definitionGroup),
      definitionGroup: d.definitionGroup,
      name: d.name,
      nameEn: d.nameEn || undefined,
      ruleCategory: d.ruleCategory,
      summaryNl: d.summaryNl,
      summaryEn: d.summaryEn,
      descriptionNl: d.descriptionNl,
      descriptionEn: d.descriptionEn,
      category: d.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(d.versionId) ?? d.versionId,
      sectionRef: d.sectionRef ?? undefined,
      status: d.status,
      sortOrder: d.sortOrder,
      tags: catalog.tagsByEntity.get(`spell_definition::${d.id}`) ?? [],
    }));

  const spellTechniques: SpellTechniqueSnapshot[] = catalog.rawSpellTechniques
    .filter((st) => filterStatus(st.status))
    .map((st) => ({
      id: st.id,
      code: st.code,
      kind: st.kind,
      tier: st.tier,
      skillId: st.skillId ?? null,
      nameNl: st.nameNl,
      nameEn: st.nameEn,
      level: st.level,
      manaCost: st.manaCost,
      incantationPart1: st.incantationPart1,
      incantationPart2: st.incantationPart2,
      descriptionNl: st.descriptionNl,
      descriptionEn: st.descriptionEn,
      spellTypes: catalog.spellTechniqueTypesById.get(st.id) ?? [],
      rangeDefId: st.rangeDefId ?? null,
      rangeNl: st.rangeNl,
      rangeEn: st.rangeEn,
      durationDefId: st.durationDefId ?? null,
      durationNl: st.durationNl,
      durationEn: st.durationEn,
      category: st.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(st.versionId) ?? st.versionId,
      sectionRef: st.sectionRef ?? undefined,
      status: st.status,
      sortOrder: st.sortOrder,
      tags: catalog.tagsByEntity.get(`spell_technique::${st.id}`) ?? [],
    }));

  const contentPages: ContentPageSnapshot[] = catalog.rawContentPages.map((p) => ({
    slug: p.slug,
    category: p.categorySlug as RuleCategory,
    titleNl: p.titleNl,
    titleEn: p.titleEn || p.titleNl,
    subtitleNl: p.subtitleNl,
    subtitleEn: p.subtitleEn,
    codePrefix: p.codePrefix,
    sortOrder: p.sortOrder,
  }));

  const contentBlocks: ContentBlockSnapshot[] = catalog.rawContentBlocks
    .filter((b) => filterStatus(b.status))
    .map((b) => ({
      id: b.id,
      pageSlug: b.pageSlug,
      code: b.code,
      blockType: b.blockType,
      titleNl: b.titleNl,
      titleEn: b.titleEn || b.titleNl,
      contentNl: b.contentNl,
      contentEn: b.contentEn,
      category: b.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(b.versionId) ?? b.versionId,
      sectionRef: b.sectionRef ?? undefined,
      status: b.status,
      sortOrder: b.sortOrder,
      insertAfterCode: b.insertAfterCode,
      tags: catalog.tagsByEntity.get(`content_block::${b.id}`) ?? [],
    }));

  const imbues: ImbueSnapshot[] = catalog.rawImbues
    .filter((i) => filterStatus(i.status))
    .map((i) => ({
      id: i.id,
      code: i.code,
      isCustom: i.isCustom,
      name: i.name,
      nameEn: i.nameEn,
      imbueType: i.imbueType,
      costText: i.costText,
      effectNl: i.effectNl,
      effectEn: i.effectEn,
      requirementsNl: i.requirementsNl,
      requirementsEn: i.requirementsEn,
      callId: i.callId ?? null,
      categoryGroupDefId: i.categoryGroupDefId ?? null,
      category: i.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(i.versionId) ?? i.versionId,
      sectionRef: i.sectionRef ?? undefined,
      status: i.status,
      sortOrder: i.sortOrder,
      tags: catalog.tagsByEntity.get(`imbue::${i.id}`) ?? [],
    }));

  const lands: LandSnapshot[] = catalog.rawLands
    .filter((l) => filterStatus(l.status))
    .map((l) => ({
      id: l.id,
      code: l.code,
      name: l.name,
      realm: l.realm,
      rulerTitle: l.rulerTitle,
      ownerBenefit: l.ownerBenefit,
      repBenefit: l.repBenefit,
      produces: catalog.landProducesById.get(l.id) ?? [],
      armyStrength: l.armyStrength,
      specialNotes: l.specialNotes,
      category: l.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(l.versionId) ?? l.versionId,
      sectionRef: l.sectionRef ?? undefined,
      status: l.status,
      sortOrder: l.sortOrder,
      tags: catalog.tagsByEntity.get(`land::${l.id}`) ?? [],
    }));

  const peoples: PeopleSnapshot[] = catalog.rawPeoples
    .filter((p) => filterStatus(p.status))
    .map((p) => ({
      id: p.id,
      code: p.code,
      name: p.name,
      homeland: p.homeland,
      primaryProduce: p.primaryProduce,
      traits: p.traits,
      category: p.categorySlug as RuleCategory,
      version: catalog.versionLabelById.get(p.versionId) ?? p.versionId,
      sectionRef: p.sectionRef ?? undefined,
      status: p.status,
      sortOrder: p.sortOrder,
      tags: catalog.tagsByEntity.get(`people::${p.id}`) ?? [],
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
      skills,
      definitionPages,
      spellDefinitions,
      spellTechniques,
      contentPages,
      contentBlocks,
      imbues,
      lands,
      peoples,
      subcategoryAccessRules,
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
  const rawSkills = Array.isArray(data['skills']) ? data['skills'] : [];
  const rawDefinitionPages = Array.isArray(data['definitionPages']) ? data['definitionPages'] : [];
  const rawSpellDefinitions = Array.isArray(data['definitions'])
    ? data['definitions']
    : Array.isArray(data['spellDefinitions'])
    ? data['spellDefinitions']
    : [];
  const rawSpellTechniques = Array.isArray(data['spellTechniques']) ? data['spellTechniques'] : [];
  const rawContentPages = Array.isArray(data['contentPages']) ? data['contentPages'] : [];
  const rawContentBlocks = Array.isArray(data['contentBlocks']) ? data['contentBlocks'] : [];
  const rawImbues = Array.isArray(data['imbues']) ? data['imbues'] : [];
  const rawLands = Array.isArray(data['lands']) ? data['lands'] : [];
  const rawPeoples = Array.isArray(data['peoples']) ? data['peoples'] : [];
  const hasSubcategoryAccessField = Array.isArray(data['subcategoryAccessRules']);
  const rawSubcategoryAccessRules = hasSubcategoryAccessField
    ? (data['subcategoryAccessRules'] as unknown[])
    : [];

  if (
    rawRoles.length > MAX_META_ROWS ||
    rawVersions.length > MAX_META_ROWS ||
    rawChangelogs.length > MAX_META_ROWS ||
    rawContentPages.length > MAX_META_ROWS ||
    rawSubcategoryAccessRules.length > MAX_META_ROWS ||
    rawItems.length +
      rawCalls.length +
      rawSignals.length +
      rawHerbs.length +
      rawRecipes.length +
      rawMaterials.length +
      rawCraftingRecipes.length +
      rawSkills.length +
      rawSpellDefinitions.length +
      rawSpellTechniques.length +
      rawContentBlocks.length +
      rawImbues.length +
      rawLands.length +
      rawPeoples.length >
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

  const skills: SkillSnapshot[] = [];
  for (const entry of rawSkills) {
    if (!entry || typeof entry !== 'object') continue;
    const s = entry as Record<string, unknown>;
    const id = asNonEmptyString(s['id']);
    const code = asNonEmptyString(s['code']);
    const nameNl = asNonEmptyString(s['nameNl']);
    const nameEn = asNonEmptyString(s['nameEn'], nameNl) || nameNl;
    const category = (s['category'] ?? 'Vaardigheden') as RuleCategory;
    if (!id || !code || !nameNl || !ALL_RULE_CATEGORIES.includes(category)) continue;
    const skillCategory: SkillCategoryType =
      s['skillCategory'] === 'extra' ? 'extra' : 'basic';
    const rawLevel = s['skillLevel'];
    const skillLevel: SkillLevel | null =
      rawLevel === 'A' || rawLevel === 'B' || rawLevel === 'C' || rawLevel === 'D'
        ? rawLevel
        : null;
    const splitNl = splitSkillName(nameNl);
    const splitEn = splitSkillName(nameEn);
    const costRaw = s['costPoints'];
    const costPoints =
      typeof costRaw === 'number' && Number.isFinite(costRaw) && costRaw >= 0
        ? Math.floor(costRaw)
        : 1;
    skills.push({
      id,
      code,
      skillCategory,
      skillCategoryNl: asNonEmptyString(s['skillCategoryNl'], 'Kennis & Algemeen'),
      skillCategoryEn: asNonEmptyString(s['skillCategoryEn'], 'Knowledge & General'),
      baseNameNl: asNonEmptyString(s['baseNameNl'], splitNl.baseName || nameNl),
      baseNameEn: asNonEmptyString(s['baseNameEn'], splitEn.baseName || nameEn),
      skillLevel,
      nameSuffixNl: asNonEmptyString(s['nameSuffixNl'], splitNl.suffix),
      nameSuffixEn: asNonEmptyString(s['nameSuffixEn'], splitEn.suffix),
      nameNl,
      nameEn,
      costPoints,
      prerequisiteSkillIds: asStringArray(s['prerequisiteSkillIds']),
      requirementsNl: asNonEmptyString(s['requirementsNl'], 'Geen vereisten'),
      requirementsEn: asNonEmptyString(s['requirementsEn'], 'No requirements'),
      descriptionNl: typeof s['descriptionNl'] === 'string' ? s['descriptionNl'] : '',
      descriptionEn: typeof s['descriptionEn'] === 'string' ? s['descriptionEn'] : '',
      category,
      version: asNonEmptyString(s['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(s['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(s['status'] as RuleStatus)
        ? (s['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof s['sortOrder'] === 'number' && Number.isFinite(s['sortOrder']) ? s['sortOrder'] : 0,
      tags: asStringArray(s['tags']),
    });
  }

  const definitionPages: DefinitionPageSnapshot[] = [];
  for (const entry of rawDefinitionPages) {
    if (!entry || typeof entry !== 'object') continue;
    const p = entry as Record<string, unknown>;
    const slug = asNonEmptyString(p['slug']).toLowerCase();
    const titleNl = asNonEmptyString(p['titleNl']);
    const category = (p['category'] ?? 'Spelregels') as RuleCategory;
    if (!slug || !titleNl || !ALL_RULE_CATEGORIES.includes(category)) continue;
    const definitionGroup =
      asNonEmptyString(p['definitionGroup']).toLowerCase() || pageSlugToDefinitionGroup(slug);
    definitionPages.push({
      slug,
      definitionGroup,
      category,
      titleNl,
      titleEn: asNonEmptyString(p['titleEn']) || titleNl,
      subtitleNl: typeof p['subtitleNl'] === 'string' ? p['subtitleNl'] : '',
      subtitleEn: typeof p['subtitleEn'] === 'string' ? p['subtitleEn'] : '',
      codePrefix: asNonEmptyString(p['codePrefix'], 'VA-DEF') || 'VA-DEF',
      sortOrder:
        typeof p['sortOrder'] === 'number' && Number.isFinite(p['sortOrder']) ? p['sortOrder'] : 0,
    });
  }

  const spellDefinitions: SpellDefinitionSnapshot[] = [];
  for (const entry of rawSpellDefinitions) {
    if (!entry || typeof entry !== 'object') continue;
    const d = entry as Record<string, unknown>;
    const id = asNonEmptyString(d['id']);
    const code = asNonEmptyString(d['code']);
    const name = asNonEmptyString(d['name']);
    const dgRaw = asNonEmptyString(d['definitionGroup']);
    const definitionGroup: SpellDefinitionGroup = dgRaw || 'spell_definition';
    const category = (d['category'] ??
      resolveDefinitionCategorySlug(definitionGroup)) as RuleCategory;
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    const pageSlug =
      asNonEmptyString(d['pageSlug']).toLowerCase() ||
      inferDefinitionPageSlug(code, asNonEmptyString(d['sectionRef']), definitionGroup);
    spellDefinitions.push({
      id,
      code,
      pageSlug,
      definitionGroup,
      name,
      nameEn: asNonEmptyString(d['nameEn']) || undefined,
      ruleCategory: asNonEmptyString(d['ruleCategory'], 'General'),
      summaryNl: typeof d['summaryNl'] === 'string' ? d['summaryNl'] : '',
      summaryEn: typeof d['summaryEn'] === 'string' ? d['summaryEn'] : '',
      descriptionNl: typeof d['descriptionNl'] === 'string' ? d['descriptionNl'] : '',
      descriptionEn: typeof d['descriptionEn'] === 'string' ? d['descriptionEn'] : '',
      category,
      version: asNonEmptyString(d['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(d['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(d['status'] as RuleStatus)
        ? (d['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof d['sortOrder'] === 'number' && Number.isFinite(d['sortOrder']) ? d['sortOrder'] : 0,
      tags: asStringArray(d['tags']),
    });
  }

  const spellTechniques: SpellTechniqueSnapshot[] = [];
  for (const entry of rawSpellTechniques) {
    if (!entry || typeof entry !== 'object') continue;
    const st = entry as Record<string, unknown>;
    const id = asNonEmptyString(st['id']);
    const code = asNonEmptyString(st['code']);
    const nameNl = asNonEmptyString(st['nameNl']);
    const category = (st['category'] ?? 'Spreuken & Technieken') as RuleCategory;
    if (!id || !code || !nameNl || !ALL_RULE_CATEGORIES.includes(category)) continue;
    const kindRaw = st['kind'];
    const kind: AbilityKind =
      kindRaw === 'spells' || kindRaw === 'techniques'
        ? kindRaw
        : inferSpellTechniqueKind(code, asNonEmptyString(st['sectionRef']));
    const lvlRaw = typeof st['level'] === 'number' && Number.isFinite(st['level']) ? Math.round(st['level']) : 1;
    const level: AbilityLevel = (lvlRaw >= 1 && lvlRaw <= 4 ? lvlRaw : 1) as AbilityLevel;
    const tierRaw = st['tier'];
    const tags = asStringArray(st['tags']);
    const tier: AbilityTier =
      tierRaw === 'basic' || tierRaw === 'extra'
        ? tierRaw
        : inferSpellTechniqueTier(asNonEmptyString(st['sectionRef']), tags, level);
    const manaRaw =
      typeof st['manaCost'] === 'number' && Number.isFinite(st['manaCost']) && st['manaCost'] >= 0
        ? Math.floor(st['manaCost'])
        : level === 4
        ? 5
        : level;
    spellTechniques.push({
      id,
      code,
      kind,
      tier,
      skillId: asNonEmptyString(st['skillId']) || null,
      nameNl,
      nameEn: asNonEmptyString(st['nameEn']) || nameNl,
      level,
      manaCost: manaRaw,
      incantationPart1: typeof st['incantationPart1'] === 'string' ? st['incantationPart1'] : '',
      incantationPart2: typeof st['incantationPart2'] === 'string' ? st['incantationPart2'] : '',
      descriptionNl: typeof st['descriptionNl'] === 'string' ? st['descriptionNl'] : '',
      descriptionEn: typeof st['descriptionEn'] === 'string' ? st['descriptionEn'] : '',
      spellTypes: asStringArray(st['spellTypes']),
      rangeDefId: asNonEmptyString(st['rangeDefId']) || null,
      rangeNl: typeof st['rangeNl'] === 'string' ? st['rangeNl'] : '',
      rangeEn: typeof st['rangeEn'] === 'string' ? st['rangeEn'] : '',
      durationDefId: asNonEmptyString(st['durationDefId']) || null,
      durationNl: typeof st['durationNl'] === 'string' ? st['durationNl'] : '',
      durationEn: typeof st['durationEn'] === 'string' ? st['durationEn'] : '',
      category,
      version: asNonEmptyString(st['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(st['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(st['status'] as RuleStatus)
        ? (st['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof st['sortOrder'] === 'number' && Number.isFinite(st['sortOrder']) ? st['sortOrder'] : 0,
      tags,
    });
  }

  const contentPages: ContentPageSnapshot[] = [];
  for (const entry of rawContentPages) {
    if (!entry || typeof entry !== 'object') continue;
    const p = entry as Record<string, unknown>;
    const slug = asNonEmptyString(p['slug']).toLowerCase();
    const titleNl = asNonEmptyString(p['titleNl']);
    const category = (p['category'] ?? 'Vaardigheden') as RuleCategory;
    if (!slug || !titleNl || !ALL_RULE_CATEGORIES.includes(category)) continue;
    contentPages.push({
      slug,
      category,
      titleNl,
      titleEn: asNonEmptyString(p['titleEn']) || titleNl,
      subtitleNl: typeof p['subtitleNl'] === 'string' ? p['subtitleNl'] : '',
      subtitleEn: typeof p['subtitleEn'] === 'string' ? p['subtitleEn'] : '',
      codePrefix: asNonEmptyString(p['codePrefix'], 'VA-DOC') || 'VA-DOC',
      sortOrder:
        typeof p['sortOrder'] === 'number' && Number.isFinite(p['sortOrder']) ? p['sortOrder'] : 0,
    });
  }

  const contentBlocks: ContentBlockSnapshot[] = [];
  for (const entry of rawContentBlocks) {
    if (!entry || typeof entry !== 'object') continue;
    const b = entry as Record<string, unknown>;
    const id = asNonEmptyString(b['id']);
    const code = asNonEmptyString(b['code']);
    const titleNl = asNonEmptyString(b['titleNl']);
    const category = (b['category'] ?? 'Vaardigheden') as RuleCategory;
    if (!id || !code || !titleNl || !ALL_RULE_CATEGORIES.includes(category)) continue;
    const tags = asStringArray(b['tags']);
    const pageSlug =
      asNonEmptyString(b['pageSlug']).toLowerCase() ||
      inferContentBlockPageSlug(code, tags, asNonEmptyString(b['sectionRef']));
    const rawType = b['blockType'];
    const blockType: ContentBlockType =
      rawType === 'header' ||
      rawType === 'paragraph' ||
      rawType === 'callout' ||
      rawType === 'note' ||
      rawType === 'list'
        ? rawType
        : inferContentBlockType(code, tags);
    contentBlocks.push({
      id,
      pageSlug,
      code,
      blockType,
      titleNl,
      titleEn: asNonEmptyString(b['titleEn']) || titleNl,
      contentNl: typeof b['contentNl'] === 'string' ? b['contentNl'] : '',
      contentEn: typeof b['contentEn'] === 'string' ? b['contentEn'] : '',
      category,
      version: asNonEmptyString(b['version'], 'V07-Draft') || 'V07-Draft',
      sectionRef: asNonEmptyString(b['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(b['status'] as RuleStatus)
        ? (b['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof b['sortOrder'] === 'number' && Number.isFinite(b['sortOrder']) ? b['sortOrder'] : 0,
      insertAfterCode: asNonEmptyString(b['insertAfterCode']) || null,
      tags,
    });
  }

  const imbues: ImbueSnapshot[] = [];
  for (const entry of rawImbues) {
    if (!entry || typeof entry !== 'object') continue;
    const i = entry as Record<string, unknown>;
    const id = asNonEmptyString(i['id']);
    const code = asNonEmptyString(i['code']);
    const name = asNonEmptyString(i['name']);
    const category = (i['category'] ?? 'Ambacht & Imbues') as RuleCategory;
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    const typeRaw = i['imbueType'];
    const imbueType: ImbueType =
      typeRaw === 'Rune' || typeRaw === 'Glyph' || typeRaw === 'Both' ? typeRaw : 'Both';
    imbues.push({
      id,
      code,
      isCustom: Boolean(i['isCustom']),
      name,
      nameEn: asNonEmptyString(i['nameEn'], name) || name,
      imbueType,
      costText: asNonEmptyString(i['costText'], '0'),
      effectNl: typeof i['effectNl'] === 'string' ? i['effectNl'] : '',
      effectEn: typeof i['effectEn'] === 'string' ? i['effectEn'] : '',
      requirementsNl: typeof i['requirementsNl'] === 'string' ? i['requirementsNl'] : '',
      requirementsEn: typeof i['requirementsEn'] === 'string' ? i['requirementsEn'] : '',
      callId: asNonEmptyString(i['callId']) || null,
      categoryGroupDefId: asNonEmptyString(i['categoryGroupDefId']) || null,
      category,
      version: asNonEmptyString(i['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(i['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(i['status'] as RuleStatus)
        ? (i['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof i['sortOrder'] === 'number' && Number.isFinite(i['sortOrder']) ? i['sortOrder'] : 0,
      tags: asStringArray(i['tags']),
    });
  }

  const lands: LandSnapshot[] = [];
  for (const entry of rawLands) {
    if (!entry || typeof entry !== 'object') continue;
    const l = entry as Record<string, unknown>;
    const id = asNonEmptyString(l['id']);
    const code = asNonEmptyString(l['code']);
    const name = asNonEmptyString(l['name']);
    const category = (l['category'] ?? 'Landerijen & Legers') as RuleCategory;
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    lands.push({
      id,
      code,
      name,
      realm: asNonEmptyString(l['realm']),
      rulerTitle: asNonEmptyString(l['rulerTitle']),
      ownerBenefit: typeof l['ownerBenefit'] === 'string' ? l['ownerBenefit'] : '',
      repBenefit: typeof l['repBenefit'] === 'string' ? l['repBenefit'] : '',
      produces: asStringArray(l['produces']),
      armyStrength: asNonEmptyString(l['armyStrength']),
      specialNotes: typeof l['specialNotes'] === 'string' ? l['specialNotes'] : '',
      category,
      version: asNonEmptyString(l['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(l['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(l['status'] as RuleStatus)
        ? (l['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof l['sortOrder'] === 'number' && Number.isFinite(l['sortOrder']) ? l['sortOrder'] : 0,
      tags: asStringArray(l['tags']),
    });
  }

  const peoples: PeopleSnapshot[] = [];
  for (const entry of rawPeoples) {
    if (!entry || typeof entry !== 'object') continue;
    const p = entry as Record<string, unknown>;
    const id = asNonEmptyString(p['id']);
    const code = asNonEmptyString(p['code']);
    const name = asNonEmptyString(p['name']);
    const category = (p['category'] ?? 'Landerijen & Legers') as RuleCategory;
    if (!id || !code || !name || !ALL_RULE_CATEGORIES.includes(category)) continue;
    peoples.push({
      id,
      code,
      name,
      homeland: asNonEmptyString(p['homeland']),
      primaryProduce: asNonEmptyString(p['primaryProduce']),
      traits: typeof p['traits'] === 'string' ? p['traits'] : '',
      category,
      version: asNonEmptyString(p['version'], 'V06') || 'V06',
      sectionRef: asNonEmptyString(p['sectionRef']) || undefined,
      status: ALL_RULE_STATUSES.includes(p['status'] as RuleStatus)
        ? (p['status'] as RuleStatus)
        : 'Draft',
      sortOrder:
        typeof p['sortOrder'] === 'number' && Number.isFinite(p['sortOrder']) ? p['sortOrder'] : 0,
      tags: asStringArray(p['tags']),
    });
  }

  const subcategoryAccessByKey = new Map<string, SubcategoryAccessRule>();
  for (const entry of rawSubcategoryAccessRules) {
    if (!entry || typeof entry !== 'object') continue;
    const rule = entry as Record<string, unknown>;
    const subcategoryKey = asNonEmptyString(rule['subcategoryKey']);
    if (!subcategoryKey || !VALID_SUBCATEGORY_KEYS.has(subcategoryKey)) continue;
    subcategoryAccessByKey.set(subcategoryKey, {
      subcategoryKey,
      allowedRoles: normalizeAllowedRoles(asStringArray(rule['allowedRoles'])),
      updatedByName: asNonEmptyString(rule['updatedByName'], 'Canon Snapshot'),
      updatedAt: asNonEmptyString(rule['updatedAt'], new Date().toISOString()),
    });
  }
  const subcategoryAccessRules = Array.from(subcategoryAccessByKey.values());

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
        ...(skills.length > 0 ? { skills } : {}),
        ...(definitionPages.length > 0 ? { definitionPages } : {}),
        ...(spellDefinitions.length > 0 ? { spellDefinitions } : {}),
        ...(spellTechniques.length > 0 ? { spellTechniques } : {}),
        ...(contentPages.length > 0 ? { contentPages } : {}),
        ...(contentBlocks.length > 0 ? { contentBlocks } : {}),
        ...(imbues.length > 0 ? { imbues } : {}),
        ...(lands.length > 0 ? { lands } : {}),
        ...(peoples.length > 0 ? { peoples } : {}),
        ...(hasSubcategoryAccessField ? { subcategoryAccessRules } : {}),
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

  const [existingRoles, existingVersions, existingChangelogs, existingAccessRules, catalog] =
    await Promise.all([
      db.select().from(roleDefinitionsTable),
      db.select().from(rulesetVersionsTable),
      db.select().from(rulesetChangelogsTable),
      loadSubcategoryAccessRules(db),
      loadDomainCatalog(db),
    ]);

  const roleByName = new Map(existingRoles.map((r) => [r.name, r]));
  const versionById = new Map(existingVersions.map((v) => [v.id, v]));
  const versionByLabel = new Map(existingVersions.map((v) => [v.version.toLowerCase(), v]));
  const changelogById = new Map(existingChangelogs.map((c) => [c.id, c]));
  const accessRuleByKey = new Map(existingAccessRules.map((r) => [r.subcategoryKey, r]));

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
  const skillById = new Map(catalog.rawSkills.map((s) => [s.id, s]));
  const skillByKey = new Map(
    catalog.rawSkills.map((s) => [
      codeVersionKey(s.code, catalog.versionLabelById.get(s.versionId) ?? s.versionId),
      s,
    ])
  );
  const spellDefById = new Map(catalog.rawSpellDefinitions.map((d) => [d.id, d]));
  const spellDefByKey = new Map(
    catalog.rawSpellDefinitions.map((d) => [
      codeVersionKey(d.code, catalog.versionLabelById.get(d.versionId) ?? d.versionId),
      d,
    ])
  );
  const spellTechById = new Map(catalog.rawSpellTechniques.map((st) => [st.id, st]));
  const spellTechByKey = new Map(
    catalog.rawSpellTechniques.map((st) => [
      codeVersionKey(st.code, catalog.versionLabelById.get(st.versionId) ?? st.versionId),
      st,
    ])
  );
  const contentBlockById = new Map(catalog.rawContentBlocks.map((b) => [b.id, b]));
  const contentBlockByKey = new Map(
    catalog.rawContentBlocks.map((b) => [
      codeVersionKey(b.code, catalog.versionLabelById.get(b.versionId) ?? b.versionId),
      b,
    ])
  );
  const imbueById = new Map(catalog.rawImbues.map((i) => [i.id, i]));
  const imbueByKey = new Map(
    catalog.rawImbues.map((i) => [
      codeVersionKey(i.code, catalog.versionLabelById.get(i.versionId) ?? i.versionId),
      i,
    ])
  );
  const landById = new Map(catalog.rawLands.map((l) => [l.id, l]));
  const landByKey = new Map(
    catalog.rawLands.map((l) => [
      codeVersionKey(l.code, catalog.versionLabelById.get(l.versionId) ?? l.versionId),
      l,
    ])
  );
  const peopleById = new Map(catalog.rawPeoples.map((p) => [p.id, p]));
  const peopleByKey = new Map(
    catalog.rawPeoples.map((p) => [
      codeVersionKey(p.code, catalog.versionLabelById.get(p.versionId) ?? p.versionId),
      p,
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
  const incomingSkills: SkillSnapshot[] = [...(snapshot.data.skills ?? [])];
  const incomingDefinitionPages: DefinitionPageSnapshot[] = [
    ...(snapshot.data.definitionPages ?? []),
  ];
  const incomingSpellDefs: SpellDefinitionSnapshot[] = [
    ...(snapshot.data.definitions ?? []),
    ...(snapshot.data.spellDefinitions ?? []),
  ];
  const incomingSpellTechs: SpellTechniqueSnapshot[] = [
    ...(snapshot.data.spellTechniques ?? []),
  ];
  const incomingContentPages: ContentPageSnapshot[] = [
    ...(snapshot.data.contentPages ?? []),
  ];
  const incomingContentBlocks: ContentBlockSnapshot[] = [
    ...(snapshot.data.contentBlocks ?? []),
  ];
  const incomingImbues: ImbueSnapshot[] = [...(snapshot.data.imbues ?? [])];
  const incomingLands: LandSnapshot[] = [...(snapshot.data.lands ?? [])];
  const incomingPeoples: PeopleSnapshot[] = [...(snapshot.data.peoples ?? [])];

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
    } else if (et === 'skill') {
      const parsed = parseSkillMetaFromText(
        item.titleNl,
        item.titleEn,
        item.contentNl,
        item.contentEn,
        item.tags
      );
      incomingSkills.push({
        id: item.id,
        code: item.code,
        skillCategory: parsed.skillType,
        skillCategoryNl: parsed.skillCategoryNl,
        skillCategoryEn: parsed.skillCategoryEn,
        baseNameNl: parsed.baseNameNl,
        baseNameEn: parsed.baseNameEn,
        skillLevel: parsed.skillLevel,
        nameSuffixNl: parsed.nameSuffixNl,
        nameSuffixEn: parsed.nameSuffixEn,
        nameNl: parsed.nameNl,
        nameEn: parsed.nameEn,
        costPoints: parsed.costPoints,
        prerequisiteSkillIds: parsed.prerequisiteSkillIds,
        requirementsNl: parsed.requirementsNl,
        requirementsEn: parsed.requirementsEn,
        descriptionNl: parsed.descriptionNl,
        descriptionEn: parsed.descriptionEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'spell_definition') {
      const parsed = parseSpellDefinitionMetaFromText(
        item.code,
        item.sourceBook,
        item.tags,
        item.titleNl,
        item.titleEn,
        item.contentNl,
        item.contentEn
      );
      incomingSpellDefs.push({
        id: item.id,
        code: item.code,
        definitionGroup: parsed.definitionGroup,
        name: parsed.name,
        nameEn: parsed.nameEn,
        ruleCategory: parsed.ruleCategory,
        summaryNl: parsed.summaryNl,
        summaryEn: parsed.summaryEn,
        descriptionNl: parsed.descriptionNl,
        descriptionEn: parsed.descriptionEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'spell_technique') {
      const parsed = parseSpellTechniqueMetaFromText(
        item.code,
        item.sourceBook,
        item.tags,
        item.titleNl,
        item.titleEn,
        item.contentNl,
        item.contentEn
      );
      incomingSpellTechs.push({
        id: item.id,
        code: item.code,
        kind: parsed.kind,
        tier: parsed.tier,
        skillId: parsed.skillId,
        nameNl: parsed.nameNl,
        nameEn: parsed.nameEn,
        level: parsed.level,
        manaCost: parsed.manaCost,
        incantationPart1: parsed.incantationPart1,
        incantationPart2: parsed.incantationPart2,
        descriptionNl: parsed.descriptionNl,
        descriptionEn: parsed.descriptionEn,
        spellTypes: parsed.spellTypes,
        rangeDefId: parsed.rangeDefId,
        rangeNl: parsed.rangeNl,
        rangeEn: parsed.rangeEn,
        durationDefId: parsed.durationDefId,
        durationNl: parsed.durationNl,
        durationEn: parsed.durationEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'content_block') {
      const afterTag = item.tags.find((t) => t.startsWith('sp-after:'));
      incomingContentBlocks.push({
        id: item.id,
        pageSlug: inferContentBlockPageSlug(item.code, item.tags, item.sourceBook),
        code: item.code,
        blockType: inferContentBlockType(item.code, item.tags),
        titleNl: item.titleNl,
        titleEn: item.titleEn || item.titleNl,
        contentNl: item.contentNl,
        contentEn: item.contentEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        insertAfterCode: afterTag ? afterTag.slice('sp-after:'.length).trim() || null : null,
        tags: item.tags,
      });
    } else if (et === 'imbue') {
      const parsed = parseImbueMetaFromText(
        item.code,
        item.tags,
        item.titleNl,
        item.titleEn,
        item.contentNl,
        item.contentEn
      );
      incomingImbues.push({
        id: item.id,
        code: item.code,
        isCustom: parsed.isCustom,
        name: parsed.name,
        nameEn: parsed.nameEn,
        imbueType: parsed.imbueType,
        costText: parsed.costText,
        effectNl: parsed.effectNl,
        effectEn: parsed.effectEn,
        requirementsNl: parsed.requirementsNl,
        requirementsEn: parsed.requirementsEn,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'land') {
      const parsed = parseLandMetaFromText(item.contentNl, item.contentEn);
      incomingLands.push({
        id: item.id,
        code: item.code,
        name: item.titleNl.replace(/^(?:Land|Landerij):\s*/i, '').trim() || item.titleNl,
        realm: parsed.realm,
        rulerTitle: parsed.rulerTitle,
        ownerBenefit: parsed.ownerBenefit,
        repBenefit: parsed.repBenefit,
        produces: parsed.produces,
        armyStrength: parsed.armyStrength,
        specialNotes: parsed.specialNotes,
        category: item.category,
        version: item.version,
        sectionRef: item.sourceBook,
        status: 'Draft',
        sortOrder: 0,
        tags: item.tags,
      });
    } else if (et === 'people') {
      const parsed = parsePeopleMetaFromText(item.contentNl, item.contentEn);
      incomingPeoples.push({
        id: item.id,
        code: item.code,
        name: item.titleNl.replace(/^(?:Volk|People):\s*/i, '').trim() || item.titleNl,
        homeland: parsed.homeland,
        primaryProduce: parsed.primaryProduce,
        traits: parsed.traits,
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
    pageAccessAdded: 0,
    pageAccessUpdated: 0,
    pageAccessSkipped: 0,
  };

  for (const role of snapshot.data.roleDefinitions) {
    if (!roleByName.has(role.name)) summary.rolesAdded += 1;
    else if (mode === 'upsert') summary.rolesUpdated += 1;
    else summary.rolesSkipped += 1;
  }
  const incomingAccessRules = (snapshot.data.subcategoryAccessRules ?? []).filter((r) =>
    VALID_SUBCATEGORY_KEYS.has(r.subcategoryKey)
  );
  for (const rule of incomingAccessRules) {
    if (!accessRuleByKey.has(rule.subcategoryKey)) summary.pageAccessAdded += 1;
    else if (mode === 'upsert') summary.pageAccessUpdated += 1;
    else summary.pageAccessSkipped += 1;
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
  for (const sk of incomingSkills) {
    const match = skillById.get(sk.id) ?? skillByKey.get(codeVersionKey(sk.code, sk.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const sd of incomingSpellDefs) {
    const match =
      spellDefById.get(sd.id) ?? spellDefByKey.get(codeVersionKey(sd.code, sd.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const st of incomingSpellTechs) {
    const match =
      spellTechById.get(st.id) ?? spellTechByKey.get(codeVersionKey(st.code, st.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const cb of incomingContentBlocks) {
    const match =
      contentBlockById.get(cb.id) ??
      contentBlockByKey.get(codeVersionKey(cb.code, cb.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const imb of incomingImbues) {
    const match = imbueById.get(imb.id) ?? imbueByKey.get(codeVersionKey(imb.code, imb.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const lnd of incomingLands) {
    const match = landById.get(lnd.id) ?? landByKey.get(codeVersionKey(lnd.code, lnd.version));
    if (!match) summary.itemsAdded += 1;
    else if (mode === 'upsert') summary.itemsUpdated += 1;
    else summary.itemsSkipped += 1;
  }
  for (const ppl of incomingPeoples) {
    const match = peopleById.get(ppl.id) ?? peopleByKey.get(codeVersionKey(ppl.code, ppl.version));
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

    if (incomingAccessRules.length > 0) {
      const knownRoleNames = new Set<string>([
        ...existingRoles.map((r) => r.name),
        ...snapshot.data.roleDefinitions.map((r) => r.name),
      ]);
      for (const rule of incomingAccessRules) {
        const sanitizedRoles = normalizeAllowedRoles(
          rule.allowedRoles.filter((roleName) => knownRoleNames.has(roleName))
        );
        const match = accessRuleByKey.get(rule.subcategoryKey);
        if (!match) {
          await tx
            .insert(subcategoryAccessRulesTable)
            .values({
              subcategoryKey: rule.subcategoryKey,
              allowedRoles: sanitizedRoles,
              updatedByName: actor.name,
              updatedAt: new Date(),
            })
            .onConflictDoNothing();
        } else if (mode === 'upsert') {
          await tx
            .update(subcategoryAccessRulesTable)
            .set({
              allowedRoles: sanitizedRoles,
              updatedByName: actor.name,
              updatedAt: new Date(),
            })
            .where(eq(subcategoryAccessRulesTable.subcategoryKey, match.subcategoryKey));
        }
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
      entityType: DomainEntityType,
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

    // Apply Skills (always land as Draft; sync prerequisites in a second pass for FK safety)
    const skillPrereqSyncQueue: { id: string; prereqIds: string[]; reqNl: string }[] = [];
    for (const sk of incomingSkills) {
      const match = skillById.get(sk.id) ?? skillByKey.get(codeVersionKey(sk.code, sk.version));
      const versionId = await resolveVersionId(tx, sk.version);
      if (!match) {
        await tx
          .insert(skillsTable)
          .values({
            id: sk.id,
            code: sk.code,
            skillType: sk.skillCategory,
            skillCategoryNl: sk.skillCategoryNl,
            skillCategoryEn: sk.skillCategoryEn,
            baseNameNl: sk.baseNameNl,
            baseNameEn: sk.baseNameEn,
            skillLevel: sk.skillLevel ?? null,
            nameSuffixNl: sk.nameSuffixNl,
            nameSuffixEn: sk.nameSuffixEn,
            nameNl: sk.nameNl,
            nameEn: sk.nameEn,
            costPoints: Math.max(0, Math.floor(sk.costPoints || 0)),
            requirementsNl: sk.requirementsNl,
            requirementsEn: sk.requirementsEn,
            descriptionNl: sk.descriptionNl,
            descriptionEn: sk.descriptionEn,
            categorySlug: sk.category,
            versionId,
            sectionRef: sk.sectionRef ?? null,
            status: 'Draft',
            sortOrder: sk.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        skillPrereqSyncQueue.push({
          id: sk.id,
          prereqIds: sk.prerequisiteSkillIds,
          reqNl: sk.requirementsNl,
        });
        await syncEntityTags(tx, 'skill', sk.id, sk.tags);
        await recordRev('skill', sk.id, sk.code, sk.nameNl, versionId, sk.version, false, null, sk.descriptionNl, null);
      } else if (mode === 'upsert') {
        await tx
          .update(skillsTable)
          .set({
            code: sk.code,
            skillType: sk.skillCategory,
            skillCategoryNl: sk.skillCategoryNl,
            skillCategoryEn: sk.skillCategoryEn,
            baseNameNl: sk.baseNameNl,
            baseNameEn: sk.baseNameEn,
            skillLevel: sk.skillLevel ?? null,
            nameSuffixNl: sk.nameSuffixNl,
            nameSuffixEn: sk.nameSuffixEn,
            nameNl: sk.nameNl,
            nameEn: sk.nameEn,
            costPoints: Math.max(0, Math.floor(sk.costPoints || 0)),
            requirementsNl: sk.requirementsNl,
            requirementsEn: sk.requirementsEn,
            descriptionNl: sk.descriptionNl,
            descriptionEn: sk.descriptionEn,
            categorySlug: sk.category,
            versionId,
            sectionRef: sk.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: sk.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(skillsTable.id, match.id));
        skillPrereqSyncQueue.push({
          id: match.id,
          prereqIds: sk.prerequisiteSkillIds,
          reqNl: sk.requirementsNl,
        });
        await syncEntityTags(tx, 'skill', match.id, sk.tags);
        await recordRev('skill', match.id, sk.code, sk.nameNl, versionId, sk.version, true, match.descriptionNl, sk.descriptionNl, {
          titleNl: match.nameNl,
          titleEn: match.nameEn,
          contentNl: match.descriptionNl,
          contentEn: match.descriptionEn,
          status: match.status,
        });
      }
    }
    for (const q of skillPrereqSyncQueue) {
      await syncSkillPrerequisites(tx, q.id, q.prereqIds, q.reqNl);
    }

    // Apply Definition Pages & Definitions (definitions always land as Draft)
    if (incomingDefinitionPages.length > 0) {
      for (const p of incomingDefinitionPages) {
        const existingPage = (
          await tx
            .select({ slug: definitionPagesTable.slug })
            .from(definitionPagesTable)
            .where(eq(definitionPagesTable.slug, p.slug))
        )[0];
        if (!existingPage) {
          await tx
            .insert(definitionPagesTable)
            .values({
              slug: p.slug,
              definitionGroup: p.definitionGroup,
              categorySlug: p.category,
              titleNl: p.titleNl,
              titleEn: p.titleEn,
              subtitleNl: p.subtitleNl,
              subtitleEn: p.subtitleEn,
              codePrefix: p.codePrefix,
              sortOrder: p.sortOrder,
            })
            .onConflictDoNothing();
        } else if (mode === 'upsert') {
          await tx
            .update(definitionPagesTable)
            .set({
              categorySlug: p.category,
              titleNl: p.titleNl,
              titleEn: p.titleEn,
              subtitleNl: p.subtitleNl,
              subtitleEn: p.subtitleEn,
              codePrefix: p.codePrefix,
              sortOrder: p.sortOrder,
              updatedAt: new Date(),
            })
            .where(eq(definitionPagesTable.slug, p.slug));
        }
      }
    }

    for (const sd of incomingSpellDefs) {
      const match =
        spellDefById.get(sd.id) ?? spellDefByKey.get(codeVersionKey(sd.code, sd.version));
      const versionId = await resolveVersionId(tx, sd.version);
      const pageSlug =
        sd.pageSlug ||
        inferDefinitionPageSlug(sd.code, sd.sectionRef, sd.definitionGroup) ||
        definitionGroupToPageSlug(sd.definitionGroup);
      if (!match) {
        await tx
          .insert(spellDefinitionsTable)
          .values({
            id: sd.id,
            code: sd.code,
            pageSlug,
            definitionGroup: sd.definitionGroup,
            name: sd.name,
            nameEn: sd.nameEn ?? sd.name,
            ruleCategory: sd.ruleCategory,
            summaryNl: sd.summaryNl,
            summaryEn: sd.summaryEn,
            descriptionNl: sd.descriptionNl,
            descriptionEn: sd.descriptionEn,
            categorySlug: sd.category,
            versionId,
            sectionRef: sd.sectionRef ?? null,
            status: 'Draft',
            sortOrder: sd.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncEntityTags(tx, 'spell_definition', sd.id, sd.tags);
        await recordRev(
          'spell_definition',
          sd.id,
          sd.code,
          sd.name,
          versionId,
          sd.version,
          false,
          null,
          sd.descriptionNl,
          null
        );
      } else if (mode === 'upsert') {
        await tx
          .update(spellDefinitionsTable)
          .set({
            code: sd.code,
            pageSlug,
            definitionGroup: sd.definitionGroup,
            name: sd.name,
            nameEn: sd.nameEn ?? sd.name,
            ruleCategory: sd.ruleCategory,
            summaryNl: sd.summaryNl,
            summaryEn: sd.summaryEn,
            descriptionNl: sd.descriptionNl,
            descriptionEn: sd.descriptionEn,
            categorySlug: sd.category,
            versionId,
            sectionRef: sd.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: sd.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(spellDefinitionsTable.id, match.id));
        await syncEntityTags(tx, 'spell_definition', match.id, sd.tags);
        await recordRev(
          'spell_definition',
          match.id,
          sd.code,
          sd.name,
          versionId,
          sd.version,
          true,
          match.descriptionNl,
          sd.descriptionNl,
          {
            titleNl: match.name,
            titleEn: match.nameEn || match.name,
            contentNl: match.descriptionNl,
            contentEn: match.descriptionEn,
            status: match.status,
          }
        );
      }
    }

    // Apply Spell & Technique Entries (always land as Draft)
    if (incomingSpellTechs.length > 0) {
      const [allSkillRows, allDefRows] = await Promise.all([
        tx.select({ id: skillsTable.id }).from(skillsTable),
        tx
          .select({
            id: spellDefinitionsTable.id,
            name: spellDefinitionsTable.name,
            nameEn: spellDefinitionsTable.nameEn,
          })
          .from(spellDefinitionsTable),
      ]);
      const validSkillIds = new Set(allSkillRows.map((s) => s.id));
      const validDefIds = new Set(allDefRows.map((d) => d.id));
      const defIdByName = new Map<string, string>();
      for (const d of allDefRows) {
        defIdByName.set(d.name.trim().toLowerCase(), d.id);
        if (d.nameEn) defIdByName.set(d.nameEn.trim().toLowerCase(), d.id);
      }
      for (const st of incomingSpellTechs) {
        const match =
          spellTechById.get(st.id) ?? spellTechByKey.get(codeVersionKey(st.code, st.version));
        const versionId = await resolveVersionId(tx, st.version);
        const safeSkillId = st.skillId && validSkillIds.has(st.skillId) ? st.skillId : null;
        const resolvedRangeDefId =
          (st.rangeDefId && validDefIds.has(st.rangeDefId) ? st.rangeDefId : null) ??
          (st.rangeNl ? defIdByName.get(st.rangeNl.trim().toLowerCase()) ?? null : null);
        const resolvedDurationDefId =
          (st.durationDefId && validDefIds.has(st.durationDefId) ? st.durationDefId : null) ??
          (st.durationNl ? defIdByName.get(st.durationNl.trim().toLowerCase()) ?? null : null);
        if (!match) {
          await tx
            .insert(spellTechniquesTable)
            .values({
              id: st.id,
              code: st.code,
              kind: st.kind,
              tier: st.tier,
              skillId: safeSkillId,
              nameNl: st.nameNl,
              nameEn: st.nameEn,
              level: st.level,
              manaCost: st.manaCost,
              incantationPart1: st.incantationPart1,
              incantationPart2: st.incantationPart2,
              descriptionNl: st.descriptionNl,
              descriptionEn: st.descriptionEn,
              rangeDefId: resolvedRangeDefId,
              rangeNl: st.rangeNl,
              rangeEn: st.rangeEn,
              durationDefId: resolvedDurationDefId,
              durationNl: st.durationNl,
              durationEn: st.durationEn,
              categorySlug: st.category,
              versionId,
              sectionRef: st.sectionRef ?? null,
              status: 'Draft',
              sortOrder: st.sortOrder,
              importBatchId,
              createdById: actor.id,
              updatedByName: actor.name,
            })
            .onConflictDoNothing();
          await syncSpellTechniqueTypes(tx, st.id, st.spellTypes, defIdByName);
          await syncEntityTags(tx, 'spell_technique', st.id, st.tags);
          await recordRev(
            'spell_technique',
            st.id,
            st.code,
            st.nameNl,
            versionId,
            st.version,
            false,
            null,
            st.descriptionNl,
            null
          );
        } else if (mode === 'upsert') {
          await tx
            .update(spellTechniquesTable)
            .set({
              code: st.code,
              kind: st.kind,
              tier: st.tier,
              skillId: safeSkillId,
              nameNl: st.nameNl,
              nameEn: st.nameEn,
              level: st.level,
              manaCost: st.manaCost,
              incantationPart1: st.incantationPart1,
              incantationPart2: st.incantationPart2,
              descriptionNl: st.descriptionNl,
              descriptionEn: st.descriptionEn,
              rangeDefId: resolvedRangeDefId,
              rangeNl: st.rangeNl,
              rangeEn: st.rangeEn,
              durationDefId: resolvedDurationDefId,
              durationNl: st.durationNl,
              durationEn: st.durationEn,
              categorySlug: st.category,
              versionId,
              sectionRef: st.sectionRef ?? match.sectionRef,
              status: 'Draft',
              sortOrder: st.sortOrder,
              importBatchId,
              updatedByName: actor.name,
              updatedAt: new Date(),
            })
            .where(eq(spellTechniquesTable.id, match.id));
          await syncSpellTechniqueTypes(tx, match.id, st.spellTypes, defIdByName);
          await syncEntityTags(tx, 'spell_technique', match.id, st.tags);
          await recordRev(
            'spell_technique',
            match.id,
            st.code,
            st.nameNl,
            versionId,
            st.version,
            true,
            match.descriptionNl,
            st.descriptionNl,
            {
              titleNl: match.nameNl,
              titleEn: match.nameEn || match.nameNl,
              contentNl: match.descriptionNl,
              contentEn: match.descriptionEn,
              status: match.status,
            }
          );
        }
      }
    }

    // Apply Content Pages & Content Blocks (blocks always land as Draft)
    if (incomingContentPages.length > 0) {
      for (const p of incomingContentPages) {
        const existingPage = (
          await tx
            .select({ slug: contentPagesTable.slug })
            .from(contentPagesTable)
            .where(eq(contentPagesTable.slug, p.slug))
        )[0];
        if (!existingPage) {
          await tx
            .insert(contentPagesTable)
            .values({
              slug: p.slug,
              categorySlug: p.category,
              titleNl: p.titleNl,
              titleEn: p.titleEn,
              subtitleNl: p.subtitleNl,
              subtitleEn: p.subtitleEn,
              codePrefix: p.codePrefix,
              sortOrder: p.sortOrder,
            })
            .onConflictDoNothing();
        } else if (mode === 'upsert') {
          await tx
            .update(contentPagesTable)
            .set({
              categorySlug: p.category,
              titleNl: p.titleNl,
              titleEn: p.titleEn,
              subtitleNl: p.subtitleNl,
              subtitleEn: p.subtitleEn,
              codePrefix: p.codePrefix,
              sortOrder: p.sortOrder,
              updatedAt: new Date(),
            })
            .where(eq(contentPagesTable.slug, p.slug));
        }
      }
    }

    if (incomingContentBlocks.length > 0) {
      const validSlugs = new Set(
        (await tx.select({ slug: contentPagesTable.slug }).from(contentPagesTable)).map(
          (r) => r.slug
        )
      );
      for (const cb of incomingContentBlocks) {
        const pageSlug = validSlugs.has(cb.pageSlug) ? cb.pageSlug : 'skills-points';
        if (!validSlugs.has(pageSlug)) continue;
        const match =
          contentBlockById.get(cb.id) ??
          contentBlockByKey.get(codeVersionKey(cb.code, cb.version));
        const versionId = await resolveVersionId(tx, cb.version);
        if (!match) {
          await tx
            .insert(contentBlocksTable)
            .values({
              id: cb.id,
              pageSlug,
              code: cb.code,
              blockType: cb.blockType,
              titleNl: cb.titleNl,
              titleEn: cb.titleEn,
              contentNl: cb.contentNl,
              contentEn: cb.contentEn,
              categorySlug: cb.category,
              versionId,
              sectionRef: cb.sectionRef ?? null,
              status: 'Draft',
              sortOrder: cb.sortOrder,
              insertAfterCode: cb.insertAfterCode ?? null,
              importBatchId,
              createdById: actor.id,
              updatedByName: actor.name,
            })
            .onConflictDoNothing();
          await syncEntityTags(tx, 'content_block', cb.id, cb.tags);
          await recordRev(
            'content_block',
            cb.id,
            cb.code,
            cb.titleNl,
            versionId,
            cb.version,
            false,
            null,
            cb.contentNl,
            null
          );
        } else if (mode === 'upsert') {
          await tx
            .update(contentBlocksTable)
            .set({
              pageSlug,
              code: cb.code,
              blockType: cb.blockType,
              titleNl: cb.titleNl,
              titleEn: cb.titleEn,
              contentNl: cb.contentNl,
              contentEn: cb.contentEn,
              categorySlug: cb.category,
              versionId,
              sectionRef: cb.sectionRef ?? match.sectionRef,
              status: 'Draft',
              sortOrder: cb.sortOrder,
              insertAfterCode: cb.insertAfterCode ?? match.insertAfterCode,
              importBatchId,
              updatedByName: actor.name,
              updatedAt: new Date(),
            })
            .where(eq(contentBlocksTable.id, match.id));
          await syncEntityTags(tx, 'content_block', match.id, cb.tags);
          await recordRev(
            'content_block',
            match.id,
            cb.code,
            cb.titleNl,
            versionId,
            cb.version,
            true,
            match.contentNl,
            cb.contentNl,
            {
              titleNl: match.titleNl,
              titleEn: match.titleEn || match.titleNl,
              contentNl: match.contentNl,
              contentEn: match.contentEn,
              status: match.status,
            }
          );
        }
      }
    }

    // Apply Imbues (always land as Draft)
    if (incomingImbues.length > 0) {
      const [allCallIds, allDefIds] = await Promise.all([
        tx.select({ id: combatCallsTable.id }).from(combatCallsTable),
        tx.select({ id: spellDefinitionsTable.id }).from(spellDefinitionsTable),
      ]);
      const validCallIds = new Set(allCallIds.map((c) => c.id));
      const validDefIds = new Set(allDefIds.map((d) => d.id));
      for (const imb of incomingImbues) {
        const match = imbueById.get(imb.id) ?? imbueByKey.get(codeVersionKey(imb.code, imb.version));
        const versionId = await resolveVersionId(tx, imb.version);
        const callId = imb.callId && validCallIds.has(imb.callId) ? imb.callId : null;
        const categoryGroupDefId =
          imb.categoryGroupDefId && validDefIds.has(imb.categoryGroupDefId)
            ? imb.categoryGroupDefId
            : null;
        if (!match) {
          await tx
            .insert(imbuesTable)
            .values({
              id: imb.id,
              code: imb.code,
              name: imb.name,
              nameEn: imb.nameEn,
              imbueType: imb.imbueType,
              costText: imb.costText,
              effectNl: imb.effectNl,
              effectEn: imb.effectEn,
              requirementsNl: imb.requirementsNl,
              requirementsEn: imb.requirementsEn,
              isCustom: imb.isCustom,
              callId,
              categoryGroupDefId,
              categorySlug: imb.category,
              versionId,
              sectionRef: imb.sectionRef ?? null,
              status: 'Draft',
              sortOrder: imb.sortOrder,
              importBatchId,
              createdById: actor.id,
              updatedByName: actor.name,
            })
            .onConflictDoNothing();
          await syncEntityTags(tx, 'imbue', imb.id, imb.tags);
          await recordRev('imbue', imb.id, imb.code, imb.name, versionId, imb.version, false, null, imb.effectNl, null);
        } else if (mode === 'upsert') {
          await tx
            .update(imbuesTable)
            .set({
              code: imb.code,
              name: imb.name,
              nameEn: imb.nameEn,
              imbueType: imb.imbueType,
              costText: imb.costText,
              effectNl: imb.effectNl,
              effectEn: imb.effectEn,
              requirementsNl: imb.requirementsNl,
              requirementsEn: imb.requirementsEn,
              isCustom: imb.isCustom,
              callId,
              categoryGroupDefId,
              categorySlug: imb.category,
              versionId,
              sectionRef: imb.sectionRef ?? match.sectionRef,
              status: 'Draft',
              sortOrder: imb.sortOrder,
              importBatchId,
              updatedByName: actor.name,
              updatedAt: new Date(),
            })
            .where(eq(imbuesTable.id, match.id));
          await syncEntityTags(tx, 'imbue', match.id, imb.tags);
          await recordRev('imbue', match.id, imb.code, imb.name, versionId, imb.version, true, match.effectNl, imb.effectNl, {
            titleNl: match.name,
            titleEn: match.nameEn || match.name,
            contentNl: match.effectNl,
            contentEn: match.effectEn,
            status: match.status,
          });
        }
      }
    }

    // Apply Lands (always land as Draft)
    for (const lnd of incomingLands) {
      const match = landById.get(lnd.id) ?? landByKey.get(codeVersionKey(lnd.code, lnd.version));
      const versionId = await resolveVersionId(tx, lnd.version);
      if (!match) {
        await tx
          .insert(landsTable)
          .values({
            id: lnd.id,
            code: lnd.code,
            name: lnd.name,
            realm: lnd.realm,
            rulerTitle: lnd.rulerTitle,
            ownerBenefit: lnd.ownerBenefit,
            repBenefit: lnd.repBenefit,
            armyStrength: lnd.armyStrength,
            specialNotes: lnd.specialNotes,
            categorySlug: lnd.category,
            versionId,
            sectionRef: lnd.sectionRef ?? null,
            status: 'Draft',
            sortOrder: lnd.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncLandProduces(tx, lnd.id, lnd.produces);
        await syncEntityTags(tx, 'land', lnd.id, lnd.tags);
        await recordRev('land', lnd.id, lnd.code, lnd.name, versionId, lnd.version, false, null, lnd.specialNotes, null);
      } else if (mode === 'upsert') {
        await tx
          .update(landsTable)
          .set({
            code: lnd.code,
            name: lnd.name,
            realm: lnd.realm,
            rulerTitle: lnd.rulerTitle,
            ownerBenefit: lnd.ownerBenefit,
            repBenefit: lnd.repBenefit,
            armyStrength: lnd.armyStrength,
            specialNotes: lnd.specialNotes,
            categorySlug: lnd.category,
            versionId,
            sectionRef: lnd.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: lnd.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(landsTable.id, match.id));
        await syncLandProduces(tx, match.id, lnd.produces);
        await syncEntityTags(tx, 'land', match.id, lnd.tags);
        await recordRev('land', match.id, lnd.code, lnd.name, versionId, lnd.version, true, match.specialNotes, lnd.specialNotes, {
          titleNl: match.name,
          titleEn: match.name,
          contentNl: match.specialNotes,
          contentEn: match.specialNotes,
          status: match.status,
        });
      }
    }

    // Apply Peoples (always land as Draft)
    for (const ppl of incomingPeoples) {
      const match = peopleById.get(ppl.id) ?? peopleByKey.get(codeVersionKey(ppl.code, ppl.version));
      const versionId = await resolveVersionId(tx, ppl.version);
      if (!match) {
        await tx
          .insert(peoplesTable)
          .values({
            id: ppl.id,
            code: ppl.code,
            name: ppl.name,
            homeland: ppl.homeland,
            primaryProduce: ppl.primaryProduce,
            traits: ppl.traits,
            categorySlug: ppl.category,
            versionId,
            sectionRef: ppl.sectionRef ?? null,
            status: 'Draft',
            sortOrder: ppl.sortOrder,
            importBatchId,
            createdById: actor.id,
            updatedByName: actor.name,
          })
          .onConflictDoNothing();
        await syncEntityTags(tx, 'people', ppl.id, ppl.tags);
        await recordRev('people', ppl.id, ppl.code, ppl.name, versionId, ppl.version, false, null, ppl.traits, null);
      } else if (mode === 'upsert') {
        await tx
          .update(peoplesTable)
          .set({
            code: ppl.code,
            name: ppl.name,
            homeland: ppl.homeland,
            primaryProduce: ppl.primaryProduce,
            traits: ppl.traits,
            categorySlug: ppl.category,
            versionId,
            sectionRef: ppl.sectionRef ?? match.sectionRef,
            status: 'Draft',
            sortOrder: ppl.sortOrder,
            importBatchId,
            updatedByName: actor.name,
            updatedAt: new Date(),
          })
          .where(eq(peoplesTable.id, match.id));
        await syncEntityTags(tx, 'people', match.id, ppl.tags);
        await recordRev('people', match.id, ppl.code, ppl.name, versionId, ppl.version, true, match.traits, ppl.traits, {
          titleNl: match.name,
          titleEn: match.name,
          contentNl: match.traits,
          contentEn: match.traits,
          status: match.status,
        });
      }
    }
  });

  return summary;
}

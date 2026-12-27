import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  ALL_PERMISSIONS,
  ALL_RULE_CATEGORIES,
  ALL_RULE_STATUSES,
  CanonImportMode,
  CanonImportSummary,
  CodexCanonSnapshot,
  CombatCall,
  CombatCallDetailSnapshot,
  GameSignalDetailSnapshot,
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
  combatCallDetailsTable,
  gameSignalDetailsTable,
  importBatchesTable,
  itemRevisionsTable,
  roleDefinitionsTable,
  rulesetChangelogsTable,
  rulesetItemsTable,
  rulesetVersionsTable,
} from '../../src/db/schema.js';
import type { CodexDatabase } from '../db/client.js';

const MAX_ITEMS = 5000;
const MAX_META_ROWS = 250;

function nowStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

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
  const [roleRows, versionRows, changelogRows, itemRows, callDetailRows, signalDetailRows] =
    await Promise.all([
      db.select().from(roleDefinitionsTable),
      db.select().from(rulesetVersionsTable),
      db.select().from(rulesetChangelogsTable),
      db.select().from(rulesetItemsTable),
      db.select().from(combatCallDetailsTable),
      db.select().from(gameSignalDetailsTable),
    ]);

  const filteredItems = includeNonPublishedItems
    ? itemRows
    : itemRows.filter((item) => item.status === 'Published');
  const exportedItemIds = new Set(filteredItems.map((i) => i.id));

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
        releaseDate: v.releaseDate,
        summary: v.summary,
        editorName: v.editorName,
      })),
      changelogs: changelogRows.map((c) => ({
        id: c.id,
        rulesetVersion: c.rulesetVersion,
        releaseDate: c.releaseDate,
        title: c.title,
        authorName: c.authorName,
        summary: c.summary,
        changedItemCodes: c.changedItemCodes,
        highlights: c.highlights,
      })),
      items: filteredItems.map((i) => ({
        id: i.id,
        code: i.code,
        titleNl: i.titleNl,
        titleEn: i.titleEn,
        category: i.category,
        itemKind: i.itemKind,
        sourceBook: i.sourceBook,
        importBatchId: i.importBatchId ?? undefined,
        version: i.version,
        status: i.status,
        contentNl: i.contentNl,
        contentEn: i.contentEn,
        tags: i.tags,
        updatedAt: i.updatedAt,
        updatedBy: i.updatedBy,
        votesFor: 0,
        votesAgainst: 0,
        votesAbstain: 0,
        votedBy: {},
      })),
      combatCallDetails: callDetailRows
        .filter((d) => exportedItemIds.has(d.itemId))
        .map((d) => ({
          itemId: d.itemId,
          name: d.name,
          damageOrDuration: d.damageOrDuration,
          damageOrDurationEn: d.damageOrDurationEn,
          callType: d.callType,
          mindAffecting: d.mindAffecting,
          sortOrder: d.sortOrder,
        })),
      gameSignalDetails: signalDetailRows
        .filter((d) => exportedItemIds.has(d.itemId))
        .map((d) => ({
          itemId: d.itemId,
          name: d.name,
          whoCanCall: d.whoCanCall,
          sortOrder: d.sortOrder,
        })),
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

  if (
    rawRoles.length > MAX_META_ROWS ||
    rawVersions.length > MAX_META_ROWS ||
    rawChangelogs.length > MAX_META_ROWS ||
    rawItems.length > MAX_ITEMS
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
    const status = (i['status'] ?? 'Published') as RuleStatus;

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

  const rawCallDetails = Array.isArray(data['combatCallDetails']) ? data['combatCallDetails'] : [];
  const combatCallDetails: CombatCallDetailSnapshot[] = [];
  for (const entry of rawCallDetails) {
    if (!entry || typeof entry !== 'object') continue;
    const d = entry as Record<string, unknown>;
    const itemId = asNonEmptyString(d['itemId']);
    const name = asNonEmptyString(d['name']);
    const callTypeRaw = d['callType'];
    const callType: CombatCall['type'] =
      callTypeRaw === 'Direct' ||
      callTypeRaw === 'Enchantment' ||
      callTypeRaw === 'Modifier' ||
      callTypeRaw === 'Response'
        ? callTypeRaw
        : 'Direct';
    if (!itemId || !name) continue;
    combatCallDetails.push({
      itemId,
      name,
      damageOrDuration: asNonEmptyString(d['damageOrDuration']),
      damageOrDurationEn: asNonEmptyString(d['damageOrDurationEn']),
      callType,
      mindAffecting: Boolean(d['mindAffecting']),
      sortOrder: typeof d['sortOrder'] === 'number' && Number.isFinite(d['sortOrder']) ? d['sortOrder'] : 0,
    });
  }

  const rawSignalDetails = Array.isArray(data['gameSignalDetails']) ? data['gameSignalDetails'] : [];
  const gameSignalDetails: GameSignalDetailSnapshot[] = [];
  for (const entry of rawSignalDetails) {
    if (!entry || typeof entry !== 'object') continue;
    const d = entry as Record<string, unknown>;
    const itemId = asNonEmptyString(d['itemId']);
    const name = asNonEmptyString(d['name']);
    if (!itemId || !name) continue;
    gameSignalDetails.push({
      itemId,
      name,
      whoCanCall: asNonEmptyString(d['whoCanCall']),
      sortOrder: typeof d['sortOrder'] === 'number' && Number.isFinite(d['sortOrder']) ? d['sortOrder'] : 0,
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
        ...(combatCallDetails.length > 0 ? { combatCallDetails } : {}),
        ...(gameSignalDetails.length > 0 ? { gameSignalDetails } : {}),
      },
    },
  };
}

function itemKey(code: string, version: string): string {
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

  const [existingRoles, existingVersions, existingChangelogs, existingItems] = await Promise.all([
    db.select().from(roleDefinitionsTable),
    db.select().from(rulesetVersionsTable),
    db.select().from(rulesetChangelogsTable),
    db.select().from(rulesetItemsTable),
  ]);

  const roleByName = new Map(existingRoles.map((r) => [r.name, r]));
  const versionById = new Map(existingVersions.map((v) => [v.id, v]));
  const versionByLabel = new Map(existingVersions.map((v) => [v.version.toLowerCase(), v]));
  const changelogById = new Map(existingChangelogs.map((c) => [c.id, c]));
  const itemById = new Map(existingItems.map((i) => [i.id, i]));
  const itemByCodeVersion = new Map(existingItems.map((i) => [itemKey(i.code, i.version), i]));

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

  const rolesToInsert: typeof roleDefinitionsTable.$inferInsert[] = [];
  const rolesToUpdate: { name: string; set: Partial<typeof roleDefinitionsTable.$inferInsert> }[] = [];

  for (const role of snapshot.data.roleDefinitions) {
    const match = roleByName.get(role.name);
    if (!match) {
      rolesToInsert.push({
        name: role.name,
        description: role.description,
        permissions: role.permissions,
        isSystem: Boolean(role.isSystem),
      });
      summary.rolesAdded += 1;
    } else if (mode === 'upsert') {
      const nextPerms =
        role.name === 'Admin' && !role.permissions.includes('manage_users')
          ? (['manage_users', ...role.permissions] as Permission[])
          : role.permissions;
      rolesToUpdate.push({
        name: match.name,
        set: {
          description: role.description,
          permissions: nextPerms,
        },
      });
      summary.rolesUpdated += 1;
    } else {
      summary.rolesSkipped += 1;
    }
  }

  const versionsToInsert: typeof rulesetVersionsTable.$inferInsert[] = [];
  const versionsToUpdate: { id: string; set: Partial<typeof rulesetVersionsTable.$inferInsert> }[] = [];

  for (const ver of snapshot.data.versions) {
    const match = versionById.get(ver.id) ?? versionByLabel.get(ver.version.toLowerCase());
    if (!match) {
      versionsToInsert.push({
        id: ver.id,
        version: ver.version,
        title: ver.title,
        status: ver.status,
        releaseDate: ver.releaseDate,
        summary: ver.summary,
        editorName: ver.editorName,
      });
      summary.versionsAdded += 1;
    } else if (mode === 'upsert') {
      versionsToUpdate.push({
        id: match.id,
        set: {
          version: ver.version,
          title: ver.title,
          status: ver.status,
          releaseDate: ver.releaseDate,
          summary: ver.summary,
          editorName: ver.editorName,
        },
      });
      summary.versionsUpdated += 1;
    } else {
      summary.versionsSkipped += 1;
    }
  }

  const changelogsToInsert: typeof rulesetChangelogsTable.$inferInsert[] = [];
  const changelogsToUpdate: { id: string; set: Partial<typeof rulesetChangelogsTable.$inferInsert> }[] = [];

  for (const log of snapshot.data.changelogs) {
    const match = changelogById.get(log.id);
    if (!match) {
      changelogsToInsert.push({
        id: log.id,
        rulesetVersion: log.rulesetVersion,
        releaseDate: log.releaseDate,
        title: log.title,
        authorName: log.authorName,
        summary: log.summary,
        changedItemCodes: log.changedItemCodes,
        highlights: log.highlights,
      });
      summary.changelogsAdded += 1;
    } else if (mode === 'upsert') {
      changelogsToUpdate.push({
        id: match.id,
        set: {
          rulesetVersion: log.rulesetVersion,
          releaseDate: log.releaseDate,
          title: log.title,
          authorName: log.authorName,
          summary: log.summary,
          changedItemCodes: log.changedItemCodes,
          highlights: log.highlights,
        },
      });
      summary.changelogsUpdated += 1;
    } else {
      summary.changelogsSkipped += 1;
    }
  }

  const itemsToInsert: typeof rulesetItemsTable.$inferInsert[] = [];
  const itemsToUpdate: {
    existing: typeof rulesetItemsTable.$inferSelect;
    incoming: RulesetItem;
  }[] = [];

  for (const item of snapshot.data.items) {
    const match =
      itemById.get(item.id) ?? itemByCodeVersion.get(itemKey(item.code, item.version));
    if (!match) {
      itemsToInsert.push({
        id: item.id,
        code: item.code,
        titleNl: item.titleNl,
        titleEn: item.titleEn,
        category: item.category,
        itemKind: item.itemKind ?? 'rule',
        sourceBook: item.sourceBook,
        importBatchId: null,
        version: item.version,
        // All imports always land as Draft for review before promotion.
        status: 'Draft',
        contentNl: item.contentNl,
        contentEn: item.contentEn,
        tags: item.tags,
        updatedAt: item.updatedAt,
        updatedBy: item.updatedBy,
        createdById: actor.id,
        votesFor: 0,
        votesAgainst: 0,
        votesAbstain: 0,
        votedBy: {},
      });
      summary.itemsAdded += 1;
    } else if (mode === 'upsert') {
      itemsToUpdate.push({ existing: match, incoming: item });
      summary.itemsUpdated += 1;
    } else {
      summary.itemsSkipped += 1;
    }
  }

  if (dryRun) {
    return summary;
  }

  const stamp = nowStamp();
  const importDate = new Date().toISOString().slice(0, 10);
  const importBatchId = `batch-${crypto.randomUUID().slice(0, 12)}`;
  const cleanBatchLabel = (batchLabel?.trim() || 'Canon Snapshot Import').slice(0, 120);
  summary.importBatchId = importBatchId;

  const resolvedItemIdMap = new Map<string, string>();
  for (const item of snapshot.data.items) {
    const match =
      itemById.get(item.id) ?? itemByCodeVersion.get(itemKey(item.code, item.version));
    resolvedItemIdMap.set(item.id, match ? match.id : item.id);
  }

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
      createdAt: stamp,
    });

    if (rolesToInsert.length > 0) {
      await tx.insert(roleDefinitionsTable).values(rolesToInsert).onConflictDoNothing();
    }
    for (const r of rolesToUpdate) {
      await tx
        .update(roleDefinitionsTable)
        .set(r.set)
        .where(eq(roleDefinitionsTable.name, r.name));
    }

    if (versionsToInsert.length > 0) {
      await tx.insert(rulesetVersionsTable).values(versionsToInsert).onConflictDoNothing();
    }
    for (const v of versionsToUpdate) {
      await tx
        .update(rulesetVersionsTable)
        .set(v.set)
        .where(eq(rulesetVersionsTable.id, v.id));
    }

    if (changelogsToInsert.length > 0) {
      await tx.insert(rulesetChangelogsTable).values(changelogsToInsert).onConflictDoNothing();
    }
    for (const c of changelogsToUpdate) {
      await tx
        .update(rulesetChangelogsTable)
        .set(c.set)
        .where(eq(rulesetChangelogsTable.id, c.id));
    }

    if (itemsToInsert.length > 0) {
      const preparedInserts = itemsToInsert.map((item) => ({
        ...item,
        importBatchId,
      }));
      await tx.insert(rulesetItemsTable).values(preparedInserts).onConflictDoNothing();
      await tx.insert(itemRevisionsTable).values(
        preparedInserts.map((item) => ({
          id: `rev-${crypto.randomUUID().slice(0, 12)}`,
          itemId: item.id,
          itemCode: item.code,
          itemTitle: item.titleNl,
          rulesetVersion: item.version,
          revisionNumber: 1,
          changeType: 'Created' as const,
          summary: `Imported as Draft (${item.code}) in batch "${cleanBatchLabel}".`,
          beforeValue: null,
          afterValue: item.contentNl,
          previousSnapshot: null,
          authorId: actor.id,
          authorName: actor.name,
          authorRoles: actor.roles,
          createdAt: stamp,
          reverted: null,
          revertedBy: null,
          revertReason: null,
        }))
      );
    }

    if (itemsToUpdate.length > 0) {
      const existingRevs = await tx
        .select({
          itemId: itemRevisionsTable.itemId,
          revisionNumber: itemRevisionsTable.revisionNumber,
        })
        .from(itemRevisionsTable);
      const maxRevByItem = new Map<string, number>();
      for (const r of existingRevs) {
        const cur = maxRevByItem.get(r.itemId) ?? 0;
        if (r.revisionNumber > cur) maxRevByItem.set(r.itemId, r.revisionNumber);
      }

      for (const { existing, incoming } of itemsToUpdate) {
        await tx
          .update(rulesetItemsTable)
          .set({
            code: incoming.code,
            titleNl: incoming.titleNl,
            titleEn: incoming.titleEn,
            category: incoming.category,
            itemKind: incoming.itemKind ?? existing.itemKind,
            sourceBook: incoming.sourceBook,
            importBatchId,
            version: incoming.version,
            status: 'Draft',
            contentNl: incoming.contentNl,
            contentEn: incoming.contentEn,
            tags: incoming.tags,
            updatedAt: importDate,
            updatedBy: actor.name,
          })
          .where(eq(rulesetItemsTable.id, existing.id));

        const nextRev = (maxRevByItem.get(existing.id) ?? 0) + 1;
        maxRevByItem.set(existing.id, nextRev);

        await tx.insert(itemRevisionsTable).values({
          id: `rev-${crypto.randomUUID().slice(0, 12)}`,
          itemId: existing.id,
          itemCode: incoming.code,
          itemTitle: incoming.titleNl,
          rulesetVersion: incoming.version,
          revisionNumber: nextRev,
          changeType: 'Content Edit',
          summary: `Updated as Draft (${incoming.code}) in batch "${cleanBatchLabel}".`,
          beforeValue: existing.contentNl,
          afterValue: incoming.contentNl,
          previousSnapshot: {
            titleNl: existing.titleNl,
            titleEn: existing.titleEn,
            contentNl: existing.contentNl,
            contentEn: existing.contentEn,
            tags: existing.tags,
            status: existing.status,
          },
          authorId: actor.id,
          authorName: actor.name,
          authorRoles: actor.roles,
          createdAt: stamp,
          reverted: null,
          revertedBy: null,
          revertReason: null,
        });
      }
    }

    if (snapshot.data.combatCallDetails?.length) {
      for (const detail of snapshot.data.combatCallDetails) {
        const targetItemId = resolvedItemIdMap.get(detail.itemId) ?? detail.itemId;
        const [exists] = await tx
          .select({ id: rulesetItemsTable.id })
          .from(rulesetItemsTable)
          .where(eq(rulesetItemsTable.id, targetItemId));
        if (!exists) continue;
        const values = {
          itemId: targetItemId,
          name: detail.name,
          damageOrDuration: detail.damageOrDuration,
          damageOrDurationEn: detail.damageOrDurationEn,
          callType: detail.callType,
          mindAffecting: detail.mindAffecting,
          sortOrder: detail.sortOrder,
        };
        if (mode === 'upsert') {
          await tx
            .insert(combatCallDetailsTable)
            .values(values)
            .onConflictDoUpdate({
              target: combatCallDetailsTable.itemId,
              set: {
                name: values.name,
                damageOrDuration: values.damageOrDuration,
                damageOrDurationEn: values.damageOrDurationEn,
                callType: values.callType,
                mindAffecting: values.mindAffecting,
                sortOrder: values.sortOrder,
              },
            });
        } else {
          await tx
            .insert(combatCallDetailsTable)
            .values(values)
            .onConflictDoNothing({ target: combatCallDetailsTable.itemId });
        }
      }
    }

    if (snapshot.data.gameSignalDetails?.length) {
      for (const detail of snapshot.data.gameSignalDetails) {
        const targetItemId = resolvedItemIdMap.get(detail.itemId) ?? detail.itemId;
        const [exists] = await tx
          .select({ id: rulesetItemsTable.id })
          .from(rulesetItemsTable)
          .where(eq(rulesetItemsTable.id, targetItemId));
        if (!exists) continue;
        const values = {
          itemId: targetItemId,
          name: detail.name,
          whoCanCall: detail.whoCanCall,
          sortOrder: detail.sortOrder,
        };
        if (mode === 'upsert') {
          await tx
            .insert(gameSignalDetailsTable)
            .values(values)
            .onConflictDoUpdate({
              target: gameSignalDetailsTable.itemId,
              set: {
                name: values.name,
                whoCanCall: values.whoCanCall,
                sortOrder: values.sortOrder,
              },
            });
        } else {
          await tx
            .insert(gameSignalDetailsTable)
            .values(values)
            .onConflictDoNothing({ target: gameSignalDetailsTable.itemId });
        }
      }
    }
  });

  return summary;
}

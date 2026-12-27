import crypto from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import { desc, eq } from 'drizzle-orm';
import {
  ALL_PERMISSIONS,
  CommitteeComment,
  DEFAULT_ROLE_DEFINITIONS,
  ItemRevision,
  Permission,
  Role,
  RoleDefinition,
  RuleCategory,
  RuleStatus,
  RulesetItem,
  User,
  canAccessCommitteePage,
  canAccessHistoryPage,
  canInspectItem,
  canRevertRevision,
  hasPermission,
  isItemOwner,
} from '../src/types.js';
import {
  COMBAT_CALLS,
  GAME_SIGNALS,
  INITIAL_COMMENTS,
  INITIAL_ITEM_REVISIONS,
  INITIAL_RULESET_CHANGELOGS,
  INITIAL_RULES_ITEMS,
  INITIAL_VERSIONS,
} from '../src/data/larpData.js';
import {
  mapCallsFromDetails,
  mapSignalsFromDetails,
} from '../src/data/callsSignalsSeed.js';
import {
  combatCallDetailsTable,
  committeeCommentsTable,
  gameSignalDetailsTable,
  itemRevisionsTable,
  roleDefinitionsTable,
  rulesetChangelogsTable,
  rulesetItemsTable,
  rulesetVersionsTable,
  userSessionsTable,
  usersTable,
} from '../src/db/schema.js';
import { CodexDatabase, getDb, isDatabaseConfigured } from './db/client.js';
import {
  ensureSchemaAndSeed,
  getAdminBootstrapEmail,
  syncMissingBundledCanon,
} from './db/init.js';
import {
  applyCanonSnapshot,
  buildCanonSnapshot,
  validateCanonSnapshotPayload,
} from './canon/snapshot.js';
import { getAuthProvider, listAuthProviders } from './auth/registry.js';
import {
  AUTH_NOTICE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  STATE_COOKIE_NAME,
  createSignedOAuthState,
  getAppUrl,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  signNoticePayload,
  signSessionId,
  verifyNoticePayload,
  verifySignedOAuthState,
  verifySignedSessionCookie,
} from './auth/oauthState.js';

function nowStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getCookieBase(req: Request, path = '/') {
  const isHttps = getAppUrl(req).startsWith('https://');
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path,
  };
}

function mapDbUser(row: typeof usersTable.$inferSelect): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    plin: row.plin ?? undefined,
    roles: row.roles,
    status: row.status,
    createdAt: row.createdAt,
    lastActive: row.lastActive ?? undefined,
  };
}

function mapDbItem(row: typeof rulesetItemsTable.$inferSelect): RulesetItem {
  return {
    id: row.id,
    code: row.code,
    titleNl: row.titleNl,
    titleEn: row.titleEn,
    category: row.category,
    itemKind: row.itemKind,
    sourceBook: row.sourceBook,
    importBatchId: row.importBatchId ?? undefined,
    version: row.version,
    status: row.status,
    contentNl: row.contentNl,
    contentEn: row.contentEn,
    tags: row.tags,
    updatedAt: row.updatedAt,
    updatedBy: row.updatedBy,
    createdById: row.createdById ?? undefined,
    votesFor: row.votesFor,
    votesAgainst: row.votesAgainst,
    votesAbstain: row.votesAbstain,
    votedBy: row.votedBy ?? {},
  };
}

function mapDbRevision(row: typeof itemRevisionsTable.$inferSelect): ItemRevision {
  return {
    id: row.id,
    itemId: row.itemId,
    itemCode: row.itemCode,
    itemTitle: row.itemTitle,
    rulesetVersion: row.rulesetVersion,
    revisionNumber: row.revisionNumber,
    changeType: row.changeType,
    summary: row.summary,
    beforeValue: row.beforeValue ?? undefined,
    afterValue: row.afterValue ?? undefined,
    previousSnapshot: row.previousSnapshot ?? undefined,
    authorId: row.authorId,
    authorName: row.authorName,
    authorRoles: row.authorRoles,
    createdAt: row.createdAt,
    reverted: row.reverted ?? undefined,
    revertedBy: row.revertedBy ?? undefined,
    revertReason: row.revertReason ?? undefined,
  };
}

function mapDbComment(row: typeof committeeCommentsTable.$inferSelect): CommitteeComment {
  return {
    id: row.id,
    itemId: row.itemId,
    authorId: row.authorId,
    authorName: row.authorName,
    authorRoles: row.authorRoles,
    content: row.content,
    originalContent: row.originalContent ?? undefined,
    createdAt: row.createdAt,
    moderated: row.moderated ?? undefined,
    moderatedBy: row.moderatedBy ?? undefined,
    moderatedReason: row.moderatedReason ?? undefined,
    moderatedAt: row.moderatedAt ?? undefined,
  };
}

function mapDbRoleDef(row: typeof roleDefinitionsTable.$inferSelect): RoleDefinition {
  return {
    name: row.name,
    description: row.description,
    permissions: row.permissions,
    isSystem: row.isSystem,
  };
}

async function resolveSessionUser(req: Request, db: CodexDatabase): Promise<User | null> {
  const rawCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const sessionId = verifySignedSessionCookie(rawCookie);
  if (!sessionId) return null;

  const [session] = await db
    .select()
    .from(userSessionsTable)
    .where(eq(userSessionsTable.id, sessionId));

  if (!session) return null;

  if (Date.parse(session.expiresAt) <= Date.now()) {
    await db.delete(userSessionsTable).where(eq(userSessionsTable.id, sessionId));
    return null;
  }

  const [userRow] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, session.userId));

  if (!userRow || userRow.status !== 'Active') return null;
  return mapDbUser(userRow);
}

interface AuthedContext {
  db: CodexDatabase;
  user: User;
  roleDefinitions: RoleDefinition[];
}

async function requireAuthedContext(
  req: Request,
  res: Response
): Promise<AuthedContext | null> {
  if (!isAllowedRequestOrigin(req)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return null;
  }

  const db = getDb();
  if (!db) {
    res.status(503).json({ error: 'Database (DATABASE_URL) is not configured yet.' });
    return null;
  }

  await ensureSchemaAndSeed(db);
  const user = await resolveSessionUser(req, db);
  if (!user) {
    res.status(401).json({ error: 'Sign in with an approved account to perform this action.' });
    return null;
  }

  const roleRows = await db.select().from(roleDefinitionsTable);
  return {
    db,
    user,
    roleDefinitions: roleRows.map(mapDbRoleDef),
  };
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());

  // ------------------------------------------------------------------
  // Auth Provider Discovery & OAuth Flow
  // ------------------------------------------------------------------
  app.get('/api/auth/providers', (_req, res) => {
    res.json({
      dbConfigured: isDatabaseConfigured(),
      providers: listAuthProviders(),
    });
  });

  app.get('/api/auth/url', (req, res) => {
    const providerId =
      typeof req.query['provider'] === 'string' ? req.query['provider'] : 'google';
    const provider = getAuthProvider(providerId);

    if (!provider) {
      res.status(400).json({ error: `Unknown authentication provider: ${providerId}` });
      return;
    }
    if (!isDatabaseConfigured()) {
      res.status(503).json({
        error: 'DATABASE_URL is not configured in Vercel yet. Add Neon Postgres first.',
      });
      return;
    }
    if (!provider.isConfigured()) {
      res.status(503).json({
        error: `${provider.label} OAuth credentials are not configured in environment variables yet.`,
      });
      return;
    }

    const { state, nonce } = createSignedOAuthState(provider.id);
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...getCookieBase(req, '/auth/callback'),
      maxAge: 10 * 60 * 1000,
    });
    res.clearCookie(AUTH_NOTICE_COOKIE_NAME, getCookieBase(req, '/'));

    const url = provider.getAuthorizeUrl({
      redirectUri: getRedirectUri(req, '/auth/callback'),
      state,
    });
    res.json({ url });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const oauthError =
      typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, getCookieBase(req, '/auth/callback'));

    const stateCheck = verifySignedOAuthState(state, stateNonce);
    if (oauthError || !code || !stateCheck.valid || !stateCheck.providerId) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, oauthError || 'Invalid or expired OAuth state'));
      return;
    }

    const provider = getAuthProvider(stateCheck.providerId);
    const db = getDb();
    if (!provider || !provider.isConfigured() || !db) {
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Authentication provider or database unavailable'));
      return;
    }

    try {
      await ensureSchemaAndSeed(db);
      const identity = await provider.exchangeCallback({
        code,
        redirectUri: getRedirectUri(req, '/auth/callback'),
      });

      if (!identity.emailVerified) {
        res
          .status(403)
          .type('html')
          .send(renderOAuthCallbackHtml(false, 'Your Google email address must be verified.'));
        return;
      }

      const today = new Date().toISOString().slice(0, 10);
      const adminEmail = getAdminBootstrapEmail();
      const isBootstrapAdmin = identity.email === adminEmail;

      const allUsers = await db.select().from(usersTable);
      let userRow =
        allUsers.find(
          (u) =>
            u.authProvider === identity.provider && u.authSubject === identity.subject
        ) ??
        allUsers.find((u) => u.email.toLowerCase() === identity.email);

      if (!userRow) {
        const newId = `u-${crypto.randomUUID().slice(0, 12)}`;
        const newRecord: typeof usersTable.$inferInsert = {
          id: newId,
          name: identity.name,
          email: identity.email,
          plin: null,
          authProvider: identity.provider,
          authSubject: identity.subject,
          roles: isBootstrapAdmin ? ['Admin'] : ['Player'],
          status: isBootstrapAdmin ? 'Active' : 'Pending',
          createdAt: today,
          lastActive: today,
        };
        await db.insert(usersTable).values(newRecord);
        const [inserted] = await db.select().from(usersTable).where(eq(usersTable.id, newId));
        userRow = inserted;
      } else {
        const nextRoles: Role[] =
          isBootstrapAdmin && !userRow.roles.includes('Admin')
            ? ['Admin', ...userRow.roles]
            : userRow.roles;
        const nextStatus = isBootstrapAdmin ? 'Active' : userRow.status;
        const nextName =
          userRow.name === 'Codex Admin' && identity.name ? identity.name : userRow.name;

        await db
          .update(usersTable)
          .set({
            name: nextName,
            authProvider: identity.provider,
            authSubject: identity.subject,
            roles: nextRoles,
            status: nextStatus,
            lastActive: today,
          })
          .where(eq(usersTable.id, userRow.id));

        const [updated] = await db
          .select()
          .from(usersTable)
          .where(eq(usersTable.id, userRow.id));
        userRow = updated;
      }

      if (userRow.status !== 'Active') {
        res.clearCookie(SESSION_COOKIE_NAME, getCookieBase(req, '/'));
        res.cookie(
          AUTH_NOTICE_COOKIE_NAME,
          signNoticePayload({
            status: userRow.status,
            email: userRow.email,
            name: userRow.name,
          }),
          {
            ...getCookieBase(req, '/'),
            maxAge: 5 * 60 * 1000,
          }
        );
        res.type('html').send(renderOAuthCallbackHtml(true));
        return;
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
      await db.insert(userSessionsTable).values({
        id: sessionId,
        userId: userRow.id,
        provider: identity.provider,
        expiresAt,
        createdAt: new Date().toISOString(),
      });

      res.clearCookie(AUTH_NOTICE_COOKIE_NAME, getCookieBase(req, '/'));
      res.cookie(SESSION_COOKIE_NAME, signSessionId(sessionId), {
        ...getCookieBase(req, '/'),
        maxAge: SESSION_TTL_MS,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Sign-in could not be completed.'));
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const db = getDb();
    const rawCookie = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const sessionId = verifySignedSessionCookie(rawCookie);
    if (db && sessionId) {
      await db.delete(userSessionsTable).where(eq(userSessionsTable.id, sessionId));
    }

    res.clearCookie(SESSION_COOKIE_NAME, getCookieBase(req, '/'));
    res.clearCookie(AUTH_NOTICE_COOKIE_NAME, getCookieBase(req, '/'));
    res.json({ ok: true });
  });

  app.post('/api/auth/clear-notice', (req, res) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    res.clearCookie(AUTH_NOTICE_COOKIE_NAME, getCookieBase(req, '/'));
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // Bootstrap Payload (Public Player Read-Only + Role-Scoped Data)
  // ------------------------------------------------------------------
  app.get('/api/bootstrap', async (req, res) => {
    const db = getDb();
    const authProviders = listAuthProviders();

    if (!db) {
      const publicItems = INITIAL_RULES_ITEMS.filter((item) =>
        canInspectItem(item, null, DEFAULT_ROLE_DEFINITIONS, INITIAL_ITEM_REVISIONS)
      );
      res.json({
        dbConfigured: false,
        authProviders,
        currentUser: null,
        pendingNotice: null,
        roleDefinitions: DEFAULT_ROLE_DEFINITIONS,
        versions: INITIAL_VERSIONS,
        changelogs: INITIAL_RULESET_CHANGELOGS,
        items: publicItems,
        combatCalls: COMBAT_CALLS,
        gameSignals: GAME_SIGNALS,
        comments: [],
        revisions: [],
        users: [],
      });
      return;
    }

    try {
      await ensureSchemaAndSeed(db);
      const currentUser = await resolveSessionUser(req, db);
      const pendingNotice = currentUser
        ? null
        : verifyNoticePayload(req.cookies?.[AUTH_NOTICE_COOKIE_NAME] as string | undefined);

      const [
        roleRows,
        versionRows,
        changelogRows,
        itemRows,
        revisionRows,
        commentRows,
        callDetailRows,
        signalDetailRows,
      ] = await Promise.all([
        db.select().from(roleDefinitionsTable),
        db.select().from(rulesetVersionsTable),
        db.select().from(rulesetChangelogsTable),
        db.select().from(rulesetItemsTable),
        db.select().from(itemRevisionsTable).orderBy(desc(itemRevisionsTable.createdAt)),
        db.select().from(committeeCommentsTable),
        db.select().from(combatCallDetailsTable),
        db.select().from(gameSignalDetailsTable),
      ]);

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      const allItems = itemRows.map(mapDbItem);
      const allRevisions = revisionRows.map(mapDbRevision);
      const allComments = commentRows.map(mapDbComment);

      const visibleItems = allItems.filter((item) =>
        canInspectItem(item, currentUser, roleDefinitions, allRevisions)
      );
      const visibleItemsById = new Map(visibleItems.map((i) => [i.id, i]));
      const visibleItemIds = new Set(visibleItemsById.keys());
      const combatCalls = mapCallsFromDetails(callDetailRows, visibleItemsById);
      const gameSignals = mapSignalsFromDetails(signalDetailRows, visibleItemsById);

      const includeHistoryOrCommittee =
        canAccessHistoryPage(currentUser, roleDefinitions) ||
        canAccessCommitteePage(currentUser, roleDefinitions);

      const visibleRevisions = includeHistoryOrCommittee
        ? allRevisions.filter((rev) => {
            const linked = allItems.find((i) => i.id === rev.itemId);
            if (!linked) return canAccessHistoryPage(currentUser, roleDefinitions);
            return visibleItemIds.has(linked.id);
          })
        : [];

      const visibleComments = currentUser
        ? allComments.filter((c) => visibleItemIds.has(c.itemId))
        : [];

      let visibleUsers: User[] = [];
      if (currentUser) {
        if (hasPermission(currentUser, 'manage_users', roleDefinitions)) {
          const allUserRows = await db.select().from(usersTable);
          visibleUsers = allUserRows.map(mapDbUser);
        } else if (canAccessCommitteePage(currentUser, roleDefinitions)) {
          const allUserRows = await db.select().from(usersTable);
          visibleUsers = allUserRows.map((u) => ({
            id: u.id,
            name: u.name,
            email: u.id === currentUser.id ? u.email : '',
            roles: u.roles,
            status: u.status,
            createdAt: u.createdAt,
          }));
        } else {
          visibleUsers = [currentUser];
        }
      }

      res.json({
        dbConfigured: true,
        authProviders,
        currentUser,
        pendingNotice,
        roleDefinitions,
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
        items: visibleItems,
        combatCalls,
        gameSignals,
        comments: visibleComments,
        revisions: visibleRevisions,
        users: visibleUsers,
      });
    } catch (err) {
      console.error('Bootstrap error:', err);
      res.status(500).json({ error: 'Failed to load Codex state.' });
    }
  });

  // ------------------------------------------------------------------
  // Ruleset Item Proposals, Edits, Status, Voting & Deletion
  // ------------------------------------------------------------------
  app.post('/api/items', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'propose_rules', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing propose_rules permission.' });
      return;
    }

    const body = req.body as Partial<{
      code: string;
      titleNl: string;
      titleEn: string;
      category: RuleCategory;
      sourceBook: string;
      version: string;
      contentNl: string;
      contentEn: string;
      tags: string[];
    }>;

    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const titleNl = typeof body.titleNl === 'string' ? body.titleNl.trim() : '';
    const titleEn = typeof body.titleEn === 'string' ? body.titleEn.trim() : '';
    const contentNl = typeof body.contentNl === 'string' ? body.contentNl : '';
    const contentEn = typeof body.contentEn === 'string' ? body.contentEn : '';
    const category = body.category;
    const sourceBook = typeof body.sourceBook === 'string' ? body.sourceBook : 'Core Rulebook';
    const version = typeof body.version === 'string' ? body.version : 'V07-Draft';
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((t): t is string => typeof t === 'string')
      : [];

    if (!code || !titleNl || !category) {
      res.status(400).json({ error: 'Missing required rule proposal fields.' });
      return;
    }

    const id = `rule-${crypto.randomUUID().slice(0, 12)}`;
    const stamp = new Date().toISOString().slice(0, 10);

    const newItem: RulesetItem = {
      id,
      code,
      titleNl,
      titleEn: titleEn || titleNl,
      category,
      sourceBook,
      version,
      status: 'Draft',
      contentNl,
      contentEn,
      tags,
      updatedAt: stamp,
      updatedBy: ctx.user.name,
      createdById: ctx.user.id,
      votesFor: 0,
      votesAgainst: 0,
      votesAbstain: 0,
      votedBy: {},
    };

    const isDel =
      code.toUpperCase().endsWith('-DEL') ||
      tags.some((t) => t.toLowerCase() === 'removal proposal');

    const rev: ItemRevision = {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      itemId: id,
      itemCode: newItem.code,
      itemTitle: newItem.titleNl,
      rulesetVersion: newItem.version,
      revisionNumber: 1,
      changeType: 'Created',
      summary: isDel
        ? `Proposed deletion of existing item (${newItem.code}).`
        : `Proposed new draft ruling (${newItem.code}).`,
      beforeValue: isDel ? newItem.contentNl : undefined,
      afterValue: isDel ? '' : newItem.contentNl,
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      createdAt: nowStamp(),
    };

    await ctx.db.insert(rulesetItemsTable).values({
      ...newItem,
      createdById: newItem.createdById ?? null,
      votedBy: {},
    });
    await ctx.db.insert(itemRevisionsTable).values({
      ...rev,
      beforeValue: rev.beforeValue ?? null,
      afterValue: rev.afterValue ?? null,
      previousSnapshot: null,
      reverted: null,
      revertedBy: null,
      revertReason: null,
    });

    res.status(201).json({ id, item: newItem, revision: rev });
  });

  app.patch('/api/items/:id', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    const itemId = String(req.params['id'] || '');
    const [targetRow] = await ctx.db
      .select()
      .from(rulesetItemsTable)
      .where(eq(rulesetItemsTable.id, itemId));

    if (!targetRow) {
      res.status(404).json({ error: 'Rule item not found.' });
      return;
    }

    const target = mapDbItem(targetRow);
    if (target.status !== 'Draft') {
      res.status(400).json({ error: 'Only Draft items can be edited.' });
      return;
    }

    const itemRevs = (
      await ctx.db.select().from(itemRevisionsTable).where(eq(itemRevisionsTable.itemId, itemId))
    ).map(mapDbRevision);

    const owner = isItemOwner(target, ctx.user, itemRevs);
    if (!hasPermission(ctx.user, 'edit_rules', ctx.roleDefinitions) && !owner) {
      res.status(403).json({ error: 'You do not have permission to edit this draft.' });
      return;
    }

    const body = req.body as {
      updates?: Partial<RulesetItem>;
      changeSummary?: string;
    };
    const updates = body.updates ?? {};
    const changeSummary =
      typeof body.changeSummary === 'string' && body.changeSummary.trim()
        ? body.changeSummary.trim()
        : 'Updated draft ruling';

    const hadVotes =
      target.votesFor > 0 ||
      target.votesAgainst > 0 ||
      target.votesAbstain > 0 ||
      Object.keys(target.votedBy ?? {}).length > 0;

    const nextRevNum =
      itemRevs.length === 0 ? 1 : Math.max(...itemRevs.map((r) => r.revisionNumber)) + 1;

    const rev: ItemRevision = {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      itemId: target.id,
      itemCode: target.code,
      itemTitle: typeof updates.titleNl === 'string' ? updates.titleNl : target.titleNl,
      rulesetVersion: target.version,
      revisionNumber: nextRevNum,
      changeType: 'Content Edit',
      summary: hadVotes ? `${changeSummary} (Vote tally reset)` : changeSummary,
      beforeValue: target.contentNl,
      afterValue: typeof updates.contentNl === 'string' ? updates.contentNl : target.contentNl,
      previousSnapshot: {
        titleNl: target.titleNl,
        titleEn: target.titleEn,
        contentNl: target.contentNl,
        contentEn: target.contentEn,
        tags: target.tags,
        ...(hadVotes
          ? {
              votesFor: target.votesFor,
              votesAgainst: target.votesAgainst,
              votesAbstain: target.votesAbstain,
              votedBy: target.votedBy,
            }
          : {}),
      },
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      createdAt: nowStamp(),
    };

    const stamp = new Date().toISOString().slice(0, 10);
    await ctx.db
      .update(rulesetItemsTable)
      .set({
        titleNl: typeof updates.titleNl === 'string' ? updates.titleNl : target.titleNl,
        titleEn: typeof updates.titleEn === 'string' ? updates.titleEn : target.titleEn,
        contentNl: typeof updates.contentNl === 'string' ? updates.contentNl : target.contentNl,
        contentEn: typeof updates.contentEn === 'string' ? updates.contentEn : target.contentEn,
        category: updates.category ?? target.category,
        sourceBook: typeof updates.sourceBook === 'string' ? updates.sourceBook : target.sourceBook,
        tags: Array.isArray(updates.tags) ? updates.tags : target.tags,
        votesFor: 0,
        votesAgainst: 0,
        votesAbstain: 0,
        votedBy: {},
        updatedAt: stamp,
        updatedBy: ctx.user.name,
      })
      .where(eq(rulesetItemsTable.id, itemId));

    await ctx.db.insert(itemRevisionsTable).values({
      ...rev,
      beforeValue: rev.beforeValue ?? null,
      afterValue: rev.afterValue ?? null,
      previousSnapshot: rev.previousSnapshot ?? null,
      reverted: null,
      revertedBy: null,
      revertReason: null,
    });

    res.json({ ok: true, hadVotes });
  });

  app.patch('/api/items/:id/status', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    const itemId = String(req.params['id'] || '');
    const newStatus = (req.body as { status?: RuleStatus }).status;
    if (!newStatus) {
      res.status(400).json({ error: 'Missing status.' });
      return;
    }

    if (
      (newStatus === 'Published' || newStatus === 'Archived') &&
      !hasPermission(ctx.user, 'publish_ruleset', ctx.roleDefinitions)
    ) {
      res.status(403).json({ error: 'Missing publish_ruleset permission.' });
      return;
    }

    const [targetRow] = await ctx.db
      .select()
      .from(rulesetItemsTable)
      .where(eq(rulesetItemsTable.id, itemId));
    if (!targetRow) {
      res.status(404).json({ error: 'Rule item not found.' });
      return;
    }

    const target = mapDbItem(targetRow);
    if (target.status === newStatus) {
      res.json({ ok: true });
      return;
    }

    const itemRevs = (
      await ctx.db.select().from(itemRevisionsTable).where(eq(itemRevisionsTable.itemId, itemId))
    ).map(mapDbRevision);

    const canRefereeTransition =
      ctx.user.roles.includes('Referee') &&
      isItemOwner(target, ctx.user, itemRevs) &&
      (target.status === 'Draft' || target.status === 'Under Review') &&
      (newStatus === 'Draft' || newStatus === 'Under Review');

    if (
      !canRefereeTransition &&
      !hasPermission(ctx.user, 'approve_rules', ctx.roleDefinitions) &&
      !hasPermission(ctx.user, 'publish_ruleset', ctx.roleDefinitions)
    ) {
      res.status(403).json({ error: 'Insufficient permission to change rule status.' });
      return;
    }

    const changeType =
      newStatus === 'Approved'
        ? 'Approved'
        : newStatus === 'Published'
        ? 'Published'
        : 'Status Change';

    const nextRevNum =
      itemRevs.length === 0 ? 1 : Math.max(...itemRevs.map((r) => r.revisionNumber)) + 1;

    const rev: ItemRevision = {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      itemId: target.id,
      itemCode: target.code,
      itemTitle: target.titleNl,
      rulesetVersion: target.version,
      revisionNumber: nextRevNum,
      changeType,
      summary: `Status changed from ${target.status} to ${newStatus}.`,
      beforeValue: target.status,
      afterValue: newStatus,
      previousSnapshot: { status: target.status },
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      createdAt: nowStamp(),
    };

    const stamp = new Date().toISOString().slice(0, 10);
    await ctx.db
      .update(rulesetItemsTable)
      .set({ status: newStatus, updatedAt: stamp, updatedBy: ctx.user.name })
      .where(eq(rulesetItemsTable.id, itemId));

    await ctx.db.insert(itemRevisionsTable).values({
      ...rev,
      beforeValue: rev.beforeValue ?? null,
      afterValue: rev.afterValue ?? null,
      previousSnapshot: rev.previousSnapshot ?? null,
      reverted: null,
      revertedBy: null,
      revertReason: null,
    });

    res.json({ ok: true });
  });

  app.post('/api/items/:id/vote', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'vote_review', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing vote_review permission.' });
      return;
    }

    const vote = (req.body as { vote?: 'for' | 'against' | 'abstain' }).vote;
    if (vote !== 'for' && vote !== 'against' && vote !== 'abstain') {
      res.status(400).json({ error: 'Invalid vote choice.' });
      return;
    }

    const itemId = String(req.params['id'] || '');
    const [targetRow] = await ctx.db
      .select()
      .from(rulesetItemsTable)
      .where(eq(rulesetItemsTable.id, itemId));

    if (!targetRow || targetRow.status !== 'Under Review') {
      res.status(400).json({ error: 'Voting is only permitted on Under Review items.' });
      return;
    }

    const votedBy = { ...(targetRow.votedBy ?? {}) };
    const previous = votedBy[ctx.user.id];
    let votesFor = targetRow.votesFor;
    let votesAgainst = targetRow.votesAgainst;
    let votesAbstain = targetRow.votesAbstain;

    if (previous === 'for') votesFor = Math.max(0, votesFor - 1);
    if (previous === 'against') votesAgainst = Math.max(0, votesAgainst - 1);
    if (previous === 'abstain') votesAbstain = Math.max(0, votesAbstain - 1);

    if (previous === vote) {
      delete votedBy[ctx.user.id];
    } else {
      votedBy[ctx.user.id] = vote;
      if (vote === 'for') votesFor += 1;
      if (vote === 'against') votesAgainst += 1;
      if (vote === 'abstain') votesAbstain += 1;
    }

    await ctx.db
      .update(rulesetItemsTable)
      .set({ votesFor, votesAgainst, votesAbstain, votedBy })
      .where(eq(rulesetItemsTable.id, itemId));

    res.json({ ok: true });
  });

  app.delete('/api/items/:id', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    const itemId = String(req.params['id'] || '');
    const [targetRow] = await ctx.db
      .select()
      .from(rulesetItemsTable)
      .where(eq(rulesetItemsTable.id, itemId));
    if (!targetRow) {
      res.status(404).json({ error: 'Rule item not found.' });
      return;
    }

    const target = mapDbItem(targetRow);
    const itemRevs = (
      await ctx.db.select().from(itemRevisionsTable).where(eq(itemRevisionsTable.itemId, itemId))
    ).map(mapDbRevision);

    const isModOrAdmin =
      hasPermission(ctx.user, 'delete_items', ctx.roleDefinitions) ||
      ctx.user.roles.includes('Moderator') ||
      ctx.user.roles.includes('Admin');
    const isCreator = isItemOwner(target, ctx.user, itemRevs);

    const canDeleteProposal =
      (isModOrAdmin &&
        (target.status === 'Draft' ||
          target.status === 'Under Review' ||
          target.status === 'Archived')) ||
      (isCreator && target.status === 'Draft');

    if (!canDeleteProposal) {
      res.status(403).json({ error: 'You cannot delete this item.' });
      return;
    }

    const nextRevNum =
      itemRevs.length === 0 ? 1 : Math.max(...itemRevs.map((r) => r.revisionNumber)) + 1;

    const rev: ItemRevision = {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      itemId: target.id,
      itemCode: target.code,
      itemTitle: target.titleNl,
      rulesetVersion: target.version,
      revisionNumber: nextRevNum,
      changeType: 'Deleted',
      summary: `Removed ${target.code} from active catalog.`,
      beforeValue: target.contentNl,
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      createdAt: nowStamp(),
    };

    await ctx.db.delete(rulesetItemsTable).where(eq(rulesetItemsTable.id, itemId));
    await ctx.db.delete(committeeCommentsTable).where(eq(committeeCommentsTable.itemId, itemId));
    await ctx.db.insert(itemRevisionsTable).values({
      ...rev,
      beforeValue: rev.beforeValue ?? null,
      afterValue: null,
      previousSnapshot: null,
      reverted: null,
      revertedBy: null,
      revertReason: null,
    });

    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // Comments & Moderation
  // ------------------------------------------------------------------
  app.post('/api/items/:id/comments', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'comment_review', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing comment_review permission.' });
      return;
    }

    const itemId = String(req.params['id'] || '');
    const content = typeof (req.body as { content?: string }).content === 'string'
      ? (req.body as { content: string }).content.trim()
      : '';
    if (!content) {
      res.status(400).json({ error: 'Comment content cannot be empty.' });
      return;
    }

    const [targetRow] = await ctx.db
      .select()
      .from(rulesetItemsTable)
      .where(eq(rulesetItemsTable.id, itemId));
    if (!targetRow) {
      res.status(404).json({ error: 'Rule item not found.' });
      return;
    }

    const target = mapDbItem(targetRow);
    const itemRevs = (
      await ctx.db.select().from(itemRevisionsTable).where(eq(itemRevisionsTable.itemId, itemId))
    ).map(mapDbRevision);

    if (
      target.status === 'Published' ||
      target.status === 'Archived' ||
      !canInspectItem(target, ctx.user, ctx.roleDefinitions, itemRevs)
    ) {
      res.status(403).json({ error: 'Comments are only allowed on active review proposals you can inspect.' });
      return;
    }

    const comment: CommitteeComment = {
      id: `cmt-${crypto.randomUUID().slice(0, 12)}`,
      itemId,
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      content,
      createdAt: nowStamp(),
    };

    await ctx.db.insert(committeeCommentsTable).values({
      ...comment,
      originalContent: null,
      moderated: null,
      moderatedBy: null,
      moderatedReason: null,
      moderatedAt: null,
    });

    res.status(201).json({ ok: true, comment });
  });

  app.patch('/api/comments/:id', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'moderate_comments', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing moderate_comments permission.' });
      return;
    }

    const commentId = String(req.params['id'] || '');
    const [existing] = await ctx.db
      .select()
      .from(committeeCommentsTable)
      .where(eq(committeeCommentsTable.id, commentId));
    if (!existing) {
      res.status(404).json({ error: 'Comment not found.' });
      return;
    }

    const body = req.body as { content?: string; reason?: string };
    const updatedContent =
      typeof body.content === 'string' && body.content.trim()
        ? body.content.trim()
        : '[Comment redacted by Moderator]';
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

    await ctx.db
      .update(committeeCommentsTable)
      .set({
        originalContent: existing.originalContent ?? existing.content,
        content: updatedContent,
        moderated: true,
        moderatedBy: ctx.user.name,
        moderatedReason: reason,
        moderatedAt: nowStamp(),
      })
      .where(eq(committeeCommentsTable.id, commentId));

    res.json({ ok: true });
  });

  app.delete('/api/comments/:id', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'moderate_comments', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing moderate_comments permission.' });
      return;
    }

    const commentId = String(req.params['id'] || '');
    await ctx.db.delete(committeeCommentsTable).where(eq(committeeCommentsTable.id, commentId));
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // Revisions Revert & Delete
  // ------------------------------------------------------------------
  app.post('/api/revisions/:id/revert', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'undo_revisions', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing undo_revisions permission.' });
      return;
    }

    const revisionId = String(req.params['id'] || '');
    const reason = typeof (req.body as { reason?: string }).reason === 'string'
      ? (req.body as { reason: string }).reason.trim()
      : '';
    if (!reason) {
      res.status(400).json({ error: 'A revert reason is required.' });
      return;
    }

    const [allRevRows, allItemRows, allVerRows] = await Promise.all([
      ctx.db.select().from(itemRevisionsTable),
      ctx.db.select().from(rulesetItemsTable),
      ctx.db.select().from(rulesetVersionsTable),
    ]);

    const allRevisions = allRevRows.map(mapDbRevision);
    const allItems = allItemRows.map(mapDbItem);
    const targetRev = allRevisions.find((r) => r.id === revisionId);

    if (!targetRev || !canRevertRevision(targetRev, allRevisions, allItems, allVerRows)) {
      res.status(400).json({ error: 'This revision cannot be reverted.' });
      return;
    }

    const itemRevs = allRevisions.filter((r) => r.itemId === targetRev.itemId);
    const nextRevNum =
      itemRevs.length === 0 ? 1 : Math.max(...itemRevs.map((r) => r.revisionNumber)) + 1;

    const revertEntry: ItemRevision = {
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      itemId: targetRev.itemId,
      itemCode: targetRev.itemCode,
      itemTitle: targetRev.itemTitle,
      rulesetVersion: targetRev.rulesetVersion,
      revisionNumber: nextRevNum,
      changeType: 'Reverted',
      summary: `Reverted changes from revision v${targetRev.revisionNumber}. Reason: ${reason}`,
      beforeValue: targetRev.afterValue,
      afterValue: targetRev.beforeValue,
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      createdAt: nowStamp(),
      revertReason: reason,
    };

    const stamp = new Date().toISOString().slice(0, 10);
    const snap = targetRev.previousSnapshot ?? {};
    await ctx.db
      .update(rulesetItemsTable)
      .set({
        ...(snap.titleNl !== undefined ? { titleNl: snap.titleNl } : {}),
        ...(snap.titleEn !== undefined ? { titleEn: snap.titleEn } : {}),
        ...(snap.contentNl !== undefined ? { contentNl: snap.contentNl } : {}),
        ...(snap.contentEn !== undefined ? { contentEn: snap.contentEn } : {}),
        ...(snap.tags !== undefined ? { tags: snap.tags } : {}),
        ...(snap.status !== undefined ? { status: snap.status } : {}),
        ...(snap.votesFor !== undefined ? { votesFor: snap.votesFor } : {}),
        ...(snap.votesAgainst !== undefined ? { votesAgainst: snap.votesAgainst } : {}),
        ...(snap.votesAbstain !== undefined ? { votesAbstain: snap.votesAbstain } : {}),
        ...(snap.votedBy !== undefined ? { votedBy: snap.votedBy } : {}),
        updatedAt: stamp,
        updatedBy: ctx.user.name,
      })
      .where(eq(rulesetItemsTable.id, targetRev.itemId));

    await ctx.db
      .update(itemRevisionsTable)
      .set({
        reverted: true,
        revertedBy: ctx.user.name,
        revertReason: reason,
      })
      .where(eq(itemRevisionsTable.id, revisionId));

    await ctx.db.insert(itemRevisionsTable).values({
      ...revertEntry,
      beforeValue: revertEntry.beforeValue ?? null,
      afterValue: revertEntry.afterValue ?? null,
      previousSnapshot: null,
      reverted: null,
      revertedBy: null,
      revertReason: revertEntry.revertReason ?? null,
    });

    res.json({ ok: true });
  });

  app.delete('/api/revisions/:id', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'delete_items', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing delete_items permission.' });
      return;
    }

    const revisionId = String(req.params['id'] || '');
    await ctx.db.delete(itemRevisionsTable).where(eq(itemRevisionsTable.id, revisionId));
    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // Admin User Status & Dynamic Role Management
  // ------------------------------------------------------------------
  app.patch('/api/admin/users/:id/status', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing manage_users permission.' });
      return;
    }

    const targetId = String(req.params['id'] || '');
    const status = (req.body as { status?: User['status'] }).status;
    if (status !== 'Active' && status !== 'Pending' && status !== 'Denied' && status !== 'Inactive') {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    if (targetId === ctx.user.id && status !== 'Active') {
      res.status(400).json({ error: 'You cannot deactivate your own Admin account.' });
      return;
    }

    await ctx.db.update(usersTable).set({ status }).where(eq(usersTable.id, targetId));
    if (status !== 'Active') {
      await ctx.db.delete(userSessionsTable).where(eq(userSessionsTable.userId, targetId));
    }
    res.json({ ok: true });
  });

  app.patch('/api/admin/users/:id/roles', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing manage_users permission.' });
      return;
    }

    const targetId = String(req.params['id'] || '');
    const role = typeof (req.body as { role?: string }).role === 'string'
      ? (req.body as { role: string }).role.trim()
      : '';
    if (!role) {
      res.status(400).json({ error: 'Missing role name.' });
      return;
    }

    const [targetRow] = await ctx.db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, targetId));
    if (!targetRow) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (targetId === ctx.user.id && role === 'Admin' && targetRow.roles.includes('Admin')) {
      res.status(400).json({ error: 'You cannot remove your own Admin role.' });
      return;
    }

    const exists = targetRow.roles.includes(role);
    let nextRoles = exists
      ? targetRow.roles.filter((r) => r !== role)
      : [...targetRow.roles, role];
    if (nextRoles.length === 0) nextRoles = ['Player'];

    await ctx.db
      .update(usersTable)
      .set({ roles: nextRoles })
      .where(eq(usersTable.id, targetId));

    res.json({ ok: true, roles: nextRoles });
  });

  app.post('/api/admin/roles', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing manage_users permission.' });
      return;
    }

    const body = req.body as {
      name?: string;
      description?: string;
      permissions?: Permission[];
    };
    const trimmedName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!trimmedName) {
      res.status(400).json({ error: 'Please enter a role name.' });
      return;
    }
    const duplicate = ctx.roleDefinitions.some(
      (d) => d.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      res.status(409).json({ error: `A role named "${trimmedName}" already exists.` });
      return;
    }

    const perms = Array.isArray(body.permissions)
      ? body.permissions.filter((p): p is Permission => ALL_PERMISSIONS.includes(p))
      : [];

    const newRole: RoleDefinition = {
      name: trimmedName,
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : 'Custom role configured in the Admin Panel.',
      permissions: perms,
      isSystem: false,
    };

    await ctx.db.insert(roleDefinitionsTable).values({
      ...newRole,
      isSystem: false,
    });

    res.status(201).json({ ok: true, role: newRole });
  });

  app.patch('/api/admin/roles/:name', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing manage_users permission.' });
      return;
    }

    const roleName = decodeURIComponent(String(req.params['name'] || ''));
    const [roleRow] = await ctx.db
      .select()
      .from(roleDefinitionsTable)
      .where(eq(roleDefinitionsTable.name, roleName));
    if (!roleRow) {
      res.status(404).json({ error: 'Role not found.' });
      return;
    }

    const body = req.body as {
      description?: string;
      togglePermission?: Permission;
    };

    let nextDescription = roleRow.description;
    if (typeof body.description === 'string') {
      nextDescription = body.description;
    }

    let nextPermissions = roleRow.permissions;
    if (body.togglePermission && ALL_PERMISSIONS.includes(body.togglePermission)) {
      if (!(roleName === 'Admin' && body.togglePermission === 'manage_users')) {
        const hasPerm = nextPermissions.includes(body.togglePermission);
        nextPermissions = hasPerm
          ? nextPermissions.filter((p) => p !== body.togglePermission)
          : [...nextPermissions, body.togglePermission];
      }
    }

    await ctx.db
      .update(roleDefinitionsTable)
      .set({ description: nextDescription, permissions: nextPermissions })
      .where(eq(roleDefinitionsTable.name, roleName));

    res.json({ ok: true });
  });

  app.delete('/api/admin/roles/:name', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing manage_users permission.' });
      return;
    }

    const roleName = decodeURIComponent(String(req.params['name'] || ''));
    const [roleRow] = await ctx.db
      .select()
      .from(roleDefinitionsTable)
      .where(eq(roleDefinitionsTable.name, roleName));
    if (!roleRow || roleRow.isSystem) {
      res.status(400).json({ error: 'System roles cannot be deleted.' });
      return;
    }

    await ctx.db.delete(roleDefinitionsTable).where(eq(roleDefinitionsTable.name, roleName));

    const allUsers = await ctx.db.select().from(usersTable);
    for (const u of allUsers) {
      if (u.roles.includes(roleName)) {
        const remaining = u.roles.filter((r) => r !== roleName);
        await ctx.db
          .update(usersTable)
          .set({ roles: remaining.length > 0 ? remaining : ['Player'] })
          .where(eq(usersTable.id, u.id));
      }
    }

    res.json({ ok: true });
  });

  // ------------------------------------------------------------------
  // Admin Canon Sync & Snapshot Export / Import (Preview -> Production)
  // ------------------------------------------------------------------
  app.post('/api/admin/canon/sync-seed', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (
      !ctx.user.roles.includes('Admin') ||
      !hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)
    ) {
      res.status(403).json({ error: 'Only Administrators may run canon sync.' });
      return;
    }

    const result = await syncMissingBundledCanon(ctx.db);
    res.json({ ok: true, result });
  });

  app.get('/api/admin/canon/export', async (req, res) => {
    const db = getDb();
    if (!db) {
      res.status(503).json({ error: 'Database is not configured yet.' });
      return;
    }

    await ensureSchemaAndSeed(db);
    const user = await resolveSessionUser(req, db);
    if (!user) {
      res.status(401).json({ error: 'Sign in as an Administrator to export canon snapshots.' });
      return;
    }

    const roleRows = await db.select().from(roleDefinitionsTable);
    const roleDefinitions = roleRows.map(mapDbRoleDef);
    if (
      !user.roles.includes('Admin') ||
      !hasPermission(user, 'manage_users', roleDefinitions)
    ) {
      res.status(403).json({ error: 'Only Administrators may export canon snapshots.' });
      return;
    }

    const includeNonPublished = req.query['includeNonPublished'] === 'true';
    const snapshot = await buildCanonSnapshot(db, user.name, includeNonPublished);
    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="codex-canon-snapshot-${dateStamp}.json"`
    );
    res.json(snapshot);
  });

  app.post('/api/admin/canon/import', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (
      !ctx.user.roles.includes('Admin') ||
      !hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)
    ) {
      res.status(403).json({ error: 'Only Administrators may import canon snapshots.' });
      return;
    }

    const body = req.body as {
      snapshot?: unknown;
      mode?: unknown;
      dryRun?: unknown;
      batchLabel?: unknown;
    };

    const mode = body.mode === 'upsert' ? 'upsert' : 'additive';
    const dryRun = Boolean(body.dryRun);
    const batchLabel = typeof body.batchLabel === 'string' ? body.batchLabel : undefined;

    const validated = validateCanonSnapshotPayload(body.snapshot);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const summary = await applyCanonSnapshot(ctx.db, validated.snapshot, {
      mode,
      dryRun,
      actor: ctx.user,
      batchLabel,
    });
    res.json({ ok: true, summary });
  });

  // Global JSON error fallback for /api/*
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return app;
}

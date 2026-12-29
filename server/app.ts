import crypto from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import { and, desc, eq, lte, ne } from 'drizzle-orm';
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
  ALCHEMY_RECIPES,
  COMBAT_CALLS,
  CRAFTING_MATERIALS,
  GAME_SIGNALS,
  HERBS_DATA,
  INITIAL_ITEM_REVISIONS,
  INITIAL_RULESET_CHANGELOGS,
  INITIAL_RULES_ITEMS,
  INITIAL_VERSIONS,
  MUNDANE_CRAFT_RECIPES,
} from '../src/data/larpData.js';
import { inferEntityType } from '../src/data/callsSignalsSeed.js';
import {
  alchemyRecipesTable,
  combatCallsTable,
  committeeCommentsTable,
  craftingMaterialsTable,
  craftingRecipesTable,
  gameSignalsTable,
  herbsTable,
  itemRevisionsTable,
  reviewVotesTable,
  roleDefinitionsTable,
  rulesTable,
  rulesetChangelogsTable,
  rulesetVersionsTable,
  userRolesTable,
  userSessionsTable,
  usersTable,
} from '../src/db/schema.js';
import { CodexDatabase, getDb, getPool, isDatabaseConfigured } from './db/client.js';
import {
  ensureSchemaAndSeed,
  getAdminBootstrapEmail,
  getMaintenanceStatus,
  syncMissingBundledCanon,
  withMaintenance,
} from './db/init.js';
import {
  hasValidSchemaInspectorToken,
  inspectPublicSchema,
} from './db/inspect.js';
import {
  deleteDomainEntity,
  findDomainEntityById,
  formatDateOnly,
  formatDateTimeStamp,
  loadDomainCatalog,
  loadUserById,
  loadUsersWithRoles,
  parseCallMetaFromText,
  parseCraftingRecipeMetaFromText,
  parseHerbMetaFromText,
  parseMaterialMetaFromText,
  parseRecipeMetaFromText,
  parseSignalMetaFromText,
  resolveVersionId,
  setUserRoles,
  syncCraftingRecipeMaterials,
  syncEntityTags,
  syncRecipeHerbs,
  updateDomainStatus,
} from './db/entities.js';
import {
  loadWorkbenchItemDetail,
  queryPaginatedWorkbenchItems,
} from './db/workbench.js';
import {
  loadRevisionDetail,
  queryPaginatedChangelogs,
  queryPaginatedRevisions,
} from './db/history.js';
import { queryPaginatedAdminUsers } from './db/adminUsers.js';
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
  signSessionHandoff,
  signSessionId,
  verifyNoticePayload,
  verifySessionHandoff,
  verifySignedOAuthState,
  verifySignedSessionCookie,
} from './auth/oauthState.js';

function getCookieBase(req: Request, path = '/') {
  const isHttps = getAppUrl(req).startsWith('https://');
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path,
  };
}

function getSessionCookieBase(req: Request, path = '/') {
  const base = getCookieBase(req, path);
  return {
    ...base,
    ...(base.secure ? { partitioned: true } : {}),
  };
}

function mapDbRevision(row: typeof itemRevisionsTable.$inferSelect): ItemRevision {
  return {
    id: row.id,
    itemId: row.entityId,
    itemCode: row.itemCode,
    itemTitle: row.itemTitle,
    rulesetVersion: row.rulesetVersion,
    revisionNumber: row.revisionNumber,
    changeType: row.changeType,
    summary: row.summary,
    beforeValue: row.beforeValue ?? undefined,
    afterValue: row.afterValue ?? undefined,
    previousSnapshot: row.previousSnapshot ?? undefined,
    authorId: row.authorId ?? 'system',
    authorName: row.authorName,
    authorRoles: row.authorRoles,
    createdAt: formatDateTimeStamp(row.createdAt),
    reverted: row.reverted || undefined,
    revertedBy: row.revertedBy ?? undefined,
    revertReason: row.revertReason ?? undefined,
  };
}

function mapDbComment(row: typeof committeeCommentsTable.$inferSelect): CommitteeComment {
  return {
    id: row.id,
    itemId: row.entityId,
    authorId: row.authorId ?? 'system',
    authorName: row.authorName,
    authorRoles: row.authorRoles,
    content: row.content,
    originalContent: row.originalContent ?? undefined,
    createdAt: formatDateTimeStamp(row.createdAt),
    moderated: row.moderated || undefined,
    moderatedBy: row.moderatedBy ?? undefined,
    moderatedReason: row.moderatedReason ?? undefined,
    moderatedAt: row.moderatedAt ? formatDateTimeStamp(row.moderatedAt) : undefined,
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

  const expiresMs =
    session.expiresAt instanceof Date
      ? session.expiresAt.getTime()
      : new Date(session.expiresAt).getTime();

  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    await db.delete(userSessionsTable).where(eq(userSessionsTable.id, sessionId));
    return null;
  }

  const user = await loadUserById(db, session.userId);
  if (!user || user.status !== 'Active') return null;

  // Slide session expiry forward at most once per day so active sessions stay logged in
  if (expiresMs - Date.now() < SESSION_TTL_MS - 24 * 60 * 60 * 1000) {
    await db
      .update(userSessionsTable)
      .set({ expiresAt: new Date(Date.now() + SESSION_TTL_MS) })
      .where(eq(userSessionsTable.id, sessionId));
  }

  return user;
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
  const [user, roleRows] = await Promise.all([
    resolveSessionUser(req, db),
    db.select().from(roleDefinitionsTable),
  ]);
  if (!user) {
    res.status(401).json({ error: 'Sign in with an approved account to perform this action.' });
    return null;
  }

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
  // Lightweight Status / Maintenance Polling Endpoint (Never Mutates DB)
  // ------------------------------------------------------------------
  app.get('/api/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const maintenance = getMaintenanceStatus();
    res.json({
      ok: true,
      maintenance: maintenance.active,
      message: maintenance.message,
      startedAt: maintenance.startedAt,
      dbConfigured: isDatabaseConfigured(),
      authProviders: listAuthProviders(),
    });
  });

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

      const now = new Date();
      const adminEmail = getAdminBootstrapEmail();
      const isBootstrapAdmin = identity.email === adminEmail;

      const allUserRows = await db.select().from(usersTable);
      let userRow =
        allUserRows.find(
          (u) =>
            u.authProvider === identity.provider && u.authSubject === identity.subject
        ) ??
        allUserRows.find((u) => u.email.toLowerCase() === identity.email);

      let userId: string;
      let userStatus: User['status'];
      let userEmail: string;
      let userName: string;

      if (!userRow) {
        userId = `u-${crypto.randomUUID().slice(0, 12)}`;
        userStatus = isBootstrapAdmin ? 'Active' : 'Pending';
        userEmail = identity.email;
        userName = identity.name;

        await db.insert(usersTable).values({
          id: userId,
          name: userName,
          email: userEmail,
          plin: null,
          authProvider: identity.provider,
          authSubject: identity.subject,
          status: userStatus,
          createdAt: now,
          lastActive: now,
        });
        await setUserRoles(db, userId, isBootstrapAdmin ? ['Admin'] : ['Player']);
      } else {
        userId = userRow.id;
        userEmail = userRow.email;
        userStatus = isBootstrapAdmin ? 'Active' : userRow.status;
        userName =
          userRow.name === 'Codex Admin' && identity.name ? identity.name : userRow.name;

        await db
          .update(usersTable)
          .set({
            name: userName,
            authProvider: identity.provider,
            authSubject: identity.subject,
            status: userStatus,
            lastActive: now,
          })
          .where(eq(usersTable.id, userId));

        if (isBootstrapAdmin) {
          const currentRoles = await db
            .select({ roleName: userRolesTable.roleName })
            .from(userRolesTable)
            .where(eq(userRolesTable.userId, userId));
          if (!currentRoles.some((r) => r.roleName === 'Admin')) {
            await setUserRoles(db, userId, ['Admin', ...currentRoles.map((r) => r.roleName)]);
          }
        }
      }

      if (userStatus !== 'Active') {
        res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieBase(req, '/'));
        res.clearCookie(SESSION_COOKIE_NAME, getCookieBase(req, '/'));
        res.cookie(
          AUTH_NOTICE_COOKIE_NAME,
          signNoticePayload({
            status: userStatus,
            email: userEmail,
            name: userName,
          }),
          {
            ...getCookieBase(req, '/'),
            maxAge: 5 * 60 * 1000,
          }
        );
        res.type('html').send(renderOAuthCallbackHtml(true));
        return;
      }

      // Prune expired sessions globally so dead rows never accumulate
      await db.delete(userSessionsTable).where(lte(userSessionsTable.expiresAt, now));

      const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
      const existingCookieSessionId = verifySignedSessionCookie(
        req.cookies?.[SESSION_COOKIE_NAME] as string | undefined
      );

      let sessionId: string;
      let reusedSession = false;

      if (existingCookieSessionId) {
        const [matchingSession] = await db
          .select()
          .from(userSessionsTable)
          .where(
            and(
              eq(userSessionsTable.id, existingCookieSessionId),
              eq(userSessionsTable.userId, userId),
              eq(userSessionsTable.provider, identity.provider)
            )
          );
        const matchExpiresMs = matchingSession
          ? matchingSession.expiresAt instanceof Date
            ? matchingSession.expiresAt.getTime()
            : new Date(matchingSession.expiresAt).getTime()
          : 0;
        if (matchingSession && Number.isFinite(matchExpiresMs) && matchExpiresMs > Date.now()) {
          sessionId = matchingSession.id;
          reusedSession = true;
          await db
            .update(userSessionsTable)
            .set({ expiresAt })
            .where(eq(userSessionsTable.id, sessionId));
        } else {
          sessionId = crypto.randomBytes(32).toString('hex');
        }
      } else {
        sessionId = crypto.randomBytes(32).toString('hex');
      }

      if (!reusedSession) {
        await db.insert(userSessionsTable).values({
          id: sessionId,
          userId,
          provider: identity.provider,
          expiresAt,
          createdAt: now,
        });
      }

      // Keep at most one active session per (user, provider) so rows don't stack up
      await db
        .delete(userSessionsTable)
        .where(
          and(
            eq(userSessionsTable.userId, userId),
            eq(userSessionsTable.provider, identity.provider),
            ne(userSessionsTable.id, sessionId)
          )
        );

      res.clearCookie(AUTH_NOTICE_COOKIE_NAME, getCookieBase(req, '/'));
      res.cookie(SESSION_COOKIE_NAME, signSessionId(sessionId), {
        ...getSessionCookieBase(req, '/'),
        maxAge: SESSION_TTL_MS,
      });
      res.type('html').send(renderOAuthCallbackHtml(true, undefined, signSessionHandoff(sessionId)));
    } catch (err) {
      console.error('OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'Sign-in could not be completed.'));
    }
  });

  // Sets the partitioned HttpOnly session cookie inside the opener window's cookie partition
  // (needed so embedded previews like AI Studio keep the session across page refreshes).
  app.post('/api/auth/session/claim', async (req, res) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const db = getDb();
    if (!db) {
      res.status(503).json({ error: 'Database is not configured.' });
      return;
    }

    const handoff = (req.body as { handoff?: string } | undefined)?.handoff;
    const sessionId = verifySessionHandoff(handoff);
    if (!sessionId) {
      res.status(401).json({ error: 'Invalid or expired sign-in handoff.' });
      return;
    }

    await ensureSchemaAndSeed(db);
    const [session] = await db
      .select()
      .from(userSessionsTable)
      .where(eq(userSessionsTable.id, sessionId));

    const expiresMs = session
      ? session.expiresAt instanceof Date
        ? session.expiresAt.getTime()
        : new Date(session.expiresAt).getTime()
      : 0;

    if (!session || !Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
      res.status(401).json({ error: 'Session is no longer active.' });
      return;
    }

    const user = await loadUserById(db, session.userId);
    if (!user || user.status !== 'Active') {
      res.status(403).json({ error: 'Account is not active.' });
      return;
    }

    res.clearCookie(AUTH_NOTICE_COOKIE_NAME, getCookieBase(req, '/'));
    res.cookie(SESSION_COOKIE_NAME, signSessionId(sessionId), {
      ...getSessionCookieBase(req, '/'),
      maxAge: SESSION_TTL_MS,
    });
    res.json({ ok: true });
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

    res.clearCookie(SESSION_COOKIE_NAME, getSessionCookieBase(req, '/'));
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
        herbs: HERBS_DATA,
        alchemyRecipes: ALCHEMY_RECIPES,
        craftingMaterials: CRAFTING_MATERIALS,
        craftingRecipes: MUNDANE_CRAFT_RECIPES,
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

      const [roleRows, versionRows, changelogRows, catalog, revisionRows, commentRows] =
        await Promise.all([
          db.select().from(roleDefinitionsTable),
          db.select().from(rulesetVersionsTable),
          db.select().from(rulesetChangelogsTable),
          loadDomainCatalog(db),
          db.select().from(itemRevisionsTable).orderBy(desc(itemRevisionsTable.createdAt)),
          db.select().from(committeeCommentsTable),
        ]);

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      const allRevisions = revisionRows.map(mapDbRevision);
      const allComments = commentRows.map(mapDbComment);

      const visibleItems = catalog.items.filter((item) =>
        canInspectItem(item, currentUser, roleDefinitions, allRevisions)
      );
      const visibleItemIds = new Set(visibleItems.map((i) => i.id));

      const includeHistoryOrCommittee =
        canAccessHistoryPage(currentUser, roleDefinitions) ||
        canAccessCommitteePage(currentUser, roleDefinitions);

      const visibleRevisions = includeHistoryOrCommittee
        ? allRevisions.filter((rev) => {
            const linked = catalog.items.find((i) => i.id === rev.itemId);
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
          visibleUsers = await loadUsersWithRoles(db);
        } else if (canAccessCommitteePage(currentUser, roleDefinitions)) {
          const allUsers = await loadUsersWithRoles(db);
          visibleUsers = allUsers.map((u) => ({
            ...u,
            email: u.id === currentUser.id ? u.email : '',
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
        items: visibleItems,
        combatCalls: catalog.combatCalls,
        gameSignals: catalog.gameSignals,
        herbs: catalog.herbs,
        alchemyRecipes: catalog.alchemyRecipes,
        craftingMaterials: catalog.craftingMaterials,
        craftingRecipes: catalog.craftingRecipes,
        comments: visibleComments,
        revisions: visibleRevisions,
        users: visibleUsers,
      });
    } catch (err) {
      console.error('Bootstrap error:', err);
      const maintenance = getMaintenanceStatus();
      res.status(503).json({
        maintenance: true,
        error:
          maintenance.message ||
          'Codex is temporarily updating its database. This page will reload automatically when ready.',
      });
    }
  });

  // ------------------------------------------------------------------
  // Server-Paginated Workbench Item List & Item Detail
  // ------------------------------------------------------------------
  app.get('/api/items', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const pool = getPool();
    if (!db || !pool) {
      res.status(503).json({ error: 'Database (DATABASE_URL) is not configured yet.' });
      return;
    }

    try {
      await ensureSchemaAndSeed(db);
      const [currentUser, roleRows] = await Promise.all([
        resolveSessionUser(req, db),
        db.select().from(roleDefinitionsTable),
      ]);
      if (!currentUser) {
        res.status(401).json({ error: 'Sign in with an approved account to access rulings.' });
        return;
      }

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      if (!canAccessCommitteePage(currentUser, roleDefinitions)) {
        res.status(403).json({ error: 'Insufficient permissions to access the Committee Workbench.' });
        return;
      }

      const rawPage = Number(req.query['page']);
      const rawLimit = Number(req.query['limit']);
      const q = typeof req.query['q'] === 'string' ? req.query['q'] : '';
      const category = typeof req.query['category'] === 'string' ? req.query['category'] : undefined;
      const kind = typeof req.query['kind'] === 'string' ? req.query['kind'] : undefined;
      const status = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;
      const edition = typeof req.query['edition'] === 'string' ? req.query['edition'] : undefined;
      const sortKey = typeof req.query['sortKey'] === 'string' ? req.query['sortKey'] : undefined;
      const sortDir = typeof req.query['sortDir'] === 'string' ? req.query['sortDir'] : undefined;
      const includeFacets = req.query['includeFacets'] !== '0';

      const payload = await queryPaginatedWorkbenchItems(pool, {
        currentUser,
        roleDefinitions,
        page: Number.isFinite(rawPage) ? rawPage : 1,
        limit: Number.isFinite(rawLimit) ? rawLimit : 25,
        q,
        category,
        kind,
        status,
        edition,
        sortKey,
        sortDir,
        includeFacets,
      });

      res.json(payload);
    } catch (err) {
      console.error('Paginated items error:', err);
      res.status(500).json({ error: 'Failed to load workbench items.' });
    }
  });

  app.get('/api/items/:id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const pool = getPool();
    if (!db || !pool) {
      res.status(503).json({ error: 'Database (DATABASE_URL) is not configured yet.' });
      return;
    }

    try {
      await ensureSchemaAndSeed(db);
      const [currentUser, roleRows] = await Promise.all([
        resolveSessionUser(req, db),
        db.select().from(roleDefinitionsTable),
      ]);
      if (!currentUser) {
        res.status(401).json({ error: 'Sign in with an approved account to inspect this item.' });
        return;
      }

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      if (!canAccessCommitteePage(currentUser, roleDefinitions)) {
        res.status(403).json({ error: 'Insufficient permissions to inspect workbench items.' });
        return;
      }

      const itemId = String(req.params['id'] || '').trim();
      if (!itemId) {
        res.status(400).json({ error: 'Missing item id.' });
        return;
      }

      const result = await loadWorkbenchItemDetail(
        db,
        pool,
        itemId,
        currentUser,
        roleDefinitions
      );

      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Rule item not found.' });
        return;
      }
      if (result.status === 'forbidden') {
        res.status(403).json({ error: 'You do not have permission to inspect this item.' });
        return;
      }

      res.json({
        item: result.item,
        comments: result.comments,
        revisions: result.revisions,
        proposer: result.proposer,
        relatedItems: result.relatedItems,
      });
    } catch (err) {
      console.error('Item detail error:', err);
      res.status(500).json({ error: 'Failed to load item details.' });
    }
  });

  // ------------------------------------------------------------------
  // Server-Paginated History & Audit (Revisions & Ruleset Changelogs)
  // ------------------------------------------------------------------
  app.get('/api/revisions', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const pool = getPool();
    if (!db || !pool) {
      res.status(503).json({ error: 'Database (DATABASE_URL) is not configured yet.' });
      return;
    }

    try {
      await ensureSchemaAndSeed(db);
      const [currentUser, roleRows] = await Promise.all([
        resolveSessionUser(req, db),
        db.select().from(roleDefinitionsTable),
      ]);
      if (!currentUser) {
        res.status(401).json({ error: 'Sign in with an approved account to view revision history.' });
        return;
      }

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      if (!canAccessHistoryPage(currentUser, roleDefinitions)) {
        res.status(403).json({ error: 'Insufficient permissions to access History & Audit.' });
        return;
      }

      const rawPage = Number(req.query['page']);
      const rawLimit = Number(req.query['limit']);
      const q = typeof req.query['q'] === 'string' ? req.query['q'] : '';
      const version = typeof req.query['version'] === 'string' ? req.query['version'] : undefined;
      const changeType =
        typeof req.query['changeType'] === 'string' ? req.query['changeType'] : undefined;
      const author = typeof req.query['author'] === 'string' ? req.query['author'] : undefined;
      const sortKey = typeof req.query['sortKey'] === 'string' ? req.query['sortKey'] : undefined;
      const sortDir = typeof req.query['sortDir'] === 'string' ? req.query['sortDir'] : undefined;
      const includeFacets = req.query['includeFacets'] !== '0';

      const payload = await queryPaginatedRevisions(pool, {
        currentUser,
        roleDefinitions,
        page: Number.isFinite(rawPage) ? rawPage : 1,
        limit: Number.isFinite(rawLimit) ? rawLimit : 25,
        q,
        version,
        changeType,
        author,
        sortKey,
        sortDir,
        includeFacets,
      });

      res.json(payload);
    } catch (err) {
      console.error('Paginated revisions error:', err);
      res.status(500).json({ error: 'Failed to load revision history.' });
    }
  });

  app.get('/api/revisions/:id', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const pool = getPool();
    if (!db || !pool) {
      res.status(503).json({ error: 'Database (DATABASE_URL) is not configured yet.' });
      return;
    }

    try {
      await ensureSchemaAndSeed(db);
      const [currentUser, roleRows] = await Promise.all([
        resolveSessionUser(req, db),
        db.select().from(roleDefinitionsTable),
      ]);
      if (!currentUser) {
        res.status(401).json({ error: 'Sign in with an approved account to inspect revisions.' });
        return;
      }

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      if (!canAccessHistoryPage(currentUser, roleDefinitions)) {
        res.status(403).json({ error: 'Insufficient permissions to inspect revision history.' });
        return;
      }

      const revisionId = String(req.params['id'] || '').trim();
      if (!revisionId) {
        res.status(400).json({ error: 'Missing revision id.' });
        return;
      }

      const result = await loadRevisionDetail(
        db,
        pool,
        revisionId,
        currentUser,
        roleDefinitions
      );

      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Revision entry not found.' });
        return;
      }
      if (result.status === 'forbidden') {
        res.status(403).json({ error: 'You do not have permission to inspect this revision.' });
        return;
      }

      res.json({
        revision: result.revision,
        isRevertible: result.isRevertible,
        linkedItem: result.linkedItem,
        relatedItems: result.relatedItems,
      });
    } catch (err) {
      console.error('Revision detail error:', err);
      res.status(500).json({ error: 'Failed to load revision details.' });
    }
  });

  app.get('/api/changelogs', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const pool = getPool();
    if (!db || !pool) {
      res.status(503).json({ error: 'Database (DATABASE_URL) is not configured yet.' });
      return;
    }

    try {
      await ensureSchemaAndSeed(db);
      const [currentUser, roleRows] = await Promise.all([
        resolveSessionUser(req, db),
        db.select().from(roleDefinitionsTable),
      ]);
      if (!currentUser) {
        res.status(401).json({ error: 'Sign in with an approved account to view ruleset changelogs.' });
        return;
      }

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      if (!canAccessHistoryPage(currentUser, roleDefinitions)) {
        res.status(403).json({ error: 'Insufficient permissions to access History & Audit.' });
        return;
      }

      const rawPage = Number(req.query['page']);
      const rawLimit = Number(req.query['limit']);
      const q = typeof req.query['q'] === 'string' ? req.query['q'] : '';
      const version = typeof req.query['version'] === 'string' ? req.query['version'] : undefined;
      const sortKey = typeof req.query['sortKey'] === 'string' ? req.query['sortKey'] : undefined;
      const sortDir = typeof req.query['sortDir'] === 'string' ? req.query['sortDir'] : undefined;
      const includeFacets = req.query['includeFacets'] !== '0';

      const payload = await queryPaginatedChangelogs(pool, {
        currentUser,
        roleDefinitions,
        page: Number.isFinite(rawPage) ? rawPage : 1,
        limit: Number.isFinite(rawLimit) ? rawLimit : 25,
        q,
        version,
        sortKey,
        sortDir,
        includeFacets,
      });

      res.json(payload);
    } catch (err) {
      console.error('Paginated changelogs error:', err);
      res.status(500).json({ error: 'Failed to load ruleset changelogs.' });
    }
  });

  // ------------------------------------------------------------------
  // Domain Entity Proposals, Edits, Status, Voting & Deletion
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
      itemKind?: string;
    }>;

    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const titleNl = typeof body.titleNl === 'string' ? body.titleNl.trim() : '';
    const titleEn = typeof body.titleEn === 'string' ? body.titleEn.trim() : '';
    const contentNl = typeof body.contentNl === 'string' ? body.contentNl : '';
    const contentEn = typeof body.contentEn === 'string' ? body.contentEn : '';
    const category = body.category;
    const sectionRef = typeof body.sourceBook === 'string' ? body.sourceBook : 'Core Rulebook';
    const versionLabel = typeof body.version === 'string' ? body.version : 'V07-Draft';
    const tags = Array.isArray(body.tags)
      ? body.tags.filter((t): t is string => typeof t === 'string')
      : [];

    if (!code || !titleNl || !category) {
      res.status(400).json({ error: 'Missing required rule proposal fields.' });
      return;
    }

    const entityType = inferEntityType(code, body.itemKind);
    const idPrefix =
      entityType === 'combat_call'
        ? 'call'
        : entityType === 'game_signal'
        ? 'sig'
        : entityType === 'herb'
        ? 'herb'
        : entityType === 'alchemy_recipe'
        ? 'alc'
        : entityType === 'crafting_material'
        ? 'mat'
        : entityType === 'crafting_recipe'
        ? 'mcr'
        : 'rule';
    const id = `${idPrefix}-${crypto.randomUUID().slice(0, 12)}`;
    const versionId = await resolveVersionId(ctx.db, versionLabel);
    const now = new Date();

    let storedContentNl = contentNl;
    let storedContentEn = contentEn;

    if (entityType === 'combat_call') {
      const parsed = parseCallMetaFromText(contentNl, contentEn);
      storedContentNl = parsed.descriptionNl;
      storedContentEn = parsed.descriptionEn;
      await ctx.db.insert(combatCallsTable).values({
        id,
        code,
        name: titleNl,
        callType: parsed.callType,
        damageOrDurationNl: parsed.damageOrDurationNl,
        damageOrDurationEn: parsed.damageOrDurationEn,
        mindAffecting: parsed.mindAffecting,
        descriptionNl: storedContentNl,
        descriptionEn: storedContentEn,
        categorySlug: category,
        versionId,
        sectionRef,
        status: 'Draft',
        sortOrder: 999,
        createdById: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      });
    } else if (entityType === 'game_signal') {
      const parsed = parseSignalMetaFromText(contentNl, contentEn);
      storedContentNl = parsed.descriptionNl;
      storedContentEn = parsed.descriptionEn;
      await ctx.db.insert(gameSignalsTable).values({
        id,
        code,
        name: titleNl,
        whoCanCall: parsed.whoCanCall,
        descriptionNl: storedContentNl,
        descriptionEn: storedContentEn,
        categorySlug: category,
        versionId,
        sectionRef,
        status: 'Draft',
        sortOrder: 999,
        createdById: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      });
    } else if (entityType === 'herb') {
      const parsed = parseHerbMetaFromText(contentNl, contentEn);
      storedContentNl = parsed.loreNl;
      storedContentEn = parsed.loreEn;
      await ctx.db.insert(herbsTable).values({
        id,
        code,
        name: titleNl.replace(/^Nieuw Kruid:\s*/i, '').trim() || titleNl,
        rarity: parsed.rarity,
        primarySkill: parsed.primarySkill,
        replacesInspirationAt: parsed.replacesInspirationAt,
        loreNl: storedContentNl,
        loreEn: storedContentEn,
        categorySlug: category,
        versionId,
        sectionRef,
        status: 'Draft',
        sortOrder: 999,
        createdById: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      });
    } else if (entityType === 'alchemy_recipe') {
      const parsed = parseRecipeMetaFromText(contentNl, contentEn);
      storedContentNl = parsed.effectNl;
      storedContentEn = parsed.effectEn;
      await ctx.db.insert(alchemyRecipesTable).values({
        id,
        code,
        name: titleNl.replace(/^Nieuw Recept:\s*/i, '').trim() || titleNl,
        skillId: parsed.skillId,
        skillName: parsed.skillName,
        tier: parsed.tier,
        inspiration: parsed.inspiration,
        effectNl: storedContentNl,
        effectEn: storedContentEn,
        categorySlug: category,
        versionId,
        sectionRef,
        status: 'Draft',
        sortOrder: 999,
        createdById: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      });
      await syncRecipeHerbs(ctx.db, id, parsed.ingredients);
    } else if (entityType === 'crafting_material') {
      const parsed = parseMaterialMetaFromText(contentNl, contentEn);
      storedContentNl = parsed.notesNl;
      storedContentEn = parsed.notesEn;
      await ctx.db.insert(craftingMaterialsTable).values({
        id,
        code,
        name: titleNl.replace(/^(?:Nieuw Materiaal|Materiaal):\s*/i, '').trim() || titleNl,
        rarity: parsed.rarity,
        inspirationCost: parsed.inspirationCost,
        imbueCap: parsed.imbueCap,
        requiredSkill: parsed.requiredSkill,
        skillId: parsed.skillId,
        notesNl: storedContentNl,
        notesEn: storedContentEn,
        categorySlug: category,
        versionId,
        sectionRef,
        status: 'Draft',
        sortOrder: 999,
        createdById: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      });
    } else if (entityType === 'crafting_recipe') {
      const parsed = parseCraftingRecipeMetaFromText(contentNl, contentEn);
      storedContentNl = parsed.effectNl;
      storedContentEn = parsed.effectEn;
      await ctx.db.insert(craftingRecipesTable).values({
        id,
        code,
        name:
          titleNl.replace(/^(?:Nieuw Voorwerp|Voorwerp|Recept):\s*/i, '').trim() ||
          titleNl,
        requiredSkill: parsed.requiredSkill,
        skillId: parsed.skillId,
        cost: parsed.cost,
        effectNl: storedContentNl,
        effectEn: storedContentEn,
        categorySlug: category,
        versionId,
        sectionRef,
        status: 'Draft',
        sortOrder: 999,
        createdById: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      });
      await syncCraftingRecipeMaterials(ctx.db, id, parsed.materials);
    } else {
      await ctx.db.insert(rulesTable).values({
        id,
        code,
        titleNl,
        titleEn: titleEn || titleNl,
        bodyNl: contentNl,
        bodyEn: contentEn,
        categorySlug: category,
        versionId,
        sectionRef,
        status: 'Draft',
        sortOrder: 999,
        createdById: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      });
    }

    await syncEntityTags(ctx.db, entityType, id, tags);

    const newItem: RulesetItem = {
      id,
      code,
      titleNl,
      titleEn: titleEn || titleNl,
      category,
      itemKind: entityType,
      sourceBook: sectionRef,
      version: versionLabel,
      status: 'Draft',
      contentNl: storedContentNl,
      contentEn: storedContentEn,
      tags,
      updatedAt: formatDateOnly(now),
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

    const revId = `rev-${crypto.randomUUID().slice(0, 12)}`;
    const revRow = {
      id: revId,
      entityType,
      entityId: id,
      itemCode: newItem.code,
      itemTitle: newItem.titleNl,
      versionId,
      rulesetVersion: newItem.version,
      revisionNumber: 1,
      changeType: 'Created' as const,
      summary: isDel
        ? `Proposed deletion of existing item (${newItem.code}).`
        : `Proposed new draft ruling (${newItem.code}).`,
      beforeValue: isDel ? newItem.contentNl : null,
      afterValue: isDel ? '' : newItem.contentNl,
      previousSnapshot: null,
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      reverted: false,
      revertedBy: null,
      revertReason: null,
      createdAt: now,
    };

    await ctx.db.insert(itemRevisionsTable).values(revRow);
    res.status(201).json({ id, item: newItem, revision: mapDbRevision(revRow) });
  });

  app.patch('/api/items/:id', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    const itemId = String(req.params['id'] || '');
    const located = await findDomainEntityById(ctx.db, itemId);
    if (!located) {
      res.status(404).json({ error: 'Rule item not found.' });
      return;
    }

    const { entityType, item: target, versionId } = located;
    if (target.status !== 'Draft') {
      res.status(400).json({ error: 'Only Draft items can be edited.' });
      return;
    }

    const itemRevs = (
      await ctx.db
        .select()
        .from(itemRevisionsTable)
        .where(eq(itemRevisionsTable.entityId, itemId))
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

    const nextTitleNl = typeof updates.titleNl === 'string' ? updates.titleNl : target.titleNl;
    const nextTitleEn = typeof updates.titleEn === 'string' ? updates.titleEn : target.titleEn;
    const nextContentNl =
      typeof updates.contentNl === 'string' ? updates.contentNl : target.contentNl;
    const nextContentEn =
      typeof updates.contentEn === 'string' ? updates.contentEn : target.contentEn;
    const nextCategory = updates.category ?? target.category;
    const nextSectionRef =
      typeof updates.sourceBook === 'string' ? updates.sourceBook : target.sourceBook;
    const now = new Date();

    if (entityType === 'combat_call') {
      const parsed = parseCallMetaFromText(nextContentNl, nextContentEn, {
        callType: located.callRow?.callType,
        damageOrDurationNl: located.callRow?.damageOrDurationNl,
        damageOrDurationEn: located.callRow?.damageOrDurationEn,
        mindAffecting: located.callRow?.mindAffecting,
      });
      await ctx.db
        .update(combatCallsTable)
        .set({
          name: nextTitleNl,
          callType: parsed.callType,
          damageOrDurationNl: parsed.damageOrDurationNl,
          damageOrDurationEn: parsed.damageOrDurationEn,
          descriptionNl: parsed.descriptionNl,
          descriptionEn: parsed.descriptionEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(combatCallsTable.id, itemId));
    } else if (entityType === 'game_signal') {
      const parsed = parseSignalMetaFromText(nextContentNl, nextContentEn, {
        whoCanCall: located.signalRow?.whoCanCall,
      });
      await ctx.db
        .update(gameSignalsTable)
        .set({
          name: nextTitleNl,
          whoCanCall: parsed.whoCanCall,
          descriptionNl: parsed.descriptionNl,
          descriptionEn: parsed.descriptionEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(gameSignalsTable.id, itemId));
    } else if (entityType === 'herb') {
      const parsed = parseHerbMetaFromText(nextContentNl, nextContentEn, {
        rarity: located.herbRow?.rarity,
        primarySkill: located.herbRow?.primarySkill,
        replacesInspirationAt: located.herbRow?.replacesInspirationAt ?? null,
      });
      await ctx.db
        .update(herbsTable)
        .set({
          name: nextTitleNl.replace(/^Nieuw Kruid:\s*/i, '').trim() || nextTitleNl,
          rarity: parsed.rarity,
          primarySkill: parsed.primarySkill,
          replacesInspirationAt: parsed.replacesInspirationAt,
          loreNl: parsed.loreNl,
          loreEn: parsed.loreEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(herbsTable.id, itemId));
    } else if (entityType === 'alchemy_recipe') {
      const parsed = parseRecipeMetaFromText(nextContentNl, nextContentEn, {
        skillName: located.recipeRow?.skillName,
        tier: located.recipeRow?.tier,
        inspiration: located.recipeRow?.inspiration,
        ingredients: located.recipeIngredients,
      });
      await ctx.db
        .update(alchemyRecipesTable)
        .set({
          name: nextTitleNl.replace(/^Nieuw Recept:\s*/i, '').trim() || nextTitleNl,
          skillId: parsed.skillId,
          skillName: parsed.skillName,
          tier: parsed.tier,
          inspiration: parsed.inspiration,
          effectNl: parsed.effectNl,
          effectEn: parsed.effectEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(alchemyRecipesTable.id, itemId));
      await syncRecipeHerbs(ctx.db, itemId, parsed.ingredients);
    } else if (entityType === 'crafting_material') {
      const parsed = parseMaterialMetaFromText(nextContentNl, nextContentEn, {
        rarity: located.materialRow?.rarity ?? null,
        inspirationCost: located.materialRow?.inspirationCost,
        imbueCap: located.materialRow?.imbueCap,
        requiredSkill: located.materialRow?.requiredSkill,
        skillId: located.materialRow?.skillId ?? null,
      });
      await ctx.db
        .update(craftingMaterialsTable)
        .set({
          name: nextTitleNl.replace(/^(?:Nieuw Materiaal|Materiaal):\s*/i, '').trim() || nextTitleNl,
          rarity: parsed.rarity,
          inspirationCost: parsed.inspirationCost,
          imbueCap: parsed.imbueCap,
          requiredSkill: parsed.requiredSkill,
          skillId: parsed.skillId,
          notesNl: parsed.notesNl,
          notesEn: parsed.notesEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(craftingMaterialsTable.id, itemId));
    } else if (entityType === 'crafting_recipe') {
      const parsed = parseCraftingRecipeMetaFromText(nextContentNl, nextContentEn, {
        requiredSkill: located.craftingRecipeRow?.requiredSkill,
        skillId: located.craftingRecipeRow?.skillId,
        cost: located.craftingRecipeRow?.cost,
        materials: located.craftingRecipeMaterials,
      });
      await ctx.db
        .update(craftingRecipesTable)
        .set({
          name:
            nextTitleNl.replace(/^(?:Nieuw Voorwerp|Voorwerp|Recept):\s*/i, '').trim() ||
            nextTitleNl,
          requiredSkill: parsed.requiredSkill,
          skillId: parsed.skillId,
          cost: parsed.cost,
          effectNl: parsed.effectNl,
          effectEn: parsed.effectEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(craftingRecipesTable.id, itemId));
      await syncCraftingRecipeMaterials(ctx.db, itemId, parsed.materials);
    } else {
      await ctx.db
        .update(rulesTable)
        .set({
          titleNl: nextTitleNl,
          titleEn: nextTitleEn,
          bodyNl: nextContentNl,
          bodyEn: nextContentEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(rulesTable.id, itemId));
    }

    if (Array.isArray(updates.tags)) {
      await syncEntityTags(ctx.db, entityType, itemId, updates.tags);
    }

    // Reset votes cleanly in normalized review_votes table on content edit
    if (hadVotes) {
      await ctx.db
        .delete(reviewVotesTable)
        .where(
          and(
            eq(reviewVotesTable.entityType, entityType),
            eq(reviewVotesTable.entityId, itemId)
          )
        );
    }

    await ctx.db.insert(itemRevisionsTable).values({
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      entityType,
      entityId: itemId,
      itemCode: target.code,
      itemTitle: nextTitleNl,
      versionId,
      rulesetVersion: target.version,
      revisionNumber: nextRevNum,
      changeType: 'Content Edit',
      summary: hadVotes ? `${changeSummary} (Vote tally reset)` : changeSummary,
      beforeValue: target.contentNl,
      afterValue: nextContentNl,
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
      reverted: false,
      revertedBy: null,
      revertReason: null,
      createdAt: now,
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

    const located = await findDomainEntityById(ctx.db, itemId);
    if (!located) {
      res.status(404).json({ error: 'Rule item not found.' });
      return;
    }

    const { entityType, item: target, versionId } = located;
    if (target.status === newStatus) {
      res.json({ ok: true });
      return;
    }

    const itemRevs = (
      await ctx.db
        .select()
        .from(itemRevisionsTable)
        .where(eq(itemRevisionsTable.entityId, itemId))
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

    await updateDomainStatus(ctx.db, entityType, itemId, newStatus, ctx.user.name);

    await ctx.db.insert(itemRevisionsTable).values({
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      entityType,
      entityId: itemId,
      itemCode: target.code,
      itemTitle: target.titleNl,
      versionId,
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
      reverted: false,
      revertedBy: null,
      revertReason: null,
      createdAt: new Date(),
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
    const located = await findDomainEntityById(ctx.db, itemId);
    if (!located || located.item.status !== 'Under Review') {
      res.status(400).json({ error: 'Voting is only permitted on Under Review items.' });
      return;
    }

    const [existingVote] = await ctx.db
      .select()
      .from(reviewVotesTable)
      .where(
        and(
          eq(reviewVotesTable.entityType, located.entityType),
          eq(reviewVotesTable.entityId, itemId),
          eq(reviewVotesTable.userId, ctx.user.id)
        )
      );

    if (existingVote?.vote === vote) {
      await ctx.db
        .delete(reviewVotesTable)
        .where(
          and(
            eq(reviewVotesTable.entityType, located.entityType),
            eq(reviewVotesTable.entityId, itemId),
            eq(reviewVotesTable.userId, ctx.user.id)
          )
        );
    } else if (existingVote) {
      await ctx.db
        .update(reviewVotesTable)
        .set({ vote, updatedAt: new Date() })
        .where(
          and(
            eq(reviewVotesTable.entityType, located.entityType),
            eq(reviewVotesTable.entityId, itemId),
            eq(reviewVotesTable.userId, ctx.user.id)
          )
        );
    } else {
      await ctx.db.insert(reviewVotesTable).values({
        entityType: located.entityType,
        entityId: itemId,
        userId: ctx.user.id,
        vote,
      });
    }

    res.json({ ok: true });
  });

  app.delete('/api/items/:id', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    const itemId = String(req.params['id'] || '');
    const located = await findDomainEntityById(ctx.db, itemId);
    if (!located) {
      res.status(404).json({ error: 'Rule item not found.' });
      return;
    }

    const { entityType, item: target, versionId } = located;
    const itemRevs = (
      await ctx.db
        .select()
        .from(itemRevisionsTable)
        .where(eq(itemRevisionsTable.entityId, itemId))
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

    await deleteDomainEntity(ctx.db, entityType, itemId);
    await ctx.db
      .delete(committeeCommentsTable)
      .where(
        and(
          eq(committeeCommentsTable.entityType, entityType),
          eq(committeeCommentsTable.entityId, itemId)
        )
      );

    await ctx.db.insert(itemRevisionsTable).values({
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      entityType,
      entityId: itemId,
      itemCode: target.code,
      itemTitle: target.titleNl,
      versionId,
      rulesetVersion: target.version,
      revisionNumber: nextRevNum,
      changeType: 'Deleted',
      summary: `Removed ${target.code} from ${entityType} catalog.`,
      beforeValue: target.contentNl,
      afterValue: null,
      previousSnapshot: null,
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      reverted: false,
      revertedBy: null,
      revertReason: null,
      createdAt: new Date(),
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
    const content =
      typeof (req.body as { content?: string }).content === 'string'
        ? (req.body as { content: string }).content.trim()
        : '';
    if (!content) {
      res.status(400).json({ error: 'Comment content cannot be empty.' });
      return;
    }

    const located = await findDomainEntityById(ctx.db, itemId);
    if (!located) {
      res.status(404).json({ error: 'Rule item not found.' });
      return;
    }

    const itemRevs = (
      await ctx.db
        .select()
        .from(itemRevisionsTable)
        .where(eq(itemRevisionsTable.entityId, itemId))
    ).map(mapDbRevision);

    if (
      located.item.status === 'Published' ||
      located.item.status === 'Archived' ||
      !canInspectItem(located.item, ctx.user, ctx.roleDefinitions, itemRevs)
    ) {
      res
        .status(403)
        .json({ error: 'Comments are only allowed on active review proposals you can inspect.' });
      return;
    }

    const now = new Date();
    const row = {
      id: `cmt-${crypto.randomUUID().slice(0, 12)}`,
      entityType: located.entityType,
      entityId: itemId,
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      content,
      originalContent: null,
      moderated: false,
      moderatedBy: null,
      moderatedReason: null,
      moderatedAt: null,
      createdAt: now,
    };

    await ctx.db.insert(committeeCommentsTable).values(row);
    res.status(201).json({ ok: true, comment: mapDbComment(row) });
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
        moderatedAt: new Date(),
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
    const reason =
      typeof (req.body as { reason?: string }).reason === 'string'
        ? (req.body as { reason: string }).reason.trim()
        : '';
    if (!reason) {
      res.status(400).json({ error: 'A revert reason is required.' });
      return;
    }

    const [targetRevRow] = await ctx.db
      .select()
      .from(itemRevisionsTable)
      .where(eq(itemRevisionsTable.id, revisionId));

    if (!targetRevRow) {
      res.status(404).json({ error: 'Revision entry not found.' });
      return;
    }

    const [itemRevRows, located, allVerRows] = await Promise.all([
      ctx.db
        .select()
        .from(itemRevisionsTable)
        .where(eq(itemRevisionsTable.entityId, targetRevRow.entityId)),
      findDomainEntityById(ctx.db, targetRevRow.entityId),
      ctx.db.select().from(rulesetVersionsTable),
    ]);

    const itemRevs = itemRevRows.map(mapDbRevision);
    const targetRev = mapDbRevision(targetRevRow);

    if (
      located &&
      !canInspectItem(located.item, ctx.user, ctx.roleDefinitions, itemRevs)
    ) {
      res.status(403).json({ error: 'You do not have permission to revert this item.' });
      return;
    }

    const formattedVersions = allVerRows.map((v) => ({
      ...v,
      releaseDate: formatDateOnly(v.releaseDate),
    }));

    if (
      !located ||
      !canRevertRevision(targetRev, itemRevs, [located.item], formattedVersions)
    ) {
      res.status(400).json({ error: 'This revision cannot be reverted.' });
      return;
    }

    const snap = targetRev.previousSnapshot ?? {};
    const now = new Date();
    const entityType = targetRevRow.entityType;

    if (entityType === 'combat_call') {
      await ctx.db
        .update(combatCallsTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.contentNl !== undefined ? { descriptionNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { descriptionEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(combatCallsTable.id, targetRevRow.entityId));
    } else if (entityType === 'game_signal') {
      await ctx.db
        .update(gameSignalsTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.contentNl !== undefined ? { descriptionNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { descriptionEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(gameSignalsTable.id, targetRevRow.entityId));
    } else if (entityType === 'herb') {
      await ctx.db
        .update(herbsTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.contentNl !== undefined ? { loreNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { loreEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(herbsTable.id, targetRevRow.entityId));
    } else if (entityType === 'alchemy_recipe') {
      await ctx.db
        .update(alchemyRecipesTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.contentNl !== undefined ? { effectNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { effectEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(alchemyRecipesTable.id, targetRevRow.entityId));
    } else if (entityType === 'crafting_material') {
      await ctx.db
        .update(craftingMaterialsTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.contentNl !== undefined ? { notesNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { notesEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(craftingMaterialsTable.id, targetRevRow.entityId));
    } else if (entityType === 'crafting_recipe') {
      await ctx.db
        .update(craftingRecipesTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.contentNl !== undefined ? { effectNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { effectEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(craftingRecipesTable.id, targetRevRow.entityId));
    } else {
      await ctx.db
        .update(rulesTable)
        .set({
          ...(snap.titleNl !== undefined ? { titleNl: snap.titleNl } : {}),
          ...(snap.titleEn !== undefined ? { titleEn: snap.titleEn } : {}),
          ...(snap.contentNl !== undefined ? { bodyNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { bodyEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(rulesTable.id, targetRevRow.entityId));
    }

    if (snap.tags !== undefined) {
      await syncEntityTags(ctx.db, entityType, targetRevRow.entityId, snap.tags);
    }

    if (snap.votedBy && typeof snap.votedBy === 'object') {
      const existingUsers = new Set(
        (await ctx.db.select({ id: usersTable.id }).from(usersTable)).map((u) => u.id)
      );
      await ctx.db
        .delete(reviewVotesTable)
        .where(
          and(
            eq(reviewVotesTable.entityType, entityType),
            eq(reviewVotesTable.entityId, targetRevRow.entityId)
          )
        );
      for (const [uid, vote] of Object.entries(snap.votedBy)) {
        if (existingUsers.has(uid) && (vote === 'for' || vote === 'against' || vote === 'abstain')) {
          await ctx.db
            .insert(reviewVotesTable)
            .values({ entityType, entityId: targetRevRow.entityId, userId: uid, vote })
            .onConflictDoNothing();
        }
      }
    }

    await ctx.db
      .update(itemRevisionsTable)
      .set({
        reverted: true,
        revertedBy: ctx.user.name,
        revertReason: reason,
      })
      .where(eq(itemRevisionsTable.id, revisionId));

    const nextRevNum =
      itemRevs.length === 0 ? 1 : Math.max(...itemRevs.map((r) => r.revisionNumber)) + 1;

    await ctx.db.insert(itemRevisionsTable).values({
      id: `rev-${crypto.randomUUID().slice(0, 12)}`,
      entityType,
      entityId: targetRevRow.entityId,
      itemCode: targetRev.itemCode,
      itemTitle: targetRev.itemTitle,
      versionId: targetRevRow.versionId,
      rulesetVersion: targetRev.rulesetVersion,
      revisionNumber: nextRevNum,
      changeType: 'Reverted',
      summary: `Reverted changes from revision v${targetRev.revisionNumber}. Reason: ${reason}`,
      beforeValue: targetRev.afterValue ?? null,
      afterValue: targetRev.beforeValue ?? null,
      previousSnapshot: null,
      authorId: ctx.user.id,
      authorName: ctx.user.name,
      authorRoles: ctx.user.roles,
      reverted: false,
      revertedBy: null,
      revertReason: reason,
      createdAt: now,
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
  app.get('/api/admin/users', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    const pool = getPool();
    if (!db || !pool) {
      res.status(503).json({ error: 'Database (DATABASE_URL) is not configured yet.' });
      return;
    }

    try {
      await ensureSchemaAndSeed(db);
      const [currentUser, roleRows] = await Promise.all([
        resolveSessionUser(req, db),
        db.select().from(roleDefinitionsTable),
      ]);
      if (!currentUser) {
        res.status(401).json({ error: 'Sign in with an approved Admin account to view users.' });
        return;
      }

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      if (!hasPermission(currentUser, 'manage_users', roleDefinitions)) {
        res.status(403).json({ error: 'Missing manage_users permission.' });
        return;
      }

      const rawPage = Number(req.query['page']);
      const rawLimit = Number(req.query['limit']);
      const q = typeof req.query['q'] === 'string' ? req.query['q'] : '';
      const role = typeof req.query['role'] === 'string' ? req.query['role'] : undefined;
      const status = typeof req.query['status'] === 'string' ? req.query['status'] : undefined;
      const sortKey = typeof req.query['sortKey'] === 'string' ? req.query['sortKey'] : undefined;
      const sortDir = typeof req.query['sortDir'] === 'string' ? req.query['sortDir'] : undefined;

      const payload = await queryPaginatedAdminUsers(pool, {
        page: Number.isFinite(rawPage) ? rawPage : 1,
        limit: Number.isFinite(rawLimit) ? rawLimit : 25,
        q,
        role,
        status,
        sortKey,
        sortDir,
      });

      res.json(payload);
    } catch (err) {
      console.error('Paginated admin users error:', err);
      res.status(500).json({ error: 'Failed to load member directory.' });
    }
  });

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
    const role =
      typeof (req.body as { role?: string }).role === 'string'
        ? (req.body as { role: string }).role.trim()
        : '';
    if (!role) {
      res.status(400).json({ error: 'Missing role name.' });
      return;
    }

    const targetUser = await loadUserById(ctx.db, targetId);
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (targetId === ctx.user.id && role === 'Admin' && targetUser.roles.includes('Admin')) {
      res.status(400).json({ error: 'You cannot remove your own Admin role.' });
      return;
    }

    const exists = targetUser.roles.includes(role);
    const nextCandidate: Role[] = exists
      ? targetUser.roles.filter((r) => r !== role)
      : [...targetUser.roles, role];
    const nextRoles = await setUserRoles(ctx.db, targetId, nextCandidate);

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

    // Ensure no user is left without a role after cascade delete
    const allUsers = await loadUsersWithRoles(ctx.db);
    for (const u of allUsers) {
      if (u.roles.length === 1 && u.roles[0] === 'Player') {
        await ctx.db
          .insert(userRolesTable)
          .values({ userId: u.id, roleName: 'Player' })
          .onConflictDoNothing();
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

    const summary = dryRun
      ? await applyCanonSnapshot(ctx.db, validated.snapshot, {
          mode,
          dryRun,
          actor: ctx.user,
          batchLabel,
        })
      : await withMaintenance(
          'Applying a ruleset update. This page will reload automatically when ready.',
          () =>
            applyCanonSnapshot(ctx.db, validated.snapshot, {
              mode,
              dryRun,
              actor: ctx.user,
              batchLabel,
            })
        );
    res.json({ ok: true, summary });
  });

  // ------------------------------------------------------------------
  // Admin Read-Only Database Schema Inspector
  // ------------------------------------------------------------------
  app.get('/api/admin/db/schema', async (req, res) => {
    const db = getDb();
    const pool = getPool();
    if (!db || !pool) {
      res.status(503).json({ error: 'Database is not configured yet.' });
      return;
    }

    // Intentionally do NOT call ensureSchemaAndSeed() here so the response
    // reflects the exact live database structure without mutating it.
    const authHeader =
      typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
    const hasBearerHeader = Boolean(authHeader && /^Bearer\s+/i.test(authHeader.trim()));

    if (hasBearerHeader) {
      if (!hasValidSchemaInspectorToken(authHeader)) {
        res.status(401).json({
          error: 'Invalid or unconfigured schema inspector bearer token.',
        });
        return;
      }
    } else {
      let user: User | null = null;
      try {
        user = await resolveSessionUser(req, db);
      } catch (err) {
        const code = (err as { code?: string } | null)?.code;
        if (code === '42P01') {
          res.status(503).json({
            error: 'Database auth tables are not initialized yet on this branch.',
          });
          return;
        }
        throw err;
      }

      if (!user) {
        res.status(401).json({
          error: 'Sign in as an Administrator or provide a valid schema inspector bearer token.',
        });
        return;
      }

      const roleRows = await db.select().from(roleDefinitionsTable);
      const roleDefinitions = roleRows.map(mapDbRoleDef);
      if (
        !user.roles.includes('Admin') ||
        !hasPermission(user, 'manage_users', roleDefinitions)
      ) {
        res.status(403).json({ error: 'Only Administrators may inspect database schema.' });
        return;
      }
    }

    const report = await inspectPublicSchema(pool);
    res.setHeader('Cache-Control', 'no-store');
    if (req.query['download'] === 'true') {
      const dateStamp = report.inspectedAt.slice(0, 10);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="codex-db-schema-${report.environment}-${dateStamp}.json"`
      );
    }
    res.json(report);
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

import crypto from 'node:crypto';
import express, { NextFunction, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import { and, desc, eq, inArray, lte, ne } from 'drizzle-orm';
import {
  ALL_PERMISSIONS,
  ALL_RULE_CATEGORIES,
  ALL_RULE_STATUSES,
  AdminAuditLog,
  CommitteeComment,
  DEFAULT_ROLE_DEFINITIONS,
  ItemRevision,
  Permission,
  RULES_SUBCATEGORY_OPTIONS,
  Role,
  RoleDefinition,
  RuleCategory,
  RuleStatus,
  RulesetItem,
  User,
  canAccessCommitteePage,
  canAccessHistoryPage,
  canAccessSubcategory,
  canInspectCustomImbues,
  canInspectItem,
  canManageRoleDefinition,
  canManageTargetUser,
  canRevertRevision,
  getItemSubcategoryKey,
  getManageablePermissions,
  getUserPermissions,
  hasPermission,
  hasRole,
  isCustomImbueItem,
  isItemOwner,
  normalizeAllowedRoles,
} from '../src/types.js';
import {
  ALCHEMY_RECIPES,
  COMBAT_CALLS,
  CRAFTING_MATERIALS,
  GAME_SIGNALS,
  HERBS_DATA,
  IMBUE_INSCRIPTIONS,
  INITIAL_ITEM_REVISIONS,
  INITIAL_LANDS,
  INITIAL_PEOPLES,
  INITIAL_RULESET_CHANGELOGS,
  INITIAL_RULES_ITEMS,
  INITIAL_VERSIONS,
  MUNDANE_CRAFT_RECIPES,
} from '../src/data/larpData.js';
import { MOCK_SKILLS, SKILL_DEFINITIONS } from '../src/data/skills.js';
import { GENERAL_DEFINITIONS, SPELL_DEFINITIONS, SPELL_TYPES } from '../src/data/spellTypes.js';
import { INITIAL_SPELL_TECHNIQUES } from '../src/data/spellTechniquesSeed.js';
import {
  INITIAL_CONTENT_PAGES,
  buildDefaultContentBlockEntries,
  inferContentBlockPageSlug,
  inferContentBlockType,
} from '../src/data/contentPagesSeed.js';
import {
  INITIAL_DEFINITION_PAGES,
  definitionGroupToPageSlug,
  inferDefinitionPageSlug,
  pageSlugToDefinitionGroup,
  resolveDefinitionCategorySlug,
} from '../src/data/definitionPagesSeed.js';
import { inferEntityType } from '../src/data/callsSignalsSeed.js';
import {
  adminAuditLogsTable,
  alchemyRecipesTable,
  combatCallsTable,
  committeeCommentsTable,
  contentBlocksTable,
  contentPagesTable,
  craftingMaterialsTable,
  craftingRecipesTable,
  definitionPagesTable,
  gameSignalsTable,
  herbsTable,
  imbuesTable,
  itemRevisionsTable,
  landsTable,
  peoplesTable,
  reviewVotesTable,
  roleDefinitionsTable,
  rulesTable,
  rulesetChangelogsTable,
  rulesetVersionsTable,
  skillsTable,
  spellDefinitionsTable,
  spellTechniquesTable,
  subcategoryAccessRulesTable,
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
  loadSubcategoryAccessRules,
  loadUserById,
  loadUsersWithRoles,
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
  setUserRoles,
  syncCraftingRecipeMaterials,
  syncEntityTags,
  syncLandProduces,
  syncRecipeHerbs,
  syncSkillPrerequisites,
  syncSpellTechniqueTypes,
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

  // Slide session expiry forward and refresh lastActive at most once per day
  const todayStamp = formatDateOnly(new Date());
  if (expiresMs - Date.now() < SESSION_TTL_MS - 24 * 60 * 60 * 1000) {
    await db
      .update(userSessionsTable)
      .set({ expiresAt: new Date(Date.now() + SESSION_TTL_MS) })
      .where(eq(userSessionsTable.id, sessionId));
  }
  if (user.lastActive !== todayStamp) {
    await db
      .update(usersTable)
      .set({ lastActive: new Date() })
      .where(eq(usersTable.id, user.id));
    user.lastActive = todayStamp;
  }

  return user;
}

async function recordAdminAudit(
  db: CodexDatabase,
  entry: {
    actor: User;
    action: AdminAuditLog['action'];
    targetType: AdminAuditLog['targetType'];
    targetId: string;
    targetLabel: string;
    details?: string;
  }
): Promise<void> {
  await db.insert(adminAuditLogsTable).values({
    id: `aud-${crypto.randomUUID().slice(0, 12)}`,
    actorId: entry.actor.id,
    actorName: entry.actor.name,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    targetLabel: entry.targetLabel,
    details: entry.details ?? '',
    createdAt: new Date(),
  });
}

async function countOtherActiveAdmins(
  db: CodexDatabase,
  excludeUserId: string
): Promise<number> {
  const adminRoleRows = await db
    .select({ userId: userRolesTable.userId })
    .from(userRolesTable)
    .innerJoin(usersTable, eq(usersTable.id, userRolesTable.userId))
    .where(
      and(
        eq(userRolesTable.roleName, 'Admin'),
        eq(usersTable.status, 'Active'),
        ne(usersTable.id, excludeUserId)
      )
    );
  return adminRoleRows.length;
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

      // Allow up to 5 concurrent active sessions per (user, provider) so signing in
      // on mobile doesn't log out desktop, while pruning older stale sessions.
      const userProviderSessions = await db
        .select({ id: userSessionsTable.id })
        .from(userSessionsTable)
        .where(
          and(
            eq(userSessionsTable.userId, userId),
            eq(userSessionsTable.provider, identity.provider)
          )
        )
        .orderBy(desc(userSessionsTable.createdAt));
      const staleIds = userProviderSessions
        .slice(5)
        .map((s) => s.id)
        .filter((id) => id !== sessionId);
      if (staleIds.length > 0) {
        await db.delete(userSessionsTable).where(inArray(userSessionsTable.id, staleIds));
      }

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

  // ------------------------------------------------------------------
  // Subcategory Access Exceptions (Public by default; Admin-managed)
  // ------------------------------------------------------------------
  app.get('/api/subcategory-access', async (_req, res) => {
    const db = getDb();
    if (!db) {
      res.json({ rules: [] });
      return;
    }
    await ensureSchemaAndSeed(db);
    const rules = await loadSubcategoryAccessRules(db);
    res.json({ rules });
  });

  app.put('/api/admin/subcategory-access', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasRole(ctx.user, 'Admin') || !hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Only Administrators may modify subcategory access rules.' });
      return;
    }

    const body = req.body as {
      subcategoryKey?: unknown;
      allowedRoles?: unknown;
    };
    const subcategoryKey =
      typeof body.subcategoryKey === 'string' ? body.subcategoryKey.trim() : '';

    const validSubcategory = RULES_SUBCATEGORY_OPTIONS.find((opt) => opt.key === subcategoryKey);
    if (!validSubcategory) {
      res.status(400).json({ error: 'Unknown subcategory key.' });
      return;
    }

    const knownRoleNames = new Set(ctx.roleDefinitions.map((r) => r.name));
    const rawList = Array.isArray(body.allowedRoles) ? body.allowedRoles : [];
    const requestedRoles: Role[] = [];
    for (const entry of rawList) {
      if (typeof entry === 'string') {
        const trimmed = entry.trim();
        if (!trimmed) continue;
        if (!knownRoleNames.has(trimmed)) {
          res.status(400).json({ error: `Unknown role: ${trimmed}` });
          return;
        }
        requestedRoles.push(trimmed);
      }
    }
    const allowedRoles = normalizeAllowedRoles(requestedRoles);

    const now = new Date();
    await ctx.db
      .insert(subcategoryAccessRulesTable)
      .values({
        subcategoryKey,
        allowedRoles,
        updatedByName: ctx.user.name,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: subcategoryAccessRulesTable.subcategoryKey,
        set: {
          allowedRoles,
          updatedByName: ctx.user.name,
          updatedAt: now,
        },
      });

    await recordAdminAudit(ctx.db, {
      actor: ctx.user,
      action: 'subcategory_access_updated',
      targetType: 'subcategory',
      targetId: subcategoryKey,
      targetLabel: `${validSubcategory.group} — ${validSubcategory.label}`,
      details: `Allowed roles: ${allowedRoles.join(', ')}`,
    });

    const rules = await loadSubcategoryAccessRules(ctx.db);
    res.json({ rules });
  });

  app.delete('/api/admin/subcategory-access/:key', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasRole(ctx.user, 'Admin') || !hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Only Administrators may modify subcategory access rules.' });
      return;
    }

    const subcategoryKey = decodeURIComponent(String(req.params['key'] || '')).trim();
    const validSubcategory = RULES_SUBCATEGORY_OPTIONS.find((opt) => opt.key === subcategoryKey);

    await ctx.db
      .delete(subcategoryAccessRulesTable)
      .where(eq(subcategoryAccessRulesTable.subcategoryKey, subcategoryKey));

    await recordAdminAudit(ctx.db, {
      actor: ctx.user,
      action: 'subcategory_access_removed',
      targetType: 'subcategory',
      targetId: subcategoryKey,
      targetLabel: validSubcategory
        ? `${validSubcategory.group} — ${validSubcategory.label}`
        : subcategoryKey,
      details: 'Role restriction deleted (subcategory is now public)',
    });

    const rules = await loadSubcategoryAccessRules(ctx.db);
    res.json({ ok: true, rules });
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
      const fallbackSpellDefinitions = [
        ...SPELL_TYPES.map((e) => ({ ...e, definitionGroup: 'spell_casting' as const })),
        ...SPELL_DEFINITIONS.map((e) => ({ ...e, definitionGroup: 'spell_definition' as const })),
        ...GENERAL_DEFINITIONS.map((e) => ({ ...e, definitionGroup: 'general_definition' as const })),
        ...SKILL_DEFINITIONS.map((e) => ({ ...e, definitionGroup: 'skill_definition' as const })),
      ];
      res.json({
        dbConfigured: false,
        authProviders,
        currentUser: null,
        pendingNotice: null,
        roleDefinitions: DEFAULT_ROLE_DEFINITIONS,
        versions: INITIAL_VERSIONS,
        changelogs: INITIAL_RULESET_CHANGELOGS,
        items: publicItems,
        skills: MOCK_SKILLS,
        combatCalls: COMBAT_CALLS,
        gameSignals: GAME_SIGNALS,
        definitionPages: INITIAL_DEFINITION_PAGES,
        spellDefinitions: fallbackSpellDefinitions,
        spellTechniques: INITIAL_SPELL_TECHNIQUES,
        contentPages: INITIAL_CONTENT_PAGES,
        contentBlocks: buildDefaultContentBlockEntries(),
        herbs: HERBS_DATA,
        alchemyRecipes: ALCHEMY_RECIPES,
        craftingMaterials: CRAFTING_MATERIALS,
        craftingRecipes: MUNDANE_CRAFT_RECIPES,
        imbues: IMBUE_INSCRIPTIONS,
        lands: INITIAL_LANDS,
        peoples: INITIAL_PEOPLES,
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
        catalog,
        revisionRows,
        commentRows,
        subcategoryAccessRules,
      ] = await Promise.all([
        db.select().from(roleDefinitionsTable),
        db.select().from(rulesetVersionsTable),
        db.select().from(rulesetChangelogsTable),
        loadDomainCatalog(db),
        db.select().from(itemRevisionsTable).orderBy(desc(itemRevisionsTable.createdAt)),
        db.select().from(committeeCommentsTable),
        loadSubcategoryAccessRules(db),
      ]);

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      const allRevisions = revisionRows.map(mapDbRevision);
      const allComments = commentRows.map(mapDbComment);

      const visibleItems = catalog.items.filter((item) =>
        canInspectItem(item, currentUser, roleDefinitions, allRevisions, subcategoryAccessRules)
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

      // Full directory stays scoped to /api/admin/users; bootstrap returns only the active caller
      const visibleUsers: User[] = currentUser ? [currentUser] : [];
      const canAccessSub = (key: string) =>
        canAccessSubcategory(key, currentUser, subcategoryAccessRules);

      const visibleSkills = catalog.skills.filter((s) =>
        canAccessSub(s.category === 'extra' ? 'skills-extra' : 'skills-basic')
      );
      const visibleCalls = canAccessSub('calls') ? catalog.combatCalls : [];
      const visibleSignals = canAccessSub('calls') ? catalog.gameSignals : [];
      const visibleDefinitionPages = catalog.definitionPages.filter((p) => canAccessSub(p.slug));
      const visibleSpellDefinitions = catalog.spellDefinitions.filter((d) =>
        canAccessSub(d.pageSlug || definitionGroupToPageSlug(d.definitionGroup))
      );
      const visibleSpellTechniques = catalog.spellTechniques.filter((st) =>
        canAccessSub(
          st.kind === 'techniques'
            ? st.tier === 'extra'
              ? 'techniques-extra'
              : 'techniques-basic'
            : st.tier === 'extra'
              ? 'spells-extra'
              : 'spells-basic'
        )
      );
      const visibleContentPages = catalog.contentPages.filter((p) => canAccessSub(p.slug));
      const visibleContentBlocks = catalog.contentBlocks.filter((b) => canAccessSub(b.pageSlug));
      const visibleHerbs = canAccessSub('alchemy') ? catalog.herbs : [];
      const visibleAlchemyRecipes = canAccessSub('alchemy') ? catalog.alchemyRecipes : [];
      const visibleCraftingMaterials = canAccessSub('crafting') ? catalog.craftingMaterials : [];
      const visibleCraftingRecipes = canAccessSub('crafting') ? catalog.craftingRecipes : [];
      const visibleImbues = catalog.imbues.filter((imb) =>
        canAccessSub(imb.isCustom ? 'imbues-custom' : 'imbues-basic')
      );
      const visibleLands = canAccessSub('lands') ? catalog.lands : [];
      const visiblePeoples = canAccessSub('lands') ? catalog.peoples : [];

      res.json({
        dbConfigured: true,
        authProviders,
        currentUser,
        pendingNotice,
        roleDefinitions,
        subcategoryAccessRules,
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
        skills: visibleSkills,
        combatCalls: visibleCalls,
        gameSignals: visibleSignals,
        definitionPages: visibleDefinitionPages,
        spellDefinitions: visibleSpellDefinitions,
        spellTechniques: visibleSpellTechniques,
        contentPages: visibleContentPages,
        contentBlocks: visibleContentBlocks,
        herbs: visibleHerbs,
        alchemyRecipes: visibleAlchemyRecipes,
        craftingMaterials: visibleCraftingMaterials,
        craftingRecipes: visibleCraftingRecipes,
        imbues: visibleImbues,
        lands: visibleLands,
        peoples: visiblePeoples,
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
      callId?: string | null;
      categoryGroupDefId?: string | null;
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

    if (!code || !titleNl || !category || !ALL_RULE_CATEGORIES.includes(category)) {
      res.status(400).json({ error: 'Missing or invalid rule proposal fields.' });
      return;
    }

    const entityType = inferEntityType(code, body.itemKind);
    const idPrefix =
      entityType === 'skill'
        ? 'skill'
        : entityType === 'combat_call'
        ? 'call'
        : entityType === 'game_signal'
        ? 'sig'
        : entityType === 'spell_definition'
        ? 'spdef'
        : entityType === 'spell_technique'
        ? 'st'
        : entityType === 'content_block'
        ? 'cblk'
        : entityType === 'herb'
        ? 'herb'
        : entityType === 'alchemy_recipe'
        ? 'alc'
        : entityType === 'crafting_material'
        ? 'mat'
        : entityType === 'crafting_recipe'
        ? 'mcr'
        : entityType === 'imbue'
        ? 'imb'
        : entityType === 'land'
        ? 'land'
        : entityType === 'people'
        ? 'ppl'
        : 'rule';
    const id = `${idPrefix}-${crypto.randomUUID().slice(0, 12)}`;
    const versionId = await resolveVersionId(ctx.db, versionLabel);
    const now = new Date();

    let storedContentNl = contentNl;
    let storedContentEn = contentEn;

    if (entityType === 'skill') {
      const parsed = parseSkillMetaFromText(titleNl, titleEn, contentNl, contentEn, tags);
      storedContentNl = parsed.descriptionNl;
      storedContentEn = parsed.descriptionEn;
      await ctx.db.insert(skillsTable).values({
        id,
        code,
        skillType: parsed.skillType,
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
        requirementsNl: parsed.requirementsNl,
        requirementsEn: parsed.requirementsEn,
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
      await syncSkillPrerequisites(ctx.db, id, parsed.prerequisiteSkillIds, parsed.requirementsNl);
    } else if (entityType === 'combat_call') {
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
    } else if (entityType === 'spell_definition') {
      const parsed = parseSpellDefinitionMetaFromText(
        code,
        sectionRef,
        tags,
        titleNl,
        titleEn,
        contentNl,
        contentEn
      );
      storedContentNl = parsed.descriptionNl;
      storedContentEn = parsed.descriptionEn;
      const requestedPageSlug = inferDefinitionPageSlug(
        code,
        sectionRef,
        parsed.definitionGroup
      );
      const defPageRows = await ctx.db
        .select({ slug: definitionPagesTable.slug })
        .from(definitionPagesTable);
      const validDefPageSlugs = new Set(defPageRows.map((p) => p.slug));
      const resolvedPageSlug = validDefPageSlugs.has(requestedPageSlug)
        ? requestedPageSlug
        : definitionGroupToPageSlug(parsed.definitionGroup);
      const resolvedCategory =
        category || resolveDefinitionCategorySlug(parsed.definitionGroup);
      await ctx.db.insert(spellDefinitionsTable).values({
        id,
        code,
        pageSlug: resolvedPageSlug,
        definitionGroup: parsed.definitionGroup,
        name: parsed.name,
        nameEn: parsed.nameEn,
        ruleCategory: parsed.ruleCategory,
        summaryNl: parsed.summaryNl,
        summaryEn: parsed.summaryEn,
        descriptionNl: storedContentNl,
        descriptionEn: storedContentEn,
        categorySlug: resolvedCategory,
        versionId,
        sectionRef,
        status: 'Draft',
        sortOrder: 999,
        createdById: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      });
    } else if (entityType === 'spell_technique') {
      const parsed = parseSpellTechniqueMetaFromText(
        code,
        sectionRef,
        tags,
        titleNl,
        titleEn,
        contentNl,
        contentEn
      );
      storedContentNl = parsed.descriptionNl;
      storedContentEn = parsed.descriptionEn;
      const [skillRows, defRows] = await Promise.all([
        ctx.db.select({ id: skillsTable.id }).from(skillsTable),
        ctx.db
          .select({
            id: spellDefinitionsTable.id,
            name: spellDefinitionsTable.name,
            nameEn: spellDefinitionsTable.nameEn,
          })
          .from(spellDefinitionsTable),
      ]);
      const validSkillIds = new Set(skillRows.map((s) => s.id));
      const validDefIds = new Set(defRows.map((d) => d.id));
      const defIdByName = new Map<string, string>();
      for (const d of defRows) {
        defIdByName.set(d.name.trim().toLowerCase(), d.id);
        if (d.nameEn) defIdByName.set(d.nameEn.trim().toLowerCase(), d.id);
      }
      const safeSkillId =
        parsed.skillId && validSkillIds.has(parsed.skillId) ? parsed.skillId : null;
      const resolvedRangeDefId =
        (parsed.rangeDefId && validDefIds.has(parsed.rangeDefId) ? parsed.rangeDefId : null) ??
        (parsed.rangeNl ? defIdByName.get(parsed.rangeNl.trim().toLowerCase()) ?? null : null);
      const resolvedDurationDefId =
        (parsed.durationDefId && validDefIds.has(parsed.durationDefId)
          ? parsed.durationDefId
          : null) ??
        (parsed.durationNl
          ? defIdByName.get(parsed.durationNl.trim().toLowerCase()) ?? null
          : null);
      await ctx.db.insert(spellTechniquesTable).values({
        id,
        code,
        kind: parsed.kind,
        tier: parsed.tier,
        skillId: safeSkillId,
        nameNl: parsed.nameNl,
        nameEn: parsed.nameEn,
        level: parsed.level,
        manaCost: parsed.manaCost,
        incantationPart1: parsed.incantationPart1,
        incantationPart2: parsed.incantationPart2,
        descriptionNl: storedContentNl,
        descriptionEn: storedContentEn,
        rangeDefId: resolvedRangeDefId,
        rangeNl: parsed.rangeNl,
        rangeEn: parsed.rangeEn,
        durationDefId: resolvedDurationDefId,
        durationNl: parsed.durationNl,
        durationEn: parsed.durationEn,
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
      await syncSpellTechniqueTypes(ctx.db, id, parsed.spellTypes, defIdByName);
    } else if (entityType === 'content_block') {
      const requestedPage = inferContentBlockPageSlug(code, tags, sectionRef);
      const pageRows = await ctx.db
        .select({ slug: contentPagesTable.slug })
        .from(contentPagesTable);
      const validSlugs = new Set(pageRows.map((p) => p.slug));
      const pageSlug = validSlugs.has(requestedPage)
        ? requestedPage
        : validSlugs.has('skills-points')
        ? 'skills-points'
        : null;
      if (!pageSlug) {
        res.status(400).json({ error: `Unknown content page "${requestedPage}".` });
        return;
      }
      const existingBlocks = await ctx.db
        .select({ sortOrder: contentBlocksTable.sortOrder })
        .from(contentBlocksTable)
        .where(eq(contentBlocksTable.pageSlug, pageSlug));
      const maxOrder = existingBlocks.reduce((acc, b) => Math.max(acc, b.sortOrder), 0);
      const seqTag = tags.find((t) => t.startsWith('sp-seq:'));
      const afterTag = tags.find((t) => t.startsWith('sp-after:'));
      const insertAfterCode = afterTag ? afterTag.slice('sp-after:'.length).trim() || null : null;
      const blockType = inferContentBlockType(code, tags);
      await ctx.db.insert(contentBlocksTable).values({
        id,
        pageSlug,
        code,
        blockType,
        titleNl,
        titleEn: titleEn || titleNl,
        contentNl: storedContentNl,
        contentEn: storedContentEn,
        categorySlug: category,
        versionId,
        sectionRef,
        status: 'Draft',
        sortOrder: seqTag ? maxOrder + 1 : maxOrder + 1,
        insertAfterCode,
        createdById: ctx.user.id,
        updatedByName: ctx.user.name,
        createdAt: now,
        updatedAt: now,
      });
    } else if (entityType === 'imbue') {
      const parsed = parseImbueMetaFromText(code, tags, titleNl, titleEn, contentNl, contentEn);
      const subRules = await loadSubcategoryAccessRules(ctx.db);
      if (parsed.isCustom && !canInspectCustomImbues(ctx.user, subRules)) {
        res.status(403).json({ error: 'Your roles do not allow proposing custom imbues.' });
        return;
      }
      storedContentNl = parsed.effectNl;
      storedContentEn = parsed.effectEn;
      const [callRows, defRows] = await Promise.all([
        ctx.db
          .select({
            id: combatCallsTable.id,
            code: combatCallsTable.code,
            name: combatCallsTable.name,
          })
          .from(combatCallsTable),
        ctx.db
          .select({
            id: spellDefinitionsTable.id,
            code: spellDefinitionsTable.code,
            name: spellDefinitionsTable.name,
            nameEn: spellDefinitionsTable.nameEn,
            pageSlug: spellDefinitionsTable.pageSlug,
          })
          .from(spellDefinitionsTable),
      ]);
      let resolvedCallId: string | null = null;
      if (typeof body.callId === 'string' && callRows.some((c) => c.id === body.callId)) {
        resolvedCallId = body.callId;
      } else if (parsed.callRef) {
        const refLower = parsed.callRef.trim().toLowerCase();
        const found = callRows.find(
          (c) =>
            c.id.toLowerCase() === refLower ||
            c.code.toLowerCase() === refLower ||
            c.name.trim().toLowerCase() === refLower
        );
        resolvedCallId = found?.id ?? null;
      }
      let resolvedCategoryGroupDefId: string | null = null;
      if (
        typeof body.categoryGroupDefId === 'string' &&
        defRows.some((d) => d.id === body.categoryGroupDefId)
      ) {
        resolvedCategoryGroupDefId = body.categoryGroupDefId;
      } else if (parsed.categoryGroupRef) {
        const refLower = parsed.categoryGroupRef.trim().toLowerCase();
        const found = defRows.find(
          (d) =>
            d.id.toLowerCase() === refLower ||
            d.code.toLowerCase() === refLower ||
            d.name.trim().toLowerCase() === refLower ||
            (d.nameEn && d.nameEn.trim().toLowerCase() === refLower)
        );
        resolvedCategoryGroupDefId = found?.id ?? null;
      }
      await ctx.db.insert(imbuesTable).values({
        id,
        code,
        name: parsed.name,
        nameEn: parsed.nameEn,
        imbueType: parsed.imbueType,
        costText: parsed.costText,
        effectNl: storedContentNl,
        effectEn: storedContentEn,
        requirementsNl: parsed.requirementsNl,
        requirementsEn: parsed.requirementsEn,
        isCustom: parsed.isCustom,
        callId: resolvedCallId,
        categoryGroupDefId: resolvedCategoryGroupDefId,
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
    } else if (entityType === 'land') {
      const parsed = parseLandMetaFromText(contentNl, contentEn);
      storedContentNl = parsed.specialNotes;
      storedContentEn = parsed.specialNotes;
      await ctx.db.insert(landsTable).values({
        id,
        code,
        name: titleNl.replace(/^(?:Nieuwe Landerij|Landerij|Land):\s*/i, '').trim() || titleNl,
        realm: parsed.realm,
        rulerTitle: parsed.rulerTitle,
        ownerBenefit: parsed.ownerBenefit,
        repBenefit: parsed.repBenefit,
        armyStrength: parsed.armyStrength,
        specialNotes: storedContentNl,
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
      await syncLandProduces(ctx.db, id, parsed.produces);
    } else if (entityType === 'people') {
      const parsed = parsePeopleMetaFromText(contentNl, contentEn);
      storedContentNl = parsed.traits;
      storedContentEn = parsed.traits;
      await ctx.db.insert(peoplesTable).values({
        id,
        code,
        name: titleNl.replace(/^(?:Nieuw Volk|Volk|People):\s*/i, '').trim() || titleNl,
        homeland: parsed.homeland,
        primaryProduce: parsed.primaryProduce,
        traits: storedContentNl,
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

    const subRules = await loadSubcategoryAccessRules(ctx.db);
    if (
      ((located.imbueRow?.isCustom || isCustomImbueItem(located.item)) &&
        !canInspectCustomImbues(ctx.user, subRules)) ||
      !canAccessSubcategory(getItemSubcategoryKey(located.item), ctx.user, subRules)
    ) {
      res.status(403).json({ error: 'Your roles do not grant access to edit this item.' });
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
      callId?: string | null;
      categoryGroupDefId?: string | null;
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
    const nextTags = Array.isArray(updates.tags) ? updates.tags : target.tags;
    const now = new Date();

    if (entityType === 'skill') {
      const parsed = parseSkillMetaFromText(
        nextTitleNl,
        nextTitleEn,
        nextContentNl,
        nextContentEn,
        nextTags,
        {
          skillType: located.skillRow?.skillType,
          skillCategoryNl: located.skillRow?.skillCategoryNl,
          skillCategoryEn: located.skillRow?.skillCategoryEn,
          skillLevel: located.skillRow?.skillLevel ?? null,
          costPoints: located.skillRow?.costPoints,
          requirementsNl: located.skillRow?.requirementsNl,
          requirementsEn: located.skillRow?.requirementsEn,
          prerequisiteSkillIds: located.prerequisiteSkillIds,
        }
      );
      await ctx.db
        .update(skillsTable)
        .set({
          skillType: parsed.skillType,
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
          requirementsNl: parsed.requirementsNl,
          requirementsEn: parsed.requirementsEn,
          descriptionNl: parsed.descriptionNl,
          descriptionEn: parsed.descriptionEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(skillsTable.id, itemId));
      await syncSkillPrerequisites(ctx.db, itemId, parsed.prerequisiteSkillIds, parsed.requirementsNl);
    } else if (entityType === 'combat_call') {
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
    } else if (entityType === 'spell_definition') {
      const parsed = parseSpellDefinitionMetaFromText(
        target.code,
        nextSectionRef,
        nextTags,
        nextTitleNl,
        nextTitleEn,
        nextContentNl,
        nextContentEn,
        {
          definitionGroup: located.spellDefinitionRow?.definitionGroup,
          ruleCategory: located.spellDefinitionRow?.ruleCategory,
          summaryNl: located.spellDefinitionRow?.summaryNl,
          summaryEn: located.spellDefinitionRow?.summaryEn,
        }
      );
      const nextPageSlug =
        located.spellDefinitionRow?.pageSlug ||
        inferDefinitionPageSlug(target.code, nextSectionRef, parsed.definitionGroup);
      await ctx.db
        .update(spellDefinitionsTable)
        .set({
          pageSlug: nextPageSlug,
          definitionGroup: parsed.definitionGroup,
          name: parsed.name,
          nameEn: parsed.nameEn,
          ruleCategory: parsed.ruleCategory,
          summaryNl: parsed.summaryNl,
          summaryEn: parsed.summaryEn,
          descriptionNl: parsed.descriptionNl,
          descriptionEn: parsed.descriptionEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(spellDefinitionsTable.id, itemId));
    } else if (entityType === 'spell_technique') {
      const hasTypeLine = /^Type:\s*.+$/im.test(nextContentNl) || /^Type:\s*.+$/im.test(nextContentEn);
      const parsed = parseSpellTechniqueMetaFromText(
        target.code,
        nextSectionRef,
        nextTags,
        nextTitleNl,
        nextTitleEn,
        nextContentNl,
        nextContentEn,
        {
          kind: located.spellTechniqueRow?.kind,
          tier: located.spellTechniqueRow?.tier,
          skillId: located.spellTechniqueRow?.skillId,
          level: located.spellTechniqueRow?.level,
          manaCost: located.spellTechniqueRow?.manaCost,
          incantationPart1: located.spellTechniqueRow?.incantationPart1,
          incantationPart2: located.spellTechniqueRow?.incantationPart2,
          spellTypes: hasTypeLine ? undefined : located.spellTypes,
          rangeDefId: located.spellTechniqueRow?.rangeDefId,
          rangeNl: located.spellTechniqueRow?.rangeNl,
          rangeEn: located.spellTechniqueRow?.rangeEn,
          durationDefId: located.spellTechniqueRow?.durationDefId,
          durationNl: located.spellTechniqueRow?.durationNl,
          durationEn: located.spellTechniqueRow?.durationEn,
        }
      );
      await ctx.db
        .update(spellTechniquesTable)
        .set({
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
          rangeDefId: parsed.rangeDefId,
          rangeNl: parsed.rangeNl,
          rangeEn: parsed.rangeEn,
          durationDefId: parsed.durationDefId,
          durationNl: parsed.durationNl,
          durationEn: parsed.durationEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(spellTechniquesTable.id, itemId));
      await syncSpellTechniqueTypes(ctx.db, itemId, parsed.spellTypes);
    } else if (entityType === 'content_block') {
      const nextBlockType =
        located.contentBlockRow?.blockType ?? inferContentBlockType(target.code, nextTags);
      const afterTag = nextTags.find((t) => t.startsWith('sp-after:'));
      const nextInsertAfter = afterTag
        ? afterTag.slice('sp-after:'.length).trim() || null
        : located.contentBlockRow?.insertAfterCode ?? null;
      await ctx.db
        .update(contentBlocksTable)
        .set({
          blockType: nextBlockType,
          titleNl: nextTitleNl,
          titleEn: nextTitleEn || nextTitleNl,
          contentNl: nextContentNl,
          contentEn: nextContentEn,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          insertAfterCode: nextInsertAfter,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(contentBlocksTable.id, itemId));
    } else if (entityType === 'imbue') {
      const parsed = parseImbueMetaFromText(
        target.code,
        nextTags,
        nextTitleNl,
        nextTitleEn,
        nextContentNl,
        nextContentEn,
        {
          imbueType: located.imbueRow?.imbueType,
          costText: located.imbueRow?.costText,
          effectNl: located.imbueRow?.effectNl,
          effectEn: located.imbueRow?.effectEn,
          requirementsNl: located.imbueRow?.requirementsNl,
          requirementsEn: located.imbueRow?.requirementsEn,
          isCustom: located.imbueRow?.isCustom,
          callId: located.imbueRow?.callId ?? null,
          categoryGroupDefId: located.imbueRow?.categoryGroupDefId ?? null,
        }
      );
      let nextCallId: string | null = located.imbueRow?.callId ?? null;
      let nextCategoryGroupDefId: string | null =
        located.imbueRow?.categoryGroupDefId ?? null;
      if (body.callId !== undefined || parsed.callRef !== null || /^(?:Gekoppelde Call|Linked Call|Call):/im.test(`${nextContentNl}\n${nextContentEn}`)) {
        const callRows = await ctx.db
          .select({
            id: combatCallsTable.id,
            code: combatCallsTable.code,
            name: combatCallsTable.name,
          })
          .from(combatCallsTable);
        if (body.callId === null || body.callId === '') {
          nextCallId = null;
        } else if (typeof body.callId === 'string' && callRows.some((c) => c.id === body.callId)) {
          nextCallId = body.callId;
        } else if (parsed.callRef) {
          const refLower = parsed.callRef.trim().toLowerCase();
          nextCallId =
            callRows.find(
              (c) =>
                c.id.toLowerCase() === refLower ||
                c.code.toLowerCase() === refLower ||
                c.name.trim().toLowerCase() === refLower
            )?.id ?? null;
        } else {
          nextCallId = null;
        }
      }
      if (
        body.categoryGroupDefId !== undefined ||
        parsed.categoryGroupRef !== null ||
        /^(?:Categoriegroep|Imbue Category Group|Category Group):/im.test(`${nextContentNl}\n${nextContentEn}`)
      ) {
        const defRows = await ctx.db
          .select({
            id: spellDefinitionsTable.id,
            code: spellDefinitionsTable.code,
            name: spellDefinitionsTable.name,
            nameEn: spellDefinitionsTable.nameEn,
          })
          .from(spellDefinitionsTable);
        if (body.categoryGroupDefId === null || body.categoryGroupDefId === '') {
          nextCategoryGroupDefId = null;
        } else if (
          typeof body.categoryGroupDefId === 'string' &&
          defRows.some((d) => d.id === body.categoryGroupDefId)
        ) {
          nextCategoryGroupDefId = body.categoryGroupDefId;
        } else if (parsed.categoryGroupRef) {
          const refLower = parsed.categoryGroupRef.trim().toLowerCase();
          nextCategoryGroupDefId =
            defRows.find(
              (d) =>
                d.id.toLowerCase() === refLower ||
                d.code.toLowerCase() === refLower ||
                d.name.trim().toLowerCase() === refLower ||
                (d.nameEn && d.nameEn.trim().toLowerCase() === refLower)
            )?.id ?? null;
        } else {
          nextCategoryGroupDefId = null;
        }
      }
      await ctx.db
        .update(imbuesTable)
        .set({
          name: parsed.name,
          nameEn: parsed.nameEn,
          imbueType: parsed.imbueType,
          costText: parsed.costText,
          effectNl: parsed.effectNl,
          effectEn: parsed.effectEn,
          requirementsNl: parsed.requirementsNl,
          requirementsEn: parsed.requirementsEn,
          isCustom: parsed.isCustom,
          callId: nextCallId,
          categoryGroupDefId: nextCategoryGroupDefId,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(imbuesTable.id, itemId));
    } else if (entityType === 'land') {
      const parsed = parseLandMetaFromText(nextContentNl, nextContentEn, {
        realm: located.landRow?.realm,
        rulerTitle: located.landRow?.rulerTitle,
        ownerBenefit: located.landRow?.ownerBenefit,
        repBenefit: located.landRow?.repBenefit,
        produces: located.landProduces,
        armyStrength: located.landRow?.armyStrength,
        specialNotes: located.landRow?.specialNotes,
      });
      await ctx.db
        .update(landsTable)
        .set({
          name:
            nextTitleNl.replace(/^(?:Nieuwe Landerij|Landerij|Land):\s*/i, '').trim() ||
            nextTitleNl,
          realm: parsed.realm,
          rulerTitle: parsed.rulerTitle,
          ownerBenefit: parsed.ownerBenefit,
          repBenefit: parsed.repBenefit,
          armyStrength: parsed.armyStrength,
          specialNotes: parsed.specialNotes,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(landsTable.id, itemId));
      await syncLandProduces(ctx.db, itemId, parsed.produces);
    } else if (entityType === 'people') {
      const parsed = parsePeopleMetaFromText(nextContentNl, nextContentEn, {
        homeland: located.peopleRow?.homeland,
        primaryProduce: located.peopleRow?.primaryProduce,
        traits: located.peopleRow?.traits,
      });
      await ctx.db
        .update(peoplesTable)
        .set({
          name:
            nextTitleNl.replace(/^(?:Nieuw Volk|Volk|People):\s*/i, '').trim() ||
            nextTitleNl,
          homeland: parsed.homeland,
          primaryProduce: parsed.primaryProduce,
          traits: parsed.traits,
          categorySlug: nextCategory,
          sectionRef: nextSectionRef,
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(peoplesTable.id, itemId));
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
    if (!newStatus || !ALL_RULE_STATUSES.includes(newStatus)) {
      res.status(400).json({ error: 'Missing or invalid status.' });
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

    const subRules = await loadSubcategoryAccessRules(ctx.db);
    if (
      ((located.imbueRow?.isCustom || isCustomImbueItem(located.item)) &&
        !canInspectCustomImbues(ctx.user, subRules)) ||
      !canAccessSubcategory(getItemSubcategoryKey(located.item), ctx.user, subRules)
    ) {
      res.status(403).json({ error: 'Your roles do not grant access to modify this item.' });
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

    const canProposerTransition =
      hasPermission(ctx.user, 'propose_rules', ctx.roleDefinitions) &&
      isItemOwner(target, ctx.user, itemRevs) &&
      (target.status === 'Draft' || target.status === 'Under Review') &&
      (newStatus === 'Draft' || newStatus === 'Under Review');

    if (
      !canProposerTransition &&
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
    if (!located) {
      res.status(404).json({ error: 'Rule item not found.' });
      return;
    }
    const subRules = await loadSubcategoryAccessRules(ctx.db);
    if (
      ((located.imbueRow?.isCustom || isCustomImbueItem(located.item)) &&
        !canInspectCustomImbues(ctx.user, subRules)) ||
      !canAccessSubcategory(getItemSubcategoryKey(located.item), ctx.user, subRules)
    ) {
      res.status(403).json({ error: 'Your roles do not grant access to vote on this item.' });
      return;
    }
    if (located.item.status !== 'Under Review') {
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

    const subRules = await loadSubcategoryAccessRules(ctx.db);
    if (
      ((located.imbueRow?.isCustom || isCustomImbueItem(located.item)) &&
        !canInspectCustomImbues(ctx.user, subRules)) ||
      !canAccessSubcategory(getItemSubcategoryKey(located.item), ctx.user, subRules)
    ) {
      res.status(403).json({ error: 'Your roles do not grant access to delete this item.' });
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

    const subRules = await loadSubcategoryAccessRules(ctx.db);
    if (
      located.item.status === 'Published' ||
      located.item.status === 'Archived' ||
      (located.imbueRow?.isCustom && !canInspectCustomImbues(ctx.user, subRules)) ||
      !canInspectItem(located.item, ctx.user, ctx.roleDefinitions, itemRevs, subRules)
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

    const subRules = located ? await loadSubcategoryAccessRules(ctx.db) : [];
    if (
      located &&
      ((located.imbueRow?.isCustom && !canInspectCustomImbues(ctx.user, subRules)) ||
        !canInspectItem(located.item, ctx.user, ctx.roleDefinitions, itemRevs, subRules))
    ) {
      res.status(403).json({ error: 'You do not have access to revert this item.' });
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

    if (entityType === 'skill') {
      await ctx.db
        .update(skillsTable)
        .set({
          ...(snap.titleNl !== undefined ? { nameNl: snap.titleNl } : {}),
          ...(snap.titleEn !== undefined ? { nameEn: snap.titleEn } : {}),
          ...(snap.contentNl !== undefined ? { descriptionNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { descriptionEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(skillsTable.id, targetRevRow.entityId));
    } else if (entityType === 'combat_call') {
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
    } else if (entityType === 'spell_definition') {
      await ctx.db
        .update(spellDefinitionsTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.titleEn !== undefined ? { nameEn: snap.titleEn } : {}),
          ...(snap.contentNl !== undefined ? { descriptionNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { descriptionEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(spellDefinitionsTable.id, targetRevRow.entityId));
    } else if (entityType === 'spell_technique') {
      await ctx.db
        .update(spellTechniquesTable)
        .set({
          ...(snap.titleNl !== undefined ? { nameNl: snap.titleNl } : {}),
          ...(snap.titleEn !== undefined ? { nameEn: snap.titleEn } : {}),
          ...(snap.contentNl !== undefined ? { descriptionNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { descriptionEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(spellTechniquesTable.id, targetRevRow.entityId));
    } else if (entityType === 'content_block') {
      await ctx.db
        .update(contentBlocksTable)
        .set({
          ...(snap.titleNl !== undefined ? { titleNl: snap.titleNl } : {}),
          ...(snap.titleEn !== undefined ? { titleEn: snap.titleEn } : {}),
          ...(snap.contentNl !== undefined ? { contentNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { contentEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(contentBlocksTable.id, targetRevRow.entityId));
    } else if (entityType === 'imbue') {
      await ctx.db
        .update(imbuesTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.titleEn !== undefined ? { nameEn: snap.titleEn } : {}),
          ...(snap.contentNl !== undefined ? { effectNl: snap.contentNl } : {}),
          ...(snap.contentEn !== undefined ? { effectEn: snap.contentEn } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(imbuesTable.id, targetRevRow.entityId));
    } else if (entityType === 'land') {
      await ctx.db
        .update(landsTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.contentNl !== undefined ? { specialNotes: snap.contentNl } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(landsTable.id, targetRevRow.entityId));
    } else if (entityType === 'people') {
      await ctx.db
        .update(peoplesTable)
        .set({
          ...(snap.titleNl !== undefined ? { name: snap.titleNl } : {}),
          ...(snap.contentNl !== undefined ? { traits: snap.contentNl } : {}),
          ...(snap.status !== undefined ? { status: snap.status } : {}),
          updatedAt: now,
          updatedByName: ctx.user.name,
        })
        .where(eq(peoplesTable.id, targetRevRow.entityId));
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
    if (status !== 'Active' && status !== 'Denied' && status !== 'Inactive') {
      res.status(400).json({ error: 'Invalid status transition.' });
      return;
    }

    const targetUser = await loadUserById(ctx.db, targetId);
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (!canManageTargetUser(ctx.user, targetUser, ctx.roleDefinitions)) {
      res.status(403).json({
        error: 'You do not have permission to change the status of an account with higher privileges.',
      });
      return;
    }

    if (targetId === ctx.user.id && status !== 'Active') {
      res.status(400).json({ error: 'You cannot deactivate your own account.' });
      return;
    }

    if (targetUser.roles.includes('Admin') && status !== 'Active') {
      const otherAdmins = await countOtherActiveAdmins(ctx.db, targetId);
      if (otherAdmins === 0) {
        res.status(400).json({ error: 'At least one Active Admin account must remain.' });
        return;
      }
    }

    await ctx.db.update(usersTable).set({ status }).where(eq(usersTable.id, targetId));
    if (status !== 'Active') {
      await ctx.db.delete(userSessionsTable).where(eq(userSessionsTable.userId, targetId));
    }

    const auditAction: AdminAuditLog['action'] =
      status === 'Active'
        ? targetUser.status === 'Pending'
          ? 'user_approved'
          : 'user_reactivated'
        : status === 'Denied'
        ? 'user_denied'
        : 'user_deactivated';
    await recordAdminAudit(ctx.db, {
      actor: ctx.user,
      action: auditAction,
      targetType: 'user',
      targetId: targetUser.id,
      targetLabel: targetUser.name,
      details: `${targetUser.email}: ${targetUser.status} -> ${status}`,
    });

    res.json({ ok: true });
  });

  app.patch('/api/admin/users/:id/plin', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing manage_users permission.' });
      return;
    }

    const targetId = String(req.params['id'] || '');
    const targetUser = await loadUserById(ctx.db, targetId);
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (!canManageTargetUser(ctx.user, targetUser, ctx.roleDefinitions)) {
      res.status(403).json({
        error: 'You do not have permission to edit an account with higher privileges.',
      });
      return;
    }

    const rawPlin = (req.body as { plin?: string | null }).plin;
    const trimmed = typeof rawPlin === 'string' ? rawPlin.trim() : '';
    if (trimmed.length > 32 || (trimmed && !/^[A-Za-z0-9\-_.\s]+$/.test(trimmed))) {
      res.status(400).json({ error: 'PLIN must be 1–32 alphanumeric characters (or blank to clear).' });
      return;
    }

    const nextPlin = trimmed || null;
    await ctx.db.update(usersTable).set({ plin: nextPlin }).where(eq(usersTable.id, targetId));

    await recordAdminAudit(ctx.db, {
      actor: ctx.user,
      action: 'user_plin_updated',
      targetType: 'user',
      targetId: targetUser.id,
      targetLabel: targetUser.name,
      details: `PLIN: ${targetUser.plin ?? 'none'} -> ${nextPlin ?? 'none'}`,
    });

    res.json({ ok: true, plin: nextPlin });
  });

  app.delete('/api/admin/users/:id', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;

    if (!hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions)) {
      res.status(403).json({ error: 'Missing manage_users permission.' });
      return;
    }

    const targetId = String(req.params['id'] || '');
    if (targetId === ctx.user.id) {
      res.status(400).json({ error: 'You cannot delete your own account.' });
      return;
    }

    const targetUser = await loadUserById(ctx.db, targetId);
    if (!targetUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    if (!canManageTargetUser(ctx.user, targetUser, ctx.roleDefinitions)) {
      res.status(403).json({
        error: 'You do not have permission to delete an account with higher privileges.',
      });
      return;
    }

    if (targetUser.status === 'Active') {
      res.status(400).json({ error: 'Deactivate an active account before deleting it.' });
      return;
    }

    await ctx.db.delete(usersTable).where(eq(usersTable.id, targetId));

    await recordAdminAudit(ctx.db, {
      actor: ctx.user,
      action: 'user_deleted',
      targetType: 'user',
      targetId: targetUser.id,
      targetLabel: targetUser.name,
      details: `Deleted ${targetUser.status} account (${targetUser.email})`,
    });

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

    if (!ctx.roleDefinitions.some((d) => d.name === role)) {
      res.status(404).json({ error: 'Role not found.' });
      return;
    }

    if (
      !canManageTargetUser(ctx.user, targetUser, ctx.roleDefinitions) ||
      !canManageRoleDefinition(ctx.user, role, ctx.roleDefinitions)
    ) {
      res.status(403).json({
        error: 'You cannot assign or remove roles containing permissions above your own role.',
      });
      return;
    }

    if (targetId === ctx.user.id && role === 'Admin' && targetUser.roles.includes('Admin')) {
      res.status(400).json({ error: 'You cannot remove your own Admin role.' });
      return;
    }

    const exists = targetUser.roles.includes(role);
    if (exists && role === 'Admin' && targetUser.status === 'Active') {
      const otherAdmins = await countOtherActiveAdmins(ctx.db, targetId);
      if (otherAdmins === 0) {
        res.status(400).json({ error: 'At least one Active Admin account must remain.' });
        return;
      }
    }

    const nextCandidate: Role[] = exists
      ? targetUser.roles.filter((r) => r !== role)
      : [...targetUser.roles, role];
    const nextRoles = await setUserRoles(ctx.db, targetId, nextCandidate);

    await recordAdminAudit(ctx.db, {
      actor: ctx.user,
      action: 'user_roles_changed',
      targetType: 'user',
      targetId: targetUser.id,
      targetLabel: targetUser.name,
      details: `${exists ? 'Removed' : 'Added'} ${role} (${nextRoles.join(', ')})`,
    });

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
    if (trimmedName.length < 2 || trimmedName.length > 60) {
      res.status(400).json({ error: 'Role name must be between 2 and 60 characters.' });
      return;
    }
    const duplicate = ctx.roleDefinitions.some(
      (d) => d.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      res.status(409).json({ error: `A role named "${trimmedName}" already exists.` });
      return;
    }

    const requestedPerms = Array.isArray(body.permissions)
      ? body.permissions.filter((p): p is Permission => ALL_PERMISSIONS.includes(p))
      : [];
    const allowedPerms = getManageablePermissions(ctx.user, ctx.roleDefinitions);
    const disallowed = requestedPerms.filter((p) => !allowedPerms.has(p));
    if (disallowed.length > 0) {
      res.status(403).json({
        error: 'You cannot grant permissions that your own roles do not hold.',
      });
      return;
    }

    const newRole: RoleDefinition = {
      name: trimmedName,
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim().slice(0, 300)
          : 'Custom role configured in the Admin Panel.',
      permissions: Array.from(new Set(requestedPerms)),
      isSystem: false,
    };

    await ctx.db.insert(roleDefinitionsTable).values({
      ...newRole,
      isSystem: false,
    });

    await recordAdminAudit(ctx.db, {
      actor: ctx.user,
      action: 'role_created',
      targetType: 'role',
      targetId: newRole.name,
      targetLabel: newRole.name,
      details: `${newRole.permissions.length} permissions: ${newRole.permissions.join(', ') || 'none'}`,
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

    if (!canManageRoleDefinition(ctx.user, roleName, ctx.roleDefinitions)) {
      res.status(403).json({
        error: 'You cannot modify roles containing permissions above your own role.',
      });
      return;
    }

    const body = req.body as {
      description?: string;
      togglePermission?: Permission;
    };

    let nextDescription = roleRow.description;
    if (typeof body.description === 'string') {
      nextDescription = body.description.trim().slice(0, 300);
    }

    let nextPermissions = roleRow.permissions;
    const changeDetails: string[] = [];
    if (body.togglePermission && ALL_PERMISSIONS.includes(body.togglePermission)) {
      const allowedPerms = getManageablePermissions(ctx.user, ctx.roleDefinitions);
      if (!allowedPerms.has(body.togglePermission)) {
        res.status(403).json({
          error: 'You cannot grant or revoke permissions that your own roles do not hold.',
        });
        return;
      }
      if (roleName === 'Admin' && body.togglePermission === 'manage_users') {
        res.status(400).json({ error: 'manage_users cannot be removed from the Admin role.' });
        return;
      }
      const hasPerm = nextPermissions.includes(body.togglePermission);
      nextPermissions = hasPerm
        ? nextPermissions.filter((p) => p !== body.togglePermission)
        : [...nextPermissions, body.togglePermission];
      changeDetails.push(
        `${hasPerm ? 'Revoked' : 'Granted'} ${body.togglePermission}`
      );
    }
    if (typeof body.description === 'string' && nextDescription !== roleRow.description) {
      changeDetails.push('Updated description');
    }

    await ctx.db
      .update(roleDefinitionsTable)
      .set({ description: nextDescription, permissions: nextPermissions })
      .where(eq(roleDefinitionsTable.name, roleName));

    if (changeDetails.length > 0) {
      await recordAdminAudit(ctx.db, {
        actor: ctx.user,
        action: 'role_updated',
        targetType: 'role',
        targetId: roleName,
        targetLabel: roleName,
        details: changeDetails.join('; '),
      });
    }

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

    if (!canManageRoleDefinition(ctx.user, roleName, ctx.roleDefinitions)) {
      res.status(403).json({
        error: 'You cannot delete roles containing permissions above your own role.',
      });
      return;
    }

    await ctx.db.delete(roleDefinitionsTable).where(eq(roleDefinitionsTable.name, roleName));

    // Ensure no user is left without a role after cascade delete (1 batch lookup)
    const [allUserRows, remainingRoles] = await Promise.all([
      ctx.db.select({ id: usersTable.id }).from(usersTable),
      ctx.db.select({ userId: userRolesTable.userId }).from(userRolesTable),
    ]);
    const hasAnyRoleSet = new Set(remainingRoles.map((r) => r.userId));
    const orphanedUserIds = allUserRows.map((u) => u.id).filter((id) => !hasAnyRoleSet.has(id));
    if (orphanedUserIds.length > 0) {
      await ctx.db
        .insert(userRolesTable)
        .values(orphanedUserIds.map((userId) => ({ userId, roleName: 'Player' })))
        .onConflictDoNothing();
    }

    await recordAdminAudit(ctx.db, {
      actor: ctx.user,
      action: 'role_deleted',
      targetType: 'role',
      targetId: roleName,
      targetLabel: roleName,
      details: `Deleted custom role "${roleName}"`,
    });

    res.json({ ok: true });
  });

  app.get('/api/admin/audit', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = getDb();
    if (!db) {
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
        res.status(401).json({ error: 'Sign in with an approved account to view audit logs.' });
        return;
      }

      const roleDefinitions = roleRows.map(mapDbRoleDef);
      if (!hasPermission(currentUser, 'manage_users', roleDefinitions)) {
        res.status(403).json({ error: 'Missing manage_users permission.' });
        return;
      }

      const rows = await db
        .select()
        .from(adminAuditLogsTable)
        .orderBy(desc(adminAuditLogsTable.createdAt), desc(adminAuditLogsTable.id))
        .limit(100);

      const logs: AdminAuditLog[] = rows.map((row) => ({
        id: row.id,
        actorId: row.actorId ?? 'system',
        actorName: row.actorName,
        action: row.action as AdminAuditLog['action'],
        targetType: row.targetType as AdminAuditLog['targetType'],
        targetId: row.targetId,
        targetLabel: row.targetLabel,
        details: row.details,
        createdAt: formatDateTimeStamp(row.createdAt),
      }));

      res.json({ logs });
    } catch (err) {
      console.error('Admin audit log error:', err);
      res.status(500).json({ error: 'Failed to load admin audit log.' });
    }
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

  // ------------------------------------------------------------------
  // Reusable Explanatory Content Pages & Block Ordering
  // ------------------------------------------------------------------
  app.get('/api/content-pages', async (_req, res) => {
    const db = getDb();
    if (!db) {
      res.json({ pages: INITIAL_CONTENT_PAGES });
      return;
    }
    try {
      await ensureSchemaAndSeed(db);
      const rows = await db.select().from(contentPagesTable);
      rows.sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
      res.json({
        pages: rows.map((row) => ({
          slug: row.slug,
          categorySlug: row.categorySlug as RuleCategory,
          titleNl: row.titleNl,
          titleEn: row.titleEn || row.titleNl,
          subtitleNl: row.subtitleNl,
          subtitleEn: row.subtitleEn,
          codePrefix: row.codePrefix,
          sortOrder: row.sortOrder,
        })),
      });
    } catch (err) {
      console.error('List content pages error:', err);
      res.status(500).json({ error: 'Failed to load content pages.' });
    }
  });

  app.post('/api/content-pages', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;
    const canManage =
      hasPermission(ctx.user, 'edit_rules', ctx.roleDefinitions) ||
      hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions);
    if (!canManage) {
      res.status(403).json({ error: 'Only Committee or Administrators may create content pages.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawSlug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const slug = rawSlug.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
    const titleNl = typeof body.titleNl === 'string' ? body.titleNl.trim() : '';
    const titleEn = typeof body.titleEn === 'string' ? body.titleEn.trim() : titleNl;
    const subtitleNl = typeof body.subtitleNl === 'string' ? body.subtitleNl.trim() : '';
    const subtitleEn = typeof body.subtitleEn === 'string' ? body.subtitleEn.trim() : '';
    const categorySlug = body.categorySlug as RuleCategory;
    const rawPrefix =
      typeof body.codePrefix === 'string' ? body.codePrefix.trim().toUpperCase() : 'VA-DOC';
    const codePrefix = rawPrefix.replace(/[^A-Z0-9-]+/g, '').slice(0, 16) || 'VA-DOC';
    const sortOrder =
      typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
        ? Math.floor(body.sortOrder)
        : 100;

    if (!slug || !titleNl || !ALL_RULE_CATEGORIES.includes(categorySlug)) {
      res.status(400).json({ error: 'Valid slug, titleNl, and categorySlug are required.' });
      return;
    }

    const existing = await ctx.db
      .select({ slug: contentPagesTable.slug })
      .from(contentPagesTable)
      .where(eq(contentPagesTable.slug, slug));
    if (existing.length > 0) {
      res.status(409).json({ error: `Content page "${slug}" already exists.` });
      return;
    }

    await ctx.db.insert(contentPagesTable).values({
      slug,
      categorySlug,
      titleNl,
      titleEn: titleEn || titleNl,
      subtitleNl,
      subtitleEn,
      codePrefix,
      sortOrder,
    });
    res.status(201).json({
      page: { slug, categorySlug, titleNl, titleEn: titleEn || titleNl, subtitleNl, subtitleEn, codePrefix, sortOrder },
    });
  });

  app.patch('/api/content-pages/:slug', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;
    const canManage =
      hasPermission(ctx.user, 'edit_rules', ctx.roleDefinitions) ||
      hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions);
    if (!canManage) {
      res.status(403).json({ error: 'Only Committee or Administrators may update content pages.' });
      return;
    }
    const slug = String(req.params.slug ?? '').trim().toLowerCase();
    const existing = (
      await ctx.db.select().from(contentPagesTable).where(eq(contentPagesTable.slug, slug))
    )[0];
    if (!existing) {
      res.status(404).json({ error: 'Content page not found.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const nextCategory =
      typeof body.categorySlug === 'string' &&
      ALL_RULE_CATEGORIES.includes(body.categorySlug as RuleCategory)
        ? (body.categorySlug as RuleCategory)
        : existing.categorySlug;
    const nextTitleNl =
      typeof body.titleNl === 'string' && body.titleNl.trim()
        ? body.titleNl.trim()
        : existing.titleNl;
    const nextTitleEn =
      typeof body.titleEn === 'string' ? body.titleEn.trim() || nextTitleNl : existing.titleEn;
    const nextSubtitleNl =
      typeof body.subtitleNl === 'string' ? body.subtitleNl.trim() : existing.subtitleNl;
    const nextSubtitleEn =
      typeof body.subtitleEn === 'string' ? body.subtitleEn.trim() : existing.subtitleEn;
    const nextPrefix =
      typeof body.codePrefix === 'string' && body.codePrefix.trim()
        ? body.codePrefix.trim().toUpperCase().replace(/[^A-Z0-9-]+/g, '').slice(0, 16) || existing.codePrefix
        : existing.codePrefix;
    const nextSort =
      typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
        ? Math.floor(body.sortOrder)
        : existing.sortOrder;

    await ctx.db
      .update(contentPagesTable)
      .set({
        categorySlug: nextCategory,
        titleNl: nextTitleNl,
        titleEn: nextTitleEn,
        subtitleNl: nextSubtitleNl,
        subtitleEn: nextSubtitleEn,
        codePrefix: nextPrefix,
        sortOrder: nextSort,
        updatedAt: new Date(),
      })
      .where(eq(contentPagesTable.slug, slug));
    res.json({
      page: {
        slug,
        categorySlug: nextCategory as RuleCategory,
        titleNl: nextTitleNl,
        titleEn: nextTitleEn,
        subtitleNl: nextSubtitleNl,
        subtitleEn: nextSubtitleEn,
        codePrefix: nextPrefix,
        sortOrder: nextSort,
      },
    });
  });

  app.patch('/api/content-pages/:slug/reorder', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;
    const canManage =
      hasPermission(ctx.user, 'edit_rules', ctx.roleDefinitions) ||
      hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions);
    if (!canManage) {
      res.status(403).json({ error: 'Only Committee or Administrators may reorder content blocks.' });
      return;
    }
    const slug = String(req.params.slug ?? '').trim().toLowerCase();
    const orderedIds = Array.isArray((req.body as Record<string, unknown> | undefined)?.orderedIds)
      ? ((req.body as Record<string, unknown>).orderedIds as unknown[]).filter(
          (id): id is string => typeof id === 'string' && id.trim().length > 0
        )
      : [];
    if (orderedIds.length === 0) {
      res.status(400).json({ error: 'orderedIds array is required.' });
      return;
    }

    const now = new Date();
    await ctx.db.transaction(async (tx) => {
      for (let i = 0; i < orderedIds.length; i += 1) {
        await tx
          .update(contentBlocksTable)
          .set({ sortOrder: i + 1, updatedAt: now, updatedByName: ctx.user.name })
          .where(
            and(
              eq(contentBlocksTable.id, orderedIds[i]),
              eq(contentBlocksTable.pageSlug, slug)
            )
          );
      }
    });
    res.json({ ok: true, count: orderedIds.length });
  });

  // ------------------------------------------------------------------
  // Reusable Definition Pages Registry Endpoints (General, Skills, Spells, Casting + Future Pages)
  // ------------------------------------------------------------------
  app.get('/api/definition-pages', async (_req, res) => {
    const db = getDb();
    if (!db) {
      res.json({ pages: INITIAL_DEFINITION_PAGES });
      return;
    }
    try {
      await ensureSchemaAndSeed(db);
      const rows = await db.select().from(definitionPagesTable);
      rows.sort((a, b) => a.sortOrder - b.sortOrder || a.slug.localeCompare(b.slug));
      res.json({
        pages: rows.map((row) => ({
          slug: row.slug,
          definitionGroup: row.definitionGroup,
          categorySlug: row.categorySlug as RuleCategory,
          titleNl: row.titleNl,
          titleEn: row.titleEn || row.titleNl,
          subtitleNl: row.subtitleNl,
          subtitleEn: row.subtitleEn,
          codePrefix: row.codePrefix,
          sortOrder: row.sortOrder,
        })),
      });
    } catch (err) {
      console.error('List definition pages error:', err);
      res.status(500).json({ error: 'Failed to load definition pages.' });
    }
  });

  app.post('/api/definition-pages', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;
    const canManage =
      hasPermission(ctx.user, 'edit_rules', ctx.roleDefinitions) ||
      hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions);
    if (!canManage) {
      res.status(403).json({ error: 'Only Committee or Administrators may create definition pages.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawSlug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    const slug = rawSlug.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
    const definitionGroup =
      typeof body.definitionGroup === 'string' && body.definitionGroup.trim()
        ? body.definitionGroup
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 64)
        : pageSlugToDefinitionGroup(slug);
    const titleNl = typeof body.titleNl === 'string' ? body.titleNl.trim() : '';
    const titleEn = typeof body.titleEn === 'string' ? body.titleEn.trim() : titleNl;
    const subtitleNl = typeof body.subtitleNl === 'string' ? body.subtitleNl.trim() : '';
    const subtitleEn = typeof body.subtitleEn === 'string' ? body.subtitleEn.trim() : '';
    const categorySlug = body.categorySlug as RuleCategory;
    const rawPrefix =
      typeof body.codePrefix === 'string' ? body.codePrefix.trim().toUpperCase() : 'VA-DEF';
    const codePrefix = rawPrefix.replace(/[^A-Z0-9-]+/g, '').slice(0, 16) || 'VA-DEF';
    const sortOrder =
      typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
        ? Math.floor(body.sortOrder)
        : 100;

    if (!slug || !definitionGroup || !titleNl || !ALL_RULE_CATEGORIES.includes(categorySlug)) {
      res.status(400).json({ error: 'Valid slug, titleNl, and categorySlug are required.' });
      return;
    }

    const existing = await ctx.db
      .select({ slug: definitionPagesTable.slug })
      .from(definitionPagesTable)
      .where(eq(definitionPagesTable.slug, slug));
    if (existing.length > 0) {
      res.status(409).json({ error: `Definition page "${slug}" already exists.` });
      return;
    }

    await ctx.db.insert(definitionPagesTable).values({
      slug,
      definitionGroup,
      categorySlug,
      titleNl,
      titleEn: titleEn || titleNl,
      subtitleNl,
      subtitleEn,
      codePrefix,
      sortOrder,
    });
    res.status(201).json({
      page: {
        slug,
        definitionGroup,
        categorySlug,
        titleNl,
        titleEn: titleEn || titleNl,
        subtitleNl,
        subtitleEn,
        codePrefix,
        sortOrder,
      },
    });
  });

  app.patch('/api/definition-pages/:slug', async (req, res) => {
    const ctx = await requireAuthedContext(req, res);
    if (!ctx) return;
    const canManage =
      hasPermission(ctx.user, 'edit_rules', ctx.roleDefinitions) ||
      hasPermission(ctx.user, 'manage_users', ctx.roleDefinitions);
    if (!canManage) {
      res.status(403).json({ error: 'Only Committee or Administrators may update definition pages.' });
      return;
    }
    const slug = String(req.params.slug ?? '').trim().toLowerCase();
    const existing = (
      await ctx.db.select().from(definitionPagesTable).where(eq(definitionPagesTable.slug, slug))
    )[0];
    if (!existing) {
      res.status(404).json({ error: 'Definition page not found.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const nextCategory =
      typeof body.categorySlug === 'string' &&
      ALL_RULE_CATEGORIES.includes(body.categorySlug as RuleCategory)
        ? (body.categorySlug as RuleCategory)
        : existing.categorySlug;
    const nextTitleNl =
      typeof body.titleNl === 'string' && body.titleNl.trim()
        ? body.titleNl.trim()
        : existing.titleNl;
    const nextTitleEn =
      typeof body.titleEn === 'string' ? body.titleEn.trim() || nextTitleNl : existing.titleEn;
    const nextSubtitleNl =
      typeof body.subtitleNl === 'string' ? body.subtitleNl.trim() : existing.subtitleNl;
    const nextSubtitleEn =
      typeof body.subtitleEn === 'string' ? body.subtitleEn.trim() : existing.subtitleEn;
    const nextPrefix =
      typeof body.codePrefix === 'string' && body.codePrefix.trim()
        ? body.codePrefix.trim().toUpperCase().replace(/[^A-Z0-9-]+/g, '').slice(0, 16) || existing.codePrefix
        : existing.codePrefix;
    const nextSort =
      typeof body.sortOrder === 'number' && Number.isFinite(body.sortOrder)
        ? Math.floor(body.sortOrder)
        : existing.sortOrder;

    await ctx.db
      .update(definitionPagesTable)
      .set({
        categorySlug: nextCategory,
        titleNl: nextTitleNl,
        titleEn: nextTitleEn,
        subtitleNl: nextSubtitleNl,
        subtitleEn: nextSubtitleEn,
        codePrefix: nextPrefix,
        sortOrder: nextSort,
        updatedAt: new Date(),
      })
      .where(eq(definitionPagesTable.slug, slug));
    res.json({
      page: {
        slug,
        definitionGroup: existing.definitionGroup,
        categorySlug: nextCategory as RuleCategory,
        titleNl: nextTitleNl,
        titleEn: nextTitleEn,
        subtitleNl: nextSubtitleNl,
        subtitleEn: nextSubtitleEn,
        codePrefix: nextPrefix,
        sortOrder: nextSort,
      },
    });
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

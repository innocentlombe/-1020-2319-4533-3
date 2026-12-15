import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { auditLogs, branches, roles, users } from '../db/schema.ts';
import {
  evaluateZambiaSecurityStatus,
  getSecuritySettings,
  type ZambiaSecurityStatus,
} from '../lib/security.ts';

export interface DbUserContext {
  id: string;
  uid: string;
  email: string;
  fullName: string;
  branchId: string | null;
  roleName: 'admin' | 'manager' | 'cashier' | 'staff' | 'customer';
  permissions: Record<string, boolean>;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUserContext;
  securityStatus?: ZambiaSecurityStatus;
}

const BASE_ADMIN_EMAILS = new Set([
  'innocentlombe727@gmail.com',
  'innowearfashioncollection.zy@gmail.com',
  'admin@rems.zm',
]);

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const recentBlockedLogMap = new Map<string, number>();

export function isAuthorizedAdminEmail(email: string): boolean {
  const norm = email.trim().toLowerCase();
  const envAdmin = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (envAdmin && norm === envAdmin) return true;
  return BASE_ADMIN_EMAILS.has(norm);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

export function verifyEnvSecret(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function issueAdminSessionToken(user: { id: string; email: string }): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.id,
      email: user.email,
      role: 'admin',
      exp: Date.now() + SESSION_TTL_MS,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `iw-admin.${payload}.${sig}`;
}

function verifyAdminSessionToken(token: string): { sub: string; email: string } | null {
  if (!token.startsWith('iw-admin.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSigB64 = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSigB64);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      email?: string;
      role?: string;
      exp?: number;
    };
    if (
      !parsed.sub ||
      !parsed.email ||
      parsed.role !== 'admin' ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return { sub: parsed.sub, email: parsed.email };
  } catch {
    return null;
  }
}

export async function logBlockedAttempt(
  dbUser: DbUserContext,
  status: ZambiaSecurityStatus
): Promise<void> {
  const now = Date.now();
  const lastLogged = recentBlockedLogMap.get(dbUser.email) ?? 0;
  if (now - lastLogged < 60_000) return;
  recentBlockedLogMap.set(dbUser.email, now);
  try {
    await db.insert(auditLogs).values({
      userId: dbUser.id,
      userEmail: dbUser.email,
      action: 'OVERNIGHT_ACCESS_BLOCKED',
      entityType: 'security_settings',
      entityId: dbUser.roleName,
      details: `Blocked ${dbUser.roleName} access at ${status.zambiaTimeStr} CAT (schedule ${status.openingTime}-${status.closingTime})`,
    });
  } catch (err) {
    console.error('Failed to write blocked audit log:', err);
  }
}

async function loadDbUserById(userId: string): Promise<DbUserContext | null> {
  const rows = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      branchId: users.branchId,
      isActive: users.isActive,
      roleName: roles.roleName,
      permissions: roles.permissions,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    branchId: row.branchId,
    roleName: (row.roleName as DbUserContext['roleName']) || 'customer',
    permissions: row.permissions || {},
    isActive: row.isActive,
  };
}

export async function ensureAdminDbUser(
  rawEmail: string,
  fullName = 'REMS Enterprise Admin'
): Promise<DbUserContext> {
  const email = rawEmail.trim().toLowerCase();

  const [adminRole] = await db
    .select()
    .from(roles)
    .where(eq(roles.roleName, 'admin'))
    .limit(1);

  const [hqBranch] = await db
    .select()
    .from(branches)
    .where(sql`${branches.branchCode} IN ('WH-LUS', 'HQ-LUS')`)
    .limit(1);

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing.length > 0) {
    const row = existing[0];
    if (row.roleId !== adminRole?.id && adminRole) {
      await db
        .update(users)
        .set({
          roleId: adminRole.id,
          branchId: row.branchId ?? hqBranch?.id ?? null,
        })
        .where(eq(users.id, row.id));
    }
    return {
      id: row.id,
      uid: row.uid,
      email: row.email,
      fullName: row.fullName,
      branchId: row.branchId ?? hqBranch?.id ?? null,
      roleName: 'admin',
      permissions: adminRole?.permissions || {},
      isActive: row.isActive,
    };
  }

  const uid = `admin-${crypto.createHash('sha256').update(email).digest('hex').slice(0, 16)}`;
  const [inserted] = await db
    .insert(users)
    .values({
      uid,
      email,
      fullName,
      roleId: adminRole?.id ?? null,
      branchId: hqBranch?.id ?? null,
      isActive: true,
    })
    .returning();

  return {
    id: inserted.id,
    uid: inserted.uid,
    email: inserted.email,
    fullName: inserted.fullName,
    branchId: inserted.branchId,
    roleName: 'admin',
    permissions: adminRole?.permissions || {},
    isActive: inserted.isActive,
  };
}

async function syncAuthenticatedUser(decoded: DecodedIdToken): Promise<DbUserContext> {
  const uid = decoded.uid;
  const email = (decoded.email ?? `${uid}@innowear.zm`).toLowerCase();
  const fullName = decoded.name || email.split('@')[0] || 'INNOWEAR User';

  const existing = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      branchId: users.branchId,
      isActive: users.isActive,
      roleName: roles.roleName,
      permissions: roles.permissions,
    })
    .from(users)
    .leftJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.uid, uid))
    .limit(1);

  if (existing.length > 0) {
    const row = existing[0];
    if (isAuthorizedAdminEmail(row.email) && row.roleName !== 'admin') {
      return ensureAdminDbUser(row.email, row.fullName);
    }
    return {
      id: row.id,
      uid: row.uid,
      email: row.email,
      fullName: row.fullName,
      branchId: row.branchId,
      roleName: (row.roleName as DbUserContext['roleName']) || 'customer',
      permissions: row.permissions || {},
      isActive: row.isActive,
    };
  }

  // If this authorized admin email was already provisioned via email/password login, link its Firebase uid
  if (isAuthorizedAdminEmail(email)) {
    const byEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (byEmail.length > 0) {
      await db.update(users).set({ uid }).where(eq(users.id, byEmail[0].id));
      return ensureAdminDbUser(email, byEmail[0].fullName);
    }
  }

  // Determine initial role: authorized admin email or very first non-seeded human user gets admin
  const humanUsersCount = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(sql`${users.uid} NOT LIKE 'seed-%'`);

  const isInitialAdmin =
    isAuthorizedAdminEmail(email) || (humanUsersCount[0]?.count ?? 0) === 0;
  const targetRoleName = isInitialAdmin ? 'admin' : 'customer';

  const roleRows = await db
    .select()
    .from(roles)
    .where(eq(roles.roleName, targetRoleName))
    .limit(1);

  const hqBranchRows = await db
    .select()
    .from(branches)
    .where(sql`${branches.branchCode} IN ('WH-LUS', 'HQ-LUS')`)
    .limit(1);

  const roleId = roleRows[0]?.id ?? null;
  const branchId = isInitialAdmin ? (hqBranchRows[0]?.id ?? null) : null;

  const [upserted] = await db
    .insert(users)
    .values({
      uid,
      email,
      fullName,
      roleId,
      branchId,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        fullName,
      },
    })
    .returning();

  return {
    id: upserted.id,
    uid: upserted.uid,
    email: upserted.email,
    fullName: upserted.fullName,
    branchId: upserted.branchId,
    roleName: targetRoleName,
    permissions: roleRows[0]?.permissions || {},
    isActive: upserted.isActive,
  };
}

async function resolveBearerUser(token: string): Promise<{
  decoded?: DecodedIdToken;
  dbUser: DbUserContext | null;
}> {
  const customClaims = verifyAdminSessionToken(token);
  if (customClaims) {
    const dbUser = await loadDbUserById(customClaims.sub);
    if (!dbUser || dbUser.roleName !== 'admin') {
      return { dbUser: null };
    }
    return { dbUser };
  }

  const decoded = await adminAuth.verifyIdToken(token);
  const dbUser = await syncAuthenticatedUser(decoded);
  return { decoded, dbUser };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing token' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty token' });
    return;
  }

  try {
    const resolved = await resolveBearerUser(token);
    if (!resolved.dbUser) {
      res.status(401).json({ error: 'Unauthorized: Invalid session' });
      return;
    }
    req.user = resolved.decoded;
    req.dbUser = resolved.dbUser;
    if (!req.dbUser.isActive) {
      res.status(403).json({ error: 'Account is deactivated. Contact an administrator.' });
      return;
    }
    next();
  } catch (error) {
    console.error('Error verifying auth token:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const resolved = await resolveBearerUser(token);
        if (resolved.dbUser && resolved.dbUser.isActive) {
          req.user = resolved.decoded;
          req.dbUser = resolved.dbUser;
        }
      } catch {
        // Ignore invalid optional token for public routes
      }
    }
  }
  next();
};

export function requireRoles(
  ...allowed: Array<'admin' | 'manager' | 'cashier' | 'staff' | 'customer'>
) {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.dbUser) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const effectiveAllowed = new Set<string>(allowed);
    if (effectiveAllowed.has('staff')) {
      effectiveAllowed.add('cashier');
    }
    if (effectiveAllowed.has('cashier')) {
      effectiveAllowed.add('staff');
    }
    if (!effectiveAllowed.has(req.dbUser.roleName)) {
      res.status(403).json({ error: 'Forbidden: Insufficient role permissions' });
      return;
    }

    try {
      const settings = await getSecuritySettings();
      const status = evaluateZambiaSecurityStatus(settings);
      req.securityStatus = status;

      if (status.isStaffLockedNow) {
        if (
          req.dbUser.roleName === 'manager' ||
          req.dbUser.roleName === 'cashier' ||
          req.dbUser.roleName === 'staff'
        ) {
          await logBlockedAttempt(req.dbUser, status);
          res.status(423).json({
            error: `System is locked overnight (${status.closingTime}–${status.openingTime} CAT). Staff, cashier, and manager access resumes at ${status.openingTime} CAT.`,
            code: 'SYSTEM_OVERNIGHT_LOCK',
            securityStatus: status,
          });
          return;
        }
        if (req.dbUser.roleName === 'admin' && !status.adminOvernightAccess) {
          await logBlockedAttempt(req.dbUser, status);
          res.status(423).json({
            error: `Overnight admin access is currently disabled (${status.closingTime}–${status.openingTime} CAT).`,
            code: 'SYSTEM_OVERNIGHT_LOCK',
            securityStatus: status,
          });
          return;
        }
      }

      next();
    } catch (error) {
      console.error('Security schedule enforcement check failed:', error);
      res.status(500).json({ error: 'Security policy verification failed.' });
    }
  };
}

import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { securitySettings } from '../db/schema.ts';

export interface SecurityConfigRecord {
  id: number;
  openingTime: string;
  closingTime: string;
  isScheduledLockEnabled: boolean;
  adminOvernightAccess: boolean;
  customerStoreOpen24h: boolean;
  timezone: string;
  updatedBy: string | null;
  updatedAt: Date;
}

export interface ZambiaSecurityStatus {
  openingTime: string;
  closingTime: string;
  isScheduledLockEnabled: boolean;
  adminOvernightAccess: boolean;
  customerStoreOpen24h: boolean;
  timezone: string;
  zambiaTimeStr: string;
  zambiaShortTimeStr: string;
  zambiaDateStr: string;
  isWithinBusinessHours: boolean;
  isStaffLockedNow: boolean;
  isCustomerStoreOpenNow: boolean;
  updatedBy: string | null;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTime24h(value: string): boolean {
  return TIME_RE.test(value.trim());
}

function parseMinutes(hhmm: string, fallback: number): number {
  const m = TIME_RE.exec(hhmm.trim());
  if (!m) return fallback;
  return Number(m[1]) * 60 + Number(m[2]);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export async function getSecuritySettings(): Promise<SecurityConfigRecord> {
  const rows = await db
    .select()
    .from(securitySettings)
    .where(eq(securitySettings.id, 1))
    .limit(1);

  if (rows.length > 0) {
    return rows[0];
  }

  const [created] = await db
    .insert(securitySettings)
    .values({
      id: 1,
      openingTime: '08:00',
      closingTime: '21:00',
      isScheduledLockEnabled: true,
      adminOvernightAccess: true,
      customerStoreOpen24h: true,
      timezone: 'Africa/Lusaka',
      updatedBy: 'system',
    })
    .onConflictDoNothing()
    .returning();

  if (created) return created;

  const retry = await db
    .select()
    .from(securitySettings)
    .where(eq(securitySettings.id, 1))
    .limit(1);
  return retry[0];
}

export function evaluateZambiaSecurityStatus(
  config: SecurityConfigRecord,
  now: Date = new Date()
): ZambiaSecurityStatus {
  // Central Africa Time (CAT) is strictly UTC+2 year-round
  const catMs = now.getTime() + 2 * 60 * 60 * 1000;
  const cat = new Date(catMs);

  const year = cat.getUTCFullYear();
  const month = cat.getUTCMonth() + 1;
  const day = cat.getUTCDate();
  const hours = cat.getUTCHours();
  const minutes = cat.getUTCMinutes();
  const seconds = cat.getUTCSeconds();

  const zambiaDateStr = `${year}-${pad2(month)}-${pad2(day)}`;
  const zambiaShortTimeStr = `${pad2(hours)}:${pad2(minutes)}`;
  const zambiaTimeStr = `${zambiaShortTimeStr}:${pad2(seconds)}`;

  const nowMinutes = hours * 60 + minutes;
  const openMinutes = parseMinutes(config.openingTime, 8 * 60);
  const closeMinutes = parseMinutes(config.closingTime, 21 * 60);

  let isWithinBusinessHours = true;
  if (openMinutes < closeMinutes) {
    // Normal daytime window e.g. 08:00 - 20:59 inclusive (closes at 21:00)
    isWithinBusinessHours = nowMinutes >= openMinutes && nowMinutes < closeMinutes;
  } else if (openMinutes > closeMinutes) {
    isWithinBusinessHours = nowMinutes >= openMinutes || nowMinutes < closeMinutes;
  }

  const isStaffLockedNow = config.isScheduledLockEnabled && !isWithinBusinessHours;
  const isCustomerStoreOpenNow =
    !config.isScheduledLockEnabled || isWithinBusinessHours || config.customerStoreOpen24h;

  return {
    openingTime: config.openingTime,
    closingTime: config.closingTime,
    isScheduledLockEnabled: config.isScheduledLockEnabled,
    adminOvernightAccess: config.adminOvernightAccess,
    customerStoreOpen24h: config.customerStoreOpen24h,
    timezone: 'CAT (UTC+2)',
    zambiaTimeStr,
    zambiaShortTimeStr,
    zambiaDateStr,
    isWithinBusinessHours,
    isStaffLockedNow,
    isCustomerStoreOpenNow,
    updatedBy: config.updatedBy,
  };
}

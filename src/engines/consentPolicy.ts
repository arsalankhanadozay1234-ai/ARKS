import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { releasePolicies, stewardGrants, stewards } from '../db/schema.ts';

// =============================================================================
// Engine 7: Consent & Release Policy Engine
// - Manages steward scope catalog, inactivity countdowns, and readiness checks
// =============================================================================

export const STEWARD_SCOPE_CATALOG = [
  { key: 'health_biometrics', label: 'Biometric Logs & Trends', pillar: 'health' },
  { key: 'health_records', label: 'Clinical Records Metadata', pillar: 'health' },
  { key: 'twin_memories', label: 'Living Memory Graph', pillar: 'twin' },
  { key: 'legacy_letters', label: 'Legacy Letters & Wishes', pillar: 'legacy' },
  { key: 'estate_inventory', label: 'Digital Estate Inventory', pillar: 'legacy' },
  { key: 'vault_attachments', label: 'Encrypted Vault Artifacts', pillar: 'legacy' },
] as const;

export type StewardScopeKey = (typeof STEWARD_SCOPE_CATALOG)[number]['key'];

export async function getReleaseReadiness(userId: number) {
  try {
    const [policyRows, stewardRows, grantRows] = await Promise.all([
      db.select().from(releasePolicies).where(eq(releasePolicies.userId, userId)).limit(1),
      db.select().from(stewards).where(eq(stewards.userId, userId)),
      db.select().from(stewardGrants).where(eq(stewardGrants.userId, userId)),
    ]);

    const policy = policyRows[0];
    const lastCheckIn = policy?.lastCheckInAt ? new Date(policy.lastCheckInAt) : new Date();
    const inactivityDays = policy?.inactivityDays ?? 90;
    const nextCheckInDue = new Date(lastCheckIn.getTime() + inactivityDays * 24 * 60 * 60 * 1000);
    const daysRemaining = Math.max(
      0,
      Math.ceil((nextCheckInDue.getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
    );

    const activeExecutors = stewardRows.filter((s) => s.role === 'executor').length;
    const grantedScopesCount = grantRows.filter((g) => g.granted).length;

    return {
      policy: policy ?? null,
      daysRemaining,
      nextCheckInDue: nextCheckInDue.toISOString(),
      stewardCount: stewardRows.length,
      activeExecutors,
      grantedScopesCount,
      checks: [
        {
          id: 'has_steward',
          label: 'At least one trusted steward nominated',
          passed: stewardRows.length > 0,
        },
        {
          id: 'has_executor',
          label: 'Primary executor designated',
          passed: activeExecutors >= (policy?.requireDualExecutor ? 2 : 1),
        },
        {
          id: 'has_grant',
          label: 'Granular access scopes assigned',
          passed: grantedScopesCount > 0,
        },
        {
          id: 'check_in_current',
          label: 'Inactivity check-in is current',
          passed: daysRemaining > 0,
        },
      ],
    };
  } catch (error) {
    console.error('Failed to evaluate release readiness:', error);
    throw new Error('Could not compute continuity release policy.', { cause: error });
  }
}

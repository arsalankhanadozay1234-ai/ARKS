import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { releasePolicies, twinProfiles, userProfiles, users } from '../db/schema.ts';
import { logAuditEvent } from './auditEngine.ts';

// =============================================================================
// Engine 1: Identity & Auth Engine
// - Synchronizes Firebase Auth identities into PostgreSQL users atomically
// - Ensures companion profile, Twin persona, and release policy rows exist
// =============================================================================

export async function getOrCreateAccount(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  photoUrl?: string | null;
}) {
  try {
    const [existing] = await db.select().from(users).where(eq(users.uid, params.uid)).limit(1);

    const [user] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email,
        displayName: params.displayName ?? null,
        photoUrl: params.photoUrl ?? null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email,
          displayName: params.displayName ?? existing?.displayName ?? null,
          photoUrl: params.photoUrl ?? existing?.photoUrl ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    if (!existing) {
      await db
        .insert(userProfiles)
        .values({
          userId: user.id,
          displayName: params.displayName || params.email.split('@')[0] || 'Vault Owner',
          timezone: 'UTC',
          defaultAiContextOptIn: true,
          onboardingCompleted: false,
        })
        .onConflictDoNothing();

      await db
        .insert(twinProfiles)
        .values({
          userId: user.id,
          twinName: `${(params.displayName || 'My').split(' ')[0]}'s ARKS Twin`,
        })
        .onConflictDoNothing();

      await db
        .insert(releasePolicies)
        .values({
          userId: user.id,
          inactivityDays: 90,
          gracePeriodDays: 14,
          releaseInstructions: '',
        })
        .onConflictDoNothing();

      await logAuditEvent({
        userId: user.id,
        engine: 'identity_auth',
        action: 'vault_initialized',
        module: 'overview',
        summary: 'Initialized private ARKS vault and default privacy policies.',
      });
    } else {
      // Ensure companion rows always exist even if partially created previously
      await db
        .insert(userProfiles)
        .values({
          userId: user.id,
          displayName: params.displayName || params.email.split('@')[0] || 'Vault Owner',
        })
        .onConflictDoNothing();
      await db.insert(twinProfiles).values({ userId: user.id }).onConflictDoNothing();
      await db.insert(releasePolicies).values({ userId: user.id }).onConflictDoNothing();
    }

    const [profile] = await db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, user.id))
      .limit(1);

    return { user, profile };
  } catch (error) {
    console.error('Database user synchronization failed:', error);
    throw new Error('Could not initialize account session.', { cause: error });
  }
}

export async function updateUserProfile(
  userId: number,
  updates: {
    displayName: string;
    timezone: string;
    lifeStatement?: string | null;
    defaultAiContextOptIn?: boolean;
    onboardingCompleted?: boolean;
  },
) {
  try {
    const [updated] = await db
      .update(userProfiles)
      .set({
        displayName: updates.displayName,
        timezone: updates.timezone,
        lifeStatement: updates.lifeStatement ?? null,
        ...(updates.defaultAiContextOptIn !== undefined
          ? { defaultAiContextOptIn: updates.defaultAiContextOptIn }
          : {}),
        ...(updates.onboardingCompleted !== undefined
          ? { onboardingCompleted: updates.onboardingCompleted }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(userProfiles.userId, userId))
      .returning();

    await logAuditEvent({
      userId,
      engine: 'identity_auth',
      action: 'profile_updated',
      module: 'overview',
      summary: updates.onboardingCompleted
        ? 'Completed vault onboarding preferences.'
        : 'Updated owner profile and timezone settings.',
    });

    return updated;
  } catch (error) {
    console.error('Failed to update user profile:', error);
    throw new Error('Could not save profile changes.', { cause: error });
  }
}

import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  biometricLogs,
  clinicalRecords,
  estateAssets,
  identityRecords,
  legacyLetters,
  lifeChapters,
  longevityItems,
  medicationLogs,
  medications,
  memories,
  reflections,
  releasePolicies,
  stewardGrants,
  stewards,
  twinConversations,
  twinMessages,
  twinProfiles,
  userProfiles,
  users,
  vaultAttachments,
} from '../db/schema.ts';
import { decryptText } from './privacyGuard.ts';

// =============================================================================
// Engine 8: Audit & Integrity Engine
// - Append-only event recording for sensitive vault actions
// - Full portable JSON and CSV export scoped strictly to authenticated user
// =============================================================================

export type AuditEngineName =
  | 'identity_auth'
  | 'vault_storage'
  | 'privacy_guard'
  | 'memory_context'
  | 'ai_orchestration'
  | 'timeline'
  | 'consent_policy'
  | 'audit';

export type AuditModuleName = 'overview' | 'health' | 'twin' | 'legacy' | 'vault';

export async function logAuditEvent(params: {
  userId: number;
  engine: AuditEngineName;
  action: string;
  module: AuditModuleName;
  targetId?: string | number | null;
  summary: string;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId: params.userId,
      engine: params.engine,
      action: params.action,
      module: params.module,
      targetId: params.targetId !== undefined && params.targetId !== null ? String(params.targetId) : null,
      summary: params.summary.slice(0, 300),
    });
  } catch (error) {
    console.error('Failed to append audit log:', error);
  }
}

export async function getAuditLogsForUser(userId: number, moduleFilter?: string, limit = 100) {
  try {
    const safeLimit = Math.min(Math.max(limit, 1), 250);
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, userId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(safeLimit);

    if (moduleFilter && moduleFilter !== 'all') {
      return rows.filter((r) => r.module === moduleFilter);
    }
    return rows;
  } catch (error) {
    console.error('Failed to read audit logs:', error);
    throw new Error('Could not load vault activity log.', { cause: error });
  }
}

export async function buildVaultExportJson(userId: number) {
  try {
    const [
      userRows,
      profileRows,
      bioRows,
      clinicalRows,
      medRows,
      medLogRows,
      longevityRows,
      twinProfileRows,
      memoryRows,
      convRows,
      msgRows,
      reflectionRows,
      identityRows,
      chapterRows,
      assetRows,
      letterRows,
      stewardRows,
      grantRows,
      policyRows,
      attachmentRows,
      auditRows,
    ] = await Promise.all([
      db.select({ id: users.id, email: users.email, displayName: users.displayName, createdAt: users.createdAt }).from(users).where(eq(users.id, userId)),
      db.select().from(userProfiles).where(eq(userProfiles.userId, userId)),
      db.select().from(biometricLogs).where(eq(biometricLogs.userId, userId)).orderBy(desc(biometricLogs.recordedDate)),
      db.select().from(clinicalRecords).where(eq(clinicalRecords.userId, userId)).orderBy(desc(clinicalRecords.recordDate)),
      db.select().from(medications).where(eq(medications.userId, userId)),
      db.select().from(medicationLogs).where(eq(medicationLogs.userId, userId)).orderBy(desc(medicationLogs.takenDate)),
      db.select().from(longevityItems).where(eq(longevityItems.userId, userId)),
      db.select().from(twinProfiles).where(eq(twinProfiles.userId, userId)),
      db.select().from(memories).where(eq(memories.userId, userId)).orderBy(desc(memories.createdAt)),
      db.select().from(twinConversations).where(eq(twinConversations.userId, userId)).orderBy(desc(twinConversations.updatedAt)),
      db.select().from(twinMessages).where(eq(twinMessages.userId, userId)).orderBy(desc(twinMessages.createdAt)),
      db.select().from(reflections).where(eq(reflections.userId, userId)).orderBy(desc(reflections.reflectionDate)),
      db.select().from(identityRecords).where(eq(identityRecords.userId, userId)),
      db.select().from(lifeChapters).where(eq(lifeChapters.userId, userId)).orderBy(desc(lifeChapters.startDate)),
      db.select().from(estateAssets).where(eq(estateAssets.userId, userId)),
      db.select().from(legacyLetters).where(eq(legacyLetters.userId, userId)).orderBy(desc(legacyLetters.createdAt)),
      db.select().from(stewards).where(eq(stewards.userId, userId)),
      db.select().from(stewardGrants).where(eq(stewardGrants.userId, userId)),
      db.select().from(releasePolicies).where(eq(releasePolicies.userId, userId)),
      db
        .select({
          id: vaultAttachments.id,
          pillar: vaultAttachments.pillar,
          submodule: vaultAttachments.submodule,
          title: vaultAttachments.title,
          originalFilename: vaultAttachments.originalFilename,
          mimeType: vaultAttachments.mimeType,
          sizeBytes: vaultAttachments.sizeBytes,
          sha256Checksum: vaultAttachments.sha256Checksum,
          visibilityTier: vaultAttachments.visibilityTier,
          notesEncrypted: vaultAttachments.notesEncrypted,
          createdAt: vaultAttachments.createdAt,
        })
        .from(vaultAttachments)
        .where(eq(vaultAttachments.userId, userId)),
      db.select().from(auditLogs).where(eq(auditLogs.userId, userId)).orderBy(desc(auditLogs.createdAt)).limit(500),
    ]);

    await logAuditEvent({
      userId,
      engine: 'audit',
      action: 'export_json',
      module: 'vault',
      summary: 'Exported portable full-vault JSON archive across all 12 submodules.',
    });

    return {
      schemaVersion: '1.1',
      exportedAt: new Date().toISOString(),
      nonGeneticPolicy: 'DNA and genomic data are strictly excluded from ARKS archives.',
      account: userRows[0] ?? null,
      profile: profileRows[0] ?? null,
      health: {
        biometricLogs: bioRows.map((b) => ({
          id: b.id,
          recordedDate: b.recordedDate,
          sleepHours: b.sleepHours,
          restingHr: b.restingHr,
          hrvMs: b.hrvMs,
          energyScore: b.energyScore,
          systolicBp: b.systolicBp,
          diastolicBp: b.diastolicBp,
          steps: b.steps,
          weightKg: b.weightKg,
          notes: decryptText(b.notesEncrypted),
          allowAiContext: b.allowAiContext,
        })),
        clinicalRecords: clinicalRows.map((c) => ({
          id: c.id,
          recordDate: c.recordDate,
          recordType: c.recordType,
          providerName: c.providerName,
          title: c.title,
          summary: decryptText(c.summaryEncrypted),
          biomarkers: c.biomarkersJson ?? [],
          allowAiContext: c.allowAiContext,
        })),
        medications: medRows,
        medicationLogs: medLogRows,
        longevityItems: longevityRows,
      },
      personalAiAndTwin: {
        personaProfile: twinProfileRows[0] ?? null,
        memories: memoryRows.map((m) => ({
          id: m.id,
          title: m.title,
          category: m.category,
          memoryDate: m.memoryDate,
          content: decryptText(m.contentEncrypted),
          peopleTags: m.peopleTags,
          topicTags: m.topicTags,
          visibilityTier: m.visibilityTier,
          allowAiContext: m.allowAiContext,
          createdAt: m.createdAt,
        })),
        conversations: convRows,
        messages: msgRows,
        reflections: reflectionRows.map((r) => ({
          id: r.id,
          reflectionDate: r.reflectionDate,
          prompt: r.prompt,
          entry: decryptText(r.entryEncrypted),
          synthesisText: r.synthesisText,
          allowAiContext: r.allowAiContext,
        })),
      },
      identityAndLegacy: {
        identityRecords: identityRows.map((i) => ({
          id: i.id,
          recordType: i.recordType,
          label: i.label,
          locationHint: i.locationHint,
          issuer: i.issuer,
          expiryDate: i.expiryDate,
          notes: decryptText(i.notesEncrypted),
        })),
        lifeChapters: chapterRows.map((ch) => ({
          id: ch.id,
          title: ch.title,
          startDate: ch.startDate,
          endDate: ch.endDate,
          location: ch.location,
          summary: decryptText(ch.summaryEncrypted),
        })),
        estateAssets: assetRows.map((a) => ({
          id: a.id,
          name: a.name,
          category: a.category,
          provider: a.provider,
          accessLocationHint: a.accessLocationHint,
          dispositionWish: a.dispositionWish,
          notes: decryptText(a.notesEncrypted),
        })),
        letters: letterRows.map((l) => ({
          id: l.id,
          title: l.title,
          recipientName: l.recipientName,
          recipientEmail: l.recipientEmail,
          unlockRule: l.unlockRule,
          unlockDate: l.unlockDate,
          body: decryptText(l.bodyEncrypted),
          sealed: l.sealed,
          createdAt: l.createdAt,
        })),
        stewards: stewardRows,
        stewardGrants: grantRows,
        releasePolicy: policyRows[0] ?? null,
        attachmentManifest: attachmentRows.map((a) => ({
          id: a.id,
          pillar: a.pillar,
          submodule: a.submodule,
          title: a.title,
          originalFilename: a.originalFilename,
          mimeType: a.mimeType,
          sizeBytes: a.sizeBytes,
          sha256Checksum: a.sha256Checksum,
          visibilityTier: a.visibilityTier,
          notes: decryptText(a.notesEncrypted),
          createdAt: a.createdAt,
        })),
      },
      auditLogs: auditRows,
    };
  } catch (error) {
    console.error('Failed to build JSON export:', error);
    throw new Error('Could not generate archive export.', { cause: error });
  }
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function buildBiometricsCsv(userId: number): Promise<string> {
  try {
    const rows = await db
      .select()
      .from(biometricLogs)
      .where(eq(biometricLogs.userId, userId))
      .orderBy(desc(biometricLogs.recordedDate));

    await logAuditEvent({
      userId,
      engine: 'audit',
      action: 'export_csv',
      module: 'health',
      summary: 'Exported biometric log history as CSV.',
    });

    const header = [
      'recorded_date',
      'sleep_hours',
      'resting_hr_bpm',
      'hrv_ms',
      'energy_score',
      'systolic_bp',
      'diastolic_bp',
      'steps',
      'weight_kg',
      'ai_context_enabled',
      'notes',
    ].join(',');

    const lines = rows.map((r) =>
      [
        r.recordedDate,
        r.sleepHours ?? '',
        r.restingHr ?? '',
        r.hrvMs ?? '',
        r.energyScore ?? '',
        r.systolicBp ?? '',
        r.diastolicBp ?? '',
        r.steps ?? '',
        r.weightKg ?? '',
        r.allowAiContext ? 'yes' : 'no',
        decryptText(r.notesEncrypted),
      ]
        .map(escapeCsvCell)
        .join(','),
    );

    return [header, ...lines].join('\n');
  } catch (error) {
    console.error('Failed to build CSV export:', error);
    throw new Error('Could not generate CSV export.', { cause: error });
  }
}

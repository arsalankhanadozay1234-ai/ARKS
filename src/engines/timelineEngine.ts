import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  biometricLogs,
  clinicalRecords,
  legacyLetters,
  lifeChapters,
  memories,
  reflections,
  vaultAttachments,
} from '../db/schema.ts';
import { decryptText } from './privacyGuard.ts';

// =============================================================================
// Engine 6: Timeline & Correlation Engine
// - Merges dated events across all 3 ARKS pillars into one chronological stream
// =============================================================================

export interface UnifiedTimelineEvent {
  id: string;
  pillar: 'health' | 'twin' | 'legacy';
  kind: string;
  date: string; // YYYY-MM-DD
  title: string;
  excerpt: string;
  targetView: string;
}

export async function getUnifiedTimeline(userId: number, limit = 30): Promise<UnifiedTimelineEvent[]> {
  try {
    const [bioRows, clinicalRows, memRows, refRows, chapterRows, letterRows, attachRows] = await Promise.all([
      db.select().from(biometricLogs).where(eq(biometricLogs.userId, userId)).orderBy(desc(biometricLogs.recordedDate)).limit(12),
      db.select().from(clinicalRecords).where(eq(clinicalRecords.userId, userId)).orderBy(desc(clinicalRecords.recordDate)).limit(10),
      db.select().from(memories).where(eq(memories.userId, userId)).orderBy(desc(memories.createdAt)).limit(12),
      db.select().from(reflections).where(eq(reflections.userId, userId)).orderBy(desc(reflections.reflectionDate)).limit(10),
      db.select().from(lifeChapters).where(eq(lifeChapters.userId, userId)).orderBy(desc(lifeChapters.startDate)).limit(10),
      db.select().from(legacyLetters).where(eq(legacyLetters.userId, userId)).orderBy(desc(legacyLetters.createdAt)).limit(10),
      db
        .select({
          id: vaultAttachments.id,
          pillar: vaultAttachments.pillar,
          title: vaultAttachments.title,
          originalFilename: vaultAttachments.originalFilename,
          createdAt: vaultAttachments.createdAt,
        })
        .from(vaultAttachments)
        .where(eq(vaultAttachments.userId, userId))
        .orderBy(desc(vaultAttachments.createdAt))
        .limit(10),
    ]);

    const events: UnifiedTimelineEvent[] = [];

    for (const b of bioRows) {
      const stats = [
        b.sleepHours !== null ? `${b.sleepHours}h sleep` : null,
        b.hrvMs !== null ? `${b.hrvMs}ms HRV` : null,
        b.restingHr !== null ? `${b.restingHr} bpm` : null,
        b.energyScore !== null ? `Energy ${b.energyScore}/10` : null,
      ]
        .filter(Boolean)
        .join(' · ');
      events.push({
        id: `bio-${b.id}`,
        pillar: 'health',
        kind: 'Biometric Log',
        date: b.recordedDate,
        title: stats || 'Daily Biometric Check-In',
        excerpt: decryptText(b.notesEncrypted).slice(0, 120),
        targetView: 'biometrics',
      });
    }

    for (const c of clinicalRows) {
      events.push({
        id: `clin-${c.id}`,
        pillar: 'health',
        kind: `Clinical · ${c.recordType.replace('_', ' ')}`,
        date: c.recordDate,
        title: c.title,
        excerpt: c.providerName || decryptText(c.summaryEncrypted).slice(0, 120),
        targetView: 'clinical',
      });
    }

    for (const m of memRows) {
      const dateStr = m.memoryDate || m.createdAt.toISOString().slice(0, 10);
      events.push({
        id: `mem-${m.id}`,
        pillar: 'twin',
        kind: `Memory · ${m.category}`,
        date: dateStr,
        title: m.title,
        excerpt: decryptText(m.contentEncrypted).slice(0, 120),
        targetView: 'memories',
      });
    }

    for (const r of refRows) {
      events.push({
        id: `ref-${r.id}`,
        pillar: 'twin',
        kind: 'Reflection',
        date: r.reflectionDate,
        title: r.prompt,
        excerpt: decryptText(r.entryEncrypted).slice(0, 120),
        targetView: 'reflections',
      });
    }

    for (const ch of chapterRows) {
      events.push({
        id: `chap-${ch.id}`,
        pillar: 'legacy',
        kind: 'Life Chapter',
        date: ch.startDate,
        title: ch.title,
        excerpt: ch.location || decryptText(ch.summaryEncrypted).slice(0, 120),
        targetView: 'identity',
      });
    }

    for (const l of letterRows) {
      events.push({
        id: `letter-${l.id}`,
        pillar: 'legacy',
        kind: l.sealed ? 'Sealed Letter' : 'Draft Letter',
        date: l.createdAt.toISOString().slice(0, 10),
        title: `${l.title} → ${l.recipientName}`,
        excerpt: l.sealed ? 'Sealed for scheduled legacy release.' : decryptText(l.bodyEncrypted).slice(0, 120),
        targetView: 'legacy-vault',
      });
    }

    for (const a of attachRows) {
      events.push({
        id: `att-${a.id}`,
        pillar: (a.pillar as 'health' | 'twin' | 'legacy') || 'legacy',
        kind: 'Encrypted Artifact',
        date: a.createdAt.toISOString().slice(0, 10),
        title: a.title,
        excerpt: a.originalFilename,
        targetView: 'legacy-vault',
      });
    }

    events.sort((a, b) => b.date.localeCompare(a.date));
    return events.slice(0, limit);
  } catch (error) {
    console.error('Failed to build unified timeline:', error);
    throw new Error('Could not build chronological life timeline.', { cause: error });
  }
}

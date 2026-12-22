import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  biometricLogs,
  clinicalRecords,
  memories,
  reflections,
  twinProfiles,
  type CitationItem,
} from '../db/schema.ts';
import { decryptText } from './privacyGuard.ts';

// =============================================================================
// Engine 4: Memory Indexing & Context Engine
// - Consent-first retrieval assembling ONLY items flagged allowAiContext: true
// - Includes opted-in memories, reflections, clinical summaries, and biometrics
// =============================================================================

export interface TwinContextPacket {
  personaBlock: string;
  memoryBlock: string;
  healthBlock: string;
  citations: CitationItem[];
  twinName: string;
  boundaryRules: string;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

export async function assembleTwinContext(userId: number, userQuery: string): Promise<TwinContextPacket> {
  try {
    const [personaRows, memoryRows, reflectionRows, bioRows, clinicalRows] = await Promise.all([
      db.select().from(twinProfiles).where(eq(twinProfiles.userId, userId)).limit(1),
      db
        .select()
        .from(memories)
        .where(and(eq(memories.userId, userId), eq(memories.allowAiContext, true)))
        .orderBy(desc(memories.updatedAt))
        .limit(60),
      db
        .select()
        .from(reflections)
        .where(and(eq(reflections.userId, userId), eq(reflections.allowAiContext, true)))
        .orderBy(desc(reflections.reflectionDate))
        .limit(20),
      db
        .select()
        .from(biometricLogs)
        .where(and(eq(biometricLogs.userId, userId), eq(biometricLogs.allowAiContext, true)))
        .orderBy(desc(biometricLogs.recordedDate))
        .limit(14),
      db
        .select()
        .from(clinicalRecords)
        .where(and(eq(clinicalRecords.userId, userId), eq(clinicalRecords.allowAiContext, true)))
        .orderBy(desc(clinicalRecords.recordDate))
        .limit(10),
    ]);

    const persona = personaRows[0];
    const citations: CitationItem[] = [];

    const twinName = persona?.twinName || 'My ARKS Twin';
    const boundaryRules =
      persona?.boundaryRules ||
      'Never invent facts absent from my archive. Never give medical diagnoses. Cite memories clearly when referenced.';

    const personaParts: string[] = [];
    if (persona) {
      personaParts.push(`Twin Name: ${persona.twinName}`);
      if (persona.toneStyle) personaParts.push(`Tone & Style: ${persona.toneStyle}`);
      if (persona.coreValues) personaParts.push(`Core Values: ${persona.coreValues}`);
      if (persona.worldview) personaParts.push(`Worldview: ${persona.worldview}`);
      if (persona.decisionPrinciples) personaParts.push(`Decision Principles: ${persona.decisionPrinciples}`);
      if (persona.communicationNotes) personaParts.push(`Communication Notes: ${persona.communicationNotes}`);

      if (persona.coreValues || persona.worldview || persona.decisionPrinciples) {
        citations.push({
          sourceType: 'persona',
          sourceId: String(persona.id),
          label: 'Twin Persona Profile',
          excerpt: (persona.coreValues || persona.worldview || persona.decisionPrinciples).slice(0, 140),
        });
      }
    }

    const queryTerms = new Set(tokenize(userQuery));
    const scoredMemories = memoryRows.map((m, idx) => {
      const content = decryptText(m.contentEncrypted);
      const haystack = `${m.title} ${m.category} ${(m.topicTags ?? []).join(' ')} ${(m.peopleTags ?? []).join(' ')} ${content}`;
      const words = tokenize(haystack);
      let score = 0;
      for (const w of words) {
        if (queryTerms.has(w)) score += 2;
      }
      return { row: m, content, score: score + Math.max(0, 1 - idx * 0.08) };
    });

    scoredMemories.sort((a, b) => b.score - a.score);
    const selectedMemories = scoredMemories.slice(0, 6);

    const contextLines = selectedMemories.map((item) => {
      const tags = [
        item.row.category,
        item.row.memoryDate || 'undated',
        ...(item.row.peopleTags?.length ? [`people: ${item.row.peopleTags.join(', ')}`] : []),
      ].join(' · ');

      citations.push({
        sourceType: 'memory',
        sourceId: String(item.row.id),
        label: item.row.title,
        excerpt: item.content.slice(0, 140),
      });

      return `- [Memory #${item.row.id}: "${item.row.title}" | ${tags}]\n  ${item.content.slice(0, 500)}`;
    });

    for (const ref of reflectionRows.slice(0, 3)) {
      const text = decryptText(ref.entryEncrypted);
      citations.push({
        sourceType: 'memory',
        sourceId: `ref-${ref.id}`,
        label: `Reflection (${ref.reflectionDate})`,
        excerpt: text.slice(0, 140),
      });
      contextLines.push(`- [Reflection ${ref.reflectionDate}: "${ref.prompt}"]\n  ${text.slice(0, 400)}`);
    }

    const healthParts: string[] = [];
    if (!persona || persona.includeHealthContext) {
      if (bioRows.length > 0) {
        const avg = (values: Array<number | null | undefined>) => {
          const nums = values.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
          if (!nums.length) return null;
          return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1));
        };

        const avgSleep = avg(bioRows.map((b) => b.sleepHours));
        const avgHrv = avg(bioRows.map((b) => b.hrvMs));
        const avgRhr = avg(bioRows.map((b) => b.restingHr));
        const avgEnergy = avg(bioRows.map((b) => b.energyScore));
        const latest = bioRows[0];

        const summaryParts = [
          `Recent ${bioRows.length} opted-in biometric logs (most recent: ${latest.recordedDate}):`,
          avgSleep !== null ? `avg sleep ${avgSleep} hrs` : null,
          avgHrv !== null ? `avg HRV ${avgHrv} ms` : null,
          avgRhr !== null ? `avg resting HR ${avgRhr} bpm` : null,
          avgEnergy !== null ? `avg energy ${avgEnergy}/10` : null,
        ].filter(Boolean);

        const bioSummary = summaryParts.join(' · ');
        healthParts.push(bioSummary);
        citations.push({
          sourceType: 'biometric',
          sourceId: String(latest.id),
          label: `Biometrics (${bioRows.length} logs)`,
          excerpt: bioSummary,
        });
      }

      for (const c of clinicalRows.slice(0, 3)) {
        const summary = decryptText(c.summaryEncrypted);
        const biomarkers = (c.biomarkersJson ?? [])
          .slice(0, 5)
          .map((b) => `${b.name}: ${b.value} ${b.unit}`)
          .join(', ');
        const text = `Clinical Record (${c.recordDate}, ${c.recordType}): ${c.title}${biomarkers ? ` [${biomarkers}]` : ''}${summary ? ` — ${summary.slice(0, 200)}` : ''}`;
        healthParts.push(text);
        citations.push({
          sourceType: 'biometric',
          sourceId: `clin-${c.id}`,
          label: c.title,
          excerpt: biomarkers || summary.slice(0, 120) || c.recordDate,
        });
      }
    }

    return {
      personaBlock: personaParts.length ? personaParts.join('\n') : 'No custom persona traits configured yet.',
      memoryBlock: contextLines.length ? contextLines.join('\n\n') : 'No opted-in memories or reflections added yet.',
      healthBlock:
        healthParts.length > 0
          ? healthParts.join('\n')
          : 'Health context sharing is disabled or no opted-in health records exist yet.',
      citations,
      twinName,
      boundaryRules,
    };
  } catch (error) {
    console.error('Failed to assemble twin context:', error);
    throw new Error('Could not load consented context for your AI Twin.', { cause: error });
  }
}

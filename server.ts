import dotenv from 'dotenv';
dotenv.config();

import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { z } from 'zod';
import { and, desc, eq, sql } from 'drizzle-orm';

import { db } from './src/db/index.ts';
import {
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
  vaultAttachments,
} from './src/db/schema.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateAccount, updateUserProfile } from './src/engines/identityAuth.ts';
import {
  PrivacyPolicyError,
  assertNoDnaOrGenomicContent,
  assertNoRawPasswordPattern,
  decryptText,
  encryptText,
} from './src/engines/privacyGuard.ts';
import {
  buildBiometricsCsv,
  buildVaultExportJson,
  getAuditLogsForUser,
  logAuditEvent,
} from './src/engines/auditEngine.ts';
import {
  MAX_ATTACHMENT_BYTES,
  deleteVaultAttachment,
  getVaultAttachmentBinary,
  listVaultAttachments,
  storeVaultAttachment,
} from './src/engines/vaultStorage.ts';
import { assembleTwinContext } from './src/engines/memoryContext.ts';
import { streamTwinReply, synthesizeReflection } from './src/engines/aiOrchestration.ts';
import { getUnifiedTimeline } from './src/engines/timelineEngine.ts';
import { STEWARD_SCOPE_CATALOG, getReleaseReadiness } from './src/engines/consentPolicy.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ATTACHMENT_BYTES },
});

// Helper to resolve the internal PostgreSQL user row from verified Firebase token
async function resolveUser(req: AuthRequest) {
  const decoded = req.user!;
  return getOrCreateAccount({
    uid: decoded.uid,
    email: decoded.email ?? 'unknown@arks.local',
    displayName: typeof decoded.name === 'string' ? decoded.name : null,
    photoUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
  });
}

function handleApiError(res: Response, error: unknown, fallbackMessage: string) {
  if (error instanceof PrivacyPolicyError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    const first = error.issues[0];
    res.status(400).json({ error: first ? `${first.path.join('.')}: ${first.message}` : 'Invalid input payload.' });
    return;
  }
  if (error instanceof multer.MulterError) {
    res.status(400).json({
      error: error.code === 'LIMIT_FILE_SIZE' ? 'File exceeds the 5 MB vault limit.' : error.message,
    });
    return;
  }
  console.error(fallbackMessage, error);
  const message = error instanceof Error ? error.message : fallbackMessage;
  res.status(500).json({ error: message || fallbackMessage });
}

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// =============================================================================
// Health Check (Unauthenticated liveness probe only; no DB call on startup)
// =============================================================================
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'arks' });
});

// =============================================================================
// Engine 1: Session & Owner Profile
// =============================================================================
app.get('/api/session', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user, profile } = await resolveUser(req);
    res.json({
      user: {
        id: user.id,
        email: user.email,
        displayName: profile?.displayName || user.displayName || user.email.split('@')[0],
        photoUrl: user.photoUrl,
      },
      profile,
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to load session.');
  }
});

const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
  timezone: z.string().trim().min(1).max(64),
  lifeStatement: z.string().trim().max(500).optional().nullable(),
  defaultAiContextOptIn: z.boolean().optional(),
  onboardingCompleted: z.boolean().optional(),
});

app.put('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = profileUpdateSchema.parse(req.body);
    assertNoDnaOrGenomicContent(parsed.lifeStatement ?? '');
    const updated = await updateUserProfile(user.id, parsed);
    res.json({ profile: updated });
  } catch (error) {
    handleApiError(res, error, 'Failed to update profile.');
  }
});

// =============================================================================
// Unified Overview Dashboard (Live Counts Across All 12 Submodules)
// =============================================================================
app.get('/api/overview', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user, profile } = await resolveUser(req);
    const countRows = async (table: any) => {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(table)
        .where(eq(table.userId, user.id));
      return row?.count ?? 0;
    };

    const [
      biometricCount,
      clinicalCount,
      medicationCount,
      longevityCount,
      memoryCount,
      conversationCount,
      reflectionCount,
      identityCount,
      chapterCount,
      assetCount,
      letterCount,
      stewardCount,
      attachmentCount,
      recentBiometrics,
      timeline,
      readiness,
      recentAudit,
      twinRows,
    ] = await Promise.all([
      countRows(biometricLogs),
      countRows(clinicalRecords),
      countRows(medications),
      countRows(longevityItems),
      countRows(memories),
      countRows(twinConversations),
      countRows(reflections),
      countRows(identityRecords),
      countRows(lifeChapters),
      countRows(estateAssets),
      countRows(legacyLetters),
      countRows(stewards),
      countRows(vaultAttachments),
      db
        .select()
        .from(biometricLogs)
        .where(eq(biometricLogs.userId, user.id))
        .orderBy(desc(biometricLogs.recordedDate))
        .limit(7),
      getUnifiedTimeline(user.id, 18),
      getReleaseReadiness(user.id),
      getAuditLogsForUser(user.id, undefined, 8),
      db.select().from(twinProfiles).where(eq(twinProfiles.userId, user.id)).limit(1),
    ]);

    const avg = (nums: Array<number | null | undefined>) => {
      const valid = nums.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
      if (!valid.length) return null;
      return Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(1));
    };

    const [memoriesOptedInRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(memories)
      .where(and(eq(memories.userId, user.id), eq(memories.allowAiContext, true)));

    res.json({
      profile,
      twinName: twinRows[0]?.twinName ?? 'My ARKS Twin',
      metrics: {
        avgSleep7d: avg(recentBiometrics.map((b) => b.sleepHours)),
        avgHrv7d: avg(recentBiometrics.map((b) => b.hrvMs)),
        avgRhr7d: avg(recentBiometrics.map((b) => b.restingHr)),
        avgEnergy7d: avg(recentBiometrics.map((b) => b.energyScore)),
        latestLogDate: recentBiometrics[0]?.recordedDate ?? null,
        memoriesTotal: memoryCount,
        memoriesAiEligible: memoriesOptedInRow?.count ?? 0,
        lettersTotal: letterCount,
        attachmentsTotal: attachmentCount,
        stewardsTotal: stewardCount,
      },
      submoduleCounts: {
        biometrics: biometricCount,
        clinical: clinicalCount,
        medications: medicationCount,
        longevity: longevityCount,
        persona: twinRows.length,
        memories: memoryCount,
        dialogue: conversationCount,
        reflections: reflectionCount,
        identity: identityCount + chapterCount,
        estate: assetCount,
        letters: letterCount + attachmentCount,
        stewards: stewardCount,
      },
      timeline,
      readiness,
      recentAudit,
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to load vault overview.');
  }
});

// =============================================================================
// Submodule 01: Biometric Log & Trends (Health Intelligence)
// =============================================================================
const biometricSchema = z.object({
  recordedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  sleepHours: z.number().min(0).max(24).optional().nullable(),
  restingHr: z.number().int().min(25).max(220).optional().nullable(),
  hrvMs: z.number().int().min(5).max(250).optional().nullable(),
  energyScore: z.number().int().min(1).max(10).optional().nullable(),
  systolicBp: z.number().int().min(60).max(260).optional().nullable(),
  diastolicBp: z.number().int().min(30).max(160).optional().nullable(),
  steps: z.number().int().min(0).max(150000).optional().nullable(),
  weightKg: z.number().min(20).max(400).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  allowAiContext: z.boolean().optional(),
});

app.get('/api/health/biometrics', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const rows = await db
      .select()
      .from(biometricLogs)
      .where(eq(biometricLogs.userId, user.id))
      .orderBy(desc(biometricLogs.recordedDate), desc(biometricLogs.id))
      .limit(180);

    res.json({
      entries: rows.map((r) => ({
        id: r.id,
        recordedDate: r.recordedDate,
        sleepHours: r.sleepHours,
        restingHr: r.restingHr,
        hrvMs: r.hrvMs,
        energyScore: r.energyScore,
        systolicBp: r.systolicBp,
        diastolicBp: r.diastolicBp,
        steps: r.steps,
        weightKg: r.weightKg,
        notes: decryptText(r.notesEncrypted),
        allowAiContext: r.allowAiContext,
        createdAt: r.createdAt,
      })),
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to fetch biometric logs.');
  }
});

app.post('/api/health/biometrics', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = biometricSchema.parse(req.body);
    assertNoDnaOrGenomicContent(parsed.notes ?? '');

    const [created] = await db
      .insert(biometricLogs)
      .values({
        userId: user.id,
        recordedDate: parsed.recordedDate,
        sleepHours: parsed.sleepHours ?? null,
        restingHr: parsed.restingHr ?? null,
        hrvMs: parsed.hrvMs ?? null,
        energyScore: parsed.energyScore ?? null,
        systolicBp: parsed.systolicBp ?? null,
        diastolicBp: parsed.diastolicBp ?? null,
        steps: parsed.steps ?? null,
        weightKg: parsed.weightKg ?? null,
        notesEncrypted: parsed.notes ? encryptText(parsed.notes) : null,
        allowAiContext: parsed.allowAiContext ?? true,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'timeline',
      action: 'biometric_logged',
      module: 'health',
      targetId: created.id,
      summary: `Logged biometric entry for ${created.recordedDate}.`,
    });

    res.status(201).json({
      entry: {
        ...created,
        notes: parsed.notes ?? '',
      },
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to save biometric log.');
  }
});

app.patch('/api/health/biometrics/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid biometric log ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const patchSchema = biometricSchema.partial();
    const parsed = patchSchema.parse(req.body);
    if (parsed.notes !== undefined) {
      assertNoDnaOrGenomicContent(parsed.notes ?? '');
    }

    const updateSet: Record<string, unknown> = {};
    if (parsed.recordedDate !== undefined) updateSet.recordedDate = parsed.recordedDate;
    if (parsed.sleepHours !== undefined) updateSet.sleepHours = parsed.sleepHours;
    if (parsed.restingHr !== undefined) updateSet.restingHr = parsed.restingHr;
    if (parsed.hrvMs !== undefined) updateSet.hrvMs = parsed.hrvMs;
    if (parsed.energyScore !== undefined) updateSet.energyScore = parsed.energyScore;
    if (parsed.systolicBp !== undefined) updateSet.systolicBp = parsed.systolicBp;
    if (parsed.diastolicBp !== undefined) updateSet.diastolicBp = parsed.diastolicBp;
    if (parsed.steps !== undefined) updateSet.steps = parsed.steps;
    if (parsed.weightKg !== undefined) updateSet.weightKg = parsed.weightKg;
    if (parsed.allowAiContext !== undefined) updateSet.allowAiContext = parsed.allowAiContext;
    if (parsed.notes !== undefined) updateSet.notesEncrypted = parsed.notes ? encryptText(parsed.notes) : null;

    const [updated] = await db
      .update(biometricLogs)
      .set(updateSet)
      .where(and(eq(biometricLogs.id, id), eq(biometricLogs.userId, user.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Biometric entry not found.' });
      return;
    }

    res.json({
      entry: {
        ...updated,
        notes: decryptText(updated.notesEncrypted),
      },
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to update biometric entry.');
  }
});

app.delete('/api/health/biometrics/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid biometric log ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(biometricLogs)
      .where(and(eq(biometricLogs.id, id), eq(biometricLogs.userId, user.id)))
      .returning({ id: biometricLogs.id, recordedDate: biometricLogs.recordedDate });

    if (!deleted) {
      res.status(404).json({ error: 'Biometric entry not found.' });
      return;
    }

    await logAuditEvent({
      userId: user.id,
      engine: 'audit',
      action: 'biometric_deleted',
      module: 'health',
      targetId: deleted.id,
      summary: `Deleted biometric entry for ${deleted.recordedDate}.`,
    });

    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete biometric entry.');
  }
});

app.get('/api/health/biometrics/export.csv', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const csv = await buildBiometricsCsv(user.id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="arks-biometrics.csv"');
    res.send(csv);
  } catch (error) {
    handleApiError(res, error, 'Failed to export CSV.');
  }
});

// =============================================================================
// Submodule 05: Twin Persona Profile (Personal AI & Twin)
// =============================================================================
const personaSchema = z.object({
  twinName: z.string().trim().min(1).max(80),
  toneStyle: z.string().trim().min(1).max(200),
  coreValues: z.string().trim().max(3000),
  worldview: z.string().trim().max(3000),
  decisionPrinciples: z.string().trim().max(3000),
  communicationNotes: z.string().trim().max(2000),
  boundaryRules: z.string().trim().max(2000),
  includeHealthContext: z.boolean(),
});

app.get('/api/twin/persona', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const [persona] = await db
      .select()
      .from(twinProfiles)
      .where(eq(twinProfiles.userId, user.id))
      .limit(1);
    res.json({ persona });
  } catch (error) {
    handleApiError(res, error, 'Failed to load Twin persona profile.');
  }
});

app.put('/api/twin/persona', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = personaSchema.parse(req.body);
    assertNoDnaOrGenomicContent(
      `${parsed.coreValues} ${parsed.worldview} ${parsed.decisionPrinciples} ${parsed.communicationNotes}`,
    );

    const [updated] = await db
      .insert(twinProfiles)
      .values({ userId: user.id, ...parsed })
      .onConflictDoUpdate({
        target: twinProfiles.userId,
        set: { ...parsed, updatedAt: new Date() },
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'memory_context',
      action: 'persona_updated',
      module: 'twin',
      targetId: updated.id,
      summary: `Updated Twin persona profile "${updated.twinName}".`,
    });

    res.json({ persona: updated });
  } catch (error) {
    handleApiError(res, error, 'Failed to save Twin persona profile.');
  }
});

// =============================================================================
// Submodule 06: Living Memory Graph (Personal AI & Twin)
// =============================================================================
const memorySchema = z.object({
  title: z.string().trim().min(1).max(160),
  category: z.enum(['lesson', 'anecdote', 'value', 'relationship', 'milestone', 'principle']),
  memoryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  content: z.string().trim().min(1).max(8000),
  peopleTags: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  topicTags: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  visibilityTier: z.enum(['private', 'ai_eligible', 'legacy_release']).default('ai_eligible'),
  allowAiContext: z.boolean().default(true),
});

app.get('/api/twin/memories', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const rows = await db
      .select()
      .from(memories)
      .where(eq(memories.userId, user.id))
      .orderBy(desc(memories.updatedAt));

    res.json({
      memories: rows.map((m) => ({
        id: m.id,
        title: m.title,
        category: m.category,
        memoryDate: m.memoryDate,
        content: decryptText(m.contentEncrypted),
        peopleTags: m.peopleTags ?? [],
        topicTags: m.topicTags ?? [],
        visibilityTier: m.visibilityTier,
        allowAiContext: m.allowAiContext,
        createdAt: m.createdAt,
        updatedAt: m.updatedAt,
      })),
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to fetch memories.');
  }
});

app.post('/api/twin/memories', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = memorySchema.parse(req.body);
    assertNoDnaOrGenomicContent(`${parsed.title} ${parsed.content}`);
    assertNoRawPasswordPattern(parsed.content, 'memory entry');

    const [created] = await db
      .insert(memories)
      .values({
        userId: user.id,
        title: parsed.title,
        category: parsed.category,
        memoryDate: parsed.memoryDate || null,
        contentEncrypted: encryptText(parsed.content),
        peopleTags: parsed.peopleTags,
        topicTags: parsed.topicTags,
        visibilityTier: parsed.visibilityTier,
        allowAiContext: parsed.allowAiContext,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'memory_context',
      action: 'memory_created',
      module: 'twin',
      targetId: created.id,
      summary: `Archived memory "${created.title}" (${created.allowAiContext ? 'AI-eligible' : 'private only'}).`,
    });

    res.status(201).json({
      memory: {
        ...created,
        content: parsed.content,
      },
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to save memory.');
  }
});

app.patch('/api/twin/memories/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid memory ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const parsed = memorySchema.partial().parse(req.body);
    if (parsed.title || parsed.content) {
      assertNoDnaOrGenomicContent(`${parsed.title ?? ''} ${parsed.content ?? ''}`);
      assertNoRawPasswordPattern(parsed.content ?? '', 'memory entry');
    }

    const updateSet: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.title !== undefined) updateSet.title = parsed.title;
    if (parsed.category !== undefined) updateSet.category = parsed.category;
    if (parsed.memoryDate !== undefined) updateSet.memoryDate = parsed.memoryDate || null;
    if (parsed.content !== undefined) updateSet.contentEncrypted = encryptText(parsed.content);
    if (parsed.peopleTags !== undefined) updateSet.peopleTags = parsed.peopleTags;
    if (parsed.topicTags !== undefined) updateSet.topicTags = parsed.topicTags;
    if (parsed.visibilityTier !== undefined) updateSet.visibilityTier = parsed.visibilityTier;
    if (parsed.allowAiContext !== undefined) updateSet.allowAiContext = parsed.allowAiContext;

    const [updated] = await db
      .update(memories)
      .set(updateSet)
      .where(and(eq(memories.id, id), eq(memories.userId, user.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }

    await logAuditEvent({
      userId: user.id,
      engine: 'consent_policy',
      action: 'memory_updated',
      module: 'twin',
      targetId: updated.id,
      summary: `Updated memory "${updated.title}" (AI context: ${updated.allowAiContext ? 'on' : 'off'}).`,
    });

    res.json({
      memory: {
        ...updated,
        content: decryptText(updated.contentEncrypted),
      },
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to update memory.');
  }
});

app.delete('/api/twin/memories/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid memory ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(memories)
      .where(and(eq(memories.id, id), eq(memories.userId, user.id)))
      .returning({ id: memories.id, title: memories.title });

    if (!deleted) {
      res.status(404).json({ error: 'Memory not found.' });
      return;
    }

    await logAuditEvent({
      userId: user.id,
      engine: 'memory_context',
      action: 'memory_deleted',
      module: 'twin',
      targetId: deleted.id,
      summary: `Deleted memory "${deleted.title}".`,
    });

    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete memory.');
  }
});

// =============================================================================
// Submodule 07: Twin Dialogue Studio (Live Streaming via Gemini Interactions API)
// =============================================================================
app.get('/api/twin/conversations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const rows = await db
      .select({
        id: twinConversations.id,
        title: twinConversations.title,
        createdAt: twinConversations.createdAt,
        updatedAt: twinConversations.updatedAt,
      })
      .from(twinConversations)
      .where(eq(twinConversations.userId, user.id))
      .orderBy(desc(twinConversations.updatedAt));
    res.json({ conversations: rows });
  } catch (error) {
    handleApiError(res, error, 'Failed to load conversations.');
  }
});

app.post('/api/twin/conversations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const schema = z.object({ title: z.string().trim().min(1).max(120).optional() });
    const parsed = schema.parse(req.body ?? {});

    const [created] = await db
      .insert(twinConversations)
      .values({
        userId: user.id,
        title: parsed.title || 'New Reflection Dialogue',
      })
      .returning({
        id: twinConversations.id,
        title: twinConversations.title,
        createdAt: twinConversations.createdAt,
        updatedAt: twinConversations.updatedAt,
      });

    res.status(201).json({ conversation: created });
  } catch (error) {
    handleApiError(res, error, 'Failed to create conversation.');
  }
});

app.delete('/api/twin/conversations/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(twinConversations)
      .where(and(eq(twinConversations.id, id), eq(twinConversations.userId, user.id)))
      .returning({ id: twinConversations.id });

    if (!deleted) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete conversation.');
  }
});

app.get('/api/twin/conversations/:id/messages', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [conv] = await db
      .select({ id: twinConversations.id })
      .from(twinConversations)
      .where(and(eq(twinConversations.id, id), eq(twinConversations.userId, user.id)))
      .limit(1);

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const messages = await db
      .select()
      .from(twinMessages)
      .where(and(eq(twinMessages.conversationId, id), eq(twinMessages.userId, user.id)))
      .orderBy(twinMessages.createdAt, twinMessages.id);

    res.json({ messages });
  } catch (error) {
    handleApiError(res, error, 'Failed to load messages.');
  }
});

app.post('/api/twin/conversations/:id/stream', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid conversation ID.' });
    return;
  }

  let sseStarted = false;
  const writeEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const { user } = await resolveUser(req);
    const { prompt } = z.object({ prompt: z.string().trim().min(1).max(4000) }).parse(req.body);
    assertNoDnaOrGenomicContent(prompt);

    const [conv] = await db
      .select()
      .from(twinConversations)
      .where(and(eq(twinConversations.id, id), eq(twinConversations.userId, user.id)))
      .limit(1);

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const priorRows = await db
      .select({ role: twinMessages.role, content: twinMessages.content })
      .from(twinMessages)
      .where(and(eq(twinMessages.conversationId, id), eq(twinMessages.userId, user.id)))
      .orderBy(twinMessages.createdAt, twinMessages.id);

    // Save the user message immediately
    await db.insert(twinMessages).values({
      userId: user.id,
      conversationId: id,
      role: 'user',
      content: prompt,
      citationsJson: [],
    });

    // Update default conversation title on first turn
    const nextTitle =
      conv.title === 'New Reflection Dialogue' && priorRows.length === 0
        ? prompt.slice(0, 64)
        : conv.title;

    // Assemble consented vault context before invoking server-side Gemini
    const context = await assembleTwinContext(user.id, prompt);

    await logAuditEvent({
      userId: user.id,
      engine: 'ai_orchestration',
      action: 'twin_context_read',
      module: 'twin',
      targetId: conv.id,
      summary: `Twin dialogue drew ${context.citations.length} consented source reference(s).`,
    });

    // Switch to SSE stream
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    sseStarted = true;

    writeEvent({ type: 'citations', citations: context.citations, title: nextTitle });

    const result = await streamTwinReply({
      prompt,
      context,
      previousInteractionId: conv.lastInteractionId,
      priorHistory: priorRows.map((r) => ({
        role: r.role === 'assistant' ? 'assistant' : 'user',
        content: r.content,
      })),
      onDelta: (delta) => {
        writeEvent({ type: 'delta', text: delta });
      },
    });

    const [savedAssistant] = await db
      .insert(twinMessages)
      .values({
        userId: user.id,
        conversationId: id,
        role: 'assistant',
        content: result.fullText || 'No response text was returned by the AI model.',
        citationsJson: result.citations,
      })
      .returning();

    await db
      .update(twinConversations)
      .set({
        title: nextTitle,
        lastInteractionId: result.interactionId ?? conv.lastInteractionId,
        updatedAt: new Date(),
      })
      .where(and(eq(twinConversations.id, id), eq(twinConversations.userId, user.id)));

    writeEvent({ type: 'done', message: savedAssistant });
    res.end();
  } catch (error) {
    console.error('Twin streaming dialogue error:', error);
    const message =
      error instanceof PrivacyPolicyError
        ? error.message
        : error instanceof z.ZodError
          ? error.issues[0]?.message || 'Invalid message.'
          : error instanceof Error
            ? error.message
            : 'Unable to complete Twin reply right now.';

    if (sseStarted) {
      writeEvent({ type: 'error', error: message });
      res.end();
    } else {
      handleApiError(res, error, message);
    }
  }
});

// =============================================================================
// Submodule 11: Legacy Letters & Encrypted Vault Attachments (Non-Genetic)
// =============================================================================
const letterSchema = z.object({
  title: z.string().trim().min(1).max(160),
  recipientName: z.string().trim().min(1).max(120),
  recipientEmail: z.string().trim().email().optional().nullable().or(z.literal('')),
  unlockRule: z.enum(['on_release', 'specific_date', 'immediate_steward']).default('on_release'),
  unlockDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  body: z.string().trim().min(1).max(20000),
  sealed: z.boolean().default(false),
});

app.get('/api/legacy/letters', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const rows = await db
      .select()
      .from(legacyLetters)
      .where(eq(legacyLetters.userId, user.id))
      .orderBy(desc(legacyLetters.updatedAt));

    res.json({
      letters: rows.map((l) => ({
        id: l.id,
        title: l.title,
        recipientName: l.recipientName,
        recipientEmail: l.recipientEmail,
        unlockRule: l.unlockRule,
        unlockDate: l.unlockDate,
        body: decryptText(l.bodyEncrypted),
        sealed: l.sealed,
        createdAt: l.createdAt,
        updatedAt: l.updatedAt,
      })),
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to fetch legacy letters.');
  }
});

app.post('/api/legacy/letters', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = letterSchema.parse(req.body);
    assertNoDnaOrGenomicContent(`${parsed.title} ${parsed.body}`);
    assertNoRawPasswordPattern(parsed.body, 'legacy letter');

    const [created] = await db
      .insert(legacyLetters)
      .values({
        userId: user.id,
        title: parsed.title,
        recipientName: parsed.recipientName,
        recipientEmail: parsed.recipientEmail || null,
        unlockRule: parsed.unlockRule,
        unlockDate: parsed.unlockDate || null,
        bodyEncrypted: encryptText(parsed.body),
        sealed: parsed.sealed,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'privacy_guard',
      action: parsed.sealed ? 'letter_sealed' : 'letter_drafted',
      module: 'legacy',
      targetId: created.id,
      summary: `${parsed.sealed ? 'Sealed' : 'Saved draft'} legacy letter "${created.title}" for ${created.recipientName}.`,
    });

    res.status(201).json({
      letter: {
        ...created,
        body: parsed.body,
      },
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to save legacy letter.');
  }
});

app.patch('/api/legacy/letters/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid letter ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const parsed = letterSchema.partial().parse(req.body);
    if (parsed.title || parsed.body) {
      assertNoDnaOrGenomicContent(`${parsed.title ?? ''} ${parsed.body ?? ''}`);
      assertNoRawPasswordPattern(parsed.body ?? '', 'legacy letter');
    }

    const updateSet: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.title !== undefined) updateSet.title = parsed.title;
    if (parsed.recipientName !== undefined) updateSet.recipientName = parsed.recipientName;
    if (parsed.recipientEmail !== undefined) updateSet.recipientEmail = parsed.recipientEmail || null;
    if (parsed.unlockRule !== undefined) updateSet.unlockRule = parsed.unlockRule;
    if (parsed.unlockDate !== undefined) updateSet.unlockDate = parsed.unlockDate || null;
    if (parsed.body !== undefined) updateSet.bodyEncrypted = encryptText(parsed.body);
    if (parsed.sealed !== undefined) updateSet.sealed = parsed.sealed;

    const [updated] = await db
      .update(legacyLetters)
      .set(updateSet)
      .where(and(eq(legacyLetters.id, id), eq(legacyLetters.userId, user.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Legacy letter not found.' });
      return;
    }

    await logAuditEvent({
      userId: user.id,
      engine: 'privacy_guard',
      action: 'letter_updated',
      module: 'legacy',
      targetId: updated.id,
      summary: `Updated legacy letter "${updated.title}" (${updated.sealed ? 'sealed' : 'draft'}).`,
    });

    res.json({
      letter: {
        ...updated,
        body: decryptText(updated.bodyEncrypted),
      },
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to update legacy letter.');
  }
});

app.delete('/api/legacy/letters/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid letter ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(legacyLetters)
      .where(and(eq(legacyLetters.id, id), eq(legacyLetters.userId, user.id)))
      .returning({ id: legacyLetters.id, title: legacyLetters.title });

    if (!deleted) {
      res.status(404).json({ error: 'Legacy letter not found.' });
      return;
    }

    await logAuditEvent({
      userId: user.id,
      engine: 'audit',
      action: 'letter_deleted',
      module: 'legacy',
      targetId: deleted.id,
      summary: `Deleted legacy letter "${deleted.title}".`,
    });

    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete legacy letter.');
  }
});

// Attachments (Engine 2: Vault Storage Engine)
app.get('/api/legacy/attachments', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const pillar = typeof req.query.pillar === 'string' ? req.query.pillar : undefined;
    const attachments = await listVaultAttachments(user.id, pillar);
    res.json({ attachments });
  } catch (error) {
    handleApiError(res, error, 'Failed to load attachments.');
  }
});

app.post(
  '/api/legacy/attachments',
  requireAuth,
  (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        handleApiError(res, err, 'File upload failed.');
        return;
      }
      next();
    });
  },
  async (req: AuthRequest, res: Response) => {
    try {
      const { user } = await resolveUser(req);
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select a file to upload.' });
        return;
      }

      const metaSchema = z.object({
        title: z.string().trim().min(1).max(160),
        pillar: z.enum(['health', 'twin', 'legacy']).default('legacy'),
        submodule: z.string().trim().min(1).max(60).default('legacy_letters'),
        visibilityTier: z.enum(['private', 'steward_viewable', 'legacy_release']).default('private'),
        notes: z.string().trim().max(1000).optional(),
      });
      const parsed = metaSchema.parse(req.body);

      const attachment = await storeVaultAttachment({
        userId: user.id,
        pillar: parsed.pillar,
        submodule: parsed.submodule,
        title: parsed.title,
        originalFilename: file.originalname,
        mimeType: file.mimetype || 'application/octet-stream',
        buffer: file.buffer,
        visibilityTier: parsed.visibilityTier,
        notes: parsed.notes,
      });

      res.status(201).json({ attachment });
    } catch (error) {
      handleApiError(res, error, 'Failed to upload encrypted attachment.');
    }
  },
);

app.get('/api/legacy/attachments/:id/download', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid attachment ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const binary = await getVaultAttachmentBinary(user.id, id);
    if (!binary) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }
    res.setHeader('Content-Type', binary.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${binary.filename.replace(/"/g, '')}"`);
    res.send(binary.buffer);
  } catch (error) {
    handleApiError(res, error, 'Failed to download attachment.');
  }
});

app.delete('/api/legacy/attachments/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid attachment ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const deleted = await deleteVaultAttachment(user.id, id);
    if (!deleted) {
      res.status(404).json({ error: 'Attachment not found.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete attachment.');
  }
});

// =============================================================================
// Submodule 12: Stewards & Release Rules (Identity & Digital Legacy)
// =============================================================================
app.get('/api/legacy/stewards', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const [stewardRows, grantRows, readiness] = await Promise.all([
      db.select().from(stewards).where(eq(stewards.userId, user.id)).orderBy(stewards.createdAt),
      db.select().from(stewardGrants).where(eq(stewardGrants.userId, user.id)),
      getReleaseReadiness(user.id),
    ]);

    const grantsBySteward = new Map<number, Record<string, boolean>>();
    for (const g of grantRows) {
      const map = grantsBySteward.get(g.stewardId) ?? {};
      map[g.scopeKey] = g.granted;
      grantsBySteward.set(g.stewardId, map);
    }

    res.json({
      scopes: STEWARD_SCOPE_CATALOG,
      stewards: stewardRows.map((s) => ({
        ...s,
        grants: grantsBySteward.get(s.id) ?? {},
      })),
      readiness,
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to load stewards and release policy.');
  }
});

const stewardSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  relationship: z.string().trim().min(1).max(80),
  email: z.string().trim().email(),
  role: z.enum(['executor', 'trusted_contact', 'viewer']).default('viewer'),
  notes: z.string().trim().max(500).optional().nullable(),
});

app.post('/api/legacy/stewards', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = stewardSchema.parse(req.body);
    assertNoRawPasswordPattern(parsed.notes ?? '', 'steward notes');

    const [created] = await db
      .insert(stewards)
      .values({
        userId: user.id,
        fullName: parsed.fullName,
        relationship: parsed.relationship,
        email: parsed.email,
        role: parsed.role,
        notes: parsed.notes || null,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'consent_policy',
      action: 'steward_added',
      module: 'legacy',
      targetId: created.id,
      summary: `Nominated steward "${created.fullName}" (${created.role.replace('_', ' ')}).`,
    });

    res.status(201).json({ steward: { ...created, grants: {} } });
  } catch (error) {
    handleApiError(res, error, 'Failed to add steward.');
  }
});

app.delete('/api/legacy/stewards/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid steward ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(stewards)
      .where(and(eq(stewards.id, id), eq(stewards.userId, user.id)))
      .returning({ id: stewards.id, fullName: stewards.fullName });

    if (!deleted) {
      res.status(404).json({ error: 'Steward not found.' });
      return;
    }

    await logAuditEvent({
      userId: user.id,
      engine: 'consent_policy',
      action: 'steward_removed',
      module: 'legacy',
      targetId: deleted.id,
      summary: `Removed steward "${deleted.fullName}" and revoked all access grants.`,
    });

    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to remove steward.');
  }
});

app.put('/api/legacy/stewards/:id/grants', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const stewardId = parseId(req.params.id);
    if (!stewardId) {
      res.status(400).json({ error: 'Invalid steward ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [steward] = await db
      .select({ id: stewards.id, fullName: stewards.fullName })
      .from(stewards)
      .where(and(eq(stewards.id, stewardId), eq(stewards.userId, user.id)))
      .limit(1);

    if (!steward) {
      res.status(404).json({ error: 'Steward not found.' });
      return;
    }

    const validScopeKeys = STEWARD_SCOPE_CATALOG.map((s) => s.key);
    const parsed = z
      .object({
        scopeKey: z.enum(validScopeKeys as [string, ...string[]]),
        granted: z.boolean(),
      })
      .parse(req.body);

    const [updated] = await db
      .insert(stewardGrants)
      .values({
        userId: user.id,
        stewardId,
        scopeKey: parsed.scopeKey,
        granted: parsed.granted,
      })
      .onConflictDoUpdate({
        target: [stewardGrants.stewardId, stewardGrants.scopeKey],
        set: { granted: parsed.granted, updatedAt: new Date() },
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'consent_policy',
      action: parsed.granted ? 'scope_granted' : 'scope_revoked',
      module: 'legacy',
      targetId: stewardId,
      summary: `${parsed.granted ? 'Granted' : 'Revoked'} "${parsed.scopeKey}" for ${steward.fullName}.`,
    });

    res.json({ grant: updated });
  } catch (error) {
    handleApiError(res, error, 'Failed to update access grant.');
  }
});

const policySchema = z.object({
  inactivityDays: z.number().int().min(14).max(365),
  gracePeriodDays: z.number().int().min(3).max(90),
  requireDualExecutor: z.boolean(),
  releaseInstructions: z.string().trim().max(3000),
});

app.put('/api/legacy/release-policy', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = policySchema.parse(req.body);
    assertNoRawPasswordPattern(parsed.releaseInstructions, 'release instructions');

    await db
      .insert(releasePolicies)
      .values({ userId: user.id, ...parsed })
      .onConflictDoUpdate({
        target: releasePolicies.userId,
        set: { ...parsed, updatedAt: new Date() },
      });

    await logAuditEvent({
      userId: user.id,
      engine: 'consent_policy',
      action: 'release_policy_updated',
      module: 'legacy',
      summary: `Updated inactivity check-in interval to ${parsed.inactivityDays} days.`,
    });

    const readiness = await getReleaseReadiness(user.id);
    res.json({ readiness });
  } catch (error) {
    handleApiError(res, error, 'Failed to update release policy.');
  }
});

app.post('/api/legacy/release-policy/check-in', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    await db
      .insert(releasePolicies)
      .values({ userId: user.id, lastCheckInAt: new Date() })
      .onConflictDoUpdate({
        target: releasePolicies.userId,
        set: { lastCheckInAt: new Date(), updatedAt: new Date() },
      });

    await logAuditEvent({
      userId: user.id,
      engine: 'consent_policy',
      action: 'owner_check_in',
      module: 'legacy',
      summary: 'Recorded verified owner activity check-in, resetting the release timer.',
    });

    const readiness = await getReleaseReadiness(user.id);
    res.json({ readiness });
  } catch (error) {
    handleApiError(res, error, 'Failed to record check-in.');
  }
});

// =============================================================================
// Submodule 02: Clinical Records Vault (Health Intelligence — Non-Genetic)
// =============================================================================
const biomarkerSchema = z.object({
  name: z.string().trim().min(1).max(80),
  value: z.string().trim().min(1).max(40),
  unit: z.string().trim().max(30).default(''),
  referenceRange: z.string().trim().max(60).optional(),
});

const clinicalSchema = z.object({
  recordDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  recordType: z.enum(['visit', 'lab_panel', 'diagnosis', 'imaging_summary']),
  providerName: z.string().trim().max(120).optional().nullable(),
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().max(4000).optional().nullable(),
  biomarkers: z.array(biomarkerSchema).max(40).default([]),
  allowAiContext: z.boolean().default(false),
});

app.get('/api/health/clinical', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const rows = await db
      .select()
      .from(clinicalRecords)
      .where(eq(clinicalRecords.userId, user.id))
      .orderBy(desc(clinicalRecords.recordDate), desc(clinicalRecords.id));

    res.json({
      records: rows.map((r) => ({
        id: r.id,
        recordDate: r.recordDate,
        recordType: r.recordType,
        providerName: r.providerName,
        title: r.title,
        summary: decryptText(r.summaryEncrypted),
        biomarkers: r.biomarkersJson ?? [],
        allowAiContext: r.allowAiContext,
        attachmentId: r.attachmentId,
        createdAt: r.createdAt,
      })),
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to load clinical records.');
  }
});

app.post('/api/health/clinical', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = clinicalSchema.parse(req.body);
    assertNoDnaOrGenomicContent(`${parsed.title} ${parsed.summary ?? ''} ${parsed.biomarkers.map((b) => b.name).join(' ')}`);

    const [created] = await db
      .insert(clinicalRecords)
      .values({
        userId: user.id,
        recordDate: parsed.recordDate,
        recordType: parsed.recordType,
        providerName: parsed.providerName || null,
        title: parsed.title,
        summaryEncrypted: parsed.summary ? encryptText(parsed.summary) : null,
        biomarkersJson: parsed.biomarkers,
        allowAiContext: parsed.allowAiContext,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'privacy_guard',
      action: 'clinical_record_added',
      module: 'health',
      targetId: created.id,
      summary: `Archived non-genetic clinical record "${created.title}".`,
    });

    res.status(201).json({
      record: {
        ...created,
        summary: parsed.summary ?? '',
        biomarkers: parsed.biomarkers,
      },
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to save clinical record.');
  }
});

app.patch('/api/health/clinical/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid record ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const parsed = z.object({ allowAiContext: z.boolean() }).parse(req.body);

    const [updated] = await db
      .update(clinicalRecords)
      .set({ allowAiContext: parsed.allowAiContext })
      .where(and(eq(clinicalRecords.id, id), eq(clinicalRecords.userId, user.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Clinical record not found.' });
      return;
    }
    res.json({ record: { ...updated, summary: decryptText(updated.summaryEncrypted), biomarkers: updated.biomarkersJson ?? [] } });
  } catch (error) {
    handleApiError(res, error, 'Failed to update clinical record.');
  }
});

app.delete('/api/health/clinical/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid record ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(clinicalRecords)
      .where(and(eq(clinicalRecords.id, id), eq(clinicalRecords.userId, user.id)))
      .returning({ id: clinicalRecords.id, title: clinicalRecords.title });

    if (!deleted) {
      res.status(404).json({ error: 'Clinical record not found.' });
      return;
    }
    await logAuditEvent({
      userId: user.id,
      engine: 'audit',
      action: 'clinical_record_deleted',
      module: 'health',
      targetId: deleted.id,
      summary: `Deleted clinical record "${deleted.title}".`,
    });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete clinical record.');
  }
});

// =============================================================================
// Submodule 03: Medications & Protocols (Health Intelligence)
// =============================================================================
const medicationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(['prescription', 'supplement', 'protocol']).default('supplement'),
  dosage: z.string().trim().min(1).max(80),
  schedule: z.enum(['morning', 'evening', 'twice_daily', 'weekly', 'as_needed']),
  active: z.boolean().default(true),
  notes: z.string().trim().max(500).optional().nullable(),
});

app.get('/api/health/medications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const [medRows, logRows] = await Promise.all([
      db.select().from(medications).where(eq(medications.userId, user.id)).orderBy(desc(medications.active), medications.name),
      db.select().from(medicationLogs).where(eq(medicationLogs.userId, user.id)).orderBy(desc(medicationLogs.takenDate)).limit(300),
    ]);

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 6);
    const cutoffStr = cutoff.toISOString().slice(0, 10);

    const takenByMed = new Map<number, string[]>();
    for (const lg of logRows) {
      if (lg.takenDate >= cutoffStr) {
        const list = takenByMed.get(lg.medicationId) ?? [];
        list.push(lg.takenDate);
        takenByMed.set(lg.medicationId, list);
      }
    }

    res.json({
      medications: medRows.map((m) => ({
        ...m,
        takenDates7d: takenByMed.get(m.id) ?? [],
      })),
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to load medications.');
  }
});

app.post('/api/health/medications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = medicationSchema.parse(req.body);
    assertNoDnaOrGenomicContent(`${parsed.name} ${parsed.notes ?? ''}`);

    const [created] = await db
      .insert(medications)
      .values({ userId: user.id, ...parsed, notes: parsed.notes || null })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'timeline',
      action: 'medication_added',
      module: 'health',
      targetId: created.id,
      summary: `Added protocol "${created.name}" (${created.dosage}).`,
    });

    res.status(201).json({ medication: { ...created, takenDates7d: [] } });
  } catch (error) {
    handleApiError(res, error, 'Failed to save medication.');
  }
});

app.post('/api/health/medications/:id/toggle-dose', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid medication ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const { date } = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(req.body);

    const [med] = await db
      .select({ id: medications.id })
      .from(medications)
      .where(and(eq(medications.id, id), eq(medications.userId, user.id)))
      .limit(1);
    if (!med) {
      res.status(404).json({ error: 'Medication not found.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(medicationLogs)
      .where(and(eq(medicationLogs.medicationId, id), eq(medicationLogs.takenDate, date)))
      .limit(1);

    if (existing) {
      await db.delete(medicationLogs).where(eq(medicationLogs.id, existing.id));
      res.json({ taken: false, date });
    } else {
      await db.insert(medicationLogs).values({ userId: user.id, medicationId: id, takenDate: date });
      res.json({ taken: true, date });
    }
  } catch (error) {
    handleApiError(res, error, 'Failed to update dose adherence.');
  }
});

app.patch('/api/health/medications/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid medication ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const parsed = z.object({ active: z.boolean() }).parse(req.body);
    const [updated] = await db
      .update(medications)
      .set({ active: parsed.active })
      .where(and(eq(medications.id, id), eq(medications.userId, user.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Medication not found.' });
      return;
    }
    res.json({ medication: updated });
  } catch (error) {
    handleApiError(res, error, 'Failed to update medication.');
  }
});

app.delete('/api/health/medications/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid medication ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(medications)
      .where(and(eq(medications.id, id), eq(medications.userId, user.id)))
      .returning({ id: medications.id });
    if (!deleted) {
      res.status(404).json({ error: 'Medication not found.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete medication.');
  }
});

// =============================================================================
// Submodule 04: Longevity & Prevention (Health Intelligence)
// =============================================================================
const longevitySchema = z.object({
  title: z.string().trim().min(1).max(160),
  category: z.enum(['screening', 'immunization', 'goal', 'habit']),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  status: z.enum(['scheduled', 'completed', 'deferred']).default('scheduled'),
  notes: z.string().trim().max(800).optional().nullable(),
});

app.get('/api/health/longevity', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const items = await db
      .select()
      .from(longevityItems)
      .where(eq(longevityItems.userId, user.id))
      .orderBy(longevityItems.status, longevityItems.dueDate, desc(longevityItems.id));
    res.json({ items });
  } catch (error) {
    handleApiError(res, error, 'Failed to load longevity plan.');
  }
});

app.post('/api/health/longevity', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = longevitySchema.parse(req.body);
    assertNoDnaOrGenomicContent(`${parsed.title} ${parsed.notes ?? ''}`);
    const [created] = await db
      .insert(longevityItems)
      .values({
        userId: user.id,
        title: parsed.title,
        category: parsed.category,
        dueDate: parsed.dueDate || null,
        status: parsed.status,
        notes: parsed.notes || null,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'timeline',
      action: 'longevity_item_added',
      module: 'health',
      targetId: created.id,
      summary: `Added preventive item "${created.title}".`,
    });
    res.status(201).json({ item: created });
  } catch (error) {
    handleApiError(res, error, 'Failed to save longevity item.');
  }
});

app.patch('/api/health/longevity/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid item ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const parsed = z.object({ status: z.enum(['scheduled', 'completed', 'deferred']) }).parse(req.body);
    const [updated] = await db
      .update(longevityItems)
      .set({ status: parsed.status })
      .where(and(eq(longevityItems.id, id), eq(longevityItems.userId, user.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }
    res.json({ item: updated });
  } catch (error) {
    handleApiError(res, error, 'Failed to update status.');
  }
});

app.delete('/api/health/longevity/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid item ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(longevityItems)
      .where(and(eq(longevityItems.id, id), eq(longevityItems.userId, user.id)))
      .returning({ id: longevityItems.id });
    if (!deleted) {
      res.status(404).json({ error: 'Item not found.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete item.');
  }
});

// =============================================================================
// Submodule 08: Reflection & Synthesis (Personal AI & Twin)
// =============================================================================
const reflectionSchema = z.object({
  reflectionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  prompt: z.string().trim().min(1).max(300),
  entry: z.string().trim().min(1).max(10000),
  allowAiContext: z.boolean().default(true),
});

app.get('/api/twin/reflections', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const rows = await db
      .select()
      .from(reflections)
      .where(eq(reflections.userId, user.id))
      .orderBy(desc(reflections.reflectionDate), desc(reflections.id));
    res.json({
      reflections: rows.map((r) => ({
        id: r.id,
        reflectionDate: r.reflectionDate,
        prompt: r.prompt,
        entry: decryptText(r.entryEncrypted),
        synthesisText: r.synthesisText,
        allowAiContext: r.allowAiContext,
        createdAt: r.createdAt,
      })),
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to load reflections.');
  }
});

app.post('/api/twin/reflections', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = reflectionSchema.parse(req.body);
    assertNoDnaOrGenomicContent(`${parsed.prompt} ${parsed.entry}`);
    assertNoRawPasswordPattern(parsed.entry, 'reflection journal');

    const [created] = await db
      .insert(reflections)
      .values({
        userId: user.id,
        reflectionDate: parsed.reflectionDate,
        prompt: parsed.prompt,
        entryEncrypted: encryptText(parsed.entry),
        allowAiContext: parsed.allowAiContext,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'memory_context',
      action: 'reflection_saved',
      module: 'twin',
      targetId: created.id,
      summary: `Saved reflection journal entry (${created.reflectionDate}).`,
    });

    res.status(201).json({
      reflection: { ...created, entry: parsed.entry },
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to save reflection.');
  }
});

app.post('/api/twin/reflections/:id/synthesize', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid reflection ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [row] = await db
      .select()
      .from(reflections)
      .where(and(eq(reflections.id, id), eq(reflections.userId, user.id)))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: 'Reflection not found.' });
      return;
    }

    const entryText = decryptText(row.entryEncrypted);
    const context = await assembleTwinContext(user.id, `${row.prompt} ${entryText}`);
    const synthesis = await synthesizeReflection({
      prompt: row.prompt,
      entryText,
      context,
    });

    const [updated] = await db
      .update(reflections)
      .set({ synthesisText: synthesis })
      .where(and(eq(reflections.id, id), eq(reflections.userId, user.id)))
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'ai_orchestration',
      action: 'reflection_synthesized',
      module: 'twin',
      targetId: id,
      summary: `Generated AI synthesis digest for reflection (${row.reflectionDate}).`,
    });

    res.json({ reflection: { ...updated, entry: entryText } });
  } catch (error) {
    handleApiError(res, error, 'Could not generate AI synthesis.');
  }
});

app.delete('/api/twin/reflections/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid reflection ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(reflections)
      .where(and(eq(reflections.id, id), eq(reflections.userId, user.id)))
      .returning({ id: reflections.id });
    if (!deleted) {
      res.status(404).json({ error: 'Reflection not found.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete reflection.');
  }
});

// =============================================================================
// Submodule 09: Verified Identity Profile & Life Chapters (Identity & Legacy)
// =============================================================================
const identityRecordSchema = z.object({
  recordType: z.enum(['biography', 'citizenship_meta', 'vital_record_meta', 'address_history']),
  label: z.string().trim().min(1).max(120),
  locationHint: z.string().trim().max(200).optional().nullable(),
  issuer: z.string().trim().max(120).optional().nullable(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  notes: z.string().trim().max(2000).optional().nullable(),
});

const lifeChapterSchema = z.object({
  title: z.string().trim().min(1).max(140),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal('')),
  location: z.string().trim().max(120).optional().nullable(),
  summary: z.string().trim().max(3000).optional().nullable(),
});

app.get('/api/legacy/identity', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const [recRows, chapRows] = await Promise.all([
      db.select().from(identityRecords).where(eq(identityRecords.userId, user.id)).orderBy(desc(identityRecords.id)),
      db.select().from(lifeChapters).where(eq(lifeChapters.userId, user.id)).orderBy(desc(lifeChapters.startDate)),
    ]);

    res.json({
      records: recRows.map((r) => ({ ...r, notes: decryptText(r.notesEncrypted) })),
      chapters: chapRows.map((c) => ({ ...c, summary: decryptText(c.summaryEncrypted) })),
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to load identity profile.');
  }
});

app.post('/api/legacy/identity/records', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = identityRecordSchema.parse(req.body);
    assertNoRawPasswordPattern(`${parsed.notes ?? ''} ${parsed.locationHint ?? ''}`, 'identity record');

    const [created] = await db
      .insert(identityRecords)
      .values({
        userId: user.id,
        recordType: parsed.recordType,
        label: parsed.label,
        locationHint: parsed.locationHint || null,
        issuer: parsed.issuer || null,
        expiryDate: parsed.expiryDate || null,
        notesEncrypted: parsed.notes ? encryptText(parsed.notes) : null,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'privacy_guard',
      action: 'identity_record_added',
      module: 'legacy',
      targetId: created.id,
      summary: `Saved identity metadata record "${created.label}".`,
    });

    res.status(201).json({ record: { ...created, notes: parsed.notes ?? '' } });
  } catch (error) {
    handleApiError(res, error, 'Failed to save identity record.');
  }
});

app.delete('/api/legacy/identity/records/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid record ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(identityRecords)
      .where(and(eq(identityRecords.id, id), eq(identityRecords.userId, user.id)))
      .returning({ id: identityRecords.id });
    if (!deleted) {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete identity record.');
  }
});

app.post('/api/legacy/identity/chapters', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = lifeChapterSchema.parse(req.body);
    assertNoDnaOrGenomicContent(`${parsed.title} ${parsed.summary ?? ''}`);

    const [created] = await db
      .insert(lifeChapters)
      .values({
        userId: user.id,
        title: parsed.title,
        startDate: parsed.startDate,
        endDate: parsed.endDate || null,
        location: parsed.location || null,
        summaryEncrypted: parsed.summary ? encryptText(parsed.summary) : null,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'timeline',
      action: 'life_chapter_added',
      module: 'legacy',
      targetId: created.id,
      summary: `Added life chapter "${created.title}".`,
    });

    res.status(201).json({ chapter: { ...created, summary: parsed.summary ?? '' } });
  } catch (error) {
    handleApiError(res, error, 'Failed to save life chapter.');
  }
});

app.delete('/api/legacy/identity/chapters/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid chapter ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(lifeChapters)
      .where(and(eq(lifeChapters.id, id), eq(lifeChapters.userId, user.id)))
      .returning({ id: lifeChapters.id });
    if (!deleted) {
      res.status(404).json({ error: 'Chapter not found.' });
      return;
    }
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete chapter.');
  }
});

// =============================================================================
// Submodule 10: Digital Estate Inventory (Identity & Digital Legacy)
// =============================================================================
const estateSchema = z.object({
  name: z.string().trim().min(1).max(140),
  category: z.enum(['domain', 'financial_account', 'cloud_storage', 'subscription', 'device', 'legal_doc']),
  provider: z.string().trim().max(120).optional().nullable(),
  accessLocationHint: z.string().trim().max(240).optional().nullable(),
  dispositionWish: z.enum(['transfer_to_steward', 'archive', 'close_account']).default('transfer_to_steward'),
  notes: z.string().trim().max(1500).optional().nullable(),
});

app.get('/api/legacy/estate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const rows = await db
      .select()
      .from(estateAssets)
      .where(eq(estateAssets.userId, user.id))
      .orderBy(estateAssets.category, estateAssets.name);

    res.json({
      assets: rows.map((a) => ({
        ...a,
        notes: decryptText(a.notesEncrypted),
      })),
    });
  } catch (error) {
    handleApiError(res, error, 'Failed to load digital estate inventory.');
  }
});

app.post('/api/legacy/estate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const parsed = estateSchema.parse(req.body);
    // Strict zero-password policy for Digital Estate Inventory
    assertNoRawPasswordPattern(`${parsed.accessLocationHint ?? ''} ${parsed.notes ?? ''}`, 'digital estate record');

    const [created] = await db
      .insert(estateAssets)
      .values({
        userId: user.id,
        name: parsed.name,
        category: parsed.category,
        provider: parsed.provider || null,
        accessLocationHint: parsed.accessLocationHint || null,
        dispositionWish: parsed.dispositionWish,
        notesEncrypted: parsed.notes ? encryptText(parsed.notes) : null,
      })
      .returning();

    await logAuditEvent({
      userId: user.id,
      engine: 'privacy_guard',
      action: 'estate_asset_added',
      module: 'legacy',
      targetId: created.id,
      summary: `Cataloged digital estate item "${created.name}" (no password stored).`,
    });

    res.status(201).json({ asset: { ...created, notes: parsed.notes ?? '' } });
  } catch (error) {
    handleApiError(res, error, 'Failed to save digital estate item.');
  }
});

app.delete('/api/legacy/estate/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid asset ID.' });
      return;
    }
    const { user } = await resolveUser(req);
    const [deleted] = await db
      .delete(estateAssets)
      .where(and(eq(estateAssets.id, id), eq(estateAssets.userId, user.id)))
      .returning({ id: estateAssets.id, name: estateAssets.name });
    if (!deleted) {
      res.status(404).json({ error: 'Estate item not found.' });
      return;
    }
    await logAuditEvent({
      userId: user.id,
      engine: 'audit',
      action: 'estate_asset_deleted',
      module: 'legacy',
      targetId: deleted.id,
      summary: `Removed digital estate item "${deleted.name}".`,
    });
    res.json({ deletedId: deleted.id });
  } catch (error) {
    handleApiError(res, error, 'Failed to delete estate item.');
  }
});

// =============================================================================
// Engine 8: Audit Log Viewer & Full Portable Vault Export
// =============================================================================
app.get('/api/vault/audit', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const moduleFilter = typeof req.query.module === 'string' ? req.query.module : undefined;
    const logs = await getAuditLogsForUser(user.id, moduleFilter, 120);
    res.json({ logs });
  } catch (error) {
    handleApiError(res, error, 'Failed to load vault activity log.');
  }
});

app.get('/api/vault/export', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { user } = await resolveUser(req);
    const archive = await buildVaultExportJson(user.id);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="arks-vault-export.json"');
    res.send(JSON.stringify(archive, null, 2));
  } catch (error) {
    handleApiError(res, error, 'Failed to export vault archive.');
  }
});

// =============================================================================
// Vite Dev Middleware & Production Static Fallback
// =============================================================================
async function startServer() {
  const port = Number(process.env['PORT']) || 3000;
  const isProd = process.env['NODE_ENV'] === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output missing.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`ARKS server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});

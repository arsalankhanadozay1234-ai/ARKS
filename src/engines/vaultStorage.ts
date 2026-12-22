import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { vaultAttachments } from '../db/schema.ts';
import { logAuditEvent } from './auditEngine.ts';
import {
  PrivacyPolicyError,
  assertNoDnaOrGenomicContent,
  decryptText,
  encryptText,
  sha256Hex,
} from './privacyGuard.ts';

// =============================================================================
// Engine 2: Vault Storage Engine
// - Durable encrypted storage in PostgreSQL (no local ephemeral path risk)
// - Strict MIME allowlist and 5 MB limit
// - Enforces non-genetic policy (zero DNA / genomic datasets)
// =============================================================================

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
]);

export async function listVaultAttachments(userId: number, pillar?: string) {
  try {
    const rows = await db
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
      .where(
        pillar && pillar !== 'all'
          ? and(eq(vaultAttachments.userId, userId), eq(vaultAttachments.pillar, pillar))
          : eq(vaultAttachments.userId, userId),
      )
      .orderBy(desc(vaultAttachments.createdAt));

    return rows.map((row) => ({
      id: row.id,
      pillar: row.pillar,
      submodule: row.submodule,
      title: row.title,
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      sha256Checksum: row.sha256Checksum,
      visibilityTier: row.visibilityTier,
      notes: decryptText(row.notesEncrypted),
      createdAt: row.createdAt,
    }));
  } catch (error) {
    console.error('Failed to list vault attachments:', error);
    throw new Error('Could not load vault attachments.', { cause: error });
  }
}

export async function storeVaultAttachment(params: {
  userId: number;
  pillar: 'health' | 'twin' | 'legacy';
  submodule: string;
  title: string;
  originalFilename: string;
  mimeType: string;
  buffer: Buffer;
  visibilityTier: 'private' | 'steward_viewable' | 'legacy_release';
  notes?: string;
}) {
  // Enforce hard non-genetic policy before touching storage
  assertNoDnaOrGenomicContent(`${params.title} ${params.notes ?? ''}`, params.originalFilename);

  if (params.buffer.length === 0) {
    throw new PrivacyPolicyError('Uploaded file is empty.');
  }
  if (params.buffer.length > MAX_ATTACHMENT_BYTES) {
    throw new PrivacyPolicyError('Attachment exceeds the 5 MB vault limit.');
  }

  // Block genomic headers even if disguised as .txt or .csv
  if (params.mimeType.startsWith('text/')) {
    const sample = params.buffer.subarray(0, 2048).toString('utf8');
    if (sample.includes('##fileformat=VCF') || sample.includes('# rsid\tchromosome\tposition') || sample.startsWith('>chr')) {
      throw new PrivacyPolicyError(
        'File contents appear to contain raw genetic sequencing data, which ARKS explicitly excludes.',
      );
    }
  }

  if (!ALLOWED_MIME_TYPES.has(params.mimeType)) {
    throw new PrivacyPolicyError(
      `Unsupported file format (${params.mimeType}). Allowed formats: PDF, PNG, JPEG, WEBP, TXT, CSV.`,
    );
  }

  const safeFilename = params.originalFilename.replace(/[/\\<>:"|?*]/g, '_').slice(0, 140);
  const checksum = sha256Hex(params.buffer);
  const encryptedPayload = encryptText(params.buffer.toString('base64'));

  try {
    const [inserted] = await db
      .insert(vaultAttachments)
      .values({
        userId: params.userId,
        pillar: params.pillar,
        submodule: params.submodule,
        title: params.title.trim(),
        originalFilename: safeFilename,
        mimeType: params.mimeType,
        sizeBytes: params.buffer.length,
        sha256Checksum: checksum,
        encryptedPayload,
        visibilityTier: params.visibilityTier,
        notesEncrypted: params.notes ? encryptText(params.notes.trim()) : null,
      })
      .returning({
        id: vaultAttachments.id,
        pillar: vaultAttachments.pillar,
        submodule: vaultAttachments.submodule,
        title: vaultAttachments.title,
        originalFilename: vaultAttachments.originalFilename,
        mimeType: vaultAttachments.mimeType,
        sizeBytes: vaultAttachments.sizeBytes,
        sha256Checksum: vaultAttachments.sha256Checksum,
        visibilityTier: vaultAttachments.visibilityTier,
        createdAt: vaultAttachments.createdAt,
      });

    await logAuditEvent({
      userId: params.userId,
      engine: 'vault_storage',
      action: 'attachment_uploaded',
      module: params.pillar,
      targetId: inserted.id,
      summary: `Uploaded encrypted non-genetic artifact "${inserted.title}" (${safeFilename}).`,
    });

    return {
      ...inserted,
      notes: params.notes?.trim() ?? '',
    };
  } catch (error) {
    console.error('Failed to persist vault attachment:', error);
    throw new Error('Could not store encrypted attachment.', { cause: error });
  }
}

export async function getVaultAttachmentBinary(userId: number, attachmentId: number) {
  try {
    const [row] = await db
      .select()
      .from(vaultAttachments)
      .where(and(eq(vaultAttachments.id, attachmentId), eq(vaultAttachments.userId, userId)))
      .limit(1);

    if (!row) return null;

    const base64 = decryptText(row.encryptedPayload);
    if (base64.startsWith('[Encrypted record unavailable')) {
      throw new Error('Attachment decryption failed with the active server key.');
    }
    const buffer = Buffer.from(base64, 'base64');

    await logAuditEvent({
      userId,
      engine: 'vault_storage',
      action: 'attachment_downloaded',
      module: row.pillar as 'health' | 'twin' | 'legacy',
      targetId: row.id,
      summary: `Downloaded vault artifact "${row.title}".`,
    });

    return {
      filename: row.originalFilename,
      mimeType: row.mimeType,
      buffer,
    };
  } catch (error) {
    console.error('Failed to retrieve attachment:', error);
    throw new Error('Could not download attachment.', { cause: error });
  }
}

export async function deleteVaultAttachment(userId: number, attachmentId: number) {
  try {
    const [deleted] = await db
      .delete(vaultAttachments)
      .where(and(eq(vaultAttachments.id, attachmentId), eq(vaultAttachments.userId, userId)))
      .returning({ id: vaultAttachments.id, title: vaultAttachments.title, pillar: vaultAttachments.pillar });

    if (!deleted) return null;

    await logAuditEvent({
      userId,
      engine: 'vault_storage',
      action: 'attachment_deleted',
      module: deleted.pillar as 'health' | 'twin' | 'legacy',
      targetId: deleted.id,
      summary: `Deleted vault artifact "${deleted.title}".`,
    });

    return deleted;
  } catch (error) {
    console.error('Failed to delete attachment:', error);
    throw new Error('Could not delete attachment.', { cause: error });
  }
}

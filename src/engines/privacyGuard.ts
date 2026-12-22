import crypto from 'node:crypto';

// =============================================================================
// Engine 3: Encryption & Privacy Guard Engine
// - Server-side AES-256-GCM envelope encryption for sensitive text & artifacts
// - Strict DNA / genomic exclusion validator enforced across APIs and uploads
// - Raw secret/credential detection for digital legacy notes
// =============================================================================

const EPHEMERAL_FALLBACK_SEED = crypto.randomBytes(32).toString('hex');
const KDF_SALT = 'arks-vault-aes256gcm-v1';

let cachedKey: Buffer | null = null;

function getEncryptionKey(): Buffer {
  if (cachedKey) return cachedKey;
  const rawSecret =
    process.env['VAULT_ENCRYPTION_KEY']?.trim() ||
    process.env['SQL_PASSWORD']?.trim() ||
    EPHEMERAL_FALLBACK_SEED;
  cachedKey = crypto.scryptSync(rawSecret, KDF_SALT, 32);
  return cachedKey;
}

export function encryptText(plaintext: string): string {
  if (!plaintext) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptText(envelope: string | null | undefined): string {
  if (!envelope) return '';
  if (!envelope.startsWith('v1:')) return envelope;
  const parts = envelope.split(':');
  if (parts.length !== 4) return '[Unable to decode encrypted record]';
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch (error) {
    console.error('Envelope decryption failed:', error);
    return '[Encrypted record unavailable with current server key]';
  }
}

export function sha256Hex(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

// Strict non-genetic policy: ARKS explicitly prohibits DNA and genomic storage.
const BLOCKED_GENOMIC_EXTENSIONS = [
  '.vcf',
  '.bcf',
  '.fastq',
  '.fq',
  '.fasta',
  '.fa',
  '.fna',
  '.bam',
  '.cram',
  '.sam',
  '.bed',
  '.gff',
  '.gff3',
  '.gtf',
  '.23andme',
  '.ancestry',
  '.ped',
  '.map',
  '.gvcf',
];

const BLOCKED_GENOMIC_PATTERNS = [
  /\b(raw\s*dna|whole\s*genome|genome\s*sequence|genomic\s*file|vcf\s*file|fastq|23andme\s*raw|ancestrydna\s*raw|dna\s*sequencing|exome\s*data|snp\s*raw|rs\d{5,})\b/i,
  /\b(store|upload|save)\s+(my\s+)?dna\b/i,
  /genome[_-]?raw|dna[_-]?raw|raw[_-]?genome/i,
];

export class PrivacyPolicyError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'PrivacyPolicyError';
    this.statusCode = statusCode;
  }
}

export function assertNoDnaOrGenomicContent(text: string, filename?: string): void {
  if (filename) {
    const lower = filename.toLowerCase();
    for (const ext of BLOCKED_GENOMIC_EXTENSIONS) {
      if (lower.endsWith(ext) || lower.endsWith(`${ext}.gz`)) {
        throw new PrivacyPolicyError(
          `ARKS does not store DNA or genomic files (${ext} blocked by policy).`,
        );
      }
    }
    if (BLOCKED_GENOMIC_PATTERNS.some((re) => re.test(lower))) {
      throw new PrivacyPolicyError(
        'ARKS does not store DNA or genomic sequencing datasets. Please upload non-genetic records only.',
      );
    }
  }

  if (text) {
    for (const re of BLOCKED_GENOMIC_PATTERNS) {
      if (re.test(text)) {
        throw new PrivacyPolicyError(
          'DNA and raw genomic sequencing data are excluded from ARKS by design.',
        );
      }
    }
  }
}

export function assertNoRawPasswordPattern(text: string, fieldName = 'notes'): void {
  if (!text) return;
  const suspicious = /\b(password|passcode|private\s*key|seed\s*phrase|recovery\s*phrase)\s*[:=]\s*\S+/i;
  if (suspicious.test(text)) {
    throw new PrivacyPolicyError(
      `Do not enter raw passwords, private keys, or seed phrases in ${fieldName}. Store only a location reference (for example, "1Password family vault").`,
    );
  }
}

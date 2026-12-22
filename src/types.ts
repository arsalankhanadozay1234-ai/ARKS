export type ViewId =
  | 'overview'
  | 'biometrics'
  | 'clinical'
  | 'medications'
  | 'longevity'
  | 'persona'
  | 'memories'
  | 'dialogue'
  | 'reflections'
  | 'identity'
  | 'estate'
  | 'legacy-vault'
  | 'stewards'
  | 'audit';

export interface SessionUser {
  id: number;
  email: string;
  displayName: string;
  photoUrl?: string | null;
}

export interface UserProfile {
  id: number;
  userId: number;
  displayName: string;
  timezone: string;
  lifeStatement?: string | null;
  defaultAiContextOptIn: boolean;
  onboardingCompleted: boolean;
}

export interface BiometricEntry {
  id: number;
  recordedDate: string;
  sleepHours: number | null;
  restingHr: number | null;
  hrvMs: number | null;
  energyScore: number | null;
  systolicBp: number | null;
  diastolicBp: number | null;
  steps: number | null;
  weightKg: number | null;
  notes: string;
  allowAiContext: boolean;
  createdAt: string;
}

export interface BiomarkerEntry {
  name: string;
  value: string;
  unit: string;
  referenceRange?: string;
}

export interface ClinicalRecord {
  id: number;
  recordDate: string;
  recordType: 'visit' | 'lab_panel' | 'diagnosis' | 'imaging_summary';
  providerName: string | null;
  title: string;
  summary: string;
  biomarkers: BiomarkerEntry[];
  allowAiContext: boolean;
  attachmentId: number | null;
  createdAt: string;
}

export interface MedicationItem {
  id: number;
  name: string;
  kind: 'prescription' | 'supplement' | 'protocol';
  dosage: string;
  schedule: 'morning' | 'evening' | 'twice_daily' | 'weekly' | 'as_needed';
  active: boolean;
  notes: string | null;
  takenDates7d: string[];
  createdAt: string;
}

export interface LongevityItem {
  id: number;
  title: string;
  category: 'screening' | 'immunization' | 'goal' | 'habit';
  dueDate: string | null;
  status: 'scheduled' | 'completed' | 'deferred';
  notes: string | null;
  createdAt: string;
}

export interface TwinPersona {
  id?: number;
  twinName: string;
  toneStyle: string;
  coreValues: string;
  worldview: string;
  decisionPrinciples: string;
  communicationNotes: string;
  boundaryRules: string;
  includeHealthContext: boolean;
  updatedAt?: string;
}

export interface MemoryItem {
  id: number;
  title: string;
  category: 'lesson' | 'anecdote' | 'value' | 'relationship' | 'milestone' | 'principle';
  memoryDate: string | null;
  content: string;
  peopleTags: string[];
  topicTags: string[];
  visibilityTier: 'private' | 'ai_eligible' | 'legacy_release';
  allowAiContext: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CitationItem {
  sourceType: 'memory' | 'biometric' | 'persona';
  sourceId: string;
  label: string;
  excerpt: string;
}

export interface TwinConversation {
  id: number;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface TwinMessage {
  id: number;
  conversationId: number;
  role: 'user' | 'assistant';
  content: string;
  citationsJson: CitationItem[];
  createdAt: string;
}

export interface ReflectionItem {
  id: number;
  reflectionDate: string;
  prompt: string;
  entry: string;
  synthesisText: string | null;
  allowAiContext: boolean;
  createdAt: string;
}

export interface IdentityRecord {
  id: number;
  recordType: 'biography' | 'citizenship_meta' | 'vital_record_meta' | 'address_history';
  label: string;
  locationHint: string | null;
  issuer: string | null;
  expiryDate: string | null;
  notes: string;
  createdAt: string;
}

export interface LifeChapter {
  id: number;
  title: string;
  startDate: string;
  endDate: string | null;
  location: string | null;
  summary: string;
  createdAt: string;
}

export interface EstateAsset {
  id: number;
  name: string;
  category: 'domain' | 'financial_account' | 'cloud_storage' | 'subscription' | 'device' | 'legal_doc';
  provider: string | null;
  accessLocationHint: string | null;
  dispositionWish: 'transfer_to_steward' | 'archive' | 'close_account';
  notes: string;
  createdAt: string;
}

export interface LegacyLetter {
  id: number;
  title: string;
  recipientName: string;
  recipientEmail: string | null;
  unlockRule: 'on_release' | 'specific_date' | 'immediate_steward';
  unlockDate: string | null;
  body: string;
  sealed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VaultAttachment {
  id: number;
  pillar: 'health' | 'twin' | 'legacy';
  submodule: string;
  title: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
  visibilityTier: 'private' | 'steward_viewable' | 'legacy_release';
  notes: string;
  createdAt: string;
}

export interface StewardScope {
  key: string;
  label: string;
  pillar: string;
}

export interface StewardRecord {
  id: number;
  fullName: string;
  relationship: string;
  email: string;
  role: 'executor' | 'trusted_contact' | 'viewer';
  notes: string | null;
  grants: Record<string, boolean>;
  createdAt: string;
}

export interface ReleaseReadiness {
  policy: {
    id: number;
    inactivityDays: number;
    gracePeriodDays: number;
    lastCheckInAt: string;
    requireDualExecutor: boolean;
    releaseInstructions: string;
  } | null;
  daysRemaining: number;
  nextCheckInDue: string;
  stewardCount: number;
  activeExecutors: number;
  grantedScopesCount: number;
  checks: Array<{ id: string; label: string; passed: boolean }>;
}

export interface AuditLogRow {
  id: number;
  engine: string;
  action: string;
  module: string;
  targetId: string | null;
  summary: string;
  createdAt: string;
}

export interface OverviewPayload {
  profile: UserProfile | null;
  twinName: string;
  metrics: {
    avgSleep7d: number | null;
    avgHrv7d: number | null;
    avgRhr7d: number | null;
    avgEnergy7d: number | null;
    latestLogDate: string | null;
    memoriesTotal: number;
    memoriesAiEligible: number;
    lettersTotal: number;
    attachmentsTotal: number;
    stewardsTotal: number;
  };
  submoduleCounts: Record<string, number>;
  timeline: Array<{
    id: string;
    pillar: 'health' | 'twin' | 'legacy';
    kind: string;
    date: string;
    title: string;
    excerpt: string;
    targetView: string;
  }>;
  readiness: ReleaseReadiness;
  recentAudit: AuditLogRow[];
}

import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// =============================================================================
// Core Identity, Privacy, Vault Attachments & Append-Only Audit
// =============================================================================

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  displayName: text('display_name').notNull(),
  timezone: text('timezone').default('UTC').notNull(),
  lifeStatement: text('life_statement'),
  defaultAiContextOptIn: boolean('default_ai_context_opt_in').default(false).notNull(),
  onboardingCompleted: boolean('onboarding_completed').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    engine: text('engine').notNull(), // identity_auth | vault_storage | privacy_guard | memory_context | ai_orchestration | timeline | consent_policy | audit
    action: text('action').notNull(),
    module: text('module').notNull(), // overview | health | twin | legacy | vault
    targetId: text('target_id'),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_user_created_idx').on(table.userId, table.createdAt)],
);

// Non-genetic encrypted attachments stored durably in PostgreSQL
export const vaultAttachments = pgTable(
  'vault_attachments',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    pillar: text('pillar').notNull(), // health | twin | legacy
    submodule: text('submodule').notNull(), // e.g., legacy_letters | clinical_records
    title: text('title').notNull(),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256Checksum: text('sha256_checksum').notNull(),
    encryptedPayload: text('encrypted_payload').notNull(), // AES-256-GCM envelope of base64 content
    visibilityTier: text('visibility_tier').default('private').notNull(), // private | steward_viewable | legacy_release
    notesEncrypted: text('notes_encrypted'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('vault_attachments_user_pillar_idx').on(table.userId, table.pillar)],
);

// =============================================================================
// Pillar 1: Health Intelligence (Strictly Non-Genetic / Zero DNA Storage)
// =============================================================================

export const biometricLogs = pgTable(
  'biometric_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    recordedDate: text('recorded_date').notNull(), // YYYY-MM-DD
    sleepHours: real('sleep_hours'),
    restingHr: integer('resting_hr'), // bpm
    hrvMs: integer('hrv_ms'), // ms
    energyScore: integer('energy_score'), // 1-10
    systolicBp: integer('systolic_bp'),
    diastolicBp: integer('diastolic_bp'),
    steps: integer('steps'),
    weightKg: real('weight_kg'),
    notesEncrypted: text('notes_encrypted'),
    allowAiContext: boolean('allow_ai_context').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('biometric_logs_user_date_idx').on(table.userId, table.recordedDate)],
);

export const clinicalRecords = pgTable(
  'clinical_records',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    recordDate: text('record_date').notNull(),
    recordType: text('record_type').notNull(), // visit | lab_panel | diagnosis | imaging_summary
    providerName: text('provider_name'),
    title: text('title').notNull(),
    summaryEncrypted: text('summary_encrypted'),
    biomarkersJson: jsonb('biomarkers_json').$type<Array<{ name: string; value: string; unit: string; referenceRange?: string }>>(),
    allowAiContext: boolean('allow_ai_context').default(false).notNull(),
    attachmentId: integer('attachment_id').references(() => vaultAttachments.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('clinical_records_user_date_idx').on(table.userId, table.recordDate)],
);

export const medications = pgTable('medications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  kind: text('kind').default('supplement').notNull(), // prescription | supplement | protocol
  dosage: text('dosage').notNull(),
  schedule: text('schedule').notNull(), // morning | evening | twice_daily | weekly | as_needed
  active: boolean('active').default(true).notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const medicationLogs = pgTable(
  'medication_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    medicationId: integer('medication_id')
      .references(() => medications.id, { onDelete: 'cascade' })
      .notNull(),
    takenDate: text('taken_date').notNull(), // YYYY-MM-DD
    takenAt: timestamp('taken_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('med_logs_unique_day_idx').on(table.medicationId, table.takenDate)],
);

export const longevityItems = pgTable('longevity_items', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  category: text('category').notNull(), // screening | immunization | goal | habit
  dueDate: text('due_date'),
  status: text('status').default('scheduled').notNull(), // scheduled | completed | deferred
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// =============================================================================
// Pillar 2: Personal AI & Twin
// =============================================================================

export const twinProfiles = pgTable('twin_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  twinName: text('twin_name').default('My ARKS Twin').notNull(),
  toneStyle: text('tone_style').default('thoughtful, calm, direct, warm').notNull(),
  coreValues: text('core_values').default('').notNull(),
  worldview: text('worldview').default('').notNull(),
  decisionPrinciples: text('decision_principles').default('').notNull(),
  communicationNotes: text('communication_notes').default('').notNull(),
  boundaryRules: text('boundary_rules')
    .default('Never invent facts absent from my archive. Never give medical diagnoses. Cite memories clearly when referenced.')
    .notNull(),
  includeHealthContext: boolean('include_health_context').default(true).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const memories = pgTable(
  'memories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').default('lesson').notNull(), // lesson | anecdote | value | relationship | milestone | principle
    memoryDate: text('memory_date'), // YYYY-MM-DD optional
    contentEncrypted: text('content_encrypted').notNull(),
    peopleTags: jsonb('people_tags').$type<string[]>().default([]).notNull(),
    topicTags: jsonb('topic_tags').$type<string[]>().default([]).notNull(),
    visibilityTier: text('visibility_tier').default('ai_eligible').notNull(), // private | ai_eligible | legacy_release
    allowAiContext: boolean('allow_ai_context').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('memories_user_category_idx').on(table.userId, table.category)],
);

export const twinConversations = pgTable(
  'twin_conversations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    lastInteractionId: text('last_interaction_id'), // Verified server-side for multi-turn chaining
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('twin_conv_user_updated_idx').on(table.userId, table.updatedAt)],
);

export interface CitationItem {
  sourceType: 'memory' | 'biometric' | 'persona';
  sourceId: string;
  label: string;
  excerpt: string;
}

export const twinMessages = pgTable(
  'twin_messages',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    conversationId: integer('conversation_id')
      .references(() => twinConversations.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(), // user | assistant
    content: text('content').notNull(),
    citationsJson: jsonb('citations_json').$type<CitationItem[]>().default([]).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('twin_messages_conv_idx').on(table.conversationId, table.createdAt)],
);

export const reflections = pgTable(
  'reflections',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    reflectionDate: text('reflection_date').notNull(),
    prompt: text('prompt').notNull(),
    entryEncrypted: text('entry_encrypted').notNull(),
    synthesisText: text('synthesis_text'),
    allowAiContext: boolean('allow_ai_context').default(true).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reflections_user_date_idx').on(table.userId, table.reflectionDate)],
);

// =============================================================================
// Pillar 3: Identity & Digital Legacy
// =============================================================================

export const identityRecords = pgTable('identity_records', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  recordType: text('record_type').notNull(), // biography | citizenship_meta | vital_record_meta | address_history
  label: text('label').notNull(),
  locationHint: text('location_hint'),
  issuer: text('issuer'),
  expiryDate: text('expiry_date'),
  notesEncrypted: text('notes_encrypted'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const lifeChapters = pgTable('life_chapters', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  location: text('location'),
  summaryEncrypted: text('summary_encrypted'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const estateAssets = pgTable('estate_assets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(), // domain | financial_account | cloud_storage | subscription | device | legal_doc
  provider: text('provider'),
  accessLocationHint: text('access_location_hint'), // Never stores passwords — only location/manager reference
  dispositionWish: text('disposition_wish').default('transfer_to_steward').notNull(), // transfer_to_steward | archive | close_account
  notesEncrypted: text('notes_encrypted'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const legacyLetters = pgTable(
  'legacy_letters',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    recipientName: text('recipient_name').notNull(),
    recipientEmail: text('recipient_email'),
    unlockRule: text('unlock_rule').default('on_release').notNull(), // on_release | specific_date | immediate_steward
    unlockDate: text('unlock_date'),
    bodyEncrypted: text('body_encrypted').notNull(),
    sealed: boolean('sealed').default(false).notNull(),
    attachmentId: integer('attachment_id').references(() => vaultAttachments.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('legacy_letters_user_idx').on(table.userId, table.createdAt)],
);

export const stewards = pgTable('stewards', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  fullName: text('full_name').notNull(),
  relationship: text('relationship').notNull(),
  email: text('email').notNull(),
  role: text('role').default('viewer').notNull(), // executor | trusted_contact | viewer
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const stewardGrants = pgTable(
  'steward_grants',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    stewardId: integer('steward_id')
      .references(() => stewards.id, { onDelete: 'cascade' })
      .notNull(),
    scopeKey: text('scope_key').notNull(), // health_biometrics | health_records | twin_memories | legacy_letters | estate_inventory | vault_attachments
    granted: boolean('granted').default(false).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('steward_grant_unique_idx').on(table.stewardId, table.scopeKey)],
);

export const releasePolicies = pgTable('release_policies', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  inactivityDays: integer('inactivity_days').default(90).notNull(),
  gracePeriodDays: integer('grace_period_days').default(14).notNull(),
  lastCheckInAt: timestamp('last_check_in_at').defaultNow().notNull(),
  requireDualExecutor: boolean('require_dual_executor').default(false).notNull(),
  releaseInstructions: text('release_instructions').default('').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, { fields: [users.id], references: [userProfiles.userId] }),
  twinProfile: one(twinProfiles, { fields: [users.id], references: [twinProfiles.userId] }),
  releasePolicy: one(releasePolicies, { fields: [users.id], references: [releasePolicies.userId] }),
  biometricLogs: many(biometricLogs),
  memories: many(memories),
  legacyLetters: many(legacyLetters),
  stewards: many(stewards),
  auditLogs: many(auditLogs),
  vaultAttachments: many(vaultAttachments),
}));

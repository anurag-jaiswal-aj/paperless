import { ensureCollectionIndex } from '../src/migrations/indexMigrationHelper.js';

const BASELINE_INDEXES = [
  // users
  { collectionName: 'users', keys: { email: 1 }, options: { name: 'idx_users_email_unique', unique: true } },
  {
    collectionName: 'users',
    keys: { resetPasswordToken: 1, resetPasswordExpire: 1 },
    options: { name: 'idx_users_reset_token_sparse', sparse: true },
  },
  // forms
  {
    collectionName: 'forms',
    keys: { ownerId: 1, createdAt: -1, _id: -1 },
    options: { name: 'idx_forms_owner_created' },
  },
  {
    collectionName: 'forms',
    keys: { status: 1, 'deletionProgress.leaseExpiresAt': 1 },
    options: { name: 'idx_forms_deletion_lease' },
  },
  {
    collectionName: 'forms',
    keys: { status: 1, activeSubmissions: 1 },
    options: { name: 'idx_forms_status_active_submissions' },
  },
  // questions
  {
    collectionName: 'questions',
    keys: { formId: 1, order: 1 },
    options: { name: 'idx_questions_form_order' },
  },
  // responses
  {
    collectionName: 'responses',
    keys: { formId: 1, idempotencyKey: 1 },
    options: {
      name: 'idx_responses_form_idempotency_unique',
      unique: true,
      partialFilterExpression: { idempotencyKey: { $type: 'string' } },
    },
  },
  {
    collectionName: 'responses',
    keys: { formId: 1, createdAt: -1, _id: -1 },
    options: { name: 'idx_responses_form_created' },
  },
  {
    collectionName: 'responses',
    keys: { formId: 1, 'answers.value.key': 1 },
    options: { name: 'idx_responses_form_answer_key' },
  },
  // storage_operations (StorageJournal)
  {
    collectionName: 'storage_operations',
    keys: { operationId: 1 },
    options: { name: 'idx_storage_journal_operation_id_unique', unique: true },
  },
  {
    collectionName: 'storage_operations',
    keys: { vacuumAt: 1 },
    options: { name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 },
  },
  // submissionreservations
  {
    collectionName: 'submissionreservations',
    keys: { leaseId: 1 },
    options: { name: 'idx_submission_res_lease_id_unique', unique: true },
  },
  {
    collectionName: 'submissionreservations',
    keys: { vacuumAt: 1 },
    options: { name: 'idx_submission_res_ttl_vacuum', expireAfterSeconds: 0 },
  },
  {
    collectionName: 'submissionreservations',
    keys: { formId: 1, status: 1, expiresAt: 1 },
    options: { name: 'idx_submission_res_form_status_expires' },
  },
  // deletioncleanupjobs
  {
    collectionName: 'deletioncleanupjobs',
    keys: { formId: 1 },
    options: { name: 'idx_deletion_cleanup_form_id_unique', unique: true },
  },
  {
    collectionName: 'deletioncleanupjobs',
    keys: { vacuumAt: 1 },
    options: { name: 'idx_deletion_cleanup_ttl_vacuum', expireAfterSeconds: 0 },
  },
  {
    collectionName: 'deletioncleanupjobs',
    keys: { status: 1, nextSweepAt: 1, leaseExpiresAt: 1 },
    options: { name: 'idx_deletion_cleanup_sweep' },
  },
  // loginaccounts & loginpairs
  {
    collectionName: 'loginaccounts',
    keys: { key: 1 },
    options: { name: 'idx_login_accounts_key_unique', unique: true },
  },
  {
    collectionName: 'loginaccounts',
    keys: { expiresAt: 1 },
    options: { name: 'idx_login_accounts_ttl_expires', expireAfterSeconds: 0 },
  },
  {
    collectionName: 'loginpairs',
    keys: { key: 1 },
    options: { name: 'idx_login_pairs_key_unique', unique: true },
  },
  {
    collectionName: 'loginpairs',
    keys: { expiresAt: 1 },
    options: { name: 'idx_login_pairs_ttl_expires', expireAfterSeconds: 0 },
  },
  // backup_leases & app_instance_leases
  {
    collectionName: 'backup_leases',
    keys: { expiresAt: 1 },
    options: { name: 'idx_backup_leases_expires' },
  },
  {
    collectionName: 'backup_leases',
    keys: { hardDeadline: 1 },
    options: { name: 'idx_backup_leases_hard_deadline' },
  },
  {
    collectionName: 'app_instance_leases',
    keys: { expiresAt: 1 },
    options: { name: 'idx_app_instance_leases_expires' },
  },
  {
    collectionName: 'app_instance_lease_slots',
    keys: { instanceId: 1, status: 1, expiresAt: 1 },
    options: { name: 'idx_app_instance_lease_slots_lookup' },
  },
];

export default {
  id: '000001_baseline_indexes',
  version: 1,
  name: 'Create baseline correctness and performance indexes',
  requiresTransaction: false,
  async up({ db }) {
    for (const spec of BASELINE_INDEXES) {
      await ensureCollectionIndex({ db, ...spec });
    }
  },
};

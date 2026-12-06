import mongoose from 'mongoose';

const schemaMigrationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, trim: true },
    version: { type: Number, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    checksum: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ['running', 'applied', 'failed']
    },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
    executionDurationMs: { type: Number, default: null },
    ownerId: { type: String, required: true },
    error: { type: String, default: null },
    phase: {
      type: String,
      enum: ['baseline', 'expand', 'transition', 'contract'],
      default: 'baseline'
    },
    backwardCompatible: { type: Boolean, default: false }
  },
  {
    collection: 'schema_migrations',
    versionKey: false
  }
);

export const SchemaMigration =
  mongoose.models.SchemaMigration || mongoose.model('SchemaMigration', schemaMigrationSchema);

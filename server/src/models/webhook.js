import mongoose from 'mongoose';

export const WEBHOOK_EVENTS = ['response.submitted'];

const webhookSchema = new mongoose.Schema({
  formId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Form',
    required: true,
    index: true
  },
  ownerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  workspaceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Workspace',
    default: null
  },
  url: {
    type: String,
    required: true,
    trim: true,
    maxlength: [2048, 'Webhook URL cannot exceed 2048 characters']
  },
  enabled: {
    type: Boolean,
    default: true
  },
  events: {
    type: [String],
    enum: WEBHOOK_EVENTS,
    default: ['response.submitted']
  },
  secretEncrypted: {
    type: String,
    required: true,
    select: false
  },
  secretPrefix: {
    type: String,
    default: ''
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
});

webhookSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

webhookSchema.index({ formId: 1, enabled: 1 });
webhookSchema.index({ workspaceId: 1, formId: 1 });

export default mongoose.model('Webhook', webhookSchema);

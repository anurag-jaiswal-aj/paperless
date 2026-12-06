import mongoose from 'mongoose';

export const DELIVERY_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  DELIVERED: 'delivered',
  RETRYING: 'retrying',
  FAILED: 'failed',
  CANCELLED: 'cancelled'
};

const webhookDeliverySchema = new mongoose.Schema({
  webhookId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Webhook',
    required: true,
    index: true
  },
  formId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Form',
    required: true
  },
  responseId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Response',
    default: null
  },
  eventId: {
    type: String,
    required: true
  },
  eventType: {
    type: String,
    required: true,
    enum: ['response.submitted']
  },
  payload: {
    type: String,
    required: true
  },
  status: {
    type: String,
    enum: Object.values(DELIVERY_STATUS),
    default: DELIVERY_STATUS.PENDING,
    index: true
  },
  attemptCount: {
    type: Number,
    default: 0,
    min: 0
  },
  maxAttempts: {
    type: Number,
    default: 5,
    min: 1
  },
  nextAttemptAt: {
    type: Date,
    default: Date.now,
    index: true
  },
  lastAttemptAt: {
    type: Date,
    default: null
  },
  lastHttpStatus: {
    type: Number,
    default: null
  },
  failureReason: {
    type: String,
    default: '',
    maxlength: 500
  },
  leaseOwner: {
    type: String,
    default: null
  },
  leaseExpiresAt: {
    type: Date,
    default: null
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

webhookDeliverySchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

webhookDeliverySchema.index({ status: 1, nextAttemptAt: 1 });
webhookDeliverySchema.index(
  { webhookId: 1, responseId: 1, eventType: 1 },
  {
    unique: true,
    partialFilterExpression: { responseId: { $type: 'objectId' } }
  }
);

export default mongoose.model('WebhookDelivery', webhookDeliverySchema);

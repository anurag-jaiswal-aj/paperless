import mongoose from 'mongoose';

export const INVITATION_ROLES = ['admin', 'editor', 'viewer'];
export const INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'expired'];

const workspaceInvitationSchema = new mongoose.Schema({
  workspaceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Workspace',
    required: true,
    index: true
  },
  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 254
  },
  role: {
    type: String,
    enum: INVITATION_ROLES,
    required: true
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true
  },
  status: {
    type: String,
    enum: INVITATION_STATUSES,
    default: 'pending'
  },
  invitedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  expiresAt: {
    type: Date,
    required: true
  },
  acceptedAt: {
    type: Date,
    default: null
  },
  acceptedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  revokedAt: {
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

workspaceInvitationSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

workspaceInvitationSchema.index({ workspaceId: 1, status: 1 });
workspaceInvitationSchema.index({ workspaceId: 1, email: 1, status: 1 });

export default mongoose.model('WorkspaceInvitation', workspaceInvitationSchema);

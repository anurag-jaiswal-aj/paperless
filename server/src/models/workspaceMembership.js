import mongoose from 'mongoose';

export const WORKSPACE_ROLES = ['owner', 'admin', 'editor', 'viewer'];
export const MEMBERSHIP_STATUSES = ['active', 'invited', 'removed'];

const workspaceMembershipSchema = new mongoose.Schema({
  workspaceId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Workspace',
    required: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  role: {
    type: String,
    enum: WORKSPACE_ROLES,
    required: true
  },
  status: {
    type: String,
    enum: MEMBERSHIP_STATUSES,
    default: 'active'
  },
  joinedAt: {
    type: Date,
    default: Date.now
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

workspaceMembershipSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

workspaceMembershipSchema.index({ workspaceId: 1, userId: 1 }, { unique: true });
workspaceMembershipSchema.index({ userId: 1, status: 1 });
workspaceMembershipSchema.index({ workspaceId: 1, status: 1, role: 1 });

export default mongoose.model('WorkspaceMembership', workspaceMembershipSchema);

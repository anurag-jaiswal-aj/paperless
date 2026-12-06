import mongoose from 'mongoose';

const workspaceSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: [100, 'Workspace name cannot exceed 100 characters']
  },
  isPersonal: {
    type: Boolean,
    default: false
  },
  personalOwnerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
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

workspaceSchema.pre('save', function (next) {
  this.updatedAt = Date.now();
  next();
});

workspaceSchema.index(
  { personalOwnerId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isPersonal: true,
      personalOwnerId: { $type: 'objectId' }
    }
  }
);
workspaceSchema.index({ createdBy: 1, createdAt: -1 });

export default mongoose.model('Workspace', workspaceSchema);

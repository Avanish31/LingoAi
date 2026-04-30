const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: { type: String, enum: ['user', 'model'], required: true },
  content: { type: String, required: true },
  language: { type: String, required: true, default: 'english' },
  mode: { type: String, enum: ['practice', 'learning'], default: 'practice' }
}, { timestamps: true });

// Index for fast per-user per-language queries
messageSchema.index({ userId: 1, language: 1, mode: 1, createdAt: -1 });

module.exports = mongoose.model('Message', messageSchema);

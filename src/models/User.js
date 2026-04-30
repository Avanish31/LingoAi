const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const languageDataSchema = new mongoose.Schema({
  level: { type: String, enum: ['beginner', 'intermediate', 'advanced'], default: 'beginner' },
  messageCount: { type: Number, default: 0 },
  correctionCount: { type: Number, default: 0 },
  mistakeStats: {
    grammar: { type: Number, default: 0 },
    tense: { type: Number, default: 0 },
    vocabulary: { type: Number, default: 0 },
    preposition: { type: Number, default: 0 },
    spelling: { type: Number, default: 0 },
    wordOrder: { type: Number, default: 0 }
  },
  quizzesTaken: { type: Number, default: 0 },
  quizAvgScore: { type: Number, default: 0 },
  lastQuizDate: { type: Date },
}, { _id: false });

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, minlength: 6 },
  activeLanguage: { type: String, default: 'english' },
  // Per-language learning data — dynamic keys like "english", "spanish", "french", etc.
  languages: {
    type: Map,
    of: languageDataSchema,
    default: () => new Map([['english', {}]])
  }
}, { timestamps: true });

// Hash password before saving
userSchema.pre('save', async function() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 10);
});

// Compare password method
userSchema.methods.comparePassword = async function(candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

// Get or create language data
userSchema.methods.getLangData = function(lang) {
  const key = lang.toLowerCase().trim();
  if (!this.languages.has(key)) {
    this.languages.set(key, {});
  }
  return this.languages.get(key);
};

// Helper to return safe user object (no password)
userSchema.methods.toSafeObject = function() {
  const obj = this.toObject();
  delete obj.password;
  // Convert Map to plain object for JSON
  if (obj.languages instanceof Map) {
    obj.languages = Object.fromEntries(obj.languages);
  }
  return obj;
};

module.exports = mongoose.model('User', userSchema);

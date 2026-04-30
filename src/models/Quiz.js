const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  question: { type: String, required: true },
  options: [{ type: String }],
  correctAnswer: { type: String, required: true },
  userAnswer: { type: String, default: '' },
  isCorrect: { type: Boolean, default: false },
  explanation: { type: String, default: '' },
  category: { type: String, default: 'general' } // grammar, tense, vocabulary, etc.
}, { _id: false });

const quizSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  language: { type: String, required: true },
  level: { type: String, enum: ['beginner', 'intermediate', 'advanced'], required: true },
  questions: [questionSchema],
  score: { type: Number, default: 0 },
  totalQuestions: { type: Number, default: 0 },
  percentage: { type: Number, default: 0 },
  levelBefore: { type: String },
  levelAfter: { type: String },
  improvements: [{ type: String }],
  completed: { type: Boolean, default: false }
}, { timestamps: true });

quizSchema.index({ userId: 1, language: 1, createdAt: -1 });

module.exports = mongoose.model('Quiz', quizSchema);

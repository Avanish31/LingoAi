const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Message = require('../models/Message');
const Quiz = require('../models/Quiz');
const { authMiddleware } = require('../middleware/auth');
const { getAIResponse, getLearningResponse, generateQuiz, analyzeQuizResults, generateImprovementSuggestion, analyzePracticeConversation, getPracticeChatResponse, VALID_MISTAKE_TYPES, LANGUAGE_NAMES } = require('../services/aiService');

// All API routes require authentication
router.use(authMiddleware);

// ─── USER PROFILE ──────────────────────────────────────────────────

// Get user profile & stats
router.get('/user', async (req, res) => {
  res.json(req.user.toSafeObject());
});

// Update active language
router.patch('/user/language', async (req, res) => {
  try {
    const { language } = req.body;
    if (!language || typeof language !== 'string') {
      return res.status(400).json({ error: 'Language is required' });
    }
    const langKey = language.toLowerCase().trim();
    req.user.activeLanguage = langKey;
    // Ensure language data exists
    req.user.getLangData(langKey);
    await req.user.save();
    res.json(req.user.toSafeObject());
  } catch (err) {
    console.error('Error updating language:', err);
    res.status(500).json({ error: 'Failed to update language.' });
  }
});

// Update level for active language
router.patch('/user/level', async (req, res) => {
  try {
    const { level } = req.body;
    if (!['beginner', 'intermediate', 'advanced'].includes(level)) {
      return res.status(400).json({ error: 'Invalid level' });
    }
    const lang = req.user.activeLanguage;
    const langData = req.user.getLangData(lang);
    langData.level = level;
    req.user.languages.set(lang, langData);
    await req.user.save();
    res.json(req.user.toSafeObject());
  } catch (err) {
    console.error('Error updating level:', err);
    res.status(500).json({ error: 'Failed to update level.' });
  }
});

// Get available languages list
router.get('/languages', (req, res) => {
  res.json(LANGUAGE_NAMES);
});

// ─── CHAT ──────────────────────────────────────────────────────────

router.post('/chat', async (req, res) => {
  try {
    const { message, mode } = req.body;
    if (!message) return res.status(400).json({ error: 'Message is required' });

    const language = req.user.activeLanguage;
    const chatMode = mode || 'practice';

    if (chatMode === 'learning') {
      const aiData = await getLearningResponse(req.user, message, language);
      
      await Message.create({ userId: req.user._id, role: 'user', content: message, language, mode: 'learning' });
      await Message.create({ userId: req.user._id, role: 'model', content: aiData.reply, language, mode: 'learning' });

      return res.json({
        reply: aiData.reply,
        type: 'none',
        user: req.user.toSafeObject()
      });
    } else {
      // 1. Get AI Correction & Reply
      console.log(`💬 Processing chat message: "${message}"`);
      const aiData = await getAIResponse(req.user, message, language);

      // 2. Sanitize the type field from AI
      const mistakeType = (aiData.type || 'none').trim().toLowerCase();

      // 3. Store User Message
      await Message.create({ userId: req.user._id, role: 'user', content: message, language, mode: 'practice' });

      // 4. Store AI Message
      await Message.create({ userId: req.user._id, role: 'model', content: aiData.reply, language, mode: 'practice' });

      // 5. Update per-language stats
      const langData = req.user.getLangData(language);
      langData.messageCount = (langData.messageCount || 0) + 1;

      if (mistakeType !== 'none' && VALID_MISTAKE_TYPES.includes(mistakeType)) {
        langData.correctionCount = (langData.correctionCount || 0) + 1;
        if (!langData.mistakeStats) langData.mistakeStats = {};
        langData.mistakeStats[mistakeType] = (langData.mistakeStats[mistakeType] || 0) + 1;
      }

      req.user.languages.set(language, langData);
      await req.user.save();

      // 6. Respond
      res.json({
        corrected: aiData.corrected,
        explanation: aiData.explanation,
        reply: aiData.reply,
        type: mistakeType,
        user: req.user.toSafeObject()
      });
    }
  } catch (error) {
    console.error("Chat error:", error);
    res.status(500).json({ error: 'Something went wrong with the AI tutor.' });
  }
});

// Get chat history for active language
router.get('/messages', async (req, res) => {
  try {
    const language = req.user.activeLanguage;
    const mode = req.query.mode || 'practice';
    const messages = await Message.find({ userId: req.user._id, language, mode }).sort({ createdAt: 1 });
    res.json(messages);
  } catch (err) {
    console.error('Error fetching messages:', err);
    res.status(500).json({ error: 'Failed to load messages.' });
  }
});

// ─── QUIZ ──────────────────────────────────────────────────────────

// Generate a new quiz for the active language
router.post('/quiz/generate', async (req, res) => {
  try {
    const language = req.user.activeLanguage;
    const langData = req.user.getLangData(language);
    
    const quizData = await generateQuiz(req.user, language);

    // Create quiz record
    const quiz = await Quiz.create({
      userId: req.user._id,
      language,
      level: langData.level || 'beginner',
      questions: quizData.questions.map(q => ({
        question: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation || '',
        category: q.category || 'general'
      })),
      totalQuestions: quizData.questions.length,
      levelBefore: langData.level || 'beginner'
    });

    res.json({
      quizId: quiz._id,
      questions: quiz.questions.map(q => ({
        question: q.question,
        options: q.options,
        category: q.category
      })),
      language,
      level: langData.level || 'beginner'
    });
  } catch (error) {
    console.error("Quiz generation error:", error);
    res.status(500).json({ error: 'Failed to generate quiz. Please try again.' });
  }
});

// Submit quiz answers
router.post('/quiz/submit', async (req, res) => {
  try {
    const { quizId, answers } = req.body;
    if (!quizId || !answers || !Array.isArray(answers)) {
      return res.status(400).json({ error: 'Quiz ID and answers array are required.' });
    }

    const quiz = await Quiz.findById(quizId);
    if (!quiz || quiz.userId.toString() !== req.user._id.toString()) {
      return res.status(404).json({ error: 'Quiz not found.' });
    }
    if (quiz.completed) {
      return res.status(400).json({ error: 'This quiz has already been submitted.' });
    }

    // Grade the quiz
    let score = 0;
    quiz.questions.forEach((q, i) => {
      const userAnswer = answers[i] || '';
      q.userAnswer = userAnswer;
      // Compare answers — strip option letter prefix for flexible matching
      const normalize = (s) => s.replace(/^[a-d]\)\s*/i, '').trim().toLowerCase();
      q.isCorrect = normalize(userAnswer) === normalize(q.correctAnswer) || 
                     userAnswer.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase();
      if (q.isCorrect) score++;
    });

    quiz.score = score;
    quiz.percentage = Math.round((score / quiz.totalQuestions) * 100);
    quiz.completed = true;

    // AI analysis of results
    const analysis = await analyzeQuizResults(
      req.user, quiz.language, quiz.questions, score, quiz.totalQuestions
    );

    quiz.improvements = analysis.improvements || [];
    
    // Update user's language level if suggested
    const langData = req.user.getLangData(quiz.language);
    const oldLevel = langData.level;
    
    if (analysis.suggestedLevel && ['beginner', 'intermediate', 'advanced'].includes(analysis.suggestedLevel)) {
      langData.level = analysis.suggestedLevel;
    }
    quiz.levelAfter = langData.level;

    // Update quiz stats
    langData.quizzesTaken = (langData.quizzesTaken || 0) + 1;
    const prevAvg = langData.quizAvgScore || 0;
    const prevCount = langData.quizzesTaken - 1;
    langData.quizAvgScore = Math.round(((prevAvg * prevCount) + quiz.percentage) / langData.quizzesTaken);
    langData.lastQuizDate = new Date();

    req.user.languages.set(quiz.language, langData);
    await req.user.save();
    await quiz.save();

    res.json({
      score,
      totalQuestions: quiz.totalQuestions,
      percentage: quiz.percentage,
      levelBefore: oldLevel,
      levelAfter: langData.level,
      levelChanged: oldLevel !== langData.level,
      improvements: analysis.improvements,
      summary: analysis.summary,
      questions: quiz.questions,
      user: req.user.toSafeObject()
    });
  } catch (error) {
    console.error("Quiz submit error:", error);
    res.status(500).json({ error: 'Failed to submit quiz.' });
  }
});

// Get quiz history for active language
router.get('/quiz/history', async (req, res) => {
  try {
    const language = req.user.activeLanguage;
    const quizzes = await Quiz.find({ userId: req.user._id, language, completed: true })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('score totalQuestions percentage level levelBefore levelAfter createdAt');
    res.json(quizzes);
  } catch (err) {
    console.error('Error fetching quiz history:', err);
    res.status(500).json({ error: 'Failed to load quiz history.' });
  }
});

// ─── SUGGEST IMPROVEMENT ───────────────────────────────────────────

router.get('/improvement', async (req, res) => {
  try {
    const language = req.user.activeLanguage;
    const suggestion = await generateImprovementSuggestion(req.user, language);
    res.json(suggestion);
  } catch (error) {
    console.error("Improvement error:", error);
    res.status(500).json({ error: 'Failed to generate improvement suggestion.' });
  }
});

// ─── PRACTICE CONVERSATION ─────────────────────────────────────────

router.post('/practice/analyze', async (req, res) => {
  try {
    const { messages } = req.body;
    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages are required for analysis.' });
    }
    const language = req.user.activeLanguage;
    const analysis = await analyzePracticeConversation(req.user, language, messages);
    res.json(analysis);
  } catch (error) {
    console.error("Practice analysis error:", error);
    res.status(500).json({ error: 'Failed to analyze practice conversation.' });
  }
});

router.post('/practice/chat', async (req, res) => {
  try {
    const { message } = req.body;
    if (!message) return res.status(400).json({ error: 'Message is required' });

    const language = req.user.activeLanguage;

    const aiData = await getPracticeChatResponse(req.user, message, language);

    await Message.create({ userId: req.user._id, role: 'user', content: message, language });
    await Message.create({ userId: req.user._id, role: 'model', content: aiData.reply, language });

    res.json({ reply: aiData.reply });
  } catch (error) {
    console.error("Practice chat error:", error);
    res.status(500).json({ error: 'Something went wrong with the practice chat.' });
  }
});

module.exports = router;

const { GoogleGenerativeAI } = require('@google/generative-ai');
const Message = require('../models/Message');
const fs = require('fs');
const path = require('path');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ 
  model: 'gemini-3-flash-preview'
});

console.log('🤖 Initializing Gemini AI with model: gemini-3-flash-preview');

const cleanAndParseJSON = (text) => {
  try {
    // Try to find JSON block
    const match = text.match(/```json\n?([\s\S]*?)\n?```/);
    const jsonStr = match ? match[1] : text;
    return JSON.parse(jsonStr.trim());
  } catch (err) {
    // Fallback: try to find first { and last }
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end !== -1) {
      try {
        return JSON.parse(text.substring(start, end + 1));
      } catch (err2) {
        console.error("Failed to parse AI response:", text);
        throw new Error("Invalid response from AI");
      }
    }
    console.error("No JSON found in AI response:", text);
    throw new Error("Invalid response from AI");
  }
};

// ─── LANGUAGE DISPLAY NAMES ────────────────────────────────────────
const LANGUAGE_NAMES = {
  english: 'English', spanish: 'Spanish', french: 'French',
  german: 'German', italian: 'Italian', portuguese: 'Portuguese',
  russian: 'Russian', japanese: 'Japanese', chinese: 'Chinese (Mandarin)',
  korean: 'Korean', arabic: 'Arabic', hindi: 'Hindi',
  turkish: 'Turkish', dutch: 'Dutch', swedish: 'Swedish',
  polish: 'Polish', thai: 'Thai', vietnamese: 'Vietnamese',
  indonesian: 'Indonesian', greek: 'Greek'
};

const getLanguageName = (code) => LANGUAGE_NAMES[code] || code.charAt(0).toUpperCase() + code.slice(1);

// ─── VALID MISTAKE TYPES ───────────────────────────────────────────
const VALID_MISTAKE_TYPES = ['grammar', 'tense', 'vocabulary', 'preposition', 'spelling', 'wordOrder'];

// ─── CHAT RESPONSE ─────────────────────────────────────────────────
const getAIResponse = async (user, content, language) => {
  const langName = getLanguageName(language);
  const langData = user.getLangData(language);

  // Get last 5 messages for this language
  const history = await Message.find({ userId: user._id, language, mode: 'practice' })
    .sort({ createdAt: -1 })
    .limit(5);
  
  let formattedHistory = history.reverse().map(msg => ({
    role: msg.role === 'user' ? 'user' : 'model',
    parts: [{ text: msg.content }]
  }));

  // Gemini history MUST start with 'user' role and alternate user/model
  const firstUserIndex = formattedHistory.findIndex(m => m.role === 'user');
  if (firstUserIndex !== -1) {
    formattedHistory = formattedHistory.slice(firstUserIndex);
  } else {
    formattedHistory = [];
  }

  // Ensure strict alternation
  const cleanHistory = [];
  for (const msg of formattedHistory) {
    if (cleanHistory.length === 0 || cleanHistory[cleanHistory.length - 1].role !== msg.role) {
      cleanHistory.push(msg);
    }
  }
  if (cleanHistory.length > 0 && cleanHistory[cleanHistory.length - 1].role === 'user') {
    cleanHistory.pop();
  }

  // Build mistake profile from this language's data
  const stats = langData.mistakeStats || {};
  const totalMistakes = Object.values(stats).reduce((sum, v) => sum + (v || 0), 0);

  let mistakeProfile = "";
  if (totalMistakes > 0) {
    const sorted = Object.entries(stats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const breakdown = sorted.map(([type, count]) => {
      const pct = Math.round((count / totalMistakes) * 100);
      return `  - ${type}: ${count} mistakes (${pct}%)`;
    }).join('\n');

    const weakest = sorted[0][0];
    const secondWeakest = sorted[1] && sorted[1][1] > 0 ? sorted[1][0] : null;

    mistakeProfile = `User Mistake History in ${langName} (${totalMistakes} total corrections):
${breakdown}

Weakest area: ${weakest}${secondWeakest ? `, second weakest: ${secondWeakest}` : ''}

How to use this data:
- Pay EXTRA attention to the user's weakest area(s) when analyzing their sentence.
- If the current sentence contains an error in their weak area, mention it's a recurring pattern.
- If the sentence is correct in their weak area, acknowledge the improvement.
- Prioritize corrections in weak areas over other minor issues.`;
  } else {
    mistakeProfile = `User Mistake History in ${langName}: No mistakes recorded yet. This may be a new learner — be welcoming.`;
  }

  // Level-specific tutor behavior
  const level = langData.level || 'beginner';
  const levelInstructions = {
    beginner: `Level Behavior (Beginner):
- Only correct MAJOR grammar and tense errors that break meaning.
- IGNORE minor issues like missing articles, slight preposition misuse, or informal phrasing.
- Use SIMPLE, short words in your explanation (A1-A2 vocabulary).
- Be very encouraging and supportive. Use emojis like ✅ and 👍.
- Keep explanations to 1 short sentence maximum.
- If the sentence is understandable even with small errors, mark type as "none" and praise the effort.`,

    intermediate: `Level Behavior (Intermediate):
- Correct grammar, tense, AND preposition errors.
- Point out incorrect word choices if a better common word exists.
- Use clear but slightly more detailed explanations (1-2 sentences, B1-B2 vocabulary).
- Be supportive but also educational — explain the "why" behind corrections.
- Suggest a better way to phrase things when relevant.
- Only ignore very minor stylistic preferences.`,

    advanced: `Level Behavior (Advanced):
- Be STRICT. Correct ALL errors including subtle grammar, tense, vocabulary, prepositions, word order, collocations, and awkward phrasing.
- Flag sentences that are grammatically correct but sound unnatural or non-native.
- Use advanced vocabulary (C1-C2) in your explanations.
- Provide detailed explanations (2-3 sentences) covering the rule and why the correction sounds more natural.
- Suggest more sophisticated or idiomatic alternatives even when the original is acceptable.
- Only mark type as "none" if the sentence is truly flawless and natural-sounding.`
  };

  const systemPrompt = `Role: Professional ${langName} Language Tutor.
Target Language: ${langName}
User Level in ${langName}: ${level}

${mistakeProfile}

${levelInstructions[level] || levelInstructions.beginner}

IMPORTANT: The user is learning ${langName}. They will write sentences in ${langName}.
- Analyze their ${langName} sentence for correctness.
- Your reply text and explanations should be in English (so the learner understands the feedback), but corrections should be in ${langName}.
- If the user writes in English asking about ${langName}, respond helpfully in English and encourage them to practice writing in ${langName}.

Instruction:
1. Analyze the user's sentence based on the level behavior above.
2. If INCORRECT: Correct it and provide an explanation. Type must be one of: [grammar, tense, vocabulary, preposition, spelling, wordOrder].
3. If CORRECT: Type is "none", explanation is "Excellent".
4. 'reply': THIS IS YOUR CONVERSATIONAL RESPONSE.
   - Start with "📝 FEEDBACK:"
   - If incorrect: "Correction: [corrected version]. Explanation: [explanation based on level detail]."
   - If correct: "Appreciation: Well done! Your ${langName} sentence is perfectly correct."
   - DO NOT add any extra conversation or chat messages.

Respond ONLY in JSON:
{
  "corrected": "...",
  "explanation": "...",
  "reply": "...",
  "type": "..."
}`;

  const prompt = `User sentence (in ${langName}): "${content}"`;
  
// ... removed cleanAndParseJSON from here

  try {
    const chat = model.startChat({ history: cleanHistory });
    const result = await chat.sendMessage(`${systemPrompt}\n\n${prompt}`);
    const response = await result.response;
    const text = response.text();
    return cleanAndParseJSON(text);
  } catch (err) {
    console.error("❌ Gemini AI Error:", err.message);
    throw err;
  }
};

// ─── QUIZ GENERATION ───────────────────────────────────────────────
const generateQuiz = async (user, language) => {
  const langName = getLanguageName(language);
  const langData = user.getLangData(language);
  const level = langData.level || 'beginner';
  const stats = langData.mistakeStats || {};
  const totalMistakes = Object.values(stats).reduce((sum, v) => sum + (v || 0), 0);

  // Get recent messages to understand what topics the user has been practicing
  const recentMessages = await Message.find({ userId: user._id, language, role: 'user' })
    .sort({ createdAt: -1 })
    .limit(10);
  const recentSentences = recentMessages.map(m => m.content).join('\n');

  let weakAreas = '';
  if (totalMistakes > 0) {
    const sorted = Object.entries(stats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    weakAreas = sorted.map(([type, count]) => `${type}: ${count} mistakes`).join(', ');
  }

  const quizPrompt = `You are a ${langName} language quiz generator.

User Level: ${level}
Language: ${langName}
User's Weak Areas: ${weakAreas || 'No data yet — generate a balanced quiz'}
User's Recent Practice Sentences:
${recentSentences || 'No recent sentences — generate general questions'}

Generate exactly 10 multiple-choice questions to test the user's ${langName} skills.
- Focus 60% of questions on the user's weak areas (if any).
- Focus 40% on general ${langName} knowledge at their level.
- Each question should have exactly 4 options (a, b, c, d).
- Questions should test: grammar, vocabulary, tense, prepositions, spelling, or word order.
- For beginner level: simple fill-in-the-blank or basic translation questions.
- For intermediate level: sentence correction, contextual vocabulary, tense usage.
- For advanced level: idiomatic expressions, subtle grammar, nuanced vocabulary.

Respond ONLY in JSON:
{
  "questions": [
    {
      "question": "Choose the correct ${langName} word/phrase: ...",
      "options": ["a) ...", "b) ...", "c) ...", "d) ..."],
      "correctAnswer": "a) ...",
      "explanation": "Brief explanation why this is correct",
      "category": "grammar"
    }
  ]
}`;

  const result = await model.generateContent(quizPrompt);
  const response = await result.response;
  const text = response.text();
  
  try {
    return cleanAndParseJSON(text);
  } catch (err) {
    throw new Error("Failed to generate quiz");
  }
};

// ─── QUIZ ANALYSIS ─────────────────────────────────────────────────
const analyzeQuizResults = async (user, language, questions, score, totalQuestions) => {
  const langName = getLanguageName(language);
  const langData = user.getLangData(language);
  const currentLevel = langData.level || 'beginner';
  const percentage = Math.round((score / totalQuestions) * 100);

  const wrongQuestions = questions
    .filter(q => !q.isCorrect)
    .map(q => `Q: ${q.question} | User answered: ${q.userAnswer} | Correct: ${q.correctAnswer} | Category: ${q.category}`)
    .join('\n');

  const analysisPrompt = `You are a ${langName} language learning advisor.

User's current level: ${currentLevel}
Quiz score: ${score}/${totalQuestions} (${percentage}%)
Language: ${langName}

Questions the user got WRONG:
${wrongQuestions || 'None — perfect score!'}

Based on this quiz performance:
1. Should the user's level change? Rules:
   - Score >= 80% AND current level is beginner → suggest "intermediate"
   - Score >= 80% AND current level is intermediate → suggest "advanced"
   - Score < 40% AND current level is advanced → suggest "intermediate"
   - Score < 40% AND current level is intermediate → suggest "beginner"
   - Otherwise → keep current level
2. Provide 3-5 specific improvement suggestions based on wrong answers.
3. Provide an encouraging summary.

Respond ONLY in JSON:
{
  "suggestedLevel": "${currentLevel}",
  "improvements": ["improvement 1", "improvement 2", "improvement 3"],
  "summary": "Encouraging summary of performance..."
}`;

  const result = await model.generateContent(analysisPrompt);
  const response = await result.response;
  const text = response.text();
  
  try {
    return cleanAndParseJSON(text);
  } catch (err) {
    console.error("Failed to parse analysis response:", text);
    return {
      suggestedLevel: currentLevel,
      improvements: ["Keep practicing regularly", "Focus on your weak areas", "Try writing more sentences"],
      summary: `You scored ${percentage}%. Keep going!`
    };
  }
};

// ─── IMPROVEMENT SUGGESTION ────────────────────────────────────────
const generateImprovementSuggestion = async (user, language) => {
  const langName = getLanguageName(language);
  const langData = user.getLangData(language);
  const level = langData.level || 'beginner';
  const stats = langData.mistakeStats || {};
  const totalMistakes = Object.values(stats).reduce((sum, v) => sum + (v || 0), 0);

  let weakAreas = '';
  if (totalMistakes > 0) {
    const sorted = Object.entries(stats).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    weakAreas = sorted.map(([type, count]) => `${type}: ${count} mistakes`).join(', ');
  }

  const suggestionPrompt = `You are a ${langName} language learning expert.
User Level: ${level}
Language: ${langName}
User's Mistake History: ${weakAreas || 'No mistakes recorded yet. They are doing great or just started.'}

Provide a detailed suggestion for what the user needs to improve and how they can improve it. 
Include specific examples or exercises they can do.

Respond ONLY in JSON format:
{
  "whatToImprove": "Detailed description of their weak areas and what they need to focus on.",
  "howToImprove": ["Actionable step 1", "Actionable step 2", "Actionable step 3"],
  "encouragement": "A brief encouraging message."
}`;

  const result = await model.generateContent(suggestionPrompt);
  const response = await result.response;
  const text = response.text();
  
  try {
    return cleanAndParseJSON(text);
  } catch (err) {
    throw new Error("Failed to generate improvement suggestion");
  }
};

// ─── PRACTICE CONVERSATION ANALYSIS ───────────────────────────────
const analyzePracticeConversation = async (user, language, messages) => {
  const langName = getLanguageName(language);
  const langData = user.getLangData(language);
  const level = langData.level || 'beginner';

  const analysisPrompt = `You are an expert ${langName} language examiner.
The user (Level: ${level}) just completed a practice conversation in ${langName}.
Here are the user's messages during the session:
${messages.map((m, i) => `${i + 1}. "${m}"`).join('\n')}

Please analyze their overall performance based on these messages.
Provide a structured response in ONLY JSON format:
{
  "rating": "Provide a score out of 100 (e.g., 85/100).",
  "analysis": "Provide a detailed analysis of their conversation skills, fluency, and correctness based on the provided messages.",
  "improvements": ["Specific improvement 1", "Specific improvement 2"]
}`;

  const result = await model.generateContent(analysisPrompt);
  const response = await result.response;
  const text = response.text();
  
  try {
    return cleanAndParseJSON(text);
  } catch (err) {
    throw new Error("Failed to generate practice analysis");
  }
};

// ─── PRACTICE CONVERSATION CHAT ────────────────────────────────────
const getPracticeChatResponse = async (user, content, language) => {
  const langName = getLanguageName(language);
  
  // Get last 5 messages for context
  const history = await Message.find({ userId: user._id, language })
    .sort({ createdAt: -1 })
    .limit(5);
  
  let formattedHistory = history.reverse().map(msg => ({
    role: msg.role === 'user' ? 'user' : 'model',
    parts: [{ text: msg.content }]
  }));

  const firstUserIndex = formattedHistory.findIndex(m => m.role === 'user');
  if (firstUserIndex !== -1) {
    formattedHistory = formattedHistory.slice(firstUserIndex);
  } else {
    formattedHistory = [];
  }

  const cleanHistory = [];
  for (const msg of formattedHistory) {
    if (cleanHistory.length === 0 || cleanHistory[cleanHistory.length - 1].role !== msg.role) {
      cleanHistory.push(msg);
    }
  }
  if (cleanHistory.length > 0 && cleanHistory[cleanHistory.length - 1].role === 'user') {
    cleanHistory.pop();
  }

  const systemPrompt = `Role: Conversational Partner in ${langName}.
Target Language: ${langName}

You are having a casual, normal human conversation with the user in ${langName}.
IMPORTANT RULES:
- Reply ONLY in ${langName}.
- Keep your replies natural, friendly, and relatively short (1-3 sentences).
- DO NOT correct the user's grammar or mistakes. Just keep the conversation flowing naturally.
- Respond directly to their message as a human would.

Respond ONLY in JSON format:
{
  "reply": "Your conversational response in ${langName}"
}`;

  const prompt = `User message: "${content}"`;
  
  const chat = model.startChat({ history: cleanHistory });
  const result = await chat.sendMessage(`${systemPrompt}\n\n${prompt}`);
  const response = await result.response;
  const text = response.text();
  
  try {
    return cleanAndParseJSON(text);
  } catch (err) {
    throw new Error("Invalid response from AI");
  }
};

// ─── LEARNING MODE CHAT ──────────────────────────────────────────────
const getLearningResponse = async (user, content, language) => {
  const langName = getLanguageName(language);
  
  const systemPrompt = `Role: Professional ${langName} Language Teacher.
Target Language: ${langName}

You are in "Learning Mode". The user will ask you questions about the ${langName} language (e.g., grammar, vocabulary, culture, how to say something).
IMPORTANT RULES:
- You must ONLY answer questions related to learning the ${langName} language.
- If the user asks about ANYTHING else (math, coding, general knowledge, other languages, etc.), you must politely refuse to answer and remind them that you are a ${langName} language tutor in Learning Mode.
- Provide clear, concise, and helpful answers. Use examples where appropriate.

Respond ONLY in JSON format:
{
  "reply": "Your response to the user's question"
}`;

  const prompt = `User question: "${content}"`;
  
  const chat = model.startChat({ history: [] });
  const result = await chat.sendMessage(`${systemPrompt}\n\n${prompt}`);
  const response = await result.response;
  const text = response.text();
  
  try {
    return cleanAndParseJSON(text);
  } catch (err) {
    throw new Error("Invalid response from AI");
  }
};

module.exports = { getAIResponse, getLearningResponse, generateQuiz, analyzeQuizResults, generateImprovementSuggestion, analyzePracticeConversation, getPracticeChatResponse, VALID_MISTAKE_TYPES, LANGUAGE_NAMES, getLanguageName };

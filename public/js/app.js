document.addEventListener('DOMContentLoaded', () => {
    // ── Auth Guard ──
    const token = localStorage.getItem('token');
    if (!token) { window.location.href = '/auth'; return; }

    const headers = () => ({
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
    });

    // ── DOM Refs ──
    const chatMessages = document.getElementById('chat-messages');
    const chatForm = document.getElementById('chat-form');
    const messageInput = document.getElementById('message-input');
    const correctionPanel = document.getElementById('correction-panel');
    const closeCorrection = document.getElementById('close-correction');
    const levelBtns = document.querySelectorAll('.level-btn');
    const sendBtn = document.getElementById('send-btn');
    const langSelect = document.getElementById('language-select');
    const chatLangIndicator = document.getElementById('chat-lang-indicator');
    const progressLangBadge = document.getElementById('progress-lang-badge');
    const userNameEl = document.getElementById('user-name');
    const logoutBtn = document.getElementById('logout-btn');
    const mobileMenuBtn = document.getElementById('mobile-menu-btn');
    const sidebar = document.getElementById('sidebar');

    const statMessages = document.getElementById('stat-messages');
    const statCorrections = document.getElementById('stat-corrections');
    const statQuizzes = document.getElementById('stat-quizzes');
    const statAvgScore = document.getElementById('stat-avg-score');

    const feedbackOriginal = document.getElementById('feedback-original');
    const feedbackCorrected = document.getElementById('feedback-corrected');
    const feedbackExplanation = document.getElementById('feedback-explanation');

    const startQuizBtn = document.getElementById('start-quiz-btn');
    const quizModal = document.getElementById('quiz-modal');
    const closeQuiz = document.getElementById('close-quiz');
    const quizTitle = document.getElementById('quiz-title');
    const quizBody = document.getElementById('quiz-body');
    const submitQuizBtn = document.getElementById('submit-quiz-btn');

    const resultsModal = document.getElementById('results-modal');
    const closeResults = document.getElementById('close-results');
    const resultsBody = document.getElementById('results-body');
    const resultsDoneBtn = document.getElementById('results-done-btn');

    const suggestImprovementBtn = document.getElementById('suggest-improvement-btn');
    const improvementModal = document.getElementById('improvement-modal');
    const closeImprovement = document.getElementById('close-improvement');
    const improvementBody = document.getElementById('improvement-body');
    const improvementDoneBtn = document.getElementById('improvement-done-btn');

    const startPracticeBtn = document.getElementById('start-practice-btn');
    const endPracticeBtn = document.getElementById('end-practice-btn');
    const practiceAnalysisModal = document.getElementById('practice-analysis-modal');
    const closePracticeAnalysis = document.getElementById('close-practice-analysis');
    const practiceAnalysisBody = document.getElementById('practice-analysis-body');
    const practiceAnalysisDoneBtn = document.getElementById('practice-analysis-done-btn');

    let currentQuizId = null;
    let currentQuizQuestions = [];
    let practiceMode = false;
    let practiceMessages = [];
    let currentChatMode = 'practice'; // 'practice' or 'learning'

    // ── Mode Selector ──
    const modeRadios = document.querySelectorAll('input[name="chat-mode"]');
    modeRadios.forEach(radio => {
        radio.addEventListener('change', async () => {
            currentChatMode = radio.value;
            correctionPanel.classList.add('hidden');

            if (currentChatMode === 'learning') {
                messageInput.placeholder = 'Ask a question about the language...';
                chatMessages.innerHTML = `
                    <div class="message model">
                        <div class="message-content">
                            <strong>📚 Learning Mode</strong><br>
                            Ask me anything about the language — grammar rules, vocabulary, pronunciation, culture, and more! I'll only answer language-related questions.
                        </div>
                    </div>`;
            } else {
                messageInput.placeholder = 'Type your sentence here...';
                chatMessages.innerHTML = `
                    <div class="message model">
                        <div class="message-content">
                            <strong>✏️ Practice Mode</strong><br>
                            Write sentences and I'll correct your mistakes and help you improve!
                        </div>
                    </div>`;
            }

            // Load history for this mode
            try {
                const msgRes = await fetch(`/api/messages?mode=${currentChatMode}`, { headers: headers() });
                const messages = await msgRes.json();
                if (messages.length > 0) renderMessages(messages);
            } catch (err) { console.error('Error loading mode messages:', err); }
        });
    });

    // ── Daily Prompts ──
    const dailyPrompts = [
        "Describe your morning routine in 3 sentences.",
        "What is your favorite hobby and why?",
        "Talk about a place you want to visit someday.",
        "What did you eat for lunch today?",
        "Write about something that made you happy recently.",
        "Describe your best friend in 3 sentences.",
        "What do you usually do on weekends?",
        "Write about a movie you watched recently.",
        "What is your dream job and why?",
        "Describe the weather outside right now."
    ];
    const today = new Date();
    const dayIndex = (today.getFullYear() * 366 + today.getMonth() * 31 + today.getDate()) % dailyPrompts.length;
    document.getElementById('daily-prompt-text').innerText = dailyPrompts[dayIndex];

    // ── User name ──
    const savedName = localStorage.getItem('userName');
    if (savedName) userNameEl.textContent = savedName;

    // ── Init ──
    fetchData();

    // ── Logout ──
    logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('token');
        localStorage.removeItem('userName');
        window.location.href = '/auth';
    });

    // ── Mobile menu ──
    mobileMenuBtn.addEventListener('click', () => sidebar.classList.toggle('open'));

    // ── Fetch user + messages ──
    async function fetchData() {
        try {
            const userRes = await fetch('/api/user', { headers: headers() });
            if (userRes.status === 401) { localStorage.removeItem('token'); window.location.href = '/auth'; return; }
            const userData = await userRes.json();
            updateUI(userData);

            const msgRes = await fetch(`/api/messages?mode=${currentChatMode}`, { headers: headers() });
            const messages = await msgRes.json();
            renderMessages(messages);
        } catch (err) {
            console.error('Error fetching data:', err);
        }
    }

    // ── Update UI with user data ──
    function updateUI(user) {
        if (user.name) { userNameEl.textContent = user.name; localStorage.setItem('userName', user.name); }

        const lang = user.activeLanguage || 'english';
        langSelect.value = lang;
        const langDisplay = lang.charAt(0).toUpperCase() + lang.slice(1);
        chatLangIndicator.textContent = langDisplay;
        progressLangBadge.textContent = langDisplay;

        // Get per-language data
        const langs = user.languages || {};
        const langData = langs[lang] || {};

        statMessages.innerText = langData.messageCount || 0;
        statCorrections.innerText = langData.correctionCount || 0;
        statQuizzes.innerText = langData.quizzesTaken || 0;
        statAvgScore.innerText = langData.quizAvgScore ? langData.quizAvgScore + '%' : '—';

        // Level buttons
        const currentLevel = langData.level || 'beginner';
        levelBtns.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.level === currentLevel);
        });

        // Mistake bars
        const stats = langData.mistakeStats || {};
        const max = Math.max(...Object.values(stats), 1);
        ['grammar', 'tense', 'vocabulary', 'preposition', 'spelling', 'wordOrder'].forEach(type => {
            const val = stats[type] || 0;
            const pct = (val / max) * 100;
            const bar = document.getElementById(`bar-${type}`);
            if (bar) bar.style.width = `${pct}%`;
        });
    }

    function renderMessages(messages) {
        if (messages.length === 0) return;
        chatMessages.innerHTML = '';
        messages.forEach(msg => appendMessage(msg.role, msg.content));
        scrollToBottom();
    }

    function appendMessage(role, content) {
        const div = document.createElement('div');
        div.className = `message ${role}`;
        const contentDiv = document.createElement('div');
        contentDiv.className = 'message-content';
        contentDiv.textContent = content;
        div.appendChild(contentDiv);
        chatMessages.appendChild(div);
        scrollToBottom();
    }

    function scrollToBottom() { chatMessages.scrollTop = chatMessages.scrollHeight; }

    function setLoading(isLoading) {
        sendBtn.disabled = isLoading;
        messageInput.disabled = isLoading;
        sendBtn.innerHTML = isLoading
            ? '<i class="fas fa-spinner fa-spin"></i>'
            : '<i class="fas fa-paper-plane"></i>';
    }

    // ── Language Switch ──
    langSelect.addEventListener('change', async () => {
        const language = langSelect.value;
        try {
            const res = await fetch('/api/user/language', {
                method: 'PATCH', headers: headers(),
                body: JSON.stringify({ language })
            });
            const data = await res.json();
            updateUI(data);
            // Reload messages for new language
            chatMessages.innerHTML = '<div class="message model"><div class="message-content">Switched to ' +
                (language.charAt(0).toUpperCase() + language.slice(1)) +
                '! Start writing sentences and I\'ll help you improve. 🌍</div></div>';
            const msgRes = await fetch(`/api/messages?mode=${currentChatMode}`, { headers: headers() });
            const messages = await msgRes.json();
            renderMessages(messages);
        } catch (err) { console.error('Error switching language:', err); }
    });

    // ── Level Switch ──
    levelBtns.forEach(btn => {
        btn.addEventListener('click', async () => {
            try {
                const res = await fetch('/api/user/level', {
                    method: 'PATCH', headers: headers(),
                    body: JSON.stringify({ level: btn.dataset.level })
                });
                const data = await res.json();
                updateUI(data);
            } catch (err) { console.error('Error updating level:', err); }
        });
    });

    // ── Chat Submit ──
    chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const message = messageInput.value.trim();
        if (!message) return;
        
        if (practiceMode) {
            practiceMessages.push(message);
        }

        appendMessage('user', message);
        messageInput.value = '';
        setLoading(true);
        try {
            if (practiceMode) {
                const res = await fetch('/api/practice/chat', {
                    method: 'POST', headers: headers(),
                    body: JSON.stringify({ message })
                });
                const data = await res.json();
                if (data.error) throw new Error(data.error);

                correctionPanel.classList.add('hidden');
                appendMessage('model', data.reply);
            } else {
                const res = await fetch('/api/chat', {
                    method: 'POST', headers: headers(),
                    body: JSON.stringify({ message, mode: currentChatMode })
                });
                const data = await res.json();
                if (data.error) throw new Error(data.error);

                if (currentChatMode === 'learning') {
                    // Learning mode — no corrections, just Q&A
                    correctionPanel.classList.add('hidden');
                    appendMessage('model', data.reply);
                } else {
                    // Practice mode — show corrections
                    const mistakeType = (data.type || '').trim().toLowerCase();
                    if (mistakeType !== 'none') {
                        feedbackOriginal.innerText = message;
                        feedbackCorrected.innerText = data.corrected;
                        feedbackExplanation.innerText = data.explanation;
                        correctionPanel.classList.remove('hidden');
                    } else {
                        correctionPanel.classList.add('hidden');
                    }
                    appendMessage('model', data.reply);
                }
                if (data.user) updateUI(data.user);
            }
        } catch (err) {
            console.error('Chat error:', err);
            appendMessage('model', "Sorry, I had trouble processing that. Please try again.");
        } finally {
            setLoading(false);
            messageInput.focus();
        }
    });

    closeCorrection.addEventListener('click', () => correctionPanel.classList.add('hidden'));

    // ── QUIZ FLOW ──
    startQuizBtn.addEventListener('click', async () => {
        startQuizBtn.disabled = true;
        startQuizBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating...';
        try {
            const res = await fetch('/api/quiz/generate', { method: 'POST', headers: headers() });
            const data = await res.json();
            if (data.error) throw new Error(data.error);

            currentQuizId = data.quizId;
            currentQuizQuestions = data.questions;
            const lang = data.language.charAt(0).toUpperCase() + data.language.slice(1);
            quizTitle.textContent = `${lang} Quiz — ${data.level.charAt(0).toUpperCase() + data.level.slice(1)}`;

            quizBody.innerHTML = '';
            data.questions.forEach((q, i) => {
                const qDiv = document.createElement('div');
                qDiv.className = 'quiz-question';
                qDiv.innerHTML = `<div class="quiz-q-num">Question ${i + 1} · ${q.category}</div>
                    <div class="quiz-q-text">${q.question}</div>
                    <div class="quiz-options">${q.options.map((opt, j) =>
                        `<label class="quiz-option" data-q="${i}" data-o="${j}">
                            <input type="radio" name="q${i}" value="${opt}"> ${opt}
                        </label>`
                    ).join('')}</div>`;
                quizBody.appendChild(qDiv);
            });

            // Option selection styling
            quizBody.querySelectorAll('.quiz-option').forEach(opt => {
                opt.addEventListener('click', () => {
                    const qIndex = opt.dataset.q;
                    quizBody.querySelectorAll(`[data-q="${qIndex}"]`).forEach(o => o.classList.remove('selected'));
                    opt.classList.add('selected');
                    opt.querySelector('input').checked = true;
                });
            });

            submitQuizBtn.disabled = false;
            submitQuizBtn.textContent = 'Submit Answers';
            quizModal.classList.remove('hidden');
        } catch (err) {
            console.error('Quiz error:', err);
            alert('Failed to generate quiz. Please try again.');
        } finally {
            startQuizBtn.disabled = false;
            startQuizBtn.innerHTML = '<i class="fas fa-graduation-cap"></i> Take a Quiz';
        }
    });

    closeQuiz.addEventListener('click', () => quizModal.classList.add('hidden'));

    // ── Submit Quiz ──
    submitQuizBtn.addEventListener('click', async () => {
        const answers = [];
        for (let i = 0; i < currentQuizQuestions.length; i++) {
            const selected = quizBody.querySelector(`input[name="q${i}"]:checked`);
            answers.push(selected ? selected.value : '');
        }
        if (answers.some(a => !a)) {
            alert('Please answer all questions before submitting.');
            return;
        }

        submitQuizBtn.disabled = true;
        submitQuizBtn.textContent = 'Analyzing...';
        try {
            const res = await fetch('/api/quiz/submit', {
                method: 'POST', headers: headers(),
                body: JSON.stringify({ quizId: currentQuizId, answers })
            });
            const data = await res.json();
            if (data.error) throw new Error(data.error);

            quizModal.classList.add('hidden');
            showResults(data);
            updateUI(data.user);
        } catch (err) {
            console.error('Submit error:', err);
            alert('Failed to submit quiz.');
            submitQuizBtn.disabled = false;
            submitQuizBtn.textContent = 'Submit Answers';
        }
    });

    // ── Show Results ──
    function showResults(data) {
        const pct = data.percentage;
        const grade = pct >= 80 ? 'great' : pct >= 50 ? 'ok' : 'poor';

        let levelChangeHTML = '';
        if (data.levelChanged) {
            levelChangeHTML = `<div class="level-change">
                <i class="fas fa-arrow-up"></i>
                <span>Level changed: <strong>${data.levelBefore}</strong> → <strong>${data.levelAfter}</strong></span>
            </div>`;
        }

        let improvementsHTML = '';
        if (data.improvements && data.improvements.length > 0) {
            improvementsHTML = `<div class="results-improvements"><h4>Suggestions for Improvement</h4>
                ${data.improvements.map(imp => `<div class="improvement-item"><i class="fas fa-lightbulb"></i><span>${imp}</span></div>`).join('')}
            </div>`;
        }

        let questionsHTML = '';
        if (data.questions) {
            questionsHTML = `<div class="results-questions"><h4>Question Review</h4>
                ${data.questions.map((q, i) => `<div class="rq-item ${q.isCorrect ? 'correct' : 'wrong'}">
                    <div class="rq-q">${i + 1}. ${q.question}</div>
                    <div class="rq-a">${q.isCorrect ? '✅ Correct' : `❌ Your answer: ${q.userAnswer} → Correct: ${q.correctAnswer}`}</div>
                    ${!q.isCorrect && q.explanation ? `<div class="rq-a" style="color:var(--text-main);margin-top:4px">${q.explanation}</div>` : ''}
                </div>`).join('')}
            </div>`;
        }

        resultsBody.innerHTML = `
            <div class="results-score-card">
                <div class="results-score-circle ${grade}">${pct}%</div>
                <div class="results-score-label">${data.score} / ${data.totalQuestions} correct</div>
            </div>
            ${levelChangeHTML}
            ${data.summary ? `<div class="results-summary">${data.summary}</div>` : ''}
            ${improvementsHTML}
            ${questionsHTML}`;

        resultsModal.classList.remove('hidden');
    }

    closeResults.addEventListener('click', () => resultsModal.classList.add('hidden'));
    resultsDoneBtn.addEventListener('click', () => resultsModal.classList.add('hidden'));

    // ── Improvement Suggestion ──
    if (suggestImprovementBtn) {
        suggestImprovementBtn.addEventListener('click', async () => {
            suggestImprovementBtn.disabled = true;
            suggestImprovementBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Analyzing...';
            try {
                const res = await fetch('/api/improvement', { headers: headers() });
                const data = await res.json();
                if (data.error) throw new Error(data.error);

                improvementBody.innerHTML = `
                    <div style="margin-bottom: 20px;">
                        <h4 style="color: var(--primary, #3b82f6); margin-bottom: 10px;">What to Improve</h4>
                        <p style="line-height: 1.5;">${data.whatToImprove}</p>
                    </div>
                    <div style="margin-bottom: 20px;">
                        <h4 style="color: var(--primary, #3b82f6); margin-bottom: 10px;">How to Improve</h4>
                        <ul style="list-style-type: disc; margin-left: 20px; line-height: 1.6;">
                            ${data.howToImprove.map(step => `<li style="margin-bottom: 5px;">${step}</li>`).join('')}
                        </ul>
                    </div>
                    <div style="padding: 15px; background: rgba(59,130,246,0.1); border-radius: 8px; color: var(--primary, #3b82f6);">
                        <strong><i class="fas fa-star"></i></strong> ${data.encouragement}
                    </div>
                `;
                improvementModal.classList.remove('hidden');
            } catch (err) {
                console.error('Improvement error:', err);
                alert('Failed to get improvement suggestion. Please try again.');
            } finally {
                suggestImprovementBtn.disabled = false;
                suggestImprovementBtn.innerHTML = '<i class="fas fa-lightbulb"></i> Suggest Improvement';
            }
        });
    }

    if (closeImprovement) closeImprovement.addEventListener('click', () => improvementModal.classList.add('hidden'));
    if (improvementDoneBtn) improvementDoneBtn.addEventListener('click', () => improvementModal.classList.add('hidden'));

    // ── Practice Conversation ──
    if (startPracticeBtn) {
        startPracticeBtn.addEventListener('click', () => {
            practiceMode = true;
            practiceMessages = [];
            startPracticeBtn.classList.add('hidden');
            endPracticeBtn.classList.remove('hidden');
            
            chatMessages.innerHTML = `
                <div class="message model">
                    <div class="message-content">
                        <strong>🎯 Practice Mode Started!</strong><br>
                        Let's have a conversation. Just reply normally. When you are done, click "End Practice" at the top to get your detailed analysis!
                    </div>
                </div>
            `;
        });
    }

    if (endPracticeBtn) {
        endPracticeBtn.addEventListener('click', async () => {
            if (practiceMessages.length === 0) {
                alert("You didn't send any messages to analyze!");
                practiceMode = false;
                startPracticeBtn.classList.remove('hidden');
                endPracticeBtn.classList.add('hidden');
                fetchData();
                return;
            }

            endPracticeBtn.disabled = true;
            endPracticeBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Analyzing...';
            
            try {
                const res = await fetch('/api/practice/analyze', {
                    method: 'POST',
                    headers: headers(),
                    body: JSON.stringify({ messages: practiceMessages })
                });
                const data = await res.json();
                if (data.error) throw new Error(data.error);

                practiceAnalysisBody.innerHTML = `
                    <div style="text-align: center; margin-bottom: 20px;">
                        <div style="font-size: 2rem; font-weight: bold; color: var(--primary, #3b82f6);">${data.rating}</div>
                        <div style="color: var(--text-muted, #64748b);">Overall Score</div>
                    </div>
                    <div style="margin-bottom: 20px;">
                        <h4 style="color: var(--primary, #3b82f6); margin-bottom: 10px;">Detailed Analysis</h4>
                        <p style="line-height: 1.5;">${data.analysis}</p>
                    </div>
                    <div style="margin-bottom: 20px;">
                        <h4 style="color: var(--primary, #3b82f6); margin-bottom: 10px;">Areas to Improve</h4>
                        <ul style="list-style-type: disc; margin-left: 20px; line-height: 1.6;">
                            ${data.improvements.map(step => `<li style="margin-bottom: 5px;">${step}</li>`).join('')}
                        </ul>
                    </div>
                `;
                practiceAnalysisModal.classList.remove('hidden');
                
                practiceMode = false;
                startPracticeBtn.classList.remove('hidden');
                endPracticeBtn.classList.add('hidden');
                endPracticeBtn.disabled = false;
                endPracticeBtn.innerHTML = '<i class="fas fa-stop-circle"></i> End Practice';
                
                fetchData(); // Reload normal chat
            } catch (err) {
                console.error('Practice error:', err);
                alert('Failed to analyze practice conversation. Please try again.');
                endPracticeBtn.disabled = false;
                endPracticeBtn.innerHTML = '<i class="fas fa-stop-circle"></i> End Practice';
            }
        });
    }

    if (closePracticeAnalysis) closePracticeAnalysis.addEventListener('click', () => practiceAnalysisModal.classList.add('hidden'));
    if (practiceAnalysisDoneBtn) practiceAnalysisDoneBtn.addEventListener('click', () => practiceAnalysisModal.classList.add('hidden'));
});

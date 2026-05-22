// ── 상수 ──────────────────────────────────────────────
const SITUATIONS = [
  { id: "email",       label: "📧 이메일", color: "#2563eb" },
  { id: "meeting",     label: "🗣️ 회의",   color: "#059669" },
  { id: "report",      label: "📊 보고",   color: "#d97706" },
  { id: "negotiation", label: "🤝 협상",   color: "#7c3aed" },
];

const SYSTEM_PROMPT = `You are a business English tutor for Korean professionals.
Generate a daily business English lesson in JSON format with EXACTLY this structure:

{
  "topic": "topic name in Korean (e.g. 회의 시작하기)",
  "situation": "brief situation description in Korean",
  "sentences": [
    {
      "english": "English sentence",
      "korean": "Korean translation",
      "tip": "short usage tip in Korean (1 sentence)"
    }
  ],
  "quiz": [
    {
      "question": "Korean sentence to translate",
      "answer": "Correct English sentence",
      "choices": ["correct answer", "wrong answer 1", "wrong answer 2", "wrong answer 3"]
    }
  ]
}

Rules:
- Generate exactly 4 sentences and 3 quiz questions
- Quiz choices must include the correct answer shuffled among 3 wrong answers
- Keep sentences practical and commonly used in Korean business settings
- Wrong answers should be plausible but clearly incorrect
- Respond ONLY with valid JSON, no markdown, no explanation`;

// ── 상태 ──────────────────────────────────────────────
let state = {
  situation: "email",
  lesson:    null,
  loading:   false,
  error:     null,
  phase:     "learn",   // learn | quiz | result
  currentQ:  0,
  selected:  null,
  answers:   [],
  revealed:  [],
};

// ── 유틸 ──────────────────────────────────────────────
function shuffle(arr) {
  return [...arr].sort(() => Math.random() - 0.5);
}

function sitColor() {
  return SITUATIONS.find(s => s.id === state.situation)?.color || "#2563eb";
}

function hexWithAlpha(hex, alpha) {
  // alpha: 0~1 float → append 2-digit hex
  const a = Math.round(alpha * 255).toString(16).padStart(2, "0");
  return hex + a;
}

// ── API 호출 ──────────────────────────────────────────
async function fetchLesson(sit) {
  state = { ...state, situation: sit, lesson: null, loading: true,
            error: null, phase: "learn", currentQ: 0,
            selected: null, answers: [], revealed: [] };
  render();

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": API_KEY,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1000,
        system: SYSTEM_PROMPT,
        messages: [{
          role: "user",
          content: `Generate a business English lesson for situation: ${sit}. Today's date: ${new Date().toLocaleDateString("ko-KR")}`,
        }],
      }),
    });

    const data = await res.json();
    const text  = (data.content || []).map(c => c.text || "").join("");
    const clean = text.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(clean);
    parsed.quiz = parsed.quiz.map(q => ({ ...q, shuffled: shuffle(q.choices) }));

    state = { ...state, lesson: parsed, loading: false };
  } catch (e) {
    state = { ...state, loading: false, error: "문장을 불러오는 데 실패했습니다. 다시 시도해 주세요." };
  }
  render();
}

// ── 이벤트 핸들러 ─────────────────────────────────────
function handleSituationChange(sit) {
  fetchLesson(sit);
}

function startQuiz() {
  state = { ...state, phase: "quiz", currentQ: 0, answers: [], selected: null };
  render();
}

function handleAnswer(choice) {
  if (state.selected !== null) return;
  const q         = state.lesson.quiz[state.currentQ];
  const isCorrect = choice === q.answer;
  state = {
    ...state,
    selected: choice,
    answers: [...state.answers, { isCorrect, selected: choice, answer: q.answer }],
  };
  render();
}

function handleNext() {
  if (state.currentQ + 1 >= state.lesson.quiz.length) {
    state = { ...state, phase: "result" };
  } else {
    state = { ...state, currentQ: state.currentQ + 1, selected: null };
  }
  render();
}

function revealKorean(idx) {
  state = { ...state, revealed: [...state.revealed, idx] };
  render();
}

function resetToLearn() {
  state = { ...state, phase: "learn", answers: [], currentQ: 0, revealed: [] };
  render();
}

// ── 렌더링 ────────────────────────────────────────────
function render() {
  renderHeader();
  renderTabs();
  renderMain();
}

function renderHeader() {
  document.getElementById("header-date").textContent =
    new Date().toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
}

function renderTabs() {
  const container = document.getElementById("situation-tabs");
  container.innerHTML = "";
  const color = sitColor();

  SITUATIONS.forEach(s => {
    const btn = document.createElement("button");
    btn.className = "tab-btn" + (s.id === state.situation ? " active" : "");
    btn.textContent = s.label;
    if (s.id === state.situation) {
      btn.style.borderColor = s.color;
      btn.style.background  = hexWithAlpha(s.color, 0.094);
      btn.style.color       = s.color;
    }
    btn.addEventListener("click", () => handleSituationChange(s.id));
    container.appendChild(btn);
  });
}

function renderMain() {
  const main = document.getElementById("main");
  main.innerHTML = "";

  if (state.loading) { main.appendChild(buildLoading()); return; }
  if (state.error)   { main.appendChild(buildError());   return; }
  if (!state.lesson) return;

  if (state.phase === "learn")  main.appendChild(buildLearn());
  if (state.phase === "quiz")   main.appendChild(buildQuiz());
  if (state.phase === "result") main.appendChild(buildResult());
}

// ── 빌더: Loading ─────────────────────────────────────
function buildLoading() {
  const wrap = el("div", { id: "loading" });
  const spinner = el("div", { className: "spinner" });
  spinner.style.borderTopColor = sitColor();
  wrap.appendChild(spinner);
  wrap.appendChild(elText("div", "문장 생성 중...", { className: "loading-text" }));
  return wrap;
}

// ── 빌더: Error ───────────────────────────────────────
function buildError() {
  const box = el("div", { id: "error-box" });
  box.appendChild(elText("div", state.error, { className: "error-msg" }));
  const btn = elText("button", "다시 시도", { className: "btn-primary" });
  btn.style.background = sitColor();
  btn.style.width = "auto";
  btn.style.padding = "10px 24px";
  btn.addEventListener("click", () => fetchLesson(state.situation));
  box.appendChild(btn);
  return box;
}

// ── 빌더: Learn Phase ────────────────────────────────
function buildLearn() {
  const wrap = el("div");
  const color = sitColor();

  // Topic row
  const topicRow = el("div", { className: "topic-row" });
  const badge = elText("div", state.lesson.topic, { className: "topic-badge" });
  badge.style.background = hexWithAlpha(color, 0.125);
  badge.style.color = color;
  topicRow.appendChild(badge);
  topicRow.appendChild(elText("div", state.lesson.situation, { className: "situation-desc" }));
  wrap.appendChild(topicRow);

  // Sentences
  state.lesson.sentences.forEach((s, i) => {
    const card   = el("div", { className: "sentence-card" });
    const inner  = el("div", { className: "sentence-inner" });

    const num    = elText("div", String(i + 1), { className: "sentence-num" });
    num.style.background = hexWithAlpha(color, 0.125);
    num.style.color      = color;

    const body   = el("div", { className: "sentence-body" });
    body.appendChild(elText("div", s.english, { className: "sentence-english" }));

    if (!state.revealed.includes(i)) {
      const revBtn = elText("button", "한국어 보기 👁", { className: "reveal-btn" });
      revBtn.addEventListener("click", () => revealKorean(i));
      body.appendChild(revBtn);
    } else {
      body.appendChild(elText("div", s.korean, { className: "sentence-korean" }));
    }

    const tipBox  = el("div", { className: "tip-box" });
    const tipLbl  = elText("span", "TIP", { className: "tip-label" });
    tipLbl.style.color = color;
    tipBox.appendChild(tipLbl);
    tipBox.appendChild(elText("span", s.tip, { className: "tip-text" }));
    body.appendChild(tipBox);

    inner.appendChild(num);
    inner.appendChild(body);
    card.appendChild(inner);
    wrap.appendChild(card);
  });

  // Buttons
  const quizBtn = elText("button", "퀴즈 풀기 →", { className: "btn-primary" });
  quizBtn.style.background   = color;
  quizBtn.style.boxShadow    = `0 4px 20px ${hexWithAlpha(color, 0.25)}`;
  quizBtn.addEventListener("click", startQuiz);

  const newBtn = elText("button", "🔄 새 문장 받기", { className: "btn-secondary" });
  newBtn.addEventListener("click", () => fetchLesson(state.situation));

  wrap.appendChild(quizBtn);
  wrap.appendChild(newBtn);
  return wrap;
}

// ── 빌더: Quiz Phase ─────────────────────────────────
function buildQuiz() {
  const wrap  = el("div");
  const color = sitColor();
  const q     = state.lesson.quiz[state.currentQ];
  const total = state.lesson.quiz.length;
  const pct   = Math.round((state.currentQ / total) * 100);

  // Progress
  const progWrap = el("div");
  const progRow  = el("div", { className: "progress-row" });
  progRow.appendChild(elText("div", `문제 ${state.currentQ + 1} / ${total}`, { className: "progress-label" }));
  const progPct = elText("div", `${pct}%`, { className: "progress-pct" });
  progPct.style.color = color;
  progRow.appendChild(progPct);
  progWrap.appendChild(progRow);

  const track = el("div", { className: "progress-track" });
  const bar   = el("div", { className: "progress-bar" });
  bar.style.width      = `${pct}%`;
  bar.style.background = color;
  track.appendChild(bar);
  progWrap.appendChild(track);
  wrap.appendChild(progWrap);

  // Question card
  const qCard = el("div", { className: "question-card" });
  qCard.appendChild(elText("div", "영어로 옮기세요", { className: "question-hint" }));
  qCard.appendChild(elText("div", q.question, { className: "question-text" }));
  wrap.appendChild(qCard);

  // Choices
  q.shuffled.forEach((choice, i) => {
    const isCorrect  = choice === q.answer;
    const isSelected = state.selected === choice;

    const btn = el("button", { className: "choice-btn" });

    if (state.selected !== null) {
      if (isCorrect) {
        btn.style.background   = hexWithAlpha(color, 0.125);
        btn.style.borderColor  = color;
        btn.style.color        = color;
        btn.style.borderWidth  = "1.5px";
        btn.style.fontWeight   = "700";
      } else if (isSelected) {
        btn.classList.add("wrong");
      } else {
        btn.classList.add("dimmed");
      }
      btn.style.cursor = "default";
    }

    const alpha = elText("span", ["A","B","C","D"][i], { className: "choice-alpha" });
    btn.appendChild(alpha);
    btn.appendChild(document.createTextNode(choice));
    btn.addEventListener("click", () => handleAnswer(choice));
    wrap.appendChild(btn);
  });

  // Feedback + Next
  if (state.selected !== null) {
    const last      = state.answers[state.answers.length - 1];
    const feedback  = el("div", { className: `feedback-box ${last.isCorrect ? "correct" : "wrong"}` });
    if (last.isCorrect) {
      feedback.style.background   = hexWithAlpha(color, 0.082);
      feedback.style.borderColor  = hexWithAlpha(color, 0.25);
      feedback.style.color        = color;
      feedback.textContent        = "✓ 정답입니다!";
    } else {
      feedback.textContent = `✗ 오답 — 정답: ${q.answer}`;
    }

    const nextBtn = elText("button", state.currentQ + 1 >= total ? "결과 보기" : "다음 문제 →",
      { className: "btn-next" });
    nextBtn.style.background = color;
    nextBtn.addEventListener("click", handleNext);

    const fbWrap = el("div");
    fbWrap.style.marginTop = "16px";
    fbWrap.appendChild(feedback);
    fbWrap.appendChild(nextBtn);
    wrap.appendChild(fbWrap);
  }

  return wrap;
}

// ── 빌더: Result Phase ───────────────────────────────
function buildResult() {
  const wrap  = el("div");
  const color = sitColor();
  const score = state.answers.filter(a => a.isCorrect).length;
  const total = state.lesson.quiz.length;

  const card = el("div", { className: "result-card" });
  const emoji = score === total ? "🎯" : score >= total / 2 ? "✨" : "💪";
  card.appendChild(elText("div", emoji,          { className: "result-emoji" }));
  const scoreEl = elText("div", `${score} / ${total}`, { className: "result-score" });
  scoreEl.style.color = color;
  card.appendChild(scoreEl);

  const msg = score === total
    ? "완벽합니다! 오늘 학습 완료 🎉"
    : score >= total / 2
    ? "좋습니다! 조금만 더 연습해 보세요"
    : "오늘 문장을 다시 복습해 보세요";
  card.appendChild(elText("div", msg, { className: "result-msg" }));
  wrap.appendChild(card);

  // Review
  state.answers.forEach((a, i) => {
    const item = el("div", { className: "review-item" });
    item.style.border = `1px solid ${a.isCorrect ? "#1e3a1e" : "#3a1e1e"}`;

    const icon = elText("div", a.isCorrect ? "✓" : "✗",
      { className: `review-icon ${a.isCorrect ? "correct" : "wrong"}` });
    item.appendChild(icon);

    const body = el("div");
    body.appendChild(elText("div", `Q${i + 1}`, { className: "review-qnum" }));
    body.appendChild(elText("div", a.answer,    { className: "review-answer" }));
    if (!a.isCorrect) {
      body.appendChild(elText("div", `내 답: ${a.selected}`, { className: "review-mine" }));
    }
    item.appendChild(body);
    wrap.appendChild(item);
  });

  // Buttons
  const reLearn = elText("button", "← 다시 학습하기", { className: "btn-outline" });
  reLearn.style.border = `1.5px solid ${color}`;
  reLearn.style.color  = color;
  reLearn.addEventListener("click", resetToLearn);

  const newBtn = elText("button", "새 문장 받기 →", { className: "btn-primary" });
  newBtn.style.background = color;
  newBtn.addEventListener("click", () => fetchLesson(state.situation));

  wrap.appendChild(reLearn);
  wrap.appendChild(newBtn);
  return wrap;
}

// ── DOM 헬퍼 ─────────────────────────────────────────
function el(tag, attrs = {}) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === "className") node.className = v;
    else node.setAttribute(k, v);
  });
  return node;
}

function elText(tag, text, attrs = {}) {
  const node = el(tag, attrs);
  node.textContent = text;
  return node;
}

// ── 초기화 ────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  fetchLesson(state.situation);
});

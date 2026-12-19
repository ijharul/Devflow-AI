import { useState, useRef, useEffect } from 'react';
import apiClient from '../api/apiClient';
import { useToast } from '../context/ToastContext';
import { sanitizeFilename, downloadTextFile } from '../utils/download';
import { toDisplayText, toStringList } from '../utils/displayText';
import PageHeader from '../components/common/PageHeader';
import SafeMarkdown from '../components/common/SafeMarkdown';
import ErrorMessage from '../components/common/ErrorMessage';
import {
  GraduationCap,
  Send,
  RotateCcw,
  Trophy,
  Target,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  CheckCircle,
  XCircle,
  AlertCircle,
  Lightbulb,
  Star,
  Download,
  ListChecks,
} from 'lucide-react';

const MAX_ANSWER_LENGTH = 5000;
const QUESTION_COUNTS = [3, 5, 7];

const TOPICS = [
  { key: 'System Design', label: 'System Design', color: 'var(--accent)', bg: 'var(--accent-soft)', border: 'var(--accent-border)' },
  { key: 'JavaScript', label: 'JavaScript', color: 'var(--yellow)', bg: 'var(--yellow-soft)', border: 'color-mix(in srgb, var(--yellow) 32%, transparent)' },
  { key: 'React', label: 'React', color: 'var(--blue)', bg: 'var(--blue-soft)', border: 'color-mix(in srgb, var(--blue) 32%, transparent)' },
  { key: 'Node.js', label: 'Node.js', color: 'var(--green)', bg: 'var(--green-soft)', border: 'color-mix(in srgb, var(--green) 32%, transparent)' },
  { key: 'DevOps & Docker', label: 'DevOps', color: 'var(--teal)', bg: 'var(--teal-soft)', border: 'color-mix(in srgb, var(--teal) 32%, transparent)' },
  { key: 'Data Structures & Algorithms', label: 'DSA', color: 'var(--accent)', bg: 'var(--accent-soft)', border: 'var(--accent-border)' },
  { key: 'Databases & SQL', label: 'Databases', color: 'var(--blue)', bg: 'var(--blue-soft)', border: 'color-mix(in srgb, var(--blue) 32%, transparent)' },
  { key: 'TypeScript', label: 'TypeScript', color: 'var(--teal)', bg: 'var(--teal-soft)', border: 'color-mix(in srgb, var(--teal) 32%, transparent)' },
  { key: 'Python', label: 'Python', color: 'var(--green)', bg: 'var(--green-soft)', border: 'color-mix(in srgb, var(--green) 32%, transparent)' },
  { key: 'Security & Auth', label: 'Security', color: 'var(--red)', bg: 'var(--red-soft)', border: 'color-mix(in srgb, var(--red) 32%, transparent)' },
];

const LEVELS = [
  { key: 'Junior', label: 'Junior', desc: '0–2 years experience', color: 'var(--green)', bg: 'var(--green-soft)', border: 'color-mix(in srgb, var(--green) 32%, transparent)' },
  { key: 'Mid-level', label: 'Mid-level', desc: '2–5 years experience', color: 'var(--yellow)', bg: 'var(--yellow-soft)', border: 'color-mix(in srgb, var(--yellow) 32%, transparent)' },
  { key: 'Senior', label: 'Senior', desc: '5+ years experience', color: 'var(--red)', bg: 'var(--red-soft)', border: 'color-mix(in srgb, var(--red) 32%, transparent)' },
];

const GRADE_CONFIG = {
  Excellent: { color: 'var(--green)', bg: 'var(--green-soft)', icon: Trophy },
  Good: { color: 'var(--blue)', bg: 'var(--blue-soft)', icon: Star },
  Satisfactory: { color: 'var(--yellow)', bg: 'var(--yellow-soft)', icon: CheckCircle },
  'Needs Improvement': { color: 'var(--accent)', bg: 'var(--accent-soft)', icon: AlertCircle },
  Poor: { color: 'var(--red)', bg: 'var(--red-soft)', icon: XCircle },
};

const DEFAULT_GRADE_CONFIG = { color: 'var(--text-2)', bg: 'var(--bg-muted)', icon: CheckCircle };

const GRADE_LOOKUP = Object.fromEntries(
  Object.entries(GRADE_CONFIG).map(([key, cfg]) => [key.toLowerCase(), cfg])
);

const getGradeConfig = (grade) => {
  const normalized = toDisplayText(grade).trim().toLowerCase();
  if (!normalized) return DEFAULT_GRADE_CONFIG;
  return GRADE_LOOKUP[normalized] || DEFAULT_GRADE_CONFIG;
};

const getScoreColor = (score) => {
  if (score >= 8) return 'var(--green)';
  if (score >= 6) return 'var(--blue)';
  if (score >= 4) return 'var(--yellow)';
  return 'var(--red)';
};

const parseScore = (raw) => {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  return Math.min(10, Math.max(0, num));
};

const getLocalDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const normalizeQuestion = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (typeof raw.question !== 'string' || !raw.question.trim()) return null;
  return {
    question: raw.question.trim(),
    questionType: toDisplayText(raw.questionType),
    difficulty: toDisplayText(raw.difficulty),
    hints: toStringList(raw.hints),
    keyPoints: toStringList(raw.keyPoints),
  };
};

const normalizeEvaluation = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return {
    score: parseScore(raw.score),
    grade: toDisplayText(raw.grade),
    feedback: toDisplayText(raw.feedback),
    strengths: toStringList(raw.strengths),
    improvements: toStringList(raw.improvements),
    modelAnswer: toDisplayText(raw.modelAnswer),
    followUpQuestion: toDisplayText(raw.followUpQuestion),
  };
};

const ScoreBar = ({ score, label = 'Score' }) => {
  const safeScore = parseScore(score);
  if (safeScore === null) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div
          aria-label={`${label}: not scored`}
          style={{
            flex: 1,
            height: 8,
            background: 'var(--bg-muted)',
            border: '1px solid var(--border-sub)',
            borderRadius: 99,
          }}
        />
        <span
          style={{
            fontSize: '0.8rem',
            fontWeight: 600,
            fontFamily: 'var(--font-mono)',
            color: 'var(--text-3)',
            flexShrink: 0,
            minWidth: '2.75rem',
            textAlign: 'right',
          }}
        >
          N/A
        </span>
      </div>
    );
  }
  const color = getScoreColor(safeScore);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={safeScore}
        aria-valuemin={0}
        aria-valuemax={10}
        style={{
          flex: 1,
          height: 8,
          background: 'var(--bg-muted)',
          border: '1px solid var(--border-sub)',
          borderRadius: 99,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${safeScore * 10}%`,
            borderRadius: 99,
            background: color,
            transition: 'width 0.35s ease',
          }}
        />
      </div>
      <span
        style={{
          fontSize: '0.85rem',
          fontWeight: 700,
          fontFamily: 'var(--font-mono)',
          color,
          flexShrink: 0,
          minWidth: '2.75rem',
          textAlign: 'right',
        }}
      >
        {safeScore}/10
      </span>
    </div>
  );
};

const buildMarkdownReport = ({ topic, level, avgScore, scoredCount, evaluations }) => {
  const avgLabel =
    avgScore === null
      ? 'N/A'
      : scoredCount < evaluations.length
        ? `${avgScore}/10 (${scoredCount} of ${evaluations.length} scored)`
        : `${avgScore}/10`;
  const lines = [
    `# ${topic} Interview Report`,
    '',
    `- **Level:** ${level}`,
    `- **Questions Completed:** ${evaluations.length}`,
    `- **Average Score:** ${avgLabel}`,
    `- **Date:** ${getLocalDateString()}`,
    '',
    '---',
    '',
  ];

  evaluations.forEach((ev, idx) => {
    const qText = toDisplayText(ev.question) || 'Untitled question';
    const qType = toDisplayText(ev.questionType);
    const diff = toDisplayText(ev.difficulty);
    const gradeText = toDisplayText(ev.grade);
    const scoreVal = parseScore(ev.score);
    const feedbackText = toDisplayText(ev.feedback);
    const modelAnswerText = toDisplayText(ev.modelAnswer);
    const strengths = toStringList(ev.strengths);
    const improvements = toStringList(ev.improvements);
    const keyPoints = toStringList(ev.keyPoints);

    lines.push(`## Question ${idx + 1}: ${qText}`);
    const meta = [];
    if (qType) meta.push(`Type: ${qType}`);
    if (diff) meta.push(`Difficulty: ${diff}`);
    if (scoreVal !== null) {
      meta.push(`Score: ${scoreVal}/10 (${gradeText || 'Graded'})`);
    } else {
      meta.push(`Score: N/A (${gradeText || 'Not graded'})`);
    }
    lines.push(`*${meta.join(' · ')}*`);
    lines.push('');

    if (ev.userAnswer) {
      lines.push('### Your Answer', '', ev.userAnswer, '');
    }
    if (feedbackText) {
      lines.push('### Feedback', '', feedbackText, '');
    }
    if (strengths.length > 0) {
      lines.push('### Strengths', '');
      strengths.forEach((s) => lines.push(`- ${s}`));
      lines.push('');
    }
    if (improvements.length > 0) {
      lines.push('### Areas to Improve', '');
      improvements.forEach((imp) => lines.push(`- ${imp}`));
      lines.push('');
    }
    if (keyPoints.length > 0) {
      lines.push('### Key Points', '');
      keyPoints.forEach((kp) => lines.push(`- ${kp}`));
      lines.push('');
    }
    if (modelAnswerText) {
      lines.push('### Model Answer', '', modelAnswerText, '');
    }
    lines.push('---', '');
  });

  return lines.join('\n');
};

export default function InterviewMode() {
  const toast = useToast();
  const [phase, setPhase] = useState('setup'); // setup | interview | complete
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState('');
  const [totalQ, setTotalQ] = useState(5);
  const [askFollowUps, setAskFollowUps] = useState(false);
  const [questionNum, setQuestionNum] = useState(0);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [answer, setAnswer] = useState('');
  const [evaluation, setEvaluation] = useState(null);
  const [evaluations, setEvaluations] = useState([]);
  const [previousQuestions, setPreviousQuestions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showHints, setShowHints] = useState(false);
  const [showKeyPoints, setShowKeyPoints] = useState(false);
  const [showModelAnswer, setShowModelAnswer] = useState(false);
  const [expandedCards, setExpandedCards] = useState({});

  const answerRef = useRef(null);
  const focusTimerRef = useRef(null);
  const requestSeqRef = useRef(0);
  const abortRef = useRef(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    return () => {
      requestSeqRef.current += 1;
      inFlightRef.current = false;
      abortRef.current?.abort();
      if (focusTimerRef.current) {
        clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    };
  }, []);

  const validScores = evaluations
    .map((ev) => parseScore(ev.score))
    .filter((s) => s !== null);
  const hasScores = validScores.length > 0;
  const avgScore = hasScores
    ? Math.round((validScores.reduce((sum, s) => sum + s, 0) / validScores.length) * 10) / 10
    : null;

  const scheduleFocusAnswer = () => {
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => {
      answerRef.current?.focus();
    }, 80);
  };

  const resetQuestionToggles = () => {
    setShowHints(false);
    setShowKeyPoints(false);
    setShowModelAnswer(false);
  };

  const isAbortError = (err) =>
    err?.name === 'AbortError' || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED';

  const startInterview = async () => {
    if (!topic || !level || loading || inFlightRef.current) return;
    const seq = ++requestSeqRef.current;
    inFlightRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post(
        '/interview/question',
        {
          topic,
          level,
          previousQuestions: [],
        },
        { signal: controller.signal }
      );
      if (seq !== requestSeqRef.current) return;

      const nextQ = normalizeQuestion(data?.data);
      if (!nextQ) {
        throw new Error('Received an incomplete question from the server. Please try again.');
      }

      setCurrentQuestion(nextQ);
      setQuestionNum(1);
      setAnswer('');
      setEvaluation(null);
      setEvaluations([]);
      setPreviousQuestions([nextQ.question]);
      setExpandedCards({});
      resetQuestionToggles();
      setPhase('interview');
      scheduleFocusAnswer();
    } catch (err) {
      if (isAbortError(err)) return;
      if (seq !== requestSeqRef.current) return;
      setError(err?.message || 'Failed to load question. Please try again.');
    } finally {
      if (seq === requestSeqRef.current) {
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  };

  const submitAnswer = async () => {
    const trimmed = answer.trim();
    if (!trimmed || loading || inFlightRef.current || !currentQuestion) return;
    const seq = ++requestSeqRef.current;
    inFlightRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post(
        '/interview/evaluate',
        {
          topic,
          level,
          question: currentQuestion.question,
          answer: trimmed,
        },
        { signal: controller.signal }
      );
      if (seq !== requestSeqRef.current) return;

      const evalData = normalizeEvaluation(data?.data);
      if (!evalData) {
        throw new Error('Evaluation returned an unexpected response. Please try again.');
      }

      const record = {
        ...evalData,
        id: `q-${questionNum}-${Date.now()}`,
        question: currentQuestion.question,
        questionType: currentQuestion.questionType,
        difficulty: currentQuestion.difficulty,
        keyPoints: currentQuestion.keyPoints,
        userAnswer: trimmed,
      };
      setEvaluation(evalData);
      setEvaluations((prev) => [...prev, record]);
    } catch (err) {
      if (isAbortError(err)) return;
      if (seq !== requestSeqRef.current) return;
      setError(err?.message || 'Evaluation failed. Please try again.');
    } finally {
      if (seq === requestSeqRef.current) {
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  };

  const nextQuestion = async () => {
    if (loading || inFlightRef.current) return;
    if (questionNum >= totalQ) {
      setError('');
      setPhase('complete');
      return;
    }

    const seq = ++requestSeqRef.current;
    inFlightRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError('');
    try {
      const followUp = toDisplayText(evaluation?.followUpQuestion);
      const canUseFollowUp =
        askFollowUps &&
        followUp.length > 0 &&
        !previousQuestions.includes(followUp);

      let nextQ;
      if (canUseFollowUp) {
        nextQ = {
          question: followUp,
          questionType: 'follow-up',
          difficulty: level,
          hints: [],
          keyPoints: [],
        };
      } else {
        const truncatedPrevious = previousQuestions
          .map((q) => String(q).slice(0, 1000))
          .slice(-50);
        const { data } = await apiClient.post(
          '/interview/question',
          {
            topic,
            level,
            previousQuestions: truncatedPrevious,
          },
          { signal: controller.signal }
        );
        if (seq !== requestSeqRef.current) return;
        nextQ = normalizeQuestion(data?.data);
        if (!nextQ) {
          throw new Error('Received an incomplete question from the server. Please try again.');
        }
      }

      if (seq !== requestSeqRef.current) return;
      // Only clear previous answer/evaluation once the next question succeeds.
      setCurrentQuestion(nextQ);
      setPreviousQuestions((prev) => [...prev, nextQ.question]);
      setQuestionNum((n) => n + 1);
      setAnswer('');
      setEvaluation(null);
      resetQuestionToggles();
      scheduleFocusAnswer();
    } catch (err) {
      if (isAbortError(err)) return;
      if (seq !== requestSeqRef.current) return;
      setError(err?.message || 'Failed to load next question. Please try again.');
    } finally {
      if (seq === requestSeqRef.current) {
        inFlightRef.current = false;
        setLoading(false);
      }
    }
  };

  const restart = () => {
    requestSeqRef.current += 1;
    inFlightRef.current = false;
    abortRef.current?.abort();
    abortRef.current = null;
    if (focusTimerRef.current) {
      clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    setLoading(false);
    setPhase('setup');
    setTopic('');
    setLevel('');
    setQuestionNum(0);
    setCurrentQuestion(null);
    setAnswer('');
    setEvaluation(null);
    setEvaluations([]);
    setPreviousQuestions([]);
    setExpandedCards({});
    resetQuestionToggles();
    setError('');
  };

  const handleExportMarkdown = () => {
    const md = buildMarkdownReport({
      topic,
      level,
      avgScore,
      scoredCount: validScores.length,
      evaluations,
    });
    const filename = `${sanitizeFilename(`interview-${topic}-${level}`)}.md`;
    downloadTextFile(md, filename, 'text/markdown');
    toast.success('Interview report exported as Markdown.');
  };

  const toggleExpandedCard = (id) => {
    setExpandedCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const hints = currentQuestion?.hints || [];
  const keyPoints = currentQuestion?.keyPoints || [];
  const gradeCfg = evaluation ? getGradeConfig(evaluation.grade) : null;
  const GradeIcon = gradeCfg?.icon;

  return (
    <div className="page" style={{ maxWidth: 1120, margin: '0 auto' }}>
      <PageHeader
        eyebrow="Practice"
        icon={GraduationCap}
        iconTone="yellow"
        title="Interview Prep"
        subtitle="Structured mock interview practice with rubric feedback."
        actions={
          phase !== 'setup' ? (
            <button type="button" onClick={restart} className="btn-secondary" style={{ minHeight: 36 }}>
              <RotateCcw size={14} aria-hidden="true" />
              Restart
            </button>
          ) : null
        }
      />

      {/* ─── SETUP PHASE ─── */}
      {phase === 'setup' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Topic */}
          <div className="section">
            <p style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.875rem' }}>
              Select Topic
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '0.5rem' }}>
              {TOPICS.map((t) => {
                const selected = topic === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setTopic(t.key)}
                    style={{
                      padding: '0.75rem 0.875rem',
                      borderRadius: 'var(--radius-sm, 8px)',
                      border: `1px solid ${selected ? t.border : 'var(--border)'}`,
                      background: selected ? t.bg : 'var(--bg-surface)',
                      color: selected ? t.color : 'var(--text-2)',
                      fontSize: '0.84rem',
                      fontWeight: selected ? 600 : 500,
                      fontFamily: 'inherit',
                      cursor: 'pointer',
                      textAlign: 'center',
                      minHeight: 44,
                      transition: 'var(--transition-sm)',
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Level */}
          <div className="section">
            <p style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.875rem' }}>
              Experience Level
            </p>
            <div className="grid-3" style={{ gap: '0.625rem' }}>
              {LEVELS.map((l) => {
                const selected = level === l.key;
                return (
                  <button
                    key={l.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setLevel(l.key)}
                    style={{
                      padding: '1rem',
                      borderRadius: 'var(--radius-sm, 8px)',
                      border: `1px solid ${selected ? l.border : 'var(--border)'}`,
                      background: selected ? l.bg : 'var(--bg-surface)',
                      cursor: 'pointer',
                      textAlign: 'center',
                      fontFamily: 'inherit',
                      transition: 'var(--transition-sm)',
                    }}
                  >
                    <p style={{ fontSize: '0.9rem', fontWeight: 700, color: selected ? l.color : 'var(--text-1)', marginBottom: '0.2rem' }}>
                      {l.label}
                    </p>
                    <p style={{ fontSize: '0.76rem', color: 'var(--text-3)' }}>{l.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Session settings */}
          <div className="section">
            <p style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.875rem' }}>
              Session Settings
            </p>
            <div className="grid-2" style={{ gap: '1rem', alignItems: 'center' }}>
              <div>
                <p style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-1)', marginBottom: '0.45rem' }}>
                  Question Count
                </p>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }} role="group" aria-label="Number of interview questions">
                  {QUESTION_COUNTS.map((count) => {
                    const selected = totalQ === count;
                    return (
                      <button
                        key={count}
                        type="button"
                        aria-pressed={selected}
                        className={`chip${selected ? ' active' : ''}`}
                        onClick={() => setTotalQ(count)}
                        style={{
                          minHeight: 38,
                          padding: '0 1rem',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                        }}
                      >
                        {count} questions
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  padding: '0.75rem 1rem',
                  borderRadius: 'var(--radius-sm, 8px)',
                  background: 'var(--bg-muted)',
                  border: '1px solid var(--border)',
                }}
              >
                <div>
                  <p id="followup-toggle-label" style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-1)' }}>
                    Ask follow-up questions
                  </p>
                  <p style={{ fontSize: '0.74rem', color: 'var(--text-3)', marginTop: '0.1rem' }}>
                    {askFollowUps
                      ? 'Probes deeper on your previous answer.'
                      : 'Generates fresh questions with hints and key points.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={askFollowUps}
                  aria-labelledby="followup-toggle-label"
                  onClick={() => setAskFollowUps((prev) => !prev)}
                  style={{
                    width: 44,
                    height: 24,
                    borderRadius: 99,
                    border: `1px solid ${askFollowUps ? 'var(--accent)' : 'var(--border-hi)'}`,
                    background: askFollowUps ? 'var(--accent)' : 'var(--bg-surface)',
                    padding: 2,
                    cursor: 'pointer',
                    flexShrink: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: askFollowUps ? 'flex-end' : 'flex-start',
                    transition: 'var(--transition-sm)',
                  }}
                >
                  <span
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      background: askFollowUps ? 'var(--accent-text)' : 'var(--text-3)',
                      display: 'block',
                    }}
                  />
                </button>
              </div>
            </div>
          </div>

          <ErrorMessage
            message={error}
            onRetry={topic && level ? startInterview : undefined}
            onDismiss={() => setError('')}
          />

          <button
            type="button"
            onClick={startInterview}
            disabled={loading || !topic || !level}
            className="btn-primary"
            style={{ width: '100%', minHeight: 46, fontSize: '0.9rem' }}
          >
            {loading ? (
              <>
                <span className="spinner spinner-sm" aria-hidden="true" />
                Loading question...
              </>
            ) : (
              <>
                <GraduationCap size={16} aria-hidden="true" />
                Start {totalQ}-Question Interview
                <ChevronRight size={16} aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      )}

      {/* ─── INTERVIEW PHASE ─── */}
      {phase === 'interview' && currentQuestion && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Progress */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div
              role="progressbar"
              aria-label="Interview progress"
              aria-valuenow={questionNum}
              aria-valuemin={0}
              aria-valuemax={totalQ}
              className="progress"
              style={{ flex: 1, minWidth: 120 }}
            >
              <div
                className="progress-bar"
                style={{ width: `${Math.min(100, (questionNum / totalQ) * 100)}%` }}
              />
            </div>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-2)', fontWeight: 700, fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
              Q{questionNum}/{totalQ}
            </span>
            <span className="badge" style={{ background: 'var(--accent-soft)', borderColor: 'var(--accent-border)', color: 'var(--accent)', flexShrink: 0 }}>
              {topic}
            </span>
            <span className="badge" style={{ background: 'var(--bg-muted)', borderColor: 'var(--border)', color: 'var(--text-2)', flexShrink: 0 }}>
              {level}
            </span>
          </div>

          {/* Question card */}
          <div className="section">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
              {currentQuestion.questionType && (
                <span className="badge" style={{ color: 'var(--accent)', background: 'var(--accent-soft)', borderColor: 'var(--accent-border)', textTransform: 'uppercase' }}>
                  {currentQuestion.questionType}
                </span>
              )}
              {currentQuestion.difficulty && (
                <span className="badge" style={{ color: 'var(--yellow)', background: 'var(--yellow-soft)', borderColor: 'color-mix(in srgb, var(--yellow) 30%, transparent)' }}>
                  Difficulty: {currentQuestion.difficulty}
                </span>
              )}
            </div>

            <p style={{ fontSize: '1.05rem', fontWeight: 600, color: 'var(--text-1)', lineHeight: 1.6 }}>
              {currentQuestion.question}
            </p>

            {(hints.length > 0 || keyPoints.length > 0) && (
              <div style={{ marginTop: '1.125rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {hints.length > 0 && (
                    <button
                      type="button"
                      className={`chip${showHints ? ' active' : ''}`}
                      aria-expanded={showHints}
                      onClick={() => setShowHints((prev) => !prev)}
                      style={{
                        minHeight: 34,
                        gap: '0.35rem',
                        color: showHints ? 'var(--yellow)' : 'var(--text-2)',
                        background: showHints ? 'var(--yellow-soft)' : 'var(--bg-surface)',
                        borderColor: showHints ? 'color-mix(in srgb, var(--yellow) 35%, transparent)' : 'var(--border)',
                      }}
                    >
                      <Lightbulb size={13} aria-hidden="true" />
                      {showHints ? 'Hide hints' : `Show hints (${hints.length})`}
                    </button>
                  )}
                  {keyPoints.length > 0 && (
                    <button
                      type="button"
                      className={`chip${showKeyPoints ? ' active' : ''}`}
                      aria-expanded={showKeyPoints}
                      onClick={() => setShowKeyPoints((prev) => !prev)}
                      style={{
                        minHeight: 34,
                        gap: '0.35rem',
                        color: showKeyPoints ? 'var(--blue)' : 'var(--text-2)',
                        background: showKeyPoints ? 'var(--blue-soft)' : 'var(--bg-surface)',
                        borderColor: showKeyPoints ? 'color-mix(in srgb, var(--blue) 35%, transparent)' : 'var(--border)',
                      }}
                    >
                      <ListChecks size={13} aria-hidden="true" />
                      {showKeyPoints ? 'Hide key points' : `Show key points (${keyPoints.length})`}
                    </button>
                  )}
                </div>

                {showHints && hints.length > 0 && (
                  <div
                    style={{
                      background: 'var(--yellow-soft)',
                      border: '1px solid color-mix(in srgb, var(--yellow) 28%, transparent)',
                      borderRadius: 'var(--radius-sm, 8px)',
                      padding: '0.875rem 1rem',
                    }}
                  >
                    <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--yellow)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.45rem' }}>
                      Hints
                    </p>
                    <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', listStyle: 'none', padding: 0, margin: 0 }}>
                      {hints.map((h, i) => (
                        <li key={`hint-${i}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                          <Lightbulb size={13} style={{ color: 'var(--yellow)', flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                          <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {showKeyPoints && keyPoints.length > 0 && (
                  <div
                    style={{
                      background: 'var(--blue-soft)',
                      border: '1px solid color-mix(in srgb, var(--blue) 28%, transparent)',
                      borderRadius: 'var(--radius-sm, 8px)',
                      padding: '0.875rem 1rem',
                    }}
                  >
                    <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.45rem' }}>
                      Key Points to Cover
                    </p>
                    <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', listStyle: 'none', padding: 0, margin: 0 }}>
                      {keyPoints.map((kp, i) => (
                        <li key={`kp-${i}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                          <Target size={13} style={{ color: 'var(--blue)', flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                          <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{kp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Answer area (before evaluation) */}
          {!evaluation && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label htmlFor="interview-answer" style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-2)' }}>
                    Your Answer
                  </label>
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontFamily: 'var(--font-mono)',
                      color:
                        answer.length >= MAX_ANSWER_LENGTH
                          ? 'var(--red)'
                          : answer.length >= 4500
                            ? 'var(--yellow)'
                            : 'var(--text-3)',
                    }}
                  >
                    {answer.length.toLocaleString()} / {MAX_ANSWER_LENGTH.toLocaleString()}
                  </span>
                </div>
                <textarea
                  ref={answerRef}
                  id="interview-answer"
                  className="input"
                  value={answer}
                  disabled={loading}
                  maxLength={MAX_ANSWER_LENGTH}
                  onChange={(e) => setAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      submitAnswer();
                    }
                  }}
                  placeholder="Outline your approach, trade-offs, bottlenecks, and edge cases... (Ctrl/Cmd+Enter to submit)"
                  rows={8}
                  style={{ minHeight: 180, lineHeight: 1.65 }}
                />
              </div>

              <ErrorMessage
                message={error}
                onRetry={answer.trim() ? submitAnswer : undefined}
                onDismiss={() => setError('')}
              />

              <button
                type="button"
                onClick={submitAnswer}
                disabled={loading || !answer.trim()}
                className="btn-primary"
                style={{ width: '100%', minHeight: 44 }}
              >
                {loading ? (
                  <>
                    <span className="spinner spinner-sm" aria-hidden="true" />
                    Evaluating answer...
                  </>
                ) : (
                  <>
                    <Send size={15} aria-hidden="true" />
                    Submit Answer
                  </>
                )}
              </button>
            </div>
          )}

          {/* Evaluation result */}
          {evaluation && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
              <div className="section">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', marginBottom: '0.875rem' }}>
                  {GradeIcon && <GradeIcon size={20} style={{ color: gradeCfg.color }} aria-hidden="true" />}
                  <span style={{ fontSize: '1rem', fontWeight: 700, color: gradeCfg?.color }}>
                    {evaluation.grade || 'Evaluated'}
                  </span>
                </div>
                <ScoreBar score={evaluation.score} label="Question score" />
                {evaluation.feedback && (
                  <div style={{ marginTop: '0.875rem' }}>
                    <SafeMarkdown content={evaluation.feedback} />
                  </div>
                )}
              </div>

              <div className="grid-2" style={{ gap: '0.875rem' }}>
                {Array.isArray(evaluation.strengths) && evaluation.strengths.length > 0 && (
                  <div
                    style={{
                      background: 'var(--green-soft)',
                      border: '1px solid color-mix(in srgb, var(--green) 28%, transparent)',
                      borderRadius: 'var(--radius, 12px)',
                      padding: '1rem',
                    }}
                  >
                    <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--green)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.625rem' }}>
                      Strengths
                    </p>
                    <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', listStyle: 'none', padding: 0, margin: 0 }}>
                      {evaluation.strengths.map((s, i) => (
                        <li key={`str-${i}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                          <CheckCircle size={13} style={{ color: 'var(--green)', flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                          <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{s}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {Array.isArray(evaluation.improvements) && evaluation.improvements.length > 0 && (
                  <div
                    style={{
                      background: 'var(--yellow-soft)',
                      border: '1px solid color-mix(in srgb, var(--yellow) 28%, transparent)',
                      borderRadius: 'var(--radius, 12px)',
                      padding: '1rem',
                    }}
                  >
                    <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--yellow)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.625rem' }}>
                      Improve On
                    </p>
                    <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', listStyle: 'none', padding: 0, margin: 0 }}>
                      {evaluation.improvements.map((imp, i) => (
                        <li key={`imp-${i}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                          <AlertCircle size={13} style={{ color: 'var(--yellow)', flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                          <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{imp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {keyPoints.length > 0 && (
                <div className="section" style={{ padding: '1rem 1.25rem' }}>
                  <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.5rem' }}>
                    Expected Key Points
                  </p>
                  <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', listStyle: 'none', padding: 0, margin: 0 }}>
                    {keyPoints.map((kp, i) => (
                      <li key={`ekp-${i}`} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                        <Target size={13} style={{ color: 'var(--blue)', flexShrink: 0, marginTop: 3 }} aria-hidden="true" />
                        <span style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.5 }}>{kp}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {evaluation.modelAnswer && (
                <div className="card" style={{ overflow: 'hidden' }}>
                  <button
                    type="button"
                    aria-expanded={showModelAnswer}
                    aria-controls="model-answer-panel"
                    onClick={() => setShowModelAnswer((prev) => !prev)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.625rem',
                      padding: '0.875rem 1.125rem',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontFamily: 'inherit',
                      color: 'var(--text-1)',
                    }}
                  >
                    <Target size={15} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                    <span style={{ fontSize: '0.875rem', fontWeight: 600, flex: 1 }}>Model Answer</span>
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-3)' }}>
                      {showModelAnswer ? 'Hide' : 'Show'}
                    </span>
                    {showModelAnswer ? (
                      <ChevronUp size={15} style={{ color: 'var(--text-3)' }} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={15} style={{ color: 'var(--text-3)' }} aria-hidden="true" />
                    )}
                  </button>
                  {showModelAnswer && (
                    <div
                      id="model-answer-panel"
                      style={{
                        padding: '1rem 1.125rem',
                        borderTop: '1px solid var(--border)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <SafeMarkdown content={evaluation.modelAnswer} />
                    </div>
                  )}
                </div>
              )}

              <ErrorMessage
                message={error}
                onRetry={nextQuestion}
                onDismiss={() => setError('')}
              />

              <button
                type="button"
                onClick={nextQuestion}
                disabled={loading}
                className="btn-primary"
                style={{ width: '100%', minHeight: 44 }}
              >
                {loading ? (
                  <>
                    <span className="spinner spinner-sm" aria-hidden="true" />
                    Loading next question...
                  </>
                ) : questionNum >= totalQ ? (
                  <>
                    <Trophy size={15} aria-hidden="true" />
                    View Final Results
                  </>
                ) : (
                  <>
                    <ChevronRight size={15} aria-hidden="true" />
                    Next Question ({questionNum + 1}/{totalQ})
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ─── COMPLETE PHASE ─── */}
      {phase === 'complete' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div
            className="section"
            style={{
              textAlign: 'center',
              padding: '2rem 1.5rem',
              background: 'var(--bg-surface)',
              borderColor: 'var(--accent-border)',
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                background: 'var(--yellow-soft)',
                border: '1px solid color-mix(in srgb, var(--yellow) 32%, transparent)',
                borderRadius: 'var(--radius, 12px)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 0.875rem',
              }}
              aria-hidden="true"
            >
              <Trophy size={26} style={{ color: 'var(--yellow)' }} />
            </div>
            <p style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '0.4rem' }}>
              Interview Complete
            </p>
            <p
              style={{
                fontSize: '2.5rem',
                fontWeight: 800,
                fontFamily: 'var(--font-display)',
                color: hasScores ? getScoreColor(avgScore) : 'var(--text-3)',
                lineHeight: 1.05,
              }}
            >
              {hasScores ? (
                <>
                  {avgScore}
                  <span style={{ fontSize: '1rem', color: 'var(--text-3)', fontWeight: 600 }}>/10</span>
                </>
              ) : (
                'N/A'
              )}
            </p>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-2)', marginTop: '0.5rem' }}>
              {hasScores && validScores.length !== evaluations.length
                ? `Average across ${validScores.length} scored of ${evaluations.length} question${evaluations.length === 1 ? '' : 's'} · ${topic} · ${level}`
                : hasScores
                  ? `Average across ${validScores.length} question${validScores.length === 1 ? '' : 's'} · ${topic} · ${level}`
                  : `${evaluations.length} question${evaluations.length === 1 ? '' : 's'} completed (no numeric scores) · ${topic} · ${level}`}
            </p>

            <div style={{ marginTop: '1.125rem', display: 'flex', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleExportMarkdown}
                disabled={evaluations.length === 0}
                style={{ minHeight: 38 }}
              >
                <Download size={14} aria-hidden="true" />
                Export Markdown Report
              </button>
            </div>
          </div>

          <ErrorMessage
            message={error}
            onRetry={topic && level ? startInterview : undefined}
            onDismiss={() => setError('')}
          />

          {/* Expandable per-question breakdown */}
          <div className="section">
            <p style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: '0.875rem' }}>
              Question Breakdown
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
              {evaluations.map((ev, i) => {
                const cardId = ev.id || `eval-${i}`;
                const isExpanded = Boolean(expandedCards[cardId]);
                const evGrade = getGradeConfig(ev.grade);
                return (
                  <div
                    key={cardId}
                    style={{
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-sm, 8px)',
                      overflow: 'hidden',
                    }}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      aria-controls={`panel-${cardId}`}
                      onClick={() => toggleExpandedCard(cardId)}
                      style={{
                        width: '100%',
                        padding: '0.875rem 1rem',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.75rem',
                        textAlign: 'left',
                        fontFamily: 'inherit',
                      }}
                    >
                      <span
                        className="badge"
                        style={{
                          background: 'var(--accent-soft)',
                          borderColor: 'var(--accent-border)',
                          color: 'var(--accent)',
                          flexShrink: 0,
                          marginTop: 2,
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        Q{i + 1}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                          <p style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-1)', lineHeight: 1.45, flex: '1 1 140px', minWidth: 0, overflowWrap: 'break-word' }}>
                            {ev.question}
                          </p>
                          {ev.grade && (
                            <span className="badge" style={{ color: evGrade.color, background: evGrade.bg, borderColor: 'transparent', flexShrink: 0 }}>
                              {ev.grade}
                            </span>
                          )}
                        </div>
                        <ScoreBar score={ev.score} label={`Question ${i + 1} score`} />
                      </div>
                      <span style={{ color: 'var(--text-3)', flexShrink: 0, marginTop: 2 }}>
                        {isExpanded ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                      </span>
                    </button>

                    {isExpanded && (
                      <div
                        id={`panel-${cardId}`}
                        style={{
                          padding: '1rem',
                          borderTop: '1px solid var(--border-sub)',
                          background: 'var(--bg-muted)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.875rem',
                        }}
                      >
                        {ev.userAnswer && (
                          <div>
                            <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.3rem' }}>
                              Your Answer
                            </p>
                            <p style={{ fontSize: '0.83rem', color: 'var(--text-2)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                              {ev.userAnswer}
                            </p>
                          </div>
                        )}
                        {ev.feedback && (
                          <div>
                            <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.3rem' }}>
                              Feedback
                            </p>
                            <SafeMarkdown content={ev.feedback} />
                          </div>
                        )}
                        <div className="grid-2" style={{ gap: '0.75rem' }}>
                          {Array.isArray(ev.strengths) && ev.strengths.length > 0 && (
                            <div>
                              <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--green)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.3rem' }}>
                                Strengths
                              </p>
                              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                                {ev.strengths.map((s, idx) => (
                                  <li key={`ev-${cardId}-s-${idx}`} style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
                                    + {s}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          {Array.isArray(ev.improvements) && ev.improvements.length > 0 && (
                            <div>
                              <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--yellow)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.3rem' }}>
                                Improvements
                              </p>
                              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                                {ev.improvements.map((imp, idx) => (
                                  <li key={`ev-${cardId}-i-${idx}`} style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
                                    - {imp}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                        {Array.isArray(ev.keyPoints) && ev.keyPoints.length > 0 && (
                          <div>
                            <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.3rem' }}>
                              Key Points
                            </p>
                            <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                              {ev.keyPoints.map((kp, idx) => (
                                <li key={`ev-${cardId}-kp-${idx}`} style={{ fontSize: '0.8rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
                                  • {kp}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {ev.modelAnswer && (
                          <div style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm, 8px)', padding: '0.875rem' }}>
                            <p style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.4rem' }}>
                              Model Answer
                            </p>
                            <SafeMarkdown content={ev.modelAnswer} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid-2" style={{ gap: '0.75rem' }}>
            <button
              type="button"
              onClick={startInterview}
              disabled={loading}
              className="btn-primary"
              style={{ minHeight: 44 }}
            >
              {loading ? (
                <>
                  <span className="spinner spinner-sm" aria-hidden="true" />
                  Starting retry...
                </>
              ) : (
                <>
                  <RotateCcw size={15} aria-hidden="true" />
                  Retry Same Topic
                </>
              )}
            </button>
            <button
              type="button"
              onClick={restart}
              className="btn-secondary"
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <GraduationCap size={15} aria-hidden="true" />
              New Interview
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

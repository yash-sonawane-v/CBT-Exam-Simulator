import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calculator as CalcIcon,
  ChevronLeft,
  ChevronRight,
  FileText,
  Info,
  Lock,
  LogOut,
  Search,
  User,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  ExamAttempt,
  ExamProfile,
  MockTest,
  PaletteStatus,
  QuestionRecord,
} from '../types/exam';
import {
  computeRemainingSeconds,
  computeResponseAfterAction,
  countPaletteStatuses,
  startAttemptExam,
} from '../engine/examState';
import { evaluateAttempt } from '../engine/scoring';
import { saveAttempt } from '../storage/db';
import { formatDurationHMS } from '../utils/formatters';
import { MathText } from '../utils/mathRender';
import { VirtualCalculator } from './VirtualCalculator';
import { OnScreenKeypad } from './OnScreenKeypad';

interface CbtExamSimulatorProps {
  initialAttempt: ExamAttempt;
  test: MockTest;
  profile: ExamProfile;
  questionsMap: Map<string, QuestionRecord>;
  isUnofficialPaper?: boolean;
  onAttemptSubmitted: (submittedAttempt: ExamAttempt) => void;
  onExitToDashboard: () => void;
}

function getPaletteButtonClass(status: PaletteStatus): string {
  switch (status) {
    case 'answered':
      return 'cbt-shape-answered';
    case 'not_answered':
      return 'cbt-shape-not-answered';
    case 'marked_for_review':
      return 'cbt-shape-marked';
    case 'answered_and_marked':
      return 'cbt-shape-answered-marked';
    case 'not_visited':
    default:
      return 'cbt-shape-not-visited';
  }
}

export const CbtExamSimulator: React.FC<CbtExamSimulatorProps> = ({
  initialAttempt,
  test,
  profile,
  questionsMap,
  isUnofficialPaper = false,
  onAttemptSubmitted,
  onExitToDashboard,
}) => {
  const [attempt, setAttempt] = useState<ExamAttempt>(initialAttempt);
  const attemptRef = useRef<ExamAttempt>(initialAttempt);
  attemptRef.current = attempt;

  // Sub-screens when status === 'instructions'
  const [stage, setStage] = useState<'login' | 'instructions' | 'exam'>(
    initialAttempt.status === 'in_progress' ? 'exam' : 'login'
  );
  const [acceptedInstructions, setAcceptedInstructions] = useState(false);
  const [strictModeChoice, setStrictModeChoice] = useState(
    initialAttempt.strictInputMode
  );

  // Exam UI states
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showCalc, setShowCalc] = useState(false);
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [showQuestionPaperModal, setShowQuestionPaperModal] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [enlargedImageUrl, setEnlargedImageUrl] = useState<string | null>(null);
  const [magnifierScale, setMagnifierScale] = useState<1 | 1.15 | 1.3>(1);
  const [sectionLockNotice, setSectionLockNotice] = useState<string | null>(null);

  // Timer state (computed from deadlineAt)
  const [remainingSec, setRemainingSec] = useState<number>(() => {
    if (initialAttempt.status !== 'in_progress') return test.totalDurationSec;
    if (profile.sectionTimingMode === 'shared') {
      return computeRemainingSeconds(
        initialAttempt.globalDeadlineAt,
        test.totalDurationSec
      );
    }
    const sec = test.sections[initialAttempt.currentSectionIndex];
    const st = sec ? initialAttempt.sectionTimers[sec.id] : undefined;
    return computeRemainingSeconds(st?.deadlineAt, st?.remainingSec ?? 2400);
  });

  const lastTickQuestionRef = useRef<{ qId: string; ts: number }>({
    qId: initialAttempt.currentQuestionId,
    ts: Date.now(),
  });

  const currentSection =
    test.sections[attempt.currentSectionIndex] || test.sections[0];
  const currentQuestion = questionsMap.get(attempt.currentQuestionId);
  const currentResponse = attempt.responses[attempt.currentQuestionId];

  const isCatStyle = profile.examType === 'CAT';

  const persistAttempt = useCallback(async (next: ExamAttempt) => {
    attemptRef.current = next;
    setAttempt(next);
    await saveAttempt({ ...next, lastSavedAt: Date.now() });
  }, []);

  const flushTimeSpentOnCurrent = useCallback((baseAttempt: ExamAttempt): ExamAttempt => {
    const now = Date.now();
    const { qId, ts } = lastTickQuestionRef.current;
    const elapsedSec = Math.max(0, Math.floor((now - ts) / 1000));
    lastTickQuestionRef.current = { qId: baseAttempt.currentQuestionId, ts: now };

    if (!qId || elapsedSec <= 0 || !baseAttempt.responses[qId]) {
      return baseAttempt;
    }

    return {
      ...baseAttempt,
      responses: {
        ...baseAttempt.responses,
        [qId]: {
          ...baseAttempt.responses[qId],
          timeSpentSec: (baseAttempt.responses[qId].timeSpentSec || 0) + elapsedSec,
        },
      },
    };
  }, []);

  const handleFinalSubmit = useCallback(async () => {
    const withTime = flushTimeSpentOnCurrent(attemptRef.current);
    const result = evaluateAttempt(test, questionsMap, withTime);
    const submitted: ExamAttempt = {
      ...withTime,
      status: 'submitted',
      submittedAt: Date.now(),
      lastSavedAt: Date.now(),
      result,
    };
    await persistAttempt(submitted);
    onAttemptSubmitted(submitted);
  }, [flushTimeSpentOnCurrent, test, questionsMap, persistAttempt, onAttemptSubmitted]);

  const handleAdvanceSectionOnTimeout = useCallback(async () => {
    const curr = flushTimeSpentOnCurrent(attemptRef.current);
    const nextIdx = curr.currentSectionIndex + 1;
    if (nextIdx >= test.sections.length) {
      await handleFinalSubmit();
      return;
    }

    const now = Date.now();
    const prevSec = test.sections[curr.currentSectionIndex];
    const nextSec = test.sections[nextIdx];
    const nextSecDur = curr.sectionTimers[nextSec.id]?.remainingSec ?? 2400;
    const nextQId = nextSec.questionIds[0] || curr.currentQuestionId;

    const updatedResponses = { ...curr.responses };
    if (nextQId && updatedResponses[nextQId]?.status === 'not_visited') {
      updatedResponses[nextQId] = {
        ...updatedResponses[nextQId],
        status: 'not_answered',
      };
    }

    const nextAttempt: ExamAttempt = {
      ...curr,
      currentSectionIndex: nextIdx,
      currentQuestionId: nextQId,
      responses: updatedResponses,
      sectionTimers: {
        ...curr.sectionTimers,
        ...(prevSec
          ? {
              [prevSec.id]: {
                ...curr.sectionTimers[prevSec.id],
                remainingSec: 0,
                completed: true,
              },
            }
          : {}),
        [nextSec.id]: {
          sectionId: nextSec.id,
          remainingSec: nextSecDur,
          deadlineAt: now + nextSecDur * 1000,
          completed: false,
        },
      },
    };
    lastTickQuestionRef.current = { qId: nextQId, ts: now };
    await persistAttempt(nextAttempt);
    setRemainingSec(nextSecDur);
  }, [flushTimeSpentOnCurrent, test.sections, handleFinalSubmit, persistAttempt]);

  // Countdown tick based strictly on deadlineAt (no drift!)
  useEffect(() => {
    if (stage !== 'exam' || attempt.status !== 'in_progress') return;

    const tick = () => {
      const curr = attemptRef.current;
      if (curr.status !== 'in_progress') return;

      if (profile.sectionTimingMode === 'shared') {
        const rem = computeRemainingSeconds(
          curr.globalDeadlineAt,
          test.totalDurationSec
        );
        setRemainingSec(rem);
        if (rem <= 0) {
          handleFinalSubmit();
        }
      } else {
        const sec = test.sections[curr.currentSectionIndex];
        const st = sec ? curr.sectionTimers[sec.id] : undefined;
        const rem = computeRemainingSeconds(st?.deadlineAt, st?.remainingSec ?? 0);
        setRemainingSec(rem);
        if (rem <= 0) {
          handleAdvanceSectionOnTimeout();
        }
      }
    };

    tick();
    const interval = window.setInterval(tick, 500);
    return () => window.clearInterval(interval);
  }, [
    stage,
    attempt.status,
    profile.sectionTimingMode,
    test.totalDurationSec,
    test.sections,
    handleFinalSubmit,
    handleAdvanceSectionOnTimeout,
  ]);

  // Periodic time-spent persistence every 5 seconds
  useEffect(() => {
    if (stage !== 'exam' || attempt.status !== 'in_progress') return;
    const saver = window.setInterval(() => {
      const updated = flushTimeSpentOnCurrent(attemptRef.current);
      persistAttempt(updated);
    }, 5000);
    return () => window.clearInterval(saver);
  }, [stage, attempt.status, flushTimeSpentOnCurrent, persistAttempt]);

  // Strict mouse-first mode key guard inside exam interface
  useEffect(() => {
    if (stage !== 'exam' || !attempt.strictInputMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCalc(false);
        setShowInstructionsModal(false);
        setShowQuestionPaperModal(false);
        setEnlargedImageUrl(null);
        return;
      }
      // Allow browser zoom/dev/reload shortcuts with Ctrl/Alt/Meta; block ordinary typing keys inside exam
      if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key !== 'Tab') {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [stage, attempt.strictInputMode]);

  function navigateToQuestion(targetQId: string, targetSectionIdx?: number) {
    const withTime = flushTimeSpentOnCurrent(attemptRef.current);
    const targetQ = questionsMap.get(targetQId);
    const updatedResponses = { ...withTime.responses };
    if (targetQ) {
      updatedResponses[targetQId] = computeResponseAfterAction(
        'VISIT',
        targetQ,
        updatedResponses[targetQId]
      );
    }

    const nextIdx =
      targetSectionIdx !== undefined ? targetSectionIdx : withTime.currentSectionIndex;
    lastTickQuestionRef.current = { qId: targetQId, ts: Date.now() };
    persistAttempt({
      ...withTime,
      currentSectionIndex: nextIdx,
      currentQuestionId: targetQId,
      responses: updatedResponses,
    });
  }

  function moveWithinSection(delta: number) {
    if (!currentSection) return;
    const ids = currentSection.questionIds;
    const idx = ids.indexOf(attempt.currentQuestionId);
    if (idx === -1) return;
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < ids.length) {
      navigateToQuestion(ids[nextIdx]);
      return;
    }
    // If at end of section and free switching is allowed (e.g. GATE), wrap to next section
    if (
      delta > 0 &&
      profile.allowSectionSwitching &&
      attempt.currentSectionIndex < test.sections.length - 1
    ) {
      const nextSecIdx = attempt.currentSectionIndex + 1;
      const firstNextQ = test.sections[nextSecIdx]?.questionIds[0];
      if (firstNextQ) navigateToQuestion(firstNextQ, nextSecIdx);
    }
  }

  function handleSaveAndNext() {
    if (!currentQuestion) return;
    const withTime = flushTimeSpentOnCurrent(attemptRef.current);
    const updatedResp = computeResponseAfterAction(
      'SAVE_AND_NEXT',
      currentQuestion,
      withTime.responses[currentQuestion.id]
    );
    const nextAttempt: ExamAttempt = {
      ...withTime,
      responses: { ...withTime.responses, [currentQuestion.id]: updatedResp },
    };
    attemptRef.current = nextAttempt;
    setAttempt(nextAttempt);

    // Move to next question
    const ids = currentSection?.questionIds || [];
    const idx = ids.indexOf(currentQuestion.id);
    if (idx >= 0 && idx + 1 < ids.length) {
      navigateToQuestion(ids[idx + 1]);
    } else if (
      profile.allowSectionSwitching &&
      nextAttempt.currentSectionIndex < test.sections.length - 1
    ) {
      const nextSecIdx = nextAttempt.currentSectionIndex + 1;
      const firstNextQ = test.sections[nextSecIdx]?.questionIds[0];
      if (firstNextQ) navigateToQuestion(firstNextQ, nextSecIdx);
      else persistAttempt(nextAttempt);
    } else {
      persistAttempt(nextAttempt);
    }
  }

  function handleMarkForReviewAndNext() {
    if (!currentQuestion) return;
    const withTime = flushTimeSpentOnCurrent(attemptRef.current);
    const updatedResp = computeResponseAfterAction(
      'MARK_FOR_REVIEW_AND_NEXT',
      currentQuestion,
      withTime.responses[currentQuestion.id]
    );
    const nextAttempt: ExamAttempt = {
      ...withTime,
      responses: { ...withTime.responses, [currentQuestion.id]: updatedResp },
    };
    attemptRef.current = nextAttempt;
    setAttempt(nextAttempt);

    const ids = currentSection?.questionIds || [];
    const idx = ids.indexOf(currentQuestion.id);
    if (idx >= 0 && idx + 1 < ids.length) {
      navigateToQuestion(ids[idx + 1]);
    } else {
      persistAttempt(nextAttempt);
    }
  }

  function handleClearResponse() {
    if (!currentQuestion) return;
    const withTime = flushTimeSpentOnCurrent(attemptRef.current);
    const updatedResp = computeResponseAfterAction(
      'CLEAR_RESPONSE',
      currentQuestion,
      withTime.responses[currentQuestion.id]
    );
    persistAttempt({
      ...withTime,
      responses: { ...withTime.responses, [currentQuestion.id]: updatedResp },
    });
  }

  function updateAnswerDraft(patch: Partial<NonNullable<typeof currentResponse>>) {
    if (!currentQuestion) return;
    const base = attempt.responses[currentQuestion.id] || {
      questionId: currentQuestion.id,
      status: 'not_answered' as PaletteStatus,
      timeSpentSec: 0,
    };
    const nextAttempt: ExamAttempt = {
      ...attempt,
      responses: {
        ...attempt.responses,
        [currentQuestion.id]: {
          ...base,
          ...patch,
          status: base.status === 'not_visited' ? 'not_answered' : base.status,
        },
      },
    };
    persistAttempt(nextAttempt);
  }

  const sectionCounts = useMemo(
    () =>
      countPaletteStatuses(
        currentSection?.questionIds || [],
        attempt.responses
      ),
    [currentSection, attempt.responses]
  );

  // ============================================================================
  // STAGE 1: AUTHENTIC TCS iON CBT LOGIN SCREEN (CAT.png reference)
  // ============================================================================
  if (stage === 'login') {
    return (
      <div className="fixed inset-0 z-40 flex flex-col bg-white select-none">
        {/* Top Institutional Strip */}
        <div className="border-b border-slate-200 bg-white px-6 py-2 text-center text-xs font-bold tracking-wide text-slate-800">
          INDEPENDENT PRACTICE CBT SIMULATOR — {profile.name.toUpperCase()}
        </div>

        {/* Dark Gray Terminal Header (matches CAT.png) */}
        <div className="flex flex-wrap items-center justify-between bg-[#5c5c5c] text-white">
          <div className="px-6 py-3">
            <div className="text-xs text-slate-200">System Name :</div>
            <div className="text-4xl font-bold tracking-tight text-[#ffeb3b]">
              {attempt.systemName}
            </div>
            <div className="mt-1 text-[11px] text-slate-200">
              Kindly contact the invigilator if there are any discrepancies in the Name and Photograph displayed on the screen.
            </div>
          </div>

          <div className="flex items-stretch">
            <div className="px-6 py-3 text-right">
              <div className="text-xs text-slate-200">Candidate Name :</div>
              <div className="text-2xl font-semibold text-[#ffeb3b]">
                {attempt.candidateName}
              </div>
              <div className="mt-1 text-xs text-slate-200">
                Subject : <span className="text-[#ffeb3b] font-semibold">{test.title}</span>
              </div>
            </div>
            <div className="flex w-28 items-center justify-center border-l border-slate-400 bg-white p-2">
              <div className="flex h-20 w-20 items-center justify-center rounded border border-slate-400 bg-slate-100 text-slate-500">
                <User className="h-12 w-12" />
              </div>
            </div>
          </div>
        </div>

        {/* Center Sign-In Box */}
        <div className="flex flex-1 flex-col items-center justify-center bg-[#fafafa] p-6">
          <div className="w-full max-w-sm rounded border border-slate-300 bg-white shadow-sm">
            <div className="border-b border-slate-300 bg-[#e5e7eb] px-4 py-2 text-sm font-semibold text-slate-700">
              Login
            </div>
            <div className="space-y-4 p-6">
              <div className="flex items-center overflow-hidden rounded border border-slate-300">
                <div className="bg-slate-100 px-3 py-2 text-slate-500">
                  <User className="h-4 w-4" />
                </div>
                <input
                  type="text"
                  readOnly
                  value={attempt.rollNumber}
                  className="w-full bg-white px-3 py-2 text-sm text-slate-700 outline-none"
                />
              </div>
              <div className="flex items-center overflow-hidden rounded border border-slate-300">
                <div className="bg-slate-100 px-3 py-2 text-slate-500">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  type="password"
                  readOnly
                  value="••••••"
                  className="w-full bg-white px-3 py-2 text-sm text-slate-700 outline-none"
                />
              </div>

              <button
                onClick={() => setStage('instructions')}
                className="w-full rounded bg-[#1a82d9] py-2.5 text-sm font-semibold text-white transition hover:bg-[#156cb5]"
              >
                Sign In
              </button>
              <button
                onClick={onExitToDashboard}
                className="w-full text-center text-xs text-slate-500 hover:underline"
              >
                Return to Dashboard
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // STAGE 2: AUTHENTIC INSTRUCTIONS & CONFIRMATION SCREEN
  // ============================================================================
  if (stage === 'instructions') {
    const totalTestQs = test.questionIds.length;
    const keyedTestQs = test.questionIds.filter((qId) => {
      const q = questionsMap.get(qId);
      return q && q.correctAnswer !== null && q.correctAnswer !== undefined;
    }).length;

    return (
      <div className="fixed inset-0 z-40 flex flex-col bg-white">
        {/* Light Cyan Header (matches Screenshot 2026-12-26 094126.png) */}
        <div className="border-b border-[#9bd3e6] bg-[#bce8f1] px-6 py-2.5 text-lg font-bold text-[#31708f]">
          Instructions &mdash; {test.title}
        </div>

        <div className="flex-1 overflow-y-auto px-8 py-6 text-sm text-slate-800">
          <div className="mx-auto max-w-4xl space-y-5">
            <h3 className="text-center text-base font-bold uppercase text-slate-900">
              Please read the instructions carefully
            </h3>

            {/* Pre-test Marking Rules, Calculator & Key Completeness Briefing */}
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-300 bg-slate-50 p-4 text-xs sm:grid-cols-3">
              <div>
                <div className="font-bold text-slate-700">Marking &amp; Duration</div>
                <div className="mt-1 text-slate-600">
                  {totalTestQs} Qs &bull; {Math.round(test.totalDurationSec / 60)} mins &bull;{' '}
                  {profile.sectionTimingMode === 'sectional'
                    ? 'Section-locked timers'
                    : 'Free section switching'}
                </div>
              </div>
              <div>
                <div className="font-bold text-slate-700">On-Screen Calculator</div>
                <div className="mt-1 text-slate-600 capitalize">
                  {profile.calculatorMode === 'scientific'
                    ? 'GATE Scientific Calculator Enabled'
                    : profile.calculatorMode === 'basic'
                      ? 'CAT Basic Calculator Enabled'
                      : 'Calculator Disabled'}
                </div>
              </div>
              <div>
                <div className="font-bold text-slate-700">Answer Key Completeness</div>
                <div
                  className={`mt-1 font-semibold ${
                    keyedTestQs === totalTestQs && totalTestQs > 0
                      ? 'text-emerald-700'
                      : keyedTestQs > 0
                        ? 'text-amber-700'
                        : 'text-red-700'
                  }`}
                >
                  {keyedTestQs}/{totalTestQs} questions keyed{' '}
                  {keyedTestQs < totalTestQs ? '(Incomplete — unkeyed Qs ungraded)' : '(Complete)'}
                </div>
              </div>
            </div>

            {isUnofficialPaper && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-900">
                Notice: This paper is labeled as an <strong>Unofficial / Reconstructed</strong> memory-based paper.
              </div>
            )}

            <ol className="list-decimal space-y-2.5 pl-6 leading-relaxed">
              {profile.instructions.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ol>

            {/* Palette Legend Table */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="mb-3 text-xs font-bold uppercase text-slate-700">
                Question Palette Symbols
              </div>
              <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                <div className="flex items-center gap-3">
                  <span className="cbt-shape-not-visited inline-flex h-7 w-7 items-center justify-center font-bold">
                    1
                  </span>
                  <span>You have not visited the question yet.</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="cbt-shape-not-answered inline-flex h-7 w-7 items-center justify-center font-bold">
                    2
                  </span>
                  <span>You have not answered the question.</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="cbt-shape-answered inline-flex h-7 w-7 items-center justify-center font-bold">
                    3
                  </span>
                  <span>You have answered the question.</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="cbt-shape-marked inline-flex h-7 w-7 items-center justify-center font-bold">
                    4
                  </span>
                  <span>You have NOT answered the question, but marked it for review.</span>
                </div>
                <div className="flex items-center gap-3 sm:col-span-2">
                  <span className="cbt-shape-answered-marked inline-flex h-7 w-7 items-center justify-center font-bold">
                    5
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-white bg-[#4cae4c]" />
                  </span>
                  <span>
                    The question is Answered and Marked for Review (will be evaluated unless modified).
                  </span>
                </div>
              </div>
            </div>

            {/* Interaction Mode Selector */}
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-4 text-xs">
              <div className="font-semibold text-slate-900">
                Input Mode Selection
              </div>
              <div className="mt-2 flex flex-wrap gap-4">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    checked={strictModeChoice}
                    onChange={() => setStrictModeChoice(true)}
                  />
                  <span>
                    <strong>Strict Mouse-First CBT Mode</strong> (disables ordinary keyboard entry in exam view; Escape &amp; accessibility preserved)
                  </span>
                </label>
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    checked={!strictModeChoice}
                    onChange={() => setStrictModeChoice(false)}
                  />
                  <span>
                    <strong>Standard Practice Mode</strong> (keyboard input allowed for NAT/TITA)
                  </span>
                </label>
              </div>
            </div>

            {/* Declaration Checkbox */}
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-300 bg-white p-4 text-xs leading-relaxed">
              <input
                type="checkbox"
                checked={acceptedInstructions}
                onChange={(e) => setAcceptedInstructions(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                I have read and understood the instructions. I understand that this is an independent practice simulator running locally in my browser and that all responses are evaluated according to the configured exam profile.
              </span>
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-8 py-3">
          <button
            onClick={onExitToDashboard}
            className="rounded border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Back to Dashboard
          </button>
          <button
            disabled={!acceptedInstructions}
            onClick={async () => {
              const started = startAttemptExam(
                attempt,
                test,
                profile,
                {
                  candidateName: attempt.candidateName,
                  rollNumber: attempt.rollNumber,
                  systemName: attempt.systemName,
                  defaultExamType: attempt.examType,
                  strictSimulationDefault: strictModeChoice,
                  showSampleBanner: true,
                  pwbdExtraTime: false,
                  optionalOcrLanguage: 'eng',
                  linkedInUrl: '',
                  instagramUrl: '',
                  supportEmail: '',
                },
                strictModeChoice
              );
              lastTickQuestionRef.current = {
                qId: started.currentQuestionId,
                ts: Date.now(),
              };
              await persistAttempt(started);
              setStage('exam');
            }}
            className="rounded bg-[#2e6da4] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#245682] disabled:cursor-not-allowed disabled:opacity-40"
          >
            I am ready to begin
          </button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // STAGE 3: LIVE REALISTIC CBT EXAMINATION INTERFACE
  // ============================================================================
  const sectionQIds = currentSection?.questionIds || [];
  const currentIdxInSection = sectionQIds.indexOf(attempt.currentQuestionId);
  const hasPassage = Boolean(
    currentQuestion?.passageText ||
      (currentQuestion?.passageMedia && currentQuestion.passageMedia.length > 0)
  );

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#f5f6f8] select-none">
      {/* Top Exam Header Bar */}
      <header
        className={`flex items-center justify-between px-4 py-2 text-white ${
          isCatStyle ? 'bg-[#383838]' : 'bg-[#1f3b6f]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/40 bg-white/10 text-[10px] font-bold">
            {profile.examType === 'GATE_EE' ? 'GATE' : profile.examType}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-[#ffeb3b]">
              {test.title}
            </div>
            <div className="truncate text-[11px] text-slate-200">
              {profile.name} • {attempt.strictInputMode ? 'Strict Mouse-First CBT' : 'Practice Mode'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={() =>
              setMagnifierScale((s) => (s === 1 ? 1.15 : s === 1.15 ? 1.3 : 1))
            }
            className="hidden sm:inline-flex items-center gap-1 rounded bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20"
            title="Cycle text zoom"
          >
            <Search className="h-3.5 w-3.5 text-amber-300" />
            Zoom ({Math.round(magnifierScale * 100)}%)
          </button>

          <button
            onClick={() => setShowInstructionsModal(true)}
            className="inline-flex items-center gap-1 rounded bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20"
          >
            <Info className="h-3.5 w-3.5 text-sky-300" />
            <span className="hidden sm:inline">Instructions</span>
          </button>

          <button
            onClick={() => setShowQuestionPaperModal(true)}
            className="inline-flex items-center gap-1 rounded bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20"
          >
            <FileText className="h-3.5 w-3.5 text-emerald-300" />
            <span className="hidden sm:inline">Question Paper</span>
          </button>

          <button
            onClick={async () => {
              const saved = flushTimeSpentOnCurrent(attemptRef.current);
              await persistAttempt(saved);
              onExitToDashboard();
            }}
            className="inline-flex items-center gap-1 rounded bg-white/10 px-2.5 py-1 text-xs font-medium hover:bg-white/20"
            title="Save progress and return to dashboard"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Pause &amp; Exit</span>
          </button>
        </div>
      </header>

      {/* Section Tabs + Timer + Calculator Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-[#eeeeee] px-4 py-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-slate-600">Sections:</span>
          {test.sections.map((sec, idx) => {
            const isActive = idx === attempt.currentSectionIndex;
            const isLocked = !profile.allowSectionSwitching && !isActive;
            return (
              <button
                key={sec.id}
                onClick={() => {
                  if (isActive) return;
                  if (!profile.allowSectionSwitching) {
                    setSectionLockNotice(
                      'Section switching is disabled in CAT mode. Wait for the current section timer or complete it.'
                    );
                    window.setTimeout(() => setSectionLockNotice(null), 3500);
                    return;
                  }
                  const firstQ = sec.questionIds[0];
                  if (firstQ) navigateToQuestion(firstQ, idx);
                }}
                className={`inline-flex items-center gap-1.5 rounded-t border px-3 py-1 text-xs font-semibold transition ${
                  isActive
                    ? 'border-[#2b6ca3] bg-[#337ab7] text-white shadow-xs'
                    : isLocked
                      ? 'cursor-not-allowed border-slate-300 bg-slate-200 text-slate-500'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{sec.shortName}</span>
                {isLocked && <Lock className="h-3 w-3" />}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          {profile.calculatorMode !== 'none' && (
            <button
              onClick={() => setShowCalc((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold transition ${
                showCalc
                  ? 'border-amber-600 bg-amber-100 text-amber-900'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
              }`}
            >
              <CalcIcon className="h-3.5 w-3.5 text-amber-600" />
              Calculator
            </button>
          )}

          <div
            className={`rounded border px-3 py-1 font-mono-code text-sm font-bold ${
              remainingSec <= 300
                ? 'border-red-300 bg-red-50 text-red-700'
                : 'border-slate-300 bg-white text-slate-900'
            }`}
          >
            Time Left : {formatDurationHMS(remainingSec)}
          </div>
        </div>
      </div>

      {sectionLockNotice && (
        <div className="bg-amber-100 px-4 py-1.5 text-center text-xs font-medium text-amber-900 border-b border-amber-300">
          {sectionLockNotice}
        </div>
      )}

      {/* Main Split Workspace: Question Area + Right Palette Sidebar */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left/Center Main Question Column */}
        <div className="flex flex-1 flex-col min-w-0 bg-white">
          {/* Question Sub-header: Q.No, Type, Marks */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-2">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                Question No. {currentIdxInSection + 1}
              </span>
              {currentQuestion && (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  {currentQuestion.questionType}
                </span>
              )}
            </div>
            {currentQuestion && (
              <div className="text-xs font-medium text-slate-700">
                Marks for correct answer:{' '}
                <span className="font-bold text-emerald-700">+{currentQuestion.marks}</span>{' '}
                | Negative Marks:{' '}
                <span className="font-bold text-red-600">
                  {currentQuestion.negativeMarks > 0
                    ? `-${Number(currentQuestion.negativeMarks.toFixed(2))}`
                    : '0'}
                </span>
              </div>
            )}
          </div>

          {/* Scrollable Question Body (Two-column if shared passage exists!) */}
          <div
            className="flex-1 min-h-0 overflow-hidden"
            style={{ fontSize: `${magnifierScale}rem` }}
          >
            {!currentQuestion ? (
              <div className="p-8 text-sm text-slate-500">
                Question record not found in library.
              </div>
            ) : hasPassage ? (
              <div className="grid h-full grid-cols-1 divide-y divide-slate-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                {/* Left Pane: Scrollable Passage */}
                <div className="cbt-scrollbar h-full overflow-y-auto p-5 bg-[#fcfcfd]">
                  {currentQuestion.passageTitle && (
                    <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                      {currentQuestion.passageTitle}
                    </div>
                  )}
                  <div className="text-[0.95em] leading-relaxed text-slate-800">
                    <MathText text={currentQuestion.passageText || ''} />
                  </div>
                  {currentQuestion.passageMedia?.map((m) => (
                    <img
                      key={m.id}
                      src={m.dataUrl}
                      alt={m.label}
                      onClick={() => setEnlargedImageUrl(m.dataUrl)}
                      className="mt-3 max-h-64 cursor-zoom-in rounded border border-slate-200 object-contain"
                    />
                  ))}
                </div>

                {/* Right Pane: Scrollable Question & Controls */}
                <div className="cbt-scrollbar h-full overflow-y-auto p-5">
                  <QuestionInteractiveContent
                    question={currentQuestion}
                    response={currentResponse}
                    strictMode={attempt.strictInputMode}
                    onEnlargeImage={setEnlargedImageUrl}
                    onUpdateAnswer={updateAnswerDraft}
                  />
                </div>
              </div>
            ) : (
              <div className="cbt-scrollbar h-full overflow-y-auto p-6">
                <div className="max-w-4xl">
                  <QuestionInteractiveContent
                    question={currentQuestion}
                    response={currentResponse}
                    strictMode={attempt.strictInputMode}
                    onEnlargeImage={setEnlargedImageUrl}
                    onUpdateAnswer={updateAnswerDraft}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bottom Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-300 bg-[#f1f3f6] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleMarkForReviewAndNext}
                className="rounded border border-[#5a3280] bg-[#70429c] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#5c3482]"
              >
                Mark for Review &amp; Next
              </button>
              <button
                onClick={handleClearResponse}
                className="rounded border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                Clear Response
              </button>
              {profile.allowBackNavigation && (
                <button
                  disabled={currentIdxInSection <= 0}
                  onClick={() => moveWithinSection(-1)}
                  className="rounded border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40"
                >
                  Previous
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleSaveAndNext}
                className="rounded border border-[#3d8b3d] bg-[#4cae4c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#419641]"
              >
                Save &amp; Next
              </button>
            </div>
          </div>
        </div>

        {/* Collapse/Expand Sidebar Strip */}
        <button
          onClick={() => setSidebarOpen((v) => !v)}
          className="flex w-4 shrink-0 items-center justify-center border-l border-r border-slate-300 bg-[#2c3e50] text-white hover:bg-[#1e2b37]"
          title={sidebarOpen ? 'Hide Question Palette' : 'Show Question Palette'}
        >
          {sidebarOpen ? (
            <ChevronRight className="h-3.5 w-3.5" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" />
          )}
        </button>

        {/* Right Sidebar: Candidate Info + Legend + Question Palette + Submit */}
        {sidebarOpen && (
          <aside className="flex w-[275px] shrink-0 flex-col bg-[#e9f1f7]">
            {/* Candidate Card */}
            <div className="flex items-center gap-3 border-b border-slate-300 bg-white p-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-slate-300 bg-slate-100 text-slate-500">
                <User className="h-7 w-7" />
              </div>
              <div className="min-w-0 text-xs">
                <div className="truncate font-bold text-slate-900">
                  {attempt.candidateName}
                </div>
                <div className="truncate text-slate-600">
                  Roll No: {attempt.rollNumber}
                </div>
              </div>
            </div>

            {/* 5-State Legend */}
            <div className="grid grid-cols-2 gap-x-2 gap-y-2 border-b border-slate-300 bg-white px-3 py-2.5 text-[11px] text-slate-700">
              <div className="flex items-center gap-1.5">
                <span className="cbt-shape-answered inline-flex h-6 w-6 shrink-0 items-center justify-center text-[10px] font-bold">
                  {sectionCounts.answered}
                </span>
                <span className="leading-tight">Answered</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="cbt-shape-not-answered inline-flex h-6 w-6 shrink-0 items-center justify-center text-[10px] font-bold">
                  {sectionCounts.not_answered}
                </span>
                <span className="leading-tight">Not Answered</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="cbt-shape-not-visited inline-flex h-6 w-6 shrink-0 items-center justify-center text-[10px] font-bold">
                  {sectionCounts.not_visited}
                </span>
                <span className="leading-tight">Not Visited</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="cbt-shape-marked inline-flex h-6 w-6 shrink-0 items-center justify-center text-[10px] font-bold">
                  {sectionCounts.marked_for_review}
                </span>
                <span className="leading-tight">Marked for Review</span>
              </div>
              <div className="col-span-2 flex items-center gap-1.5">
                <span className="cbt-shape-answered-marked inline-flex h-6 w-6 shrink-0 items-center justify-center text-[10px] font-bold">
                  {sectionCounts.answered_and_marked}
                  <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-white bg-[#4cae4c]" />
                </span>
                <span className="leading-tight">
                  Answered &amp; Marked for Review (will be evaluated)
                </span>
              </div>
            </div>

            {/* Section Blue Header */}
            <div className="bg-[#4a90c2] px-3 py-1.5 text-xs font-bold text-white">
              {currentSection?.name || 'Section'}
            </div>

            {/* Choose a Question Palette Grid */}
            <div className="cbt-scrollbar flex-1 overflow-y-auto p-3">
              <div className="mb-2 text-xs font-semibold text-slate-700">
                Choose a Question
              </div>
              <div className="grid grid-cols-5 gap-2">
                {sectionQIds.map((qId, idx) => {
                  const st = attempt.responses[qId]?.status || 'not_visited';
                  const isCurrent = qId === attempt.currentQuestionId;
                  return (
                    <button
                      key={qId}
                      onClick={() => navigateToQuestion(qId)}
                      className={`relative flex h-8 w-full items-center justify-center text-xs font-bold transition ${getPaletteButtonClass(
                        st
                      )} ${isCurrent ? 'ring-2 ring-slate-900 ring-offset-1' : ''}`}
                    >
                      {idx + 1}
                      {st === 'answered_and_marked' && (
                        <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-white bg-[#4cae4c]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Submit Button Footer */}
            <div className="border-t border-slate-300 bg-[#dbe7f0] p-3">
              <button
                onClick={() => setShowSubmitModal(true)}
                className="w-full rounded border border-[#2a6592] bg-[#337ab7] py-2 text-xs font-bold uppercase tracking-wide text-white hover:bg-[#286090]"
              >
                Submit
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Floating Draggable Virtual Calculator */}
      {showCalc && profile.calculatorMode !== 'none' && (
        <VirtualCalculator
          mode={profile.calculatorMode}
          onClose={() => setShowCalc(false)}
        />
      )}

      {/* Instructions Popup */}
      {showInstructionsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Examination Instructions
              </h3>
              <button onClick={() => setShowInstructionsModal(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <ol className="mt-4 list-decimal space-y-2 pl-5 text-xs text-slate-700 leading-relaxed">
              {profile.instructions.map((ins, i) => (
                <li key={i}>{ins}</li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {/* Question Paper Overview Popup */}
      {showQuestionPaperModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Question Paper — {currentSection?.name}
              </h3>
              <button onClick={() => setShowQuestionPaperModal(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <div className="mt-4 divide-y divide-slate-200">
              {sectionQIds.map((qId, idx) => {
                const q = questionsMap.get(qId);
                if (!q) return null;
                return (
                  <div key={qId} className="py-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">
                        Q.{idx + 1} ({q.questionType}, +{q.marks} / -
                        {Number(q.negativeMarks.toFixed(2))})
                      </span>
                      <button
                        onClick={() => {
                          navigateToQuestion(qId);
                          setShowQuestionPaperModal(false);
                        }}
                        className="font-semibold text-blue-600 hover:underline"
                      >
                        Go to Question
                      </button>
                    </div>
                    <div className="mt-1 text-slate-700">
                      <MathText text={q.promptText} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Enlarged Diagram Lightbox */}
      {enlargedImageUrl && (
        <div
          onClick={() => setEnlargedImageUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-6 cursor-zoom-out"
        >
          <img
            src={enlargedImageUrl}
            alt="Enlarged diagram"
            className="max-h-[90vh] max-w-[92vw] rounded bg-white p-2 shadow-2xl"
          />
        </div>
      )}

      {/* Submission Confirmation Summary Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl rounded-lg bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-2 border-b pb-3">
              <AlertCircle className="h-5 w-5 text-blue-600" />
              <h3 className="text-base font-bold text-slate-900">
                Exam Summary &amp; Final Submission
              </h3>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="border border-slate-300 p-2 text-left">Section</th>
                    <th className="border border-slate-300 p-2">Total Qs</th>
                    <th className="border border-slate-300 p-2">Answered</th>
                    <th className="border border-slate-300 p-2">Not Answered</th>
                    <th className="border border-slate-300 p-2">Marked</th>
                    <th className="border border-slate-300 p-2">Ans &amp; Marked</th>
                    <th className="border border-slate-300 p-2">Not Visited</th>
                  </tr>
                </thead>
                <tbody>
                  {test.sections.map((sec) => {
                    const c = countPaletteStatuses(sec.questionIds, attempt.responses);
                    return (
                      <tr key={sec.id} className="text-center">
                        <td className="border border-slate-300 p-2 text-left font-semibold">
                          {sec.name}
                        </td>
                        <td className="border border-slate-300 p-2">
                          {sec.questionIds.length}
                        </td>
                        <td className="border border-slate-300 p-2 font-semibold text-emerald-700">
                          {c.answered}
                        </td>
                        <td className="border border-slate-300 p-2 font-semibold text-red-600">
                          {c.not_answered}
                        </td>
                        <td className="border border-slate-300 p-2 font-semibold text-purple-700">
                          {c.marked_for_review}
                        </td>
                        <td className="border border-slate-300 p-2 font-semibold text-purple-700">
                          {c.answered_and_marked}
                        </td>
                        <td className="border border-slate-300 p-2">{c.not_visited}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <p className="mt-4 text-xs text-slate-600">
              Are you sure you want to submit this examination? Once submitted, you will not be able to modify your responses.
            </p>

            <div className="mt-5 flex justify-end gap-3">
              <button
                onClick={() => setShowSubmitModal(false)}
                className="rounded border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                No, Resume Exam
              </button>
              <button
                onClick={handleFinalSubmit}
                className="rounded bg-[#4cae4c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#419641]"
              >
                Yes, Submit Exam
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface QuestionInteractiveContentProps {
  question: QuestionRecord;
  response?: ExamAttempt['responses'][string];
  strictMode: boolean;
  onEnlargeImage: (url: string) => void;
  onUpdateAnswer: (patch: Partial<ExamAttempt['responses'][string]>) => void;
}

const QuestionInteractiveContent: React.FC<QuestionInteractiveContentProps> = ({
  question,
  response,
  strictMode,
  onEnlargeImage,
  onUpdateAnswer,
}) => {
  return (
    <div className="space-y-4">
      <div className="text-[0.96em] leading-relaxed text-slate-900">
        <MathText text={question.promptText} />
      </div>

      {question.media.length > 0 && (
        <div className="space-y-3">
          {question.media.map((m) => (
            <div key={m.id} className="inline-block">
              <div
                onClick={() => onEnlargeImage(m.dataUrl)}
                className="group relative cursor-zoom-in rounded border border-slate-200 bg-white p-2"
              >
                <img
                  src={m.dataUrl}
                  alt={m.label}
                  className="max-h-72 max-w-full object-contain"
                />
                <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-slate-500 group-hover:text-blue-600">
                  <ZoomIn className="h-3 w-3" /> Click diagram to enlarge
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MCQ Options */}
      {question.questionType === 'MCQ' && (
        <div className="space-y-2.5 pt-2">
          {(question.options || []).map((opt) => {
            const checked = response?.selectedOption === opt.label;
            return (
              <label
                key={opt.label}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                  checked
                    ? 'border-blue-500 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name={`q-${question.id}`}
                  checked={checked}
                  onChange={() => onUpdateAnswer({ selectedOption: opt.label })}
                  className="mt-1 h-4 w-4 accent-blue-600"
                />
                <div className="flex-1 text-[0.94em] text-slate-800">
                  <span className="mr-2 font-bold">({opt.label})</span>
                  {opt.text && <MathText text={opt.text} />}
                  {opt.imageDataUrl && (
                    <img
                      src={opt.imageDataUrl}
                      alt={`Option ${opt.label}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onEnlargeImage(opt.imageDataUrl!);
                      }}
                      className="mt-2 max-h-28 rounded border border-slate-200 object-contain"
                    />
                  )}
                </div>
              </label>
            );
          })}
        </div>
      )}

      {/* MSQ Options */}
      {question.questionType === 'MSQ' && (
        <div className="space-y-2.5 pt-2">
          <div className="text-xs font-semibold text-indigo-700">
            Multiple Select Question (Select one or more options)
          </div>
          {(question.options || []).map((opt) => {
            const selectedArr = response?.selectedOptions || [];
            const checked = selectedArr.includes(opt.label);
            return (
              <label
                key={opt.label}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                  checked
                    ? 'border-blue-500 bg-blue-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => {
                    const next = checked
                      ? selectedArr.filter((x) => x !== opt.label)
                      : [...selectedArr, opt.label].sort();
                    onUpdateAnswer({ selectedOptions: next });
                  }}
                  className="mt-1 h-4 w-4 accent-blue-600"
                />
                <div className="flex-1 text-[0.94em] text-slate-800">
                  <span className="mr-2 font-bold">({opt.label})</span>
                  {opt.text && <MathText text={opt.text} />}
                </div>
              </label>
            );
          })}
        </div>
      )}

      {/* NAT / TITA Virtual Keypad */}
      {(question.questionType === 'NAT' || question.questionType === 'TITA') && (
        <OnScreenKeypad
          value={response?.numericAnswer || ''}
          onChange={(val) => onUpdateAnswer({ numericAnswer: val })}
          allowTextMode={question.questionType === 'TITA'}
          strictMode={strictMode}
        />
      )}
    </div>
  );
};

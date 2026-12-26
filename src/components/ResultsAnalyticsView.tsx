import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bookmark,
  CheckCircle2,
  Clock,
  Flag,
  MinusCircle,
  RefreshCw,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import type {
  ExamAttempt,
  ExamProfile,
  MockTest,
  PastPaperRecord,
  QuestionIssueReport,
  QuestionRecord,
  StudentProfile,
} from '../types/exam';
import { evaluateAttempt } from '../engine/scoring';
import {
  deleteAttempt,
  saveAttempt,
  saveQuestionReport,
  saveTest,
} from '../storage/db';
import { formatDurationHMS } from '../utils/formatters';
import { MathText } from '../utils/mathRender';

interface ResultsAnalyticsViewProps {
  studentProfile: StudentProfile;
  attempts: ExamAttempt[];
  tests: MockTest[];
  papers: PastPaperRecord[];
  profiles: ExamProfile[];
  questionsMap: Map<string, QuestionRecord>;
  selectedAttemptId: string | null;
  onSelectAttempt: (id: string | null) => void;
  onRefresh: () => void;
  onLaunchRevisionTest: (test: MockTest) => void;
  onStartFreshPaperAttempt: (paper: PastPaperRecord) => void;
  onToggleBookmark: (questionId: string) => void;
}

export const ResultsAnalyticsView: React.FC<ResultsAnalyticsViewProps> = ({
  studentProfile,
  attempts,
  tests,
  papers,
  profiles,
  questionsMap,
  selectedAttemptId,
  onSelectAttempt,
  onRefresh,
  onLaunchRevisionTest,
  onStartFreshPaperAttempt,
  onToggleBookmark,
}) => {
  const submittedAttempts = useMemo(
    () =>
      attempts.filter(
        (a) => a.status === 'submitted' && a.studentProfileId === studentProfile.id
      ),
    [attempts, studentProfile.id]
  );

  const activeAttempt = useMemo(() => {
    if (selectedAttemptId) {
      const found = submittedAttempts.find((a) => a.id === selectedAttemptId);
      if (found) return found;
    }
    return submittedAttempts[0] || null;
  }, [submittedAttempts, selectedAttemptId]);

  const [questionFilter, setQuestionFilter] = useState<
    'all' | 'incorrect' | 'unattempted' | 'correct'
  >('all');
  const [reportingQuestion, setReportingQuestion] = useState<QuestionRecord | null>(
    null
  );
  const [reportCategory, setReportCategory] =
    useState<QuestionIssueReport['category']>('wrong_key');
  const [reportDesc, setReportDesc] = useState('');
  const [reportSentBanner, setReportSentBanner] = useState<string | null>(null);

  if (submittedAttempts.length === 0 || !activeAttempt || !activeAttempt.result) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
        <Award className="mx-auto h-10 w-10 text-slate-300" />
        <h3 className="mt-3 text-base font-semibold text-slate-900">
          No Completed Test Attempts Yet
        </h3>
        <p className="mt-1 text-sm text-slate-500">
          Submit a mock test or practice session in the CBT Simulator to unlock detailed scoring, negative marking analysis, and mistake reattempts.
        </p>
      </div>
    );
  }

  const res = activeAttempt.result;
  const filteredEvaluations = res.questionEvaluations.filter((ev) => {
    if (questionFilter === 'incorrect') return ev.attempted && ev.isCorrect === false;
    if (questionFilter === 'unattempted') return !ev.attempted;
    if (questionFilter === 'correct') return ev.isCorrect === true;
    return true;
  });

  async function handleRecalculate() {
    if (!activeAttempt) return;
    const test: MockTest = tests.find((t) => t.id === activeAttempt.testId) || {
      id: activeAttempt.testId,
      title: activeAttempt.testTitle,
      profileId: activeAttempt.profileId,
      examType: activeAttempt.examType,
      mode: activeAttempt.paperId ? 'past_paper' : 'custom',
      paperId: activeAttempt.paperId,
      paperVersion: activeAttempt.paperVersion,
      sections: activeAttempt.sectionsSnapshot || [],
      questionIds:
        activeAttempt.orderedQuestionIds || Object.keys(activeAttempt.responses),
      totalDurationSec: 3600,
      randomizeOrder: false,
      createdAt: activeAttempt.startedAt,
    };
    const updatedResult = evaluateAttempt(test, questionsMap, activeAttempt);
    await saveAttempt({ ...activeAttempt, result: updatedResult });
    onRefresh();
  }

  const linkedPaper = activeAttempt.paperId
    ? papers.find((p) => p.id === activeAttempt.paperId)
    : undefined;

  async function handleCreateMistakeRevisionTest(includeUnattempted: boolean) {
    if (!activeAttempt || !activeAttempt.result) return;
    const targetIds = activeAttempt.result.questionEvaluations
      .filter((ev) => {
        if (ev.isCorrect === false && ev.attempted) return true;
        if (includeUnattempted && !ev.attempted) return true;
        return false;
      })
      .map((ev) => ev.questionId);

    if (targetIds.length === 0) return;

    const prof =
      profiles.find((p) => p.id === activeAttempt.profileId) || profiles[0];

    const revisionTest: MockTest = {
      id: `rev-${Date.now()}`,
      title: `Revision: ${activeAttempt.testTitle} (${targetIds.length} Qs)`,
      description: includeUnattempted
        ? 'Incorrect and unattempted questions from previous attempt.'
        : 'Incorrect questions from previous attempt.',
      profileId: prof.id,
      examType: activeAttempt.examType,
      mode: 'reattempt_mistakes',
      sections: [
        {
          id: `sec-rev-${Date.now()}`,
          name: 'Mistake Revision',
          shortName: 'Revision',
          durationSec: Math.max(300, targetIds.length * 120),
          questionIds: targetIds,
        },
      ],
      questionIds: targetIds,
      totalDurationSec: Math.max(300, targetIds.length * 120),
      randomizeOrder: false,
      createdAt: Date.now(),
    };

    await saveTest(revisionTest);
    onRefresh();
    onLaunchRevisionTest(revisionTest);
  }

  const incorrectCount = res.incorrect;
  const unattemptedCount = res.unattempted;

  return (
    <div className="space-y-6">
      {/* Attempt Picker & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-slate-600">
            Select Attempt:
            <select
              value={activeAttempt.id}
              onChange={(e) => onSelectAttempt(e.target.value)}
              className="ml-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900"
            >
              {submittedAttempts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.testTitle} — {new Date(a.submittedAt || a.startedAt).toLocaleString()} (
                  {a.result?.totalMarks}/{a.result?.maxMarks})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleRecalculate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            title="Recompute marks if you updated answer keys in the library"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Recalculate Score
          </button>

          {incorrectCount > 0 && (
            <button
              onClick={() => handleCreateMistakeRevisionTest(false)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reattempt Incorrect ({incorrectCount})
            </button>
          )}

          {incorrectCount + unattemptedCount > 0 && (
            <button
              onClick={() => handleCreateMistakeRevisionTest(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Incorrect + Unattempted ({incorrectCount + unattemptedCount})
            </button>
          )}

          {linkedPaper && (
            <button
              onClick={() => onStartFreshPaperAttempt(linkedPaper)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Start Fresh Full-Paper Attempt
            </button>
          )}

          <button
            onClick={async () => {
              await deleteAttempt(activeAttempt.id);
              onSelectAttempt(null);
              onRefresh();
            }}
            className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
            title="Delete attempt"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Missing Answer Key Warning */}
      {res.scoringIncomplete && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <strong>Scoring Incomplete:</strong> {res.unkeyed} question(s) in this test do not have an answer key assigned yet and are excluded from marks calculation. Assign keys in the Question Library and click <em>Recalculate Score</em>.
          </div>
        </div>
      )}

      {/* Score KPI Cards */}
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        Scores reflect your exact responses against supplied answer keys. Percentiles are not estimated without a live comparison cohort.
      </div>
      {reportSentBanner && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {reportSentBanner}
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-slate-500">Total Score</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {res.totalMarks}{' '}
            <span className="text-sm font-normal text-slate-500">/ {res.maxMarks}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">{res.netPercentage}% of max</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-slate-500">Accuracy</div>
          <div className="mt-1 text-2xl font-bold text-indigo-700">{res.accuracyPct}%</div>
          <div className="mt-1 text-xs text-slate-500">
            {res.correct} correct of {res.correct + res.incorrect}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-slate-500">Breakdown</div>
          <div className="mt-1.5 flex items-center gap-3 text-sm font-semibold">
            <span className="text-emerald-700">{res.correct} ✓</span>
            <span className="text-red-600">{res.incorrect} ✗</span>
            <span className="text-slate-500">{res.unattempted} —</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {res.totalQuestions} total questions
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Negative Deducted
          </div>
          <div className="mt-1 text-2xl font-bold text-red-600">
            -{res.negativeMarksDeducted}
          </div>
          <div className="mt-1 text-xs text-slate-500">Penalty from wrong MCQs</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Time &amp; Pace
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {formatDurationHMS(res.totalTimeSpentSec)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Avg {res.avgTimePerQuestionSec}s / question
          </div>
        </div>
      </div>

      {/* Section-wise & Subject-wise Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-base font-semibold text-slate-900">
            Section-Wise Performance
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2 pr-2">Section</th>
                  <th className="py-2 px-2">Score</th>
                  <th className="py-2 px-2">C / W / U</th>
                  <th className="py-2 px-2">Acc%</th>
                  <th className="py-2 pl-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {res.sectionBreakdown.map((sec) => (
                  <tr key={sec.sectionName}>
                    <td className="py-2.5 pr-2 font-semibold text-slate-800">
                      {sec.sectionName}
                    </td>
                    <td className="py-2.5 px-2 font-bold">
                      {sec.marksScored}/{sec.maxMarks}
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="text-emerald-700">{sec.correct}</span> /{' '}
                      <span className="text-red-600">{sec.incorrect}</span> /{' '}
                      <span className="text-slate-500">{sec.unattempted}</span>
                    </td>
                    <td className="py-2.5 px-2">{sec.accuracyPct}%</td>
                    <td className="py-2.5 pl-2 text-right font-mono-code">
                      {formatDurationHMS(sec.totalTimeSec)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-base font-semibold text-slate-900">
            Subject-Wise Performance
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2 pr-2">Subject</th>
                  <th className="py-2 px-2">Score</th>
                  <th className="py-2 px-2">C / W / U</th>
                  <th className="py-2 px-2">Acc%</th>
                  <th className="py-2 pl-2 text-right">Neg.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {res.subjectBreakdown.map((sub) => (
                  <tr key={sub.sectionName}>
                    <td className="py-2.5 pr-2 font-semibold text-slate-800">
                      {sub.sectionName}
                    </td>
                    <td className="py-2.5 px-2 font-bold">
                      {sub.marksScored}/{sub.maxMarks}
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="text-emerald-700">{sub.correct}</span> /{' '}
                      <span className="text-red-600">{sub.incorrect}</span> /{' '}
                      <span className="text-slate-500">{sub.unattempted}</span>
                    </td>
                    <td className="py-2.5 px-2">{sub.accuracyPct}%</td>
                    <td className="py-2.5 pl-2 text-right text-red-600">
                      -{sub.negativeDeducted}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Question-by-Question Review */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <h3 className="text-base font-semibold text-slate-900">
            Detailed Question Review ({filteredEvaluations.length})
          </h3>
          <div className="flex gap-1.5 text-xs">
            {(['all', 'incorrect', 'unattempted', 'correct'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setQuestionFilter(tab)}
                className={`rounded-md px-3 py-1 font-medium capitalize ${
                  questionFilter === tab
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {filteredEvaluations.map((ev, idx) => {
            const q = questionsMap.get(ev.questionId);
            if (!q) return null;

            return (
              <div
                key={ev.questionId}
                className={`rounded-xl border p-4 ${
                  ev.isCorrect === true
                    ? 'border-emerald-200 bg-emerald-50/20'
                    : ev.isCorrect === false && ev.attempted
                      ? 'border-red-200 bg-red-50/20'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    {ev.isCorrect === true ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : ev.isCorrect === false && ev.attempted ? (
                      <XCircle className="h-4 w-4 text-red-600" />
                    ) : (
                      <MinusCircle className="h-4 w-4 text-slate-400" />
                    )}
                    <span className="font-bold text-slate-900">
                      Q.{idx + 1} ({q.source.originalQuestionLabel || `Lib #${q.questionNumber}`})
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                      {q.section} • {q.subject} • {q.questionType}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => onToggleBookmark(q.id)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
                        (studentProfile.bookmarkedQuestionIds || []).includes(q.id)
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                      title="Bookmark for revision"
                    >
                      <Bookmark className="h-3 w-3" />
                      {(studentProfile.bookmarkedQuestionIds || []).includes(q.id)
                        ? 'Bookmarked'
                        : 'Bookmark'}
                    </button>
                    <button
                      onClick={() => {
                        setReportingQuestion(q);
                        setReportDesc('');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-red-50 hover:text-red-700"
                      title="Report an issue with this question or answer key"
                    >
                      <Flag className="h-3 w-3" />
                      Report
                    </button>
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Clock className="h-3.5 w-3.5" />
                      {ev.timeSpentSec}s
                    </span>
                    <span
                      className={`font-bold ${
                        ev.isCorrect === null
                          ? 'text-amber-700'
                          : ev.marksAwarded > 0
                            ? 'text-emerald-700'
                            : ev.marksAwarded < 0
                              ? 'text-red-600'
                              : 'text-slate-600'
                      }`}
                    >
                      {ev.isCorrect === null
                        ? 'Ungraded (Key Missing)'
                        : `${ev.marksAwarded > 0 ? '+' : ''}${Number(
                            ev.marksAwarded.toFixed(2)
                          )} marks`}
                    </span>
                  </div>
                </div>
                {q.source.pdfName && (
                  <div className="mt-1 text-[11px] text-slate-500">
                    Source: {q.source.pdfName} • Page {q.source.pageNumbers.join(', ')}
                  </div>
                )}

                {q.passageText && (
                  <details className="mt-2 rounded border border-slate-200 bg-slate-50 p-2.5 text-xs">
                    <summary className="cursor-pointer font-semibold text-slate-700">
                      View Shared Passage / Caselet
                    </summary>
                    <div className="mt-2 text-slate-700">
                      <MathText text={q.passageText} />
                    </div>
                  </details>
                )}

                <div className="mt-2.5 text-sm text-slate-900">
                  <MathText text={q.promptText} />
                </div>

                {q.options && q.options.length > 0 && (
                  <div className="mt-2 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                    {q.options.map((opt) => (
                      <div
                        key={opt.label}
                        className="rounded border border-slate-200 bg-white px-2.5 py-1.5"
                      >
                        <strong className="mr-1.5">({opt.label})</strong>
                        <MathText text={opt.text} />
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-6 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <div>
                    <span className="text-slate-500">Your Answer: </span>
                    <strong
                      className={
                        ev.isCorrect === true
                          ? 'text-emerald-700'
                          : ev.isCorrect === false && ev.attempted
                            ? 'text-red-600'
                            : 'text-slate-700'
                      }
                    >
                      {ev.studentAnswerDisplay}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Correct Answer: </span>
                    <strong className="text-emerald-700">{ev.correctAnswerDisplay}</strong>
                  </div>
                </div>

                {q.explanation && (
                  <div className="mt-2.5 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3 text-xs text-slate-700">
                    <strong className="text-indigo-900">Explanation: </strong>
                    <MathText text={q.explanation} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Report Incorrect Question Modal */}
      {reportingQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Report Issue &mdash; Q.{reportingQuestion.questionNumber}
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Reports go directly to the Editorial Admin inbox for review.
            </p>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block">
                <span className="font-medium text-slate-700">Issue Type</span>
                <select
                  value={reportCategory}
                  onChange={(e) =>
                    setReportCategory(
                      e.target.value as QuestionIssueReport['category']
                    )
                  }
                  className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-2"
                >
                  <option value="wrong_key">Incorrect Answer Key</option>
                  <option value="missing_diagram">Missing / Unclear Diagram</option>
                  <option value="typo_or_formula">Text / Formula Typo</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <label className="block">
                <span className="font-medium text-slate-700">Details</span>
                <textarea
                  rows={3}
                  value={reportDesc}
                  onChange={(e) => setReportDesc(e.target.value)}
                  placeholder="Describe the discrepancy or expected answer..."
                  className="mt-1 w-full rounded border border-slate-300 p-2.5 text-xs"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setReportingQuestion(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                disabled={!reportDesc.trim()}
                onClick={async () => {
                  const rep: QuestionIssueReport = {
                    id: `rep-${Date.now()}`,
                    paperId: reportingQuestion.source.paperId || activeAttempt.paperId,
                    questionId: reportingQuestion.id,
                    questionNumber: reportingQuestion.questionNumber,
                    reportedByProfileId: studentProfile.id,
                    reportedByName: studentProfile.name,
                    category: reportCategory,
                    description: reportDesc.trim(),
                    status: 'open',
                    createdAt: Date.now(),
                  };
                  await saveQuestionReport(rep);
                  setReportingQuestion(null);
                  setReportSentBanner(
                    `Reported Q.${rep.questionNumber} to Editorial Admin.`
                  );
                  onRefresh();
                }}
                className="rounded-lg bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
              >
                Submit Report
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import {
  Activity,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  FileSearch,
  Library,
  Play,
  Target,
} from 'lucide-react';
import type {
  ExamAttempt,
  PastPaperRecord,
  QuestionRecord,
  StudentProfile,
} from '../types/exam';
import { formatDurationHMS } from '../utils/formatters';

interface OverviewViewProps {
  studentProfile: StudentProfile;
  papers: PastPaperRecord[];
  questions: QuestionRecord[];
  attempts: ExamAttempt[];
  onNavigate: (
    tab:
      | 'overview'
      | 'branches'
      | 'papers'
      | 'library'
      | 'upload'
      | 'admin'
      | 'mocks'
      | 'results'
      | 'settings'
      | 'about'
  ) => void;
  onStartPaperCbt: (paper: PastPaperRecord) => void;
  onStartQuickRevision: (questionIds: string[], title: string) => void;
  onResumeAttempt: (attempt: ExamAttempt) => void;
  onViewAttemptResult: (attemptId: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  studentProfile,
  papers,
  questions,
  attempts,
  onNavigate,
  onStartPaperCbt,
  onStartQuickRevision,
  onResumeAttempt,
  onViewAttemptResult,
}) => {
  // Strictly scope all student stats to the active studentProfile!
  const profileAttempts = attempts.filter(
    (a) => a.studentProfileId === studentProfile.id
  );
  const submittedAttempts = profileAttempts.filter(
    (a) => a.status === 'submitted' && a.result
  );
  const unfinishedAttempts = profileAttempts.filter(
    (a) => a.status === 'in_progress'
  );

  const activeBranchCode = studentProfile.gateBranch || 'EE';
  const extractedPaperQuestions = questions.filter((q) => {
    if (q.archived || q.source.isSample) return false;
    if (studentProfile.examTrack === 'CAT') return q.examType === 'CAT';
    return q.examType !== 'CAT' && (q.branchCode || q.source.branchCode || 'EE') === activeBranchCode;
  });
  const trackPapers = papers.filter((p) => {
    if (p.editorialStatus !== 'published') return false;
    return studentProfile.examTrack === 'CAT'
      ? p.examType === 'CAT'
      : p.examType !== 'CAT' && p.discipline === activeBranchCode;
  });
  const readyPapers = trackPapers;

  const bookmarkedIds = (studentProfile.bookmarkedQuestionIds || []).filter((id) =>
    questions.some((q) => q.id === id)
  );
  const mistakeIds = Array.from(
    new Set(
      submittedAttempts.flatMap((a) =>
        (a.result?.questionEvaluations || [])
          .filter((ev) => ev.attempted && ev.isCorrect === false)
          .map((ev) => ev.questionId)
      )
    )
  ).filter((id) => questions.some((q) => q.id === id));

  let totalCorrect = 0;
  let totalKeyedAttempted = 0;
  let totalTimeSec = 0;
  let totalQsEvaluated = 0;

  const subjectPerfMap = new Map<
    string,
    { subject: string; correct: number; attempted: number; total: number }
  >();

  for (const att of submittedAttempts) {
    const res = att.result!;
    totalCorrect += res.correct;
    totalKeyedAttempted += res.correct + res.incorrect;
    totalTimeSec += res.totalTimeSpentSec;
    totalQsEvaluated += res.totalQuestions;

    for (const sub of res.subjectBreakdown) {
      const prev = subjectPerfMap.get(sub.sectionName) || {
        subject: sub.sectionName,
        correct: 0,
        attempted: 0,
        total: 0,
      };
      prev.correct += sub.correct;
      prev.attempted += sub.correct + sub.incorrect;
      prev.total += sub.totalQuestions;
      subjectPerfMap.set(sub.sectionName, prev);
    }
  }

  const overallAccuracy =
    totalKeyedAttempted > 0
      ? ((totalCorrect / totalKeyedAttempted) * 100).toFixed(1)
      : '—';
  const avgTimePerQuestion =
    totalQsEvaluated > 0 ? `${Math.round(totalTimeSec / totalQsEvaluated)}s` : '—';

  const subjectPerf = Array.from(subjectPerfMap.values()).sort(
    (a, b) => b.total - a.total
  );

  return (
    <div className="space-y-6">
      {/* Student Profile Welcome Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">
              Welcome, {studentProfile.name}
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                studentProfile.examTrack === 'GATE_EE'
                  ? 'bg-blue-50 text-blue-700'
                  : 'bg-purple-50 text-purple-700'
              }`}
            >
              {studentProfile.examTrack === 'GATE_EE'
                ? `GATE ${activeBranchCode} Track`
                : 'CAT Track'}
            </span>
            {studentProfile.isLocalDemo && (
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                LOCAL BROWSER DEMO PROFILE
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Roll ID: {studentProfile.rollNumber} • Progress, attempts, and scores shown below belong strictly to this profile on this browser.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {studentProfile.examTrack !== 'CAT' && (
            <button
              onClick={() => onNavigate('branches')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Change Branch ({activeBranchCode})
            </button>
          )}
          <button
            onClick={() => onNavigate('papers')}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Library className="h-4 w-4" />
            Browse {studentProfile.examTrack === 'GATE_EE' ? `GATE ${activeBranchCode}` : 'CAT'} Past Papers
          </button>
        </div>
      </div>

      {/* Continue Unfinished Test Banner */}
      {unfinishedAttempts.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                Unfinished Exam Session ({studentProfile.name})
              </div>
              <div className="mt-1 text-base font-semibold text-slate-900">
                {unfinishedAttempts[0].testTitle}
              </div>
              <div className="text-xs text-slate-600">
                Last saved {new Date(unfinishedAttempts[0].lastSavedAt).toLocaleString()}
              </div>
            </div>
            <button
              onClick={() => onResumeAttempt(unfinishedAttempts[0])}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
            >
              <Play className="h-4 w-4" />
              Continue Unfinished Test
            </button>
          </div>
        </div>
      )}

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Extracted Past Papers
            </span>
            <BookOpen className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">
            {papers.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {readyPapers.length} ready • {extractedPaperQuestions.length} extracted PYQs
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Completed Attempts
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">
            {submittedAttempts.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {unfinishedAttempts.length} unfinished in this profile
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Profile Accuracy
            </span>
            <Target className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">
            {overallAccuracy === '—' ? '—' : `${overallAccuracy}%`}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {totalCorrect} correct of {totalKeyedAttempted} keyed answers
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Avg Time / Question
            </span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 text-3xl font-bold text-slate-900">{avgTimePerQuestion}</div>
          <div className="mt-1 text-xs text-slate-500">
            Total study time: {formatDurationHMS(totalTimeSec)}
          </div>
        </div>
      </div>

      {/* Bookmarks & Suggested Revision Bar */}
      {(bookmarkedIds.length > 0 || mistakeIds.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {mistakeIds.length > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
              <div>
                <div className="text-xs font-bold uppercase text-amber-900">
                  Suggested Mistake Revision
                </div>
                <div className="mt-0.5 text-xs text-amber-800">
                  {mistakeIds.length} incorrect question(s) across your attempts ready to retry.
                </div>
              </div>
              <button
                onClick={() =>
                  onStartQuickRevision(
                    mistakeIds,
                    `Suggested Mistake Revision (${mistakeIds.length} Qs)`
                  )
                }
                className="shrink-0 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
              >
                Practice Mistakes
              </button>
            </div>
          )}

          {bookmarkedIds.length > 0 && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-4">
              <div>
                <div className="text-xs font-bold uppercase text-indigo-900">
                  Bookmarked Questions
                </div>
                <div className="mt-0.5 text-xs text-indigo-800">
                  {bookmarkedIds.length} saved question(s) bookmarked for targeted revision.
                </div>
              </div>
              <button
                onClick={() =>
                  onStartQuickRevision(
                    bookmarkedIds,
                    `Bookmarked Revision (${bookmarkedIds.length} Qs)`
                  )
                }
                className="shrink-0 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Drill Bookmarks
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main 2-column grid: Past Papers Ready + Subject Performance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              {studentProfile.examTrack === 'GATE_EE' ? `GATE ${activeBranchCode}` : 'CAT'} Past Papers
            </h3>
            <button
              onClick={() => onNavigate('papers')}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
            >
              Open Catalog <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-4 space-y-3">
            {trackPapers.slice(0, 4).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5 hover:border-indigo-300"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-slate-900">
                    {p.title}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {p.questionCount} Qs • Key: {p.answerKeyStatus} • {p.extractionStatus === 'ready' ? 'Ready' : 'Needs Review'}
                  </div>
                </div>
                <button
                  onClick={() => onStartPaperCbt(p)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  Start CBT
                </button>
              </div>
            ))}
            {trackPapers.length === 0 && (
              <div className="rounded-lg border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
                No {studentProfile.examTrack === 'GATE_EE' ? `GATE ${activeBranchCode}` : 'CAT'} papers extracted yet.
                <div className="mt-3">
                  <button
                    onClick={() => onNavigate('papers')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
                  >
                    <FileSearch className="h-3.5 w-3.5" />
                    Extract from Past Papers
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Subject & Section Performance */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-6">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              Topic &amp; Subject Trends ({studentProfile.name})
            </h3>
            <Activity className="h-4 w-4 text-slate-400" />
          </div>
          {subjectPerf.length === 0 ? (
            <div className="mt-6 rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
              Complete a past paper or mock test under this profile to view subject accuracy trends.
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {subjectPerf.slice(0, 6).map((s) => {
                const pct = s.attempted > 0 ? Math.round((s.correct / s.attempted) * 100) : 0;
                return (
                  <div key={s.subject}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{s.subject}</span>
                      <span className="text-slate-600">
                        {s.correct}/{s.attempted} correct ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-indigo-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Recent Attempts Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900">
            Completed Attempts ({submittedAttempts.length})
          </h3>
          <button
            onClick={() => onNavigate('results')}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            View All Results
          </button>
        </div>
        {submittedAttempts.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No completed attempts for {studentProfile.name} yet.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <th className="py-2 pr-4">Paper / Test Name</th>
                  <th className="py-2 pr-4">Exam</th>
                  <th className="py-2 pr-4">Score</th>
                  <th className="py-2 pr-4">Accuracy</th>
                  <th className="py-2 pr-4">Date</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submittedAttempts.slice(0, 6).map((att) => (
                  <tr key={att.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-medium text-slate-900">
                      {att.testTitle}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600">{att.examType}</td>
                    <td className="py-2.5 pr-4 font-semibold text-slate-900">
                      {att.result?.totalMarks} / {att.result?.maxMarks}
                      {att.result?.scoringIncomplete ? ' *' : ''}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600">
                      {att.result?.accuracyPct}%
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-500">
                      {new Date(att.submittedAt || att.startedAt).toLocaleDateString()}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        onClick={() => onViewAttemptResult(att.id)}
                        className="text-xs font-semibold text-indigo-600 hover:underline"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Download,
  FileText,
  KeyRound,
  Layers,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  ExamAttempt,
  PastPaperRecord,
  QuestionRecord,
  StudentProfile,
} from '../types/exam';
import { getGateBranch } from '../data/gateBranches';
import type { CatalogPaperSource } from '../pdf/paperBuilder';
import { getPdfFile } from '../storage/db';
import { formatBytes } from '../utils/formatters';

interface PastPapersViewProps {
  studentProfile: StudentProfile;
  papers: PastPaperRecord[];
  questions: QuestionRecord[];
  attempts: ExamAttempt[];
  workspaceCatalog: CatalogPaperSource[];
  onStartPaperCbt: (
    paper: PastPaperRecord,
    allowUnscoredPractice?: boolean,
    sectionShortName?: string,
    topicFilter?: string
  ) => void;
  onResumeAttempt: (attempt: ExamAttempt) => void;
  onViewAttemptResult: (attemptId: string) => void;
  onChangeBranch: () => void;
  onOpenEditorialAdmin: () => void;
}

export const PastPapersView: React.FC<PastPapersViewProps> = ({
  studentProfile,
  papers,
  questions,
  attempts,
  workspaceCatalog,
  onStartPaperCbt,
  onResumeAttempt,
  onViewAttemptResult,
  onChangeBranch,
  onOpenEditorialAdmin,
}) => {
  const isCatTrack = studentProfile.examTrack === 'CAT';
  const activeBranchCode = studentProfile.gateBranch || 'EE';
  const activeBranch = getGateBranch(activeBranchCode);

  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [slotFilter, setSlotFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [topicPracticePaper, setTopicPracticePaper] =
    useState<PastPaperRecord | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<string>('');
  const [unscoredConfirmPaper, setUnscoredConfirmPaper] =
    useState<PastPaperRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setYearFilter('ALL');
    setSlotFilter('ALL');
  }, [studentProfile.examTrack, activeBranchCode]);

  // Student catalog strictly shows ONLY PUBLISHED papers for the selected track & branch!
  const publishedForTrack = React.useMemo(() => {
    return papers
      .filter((p) => {
        if (p.editorialStatus !== 'published') return false;
        if (isCatTrack) return p.examType === 'CAT' || p.discipline === 'CAT';
        return (
          p.examType !== 'CAT' &&
          p.discipline.toUpperCase() === activeBranchCode.toUpperCase()
        );
      })
      .sort((a, b) => {
        if ((b.year ?? 0) !== (a.year ?? 0)) return (b.year ?? 0) - (a.year ?? 0);
        return (a.slot || a.title).localeCompare(b.slot || b.title);
      });
  }, [papers, isCatTrack, activeBranchCode]);

  const unpublishedSourceCount = React.useMemo(() => {
    const publishedIds = new Set(publishedForTrack.map((p) => p.id));
    return workspaceCatalog.filter((w) => {
      if (publishedIds.has(w.catalogId)) return false;
      if (isCatTrack) return w.examType === 'CAT';
      return (
        w.examType !== 'CAT' &&
        w.discipline.toUpperCase() === activeBranchCode.toUpperCase()
      );
    }).length;
  }, [workspaceCatalog, publishedForTrack, isCatTrack, activeBranchCode]);

  const distinctYears = React.useMemo(
    () =>
      Array.from(
        new Set(publishedForTrack.map((p) => p.year).filter(Boolean) as number[])
      ).sort((a, b) => b - a),
    [publishedForTrack]
  );

  const distinctSlots = React.useMemo(
    () =>
      Array.from(
        new Set(publishedForTrack.map((p) => p.slot).filter(Boolean) as string[])
      ).sort(),
    [publishedForTrack]
  );

  const visiblePapers = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publishedForTrack.filter((p) => {
      if (yearFilter !== 'ALL' && String(p.year) !== yearFilter) return false;
      if (slotFilter !== 'ALL' && p.slot !== slotFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.sourcePdfName} ${p.discipline} ${p.year || ''} ${p.slot || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [publishedForTrack, yearFilter, slotFilter, searchQuery]);

  async function handleDownloadPdf(paper: PastPaperRecord) {
    setErrorMsg(null);
    if (paper.sourceRelativePath) {
      const link = document.createElement('a');
      link.href = `/api/local-pdf?path=${encodeURIComponent(paper.sourceRelativePath)}&download=1`;
      link.download = paper.sourcePdfName;
      link.click();
      return;
    }
    if (paper.sourcePdfId) {
      const storedPdf = await getPdfFile(paper.sourcePdfId);
      if (storedPdf && storedPdf.blob.size > 0) {
        const url = URL.createObjectURL(storedPdf.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = paper.sourcePdfName;
        link.click();
        URL.revokeObjectURL(url);
        return;
      }
    }
    setErrorMsg(`Source PDF "${paper.sourcePdfName}" is not available for download.`);
  }

  function handleLaunchClick(paper: PastPaperRecord) {
    if (paper.answerKeyStatus === 'missing') {
      setUnscoredConfirmPaper(paper);
      return;
    }
    onStartPaperCbt(paper, false);
  }

  const topicChoicesForModal = React.useMemo(() => {
    if (!topicPracticePaper) return [];
    const qs = questions.filter((q) => q.source.paperId === topicPracticePaper.id);
    const counts = new Map<string, number>();
    for (const q of qs) {
      const subj = q.subject || 'General';
      counts.set(subj, (counts.get(subj) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [topicPracticePaper, questions]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  isCatTrack
                    ? 'bg-purple-100 text-purple-800'
                    : 'bg-blue-100 text-blue-800'
                }`}
              >
                {isCatTrack ? 'CAT Track' : `${activeBranch.shortLabel} (${activeBranch.code})`}
              </span>
              <h2 className="text-xl font-semibold text-slate-900">
                {isCatTrack
                  ? 'CAT Published Past Papers'
                  : `GATE ${activeBranch.name} (${activeBranch.code}) Past Papers`}
              </h2>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {isCatTrack
                ? 'Choose a published CAT paper by year and slot for full-length or VARC / DILR / QA sectional CBT practice.'
                : `Showing only reviewed & published ${activeBranch.shortLabel} papers. Your attempts across branches are retained when switching.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isCatTrack && (
              <button
                onClick={onChangeBranch}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-600" />
                Change Branch
              </button>
            )}
            <button
              onClick={onOpenEditorialAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Editorial Queue ({unpublishedSourceCount} pending)
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-5 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              aria-label="Search published papers"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search year, slot, or filename..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 text-xs"
            />
          </div>

          <select
            aria-label="Filter by year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
          >
            <option value="ALL">All Published Years ({distinctYears.length})</option>
            {distinctYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>

          {isCatTrack && (
            <select
              aria-label="Filter by slot"
              value={slotFilter}
              onChange={(e) => setSlotFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
            >
              <option value="ALL">All Slots</option>
              {distinctSlots.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>

        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* Published Papers Grid */}
      {visiblePapers.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visiblePapers.map((paper) => {
            const profileAttempts = attempts.filter(
              (a) =>
                a.studentProfileId === studentProfile.id && a.paperId === paper.id
            );
            const unfinishedAttempt = profileAttempts.find(
              (a) => a.status === 'in_progress'
            );
            const latestSubmitted = profileAttempts.find(
              (a) => a.status === 'submitted'
            );

            return (
              <div
                key={paper.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                      <span
                        className={`rounded px-2 py-0.5 ${
                          paper.discipline === 'CAT'
                            ? 'bg-purple-50 text-purple-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {paper.discipline === 'CAT'
                          ? 'CAT'
                          : `GATE ${paper.discipline}`}
                      </span>
                      {paper.year && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                          {paper.year}
                        </span>
                      )}
                      {paper.slot && (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-700">
                          {paper.slot}
                        </span>
                      )}
                    </div>

                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      Published
                    </span>
                  </div>

                  {paper.isUnofficialOrReconstructed && (
                    <div className="mt-2 inline-block rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                      UNOFFICIAL / RECONSTRUCTED PAPER
                    </div>
                  )}

                  <h3 className="mt-2.5 text-base font-semibold text-slate-900">
                    {paper.title}
                  </h3>
                  <p
                    className="mt-0.5 truncate text-xs text-slate-500"
                    title={paper.sourcePdfName}
                  >
                    <FileText className="mr-1 inline h-3 w-3" />
                    {paper.sourcePdfName} ({formatBytes(paper.fileSizeBytes)})
                  </p>

                  <div className="mt-3 space-y-1.5 rounded-lg bg-slate-50 p-2.5 text-xs">
                    <div className="flex items-center justify-between text-slate-700">
                      <span>Questions:</span>
                      <strong>{paper.questionCount}</strong>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-700">Answer Key:</span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          paper.answerKeyStatus === 'complete'
                            ? 'text-emerald-700'
                            : paper.answerKeyStatus === 'partial'
                              ? 'text-amber-700'
                              : 'text-red-600'
                        }`}
                      >
                        <KeyRound className="h-3 w-3" />
                        {paper.answerKeyStatus === 'complete'
                          ? `Complete (${paper.keyedCount}/${paper.questionCount})`
                          : paper.answerKeyStatus === 'partial'
                            ? `Partial (${paper.keyedCount}/${paper.questionCount})`
                            : 'Missing'}
                      </span>
                    </div>
                    {paper.sections.length > 0 && (
                      <div className="text-[11px] text-slate-500">
                        Sections:{' '}
                        {paper.sections
                          .map((s) => `${s.shortName} (${s.questionIds.length})`)
                          .join(', ')}
                      </div>
                    )}
                  </div>

                  {/* Sectional & Topic Practice Options */}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {paper.sections.length > 1 &&
                      paper.sections.map((sec) => (
                        <button
                          key={sec.id}
                          onClick={() =>
                            onStartPaperCbt(
                              paper,
                              paper.answerKeyStatus === 'missing',
                              sec.shortName
                            )
                          }
                          className="rounded border border-indigo-200 bg-indigo-50/70 px-2 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
                        >
                          {sec.shortName} ({sec.questionIds.length})
                        </button>
                      ))}
                    <button
                      onClick={() => {
                        setTopicPracticePaper(paper);
                        setSelectedTopic('');
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Layers className="h-3 w-3" />
                      Topic Practice
                    </button>
                  </div>
                </div>

                {/* Card Actions: Download PDF, Resume, Take Test, Results */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    onClick={() => handleDownloadPdf(paper)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    title="Download source PDF"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download PDF
                  </button>

                  {unfinishedAttempt && (
                    <button
                      onClick={() => onResumeAttempt(unfinishedAttempt)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Resume
                    </button>
                  )}

                  <button
                    disabled={paper.questionCount === 0}
                    onClick={() => handleLaunchClick(paper)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {paper.answerKeyStatus === 'missing' ? 'Practice' : 'Take Test'}
                  </button>

                  {latestSubmitted && (
                    <button
                      onClick={() => onViewAttemptResult(latestSubmitted.id)}
                      className="w-full rounded-lg border border-indigo-200 bg-indigo-50 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Results ({latestSubmitted.result?.totalMarks}/
                      {latestSubmitted.result?.maxMarks})
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            No Published {isCatTrack ? 'CAT' : `GATE ${activeBranch.code}`} Papers Yet
          </h3>
          <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-slate-600">
            Draft papers remain hidden until reviewed and published by an editor.{' '}
            {unpublishedSourceCount > 0
              ? `There are ${unpublishedSourceCount} supplied ${isCatTrack ? 'CAT' : `GATE ${activeBranch.code}`} source PDF(s) ready in the Editorial Admin queue.`
              : 'Upload a source PDF in Editorial Admin to extract, verify, and publish it.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {!isCatTrack && (
              <button
                onClick={onChangeBranch}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Switch GATE Branch
              </button>
            )}
            <button
              onClick={onOpenEditorialAdmin}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Open Editorial Admin Queue
            </button>
          </div>
        </div>
      )}

      {/* Topic Practice Picker Modal */}
      {topicPracticePaper && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Topic Practice &mdash; {topicPracticePaper.title}
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Launch a focused CBT drill on a single subject from this paper.
            </p>
            <div className="mt-3 max-h-60 overflow-y-auto space-y-1.5">
              {topicChoicesForModal.map(([subj, count]) => (
                <button
                  key={subj}
                  onClick={() => setSelectedTopic(subj)}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    selectedTopic === subj
                      ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-900'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>{subj}</span>
                  <span>{count} Qs</span>
                </button>
              ))}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setTopicPracticePaper(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                disabled={!selectedTopic}
                onClick={() => {
                  const p = topicPracticePaper;
                  const t = selectedTopic;
                  setTopicPracticePaper(null);
                  onStartPaperCbt(
                    p,
                    p.answerKeyStatus === 'missing',
                    undefined,
                    t
                  );
                }}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Start Topic Drill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unscored Practice Confirmation Modal */}
      {unscoredConfirmPaper && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-base font-semibold text-slate-900">
                No Answer Key Imported Yet
              </h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              <strong>{unscoredConfirmPaper.title}</strong> currently has 0 answer keys imported. Launching now runs in <strong>Explicit Unscored Practice Mode</strong> (answers and time spent are still recorded).
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setUnscoredConfirmPaper(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  const p = unscoredConfirmPaper;
                  setUnscoredConfirmPaper(null);
                  onStartPaperCbt(p, true);
                }}
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Start Unscored Practice
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

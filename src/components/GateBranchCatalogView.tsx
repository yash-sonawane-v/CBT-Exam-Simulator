import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Cpu,
  FolderOpen,
  Play,
  RotateCcw,
} from 'lucide-react';
import { GATE_BRANCHES, type GateBranchCode } from '../data/gateBranches';
import type { ExamAttempt, PastPaperRecord, StudentProfile } from '../types/exam';
import type { CatalogPaperSource } from '../pdf/paperBuilder';

interface GateBranchCatalogViewProps {
  studentProfile: StudentProfile;
  papers: PastPaperRecord[];
  workspaceCatalog: CatalogPaperSource[];
  attempts: ExamAttempt[];
  onSelectBranch: (branchCode: GateBranchCode) => void;
  onResumeAttempt: (attempt: ExamAttempt) => void;
  onOpenEditorialImport?: () => void;
}

export const GateBranchCatalogView: React.FC<GateBranchCatalogViewProps> = ({
  studentProfile,
  papers,
  workspaceCatalog,
  attempts,
  onSelectBranch,
  onResumeAttempt,
  onOpenEditorialImport,
}) => {
  const activeBranch = studentProfile.gateBranch || 'EE';

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              GATE Examination Catalog
            </div>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">
              Choose Your GATE Engineering Branch
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Select an official GATE paper code below. Only papers and subject topics for your selected branch will be displayed, and your previous attempts across branches are always preserved.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Current Branch: <strong>GATE {activeBranch}</strong>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {GATE_BRANCHES.map((branch) => {
          const branchWorkspace = workspaceCatalog.filter(
            (w) => w.examType !== 'CAT' && w.discipline === branch.code
          );
          const branchPapers = papers.filter(
            (p) => p.examType !== 'CAT' && p.discipline === branch.code
          );
          const readyPapers = branchPapers.filter(
            (p) => p.editorialStatus === 'published'
          );

          const yearsSet = new Set<number>();
          for (const w of branchWorkspace) if (w.year) yearsSet.add(w.year);
          for (const p of branchPapers) if (p.year) yearsSet.add(p.year);
          const sortedYears = Array.from(yearsSet).sort((a, b) => a - b);

          const unfinished = attempts.find(
            (a) =>
              a.studentProfileId === studentProfile.id &&
              a.status === 'in_progress' &&
              (a.branchCode === branch.code ||
                branchPapers.some((p) => p.id === a.paperId))
          );

          const isSelected = activeBranch === branch.code;

          return (
            <div
              key={branch.code}
              className={`flex flex-col justify-between rounded-xl border bg-white p-6 shadow-xs transition ${
                isSelected
                  ? 'border-indigo-500 ring-2 ring-indigo-100'
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1 text-xs font-bold text-blue-800">
                    <Cpu className="h-3.5 w-3.5" />
                    Code: {branch.code}
                  </span>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                      <CheckCircle2 className="h-3 w-3" />
                      Selected
                    </span>
                  )}
                </div>

                <h3 className="mt-3 text-lg font-bold text-slate-900">
                  {branch.shortLabel} — {branch.name}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {branch.officialDescription}
                </p>

                <div className="mt-4 space-y-2 rounded-lg bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Available Source PDFs:</span>
                    <strong className="text-slate-900">{branchWorkspace.length}</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Ready / Published Papers:</span>
                    <strong
                      className={
                        readyPapers.length > 0 ? 'text-emerald-700' : 'text-amber-700'
                      }
                    >
                      {readyPapers.length} / {Math.max(branchWorkspace.length, branchPapers.length)}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 shrink-0">Years:</span>
                    <span className="truncate font-medium text-slate-800">
                      {sortedYears.length > 0
                        ? `${sortedYears[0]} – ${sortedYears[sortedYears.length - 1]} (${sortedYears.length} yrs)`
                        : 'None uploaded yet'}
                    </span>
                  </div>
                </div>

                {readyPapers.length === 0 && (
                  <div className="mt-3 rounded-lg border border-dashed border-amber-300 bg-amber-50/70 p-2.5 text-[11px] text-amber-900">
                    {branchWorkspace.length > 0
                      ? `${branchWorkspace.length} source PDF(s) available in workspace — extract & review a paper to publish it for CBT practice.`
                      : 'No papers published in this branch yet. Upload or import a paper PDF to begin.'}
                  </div>
                )}
              </div>

              <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
                {unfinished && (
                  <button
                    onClick={() => onResumeAttempt(unfinished)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Continue Practice ({unfinished.testTitle})
                  </button>
                )}

                <button
                  onClick={() => onSelectBranch(branch.code)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  {readyPapers.length > 0 ? (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Open {branch.shortLabel} Past Papers
                    </>
                  ) : (
                    <>
                      <FolderOpen className="h-3.5 w-3.5" />
                      Browse &amp; Extract {branch.shortLabel} Papers
                    </>
                  )}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {onOpenEditorialImport && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-600" />
            <span>
              Looking to extract, review, or upload additional branch PYQs?
            </span>
          </div>
          <button
            onClick={onOpenEditorialImport}
            className="font-semibold text-indigo-600 hover:underline"
          >
            Open Upload &amp; Review PYQs
          </button>
        </div>
      )}
    </div>
  );
};

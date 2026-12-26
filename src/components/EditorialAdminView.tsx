import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileSearch,
  History,
  KeyRound,
  Lock,
  MessageSquareWarning,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import type {
  ExamAttempt,
  ExamProfile,
  ExamType,
  PaperEditorialStatus,
  PastPaperRecord,
  QuestionIssueReport,
  QuestionRecord,
  StoredPdfFile,
} from '../types/exam';
import { GATE_BRANCHES } from '../data/gateBranches';
import { extractQuestionsFromPdf, type PdfExtractionProgress } from '../pdf/pdfExtractor';
import { buildPastPaperRecord, type CatalogPaperSource } from '../pdf/paperBuilder';
import {
  computeBufferSha256,
  computeQuestionFingerprint,
  savePaper,
  savePaperQuestionsReplace,
  savePdfFile,
  saveQuestionReport,
} from '../storage/db';
import { formatBytes } from '../utils/formatters';

interface EditorialAdminViewProps {
  papers: PastPaperRecord[];
  questions: QuestionRecord[];
  profiles: ExamProfile[];
  attempts: ExamAttempt[];
  workspaceCatalog: CatalogPaperSource[];
  skippedDuplicates: string[];
  questionReports: QuestionIssueReport[];
  onRefresh: () => Promise<void>;
  onReviewPaper: (paper: PastPaperRecord) => void;
  onPreviewStudentCbt: (paper: PastPaperRecord) => void;
}

export const EditorialAdminView: React.FC<EditorialAdminViewProps> = ({
  papers,
  questions,
  profiles,
  attempts,
  workspaceCatalog,
  skippedDuplicates,
  questionReports,
  onRefresh,
  onReviewPaper,
  onPreviewStudentCbt,
}) => {
  const [adminTab, setAdminTab] = useState<'catalog' | 'reports' | 'readiness'>(
    'catalog'
  );
  const [examFilter, setExamFilter] = useState<'ALL' | 'EE' | 'EC' | 'IN' | 'CAT'>(
    'ALL'
  );
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'unextracted' | PaperEditorialStatus
  >('ALL');

  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<PdfExtractionProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Publication & Metadata Modal
  const [editingPaperMeta, setEditingPaperMeta] = useState<PastPaperRecord | null>(
    null
  );
  const [metaTitle, setMetaTitle] = useState('');
  const [metaYear, setMetaYear] = useState<string>('');
  const [metaBranch, setMetaBranch] = useState('EE');
  const [metaProvenance, setMetaProvenance] = useState('');
  const [metaUnofficial, setMetaUnofficial] = useState(false);

  // Checklist / Publish Modal
  const [publishCandidate, setPublishCandidate] = useState<PastPaperRecord | null>(
    null
  );
  const [checklistVerifiedSource, setChecklistVerifiedSource] = useState(false);
  const [checklistVerifiedKeys, setChecklistVerifiedKeys] = useState(false);

  // Counts by status & exam/branch
  const summaryMatrix = useMemo(() => {
    const groups = ['EE', 'EC', 'IN', 'CAT'];
    return groups.map((g) => {
      const list = papers.filter((p) =>
        g === 'CAT' ? p.examType === 'CAT' : p.examType !== 'CAT' && p.discipline === g
      );
      const workspaceTotal = workspaceCatalog.filter((w) =>
        g === 'CAT' ? w.examType === 'CAT' : w.examType !== 'CAT' && w.discipline === g
      ).length;
      return {
        code: g,
        workspaceTotal,
        draft: list.filter((p) => p.editorialStatus === 'draft').length,
        reviewed: list.filter((p) => p.editorialStatus === 'reviewed').length,
        published: list.filter((p) => p.editorialStatus === 'published').length,
        archived: list.filter((p) => p.editorialStatus === 'archived').length,
      };
    });
  }, [papers, workspaceCatalog]);

  const combinedQueue = useMemo(() => {
    const storedById = new Map(papers.map((p) => [p.id, p]));
    const rows: Array<{
      id: string;
      title: string;
      examType: ExamType;
      discipline: string;
      year: number | null;
      slot: string | null;
      sourceRelativePath?: string;
      sourcePdfName: string;
      sizeBytes: number;
      paper?: PastPaperRecord;
    }> = [];

    const seen = new Set<string>();
    for (const w of workspaceCatalog) {
      seen.add(w.catalogId);
      const p = storedById.get(w.catalogId);
      rows.push({
        id: w.catalogId,
        title: p?.title || w.title,
        examType: p?.examType || w.examType,
        discipline: p?.discipline || w.discipline,
        year: p?.year ?? w.year,
        slot: p?.slot ?? w.slot,
        sourceRelativePath: w.relativePath,
        sourcePdfName: p?.sourcePdfName || w.name,
        sizeBytes: p?.fileSizeBytes || w.sizeBytes,
        paper: p,
      });
    }
    for (const p of papers) {
      if (seen.has(p.id)) continue;
      rows.push({
        id: p.id,
        title: p.title,
        examType: p.examType,
        discipline: p.discipline,
        year: p.year,
        slot: p.slot,
        sourceRelativePath: p.sourceRelativePath,
        sourcePdfName: p.sourcePdfName,
        sizeBytes: p.fileSizeBytes,
        paper: p,
      });
    }

    return rows
      .filter((r) => {
        if (examFilter !== 'ALL' && r.discipline !== examFilter) return false;
        const st = r.paper ? r.paper.editorialStatus : 'unextracted';
        if (statusFilter !== 'ALL' && st !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.discipline !== b.discipline) return a.discipline.localeCompare(b.discipline);
        return (b.year ?? 0) - (a.year ?? 0);
      });
  }, [papers, workspaceCatalog, examFilter, statusFilter]);

  async function runExtractionToDraft(
    buf: ArrayBuffer,
    meta: {
      catalogId: string;
      title: string;
      examType: ExamType;
      discipline: string;
      year: number | null;
      slot: string | null;
      sourceRelativePath?: string;
      sourcePdfName: string;
    }
  ) {
    setErrorMsg(null);
    setBannerMsg(null);
    setExtractingId(meta.catalogId);

    try {
      const fileFingerprint = await computeBufferSha256(buf);
      const dupPaper = papers.find(
        (p) => p.fileFingerprint === fileFingerprint && p.id !== meta.catalogId
      );
      if (dupPaper) {
        setErrorMsg(
          `Duplicate detected: "${meta.sourcePdfName}" has identical SHA-256 hash to "${dupPaper.title}".`
        );
        setExtractingId(null);
        setProgress(null);
        return;
      }

      const result = await extractQuestionsFromPdf(buf, meta.sourcePdfName, {
        hintExamType: meta.examType,
        enableOcrForScanned: true,
        autoCaptureDiagrams: true,
        onProgress: setProgress,
      });

      const pdfId = `pdf-${meta.catalogId}-${Date.now()}`;
      const storedPdf: StoredPdfFile = {
        id: pdfId,
        name: meta.sourcePdfName,
        sizeBytes: buf.byteLength,
        fileFingerprint,
        examType: meta.examType,
        discipline: meta.discipline,
        year: meta.year ?? result.detectedYear,
        slot: meta.slot ?? result.detectedSlot ?? undefined,
        pageCount: result.pageCount,
        uploadedAt: Date.now(),
        blob: new Blob([buf], { type: 'application/pdf' }),
        extractedQuestionCount: result.questions.length,
      };
      await savePdfFile(storedPdf);

      const preparedQuestions: QuestionRecord[] = await Promise.all(
        result.questions.map(async (draft) => {
          const fp = await computeQuestionFingerprint({
            examType: draft.examType,
            paperId: meta.catalogId,
            questionNumber: draft.questionNumber,
            promptText: draft.promptText,
            options: draft.options,
          });
          return {
            ...draft,
            branchCode: meta.discipline,
            fingerprint: fp,
            year: meta.year ?? draft.year,
            slot: meta.slot ?? draft.slot,
            source: {
              ...draft.source,
              paperId: meta.catalogId,
              branchCode: meta.discipline,
              pdfId,
              pdfName: meta.sourcePdfName,
            },
          };
        })
      );

      const savedQuestions = await savePaperQuestionsReplace(
        meta.catalogId,
        preparedQuestions
      );

      const existingPaper = papers.find((p) => p.id === meta.catalogId);
      const paperRecord = buildPastPaperRecord({
        paperId: meta.catalogId,
        title: meta.title,
        examType: meta.examType,
        discipline: meta.discipline,
        year: meta.year ?? result.detectedYear,
        slot: meta.slot ?? result.detectedSlot,
        sourceRelativePath: meta.sourceRelativePath,
        sourcePdfId: pdfId,
        sourcePdfName: meta.sourcePdfName,
        fileSizeBytes: buf.byteLength,
        fileFingerprint,
        pageCount: result.pageCount,
        questions: savedQuestions,
        profiles,
        existingPaper,
        extractionWarnings: result.warnings,
        editorialStatus: 'draft',
        editorActionNote: 'Imported to Editorial Draft Queue',
      });

      await savePaper(paperRecord);
      await onRefresh();
      setBannerMsg(
        `Extracted "${paperRecord.title}" as DRAFT (${paperRecord.questionCount} questions, ${paperRecord.keyedCount} keys). Review before publishing to students.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setExtractingId(null);
      setProgress(null);
    }
  }

  async function handleExtractRow(row: (typeof combinedQueue)[number]) {
    if (!row.sourceRelativePath) return;
    setExtractingId(row.id);
    setProgress({
      stage: 'loading',
      currentPage: 0,
      totalPages: 0,
      message: `Loading ${row.sourcePdfName}...`,
    });
    try {
      const res = await fetch(
        `/api/local-pdf?path=${encodeURIComponent(row.sourceRelativePath)}`
      );
      if (!res.ok) throw new Error(`Failed to fetch ${row.sourcePdfName}`);
      const buf = await res.arrayBuffer();
      await runExtractionToDraft(buf, {
        catalogId: row.id,
        title: row.title,
        examType: row.examType,
        discipline: row.discipline,
        year: row.year,
        slot: row.slot,
        sourceRelativePath: row.sourceRelativePath,
        sourcePdfName: row.sourcePdfName,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
      setExtractingId(null);
      setProgress(null);
    }
  }

  async function handleUploadAdminPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const lower = file.name.toLowerCase();
    const yearMatch = lower.match(/\b(199\d|20[0-3]\d)\b/);
    const year = yearMatch ? Number(yearMatch[1]) : null;
    const slotMatch = lower.match(/slot[-\s_]?(\d+)/i);
    const slot = slotMatch ? `Slot ${slotMatch[1]}` : null;
    const isCat = lower.includes('cat');
    const discMatch = file.name.match(/GATE[-_\s]+([A-Z]{2,4})[-_\s]+/i);
    const rawDisc = discMatch ? discMatch[1].toUpperCase() : 'EE';
    const discipline = isCat ? 'CAT' : rawDisc === 'INST' ? 'IN' : rawDisc;
    const examType: ExamType = isCat
      ? 'CAT'
      : discipline === 'EE'
        ? 'GATE_EE'
        : 'GATE';
    const catalogId = `${isCat ? 'cat' : `gate-${discipline.toLowerCase()}`}-${year || Date.now()}${slot ? `-slot-${slotMatch![1]}` : ''}`;

    await runExtractionToDraft(buf, {
      catalogId,
      title: file.name.replace(/\.pdf$/i, ''),
      examType,
      discipline,
      year,
      slot,
      sourcePdfName: file.name,
    });
    e.target.value = '';
  }

  async function handleUpdateEditorialStatus(
    paper: PastPaperRecord,
    nextStatus: PaperEditorialStatus,
    actionNote: string
  ) {
    const now = Date.now();
    const updated: PastPaperRecord = {
      ...paper,
      editorialStatus: nextStatus,
      extractionStatus: nextStatus === 'published' ? 'ready' : paper.extractionStatus,
      publishedAt: nextStatus === 'published' ? now : paper.publishedAt,
      reviewedAt:
        nextStatus === 'reviewed' || nextStatus === 'published'
          ? paper.reviewedAt || now
          : paper.reviewedAt,
      updatedAt: now,
      editorialLog: [
        ...(paper.editorialLog || []),
        {
          id: `ed-${now}`,
          timestamp: now,
          editorName: 'Editorial Admin',
          action: actionNote,
          details: `Status -> ${nextStatus}`,
        },
      ],
    };
    await savePaper(updated);
    await onRefresh();
    setBannerMsg(`Updated "${paper.title}" to ${nextStatus.toUpperCase()}.`);
  }

  async function handleSaveMetadata() {
    if (!editingPaperMeta) return;
    const now = Date.now();
    const updated: PastPaperRecord = {
      ...editingPaperMeta,
      title: metaTitle.trim() || editingPaperMeta.title,
      year: metaYear ? Number(metaYear) : null,
      discipline: metaBranch,
      examType:
        metaBranch === 'CAT' ? 'CAT' : metaBranch === 'EE' ? 'GATE_EE' : 'GATE',
      answerKeyProvenance: metaProvenance.trim() || undefined,
      isUnofficialOrReconstructed: metaUnofficial,
      updatedAt: now,
      editorialLog: [
        ...(editingPaperMeta.editorialLog || []),
        {
          id: `ed-${now}`,
          timestamp: now,
          editorName: 'Editorial Admin',
          action: 'Updated paper metadata & provenance',
          details: `Branch=${metaBranch}, Unofficial=${metaUnofficial}`,
        },
      ],
    };
    await savePaper(updated);
    setEditingPaperMeta(null);
    await onRefresh();
    setBannerMsg(`Saved metadata for "${updated.title}".`);
  }

  const openReportsCount = questionReports.filter((r) => r.status === 'open').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              Content Operations
            </div>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              Editorial Admin Workspace
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Manage import queue, review source PDFs and answer keys, publish approved papers to the student catalog, or withdraw/archive papers without breaking student attempt history.
            </p>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">
            <Upload className="h-4 w-4" />
            Import PDF to Draft Queue
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleUploadAdminPdf}
              className="hidden"
            />
          </label>
        </div>

        {/* Pipeline Summary Matrix */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {summaryMatrix.map((row) => (
            <div
              key={row.code}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs"
            >
              <div className="flex items-center justify-between font-bold text-slate-900">
                <span>{row.code === 'CAT' ? 'CAT' : `GATE ${row.code}`}</span>
                <span className="text-[11px] font-medium text-slate-500">
                  {row.workspaceTotal} source PDFs
                </span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[11px]">
                <div className="rounded bg-white p-1 border border-slate-200">
                  <div className="font-bold text-amber-700">{row.draft}</div>
                  <div className="text-slate-500">Draft</div>
                </div>
                <div className="rounded bg-white p-1 border border-slate-200">
                  <div className="font-bold text-blue-700">{row.reviewed}</div>
                  <div className="text-slate-500">Rev</div>
                </div>
                <div className="rounded bg-white p-1 border border-slate-200">
                  <div className="font-bold text-emerald-700">{row.published}</div>
                  <div className="text-slate-500">Pub</div>
                </div>
                <div className="rounded bg-white p-1 border border-slate-200">
                  <div className="font-bold text-slate-600">{row.archived}</div>
                  <div className="text-slate-500">Arch</div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Sub-tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-200 pt-4 text-xs">
          <button
            onClick={() => setAdminTab('catalog')}
            className={`rounded-lg px-3.5 py-2 font-semibold ${
              adminTab === 'catalog'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Import Queue &amp; Papers ({combinedQueue.length})
          </button>
          <button
            onClick={() => setAdminTab('reports')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold ${
              adminTab === 'reports'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <MessageSquareWarning className="h-3.5 w-3.5" />
            Reported Questions ({openReportsCount} open)
          </button>
          <button
            onClick={() => setAdminTab('readiness')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold ${
              adminTab === 'readiness'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Security, Privacy &amp; Launch Readiness
          </button>
        </div>

        {progress && (
          <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900">
            <div className="flex items-center gap-2 font-semibold">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              {progress.message}
            </div>
          </div>
        )}
        {errorMsg && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {bannerMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{bannerMsg}</span>
          </div>
        )}
      </div>

      {/* TAB 1: IMPORT QUEUE & EDITORIAL PAPER TABLE */}
      {adminTab === 'catalog' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <select
                value={examFilter}
                onChange={(e) =>
                  setExamFilter(e.target.value as 'ALL' | 'EE' | 'EC' | 'IN' | 'CAT')
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              >
                <option value="ALL">All Branches / Exams</option>
                <option value="EE">GATE EE</option>
                <option value="EC">GATE EC</option>
                <option value="IN">GATE IN</option>
                <option value="CAT">CAT</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as 'ALL' | 'unextracted' | PaperEditorialStatus
                  )
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5"
              >
                <option value="ALL">All Editorial States</option>
                <option value="unextracted">Unextracted Source PDFs</option>
                <option value="draft">Draft (Hidden from Students)</option>
                <option value="reviewed">Reviewed (Ready to Publish)</option>
                <option value="published">Published (Live in Catalog)</option>
                <option value="archived">Archived / Withdrawn</option>
              </select>
            </div>

            {skippedDuplicates.length > 0 && (
              <span className="text-[11px] text-slate-500">
                Duplicate check: {skippedDuplicates.length} identical file copy filtered ({skippedDuplicates.join(', ')})
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2.5 pr-3">Paper</th>
                  <th className="py-2.5 px-2">Branch / Exam</th>
                  <th className="py-2.5 px-2">Editorial Status</th>
                  <th className="py-2.5 px-2">Qs / Key</th>
                  <th className="py-2.5 px-2">Attempts</th>
                  <th className="py-2.5 pl-2 text-right">Editorial Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {combinedQueue.map((row) => {
                  const p = row.paper;
                  const attemptCount = attempts.filter((a) => a.paperId === row.id).length;
                  const isExtracting = extractingId === row.id;

                  return (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-900">{row.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.sourcePdfName} ({formatBytes(row.sizeBytes)})
                        </div>
                        {p?.isUnofficialOrReconstructed && (
                          <span className="mt-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            UNOFFICIAL / RECONSTRUCTED
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-2 font-medium">
                        {row.discipline === 'CAT' ? 'CAT' : `GATE ${row.discipline}`}
                        {row.year ? ` (${row.year})` : ''}
                      </td>
                      <td className="py-3 px-2">
                        {!p ? (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600">
                            Unextracted
                          </span>
                        ) : (
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-semibold capitalize ${
                              p.editorialStatus === 'published'
                                ? 'bg-emerald-100 text-emerald-800'
                                : p.editorialStatus === 'reviewed'
                                  ? 'bg-blue-100 text-blue-800'
                                  : p.editorialStatus === 'archived'
                                    ? 'bg-slate-200 text-slate-700'
                                    : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {p.editorialStatus}
                          </span>
                        )}
                        {p?.publishedAt && p.editorialStatus === 'published' && (
                          <div className="mt-0.5 text-[10px] text-slate-400">
                            Pub: {new Date(p.publishedAt).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-2">
                        {p ? (
                          <div>
                            <strong>{p.questionCount}</strong> Qs &bull;{' '}
                            <span
                              className={
                                p.answerKeyStatus === 'complete'
                                  ? 'text-emerald-700 font-semibold'
                                  : p.answerKeyStatus === 'partial'
                                    ? 'text-amber-700 font-semibold'
                                    : 'text-red-600 font-semibold'
                              }
                            >
                              {p.keyedCount}/{p.questionCount} keys
                            </span>
                            {p.flaggedCount > 0 && (
                              <div className="text-[10px] text-amber-700">
                                {p.flaggedCount} flagged
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">&mdash;</span>
                        )}
                      </td>
                      <td className="py-3 px-2 text-slate-600">{attemptCount}</td>
                      <td className="py-3 pl-2 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          {!p ? (
                            <button
                              disabled={isExtracting || extractingId !== null}
                              onClick={() => handleExtractRow(row)}
                              className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                            >
                              <Sparkles className="h-3 w-3" />
                              {isExtracting ? 'Extracting...' : 'Extract to Draft'}
                            </button>
                          ) : (
                            <>
                              <button
                                onClick={() => onReviewPaper(p)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <FileSearch className="h-3 w-3" />
                                Edit / Keys
                              </button>
                              <button
                                onClick={() => {
                                  setEditingPaperMeta(p);
                                  setMetaTitle(p.title);
                                  setMetaYear(p.year ? String(p.year) : '');
                                  setMetaBranch(p.discipline);
                                  setMetaProvenance(p.answerKeyProvenance || '');
                                  setMetaUnofficial(Boolean(p.isUnofficialOrReconstructed));
                                }}
                                className="rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100"
                              >
                                Metadata
                              </button>
                              <button
                                onClick={() => onPreviewStudentCbt(p)}
                                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 font-semibold text-blue-700 hover:bg-blue-100"
                              >
                                <Eye className="h-3 w-3" />
                                Preview
                              </button>
                              {p.editorialStatus !== 'published' ? (
                                <button
                                  onClick={() => {
                                    setPublishCandidate(p);
                                    setChecklistVerifiedSource(true);
                                    setChecklistVerifiedKeys(p.keyedCount > 0);
                                  }}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                                >
                                  <Send className="h-3 w-3" />
                                  Publish
                                </button>
                              ) : (
                                <button
                                  onClick={() =>
                                    handleUpdateEditorialStatus(
                                      p,
                                      'draft',
                                      'Withdrawn from student catalog to Draft'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 font-semibold text-amber-800 hover:bg-amber-100"
                                  title="Remove from student catalog while keeping attempt history"
                                >
                                  <Undo2 className="h-3 w-3" />
                                  Withdraw
                                </button>
                              )}
                              {p.editorialStatus !== 'archived' && (
                                <button
                                  onClick={() =>
                                    handleUpdateEditorialStatus(
                                      p,
                                      'archived',
                                      'Archived paper (historical attempts retained)'
                                    )
                                  }
                                  className="rounded border border-slate-300 p-1 text-slate-500 hover:bg-slate-100"
                                  title="Archive"
                                >
                                  <Archive className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: REPORTED QUESTIONS */}
      {adminTab === 'reports' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
          <h3 className="text-base font-semibold text-slate-900">
            Student Question Issue Reports ({questionReports.length})
          </h3>
          {questionReports.length === 0 ? (
            <p className="text-sm text-slate-500">
              No question issues reported yet. Students can report errors from Results Review or inside Practice Mode.
            </p>
          ) : (
            <div className="space-y-2.5">
              {questionReports.map((rep) => (
                <div
                  key={rep.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3.5 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 font-semibold uppercase ${
                          rep.status === 'open'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {rep.status}
                      </span>
                      <span className="font-bold text-slate-900">
                        Q.{rep.questionNumber} ({rep.category})
                      </span>
                      <span className="text-slate-500">
                        by {rep.reportedByName} &bull;{' '}
                        {new Date(rep.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700">{rep.description}</p>
                  </div>

                  <div className="flex gap-2">
                    {rep.paperId && (
                      <button
                        onClick={() => {
                          const p = papers.find((x) => x.id === rep.paperId);
                          if (p) onReviewPaper(p);
                        }}
                        className="rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Open Paper in Editor
                      </button>
                    )}
                    {rep.status === 'open' && (
                      <button
                        onClick={async () => {
                          await saveQuestionReport({ ...rep, status: 'resolved' });
                          await onRefresh();
                        }}
                        className="rounded bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700"
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SECURITY, PRIVACY & LAUNCH READINESS */}
      {adminTab === 'readiness' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-red-200 bg-red-50/70 p-5 text-xs text-red-950">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Lock className="h-4 w-4 text-red-700" />
              Mandatory Launch Blocker: Independent Security &amp; Privacy Specialist Review
            </div>
            <p className="mt-1.5 leading-relaxed">
              Current local demo profiles and browser IndexedDB storage are a <strong>single-browser prototype only</strong>. They do NOT provide production user authentication, cross-device persistence, or server-side authorization. Before any public launch with hosted student accounts, a qualified independent specialist must review authentication, session management, data privacy, and PDF upload sanitization.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-base font-semibold text-slate-900">
              Staged Launch Readiness Checklist
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              See [LAUNCH_PLAN_AND_OPERATIONS.md] in the repository root for full hosting cost estimates, backup rehearsal steps, rollback plan, and decision log.
            </p>
            <div className="mt-4 space-y-2.5 text-xs">
              {[
                {
                  stage: 'Stage A: Local Acceptance',
                  item: 'Verify EE, EC, IN, and CAT paper extraction, answer keys, refresh recovery, and profile isolation locally.',
                  owner: 'Yash Sonawane',
                  status: 'In Verification',
                },
                {
                  stage: 'Stage B: Small Student Pilot',
                  item: 'Verify content licensing/permissions for Cracku & GATE PDFs, configure server-backed DB/auth if multi-device sync is enabled, run backup/restore rehearsal.',
                  owner: 'Yash Sonawane',
                  status: 'Pending Owner Approval',
                },
                {
                  stage: 'Stage C: Public Launch Gate',
                  item: 'Independent Security & Privacy Specialist sign-off + WCAG keyboard/accessibility audit + hosting budget approval.',
                  owner: 'External Security Reviewer + Owner',
                  status: 'Blocked (Required Before Public Release)',
                },
              ].map((row, idx) => (
                <div
                  key={idx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3.5"
                >
                  <div>
                    <div className="font-bold text-slate-900">{row.stage}</div>
                    <div className="mt-0.5 text-slate-600">{row.item}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      Owner: {row.owner}
                    </div>
                  </div>
                  <span className="rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-800">
                    {row.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Metadata Editor Modal */}
      {editingPaperMeta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Edit Paper Metadata &amp; Provenance
            </h3>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block">
                <span className="font-medium text-slate-700">Paper Title</span>
                <input
                  type="text"
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-medium text-slate-700">Year</span>
                  <input
                    type="number"
                    value={metaYear}
                    onChange={(e) => setMetaYear(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">Branch / Exam</span>
                  <select
                    value={metaBranch}
                    onChange={(e) => setMetaBranch(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {GATE_BRANCHES.map((b) => (
                      <option key={b.code} value={b.code}>
                        GATE {b.code} ({b.name})
                      </option>
                    ))}
                    <option value="CAT">CAT</option>
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="font-medium text-slate-700">
                  Answer-Key Provenance
                </span>
                <input
                  type="text"
                  value={metaProvenance}
                  onChange={(e) => setMetaProvenance(e.target.value)}
                  placeholder="e.g. Official IISc Bengaluru GATE 2024 Final Key"
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="flex cursor-pointer items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={metaUnofficial}
                  onChange={(e) => setMetaUnofficial(e.target.checked)}
                />
                <span>Mark as Unofficial / Memory-Based / Reconstructed Paper</span>
              </label>

              {editingPaperMeta.editorialLog &&
                editingPaperMeta.editorialLog.length > 0 && (
                  <div className="rounded border border-slate-200 bg-slate-50 p-2.5">
                    <div className="mb-1 flex items-center gap-1 font-semibold text-slate-700">
                      <History className="h-3.5 w-3.5" />
                      Editorial Change Log
                    </div>
                    <div className="max-h-24 overflow-y-auto space-y-1 text-[11px] text-slate-600">
                      {editingPaperMeta.editorialLog.map((l) => (
                        <div key={l.id}>
                          {new Date(l.timestamp).toLocaleString()} &mdash; {l.action}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setEditingPaperMeta(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveMetadata}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Save Metadata
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Publication Checklist Modal */}
      {publishCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center gap-2 text-indigo-700">
              <ClipboardCheck className="h-5 w-5" />
              <h3 className="text-base font-bold text-slate-900">
                Publication Checklist &mdash; {publishCandidate.title}
              </h3>
            </div>
            <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <div>
                Questions Extracted: <strong>{publishCandidate.questionCount}</strong>
              </div>
              <div>
                Answer Keys Matched:{' '}
                <strong>
                  {publishCandidate.keyedCount}/{publishCandidate.questionCount}
                </strong>{' '}
                ({publishCandidate.answerKeyStatus})
              </div>
              <div>
                Flagged Items Remaining: <strong>{publishCandidate.flaggedCount}</strong>
              </div>
            </div>

            <div className="mt-4 space-y-2.5 text-xs text-slate-700">
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={checklistVerifiedSource}
                  onChange={(e) => setChecklistVerifiedSource(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I verified source PDF page references, diagrams, and question order.
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="checkbox"
                  checked={checklistVerifiedKeys}
                  onChange={(e) => setChecklistVerifiedKeys(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Answer-key provenance is verified (or missing keys will be shown as unscored practice).
                </span>
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setPublishCandidate(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                disabled={!checklistVerifiedSource || !checklistVerifiedKeys}
                onClick={async () => {
                  const p = publishCandidate;
                  setPublishCandidate(null);
                  await handleUpdateEditorialStatus(
                    p,
                    'published',
                    'Passed publication checklist and published to Student Catalog'
                  );
                }}
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                Publish to Student Catalog
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

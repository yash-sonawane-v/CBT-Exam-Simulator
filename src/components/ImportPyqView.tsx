import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Crop,
  FileText,
  FolderOpen,
  ImagePlus,
  KeyRound,
  Layers,
  Merge,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import type {
  ExamProfile,
  ExamType,
  ImportDraftQuestion,
  PastPaperRecord,
  QuestionMedia,
  QuestionOption,
  QuestionRecord,
  QuestionType,
  StoredPdfFile,
} from '../types/exam';
import {
  extractQuestionsFromPdf,
  renderPdfPageToDataUrl,
  type PdfExtractionProgress,
} from '../pdf/pdfExtractor';
import { buildPastPaperRecord } from '../pdf/paperBuilder';
import { CAT_SUBJECTS } from '../data/examProfiles';
import { getGateBranch } from '../data/gateBranches';
import {
  computeBufferSha256,
  computeQuestionFingerprint,
  getPdfFile,
  savePaper,
  savePaperQuestionsReplace,
  savePdfFile,
} from '../storage/db';
import {
  formatBytes,
  parseKeyString,
  parseStandaloneAnswerKey,
} from '../utils/formatters';
import { formatCorrectAnswer } from '../engine/scoring';
import { MathText } from '../utils/mathRender';

interface LocalWorkspacePdf {
  catalogId?: string;
  title?: string;
  discipline?: string;
  examType?: ExamType;
  year?: number | null;
  slot?: string | null;
  name: string;
  relativePath: string;
  folder: string;
  sizeBytes: number;
}

interface ImportPyqViewProps {
  onImportComplete: () => void;
  defaultExamType: ExamType;
  profiles?: ExamProfile[];
  reviewPaper?: PastPaperRecord | null;
  allQuestions?: QuestionRecord[];
  onClearReviewPaper?: () => void;
  onStartPaperCbt?: (paper: PastPaperRecord) => void;
}

export const ImportPyqView: React.FC<ImportPyqViewProps> = ({
  onImportComplete,
  defaultExamType,
  profiles = [],
  reviewPaper = null,
  allQuestions = [],
  onClearReviewPaper,
  onStartPaperCbt,
}) => {
  const [workspacePdfs, setWorkspacePdfs] = useState<LocalWorkspacePdf[]>([]);
  const [workspaceFilter, setWorkspaceFilter] = useState<'ALL' | 'GATEPYQ' | 'CATPYQ'>('ALL');
  const [hintExamType, setHintExamType] = useState<ExamType | 'AUTO'>('AUTO');
  const [enableOcr, setEnableOcr] = useState<boolean>(true);
  const [autoCaptureDiagrams, setAutoCaptureDiagrams] = useState<boolean>(true);

  const [progress, setProgress] = useState<PdfExtractionProgress | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  // Active review session
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfName, setPdfName] = useState<string>('');
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);
  const [pdfDocProxy, setPdfDocProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [detectedExam, setDetectedExam] = useState<ExamType>(defaultExamType);
  const [detectedDiscipline, setDetectedDiscipline] = useState<string>('EE');
  const [detectedYear, setDetectedYear] = useState<number | null>(null);
  const [detectedSlot, setDetectedSlot] = useState<string | null>(null);
  const [activePaperId, setActivePaperId] = useState<string | null>(null);
  const [activePaperTitle, setActivePaperTitle] = useState<string>('');

  const [drafts, setDrafts] = useState<ImportDraftQuestion[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [reviewFilter, setReviewFilter] = useState<'all' | 'flagged'>('all');
  const [showMathPreview, setShowMathPreview] = useState<boolean>(true);

  // Side-by-side PDF Page Viewer + Cropper
  const [viewerPage, setViewerPage] = useState<number>(1);
  const [renderedPageUrl, setRenderedPageUrl] = useState<string>('');
  const [renderingPage, setRenderingPage] = useState<boolean>(false);
  const [cropStart, setCropStart] = useState<{ x: number; y: number } | null>(null);
  const [cropCurrent, setCropCurrent] = useState<{ x: number; y: number } | null>(null);
  const [cropTarget, setCropTarget] = useState<'question' | 'A' | 'B' | 'C' | 'D'>('question');
  const pageImgRef = useRef<HTMLImageElement | null>(null);

  // Standalone Answer Key Importer Modal
  const [showKeyModal, setShowKeyModal] = useState<boolean>(false);
  const [keyInputText, setKeyInputText] = useState<string>('');
  const [keyApplyBanner, setKeyApplyBanner] = useState<string | null>(null);

  // Saving state
  const [saving, setSaving] = useState<boolean>(false);
  const [saveSummary, setSaveSummary] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/local-pdfs')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.available && Array.isArray(data.files)) {
          setWorkspacePdfs(data.files);
        }
      })
      .catch(() => {
        // Static deployment without local API — silently ignore
      });
  }, []);

  // Load an existing PastPaperRecord into the side-by-side Review Editor when passed via props
  useEffect(() => {
    if (!reviewPaper) return;
    let cancelled = false;

    (async () => {
      setExtractError(null);
      setSaveSummary(null);
      setActivePaperId(reviewPaper.id);
      setActivePaperTitle(reviewPaper.title);
      setPdfName(reviewPaper.sourcePdfName);
      setPdfPageCount(reviewPaper.pageCount);
      setDetectedExam(reviewPaper.examType);
      setDetectedDiscipline(reviewPaper.discipline);
      setDetectedYear(reviewPaper.year);
      setDetectedSlot(reviewPaper.slot);

      const paperQuestions = allQuestions
        .filter((q) => q.source.paperId === reviewPaper.id)
        .sort((a, b) => a.questionNumber - b.questionNumber)
        .map<ImportDraftQuestion>((q) => ({
          ...q,
          confidenceNotes: q.source.flagReason ? [q.source.flagReason] : [],
          rawTextSnippet: q.promptText,
        }));

      if (!cancelled) {
        setDrafts(paperQuestions);
        setSelectedIndex(0);
        setViewerPage(paperQuestions[0]?.source.pageNumbers[0] || 1);
      }

      let blobToLoad: Blob | null = null;
      if (reviewPaper.sourcePdfId) {
        const storedPdf = await getPdfFile(reviewPaper.sourcePdfId);
        if (storedPdf && storedPdf.blob && storedPdf.blob.size > 0) {
          blobToLoad = storedPdf.blob;
        }
      }
      if (!blobToLoad && reviewPaper.sourceRelativePath) {
        try {
          const res = await fetch(
            `/api/local-pdf?path=${encodeURIComponent(reviewPaper.sourceRelativePath)}`
          );
          if (res.ok) {
            const fetchedBuf = await res.arrayBuffer();
            blobToLoad = new Blob([fetchedBuf], { type: 'application/pdf' });
          }
        } catch {
          // ignore if offline
        }
      }

      if (blobToLoad && blobToLoad.size > 0 && !cancelled) {
        setPdfBlob(blobToLoad);
        const buf = await blobToLoad.arrayBuffer();
        const proxy = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
        if (!cancelled) {
          setPdfDocProxy(proxy);
          setPdfPageCount(proxy.numPages);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reviewPaper]);

  const currentDraft = drafts[selectedIndex] || null;

  // Render PDF page when viewerPage or pdfDocProxy changes
  useEffect(() => {
    if (!pdfDocProxy) return;
    let cancelled = false;
    setRenderingPage(true);
    renderPdfPageToDataUrl(pdfDocProxy, viewerPage, 1.65)
      .then((res) => {
        if (!cancelled) {
          setRenderedPageUrl(res.dataUrl);
          setRenderingPage(false);
        }
      })
      .catch(() => {
        if (!cancelled) setRenderingPage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDocProxy, viewerPage]);

  // Sync viewer page to current draft's first page
  useEffect(() => {
    if (currentDraft && currentDraft.source.pageNumbers.length > 0) {
      setViewerPage(currentDraft.source.pageNumbers[0]);
    }
  }, [selectedIndex]);

  async function processPdfArrayBuffer(
    buffer: ArrayBuffer,
    name: string,
    overrideMeta?: {
      catalogId?: string;
      title?: string;
      discipline?: string;
      year?: number | null;
      slot?: string | null;
      relativePath?: string;
    }
  ) {
    setExtractError(null);
    setSaveSummary(null);
    setKeyApplyBanner(null);
    setWarnings([]);

    try {
      const blob = new Blob([buffer], { type: 'application/pdf' });
      const result = await extractQuestionsFromPdf(buffer, name, {
        hintExamType: hintExamType === 'AUTO' ? undefined : hintExamType,
        enableOcrForScanned: enableOcr,
        autoCaptureDiagrams,
        onProgress: setProgress,
      });

      const resolvedYear = overrideMeta?.year ?? result.detectedYear;
      const resolvedSlot = overrideMeta?.slot ?? result.detectedSlot;
      const resolvedDisc = overrideMeta?.discipline ?? result.detectedDiscipline;
      const resolvedExam = result.detectedExamType;
      const paperId =
        overrideMeta?.catalogId ||
        `${resolvedExam === 'CAT' ? 'cat' : `gate-${resolvedDisc.toLowerCase()}`}-${resolvedYear || Date.now()}${
          resolvedSlot ? `-${resolvedSlot.toLowerCase().replace(/\s+/g, '-')}` : ''
        }`;

      setActivePaperId(paperId);
      setActivePaperTitle(
        overrideMeta?.title || name.replace(/\.pdf$/i, '')
      );
      setPdfBlob(blob);
      setPdfName(name);
      setPdfPageCount(result.pageCount);
      setPdfDocProxy(result.pdfDocumentProxy);
      setDetectedExam(resolvedExam);
      setDetectedDiscipline(resolvedDisc);
      setDetectedYear(resolvedYear);
      setDetectedSlot(resolvedSlot);
      setDrafts(result.questions);
      setWarnings(result.warnings);
      setSelectedIndex(0);
      if (result.questions[0]?.source.pageNumbers[0]) {
        setViewerPage(result.questions[0].source.pageNumbers[0]);
      } else {
        setViewerPage(1);
      }
    } catch (err) {
      setProgress(null);
      setExtractError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setExtractError('Please upload a valid .pdf file.');
      return;
    }
    const buf = await file.arrayBuffer();
    await processPdfArrayBuffer(buf, file.name);
    e.target.value = '';
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setExtractError('Dropped file must be a .pdf document.');
      return;
    }
    const buf = await file.arrayBuffer();
    await processPdfArrayBuffer(buf, file.name);
  }

  async function handleLoadWorkspacePdf(item: LocalWorkspacePdf) {
    setExtractError(null);
    setProgress({
      stage: 'loading',
      currentPage: 0,
      totalPages: 0,
      message: `Loading ${item.name} from workspace...`,
    });
    try {
      const res = await fetch(`/api/local-pdf?path=${encodeURIComponent(item.relativePath)}`);
      if (!res.ok) throw new Error('Failed to fetch workspace PDF');
      const buf = await res.arrayBuffer();
      await processPdfArrayBuffer(buf, item.name, {
        catalogId: item.catalogId,
        title: item.title,
        discipline: item.discipline,
        year: item.year,
        slot: item.slot,
        relativePath: item.relativePath,
      });
    } catch (err) {
      setProgress(null);
      setExtractError(err instanceof Error ? err.message : String(err));
    }
  }

  function updateCurrentDraft(patch: Partial<ImportDraftQuestion>) {
    setDrafts((prev) =>
      prev.map((q, idx) =>
        idx === selectedIndex
          ? {
              ...q,
              ...patch,
              updatedAt: Date.now(),
            }
          : q
      )
    );
  }

  function handleOptionChange(optLabel: 'A' | 'B' | 'C' | 'D', text: string) {
    if (!currentDraft) return;
    const existing = currentDraft.options ? [...currentDraft.options] : [];
    const foundIdx = existing.findIndex((o) => o.label === optLabel);
    if (foundIdx >= 0) {
      existing[foundIdx] = { ...existing[foundIdx], text };
    } else {
      existing.push({ label: optLabel, text });
    }
    updateCurrentDraft({ options: existing });
  }

  function handleEnsureAllFourOptions() {
    if (!currentDraft) return;
    const labels: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
    const map = new Map((currentDraft.options || []).map((o) => [o.label, o]));
    const full: QuestionOption[] = labels.map((l) => map.get(l) || { label: l, text: '' });
    updateCurrentDraft({ options: full });
  }

  function handleMergeWithNext() {
    if (!currentDraft || selectedIndex >= drafts.length - 1) return;
    const next = drafts[selectedIndex + 1];
    const mergedPrompt = `${currentDraft.promptText}\n${next.promptText}`.trim();
    const mergedOptions =
      (next.options && next.options.length > 0 ? next.options : currentDraft.options) || [];
    const mergedPages = Array.from(
      new Set([...currentDraft.source.pageNumbers, ...next.source.pageNumbers])
    ).sort((a, b) => a - b);

    const updated: ImportDraftQuestion = {
      ...currentDraft,
      promptText: mergedPrompt,
      options: mergedOptions,
      media: [...currentDraft.media, ...next.media],
      correctAnswer: currentDraft.correctAnswer ?? next.correctAnswer,
      explanation: currentDraft.explanation || next.explanation,
      source: {
        ...currentDraft.source,
        pageNumbers: mergedPages,
      },
      confidenceNotes: [
        ...currentDraft.confidenceNotes,
        `Merged with Q.${next.questionNumber}`,
      ],
    };

    setDrafts((prev) => {
      const copy = [...prev];
      copy.splice(selectedIndex, 2, updated);
      return copy;
    });
  }

  function handleSplitCurrentQuestion() {
    if (!currentDraft) return;
    const lines = currentDraft.promptText.split('\n');
    if (lines.length < 2) return;
    const mid = Math.ceil(lines.length / 2);
    const firstPart = lines.slice(0, mid).join('\n').trim();
    const secondPart = lines.slice(mid).join('\n').trim();

    const first: ImportDraftQuestion = {
      ...currentDraft,
      promptText: firstPart,
      options: [],
      source: { ...currentDraft.source, flaggedForReview: true },
    };
    const second: ImportDraftQuestion = {
      ...currentDraft,
      id: `${currentDraft.id}-split-${Date.now()}`,
      questionNumber: currentDraft.questionNumber + 1,
      promptText: secondPart,
      correctAnswer: null,
      approved: false,
      source: {
        ...currentDraft.source,
        originalQuestionLabel: `${currentDraft.questionNumber + 1} (Split)`,
        flaggedForReview: true,
      },
      confidenceNotes: ['Split manually — verify question number & answer key.'],
    };

    setDrafts((prev) => {
      const copy = [...prev];
      copy.splice(selectedIndex, 1, first, second);
      return copy;
    });
  }

  function handleAddBlankQuestion() {
    const nextNum =
      drafts.length > 0 ? Math.max(...drafts.map((d) => d.questionNumber)) + 1 : 1;
    const blank: ImportDraftQuestion = {
      id: `q-manual-${Date.now()}`,
      fingerprint: `manual-${Date.now()}`,
      examType: detectedExam,
      year: detectedYear,
      section: detectedExam === 'CAT' ? 'QA' : 'Electrical Engineering',
      subject: detectedExam === 'CAT' ? 'Arithmetic' : 'Electric Circuits',
      topic: 'Manual Entry',
      questionType: 'MCQ',
      questionNumber: nextNum,
      promptText: '',
      options: [
        { label: 'A', text: '' },
        { label: 'B', text: '' },
        { label: 'C', text: '' },
        { label: 'D', text: '' },
      ],
      correctAnswer: null,
      marks: detectedExam === 'CAT' ? 3 : 2,
      negativeMarks: detectedExam === 'CAT' ? 1 : 2 / 3,
      difficulty: 'Medium',
      media: [],
      source: {
        pdfName: pdfName || 'Manual Entry',
        pageNumbers: [viewerPage],
        originalQuestionLabel: `Q.${nextNum}`,
        extractionConfidence: 'medium',
        flaggedForReview: true,
      },
      tags: [detectedExam.toLowerCase()],
      archived: false,
      approved: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      confidenceNotes: ['Manually added from PDF page viewer.'],
      rawTextSnippet: '',
    };
    setDrafts((prev) => [...prev, blank]);
    setSelectedIndex(drafts.length);
  }

  function handleDeleteCurrent() {
    if (!currentDraft) return;
    setDrafts((prev) => {
      const copy = prev.filter((_, idx) => idx !== selectedIndex);
      setSelectedIndex((s) => Math.max(0, Math.min(s, copy.length - 1)));
      return copy;
    });
  }

  // Visual Crop Handler on PDF page image
  function getNormalizedCoords(e: React.MouseEvent<HTMLDivElement>) {
    const img = pageImgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  }

  function handleCropMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    const pt = getNormalizedCoords(e);
    if (!pt) return;
    setCropStart(pt);
    setCropCurrent(pt);
  }

  function handleCropMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!cropStart) return;
    const pt = getNormalizedCoords(e);
    if (pt) setCropCurrent(pt);
  }

  async function handleCropMouseUp() {
    if (!cropStart || !cropCurrent || !renderedPageUrl || !currentDraft) {
      setCropStart(null);
      setCropCurrent(null);
      return;
    }

    const x1 = Math.min(cropStart.x, cropCurrent.x);
    const y1 = Math.min(cropStart.y, cropCurrent.y);
    const w = Math.abs(cropCurrent.x - cropStart.x);
    const h = Math.abs(cropCurrent.y - cropStart.y);

    setCropStart(null);
    setCropCurrent(null);

    if (w < 0.03 || h < 0.02) return;

    const img = new Image();
    img.src = renderedPageUrl;
    await new Promise<void>((res) => {
      img.onload = () => res();
    });

    const sx = Math.floor(x1 * img.width);
    const sy = Math.floor(y1 * img.height);
    const sw = Math.max(10, Math.floor(w * img.width));
    const sh = Math.max(10, Math.floor(h * img.height));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const dataUrl = canvas.toDataURL('image/png');

    if (cropTarget === 'question') {
      const mediaItem: QuestionMedia = {
        id: `crop-${Date.now()}`,
        label: `Cropped Diagram (Page ${viewerPage})`,
        dataUrl,
        pageNumber: viewerPage,
        width: sw,
        height: sh,
      };
      updateCurrentDraft({ media: [...currentDraft.media, mediaItem] });
    } else {
      const existing = currentDraft.options ? [...currentDraft.options] : [];
      const idx = existing.findIndex((o) => o.label === cropTarget);
      if (idx >= 0) {
        existing[idx] = { ...existing[idx], imageDataUrl: dataUrl };
      } else {
        existing.push({ label: cropTarget, text: '', imageDataUrl: dataUrl });
      }
      updateCurrentDraft({ options: existing });
    }
  }

  function handleApplyStandaloneKey() {
    const entries = parseStandaloneAnswerKey(keyInputText);
    if (entries.length === 0) {
      setKeyApplyBanner('Could not detect any question-answer pairs. Check format.');
      return;
    }

    const byQ = new Map(entries.map((e) => [e.questionNumber, e]));
    let matched = 0;

    setDrafts((prev) =>
      prev.map((q) => {
        const entry = byQ.get(q.questionNumber);
        if (!entry) return q;
        matched++;
        const nextType = entry.questionType || q.questionType;
        const nextMarks = entry.marks ?? q.marks;
        const nextNeg =
          nextType === 'MCQ'
            ? q.examType === 'CAT'
              ? 1
              : nextMarks === 2
                ? 2 / 3
                : 1 / 3
            : 0;
        return {
          ...q,
          questionType: nextType,
          marks: nextMarks,
          negativeMarks: nextNeg,
          correctAnswer: entry.correctAnswer,
          explanation: entry.explanation || q.explanation,
          source: {
            ...q.source,
            flaggedForReview: entry.correctAnswer === null,
          },
        };
      })
    );

    setKeyApplyBanner(`Matched and applied answer keys to ${matched} question(s).`);
    setShowKeyModal(false);
  }

  async function handleSaveApprovedToLibrary(saveAllMode: boolean) {
    if (drafts.length === 0) return;
    setSaving(true);
    setSaveSummary(null);

    try {
      const paperId =
        activePaperId ||
        reviewPaper?.id ||
        `paper-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const pdfId =
        reviewPaper?.sourcePdfId ||
        `pdf-${paperId}-${Date.now()}`;
      const toSave = saveAllMode ? drafts : drafts.filter((d) => d.approved);

      if (toSave.length === 0) {
        setSaveSummary(
          'No approved questions selected. Mark questions as Approved or click "Approve, Mark Ready & Save".'
        );
        setSaving(false);
        return;
      }

      let fileFingerprint = reviewPaper?.fileFingerprint;
      if (pdfBlob && !reviewPaper?.sourcePdfId) {
        const buf = await pdfBlob.arrayBuffer();
        fileFingerprint = await computeBufferSha256(buf);
        const storedPdf: StoredPdfFile = {
          id: pdfId,
          name: pdfName,
          sizeBytes: pdfBlob.size,
          fileFingerprint,
          examType: detectedExam,
          year: detectedYear,
          slot: detectedSlot || undefined,
          pageCount: pdfPageCount,
          uploadedAt: Date.now(),
          blob: pdfBlob,
          extractedQuestionCount: toSave.length,
        };
        await savePdfFile(storedPdf);
      }

      const finalized = await Promise.all(
        toSave.map(async (q) => {
          const fp = await computeQuestionFingerprint({
            examType: q.examType,
            paperId,
            questionNumber: q.questionNumber,
            promptText: q.promptText,
            options: q.options,
          });
          return {
            ...q,
            fingerprint: fp,
            approved: true,
            source: {
              ...q.source,
              paperId,
              pdfId,
              pdfName,
              flaggedForReview: false,
            },
          };
        })
      );

      const savedQuestions = await savePaperQuestionsReplace(paperId, finalized);

      const paperRecord = buildPastPaperRecord({
        paperId,
        title: activePaperTitle || reviewPaper?.title || pdfName.replace(/\.pdf$/i, ''),
        examType: detectedExam,
        discipline: detectedDiscipline || (detectedExam === 'CAT' ? 'CAT' : 'EE'),
        year: detectedYear,
        slot: detectedSlot,
        sourceRelativePath: reviewPaper?.sourceRelativePath,
        sourcePdfId: pdfId,
        sourcePdfName: pdfName,
        fileSizeBytes: pdfBlob?.size ?? reviewPaper?.fileSizeBytes ?? 0,
        fileFingerprint,
        pageCount: pdfPageCount,
        questions: savedQuestions,
        profiles,
        existingPaper: reviewPaper ?? undefined,
        forceMarkReady: saveAllMode,
      });

      await savePaper(paperRecord);
      setDrafts((prev) =>
        prev.map((d) => ({
          ...d,
          approved: saveAllMode ? true : d.approved,
          source: { ...d.source, flaggedForReview: false },
        }))
      );
      setSaveSummary(
        `Saved "${paperRecord.title}" (${savedQuestions.length} questions, ${paperRecord.keyedCount} keyed). Status: ${
          paperRecord.extractionStatus === 'ready' ? 'Ready for CBT' : 'Needs Review'
        }.`
      );
      onImportComplete();
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  const filteredWorkspacePdfs = workspacePdfs.filter((f) =>
    workspaceFilter === 'ALL' ? true : f.folder === workspaceFilter
  );

  const visibleDraftIndices = drafts
    .map((d, idx) => ({ d, idx }))
    .filter(({ d }) => (reviewFilter === 'flagged' ? d.source.flaggedForReview || d.correctAnswer === null : true));

  const subjectOptions =
    currentDraft?.examType === 'CAT'
      ? CAT_SUBJECTS
      : getGateBranch(currentDraft?.branchCode || detectedDiscipline || 'EE').subjects;

  const cropBoxStyle =
    cropStart && cropCurrent
      ? {
          left: `${Math.min(cropStart.x, cropCurrent.x) * 100}%`,
          top: `${Math.min(cropStart.y, cropCurrent.y) * 100}%`,
          width: `${Math.abs(cropCurrent.x - cropStart.x) * 100}%`,
          height: `${Math.abs(cropCurrent.y - cropStart.y) * 100}%`,
        }
      : null;

  return (
    <div className="space-y-6">
      {/* Header & Upload Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              Upload PYQ PDF &amp; Extract Questions
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Supports text-based PDFs, scanned PDFs (via OCR), multi-column layouts, embedded GATE/CAT answer keys, shared RC/DILR passages, and interactive diagram cropping.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 font-medium text-slate-700">
              Exam Hint:
              <select
                value={hintExamType}
                onChange={(e) => setHintExamType(e.target.value as ExamType | 'AUTO')}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
              >
                <option value="AUTO">Auto-Detect</option>
                <option value="GATE_EE">GATE Electrical (EE)</option>
                <option value="CAT">CAT</option>
                <option value="CUSTOM">Custom Exam</option>
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={enableOcr}
                onChange={(e) => setEnableOcr(e.target.checked)}
                className="rounded text-indigo-600"
              />
              OCR for Scanned Pages
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={autoCaptureDiagrams}
                onChange={(e) => setAutoCaptureDiagrams(e.target.checked)}
                className="rounded text-indigo-600"
              />
              Auto-Capture Diagrams
            </label>
          </div>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="mt-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition hover:border-indigo-400 hover:bg-indigo-50/30"
        >
          <Upload className="h-9 w-9 text-indigo-600" />
          <p className="mt-2 text-sm font-medium text-slate-800">
            Drag and drop a GATE or CAT PYQ PDF here, or click to select
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Original PDF is stored locally in IndexedDB with source page references.
          </p>
          <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700">
            <FileText className="h-4 w-4" />
            Choose PDF File
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        {/* Workspace Supplied PYQs Shortcut (localhost) */}
        {workspacePdfs.length > 0 && (
          <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FolderOpen className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-800">
                  Workspace PYQ Library ({workspacePdfs.length} PDFs found in CATPYQ / GATEPYQ)
                </h3>
              </div>
              <div className="flex gap-1.5">
                {(['ALL', 'GATEPYQ', 'CATPYQ'] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setWorkspaceFilter(tab)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      workspaceFilter === tab
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3 grid max-h-52 grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2 lg:grid-cols-3">
              {filteredWorkspacePdfs.map((item) => (
                <button
                  key={item.relativePath}
                  onClick={() => handleLoadWorkspacePdf(item)}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs transition hover:border-indigo-400 hover:bg-indigo-50/40"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-800" title={item.name}>
                      {item.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {item.folder} • {formatBytes(item.sizeBytes)}
                    </div>
                  </div>
                  <span className="shrink-0 rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                    Extract
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Progress / Errors / Warnings */}
        {progress && progress.stage !== 'done' && (
          <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
            <div className="flex items-center gap-2 font-medium">
              <RefreshCw className="h-4 w-4 animate-spin" />
              {progress.message}
            </div>
            {progress.totalPages > 0 && (
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-indigo-200">
                <div
                  className="h-full bg-indigo-600 transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((progress.currentPage / progress.totalPages) * 100)
                    )}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}

        {extractError && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>{extractError}</div>
          </div>
        )}

        {warnings.length > 0 && (
          <div className="mt-4 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            {warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        {saveSummary && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm font-medium text-emerald-800">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{saveSummary}</span>
            </div>
            {onClearReviewPaper && (
              <button
                onClick={onClearReviewPaper}
                className="rounded-md bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Back to Past Papers
              </button>
            )}
          </div>
        )}
      </div>

      {/* Review & Correction Workspace */}
      {(pdfDocProxy || drafts.length > 0) && (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          {/* Review Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">{pdfName}</span>
                <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                  {detectedExam} {detectedYear ?? ''}
                </span>
                <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  {drafts.length} Questions Extracted
                </span>
              </div>
              {keyApplyBanner && (
                <p className="mt-1 text-xs font-medium text-emerald-700">{keyApplyBanner}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setShowKeyModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                Import Answer Key
              </button>
              <button
                onClick={handleAddBlankQuestion}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Question
              </button>
              <button
                onClick={() => handleSaveApprovedToLibrary(false)}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                Save Approved ({drafts.filter((d) => d.approved).length})
              </button>
              <button
                onClick={() => handleSaveApprovedToLibrary(true)}
                disabled={saving || drafts.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Layers className="h-3.5 w-3.5" />
                Approve, Mark Ready &amp; Save ({drafts.length})
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Column 1: Question Index List */}
            <div className="border-b border-slate-200 lg:col-span-2 lg:border-b-0 lg:border-r">
              <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Questions
                </span>
                <select
                  value={reviewFilter}
                  onChange={(e) => setReviewFilter(e.target.value as 'all' | 'flagged')}
                  className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px]"
                >
                  <option value="all">All ({drafts.length})</option>
                  <option value="flagged">
                    Flagged (
                    {drafts.filter((d) => d.source.flaggedForReview || d.correctAnswer === null).length}
                    )
                  </option>
                </select>
              </div>
              <div className="max-h-[650px] overflow-y-auto divide-y divide-slate-100">
                {visibleDraftIndices.map(({ d, idx }) => {
                  const isActive = idx === selectedIndex;
                  const needsAttention = d.source.flaggedForReview || d.correctAnswer === null;
                  return (
                    <button
                      key={d.id}
                      onClick={() => setSelectedIndex(idx)}
                      className={`w-full px-3 py-2.5 text-left transition ${
                        isActive ? 'bg-indigo-50 border-l-4 border-l-indigo-600' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900">
                          Q.{d.questionNumber} ({d.questionType})
                        </span>
                        {d.approved ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : needsAttention ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="truncate">{d.section}</span>
                        <span>p.{d.source.pageNumbers[0]}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Column 2: Original PDF Page Viewer + Drag Cropper */}
            <div className="border-b border-slate-200 bg-slate-100 p-4 lg:col-span-5 lg:border-b-0 lg:border-r">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Crop className="h-3.5 w-3.5 text-indigo-600" />
                  Original PDF Page (Drag to Crop)
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setViewerPage((p) => Math.max(1, p - 1))}
                    disabled={viewerPage <= 1}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="text-xs font-medium text-slate-700">
                    {viewerPage} / {pdfPageCount}
                  </span>
                  <button
                    onClick={() => setViewerPage((p) => Math.min(pdfPageCount, p + 1))}
                    disabled={viewerPage >= pdfPageCount}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>

              <div className="mb-2 flex items-center justify-between rounded-md bg-white px-2.5 py-1.5 text-xs shadow-xs">
                <span className="text-slate-600">Crop Target:</span>
                <div className="flex gap-1">
                  {(['question', 'A', 'B', 'C', 'D'] as const).map((tgt) => (
                    <button
                      key={tgt}
                      onClick={() => setCropTarget(tgt)}
                      className={`rounded px-2 py-0.5 font-medium ${
                        cropTarget === tgt
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {tgt === 'question' ? 'Diagram' : `Opt ${tgt}`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative max-h-[600px] overflow-auto rounded-lg border border-slate-300 bg-white">
                {renderingPage || !renderedPageUrl ? (
                  <div className="flex h-96 items-center justify-center text-xs text-slate-500">
                    Rendering PDF page {viewerPage}...
                  </div>
                ) : (
                  <div
                    className="relative inline-block select-none cursor-crosshair"
                    onMouseDown={handleCropMouseDown}
                    onMouseMove={handleCropMouseMove}
                    onMouseUp={handleCropMouseUp}
                  >
                    <img
                      ref={pageImgRef}
                      src={renderedPageUrl}
                      alt={`PDF Page ${viewerPage}`}
                      draggable={false}
                      className="block max-w-full"
                    />
                    {cropBoxStyle && (
                      <div
                        className="pointer-events-none absolute border-2 border-indigo-600 bg-indigo-500/20"
                        style={cropBoxStyle}
                      />
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Column 3: Extracted Question Review Editor */}
            <div className="p-5 lg:col-span-5">
              {!currentDraft ? (
                <div className="flex h-64 items-center justify-center text-sm text-slate-500">
                  Select a question or add one manually from the PDF viewer.
                </div>
              ) : (
                <div className="space-y-4 max-h-[660px] overflow-y-auto pr-1">
                  {/* Top Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-semibold text-slate-900">
                        Q.{currentDraft.questionNumber}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          currentDraft.source.extractionConfidence === 'high'
                            ? 'bg-emerald-100 text-emerald-800'
                            : currentDraft.source.extractionConfidence === 'medium'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {currentDraft.source.extractionConfidence || 'medium'} confidence
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        onClick={handleMergeWithNext}
                        disabled={selectedIndex >= drafts.length - 1}
                        title="Merge with next question"
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <Merge className="h-3.5 w-3.5" />
                        Merge Next
                      </button>
                      <button
                        onClick={handleSplitCurrentQuestion}
                        title="Split prompt into two questions"
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50"
                      >
                        <Scissors className="h-3.5 w-3.5" />
                        Split
                      </button>
                      <button
                        onClick={handleDeleteCurrent}
                        title="Remove question"
                        className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() =>
                          updateCurrentDraft({
                            approved: !currentDraft.approved,
                            source: { ...currentDraft.source, flaggedForReview: false },
                          })
                        }
                        className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold ${
                          currentDraft.approved
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800 text-white hover:bg-slate-900'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        {currentDraft.approved ? 'Approved' : 'Approve'}
                      </button>
                    </div>
                  </div>

                  {currentDraft.confidenceNotes.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                      {currentDraft.confidenceNotes.map((n, i) => (
                        <div key={i}>• {n}</div>
                      ))}
                    </div>
                  )}

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                    <label className="block">
                      <span className="font-medium text-slate-600">Q. Number</span>
                      <input
                        type="number"
                        value={currentDraft.questionNumber}
                        onChange={(e) =>
                          updateCurrentDraft({ questionNumber: Number(e.target.value) || 1 })
                        }
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                      />
                    </label>
                    <label className="block">
                      <span className="font-medium text-slate-600">Type</span>
                      <select
                        value={currentDraft.questionType}
                        onChange={(e) => {
                          const qt = e.target.value as QuestionType;
                          updateCurrentDraft({
                            questionType: qt,
                            negativeMarks:
                              qt === 'MCQ'
                                ? currentDraft.examType === 'CAT'
                                  ? 1
                                  : currentDraft.marks === 2
                                    ? 2 / 3
                                    : 1 / 3
                                : 0,
                          });
                        }}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                      >
                        <option value="MCQ">MCQ</option>
                        <option value="MSQ">MSQ</option>
                        <option value="NAT">NAT (Numerical)</option>
                        <option value="TITA">TITA (CAT Non-MCQ)</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-medium text-slate-600">Section</span>
                      <input
                        type="text"
                        value={currentDraft.section}
                        onChange={(e) => updateCurrentDraft({ section: e.target.value })}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                      />
                    </label>
                    <label className="block">
                      <span className="font-medium text-slate-600">Subject</span>
                      <select
                        value={currentDraft.subject}
                        onChange={(e) => updateCurrentDraft({ subject: e.target.value })}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                      >
                        {subjectOptions.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                        {!subjectOptions.includes(currentDraft.subject as never) && (
                          <option value={currentDraft.subject}>{currentDraft.subject}</option>
                        )}
                      </select>
                    </label>
                    <label className="block">
                      <span className="font-medium text-slate-600">Topic</span>
                      <input
                        type="text"
                        value={currentDraft.topic}
                        onChange={(e) => updateCurrentDraft({ topic: e.target.value })}
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="font-medium text-slate-600">Marks</span>
                        <input
                          type="number"
                          step="0.5"
                          value={currentDraft.marks}
                          onChange={(e) =>
                            updateCurrentDraft({ marks: Number(e.target.value) || 1 })
                          }
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                        />
                      </label>
                      <label className="block">
                        <span className="font-medium text-slate-600">Neg.</span>
                        <input
                          type="number"
                          step="0.01"
                          value={Number(currentDraft.negativeMarks.toFixed(2))}
                          onChange={(e) =>
                            updateCurrentDraft({ negativeMarks: Number(e.target.value) || 0 })
                          }
                          className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Shared Passage Editor */}
                  {(currentDraft.passageText || currentDraft.examType === 'CAT') && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600">
                        Shared Passage / DILR Caselet (Optional)
                      </label>
                      <textarea
                        rows={3}
                        value={currentDraft.passageText || ''}
                        onChange={(e) => updateCurrentDraft({ passageText: e.target.value })}
                        placeholder="Paste shared RC passage or DILR set text..."
                        className="mt-1 w-full rounded border border-slate-300 p-2 text-xs"
                      />
                    </div>
                  )}

                  {/* Question Prompt + Live KaTeX Preview */}
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-600">
                        Question Prompt (Supports LaTeX via $...$ or $$...$$)
                      </label>
                      <button
                        onClick={() => setShowMathPreview((v) => !v)}
                        className="text-[11px] font-medium text-indigo-600 hover:underline"
                      >
                        {showMathPreview ? 'Hide Math Preview' : 'Show Math Preview'}
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={currentDraft.promptText}
                      onChange={(e) => updateCurrentDraft({ promptText: e.target.value })}
                      className="mt-1 w-full rounded border border-slate-300 p-2.5 text-sm font-mono-code"
                    />
                    {showMathPreview && currentDraft.promptText && (
                      <div className="mt-1.5 rounded border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-800">
                        <MathText text={currentDraft.promptText} />
                      </div>
                    )}
                  </div>

                  {/* Attached / Cropped Media */}
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-600">
                        Diagrams / Figures ({currentDraft.media.length})
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Tip: Drag on PDF page on the left to crop a diagram
                      </span>
                    </div>
                    {currentDraft.media.length > 0 && (
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {currentDraft.media.map((m) => (
                          <div
                            key={m.id}
                            className="relative rounded border border-slate-200 bg-slate-50 p-2"
                          >
                            <img
                              src={m.dataUrl}
                              alt={m.label}
                              className="max-h-36 w-full object-contain"
                            />
                            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                              <span className="truncate">{m.label}</span>
                              <button
                                onClick={() =>
                                  updateCurrentDraft({
                                    media: currentDraft.media.filter((x) => x.id !== m.id),
                                  })
                                }
                                className="text-red-600 hover:underline"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Options Editor (MCQ/MSQ) */}
                  {(currentDraft.questionType === 'MCQ' ||
                    currentDraft.questionType === 'MSQ') && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-slate-600">Options</span>
                        {(!currentDraft.options || currentDraft.options.length < 4) && (
                          <button
                            onClick={handleEnsureAllFourOptions}
                            className="text-xs font-medium text-indigo-600 hover:underline"
                          >
                            + Ensure A–D Options
                          </button>
                        )}
                      </div>
                      {(['A', 'B', 'C', 'D'] as const).map((label) => {
                        const opt = currentDraft.options?.find((o) => o.label === label);
                        return (
                          <div key={label} className="flex items-start gap-2">
                            <span className="mt-2 w-6 text-xs font-bold text-slate-700">
                              ({label})
                            </span>
                            <div className="flex-1 space-y-1">
                              <input
                                type="text"
                                value={opt?.text || ''}
                                onChange={(e) => handleOptionChange(label, e.target.value)}
                                placeholder={`Option ${label} text...`}
                                className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                              />
                              {opt?.imageDataUrl && (
                                <div className="flex items-center gap-2">
                                  <img
                                    src={opt.imageDataUrl}
                                    alt={`Option ${label}`}
                                    className="h-14 rounded border border-slate-200 object-contain"
                                  />
                                  <button
                                    onClick={() => {
                                      const nextOpts = (currentDraft.options || []).map((o) =>
                                        o.label === label
                                          ? { ...o, imageDataUrl: undefined }
                                          : o
                                      );
                                      updateCurrentDraft({ options: nextOpts });
                                    }}
                                    className="text-[11px] text-red-600 hover:underline"
                                  >
                                    Clear image
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Correct Answer Key Input */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <span className="block text-xs font-semibold text-slate-700">
                      Correct Answer Key{' '}
                      <span className="font-normal text-slate-500">
                        (Current: {formatCorrectAnswer(currentDraft.correctAnswer)})
                      </span>
                    </span>
                    <div className="mt-2">
                      {currentDraft.questionType === 'MCQ' && (
                        <div className="flex gap-2">
                          {(['A', 'B', 'C', 'D'] as const).map((lbl) => (
                            <button
                              key={lbl}
                              onClick={() => updateCurrentDraft({ correctAnswer: lbl })}
                              className={`rounded-md border px-3 py-1 text-xs font-semibold ${
                                currentDraft.correctAnswer === lbl
                                  ? 'border-emerald-600 bg-emerald-600 text-white'
                                  : 'border-slate-300 bg-white text-slate-700'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                          <button
                            onClick={() => updateCurrentDraft({ correctAnswer: null })}
                            className="ml-auto text-xs text-slate-500 hover:underline"
                          >
                            Clear Key
                          </button>
                        </div>
                      )}

                      {currentDraft.questionType === 'MSQ' && (
                        <div className="flex gap-2">
                          {(['A', 'B', 'C', 'D'] as const).map((lbl) => {
                            const selectedArr = Array.isArray(currentDraft.correctAnswer)
                              ? currentDraft.correctAnswer
                              : [];
                            const active = selectedArr.includes(lbl);
                            return (
                              <button
                                key={lbl}
                                onClick={() => {
                                  const next = active
                                    ? selectedArr.filter((x) => x !== lbl)
                                    : [...selectedArr, lbl].sort();
                                  updateCurrentDraft({
                                    correctAnswer: next.length > 0 ? next : null,
                                  });
                                }}
                                className={`rounded-md border px-3 py-1 text-xs font-semibold ${
                                  active
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-slate-300 bg-white text-slate-700'
                                }`}
                              >
                                {lbl}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {(currentDraft.questionType === 'NAT' ||
                        currentDraft.questionType === 'TITA') && (
                        <input
                          type="text"
                          value={
                            currentDraft.correctAnswer === null
                              ? ''
                              : typeof currentDraft.correctAnswer === 'object' &&
                                  !Array.isArray(currentDraft.correctAnswer)
                                ? `${currentDraft.correctAnswer.min} to ${currentDraft.correctAnswer.max}`
                                : String(currentDraft.correctAnswer)
                          }
                          onChange={(e) => {
                            const v = e.target.value;
                            updateCurrentDraft({
                              correctAnswer: v.trim()
                                ? parseKeyString(v, currentDraft.questionType)
                                : null,
                            });
                          }}
                          placeholder={
                            currentDraft.questionType === 'NAT'
                              ? 'e.g. 13 or -19.90 to -19.70'
                              : 'e.g. 42'
                          }
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Standalone Answer Key Import Modal */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              Import Separate Answer Key
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Paste official GATE answer key tables, Cracku answer lists (e.g. <code>1. A 2. B 49. 38</code>), CSV (<code>1,A</code>), or JSON. Keys are matched by Question Number.
            </p>
            <textarea
              rows={8}
              value={keyInputText}
              onChange={(e) => setKeyInputText(e.target.value)}
              placeholder={`Examples:\n1. A  2. C  3. 14.5 to 15.0\n29 8 MSQ EE B; D 1\n48 8 NAT EE -19.90 to -19.70 2`}
              className="mt-3 w-full rounded-lg border border-slate-300 p-3 font-mono-code text-xs"
            />
            <div className="mt-4 flex items-center justify-between">
              <label className="cursor-pointer text-xs font-medium text-indigo-600 hover:underline">
                Load from .txt / .csv / .json file
                <input
                  type="file"
                  accept=".txt,.csv,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setKeyInputText(await f.text());
                  }}
                />
              </label>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowKeyModal(false)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  onClick={handleApplyStandaloneKey}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Match &amp; Apply Keys
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

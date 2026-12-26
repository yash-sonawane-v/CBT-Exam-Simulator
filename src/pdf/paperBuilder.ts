import type {
  AnswerKeyStatus,
  EditorialLogEntry,
  ExamProfile,
  ExamType,
  MockTestSection,
  PaperEditorialStatus,
  PaperExtractionStatus,
  PastPaperRecord,
  QuestionRecord,
} from '../types/exam';
import { resolveProfileForPaper } from '../data/examProfiles';

export interface CatalogPaperSource {
  catalogId: string;
  title: string;
  name: string;
  relativePath?: string;
  folder?: string;
  examType: ExamType;
  discipline: string;
  year: number | null;
  slot: string | null;
  sizeBytes: number;
}

export function buildSectionsFromPaperQuestions(
  paperId: string,
  examType: ExamType,
  questions: QuestionRecord[],
  profile: ExamProfile
): MockTestSection[] {
  const sorted = [...questions].sort((a, b) => a.questionNumber - b.questionNumber);
  const bySection = new Map<string, string[]>();

  for (const q of sorted) {
    const secName = q.section || (examType === 'CAT' ? 'VARC' : 'Technical Section');
    const arr = bySection.get(secName) || [];
    arr.push(q.id);
    bySection.set(secName, arr);
  }

  const sections: MockTestSection[] = [];
  if (profile.sections.length > 0 && examType !== 'CUSTOM') {
    for (const profSec of profile.sections) {
      const matchedIds: string[] = [];
      for (const [secName, ids] of Array.from(bySection.entries())) {
        if (
          secName.toLowerCase() === profSec.name.toLowerCase() ||
          secName.toLowerCase() === profSec.shortName.toLowerCase() ||
          profSec.name.toLowerCase().includes(secName.toLowerCase()) ||
          secName.toLowerCase().includes(profSec.name.toLowerCase())
        ) {
          matchedIds.push(...ids);
          bySection.delete(secName);
        }
      }
      if (matchedIds.length > 0) {
        sections.push({
          id: `${paperId}-${profSec.id}`,
          name: profSec.name,
          shortName: profSec.shortName,
          durationSec:
            profile.sectionTimingMode === 'sectional' ? profSec.durationSec : undefined,
          questionIds: matchedIds,
        });
      }
    }
  }

  for (const [secName, ids] of bySection.entries()) {
    sections.push({
      id: `${paperId}-${secName.toLowerCase().replace(/\s+/g, '-')}`,
      name: secName,
      shortName: secName.slice(0, 10),
      durationSec:
        profile.sectionTimingMode === 'sectional'
          ? Math.round(profile.totalDurationSec / Math.max(1, bySection.size))
          : undefined,
      questionIds: ids,
    });
  }

  return sections;
}

export function computePaperStatuses(
  questions: QuestionRecord[],
  forceMarkReady = false
): {
  extractionStatus: PaperExtractionStatus;
  answerKeyStatus: AnswerKeyStatus;
  keyedCount: number;
  flaggedCount: number;
} {
  const keyedCount = questions.filter(
    (q) => q.correctAnswer !== null && q.correctAnswer !== undefined
  ).length;
  const flaggedCount = questions.filter(
    (q) => q.source.flaggedForReview && !q.approved
  ).length;

  let answerKeyStatus: AnswerKeyStatus = 'missing';
  if (questions.length > 0 && keyedCount === questions.length) {
    answerKeyStatus = 'complete';
  } else if (keyedCount > 0) {
    answerKeyStatus = 'partial';
  }

  let extractionStatus: PaperExtractionStatus = 'not_extracted';
  if (questions.length > 0) {
    if (forceMarkReady || flaggedCount === 0) {
      extractionStatus = 'ready';
    } else {
      extractionStatus = 'extracted_needs_review';
    }
  }

  return { extractionStatus, answerKeyStatus, keyedCount, flaggedCount };
}

export function buildPastPaperRecord(params: {
  paperId: string;
  title: string;
  examType: ExamType;
  discipline: string;
  year: number | null;
  slot: string | null;
  sourceRelativePath?: string;
  sourcePdfId?: string;
  sourcePdfName: string;
  fileSizeBytes: number;
  fileFingerprint?: string;
  pageCount: number;
  questions: QuestionRecord[];
  profiles: ExamProfile[];
  existingPaper?: PastPaperRecord;
  extractionWarnings?: string[];
  forceMarkReady?: boolean;
  editorialStatus?: PaperEditorialStatus;
  editorActionNote?: string;
}): PastPaperRecord {
  const profile = resolveProfileForPaper(
    params.examType,
    params.year,
    params.profiles,
    params.discipline
  );
  const sorted = [...params.questions].sort(
    (a, b) => a.questionNumber - b.questionNumber
  );
  const sections = buildSectionsFromPaperQuestions(
    params.paperId,
    params.examType,
    sorted,
    profile
  );
  const { extractionStatus, answerKeyStatus, keyedCount, flaggedCount } =
    computePaperStatuses(sorted, params.forceMarkReady);

  const now = Date.now();
  const nextEditorialStatus: PaperEditorialStatus =
    params.editorialStatus ??
    (params.forceMarkReady
      ? 'published'
      : params.existingPaper?.editorialStatus === 'published'
        ? 'published'
        : extractionStatus === 'ready'
          ? 'reviewed'
          : 'draft');

  const logEntry: EditorialLogEntry = {
    id: `ed-${now}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: now,
    editorName: 'Local Editor',
    action:
      params.editorActionNote ||
      (params.forceMarkReady
        ? 'Reviewed and published paper'
        : params.existingPaper
          ? 'Updated extracted questions'
          : 'Extracted from source PDF'),
    details: `${sorted.length} questions, ${keyedCount} keyed`,
  };

  return {
    id: params.paperId,
    title: params.title,
    examType: params.examType,
    discipline: params.discipline,
    year: params.year,
    slot: params.slot,
    sourceRelativePath: params.sourceRelativePath ?? params.existingPaper?.sourceRelativePath,
    sourcePdfId: params.sourcePdfId ?? params.existingPaper?.sourcePdfId,
    sourcePdfName: params.sourcePdfName,
    fileSizeBytes: params.fileSizeBytes,
    fileFingerprint: params.fileFingerprint ?? params.existingPaper?.fileFingerprint,
    pageCount: params.pageCount,
    profileId: profile.id,
    extractionStatus,
    editorialStatus: nextEditorialStatus,
    answerKeyStatus,
    answerKeyProvenance:
      params.existingPaper?.answerKeyProvenance ||
      (keyedCount > 0 ? `Extracted from ${params.sourcePdfName}` : undefined),
    isUnofficialOrReconstructed:
      params.existingPaper?.isUnofficialOrReconstructed ?? false,
    questionCount: sorted.length,
    keyedCount,
    flaggedCount,
    version: (params.existingPaper?.version ?? 0) + 1,
    sections,
    orderedQuestionIds: sorted.map((q) => q.id),
    totalDurationSec: profile.totalDurationSec,
    extractionWarnings: params.extractionWarnings ?? [],
    editorialLog: [...(params.existingPaper?.editorialLog || []), logEntry],
    extractedAt: params.existingPaper?.extractedAt ?? now,
    reviewedAt:
      extractionStatus === 'ready'
        ? params.existingPaper?.reviewedAt ?? now
        : params.existingPaper?.reviewedAt,
    publishedAt:
      nextEditorialStatus === 'published'
        ? params.existingPaper?.publishedAt ?? now
        : params.existingPaper?.publishedAt,
    updatedAt: now,
  };
}

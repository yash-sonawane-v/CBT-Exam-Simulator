export type ExamType = 'GATE' | 'GATE_EE' | 'CAT' | 'CUSTOM';

export type StudentTrack = 'GATE' | 'GATE_EE' | 'CAT';

export type GateBranch = 'EE' | 'EC' | 'IN' | string;

export type QuestionType = 'MCQ' | 'MSQ' | 'NAT' | 'TITA';

export type PaletteStatus =
  | 'not_visited'
  | 'not_answered'
  | 'answered'
  | 'marked_for_review'
  | 'answered_and_marked';

export type CalculatorMode = 'scientific' | 'basic' | 'none';

export interface StudentProfile {
  id: string;
  name: string;
  rollNumber: string;
  systemName: string;
  examTrack: 'GATE_EE' | 'CAT';
  gateBranch?: GateBranch; // 'EE' | 'EC' | 'IN'
  bookmarkedQuestionIds?: string[];
  isLocalDemo?: boolean;
  createdAt: number;
  lastActiveAt: number;
}

export interface QuestionMedia {
  id: string;
  label: string;
  dataUrl: string;
  pageNumber?: number;
  width?: number;
  height?: number;
}

export interface QuestionOption {
  label: 'A' | 'B' | 'C' | 'D';
  text: string;
  imageDataUrl?: string;
}

export type CorrectAnswer =
  | string // MCQ ('A' | 'B' | 'C' | 'D') or TITA exact text/number
  | string[] // MSQ (e.g. ['A', 'C'])
  | { min: number; max: number } // NAT range
  | null;

export interface QuestionSource {
  paperId?: string;
  branchCode?: string; // e.g., 'EE', 'EC', 'IN', 'CAT'
  pdfId?: string;
  pdfName?: string;
  pageNumbers: number[];
  originalQuestionLabel?: string;
  isSample?: boolean;
  extractionConfidence?: 'high' | 'medium' | 'low';
  flaggedForReview?: boolean;
  flagReason?: string;
}

export interface QuestionRecord {
  id: string;
  fingerprint: string;
  examType: ExamType;
  branchCode?: string; // 'EE' | 'EC' | 'IN' | 'CAT'
  year: number | null;
  slot?: string;
  section: string;
  subject: string;
  topic: string;
  questionType: QuestionType;
  questionNumber: number;
  passageId?: string;
  passageTitle?: string;
  passageText?: string;
  passageMedia?: QuestionMedia[];
  promptText: string;
  options?: QuestionOption[];
  correctAnswer: CorrectAnswer;
  marks: number;
  negativeMarks: number;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Unclassified';
  explanation?: string;
  media: QuestionMedia[];
  source: QuestionSource;
  tags: string[];
  archived: boolean;
  approved: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ExamSectionConfig {
  id: string;
  name: string;
  shortName: string;
  durationSec?: number;
  description?: string;
  defaultMarks: number;
  defaultNegativeMarks: number;
}

export interface ExamProfile {
  id: string;
  name: string;
  examType: ExamType;
  year: number;
  description: string;
  totalDurationSec: number;
  sectionTimingMode: 'shared' | 'sectional';
  allowSectionSwitching: boolean;
  allowBackNavigation: boolean;
  calculatorMode: CalculatorMode;
  strictModeDefault: boolean;
  sections: ExamSectionConfig[];
  instructions: string[];
  isBuiltIn?: boolean;
}

export interface MockTestSection {
  id: string;
  name: string;
  shortName: string;
  durationSec?: number;
  questionIds: string[];
}

export interface MockTest {
  id: string;
  title: string;
  description?: string;
  profileId: string;
  examType: ExamType;
  branchCode?: string;
  mode:
    | 'full_mock'
    | 'past_paper'
    | 'sectional'
    | 'topic_practice'
    | 'reattempt_mistakes'
    | 'custom';
  paperId?: string;
  paperVersion?: number;
  sections: MockTestSection[];
  questionIds: string[];
  totalDurationSec: number;
  randomizeOrder: boolean;
  isSample?: boolean;
  createdAt: number;
}

export type PaperExtractionStatus =
  | 'not_extracted'
  | 'extracted_needs_review'
  | 'ready';

export type PaperEditorialStatus =
  | 'draft'
  | 'reviewed'
  | 'published'
  | 'archived';

export type AnswerKeyStatus = 'missing' | 'partial' | 'complete';

export interface EditorialLogEntry {
  id: string;
  timestamp: number;
  editorName: string;
  action: string;
  details?: string;
}

export interface PastPaperRecord {
  id: string; // canonical catalogId e.g. 'gate-ee-2024', 'gate-ec-2024', 'gate-in-2024', 'cat-2024-slot-1'
  title: string;
  examType: ExamType;
  discipline: string; // 'EE' | 'EC' | 'IN' | 'CAT' | 'CUSTOM'
  year: number | null;
  slot: string | null;
  sourceRelativePath?: string;
  sourcePdfId?: string;
  sourcePdfName: string;
  fileSizeBytes: number;
  fileFingerprint?: string;
  pageCount: number;
  profileId: string;
  extractionStatus: PaperExtractionStatus;
  editorialStatus: PaperEditorialStatus;
  answerKeyStatus: AnswerKeyStatus;
  answerKeyProvenance?: string;
  isUnofficialOrReconstructed?: boolean;
  questionCount: number;
  keyedCount: number;
  flaggedCount: number;
  version: number;
  sections: MockTestSection[];
  orderedQuestionIds: string[];
  totalDurationSec: number;
  extractionWarnings: string[];
  editorialLog: EditorialLogEntry[];
  extractedAt?: number;
  reviewedAt?: number;
  publishedAt?: number;
  updatedAt: number;
}

export interface QuestionIssueReport {
  id: string;
  paperId?: string;
  questionId: string;
  questionNumber: number;
  reportedByProfileId: string;
  reportedByName: string;
  category: 'wrong_key' | 'missing_diagram' | 'typo_or_formula' | 'other';
  description: string;
  status: 'open' | 'resolved';
  createdAt: number;
}

export interface QuestionResponse {
  questionId: string;
  status: PaletteStatus;
  selectedOption?: string;
  selectedOptions?: string[];
  numericAnswer?: string;
  timeSpentSec: number;
}

export interface SectionTimerState {
  sectionId: string;
  remainingSec: number;
  deadlineAt?: number;
  completed: boolean;
}

export interface QuestionEvaluation {
  questionId: string;
  section: string;
  subject: string;
  questionType: QuestionType;
  attempted: boolean;
  isCorrect: boolean | null;
  marksAwarded: number;
  maxMarks: number;
  negativeDeducted: number;
  timeSpentSec: number;
  studentAnswerDisplay: string;
  correctAnswerDisplay: string;
}

export interface SectionScoreSummary {
  sectionName: string;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  unkeyed: number;
  marksScored: number;
  maxMarks: number;
  negativeDeducted: number;
  accuracyPct: number;
  totalTimeSec: number;
}

export interface AttemptResult {
  totalMarks: number;
  maxMarks: number;
  netPercentage: number;
  accuracyPct: number;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  unattempted: number;
  unkeyed: number;
  scoringIncomplete: boolean;
  negativeMarksDeducted: number;
  totalTimeSpentSec: number;
  avgTimePerQuestionSec: number;
  sectionBreakdown: SectionScoreSummary[];
  subjectBreakdown: SectionScoreSummary[];
  questionEvaluations: QuestionEvaluation[];
}

export interface ExamAttempt {
  id: string;
  studentProfileId: string;
  testId: string;
  testTitle: string;
  paperId?: string;
  paperVersion?: number;
  branchCode?: string;
  orderedQuestionIds: string[];
  sectionsSnapshot: MockTestSection[];
  profileId: string;
  examType: ExamType;
  candidateName: string;
  rollNumber: string;
  systemName: string;
  strictInputMode: boolean;
  allowUnscoredPractice?: boolean;
  status: 'instructions' | 'in_progress' | 'submitted';
  startedAt: number;
  lastSavedAt: number;
  submittedAt?: number;
  globalDeadlineAt?: number;
  currentSectionIndex: number;
  sectionTimers: Record<string, SectionTimerState>;
  currentQuestionId: string;
  responses: Record<string, QuestionResponse>;
  result?: AttemptResult;
}

export interface StoredPdfFile {
  id: string;
  name: string;
  sizeBytes: number;
  fileFingerprint?: string;
  examType: ExamType;
  discipline?: string;
  year: number | null;
  slot?: string;
  pageCount: number;
  uploadedAt: number;
  blob: Blob;
  extractedQuestionCount: number;
}

export interface ImportDraftQuestion extends QuestionRecord {
  confidenceNotes: string[];
  rawTextSnippet: string;
}

export interface AppSettings {
  candidateName: string;
  rollNumber: string;
  systemName: string;
  defaultExamType: ExamType;
  strictSimulationDefault: boolean;
  showSampleBanner: boolean;
  pwbdExtraTime: boolean;
  optionalOcrLanguage: string;
  linkedInUrl: string;
  instagramUrl: string;
  supportEmail: string;
}

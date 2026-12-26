import type {
  AppSettings,
  ExamAttempt,
  ExamProfile,
  MockTest,
  PaletteStatus,
  PastPaperRecord,
  QuestionRecord,
  QuestionResponse,
  SectionTimerState,
  StudentProfile,
} from '../types/exam';
import { isResponseAttempted } from '../engine/scoring';

export function computeRemainingSeconds(
  deadlineAt: number | undefined,
  fallbackRemainingSec: number,
  nowMs = Date.now()
): number {
  if (!deadlineAt) return Math.max(0, fallbackRemainingSec);
  return Math.max(0, Math.ceil((deadlineAt - nowMs) / 1000));
}

export function createTestFromPaper(
  paper: PastPaperRecord,
  profile: ExamProfile
): MockTest {
  const sections =
    paper.sections.length > 0
      ? paper.sections.map((sec) => ({
          ...sec,
          durationSec:
            profile.sectionTimingMode === 'sectional'
              ? sec.durationSec ||
                Math.round(profile.totalDurationSec / Math.max(1, paper.sections.length))
              : undefined,
        }))
      : [
          {
            id: `sec-${paper.id}`,
            name: paper.title,
            shortName: paper.discipline || 'Paper',
            durationSec:
              profile.sectionTimingMode === 'sectional'
                ? profile.totalDurationSec
                : undefined,
            questionIds: [...paper.orderedQuestionIds],
          },
        ];

  const totalDurationSec =
    profile.sectionTimingMode === 'sectional'
      ? sections.reduce((sum, s) => sum + (s.durationSec || 2400), 0)
      : paper.totalDurationSec || profile.totalDurationSec;

  return {
    id: `paper-test-${paper.id}-v${paper.version}`,
    title: paper.title,
    description: `${paper.questionCount} Questions • ${paper.sourcePdfName}`,
    profileId: profile.id,
    examType: paper.examType,
    mode: 'past_paper',
    paperId: paper.id,
    paperVersion: paper.version,
    sections,
    questionIds: [...paper.orderedQuestionIds],
    totalDurationSec,
    randomizeOrder: false,
    isSample: false,
    createdAt: paper.updatedAt,
  };
}

export function createInitialAttempt(
  test: MockTest,
  profile: ExamProfile,
  settings: AppSettings,
  studentProfile?: StudentProfile,
  nowMs = Date.now()
): ExamAttempt {
  const pwbdMultiplier = settings.pwbdExtraTime ? 4 / 3 : 1;
  const responses: Record<string, QuestionResponse> = {};
  for (const qId of test.questionIds) {
    responses[qId] = {
      questionId: qId,
      status: 'not_visited',
      timeSpentSec: 0,
    };
  }

  const sectionTimers: Record<string, SectionTimerState> = {};
  for (const sec of test.sections) {
    const baseSec =
      sec.durationSec ||
      (profile.sectionTimingMode === 'sectional'
        ? Math.round(test.totalDurationSec / Math.max(1, test.sections.length))
        : test.totalDurationSec);
    sectionTimers[sec.id] = {
      sectionId: sec.id,
      remainingSec: Math.round(baseSec * pwbdMultiplier),
      completed: false,
    };
  }

  const firstQId =
    test.sections[0]?.questionIds[0] || test.questionIds[0] || '';

  return {
    id: `att-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    studentProfileId: studentProfile?.id || 'student-demo-gate',
    testId: test.id,
    testTitle: test.title,
    paperId: test.paperId,
    paperVersion: test.paperVersion,
    orderedQuestionIds: [...test.questionIds],
    sectionsSnapshot: test.sections.map((s) => ({
      ...s,
      questionIds: [...s.questionIds],
    })),
    profileId: profile.id,
    examType: profile.examType,
    candidateName: studentProfile?.name || settings.candidateName || 'Candidate',
    rollNumber: studentProfile?.rollNumber || settings.rollNumber || '000001',
    systemName: studentProfile?.systemName || settings.systemName || 'C001',
    strictInputMode: profile.strictModeDefault ?? settings.strictSimulationDefault,
    allowUnscoredPractice: false,
    status: 'instructions',
    startedAt: nowMs,
    lastSavedAt: nowMs,
    currentSectionIndex: 0,
    sectionTimers,
    currentQuestionId: firstQId,
    responses,
  };
}

export function startAttemptExam(
  attempt: ExamAttempt,
  test: MockTest,
  profile: ExamProfile,
  settings: AppSettings,
  strictMode: boolean,
  nowMs = Date.now()
): ExamAttempt {
  const pwbdMultiplier = settings.pwbdExtraTime ? 4 / 3 : 1;
  const totalSec = Math.round(test.totalDurationSec * pwbdMultiplier);

  const firstSec = test.sections[0];
  const updatedSectionTimers = { ...attempt.sectionTimers };
  if (firstSec && profile.sectionTimingMode === 'sectional') {
    const secDur =
      updatedSectionTimers[firstSec.id]?.remainingSec ??
      Math.round(totalSec / Math.max(1, test.sections.length));
    updatedSectionTimers[firstSec.id] = {
      sectionId: firstSec.id,
      remainingSec: secDur,
      deadlineAt: nowMs + secDur * 1000,
      completed: false,
    };
  }

  const firstQId = firstSec?.questionIds[0] || test.questionIds[0] || '';
  const updatedResponses = { ...attempt.responses };
  if (firstQId && updatedResponses[firstQId]?.status === 'not_visited') {
    updatedResponses[firstQId] = {
      ...updatedResponses[firstQId],
      status: 'not_answered',
    };
  }

  return {
    ...attempt,
    strictInputMode: strictMode,
    status: 'in_progress',
    startedAt: nowMs,
    lastSavedAt: nowMs,
    globalDeadlineAt:
      profile.sectionTimingMode === 'shared' ? nowMs + totalSec * 1000 : undefined,
    currentSectionIndex: 0,
    sectionTimers: updatedSectionTimers,
    currentQuestionId: firstQId,
    responses: updatedResponses,
  };
}

export type CbtActionType =
  | 'VISIT'
  | 'SAVE_AND_NEXT'
  | 'MARK_FOR_REVIEW_AND_NEXT'
  | 'CLEAR_RESPONSE';

export function computeResponseAfterAction(
  action: CbtActionType,
  question: QuestionRecord,
  current?: QuestionResponse
): QuestionResponse {
  const base: QuestionResponse = current
    ? { ...current }
    : {
        questionId: question.id,
        status: 'not_visited',
        timeSpentSec: 0,
      };

  if (action === 'VISIT') {
    if (base.status === 'not_visited') {
      base.status = 'not_answered';
    }
    return base;
  }

  if (action === 'CLEAR_RESPONSE') {
    return {
      ...base,
      selectedOption: undefined,
      selectedOptions: undefined,
      numericAnswer: undefined,
      status: 'not_answered',
    };
  }

  const hasAnswer = isResponseAttempted(question, base);

  if (action === 'SAVE_AND_NEXT') {
    base.status = hasAnswer ? 'answered' : 'not_answered';
    return base;
  }

  if (action === 'MARK_FOR_REVIEW_AND_NEXT') {
    base.status = hasAnswer ? 'answered_and_marked' : 'marked_for_review';
    return base;
  }

  return base;
}

export function countPaletteStatuses(
  questionIds: string[],
  responses: Record<string, QuestionResponse>
): Record<PaletteStatus, number> {
  const counts: Record<PaletteStatus, number> = {
    not_visited: 0,
    not_answered: 0,
    answered: 0,
    marked_for_review: 0,
    answered_and_marked: 0,
  };

  for (const qId of questionIds) {
    const st = responses[qId]?.status || 'not_visited';
    counts[st]++;
  }
  return counts;
}

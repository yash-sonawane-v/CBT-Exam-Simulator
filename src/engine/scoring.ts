import type {
  AttemptResult,
  CorrectAnswer,
  ExamAttempt,
  MockTest,
  QuestionEvaluation,
  QuestionRecord,
  QuestionResponse,
  SectionScoreSummary,
} from '../types/exam';

export function isResponseAttempted(
  question: QuestionRecord,
  response?: QuestionResponse
): boolean {
  if (!response) return false;
  if (question.questionType === 'MCQ') {
    return Boolean(response.selectedOption && response.selectedOption.trim().length > 0);
  }
  if (question.questionType === 'MSQ') {
    return Boolean(response.selectedOptions && response.selectedOptions.length > 0);
  }
  return Boolean(response.numericAnswer && response.numericAnswer.trim().length > 0);
}

export function formatCorrectAnswer(ans: CorrectAnswer): string {
  if (ans === null || ans === undefined) return 'Key Not Supplied';
  if (Array.isArray(ans)) return ans.slice().sort().join(', ');
  if (typeof ans === 'object') {
    return ans.min === ans.max ? `${ans.min}` : `${ans.min} to ${ans.max}`;
  }
  return String(ans);
}

export function formatStudentAnswer(
  question: QuestionRecord,
  response?: QuestionResponse
): string {
  if (!response) return '—';
  if (question.questionType === 'MCQ') {
    return response.selectedOption || '—';
  }
  if (question.questionType === 'MSQ') {
    return response.selectedOptions && response.selectedOptions.length > 0
      ? response.selectedOptions.slice().sort().join(', ')
      : '—';
  }
  return response.numericAnswer && response.numericAnswer.trim() !== ''
    ? response.numericAnswer.trim()
    : '—';
}

function normalizeTextAnswer(val: string): string {
  return val.trim().replace(/\s+/g, '').toLowerCase();
}

export function checkAnswerCorrectness(
  question: QuestionRecord,
  response?: QuestionResponse
): boolean | null {
  if (question.correctAnswer === null || question.correctAnswer === undefined) {
    return null;
  }
  if (!isResponseAttempted(question, response) || !response) {
    return false;
  }

  const key = question.correctAnswer;

  if (question.questionType === 'MCQ') {
    const selected = (response.selectedOption || '').trim().toUpperCase();
    const expected = String(key).trim().toUpperCase();
    return selected === expected;
  }

  if (question.questionType === 'MSQ') {
    const selected = (response.selectedOptions || [])
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .sort();
    const expected = (Array.isArray(key) ? key : String(key).split(/[,;\s]+/))
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
      .sort();
    if (selected.length !== expected.length || expected.length === 0) return false;
    return selected.every((val, idx) => val === expected[idx]);
  }

  if (question.questionType === 'NAT') {
    const rawInput = (response.numericAnswer || '').trim();
    const parsed = Number(rawInput);
    if (!Number.isFinite(parsed)) return false;

    if (typeof key === 'object' && !Array.isArray(key)) {
      const min = Math.min(key.min, key.max);
      const max = Math.max(key.min, key.max);
      return parsed >= min - 1e-6 && parsed <= max + 1e-6;
    }

    const expectedNum = Number(String(key).trim());
    if (Number.isFinite(expectedNum)) {
      return Math.abs(parsed - expectedNum) <= 1e-4;
    }
    return false;
  }

  // TITA
  const rawInput = (response.numericAnswer || '').trim();
  if (typeof key === 'object' && !Array.isArray(key)) {
    const parsed = Number(rawInput);
    if (!Number.isFinite(parsed)) return false;
    return parsed >= key.min - 1e-6 && parsed <= key.max + 1e-6;
  }

  const expectedStr = String(key).trim();
  const numIn = Number(rawInput);
  const numExp = Number(expectedStr);
  if (rawInput !== '' && expectedStr !== '' && Number.isFinite(numIn) && Number.isFinite(numExp)) {
    return Math.abs(numIn - numExp) <= 1e-4;
  }
  return normalizeTextAnswer(rawInput) === normalizeTextAnswer(expectedStr);
}

export function evaluateQuestionResponse(
  question: QuestionRecord,
  response?: QuestionResponse
): QuestionEvaluation {
  const attempted = isResponseAttempted(question, response);
  const timeSpentSec = response?.timeSpentSec ?? 0;
  const studentAnswerDisplay = formatStudentAnswer(question, response);
  const correctAnswerDisplay = formatCorrectAnswer(question.correctAnswer);

  if (question.correctAnswer === null || question.correctAnswer === undefined) {
    return {
      questionId: question.id,
      section: question.section,
      subject: question.subject,
      questionType: question.questionType,
      attempted,
      isCorrect: null,
      marksAwarded: 0,
      maxMarks: question.marks,
      negativeDeducted: 0,
      timeSpentSec,
      studentAnswerDisplay,
      correctAnswerDisplay,
    };
  }

  if (!attempted) {
    return {
      questionId: question.id,
      section: question.section,
      subject: question.subject,
      questionType: question.questionType,
      attempted: false,
      isCorrect: false,
      marksAwarded: 0,
      maxMarks: question.marks,
      negativeDeducted: 0,
      timeSpentSec,
      studentAnswerDisplay,
      correctAnswerDisplay,
    };
  }

  const isCorrect = checkAnswerCorrectness(question, response);
  if (isCorrect) {
    return {
      questionId: question.id,
      section: question.section,
      subject: question.subject,
      questionType: question.questionType,
      attempted: true,
      isCorrect: true,
      marksAwarded: question.marks,
      maxMarks: question.marks,
      negativeDeducted: 0,
      timeSpentSec,
      studentAnswerDisplay,
      correctAnswerDisplay,
    };
  }

  // Wrong answer: MSQ, NAT, TITA have 0 negative marks; MCQ uses question.negativeMarks
  const penalty =
    question.questionType === 'MCQ' ? Math.max(0, question.negativeMarks || 0) : 0;

  return {
    questionId: question.id,
    section: question.section,
    subject: question.subject,
    questionType: question.questionType,
    attempted: true,
    isCorrect: false,
    marksAwarded: penalty > 0 ? -penalty : 0,
    maxMarks: question.marks,
    negativeDeducted: penalty,
    timeSpentSec,
    studentAnswerDisplay,
    correctAnswerDisplay,
  };
}

function buildBreakdown(
  evaluations: QuestionEvaluation[],
  groupBy: 'section' | 'subject'
): SectionScoreSummary[] {
  const groups = new Map<string, QuestionEvaluation[]>();
  for (const ev of evaluations) {
    const key = (groupBy === 'section' ? ev.section : ev.subject) || 'General';
    const arr = groups.get(key) || [];
    arr.push(ev);
    groups.set(key, arr);
  }

  const summaries: SectionScoreSummary[] = [];
  for (const [name, list] of groups.entries()) {
    let attempted = 0;
    let correct = 0;
    let incorrect = 0;
    let unattempted = 0;
    let unkeyed = 0;
    let marksScored = 0;
    let maxMarks = 0;
    let negativeDeducted = 0;
    let totalTimeSec = 0;

    for (const ev of list) {
      maxMarks += ev.maxMarks;
      totalTimeSec += ev.timeSpentSec;
      if (ev.isCorrect === null) {
        unkeyed++;
        if (ev.attempted) attempted++;
        else unattempted++;
        continue;
      }
      if (!ev.attempted) {
        unattempted++;
      } else {
        attempted++;
        if (ev.isCorrect) correct++;
        else incorrect++;
      }
      marksScored += ev.marksAwarded;
      negativeDeducted += ev.negativeDeducted;
    }

    const keyedAttempted = correct + incorrect;
    const accuracyPct = keyedAttempted > 0 ? (correct / keyedAttempted) * 100 : 0;

    summaries.push({
      sectionName: name,
      totalQuestions: list.length,
      attempted,
      correct,
      incorrect,
      unattempted,
      unkeyed,
      marksScored: Number(marksScored.toFixed(2)),
      maxMarks: Number(maxMarks.toFixed(2)),
      negativeDeducted: Number(negativeDeducted.toFixed(2)),
      accuracyPct: Number(accuracyPct.toFixed(1)),
      totalTimeSec,
    });
  }

  return summaries;
}

export function evaluateAttempt(
  test: MockTest,
  questionsMap: Map<string, QuestionRecord>,
  attempt: ExamAttempt
): AttemptResult {
  const orderedIds = test.sections.length > 0
    ? test.sections.flatMap((s) => s.questionIds)
    : test.questionIds;

  const evaluations: QuestionEvaluation[] = [];
  for (const qId of orderedIds) {
    const q = questionsMap.get(qId);
    if (!q) continue;
    const resp = attempt.responses[qId];
    evaluations.push(evaluateQuestionResponse(q, resp));
  }

  let totalMarks = 0;
  let maxMarks = 0;
  let attempted = 0;
  let correct = 0;
  let incorrect = 0;
  let unattempted = 0;
  let unkeyed = 0;
  let negativeMarksDeducted = 0;
  let totalTimeSpentSec = 0;

  for (const ev of evaluations) {
    maxMarks += ev.maxMarks;
    totalTimeSpentSec += ev.timeSpentSec;
    if (ev.isCorrect === null) {
      unkeyed++;
      if (ev.attempted) attempted++;
      else unattempted++;
      continue;
    }
    if (!ev.attempted) {
      unattempted++;
    } else {
      attempted++;
      if (ev.isCorrect) correct++;
      else incorrect++;
    }
    totalMarks += ev.marksAwarded;
    negativeMarksDeducted += ev.negativeDeducted;
  }

  const keyedAttempted = correct + incorrect;
  const accuracyPct = keyedAttempted > 0 ? (correct / keyedAttempted) * 100 : 0;
  const netPercentage = maxMarks > 0 ? (totalMarks / maxMarks) * 100 : 0;
  const avgTimePerQuestionSec =
    evaluations.length > 0 ? totalTimeSpentSec / evaluations.length : 0;

  return {
    totalMarks: Number(totalMarks.toFixed(2)),
    maxMarks: Number(maxMarks.toFixed(2)),
    netPercentage: Number(netPercentage.toFixed(1)),
    accuracyPct: Number(accuracyPct.toFixed(1)),
    totalQuestions: evaluations.length,
    attempted,
    correct,
    incorrect,
    unattempted,
    unkeyed,
    scoringIncomplete: unkeyed > 0,
    negativeMarksDeducted: Number(negativeMarksDeducted.toFixed(2)),
    totalTimeSpentSec,
    avgTimePerQuestionSec: Number(avgTimePerQuestionSec.toFixed(1)),
    sectionBreakdown: buildBreakdown(evaluations, 'section'),
    subjectBreakdown: buildBreakdown(evaluations, 'subject'),
    questionEvaluations: evaluations,
  };
}

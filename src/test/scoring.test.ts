import { describe, expect, it } from 'vitest';
import { evaluateAttempt, evaluateQuestionResponse } from '../engine/scoring';
import type { ExamAttempt, MockTest, QuestionRecord } from '../types/exam';

function makeQ(overrides: Partial<QuestionRecord>): QuestionRecord {
  return {
    id: 'q1',
    fingerprint: 'fp1',
    examType: 'GATE_EE',
    year: 2024,
    section: 'Electrical Engineering',
    subject: 'Control Systems',
    topic: 'General',
    questionType: 'MCQ',
    questionNumber: 1,
    promptText: 'Test',
    options: [
      { label: 'A', text: '1' },
      { label: 'B', text: '2' },
      { label: 'C', text: '3' },
      { label: 'D', text: '4' },
    ],
    correctAnswer: 'A',
    marks: 2,
    negativeMarks: 2 / 3,
    difficulty: 'Medium',
    media: [],
    source: { pageNumbers: [1] },
    tags: [],
    archived: false,
    approved: true,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

describe('Scoring Engine (GATE EE & CAT Rules)', () => {
  it('applies +2 and -2/3 for GATE 2-mark MCQ', () => {
    const q = makeQ({ marks: 2, negativeMarks: 2 / 3, correctAnswer: 'C' });

    const correctEv = evaluateQuestionResponse(q, {
      questionId: q.id,
      status: 'answered',
      selectedOption: 'C',
      timeSpentSec: 30,
    });
    expect(correctEv.isCorrect).toBe(true);
    expect(correctEv.marksAwarded).toBe(2);

    const wrongEv = evaluateQuestionResponse(q, {
      questionId: q.id,
      status: 'answered',
      selectedOption: 'A',
      timeSpentSec: 20,
    });
    expect(wrongEv.isCorrect).toBe(false);
    expect(wrongEv.marksAwarded).toBeCloseTo(-2 / 3, 5);
    expect(wrongEv.negativeDeducted).toBeCloseTo(2 / 3, 5);
  });

  it('awards full marks for MSQ only on exact set match with zero negative marks', () => {
    const q = makeQ({
      id: 'q-msq',
      questionType: 'MSQ',
      marks: 2,
      negativeMarks: 0,
      correctAnswer: ['B', 'D'],
    });

    const partial = evaluateQuestionResponse(q, {
      questionId: q.id,
      status: 'answered',
      selectedOptions: ['B'],
      timeSpentSec: 40,
    });
    expect(partial.isCorrect).toBe(false);
    expect(partial.marksAwarded).toBe(0);
    expect(partial.negativeDeducted).toBe(0);

    const exact = evaluateQuestionResponse(q, {
      questionId: q.id,
      status: 'answered',
      selectedOptions: ['D', 'B'],
      timeSpentSec: 40,
    });
    expect(exact.isCorrect).toBe(true);
    expect(exact.marksAwarded).toBe(2);
  });

  it('evaluates NAT numeric ranges accurately with zero negative marks', () => {
    const q = makeQ({
      id: 'q-nat',
      questionType: 'NAT',
      marks: 2,
      negativeMarks: 0,
      correctAnswer: { min: -19.9, max: -19.7 },
    });

    expect(
      evaluateQuestionResponse(q, {
        questionId: q.id,
        status: 'answered',
        numericAnswer: '-19.82',
        timeSpentSec: 50,
      }).marksAwarded
    ).toBe(2);

    const wrongNat = evaluateQuestionResponse(q, {
      questionId: q.id,
      status: 'answered',
      numericAnswer: '-20.1',
      timeSpentSec: 50,
    });
    expect(wrongNat.isCorrect).toBe(false);
    expect(wrongNat.marksAwarded).toBe(0);
  });

  it('evaluates CAT +3/-1 MCQ and 0-negative TITA and flags missing answer keys', () => {
    const qCatMcq = makeQ({
      id: 'cat-1',
      examType: 'CAT',
      section: 'VARC',
      subject: 'Reading Comprehension',
      questionType: 'MCQ',
      marks: 3,
      negativeMarks: 1,
      correctAnswer: 'B',
    });
    const qCatTita = makeQ({
      id: 'cat-2',
      examType: 'CAT',
      section: 'QA',
      subject: 'Arithmetic',
      questionType: 'TITA',
      marks: 3,
      negativeMarks: 0,
      correctAnswer: '38',
    });
    const qUnkeyed = makeQ({
      id: 'cat-3',
      examType: 'CAT',
      section: 'DILR',
      subject: 'Logical Reasoning',
      questionType: 'MCQ',
      marks: 3,
      negativeMarks: 1,
      correctAnswer: null,
    });

    const map = new Map<string, QuestionRecord>([
      [qCatMcq.id, qCatMcq],
      [qCatTita.id, qCatTita],
      [qUnkeyed.id, qUnkeyed],
    ]);

    const test: MockTest = {
      id: 't1',
      title: 'CAT Test',
      profileId: 'profile-cat-2026-official',
      examType: 'CAT',
      mode: 'custom',
      sections: [
        { id: 's1', name: 'VARC', shortName: 'VARC', questionIds: ['cat-1'] },
        { id: 's2', name: 'DILR', shortName: 'DILR', questionIds: ['cat-3'] },
        { id: 's3', name: 'QA', shortName: 'QA', questionIds: ['cat-2'] },
      ],
      questionIds: ['cat-1', 'cat-3', 'cat-2'],
      totalDurationSec: 3600,
      randomizeOrder: false,
      createdAt: 0,
    };

    const attempt: ExamAttempt = {
      id: 'a1',
      studentProfileId: 'student-demo-cat',
      testId: 't1',
      testTitle: 'CAT Test',
      orderedQuestionIds: ['cat-1', 'cat-3', 'cat-2'],
      sectionsSnapshot: test.sections,
      profileId: 'profile-cat-2026-official',
      examType: 'CAT',
      candidateName: 'Tester',
      rollNumber: '123',
      systemName: 'C001',
      strictInputMode: true,
      status: 'submitted',
      startedAt: 0,
      lastSavedAt: 1000,
      currentSectionIndex: 2,
      sectionTimers: {},
      currentQuestionId: 'cat-2',
      responses: {
        'cat-1': { questionId: 'cat-1', status: 'answered', selectedOption: 'A', timeSpentSec: 45 },
        'cat-2': { questionId: 'cat-2', status: 'answered', numericAnswer: '38', timeSpentSec: 60 },
        'cat-3': { questionId: 'cat-3', status: 'answered', selectedOption: 'C', timeSpentSec: 25 },
      },
    };

    const res = evaluateAttempt(test, map, attempt);
    expect(res.scoringIncomplete).toBe(true);
    expect(res.unkeyed).toBe(1);
    // cat-1 (-1) + cat-2 (+3) = +2
    expect(res.totalMarks).toBe(2);
    expect(res.negativeMarksDeducted).toBe(1);
    expect(res.accuracyPct).toBe(50);
    expect(res.totalTimeSpentSec).toBe(130);
  });
});

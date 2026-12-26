import { describe, expect, it } from 'vitest';
import {
  computeRemainingSeconds,
  computeResponseAfterAction,
  countPaletteStatuses,
  createTestFromPaper,
} from '../engine/examState';
import { buildPastPaperRecord } from '../pdf/paperBuilder';
import { DEFAULT_EXAM_PROFILES, resolveProfileForPaper } from '../data/examProfiles';
import { getGateBranch } from '../data/gateBranches';
import { isValidExternalLinkedInUrl } from '../components/Footer';
import { parseStandaloneAnswerKey } from '../utils/formatters';
import type { QuestionRecord } from '../types/exam';

const sampleMcq: QuestionRecord = {
  id: 'q-test',
  fingerprint: 'fp-test',
  examType: 'GATE_EE',
  year: 2024,
  section: 'EE',
  subject: 'Circuits',
  topic: 'KVL',
  questionType: 'MCQ',
  questionNumber: 1,
  promptText: 'Find V',
  options: [
    { label: 'A', text: '1V' },
    { label: 'B', text: '2V' },
  ],
  correctAnswer: 'A',
  marks: 1,
  negativeMarks: 1 / 3,
  difficulty: 'Easy',
  media: [],
  source: { pageNumbers: [1] },
  tags: [],
  archived: false,
  approved: true,
  createdAt: 0,
  updatedAt: 0,
};

describe('CBT Question State Transitions & Timer', () => {
  it('transitions palette states accurately across all 5 TCS iON states', () => {
    const visited = computeResponseAfterAction('VISIT', sampleMcq);
    expect(visited.status).toBe('not_answered');

    const answered = computeResponseAfterAction('SAVE_AND_NEXT', sampleMcq, {
      ...visited,
      selectedOption: 'B',
    });
    expect(answered.status).toBe('answered');

    const answeredAndMarked = computeResponseAfterAction(
      'MARK_FOR_REVIEW_AND_NEXT',
      sampleMcq,
      answered
    );
    expect(answeredAndMarked.status).toBe('answered_and_marked');

    const cleared = computeResponseAfterAction(
      'CLEAR_RESPONSE',
      sampleMcq,
      answeredAndMarked
    );
    expect(cleared.status).toBe('not_answered');
    expect(cleared.selectedOption).toBeUndefined();

    const markedWithoutAnswer = computeResponseAfterAction(
      'MARK_FOR_REVIEW_AND_NEXT',
      sampleMcq,
      cleared
    );
    expect(markedWithoutAnswer.status).toBe('marked_for_review');
  });

  it('counts palette statuses accurately', () => {
    const counts = countPaletteStatuses(['q1', 'q2', 'q3', 'q4', 'q5'], {
      q1: { questionId: 'q1', status: 'answered', selectedOption: 'A', timeSpentSec: 10 },
      q2: { questionId: 'q2', status: 'not_answered', timeSpentSec: 5 },
      q3: { questionId: 'q3', status: 'marked_for_review', timeSpentSec: 4 },
      q4: {
        questionId: 'q4',
        status: 'answered_and_marked',
        selectedOption: 'B',
        timeSpentSec: 12,
      },
    });
    expect(counts).toEqual({
      answered: 1,
      not_answered: 1,
      marked_for_review: 1,
      answered_and_marked: 1,
      not_visited: 1,
    });
  });

  it('computes remaining seconds from deadline timestamp without drift', () => {
    const now = 1_700_000_000_000;
    const deadline = now + 125_000; // 2m 5s
    expect(computeRemainingSeconds(deadline, 999, now)).toBe(125);
    expect(computeRemainingSeconds(deadline, 999, now + 65_000)).toBe(60);
    expect(computeRemainingSeconds(deadline, 999, now + 200_000)).toBe(0);
  });
});

describe('Standalone Answer Key Parser', () => {
  it('parses GATE Final Answer Key rows including MSQ and NAT ranges', () => {
    const raw = `
      1 8 MCQ GA A 1
      29 8 MSQ EE B; D 1
      48 8 NAT EE -19.90 to -19.70 2
      7 8 MCQ GA MTA 2
    `;
    const parsed = parseStandaloneAnswerKey(raw);
    expect(parsed).toHaveLength(4);
    expect(parsed.find((p) => p.questionNumber === 1)?.correctAnswer).toBe('A');
    expect(parsed.find((p) => p.questionNumber === 29)?.correctAnswer).toEqual(['B', 'D']);
    expect(parsed.find((p) => p.questionNumber === 48)?.correctAnswer).toEqual({
      min: -19.9,
      max: -19.7,
    });
    expect(parsed.find((p) => p.questionNumber === 7)?.isMTA).toBe(true);
  });

  it('parses CAT Cracku inline answer key pairs including TITA numbers', () => {
    const raw = '1. A   2. B   49. 38   50. A   54. 217';
    const parsed = parseStandaloneAnswerKey(raw);
    expect(parsed.find((p) => p.questionNumber === 1)?.correctAnswer).toBe('A');
    expect(parsed.find((p) => p.questionNumber === 49)?.correctAnswer).toBe('38');
    expect(parsed.find((p) => p.questionNumber === 54)?.correctAnswer).toBe('217');
  });
});

describe('Past Paper Builder & Footer LinkedIn Validation', () => {
  it('builds a durable PastPaperRecord and direct CBT MockTest in original question order', () => {
    const q1 = { ...sampleMcq, id: 'p-q1', questionNumber: 1, section: 'General Aptitude' };
    const q2 = { ...sampleMcq, id: 'p-q2', questionNumber: 2, section: 'Electrical Engineering', correctAnswer: null };

    const paper = buildPastPaperRecord({
      paperId: 'gate-ee-2024',
      title: 'GATE EE 2024',
      examType: 'GATE_EE',
      discipline: 'EE',
      year: 2024,
      slot: null,
      sourcePdfName: 'GATE-EE-2024-Question-Paper.pdf',
      fileSizeBytes: 12345,
      pageCount: 48,
      questions: [q2, q1],
      profiles: DEFAULT_EXAM_PROFILES,
    });

    expect(paper.orderedQuestionIds).toEqual(['p-q1', 'p-q2']);
    expect(paper.answerKeyStatus).toBe('partial');
    expect(paper.keyedCount).toBe(1);
    expect(paper.sections.map((s) => s.shortName)).toEqual(['GA', 'EE']);

    const test = createTestFromPaper(paper, DEFAULT_EXAM_PROFILES[0]);
    expect(test.mode).toBe('past_paper');
    expect(test.paperId).toBe('gate-ee-2024');
    expect(test.questionIds).toEqual(['p-q1', 'p-q2']);
  });

  it('hides LinkedIn button unless a valid http/https URL is configured', () => {
    expect(isValidExternalLinkedInUrl('')).toBe(false);
    expect(isValidExternalLinkedInUrl('   ')).toBe(false);
    expect(isValidExternalLinkedInUrl('not-a-url')).toBe(false);
    expect(
      isValidExternalLinkedInUrl('https://www.linkedin.com/in/yash-sonawane-736742317/')
    ).toBe(true);
  });

  it('resolves branch-specific GATE EC and IN profiles and defaults editorial draft status', () => {
    const ecBranch = getGateBranch('EC');
    expect(ecBranch.name).toBe('Electronics and Communication Engineering');
    const inBranch = getGateBranch('IN');
    expect(inBranch.name).toBe('Instrumentation Engineering');

    const ecProfile = resolveProfileForPaper('GATE', 2024, DEFAULT_EXAM_PROFILES, 'EC');
    expect(ecProfile.sections.map((s) => s.shortName)).toEqual(['GA', 'EC']);
    expect(ecProfile.calculatorMode).toBe('scientific');

    const inProfile = resolveProfileForPaper('GATE', 2024, DEFAULT_EXAM_PROFILES, 'IN');
    expect(inProfile.sections.map((s) => s.shortName)).toEqual(['GA', 'IN']);

    const draftPaper = buildPastPaperRecord({
      paperId: 'gate-ec-2024',
      title: 'GATE EC 2024',
      examType: 'GATE',
      discipline: 'EC',
      year: 2024,
      slot: null,
      sourcePdfName: 'GATE-EC-2024-Question-Paper.pdf',
      fileSizeBytes: 1597664,
      pageCount: 48,
      questions: [{ ...sampleMcq, id: 'ec-q1', source: { pageNumbers: [1], flaggedForReview: true }, approved: false }],
      profiles: DEFAULT_EXAM_PROFILES,
      editorialStatus: 'draft',
    });
    expect(draftPaper.editorialStatus).toBe('draft');
  });
});

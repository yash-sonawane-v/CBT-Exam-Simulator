import type { CorrectAnswer, QuestionType } from '../types/exam';

export function formatDurationHMS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatDurationMS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface ParsedAnswerKeyEntry {
  questionNumber: number;
  questionType?: QuestionType;
  section?: string;
  marks?: number;
  correctAnswer: CorrectAnswer;
  isMTA?: boolean;
  explanation?: string;
}

/**
 * Parses standalone answer key text/CSV/JSON pasted or uploaded by the user.
 * Supports:
 * - JSON array: [{ questionNumber, correctAnswer, marks, questionType, explanation }]
 * - GATE table lines: "29 8 MSQ EE B; D 1" or "48 8 NAT EE -19.90 to -19.70 2"
 * - Cracku / simple pairs: "1. A  2. B  49. 38" or "1: A" or "1,A" or "Q1: 12.5 to 13.0"
 */
export function parseStandaloneAnswerKey(raw: string): ParsedAnswerKeyEntry[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Try JSON first
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      return arr
        .filter((item) => item && Number.isFinite(Number(item.questionNumber ?? item.q)))
        .map((item) => ({
          questionNumber: Number(item.questionNumber ?? item.q),
          questionType: item.questionType ?? item.type,
          section: item.section,
          marks: item.marks !== undefined ? Number(item.marks) : undefined,
          correctAnswer: normalizeAnswerValue(item.correctAnswer ?? item.answer ?? item.key),
          explanation: item.explanation,
        }));
    } catch {
      // fallback to text parsing
    }
  }

  const map = new Map<number, ParsedAnswerKeyEntry>();

  // First check line-by-line for GATE official table format or CSV
  const lines = trimmed.split(/\r?\n/);
  let matchedStructuredLines = 0;

  for (const line of lines) {
    const clean = line.trim();
    if (!clean) continue;

    // GATE Final Answer Key row: e.g. "48 8 NAT EE -19.90 to -19.70 2" or "29 8 MSQ EE B; D 1"
    const gateMatch = clean.match(
      /^(\d{1,3})\s+\d+\s+(MCQ|MSQ|NAT)\s+([A-Z]{2,4})\s+(.+?)\s+(1|2)$/i
    );
    if (gateMatch) {
      matchedStructuredLines++;
      const qNum = Number(gateMatch[1]);
      const qType = gateMatch[2].toUpperCase() as QuestionType;
      const section = gateMatch[3].toUpperCase();
      const rawKey = gateMatch[4].trim();
      const marks = Number(gateMatch[5]);
      const isMTA = rawKey.toUpperCase() === 'MTA';
      map.set(qNum, {
        questionNumber: qNum,
        questionType: qType,
        section,
        marks,
        isMTA,
        correctAnswer: isMTA ? null : parseKeyString(rawKey, qType),
      });
      continue;
    }

    // CSV row: "1,A,2,MCQ" or "1,12.5 to 13.0"
    const csvMatch = clean.match(
      /^Q?\.?\s*(\d{1,3})\s*[,;\t|]\s*([^,;\t|]+)(?:[,;\t|]\s*(\d+(?:\.\d+)?))?(?:[,;\t|]\s*(MCQ|MSQ|NAT|TITA))?/i
    );
    if (csvMatch && !clean.includes('. ')) {
      matchedStructuredLines++;
      const qNum = Number(csvMatch[1]);
      const qType = csvMatch[4]?.toUpperCase() as QuestionType | undefined;
      const marks = csvMatch[3] ? Number(csvMatch[3]) : undefined;
      map.set(qNum, {
        questionNumber: qNum,
        questionType: qType,
        marks,
        correctAnswer: parseKeyString(csvMatch[2].trim(), qType),
      });
    }
  }

  if (matchedStructuredLines >= 2) {
    return Array.from(map.values()).sort((a, b) => a.questionNumber - b.questionNumber);
  }

  // Inline / multi-column pairs like "1. A  2. B  3. C  49. 38  50. -1.5 to -1.2"
  const pairRegex =
    /(?:^|\s)Q?\.?\s*(\d{1,3})\s*(?:\.|:|-|\))\s*([A-D](?:\s*[,;/]\s*[A-D])*|-?\d+(?:\.\d+)?\s+to\s+-?\d+(?:\.\d+)?|[A-Za-z0-9./-]+)(?=\s|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = pairRegex.exec(trimmed)) !== null) {
    const qNum = Number(m[1]);
    const rawKey = m[2].trim();
    if (!Number.isFinite(qNum) || qNum <= 0 || qNum > 500) continue;
    map.set(qNum, {
      questionNumber: qNum,
      correctAnswer: parseKeyString(rawKey),
    });
  }

  return Array.from(map.values()).sort((a, b) => a.questionNumber - b.questionNumber);
}

export function normalizeAnswerValue(val: unknown): CorrectAnswer {
  if (val === null || val === undefined || val === '') return null;
  if (Array.isArray(val)) return val.map((v) => String(v).trim().toUpperCase());
  if (typeof val === 'object' && 'min' in val && 'max' in val) {
    return { min: Number((val as { min: number }).min), max: Number((val as { max: number }).max) };
  }
  return parseKeyString(String(val));
}

export function parseKeyString(rawKey: string, hintType?: QuestionType): CorrectAnswer {
  const clean = rawKey.trim();
  if (!clean || clean.toUpperCase() === 'MTA') return null;

  const rangeMatch = clean.match(/^(-?\d+(?:\.\d+)?)\s*(?:to|-|–)\s*(-?\d+(?:\.\d+)?)$/i);
  if (rangeMatch) {
    return {
      min: Number(rangeMatch[1]),
      max: Number(rangeMatch[2]),
    };
  }

  // MSQ multi-option like "B; D" or "A,C" or "ABD"
  if (
    hintType === 'MSQ' ||
    /^[A-D](?:\s*[,;/]\s*[A-D])+$/i.test(clean)
  ) {
    const parts = clean
      .split(/[,;/\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^[A-D]$/.test(s));
    if (parts.length > 0) return parts;
  }

  if (/^[A-D]$/i.test(clean)) {
    return clean.toUpperCase();
  }

  if (hintType === 'NAT' && Number.isFinite(Number(clean))) {
    const n = Number(clean);
    return { min: n, max: n };
  }

  return clean;
}

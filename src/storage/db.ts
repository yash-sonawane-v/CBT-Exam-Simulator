import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppSettings,
  ExamAttempt,
  ExamProfile,
  MockTest,
  PastPaperRecord,
  QuestionIssueReport,
  QuestionRecord,
  StoredPdfFile,
  StudentProfile,
} from '../types/exam';
import { DEFAULT_APP_SETTINGS, DEFAULT_EXAM_PROFILES } from '../data/examProfiles';

interface CbtDbSchema extends DBSchema {
  questions: {
    key: string;
    value: QuestionRecord;
    indexes: {
      by_examType: string;
      by_fingerprint: string;
      by_pdfId: string;
      by_paperId: string;
    };
  };
  papers: {
    key: string;
    value: PastPaperRecord;
    indexes: {
      by_examType: string;
    };
  };
  pdfs: {
    key: string;
    value: StoredPdfFile;
  };
  profiles: {
    key: string;
    value: ExamProfile;
  };
  studentProfiles: {
    key: string;
    value: StudentProfile;
  };
  tests: {
    key: string;
    value: MockTest;
  };
  attempts: {
    key: string;
    value: ExamAttempt;
    indexes: {
      by_studentProfileId: string;
    };
  };
  questionReports: {
    key: string;
    value: QuestionIssueReport;
  };
  settings: {
    key: string;
    value: { id: string; data: unknown };
  };
}

const DB_NAME = 'cbt-exam-simulator-db';
const DB_VERSION = 3;

let dbPromise: Promise<IDBPDatabase<CbtDbSchema>> | null = null;

export function getDb(): Promise<IDBPDatabase<CbtDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<CbtDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, tx) {
        if (oldVersion < 1) {
          const qStore = db.createObjectStore('questions', { keyPath: 'id' });
          qStore.createIndex('by_examType', 'examType');
          qStore.createIndex('by_fingerprint', 'fingerprint');
          qStore.createIndex('by_pdfId', 'source.pdfId');
          qStore.createIndex('by_paperId', 'source.paperId');

          db.createObjectStore('pdfs', { keyPath: 'id' });
          db.createObjectStore('profiles', { keyPath: 'id' });
          db.createObjectStore('tests', { keyPath: 'id' });

          const attStore = db.createObjectStore('attempts', { keyPath: 'id' });
          attStore.createIndex('by_studentProfileId', 'studentProfileId');

          db.createObjectStore('settings', { keyPath: 'id' });
        }

        if (oldVersion >= 1 && oldVersion < 2) {
          const qStore = tx.objectStore('questions');
          if (!qStore.indexNames.contains('by_paperId')) {
            qStore.createIndex('by_paperId', 'source.paperId');
          }
          const attStore = tx.objectStore('attempts');
          if (!attStore.indexNames.contains('by_studentProfileId')) {
            attStore.createIndex('by_studentProfileId', 'studentProfileId');
          }
        }

        if (!db.objectStoreNames.contains('papers')) {
          const pStore = db.createObjectStore('papers', { keyPath: 'id' });
          pStore.createIndex('by_examType', 'examType');
        }
        if (!db.objectStoreNames.contains('studentProfiles')) {
          db.createObjectStore('studentProfiles', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('questionReports')) {
          db.createObjectStore('questionReports', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function initializeDefaultsIfNeeded(
  sampleQuestions: QuestionRecord[],
  sampleTests: MockTest[]
): Promise<void> {
  const db = await getDb();

  const existingProfiles = await db.getAll('profiles');
  if (existingProfiles.length === 0) {
    const tx = db.transaction('profiles', 'readwrite');
    for (const profile of DEFAULT_EXAM_PROFILES) {
      await tx.store.put(profile);
    }
    await tx.done;
  } else {
    const existingIds = new Set(existingProfiles.map((p) => p.id));
    for (const profile of DEFAULT_EXAM_PROFILES) {
      if (!existingIds.has(profile.id)) {
        await db.put('profiles', profile);
      }
    }
  }

  const existingSettings = await db.get('settings', 'app_settings');
  if (!existingSettings) {
    await db.put('settings', { id: 'app_settings', data: DEFAULT_APP_SETTINGS });
  }

  // Seed default local demo student profiles if none exist
  const existingStudents = await db.getAll('studentProfiles');
  if (existingStudents.length === 0) {
    const now = Date.now();
    await db.put('studentProfiles', {
      id: 'student-demo-gate',
      name: 'Local Demo — GATE Student',
      rollNumber: 'GATE26DEMO01',
      systemName: 'C001',
      examTrack: 'GATE_EE',
      gateBranch: 'EE',
      bookmarkedQuestionIds: [],
      isLocalDemo: true,
      createdAt: now,
      lastActiveAt: now,
    });
    await db.put('studentProfiles', {
      id: 'student-demo-cat',
      name: 'Local Demo — CAT',
      rollNumber: 'CAT26DEMO01',
      systemName: 'C002',
      examTrack: 'CAT',
      bookmarkedQuestionIds: [],
      isLocalDemo: true,
      createdAt: now,
      lastActiveAt: now,
    });
  } else {
    // Migrate existing GATE profiles to carry default gateBranch if missing
    for (const sp of existingStudents) {
      if (sp.examTrack === 'GATE_EE' && !sp.gateBranch) {
        await db.put('studentProfiles', { ...sp, gateBranch: 'EE' });
      }
    }
  }

  // Migrate v2 papers to carry editorialStatus & editorialLog if missing
  const existingPapers = await db.getAll('papers');
  for (const p of existingPapers) {
    if (!p.editorialStatus) {
      await db.put('papers', {
        ...p,
        editorialStatus: p.extractionStatus === 'ready' ? 'published' : 'draft',
        editorialLog: p.editorialLog || [],
        publishedAt: p.extractionStatus === 'ready' ? p.reviewedAt || p.updatedAt : undefined,
      });
    }
  }

  const existingQuestions = await db.count('questions');
  const existingTests = await db.count('tests');
  if (existingQuestions === 0 && existingTests === 0 && sampleQuestions.length > 0) {
    const txQ = db.transaction('questions', 'readwrite');
    for (const q of sampleQuestions) {
      await txQ.store.put(q);
    }
    await txQ.done;

    const txT = db.transaction('tests', 'readwrite');
    for (const t of sampleTests) {
      await txT.store.put(t);
    }
    await txT.done;
  }
}

export async function computeBufferSha256(buf: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 32);
  }
  return `len-${buf.byteLength}`;
}

export async function computeQuestionFingerprint(q: {
  examType: string;
  paperId?: string;
  questionNumber?: number;
  promptText: string;
  options?: Array<{ label: string; text: string }>;
}): Promise<string> {
  const normalizedPrompt = q.promptText.replace(/\s+/g, ' ').trim().toLowerCase();
  const normalizedOptions = (q.options || [])
    .map((o) => `${o.label}:${o.text.replace(/\s+/g, ' ').trim().toLowerCase()}`)
    .join('|');
  const paperPart = q.paperId ? `${q.paperId}#${q.questionNumber ?? ''}` : '';
  const payload = `${q.examType}::${paperPart}::${normalizedPrompt}::${normalizedOptions}`;

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(payload);
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24);
  }
  let hash = 5381;
  for (let i = 0; i < payload.length; i++) {
    hash = (hash * 33) ^ payload.charCodeAt(i);
  }
  return `fp_${(hash >>> 0).toString(16)}`;
}

// Student Profiles CRUD
export async function getAllStudentProfiles(): Promise<StudentProfile[]> {
  const db = await getDb();
  const all = await db.getAll('studentProfiles');
  return all.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
}

export async function saveStudentProfile(profile: StudentProfile): Promise<void> {
  const db = await getDb();
  await db.put('studentProfiles', profile);
}

export async function deleteStudentProfile(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('studentProfiles', id);
}

export async function getActiveStudentProfileId(): Promise<string | null> {
  const db = await getDb();
  const row = await db.get('settings', 'active_student_profile_id');
  return typeof row?.data === 'string' ? row.data : null;
}

export async function setActiveStudentProfileId(id: string | null): Promise<void> {
  const db = await getDb();
  await db.put('settings', { id: 'active_student_profile_id', data: id });
}

// Past Papers CRUD
export async function getAllPapers(): Promise<PastPaperRecord[]> {
  const db = await getDb();
  return db.getAll('papers');
}

export async function getPaper(id: string): Promise<PastPaperRecord | undefined> {
  const db = await getDb();
  return db.get('papers', id);
}

export async function savePaper(paper: PastPaperRecord): Promise<void> {
  const db = await getDb();
  await db.put('papers', paper);
}

export async function deletePaper(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('papers', id);
}

// Questions CRUD
export async function getAllQuestions(): Promise<QuestionRecord[]> {
  const db = await getDb();
  return db.getAll('questions');
}

export async function saveQuestion(question: QuestionRecord): Promise<void> {
  const db = await getDb();
  await db.put('questions', question);
}

export async function saveQuestionsBulk(
  questions: QuestionRecord[],
  skipDuplicates = true
): Promise<{ added: number; skippedDuplicates: number; savedIds: string[] }> {
  const db = await getDb();
  const existing = await db.getAll('questions');
  const existingByFp = new Map(existing.map((q) => [q.fingerprint, q]));

  let added = 0;
  let skippedDuplicates = 0;
  const savedIds: string[] = [];
  const tx = db.transaction('questions', 'readwrite');
  for (const q of questions) {
    const dup = existingByFp.get(q.fingerprint);
    if (dup) {
      if (skipDuplicates) {
        skippedDuplicates++;
        savedIds.push(dup.id);
        continue;
      }
      // Update in place preserving existing ID so existing attempts stay linked
      const merged: QuestionRecord = { ...q, id: dup.id, createdAt: dup.createdAt };
      await tx.store.put(merged);
      savedIds.push(dup.id);
      added++;
      continue;
    }
    existingByFp.set(q.fingerprint, q);
    await tx.store.put(q);
    savedIds.push(q.id);
    added++;
  }
  await tx.done;
  return { added, skippedDuplicates, savedIds };
}

export async function savePaperQuestionsReplace(
  paperId: string,
  newQuestions: QuestionRecord[]
): Promise<QuestionRecord[]> {
  const db = await getDb();
  const allExisting = await db.getAll('questions');
  const existingForPaper = new Map<number, QuestionRecord>();
  for (const q of allExisting) {
    if (q.source.paperId === paperId) {
      existingForPaper.set(q.questionNumber, q);
    }
  }

  // Only delete questions of this paper that are not referenced by any active attempt
  const attempts = await db.getAll('attempts');
  const activeAttemptQIds = new Set<string>();
  for (const a of attempts) {
    if (a.paperId === paperId) {
      for (const qId of a.orderedQuestionIds || Object.keys(a.responses)) {
        activeAttemptQIds.add(qId);
      }
    }
  }

  // Note: If any in-progress attempt references old IDs, preserve existing IDs by questionNumber when possible!
  const storedList: QuestionRecord[] = [];
  const newQNums = new Set(newQuestions.map((q) => q.questionNumber));
  const tx = db.transaction('questions', 'readwrite');

  for (const oldQ of existingForPaper.values()) {
    if (!newQNums.has(oldQ.questionNumber) && !activeAttemptQIds.has(oldQ.id)) {
      await tx.store.delete(oldQ.id);
    }
  }

  for (const q of newQuestions) {
    const prev = existingForPaper.get(q.questionNumber);
    const idToUse = prev && !activeAttemptQIds.has(prev.id) ? prev.id : prev && activeAttemptQIds.has(prev.id) ? q.id : q.id;
    const record: QuestionRecord = {
      ...q,
      id: idToUse,
      source: { ...q.source, paperId },
    };
    await tx.store.put(record);
    storedList.push(record);
  }
  await tx.done;
  return storedList.sort((a, b) => a.questionNumber - b.questionNumber);
}

export async function deleteQuestion(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('questions', id);
}

export async function clearSampleData(): Promise<void> {
  const db = await getDb();
  const allQuestions = await db.getAll('questions');
  const txQ = db.transaction('questions', 'readwrite');
  for (const q of allQuestions) {
    if (q.source.isSample) {
      await txQ.store.delete(q.id);
    }
  }
  await txQ.done;

  const allTests = await db.getAll('tests');
  const txT = db.transaction('tests', 'readwrite');
  for (const t of allTests) {
    if (t.isSample) {
      await txT.store.delete(t.id);
    }
  }
  await txT.done;
}

// PDFs CRUD
export async function savePdfFile(pdf: StoredPdfFile): Promise<void> {
  const db = await getDb();
  await db.put('pdfs', pdf);
}

export async function getAllPdfs(): Promise<StoredPdfFile[]> {
  const db = await getDb();
  return db.getAll('pdfs');
}

export async function getPdfFile(id: string): Promise<StoredPdfFile | undefined> {
  const db = await getDb();
  return db.get('pdfs', id);
}

export async function deletePdfFile(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('pdfs', id);
}

// Profiles CRUD
export async function getAllProfiles(): Promise<ExamProfile[]> {
  const db = await getDb();
  return db.getAll('profiles');
}

export async function saveProfile(profile: ExamProfile): Promise<void> {
  const db = await getDb();
  await db.put('profiles', profile);
}

export async function deleteProfile(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('profiles', id);
}

// Tests CRUD
export async function getAllTests(): Promise<MockTest[]> {
  const db = await getDb();
  return db.getAll('tests');
}

export async function saveTest(test: MockTest): Promise<void> {
  const db = await getDb();
  await db.put('tests', test);
}

export async function deleteTest(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('tests', id);
}

// Attempts CRUD
export async function getAllAttempts(): Promise<ExamAttempt[]> {
  const db = await getDb();
  const list = await db.getAll('attempts');
  return list.sort((a, b) => b.startedAt - a.startedAt);
}

export async function saveAttempt(attempt: ExamAttempt): Promise<void> {
  const db = await getDb();
  await db.put('attempts', attempt);
}

export async function deleteAttempt(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('attempts', id);
}

// Question Issue Reports CRUD
export async function getAllQuestionReports(): Promise<QuestionIssueReport[]> {
  const db = await getDb();
  const list = await db.getAll('questionReports');
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveQuestionReport(report: QuestionIssueReport): Promise<void> {
  const db = await getDb();
  await db.put('questionReports', report);
}

// Settings CRUD
export async function getAppSettings(): Promise<AppSettings> {
  const db = await getDb();
  const row = await db.get('settings', 'app_settings');
  return row ? { ...DEFAULT_APP_SETTINGS, ...(row.data as Partial<AppSettings>) } : DEFAULT_APP_SETTINGS;
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put('settings', { id: 'app_settings', data: settings });
}

export interface BackupPayload {
  version: 2;
  exportedAt: number;
  questions: QuestionRecord[];
  papers: PastPaperRecord[];
  profiles: ExamProfile[];
  studentProfiles: StudentProfile[];
  tests: MockTest[];
  attempts: ExamAttempt[];
  settings: AppSettings;
}

export async function exportBackupData(): Promise<BackupPayload> {
  const [questions, papers, profiles, studentProfiles, tests, attempts, settings] =
    await Promise.all([
      getAllQuestions(),
      getAllPapers(),
      getAllProfiles(),
      getAllStudentProfiles(),
      getAllTests(),
      getAllAttempts(),
      getAppSettings(),
    ]);
  return {
    version: 2,
    exportedAt: Date.now(),
    questions,
    papers,
    profiles,
    studentProfiles,
    tests,
    attempts,
    settings,
  };
}

export async function importBackupData(payload: BackupPayload | { version: 1; questions: QuestionRecord[]; profiles?: ExamProfile[]; tests?: MockTest[]; attempts?: ExamAttempt[]; settings?: AppSettings }): Promise<{
  questionsAdded: number;
  papersAdded: number;
  testsAdded: number;
  attemptsAdded: number;
}> {
  if (!payload || (payload.version !== 1 && payload.version !== 2) || !Array.isArray(payload.questions)) {
    throw new Error('Invalid backup file format.');
  }

  const db = await getDb();
  const { added: questionsAdded } = await saveQuestionsBulk(payload.questions, true);

  let papersAdded = 0;
  if ('papers' in payload && Array.isArray(payload.papers)) {
    for (const p of payload.papers) {
      const existing = await db.get('papers', p.id);
      if (!existing) {
        await db.put('papers', p);
        papersAdded++;
      }
    }
  }

  if (Array.isArray(payload.profiles)) {
    for (const p of payload.profiles) {
      await db.put('profiles', p);
    }
  }

  if ('studentProfiles' in payload && Array.isArray(payload.studentProfiles)) {
    for (const sp of payload.studentProfiles) {
      const existing = await db.get('studentProfiles', sp.id);
      if (!existing) {
        await db.put('studentProfiles', sp);
      }
    }
  }

  let testsAdded = 0;
  if (Array.isArray(payload.tests)) {
    for (const t of payload.tests) {
      const existing = await db.get('tests', t.id);
      if (!existing) {
        await db.put('tests', t);
        testsAdded++;
      }
    }
  }

  let attemptsAdded = 0;
  if (Array.isArray(payload.attempts)) {
    for (const a of payload.attempts) {
      const existing = await db.get('attempts', a.id);
      if (!existing) {
        await db.put('attempts', a);
        attemptsAdded++;
      }
    }
  }

  if (payload.settings) {
    await saveAppSettings({ ...DEFAULT_APP_SETTINGS, ...payload.settings });
  }

  return { questionsAdded, papersAdded, testsAdded, attemptsAdded };
}

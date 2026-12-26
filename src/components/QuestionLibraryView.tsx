import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckSquare,
  Edit3,
  KeyRound,
  PlusSquare,
  Search,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  ExamAttempt,
  ExamProfile,
  ExamType,
  MockTest,
  QuestionRecord,
  QuestionType,
} from '../types/exam';
import {
  deleteQuestion,
  saveQuestion,
  saveTest,
} from '../storage/db';
import { parseKeyString, parseStandaloneAnswerKey } from '../utils/formatters';
import { formatCorrectAnswer } from '../engine/scoring';
import { MathText } from '../utils/mathRender';

interface QuestionLibraryViewProps {
  questions: QuestionRecord[];
  profiles: ExamProfile[];
  attempts: ExamAttempt[];
  onRefresh: () => void;
  onLaunchCreatedTest: (test: MockTest) => void;
}

export const QuestionLibraryView: React.FC<QuestionLibraryViewProps> = ({
  questions,
  profiles,
  attempts,
  onRefresh,
  onLaunchCreatedTest,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [examFilter, setExamFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [marksFilter, setMarksFilter] = useState<string>('ALL');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('ALL');
  const [pdfFilter, setPdfFilter] = useState<string>('ALL');
  const [attemptFilter, setAttemptFilter] = useState<
    'ALL' | 'UNATTEMPTED' | 'CORRECT' | 'INCORRECT'
  >('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingQuestion, setEditingQuestion] = useState<QuestionRecord | null>(null);
  const [showCreateTestModal, setShowCreateTestModal] = useState(false);
  const [newTestTitle, setNewTestTitle] = useState('Custom Practice Set');
  const [newTestProfileId, setNewTestProfileId] = useState(
    profiles[0]?.id || 'profile-gate-ee-official'
  );
  const [newTestDurationMin, setNewTestDurationMin] = useState(30);
  const [newTestRandomize, setNewTestRandomize] = useState(false);

  // Bulk Answer Key Modal
  const [showBulkKeyModal, setShowBulkKeyModal] = useState(false);
  const [bulkKeyText, setBulkKeyText] = useState('');

  // Latest attempt status per questionId
  const latestEvalMap = useMemo(() => {
    const map = new Map<string, boolean | null>();
    const submitted = attempts
      .filter((a) => a.status === 'submitted' && a.result)
      .sort((a, b) => (a.submittedAt || 0) - (b.submittedAt || 0));
    for (const att of submitted) {
      for (const ev of att.result!.questionEvaluations) {
        if (ev.attempted) {
          map.set(ev.questionId, ev.isCorrect);
        }
      }
    }
    return map;
  }, [attempts]);

  const distinctYears = useMemo(
    () =>
      Array.from(new Set(questions.map((q) => q.year).filter(Boolean) as number[])).sort(
        (a, b) => b - a
      ),
    [questions]
  );
  const distinctSections = useMemo(
    () => Array.from(new Set(questions.map((q) => q.section).filter(Boolean))).sort(),
    [questions]
  );
  const distinctSubjects = useMemo(
    () => Array.from(new Set(questions.map((q) => q.subject).filter(Boolean))).sort(),
    [questions]
  );
  const distinctPdfs = useMemo(
    () => Array.from(new Set(questions.map((q) => q.source.pdfName).filter(Boolean) as string[])).sort(),
    [questions]
  );

  const filteredQuestions = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return questions.filter((q) => {
      if (!showArchived && q.archived) return false;
      if (examFilter !== 'ALL' && q.examType !== examFilter) return false;
      if (yearFilter !== 'ALL' && String(q.year) !== yearFilter) return false;
      if (sectionFilter !== 'ALL' && q.section !== sectionFilter) return false;
      if (subjectFilter !== 'ALL' && q.subject !== subjectFilter) return false;
      if (typeFilter !== 'ALL' && q.questionType !== typeFilter) return false;
      if (marksFilter !== 'ALL' && String(q.marks) !== marksFilter) return false;
      if (difficultyFilter !== 'ALL' && q.difficulty !== difficultyFilter) return false;
      if (pdfFilter !== 'ALL' && q.source.pdfName !== pdfFilter) return false;

      if (attemptFilter !== 'ALL') {
        const status = latestEvalMap.get(q.id);
        if (attemptFilter === 'UNATTEMPTED' && status !== undefined) return false;
        if (attemptFilter === 'CORRECT' && status !== true) return false;
        if (attemptFilter === 'INCORRECT' && status !== false) return false;
      }

      if (qLower) {
        const hay = `${q.promptText} ${q.subject} ${q.topic} ${q.section} ${q.tags.join(' ')} ${q.source.pdfName || ''}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });
  }, [
    questions,
    showArchived,
    examFilter,
    yearFilter,
    sectionFilter,
    subjectFilter,
    typeFilter,
    marksFilter,
    difficultyFilter,
    pdfFilter,
    attemptFilter,
    searchQuery,
    latestEvalMap,
  ]);

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    if (filteredQuestions.every((q) => selectedIds.has(q.id)) && filteredQuestions.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredQuestions.map((q) => q.id)));
    }
  }

  async function handleArchiveSelected(archiveFlag: boolean) {
    for (const q of questions) {
      if (selectedIds.has(q.id)) {
        await saveQuestion({ ...q, archived: archiveFlag, updatedAt: Date.now() });
      }
    }
    setSelectedIds(new Set());
    onRefresh();
  }

  async function handleDeleteSingle(id: string) {
    await deleteQuestion(id);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    onRefresh();
  }

  async function handleCreateCustomTest(launchImmediately: boolean) {
    const selectedList = questions.filter((q) => selectedIds.has(q.id));
    if (selectedList.length === 0) return;

    const profile = profiles.find((p) => p.id === newTestProfileId) || profiles[0];
    // Group by section
    const sectionGroups = new Map<string, string[]>();
    for (const q of selectedList) {
      const sec = q.section || 'Practice';
      const arr = sectionGroups.get(sec) || [];
      arr.push(q.id);
      sectionGroups.set(sec, arr);
    }

    const totalSec = Math.max(60, newTestDurationMin * 60);
    const secCount = sectionGroups.size || 1;

    const test: MockTest = {
      id: `test-${Date.now()}`,
      title: newTestTitle.trim() || `Custom Test (${selectedList.length} Qs)`,
      profileId: profile.id,
      examType: profile.examType,
      mode: 'custom',
      sections: Array.from(sectionGroups.entries()).map(([name, qIds], i) => ({
        id: `sec-custom-${i}-${Date.now()}`,
        name,
        shortName: name.length > 10 ? name.slice(0, 8) : name,
        durationSec:
          profile.sectionTimingMode === 'sectional'
            ? Math.max(60, Math.round(totalSec / secCount))
            : undefined,
        questionIds: qIds,
      })),
      questionIds: selectedList.map((q) => q.id),
      totalDurationSec: totalSec,
      randomizeOrder: newTestRandomize,
      createdAt: Date.now(),
    };

    await saveTest(test);
    setShowCreateTestModal(false);
    onRefresh();
    if (launchImmediately) {
      onLaunchCreatedTest(test);
    }
  }

  async function handleApplyBulkKeys() {
    const entries = parseStandaloneAnswerKey(bulkKeyText);
    if (entries.length === 0) return;
    const byQ = new Map(entries.map((e) => [e.questionNumber, e]));

    const targetPool =
      selectedIds.size > 0
        ? filteredQuestions.filter((q) => selectedIds.has(q.id))
        : filteredQuestions;

    for (const q of targetPool) {
      const entry = byQ.get(q.questionNumber);
      if (!entry) continue;
      await saveQuestion({
        ...q,
        questionType: entry.questionType || q.questionType,
        marks: entry.marks ?? q.marks,
        correctAnswer: entry.correctAnswer,
        explanation: entry.explanation || q.explanation,
        updatedAt: Date.now(),
      });
    }
    setShowBulkKeyModal(false);
    setBulkKeyText('');
    onRefresh();
  }

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search question text, topic, tag, or source PDF..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowBulkKeyModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <KeyRound className="h-3.5 w-3.5 text-amber-600" />
              Import Keys
            </button>
            <button
              disabled={selectedIds.size === 0}
              onClick={() => handleArchiveSelected(!showArchived)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <Archive className="h-3.5 w-3.5" />
              {showArchived ? 'Unarchive' : 'Archive'} ({selectedIds.size})
            </button>
            <button
              disabled={selectedIds.size === 0}
              onClick={() => {
                setNewTestTitle(`Custom Practice (${selectedIds.size} Qs)`);
                setShowCreateTestModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
            >
              <PlusSquare className="h-3.5 w-3.5" />
              Create Test ({selectedIds.size})
            </button>
          </div>
        </div>

        {/* Multi-Filters */}
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:grid-cols-8">
          <select
            value={examFilter}
            onChange={(e) => setExamFilter(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="ALL">All Exams</option>
            <option value="GATE_EE">GATE EE</option>
            <option value="CAT">CAT</option>
            <option value="CUSTOM">Custom</option>
          </select>

          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="ALL">All Years</option>
            {distinctYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>

          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="ALL">All Sections</option>
            {distinctSections.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="ALL">All Subjects</option>
            {distinctSubjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="ALL">All Types</option>
            <option value="MCQ">MCQ</option>
            <option value="MSQ">MSQ</option>
            <option value="NAT">NAT</option>
            <option value="TITA">TITA</option>
          </select>

          <select
            value={marksFilter}
            onChange={(e) => setMarksFilter(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="ALL">All Marks</option>
            <option value="1">1 Mark</option>
            <option value="2">2 Marks</option>
            <option value="3">3 Marks</option>
          </select>

          <select
            value={pdfFilter}
            onChange={(e) => setPdfFilter(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="ALL">All Source PDFs</option>
            {distinctPdfs.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={attemptFilter}
            onChange={(e) =>
              setAttemptFilter(
                e.target.value as 'ALL' | 'UNATTEMPTED' | 'CORRECT' | 'INCORRECT'
              )
            }
            className="rounded border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="ALL">Attempt Status</option>
            <option value="UNATTEMPTED">Unattempted</option>
            <option value="CORRECT">Attempted Correct</option>
            <option value="INCORRECT">Attempted Incorrect</option>
          </select>
        </div>

        <div className="mt-2.5 flex items-center justify-between text-xs text-slate-600">
          <div className="flex items-center gap-3">
            <button
              onClick={toggleSelectAllVisible}
              className="inline-flex items-center gap-1.5 font-medium text-indigo-600 hover:underline"
            >
              {filteredQuestions.length > 0 &&
              filteredQuestions.every((q) => selectedIds.has(q.id)) ? (
                <CheckSquare className="h-3.5 w-3.5" />
              ) : (
                <Square className="h-3.5 w-3.5" />
              )}
              Select All Filtered ({filteredQuestions.length})
            </button>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
              />
              Show Archived
            </label>
          </div>
          <span>Showing {filteredQuestions.length} of {questions.length} total questions</span>
        </div>
      </div>

      {/* Question Cards List */}
      <div className="space-y-3">
        {filteredQuestions.map((q) => {
          const isSelected = selectedIds.has(q.id);
          const evalStatus = latestEvalMap.get(q.id);
          return (
            <div
              key={q.id}
              className={`rounded-xl border bg-white p-4 shadow-xs transition ${
                isSelected ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-slate-200'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(q.id)}
                    className="mt-1 h-4 w-4 rounded text-indigo-600"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-900">
                        {q.source.originalQuestionLabel || `Q.${q.questionNumber}`}
                      </span>
                      <span className="rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                        {q.examType} {q.year ?? ''}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                        {q.section} • {q.subject}
                      </span>
                      <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                        {q.questionType} (+{q.marks} / -{Number(q.negativeMarks.toFixed(2))})
                      </span>
                      {q.source.isSample && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                          SAMPLE
                        </span>
                      )}
                      {q.correctAnswer === null && (
                        <span className="rounded bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                          NO KEY
                        </span>
                      )}
                      {evalStatus === true && (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700">
                          Last: Correct
                        </span>
                      )}
                      {evalStatus === false && (
                        <span className="rounded bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                          Last: Incorrect
                        </span>
                      )}
                    </div>

                    <div className="mt-2 text-sm text-slate-800">
                      <MathText text={q.promptText} />
                    </div>

                    {q.media.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {q.media.map((m) => (
                          <img
                            key={m.id}
                            src={m.dataUrl}
                            alt={m.label}
                            className="max-h-28 rounded border border-slate-200 bg-white object-contain"
                          />
                        ))}
                      </div>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-500">
                      <span>
                        Key: <strong className="text-slate-700">{formatCorrectAnswer(q.correctAnswer)}</strong>
                      </span>
                      {q.source.pdfName && (
                        <span>
                          Source: {q.source.pdfName} (p.{q.source.pageNumbers.join(', ')})
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => setEditingQuestion(q)}
                    className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                    title="Edit question"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteSingle(q.id)}
                    className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600"
                    title="Delete question"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {filteredQuestions.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No questions match your current filters.
          </div>
        )}
      </div>

      {/* Edit Question Modal */}
      {editingQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              Edit Question ({editingQuestion.source.originalQuestionLabel || `Q.${editingQuestion.questionNumber}`})
            </h3>
            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <label className="block">
                  <span className="font-medium text-slate-600">Type</span>
                  <select
                    value={editingQuestion.questionType}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        questionType: e.target.value as QuestionType,
                      })
                    }
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                  >
                    <option value="MCQ">MCQ</option>
                    <option value="MSQ">MSQ</option>
                    <option value="NAT">NAT</option>
                    <option value="TITA">TITA</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-medium text-slate-600">Subject</span>
                  <input
                    type="text"
                    value={editingQuestion.subject}
                    onChange={(e) =>
                      setEditingQuestion({ ...editingQuestion, subject: e.target.value })
                    }
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-600">Difficulty</span>
                  <select
                    value={editingQuestion.difficulty}
                    onChange={(e) =>
                      setEditingQuestion({
                        ...editingQuestion,
                        difficulty: e.target.value as QuestionRecord['difficulty'],
                      })
                    }
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                    <option value="Unclassified">Unclassified</option>
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="font-medium text-slate-600">Prompt Text</span>
                <textarea
                  rows={4}
                  value={editingQuestion.promptText}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, promptText: e.target.value })
                  }
                  className="mt-1 w-full rounded border border-slate-300 p-2 text-sm"
                />
              </label>

              <label className="block">
                <span className="font-medium text-slate-600">
                  Correct Answer (e.g. A | B, D | 12.5 to 13.0)
                </span>
                <input
                  type="text"
                  value={
                    editingQuestion.correctAnswer === null
                      ? ''
                      : formatCorrectAnswer(editingQuestion.correctAnswer)
                  }
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      correctAnswer: e.target.value.trim()
                        ? parseKeyString(e.target.value, editingQuestion.questionType)
                        : null,
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </label>

              <label className="block">
                <span className="font-medium text-slate-600">Tags (comma separated)</span>
                <input
                  type="text"
                  value={editingQuestion.tags.join(', ')}
                  onChange={(e) =>
                    setEditingQuestion({
                      ...editingQuestion,
                      tags: e.target.value
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean),
                    })
                  }
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-1.5"
                />
              </label>

              <label className="block">
                <span className="font-medium text-slate-600">Explanation</span>
                <textarea
                  rows={3}
                  value={editingQuestion.explanation || ''}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, explanation: e.target.value })
                  }
                  className="mt-1 w-full rounded border border-slate-300 p-2"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setEditingQuestion(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await saveQuestion({ ...editingQuestion, updatedAt: Date.now() });
                  setEditingQuestion(null);
                  onRefresh();
                }}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Test Modal */}
      {showCreateTestModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              Create Test from {selectedIds.size} Selected Questions
            </h3>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block">
                <span className="font-medium text-slate-700">Test Title</span>
                <input
                  type="text"
                  value={newTestTitle}
                  onChange={(e) => setNewTestTitle(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm"
                />
              </label>
              <label className="block">
                <span className="font-medium text-slate-700">Exam Profile</span>
                <select
                  value={newTestProfileId}
                  onChange={(e) => setNewTestProfileId(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm"
                >
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="font-medium text-slate-700">Duration (minutes)</span>
                <input
                  type="number"
                  min={1}
                  value={newTestDurationMin}
                  onChange={(e) => setNewTestDurationMin(Number(e.target.value) || 10)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm"
                />
              </label>
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newTestRandomize}
                  onChange={(e) => setNewTestRandomize(e.target.checked)}
                />
                <span>Randomize question order</span>
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowCreateTestModal(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => handleCreateCustomTest(false)}
                className="rounded-lg border border-indigo-600 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                Save Test
              </button>
              <button
                onClick={() => handleCreateCustomTest(true)}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Save &amp; Launch CBT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Keys Modal */}
      {showBulkKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              Import Answer Keys to Library
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Matches keys by Question Number across {selectedIds.size > 0 ? 'selected' : 'filtered'} questions.
            </p>
            <textarea
              rows={7}
              value={bulkKeyText}
              onChange={(e) => setBulkKeyText(e.target.value)}
              placeholder="1. A  2. C  3. 14.5 to 15.0"
              className="mt-3 w-full rounded-lg border border-slate-300 p-3 font-mono-code text-xs"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setShowBulkKeyModal(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleApplyBulkKeys}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Apply Keys
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

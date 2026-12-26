import React, { useMemo, useState } from 'react';
import {
  Clock,
  Layers,
  Play,
  Plus,
  Shuffle,
  Trash2,
} from 'lucide-react';
import type {
  ExamProfile,
  MockTest,
  MockTestSection,
  QuestionRecord,
} from '../types/exam';
import { deleteTest, saveTest } from '../storage/db';

interface MockTestsViewProps {
  tests: MockTest[];
  questions: QuestionRecord[];
  profiles: ExamProfile[];
  onRefresh: () => void;
  onStartTest: (test: MockTest) => void;
}

export const MockTestsView: React.FC<MockTestsViewProps> = ({
  tests,
  questions,
  profiles,
  onRefresh,
  onStartTest,
}) => {
  const [showBuilder, setShowBuilder] = useState(false);
  const [title, setTitle] = useState('');
  const [profileId, setProfileId] = useState(profiles[0]?.id || 'profile-gate-ee-official');
  const [sourcePdfFilter, setSourcePdfFilter] = useState<string>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [maxQuestions, setMaxQuestions] = useState<number>(65);
  const [durationMin, setDurationMin] = useState<number>(180);
  const [randomizeOrder, setRandomizeOrder] = useState<boolean>(false);

  const selectedProfile = useMemo(
    () => profiles.find((p) => p.id === profileId) || profiles[0],
    [profiles, profileId]
  );

  const activeQuestions = useMemo(
    () => questions.filter((q) => !q.archived),
    [questions]
  );

  const availablePdfs = useMemo(
    () =>
      Array.from(
        new Set(
          activeQuestions
            .filter((q) =>
              selectedProfile.examType === 'CUSTOM'
                ? true
                : q.examType === selectedProfile.examType
            )
            .map((q) => q.source.pdfName)
            .filter(Boolean) as string[]
        )
      ),
    [activeQuestions, selectedProfile]
  );

  const availableSubjects = useMemo(
    () =>
      Array.from(
        new Set(
          activeQuestions
            .filter((q) =>
              selectedProfile.examType === 'CUSTOM'
                ? true
                : q.examType === selectedProfile.examType
            )
            .map((q) => q.subject)
            .filter(Boolean)
        )
      ).sort(),
    [activeQuestions, selectedProfile]
  );

  const candidateQuestions = useMemo(() => {
    return activeQuestions.filter((q) => {
      if (selectedProfile.examType !== 'CUSTOM' && q.examType !== selectedProfile.examType) {
        return false;
      }
      if (sourcePdfFilter !== 'ALL' && q.source.pdfName !== sourcePdfFilter) return false;
      if (subjectFilter !== 'ALL' && q.subject !== subjectFilter) return false;
      return true;
    });
  }, [activeQuestions, selectedProfile, sourcePdfFilter, subjectFilter]);

  function handleProfileChange(id: string) {
    setProfileId(id);
    const p = profiles.find((x) => x.id === id);
    if (p) {
      setDurationMin(Math.round(p.totalDurationSec / 60));
      setMaxQuestions(p.examType === 'GATE_EE' ? 65 : p.examType === 'CAT' ? 68 : 30);
    }
    setSourcePdfFilter('ALL');
    setSubjectFilter('ALL');
  }

  async function handleGenerateTest(launchNow: boolean) {
    if (candidateQuestions.length === 0) return;

    let pool = [...candidateQuestions];
    if (randomizeOrder) {
      pool.sort(() => Math.random() - 0.5);
    } else {
      pool.sort((a, b) => a.questionNumber - b.questionNumber);
    }
    pool = pool.slice(0, Math.max(1, maxQuestions));

    // Group into profile sections if matching, otherwise by question.section
    const sectionMap = new Map<string, string[]>();
    for (const q of pool) {
      const secName = q.section || 'Practice';
      const arr = sectionMap.get(secName) || [];
      arr.push(q.id);
      sectionMap.set(secName, arr);
    }

    const totalSec = Math.max(60, durationMin * 60);
    const sections: MockTestSection[] = [];

    if (selectedProfile.sections.length > 0 && selectedProfile.examType !== 'CUSTOM') {
      // Order according to official profile sections first
      for (const profSec of selectedProfile.sections) {
        const matchedIds: string[] = [];
        for (const [secName, ids] of sectionMap.entries()) {
          if (
            secName.toLowerCase() === profSec.name.toLowerCase() ||
            secName.toLowerCase() === profSec.shortName.toLowerCase() ||
            profSec.name.toLowerCase().includes(secName.toLowerCase())
          ) {
            matchedIds.push(...ids);
            sectionMap.delete(secName);
          }
        }
        if (matchedIds.length > 0) {
          sections.push({
            id: profSec.id,
            name: profSec.name,
            shortName: profSec.shortName,
            durationSec:
              selectedProfile.sectionTimingMode === 'sectional'
                ? profSec.durationSec || Math.round(totalSec / selectedProfile.sections.length)
                : undefined,
            questionIds: matchedIds,
          });
        }
      }
      // Append any remaining unmatched sections
      for (const [secName, ids] of sectionMap.entries()) {
        sections.push({
          id: `sec-${secName.toLowerCase().replace(/\s+/g, '-')}`,
          name: secName,
          shortName: secName.slice(0, 10),
          durationSec:
            selectedProfile.sectionTimingMode === 'sectional'
              ? Math.round(totalSec / Math.max(1, sections.length + 1))
              : undefined,
          questionIds: ids,
        });
      }
    } else {
      for (const [secName, ids] of sectionMap.entries()) {
        sections.push({
          id: `sec-${secName.toLowerCase().replace(/\s+/g, '-')}`,
          name: secName,
          shortName: secName.slice(0, 10),
          questionIds: ids,
        });
      }
    }

    const newTest: MockTest = {
      id: `test-${Date.now()}`,
      title:
        title.trim() ||
        `${selectedProfile.examType === 'GATE_EE' ? 'GATE EE' : selectedProfile.examType} ${
          sourcePdfFilter !== 'ALL' ? sourcePdfFilter.replace(/\.pdf$/i, '') : 'Mock Test'
        } (${pool.length} Qs)`,
      profileId: selectedProfile.id,
      examType: selectedProfile.examType,
      mode: pool.length >= 60 ? 'full_mock' : 'topic_practice',
      sections,
      questionIds: sections.flatMap((s) => s.questionIds),
      totalDurationSec:
        selectedProfile.sectionTimingMode === 'sectional'
          ? sections.reduce((acc, s) => acc + (s.durationSec || 2400), 0)
          : totalSec,
      randomizeOrder,
      createdAt: Date.now(),
    };

    await saveTest(newTest);
    setShowBuilder(false);
    setTitle('');
    onRefresh();
    if (launchNow) onStartTest(newTest);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Mock Tests &amp; Practice Sets
          </h2>
          <p className="text-sm text-slate-600">
            Generate full-length GATE EE / CAT mocks from extracted PYQ papers or build custom topic drills.
          </p>
        </div>
        <button
          onClick={() => setShowBuilder((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          {showBuilder ? 'Close Generator' : 'Generate Mock / Practice Test'}
        </button>
      </div>

      {showBuilder && (
        <div className="rounded-xl border border-indigo-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900">
            Test Generator
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="font-medium text-slate-700">Test Title</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. GATE EE 2024 Full Mock"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            <label className="block">
              <span className="font-medium text-slate-700">Exam Profile</span>
              <select
                value={profileId}
                onChange={(e) => handleProfileChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-medium text-slate-700">Source Paper / PDF</span>
              <select
                value={sourcePdfFilter}
                onChange={(e) => setSourcePdfFilter(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">All Papers ({candidateQuestions.length} matching)</option>
                {availablePdfs.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-medium text-slate-700">Subject Filter</span>
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ALL">All Subjects</option>
                {availableSubjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="font-medium text-slate-700">Max Questions</span>
              <input
                type="number"
                min={1}
                value={maxQuestions}
                onChange={(e) => setMaxQuestions(Number(e.target.value) || 10)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            <label className="block">
              <span className="font-medium text-slate-700">
                Total Duration (Minutes){' '}
                {selectedProfile.sectionTimingMode === 'sectional' && '(Per-section timed)'}
              </span>
              <input
                type="number"
                min={1}
                value={durationMin}
                disabled={selectedProfile.sectionTimingMode === 'sectional'}
                onChange={(e) => setDurationMin(Number(e.target.value) || 30)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                <input
                  type="checkbox"
                  checked={randomizeOrder}
                  onChange={(e) => setRandomizeOrder(e.target.checked)}
                />
                <Shuffle className="h-3.5 w-3.5" />
                Randomize question order
              </label>
              <span>
                Available matching questions: <strong>{candidateQuestions.length}</strong>
              </span>
            </div>

            <div className="flex gap-2">
              <button
                disabled={candidateQuestions.length === 0}
                onClick={() => handleGenerateTest(false)}
                className="rounded-lg border border-indigo-600 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-40"
              >
                Save Mock Test
              </button>
              <button
                disabled={candidateQuestions.length === 0}
                onClick={() => handleGenerateTest(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5" />
                Generate &amp; Start CBT
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tests Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {tests.map((test) => {
          const prof = profiles.find((p) => p.id === test.profileId);
          return (
            <div
              key={test.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                        {test.examType === 'GATE_EE' ? 'GATE EE' : test.examType}
                      </span>
                      {test.isSample && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          SAMPLE DEMO
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-base font-semibold text-slate-900">
                      {test.title}
                    </h3>
                  </div>
                  <button
                    onClick={async () => {
                      await deleteTest(test.id);
                      onRefresh();
                    }}
                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="Delete mock test"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {test.description && (
                  <p className="mt-1.5 text-xs text-slate-600">{test.description}</p>
                )}

                <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5 text-slate-400" />
                    {test.questionIds.length} Questions ({test.sections.length} section
                    {test.sections.length > 1 ? 's' : ''})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    {Math.round(test.totalDurationSec / 60)} mins
                  </span>
                </div>

                {prof && (
                  <div className="mt-2 text-[11px] text-slate-500">
                    Calculator: <strong>{prof.calculatorMode}</strong> • Timing:{' '}
                    <strong>{prof.sectionTimingMode}</strong>
                  </div>
                )}
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3 flex justify-end">
                <button
                  onClick={() => onStartTest(test)}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  Start CBT Exam
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

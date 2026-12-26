import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Cpu,
  FileUp,
  Info,
  LayoutDashboard,
  Library,
  LogOut,
  MonitorPlay,
  Play,
  Settings as SettingsIcon,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  AppSettings,
  ExamAttempt,
  ExamProfile,
  MockTest,
  PastPaperRecord,
  QuestionIssueReport,
  QuestionRecord,
  StudentProfile,
} from './types/exam';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_EXAM_PROFILES,
  resolveProfileForPaper,
} from './data/examProfiles';
import type { GateBranchCode } from './data/gateBranches';
import type { CatalogPaperSource } from './pdf/paperBuilder';
import { SAMPLE_QUESTIONS, SAMPLE_TESTS } from './data/sampleData';
import {
  deleteStudentProfile,
  getActiveStudentProfileId,
  getAllAttempts,
  getAllPapers,
  getAllProfiles,
  getAllQuestionReports,
  getAllQuestions,
  getAllStudentProfiles,
  getAllTests,
  getAppSettings,
  initializeDefaultsIfNeeded,
  saveAttempt,
  saveStudentProfile,
  saveTest,
  setActiveStudentProfileId,
} from './storage/db';
import { createInitialAttempt, createTestFromPaper } from './engine/examState';
import { OverviewView } from './components/OverviewView';
import { GateBranchCatalogView } from './components/GateBranchCatalogView';
import { PastPapersView } from './components/PastPapersView';
import { QuestionLibraryView } from './components/QuestionLibraryView';
import { ImportPyqView } from './components/ImportPyqView';
import { EditorialAdminView } from './components/EditorialAdminView';
import { MockTestsView } from './components/MockTestsView';
import { CbtExamSimulator } from './components/CbtExamSimulator';
import { ResultsAnalyticsView } from './components/ResultsAnalyticsView';
import { SettingsView } from './components/SettingsView';
import { AboutView } from './components/AboutView';
import { StudentProfileGate } from './components/StudentProfileGate';
import { AppFooter } from './components/Footer';

type NavTab =
  | 'overview'
  | 'branches'
  | 'papers'
  | 'library'
  | 'upload'
  | 'admin'
  | 'mocks'
  | 'simulator'
  | 'results'
  | 'settings'
  | 'about';

export function App() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');

  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [papers, setPapers] = useState<PastPaperRecord[]>([]);
  const [workspaceCatalog, setWorkspaceCatalog] = useState<CatalogPaperSource[]>([]);
  const [skippedDuplicates, setSkippedDuplicates] = useState<string[]>([]);
  const [profiles, setProfiles] = useState<ExamProfile[]>(DEFAULT_EXAM_PROFILES);
  const [studentProfiles, setStudentProfiles] = useState<StudentProfile[]>([]);
  const [activeStudent, setActiveStudent] = useState<StudentProfile | null>(null);
  const [tests, setTests] = useState<MockTest[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [questionReports, setQuestionReports] = useState<QuestionIssueReport[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);

  const [activeExamAttempt, setActiveExamAttempt] = useState<ExamAttempt | null>(null);
  const [selectedResultAttemptId, setSelectedResultAttemptId] = useState<string | null>(
    null
  );
  const [reviewPaperTarget, setReviewPaperTarget] = useState<PastPaperRecord | null>(
    null
  );

  const loadAllData = useCallback(async () => {
    const [qs, pps, profs, sProfs, ts, atts, reps, sett, activeId] =
      await Promise.all([
        getAllQuestions(),
        getAllPapers(),
        getAllProfiles(),
        getAllStudentProfiles(),
        getAllTests(),
        getAllAttempts(),
        getAllQuestionReports(),
        getAppSettings(),
        getActiveStudentProfileId(),
      ]);
    setQuestions(qs);
    setPapers(pps);
    setProfiles(profs);
    setStudentProfiles(sProfs);
    setTests(ts);
    setAttempts(atts);
    setQuestionReports(reps);
    setSettings(sett);

    const matchedStudent = activeId
      ? sProfs.find((sp) => sp.id === activeId) || null
      : null;
    setActiveStudent(matchedStudent);

    return { qs, pps, profs, sProfs, ts, atts, reps, sett, matchedStudent };
  }, []);

  useEffect(() => {
    fetch('/api/local-pdfs')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.available && Array.isArray(data.files)) {
          setWorkspaceCatalog(data.files);
          if (Array.isArray(data.skippedDuplicates)) {
            setSkippedDuplicates(
              data.skippedDuplicates.map((d: { name: string }) => d.name)
            );
          }
        }
      })
      .catch(() => {
        // Static deployment without local API
      });
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await initializeDefaultsIfNeeded(SAMPLE_QUESTIONS, SAMPLE_TESTS);
      const data = await loadAllData();
      if (!mounted) return;

      if (data.matchedStudent) {
        const inProgress = data.atts.find(
          (a) =>
            a.status === 'in_progress' &&
            a.studentProfileId === data.matchedStudent!.id
        );
        if (inProgress) {
          setActiveExamAttempt(inProgress);
        }
      }
      setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [loadAllData]);

  const questionsMap = useMemo(() => {
    const m = new Map<string, QuestionRecord>();
    for (const q of questions) m.set(q.id, q);
    return m;
  }, [questions]);

  async function handleSelectStudentProfile(profile: StudentProfile) {
    const updated: StudentProfile = { ...profile, lastActiveAt: Date.now() };
    await saveStudentProfile(updated);
    await setActiveStudentProfileId(updated.id);
    setActiveStudent(updated);
    setActiveExamAttempt(null);
    setSelectedResultAttemptId(null);
    setActiveTab(updated.examTrack === 'CAT' ? 'papers' : 'branches');
    const data = await loadAllData();
    const inProgress = data.atts.find(
      (a) => a.status === 'in_progress' && a.studentProfileId === updated.id
    );
    if (inProgress) {
      setActiveExamAttempt(inProgress);
    }
  }

  async function handleSelectGateBranch(branchCode: GateBranchCode) {
    if (!activeStudent) return;
    const updated: StudentProfile = {
      ...activeStudent,
      gateBranch: branchCode,
      lastActiveAt: Date.now(),
    };
    await saveStudentProfile(updated);
    setActiveStudent(updated);
    await loadAllData();
    setActiveTab('papers');
  }

  async function handleToggleBookmark(questionId: string) {
    if (!activeStudent) return;
    const current = activeStudent.bookmarkedQuestionIds || [];
    const next = current.includes(questionId)
      ? current.filter((x) => x !== questionId)
      : [...current, questionId];
    const updated: StudentProfile = {
      ...activeStudent,
      bookmarkedQuestionIds: next,
    };
    await saveStudentProfile(updated);
    setActiveStudent(updated);
    await loadAllData();
  }

  async function handleSignOutProfile() {
    await setActiveStudentProfileId(null);
    setActiveStudent(null);
    setActiveExamAttempt(null);
    setSelectedResultAttemptId(null);
  }

  async function handleStartTest(
    test: MockTest,
    allowUnscoredPractice = false,
    branchCode?: string
  ) {
    if (!activeStudent) return;
    const profile =
      profiles.find((p) => p.id === test.profileId) || profiles[0];
    const newAttempt = createInitialAttempt(
      test,
      profile,
      settings,
      activeStudent
    );
    newAttempt.allowUnscoredPractice = allowUnscoredPractice;
    newAttempt.branchCode = branchCode ?? test.branchCode ?? activeStudent.gateBranch;
    await saveAttempt(newAttempt);
    await loadAllData();
    setActiveExamAttempt(newAttempt);
  }

  async function handleStartQuickRevision(questionIds: string[], title: string) {
    if (!activeStudent || questionIds.length === 0) return;
    const isCat = activeStudent.examTrack === 'CAT';
    const branch = activeStudent.gateBranch || 'EE';
    const profile = resolveProfileForPaper(
      isCat ? 'CAT' : branch === 'EE' ? 'GATE_EE' : 'GATE',
      null,
      profiles,
      isCat ? 'CAT' : branch
    );
    const revTest: MockTest = {
      id: `rev-quick-${Date.now()}`,
      title,
      profileId: profile.id,
      examType: profile.examType,
      branchCode: isCat ? 'CAT' : branch,
      mode: 'reattempt_mistakes',
      sections: [
        {
          id: `sec-rev-${Date.now()}`,
          name: 'Revision Practice',
          shortName: 'Revision',
          durationSec: Math.max(300, questionIds.length * 120),
          questionIds: [...questionIds],
        },
      ],
      questionIds: [...questionIds],
      totalDurationSec: Math.max(300, questionIds.length * 120),
      randomizeOrder: false,
      createdAt: Date.now(),
    };
    await saveTest(revTest);
    await handleStartTest(revTest, false, isCat ? 'CAT' : branch);
  }

  async function handleStartPaperCbt(
    paper: PastPaperRecord,
    allowUnscoredPractice = false,
    sectionShortName?: string,
    topicFilter?: string
  ) {
    const profile = resolveProfileForPaper(
      paper.examType,
      paper.year,
      profiles,
      paper.discipline
    );
    let paperTest = createTestFromPaper(paper, profile);
    paperTest.branchCode = paper.discipline;

    if (topicFilter) {
      const matchingIds = paper.orderedQuestionIds.filter((qId) => {
        const q = questionsMap.get(qId);
        return q && q.subject === topicFilter;
      });
      if (matchingIds.length > 0) {
        paperTest = {
          ...paperTest,
          id: `${paperTest.id}-topic-${topicFilter.toLowerCase().replace(/\s+/g, '-')}`,
          title: `${paper.title} - ${topicFilter} Topic Drill`,
          mode: 'topic_practice',
          sections: [
            {
              id: `sec-topic-${Date.now()}`,
              name: topicFilter,
              shortName: topicFilter.slice(0, 12),
              durationSec: Math.max(300, matchingIds.length * 150),
              questionIds: matchingIds,
            },
          ],
          questionIds: matchingIds,
          totalDurationSec: Math.max(300, matchingIds.length * 150),
        };
      }
    } else if (sectionShortName) {
      const targetSection = paperTest.sections.find(
        (s) => s.shortName.toLowerCase() === sectionShortName.toLowerCase()
      );
      if (targetSection) {
        paperTest = {
          ...paperTest,
          id: `${paperTest.id}-${targetSection.shortName.toLowerCase()}`,
          title: `${paper.title} - ${targetSection.shortName} Sectional`,
          mode: 'sectional',
          sections: [targetSection],
          questionIds: [...targetSection.questionIds],
          totalDurationSec:
            targetSection.durationSec ||
            Math.round(
              profile.totalDurationSec / Math.max(1, paperTest.sections.length)
            ),
        };
      }
    }

    await handleStartTest(paperTest, allowUnscoredPractice, paper.discipline);
  }

  function handleResumeAttempt(attempt: ExamAttempt) {
    setActiveExamAttempt(attempt);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-600">
        Loading CBT Exam Simulator &amp; local database...
      </div>
    );
  }

  if (!activeStudent) {
    return (
      <StudentProfileGate
        profiles={studentProfiles}
        attempts={attempts}
        linkedInUrl={settings.linkedInUrl}
        instagramUrl={settings.instagramUrl}
        supportEmail={settings.supportEmail}
        onSelectProfile={handleSelectStudentProfile}
        onCreateProfile={async (profile) => {
          await saveStudentProfile(profile);
          await loadAllData();
        }}
        onDeleteProfile={async (id) => {
          await deleteStudentProfile(id);
          await loadAllData();
        }}
      />
    );
  }

  if (activeExamAttempt) {
    const matchingPaper = activeExamAttempt.paperId
      ? papers.find((p) => p.id === activeExamAttempt.paperId)
      : undefined;

    const matchingProfile =
      (matchingPaper
        ? resolveProfileForPaper(
            matchingPaper.examType,
            matchingPaper.year,
            profiles,
            matchingPaper.discipline
          )
        : activeExamAttempt.branchCode && activeExamAttempt.examType !== 'CAT'
          ? resolveProfileForPaper(
              activeExamAttempt.examType,
              null,
              profiles,
              activeExamAttempt.branchCode
            )
          : profiles.find((p) => p.id === activeExamAttempt.profileId)) ||
      profiles[0];

    const matchingTest: MockTest =
      tests.find((t) => t.id === activeExamAttempt.testId) || {
        id: activeExamAttempt.testId,
        title: activeExamAttempt.testTitle,
        profileId: matchingProfile.id,
        examType: activeExamAttempt.examType,
        branchCode: activeExamAttempt.branchCode,
        mode: activeExamAttempt.paperId ? 'past_paper' : 'custom',
        paperId: activeExamAttempt.paperId,
        paperVersion: activeExamAttempt.paperVersion,
        sections:
          activeExamAttempt.sectionsSnapshot &&
          activeExamAttempt.sectionsSnapshot.length > 0
            ? activeExamAttempt.sectionsSnapshot
            : [
                {
                  id: 'sec-recovered',
                  name: 'Examination',
                  shortName: 'Exam',
                  questionIds:
                    activeExamAttempt.orderedQuestionIds ||
                    Object.keys(activeExamAttempt.responses),
                },
              ],
        questionIds:
          activeExamAttempt.orderedQuestionIds ||
          Object.keys(activeExamAttempt.responses),
        totalDurationSec: matchingProfile.totalDurationSec,
        randomizeOrder: false,
        createdAt: activeExamAttempt.startedAt,
      };

    return (
      <CbtExamSimulator
        initialAttempt={activeExamAttempt}
        test={matchingTest}
        profile={matchingProfile}
        questionsMap={questionsMap}
        isUnofficialPaper={Boolean(matchingPaper?.isUnofficialOrReconstructed)}
        onAttemptSubmitted={async (submitted) => {
          setActiveExamAttempt(null);
          await loadAllData();
          setSelectedResultAttemptId(submitted.id);
          setActiveTab('results');
        }}
        onExitToDashboard={async () => {
          setActiveExamAttempt(null);
          await loadAllData();
          setActiveTab('overview');
        }}
      />
    );
  }

  const isCatTrack = activeStudent.examTrack === 'CAT';
  const activeBranchCode = activeStudent.gateBranch || 'EE';

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" /> },
    ...(!isCatTrack
      ? [{ id: 'branches' as NavTab, label: 'GATE Branches', icon: <Cpu className="h-4 w-4" /> }]
      : []),
    { id: 'papers', label: 'Past Papers', icon: <Library className="h-4 w-4" /> },
    { id: 'library', label: 'Question Library', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'mocks', label: 'Mock Tests', icon: <ClipboardList className="h-4 w-4" /> },
    { id: 'simulator', label: 'Exam Simulator', icon: <MonitorPlay className="h-4 w-4" /> },
    { id: 'results', label: 'Results & Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'admin', label: 'Editorial Admin', icon: <ShieldCheck className="h-4 w-4" /> },
    { id: 'upload', label: 'Review / Crop Editor', icon: <FileUp className="h-4 w-4" /> },
    { id: 'settings', label: 'Settings', icon: <SettingsIcon className="h-4 w-4" /> },
    { id: 'about', label: 'About', icon: <Info className="h-4 w-4" /> },
  ];

  const profileAttempts = attempts.filter(
    (a) => a.studentProfileId === activeStudent.id
  );
  const unfinishedAttempts = profileAttempts.filter(
    (a) => a.status === 'in_progress'
  );
  const publishedTrackPapers = papers.filter((p) => {
    if (p.editorialStatus !== 'published' || p.questionCount === 0) return false;
    if (isCatTrack) return p.examType === 'CAT';
    return p.examType !== 'CAT' && p.discipline === activeBranchCode;
  });

  const trackQuestions = questions.filter((q) => {
    if (q.source.isSample) return q.examType === (isCatTrack ? 'CAT' : 'GATE_EE');
    if (isCatTrack) return q.examType === 'CAT';
    const b = q.branchCode || q.source.branchCode || 'EE';
    return q.examType !== 'CAT' && b === activeBranchCode;
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Left Sidebar Navigation */}
      <aside className="w-full shrink-0 border-b border-slate-200 bg-white lg:w-64 lg:border-b-0 lg:border-r lg:min-h-screen flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <div className="text-base font-bold tracking-tight text-slate-900">
              CBT Exam Simulator
            </div>
            <div className="text-[11px] font-medium text-slate-500">
              {isCatTrack ? 'CAT Practice Track' : `GATE ${activeBranchCode} Practice Track`}
            </div>
          </div>
        </div>

        <nav className="flex overflow-x-auto p-2 lg:flex-col lg:space-y-1 lg:p-3" aria-label="Main navigation">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.id !== 'upload') setReviewPaperTarget(null);
                  setActiveTab(item.id);
                }}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Student Profile Card & Switcher */}
        <div className="hidden lg:block px-4 py-4 mt-auto border-t border-slate-100 text-xs">
          <div className="flex items-center gap-2 text-slate-900 font-semibold">
            <UserCheck className="h-4 w-4 text-indigo-600 shrink-0" />
            <span className="truncate">{activeStudent.name}</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {isCatTrack ? 'CAT Track' : `GATE ${activeBranchCode} Track`} &bull;{' '}
            {activeStudent.rollNumber}
          </div>
          {activeStudent.isLocalDemo && (
            <div className="mt-1 text-[10px] font-semibold text-amber-700">
              Local Browser Demo Profile
            </div>
          )}
          <button
            onClick={handleSignOutProfile}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Switch Profile / Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content + Footer Column */}
      <div className="flex flex-1 flex-col min-w-0">
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2 text-xs lg:hidden">
          <div>
            <strong>{activeStudent.name}</strong> (
            {isCatTrack ? 'CAT' : `GATE ${activeBranchCode}`})
          </div>
          <button
            onClick={handleSignOutProfile}
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 font-medium text-slate-700"
          >
            <LogOut className="h-3 w-3" /> Switch
          </button>
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">
            {activeTab === 'overview' && (
              <OverviewView
                studentProfile={activeStudent}
                papers={papers}
                questions={questions}
                attempts={attempts}
                onNavigate={setActiveTab}
                onStartPaperCbt={(paper) => handleStartPaperCbt(paper, false)}
                onStartQuickRevision={handleStartQuickRevision}
                onResumeAttempt={handleResumeAttempt}
                onViewAttemptResult={(id) => {
                  setSelectedResultAttemptId(id);
                  setActiveTab('results');
                }}
              />
            )}

            {activeTab === 'branches' && (
              <GateBranchCatalogView
                studentProfile={activeStudent}
                papers={papers}
                workspaceCatalog={workspaceCatalog}
                attempts={attempts}
                onSelectBranch={handleSelectGateBranch}
                onResumeAttempt={handleResumeAttempt}
                onOpenEditorialImport={() => setActiveTab('admin')}
              />
            )}

            {activeTab === 'papers' && (
              <PastPapersView
                studentProfile={activeStudent}
                papers={papers}
                questions={questions}
                attempts={attempts}
                workspaceCatalog={workspaceCatalog}
                onStartPaperCbt={handleStartPaperCbt}
                onResumeAttempt={handleResumeAttempt}
                onViewAttemptResult={(id) => {
                  setSelectedResultAttemptId(id);
                  setActiveTab('results');
                }}
                onChangeBranch={() => setActiveTab('branches')}
                onOpenEditorialAdmin={() => setActiveTab('admin')}
              />
            )}

            {activeTab === 'library' && (
              <QuestionLibraryView
                questions={trackQuestions}
                profiles={profiles}
                attempts={profileAttempts}
                onRefresh={loadAllData}
                onLaunchCreatedTest={(test) => handleStartTest(test, false)}
              />
            )}

            {activeTab === 'admin' && (
              <EditorialAdminView
                papers={papers}
                questions={questions}
                profiles={profiles}
                attempts={attempts}
                workspaceCatalog={workspaceCatalog}
                skippedDuplicates={skippedDuplicates}
                questionReports={questionReports}
                onRefresh={async () => {
                  await loadAllData();
                }}
                onReviewPaper={(paper) => {
                  setReviewPaperTarget(paper);
                  setActiveTab('upload');
                }}
                onPreviewStudentCbt={(paper) =>
                  handleStartPaperCbt(paper, paper.answerKeyStatus === 'missing')
                }
              />
            )}

            {activeTab === 'upload' && (
              <ImportPyqView
                defaultExamType={isCatTrack ? 'CAT' : 'GATE_EE'}
                profiles={profiles}
                reviewPaper={reviewPaperTarget}
                allQuestions={questions}
                onClearReviewPaper={() => {
                  setReviewPaperTarget(null);
                  setActiveTab('admin');
                }}
                onStartPaperCbt={(paper) => handleStartPaperCbt(paper, false)}
                onImportComplete={loadAllData}
              />
            )}

            {activeTab === 'mocks' && (
              <MockTestsView
                tests={tests}
                questions={trackQuestions}
                profiles={profiles}
                onRefresh={loadAllData}
                onStartTest={(test) => handleStartTest(test, false)}
              />
            )}

            {activeTab === 'simulator' && (
              <div className="space-y-6">
                {unfinishedAttempts.length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-5">
                    <h3 className="text-base font-semibold text-slate-900">
                      Resume Unfinished CBT Session ({activeStudent.name})
                    </h3>
                    <div className="mt-3 space-y-2">
                      {unfinishedAttempts.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center justify-between rounded-lg bg-white p-3.5 border border-amber-200"
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {att.testTitle}
                            </div>
                            <div className="text-xs text-slate-500">
                              Last saved: {new Date(att.lastSavedAt).toLocaleString()}
                            </div>
                          </div>
                          <button
                            onClick={() => handleResumeAttempt(att)}
                            className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                          >
                            Resume CBT
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-900">
                        Launch Published {isCatTrack ? 'CAT' : `GATE ${activeBranchCode}`} Past Paper
                      </h2>
                      <p className="mt-1 text-sm text-slate-600">
                        Start any published paper for your active track directly in CBT mode.
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveTab('papers')}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      Open Past Papers Catalog
                    </button>
                  </div>
                  {publishedTrackPapers.length === 0 ? (
                    <p className="mt-4 text-sm text-slate-500">
                      No published {isCatTrack ? 'CAT' : `GATE ${activeBranchCode}`} papers yet. Publish a paper from <strong>Editorial Admin</strong>.
                    </p>
                  ) : (
                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {publishedTrackPapers.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200 p-4"
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {p.title}
                            </div>
                            <div className="text-xs text-slate-500">
                              {p.questionCount} Qs &bull; Key: {p.answerKeyStatus} &bull;{' '}
                              {Math.round(p.totalDurationSec / 60)} mins
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              handleStartPaperCbt(p, p.answerKeyStatus === 'missing')
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <Play className="h-3.5 w-3.5" />
                            Start CBT
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="text-base font-semibold text-slate-900">
                    Mock &amp; Custom Practice Sets
                  </h2>
                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                    {tests.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-lg border border-slate-200 p-4"
                      >
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            {t.title}
                          </div>
                          <div className="text-xs text-slate-500">
                            {t.examType} &bull; {t.questionIds.length} Qs &bull;{' '}
                            {Math.round(t.totalDurationSec / 60)} mins
                          </div>
                        </div>
                        <button
                          onClick={() => handleStartTest(t, false)}
                          className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          Start CBT
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'results' && (
              <ResultsAnalyticsView
                studentProfile={activeStudent}
                attempts={attempts}
                tests={tests}
                papers={papers}
                profiles={profiles}
                questionsMap={questionsMap}
                selectedAttemptId={selectedResultAttemptId}
                onSelectAttempt={setSelectedResultAttemptId}
                onRefresh={loadAllData}
                onLaunchRevisionTest={(test) => handleStartTest(test, false)}
                onStartFreshPaperAttempt={(paper) =>
                  handleStartPaperCbt(paper, paper.answerKeyStatus === 'missing')
                }
                onToggleBookmark={handleToggleBookmark}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                settings={settings}
                profiles={profiles}
                onRefresh={loadAllData}
              />
            )}

            {activeTab === 'about' && (
              <AboutView
                linkedInUrl={settings.linkedInUrl}
                instagramUrl={settings.instagramUrl}
                supportEmail={settings.supportEmail}
                onGoToSettings={() => setActiveTab('settings')}
              />
            )}
          </div>
        </main>

        <AppFooter
          linkedInUrl={settings.linkedInUrl}
          instagramUrl={settings.instagramUrl}
          supportEmail={settings.supportEmail}
          onOpenAbout={() => setActiveTab('about')}
        />
      </div>
    </div>
  );
}

export default App;

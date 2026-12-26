import React, { useState } from 'react';
import {
  ArrowRight,
  GraduationCap,
  HardDrive,
  Plus,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { ExamAttempt, GateBranch, StudentProfile } from '../types/exam';
import { GATE_BRANCHES } from '../data/gateBranches';
import { AppFooter } from './Footer';

interface StudentProfileGateProps {
  profiles: StudentProfile[];
  attempts: ExamAttempt[];
  linkedInUrl?: string;
  instagramUrl?: string;
  supportEmail?: string;
  onSelectProfile: (profile: StudentProfile) => void;
  onCreateProfile: (profile: StudentProfile) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
}

export const StudentProfileGate: React.FC<StudentProfileGateProps> = ({
  profiles,
  attempts,
  linkedInUrl,
  instagramUrl,
  supportEmail,
  onSelectProfile,
  onCreateProfile,
  onDeleteProfile,
}) => {
  const [name, setName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [examTrack, setExamTrack] = useState<'GATE_EE' | 'CAT'>('GATE_EE');
  const [gateBranch, setGateBranch] = useState<GateBranch>('EE');
  const [creating, setCreating] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    const now = Date.now();
    const profile: StudentProfile = {
      id: `student-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      rollNumber:
        rollNumber.trim() ||
        (examTrack === 'GATE_EE'
          ? `${gateBranch}${String(now).slice(-6)}`
          : `CAT${String(now).slice(-6)}`),
      systemName: 'C001',
      examTrack,
      gateBranch: examTrack === 'GATE_EE' ? gateBranch : undefined,
      bookmarkedQuestionIds: [],
      isLocalDemo: false,
      createdAt: now,
      lastActiveAt: now,
    };
    await onCreateProfile(profile);
    setCreating(false);
    setName('');
    setRollNumber('');
    onSelectProfile(profile);
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">
                CBT Exam Simulator
              </h1>
              <p className="text-xs text-slate-500">
                GATE Electrical Engineering &amp; CAT Practice Platform
              </p>
            </div>
          </div>
          <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
            Local Browser Session
          </span>
        </div>
      </header>

      <main className="mx-auto flex-1 w-full max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-6">
          <h2 className="text-2xl font-bold text-slate-900">
            Select or Create Your Student Profile
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Each profile tracks its own past paper attempts, answers, review flags, time spent, and analytics while sharing the extracted PYQ paper catalog on this browser.
          </p>
        </div>

        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs text-blue-950">
          <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
          <div>
            <strong>Local Browser Storage Notice:</strong> Demo and student profiles are stored locally in this browser&apos;s IndexedDB. Your progress persists across page refreshes and browser restarts on this machine, but does not sync across different devices or browsers. Use JSON Export in Settings for portable backups.
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Existing Profiles */}
          <div className="space-y-3 lg:col-span-7">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Saved Profiles ({profiles.length})
            </h3>
            {profiles.map((p) => {
              const pAttempts = attempts.filter((a) => a.studentProfileId === p.id);
              const completed = pAttempts.filter((a) => a.status === 'submitted').length;
              const inProgress = pAttempts.filter((a) => a.status === 'in_progress').length;

              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-indigo-300"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-slate-900">
                        {p.name}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          p.examTrack === 'GATE_EE'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-purple-50 text-purple-700'
                        }`}
                      >
                        {p.examTrack === 'GATE_EE'
                          ? `GATE ${p.gateBranch || 'EE'}`
                          : 'CAT'}
                      </span>
                      {p.isLocalDemo && (
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          LOCAL DEMO
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      ID: {p.rollNumber} • {completed} completed test(s)
                      {inProgress > 0 ? ` • ${inProgress} unfinished` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!p.isLocalDemo && profiles.length > 1 && (
                      <button
                        onClick={() => onDeleteProfile(p.id)}
                        className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Delete profile"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      onClick={() => onSelectProfile(p)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      Sign In
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Create New Profile */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleCreate}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Plus className="h-4 w-4 text-indigo-600" />
                Create Student Profile
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Choose your primary exam track. You can still view both paper collections anytime.
              </p>

              <div className="mt-4 space-y-3 text-xs">
                <label className="block">
                  <span className="font-medium text-slate-700">Student Name *</span>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aarav Patel"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="font-medium text-slate-700">
                    Roll / Registration ID (Optional)
                  </span>
                  <input
                    type="text"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="Auto-generated if blank"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>

                <div>
                  <span className="block font-medium text-slate-700">
                    Primary Exam Track *
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setExamTrack('GATE_EE')}
                      className={`rounded-lg border p-3 text-left transition ${
                        examTrack === 'GATE_EE'
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">GATE</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        EE, EC &amp; IN Branches
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setExamTrack('CAT')}
                      className={`rounded-lg border p-3 text-left transition ${
                        examTrack === 'CAT'
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">CAT</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        VARC, DILR &amp; QA
                      </div>
                    </button>
                  </div>
                </div>

                {examTrack === 'GATE_EE' && (
                  <div>
                    <span className="block font-medium text-slate-700">
                      GATE Branch *
                    </span>
                    <div className="mt-1.5 grid grid-cols-3 gap-2">
                      {GATE_BRANCHES.map((b) => (
                        <button
                          key={b.code}
                          type="button"
                          onClick={() => setGateBranch(b.code)}
                          className={`rounded-lg border px-2.5 py-2 text-center transition ${
                            gateBranch === b.code
                              ? 'border-blue-600 bg-blue-50 font-semibold text-blue-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-xs font-bold">{b.code}</div>
                          <div className="truncate text-[10px] text-slate-500">
                            {b.name.split(' ')[0]}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={creating || !name.trim()}
                  className="mt-2 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  {creating ? 'Creating...' : 'Create & Enter Dashboard'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>

      <AppFooter
        linkedInUrl={linkedInUrl}
        instagramUrl={instagramUrl}
        supportEmail={supportEmail}
      />
    </div>
  );
};

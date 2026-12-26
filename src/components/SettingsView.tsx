import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Plus,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppSettings,
  CalculatorMode,
  ExamProfile,
  ExamType,
} from '../types/exam';
import {
  clearSampleData,
  exportBackupData,
  importBackupData,
  saveAppSettings,
  saveProfile,
  type BackupPayload,
} from '../storage/db';

interface SettingsViewProps {
  settings: AppSettings;
  profiles: ExamProfile[];
  onRefresh: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  profiles,
  onRefresh,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [newProfileName, setNewProfileName] = useState('Custom Exam Profile');
  const [newProfileExam, setNewProfileExam] = useState<ExamType>('CUSTOM');
  const [newProfileYear, setNewProfileYear] = useState(2026);
  const [newProfileDuration, setNewProfileDuration] = useState(90);
  const [newProfileTiming, setNewProfileTiming] = useState<'shared' | 'sectional'>('shared');
  const [newProfileCalc, setNewProfileCalc] = useState<CalculatorMode>('scientific');
  const [newProfileStrict, setNewProfileStrict] = useState(true);

  async function handleSaveSettings() {
    await saveAppSettings(form);
    setStatusMsg('Settings saved locally.');
    onRefresh();
  }

  async function handleExportBackup() {
    const payload = await exportBackupData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cbt-simulator-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Backup JSON downloaded.');
  }

  async function handleImportBackup(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      const res = await importBackupData(parsed);
      setStatusMsg(
        `Restored ${res.questionsAdded} question(s), ${res.testsAdded} test(s), ${res.attemptsAdded} attempt(s).`
      );
      onRefresh();
    } catch (err) {
      setStatusMsg(
        `Import failed: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    e.target.value = '';
  }

  async function handleCreateProfile() {
    const profile: ExamProfile = {
      id: `profile-custom-${Date.now()}`,
      name: newProfileName.trim() || 'Custom Profile',
      examType: newProfileExam,
      year: newProfileYear,
      description: `Custom ${newProfileDuration}-min profile (${newProfileTiming} timing, ${newProfileCalc} calculator)`,
      totalDurationSec: Math.max(60, newProfileDuration * 60),
      sectionTimingMode: newProfileTiming,
      allowSectionSwitching: newProfileTiming === 'shared',
      allowBackNavigation: true,
      calculatorMode: newProfileCalc,
      strictModeDefault: newProfileStrict,
      sections: [
        {
          id: `sec-1-${Date.now()}`,
          name: 'Section 1',
          shortName: 'Sec 1',
          durationSec:
            newProfileTiming === 'sectional'
              ? Math.max(60, newProfileDuration * 60)
              : undefined,
          defaultMarks: newProfileExam === 'CAT' ? 3 : 2,
          defaultNegativeMarks: newProfileExam === 'CAT' ? 1 : 2 / 3,
        },
      ],
      instructions: [
        `Total examination duration: ${newProfileDuration} minutes.`,
        `Calculator mode: ${newProfileCalc}.`,
      ],
    };
    await saveProfile(profile);
    setShowProfileModal(false);
    setStatusMsg(`Created profile "${profile.name}".`);
    onRefresh();
  }

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Candidate & Simulation Defaults */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">
          Candidate Identity &amp; Simulation Preferences
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Candidate Name</span>
            <input
              type="text"
              value={form.candidateName}
              onChange={(e) => setForm({ ...form, candidateName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">Roll / Registration No.</span>
            <input
              type="text"
              value={form.rollNumber}
              onChange={(e) => setForm({ ...form, rollNumber: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">CBT Terminal System Name</span>
            <input
              type="text"
              value={form.systemName}
              onChange={(e) => setForm({ ...form, systemName: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block sm:col-span-2 lg:col-span-3">
            <span className="text-xs font-medium text-slate-600">
              Creator LinkedIn URL (for Footer &amp; About page &mdash; hidden if blank)
            </span>
            <input
              type="url"
              value={form.linkedInUrl || ''}
              onChange={(e) => setForm({ ...form, linkedInUrl: e.target.value })}
              placeholder="https://www.linkedin.com/in/your-handle"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">
              Instagram URL (Tech Support / Contact)
            </span>
            <input
              type="url"
              value={form.instagramUrl || ''}
              onChange={(e) => setForm({ ...form, instagramUrl: e.target.value })}
              placeholder="https://www.instagram.com/..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-slate-600">
              Support Email
            </span>
            <input
              type="email"
              value={form.supportEmail || ''}
              onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
              placeholder="support@example.com"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        </div>

        <div className="mt-4 space-y-2.5 text-sm text-slate-700">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={form.strictSimulationDefault}
              onChange={(e) =>
                setForm({ ...form, strictSimulationDefault: e.target.checked })
              }
            />
            <span>
              <strong>Strict Mouse-First CBT Mode by default</strong> (blocks ordinary keyboard typing inside exam area while keeping browser/OS Escape &amp; accessibility controls active)
            </span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={form.pwbdExtraTime}
              onChange={(e) => setForm({ ...form, pwbdExtraTime: e.target.checked })}
            />
            <span>
              <strong>PwBD Compensatory Time (+33.3% / 53m20s per CAT section)</strong>
            </span>
          </label>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            onClick={handleSaveSettings}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Save Settings
          </button>
        </div>
      </div>

      {/* Exam Profiles */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Exam Profiles</h3>
            <p className="text-xs text-slate-600">
              Configured rules for timing, section locking, negative marking, and calculator permissions.
            </p>
          </div>
          <button
            onClick={() => setShowProfileModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            New Custom Profile
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {profiles.map((p) => (
            <div
              key={p.id}
              className="rounded-lg border border-slate-200 bg-slate-50/60 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-indigo-600" />
                  <span className="text-sm font-semibold text-slate-900">{p.name}</span>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-medium">
                  <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                    {Math.round(p.totalDurationSec / 60)} min
                  </span>
                  <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                    Timing: {p.sectionTimingMode}
                  </span>
                  <span className="rounded bg-white px-2 py-0.5 border border-slate-200">
                    Calc: {p.calculatorMode}
                  </span>
                </div>
              </div>
              <p className="mt-1.5 text-xs text-slate-600">{p.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Data Backup & Sample Management */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h3 className="text-base font-semibold text-slate-900">
          Backup, Restore &amp; Data Management
        </h3>
        <p className="mt-1 text-xs text-slate-600">
          Export your question bank, mock tests, profiles, and attempt history as a portable JSON backup.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            onClick={handleExportBackup}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-indigo-600" />
            Export Full Backup (.json)
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Upload className="h-4 w-4 text-emerald-600" />
            Import Backup (.json)
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleImportBackup}
              className="hidden"
            />
          </label>

          <button
            onClick={async () => {
              await clearSampleData();
              setStatusMsg('Removed sample demonstration questions & tests.');
              onRefresh();
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-4 w-4" />
            Remove Sample Demo Data
          </button>
        </div>
      </div>

      {/* Create Custom Profile Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              Create Custom Exam Profile
            </h3>
            <div className="mt-4 space-y-3 text-xs">
              <label className="block">
                <span className="font-medium text-slate-700">Profile Name</span>
                <input
                  type="text"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-sm"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-medium text-slate-700">Exam Type</span>
                  <select
                    value={newProfileExam}
                    onChange={(e) => setNewProfileExam(e.target.value as ExamType)}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
                  >
                    <option value="CUSTOM">Custom</option>
                    <option value="GATE_EE">GATE EE</option>
                    <option value="CAT">CAT</option>
                  </select>
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">Year</span>
                  <input
                    type="number"
                    value={newProfileYear}
                    onChange={(e) => setNewProfileYear(Number(e.target.value) || 2026)}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="font-medium text-slate-700">Duration (mins)</span>
                  <input
                    type="number"
                    value={newProfileDuration}
                    onChange={(e) => setNewProfileDuration(Number(e.target.value) || 60)}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
                  />
                </label>
                <label className="block">
                  <span className="font-medium text-slate-700">Section Timing</span>
                  <select
                    value={newProfileTiming}
                    onChange={(e) =>
                      setNewProfileTiming(e.target.value as 'shared' | 'sectional')
                    }
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
                  >
                    <option value="shared">Shared (Free Switching)</option>
                    <option value="sectional">Sectional (Auto-Advance)</option>
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="font-medium text-slate-700">On-Screen Calculator</span>
                <select
                  value={newProfileCalc}
                  onChange={(e) => setNewProfileCalc(e.target.value as CalculatorMode)}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-2"
                >
                  <option value="scientific">Scientific (GATE style)</option>
                  <option value="basic">Basic (CAT style)</option>
                  <option value="none">Disabled</option>
                </select>
              </label>
              <label className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  checked={newProfileStrict}
                  onChange={(e) => setNewProfileStrict(e.target.checked)}
                />
                <span>Strict Mouse-First Mode Default</span>
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowProfileModal(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateProfile}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white"
              >
                Create Profile
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

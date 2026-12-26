import React from 'react';
import { ExternalLink, Info, Mail, ShieldCheck } from 'lucide-react';
import { isValidExternalUrl } from './Footer';

interface AboutViewProps {
  linkedInUrl?: string;
  instagramUrl?: string;
  supportEmail?: string;
  onGoToSettings: () => void;
}

export const AboutView: React.FC<AboutViewProps> = ({
  linkedInUrl,
  instagramUrl,
  supportEmail,
  onGoToSettings,
}) => {
  const hasLinkedIn = isValidExternalUrl(linkedInUrl);
  const hasInstagram = isValidExternalUrl(instagramUrl);
  const cleanEmail = supportEmail?.trim() || '';
  const hasEmail = cleanEmail.includes('@');

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-start gap-3">
          <Info className="mt-1 h-6 w-6 text-indigo-600" />
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              About CBT Exam Simulator
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              CBT Exam Simulator is an independent, offline-capable practice platform designed to help students preparing for <strong>GATE (EE, EC, IN)</strong> and <strong>CAT</strong> experience a realistic computer-based examination workflow using previous-year question papers (PYQs).
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Creator &amp; Technical Support
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-base font-semibold text-slate-900">
                Designed and managed by{' '}
                {hasLinkedIn ? (
                  <a
                    href={linkedInUrl!.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-700 hover:underline"
                  >
                    Yash Sonawane
                  </a>
                ) : (
                  'Yash Sonawane'
                )}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                For technical support, bug reports, or feedback, reach out via LinkedIn, Instagram, or email below.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasLinkedIn && (
                <a
                  href={linkedInUrl!.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  LinkedIn <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              {hasInstagram && (
                <a
                  href={instagramUrl!.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-pink-300 bg-pink-50 px-3.5 py-2 text-xs font-semibold text-pink-800 hover:bg-pink-100"
                >
                  Instagram <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              {hasEmail && (
                <a
                  href={`mailto:${cleanEmail}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Mail className="h-3.5 w-3.5" />
                  {cleanEmail}
                </a>
              )}
              <button
                onClick={onGoToSettings}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Edit Contact Settings
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-950">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldCheck className="h-4 w-4 text-amber-700" />
            Independence, Prototype Storage &amp; Non-Affiliation Notice
          </div>
          <p className="mt-1">
            This application is an independent educational practice simulator. It is <strong>not affiliated with, endorsed by, or connected to</strong> IISc Bengaluru, any IIT, any IIM, TCS iON, or any official examination authority. Current local demo profiles store data in your browser&apos;s IndexedDB (single-browser prototype) and do not provide hosted cross-device accounts.
          </p>
        </div>
      </div>
    </div>
  );
};

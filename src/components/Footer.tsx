import React from 'react';
import { ExternalLink, Mail } from 'lucide-react';

interface FooterProps {
  linkedInUrl?: string;
  instagramUrl?: string;
  supportEmail?: string;
  onOpenAbout?: () => void;
}

export function isValidExternalUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isValidExternalLinkedInUrl = isValidExternalUrl;

export const AppFooter: React.FC<FooterProps> = ({
  linkedInUrl,
  instagramUrl,
  supportEmail,
  onOpenAbout,
}) => {
  const hasLinkedIn = isValidExternalUrl(linkedInUrl);
  const hasInstagram = isValidExternalUrl(instagramUrl);
  const cleanEmail = supportEmail?.trim() || '';
  const hasEmail = cleanEmail.includes('@');

  return (
    <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            Designed and managed by{' '}
            {hasLinkedIn ? (
              <a
                href={linkedInUrl!.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1"
              >
                Yash Sonawane
                <ExternalLink className="h-3 w-3" />
              </a>
            ) : (
              <strong className="font-semibold text-slate-700">Yash Sonawane</strong>
            )}
          </span>
          {hasLinkedIn && (
            <a
              href={linkedInUrl!.trim()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              LinkedIn <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {hasInstagram && (
            <a
              href={instagramUrl!.trim()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-pink-200 bg-pink-50 px-2 py-0.5 text-[11px] font-semibold text-pink-700 hover:bg-pink-100"
            >
              Instagram <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {hasEmail && (
            <a
              href={`mailto:${cleanEmail}`}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              <Mail className="h-3 w-3 text-slate-500" />
              {cleanEmail}
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span>
            Independent practice platform &mdash; not affiliated with IITs, IISc, IIMs, or any exam authority.
          </span>
          {onOpenAbout && (
            <button
              onClick={onOpenAbout}
              className="font-semibold text-indigo-600 hover:underline"
            >
              About &amp; Support
            </button>
          )}
        </div>
      </div>
    </footer>
  );
};

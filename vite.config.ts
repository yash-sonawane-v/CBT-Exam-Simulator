import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';

interface WorkspacePaperMeta {
  catalogId: string;
  title: string;
  name: string;
  relativePath: string;
  folder: string;
  examType: 'GATE' | 'CAT' | 'CUSTOM';
  discipline: string;
  year: number | null;
  slot: string | null;
  sizeBytes: number;
  duplicateOf?: string;
}

const EXCLUDED_KEYWORDS = [
  'applicationform',
  'application form',
  'resources',
  'grewal',
  'textbook',
  'syllabus',
  'handbook',
];

function normalizeGateBranchCode(rawCode: string, folderHint: string): string {
  const upper = rawCode.toUpperCase();
  if (upper === 'INST' || folderHint.toUpperCase().includes('INPYQ')) return 'IN';
  if (folderHint.toUpperCase().includes('ECPYQ')) return 'EC';
  if (folderHint.toUpperCase().includes('EEPYQ')) return 'EE';
  return upper;
}

function parseWorkspacePdfMeta(
  rootFolder: string,
  relativeFromRoot: string,
  fileName: string,
  sizeBytes: number
): WorkspacePaperMeta | null {
  const lower = fileName.toLowerCase();
  if (!lower.endsWith('.pdf')) return null;
  if (EXCLUDED_KEYWORDS.some((kw) => lower.includes(kw))) return null;

  const isDuplicateSuffix = /\(\d+\)\.pdf$/i.test(fileName);
  const yearMatch = lower.match(/\b(199\d|20[0-3]\d)\b/);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  const slotMatch = lower.match(/slot[-\s_]?(\d+)/i);
  const slot = slotMatch ? `Slot ${slotMatch[1]}` : null;

  if (rootFolder === 'CATPYQ') {
    const catalogId = `cat-${year ?? 'unknown'}-${slot ? `slot-${slotMatch![1]}` : 'paper'}`;
    const title = `CAT ${year ?? ''}${slot ? ` ${slot}` : ''}`.trim();
    return {
      catalogId,
      title,
      name: fileName,
      relativePath: relativeFromRoot.replace(/\\/g, '/'),
      folder: rootFolder,
      examType: 'CAT',
      discipline: 'CAT',
      year,
      slot,
      sizeBytes,
      duplicateOf: isDuplicateSuffix ? catalogId : undefined,
    };
  }

  if (rootFolder === 'GATEPYQ') {
    const discMatch = fileName.match(/GATE[-_\s]+([A-Z]{2,4})[-_\s]+/i);
    const rawDisc = discMatch ? discMatch[1] : 'EE';
    const discipline = normalizeGateBranchCode(rawDisc, relativeFromRoot);
    const catalogId = `gate-${discipline.toLowerCase()}-${year ?? 'unknown'}${slot ? `-slot-${slotMatch![1]}` : ''}`;
    const title = `GATE ${discipline} ${year ?? ''}${slot ? ` ${slot}` : ''}`.trim();
    return {
      catalogId,
      title,
      name: fileName,
      relativePath: relativeFromRoot.replace(/\\/g, '/'),
      folder: path.dirname(relativeFromRoot).replace(/\\/g, '/'),
      examType: 'GATE',
      discipline,
      year,
      slot,
      sizeBytes,
      duplicateOf: isDuplicateSuffix ? catalogId : undefined,
    };
  }

  return null;
}

function collectPdfFilesRecursive(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectPdfFilesRecursive(full));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
      out.push(full);
    }
  }
  return out;
}

function workspacePdfPlugin(): Plugin {
  const allowedFolders = ['CATPYQ', 'GATEPYQ'];

  function listPapers(rootDir: string) {
    const seenByCanonical = new Map<string, WorkspacePaperMeta>();
    const skippedDuplicates: Array<{ name: string; relativePath: string; reason: string }> = [];

    for (const folder of allowedFolders) {
      const folderPath = path.join(rootDir, folder);
      const pdfPaths = collectPdfFilesRecursive(folderPath);
      pdfPaths.sort((a, b) => {
        const aName = path.basename(a);
        const bName = path.basename(b);
        const aDup = /\(\d+\)\.pdf$/i.test(aName) ? 1 : 0;
        const bDup = /\(\d+\)\.pdf$/i.test(bName) ? 1 : 0;
        if (aDup !== bDup) return aDup - bDup;
        return a.localeCompare(b);
      });

      for (const fullPath of pdfPaths) {
        const fileName = path.basename(fullPath);
        const rel = path.relative(rootDir, fullPath);
        const stat = fs.statSync(fullPath);
        const meta = parseWorkspacePdfMeta(folder, rel, fileName, stat.size);
        if (!meta) continue;

        const existing = seenByCanonical.get(meta.catalogId);
        if (existing && existing.sizeBytes === meta.sizeBytes) {
          skippedDuplicates.push({
            name: fileName,
            relativePath: meta.relativePath,
            reason: `Duplicate of ${existing.name}`,
          });
          continue;
        }
        if (existing) {
          meta.catalogId = `${meta.catalogId}-${seenByCanonical.size}`;
        }
        seenByCanonical.set(meta.catalogId, meta);
      }
    }

    const files = Array.from(seenByCanonical.values()).sort((a, b) => {
      if (a.examType !== b.examType) return a.examType.localeCompare(b.examType);
      if (a.discipline !== b.discipline) return a.discipline.localeCompare(b.discipline);
      if ((b.year ?? 0) !== (a.year ?? 0)) return (b.year ?? 0) - (a.year ?? 0);
      return (a.slot || '').localeCompare(b.slot || '');
    });

    return { files, skippedDuplicates };
  }

  function attachMiddleware(
    middlewares: {
      use: (
        path: string,
        handler: (
          req: import('node:http').IncomingMessage,
          res: import('node:http').ServerResponse,
          next: () => void
        ) => void
      ) => void;
    },
    rootDir: string
  ) {
    middlewares.use('/api/local-pdfs', (_req, res) => {
      try {
        const { files, skippedDuplicates } = listPapers(rootDir);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ available: true, files, skippedDuplicates }));
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ available: false, error: String(err) }));
      }
    });

    middlewares.use('/api/local-pdf', (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://localhost');
        const rel = url.searchParams.get('path') || '';
        const download = url.searchParams.get('download') === '1';
        const normalized = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
        const resolved = path.resolve(rootDir, normalized);
        const isAllowed = allowedFolders.some((f) => {
          const folderRoot = path.resolve(rootDir, f);
          return resolved.startsWith(folderRoot + path.sep);
        });

        if (!isAllowed || !resolved.toLowerCase().endsWith('.pdf') || !fs.existsSync(resolved)) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'PDF not found or outside allowed PYQ folders' }));
          return;
        }

        const stat = fs.statSync(resolved);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Length', String(stat.size));
        if (download) {
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="${path.basename(resolved)}"`
          );
        }
        fs.createReadStream(resolved).pipe(res);
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: String(err) }));
      }
    });
  }

  return {
    name: 'workspace-pdf-api',
    configureServer(server) {
      attachMiddleware(server.middlewares, server.config.root);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares, server.config.root);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), workspacePdfPlugin()],
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
  },
});

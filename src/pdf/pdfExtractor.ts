import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  CorrectAnswer,
  ExamType,
  ImportDraftQuestion,
  QuestionMedia,
  QuestionOption,
  QuestionType,
} from '../types/exam';
import { computeQuestionFingerprint } from '../storage/db';
import { parseStandaloneAnswerKey, type ParsedAnswerKeyEntry } from '../utils/formatters';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfPageRenderCache {
  pageNumber: number;
  width: number;
  height: number;
  dataUrl: string;
}

export interface PdfExtractionProgress {
  stage: 'loading' | 'reading_pages' | 'ocr' | 'parsing' | 'capturing_diagrams' | 'done';
  currentPage: number;
  totalPages: number;
  message: string;
}

export interface PdfExtractionResult {
  pageCount: number;
  detectedExamType: ExamType;
  detectedDiscipline: string;
  detectedYear: number | null;
  detectedSlot: string | null;
  questions: ImportDraftQuestion[];
  extractedKeysCount: number;
  scannedPages: number[];
  warnings: string[];
  pdfDocumentProxy: pdfjsLib.PDFDocumentProxy;
}

interface PositionedLine {
  pageNumber: number;
  yPdf: number; // PDF coordinate from bottom
  yNorm: number; // 0 = top of page, 1 = bottom of page
  text: string;
}

interface PageMeta {
  pageNumber: number;
  width: number;
  height: number;
  lines: PositionedLine[];
  rawText: string;
  hasGraphics: boolean;
  isScanned: boolean;
}

function isNoiseLine(line: string): boolean {
  const s = line.trim();
  if (!s) return true;
  if (/^Page\s+\d+\s+of\s+\d+$/i.test(s)) return true;
  if (/^\d+\s*\/\s*\d+$/.test(s)) return true;
  if (/^Organizing Institute:/i.test(s)) return true;
  if (/^Download Other Similar Mocks/i.test(s)) return true;
  if (/^TAKE THIS MOCK IN EXAM FORMAT/i.test(s)) return true;
  if (/^All rights reserved\./i.test(s)) return true;
  if (/video\s*solution/i.test(s) && s.length < 35) return true;
  if (/^Electrical Engineering\s*\(EE\)$/i.test(s)) return true;
  if (/^Electronics and Communication Engineering\s*\(EC\)$/i.test(s)) return true;
  if (/^Instrumentation Engineering\s*\(IN\)(?:\s+here)?$/i.test(s)) return true;
  if (/^CAT\s+\d{4}\s+Slot\s+\d+\s+Question\s+Paper$/i.test(s)) return true;
  return false;
}

function normalizeKerning(line: string): string {
  // Strip null bytes from broken PDF font ligatures
  let out = line.replace(/\u0000/g, ' ');
  // Fix GATE kerning like "Q. 2 0" -> "Q.20", "Q. 1" -> "Q.1"
  out = out.replace(/\bQ\s*\.\s*(\d)\s+(\d)\b/g, 'Q.$1$2');
  out = out.replace(/\bQ\s*\.\s*(\d{1,3})\b/g, 'Q.$1');
  // Collapse excessive spaces while keeping single spaces
  out = out.replace(/[ \t]{2,}/g, ' ').trim();
  return out;
}

export function inferSubjectAndTopic(
  examType: ExamType,
  section: string,
  text: string,
  discipline?: string
): { subject: string; topic: string } {
  const lower = text.toLowerCase();

  if (examType === 'CAT') {
    if (section === 'VARC') {
      if (lower.includes('passage') || lower.includes('author') || lower.includes('infer')) {
        return { subject: 'Reading Comprehension', topic: 'Passage Analysis' };
      }
      return { subject: 'Verbal Ability', topic: 'Para-jumbles / Summary' };
    }
    if (section === 'DILR') {
      if (lower.includes('table') || lower.includes('chart') || lower.includes('graph') || lower.includes('bar')) {
        return { subject: 'Data Interpretation', topic: 'Charts & Tables' };
      }
      return { subject: 'Logical Reasoning', topic: 'Analytical Puzzle' };
    }
    if (lower.includes('triangle') || lower.includes('circle') || lower.includes('chord') || lower.includes('sphere') || lower.includes('angle')) {
      return { subject: 'Geometry & Mensuration', topic: 'Geometry' };
    }
    if (lower.includes('profit') || lower.includes('ratio') || lower.includes('speed') || lower.includes('time') || lower.includes('work') || lower.includes('percent') || lower.includes('interest')) {
      return { subject: 'Arithmetic', topic: 'Percentages, Ratios & Work' };
    }
    if (lower.includes('logarithm') || lower.includes('polynomial') || lower.includes('quadratic') || lower.includes('equation') || lower.includes('inequality') || lower.includes('function')) {
      return { subject: 'Algebra', topic: 'Equations & Functions' };
    }
    if (lower.includes('divisible') || lower.includes('remainder') || lower.includes('prime') || lower.includes('integer') || lower.includes('gcd') || lower.includes('lcm')) {
      return { subject: 'Number System', topic: 'Divisibility & Properties' };
    }
    return { subject: 'Arithmetic', topic: 'Quantitative Ability' };
  }

  // GATE (EE / EC / IN) / CUSTOM
  if (section === 'General Aptitude') {
    if (lower.includes('analogous') || lower.includes('sentence') || lower.includes('passage') || lower.includes('grammatical') || lower.includes('word')) {
      return { subject: 'General Aptitude', topic: 'Verbal Aptitude' };
    }
    return { subject: 'General Aptitude', topic: 'Quantitative & Analytical Aptitude' };
  }

  if (lower.includes('eigenvalue') || lower.includes('matrix') || lower.includes('determinant') || lower.includes('differential equation') || lower.includes('laplace') || lower.includes('fourier') || lower.includes('probability') || lower.includes('integral') || lower.includes('analytic')) {
    return { subject: 'Engineering Mathematics', topic: 'Applied Mathematics' };
  }

  const branch = (discipline || 'EE').toUpperCase();
  if (branch === 'EC') {
    if (lower.includes('mosfet') || lower.includes('semiconductor') || lower.includes('fermi') || lower.includes('carrier') || lower.includes('pn junction') || lower.includes('dopant') || lower.includes('bandgap')) {
      return { subject: 'Electronic Devices', topic: 'Semiconductor Physics & Devices' };
    }
    if (lower.includes('op-amp') || lower.includes('bjt') || lower.includes('amplifier') || lower.includes('oscillator') || lower.includes('diode') || lower.includes('biasing')) {
      return { subject: 'Analog Circuits', topic: 'Amplifiers & Analog Design' };
    }
    if (lower.includes('flip-flop') || lower.includes('logic gate') || lower.includes('multiplexer') || lower.includes('counter') || lower.includes('boolean') || lower.includes('fsm') || lower.includes('verilog')) {
      return { subject: 'Digital Circuits', topic: 'Combinational & Sequential Logic' };
    }
    if (lower.includes('modulation') || lower.includes('snr') || lower.includes('bpsk') || lower.includes('qam') || lower.includes('shannon') || lower.includes('entropy') || lower.includes('bandwidth') || lower.includes('pcm')) {
      return { subject: 'Communications', topic: 'Analog & Digital Communication' };
    }
    if (lower.includes('waveguide') || lower.includes('antenna') || lower.includes('transmission line') || lower.includes('smith chart') || lower.includes('maxwell') || lower.includes('poynting') || lower.includes('polarization')) {
      return { subject: 'Electromagnetics', topic: 'Fields, Waves & Antennas' };
    }
    if (lower.includes('bode') || lower.includes('nyquist') || lower.includes('root locus') || lower.includes('transfer function') || lower.includes('routh') || lower.includes('state space')) {
      return { subject: 'Control Systems', topic: 'Feedback & Stability' };
    }
    return { subject: 'Networks, Signals and Systems', topic: 'Networks & Signal Processing' };
  }

  if (branch === 'IN') {
    if (lower.includes('strain gauge') || lower.includes('thermocouple') || lower.includes('rtd') || lower.includes('lvdt') || lower.includes('piezoelectric') || lower.includes('sensor') || lower.includes('transducer') || lower.includes('orifice')) {
      return { subject: 'Sensors and Industrial Instrumentation', topic: 'Transducers & Process Sensors' };
    }
    if (lower.includes('bridge') || lower.includes('wheatstone') || lower.includes('wattmeter') || lower.includes('pmmc') || lower.includes('oscilloscope') || lower.includes('q-meter') || lower.includes('accuracy') || lower.includes('precision')) {
      return { subject: 'Measurements', topic: 'Electrical & Electronic Measurements' };
    }
    if (lower.includes('optical') || lower.includes('laser') || lower.includes('fiber') || lower.includes('interferometer') || lower.includes('modulation') || lower.includes('snr')) {
      return { subject: 'Communication and Optical Instrumentation', topic: 'Optical & Signal Transmission' };
    }
    if (lower.includes('bode') || lower.includes('nyquist') || lower.includes('root locus') || lower.includes('transfer function') || lower.includes('routh') || lower.includes('pid')) {
      return { subject: 'Control Systems', topic: 'Control & Process Dynamics' };
    }
    if (lower.includes('op-amp') || lower.includes('bjt') || lower.includes('mosfet') || lower.includes('diode') || lower.includes('comparator')) {
      return { subject: 'Analog Electronics', topic: 'Signal Conditioning & Op-Amps' };
    }
    if (lower.includes('flip-flop') || lower.includes('logic gate') || lower.includes('adc') || lower.includes('dac') || lower.includes('counter') || lower.includes('microprocessor')) {
      return { subject: 'Digital Electronics', topic: 'Digital Logic & Converters' };
    }
    if (lower.includes('convolution') || lower.includes('sampling') || lower.includes('z-transform') || lower.includes('dft')) {
      return { subject: 'Signals and Systems', topic: 'Signal Analysis' };
    }
    return { subject: 'Electrical Circuits and Machines', topic: 'Circuits & Machines' };
  }

  if (lower.includes('thyristor') || lower.includes('chopper') || lower.includes('converter') || lower.includes('inverter') || lower.includes('rectifier') || lower.includes('mosfet') || lower.includes('igbt') || lower.includes('duty')) {
    return { subject: 'Power Electronics', topic: 'Converters & Drives' };
  }
  if (lower.includes('induction motor') || lower.includes('synchronous') || lower.includes('transformer') || lower.includes('armature') || lower.includes('dc motor') || lower.includes('slip') || lower.includes('stator')) {
    return { subject: 'Electrical Machines', topic: 'Transformers & Rotating Machines' };
  }
  if (lower.includes('transmission line') || lower.includes('bus') || lower.includes('fault') || lower.includes('load flow') || lower.includes('per unit') || lower.includes('circuit breaker') || lower.includes('relay') || lower.includes('corona')) {
    return { subject: 'Power Systems', topic: 'Generation, Protection & Stability' };
  }
  if (lower.includes('bode') || lower.includes('nyquist') || lower.includes('root locus') || lower.includes('transfer function') || lower.includes('routh') || lower.includes('state space') || lower.includes('phase margin')) {
    return { subject: 'Control Systems', topic: 'Feedback & Stability' };
  }
  if (lower.includes('op-amp') || lower.includes('bjt') || lower.includes('diode') || lower.includes('flip-flop') || lower.includes('logic gate') || lower.includes('multiplexer') || lower.includes('adc')) {
    return { subject: 'Analog and Digital Electronics', topic: 'Electronic Circuits' };
  }
  if (lower.includes('thevenin') || lower.includes('norton') || lower.includes('kvl') || lower.includes('kcl') || lower.includes('impedance') || lower.includes('two-port') || lower.includes('rlc') || lower.includes('phasor')) {
    return { subject: 'Electric Circuits', topic: 'Network Analysis' };
  }
  if (lower.includes('wattmeter') || lower.includes('bridge') || lower.includes('ammeter') || lower.includes('voltmeter') || lower.includes('pmmc') || lower.includes('cro') || lower.includes('measurement')) {
    return { subject: 'Electrical and Electronic Measurements', topic: 'Instruments & Bridges' };
  }
  if (lower.includes('maxwell') || lower.includes('gauss') || lower.includes('magnetic flux') || lower.includes('poynting') || lower.includes('dielectric')) {
    return { subject: 'Electromagnetic Fields', topic: 'Electrostatics & Magnetostatics' };
  }
  if (lower.includes('convolution') || lower.includes('sampling') || lower.includes('z-transform') || lower.includes('lti') || lower.includes('dft')) {
    return { subject: 'Signals and Systems', topic: 'Signal Processing' };
  }

  return { subject: 'Electric Circuits', topic: 'Electrical Engineering Core' };
}

export async function renderPdfPageToDataUrl(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  scale = 1.75
): Promise<PdfPageRenderCache> {
  const page = await pdfDoc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  return {
    pageNumber,
    width: canvas.width,
    height: canvas.height,
    dataUrl: canvas.toDataURL('image/png'),
  };
}

async function cropVerticalRegionFromPage(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  yStartNorm: number,
  yEndNorm: number,
  scale = 1.8
): Promise<QuestionMedia | null> {
  try {
    const rendered = await renderPdfPageToDataUrl(pdfDoc, pageNumber, scale);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to load rendered page'));
      img.src = rendered.dataUrl;
    });

    const topNorm = Math.max(0.04, Math.min(0.92, yStartNorm - 0.02));
    const bottomNorm = Math.max(topNorm + 0.08, Math.min(0.96, yEndNorm + 0.02));

    const sy = Math.floor(topNorm * img.height);
    const sh = Math.max(40, Math.floor((bottomNorm - topNorm) * img.height));

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = img.width;
    cropCanvas.height = sh;
    const ctx = cropCanvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cropCanvas.width, cropCanvas.height);
    ctx.drawImage(img, 0, sy, img.width, sh, 0, 0, cropCanvas.width, sh);

    return {
      id: `media-${pageNumber}-${Math.random().toString(36).slice(2, 8)}`,
      label: `Page ${pageNumber} Figure / Snapshot`,
      dataUrl: cropCanvas.toDataURL('image/png'),
      pageNumber,
      width: cropCanvas.width,
      height: cropCanvas.height,
    };
  } catch {
    return null;
  }
}

async function runOcrOnPage(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  lang = 'eng'
): Promise<string> {
  try {
    const { createWorker } = await import('tesseract.js');
    const rendered = await renderPdfPageToDataUrl(pdfDoc, pageNumber, 2.0);
    const worker = await createWorker(lang);
    const ret = await worker.recognize(rendered.dataUrl);
    await worker.terminate();
    return ret.data.text || '';
  } catch {
    return '';
  }
}

function detectMetadataFromFilenameAndText(
  filename: string,
  sampleText: string,
  hintExamType?: ExamType
): { examType: ExamType; discipline: string; year: number | null; slot: string | null } {
  const combined = `${filename}\n${sampleText.slice(0, 2500)}`.toLowerCase();
  let examType: ExamType = hintExamType || 'CUSTOM';
  let discipline = 'CUSTOM';

  const gateDiscMatch = filename.match(/GATE[-_\s]+([A-Z]{2,4})[-_\s]+/i);
  if (gateDiscMatch) {
    const rawCode = gateDiscMatch[1].toUpperCase();
    discipline = rawCode === 'INST' ? 'IN' : rawCode;
    examType = discipline === 'EE' ? 'GATE_EE' : 'GATE';
  } else if (
    combined.includes('electronics and communication engineering (ec)')
  ) {
    examType = 'GATE';
    discipline = 'EC';
  } else if (
    combined.includes('instrumentation engineering (in)')
  ) {
    examType = 'GATE';
    discipline = 'IN';
  } else if (
    combined.includes('gate') ||
    combined.includes('electrical engineering (ee)') ||
    combined.includes('general aptitude (ga)')
  ) {
    examType = 'GATE_EE';
    discipline = 'EE';
  } else if (
    combined.includes('cat ') ||
    combined.includes('cat-') ||
    combined.includes('varc') ||
    combined.includes('dilr') ||
    combined.includes('lrdi') ||
    combined.includes('cracku')
  ) {
    examType = 'CAT';
    discipline = 'CAT';
  }

  const yearMatch = combined.match(/\b(199\d|20[0-3]\d)\b/);
  const year = yearMatch ? Number(yearMatch[1]) : null;

  const slotMatch = combined.match(/slot[-\s_]?(\d)|session[-\s_]?(\d)/i);
  const slot = slotMatch
    ? slotMatch[1]
      ? `Slot ${slotMatch[1]}`
      : `Session ${slotMatch[2]}`
    : null;

  return { examType, discipline, year, slot };
}

function parseOptionsFromBody(
  bodyLines: string[],
  isGateStyle: boolean
): {
  promptText: string;
  options: QuestionOption[];
  hasEmptyOptionLabels: boolean;
} {
  const promptLines: string[] = [];
  const options: QuestionOption[] = [];
  let currentOption: QuestionOption | null = null;
  let hasEmptyOptionLabels = false;
  const labelsOrder: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];

  for (const rawLine of bodyLines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Match "(A) text" or "(A)" or "A) text"
    const gateOptMatch = line.match(/^\(([A-D])\)\s*(.*)$/);
    const parenSimpleMatch = line.match(/^([A-D])\)\s*(.*)$/);

    // In CAT/Cracku style, options are "A text" or standalone "B" on its own line
    let catOptMatch: RegExpMatchArray | null = null;
    if (!isGateStyle) {
      const expectedNext = labelsOrder[options.length];
      const m = line.match(/^([A-D])(?:\s+(.*))?$/);
      if (m) {
        const lbl = m[1] as 'A' | 'B' | 'C' | 'D';
        const hasBody = Boolean(m[2] && m[2].trim().length > 0);
        // Accept if sequential next option (A->B->C->D), OR A starting options with body, OR A alone when prompt already has content
        if (
          lbl === expectedNext &&
          (hasBody || lbl !== 'A' || promptLines.length > 0)
        ) {
          catOptMatch = m;
        }
      }
    }

    const matched = gateOptMatch || parenSimpleMatch || catOptMatch;
    if (matched) {
      const label = matched[1] as 'A' | 'B' | 'C' | 'D';
      const optText = (matched[2] || '').trim();
      if (!optText && isGateStyle) hasEmptyOptionLabels = true;
      currentOption = { label, text: optText };
      options.push(currentOption);
      continue;
    }

    // Inline multi-option line like "(A) 10   (B) 20   (C) 30   (D) 40"
    if (/\(A\)[\s\S]*\(B\)/.test(line)) {
      const parts = line.split(/(?=\([A-D]\))/);
      for (const part of parts) {
        const m = part.trim().match(/^\(([A-D])\)\s*(.*)$/);
        if (m) {
          const optText = (m[2] || '').trim();
          if (!optText) hasEmptyOptionLabels = true;
          options.push({ label: m[1] as 'A' | 'B' | 'C' | 'D', text: optText });
        } else if (part.trim()) {
          promptLines.push(part.trim());
        }
      }
      currentOption = options.length > 0 ? options[options.length - 1] : null;
      continue;
    }

    if (currentOption) {
      currentOption.text = `${currentOption.text} ${line}`.trim();
    } else {
      promptLines.push(line);
    }
  }

  for (const o of options) {
    if (!o.text.trim()) hasEmptyOptionLabels = true;
  }

  return {
    promptText: promptLines.join('\n').trim(),
    options,
    hasEmptyOptionLabels,
  };
}

function extractEmbeddedAnswersAndExplanations(pages: PageMeta[]): {
  answersByQNum: Map<number, ParsedAnswerKeyEntry>;
  explanationsByQNum: Map<number, string>;
  cutoffPageNumber: number | null;
} {
  const answersByQNum = new Map<number, ParsedAnswerKeyEntry>();
  const explanationsByQNum = new Map<number, string>();
  let cutoffPageNumber: number | null = null;

  // 1. Check GATE Final Answer Key pages (usually last 1-3 pages)
  let inGateAnswerKey = false;
  for (const page of pages) {
    const joined = page.rawText;
    if (
      inGateAnswerKey ||
      /Final\s+Answer\s+Key/i.test(joined) ||
      (/Q\.\s*No\./i.test(joined) && /Question\s*Type/i.test(joined) && /Key\/Range/i.test(joined))
    ) {
      inGateAnswerKey = true;
      if (!cutoffPageNumber || page.pageNumber < cutoffPageNumber) {
        cutoffPageNumber = page.pageNumber;
      }
      const parsed = parseStandaloneAnswerKey(joined);
      for (const entry of parsed) {
        answersByQNum.set(entry.questionNumber, entry);
      }
    }
  }

  // 2. Check CAT Cracku Answers & Explanations section
  let inAnswersSection = false;
  let inExplanationsSection = false;
  let currentExpQNum: number | null = null;
  let currentExpLines: string[] = [];

  const flushExp = () => {
    if (currentExpQNum !== null && currentExpLines.length > 0) {
      explanationsByQNum.set(currentExpQNum, currentExpLines.join('\n').trim());
    }
    currentExpQNum = null;
    currentExpLines = [];
  };

  for (const page of pages) {
    for (const lineObj of page.lines) {
      const line = lineObj.text.trim();
      if (/^Answers$/i.test(line) || /^Answer\s+Key$/i.test(line)) {
        inAnswersSection = true;
        inExplanationsSection = false;
        if (!cutoffPageNumber || page.pageNumber < cutoffPageNumber) {
          cutoffPageNumber = page.pageNumber;
        }
        continue;
      }
      if (/^Explanations$/i.test(line) || /^Solutions$/i.test(line)) {
        flushExp();
        inAnswersSection = false;
        inExplanationsSection = true;
        if (!cutoffPageNumber || page.pageNumber < cutoffPageNumber) {
          cutoffPageNumber = page.pageNumber;
        }
        continue;
      }

      if (inAnswersSection) {
        const parsed = parseStandaloneAnswerKey(line);
        for (const entry of parsed) {
          answersByQNum.set(entry.questionNumber, entry);
        }
      } else if (inExplanationsSection) {
        const qStart = line.match(/^(\d{1,3})\.\s+([A-D]|-?\d+(?:\.\d+)?)$/);
        if (qStart) {
          flushExp();
          currentExpQNum = Number(qStart[1]);
          const ansKey = parseStandaloneAnswerKey(`${qStart[1]}. ${qStart[2]}`);
          if (ansKey[0] && !answersByQNum.has(currentExpQNum)) {
            answersByQNum.set(currentExpQNum, ansKey[0]);
          }
          continue;
        }
        if (/^(VARC|DILR|LRDI|Quant|QA)$/i.test(line)) continue;
        if (currentExpQNum !== null) {
          currentExpLines.push(line);
        }
      }
    }
  }
  flushExp();

  return { answersByQNum, explanationsByQNum, cutoffPageNumber };
}

export async function extractQuestionsFromPdf(
  pdfData: ArrayBuffer,
  fileName: string,
  options?: {
    hintExamType?: ExamType;
    enableOcrForScanned?: boolean;
    ocrLang?: string;
    autoCaptureDiagrams?: boolean;
    onProgress?: (p: PdfExtractionProgress) => void;
  }
): Promise<PdfExtractionResult> {
  const onProgress = options?.onProgress;
  const warnings: string[] = [];

  onProgress?.({
    stage: 'loading',
    currentPage: 0,
    totalPages: 0,
    message: `Opening ${fileName}...`,
  });

  let pdfDoc: pdfjsLib.PDFDocumentProxy;
  try {
    // Pass a cloned buffer so PDF.js worker transfer never detaches the caller's ArrayBuffer
    const clonedBytes = new Uint8Array(pdfData.slice(0));
    const loadingTask = pdfjsLib.getDocument({ data: clonedBytes });
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    throw new Error(
      `Unable to read PDF "${fileName}". Ensure it is a valid, uncorrupted PDF file. (${
        err instanceof Error ? err.message : String(err)
      })`
    );
  }

  const numPages = pdfDoc.numPages;
  const pageMetas: PageMeta[] = [];
  const scannedPages: number[] = [];

  for (let p = 1; p <= numPages; p++) {
    onProgress?.({
      stage: 'reading_pages',
      currentPage: p,
      totalPages: numPages,
      message: `Reading text & layout from page ${p} of ${numPages}...`,
    });

    const page = await pdfDoc.getPage(p);
    const viewport = page.getViewport({ scale: 1.0 });
    const tc = await page.getTextContent();
    const opList = await page.getOperatorList();

    // Detect vector paths or embedded images on page
    const imageOrDrawOps = new Set<number>([
      pdfjsLib.OPS.paintImageXObject,
      pdfjsLib.OPS.paintInlineImageXObject,
      pdfjsLib.OPS.paintImageMaskXObject,
    ]);
    let pathCount = 0;
    let hasImageOp = false;
    for (const fn of opList.fnArray) {
      if (imageOrDrawOps.has(fn)) hasImageOp = true;
      if (fn === pdfjsLib.OPS.stroke || fn === pdfjsLib.OPS.fill) pathCount++;
    }
    const hasGraphics = hasImageOp || pathCount > 12;

    const lines: PositionedLine[] = [];
    let currentY: number | null = null;
    let currentChunks: Array<{ x: number; str: string }> = [];

    const flushLine = () => {
      if (currentChunks.length === 0 || currentY === null) return;
      currentChunks.sort((a, b) => a.x - b.x);
      const rawLine = currentChunks.map((c) => c.str).join(' ');
      const text = normalizeKerning(rawLine);
      if (text && !isNoiseLine(text)) {
        const yNorm = Math.max(0, Math.min(1, 1 - currentY / viewport.height));
        lines.push({ pageNumber: p, yPdf: currentY, yNorm, text });
      }
      currentChunks = [];
    };

    for (const item of tc.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const x = item.transform[4];
      const y = item.transform[5];
      if (currentY === null || Math.abs(y - currentY) > 4.5) {
        flushLine();
        currentY = y;
      }
      currentChunks.push({ x, str: item.str });
    }
    flushLine();

    // Sort lines top-to-bottom (ascending yNorm)
    lines.sort((a, b) => a.yNorm - b.yNorm);
    let rawText = lines.map((l) => l.text).join('\n');
    const isScanned = rawText.trim().length < 25;

    if (isScanned) {
      scannedPages.push(p);
      if (options?.enableOcrForScanned) {
        onProgress?.({
          stage: 'ocr',
          currentPage: p,
          totalPages: numPages,
          message: `Running OCR on scanned page ${p} of ${numPages}...`,
        });
        const ocrText = await runOcrOnPage(pdfDoc, p, options.ocrLang || 'eng');
        if (ocrText.trim()) {
          rawText = ocrText;
          const ocrLines = ocrText
            .split(/\r?\n/)
            .map((t) => normalizeKerning(t))
            .filter((t) => t && !isNoiseLine(t));
          ocrLines.forEach((t, idx) => {
            lines.push({
              pageNumber: p,
              yPdf: 0,
              yNorm: (idx + 1) / (ocrLines.length + 1),
              text: t,
            });
          });
        }
      }
    }

    pageMetas.push({
      pageNumber: p,
      width: viewport.width,
      height: viewport.height,
      lines,
      rawText,
      hasGraphics,
      isScanned,
    });
  }

  if (scannedPages.length > 0 && !options?.enableOcrForScanned) {
    warnings.push(
      `${scannedPages.length} page(s) appear scanned (${scannedPages.slice(0, 6).join(', ')}). Enable OCR or use the Visual Crop Editor in Review.`
    );
  }

  onProgress?.({
    stage: 'parsing',
    currentPage: numPages,
    totalPages: numPages,
    message: 'Segmenting questions, passages, and embedded answer keys...',
  });

  const firstPagesSample = pageMetas
    .slice(0, 4)
    .map((pm) => pm.rawText)
    .join('\n');
  const { examType, discipline, year, slot } = detectMetadataFromFilenameAndText(
    fileName,
    firstPagesSample,
    options?.hintExamType
  );
  const isGateStyle = examType === 'GATE_EE' || discipline !== 'CAT';

  const { answersByQNum, explanationsByQNum, cutoffPageNumber } =
    extractEmbeddedAnswersAndExplanations(pageMetas);

  // Build question list from question pages (before cutoffPageNumber if an answer-key/explanation tail exists)
  const questionPages = cutoffPageNumber
    ? pageMetas.filter((pm) => pm.pageNumber < cutoffPageNumber)
    : pageMetas;

  interface RawQuestionBlock {
    qNum: number;
    originalLabel: string;
    section: string;
    marksHint: number;
    negativeHint: number;
    startPage: number;
    endPage: number;
    startYNorm: number;
    endYNorm: number;
    bodyLines: string[];
    passage?: {
      title: string;
      text: string;
      id: string;
      pageNumber: number;
      startYNorm: number;
      endYNorm: number;
      hasGraphics: boolean;
    };
    pagesWithGraphics: Set<number>;
    wasScanned: boolean;
  }

  const blocks: RawQuestionBlock[] = [];
  let currentBlock: RawQuestionBlock | null = null;
  let currentSection = examType === 'CAT' ? 'VARC' : examType === 'GATE_EE' ? 'General Aptitude' : 'Practice Section';
  let currentMarksHint = examType === 'CAT' ? 3 : 1;
  let currentNegHint = examType === 'CAT' ? 1 : 1 / 3;

  // Passage tracking for CAT RC / DILR
  let activePassage: {
    startQ: number;
    endQ: number;
    title: string;
    lines: string[];
    id: string;
    pageNumber: number;
    startYNorm: number;
    endYNorm: number;
    hasGraphics: boolean;
  } | null = null;
  let collectingPassage = false;

  const flushBlock = (endPage?: number, endYNorm?: number) => {
    if (!currentBlock) return;
    if (endPage !== undefined) currentBlock.endPage = endPage;
    if (endYNorm !== undefined) currentBlock.endYNorm = endYNorm;
    blocks.push(currentBlock);
    currentBlock = null;
  };

  for (const pm of questionPages) {
    for (const lineObj of pm.lines) {
      const text = lineObj.text.trim();
      if (!text) continue;

      // Detect Section Headers
      if (isGateStyle) {
        if (/^General\s+Aptitude\s*\(GA\)/i.test(text)) {
          currentSection = 'General Aptitude';
          continue;
        }
        if (/^Electrical\s+Engineering\s*\(EE\)/i.test(text)) {
          currentSection = 'Electrical Engineering';
          continue;
        }
        if (/^Electronics\s+and\s+Communication\s+Engineering\s*\(EC\)/i.test(text)) {
          currentSection = 'Electronics and Communication Engineering';
          continue;
        }
        if (/^Instrumentation\s+Engineering\s*\(IN\)/i.test(text)) {
          currentSection = 'Instrumentation Engineering';
          continue;
        }
        if (/^Technical\s+Section/i.test(text)) {
          currentSection =
            discipline === 'EC'
              ? 'Electronics and Communication Engineering'
              : discipline === 'IN'
                ? 'Instrumentation Engineering'
                : 'Electrical Engineering';
          continue;
        }
        const markRule = text.match(/Q\.\d+\s*[-–]\s*Q\.\d+\s+Carry\s+(ONE|TWO)\s+mark/i);
        if (markRule) {
          currentMarksHint = markRule[1].toUpperCase() === 'TWO' ? 2 : 1;
          currentNegHint = currentMarksHint === 2 ? 2 / 3 : 1 / 3;
          continue;
        }
      } else if (examType === 'CAT') {
        if (/^VARC$/i.test(text) || /^Verbal\s+Ability/i.test(text)) {
          currentSection = 'VARC';
          continue;
        }
        if (/^(DILR|LRDI)$/i.test(text) || /^Data\s+Interpretation/i.test(text)) {
          currentSection = 'DILR';
          continue;
        }
        if (/^(Quant|QA)$/i.test(text) || /^Quantitative\s+(Ability|Aptitude)/i.test(text)) {
          currentSection = 'QA';
          continue;
        }

        // Passage instruction header: "Instructions [1 - 4]" or "Directions for questions 5 to 8"
        const passageRangeMatch =
          text.match(/^Instructions\s*\[\s*(\d+)\s*[-–to]+\s*(\d+)\s*\]/i) ||
          text.match(/^(?:Directions|Passage)\s+(?:for\s+questions?\s+)?(\d+)\s*(?:to|-|–)\s*(\d+)/i);
        if (passageRangeMatch) {
          flushBlock(pm.pageNumber, lineObj.yNorm);
          const startQ = Number(passageRangeMatch[1]);
          const endQ = Number(passageRangeMatch[2]);
          activePassage = {
            startQ,
            endQ,
            title: `Passage / Set for Questions ${startQ} to ${endQ}`,
            lines: [],
            id: `passage-${startQ}-${endQ}-${pm.pageNumber}`,
            pageNumber: pm.pageNumber,
            startYNorm: lineObj.yNorm,
            endYNorm: lineObj.yNorm + 0.25,
            hasGraphics: pm.hasGraphics,
          };
          collectingPassage = true;
          continue;
        }
      }

      // Detect Question Start
      const gateQMatch = text.match(/^Q\.(\d{1,3})\b\s*(.*)$/);
      const genericQMatch = !isGateStyle
        ? text.match(/^(?:Q\.?\s*)?(\d{1,3})\.(?:\s+(.*))?$/)
        : null;
      const qMatch = gateQMatch || genericQMatch;

      if (qMatch) {
        const qNum = Number(qMatch[1]);
        const rest = (qMatch[2] || '').trim();
        // Sanity: avoid treating numbered list inside a passage/para-jumble ("1. If X happens...") as a question
        const expectedNext = blocks.length > 0 ? blocks[blocks.length - 1].qNum + 1 : 1;
        const looksLikeSequentialOrValidQ = collectingPassage && activePassage
          ? qNum >= activePassage.startQ && qNum <= activePassage.endQ
          : Boolean(gateQMatch) ||
            (blocks.length === 0 && qNum === 1) ||
            (qNum >= expectedNext && qNum <= expectedNext + 4) ||
            (activePassage !== null &&
              qNum >= activePassage.startQ &&
              qNum <= activePassage.endQ &&
              qNum >= expectedNext - 1);

        if (looksLikeSequentialOrValidQ) {
          collectingPassage = false;
          if (activePassage && pm.pageNumber === activePassage.pageNumber) {
            activePassage.endYNorm = Math.max(activePassage.endYNorm, lineObj.yNorm);
          }
          flushBlock(pm.pageNumber, lineObj.yNorm);

          // In GATE, Q.11+ switches out of GA into branch core section automatically even if header was missed
          if (isGateStyle && qNum >= 11 && currentSection === 'General Aptitude') {
            currentSection =
              discipline === 'EC'
                ? 'Electronics and Communication Engineering'
                : discipline === 'IN'
                  ? 'Instrumentation Engineering'
                  : 'Electrical Engineering';
          }
          if (isGateStyle) {
            if ((qNum >= 1 && qNum <= 5) || (qNum >= 11 && qNum <= 35)) {
              currentMarksHint = 1;
              currentNegHint = 1 / 3;
            } else {
              currentMarksHint = 2;
              currentNegHint = 2 / 3;
            }
          }

          let linkedPassage: RawQuestionBlock['passage'] | undefined;
          if (activePassage && qNum >= activePassage.startQ && qNum <= activePassage.endQ) {
            linkedPassage = {
              id: activePassage.id,
              title: activePassage.title,
              text: activePassage.lines.join('\n').trim(),
              pageNumber: activePassage.pageNumber,
              startYNorm: activePassage.startYNorm,
              endYNorm: activePassage.endYNorm,
              hasGraphics: activePassage.hasGraphics,
            };
          } else if (activePassage && qNum > activePassage.endQ) {
            activePassage = null;
          }

          currentBlock = {
            qNum,
            originalLabel: isGateStyle ? `Q.${qNum}` : `${qNum}.`,
            section: currentSection,
            marksHint: currentMarksHint,
            negativeHint: currentNegHint,
            startPage: pm.pageNumber,
            endPage: pm.pageNumber,
            startYNorm: lineObj.yNorm,
            endYNorm: 0.92,
            bodyLines: rest ? [rest] : [],
            passage: linkedPassage,
            pagesWithGraphics: pm.hasGraphics ? new Set([pm.pageNumber]) : new Set(),
            wasScanned: pm.isScanned,
          };
          continue;
        }
      }

      if (collectingPassage && activePassage) {
        activePassage.lines.push(text);
        if (pm.pageNumber === activePassage.pageNumber) {
          activePassage.endYNorm = Math.max(activePassage.endYNorm, lineObj.yNorm);
        }
        if (pm.hasGraphics) activePassage.hasGraphics = true;
        continue;
      }

      if (currentBlock) {
        currentBlock.bodyLines.push(text);
        currentBlock.endPage = pm.pageNumber;
        currentBlock.endYNorm = Math.max(currentBlock.endYNorm, lineObj.yNorm);
        if (pm.hasGraphics) currentBlock.pagesWithGraphics.add(pm.pageNumber);
        if (pm.isScanned) currentBlock.wasScanned = true;
      }
    }
  }
  flushBlock();

  // Convert RawQuestionBlocks into ImportDraftQuestion records
  const drafts: ImportDraftQuestion[] = [];
  const totalBlocks = blocks.length;
  const passageMediaCache = new Map<string, QuestionMedia[]>();

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const parsedBody = parseOptionsFromBody(b.bodyLines, isGateStyle);
    const keyEntry = answersByQNum.get(b.qNum);
    const explanation = explanationsByQNum.get(b.qNum);

    let passageMedia: QuestionMedia[] | undefined;
    if (
      b.passage &&
      b.passage.hasGraphics &&
      (options?.autoCaptureDiagrams ?? true)
    ) {
      if (passageMediaCache.has(b.passage.id)) {
        passageMedia = passageMediaCache.get(b.passage.id);
      } else {
        const pSnap = await cropVerticalRegionFromPage(
          pdfDoc,
          b.passage.pageNumber,
          b.passage.startYNorm,
          Math.max(b.passage.startYNorm + 0.2, b.passage.endYNorm)
        );
        const arr = pSnap ? [pSnap] : [];
        passageMediaCache.set(b.passage.id, arr);
        passageMedia = arr;
      }
    }

    let questionType: QuestionType = keyEntry?.questionType || 'MCQ';
    if (!keyEntry?.questionType) {
      if (parsedBody.options.length === 0) {
        questionType = examType === 'CAT' ? 'TITA' : 'NAT';
      } else if (/multiple\s+select|MSQ/i.test(parsedBody.promptText)) {
        questionType = 'MSQ';
      } else {
        questionType = 'MCQ';
      }
    }

    const marks = keyEntry?.marks ?? b.marksHint;
    const negativeMarks =
      questionType === 'MCQ'
        ? examType === 'CAT'
          ? 1
          : marks === 2
            ? 2 / 3
            : 1 / 3
        : 0;

    let section = b.section;
    if (keyEntry?.section === 'GA') section = 'General Aptitude';
    if (keyEntry?.section === 'EE') section = 'Electrical Engineering';
    if (keyEntry?.section === 'EC') section = 'Electronics and Communication Engineering';
    if (keyEntry?.section === 'IN') section = 'Instrumentation Engineering';

    const { subject, topic } = inferSubjectAndTopic(
      examType,
      section,
      parsedBody.promptText,
      discipline
    );

    const confidenceNotes: string[] = [];
    let confidence: 'high' | 'medium' | 'low' = 'high';

    if (b.wasScanned) {
      confidence = 'low';
      confidenceNotes.push('Extracted from scanned page — verify text & diagrams.');
    }
    if (parsedBody.hasEmptyOptionLabels) {
      confidence = 'low';
      confidenceNotes.push('Option text is empty (likely visual/diagram options in PDF).');
    }
    if (b.pagesWithGraphics.size > 0) {
      if (confidence === 'high') confidence = 'medium';
      confidenceNotes.push('Page contains figures/circuits/equations — verify snapshot crop.');
    }
    if (!keyEntry) {
      confidenceNotes.push('No answer key found yet — import or assign key in review.');
    } else if (keyEntry.isMTA) {
      confidenceNotes.push('Marked as MTA (Marks to All) in official key.');
    }
    if (parsedBody.promptText.length < 15) {
      confidence = 'low';
      confidenceNotes.push('Short/incomplete prompt extracted — check original PDF page.');
    }

    // Auto-capture visual region snapshot if page has diagrams/graphics or empty option labels
    const media: QuestionMedia[] = [];
    if (
      (options?.autoCaptureDiagrams ?? true) &&
      (b.pagesWithGraphics.size > 0 || parsedBody.hasEmptyOptionLabels)
    ) {
      onProgress?.({
        stage: 'capturing_diagrams',
        currentPage: i + 1,
        totalPages: totalBlocks,
        message: `Capturing visual region for Q.${b.qNum} (${i + 1}/${totalBlocks})...`,
      });
      const yEnd = b.startPage === b.endPage ? Math.max(b.startYNorm + 0.18, b.endYNorm) : 0.94;
      const snap = await cropVerticalRegionFromPage(pdfDoc, b.startPage, b.startYNorm, yEnd);
      if (snap) {
        media.push(snap);
      }
    }

    const correctAnswer: CorrectAnswer = keyEntry ? keyEntry.correctAnswer : null;
    const fingerprint = await computeQuestionFingerprint({
      examType,
      promptText: parsedBody.promptText || `Q${b.qNum}`,
      options: parsedBody.options,
    });

    const pageNumbers = Array.from(
      { length: Math.max(1, b.endPage - b.startPage + 1) },
      (_, idx) => b.startPage + idx
    );

    const now = Date.now();
    drafts.push({
      id: `q-${now}-${i}-${Math.random().toString(36).slice(2, 7)}`,
      fingerprint,
      examType,
      branchCode: discipline,
      year,
      slot: slot || undefined,
      section,
      subject,
      topic,
      questionType,
      questionNumber: b.qNum,
      passageId: b.passage?.id,
      passageTitle: b.passage?.title,
      passageText: b.passage?.text,
      passageMedia,
      promptText: parsedBody.promptText || `[Review Page ${b.startPage} — text unavailable]`,
      options: questionType === 'MCQ' || questionType === 'MSQ' ? parsedBody.options : [],
      correctAnswer,
      marks,
      negativeMarks,
      difficulty: 'Unclassified',
      explanation,
      media,
      source: {
        branchCode: discipline,
        pdfName: fileName,
        pageNumbers,
        originalQuestionLabel: b.originalLabel,
        isSample: false,
        extractionConfidence: confidence,
        flaggedForReview: confidence !== 'high' || correctAnswer === null,
        flagReason: confidenceNotes.join(' '),
      },
      tags: [
        examType.toLowerCase(),
        ...(year ? [String(year)] : []),
        section.toLowerCase().replace(/\s+/g, '-'),
      ],
      archived: false,
      approved: confidence === 'high' && correctAnswer !== null,
      createdAt: now,
      updatedAt: now,
      confidenceNotes,
      rawTextSnippet: b.bodyLines.join('\n'),
    });
  }

  onProgress?.({
    stage: 'done',
    currentPage: numPages,
    totalPages: numPages,
    message: `Extracted ${drafts.length} questions (${answersByQNum.size} answer keys matched).`,
  });

  if (drafts.length === 0) {
    warnings.push(
      'No numbered questions were automatically matched. Check if the PDF is scanned (enable OCR) or add questions manually alongside the PDF page viewer.'
    );
  }

  return {
    pageCount: numPages,
    detectedExamType: examType,
    detectedDiscipline: discipline,
    detectedYear: year,
    detectedSlot: slot,
    questions: drafts,
    extractedKeysCount: answersByQNum.size,
    scannedPages,
    warnings,
    pdfDocumentProxy: pdfDoc,
  };
}

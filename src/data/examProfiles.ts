import type { ExamProfile, AppSettings } from '../types/exam';
import { getGateBranch } from './gateBranches';

export const GATE_EE_SUBJECTS = [
  'General Aptitude',
  'Engineering Mathematics',
  'Electric Circuits',
  'Electromagnetic Fields',
  'Signals and Systems',
  'Electrical Machines',
  'Power Systems',
  'Control Systems',
  'Electrical and Electronic Measurements',
  'Analog and Digital Electronics',
  'Power Electronics',
] as const;

export const CAT_SUBJECTS = [
  'Reading Comprehension',
  'Verbal Ability',
  'Data Interpretation',
  'Logical Reasoning',
  'Arithmetic',
  'Algebra',
  'Geometry & Mensuration',
  'Number System',
  'Modern Math',
] as const;

export const DEFAULT_EXAM_PROFILES: ExamProfile[] = [
  {
    id: 'profile-gate-ee-official',
    name: 'GATE Electrical Engineering (EE) — Official Pattern',
    examType: 'GATE_EE',
    year: 2025,
    description:
      '180 minutes, 65 questions, 100 marks. General Aptitude (15 marks) + Engineering Mathematics & EE Core (85 marks). Supports MCQ (-1/3 and -2/3 negative), MSQ (no negative, no partial), NAT (no negative), free section switching, and TCS iON Scientific Calculator.',
    totalDurationSec: 180 * 60,
    sectionTimingMode: 'shared',
    allowSectionSwitching: true,
    allowBackNavigation: true,
    calculatorMode: 'scientific',
    strictModeDefault: true,
    isBuiltIn: true,
    sections: [
      {
        id: 'sec-ga',
        name: 'General Aptitude',
        shortName: 'GA',
        description: 'Verbal, Quantitative, Analytical & Spatial Aptitude (10 Qs, 15 Marks)',
        defaultMarks: 1,
        defaultNegativeMarks: 1 / 3,
      },
      {
        id: 'sec-ee',
        name: 'Electrical Engineering',
        shortName: 'EE',
        description: 'Engineering Mathematics + Core EE Subjects (55 Qs, 85 Marks)',
        defaultMarks: 2,
        defaultNegativeMarks: 2 / 3,
      },
    ],
    instructions: [
      'Total duration of the GATE Electrical Engineering examination is 180 minutes (3 hours).',
      'The countdown timer in the top right corner displays the remaining time available to complete the examination. When the timer reaches zero, the examination will end automatically.',
      'You may switch freely between General Aptitude and Electrical Engineering sections at any time during the examination.',
      'Question types include Multiple Choice Questions (MCQ), Multiple Select Questions (MSQ), and Numerical Answer Type (NAT).',
      'Negative marking: 1-mark MCQs carry -1/3 mark for wrong answers; 2-mark MCQs carry -2/3 mark for wrong answers. There is NO negative marking for MSQ and NAT questions.',
      'For MSQ questions, full marks are awarded only if ALL correct options are selected and NO wrong options are chosen (no partial marking).',
      'An on-screen Scientific Virtual Calculator is provided in the top bar for all numerical computations. Physical calculators are not permitted.',
      'Use the Question Palette on the right to monitor question states: Not Visited (grey), Not Answered (red), Answered (green), Marked for Review (purple), and Answered & Marked for Review (purple with green indicator — evaluated unless modified).',
    ],
  },
  {
    id: 'profile-cat-2026-official',
    name: 'CAT 2024–2026 — Official Pattern',
    examType: 'CAT',
    year: 2026,
    description:
      '120 minutes total (40 minutes per section). Fixed sequential order: VARC → DILR → QA. No free section switching; auto-submits each section on timeout. +3 marks per correct answer, -1 for wrong MCQ, 0 negative for TITA. Basic on-screen calculator enabled.',
    totalDurationSec: 120 * 60,
    sectionTimingMode: 'sectional',
    allowSectionSwitching: false,
    allowBackNavigation: true,
    calculatorMode: 'basic',
    strictModeDefault: true,
    isBuiltIn: true,
    sections: [
      {
        id: 'sec-varc',
        name: 'Verbal Ability & Reading Comprehension',
        shortName: 'VARC',
        durationSec: 40 * 60,
        description: 'Reading Comprehension passages and Verbal Ability (MCQ & TITA)',
        defaultMarks: 3,
        defaultNegativeMarks: 1,
      },
      {
        id: 'sec-dilr',
        name: 'Data Interpretation & Logical Reasoning',
        shortName: 'DILR',
        durationSec: 40 * 60,
        description: 'Caselet/chart sets and logical puzzles (MCQ & TITA)',
        defaultMarks: 3,
        defaultNegativeMarks: 1,
      },
      {
        id: 'sec-qa',
        name: 'Quantitative Ability',
        shortName: 'QA',
        durationSec: 40 * 60,
        description: 'Arithmetic, Algebra, Geometry, Number System & Modern Math',
        defaultMarks: 3,
        defaultNegativeMarks: 1,
      },
    ],
    instructions: [
      'The CAT examination consists of three sections in strict sequential order: (1) VARC, (2) DILR, and (3) Quantitative Ability.',
      'Each section has a dedicated 40-minute timer (53 minutes 20 seconds for PwD candidates). You CANNOT switch to another section before the active section timer expires.',
      'When a section timer reaches zero, that section will be auto-submitted and the next section will start automatically.',
      'Marking scheme: +3 marks for each correct response. -1 mark for each incorrect MCQ response. NO negative marking for Non-MCQ / TITA (Type In The Answer) questions.',
      'For Reading Comprehension and DILR sets, the shared passage or data set appears in the left scrollable pane while the associated question appears in the right pane.',
      'An on-screen Basic Calculator (arithmetic, square root, percentage, reciprocal, memory keys) is available via the Calculator button. Scientific trigonometric/logarithmic functions are not provided in CAT.',
      'In strict simulation mode, physical keyboard typing is restricted inside the exam area—use your mouse/trackpad and the on-screen keypad for TITA entries.',
    ],
  },
  {
    id: 'profile-custom-practice',
    name: 'Custom Timed Practice Profile',
    examType: 'CUSTOM',
    year: 2026,
    description:
      'Flexible practice profile allowing custom duration, free section navigation, and scientific calculator.',
    totalDurationSec: 60 * 60,
    sectionTimingMode: 'shared',
    allowSectionSwitching: true,
    allowBackNavigation: true,
    calculatorMode: 'scientific',
    strictModeDefault: false,
    isBuiltIn: true,
    sections: [
      {
        id: 'sec-custom',
        name: 'Practice Section',
        shortName: 'Practice',
        description: 'Mixed topic or custom PYQ set',
        defaultMarks: 2,
        defaultNegativeMarks: 2 / 3,
      },
    ],
    instructions: [
      'This is a flexible custom practice session. You can freely navigate between all questions and sections.',
      'Standard keyboard shortcuts and mouse controls are enabled unless Strict CBT Mode is toggled on.',
      'Review flags and question timing are recorded for detailed post-test analytics.',
    ],
  },
];

export const DEFAULT_APP_SETTINGS: AppSettings = {
  candidateName: 'John Smith',
  rollNumber: '2405102341',
  systemName: 'C001',
  defaultExamType: 'GATE_EE',
  strictSimulationDefault: true,
  showSampleBanner: true,
  pwbdExtraTime: false,
  optionalOcrLanguage: 'eng',
  linkedInUrl: 'https://www.linkedin.com/in/yash-sonawane-736742317/',
  instagramUrl: 'https://www.instagram.com/yashsonawane3249/',
  supportEmail: 'yashsonawane0506@gmail.com',
};

export function resolveProfileForPaper(
  examType: 'GATE' | 'GATE_EE' | 'CAT' | 'CUSTOM',
  year: number | null,
  profiles: ExamProfile[],
  discipline?: string
): ExamProfile {
  if (examType === 'GATE' || examType === 'GATE_EE' || (discipline && ['EE', 'EC', 'IN'].includes(discipline.toUpperCase()))) {
    const base =
      profiles.find((p) => p.id === 'profile-gate-ee-official') ||
      DEFAULT_EXAM_PROFILES[0];
    const code = (discipline || 'EE').toUpperCase();
    const branch = getGateBranch(code);
    return {
      ...base,
      examType: code === 'EE' ? 'GATE_EE' : 'GATE',
      year: year ?? base.year,
      name: `GATE ${branch.name} (${branch.code})${year ? ` ${year}` : ''} — Official Pattern`,
      sections: [
        base.sections[0],
        {
          id: `sec-${code.toLowerCase()}`,
          name: branch.name,
          shortName: code,
          description: `Engineering Mathematics + Core ${branch.code} Subjects (55 Qs, 85 Marks)`,
          defaultMarks: 2,
          defaultNegativeMarks: 2 / 3,
        },
      ],
      instructions: base.instructions.map((line) =>
        line
          .replace(/GATE Electrical Engineering examination/g, `GATE ${branch.name} (${branch.code}) examination`)
          .replace(/General Aptitude and Electrical Engineering sections/g, `General Aptitude and ${branch.name} (${branch.code}) sections`)
      ),
    };
  }
  if (examType === 'CAT') {
    const base =
      profiles.find((p) => p.id === 'profile-cat-2026-official') ||
      DEFAULT_EXAM_PROFILES[1];
    if (year && year >= 2015 && year <= 2019) {
      return {
        ...base,
        year,
        name: `CAT ${year} — 180-Min Pattern`,
        totalDurationSec: 180 * 60,
        sections: base.sections.map((s) => ({ ...s, durationSec: 60 * 60 })),
      };
    }
    if (year && year < 2015) {
      return {
        ...base,
        year,
        name: `CAT ${year} — Classic Pattern`,
        totalDurationSec: 150 * 60,
        sectionTimingMode: 'shared',
        allowSectionSwitching: true,
        sections: base.sections.map((s) => ({ ...s, durationSec: undefined })),
      };
    }
    return year ? { ...base, year } : base;
  }
  return (
    profiles.find((p) => p.id === 'profile-custom-practice') ||
    DEFAULT_EXAM_PROFILES[2]
  );
}

export type GateBranchCode = 'EE' | 'EC' | 'IN' | string;

export interface GateBranchDefinition {
  code: GateBranchCode;
  name: string;
  shortLabel: string;
  officialDescription: string;
  subjects: readonly string[];
  accentColor: 'blue' | 'teal' | 'indigo' | 'amber';
}

export const GATE_BRANCHES: GateBranchDefinition[] = [
  {
    code: 'EE',
    name: 'Electrical Engineering',
    shortLabel: 'GATE EE',
    officialDescription:
      'Electric Circuits, Electromagnetic Fields, Signals & Systems, Electrical Machines, Power Systems, Control Systems, Measurements, Analog & Digital Electronics, Power Electronics, Engineering Mathematics & General Aptitude.',
    subjects: [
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
    ],
    accentColor: 'blue',
  },
  {
    code: 'EC',
    name: 'Electronics and Communication Engineering',
    shortLabel: 'GATE EC',
    officialDescription:
      'Networks, Signals and Systems, Electronic Devices, Analog Circuits, Digital Circuits, Control Systems, Communications, Electromagnetics, Engineering Mathematics & General Aptitude.',
    subjects: [
      'General Aptitude',
      'Engineering Mathematics',
      'Networks, Signals and Systems',
      'Electronic Devices',
      'Analog Circuits',
      'Digital Circuits',
      'Control Systems',
      'Communications',
      'Electromagnetics',
    ],
    accentColor: 'teal',
  },
  {
    code: 'IN',
    name: 'Instrumentation Engineering',
    shortLabel: 'GATE IN',
    officialDescription:
      'Electricity and Magnetism, Electrical Circuits and Machines, Signals and Systems, Control Systems, Analog & Digital Electronics, Measurements, Sensors and Industrial Instrumentation, Communication & Optical Instrumentation, Engineering Mathematics & General Aptitude.',
    subjects: [
      'General Aptitude',
      'Engineering Mathematics',
      'Electricity and Magnetism',
      'Electrical Circuits and Machines',
      'Signals and Systems',
      'Control Systems',
      'Analog Electronics',
      'Digital Electronics',
      'Measurements',
      'Sensors and Industrial Instrumentation',
      'Communication and Optical Instrumentation',
    ],
    accentColor: 'indigo',
  },
];

export function getGateBranch(code: GateBranchCode): GateBranchDefinition {
  return (
    GATE_BRANCHES.find((b) => b.code === code) || {
      code,
      name: `GATE ${code}`,
      shortLabel: `GATE ${code}`,
      officialDescription: `Official GATE ${code} paper pattern.`,
      subjects: ['General Aptitude', 'Engineering Mathematics', `${code} Core`],
      accentColor: 'blue',
    }
  );
}

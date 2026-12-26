import React from 'react';

interface OnScreenKeypadProps {
  value: string;
  onChange: (nextValue: string) => void;
  allowTextMode?: boolean;
  strictMode?: boolean;
}

export const OnScreenKeypad: React.FC<OnScreenKeypadProps> = ({
  value,
  onChange,
  allowTextMode = false,
  strictMode = true,
}) => {
  const append = (ch: string) => {
    if (ch === '.') {
      if (value.includes('.')) return;
      onChange(value === '' || value === '-' ? `${value}0.` : `${value}.`);
      return;
    }
    if (ch === '-') {
      if (value.startsWith('-')) onChange(value.slice(1));
      else onChange(`-${value}`);
      return;
    }
    onChange(value + ch);
  };

  return (
    <div className="mt-4 w-full max-w-[270px] rounded border border-slate-300 bg-[#f7f9fc] p-3 shadow-xs">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
        On-Screen Virtual Keypad
      </div>
      <input
        type="text"
        readOnly={strictMode}
        value={value}
        onChange={(e) => {
          if (!strictMode) onChange(e.target.value);
        }}
        placeholder="Enter numerical answer"
        className="mb-2.5 w-full rounded border border-slate-400 bg-white px-3 py-2 font-mono-code text-base font-semibold text-slate-900 focus:outline-none"
      />

      <div className="grid grid-cols-3 gap-1.5 text-sm font-semibold">
        <button
          type="button"
          onClick={() => onChange(value.slice(0, -1))}
          className="col-span-3 rounded border border-slate-300 bg-slate-200 py-1.5 text-xs text-slate-800 hover:bg-slate-300"
        >
          Backspace
        </button>

        {['7', '8', '9', '4', '5', '6', '1', '2', '3'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => append(d)}
            className="rounded border border-slate-300 bg-white py-2 text-slate-900 hover:bg-blue-50"
          >
            {d}
          </button>
        ))}

        <button
          type="button"
          onClick={() => append('0')}
          className="rounded border border-slate-300 bg-white py-2 text-slate-900 hover:bg-blue-50"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => append('.')}
          className="rounded border border-slate-300 bg-white py-2 text-slate-900 hover:bg-blue-50"
        >
          .
        </button>
        <button
          type="button"
          onClick={() => append('-')}
          className="rounded border border-slate-300 bg-white py-2 text-slate-900 hover:bg-blue-50"
        >
          +/−
        </button>

        <button
          type="button"
          onClick={() => onChange('')}
          className="col-span-3 rounded border border-slate-300 bg-slate-200 py-1.5 text-xs text-slate-800 hover:bg-slate-300"
        >
          Clear All
        </button>
      </div>

      {allowTextMode && !strictMode && (
        <p className="mt-2 text-[11px] text-slate-500">
          Practice mode: direct keyboard typing is also active.
        </p>
      )}
    </div>
  );
};

import React, { useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { CalculatorMode } from '../types/exam';

interface VirtualCalculatorProps {
  mode: Exclude<CalculatorMode, 'none'>;
  onClose: () => void;
}

/**
 * Safe expression evaluator supporting arithmetic, parentheses, powers, and scientific functions.
 */
function evaluateMathExpression(expr: string, angleUnit: 'deg' | 'rad'): number {
  const clean = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/π/g, `(${Math.PI})`)
    .replace(/\be\b/g, `(${Math.E})`);

  // Tokenize
  const tokens: string[] = [];
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < clean.length && /[0-9.eE]/.test(clean[i])) {
        if ((clean[i] === 'e' || clean[i] === 'E') && (clean[i + 1] === '+' || clean[i + 1] === '-')) {
          numStr += clean[i] + clean[i + 1];
          i += 2;
          continue;
        }
        numStr += clean[i++];
      }
      tokens.push(numStr);
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let id = '';
      while (i < clean.length && /[a-zA-Z0-9_]/.test(clean[i])) {
        id += clean[i++];
      }
      tokens.push(id);
      continue;
    }
    if ('+-*/^()%!'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    throw new Error('Invalid character');
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const toRad = (x: number) => (angleUnit === 'deg' ? (x * Math.PI) / 180 : x);
  const fromRad = (x: number) => (angleUnit === 'deg' ? (x * 180) / Math.PI : x);

  function factorial(n: number): number {
    if (n < 0 || !Number.isInteger(n) || n > 170) throw new Error('Domain error');
    let res = 1;
    for (let k = 2; k <= n; k++) res *= k;
    return res;
  }

  function parseExpression(): number {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      val = op === '+' ? val + right : val - right;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const right = parsePower();
      if (op === '*') val *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        val /= right;
      } else {
        val %= right;
      }
    }
    return val;
  }

  function parsePower(): number {
    const base = parsePostfix();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePostfix(): number {
    let val = parseUnary();
    while (peek() === '!') {
      consume();
      val = factorial(val);
    }
    return val;
  }

  function parseUnary(): number {
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end');
    if (tok === '(') {
      consume();
      const val = parseExpression();
      if (consume() !== ')') throw new Error('Mismatched parentheses');
      return val;
    }
    if (/^[0-9.]/.test(tok)) {
      consume();
      const n = Number(tok);
      if (!Number.isFinite(n)) throw new Error('Invalid number');
      return n;
    }
    if (/^[a-zA-Z]/.test(tok)) {
      const fn = consume().toLowerCase();
      if (peek() !== '(') throw new Error('Expected (');
      consume();
      const arg = parseExpression();
      if (consume() !== ')') throw new Error('Mismatched )');
      switch (fn) {
        case 'sin':
          return Math.sin(toRad(arg));
        case 'cos':
          return Math.cos(toRad(arg));
        case 'tan':
          return Math.tan(toRad(arg));
        case 'asin':
          return fromRad(Math.asin(arg));
        case 'acos':
          return fromRad(Math.acos(arg));
        case 'atan':
          return fromRad(Math.atan(arg));
        case 'sinh':
          return Math.sinh(arg);
        case 'cosh':
          return Math.cosh(arg);
        case 'tanh':
          return Math.tanh(arg);
        case 'log':
          if (arg <= 0) throw new Error('Domain error');
          return Math.log10(arg);
        case 'ln':
          if (arg <= 0) throw new Error('Domain error');
          return Math.log(arg);
        case 'sqrt':
          if (arg < 0) throw new Error('Domain error');
          return Math.sqrt(arg);
        case 'cbrt':
          return Math.cbrt(arg);
        case 'abs':
          return Math.abs(arg);
        case 'exp':
          return Math.exp(arg);
        default:
          throw new Error(`Unknown fn ${fn}`);
      }
    }
    throw new Error('Syntax error');
  }

  const result = parseExpression();
  if (pos < tokens.length) throw new Error('Unexpected token');
  return result;
}

export const VirtualCalculator: React.FC<VirtualCalculatorProps> = ({
  mode,
  onClose,
}) => {
  const [position, setPosition] = useState({ x: 480, y: 92 });
  const dragOffset = useRef<{ dx: number; dy: number } | null>(null);

  const [expr, setExpr] = useState('');
  const [display, setDisplay] = useState('0');
  const [angleUnit, setAngleUnit] = useState<'deg' | 'rad'>('deg');
  const [memory, setMemory] = useState<number>(0);
  const [hasError, setHasError] = useState(false);

  function startDrag(e: React.MouseEvent<HTMLDivElement>) {
    dragOffset.current = {
      dx: e.clientX - position.x,
      dy: e.clientY - position.y,
    };
    const onMove = (ev: MouseEvent) => {
      if (!dragOffset.current) return;
      setPosition({
        x: Math.max(8, Math.min(window.innerWidth - 320, ev.clientX - dragOffset.current.dx)),
        y: Math.max(8, Math.min(window.innerHeight - 360, ev.clientY - dragOffset.current.dy)),
      });
    };
    const onUp = () => {
      dragOffset.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  function appendToken(tok: string) {
    if (hasError) {
      setExpr(tok);
      setDisplay(tok);
      setHasError(false);
      return;
    }
    const next = expr + tok;
    setExpr(next);
    setDisplay(next || '0');
  }

  function handleBackspace() {
    if (hasError) {
      handleClear();
      return;
    }
    const next = expr.slice(0, -1);
    setExpr(next);
    setDisplay(next || '0');
  }

  function handleClear() {
    setExpr('');
    setDisplay('0');
    setHasError(false);
  }

  function formatNum(n: number): string {
    if (!Number.isFinite(n)) return 'Error';
    const rounded = Math.abs(n) < 1e-12 ? 0 : n;
    return Number(rounded.toPrecision(12)).toString();
  }

  function handleEquals() {
    if (!expr.trim()) return;
    try {
      const val = evaluateMathExpression(expr, angleUnit);
      const formatted = formatNum(val);
      setDisplay(formatted);
      setExpr(formatted);
      setHasError(formatted === 'Error');
    } catch {
      setDisplay('Error');
      setHasError(true);
    }
  }

  function applyUnaryImmediate(fn: (v: number) => number) {
    try {
      const val = expr.trim() ? evaluateMathExpression(expr, angleUnit) : Number(display);
      const out = fn(val);
      const formatted = formatNum(out);
      setDisplay(formatted);
      setExpr(formatted);
      setHasError(formatted === 'Error');
    } catch {
      setDisplay('Error');
      setHasError(true);
    }
  }

  const currentValForMem = () => {
    try {
      return expr.trim() ? evaluateMathExpression(expr, angleUnit) : Number(display) || 0;
    } catch {
      return 0;
    }
  };

  return (
    <div
      style={{ left: position.x, top: position.y }}
      className="fixed z-50 w-[330px] select-none rounded-md border border-slate-400 bg-[#e9edf2] shadow-2xl"
    >
      {/* Draggable Title Bar */}
      <div
        onMouseDown={startDrag}
        className="flex cursor-move items-center justify-between rounded-t-md bg-[#2f4e7a] px-3 py-1.5 text-xs font-semibold text-white"
      >
        <span>
          {mode === 'scientific' ? 'Scientific Calculator (GATE)' : 'Basic Calculator (CAT)'}
        </span>
        <button
          onClick={onClose}
          className="rounded p-0.5 hover:bg-white/20"
          title="Close Calculator"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-2.5">
        {/* Display */}
        <div className="mb-2 rounded border border-slate-400 bg-white px-2.5 py-2 text-right">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span>{memory !== 0 ? `M = ${formatNum(memory)}` : ''}</span>
            <span>{mode === 'scientific' ? angleUnit.toUpperCase() : 'BASIC'}</span>
          </div>
          <div className="overflow-x-auto font-mono-code text-lg font-semibold text-slate-900">
            {display}
          </div>
        </div>

        {/* Memory Row */}
        <div className="mb-1.5 grid grid-cols-5 gap-1 text-[11px] font-semibold">
          <button
            onClick={() => setMemory(0)}
            className="rounded border border-slate-300 bg-slate-200 py-1 hover:bg-slate-300"
          >
            MC
          </button>
          <button
            onClick={() => appendToken(formatNum(memory))}
            className="rounded border border-slate-300 bg-slate-200 py-1 hover:bg-slate-300"
          >
            MR
          </button>
          <button
            onClick={() => setMemory(currentValForMem())}
            className="rounded border border-slate-300 bg-slate-200 py-1 hover:bg-slate-300"
          >
            MS
          </button>
          <button
            onClick={() => setMemory((m) => m + currentValForMem())}
            className="rounded border border-slate-300 bg-slate-200 py-1 hover:bg-slate-300"
          >
            M+
          </button>
          <button
            onClick={() => setMemory((m) => m - currentValForMem())}
            className="rounded border border-slate-300 bg-slate-200 py-1 hover:bg-slate-300"
          >
            M-
          </button>
        </div>

        {/* GATE Scientific Keys */}
        {mode === 'scientific' && (
          <div className="mb-1.5 grid grid-cols-5 gap-1 text-[11px] font-medium">
            <button
              onClick={() => setAngleUnit('deg')}
              className={`rounded border py-1 ${
                angleUnit === 'deg'
                  ? 'border-blue-700 bg-blue-600 text-white'
                  : 'border-slate-300 bg-white'
              }`}
            >
              Deg
            </button>
            <button
              onClick={() => setAngleUnit('rad')}
              className={`rounded border py-1 ${
                angleUnit === 'rad'
                  ? 'border-blue-700 bg-blue-600 text-white'
                  : 'border-slate-300 bg-white'
              }`}
            >
              Rad
            </button>
            <button
              onClick={() => appendToken('sin(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              sin
            </button>
            <button
              onClick={() => appendToken('cos(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              cos
            </button>
            <button
              onClick={() => appendToken('tan(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              tan
            </button>

            <button
              onClick={() => appendToken('asin(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              sin⁻¹
            </button>
            <button
              onClick={() => appendToken('acos(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              cos⁻¹
            </button>
            <button
              onClick={() => appendToken('atan(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              tan⁻¹
            </button>
            <button
              onClick={() => appendToken('log(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              log
            </button>
            <button
              onClick={() => appendToken('ln(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              ln
            </button>

            <button
              onClick={() => appendToken('(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              (
            </button>
            <button
              onClick={() => appendToken(')')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              )
            </button>
            <button
              onClick={() => appendToken('^')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              xʸ
            </button>
            <button
              onClick={() => applyUnaryImmediate((v) => v * v)}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              x²
            </button>
            <button
              onClick={() => appendToken('exp(')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              eˣ
            </button>

            <button
              onClick={() => appendToken('π')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              π
            </button>
            <button
              onClick={() => appendToken('e')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              e
            </button>
            <button
              onClick={() => appendToken('!')}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              n!
            </button>
            <button
              onClick={() => applyUnaryImmediate((v) => Math.pow(10, v))}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              10ˣ
            </button>
            <button
              onClick={() => applyUnaryImmediate((v) => Math.cbrt(v))}
              className="rounded border border-slate-300 bg-white py-1 hover:bg-slate-100"
            >
              ∛x
            </button>
          </div>
        )}

        {/* Standard Arithmetic Pad (both GATE and CAT) */}
        <div className="grid grid-cols-5 gap-1 text-xs font-semibold">
          <button
            onClick={handleBackspace}
            className="rounded border border-red-300 bg-red-100 py-2 text-red-800 hover:bg-red-200"
          >
            ←
          </button>
          <button
            onClick={handleClear}
            className="rounded border border-red-300 bg-red-100 py-2 text-red-800 hover:bg-red-200"
          >
            C
          </button>
          <button
            onClick={() => applyUnaryImmediate((v) => -v)}
            className="rounded border border-slate-300 bg-white py-2 hover:bg-slate-100"
          >
            +/-
          </button>
          <button
            onClick={() => applyUnaryImmediate((v) => Math.sqrt(v))}
            className="rounded border border-slate-300 bg-white py-2 hover:bg-slate-100"
          >
            √
          </button>
          <button
            onClick={() => appendToken('/')}
            className="rounded border border-slate-300 bg-slate-100 py-2 hover:bg-slate-200"
          >
            ÷
          </button>

          {['7', '8', '9'].map((d) => (
            <button
              key={d}
              onClick={() => appendToken(d)}
              className="rounded border border-slate-300 bg-white py-2 hover:bg-slate-100"
            >
              {d}
            </button>
          ))}
          <button
            onClick={() => appendToken('%')}
            className="rounded border border-slate-300 bg-slate-100 py-2 hover:bg-slate-200"
          >
            %
          </button>
          <button
            onClick={() => appendToken('*')}
            className="rounded border border-slate-300 bg-slate-100 py-2 hover:bg-slate-200"
          >
            ×
          </button>

          {['4', '5', '6'].map((d) => (
            <button
              key={d}
              onClick={() => appendToken(d)}
              className="rounded border border-slate-300 bg-white py-2 hover:bg-slate-100"
            >
              {d}
            </button>
          ))}
          <button
            onClick={() => applyUnaryImmediate((v) => 1 / v)}
            className="rounded border border-slate-300 bg-slate-100 py-2 hover:bg-slate-200"
          >
            1/x
          </button>
          <button
            onClick={() => appendToken('-')}
            className="rounded border border-slate-300 bg-slate-100 py-2 hover:bg-slate-200"
          >
            −
          </button>

          {['1', '2', '3'].map((d) => (
            <button
              key={d}
              onClick={() => appendToken(d)}
              className="rounded border border-slate-300 bg-white py-2 hover:bg-slate-100"
            >
              {d}
            </button>
          ))}
          <button
            onClick={handleEquals}
            className="row-span-2 rounded border border-blue-700 bg-[#2e6da4] py-2 text-base font-bold text-white hover:bg-[#245682]"
          >
            =
          </button>
          <button
            onClick={() => appendToken('+')}
            className="rounded border border-slate-300 bg-slate-100 py-2 hover:bg-slate-200"
          >
            +
          </button>

          <button
            onClick={() => appendToken('0')}
            className="col-span-2 rounded border border-slate-300 bg-white py-2 hover:bg-slate-100"
          >
            0
          </button>
          <button
            onClick={() => appendToken('.')}
            className="rounded border border-slate-300 bg-white py-2 hover:bg-slate-100"
          >
            .
          </button>
          <button
            onClick={() => {
              setExpr('');
              setDisplay('0');
            }}
            className="rounded border border-slate-300 bg-slate-100 py-2 text-[11px] hover:bg-slate-200"
          >
            CE
          </button>
        </div>
      </div>
    </div>
  );
};

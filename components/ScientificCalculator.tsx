'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Delete, RotateCcw } from 'lucide-react';
import { evaluateExpression, formatNumber, type AngleMode } from '@/lib/compute';
import { cn } from '@/lib/utils';

interface HistoryEntry {
  expression: string;
  value: string;
  angle: AngleMode;
}

const KEY =
  'flex h-11 select-none items-center justify-center rounded-xl border-2 text-[15px] font-semibold transition-all duration-150 hover:-translate-y-0.5 active:translate-y-0 active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background';

const KEY_FN = `${KEY} border-foreground/15 bg-accent/40 text-accent-foreground shadow-[1px_2px_0_0_hsl(var(--foreground)/0.1)] hover:border-foreground/35`;
const KEY_NUM = `${KEY} border-foreground/15 bg-card text-foreground shadow-[1px_2px_0_0_hsl(var(--foreground)/0.12)] hover:border-foreground/40`;
const KEY_OP = `${KEY} border-foreground/20 bg-secondary text-secondary-foreground shadow-[1px_2px_0_0_hsl(var(--foreground)/0.12)] hover:border-foreground/45`;
const KEY_GO = `${KEY} border-foreground/70 bg-primary text-primary-foreground shadow-[2px_3px_0_0_hsl(var(--foreground)/0.8)] hover:shadow-[3px_4px_0_0_hsl(var(--foreground)/0.8)]`;

const CHIP =
  'rounded-full border-2 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1';

export function ScientificCalculator() {
  const [expression, setExpression] = useState('sqrt(144) + 2π');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [angle, setAngle] = useState<AngleMode>('deg');
  const [second, setSecond] = useState(false);
  const [memory, setMemory] = useState(0);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [justEvaluated, setJustEvaluated] = useState(false);
  const lastValue = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const append = useCallback(
    (text: string) => {
      setError(null);
      setExpression((prev) => {
        const continuesFromResult =
          justEvaluated && lastValue.current !== null && /^[+\-*/^%×÷)!]$/.test(text);
        let base = continuesFromResult
          ? formatNumber(lastValue.current as number)
          : justEvaluated
            ? ''
            : prev;
        if (/^[+\-×÷*/^%]$/.test(text) && /[+\-×÷*/^%]$/.test(base)) {
          base = base.slice(0, -1);
        }
        return base + text;
      });
      if (justEvaluated) {
        setJustEvaluated(false);
        setResult(null);
      }
      inputRef.current?.focus();
    },
    [justEvaluated]
  );

  const compute = useCallback(() => {
    const trimmed = expression.trim();
    if (!trimmed) return;
    try {
      const value = evaluateExpression(trimmed, undefined, { angle });
      const formatted = formatNumber(value);
      setResult(formatted);
      setError(null);
      lastValue.current = value;
      setJustEvaluated(true);
      setHistory((prev) => [{ expression: trimmed, value: formatted, angle }, ...prev].slice(0, 10));
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Could not evaluate that expression.');
    }
  }, [expression, angle]);

  const clearAll = useCallback(() => {
    setExpression('');
    setResult(null);
    setError(null);
    setJustEvaluated(false);
    inputRef.current?.focus();
  }, []);

  const deleteLast = useCallback(() => {
    setError(null);
    setResult(null);
    setJustEvaluated(false);
    setExpression((prev) => prev.slice(0, -1));
    inputRef.current?.focus();
  }, []);

  const toggleSign = useCallback(() => {
    setError(null);
    setResult(null);
    if (justEvaluated && lastValue.current !== null) {
      const value = -lastValue.current;
      lastValue.current = value;
      setExpression(formatNumber(value));
      setJustEvaluated(false);
      return;
    }
    setExpression((prev) => (prev.startsWith('-') ? prev.slice(1) : `-${prev}`));
  }, [justEvaluated]);

  const memoryValue = useCallback((): number => {
    if (lastValue.current !== null) return lastValue.current;
    try {
      return evaluateExpression(expression || '0', undefined, { angle });
    } catch {
      return 0;
    }
  }, [expression, angle]);

  // Physical keyboard support, ignored while typing in any other field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      const key = event.key;
      if (/^[0-9.]$/.test(key)) {
        append(key);
      } else if (key === '+' || key === '-' || key === '^' || key === '%' || key === '(' || key === ')' || key === '!') {
        append(key);
      } else if (key === '*') {
        append('×');
      } else if (key === '/') {
        append('÷');
      } else if (key === 'Enter' || key === '=') {
        event.preventDefault();
        compute();
      } else if (key === 'Backspace') {
        event.preventDefault();
        deleteLast();
      } else if (key === 'Escape') {
        clearAll();
      } else if (key.toLowerCase() === 'p') {
        append('π');
      } else {
        return;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [append, compute, clearAll, deleteLast]);

  const trig = (name: 'sin' | 'cos' | 'tan') => (second ? `a${name}(` : `${name}(`);
  const trigLabel = (name: 'sin' | 'cos' | 'tan') => (second ? `${name}⁻¹` : name);

  return (
    <div className="paper-card tape-top overflow-hidden">
      <div className="border-b-2 border-foreground/10 bg-muted/40 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSecond((s) => !s)}
            aria-pressed={second}
            className={cn(
              CHIP,
              second
                ? 'border-foreground/60 bg-primary text-primary-foreground'
                : 'border-foreground/20 bg-card text-muted-foreground hover:border-foreground/40'
            )}
          >
            2nd
          </button>
          <button
            type="button"
            onClick={() => setAngle((a) => (a === 'deg' ? 'rad' : 'deg'))}
            aria-label={`Angle unit: ${angle === 'deg' ? 'degrees' : 'radians'}. Click to switch.`}
            className={cn(
              CHIP,
              'border-foreground/20 bg-card text-muted-foreground hover:border-foreground/40'
            )}
          >
            {angle === 'deg' ? 'DEG' : 'RAD'}
          </button>

          <span className="mx-1 h-5 w-px bg-foreground/15" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setMemory(0)}
            className={cn(CHIP, 'border-transparent text-muted-foreground hover:bg-card')}
            aria-label="Clear memory"
          >
            MC
          </button>
          <button
            type="button"
            onClick={() => append(formatNumber(memory))}
            className={cn(CHIP, 'border-transparent text-muted-foreground hover:bg-card')}
            aria-label="Recall memory"
          >
            MR
          </button>
          <button
            type="button"
            onClick={() => setMemory((m) => m + memoryValue())}
            className={cn(CHIP, 'border-transparent text-muted-foreground hover:bg-card')}
            aria-label="Add to memory"
          >
            M+
          </button>
          <button
            type="button"
            onClick={() => setMemory((m) => m - memoryValue())}
            className={cn(CHIP, 'border-transparent text-muted-foreground hover:bg-card')}
            aria-label="Subtract from memory"
          >
            M−
          </button>
          {memory !== 0 && (
            <span className="sticker-chip py-0.5 font-mono text-[10px]" title={`Memory: ${formatNumber(memory)}`}>
              M {formatNumber(memory)}
            </span>
          )}

          <button
            type="button"
            onClick={clearAll}
            className={cn(CHIP, 'ml-auto border-transparent text-destructive hover:bg-destructive/10')}
            aria-label="Clear everything"
          >
            AC
          </button>
        </div>
      </div>

      <div className="px-4 pt-4 sm:px-5">
        <div className="ruled-paper rounded-xl border-2 border-foreground/15 bg-background/70 px-3 py-2.5">
          <label htmlFor="calc-expression" className="sr-only">
            Calculator expression
          </label>
          <input
            id="calc-expression"
            ref={inputRef}
            value={expression}
            onChange={(event) => {
              setExpression(event.target.value);
              setError(null);
              setResult(null);
              setJustEvaluated(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                compute();
              } else if (event.key === 'Escape') {
                clearAll();
              }
            }}
            placeholder="0"
            spellCheck={false}
            autoComplete="off"
            inputMode="text"
            className="w-full bg-transparent text-right font-mono text-xl font-medium tracking-tight text-foreground outline-none placeholder:text-muted-foreground/50 sm:text-2xl"
          />
          <div className="mt-1 min-h-[28px] text-right font-mono text-sm">
            {error ? (
              <span className="text-destructive">{error}</span>
            ) : result !== null ? (
              <span className="text-lg font-semibold text-primary">= {result}</span>
            ) : (
              <span className="text-muted-foreground/60">
                {angle === 'deg' ? 'degrees' : 'radians'} · press = or Enter
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5 p-4 sm:gap-2 sm:p-5">
        <button type="button" className={KEY_FN} onClick={() => append(trig('sin'))} aria-label={second ? 'Inverse sine' : 'Sine'}>
          {trigLabel('sin')}
        </button>
        <button type="button" className={KEY_FN} onClick={() => append(trig('cos'))} aria-label={second ? 'Inverse cosine' : 'Cosine'}>
          {trigLabel('cos')}
        </button>
        <button type="button" className={KEY_FN} onClick={() => append(trig('tan'))} aria-label={second ? 'Inverse tangent' : 'Tangent'}>
          {trigLabel('tan')}
        </button>
        <button type="button" className={KEY_FN} onClick={() => append('(')} aria-label="Open bracket">
          (
        </button>
        <button type="button" className={KEY_FN} onClick={() => append(')')} aria-label="Close bracket">
          )
        </button>

        <button type="button" className={KEY_FN} onClick={() => append(second ? 'exp(' : 'ln(')} aria-label={second ? 'e to the power' : 'Natural log'}>
          {second ? 'eˣ' : 'ln'}
        </button>
        <button type="button" className={KEY_FN} onClick={() => append(second ? '10^(' : 'log(')} aria-label={second ? 'Ten to the power' : 'Log base ten'}>
          {second ? '10ˣ' : 'log'}
        </button>
        <button type="button" className={KEY_FN} onClick={() => append(second ? '^2' : 'sqrt(')} aria-label={second ? 'Squared' : 'Square root'}>
          {second ? 'x²' : '√'}
        </button>
        <button type="button" className={KEY_FN} onClick={() => append('^')} aria-label="Power">
          xʸ
        </button>
        <button type="button" className={KEY_FN} onClick={() => append('!')} aria-label="Factorial">
          n!
        </button>

        {['7', '8', '9'].map((digit) => (
          <button key={digit} type="button" className={KEY_NUM} onClick={() => append(digit)}>
            {digit}
          </button>
        ))}
        <button type="button" className={KEY_OP} onClick={() => append('÷')} aria-label="Divide">
          ÷
        </button>
        <button type="button" className={KEY_OP} onClick={deleteLast} aria-label="Delete last character">
          <Delete className="h-4 w-4" />
        </button>

        {['4', '5', '6'].map((digit) => (
          <button key={digit} type="button" className={KEY_NUM} onClick={() => append(digit)}>
            {digit}
          </button>
        ))}
        <button type="button" className={KEY_OP} onClick={() => append('×')} aria-label="Multiply">
          ×
        </button>
        <button type="button" className={KEY_OP} onClick={() => append('π')} aria-label="Pi">
          π
        </button>

        {['1', '2', '3'].map((digit) => (
          <button key={digit} type="button" className={KEY_NUM} onClick={() => append(digit)}>
            {digit}
          </button>
        ))}
        <button type="button" className={KEY_OP} onClick={() => append('-')} aria-label="Minus">
          −
        </button>
        <button type="button" className={KEY_OP} onClick={() => append('e')} aria-label="Euler's number">
          e
        </button>

        <button type="button" className={KEY_NUM} onClick={() => append('0')}>
          0
        </button>
        <button type="button" className={KEY_NUM} onClick={() => append('.')} aria-label="Decimal point">
          .
        </button>
        <button type="button" className={KEY_OP} onClick={toggleSign} aria-label="Change sign">
          ±
        </button>
        <button type="button" className={KEY_OP} onClick={() => append('+')} aria-label="Plus">
          +
        </button>
        <button type="button" className={KEY_GO} onClick={compute} aria-label="Equals">
          =
        </button>
      </div>

      <div className="border-t-2 border-foreground/10 px-4 py-3 sm:px-5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
            This session
          </p>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => setHistory([])}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3 w-3" /> Clear
            </button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Your calculations stay on this device. Nothing is uploaded.
          </p>
        ) : (
          <ul className="max-h-36 space-y-0.5 overflow-y-auto pr-1">
            {history.map((entry, index) => (
              <li key={`${entry.expression}-${index}`}>
                <button
                  type="button"
                  onClick={() => {
                    setExpression(entry.expression);
                    setResult(entry.value);
                    setAngle(entry.angle);
                    setJustEvaluated(true);
                    lastValue.current = Number(entry.value);
                    setError(null);
                  }}
                  className="flex w-full items-baseline justify-between gap-3 rounded-md px-1.5 py-1 text-left font-mono text-[11px] text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  title="Load this calculation"
                >
                  <span className="truncate">{entry.expression}</span>
                  <span className="shrink-0 font-semibold text-foreground/80">= {entry.value}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

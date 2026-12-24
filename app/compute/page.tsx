'use client';

import { useMemo, useState } from 'react';
import { Sigma, Sparkles } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { ScientificCalculator } from '@/components/ScientificCalculator';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { solveForX, formatNumber } from '@/lib/compute';

const EQUATION_EXAMPLES = ['x^2 - 5x + 6 = 0', '2x + 10 = 26', 'x^3 - x = 0'];

const UNIT_GROUPS: Record<string, { label: string; toBase: Record<string, number>; base: string }> = {
  length: {
    label: 'Length',
    base: 'm',
    toBase: { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, yd: 0.9144, ft: 0.3048, in: 0.0254 },
  },
  mass: {
    label: 'Mass',
    base: 'kg',
    toBase: { kg: 1, g: 0.001, lb: 0.45359237, oz: 0.028349523125, t: 1000 },
  },
  time: {
    label: 'Time',
    base: 's',
    toBase: { s: 1, min: 60, h: 3600, day: 86400, week: 604800 },
  },
  data: {
    label: 'Data',
    base: 'MB',
    toBase: { bit: 1 / 8 / 1_000_000, B: 1 / 1_000_000, KB: 0.001, MB: 1, GB: 1000, TB: 1_000_000 },
  },
};

export default function ComputePage() {
  const [equation, setEquation] = useState('x^2 - 5x + 6 = 0');
  const [roots, setRoots] = useState<number[] | null>(null);
  const [eqError, setEqError] = useState<string | null>(null);

  const [unitGroup, setUnitGroup] = useState<keyof typeof UNIT_GROUPS>('length');
  const [fromUnit, setFromUnit] = useState('km');
  const [toUnit, setToUnit] = useState('m');
  const [unitValue, setUnitValue] = useState('5');

  const [pctPart, setPctPart] = useState('15');
  const [pctWhole, setPctWhole] = useState('240');
  const [principal, setPrincipal] = useState('100000');
  const [rate, setRate] = useState('8');
  const [years, setYears] = useState('5');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const group = UNIT_GROUPS[unitGroup];
  const unitResult = useMemo(() => {
    const v = Number(unitValue);
    if (!Number.isFinite(v)) return null;
    const base = v * group.toBase[fromUnit];
    return base / group.toBase[toUnit];
  }, [unitValue, fromUnit, toUnit, group]);

  const pctResult = useMemo(() => {
    const p = Number(pctPart);
    const w = Number(pctWhole);
    if (!Number.isFinite(p) || !Number.isFinite(w) || w === 0) return null;
    return (p / w) * 100;
  }, [pctPart, pctWhole]);

  const interestResult = useMemo(() => {
    const p = Number(principal);
    const r = Number(rate) / 100;
    const t = Number(years);
    if (![p, r, t].every(Number.isFinite)) return null;
    const simple = p * r * t;
    const compound = p * Math.pow(1 + r, t) - p;
    return { simple, compound };
  }, [principal, rate, years]);

  const daysResult = useMemo(() => {
    if (!startDate || !endDate) return null;
    const a = new Date(startDate + 'T00:00:00').getTime();
    const b = new Date(endDate + 'T00:00:00').getTime();
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    return Math.round((b - a) / 86400000);
  }, [startDate, endDate]);

  const runSolve = () => {
    setEqError(null);
    setRoots(null);
    try {
      const found = solveForX(equation);
      setRoots(found);
    } catch (err) {
      setEqError(err instanceof Error ? err.message : 'Could not solve that equation.');
    }
  };

  const unitKeys = Object.keys(group.toBase);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="sticker-chip mb-3 gap-1.5">
              <Sigma className="h-3.5 w-3.5 text-primary" />
              Compute desk
            </span>
            <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Scientific calculator</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              A full keypad with degrees or radians, inverse functions, powers, roots, logs,
              factorial, memory and session history. Type or tap — every calculation runs in
              your browser, and nothing is uploaded.
            </p>
          </div>
          <Badge variant="outline" className="w-fit gap-1 border-primary/30 bg-primary/5 px-3 py-1.5 text-primary">
            <Sparkles className="h-3 w-3" />
            No network calls
          </Badge>
        </div>

        <div className="space-y-6">
          <div className="mx-auto w-full max-w-xl">
            <ScientificCalculator />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Equation solver */}
            <Card>
              <CardContent className="p-5">
                <h2 className="text-base font-semibold">Solve for x</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  One equation, one unknown. Found by scanning + bisection, so it handles quadratics
                  and cubics numerically.
                </p>
                <div className="mt-3 flex gap-2">
                  <Input
                    value={equation}
                    onChange={(e) => setEquation(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && runSolve()}
                    placeholder="x^2 - 5x + 6 = 0"
                    className="font-mono"
                  />
                  <Button onClick={runSolve} className="shrink-0">Solve</Button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {EQUATION_EXAMPLES.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => setEquation(ex)}
                      className="rounded-md border border-border px-2 py-1 font-mono text-xs text-muted-foreground transition-colors hover:bg-muted"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
                {roots !== null && (
                  <p className="mt-3 text-sm">
                    {roots.length > 0 ? (
                      <>Solution: <span className="font-mono font-semibold">x = {roots.map(formatNumber).join(', ')}</span></>
                    ) : (
                      'No real roots found in the search range (−1000 to 1000).'
                    )}
                  </p>
                )}
                {eqError && <p className="mt-3 text-sm text-destructive">{eqError}</p>}
              </CardContent>
            </Card>

            {/* Unit converter */}
            <Card>
              <CardContent className="p-5">
                <h2 className="text-base font-semibold">Unit converter</h2>
                <div className="mt-3 space-y-3">
                  <div>
                    <Label htmlFor="unit-group">Category</Label>
                    <select
                      id="unit-group"
                      value={unitGroup}
                      onChange={(e) => {
                        const g = e.target.value as keyof typeof UNIT_GROUPS;
                        setUnitGroup(g);
                        const keys = Object.keys(UNIT_GROUPS[g].toBase);
                        setFromUnit(keys[0]);
                        setToUnit(keys[1] ?? keys[0]);
                      }}
                      className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"
                    >
                      {Object.entries(UNIT_GROUPS).map(([key, g]) => (
                        <option key={key} value={key}>{g.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <Label htmlFor="unit-value">Value</Label>
                      <Input id="unit-value" inputMode="decimal" value={unitValue} onChange={(e) => setUnitValue(e.target.value)} className="mt-1" />
                    </div>
                    <div>
                      <Label htmlFor="unit-from">From</Label>
                      <select id="unit-from" value={fromUnit} onChange={(e) => setFromUnit(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-2 py-2 text-sm">
                        {unitKeys.map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </div>
                    <div>
                      <Label htmlFor="unit-to">To</Label>
                      <select id="unit-to" value={toUnit} onChange={(e) => setToUnit(e.target.value)} className="mt-1 w-full rounded-md border bg-background px-2 py-2 text-sm">
                        {unitKeys.map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </div>
                  </div>
                  <p className="rounded-lg bg-muted/60 px-3 py-2 font-mono text-sm">
                    {unitValue || '0'} {fromUnit} ={' '}
                    <span className="font-semibold">{unitResult !== null ? formatNumber(unitResult) : '—'} {toUnit}</span>
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Percentage */}
            <Card>
              <CardContent className="p-5">
                <h2 className="text-base font-semibold">Percentage</h2>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div>
                    <Label htmlFor="pct-part">Part</Label>
                    <Input id="pct-part" inputMode="decimal" value={pctPart} onChange={(e) => setPctPart(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="pct-whole">Whole</Label>
                    <Input id="pct-whole" inputMode="decimal" value={pctWhole} onChange={(e) => setPctWhole(e.target.value)} className="mt-1" />
                  </div>
                </div>
                <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 font-mono text-sm">
                  = <span className="font-semibold">{pctResult !== null ? `${formatNumber(pctResult)}%` : '—'}</span>
                </p>
              </CardContent>
            </Card>

            {/* Interest */}
            <Card>
              <CardContent className="p-5">
                <h2 className="text-base font-semibold">Simple & compound interest</h2>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <div>
                    <Label htmlFor="si-p">Principal</Label>
                    <Input id="si-p" inputMode="decimal" value={principal} onChange={(e) => setPrincipal(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="si-r">Rate %/yr</Label>
                    <Input id="si-r" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="si-t">Years</Label>
                    <Input id="si-t" inputMode="decimal" value={years} onChange={(e) => setYears(e.target.value)} className="mt-1" />
                  </div>
                </div>
                <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 font-mono text-sm">
                  Simple interest: <span className="font-semibold">{interestResult ? formatNumber(interestResult.simple) : '—'}</span>
                  <br />
                  Compound interest: <span className="font-semibold">{interestResult ? formatNumber(interestResult.compound) : '—'}</span>
                </p>
              </CardContent>
            </Card>

            {/* Date difference */}
            <Card className="lg:col-span-2">
              <CardContent className="p-5">
                <h2 className="text-base font-semibold">Days between dates</h2>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="d-start">Start date</Label>
                    <Input id="d-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1" />
                  </div>
                  <div>
                    <Label htmlFor="d-end">End date</Label>
                    <Input id="d-end" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1" />
                  </div>
                  <div className="flex items-end">
                    <p className="w-full rounded-lg bg-muted/60 px-3 py-2 font-mono text-sm">
                      {daysResult !== null ? `${daysResult} day${daysResult === 1 ? '' : 's'}` : 'Pick both dates'}
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">Handy for counting down to your exam date.</p>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ChefHat,
  Copy,
  ListTodo,
  Loader2,
  Scale,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { MarkdownAnswer } from '@/components/MarkdownAnswer';
import { cn } from '@/lib/utils';
import { streamRunAiTool, type AiToolKind } from '@/lib/ai-client';
import { useAuth } from '@/components/AuthProvider';
import { useAiPreferences } from '@/lib/ai-preferences';
import { createTask } from '@/lib/task-store';

interface ToolDef {
  kind: AiToolKind;
  name: string;
  blurb: string;
  placeholder: string;
  hasTone?: boolean;
  hasSpiciness?: boolean;
}

const TOOLS: ToolDef[] = [
  {
    kind: 'magic-todo',
    name: 'Magic To-Do',
    blurb: 'Break a big, daunting task into small steps',
    placeholder: 'e.g. Write my chemistry assignment on acids and bases by Friday',
    hasSpiciness: true,
  },
  {
    kind: 'compiler',
    name: 'Compiler',
    blurb: 'Turn a messy brain dump into an organised task list',
    placeholder: 'Type everything on your mind, in any order…',
  },
  {
    kind: 'professor',
    name: 'Professor',
    blurb: 'Explain anything simply, with an example',
    placeholder: 'e.g. Why is the sky blue? / What is recursion?',
  },
  {
    kind: 'formalizer',
    name: 'Formalizer',
    blurb: 'Rewrite your text in a better tone',
    placeholder: 'Paste the message or email you want rewritten…',
    hasTone: true,
  },
  {
    kind: 'judge',
    name: 'Judge',
    blurb: 'Read how your message actually sounds to others',
    placeholder: 'Paste a message and get an honest tone check…',
  },
  {
    kind: 'estimator',
    name: 'Estimator',
    blurb: 'How long will this really take?',
    placeholder: 'e.g. Revise the full physics syllabus before Sunday',
    hasSpiciness: true,
  },
  {
    kind: 'consultant',
    name: 'Consultant',
    blurb: 'Weigh options and get a direct recommendation',
    placeholder: 'e.g. I can study 2 hours daily or 6 hours on weekends. Which is better for my exam in 30 days?',
  },
  {
    kind: 'chef',
    name: 'Chef',
    blurb: 'Recipes from whatever ingredients you have',
    placeholder: 'e.g. rice, eggs, onions, tomatoes, soy sauce, spinach',
  },
];

const TONES = ['professional', 'polite', 'friendly', 'casual', 'assertive', 'simple English', 'exam-formal'];

export default function ToolsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { prefs } = useAiPreferences(user?.id);
  const [active, setActive] = useState<ToolDef>(TOOLS[0]);
  const [input, setInput] = useState('');
  const [tone, setTone] = useState(TONES[0]);
  const [spiciness, setSpiciness] = useState(3);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [addingTasks, setAddingTasks] = useState(false);

  const checklistItems = result
    ? result
        .split('\n')
        .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\*\*/g, '').trim())
        .filter((line) => line.length > 2 && line.length <= 200)
        .slice(0, 20)
    : [];

  const canSendToTodo =
    (active.kind === 'magic-todo' || active.kind === 'compiler') && checklistItems.length >= 2;

  const handleRun = async () => {
    if (!input.trim() || loading) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    setResult(null);
    try {
      let streamed = '';
      const finalText = await streamRunAiTool(
        active.kind,
        input.trim(),
        {
          tone: active.hasTone ? tone : undefined,
          spiciness: active.hasSpiciness ? spiciness : undefined,
          language: prefs.responseLanguage,
        },
        (delta) => {
          streamed += delta;
          setResult(streamed);
        }
      );
      setResult(finalText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The tool failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const copyResult = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setNotice('Copied to clipboard.');
    } catch {
      setNotice('Copy was blocked by the browser.');
    }
  };

  const addStepsToTodo = async () => {
    if (addingTasks || checklistItems.length < 2) return;
    setAddingTasks(true);
    setError(null);
    let added = 0;
    try {
      for (const title of checklistItems) {
        const created = await createTask({ title, priority: 'medium' });
        if (created.task) added += 1;
      }
      setNotice(
        added > 0
          ? `${added} step${added === 1 ? '' : 's'} added to your To-Do list.`
          : 'Could not add the steps. Try again.'
      );
    } catch {
      setNotice('Could not add the steps. Try again.');
    } finally {
      setAddingTasks(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-bold tracking-tight">Tools Studio</h1>
          <Badge variant="outline" className="gap-1 border-primary/30 bg-primary/5 text-primary">
            <Wand2 className="h-3 w-3" />
            Small tools, big relief
          </Badge>
        </div>
        <p className="mb-6 max-w-3xl text-muted-foreground">
          A Goblin-style collection of tiny AI helpers, built into ExamMind: break down tasks,
          fix a message tone, estimate time, organise a brain dump, understand anything, decide
          between options, or cook from what is in the fridge. Each tool uses your signed-in AI
          allowance and works on the text you provide.
        </p>

        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          <aside className="grid content-start gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {TOOLS.map((tool) => (
              <button
                key={tool.kind}
                type="button"
                onClick={() => {
                  setActive(tool);
                  setResult(null);
                  setError(null);
                  setNotice(null);
                }}
                className={cn(
                  'rounded-xl border p-3 text-left transition-colors',
                  active.kind === tool.kind
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-card hover:border-primary/40'
                )}
              >
                <span className="flex items-center gap-2 text-sm font-semibold">
                  {tool.kind === 'chef' ? (
                    <ChefHat className="h-4 w-4 text-primary" />
                  ) : tool.kind === 'judge' || tool.kind === 'consultant' ? (
                    <Scale className="h-4 w-4 text-primary" />
                  ) : tool.kind === 'magic-todo' || tool.kind === 'compiler' ? (
                    <ListTodo className="h-4 w-4 text-primary" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-primary" />
                  )}
                  {tool.name}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{tool.blurb}</span>
              </button>
            ))}
          </aside>

          <section>
            <Card>
              <CardContent className="p-5 sm:p-6">
                <h2 className="text-lg font-semibold">{active.name}</h2>
                <p className="mt-0.5 text-sm text-muted-foreground">{active.blurb}</p>

                <div className="mt-4 space-y-2">
                  <Label htmlFor="tool-input">Your text</Label>
                  <textarea
                    id="tool-input"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={active.placeholder}
                    rows={5}
                    maxLength={6000}
                    className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <p className="text-right text-[11px] text-muted-foreground">{input.length}/6000</p>
                </div>

                <div className="mt-2 flex flex-wrap items-end gap-4">
                  {active.hasTone && (
                    <div className="space-y-1.5">
                      <Label htmlFor="tool-tone">Tone</Label>
                      <select
                        id="tool-tone"
                        value={tone}
                        onChange={(e) => setTone(e.target.value)}
                        className="rounded-md border bg-background px-3 py-2 text-sm"
                      >
                        {TONES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {active.hasSpiciness && (
                    <div className="space-y-1.5">
                      <Label htmlFor="tool-spice">Spiciness: {spiciness}/5</Label>
                      <input
                        id="tool-spice"
                        type="range"
                        min={1}
                        max={5}
                        value={spiciness}
                        onChange={(e) => setSpiciness(Number(e.target.value))}
                        className="w-40 accent-primary"
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Higher = more detailed breakdown / more obstacles factored in
                      </p>
                    </div>
                  )}
                  <Button onClick={() => void handleRun()} disabled={loading || input.trim().length < 2} className="gap-2">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    {loading ? 'Working…' : `Run ${active.name}`}
                  </Button>
                </div>

                {error && (
                  <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
                {notice && (
                  <div className="mt-4 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
                    {notice}
                  </div>
                )}

                {result && (
                  <div className="mt-5 border-t border-border pt-5">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                        Result
                      </h3>
                      <div className="ml-auto flex gap-2">
                        {canSendToTodo && (
                          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void addStepsToTodo()} disabled={addingTasks}>
                            {addingTasks ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListTodo className="h-3.5 w-3.5" />}
                            Add steps to To-Do
                          </Button>
                        )}
                        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void copyResult()}>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </Button>
                      </div>
                    </div>
                    <MarkdownAnswer content={result} />
                    {canSendToTodo && (
                      <p className="mt-3 text-xs text-muted-foreground">
                        The checklist above can go straight into your{' '}
                        <button type="button" className="font-medium text-primary hover:underline" onClick={() => router.push('/tasks')}>
                          Study To-Do list
                        </button>
                        .
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}

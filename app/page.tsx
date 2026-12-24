import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  FileQuestion,
  Languages,
  MessageSquare,
  ScanText,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { BrandSplash } from '@/components/BrandSplash';
import { PixelSticker, type PixelArtName } from '@/components/PixelSticker';
import { DeskBuddy } from '@/components/DeskBuddy';
import { DeskCoin } from '@/components/DeskCoin';
import { STICKY_TONES, StickyNote, type StickyTilt, type StickyTone } from '@/components/StickyNote';
import { Button } from '@/components/ui/button';

const folders: {
  href: string;
  label: string;
  note: string;
  art: PixelArtName;
  tilt: string;
}[] = [
  { href: '/documents', label: 'Materials', note: 'PDFs, scans, class notes', art: 'folder', tilt: '-rotate-1' },
  { href: '/chat', label: 'Ask AI', note: 'answers with page numbers', art: 'brain', tilt: 'rotate-1' },
  { href: '/calendar', label: 'Exam day', note: 'countdown + reminders', art: 'star', tilt: '-rotate-1' },
  { href: '/compute', label: 'Calculator', note: 'scientific keypad', art: 'pencil', tilt: 'rotate-1' },
];

const features: { icon: typeof ShieldCheck; art: PixelArtName; title: string; body: string }[] = [
  {
    icon: ShieldCheck,
    art: 'book',
    title: 'Page numbers, not guesses',
    body: 'Every answer carries the page it came from in your own PDF. If the page is not there, the claim is not there either.',
  },
  {
    icon: Target,
    art: 'heart',
    title: 'Strict PDF or Study mode',
    body: 'Stay inside your syllabus when it matters. Switch to Study mode when you want outside context, clearly marked as extra.',
  },
  {
    icon: FileQuestion,
    art: 'star',
    title: 'Practice that fits the paper',
    body: 'Generate MCQs, flashcards and full mock tests from your material, then check answers against the source.',
  },
  {
    icon: ScanText,
    art: 'pencil',
    title: 'Scans and big files welcome',
    body: 'Textbook scans go through OCR, tables keep their structure, and uploads up to 2 GB are supported.',
  },
  {
    icon: CalendarDays,
    art: 'coin',
    title: 'A calendar that counts down',
    body: 'See the exam weekday and date, a live countdown, month view, task-due dots, reminders and one-click Google Calendar or .ics export.',
  },
  {
    icon: Languages,
    art: 'cat',
    title: 'A tutor that sounds like you',
    body: 'Pick a name, face, voice and personality. The AI answers in your chosen language and the voice follows the avatar you pick.',
  },
];

const steps: { number: string; title: string; body: string; tone: StickyTone; tilt: StickyTilt }[] = [
  {
    number: '01',
    title: 'Drop your material on the desk',
    body: 'Upload a PDF, a scanned chapter or your own notes. Text, tables and page positions are indexed so answers can point back to them.',
    tone: 'yellow',
    tilt: 'left',
  },
  {
    number: '02',
    title: 'Ask, practise, or sit a mock',
    body: 'Ask a question in plain language, generate MCQs and flashcards, or take a timed mock test built from the same material.',
    tone: 'pink',
    tilt: 'none',
  },
  {
    number: '03',
    title: 'Check the page before you trust it',
    body: 'Open the citation, read the exact passage, and revise only what your exam actually covers. No source, no claim.',
    tone: 'mint',
    tilt: 'right',
  },
];

const stats = [
  { label: 'answers grounded in your files', value: 'PDF-first' },
  { label: 'exam formats', value: 'MCQ + written' },
  { label: 'citations from your pages', value: 'Page nos.' },
  { label: 'interface languages', value: '11' },
];

const deskItems: {
  art: PixelArtName;
  title: string;
  note: string;
  noteTone: StickyTone;
  iconTone: string;
}[] = [
  {
    art: 'notebook',
    title: 'Ruled notebooks',
    note: 'Clean answer cards and notes that feel like your own ruled pages — with the page number always attached.',
    noteTone: 'yellow',
    iconTone: 'bg-primary/15 text-primary',
  },
  {
    art: 'clock',
    title: 'Exam-hall clock',
    note: 'Timed mock tests and a focus timer that keeps counting honestly while you revise.',
    noteTone: 'pink',
    iconTone: 'bg-warning/20 text-warning',
  },
  {
    art: 'student',
    title: 'Built for students',
    note: 'Two, four and eight-mark answer formats, written practice, MCQs and a countdown to exam day.',
    noteTone: 'mint',
    iconTone: 'bg-success/15 text-success',
  },
  {
    art: 'pencil',
    title: 'Stationery-level detail',
    note: 'Pencil, ruler and sticky-note cues across the desk so revision feels familiar, not corporate.',
    noteTone: 'blue',
    iconTone: 'bg-chart-5/15 text-chart-5',
  },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-background">
      <BrandSplash />
      <Navbar />

      {/* Hero — a desk with a note pinned to it */}
      <section className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -left-24 top-10 h-72 w-72 rounded-full bg-primary/10 blur-3xl" />
          <div className="absolute right-0 top-32 h-80 w-80 rounded-full bg-accent/35 blur-3xl" />
        </div>

        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16 lg:px-8 lg:pb-28 lg:pt-20">
          <div>
            <span className="sticker-chip mb-5 gap-1.5 px-3 py-1.5 text-[12px]">
              <PixelSticker art="notebook" size={16} />
              Your exam desk, but smarter
            </span>

            <h1 className="animate-slide-up text-balance font-display text-4xl leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              Turn messy notes into{' '}
              <span className="hand-underline text-primary">exam-ready</span> answers.
            </h1>

            <p className="mt-6 max-w-xl text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
              Upload your PDFs and notes. Ask in plain language, practise with MCQs and
              flashcards, and count down to exam day — with every answer traced back to the
              page it came from.
            </p>

            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/signup">
                <Button size="lg" className="w-full gap-2 sm:w-auto">
                  Start studying
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="#how">
                <Button size="lg" variant="outline" className="w-full gap-2 sm:w-auto">
                  <BookOpen className="h-4 w-4" />
                  See how it works
                </Button>
              </Link>
            </div>

            <p className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                School, college and competitive exams
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                Strict PDF mode available
              </span>
            </p>
          </div>

          {/* Pinned example note */}
          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div aria-hidden="true" className="absolute -left-5 top-8 hidden rotate-[-10deg] sm:block">
              <PixelSticker art="student" size={38} />
            </div>
            <div aria-hidden="true" className="absolute -right-2 -top-5 hidden rotate-12 md:block">
              <PixelSticker art="clock" size={32} />
            </div>

            <div className="paper-card tape-top notebook-lines animate-slide-up rotate-[1.5deg] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 font-hand text-xl leading-none">
                  <PixelSticker art="notebook" size={20} />
                  Ask AI · DBMS
                </p>
                <span className="sticker-chip py-0.5 text-[10px] uppercase tracking-wide">example</span>
              </div>

              <p className="mt-4 text-sm font-semibold">
                “Explain normalization with a short example.”
              </p>

              <div className="mt-3 rounded-xl border-2 border-dashed border-foreground/15 bg-muted/40 p-3">
                <p className="text-[13px] leading-relaxed text-foreground/85">
                  Start with the definition, show a small table splitting repeated columns into
                  separate relations, then close with the two-mark summary.
                </p>
                <p className="mt-2.5 flex items-center gap-1.5 font-mono text-[10px] leading-tight text-muted-foreground">
                  <PixelSticker art="book" size={13} />
                  your-file.pdf · page number attached from your file
                </p>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-1.5 text-center text-[10px] font-semibold">
                <span className="rounded-lg border-2 border-foreground/10 bg-card px-1 py-1.5">1–2 marks</span>
                <span className="rounded-lg border-2 border-foreground/10 bg-card px-1 py-1.5">3–5 marks</span>
                <span className="rounded-lg border-2 border-foreground/10 bg-card px-1 py-1.5">6–10 marks</span>
              </div>

              <p className="mt-4 -rotate-2 font-hand text-lg leading-tight text-primary">
                if it&apos;s not in your PDF, we say so.
              </p>
            </div>

            <DeskBuddy className="absolute -bottom-10 -right-4 z-10" />
            <DeskCoin className="absolute -left-3 bottom-8 z-10 hidden sm:block" />

            <div aria-hidden="true" className="pointer-events-none absolute -bottom-12 left-10 hidden -rotate-6 items-center gap-1 sm:flex">
              <svg width="46" height="26" viewBox="0 0 46 26" fill="none" className="text-foreground/40">
                <path d="M2 3c10 0 18 5 22 15m0 0-6-3m6 3 4-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="font-hand text-base text-muted-foreground">page 42, somewhere</span>
            </div>
          </div>
        </div>

        {/* Small honest stat notes */}
        <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {stats.map((stat, index) => (
              <StickyNote
                key={stat.label}
                tone={STICKY_TONES[index % 4]}
                tilt={index % 2 === 0 ? 'left' : 'right'}
                pin
                className="px-3 pb-4 pt-6 text-center"
              >
                <p className="font-display text-lg font-semibold leading-tight">{stat.value}</p>
                <p className="sticky-muted mt-0.5 text-[11px] leading-tight">{stat.label}</p>
              </StickyNote>
            ))}
          </div>
        </div>
      </section>

      {/* Desktop folders */}
      <section id="desk" className="border-y-2 border-foreground/10 bg-muted/25">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="sticker-chip mb-4">
              <PixelSticker art="ruler" size={14} />
              on your desk
            </span>
            <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
              Four corners of your exam desk.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Everything opens from the same desk: your material, the AI, the exam countdown
              and the calculator you actually need during revision.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {folders.map((folder) => (
              <Link key={folder.href} href={folder.href} className="group block">
                <div className={`relative ${folder.tilt} transition-transform duration-200 group-hover:rotate-0 group-hover:-translate-y-1`}>
                  <span aria-hidden="true" className="absolute -top-2 left-4 h-4 w-24 rounded-t-md border-2 border-b-0 border-foreground/15 bg-secondary" />
                  <div className="paper-card relative px-4 pb-4 pt-6">
                    <div className="flex items-start justify-between gap-2">
                      <PixelSticker art={folder.art} size={34} />
                      <ArrowRight className="h-4 w-4 -rotate-45 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </div>
                    <p className="mt-3 font-display text-lg font-semibold leading-tight">{folder.label}</p>
                    <p className="mt-1 text-xs leading-snug text-muted-foreground">{folder.note}</p>
                    <p className="mt-3 font-hand text-base leading-none text-primary">open folder</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Exam desk props — notebook, clock, student, stationery */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="sticker-chip mb-4">
            <PixelSticker art="pencil" size={14} />
            exam season, familiar tools
          </span>
          <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
            A study desk that looks like yours.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Ruled notebook pages, a ticking exam clock, a student avatar and stationery cues
            keep the app feeling like revision — because that is what it is for.
          </p>
        </div>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {deskItems.map((item, index) => (
            <StickyNote
              key={item.title}
              tone={item.noteTone}
              tilt={index % 2 === 0 ? 'left' : 'right'}
              pin
              className="p-5 pt-6"
            >
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl border-2 border-[hsl(var(--note-ink)/0.14)] ${item.iconTone}`}>
                <PixelSticker art={item.art} size={28} />
              </div>
              <h3 className="mt-4 font-display text-lg font-semibold leading-tight">{item.title}</h3>
              <p className="sticky-muted mt-2 text-sm leading-relaxed">{item.note}</p>
            </StickyNote>
          ))}
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="sticker-chip mb-4">what&apos;s inside</span>
          <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
            Built around one rule: no source, no claim.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
            ExamMind is not a chatbot bolted onto a PDF viewer. Retrieval, page citations and
            exam formats are the product.
          </p>
        </div>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <div
                key={feature.title}
                className="paper-card card-lift p-5"
                style={{ transform: `rotate(${index % 3 === 0 ? '-0.7deg' : index % 3 === 1 ? '0.6deg' : '0deg'})` }}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl border-2 border-foreground/10 bg-accent/40">
                    <Icon className="h-5 w-5 text-accent-foreground" />
                  </span>
                  <PixelSticker art={feature.art} size={26} />
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold leading-tight">{feature.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-y-2 border-foreground/10 bg-muted/25">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <span className="sticker-chip mb-4">three steps</span>
            <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
              From upload to “I know this one.”
            </h2>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {steps.map((step) => (
              <StickyNote key={step.number} tone={step.tone} tilt={step.tilt} pin className="p-5 pt-6">
                <div className="flex items-center gap-3">
                  <span className="font-hand text-4xl leading-none text-primary">{step.number}</span>
                  <span className="h-px flex-1 bg-[hsl(var(--note-ink)/0.18)]" />
                </div>
                <h3 className="mt-3 font-display text-lg font-semibold leading-tight">{step.title}</h3>
                <p className="sticky-muted mt-2 text-sm leading-relaxed">{step.body}</p>
              </StickyNote>
            ))}
          </div>
        </div>
      </section>

      {/* Knowledge modes */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <span className="sticker-chip mb-4">you choose the source</span>
            <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
              Stay inside the syllabus, or look outside it.
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
              Some exams reward exactly what the textbook says. Others want the wider picture.
              Flip the mode instead of guessing what the AI used.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <StickyNote tone="mint" tilt="left" pin className="p-5 pt-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[hsl(var(--note-ink)/0.14)] bg-[hsl(0_0%_100%/0.35)]">
                <ShieldCheck className="h-5 w-5 text-success" />
              </span>
              <h3 className="mt-3 font-display text-lg font-semibold">Strict PDF mode</h3>
              <p className="sticky-muted mt-1.5 text-sm leading-relaxed">
                Answers only from your uploaded material. If it is not in the PDF, you get
                “Not found in your material” — not a confident invention.
              </p>
              <p className="mt-3 font-hand text-base text-success">recommended for exams</p>
            </StickyNote>

            <StickyNote tone="yellow" tilt="right" pin className="p-5 pt-6">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border-2 border-[hsl(var(--note-ink)/0.14)] bg-[hsl(0_0%_100%/0.35)]">
                <Sparkles className="h-5 w-5 text-primary" />
              </span>
              <h3 className="mt-3 font-display text-lg font-semibold">Study mode</h3>
              <p className="sticky-muted mt-1.5 text-sm leading-relaxed">
                Starts from your material, then adds outside context when it helps. Extra
                knowledge is clearly marked so you always know which is which.
              </p>
              <p className="mt-3 font-hand text-base text-primary">for deeper understanding</p>
            </StickyNote>
          </div>
        </div>
      </section>

      {/* Anti-hallucination */}
      <section className="border-y-2 border-foreground/10 bg-muted/25">
        <div className="mx-auto max-w-4xl px-4 py-20 text-center sm:px-6 lg:px-8">
          <span className="sticker-chip mb-5">
            <MessageSquare className="h-3.5 w-3.5 text-primary" />
            the honest answer
          </span>
          <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
            “This information was not found in your uploaded material.”
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            That sentence is a feature. ExamMind checks retrieved evidence before it answers,
            validates page citations against real metadata, and refuses to invent a source when
            the passage is missing.
          </p>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {[
              { icon: ShieldCheck, title: 'Evidence first', body: 'Retrieve and rerank before generating a word.' },
              { icon: CheckCircle2, title: 'Claims checked', body: 'Every claim is compared with the retrieved passage.' },
              { icon: BookOpen, title: 'Real page numbers', body: 'Citations come from file metadata, never the model.' },
            ].map((item, index) => {
              const Icon = item.icon;
              const noteTones: StickyTone[] = ['blue', 'yellow', 'mint'];
              const noteTilts: StickyTilt[] = ['left', 'none', 'right'];
              return (
                <StickyNote
                  key={item.title}
                  tone={noteTones[index % noteTones.length]}
                  tilt={noteTilts[index % noteTilts.length]}
                  pin
                  className="px-4 pb-4 pt-6"
                >
                  <Icon className="mx-auto h-6 w-6 text-success" />
                  <p className="mt-2 font-display text-sm font-semibold">{item.title}</p>
                  <p className="sticky-muted mt-1 text-xs leading-snug">{item.body}</p>
                </StickyNote>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-5xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="paper-card tape-top relative overflow-hidden bg-card p-8 text-center sm:p-12">
          <div aria-hidden="true" className="absolute -left-8 -top-8 h-32 w-32 rounded-full bg-primary/10 blur-2xl" />
          <div aria-hidden="true" className="absolute -bottom-10 right-0 h-36 w-36 rounded-full bg-accent/60 blur-2xl" />

          <div className="relative">
            <div className="mx-auto mb-4 flex w-fit -rotate-3 items-center gap-2 rounded-xl border-2 border-foreground/15 bg-card px-3 py-1.5 shadow-[2px_2px_0_0_hsl(var(--foreground)/0.1)]">
              <PixelSticker art="cat" size={22} />
              <span className="font-hand text-base">pull up a chair</span>
            </div>

            <h2 className="font-display text-3xl tracking-tight sm:text-4xl">
              Your next exam starts with one upload.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Bring the notes you already have. Ask the question you are embarrassed to ask.
              Check the page. Then close the laptop and get some sleep.
            </p>

            <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/signup">
                <Button size="lg" className="w-full gap-2 sm:w-auto">
                  Create your desk
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/signin">
                <Button size="lg" variant="outline" className="w-full gap-2 sm:w-auto">
                  <Sparkles className="h-4 w-4" />
                  Sign in
                </Button>
              </Link>
            </div>

            <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <PixelSticker art="heart" size={14} />
              Built for school, college and competitive-exam revision
            </p>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}

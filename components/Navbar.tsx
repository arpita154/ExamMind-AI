'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  GraduationCap,
  MessageSquare,
  LayoutDashboard,
  Sparkles,
  FileQuestion,
  Layers,
  ClipboardCheck,
  Map,
  PenLine,
  Calculator,
  Library,
  Code2,
  BarChart3,
  Menu,
  X,
  BookOpen,
  FolderOpen,
  NotebookPen,
  Users,
  LogOut,
  User as UserIcon,
  KeyRound,
  ListTodo,
  Brain,
  Wrench,
  Video,
  Sigma,
  PlayCircle,
  SlidersHorizontal,
  ChevronDown,
  Lightbulb,
  CalendarDays,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ExamMindLogo } from '@/components/ExamMindLogo';
import { useAuth } from '@/components/AuthProvider';
import { useEffect, useState } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  description?: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const primaryItems: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/documents', label: 'Materials', icon: FolderOpen },
  { href: '/chat', label: 'Ask AI', icon: MessageSquare },
  { href: '/learn', label: 'Learn', icon: Brain },
];

const navGroups: NavGroup[] = [
  {
    label: 'Study',
    items: [
      { href: '/calendar', label: 'Exam Calendar', icon: CalendarDays, description: 'Exam day, countdown, and reminders' },
      { href: '/topic-map', label: 'Topic Map', icon: Map, description: 'See how your syllabus connects' },
      { href: '/notebooks', label: 'Notebooks', icon: NotebookPen, description: 'Your own study notebooks' },
      { href: '/smart-notes', label: 'Smart Notes', icon: Lightbulb, description: 'Turn material into notes' },
      { href: '/study-plan', label: 'Study Plan', icon: BookOpen, description: 'A schedule that fits your exam' },
      { href: '/formula-bank', label: 'Formula Bank', icon: Calculator, description: 'Every formula in one place' },
    ],
  },
  {
    label: 'Practice',
    items: [
      { href: '/mcq', label: 'MCQs', icon: FileQuestion, description: 'Practice questions from your material' },
      { href: '/mock-test', label: 'Mock Test', icon: ClipboardCheck, description: 'Timed full-length tests' },
      { href: '/flashcards', label: 'Flashcards', icon: Layers, description: 'Spaced repetition that works' },
      { href: '/written-exam', label: 'Written Exam', icon: PenLine, description: 'Long-answer practice and feedback' },
      { href: '/dsa', label: 'DSA', icon: Code2, description: 'Code, run, and get unstuck' },
      { href: '/pyq-analysis', label: 'PYQ Analysis', icon: FileQuestion, description: 'What actually gets asked' },
      { href: '/performance', label: 'Performance', icon: BarChart3, description: 'Track real progress' },
    ],
  },
  {
    label: 'More',
    items: [
      { href: '/community', label: 'Community', icon: Users, description: 'Study groups and challenges' },
      { href: '/classes', label: 'Classes', icon: GraduationCap, description: 'Teach or join a class' },
      { href: '/tools', label: 'Tools', icon: Wrench, description: 'Summaries, plans, and more' },
      { href: '/compute', label: 'Compute', icon: Sigma, description: 'Math and science workspace' },
      { href: '/scholar', label: 'Scholar', icon: GraduationCap, description: 'Find real papers and sources' },
      { href: '/videos', label: 'Watch', icon: PlayCircle, description: 'Learn from video, in-app' },
      { href: '/meet', label: 'Meet', icon: Video, description: 'Study together in a call' },
      { href: '/tutor', label: 'Tutor', icon: Sparkles, description: 'Your AI tutor, one to one' },
      { href: '/library', label: 'E-Library', icon: Library, description: 'Curated free resources' },
      { href: '/tasks', label: 'To-Do', icon: ListTodo, description: 'Everything due, in order' },
    ],
  },
];

const accountItems: NavItem[] = [
  { href: '/settings', label: 'Customise', icon: SlidersHorizontal },
  { href: '/exam-profile', label: 'Exam Profile', icon: UserIcon },
  { href: '/reset-password', label: 'Password', icon: KeyRound },
];

function isActivePath(pathname: string, href: string): boolean {
  return href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(href);
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);

  // Track in-app page history so the corner Back button always works, even
  // when a protected page was opened directly in a new tab.
  useEffect(() => {
    const noBackPages = ['/', '/dashboard', '/signin', '/signup'];
    if (!user || noBackPages.includes(pathname)) {
      setCanGoBack(false);
      return;
    }
    try {
      const last = sessionStorage.getItem('exammind.lastPath');
      let stack: string[] = JSON.parse(sessionStorage.getItem('exammind.pathStack') || '[]');
      if (!Array.isArray(stack)) stack = [];
      if (last && last !== pathname) {
        stack = [...stack, last].slice(-30);
        sessionStorage.setItem('exammind.pathStack', JSON.stringify(stack));
      }
      sessionStorage.setItem('exammind.lastPath', pathname);
      setCanGoBack(true);
    } catch {
      setCanGoBack(true);
    }
  }, [pathname, user]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const handleBack = () => {
    try {
      const stack: string[] = JSON.parse(sessionStorage.getItem('exammind.pathStack') || '[]');
      const prev = Array.isArray(stack) ? stack.pop() : undefined;
      sessionStorage.setItem('exammind.pathStack', JSON.stringify(stack));
      if (prev) {
        sessionStorage.setItem('exammind.lastPath', prev);
        router.push(prev);
        return;
      }
    } catch {
      // fall through to history navigation
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/dashboard');
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.push('/');
  };

  const isAuthPage = pathname === '/signin' || pathname === '/signup';
  if (isAuthPage) return null;

  return (
    <header className="sticky top-0 z-50 w-full border-b-2 border-foreground/10 bg-background/90 backdrop-blur-xl supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-1">
          {canGoBack && (
            <Button
              variant="ghost"
              size="icon"
              onClick={handleBack}
              aria-label="Go back"
              title="Go back"
              className="hidden h-9 w-9 shrink-0 sm:inline-flex"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <Link
            href="/"
            className="group flex shrink-0 items-center gap-2.5 rounded-lg transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ExamMindLogo size="sm" />
          </Link>
        </div>

        {user && (
          <nav className="hidden items-center gap-0.5 min-[960px]:flex">
            {primaryItems.map((item) => {
              const Icon = item.icon;
              const active = isActivePath(pathname, item.href);
              return (
                <Link key={item.href} href={item.href}>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn(
                      'h-9 gap-1.5 px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground',
                      active && 'bg-accent/70 text-accent-foreground shadow-[inset_0_-2px_0_0_hsl(var(--primary))]'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Button>
                </Link>
              );
            })}

            {navGroups.map((group) => {
              const active = group.items.some((item) => isActivePath(pathname, item.href));
              return (
                <DropdownMenu key={group.label}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className={cn(
                        'h-9 gap-1 px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground data-[state=open]:bg-secondary data-[state=open]:text-foreground',
                        active && 'bg-accent/70 text-accent-foreground shadow-[inset_0_-2px_0_0_hsl(var(--primary))]'
                      )}
                    >
                      {group.label}
                      <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-72 p-2">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <DropdownMenuItem key={item.href} asChild className="cursor-pointer rounded-lg p-2.5">
                          <Link href={item.href} className="flex items-start gap-3">
                            <span
                              className={cn(
                                'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground',
                                isActivePath(pathname, item.href) && 'bg-primary/10 text-primary'
                              )}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-medium">{item.label}</span>
                              {item.description && (
                                <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                                  {item.description}
                                </span>
                              )}
                            </span>
                          </Link>
                        </DropdownMenuItem>
                      );
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            })}
          </nav>
        )}

        <div className="flex items-center gap-1.5">
          <ThemeToggle />

          {user ? (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="hidden h-9 gap-1.5 px-2.5 text-[13px] min-[960px]:flex"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">
                      <UserIcon className="h-3.5 w-3.5" />
                    </span>
                    <span className="hidden xl:inline">Account</span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                    Your account
                  </DropdownMenuLabel>
                  {accountItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <DropdownMenuItem key={item.href} asChild>
                        <Link href={item.href} className="cursor-pointer">
                          <Icon className="mr-2 h-4 w-4" />
                          {item.label}
                        </Link>
                      </DropdownMenuItem>
                    );
                  })}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="cursor-pointer text-destructive focus:text-destructive"
                    onSelect={() => void handleSignOut()}
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    Sign out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 min-[960px]:hidden"
                onClick={() => setMobileOpen((open) => !open)}
                aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              >
                {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </Button>
            </>
          ) : (
            <>
              <Link href="/signin" className="hidden min-[960px]:block">
                <Button variant="ghost" size="sm">Sign In</Button>
              </Link>
              <Link href="/signup" className="hidden min-[960px]:block">
                <Button size="sm" className="shadow-sm shadow-primary/20">Get started</Button>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 min-[960px]:hidden"
                onClick={() => setMobileOpen((open) => !open)}
                aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
              >
                {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </Button>
            </>
          )}
        </div>
      </div>

      {mobileOpen && (
        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-background min-[960px]:hidden">
          {user ? (
            <div className="space-y-4 p-4">
              <div className="grid grid-cols-2 gap-1.5">
                {primaryItems.map((item) => {
                  const Icon = item.icon;
                  const active = isActivePath(pathname, item.href);
                  return (
                    <Link key={item.href} href={item.href}>
                      <div
                        className={cn(
                          'flex items-center gap-2 rounded-xl border border-border/60 px-3 py-2.5 text-sm font-medium',
                          active ? 'border-primary/30 bg-primary/10 text-primary' : 'bg-card'
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </div>
                    </Link>
                  );
                })}
              </div>
              {navGroups.map((group) => (
                <div key={group.label}>
                  <p className="mb-1.5 px-1 font-hand text-[15px] leading-none text-foreground/60">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link key={item.href} href={item.href}>
                          <div className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] text-foreground/80 hover:bg-muted">
                            <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                            <span className="truncate">{item.label}</span>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
              <div className="border-t border-border pt-3">
                <div className="grid grid-cols-2 gap-1">
                  {accountItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link key={item.href} href={item.href}>
                        <div className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] text-muted-foreground hover:bg-muted">
                          <Icon className="h-4 w-4" />
                          {item.label}
                        </div>
                      </Link>
                    );
                  })}
                </div>
                <Button
                  variant="ghost"
                  className="mt-2 w-full justify-start gap-2 text-destructive hover:text-destructive"
                  onClick={() => void handleSignOut()}
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 p-4">
              <Link href="/signin">
                <Button variant="outline" className="w-full">Sign In</Button>
              </Link>
              <Link href="/signup">
                <Button className="w-full">Get started</Button>
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

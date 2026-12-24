'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Copy,
  GraduationCap,
  Loader2,
  LogIn,
  Plus,
  Users,
} from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { useAuth } from '@/components/AuthProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  createClass,
  joinClassByCode,
  loadClasses,
  type ClassesData,
} from '@/lib/class-store';

export default function ClassesPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [data, setData] = useState<ClassesData>({ teaching: [], learning: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [className, setClassName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await loadClasses());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your classes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && !user) router.push('/signin');
    if (user) void load();
  }, [authLoading, user, router, load]);

  const handleCreate = async () => {
    if (!className.trim() || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createClass(className);
      setClassName('');
      setNotice(`Class "${created.name}" created with code ${created.code}. Share the code with your students.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the class.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    if (!joinCode.trim() || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const joinedClass = await joinClassByCode(joinCode);
      setJoinCode('');
      setNotice(`Joined "${joinedClass.className}". Find it under Learning below.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join that class.');
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setNotice(`Class code ${code} copied.`);
    } catch {
      setNotice(`Class code: ${code}`);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-center gap-2">
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight">
            <GraduationCap className="h-8 w-8 text-primary" />
            Classes
          </h1>
          <Badge variant="outline" className="border-primary/30 bg-primary/5 text-primary">
            Teachers &amp; students
          </Badge>
        </div>
        <p className="mb-6 max-w-3xl text-muted-foreground">
          Teachers create a class and share its code; students join with the code and appear under
          Learning. Meet your class in a video room, share study sets from Learn, and track
          everyone practice together.
        </p>

        {error && (
          <Card className="mb-6 border-destructive/30 bg-destructive/5">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <p className="text-sm text-destructive">{error}</p>
            </CardContent>
          </Card>
        )}
        {notice && (
          <div className="mb-6 rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            {notice}
          </div>
        )}

        <div className="mb-8 grid gap-4 md:grid-cols-2">
          <Card>
            <CardContent className="space-y-3 p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <Plus className="h-4 w-4 text-primary" /> Create a class (teacher)
              </h2>
              <div className="flex gap-2">
                <Input
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="e.g. Physics Grade 11 — Term 2"
                  maxLength={120}
                  onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
                />
                <Button onClick={() => void handleCreate()} disabled={busy || !className.trim()}>
                  Create
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-3 p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <LogIn className="h-4 w-4 text-primary" /> Join a class (student)
              </h2>
              <div className="flex gap-2">
                <Input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                  placeholder="Enter class code"
                  className="font-mono uppercase"
                  maxLength={12}
                  onKeyDown={(e) => e.key === 'Enter' && void handleJoin()}
                />
                <Button variant="outline" onClick={() => void handleJoin()} disabled={busy || joinCode.trim().length < 6}>
                  Join
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" /> Loading your classes…
          </div>
        ) : (
          <div className="grid gap-8 lg:grid-cols-2">
            <section>
              <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
                <Users className="h-4 w-4 text-primary" /> Teaching ({data.teaching.length})
              </h2>
              {data.teaching.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="p-5 text-sm text-muted-foreground">
                    No classes yet. Create one above and share its code with your students.
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {data.teaching.map((cls) => (
                    <Card key={cls.id} className="border-border/60">
                      <CardContent className="flex flex-wrap items-center gap-3 p-4">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{cls.name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {cls.memberCount} member{cls.memberCount === 1 ? '' : 's'} · created{' '}
                            {new Date(cls.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <Badge variant="outline" className="font-mono">{cls.code}</Badge>
                        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void copyCode(cls.code)}>
                          <Copy className="h-3.5 w-3.5" /> Copy code
                        </Button>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </section>

            <section>
              <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
                <GraduationCap className="h-4 w-4 text-primary" /> Learning ({data.learning.length})
              </h2>
              {data.learning.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="p-5 text-sm text-muted-foreground">
                    You have not joined a class yet. Enter the class code from your teacher above.
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-3">
                  {data.learning.map((cls) => (
                    <Card key={cls.classId} className="border-border/60">
                      <CardContent className="flex flex-wrap items-center gap-3 p-4">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{cls.className}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">Student · joined with code {cls.code}</p>
                        </div>
                        <Badge variant="secondary" className="text-[11px]">Student</Badge>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}

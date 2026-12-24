'use client';

import { useEffect, useState } from 'react';
import { Loader2, CalendarDays } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/components/AuthProvider';
import { supabase } from '@/lib/supabase';
import { differenceInCalendarDays, format, addDays } from 'date-fns';
import { parseDateOnly, resolveExamDate } from '@/lib/exam-calendar';

interface PlanDay {
  date: string;
  focus: string;
  minutes: number;
}

export default function StudyPlanPage() {
  const { user, loading } = useAuth();
  const [plan, setPlan] = useState<PlanDay[]>([]);
  const [examName, setExamName] = useState('your exam');
  const [examDate, setExamDate] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data: selection } = await supabase
        .from('user_exam_selection')
        .select('exam_profile_id')
        .maybeSingle();

      let profile: { id: string; name: string; exam_date?: string | null; subject: string } | null = null;
      if (selection?.exam_profile_id) {
        const { data } = await supabase
          .from('exam_profiles')
          .select('*')
          .eq('id', selection.exam_profile_id)
          .maybeSingle();
        profile = data;
      } else {
        const { data } = await supabase
          .from('exam_profiles')
          .select('*')
          .eq('is_active', true)
          .limit(1)
          .maybeSingle();
        profile = data;
      }

      const { data: stats } = await supabase
        .from('performance_stats')
        .select('topic_performance')
        .maybeSingle();

      const weak = ((stats?.topic_performance as { topic: string; status: string }[]) ?? [])
        .filter((t) => t.status === 'weak' || t.status === 'moderate')
        .map((t) => t.topic);

      const topics = weak.length > 0 ? weak : [profile?.subject || 'Core syllabus', 'Revision', 'PYQs'];
      const resolvedDate = profile ? resolveExamDate(user.id, profile) : null;
      const date = resolvedDate ? parseDateOnly(resolvedDate) : addDays(new Date(), 21);
      setExamDate(resolvedDate ?? format(date, 'yyyy-MM-dd'));
      setExamName(profile?.name ?? 'Exam');

      const days = Math.max(7, Math.min(21, differenceInCalendarDays(date, new Date()) || 14));
      const built: PlanDay[] = [];
      for (let i = 0; i < days; i += 1) {
        built.push({
          date: format(addDays(new Date(), i), 'EEE d MMM'),
          focus: i === days - 1 ? 'Full mock + light revision' : topics[i % topics.length],
          minutes: i === days - 1 ? 90 : 60,
        });
      }
      setPlan(built);
    })();
  }, [user]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <div className="mx-auto max-w-3xl px-4 py-10">
        <h1 className="flex items-center gap-2 text-3xl font-bold">
          <CalendarDays className="h-7 w-7 text-primary" />
          Daily study plan
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Built from {examName}
          {examDate ? ` (exam ${examDate})` : ''} and your weaker topics. Set an exam date on the exam profile page to tune this.
        </p>
        <div className="mt-8 space-y-3">
          {plan.map((day) => (
            <Card key={day.date}>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-sm font-semibold">{day.date}</p>
                  <p className="text-sm text-muted-foreground">{day.focus}</p>
                </div>
                <p className="text-xs font-medium text-primary">{day.minutes} min</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
      <Footer />
    </div>
  );
}

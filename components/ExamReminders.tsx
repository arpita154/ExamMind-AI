'use client';

import { useEffect } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { supabase } from '@/lib/supabase';
import { examCountdown, formatExamDate, resolveExamDate, todayDateOnly } from '@/lib/exam-calendar';
import { getNotificationPermission, showExamNotification } from '@/lib/exam-notify';

/**
 * Sends one browser notification per day when the active exam is today,
 * tomorrow, or within the next 3 days. Only fires when the learner has already
 * granted notification permission (from the Exam Calendar page) and while the
 * app is open in a tab or installed PWA.
 */

const NOTIFIED_PREFIX = 'exammind.exam-reminded.v1:';

function alreadyNotifiedToday(key: string, today: string): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(NOTIFIED_PREFIX + key) === today;
  } catch {
    return true;
  }
}

function markNotifiedToday(key: string, today: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NOTIFIED_PREFIX + key, today);
  } catch {
    // If storage is blocked we simply allow another reminder next load.
  }
}

export function ExamReminders() {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading || !user) return;

    let cancelled = false;
    let checking = false;

    const check = async () => {
      if (cancelled || checking) return;
      if (getNotificationPermission() !== 'granted') return;
      checking = true;
      try {
        const { data: selection } = await supabase
          .from('user_exam_selection')
          .select('exam_profile_id')
          .maybeSingle();
        if (cancelled || !selection?.exam_profile_id) return;

        const { data: profile } = await supabase
          .from('exam_profiles')
          .select('*')
          .eq('id', selection.exam_profile_id)
          .maybeSingle();
        if (cancelled || !profile) return;

        const examDate = resolveExamDate(user.id, profile);
        if (!examDate) return;

        const { days } = examCountdown(examDate);
        if (Number.isNaN(days) || days < 0 || days > 3) return;

        const today = todayDateOnly();
        const key = `${user.id}:${profile.id}:${examDate}`;
        if (alreadyNotifiedToday(key, today)) return;

        const title =
          days === 0
            ? `Exam today: ${profile.name}`
            : days === 1
              ? `Exam tomorrow: ${profile.name}`
              : `Exam in ${days} days: ${profile.name}`;
        const body = `${formatExamDate(examDate)} • ${profile.subject}. Open ExamMind to plan your revision.`;

        const shown = await showExamNotification(title, body);
        if (shown) markNotifiedToday(key, today);
      } catch {
        // Reminders are best-effort and must never disrupt the page.
      } finally {
        checking = false;
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };

    void check();
    // Keep checking while the tab/PWA stays open so a reminder still fires
    // when the exam enters its final 3 days or a new day starts.
    const timer = window.setInterval(() => void check(), 5 * 60_000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [user, loading]);

  return null;
}

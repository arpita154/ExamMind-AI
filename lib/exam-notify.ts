/**
 * Small browser-notification helpers shared by the exam reminder watcher and
 * the Exam Calendar page. Notifications only work after the learner grants
 * permission and only while the app (or installed PWA) is running.
 */

export type ExamNotificationPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export function getNotificationPermission(): ExamNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  const permission = Notification.permission;
  if (permission === 'granted' || permission === 'denied') return permission;
  return 'default';
}

export async function showExamNotification(title: string, body: string): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  const options: NotificationOptions = {
    body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    tag: 'exammind-exam-reminder',
    data: { url: '/calendar' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        await registration.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall through to the plain Notification constructor.
  }

  try {
    const notification = new Notification(title, options);
    notification.onclick = () => {
      window.focus();
      window.location.assign('/calendar');
    };
    return true;
  } catch {
    return false;
  }
}

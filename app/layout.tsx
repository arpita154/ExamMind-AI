import './globals.css';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { ThemeProvider } from '@/components/ThemeProvider';
import { AuthProvider } from '@/components/AuthProvider';
import { LocaleProvider } from '@/lib/i18n';
import { PageTransition } from '@/components/PageTransition';
import { AppearanceApplier } from '@/components/AppearanceApplier';
import { ExamReminders } from '@/components/ExamReminders';
import { PwaRegister } from '@/components/PwaRegister';
import { HoneytokenLinks } from '@/components/HoneytokenLinks';

const inter = localFont({
  src: './fonts/Inter-latin.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
});

const jetbrainsMono = localFont({
  src: './fonts/JetBrainsMono-latin.woff2',
  variable: '--font-jetbrains',
  weight: '100 800',
  display: 'swap',
});

const fraunces = localFont({
  src: './fonts/Fraunces-latin.woff2',
  variable: '--font-display',
  weight: '100 900',
  display: 'swap',
});

const caveat = localFont({
  src: './fonts/Caveat-latin.woff2',
  variable: '--font-hand',
  weight: '400 700',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ExamMind AI — Your AI Study & Exam Prep Assistant',
  manifest: '/manifest.webmanifest',
  themeColor: '#f4ecdc',
  icons: { icon: '/icon.svg' },
  description:
    'Upload study material, ask questions, generate MCQs, flashcards, and mock tests. AI answers grounded in your PDFs with page citations. For school, college, and competitive exam preparation.',
  openGraph: {
    title: 'ExamMind AI — Your AI Study & Exam Prep Assistant',
    description:
      'Upload study material, ask questions, generate MCQs, flashcards, and mock tests. AI answers grounded in your PDFs.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} ${fraunces.variable} ${caveat.variable} font-sans antialiased`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <AuthProvider>
            <LocaleProvider>
              <AppearanceApplier />
              <ExamReminders />
              <PwaRegister />
              <PageTransition>{children}</PageTransition>
              <HoneytokenLinks />
            </LocaleProvider>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}

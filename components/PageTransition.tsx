'use client';

import { usePathname } from 'next/navigation';

/** Gentle fade whenever the route changes — quiet, global UI polish. */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="animate-page-in">
      {children}
    </div>
  );
}

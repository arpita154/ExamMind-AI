'use client';

import { useEffect } from 'react';
import { applyAppearance, loadAppearance } from '@/lib/ai-preferences';

/** Applies the saved accent colour + text size as soon as the app loads. */
export function AppearanceApplier() {
  useEffect(() => {
    applyAppearance(loadAppearance());
  }, []);
  return null;
}

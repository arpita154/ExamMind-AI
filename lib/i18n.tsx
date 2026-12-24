'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { supabase } from '@/lib/supabase';

export type AppLocale = 'en' | 'hi' | 'bn' | 'ta' | 'te' | 'es' | 'fr' | 'mr' | 'ml' | 'gu' | 'pa';

export const SUPPORTED_LOCALES: { code: AppLocale; label: string; nativeLabel: string }[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिंदी' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी' },
  { code: 'ml', label: 'Malayalam', nativeLabel: 'മലയാളം' },
  { code: 'gu', label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
  { code: 'pa', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ' },
];

export function isAppLocale(value: string): value is AppLocale {
  return SUPPORTED_LOCALES.some((l) => l.code === value);
}

const copy = {
  en: {
    privacy: 'Do not upload personal documents (IDs, bank statements). On the free Gemini tier, Google may use prompts to improve its products.',
    tutor: 'Tutor',
    plan: 'Study plan',
    viva: 'Viva mode',
    listen: 'Listening…',
    speak: 'Speak your answer',
  },
  hi: {
    privacy: 'व्यक्तिगत दस्तावेज़ (पहचान पत्र, बैंक विवरण) अपलोड न करें। मुफ्त Gemini स्तर पर Google संकेतों का उपयोग अपने उत्पादों को सुधारने के लिए कर सकता है।',
    tutor: 'ट्यूटर',
    plan: 'अध्ययन योजना',
    viva: 'वायवा मोड',
    listen: 'सुन रहा है…',
    speak: 'अपना उत्तर बोलें',
  },
  bn: {
    privacy: 'ব্যক্তিগত নথি (পরিচয়পত্র, ব্যাংক বিবরণ) আপলোড করবেন না। বিনামূল্যে Gemini স্তরে Google আপনার প্রম্পট তাদের পণ্য উন্নত করতে ব্যবহার করতে পারে।',
    tutor: 'টিউটর',
    plan: 'পড়াশোনার পরিকল্পনা',
    viva: 'ভাইভা মোড',
    listen: 'শুনছি…',
    speak: 'আপনার উত্তর বলুন',
  },
  ta: {
    privacy: 'தனிப்பட்ட ஆவணங்களை (அடையாள அட்டைகள், வங்கி விவரங்கள்) பதிவேற்ற வேண்டாம். இலவச Gemini திட்டத்தில் Google உங்கள் குறிப்புகளை தங்கள் தயாரிப்புகளை மேம்படுத்த பயன்படுத்தலாம்.',
    tutor: 'பயிற்றுனர்',
    plan: 'படிப்புத் திட்டம்',
    viva: 'வாய்மொழித் தேர்வு',
    listen: 'கேட்கிறேன்…',
    speak: 'உங்கள் பதிலைப் பேசுங்கள்',
  },
  te: {
    privacy: 'వ్యక్తిగత పత్రాలను (గుర్తింపు కార్డులు, బ్యాంకు వివరాలు) అప్‌లోడ్ చేయవద్దు. ఉచిత Gemini స్థాయిలో Google మీ ప్రాంప్ట్‌లను తమ ఉత్పత్తులను మెరుగుపరచడానికి ఉపయోగించవచ్చు.',
    tutor: 'బోధకుడు',
    plan: 'చదువు ప్రణాళిక',
    viva: 'వాయువా మోడ్',
    listen: 'వింటున్నాను…',
    speak: 'మీ సమాధానం చెప్పండి',
  },
  es: {
    privacy: 'No subas documentos personales (identificaciones, extractos bancarios). En el nivel gratuito de Gemini, Google puede usar tus prompts para mejorar sus productos.',
    tutor: 'Tutor',
    plan: 'Plan de estudio',
    viva: 'Modo viva',
    listen: 'Escuchando…',
    speak: 'Di tu respuesta',
  },
  fr: {
    privacy: 'Ne téléversez pas de documents personnels (pièces d’identité, relevés bancaires). Sur le niveau Gemini gratuit, Google peut utiliser vos invites pour améliorer ses produits.',
    tutor: 'Tuteur',
    plan: 'Plan d’étude',
    viva: 'Mode viva',
    listen: 'Écoute…',
    speak: 'Dites votre réponse',
  },
  mr: {
    privacy: 'वैयक्तिक कागदपत्रे (ओळखपत्रे, बँक तपशील) अपलोड करू नका. मोफत Gemini स्तरावर Google तुमचे प्रॉम्प्ट त्यांच्या उत्पादनांमध्ये सुधारणा करण्यासाठी वापरू शकते.',
    tutor: 'शिक्षक',
    plan: 'अभ्यास योजना',
    viva: 'व्हायवा मोड',
    listen: 'ऐकत आहे…',
    speak: 'तुमचे उत्तर बोला',
  },
  ml: {
    privacy: 'വ്യക്തിഗത രേഖകൾ (തിരിച്ചറിയൽ കാർഡുകൾ, ബാങ്ക് വിവരങ്ങൾ) അപ്‌ലോഡ് ചെയ്യരുത്. സൗജന്യ Gemini തലത്തിൽ Google നിങ്ങളുടെ പ്രോംപ്റ്റുകൾ അവരുടെ ഉൽപ്പന്നങ്ങൾ മെച്ചപ്പെടുത്താൻ ഉപയോഗിച്ചേക്കാം.',
    tutor: 'അധ്യാപകൻ',
    plan: 'പഠന പദ്ധതി',
    viva: 'വൈവാ മോഡ്',
    listen: 'കേൾക്കുന്നു…',
    speak: 'നിങ്ങളുടെ ഉത്തരം പറയൂ',
  },
  gu: {
    privacy: 'વ્યક્તિગત દસ્તાવેજો (ઓળખ કાર્ડ, બેંક વિગતો) અપલોડ કરશો નહીં. મફત Gemini સ્તરે Google તમારા પ્રૉમ્પ્ટ તેમના ઉત્પાદનો સુધારવા માટે વાપરી શકે છે.',
    tutor: 'શિક્ષક',
    plan: 'અભ્યાસ યોજના',
    viva: 'વાયવા મોડ',
    listen: 'સાંભળી રહ્યું છે…',
    speak: 'તમારો જવાબ બોલો',
  },
  pa: {
    privacy: 'ਨਿੱਜੀ ਦਸਤਾਵੇਜ਼ (ਪਛਾਣ ਪੱਤਰ, ਬੈਂਕ ਵੇਰਵੇ) ਅੱਪਲੋਡ ਨਾ ਕਰੋ। ਮੁਫ਼ਤ Gemini ਪੱਧਰ ਤੇ Google ਤੁਹਾਡੇ ਪ੍ਰੋਂਪਟ ਆਪਣੇ ਉਤਪਾਦਾਂ ਨੂੰ ਸੁਧਾਰਨ ਲਈ ਵਰਤ ਸਕਦਾ ਹੈ।',
    tutor: 'ਅਧਿਆਪਕ',
    plan: 'ਪੜ੍ਹਾਈ ਦੀ ਯੋਜਨਾ',
    viva: 'ਵਾਇਵਾ ਮੋਡ',
    listen: 'ਸੁਣ ਰਿਹਾ ਹੈ…',
    speak: 'ਆਪਣਾ ਜਵਾਬ ਬੋਲੋ',
  },
} as const;

interface LocaleContextValue {
  locale: AppLocale;
  setLocale: (locale: AppLocale) => void;
  t: (typeof copy)[AppLocale];
}

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [locale, setLocaleState] = useState<AppLocale>('en');

  useEffect(() => {
    const stored = window.localStorage.getItem('exammind-locale');
    if (stored && isAppLocale(stored)) setLocaleState(stored);
  }, []);

  const setLocale = useCallback(
    async (next: AppLocale) => {
      setLocaleState(next);
      window.localStorage.setItem('exammind-locale', next);
      if (user) {
        await supabase.rpc('set_own_language', { p_language: next });
      }
    },
    [user]
  );

  const value = useMemo(
    () => ({ locale, setLocale, t: copy[locale] }),
    [locale, setLocale]
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useLocale must be used within LocaleProvider');
  return ctx;
}

import { NextResponse } from 'next/server';

const LANG_MAP: Record<string, string> = {
  ja: 'ja',
  en: 'en',
  ko: 'ko',
  zh: 'zh-CN',
  zh_tw: 'zh-TW',
  es: 'es',
  fr: 'fr',
  de: 'de',
  pt: 'pt',
  it: 'it',
  ru: 'ru',
  ar: 'ar',
  hi: 'hi',
  th: 'th',
  vi: 'vi',
  id: 'id',
  ms: 'ms',
  tl: 'tl',
  tr: 'tr',
  nl: 'nl',
  pl: 'pl',
  sv: 'sv',
  uk: 'uk',
};

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const title = typeof body.title === 'string' ? body.title : '';
    const description = typeof body.description === 'string' ? body.description : '';
    const targetLang = typeof body.targetLang === 'string' ? body.targetLang : 'en';

    const apiKey = process.env.GOOGLE_TRANSLATE_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GOOGLE_TRANSLATE_API_KEY is not set' }, { status: 500 });
    }

    const textsToTranslate = [title, description].filter((t) => t.trim().length > 0);
    if (textsToTranslate.length === 0) {
      return NextResponse.json({ translatedTitle: '', translatedDescription: '' });
    }

    const target = LANG_MAP[targetLang] || 'en';
    const res = await fetch(
      `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: textsToTranslate,
          target,
          format: 'text',
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json({ error: errText }, { status: res.status });
    }

    const data = await res.json();
    const translations: { translatedText: string }[] = data?.data?.translations || [];

    let idx = 0;
    const translatedTitle = title.trim() ? (translations[idx++]?.translatedText || title) : '';
    const translatedDescription = description.trim() ? (translations[idx++]?.translatedText || description) : '';

    return NextResponse.json({
      translatedTitle,
      translatedDescription,
    });
  } catch {
    return NextResponse.json({ error: 'Translation failed' }, { status: 500 });
  }
}

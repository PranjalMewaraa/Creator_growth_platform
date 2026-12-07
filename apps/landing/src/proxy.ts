import { NextResponse, type NextRequest } from 'next/server';

// A visitor to "/" lands on the language their browser asks for: Chinese if any zh tag is
// preferred over English, English otherwise. Every other path already carries its language.
export function proxy(request: NextRequest) {
  const accept = request.headers.get('accept-language') ?? '';
  const ranked = accept
    .split(',')
    .map((part) => {
      const [tag = '', q] = part.trim().split(';q=');
      return { tag: tag.toLowerCase(), q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  const first = ranked.find((r) => r.tag.startsWith('zh') || r.tag.startsWith('en'));
  const lang = first?.tag.startsWith('zh') ? 'zh' : 'en';
  return NextResponse.redirect(new URL(`/${lang}`, request.url));
}

export const config = { matcher: ['/'] };

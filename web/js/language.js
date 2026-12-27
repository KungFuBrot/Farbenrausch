// German and English side by side: every text goes through tr('Deutsch', 'English').
const KEY = 'farbenrausch.language';

function first() {
  try {
    const kept = localStorage.getItem(KEY);
    if (kept) return kept;
  } catch { /* Private windows may refuse storage. */ }
  return (globalThis.navigator?.language || 'en').toLowerCase().startsWith('de') ? 'de' : 'en';
}

let language = first();

export const tr = (de, en) => (language === 'de' ? de : en);
export const currentLanguage = () => language;

export function setLanguage(next) {
  language = next;
  try { localStorage.setItem(KEY, next); } catch { /* see above */ }
}

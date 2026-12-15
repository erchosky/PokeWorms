// Strips ASCII control chars, zero-width chars, Unicode BiDi/RTL override controls, plus the
// "invisible" fillers used to fake blank names or smuggle hidden text: soft hyphen, combining
// grapheme joiner, Hangul fillers, Khmer/Mongolian invisible vowels, braille blank, interlinear
// annotation controls, Unicode tag characters (U+E0000–E007F), private-use code points and lone
// surrogates (in /u mode the surrogate range only matches unpaired halves, never real emoji).
const DANGEROUS_UNICODE_RE =
  // eslint-disable-next-line no-control-regex, no-misleading-character-class
  /[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u2800\u3164\uE000-\uF8FF\uFE00-\uFE0E\uFEFF\uFFA0\uFFF0-\uFFFB\uD800-\uDFFF]|[\u{E0000}-\u{E007F}]|[\u{F0000}-\u{10FFFF}]/gu;

/** Longest raw input we bother to sanitize (×4 the longest output): bounds regex work per message. */
const MAX_RAW_TEXT_UNITS = 600;

// Cyrillic / Greek / common confusable homoglyph map for reserved-name anti-impersonation checks
const CONFUSABLE_MAP: Record<string, string> = {
  '\u0430': 'a', // Cyrillic а
  '\u0435': 'e', // Cyrillic е
  '\u0451': 'e', // Cyrillic ё
  '\u043E': 'o', // Cyrillic о
  '\u0440': 'p', // Cyrillic р
  '\u0441': 'c', // Cyrillic с
  '\u0443': 'y', // Cyrillic у
  '\u0445': 'x', // Cyrillic х
  '\u0456': 'i', // Cyrillic і
  '\u0458': 'j', // Cyrillic ј
  '\u043A': 'k', // Cyrillic к
  '\u043C': 'm', // Cyrillic м
  '\u043D': 'h', // Cyrillic н
  '\u0442': 't', // Cyrillic т
  '\u0432': 'b', // Cyrillic в
  '\u0437': '3', // Cyrillic з
  '\u0448': 'w', // Cyrillic ш
  '\u03B1': 'a', // Greek α
  '\u03B5': 'e', // Greek ε
  '\u03BF': 'o', // Greek ο
  '\u03C1': 'p', // Greek ρ
  '\u03B9': 'i', // Greek ι
  '\u03BA': 'k', // Greek κ
  '\u03BD': 'v', // Greek ν
  '\u03C4': 't', // Greek τ
  '\u03C7': 'x', // Greek χ
  '\u0131': 'i', // dotless ı
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
};

const RESERVED_TOKENS = [
  'sistema',
  'system',
  'admin',
  'administrator',
  'administrador',
  'moderador',
  'moderator',
  'staff',
  'soporte',
  'support',
  'servidor',
  'server',
  'pokeworms',
  'oficial',
  'official',
  'cpu',
  'bot',
];

const RESERVED_EXACT = new Set([...RESERVED_TOKENS, 'gm', 'mod', 'dev']);

/**
 * Folds Unicode compatibility forms, diacritics, Cyrillic/Greek lookalikes, and leetspeak
 * into canonical ASCII so homoglyph bypasses like "Sistemа" (Cyrillic а) or "Adm1n" are caught.
 */
export function foldConfusableText(raw: string): string {
  const base = stripDangerousUnicode(raw)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  let out = '';
  for (let i = 0; i < base.length; i++) {
    const ch = base[i];
    out += CONFUSABLE_MAP[ch] ?? ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Rejects reserved system/admin/staff/moderator/support/CPU display names and usernames
 * (including Unicode confusables, substring phrases like "Moderador Juan" or "PokeWorms Team").
 */
export function isReservedDisplayName(name: string): boolean {
  const folded = foldConfusableText(name);
  if (!folded) return false;
  if (RESERVED_EXACT.has(folded)) return true;
  const compact = folded.replace(/[^a-z]/g, '');
  if (RESERVED_EXACT.has(compact)) return true;
  const words = folded.split(/[^a-z]+/).filter(Boolean);
  for (const w of words) {
    if (RESERVED_EXACT.has(w)) return true;
  }
  for (const tok of RESERVED_TOKENS) {
    if (tok.length >= 4 && compact.includes(tok)) return true;
  }
  return (
    folded.startsWith('[cpu]') ||
    folded.startsWith('[bot]') ||
    folded.startsWith('[admin]') ||
    folded.startsWith('[mod]') ||
    folded.startsWith('[staff]') ||
    folded.startsWith('[sistema]')
  );
}

// Basic Spanish/English profanity & slur filter (word-boundary matched, case-insensitive)
const PROFANITY_WORDS = [
  'puta',
  'puto',
  'gilipollas',
  'subnormal',
  'maricon',
  'maricón',
  'zorra',
  'cabron',
  'cabrón',
  'hijo de puta',
  'hijoputa',
  'mierda',
  'joder',
  'imbecil',
  'imbécil',
  'retrasado',
  'nigger',
  'faggot',
  'retard',
  'bitch',
  'fuck',
  'shit',
  'cunt',
  'whore',
  'nazi',
];

// Single combined alternation regex (longest first so multi-word phrases like "hijo de puta" match whole).
const PROFANITY_COMBINED_RE = new RegExp(
  `\\b(?:${[...PROFANITY_WORDS]
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})\\b`,
  'gi',
);

const COMMON_WEAK_PASSWORDS = new Set([
  '1234',
  '12345',
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  '00000000',
  '11111111',
  'password',
  'password1',
  'password123',
  'passw0rd',
  'qwerty12',
  'qwerty123',
  'qwertyui',
  'qwertyuiop',
  'asdfghjk',
  'asdfghjkl',
  'zxcvbnm1',
  '12341234',
  '12344321',
  '11223344',
  'abcdef12',
  'abcdefgh',
  'admin123',
  'admin1234',
  'letmein1',
  'welcome1',
  'iloveyou',
  'iloveyou1',
  'iloveyou123',
  'pokeworms',
  'pokeworms1',
  'pokemon1',
  'pokemon123',
  'pikachu1',
  'pikachu123',
  'charizard',
  'contraseña',
  'contrasena',
]);

// Strips stacked combining diacritics (Zalgo text) while preserving normal single accents (á, ñ, ü)
const ZALGO_RE = /(\p{M})\p{M}+/gu;

export function stripDangerousUnicode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  // Cut huge payloads first (an 8 KB WebSocket frame would otherwise go through every regex below)
  const bounded = raw.length > MAX_RAW_TEXT_UNITS ? raw.slice(0, MAX_RAW_TEXT_UNITS) : raw;
  return bounded.replace(DANGEROUS_UNICODE_RE, '').replace(ZALGO_RE, '$1');
}

const PROFANITY_COMPACT = PROFANITY_WORDS.map((w) =>
  w.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ''),
);
const PROFANITY_COMPACT_SET = new Set(PROFANITY_COMPACT);

export function safeSlice(str: string, maxCodePoints: number): string {
  const chars = Array.from(str);
  return chars.length <= maxCodePoints ? str : chars.slice(0, maxCodePoints).join('');
}

export function maskProfanity(text: string): string {
  let out = text.replace(PROFANITY_COMBINED_RE, (m) =>
    '*'.repeat(Math.min(6, Math.max(3, m.length))),
  );
  // Catch spaced single-letter evasions (e.g. "p u t a", "m i e r d a")
  out = out.replace(/\b(?:[a-zA-Z0-9]\s+){3,}[a-zA-Z0-9]\b/g, (seq) => {
    const compact = foldConfusableText(seq).replace(/[^a-z]/g, '');
    if (compact.length >= 4 && PROFANITY_COMPACT.some((w) => compact.includes(w))) {
      return '*'.repeat(Math.min(6, Math.max(3, compact.length)));
    }
    return seq;
  });
  // Catch homoglyph/separator evasions (e.g. "p.u.t.a", "m1erda", "g1lipollas") per token
  const tokens = out.split(' ');
  let changed = false;
  for (let i = 0; i < tokens.length; i++) {
    const compact = foldConfusableText(tokens[i]).replace(/[^a-z]/g, '');
    if (compact.length >= 4 && PROFANITY_COMPACT_SET.has(compact)) {
      tokens[i] = '*'.repeat(Math.min(6, Math.max(3, compact.length)));
      changed = true;
    }
  }
  return changed ? tokens.join(' ') : out;
}

export function sanitizeDisplayName(raw: unknown, fallback: string): string {
  const cleaned = safeSlice(
    maskProfanity(stripDangerousUnicode(raw).replace(/\s+/g, ' ').trim()),
    18,
  );
  return cleaned || fallback;
}

export function sanitizeChatMessage(raw: unknown): string {
  const stripped = stripDangerousUnicode(raw).replace(/\s+/g, ' ').trim();
  if (!stripped) return '';
  // Collapse spammy character floods (e.g. "holaaaaaaaaaaaa" -> "holaaa")
  const deFlooded = stripped.replace(/(.)\1{4,}/gu, '$1$1$1');
  return safeSlice(maskProfanity(deFlooded), 140);
}

const KEYBOARD_WALKS = ['qwerty', 'asdfgh', 'zxcvbn', '123456', '654321', '098765', 'abcdef', 'iloveyou', 'password'];

/**
 * True when the whole string is just chained runs of sequential/repeated chars
 * (e.g. "abc12345", "abc123de", "aaa111bbb", "zyx987", "1234abcd").
 */
function isOnlySimpleRuns(lower: string): boolean {
  const codes = Array.from(lower, (ch) => ch.codePointAt(0) ?? 0);
  let i = 0;
  let longRuns = 0;
  while (i < codes.length) {
    let j = i + 1;
    if (j < codes.length) {
      const step = codes[j] - codes[i];
      if (step >= -1 && step <= 1) {
        while (j + 1 < codes.length && codes[j + 1] - codes[j] === step) j++;
        j++;
      }
    }
    const len = j - i;
    if (len < 2) return false;
    if (len >= 3) longRuns++;
    i = j;
  }
  return longRuns > 0;
}

export function validatePasswordStrength(
  password: unknown,
  username?: string,
): string | null {
  if (typeof password !== 'string') {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (password.length > 128) {
    return 'La contraseña no puede superar los 128 caracteres.';
  }
  const lower = password.toLowerCase().trim();
  if (COMMON_WEAK_PASSWORDS.has(lower)) {
    return 'Esa contraseña es demasiado común. Elige una más segura.';
  }
  if (/^(.)\1+$/.test(lower) || /^(.{2,4})\1+$/.test(lower)) {
    return 'La contraseña no puede ser un patrón repetido.';
  }
  if (new Set(lower).size < 4 && password.length < 14) {
    return 'La contraseña necesita más variedad de caracteres.';
  }
  if (password.length < 14 && isOnlySimpleRuns(lower)) {
    return 'Esa contraseña es demasiado predecible (solo secuencias o repeticiones).';
  }
  for (const walk of KEYBOARD_WALKS) {
    if (lower.includes(walk) && password.length < 14) {
      return 'Esa contraseña es demasiado predecible. Usa letras y números o símbolos.';
    }
  }
  // Require at least 2 distinct character classes (unless long passphrase >= 14 chars)
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const classes = (hasLower ? 1 : 0) + (hasUpper ? 1 : 0) + (hasDigit ? 1 : 0) + (hasSymbol ? 1 : 0);
  if (classes < 2 && password.length < 14) {
    return 'Combina al menos dos tipos de caracteres (mayúsculas, minúsculas, números o símbolos).';
  }
  if (username && username.trim().length >= 3 && lower === username.trim().toLowerCase()) {
    return 'La contraseña no puede ser igual que tu nombre de usuario.';
  }
  return null;
}

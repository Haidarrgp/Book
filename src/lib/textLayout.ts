/**
 * استخراج نص PDF العربي بترتيب صحيح.
 *
 * المشكلة: PDF.js يعيد عناصر النص كما وُضعت على الصفحة، وغالبًا بترتيب بصري من
 * اليسار لليمين مع أشكال عرض عربية (ﺍﻟﻌﺎﺩﺍﺕ). الجمع الساذج بمسافة بين العناصر
 * يُنتج كلمات مقطّعة ومقلوبة، فيفقد المساعد الذكي السياق.
 *
 * الحل:
 *  1) اكتشاف الأعمدة من إسقاط أفقي لكل عناصر النص (لا من السطور) — لأن سطور
 *     العمودين تتشارك خط الأساس في كثير من الملفات.
 *  2) توزيع العناصر على الأعمدة ثم تجميعها في سطور داخل كل عمود، وقراءة كل
 *     عمود كاملًا ثم الانتقال إلى العمود التالي (من اليمين لليسار للعربية)،
 *     مع إبقاء العناوين العريضة في موضعها الرأسي.
 *  3) بناء نص كل سطر بثلاث استراتيجيات (عكس العناصر / عكس السلسلة / ترتيب
 *     PDF.js) واختيار الأنسب بقياس جودة الكلمات العربية — لا بافتراض واحد.
 *  4) تبسيط أشكال العرض (NFKC) بعد الترتيب، وضم الأسطر الملتفة في فقرات.
 */

export interface TextItemLike {
  str: string;
  /** [a,b,c,d,e,f] — e وf هما الإحداثيان x وy */
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
  dir?: string;
}

export interface LayoutOptions {
  /** عرض الصفحة بالنقاط */
  pageWidth?: number;
  /** أقصى عدد أعمدة نفصلها */
  maxColumns?: number;
}

export type Strategy = "items" | "visual" | "native";

export interface LayoutResult {
  text: string;
  columns: number;
  lines: number;
  strategy: Strategy;
  reordered: boolean;
}

interface Atom {
  t: string;
  x: number;
  y: number;
  w: number;
  h: number;
  i: number;
}

interface Line {
  y: number;
  h: number;
  atoms: Atom[];
}

const ARABIC_LETTER =
  /[\u0621-\u063A\u0641-\u064A\u0640\u066E-\u06D3\u06FA-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const ARABIC_DIGIT = /[\u0660-\u0669\u06F0-\u06F9]/;
const LATIN_LETTER = /[A-Za-z\u00C0-\u024F\u0400-\u04FF]/;
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const MARK_ONLY = /^[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08F3-\u08FF\u0300-\u036F]+$/;

/** أشكال العرض والضوابط الخفية → حروف عربية عادية */
export function normalizePdfText(input: string): string {
  if (!input) return "";
  return input.normalize("NFKC").replace(INVISIBLE, "").replace(/\u00A0/g, " ");
}

export function countArabic(text: string): number {
  let n = 0;
  for (const ch of text) if (ARABIC_LETTER.test(ch)) n++;
  return n;
}

export function isArabicText(text: string): boolean {
  let arabic = 0;
  let latin = 0;
  for (const ch of text) {
    if (ARABIC_LETTER.test(ch)) arabic++;
    else if (LATIN_LETTER.test(ch)) latin++;
  }
  return arabic > 0 && arabic >= latin;
}

/** عدد المحارف غير الفارغة */
export function readableChars(text: string): number {
  return text.replace(/\s+/g, "").length;
}

/** كلمات وظيفية شائعة — النص المقلوب يفتقدها */
const STOP_WORDS = new Set(
  `من في على إلى عن أن إن ما لا لم لن قد كان كانت هذا هذه ذلك تلك هو هي هم كل بعض غير بين حتى مع أو أم ثم بل لكن كما إذا لماذا كيف متى أين الذين التي الذي هناك هنا نحن له لها لهم به بها فيه فيها عليه عليها إليه إليها منه منها عنه عنها يمكن يكون تكون ليس ليست بعد قبل اليوم الآن أكثر أقل جدًا أيضًا وقد وهو وهي فإن وإذا ولا وما ومن وفي وعلى التى`
    .split(/\s+/)
    .filter(Boolean),
);

const WORD_OK = /^[\u0621-\u064A\u0640\u066E-\u06FF][\u0621-\u064A\u0640\u066E-\u06FF\u064B-\u065F]{1,}$/;

/**
 * كلمات عربية شائعة جدًا (أدوات/حروف جر/أفعال ناقصة).
 * الكلمة المقلوبة في العربية نادرًا ما تشكّل هذه الكلمات، فوجودها إشارة قوية للترتيب الصحيح.
 */
const COMMON_WORDS = new Set(
  `في من على إلى ان أن إن عن لا ما هذا هذه ذلك تلك هو هي هم هن أنا نحن أنت كان كانت يكون تكون قد كل بعض غير بين بعد قبل عند حتى مع أو أم ثم بل لكن كما إذا كيف متى أين الذي التي الذين هناك هنا له لها لهم به بها فيه فيها عليه عليها إليه منه منها عنه عنها يمكن ليس ليست اليوم الآن أكثر أقل جدا أيضًا وقد وهو وهي فإن وإذا ولا وما ومن وعلى وال التى الى اي ايضا اخرى أخرى خلال دون سوى ضمن حول نحو ضد عبر منذ لدى الا إلا إنه أنها أنه انه ذات ذو عادة اما أما إما عندما حين بينما لأن كي لكي سوف لم لن كذلك فقط ربما غالبا أحيانا دائما تماما معا`.split(/\s+/).filter(Boolean),
);

/** بادئات شائعة (أداة التعريف وحروف الجر المتصلة) — مقياس قوي للاتجاه */
const AR_PREFIX = /^(?:وال|بال|كال|فال|لل|ال)/;
/** لواحق شائعة تدل على كلمة منطقية الاتجاه */
const AR_SUFFIX = /(?:ة|ات|ون|ين|ان|ها|هم|هن|كم|نا|ه|ك)$/;

/**
 * جودة نص عربي: كلما زادت الكلمات الحقيقية قلّ احتمال أنه مقلوب.
 * أقوى إشارة هي موضع «ال»: الكلمة المقلوبة تنتهي بـ«لا» بدل أن تبدأ بـ«ال».
 */
export function scoreArabic(text: string): number {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (!tokens.length) return 0;
  let score = 0;
  for (const raw of tokens) {
    const t = raw.replace(/[«»\"'()\[\]،؛؟.,:!?…ـ]/g, "");
    if (!t) continue;
    const n = [...t].length;
    if (COMMON_WORDS.has(t) || STOP_WORDS.has(t)) {
      score += 4;
      continue;
    }
    if (n === 1) {
      if (ARABIC_LETTER.test(t)) score -= 3;
      continue;
    }
    if (!WORD_OK.test(t)) continue;
    // «ال» في البداية = منطقي، وفي النهاية = مقلوب
    if (AR_PREFIX.test(t)) score += 3;
    else if (/لا$/.test(t)) score -= 3;
    else if (AR_SUFFIX.test(t)) score += 1;
    else score += n >= 3 ? 1 : 0;
  }
  // حروف منفصلة بمسافات: "ا ل ع ا د ا ت"
  const spaced = text.match(/(?:^|\s)[\u0621-\u064A](?:\s[\u0621-\u064A]){2,}/g) || [];
  score -= spaced.length * 4;
  return score;
}

function groupLines(atoms: Atom[], tol: number): Line[] {
  const sorted = atoms.slice().sort((a, b) => b.y - a.y || a.x - b.x || a.i - b.i);
  const lines: Line[] = [];
  for (const a of sorted) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line.y - a.y) <= tol) {
      line.atoms.push(a);
      line.y = (line.y * (line.atoms.length - 1) + a.y) / line.atoms.length;
      line.h = Math.max(line.h, a.h);
    } else lines.push({ y: a.y, h: a.h, atoms: [a] });
  }
  for (const l of lines) l.atoms.sort((a, b) => a.x - b.x || a.i - b.i);
  return lines;
}

const isSpaceAtom = (a: Atom) => !a.t.trim() && a.w > 0;
/** المسافة الفارغة بين صندوقين (متناظرة) */
const gapBetween = (a: Atom, b: Atom) => Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);

function spaceWidthOf(atoms: Atom[], fallbackSize: number): number {
  const w = atoms
    .filter(isSpaceAtom)
    .map((a) => a.w / Math.max(1, [...a.t].length))
    .sort((a, b) => a - b);
  return w.length ? w[Math.floor(w.length / 2)] : fallbackSize * 0.3;
}

const STRONG_LATIN = /[A-Za-z\u00C0-\u024F\u0400-\u04FF0-9]/;
const NEUTRAL_CHAR = /[\s\u00A0.,;:!?'"()\[\]{}«»‹›–—\-\/\\|+*%$#@&^~`٠-٩]/;

/**
 * بعد عكس ترتيب العناصر في سطر عربي، تعود العبارات اللاتينية مقلوبة.
 * نعيد عكس كل مقطع لاتيني (بما فيه المسافات والترقيم بين كلماته) إلى وضعه.
 */
function restoreLatinRuns(seq: Atom[]): Atom[] {
  const kind = (a: Atom): "latin" | "other" | "neutral" => {
    const t = a.t.trim();
    if (!t) return "neutral";
    const first = [...t].find((c) => !NEUTRAL_CHAR.test(c));
    if (!first) return "neutral";
    return STRONG_LATIN.test(first) && !ARABIC_LETTER.test(first) ? "latin" : "other";
  };
  const out = seq.slice();
  let i = 0;
  while (i < out.length) {
    if (kind(out[i]) !== "latin") {
      i++;
      continue;
    }
    let j = i;
    let lastLatin = i;
    while (j + 1 < out.length) {
      const k = kind(out[j + 1]);
      if (k === "latin") lastLatin = ++j;
      else if (k === "neutral") j++;
      else break;
    }
    if (lastLatin > i) {
      const block = out.slice(i, lastLatin + 1).reverse();
      for (let k = 0; k < block.length; k++) out[i + k] = block[k];
    }
    i = lastLatin + 1;
  }
  return out;
}

/**
 * الأرقام لا تُقرأ مقلوبة: «٢٠٢٤» تبقى ٢٠٢٤ لا ٤٢٠٢.
 * بعد قلب عناصر السطر نُعيد قلب كل مقطع من عناصر رقمية خالصة (رقم لكل عنصر).
 */
function keepNumberRuns(seq: Atom[]): Atom[] {
  const isDigitAtom = (a: Atom): boolean => /^[\s]*[\d\u0660-\u0669\u06F0-\u06F9\u066B\u066C.,٬٫]+[\s]*$/.test(a.t) && /[\d\u0660-\u0669\u06F0-\u06F9]/.test(a.t);
  const out = seq.slice();
  let i = 0;
  while (i < out.length) {
    if (!isDigitAtom(out[i])) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < out.length && isDigitAtom(out[j + 1])) j++;
    const block = out.slice(i, j + 1).reverse();
    for (let k = 0; k < block.length; k++) out[i + k] = block[k];
    i = j + 1;
  }
  return out;
}

const MIRROR: Record<string, string> = {
  "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{",
  "<": ">", ">": "<", "«": "»", "»": "«", "‹": "›", "›": "‹", "﴿": "﴾", "﴾": "﴿",
};
const OPEN_BRACKETS = "([{«‹﴿";
const CLOSE_BRACKETS = ")]}»›﴾";

/** معكوس الأقواس وعلامات التنصيص بعد قلب سطر عربي (يُطبّق على الحروف فقط) */
function mirrorBrackets(s: string): string {
  let out = "";
  for (const ch of s) out += MIRROR[ch] ?? ch;
  return out;
}

/**
 * هل الأقواس في السلسلة معكوسة؟ (قوس إغلاق قبل فتحه)
 * لا ننعكس إن كان للقوس فتحٌ مطابق قبله (حالة سليمة)، أو كان القوس الأخير مفقودًا
 * (فقدان قوس في منتصف الصفحة ليس دليلًا على عكس). ننعكس فقط عند قوس إغلاق شارد.
 */
function bracketsLookMirrored(s: string): boolean {
  let open = 0;
  let pairs = 0;
  let strayClose = 0;
  for (const ch of s) {
    if (OPEN_BRACKETS.includes(ch)) open++;
    else if (CLOSE_BRACKETS.includes(ch)) {
      if (open > 0) {
        open--;
        pairs++;
      } else strayClose++;
    }
  }
  const broken = strayClose + open;
  if (broken === 0) return false;
  return broken > pairs;
}

/** عكس سلسلة بصرية إلى منطقية (استراتيجية احتياطية) */
export function visualToLogical(visual: string): string {
  const out: string[] = [];
  const isLatin = (c: string) => /[A-Za-z0-9\u00C0-\u024F\u0400-\u04FF]/.test(c) || ARABIC_DIGIT.test(c);
  const blocks: string[][] = [];
  for (const c of [...visual]) {
    const latin = isLatin(c);
    const last = blocks[blocks.length - 1];
    if (last && isLatin(last[0]) === latin) last.push(c);
    else blocks.push([c]);
  }
  // النص البصري مخزّن بترتيب العرض: نعكس ترتيب المقاطع ثم حروف كل مقطع.
  // العبارة اللاتينية تكون مقلوبة الحروف أيضًا، فيعود ترتيبها الداخلي سليمًا.
  for (const b of blocks.slice().reverse()) out.push(...[...b].reverse());
  return out.join("");
}

/* ------------------------------------------------------------------ */
/*                         بناء نص السطر                               */
/* ------------------------------------------------------------------ */

function joinItems(atoms: Atom[], strategy: Strategy, rtl: boolean): string {
  if (!atoms.length) return "";
  const size = Math.max(...atoms.map((a) => a.h), 1);
  const sp = spaceWidthOf(atoms, size);
  const minGap = Math.max(sp * 0.55, size * 0.12);

  // ترتيب التسلسل: للسطر العربي نقرأ من اليمين لليسار
  let seq = atoms;
  if (rtl && strategy !== "native") {
    seq = restoreLatinRuns(keepNumberRuns(atoms.slice().reverse()));
  }

  interface Part {
    t: string;
    space: boolean;
  }
  const parts: Part[] = [];
  let pendingMarks = "";
  let pendingMarksAfter = false;
  let prevAtom: Atom | null = null;

  for (const a of seq) {
    // علامة تشكيل مفردة: تُلحق بأول حرف من العنصر التالي (قاعدتها في ترتيب RTL المقلوب)
    if (MARK_ONLY.test(a.t)) {
      // مسافة قبل العلامة في الأصل تعني أنها تخصّ حرفًا سابقًا، لا التالي
      if (/^\s/.test(a.t)) pendingMarksAfter = true;
      pendingMarks += a.t;
      continue;
    }
    if (!a.t.trim()) {
      prevAtom = a;
      continue;
    }
    const rawTrim = a.t;
    if (!rawTrim.trim() && !MARK_ONLY.test(rawTrim)) continue;
    const explicitSpace = !!prevAtom && (/^\s+$/.test(prevAtom.t) || /^\s/.test(a.t) || /\s$/.test(prevAtom.t));
    const needSpace =
      !!prevAtom &&
      parts.length > 0 &&
      (explicitSpace || gapBetween(prevAtom, a) > minGap);
    let text = a.t;
    if (pendingMarks && text.trim()) {
      const marks = pendingMarks.replace(/\s+/g, "");
      if (pendingMarksAfter) {
        // تخصّ الحرف السابق: ألحقها بآخر جزء أُضيف
        const prevPart = parts[parts.length - 1];
        if (prevPart) prevPart.t += marks;
      } else {
        text = text.replace(/^(\s*)(\S)/, `$1$2${marks}`);
      }
      pendingMarks = "";
      pendingMarksAfter = false;
    }
    parts.push({ t: text.replace(/^\s+|\s+$/g, ""), space: needSpace });
    prevAtom = a;
  }
  if (pendingMarks) {
    const lastPart = parts[parts.length - 1];
    if (lastPart) lastPart.t += pendingMarks;
  }

  let out = "";
  for (const p of parts) {
    if (!p.t) continue;
    out = out ? out + (p.space ? " " : "") + p.t : p.t;
  }
  if (strategy === "visual" && rtl) out = visualToLogical(out);
  if (rtl && bracketsLookMirrored(out)) out = mirrorBrackets(out);
  return out;
}

function lineText(atoms: Atom[], strategy: Strategy, rtl: boolean): { text: string; size: number } {
  const size = Math.max(...atoms.map((a) => a.h), 1);
  const text = normalizePdfText(joinItems(atoms, strategy, rtl))
    .replace(/[ \t\u00A0]+/g, " ")
    // علامة تشكيل انفصلت بمسافة عن حرفها: تلتصق بالحرف التالي («كام ًلا» ← «كاملاً»)
    .replace(/[ \t]+([\u0610-\u061A\u064B-\u065F\u0670]+)(\S)/g, "$2$1")
    .replace(/\s+([،؛؟.:!])/g, "$1")
    .trim();
  return { text, size };
}

/* ------------------------------------------------------------------ */
/*                         اكتشاف الأعمدة                              */
/* ------------------------------------------------------------------ */

/** فواصل الأعمدة: شرائط رأسية يغلب عليها الفراغ، مع نص على الجانبين.
 *  نعدّ السطور (لا الحروف) التي تغطي كل عمود أفقي — فسطر عنوان واحد يعبر
 *  منتصف الصفحة لا يُلغي فاصل العمودين. */
function detectColumnCuts(atoms: Atom[], pageWidth: number, maxColumns: number, tol: number): [number, number][] {
  if (maxColumns < 2) return [];
  const lines = groupLines(atoms, tol).filter((l) => l.atoms.some((a) => a.t.trim()));
  if (lines.length < 4) return [];

  const content = lines.flatMap((l) => [l.atoms[0].x, l.atoms[l.atoms.length - 1].x + l.atoms[l.atoms.length - 1].w]);
  const lo = Math.floor(Math.min(...content));
  const hi = Math.ceil(Math.max(...content));
  const W = hi - lo;
  if (W < 80) return [];

  // count[x] = عدد السطور التي بها حرف عند x
  const count = new Uint16Array(W + 1);
  for (const line of lines) {
    const spans: [number, number][] = [];
    for (const a of line.atoms) {
      if (!a.t.trim() || a.w <= 0) continue;
      const s = Math.round(a.x) - lo;
      const e = Math.round(a.x + a.w) - lo;
      spans.push([Math.max(0, s), Math.min(W, e)]);
      void s;
      void e;
    }
    const mark = new Uint8Array(W + 1);
    for (const [s, e] of spans) for (let k = s; k < e; k++) mark[k] = 1;
    for (let k = 0; k <= W; k++) if (mark[k]) count[k]++;
  }

  const maxCount = Math.max(1, ...count);
  const emptyLimit = Math.max(1, Math.round(maxCount * 0.06));
  const minGap = Math.max(7, pageWidth * 0.014);

  const runs: [number, number][] = [];
  let start = -1;
  for (let k = 0; k <= W; k++) {
    const low = k === W || count[k] <= emptyLimit;
    if (low && start < 0) start = k;
    if ((!low || k === W) && start >= 0) {
      if (k - start >= minGap) runs.push([start + lo, k + lo]);
      start = -1;
    }
  }
  if (!runs.length) return [];

  const totalChars = atoms.reduce((n, a) => n + a.t.trim().length, 0);
  const minSide = Math.max(16, totalChars * 0.08);
  const strong = Math.max(3, Math.round(maxCount * 0.5));

  const cands = runs
    .filter(([from, to]) => from > lo + 4 && to < hi - 4)
    .map(([from, to]) => {
      const left = atoms.filter((a) => a.t.trim() && a.x + a.w <= from + 1);
      const right = atoms.filter((a) => a.t.trim() && a.x >= to - 1);
      const lChars = left.reduce((n, a) => n + a.t.trim().length, 0);
      const rChars = right.reduce((n, a) => n + a.t.trim().length, 0);
      const lLines = new Set(left.map((a) => Math.round(a.y))).size;
      const rLines = new Set(right.map((a) => Math.round(a.y))).size;
      // كثافة الحروف على الجانبين قريبة من كثافة الحبر (شرائط جانبية رقيقة تُستثنى)
      const depth = Math.min(lChem(lChars, lLines), lChem(rChars, rLines));
      return { from, to, lChars, rChars, lLines, rLines, depth, width: to - from };
    })
    .filter((c) => c.lChars >= minSide && c.rChars >= minSide && c.lLines >= 3 && c.rLines >= 3 && c.depth >= strong)
    .sort((a, b) => b.width - a.width || b.depth - a.depth);

  const picked: [number, number][] = [];
  for (const c of cands) {
    if (picked.every((p) => c.to <= p[0] + 1 || c.from >= p[1] - 1)) picked.push([c.from, c.to]);
    if (picked.length >= maxColumns - 1) break;
  }
  return picked.sort((a, b) => a[0] - b[0]);
}

/** كثافة الجانب: عدد الحروف موزّعًا على السطور — يمنع اعتماد هوامش شبه فارغة */
function lChem(chars: number, lines: number) {
  return Math.min(chars, lines * 3) / 3;
}

/* ------------------------------------------------------------------ */
/*                         تجميع الفقرات                               */
/* ------------------------------------------------------------------ */

interface BuiltLine {
  text: string;
  y: number;
  size: number;
}

const SENTENCE_END = /[.؟!:؛…]$/;
const CLAUSE_END = /[.؟!:؛…،,]$/;

/** هل السطر يبدو مقطوعًا في منتصف جملة؟ (نهاية عمود، لا نهاية فقرة) */
function looksOpen(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  return !CLAUSE_END.test(t) && !/^\s*[-–—]/.test(t);
}
const BULLET = /^[•\-*–—▪◦●○✓✔※٭◾]/;
const NUMBERED = /^[٠-٩0-9]+[.)\-]\s/;

function paragraphsOf(lines: BuiltLine[]): string[] {
  const sorted = lines.filter((l) => l.text).sort((a, b) => b.y - a.y || b.text.length - a.text.length);
  if (!sorted.length) return [];
  const sizes = sorted.map((l) => l.size).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] || 10;
  const pitches: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const p = sorted[i - 1].y - sorted[i].y;
    if (p > 0.5) pitches.push(p);
  }
  pitches.sort((a, b) => a - b);
  const pitch = pitches[Math.floor(pitches.length / 2)] || body * 1.6;
  const paraGap = Math.max(pitch * 1.32, body * 1.5);

  const out: string[] = [];
  let para = "";
  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const prev = i ? sorted[i - 1] : null;
    const heading = cur.size > body * 1.14;
    const prevHeading = prev ? prev.size > body * 1.14 : false;
    const newPara =
      !prev ||
      heading ||
      prevHeading ||
      prev.y - cur.y > paraGap ||
      SENTENCE_END.test(prev.text) ||
      BULLET.test(cur.text) ||
      NUMBERED.test(cur.text);
    if (newPara && para) {
      out.push(para.trim());
      para = "";
    }
    para = para ? `${para} ${cur.text}` : cur.text;
  }
  if (para.trim()) out.push(para.trim());
  return out;
}

/** ضم فقرة انقسمت عند نهاية عمود: فقط إن لم ينتهِ السطر بعلامة ختام */
function joinAcrossColumns(prev: string | null, next: string): string {
  if (!prev) return next;
  const tail = prev.trim();
  if (!tail) return next;
  if (!looksOpen(tail)) return next;
  if (BULLET.test(next) || NUMBERED.test(next)) return next;
  return `${prev} ${next}`;
}

/* ------------------------------------------------------------------ */
/*                            الواجهة                                  */
/* ------------------------------------------------------------------ */

export function layoutPageText(items: TextItemLike[], opts: LayoutOptions = {}): LayoutResult {
  const atoms: Atom[] = [];
  const marks: Atom[] = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (!it || typeof it.str !== "string" || !it.str) continue;
    const t = it.str.replace(/\u00A0/g, " ");
    const x = it.transform?.[4] ?? 0;
    const y = it.transform?.[5] ?? 0;
    const w = Math.max(0, it.width ?? 0);
    const h = Math.abs(it.transform?.[3] ?? 0) || it.height || 6;
    (MARK_ONLY.test(t) ? marks : atoms).push({ t, x, y, w, h, i });
  }

  // العلامات التشكيلية عناصر مستقلة صغيرة فوق حرفها: نلحقها بالحرف الذي فوقه فعليًا
  // (بحسب النسبة داخل عرض الحرف) — الترتيب التسلسلي يخطئ في الملفات الحرفية.
  for (const m of marks) {
    const mw = Math.max(1, m.w);
    let best: Atom | null = null;
    let bestD = Infinity;
    for (const a of atoms) {
      if (!a.t.trim() || MARK_ONLY.test(a.t)) continue;
      if (Math.abs(a.y - m.y) > Math.max(3, a.h * 0.6)) continue;
      const dx = m.x + mw / 2 - (a.x + a.w / 2);
      // نُفضّل أقل اختلاف في المركز، ونميّز العرض المناسب
      const d = Math.abs(dx) + (a.w < mw * 0.4 ? 1000 : 0);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    if (best && (bestD < Math.max(2, best.w * 0.55) || m.w < best.w)) {
      best.t += m.t;
      best.x = Math.min(best.x, m.x);
      best.w = Math.max(best.x + best.w, m.x + m.w) - best.x;
      m.t = "";
      continue;
    }
    // احتياطًا: أقرب حرف على نفس السطر (العلامة دائمًا تخص حرفًا مجاورًا)
    if (best) {
      best.t += m.t;
      m.t = "";
    }
  }

  // العناصر التي أُفرغت بعد إلحاق علاماتها تُحذف حتى لا تُفسد حساب المسافات
  const live = atoms.filter((a) => a.t !== "");
  live.sort((a, b) => a.i - b.i);
  const body = live.filter((a) => a.t.trim());
  if (!body.length) return { text: "", columns: 1, lines: 0, strategy: "native", reordered: false };

  const minX = Math.min(...body.map((a) => a.x));
  const maxX = Math.max(...body.map((a) => a.x + a.w));
  const pageWidth = opts.pageWidth && opts.pageWidth > 20 ? opts.pageWidth : Math.max(1, maxX - minX);
  const heights = body.map((a) => a.h).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 10;
  const tol = Math.min(7, Math.max(2.5, medianH * 0.42));
  const rtl = isArabicText(body.map((a) => a.t).join(""));

  const cuts = detectColumnCuts(atoms, pageWidth, opts.maxColumns ?? 4, tol);
  const bounds: number[] = [-Infinity];
  cuts.forEach(([from, to]) => bounds.push(from, to));
  bounds.push(Infinity);
  const bandCount = bounds.length / 2;
  const bandOf = (x: number) => {
    for (let k = 0; k < bandCount; k++) {
      if (x < bounds[k * 2 + 1]) return k;
    }
    return bandCount - 1;
  };

  const lines = groupLines(atoms, tol);

  // ترشيح الترويسات والتذييلات: سطور خارج نطاق النص الأساسي أو تحمل أرقام صفحات
  const charWeight = (l: Line) => l.atoms.reduce((n, a) => n + a.t.trim().length, 0);
  const ys: number[] = [];
  for (const l of lines) {
    const w = Math.min(charWeight(l), 40);
    for (let k = 0; k < w; k += 4) ys.push(l.y);
  }
  ys.sort((a, b) => a - b);
  const pct = (q: number) => ys[Math.min(ys.length - 1, Math.max(0, Math.floor(ys.length * q)))] ?? 0;
  const textTop = pct(0.97);
  const textBottom = pct(0.03);
  const totalChars = atoms.reduce((n, a) => n + a.t.trim().length, 0);

  const isFurniture = (l: Line): boolean => {
    const chars = charWeight(l);
    const outside = l.y > textTop + 1 || l.y < textBottom - 1;
    if (chars <= totalChars * 0.14 && outside) return true;
    const digits = l.atoms.filter((a) => /^[٠-٩0-9]{1,4}$/.test(a.t.trim())).length;
    const arabic = l.atoms.some((a) => /[\u0621-\u064A]/.test(a.t));
    return chars <= 9 && !arabic && digits > 0;
  };

  // توزيع عناصر السطور على الأعمدة — مع فصل الكتل المفصولة بفجوة عمود
  // فجوة تفصل كتلًا في السطر نفسه: كلمة عادية لا تتجاوز ارتفاع الحرف.
  // (الكتل التي تعود للعمود نفسه يُعاد ضمّها لاحقًا عند تجميع سطور العمود)
  const splitGap = Math.max(medianH * 1.2, 6);
  const bandAtoms: Atom[][] = Array.from({ length: bandCount }, () => []);
  const spanning: Line[] = [];
  for (const line of lines) {
    if (isFurniture(line)) continue;
    // تقسيم السطر إلى كتل عند الفجوات العريضة
    const runs: Atom[][] = [];
    let cur: Atom[] = [];
    for (const a of line.atoms) {
      const prev = cur[cur.length - 1];
      if (prev && a.x - (prev.x + prev.w) > splitGap) {
        runs.push(cur);
        cur = [];
      }
      cur.push(a);
    }
    if (cur.length) runs.push(cur);
    for (const run of runs) {
      const x0 = run[0].x;
      const x1 = run[run.length - 1].x + run[run.length - 1].w;
      // الفجوة (gutter) تعني أن نص العمود لا يعبرها؛ أي كتلة تعبرها عنوان/ترويسة ممتدة
      const crosses = cuts.some(([from, to]) => x0 < from + 0.5 && x1 > to - 0.5);
      if (crosses) {
        spanning.push({ y: line.y, h: line.h, atoms: run });
        continue;
      }
      for (const a of run) bandAtoms[bandOf(a.x + a.w / 2)].push(a);
    }
  }

  // اختيار الاستراتيجية: نُقيّم كل عمود على حدة (لا نخلط عمودين على خط أساس واحد)،
  // ونمجع درجات الأسطر — المجموع يميّز الترتيب الصحيح عن المقلوب بثبات.
  const candStrategies: Strategy[] = rtl ? ["items", "visual", "native"] : ["native", "items", "visual"];
  const sampleLines = groupLines(body, tol).slice(0, 240);
  let strategy: Strategy = candStrategies[0];
  let bestScore = -Infinity;
  for (const s of candStrategies) {
    let sc = 0;
    for (const l of sampleLines) sc += scoreArabic(lineText(l.atoms, s, rtl).text);
    if (sc > bestScore) {
      bestScore = sc;
      strategy = s;
    }
  }

  /** هل السطر ترويسة/تذييل (سطر واحد وحيد أعلى/أسفل الصفحة)؟ */
  const buildBand = (list: Atom[]): BuiltLine[] => {
    const hs = list.filter((a) => a.t.trim()).map((a) => a.h).sort((a, b) => a - b);
    const bodyH = hs[Math.floor(hs.length / 2)] || medianH;
    return groupLines(list, tol)
      .filter((l) => {
        if (isFurniture(l)) return false;
        const chars = l.atoms.reduce((n, a) => n + a.t.trim().length, 0);
        return chars >= 4 || l.h > bodyH * 1.45;
      })
      .map((l) => {
        const { text, size } = lineText(l.atoms, strategy, rtl);
        return { text, y: l.y, size };
      })
      .filter((l) => l.text);
  };

  const bandLines: BuiltLine[][] = bandAtoms.map(buildBand);

  // السطر الممتد كاملًا (عنوان رئيسي) يُطبع في موضعه
  const spanningBuilt: BuiltLine[] = spanning
    .map((l) => {
      const { text, size } = lineText(l.atoms, strategy, rtl);
      return { text, y: l.y, size };
    })
    .filter((l) => l.text);

  // ترتيب الأعمدة: العربية من اليمين لليسار
  const bandOrder = bandLines.map((_, idx) => idx).filter((idx) => bandLines[idx].length);
  if (rtl) bandOrder.reverse();

  // ترتيب أفقي بديل للعناوين: الأيمن أولًا
  spanningBuilt.sort((a, b) => b.y - a.y);

  // مقاطع رأسية: كل عنوان ممتد يبدأ مقطعًا
  const heads = spanningBuilt;
  const sections: { head: BuiltLine | null; top: number; bottom: number }[] = [];
  if (!heads.length) sections.push({ head: null, top: Infinity, bottom: -Infinity });
  else {
    sections.push({ head: null, top: Infinity, bottom: heads[0].y });
    heads.forEach((h, i) => sections.push({ head: h, top: h.y, bottom: i + 1 < heads.length ? heads[i + 1].y : -Infinity }));
  }

  const out: string[] = [];
  let carry: string | null = null;
  sections.forEach((sec, si) => {
    if (sec.head) out.push(sec.head.text);
    for (const bi of bandOrder) {
      const inBand = bandLines[bi].filter((l) => l.y <= sec.top + 0.5 && l.y > sec.bottom + 0.5);
      if (!inBand.length) continue;
      const paras = paragraphsOf(inBand);
      if (!paras.length) continue;
      if (carry) {
        paras[0] = joinAcrossColumns(carry, paras[0]);
        carry = null;
      }
      const lastPara = paras[paras.length - 1];
      const lastBand = bi === bandOrder[bandOrder.length - 1];
      const lastSection = si === sections.length - 1;
      const maybeOpen = looksOpen(lastPara) && !(lastBand && lastSection);
      if (maybeOpen) {
        carry = lastPara;
        paras.slice(0, -1).forEach((p) => out.push(p));
      } else {
        paras.forEach((p) => out.push(p));
      }
    }
  });
  if (carry) out.push(carry);

  const text = out
    .map((p) => p.trim())
    .filter(Boolean)
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    text,
    columns: bandOrder.length || 1,
    lines: lines.length,
    strategy,
    reordered: strategy !== "native",
  };
}

/** نص ساذج (للمقارنة والتشخيص فقط) */
export function naivePageText(items: TextItemLike[]): string {
  return items
    .map((i) => (typeof i?.str === "string" ? normalizePdfText(i.str) : ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** هل الصفحة بلا نص رقمي كافٍ (صورة ممسوحة)؟ */
export function isScannedPage(text: string, minChars = 24): boolean {
  return readableChars(text) < minChars;
}

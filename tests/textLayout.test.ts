/**
 * اختبارات محرك استخراج النص العربي.
 * التشغيل: npm test  (يستخدم node --test مع تجريد الأنواع)
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isArabicText,
  layoutPageText,
  naivePageText,
  normalizePdfText,
  readableChars,
  scoreArabic,
  visualToLogical,
  type TextItemLike,
} from "../src/lib/textLayout.ts";

/** بناء عنصر نص بموضع وأبعاد */
function item(str: string, x: number, y: number, w = 6, h = 12): TextItemLike {
  return { str, transform: [1, 0, 0, h, x, y], width: w, height: h };
}

/** سطر من كلمات مع توزيع أفقي (كل كلمة عنصر) */
function line(words: string[], x0: number, y: number, gap = 4, wPerChar = 6): TextItemLike[] {
  let x = x0;
  return words.map((w) => {
    const it = item(w, x, y, [...w].length * wPerChar + 1);
    x += [...w].length * wPerChar + gap;
    return it;
  });
}

/** سطر حرفي: كل حرف عنصر، بمواضع تنقص مع التقدم في الكلمة (هندسة PDF العربية الحقيقية) */
function glyphLine(text: string, x0: number, y: number, wPerChar = 6): TextItemLike[] {
  return [...text].map((ch, i) => item(ch, x0 - i * wPerChar, y, wPerChar - 1));
}

/** سطر لاتيني كلاسيكي (يسار → يمين) */
function latinLine(text: string, x0: number, y: number, wPerChar = 6): TextItemLike[] {
  return [...text].map((ch, i) => item(ch, x0 + i * wPerChar, y, wPerChar - 1));
}

test("تطبيع أشكال العرض إلى حروف عادية", () => {
  const wide = "ﺍﻟﻌﺎﺩﺍﺕ"; // أشكال عرض
  assert.equal(normalizePdfText(wide), "العادات");
  assert.equal(normalizePdfText("ﺗﺤﺎﻭﻝ"), "تحاول");
});

test("كشف العربية وعدّ المحارف", () => {
  assert.equal(isArabicText("هذا نص عربي"), true);
  assert.equal(isArabicText("hello world"), false);
  assert.equal(readableChars("مرحبا بالعالم"), 12);
});

test("عكس سلسلة بصرية إلى منطقية يحفظ ترتيب اللاتيني", () => {
  // النص البصري (مقلوب الحروف والترتيب) يعود إلى "ملف PDF جيد"
  assert.equal(visualToLogical("ديج FDP فلم"), "ملف PDF جيد");
});

test("النص الساذج يفشل في الملفات الحرفية (توثيق المشكلة)", () => {
  const items = glyphLine("العادات الذرية", 100, 700);
  const naive = naivePageText(items);
  // النص الساذج يعطي حروفًا مقلوبة مقطوعة بمسافات
  assert.notEqual(naive, "العادات الذرية");
  assert.ok(naive.includes(" "));
});

test("السطر الحرفي: إعادة الترتيب تعطي كلمات صحيحة", () => {
  const items = [
    ...glyphLine("لا ترتفع", 300, 700),
    ...glyphLine("إلى مستوى", 380, 680),
    ...glyphLine("أهدافك", 420, 660),
  ];
  const r = layoutPageText(items, { pageWidth: 600 });
  assert.equal(r.text.replace(/\s+/g, " "), "لا ترتفع إلى مستوى أهدافك");
  assert.ok(scoreArabic(r.text) > 0);
});

test("العلامة التشكيلية تلحق بحرفها الصحيح", () => {
  // في السطر الحرفي: الحرف الأول يمينًا. الشدّة فوق الحرف الثالث (الراء في «مدرستنا»)
  const items = [...glyphLine("مدرستنا", 200, 700)];
  items.push(item("ّ", 200 - 2 * 6, 700, 1));
  const r = layoutPageText(items, { pageWidth: 400 });
  assert.equal(r.text.replace(/\s+/g, " "), "مدرّستنا");
  assert.ok(!/\s[\u0610-\u061A\u064B-\u065F]/.test(r.text), "لا علامة تشكيل بعد مسافة");
});

test("كلمتان متجاورتان تُفصلان بمسافة واحدة", () => {
  const items = [
    { str: "كلمة", transform: [1, 0, 0, 12, 100, 700], width: 30, height: 12 },
    { str: " ", transform: [1, 0, 0, 12, 130, 700], width: 6, height: 12 },
    { str: "أخرى", transform: [1, 0, 0, 12, 136, 700], width: 30, height: 12 },
  ];
  const r = layoutPageText(items, { pageWidth: 400 });
  // سطر من عنصر/عنصرين يبقى بترتيب PDF.js (منطقي أصلًا في أغلب المولّدات)
  assert.equal(r.text, "أخرى كلمة");
});

test("عمودان: يُقرأ كل عمود كاملًا من اليمين لليسار", () => {
  const colRight: TextItemLike[] = [];
  const colLeft: TextItemLike[] = [];
  const rightText = ["العنوان الأول يبدأ", "من هنا ثم يكمل", "سطرًا آخر للتوضيح", "وينتهي في الأسفل."];
  const leftText = ["العنوان الثاني يبدأ", "بعد العمود الأول", "ثم يكمل السطور", "وينتهي أيضًا هنا."];
  rightText.forEach((t, i) => colRight.push(...glyphLine(t, 340, 700 - i * 20)));
  leftText.forEach((t, i) => colLeft.push(...glyphLine(t, 70, 700 - i * 20)));
  const r = layoutPageText([...colRight, ...colLeft], { pageWidth: 620 });
  assert.equal(r.columns, 2, "يجب كشف عمودين");
  const t = r.text.replace(/\s+/g, " ");
  assert.ok(t.indexOf("الأول") < t.indexOf("الثاني"), "العمود الأيمن يقرأ أولًا");
  // السطر الأخير لكل عمود لا يضيع
  assert.match(t, /(وينتهي|ينتهي)/);
});

test("عنوان ممتد لا يكسر اكتشاف الأعمدة", () => {
  const items: TextItemLike[] = [...glyphLine("عنوان طويل نسبيًا في صدر الصفحة", 180, 760)];
  for (let i = 0; i < 4; i++) {
    items.push(...glyphLine(`سطر العمود الأيمن رقم ${i + 1}`, 340, 700 - i * 20));
    items.push(...glyphLine(`سطر العمود الأيسر رقم ${i + 1}`, 70, 700 - i * 20));
  }
  const r = layoutPageText(items, { pageWidth: 620 });
  assert.equal(r.columns, 2);
  assert.ok(r.text.includes("عنوان طويل"));
});

test("أسطر ملتفة تُضم في فقرة واحدة وفقرات منفصلة تفصل", () => {
  const p1 = [
    ...glyphLine("هذه فقرة أولى تمتد", 100, 760),
    ...glyphLine("على أكثر من سطر," , 100, 740),
    ...glyphLine("وتنتهي بنقطة.", 100, 720),
  ];
  const p2 = [
    ...glyphLine("وهذه فقرة ثانية", 100, 640),
    ...glyphLine("مستقلة تمامًا.", 100, 620),
  ];
  const r = layoutPageText([...p1, ...p2], { pageWidth: 400 });
  assert.equal(r.text.split("\n\n").length, 2, "فقرتان لا أكثر");
  assert.ok(r.text.startsWith("هذه فقرة أولى"));
});

test("أرقام الصفحات (ترويسة/تذييل) لا تُحسب نصًا", () => {
  const items = [
    item("١٢", 300, 800, 12, 10),
    ...glyphLine("نص الصفحة الأساسي", 100, 700),
    ...glyphLine("بسطر ثانٍ هنا", 100, 680),
    item("١٣", 300, 40, 12, 10),
  ];
  const r = layoutPageText(items, { pageWidth: 600 });
  assert.ok(!/\b١٢\b/.test(r.text) && !/\b١٣\b/.test(r.text), "لا أرقام صفحات في النص");
  assert.ok(r.text.includes("نص الصفحة"));
});

test("اللاتيني داخل سطر عربي يعود لترتيبه الصحيح", () => {
  // سطر يغلب عليه العربي حتى يُختار المسار العربي، وفيه عنوان لاتيني
  const items = [
    ...glyphLine("هذا كتاب مفيد جدًا في تطوير العادات", 460, 700),
    item("Atomic Habits", 200, 700, 66),
    ...glyphLine("وقد قرأته مرتين", 190, 700),
  ];
  const r = layoutPageText(items, { pageWidth: 600 });
  assert.equal(r.strategy, "items");
  assert.ok(r.text.includes("Atomic Habits"), r.text);
  assert.ok(r.text.startsWith("هذا كتاب"), r.text);
});

test("الأقواس تُعكس بعد القلب", () => {
  const items = [
    ...glyphLine("(ملاحظة", 200, 700),
    ...glyphLine("مهمة)", 120, 700),
  ];
  const r = layoutPageText(items, { pageWidth: 400 });
  assert.equal(r.text.replace(/\s+/g, " "), "(ملاحظة مهمة)");
});

test("صفحة بلا نص تعيد نتيجة فارغة بأمان", () => {
  const r = layoutPageText([], { pageWidth: 600 });
  assert.equal(r.text, "");
  assert.equal(r.lines, 0);
});

test("درجة جودة التمييز بين ترتيب صحيح ومقلوب", () => {
  const good = "هذه الفقرة مكتوبة بالترتيب الصحيح من أجمل ما قرأت";
  const bad = good.split(/\s+/).map((w) => [...w].reverse().join("")).reverse().join(" ");
  assert.ok(scoreArabic(good) > scoreArabic(bad));
});

test("النص اللاتيني يبقى كما هو", () => {
  const items = [
    item("Hello", 100, 700, 30),
    item("world", 140, 700, 30),
    ...line(["and", "some", "arabic"], 180, 700),
  ];
  const r = layoutPageText(items, { pageWidth: 400 });
  assert.equal(r.strategy, "native");
  assert.ok(r.text.startsWith("Hello world"));
});

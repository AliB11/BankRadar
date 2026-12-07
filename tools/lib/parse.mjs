/**
 * ابزارهای نرمال‌سازی متن و اعداد فارسی/عربی.
 *
 * داده‌های بانکی ایرانی با ارقام فارسی، جداکننده هزارگان، «میلیون/میلیارد»
 * و نیم‌فاصله می‌آیند. این ماژول همه را به عدد و متن استاندارد تبدیل می‌کند.
 */

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * تبدیل ارقام فارسی/عربی به لاتین و یکسان‌سازی نویسه‌ها.
 *
 * نکته: نیم‌فاصله (U+200C) حفظ می‌شود چون در فارسی معناساز است و حذف آن
 * واژه‌های مرکب مثل «به‌جا» را به «به جا» تبدیل می‌کند. برای مقایسه و جست‌وجو
 * از foldForMatch استفاده کنید.
 */
export function normalizeText(input) {
  if (input == null) return '';
  return String(input)
    .replace(/[\u200e\u200f\u202a-\u202e]/g, '') // نشانه‌های جهت
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * نرمال‌سازی تهاجمی برای «مقایسه و تطبیق»: نیم‌فاصله، ارقام و علائم حذف می‌شوند.
 * @param {string} input
 */
export function foldForMatch(input) {
  return normalizeText(input)
    .replace(/[\u200c\u200d]/g, ' ')
    .replace(/[«»"'`؛،.,:;!?()[\]{}\-_/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  zwnj: '\u200c', zwj: '\u200d', lrm: '\u200e', rlm: '\u200f',
  ndash: '\u2013', mdash: '\u2014', hellip: '…', raquo: '»', laquo: '«',
};

/**
 * رمزگشایی موجودیت‌های HTML به نویسهٔ اصلی.
 *
 * چرا ضروری است: صفحهٔ منبع پر از «&zwnj;» و «&#8211;» است. اگر موجودیت‌ها
 * رمزگشایی نشوند، متنِ خام موجودیت با esc() در رابط کاربری به‌صورت زبالهٔ
 * «&zwnj;» و «&#۸۲۱۱;» نمایش داده می‌شود. بدتر آنکه تبدیل ارقام فارسی باید
 * «بعد از» رمزگشایی انجام شود؛ در غیر این صورت «&#8211;» به «&#۸۲۱۱;»
 * تبدیل می‌شود و دیگر هیچ رمزگشایی‌ای آن را نمی‌شناسد (خطای واقعی نسخهٔ
 * پیشین منبع دیجی‌شهر).
 *
 * موجودیت‌های عددی با ارقام فارسی/عربی (میراث همان خطا) هم پشتیبانی می‌شوند.
 * @param {string} input
 * @returns {string}
 */
export function decodeEntities(input) {
  let t = String(input ?? '');
  // ارقام فارسی/عربی داخل موجودیت عددی را به لاتین برمی‌گردانیم تا قابل رمزگشایی باشد
  t = t.replace(/&#([۰-۹٠-٩]+);/g, (_, digits) =>
    `&#${digits.replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))};`,
  );
  return t
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _;
    })
    .replace(/&([a-zA-Z][a-zA-Z0-9]*);/g, (raw, name) => NAMED_ENTITIES[name.toLowerCase()] ?? raw);
}

/** ارقام لاتین/عربی به فارسی — قرارداد فیلدهای نمایشی رابط کاربری */
export function faDisplayDigits(input) {
  return String(input ?? '')
    .replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)])
    .replace(/[٠-٩]/g, (d) => PERSIAN_DIGITS[ARABIC_DIGITS.indexOf(d)]);
}

/**
 * نظم‌دهی نشانه‌گذاری متن نمایشی: نقطه‌های تکراری، فاصلهٔ پیش از سجاوندی،
 * فاصله‌های تکراری. نیم‌فاصله (U+200C) دست‌نخورده می‌ماند.
 */
export function tidyPunct(input) {
  return String(input ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/([،؛.!؟:])\1+/g, '$1') // «..» → «.» و «،،» → «،»
    .replace(/\s+([،؛.!؟:])/g, '$1') // فاصلهٔ پیش از سجاوندی
    // فاصلهٔ پس از سجاوندی — به‌جز داخل نام‌های لاتین (دامنه، نشانی):
    // «sobatfund.navidfg.com» و «https://…» نباید شکته شوند.
    .replace(/([،؛:.])(?=[^\s،؛:.!؟\d\u06f0-\u06f9\u0660-\u0669])/g, (punct, _name, offset, str) => {
      const prev = offset > 0 ? str[offset - 1] : '';
      if ((punct === '.' || punct === ':') && /[A-Za-z0-9)]/.test(prev)) return punct;
      return `${punct} `;
    })
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+\./g, '.')
    .trim();
}

/** پاک‌سازی امن متن نمایشی: رمزگشایی موجودیت + نظم‌دهی (بدون تغییر ارقام) */
export function sanitizeDisplayText(input) {
  return tidyPunct(decodeEntities(input));
}

/** متن نمایشی نهایی: پاک‌سازی + ارقام فارسی (قرارداد رابط کاربری) */
export function faDisplayText(input) {
  return faDisplayDigits(sanitizeDisplayText(input));
}

/** حذف تگ‌های HTML و فشرده‌سازی فاصله‌ها */
export function stripTags(html) {
  return normalizeText(
    decodeEntities(
      String(html || '')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' '),
    ),
  );
}

/** تبدیل متن عددی به Number؛ «۲۳.۵»، «۲۳٫۵» و «24/5» پشتیبانی می‌شوند */
export function toNumber(value) {
  const t = normalizeText(value)
    .replace(/[٬,]/g, '') // جداکنندهٔ هزارگان
    .replace(/٫/g, '.') // ممیز فارسی
    .replace(/\//g, '.')
    .replace(/[^\d.\-]/g, '');
  const n = Number.parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

/** ضریب فارسی برای مبالغ */
const MULTIPLIERS = [
  { re: /تریلیون/, mult: 1e12 },
  { re: /(میلیارد|میليارد)/, mult: 1e9 },
  { re: /(میلیون)/, mult: 1e6 },
  { re: /(هزار)/, mult: 1e3 },
];

/**
 * استخراج مبلغ تومانی از متن فارسی.
 * «۳۰۰ میلیون تومان» → 300000000 ، «۱.۵ میلیارد» → 1500000000
 * @param {string} text
 * @returns {number|null}
 */
export function parseTomanAmount(text) {
  const t = normalizeText(text).replace(/[٬,]/g, '').replace(/٫/g, '.');
  const m = t.match(/(\d+(?:\.\d+)?)\s*(تریلیون|میلیارد|میلیون|هزار)?/);
  if (!m) return null;

  // «۵۰٪ قیمت خودرو» یعنی سقف نسبی، نه ۵۰ تومان.
  //
  // این تمایز حیاتی است: بعضی بانک‌ها سقف وام را کسر از قیمت کالا تعریف
  // می‌کنند («معادل ۵۰ درصد قیمت خودرو»). اگر عدد را مبلغ فرض کنیم، سقفی
  // تولید می‌شود که هزار مرتبه کوچک‌تر از واقعیت است و رابط دچار تناقض
  // می‌شود (حداقل مبلغ از سقف بیشتر درمی‌آید). در چنین حالتی سقف عددی
  // نداریم؛ متن توضیحی جداگانه نگه داشته می‌شود.
  const after = t.slice(m.index + m[0].length);
  if (/^\s*(٪|%|درصد|در\s*صد)/.test(after)) return null;

  let value = Number.parseFloat(m[1]);
  if (!Number.isFinite(value)) return null;
  const unit = m[2];
  if (unit) {
    const found = MULTIPLIERS.find((x) => x.re.test(unit));
    if (found) value *= found.mult;
  }
  // عدد بدون واحد (مثل «۲» از «۲ ضامن» یا شمارش ردیف) مبلغ نیست؛ وگرنه مبلغی
  // چند صد هزار برابر کوچک‌تر از واقعیت منتشر می‌شود (کف منطقی: هزار تومان).
  if (!unit && value < 1000) return null;
  return Math.round(value);
}

/**
 * همه مبالغ موجود در یک متن را برمی‌گرداند.
 * @param {string} text
 * @returns {number[]}
 */
export function parseAllAmounts(text) {
  const t = normalizeText(text).replace(/,/g, '');
  const out = [];
  const re = /(\d+(?:\.\d+)?)\s*(تریلیون|میلیارد|میلیون|هزار)?/g;
  let m;
  while ((m = re.exec(t)) !== null) {
    let value = Number.parseFloat(m[1]);
    if (!Number.isFinite(value)) continue;
    if (m[2]) {
      const found = MULTIPLIERS.find((x) => x.re.test(m[2]));
      if (found) value *= found.mult;
    }
    out.push(Math.round(value));
  }
  return out;
}

/**
 * نرخ‌های درصدی موجود در متن را استخراج می‌کند.
 * @param {string} text
 * @returns {number[]}
 */
export function parseRates(text) {
  const t = normalizeText(text).replace(/٫/g, '.').replace(/(\d)\/(\d)/g, '$1.$2');
  const out = [];
  const re = /(\d{1,3}(?:\.\d{1,2})?)\s*(?:درصد|٪|%)/g;
  let m;
  while ((m = re.exec(t)) !== null) {
    const n = Number.parseFloat(m[1]);
    if (Number.isFinite(n) && n >= 0 && n <= 100) out.push(n);
  }
  return out;
}

/**
 * اعتبار تقویمی یک تاریخ میلادی (نه فقط شکل رشته).
 * Date.UTC برای «2026-02-31» به ۳ مارس سرریز می‌کند؛ بازسازی و مقایسهٔ
 * سه جزء جلوی تاریخ‌های ناممکن را می‌گیرد.
 */
export function validYmd(year, month, day) {
  if (![year, month, day].every(Number.isInteger)) return false;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

/**
 * تعداد روزهای کامل گذشته از یک تاریخ ISO.
 * هر دو سر مقایسه به نیمه‌شب UTC نرمال می‌شوند تا نتیجه به ساعت اجرا وابسته نباشد.
 */
export function daysSince(iso, now = new Date()) {
  const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return Infinity;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!validYmd(y, mo, d)) return Infinity;
  const target = Date.UTC(y, mo - 1, d);
  const todayMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.floor((todayMs - target) / 86_400_000));
}

/** تاریخ امروز به شکل YYYY-MM-DD در تقویم میلادی */
export function today(offsetHours = 3.5) {
  const d = new Date(Date.now() + offsetHours * 3_600_000);
  return d.toISOString().slice(0, 10);
}

/** جدیدترین تاریخ ISO از میان چند مقدار */
export function mostRecentDate(...dates) {
  let best = null;
  for (const d of dates) {
    if (!d || typeof d !== 'string') continue;
    const iso = d.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
    if (!best || iso > best) best = iso;
  }
  return best;
}

/** شناسه امن از متن فارسی */
export function slugify(input) {
  const t = foldForMatch(input);
  const known = {
    'بانک توسعه صادرات ایران': 'tosee-saderat',
    'بانک توسعه صادرات': 'tosee-saderat',
    'بانک صادرات ایران': 'saderat',
    'بانک صادرات': 'saderat',
    'بانک ملی ایران': 'melli',
    'بانک ملی': 'melli',
    'بانک ملت': 'mellat',
    'بانک تجارت': 'tejarat',
    'بانک سپه': 'sepah',
    'بانک پاسارگاد': 'pasargad',
    'بانک سامان': 'saman',
    'بانک پارسیان': 'parsian',
    'بانک اقتصاد نوین': 'eghtesad-novin',
    'بانک کارآفرین': 'karafarin',
    'بانک رفاه کارگران': 'refah',
    'بانک رفاه': 'refah',
    'بانک مسکن': 'maskan',
    'بانک کشاورزی': 'keshavarzi',
    'بانک شهر': 'shahr',
    'بانک سینا': 'sina',
    'بانک دی': 'day',
    'کارگزاری بانک آینده': 'ayandeh-brokerage',
    'بانک آینده': 'ayandeh',
    'بانک گردشگری': 'gardeshgari',
    'بانک ایران زمین': 'iran-zamin',
    'بانک خاورمیانه': 'middle-east',
    'بانک سرمایه': 'sarmayeh',
    'بانک قرض الحسنه رسالت': 'resalat',
    'بانک رسالت': 'resalat',
    'بانک قرض الحسنه مهر ایران': 'mehr-iran',
    'بانک مهر ایران': 'mehr-iran',
    'بانک توسعه تعاون': 'tosee-taavon',
    'بانک صنعت و معدن': 'sanat-madan',
    'پست بانک ایران': 'post',
    'پست بانک': 'post',
    'بانک مشترک ایران و ونزوئلا': 'iran-venezuela',
    'بانک ایران و ونزوئلا': 'iran-venezuela',
    'موسسه اعتباری ملل': 'mellal',
    'مؤسسه اعتباری ملل': 'mellal',
    'موسسه اعتباری نور': 'noor',
    'مؤسسه اعتباری نور': 'noor',
    'بانک مرکزی جمهوری اسلامی ایران': 'cbi',
    'بانک مرکزی': 'cbi',
    'بلوبانک': 'blubank',
    'ویپاد': 'vipad',
    'بانکینو': 'bankino',
    'توبانک': 'tobank',
    'ازکی وام': 'azkivam',
    'دیجی پی': 'digipay',
    'اسنپ پی': 'snapppay',
    'کاریزماپی': 'charisma',
    'کاریزما': 'charisma',
    'الوپی': 'alopay',
    'اوانو': 'ewano',
    'باکالا': 'bakala',
    'وان ایکس وام': '1xvam',
    'گرین پی': 'keshavarzi',
    'صندوق کارآفرینی امید': 'omid-fund',
    'غیر بانکی': 'omid-fund',
  };
  const folded = foldForMatch(input);
  for (const [fa, id] of Object.entries(known)) {
    if (folded.includes(foldForMatch(fa))) return id;
  }
  return (
    t
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'unknown'
  );
}

/* ------------------------------------------------------------------ */
/* بانک‌های ادغام‌شده / منحل‌شده                                        */
/* ------------------------------------------------------------------ */

/**
 * شناسه‌های بانک‌ها و مؤسساتی که ادغام یا منحل شده‌اند و دیگر وجود خارجی ندارند.
 * محصولات بانکی آن‌ها نباید در کاتالوگ باقی بمانند یا توسط خط لوله خودکار بازآفرینی شوند.
 * نهادهای مستقل بازار سرمایه (مانند «کارگزاری بانک آینده») بانک نیستند و جداگانه رصد می‌شوند.
 */
export const DEFUNCT_BANK_IDS = Object.freeze(new Set(['ayandeh']));

/**
 * آیا نام، شناسه یا رکورد داده‌شده متعلق به یک بانک ادغام‌شده/منحل‌شده است؟
 * @param {string|object|null|undefined} input
 * @returns {boolean}
 */
export function isDefunctBank(input) {
  if (!input) return false;
  if (typeof input === 'object') {
    const id = input.bankId ?? (input.category ? null : input.id);
    if (id && DEFUNCT_BANK_IDS.has(String(id).toLowerCase())) return true;
    return isDefunctBank(input.bank ?? (input.category ? null : input.name));
  }
  const folded = foldForMatch(input);
  if (!folded) return false;
  if (DEFUNCT_BANK_IDS.has(folded)) return true;
  // نهادهای مستقل بازار سرمایه (کارگزاری، سبدگردان، تأمین سرمایه) بانک نیستند
  if (/^(کارگزاری|سبدگردان|تامین سرمایه|تأمین سرمایه)(?:\s|$)/.test(folded)) return false;
  if (/\bbrokerage\b/.test(folded)) return false;
  if (DEFUNCT_BANK_IDS.has(slugify(input))) return true;
  return folded === 'آینده' || /\bayandeh\b/.test(folded);
}

/* ------------------------------------------------------------------ */
/* تطبیق نام بانک و ساخت شناسه لاتین (پیش‌تر در sync-weekly)             */
/* ------------------------------------------------------------------ */

export function matchBank(rawBankName, bankList = []) {
  if (!rawBankName) return { id: 'unknown', name: 'نامشخص' };
  const folded = foldForMatch(rawBankName);

  for (const b of bankList) {
    if (foldForMatch(b.name) === folded) return b;
    if (Array.isArray(b.aliases)) {
      for (const alias of b.aliases) {
        if (foldForMatch(alias) === folded) return b;
      }
    }
  }

  // بانک ادغام‌شده نباید از مسیر تطبیق زیررشته‌ای به نهاد مستقل دیگری (مثل
  // کارگزاری همنام) بچسبد؛ همان شناسه اصلی برگردانده می‌شود تا خط لوله آن را کنار بگذارد.
  if (isDefunctBank(rawBankName)) return { id: slugify(rawBankName), name: rawBankName.trim() };

  // جست‌وجوی تطبیق زیررشته‌ای با دو محافظ:
  //   ۱. واژه‌های عام (مثل «بانک») نباید به‌صورت تصادفی به نخستین بانک فهرست
  //      بچسبند؛ هم به‌عنوان ورودی و هم به‌عنوان نام بانک نادیده گرفته می‌شوند.
  //   ۲. از میان چند نامزد، بلندترین تطبیق انتخاب می‌شود تا نتیجه به ترتیب
  //      فهرست وابسته نباشد.
  const GENERIC = new Set(['بانک', 'مؤسسه', 'موسسه', 'اعتباری', 'قرض الحسنه', 'ایران', 'اسلامی', 'کارگزاری', 'صندوق']);
  if (GENERIC.has(folded)) return { id: slugify(rawBankName), name: rawBankName.trim() };

  // نام‌های مدیر (تأمین سرمایه، سبدگردان، …) نباید با نام مستعار کوتاهِ یک
  // بانک دیگر گره بخورند: «تأمین سرمایه نوین» ≠ «بانک سرمایه» و «سبدگردان
  // کارا» ≠ «گروه مالی کاریزما». تطبیق کامل نام/مستعار بالا دست‌نخورده است.
  const MANAGER_PREFIX = /^(?:تأمین|تامین|سبدگردان|مشاور|گروه|شرکت|کارگزاری)\s/;
  const rawIsManager = MANAGER_PREFIX.test(folded);

  let best = null;
  let bestLen = 0;
  const consider = (b, raw, isAlias = false) => {
    const needle = foldForMatch(raw);
    if (!needle || GENERIC.has(needle)) return;
    // تطبیق زیررشته‌ای فقط با نام کامل/مستعار بلند برای نام‌های مدیر مجاز است.
    if (rawIsManager && isAlias && needle.length < 10) return;
    const hit = folded.includes(needle) || needle.includes(folded);
    if (hit && needle.length > bestLen) {
      best = b;
      bestLen = needle.length;
    }
  };
  for (const b of bankList) {
    consider(b, b.name);
    if (Array.isArray(b.aliases)) {
      for (const alias of b.aliases) consider(b, alias, true);
    }
  }
  if (best) return best;

  return { id: slugify(rawBankName), name: rawBankName.trim() };
}

/**
 * ساخت شناسه لاتین معتبر برای رکورد ورودی.
 *
 * slugify نام‌های فارسی ناشناخته را با حروف فارسی برمی‌گرداند (که برای نام بانک
 * خوب است) اما شناسه محصول باید با الگوی `^[a-z0-9][a-z0-9-]*$` بخواند وگرنه
 * اعتبارسنجی داده، کل درون‌ریزی را رد می‌کند. برای بخش فارسی، اثر انگشت پایدار
 * ساخته می‌شود تا دو محصول متفاوت شناسه یکسان نگیرند.
 */
export function makeLatinId(bankId, productTitle) {
  const h = [...foldForMatch(productTitle)].reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7);
  const head = `${slugify(bankId)}-${slugify(productTitle)}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const tail = h.toString(36);
  return (head && /^[a-z0-9]/.test(head) ? `${head}-${tail}` : `imp-${tail}`).slice(0, 60);
}

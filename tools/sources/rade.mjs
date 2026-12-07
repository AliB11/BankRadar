/**
 * منبع: رده (rade.ir) — مرجع مقایسه وام و خدمات بانکی ایران.
 *
 * مزیت این منبع ساختار ماشین‌خوان است: صفحات وام یک جدول مشخصات با برچسب‌های
 * ثابت دارند («نرخ سود وام»، «سقف وام»، «نوع ضمانت»، …) و فهرست کامل صفحات از
 * loan-sitemap.xml قابل کشف است. بنابراین استخراج بر پایه «برچسب» انجام می‌شود
 * نه سلکتور CSS؛ این روش در برابر تغییر قالب سایت مقاوم است.
 */

import { get, pool, runSource, unwrapPool } from '../lib/http.mjs';
import { foldForMatch, isDefunctBank, normalizeText, parseRates, parseTomanAmount, slugify, stripTags, toNumber } from '../lib/parse.mjs';
import { parseJalaliDate } from '../lib/jalali.mjs';

export const BASE = 'https://www.rade.ir';
const SITEMAP = `${BASE}/loan-sitemap.xml`;

/** نگاشت نوع وام، سپرده و خرید اقساطی رده به دسته‌بندی سامانه */
const CATEGORY_MAP = {
  'loan-interest-free-loan': { category: 'loans', subcategory: 'qarz', label: 'قرض‌الحسنه' },
  'loan-qarz-ol-hasaneh-loan': { category: 'loans', subcategory: 'qarz', label: 'قرض‌الحسنه' },
  'loan-cash-loan': { category: 'loans', subcategory: 'cash', label: 'وام نقدی' },
  'loan-cash-facility': { category: 'loans', subcategory: 'cash', label: 'وام نقدی' },
  'loan-instant-loan': { category: 'credit', subcategory: 'digital-loan', label: 'وام فوری' },
  'loan-no-guarantor-loans': { category: 'credit', subcategory: 'no-guarantor', label: 'بدون ضامن' },
  'loan-goods-loan': { category: 'credit', subcategory: 'bnpl', label: 'وام کالا' },
  'loan-consumer-loan': { category: 'credit', subcategory: 'bnpl', label: 'خرید کالا و خدمات' },
  'loan-credit-card': { category: 'credit', subcategory: 'credit-card', label: 'کارت اعتباری' },
  'loan-deposit-facility': { category: 'loans', subcategory: 'deposit-backed', label: 'وام با سپرده' },
  'loan-car-loan': { category: 'loans', subcategory: 'car', label: 'وام خودرو' },
  'loan-home-repair-loans': { category: 'loans', subcategory: 'housing', label: 'تعمیر مسکن' },
  'loan-housing-loans': { category: 'loans', subcategory: 'mortgage', label: 'مسکن' },
  'loan-mortgage': { category: 'loans', subcategory: 'mortgage', label: 'وام مسکن' },
  'loan-marriage-loan': { category: 'loans', subcategory: 'marriage', label: 'وام ازدواج' },
  'loan-self-employment-loan': { category: 'loans', subcategory: 'self-employment', label: 'وام خوداشتغالی' },
  'loan-student-loan': { category: 'loans', subcategory: 'student', label: 'وام دانشجویی' },
  'bank-account-certificate-deposit': { category: 'deposits', subcategory: 'certificate', label: 'گواهی سپرده' },
  'bank-account-special-deposit': { category: 'deposits', subcategory: 'premium', label: 'سپرده ویژه' },
  'bank-account-time-deposit': { category: 'deposits', subcategory: 'term', label: 'سپرده بلندمدت' },
  'bank-account-short-savings': { category: 'deposits', subcategory: 'short-term', label: 'سپرده کوتاه‌مدت' },
  'bank-account-account-passive': { category: 'deposits', subcategory: 'qarz', label: 'سپرده قرض‌الحسنه پس‌انداز' },
  'bank-account-checking-account': { category: 'deposits', subcategory: 'current', label: 'سپرده جاری' },
  installment: { category: 'credit', subcategory: 'bnpl', label: 'خرید اقساطی' },
};

/** برچسب‌های جدول مشخصات که باید استخراج شوند */
const LABELS = [
  'نام وام',
  'نام حساب',
  'نام',
  'بانک',
  'نام بانک',
  'نوع وام',
  'نرخ سود وام',
  'سقف سود',
  'سود',
  'نرخ موثر',
  'مجموع سود وام',
  'کف وام',
  'حداقل اعتبار',
  'حداقل موجودی',
  'سقف وام',
  'حداکثر اعتبار',
  'مبلغ قسط',
  'مجموع وام و سود',
  'حداکثر زمان بازپرداخت',
  'حداکثر دوره بازپرداخت',
  'مدت سپرده‌گذاری',
  'نیاز به سپرده',
  'نیاز به سپرده جداگانه',
  'نوع حساب سپرده',
  'ثبت‌نام آنلاین',
  'ثبت نام آنلاین',
  'امکان گشایش غیرحضوری',
  'قابلیت برداشت',
  'مسدودی سپرده',
  'مدت زمان مسدودی سپرده',
  'مدت زمان خواب سپرده',
  'حداقل مبلغ سپرده',
  'نرخ سود سپرده',
  'نرخ سود سپرده پس از وام',
  'هزینه فرصت مسدودی',
  'نسبت مبلغ وام به میزان سپرده',
  'حساب سپرده لازم',
  'نوع ضمانت',
  'هزینه‌های جانبی',
  'سایر شرایط',
  'وضعیت',
  'توضیحات',
];

/** مجموعه برچسب‌های مجاز به شکل تاشده (نیم‌فاصله‌ناوابسته) */
const LABEL_SET = new Set(LABELS.map((l) => foldForMatch(l)));

/**
 * سطرهای جدول HTML را به نگاشت برچسب→مقدار تبدیل می‌کند.
 * @param {string} html
 * @returns {Record<string,string>}
 */
/**
 * خواندن یک ردیف از جدول مشخصات، مستقل از نیم‌فاصله.
 *
 * صفحه‌های رده در جای نیم‌فاصله (U+200C) ناسازگارند؛ «هزینه‌های جانبی» در یک
 * صفحه و «هزینه های جانبی» در صفحه دیگر. اگر برچسب را عیناً جست‌وجو کنیم،
 * بی‌سروصدا داده از دست می‌رود. این تابع هر دو حالت را یکی می‌کند.
 *
 * @param {Record<string,string>} spec خروجی extractSpecTable
 * @param {string} label نام برچسب
 * @param {'value'|'detail'|'raw'} [part]
 */
export function specSel(spec, label, part = 'value') {
  const key = part === 'raw' ? foldForMatch(label) : `${foldForMatch(label)}__${part === 'detail' ? 'detail' : 'value'}`;
  return spec[key] ?? '';
}

export function extractSpecTable(html) {
  const out = {};
  const rows = String(html).match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];

  for (const row of rows) {
    const cells = row.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi);
    if (!cells || cells.length < 2) continue;

    // کلید با foldForMatch نرمال می‌شود تا تفاوت نیم‌فاصله و فاصله در برچسب
    // (مثلاً «هزینه‌های جانبی» در برابر «هزینه های جانبی») باعث حذف ردیف نشود.
    const label = foldForMatch(stripTags(cells[0]));
    if (!LABEL_SET.has(label)) continue;

    // مقدار اصلی = بخش قبل از <br>، توضیح = بقیه
    const valueHtml = cells.slice(1).join(' ');
    const [valuePart, ...restParts] = valueHtml.split(/<br\s*\/?>/i);
    const value = normalizeText(stripTags(valuePart ?? ''));
    const detail = normalizeText(stripTags(restParts.join(' ')));
    out[label] = detail ? `${value} — ${detail}` : value;
    out[`${label}__value`] = value;
    out[`${label}__detail`] = detail;
  }
  return out;
}

/**
 * استخراج عنوان صفحه از تگ h1
 * @param {string} html
 */
export function extractTitle(html) {
  const h1 = String(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1) return normalizeText(stripTags(h1[1]));
  const og = String(html).match(
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
  );
  return og ? normalizeText(og[1]) : '';
}

/**
 * مرتب‌سازی فاصله در متنی که برای نمایش به کاربر می‌رود.
 * صفحه‌های رده عدد و یکا را بی‌فاصله می‌نویسند («100میلیون تومان»).
 */
export function tidyLabel(text) {
  return normalizeText(String(text ?? ''))
    // ارقام فارسی هم پشتیبانی می‌شوند؛ صفحه‌ها یکدست نیستند
    .replace(/([\d۰-۹])(?=(?:میلیون|میلیارد|هزار|ماه|ماهه|٪|%))/g, '$1 ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * تبدیل «نسبت مبلغ وام به میزان سپرده» به عدد درصدی.
 * صفحه‌ها هم «۱۰۰ ٪» و هم «نامشخص» و هم رشته خالی می‌نویسند؛ در حالت نامعلوم
 * باید null برگردد تا با «نسبت نامعلوم» مثل «نسبت مخالف ۱۰۰٪» رفتار نشود.
 *
 * @param {string} text
 * @returns {number|null}
 */
export function parseRatioPercent(text) {
  const t = normalizeText(text);
  if (!t || /نامشخص|متغیر|ندارد|^\s*$/.test(t)) return null;
  const m = t.match(/([\d]+(?:[.,]\d+)?)\s*٪?/);
  if (!m) return null;
  const n = Number(m[1].replace(',', ''));
  return Number.isFinite(n) && n > 0 && n <= 100_000 ? n : null;
}

/** تبدیل مقدار «حداکثر زمان بازپرداخت» به تعداد ماه */
export function parseTermMonths(text) {
  const t = normalizeText(text);
  const months = t.match(/(\d{1,3})\s*ماه/);
  if (months) return Number(months[1]);
  const years = t.match(/(\d{1,2})\s*(?:سال|ساله)/);
  if (years) return Number(years[1]) * 12;
  return null;
}

/** آیا متن یا مسیر شاهد کارمزد است؟ نرخ کم به‌تنهایی کافی نیست. */
export function isFeeBased(url, title, meta, rate, rateText = '') {
  if (meta.category !== 'loans' || (rate != null && rate >= 20)) return false;
  // کم‌بودن عدد به‌تنهایی دلیل کارمزد بودن یا قرض‌الحسنه بودن نیست.
  // اگر جدول صریحاً سود بگوید، مسیر یا نام محصول نباید آن را نقض کند.
  if (/(?:نرخ\s*)?سود(?:\s*(?:این\s*)?(?:وام|تسهیلات))?\s*(?:معادل|برابر|:)?\s*\d/.test(normalizeText(rateText))) return false;
  return /قرض[\s\u200c]*الحسنه|interest-free-loan|loan-marriage-loan/i.test(`${url} ${title}`)
    || /کارمزد/.test(rateText);
}

/**
 * حدس دسته‌بندی از مسیر URL
 * @param {string} url
 */
export function categoryFromUrl(url) {
  for (const [slug, meta] of Object.entries(CATEGORY_MAP)) {
    if (url.includes(`/${slug}/`)) return meta;
  }
  return { category: 'loans', subcategory: 'other', label: 'تسهیلات' };
}

/** محاسبه امتیاز «مزیت مالی» بر پایه نرخ و نوع محصول (۰ تا ۱۰۰) */
export function benefitFromRate(rate, category) {
  if (rate == null) return 50;
  // برای تسهیلات و اعتبار: نرخ کمتر = مزیت بیشتر نسبت به سقف ۲۳٪
  if (category === 'loans' || category === 'credit') {
    const capped = Math.min(rate, 30);
    return Math.round(Math.max(5, Math.min(100, 100 - (capped / 23) * 45)));
  }
  // برای سپرده: نرخ بیشتر = مزیت بیشتر نسبت به سقف ۲۳٪
  const capped = Math.min(rate, 30);
  return Math.round(Math.max(5, Math.min(100, (capped / 23) * 60)));
}

/**
 * تبدیل یک صفحه وام رده به رکورد استاندارد سامانه.
 * @param {string} url
 * @param {string} html
 * @returns {object|null}
 */
export function mapToProduct(url, html) {
  const spec = extractSpecTable(html);
  const productTitle = specSel(spec, 'نام وام') || specSel(spec, 'نام حساب') || specSel(spec, 'نام');
  const bankField = specSel(spec, 'بانک') || specSel(spec, 'نام بانک');
  if (!productTitle && !bankField) return null;

  const meta = categoryFromUrl(url);
  const title = productTitle || extractTitle(html);
  const bank = bankField || (meta.category === 'credit' && productTitle ? productTitle : 'نامشخص');
  const rawBankId = slugify(bank);
  const bankId = /^[a-z0-9][a-z0-9-]*$/.test(rawBankId) ? rawBankId : undefined;
  if (isDefunctBank({ bank, bankId })) return null;

  const rateRaw =
    specSel(spec, 'نرخ سود وام', 'raw') ||
    specSel(spec, 'سقف سود', 'raw') ||
    specSel(spec, 'سود', 'raw') ||
    specSel(spec, 'نرخ موثر', 'raw');
  const rateList = parseRates(rateRaw);
  // صفر در جدول با «نامشخص» متفاوت است. فقط اگر توضیح صریحاً کارمزد همین
  // وام را صفر بداند و جدول عددی نداشته باشد، مقدار صفر را می‌پذیریم.
  const description = normalizeText(specSel(spec, 'توضیحات', 'raw'));
  const zeroFeeInDescription = /کارمزد\s*(?:آن|این\s*(?:وام|تسهیلات))?\s*(?:برابر\s*با|معادل|:|،|است)?\s*(?:صفر|0)(?:\s*(?:درصد|٪))/.test(description);
  const rate = rateList.length ? rateList[0] : /ندارد|صفر|بدون\s*(?:سود|کارمزد)/.test(rateRaw) || zeroFeeInDescription ? 0 : null;

  const maxRaw = specSel(spec, 'سقف وام') || specSel(spec, 'حداکثر اعتبار');
  const minRaw = specSel(spec, 'کف وام') || specSel(spec, 'حداقل موجودی') || specSel(spec, 'حداقل اعتبار');
  const termRaw =
    specSel(spec, 'حداکثر زمان بازپرداخت') ||
    specSel(spec, 'حداکثر دوره بازپرداخت') ||
    specSel(spec, 'مدت سپرده‌گذاری');

  const maxAmount = parseTomanAmount(maxRaw);
  const minAmount = parseTomanAmount(minRaw);
  const installment = parseTomanAmount(specSel(spec, 'مبلغ قسط'));
  const termMonths = parseTermMonths(termRaw);
  const depositRate = parseRates(specSel(spec, 'نرخ سود سپرده', 'raw'));

  const maxDetail = specSel(spec, 'سقف وام', 'detail') || specSel(spec, 'حداکثر اعتبار', 'detail');
  const guarantee = specSel(spec, 'نوع ضمانت');
  const explicitlyNoGuarantor = /بدون\s*ضامن|عدم\s*نیاز\s*به\s*ضامن/.test(guarantee);
  const hasGuarantor = /ضامن/.test(guarantee) && !explicitlyNoGuarantor;
  // «ندارد» شامل «دارد» است؛ ابتدا نفی را کنار می‌گذاریم و بعد مثبت را می‌سنجیم.
  const depositNeedRaw = specSel(spec, 'نیاز به سپرده');
  const needsDeposit = !/ندارد|خیر|بدون|ممنوع/.test(depositNeedRaw) && /بله|دارد|الزام/.test(depositNeedRaw);

  // ── سقف مشروط ──────────────────────────────────────────────────────────
  // اگر خود صفحه بگوید سقف بر پایه رتبه اعتباری، میانگین حساب یا نسبت سپرده
  // تعیین می‌شود، سقف یک «حق قطعی» نیست و نباید در مقایسه برنده اعلام شود.
  const ratioRaw = specSel(spec, 'نسبت مبلغ وام به میزان سپرده', 'raw');
  const ratioNum = parseRatioPercent(ratioRaw);

  // «نامشخص» یعنی نسبت سپرده نامعلوم است، نه اینکه مخالف ۱۰۰ باشد.
  // پیش‌تر همین اشتباه باعث می‌شد بیشتر رکوردهای خودکار مشروط علامت بخورند.
  const ratioImpliesContingent = ratioNum != null && Math.abs(ratioNum - 100) > 1;

  const ceilingContingent =
    /اعتباری|میانگین|معدل|سابقه|ضوابط|امتیاز|شرکت|تعاونی|ارزش|درصد/.test(maxDetail) ||
    ratioImpliesContingent ||
    /رتبه\s*اعتباری|حسب\s*امتیاز|معدل\s*حساب|میانگین\s*(?:حساب|موجودی)/.test(specSel(spec, 'توضیحات', 'raw'));

  // ── سقف بی‌معنا: بسته چند‌طرحی ─────────────────────────────────────────
  // صفحه‌هایی مانند «طرح ایرانیار» یک بسته ۹ وامی‌اند و سقف نوشته‌شده
  // (مثلاً ۱۰۰ میلیارد تومان برای کارگزاری‌ها) به هیچ محصول منفردی تعلق
  // ندارد. ثبت آن به‌عنوان سقف یک محصول، جدول مقایسه را بی‌معنا می‌کند.
  const descFull = normalizeText(specSel(spec, 'توضیحات', 'value'));
  const descDetail = normalizeText(specSel(spec, 'توضیحات', 'detail'));
  const planMentions = (descFull + ' ' + descDetail).match(/طرح\s+[\u0600-\u06FF]{3,}/g) ?? [];
  const distinctPlans = new Set(planMentions.map((x) => foldForMatch(x))).size;
  const multiPlan =
    distinctPlans >= 4 ||
    /طرح‌های\s*مختلف|شامل\s*\d+\s*وام|بسته\s*\d+\s*وام/.test(maxDetail + ' ' + descFull);

  const amountIsMeaningful = !multiPlan && maxAmount != null;

  // «آخرین به‌روز رسانی» و «آخرین به روز رسانی» هر دو دیده می‌شوند؛
  // [\s\u200c\u200d]* نیم‌فاصله و نیم‌فاصله مجازی را هم می‌پذیرد.
  const updatedRaw = normalizeText(stripTags(html)).match(
    /آخرین[\s\u200c\u200d]*به[\s\u200c\u200d]*روز[\s\u200c\u200d]*رسانی[\s\u200c\u200d]*:?[\s\u200c\u200d]*([^|]{4,40})/,
  );
  const lastUpdated = parseJalaliDate(updatedRaw?.[1]) || null;

  const slug = url.replace(BASE, '').replace(/\/$/, '').split('/').filter(Boolean).pop() || '';
  const numericId = slug.match(/^(\d+)/)?.[1] || slug.slice(0, 24);
  const id = `rade-${numericId}`.replace(/[^a-z0-9-]/g, '-').toLowerCase();
  const checked = new Date().toISOString().slice(0, 10);

  // توضیحات صفحه چند پاراگراف جداشده با <br> است. اگر فقط بخش «detail» را
  // برداریم، متن از میان می‌رود و توضیح ناقص می‌ماند؛ پس هر دو بخش با هم
  // ترکیب می‌شوند.
  const descParts = [specSel(spec, 'توضیحات', 'value'), specSel(spec, 'توضیحات', 'detail')]
    .map(normalizeText)
    .filter(Boolean);

  const isDeposit = meta.category === 'deposits';
  const onlineOpening = specSel(spec, 'امکان گشایش غیرحضوری');
  // «ندارد» نباید به‌خاطر اشتراک رشته‌ای با «دارد» مثبت خوانده شود.
  const onlineOpeningPositive =
    !/ندارد|خیر|بدون|ممنوع/.test(onlineOpening) &&
    /بله|دارد|آنلاین|اپلیکیشن|غیرحضوری/.test(onlineOpening);

  return {
    id,
    bank,
    ...(bankId ? { bankId } : {}),
    product: title,
    category: meta.category,
    subcategory: meta.subcategory,
    rate: rate ?? (depositRate[0] ?? 0),
    rateKnown: rate != null || depositRate.length > 0,
    rateKind: isDeposit ? (rate === 0 ? 'none' : 'profit') : isFeeBased(url, title, meta, rate, rateRaw) ? 'fee' : 'profit',
    ...(isFeeBased(url, title, meta, rate, rateRaw) && !/قرض[\s\u200c]*الحسنه|interest-free-loan|loan-marriage-loan/i.test(`${url} ${title}`) ? { feeModel: 'unknown' } : {}),
    rateLabel: rate != null ? `${isFeeBased(url, title, meta, rate, rateRaw) ? 'کارمزد' : 'سود'} ${rate}٪` : depositRate.length ? `سود ${depositRate[0]}٪` : 'نامشخص',
    regulatory: false,
    benefit: benefitFromRate(rate, meta.category),
    minAmount: multiPlan ? null : minAmount,
    maxAmount: amountIsMeaningful ? maxAmount : null,
    amountLabel: tidyLabel(maxRaw || minRaw) || 'نامشخص',
    // در بسته چند‌طرحی، مدت بازپرداخت هم بین طرح‌ها متفاوت است
    termMonths: multiPlan ? null : termMonths,
    termLabel: tidyLabel(termRaw) || 'نامشخص',
    ceilingContingent: ceilingContingent || multiPlan,
    multiPlan,
    speed: 60,
    digital: onlineOpeningPositive || /آنلاین|اپلیکیشن|غیرحضوری/.test(descParts.join(' ')) ? 85 : 60,
    friction: isDeposit ? 85 : hasGuarantor ? 50 : needsDeposit ? 60 : 72,
    collateral: isDeposit ? 'بدون وثیقه' : guarantee || specSel(spec, 'نوع ضمانت', 'detail') || 'نامشخص',
    collateralKind: isDeposit ? 'none' : hasGuarantor ? 'guarantor' : needsDeposit ? 'deposit-block' : /اعتبارسنجی|بدون\s*ضامن/.test(guarantee) ? 'credit-score' : 'mixed',
    audience: isDeposit ? 'سپرده‌گذاران بانکی' : 'متقاضیان تسهیلات بانکی',
    desc: (descParts.join(' ') || title).slice(0, 700),
    tags: [meta.label, bank.replace(/^بانک\s*/, '')].filter(Boolean),
    requirements: [
      guarantee && `ضمانت: ${guarantee}`,
      needsDeposit && `نیاز به سپرده: ${specSel(spec, 'حداقل مبلغ سپرده') || 'دارد'}`,
      specSel(spec, 'هزینه‌های جانبی') && `هزینه جانبی: ${specSel(spec, 'هزینه‌های جانبی')}`,
      installment && `قسط تقریبی: ${installment.toLocaleString('en-US')} تومان`,
    ].filter(Boolean),
    // بسته چند‌طرحی نمی‌تواند «ارقام قطعی» داشته باشد
    confidence: multiPlan ? 'low' : 'medium',
    autoDiscovered: true,
    sourceKind: 'aggregator',
    // تاریخ انتشار یا ویرایش نامعلوم را با تاریخ مشاهده جعل نمی‌کنیم.
    lastUpdated,
    source: {
      title: `رده — ${title}`,
      url,
      kind: 'aggregator',
      checked,
    },
    extra: {
      loanType: specSel(spec, 'نوع وام') || meta.label,
      ...(multiPlan ? { plans: distinctPlans, note: 'بسته چند‌طرحی؛ سقف و مدت منفرد ندارد' } : {}),
      installment,
      totalWithInterest: parseTomanAmount(specSel(spec, 'مجموع وام و سود')),
      totalInterest: parseTomanAmount(specSel(spec, 'مجموع سود وام')),
    },
  };
}

/** فقط نشانی‌های همان مبدأ رده و طرح https پذیرفته می‌شوند. */
export function isAllowedRadeUrl(value) {
  try {
    const u = new URL(String(value));
    return u.origin === new URL(BASE).origin && u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * فهرست همه صفحات وام از sitemap.
 *
 * اعتبار مبدأ مهم است: نقشه سایت داده‌ای خارجی است و اگر نشانی به میزبان
 * دیگری (شبکه داخلی/آینهٔ نامعتبر) اشاره کند، نباید واکشی شود.
 * @returns {Promise<Array<{url:string, lastmod:string|null}>>}
 */
export async function fetchLoanIndex() {
  const xml = await get(SITEMAP, { timeout: 30_000, retries: 2 });
  const out = [];
  const re = /<url>\s*<loc>([^<]+)<\/loc>\s*(?:<lastmod>([^<]+)<\/lastmod>)?/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const url = m[1].trim();
    if (!isAllowedRadeUrl(url)) continue;
    if (url === `${BASE}/loan/` || url === `${BASE}/loan`) continue;
    if (!Object.keys(CATEGORY_MAP).some((slug) => url.includes(`/${slug}/`))) continue;
    out.push({ url, lastmod: m[2] ? m[2].slice(0, 10) : null });
  }
  return out;
}

/**
 * انتخاب مجموعه واکشی: تازه‌ترین صفحه‌ها به‌همراه چرخش بازبینی.
 *
 * این تابع عمداً خالص است (هیچ درخواست شبکه‌ای ندارد) تا بتوان تصمیم‌گیری
 * آن را مستقل آزمود. انتخاب اشتباه در اینجا یعنی یا صفحه‌های مهم‌تر
 * واکشی نمی‌شوند، یا رکورد قدیمی هرگز بازبینی نمی‌شود.
 *
 * @param {{url:string,lastmod?:string|null}[]} index
 * @param {{limit?:number, sinceMonths?:number, refreshUrls?:string[], now?:number}} [opts]
 * @returns {{selected:{url:string,lastmod:string|null}[], rotation:{url:string,lastmod:null}[]}}
 */
export function selectFetchSet(index, opts = {}) {
  const { limit = 120, sinceMonths = 18, refreshUrls = [], now = Date.now() } = opts;

  const cutoff = new Date(now - sinceMonths * 30 * 86_400_000).toISOString().slice(0, 10);
  const fresh = index.filter((e) => !e.lastmod || e.lastmod >= cutoff);

  // اگر بریدن زمانی همه چیز را حذف کند، محدودیت نادیده گرفته می‌شود:
  // دادن داده کهنه بهتر از ندادن داده است.
  const pool = fresh.length ? fresh : index;
  const count = Math.max(0, Math.trunc(Number(limit) || 0));
  const recentBudget = Math.floor(count * 0.75);
  const selected = [...new Map(pool.filter((e) => e?.url).map((e) => [e.url, e])).values()]
    .sort((a, b) => String(b.lastmod ?? '').localeCompare(String(a.lastmod ?? '')) || a.url.localeCompare(b.url))
    .slice(0, recentBudget);

  // سهمیه اکتشاف از تمام sitemap، حتی URLهایی که هرگز محصول نشده‌اند. روی
  // نقشه ثابت هر روز یک قطعه پیوسته انتخاب می‌شود؛ cursor به meta وابسته
  // نیست، چون CI تغییرات صرفاً فراداده‌ای را commit نمی‌کند.
  const chosen = new Set(selected.map((e) => e.url));
  const remaining = [...new Map(index.filter((e) => e?.url && !chosen.has(e.url)).map((e) => [e.url, e])).values()]
    .sort((a, b) => a.url.localeCompare(b.url));
  const quota = Math.min(count - selected.length, remaining.length);
  const requestedDay = opts.day ?? new Date().toISOString().slice(0, 10);
  const millis = Date.parse(`${String(requestedDay).slice(0, 10)}T00:00:00Z`);
  const dayNumber = Number.isFinite(millis) ? Math.floor(millis / 86_400_000) : Math.floor(Date.now() / 86_400_000);
  for (let i = 0; i < quota; i++) {
    const entry = remaining[((dayNumber * quota + i) % remaining.length + remaining.length) % remaining.length];
    selected.push(entry);
    chosen.add(entry.url);
  }
  const rotation = [...new Set(refreshUrls)]
    .filter((url) => url && !chosen.has(url) && url.startsWith(BASE))
    .map((url) => ({ url, lastmod: null }));

  return { selected, rotation };
}

/**
 * واکشی مجموعه‌ای از صفحه‌های وام و تبدیل آن‌ها به رکورد.
 *
 * این بخش از collect جدا شده تا مستقل از نقشه سایت (و بدون شبکه واقعی) قابل
 * آزمون باشد: آزمون می‌تواند فهرست دلخواهی از نشانی‌ها را با سرور محلی بسنجد.
 *
 * @param {Array<{url:string, lastmod?:string|null}>} work
 * @param {{concurrency?:number, log?:Function}} [opts]
 * @returns {Promise<{products:object[], failures:Array<{url:string,error:string}>}>}
 */
export async function collectPages(work, opts = {}) {
  const { concurrency = 5 } = opts;

  const tasks = work.map((entry) => async () => {
    const result = await runSource(`rade:${entry.url}`, async () => {
      const html = await get(entry.url, { timeout: 25_000, retries: 1 });
      return mapToProduct(entry.url, html);
    });
    return { entry, ...result };
  });

  // pool نتیجه هر کار را در پاکت {ok,data} می‌پیچد. اگر پاکت باز نشود، آنچه
  // «محصول» خوانده می‌شود در واقع پوسته‌ای از نتیجه است (بدون فیلد product) و
  // mergeProducts آن را بی‌صدا دور می‌اندازد؛ یعنی خط لوله «موفق» گزارش می‌کند
  // ولی هیچ داده‌ای به‌روز نمی‌شود. unwrapPool پاکت را باز می‌کند و در شکستِ
  // سطح pool، نشانی را از روی اندیس بازمی‌گرداند.
  const results = unwrapPool(await pool(tasks, concurrency), work, 'entry');

  const products = results.filter((r) => r.ok && r.data).map((r) => r.data);
  const failures = results
    .filter((r) => !r.ok)
    .map((f) => ({ url: f.entry?.url ?? 'نامشخص', error: f.error }));

  return { products, failures };
}

/**
 * دریافت و تبدیل صفحات وام.
 *
 * دو نوع صفحه واکشی می‌شود:
 *
 *   ۱. تازه‌ترین‌ها بر پایه lastmod نقشه سایت — چیزهایی که احتمال تغییرشان
 *      بیشتر است.
 *   ۲. چرخش بازبینی — نشانی‌هایی که در اجراهای گذشته دیده شده‌اند و
 *      قدیمی‌ترین lastSeen را دارند. بدون این بخش، رکوردی که یک بار با
 *      تجزیه‌کننده معیوب ثبت شده باشد تا ابد خراب می‌ماند، چون صفحه‌اش
 *      دیگر در فهرست تازه‌ها نیست و هرگز دوباره خوانده نمی‌شود.
 *
 * @param {{limit?:number, concurrency?:number, sinceMonths?:number, refreshUrls?:string[], log?:Function}} [opts]
 */
export async function collect(opts = {}) {
  const { limit = 120, concurrency = 5, sinceMonths = 18, refreshUrls = [], log = () => {} } = opts;
  const index = await fetchLoanIndex();
  log(`رده: ${index.length} صفحه وام در فهرست یافت شد`);

  const { selected, rotation } = selectFetchSet(index, { limit, sinceMonths, refreshUrls });
  log(`رده: ${selected.length} صفحه تازه و اکتشافی برای واکشی انتخاب شد`);
  if (rotation.length) log(`رده: ${rotation.length} صفحه قدیمی برای بازبینی چرخشی`);

  const work = [...selected, ...rotation];

  const { products, failures } = await collectPages(work, { concurrency, log });

  return {
    source: 'rade.ir',
    discovered: index.length,
    attempted: work.length,
    fresh: selected.length,
    rotated: rotation.length,
    parsed: products.length,
    failures,
    products,
  };
}

#!/usr/bin/env node
/**
 * خط لوله جمع‌آوری داده «بانک‌رادار».
 *
 * اصول طراحی:
 *  ۱. داده دست‌نویس هرگز حذف نمی‌شود؛ فقط به‌روزرسانی یا علامت‌گذاری می‌شود.
 *  ۲. هر منبع مستقل شکست می‌خورد؛ شکست یک منبع کل اجرا را متوقف نمی‌کند.
 *  ۳. هر تغییر در گزارش meta.json قابل ردیابی است (چه چیزی، از کجا، چه زمانی).
 *  ۴. خروجی قطعی و پایدار است: مرتب‌سازی کلیدها تا diff گیت قابل‌خوان باشد.
 *
 * استفاده:
 *   node tools/collect.mjs              # واکشی کامل و نوشتن
 *   node tools/collect.mjs --dry-run    # بدون نوشتن، فقط گزارش
 *   node tools/collect.mjs --offline    # بدون شبکه و تغییر داده/گزارش؛ فقط بازسازی bundle
 *   node tools/collect.mjs --limit=60   # محدودکردن تعداد صفحات وام
 *   node tools/collect.mjs --only=dgshahr  # فقط منبع دیجی‌شهر (برای درون‌ریزی آفلاین: DGSHAHR_HTML_FILE)
 *   node tools/collect.mjs --only=finai    # فقط جدول سقف طرح ویژه FinAI (برون‌خط: FINAI_HTML_FILE)
 *   node tools/collect.mjs --only=isignal  # فقط صندوق‌های درآمد ثابت آی‌سیگنال (برون‌خط: ISIGNAL_JSON_FILE)
 *   node tools/collect.mjs --only=crosscheck # فقط تطبیق مستقل نرخ‌ها با منابع جایگزین
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runSource } from './lib/http.mjs';
import { foldForMatch, isDefunctBank, daysSince, today, slugify, faDisplayText, sanitizeDisplayText } from './lib/parse.mjs';
import * as rade from './sources/rade.mjs';
import * as banks from './sources/banks.mjs';
import * as cbi from './sources/cbi.mjs';
import * as dgshahr from './sources/dgshahr.mjs';
import * as finai from './sources/finai.mjs';
import * as isignal from './sources/isignal.mjs';
import * as crosscheck from './sources/crosscheck.mjs';
import { buildBundle } from './build-bundle.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');

const ARGS = process.argv.slice(2);
const FLAG = (name) => ARGS.includes(`--${name}`);
const OPT = (name, fallback) => {
  const hit = ARGS.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};

const DRY_RUN = FLAG('dry-run');
const OFFLINE = FLAG('offline');
const VERBOSE = FLAG('verbose');
const LIMIT = Number(OPT('limit', 120));
// محدودکردن اجرا به برخی منابع: --only=dgshahr یا --only=rade,banks
const ONLY = new Set(String(OPT('only', '')).split(',').map((s) => s.trim()).filter(Boolean));
const runs = (name) => !ONLY.size || ONLY.has(name);

const log = (msg) => console.log(`[collect] ${msg}`);
const vlog = (msg) => VERBOSE && console.log(`[verbose] ${msg}`);

/* ------------------------------------------------------------------ */
/* ورودی/خروجی                                                         */
/* ------------------------------------------------------------------ */

async function readJSON(file, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(path.join(DATA, file), 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' && fallback !== null) return fallback;
    throw new Error(`خواندن ${file} ناموفق بود: ${err.message}`);
  }
}

/** نوشتن JSON با کلیدهای مرتب و newline پایانی (diff پایدار در گیت) */
async function writeJSON(file, value) {
  if (DRY_RUN) {
    vlog(`(dry-run) نوشتن ${file} انجام نشد`);
    return;
  }
  const sorted = sortDeep(value);
  const fullPath = path.join(DATA, file);
  const body = `${JSON.stringify(sorted, null, 2)}\n`;
  // نوشتن اتمی: قطع برق/کرش وسط نوشتن نباید products.json را نیمه‌کاره کند.
  const tmp = `${fullPath}.${process.pid}.tmp`;
  await fs.writeFile(tmp, body, 'utf8');
  try {
    await fs.rename(tmp, fullPath);
  } catch {
    // برخی فایل‌سیستم‌های ویندوز rename روی فایل موجود را رد می‌کنند.
    await fs.writeFile(fullPath, body, 'utf8');
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}

/** مرتب‌سازی بازگشتی کلیدها؛ آرایه‌ها دست‌نخورده می‌مانند */
function sortDeep(value) {
  if (Array.isArray(value)) return value.map(sortDeep);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, sortDeep(value[k])]),
    );
  }
  return value;
}

/* ------------------------------------------------------------------ */
/* ادغام                                                               */
/* ------------------------------------------------------------------ */

/** کلید تطبیق پایدار برای تشخیص یک محصول تکراری */
function matchKey(p) {
  return `${slugify(p.bank)}::${foldForMatch(p.product).slice(0, 50)}`;
}

/**
 * پاک‌ساز یکسان متن‌های نمایشی محصول.
 *
 * منابع متن خام می‌دهند: بعضی موجودیت HTML باقی می‌گذارند («&zwnj;»،
 * «&#۸۲۱۱؛»)، بعضی ارقام لاتین در متن فارسی می‌نویسند («100 میلیارد») و
 * بعضی نشانه‌گذاری تکراری دارند («ندارد..»). این متن‌ها مستقیم در کارت‌ها و
 * جزئیات نمایش داده می‌شوند، پس در یک نقطهٔ مرکزی — پیش از ذخیره — یکدست
 * می‌شوند: رمزگشایی موجودیت، نظم نشانه‌گذاری، ارقام فارسی.
 *
 * فیلدهای غیرمتنی (id، url، تاریخ‌ها، enum‌ها) هرگز دست نمی‌خورند.
 * @param {object} p
 * @returns {object} همان محصول (بازنویسی‌شده درجا)
 */
export function sanitizeProductTextFields(p) {
  const TEXT_FIELDS = ['product', 'desc', 'amountLabel', 'rateLabel', 'termLabel', 'audience', 'collateral', 'benefitNote'];
  for (const k of TEXT_FIELDS) {
    if (typeof p[k] === 'string' && p[k]) p[k] = faDisplayText(p[k]);
  }
  if (Array.isArray(p.tags)) p.tags = p.tags.map((t) => (typeof t === 'string' ? faDisplayText(t) : t));
  if (Array.isArray(p.requirements)) {
    p.requirements = p.requirements
      .map((r) => (typeof r === 'string' ? faDisplayText(r) : r))
      // پس از رمزگشایی، سلول خالی منبع «–» می‌شود؛ سطر بی‌محتوا حذف می‌شود
      .filter((r) => typeof r !== 'string' || !/^(مزایا|حداقل مبلغ|برداشت پیش از موعد)?\s*[:：]?\s*[–—-]\s*$/.test(r.trim()));
  }
  if (typeof p.bank === 'string' && p.bank) p.bank = sanitizeDisplayText(p.bank);
  return p;
}

/**
 * ادغام محصولات تازه‌کشف‌شده در مجموعه موجود.
 * @param {object[]} existing
 * @param {object[]} incoming
 * @returns {{merged:object[], stats:{added:number, updated:number, unchanged:number}}}
 */
/**
 * مقایسه ساختاری دو مقدار JSON-پذیر.
 *
 * چرا لازم است: رکوردهای تازه از تجزیه HTML ساخته می‌شوند و همیشه شیء
 * تازه‌اند. مقایسه با `===` دو شیء با محتوای یکسان را «متفاوت» می‌بیند و
 * نتیجه‌اش این است که هر اجرا همه رکوردها را «به‌روزشده» گزارش می‌کند.
 *
 * @param {unknown} a
 * @param {unknown} b
 */
export function deepEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== typeof b) return false;
  if (typeof a !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;

  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }

  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.length !== kb.length) return false;
  return ka.every((k, i) => k === kb[i] && deepEqual(a[k], b[k]));
}

/**
 * آیا این به‌روزرسانی «برداشت ناقص» است؟
 *
 * نشانهٔ عینی: رکوردی که توضیح واقعی داشته، حالا با متنی کوتاه‌تر از ۴۰ نویسه
 * می‌آید — یعنی صفحه نیمه‌کاره لود شده یا قالبش عوض شده و تجزیه‌گر فقط عنوان
 * را دیده است. در این حالت محتوای قبلی حفظ می‌شود و فقط «دیده‌شدن» ثبت
 * می‌گردد. نمونهٔ واقعی: پنج رکورد رده در ۱۰-۱۷ که توضیح ۱۸۵–۲۷۵ نویسه‌ای
 * آن‌ها با «اوانو» و «باکالا» جایگزین و نرخ ۳۰٪ آن‌ها صفر شده بود.
 *
 * @param {object} candidate رکورد تازه از منبع
 * @param {object} current رکورد موجود
 */
export function isThinScrape(candidate, current) {
  if (!candidate || !current) return false;
  // رکورد «به‌روزرسانی سبک» (مثل نگاشت صندوق دست‌نویس) اصلاً ادعای محتوا ندارد
  // و نباید قربانی این محافظ شود؛ فقط رکوردی که واقعاً desc می‌فرستد سنجیده می‌شود.
  if (!Object.hasOwn(candidate, 'desc')) return false;
  const nextLen = String(candidate.desc ?? '').trim().length;
  const prevLen = String(current.desc ?? '').trim().length;
  if (nextLen < 40 && prevLen >= 40) return true;
  // desc که فقط عنوان خود محصول است (fallback منبع رده) و نرخ هم خوانده نشده،
  // برداشت ناقص است و نباید نرخ واقعی رکورد موجود را صفر کند. شرط current.rate > 0
  // وام قرض‌الحسنه با نرخ صفر مشروع را از این قفس خارج نگه می‌دارد تا مبالغش تازه بماند.
  const rateMissing = candidate.rate == null || candidate.rate === 0;
  if (rateMissing && current.rate > 0) {
    const title = String(candidate.product ?? '').trim();
    if (title && String(candidate.desc ?? '').trim() === title) return true;
  }
  return false;
}

export function mergeProducts(existing, incoming) {
  const byId = new Map(existing.map((p) => [p.id, { ...p }]));
  const byKey = new Map(existing.map((p) => [matchKey(p), p.id]));

  let added = 0;
  let updated = 0;
  let unchanged = 0;
  let thinSkipped = 0;
  const seenIds = new Set();

  for (const raw of incoming) {
    if (!raw || !raw.product) continue;
    // محصولات بانک‌های ادغام‌شده/منحل‌شده (مانند بانک آینده) هرگز دوباره وارد کاتالوگ نمی‌شوند
    if (isDefunctBank(raw)) continue;
    const candidate = { ...raw };
    // رکورد بی‌شناسه نباید روی کلید undefined روی هم بیفتد؛ شناسه پایدار و
    // سازگار با الگوی مجاز (^[a-z0-9][a-z0-9-]*$) از کلید تطبیق ساخته می‌شود.
    if (!candidate.id) {
      const h = [...matchKey(candidate)].reduce((a, c) => (a * 31 + c.codePointAt(0)) >>> 0, 7);
      candidate.id = `auto-${h.toString(36)}`;
    }
    // آیا این رکورد همین حالا از شبکه خوانده شده است؟ منابع برون‌خط (برش
    // ذخیره‌شده) با live:false می‌آیند و نباید مهر «دیده‌شده در این اجرا»
    // بگیرند؛ وگرنه دادهٔ کهنه در گزارش تازگی، تازه شمرده می‌شود.
    const live = candidate.live !== false;
    delete candidate.live;
    if (live) {
      candidate.stale = false;
      candidate.lastSeen = today();
    } else {
      // snapshot فقط تاریخ واقعی خودش را دارد؛ نبود تاریخ هم تأیید زنده نیست.
      const observed = candidate.lastSeen || candidate.lastVerified || candidate.source?.checked || candidate.lastUpdated;
      candidate.stale = candidate.stale === true || !observed || daysSince(observed) > 45;
    }

    let targetId = byId.has(candidate.id) ? candidate.id : byKey.get(matchKey(candidate));
    if (live) seenIds.add(targetId ?? candidate.id);

    if (!targetId) {
      byId.set(candidate.id, candidate);
      byKey.set(matchKey(candidate), candidate.id);
      added += 1;
      continue;
    }

    const current = byId.get(targetId);
    // Snapshot آفلاین هرگز محصول موجود را با داده احتمالاً قدیمی بازنویسی
    // نمی‌کند و مشاهده تازه هم نمی‌سازد؛ وضعیت کهنگی پایین جدا بررسی می‌شود.
    if (!live) {
      unchanged += 1;
      continue;
    }
    const isCurated = current.autoDiscovered !== true;
    // برداشت ناقص: محتوا دست‌نخورده می‌ماند، فقط مشاهده ثبت می‌شود.
    if (isThinScrape(candidate, current)) {
      thinSkipped += 1;
      byId.set(targetId, { ...current, ...(live ? { lastSeen: today() } : {}), stale: false });
      unchanged += 1;
      continue;
    }

    // فیلدهای ساختاری که هرگز از منبع خودکار بازنویسی نمی‌شوند
    const frozen = isCurated
      ? ['id', 'category', 'subcategory', 'rateKind', 'benefit', 'speed', 'digital', 'friction', 'collateralKind', 'confidence', 'regulatory', 'source']
      : [];

    const next = { ...current };
    let changed = false;

    // برای رکورد دست‌نویس، مقدار تهی نباید مقدار انسانی را پاک کند.
    // برای رکورد خودکار برعکس است: اگر تجزیه تازه بگوید سقف یا مدت وجود ندارد
    // (مثلاً صفحه‌ای که بسته چند‌طرحی است)، همان حکم معتبر است و باید مقدار
    // قدیمی و نادرست را پاک کند.
    const skipEmpty = isCurated;

    // مرز حفاظت رکورد دست‌نویس نباید با یک واکشی خودکار جابه‌جا شود؛ اگر
    // autoDiscovered از منبع روی رکورد موجود نوشته شود، در اجرای بعدی
    // isCurated=false می‌شود و همهٔ فیلدهای محافظت‌شده باز می‌شوند.
    // یک رکورد خودکار می‌تواند خودکار بماند؛ دست‌نویس هم دست‌نویس.
    const keepCurated = isCurated && candidate.autoDiscovered === true;
    // تجزیهٔ ناقص صفحه (نرخ خوانده نشده) نباید نرخ مثبت رکورد خودکار را صفر کند.
    const partialRate =
      !isCurated &&
      candidate.rateKnown === false &&
      current.rateKnown !== false &&
      Number(current.rate) > 0;

    for (const [k, v] of Object.entries(candidate)) {
      if (k === 'autoDiscovered') continue;
      if (keepCurated && ['category', 'subcategory', 'rateKind', 'benefit', 'speed', 'digital', 'friction', 'collateralKind', 'confidence', 'regulatory', 'source'].includes(k)) continue;
      if (partialRate && ['rate', 'rateLabel', 'rateKind', 'rateKnown', 'benefit'].includes(k)) continue;
      if (frozen.includes(k)) continue;
      if (skipEmpty && (v === null || v === undefined || v === '')) continue;
      if (skipEmpty && Array.isArray(v) && v.length === 0) continue;
      // تاریخ‌های کنترلی هرگز با مقدار تهی پاک نمی‌شوند: نبودِ تاریخ در تجزیه
      // تازه یعنی «نامعلوم»، نه «حذف». پاک شدن lastUpdated رکورد معتبر را از
      // اعتبار می‌اندازد (اعتبارسنجی، تاریخ را الزامی می‌داند) و کل خط لوله را
      // به‌خاطر یک صفحه بدون تاریخ، سرخ می‌کند.
      if ((k === 'lastUpdated' || k === 'lastSeen' || k === 'lastVerified') && (v === null || v === undefined || v === '')) {
        continue;
      }
      // محافظ «برداشت ناقص»: صفحه‌ای که نیمی از محتوایش لود نشده نباید
      // مقدار انسانی را با پوستهٔ خالی جایگزین کند. دو نشانهٔ دیده‌شده در
      // داده: نرخ صفر (به‌جای ۳۰٪) و توضیح ۵ نویسه‌ای (به‌جای ۲۵۰ نویسه).
      if (isCurated && k === 'rate' && (!Number(v) || Number(v) === 0) && Number(current.rate) > 0) continue;
      // تاریخ دادهٔ منبع فقط می‌تواند جلو برود؛ عقب‌گرد یعنی دادهٔ قدیمی‌تر
      // جای دادهٔ تازه را گرفته است.
      if (isCurated && k === 'lastUpdated' && !(live && String(v) > String(current.lastUpdated || '1970-01-01'))) continue;
      if (
        isCurated &&
        k === 'desc' &&
        typeof v === 'string' &&
        v.trim().length < 40 &&
        String(current.desc || '').trim().length >= 40
      ) {
        continue;
      }
      const prev = next[k];
      // مقایسه ارجاعی برای اشیای تودرتو («extra») همیشه «متفاوت» می‌داد و
      // هر رکورد خودکار در هر اجرا «به‌روزشده» شمرده می‌شد؛ آمار ادغام
      // بی‌معنا می‌شد. مقایسه ساختاری، همین را درست می‌کند.
      const same =
        (Array.isArray(prev) || (prev && typeof prev === 'object')) && v && typeof v === 'object'
          ? deepEqual(prev, v)
          : prev === v;
      if (!same) {
        next[k] = v;
        changed = true;
      }
    }

    // تاریخ کنترل: برای رکورد دست‌نویس فقط «تاریخ مشاهدهٔ منبع» را ثبت
    // می‌کنیم؛ مهر بازبینی دستی زده نمی‌شود. بازبینی یعنی داده همین حالا از
    // منبع خوانده شده باشد — و رکورد دست‌نویس منبع ماشین‌خوان ندارد.
    if (isCurated) {
      const srcDate = candidate.lastUpdated;
      if (srcDate && daysSince(srcDate) < daysSince(current.lastUpdated || '1970-01-01')) {
        next.sourceObservedAt = srcDate;
        changed = true;
      }
    }

    if (changed) {
      byId.set(targetId, next);
      updated += 1;
    } else {
      byId.set(targetId, { ...current, lastSeen: today(), stale: false });
      unchanged += 1;
    }
  }

  // علامت‌گذاری رکوردهای خودکارِ دیده‌نشده (حذف نمی‌شوند)
  for (const [id, p] of byId) {
    if (p.autoDiscovered === true && !seenIds.has(id)) {
      const lastSeen = p.lastSeen || p.lastVerified || p.source?.checked || p.lastUpdated;
      if (!lastSeen || daysSince(lastSeen) > 45) {
        byId.set(id, { ...p, stale: true });
      }
    }
  }

  const merged = [...byId.values()]
    .map(sanitizeProductTextFields)
    .sort((a, b) => {
      const order = { deposits: 0, credit: 1, loans: 2, loyalty: 3, funds: 4 };
      const c = (order[a.category] ?? 9) - (order[b.category] ?? 9);
      if (c !== 0) return c;
      return String(a.id).localeCompare(String(b.id));
    });

  return { merged, stats: { added, updated, unchanged, thinSkipped } };
}

/**
 * توزیع تازگی داده — «چند درصد رکوردها در ۷، ۳۰ یا ۹۰ روز گذشته تأیید شده‌اند».
 *
 * مبنای محاسبه `lastUpdated` است (تاریخ ویرایش منبع)، نه `lastSeen` (تاریخ
 * دیده‌شدن در واکشی). اگر منبع فقط قابل مشاهده باشد ولی تاریخ ویرایش نداشته
 * باشد، `source.checked` مبنای بعدی است. رکورد بدون هیچ تاریخی در سبد
 * «نامعلوم» می‌افتد و در هیچ درصدی حساب نمی‌شود.
 *
 * @param {object[]} products
 * @param {Date} [now]
 * @returns {{d7:number, d30:number, d90:number, older:number, unknown:number, total:number, medianDays:number|null}}
 */
export function freshnessBuckets(products = [], now = new Date()) {
  const buckets = { d7: 0, d30: 0, d90: 0, older: 0, unknown: 0, total: products.length, medianDays: null };
  const ages = [];
  for (const product of products) {
    // `lastSeen` عمداً مبنای محاسبه نیست: رکوردی که هر روز «دیده» می‌شود ولی
    // محتوایش از سه ماه پیش تغییر نکرده، تازه نیست. دیده‌شدن جداگانه شمرده
    // می‌شود تا تفاوت «در دسترس بودن» و «تازه بودن» گم نشود.
    const ref = product?.lastUpdated || product?.source?.checked;
    const age = daysSince(ref, now);
    if (!Number.isFinite(age)) {
      buckets.unknown += 1;
      const seenAge = daysSince(product?.lastSeen, now);
      if (Number.isFinite(seenAge) && seenAge <= 7) buckets.seenButUndated = (buckets.seenButUndated ?? 0) + 1;
      continue;
    }
    ages.push(age);
    if (age <= 7) buckets.d7 += 1;
    else if (age <= 30) buckets.d30 += 1;
    else if (age <= 90) buckets.d90 += 1;
    else buckets.older += 1;
  }
  if (ages.length) {
    ages.sort((a, b) => a - b);
    buckets.medianDays = ages[Math.floor(ages.length / 2)];
  }
  return buckets;
}

/* ------------------------------------------------------------------ */
/* اجرا                                                                */
/* ------------------------------------------------------------------ */

async function main() {
  const startedAt = new Date();
  log(`شروع جمع‌آوری — ${startedAt.toISOString()}${DRY_RUN ? ' (dry-run)' : ''}${OFFLINE ? ' (offline)' : ''}`);

  const dataset = await readJSON('products.json');
  const indicatorsBase = await readJSON('indicators.json');

  if (!dataset?.products?.length) throw new Error('data/products.json خالی یا نامعتبر است');
  if (!indicatorsBase?.indicators) throw new Error('data/indicators.json نامعتبر است');

  const baseline = dataset.products.length;
  const report = {
    startedAt: startedAt.toISOString(),
    finishedAt: null,
    dryRun: DRY_RUN,
    offline: OFFLINE,
    sources: [],
    merge: null,
    durationMs: 0,
  };

  // ساخت برون‌خط هیچ منبعی را بررسی نمی‌کند. بازنویسی products/meta در این
  // حالت، مهر ساخت/آخرین اجرا را جعل و سلامت واقعی منابع را پاک می‌کرد.
  if (OFFLINE) {
    log('حالت offline: واکشی و تغییر داده/گزارش انجام نشد');
    if (!DRY_RUN) {
      await buildBundle({ dataDir: DATA, log: vlog });
      log('data/bundle.js بازسازی شد');
    }
    report.finishedAt = new Date().toISOString();
    report.durationMs = Date.now() - startedAt.getTime();
    report.counts = dataset.counts ?? { total: dataset.products.length };
    if (VERBOSE) console.log(JSON.stringify(report, null, 2));
    log(`پایان در ${report.durationMs} ms`);
    return report;
  }

  let incoming = [];
  let indicators = indicatorsBase;

  if (!OFFLINE) {
    if (runs('rade')) {
    // ۱) رده
    // چرخش بازبینی: قدیمی‌ترین رکوردهای خودکار از نظر lastSeen اول صف
    // می‌ایستند. با سهمی از سقف واکشی، همه رکوردها در چند روز نوبت
    // بازبینی می‌گیرند و مقدارهای نادرست قدیمی اصلاح می‌شوند.
    const rotationQuota = Math.max(10, Math.round(LIMIT / 4));
    const refreshUrls = dataset.products
      .filter((p) => p.autoDiscovered === true && p.source?.url?.startsWith(rade.BASE))
      .sort((a, b) => String(a.lastSeen || '').localeCompare(String(b.lastSeen || '')))
      .slice(0, rotationQuota)
      .map((p) => p.source.url);
    vlog(`چرخش بازبینی: ${refreshUrls.length} رکورد قدیمی در نوبت بازبینی`);

    const radeResult = await runSource('rade', () =>
      rade.collect({ limit: LIMIT, concurrency: 5, refreshUrls, log: vlog }),
    );
    if (radeResult.ok) {
      incoming = incoming.concat(radeResult.data.products);
      report.sources.push({
        name: 'rade.ir',
        ok: true,
        discovered: radeResult.data.discovered,
        attempted: radeResult.data.attempted,
        fresh: radeResult.data.fresh,
        rotated: radeResult.data.rotated,
        parsed: radeResult.data.parsed,
        failures: radeResult.data.failures.length,
        ms: radeResult.ms,
      });
      log(`رده: ${radeResult.data.parsed} محصول از ${radeResult.data.attempted} صفحه استخراج شد`);
    } else {
      report.sources.push({ name: 'rade.ir', ok: false, error: radeResult.error, ms: radeResult.ms });
      log(`رده: ناموفق — ${radeResult.error}`);
    }
    }

    if (runs('banks')) {
    // ۲) سایت بانک‌ها
    const bankResult = await runSource('banks', () => banks.collect({ concurrency: 4, log: vlog }));
    if (bankResult.ok) {
      report.sources.push({
        name: 'bank-sites',
        ok: true,
        targets: bankResult.data.targets,
        // ok = سیگنال واقعی (نه فقط دسترسی). reached = پاسخ گرفته شد.
        reachable: bankResult.data.ok,
        reached: bankResult.data.reached,
        viaFallback: bankResult.data.viaFallback,
        empty: bankResult.data.empty,
        // فهرست کامل اهداف با وضعیت هر یک — تا شکست یک آدرس در صدای داده
        // گم نشود و بتوان هدف خراب را مستقیم اصلاح کرد
        detail: (bankResult.data.observations ?? [])
          .map((o) => ({
            id: o.id,
            url: o.url,
            ok: o.ok,
            ...(o.reached ? { via: o.via } : {}),
            ...(o.empty ? { empty: true } : {}),
            ...(o.ageDays ? { ageDays: o.ageDays } : {}),
            ...(o.ok ? { rates: (o.rates ?? []).slice(0, 6) } : { error: o.error }),
          }))
          .sort((a, b) => Number(b.ok) - Number(a.ok)),
        ms: bankResult.ms,
      });
      log(`بانک‌ها: ${bankResult.data.ok} از ${bankResult.data.targets} هدف پاسخ داد`);
    } else {
      report.sources.push({ name: 'bank-sites', ok: false, error: bankResult.error, ms: bankResult.ms });
    }
    }

    if (runs('cbi')) {
    // ۳) شاخص‌های کلان
    const cbiResult = await runSource('cbi', () => cbi.collect(indicatorsBase, { log: vlog }));
    if (cbiResult.ok) {
      indicators = cbiResult.data.indicators;
      report.sources.push({
        name: 'macro-indicators',
        ok: true,
        sourcesOk: cbiResult.data.sourcesOk,
        touched: cbiResult.data.touched,
        policy: cbiResult.data.policy,
        failures: cbiResult.data.failures,
        ms: cbiResult.ms,
      });
      if (cbiResult.data.touched.length) log(`شاخص‌ها به‌روز شد: ${cbiResult.data.touched.join(' | ')}`);
    } else {
      report.sources.push({ name: 'macro-indicators', ok: false, error: cbiResult.error, ms: cbiResult.ms });
    }
    }


    // ۴) مجله دیجی‌شهر — جدول نرخ‌های سود سپرده (ترجیحی و طرح‌های ویژه)
    if (runs('dgshahr')) {
      const banksData = await readJSON('banks.json', { banks: [] });
      const dgResult = await runSource('dgshahr', () =>
        dgshahr.collect({ existing: dataset.products, banks: banksData?.banks ?? [], log: vlog }),
      );
      if (dgResult.ok) {
        incoming = incoming.concat(dgResult.data.products);
        report.sources.push({
          name: 'dgshahr.com',
          ok: true,
          via: dgResult.data.via,
          observedAt: dgResult.data.observedAt,
          degraded: dgResult.data.via === 'wayback' || dgResult.data.via === 'proxy',
          parsed: dgResult.data.products.length,
          tiers: dgResult.data.tierRows,
          schemes: dgResult.data.schemeRows,
          standard: (dgResult.data.standard ?? []).length,
          ms: dgResult.ms,
        });
        log(`دیجی‌شهر: ${dgResult.data.products.length} محصول سپرده (${dgResult.data.tierRows} پله ترجیحی + ${dgResult.data.schemeRows} طرح)`);
      } else {
        report.sources.push({ name: 'dgshahr.com', ok: false, error: dgResult.error, ms: dgResult.ms });
        log(`دیجی‌شهر: ناموفق — ${dgResult.error}`);
      }
    }

    // ۴-ب) FinAI — جدول بانک‌محور سقف طرح ویژه سپرده؛ پوشش بانک‌هایی که در
    //      جدول ترجیحی دیجی‌شهر نیستند + تطبیق مستقل نرخ‌های ترجیحی مشترک
    if (runs('finai')) {
      const banksData = await readJSON('banks.json', { banks: [] });
      const finResult = await runSource('finai', () =>
        finai.collect({ existing: dataset.products, banks: banksData?.banks ?? [], log: vlog }),
      );
      if (finResult.ok) {
        incoming = incoming.concat(finResult.data.products);
        const agree = finResult.data.corroboration.filter((c) => c.agree).length;
        report.sources.push({
          name: 'finai.ir',
          ok: true,
          via: finResult.data.via,
          observedAt: finResult.data.observedAt,
          degraded: finResult.data.via === 'wayback' || finResult.data.via === 'proxy',
          parsed: finResult.data.products.length,
          rows: finResult.data.rows,
          corroboration: finResult.data.corroboration.length,
          agreed: agree,
          ms: finResult.ms,
        });
        log(`FinAI: ${finResult.data.products.length} محصول سپرده جدید + ${finResult.data.corroboration.length} تطبیق (${agree} توافق)`);
      } else {
        report.sources.push({ name: 'finai.ir', ok: false, error: finResult.error, ms: finResult.ms });
        log(`FinAI: ناموفق — ${finResult.error}`);
      }
    }

    // ۵) آی‌سیگنال — صندوق‌های درآمد ثابت (ETF و صدور/ابطالی) با بازدهی محقق‌شده
    if (runs('isignal')) {
      const banksData = await readJSON('banks.json', { banks: [] });
      const isResult = await runSource('isignal', () =>
        isignal.collect({ existing: dataset.products, banks: banksData?.banks ?? [], log: vlog }),
      );
      if (isResult.ok) {
        incoming = incoming.concat(isResult.data.products);
        // ok فقط وقتی true است که داده واقعاً از شبکه آمده باشد و پوشش کامل
        // داشته باشد. پیش‌تر fallback به برش ذخیره‌شده هم ok:true می‌گرفت و در
        // پنل، منبعِ مرده سبز دیده می‌شد (یافتهٔ F3). پاسخ جزئی سرویس (مثلاً
        // ۲۴ ردیف به‌جای ~۱۷۴) هم حالا سبز کامل نمی‌گیرد.
        const isLive = isResult.data.live === true;
        const isDegraded = isResult.data.degraded === true;
        report.sources.push({
          name: 'isignal.ir',
          ok: isLive && !isDegraded,
          ...(isLive && !isDegraded ? {} : { degraded: true, note: isLive ? isResult.data.note ?? 'پاسخ جزئی سرویس' : 'برش ذخیره‌شده — سرویس زنده در دسترس نبود' }),
          origin: isResult.data.origin,
          page: isResult.data.page,
          rows: isResult.data.rows,
          parsed: isResult.data.products.length,
          etf: isResult.data.etf,
          issuance: isResult.data.issuance,
          refreshed: isResult.data.refreshed,
          skipped: isResult.data.skipped.length,
          unmapped: isResult.data.unmapped?.length ?? 0,
          ms: isResult.ms,
        });
        log(
          `آی‌سیگنال: ${isResult.data.products.length} صندوق درآمد ثابت (${isResult.data.etf} ETF + ${isResult.data.issuance} صدور/ابطالی؛ ${isResult.data.refreshed} به‌روزرسانی دست‌نویس)`,
        );
      } else {
        report.sources.push({ name: 'isignal.ir', ok: false, error: isResult.error, ms: isResult.ms });
        log(`آی‌سیگنال: ناموفق — ${isResult.error}`);
      }
    }

    // ۶) تطبیق مستقل نرخ‌های مرجع با منابع جایگزین
    //    هیچ عددی را بازنویسی نمی‌کند؛ فقط توافق/اختلاف منابع را ثبت می‌کند.
    if (runs('crosscheck')) {
      const ccResult = await runSource('crosscheck', () =>
        crosscheck.collect(indicators, { log: vlog }),
      );
      if (ccResult.ok) {
        await writeJSON('crosscheck.json', ccResult.data);
        report.sources.push({
          name: 'crosscheck',
          // «همه منابع جایگزین مخالف بودند» بدترین حالت است و نباید سبز دیده شود؛
          // اختلاف جزئی همراه با توافق کافی همچنان قابل قبول است.
          ok: ccResult.data.summary.matched > 0 && ccResult.data.summary.mismatched < ccResult.data.checks.length,
          matched: ccResult.data.summary.matched,
          mismatched: ccResult.data.summary.mismatched,
          unverified: ccResult.data.summary.unverified,
          sources: ccResult.data.sources,
          ms: ccResult.ms,
        });
        const { matched, mismatched, unverified } = ccResult.data.summary;
        log(`تطبیق مستقل: ${matched} توافق، ${mismatched} اختلاف، ${unverified} تأییدنشده`);
      } else {
        report.sources.push({ name: 'crosscheck', ok: false, error: ccResult.error, ms: ccResult.ms });
        log(`تطبیق مستقل: ناموفق — ${ccResult.error}`);
      }
    }
  } else {
    log('حالت offline: واکشی شبکه انجام نشد');
  }

  // ادغام
  const { merged, stats } = mergeProducts(dataset.products, incoming);
  report.merge = { baseline, incoming: incoming.length, final: merged.length, ...stats };
  log(
    `ادغام: ${stats.added} افزوده، ${stats.updated} به‌روز، ${stats.unchanged} بی‌تغییر — مجموع ${merged.length}`,
  );

  // شمارش به تفکیک دسته
  const counts = merged.reduce((acc, p) => {
    acc[p.category] = (acc[p.category] || 0) + 1;
    return acc;
  }, {});

  const productsOut = {
    version: dataset.version ?? 2,
    generatedAt: startedAt.toISOString(),
    generator: 'tools/collect.mjs',
    disclaimer: dataset.disclaimer,
    counts: { ...counts, total: merged.length },
    stale: merged.filter((p) => p.stale).length,
    autoDiscovered: merged.filter((p) => p.autoDiscovered).length,
    products: merged,
  };

  await writeJSON('products.json', productsOut);
  await writeJSON('indicators.json', indicators);

  report.finishedAt = new Date().toISOString();
  report.durationMs = Date.now() - startedAt.getTime();
  report.counts = productsOut.counts;
  report.stale = productsOut.stale;
  report.autoDiscovered = productsOut.autoDiscovered;
  report.freshness = freshnessBuckets(merged);

  // در اجرای جزئی (--only) وضعیت منابعی که اجرا نشده‌اند از گزارش قبلی حفظ می‌شود
  let metaSources = report.sources;
  if (ONLY.size) {
    const prevMeta = await readJSON('meta.json', { sources: [] });
    const byName = new Map((prevMeta?.sources ?? []).map((s) => [s.name, s]));
    for (const s of report.sources) byName.set(s.name, s);
    metaSources = [...byName.values()];
  }

  await writeJSON('meta.json', {
    version: 2,
    lastRun: report.finishedAt,
    lastRunDurationMs: report.durationMs,
    lastRunMode: OFFLINE ? 'offline' : DRY_RUN ? 'dry-run' : ONLY.size ? `only:${[...ONLY].join(',')}` : 'full',
    // مهر «نسخهٔ products.json» — سامانه مرورگر با مقایسه این فیلد با مهر بسته
    // درون‌خطی، بدون دانلود فایل کامل (~۱٫۶MB) می‌فهمد داده تازه‌تر شده یا نه.
    productsGeneratedAt: productsOut.generatedAt,
    counts: productsOut.counts,
    stale: productsOut.stale,
    autoDiscovered: productsOut.autoDiscovered,
    freshness: report.freshness,
    sources: metaSources,
  });
  // خلاصهٔ Actions هم باید حالت واقعی اجرا را نشان دهد؛ پیش‌تر report
  // فیلد lastRunMode نداشت و اجرای --only همیشه «full» گزارش می‌شد.
  report.lastRunMode = OFFLINE ? 'offline' : DRY_RUN ? 'dry-run' : ONLY.size ? `only:${[...ONLY].join(',')}` : 'full';

  if (!DRY_RUN) {
    await buildBundle({ dataDir: DATA, log: vlog });
    log('data/bundle.js بازسازی شد');
  }

  // خلاصه در خروجی GitHub Actions
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) {
    const lines = [
      '## نتیجه جمع‌آوری داده بانک‌رادار',
      '',
      `- زمان اجرا: \`${report.durationMs} ms\``,
      `- حالت: \`${report.lastRunMode ?? (OFFLINE ? 'offline' : DRY_RUN ? 'dry-run' : 'full')}\``,
      `- مجموع محصولات: **${merged.length}**`,
      `- افزوده: **${stats.added}** · به‌روز: **${stats.updated}** · بی‌تغییر: **${stats.unchanged}**`,
      '',
      '| منبع | وضعیت | جزئیات |',
      '| --- | --- | --- |',
      ...report.sources.map((s) =>
        s.ok
          ? `| ${s.name} | ✅ | ${s.parsed != null ? `${s.parsed} محصول` : s.reachable != null ? `${s.reachable}/${s.targets} هدف` : `${s.sourcesOk ?? 0} منبع`} |`
          : `| ${s.name} | ❌ | ${String(s.error).slice(0, 90)} |`,
      ),
      '',
    ];
    await fs.appendFile(summaryPath, `${lines.join('\n')}\n`, 'utf8');
  }

  if (VERBOSE) console.log(JSON.stringify(report, null, 2));
  log(`پایان در ${report.durationMs} ms`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((err) => {
    console.error(`[collect] خطای مرگبار: ${err.stack || err.message}`);
    process.exit(1);
  });
}

export { main, sortDeep, matchKey };

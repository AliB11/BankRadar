/**
 * لایه نمایش: تبدیل وضعیت به HTML.
 *
 * همه مقادیر متنی از esc() عبور می‌کنند. هیچ رویداد درون‌خطی (onclick) وجود
 * ندارد؛ تعامل با data-action و delegation در app.js مدیریت می‌شود.
 */

import {
  esc, fa, faNum, faToman, faPercent, faSignedPercent, faDate, faAgo, freshness, safeUrl, daysSince,
} from './util.js';
import {
  CATEGORY_META, store, scoreOf, resultOf, summary, availableBanks, availableBanksIn, PRESETS,
  CONTRACT_META, CONTRACT_KEYS, isCreditCategory, contractCounts,
} from './store.js';
import { scoreTone, explainScore, WEIGHT_META, WEIGHT_KEYS, mostRecent } from './score.js';
import { scoreRing, donut, rateLadder, compareBars, freshnessGrid } from './charts.js';
import { loanSummary, realRate, scheduleFor, canEstimateLoan, installmentInflationTrajectory } from './finance.js';

const confChip = {
  high: ['chip chip--good', 'اطمینان بالا'],
  medium: ['chip', 'نیازمند تأیید نهایی'],
  low: ['chip chip--warn', 'اطمینان پایین'],
};

const collateralLabel = {
  none: 'بدون وثیقه',
  'credit-score': 'اعتبارسنجی',
  guarantor: 'ضامن',
  'deposit-block': 'سپرده مسدود',
  collateral: 'وثیقه ملکی',
  promissory: 'سفته',
  mixed: 'ترکیبی',
};

/* ---------- بخش قهرمان ---------- */

export function heroHTML() {
  const s = summary();
  const ind = store.indicators ?? {};
  const inflation = ind.inflationAnnual?.value ?? null;
  const depositCap = ind.depositCap1y?.value ?? null;
  const interbank = ind.interbankRate?.value ?? null;
  const loanCap = ind.loanRateCeiling?.value ?? null;

  const real = depositCap != null && inflation != null ? realRate(depositCap, inflation) : null;

  const periodLabel = (label, key) => ind[key]?.period ? `${label} (${ind[key].period})` : label;
  const macroCell = (label, value, tone = '') => `
    <div class="macro-cell">
      <span class="k">${esc(label)}</span>
      <span class="v num" ${tone ? `style="color:${tone}"` : ''}>${value}</span>
    </div>`;

  const healthTone = s.health >= 70 ? '' : s.health >= 45 ? 'progress--warn' : 'progress--bad';

  return `
  <section class="hero panel" aria-labelledby="hero-title">
    <div>
      <span class="pill-live"><span class="live-dot"></span> پایش محصولات بانکی</span>
      <h1 id="hero-title">رادار محصولات بانکی ایران</h1>
      <p class="hero-lead">
        ${fa(s.total)} رکورد محصول از ${fa(s.banks)} نام نهاد یا ارائه‌دهنده، شامل سوابق تاریخی، با امتیازدهی از دید مشتری.
        نرخ‌ها با تورم سنجیده می‌شوند تا «بازده حقیقی» — نه فقط عدد اسمی — در تصمیم دیده شود.
        داده‌ها از منابع رسمی بانک‌ها، بانک مرکزی و مراجع مقایسه‌ای گردآوری و به‌صورت خودکار به‌روزرسانی می‌شوند.
      </p>

      <button class="btn btn--sm" type="button" data-action="download-xlsx" data-scope="indicators">خروجی اکسل شاخص‌ها</button>
      <div class="macro-strip">
        ${macroCell(periodLabel('تورم سالانه', 'inflationAnnual'), inflation != null ? faPercent(inflation) : '—', 'var(--danger)')}
        ${macroCell(periodLabel('مرجع سپرده یک‌ساله', 'depositCap1y'), depositCap != null ? faPercent(depositCap) : '—')}
        ${macroCell(periodLabel('نرخ بین‌بانکی', 'interbankRate'), interbank != null ? faPercent(interbank) : '—')}
        ${macroCell(periodLabel('مرجع تسهیلات غیرمشارکتی', 'loanRateCeiling'), loanCap != null ? faPercent(loanCap) : '—')}
      </div>

      <p style="font-size:var(--fs-3xs);color:var(--text-4);margin-block-start:var(--sp-2)">دوره شاخص‌ها یکسان نیست؛ برخی ارقام به نقل از رسانه‌اند و نیاز به تأیید دارند.</p>

      ${
        real != null
          ? `<div class="real-rate-callout">
              <span class="ic" aria-hidden="true">⚠️</span>
              <div>
                <b>بازده حقیقی سپرده یک‌ساله: ${faSignedPercent(real)}</b>
                <p>
                  با تورم ${faPercent(inflation)} و سود اسمی ${faPercent(depositCap)}، نگهداری پول در سپرده یک‌ساله
                  ${real < 0 ? 'قدرت خرید کاهش می‌یابد و در امتیازدهی محصولات منابعی جریمه اعمال می‌شود.' : real > 0 ? 'بازده حقیقی تخمینی مثبت است.' : 'بازده حقیقی تخمینی تقریباً صفر است.'}
                  نرخ اسمی به‌تنهایی معیار کافی نیست و تورم آینده ممکن است تغییر کند.
                </p>
              </div>
            </div>`
          : ''
      }
    </div>

    <aside class="panel" style="padding:var(--sp-5);display:grid;gap:var(--sp-4);align-content:start">
      <div class="row row-between">
        <strong style="font-size:var(--fs-sm)">سلامت مجموعه داده</strong>
        <span class="chip ${s.health >= 70 ? 'chip--good' : s.health >= 45 ? 'chip--warn' : 'chip--bad'}">
          ${fa(s.health)} از ۱۰۰
        </span>
      </div>
      <div class="progress ${healthTone}"><i style="width:${s.health}%"></i></div>

      <div class="health-list">
        <div class="health-row"><span class="lbl">رکورد محصول</span><span class="val num">${fa(s.total)}</span></div>
        <div class="health-row" title="رکوردهایی که خط لوله در ۳۰ روز گذشته بازبینی کرده است">
          <span class="lbl">بازبینی‌شده در ۳۰ روز</span><span class="val num">${fa(s.verified30)}<small>از ${fa(s.total)}</small></span>
        </div>
        <div class="health-row" title="رکوردهایی که خود منبع در ۳۰ روز گذشته به‌روز کرده است">
          <span class="lbl">منبع به‌روز در ۳۰ روز</span><span class="val num">${fa(s.sourceFresh30)}<small>از ${fa(s.total)}</small></span>
        </div>
        <div class="health-row"><span class="lbl">منبع با اطمینان بالا</span><span class="val num">${fa(s.confidence.high)}<small>رکورد</small></span></div>
        <div class="health-row"><span class="lbl">گردآوری خودکار</span><span class="val num">${fa(s.auto)}<small>رکورد</small></span></div>
        <div class="health-row"><span class="lbl">میانگین جذابیت</span><span class="val num">${fa(s.avgScore)}<small>از ۱۰۰</small></span></div>
      </div>

      <div>
        <span class="eyebrow">تازگی داده در ۱۲ ماه گذشته</span>
        <div style="margin-block-start:var(--sp-3)">
          ${freshnessGrid(store.products.map((p) => p.lastUpdated).filter(Boolean), 12)}
        </div>
      </div>
    </aside>
  </section>`;
}

/* ---------- فیلترها ---------- */

/**
 * ساخت یک گزینه <option>.
 *
 * مقایسه به‌صورت رشته‌ای انجام می‌شود: مقدار گزینه در HTML همیشه رشته است، ولی
 * مقدار ذخیره‌شده در وضعیت می‌تواند عدد باشد (مثل f.minScore که با
 * Number(value) نگه داده می‌شود). با مقایسه دقیقِ `'65' === 65` گزینه انتخابی
 * کاربر پس از بازخوانی صفحه علامت‌گذاری نمی‌شد؛ یعنی فیلتر اعمال بود ولی
 * فهرست «نمایش همه» را نشان می‌داد.
 */
function option(value, label, selected) {
  const isSelected = String(value) === String(selected ?? '');
  return `<option value="${esc(value)}"${isSelected ? ' selected' : ''}>${esc(label)}</option>`;
}

export function filtersHTML() {
  const f = store.filters;
  const banks = availableBanksIn(f.category);
  const s = summary();
  // «نوع عقد» فقط برای محصولات اعتباری معنا دارد؛ در دسته‌های دیگر مخفی می‌ماند.
  const contracts = isCreditCategory(f.category) ? contractCounts(f.category) : null;

  const weightRow = (key) => {
    const meta = WEIGHT_META[key];
    return `<div class="weight">
      <div class="weight-head">
        <span title="${esc(meta.hint)}">${esc(meta.label)}</span>
        <b data-weight-value="${key}">${fa(store.weights[key])}</b>
      </div>
      <input type="range" min="${meta.min}" max="${meta.max}" step="1"
        value="${store.weights[key]}" data-weight="${key}"
        aria-label="وزن ${esc(meta.label)}" />
    </div>`;
  };

  return `
  <aside class="filters panel" aria-label="فیلتر و وزن‌دهی">
    <div class="filter-group">
      <div class="filter-legend">
        <span>جست‌وجو و پالایش</span>
        <button class="reset" type="button" data-action="reset-filters">پاک‌کردن</button>
      </div>

      <label class="field">
        <span class="field-label">بانک / مؤسسه</span>
        <select data-filter="bank">
          ${option('all', `همه (${fa(banks.length)} مورد)`, f.bank)}
          ${banks.map((b) => option(b, b, f.bank)).join('')}
        </select>
      </label>

      <label class="field">
        <span class="field-label">حداقل امتیاز جذابیت</span>
        <select data-filter="minScore">
          ${option('0', 'نمایش همه', f.minScore)}
          ${option('50', '۵۰ و بالاتر', f.minScore)}
          ${option('65', '۶۵ و بالاتر', f.minScore)}
          ${option('75', '۷۵ و بالاتر', f.minScore)}
          ${option('85', '۸۵ و بالاتر', f.minScore)}
        </select>
      </label>

      <label class="field">
        <span class="field-label">کانال دسترسی</span>
        <select data-filter="channel">
          ${option('all', 'همه کانال‌ها', f.channel)}
          ${option('online', 'عمدتاً غیرحضوری (امتیاز دیجیتال ۷۵+)', f.channel)}
          ${option('branch', 'نیازمند مراجعه شعبه', f.channel)}
        </select>
      </label>

      <label class="field">
        <span class="field-label">وضعیت وثیقه</span>
        <select data-filter="collateral">
          ${option('all', 'همه', f.collateral)}
          ${option('none', 'بدون وثیقه یا فقط اعتبارسنجی', f.collateral)}
          ${option('no-guarantor', 'بدون ضامن', f.collateral)}
        </select>
      </label>

      ${
        contracts
          ? `<label class="field">
        <span class="field-label">نوع عقد</span>
        <select data-filter="contract">
          ${option('all', `همه عقود (${fa(contracts.all)})`, f.contract)}
          ${CONTRACT_KEYS
            .map((k) => option(k, `${CONTRACT_META[k].label} (${fa(contracts[k] ?? 0)})`, f.contract))
            .join('')}
        </select>
      </label>`
          : ''
      }

      <label class="field">
        <span class="field-label">سطح اطمینان داده</span>
        <select data-filter="confidence">
          ${option('all', 'همه سطوح', f.confidence)}
          ${option('high', `اطمینان بالا (${fa(s.confidence.high)})`, f.confidence)}
          ${option('medium', `متوسط (${fa(s.confidence.medium)})`, f.confidence)}
          ${option('low', `پایین (${fa(s.confidence.low)})`, f.confidence)}
        </select>
      </label>

      <div style="margin-block-start:var(--sp-3)">
        <label class="check">
          <input type="checkbox" data-filter="onlyFresh" ${f.onlyFresh ? 'checked' : ''} />
          <span>فقط رکوردهای کنترل‌شده در ۶۰ روز اخیر</span>
        </label>
        <label class="check">
          <input type="checkbox" data-filter="onlyStale" ${f.onlyStale ? 'checked' : ''} />
          <span>فقط رکوردهای نیازمند بازبینی</span>
        </label>
      </div>
    </div>

    <div class="filter-group">
      <div class="filter-legend">
        <span>وزن‌های امتیازدهی</span>
        <button class="reset" type="button" data-action="reset-weights">بازنشانی</button>
      </div>

      <div class="seg" role="group" aria-label="پروفایل وزن‌دهی" style="margin-block-end:var(--sp-4);width:100%">
        ${Object.entries(PRESETS)
          .map(
            ([key, p]) =>
              `<button type="button" data-action="preset" data-key="${esc(key)}"
                aria-pressed="${store.activePreset === key}">${esc(p.label)}</button>`,
          )
          .join('')}
      </div>

      ${WEIGHT_KEYS.map(weightRow).join('')}

      <p style="font-size:var(--fs-3xs);color:var(--text-4);line-height:1.9;margin-block-start:var(--sp-2)">
        وزن‌ها بلافاصله روی رتبه‌بندی اثر می‌گذارند. برای دیدن اثر هر بعد، یک وزن را تا انتها ببرید.
      </p>
    </div>
  </aside>`;
}

export function tabsHTML() {
  const s = summary();
  return Object.entries(CATEGORY_META)
    .map(
      ([key, meta]) => `
    <button class="cat-tab" role="tab" data-action="category" data-key="${esc(key)}"
      aria-selected="${store.filters.category === key}"
      style="--tab-color:${esc(meta.color)}">
      <span class="ic" aria-hidden="true">${meta.icon}</span>
      <span>
        <span class="tt">${esc(meta.title)}</span>
        <span class="ct">${fa(s.byCategory[key] ?? 0)} محصول</span>
      </span>
    </button>`,
    )
    .join('');
}

const SORT_LABELS = {
  score: 'بیشترین جذابیت',
  rate: 'بالاترین نرخ',
  fresh: 'تازه‌ترین کنترل',
  speed: 'سریع‌ترین دسترسی',
  digital: 'کاملاً دیجیتال',
  ceiling: 'بیشترین سقف',
  name: 'ترتیب بانک',
};

export function toolbarHTML(rows) {
  return `
  <div class="toolbar panel">
    <span class="count">نمایش <b>${fa(rows.length)}</b> از ${fa(store.products.filter((p) => p.category === store.filters.category).length)} محصول این دسته</span>
    <div class="toolbar-spacer"></div>

    <label class="row" style="gap:var(--sp-2)">
      <span class="field-label" style="margin:0">مرتب‌سازی</span>
      <select data-filter="sort" style="width:auto;min-width:180px">
        ${Object.entries(SORT_LABELS).map(([v, l]) => option(v, l, store.filters.sort)).join('')}
      </select>
    </label>

    <button class="btn btn--sm" type="button" data-action="scroll-compare">
      مقایسه <span class="chip chip--info" style="margin-inline-start:4px">${fa(store.compare.size)}</span>
    </button>
    <button class="btn btn--sm btn--primary" type="button" data-action="download-xlsx"
      data-scope="filtered" title="خروجی اکسل محصولات فیلترشده">
      <span aria-hidden="true">▦</span> خروجی اکسل
    </button>
    <button class="btn btn--sm" type="button" data-action="open-data">مرکز داده</button>
    <button class="btn btn--sm" type="button" data-action="open-method">روش امتیازدهی</button>
  </div>`;
}

/* ---------- کارت محصول ---------- */

function scoreChip(score) {
  const tone = scoreTone(score);
  return `<span class="chip" style="background:${tone.color}22;border-color:${tone.color}55;color:${tone.color}">${esc(tone.label)}</span>`;
}

/**
 * نشان متنی بانک برای کارت.
 *
 * برداشتن دو حرف نخست نام، برای نام‌هایی مثل «بانک قرض‌الحسنه رسالت» نتیجه
 * بی‌معنای «قر» می‌دهد. ابتدا واژه‌های عام (بانک، مؤسسه، قرض‌الحسنه، اعتباری)
 * حذف می‌شوند تا نشان از نام متمایزکننده ساخته شود.
 */
const GENERIC_BANK_WORDS = /^(بانک|مؤسسه|موسسه|قرض‌الحسنه|قرض الحسنه|اعتباری|غیربانکی|ایران|جمهوری|اسلامی)$/;

export function bankMonogram(name) {
  const words = String(name)
    .replace(/[()،,؛;]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^بانک$/, '').trim())
    .filter(Boolean)
    .filter((w) => !GENERIC_BANK_WORDS.test(w));

  // دو حرف نخست نخستین واژه متمایزکننده. تکرارپذیر و پایدار است:
  // «بانک رفاه کارگران» → «رف» و «بانک قرض‌الحسنه رسالت» → «رس».
  const primary = (words.length ? words : [String(name)])[0];
  return primary.slice(0, 2);
}

/**
 * معنای «نرخ حقیقی» در دسته‌های مختلف یکی نیست و برچسب یکسان، کاربر را
 * گمراه می‌کند:
 *   • سپرده — عدد منفی یعنی قدرت خرید از دست می‌رود (خبر بد).
 *   • تسهیلات — عدد منفی یعنی هزینه واقعی استقراض کمتر از تورم است (خبر خوب).
 * بنابراین برچسب و رنگ باید بر پایه دسته تعیین شود، نه بر پایه علامت عدد.
 */
export function realLabel(product) {
  return product.category === 'deposits' || product.category === 'funds' ? 'بازده حقیقی' : 'هزینه حقیقی';
}

export function realTitle(product) {
  return product.category === 'deposits' || product.category === 'funds'
    ? 'بازده حقیقی پس از کسر تورم — عدد منفی یعنی قدرت خرید کاهش می‌یابد'
    : 'هزینه حقیقی استقراض پس از کسر تورم — عدد منفی به سود وام‌گیرنده است';
}

export function realTone(product, real) {
  if (real == null) return 'chip';
  const good = product.category === 'deposits' || product.category === 'funds' ? real > 0 : real < 0;
  return good ? 'chip--good' : 'chip--bad';
}

export function cardHTML(p) {
  const result = resultOf(p.id);
  const score = result.score;
  const tone = scoreTone(score);
  const meta = CATEGORY_META[p.category];
  // ملاک تازگی با موتور امتیازدهی یکی است: جدیدترین تاریخ بازبینی خط لوله یا
  // به‌روزرسانی منبع (mostRecent). پیش‌تر فقط lastUpdated ملاک رنگ نشانگر بود و
  // رکورد «دیروز بازبینی‌شده با منبع کهنه» به‌اشتباه قرمز نشان داده می‌شد.
  const checked = mostRecent(p.lastUpdated, p.lastSeen);
  const fresh = freshness(checked);
  const compared = store.compare.has(p.id);
  const initials = bankMonogram(p.bank);

  const rateDisplay =
    p.rateKind === 'none' || p.rateKnown === false ? '—' : faPercent(p.rate);

  // نرخ مهم‌ترین عدد یک محصول بانکی است؛ پس مثل یک عنوان بزرگ نشان داده می‌شود،
  // نه یک سلول هم‌سایز با سقف و مدت. برچسب هم دقیق‌تر شد: «کارمزد سالانه» با
  // «نرخ سود سالانه» یکی نیست و کاربر را گمراه می‌کرد.
  const rateLabel =
    p.rateKnown === false
      ? p.rateLabel || 'نرخ نامشخص'
      : p.rateKind === 'none'
        ? 'بدون نرخ'
        : p.rateKind === 'fee'
          ? 'کارمزد سالانه'
          : p.category === 'deposits' || p.category === 'funds'
            ? 'نرخ سود سالانه'
            : 'نرخ سالانه';

  // برچسب‌های تکمیلی فقط تا سقف معین نمایش داده می‌شوند؛ از سه‌تا بیشتر،
  // شمارنده می‌آید تا کارت‌های هم‌ردیف کش نیایند و اسکن عمودی ممکن شود.
  const visibleTags = (p.tags || []).slice(0, 2);
  const extraTags = Math.max(0, (p.tags || []).length - visibleTags.length);

  const real =
    result.realRate != null
      ? `<span class="chip ${realTone(p, result.realRate)}" title="${realTitle(p)}">
           ${realLabel(p)} ${faSignedPercent(result.realRate)}</span>`
      : '';

  // نشان نوع عقد فقط برای محصولات اعتباری. برچسب‌ها از ثابت‌های داخلی
  // (CONTRACT_META) می‌آیند، نه از داده — بنابراین جای امن‌اند.
  const contractChip = isCreditCategory(p.category)
    ? `<span class="chip" style="padding:1px 8px">${esc(CONTRACT_META[p.contractType]?.short ?? 'نامشخص')}</span>`
    : '';

  return `
  <article class="card ${compared ? 'is-compared' : ''} ${p.stale ? 'is-stale' : ''}"
    style="--card-accent:${meta.color}22;--card-c:${meta.color}" data-card="${esc(p.id)}">
    <header class="card-head">
      <span class="card-logo" aria-hidden="true">${esc(initials)}</span>
      <div class="card-title">
        <h3>${esc(p.product)}</h3>
        <div class="bank">
          <span>${esc(p.bank)}</span>
          <span class="chip chip--cat-${esc(p.category)}" style="padding:1px 7px">${esc(meta.short)}</span>
          ${p.regulatory ? '<span class="chip chip--info" style="padding:1px 7px">مصوب</span>' : ''}
          ${p.stale ? '<span class="chip chip--warn" style="padding:1px 7px">نیازمند بازبینی</span>' : ''}
          ${p.availability === 'historical' ? '<span class="chip chip--bad" style="padding:1px 7px">تاریخی؛ عرضه جدید تأیید نشده</span>' : ''}
        </div>
      </div>
      <div class="score-ring" title="${esc(tone.label)} — امتیاز ${fa(score)} از ۱۰۰">
        ${scoreRing(score, tone.color, { size: 62 })}
        <span class="txt"><b class="num" style="color:${tone.color}">${fa(score)}</b><span>جذابیت</span></span>
      </div>
    </header>

    <div class="rate-hero">
      <div class="rate-main">
        <span class="v num">${rateDisplay}</span>
        <span class="k">${esc(rateLabel)}</span>
      </div>
      <div class="rate-side">
        <div class="rate-stat">
          <span class="k">سقف / دامنه</span>
          <span class="v">${esc(fa(p.amountLabel || faToman(p.maxAmount) || 'نامشخص'))}</span>
        </div>
        <div class="rate-stat">
          <span class="k">مدت</span>
          <span class="v">${esc(fa(p.termLabel || (p.termMonths ? `${fa(p.termMonths)} ماه` : 'نامشخص')))}</span>
        </div>
      </div>
    </div>

    <p class="card-desc" title="${esc(p.desc)}">${esc(p.desc)}</p>

    <div class="tags">
      <span class="chip" style="padding:1px 8px">${esc(collateralLabel[p.collateralKind] ?? 'نامشخص')}</span>
      ${contractChip}
      ${real}
      ${visibleTags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
      ${extraTags > 0 ? `<span class="tag tag-more" title="${esc((p.tags || []).slice(visibleTags.length).join(' · '))}">+${fa(extraTags)}</span>` : ''}
    </div>

    <footer class="card-foot">
      <span class="freshness ${fresh}">
        <span aria-hidden="true">●</span>
        ${(() => {
          // دو تاریخ متفاوت است: زمان بازبینی توسط خط لوله، و زمان
          // به‌روزرسانی خود منبع. نمایش هر دو، تصویر صادقانه‌تری می‌دهد.
          const srcDate = p.lastUpdated;
          const srcOld = srcDate && daysSince(srcDate) > 90;
          return `کنترل ${esc(faAgo(checked))}${srcOld ? ` · منبع: ${esc(faDate(srcDate))}` : ''}`;
        })()}
      </span>
      <span class="card-actions">
        <button class="btn btn--sm ${compared ? 'btn--primary' : ''}" type="button"
          data-action="toggle-compare" data-id="${esc(p.id)}">
          ${compared ? '✓ در مقایسه' : 'افزودن به مقایسه'}
        </button>
        <button class="btn btn--sm" type="button" data-action="detail" data-id="${esc(p.id)}">جزئیات</button>
      </span>
    </footer>
  </article>`;
}


export function cardsHTML(rows) {
  if (!rows.length) return emptyHTML();
  return rows.map(cardHTML).join('');
}

function emptyHTML() {
  return `
  <div class="empty-state">
    <span class="ic" aria-hidden="true">🔍</span>
    <h3>محصولی با این فیلترها پیدا نشد</h3>
    <p>محدوده فیلترها را گسترده‌تر کنید، یا دسته دیگری را انتخاب کنید. اگر به‌تازگی داده‌ای وارد کرده‌اید، مطمئن شوید دسته‌بندی آن با دسته فعال هم‌خوان است.</p>
    <button class="btn btn--sm" type="button" data-action="reset-filters">پاک‌کردن فیلترها</button>
  </div>`;
}

/* ---------- رتبه‌بندی ---------- */

export function rankedProducts(rows) {
  return rows.filter((p) => p.availability !== 'historical')
    .sort((a, b) => resultOf(b.id).score - resultOf(a.id).score);
}

export function rankHTML(rows) {
  const eligible = rankedProducts(rows);
  const top = eligible.slice(0, 8);
  const meta = CATEGORY_META[store.filters.category];

  if (!top.length) {
    return `<div class="panel panel-pad" style="margin-block-start:var(--sp-5)">
      <div class="section-title" style="margin-block-start:0">رتبه‌بندی جذابیت — ${esc(meta.title)}</div>
      <p style="font-size:var(--fs-xs);color:var(--text-3)">برای این فیلترها محصولی برای رتبه‌بندی وجود ندارد.</p>
    </div>`;
  }

  return `
  <section class="panel panel-pad" style="margin-block-start:var(--sp-5)" aria-label="رتبه‌بندی جذابیت">
    <div class="row row-between" style="margin-block-end:var(--sp-4)">
      <div>
        <h3 style="font-size:var(--fs-sm);margin:0">رتبه‌بندی جذابیت — ${esc(meta.title)}</h3>
        <p style="font-size:var(--fs-3xs);color:var(--text-4);margin:2px 0 0">
          بر پایه وزن‌های جاری شما و با تعدیل نرخ حقیقی · ${esc(meta.desc)}
        </p>
      </div>
      <div class="row"><span class="chip">${fa(eligible.length)} محصول در رتبه‌بندی</span> <button class="btn btn--sm" type="button" data-action="download-xlsx" data-scope="rank">خروجی اکسل رتبه‌بندی</button></div>
    </div>

    <div class="rank-list">
      ${
        /* ستون امتیاز را روی گسترهٔ همین فهرست نرمال می‌کنیم: وقتی هشت رکورد
           برتر همه بین ۶۷ تا ۷۰ امتیاز دارند، نوار خام همه تقریباً پُر می‌شود و
           تفاوت رتبه‌ها دیده نمی‌شود. با نگاشت min-max به بازهٔ ۱۸–۱۰۰، تفاوت‌ها
           قابل دیدن می‌شود؛ در حالت تساوی کامل، همه پُر می‌مانند و گمراه‌کننده
           نیست. */
        (() => {
          const scores = top.map((p) => resultOf(p.id).score);
          const min = Math.min(...scores);
          const max = Math.max(...scores);
          const span = max - min;
          return top
            .map((p, i) => {
              const result = resultOf(p.id);
              const width = span > 0 ? 18 + ((result.score - min) / span) * 82 : 100;
              const ratePart =
                p.rateKnown === false || p.rateKind === 'none'
                  ? 'نرخ نامشخص'
                  : `${p.rateKind === 'fee' ? 'کارمزد' : 'نرخ'} ${faPercent(p.rate)}`;
              return `<div class="rank-item">
            <span class="pos num">${fa(i + 1)}</span>
            <div class="body">
              <div class="top">
                <span class="nm">${esc(p.bank)} — ${esc(p.product)}</span>
                <span class="sc num">${fa(result.score)}</span>
              </div>
              <div class="bar"><i style="width:${width.toFixed(1)}%"></i></div>
              <div class="rk-meta"><span>${esc(ratePart)}</span>${p.maxAmount ? `<span>سقف ${esc(faToman(p.maxAmount))}</span>` : ''}</div>
            </div>
            <button class="btn btn--sm" type="button" data-action="detail" data-id="${esc(p.id)}">جزئیات</button>
          </div>`;
            })
            .join('');
        })()
      }
    </div>
  </section>`;
}

/* ---------- جدول مقایسه ---------- */

/** آیا برای این محصول می‌توان قسط در سقف مجاز را معنا کرد؟ */
function isFinanced(p) {
  return (p.category === 'loans' || p.category === 'credit') && p.maxAmount && p.termMonths && p.availability !== 'historical' && canEstimateLoan(p);
}

/** آیا سقف این محصول مشروط است (نه یک حق قطعی)؟ */
export function isContingent(p) {
  return p?.ceilingContingent === true;
}

/** خانوادهٔ «بازده‌محور»: هرچه نرخ بالاتر، برای مشتری بهتر (در برابر خانوادهٔ «هزینه‌محور») */
function isYieldFamily(p) {
  return p.category === 'deposits' || p.category === 'funds';
}

export function compareHTML() {
  const items = store.products.filter((p) => store.compare.has(p.id));

  if (!items.length) {
    return `<section class="panel panel-pad" style="margin-block-start:var(--sp-5)" id="compare-section">
      <div class="row row-between">
        <h3 style="font-size:var(--fs-sm);margin:0">جدول مقایسه</h3>
      </div>
      <p style="font-size:var(--fs-xs);color:var(--text-3);margin-block-start:var(--sp-2)">
        هنوز محصولی برای مقایسه انتخاب نشده است. از دکمه «افزودن به مقایسه» روی کارت‌ها استفاده کنید؛
        می‌توانید محصولات دسته‌های مختلف را با هم بسنجید.
      </p>
    </section>`;
  }

  const inflation = store.indicators?.inflationAnnual?.value ?? null;

  // انتخاب «مقدار برتر» هر ردیف.
  //
  // جهتِ «بهتر» برای همه ردیف‌ها یکی نیست و درست نبودن آن، سبزِ گمراه‌کننده
  // می‌سازد:
  //   • نرخ و بازده/هزینه حقیقی — به خانوادهٔ محصول وابسته است: در سپرده و
  //     صندوق «بالاترین نرخ» برتر است، در تسهیلات و اعتبار «کم‌ترین هزینه».
  //     مقایسه فقط درون هر خانواده انجام می‌شود تا برنده یک خانواده، ردیف را
  //     از خانوادهٔ دیگر دزدیده نشود.
  //   • قسط، کل هزینه مالی، حداقل مبلغ — کمتر بهتر است.
  //   • مدت بازپرداخت — برای همه به یک معنا نیست (کمتر = هزینه کمتر ولی بار
  //     ماهانه سنگین‌تر)؛ بدون داوری، رنگ سبز نمی‌گیرد.
  //
  // در ردیف‌های وابسته به سقف (قسط، سقف مبلغ، کل هزینه مالی)، محصولی که سقفش
  // مشروط به سپرده یا امتیاز است کنار گذاشته می‌شود؛ در غیر این صورت محصولی با
  // سقف ۴ میلیاردیِ فرضی، برنده «کم‌ترین قسط» می‌شود و مقایسه بی‌معنا می‌گردد.
  const rows = [
    { key: 'score', label: 'امتیاز جذابیت', dir: 'max', get: (p) => scoreOf(p.id), fmt: (v) => fa(v) },
    { key: 'real', label: 'بازده/هزینه حقیقی', dir: 'family', get: (p) => resultOf(p.id).realRate, fmt: (v) => (v == null ? '—' : faSignedPercent(v)) },
    { key: 'rate', label: 'نرخ / کارمزد سالانه', dir: 'family', get: (p) => (p.rateKind === 'none' || p.rateKnown === false ? null : p.rate), fmt: (v) => faPercent(v) },
    { key: 'max', label: 'سقف مبلغ', dir: 'max', contingent: true, get: (p) => p.maxAmount, fmt: (v) => (v == null ? '—' : faToman(v)) },
    { key: 'min', label: 'حداقل مبلغ', dir: 'min', get: (p) => p.minAmount, fmt: (v) => faToman(v) },
    { key: 'term', label: 'مدت بازپرداخت', get: (p) => p.termMonths, fmt: (v) => (v ? `${fa(v)} ماه` : '—') },
    { key: 'installment', label: 'بیشترین قسط تقریبی (در سقف مجاز)', dir: 'min', contingent: true, get: (p) => { if (!isFinanced(p)) return null; const plan = scheduleFor(p, p.maxAmount, p.termMonths); return plan.maxInstallment ?? plan.installment; }, fmt: (v) => faToman(v) },
    { key: 'interest', label: 'کل هزینه مالی (سود یا کارمزد)', dir: 'min', contingent: true, get: (p) => (isFinanced(p) ? scheduleFor(p, p.maxAmount, p.termMonths).totalInterest : null), fmt: (v) => faToman(v) },
    { key: 'collateral', label: 'وثیقه / ضمانت', get: (p) => null, fmt: (_, p) => esc(fa(p.collateral)) },
    { key: 'digital', label: 'امتیاز دیجیتال', dir: 'max', get: (p) => p.digital, fmt: (v) => fa(Math.round(v)) },
    { key: 'friction', label: 'کمبود اصطکاک', dir: 'max', get: (p) => p.friction, fmt: (v) => fa(Math.round(v)) },
    { key: 'fresh', label: 'آخرین کنترل خط لوله', get: (p) => null, fmt: (_, p) => { const c = mostRecent(p.lastSeen, p.lastVerified, p.source?.checked, p.lastUpdated); return c ? esc(faDate(c)) : '—'; } },
    { key: 'srcFresh', label: 'به‌روزرسانی منبع', get: (p) => null, fmt: (_, p) => (p.lastUpdated ? esc(faDate(p.lastUpdated)) : '—') },
    { key: 'conf', label: 'اطمینان منبع', get: (p) => null, fmt: (_, p) => esc((confChip[p.confidence] ?? confChip.medium)[1]) },
  ];

  // bestByRow: کلید ردیف → شناسه محصولاتی که در محدوده (خانواده) خودشان برترند
  const bestByRow = new Map();
  const markBest = (key, p) => {
    if (!bestByRow.has(key)) bestByRow.set(key, new Set());
    bestByRow.get(key).add(p.id);
  };
  for (const row of rows) {
    if (!row.dir) continue;
    const eligible = items.filter((p) => p.availability !== 'historical' && (!row.contingent || !p.ceilingContingent));
    const withVals = eligible
      .map((p) => [p, row.get(p)])
      .filter(([, v]) => typeof v === 'number' && Number.isFinite(v));

    if (row.dir === 'family') {
      for (const family of [true, false]) {
        const group = withVals.filter(([p]) => isYieldFamily(p) === family);
        if (group.length < 2) continue;
        const vals = group.map(([, v]) => v);
        const best = family ? Math.max(...vals) : Math.min(...vals);
        for (const [p, v] of group) if (v === best) markBest(row.key, p);
      }
    } else {
      if (withVals.length < 2) continue;
      const vals = withVals.map(([, v]) => v);
      const best = row.dir === 'min' ? Math.min(...vals) : Math.max(...vals);
      for (const [p, v] of withVals) if (v === best) markBest(row.key, p);
    }
  }
  const mixedFamilies = items.some(isYieldFamily) && items.some((p) => !isYieldFamily(p));

  return `
  <section class="panel panel-pad" style="margin-block-start:var(--sp-5)" id="compare-section" aria-label="جدول مقایسه">
    <div class="row row-between" style="margin-block-end:var(--sp-4)">
      <div>
        <h3 style="font-size:var(--fs-sm);margin:0">جدول مقایسه انتخابی</h3>
        <p style="font-size:var(--fs-3xs);color:var(--text-4);margin:2px 0 0">
          ${fa(items.length)} محصول · مقادیر برتر هر ردیف با رنگ سبز مشخص شده‌اند${inflation != null ? ` · نرخ حقیقی با تورم ${faPercent(inflation)} محاسبه شده` : ''}
          ${items.some((p) => p.rateKind === 'fee') ? '<br>قسط قرض‌الحسنه ممکن است متغیر باشد؛ بیشترین قسط برآوردی با فرض کارمزد سالانه روی مانده نمایش داده می‌شود.' : ''}
          ${items.some((p) => p.availability === 'historical') ? '<br>رکوردهای تاریخی در انتخاب مقدار برتر لحاظ نمی‌شوند.' : ''}
          ${mixedFamilies ? '<br>در ردیف‌های نرخ و بازده/هزینه حقیقی، برترین مقدار درون هر خانواده (سپرده/صندوق در برابر تسهیلات/اعتبار) جداگانه مشخص می‌شود' : ''}
          ${items.some((p) => p.ceilingContingent) ? '<br>≈ سقف مشروط به سپرده، امتیاز یا مصوبه اعتباری — محاسبه در این سقف فرضی است و در انتخاب مقدار برتر لحاظ نشده' : ''}
        </p>
      </div>
      <div class="row" style="gap:var(--sp-2)">
        <button class="btn btn--sm" type="button" data-action="compare-fullscreen"
          title="نمایش جدول مقایسه در کل صفحه">حالت تمام‌عرض</button>
        <button class="btn btn--sm" type="button" data-action="copy-compare-link"
          title="کپی لینکی که این همین انتخاب مقایسه را برای دیگران باز می‌کند">کپی لینک</button>
        <button class="btn btn--sm btn--primary" type="button" data-action="download-xlsx" data-scope="compare">خروجی اکسل مقایسه</button>
        <button class="btn btn--sm btn--danger" type="button" data-action="clear-compare">پاک‌کردن</button>
      </div>
    </div>

    <div class="table-wrap">
      <table class="compare">
        <thead>
          <tr>
            <th scope="col">معیار</th>
            ${items.map((p) => `<th scope="col">
              <span class="prod-name">${esc(p.product)}</span><br>
              <span class="prod-bank">${esc(p.bank)}</span>
            </th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map((row) => {
              return `<tr>
                <th scope="row">${esc(row.label)}</th>
                ${items
                  .map((p) => {
                    const v = row.get(p);
                    const hypothetical = row.contingent && p.ceilingContingent && v != null;
                    const isBest =
                      !hypothetical &&
                      typeof v === 'number' && Number.isFinite(v) &&
                      bestByRow.get(row.key)?.has(p.id) === true;

                    const content = row.fmt(v, p);
                    const cell = hypothetical
                      ? `<span title="سقف این محصول مشروط به سپرده، امتیاز یا مصوبه اعتباری است؛ مبلغ واقعی ممکن است کمتر باشد">≈ ${content}</span>`
                      : content;
                    return `<td class="${isBest ? 'best' : ''}${hypothetical ? ' estimated' : ''}">${cell}</td>`;
                  })
                  .join('')}
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  </section>`;
}

/* ---------- نمودارها ---------- */

export function chartsHTML(rows) {
  const s = summary();
  const inflation = store.indicators?.inflationAnnual?.value ?? null;

  const slices = Object.entries(CATEGORY_META).map(([key, meta]) => ({
    label: meta.title,
    value: s.byCategory[key] ?? 0,
    color: meta.color,
  }));

  const ladderRows = (store.ranges?.depositCaps ?? []).map((r) => ({
    label: r.label,
    rate: r.rate,
    note: r.note,
    negative: r.rate < (inflation ?? 0),
  }));

  const loanRows = (store.ranges?.loanCaps ?? []).map((r) => ({
    label: r.label,
    rate: r.rate,
    note: r.note,
  }));

  const topByBenefit = [...rows]
    .sort((a, b) => b.benefit - a.benefit)
    .slice(0, 6)
    .map((p) => ({
      label: `${p.bank.replace(/^بانک\s*/, '')} — ${p.product.slice(0, 26)}`,
      value: Math.round(p.benefit),
      color: CATEGORY_META[p.category].color,
    }));

  return `
  <div class="row row-between" style="margin-block-start:var(--sp-5)"><h3>نمودارها</h3><button class="btn btn--sm" type="button" data-action="download-xlsx" data-scope="charts">خروجی اکسل داده‌های نمودارها</button></div>
  <section class="chart-grid" style="margin-block-start:var(--sp-5)">
    <div class="panel chart-card">
      <div class="chart-head">
        <div>
          <h3>نردبان نرخ سود در برابر تورم</h3>
          <p>مقایسه نرخ‌های مرجع گزارش‌شده با تورم سالانه — نرخ‌های زیر تورم، بازده حقیقی منفی دارند</p>
        </div>
      </div>
      ${rateLadder(ladderRows, inflation)}
    </div>

    <div class="panel chart-card">
      <div class="chart-head">
        <div>
          <h3>نرخ تسهیلات و کارمزد قرض‌الحسنه</h3>
          <p>نرخ‌های مرجع ثبت‌شده؛ شرایط قرارداد و دوره باید جداگانه بررسی شوند</p>
        </div>
      </div>
      ${rateLadder(loanRows, inflation)}
    </div>

    <div class="panel chart-card">
      <div class="chart-head">
        <div>
          <h3>پوشش دسته‌ها</h3>
          <p>توزیع ${fa(s.total)} محصول ثبت‌شده در پنج دسته اصلی</p>
        </div>
      </div>
      <div class="donut-wrap">
        <div class="donut">
          ${donut(slices, { size: 160 })}
          <div class="center">
            <b class="num">${fa(s.total)}</b>
            <span>محصول</span>
          </div>
        </div>
        <div class="legend">
          ${slices
            .map(
              (sl) => `<div class="legend-row">
                <span class="swatch" style="background:${sl.color}"></span>
                <span>${esc(sl.label)}</span>
                <span class="n">${fa(sl.value)}</span>
              </div>`,
            )
            .join('')}
        </div>
      </div>
    </div>

    <div class="panel chart-card">
      <div class="chart-head">
        <div>
          <h3>بالاترین مزیت مالی در این دسته</h3>
          <p>امتیاز خام مزیت (پیش از اعمال وزن‌های شما)</p>
        </div>
      </div>
      ${compareBars(topByBenefit, { max: 100 })}
    </div>
  </section>`;
}

/* ---------- کشو جزئیات ---------- */

export function detailHTML(p) {
  if (!p) return '';
  const result = resultOf(p.id);
  const tone = scoreTone(result.score);
  const meta = CATEGORY_META[p.category];
  const inflation = store.indicators?.inflationAnnual?.value ?? null;
  const isLoan = p.category === 'loans' || p.category === 'credit';
  // همان ملاک موتور امتیازدهی و کارت: جدیدترین تاریخ بازبینی یا به‌روزرسانی منبع
  const checked = mostRecent(p.lastUpdated, p.lastSeen);

  const spec = (k, v) => `<div class="spec"><span class="k">${esc(k)}</span><span class="v">${v}</span></div>`;

  const isFee = p.rateKind === 'fee';
  const summaryFinance = isLoan && p.maxAmount && p.termMonths && p.availability !== 'historical' ? loanSummary(p, { inflation }) : null;

  const calcSection =
    isLoan && p.maxAmount && p.availability !== 'historical' && canEstimateLoan({ ...p, rateKnown: true })
      ? `
    <div class="section-title">ماشین‌حساب اقساط</div>
    <div class="calc" data-calc data-id="${esc(p.id)}"
      data-max="${esc(Number(p.maxAmount) || 0)}" data-min="${esc(Number(p.minAmount) || 0)}"
      data-rate="${p.rateKnown === false ? '' : esc(Number(p.rate) || 0)}" data-term="${esc(Number(p.termMonths) || 36)}">
      <div class="row" style="gap:var(--sp-3)">
        <label class="field" style="flex:1;min-width:150px">
          <span class="field-label">مبلغ تسهیلات (میلیون تومان)</span>
          <input type="number" data-calc-input="amount" min="1" step="1"
            value="${Math.round((p.maxAmount || 100000000) / 1e6)}" />
        </label>
        <label class="field" style="flex:1;min-width:120px">
          <span class="field-label">تعداد اقساط (ماه)</span>
          <input type="number" data-calc-input="months" min="1" max="360" step="1"
            value="${p.termMonths || 36}" />
        </label>
        <label class="field" style="flex:1;min-width:120px">
          <span class="field-label">${p.rateKind === 'fee' ? 'کارمزد سالانه (٪)' : 'نرخ سود سالانه (٪)'}${p.rateKnown === false ? ' — نامشخص؛ وارد کنید' : ''}</span>
          <input type="number" data-calc-input="rate" min="0" max="100" step="0.1"
            value="${p.rateKnown === false ? '' : p.rate}" />
        </label>
        <label class="field" style="flex:1;min-width:120px">
          <span class="field-label">هزینه کسر از اصل (٪، اختیاری)</span>
          <input type="number" data-calc-input="upfront" min="0" max="99" step="0.1" value="0" />
        </label>
      </div>
      <div class="calc-out" data-calc-out></div>
      <div class="row" style="gap:var(--sp-2)">
        <button class="btn btn--sm" type="button" data-action="calc-reset">بازگشت به مقادیر محصول</button>
        <span style="font-size:var(--fs-3xs);color:var(--text-4)">
          ${p.rateKind === 'fee'
            ? (p.feeModel === 'one-time' ? 'کارمزد یک‌باره طبق مدل ثبت‌شده' : 'برآورد: کارمزد سالانه روی مانده؛ قسط کارمزد در آغاز هر سال متفاوت است. قرارداد بانک ملاک است.')
            : 'روش جدید = اقساط مساوی با نرخ مؤثر روی مانده · روش قدیمی = سود مازاد تقسیم‌شده'}
        </span>
      </div>
    </div>`
      : (isLoan && p.maxAmount && p.availability !== 'historical' && !canEstimateLoan({ ...p, rateKnown: true })
        ? '<p class="chip chip--warn">برنامه اقساط یا شیوه کارمزد این محصول نامشخص یا متغیر است؛ برآورد قسط ارائه نمی‌شود.</p>' : '');

  const depositSection =
    (p.category === 'deposits' || p.category === 'funds') && inflation != null && p.rate > 0
      ? `
    <div class="section-title">تحلیل بازده حقیقی</div>
    <div class="calc-out">
      <div><span class="k">نرخ اسمی</span><span class="v num">${faPercent(p.rate)}</span></div>
      <div><span class="k">تورم سالانه</span><span class="v num" style="color:var(--danger)">${faPercent(inflation)}</span></div>
      <div><span class="k">${realLabel(p)}</span><span class="v num" style="color:${result.realRate == null ? 'var(--text-3)' : realTone(p, result.realRate) === 'chip--good' ? 'var(--brand)' : 'var(--danger)'}">${result.realRate == null ? '—' : faSignedPercent(result.realRate)}</span></div>
      <div><span class="k">ارزش ۱۰۰ میلیون پس از یک سال</span><span class="v num">${faToman(Math.round(100_000_000 * ((1 + p.rate / 100) / (1 + inflation / 100))), { short: true })}</span></div>
    </div>
    <p style="font-size:var(--fs-3xs);color:var(--text-4);margin-block-start:var(--sp-2);line-height:1.9">
      محاسبه بر پایه رابطه فیشر: ارزش حقیقی = مبلغ اسمی × (۱ + نرخ) ÷ (۱ + تورم).
      اگر این عدد کمتر از ۱۰۰ میلیون تومان باشد، سپرده‌گذاری قدرت خرید را کاهش داده است.
    </p>`
      : '';

  const explain = explainScore(p, result, { inflation });

  return `
  <div class="drawer-head">
    <div style="flex:1;min-width:0">
      <div class="row" style="gap:var(--sp-2);margin-block-end:var(--sp-2)">
        <span class="chip chip--cat-${esc(p.category)}">${esc(meta.title)}</span>
        ${p.regulatory ? '<span class="chip chip--info">مصوب نهاد ناظر</span>' : ''}
        ${p.availability === 'historical' ? '<span class="chip chip--bad">تاریخی؛ عرضه جدید تأیید نشده</span>' : ''}
        ${p.multiPlan ? '<span class="chip chip--warn" title="این صفحه بسته چند طرح مستقل است؛ سقف و مدت نوشته‌شده به یک محصول واحد تعلق ندارد">بسته چندطرحی</span>' : ''}
        ${p.autoDiscovered ? '<span class="chip">گردآوری خودکار</span>' : '<span class="chip chip--good">دستی‌گردآوری</span>'}
      </div>
      <h2>${esc(p.product)}</h2>
      <div style="font-size:var(--fs-2xs);color:var(--text-3);margin-block-start:3px">
        ${esc(fa(p.bank))}${p.audience ? ` · ${esc(fa(p.audience))}` : ''}
      </div>
    </div>
    <button class="btn btn--icon btn--ghost" type="button" data-action="close-drawer" aria-label="بستن">✕</button>
  </div>

  <div class="drawer-body">
    <button class="btn btn--sm" type="button" data-action="download-xlsx" data-scope="detail" data-id="${esc(p.id)}">خروجی اکسل این محصول</button>
    ${p.availability === 'historical' ? `<p class="chip chip--warn">${esc(p.availabilityNote || 'این رکورد تاریخی است؛ امکان عرضه جدید آن تأیید نشده است.')} ${p.availabilitySource?.url ? `<a href="${safeUrl(p.availabilitySource.url)}" target="_blank" rel="noopener noreferrer">اطلاعیه مرجع</a>` : ''}</p>` : ''}
    <div class="row row-between" style="margin-block-end:var(--sp-4)">
      <div class="score-ring" style="width:74px;height:74px">
        ${scoreRing(result.score, tone.color, { size: 74, stroke: 6 })}
        <span class="txt"><b class="num" style="color:${tone.color};font-size:var(--fs-xl)">${fa(result.score)}</b><span>جذابیت</span></span>
      </div>
      <div style="flex:1;text-align:end">
        ${scoreChip(result.score)}
        <div style="font-size:var(--fs-2xs);color:var(--text-4);margin-block-start:4px">
          ${checked ? `آخرین کنترل: ${esc(faDate(checked))} (${esc(faAgo(checked))})` : 'تاریخ کنترل نامشخص'}
          ${p.lastUpdated && p.lastUpdated !== checked ? ` · به‌روزرسانی منبع: ${esc(faDate(p.lastUpdated))}` : ''}
        </div>
      </div>
    </div>

    <div class="spec-grid">
      ${spec('نرخ / کارمزد', p.rateKind === 'none' ? 'غیرنرخ‌دار' : p.rateKnown === false ? esc(p.rateLabel || 'نامشخص') : faPercent(p.rate))}
      ${spec('سقف مبلغ', esc(fa(p.amountLabel || faToman(p.maxAmount))))}
      ${p.multiPlan ? `<div><span class="k">توجه</span><span class="v" style="font-size:var(--fs-3xs);color:var(--text-3);line-height:1.9">این صفحه یک بسته چند طرح مستقل است؛ سقف و مدت بازپرداخت بین طرح‌ها متفاوت است و ارقام منفرد در جدول مقایسه آورده نمی‌شود.</span></div>` : ''}
      ${spec('حداقل مبلغ', esc(faToman(p.minAmount)))}
      ${spec('مدت', esc(fa(p.termLabel || (p.termMonths ? `${fa(p.termMonths)} ماه` : 'نامشخص'))))}
      ${isLoan ? spec('نوع عقد', `${esc(CONTRACT_META[p.contractType]?.label ?? 'نامشخص')}${CONTRACT_META[p.contractType]?.hint ? ` <span style="font-size:var(--fs-3xs);color:var(--text-4)">(${esc(CONTRACT_META[p.contractType].hint)})</span>` : ''}`) : ''}
      ${spec('وثیقه / ضمانت', esc(fa(p.collateral)))}
      ${spec('نوع وثیقه', esc(collateralLabel[p.collateralKind] ?? 'نامشخص'))}
      ${spec('سطح اطمینان', esc((confChip[p.confidence] ?? confChip.medium)[1]))}
      ${spec(realLabel(p), result.realRate != null ? faSignedPercent(result.realRate) : '—')}
    </div>

    ${calcSection}
    ${depositSection}

    <div class="section-title">توضیح محصول</div>
    <p style="font-size:var(--fs-xs);line-height:2.05;color:var(--text-2)">${esc(p.desc)}</p>

    ${
      p.requirements?.length
        ? `<div class="section-title">شرایط و مدارک</div>
           <ul class="req-list">${p.requirements.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>`
        : ''
    }

    ${
      p.tags?.length
        ? `<div class="section-title">برچسب‌ها</div>
           <div class="tags">${p.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>`
        : ''
    }

    <div class="section-title">چرا این امتیاز؟</div>
    <ul class="req-list">${explain.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>

    <div class="section-title">تفکیک امتیاز</div>
    <div class="ladder">
      ${WEIGHT_KEYS.map((k) => {
        const v = Math.round(result.parts[k] ?? 0);
        return `<div class="ladder-row">
          <span class="lbl">${esc(WEIGHT_META[k].label)}</span>
          <span class="ladder-track"><i style="width:${v}%"></i></span>
          <span class="val">${fa(v)}</span>
        </div>`;
      }).join('')}
    </div>

    ${
      summaryFinance
        ? `<div class="section-title">تحلیل تسهیلات در سقف مجاز</div>
           <div class="calc-out">
             <div><span class="k">${isFee ? 'قسط معمول اصل' : 'قسط (روش جدید)'}</span><span class="v num">${faToman(summaryFinance.standard.installment, { short: false })}</span></div>
             ${isFee && summaryFinance.standard.firstFee != null ? `<div><span class="k">کارمزد سال نخست</span><span class="v num">${faToman(summaryFinance.standard.firstFee, { short: false })}</span></div>` : ''}
             ${isFee ? '' : `<div><span class="k">قسط (روش قدیمی)</span><span class="v num">${faToman(summaryFinance.legacy.installment, { short: false })}</span></div>`}
             <div><span class="k">${isFee ? 'کل کارمزد' : 'کل سود'}</span><span class="v num">${faToman(summaryFinance.standard.totalInterest, { short: false })}</span></div>
             <div><span class="k">نرخ مؤثر سالانه</span><span class="v num">${faPercent(summaryFinance.effective, 2)}</span></div>
           </div>
           <p style="font-size:var(--fs-3xs);color:var(--text-4);margin-block-start:var(--sp-2);line-height:1.9">
             ${isFee
               ? (p.feeModel === 'one-time' ? 'کارمزد طبق مدل ثبت‌شده یک‌بار محاسبه شده است؛ قرارداد بانک ملاک نهایی است.' : `این محاسبه تخمینی است: کارمزد سالانه بر مانده در آغاز هر سال پرداخت می‌شود و اقساط اصل جداست. برای ماه‌های ناقص کارمزد متناسب محاسبه می‌شود؛ جزئیات قرارداد بانک ممکن است متفاوت باشد.`)
               : `تفاوت دو روش در این محصول ${faToman(summaryFinance.difference)} است.
                  نرخ مؤثر مرکب بدون فرض کسر اولیه محاسبه شده است. بیمه، هزینه ضامن و خواب سپرده در آن نیستند.`}
           </p>
           ${
             inflation != null && summaryFinance.standard.installment > 0
               ? (() => {
                   const trajectory = installmentInflationTrajectory(
                     summaryFinance.standard.installment,
                     summaryFinance.months,
                     inflation,
                   );
                   if (trajectory.length <= 1) return '';
                   return `
                     <div class="section-title">شبیه‌ساز ذوب تورمی اقساط (کاهش بار واقعی بدهی)</div>
                     <div class="spec-grid">
                       ${trajectory
                         .map(
                           (t) => `
                         <div class="spec">
                           <span class="k">سال ${fa(t.year)} (${fa(t.erosionPercent)}٪ افت بار قسط)</span>
                           <span class="v num" style="color:var(--brand)">${faToman(t.realPurchasingPower)}</span>
                         </div>`,
                         )
                         .join('')}
                     </div>
                     <p style="font-size:var(--fs-3xs);color:var(--text-4);margin-block-start:var(--sp-1);line-height:1.9">
                       با توجه به تورم سالانه ${faPercent(inflation)}، ارزش واقعی قسط اسمی ${faToman(summaryFinance.standard.installment, { short: false })} به مرور زمان کاهش می‌یابد.
                       در سال ${fa(trajectory[trajectory.length - 1].year)}، ارزش قدرت خرید این قسط معادل تنها ${faToman(trajectory[trajectory.length - 1].realPurchasingPower)} خواهد بود (${fa(trajectory[trajectory.length - 1].erosionPercent)}٪ افت بار پرداخت به سود وام‌گیرنده).
                     </p>
                   `;
                 })()
               : ''
           }`
        : ''
    }
    ${
      p.collateralKind === 'deposit-block'
        ? `<div class="spec" style="border-color:var(--danger);background:rgba(255,107,129,0.08);margin-block:var(--sp-3)">
             <span class="k" style="color:var(--danger);font-weight:bold">⚠️ هشدار تله مسدودی سپرده</span>
             <span class="v" style="font-size:var(--fs-3xs);color:var(--text-2);line-height:1.9">
               مسدودسازی سپرده می‌تواند هزینه فرصت ایجاد کند. بدون دانستن مبلغ، مدت مسدودی و سود سپرده نمی‌توان افزایش نرخ مؤثر را با اطمینان محاسبه کرد.
             </span>
           </div>`
        : ''
    }
  </div>

  <div class="drawer-foot">
    ${
      p.source?.url
        ? `<a class="btn btn--sm" href="${safeUrl(p.source.url)}" target="_blank" rel="noopener noreferrer">
             مشاهده منبع: ${esc(p.source.title || 'لینک')}</a>`
        : ''
    }
    <button class="btn btn--sm ${store.compare.has(p.id) ? 'btn--primary' : ''}" type="button"
      data-action="toggle-compare" data-id="${esc(p.id)}">
      ${store.compare.has(p.id) ? '✓ در مقایسه' : 'افزودن به مقایسه'}
    </button>
  </div>`;
}

/* ---------- مرکز داده ---------- */

export function dataModalHTML() {
  const s = summary();
  const sources = store.meta?.sources ?? [];
  const changelog = store.changelog;
  const history = store.history ?? [];
  const transparency = store.transparency ?? [];
  const weekly = store.weeklyReport;

  const changelogSection = changelog
    ? `<div class="section-title">آخرین گزارش تغییرات — ${esc(fa(changelog.summary?.totalChanges ?? 0))} مورد</div>
       <div class="spec-grid" style="margin-block-end:var(--sp-3)">
         <div class="spec"><span class="k">افزوده‌شده</span><span class="v num" style="color:var(--brand)">${fa(changelog.summary?.added ?? 0)}</span></div>
         <div class="spec"><span class="k">تغییر نرخ</span><span class="v num" style="color:var(--warn)">${fa(changelog.summary?.rateChanged ?? 0)}</span></div>
         <div class="spec"><span class="k">تغییر سقف</span><span class="v num">${fa(changelog.summary?.amountChanged ?? 0)}</span></div>
         <div class="spec"><span class="k">بازگشته از کهنگی</span><span class="v num" style="color:var(--brand)">${fa(changelog.summary?.revived ?? 0)}</span></div>
         <div class="spec"><span class="k">کهنه‌شده</span><span class="v num" style="color:var(--danger)">${fa(changelog.summary?.staleNow ?? 0)}</span></div>
       </div>
       ${
         changelog.added?.length
           ? `<div style="margin-block-end:var(--sp-3)">
               <div style="font-size:var(--fs-3xs);color:var(--text-4);margin-block-end:var(--sp-1)">محصولات جدید این هفته</div>
               <ul class="req-list">
                 ${changelog.added
                   .slice(0, 5)
                   .map((c) => `<li><b>${esc(c.bank)}</b> — ${esc(c.product)} <span class="num" style="color:var(--text-4)">(${faPercent(c.rate ?? 0)})</span></li>`)
                   .join('')}
               </ul>
             </div>`
           : ''
       }
       ${
         changelog.rateChanged?.length
           ? `<div style="margin-block-end:var(--sp-3)">
               <div style="font-size:var(--fs-3xs);color:var(--text-4);margin-block-end:var(--sp-1)">تغییرات نرخ</div>
               <ul class="req-list">
                 ${changelog.rateChanged
                   .slice(0, 5)
                   .map((c) => `<li><b>${esc(c.bank)}</b> — ${esc(c.product)}: ${fa(c.oldRate)}٪ → <b style="color:${(c.newRate ?? 0) > (c.oldRate ?? 0) ? 'var(--brand)' : 'var(--danger)'}">${fa(c.newRate)}٪</b> ${c.diff != null ? `<span class="num">(${c.diff > 0 ? '+' : ''}${fa(c.diff)}٪)</span>` : ''}</li>`)
                   .join('')}
               </ul>
             </div>`
           : ''
       }`
    : `<div class="section-title">تغییرات هفتگی</div>
       <p style="font-size:var(--fs-2xs);color:var(--text-3)">فایل <code>data/changelog.json</code> پس از نخستین اجرای هفتگی در دسترس خواهد بود. این فید تفاوت دو نسخه پایگاه داده را با جزئیات نرخ، سقف و وضعیت کهنگی گزارش می‌دهد.</p>`;

  const transparencySection = transparency.length
    ? `<div class="section-title">شاخص کیفیت رکوردها — ${fa(transparency.length)} نام نهاد</div>
       <div class="health-list" style="margin-block-end:var(--sp-3)">
         ${transparency
           .slice(0, 10)
           .map(
             (b) => `<div class="health-row">
               <span class="lbl">${esc(b.bank)} <span class="num" style="color:var(--text-4)">(${fa(b.total)} محصول)</span></span>
               <span class="chip ${b.transparencyScore >= 80 ? 'chip--good' : b.transparencyScore >= 60 ? 'chip--warn' : 'chip--bad'}">${fa(b.transparencyScore)} از ۱۰۰</span>
             </div>`,
           )
           .join('')}
       </div>
       <p style="font-size:var(--fs-3xs);color:var(--text-4);line-height:1.9">امتیاز شفافیت بر پایه تازگی، نسبت اطمینان منبع، دیجیتال و کهنگی رکوردهای همین سامانه محاسبه می‌شود؛ معیار مستقلی از شفافیت واقعی بانک نیست.</p>`
    : '';

  const historySection = history.length >= 2
    ? `<div class="section-title">روند سلامت داده — ${fa(history.length)} اجرای اخیر</div>
       <div style="display:flex;gap:var(--sp-1);align-items:end;height:48px;margin-block:var(--sp-3);padding:var(--sp-2);background:var(--surface-2);border-radius:var(--r-md);border:1px solid var(--hairline)">
         ${history
           .slice(-20)
           .map((h) => {
             const health = h.stats?.healthScore ?? h.healthScore ?? 0;
             const height = Math.max(4, Math.round((health / 100) * 40));
             const color = health >= 90 ? 'var(--brand)' : health >= 70 ? 'var(--warn)' : 'var(--danger)';
             return `<div title="${esc(h.date)} — سلامت ${fa(health)}٪" style="flex:1;background:${color};height:${height}px;border-radius:2px;min-width:4px"></div>`;
           })
           .join('')}
       </div>
       <div style="display:flex;justify-content:space-between;font-size:var(--fs-3xs);color:var(--text-4);margin-block-end:var(--sp-3)">
         <span>${esc(history[0]?.date ?? '')}</span>
         <span>${esc(history[history.length - 1]?.date ?? '')}</span>
       </div>`
    : weekly
      ? `<div class="section-title">گزارش هفتگی تاریخی — امتیاز سلامت ${fa(weekly.stats?.healthScore ?? 0)} از ۱۰۰</div>
         <div class="spec-grid" style="margin-block-end:var(--sp-3)">
           <div class="spec"><span class="k">تازگی ۷ روزه</span><span class="v num">${fa(weekly.stats?.verifiedIn7Days ?? 0)} (${fa(weekly.stats?.freshnessPercent ?? 0)}٪)</span></div>
           <div class="spec"><span class="k">کهنه</span><span class="v num" style="color:${(weekly.stats?.staleProducts ?? 0) ? 'var(--danger)' : 'var(--brand)'}">${fa(weekly.stats?.staleProducts ?? 0)}</span></div>
           <div class="spec"><span class="k">تورم مرجع</span><span class="v num">${faPercent(weekly.macro?.inflationAnnual)}</span></div>
           <div class="spec"><span class="k">ناهنجاری</span><span class="v num">${fa(weekly.anomalies?.total ?? 0)}</span></div>
         </div>`
      : '';

  return `
  <div class="modal-head">
    <div>
      <h2>مرکز داده و منابع</h2>
      <p style="font-size:var(--fs-2xs);color:var(--text-4);margin:3px 0 0">
        وضعیت خط لوله، تغییرات هفتگی، شاخص شفافیت و فید باز داده
      </p>
    </div>
    <button class="btn btn--icon btn--ghost" type="button" data-action="close-data" aria-label="بستن">✕</button>
  </div>

  <div class="modal-body">
    ${weekly?.generatedAt ? `<p style="font-size:var(--fs-3xs);color:var(--text-4)">آخرین گزارش هفتگی: ${esc(faDate(String(weekly.generatedAt).slice(0, 10)))}؛ آمار تاریخی آن ممکن است با داده‌های کنونی متفاوت باشد.</p>` : ''}
    <div class="spec-grid">
      <div class="spec"><span class="k">آخرین اجرای خط لوله</span><span class="v">${store.meta?.lastRun ? esc(faDate(String(store.meta.lastRun).slice(0, 10))) : 'نامشخص'}</span></div>
      ${
        store.meta?.freshness?.total
          ? `<div class="spec"><span class="k">تازگی داده (۷ روز)</span><span class="v num">${fa(Math.round(((store.meta.freshness.d7 ?? 0) / store.meta.freshness.total) * 100))}٪<span style="color:var(--text-4);font-size:var(--fs-3xs)"> · میانه ${fa(store.meta.freshness.medianDays ?? 0)} روز</span></span></div>`
          : ''
      }
      <div class="spec"><span class="k">نوع اجرای خط لوله</span><span class="v">${esc(({ full: 'گردآوری کامل', 'weekly-sync': 'پایش هفتگی', 'offline-audit': 'ممیزی آفلاین', 'external-import': 'ورود داده خارجی', offline: 'آفلاین' })[store.meta?.lastRunMode] ?? store.meta?.lastRunMode ?? 'نامشخص')}</span></div>
      <div class="spec"><span class="k">تاریخ تولید داده محصولات</span><span class="v">${store.meta?.generatedAt ? esc(faDate(String(store.meta.generatedAt).slice(0, 10))) : 'نامشخص'}</span></div>
      <div class="spec"><span class="k">منبع بارگذاری</span><span class="v">${store.meta?.loadSource === 'json' ? 'JSON تازه' : 'بسته درون‌خطی'}</span></div>
      <div class="spec"><span class="k">مجموع محصولات</span><span class="v num">${fa(s.total)}</span></div>
      <div class="spec"><span class="k">گردآوری خودکار</span><span class="v num">${fa(s.auto)}</span></div>
    </div>

    ${historySection}

    <div class="section-title">آخرین وضعیت ثبت‌شده منابع</div>
    ${
      sources.length
        ? `<div class="health-list">
            ${sources
              .map((src) => {
                // سه حالت جدا: ناموفق، موفق از مسیر جایگزین (آرشیو/پروکسی)، و موفقِ مستقیم.
                // «دسترسی محدود» و «بدون سیگنال تازه» با سبزِ کامل اشتباه گرفته نمی‌شوند.
                const viaArchive = src.via === 'wayback';
                const viaFallback = src.degraded === true || viaArchive || src.via === 'proxy';
                const partial = src.ok && Number.isFinite(src.targets) && Number.isFinite(src.reached ?? src.reachable) && (src.reached ?? src.reachable) < src.targets;
                const empty = Number(src.empty) > 0;
                const tone = !src.ok ? 'chip--bad' : partial || viaFallback || empty ? 'chip--warn' : 'chip--good';
                const label = !src.ok
                  ? 'ناموفق'
                  : viaFallback
                    ? `از مسیر جایگزین${viaArchive ? ' (آرشیو)' : ''}`
                    : empty
                      ? `بدون سیگنال تازه: ${fa(src.empty)} هدف`
                      : partial
                        ? `دسترسی محدود: ${fa(src.reachable)} از ${fa(src.targets)}`
                        : 'اجرا شد';
                return `<div class="health-row">
                  <span class="lbl">${esc(src.name)}</span>
                  <span class="chip ${tone}">${label}${src.parsed != null ? ` · ${fa(src.parsed)} محصول` : ''}</span>
                </div>`;
              })
              .join('')}
          </div>`
        : `<p style="font-size:var(--fs-xs);color:var(--text-3)">
            اطلاعات اجرای خط لوله در این بارگذاری موجود نیست. پس از نخستین اجرای خودکار، وضعیت هر منبع اینجا نمایش داده می‌شود.
          </p>`
    }

    ${changelogSection}

    ${transparencySection}

    <div class="section-title">فید باز و API</div>
    <div class="spec-grid" style="margin-block-end:var(--sp-3)">
      <div class="spec"><span class="k">گزارش اکسل هفتگی</span><span class="v"><a href="data/report.xlsx" target="_blank" rel="noopener"><code>data/report.xlsx</code></a></span></div>
      <div class="spec"><span class="k">فید RSS تغییرات</span><span class="v"><a href="data/feed.xml" target="_blank" rel="noopener"><code>data/feed.xml</code></a></span></div>
      <div class="spec"><span class="k">فید JSON تغییرات</span><span class="v"><a href="data/changelog.json" target="_blank" rel="noopener"><code>data/changelog.json</code></a></span></div>
      <div class="spec"><span class="k">گزارش هفتگی کامل</span><span class="v"><a href="data/weekly-report.json" target="_blank" rel="noopener"><code>data/weekly-report.json</code></a></span></div>
      <div class="spec"><span class="k">تاریخچه سلامت</span><span class="v"><a href="data/history/weekly-history.json" target="_blank" rel="noopener"><code>data/history/weekly-history.json</code></a></span></div>
      <div class="spec"><span class="k">متن انسانی تغییرات</span><span class="v"><a href="data/changelog.md" target="_blank" rel="noopener"><code>data/changelog.md</code></a></span></div>
    </div>

    <div class="section-title">به‌روزرسانی و همگام‌سازی زنده</div>
    <div style="background:var(--surface-2);border:1px solid var(--hairline-strong);border-radius:var(--r-md);padding:var(--sp-3);margin-block-end:var(--sp-4)">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:var(--sp-3);flex-wrap:wrap">
        <div>
          <div style="font-weight:700;font-size:var(--fs-sm);color:var(--text-1);margin-block-end:2px">استعلام فوری و بازخوانی آخرین داده‌ها</div>
          <div style="font-size:var(--fs-2xs);color:var(--text-3);line-height:1.7">
            سرور محلی تلاش به گردآوری می‌کند؛ در نسخه ایستا فقط آخرین داده منتشرشده بازخوانی می‌شود. دسترسی منابع تضمین‌شده نیست.
          </div>
        </div>
        <button class="btn btn--primary btn--sm" type="button" data-action="sync-data-now">
          <span class="refresh-icon" aria-hidden="true">↻</span> استعلام و همگام‌سازی
        </button>
      </div>
    </div>

    <div class="section-title">سازوکار ممیزی هفتگی و درون‌ریزی داده</div>
    <div class="spec-grid" style="margin-block-end:var(--sp-3)">
      <div class="spec">
        <span class="k">پایش هفتگی خودکار</span>
        <span class="v" style="color:var(--brand)">برنامه مخزن: پنجشنبه ۰۵:۰۰ UTC و شنبه ۰۴:۰۰ UTC</span>
      </div>
      <div class="spec">
        <span class="k">ممیزی رکوردهای پنج‌گانه</span>
        <span class="v">سپرده، صندوق، تسهیلات، کارت، امتیاز</span>
      </div>
      <div class="spec">
        <span class="k">فرمان همگام‌سازی هفتگی</span>
        <span class="v"><code>npm run sync:weekly</code></span>
      </div>
      <div class="spec">
        <span class="k">درون‌ریزی خروجی سفارشی</span>
        <span class="v"><code>sync:weekly --input=&lt;فایل&gt;</code></span>
      </div>
      <div class="spec">
        <span class="k">شاخص شفافیت بانک‌ها</span>
        <span class="v">محاسبه محلی از رکوردهای فعلی</span>
      </div>
      <div class="spec">
        <span class="k">فید باز</span>
        <span class="v"><code>feed.xml + changelog.json</code></span>
      </div>
    </div>

    <div class="section-title">بارگذاری داده دستی</div>
    <p style="font-size:var(--fs-2xs);color:var(--text-3);line-height:1.95;margin-block-end:var(--sp-3)">
      می‌توانید یک آرایه JSON از محصولات را جای‌گذاری کنید. داده‌های بارگذاری‌شده فقط در همین مرورگر ذخیره می‌شوند
      و روی خط لوله خودکار اثری ندارند. برای اعمال دائمی، فایل <code>data/products.json</code> را در مخزن به‌روزرسانی کنید.
    </p>
    <textarea data-field="json-input" placeholder='[{"id":"example","bank":"بانک نمونه","product":"محصول نمونه","category":"loans","rate":23,"lastUpdated":"2026-09-15","source":{"title":"منبع","url":"https://example.com"}}]'></textarea>
    <div class="row" style="margin-block-start:var(--sp-3)">
      <button class="btn btn--primary btn--sm" type="button" data-action="import-json">بارگذاری JSON</button>
      <button class="btn btn--sm" type="button" data-action="download-json">خروجی JSON فعلی</button>
      <button class="btn btn--sm btn--primary" type="button" data-action="download-xlsx" data-scope="all">خروجی اکسل همه محصولات</button>
      <button class="btn btn--sm btn--danger" type="button" data-action="reset-local">پاک‌کردن داده محلی</button>
    </div>
  </div>`;
}

/* ---------- روش امتیازدهی ---------- */

export function methodModalHTML() {
  const inflation = store.indicators?.inflationAnnual?.value ?? null;

  return `
  <div class="modal-head">
    <div>
      <h2>روش امتیازدهی</h2>
      <p style="font-size:var(--fs-2xs);color:var(--text-4);margin:3px 0 0">شفافیت کامل الگوریتم — بدون جعبه سیاه</p>
    </div>
    <button class="btn btn--icon btn--ghost" type="button" data-action="close-method" aria-label="بستن">✕</button>
  </div>

  <div class="modal-body">
    <p style="font-size:var(--fs-xs);line-height:2.05;color:var(--text-2)">
      امتیاز «جذابیت» یک عدد بین ۰ تا ۱۰۰ است که از دید مشتری محاسبه می‌شود، نه از دید بانک.
      این امتیاز از پنج بعد ساخته می‌شود که وزن هرکدام را خودتان تعیین می‌کنید:
    </p>

    <div class="section-title">ابعاد امتیاز</div>
    <div class="spec-grid">
      ${WEIGHT_KEYS.map((k) => {
        const m = WEIGHT_META[k];
        return `<div class="spec">
          <span class="k">${esc(m.label)} — بازه ${fa(m.min)} تا ${fa(m.max)}</span>
          <span class="v" style="font-weight:400">${esc(m.hint)}</span>
        </div>`;
      }).join('')}
    </div>

    <div class="section-title">سه اصلاحی که امتیاز را واقع‌گرا می‌کند</div>
    <ul class="req-list">
      <li><b>نرخ حقیقی.</b> نرخ اسمی به‌تنهایی گمراه‌کننده است.${inflation != null ? ` با تورم ${faPercent(inflation)}،` : ''}
        سپرده‌ای با سود کمتر از تورم بازده حقیقی منفی دارد، بنابراین امتیاز آن جریمه می‌شود.
        در مقابل، تسهیلات کم‌نرخ در صورت بالاتر بودن تورم از هزینه مؤثر، پاداش محدودی می‌گیرند.</li>
      <li><b>هزینه فرصت.</b> تسهیلات سپرده‌محور امتیاز کمتری می‌گیرند، چون پولی که برای امتیازسازی خواب می‌ماند
        از بازده بازار محروم می‌شود و تورم آن را می‌فرساید.</li>
      <li><b>اعتبار منبع.</b> رکوردهای گردآوری خودکار، کم‌اطمینان یا نیازمند بازبینی در مجموع تا ۱۴ درصد از امتیاز پایه کسر می‌کنند.</li>
    </ul>

    <div class="section-title">فیلتر نوع عقد (تسهیلات و اعتبار)</div>
    <p style="font-size:var(--fs-xs);line-height:2.05;color:var(--text-2)">
      تسهیلات بر پایه سه خانواده عقد تفکیک می‌شوند: <b>قرض‌الحسنه</b> (کارمزد طبق قرارداد)،
      <b>عقود غیرمشارکتی/مبادله‌ای</b> (مرابحه، مزارعه، اجاره و مانند آن‌ها) و <b>عقود مشارکتی</b>
      (مضاربه و مشارکت). اگر رکورد نوع عقد را صریح ثبت نکرده باشد، از خود رکورد استنتاج می‌شود:
      فقط با شاهدی مانند نام قرض‌الحسنه، ازدواج، مرابحه، مشارکت یا مضاربه استنتاج می‌شود؛
      نرخ پایین یا کارمزد در اعتبار خرید به‌تنهایی نوع عقد را ثابت نمی‌کند. در نبود شاهد،
      نوع عقد «نامشخص» می‌ماند؛ برچسب استنتاجی جایگزین قرارداد نیست.
    </p>

    <div class="section-title">مسئولیت‌پذیری داده</div>
    <p style="font-size:var(--fs-xs);line-height:2.05;color:var(--text-2)">
      هر رکورد منبع و تاریخ کنترل دارد. رکوردهایی که در آخرین واکشی دیده نشوند حذف نمی‌شوند بلکه
      با نشان «نیازمند بازبینی» مشخص می‌شوند، تا اطلاعات تاریخی از دست نرود.
      نرخ‌های سود تابع مصوبات شورای پول و اعتبار و بخشنامه‌های بانک مرکزی است و بانک‌ها می‌توانند
      شرایط را تغییر دهند؛ پیش از هر اقدام، شرایط را از منبع رسمی بانک تأیید کنید.
    </p>
  </div>`;
}

/* ---------- منابع پاصفحه ---------- */

export function footerHTML() {
  const s = summary();
  // «منابع اصلی داده» — مراجع گردآوری. ستون «بانک‌های پایش‌شده» از خود داده
  // ساخته می‌شود، نه فهرست ثابت؛ در غیر این صورت پایش‌شده‌ها با داده هم‌گام
  // نمی‌ماند و فقط چند بانک خوش‌نام را نشان می‌داد.
  const sources = [
    ['بانک مرکزی جمهوری اسلامی ایران', 'https://www.cbi.ir'],
    ['رده — مقایسه خدمات بانکی', 'https://www.rade.ir/loan/'],
    ['دیجی‌شهر — مقایسه نرخ سود سپرده بانکی', 'https://dgshahr.com/blog/best-banks-for-deposit-rates/'],
    ['FinAI — جدول نرخ سود سپرده بانکی', 'https://finai.ir/blog/bank-deposit-interest-1405'],
    ['آی‌سیگنال — صندوق‌های درآمد ثابت', 'https://isignal.ir'],
    ['مرکز آمار ایران', 'https://www.amar.org.ir'],
  ];

  const bankCounts = new Map();
  for (const p of store.products) {
    bankCounts.set(p.bank, (bankCounts.get(p.bank) || 0) + 1);
  }
  const banksRanked = [...bankCounts.entries()].sort((a, b) => b[1] - a[1]);
  const topBanks = banksRanked.slice(0, 6);
  const restBanks = Math.max(0, banksRanked.length - topBanks.length);

  return `
  <footer class="footer">
    <div class="footer-grid">
      <div>
        <h4>درباره سامانه</h4>
        <p>
          رادار محصولات مالی و بانکی ایران، انواع سپرده‌ها، صندوق‌های درآمد ثابت، تسهیلات و اعتبارات را
          با امتیازدهی شفاف و تعدیل‌شده نسبت به تورم مقایسه می‌کند.
          کد و داده‌ها باز هستند و خط لوله به‌روزرسانی به‌صورت خودکار اجرا می‌شود.
        </p>
      </div>
      <div>
        <h4>منابع اصلی داده</h4>
        <ul>
          ${sources
            .slice(0, 6)
            .map(([name, url]) => `<li><a href="${safeUrl(url)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a></li>`)
            .join('')}
          <li><a href="https://fipiran.ir" target="_blank" rel="noopener noreferrer">مرکز پردازش اطلاعات مالی ایران (فیپیران)</a></li>
        </ul>
      </div>
      <div>
        <h4>بانک‌های پایش‌شده</h4>
        <ul>
          ${topBanks
            .map(([name, n]) => `<li>${esc(name)} <span class="num" style="color:var(--text-4)">(${fa(n)} محصول)</span></li>`)
            .join('')}
          ${restBanks > 0 ? `<li style="color:var(--text-4)">و ${fa(restBanks)} بانک و مؤسسه دیگر…</li>` : ''}
        </ul>
      </div>
      <div>
        <h4>کیفیت داده</h4>
        <ul>
          <li>رکورد با اطمینان بالا: <b class="num">${fa(s.confidence.high)}</b></li>
          <li>گردآوری خودکار: <b class="num">${fa(s.auto)}</b></li>
          <li>بازبینی‌شده در ۳۰ روز: <b class="num">${fa(s.verified30)}</b></li>
          <li>منبع به‌روز در ۳۰ روز: <b class="num">${fa(s.sourceFresh30)}</b></li>
          <li>نیازمند بازبینی: <b class="num">${fa(s.stale)}</b></li>
        </ul>
      </div>
    </div>
    <p class="footer-note">
      این سامانه ابزار مقایسه و اطلاع‌رسانی است و توصیه سرمایه‌گذاری یا اعتباری محسوب نمی‌شود.
      نرخ‌ها و شرایط محصولات توسط بانک‌ها قابل تغییر است؛ پیش از اقدام، منبع رسمی را بررسی کنید.
      · آخرین به‌روزرسانی داده: ${esc(faDate(store.products.map((p) => p.lastUpdated).filter(Boolean).sort().pop()))}
    </p>
  </footer>`;
}

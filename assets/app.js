/* RSM4NEWS — bilingual news reader
 * Data: data/news.json, rebuilt from trusted RSS feeds by a scheduled job.
 * The site itself only reads that file, so it works on plain static hosting.
 */
'use strict';

const CONFIG = {
  /* Drop a key here to switch the site to a live news API. Leave empty to use
   * the bundled feed file (data/news.json), which is refreshed by the workflow. */
  API_KEY: '',
  API_PROVIDER: 'newsapi', // 'newsapi' | 'gnews' | 'mediastack'
  DATA_URL: 'data/news.json',
  /* Cloudflare Worker that pulls every feed server-side and caches for 60s.
   * If it is unreachable the page falls back to data/news.json, then to the
   * cross-origin feeds it can read directly. */
  LIVE_URL: 'https://rsm4news.tahahalim100.workers.dev/news.json',
  REFRESH_SECONDS: 60
};

const I18N = {
  en: {
    dir: 'ltr',
    skip: 'Skip to content',
    nav: { home: 'Home', breaking: 'Breaking', world: 'World', politics: 'Politics', business: 'Business', tech: 'Tech', sports: 'Sports' },
    searchPlaceholder: 'Search headlines or sources',
    updatedJustNow: 'Updated just now',
    updated: (s) => (s < 60 ? `Updated ${s}s ago` : s < 3600 ? `Updated ${Math.floor(s / 60)} min ago` : `Updated ${Math.floor(s / 3600)} h ago`),
    live: 'LIVE',
    breaking: 'BREAKING',
    verified: 'Verified source',
    readFull: 'Read Full Story',
    saveLater: 'Save for Later',
    saved: 'Saved',
    openArticle: 'Open original article',
    rows: { breaking: 'Breaking & Urgent (Last Hour)', top: 'Top Global Headlines', politics: 'Politics & Economy', tech: 'Science & Technology', sports: 'Sports & Culture' },
    regions: { all: 'All regions', 'middle-east': 'Middle East', europe: 'Europe', americas: 'Americas', asia: 'Asia', africa: 'Africa' },
    times: { all: 'All time', hour: 'Last 1 Hour', today: 'Today', week: 'This Week' },
    cats: { world: 'World', politics: 'Politics', business: 'Business', tech: 'Tech', sports: 'Sports', culture: 'Culture' },
    resultsTitle: (n) => `${n} stories match`,
    savedTitle: 'Saved for later',
    savedPill: 'Saved',
    savedEmpty: 'Nothing saved yet. Tap the star on any story to keep it here.',
    empty: 'No stories match your filters. Try a different word or clear the filters.',
    source: 'Source',
    published: 'Published',
    newStories: (n) => (n === 1 ? '1 new story added' : `${n} new stories added`),
    offline: 'Connection lost. Showing the last stories we received.',
    foot: (n) => `${n} stories from BBC, Al Jazeera, France 24, Sky News, Sky News Arabia, DW and Bloomberg, pulled from their public feeds and refreshed every minute. Every story links to the original article.`,
    next: 'next',
    close: 'Close'
  },
  ar: {
    dir: 'rtl',
    skip: 'تخطَّ إلى المحتوى',
    nav: { home: 'الرئيسية', breaking: 'عاجل', world: 'العالم', politics: 'سياسة', business: 'اقتصاد', tech: 'تقنية', sports: 'رياضة' },
    searchPlaceholder: 'ابحث في العناوين أو المصادر',
    updatedJustNow: 'حُدِّث الآن',
    updated: (s) => (s < 60 ? `حُدِّث قبل ${s} ثانية` : s < 3600 ? `حُدِّث قبل ${Math.floor(s / 60)} دقيقة` : `حُدِّث قبل ${Math.floor(s / 3600)} ساعة`),
    live: 'مباشر',
    breaking: 'عاجل',
    verified: 'مصدر موثوق',
    readFull: 'اقرأ الخبر كامل',
    saveLater: 'حفظ لوقت لاحق',
    saved: 'محفوظ',
    openArticle: 'افتح المقال الأصلي',
    rows: { breaking: 'عاجل ومهم (آخر ساعة)', top: 'أبرز عناوين العالم', politics: 'سياسة واقتصاد', tech: 'علوم وتقنية', sports: 'رياضة وثقافة' },
    regions: { all: 'كل المناطق', 'middle-east': 'الشرق الأوسط', europe: 'أوروبا', americas: 'الأمريكتان', asia: 'آسيا', africa: 'إفريقيا' },
    times: { all: 'كل الأوقات', hour: 'آخر ساعة', today: 'اليوم', week: 'هذا الأسبوع' },
    cats: { world: 'العالم', politics: 'سياسة', business: 'اقتصاد', tech: 'تقنية', sports: 'رياضة', culture: 'ثقافة' },
    resultsTitle: (n) => `${n} خبر مطابق`,
    savedTitle: 'محفوظ لوقت لاحق',
    savedPill: 'المحفوظات',
    savedEmpty: 'لا يوجد شيء محفوظ بعد. اضغط على النجمة في أي خبر لحفظه هنا.',
    empty: 'لا توجد أخبار مطابقة. جرّب كلمة أخرى أو امسح عوامل التصفية.',
    source: 'المصدر',
    published: 'نُشر',
    newStories: (n) => (n === 1 ? 'أُضيف خبر جديد' : `أُضيف ${n} خبر جديد`),
    offline: 'انقطع الاتصال. نعرض آخر الأخبار التي وصلتنا.',
    foot: (n) => `${n} خبر من BBC والجزيرة وفرانس 24 وسكاي نيوز وسكاي نيوز عربية وDW وبلومبرغ، تُسحب من مصادرها العامة وتُحدَّث كل دقيقة. وكل خبر يفتح مقاله الأصلي.`,
    next: 'التالي',
    close: 'إغلاق'
  }
};

const state = {
  lang: new URLSearchParams(location.search).get('lang') || localStorage.getItem('rsm4news.lang') || 'ar',
  items: [],
  updatedAt: null,
  query: '',
  region: 'all',
  time: 'all',
  saved: new Set(JSON.parse(localStorage.getItem('rsm4news.saved') || '[]')),
  savedItems: JSON.parse(localStorage.getItem('rsm4news.savedItems') || '{}'),
  savedOnly: false,
  seen: new Set(),
  heroId: null,
  modalId: null,
  secondsLeft: CONFIG.REFRESH_SECONDS,
  online: true
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const t = () => I18N[state.lang];

const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const IMG_FALLBACK =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="#1b1b1b"/></svg>`
  );

function timeAgo(iso) {
  if (!iso) return '';
  const secs = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (secs < 60) return state.lang === 'ar' ? 'الآن' : 'just now';
  if (secs < 3600) {
    const m = Math.floor(secs / 60);
    return state.lang === 'ar' ? `قبل ${m} د` : `${m} min ago`;
  }
  if (secs < 86400) {
    const h = Math.floor(secs / 3600);
    return state.lang === 'ar' ? `قبل ${h} س` : `${h} h ago`;
  }
  const d = Math.floor(secs / 86400);
  return state.lang === 'ar' ? `قبل ${d} يوم` : `${d} d ago`;
}

function fullDate(iso) {
  if (!iso) return '';
  const locale = state.lang === 'ar' ? 'ar' : 'en-GB';
  try {
    return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return new Date(iso).toUTCString();
  }
}

/* ------------------------------------------------------------- data load */

async function loadData() {
  if (CONFIG.API_KEY) {
    try {
      const payload = await fetchFromApi();
      payload.__source = 'api';
      return payload;
    } catch (err) {
      console.warn('RSM4NEWS: API load failed', err);
    }
  }

  // 1) the live aggregator, refreshed every minute at the edge
  try {
    const res = await fetch(CONFIG.LIVE_URL, { cache: 'no-store' });
    if (res.ok) {
      const payload = await res.json();
      if (Array.isArray(payload.items) && payload.items.length > 20) {
        payload.__source = 'worker';
        return payload;
      }
    }
  } catch (err) {
    console.warn('RSM4NEWS: live endpoint unreachable, using the committed file', err);
  }

  // 2) the file the scheduled job writes
  try {
    const res = await fetch(`${CONFIG.DATA_URL}?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    payload.__source = 'file';
    return payload;
  } catch (err) {
    console.warn('RSM4NEWS: file load failed', err);
    return null;
  }
}

/* Live-API hook: set CONFIG.API_KEY and this becomes the source of truth.
 * Everything the UI needs is normalised into the same shape as news.json. */
async function fetchFromApi() {
  const langs = ['en', 'ar'];
  const out = [];
  for (const lang of langs) {
    let url = '';
    if (CONFIG.API_PROVIDER === 'newsapi') {
      url = `https://newsapi.org/v2/top-headlines?language=${lang}&pageSize=100&apiKey=${CONFIG.API_KEY}`;
    } else if (CONFIG.API_PROVIDER === 'gnews') {
      url = `https://gnews.io/api/v4/top-headlines?lang=${lang}&max=100&apikey=${CONFIG.API_KEY}`;
    } else {
      url = `https://api.mediastack.com/v1/news?languages=${lang}&limit=100&access_key=${CONFIG.API_KEY}`;
    }
    const res = await fetch(url);
    const data = await res.json();
    const rows = data.articles || data.data || [];
    rows.forEach((a, i) => {
      const link = a.url || a.link || '';
      if (!link) return;
      out.push({
        id: `api-${lang}-${i}-${link.length}`,
        lang,
        title: a.title || '',
        summary: a.description || a.content || '',
        link,
        image: a.urlToImage || a.image || '',
        source: a.source?.name || a.source || 'News API',
        sourceId: 'api',
        category: 'world',
        region: 'europe',
        publishedAt: a.publishedAt || a.published_at || null,
        breaking: false
      });
    });
  }
  return { updatedAt: new Date().toISOString(), items: out, counts: { en: out.length, ar: 0 } };
}


/* Sample cards shown only when the feed file cannot be reached at all, so the
 * page is never blank. They are labelled as samples and carry no real claims. */
const DEMO = {
  updatedAt: new Date().toISOString(),
  items: [
    { id: 'demo-en-1', lang: 'en', title: 'Sample story: world leaders head into the new year with a full agenda', summary: 'This is a placeholder card. Live headlines from BBC, Al Jazeera, France 24, Sky News, Sky News Arabia, DW and Bloomberg replace it as soon as the feed file loads.', link: 'https://www.bbc.com/news', image: '', source: 'RSM4NEWS sample', sourceId: 'demo', category: 'world', region: 'europe', publishedAt: new Date(Date.now() - 12 * 60000).toISOString(), breaking: true },
    { id: 'demo-en-2', lang: 'en', title: 'Sample story: markets, technology and sport in one place', summary: 'Placeholder card. The carousel rows fill with real stories on the first refresh.', link: 'https://www.aljazeera.com/', image: '', source: 'RSM4NEWS sample', sourceId: 'demo', category: 'business', region: 'americas', publishedAt: new Date(Date.now() - 40 * 60000).toISOString(), breaking: false },
    { id: 'demo-en-3', lang: 'en', title: 'Sample story: search, filters and the language switch work offline', summary: 'Placeholder card. Use the search box and the region and time filters to try the interface.', link: 'https://www.france24.com/en/', image: '', source: 'RSM4NEWS sample', sourceId: 'demo', category: 'tech', region: 'asia', publishedAt: new Date(Date.now() - 90 * 60000).toISOString(), breaking: false },
    { id: 'demo-ar-1', lang: 'ar', title: 'خبر تجريبي: العالم يستقبل العام الجديد بملفات مفتوحة', summary: 'هذه بطاقة توضيحية. تحل الأخبار الحقيقية من BBC والجزيرة وفرانس 24 وسكاي نيوز مكانها بمجرد وصول ملف الأخبار.', link: 'https://www.aljazeera.net/', image: '', source: 'RSM4NEWS عينة', sourceId: 'demo', category: 'world', region: 'middle-east', publishedAt: new Date(Date.now() - 10 * 60000).toISOString(), breaking: true },
    { id: 'demo-ar-2', lang: 'ar', title: 'خبر تجريبي: الاقتصاد والتقنية والرياضة في صفحة واحدة', summary: 'بطاقة توضيحية. تمتلئ الصفوف بالأخبار الحقيقية عند أول تحديث.', link: 'https://www.skynewsarabia.com/', image: '', source: 'RSM4NEWS عينة', sourceId: 'demo', category: 'business', region: 'europe', publishedAt: new Date(Date.now() - 35 * 60000).toISOString(), breaking: false },
    { id: 'demo-ar-3', lang: 'ar', title: 'خبر تجريبي: البحث والتصفية ومفتاح اللغة', summary: 'بطاقة توضيحية. جرّب البحث وعوامل تصفية المنطقة والوقت.', link: 'https://www.bbc.com/arabic', image: '', source: 'RSM4NEWS عينة', sourceId: 'demo', category: 'tech', region: 'asia', publishedAt: new Date(Date.now() - 80 * 60000).toISOString(), breaking: false }
  ]
};

/* -------------------------------------------------------------- filtering */

function visibleItems() {
  const now = Date.now();
  const windowMs = state.time === 'hour' ? 3600e3 : state.time === 'today' ? 86400e3 : state.time === 'week' ? 7 * 86400e3 : Infinity;
  const q = state.query.trim().toLowerCase();

  return state.items
    .filter((i) => i.lang === state.lang)
    .filter((i) => (state.region === 'all' ? true : i.region === state.region))
    .filter((i) => {
      if (!Number.isFinite(windowMs)) return true;
      if (!i.publishedAt) return false;
      return now - Date.parse(i.publishedAt) <= windowMs;
    })
    .filter((i) => {
      if (!q) return true;
      const hay = `${i.title} ${i.summary} ${i.source} ${i.category} ${i.region}`.toLowerCase();
      return q.split(/\s+/).every((word) => hay.includes(word));
    })
    .sort((a, b) => (b.score || 0) - (a.score || 0) || (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
}

const isFiltered = () => Boolean(state.query.trim()) || state.region !== 'all' || state.time !== 'all' || state.savedOnly;

function pickHero(items) {
  if (!items.length) return null;
  const scored = items.map((i) => {
    const ageH = i.publishedAt ? Math.max(0, (Date.now() - Date.parse(i.publishedAt)) / 3600e3) : 48;
    const score = (i.breaking ? 40 : 0) + (i.image ? 20 : 0) + Math.max(0, 24 - ageH) * 2;
    return { item: i, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].item;
}

/* --------------------------------------------------------------- render */

function badges(item) {
  const tr = t();
  const bits = [];
  if (item.breaking) bits.push(`<span class="badge badge--breaking">${esc(tr.breaking)}</span>`);
  const ageMin = item.publishedAt ? (Date.now() - Date.parse(item.publishedAt)) / 60000 : 999;
  if (item.breaking || ageMin < 30) {
    bits.push(`<span class="badge badge--live"><span class="badge__dot"></span>${esc(tr.live)}</span>`);
  }
  bits.push(`<span class="badge badge--cat">${esc(tr.cats[item.category] || item.category)}</span>`);
  bits.push(`<span class="badge badge--verified"><span class="badge__check">✓</span>${esc(tr.verified)}</span>`);
  return bits.join('');
}

function renderHero(item) {
  const hero = $('#hero');
  if (!item) {
    hero.hidden = true;
    return;
  }
  hero.hidden = false;
  state.heroId = item.id;

  const media = $('#heroMedia');
  media.innerHTML = item.image
    ? `<img src="${esc(item.image)}" alt="" onerror="this.remove()"><div class="hero__fallback" style="display:none"></div>`
    : `<div class="hero__fallback"></div>`;

  $('#heroBadges').innerHTML = badges(item);
  $('#heroTitle').textContent = item.title;
  $('#heroSummary').textContent = item.summary || '';
  $('#heroMeta').innerHTML = `<span>${esc(item.source)}</span><span class="sep">•</span><span>${esc(timeAgo(item.publishedAt))}</span>`;
  $('#heroRead').textContent = t().readFull;
  updateSaveButtons();
}

function cardHtml(item) {
  const saved = state.saved.has(item.id);
  return `<article class="card" data-id="${esc(item.id)}" tabindex="0" role="button" aria-label="${esc(item.title)}">
    <div class="card__img">
      ${item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy" onerror="this.style.display='none'">` : ''}
      <div class="card__fallback cat-${esc(item.category)}" ${item.image ? 'style="display:none"' : ''}>
        <span class="card__fallback-cat">${esc(t().cats[item.category] || item.category)}</span>
        <span class="card__fallback-src">${esc(item.source)}</span>
      </div>
      ${item.breaking ? `<span class="card__flag">${esc(t().breaking)}</span>` : ''}
      <button class="card__save ${saved ? 'is-saved' : ''}" data-save="${esc(item.id)}" aria-label="${esc(t().saveLater)}">${saved ? '★' : '☆'}</button>
    </div>
    <div class="card__body">
      <div class="card__meta">
        <span class="card__source">${esc(item.source)}</span>
        <span class="card__check">✓</span>
        <span>·</span>
        <span>${esc(timeAgo(item.publishedAt))}</span>
      </div>
      <h3 class="card__title">${esc(item.title)}</h3>
    </div>
  </article>`;
}

function rowHtml(key, title, items) {
  if (!items.length) return '';
  return `<section class="row" id="row-${key}">
    <div class="row__head"><h2 class="row__title">${esc(title)}<span class="row__count">${items.length}</span></h2></div>
    <div class="row__scroll">${items.map(cardHtml).join('')}</div>
  </section>`;
}

function renderRows(items) {
  const tr = t();
  const hourAgo = Date.now() - 3600e3;

  const breaking = items.filter((i) => i.breaking || (i.publishedAt && Date.parse(i.publishedAt) > hourAgo)).slice(0, 14);
  const used = new Set(breaking.map((i) => i.id));
  const top = items.filter((i) => !used.has(i.id)).slice(0, 16);
  top.forEach((i) => used.add(i.id));
  const politics = items.filter((i) => !used.has(i.id) && (i.category === 'politics' || i.category === 'business')).slice(0, 16);
  politics.forEach((i) => used.add(i.id));
  const tech = items.filter((i) => !used.has(i.id) && i.category === 'tech').slice(0, 16);
  tech.forEach((i) => used.add(i.id));
  const sports = items.filter((i) => !used.has(i.id) && (i.category === 'sports' || i.category === 'culture')).slice(0, 16);

  const html = [
    rowHtml('breaking', tr.rows.breaking, breaking),
    rowHtml('top', tr.rows.top, top),
    rowHtml('politics', tr.rows.politics, politics),
    rowHtml('tech', tr.rows.tech, tech),
    rowHtml('sports', tr.rows.sports, sports)
  ].join('');

  $('#rows').innerHTML = html || `<p class="empty">${esc(tr.empty)}</p>`;
}

function renderResults(items) {
  const tr = t();
  $('#resultsTitle').textContent = state.savedOnly && !state.query.trim() ? tr.savedTitle : tr.resultsTitle(items.length);
  $('#resultsGrid').innerHTML = items.slice(0, 120).map(cardHtml).join('');
  $('#resultsEmpty').hidden = items.length > 0;
  $('#resultsEmpty').textContent = state.savedOnly && !state.query.trim() ? tr.savedEmpty : tr.empty;
}

function render() {
  let items = visibleItems();
  if (state.savedOnly) {
    const present = new Map(items.map((i) => [i.id, i]));
    items = [...state.saved]
      .map((id) => present.get(id) || state.savedItems[id])
      .filter(Boolean)
      .filter((i) => i.lang === state.lang)
      .sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
  }
  const filtered = isFiltered();

  $('#rows').hidden = filtered;
  $('#results').hidden = !filtered;

  if (filtered) {
    renderResults(items);
  } else {
    renderHero(pickHero(items));
    renderRows(items);
  }

  if (!filtered && !items.length) {
    renderHero(null);
    $('#rows').innerHTML = `<p class="empty">${esc(t().empty)}</p>`;
  }

  $('#footNote').textContent = t().foot(state.items.length);
  updateSaveButtons();
}

function renderPills() {
  const tr = t();
  const regions = ['all', 'middle-east', 'europe', 'americas', 'asia', 'africa'];
  const times = [
    ['all', tr.times.all],
    ['hour', tr.times.hour],
    ['today', tr.times.today],
    ['week', tr.times.week]
  ];
  $('#regionPills').innerHTML = regions
    .map((r) => `<button class="pill ${state.region === r ? 'is-active' : ''}" data-region="${r}">${esc(tr.regions[r])}</button>`)
    .join('');
  $('#timePills').innerHTML =
    times
      .map(([k, label]) => `<button class="pill ${state.time === k ? 'is-active' : ''}" data-time="${k}">${esc(label)}</button>`)
      .join('') +
    `<button class="pill pill--saved ${state.savedOnly ? 'is-active' : ''}" id="savedPill">${esc(tr.savedPill)}<span class="pill__n">${state.saved.size}</span></button>`;
}

function applyLang(lang) {
  state.lang = lang;
  localStorage.setItem('rsm4news.lang', lang);
  const tr = t();
  document.documentElement.lang = lang;
  document.documentElement.dir = tr.dir;

  $$('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    const val = tr[key];
    if (typeof val === 'string') el.textContent = val;
  });
  $$('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = tr[el.dataset.i18nPlaceholder];
  });
  $$('.nav__link').forEach((el) => {
    const key = el.dataset.i18n?.replace('nav.', '');
    if (key && tr.nav[key]) el.textContent = tr.nav[key];
  });

  $('#langEn').classList.toggle('is-active', lang === 'en');
  $('#langAr').classList.toggle('is-active', lang === 'ar');

  renderPills();
  render();
  if (state.modalId) openModal(state.modalId, true);
}

/* ---------------------------------------------------------------- modal */

function openModal(id, silent = false) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  state.modalId = id;

  $('#modalTitle').textContent = item.title;
  $('#modalSummary').textContent = item.summary || '';
  $('#modalBadges').innerHTML = badges(item);

  const img = $('#modalImage');
  const fallback = $('.modal__fallback');
  if (item.image) {
    img.src = item.image;
    img.style.display = 'block';
    fallback.style.display = 'none';
  } else {
    img.removeAttribute('src');
    img.style.display = 'none';
    fallback.style.display = 'block';
  }

  $('#modalMeta').innerHTML = `
    <span><strong>${esc(t().source)}:</strong> ${esc(item.source)} <span style="color:var(--verified)">✓</span></span>
    <span><strong>${esc(t().published)}:</strong> ${esc(fullDate(item.publishedAt))}</span>`;

  const link = $('#modalLink');
  link.href = item.link;
  link.textContent = t().openArticle;

  const modal = $('#modal');
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  if (!silent) $('.modal__close').focus();
  updateSaveButtons();
}

function closeModal() {
  $('#modal').hidden = true;
  state.modalId = null;
  document.body.style.overflow = '';
}

function updateSaveButtons() {
  const tr = t();
  const heroItem = state.items.find((i) => i.id === state.heroId);
  const heroSaved = heroItem && state.saved.has(heroItem.id);
  const heroBtn = $('#heroSave');
  heroBtn.textContent = heroSaved ? tr.saved : tr.saveLater;
  heroBtn.classList.toggle('is-saved', Boolean(heroSaved));

  const modalBtn = $('#modalSave');
  const modalSaved = state.modalId && state.saved.has(state.modalId);
  modalBtn.textContent = modalSaved ? tr.saved : tr.saveLater;
  modalBtn.classList.toggle('is-saved', Boolean(modalSaved));
}

function toggleSave(id) {
  if (!id) return;
  const item = state.items.find((i) => i.id === id);
  if (state.saved.has(id)) {
    state.saved.delete(id);
    delete state.savedItems[id];
  } else {
    state.saved.add(id);
    if (item) state.savedItems[id] = item;
  }
  localStorage.setItem('rsm4news.saved', JSON.stringify([...state.saved]));
  localStorage.setItem('rsm4news.savedItems', JSON.stringify(state.savedItems));
  renderPills();
  if (state.savedOnly) render();
  $$(`[data-save="${CSS.escape(id)}"]`).forEach((btn) => {
    const saved = state.saved.has(id);
    btn.classList.toggle('is-saved', saved);
    btn.textContent = saved ? '★' : '☆';
  });
  updateSaveButtons();
}

/* ---------------------------------------------------------------- toast */

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.innerHTML = `<span class="toast__dot"></span><span>${esc(message)}</span>`;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 6000);
}


/* ---------------------------------------------------------- live top-up
 * GitHub throttles scheduled workflows on this account to a few runs a day,
 * so the page also reads the outlets that allow cross-origin reads directly,
 * every minute, and merges them with data/news.json. Same id scheme as the
 * build script, so a story that arrives from both sources is shown once. */
const LIVE_FEEDS = [
  { url: 'https://www.skynewsarabia.com/rss', lang: 'ar', source: 'سكاي نيوز عربية', sourceId: 'skyar-live', category: 'world', region: 'middle-east' },
  { url: 'https://rss.dw.com/rdf/rss-ar-all', lang: 'ar', source: 'DW عربية', sourceId: 'dw-ar-live', category: 'world', region: 'europe' },
  { url: 'https://rss.dw.com/rdf/rss-en-all', lang: 'en', source: 'DW', sourceId: 'dw-en-live', category: 'world', region: 'europe' }
];

function linkHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function cleanLink(link) {
  return String(link).replace(/[?&](at_medium|at_campaign|ocid|ns_mchannel|ns_source|ns_campaign)=[^&]*/g, '').replace(/[?&]$/, '');
}

function textOf(node, tag) {
  const el = node.getElementsByTagName(tag)[0];
  return el && el.textContent ? el.textContent.trim() : '';
}

function parseLiveFeed(xml, feed) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const out = [];
  Array.from(doc.getElementsByTagName('item')).forEach((item) => {
    const title = textOf(item, 'title');
    let link = textOf(item, 'link');
    if (!link) {
      const l = item.getElementsByTagName('link')[0];
      link = l ? l.getAttribute('href') || '' : '';
    }
    if (!title || !/^https?:/i.test(link)) return;
    const linkClean = cleanLink(link);
    const summary = (textOf(item, 'description') || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
    let image = '';
    const enc = item.getElementsByTagName('enclosure')[0];
    if (enc && /image/i.test(enc.getAttribute('type') || 'image')) image = enc.getAttribute('url') || '';
    if (!image) {
      const media = item.getElementsByTagName('media:thumbnail')[0] || item.getElementsByTagName('media:content')[0];
      if (media) image = media.getAttribute('url') || '';
    }
    if (/images\.skynewsarabia\.com/.test(image)) image = image.replace(/\/\d+\/\d+\/([^/]+)$/, '/800/450/$1');
    const dateRaw = textOf(item, 'pubDate') || textOf(item, 'dc:date');
    const published = dateRaw ? new Date(dateRaw) : null;
    const hay = `${title} ${summary}`.toLowerCase();
    out.push({
      id: linkHash(linkClean),
      lang: feed.lang,
      title,
      summary,
      link: linkClean,
      image,
      source: feed.source,
      sourceId: feed.sourceId,
      category: feed.category,
      region: feed.region,
      publishedAt: published && !Number.isNaN(published.getTime()) ? published.toISOString() : null,
      breaking: false,
      score: 40
    });
  });
  return out;
}

async function fetchLiveItems() {
  const results = await Promise.all(
    LIVE_FEEDS.map(async (feed) => {
      try {
        const res = await fetch(feed.url, { cache: 'no-store' });
        if (!res.ok) return [];
        const xml = await res.text();
        return parseLiveFeed(xml, feed);
      } catch {
        return [];
      }
    })
  );
  return results.flat();
}

/* ------------------------------------------------------------- refresh */

function mergeItems(payload) {
  const incoming = Array.isArray(payload.items) ? payload.items : [];
  const known = new Set(state.items.map((i) => i.id));
  const fresh = incoming.filter((i) => !known.has(i.id));
  state.items = incoming;
  state.updatedAt = payload.updatedAt || new Date().toISOString();
  return fresh;
}

function updateLiveChip() {
  const secs = Math.max(0, Math.round((Date.now() - Date.parse(state.updatedAt || Date.now())) / 1000));
  $('#updatedText').textContent = secs < 5 ? t().updatedJustNow : t().updated(secs);
  $('#countdown').textContent = state.lang === 'ar' ? `${state.secondsLeft}ث` : `${state.secondsLeft}s`;
}

async function refresh({ initial = false } = {}) {
  const payload = await loadData();
  // the browser-side top-up is only needed when the live endpoint is down
  const liveItems = payload && payload.__source === 'worker' ? [] : await fetchLiveItems();

  if (!payload && !liveItems.length) {
    state.online = false;
    if (initial && !state.items.length) {
      mergeItems(DEMO);
      state.seen = new Set(state.items.map((i) => i.id));
      render();
    }
    $('#offline').hidden = false;
    $('#offline').textContent = t().offline;
    state.secondsLeft = CONFIG.REFRESH_SECONDS;
    return;
  }

  state.online = true;
  $('#offline').hidden = true;

  const base = payload || { updatedAt: state.updatedAt, items: state.items };
  const knownIds = new Set(state.items.map((i) => i.id));
  const liveNew = liveItems.filter((i) => !knownIds.has(i.id));
  const merged = [...liveNew, ...base.items];
  const mergedIds = new Set(merged.map((i) => i.id));
  const changed = mergedIds.size !== knownIds.size || [...mergedIds].some((id) => !knownIds.has(id));

  // Only claim "just updated" when something actually changed.
  const updatedAt = changed ? new Date().toISOString() : payload?.updatedAt || state.updatedAt;

  const fresh = mergeItems({ ...base, items: merged, updatedAt });
  state.secondsLeft = CONFIG.REFRESH_SECONDS;

  if (initial) {
    state.seen = new Set(state.items.map((i) => i.id));
    render();
  } else if (fresh.length) {
    render();
    toast(t().newStories(fresh.length));
  } else {
    updateLiveChip();
  }
}

function startClock() {
  setInterval(() => {
    state.secondsLeft -= 1;
    if (state.secondsLeft <= 0) {
      state.secondsLeft = CONFIG.REFRESH_SECONDS;
      refresh();
    }
    updateLiveChip();
  }, 1000);
}

/* --------------------------------------------------------------- events */

function bind() {
  $('#search').addEventListener('input', (e) => {
    state.query = e.target.value;
    $('#searchClear').hidden = !state.query;
    render();
  });
  $('#searchClear').addEventListener('click', () => {
    state.query = '';
    $('#search').value = '';
    $('#searchClear').hidden = true;
    render();
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('#savedPill')) {
      state.savedOnly = !state.savedOnly;
      renderPills();
      render();
    }
  });

  $('#regionPills').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-region]');
    if (!btn) return;
    state.region = btn.dataset.region;
    renderPills();
    render();
  });

  $('#timePills').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-time]');
    if (!btn) return;
    state.time = btn.dataset.time;
    renderPills();
    render();
  });

  document.addEventListener('click', (e) => {
    const save = e.target.closest('[data-save]');
    if (save) {
      e.stopPropagation();
      toggleSave(save.dataset.save);
      return;
    }
    const card = e.target.closest('.card');
    if (card) {
      openModal(card.dataset.id);
      return;
    }
    if (e.target.closest('[data-close]')) closeModal();
    if (e.target.closest('#heroRead') && state.heroId) openModal(state.heroId);
    if (e.target.closest('#heroSave')) toggleSave(state.heroId);
    if (e.target.closest('#modalSave')) toggleSave(state.modalId);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.modalId) closeModal();
    if ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.classList.contains('card')) {
      e.preventDefault();
      openModal(document.activeElement.dataset.id);
    }
  });

  $$('.nav__link').forEach((link) => {
    link.addEventListener('click', () => {
      $$('.nav__link').forEach((l) => l.classList.remove('is-active'));
      link.classList.add('is-active');
      if (isFiltered()) {
        state.query = '';
        state.region = 'all';
        state.time = 'all';
        $('#search').value = '';
        $('#searchClear').hidden = true;
        renderPills();
        render();
      }
      const target = document.getElementById(link.dataset.jump);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  $('#langEn').addEventListener('click', () => applyLang('en'));
  $('#langAr').addEventListener('click', () => applyLang('ar'));

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
}

/* ----------------------------------------------------------------- boot */

function syncHeaderHeight() {
  const header = $('#topbar');
  if (header) document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`);
}

(function boot() {
  bind();
  syncHeaderHeight();
  window.addEventListener('resize', syncHeaderHeight);
  applyLang(state.lang);
  refresh({ initial: true });
  startClock();
})();

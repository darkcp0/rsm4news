#!/usr/bin/env node
/**
 * RSM4NEWS — static news pages
 *
 * Turns data/news.json (plus data/summaries.json when the desk has written
 * original text for a story) into real HTML pages that Googlebot-News can
 * crawl: permanent section pages with plain <a> links, one page per story with
 * its own URL, NewsArticle structured data, a news sitemap of the last 48
 * hours, a full sitemap, robots.txt and the publisher pages.
 *
 * The canonical host is the user's own domain; the GitHub Pages copy is the
 * origin the Cloudflare hub proxies.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const CANON = 'https://rsm4u.online/rsm4news';
const SITE_NAME_AR = 'RSM4NEWS';
const PUBLISHER = {
  '@type': 'Organization',
  name: 'RSM4NEWS',
  url: 'https://rsm4u.online/rsm4news/',
  logo: { '@type': 'ImageObject', url: 'https://rsm4u.online/og/rsm4news.jpg', width: 1200, height: 630 }
};
const TELEGRAM = 'https://t.me/movies_4_u_news';

const SECTIONS = {
  world: { ar: 'العالم', en: 'World' },
  politics: { ar: 'سياسة', en: 'Politics' },
  business: { ar: 'اقتصاد', en: 'Business' },
  tech: { ar: 'تقنية', en: 'Tech' },
  sports: { ar: 'رياضة', en: 'Sports' },
  culture: { ar: 'ثقافة', en: 'Culture' }
};

const UI = {
  ar: {
    dir: 'rtl', lang: 'ar',
    home: 'الرئيسية', sections: 'الأقسام', about: 'من نحن', contact: 'اتصل بنا',
    policy: 'السياسة التحريرية', masthead: 'هيئة التحرير', latest: 'أحدث الأخبار',
    more: 'اقرأ أيضاً', source: 'المصدر', original: 'افتح الخبر في مصدره',
    byline: 'هيئة تحرير RSM4NEWS', published: 'نُشر', updated: 'حُدِّث',
    whatHappened: 'ما الذي حدث', whyMatters: 'لماذا يهم',
    allNews: 'كل الأخبار', back: 'رجوع', related: 'أخبار ذات صلة',
    readMore: 'اقرأ التفاصيل', minutes: 'دقائق قراءة',
    note: 'ملخص تحريري من RSM4NEWS، والمصدر الأصلي مذكور في نهاية الخبر.'
  },
  en: {
    dir: 'ltr', lang: 'en',
    home: 'Home', sections: 'Sections', about: 'About', contact: 'Contact',
    policy: 'Editorial policy', masthead: 'Masthead', latest: 'Latest stories',
    more: 'Read next', source: 'Source', original: 'Open the original report',
    byline: 'RSM4NEWS desk', published: 'Published', updated: 'Updated',
    whatHappened: 'What happened', whyMatters: 'Why it matters',
    allNews: 'All news', back: 'Back', related: 'Related stories',
    readMore: 'Read the details', minutes: 'min read',
    note: 'An editorial summary by RSM4NEWS. The original source is credited at the end of the story.'
  }
};

const esc = (s = '') =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const stripTags = (s = '') => String(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const fmtDate = (iso, lang) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(lang === 'ar' ? 'ar' : 'en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'
  }) + ' UTC';
};

const readJson = (p, fallback) => {
  try { return JSON.parse(readFileSync(join(ROOT, p), 'utf8')); } catch { return fallback; }
};

const data = readJson('data/news.json', null);
if (!data || !Array.isArray(data.items)) {
  console.error('no data/news.json — nothing to build');
  process.exit(0);
}
const summaries = readJson('data/summaries.json', {});

/* ------------------------------------------------------------------ CSS */

const CSS = `
:root{--bg:#141414;--surface:#1c1c1c;--line:rgba(255,255,255,.1);--text:#fff;--muted:#a8a8a8;--red:#e50914;--green:#35c46a}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:Inter,system-ui,-apple-system,"Segoe UI",Arial,sans-serif;line-height:1.6}
html[lang="ar"] body{font-family:Cairo,"Tajawal",Inter,system-ui,Arial,sans-serif;line-height:1.85}
a{color:#fff;text-decoration:none}
a:hover{text-decoration:underline}
.wrap{max-width:860px;margin:0 auto;padding:0 18px}
header.top{border-bottom:1px solid var(--line);background:#101010;position:sticky;top:0;z-index:5}
header.top .wrap{display:flex;align-items:center;gap:18px;min-height:60px;flex-wrap:wrap}
.brand{font-weight:800;font-size:1.2rem;letter-spacing:.4px}
.brand b{color:var(--red)}
nav.sections{display:flex;gap:14px;flex-wrap:wrap;font-size:.9rem;color:var(--muted)}
nav.sections a{color:var(--muted)}
nav.sections a:hover{color:#fff}
main{padding:26px 0 60px}
h1{font-size:clamp(1.5rem,3.4vw,2.2rem);line-height:1.25;margin:.2em 0 .5em}
h2{font-size:1.15rem;margin:1.6em 0 .4em}
.meta{color:var(--muted);font-size:.85rem;display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:18px}
.badge{background:rgba(229,9,20,.15);color:#ff8d8d;border:1px solid rgba(229,9,20,.45);border-radius:6px;padding:2px 8px;font-size:.72rem}
.hero-img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:12px;background:#1b1b1b;margin-bottom:20px}
.lede{font-size:1.1rem;color:#e6e6e6;margin:0 0 18px}
.note{font-size:.82rem;color:var(--muted);border-inline-start:3px solid var(--red);padding-inline-start:10px;margin:22px 0}
.source{margin-top:28px;padding-top:16px;border-top:1px solid var(--line);font-size:.9rem;color:var(--muted)}
.source a{color:#9bd1ff}
ul.stories{list-style:none;padding:0;margin:0}
ul.stories li{border-bottom:1px solid var(--line);padding:16px 0}
ul.stories h3{margin:0 0 6px;font-size:1.05rem;line-height:1.35}
ul.stories p{margin:0;color:var(--muted);font-size:.9rem}
ul.stories .when{color:#6f6f6f;font-size:.78rem}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(250px,1fr))}
.card{background:var(--surface);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.card img{width:100%;aspect-ratio:16/9;object-fit:cover;display:block;background:#111}
.card .body{padding:12px}
.card h3{margin:0;font-size:.98rem;line-height:1.4}
footer{border-top:1px solid var(--line);background:#0d0d0d;padding:26px 0 40px;color:var(--muted);font-size:.85rem}
footer a{color:#cfcfcf}
footer .links{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:10px}
.crumbs{font-size:.8rem;color:var(--muted);margin-bottom:10px}
.crumbs a{color:var(--muted)}
.lede-list{margin:0;padding:0;list-style:none}
.lede-list li{padding:14px 0;border-bottom:1px solid var(--line)}
.lede-list a{font-weight:600}
.lede-list .s{display:block;color:var(--muted);font-size:.9rem;margin-top:4px}
`;

/* --------------------------------------------------------------- layout */

function page({ lang, title, description, canonical, jsonld = [], body, image, published, modified, section }) {
  const t = UI[lang];
  const ld = jsonld.map((o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`).join('\n');
  return `<!doctype html>
<html lang="${t.lang}" dir="${t.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="RSM4NEWS">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
${published ? `<meta property="article:published_time" content="${published}">` : ''}
${modified ? `<meta property="article:modified_time" content="${modified}">` : ''}
${section ? `<meta property="article:section" content="${esc(section)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<link rel="alternate" hreflang="${t.lang}" href="${canonical}">
<link rel="stylesheet" href="${CSS.length ? '' : ''}">
<style>${CSS}</style>
${ld}
</head>
<body>
<header class="top"><div class="wrap">
<a class="brand" href="${CANON}/">RSM4<b>NEWS</b></a>
<nav class="sections">
<a href="${CANON}/${t.lang}/">${t.home}</a>
${Object.entries(SECTIONS).map(([k, v]) => `<a href="${CANON}/${t.lang}/${k}/">${v[t.lang]}</a>`).join('')}
</nav>
</div></header>
<main><div class="wrap">
${body}
</div></main>
<footer><div class="wrap">
<div class="links">
<a href="${CANON}/${t.lang}/about/">${t.about}</a>
<a href="${CANON}/${t.lang}/contact/">${t.contact}</a>
<a href="${CANON}/${t.lang}/editorial-policy/">${t.policy}</a>
<a href="${CANON}/${t.lang}/masthead/">${t.masthead}</a>
<a href="${CANON}/">RSM4NEWS</a>
</div>
<div>RSM4NEWS — ${t.byline}. ${t.note}</div>
</div></footer>
</body>
</html>`;
}

/* ------------------------------------------------------------- writing */

const write = (relPath, html) => {
  const full = join(ROOT, relPath);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, html);
};

const items = data.items.slice();
const byId = new Map(items.map((i) => [i.id, i]));

/* Original text, when the desk has written it for this story and language. */
const summaryFor = (item) => {
  const s = summaries[item.id];
  if (!s) return null;
  const lang = item.lang === 'ar' ? 'ar' : 'en';
  const entry = s[lang] || s.ar || s.en;
  if (!entry || !entry.lede) return null;
  return { lang, ...entry };
};

/* ---------------------------------------------------------- story pages */

let storyCount = 0;
const storyUrls = [];

for (const item of items) {
  const sum = summaryFor(item);
  if (!sum) continue;

  const lang = sum.lang;
  const t = UI[lang];
  const url = `${CANON}/story/${item.id}/`;
  const headline = sum.headline || item.title;
  const description = stripTags(sum.lede).slice(0, 300);
  const sectionLabel = (SECTIONS[item.category] || SECTIONS.world)[lang];
  const published = item.publishedAt || new Date().toISOString();
  const modified = data.updatedAt || published;

  const related = items
    .filter((o) => o.id !== item.id && o.lang === item.lang && o.category === item.category && summaryFor(o))
    .slice(0, 5);

  const body = `
<nav class="crumbs"><a href="${CANON}/${lang}/">${t.home}</a> › <a href="${CANON}/${lang}/${item.category}/">${esc(sectionLabel)}</a></nav>
<article>
<h1>${esc(headline)}</h1>
<div class="meta">
<span>${esc(t.byline)}</span><span>·</span><time datetime="${esc(published)}">${esc(fmtDate(published, lang))}</time>
<span class="badge">${esc(sectionLabel)}</span>
</div>
${item.image ? `<img class="hero-img" src="${esc(item.image)}" alt="${esc(headline)}" width="1200" height="675">` : ''}
<p class="lede">${esc(stripTags(sum.lede))}</p>
${sum.context ? `<h2>${t.whyMatters}</h2><p>${esc(stripTags(sum.context))}</p>` : ''}
${sum.detail ? `<h2>${t.whatHappened}</h2><p>${esc(stripTags(sum.detail))}</p>` : ''}
<p class="note">${esc(t.note)}</p>
<div class="source">${t.source}: <a href="${esc(item.link)}" rel="noopener" target="_blank">${esc(item.source)}</a> — <a href="${esc(item.link)}" rel="noopener" target="_blank">${t.original}</a></div>
</article>
${related.length ? `<h2>${t.related}</h2><ul class="lede-list">${related.map((o) => {
    const s = summaryFor(o);
    return `<li><a href="${CANON}/story/${o.id}/">${esc(s.headline || o.title)}</a><span class="s">${esc(stripTags(s.lede).slice(0, 140))}</span></li>`;
  }).join('')}</ul>` : ''}
`;

  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: headline.slice(0, 110),
      description,
      image: item.image ? [item.image] : undefined,
      datePublished: published,
      dateModified: modified,
      inLanguage: lang,
      articleSection: sectionLabel,
      author: [{ '@type': 'Organization', name: t.byline, url: `${CANON}/${lang}/masthead/` }],
      publisher: PUBLISHER,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      isBasedOn: item.link,
      url
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: t.home, item: `${CANON}/${lang}/` },
        { '@type': 'ListItem', position: 2, name: sectionLabel, item: `${CANON}/${lang}/${item.category}/` },
        { '@type': 'ListItem', position: 3, name: headline }
      ]
    }
  ];

  write(join('story', item.id, 'index.html'), page({
    lang, title: `${headline} — RSM4NEWS`, description, canonical: url,
    jsonld: ld, body, image: item.image, published, modified, section: sectionLabel
  }));

  storyCount += 1;
  storyUrls.push({ loc: url, published, title: headline, lang });
}

/* -------------------------------------------------------- section pages */

const recent = (lang, category) =>
  items
    .filter((i) => i.lang === lang && summaryFor(i) && (!category || i.category === category))
    .sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));

const storyListHtml = (list, lang, limit = 30) => {
  const t = UI[lang];
  if (!list.length) return `<p class="meta">${lang === 'ar' ? 'لا توجد أخبار في هذا القسم بعد.' : 'No stories in this section yet.'}</p>`;
  return `<ul class="stories">${list.slice(0, limit).map((o) => {
    const s = summaryFor(o);
    return `<li>
<h3><a href="${CANON}/story/${o.id}/">${esc(s.headline || o.title)}</a></h3>
<p>${esc(stripTags(s.lede).slice(0, 200))}</p>
<span class="when">${esc(o.source)} · ${esc(fmtDate(o.publishedAt, lang))}</span>
</li>`;
  }).join('')}</ul>`;
};

for (const lang of ['ar', 'en']) {
  const t = UI[lang];
  const list = recent(lang);

  // language home
  const homeBody = `
<h1>${t.latest}</h1>
<p class="meta">${t.byline} · ${esc(fmtDate(data.updatedAt, lang))}</p>
${storyListHtml(list, lang, 40)}
`;
  write(join(lang, 'index.html'), page({
    lang, title: `RSM4NEWS — ${t.latest}`, description: lang === 'ar'
      ? 'أحدث الأخبار العالمية بالعربية من RSM4NEWS: ملخصات تحريرية أصلية مع ذكر المصدر.'
      : 'The latest world news from RSM4NEWS: original editorial summaries with the source credited.',
    canonical: `${CANON}/${lang}/`, body: homeBody
  }));

  // category pages
  for (const [key, label] of Object.entries(SECTIONS)) {
    const catList = recent(lang, key);
    const body = `
<nav class="crumbs"><a href="${CANON}/${lang}/">${t.home}</a> › ${esc(label[lang])}</nav>
<h1>${esc(label[lang])}</h1>
${storyListHtml(catList, lang, 40)}
`;
    write(join(lang, key, 'index.html'), page({
      lang, title: `${label[lang]} — RSM4NEWS`,
      description: lang === 'ar' ? `أخبار ${label.ar} من RSM4NEWS مع ملخصات تحريرية أصلية.` : `${label.en} news from RSM4NEWS with original editorial summaries.`,
      canonical: `${CANON}/${lang}/${key}/`, body
    }));
  }
}

/* ------------------------------------------------------ publisher pages */

const publisherPages = {
  ar: {
    about: {
      title: 'من نحن — RSM4NEWS',
      h1: 'من نحن',
      body: `<p>RSM4NEWS قسم إخباري تابع لمشروع RSM4. ننشر كل يوم أهم ما يجري في العالم بالعربية، ونضيف إلى كل خبر ملخصاً تحريرياً قصيراً يشرح ما حدث ولماذا يهم القارئ، مع ذكر المصدر الأصلي وربطه.</p>
<p>لا ننشر نص الخبر الأصلي كما هو. نقرأه، ونكتب ملخصاً بالعربية، ونترك للقارئ رابط المصدر ليقرأ التفاصيل كاملة من وكالة معتمدة: BBC، الجزيرة، فرانس 24، سكاي نيوز عربية، DW، وبلومبرغ.</p>
<p>الصفحة الرئيسية: <a href="${CANON}/">RSM4NEWS</a> · قناة تلغرام: <a href="${TELEGRAM}" rel="noopener">t.me/movies_4_u_news</a></p>`
    },
    contact: {
      title: 'اتصل بنا — RSM4NEWS',
      h1: 'اتصل بنا',
      body: `<p>للتصحيح أو الملاحظات أو طلب إضافة مصدر، راسلنا على قناة تلغرام: <a href="${TELEGRAM}" rel="noopener">t.me/movies_4_u_news</a>.</p>
<p>نصحح الأخطاء التي تصلنا في أقرب وقت، ونذكر التصحيح في الخبر نفسه.</p>`
    },
    'editorial-policy': {
      title: 'السياسة التحريرية — RSM4NEWS',
      h1: 'السياسة التحريرية',
      body: `<h2>كيف نختار الأخبار</h2>
<p>نعتمد على وكالات عالمية معروفة فقط، ونفضّل ما يهم القارئ العربي: الشرق الأوسط، وأخبار العالم الكبرى، والاقتصاد، والتقنية، والرياضة. نستبعد الإعلانات والمنشورات الترويجية والمحتوى غير الموثوق.</p>
<h2>كيف نكتب</h2>
<p>كل خبر في RSM4NEWS له ملخص تحريري أصلي مكتوب بالعربية، يشرح ما حدث ولماذا يهم. نستخدم مساعدة تقنية في صياغة الملخص، ثم يراجعه المحرر قبل النشر، ونذكر المصدر الأصلي دائماً مع رابط إليه.</p>
<h2>التصحيح</h2>
<p>إذا ورد خطأ في خبر، صححناه وأشرنا إلى التصحيح. التصحيحات تصلنا عبر قناة تلغرام.</p>
<h2>المصادر</h2>
<p>BBC · Al Jazeera · France 24 · Sky News · Sky News Arabia · DW · Bloomberg. الروابط في نهاية كل خبر تنقل القارئ إلى النص الأصلي.</p>`
    },
    masthead: {
      title: 'هيئة التحرير — RSM4NEWS',
      h1: 'هيئة التحرير',
      body: `<p>RSM4NEWS يُحرَّر من مكتب RSM4. المحتوى اليومي: اختيار الأخبار، كتابة الملخصات العربية، ومراجعة الروابط والمصادر.</p>
<p>لا ننشر أسماء محررين بالأسماء قبل أن يقرر الفريق الإعلان عنها. كل خبر يظهر باسم هيئة التحرير، والمسؤول عن النشر هو RSM4.</p>
<p>للتواصل: <a href="${CANON}/ar/contact/">صفحة الاتصال</a>.</p>`
    }
  },
  en: {
    about: {
      title: 'About — RSM4NEWS',
      h1: 'About RSM4NEWS',
      body: `<p>RSM4NEWS is the news desk of the RSM4 project. Every day we publish the stories that matter, with a short original summary that explains what happened and why it matters, and a link to the outlet that reported it.</p>
<p>We do not republish the original article. We read it, write the summary, and send the reader to the source: BBC, Al Jazeera, France 24, Sky News, Sky News Arabia, DW and Bloomberg.</p>
<p>Home: <a href="${CANON}/">RSM4NEWS</a> · Telegram: <a href="${TELEGRAM}" rel="noopener">t.me/movies_4_u_news</a></p>`
    },
    contact: {
      title: 'Contact — RSM4NEWS',
      h1: 'Contact',
      body: `<p>For corrections, feedback or a source request, reach us on Telegram: <a href="${TELEGRAM}" rel="noopener">t.me/movies_4_u_news</a>.</p>
<p>We correct errors as soon as they reach us and note the correction on the story itself.</p>`
    },
    'editorial-policy': {
      title: 'Editorial policy — RSM4NEWS',
      h1: 'Editorial policy',
      body: `<h2>What we publish</h2>
<p>Only stories from established agencies, chosen for what matters to readers: the Middle East, major world news, business, technology, sport and culture. Announcements, promotional posts and unverified claims are excluded.</p>
<h2>How we write</h2>
<p>Every story carries an original editorial summary explaining what happened and why it matters. We use software assistance to draft the summary, an editor reviews it before publication, and the original source is always credited with a link.</p>
<h2>Corrections</h2>
<p>When we get something wrong we fix it and note the correction. Corrections reach us through Telegram.</p>
<h2>Sources</h2>
<p>BBC · Al Jazeera · France 24 · Sky News · Sky News Arabia · DW · Bloomberg. Every story ends with a link to the original report.</p>`
    },
    masthead: {
      title: 'Masthead — RSM4NEWS',
      h1: 'Masthead',
      body: `<p>RSM4NEWS is edited from the RSM4 desk. Day to day: story selection, the original summaries, and checking sources and links.</p>
<p>We do not publish individual bylines until the desk decides to name its editors. Stories appear under the desk name, and RSM4 is the publisher of record.</p>
<p>Contact: <a href="${CANON}/en/contact/">contact page</a>.</p>`
    }
  }
};

for (const [lang, pages] of Object.entries(publisherPages)) {
  for (const [slug, p] of Object.entries(pages)) {
    const body = `<h1>${esc(p.h1)}</h1>${p.body}`;
    write(join(lang, slug, 'index.html'), page({
      lang, title: p.title,
      description: stripTags(p.body).slice(0, 180),
      canonical: `${CANON}/${lang}/${slug}/`, body
    }));
  }
}

/* ------------------------------------------------------------- sitemaps */

const nowIso = new Date().toISOString();
const cutoff = Date.now() - 48 * 3600e3;

const newsEntries = storyUrls
  .filter((s) => Date.parse(s.published) >= cutoff)
  .slice(0, 1000);

const newsSitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${newsEntries.map((s) => `  <url>
    <loc>${s.loc}</loc>
    <news:news>
      <news:publication>
        <news:name>RSM4NEWS</news:name>
        <news:language>${s.lang}</news:language>
      </news:publication>
      <news:publication_date>${s.published}</news:publication_date>
      <news:title>${esc(s.title).slice(0, 200)}</news:title>
    </news:news>
  </url>`).join('\n')}
</urlset>
`;

const allUrls = [
  `${CANON}/`,
  ...['ar', 'en'].flatMap((l) => [
    `${CANON}/${l}/`,
    ...Object.keys(SECTIONS).map((k) => `${CANON}/${l}/${k}/`),
    ...['about', 'contact', 'editorial-policy', 'masthead'].map((s) => `${CANON}/${l}/${s}/`)
  ]),
  ...storyUrls.map((s) => s.loc)
];

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allUrls.map((u) => `  <url><loc>${u}</loc><lastmod>${nowIso.slice(0, 10)}</lastmod></url>`).join('\n')}
</urlset>
`;

write('news-sitemap.xml', newsSitemap);
write('sitemap.xml', sitemap);
write('robots.txt', `User-agent: *
Allow: /

Sitemap: ${CANON}/sitemap.xml
Sitemap: ${CANON}/news-sitemap.xml
`);

/* drop pages for stories we no longer publish (keeps the repo from growing forever) */
const keep = new Set(storyUrls.map((s) => s.loc.split('/story/')[1].replace(/\/$/, '')));
try {
  for (const dir of readdirSync(join(ROOT, 'story'))) {
    if (!keep.has(dir)) rmSync(join(ROOT, 'story', dir), { recursive: true, force: true });
  }
} catch {}

console.log(`pages: ${storyCount} stories, ${storyUrls.length} story URLs, ${newsEntries.length} in the news sitemap, ${allUrls.length} in the full sitemap`);
if (!Object.keys(summaries).length) {
  console.log('no data/summaries.json yet — section and publisher pages built, story pages wait for original text');
}

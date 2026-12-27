#!/usr/bin/env node
/**
 * RSM4NEWS — news refresher
 *
 * Pulls the RSS feeds of the trusted outlets that still publish public feeds,
 * normalises every story into one bilingual JSON file, and leaves the previous
 * file untouched when the sources fail. Runs from GitHub Actions every few
 * minutes; the site itself only reads data/news.json.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const OUT = resolve(process.cwd(), 'data/news.json');
const UA = 'Mozilla/5.0 (compatible; RSM4NEWS/1.0; +https://darkcp0.github.io/rsm4news/)';
const TIMEOUT_MS = 20000;

/* ------------------------------------------------------------------ feeds */

const FEEDS = [
  // English
  { id: 'bbc-top',     lang: 'en', source: 'BBC News',      url: 'https://feeds.bbci.co.uk/news/rss.xml',                          category: 'world',    region: 'europe',       weight: 10, top: true  },
  { id: 'bbc-world',   lang: 'en', source: 'BBC News',      url: 'https://feeds.bbci.co.uk/news/world/rss.xml',                    category: 'world',    region: 'europe',       weight: 7,  top: false },
  { id: 'bbc-politics',lang: 'en', source: 'BBC News',      url: 'https://feeds.bbci.co.uk/news/politics/rss.xml',                 category: 'politics', region: 'europe',       weight: 6,  top: false },
  { id: 'bbc-business',lang: 'en', source: 'BBC News',      url: 'https://feeds.bbci.co.uk/news/business/rss.xml',                 category: 'business', region: 'europe',       weight: 6,  top: false },
  { id: 'bbc-tech',    lang: 'en', source: 'BBC News',      url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',               category: 'tech',     region: 'europe',       weight: 6,  top: false },
  { id: 'bbc-sport',   lang: 'en', source: 'BBC Sport',     url: 'https://feeds.bbci.co.uk/sport/rss.xml',                         category: 'sports',   region: 'europe',       weight: 6,  top: false },
  { id: 'bbc-culture', lang: 'en', source: 'BBC News',      url: 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',   category: 'culture',  region: 'europe',       weight: 5,  top: false },
  { id: 'aj-en',       lang: 'en', source: 'Al Jazeera',    url: 'https://www.aljazeera.com/xml/rss/all.xml',                      category: 'world',    region: 'middle-east',  weight: 9,  top: true  },
  { id: 'f24-en',      lang: 'en', source: 'France 24',     url: 'https://www.france24.com/en/rss',                                category: 'world',    region: 'europe',       weight: 8,  top: false },
  { id: 'sky-en',      lang: 'en', source: 'Sky News',      url: 'https://feeds.skynews.com/feeds/rss/world.xml',                  category: 'world',    region: 'europe',       weight: 8,  top: true  },
  { id: 'dw-en',       lang: 'en', source: 'DW',            url: 'https://rss.dw.com/rdf/rss-en-all',                              category: 'world',    region: 'europe',       weight: 7,  top: false },
  { id: 'bbg-en',      lang: 'en', source: 'Bloomberg',     url: 'https://feeds.bloomberg.com/markets/news.rss',                   category: 'business', region: 'americas',     weight: 7,  top: false },

  // Arabic
  { id: 'aj-ar',       lang: 'ar', source: 'الجزيرة',        url: 'https://www.aljazeera.net/rss',                                  category: 'world',    region: 'middle-east',  weight: 9,  top: true  },
  { id: 'skyar',       lang: 'ar', source: 'سكاي نيوز عربية', url: 'https://www.skynewsarabia.com/rss',                             category: 'world',    region: 'middle-east',  weight: 9,  top: true  },
  { id: 'bbc-ar',      lang: 'ar', source: 'BBC عربي',       url: 'https://feeds.bbci.co.uk/arabic/rss.xml',                        category: 'world',    region: 'middle-east',  weight: 7,  top: false },
  { id: 'f24-ar',      lang: 'ar', source: 'فرانس 24',       url: 'https://www.france24.com/ar/rss',                                category: 'world',    region: 'europe',       weight: 8,  top: false },
  { id: 'dw-ar',       lang: 'ar', source: 'DW عربية',       url: 'https://rss.dw.com/rdf/rss-ar-all',                              category: 'world',    region: 'europe',       weight: 6,  top: false }
];

/* ------------------------------------------------------- text utilities */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', middot: '·', copy: '©', reg: '®', trade: '™' };

function decodeEntities(s = '') {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(parseInt(d, 10)))
    .replace(/&([a-z][a-z0-9]*);/gi, (m, n) => (ENTITIES[n.toLowerCase()] ?? m));
}

function safeChar(code) {
  try { return String.fromCodePoint(code); } catch { return ''; }
}

function stripHtml(s = '') {
  const once = (v) =>
    v
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ');
  return decodeEntities(once(decodeEntities(once(s))))
    .replace(/\s+/g, ' ')
    .trim();
}

function clamp(s, n) {
  if (!s) return '';
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > n * 0.6 ? cut.slice(0, lastSpace) : cut).trim() + '…';
}

function hash(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function tag(block, name) {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
  const m = block.match(re);
  return m ? stripHtml(m[1]) : '';
}

function rawTag(block, name) {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
  const m = block.match(re);
  return m ? m[1] : '';
}

function attr(tagText, name) {
  const re = new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i');
  const m = tagText.match(re);
  return m ? decodeEntities(m[1]) : '';
}

function firstImage(block) {
  const media = block.match(/<media:(?:thumbnail|content)[^>]*>/i);
  if (media) {
    const url = attr(media[0], 'url');
    if (url && /^https?:\/\//i.test(url)) return url;
  }
  const enc = block.match(/<enclosure[^>]*>/i);
  if (enc) {
    const url = attr(enc[0], 'url');
    const type = attr(enc[0], 'type');
    if (url && (!type || /image/i.test(type)) && /^https?:\/\//i.test(url)) return url;
  }
  const img = block.match(/<img[^>]+src\s*=\s*["']([^"']+)["']/i);
  if (img && /^https?:\/\//i.test(img[1])) return decodeEntities(img[1]);
  const itunes = block.match(/<itunes:image[^>]*>/i);
  if (itunes) {
    const url = attr(itunes[0], 'href');
    if (url && /^https?:\/\//i.test(url)) return url;
  }
  return '';
}

/* ------------------------------------------------------------ classify */

const REGIONS = {
  'middle-east': ['israel', 'gaza', 'palestin', 'iran', 'iraq', 'syria', 'lebanon', 'saudi', 'yemen', 'jordan', 'qatar', 'emirates', 'uae', 'kuwait', 'bahrain', 'oman', 'turkey', 'türkiye', 'egypt', 'hezbollah', 'hamas', 'tehran', 'jerusalem', 'west bank', 'riyadh', 'dubai', 'إسرائيل', 'غزة', 'فلسطين', 'إيران', 'العراق', 'سوريا', 'لبنان', 'السعودية', 'اليمن', 'الأردن', 'قطر', 'الإمارات', 'الكويت', 'البحرين', 'عمان', 'تركيا', 'مصر', 'حزب الله', 'حماس', 'طهران', 'القدس', 'الضفة'],
  'europe': ['ukraine', 'russia', 'britain', 'uk ', 'england', 'scotland', 'wales', 'ireland', 'france', 'germany', 'italy', 'spain', 'portugal', 'poland', 'netherlands', 'belgium', 'sweden', 'norway', 'denmark', 'finland', 'greece', 'hungary', 'romania', 'serbia', 'croatia', 'switzerland', 'austria', 'czech', 'eu ', 'european union', 'nato', 'brussels', 'paris', 'berlin', 'london', 'moscow', 'kyiv', 'kiev', 'rome', 'madrid', 'أوكرانيا', 'روسيا', 'بريطانيا', 'فرنسا', 'ألمانيا', 'إيطاليا', 'إسبانيا', 'بولندا', 'أوروبا', 'الاتحاد الأوروبي', 'الناتو', 'بروكسل', 'باريس', 'برلين', 'لندن', 'موسكو', 'كييف'],
  'americas': ['united states', 'u.s.', 'us ', 'america', 'trump', 'biden', 'white house', 'congress', 'canada', 'mexico', 'brazil', 'argentina', 'chile', 'colombia', 'peru', 'venezuela', 'cuba', 'haiti', 'washington', 'new york', 'california', 'أمريكا', 'الولايات المتحدة', 'ترامب', 'بايدن', 'البيت الأبيض', 'كندا', 'المكسيك', 'البرازيل', 'الأرجنتين', 'فنزويلا', 'واشنطن'],
  'asia': ['china', 'beijing', 'india', 'japan', 'tokyo', 'south korea', 'north korea', 'taiwan', 'pakistan', 'afghanistan', 'bangladesh', 'sri lanka', 'nepal', 'indonesia', 'malaysia', 'singapore', 'thailand', 'vietnam', 'philippines', 'myanmar', 'hong kong', 'الصين', 'بكين', 'الهند', 'اليابان', 'كوريا', 'تايوان', 'باكستان', 'أفغانستان', 'بنغلاديش', 'إندونيسيا', 'ماليزيا', 'سنغافورة', 'تايلاند', 'الفلبين', 'ميانمار'],
  'africa': ['nigeria', 'kenya', 'south africa', 'ethiopia', 'sudan', 'somalia', 'ghana', 'uganda', 'tanzania', 'rwanda', 'congo', 'mali', 'niger', 'chad', 'senegal', 'ivory coast', 'cameroon', 'zimbabwe', 'mozambique', 'angola', 'libya', 'tunisia', 'algeria', 'morocco', 'nigeria', 'نيجيريا', 'كينيا', 'جنوب أفريقيا', 'إثيوبيا', 'السودان', 'الصومال', 'غانا', 'أوغندا', 'تنزانيا', 'رواندا', 'الكونغو', 'مالي', 'النيجر', 'تشاد', 'السنغال', 'ساحل العاج', 'الكاميرون', 'زيمبابوي', 'موزمبيق', 'أنغولا', 'ليبيا', 'تونس', 'الجزائر', 'المغرب']
};

const CATEGORY_HINTS = [
  { category: 'sports', words: ['football', 'soccer', 'match', 'league', 'cup', 'olympic', 'tennis', 'cricket', 'f1', 'formula one', 'boxing', 'nba', 'nfl', 'goal', 'coach', 'transfer', 'مباراة', 'الدوري', 'كأس', 'منتخب', 'لاعب', 'رياضة', 'أولمبياد', 'هدف', 'مدرب', 'انتقالات', 'كرة القدم', 'كرة السلة'] },
  { category: 'business', words: ['market', 'markets', 'stocks', 'shares', 'economy', 'economic', 'inflation', 'trade', 'tariff', 'oil price', 'bitcoin', 'crypto', 'bank', 'business', 'company', 'investors', 'gdp', 'سوق', 'الأسواق', 'الاقتصاد', 'اقتصاد', 'التضخم', 'التجارة', 'الرسوم', 'النفط', 'بيتكوين', 'العملات', 'البنك', 'الشركات', 'الاستثمار', 'البورصة'] },
  { category: 'tech', words: ['ai', 'artificial intelligence', 'technology', 'tech', 'software', 'apple', 'google', 'microsoft', 'openai', 'chatgpt', 'cyber', 'hack', 'smartphone', 'chip', 'semiconductor', 'space', 'nasa', 'science', 'climate', 'research', 'scientists', 'تقنية', 'التقنية', 'ذكاء اصطناعي', 'هاتف', 'برمجة', 'أمن سيبراني', 'اختراق', 'الفضاء', 'ناسا', 'علوم', 'بحث', 'المناخ', 'العلماء', 'إنترنت'] },
  { category: 'politics', words: ['election', 'elections', 'parliament', 'president', 'minister', 'government', 'senate', 'vote', 'policy', 'sanctions', 'diplomat', 'انتخابات', 'البرلمان', 'الرئيس', 'وزير', 'الحكومة', 'مجلس', 'تصويت', 'عقوبات', 'دبلوماسي', 'سياسة'] },
  { category: 'culture', words: ['film', 'movie', 'music', 'album', 'actor', 'actress', 'oscar', 'festival', 'art', 'book', 'novel', 'fashion', 'celebrity', 'cinema', 'فيلم', 'موسيقى', 'ألبوم', 'ممثل', 'مهرجان', 'فن', 'كتاب', 'رواية', 'أزياء', 'سينما', 'مسلسل'] }
];

const BREAKING_WORDS = ['breaking', 'urgent', 'just in', 'live updates', 'developing', 'عاجل', 'الآن', 'مباشر', 'تطورات', 'عاجلة'];

function detectRegion(text, fallback) {
  const t = ` ${text.toLowerCase()} `;
  for (const [region, words] of Object.entries(REGIONS)) {
    for (const w of words) {
      if (t.includes(w)) return region;
    }
  }
  return fallback;
}

function detectCategory(text, fallback) {
  const t = ` ${text.toLowerCase()} `;
  for (const { category, words } of CATEGORY_HINTS) {
    for (const w of words) {
      if (t.includes(w)) return category;
    }
  }
  return fallback;
}

function isBreaking(title, feed) {
  const t = title.toLowerCase();
  if (BREAKING_WORDS.some((w) => t.includes(w))) return true;
  return false;
}

/* -------------------------------------------------------------- parsing */

function parseFeed(xml, feed) {
  const blocks = [
    ...(xml.match(/<item\b[\s\S]*?<\/item>/gi) || []),
    ...(xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || [])
  ];

  const items = [];
  for (const block of blocks) {
    const title = tag(block, 'title');
    if (!title) continue;

    let link = tag(block, 'link');
    if (!link || !/^https?:/i.test(link)) {
      const linkTag = block.match(/<link[^>]*\/?>/i);
      if (linkTag) link = attr(linkTag[0], 'href');
    }
    if (!link || !/^https?:/i.test(link)) continue;

    const summaryRaw =
      rawTag(block, 'description') ||
      rawTag(block, 'content:encoded') ||
      rawTag(block, 'summary') ||
      rawTag(block, 'content');
    const summary = clamp(stripHtml(summaryRaw), 300);

    const dateRaw =
      tag(block, 'pubDate') ||
      tag(block, 'published') ||
      tag(block, 'updated') ||
      tag(block, 'dc:date') ||
      tag(block, 'date');
    let publishedAt = dateRaw ? new Date(dateRaw) : null;
    if (!publishedAt || Number.isNaN(publishedAt.getTime())) publishedAt = null;

    let image = firstImage(block);
    if (/ichef\.bbci\.co\.uk/.test(image)) image = image.replace(/\/(?:standard|ace)\/\d+\//, '/standard/800/');
    if (/images\.skynewsarabia\.com/.test(image)) image = image.replace(/\/\d+\/\d+\/([^/]+)$/, '/800/450/$1');
    const combined = `${title} ${summary}`;
    const category = detectCategory(combined, feed.category);
    const region = detectRegion(combined, feed.region);

    const cleanLink = link.replace(/[?&](at_medium|at_campaign|ocid|ns_mchannel|ns_source|ns_campaign)=[^&]*/g, '').replace(/[?&]$/, '');

    items.push({
      id: hash(cleanLink),
      lang: feed.lang,
      title: clamp(title, 220),
      summary,
      link: cleanLink,
      image,
      source: feed.source,
      sourceId: feed.id,
      category,
      region,
      publishedAt: publishedAt ? publishedAt.toISOString() : null,
      breaking: isBreaking(title, feed) || (feed.top && publishedAt ? Date.now() - publishedAt.getTime() < 2 * 3600e3 : false),
      weight: feed.weight
    });
  }
  return items;
}

async function fetchFeed(feed) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(feed.url, {
      headers: { 'user-agent': UA, accept: 'application/rss+xml, application/xml, text/xml, */*' },
      signal: ctrl.signal,
      redirect: 'follow'
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const items = parseFeed(xml, feed);
    if (!items.length) throw new Error('no items in feed');
    return { feed, items, ok: true };
  } catch (err) {
    return { feed, items: [], ok: false, error: String(err.message || err) };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------------------------------------------------------------- build */

function dedupe(items) {
  const seenLink = new Set();
  const seenTitle = new Set();
  const out = [];
  for (const item of items) {
    const linkKey = item.link.split('?')[0].replace(/\/$/, '');
    const titleKey = item.title.toLowerCase().replace(/\s+/g, ' ').trim();
    if (seenLink.has(linkKey) || seenTitle.has(titleKey)) continue;
    seenLink.add(linkKey);
    seenTitle.add(titleKey);
    out.push(item);
  }
  return out;
}

function scoreOf(item) {
  const age = item.publishedAt ? (Date.now() - new Date(item.publishedAt).getTime()) / 3600000 : 48;
  const freshness = Math.max(0, 48 - age) * 2;
  return (item.breaking ? 60 : 0) + item.weight * 4 + freshness + (item.image ? 18 : 0);
}

function order(a, b) {
  return scoreOf(b) - scoreOf(a);
}

function trim(items, lang) {
  const byLang = items.filter((i) => i.lang === lang).sort(order);
  return byLang.slice(0, 260);
}

async function main() {
  const results = await Promise.all(FEEDS.map(fetchFeed));

  const all = [];
  const sources = [];
  for (const r of results) {
    sources.push({
      id: r.feed.id,
      name: r.feed.source,
      lang: r.feed.lang,
      status: r.ok ? 'ok' : 'error',
      count: r.items.length,
      error: r.ok ? undefined : r.error
    });
    all.push(...r.items);
  }

  const okFeeds = results.filter((r) => r.ok).length;
  const items = dedupe(all).map((i) => ({ ...i, score: Math.round(scoreOf(i)) }));
  const clean = items;

  const payload = {
    updatedAt: new Date().toISOString(),
    sources,
    counts: {
      en: clean.filter((i) => i.lang === 'en').length,
      ar: clean.filter((i) => i.lang === 'ar').length
    },
    items: [...trim(clean, 'en'), ...trim(clean, 'ar')].sort((a, b) => {
      const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
      const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
      return tb - ta;
    })
  };

  // Never replace good data with a thin or empty result.
  const previous = existsSync(OUT) ? safeRead(OUT) : null;
  if (payload.items.length < 20) {
    console.error(`Only ${payload.items.length} stories from ${okFeeds}/${FEEDS.length} feeds — keeping the previous file.`);
    for (const s of sources.filter((s) => s.status === 'error')) console.error(`  ${s.id}: ${s.error}`);
    process.exit(0);
  }

  if (previous && sameStories(previous, payload)) {
    console.log(`No new stories (${payload.items.length} items, ${okFeeds}/${FEEDS.length} feeds ok).`);
    return;
  }

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(payload, null, 2) + '\n');
  console.log(`Wrote ${payload.items.length} stories (en ${payload.counts.en}, ar ${payload.counts.ar}) from ${okFeeds}/${FEEDS.length} feeds.`);
  for (const s of sources.filter((s) => s.status === 'error')) console.log(`  feed failed: ${s.id} — ${s.error}`);
}

function safeRead(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; }
}

function sameStories(a, b) {
  if (!a || !Array.isArray(a.items)) return false;
  if (a.items.length !== b.items.length) return false;
  const ids = new Set(a.items.map((i) => i.id));
  return b.items.every((i) => ids.has(i.id));
}

main().catch((err) => {
  console.error('refresh failed:', err);
  process.exit(0); // never fail the workflow on a transient source problem
});

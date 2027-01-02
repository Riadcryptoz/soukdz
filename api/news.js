// Economic headlines ticker: public RSS from named publishers only.
// Headlines + links only, attributed to source; no article text copied.
const SOURCES = [
  { name: 'Pi Network الرسمي', feed: 'https://minepi.com/blog/feed/', hosts: ['minepi.com', 'www.minepi.com'], limit: 4 },
  { name: 'Pi Medium الرسمي', feed: 'https://medium.com/feed/pinetwork-official', hosts: ['medium.com', 'www.medium.com'], limit: 2 },
  { name: 'Bloomberg', feed: 'https://feeds.bloomberg.com/markets/news.rss', hosts: ['bloomberg.com', 'www.bloomberg.com'] },
  { name: 'Reuters', feed: 'https://www.reutersagency.com/feed/?best-topics=business-finance&post_type=best', hosts: ['reuters.com', 'www.reuters.com', 'reutersagency.com', 'www.reutersagency.com'] },
  { name: 'Financial Times', feed: 'https://www.ft.com/markets?format=rss', hosts: ['ft.com', 'www.ft.com'] },
  { name: 'Wall Street Journal', feed: 'https://feeds.content.dowjones.io/public/rss/RSSMarketsMain', hosts: ['wsj.com', 'www.wsj.com'] },
  { name: 'CNBC', feed: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', hosts: ['cnbc.com', 'www.cnbc.com'] },
  { name: 'MarketWatch', feed: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', hosts: ['marketwatch.com', 'www.marketwatch.com'] },
  { name: 'Investing.com', feed: 'https://www.investing.com/rss/news.rss', hosts: ['investing.com', 'www.investing.com'] },
  { name: 'Yahoo Finance', feed: 'https://finance.yahoo.com/news/rssindex', hosts: ['finance.yahoo.com', 'www.yahoo.com', 'yahoo.com'] },
  { name: 'Forbes', feed: 'https://www.forbes.com/markets/feed/', hosts: ['forbes.com', 'www.forbes.com'] },
  { name: 'Fortune', feed: 'https://fortune.com/section/finance/feed/', hosts: ['fortune.com', 'www.fortune.com'] },
  { name: 'CoinDesk', feed: 'https://www.coindesk.com/arc/outboundfeeds/rss/', hosts: ['coindesk.com', 'www.coindesk.com'] },
  { name: 'Cointelegraph', feed: 'https://cointelegraph.com/rss', hosts: ['cointelegraph.com', 'www.cointelegraph.com'] },
  { name: 'Decrypt', feed: 'https://decrypt.co/feed', hosts: ['decrypt.co', 'www.decrypt.co'] },
  { name: 'The Block', feed: 'https://www.theblock.co/rss.xml', hosts: ['theblock.co', 'www.theblock.co'] },
  { name: 'CryptoSlate', feed: 'https://cryptoslate.com/feed/', hosts: ['cryptoslate.com', 'www.cryptoslate.com'] },
];

function decodeEntities(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(Number(n)); } catch (e) { return ''; } })
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => { try { return String.fromCodePoint(parseInt(n, 16)); } catch (e) { return ''; } })
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}
function tag(block, name) {
  const m = block.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i'));
  return m ? decodeEntities(m[1]) : '';
}
function parseFeed(xml, source, limit) {
  const items = [];
  const text = String(xml || '').slice(0, 300000);
  const blocks = [];
  let pos = 0;
  while (blocks.length < 30) {
    const start = text.toLowerCase().indexOf('<item', pos);
    if (start < 0) break;
    const end = text.toLowerCase().indexOf('</item>', start);
    if (end < 0) break;
    blocks.push(text.slice(start, end + 7));
    pos = end + 7;
  }
  for (const block of blocks) {
    const title = tag(block, 'title').slice(0, 220);
    const link = tag(block, 'link');
    const pubDate = tag(block, 'pubDate');
    if (!title || !link) continue;
    let url;
    try { url = new URL(link); } catch (e) { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443') || !source.hosts.includes(url.hostname)) continue;
    const ts = Date.parse(pubDate);
    items.push({ source: source.name, title, url: url.toString(), publishedAt: Number.isFinite(ts) ? new Date(ts).toISOString() : null });
    if (items.length >= limit) break;
  }
  return items;
}
async function readCapped(r, maxBytes) {
  if (!r.body || !r.body.getReader) return (await r.text()).slice(0, maxBytes);
  const reader = r.body.getReader();
  const chunks = []; let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    chunks.push(value);
    if (total >= maxBytes) { try { await reader.cancel(); } catch(e){} break; }
  }
  return Buffer.concat(chunks.map(c => Buffer.from(c))).subarray(0, maxBytes).toString('utf8');
}
async function fetchSource(source) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 6000);
  try {
    let url = source.feed;
    const feedHost = new URL(source.feed).hostname;
    for (let hop = 0; hop <= 3; hop++) {
      const r = await fetch(url, { signal: ctl.signal, redirect: 'manual', headers: { 'user-agent': 'SoukDZ-NewsTicker/1.0', accept: 'application/rss+xml, application/xml, text/xml' } });
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get('location');
        if (!loc || hop === 3) return [];
        const next = new URL(loc, url);
        const allowed = next.hostname === feedHost || source.hosts.includes(next.hostname) ||
          ['feeds.content.dowjones.io','feeds.marketwatch.com','feeds.bloomberg.com'].includes(next.hostname);
        if (next.protocol !== 'https:' || next.username || next.password || !allowed) return [];
        url = next.toString();
        continue;
      }
      if (!r.ok) return [];
      return parseFeed(await readCapped(r, 300000), source, source.limit || 2);
    }
    return [];
  } catch (e) { return []; } finally { clearTimeout(timer); }
}

let memo = { at: 0, payload: null };
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' });
  if (memo.payload && Date.now() - memo.at < 15 * 60 * 1000) {
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
    return res.status(200).json(memo.payload);
  }
  const groups = await Promise.all(SOURCES.map(fetchSource));
  const items = [];
  for (let i = 0; i < 4; i++) for (const group of groups) if (group[i]) items.push(group[i]);
  const payload = { items, sources: SOURCES.map(s => s.name), updatedAt: new Date().toISOString() };
  if (items.length) memo = { at: Date.now(), payload };
  res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
  return res.status(200).json(payload);
};
module.exports._test = { parseFeed, decodeEntities, SOURCES };

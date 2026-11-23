/**
 * Cloudflare Pages Function — /es/video/:bookSlug/:epSlug
 *
 * 目标：任意 /季/集 的 URL 都能落到该剧的静态播放页（/es/video/<bookSlug>/index.html），
 * 页面里的 app.js 再从 location 解析出具体集数并加载视频。
 *
 * 设计原则：**不依赖 /data/books JSON 才能出页面**。
 * 之前如果静态数据缺失，这里会 302 到一个不存在的 /es/drama/<id>/（没有 slug），
 * 再被 _middleware 的「/es/ 404 → 首页」兜底，用户表现为「点观看回到首页」。
 */

const HOME = '/es/';
const BROWSE = '/es/browse/';

function parseId(slug) {
  if (typeof slug !== 'string') return null;
  const head = slug.split('_')[0].trim();
  return /^\d+$/.test(head) ? head : null;
}

function redirect(location, status = 302) {
  return new Response(null, {
    status,
    headers: { Location: location, 'Cache-Control': 'no-store' },
  });
}

async function fetchAsset(env, request, pathname) {
  const url = new URL(pathname, request.url).toString();
  try {
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return await env.ASSETS.fetch(new Request(url, { method: 'GET' }));
    }
    return await fetch(url);
  } catch {
    return null;
  }
}

export async function onRequestGet(context) {
  const { request, params = {}, env } = context;

  const raw = params.path;
  const segs = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split('/').filter(Boolean)
      : [];

  const bookSlug = segs[0];
  const epSlug = segs[1];

  if (!bookSlug) return redirect(BROWSE);

  // 1) 直接取该剧的静态播放页（唯一强依赖）
  //    注意：站内链接里的 slug 可能是百分号编码（El-esposo...se%C3%B1or...），
  //    而目录名是原始 UTF-8，所以要逐个候选路径试一遍。
  let decoded = bookSlug;
  try { decoded = decodeURIComponent(bookSlug); } catch (e) {}
  const candidates = [...new Set([bookSlug, decoded, encodeURIComponent(decoded)])];

  let page = null;
  for (const c of candidates) {
    const hit = await fetchAsset(env, request, `/es/video/${c}/`);
    if (hit && hit.ok) { page = hit; break; }
  }
  if (page && page.ok) {
    const headers = new Headers(page.headers);
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    headers.set('X-Dranabox-Route', 'video-page');
    return new Response(page.body, { status: 200, headers });
  }

  // 2) 没有这一页：带着 slug 回到详情页（这个路径一定存在），别再回首页
  const bookId = parseId(bookSlug);
  if (bookId) {
    const rest = bookSlug.slice(bookId.length + 1).replace(/^_+/, '');
    const drama = rest ? `/es/drama/${bookId}/${rest}/` : `/es/drama/${bookId}/`;
    const probe = await fetchAsset(env, request, drama);
    if (probe && probe.ok) return redirect(drama);
  }

  // 3) 最后才回浏览页（不是首页，也不是 404）
  return redirect(BROWSE);
}

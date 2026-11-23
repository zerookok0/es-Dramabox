/**
 * Chrome Pages Function — /es/drama/:bookId
 *
 * 详情页的静态文件路径是 /es/drama/<id>/<slug>/，但外部链接（旧链接、App 内跳转、
 * 我们自己的兜底逻辑）经常只有 id，没有 slug。这里补上重定向，避免走到
 * _middleware 的「/es/ 404 → 首页」把用户扔回首页。
 */

const BROWSE = '/es/browse/';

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

function redirect(location, status = 302) {
  return new Response(null, {
    status,
    headers: { Location: location, 'Cache-Control': 'no-store' },
  });
}

export async function onRequestGet(context) {
  const { request, params = {}, env } = context;
  const bookId = String(params.bookId || '').trim();

  if (!/^\d+$/.test(bookId)) return redirect(BROWSE);

  const res = await fetchAsset(env, request, `/data/books/${bookId}.json`);
  let slug = null;
  if (res && res.ok) {
    try {
      const d = await res.json();
      slug = d.slug || (d.bookInfo && d.bookInfo.bookNameEn) || null;
    } catch {
      slug = null;
    }
  }

  if (slug) return redirect(`/es/drama/${bookId}/${slug}/`, 301);
  return redirect(BROWSE);
}

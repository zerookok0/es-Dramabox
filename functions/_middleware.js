/**
 * Cloudflare Pages 根中间件 —— 对全部请求生效（static + Functions）。
 *
 * 做三件事：
 *   1. HTML 响应统一补 `Cache-Control: public, max-age=0, must-revalidate`。
 *   2. **百分号编码路径回退**：站内很多链接带重音字符（如
 *      `/es/drama/42000027412/El-esposo-rechazado-es-el-se%C3%B1or-demonio/`），
 *      而静态目录名是原始 UTF-8。这里把路径解码后重试一次，命中就直接返回 200。
 *      （之前没有这一步，用户点剧集/观看会被打成 404 —— 表现就是「点进去回到首页」。）
 *   3. 真的 404 时返回站内 404 页，而不是把首页内容塞进 404（那样会掩盖所有坏链接）。
 */

const CACHE_REVALIDATE = 'public, max-age=0, must-revalidate';

function isHtml(contentType) {
  return !!contentType && /text\/html/i.test(contentType);
}

function safeDecode(p) {
  try {
    return decodeURIComponent(p);
  } catch {
    return p;
  }
}

async function fetchAsset(env, url) {
  try {
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      return await env.ASSETS.fetch(new Request(url.toString(), { method: 'GET' }));
    }
    return await fetch(url.toString());
  } catch {
    return null;
  }
}

export async function onRequest(context) {
  const { request, next } = context;
  const method = (request.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return next();

  let response = await next();
  const url = new URL(request.url);

  // —— 2) 百分号编码路径：解码后重试一次
  if (response.status === 404 && url.pathname.includes('%')) {
    const decodedPath = safeDecode(url.pathname);
    if (decodedPath !== url.pathname) {
      const retry = await fetchAsset(context.env, new URL(decodedPath, url.origin));
      if (retry && retry.ok) {
        const headers = new Headers(retry.headers);
        headers.set('Cache-Control', CACHE_REVALIDATE);
        headers.set('X-Dranabox-Route', 'decoded-retry');
        return new Response(retry.body, { status: 200, headers });
      }
    }
  }

  const contentType = response.headers.get('content-type');

  if (isHtml(contentType)) {
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', CACHE_REVALIDATE);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

    // —— 3) 真 404：给品牌化的 404 页（保留 404 状态码，不污染 SEO）
    if (response.status === 404) {
      const notFound = await fetchAsset(context.env, new URL('/404.html', url.origin));
      if (notFound && notFound.ok) {
        const h2 = new Headers(notFound.headers);
        h2.set('Cache-Control', CACHE_REVALIDATE);
        h2.set('X-Robots-Tag', 'noindex, follow');
        h2.set('X-Dranabox-Route', '404-page');
        return new Response(method === 'HEAD' ? null : notFound.body, { status: 404, headers: h2 });
      }
    }

    headers.delete('Content-Length');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  return response;
}

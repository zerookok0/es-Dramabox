// 本地用 dist/ 模拟 Cloudflare Pages 的 ASSETS，验证 Functions 路由行为
// usage: node tools/test-functions.mjs
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const ORIGIN = "https://dranabox.test";

/** 极简静态资源服务器：目录 -> index.html，其它按扩展名返回 */
function makeAssets() {
  return {
    async fetch(req) {
      const u = new URL(req.url);
      let rel = decodeURIComponent(u.pathname);
      let file = path.join(DIST, rel);
      if (rel.endsWith("/")) file = path.join(file, "index.html");
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        const idx = path.join(file, "index.html");
        if (fs.existsSync(idx)) file = idx;
        else return new Response("not found", { status: 404, headers: { "content-type": "text/html" } });
      }
      const body = fs.readFileSync(file);
      const ext = path.extname(file).toLowerCase();
      const type =
        ext === ".html" ? "text/html; charset=utf-8" :
        ext === ".json" ? "application/json" :
        ext === ".js" ? "text/javascript" :
        ext === ".css" ? "text/css" :
        ext === ".png" ? "image/png" :
        ext === ".webp" ? "image/webp" :
        ext === ".jpg" ? "image/jpeg" : "application/octet-stream";
      return new Response(body, { status: 200, headers: { "content-type": type } });
    },
  };
}

const env = { ASSETS: makeAssets() };

function req(pathname) {
  return new Request(ORIGIN + pathname, { headers: { "user-agent": "node-test" } });
}

async function call(modPath, pathname, params) {
  const mod = await import(pathToFileURL(path.join(ROOT, modPath)).href);
  const res = await mod.onRequestGet({ request: req(pathname), params, env });
  return res;
}

const enc = encodeURIComponent("señor");
const cases = [
  ["functions/es/video/[[path]].js", `/es/video/42000027412_El-esposo-rechazado-es-el-${enc}-demonio/123_Episode-1`, { path: [`42000027412_El-esposo-rechazado-es-el-${enc}-demonio`, "123_Episode-1"] }],
  ["functions/es/video/[[path]].js", "/es/video/41000110515_Escape-With-Boss-s-Baby/585509625_Episode-1/", { path: ["41000110515_Escape-With-Boss-s-Baby", "585509625_Episode-1"] }],
  ["functions/es/video/[[path]].js", "/es/video/41000110515_Escape-With-Boss-s-Baby/585509629_Episode-5", { path: "41000110515_Escape-With-Boss-s-Baby/585509629_Episode-5" }],
  ["functions/es/video/[[path]].js", "/es/video/999999_Nope/x", { path: ["999999_Nope", "x"] }],
  ["functions/es/drama/[bookId].js", "/es/drama/41000110515", { bookId: "41000110515" }],
  ["functions/es/drama/[bookId].js", "/es/drama/999999", { bookId: "999999" }],
];

let bad = 0;
for (const [mod, url, params] of cases) {
  const res = await call(mod, url, params);
  const loc = res.headers.get("location") || "";
  const type = res.headers.get("content-type") || "";
  const tag = res.status === 200 && type.includes("html") ? "PAGE" : `${res.status} → ${loc || "-"}`;
  console.log(`${url.padEnd(70)} ${tag}`);
  if (res.status >= 500) bad++;
}
console.log(bad ? "FAIL" : "OK");

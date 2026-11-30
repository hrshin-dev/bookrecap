// 내 컴퓨터에서 실행하는 개발용 서버예요. (Vercel에 올릴 때는 쓰이지 않아요)
// 화면 파일과 api/ 폴더의 서버 함수를 Vercel과 같은 방식으로 실행해요.
//
//   npm run dev      →  http://localhost:3000
//
// 카카오 키는 .env.local 파일의 KAKAO_REST_KEY 값을 읽어요.

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 3000;

// .env.local 읽기
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([\w.]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (e) {
  console.warn('⚠️  .env.local 파일이 없어요. .env.example을 복사해서 카카오 키를 넣어 주세요.');
}
if (!process.env.KAKAO_REST_KEY) console.warn('⚠️  KAKAO_REST_KEY가 비어 있어서 검색이 되지 않아요.');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

http.createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);

  // /api/search, /api/cover → api/search.js, api/cover.js
  const api = pathname.match(/^\/api\/([\w-]+)$/);
  if (api) {
    const file = path.join(ROOT, 'api', `${api[1]}.js`);
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
    try {
      return await require(file)(req, res);
    } catch (e) {
      console.error(e);
      res.statusCode = 500;
      return res.end();
    }
  }

  // 정적 파일 (숨김 파일과 폴더 밖 경로는 막아요)
  const file = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
  const hidden = path.relative(ROOT, file).split(path.sep).some((p) => p.startsWith('.') || p === 'node_modules');
  if (!file.startsWith(ROOT + path.sep) || hidden || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.statusCode = 404;
    return res.end('Not found');
  }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => {
  console.log(`\n  📚 Reading Recap 실행 중 → http://localhost:${PORT}\n  (끄려면 Ctrl+C)\n`);
});

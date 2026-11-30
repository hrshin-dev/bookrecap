// Vercel 서버 함수: GET /api/cover?url=<카카오 표지 주소>
// 카카오 표지 서버는 다른 사이트에서 이미지를 읽어 가는 것(CORS)을 막아서,
// 그대로 쓰면 이미지 저장 때 표지가 비어 나와요. 내 사이트 주소로 대신 받아 와서 이 문제를 피해요.
// 아무 주소나 중계하지 않도록 카카오/다음 이미지 서버만 허용해요.

const ALLOWED = /(^|\.)(kakaocdn\.net|daumcdn\.net)$/i;

module.exports = async (req, res) => {
  const fail = (status) => { res.statusCode = status; res.end(); };

  let target;
  try {
    target = new URL(new URL(req.url, 'http://localhost').searchParams.get('url') || '');
  } catch (e) {
    return fail(400);
  }
  if (!/^https?:$/.test(target.protocol) || !ALLOWED.test(target.hostname)) return fail(400);
  target.protocol = 'https:';

  try {
    const r = await fetch(target.href);
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) return fail(404);
    const buf = Buffer.from(await r.arrayBuffer());
    res.statusCode = 200;
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000, immutable');
    res.end(buf);
  } catch (e) {
    fail(502);
  }
};

// Vercel 서버 함수: GET /api/search?query=소년이+온다&page=1
// 카카오 REST API 키는 Vercel 환경 변수 KAKAO_REST_KEY에만 저장되고 브라우저로 나가지 않아요.

function send(res, status, body, cache) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (cache) res.setHeader('Cache-Control', cache);
  res.end(JSON.stringify(body));
}

module.exports = async (req, res) => {
  const key = process.env.KAKAO_REST_KEY;
  if (!key) return send(res, 500, { error: 'NO_KEY' });

  const params = new URL(req.url, 'http://localhost').searchParams;
  const query = (params.get('query') || '').trim().slice(0, 100);
  const page = Math.min(50, Math.max(1, parseInt(params.get('page'), 10) || 1));
  if (!query) return send(res, 400, { error: 'NO_QUERY' });
  const size = Math.min(20, Math.max(1, parseInt(params.get('size'), 10) || 20));
  const target = ['title', 'person', 'publisher', 'isbn'].includes(params.get('target')) ? params.get('target') : '';

  try {
    const url = `https://dapi.kakao.com/v3/search/book?query=${encodeURIComponent(query)}&size=${size}&page=${page}`
      + (target ? `&target=${target}` : '');
    const r = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` } });
    if (!r.ok) return send(res, r.status === 401 || r.status === 403 ? 500 : 502, { error: `KAKAO_${r.status}` });
    const j = await r.json();

    // 페이지에 필요한 값만 골라서 돌려줘요.
    const documents = (j.documents || []).map((d) => ({
      title: d.title,
      authors: d.authors,
      translators: d.translators,
      publisher: d.publisher,
      datetime: d.datetime,
      price: d.price,
      isbn: d.isbn,
      thumbnail: d.thumbnail,
    }));
    send(res, 200, { documents, meta: { is_end: !!(j.meta && j.meta.is_end) } },
      'public, s-maxage=86400, stale-while-revalidate=604800');
  } catch (e) {
    send(res, 502, { error: 'UPSTREAM' });
  }
};

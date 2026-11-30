(() => {
  'use strict';

  const YEAR = 2026;
  const STORE = 'bookrecap2026';
  const MAX_FAV = 3;
  const MONTHS_EN = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  const ORIGIN_LABEL = { domestic: '국내', foreign: '해외', '': '미분류' };
  const ORIGIN_NEXT = { domestic: 'foreign', foreign: '', '': 'domestic' };

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));

  // ───────── storage ─────────
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 저장 불가 환경 */ } };

  function defaultMonth() {
    const d = new Date();
    return d.getFullYear() === YEAR ? d.getMonth() + 1 : 12;
  }

  const state = (() => {
    const base = { nick: '', memo: '', books: [], addMonth: defaultMonth() };
    try { return Object.assign(base, JSON.parse(lsGet(STORE) || '{}')); } catch (e) { return base; }
  })();
  const save = () => lsSet(STORE, JSON.stringify(state));

  // ───────── covers ─────────
  // 카카오 표지 서버는 다른 사이트에서 이미지를 읽어 가는 것(CORS)을 허용하지 않아
  // 이미지 저장 시 표지가 비어 나와요. 그래서 내 서버 함수(/api/cover)를 거쳐 같은 사이트 주소로 받아요.
  function coverSrc(url) {
    if (!url) return '';
    let u = url;
    try {
      const f = new URL(url).searchParams.get('fname'); // 카카오 썸네일 → 더 큰 원본 주소
      if (f) u = f;
    } catch (e) { /* 그대로 사용 */ }
    return `/api/cover?url=${encodeURIComponent(u)}`;
  }

  function hue(str) {
    let h = 0;
    for (const ch of String(str)) h = (h * 31 + ch.codePointAt(0)) % 360;
    return h;
  }
  const fallbackBg = (b) => `hsl(${hue(b.title)} 32% 42%)`;

  // 목록용 <img> 썸네일 (실패하면 제목이 적힌 색 블록)
  function thumbHTML(b) {
    const src = coverSrc(b.cover, 120);
    const fb = `<div class="nocover" style="background:${fallbackBg(b)};width:100%;height:100%">${esc(b.title.slice(0, 14))}</div>`;
    if (!src) return `<div class="thumb">${fb}</div>`;
    return `<div class="thumb"><img src="${esc(src)}" alt="" loading="lazy" crossorigin="anonymous"
      onerror="this.outerHTML=this.parentNode.dataset.fb" ></div>`.replace('class="thumb"', `class="thumb" data-fb="${esc(fb)}"`);
  }

  // 카드용 배경 이미지 스타일 (html2canvas가 안정적으로 그려 줌)
  function coverStyle(b, w = 300) {
    const src = coverSrc(b.cover, w);
    return src
      ? `background-image:url('${src}');background-color:${fallbackBg(b)}`
      : `background-color:${fallbackBg(b)}`;
  }

  // ───────── toast ─────────
  let toastTimer;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
  }

  // ───────── inputs ─────────
  $('nick').value = state.nick;
  $('memo').value = state.memo;
  $('nick').addEventListener('input', (e) => { state.nick = e.target.value; save(); });
  $('memo').addEventListener('input', (e) => { state.memo = e.target.value; save(); });

  function renderMonthChips() {
    $('monthChips').innerHTML = Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      return `<button type="button" class="chip" role="radio" data-m="${m}" aria-checked="${m === state.addMonth}">${m}월</button>`;
    }).join('');
  }
  $('monthChips').addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    state.addMonth = +b.dataset.m;
    save();
    renderMonthChips();
    renderResults(); // 버튼 문구 갱신
  });

  // ───────── search ─────────
  const search = { query: '', page: 1, isEnd: true, items: [], loading: false };

  function bookId(doc) {
    const isbns = (doc.isbn || '').split(' ').filter(Boolean);
    return isbns.find((s) => s.length === 13) || isbns[0] || `${doc.title}|${doc.publisher}`;
  }

  function toBook(doc) {
    return {
      id: bookId(doc),
      title: doc.title,
      authors: doc.authors || [],
      publisher: doc.publisher || '',
      year: (doc.datetime || '').slice(0, 4),
      price: doc.price > 0 ? doc.price : 0,
      cover: doc.thumbnail || '',
      origin: guessOrigin(doc),
    };
  }

  // 국내/해외 작가 추측: 번역자가 있거나 저자 이름에 한글이 없으면 해외 작가로 봐요.
  // 틀린 경우는 책장에서 태그를 눌러 바꿀 수 있어요.
  function guessOrigin(doc) {
    const authors = (doc.authors || []).join('');
    if (!authors) return '';
    if ((doc.translators || []).length) return 'foreign';
    return /[가-힣]/.test(authors) ? 'domestic' : 'foreign';
  }

  function setStatus(msg, isErr = false) {
    const el = $('searchStatus');
    el.textContent = msg;
    el.classList.toggle('err', isErr);
  }

  async function runSearch(page) {
    if (search.loading) return;
    search.loading = true;
    setStatus('찾는 중…');
    try {
      const r = await fetch(`/api/search?query=${encodeURIComponent(search.query)}&page=${page}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error === 'NO_KEY' || /^KAKAO_40[13]$/.test(j.error) ? 'KEY' : `HTTP ${r.status}`);
      const items = (j.documents || []).map(toBook);
      search.items = page === 1 ? items : search.items.concat(items);
      search.page = page;
      search.isEnd = !!(j.meta && j.meta.is_end);
      setStatus(search.items.length ? '' : '검색 결과가 없어요. 다른 단어로 찾아보세요.');
      renderResults();
    } catch (err) {
      setStatus(err.message === 'KEY'
        ? '서버에 카카오 API 키가 없거나 올바르지 않아요. Vercel 환경 변수 KAKAO_REST_KEY를 확인해 주세요.'
        : '검색 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.', true);
    } finally {
      search.loading = false;
    }
  }

  $('searchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('q').value.trim();
    if (!q) return;
    search.query = q;
    runSearch(1);
  });
  $('more').addEventListener('click', () => runSearch(search.page + 1));

  function renderResults() {
    const owned = new Set(state.books.map((b) => b.id));
    $('results').innerHTML = search.items.map((b, i) => {
      const has = owned.has(b.id);
      const sub = [b.authors.join(', '), b.publisher, b.year].filter(Boolean).join(' · ');
      return `<li class="result">
        ${thumbHTML(b)}
        <div class="meta"><div class="title">${esc(b.title)}</div><div class="sub">${esc(sub)}</div></div>
        <button type="button" class="add-btn" data-i="${i}" ${has ? 'disabled' : ''}>${has ? '담음' : `${state.addMonth}월에 담기`}</button>
      </li>`;
    }).join('');
    $('more').hidden = search.isEnd || !search.items.length;
  }

  $('results').addEventListener('click', (e) => {
    const btn = e.target.closest('.add-btn');
    if (!btn || btn.disabled) return;
    const b = search.items[+btn.dataset.i];
    if (state.books.some((x) => x.id === b.id)) return;
    state.books.push({ ...b, month: state.addMonth, fav: false, addedAt: Date.now() });
    save();
    renderResults();
    renderShelf();
    toast(`『${b.title}』을(를) ${state.addMonth}월에 담았어요`);
  });

  // ───────── shelf ─────────
  const sortedBooks = () => state.books.slice().sort((a, b) => a.month - b.month || a.addedAt - b.addedAt);

  function renderShelf() {
    const n = state.books.length;
    $('shelfCount').textContent = n ? `${n}권` : '';
    const btn = $('makeBtn');
    btn.disabled = !n;
    btn.textContent = n ? `리캡 만들기 (${n}권)` : '책을 담아 주세요';

    if (!n) {
      $('shelf').innerHTML = '<div class="empty">아직 담은 책이 없어요.<br>위에서 책을 검색해 담아 보세요.</div>';
      return;
    }
    const byMonth = {};
    sortedBooks().forEach((b) => (byMonth[b.month] ||= []).push(b));
    const monthOpts = (sel) => Array.from({ length: 12 }, (_, i) =>
      `<option value="${i + 1}" ${i + 1 === sel ? 'selected' : ''}>${i + 1}월</option>`).join('');

    $('shelf').innerHTML = Object.keys(byMonth).map((m) => `
      <div class="month-group">
        <h3>${MONTHS_EN[m - 1]} · ${m}월 ${byMonth[m].length}권</h3>
        ${byMonth[m].map((b) => `
          <div class="shelf-item" data-id="${esc(b.id)}">
            ${thumbHTML(b)}
            <div class="meta">
              <div class="title">${esc(b.title)}</div>
              <div class="sub-row">
                <button type="button" class="origin-tag" data-act="origin" data-origin="${b.origin || ''}"
                  aria-label="국내/해외 작가 바꾸기, 지금: ${ORIGIN_LABEL[b.origin || '']}">${ORIGIN_LABEL[b.origin || '']}</button>
                <span class="sub">${esc(b.authors.join(', '))}</span>
              </div>
            </div>
            <div class="shelf-ctrl">
              <select aria-label="읽은 달" data-act="month">${monthOpts(b.month)}</select>
              <button type="button" class="icon-btn star" data-act="fav" aria-pressed="${b.fav}" aria-label="올해의 책">${b.fav ? '★' : '☆'}</button>
              <button type="button" class="icon-btn" data-act="del" aria-label="책장에서 빼기">✕</button>
            </div>
          </div>`).join('')}
      </div>`).join('');
  }

  function findBook(el) {
    const id = el.closest('.shelf-item')?.dataset.id;
    return state.books.find((b) => b.id === id);
  }

  $('shelf').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const b = findBook(btn);
    if (!b) return;
    if (btn.dataset.act === 'fav') {
      if (!b.fav && state.books.filter((x) => x.fav).length >= MAX_FAV) {
        toast(`올해의 책은 최대 ${MAX_FAV}권까지 고를 수 있어요`);
        return;
      }
      b.fav = !b.fav;
      if (b.fav) b.favAt = Date.now();
    } else if (btn.dataset.act === 'origin') {
      b.origin = ORIGIN_NEXT[b.origin || ''];
    } else if (btn.dataset.act === 'del') {
      state.books = state.books.filter((x) => x !== b);
      toast(`『${b.title}』을(를) 뺐어요`);
      renderResults();
    }
    save();
    renderShelf();
  });

  $('shelf').addEventListener('change', (e) => {
    if (e.target.dataset.act !== 'month') return;
    const b = findBook(e.target);
    if (!b) return;
    b.month = +e.target.value;
    save();
    renderShelf();
  });

  // ───────── recap card ─────────
  const BOOK_SVG = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 10c6-2 12-2 18 2v28c-6-4-12-4-18-2z" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"/><path d="M42 10c-6-2-12-2-18 2v28c6-4 12-4 18-2z" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"/></svg>`;

  function favorites() {
    return state.books.filter((b) => b.fav).sort((a, b) => (a.favAt || 0) - (b.favAt || 0));
  }

  function stats() {
    const books = sortedBooks();
    const perMonth = Array(12).fill(0);
    books.forEach((b) => perMonth[b.month - 1]++);
    const peak = Math.max(...perMonth);
    const peakMonths = perMonth.map((c, i) => (c === peak ? i + 1 : 0)).filter(Boolean);

    const authorCount = {};
    books.forEach((b) => b.authors.forEach((a) => { authorCount[a] = (authorCount[a] || 0) + 1; }));
    const topAuthor = Object.entries(authorCount).sort((a, b) => b[1] - a[1])[0];

    const activeMonths = perMonth.filter(Boolean).length;
    return { books, perMonth, peak, peakMonths, topAuthor, activeMonths };
  }

  function buildCard() {
    const s = stats();
    const n = s.books.length;
    const favs = favorites();
    const feature = favs[0] || s.books[n - 1];
    const nick = state.nick.trim();

    // 월별 막대: 가장 많은 달이 150px 안에 들어가도록 타일 높이 계산
    const STACK = 150, GAP = 2;
    const tileH = Math.max(3, Math.min(34, Math.floor((STACK - GAP * (s.peak - 1)) / Math.max(1, s.peak))));
    const byMonth = Array.from({ length: 12 }, () => []);
    s.books.forEach((b) => byMonth[b.month - 1].push(b));
    const bars = byMonth.map((list, i) => `
      <div class="bar-col">
        <div class="bar-stack">${list.map((b) => `<div class="tile bgcover" style="height:${tileH}px;${coverStyle(b, 80)}"></div>`).join('')}</div>
        <div class="bar-n">${list.length || ''}</div>
        <div class="bar-m">${MONTHS_EN[i]}</div>
      </div>`).join('');

    const favHTML = favs.length ? `
      <div class="sec-title">올해의 책</div>
      <div class="favs">${favs.map((b, i) => `
        <div class="fav">
          <div class="bgcover" style="${coverStyle(b, 240)}"></div>
          <div class="fav-rank">BEST ${String(i + 1).padStart(2, '0')}</div>
          <div class="fav-t">${esc(b.title)}</div>
          <div class="fav-a">${esc(b.authors.join(', '))}</div>
        </div>`).join('')}
      </div>` : '';

    const first = s.books[0], last = s.books[n - 1];
    const peakLabel = s.peakMonths.length > 3
      ? `${s.peak}권씩 ${s.peakMonths.length}개월`
      : `${s.peakMonths.map((m) => `${m}월`).join(', ')}`;

    return `
      <div class="card" id="captureTarget">
        <div class="card-top">
          ${BOOK_SVG}
          <div class="card-brand">READING RECAP<small>${YEAR} · BOOK YEAR IN REVIEW</small></div>
        </div>
        <div class="card-hero">
          <div>
            <div class="lbl">TOTAL BOOKS</div>
            <div class="big">${n}<span>권</span></div>
            <div class="who">${nick ? `${esc(nick)}의 ${YEAR}년 책장` : `${YEAR}.01 — ${YEAR}.12`}</div>
          </div>
          <div class="feature bgcover" style="${coverStyle(feature, 320)}"></div>
        </div>

        <div class="sec-title">월별 독서</div>
        <div class="bars">${bars}</div>

        ${favHTML}

        <div class="stats">
          <div class="stat"><div class="lbl">가장 많이 읽은 달</div><div class="stat-v">${peakLabel}</div><div class="stat-s">${s.peak}권</div></div>
          <div class="stat"><div class="lbl">독서한 달</div><div class="stat-v">${s.activeMonths} / 12개월</div><div class="stat-s">월평균 ${(n / 12).toFixed(1)}권</div></div>
          <div class="stat"><div class="lbl">첫 책</div><div class="stat-v">${esc(first.title)}</div><div class="stat-s">${first.month}월 · ${esc(first.authors.join(', '))}</div></div>
          <div class="stat"><div class="lbl">마지막 책</div><div class="stat-v">${esc(last.title)}</div><div class="stat-s">${last.month}월 · ${esc(last.authors.join(', '))}</div></div>
          ${s.topAuthor && s.topAuthor[1] > 1
            ? `<div class="stat wide"><div class="lbl">가장 자주 만난 작가</div><div class="stat-v">${esc(s.topAuthor[0])}</div><div class="stat-s">${s.topAuthor[1]}권</div></div>`
            : ''}
        </div>
        <div class="card-foot"><span>#${YEAR}독서결산</span><span>READING RECAP ${YEAR}</span></div>
      </div>`;
  }

  // ───────── reading pattern ─────────
  function authorRanking(books) {
    const map = new Map();
    books.forEach((b, i) => b.authors.forEach((name) => {
      const e = map.get(name) || { name, books: [], first: i };
      e.books.push(b);
      map.set(name, e);
    }));
    return [...map.values()].sort((x, y) => y.books.length - x.books.length || x.first - y.first);
  }

  function originCounts(books) {
    const c = { domestic: 0, foreign: 0, unknown: 0 };
    books.forEach((b) => { c[b.origin === 'domestic' || b.origin === 'foreign' ? b.origin : 'unknown']++; });
    return c;
  }

  function buildPattern() {
    const books = sortedBooks();
    const oc = originCounts(books);
    const known = oc.domestic + oc.foreign;
    const pct = (n) => (known ? Math.round((n / known) * 100) : 0);
    const dPct = pct(oc.domestic);
    const fPct = known ? 100 - dPct : 0;

    const ranking = authorRanking(books);
    const top = ranking.slice(0, 5);
    const maxCount = top.length ? top[0].books.length : 1;
    const topOf = (origin) => authorRanking(books.filter((b) => b.origin === origin))[0];
    const topD = topOf('domestic');
    const topF = topOf('foreign');
    const nick = state.nick.trim();

    const originHTML = known ? `
      <div class="split">
        <div><div class="lbl">DOMESTIC</div><div class="split-n dom">${dPct}<span>%</span></div><div class="stat-s">국내 작가 ${oc.domestic}권</div></div>
        <div class="right"><div class="lbl">FOREIGN</div><div class="split-n for">${fPct}<span>%</span></div><div class="stat-s">해외 작가 ${oc.foreign}권</div></div>
      </div>
      <div class="split-bar">
        ${oc.domestic ? `<div class="d" style="flex:${oc.domestic}"></div>` : ''}
        ${oc.foreign ? `<div class="f" style="flex:${oc.foreign}"></div>` : ''}
      </div>
      ${oc.unknown ? `<div class="note">미분류 ${oc.unknown}권은 비율에서 뺐어요</div>` : ''}`
      : '<div class="note">국내·해외가 표시된 책이 없어요. 책장에서 태그를 눌러 표시해 주세요.</div>';

    const rankHTML = top.map((a, i) => `
      <div class="rank">
        <div class="rank-n">${i + 1}</div>
        <div class="rank-mid">
          <div class="rank-name">${esc(a.name)}</div>
          <div class="rank-bar"><i style="width:${Math.max(8, (a.books.length / maxCount) * 100)}%"></i></div>
        </div>
        <div class="rank-right">
          ${a.books.slice(0, 3).map((b) => `<div class="mini bgcover" style="${coverStyle(b, 80)}"></div>`).join('')}
          <span class="rank-c">${a.books.length}권</span>
        </div>
      </div>`).join('');

    return `
      <div class="card" id="captureTarget">
        <div class="card-top">
          ${BOOK_SVG}
          <div class="card-brand">READING PATTERN<small>${YEAR} · ${nick ? `${esc(nick)}의 독서 패턴` : 'WHO I READ'}</small></div>
        </div>

        <div class="sec-title">국내 작가 vs 해외 작가</div>
        ${originHTML}

        <div class="sec-title">많이 읽은 작가 TOP ${top.length}</div>
        <div class="ranks">${rankHTML}</div>

        <div class="stats">
          <div class="stat"><div class="lbl">만난 작가</div><div class="stat-v">${ranking.length}명</div><div class="stat-s">작가당 ${(books.length / Math.max(1, ranking.length)).toFixed(1)}권</div></div>
          <div class="stat"><div class="lbl">2권 이상 읽은 작가</div><div class="stat-v">${ranking.filter((a) => a.books.length > 1).length}명</div><div class="stat-s">${books.length}권 중</div></div>
          <div class="stat"><div class="lbl">국내 작가 1위</div><div class="stat-v">${topD ? esc(topD.name) : '—'}</div><div class="stat-s">${topD ? `${topD.books.length}권` : '&nbsp;'}</div></div>
          <div class="stat"><div class="lbl">해외 작가 1위</div><div class="stat-v">${topF ? esc(topF.name) : '—'}</div><div class="stat-s">${topF ? `${topF.books.length}권` : '&nbsp;'}</div></div>
        </div>
        <div class="card-foot"><span>#${YEAR}독서결산</span><span>READING RECAP ${YEAR}</span></div>
      </div>`;
  }

  // ───────── receipt ─────────
  const won = (n) => `₩${n.toLocaleString('ko-KR')}`;

  function barcodeHTML(seed) {
    let h = hue(seed) + 7;
    let out = '';
    for (let i = 0; i < 46; i++) {
      h = (h * 1103515245 + 12345) & 0x7fffffff;
      out += `<i style="width:${1 + (h % 3)}px"></i><b style="width:${1 + ((h >> 3) % 2)}px"></b>`;
    }
    return out;
  }

  function buildReceipt() {
    const s = stats();
    const books = s.books;
    const priced = books.filter((b) => b.price > 0);
    const total = priced.reduce((sum, b) => sum + b.price, 0);
    const favs = favorites();
    const nick = state.nick.trim();
    const memo = state.memo.trim();
    const now = new Date();
    const stamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

    return `
      <div class="receipt" id="captureTarget">
        <div class="rc-center">
          <p class="rc-title">READING RECEIPT</p>
          <div class="rc-sub">${YEAR} BOOK YEAR IN REVIEW</div>
          <div class="rc-sub">${nick ? `CUSTOMER: ${esc(nick)}` : ''}${nick ? ' · ' : ''}${stamp}</div>
        </div>
        <hr class="rc-rule">
        <div class="rc-head"><span>NO</span><span>ITEM</span><span>PRICE</span></div>
        ${books.map((b, i) => `
          <div class="rc-line">
            <span>${String(i + 1).padStart(2, '0')}</span>
            <span><div class="rc-t">${esc(b.title)}</div><div class="rc-a">${esc(b.authors.join(', '))} · ${b.month}월</div></span>
            <span class="rc-p">${b.price ? won(b.price) : '-'}</span>
          </div>`).join('')}
        <hr class="rc-rule">
        <div class="rc-sum"><span>ITEMS</span><span>${books.length}권</span></div>
        <div class="rc-sum"><span>MONTHS</span><span>${s.activeMonths}/12</span></div>
        ${(() => { const oc = originCounts(books); return oc.domestic + oc.foreign
          ? `<div class="rc-sum"><span>DOMESTIC / FOREIGN</span><span>${oc.domestic} / ${oc.foreign}</span></div>` : ''; })()}
        <div class="rc-sum"><span>AUTHORS</span><span>${authorRanking(books).length}명</span></div>
        <div class="rc-sum total"><span>TOTAL</span><span>${won(total)}</span></div>
        ${priced.length < books.length ? `<div class="rc-sum" style="font-size:10px;color:#6e665b"><span>* 정가 정보가 없는 책 ${books.length - priced.length}권 제외</span><span></span></div>` : ''}
        ${favs.length ? `<hr class="rc-rule"><div class="rc-sum" style="margin-bottom:4px"><span>BEST OF ${YEAR}</span><span></span></div>
          <div class="rc-best">${favs.map((b) => `★ ${esc(b.title)}`).join('<br>')}</div>` : ''}
        ${memo ? `<hr class="rc-rule"><div class="rc-memo">${esc(memo)}</div>` : ''}
        <div class="barcode">${barcodeHTML(books.map((b) => b.id).join())}</div>
        <div class="rc-center rc-sub">THANK YOU FOR READING</div>
      </div>`;
  }

  // ───────── result view ─────────
  let currentTab = 'card';

  function showResult() {
    $('cardWrap').innerHTML = buildCard();
    $('patternWrap').innerHTML = buildPattern();
    $('receiptWrap').innerHTML = buildReceipt();
    selectTab(currentTab);
    $('edit').hidden = true;
    $('result').hidden = false;
    window.scrollTo(0, 0);
  }

  function selectTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    ['card', 'pattern', 'receipt'].forEach((t) => { $(`${t}Wrap`).hidden = t !== tab; });
  }

  document.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b) selectTab(b.dataset.tab);
  });
  $('makeBtn').addEventListener('click', showResult);
  $('backBtn').addEventListener('click', () => {
    $('result').hidden = true;
    $('edit').hidden = false;
    window.scrollTo(0, 0);
  });

  // ───────── image save ─────────
  $('saveBtn').addEventListener('click', async () => {
    const panel = $(`${currentTab}Wrap`);
    const target = panel.querySelector('#captureTarget');
    if (!target || typeof html2canvas !== 'function') { toast('이미지를 만들 수 없어요'); return; }
    const btn = $('saveBtn');
    btn.disabled = true;
    btn.textContent = '이미지 만드는 중…';
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const canvas = await html2canvas(target, {
        scale: 3,
        useCORS: true,
        backgroundColor: getComputedStyle(target).backgroundColor,
        logging: false,
      });
      const url = canvas.toDataURL('image/png');
      $('modalImg').src = url;
      $('dlLink').href = url;
      $('dlLink').download = `reading-recap-${YEAR}-${currentTab}.png`;
      $('modal').hidden = false;
    } catch (err) {
      console.error(err);
      toast('이미지 저장 중 문제가 생겼어요');
    } finally {
      btn.disabled = false;
      btn.textContent = '이미지 저장';
    }
  });
  $('closeModal').addEventListener('click', () => { $('modal').hidden = true; });
  $('modal').addEventListener('click', (e) => { if (e.target.id === 'modal') $('modal').hidden = true; });

  // ───────── init ─────────
  renderMonthChips();
  renderShelf();
})();

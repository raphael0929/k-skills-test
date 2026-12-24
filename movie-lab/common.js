// 첫 화면(app.js)과 상세 페이지(movie.js)가 함께 쓰는 부분입니다.
const $ = (id) => document.getElementById(id);
const img = (p, size) => `https://image.tmdb.org/t/p/${size}${p}`;

// 텍스트는 항상 textContent로 넣어 안전하게 표시합니다.
function h(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids.filter((k) => k != null));
  return el;
}

const runtime = (m) => {
  if (!m) return '미정';
  const hour = Math.floor(m / 60), min = m % 60;
  return [hour && `${hour}시간`, min && `${min}분`].filter(Boolean).join(' ');
};
const money = (n) => {
  if (!n) return '미공개';
  if (n >= 1e8) return `${(n / 1e8).toFixed(1).replace('.0', '')}억 달러`;
  if (n >= 1e4) return `${Math.round(n / 1e4).toLocaleString()}만 달러`;
  return `${n.toLocaleString()}달러`;
};
const rating = (m) => (m.votes ? `★ ${m.rating.toFixed(1)}` : '평가 전');
const date = (d) => (d ? d.replaceAll('-', '. ') : '개봉일 미정');

function stats(m) {
  const rows = [['평점', rating(m)], ['상영시간', runtime(m.runtime)], ['제작비', money(m.budget)], ['수익', money(m.revenue)]];
  return h('dl', { className: 'stats' }, ...rows.map(([k, v]) =>
    h('div', {}, h('dt', { textContent: k }), h('dd', { textContent: v }))));
}

function poster(m, size = 'w342') {
  return m.poster
    ? h('img', { src: img(m.poster, size), alt: '', loading: 'lazy', width: 342, height: 513 })
    : h('span', { className: 'noposter', textContent: m.title });
}

function posterButton(m) {
  const b = h('button', { className: 'poster', onclick: () => openMovie(m.id) }, poster(m));
  b.setAttribute('aria-label', `${m.title} 자세히 보기`);
  return b;
}

function trailerButton(m, onclick) {
  const b = h('button', { className: 'play', textContent: '▶ 예고편', onclick });
  b.setAttribute('aria-label', `${m.title} 예고편 재생`);
  return b;
}

function theaterButton(m) {
  const b = h('button', { className: 'play', textContent: '상영관', onclick: () => openMovie(m.id, 'theaters') });
  b.setAttribute('aria-label', `${m.title} 상영관 찾기`);
  return b;
}

function player(m) {
  const frame = h('iframe', {
    className: 'player', title: `${m.title} 예고편`,
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    referrerPolicy: 'strict-origin-when-cross-origin',
    src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(m.trailer)}?autoplay=1&rel=0&hl=ko&cc_lang_pref=ko`,
  });
  return frame;
}

async function api(url) {
  let res;
  try { res = await fetch(url); } catch { throw new Error('서버에 연결할 수 없습니다. 터미널에서 서버가 켜져 있는지 확인하세요.'); }
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  return body;
}

function failure(e, retry) {
  return h('div', { className: 'error' }, h('p', { textContent: e.message }),
    h('button', { className: 'btn', textContent: '다시 시도', onclick: retry }));
}

const castList = (m) => (m.cast.length ? h('ul', { className: 'cast' }, ...m.cast.map((c) => h('li', {},
  c.photo ? h('img', { src: img(c.photo, 'w185'), alt: '', loading: 'lazy' }) : h('span', { className: 'face', textContent: c.name[0] }),
  h('div', {}, h('strong', { textContent: c.name }), h('span', { textContent: c.role }))))) : h('p', { textContent: '정보 없음' }));

/* 상영관 찾기 */
const REGIONS = [['0105001', '서울'], ['0105002', '경기'], ['0105015', '인천'], ['0105003', '강원'], ['0105004', '충북'], ['0105005', '충남'],
  ['0105013', '대전'], ['0105017', '세종'], ['0105006', '경북'], ['0105007', '경남'], ['0105011', '부산'], ['0105012', '대구'], ['0105014', '울산'],
  ['0105008', '전북'], ['0105009', '전남'], ['0105016', '광주'], ['0105010', '제주']];
// 한국 시간 기준 날짜(YYYY-MM-DD)와 시각(HHMM)
const seoulDay = (offset = 0) => new Date(Date.now() + offset * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
const seoulTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }).replace(':', '');

function theaterFinder(m) {
  const option = (value, textContent) => h('option', { value, textContent });
  const select = (label, ...options) => {
    const el = h('select', {}, ...options);
    el.setAttribute('aria-label', label);
    return el;
  };
  const wide = select('시·도', option('', '시·도 선택'), ...REGIONS.map(([c, n]) => option(c, n)));
  const area = select('시·군·구', option('', '시·군·구 선택'));
  const days = Array.from({ length: 7 }, (_, i) => seoulDay(i));
  const day = select('날짜', ...days.map((d, i) => option(d.replaceAll('-', ''),
    (i === 0 ? '오늘 ' : '') + new Date(d + 'T00:00:00Z').toLocaleDateString('ko-KR', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'short' }))));
  if (days.includes(m.date)) day.value = m.date.replaceAll('-', '');
  const out = h('div', { className: 'theaters' });
  out.setAttribute('aria-live', 'polite');
  const say = (text) => out.replaceChildren(h('p', { className: 'note', textContent: text }));
  let turn = 0;

  async function loadDistricts(saved) {
    const mine = ++turn;
    area.replaceChildren(option('', '시·군·구 선택'));
    area.disabled = true;
    if (!wide.value) return say('지역을 고르면 이 영화를 상영하는 극장과 시간을 보여줍니다.');
    say('지역을 불러오는 중');
    try {
      const list = await api(`/api/districts/${wide.value}`);
      if (mine !== turn) return;
      area.append(...list.map((a) => option(a.code, a.name)));
      area.disabled = false;
      if (saved && list.some((a) => a.code === saved)) area.value = saved;
      else if (list.length === 1) area.value = list[0].code;
      search();
    } catch (e) { if (mine === turn) out.replaceChildren(failure(e, () => loadDistricts(saved))); }
  }

  async function search() {
    const mine = ++turn;
    if (!area.value) return say('시·군·구를 고르세요.');
    try { localStorage.setItem('area', JSON.stringify([wide.value, area.value])); } catch { /* 저장 못 해도 검색은 됩니다 */ }
    say('상영관을 찾는 중');
    try {
      const r = await api(`/api/showtimes/${m.id}?wide=${wide.value}&area=${area.value}&date=${day.value}`);
      if (mine !== turn) return;
      showTheaters(r);
    } catch (e) { if (mine === turn) out.replaceChildren(failure(e, search)); }
  }

  function showTheaters(r) {
    // 오늘은 이미 시작한 회차를 뺍니다.
    const now = day.value === seoulDay().replaceAll('-', '') ? seoulTime() : '';
    const theaters = r.theaters.map((t) => ({ ...t, screens: t.screens
      .map((s) => ({ ...s, times: s.times.filter((x) => x >= now) })).filter((s) => s.times.length) }))
      .filter((t) => t.screens.length);
    const place = area.selectedOptions[0].textContent;
    const missed = r.failed ? ` 극장 ${r.failed}곳은 시간표를 받지 못했습니다.` : '';
    if (!theaters.length) {
      return say((!r.total ? `${place}에는 등록된 극장이 없습니다. 가까운 다른 지역을 골라보세요.`
        : r.theaters.length ? '오늘 남은 상영이 없습니다. 다른 날짜를 골라보세요.'
        : m.date > days[6] ? `아직 상영 시간표가 나오지 않았습니다. 개봉일은 ${date(m.date)}입니다.`
        : `이 날짜에 ${place}에서 등록된 상영이 없습니다. 다른 날짜나 지역을 골라보세요.`) + missed);
    }
    out.replaceChildren(
      h('p', { className: 'note', textContent: `${place} 극장 ${r.total}곳 중 ${theaters.length}곳에서 상영합니다.${missed}` }),
      h('ul', {}, ...theaters.map((t) => h('li', { className: 'theater' },
        h('div', { className: 'theaterhead' }, h('strong', { textContent: t.name }),
          /^https?:\/\//.test(t.url) ? h('a', { href: t.url, target: '_blank', rel: 'noopener', textContent: '극장 홈페이지' }) : null),
        ...t.screens.map((s) => h('div', { className: 'showing' },
          h('span', { textContent: s.format ? `${s.screen} (${s.format})` : s.screen }),
          h('span', { className: 'times', textContent: s.times.map((x) => `${x.slice(0, 2)}:${x.slice(2)}`).join('  ') })))))),
      h('p', { className: 'note', textContent: '자정을 넘긴 상영은 24:25처럼 표시합니다. 시간표는 바뀔 수 있으니 예매 전에 극장에서 확인하세요.' }));
  }

  wide.onchange = () => loadDistricts();
  area.onchange = search;
  day.onchange = search;
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem('area')) ?? []; } catch { /* 처음 방문 */ }
  if (REGIONS.some(([c]) => c === saved[0])) wide.value = saved[0];
  loadDistricts(saved[1]);
  return h('section', { id: 'theaters' }, h('h3', { textContent: '상영관 찾기' }), h('div', { className: 'pickers' }, wide, area, day), out);
}

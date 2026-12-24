const SHELVES = [
  ['trending', '실시간 트렌드'],
  ['now', '현재 상영작'],
  ['upcoming', '개봉 예정작'],
  ['popular', '인기 영화'],
  ['top', '높은 평점'],
];

/* 화면 아래 메뉴: 지금 보고 있는 구역을 표시합니다. */
const dockSeen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) {
    $('nav').querySelectorAll('a').forEach((a) => {
      const on = a.hash === '#' + e.target.id;
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      if (on) $('nav').scrollTo({ left: a.offsetLeft - $('nav').clientWidth / 2 + a.offsetWidth / 2, behavior: 'smooth' });
    });
  }
}, { rootMargin: '-45% 0px -50% 0px' });
function dockLink(id, label, before) {
  const link = h('a', { href: `#${id}`, textContent: label });
  before ? before.before(link) : $('nav').append(link);
  queueMicrotask(() => $(id) && dockSeen.observe($(id)));
}
dockLink('stage', '처음');

/* 첫 화면 */
let picks = [], pick = 0;
function showPick() {
  const m = picks[pick];
  const layer = h('img', { src: img(m.backdrop, 'w1280'), alt: '' });
  layer.onload = () => {
    if (picks[pick] !== m) return;
    $('screen').querySelectorAll('img').forEach((old) => old.remove());
    $('screen').prepend(layer);
    $('spill').style.backgroundImage = `url(${img(m.backdrop, 'w300')})`;
  };
  const first = m.overview.match(/^.+?[.!?…]+(?=\s|$)/)?.[0] ?? m.overview;
  $('subtitle').textContent = first.length > 90 ? first.slice(0, 88).trimEnd() + '…' : first;
  $('heroTitle').textContent = m.title;
  $('heroMeta').textContent = `${rating(m)}, ${runtime(m.runtime)}, ${date(m.date)} 개봉`;
  $('heroOpen').onclick = () => openMovie(m.id);
}
$('heroNext').onclick = () => { pick = (pick + 1) % picks.length; showPick(); };

/* 목록 */
async function loadShelf(name, row) {
  row.setAttribute('aria-busy', 'true');
  row.replaceChildren(...Array.from({ length: 8 }, () => h('li', { className: 'card blank' }, h('span', { className: 'poster' }))));
  try {
    const movies = await api(`/api/list/${name}`);
    row.replaceChildren(...movies.map((m) => h('li', { className: 'card' },
      posterButton(m),
      name !== 'now' && name !== 'upcoming' ? null : h('div', { className: 'cardbuttons' },
        m.trailer ? trailerButton(m, () => openMovie(m.id, 'trailer')) : h('p', { className: 'play none', textContent: '예고편 없음' }),
        theaterButton(m)),
      h('h3', { textContent: m.title }),
      h('p', { className: 'date', textContent: name === 'upcoming' ? `${date(m.date)} 개봉` : date(m.date) }),
      stats(m))));
    if (!movies.length) row.replaceChildren(h('li', { textContent: '지금은 표시할 영화가 없습니다.' }));
    if (name === 'trending') {
      picks = movies.filter((m) => m.backdrop && m.overview);
      if (picks.length) { pick = 0; showPick(); $('heroActions').hidden = false; }
    }
  } catch (e) {
    row.replaceChildren(h('li', {}, failure(e, () => loadShelf(name, row))));
    if (name === 'trending') $('heroTitle').textContent = '추천 영화를 불러오지 못했습니다';
  }
  row.removeAttribute('aria-busy');
}

for (const [name, label] of SHELVES) {
  dockLink(name, label);
  const row = h('ul', { className: 'row' });
  const move = (dir) => row.scrollBy({ left: dir * row.clientWidth * 0.8 });
  const arrow = (text, dir, aria) => {
    const b = h('button', { className: 'arrow', textContent: text, onclick: () => move(dir) });
    b.setAttribute('aria-label', `${label} ${aria}`);
    return b;
  };
  $('shelves').append(h('section', { id: name, className: 'shelf' },
    h('div', { className: 'shelfhead' }, h('h2', { textContent: label }),
      h('div', { className: 'arrows' }, arrow('‹', -1, '이전'), arrow('›', 1, '다음'))),
    row));
  loadShelf(name, row);
}

/* 상세 창 */
const dialog = $('dialog');
let request = 0;
// view: 'trailer'면 예고편을 바로 재생하고, 'theaters'면 상영관 찾기로 이동합니다.
async function openMovie(id, view) {
  const mine = ++request;
  $('detail').classList.remove('playing');
  $('detail').replaceChildren(h('p', { className: 'loading', id: 'dTitle', textContent: '영화 정보를 불러오는 중' }));
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  try {
    const m = await api(`/api/movie/${id}`);
    if (mine !== request) return;
    const still = h('div', { className: 'still' });
    if (m.backdrop) still.style.backgroundImage = `url(${img(m.backdrop, 'w1280')})`;
    const startTrailer = () => {
      still.replaceWith(player(m));
      $('detail').classList.add('playing');
      dialog.scrollTop = 0;
    };
    if (m.trailer) still.append(trailerButton(m, startTrailer));
    const sub = [m.originalTitle !== m.title && m.originalTitle, date(m.date), m.genres.join(', ')].filter(Boolean).join(' / ');
    $('detail').replaceChildren(still, h('div', { className: 'body' },
      h('div', { className: 'side' }, poster(m, 'w500')),
      h('div', { className: 'info' },
        h('h2', { id: 'dTitle', textContent: m.title }),
        h('p', { className: 'sub', textContent: sub }),
        stats(m),
        h('a', { className: 'btn main pagelink', href: `/movie/${m.id}`, textContent: '상세 페이지에서 예매하기' }),
        h('h3', { textContent: '줄거리' }),
        h('p', { className: 'plot', textContent: m.overview || '아직 등록된 줄거리가 없습니다.' }),
        theaterFinder(m),
        h('h3', { textContent: '감독' }),
        h('p', { textContent: m.directors.join(', ') || '정보 없음' }),
        h('h3', { textContent: '배우' }),
        castList(m),
        m.similar.length ? h('h3', { textContent: '이 영화를 좋아한다면' }) : null,
        m.similar.length ? h('div', { className: 'similar' }, ...m.similar.map(posterButton)) : null)));
    if (view === 'trailer' && m.trailer) startTrailer();
    if (view === 'theaters') {
      $('theaters').scrollIntoView();
      $('theaters').querySelector('select').focus({ preventScroll: true });
    }
  } catch (e) {
    if (mine === request) $('detail').replaceChildren(failure(e, () => openMovie(id, view)));
  }
}
$('close').onclick = () => dialog.close();
dialog.onclick = (e) => { if (e.target === dialog) dialog.close(); };
// 창을 닫으면 내용을 비워 영상 소리도 함께 멈춥니다.
dialog.onclose = () => { request++; $('detail').replaceChildren(); };

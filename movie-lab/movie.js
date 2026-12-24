// 영화 상세 페이지 (/movie/영화번호)
const movieId = location.pathname.split('/').pop();
function openMovie(id) { location.href = `/movie/${id}`; }

// 극장 예매 사이트. 영화별 주소는 공개되어 있지 않아 예매 첫 화면으로 연결합니다.
const SITES = [
  ['CGV', 'https://cgv.co.kr/cnm/movieBook'],
  ['롯데시네마', 'https://www.lottecinema.co.kr/NLCHS/Ticketing'],
  ['메가박스', 'https://www.megabox.co.kr/booking'],
];
const outside = (className, href, ...kids) => h('a', { className, href, target: '_blank', rel: 'noopener' }, ...kids);
const searchLink = (m, text) => outside('btn', `https://search.naver.com/search.naver?query=${encodeURIComponent(`영화 ${m.title} 예매`)}`, text);

function bookingCard(m, ticket) {
  const { showing, rank } = ticket;
  return h('aside', { id: 'book', className: 'bookcard paper' },
    h('h2', { textContent: showing ? '예매하기' : '극장 상영 정보' }),
    rank ? h('p', { className: 'bookrank' }, h('strong', { textContent: `${rank.rate.toFixed(1)}%` }),
      h('span', { textContent: `예매율 ${rank.place}위, ${rank.booked.toLocaleString()}명 예매` })) : null,
    showing ? h('div', { className: 'sites' }, ...SITES.map(([name, url]) =>
      outside('btn main', url, h('span', { textContent: `${name}에서 예매` }), h('span', { textContent: '↗' })))) : null,
    h('p', { className: 'note', textContent: showing ? '새 창에서 극장의 예매 화면이 열립니다. 거기서 이 영화를 골라주세요.'
      : '현재 상영작과 개봉 예정작 목록에 없는 영화입니다. 재상영 중인지 검색해 볼 수 있습니다.' }),
    searchLink(m, '네이버에서 이 영화 예매 찾기'));
}

async function show() {
  const page = $('page');
  try {
    const [m, ticket] = await Promise.all([api(`/api/movie/${movieId}`), api(`/api/ticket/${movieId}`).catch(() => ({ showing: true, rank: null }))]);
    document.title = `${m.title} | 무비랩`;
    const still = h('div', { className: 'moviestill' });
    still.setAttribute('aria-hidden', 'true');
    if (m.backdrop) still.style.backgroundImage = `url(${img(m.backdrop, 'w1280')})`;
    const trailer = m.trailer ? h('div', { className: 'trailerbox' }) : null;
    if (trailer) {
      if (m.backdrop) trailer.style.backgroundImage = `url(${img(m.backdrop, 'w1280')})`;
      trailer.append(trailerButton(m, () => trailer.replaceChildren(player(m))));
    }
    page.replaceChildren(
      h('section', { className: 'moviehero' }, still,
        h('div', { className: 'moviehead' },
          h('p', { className: 'mono', textContent: [date(m.date) + (m.date ? ' 개봉' : ''), m.runtime && runtime(m.runtime), m.genres.join(', ')].filter(Boolean).join(' / ') }),
          h('h1', { className: m.title.length > 16 ? 'long' : '', textContent: m.title }),
          m.originalTitle !== m.title ? h('p', { className: 'original', textContent: m.originalTitle }) : null),
        bookingCard(m, ticket)),
      h('div', { className: 'moviebody paper' },
        h('div', { className: 'print' }, poster(m, 'w500'), stats(m)),
        h('div', { className: 'info' },
          h('h2', { textContent: '줄거리' }),
          h('p', { className: 'plot', textContent: m.overview || '아직 등록된 줄거리가 없습니다.' }),
          trailer ? h('h2', { textContent: '예고편' }) : null, trailer,
          theaterFinder(m),
          h('h2', { textContent: '감독' }), h('p', { textContent: m.directors.join(', ') || '정보 없음' }),
          h('h2', { textContent: '배우' }), castList(m),
          m.similar.length ? h('h2', { textContent: '이 영화를 좋아한다면' }) : null,
          m.similar.length ? h('div', { className: 'similar' }, ...m.similar.map(posterButton)) : null)));
  } catch (e) {
    page.replaceChildren(h('div', { className: 'loading' }, failure(e, show)));
  }
}
show();

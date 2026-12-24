// 외부 패키지 없이 동작하는 서버. TMDB 키는 여기서만 쓰고 브라우저로 보내지 않습니다.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* 아래에서 안내 */ }
const TOKEN = process.env.TMDB_ACCESS_TOKEN;
const KEY = process.env.TMDB_API_KEY;
const PORT = Number(process.env.PORT) || 3000;
if (!TOKEN && !KEY) {
  console.error('.env 파일에 TMDB_ACCESS_TOKEN 또는 TMDB_API_KEY를 넣어주세요.');
  process.exit(1);
}

// 이 목록에 있는 파일만 공개합니다 (.env는 접근 불가).
const FILES = {
  '/': ['index.html', 'text/html'],
  '/index.html': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/common.js': ['common.js', 'text/javascript'],
  '/app.js': ['app.js', 'text/javascript'],
  '/room.js': ['room.js', 'text/javascript'],
  '/movie.js': ['movie.js', 'text/javascript'],
  '/banner.js': ['banner.js', 'text/javascript'],
  '/chart.js': ['chart.js', 'text/javascript'],
  '/booking.js': ['booking.js', 'text/javascript'],
  '/vendor/echarts.min.js': ['node_modules/echarts/dist/echarts.min.js', 'text/javascript'],
  '/vendor/echarts-gl.min.js': ['node_modules/echarts-gl/dist/echarts-gl.min.js', 'text/javascript'],
};
const LISTS = {
  trending: '/trending/movie/day',
  now: '/movie/now_playing',
  upcoming: '/movie/upcoming',
  popular: '/movie/popular',
  top: '/movie/top_rated',
};

const cache = new Map();
function tmdb(route, params = {}) {
  const url = new URL('https://api.themoviedb.org/3' + route);
  for (const [k, v] of Object.entries({ language: 'ko-KR', ...params })) url.searchParams.set(k, v);
  const id = url.href;
  const hit = cache.get(id);
  if (hit && hit.until > Date.now()) return hit.data;
  if (cache.size > 1000) cache.clear();
  if (!TOKEN) url.searchParams.set('api_key', KEY);
  const data = fetch(url, {
    headers: TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {},
    signal: AbortSignal.timeout(15000),
  }).then((r) => {
    if (!r.ok) throw Object.assign(new Error(`TMDB ${r.status}`), { status: r.status });
    return r.json();
  });
  cache.set(id, { data, until: Date.now() + 30 * 60 * 1000 });
  data.catch(() => cache.delete(id));
  return data;
}

const detail = (id) => tmdb(`/movie/${id}`, {
  append_to_response: 'credits,recommendations,videos,release_dates',
  include_video_language: 'ko,en,null',
});

// 한국어 영상을 먼저, 그다음 예고편 > 티저 > 클립 순으로 하나를 고릅니다.
function pickTrailer(videos) {
  const kinds = ['Trailer', 'Teaser', 'Clip'];
  const score = (v) => (v.iso_639_1 === 'ko' ? 0 : 10) + kinds.indexOf(v.type) * 2 + (v.official ? 0 : 1);
  return (videos?.results ?? [])
    .filter((v) => v.site === 'YouTube' && kinds.includes(v.type))
    .sort((a, b) => score(a) - score(b))[0]?.key ?? null;
}

const card = (m) => ({
  id: m.id, title: m.title, poster: m.poster_path, backdrop: m.backdrop_path,
  overview: m.overview, date: m.release_date, rating: m.vote_average, votes: m.vote_count,
  runtime: m.runtime, budget: m.budget, revenue: m.revenue,
  trailer: pickTrailer(m.videos),
});

async function getList(name) {
  const regional = name === 'now' || name === 'upcoming';
  const { results } = await tmdb(LISTS[name], regional ? { region: 'KR' } : {});
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  const movies = name === 'upcoming'
    ? results.filter((m) => m.release_date > today).sort((a, b) => a.release_date.localeCompare(b.release_date))
    : results;
  // 목록 API에는 상영시간·제작비·수익이 없어서 상세 정보를 합칩니다.
  return Promise.all(movies.map(async (m) => {
    const d = await detail(m.id).catch(() => ({}));
    // 한국 개봉일은 목록 쪽 값이 정확하므로 날짜는 목록 값을 유지합니다.
    return card({ ...d, ...m });
  }));
}

// 최근이나 앞으로의 한국 극장 개봉일(재개봉 포함)이 있으면 그 날짜를, 없으면 기본 개봉일을 씁니다.
function koreanDate(m) {
  const recent = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  const dates = (m.release_dates?.results.find((r) => r.iso_3166_1 === 'KR')?.release_dates ?? [])
    .filter((d) => d.type === 2 || d.type === 3).map((d) => d.release_date.slice(0, 10)).sort();
  return dates.find((d) => d >= recent) ?? m.release_date;
}

async function getMovie(id) {
  const m = await detail(id);
  let overview = m.overview;
  if (!overview) overview = (await tmdb(`/movie/${id}`, { language: 'en-US' }).catch(() => ({}))).overview;
  return {
    ...card(m), date: koreanDate(m), overview,
    originalTitle: m.original_title,
    genres: m.genres.map((g) => g.name),
    directors: m.credits.crew.filter((c) => c.job === 'Director').map((c) => c.name),
    cast: m.credits.cast.slice(0, 12).map((c) => ({ name: c.name, role: c.character, photo: c.profile_path })),
    similar: m.recommendations.results.filter((r) => r.poster_path).slice(0, 6)
      .map((r) => ({ id: r.id, title: r.title, poster: r.poster_path })),
  };
}

/* 상영관: 영화진흥위원회 KOBIS 상영스케줄 (오늘부터 7일치) */
const kobisCache = new Map();
function kobis(page, form) {
  const id = page + JSON.stringify(form);
  const hit = kobisCache.get(id);
  if (hit && hit.until > Date.now()) return hit.data;
  if (kobisCache.size > 1000) kobisCache.clear();
  const data = fetch('https://www.kobis.or.kr/kobis/business/mast/thea/' + page, {
    method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(15000),
  }).then((r) => {
    if (!r.ok) throw new Error(`KOBIS ${r.status}`);
    return r.json();
  }).catch((e) => {
    kobisCache.delete(id);
    throw Object.assign(e, { userMessage: '영화진흥위원회(KOBIS)에서 상영 정보를 받지 못했습니다. 잠시 후 다시 시도하세요.' });
  });
  kobisCache.set(id, { data, until: Date.now() + 10 * 60 * 1000 });
  return data;
}

// "듄: 파트 3(IMAX)" → 제목 "듄: 파트 3", 상영 방식 "IMAX"
function splitTitle(name) {
  const m = name.trim().match(/^(.*?)\s*\(([^()]*)\)$/);
  return m ? { title: m[1], format: m[2] } : { title: name, format: '' };
}
const plain = (s) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

async function getDistricts(wide) {
  return (await kobis('findBasareaCdList.do', { sWideareaCd: wide })).basareaCdList
    .map((a) => ({ code: a.cd, name: a.cdNm }));
}

async function getShowtimes(id, wide, area, date) {
  const [movie, { theaCdList }] = await Promise.all([
    detail(id), kobis('findTheaCdList.do', { sWideareaCd: wide, sBasareaCd: area }),
  ]);
  const names = [movie.title, movie.original_title].map(plain).filter(Boolean);
  const theaters = [];
  let failed = 0;
  // KOBIS에 부담을 주지 않도록 한 번에 4곳씩만 조회합니다.
  for (let i = 0; i < theaCdList.length; i += 4) {
    theaters.push(...await Promise.all(theaCdList.slice(i, i + 4).map(async (t) => {
      try {
        const { schedule, theater } = await kobis('findSchedule.do', { theaCd: t.cd, showDt: date });
        const screens = schedule.map((s) => ({ ...splitTitle(s.movieNm), full: s.movieNm, screen: s.scrnNm, times: s.showTm.split(',').filter(Boolean) }))
          .filter((s) => names.includes(plain(s.title)) || names.includes(plain(s.full)))
          .map(({ screen, format, times }) => ({ screen, format, times }));
        return { name: t.cdNm, url: theater[0]?.homepgUrl ?? '', screens };
      } catch { failed++; return null; }
    })));
  }
  if (failed && failed === theaCdList.length) {
    throw Object.assign(new Error('KOBIS schedule'), { userMessage: '상영 시간표를 받지 못했습니다. 잠시 후 다시 시도하세요.' });
  }
  return { total: theaCdList.length, failed, theaters: theaters.filter((t) => t?.screens.length) };
}

/* 예매율: KOBIS 실시간 예매율 페이지의 표에서 상위 10편을 읽습니다. */
const unescapeHtml = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n))
  .replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' })[n]);

// KOBIS 영화를 TMDB에서 찾습니다. 제목이 똑같은 것만 인정하고, 여럿이면 개봉일이 가까운 쪽을 고릅니다.
async function findOnTmdb(title, opened) {
  const { results } = await tmdb('/search/movie', { query: title, region: 'KR' });
  const gap = (m) => Math.abs(Date.parse(m.release_date) - Date.parse(opened)) || 0;
  return results.filter((m) => [m.title, m.original_title].some((t) => plain(t) === plain(title)))
    .sort((a, b) => gap(a) - gap(b))[0] ?? null;
}

let booking = { until: 0 };
function getBooking() {
  if (booking.until > Date.now()) return booking.data;
  const userMessage = '영화진흥위원회(KOBIS)에서 예매율을 받지 못했습니다. 잠시 후 다시 시도하세요.';
  const data = (async () => {
    const res = await fetch('https://www.kobis.or.kr/kobis/business/stat/boxs/findRealTicketList.do', {
      method: 'POST', body: new URLSearchParams({ loadEnd: '0', dmlMode: 'search', allMovieYn: 'Y' }), signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`KOBIS ${res.status}`);
    const html = await res.text();
    const number = (s) => Number(s.replace(/[,%]/g, ''));
    const rows = (html.match(/<tr[^>]*id="tr_[\s\S]*?<\/tr>/g) ?? []).slice(0, 10).map((tr) => {
      // 순위, 영화명, 개봉일, 예매율, 예매매출액, 누적매출액, 예매관객수, 누적관객수
      const td = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => unescapeHtml(m[1].replace(/<[^>]*>/g, '')).trim());
      return { title: td[1], date: td[2].match(/\d{4}-\d\d-\d\d(?!.*\d{4}-)/s)?.[0] ?? '', rate: number(td[3] ?? ''), booked: number(td[6] ?? ''), total: number(td[7] ?? '') };
    });
    // 페이지 모양이 바뀌면 틀린 값을 보여주는 대신 오류로 처리합니다.
    if (!rows.length || rows.some((m) => !m.title || ![m.rate, m.booked, m.total].every(Number.isFinite))) throw new Error('KOBIS 예매율 표를 읽지 못함');
    return {
      time: html.match(/조회일시\s*:\s*([\d/]+ [\d:]+)/)?.[1] ?? '',
      movies: await Promise.all(rows.map(async (m) => {
        const found = await findOnTmdb(m.title, m.date).catch(() => null);
        return { ...m, id: found?.id ?? null, backdrop: found?.backdrop_path ?? null };
      })),
    };
  })().catch((e) => { booking = { until: 0 }; throw Object.assign(e, { userMessage }); });
  booking = { data, until: Date.now() + 10 * 60 * 1000 };
  return data;
}

// 상세 페이지용: 예매 순위와, 지금 극장에서 볼 수 있거나 곧 개봉하는 영화인지 알려줍니다.
async function getTicket(id) {
  const [ranked, ...lists] = await Promise.all([
    getBooking().catch(() => null), ...['now', 'upcoming'].map((n) => getList(n).catch(() => [])),
  ]);
  const i = ranked ? ranked.movies.findIndex((m) => m.id === id) : -1;
  return {
    showing: i >= 0 || lists.some((l) => l.some((m) => m.id === id)),
    rank: i < 0 ? null : { place: i + 1, rate: ranked.movies[i].rate, booked: ranked.movies[i].booked, time: ranked.time },
  };
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

http.createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  try {
    const list = pathname.match(/^\/api\/list\/([a-z]+)$/);
    if (list && Object.hasOwn(LISTS, list[1])) return sendJson(res, 200, await getList(list[1]));
    if (pathname === '/api/booking') return sendJson(res, 200, await getBooking());
    const movie = pathname.match(/^\/api\/movie\/(\d+)$/);
    if (movie) return sendJson(res, 200, await getMovie(movie[1]));
    const ticket = pathname.match(/^\/api\/ticket\/(\d+)$/);
    if (ticket) return sendJson(res, 200, await getTicket(Number(ticket[1])));
    const districts = pathname.match(/^\/api\/districts\/(\d{7})$/);
    if (districts) return sendJson(res, 200, await getDistricts(districts[1]));
    const shows = pathname.match(/^\/api\/showtimes\/(\d+)$/);
    if (shows) {
      const [wide, area, date] = ['wide', 'area', 'date'].map((k) => searchParams.get(k) ?? '');
      if (!/^\d{7}$/.test(wide) || !/^\d{9}$/.test(area) || !/^\d{8}$/.test(date)) {
        return sendJson(res, 400, { error: '지역과 날짜를 다시 골라주세요.' });
      }
      return sendJson(res, 200, await getShowtimes(shows[1], wide, area, date));
    }
    const page = /^\/movie\/\d+$/.test(pathname) ? ['movie.html', 'text/html'] : Object.hasOwn(FILES, pathname) && FILES[pathname];
    if (page) {
      const [file, type] = page;
      const body = await fs.promises.readFile(path.join(__dirname, file));
      res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache' });
      return res.end(body);
    }
    sendJson(res, 404, { error: '없는 주소입니다.' });
  } catch (e) {
    console.error(pathname, e.message);
    sendJson(res, e.status === 404 ? 404 : 502, {
      error: e.userMessage ? e.userMessage
        : e.status === 401 ? 'TMDB 키가 올바르지 않습니다. .env를 확인하세요.'
        : e.status === 404 ? 'TMDB에 없는 영화입니다.'
        : 'TMDB에서 정보를 받지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요.',
    });
  }
}).on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `${PORT}번 포트를 이미 쓰고 있습니다. .env에 PORT=3001을 추가해 보세요.` : e.message);
  process.exit(1);
}).listen(PORT, '127.0.0.1', () => console.log(`영화 사이트 실행 중: http://localhost:${PORT}  (종료: Ctrl+C)`));

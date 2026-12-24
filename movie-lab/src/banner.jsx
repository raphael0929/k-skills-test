// 화면 맨 위 영화 소개 배너. 고친 뒤에는 `npm run build`로 banner.js를 다시 만드세요.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Player } from '@remotion/player';
import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

const SCENE = 5.5;  // 영화 한 편이 머무는 시간(초)
const CHANGE = 1.2; // 다음 영화로 넘어가는 시간(초)
const img = (p, size) => `https://image.tmdb.org/t/p/${size}${p}`;
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' };
const ease = { ...clamp, easing: Easing.bezier(0.45, 0, 0.15, 1) };
const ignore = () => {};

/* 실제 화면 크기에 맞춰 유리판, 포스터, 글자 자리를 정합니다. */
function layoutFor(width) {
  const gutter = Math.min(64, Math.max(18, width * 0.04));
  if (width < 700) {
    const poster = { left: gutter + 18, top: 28, width: 132, height: 198 };
    const glass = { left: gutter, top: 104, width: width - gutter * 2, height: 290 };
    const inner = glass.width - 36;
    return {
      small: true, height: 412, poster, glass,
      side: { left: poster.left + poster.width + 16, top: glass.top + 18, width: inner - poster.width - 16 },
      title: { left: poster.left, top: 242, width: inner },
      controls: { left: poster.left, top: glass.top + glass.height - 62, width: inner },
    };
  }
  const glass = { left: gutter, top: 84, width: Math.min(800, width - gutter * 2), height: 364 };
  const poster = { left: glass.left + 30, top: 36, width: 256, height: 384 };
  const left = poster.left + poster.width + 34;
  const text = { left, top: glass.top + 28, width: glass.left + glass.width - left - 30 };
  return { small: false, height: 480, poster, glass, text, controls: { left, top: glass.top + glass.height - 70, width: text.width } };
}

function titleSize(title, small) {
  const n = title.length;
  if (small) return n <= 10 ? 32 : n <= 18 ? 27 : 23;
  return n <= 9 ? 50 : n <= 16 ? 42 : n <= 26 ? 34 : 29;
}

const place = (box) => ({ position: 'absolute', ...box });

function Backdrop({ movie, opacity, age }) {
  return (
    <Img src={img(movie.backdrop, 'w1280')} onError={ignore} style={{
      position: 'absolute', width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 25%', opacity,
      scale: interpolate(age, [0, SCENE + CHANGE], [1.02, 1.1], clamp),
      translate: interpolate(age, [0, SCENE + CHANGE], ['0% 0%', '-1.5% 0%'], clamp),
    }} />
  );
}

function Poster({ movie, box, opacity, shift }) {
  return (
    <Img src={img(movie.poster, 'w500')} onError={ignore} style={{
      ...place(box), objectFit: 'cover', borderRadius: 6, opacity, translate: `${shift}px 0px`,
      boxShadow: '0 22px 44px rgb(8 5 3 / .55)',
    }} />
  );
}

function Words({ movie, layout, sharp }) {
  // sharp: 0이면 초점이 나간 상태, 1이면 또렷한 상태
  const focus = { opacity: sharp, filter: sharp < 1 ? `blur(${(1 - sharp) * 7}px)` : 'none' };
  const title = (
    <div style={{
      font: `600 ${titleSize(movie.title, layout.small)}px/1.2 var(--display)`, letterSpacing: '-.045em', textWrap: 'balance',
      display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', paddingBottom: 2,
    }}>{movie.title}</div>
  );
  const when = <div style={{ color: 'var(--tungsten)', fontWeight: 600, fontSize: 16 }}>{movie.when}</div>;
  if (layout.small) {
    return (
      <div style={focus}>
        <div style={{ ...place(layout.side), fontSize: 16, lineHeight: 1.6 }}>
          {when}
          {movie.facts.map((f) => <div key={f}>{f}</div>)}
        </div>
        <div style={place(layout.title)}>{title}</div>
      </div>
    );
  }
  return (
    <div style={{ ...place(layout.text), ...focus }}>
      {when}
      <div style={{ margin: '8px 0 10px' }}>{title}</div>
      <div style={{ fontSize: 16 }}>{movie.facts.join(', ')}</div>
      <div style={{
        marginTop: 8, fontSize: 16, lineHeight: 1.55, color: '#d8d1c6',
        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
      }}>{movie.overview}</div>
    </div>
  );
}

function Banner({ movies, layout, jump }) {
  const { fps } = useVideoConfig();
  const time = useCurrentFrame() / fps;
  const index = Math.floor(time / SCENE) % movies.length;
  const age = time % SCENE;
  const jumped = jump?.to === index;
  const prev = jumped ? jump.from : (index + movies.length - 1) % movies.length;
  const prevAge = (jumped ? jump.age : SCENE) + age;
  const changing = age < CHANGE && prev !== index;
  const now = movies[index];
  const old = movies[prev];

  const fade = interpolate(age, [0, CHANGE], [0, 1], ease);
  return (
    <AbsoluteFill style={{ background: '#0a0a0b', color: 'var(--screen)', overflow: 'hidden' }}>
      {changing && <Backdrop key={old.id} movie={old} opacity={1} age={prevAge} />}
      <Backdrop key={now.id} movie={now} opacity={changing ? fade : 1} age={age} />
      <AbsoluteFill style={{ background: 'linear-gradient(to top, #0a0a0b 0%, rgb(10 10 11 / .15) 38%, transparent 70%)' }} />

      {/* 유리판은 고정되고, 장면이 바뀔 때 빛이 한 번 지나갑니다. */}
      <div style={{
        ...place(layout.glass), borderRadius: 18, overflow: 'hidden',
        background: 'linear-gradient(135deg, rgb(74 62 50 / .5), rgb(20 17 14 / .7))',
        backdropFilter: 'blur(22px) saturate(1.6) brightness(.6)', WebkitBackdropFilter: 'blur(22px) saturate(1.6) brightness(.6)',
        boxShadow: 'inset 0 1px 0 rgb(255 255 255 / .38), inset 0 0 0 1px rgb(255 255 255 / .14), 0 24px 60px rgb(8 5 3 / .4)',
      }}>
        <div style={{
          position: 'absolute', top: '-30%', height: '160%', width: '34%', rotate: '18deg',
          left: `${interpolate(age, [0, CHANGE * 1.5], [-55, 125], ease)}%`,
          background: 'linear-gradient(90deg, transparent, rgb(255 214 186 / .2), transparent)',
        }} />
      </div>

      {changing && <Poster key={`p${old.id}`} movie={old} box={layout.poster} opacity={1 - fade} shift={-34 * fade} />}
      <Poster key={`p${now.id}`} movie={now} box={layout.poster} opacity={changing ? fade : 1} shift={changing ? 34 * (1 - fade) : 0} />

      {changing && <Words key={`w${old.id}`} movie={old} layout={layout} sharp={interpolate(age, [0, CHANGE * 0.7], [1, 0], ease)} />}
      <Words key={`w${now.id}`} movie={now} layout={layout} sharp={changing ? interpolate(age, [CHANGE * 0.25, CHANGE], [0, 1], ease) : 1} />
    </AbsoluteFill>
  );
}

function describe(m, upcoming) {
  const [, month, day] = m.date.split('-').map(Number);
  const h = Math.floor(m.runtime / 60), min = m.runtime % 60;
  return {
    ...m,
    when: upcoming ? `${month}월 ${day}일 개봉` : '지금 상영 중',
    facts: [m.votes && `★ ${m.rating.toFixed(1)}`, m.runtime && [h && `${h}시간`, min && `${min}분`].filter(Boolean).join(' ')].filter(Boolean),
  };
}

function App({ movies, host }) {
  const player = useRef(null);
  const [width, setWidth] = useState(() => host.clientWidth);
  const [index, setIndex] = useState(0);
  const [jump, setJump] = useState(null);
  const [wanted, setWanted] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [visible, setVisible] = useState(true);
  const [covered, setCovered] = useState(false);

  const layout = useMemo(() => layoutFor(width), [width]);
  const fps = layout.small ? 30 : 60;
  const inputProps = useMemo(() => ({ movies, layout, jump }), [movies, layout, jump]);
  const playing = wanted && visible && !covered;

  useEffect(() => {
    const size = new ResizeObserver(() => setWidth(host.clientWidth));
    size.observe(host);
    const seen = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    seen.observe(host);
    // 상세 창이 열려 있는 동안에는 배너를 멈춥니다.
    const dialog = document.getElementById('dialog');
    const watch = new MutationObserver(() => setCovered(dialog.open));
    watch.observe(dialog, { attributes: true, attributeFilter: ['open'] });
    return () => { size.disconnect(); seen.disconnect(); watch.disconnect(); };
  }, [host]);

  useEffect(() => {
    const p = player.current;
    const update = ({ detail }) => setIndex(Math.floor(detail.frame / fps / SCENE) % movies.length);
    p.addEventListener('frameupdate', update);
    return () => p.removeEventListener('frameupdate', update);
  }, [fps, movies.length]);

  useEffect(() => { if (playing) player.current.play(); else player.current.pause(); }, [playing, fps]);
  useEffect(() => { setJump((j) => (j && j.to !== index ? null : j)); }, [index]);

  const go = useCallback((to) => {
    if (to === index) return;
    const age = (player.current.getCurrentFrame() / fps) % SCENE;
    setJump({ to, from: index, age });
    setIndex(to);
    player.current.seekTo(Math.round((to * SCENE + (playing ? 0 : CHANGE)) * fps));
  }, [index, fps, playing]);

  return (
    <>
      <div aria-hidden="true">
        <Player
          key={fps} ref={player} component={Banner} inputProps={inputProps}
          compositionWidth={width} compositionHeight={layout.height} fps={fps}
          durationInFrames={Math.round(movies.length * SCENE * fps)}
          initialFrame={Math.round((index * SCENE + CHANGE) * fps)}
          loop controls={false} clickToPlay={false} doubleClickToFullscreen={false} spaceKeyToPlayOrPause={false}
          initiallyMuted style={{ width: '100%', height: layout.height }}
        />
      </div>
      <div className="bannercontrols" style={layout.controls}>
        <button className="btn main" aria-label={`${movies[index].title} 자세히 보기`} onClick={() => window.openMovie(movies[index].id)}>자세히 보기</button>
        <button className="glassbutton" aria-label={wanted ? '배너 멈추기' : '배너 재생'} onClick={() => setWanted(!wanted)}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
            {wanted ? <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> : <path d="M7 4l13 8-13 8z" />}
          </svg>
        </button>
        <div className="dots">
          {movies.map((m, i) => (
            <button key={m.id} aria-label={`${m.title} 소개 보기`} aria-current={i === index} onClick={() => go(i)} />
          ))}
        </div>
      </div>
    </>
  );
}

async function start() {
  const host = document.getElementById('banner');
  try {
    const [now, upcoming] = await Promise.all(['now', 'upcoming'].map(async (name) => {
      const res = await fetch(`/api/list/${name}`);
      return res.ok ? res.json() : [];
    }));
    const usable = (m) => m.backdrop && m.poster && m.date;
    const first = now.filter(usable).slice(0, 3).map((m) => describe(m, false));
    const soon = upcoming.filter((m) => usable(m) && !first.some((f) => f.id === m.id))
      .sort((a, b) => b.votes - a.votes).slice(0, 3).map((m) => describe(m, true));
    // 아래 추천 화면도 1위 영화로 시작하므로, 배너는 2위부터 보여줍니다.
    if (first.length > 1) first.push(first.shift());
    const movies = [...first, ...soon];
    if (!movies.length) throw new Error('배너에 쓸 영화가 없습니다.');
    // 전환 중에 빈 화면이 보이지 않도록 이미지를 미리 받습니다.
    for (const m of movies) {
      new Image().src = img(m.backdrop, 'w1280');
      new Image().src = img(m.poster, 'w500');
    }
    createRoot(host).render(<App movies={movies} host={host} />);
  } catch (e) {
    console.error(e);
    host.hidden = true; // 배너가 실패해도 나머지 화면은 그대로 씁니다.
  }
}
start();

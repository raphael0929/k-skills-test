// 첫 화면: 예매 순위와, 선으로 그린 상영관. 스크롤하면 선이 실제 공간으로 채워지며 스크린 앞으로 다가갑니다.
(() => {
  const stage = $('stage'), canvas = $('room'), g = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, progress = 0, visible = true, clock = 0, last = 0;
  let film = null, picture = null, before = null, change = 1, light = 0, hovering = false;

  const mix = (a, b, t) => a + (b - a) * t;
  const clip = (t) => Math.min(1, Math.max(0, t));
  const smooth = (t) => { t = clip(t); return t * t * (3 - 2 * t); };

  /* 카메라 */
  let eye, right, up, front, focal, cx, cy;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
  function camera(p) {
    const wide = W > 1000, sway = calm ? 0 : Math.sin(clock * 0.25) * 0.25 * (1 - p);
    eye = [mix(5, 0, p) + sway, mix(5.2, 3.3, p), mix(15.5, 11.5, p)];
    front = unit(sub([mix(-1.4, 0, p), mix(1.9, 3, p), 1], eye));
    right = unit([-front[2], 0, front[0]]);
    up = [right[1] * front[2] - right[2] * front[1], right[2] * front[0] - right[0] * front[2], right[0] * front[1] - right[1] * front[0]];
    focal = (wide ? 0.95 : 0.62) * H * mix(1, wide ? 1 : 0.8, p);
    cx = W / 2 - (wide ? 200 * p : 0);
    cy = H / 2 - (wide ? 0 : H * 0.24);
  }
  const NEAR = 0.3;
  const view = (v) => { const d = sub(v, eye); return [dot(d, right), dot(d, up), dot(d, front)]; };
  const flat = (v) => [cx + (v[0] * focal) / v[2], cy - (v[1] * focal) / v[2]];

  // 카메라 뒤로 넘어가는 부분을 잘라낸 다각형
  function polygon(points) {
    const v = points.map(view), out = [];
    v.forEach((a, i) => {
      const b = v[(i + 1) % v.length];
      if (a[2] > NEAR) out.push(a);
      if ((a[2] > NEAR) !== (b[2] > NEAR)) { const t = (NEAR - a[2]) / (b[2] - a[2]); out.push([mix(a[0], b[0], t), mix(a[1], b[1], t), NEAR]); }
    });
    return out.map(flat);
  }
  function shape(points, fill, amount, line = 1) {
    const p = polygon(points);
    if (p.length < 3) return;
    g.beginPath();
    p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    if (fill && amount > 0) { g.globalAlpha = amount; g.fillStyle = fill; g.fill(); }
    if (line) { g.globalAlpha = line * mix(0.85, 0.28, amount); g.stroke(); }
  }
  function segment(a, b, alpha) {
    let p = view(a), q = view(b);
    if (p[2] < NEAR && q[2] < NEAR) return;
    if (p[2] < NEAR || q[2] < NEAR) {
      const t = (NEAR - p[2]) / (q[2] - p[2]), cut = [mix(p[0], q[0], t), mix(p[1], q[1], t), NEAR];
      if (p[2] < NEAR) p = cut; else q = cut;
    }
    g.globalAlpha = alpha;
    g.beginPath(); g.moveTo(...flat(p)); g.lineTo(...flat(q)); g.stroke();
  }
  // 앞, 위, 옆면만 그리는 상자
  function block(x, y, z, w, h, d, colors, amount) {
    const X = x + w, Y = y + h, Z = z + d;
    shape([[x, y, z], [x, Y, z], [x, Y, Z], [x, y, Z]], colors[2], amount);
    shape([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]], colors[2], amount);
    shape([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]], colors[0], amount);
    shape([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], colors[1], amount);
  }

  /* 상영관 크기: 가로 -7~7, 높이 0~6.4, 깊이 0(스크린)~18 */
  const L = -7, R = 7, TOP = 6.4, BACK = 18;
  const S = { x0: -5, x1: 5, y0: 1.15, y1: 5.35, z: 0.25 };
  const ROWS = Array.from({ length: 6 }, (_, i) => ({ z: 4 + i * 1.75, y: i * 0.3 }));
  const dust = Array.from({ length: 520 }, () => ({ u: Math.random(), v: Math.random(), t: Math.random(), s: Math.random() }));

  function drawPicture(image, alpha) {
    if (!image || alpha <= 0) return;
    // 원근에 맞게 세로로 얇게 나눠 그립니다.
    const n = 48, ratio = (S.x1 - S.x0) / (S.y1 - S.y0), sw = image.width, sh = Math.min(image.height, sw / ratio), top = (image.height - sh) * 0.3;
    g.globalAlpha = alpha;
    for (let i = 0; i < n; i++) {
      const a = view([mix(S.x0, S.x1, i / n), S.y1, S.z]), b = view([mix(S.x0, S.x1, i / n), S.y0, S.z]), c = view([mix(S.x0, S.x1, (i + 1) / n), S.y1, S.z]);
      if (a[2] < NEAR || b[2] < NEAR || c[2] < NEAR) continue;
      const [x, y] = flat(a), [, y2] = flat(b), [x2] = flat(c);
      g.drawImage(image, (sw * i) / n, top, sw / n, sh, x, y, x2 - x + 0.8, y2 - y);
    }
  }

  function draw() {
    const p = smooth(progress), fill = smooth((progress - 0.12) / 0.6);
    camera(p);
    g.globalAlpha = 1;
    g.fillStyle = '#0a0a0b';
    g.fillRect(0, 0, W, H);
    g.lineWidth = W > 1000 ? 1.3 : 1;
    g.strokeStyle = `rgb(${mix(236, 40, fill)} ${mix(231, 22, fill)} ${mix(222, 12, fill)})`;

    // 벽, 바닥, 천장
    shape([[L, 0, 0], [R, 0, 0], [R, TOP, 0], [L, TOP, 0]], '#3a2418', fill);
    shape([[L, 0, 0], [L, 0, BACK], [L, TOP, BACK], [L, TOP, 0]], '#c08a5a', fill);
    shape([[R, 0, 0], [R, 0, BACK], [R, TOP, BACK], [R, TOP, 0]], '#a87246', fill);
    shape([[L, TOP, 0], [R, TOP, 0], [R, TOP, BACK], [L, TOP, BACK]], '#4a2f1e', fill);
    shape([[L, 0, 0], [R, 0, 0], [R, 0, BACK], [L, 0, BACK]], '#6b4124', fill);
    const thin = mix(0.42, 0.22, fill);
    for (let x = L + 1; x < R; x++) segment([x, 0, 0], [x, 0, BACK], thin * 0.7);
    for (let z = 1; z < BACK; z += 1) segment([L, 0, z], [R, 0, z], thin * 0.7);
    for (let z = 1.2; z < BACK; z += 2.4) block(L, TOP - 0.35, z, R - L, 0.35, 0.35, ['#7a4a2a', '#8a5732', '#5b3720'], fill);
    // 벽의 나무 살
    for (const x of [L + 0.02, R - 0.02]) for (let z = 1.5; z < BACK; z += 3.2) {
      shape([[x, 1.1, z], [x, 1.1, z + 2], [x, 5.2, z + 2], [x, 5.2, z]], '#8f5c36', fill);
      for (let k = 1; k < 10; k++) segment([x, 1.1, z + k * 0.2], [x, 5.2, z + k * 0.2], mix(0.7, 0.35, fill));
    }
    // 커튼
    for (const [a, b] of [[L + 0.1, S.x0 - 0.2], [S.x1 + 0.2, R - 0.1]]) {
      shape([[a, 0, 0.3], [b, 0, 0.3], [b, 6, 0.3], [a, 6, 0.3]], '#96330f', fill);
      for (let k = 1; k < 9; k++) segment([mix(a, b, k / 9), 0, 0.3], [mix(a, b, k / 9), 6, 0.3], mix(0.7, 0.4, fill));
    }

    // 스크린
    shape([[S.x0, S.y0, S.z], [S.x1, S.y0, S.z], [S.x1, S.y1, S.z], [S.x0, S.y1, S.z]], '#0a0a0b', 1, 0);
    const show = Math.max(fill, light);
    if (change < 1) drawPicture(before, show);
    drawPicture(picture, show * smooth(change));
    g.save();
    g.lineWidth = 2;
    g.strokeStyle = show > 0.5 ? '#1a120c' : '#f1ede6';
    shape([[S.x0, S.y0, S.z], [S.x1, S.y0, S.z], [S.x1, S.y1, S.z], [S.x0, S.y1, S.z]], null, 0);
    g.restore();

    // 좌석: 스크린 쪽(먼 곳)부터 그립니다.
    const seat = ['#d3542a', '#a93a16', '#7f2a0f'], step = ['#8a5732', '#6b4124', '#55331c'];
    for (const row of ROWS) {
      if (row.z > eye[2] - 0.6) break;
      if (row.y) block(L, 0, row.z - 0.75, R - L, row.y, 1.75, step, fill);
      for (let i = 0; i < 12; i++) {
        const x = -5.7 + i * 0.92 + (i > 5 ? 0.35 : 0);
        block(x, row.y + 0.38, row.z - 0.45, 0.74, 0.14, 0.5, seat, fill);
        block(x, row.y + 0.42, row.z + 0.05, 0.74, 0.82, 0.14, seat, fill);
      }
    }

    // 영사기 빛과 먼지
    const lens = [0, 5.9, BACK - 1];
    g.strokeStyle = '#f1ede6';
    for (const [x, y] of [[S.x0, S.y0], [S.x1, S.y0], [S.x1, S.y1], [S.x0, S.y1]]) segment(lens, [x, y, S.z], mix(0.3, 0.06, fill));
    g.fillStyle = '#f6f2eb';
    for (const d of dust) {
      const t = (d.t + clock * 0.012 * (0.4 + d.s)) % 1;
      const v = view([mix(lens[0], mix(S.x0, S.x1, d.u), t), mix(lens[1], mix(S.y0, S.y1, d.v), t) + Math.sin(clock * 0.5 + d.s * 9) * 0.05, mix(lens[2], S.z, t)]);
      if (v[2] < 0.8) continue;
      const [x, y] = flat(v), size = Math.min(9, ((0.012 + d.s * 0.045) * focal) / v[2]);
      g.globalAlpha = mix(0.35 + d.s * 0.6, 0.1 + d.s * 0.22, fill);
      g.fillRect(x, y, size, size);
    }
    g.globalAlpha = 1;
  }

  function measure() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    scrolled();
  }
  function scrolled() {
    const room = stage.offsetHeight - innerHeight;
    progress = room > 0 ? clip((scrollY - stage.offsetTop) / room) : 0;
    const words = clip(1 - progress / 0.35);
    $('stageWords').style.opacity = words;
    $('stageWords').style.visibility = words ? '' : 'hidden';
    $('nowShowing').style.opacity = clip((progress - 0.5) / 0.25);
    if (calm) draw();
  }
  function tick(now) {
    requestAnimationFrame(tick);
    if (now - last < 14) return; // 초당 60번이면 충분합니다.
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    if (!visible || dialog.open) return;
    clock += dt;
    change = Math.min(1, change + dt / 0.6);
    light += ((hovering ? 1 : 0.3) - light) * Math.min(1, dt * 5);
    draw();
  }

  /* 예매 순위: 제목에 마우스를 올리면 그 영화가 스크린에 비칩니다. */
  function project(m) {
    if (!m?.backdrop || film === m) return;
    film = m;
    const image = new Image();
    image.onload = () => {
      if (film !== m) return;
      before = picture; picture = image; change = calm ? 1 : 0;
      if (calm) { light = 1; draw(); }
      $('nowShowing').textContent = `지금 스크린에는 〈${m.title}〉`;
    };
    image.src = img(m.backdrop, 'w1280');
  }
  async function ranking() {
    const list = $('rankList');
    list.replaceChildren(h('li', { className: 'wait', textContent: '예매 순위를 불러오는 중' }));
    try {
      const { movies, time } = await api('/api/booking');
      if (!movies.length) return list.replaceChildren(h('li', { className: 'wait', textContent: '지금은 집계된 예매율이 없습니다.' }));
      $('rankTime').textContent = `${time} KOBIS 집계`;
      list.replaceChildren(...movies.map((m, i) => {
        const inside = [h('span', { className: 'mono', textContent: String(i + 1).padStart(2, '0') }), h('span', { className: 'name', textContent: m.title }), h('span', { className: 'mono', textContent: `${m.rate.toFixed(1)}%` })];
        const row = m.id ? h('a', { href: `/movie/${m.id}` }, ...inside) : h('div', {}, ...inside);
        const on = () => { hovering = true; project(m); };
        row.addEventListener('pointerenter', on);
        row.addEventListener('focus', on);
        row.addEventListener('blur', () => { hovering = false; });
        return h('li', {}, row);
      }));
      list.addEventListener('pointerleave', () => { hovering = false; });
      project(movies.find((m) => m.backdrop));
    } catch (e) {
      list.replaceChildren(h('li', { className: 'wait' }, failure(e, ranking)));
    }
  }

  new ResizeObserver(measure).observe(canvas);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(stage);
  addEventListener('scroll', scrolled, { passive: true });
  measure();
  if (!calm) requestAnimationFrame(tick);
  ranking();
})();

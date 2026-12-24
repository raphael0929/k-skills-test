// 실시간 예매율 상위 10편을 물결치는 3D 막대로 비교합니다. 물결의 가장 높은 곳이 실제 예매율입니다.
(() => {
  const COLOR = '#e2501c';
  const SLICES = 40;   // 영화 하나의 막대를 앞뒤로 나눈 조각 수
  const DEPTH = 0.3;   // 물결이 가장 낮을 때 줄어드는 비율
  const SPEED = 2.2;   // 초당 물결 진행(라디안)
  const box = $('bookingBox'), note = $('bookingNote'), list = $('bookingList'), toggle = $('bookingToggle');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let chart, movies = [], moving = !calm.matches, visible = false, pointed = false, phase = 0, last = 0, frame = 0;

  const people = (n) => `${n.toLocaleString()}명`;

  async function load() {
    note.textContent = '예매율을 불러오는 중';
    box.replaceChildren();
    try {
      const [data] = await Promise.all([api('/api/booking'), chartKit.library()]);
      movies = data.movies;
      if (!movies.length) { note.textContent = '지금은 집계된 예매율이 없습니다. 잠시 후 다시 열어보세요.'; return; }
      ranking();
      note.textContent = `${data.time} 영화진흥위원회 집계 기준입니다. 상위 ${movies.length}편이 전체 예매의 ${movies.reduce((s, m) => s + m.rate, 0).toFixed(1)}%를 차지합니다.`;
      draw();
    } catch (e) {
      note.textContent = '';
      box.replaceChildren(failure(e, load));
    }
  }

  function ranking() {
    list.replaceChildren(...movies.map((m, i) => {
      const inside = [h('span', { className: 'rank', textContent: i + 1 }), h('span', { className: 'name', textContent: m.title }),
        h('strong', { textContent: `${m.rate.toFixed(1)}%` }), h('span', { className: 'people', textContent: `예매 ${people(m.booked)}` })];
      return h('li', {}, m.id ? h('a', { href: `/movie/${m.id}` }, ...inside) : h('div', {}, ...inside));
    }));
  }

  // 앞뒤와 옆으로 이어지는 물결. 1이면 실제 예매율, 가장 낮은 곳은 1 - DEPTH입니다.
  const wave = (i, k) => 1 - DEPTH * (0.5 - 0.5 * Math.sin(phase + (k / SLICES) * 9 - i * 0.55));
  const bars = () => movies.flatMap((m, i) => Array.from({ length: SLICES }, (_, k) =>
    ({ value: [i, k, m.rate * (calm.matches ? 1 : wave(i, k))], movie: i })));

  function draw() {
    const small = box.clientWidth < 600;
    const font = { fontFamily: "'Geist', 'Noto Sans KR', 'Malgun Gothic', sans-serif" };
    const axisLabel = { textStyle: { ...font, color: '#f1ede6', fontSize: small ? 11 : 14 } };
    try {
      if (!document.createElement('canvas').getContext('webgl')) throw new Error('WebGL 없음');
      chart = echarts.init(box, null, { devicePixelRatio: Math.max(2, devicePixelRatio) });
      chart.setOption({
        animation: false,
        tooltip: {
          backgroundColor: '#211d19', borderColor: '#3d362e', padding: 12, confine: true, textStyle: { ...font, color: '#f1ede6' },
          formatter: ({ data }) => {
            const m = movies[data.movie];
            return h('div', { className: 'charttip' }, h('strong', { textContent: `${data.movie + 1}위 ${m.title}` }), h('dl', { className: 'stats' },
              ...[['예매율', `${m.rate.toFixed(1)}%`], ['예매 관객', people(m.booked)], ['누적 관객', people(m.total)]].map(([k, v]) =>
                h('div', {}, h('dt', { textContent: k }), h('dd', { textContent: v })))));
          },
        },
        xAxis3D: { type: 'category', name: '', data: movies.map((_, i) => (small ? `${i + 1}` : `${i + 1}위`)), axisLabel: { ...axisLabel, interval: 0 }, splitLine: { show: false } },
        yAxis3D: { type: 'category', name: '', data: Array.from({ length: SLICES }, (_, k) => k), axisLabel: { show: false }, splitLine: { show: false } },
        zAxis3D: { type: 'value', name: '', min: 0, max: Math.ceil(movies[0].rate / 10) * 10, axisLabel: { textStyle: { ...axisLabel.textStyle, color: '#a8a29a' }, formatter: '{value}%', margin: small ? 18 : 14 } },
        grid3D: {
          boxWidth: small ? 120 : 190, boxDepth: 80, boxHeight: small ? 85 : 95,
          axisLine: { lineStyle: { color: '#a8a29a', width: 1 } }, axisTick: { show: false },
          splitLine: { lineStyle: { color: '#3d362e', width: 1 } }, axisPointer: { show: false },
          light: { main: { intensity: 1.1, alpha: 45, beta: 30 }, ambient: { intensity: 0.45 } },
          viewControl: { alpha: 20, beta: 24, center: [0, small ? -8 : -18, 0], distance: small ? 235 : 208, zoomSensitivity: 0, panSensitivity: 0, animation: false },
        },
        series: [{ type: 'bar3D', name: '예매율', shading: 'lambert', barSize: [small ? 8 : 13, 80 / SLICES], itemStyle: { color: COLOR }, emphasis: { itemStyle: { color: '#f1ede6' }, label: { show: false } }, label: { show: false }, data: bars() }],
      });
      chart.on('click', ({ data }) => { const id = movies[data?.movie]?.id; if (id) location.href = `/movie/${id}`; });
      // 막대를 가리키는 동안은 멈춰서 설명 창을 읽을 수 있게 합니다.
      chart.on('mouseover', () => { pointed = true; run(); });
      chart.on('mouseout', () => { pointed = false; run(); });
      chart.on('globalout', () => { pointed = false; run(); });
      new ResizeObserver(() => chart.resize()).observe(box);
      new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(box);
      new MutationObserver(run).observe(dialog, { attributeFilter: ['open'] });
      toggle.hidden = calm.matches;
      label();
    } catch (e) {
      console.error(e);
      chart?.dispose();
      chart = null;
      box.replaceChildren(h('p', { className: 'error', textContent: '이 브라우저에서는 3D 차트를 그릴 수 없습니다. 순위표에서 같은 내용을 볼 수 있습니다.' }));
    }
  }

  // 화면에 보이고 상세 창이 닫혀 있을 때만 움직입니다.
  function run() {
    cancelAnimationFrame(frame);
    last = 0;
    if (chart && moving && visible && !pointed && !dialog.open && !calm.matches) frame = requestAnimationFrame(step);
  }
  function step(now) {
    frame = requestAnimationFrame(step);
    if (last && now - last < 32) return; // 초당 30번이면 충분합니다.
    if (last) phase += Math.min(now - last, 100) / 1000 * SPEED;
    last = now;
    chart.setOption({ series: [{ data: bars() }] });
  }
  const label = () => { toggle.textContent = moving ? '물결 멈추기' : '물결 움직이기'; };
  toggle.onclick = () => { moving = !moving; label(); run(); };

  chartKit.keepScroll(box);
  dockLink('booking', '예매율', $('nav').lastElementChild);
  new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); load(); } }, { rootMargin: '600px' }).observe($('booking'));
})();

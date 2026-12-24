// 제작비·수익·평점 3D 차트 (Apache ECharts + echarts-gl). app.js의 h, api, money, openMovie를 함께 씁니다.
(() => {
  const GAIN = '#c67f22', LOSS = '#4a9fe0';
  const MIN = 1e5; // TMDB에 잘못 적힌 아주 작은 금액은 뺍니다.
  const box = $('chartBox'), note = $('chartNote'), views = $('chartViews');
  const amount = (n) => money(n).replace(/ ?달러/, ''); // 단위는 축과 표 제목에 적습니다.
  let chart;

  const script = (src) => new Promise((ok, fail) => {
    const s = h('script', { src, onload: ok, onerror: () => { s.remove(); fail(new Error('차트 파일을 불러오지 못했습니다. movie-lab 폴더에서 npm install을 실행한 뒤 다시 시도하세요.')); } });
    document.head.append(s);
  });
  // 두 차트(chart.js, booking.js)가 함께 쓰며, 파일은 한 번만 받습니다.
  let loading;
  const library = () => (loading ??= script('/vendor/echarts.min.js').then(() => script('/vendor/echarts-gl.min.js'))
    .catch((e) => { loading = null; throw e; }));

  async function load() {
    note.textContent = '차트를 불러오는 중';
    box.replaceChildren();
    try {
      const [lists] = await Promise.all([Promise.all(SHELVES.map(([name]) => api(`/api/list/${name}`))), library()]);
      const all = [...new Map(lists.flat().map((m) => [m.id, m])).values()];
      const movies = all.filter((m) => m.budget >= MIN && m.revenue >= MIN && m.votes).sort((a, b) => b.revenue - a.revenue);
      table(movies);
      note.textContent = `위 목록의 영화 ${all.length}편 가운데 제작비와 수익이 공개된 ${movies.length}편입니다. 상영 중인 영화의 수익은 아직 늘고 있습니다.`;
      draw(movies);
    } catch (e) {
      note.textContent = '';
      box.replaceChildren(failure(e, load));
    }
  }

  function draw(movies) {
    const small = box.clientWidth < 700;
    const font = { fontFamily: "'Geist', 'Noto Sans KR', 'Malgun Gothic', sans-serif" };
    const best = movies.reduce((a, b) => (b.rating > a.rating ? b : a));
    const groups = [
      ['수익이 제작비보다 많음', GAIN, movies.filter((m) => m.revenue > m.budget)],
      ['수익이 제작비 이하', LOSS, movies.filter((m) => m.revenue <= m.budget)],
    ];
    // 금액은 차이가 커서 한 칸마다 10배씩 커지는 눈금(로그)을 씁니다.
    const value = { budget: (m) => Math.log10(m.budget), revenue: (m) => Math.log10(m.revenue), rating: (m) => m.rating };
    const range = Object.fromEntries(Object.entries(value).map(([key, f]) =>
      [key, [Math.floor(Math.min(...movies.map(f))), Math.ceil(Math.max(...movies.map(f)))]]));
    const axis = (key) => ({
      type: 'value', name: { budget: '제작비(달러)', revenue: '수익(달러)', rating: '평점' }[key],
      min: range[key][0], max: range[key][1], interval: 1,
      axisLabel: { formatter: (v) => (key === 'rating' ? String(v) : amount(10 ** Math.round(v))) },
    });
    const common = {
      animation: false,
      textStyle: font,
      tooltip: {
        backgroundColor: '#211d19', borderColor: '#3d362e', padding: 12, confine: true, textStyle: { ...font, color: '#f1ede6' },
        formatter: ({ data }) => (data?.movie ? h('div', { className: 'charttip' }, h('strong', { textContent: data.movie.title }), stats(data.movie)) : ''),
      },
      legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 12, icon: 'circle', itemGap: 20, textStyle: { ...font, color: '#f1ede6', fontSize: small ? 13 : 14 } },
    };
    const points = (type, keys, size, names) => groups.map(([name, color, list]) => ({
      type, name, symbolSize: size,
      itemStyle: { color, opacity: 1, borderColor: '#12100e', borderWidth: type === 'scatter' ? 2 : 1 },
      emphasis: { itemStyle: { color: '#f1ede6' }, label: { show: false } },
      data: list.map((m) => ({
        name: m.title, movie: m, value: keys.map((k) => value[k](m)),
        label: { show: names.includes(m), formatter: m.title, position: 'top', distance: 6,
          ...(type === 'scatter' ? { ...font, color: '#f1ede6', fontSize: 14 } : { textStyle: { ...font, color: '#f1ede6', fontSize: 14, backgroundColor: 'transparent' } }) },
      })),
    }));

    function solid() {
      const axis3D = (key) => {
        const a = axis(key), { formatter } = a.axisLabel;
        // 모서리에서 다른 축 글자와 겹치는 평점 첫 눈금은 비웁니다.
        if (key === 'rating') return { ...a, axisLabel: { formatter: (v) => (v === a.min ? '' : formatter(v)) } };
        // 좁은 화면에서는 금액 눈금을 하나 걸러 적어 축 이름과 겹치지 않게 합니다.
        return small ? { ...a, name: a.name.replace('(달러)', ''), axisLabel: { formatter: (v) => ((v - a.min) % 2 ? formatter(v) : '') } } : a;
      };
      return {
        ...common,
        xAxis3D: axis3D('budget'), yAxis3D: axis3D('revenue'), zAxis3D: axis3D('rating'),
        grid3D: {
          top: 24, boxWidth: 110, boxDepth: 110, boxHeight: 75,
          axisLine: { lineStyle: { color: '#a8a29a', width: 1 } },
          axisTick: { show: false },
          axisLabel: { textStyle: { ...font, color: '#a8a29a', fontSize: small ? 10 : 13 } },
          nameTextStyle: { ...font, color: '#f1ede6', fontSize: small ? 13 : 15 }, nameGap: small ? 30 : 34,
          splitLine: { lineStyle: { color: '#3d362e', width: 1 } },
          axisPointer: { lineStyle: { color: '#f1ede6', width: 1 }, label: { show: false } },
          viewControl: { alpha: 18, beta: 35, center: [0, small ? -8 : -20, 0], distance: small ? 315 : 200, zoomSensitivity: 0, panSensitivity: 0, animation: false },
        },
        series: points('scatter3D', ['budget', 'revenue', 'rating'], small ? 10 : 15, small ? [] : [movies[0], best]),
      };
    }

    function flat(x, y) {
      const axis2D = (key, extra) => {
        const a = axis(key);
        return { ...a, nameTextStyle: { ...font, color: '#f1ede6', fontSize: 14, ...extra.nameTextStyle }, nameLocation: extra.nameLocation, nameGap: extra.nameGap,
          axisLabel: { ...a.axisLabel, ...font, color: '#a8a29a', fontSize: small ? 12 : 13 },
          axisLine: { show: false }, axisTick: { show: false }, splitLine: { lineStyle: { color: '#2c2722', width: 1 } } };
      };
      const series = points('scatter', [x, y], 14, small ? [] : y === 'rating' ? [best] : [movies[0], best]);
      if (y === 'revenue') {
        const from = Math.max(range[x][0], range[y][0]), to = Math.min(range[x][1], range[y][1]);
        series[0].markLine = { silent: true, symbol: 'none', animation: false, lineStyle: { color: '#a8a29a', width: 1, type: 'dashed' },
          label: { formatter: '수익 = 제작비', position: 'insideStartTop', color: '#a8a29a', ...font, fontSize: 13 },
          data: [[{ coord: [from, from] }, { coord: [to, to] }]] };
      }
      return {
        ...common,
        grid: { left: small ? 52 : 64, right: small ? 14 : 40, top: 76, bottom: 58 },
        xAxis: axis2D(x, { nameLocation: 'middle', nameGap: 34 }),
        yAxis: axis2D(y, { nameLocation: 'end', nameGap: 14, nameTextStyle: { align: 'right' } }),
        series,
      };
    }

    const VIEWS = [['입체로 보기', solid], ['제작비와 수익', () => flat('budget', 'revenue')], ['제작비와 평점', () => flat('budget', 'rating')]];
    function show(i) {
      chart?.dispose();
      chart = null;
      box.replaceChildren();
      [...views.children].forEach((b, n) => b.setAttribute('aria-pressed', n === i));
      try {
        if (i === 0 && !document.createElement('canvas').getContext('webgl')) throw new Error('WebGL 없음');
        chart = echarts.init(box, null, { devicePixelRatio: Math.max(2, devicePixelRatio) });
        chart.setOption(VIEWS[i][1]());
        chart.on('click', ({ data }) => { if (data?.movie) openMovie(data.movie.id); });
      } catch (e) {
        console.error(e);
        box.replaceChildren(h('p', { className: 'error', textContent: '이 브라우저에서는 이 차트를 그릴 수 없습니다. 다른 보기 버튼이나 아래 표를 이용하세요.' }));
      }
    }
    views.replaceChildren(...VIEWS.map(([textContent], i) => h('button', { className: 'btn', textContent, onclick: () => show(i) })));
    show(0);
    new ResizeObserver(() => chart?.resize()).observe(box);
  }

  // 휠과 세로로 미는 손짓은 차트가 가로채지 않고 페이지를 스크롤하게 둡니다. 가로로 밀면 차트가 돌아갑니다.
  function keepScroll(box) {
    box.addEventListener('wheel', (e) => e.stopPropagation(), true);
    let start, vertical;
    box.addEventListener('touchstart', (e) => { start = e.touches[0]; vertical = null; }, { capture: true, passive: true });
    box.addEventListener('touchmove', (e) => {
      const t = e.touches[0];
      vertical ??= Math.abs(t.clientY - start.clientY) > Math.abs(t.clientX - start.clientX);
      if (vertical) e.stopPropagation();
    }, { capture: true, passive: true });
  }
  keepScroll(box);
  window.chartKit = { library, keepScroll };

  function table(movies) {
    const row = (tag, cells) => h('tr', {}, ...cells.map((c) => h(tag, {}, c)));
    $('chartRows').replaceChildren(h('table', {},
      h('thead', {}, row('th', ['영화', '제작비(달러)', '수익(달러)', '평점'])),
      h('tbody', {}, ...movies.map((m) => row('td', [
        h('button', { textContent: m.title, onclick: () => openMovie(m.id) }), amount(m.budget), amount(m.revenue), m.rating.toFixed(1)])))));
  }

  dockLink('chart', '3D 차트');
  // 파일이 커서 차트 근처까지 내려왔을 때만 불러옵니다.
  new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); load(); } }, { rootMargin: '600px' }).observe($('chart'));
})();

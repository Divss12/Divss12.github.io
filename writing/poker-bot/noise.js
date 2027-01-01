// "How many games until you can tell?": why a few games can't show which bot is better.
// Everything here is simulated in the browser. Nothing comes from the hackathon.
(function () {
  const root = document.getElementById('noise-demo');
  if (!root) return;
  root.hidden = false;

  const TESTS = 100, GAP = 0.2, EDGE = 3.5;     // the axis runs from -3.5 to 3.5 points a game
  const TILT = 0.06877;                         // makes Bot B average 2.7 points a game instead of 2.5

  // Chance of each finish, from last (0 points) to first (5 points), added up so one random number picks one
  const ladder = tilt => { const w = [0, 1, 2, 3, 4, 5].map(k => Math.exp(tilt * k)), all = w.reduce((a, b) => a + b); let sum = 0; return w.map(x => sum += x / all); };
  const A = ladder(0), B = ladder(TILT);        // Bot A is average: every finish is equally likely
  const finish = odds => { const r = Math.random(); let k = 0; while (k < 5 && r > odds[k]) k++; return k; };
  function runTest(games) { let gap = 0; for (let g = 0; g < games; g++) gap += finish(B) - finish(A); return gap / games; }

  const plot = document.getElementById('noise-plot'), text = document.getElementById('noise-text');
  const buttons = [...root.querySelectorAll('[data-games]')];
  const NS = 'http://www.w3.org/2000/svg';
  const make = (tag, attrs, words) => { const el = document.createElementNS(NS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); if (words) el.textContent = words; return el; };

  const H = 210, TOP = 26, FLOOR = 166;
  const heights = Array.from({ length: TESTS }, (_, i) => TOP + 8 + (FLOOR - TOP - 16) * ((i * 0.618034) % 1));   // spreads the dots out evenly
  const svg = make('svg', { role: 'img', 'aria-labelledby': 'noise-text' }), frame = make('g', {}), dots = make('g', {});
  svg.append(frame, dots);
  plot.append(svg);
  const circles = heights.map(() => { const c = make('circle', { r: 5.5 }); dots.append(c); return c; });
  const tip = document.createElement('div');
  tip.className = 'chart-tip'; tip.hidden = true;
  root.append(tip);

  let games = 5, results = [], width = 0;
  const at = gap => 10 + (width - 20) * (Math.max(-EDGE, Math.min(EDGE, gap)) + EDGE) / (2 * EDGE);

  function drawFrame() {
    svg.setAttribute('viewBox', `0 0 ${width} ${H}`);
    svg.style.height = H + 'px';
    frame.replaceChildren(make('line', { class: 'axis', x1: 0, x2: width, y1: FLOOR, y2: FLOOR }));
    for (const v of [-3, -2, -1, 0, 1, 2, 3]) frame.append(make('text', { x: at(v), y: FLOOR + 18, 'text-anchor': 'middle', class: 'small' }, v > 0 ? '+' + v : v < 0 ? '−' + -v : '0'));
    frame.append(
      make('line', { class: 'zero', x1: at(0), x2: at(0), y1: TOP, y2: FLOOR }),
      make('line', { class: 'real', x1: at(GAP), x2: at(GAP), y1: TOP - 6, y2: FLOOR }),
      make('text', { x: at(GAP) + 6, y: TOP - 10 }, 'The real gap, 0.2'),
      make('text', { x: width / 2, y: H - 6, 'text-anchor': 'middle', class: 'small' }, 'Bot B’s lead over Bot A, in points a game'));
  }

  function drawDots() {
    circles.forEach((c, i) => {
      const gap = results[i];
      c.setAttribute('class', 'dot ' + (gap > 0 ? 'right' : gap < 0 ? 'wrong' : 'level'));
      c.style.transform = `translate(${at(gap)}px, ${heights[i]}px)`;
    });
  }

  function run() {
    results = heights.map(() => runTest(games));
    const wrong = results.filter(g => g < 0).length, level = results.filter(g => g === 0).length;
    buttons.forEach(b => b.setAttribute('aria-pressed', +b.dataset.games === games));
    const after = `After ${games.toLocaleString('en')} games each, `;
    text.textContent = wrong === 0 && level === 0 ? `${after}all 100 tests picked the right bot.`
      : `${after}the worse bot came out ahead in ${wrong} of 100 tests${level ? `, and ${level} ${level === 1 ? 'was' : 'were'} level` : ''}.`;
    tip.hidden = true;
    drawDots();
  }

  buttons.forEach(b => b.addEventListener('click', () => { games = +b.dataset.games; run(); }));
  document.getElementById('noise-again').addEventListener('click', run);

  // Point at a dot, or near one, to read it
  svg.addEventListener('pointermove', e => {
    const box = svg.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    let near = -1, best = 16 * 16;
    results.forEach((gap, i) => { const d = (at(gap) - x) ** 2 + (heights[i] - y) ** 2; if (d < best) { best = d; near = i; } });
    tip.hidden = near < 0;
    if (near < 0) return;
    const gap = results[near];
    tip.textContent = gap === 0 ? 'Level' : `Bot ${gap > 0 ? 'B' : 'A'} ahead by ${Math.abs(gap).toFixed(2)} points a game`;
    tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = e.clientY + 14 + 'px';
  });
  svg.addEventListener('pointerleave', () => tip.hidden = true);

  new ResizeObserver(() => { if (plot.clientWidth && plot.clientWidth !== width) { width = plot.clientWidth; drawFrame(); drawDots(); } }).observe(plot);
  width = plot.clientWidth;
  drawFrame();
  run();
})();

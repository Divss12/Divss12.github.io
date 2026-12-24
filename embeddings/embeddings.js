// Sentence embedding explorer.
// The model runs in the visitor's browser through Transformers.js. Nothing typed here is sent anywhere.
// The library comes from jsDelivr and the model files from Hugging Face, on the first comparison only.
(function () {
  const LIBRARY = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
  const MODEL = 'Xenova/all-MiniLM-L6-v2';

  const EXAMPLES = [
    ['Same meaning', 'The cat sat on the mat.', 'A kitten rested on the rug.'],
    ['Opposite opinions', 'I love this film.', 'I hate this film.'],
    ['Same word, two meanings', 'We had a picnic on the river bank.', 'I opened a savings account at the bank.'],
    ['Swapped word order', 'The dog bit the man.', 'The man bit the dog.'],
    ['Unrelated', 'The train leaves at nine.', 'Basil grows well in warm soil.']
  ];

  // Fixed sentences that give the map and the scale something to compare against.
  const TOPICS = {
    Animals: ['The puppy chased its tail.', 'Two birds built a nest in the tree.', 'Our cat sleeps most of the day.', 'Horses were grazing in the field.'],
    Food: ['She baked a loaf of bread.', 'This soup needs more salt.', 'We ordered pizza for dinner.', 'He chopped onions for the curry.'],
    Money: ['The bank raised its interest rates.', 'She saved part of her salary.', 'Share prices fell this morning.', 'He paid off his loan early.'],
    Travel: ['Our flight was delayed by two hours.', 'They took the train to the coast.', 'I packed my suitcase last night.', 'The hotel is close to the airport.']
  };
  const REFS = Object.entries(TOPICS).flatMap(([topic, list]) => list.map(text => ({ topic, text })));

  const $ = id => document.getElementById(id);
  const form = $('embed-form'), status = $('status'), progress = $('progress'), tip = $('tip');
  const cache = new Map();     // sentence -> vector
  let loading = null;          // promise for the model, kept so it loads once
  let ready = false, busy = false;
  let reference = null;        // reference vectors, map axes and averages
  let shown = null;            // the comparison currently on screen

  form.hidden = false;

  // ---------- Maths ----------
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  const mean = list => list.reduce((s, x) => s + x, 0) / list.length;
  const num = (x, places = 3) => x.toFixed(places).replace('-', '−');

  // Principal component analysis: finds the two directions along which the reference
  // sentences differ most. Those become the map's axes, so the map stays put as you type.
  function findAxes(vectors) {
    const size = vectors[0].length;
    const centre = Array.from({ length: size }, (_, i) => mean(vectors.map(v => v[i])));
    const rows = vectors.map(v => v.map((x, i) => x - centre[i]));
    const axes = [], spread = [];
    for (let k = 0; k < 2; k++) {
      let axis = Array.from({ length: size }, (_, i) => Math.sin(i * (k + 1) + 1));
      for (let step = 0; step < 300; step++) {
        const next = new Array(size).fill(0);
        for (const row of rows) { const w = dot(row, axis); for (let i = 0; i < size; i++) next[i] += w * row[i]; }
        for (const done of axes) { const w = dot(next, done); for (let i = 0; i < size; i++) next[i] -= w * done[i]; }
        const length = Math.sqrt(dot(next, next)) || 1;
        axis = next.map(x => x / length);
      }
      axes.push(axis);
      spread.push(rows.reduce((s, row) => s + dot(row, axis) ** 2, 0));
    }
    const total = rows.reduce((s, row) => s + dot(row, row), 0);
    return { place: v => { const c = v.map((x, i) => x - centre[i]); return axes.map(a => dot(c, a)); }, kept: (spread[0] + spread[1]) / total };
  }

  // ---------- Model ----------
  function loadModel() {
    if (!loading) {
      loading = (async () => {
        const { pipeline } = await import(LIBRARY);
        const files = {};
        return pipeline('feature-extraction', MODEL, {
          dtype: 'q8',   // numbers stored in 8 bits: a much smaller download, slightly less exact
          progress_callback: p => {
            if (p.status !== 'progress' || !p.total) return;
            files[p.file] = [p.loaded, p.total];
            const [got, all] = Object.values(files).reduce((s, f) => [s[0] + f[0], s[1] + f[1]], [0, 0]);
            progress.firstElementChild.style.width = `${Math.min(100, 100 * got / all)}%`;
            status.textContent = `Downloading the model: ${(got / 1e6).toFixed(1)} of ${(all / 1e6).toFixed(1)} MB`;
          }
        });
      })();
      loading.catch(() => { loading = null; });   // lets the visitor try again
    }
    return loading;
  }

  // One sentence at a time: in a batch, this compressed model's result for one
  // sentence can shift slightly depending on the others.
  async function embed(model, text) {
    if (!cache.has(text)) {
      const out = await model(text, { pooling: 'mean', normalize: true });
      cache.set(text, Array.from(out.data));
    }
    return cache.get(text);
  }

  async function loadReference(model) {
    if (reference) return;
    const vectors = [];
    for (const r of REFS) vectors.push(await embed(model, r.text));
    const same = [], different = [];
    for (let i = 0; i < REFS.length; i++) for (let j = i + 1; j < REFS.length; j++)
      (REFS[i].topic === REFS[j].topic ? same : different).push(dot(vectors[i], vectors[j]));
    reference = { vectors, ...findAxes(vectors), same: mean(same), different: mean(different) };
  }

  function tokensOf(model, text) {
    const ids = model.tokenizer.encode(text);
    const pieces = model.tokenizer.model.convert_ids_to_tokens(ids);
    return ids.map((id, i) => ({ id, piece: pieces[i] }));
  }

  // ---------- Drawing helpers ----------
  function el(name, attrs = {}, text) {
    const svg = ['svg', 'rect', 'circle', 'line', 'text', 'g'].includes(name);
    const node = svg ? document.createElementNS('http://www.w3.org/2000/svg', name) : document.createElement(name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function showTip(x, y, strong, rest) {
    tip.replaceChildren(el('strong', {}, strong), el('span', {}, rest));
    tip.hidden = false;
    const box = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(x + 12, innerWidth - box.width - 8))}px`;
    tip.style.top = `${y - box.height - 12 < 8 ? y + 18 : y - box.height - 12}px`;
  }
  const hideTip = () => { tip.hidden = true; };
  addEventListener('scroll', hideTip, { passive: true });

  // Blue = negative, grey = near zero, orange = positive.
  const colour = (x, max) => `color-mix(in srgb, var(${x < 0 ? '--accent-2' : '--accent'}) ${Math.round(100 * Math.min(1, Math.abs(x) / max))}%, var(--line))`;

  function drawStrip(id, values, max, label) {
    const box = $(id), columns = box.clientWidth < 480 ? 32 : 48;
    const cell = 12, rows = Math.ceil(values.length / columns);
    const svg = el('svg', { viewBox: `0 0 ${columns * cell} ${rows * cell}`, role: 'img', 'aria-label': `${label}: ${values.length} coloured squares. The values are in the table below.` });
    values.forEach((x, i) => {
      const r = el('rect', { x: (i % columns) * cell + .75, y: Math.floor(i / columns) * cell + .75, width: cell - 1.5, height: cell - 1.5, rx: 1.5 });
      r.style.fill = colour(x, max);
      svg.append(r);
    });
    let lit = null;
    const clear = () => { if (lit) lit.classList.remove('lit'); lit = null; hideTip(); };
    svg.addEventListener('pointermove', e => {
      const b = svg.getBoundingClientRect();
      const col = Math.floor((e.clientX - b.left) / b.width * columns), row = Math.floor((e.clientY - b.top) / b.height * rows);
      const i = row * columns + col;
      if (col < 0 || col >= columns || !(i in values)) return clear();
      if (lit) lit.classList.remove('lit');
      lit = svg.children[i]; lit.classList.add('lit');
      showTip(e.clientX, e.clientY, num(values[i], 4), `${label}, position ${i + 1}`);
    });
    svg.addEventListener('pointerleave', clear);
    box.replaceChildren(svg);
  }

  function drawScale() {
    const box = $('scale'), W = Math.max(260, box.clientWidth), pad = 8;
    const at = v => pad + Math.max(0, Math.min(1, v)) * (W - 2 * pad);
    const svg = el('svg', { viewBox: `0 0 ${W} 92`, role: 'img', 'aria-label': `Scale from 0 to 1. Your pair ${num(shown.score)}, reference pairs on different topics average ${num(reference.different)}, on the same topic ${num(reference.same)}.` });
    svg.append(el('rect', { x: pad, y: 26, width: W - 2 * pad, height: 8, rx: 4, class: 'track' }));
    [['Different topics', reference.different, 74], ['Same topic', reference.same, 56]].forEach(([name, v, y]) => {
      svg.append(el('line', { x1: at(v), x2: at(v), y1: 22, y2: y, class: 'tick' }));
      svg.append(el('text', { x: at(v) + 5, y, class: 'small' }, `${name}, average ${num(v, 2)}`));
    });
    svg.append(el('circle', { cx: at(shown.score), cy: 30, r: 8, class: 'you' }));
    svg.append(el('text', { x: at(shown.score), y: 14, class: 'strong', 'text-anchor': shown.score > .85 ? 'end' : shown.score < .15 ? 'start' : 'middle' }, 'Your pair'));
    svg.append(el('text', { x: W - pad, y: 52, class: 'small', 'text-anchor': 'end' }, '1'));
    box.replaceChildren(svg);
  }

  function drawMap() {
    const box = $('map'), W = Math.max(280, box.clientWidth), H = Math.round(Math.max(300, Math.min(420, W * .72))), pad = 34;
    const refs = reference.vectors.map(reference.place);
    const yours = [shown.a, shown.b].map(reference.place);
    const all = [...refs, ...yours];
    const range = k => [Math.min(...all.map(p => p[k])), Math.max(...all.map(p => p[k]))];
    const [x0, x1] = range(0), [y0, y1] = range(1);
    // One scale for both directions, so distances aren't stretched one way.
    const scale = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (y1 - y0));
    const at = p => [W / 2 + (p[0] - (x0 + x1) / 2) * scale, H / 2 - (p[1] - (y0 + y1) / 2) * scale];
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Map of the reference sentences and your two sentences' });

    const point = (p, cls, r, title, text) => {
      const g = el('g', { tabindex: 0, role: 'img', 'aria-label': `${title}: ${text}`, class: 'point' });
      g.append(el('circle', { cx: p[0], cy: p[1], r: 13, class: 'hit' }), el('circle', { cx: p[0], cy: p[1], r, class: cls }));
      g.addEventListener('pointermove', e => showTip(e.clientX, e.clientY, text, title));
      g.addEventListener('pointerleave', hideTip);
      g.addEventListener('focus', () => { const b = g.getBoundingClientRect(); showTip(b.right, b.top, text, title); });
      g.addEventListener('blur', hideTip);
      return g;
    };
    const labels = [], placed = [];   // each box: centre x, centre y, half width, half height
    const dots = [...refs.map(p => [...at(p), 0, 0]), ...yours.map(p => [...at(p), 14, 2])];
    Object.keys(TOPICS).forEach(topic => {
      const pts = refs.filter((_, i) => REFS[i].topic === topic).map(at);
      const mid = [mean(pts.map(p => p[0])), mean(pts.map(p => p[1]))];
      pts.forEach(p => svg.append(el('line', { x1: mid[0], y1: mid[1], x2: p[0], y2: p[1], class: 'spoke' })));
      // Put the topic name at the spot near the group's middle that covers no dots, if there is one.
      const half = topic.length * 4 + 8, taken = [...dots, ...placed];
      let best = null;
      for (let dy = -60; dy <= 60; dy += 6) for (let dx = -60; dx <= 60; dx += 6) {
        const x = mid[0] + dx, y = mid[1] + dy;
        if (x < half || x > W - half || y < 14 || y > H - 8) continue;
        const covered = taken.filter(p => Math.abs(p[0] - x) < half + p[2] && Math.abs(p[1] - y) < 14 + p[3]).length;
        const cost = covered * 1000 + Math.hypot(dx, dy);
        if (!best || cost < best.cost) best = { x, y, cost };
      }
      placed.push([best.x, best.y, half, 8]);
      labels.push(el('text', { x: best.x, y: best.y + 4, class: 'topic', 'text-anchor': 'middle' }, topic));
    });
    refs.forEach((p, i) => svg.append(point(at(p), 'ref', 5, REFS[i].topic, REFS[i].text)));
    svg.append(...labels);
    yours.forEach((p, i) => {
      const [x, y] = at(p);
      svg.append(point([x, y], 'you', 7, `Sentence ${i + 1}`, [shown.s1, shown.s2][i]));
      // 1 is labelled on the left and 2 on the right, so both stay readable when the dots overlap.
      svg.append(el('text', { x: x + (i ? 11 : -11), y: y + 5, class: 'strong halo', 'text-anchor': i ? 'start' : 'end' }, String(i + 1)));
    });
    box.replaceChildren(svg);
    $('map-note').textContent = `The map keeps ${Math.round(reference.kept * 100)}% of the variation between the reference sentences. The rest is lost by squeezing 384 numbers into 2.`;
  }

  function drawText() {
    const { a, b, score, product } = shown;
    $('score').textContent = num(score);
    const { same, different } = reference;
    $('score-note').textContent = score > .999 ? 'To this model, these two sentences are the same.'
      : score > same ? 'Closer than the average pair of reference sentences on the same topic.'
      : score > different ? 'Between the averages for reference pairs on different topics and on the same topic.'
      : 'No closer than the average pair of reference sentences on different topics.';
    const helped = product.filter(x => x > 0).reduce((s, x) => s + x, 0);
    $('product-note').textContent = `Each square here is sentence 1's number times sentence 2's. Orange squares are where the vectors agree (adding ${num(helped)}), blue where they disagree (${num(score - helped)}). Added together, all 384 give the similarity: ${num(score)}. This row has its own colour scale, because the products are much smaller.`;

    $('numbers').replaceChildren(...a.map((x, i) => {
      const row = el('tr');
      row.append(el('td', {}, i + 1), el('td', {}, num(x, 4)), el('td', {}, num(b[i], 4)), el('td', {}, num(product[i], 5)));
      return row;
    }));
    $('nearest').replaceChildren(...[a, b].map((v, k) => {
      const table = el('table'), head = el('tr'), body = el('tbody');
      head.append(el('th', {}, `To sentence ${k + 1}`), el('th', {}, 'Score'));
      reference.vectors.map((r, i) => ({ text: REFS[i].text, s: dot(v, r) })).sort((p, q) => q.s - p.s).slice(0, 3).forEach(n => {
        const row = el('tr'); row.append(el('td', {}, n.text), el('td', {}, num(n.s, 2))); body.append(row);
      });
      const thead = el('thead'); thead.append(head); table.append(thead, body);
      return table;
    }));
    [['tokens-a', shown.t1], ['tokens-b', shown.t2]].forEach(([id, list]) => $(id).replaceChildren(...list.map(t => {
      const chip = el('span', { class: 'token' }); chip.append(el('b', {}, t.piece), el('small', {}, t.id)); return chip;
    })));
    $('copy-note').textContent = '';
  }

  function drawCharts() {
    if (!shown) return;
    hideTip();
    const biggest = list => Math.max(...list.map(Math.abs));
    const max = Math.max(biggest(shown.a), biggest(shown.b));
    drawScale();
    drawStrip('strip-a', shown.a, max, 'Sentence 1');
    drawStrip('strip-b', shown.b, max, 'Sentence 2');
    drawStrip('strip-p', shown.product, biggest(shown.product), 'Product');
    drawMap();
  }

  // ---------- Controls ----------
  async function compare() {
    if (busy) return;
    const s1 = $('s1').value.trim(), s2 = $('s2').value.trim();
    if (!s1 || !s2) { status.textContent = 'Type something in both boxes first.'; return; }
    busy = true; $('compare').disabled = true;
    try {
      if (!ready) { status.textContent = 'Loading the model…'; progress.hidden = false; }
      const model = await loadModel();
      progress.hidden = true;
      status.textContent = 'Working…';
      await loadReference(model);
      const a = await embed(model, s1), b = await embed(model, s2);
      shown = { s1, s2, a, b, score: dot(a, b), product: a.map((x, i) => x * b[i]), t1: tokensOf(model, s1), t2: tokensOf(model, s2) };
      ready = true;
      $('results').hidden = false;
      drawText(); drawCharts();
      markStale();
    } catch (error) {
      console.error(error);
      status.textContent = `That didn't work: ${error.message}. Check your connection and press Compare to try again.`;
    } finally {
      progress.hidden = true; busy = false; $('compare').disabled = false;
    }
  }
  // Fades the results when the boxes no longer match them.
  function markStale() {
    if (!shown) return;
    const stale = $('s1').value.trim() !== shown.s1 || $('s2').value.trim() !== shown.s2;
    $('results').classList.toggle('stale', stale);
    status.textContent = stale ? 'Sentences changed. Press Compare to update the results.' : `Done. Similarity: ${num(shown.score)}. Details below.`;
  }

  form.addEventListener('submit', e => { e.preventDefault(); compare(); });
  [$('s1'), $('s2')].forEach(i => i.addEventListener('input', () => { if (!busy) markStale(); }));
  EXAMPLES.forEach(([name, s1, s2]) => {
    const b = el('button', { type: 'button' }, name);
    b.addEventListener('click', () => {
      if (busy) return;
      $('s1').value = s1; $('s2').value = s2;
      if (ready) compare();   // before the first run, wait for Compare so no download starts by surprise
      else status.textContent = 'Example filled in. Press Compare to download the model and run it.';
    });
    $('examples').append(b);
  });
  $('copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify({ [`1: ${shown.s1}`]: shown.a, [`2: ${shown.s2}`]: shown.b }));
      $('copy-note').textContent = 'Copied.';
    } catch { $('copy-note').textContent = "Your browser didn't allow copying."; }
  });
  let lastWidth = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== lastWidth) { lastWidth = innerWidth; drawCharts(); } });
})();

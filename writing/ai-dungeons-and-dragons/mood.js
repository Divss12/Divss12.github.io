// "Change their mood": a first-pass re-creation of how AI D&D picked portraits.
// The original used a local sentiment model and Stable Diffusion portraits.
// This version uses a tiny word list and a drawn stand-in face, and says so on the page.
(function () {
  const root = document.getElementById('mood-demo');
  if (!root) return;
  root.hidden = false;

  const POS = ['save','saved','thank','thanks','love','great','glad','hero','friend','welcome','happy','wonderful','good','kind','safe','reward','celebrate','yes','beautiful','brave'];
  const NEG = ['get out','out','hate','die','kill','leave','never','angry','thief','liar','curse','dead','danger','go away','no','stupid','fear','afraid','attack','betray'];
  const MOODS = {
    joy:     { label: 'Joyful',  mouth: 'M38 66 Q50 80 62 66', brow: [0, 0] },
    calm:    { label: 'Neutral', mouth: 'M40 70 L60 70',        brow: [0, 0] },
    worried: { label: 'Worried', mouth: 'M40 72 Q50 66 60 72',  brow: [8, -8] },
    angry:   { label: 'Angry',   mouth: 'M38 74 Q50 62 62 74',  brow: [-12, 12] }
  };

  // Score a line from -1 (negative) to +1 (positive).
  function score(text) {
    const t = ' ' + text.toLowerCase().replace(/[^a-z' ]/g, ' ') + ' ';
    let s = 0;
    POS.forEach(w => { if (t.includes(' ' + w + ' ')) s += 1; });
    NEG.forEach(w => { if (t.includes(' ' + w + ' ')) s -= 1; });
    if (/!/.test(text)) s *= 1.3;
    return Math.max(-1, Math.min(1, s / 2));
  }
  function moodFor(s) {
    if (s > 0.25) return 'joy';
    if (s < -0.5) return 'angry';
    if (s < -0.1) return 'worried';
    return 'calm';
  }

  // A seeded random generator, so the same seed always draws the same face.
  function rng(seed) { return function () { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }; }
  function face(mood, seed, size) {
    const r = rng(seed);
    const w = 30 + r() * 8, h = 36 + r() * 8;           // face shape
    const eyeGap = 10 + r() * 5, eyeY = 46 + r() * 4;   // eye spacing
    const hue = Math.floor(20 + r() * 25);               // skin tone
    const hair = ['#3b2a20', '#6b4423', '#1f1f1f', '#a0522d'][Math.floor(r() * 4)];
    const m = MOODS[mood];
    return `<svg viewBox="0 0 100 110" width="${size}" height="${size * 1.1}" role="img" aria-label="${m.label} face">
      <ellipse cx="50" cy="58" rx="${w}" ry="${h}" fill="hsl(${hue},45%,72%)" stroke="currentColor" stroke-opacity=".3"/>
      <path d="M${50 - w} 50 Q50 ${10 + r() * 8} ${50 + w} 50 Q50 30 ${50 - w} 50" fill="${hair}"/>
      <circle cx="${50 - eyeGap}" cy="${eyeY}" r="3" fill="#222"/><circle cx="${50 + eyeGap}" cy="${eyeY}" r="3" fill="#222"/>
      <line x1="${50 - eyeGap - 6}" y1="${eyeY - 8 + m.brow[0] / 3}" x2="${50 - eyeGap + 6}" y2="${eyeY - 8 - m.brow[0] / 3}" stroke="#222" stroke-width="2"/>
      <line x1="${50 + eyeGap - 6}" y1="${eyeY - 8 + m.brow[1] / 3}" x2="${50 + eyeGap + 6}" y2="${eyeY - 8 - m.brow[1] / 3}" stroke="#222" stroke-width="2"/>
      <path d="${m.mouth}" fill="none" stroke="#222" stroke-width="2.5" stroke-linecap="round"/>
    </svg>`;
  }

  const portrait = root.querySelector('.portrait');
  const strip = root.querySelector('.strip');
  const input = root.querySelector('input');
  const bar = root.querySelector('.bar > span');
  const explain = root.querySelector('.explain');
  const seedBtn = root.querySelector('.seed-toggle');
  const SEED = 42;
  let sameSeed = true;
  let current = 'calm';

  function drawStrip() {
    strip.innerHTML = Object.keys(MOODS).map((k, i) =>
      `<figure style="margin:0;text-align:center">${face(k, sameSeed ? SEED : SEED + 17 * (i + 1), 70)}<figcaption style="font-size:.78rem">${MOODS[k].label}</figcaption></figure>`
    ).join('');
    seedBtn.setAttribute('aria-pressed', String(sameSeed));
    seedBtn.textContent = sameSeed ? 'Same seed: on' : 'Same seed: off';
    root.querySelector('.seed-note').textContent = sameSeed
      ? 'Same prompt, same seed, only the expression changes: it is clearly one character.'
      : 'Same prompt, random seeds: the face drifts, so it no longer looks like one character.';
  }
  function update(text) {
    const s = score(text);
    current = moodFor(s);
    portrait.innerHTML = face(current, SEED, 140);
    bar.style.width = Math.round((s + 1) * 50) + '%';
    explain.textContent = text
      ? `Sentiment ${s >= 0 ? '+' : ''}${s.toFixed(2)} → ${MOODS[current].label.toLowerCase()} portrait.`
      : 'Type a line or pick one below.';
  }

  input.addEventListener('input', () => update(input.value));
  root.querySelectorAll('.example').forEach(b => b.addEventListener('click', () => { input.value = b.textContent; update(input.value); }));
  seedBtn.addEventListener('click', () => { sameSeed = !sameSeed; drawStrip(); });
  drawStrip();
  update('');
})();

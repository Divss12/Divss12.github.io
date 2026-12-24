// "Follow one signal": a first-pass explainer of the EEG pipeline.
// Every signal here is simulated in the browser. Nothing comes from the study.
(function () {
  const root = document.getElementById('signal-demo');
  if (!root) return;
  root.hidden = false;

  const FS = 128, N = 256;                      // 128 samples a second, 2-second window
  const C3 = '#1d6fa5', C4 = '#d97706';         // blue = left side, orange = right side (colour-blind safe)
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || '#888';

  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r()); }

  // Simulate one channel. dropMu < 1 means the mu/beta rhythm quietens (desynchronises).
  function channel(r, dropMu, noise, artefacts) {
    const mu = 9 + r() * 3, beta = 18 + r() * 6, ph1 = r() * 6.28, ph2 = r() * 6.28;
    const blinks = artefacts ? [0.3 + r() * 0.5, 1.2 + r() * 0.6] : [];
    const out = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const t = i / FS;
      let v = 2.0 * dropMu * Math.sin(2 * Math.PI * mu * t + ph1)
            + 0.8 * dropMu * Math.sin(2 * Math.PI * beta * t + ph2)
            + noise * gauss(r);
      if (artefacts) {
        v += 3 * Math.sin(2 * Math.PI * 0.4 * t);                                  // slow drift
        blinks.forEach(b => { v += 12 * Math.exp(-Math.pow((t - b) / 0.06, 2)); }); // blink spikes
      }
      out[i] = v;
    }
    return out;
  }
  // Imagining LEFT quietens the RIGHT side (C4), and the other way round.
  function trial(cue, seed, noise, artefacts) {
    const r = rng(seed);
    const d3 = cue === 'right' ? 0.35 : 1, d4 = cue === 'left' ? 0.35 : 1;
    return { c3: channel(r, d3, noise, artefacts), c4: channel(r, d4, noise, artefacts) };
  }
  // Power at each frequency from 1 to 40 Hz (a plain discrete Fourier transform).
  function spectrum(x) {
    const out = [];
    for (let f = 1; f <= 40; f += 0.5) {
      let re = 0, im = 0;
      for (let i = 0; i < N; i++) { const a = 2 * Math.PI * f * i / FS; re += x[i] * Math.cos(a); im -= x[i] * Math.sin(a); }
      out.push({ f, p: (re * re + im * im) / N });
    }
    return out;
  }
  const bandPower = (x, lo, hi) => spectrum(x).filter(s => s.f >= lo && s.f <= hi).reduce((a, s) => a + s.p, 0);

  // Canvas helper that stays sharp on phones.
  function setup(canvas, h) {
    const w = canvas.clientWidth || 600, dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '12px ' + css('--font-body'); return { ctx, w, h };
  }
  function drawTrace(canvas, sig, h) {
    const { ctx, w } = setup(canvas, h || 170);
    ctx.clearRect(0, 0, w, canvas.height);
    [['C3 (left side)', sig.c3, C3, 0.28], ['C4 (right side)', sig.c4, C4, 0.75]].forEach(([name, x, col, mid]) => {
      const y0 = (h || 170) * mid, sc = (h || 170) / 60;
      ctx.strokeStyle = col; ctx.lineWidth = 1.4; ctx.beginPath();
      for (let i = 0; i < N; i++) { const px = i / (N - 1) * w, py = y0 - x[i] * sc; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.stroke(); ctx.fillStyle = col; ctx.fillText(name, 4, y0 - 20);
    });
  }

  const els = {
    canvas: root.querySelector('.trace'), extra: root.querySelector('.extra'),
    explain: root.querySelector('.step-explain'), head: root.querySelector('.head'),
    steps: root.querySelectorAll('.step'), cues: root.querySelectorAll('.cue')
  };
  let step = 'raw', cue = 'left';
  const SEED = 7;

  function drawHead(sig) {
    const p3 = bandPower(sig.c3, 8, 13), p4 = bandPower(sig.c4, 8, 13), m = Math.max(p3, p4);
    const op = p => (0.15 + 0.85 * p / m).toFixed(2);
    els.head.innerHTML = `<svg viewBox="0 0 160 150" role="img" aria-label="Head map: mu power C3 ${Math.round(p3 / m * 100)}%, C4 ${Math.round(p4 / m * 100)}% of the larger">
      <circle cx="80" cy="80" r="62" fill="none" stroke="currentColor" stroke-opacity=".4"/>
      <path d="M72 18 L80 6 L88 18" fill="none" stroke="currentColor" stroke-opacity=".4"/>
      <circle cx="48" cy="80" r="16" fill="${C3}" fill-opacity="${op(p3)}"/><text x="48" y="84" text-anchor="middle" font-size="11" fill="currentColor">C3</text>
      <circle cx="112" cy="80" r="16" fill="${C4}" fill-opacity="${op(p4)}"/><text x="112" y="84" text-anchor="middle" font-size="11" fill="currentColor">C4</text>
      <text x="80" y="146" text-anchor="middle" font-size="10" fill="currentColor">Fainter = quieter mu rhythm</text></svg>`;
  }

  function render() {
    els.steps.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.step === step)));
    els.cues.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cue === cue)));
    els.extra.innerHTML = '';
    const raw = trial(cue, SEED, 1.0, true), clean = trial(cue, SEED, 1.0, false);
    drawHead(clean);
    const cueText = { left: 'imagining a left push', right: 'imagining a right push', rest: 'resting' }[cue];

    if (step === 'raw') {
      drawTrace(els.canvas, raw);
      els.explain.textContent = `Raw recording while ${cueText}. The big spikes are blinks and the slow wave is drift. Both are far larger than the brain rhythm we want.`;
    } else if (step === 'clean') {
      drawTrace(els.canvas, clean);
      els.explain.textContent = 'Blinks and drift removed (independent component analysis does this on the real data). What is left is the brain rhythm plus noise.';
    } else if (step === 'filter') {
      drawTrace(els.canvas, clean, 120);
      const wrap = document.createElement('div');
      wrap.innerHTML = `<label for="freq">Look at one frequency: <strong class="fval">10</strong> Hz</label>
        <div class="row"><input id="freq" type="range" min="1" max="40" step="0.5" value="10"></div>
        <canvas class="spec" aria-label="Power at each frequency for C3 and C4"></canvas><p class="explain freq-read" aria-live="polite"></p>`;
      els.extra.appendChild(wrap);
      const s3 = spectrum(clean.c3), s4 = spectrum(clean.c4), mx = Math.max(...s3.map(s => s.p), ...s4.map(s => s.p));
      const slider = wrap.querySelector('input'), spec = wrap.querySelector('.spec');
      const draw = () => {
        const f = +slider.value; wrap.querySelector('.fval').textContent = f;
        const { ctx, w, h } = setup(spec, 150); ctx.clearRect(0, 0, w, h);
        const x = fr => (fr - 1) / 39 * (w - 10) + 5;
        [[8, 13, 'mu'], [13, 30, 'beta']].forEach(([lo, hi, nm]) => {
          ctx.fillStyle = 'rgba(128,128,128,.14)'; ctx.fillRect(x(lo), 0, x(hi) - x(lo), h - 16);
          ctx.fillStyle = css('--muted'); ctx.fillText(nm, x(lo) + 3, 12);
        });
        [[s3, C3], [s4, C4]].forEach(([s, col]) => {
          ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.beginPath();
          s.forEach((p, i) => { const px = x(p.f), py = (h - 16) - p.p / mx * (h - 30); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); ctx.stroke();
        });
        ctx.strokeStyle = css('--text'); ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x(f), 0); ctx.lineTo(x(f), h - 16); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = css('--muted'); [1, 10, 20, 30, 40].forEach(t => ctx.fillText(t + ' Hz', x(t) - 8, h - 2));
        const i = Math.round((f - 1) * 2), a = s3[i].p, b = s4[i].p;
        wrap.querySelector('.freq-read').textContent = `At ${f} Hz: C3 (blue) ${Math.round(a / mx * 100)}, C4 (orange) ${Math.round(b / mx * 100)}, out of 100.`;
      };
      slider.addEventListener('input', draw); draw();
      els.explain.textContent = cue === 'rest'
        ? 'At rest, both sides show a strong mu peak around 10 Hz. Switch to left or right imagery and watch one side drop.'
        : `While ${cueText}, the mu peak drops on the ${cue === 'left' ? 'right side (C4)' : 'left side (C3)'}: the opposite side of the brain. A band-pass filter keeps just these frequencies.`;
    } else if (step === 'features') {
      drawTrace(els.canvas, clean, 120);
      const wrap = document.createElement('div');
      wrap.innerHTML = `<div class="row"><button type="button" class="mix" aria-pressed="false">CSP-style mix: off</button></div>
        <svg class="scatter" style="max-width:420px" viewBox="0 0 320 240" role="img" aria-label="Scatter of 40 simulated blocks, left and right"></svg>`;
      els.extra.appendChild(wrap);
      // 20 left and 20 right blocks, as mu power on each side (with heavy person-to-person noise).
      const pts = []; const r = rng(99);
      for (let k = 0; k < 40; k++) {
        const left = k % 2 === 0, base = 0.3 + r() * 2.2;             // overall loudness varies a lot between people
        const a = base * (left ? 1 : 0.6) * (1 + 0.12 * gauss(r)), b = base * (left ? 0.6 : 1) * (1 + 0.12 * gauss(r));
        pts.push({ left, a, b });
      }
      const btn = wrap.querySelector('.mix'), svg = wrap.querySelector('.scatter');
      let mixed = false;
      const draw = () => {
        btn.setAttribute('aria-pressed', String(mixed)); btn.textContent = mixed ? 'CSP-style mix: on' : 'CSP-style mix: off';
        // The mix: compare the two sides (difference) against overall loudness (sum).
        const P = pts.map(p => mixed ? { ...p, x: (p.a - p.b) / (p.a + p.b), y: (p.a + p.b) / 2 } : { ...p, x: p.a, y: p.b });
        const xs = P.map(p => p.x), ys = P.map(p => p.y);
        const sx = v => 30 + (v - Math.min(...xs)) / (Math.max(...xs) - Math.min(...xs)) * 270;
        const sy = v => 215 - (v - Math.min(...ys)) / (Math.max(...ys) - Math.min(...ys)) * 185;
        svg.innerHTML = P.map(p => p.left
          ? `<circle cx="${sx(p.x)}" cy="${sy(p.y)}" r="5" fill="${C3}"/>`
          : `<rect x="${sx(p.x) - 4.5}" y="${sy(p.y) - 4.5}" width="9" height="9" fill="${C4}"/>`).join('')
          + `<text x="160" y="236" text-anchor="middle" font-size="11" fill="currentColor">${mixed ? 'Left side vs right side, after the mix' : 'Mu power at C3'}</text>`
          + `<text x="10" y="110" font-size="11" fill="currentColor" transform="rotate(-90 10 110)" text-anchor="middle">${mixed ? 'Overall loudness' : 'Mu power at C4'}</text>`
          + `<circle cx="36" cy="10" r="5" fill="${C3}"/><text x="46" y="14" font-size="11" fill="currentColor">left (circles)</text><rect x="126" y="5" width="9" height="9" fill="${C4}"/><text x="139" y="14" font-size="11" fill="currentColor">right (squares)</text>`;
      };
      btn.addEventListener('click', () => { mixed = !mixed; draw(); }); draw();
      els.explain.textContent = 'Each dot is one simulated block. Raw power overlaps because some people are just "louder" than others. A spatial mix, like common spatial patterns, compares the two sides instead, and the clouds pull apart left to right.';
    } else if (step === 'decide') {
      drawTrace(els.canvas, clean, 120);
      game();
      els.explain.textContent = 'Now you be the classifier. Each round shows a fresh, noisier simulated block.';
    }
  }

  function game() {
    const wrap = document.createElement('div');
    wrap.innerHTML = `<h3 style="margin-top:12px">Beat the classifier</h3>
      <p class="explain round" aria-live="polite"></p><canvas class="gtrace" aria-label="Simulated block to classify"></canvas>
      <div class="row"><button type="button" data-g="left">Left</button><button type="button" data-g="right">Right</button></div>
      <p class="explain gresult" aria-live="polite"></p>`;
    els.extra.appendChild(wrap);
    let round = 0, you = 0, clf = 0, cur = null;
    const next = () => {
      if (round === 10) {
        wrap.querySelector('.round').textContent = `Final score: you ${you}/10, classifier ${clf}/10.`;
        wrap.querySelector('.gresult').textContent = 'Real EEG is noisier still and differs from person to person, which is why each new user needs a short calibration.';
        wrap.querySelectorAll('[data-g]').forEach(b => b.disabled = true);
        const again = document.createElement('button'); again.type = 'button'; again.textContent = 'Play again';
        again.addEventListener('click', () => { wrap.remove(); game(); }); wrap.appendChild(again);
        return;
      }
      const c = Math.random() < 0.5 ? 'left' : 'right';
      cur = { cue: c, sig: trial(c, 1000 + Math.floor(Math.random() * 1e6), 3.2, false) };
      drawTrace(wrap.querySelector('.gtrace'), cur.sig, 140);
      wrap.querySelector('.round').textContent = `Round ${round + 1} of 10. Which side is quieter in the 8 to 13 Hz rhythm?`;
    };
    wrap.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => {
      const guess = b.dataset.g;
      const p3 = bandPower(cur.sig.c3, 8, 13), p4 = bandPower(cur.sig.c4, 8, 13);
      const pred = p4 < p3 ? 'left' : 'right';              // quieter right side means left imagery
      if (guess === cur.cue) you++; if (pred === cur.cue) clf++; round++;
      wrap.querySelector('.gresult').textContent = `It was ${cur.cue}. You said ${guess}; the classifier said ${pred}. Score: you ${you}, classifier ${clf}.`;
      next();
    }));
    next();
  }

  els.steps.forEach(b => b.addEventListener('click', () => { step = b.dataset.step; render(); }));
  els.cues.forEach(b => b.addEventListener('click', () => { cue = b.dataset.cue; render(); }));
  window.addEventListener('resize', () => { clearTimeout(window.__sr); window.__sr = setTimeout(render, 200); });
  render();
})();

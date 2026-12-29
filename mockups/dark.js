// Background layer. Three of the patterns come from projects on the page:
// Conway's Game of Life, the EEG study and Deep Space Dash.
(() => {
  const root = document.documentElement, canvas = document.getElementById("backdrop"), ctx = canvas.getContext("2d");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let W, H, neon, neon2, strength, pattern = "none", last = 0, state = {}, pointer = { x: -999, y: -999 };
  const ink = (rgb, a) => `rgb(${rgb} / ${a * strength})`;

  const patterns = {
    none() {},

    // Fine grid that brightens near the pointer
    grid() {
      const size = 48, shift = -(scrollY * .25) % size;
      const lines = style => { ctx.strokeStyle = style; ctx.lineWidth = 1; ctx.beginPath();
        for (let x = .5; x < W; x += size) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
        for (let y = shift + .5; y < H; y += size) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke(); };
      lines(ink(neon, .5));
      const glow = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 260);
      glow.addColorStop(0, ink(neon, 2.6)); glow.addColorStop(1, ink(neon, 0)); lines(glow);
    },

    // Conway's Game of Life, running slowly
    cells(t) {
      const size = 24, w = Math.ceil(W / size), h = Math.ceil(H / size), s = state;
      if (s.w !== w || s.h !== h) { s.w = w; s.h = h; s.now = Uint8Array.from({ length: w * h }, () => Math.random() < .1); s.heat = new Float32Array(w * h); s.next = t; }
      if (t >= s.next) {
        s.next = t + 420;
        const n = new Uint8Array(w * h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          let c = 0;
          for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (i || j) c += s.now[(y + j + h) % h * w + (x + i + w) % w];
          n[y * w + x] = c === 3 || (c === 2 && s.now[y * w + x]);
        }
        // Drop in a few new cells so the pattern never settles
        const x0 = Math.random() * w | 0, y0 = Math.random() * h | 0;
        [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]].forEach(([i, j]) => n[(y0 + j) % h * w + (x0 + i) % w] = 1);
        s.now = n;
      }
      for (let i = 0; i < s.heat.length; i++) {
        s.heat[i] += (s.now[i] - s.heat[i]) * .12;
        if (s.heat[i] > .03) { ctx.fillStyle = ink(i % 7 ? neon : neon2, s.heat[i] * .5); ctx.fillRect(i % w * size + 1, (i / w | 0) * size + 1, size - 2, size - 2); }
      }
    },

    // Slow EEG-style traces
    waves(t) {
      const rows = Math.max(6, Math.round(H / 95));
      for (let r = 0; r < rows; r++) {
        ctx.beginPath(); ctx.strokeStyle = ink(r % 3 === 1 ? neon2 : neon, 1.5); ctx.lineWidth = 1.5;
        for (let x = 0; x <= W; x += 3) {
          const p = x * .011 + t * .00022 + r * 2.1, burst = Math.max(0, Math.sin(p * .55 + r)) ** 3;
          const y = (r + .5) * H / rows + Math.sin(p * 1.3) * 7 + Math.sin(x * .13 + t * .0012 + r) * 20 * burst;
          x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
    },

    // Pixel stars, as in Deep Space Dash. Nearer ones move faster.
    stars(t) {
      state.stars ??= Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), z: 1 + Math.random() * 3 | 0, p: Math.random() * 6 }));
      for (const s of state.stars) {
        const y = ((s.y * H + t * .006 * s.z - scrollY * .06 * s.z) % H + H) % H, x = s.x * W | 0, a = (.9 + 2.2 * s.z / 3) * (.65 + .35 * Math.sin(t * .0012 + s.p)), k = s.z + 1;
        ctx.fillStyle = ink(s.p > 4 ? neon2 : s.p > 2 ? neon : "215 228 255", a); ctx.fillRect(x, y | 0, k, k);
        if (s.z === 3 && s.p > 4.6) { ctx.fillRect(x - k, y | 0, k, k); ctx.fillRect(x + k, y | 0, k, k); ctx.fillRect(x, (y | 0) - k, k, k); ctx.fillRect(x, (y | 0) + k, k, k); }
      }
    }
  };

  const draw = t => { ctx.clearRect(0, 0, W, H); patterns[pattern](t); };
  function setup() {
    const css = getComputedStyle(root), dpr = Math.min(devicePixelRatio || 1, 2);
    neon = css.getPropertyValue("--neon").trim(); neon2 = css.getPropertyValue("--neon-2").trim(); strength = +css.getPropertyValue("--pattern");
    W = innerWidth; H = innerHeight; canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (pattern !== root.dataset.background) { pattern = root.dataset.background; state = {}; }
    if (pattern === "cells") for (let i = 0; i < 25; i++) draw(i * 500);
    if (state.next) state.next = 0;
    draw(performance.now());
  }
  const moving = () => root.dataset.motion === "on" && !calm.matches;
  (function tick(t = 0) {
    if (t - last > 32 && (moving() || pattern === "grid")) { last = t; draw(t); }
    requestAnimationFrame(tick);
  })();
  addEventListener("resize", setup);
  addEventListener("pointermove", e => { pointer = { x: e.clientX, y: e.clientY }; });

  // Switcher. Choices are kept in the address so a combination can be bookmarked.
  const form = document.querySelector(".switcher"), query = new URLSearchParams(location.search);
  if (calm.matches) root.dataset.motion = "off";
  for (const name of new Set([...form.elements].map(i => i.name).filter(Boolean))) {
    const wanted = [...form.elements[name]].find(i => i.value === query.get(name));
    if (wanted) root.dataset[name] = wanted.value;
    form.elements[name].value = root.dataset[name];
  }
  form.addEventListener("change", e => {
    root.dataset[e.target.name] = e.target.value; query.set(e.target.name, e.target.value);
    try { history.replaceState(null, "", "?" + query + location.hash); } catch {}
    setup();
  });
  setup();
})();

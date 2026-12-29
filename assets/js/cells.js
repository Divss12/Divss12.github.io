// Page background: Conway's Game of Life, running slowly behind everything.
// Colours and strength come from --neon, --neon-2 and --pattern in index.css.
// Stays still for visitors who ask their device for less motion.
(() => {
  const SIZE = 24, STEP = 420;   // cell width in pixels, milliseconds per generation
  const canvas = document.getElementById("backdrop"), ctx = canvas.getContext("2d");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const css = getComputedStyle(document.documentElement);
  const neon = css.getPropertyValue("--neon").trim(), neon2 = css.getPropertyValue("--neon-2").trim();
  const strength = +css.getPropertyValue("--pattern") * .5;
  let W, H, w, h, cells, heat, next = 0, last = 0;

  function step() {
    const n = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let c = 0;
      for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (i || j) c += cells[(y + j + h) % h * w + (x + i + w) % w];
      n[y * w + x] = c === 3 || (c === 2 && cells[y * w + x]);
    }
    // Drop in a glider so the pattern never settles
    const x0 = Math.random() * w | 0, y0 = Math.random() * h | 0;
    [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]].forEach(([i, j]) => n[(y0 + j) % h * w + (x0 + i) % w] = 1);
    cells = n;
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    for (let i = 0; i < heat.length; i++) {
      heat[i] += (cells[i] - heat[i]) * .12;   // cells fade in and out
      if (heat[i] < .03) continue;
      ctx.fillStyle = `rgb(${i % 7 ? neon : neon2} / ${heat[i] * strength})`;
      ctx.fillRect(i % w * SIZE + 1, (i / w | 0) * SIZE + 1, SIZE - 2, SIZE - 2);
    }
  }

  function setup() {
    // The canvas is as tall as the largest viewport, so a phone's address bar
    // sliding away while scrolling does not restart the pattern.
    if (canvas.clientWidth === W && canvas.clientHeight === H) return;
    W = canvas.clientWidth; H = canvas.clientHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = W * dpr; canvas.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    w = Math.ceil(W / SIZE); h = Math.ceil(H / SIZE);
    cells = Uint8Array.from({ length: w * h }, () => Math.random() < .1);
    heat = new Float32Array(w * h);
    for (let i = 0; i < 25; i++) { step(); draw(); }
  }

  function tick(t) {
    if (!calm.matches && t - last > 32) {
      last = t;
      if (t >= next) { next = t + STEP; step(); }
      draw();
    }
    requestAnimationFrame(tick);
  }

  addEventListener("resize", setup);
  setup();
  requestAnimationFrame(tick);
})();

// Drawing: the five players' marks, and boards as SVG. Used by the game, the board tiles and the tree.
const MARKS = [
  { name: "X", strokes: ["M-.62-.6C-.2-.24.24.2.62.62", "M.6-.62C.22-.2-.22.22-.62.6"] },
  { name: "O", strokes: ["M.08-.64C-.34-.68-.68-.34-.66.04-.64.42-.32.68.06.66.44.64.7.3.66-.06.62-.42.34-.66-.04-.63"] },
  { name: "Triangle", strokes: ["M.02-.66C-.2-.22-.44.18-.7.56-.24.6.24.6.7.55.5.16.26-.24.0-.68"] },
  { name: "Square", strokes: ["M-.58-.56C-.6-.18-.6.2-.57.58-.18.6.2.6.58.57.6.2.6-.18.57-.58.2-.6-.2-.6-.6-.57"] },
  { name: "Star", strokes: ["M-.42.64C-.28.16-.14-.3.02-.7.16-.26.3.18.46.62.08.34-.32.06-.7-.2-.24-.22.24-.22.7-.22.34.08-.04.36-.44.65"] },
];

const SVG = "http://www.w3.org/2000/svg";
function svg(tag, attributes = {}, children = []) {
  const el = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  el.append(...children);
  return el;
}

// One player's mark, centred on x, y. `tilt` makes each one look hand-drawn rather than stamped.
function drawMark(player, x, y, size, { tilt = 0, animate = false } = {}) {
  const g = svg("g", { class: `mark pen-${player}${animate ? " fresh" : ""}`, transform: `translate(${x} ${y}) rotate(${tilt}) scale(${size / 2})` });
  MARKS[player].strokes.forEach((d, i) => g.append(svg("path", { d, pathLength: 1, style: `--n:${i}` })));
  return g;
}

// A small mark on a scrap of paper, for lists and text
function markIcon(player) {
  const icon = svg("svg", { viewBox: "-1 -1 2 2", class: "mark-icon", "aria-hidden": "true" });
  icon.append(drawMark(player, 0, 0, 1.5));
  return icon;
}

// The ink lines of a board: every edge of every square, each drawn once.
// Classic gets no frame, the way everyone draws it.
function inkLines(shape, size, x0 = 0, y0 = 0, frame = true) {
  const on = (x, y) => shape[y]?.[x] === "#";
  const height = shape.length, width = Math.max(...shape.map(row => row.length));
  const runs = [];
  // Joins neighbouring edges into one long stroke, as a pen would
  for (let y = 0; y <= height; y++) for (let x = 0, start = -1; x <= width; x++) {
    const edge = frame ? on(x, y) || on(x, y - 1) : on(x, y) && on(x, y - 1);
    if (edge && start < 0) start = x;
    if (!edge && start >= 0) { runs.push(`M${x0 + start * size} ${y0 + y * size}H${x0 + x * size}`); start = -1; }
  }
  for (let x = 0; x <= width; x++) for (let y = 0, start = -1; y <= height; y++) {
    const edge = frame ? on(x, y) || on(x - 1, y) : on(x, y) && on(x - 1, y);
    if (edge && start < 0) start = y;
    if (!edge && start >= 0) { runs.push(`M${x0 + x * size} ${y0 + start * size}V${y0 + y * size}`); start = -1; }
  }
  return runs.join("");
}

// A picture of an empty board that fits in a square
function boardPicture(shape) {
  const height = shape.length, width = Math.max(...shape.map(row => row.length)), side = Math.max(width, height);
  const picture = svg("svg", { viewBox: `${-.3 - (side - width) / 2} ${-.3 - (side - height) / 2} ${side + .6} ${side + .6}`, "aria-hidden": "true" });
  let filled = "";
  shape.forEach((row, y) => [...row].forEach((c, x) => { if (c === "#") filled += `M${x} ${y}h1v1h-1z`; }));
  picture.append(svg("path", { class: "filled", d: filled }), svg("path", { class: "ink", d: inkLines(shape, 1), style: `--w:${side / 50}` }));
  return picture;
}

// The minimax walk-through: a whole game tree for a 3 by 3 board with three squares left,
// scored one step at a time in the order the computer would do it.
(() => {
  const $ = id => document.getElementById(id);
  const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  const X = 0, O = 1, calm = matchMedia("(prefers-reduced-motion: reduce)");
  const lineOf = (cells, p) => LINES.find(line => line.every(s => cells[s] === p));

  // X to move in each of these. Picked so the three moves have different results and there is
  // something to skip. "." is an empty square.
  const BOARDS_TO_SHOW = ["XOXO..OX.", "OX.XO..XO", "XO..XO.XO"];

  function grow(cells, player, square = -1, depth = 0) {
    const node = { cells, player, square, depth, children: [], score: null };
    node.line = lineOf(cells, 1 - player);
    if (node.line) node.final = player === X ? -1 : 1;
    else if (!cells.includes(null)) node.final = 0;
    else cells.forEach((c, s) => { if (c === null) node.children.push(Object.assign(grow(cells.map((v, i) => i === s ? player : v), 1 - player, s, depth + 1), { parent: node })); });
    return node;
  }

  // Lists what the computer does, in order, as steps to show one at a time
  function walk(root, prune) {
    const steps = [{ say: "This is the board now. X has three squares to choose from. Each branch below is one way the game could go.", at: root }];
    const text = score => score > 0 ? "1" : score < 0 ? "−1" : "0";
    (function visit(node, alpha, beta) {
      if (node !== root) steps.push({ show: node, at: node, say: node.children.length ? `${"XO"[1 - node.player]} tries this square. Now it's ${"XO"[node.player]}'s turn, so look at ${node.children.length > 1 ? "each reply" : "the only reply"}.` : null });
      if (!node.children.length) {
        node.value = node.final;
        Object.assign(steps.at(-1), { score: node, say: node.final ? `${node.final > 0 ? "X" : "O"} has three in a row, so this ending scores ${text(node.final)}.` : "The board is full and nobody won, so this ending scores 0." });
        return node.final;
      }
      const max = node.player === X;
      let best = max ? -2 : 2, pick = null;
      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i], score = visit(child, alpha, beta);
        if (max ? score > best : score < best) { best = score; pick = child; }
        if (max) alpha = Math.max(alpha, best); else beta = Math.min(beta, best);
        const rest = node.children.slice(i + 1);
        if (prune && alpha >= beta && rest.length) {
          steps.push({ skip: rest, at: node, say: max
            ? `X can already get ${text(best)} here, and O has a better choice elsewhere. O would never let the game come this way, so the rest is skipped.`
            : `O can already hold X to ${text(best)} here, and X has a move that does at least as well. X would never come this way, so the rest is skipped.` });
          break;
        }
      }
      node.value = best;
      if (node === root) steps.push({ score: node, pick, at: node, say: `X takes the highest score, ${text(best)}. ${best > 0 ? "X can force a win." : best ? "O wins whatever X does." : "X can't force a win, but this move makes sure of a draw."}` });
      else if (node.children.length > 1) steps.push({ score: node, pick, at: node, say: `It's ${max ? "X" : "O"}'s turn here, so ${max ? "X takes the highest" : "O takes the lowest"} score below: ${text(best)}.` });
      else steps.push({ score: node, pick, at: node, say: `There was only one reply, so this board is worth the same: ${text(best)}.` });
      return best;
    })(root, -2, 2);
    return steps;
  }

  const MINI = 66, GAP = 22, ROW = 128, LEFT = 128, TOP = 22;
  let which = 0, root, steps, now, timer = null, width;

  function build() {
    const cells = [...BOARDS_TO_SHOW[which]].map(c => c === "X" ? X : c === "O" ? O : null);
    root = grow(cells, X);
    // Endings sit side by side and every other board is centred over its children
    let column = 0;
    (function spread(node) {
      node.children.forEach(spread);
      node.x = node.children.length ? (node.children[0].x + node.children.at(-1).x) / 2 : LEFT + MINI / 2 + column++ * (MINI + GAP);
      node.y = TOP + node.depth * ROW;
    })(root);
    width = LEFT + column * (MINI + GAP) + 4;
    restart();
  }

  function restart() {
    stop();
    steps = walk(root, $("tree-prune").checked);
    now = 0;
    draw();
  }

  const all = (node, list = []) => { list.push(node); node.children.forEach(c => all(c, list)); return list; };

  function draw() {
    const done = steps.slice(0, now + 1), nodes = all(root);
    const shown = new Set([root, ...done.map(s => s.show).filter(Boolean)]), scored = new Set(done.map(s => s.score).filter(Boolean));
    const skipped = new Set(done.flatMap(s => s.skip ?? []).flatMap(n => all(n))), picks = new Set(done.map(s => s.pick).filter(Boolean));
    const picture = $("tree-svg"), depth = Math.max(...nodes.map(n => n.depth));
    picture.setAttribute("viewBox", `0 0 ${width} ${TOP + depth * ROW + MINI + 46}`);
    picture.replaceChildren();
    ["X to move", "O to move", "X to move"].slice(0, depth).forEach((words, d) => {
      picture.append(svg("text", { class: "side", x: 14, y: TOP + d * ROW + 30 }, [words]), svg("text", { class: "side", x: 14, y: TOP + d * ROW + 51 }, [d % 2 ? "takes lowest" : "takes highest"]));
    });
    for (const node of nodes) if (node.parent) {
      const { parent } = node, state = skipped.has(node) ? "skipped" : shown.has(node) ? "" : "hidden";
      const y1 = parent.y + MINI + (scored.has(parent) ? 28 : 6);
      picture.append(svg("path", { class: `branch ${state} ${picks.has(node) ? "chosen" : ""}`, d: `M${parent.x} ${y1}C${parent.x} ${y1 + 22} ${node.x} ${node.y - 26} ${node.x} ${node.y - 5}` }));
    }
    for (const node of nodes) {
      const state = skipped.has(node) ? "skipped" : shown.has(node) ? "" : "hidden", cell = MINI / 3, x = node.x - MINI / 2;
      const g = svg("g", { class: `mini ${state} ${steps[now].at === node ? "active" : ""}`, transform: `translate(${x} ${node.y})` });
      g.append(svg("rect", { class: "halo", x: -5, y: -5, width: MINI + 10, height: MINI + 10 }), svg("rect", { class: "back", width: MINI, height: MINI }));
      if (node.square >= 0) g.append(svg("rect", { class: "new", x: node.square % 3 * cell, y: (node.square / 3 | 0) * cell, width: cell, height: cell }));
      g.append(svg("path", { class: "lines", d: `M${cell} 2V${MINI - 2}M${2 * cell} 2V${MINI - 2}M2 ${cell}H${MINI - 2}M2 ${2 * cell}H${MINI - 2}` }));
      node.cells.forEach((c, s) => { if (c !== null) g.append(drawMark(c, (s % 3 + .5) * cell, ((s / 3 | 0) + .5) * cell, cell * .72)); });
      if (node.line && state !== "hidden") { const at = s => [(s % 3 + .5) * cell, ((s / 3 | 0) + .5) * cell], [ax, ay] = at(node.line[0]), [bx, by] = at(node.line[2]); g.append(svg("path", { class: `strike pen-${1 - node.player}`, style: "stroke-width:4", d: `M${ax} ${ay}L${bx} ${by}` })); }
      if (scored.has(node)) g.append(svg("text", { x: MINI / 2, y: MINI + 21 }, [node.value > 0 ? "1" : node.value < 0 ? "−1" : "0"]));
      else if (skipped.has(node) && !skipped.has(node.parent)) g.append(svg("text", { x: MINI / 2, y: MINI + 21, style: "font-size:15px" }, ["skipped"]));
      picture.append(g);
    }
    const last = now === steps.length - 1, looked = shown.size;
    $("tree-text").textContent = steps[now].say + (last ? ` It looked at ${looked === nodes.length ? `all ${looked}` : `${looked} of the ${nodes.length}`} boards.` : "");
    // On a phone the tree is wider than the screen, so follow the board being looked at
    const view = picture.parentElement, at = steps[now].at.x / width * picture.clientWidth;
    if (view.scrollWidth > view.clientWidth) view.scrollTo({ left: at - view.clientWidth / 2, behavior: calm.matches || now === 0 ? "auto" : "smooth" });
    $("tree-step").disabled = last;
    $("tree-play").textContent = timer ? "Pause" : "Play it through";
    $("tree-reset").disabled = now === 0;
  }

  function step() { if (now < steps.length - 1) now++; if (now === steps.length - 1) stop(); draw(); }
  function stop() { clearInterval(timer); timer = null; }

  $("tree-step").addEventListener("click", () => { stop(); step(); });
  $("tree-play").addEventListener("click", () => {
    if (timer) { stop(); return draw(); }
    if (now === steps.length - 1) now = 0;
    timer = setInterval(step, 1700);
    step();
  });
  $("tree-reset").addEventListener("click", restart);
  $("tree-other").addEventListener("click", () => { which = (which + 1) % BOARDS_TO_SHOW.length; build(); });
  $("tree-prune").addEventListener("change", restart);
  build();
})();

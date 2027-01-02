// The page: draws the board, takes moves from people, the computer and friends online, and keeps the
// controls in step. The rules are in tictactoe.js and the computer player is in ai.js.
(() => {
  const $ = id => document.getElementById(id);
  const sheet = $("sheet"), drawing = $("drawing"), squares = $("squares");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const KINDS = { person: "Person here", easy: "Computer, easy", medium: "Computer, medium", hard: "Computer, hard", online: "Friend online" };
  const isComputer = kind => kind in LEVELS;
  const EDIT_SIDE = MAX_SIDE;

  // ---------- State ----------
  const starter = BOARDS.find(b => b.id === "plus");
  let setup = { ...fromBoard(starter), seats: [{ kind: "person" }, { kind: "medium" }] };
  let game = newGame(setup);
  let previous = null;          // the game that was replaced, until the first move of the new one
  let turnId = 0;               // goes up whenever the position changes, so late answers are ignored
  let thinking = false, notes = "", ratings = null;
  let editing = null;           // rows of true and false while drawing a board
  let host = null, guest = null, guestView = null;

  function fromBoard(board) { return { id: board.id, name: board.name, shape: board.shape, win: board.win, gravity: !!board.gravity }; }
  function newGame({ shape, win, gravity, seats }) { return new TicTacToe({ shape, win, gravity, players: seats.length }); }
  const seats = () => setup.seats;
  const myMove = () => !game.over && !thinking && (guest ? guestView?.seat === game.current : seats()[game.current].kind === "person");

  // ---------- The computer player, in the background ----------
  const computer = {
    worker: null, waiting: new Map(), count: 0,
    ask(job, level, options) {
      const request = { id: ++this.count, job, level, options, game: { shape: setup.shape, win: setup.win, gravity: setup.gravity, players: game.players, history: [...game.history] } };
      if (this.worker === null) {
        try {
          this.worker = new Worker("worker.js?v=1");
          this.worker.onmessage = ({ data }) => { this.waiting.get(data.id)?.(data.result); this.waiting.delete(data.id); };
        } catch { this.worker = false; }      // opened straight from a folder, where workers aren't allowed
      }
      if (this.worker) return new Promise(done => { this.waiting.set(request.id, done); this.worker.postMessage(request); });
      return wait(30).then(() => job === "rate" ? rateMoves(game, options) : chooseMove(game, level, options));
    },
    // Stops a long think that nobody needs any more
    drop() { if (this.waiting.size && this.worker) { this.worker.terminate(); this.worker = null; this.waiting.clear(); } },
  };

  // ---------- Words ----------
  const nameOf = p => MARKS[p].name;
  const onlyPerson = () => !guest && seats().filter(s => s.kind === "person").length === 1;
  const isMe = p => guest ? guestView?.seat === p : onlyPerson() && seats()[p].kind === "person";
  const ordinal = n => ["first", "second", "third", "fourth", "fifth"][n];
  const plural = (n, word) => `${n.toLocaleString("en")} ${word}${n === 1 ? "" : "s"}`;
  const list = items => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;

  function headline() {
    if (editing) return { text: "Tap or drag to draw a board" };
    if (!game.history.length && game.over) return { text: "No line fits on this board" };
    if (game.over) {
      if (!game.winners.length) return { text: "A draw. Nobody can make a line from here" };
      if (game.players === 2) return { mark: game.winners[0], text: isMe(game.winners[0]) ? "You win!" : `${nameOf(game.winners[0])} wins!` };
      return { mark: game.winners[0], text: game.winners.map((p, n) => `${isMe(p) ? "You" : nameOf(p)} ${ordinal(n)}`).join(", ") };
    }
    const p = game.current, kind = seats()[p].kind;
    if (isMe(p)) return { mark: p, text: "Your turn" };
    if (isComputer(kind)) return { mark: p, text: `${nameOf(p)} is thinking` };
    if (kind === "online" && !guest && !host?.isHere(p)) return { mark: p, text: `Waiting for ${nameOf(p)} to join` };
    return { mark: p, text: `${nameOf(p)}'s turn` };
  }

  // What the computer saw while it was thinking
  function explain(player, level, result) {
    const who = nameOf(player), more = game.playersLeft().length > 2;
    if (level === "easy") return `${who} only looked at its own next move.`;
    const ahead = `${who} looked ${plural(result.depth, "move")} ahead and checked ${plural(result.nodes, "position")} in ${result.time < 95 ? Math.max(.01, result.time / 1000).toFixed(2) : (result.time / 1000).toFixed(1)} seconds.`;
    const end = movesUntilEnd(result.score);
    if (end === 1) return `${who} saw a winning move and took it.`;
    if (end && result.score > 0) return `${ahead} It ${more ? "expects to win" : "has found a certain win"}, with ${plural(Math.ceil(end / game.playersLeft().length), "more move")} of its own.`;
    if (end) return `${ahead} ${more ? "It expects to lose." : "It can see that you could force a win from here."}`.replace("you could", onlyPerson() ? "you could" : "the other side could");
    if (result.settled && !more) return `${ahead} That is every way the game can go, and with best play it's a draw.`;
    return ahead;
  }

  // ---------- Taking turns ----------
  function play(square) {
    const player = game.current;
    if (!game.move(square)) return false;
    previous = null;
    ratings = null;
    turnId++;
    const at = game.board.squares[square], finished = game.winners.at(-1) === player && game.winningLines.at(-1)?.player === player;
    let said = `${nameOf(player)} played row ${at.y + 1}, column ${at.x + 1}.`;
    if (finished && !game.over) {
      const left = game.playersLeft().map(p => isMe(p) ? "you" : nameOf(p));
      notes = `${isMe(player) ? "You finish" : `${nameOf(player)} finishes`} ${ordinal(game.winners.length - 1)}. ${list(left).replace(/^./, c => c.toUpperCase())} play on.`;
      said += ` ${notes}`;
    }
    render({ fresh: square });
    $("announce").textContent = `${said} ${headline().text}.`;
    host?.share();
    next();
    return true;
  }

  async function next() {
    computer.drop();
    thinking = false;
    const id = ++turnId, current = () => id === turnId;
    if (editing || guest) return;
    const wantRatings = $("working").checked;
    if (game.over) return render();
    const seat = seats()[game.current], blocks = seats().map(s => s.kind !== "easy");
    if (isComputer(seat.kind)) {
      thinking = true;
      render();
      const player = game.current, started = performance.now();
      const choice = await computer.ask("choose", seat.kind, { blocks });
      if (!current()) return;
      if (wantRatings) {
        const rated = await computer.ask("rate", null, { blocks, time: 300 });
        if (!current()) return;
        ratings = rated;
        render();
        await wait(900);
      }
      await wait(Math.max(0, (calm.matches ? 250 : 550) - (performance.now() - started)));
      if (!current()) return;
      thinking = false;
      const text = explain(player, seat.kind, choice), winnersBefore = game.winners.length;
      notes = text;
      play(choice.move);
      if (game.winners.length === winnersBefore) { notes = text; renderNote(); }
    } else if (wantRatings && seat.kind === "person") {
      const rated = await computer.ask("rate", null, { blocks, time: 600 });
      if (current()) { ratings = rated; render(); }
    } else render();
  }

  // Swaps in a new game, keeping the old one until somebody moves
  function start(changes = {}) {
    if (game.history.length && !game.over) previous = { setup, history: [...game.history] };
    setup = { ...setup, ...changes };
    game = newGame(setup);
    notes = ""; ratings = null; editing = null;
    host?.tidy();
    render();
    host?.share();
    next();
  }

  function goBack() {
    if (!previous) return;
    setup = previous.setup;
    game = newGame(setup);
    previous.history.forEach(s => game.move(s));
    previous = null; notes = ""; ratings = null;
    roomToMatch();
    render(); host?.share(); next();
  }

  // Goes back to the last time a person here had a choice
  function undo() {
    if (!game.history.length) return;
    const canStop = () => seats()[game.current].kind === "person" || !seats().some(s => s.kind === "person");
    do game.undo(); while (game.history.length && !canStop());
    notes = ""; ratings = null;
    render(); host?.share(); next();
  }

  // ---------- Drawing the board ----------
  let place = null;     // where the board sits on the paper: { x, y, size, width, height }

  const SQUARE = 24;   // one printed square, the same as --square in styles.css
  function layout() {
    const width = sheet.clientWidth, narrow = width < 560;
    const shape = editing ? { width: EDIT_SIDE, height: EDIT_SIDE } : game.board;
    const head = narrow ? 58 : 72, foot = narrow ? 64 : 62, side = narrow ? 14 : 24;
    const tallest = narrow ? 520 : Math.min(600, Math.max(380, innerHeight - 250));
    // On wider screens every line of the board sits on a line of the paper, or halfway between two
    const most = Math.min((width - 2 * side) / shape.width, tallest / shape.height, narrow ? 84 : 96), snap = narrow ? 1 : SQUARE;
    const size = narrow ? Math.floor(most) : Math.floor(most / (SQUARE / 2)) * (SQUARE / 2);
    const room = narrow ? size * shape.height : Math.max(tallest, size * shape.height);
    place = { size, x: Math.round((width - size * shape.width) / 2 / snap) * snap, y: head + Math.round((room - size * shape.height) / 2 / snap) * snap, width: shape.width, height: shape.height };
    sheet.style.height = `${head + room + foot}px`;
    return { width, height: head + room + foot, narrow };
  }

  const middle = square => { const { x, y } = game.board.squares[square]; return [place.x + (x + .5) * place.size, place.y + (y + .5) * place.size]; };
  const tiltOf = square => (square * 47 % 17) - 8;     // the same wobble every time the board is redrawn

  // Slides the page's printed squares so that they line up with the sheet the board is drawn on
  function linePaperUp() {
    const box = sheet.getBoundingClientRect(), root = document.documentElement.style;
    root.setProperty("--paper-x", `${(box.left + scrollX) % SQUARE}px`);
    root.setProperty("--paper-y", `${(box.top + scrollY) % SQUARE}px`);
  }

  function render({ fresh = -1 } = {}) {
    const { width, height, narrow } = layout(), { size, x: x0, y: y0 } = place;
    drawing.setAttribute("viewBox", `0 0 ${width} ${height}`);
    drawing.replaceChildren();

    drawing.append(svg("defs", {}, [svg("filter", { id: "hand", x: "-5%", y: "-5%", width: "110%", height: "110%" }, [svg("feTurbulence", { baseFrequency: ".012", numOctaves: 1, seed: 4, result: "n" }), svg("feDisplacementMap", { in: "SourceGraphic", in2: "n", scale: 5 })])]));
    if (editing) renderEditing(); else renderGame(fresh);
    renderHead();
    renderNote();
    renderControls();
  }

  function renderGame(fresh) {
    const { size, x: x0, y: y0 } = place, last = game.history.at(-1);
    const boxes = svg("g"), ink = svg("path", { class: "ink", d: inkLines(setup.shape, size, x0, y0, setup.id !== "classic"), filter: "url(#hand)" });
    const box = (square, attributes) => { const [cx, cy] = middle(square); boxes.append(svg("rect", { x: cx - size / 2, y: cy - size / 2, width: size, height: size, ...attributes })); };
    game.board.squares.forEach((_, s) => box(s, { class: "square" }));
    if (last !== undefined) box(last, { class: "last" });
    drawing.append(boxes);

    const shown = ratings && !game.over ? describeRatings() : null;
    if (shown) for (const [s, { strength, kind, label }] of shown.squares) {
      box(s, { class: `rated ${kind}`, style: `--s:${strength}` });
      if (label) { const [cx, cy] = middle(s); boxes.append(svg("text", { x: cx, y: cy, class: "rating", "font-size": Math.min(22, size * .42) }, [label])); }
    }
    drawing.append(ink);
    game.cells.forEach((player, s) => { if (player >= 0) drawing.append(drawMark(player, ...middle(s), size * .78, { tilt: tiltOf(s), animate: s === fresh && !calm.matches })); });
    drawing.append(svg("g", { id: "ghost" }));

    // A stroke through each finished line
    for (const { player, squares: line } of game.winningLines) {
      const [ax, ay] = middle(line[0]), [bx, by] = middle(line.at(-1)), length = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / length * size * .42, uy = (by - ay) / length * size * .42;
      drawing.append(svg("path", { class: `strike pen-${player}${line.includes(fresh) && !calm.matches ? " fresh" : ""}`, d: `M${ax - ux} ${ay - uy}L${bx + ux} ${by + uy}`, pathLength: 1, filter: "url(#hand)" }));
    }

    buttons(game.board.squares.length, s => game.board.squares[s], s => {
      const { x, y } = game.board.squares[s], mark = game.cells[s];
      return { label: `Row ${y + 1}, column ${x + 1}, ${mark < 0 ? "empty" : nameOf(mark)}${shown?.squares.get(s)?.words ?? ""}`, off: mark >= 0 || !myMove() };
    });
    $("key").hidden = !shown;
    if (shown) $("key").replaceChildren(...shown.key);
  }

  // Turns scores into highlighter strengths. Certain wins and losses are marked with a letter.
  function describeRatings() {
    const open = ratings.moves.filter(m => !movesUntilEnd(m.score)).map(m => m.score);
    const low = Math.min(...open), high = Math.max(...open), best = Math.max(...ratings.moves.map(m => m.score));
    const result = new Map();
    let wins = false, loses = false;
    for (const { square, score } of ratings.moves) {
      const end = movesUntilEnd(score), words = score === best ? ", rated best" : "";
      if (end && score > 0) { wins = true; result.set(square, { strength: 1, kind: "good", label: "W", words: ", certain win" }); }
      else if (end) { loses = true; result.set(square, { strength: 1, kind: "bad", label: "L", words: ", certain loss" }); }
      else result.set(square, { strength: high === low ? .5 : .12 + .88 * ((score - low) / (high - low)) ** 1.5, kind: "good", words });
    }
    const swatch = (kind, strength, label = "") => { const el = document.createElement("i"); el.className = `swatch ${kind}`; el.style.setProperty("--s", strength); el.textContent = label; return el; };
    const key = [`How good each square is for ${isMe(game.current) ? "you" : nameOf(game.current)}: `];
    if (open.length && high !== low) key.push(swatch("good", .15), " weaker ", swatch("good", 1), " stronger ");
    if (open.length && high === low) key.push(swatch("good", .5), ratings.settled ? " a draw with best play " : " about the same ");
    if (wins) key.push(swatch("good", 1, "W"), " wins ");
    if (loses) key.push(swatch("bad", 1, "L"), " loses ");
    if ((wins || loses) && game.playersLeft().length > 2) key.push("(if the others play well)");
    return { squares: result, key };
  }

  function renderHead() {
    const { mark, text } = headline(), turn = $("turn");
    turn.replaceChildren(...(mark === undefined ? [] : [markIcon(mark)]), text);
    turn.classList.toggle("busy", thinking);
  }

  function renderNote() { $("note").textContent = editing ? editNote() : notes; }

  // The drawing is one picture, so invisible buttons sit on top of it for mouse, touch and keyboard
  function buttons(count, where, describe) {
    const focused = document.activeElement?.parentElement === squares ? +document.activeElement.dataset.square : -1;
    while (squares.children.length > count) squares.lastChild.remove();
    while (squares.children.length < count) { const b = document.createElement("button"); b.type = "button"; squares.append(b); }
    const reachable = focused >= 0 && focused < count ? focused : Math.max(0, [...Array(count).keys()].find(s => !describe(s).off) ?? 0);
    [...squares.children].forEach((b, s) => {
      const { x, y } = where(s), { label, off, pressed } = describe(s);
      b.dataset.square = s;
      b.style.cssText = `left:${place.x + x * place.size}px;top:${place.y + y * place.size}px;width:${place.size}px;height:${place.size}px`;
      b.setAttribute("aria-label", label);
      if (pressed === undefined) { b.removeAttribute("aria-pressed"); b.setAttribute("aria-disabled", !!off); } else { b.setAttribute("aria-pressed", pressed); b.removeAttribute("aria-disabled"); }
      b.tabIndex = s === reachable ? 0 : -1;
    });
  }

  const squareOf = target => target.closest?.("button")?.dataset.square;

  // Shows where your mark would go, in pencil
  function showGhost(square) {
    const ghost = drawing.querySelector("#ghost");
    if (!ghost) return;
    ghost.replaceChildren();
    if (square === undefined || editing || !myMove()) return;
    const to = game.landing(+square);
    if (to >= 0) ghost.append(drawMark(game.current, ...middle(to), place.size * .78, { tilt: tiltOf(to) }));
  }
  squares.addEventListener("pointerover", e => { if (e.pointerType === "mouse") showGhost(squareOf(e.target)); });
  squares.addEventListener("pointerleave", () => showGhost());
  squares.addEventListener("focusin", e => { if (e.target.matches(":focus-visible")) showGhost(squareOf(e.target)); });
  squares.addEventListener("focusout", () => showGhost());

  squares.addEventListener("click", e => {
    const square = squareOf(e.target);
    if (square === undefined || editing || !myMove()) return;
    const to = game.landing(+square);
    if (to < 0) return;
    if (guest) guest.move(to); else play(to);
  });

  squares.addEventListener("keydown", e => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], square = squareOf(e.target);
    if (editing && (e.key === " " || e.key === "Enter")) { e.preventDefault(); paint(+square, !isPainted(+square)); return; }
    if (!step || square === undefined) return;
    e.preventDefault();
    const all = editing ? [...Array(EDIT_SIDE ** 2).keys()].map(s => ({ x: s % EDIT_SIDE, y: s / EDIT_SIDE | 0 })) : game.board.squares;
    let { x, y } = all[square];
    // Keep going over holes until there's a square
    for (let i = 0; i < MAX_SIDE; i++) {
      x += step[0]; y += step[1];
      const to = all.findIndex(s => s.x === x && s.y === y);
      if (to < 0) continue;
      squares.children[square].tabIndex = -1;
      squares.children[to].tabIndex = 0;
      squares.children[to].focus();
      break;
    }
  });

  // ---------- Drawing your own board ----------
  const isPainted = s => editing[s / EDIT_SIDE | 0][s % EDIT_SIDE];
  const editedShape = () => {
    const rows = editing.map(row => row.map(on => on ? "#" : ".").join("")).join("\n").split("\n");
    const used = rows.map((row, y) => row.includes("#") ? y : -1).filter(y => y >= 0);
    if (!used.length) return [];
    const cut = rows.slice(used[0], used.at(-1) + 1), left = Math.min(...cut.filter(r => r.includes("#")).map(r => r.indexOf("#"))), right = Math.max(...cut.map(r => r.lastIndexOf("#")));
    return cut.map(row => row.slice(left, right + 1));
  };
  const linesIn = shape => shape.length ? buildBoard(shape, setup.win).lines.length : 0;
  function editNote() {
    const lines = linesIn(editedShape());
    return lines ? `${plural(lines, "way")} to make ${setup.win} in a row on this board.` : `There's no room for ${setup.win} in a row yet.`;
  }

  function startEditing() {
    const { shape } = setup, width = Math.max(...shape.map(r => r.length));
    const dx = (EDIT_SIDE - width) >> 1, dy = (EDIT_SIDE - shape.length) >> 1;
    computer.drop(); turnId++; thinking = false;
    editing = Array.from({ length: EDIT_SIDE }, (_, y) => Array.from({ length: EDIT_SIDE }, (_, x) => shape[y - dy]?.[x - dx] === "#"));
    render();
    sheet.scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" });
  }

  function paint(s, on) {
    if (isPainted(s) === on) return;
    editing[s / EDIT_SIDE | 0][s % EDIT_SIDE] = on;
    render();
  }

  function renderEditing() {
    const { size, x: x0, y: y0 } = place, rows = editing.map(row => row.map(on => on ? "#" : ".").join(""));
    const edge = EDIT_SIDE * size;
    let grid = "";
    for (let i = 0; i <= EDIT_SIDE; i++) grid += `M${x0} ${y0 + i * size}h${edge}M${x0 + i * size} ${y0}v${edge}`;
    drawing.append(svg("path", { class: "pencil", d: grid }));
    rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === "#") drawing.append(svg("rect", { class: "square drawn", x: x0 + x * size, y: y0 + y * size, width: size, height: size })); }));
    drawing.append(svg("path", { class: "ink", d: inkLines(rows, size, x0, y0), filter: "url(#hand)" }));
    buttons(EDIT_SIDE ** 2, s => ({ x: s % EDIT_SIDE, y: s / EDIT_SIDE | 0 }), s => ({ label: `Row ${(s / EDIT_SIDE | 0) + 1}, column ${s % EDIT_SIDE + 1}`, pressed: isPainted(s) }));
    $("key").hidden = true;
  }

  // Press and drag to paint, starting with the opposite of what was under the first square
  let painting = null;
  squares.addEventListener("pointerdown", e => {
    const square = squareOf(e.target);
    if (!editing || square === undefined) return;
    e.preventDefault();
    e.target.releasePointerCapture?.(e.pointerId);
    painting = !isPainted(+square);
    paint(+square, painting);
  });
  squares.addEventListener("pointermove", e => {
    if (painting === null || !editing) return;
    const under = document.elementFromPoint(e.clientX, e.clientY);
    if (under?.parentElement === squares) paint(+under.dataset.square, painting);
  });
  addEventListener("pointerup", () => painting = null);
  addEventListener("pointercancel", () => painting = null);

  function finishEditing() {
    const shape = editedShape();
    if (!linesIn(shape)) return;
    const same = BOARDS.find(b => b.shape.join() === shape.join());
    if (!same) remember(shape);
    start(same ? { id: same.id, name: same.name, shape: same.shape } : { id: "own", name: "Yours", shape });
  }

  let own = null;     // the last board you drew
  function remember(shape) { own = shape; try { localStorage.setItem("ttt-own-board", JSON.stringify(shape)); } catch { /* private window */ } }
  function validShape(shape) { return Array.isArray(shape) && shape.length > 0 && shape.length <= MAX_SIDE && shape.every(r => typeof r === "string" && r.length > 0 && r.length <= MAX_SIDE && /^[#.]+$/.test(r)); }
  try { const saved = JSON.parse(localStorage.getItem("ttt-own-board")); if (validShape(saved)) own = saved; } catch { /* nothing saved */ }

  // ---------- Links ----------
  // #board=7.1c.1c.7f&win=4 : the width, then each row as a number in base 32
  const toCode = shape => { const width = Math.max(...shape.map(r => r.length)); return [width, ...shape.map(row => parseInt(row.padEnd(width, ".").replace(/#/g, 1).replace(/\./g, 0), 2).toString(32))].join("."); };
  function fromCode(code) {
    const [width, ...rows] = String(code).split("."), w = parseInt(width, 10);
    if (!(w > 0 && w <= MAX_SIDE) || !rows.length || rows.length > MAX_SIDE) return null;
    const shape = rows.map(row => /^[0-9a-v]{1,3}$/.test(row) ? parseInt(row, 32).toString(2).padStart(w, "0").replace(/1/g, "#").replace(/0/g, ".") : "");
    return validShape(shape) && shape.every(r => r.length === w) ? shape : null;
  }
  const pageLink = hash => `${location.href.split("#")[0]}#${hash}`;

  async function copy(text, button) {
    const label = button.textContent;
    try { await navigator.clipboard.writeText(text); button.textContent = "Copied"; }
    catch { prompt("Copy this link:", text); }
    setTimeout(() => button.textContent = label, 1800);
  }

  // ---------- Controls ----------
  const VERDICTS = {
    classic: "draw", six: "first", ten: "first", drop: "first", plus: "first", diamond: "draw", ring: "unknown", hourglass: "first", pyramid: "draw", heart: "first", window: "draw",
  };
  const VERDICT_TEXT = {
    draw: "If two players never make a mistake, this board is always a draw.",
    first: "If two players never make a mistake, whoever goes first always wins here.",
    unknown: "",
  };

  function renderTiles() {
    const tile = (board, chosen, click, wide) => {
      const item = document.createElement("li"), button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-pressed", chosen);
      if (board.shape) button.append(boardPicture(board.shape)); else button.append(pencilPicture());
      button.append(board.name);
      button.addEventListener("click", click);
      item.append(button);
      return item;
    };
    const items = BOARDS.map(board => tile(board, !editing && setup.id === board.id, () => start(fromBoard(board))));
    if (own || setup.id === "own") { const shape = setup.id === "own" ? setup.shape : own; items.push(tile({ name: "Yours", shape }, !editing && setup.id === "own", () => start({ id: "own", name: "Yours", shape }))); }
    items.push(tile({ name: "Draw your own" }, !!editing, startEditing));
    $("tiles").replaceChildren(...items);
  }
  function pencilPicture() {
    return svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", class: "pencil-icon" }, [svg("path", { d: "M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" })]);
  }

  function renderSeats() {
    const free = seats().length > MIN_PLAYERS;
    $("seats").replaceChildren(...seats().map((seat, p) => {
      const item = document.createElement("li"), chip = document.createElement("span"), select = document.createElement("select");
      chip.className = "chip";
      chip.append(markIcon(p));
      select.setAttribute("aria-label", `Who plays ${nameOf(p)}`);
      for (const [kind, name] of Object.entries(KINDS)) select.add(new Option(name, kind, false, kind === seat.kind));
      select.addEventListener("change", () => changeSeat(p, select.value));
      item.append(chip, select);
      if (!game.over && game.current === p && !editing) item.className = "now";
      const place = game.winners.indexOf(p);
      if (place >= 0 && seats().length > 2) { const tag = document.createElement("span"); tag.className = "place"; tag.textContent = ["1st", "2nd", "3rd", "4th"][place]; item.append(tag); }
      if (free) {
        const remove = document.createElement("button");
        remove.type = "button"; remove.className = "remove"; remove.textContent = "×";
        remove.setAttribute("aria-label", `Remove ${nameOf(p)}`);
        remove.addEventListener("click", () => { start({ seats: seats().filter((_, i) => i !== p) }); roomToMatch(); });
        item.append(remove);
      }
      return item;
    }));
    $("add-player").hidden = seats().length >= MAX_PLAYERS;
  }

  // Who sits where can change in the middle of a game
  function changeSeat(p, kind) {
    setup = { ...setup, seats: seats().map((seat, i) => i === p ? { kind } : seat) };
    notes = "";
    roomToMatch();
    render();
    document.querySelectorAll("#seats select")[p]?.focus();
    host?.share();
    next();
  }

  let controlsNow = "";
  function renderControls() {
    $("edit-actions").hidden = !editing;
    $("new-game").parentElement.hidden = !!editing || !!guest;
    $("edit-done").disabled = !!editing && !linesIn(editedShape());
    $("undo").disabled = !game.history.length || !!host;
    $("undo").title = host ? "Undo is off while you're playing with friends online" : "";
    $("go-back").hidden = !previous;
    $("new-game").classList.toggle("wanted", game.over);
    // Rebuilding these would close an open menu, so only do it when something changed
    const key = JSON.stringify([setup, !!editing, game.current, game.over, game.winners, own, !!guest]);
    if (key !== controlsNow) {
      controlsNow = key;
      renderTiles();
      renderSeats();
      [...$("win").children].forEach(b => b.setAttribute("aria-pressed", +b.textContent === setup.win));
      $("gravity").checked = setup.gravity;
      const standard = BOARDS.find(b => b.id === setup.id);
      const usual = standard && seats().length === 2 && standard.win === setup.win && !!standard.gravity === setup.gravity;
      $("fairness").textContent = usual ? VERDICT_TEXT[VERDICTS[setup.id]] : seats().length > 2 ? "When somebody wins, the rest play on for the next place." : "";
      $("fairness").hidden = !$("fairness").textContent;
    }
    renderRoom();
  }

  $("new-game").addEventListener("click", () => start());
  $("undo").addEventListener("click", undo);
  $("go-back").addEventListener("click", goBack);
  $("edit-done").addEventListener("click", finishEditing);
  $("edit-clear").addEventListener("click", () => { editing = editing.map(row => row.map(() => false)); render(); });
  $("edit-cancel").addEventListener("click", () => { editing = null; render(); next(); });
  $("working").addEventListener("change", () => { ratings = null; render(); if (!thinking) next(); });
  $("add-player").addEventListener("click", () => start({ seats: [...seats(), { kind: isComputer(seats().at(-1).kind) ? seats().at(-1).kind : "medium" }] }));
  $("win").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (editing) { setup = { ...setup, win: +b.textContent }; game = newGame(setup); render(); } else start({ win: +b.textContent }); });
  $("gravity").addEventListener("change", e => { const gravity = e.target.checked; if (editing) { setup = { ...setup, gravity }; game = newGame(setup); render(); } else start({ gravity }); });
  $("copy-board").addEventListener("click", e => copy(pageLink(`board=${toCode(setup.shape)}&win=${setup.win}${setup.gravity ? "&fall=1" : ""}`), e.target));

  // ---------- Online ----------
  const onlineSeats = () => seats().map((s, p) => s.kind === "online" ? p : -1).filter(p => p >= 0);

  // Opens a room when a seat is set to "Friend online", and closes it when none is
  function roomToMatch() {
    const wanted = onlineSeats().length > 0;
    if (wanted && (!host || host.status === "failed")) {
      host?.close();
      host = new Online.Host({
        state: seat => ({ seat, setup, history: game.history, here: seats().map((s, p) => s.kind !== "online" || host.isHere(p)) }),
        freeSeats: onlineSeats,
        onMove: (seat, square) => !editing && game.current === seat && !game.over && Number.isInteger(square) && play(square),
        onChange: () => { renderHead(); renderRoom(); },
      });
    } else if (!wanted && host) { host.close(); host = null; } else host?.tidy();
  }

  function renderRoom() {
    $("room").hidden = !host;
    if (!host) return;
    const open = host.status === "open", many = onlineSeats().length > 1;
    $("room-label").hidden = $("room-link").parentElement.hidden = !open;
    $("room-label").textContent = many ? "Send this link to your friends" : "Send this link to your friend";
    if (open) $("room-link").value = pageLink(`join=${host.code}`);
    const waiting = onlineSeats().filter(p => !host.isHere(p)).map(nameOf), here = onlineSeats().filter(p => host.isHere(p)).map(nameOf);
    $("room-status").textContent = host.status === "failed" ? host.message : !open ? "Opening an online game"
      : [here.length ? `${list(here)} ${here.length > 1 ? "are" : "is"} here.` : "", waiting.length ? `Waiting for ${list(waiting)}.` : "", "Keep this page open while you play."].filter(Boolean).join(" ");
  }
  $("copy-room").addEventListener("click", e => copy($("room-link").value, e.target));
  $("room-link").addEventListener("focus", e => e.target.select());

  function joinRoom(code) {
    for (const id of ["players-box", "rules-box"]) $(id).hidden = true;
    document.querySelector(".boards").hidden = true;
    $("guest-box").hidden = false;
    guest = new Online.Guest(code, {
      onStatus(text, finished) {
        $("guest-text").textContent = text;
        $("leave").textContent = finished ? "Play on your own" : "Leave this game";
        if (finished) { guestView = null; render(); }
      },
      onState(state) {
        const { setup: theirs, history, seat, here } = state;
        // This came from somebody else's browser, so check it before using it
        if (!theirs || !validShape(theirs.shape) || !Array.isArray(history) || !Array.isArray(theirs.seats) || theirs.seats.length < 2 || theirs.seats.length > MAX_PLAYERS || ![3, 4, 5].includes(theirs.win) || !theirs.seats.every(s => s && s.kind in KINDS)) return;
        const before = game.history.length, sameBoard = JSON.stringify(theirs.shape) === JSON.stringify(setup.shape);
        setup = { id: theirs.id === "classic" ? "classic" : "theirs", name: "", shape: theirs.shape, win: theirs.win, gravity: !!theirs.gravity, seats: theirs.seats.map(s => ({ kind: s.kind })) };
        game = newGame(setup);
        history.every(s => game.move(s));
        guestView = { seat };
        const fresh = sameBoard && game.history.length === before + 1 ? game.history.at(-1) : -1;
        notes = "";
        const away = Array.isArray(here) ? setup.seats.map((_, p) => p).filter(p => here[p] === false && !game.winners.includes(p)).map(nameOf) : [];
        $("guest-text").textContent = `You're playing ${nameOf(seat)} in a friend's game: ${setup.win} in a row${setup.gravity ? ", and marks fall to the bottom" : ""}. They choose the board and start new games.${away.length ? ` Waiting for ${list(away)}.` : ""}`;
        render({ fresh });
        if (fresh >= 0) { const at = game.board.squares[fresh]; $("announce").textContent = `${nameOf(game.cells[fresh])} played row ${at.y + 1}, column ${at.x + 1}. ${headline().text}.`; }
      },
    });
    guestView = null;
    render();
  }
  $("leave").addEventListener("click", () => { guest?.close(); history.replaceState(null, "", location.pathname + location.search); location.reload(); });
  addEventListener("pagehide", () => { host?.close(); guest?.close(); });

  // ---------- "Which boards are fair" ----------
  const SHORT = { draw: "Always a draw", first: "First player wins", unknown: "Not settled yet" };
  const order = ["draw", "first", "unknown"];
  $("verdicts").replaceChildren(...[...BOARDS].sort((a, b) => order.indexOf(VERDICTS[a.id]) - order.indexOf(VERDICTS[b.id])).map(board => {
    const item = document.createElement("li"), name = document.createElement("b"), verdict = document.createElement("span");
    name.textContent = board.name;
    verdict.textContent = SHORT[VERDICTS[board.id]];
    item.className = VERDICTS[board.id];
    item.append(boardPicture(board.shape), name, verdict);
    return item;
  }));

  // ---------- Go ----------
  const hash = new URLSearchParams(location.hash.slice(1));
  const shared = hash.has("board") ? fromCode(hash.get("board")) : null;
  if (shared) {
    const win = [3, 4, 5].includes(+hash.get("win")) ? +hash.get("win") : 4, same = BOARDS.find(b => b.shape.join() === shared.join());
    setup = { ...setup, id: same?.id ?? "own", name: same?.name ?? "Yours", shape: shared, win, gravity: hash.get("fall") === "1" };
    game = newGame(setup);
  }
  addEventListener("hashchange", () => { if (/^#(board|join)=/.test(location.hash)) location.reload(); });
  let lastWidth = 0;
  new ResizeObserver(() => { if (sheet.clientWidth !== lastWidth) { lastWidth = sheet.clientWidth; render(); } }).observe(sheet);
  new ResizeObserver(linePaperUp).observe(document.body);
  document.fonts?.ready.then(linePaperUp);
  if (Online.validCode(hash.get("join"))) joinRoom(hash.get("join"));
  else { render(); next(); }
})();

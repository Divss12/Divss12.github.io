// Playing with friends on other devices.
//
// The player who makes the room is the host. Their browser runs the game, and everyone else sends
// it the square they want. The host checks each move and sends the whole game back, so nobody can
// move out of turn and a friend who reloads the page just picks up where they were.
//
// PeerJS connects the browsers directly. Its free public server only introduces them to each other.
const Online = (() => {
  const PREFIX = "divss12-ttt-", LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";   // no 0/O or 1/I/L mix-ups
  const PING = 4000, SILENT = 13000;

  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => LETTERS[n % LETTERS.length]).join("");
  const validCode = code => typeof code === "string" && code.length === 6 && [...code].every(c => LETTERS.includes(c));

  let library;
  const loadPeer = () => library ??= new Promise((done, fail) => {
    const script = document.createElement("script");
    script.src = "../fantasychess/peerjs.min.js";   // the same copy the chess game uses
    script.onload = () => done(window.Peer);
    script.onerror = () => { library = undefined; fail(new Error("Couldn't load the part that connects players. Check your connection and try again.")); };
    document.head.append(script);
  });
  const makePeer = (Peer, id) => id ? new Peer(id, window.TTT_PEER) : new Peer(window.TTT_PEER);   // TTT_PEER is only set by the tests

  // ---------- Host ----------
  // state(seat) returns what to send to the friend in that seat. freeSeats() lists the seats marked
  // "Friend online". onMove(seat, square) and onChange() tell the game what happened.
  class Host {
    constructor({ state, freeSeats, onMove, onChange }) {
      Object.assign(this, { state, freeSeats, onMove, onChange });
      this.guests = new Map();    // token -> { seat, conn, heard }
      this.status = "opening";
      this.open();
      this.timer = setInterval(() => this.check(), PING);
    }

    async open(tries = 0) {
      let Peer;
      try { Peer = await loadPeer(); } catch (error) { return this.fail(error.message); }
      if (this.closed) return;
      const code = newCode(), peer = this.peer = makePeer(Peer, PREFIX + code);
      peer.on("open", () => { this.code = code; this.status = "open"; this.onChange(); });
      peer.on("connection", conn => this.greet(conn));
      // Losing the introduction server doesn't affect friends who are already connected
      peer.on("disconnected", () => setTimeout(() => { if (!this.closed && !peer.destroyed) peer.reconnect(); }, 2000));
      peer.on("error", error => {
        if (error.type === "unavailable-id" && !this.code && tries < 3) { peer.destroy(); this.open(tries + 1); }
        else if (!this.code) this.fail("Couldn't open an online game. Check your connection, then set the seat to Friend online again.");
      });
    }

    fail(message) { this.status = "failed"; this.message = message; this.onChange(); }

    greet(conn) {
      let token;
      conn.on("data", message => {
        if (!message || typeof message !== "object") return;
        if (message.type === "hello" && !token && typeof message.token === "string" && message.token.length <= 40) {
          const before = this.guests.get(message.token);
          const taken = new Set([...this.guests.values()].filter(g => g !== before).map(g => g.seat)), free = this.freeSeats();
          const seat = before && free.includes(before.seat) ? before.seat : free.find(s => !taken.has(s));
          if (seat === undefined) { conn.send({ type: "full" }); return; }
          token = message.token;
          if (before && before.conn !== conn) before.conn.close();
          this.guests.set(token, { seat, conn, heard: Date.now() });
          this.onChange();
          this.share();
          return;
        }
        const guest = this.guests.get(token);
        if (!guest || guest.conn !== conn) return;
        guest.heard = Date.now();
        if (message.type === "ping") conn.send({ type: "pong" });
        if (message.type === "move") { if (!this.onMove(guest.seat, message.square)) this.shareWith(guest); }   // refused: show them the real board
      });
      conn.on("close", () => { const guest = this.guests.get(token); if (guest?.conn === conn) { guest.heard = 0; this.onChange(); this.share(); } });
      conn.on("error", () => {});
    }

    isHere(seat) { return [...this.guests.values()].some(g => g.seat === seat && g.conn.open && Date.now() - g.heard < SILENT); }

    check() {
      const now = [...this.guests.values()].map(g => this.isHere(g.seat)).join();
      if (now !== this.lastCheck) { this.lastCheck = now; this.onChange(); this.share(); }
    }

    // Forget friends whose seats have been given to somebody else
    tidy() {
      const free = this.freeSeats();
      for (const [token, guest] of this.guests) if (!free.includes(guest.seat)) { if (guest.conn.open) guest.conn.send({ type: "full" }); this.guests.delete(token); }
    }

    shareWith(guest) { if (guest.conn.open) guest.conn.send({ type: "state", ...this.state(guest.seat) }); }
    share() { this.guests.forEach(guest => this.shareWith(guest)); }

    close() {
      this.closed = true;
      clearInterval(this.timer);
      this.guests.forEach(({ conn }) => { if (conn.open) conn.send({ type: "closed" }); });
      setTimeout(() => this.peer?.destroy(), 300);
    }
  }

  // ---------- Friend ----------
  // onState(state) gets the whole game. onStatus(text, finished) gets something to show the player.
  class Guest {
    constructor(code, { onState, onStatus }) {
      Object.assign(this, { code, onState, onStatus });
      // Kept for this tab only, so a reload gets the same seat back
      this.token = sessionStorage.getItem("ttt-token") || newCode() + newCode();
      sessionStorage.setItem("ttt-token", this.token);
      this.start();
    }

    async start() {
      this.onStatus("Connecting to your friend's game");
      let Peer;
      try { Peer = await loadPeer(); } catch (error) { return this.onStatus(error.message, true); }
      if (this.closed) return;
      const peer = this.peer = makePeer(Peer);
      peer.on("open", () => this.connect());
      peer.on("error", error => {
        if (this.closed) return;
        if (error.type === "peer-unavailable") this.end(this.joined ? "Your friend closed the game." : "There's no game at this link. Your friend may have closed the page, so ask them for a new link.");
        else if (!this.joined) this.end("Couldn't connect. Check your connection and open the link again.");
      });
      this.slow = setTimeout(() => { if (!this.joined) this.end("Couldn't reach your friend's browser. Some school and work networks block this, so try another network."); }, 20000);
    }

    connect() {
      const conn = this.conn = this.peer.connect(PREFIX + this.code, { reliable: true });
      conn.on("open", () => { this.heard = Date.now(); conn.send({ type: "hello", token: this.token }); });
      conn.on("data", message => {
        if (!message || typeof message !== "object") return;
        this.heard = Date.now();
        if (message.type === "state") { this.joined = true; clearTimeout(this.slow); this.onState(message); }
        if (message.type === "full") this.end(this.joined ? "Your friend gave your seat to somebody else." : "This game is full.");
        if (message.type === "closed") this.end("Your friend ended the online game.");
      });
      conn.on("close", () => this.lost(conn));
      clearInterval(this.timer);
      this.timer = setInterval(() => {
        if (conn.open) conn.send({ type: "ping" });
        if (this.joined && Date.now() - this.heard > SILENT) this.lost(conn);
      }, PING);
    }

    // The connection dropped. Try again a few times before giving up.
    lost(conn) {
      if (this.closed || conn !== this.conn) return;
      clearInterval(this.timer);
      this.conn = null;
      this.tries = Date.now() - (this.firstLost || 0) > 60000 ? 1 : this.tries + 1;
      if (this.tries === 1) this.firstLost = Date.now();
      if (this.tries > 5) return this.end("Lost the connection to your friend's game.");
      this.onStatus("Lost the connection. Trying again");
      setTimeout(() => {
        if (this.closed) return;
        if (this.peer.disconnected && !this.peer.destroyed) this.peer.reconnect();   // "open" then connects
        else this.connect();
        setTimeout(() => { if (!this.conn?.open) this.lost(this.conn); }, 6000);
      }, 1500);
    }

    move(square) { if (this.conn?.open) this.conn.send({ type: "move", square }); }

    end(text) { if (this.closed) return; this.close(); this.onStatus(text, true); }
    close() { this.closed = true; clearInterval(this.timer); clearTimeout(this.slow); setTimeout(() => this.peer?.destroy(), 100); }
  }

  return { Host, Guest, validCode };
})();

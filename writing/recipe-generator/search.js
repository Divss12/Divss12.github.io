// Live recipe search: BM25 over every recipe, in the browser, with no server.
// The files in index/ come from build-index.py. Scores match the Python version (rank-bm25 defaults).
(() => {
  const K1 = 1.5, B = .75, SHOW = 8;
  const STOPWORDS = new Set("give me some a an the of for with and or to in on recipe recipes please i want".split(" "));
  const base = new URL("index/", document.currentScript.src);
  const text = new TextDecoder(), cache = new Map();

  // Keeps each file after its first download. A failed download is forgotten, so trying again works.
  function once(name, load) {
    if (!cache.has(name)) {
      const job = load();
      cache.set(name, job);
      job.catch(() => cache.delete(name));
    }
    return cache.get(name);
  }
  async function get(name) {
    const response = await fetch(new URL(name, base));
    if (!response.ok) throw new Error(`${name}: ${response.status}`);
    return response;
  }
  const unzip = name => once(name, async () =>
    new Response((await get(name)).body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
  const loadMeta = () => once("meta", async () => {
    const meta = await (await get("meta.json")).json();
    return { ...meta, own: new Set(meta.own) };
  });
  const loadLengths = () => once("lengths", async () => new Uint16Array(await unzip("lengths.bin")));

  const tokenize = query => (query.toLowerCase().match(/[a-z][a-z'-]*/g) || []).filter(word => !STOPWORDS.has(word));

  function bucketOf(word, buckets) {
    let hash = 2166136261;
    for (let i = 0; i < word.length; i++) hash = Math.imul(hash ^ word.charCodeAt(i), 16777619) >>> 0;
    return hash % buckets;
  }

  // The recipes that use a word, and how often each one does. Null if no recipe uses it.
  const loadWord = word => once("word " + word, async () => {
    const meta = await loadMeta();
    const bytes = new Uint8Array(await unzip(meta.own.has(word) ? `w/${word}.bin` : `b/${bucketOf(word, meta.buckets)}.bin`));
    let at = 0;
    const number = () => {
      let value = 0, shift = 0, byte;
      do { byte = bytes[at++]; value |= (byte & 127) << shift; shift += 7; } while (byte > 127);
      return value;
    };
    while (at < bytes.length) {
      const size = number(), name = text.decode(bytes.subarray(at, at += size)), total = number(), length = number();
      if (name !== word) { at += length; continue; }
      const ids = new Uint32Array(total), counts = new Uint16Array(total);
      for (let i = 0, id = 0; i < total; i++) {
        const gap = number();
        ids[i] = id += gap >>> 1;
        counts[i] = gap & 1 ? number() : 1;
      }
      return { ids, counts };
    }
    return null;
  });

  async function loadRecipe(id) {
    const { perFile } = await loadMeta(), file = Math.floor(id / perFile);
    const recipes = await once("recipes " + file, async () => JSON.parse(text.decode(await unzip(`r/${file}.bin`))));
    const [title, ingredients, steps] = recipes[id % perFile];
    return { title: title.replace(/(\S)\(/g, "$1 (").replace(/'S\b/g, "'s"), ingredients, steps };
  }

  async function search(query) {
    const words = tokenize(query), unique = [...new Set(words)];
    const [meta, lengths, ...lists] = await Promise.all([loadMeta(), loadLengths(), ...unique.map(loadWord)]);
    const scores = new Float64Array(meta.recipes), parts = [];
    unique.forEach((word, n) => {
      const list = lists[n];
      if (!list) return;
      const used = list.ids.length;
      let weight = Math.log(meta.recipes - used + .5) - Math.log(used + .5);
      if (weight < 0) weight = meta.commonWordWeight;            // words in over half of all recipes
      weight *= words.filter(w => w === word).length;            // a word typed twice counts twice
      const score = i => {
        const count = list.counts[i];
        return weight * count * (K1 + 1) / (count + K1 * (1 - B + B * lengths[list.ids[i]] / meta.averageLength));
      };
      for (let i = 0; i < used; i++) scores[list.ids[i]] += score(i);
      parts.push({ word, scoreFor: id => { const i = list.ids.indexOf(id); return i < 0 ? 0 : score(i); } });
    });

    let matches = 0;
    const top = [];
    for (let id = 0; id < scores.length; id++) {
      if (!scores[id]) continue;
      matches++;
      if (top.length === SHOW && scores[id] <= scores[top[SHOW - 1]]) continue;
      let place = top.length;
      while (place && scores[top[place - 1]] < scores[id]) place--;
      top.splice(place, 0, id);
      if (top.length > SHOW) top.pop();
    }
    const results = await Promise.all(top.map(async id => ({
      ...await loadRecipe(id),
      score: scores[id],
      words: parts.map(p => ({ word: p.word, score: p.scoreFor(id) })).filter(p => p.score).sort((a, b) => b.score - a.score),
    })));
    return { results, matches, total: meta.recipes, words: unique, missing: unique.filter((_, n) => !lists[n]) };
  }

  /* ---------- Page ---------- */
  const form = document.getElementById("search"), box = document.getElementById("search-text");
  const status = document.getElementById("search-status"), list = document.getElementById("search-results");
  const button = form.querySelector("[type=submit]");
  const number = n => n.toLocaleString("en-AU");
  const join = new Intl.ListFormat("en-AU", { type: "disjunction" });
  const quote = words => join.format(words.map(word => `“${word}”`));
  let latest = 0;

  function make(tag, className, content) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (content !== undefined) el.textContent = content;
    return el;
  }
  function row(result, best) {
    const item = make("li"), details = make("details"), summary = make("summary");
    const meter = make("span", "meter"), bar = make("span");
    bar.style.setProperty("--v", 100 * result.score / best + "%");
    meter.append(bar, make("b", "", result.score.toFixed(1)));
    summary.append(make("span", "title", result.title), meter,
      make("span", "why", result.words.map(w => `${w.word} ${w.score.toFixed(1)}`).join(", ")));
    const recipe = make("div", "recipe"), ingredients = make("ul"), steps = make("ol");
    result.ingredients.forEach(line => ingredients.append(make("li", "", line)));
    result.steps.forEach(line => steps.append(make("li", "", line)));
    recipe.append(ingredients, steps);
    details.append(summary, recipe);
    item.append(details);
    return item;
  }

  async function run() {
    const turn = ++latest, query = box.value;
    if (!tokenize(query).length) {
      list.replaceChildren();
      status.textContent = query.trim() ? "Those words are too common to search for. Try an ingredient or a dish." : "Type an ingredient or a dish to search.";
      return;
    }
    status.textContent = "Searching…";
    button.setAttribute("aria-busy", "true");
    try {
      const found = await search(query);
      if (turn !== latest) return;      // a newer search has started
      const missing = found.missing.length ? ` No recipe contains ${quote(found.missing)}.` : "";
      const searched = found.words.filter(word => !found.missing.includes(word));
      status.textContent = found.results.length
        ? `${number(found.matches)} of ${number(found.total)} recipes mention ${searched.length > 4 ? "at least one of your words" : quote(searched)}. These score highest.${missing}`
        : `${missing.trim()} Check the spelling, or try another ingredient.`;
      list.replaceChildren(...found.results.map(result => row(result, found.results[0].score)));
    } catch (error) {
      if (turn !== latest) return;
      console.error(error);
      list.replaceChildren();
      status.textContent = "The recipes didn't load. Check your connection, then search again.";
    } finally {
      if (turn === latest) button.removeAttribute("aria-busy");
    }
  }

  form.addEventListener("submit", event => { event.preventDefault(); run(); });
  form.addEventListener("click", event => {
    const example = event.target.closest("[data-example]");
    if (!example) return;
    box.value = example.dataset.example || example.textContent;
    run();
  });
  // Links elsewhere on the page can run a search too
  document.addEventListener("click", event => {
    const link = event.target.closest("[data-search]");
    if (!link) return;
    box.value = link.dataset.search;
    run();
  });
  form.closest("[hidden]").hidden = false;

  // Show the first example once the search comes near the screen, so nothing downloads before that
  const near = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    near.disconnect();
    if (!latest) run();
  }, { rootMargin: "300px" });
  near.observe(form);

  window.recipeSearch = search;   // handy for checking scores from the console
})();

// "Three ways to say 12%": a first-pass illustration of the thesis question.
// Everything is invented and hard-coded. No clinical data, no live LLM calls, nothing is saved.
(function () {
  const root = document.getElementById('risk-demo');
  if (!root) return;
  root.hidden = false;

  const RISK = 12;
  let tab = 'words', spread = 0, mode = 'free';

  const tabs = root.querySelectorAll('[role="tab"]');
  const panel = root.querySelector('.risk-panel');
  const slider = root.querySelector('#spread');
  const spreadOut = root.querySelector('.spread-out');

  function words(lo, hi) {
    const name = v => v < 5 ? 'low' : v < 15 ? 'low-to-moderate' : v < 25 ? 'moderate' : 'high';
    if (lo === hi) return `Alex has a <strong>${name(RISK)}</strong> risk.`;
    const a = name(lo), b = name(hi);
    return a === b ? `Alex's risk is <strong>${a}</strong>, though the model is not certain.`
                   : `Alex's risk is <strong>somewhere between ${a} and ${b}</strong>.`;
  }
  function percent(lo, hi) {
    const label = lo === hi ? `${RISK}%` : `${RISK}% (likely between ${lo}% and ${hi}%)`;
    return `<p style="font-size:1.6rem;margin:0 0 8px"><strong>${label}</strong></p>
      <svg viewBox="0 0 300 24" role="img" aria-label="Bar showing ${RISK} percent${lo !== hi ? `, range ${lo} to ${hi} percent` : ''}">
        <rect x="0" y="4" width="300" height="16" rx="8" fill="currentColor" fill-opacity=".12"/>
        ${lo !== hi ? `<rect x="${lo * 3}" y="4" width="${(hi - lo) * 3}" height="16" fill="var(--accent)" fill-opacity=".3"/>` : ''}
        <rect x="0" y="4" width="${RISK * 3}" height="16" rx="8" fill="var(--accent)"/>
      </svg>
      <p class="explain">0% on the left, 100% on the right.</p>`;
  }
  function grid(lo, hi) {
    // Filled circles = will have the event. Hollow dashed squares = "maybe" (the uncertainty).
    let cells = '';
    for (let i = 0; i < 100; i++) {
      const x = (i % 10) * 22 + 11, y = Math.floor(i / 10) * 22 + 11;
      if (i < lo) cells += `<circle cx="${x}" cy="${y}" r="8" fill="var(--accent)"/>`;
      else if (i < hi) cells += `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="3 2"/>`;
      else cells += `<circle cx="${x}" cy="${y}" r="8" fill="none" stroke="currentColor" stroke-opacity=".3"/>`;
    }
    const txt = lo === hi ? `${RISK} in 100 people like Alex` : `Between ${lo} and ${hi} in 100 people like Alex`;
    const alt = lo === hi ? `${RISK} of 100 filled` : `${lo} of 100 filled, ${hi - lo} more marked as maybe`;
    return `<p style="margin:0 0 8px"><strong>${txt}</strong> will have a heart problem in the next ten years.</p>
      <svg viewBox="0 0 220 220" style="max-width:260px" role="img" aria-label="${alt}">${cells}</svg>
      ${lo !== hi ? '<p class="explain">Dashed squares are the "maybe" group the model is unsure about.</p>' : ''}`;
  }

  function render() {
    const lo = Math.max(0, RISK - spread), hi = RISK + spread;
    tabs.forEach(t => { const on = t.dataset.tab === tab; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
    panel.innerHTML = tab === 'words' ? `<p style="font-size:1.25rem">${words(lo, hi)}</p>` : tab === 'percent' ? percent(lo, hi) : grid(lo, hi);
    spreadOut.textContent = spread === 0 ? 'none' : `±${spread} points (${lo}% to ${hi}%)`;
  }

  tabs.forEach((t, i) => {
    t.addEventListener('click', () => { tab = t.dataset.tab; render(); });
    t.addEventListener('keydown', e => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      tab = n.dataset.tab; render(); n.focus();
    });
  });
  slider.addEventListener('input', () => { spread = +slider.value; render(); });

  // Quick question: shows a note, stores nothing.
  root.querySelectorAll('.pick').forEach(b => b.addEventListener('click', () => {
    root.querySelectorAll('.pick').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    root.querySelector('.pick-note').textContent = `You picked ${b.textContent.toLowerCase()}. Research on risk communication suggests many people find counts like "12 in 100" easier to picture than percentages, which is one thing my study will test. This demo is not part of my study, and your answer isn't saved or sent anywhere.`;
  }));

  // Free LLM vs controller + LLM: both answers are scripted.
  const ANSWERS = {
    free: `Alex's risk is 12%, mainly because of high blood pressure and age. <mark>Stress at work is also likely raising the risk</mark>, so reducing stress would help bring it down.`,
    controlled: `Alex's risk is 12%. The two factors that raise it most are blood pressure (148/92) and age (54). Not smoking lowers it.`
  };
  const modeBtns = root.querySelectorAll('.mode');
  function renderMode() {
    modeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    root.querySelector('.answer').innerHTML = `<p><strong>Q:</strong> Why is Alex's risk 12%?</p><p><strong>A:</strong> ${ANSWERS[mode]}</p>`;
    root.querySelector('.answer-note').innerHTML = mode === 'free'
      ? '<span class="warn">The underlined claim is invented. The model never looked at stress: it isn\'t one of its inputs. A free-running LLM can sound just as confident when it makes things up.</span>'
      : 'Every statement maps to a factor the model actually used:';
    root.querySelector('.factors').hidden = mode === 'free';
  }
  modeBtns.forEach(b => b.addEventListener('click', () => { mode = b.dataset.mode; renderMode(); }));

  render(); renderMode();
})();

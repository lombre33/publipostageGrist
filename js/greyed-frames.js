// Un cadre en tirets autour d'un groupe d'icônes grisé en entier (audit d'interface du 23/12, css/greyed.css) : le gris moyen seul ne dit pas assez qu'une barre est inactive. Un « groupe »
// est ce qui se tient entre deux traits de séparation (ou le bloc du titre, le bloc des boutons) ; des groupes grisés voisins sur la même ligne partagent un cadre, et la barre de mise en
// forme grisée aux trois quarts au moins (la Lecture) n'en a qu'un. Rien n'est ajouté DANS les barres : les cadres sont posés sur #toolbar-top, et la souris les traverse.
const GreyedFrames = (function () {
  const HOST = 'toolbar-top';
  const FORMAT_BAR = 'v2-toolbar';
  const BARS = '#toolbar-top .bar-row, #toolbar-top #v2-toolbar';
  const SEPARATOR = '.v2-sep, .bar-sep';
  const CLUSTER = '.title-cluster, .action-cluster';
  const GREYED = ':disabled, [aria-disabled="true"], [data-pp-lock-soft]';
  const LOCKED = '.v2-hf-locked, .pp-access-locked, .pp-pdf-locked, [data-pp-lock-blocks], .is-disabled';
  const CONTROL = 'button, input, select';
  const MOSTLY = 0.75;   // part de la barre de mise en forme au-delà de laquelle elle est « grisée » : un seul cadre
  const PAD = 2;
  const ROW_GAP = 10;    // deux contrôles sur la même ligne ont leurs hauts à moins de cela

  const host = document.getElementById(HOST);
  let layer = null;
  let pending = 0;
  let drawn = '';

  const shown = control => control.getClientRects().length > 0 && !control.closest('.v2-hover-flyout') && getComputedStyle(control).visibility !== 'hidden';
  const greyed = control => control.matches(GREYED) || !!control.closest(LOCKED);

  // Les groupes d'une barre, chacun la liste de ses contrôles à l'écran.
  function groupsOf(bar) {
    const groups = [[]];
    const next = () => { if (groups[groups.length - 1].length) groups.push([]); };
    Array.from(bar.children).forEach((child) => {
      if (child.matches(SEPARATOR)) { next(); return; }
      const cluster = child.matches(CLUSTER);
      if (cluster) next();
      const controls = child.matches(CONTROL) ? [child] : Array.from(child.querySelectorAll(CONTROL));
      groups[groups.length - 1].push(...controls.filter(shown));
      if (cluster) next();
    });
    return groups.filter(group => group.length);
  }

  // Les cadres d'une suite de contrôles : un par ligne.
  function boxesOf(controls) {
    const rows = [];
    controls.map(control => control.getBoundingClientRect()).forEach((rect) => {
      const row = rows.find(r => Math.abs(r.top - rect.top) < ROW_GAP);
      if (!row) { rows.push({ left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }); return; }
      row.left = Math.min(row.left, rect.left);
      row.top = Math.min(row.top, rect.top);
      row.right = Math.max(row.right, rect.right);
      row.bottom = Math.max(row.bottom, rect.bottom);
    });
    return rows;
  }

  function boxesOfBar(bar) {
    const groups = groupsOf(bar);
    if (bar.id === FORMAT_BAR) {
      const all = groups.flat();
      if (all.length && all.filter(greyed).length / all.length >= MOSTLY) {
        const lines = boxesOf(all);
        return [lines.reduce((box, line) => ({ left: Math.min(box.left, line.left), top: Math.min(box.top, line.top), right: Math.max(box.right, line.right), bottom: Math.max(box.bottom, line.bottom) }))];
      }
    }
    const boxes = [];
    let run = [];
    const close = () => { if (run.length) boxes.push(...boxesOf(run)); run = []; };
    groups.forEach((group) => { if (group.every(greyed)) run.push(...group); else close(); });
    close();
    return boxes;
  }

  function draw() {
    pending = 0;
    const origin = host.getBoundingClientRect();
    const boxes = Array.from(document.querySelectorAll(BARS)).filter(bar => bar.getClientRects().length).flatMap(boxesOfBar).map(box => ({
      left: Math.round(box.left - origin.left - host.clientLeft - PAD), top: Math.round(box.top - origin.top - host.clientTop - PAD),
      width: Math.round(box.right - box.left + 2 * PAD), height: Math.round(box.bottom - box.top + 2 * PAD),
    }));
    const signature = JSON.stringify(boxes);
    if (signature === drawn) return;
    drawn = signature;
    layer.replaceChildren(...boxes.map((box) => {
      const frame = Dom.el('div', 'pp-greyed-frame');
      Object.assign(frame.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' });
      return frame;
    }));
  }

  function schedule() {
    if (!pending) pending = requestAnimationFrame(draw);
  }

  function watch() {
    const ours = record => record.target === layer || layer.contains(record.target) || (record.target === host && Array.from(record.addedNodes).concat(...record.removedNodes).every(node => node === layer));
    new MutationObserver((records) => { if (!records.every(ours)) schedule(); })
      .observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'disabled', 'aria-disabled', 'data-pp-lock-soft', 'data-pp-lock-blocks', 'style', 'hidden'] });
    // Le mode, le type de document et le thème se disent sur <body> et <html>.
    const outer = new MutationObserver(schedule);
    outer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    outer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    if (typeof ResizeObserver === 'function') {
      const sizes = new ResizeObserver(schedule);
      sizes.observe(host);
      document.querySelectorAll(BARS).forEach(bar => sizes.observe(bar));
    }
    window.addEventListener('resize', schedule);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  }

  if (host) {
    layer = Dom.el('div', 'pp-greyed-frames');
    layer.setAttribute('aria-hidden', 'true');
    host.appendChild(layer);
    watch();
    schedule();
  }

  return { refresh: schedule };
})();

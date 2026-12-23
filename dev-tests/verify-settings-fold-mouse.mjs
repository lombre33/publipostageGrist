#!/usr/bin/env node
// Les Réglages en deux groupes d'onglets, chaque section repliée en une ligne, au VRAI clic et au VRAI clavier, à 700x400 (le panneau de Grist) : audit d'interface du 23/12, changement n° 7,
// validé par le porteur. Avant : 9 onglets à la suite, 37 écrans à faire défiler (l'onglet Thème 8,6, Raccourcis 13,2).
//   1) la rangée des onglets : « Pour moi » devant Langue, « Pour ce document » devant Marges ; les neuf onglets d'avant, entiers, aucun coupé ; les deux libellés ne se cliquent pas ;
//   2) chaque section tient en une ligne (32 px, lisible, atteignable) et son contenu est caché ; aucun onglet ne fait plus de 2 écrans, la fenêtre entière moins de 12 (avant 37) ;
//   3) un vrai clic sur la ligne l'ouvre (son contenu se voit, ses réglages marchent), un second la referme ; Entrée et Espace au vrai clavier font de même ;
//   4) rien n'a disparu : les 52 réglages nommés d'avant et les 7 groupes de cases sont dans la fenêtre ; les deux réglages gardés par le document (le format des dates, l'e-mail lié) sont dans
//      l'onglet « Marges », plus dans Langue ni dans Email ;
//   5) une section ouverte le reste quand on change d'onglet ou qu'on referme la fenêtre ;
//   6) les raccourcis qui mènent à un réglage arrivent devant sa section OUVERTE : le bouton de l'e-mail lié (à côté de l'étoile), la touche qui ouvre la liste des touches ;
//   7) en français clair puis en anglais sombre ; aucune erreur de page.
// Les autres essais des Réglages jouent une personne qui a déjà ouvert les sections (dev-tests/grist-stub.js) ; celui-ci pose `window.__settingsFolded` et voit la fenêtre telle qu'elle s'ouvre.
// Lancé par run-headless.mjs (groupe Node « settingsFoldMouse », cf. NODE_SCRIPTS), ou seul : node dev-tests/verify-settings-fold-mouse.mjs
import { open, stopServer, sleep, pickTemplate } from './load-lib.mjs';

const PORT = Number(process.env.SETTINGS_FOLD_PORT || 9047);
const SPEC = { tables: [{ id: 'PbClients', rows: 2, columns: [{ id: 'Nom', type: 'Text' }] }], models: { count: 2, paragraphs: 2 } };
const TABS = ['language', 'theme', 'triggerKey', 'shortcuts', 'mailClient', 'pageMargins', 'rowTemplate', 'access', 'credits'];
// Les réglages nommés de la fenêtre d'avant (index.html de `0066ffd`) : chacun doit y être encore.
const CONTROLS = ['settings-language-gfs-open', 'settings-format-locale', 'settings-var-tip', 'settings-palette-gfs-open', 'settings-french-typography', 'settings-word-count', 'settings-alt-reminder',
  'settings-etat-button', 'settings-offline-editor', 'settings-trigger-char', 'settings-trigger-reload-btn', 'settings-mention-char', 'settings-switch-keys', 'settings-switch-expansion',
  'settings-keys-reset-all', 'settings-expansion-char', 'settings-expansion-abbr', 'settings-expansion-text', 'settings-expansion-submit', 'settings-expansion-cancel', 'settings-emaillink-select',
  'settings-emaillink-add', 'settings-zimbra-url', 'settings-mail-help', 'settings-email-length-warning', 'settings-margin-preset-none', 'settings-margin-preset-narrow', 'settings-margin-preset-classic',
  'settings-margin-preset-wide', 'settings-margins-link', 'settings-margin-top', 'settings-margin-right', 'settings-margin-bottom', 'settings-margin-left', 'settings-rowtemplate-enabled',
  'settings-rowtemplate-add', 'settings-rowtemplate-otherwise', 'settings-viewtemplate-set', 'settings-viewtemplate-clear', 'settings-viewopen-mode', 'settings-exportdate-column',
  'settings-rowattachment-column', 'settings-rowattachment-mode', 'settings-rowattachment-create', 'settings-access-table', 'settings-access-email', 'settings-access-readonly', 'settings-access-export',
  'settings-access-comments', 'settings-access-clean-reading', 'settings-credits-news', 'settings-close'];
const RADIO_GROUPS = ['settings-bubble-marks', 'settings-lang', 'settings-mail-client', 'settings-palette', 'settings-pdf-many', 'settings-table-padding', 'settings-theme'];
const WORDS = {
  fr: {
    groups: ['Pour moi', 'Pour ce document'], tabs: ['Langue', 'Thème', 'Insertion', 'Raccourcis', 'Email', 'Marges', 'Vue', 'Accès', 'Crédits'],
    theme: ['Bulles et puces dans l’éditeur', 'Couleurs', 'Saisie', 'Tableaux', 'Accessibilité', 'PDF en plusieurs fichiers', 'Identité de l’État (DSFR)', 'Éditeur hors ligne'],
    mail: ['Messagerie', 'Email trop long'], margins: ['Format des dates et des nombres du document', 'Email lié à ce document'],
    view: ['Modèle selon la ligne', 'Modèle par défaut de cette vue', 'Mode d’ouverture de cette vue', 'Date du dernier export PDF', 'PDF joint à la ligne'],
  },
  en: {
    groups: ['For me', 'For this document'], tabs: ['Language', 'Theme', 'Insert', 'Shortcuts', 'Email', 'Margins', 'View', 'Access', 'Credits'],
    theme: null, mail: null, margins: null, view: null,
  },
};

let total = 0, failures = 0;
function check(name, pass, notes) {
  total++;
  if (pass) console.log('  ok   - ' + name);
  else { failures++; console.log('  FAIL - ' + name + (notes !== undefined ? ' (' + JSON.stringify(notes) + ')' : '')); }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const realErrors = w => w.errors.filter(e => !/Failed to load resource|ERR_TUNNEL|net::ERR_/.test(e));

// Ce que la fenêtre montre, lu dans la page : la rangée des onglets, les lignes repliables de l'onglet affiché, ce qui défile.
const windowState = page => page.evaluate(() => {
  const opaque = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255, 255, 255)'; };
  const lum = c => {
    const [r, g, b] = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const modal = document.getElementById('settings-modal');
  const shown = !!modal && getComputedStyle(modal).display !== 'none';
  if (!shown) return { shown: false };
  const box = modal.querySelector('.pp-modal-box').getBoundingClientRect();
  const body = modal.querySelector('.settings-body');
  const bodyBox = body.getBoundingClientRect();
  const strip = Array.from(document.querySelectorAll('#settings-tabs > *')).map(el => {
    const r = el.getBoundingClientRect();
    return { text: el.textContent.trim(), tab: el.getAttribute('data-settings-tab'), group: el.classList.contains('settings-tab-group'), cut: el.scrollWidth > el.clientWidth + 1, left: Math.round(r.left), right: Math.round(r.right),
      inside: r.left >= box.left && r.right <= box.right + 0.5, contrast: Math.round(ratio(getComputedStyle(el).color, opaque(el)) * 100) / 100, focusable: el.tabIndex >= 0, at: [r.left + r.width / 2, r.top + r.height / 2] };
  });
  const panel = Array.from(modal.querySelectorAll('.settings-panel')).find(p => !p.hidden);
  const lines = Array.from(panel.querySelectorAll('.settings-fold-title')).filter(t => t.checkVisibility()).map(title => {
    const r = title.getBoundingClientRect();
    const section = title.parentElement.hasAttribute('data-settings-fold') ? title.parentElement : null;
    const content = section ? Array.from(section.children).filter(c => c !== title) : [title.nextElementSibling];
    const inView = r.top >= bodyBox.top - 0.5 && r.bottom <= bodyBox.bottom + 0.5;
    const top = inView ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
    return { id: title.id, text: title.textContent.trim(), open: title.getAttribute('aria-expanded') === 'true', role: title.getAttribute('role'), focusable: title.tabIndex === 0, height: Math.round(r.height),
      contentShown: content.some(c => c && c.checkVisibility() && c.getBoundingClientRect().height > 0), contrast: Math.round(ratio(getComputedStyle(title).color, opaque(title)) * 100) / 100,
      inView, reachable: !!top && title.contains(top), cut: title.scrollWidth > title.clientWidth + 1, at: [r.left + r.width / 2, r.top + r.height / 2] };
  });
  return { shown: true, width: Math.round(box.width), inPanel: box.left >= 0 && box.top >= 0 && box.right <= innerWidth + 0.5 && box.bottom <= innerHeight + 0.5,
    tab: (document.querySelector('.settings-tab.active') || { getAttribute: () => null }).getAttribute('data-settings-tab'), panel: panel.getAttribute('data-settings-panel'),
    screens: Math.round(body.scrollHeight / body.clientHeight * 100) / 100, strip, lines };
});
const clickAt = async (page, at) => { await page.mouse.move(at[0] - 14, at[1] + 3, { steps: 2 }); await page.mouse.move(at[0], at[1], { steps: 3 }); await page.mouse.click(at[0], at[1]); await sleep(220); };
const clickSel = async (page, sel) => {
  const at = await page.evaluate(s => { const el = document.querySelector(s); if (!el) return null; el.scrollIntoView({ block: 'nearest' }); const r = el.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, sel);
  if (!at) throw new Error('introuvable ou caché : ' + sel);
  await clickAt(page, at);
};
const openTab = (page, tab) => clickSel(page, `.settings-tab[data-settings-tab="${tab}"]`);
const lineOf = (state, id) => state.lines.find(l => l.id === id);
// Amène une ligne dans la zone visible (la molette de la personne), puis rend son état.
async function bringLine(page, id) {
  await page.evaluate(i => document.getElementById(i).scrollIntoView({ block: 'nearest' }), id);
  await sleep(150);
  return lineOf(await windowState(page), id);
}

async function run(lang, theme) {
  const tag = `[${lang} ${theme}] `;
  const T = WORDS[lang];
  console.log(`\n[${lang === 'fr' ? 'français' : 'anglais'} ${theme === 'dark' ? 'sombre' : 'clair'}]`);
  const w = await open({ spec: SPEC, port: PORT, lang, theme, onPage: p => p.addInitScript(() => { window.__settingsFolded = true; }) });
  const { page } = w;
  try {
    await clickSel(page, '#v2-btn-settings');
    await sleep(400);
    let state = await windowState(page);

    // 1) La rangée des onglets.
    const groups = state.strip.filter(s => s.group), tabs = state.strip.filter(s => !s.group);
    check(tag + 'la fenêtre s’ouvre entière dans le panneau, à la grande largeur (676 px dans 700)', state.shown && state.inPanel && state.width === 676, { width: state.width, inPanel: state.inPanel });
    check(tag + `la rangée porte deux libellés de groupe, « ${T.groups[0]} » devant le premier onglet et « ${T.groups[1]} » devant Marges, puis les neuf onglets d’avant dans leur ordre`,
      same(groups.map(g => g.text), T.groups) && same(tabs.map(t => t.tab), TABS) && same(tabs.map(t => t.text), T.tabs)
      && same(state.strip.map(s => s.group ? 'G' : s.tab), ['G', 'language', 'theme', 'triggerKey', 'shortcuts', 'mailClient', 'G', 'pageMargins', 'rowTemplate', 'access', 'credits']), state.strip.map(s => s.text));
    check(tag + 'aucun onglet ni libellé n’est coupé, tous tiennent dans la fenêtre, lisibles (>= 4,5:1)', state.strip.every(s => !s.cut && s.inside && s.contrast >= 4.5), state.strip.filter(s => s.cut || !s.inside || s.contrast < 4.5));
    check(tag + 'les deux libellés ne prennent pas le focus', groups.every(g => !g.focusable), groups.map(g => g.focusable));
    await clickAt(page, groups[1].at);
    state = await windowState(page);
    check(tag + 'un vrai clic sur « ' + T.groups[1] + ' » ne change pas d’onglet (Langue reste affiché)', state.tab === 'language' && state.panel === 'language', { tab: state.tab });

    // 2) Chaque section tient en une ligne ; plus rien ne fait des écrans.
    const screens = {};
    const linesByTab = {};
    for (const tab of TABS) {
      await openTab(page, tab);
      state = await windowState(page);
      screens[tab] = state.screens;
      linesByTab[tab] = state.lines;
    }
    const sum = Math.round(Object.values(screens).reduce((a, b) => a + b, 0) * 10) / 10;
    check(tag + 'aucun onglet ne fait plus de 2 écrans (Thème en faisait 8,6, Raccourcis 13,2)', Object.values(screens).every(s => s <= 2), screens);
    check(tag + 'la fenêtre entière fait moins de 12 écrans à faire défiler (avant : 37)', sum < 12, { sum, screens });
    const all = Object.values(linesByTab).flat();
    check(tag + 'à l’ouverture toutes les sections sont repliées : 8 dans Thème, 2 dans Email, 2 dans Marges, 5 dans Vue, et un groupe de touches par ligne dans Raccourcis',
      linesByTab.theme.length === 8 && linesByTab.mailClient.length === 2 && linesByTab.pageMargins.length === 2 && linesByTab.rowTemplate.length === 5 && linesByTab.shortcuts.length >= 4
      && linesByTab.language.length === 0 && linesByTab.triggerKey.length === 0 && linesByTab.access.length === 0 && linesByTab.credits.length === 0 && all.every(l => !l.open && !l.contentShown),
      Object.fromEntries(Object.entries(linesByTab).map(([k, v]) => [k, v.length + (v.some(l => l.open || l.contentShown) ? ' (ouverte)' : '')])));
    check(tag + 'chaque ligne est un bouton au clavier (role, focus), haute de 24 px au moins, sans texte coupé, lisible (>= 4,5:1)',
      all.every(l => l.role === 'button' && l.focusable && l.height >= 24 && !l.cut && l.contrast >= 4.5), all.filter(l => !(l.role === 'button' && l.focusable && l.height >= 24 && !l.cut && l.contrast >= 4.5)));
    if (T.theme) {
      check(tag + 'les titres des sections sont ceux d’avant, dans leur ordre (Thème, Email, Marges, Vue)',
        same(linesByTab.theme.map(l => l.text), T.theme) && same(linesByTab.mailClient.map(l => l.text), T.mail) && same(linesByTab.pageMargins.map(l => l.text), T.margins) && same(linesByTab.rowTemplate.map(l => l.text), T.view),
        { theme: linesByTab.theme.map(l => l.text), mail: linesByTab.mailClient.map(l => l.text), margins: linesByTab.pageMargins.map(l => l.text), view: linesByTab.rowTemplate.map(l => l.text) });
    }

    // 3) Un vrai clic ouvre, un second referme ; le clavier aussi.
    await openTab(page, 'theme');
    let line = await bringLine(page, 'settings-table-padding-title');
    check(tag + 'la ligne « Tableaux » se voit et rien ne la recouvre', !!line && line.inView && line.reachable, line);
    await clickAt(page, line.at);
    line = await bringLine(page, 'settings-table-padding-title');
    check(tag + 'un vrai clic sur la ligne l’ouvre : son contenu se voit, aria-expanded le dit', !!line && line.open && line.contentShown, line);
    await clickSel(page, 'input[name="settings-table-padding"][value="large"]');
    const padding = await page.evaluate(() => ({ checked: (document.querySelector('input[name="settings-table-padding"]:checked') || {}).value, stored: localStorage.getItem('pp_table_padding') }));
    check(tag + 'dans la section ouverte, un vrai clic sur « Large » change le réglage (la case, et ce que le navigateur garde)', padding.checked === 'large' && padding.stored === 'large', padding);
    await clickSel(page, 'input[name="settings-table-padding"][value="normal"]');
    line = await bringLine(page, 'settings-table-padding-title');
    await clickAt(page, line.at);
    line = await bringLine(page, 'settings-table-padding-title');
    check(tag + 'un second clic la referme : son contenu ne se voit plus', !!line && !line.open && !line.contentShown, line);
    await page.evaluate(() => document.getElementById('settings-typing-title').focus());
    await page.keyboard.press('Enter');
    await sleep(200);
    line = await bringLine(page, 'settings-typing-title');
    check(tag + 'Entrée au vrai clavier, le focus sur la ligne « Saisie », l’ouvre', !!line && line.open && line.contentShown, line);
    const scrollBefore = await page.evaluate(() => document.querySelector('#settings-modal .settings-body').scrollTop);
    await page.keyboard.press('Space');
    await sleep(200);
    line = await bringLine(page, 'settings-typing-title');
    const scrollAfter = await page.evaluate(() => document.querySelector('#settings-modal .settings-body').scrollTop);
    check(tag + 'Espace la referme, sans faire défiler la fenêtre', !!line && !line.open && !line.contentShown && scrollAfter === scrollBefore, { line, scrollBefore, scrollAfter });

    // Raccourcis : un groupe de touches s'ouvre sur ses touches.
    await openTab(page, 'shortcuts');
    state = await windowState(page);
    const group = state.lines[0];
    await clickAt(page, group.at);
    const keys = await page.evaluate(id => { const rows = document.getElementById(id).nextElementSibling; return { shown: rows.checkVisibility(), keys: rows.querySelectorAll('.settings-key-btn').length }; }, group.id);
    check(tag + 'Raccourcis : un vrai clic sur un groupe de touches montre ses touches', keys.shown && keys.keys >= 2, keys);
    await clickAt(page, group.at);

    // 4) Rien n'a disparu ; les deux réglages du document ont changé d'onglet.
    const kept = await page.evaluate(({ ids, groups }) => {
      const modal = document.getElementById('settings-modal');
      const panelOf = id => { const el = document.getElementById(id); const p = el && el.closest('.settings-panel'); return p ? p.getAttribute('data-settings-panel') : null; };
      return { missing: ids.filter(id => !modal.querySelector('#' + id)), groups: groups.filter(name => modal.querySelectorAll('input[name="' + name + '"]').length < 2),
        formatLocale: panelOf('settings-format-locale'), emailLink: panelOf('settings-emaillink-select'), mailClient: panelOf('settings-zimbra-url') };
    }, { ids: CONTROLS, groups: RADIO_GROUPS });
    check(tag + 'rien n’a disparu : les 52 réglages nommés d’avant et les 7 groupes de cases sont dans la fenêtre', kept.missing.length === 0 && kept.groups.length === 0, kept);
    check(tag + 'le format des dates et l’e-mail lié, que le document garde, sont dans l’onglet Marges (« pour ce document ») ; la messagerie reste dans Email', kept.formatLocale === 'pageMargins' && kept.emailLink === 'pageMargins' && kept.mailClient === 'mailClient', kept);

    // 5) Une section ouverte le reste.
    await openTab(page, 'pageMargins');
    line = await bringLine(page, 'settings-format-locale-title');
    await clickAt(page, line.at);
    line = await bringLine(page, 'settings-format-locale-title');
    const select = await page.evaluate(() => { const s = document.getElementById('settings-format-locale'); return { shown: s.checkVisibility(), options: s.options.length }; });
    check(tag + 'Marges : la ligne du format des dates s’ouvre sur sa liste', !!line && line.open && select.shown && select.options >= 2, { line, select });
    await openTab(page, 'language');
    await openTab(page, 'pageMargins');
    line = await bringLine(page, 'settings-format-locale-title');
    check(tag + 'elle reste ouverte quand on change d’onglet puis qu’on revient', !!line && line.open && line.contentShown, line);
    await clickSel(page, '#settings-close');
    await sleep(250);
    await clickSel(page, '#v2-btn-settings');
    await sleep(350);
    state = await windowState(page);
    line = await bringLine(page, 'settings-format-locale-title');
    check(tag + 'et quand on referme la fenêtre puis qu’on la rouvre (elle revient sur l’onglet laissé)', state.tab === 'pageMargins' && !!line && line.open && line.contentShown, { tab: state.tab, line });
    await clickAt(page, line.at);
    await clickSel(page, '#settings-close');
    await sleep(250);

    // 6) Les raccourcis qui mènent à un réglage arrivent devant sa section ouverte.
    // Un document enregistré, sans e-mail lié : le bouton à côté de l'étoile mène alors au réglage du lien.
    if (await page.evaluate(() => Templates.getCurrentId()) == null) await pickTemplate(page, 'Modèle 0001');
    await page.mouse.move(690, 390, { steps: 3 });
    await sleep(400);
    const linkButton = await page.evaluate(() => { const b = document.getElementById('btn-linked-email'); if (!b) return null; const r = b.getBoundingClientRect(); return { shown: r.width > 0, disabled: b.disabled || b.getAttribute('aria-disabled') === 'true', at: [r.left + r.width / 2, r.top + r.height / 2] }; });
    if (linkButton && linkButton.shown && !linkButton.disabled) {
      await clickAt(page, linkButton.at);
      await sleep(450);
      state = await windowState(page);
      const arrived = state.shown ? lineOf(state, 'settings-emaillink-title') : null;
      check(tag + 'le bouton de l’e-mail lié (à côté de l’étoile) ouvre Réglages sur Marges, la section de l’e-mail lié OUVERTE et à l’écran', state.shown && state.tab === 'pageMargins' && !!arrived && arrived.open && arrived.contentShown && arrived.inView,
        { shown: state.shown, tab: state.tab, arrived });
      if (state.shown) { await clickAt(page, arrived.at); await clickSel(page, '#settings-close'); await sleep(250); }
    } else check(tag + 'le bouton de l’e-mail lié est là et actif sur un document enregistré', false, linkButton);
    // Ctrl + / au vrai clavier (l'action « keysList » de js/shortcuts.js), le curseur dans le document.
    const jumped = await page.evaluate(() => { const action = Shortcuts.ACTIONS.find(a => a.id === 'keysList'); return action ? action.id : null; });
    if (jumped) {
      await page.evaluate(() => EditorCore.getEditor().commands.focus());
      await page.keyboard.press('Control+/');
      await sleep(500);
      state = await windowState(page);
      const focus = await page.evaluate(() => { const el = document.activeElement; return { key: !!el && el.classList.contains('settings-key-btn'), shown: !!el && el.checkVisibility(), group: el && el.closest('.settings-keys-rows') ? el.closest('.settings-keys-rows').previousElementSibling.getAttribute('aria-expanded') : null }; });
      check(tag + 'Ctrl + / (la liste des touches) ouvre Réglages sur Raccourcis, le premier groupe OUVERT et le focus sur sa première touche, visible', state.shown && state.tab === 'shortcuts' && focus.key && focus.shown && focus.group === 'true', { tab: state.tab, focus });
      if (state.shown) { await clickSel(page, '#settings-close'); await sleep(200); }
    } else check(tag + 'l’action qui ouvre la liste des touches existe', false, jumped);

    check(tag + 'aucune erreur de page', realErrors(w).length === 0, realErrors(w).slice(0, 3));
  } catch (e) {
    check(tag + 'le scénario va jusqu’au bout', false, String((e && e.message) || e).split('\n')[0]);
  } finally {
    await w.browser.close();
  }
}

console.log('=== settingsFoldMouse (Node, souris et clavier réels, 700x400) ===');
try {
  await run('fr', 'light');
  await run('en', 'dark');
} finally {
  await stopServer();
}
console.log('\n' + (total - failures) + '/' + total + ' passés');
process.exit(failures ? 1 : 0);

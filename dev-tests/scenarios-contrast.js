// Suite "contrast" - contrastes mesurés sur les éléments réels, en thème clair puis sombre (audit UX/UI du 2026-09-29, constat F5).
//
// Seuils : 4,5:1 pour un texte, 3:1 pour un anneau de focus (WCAG 2.1, 1.4.3 et 1.4.11). Chaque cas relève la couleur CALCULÉE de l'élément (celle que le
// navigateur peint, jetons CSS résolus) et la compose sur son vrai fond : le premier ancêtre opaque, ou le blanc à défaut. Un fond ou une couleur écrits en
// dur qui ne suivent pas le thème sont donc attrapés sans qu'on ait à les connaître.
//
// Le thème se change comme le fait js/settings.js (attribut data-theme sur <html>) ; chaque cas remet celui qu'il a trouvé.
(function () {
  const cases = [];
  const html = document.documentElement;

  function parseColor(str) {
    // Un mélange (color-mix) ressort du navigateur en `color(srgb 0.34 0.38 0.45)`, composantes de 0 à 1.
    const srgb = String(str).match(/^color\(srgb\s+([^)]+)\)/);
    if (srgb) {
      const q = srgb[1].split(/[\s\/]+/).filter(Boolean).map(Number);
      return { r: q[0] * 255, g: q[1] * 255, b: q[2] * 255, a: q.length > 3 ? q[3] : 1 };
    }
    const m = String(str).match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  const over = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = c => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const round2 = n => Math.round(n * 100) / 100;

  // Fond réellement peint derrière `el` : les fonds translucides des ancêtres se composent jusqu'au premier opaque (blanc du navigateur en dernier recours).
  function backgroundOf(el) {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const c = parseColor(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  }
  const colorOf = (el, pseudo) => {
    const cs = getComputedStyle(el, pseudo || null);
    const c = parseColor(cs.color);
    if (c && pseudo) c.a *= parseFloat(cs.opacity);
    return c;
  };
  const textRatio = (el, pseudo) => { const bg = backgroundOf(el); return ratio(over(colorOf(el, pseudo), bg), bg); };

  // Rend `probe(theme)` pour clair puis sombre et remet le thème d'origine.
  // Les transitions sont coupées le temps de la mesure : une couleur en transition rend la valeur de départ juste après le changement de thème (les boutons
  // pleins de la barre ont un `transition: background`), donc une mesure « en sombre » lirait encore le clair.
  function inBothThemes(probe) {
    const before = html.getAttribute('data-theme');
    const noMotion = document.createElement('style');
    noMotion.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
    document.head.appendChild(noMotion);
    const out = {};
    try {
      for (const theme of ['light', 'dark']) {
        html.setAttribute('data-theme', theme);
        out[theme] = probe(theme);
      }
    } finally {
      if (before === null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', before);
      noMotion.remove();
    }
    return out;
  }
  const failing = (byTheme, min) => {
    const bad = [];
    for (const theme of Object.keys(byTheme)) {
      for (const [name, value] of Object.entries(byTheme[theme])) if (!(value >= min)) bad.push(theme + ' ' + name + ' ' + value);
    }
    return bad;
  };

  // Élément fabriqué pour une règle qui ne vit que dans une fenêtre ouverte à la demande : posé dans <body>, retiré aussitôt.
  function withProbe(markup, fn) {
    const host = document.createElement('div');
    host.innerHTML = markup;
    document.body.appendChild(host);
    try { return fn(host.firstElementChild); } finally { host.remove(); }
  }

  // Idem dans « Organiser mes documents » : ses règles vivent sous #template-organize-modal (elles ne sortent jamais de la fenêtre), le cadre est donc l'hôte. Fermée, la fenêtre n'a pas de rendu, mais les
  // couleurs calculées existent quand même.
  function withModalProbe(markup, fn) {
    const content = document.querySelector('#template-organize-modal .template-organize-modal-content');
    const host = document.createElement('div');
    host.innerHTML = markup;
    content.appendChild(host);
    try { return fn(host); } finally { host.remove(); }
  }

  cases.push({
    id: 'contrast_faint_text_reaches_4_5_on_its_background_in_light_and_dark',
    description: 'Texte discret (onglets inactifs des Réglages, introductions des fenêtres) : 4,5:1 au moins sur son fond, en clair et en sombre',
    run: async () => {
      const byTheme = inBothThemes(() => {
        const tab = Array.from(document.querySelectorAll('.settings-tab')).find(t => !t.classList.contains('active'));
        return {
          'onglet inactif des Réglages': round2(textRatio(tab)),
          'introduction de Organiser mes documents': round2(textRatio(document.querySelector('.tom-intro'))),
          'introduction du macro-modèle': round2(textRatio(document.querySelector('.macro-editor-intro'))),
        };
      });
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  cases.push({
    id: 'contrast_credits_links_follow_the_accent_colour_in_light_and_dark',
    description: 'Liens des Crédits : couleur d’accent (pas le bleu du navigateur), 4,5:1 au moins sur le fond de la fenêtre, en clair et en sombre',
    run: async () => {
      const notAccent = [];
      const byTheme = inBothThemes(theme => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--accent)';
        document.body.appendChild(probe);
        const accentColor = getComputedStyle(probe).color;
        probe.remove();
        const out = {};
        ['settings-credits-website-link', 'settings-credits-license-link'].forEach(id => {
          const link = document.getElementById(id);
          out[id] = round2(textRatio(link));
          if (getComputedStyle(link).color !== accentColor) notAccent.push(theme + ' ' + id + ' ' + getComputedStyle(link).color);
        });
        return out;
      });
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0 && notAccent.length === 0, notes: JSON.stringify({ bad, notAccent, byTheme }) };
    },
  });

  cases.push({
    id: 'contrast_solid_buttons_keep_white_text_at_4_5_in_light_and_dark',
    description: 'Boutons pleins à texte blanc (Exporter, Créer l’email, Utiliser ce template, Valider une fenêtre…) : 4,5:1 au moins, le fond ne s’éclaircit pas en sombre. Enregistrer n’en est plus un depuis le 23/12 (un bouton d’icône avec sa coche : le cas suivant le mesure)',
    run: async () => {
      const solid = [
        ['Exporter en PDF', '#btn-export-pdf'], ['Créer l’email', '#btn-create-email'], ['Modifier la composition', '#btn-edit-macro'],
        ['Utiliser ce template', '#tpl-preview-use-empty'], ['Utiliser avec une nouvelle table', '#tpl-preview-use-data'], ['Macro : Enregistrer', '#macro-editor-save'],
        ['Fenêtre de variable : Enregistrer', null, '<div class="var-modal-actions"><button class="var-modal-primary">Enregistrer</button></div>'],
        ['Filtre actif de la galerie', null, '<div class="tpl-gallery-tags"><button class="tpl-gallery-tag is-active">test</button></div>'],
        ['Recharger', null, '<div class="settings-trigger-reload-notice"><button>Recharger</button></div>'],
        ['Terminer l’en-tête', null, '<div><button class="v2-hf-btn-done">Terminer</button></div>'],
        ['Fusion de zone 2 colonnes', null, '<div class="tiptap"><button class="two-columns-mm-button">mm</button></div>'],
      ];
      const byTheme = inBothThemes(() => {
        const out = {};
        for (const [label, sel, markup] of solid) {
          const measure = el => {
            const text = parseColor(getComputedStyle(el).color);
            const bg = parseColor(getComputedStyle(el).backgroundColor);
            return round2(ratio(text, over(bg, { r: 255, g: 255, b: 255, a: 1 })));
          };
          out[label] = sel ? measure(document.querySelector(sel)) : withProbe(markup, host => measure(host.querySelector('button')));
        }
        return out;
      });
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  cases.push({
    id: 'contrast_save_button_glyph_and_its_autosave_tick_reach_4_5_with_autosave_on_and_off_in_light_and_dark',
    description: 'Bouton Enregistrer (un bouton d’icône, js/main.js:wireSaveMenu) : son glyphe se lit à 4,5:1 au moins sur le fond de la barre, enregistrement automatique allumé comme coupé ; la coche qui dit « automatique allumé » est blanche sur une pastille bleue à 4,5:1 au moins, et la pastille se détache du fond de la barre à 3:1 au moins, en clair et en sombre ; le glyphe dessiné est bien de la couleur du texte',
    run: async () => {
      const btn = document.getElementById('btn-save');
      const tick = btn.querySelector('.save-auto-tick');
      if (!tick) return { pass: false, notes: 'la coche de l’enregistrement automatique est absente du bouton' };
      const had = btn.classList.contains('is-autosave-off');
      try {
        const byTheme = inBothThemes(() => {
          const white = { r: 255, g: 255, b: 255, a: 1 };
          const bar = over(parseColor(getComputedStyle(document.getElementById('toolbar-top')).backgroundColor), white);
          const glyphOn = () => round2(ratio(parseColor(getComputedStyle(btn).color), over(parseColor(getComputedStyle(btn).backgroundColor), bar)));
          btn.classList.remove('is-autosave-off');
          const disc = over(parseColor(getComputedStyle(tick).backgroundColor), bar);
          const out = {
            'glyphe, automatique allumé': glyphOn(),
            'coche sur sa pastille': round2(ratio(parseColor(getComputedStyle(tick, '::before').backgroundColor), disc)),
            // 3:1 suffit à un dessin (WCAG 1.4.11) : ramené à l'échelle du seuil de 4,5 que `failing` applique à toutes les lignes.
            'pastille sur la barre (seuil 3 ramené à 4,5)': round2(ratio(disc, bar) * 1.5),
          };
          btn.classList.add('is-autosave-off');
          out['glyphe, automatique coupé'] = glyphOn();
          return out;
        });
        const sameGlyph = getComputedStyle(btn).color === getComputedStyle(btn, '::before').backgroundColor;
        const bad = failing(byTheme, 4.5);
        return { pass: bad.length === 0 && sameGlyph, notes: JSON.stringify({ bad, sameGlyph, byTheme }) };
      } finally {
        btn.classList.toggle('is-autosave-off', had);
      }
    },
  });

  cases.push({
    id: 'contrast_field_hint_text_reaches_4_5_in_dark_and_light_keeps_browser_default',
    description: 'Texte d’aide d’un champ (« Rechercher un modèle… ») : 4,5:1 au moins sur le fond du champ, en clair et en sombre',
    run: async () => {
      const byTheme = inBothThemes(() => {
        const input = document.getElementById('tpl-gallery-search');
        return { 'Rechercher un modèle…': round2(textRatio(input, '::placeholder')) };
      });
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  // Les champs texte à bulles de l'email (js/field-editor.js) : l'indication du champ vide est dessinée par la feuille de style (css/field-editor.css, `::before` de l'élément), non plus par le
  // `::placeholder` d'un <input> ; le curseur dans le champ se voit à son liseré d'accent (`:focus-within`).
  cases.push({
    id: 'contrast_email_bubble_fields_hint_reaches_4_5_and_focus_border_3_to_1',
    description: 'Champs de l’email à bulles (Objet, À, Cc) : indication du champ vide 4,5:1 au moins sur le fond du champ ; le curseur dedans, liseré d’accent 3:1 au moins contre le fond de la barre ; en clair et en sombre',
    run: async (h) => {
      h.openFlyout('#v2-new-template-group');
      await h.clickButton('v2-btn-new-email');
      await h.sleep(300);
      const ids = ['v2-email-subject', 'v2-email-to', 'v2-email-cc'];
      try {
        const byTheme = inBothThemes(() => {
          const out = {};
          ids.forEach(id => {
            const host = document.getElementById(id);
            host.value = '';
            out['indication de ' + id] = round2(textRatio(host, '::before'));
          });
          const host = document.getElementById(ids[0]);
          host.focus();
          const ring = parseColor(getComputedStyle(host).borderTopColor);
          const bg = backgroundOf(host.parentElement);
          out['liseré de focus (3:1)'] = host.matches(':focus-within') && ring ? round2(ratio(over(ring, bg), bg)) : 0;
          host.blur();
          return out;
        });
        const ringLow = Object.keys(byTheme).filter(t => !(byTheme[t]['liseré de focus (3:1)'] >= 3));
        const textsBad = [];
        for (const theme of Object.keys(byTheme)) for (const [name, value] of Object.entries(byTheme[theme])) if (name !== 'liseré de focus (3:1)' && !(value >= 4.5)) textsBad.push(theme + ' ' + name + ' ' + value);
        return { pass: textsBad.length === 0 && ringLow.length === 0, notes: JSON.stringify({ textsBad, ringLow, byTheme }) };
      } finally {
        h.openFlyout('#v2-new-template-group');
        await h.clickButton('v2-btn-new-document');
        await h.sleep(200);
      }
    },
  });

  cases.push({
    id: 'contrast_template_picker_focus_ring_is_3_to_1_against_what_it_borders',
    description: 'Anneau de focus du sélecteur de modèle (bouton et lignes de la liste) : 3:1 au moins contre le fond qu’il borde, en clair et en sombre',
    run: async (h) => {
      // La liste n'a plus de ligne « Nouveau modèle » : sans modèle enregistré elle n'a aucune ligne à mesurer.
      if (!Templates.getCached().length) {
        h.openFlyout('#v2-new-template-group');
        await h.clickButton('v2-btn-new-document');
        await h.sleep(50);
        Editor.setHTML('<p>Contraste</p>');
        document.getElementById('template-name').value = 'Contraste - Modèle';
        await h.clickButton('btn-save');
        await h.sleep(400);
      }
      const trigger = document.querySelector('.tts-trigger');
      const popup = document.querySelector('.tts-popup');
      const wasOpen = popup && popup.classList.contains('is-open');
      if (!wasOpen) trigger.click();
      await new Promise(r => setTimeout(r, 250));
      const row = document.querySelector('.tts-popup .tts-row');
      try {
        const byTheme = inBothThemes(() => {
          const out = {};
          const ring = el => {
            el.focus();
            const cs = getComputedStyle(el);
            const focusVisible = el.matches(':focus-visible');
            const ringColor = parseColor(cs.outlineColor);
            const bg = backgroundOf(el);
            return { focusVisible, width: cs.outlineWidth, value: focusVisible && ringColor ? round2(ratio(over(ringColor, bg), bg)) : 0 };
          };
          const t = ring(trigger);
          out['bouton'] = t.value;
          if (row) { const r = ring(row); out['ligne'] = r.value; }
          return out;
        });
        const bad = failing(byTheme, 3);
        return { pass: bad.length === 0 && !!row, notes: JSON.stringify({ bad, byTheme, rows: !!row }) };
      } finally {
        if (!wasOpen) trigger.click();
        trigger.blur();
      }
    },
  });

  cases.push({
    id: 'contrast_template_list_header_and_empty_text_reach_4_5_and_organize_focus_ring_3_to_1',
    description: 'En-tête de la liste des modèles (champ de recherche : son texte d’invite et ce qu’on y tape ; bouton « Organiser ») et phrase « Aucun modèle enregistré » (la même classe porte « Aucun document ne correspond ») : 4,5:1 au moins sur le fond du panneau ; anneau de focus du bouton « Organiser » et du champ : 3:1 ; en clair et en sombre',
    run: async () => {
      const trigger = document.querySelector('.tts-trigger');
      const popup = document.querySelector('.tts-popup');
      const wasOpen = popup && popup.classList.contains('is-open');
      if (!wasOpen) trigger.click();
      await new Promise(r => setTimeout(r, 250));
      try {
        const search = document.querySelector('.tts-head .tts-search');
        const organize = document.getElementById('btn-organize-templates');
        const byTheme = inBothThemes(() => {
          const out = {
            'invite du champ de recherche': round2(textRatio(search, '::placeholder')),
            'texte tapé dans le champ de recherche': round2(textRatio(search)),
            'bouton Organiser': round2(textRatio(organize.querySelector('.tts-organize-label') || organize)),
            'écran vide de la liste, titre et phrase': withProbe('<div class="tts-popup is-open" style="position:static;"><div class="pp-empty tts-empty"><p class="pp-empty-title">x</p><p class="pp-empty-text">x</p></div></div>', p => round2(Math.min(textRatio(p.querySelector('.pp-empty-title')), textRatio(p.querySelector('.pp-empty-text'))))),
          };
          organize.focus();
          const cs = getComputedStyle(organize);
          const ringColor = parseColor(cs.outlineColor);
          const bg = backgroundOf(organize);
          out['anneau de focus (3:1)'] = organize.matches(':focus-visible') && ringColor ? round2(ratio(over(ringColor, bg), bg)) : 0;
          search.focus();
          const searchRing = parseColor(getComputedStyle(search).outlineColor);
          const searchBg = backgroundOf(search);
          out['anneau de focus du champ (3:1)'] = search.matches(':focus-visible') && searchRing ? round2(ratio(over(searchRing, searchBg), searchBg)) : 0;
          return out;
        });
        const ringLow = Object.keys(byTheme).filter(t => !(byTheme[t]['anneau de focus (3:1)'] >= 3 && byTheme[t]['anneau de focus du champ (3:1)'] >= 3));
        const textsBad = [];
        for (const theme of Object.keys(byTheme)) for (const [name, value] of Object.entries(byTheme[theme])) if (!name.startsWith('anneau de focus') && !(value >= 4.5)) textsBad.push(theme + ' ' + name + ' ' + value);
        return { pass: textsBad.length === 0 && ringLow.length === 0, notes: JSON.stringify({ textsBad, ringLow, byTheme }) };
      } finally {
        if (!wasOpen) trigger.click();
        trigger.blur();
      }
    },
  });

  cases.push({
    id: 'contrast_links_blocks_menu_link_window_and_link_text_reach_4_5_in_light_and_dark',
    description: 'Menu Lien et blocs de contenu (lignes, raccourci Ctrl+K, ligne active), fenêtre de lien (aide, erreur, Retirer le lien), info-bulle d’un lien et lien du document : 4,5:1 au moins, en clair et en sombre',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<p>Voir <a href="https://exemple.fr">ce site</a></p>');
      await new Promise(r => setTimeout(r, 100));
      // La fenêtre de lien, ouverte sur le lien (« Retirer le lien » visible), avec une erreur affichée.
      const range = document.createRange();
      const textNode = document.querySelector('.tiptap a').firstChild;
      range.setStart(textNode, 2); range.collapse(true);
      document.querySelector('.tiptap').focus();
      window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
      await new Promise(r => setTimeout(r, 120));
      LinkDialog.open();
      const url = document.getElementById('pp-link-url');
      url.value = 'nope';
      document.querySelector('#pp-link-modal .var-modal-primary').click();
      const flyout = h.openFlyout('#v2-blocks-group');
      const activeRow = document.getElementById('v2-btn-citation');
      activeRow.classList.add('is-active');
      let byTheme;
      try {
        byTheme = inBothThemes(() => {
          const out = {};
          out['lien du document (sur la page)'] = round2(textRatio(document.querySelector('.tiptap a')));
          out['ligne Lien du menu'] = round2(textRatio(document.querySelector('#v2-row-link > span:nth-child(2)')));
          out['raccourci Ctrl+K du menu'] = round2(textRatio(document.getElementById('v2-row-link-kbd')));
          out['ligne Bloc de code du menu'] = round2(textRatio(document.querySelector('#v2-btn-code-block > span:nth-child(2)')));
          out['ligne active du menu'] = round2(textRatio(activeRow));
          out['titre du volet du menu'] = round2(textRatio(flyout.querySelector('.v2-hover-flyout-label')));
          out['aide sous le champ adresse'] = round2(textRatio(document.getElementById('pp-link-hint')));
          out['erreur sous le champ adresse'] = round2(textRatio(document.getElementById('pp-link-error')));
          const remove = document.querySelector('#pp-link-modal .var-modal-danger');
          out['Retirer le lien'] = round2(textRatio(remove));
          withProbe('<div class="pp-link-tip"><span class="pp-link-tip-url">https://exemple.fr</span><span class="pp-link-tip-hint">Ctrl+clic pour ouvrir</span></div>', tip => {
            out['info-bulle : adresse'] = round2(textRatio(tip.querySelector('.pp-link-tip-url')));
            out['info-bulle : indication'] = round2(textRatio(tip.querySelector('.pp-link-tip-hint')));
          });
          return out;
        });
      } finally {
        activeRow.classList.remove('is-active');
        flyout.style.display = ''; flyout.style.opacity = ''; flyout.style.visibility = ''; flyout.style.pointerEvents = '';
        document.querySelector('#pp-link-modal .var-modal-actions button:not(.var-modal-primary):not(.var-modal-danger)').click();
      }
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  cases.push({
    id: 'contrast_save_menu_texts_reach_4_5_tick_and_row_focus_ring_3_to_1',
    description: 'Menu du bouton Enregistrer : titre et lignes 4,5:1 au moins sur le fond du menu ; coche de « Enregistrement automatique » et anneau de focus des lignes 3:1 ; en clair et en sombre',
    run: async (h) => {
      const flyout = h.openFlyout('#v2-save-group');
      const title = document.getElementById('v2-save-flyout-label');
      const saveAs = document.getElementById('v2-btn-save-as');
      const auto = document.getElementById('v2-btn-autosave');
      try {
        const byTheme = inBothThemes(() => {
          const bg = backgroundOf(flyout);
          const out = {
            'titre du menu': round2(textRatio(title)),
            'ligne Enregistrer sous': round2(textRatio(saveAs)),
            'ligne Enregistrement automatique': round2(textRatio(auto)),
          };
          const tick = parseColor(getComputedStyle(auto, '::after').backgroundColor);
          out['coche (3:1)'] = tick ? round2(ratio(over(tick, bg), bg)) : 0;
          saveAs.focus();
          const ring = parseColor(getComputedStyle(saveAs).outlineColor);
          out['anneau de focus (3:1)'] = saveAs.matches(':focus-visible') && ring ? round2(ratio(over(ring, bg), bg)) : 0;
          saveAs.blur();
          return out;
        });
        const low = [];
        for (const theme of Object.keys(byTheme)) for (const [name, value] of Object.entries(byTheme[theme])) {
          const min = /3:1/.test(name) ? 3 : 4.5;
          if (!(value >= min)) low.push(theme + ' ' + name + ' ' + value);
        }
        return { pass: low.length === 0, notes: JSON.stringify({ low, byTheme }) };
      } finally {
        flyout.style.cssText = '';
      }
    },
  });

  cases.push({
    id: 'contrast_callout_menu_rows_window_and_document_box_reach_the_thresholds_in_light_and_dark',
    description: 'Encadré et signature : lignes du menu (dont la ligne active) et fenêtre (titre, libellés, types coché et non coché, aperçu, boutons, Retirer l’encadré) à 4,5:1 au moins, en clair et en sombre ; dans le document, le texte des six couleurs sur leur teinte à 4,5:1, la barre et l’icône sur la teinte et sur le papier blanc à 3:1',
    run: async (h) => {
      await h.resetEditor();
      const colors = Callout.COLOR_ORDER;
      Editor.setHTML('<p>Dehors</p>' + colors.map((c, i) => '<div class="callout" data-color="' + c + '" data-icon="' + Callout.ICON_ORDER[i] + '"><p>Texte de l’encadré ' + c + '</p></div>').join(''));
      await new Promise(r => setTimeout(r, 150));
      const ed = EditorCore.getEditor();
      const flyout = h.openFlyout('#v2-blocks-group');
      const activeRow = document.getElementById('v2-btn-callout');
      activeRow.classList.add('is-active');
      const white = { r: 255, g: 255, b: 255, a: 1 };
      const cancel = () => document.querySelector('#pp-callout-modal .var-modal-actions button:not(.var-modal-primary):not(.var-modal-danger)').click();
      let rows, windowNew, windowEdit, graphics, document6;
      try {
        // Phase 1 : la fenêtre ouverte hors d'un encadré (« Note » coché, « Retirer » caché).
        ed.commands.setTextSelection(1);
        Callout.open();
        rows = inBothThemes(() => ({
          'ligne Encadré du menu (active)': round2(textRatio(activeRow)),
          'ligne Bloc de signature du menu': round2(textRatio(document.querySelector('#v2-btn-signature > span:nth-child(2)'))),
        }));
        windowNew = inBothThemes(() => {
          const out = {};
          out['titre de la fenêtre'] = round2(textRatio(document.getElementById('pp-callout-title')));
          ['type', 'color', 'icon'].forEach(k => { out['libellé ' + k] = round2(textRatio(document.getElementById('pp-callout-' + k + '-label'))); });
          out['type coché'] = round2(textRatio(document.querySelector('#pp-callout-modal .pp-callout-type[aria-checked="true"] .pp-callout-type-name')));
          out['type non coché'] = round2(textRatio(document.querySelector('#pp-callout-modal .pp-callout-type[aria-checked="false"] .pp-callout-type-name')));
          out['aperçu : texte sur la teinte'] = round2(textRatio(document.querySelector('#pp-callout-modal .pp-callout-paper .callout p')));
          out['bouton Insérer'] = round2(textRatio(document.querySelector('#pp-callout-modal .var-modal-primary')));
          out['bouton Annuler'] = round2(textRatio(document.querySelector('#pp-callout-modal .var-modal-actions button:not(.var-modal-primary):not(.var-modal-danger)')));
          return out;
        });
        cancel();
        // Phase 2 : la fenêtre ouverte dans un encadré (« Retirer l'encadré » visible).
        let inside = 0;
        ed.state.doc.descendants((node, pos) => { if (!inside && node.type.name === 'callout') inside = pos + 2; });
        ed.commands.setTextSelection(inside);
        Callout.open();
        windowEdit = inBothThemes(() => ({
          'Retirer l’encadré': round2(textRatio(document.querySelector('#pp-callout-modal .var-modal-danger'))),
          'bouton Valider': round2(textRatio(document.querySelector('#pp-callout-modal .var-modal-primary'))),
        }));
        cancel();
        // Dans le document (papier blanc dans les deux thèmes) : le texte sur la teinte, puis la barre et l'icône (éléments graphiques, 3:1).
        document6 = inBothThemes(() => {
          const out = {};
          Array.from(document.querySelectorAll('.tiptap .callout')).forEach(c => { out['texte, ' + c.dataset.color] = round2(textRatio(c.querySelector('p'))); });
          return out;
        });
        graphics = inBothThemes(() => {
          const out = {};
          Array.from(document.querySelectorAll('.tiptap .callout')).forEach(c => {
            const cs = getComputedStyle(c);
            const tint = parseColor(cs.backgroundColor), bar = parseColor(cs.borderLeftColor), icon = parseColor(getComputedStyle(c, '::before').backgroundColor);
            out['barre sur la teinte, ' + c.dataset.color] = round2(ratio(bar, tint));
            out['icône sur la teinte, ' + c.dataset.color] = round2(ratio(icon, tint));
            out['barre sur le papier, ' + c.dataset.color] = round2(ratio(bar, white));
          });
          return out;
        });
      } finally {
        activeRow.classList.remove('is-active');
        flyout.style.display = ''; flyout.style.opacity = ''; flyout.style.visibility = ''; flyout.style.pointerEvents = '';
        const m = document.getElementById('pp-callout-modal');
        if (m && m.style.display !== 'none') cancel();
      }
      const bad = failing(rows, 4.5).concat(failing(windowNew, 4.5), failing(windowEdit, 4.5), failing(document6, 4.5), failing(graphics, 3));
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, rows, windowNew, windowEdit, document6, graphics }) };
    },
  });

  // « Modifications non enregistrées. » (coin d'état, enregistrement automatique coupé ; choix d'Antoine du 01/10) : couleur du texte courant, plus soutenue que le gris des autres
  // messages pour se repérer d'un coup d'œil, sans le rouge d'une erreur.
  cases.push({
    id: 'contrast_unsaved_status_text_reaches_4_5_and_stands_out_from_the_plain_message',
    description: "« Modifications non enregistrées. » du coin d'état atteint 4,5:1 sur le fond de la barre en clair et en sombre, et se détache du gris des autres messages",
    run: async () => {
      const el = document.getElementById('status-msg');
      const saved = { text: el.textContent, cls: el.className };
      try {
        el.textContent = 'Modifications non enregistrées.';
        const byTheme = inBothThemes(() => {
          el.className = '';
          const plain = round2(textRatio(el));
          el.className = 'is-unsaved';
          return { 'message ordinaire': plain, 'message non enregistré': round2(textRatio(el)) };
        });
        const bad = failing(byTheme, 4.5);
        const stronger = Object.values(byTheme).every(v => v['message non enregistré'] > v['message ordinaire']);
        return { pass: bad.length === 0 && stronger, notes: JSON.stringify({ bad, stronger, byTheme }) };
      } finally {
        el.textContent = saved.text;
        el.className = saved.cls;
      }
    },
  });

  // Trois restes du constat F5 (choix d'Antoine du 01/10) : le message vert « lignes trouvées », le bleu d'accent posé sur un fond gris ou teinté, les puces de la galerie.
  cases.push({
    id: 'contrast_success_message_reaches_4_5_and_its_box_follows_the_dark_theme',
    description: 'Message de réussite en vert (« lignes trouvées », ligne de test de la condition, « Copié ») : 4,5:1 au moins, et l’encadré passe en vert sombre en thème sombre',
    run: async () => {
      const preview = document.getElementById('link-config-preview');
      const saved = { text: preview.textContent, cls: preview.className };
      try {
        preview.textContent = '2 lignes trouvées dans « Contrats » (n° 1, 2).';
        preview.className = 'link-config-preview is-good';
        const boxes = {};
        const byTheme = inBothThemes(theme => {
          const out = { 'lignes trouvées': round2(textRatio(preview)) };
          out['ligne de test de la condition'] = withProbe('<div class="var-condition-debug-line is-good">ok</div>', el => round2(textRatio(el)));
          out['bouton Copié'] = withProbe('<button class="var-condition-clip-btn is-done">Copié</button>', el => round2(textRatio(el)));
          boxes[theme] = Math.round(lum(backgroundOf(preview)) * 1000) / 1000;
          return out;
        });
        const bad = failing(byTheme, 4.5);
        const darkBoxIsDark = boxes.dark < 0.1 && boxes.light > 0.5;
        return { pass: bad.length === 0 && darkBoxIsDark, notes: JSON.stringify({ bad, darkBoxIsDark, boxLuminance: boxes, byTheme }) };
      } finally {
        preview.textContent = saved.text;
        preview.className = saved.cls;
      }
    },
  });

  cases.push({
    id: 'contrast_accent_text_on_tinted_backgrounds_reaches_4_5_in_light_and_dark',
    description: 'Texte d’accent sur un fond gris ou teinté (ligne choisie de la liste des modèles, Cci actif, « Modifier le lien », « + Ajouter une règle », lien de la boucle) : 4,5:1 au moins',
    run: async () => {
      const trigger = document.querySelector('.tts-trigger');
      const popup = document.querySelector('.tts-popup');
      const wasOpen = popup && popup.classList.contains('is-open');
      if (!wasOpen) trigger.click();
      await new Promise(r => setTimeout(r, 250));
      const row = document.querySelector('.tts-popup .tts-row');
      const cci = document.querySelector('.v2-email-cci-toggle');
      const savedRow = row && row.getAttribute('aria-selected');
      const savedCci = cci && cci.classList.contains('is-active');
      try {
        if (row) row.setAttribute('aria-selected', 'true');
        if (cci) cci.classList.add('is-active');
        const byTheme = inBothThemes(() => {
          const out = {};
          if (row) out['ligne choisie de la liste des modèles'] = round2(textRatio(row.querySelector('.tts-row-label') || row));
          if (cci) out['Cci actif'] = round2(textRatio(cci));
          out['Modifier le lien'] = withProbe('<div class="var-condition-rules"><div class="var-condition-link-hint">x <button type="button">Modifier le lien</button></div></div>', el => round2(textRatio(el.querySelector('button'))));
          out['+ Ajouter une règle'] = withProbe('<div class="macro-slot-card"><button type="button" class="macro-rule-add">+ Ajouter une règle</button></div>', el => round2(textRatio(el.querySelector('button'))));
          out['lien de la boucle'] = withProbe('<div class="var-loop-source"><span>x</span><button type="button" class="var-loop-link">Modifier</button></div>', el => round2(textRatio(el.querySelector('button'))));
          return out;
        });
        const bad = failing(byTheme, 4.5);
        return { pass: bad.length === 0 && !!row && !!cci, notes: JSON.stringify({ bad, row: !!row, cci: !!cci, byTheme }) };
      } finally {
        if (row) { if (savedRow === null) row.removeAttribute('aria-selected'); else row.setAttribute('aria-selected', savedRow); }
        if (cci && !savedCci) cci.classList.remove('is-active');
        if (!wasOpen) trigger.click();
      }
    },
  });

  cases.push({
    id: 'contrast_save_reminder_line_of_the_settings_reaches_4_5_in_light_and_dark',
    description: 'Ligne « Pas encore enregistré… » des Réglages Vue et Accès (texte d’accent sur son fond d’accent clair, js/save-reminder.js) : 4,5:1 au moins en clair et en sombre',
    run: async () => {
      const byTheme = inBothThemes(() => ({
        'ligne du rappel « Enregistrer »': withProbe('<div class="settings-modal-content"><div class="pp-modal-box"><div class="pp-modal-actions modal-actions"><p class="settings-save-reminder">Pas encore enregistré</p></div></div></div>', el => round2(textRatio(el.querySelector('.settings-save-reminder')))),
      }));
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  cases.push({
    id: 'contrast_gallery_card_chips_reach_4_5_on_their_grey_in_light_and_dark',
    description: 'Puces d’étiquettes des cartes de la galerie (10,5 px sur fond gris) : 4,5:1 au moins en clair et en sombre',
    run: async () => {
      const modal = document.getElementById('template-gallery-modal');
      document.getElementById('v2-btn-new-from-template').click();
      const t0 = Date.now();
      while (Date.now() - t0 < 5000 && !document.querySelector('#tpl-gallery-grid .tpl-gallery-card-tags span')) await new Promise(r => setTimeout(r, 40));
      try {
        const chips = Array.from(document.querySelectorAll('#tpl-gallery-grid .tpl-gallery-card-tags span'));
        const byTheme = inBothThemes(() => {
          const values = chips.map(c => round2(textRatio(c)));
          return { 'puce la moins contrastée': Math.min.apply(null, values), 'nombre de puces': chips.length };
        });
        const bad = failing({ light: { 'puce la moins contrastée': byTheme.light['puce la moins contrastée'] }, dark: { 'puce la moins contrastée': byTheme.dark['puce la moins contrastée'] } }, 4.5);
        return { pass: bad.length === 0 && chips.length >= 4, notes: JSON.stringify({ bad, byTheme }) };
      } finally {
        const close = document.getElementById('tpl-gallery-close');
        if (close) close.click();
        if (modal) modal.style.display = 'none';
      }
    },
  });

  // Zones d'en-tête / pied de page : le survol (:hover) ne se joue pas depuis la page, donc on lit ce que la règle de survol déclare dans la feuille de
  // style (fond, couleur) et on le fait calculer par le navigateur, posé sur la vraie page blanche comme le fait la zone.
  function declaredOnHover(selectorTail, prop) {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try { rules = Array.from(sheet.cssRules); } catch (e) { continue; }
      for (const rule of rules) {
        if (!rule.selectorText || !rule.selectorText.endsWith(selectorTail)) continue;
        const value = rule.style.getPropertyValue(prop);
        if (value) return value;
      }
    }
    return null;
  }
  const paperSheet = () => document.querySelector('#editor-container .v2-page-sheet');
  // Page blanche de l'éditeur (le fond blanc du `.v2-page-sheet` réel, dans les deux thèmes) ; à défaut, une page blanche fabriquée.
  function onPaper(markup, fn) {
    const sheet = paperSheet();
    const host = document.createElement('div');
    host.innerHTML = markup;
    if (!sheet) host.style.background = '#fff';
    (sheet || document.body).appendChild(host);
    try { return fn(host.firstElementChild); } finally { host.remove(); }
  }
  function computedFromDeclaration(prop, value) {
    return onPaper('<div style="position:absolute;width:1px;height:1px"></div>', probe => {
      probe.style.setProperty(prop, value);
      const cs = getComputedStyle(probe);
      return parseColor(prop === 'color' ? cs.color : cs.backgroundColor);
    });
  }
  function hoverBand(selectorTail) {
    const value = declaredOnHover(selectorTail, 'background');
    const band = value && computedFromDeclaration('background', value);
    return band ? over(band, onPaper('<div></div>', backgroundOf)) : null;
  }

  cases.push({
    id: 'contrast_header_footer_ghost_text_reaches_4_5_on_the_band_the_hovered_zone_paints',
    description: '« Ajouter un en-tête / pied de page » (texte fantôme d’une zone vide, visible au survol) : 4,5:1 au moins sur le fond teinté que la zone prend au survol, en clair et en sombre',
    run: async () => {
      const byTheme = inBothThemes(() => {
        const band = hoverBand('.v2-hf-zone-empty:hover');
        const ghost = withProbe('<span class="v2-hf-zone-ghost"><span aria-hidden="true">+</span> Ajouter un en-tête</span>', el => colorOf(el));
        return { 'texte fantôme sur le fond de survol': band ? round2(ratio(over(ghost, band), band)) : 0 };
      });
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  cases.push({
    id: 'contrast_faint_text_on_the_white_paper_reaches_4_5_at_rest_and_on_the_hovered_zone_in_light_and_dark',
    description: 'Texte discret posé sur la page blanche (texte d’attente de l’éditeur vide, contenu d’un en-tête ou d’un pied rempli, tâche cochée de la Lecture) : 4,5:1 au moins, y compris au survol de la zone teintée ; la page reste blanche en sombre',
    run: async () => {
      const byTheme = inBothThemes(() => {
        const out = {};
        out['texte d’attente de l’éditeur vide'] = onPaper('<div class="tiptap"><p class="is-editor-empty" data-placeholder="x"></p></div>', el => round2(textRatio(el.firstElementChild, '::before')));
        out['tâche cochée de la Lecture'] = onPaper('<div class="reader-content"><ul data-type="taskList"><li data-checked="true"><div>x</div></li></ul></div>', el => round2(textRatio(el.querySelector('li > div'))));
        const body = onPaper('<div class="v2-hf-zone-body">x</div>', el => ({ rest: round2(textRatio(el)), color: colorOf(el) }));
        out['contenu d’un en-tête rempli, au repos'] = body.rest;
        // Au survol : le fond de la règle de survol, et la couleur que sa règle déclare pour le contenu (à défaut, celle du repos).
        const band = hoverBand('.v2-hf-zone-filled:hover');
        const declared = declaredOnHover('.v2-hf-zone-filled:hover .v2-hf-zone-body', 'color');
        const hoverColor = (declared && computedFromDeclaration('color', declared)) || body.color;
        out['contenu d’un en-tête rempli, au survol'] = band ? round2(ratio(over(hoverColor, band), band)) : 0;
        return out;
      });
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  // Ligne choisie d'un menu sous la souris (demande d'Antoine du 12/10, carte « Rendre plus lisible la ligne choisie d'un menu sous la souris ? », réponse « Corriger ») : même technique,
  // le survol ne se joue pas depuis la page. La couleur d'une ligne choisie et survolée est celle que déclare sa règle `…is-active:hover` ; à défaut, celle de la ligne choisie au repos.
  // Avant : le bleu d'accent restait sur le gris du survol (4,02:1 en clair, 4,43:1 en sombre). Le vrai survol, à la souris, se mesure dans verify-export-type-mouse.mjs.
  // `rows` : [nom, règle de survol (fond), règle de l'élément choisi et survolé, règle de l'élément choisi au repos].
  const chosenUnderMouse = rows => inBothThemes(() => {
    const out = {};
    for (const [name, hoverRule, chosenHoverRule, chosenRule] of rows) {
      const band = hoverBand(hoverRule);
      const declared = declaredOnHover(chosenHoverRule, 'color') || declaredOnHover(chosenRule, 'color');
      const color = declared && computedFromDeclaration('color', declared);
      out[name] = band && color ? round2(ratio(over(color, band), band)) : 0;
    }
    return out;
  });
  cases.push({
    id: 'contrast_chosen_menu_row_keeps_4_5_under_the_mouse_on_the_hover_grey_in_light_and_dark',
    description: 'Ligne choisie d’un menu (Type d’export, qualité du PDF, niveaux de titre, lignes du panneau de police et de taille) sous la souris : son bleu sur le gris du survol atteint 4,5:1 au moins, en clair et en sombre',
    run: async () => {
      const byTheme = chosenUnderMouse([
        ['ligne choisie d’un menu', '.v2-hover-row:hover', '.v2-hover-row.is-active:hover', '.v2-hover-row.is-active'],
        ['ligne choisie du panneau de police et de taille', '.v2-format-panel button:hover', '.v2-format-panel button.is-active:hover', '.v2-format-panel button.is-active'],
      ]);
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  // Même défaut sur l'onglet choisi (carte « Rendre plus lisible l'onglet choisi quand la souris passe dessus ? », réponse « Corriger », 12/10) : les onglets des Réglages et de la liste « # » (Variables / Puces).
  // Le vrai survol, à la souris, se mesure dans verify-active-tab-mouse.mjs.
  cases.push({
    id: 'contrast_chosen_tab_keeps_4_5_under_the_mouse_on_the_hover_grey_in_light_and_dark',
    description: 'Onglet choisi des Réglages et de la liste « # » (Variables / Puces) sous la souris : son bleu sur le gris du survol atteint 4,5:1 au moins, en clair et en sombre',
    run: async () => {
      const byTheme = chosenUnderMouse([
        ['onglet choisi des Réglages', '.settings-tab:hover', '.settings-tab.active:hover', '.settings-tab.active'],
        ['onglet choisi de la liste « # »', '.ac-tab:hover', '.ac-tab.active:hover', '.ac-tab.active'],
      ]);
      const bad = failing(byTheme, 4.5);
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  // Texte inséré et texte supprimé du suivi des modifications (demande d'Antoine du 01/10, carte « Rendre lisibles les couleurs du texte inséré et supprimé du suivi ? », réponse
  // « Aligner ») : les teintes des cases d'une colonne suivie (css/track-changes.css), écrites en dur donc les mêmes en clair et en sombre - la page reste blanche en thème
  // sombre. Avant : le texte supprimé prenait --danger sur --danger-soft (3,7:1 en clair) et, en sombre, la pastille foncée de ces deux jetons sur la page blanche.
  cases.push({
    id: 'contrast_track_changes_text_reaches_4_5_with_the_column_tints_in_light_and_dark',
    description: 'Suivi des modifications : le texte inséré (vert) et le texte supprimé (rouge, barré) ont 4,5:1 au moins sur leur fond, les teintes d\'une colonne suivie, identiques en clair et en sombre (pas de pastille foncée sur la page blanche)',
    run: async (h) => {
      await h.resetEditor();
      Editor.setHTML('<p>Garder <ins data-id="1">ajout</ins> et <del data-id="2">retrait</del> fin.</p>');
      await h.sleep(150);
      const ins = document.querySelector('.tiptap ins[data-id]');
      const del = document.querySelector('.tiptap del[data-id]');
      if (!ins || !del) return { pass: false, notes: 'marques introuvables dans l\'éditeur : ins=' + !!ins + ' del=' + !!del };
      const paint = el => { const cs = getComputedStyle(el); return cs.color + ' sur ' + cs.backgroundColor + (cs.textDecorationLine.indexOf('line-through') !== -1 ? ' barré' : ''); };
      const byTheme = inBothThemes(() => ({ 'texte inséré': round2(textRatio(ins)), 'texte supprimé': round2(textRatio(del)) }));
      const painted = inBothThemes(() => ({ ins: paint(ins), del: paint(del) }));
      const bad = failing(byTheme, 4.5);
      const sameInBoth = painted.light.ins === painted.dark.ins && painted.light.del === painted.dark.del;
      const columnTints = painted.light.ins === 'rgb(20, 108, 72) sur rgb(229, 246, 238)' && painted.light.del === 'rgb(180, 35, 24) sur rgb(251, 233, 233) barré';
      return { pass: bad.length === 0 && sameInBoth && columnTints, notes: JSON.stringify({ bad, sameInBoth, columnTints, byTheme, painted }) };
    },
  });

  cases.push({
    id: 'contrast_chosen_bubbles_stand_out_from_plain_ones_and_keep_4_5_text_in_light_and_dark',
    description: 'Bulle choisie par un clic (variable, calcul et leur état cassé, variable et calcul sans lien ; demande d’Antoine du 01/10 : un retour visuel pour confirmer qu’on peut copier) : fond plus soutenu que celui d’une bulle ordinaire (1,2:1 au moins) et texte à 4,5:1 au moins, en clair et en sombre',
    run: async () => {
      const kinds = [['variable', 'var-badge'], ['variable cassée', 'var-badge var-badge-broken'], ['variable sans lien', 'var-badge var-badge-unlinked'], ['calcul', 'calc-badge'], ['calcul cassé', 'calc-badge calc-badge-broken'], ['calcul sans lien', 'calc-badge calc-badge-unlinked']];
      // La page du document y est blanche dans les deux thèmes : un fond de bulle écrit en dur ne change pas avec lui, seule la barre autour change. Les bulles sont posées dans un `.tiptap`
      // fabriqué (les règles sont écrites `.tiptap .var-badge…`) : la vraie sélection d'un nœud par ProseMirror est mesurée à la souris, par `calcMouse`.
      const markup = '<div class="tiptap"><p>' + kinds.map(([name, cls]) => `<span class="${cls}" data-probe="${name}">x</span> <span class="${cls} ProseMirror-selectednode" data-probe="${name} choisie">x</span>`).join(' ') + '</p></div>';
      return withProbe(markup, root => {
        const byTheme = inBothThemes(() => {
          const text = {}, standsOut = {};
          kinds.forEach(([name]) => {
            const plain = root.querySelector(`[data-probe="${name}"]`), chosen = root.querySelector(`[data-probe="${name} choisie"]`);
            text[name + ' : texte'] = round2(textRatio(plain));
            text[name + ' choisie : texte'] = round2(textRatio(chosen));
            standsOut[name + ' : fond choisi / fond ordinaire'] = round2(ratio(backgroundOf(chosen), backgroundOf(plain)));
          });
          // La variable et le calcul sans lien sont peints ambre : ni le bleu (le vert) d'une bulle ordinaire, ni le rouge d'une bulle cassée, et le même ambre pour les deux.
          const fill = name => JSON.stringify(backgroundOf(root.querySelector(`[data-probe="${name}"]`)));
          const amber = fill('variable sans lien') !== fill('variable') && fill('variable sans lien') !== fill('variable cassée')
            && fill('calcul sans lien') !== fill('calcul') && fill('calcul sans lien') !== fill('calcul cassé') && fill('calcul sans lien') === fill('variable sans lien');
          return { text, standsOut, amber };
        });
        const badText = failing({ light: byTheme.light.text, dark: byTheme.dark.text }, 4.5);
        const notVisible = failing({ light: byTheme.light.standsOut, dark: byTheme.dark.standsOut }, 1.2);
        const notAmber = ['light', 'dark'].filter(theme => !byTheme[theme].amber);
        return { pass: badText.length === 0 && notVisible.length === 0 && notAmber.length === 0, notes: JSON.stringify({ badText, notVisible, notAmber, byTheme }) };
      });
    },
  });

  // Cadre d'une image liée à une colonne (css/editor-v2.css) et cadre d'un QR code dont le texte contient une colonne (css/qr-code.css) : le texte « #Table.Colonne » est posé sur le fond gris
  // du cadre (--surface-sunken). Avant : il était en --text-faint (#667085), 4,39:1 sur ce gris en clair. Réponse d'Antoine du 02/10 à la carte « Foncer le texte gris des cadres d'image de
  // variable ? » : « Foncer ce texte ». L'icône du cadre, un tracé et non du texte, garde le gris (3:1 au moins, WCAG 1.4.11). Les cadres sont posés dans un `.tiptap` fabriqué (les règles
  // sont écrites `.tiptap .editor-image-view…`) avec les classes que leur donne le NodeView de js/editor-nodes.js.
  cases.push({
    id: 'contrast_variable_image_frame_label_reaches_4_5_on_the_frame_grey_and_its_icon_keeps_3_to_1_in_light_and_dark',
    description: 'Cadre d\'une image de variable et cadre d\'un QR code à colonne : le texte « #Table.Colonne » a 4,5:1 au moins sur le gris du cadre, en clair et en sombre (il n\'avait que 4,39:1 en clair), et l\'icône garde un gris à 3:1 au moins',
    run: async () => {
      const markup = '<div class="tiptap">'
        + '<div class="editor-image-view editor-image-var-placeholder" data-probe="image de variable"><span class="editor-image-var-label">#Table.Colonne</span></div>'
        + '<div class="editor-image-view editor-image-var-placeholder editor-image-qr-placeholder" data-probe="QR code"><span class="editor-image-var-label">https://exemple.fr/#Table.Colonne</span></div></div>';
      return withProbe(markup, root => {
        const byTheme = inBothThemes(() => {
          const text = {}, icon = {};
          for (const kind of ['image de variable', 'QR code']) {
            const label = root.querySelector(`[data-probe="${kind}"] .editor-image-var-label`);
            text[kind + ' : texte'] = round2(textRatio(label));
            icon[kind + ' : icône'] = round2(textRatio(label, '::before'));
          }
          return { text, icon };
        });
        const badText = failing({ light: byTheme.light.text, dark: byTheme.dark.text }, 4.5);
        const badIcon = failing({ light: byTheme.light.icon, dark: byTheme.dark.icon }, 3);
        return { pass: badText.length === 0 && badIcon.length === 0, notes: JSON.stringify({ badText, badIcon, byTheme }) };
      });
    },
  });

  // Gris des textes secondaires et rouge des textes d'erreur (contrôle complet du 03/10, réponse d'Antoine « Tout corriger » à la carte « Corriger le test périmé et les deux contrastes du thème clair ? ») :
  // un seul correctif au jeton, pas une teinte par fenêtre. Avant : --text-muted et --text-faint (#667085) ne faisaient que 4,39:1 sur --surface-sunken, le gris des cadres des fenêtres Condition et
  // Boucle, et --danger (#d84343) 4,37:1 sur blanc dès qu'une règle le posait en couleur de TEXTE. Le texte rouge prend --danger-ink ; --danger reste aux bordures, filets et icônes (3:1 suffit).
  const tokenColor = name => withProbe('<i style="display:block;color:var(' + name + ')"></i>', el => parseColor(getComputedStyle(el).color));
  const tokenFill = name => withProbe('<i style="display:block;background:var(' + name + ')"></i>', el => parseColor(getComputedStyle(el).backgroundColor));

  cases.push({
    id: 'contrast_secondary_grey_and_red_text_tokens_reach_4_5_on_every_surface_in_light_and_dark',
    description: 'Jetons de texte secondaire (--text-muted, --text-faint) et de texte rouge (--danger-ink) : 4,5:1 au moins sur chacun des fonds du thème (page, surface, cadre gris, accent doux, danger doux, réussite douce), en clair et en sombre ; --danger-ink existe, est plus foncé que --danger en clair et le même en sombre ; le gris du papier (--paper-text-faint) reste #667085, celui du PDF',
    run: async () => {
      const surfaces = ['--bg', '--surface', '--surface-sunken', '--accent-soft', '--danger-soft', '--good-soft'];
      const tokens = {};
      const byTheme = inBothThemes(theme => {
        const out = {};
        for (const fg of ['--text-muted', '--text-faint', '--danger-ink']) {
          const color = tokenColor(fg);
          for (const bg of surfaces) out[fg + ' sur ' + bg] = round2(ratio(color, tokenFill(bg)));
        }
        tokens[theme] = {
          declared: getComputedStyle(html).getPropertyValue('--danger-ink').trim(),
          ink: tokenColor('--danger-ink'), danger: tokenColor('--danger'), paper: tokenColor('--paper-text-faint'),
        };
        return out;
      });
      const bad = failing(byTheme, 4.5);
      const same = (a, b) => Math.round(a.r) === Math.round(b.r) && Math.round(a.g) === Math.round(b.g) && Math.round(a.b) === Math.round(b.b);
      // Sans --danger-ink, `color: var(--danger-ink)` hérite du texte courant : la mesure passerait à tort. D'où le contrôle qu'il est déclaré, dans les deux thèmes.
      const inkDeclared = !!tokens.light.declared && !!tokens.dark.declared;
      const inkDarkerInLight = lum(tokens.light.ink) < lum(tokens.light.danger);
      const inkIsDangerInDark = same(tokens.dark.ink, tokens.dark.danger);
      const paperGreyKept = same(tokens.light.paper, { r: 102, g: 112, b: 133 }) && same(tokens.dark.paper, { r: 102, g: 112, b: 133 });
      return {
        pass: bad.length === 0 && inkDeclared && inkDarkerInLight && inkIsDangerInDark && paperGreyKept,
        notes: JSON.stringify({ bad, inkDeclared, inkDarkerInLight, inkIsDangerInDark, paperGreyKept, byTheme }),
      };
    },
  });

  cases.push({
    id: 'contrast_grey_hints_of_the_condition_and_loop_windows_reach_4_5_on_the_grey_frames_in_light_and_dark',
    description: 'Textes gris des fenêtres Condition et Boucle posés sur le gris des cadres (« Si », « + Ajouter une condition », lien de la table liée, ligne d’aperçu « Choisissez une colonne… » / « Dans « Contrats » : 1 ligne sur 2… ») : 4,5:1 au moins, en clair et en sombre (ils n’avaient que 4,39:1 en clair)',
    run: async () => {
      // Les classes et les fonds sont ceux des fenêtres : le cadre des règles (.var-condition-rules) et la ligne d'aperçu (.var-condition-debug-line, reprise par la fenêtre Boucle) sont en --surface-sunken.
      const markup = '<div>'
        + '<div class="var-condition-rules"><span class="macro-rule-connector">Si</span><div class="var-condition-link-hint">ligne de « Clients » trouvée via Contrats.Client</div><button type="button" class="var-condition-add">+ Ajouter une condition</button></div>'
        + '<div class="var-condition-debug"><div class="var-condition-debug-line"><span>Choisissez une colonne pour voir l’aperçu.</span></div></div>'
        + '</div>';
      return withProbe(markup, root => {
        const byTheme = inBothThemes(() => ({
          '« Si »': round2(textRatio(root.querySelector('.macro-rule-connector'))),
          'lien de la table liée': round2(textRatio(root.querySelector('.var-condition-link-hint'))),
          '+ Ajouter une condition': round2(textRatio(root.querySelector('.var-condition-add'))),
          'ligne d’aperçu': round2(textRatio(root.querySelector('.var-condition-debug-line span'))),
        }));
        const bad = failing(byTheme, 4.5);
        return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
      });
    },
  });

  cases.push({
    id: 'contrast_compare_button_of_the_condition_window_keeps_4_5_glyph_and_3_to_1_ring_at_rest_and_pressed_in_light_and_dark',
    description: 'Bouton « autre colonne » du champ Valeur de la fenêtre de condition : son dessin à 4,5:1 au moins sur le fond du bouton, au repos comme enfoncé, son anneau de focus à 3:1 au moins contre le cadre des règles qui l’entoure, en clair et en sombre, et une cible d’au moins 24 x 24 px',
    run: async () => {
      // Les classes sont celles de la fenêtre : le cadre des règles (--surface-sunken) pose la ligne, le bouton a son propre fond (--surface, ou --accent-soft une fois enfoncé).
      const markup = '<div class="pp-modal-box modal-content"><div class="var-condition-rules"><div class="macro-rule-row"><span class="macro-rule-value-slot has-compare">'
        + '<button type="button" class="macro-rule-compare" aria-pressed="false"></button><button type="button" class="macro-rule-compare is-on" aria-pressed="true"></button>'
        + '</span></div></div></div>';
      return withProbe(markup, root => {
        const [rest, pressed] = root.querySelectorAll('.macro-rule-compare');
        const ring = el => {
          el.focus();
          const color = parseColor(getComputedStyle(el).outlineColor);
          const surround = backgroundOf(el.parentElement);
          return el.matches(':focus-visible') && color ? round2(ratio(over(color, surround), surround)) : 0;
        };
        const glyphs = inBothThemes(() => ({ 'au repos': round2(textRatio(rest)), 'enfoncé': round2(textRatio(pressed)) }));
        const rings = inBothThemes(() => ({ 'au repos': ring(rest), 'enfoncé': ring(pressed) }));
        const bad = failing(glyphs, 4.5).map(b => 'dessin ' + b).concat(failing(rings, 3).map(b => 'anneau ' + b));
        // Cible d'au moins 24 x 24 px (WCAG 2.2, 2.5.8), mesurée sur le bouton tel que la feuille de style le dessine.
        const size = [rest, pressed].map(el => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
        if (size.some(([w, h]) => w < 24 || h < 24)) bad.push('cible ' + JSON.stringify(size));
        return { pass: bad.length === 0, notes: JSON.stringify({ bad, glyphs, rings, size }) };
      });
    },
  });

  cases.push({
    id: 'contrast_and_or_button_of_the_condition_window_keeps_4_5_text_and_3_to_1_ring_in_light_and_dark',
    description: 'Bouton « Et » / « Ou » devant la deuxième règle de la fenêtre de condition (js/condition-fields.js:buildConnector) : son mot à 4,5:1 au moins sur le fond du bouton, son anneau de focus à 3:1 au moins contre le cadre des règles qui l’entoure, en clair et en sombre, et une cible d’au moins 24 x 24 px',
    run: async () => {
      // Les classes sont celles de la fenêtre : le cadre des règles (--surface-sunken) pose la ligne, le bouton a son propre fond (--surface).
      const markup = '<div class="pp-modal-box modal-content"><div class="var-condition-rules"><div class="macro-rule-row">'
        + '<button type="button" class="macro-rule-connector macro-rule-connector-toggle">Et</button></div></div></div>';
      return withProbe(markup, root => {
        const toggle = root.querySelector('.macro-rule-connector-toggle');
        const ring = el => {
          el.focus();
          const color = parseColor(getComputedStyle(el).outlineColor);
          const surround = backgroundOf(el.parentElement);
          return el.matches(':focus-visible') && color ? round2(ratio(over(color, surround), surround)) : 0;
        };
        const words = inBothThemes(() => ({ 'au repos': round2(textRatio(toggle)) }));
        const rings = inBothThemes(() => ({ 'au repos': ring(toggle) }));
        const bad = failing(words, 4.5).map(b => 'mot ' + b).concat(failing(rings, 3).map(b => 'anneau ' + b));
        const r = toggle.getBoundingClientRect();
        const size = [Math.round(r.width), Math.round(r.height)];
        if (size[0] < 24 || size[1] < 24) bad.push('cible ' + JSON.stringify(size));
        return { pass: bad.length === 0, notes: JSON.stringify({ bad, words, rings, size }) };
      });
    },
  });

  cases.push({
    id: 'contrast_condition_group_box_keeps_4_5_text_in_light_and_dark',
    description: 'Encadré d’un groupe de conditions (js/condition-fields.js:buildGroupRow), posé sur --surface dans la boîte des règles (--surface-sunken) : la liste de son en-tête, le « Si » de sa première ligne, son « + Ajouter une condition », sa croix et le « + Groupe » du pied gardent 4,5:1 au moins, en clair et en sombre',
    run: async () => {
      const markup = '<div class="pp-modal-box modal-content"><div class="var-condition-rules">'
        + '<div class="cond-group-row"><button type="button" class="macro-rule-connector macro-rule-connector-toggle">Et</button>'
        + '<div class="cond-group"><div class="cond-group-head"><select class="cond-group-mode"><option>Au moins une de ces conditions</option></select>'
        + '<button type="button" class="macro-rule-remove cond-group-remove" aria-label="Supprimer ce groupe"></button></div>'
        + '<div class="macro-rule-row"><span class="macro-rule-connector">Si</span></div>'
        + '<button type="button" class="var-condition-add">+ Ajouter une condition</button></div></div>'
        + '<div class="var-condition-foot"><button type="button" class="var-condition-add var-condition-add-group">+ Groupe</button></div>'
        + '</div></div>';
      return withProbe(markup, root => {
        const group = root.querySelector('.cond-group');
        const things = {
          'liste de l’en-tête': root.querySelector('.cond-group-mode'),
          '« Si » du groupe': group.querySelector('.macro-rule-row .macro-rule-connector'),
          '« + Ajouter une condition » du groupe': group.querySelector('.var-condition-add'),
          'croix du groupe': root.querySelector('.cond-group-remove'),
          '« + Groupe »': root.querySelector('.var-condition-add-group'),
          '« Et » devant le groupe': root.querySelector('.cond-group-row > .macro-rule-connector-toggle'),
        };
        const byTheme = inBothThemes(() => Object.fromEntries(Object.entries(things).map(([name, el]) => [name, round2(textRatio(el))])));
        const bad = failing(byTheme, 4.5);
        // Les mesures ne valent que si l'encadré a bien son style : bord de 1 px, fond propre (autre que celui de la boîte des règles autour de lui), liste de 26 px comme celles de la fenêtre.
        const outer = root.querySelector('.var-condition-rules');
        const dressed = inBothThemes(() => {
          const box = getComputedStyle(group), around = getComputedStyle(outer), list = getComputedStyle(things['liste de l’en-tête']);
          return { border: box.borderTopWidth, boxBackground: box.backgroundColor, rulesBackground: around.backgroundColor, listHeight: list.height };
        });
        const undressed = Object.entries(dressed).filter(([, v]) => v.border !== '1px' || v.boxBackground === v.rulesBackground || v.listHeight !== '26px').map(([theme]) => theme);
        return { pass: bad.length === 0 && undressed.length === 0, notes: JSON.stringify({ bad, undressed, dressed, byTheme }) };
      });
    },
  });

  cases.push({
    id: 'contrast_red_text_of_the_status_error_remove_buttons_counter_and_warnings_reaches_4_5_in_light_and_dark',
    description: 'Texte rouge (message d’erreur de la barre, « Retirer la condition », « Supprimer » des bulles de note et de commentaire, compteur d’email dépassé, avertissement de colonne du macro-modèle, ligne « accès verrouillé » de Réglages) : 4,5:1 au moins sur son fond, en clair et en sombre (--danger n’avait que 4,37:1 en clair)',
    run: async () => {
      const status = document.getElementById('status-msg');
      const counter = document.getElementById('v2-email-char-counter');
      const locked = document.getElementById('settings-access-locked');
      const saved = { text: status.textContent, cls: status.className, counterOver: counter.classList.contains('is-over-limit') };
      // Fenêtre : le texte posé sur --surface (.modal-content) ; bulles : #v2-footnote-popup / #v2-comment-popup (les règles sont écrites avec l'id) ; macro-modèle : le cadre d'une règle (--surface-sunken).
      const markup = '<div>'
        + '<div class="pp-modal-box modal-content"><div class="var-modal-actions"><button type="button" class="var-modal-danger">Retirer la condition</button></div></div>'
        + '<div id="v2-footnote-popup"><div class="v2-footnote-popup-actions"><button type="button" class="v2-footnote-popup-delete">Supprimer</button></div></div>'
        + '<div id="v2-comment-popup"><div class="v2-comment-popup-actions"><button type="button" class="v2-comment-popup-delete">Supprimer</button></div></div>'
        + '<div class="macro-slot-card"><div class="macro-rule"><span class="macro-rule-column-type is-warning">⚠ absente de la ligne affichée</span></div></div>'
        + '</div>';
      try {
        status.textContent = 'Modèle non enregistré : donnez-lui un nom puis cliquez sur Enregistrer.';
        status.className = 'error-msg';
        counter.classList.add('is-over-limit');
        return withProbe(markup, root => {
          const byTheme = inBothThemes(() => ({
            'message d’erreur de la barre': round2(textRatio(status)),
            '« Retirer la condition »': round2(textRatio(root.querySelector('.var-modal-danger'))),
            '« Supprimer » de la note de bas de page': round2(textRatio(root.querySelector('.v2-footnote-popup-delete'))),
            '« Supprimer » du commentaire': round2(textRatio(root.querySelector('.v2-comment-popup-delete'))),
            'compteur d’email dépassé': round2(textRatio(counter)),
            'avertissement de colonne du macro-modèle': round2(textRatio(root.querySelector('.macro-rule-column-type'))),
            'ligne « accès verrouillé »': round2(textRatio(locked)),
          }));
          const bad = failing(byTheme, 4.5);
          return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
        });
      } finally {
        status.textContent = saved.text;
        status.className = saved.cls;
        if (!saved.counterOver) counter.classList.remove('is-over-limit');
      }
    },
  });

  cases.push({
    id: 'contrast_reply_fields_of_the_note_and_comment_bubbles_write_on_the_surface_and_reach_4_5_in_light_and_dark',
    description: 'Zones de saisie de la bulle de note de bas de page et de la bulle de commentaire (`#v2-footnote-popup textarea`, `.v2-comment-popup-reply`) : le fond est la surface de la bulle (--surface), pas le blanc du navigateur sous un texte clair en sombre (ce qu’on tapait y devenait illisible) ; 4,5:1 au moins en clair et en sombre.',
    run: async () => {
      const markup = '<div>'
        + '<div id="v2-footnote-popup"><textarea>Texte de la note</textarea></div>'
        + '<div id="v2-comment-popup"><textarea class="v2-comment-popup-reply">Texte du commentaire</textarea></div>'
        + '</div>';
      return withProbe(markup, root => {
        const byTheme = inBothThemes(() => ({
          'zone de saisie de la note de bas de page': round2(textRatio(root.querySelector('#v2-footnote-popup textarea'))),
          'zone de réponse du commentaire': round2(textRatio(root.querySelector('.v2-comment-popup-reply'))),
        }));
        const bad = failing(byTheme, 4.5);
        return { pass: bad.length === 0, notes: JSON.stringify({ bad, byTheme }) };
      });
    },
  });

  cases.push({
    id: 'contrast_toolbar_tooltips_write_in_the_surface_colour_on_their_bubble_and_reach_4_5_in_light_and_dark',
    description: 'Info-bulles des boutons de la barre (`[data-tip]::after`) : le texte reprend la couleur de la surface sur la bulle `--text`, qui s’éclaircit en sombre (un blanc écrit en dur y tombait à 1,19:1, une bulle claire à texte blanc) ; 4,5:1 au moins sur la bulle, en clair et en sombre, pour chaque bouton qui en porte une',
    run: async () => {
      // La bulle est le pseudo-élément ::after du bouton : sa couleur et son fond se lisent sur lui (`opacity: 0` jusqu'au survol, sans effet sur les couleurs calculées).
      const hosts = Array.from(document.querySelectorAll('#v2-toolbar [data-tip], .bar-row [data-tip]'));
      const bubbleRatio = host => {
        const style = getComputedStyle(host, '::after');
        const bubble = over(parseColor(style.backgroundColor), backgroundOf(host));
        return ratio(over(parseColor(style.color), bubble), bubble);
      };
      const byTheme = inBothThemes(() => ({ 'plus faible des infobulles de la barre': round2(Math.min(...hosts.map(bubbleRatio))) }));
      const bad = failing(byTheme, 4.5);
      return { pass: hosts.length >= 10 && bad.length === 0, notes: JSON.stringify({ bad, hosts: hosts.length, byTheme }) };
    },
  });

  // L'étoile « modèle par défaut au démarrage du widget » des lignes de la liste et de « Organiser mes documents » (demande du 2026-10-12) : la mention « au démarrage », l'icône (au repos, sur le
  // défaut avec sa pastille, sur la ligne ouverte) et la légende du bas de la fenêtre. Les lignes sont fabriquées (survol et ligne ouverte ne se forcent pas dans le navigateur) ; la légende est l'élément réel.
  cases.push({
    id: 'contrast_default_star_note_icon_and_legend_reach_4_5_and_3_to_1_in_light_and_dark',
    description: 'Mention « au démarrage » et légende de « Organiser mes documents » : 4,5:1 au moins sur leur fond ; icône de l’étoile (au repos, modèle par défaut avec sa pastille, ligne ouverte, ligne survolée) et icône de la légende : 3:1 au moins ; en clair et en sombre',
    run: async () => {
      // La légende est la seconde ligne de la barre d'information du bas de la fenêtre (rendue à l'ouverture) : une barre fabriquée, avec le texte réel.
      const footMarkup = '<div class="tom-foot"><div class="tom-info"><div class="inf"><div class="l2"><span class="tts-star-glyph"></span><span class="lt">' + I18n.t('organize.modal.defaultLegend') + '</span></div></div></div></div>';
      let legend, legendGlyph;
      const star = (cls) => '<button class="tts-star-btn' + cls + '"></button>';
      const line = (attrs, inner) => '<div class="tts-popup is-open" style="position:static;"><div class="tts-row tts-row-leaf" ' + attrs + '><span class="tts-row-label">Bail</span>' + inner + '</div></div>';
      const note = '<span class="tts-default-note">au démarrage</span>';
      const hover = 'style="background:var(--surface-sunken)"';
      // `behind` : l'élément dont le fond se voit derrière l'icône (par défaut, l'icône elle-même : un glyphe en masque peint `currentColor` comme fond, ce qui ferait 1:1 avec sa propre couleur).
      const iconRatio = (el, behind) => { const bg = backgroundOf(behind || el); return ratio(over(parseColor(getComputedStyle(el).color), bg), bg); };
      const textIn = (markup, sel) => withProbe(markup, (host) => round2(textRatio(host.querySelector(sel))));
      const iconIn = (markup, sel) => withProbe(markup, (host) => round2(iconRatio(host.querySelector(sel))));
      const legendRatios = () => withModalProbe(footMarkup, (host) => ({ text: round2(textRatio(host.querySelector('.lt'))), icon: round2(iconRatio(host.querySelector('.tts-star-glyph'), host.querySelector('.tom-foot'))) }));
      const texts = inBothThemes(() => ({
        'mention sur une ligne': textIn(line('', note + star(' is-default')), '.tts-default-note'),
        'mention sur la ligne ouverte': textIn(line('aria-selected="true"', note + star(' is-default')), '.tts-default-note'),
        'mention sur une ligne survolée': textIn(line(hover, note + star(' is-default')), '.tts-default-note'),
        'légende de Organiser mes documents': legendRatios().text,
      }));
      const icons = inBothThemes(() => ({
        'étoile au repos': iconIn(line('', star('')), '.tts-star-btn'),
        'étoile au repos sur une ligne survolée': iconIn(line(hover, star('')), '.tts-star-btn'),
        'étoile du modèle par défaut': iconIn(line('', note + star(' is-default')), '.tts-star-btn'),
        'étoile du modèle par défaut sur la ligne ouverte': iconIn(line('aria-selected="true"', note + star(' is-default')), '.tts-star-btn'),
        'icône de la légende': legendRatios().icon,
      }));
      const bad = failing(texts, 4.5).concat(failing(icons, 3));
      legend = true; legendGlyph = true;
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, texts, icons }) };
    },
  });

  // « Organiser mes documents » au style de l'explorateur de GFS (08/12) : pastille de chaque sorte (encre sur fond de pastille, 4,5:1), texte discret des colonnes, des indications et du volet sur chacun de ses fonds (liste, ligne
  // survolée, ligne choisie, volet, barre du bas), bouton plein « Nouveau dossier », icône de la sorte (3:1, WCAG 1.4.11). Les lignes sont fabriquées sous #template-organize-modal (survol et ligne choisie ne se forcent pas
  // dans le navigateur) : le fond d'une ligne survolée ou choisie est posé en style, celui que posent les règles de la fenêtre.
  cases.push({
    id: 'contrast_organize_explorer_pills_columns_hints_and_icons_reach_4_5_and_3_in_light_and_dark',
    description: 'Dans « Organiser mes documents » : la pastille de chaque sorte (document, grille, présentation, e-mail, macro-modèle, dossier, grisée) 4,5:1 ; dates, indications, raison grisée, titres de colonnes, fil d’Ariane, compteurs du volet, barre du bas et vignettes 4,5:1 sur chacun de leurs fonds ; bouton plein « Nouveau dossier » 4,5:1 ; icône de chaque sorte 3:1 sur la liste, une ligne survolée et une ligne choisie ; en clair et en sombre',
    run: async () => {
      const sunken = 'style="background:var(--surface-sunken)"', chosen = 'style="background:var(--accent-soft)"';
      const row = (fam, attrs, inner) => '<div class="ls-row' + (fam === 'folder' ? ' folder' : '') + '" ' + (fam && fam !== 'folder' ? 'data-fam="' + fam + '" ' : '') + (attrs || '') + '>' + inner + '</div>';
      const pillRow = (fam, attrs) => row(fam, attrs, '<div class="nm"><svg class="ic"></svg><span class="t">Bail</span></div><div class="ty"><span class="pill">Document</span></div>');
      const textRow = (attrs, cls) => row(null, attrs, '<div class="nm"><svg class="ic"></svg><span class="t">Bail</span><span class="hint">Dossier/Sous</span><span class="why">Demande l’extension Diapositives</span><span class="tom-place-hint">Vide : glissez un document ici</span></div><div class="ty"><span class="pill">Autre</span></div><div class="md">Auj. 07:59</div>').replace('class="ls-row"', 'class="ls-row' + (cls || '') + '"');
      const textOf = (host, sel) => round2(textRatio(host.querySelector(sel)));
      const iconRatio = (icon, behind) => { const bg = backgroundOf(behind); return round2(ratio(over(parseColor(getComputedStyle(icon).color), bg), bg)); };
      const texts = inBothThemes(() => {
        const out = {};
        for (const fam of ['doc', 'grid', 'slides', 'email', 'macro', 'folder', null]) {
          out['pastille ' + (fam || 'grisée')] = withModalProbe(pillRow(fam), (host) => textOf(host, '.pill'));
          out['pastille ' + (fam || 'grisée') + ' sur la ligne choisie'] = withModalProbe(pillRow(fam, 'aria-selected="true"'), (host) => textOf(host, '.pill'));
        }
        for (const [name, attrs] of [['liste', ''], ['ligne survolée', sunken], ['ligne choisie', chosen]]) {
          for (const sel of ['.md', '.hint', '.why', '.tom-place-hint', '.ty']) out[sel + ' sur ' + name] = withModalProbe(textRow(attrs), (host) => textOf(host, sel));
          out['nom grisé sur ' + name] = withModalProbe(textRow(attrs, ' lk'), (host) => textOf(host, '.t'));
        }
        out['titre de colonne'] = withModalProbe('<div class="ls-head"><button class="hd">Nom</button><button class="hd" aria-sort="ascending">Type</button></div>', (host) => Math.min(textOf(host, '.hd'), textOf(host, '.hd[aria-sort]')));
        out['fil d’Ariane : ancêtre'] = withModalProbe('<div class="tom-head"><nav class="crumbs"><button>Factures</button></nav></div>', (host) => textOf(host, 'button'));
        out['fil d’Ariane : ici'] = withModalProbe('<div class="tom-head"><nav class="crumbs"><span class="here">Factures</span></nav></div>', (host) => textOf(host, '.here'));
        out['volet : nom'] = withModalProbe('<div class="ex-tree"><button class="tr-row"><span class="lbl">Factures</span><span class="cnt">3</span></button></div>', (host) => Math.min(textOf(host, '.lbl'), textOf(host, '.cnt')));
        out['volet : ligne courante'] = withModalProbe('<div class="ex-tree"><button class="tr-row" aria-current="true"><span class="lbl">Factures</span><span class="cnt">3</span></button></div>', (host) => Math.min(textOf(host, '.lbl'), textOf(host, '.cnt')));
        out['barre du bas : première ligne'] = withModalProbe('<div class="tom-foot"><div class="tom-info"><div class="inf"><div class="l1"><b>Bail</b><span class="mu">Document · Modifié le 21 sept. 2026</span></div></div></div></div>', (host) => Math.min(textOf(host, 'b'), textOf(host, '.mu')));
        for (const [name, attrs] of [['vignette', ''], ['vignette choisie', 'aria-selected="true"']]) {
          out[name + ' : nom, sorte, date'] = withModalProbe('<div class="th-grid"><div class="th" data-fam="doc" ' + attrs + '><div class="th-pv"></div><div class="tn">Bail</div><div class="tt"><span>Document</span></div><div class="tw">Auj. 07:59</div></div></div>', (host) => Math.min(textOf(host, '.tn'), textOf(host, '.tt'), textOf(host, '.tw')));
        }
        out['bouton plein Nouveau dossier'] = withModalProbe('<div class="tom-nav-row"><button class="btn primary">Nouveau dossier</button></div>', (host) => textOf(host, '.btn'));
        out['bouton Fermer'] = withModalProbe('<div class="tom-foot"><button class="btn">Fermer</button></div>', (host) => textOf(host, '.btn'));
        out['champ de recherche : texte et invite'] = withModalProbe('<div class="inp-search"><input value="a" placeholder="Rechercher"></div>', (host) => { const input = host.querySelector('input'); const bg = backgroundOf(input); const place = getComputedStyle(input, '::placeholder'); return Math.min(round2(ratio(over(parseColor(getComputedStyle(input).color), bg), bg)), round2(ratio(over(parseColor(place.color), bg), bg))); });
        return out;
      });
      const icons = inBothThemes(() => {
        const out = {};
        for (const fam of ['doc', 'grid', 'slides', 'email']) {
          for (const [name, attrs] of [['liste', ''], ['ligne survolée', sunken], ['ligne choisie', chosen]]) {
            out['icône ' + fam + ' sur ' + name] = withModalProbe(row(fam, attrs, '<div class="nm"><svg class="ic"></svg></div>'), (host) => iconRatio(host.querySelector('.ic'), host.firstElementChild));
          }
        }
        return out;
      });
      const bad = failing(texts, 4.5).concat(failing(icons, 3));
      return { pass: bad.length === 0, notes: JSON.stringify({ bad, texts, icons }) };
    },
  });

  // Demande d'Antoine du 21/10 (icônes colorées de la liste des modèles, css/template-tree-select.css) : une icône tient 3:1 (WCAG 1.4.11) sur chaque fond où elle se pose - la liste, une ligne survolée
  // (--surface-sunken), une ligne choisie (aria-selected : --accent-soft), le déclencheur de la barre et son survol. Les lignes sont fabriquées dans un panneau ouvert (la règle ne vit que sous `.tts-popup`),
  // le déclencheur dans la vraie barre (son fond est celui de la barre).
  cases.push({
    id: 'contrast_template_kind_icons_reach_3_on_every_list_background_in_light_and_dark',
    description: 'Icônes colorées de la liste des modèles (document, grille, présentation) : 3:1 au moins sur le fond de la liste, d’une ligne survolée, d’une ligne choisie, du déclencheur de la barre et de son survol, en clair et en sombre',
    run: async () => {
      const wrap = document.querySelector('.tts-wrap');
      const line = (type, attrs) => '<div class="tts-popup is-open" style="position:static;"><div class="tts-row tts-row-leaf" ' + attrs + '><span class="tts-icon tts-icon-' + type + '"></span><span class="tts-row-label">Bail</span></div></div>';
      const hover = 'style="background:var(--surface-sunken)"';
      // `behind` : l'élément dont le fond se voit derrière l'icône (un glyphe en masque peint `currentColor` comme fond : lui-même ferait 1:1).
      const iconRatio = (icon, behind) => { const bg = backgroundOf(behind); return round2(ratio(over(parseColor(getComputedStyle(icon).color), bg), bg)); };
      const inList = (type, attrs) => withProbe(line(type, attrs), host => iconRatio(host.querySelector('.tts-icon'), host.querySelector('.tts-row')));
      const inBar = (type, hovered) => {
        const button = document.createElement('button');
        button.className = 'tts-trigger';
        button.innerHTML = '<span class="tts-icon tts-icon-' + type + '"></span>';
        if (hovered) button.style.background = 'var(--surface-sunken)';
        wrap.appendChild(button);
        try { return iconRatio(button.querySelector('.tts-icon'), button); } finally { button.remove(); }
      };
      const byTheme = inBothThemes(() => {
        const out = {};
        for (const type of ['document', 'grille', 'presentation']) {
          out[type + ' sur la liste'] = inList(type, '');
          out[type + ' sur une ligne survolée'] = inList(type, hover);
          out[type + ' sur la ligne choisie'] = inList(type, 'aria-selected="true"');
          out[type + ' dans le déclencheur'] = inBar(type, false);
          out[type + ' dans le déclencheur survolé'] = inBar(type, true);
        }
        return out;
      });
      // Une icône qui n'a pas reçu sa couleur (jeton retiré ou mal écrit) reprend celle du texte, qui fait 3:1 de toute façon : on vérifie donc aussi que la couleur de sa sorte est bien posée.
      const coloured = inBothThemes(() => {
        const out = {};
        for (const type of ['document', 'grille', 'presentation']) out[type + ' colorée'] = withProbe(line(type, ''), host => (getComputedStyle(host.querySelector('.tts-icon')).color !== getComputedStyle(host.querySelector('.tts-row')).color ? 1 : 0));
        return out;
      });
      const bad = failing(byTheme, 3).concat(failing(coloured, 1));
      return { pass: bad.length === 0 && !!wrap, notes: JSON.stringify({ bad, byTheme }) };
    },
  });

  // Demande d'Antoine du 24/11 (icônes de l'e-mail et du macro-modèle, css/template-tree-select.css) : l'e-mail est violet (--t-email) et fait 4,5:1 au moins - plus que les 3:1 qu'une icône exige -, sur chaque
  // fond où il se pose (la liste, une ligne survolée, une ligne choisie, le déclencheur et son survol) ; les trois feuilles du macro-modèle reprennent le bleu du document, le vert de la grille et l'orange de la présentation,
  // donc la même exigence qu'eux : 3:1. Le macro est peint par les aplats de son fond (trois zones, dont deux pour la feuille de derrière) : on lit leurs couleurs, pas celle de l'élément.
  cases.push({
    id: 'contrast_email_icon_reaches_4_5_and_macro_sheets_3_on_every_list_background_in_light_and_dark',
    description: 'Icône de l’e-mail (violet) : 4,5:1 au moins ; feuilles du macro-modèle (bleue, verte et orange) : 3:1 au moins ; sur le fond de la liste, d’une ligne survolée, d’une ligne choisie, du déclencheur et de son survol, en clair et en sombre',
    run: async () => {
      const wrap = document.querySelector('.tts-wrap');
      const line = (type, attrs) => '<div class="tts-popup is-open" style="position:static;"><div class="tts-row tts-row-leaf" ' + attrs + '><span class="tts-icon tts-icon-' + type + '"></span><span class="tts-row-label">Bail</span></div></div>';
      const hover = 'style="background:var(--surface-sunken)"';
      // Les couleurs de l'icône : celle de l'élément (e-mail) ou la couleur de chacune de ses trois feuilles (macro).
      const layersOf = icon => getComputedStyle(icon).backgroundImage.split('linear-gradient(').slice(1).map(g => (g.match(/rgb\([^)]*\)/) || [''])[0]);
      const paints = (icon, type) => {
        if (type !== 'macro') return { icône: getComputedStyle(icon).color };
        const layers = layersOf(icon);   // derrière (haut), derrière (droite), devant, milieu
        return { 'feuille de devant': layers[2], 'feuille du milieu': layers[3], 'feuille de derrière': layers[0] };
      };
      const ratioOver = (css, behind) => { const bg = backgroundOf(behind); return round2(ratio(over(parseColor(css), bg), bg)); };
      const inList = (type, attrs) => withProbe(line(type, attrs), host => { const icon = host.querySelector('.tts-icon'); const row = host.querySelector('.tts-row'); const out = {}; Object.entries(paints(icon, type)).forEach(([k, css]) => { out[k] = ratioOver(css, row); }); return out; });
      const inBar = (type, hovered) => {
        const button = document.createElement('button');
        button.className = 'tts-trigger';
        button.innerHTML = '<span class="tts-icon tts-icon-' + type + '"></span>';
        if (hovered) button.style.background = 'var(--surface-sunken)';
        wrap.appendChild(button);
        try { const out = {}; Object.entries(paints(button.querySelector('.tts-icon'), type)).forEach(([k, css]) => { out[k] = ratioOver(css, button); }); return out; } finally { button.remove(); }
      };
      const flat = (type, where, ratios) => Object.fromEntries(Object.entries(ratios).map(([k, v]) => [type + ' ' + k + ' ' + where, v]));
      const readings = type => inBothThemes(() => Object.assign({},
        flat(type, 'sur la liste', inList(type, '')), flat(type, 'sur une ligne survolée', inList(type, hover)), flat(type, 'sur la ligne choisie', inList(type, 'aria-selected="true"')),
        flat(type, 'dans le déclencheur', inBar(type, false)), flat(type, 'dans le déclencheur survolé', inBar(type, true))));
      const email = readings('email');
      const macro = readings('macro');
      // Une icône qui n'a pas reçu sa couleur retomberait sur celle du texte : on vérifie que le violet et les trois feuilles sont bien posés (ni la couleur du texte, ni la même pour deux feuilles).
      const posed = inBothThemes(() => {
        const mail = withProbe(line('email', ''), host => ({ colour: getComputedStyle(host.querySelector('.tts-icon')).color, text: getComputedStyle(host.querySelector('.tts-row')).color }));
        const mac = withProbe(line('macro', ''), host => ({ layers: layersOf(host.querySelector('.tts-icon')), text: getComputedStyle(host.querySelector('.tts-row')).color }));
        const sheets = [mac.layers[2], mac.layers[3], mac.layers[0]];
        return {
          'e-mail colorée': mail.colour !== mail.text ? 1 : 0,
          'macro : trois feuilles de trois couleurs différentes': mac.layers.length === 4 && new Set(sheets).size === 3 && !sheets.includes('') ? 1 : 0,
          'macro : aucune feuille n’a la couleur du texte': sheets.every(c => c !== mac.text) ? 1 : 0,
        };
      });
      const bad = failing(email, 4.5).concat(failing(macro, 3), failing(posed, 1));
      return { pass: bad.length === 0 && !!wrap, notes: JSON.stringify({ bad, email, macro }) };
    },
  });

  // Le repère « Saut de page » de l'éditeur (css/style.css, `.page-break-marker`) : axe-core l'a relevé à 3,18:1 (texte ambre #d97706 de 11,9 px sur la page blanche) au balayage du 10/11. Le texte
  // prend l'ambre foncé, le filet pointillé garde l'ambre vif (un filet n'est pas un texte : 3:1 lui suffit). La page de l'éditeur reste blanche dans les deux thèmes ; un saut qui tourne la page
  // (data-page-orientation) est le même repère, plus bas, avec la même couleur.
  cases.push({
    id: 'contrast_page_break_marker_text_reaches_4_5_and_its_dashed_rule_3_to_1_on_the_white_paper_in_light_and_dark',
    description: 'Repère « Saut de page » de l’éditeur, avec ou sans sens de page : texte à 4,5:1 au moins sur la page blanche, filet pointillé à 3:1 au moins, en clair et en sombre',
    run: async () => {
      const markup = '<div class="tiptap"><div class="page-break-marker">Saut de page</div><div class="page-break-marker" data-page-orientation="landscape">Saut de page : paysage</div></div>';
      const byTheme = inBothThemes(() => onPaper(markup, host => {
        const out = {};
        host.querySelectorAll('.page-break-marker').forEach((marker, i) => {
          const name = i ? 'repère de page tournée' : 'repère simple';
          const bg = backgroundOf(marker);
          out[name + ' (texte)'] = round2(textRatio(marker));
          out[name + ' (filet)'] = round2(ratio(over(parseColor(getComputedStyle(marker).borderTopColor), bg), bg));
        });
        return out;
      }));
      const under = (suffix, min) => Object.entries(byTheme).flatMap(([theme, values]) => Object.entries(values).filter(([name, value]) => name.endsWith(suffix) && !(value >= min)).map(([name, value]) => theme + ' ' + name + ' ' + value));
      const textBad = under('(texte)', 4.5);
      const ruleBad = under('(filet)', 3);
      return { pass: textBad.length === 0 && ruleBad.length === 0, notes: JSON.stringify({ textBad, ruleBad, byTheme }) };
    },
  });

  window.EditorTestSuites = window.EditorTestSuites || {};
  window.EditorTestSuites.contrast = cases;
})();

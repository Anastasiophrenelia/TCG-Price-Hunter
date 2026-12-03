// ---------- Import de deck (Riftbound, Yu-Gi-Oh!, Pokémon, Magic) ----------
// chargé après app.js : utilise ses fonctions (request, job, list, cats, T, TF, esc, euro…)
'use strict';

// clé = chemin du jeu sur Cardmarket ; exact: false = le site ne donne pas l'édition des cartes (seulement « le moins cher »)
const DECK_SITES = {
  Riftbound: [
    { name: 'Piltover Archive', host: 'piltoverarchive.com', origin: 'https://piltoverarchive.com/*', url: 'https://piltoverarchive.com/decks', ex: 'https://piltoverarchive.com/decks/view/…', parse: (h, side) => parsePiltover(h, side) },
    { name: 'Riftdecks', host: 'riftdecks.com', origin: 'https://riftdecks.com/*', url: 'https://riftdecks.com/riftbound-decks', ex: 'https://riftdecks.com/riftbound-metagame/…', parse: (h, side) => parseRiftdecks(h, side) },
  ],
  YuGiOh: [
    { name: 'YGOPRODeck', host: 'ygoprodeck.com', origin: 'https://ygoprodeck.com/*', url: 'https://ygoprodeck.com/category/format/tournament%20meta%20decks', ex: 'https://ygoprodeck.com/deck/…', exact: false, parse: (h, side) => parseYgopro(h, side, deckState.extra !== false) },
  ],
  Pokemon: [
    { name: 'Limitless TCG', host: 'limitlesstcg.com', origin: 'https://limitlesstcg.com/*', url: 'https://limitlesstcg.com/decks', ex: 'https://limitlesstcg.com/decks/list/… ou https://limitlesstcg.com/decks/284', parse: (h) => parseLimitless(h),
      // page d'un archétype (/decks/284, « Core Cards ») : la liste moyenne complète est sur /decks/284/cards
      href: (u) => { const m = u.pathname.match(/^\/decks\/(\d+)\/?$/); if (m) u.pathname = '/decks/' + m[1] + '/cards'; return u.href; } },
  ],
  Magic: [
    { name: 'MTGGoldfish', host: 'mtggoldfish.com', origin: 'https://www.mtggoldfish.com/*', url: 'https://www.mtggoldfish.com/metagame/standard', ex: 'https://www.mtggoldfish.com/deck/…', parse: (h, side) => parseGoldfish(h, side) },
  ],
};
const GAME_LABEL = { Riftbound: 'Riftbound', YuGiOh: 'Yu-Gi-Oh!', Pokemon: 'Pokémon', Magic: 'Magic' };
const gameExact = (g) => (DECK_SITES[g] || []).some((x) => x.exact !== false);
// pendant le tuto, seul « Deck identique » est possible (les autres modes ouvrent d'autres fenêtres qui perdent le tuto)
const dkTutoLock = () => { const t = document.getElementById('tuto'); return !!(t && !t.hidden && typeof TUTO_STEPS !== 'undefined' && typeof tutoStep !== 'undefined' && ['deck', 'deckGo', 'deckAdd'].includes((TUTO_STEPS[tutoStep] || {}).id)) && gameExact(deckState.game); };
const DISCORD_URL = 'https://discord.gg/Vm8vfqznh2';
let deckState = { game: 'Riftbound', mode: 'same', side: false, extra: true, url: '' };

const dkNorm = (s) => String(s || '').toLowerCase().replace(/[’‘`´]/g, "'").replace(/[^a-z0-9']+/g, ' ').trim();
const dkBase = (s) => dkNorm(String(s || '').replace(/\s*\((?:V\.\d+[^)]*)\)\s*$/i, ''));
const dkKey = (s) => dkBase(s).replace(/[^a-z0-9]/g, '');
const dkNum = (s) => String(s || '').toLowerCase().replace(/^0+(?=\d)/, '');
// même numéro de carte ? (« 128 », « 128/167 », « TWM 128 » → 128)
const dkNumEq = (a, b) => { if (dkNum(a) === dkNum(b)) return true; const d = (x) => (String(x || '').match(/\d+/) || [''])[0].replace(/^0+(?=\d)/, ''); return !!d(a) && d(a) === d(b); };

// ---- lecture des sites de decks ----
function jsonObjectAt(s, i) {
  let d = 0, q = false;
  for (let j = i; j < s.length; j++) {
    const ch = s[j];
    if (q) { if (ch === '\\') j++; else if (ch === '"') q = false; continue; }
    if (ch === '"') q = true; else if (ch === '{') d++; else if (ch === '}') { d--; if (!d) return s.slice(i, j + 1); }
  }
  return '';
}
// Piltover Archive (Next.js) : la liste est dans les données « self.__next_f.push » de la page
function parsePiltover(html, withSide) {
  const flight = [...html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => { try { return JSON.parse('"' + m[1] + '"'); } catch { return ''; } }).join('');
  const k = flight.indexOf('"maindeck":[');
  if (k < 0) return null;
  let d = 0, start = -1;
  for (let j = k; j >= 0; j--) { const ch = flight[j]; if (ch === '}') d++; else if (ch === '{') { if (!d) { start = j; break; } d--; } }
  let deck;
  try { deck = JSON.parse(jsonObjectAt(flight, start)); } catch { return null; }
  const cards = [];
  const push = (qty, card, variant, section) => {
    if (!card || !qty) return;
    const vn = (variant && variant.variantNumber) || '';
    const m = vn.match(/^([A-Z0-9]+)-(\w+\*?)$/i);
    cards.push({ qty: +qty, name: card.name, set: m ? m[1].toUpperCase() : '', num: m ? m[2] : '', section });
  };
  if (deck.legend) push(1, deck.legend.card, deck.legend, 'legend');
  for (const sec of ['champions', 'battlefields', 'runes', 'maindeck'].concat(withSide ? ['sideboard'] : [])) {
    for (const e of deck[sec] || []) {
      const v = (e.card && e.card.cardVariants || []).find((x) => x.id === e.variantId) || (e.card && e.card.cardVariants || [])[0];
      push(e.quantity, e.card, v, sec);
    }
  }
  return { name: deck.name || '', cards };
}
// Riftdecks : une ligne <tr class="card-list-item" data-quantity data-image-src="/img/cards/riftbound/RAD/rad-141-167_full.png">
function parseRiftdecks(html, withSide) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cards = [];
  for (const tr of doc.querySelectorAll('tr.card-list-item')) {
    const section = tr.dataset.cardType || '';
    if (section === 'sideboard' && !withSide) continue;
    const name = tr.querySelector('a')?.textContent.trim();
    const m = (tr.dataset.imageSrc || '').match(/\/([A-Z0-9]+)\/[a-z0-9]+-(\w+?)-\d+_/i);
    if (name) cards.push({ qty: +tr.dataset.quantity || 1, name, set: m ? m[1].toUpperCase() : '', num: m ? m[2] : '', section });
  }
  const t = (doc.querySelector('h1')?.textContent || doc.title || '').replace(/\s*\|\s*riftDecks.*$/i, '').trim();
  return cards.length ? { name: t.replace(/\s+by\s+.*$/i, '').trim() || t, cards } : null;
}

// YGOPRODeck : une image par exemplaire, data-cardname (+ data-card = numéro de la carte), dans #main_deck / #extra_deck / #side_deck
function parseYgopro(html, withSide, withExtra = true) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cards = [];
  for (const [sel, section] of [['#main_deck', 'main']].concat(withExtra ? [['#extra_deck', 'extra']] : [], withSide ? [['#side_deck', 'side']] : [])) {
    const count = new Map(), ids = new Map();
    doc.querySelectorAll(sel + ' [data-cardname]').forEach((el) => { const n = el.dataset.cardname.trim(); if (n) { count.set(n, (count.get(n) || 0) + 1); if (el.dataset.card) ids.set(n, el.dataset.card); } });
    for (const [name, qty] of count) cards.push({ qty, name, set: '', num: '', section, ygo: ids.get(name) || '' });
  }
  const t = (doc.querySelector('h1')?.textContent || doc.title || '').replace(/\s*-\s*YGOPRODeck.*$/i, '').trim();
  return cards.length ? { name: t, cards } : null;
}
// Limitless TCG : <div class="decklist-card" data-set="TWM" data-number="128" data-name="Dreepy"><span class="card-count">4</span>
// (sur la page /decks/284/cards d'un archétype, le nombre est une moyenne « 2.97 » : arrondi, les cartes à moins de 0,5 sont ignorées)
function parseLimitless(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cards = [];
  for (const el of doc.querySelectorAll('.decklist-card')) {
    const name = (el.dataset.name || el.querySelector('.card-name')?.textContent || '').trim();
    const raw = parseFloat(String(el.querySelector('.card-count')?.textContent || '1').replace(',', '.'));
    const qty = isFinite(raw) ? Math.round(raw) : 1;
    const set = (el.dataset.set || '').toUpperCase(), num = el.dataset.number || '';
    if (name && qty > 0) cards.push({ qty, name, set, num, section: el.dataset.type || '', lim: set && num ? `${set}/${num}` : '' });
  }
  const t = (doc.title || '').replace(/\s*[–-]\s*Limitless\s*$/i, '').replace(/\s*-\s*Cards$/i, '').trim();
  return cards.length ? { name: t, cards } : null;
}
// fiche d'une carte sur Limitless (/cards/MEE/9) : elle donne le lien exact de la carte sur Cardmarket (« Buy on Cardmarket »),
// ex. Grass Energy MEE 9 -> /Pokemon/Products/Singles/Mega-Evolution-Energies/Basic-Grass-Energy-V2-MEE009 (nom Cardmarket différent)
function parseLimitlessCard(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const a = doc.querySelector('a.card-buy-button.eur[href*="cardmarket.com"]') || doc.querySelector('tr.current a.card-price.eur[href*="cardmarket.com"]');
  if (!a) return null;
  let path = '';
  try { path = new URL(a.getAttribute('href')).pathname; } catch { return null; }
  if (!/\/Products\/Singles\//.test(path)) return null;
  const slug = decodeURIComponent(path.split('/').pop() || '');
  const name = slug.replace(/-V\d+(?=-|$)/i, '').replace(/-[A-Z0-9]{2,6}(?:en)?\d{1,4}[a-z]?$/, '').replace(/-/g, ' ').trim();
  return { path, name };
}
const dkPathKey = (u) => String(u || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0].split('/').slice(2).join('/').toLowerCase(); // sans la langue
// MTGGoldfish : liste texte dans <input id="deck_input_deck"> (« 4 Llanowar Elves », puis « sideboard »)
function parseGoldfish(html, withSide) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const txt = doc.querySelector('#deck_input_deck')?.getAttribute('value') || doc.querySelector('#deck_input_deck')?.value || '';
  const cards = [];
  let section = 'main';
  for (const line of txt.split(/\r?\n/)) {
    const l = line.trim();
    if (!l) continue;
    if (/^sideboard$/i.test(l)) { section = 'side'; continue; }
    const m = l.match(/^(\d+)x?\s+(.+)$/);
    if (m && (section === 'main' || withSide)) cards.push({ qty: +m[1], name: m[2].trim(), set: '', num: '', section });
  }
  // édition de chaque carte : les liens du tableau du deck (/price/<Extension>/<Carte>), ex. Invasion ou The List
  const ed = new Map();
  for (const a of doc.querySelectorAll('a[href*="/price/"]')) {
    const m = (a.getAttribute('href') || '').match(/\/price\/([^/#?]+)\/([^/#?]+)/);
    if (!m) continue;
    const dec = (x) => { try { return decodeURIComponent(x.replace(/\+/g, ' ')); } catch { return x.replace(/\+/g, ' '); } };
    const card = dec(m[2]).replace(/\s*<[^>]*>\s*/g, ' ').trim(), setName = dec(m[1]).trim();
    if (!ed.has(dkKey(card)) && !/^(online|paper)$/i.test(setName)) ed.set(dkKey(card), setName);
  }
  for (const c of cards) { const sn = ed.get(dkKey(c.name)); if (sn) c.setName = sn; }
  const t = (doc.querySelector('h1')?.textContent || doc.title || '').split('\n').map((x) => x.trim()).filter(Boolean)[0] || '';
  return cards.length ? { name: t.replace(/\s+Deck(\s+for.*)?$/i, ''), cards } : null;
}
// page protégée (« Un instant… » de Cloudflare) ?
const dkChallenge = (html) => /<title>\s*(Just a moment|Un instant|Attention Required|Einen Moment|Un momento)/i.test(html || '');
// lit un deck : d'abord une simple requête ; si le site est protégé, on ouvre la page dans un onglet en arrière-plan
// (il s'affiche devant toi seulement si une vérification est à faire), puis on la lit une fois chargée
async function dkReadDeck(href, site, withSide) {
  try {
    const r = await fetch(href, { credentials: 'include' });
    const html = await r.text();
    if (r.ok && !dkChallenge(html)) { const d = site.parse(html, withSide); if (d && d.cards.length) return d; }
  } catch { /* on essaie avec un onglet */ }
  let tab = null, shown = false;
  try {
    tab = await chrome.tabs.create({ url: href, active: false });
    for (const t0 = Date.now(); Date.now() - t0 < 90000 && job.active;) {
      await sleep(1500);
      let html = '';
      try {
        const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => { document.querySelectorAll('input').forEach((i) => { if (i.value) i.setAttribute('value', i.value); }); return document.documentElement.outerHTML; } });
        html = res?.result || '';
      } catch { /* page pas encore prête */ }
      if (html && !dkChallenge(html)) { const d = site.parse(html, withSide); if (d && d.cards.length) return d; }
      if (!shown && Date.now() - t0 > 8000) { shown = true; chrome.tabs.update(tab.id, { active: true }).catch(() => {}); }
    }
    return null;
  } catch { return null; } finally {
    if (tab) chrome.tabs.remove(tab.id).catch(() => {});
    if (shown) backToApp();
  }
}

// ---- recherche Cardmarket (mode liste) ----
function parseCmSearch(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [];
  for (const row of doc.querySelectorAll('[id^="productRow"]')) {
    const a = row.querySelector('a[href*="/Products/Singles/"]');
    if (!a) continue; // tapis, protège-cartes…
    const exp = row.querySelector('.expansion-symbol');
    const tip = row.querySelector('.thumbnail-icon')?.getAttribute('data-bs-title') || '';
    const img = (tip.match(/src="([^"]+)"/) || [])[1] || '';
    const price = dkPrice((row.querySelector('.col-price')?.textContent || '').trim());
    // Pokémon : l'édition est dans le nom (« Dreepy (TWM 128) ») et pas dans le symbole
    let name = a.textContent.trim(), en = (row.querySelector('.fst-italic')?.textContent || a.textContent).trim(), set = (exp?.textContent || '').trim().toUpperCase();
    const pm = name.match(/\s*\(([A-Za-z0-9-]+)\s+([A-Za-z0-9]+)\)\s*$/);
    if (pm && !set) { set = pm[1].toUpperCase(); name = name.slice(0, pm.index).trim(); en = en.replace(/\s*\([A-Za-z0-9-]+\s+[A-Za-z0-9]+\)\s*$/, '').trim(); }
    out.push({
      id: row.id.replace('productRow', ''),
      url: a.getAttribute('href').split('?')[0],
      name,
      en,
      set,
      expName: exp?.getAttribute('data-bs-original-title') || exp?.getAttribute('data-bs-title') || exp?.getAttribute('title') || exp?.getAttribute('aria-label') || '',
      num: (row.querySelector('.col-md-2 span:last-child')?.textContent || '').trim(),
      avail: parseInt((row.querySelector('.col-availability')?.textContent || '').replace(/\D/g, ''), 10) || 0,
      price: isFinite(price) ? price : Infinity,
      img: /^https?:/.test(img) ? img : '',
      shiny: !!row.querySelector('.is-foil') || /is-foil/.test(tip),
    });
  }
  return out;
}
// un seul résultat : Cardmarket ouvre directement la fiche de la carte
function parseCmProduct(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const id = doc.querySelector('input[name="idProduct"]')?.value;
  const url = (doc.querySelector('meta[property="og:url"]')?.getAttribute('content') || doc.querySelector('link[rel=canonical]')?.getAttribute('href') || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0];
  if (!id || !/\/Products\/Singles\//.test(url)) return null;
  const info = CMParse.productInfo(doc, url) || {};
  if (info.shinyIds && typeof noteShiny === 'function') noteShiny(info.shinyIds);
  const dd = [...doc.querySelectorAll('dl dd')].map((x) => x.textContent.trim());
  const priceTxt = dd[4] && /€/.test(dd[4]) ? dd[4] : dd.find((x) => /€/.test(x)) || '';
  const parts = (info.sub || '').split(' - ');
  return {
    id: String(id), url, name: info.name || '', en: parts.length > 1 ? parts.slice(1).join(' - ') : info.name || '',
    set: ((doc.title.match(/\(([A-Z0-9]+)\)/) || [])[1] || '').toUpperCase(), expName: dd[2] || parts[0] || '',
    num: /^\w{0,4}\d{1,3}[a-z*]?$/i.test(dd[1] || '') ? dd[1] : '', avail: parseInt((dd[3] || '').replace(/\D/g, ''), 10) || 0,
    price: dkPrice(priceTxt), img: info.img || '', shiny: !!info.shiny,
  };
}
function dkPrice(s) { const v = parseEuro(s); return isNaN(v) ? Infinity : v; }

// ---- fenêtre ----
function deckModal() {
  let back = $('deckModal');
  if (!back) {
    back = document.createElement('div');
    back.id = 'deckModal'; back.className = 'wn-back';
    back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-dkclose]')) { if (!job.active || job.kind !== 'deck') back.hidden = true; } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !back.hidden && job.kind !== 'deck') back.hidden = true; });
    back.addEventListener('click', onDeckClick);
    back.addEventListener('change', (e) => {
      const t = e.target;
      if (t.name === 'dkmode') deckState.mode = dkTutoLock() ? 'same' : t.value;
      if (t.id === 'dkSide') deckState.side = t.checked;
      if (t.id === 'dkExtra') deckState.extra = t.checked;
      if (t.dataset.dkqty != null) { const x = deckResults[deckTab]?.rows[+t.dataset.dkqty]; if (x) { x.card.qty = Math.max(1, Math.min(99, Math.round(+t.value) || 1)); dkRerender(); } }
    });
    back.addEventListener('input', (e) => { if (e.target.id === 'dkUrl') deckState.url = e.target.value; });
    document.body.appendChild(back);
  }
  return back;
}
const discordHint = () => `<p class="dk-hint">${esc(T('D\'autres sites à proposer ? Passe sur le Discord et mets un message dans le salon suggestions.'))} <a href="${DISCORD_URL}" target="_blank" rel="noopener">Discord ↗</a></p>`;

function showDeckImport() {
  const back = deckModal();
  const games = Object.keys(DECK_SITES);
  if (!games.includes(deckState.game)) deckState.game = games[0];
  const sites = DECK_SITES[deckState.game];
  back.innerHTML = `<div class="wn panel dk" role="dialog" aria-modal="true" aria-labelledby="dkTitle">
    <button class="wn-x" data-dkclose title="${esc(T('Fermer'))}">✕</button>
    <h2 id="dkTitle">📥 ${esc(T('Importer un deck'))}</h2>
    <div class="dk-step"><b>1.</b> ${esc(T('Jeu'))}</div>
    <div class="chips">${games.map((g) => `<span class="chip big ${g === deckState.game ? 'on' : ''}" data-dkgame="${esc(g)}">${esc(GAME_LABEL[g] || g)}</span>`).join('')}</div>
    <p class="dk-hint">${esc(T('Seuls les jeux qui ont un site de decks compatible sont affichés.'))}</p>
    <div class="dk-step"><b>2.</b> ${esc(TF('Colle le lien du deck (jusqu\'à {n}, un par ligne)', { n: MAX_DECKS }))}</div>
    <div class="dk-sites">${sites.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.ex)}">${esc(s.name)} ↗</a>`).join('')}</div>
    <textarea id="dkUrl" rows="3" spellcheck="false" placeholder="${esc(sites.map((x) => x.ex).join('\n'))}">${esc(deckState.url)}</textarea>
    ${discordHint()}
    <div class="dk-step"><b>3.</b> ${esc(T('Quelles cartes ?'))}</div>
    ${gameExact(deckState.game) ? `<label class="dk-opt"><input type="radio" name="dkmode" value="same" ${deckState.mode === 'same' ? 'checked' : ''}> <span><b>${esc(T('Deck identique'))}</b><i>${esc(T('Exactement les mêmes versions (édition, numéro, illustration).'))}</i></span></label>` : ''}
    ${dkTutoLock() ? `<p class="dk-hint dk-lock">🎓 ${esc(T('Pendant le tuto, garde « Deck identique ». Les autres modes seront disponibles juste après.'))}</p>` : ''}
    <label class="dk-opt${dkTutoLock() ? ' locked' : ''}"><input type="radio" name="dkmode" value="cheap" ${dkTutoLock() ? 'disabled' : ''} ${deckState.mode === 'cheap' || (!gameExact(deckState.game) && deckState.mode !== 'pick') ? 'checked' : ''}> <span><b>${esc(T('Le moins cher possible'))}</b><i>${esc(T('Pour chaque carte, la version la moins chère qui a le même nom (même effet, autre édition ou illustration).'))}</i></span></label>
    <label class="dk-opt${dkTutoLock() ? ' locked' : ''}"><input type="radio" name="dkmode" value="pick" ${dkTutoLock() ? 'disabled' : ''} ${deckState.mode === 'pick' ? 'checked' : ''}> <span><b>🎴 ${esc(T('Choisir moi-même'))}</b><i>${esc(T('Pour chaque carte, toutes ses versions (la même carte, autre édition ou illustration) dans un classeur, de la moins chère à la plus chère : tu choisis celle que tu veux.'))}</i></span></label>
    ${gameExact(deckState.game) ? '' : `<p class="dk-hint">${esc(TF('{s} ne donne pas l\'édition des cartes : l\'extension prend la version la moins chère de chaque carte.', { s: sites.map((x) => x.name).join(', ') }))}</p>`}
    ${deckState.game === 'YuGiOh'
    ? `<label class="dk-opt sw"><input type="checkbox" id="dkExtra" ${deckState.extra !== false ? 'checked' : ''}> <span>${esc(T('Inclure l\'Extra Deck'))}</span></label>
    <label class="dk-opt sw"><input type="checkbox" id="dkSide" ${deckState.side ? 'checked' : ''}> <span>${esc(T('Inclure le Side Deck'))}</span></label>`
    : `<label class="dk-opt sw"><input type="checkbox" id="dkSide" ${deckState.side ? 'checked' : ''}> <span>${esc(T('Inclure le sideboard'))}</span></label>`}
    <div class="wn-foot"><span class="dk-err" id="dkErr"></span><button class="btn primary" data-dkgo>${esc(T('Importer'))}</button></div>
  </div>`;
  back.hidden = false;
  setTimeout(() => $('dkUrl')?.focus(), 30);
}

async function onDeckClick(e) {
  const g = e.target.closest('[data-dkgame]');
  if (g) { deckState.game = g.dataset.dkgame; return showDeckImport(); }
  if (e.target.closest('[data-dkgo]')) return startDeckImport();
  if (e.target.closest('[data-dkback]')) return showDeckImport();
  if (e.target.closest('[data-dkadd]')) return addDeckToList();
  const pr = e.target.closest('[data-dkpickrow]');
  if (pr) { const x = deckResults[deckTab]?.rows[+pr.dataset.dkpickrow]; const gi = deckPickItems.findIndex((g) => g.rows.includes(x)); if (gi >= 0) return dkPicker(deckPickItems, 0, gi, true); return; }
  if (e.target.closest('[data-dkrepick]')) { deckPickItems.forEach((g) => { g.done = false; }); return dkPicker(deckPickItems, 0); }
  if (e.target.closest('[data-dkstop]')) { if (job.kind === 'deck') job.active = false; }
  const kp = e.target.closest('[data-dkkeep]');
  if (kp) {
    const x = deckResults[deckTab]?.rows[+kp.dataset.dkkeep];
    if (x) { x.keep = kp.checked; dkRerender(); }
    return;
  }
  const dl = e.target.closest('[data-dkdel]');
  if (dl) { const r = deckResults[deckTab]; if (r) { r.rows.splice(+dl.dataset.dkdel, 1); dkRerender(); } return; }
  const tb = e.target.closest('[data-dktab]');
  if (tb) { deckTab = +tb.dataset.dktab; showDeckResult(); }
}

function deckErr(msg) { const el = $('dkErr'); if (el) el.textContent = msg; else banner(msg); }

const MAX_DECKS = 5;
async function startDeckImport() {
  if (job.active) return deckErr(T('Un scan ou un ajout est déjà en cours, attends la fin.'));
  const raw = ($('dkUrl')?.value ?? deckState.url ?? '');
  const lines = [...new Set(raw.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean))];
  if (!lines.length) return deckErr(T('Colle le lien complet du deck (il commence par https://).'));
  if (lines.length > MAX_DECKS) return deckErr(TF('{n} liens maximum à la fois.', { n: MAX_DECKS }));
  const decks = [];
  for (const l of lines) {
    let u;
    try { u = new URL(l); } catch { return deckErr(T('Colle le lien complet du deck (il commence par https://).') + ' (' + l.slice(0, 60) + ')'); }
    const site = (DECK_SITES[deckState.game] || []).find((s) => u.hostname === s.host || u.hostname.endsWith('.' + s.host));
    if (!site) return deckErr(T('Ce site n\'est pas encore compatible.') + ' (' + u.hostname + ')');
    decks.push({ u, site });
  }
  deckState.url = lines.join('\n');
  if (dkTutoLock()) deckState.mode = 'same';
  if (decks.some((d) => d.site.exact === false) && deckState.mode === 'same') deckState.mode = 'cheap'; // pas d'édition sur ce site : forcément la moins chère
  logAction(`Import de deck lancé : ${lines.length} lien(s) (${deckState.mode === 'cheap' ? 'le moins cher' : deckState.mode === 'pick' ? 'choisi soi-même' : 'identique'}) : ${lines.join(' ')}`);
  // autorisation de lire les sites (demandée tout de suite, pendant le clic)
  let ok = true;
  try { ok = await chrome.permissions.request({ origins: [...new Set(decks.map((d) => d.site.origin || `https://${d.site.host}/*`))] }); } catch { ok = true; }
  if (!ok) return deckErr(TF('Il faut autoriser l\'extension à lire {s} pour importer le deck.', { s: [...new Set(decks.map((d) => d.site.name))].join(', ') }));
  if (!(await cmPreflight('l\'import de deck', ORIGIN + '/' + (I18N.getLang && ['fr', 'en', 'de', 'es', 'it'].includes(I18N.getLang()) ? I18N.getLang() : 'fr') + '/' + deckState.game))) return;
  const back = deckModal();
  // une seule barre pour tout l'import (lecture des fiches, recherches Cardmarket, versions) : elle ne repart jamais à zéro
  const plan = { off: 0, total: 0, step: 0, steps: 0 };
  const progress = (txt, done0, total0) => {
    const total = plan.total || total0, done = Math.min(total || 0, plan.total ? plan.off + (done0 || 0) : done0);
    const stepTxt = plan.steps > 1 && plan.step ? TF('Étape {a} sur {b}', { a: plan.step, b: plan.steps }) : '';
    back.innerHTML = `<div class="wn panel dk"><h2>📥 ${esc(T('Importer un deck'))}</h2>
      ${stepTxt ? `<p class="dk-step-n">${esc(stepTxt)}</p>` : ''}<p>${esc(txt)}</p>${total ? `<div class="bar"><i style="width:${Math.round(100 * done / total)}%"></i></div><p class="dk-hint">${done} / ${total}</p>` : ''}
      <div class="wn-foot"><span></span><button class="btn ghost" data-dkstop>${esc(T('Arrêter'))}</button></div></div>`;
  };
  // 1) tous les decks en même temps
  progress(TF('Lecture de {n} deck(s)…', { n: decks.length }));
  job.active = true; job.kind = 'deck'; // pour pouvoir arrêter pendant la lecture
  await Promise.all(decks.map(async (d) => { d.deck = await dkReadDeck(d.site.href ? d.site.href(new URL(d.u.href)) : d.u.href, d.site, deckState.side); }));
  job.active = false; job.kind = '';
  const bad = decks.filter((d) => !d.deck || !d.deck.cards.length);
  if (bad.length === decks.length) { logAction('Import de deck : aucun deck lisible : ' + decks.map((d) => d.u.href).join(' '), 'erreur'); showDeckImport(); return deckErr(TF('Impossible de lire ce deck sur {s}. Vérifie le lien (il doit être public).', { s: bad[0].site.name })); }
  const good = decks.filter((d) => d.deck && d.deck.cards.length);
  // on regroupe les mêmes versions dans chaque deck (une carte peut être dans 2 sections)
  for (const d of good) {
    const byKey = new Map();
    for (const c of d.deck.cards) {
      const key = c.set + '|' + dkNum(c.num) + '|' + dkNorm(c.name);
      const prev = byKey.get(key);
      if (prev) prev.qty += c.qty; else byKey.set(key, { ...c });
    }
    d.cards = [...byKey.values()];
  }
  // 1 bis) Pokémon (Limitless) : la fiche de chaque carte donne son lien exact sur Cardmarket (énergies, cartes rééditées…)
  const lims = [...new Set(good.flatMap((d) => d.cards.map((c) => c.lim).filter(Boolean)))];
  {
    const nYgo = new Set(good.flatMap((d) => d.cards.map((c) => c.ygo).filter(Boolean))).size, nNames = new Set(good.flatMap((d) => d.cards.map((c) => dkNorm(c.name)))).size;
    const pick = deckState.mode === 'pick';
    plan.total = lims.length + nYgo + nNames + (pick ? nNames : 0);
    plan.steps = (lims.length ? 1 : 0) + (nYgo ? 1 : 0) + 1 + (pick ? 1 : 0);
  }
  if (lims.length) {
    plan.step++; plan.off = 0;
    const info = new Map(), lq = [...lims];
    let ld = 0;
    job.active = true; job.kind = 'deck';
    progress(T('Lecture des cartes sur Limitless…'), 0, lims.length);
    await Promise.all([0, 1, 2, 3].map(async () => {
      while (lq.length && job.active) {
        const k = lq.shift();
        try { const r = await fetch(`https://limitlesstcg.com/cards/${k}`, { credentials: 'include' }); if (r.ok) { const x = parseLimitlessCard(await r.text()); if (x) info.set(k, x); } } catch { /* carte cherchée par son nom */ }
        progress(T('Lecture des cartes sur Limitless…'), ++ld, lims.length);
      }
    }));
    job.active = false; job.kind = '';
    for (const d of good) for (const c of d.cards) { const x = info.get(c.lim); if (x) { c.cmPath = x.path; c.cmName = x.name; } }
  }
  // 1 ter) Yu-Gi-Oh! (YGOPRODeck) : toutes les éditions de chaque carte sur Cardmarket (liens + prix tendance), comme sur sa fiche
  const ygos = [...new Set(good.flatMap((d) => d.cards.map((c) => c.ygo).filter(Boolean)))];
  if (ygos.length) {
    plan.step++; plan.off = lims.length;
    const info = new Map(), yq = [...ygos];
    let yd = 0;
    job.active = true; job.kind = 'deck';
    progress(T('Lecture des cartes sur YGOPRODeck…'), 0, ygos.length);
    await Promise.all([0, 1, 2, 3].map(async () => {
      while (yq.length && job.active) {
        const id = yq.shift();
        try {
          const r = await fetch(`https://ygoprodeck.com/api/card/getCardPrices.php?cardname=${encodeURIComponent(id)}`, { credentials: 'include' });
          const j = r.ok ? await r.json() : null;
          const prints = (j && Array.isArray(j.cardmarket) ? j.cardmarket : []).map((x) => { try { return { path: new URL(x.set_url).pathname, trend: parseFloat(x.set_price) || 0 }; } catch { return null; } }).filter((x) => x && /\/Products\/Singles\//.test(x.path));
          if (prints.length) info.set(id, prints);
        } catch { /* carte cherchée par son nom seulement */ }
        progress(T('Lecture des cartes sur YGOPRODeck…'), ++yd, ygos.length);
      }
    }));
    job.active = false; job.kind = '';
    for (const d of good) for (const c of d.cards) { const p = info.get(c.ygo); if (p) { c.cmPrints = p; c.cmKeys = new Set(p.map((x) => dkPathKey(x.path))); } }
  }
  const qk = (c) => dkNorm(c.name); // recherche avec le nom du site du deck ; le lien exact sert ensuite à reconnaître la bonne carte
  // 2) une recherche Cardmarket par nom de carte (une seule fois même si plusieurs decks l'ont), 3 à la fois
  const labels = new Map();
  for (const d of good) for (const c of d.cards) if (!labels.has(qk(c))) labels.set(qk(c), c.name);
  const names = [...labels.keys()];
  plan.step++; plan.off = lims.length + ygos.length;
  const cmLang = ['fr', 'en', 'de', 'es', 'it'].includes(I18N.getLang()) ? I18N.getLang() : 'en';
  const gamePath = deckState.game;

  Object.assign(job, { active: true, queue: [], running: new Map(), done: 0, total: names.length, failed: [], pausedUntil: 0, strikes: 0,
    challenge: null, loggedOut: false, t0: Date.now(), durations: [], nextReq: 0, gap: baseGap() * 2, workerTab: null, workerOpened: 0, // recherches : 2 fois plus espacées (Cardmarket les bloque plus vite, erreur 1015)
    lastErr: '', challenges: 0, probe: false, probeBusy: false, stopReason: '', pauseReason: '', kind: 'deck', cont: [], hit1015: false });
  const pauseTick = setInterval(() => { // pause (erreur 1015) ou captcha : on le dit dans la fenêtre d'import
    const w = job.pausedUntil - Date.now();
    if (w > 0) progress('⏸ ' + TF('Cardmarket freine (erreur 1015) : pause de {t}, l\'import repart tout seul plus doucement…', { t: fmtDur(Math.ceil(w / 1000)) }), job.done, names.length);
    else if (job.challenge) progress(T('🛡️ Captcha à valider dans l\'onglet ouvert…'), job.done, names.length);
    else if (job.loginWait) progress(T('🔑 Connecte-toi à Cardmarket dans l\'onglet ouvert : l\'import est en pause et reprend tout seul.'), job.done, names.length);
  }, 1000);
  job.appTab = await chrome.tabs.getCurrent().catch(() => null);
  const found = {}; // nom normalisé -> lignes Cardmarket
  let error = '';
  const parse = (t) => { let c = parseCmSearch(t || ''); if (!c.length) { const one = parseCmProduct(t || ''); if (one) c = [one]; } return c; };
  const search = async (q) => request(`${ORIGIN}/${cmLang}/${gamePath}/Products/Search?searchString=${encodeURIComponent(q)}&mode=list`);
  const queue = [...names];
  const worker = async () => {
    while (queue.length && job.active && !error) {
      const n = queue.shift(), label = labels.get(n);
      progress(TF('Recherche de {c} sur Cardmarket…', { c: label }), job.done, names.length);
      const res = await search(label);
      if (res.login) throw new Error(T('tu n\'es pas connecté à Cardmarket'));
      let cands = parse(res.text);
      // nom un peu différent sur le site du deck (ex. « Jarvaniv » au lieu de « Jarvan IV ») : on cherche aussi un bout du nom
      for (const part of label.includes(',') ? [label.split(',').slice(1).join(',').trim(), label.split(',')[0].trim()] : []) {
        if (cands.some((x) => dkKey(x.en) === dkKey(label) || dkKey(x.name) === dkKey(label))) break;
        if (part.length < 4) continue;
        cands = cands.concat(parse((await search(part)).text));
      }
      // lien exact connu (Limitless) mais absent des résultats de la recherche : on ouvre directement la fiche Cardmarket
      for (const path of new Set(good.flatMap((d) => d.cards.filter((c) => c.cmPath && qk(c) === n).map((c) => c.cmPath)))) {
        if (!job.active || cands.some((x) => dkPathKey(x.url) === dkPathKey(path))) continue;
        const one = parseCmProduct((await request(ORIGIN + '/' + cmLang + '/' + path.split('/').slice(2).join('/'))).text || '');
        if (one) cands.push(one);
      }
      // Yu-Gi-Oh! : aucune édition reconnue dans la recherche (nom écrit autrement) -> la fiche Cardmarket de l'édition la moins chère (prix tendance)
      for (const c of good.flatMap((d) => d.cards.filter((x) => x.cmKeys && qk(x) === n))) {
        if (!job.active || cands.some((x) => c.cmKeys.has(dkPathKey(x.url)) || dkKey(x.en) === dkKey(c.name) || dkKey(x.name) === dkKey(c.name))) continue;
        const best = [...c.cmPrints].filter((x) => x.trend > 0).sort((a, b) => a.trend - b.trend)[0] || c.cmPrints[0];
        const one = parseCmProduct((await request(ORIGIN + '/' + cmLang + '/' + best.path.split('/').slice(2).join('/'))).text || '');
        if (one) cands.push(one);
      }
      found[n] = cands;
      job.done++;
      progress(TF('Recherche de {c} sur Cardmarket…', { c: label }), job.done, names.length);
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()].map((p) => p.catch((err) => { if (!error) error = err.message === 'stop' ? (job.stopReason || T('import arrêté')) : err.message; })));
    clearInterval(pauseTick);
    if (!error && !job.active) error = T('import arrêté');
  } catch (err) { error = err.message; }
  clearInterval(pauseTick);
  job.active = false; job.kind = ''; job.running.clear();
  if (job.workerTab != null) { chrome.tabs.remove(job.workerTab).catch(() => {}); job.workerTab = null; }
  backToApp();
  if (error) { logAction('Import de deck impossible : ' + error, 'erreur'); showDeckImport(); return deckErr(error); }

  // 3) choix des versions, deck par deck
  deckResults = good.map((d) => {
    const rows = [], missing = [];
    for (const c of d.cards) {
      const all = found[qk(c)] || [];
      const byPath = c.cmPath ? all.find((x) => dkPathKey(x.url) === dkPathKey(c.cmPath)) : null; // lien exact (Limitless)
      // même nom (sans tenir compte des espaces), sinon même édition + même numéro (le numéro vient du site du deck)
      const nm = [c.name, c.cmName].filter(Boolean).map(dkKey);
      let cands = all.filter((x) => nm.includes(dkKey(x.en)) || nm.includes(dkKey(x.name)) || (c.cmKeys && c.cmKeys.has(dkPathKey(x.url))));
      const same = byPath || (c.set && c.num ? all.find((x) => x.set === c.set && dkNumEq(x.num, c.num)) : null);
      if (!cands.length && same) cands = all.filter((x) => dkKey(x.en) === dkKey(same.en));
      if (byPath && !cands.includes(byPath)) cands.push(byPath);
      { const seen = new Set(); cands = cands.filter((x) => !seen.has(x.id) && seen.add(x.id)); }
      // Magic (MTGGoldfish) : l'édition est donnée par son nom ; sur Cardmarket elle est dans le lien (/Magic/Products/Singles/<Extension>/…)
      const slugOf = (x) => dkKey(((x.url || '').split('/')[5] || '').replace(/-/g, ' '));
      const exact = byPath ? byPath : c.set ? cands.filter((x) => x.set === c.set && dkNumEq(x.num, c.num)).sort((a, b) => a.price - b.price)[0] || null
        : c.setName ? cands.filter((x) => slugOf(x) === dkKey(c.setName) || dkKey(x.expName) === dkKey(c.setName)).sort((a, b) => a.price - b.price)[0] || null : null;
      let pick = exact, approx = false;
      if (deckState.mode === 'cheap') {
        const cheap = cands.filter((x) => x.avail > 0 && isFinite(x.price)).sort((a, b) => a.price - b.price)[0];
        if (cheap && (!exact || !isFinite(exact.price) || cheap.price < exact.price - 0.001)) pick = cheap;
      }
      // deck identique mais version exacte introuvable sur Cardmarket : la moins chère du même nom (signalée)
      if (!pick && cands.length) { pick = cands.filter((x) => isFinite(x.price)).sort((a, b) => a.price - b.price)[0] || cands[0]; approx = true; }
      if (!pick) { missing.push(c); continue; }
      rows.push({ card: c, before: exact, after: pick, approx });
    }
    return { name: (d.deck.name || T('Deck importé')).slice(0, 40), game: gamePath, mode: deckState.mode, rows, missing };
  });
  deckUnread = bad.map((d) => d.u.href);
  logAction('Import de deck : ' + deckResults.map((r) => `« ${r.name} » ${r.rows.length} carte(s) trouvée(s)` + (r.missing.length ? `, introuvables : ${r.missing.map((c) => c.name + (c.set ? ` (${c.set} ${c.num})` : '')).join(', ')}` : '')).join(' · ') + (deckUnread.length ? ' · illisibles : ' + deckUnread.join(' ') : ''), deckUnread.length || deckResults.some((r) => r.missing.length) ? 'erreur' : 'info');
  deckTab = 0;
  if (deckState.mode === 'pick' && deckResults.some((r) => r.rows.length)) {
    const known = new Map();
    for (const list of Object.values(found)) for (const x of list) if (x && x.url) known.set(dkPathKey(x.url), x);
    plan.step++; plan.off = lims.length + ygos.length + names.length;
    plan.total = plan.off + new Set(deckResults.flatMap((r) => r.rows.map((x) => x.after && dkPathKey(x.after.url)).filter(Boolean))).size;
    const { items, err } = await dkPrepPick(cmLang, progress, known);
    if (err) { logAction('Versions des cartes : ' + err, 'erreur'); banner(err); }
    deckPickItems = items;
    return dkPicker(items);
  }
  showDeckResult();
}
let deckResults = [], deckTab = 0, deckUnread = [], deckPickItems = [];
// version retenue : la moins chère, sauf si l'utilisateur garde la version d'origine pour cette carte
const dkUse = (x) => (x.keep && x.before ? x.before : x.after);
function dkRerender() { const sc = document.querySelector('#deckModal .dk-table')?.scrollTop || 0; showDeckResult(); const t = document.querySelector('#deckModal .dk-table'); if (t) t.scrollTop = sc; }

function showDeckResult() {
  const r = deckResults[deckTab], back = deckModal();
  if (!r) return;
  const cheap = r.mode === 'cheap';
  const sum = (get) => r.rows.reduce((a, x) => { const p = get(x); return a + (p && isFinite(p.price) ? p.price * x.card.qty : 0); }, 0);
  const nCards = r.rows.reduce((a, x) => a + x.card.qty, 0);
  const img = (p) => p && p.img ? `<img class="zoomable" src="${esc(p.img)}" alt="${esc(p.name || '')}" title="${esc(T('Cliquer pour agrandir'))}" loading="lazy">` : '<span class="noimg">?</span>';
  const pr = (p) => p && isFinite(p.price) ? euro(p.price) : '—';
  const line = (x, i) => {
    const alt = cheap && x.before && x.before !== x.after; // une version moins chère existe
    const use = dkUse(x), changed = alt && !x.keep;
    const save = changed && isFinite(x.before.price) ? (x.before.price - x.after.price) * x.card.qty : 0;
    const keep = alt ? `<label class="dk-keep" title="${esc(T('Garder la version d\'origine du deck pour cette carte'))}"><input type="checkbox" data-dkkeep="${i}" ${x.keep ? 'checked' : ''}> ${esc(T('Garder l\'original'))}</label>` : '';
    return `<tr class="${changed ? 'chg' : ''}${alt && x.keep ? ' kept' : ''}"><td class="q"><input type="number" class="dk-qty" min="1" max="99" value="${x.card.qty}" data-dkqty="${i}" title="${esc(T('Nombre d\'exemplaires'))}"></td>
      ${cheap ? `<td class="im">${img(changed ? x.before : use)}</td><td class="ar">${changed ? '→' : ''}</td><td class="im">${changed ? img(x.after) : ''}</td>` : `<td class="im">${img(use)}</td>`}
      <td class="nm"><b>${esc(use.name)}</b><i>${esc([use.set || use.expName, use.num && '#' + use.num].filter(Boolean).join(' '))}${changed ? ` · ${esc(T('au lieu de'))} ${esc(x.before.set || x.before.expName)}${x.before.num ? ' #' + esc(x.before.num) : ''}` : ''}${x.approx && !cheap && (x.card.set || x.card.setName) ? ` · <span class="dk-approx" title="${esc(T('Cette édition n\'a pas été trouvée sur Cardmarket : version la moins chère du même nom'))}">${esc(TF('{s} introuvable : la moins chère', { s: [x.card.set || x.card.setName, x.card.num].filter(Boolean).join(' ') }))}</span>` : ''}</i></td>
      ${cheap ? `<td class="kp">${keep}</td>` : ''}<td class="pr">${changed ? `<s>${pr(x.before)}</s> ` : ''}${pr(use)}${save > 0.004 ? `<em>−${euro(save)}</em>` : ''}</td><td class="dl">${r.mode === 'pick' && deckPickItems.some((g) => g.rows.includes(x) && (g.sorted || []).length > 1) ? `<button class="dk-del dk-repick" data-dkpickrow="${i}" title="${esc(T('Changer de version'))}">🎴</button>` : ''}<button class="dk-del" data-dkdel="${i}" title="${esc(T('Retirer cette carte'))}">✕</button></td></tr>`;
  };
  const before = sum((x) => x.before), after = sum(dkUse);
  const tabs = deckResults.length > 1 ? `<div class="chips dk-tabs">${deckResults.map((d, i) => `<span class="chip ${i === deckTab ? 'on' : ''}" data-dktab="${i}">${esc(d.name)}${d.missing.length ? ' ⚠' : ''}</span>`).join('')}</div>` : '';
  back.innerHTML = `<div class="wn panel dk wide" role="dialog" aria-modal="true">
    <button class="wn-x" data-dkclose title="${esc(T('Fermer'))}">✕</button>
    <h2>📥 ${esc(r.name)}</h2>
    ${tabs}
    ${deckUnread.length ? `<div class="dk-miss"><b>${esc(T('Deck(s) illisible(s) (le lien doit être public) :'))}</b> ${esc(deckUnread.join(', '))}</div>` : ''}
    <p class="dk-hint">${esc(TF('{n} cartes trouvées sur Cardmarket', { n: nCards }))} · ${esc(cheap ? T('Le moins cher possible') : r.mode === 'pick' ? T('Choisi par toi') : T('Deck identique'))} · ${esc(T('prix « à partir de » sur Cardmarket, tous états et langues'))}</p>
    ${cheap && r.rows.some((x) => x.before) ? `<div class="dk-sum"><span>${esc(T('Avant'))} <b>${euro(before)}</b></span><span>→</span><span>${esc(T('Après'))} <b>${euro(after)}</b></span><span class="ok">${esc(T('Économie'))} <b>${euro(Math.max(0, before - after))}</b></span></div>` : ''}
    ${r.missing.length ? `<div class="dk-miss"><b>${esc(TF('{n} carte(s) introuvable(s) sur Cardmarket :', { n: r.missing.length }))}</b> ${esc(r.missing.map((c) => `${c.qty}× ${c.name}${c.set ? ` (${c.set} ${c.num})` : ''}`).join(', '))}
      <br>${esc(T('Signale-le sur le Discord pour qu\'on corrige ça.'))} <a href="${DISCORD_URL}" target="_blank" rel="noopener">Discord ↗</a></div>` : ''}
    <div class="dk-table">${r.rows.length ? `<table>${r.rows.map(line).join('')}</table>` : `<p class="dk-empty">${esc(T('Aucune carte dans ce deck.'))}</p>`}</div>
    ${cheap && r.rows.some((x) => x.before && x.before !== x.after) ? `<p class="dk-hint">${esc(T('Coche « Garder l\'original » sur une carte pour garder sa version du deck au lieu de la moins chère.'))}</p>` : ''}
    <div class="wn-foot"><button class="btn ghost" data-dkback>← ${esc(T('Retour'))}</button>
      ${r.mode === 'pick' && deckPickItems.length ? `<button class="btn ghost" data-dkrepick>🎴 ${esc(T('Rechoisir les versions'))}</button>` : ''}
      <button class="btn primary" data-dkadd ${deckResults.some((d) => d.rows.length) ? '' : 'disabled'}>${esc(deckResults.length > 1 ? TF('Ajouter les {n} decks à ma liste (une catégorie par deck)', { n: deckResults.length }) : TF('Ajouter à ma liste (catégorie « {c} »)', { c: r.name }))}</button></div>
  </div>`;
  back.hidden = false;
}

function addDeckToList() {
  let added = 0, merged = 0;
  const names = [];
  for (const r of deckResults) {
    if (!r.rows.length) continue;
    let cat = r.name.trim() || T('Deck importé');
    if (!cats.includes(cat)) { cats.push(cat); saveCats(); }
    names.push(cat);
    const qtyBy = new Map();
    for (const x of r.rows) { const p = dkUse(x); qtyBy.set(p.id, { p, qty: (qtyBy.get(p.id)?.qty || 0) + x.card.qty }); }
    for (const { p, qty } of qtyBy.values()) {
      const old = list[p.id];
      if (old) { old.qty = (+old.qty || 0) + qty; old.checked = true; if (!old.cat) old.cat = cat; merged++; continue; }
      list[p.id] = { id: p.id, name: p.name, sub: [p.expName, p.en !== p.name ? p.en : ''].filter(Boolean).join(' - '), game: r.game, url: p.url,
        img: p.img, qty, checked: true, added: Date.now(), cat };
      added++;
    }
  }
  if (!names.length) return;
  saveList();
  viewCat = names.length === 1 ? names[0] : ''; saveCats();
  $('deckModal').hidden = true;
  renderAll();
  banner(TF('Deck « {d} » ajouté : {a} nouvelle(s) carte(s){m}. Tu peux lancer le scan.', { d: names.join(' », « '), a: added, m: merged ? TF(', {n} déjà dans ta liste (quantité ajoutée)', { n: merged }) : '' }));
}

document.getElementById('deckImport')?.addEventListener('click', showDeckImport);

// ======================= 🎴 Choisir moi-même : le classeur de cartes =======================
// Versions d'une carte = page « Montrer les éditions » de Cardmarket (/Cards/<carte>/Versions) : exactement la même carte
// (mêmes effets, même couleur), autres éditions / illustrations. Pokémon : regroupées par attaques (Fantyrm « Petty Grudge, Bite »).
const dkLangPath = (u, lang) => '/' + lang + '/' + String(u || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0].split('/').filter(Boolean).slice(1).join('/');
function parseCmVersions(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [];
  for (const a of doc.querySelectorAll('a.card[href*="/Products/Singles/"]')) {
    const url = (a.getAttribute('href') || '').split('?')[0];
    const im = a.querySelector('img');
    const src = (im && (im.getAttribute('data-echo') || im.getAttribute('data-src') || im.getAttribute('src'))) || '';
    const img = /^https?:/.test(src) ? src : '';
    const id = (img.match(/\/(\d+)\/\1\.\w+$/) || img.match(/\/(\d+)\.\w+$/) || [])[1] || '';
    const ps = [...a.querySelectorAll('.card-body p')];
    const availP = ps.find((p) => p.classList.contains('text-lowercase'));
    const priceP = ps.find((p) => /€|N\/A/.test(p.textContent)) || ps[ps.length - 1];
    const verP = ps.find((p) => p !== availP && p !== priceP);
    const price = dkPrice((priceP?.querySelector('b')?.textContent || priceP?.textContent || '').trim());
    out.push({
      id, url, img, name: (im?.getAttribute('alt') || '').trim(),
      expName: (a.querySelector('h3 span')?.textContent || '').trim(),
      set: (a.querySelector('.expansion-symbol')?.textContent || '').trim().toUpperCase(),
      ver: (verP?.textContent || '').replace(/\s+/g, ' ').trim(),
      avail: parseInt((availP?.textContent || '').replace(/\D/g, ''), 10) || 0,
      price: isFinite(price) ? price : Infinity,
      shiny: !!a.querySelector('.is-foil'), // cadre d'image « is-foil » = version brillante
    });
  }
  return out;
}
async function dkVersions(ref, lang) {
  const res = await request(ORIGIN + dkLangPath(ref.url, lang));
  if (res.login) throw new Error(T('tu n\'es pas connecté à Cardmarket'));
  const doc = new DOMParser().parseFromString(res.text || '', 'text/html');
  try { const inf = CMParse.productInfo(doc, ref.url); if (inf && inf.shinyIds && typeof noteShiny === 'function') noteShiny(inf.shinyIds); } catch {}
  const v = [...doc.querySelectorAll('a[href*="/Cards/"]')].map((a) => (a.getAttribute('href') || '').split('?')[0]).find((h) => /\/Versions\/?$/.test(h));
  if (!v) return null;
  const res2 = await request(ORIGIN + v);
  if (res2.login) throw new Error(T('tu n\'es pas connecté à Cardmarket'));
  const list = parseCmVersions(res2.text || '');
  return list.length ? list : null;
}
// une entrée par carte (même version de départ = même entrée, même si elle est dans 2 decks)
async function dkPrepPick(lang, progress, known) {
  const groups = new Map();
  for (const r of deckResults) for (const x of r.rows) {
    const ref = x.after;
    if (!ref || !ref.url) continue;
    const k = dkPathKey(ref.url);
    if (!groups.has(k)) groups.set(k, { key: k, ref, deck: x.before || null, rows: [], name: (ref.name || x.card.name).replace(/\s*\(V\.\d+[^)]*\)\s*$/i, ''), qty: 0, versions: null, choice: null, done: false });
    const g = groups.get(k);
    g.rows.push(x); g.qty += x.card.qty;
  }
  const items = [...groups.values()];
  Object.assign(job, { active: true, queue: [], running: new Map(), done: 0, total: items.length, failed: [], pausedUntil: 0, strikes: 0,
    challenge: null, loggedOut: false, t0: Date.now(), durations: [], nextReq: 0, gap: baseGap() * 2, workerTab: null, workerOpened: 0,
    lastErr: '', challenges: 0, probe: false, probeBusy: false, stopReason: '', pauseReason: '', kind: 'deck', cont: [], hit1015: false });
  job.appTab = await chrome.tabs.getCurrent().catch(() => null);
  const q = [...items];
  let err = '';
  const tick = setInterval(() => { if (job.loginWait) progress(T('🔑 Connecte-toi à Cardmarket dans l\'onglet ouvert : l\'import est en pause et reprend tout seul.'), job.done, items.length); else if (job.challenge) progress(T('🛡️ Captcha à valider dans l\'onglet ouvert…'), job.done, items.length); }, 1000);
  const worker = async () => {
    while (q.length && job.active && !err) {
      const g = q.shift();
      progress(TF('Recherche des versions de {c}…', { c: g.name }), job.done, items.length);
      try {
        g.versions = await dkVersions(g.ref, lang);
        // étoile ★ : la page « toutes versions » ne dit pas lesquelles sont brillantes, seule la page de chaque version le dit.
        // On les ouvre MAINTENANT (avant le classeur), et c'est mémorisé : la fois suivante, plus aucune requête.
        for (const v of (g.versions || []).filter((x) => x.id && x.url && !x.shiny && !shinyKnown(x.id)).slice(0, 12)) {
          if (!job.active || err) break;
          if (shinyKnown(v.id)) continue; // vue entre-temps (carte voisine d'une autre page)
          progress(TF('Versions brillantes de {c}…', { c: g.name }), job.done, items.length);
          const r = await request(ORIGIN + v.url);
          if (r.login) throw new Error(T('tu n\'es pas connecté à Cardmarket'));
          const inf = CMParse.productInfo(new DOMParser().parseFromString(r.text || '', 'text/html'), v.url);
          if (inf && inf.shinyIds) noteShiny(inf.shinyIds);
          if (!shinyKnown(v.id)) noteShiny({ [v.id]: false });
        }
      } catch (e) { if (/connect/i.test(e.message)) err = e.message; else if (e.message === 'stop') err = job.stopReason || T('import arrêté'); }
      job.done++;
    }
  };
  await Promise.all([worker(), worker()]);
  clearInterval(tick);
  job.active = false; job.kind = ''; job.running.clear();
  if (job.workerTab != null) { chrome.tabs.remove(job.workerTab).catch(() => {}); job.workerTab = null; }
  backToApp();
  for (const g of items) {
    let vs = g.versions && g.versions.length ? g.versions : [g.ref];
    vs = vs.map((v) => { const k = known.get(dkPathKey(v.url)); return k ? { ...k, ...v, id: k.id || v.id, en: k.en || v.en || k.name, img: v.img || k.img, num: k.num || v.num, shiny: !!(v.shiny || k.shiny) } : { ...v, en: v.en || g.ref.en || '' }; })
      .filter((v) => v.id);
    if (!vs.some((v) => dkPathKey(v.url) === g.key)) vs.push(g.ref); // la version de départ est toujours proposée
    const ok = (v) => v.avail > 0 && isFinite(v.price);
    g.sorted = vs.sort((a, b) => (ok(b) - ok(a)) || (a.price - b.price));
    g.cheapest = g.sorted.find(ok) || g.sorted[0];
    if (g.sorted.length === 1) { g.choice = g.sorted[0]; g.done = true; } // une seule version : rien à choisir
  }
  return { items, err };
}

let pickState = null;
function dkPicker(items, start, focus, only) {
  for (const g of items) { // cartes retirées ou quantités changées dans le résultat du deck
    g.rows = g.rows.filter((x) => deckResults.some((r) => r.rows.includes(x)));
    g.qty = g.rows.reduce((a, x) => a + x.card.qty, 0);
  }
  const todo = items.map((g, i) => i).filter((i) => items[i].rows.length && (items[i].sorted || []).length > 1 && (!items[i].done || start === 0));
  if (!todo.length) return dkPickFinish();
  const order = only && todo.includes(focus) ? [focus] : todo; // 🎴 sur une carte du deck : juste cette carte
  pickState = { items, order, pos: Math.max(0, order.indexOf(focus)), page: 0, hover: -1, dir: 1 };
  let el = $('dkPick');
  if (!el) {
    el = document.createElement('div');
    el.id = 'dkPick';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
    el.addEventListener('click', onPickClick);
    // seule l'image de la carte réagit (survol + clic) ; le prix et le lien en dessous non
    el.addEventListener('pointerover', (e) => { const h = e.target.closest('.pk-hit'); if (h && pickState) pickHover(+h.closest('.pk-card').dataset.pk); });
    el.addEventListener('pointerout', (e) => { const h = e.target.closest('.pk-hit'); if (h && !h.contains(e.relatedTarget)) { const c = h.closest('.pk-card'); c.style.removeProperty('--rx'); c.style.removeProperty('--ry'); if (!e.relatedTarget || !e.relatedTarget.closest('.pk-hit')) pickHover(-1); } });
    window.addEventListener('resize', () => { if (pickState && !el.hidden) { clearTimeout(el._rt); el._rt = setTimeout(() => renderPick(false), 120); } });
    document.addEventListener('keydown', (e) => {
      if (!pickState || el.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); dkPickFinish(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); pickTurn(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); pickTurn(-1); }
      else if (e.key === 'Enter' && pickState.hover >= 0) { e.preventDefault(); pickChoose(pickState.hover); }
    });
  }
  const dm = $('deckModal'); if (dm) dm.hidden = true;
  el.hidden = false;
  document.documentElement.classList.add('pk-open');
  renderPick(true);
}
// classeur à pochettes (comme un vrai classeur 9 cases) : 3 colonnes, 3 rangées si l'écran est assez haut, sinon 2 ;
// cartes de 150 à 200 px de large (jamais minuscules), le classeur ne prend pas toute la largeur de l'écran
function pickLayout(n) {
  const vw = window.innerWidth, vh = window.innerHeight;
  const two = vw >= 900;
  const gap = 14, label = 50, pocketPad = 10, pagePad = 16, bookPad = 20, spine = two ? 56 : 0;
  const maxBookW = Math.min(1360, vw * 0.88), availH = vh - 172;
  const pageH = availH - bookPad * 2 - pagePad * 2;
  const pageW = (two ? (maxBookW - bookPad * 2 - spine) / 2 : maxBookW - bookPad * 2) - pagePad * 2;
  const make = (rows, cols) => {
    const byH = Math.floor(((pageH - (rows - 1) * gap) / rows - label - pocketPad) * 63 / 88);
    const byW = Math.floor((pageW - (cols - 1) * gap) / cols) - pocketPad;
    const w = Math.min(232, byH, byW);
    return { two, w, cell: w + pocketPad, h: Math.round(w * 88 / 63) + pocketPad + label, gap, cols, rows, perPage: cols * rows, perSpread: cols * rows * (two ? 2 : 1) };
  };
  // tout sur une double page si possible (cartes les plus grandes, le moins de pochettes vides), sinon le plus de cartes par page
  const opts = [[3, 3], [2, 3], [3, 2], [2, 2], [1, 3], [1, 2]].map(([r, c]) => make(r, c)).filter((x) => x.w >= 140);
  const fit = opts.filter((x) => x.perSpread >= n).sort((a, b) => (b.w - a.w) || (a.perSpread - b.perSpread));
  let L = fit[0] || opts.sort((a, b) => b.perSpread - a.perSpread || b.w - a.w)[0] || null;
  if (!L) { L = make(1, 1); L.w = Math.max(120, L.w); L.cell = L.w + pocketPad; L.h = Math.round(L.w * 88 / 63) + pocketPad + label; }
  return { ...L, spreads: Math.ceil(n / L.perSpread) };
}
// nom sur 1 ligne : le nom de la carte se raccourcit en premier (« … »), la version (ce qui change d'une carte à l'autre) reste lisible
const pkFoil = (v) => !!(v && (v.shiny || (typeof isShinyId === 'function' && isShinyId(v.id))));
const pkName = (s, foil) => {
  const m = /^(.*?)\s*(\([^()]*\))\s*$/.exec(String(s || ''));
  const star = foil ? `<i class="pk-foil" title="${esc(T('Version brillante (foil)'))}">★</i>` : '';
  return m && m[1] ? `<span class="pk-n1">${star}${esc(m[1])}</span><span class="pk-n2">${esc(m[2])} ↗</span>` : `<span class="pk-n1">${star}${esc(s)} ↗</span>`;
};
const pkPrice = (v) => (v && isFinite(v.price) && v.avail > 0 ? euro(v.price) : T('indisponible'));
// plusieurs exemplaires : « 0,74 € (×7 +5,18 €) » = prix d'un exemplaire, puis le total pour tous
const pkPriceHtml = (v, q) => esc(pkPrice(v)) + (q > 1 && v && isFinite(v.price) && v.avail > 0 ? ` <small>(×${q} +${esc(euro(v.price * q))})</small>` : '');
function renderPick(deal) {
  const s = pickState, el = $('dkPick');
  if (!s || !el) return;
  const g = s.items[s.order[s.pos]], vs = g.sorted;
  const L = pickLayout(vs.length);
  s.L = L; s.page = Math.max(0, Math.min(s.page, L.spreads - 1)); s.hover = -1;
  const first = s.page * L.perSpread, shown = vs.slice(first, first + L.perSpread);
  const sel = g.choice ? dkPathKey(g.choice.url) : '', deckK = g.deck ? dkPathKey(g.deck.url) : '';
  const card = (v, k) => {
    const idx = first + k, na = !(v.avail > 0 && isFinite(v.price));
    const isSel = !!sel && dkPathKey(v.url) === sel;
    const sub = [v.ver, v.set || v.expName].filter(Boolean).join(' · ') || v.expName || '';
    return `<div class="pk-card${na ? ' na' : ''}${sel && dkPathKey(v.url) === sel ? ' is-sel' : ''}" data-pk="${idx}" style="--d:${deal ? k * 28 : 0}ms">
      <button class="pk-hit" aria-label="${esc([v.name, v.expName, pkFoil(v) ? T('Version brillante (foil)') : '', na ? T('indisponible') : ''].filter(Boolean).join(' — '))}" ${na ? 'aria-disabled="true"' : ''}><span class="pk-pocket"><span class="pk-sleeve">${v.img ? `<img src="${esc(v.img)}" alt="${esc(v.name)}" loading="lazy" draggable="false">` : `<span class="pk-noimg">${esc(v.name)}</span>`}</span></span></button>
      <span class="pk-lbl"><b class="pk-price" data-p="${esc(pkPriceHtml(v, g.qty))}"${isSel ? ' data-sel="1"' : ''}>${isSel ? '<span class="pk-ok">✓</span> ' : ''}${pkPriceHtml(v, g.qty)}</b><a class="pk-nm" href="${esc(ORIGIN + v.url)}" target="_blank" rel="noopener">${pkName(v.name || sub, pkFoil(v))}</a></span>
    </div>`;
  };
  const slots = (n) => '<span class="pk-slot"><span class="pk-pocket"></span></span>'.repeat(Math.max(0, n));
  const pageHtml = (list, off) => `<div class="pk-page">${list.map((v, k) => card(v, k + off)).join('')}${slots(L.perPage - list.length)}</div>`;
  const left = shown.slice(0, L.perPage), right = shown.slice(L.perPage);
  const n = s.order.length, doneN = s.items.filter((x) => x.done).length;
  el.innerHTML = `<div class="pk-top">
      <div class="pk-title"><span class="pk-kicker">${esc(TF('Choisis ta version · carte {a} sur {b}', { a: s.pos + 1, b: n }))}</span>
        <h2>${esc(g.name)}${g.qty > 1 ? ` <em>×${g.qty}</em>` : ''}</h2>
        <span class="pk-cmp" id="pkCmp">${esc(TF('{n} versions · survole une carte pour comparer', { n: vs.length }))}</span></div>
      <div class="pk-actions">
        <button data-pkprev ${s.pos ? '' : 'disabled'}>← ${esc(T('Carte précédente'))}</button>
        <button data-pkcheap>★ ${esc(T('La moins chère'))}</button>
        <button data-pkrest title="${esc(T('Prendre la version la moins chère pour toutes les cartes qui restent'))}">${esc(T('Le reste au moins cher'))}</button>
        <button data-pkclose class="x" title="${esc(T('Terminer (les cartes pas choisies gardent la version proposée)'))}">✕</button>
      </div>
      <div class="pk-prog" title="${esc(TF('{a} / {b} cartes choisies', { a: doneN, b: s.items.length }))}">${s.order.map((ix, k) => `<i class="${s.items[ix].done ? 'done' : ''}${k === s.pos ? ' cur' : ''}" data-pkgo="${k}" title="${esc(s.items[ix].name)}"></i>`).join('')}</div></div>
    <div class="pk-book ${L.two ? 'two' : 'one'}${L.spreads > 1 ? ' paged' : ''} ${deal ? (s.dir > 0 ? 'turn-next' : 'turn-prev') : ''}" style="--w:${L.cell}px;--cw:${L.w}px;--h:${L.h}px;--cols:${L.cols};--gap:${L.gap}px">
      ${L.spreads > 1 ? `<button class="pk-nav prev" data-pkpage="-1" ${s.page ? '' : 'disabled'} title="${esc(T('Page précédente'))}">‹</button>` : ''}
      ${pageHtml(left, 0)}
      ${L.two ? `<div class="pk-spine"><i></i><i></i><i></i><b class="pk-fold tl"></b><b class="pk-fold tr"></b><b class="pk-fold bl"></b><b class="pk-fold br"></b></div>${pageHtml(right, L.perPage)}` : ''}
      ${L.spreads > 1 ? `<button class="pk-nav next" data-pkpage="1" ${s.page < L.spreads - 1 ? '' : 'disabled'} title="${esc(T('Page suivante'))}">›</button>` : ''}
    </div>
    <div class="pk-foot">${L.spreads > 1 ? `<span class="pk-pages">${esc(TF('Pages {a} / {b}', { a: s.page + 1, b: L.spreads }))}</span>` : ''}
      <span>${esc(T('De la moins chère (en haut à gauche) à la plus chère · clic = choisir · ← → tourner les pages · Échap = terminer'))}</span></div>`;
}
function pickHover(idx) {
  const s = pickState, el = $('dkPick');
  if (!s || !el) return;
  const g = s.items[s.order[s.pos]], base = idx >= 0 ? g.sorted[idx] : null;
  const okB = base && base.avail > 0 && isFinite(base.price);
  s.hover = okB ? idx : -1;
  el.classList.toggle('hovering', !!okB);
  const cmp = $('pkCmp');
  if (cmp) cmp.textContent = okB ? (g.qty > 1 ? TF('Avec cette carte : {p} × {q} = {t}', { p: euro(base.price), q: g.qty, t: euro(base.price * g.qty) }) : TF('Avec cette carte : {p}', { p: euro(base.price) })) + (base.expName ? ' · ' + base.expName : '')
    : TF('{n} versions · survole une carte pour comparer', { n: g.sorted.length });
  for (const c of el.querySelectorAll('.pk-card')) {
    const v = g.sorted[+c.dataset.pk], d = c.querySelector('.pk-price');
    if (!d) continue;
    if (!okB || !(v.avail > 0 && isFinite(v.price))) { d.innerHTML = (d.dataset.sel ? '<span class="pk-ok">✓</span> ' : '') + d.dataset.p; d.className = 'pk-price'; continue; }
    const diff = Math.round((v.price - base.price) * 100) / 100;
    if (+c.dataset.pk === idx || Math.abs(diff) < 0.005) { d.textContent = euro(0); d.className = 'pk-price zero'; continue; }
    const tot = g.qty > 1 ? ` <small>(×${g.qty} ${diff > 0 ? '+' : '−'}${esc(euro(Math.abs(diff * g.qty)))})</small>` : '';
    d.innerHTML = `${diff > 0 ? '+' : '−'}${esc(euro(Math.abs(diff)))}${tot}`;
    d.className = 'pk-price ' + (diff > 0 ? 'up' : 'down');
  }
}
function pickTurn(d) {
  const s = pickState;
  if (!s || !s.L || s.L.spreads < 2) return;
  const p = Math.max(0, Math.min(s.L.spreads - 1, s.page + d));
  if (p === s.page) return;
  s.page = p; s.dir = d;
  renderPick(true);
}
function pickChoose(idx) {
  const s = pickState, el = $('dkPick');
  const g = s.items[s.order[s.pos]], v = g.sorted[idx];
  if (!v || !(v.avail > 0 && isFinite(v.price))) return;
  g.choice = v; g.done = true;
  const c = el.querySelector(`.pk-card[data-pk="${idx}"]`);
  if (c) c.classList.add('picked');
  el.classList.remove('hovering');
  setTimeout(() => pickNext(1), 430);
}
function pickNext(d) {
  const s = pickState;
  s.pos += d; s.page = 0; s.dir = d;
  if (s.pos >= s.order.length) return dkPickFinish();
  if (s.pos < 0) s.pos = 0;
  renderPick(true);
}
function onPickClick(e) {
  const s = pickState;
  if (!s) return;
  const h = e.target.closest('.pk-hit');
  if (h) return pickChoose(+h.closest('.pk-card').dataset.pk);
  const pg = e.target.closest('[data-pkpage]');
  if (pg) return pickTurn(+pg.dataset.pkpage);
  if (e.target.closest('[data-pkprev]')) return pickNext(-1);
  const go = e.target.closest('[data-pkgo]');
  if (go) { const k = +go.dataset.pkgo; if (k !== s.pos) { s.dir = k > s.pos ? 1 : -1; s.pos = k; s.page = 0; renderPick(true); } return; }
  if (e.target.closest('[data-pkcheap]')) { const g = s.items[s.order[s.pos]]; return pickChoose(g.sorted.indexOf(g.cheapest)); }
  if (e.target.closest('[data-pkrest]')) { for (const i of s.order.slice(s.pos)) { const g = s.items[i]; if (!g.done) { g.choice = g.cheapest; g.done = true; } } return dkPickFinish(); }
  if (e.target.closest('[data-pkclose]')) return dkPickFinish();
}
// fin : chaque carte du deck prend la version choisie (sinon celle proposée au départ)
function dkPickFinish() {
  for (const g of deckPickItems) {
    const v = g.choice || g.ref;
    for (const x of g.rows) { x.after = v; x.before = null; x.approx = false; x.keep = false; }
  }
  for (const r of deckResults) r.mode = 'pick';
  pickState = null;
  const el = $('dkPick'); if (el) { el.hidden = true; el.innerHTML = ''; el.classList.remove('hovering'); }
  document.documentElement.classList.remove('pk-open');
  showDeckResult();
}

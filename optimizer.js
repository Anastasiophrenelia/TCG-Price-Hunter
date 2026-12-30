/*!
 * TCG Price Hunter — © 2026 Anastasiophrenelia. Tous droits réservés.
 * https://github.com/Anastasiophrenelia/TCG-Price-Hunter
 * Toute copie, modification ou redistribution sans autorisation écrite de l'auteur est interdite (voir LICENSE).
 */
// ===== TCG Price Hunter — calcul du panier le moins cher (cartes + frais de port) =====
// Utilisable dans la page (window.Optimizer) et dans Node (tests).
(function (root) {
  const DEFAULTS = {
    cardW: 4,             // poids d'une carte (g) — seulement si les tarifs officiels ne sont pas dispo
    packW: 4,             // emballage (g)
    letterMaxW: 20,       // lettre : 20 g max
    letterPrice: 1.97,    // Lettre
    letterMaxValue: 25,   // valeur max d'une lettre simple (€), 0 = pas de limite
    trackedLetterPrice: 2.67, // Lettre suivie (Tracked Letter)
    parcelMaxW: 250,      // colis : 250 g max
    parcelPrice: 6.49,    // Colis suivi (Tracked Parcel)
    franceOnly: true,     // seulement des vendeurs qui expédient depuis la France
    alwaysTracked: false, // true = tu veux toujours une lettre suivie (les vendeurs "suivi obligatoire" ne sont plus pénalisés)
  };

  // poids d'un envoi selon le nombre de cartes (barème Cardmarket : lettre 20 g = 4 cartes, 50 g = 17, 100 g = 40)
  function weightFor(n) {
    n -= 1e-6; // (poids à virgule additionnés)
    if (n <= 4) return 20;
    if (n <= 17) return 50;
    if (n <= 40) return 100;
    return Math.ceil(n * 2.5) + 30;
  }

  // « Nombre » d'une commande = unités de poids (1 par carte, un peu plus pour une carte vue plus lourde dans
  // ton panier Cardmarket : line.heavy = son poids, ex. 1,25)
  // + HI par exemplaire au prix du réglage « envoi suivi dès qu'une carte vaut X € » (la commande doit alors partir en suivi).
  // Tout s'additionne, donc le reste du calcul ne change pas.
  const HI = 1000;
  const unitCode = (price, heavy, S, sealed) => (sealed ? 0 : +heavy > 1 ? +heavy : 1) + (+S.trackFrom > 0 && price >= +S.trackFrom - 0.001 ? HI : 0);

  // table = modes d'envoi officiels Cardmarket pour (pays du vendeur -> ton pays) :
  // [{name, tracked, maxValue, maxWeight, price, virtual}]
  // fix = port affiché par le vendeur sur l'offre (produits scellés : boosters, decks, boîtes…) : ce n'est pas une carte,
  // Cardmarket donne directement le prix de l'envoi -> on le prend tel quel (au moins ce prix si la commande a aussi des cartes)
  // Ce port affiché est l'envoi le moins cher pour ce produit (souvent un colis NON suivi, limité en valeur). Si la commande
  // doit partir en suivi (valeur trop haute — articles + port —, vendeur « suivi obligatoire », ou « toujours suivi »),
  // on prend l'envoi suivi officiel le moins cher d'un poids au moins égal (ex. Päckchen M 11,49 € -> DHL Paket 15,49 €).
  function fixedShip(fix, value, tracked, table) {
    const t0 = { cost: fix, name: 'Port du vendeur', fixed: true };
    if (!table || !table.length) return t0;
    const m = table.filter((x) => !x.virtual && Math.abs(x.price - fix) < 0.006).sort((a, b) => a.maxWeight - b.maxWeight)[0];
    if (m) { t0.tracked = m.tracked; t0.letter = m.letter; t0.method = m.name; }
    if (!m || m.tracked) return t0;
    const need = tracked || value + fix > m.maxValue;
    if (!need) return t0;
    const t = table.filter((x) => !x.virtual && x.tracked && x.maxWeight >= m.maxWeight && value <= x.maxValue).sort((a, b) => a.price - b.price)[0];
    return t && t.price > fix ? { cost: t.price, name: t.name, tracked: true, letter: t.letter } : t0;
  }

  // ===== Trustee Service de Cardmarket (frais payés par l'acheteur, par commande) =====
  // Règle officielle (FAQ Cardmarket « Why do I have to pay a Trustee service fee? ») :
  //  - seulement les commandes qui passent par le Trustee Service = les envois suivis ;
  //  - 1 % de la valeur des articles si l'assurance de l'envoi est inférieure à la valeur (lettre seulement suivie, sans assurance) ;
  //  - 0 % si la valeur dépasse 100 €, que l'envoi est assuré et que le vendeur est professionnel ;
  //  - sinon 0,5 % de la valeur des articles.
  // Arrondi au centime supérieur, commande par commande (vérifié : 24,49 € -> 0,13 € ; 115 € -> 0,58 €).
  const INSURED_RE = /recommand|registered|einschreib|certificad|raccomandat|aangetekend|polecon|\br[123]\b|insured|assur|versichert|wert|value|valeur|declar/i;
  function trustee(value, sh, pro) {
    if (!(value > 0) || !sh || !(sh.cost > 0)) return 0;
    const tracked = sh.tracked != null ? !!sh.tracked : value > 25; // port du vendeur sans méthode connue : suivi obligatoire au-delà de 25 €
    if (!tracked) return 0;
    const name = sh.method || sh.name || '';
    const noIns = !!sh.letter && !INSURED_RE.test(name); // lettre suivie sans assurance
    if (!noIns && pro && value > 100) return 0;
    return Math.ceil(Math.round(value * (noIns ? 0.01 : 0.005) * 1e6) / 1e4) / 100;
  }
  function shipping(n, value, tracked, S, table, fix) {
    fix = +fix || 0;
    if (n >= HI) { tracked = true; n %= HI; }
    value = Math.round(value * 100) / 100; // 25.000000000000004 € (addition de prix) reste une commande de 25 €
    if (fix > 0) {
      const f = fixedShip(fix, value, tracked || !!S.alwaysTracked, table);
      if (n <= 0) return f;
      const b = shipping(n, value, tracked, S, table);
      return b.cost >= f.cost ? b : f;
    }
    if (n <= 0) return { cost: 0, name: '' };
    tracked = tracked || !!S.alwaysTracked;
    if (table && table.length) {
      const w = weightFor(n);
      const ok = table.filter((m) => !m.virtual && m.maxWeight >= w && value <= m.maxValue && (!tracked || m.tracked));
      if (ok.length) {
        const b = ok.reduce((a, c) => (c.price < a.price ? c : a));
        return { cost: b.price, name: b.name, tracked: b.tracked, letter: b.letter };
      }
      // trop lourd / trop cher pour un seul envoi : plusieurs envois du plus gros mode possible
      const cand = table.filter((m) => !m.virtual && (!tracked || m.tracked));
      if (cand.length) {
        const big = cand.reduce((a, c) => (c.maxWeight > a.maxWeight || (c.maxWeight === a.maxWeight && c.price < a.price) ? c : a));
        const k = Math.max(Math.ceil(w / big.maxWeight), isFinite(big.maxValue) ? Math.ceil(value / big.maxValue) : 1);
        return { cost: k * big.price, name: `${k} × ${big.name}`, tracked: big.tracked, letter: big.letter, method: big.name };
      }
      return { cost: 999, name: "pas d'envoi possible" };
    }
    const w = S.packW + n * S.cardW;
    if (w <= S.letterMaxW) {
      if (!tracked && (!S.letterMaxValue || value <= S.letterMaxValue)) return { cost: S.letterPrice, name: 'Lettre', tracked: false, letter: true };
      return { cost: S.trackedLetterPrice, name: 'Lettre suivie', tracked: true, letter: true };
    }
    const k = Math.ceil(w / S.parcelMaxW);
    return { cost: k * S.parcelPrice, name: k > 1 ? `${k} colis suivis` : 'Colis suivi', tracked: true, letter: false, method: 'Colis suivi' };
  }

  // douane / TVA à l'import (estimation) quand le vendeur est hors de ta zone douanière
  // rule = { rate, limit, flat, over } : TVA sur (cartes + port) + droit fixe si ≤ limit, sinon frais de dédouanement
  function customs(value, ship, rule) {
    if (!rule || value <= 0) return 0;
    const base = value + ship;
    return Math.round((base * rule.rate + (base <= rule.limit ? rule.flat : rule.over)) * 100) / 100;
  }

  const maxLetterCards = (S) => Math.max(0, Math.floor((S.letterMaxW - S.packW) / S.cardW));

  // lines: [{id, name, qty, offers:[{seller,price,qty,cond,lang,country,tracked}]}]
  // Une « option » pour une carte = une façon de l'acheter : chez UN vendeur, ou répartie chez 2-3 vendeurs
  // (ex. 4 chez A + 3 chez B). Toutes les options sont dans le même calcul : le meilleur panier choisit parmi tout.
  // option = { seller (1er vendeur), sellers:[…], parts:[{seller, units, cost, picked}], cost, units, enough, picked }
  // port affiché du vendeur (produits scellés) : fx = le plus cher (ces exemplaires ne comptent pas dans le poids)
  const fxOf = (picked) => picked.reduce((m, o) => Math.max(m, +o.ship || 0), 0);
  const wnOf = (picked) => picked.reduce((t, o) => t + (o.take || 1) * (o._n != null ? o._n : +o.ship > 0 ? 0 : 1), 0); // unités (poids + suivi voulu)
  const mkOpt = (parts, qty) => {
    parts.forEach((p) => { p.fx = fxOf(p.picked); p.wn = wnOf(p.picked); });
    const cost = parts.reduce((t, p) => t + p.cost, 0), units = parts.reduce((t, p) => t + p.units, 0);
    return { seller: parts[0].seller, sellers: parts.map((p) => p.seller), parts, cost, units, enough: units >= qty, picked: parts.flatMap((p) => p.picked), multi: parts.length > 1 };
  };
  // les exemplaires les moins chers parmi plusieurs vendeurs, en utilisant chacun d'eux au moins une fois
  function comboOpt(copiesBySeller, sellers, qty) {
    const pool = [];
    sellers.forEach((s) => copiesBySeller.get(s).forEach((c) => pool.push(c)));
    pool.sort((x, y) => x.price - y.price);
    const take = new Map(sellers.map((s) => [s, []]));
    // d'abord 1 exemplaire (le moins cher) de chaque vendeur, puis les moins chers du reste
    sellers.forEach((s) => take.get(s).push(copiesBySeller.get(s)[0]));
    let n = sellers.length;
    if (n > qty) return null;
    const used = new Set(sellers.map((s) => copiesBySeller.get(s)[0]));
    for (const c of pool) { if (n >= qty) break; if (used.has(c)) continue; take.get(c.seller).push(c); used.add(c); n++; }
    if (n < qty) return null;
    const parts = sellers.map((s) => {
      const cs = take.get(s), byOffer = new Map();
      cs.forEach((c) => { const k = c.o; byOffer.set(k, (byOffer.get(k) || 0) + 1); });
      const picked = [...byOffer].map(([o, t]) => ({ ...o, take: t }));
      return { seller: s, units: cs.length, cost: cs.reduce((t, c) => t + c.price, 0), picked };
    });
    return mkOpt(parts, qty);
  }
  // toutes les façons de répartir `qty` exemplaires entre ces vendeurs (au moins 1 chacun, les moins chers de chacun) :
  // 4 chez A + 1 chez B n'a pas le même port que 3 + 2 (palier de poids, lettre / suivi) -> le calcul choisit
  function comboSplits(copiesBySeller, sellers, qty) {
    const caps = sellers.map((s) => copiesBySeller.get(s).length), out = [], cur = [];
    const rec = (i, left) => {
      if (out.length >= 24) return;
      if (i === sellers.length - 1) {
        if (left < 1 || left > caps[i]) return;
        cur[i] = left;
        out.push(mkOpt(sellers.map((s, j) => {
          const cs = copiesBySeller.get(s).slice(0, cur[j]), byOffer = new Map();
          cs.forEach((c) => byOffer.set(c.o, (byOffer.get(c.o) || 0) + 1));
          return { seller: s, units: cs.length, cost: cs.reduce((t, c) => t + c.price, 0), picked: [...byOffer].map(([o, t]) => ({ ...o, take: t })) };
        }), qty));
        return;
      }
      for (let a = Math.min(caps[i], left - (sellers.length - 1 - i)); a >= 1; a--) { cur[i] = a; rec(i + 1, left - a); }
    };
    rec(0, qty);
    return out;
  }

  function buildProblem(lines, S) {
    const sellerTracked = new Map();
    const sellerPro = new Map(); // vendeur professionnel (pas de Trustee au-delà de 100 € en envoi assuré)
    const sellerTable = new Map(); // vendeur -> tarifs officiels de son pays vers le tien (ou null)
    const sellerCustoms = new Map(); // vendeur -> règle de douane (ou null si même zone douanière)
    // vendeurs qui ont le plus de cartes de ta liste (probablement dans le panier) : on les essaie en priorité dans les répartitions
    const cover = new Map();
    lines.forEach((l) => new Set((l.offers || []).map((o) => o.seller)).forEach((s) => cover.set(s, (cover.get(s) || 0) + 1)));
    const topCover = [...cover].sort((x, y) => y[1] - x[1]).slice(0, 8).map((e) => e[0]);
    const L = lines.map((line) => {
      const offers = (line.offers || []).filter((o) => o.price != null && o.qty > 0).map((o) => ({ ...o, _n: unitCode(o.price, line.heavy, S, +o.ship > 0) }));
      const bySeller = new Map();
      for (const o of offers) {
        const k = o.seller;
        if (!bySeller.has(k)) bySeller.set(k, []);
        bySeller.get(k).push(o);
        if (o.tracked) sellerTracked.set(k, true);
        if (o.pro) sellerPro.set(k, true);
        if (!sellerTable.has(k)) sellerTable.set(k, S.shipTableFor ? S.shipTableFor(o.country) : null);
        if (!sellerCustoms.has(k)) sellerCustoms.set(k, S.customsFor ? S.customsFor(o.country) : null);
      }
      // exemplaires de chaque vendeur (au plus la quantité voulue), du moins cher au plus cher
      const copies = new Map();
      for (const [seller, list] of bySeller) {
        list.sort((a, b) => a.price - b.price);
        const cs = [];
        for (const o of list) for (let k = 0; k < o.qty && cs.length < line.qty; k++) cs.push({ seller, price: o.price, o });
        copies.set(seller, cs);
      }
      const singles = [];
      for (const [seller, cs] of copies) {
        const byOffer = new Map(); cs.forEach((c) => byOffer.set(c.o, (byOffer.get(c.o) || 0) + 1));
        singles.push(mkOpt([{ seller, units: cs.length, cost: cs.reduce((t, c) => t + c.price, 0), picked: [...byOffer].map(([o, t]) => ({ ...o, take: t })) }], line.qty));
      }
      const full = singles.filter((o) => o.enough).sort((a, b) => a.cost - b.cost);
      // répartitions chez 2 (ou 3 si personne n'en a assez) vendeurs, parmi les moins chers + ceux qui ont beaucoup de tes cartes
      let combos = [];
      if (line.qty >= 2 && copies.size >= 2) {
        const short = !full.length;
        const unit = (s) => copies.get(s)[0].price;
        const cheap = [...copies.keys()].sort((x, y) => unit(x) - unit(y)).slice(0, short ? 12 : 8);
        const cand = [...new Set([...cheap, ...topCover.filter((s) => copies.has(s))])];
        const seen = new Set();
        const add = (ss) => { const k = ss.slice().sort().join('|'); if (seen.has(k)) return; seen.add(k); const o = comboOpt(copies, ss, line.qty); if (o) combos.push(o); };
        for (let x = 0; x < cand.length; x++) for (let y = x + 1; y < cand.length; y++) add([cand[x], cand[y]]);
        if (short) for (let x = 0; x < cand.length; x++) for (let y = x + 1; y < cand.length; y++) for (let z = y + 1; z < cand.length; z++) add([cand[x], cand[y], cand[z]]);
        // une répartition plus chère (en cartes) que la meilleure option chez un seul vendeur + 2 envois ne peut pas gagner
        const bestSingle = full.length ? full[0].cost : Infinity;
        combos = combos.filter((o) => o.cost < bestSingle + 12).sort((p, q) => p.cost - q.cost).slice(0, 60);
      }
      // répartitions imposées (le panier précédent, celui du Shopping Wizard) : toujours proposées, même si les
      // vendeurs « candidats » ont changé avec les nouvelles offres -> le calcul peut toujours retrouver ce panier
      const must = S.mustSets && S.mustSets[line.id];
      if (must && copies.size) {
        const have = new Set(full.concat(combos).map((o) => o.sellers.slice().sort().join('|')));
        for (const ss0 of must) {
          const ss = [...new Set(ss0)].filter((x) => copies.has(x));
          if (ss.length !== new Set(ss0).size) continue;
          const k = ss.slice().sort().join('|');
          if (!ss.length || have.has(k)) continue;
          const o = ss.length === 1 ? singles.find((x) => x.seller === ss[0] && x.enough) : comboOpt(copies, ss, line.qty);
          if (o) { combos.push(o); have.add(k); }
        }
      }
      const options = full.concat(combos).sort((a, b) => a.cost - b.cost);
      // vraiment pas assez d'exemplaires, même en répartissant : on prend tout ce qui existe (le plus d'exemplaires)
      let fallback = null;
      if (!options.length && copies.size) {
        const all = [...copies.keys()].sort((x, y) => copies.get(y).length - copies.get(x).length);
        const o = all.length > 1 ? comboOpt(copies, all.slice(0, 3), Math.min(line.qty, all.slice(0, 3).reduce((t, s) => t + copies.get(s).length, 0))) : null;
        fallback = o && o.units > (singles.sort((p, q) => q.units - p.units)[0]?.units || 0) ? { ...o, enough: false } : singles.sort((p, q) => q.units - p.units || p.cost - q.cost)[0] || null;
      }
      return { ...line, options, fallback, nOffers: offers.length, copies };
    });
    return { L, sellerTracked, sellerPro, sellerTable, sellerCustoms };
  }

  // plus gros port affiché parmi les produits scellés d'une commande (fm : prix -> nombre de lignes), avec des changements en plus
  const fxMax = (fm, delta) => {
    let m = 0;
    if (fm) for (const [k, c] of fm) if (c + (delta && delta.get(k) || 0) > 0 && k > m) m = k;
    if (delta) for (const [k, c] of delta) if (c > 0 && !(fm && fm.has(k)) && k > m) m = k;
    return m;
  };
  function makeState(P, S) {
    const agg = new Map(); // seller -> {n (cartes), value, fm (ports affichés)}
    const add = (seller, wn, cost, sign, fx) => {
      const a = agg.get(seller) || { n: 0, value: 0, fm: null };
      a.n += sign * wn; a.value += sign * cost;
      if (fx > 0) { a.fm = a.fm || new Map(); const c = (a.fm.get(fx) || 0) + sign; if (c > 0) a.fm.set(fx, c); else a.fm.delete(fx); if (!a.fm.size) a.fm = null; }
      if (a.n <= 0 && !a.fm) agg.delete(seller); else agg.set(seller, a);
    };
    const addOpt = (o, sign) => o.parts.forEach((p) => add(p.seller, p.wn, p.cost, sign, p.fx));
    const send = (seller, n, value, fx) => shipping(n, value, !!P.sellerTracked.get(seller), S, P.sellerTable.get(seller), fx);
    // coût d'une commande en plus des cartes = port + douane éventuelle + Trustee Service
    const ship = (seller, n, value, fx) => { if (n <= 0 && !(fx > 0)) return 0; const sh = send(seller, n, value, fx); return sh.cost + customs(value, sh.cost, P.sellerCustoms.get(seller)) + trustee(value, sh, P.sellerPro.get(seller)); };
    const shipOf = (seller) => { const a = agg.get(seller); return a ? ship(seller, a.n, a.value, fxMax(a.fm)) : 0; };
    const split = (seller) => { const a = agg.get(seller); if (!a) return { ship: 0, duty: 0, trust: 0 }; const sh = send(seller, a.n, a.value, fxMax(a.fm)); return { ship: sh.cost, duty: customs(a.value, sh.cost, P.sellerCustoms.get(seller)), trust: trustee(a.value, sh, P.sellerPro.get(seller)) }; };
    return { agg, add, addOpt, ship, shipOf, split };
  }

  function evaluate(P, assign, S) {
    const st = makeState(P, S);
    let items = 0;
    P.L.forEach((l, i) => { const o = assign[i]; if (!o) return; items += o.cost; st.addOpt(o, 1); });
    let ship = 0, duty = 0, trust = 0;
    for (const s of st.agg.keys()) { const x = st.split(s); ship += x.ship; duty += x.duty; trust += x.trust; }
    return { items, ship, duty, trust, total: items + ship + duty + trust };
  }

  // Recherche locale : changer l'option d'une carte (vendeur ou répartition), fermer une commande, regrouper, échanger
  function improve(P, assign, S, swaps) {
    const st = makeState(P, S);
    P.L.forEach((l, i) => { const o = assign[i]; if (o) st.addOpt(o, 1); });
    const movable = P.L.map((l) => l.options.length > 1);
    // différence de coût total si la carte i passe de son option actuelle à « to » (port de tous les vendeurs touchés)
    const moveDelta = (i, to) => {
      const from = assign[i];
      if (from === to) return 0;
      const ch = new Map();
      const upd = (p, sg) => {
        const c = ch.get(p.seller) || { n: 0, v: 0, fd: null };
        c.n += sg * p.wn; c.v += sg * p.cost;
        if (p.fx > 0) { c.fd = c.fd || new Map(); c.fd.set(p.fx, (c.fd.get(p.fx) || 0) + sg); }
        ch.set(p.seller, c);
      };
      from.parts.forEach((p) => upd(p, -1));
      to.parts.forEach((p) => upd(p, 1));
      let d = to.cost - from.cost;
      for (const [s, c] of ch) {
        if (!c.n && Math.abs(c.v) < 1e-9 && !c.fd) continue;
        const a = st.agg.get(s) || { n: 0, value: 0, fm: null };
        const before = st.ship(s, a.n, a.value, fxMax(a.fm));
        d += st.ship(s, a.n + c.n, a.value + c.v, fxMax(a.fm, c.fd)) - before;
      }
      return d;
    };
    const apply = (i, to) => { st.addOpt(assign[i], -1); st.addOpt(to, 1); assign[i] = to; };
    const t0 = Date.now();

    for (let iter = 0, improved = true; improved && iter < 60 && Date.now() - t0 < 2500; iter++) {
      improved = false;
      // 1) changer l'option d'une carte (autre vendeur, ou répartie entre plusieurs)
      P.L.forEach((l, i) => {
        if (!movable[i] || !assign[i]) return;
        let best = null, bestD = -1e-9;
        for (const opt of l.options) {
          if (opt === assign[i]) continue;
          const d = moveDelta(i, opt);
          if (d < bestD) { bestD = d; best = opt; }
        }
        if (best) { apply(i, best); improved = true; }
      });
      // 2) fermer une commande : répartir ses cartes chez les autres
      for (const seller of [...st.agg.keys()]) {
        if (!st.agg.has(seller)) continue;
        const idx = P.L.map((l, i) => i).filter((i) => assign[i] && assign[i].sellers.includes(seller));
        if (!idx.length || idx.some((i) => !movable[i])) continue;
        const saved = idx.map((i) => assign[i]);
        let delta = 0, ok = true;
        for (const i of idx) {
          let best = null, bestD = Infinity;
          for (const opt of P.L[i].options) {
            if (opt.sellers.includes(seller)) continue;
            const d = moveDelta(i, opt);
            if (d < bestD) { bestD = d; best = opt; }
          }
          if (!best) { ok = false; break; }
          delta += bestD; apply(i, best);
        }
        if (ok && delta < -1e-9) improved = true;
        else idx.forEach((i, k) => { if (assign[i] !== saved[k]) apply(i, saved[k]); });
      }
      // 2b) regrouper toute une commande chez UN autre vendeur du panier (tout ou rien)
      if (!improved) {
        const sellers = [...st.agg.keys()];
        for (const sa of sellers) {
          if (!st.agg.has(sa)) continue;
          const idx = P.L.map((l, i) => i).filter((i) => assign[i] && assign[i].sellers.includes(sa));
          if (!idx.length || idx.some((i) => !movable[i])) continue;
          for (const sb of sellers) {
            if (sb === sa || !st.agg.has(sb)) continue;
            const opts = idx.map((i) => P.L[i].options.find((o) => !o.multi && o.seller === sb));
            if (opts.some((o) => !o)) continue;
            const touched = new Set([sa, sb]); idx.forEach((i) => assign[i].sellers.forEach((s) => touched.add(s)));
            const cost = () => [...touched].reduce((t, s) => t + st.shipOf(s), 0) + idx.reduce((t, i) => t + assign[i].cost, 0);
            const saved = idx.map((i) => assign[i]);
            const before = cost();
            idx.forEach((i, k) => apply(i, opts[k]));
            if (cost() < before - 1e-9) { improved = true; break; }
            idx.forEach((i, k) => apply(i, saved[k]));
          }
        }
      }
      // 3) échanges : la carte i part chez le vendeur de j et j part chez celui de i (utile quand les lettres sont pleines)
      if (!improved && swaps) {
        const ts = Date.now();
        const act = P.L.map((l, i) => i).filter((i) => movable[i] && assign[i] && !assign[i].multi);
        outer: for (let x = 0; x < act.length; x++) {
          const i = act[x], si = assign[i].seller;
          for (let y = x + 1; y < act.length; y++) {
            if (Date.now() - ts > 400) break outer;
            const j = act[y], sj = assign[j].seller;
            if (si === sj) continue;
            const oi = P.L[i].options.find((o) => !o.multi && o.seller === sj), oj = P.L[j].options.find((o) => !o.multi && o.seller === si);
            if (!oi || !oj) continue;
            const before = st.shipOf(si) + st.shipOf(sj) + assign[i].cost + assign[j].cost;
            const fi = assign[i], fj = assign[j];
            apply(i, oi); apply(j, oj);
            const after = st.shipOf(si) + st.shipOf(sj) + oi.cost + oj.cost;
            if (after < before - 1e-9) { improved = true; break outer; }
            apply(j, fj); apply(i, fi);
          }
        }
      }
    }
    return assign;
  }

  function polish(P, assign, S) {
    const st = makeState(P, S);
    P.L.forEach((l, i) => { if (assign[i]) st.addOpt(assign[i], 1); });
    const delta = (from, to) => {
      const touched = [...new Set(from.sellers.concat(to.sellers))];
      const before = touched.reduce((t, x) => t + st.shipOf(x), 0);
      st.addOpt(from, -1); st.addOpt(to, 1);
      const after = touched.reduce((t, x) => t + st.shipOf(x), 0);
      st.addOpt(to, -1); st.addOpt(from, 1);
      return to.cost - from.cost + after - before;
    };
    const ok = (i) => { const l = P.L[i], c = assign[i]; return c && c.enough && l.copies && l.copies.size; };
    // toutes les façons d'acheter la carte i chez 1 à 3 vendeurs déjà dans le panier, avec leur effet sur le total
    const moves = (i) => {
      const l = P.L[i], cur = assign[i], out = [];
      const cand = [...l.copies.keys()].filter((s) => st.agg.has(s)).sort((x, y) => l.copies.get(x)[0].price - l.copies.get(y)[0].price).slice(0, 8);
      const tryAll = (ss) => { for (const o of comboSplits(l.copies, ss, l.qty)) out.push({ o, d: delta(cur, o) }); };
      for (let x = 0; x < cand.length; x++) {
        tryAll([cand[x]]);
        for (let y = x + 1; y < cand.length; y++) {
          tryAll([cand[x], cand[y]]);
          for (let z = y + 1; z < cand.length && l.qty >= 3; z++) tryAll([cand[x], cand[y], cand[z]]);
        }
      }
      return out;
    };
    const apply = (i, o) => { st.addOpt(assign[i], -1); st.addOpt(o, 1); assign[i] = o; };
    const t0 = Date.now(), late = () => Date.now() - t0 > 1500;
    for (let round = 0; round < 6 && !late(); round++) {
      let changed = false;
      // 1 carte à la fois
      for (let i = 0; i < P.L.length && !late(); i++) {
        if (!ok(i)) continue;
        let b = null; for (const m of moves(i)) if (m.d < -0.004 && (!b || m.d < b.d)) b = m;
        if (b) { apply(i, b.o); changed = true; }
      }
      if (changed) continue;
      // 2 cartes ensemble (chacune seule ne gagne rien, mais ensemble elles passent un palier de port)
      for (let i = 0; i < P.L.length && !changed && !late(); i++) {
        if (!ok(i)) continue;
        const first = moves(i).filter((m) => m.d < 1.5).sort((p, q) => p.d - q.d).slice(0, 6);
        for (const m of first) {
          const old = assign[i]; apply(i, m.o);
          let b = null;
          for (let j = 0; j < P.L.length && !late(); j++) {
            if (j === i || !ok(j) || !assign[j].sellers.some((x) => m.o.sellers.includes(x) || old.sellers.includes(x))) continue;
            for (const n of moves(j)) if (m.d + n.d < -0.004 && (!b || n.d < b.n.d)) b = { j, n };
          }
          if (b) { apply(b.j, b.n.o); changed = true; break; }
          apply(i, old);
        }
      }
      if (changed) continue;
      // fermer une petite commande : ses cartes partent chez les autres vendeurs du panier, puis on réajuste
      const total = () => evaluate(P, assign, S).total;
      const before = total();
      const sellers = [...st.agg.keys()].sort((x, y) => st.agg.get(x).value - st.agg.get(y).value).slice(0, 8);
      for (const s0 of sellers) {
        if (late()) break;
        const snap = assign.slice();
        let possible = true;
        for (let i = 0; i < P.L.length && possible; i++) {
          if (!assign[i] || !assign[i].sellers.includes(s0)) continue;
          if (!ok(i)) { possible = false; break; }
          let b = null; for (const m of moves(i)) if (!m.o.sellers.includes(s0) && (!b || m.d < b.d)) b = m;
          if (b) apply(i, b.o); else possible = false;
        }
        if (possible) for (let i = 0; i < P.L.length; i++) { if (!ok(i)) continue; let b = null; for (const m of moves(i)) if (m.d < -0.004 && (!b || m.d < b.d)) b = m; if (b) apply(i, b.o); }
        if (possible && total() < before - 0.004) { changed = true; break; }
        P.L.forEach((l, i) => { if (assign[i] !== snap[i]) apply(i, snap[i]); });
      }
      if (!changed) break;
    }
    return assign;
  }

  // ===== Recherche rapide, exemplaire par exemplaire (recuit simulé) =====
  // Au lieu de choisir parmi des répartitions préparées, on déplace directement des exemplaires d'un vendeur à l'autre :
  // toutes les répartitions sont possibles (même chez 4 vendeurs). Tout est en centimes entiers et le coût d'une commande
  // (port + douane + Trustee) est mis en mémoire, donc un essai coûte moins d'une microseconde.
  // Toujours le même résultat pour les mêmes offres (tirage au sort fixe). Renvoie des options, comme improve().
  function anneal(P, starts, S, ms) {
    const nL = P.L.length, ids = new Map(), names = [];
    const sid = (s) => { let k = ids.get(s); if (k === undefined) { k = names.length; ids.set(s, k); names.push(s); } return k; };
    const act = []; // cartes que l'on peut déplacer (assez d'exemplaires) ; les autres gardent leur choix de départ
    const cand = [], pre = [], pw = [], off = [], cap = [], pos = []; // pre / pw : centimes / 64es d'unité cumulés des 1, 2, 3… exemplaires les moins chers
    let tot = 0;
    for (let i = 0; i < nL; i++) {
      const l = P.L[i];
      if (!l.options.length || (l.offers || []).some((o) => +o.ship > 0)) continue; // produit scellé (port affiché) : garde son vendeur
      act.push(i);
      const ss = [...l.copies.keys()].filter((s) => l.copies.get(s).length).sort((x, y) => l.copies.get(x)[0].price - l.copies.get(y)[0].price);
      cand[i] = Int32Array.from(ss.map(sid));
      cap[i] = Int32Array.from(ss.map((s) => l.copies.get(s).length));
      pre[i] = ss.map((s) => { const a = [0]; let t = 0; for (const c of l.copies.get(s)) { t += Math.round(c.price * 100); a.push(t); } return a; });
      pw[i] = ss.map((s) => { const a = [0]; let t = 0; for (const c of l.copies.get(s)) { t += Math.round(c.o._n * 64); a.push(t); } return a; });
      off[i] = tot; tot += ss.length;
    }
    if (!act.length) return null;
    const isAct = P.L.map(() => false); act.forEach((i) => { isAct[i] = true; });
    const fixedOpt = (i) => (P.L[i].options.length ? starts[0][i] : P.L[i].fallback); // choix gardé tel quel
    P.L.forEach((l, i) => { if (!isAct[i] && fixedOpt(i)) fixedOpt(i).sellers.forEach(sid); });
    const nS = names.length;
    for (const i of act) { const m = new Int16Array(nS).fill(-1); cand[i].forEach((s, c) => { m[s] = c; }); pos[i] = m; }

    // articles qui ne bougent pas (pas assez d'exemplaires, produits scellés) : nombre de cartes, valeur, port affiché
    const n0 = new Int32Array(nS), v0 = new Int32Array(nS), fx0 = new Float64Array(nS);
    P.L.forEach((l, i) => { if (!isAct[i] && fixedOpt(i)) fixedOpt(i).parts.forEach((p) => { const k = ids.get(p.seller); n0[k] += Math.round(p.wn * 64); v0[k] += Math.round(p.cost * 100); fx0[k] = Math.max(fx0[k], p.fx || 0); }); });

    // coût d'une commande : même règle que shipping + customs + trustee, avec une mémoire par (vendeurs du même type, nombre, valeur)
    const types = new Map(), memo = [], typeOf = new Int32Array(nS);
    names.forEach((s, k) => {
      const table = P.sellerTable.get(s), rule = P.sellerCustoms.get(s), tr = !!P.sellerTracked.get(s), pro = !!P.sellerPro.get(s);
      let byT = types.get(table || null); if (!byT) types.set(table || null, byT = new Map());
      let byR = byT.get(rule || null); if (!byR) byT.set(rule || null, byR = {});
      const key = (tr ? 2 : 0) + (pro ? 1 : 0) + 4 * Math.round(fx0[k] * 100);
      if (byR[key] === undefined) { byR[key] = memo.length; memo.push({ s, table, rule, tr, pro, fx: fx0[k] }); }
      typeOf[k] = byR[key];
    });
    const FB = 19, fMask = (1 << FB) - 1, fV = new Int32Array(1 << FB).fill(-1), fN = new Int32Array(1 << FB), fT = new Int16Array(1 << FB), fC = new Int32Array(1 << FB);
    // (tableau direct : une case par commande déjà vue, écrasée si une autre tombe au même endroit)
    const fee = (k, n, v) => {
      const ty = typeOf[k];
      if (n <= 0 && !(memo[ty].fx > 0)) return 0;
      const h = (Math.imul(v, 0x9E3779B1) ^ Math.imul(n * 31 + ty, 0x85EBCA6B)) >>> (32 - FB) & fMask;
      if (fV[h] === v && fN[h] === n && fT[h] === ty) return fC[h];
      const t = memo[ty], val = v / 100, sh = shipping(n / 64, val, t.tr, S, t.table, t.fx);
      const c = Math.round((sh.cost + customs(val, sh.cost, t.rule) + trustee(val, sh, t.pro)) * 100);
      fV[h] = v; fN[h] = n; fT[h] = ty; fC[h] = c;
      return c;
    };

    let seed = 20261222;
    const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

    const X = new Uint16Array(tot), N = new Int32Array(nS), V = new Int32Array(nS);
    const used = P.L.map(() => []); // vendeurs (rang) utilisés par chaque carte
    let cost = 0;
    const bestX = new Uint16Array(tot); let bestC = Infinity;
    // journal des changements, pour pouvoir annuler un essai composé
    let log = null;
    const put = (i, c, k) => { // ajoute k exemplaires (k peut être négatif) de la carte i chez son vendeur de rang c
      const o = off[i] + c, s = cand[i][c], a = X[o], b = a + k, d = pre[i][c][b] - pre[i][c][a];
      cost += d - fee(s, N[s], V[s]);
      N[s] += pw[i][c][b] - pw[i][c][a]; V[s] += d; X[o] = b;
      cost += fee(s, N[s], V[s]);
      if (!a) used[i].push(c); else if (!b) { const u = used[i]; u[u.indexOf(c)] = u[u.length - 1]; u.pop(); }
      if (log) log.push(i, c, k);
    };
    const undo = () => { const l = log; log = null; for (let z = l.length - 3; z >= 0; z -= 3) put(l[z], l[z + 1], -l[z + 2]); };
    const dMove = (i, a, b, k) => { // effet sur le total : k exemplaires de la carte i passent du vendeur a au vendeur b
      const xa = X[off[i] + a], xb = X[off[i] + b], pa = pre[i][a], pb = pre[i][b], sa = cand[i][a], sb = cand[i][b];
      const da = pa[xa - k] - pa[xa], db = pb[xb + k] - pb[xb];
      const wa = pw[i][a][xa - k] - pw[i][a][xa], wb = pw[i][b][xb + k] - pw[i][b][xb];
      return da + db + fee(sa, N[sa] + wa, V[sa] + da) - fee(sa, N[sa], V[sa]) + fee(sb, N[sb] + wb, V[sb] + db) - fee(sb, N[sb], V[sb]);
    };
    const recount = () => {
      N.set(n0); V.set(v0); cost = 0;
      for (const i of act) { used[i].length = 0; for (let c = 0; c < cand[i].length; c++) { const x = X[off[i] + c]; if (x) { used[i].push(c); const s = cand[i][c]; N[s] += pw[i][c][x]; V[s] += pre[i][c][x]; cost += pre[i][c][x]; } } }
      for (let s = 0; s < nS; s++) cost += fee(s, N[s], V[s]);
    };
    const load = (assign) => {
      X.fill(0);
      for (const i of act) for (const p of assign[i].parts) X[off[i] + pos[i][ids.get(p.seller)]] = p.units;
      recount();
    };
    const keep = () => { if (cost < bestC) { bestC = cost; bestX.set(X); } };

    const stamp = new Int32Array(nS); let tick = 0; const open = [];
    const listOpen = () => { tick++; open.length = 0; for (const i of act) for (const c of used[i]) { const s = cand[i][c]; if (stamp[s] !== tick) { stamp[s] = tick; open.push(s); } } return open; };
    // meilleur endroit pour k exemplaires de la carte i qui sont chez a (parmi les vendeurs du panier + les moins chers), sauf « ban »
    const bestTo = (i, a, k, ban) => {
      let bc = -1, bd = Infinity; const xo = off[i], C = cand[i];
      const test = (c) => { if (c < 0 || c === a || C[c] === ban || cap[i][c] - X[xo + c] < k) return; const d = dMove(i, a, c, k); if (d < bd) { bd = d; bc = c; } };
      for (const s of open) test(pos[i][s]);
      const m = Math.min(C.length, 12); for (let c = 0; c < m; c++) test(c);
      return bc;
    };
    // vide une commande : ses exemplaires partent un par un (ou par paquet) au meilleur endroit
    const close = (s, one) => { // one : un par un, sinon par paquets
      listOpen();
      const L2 = act.filter((i) => pos[i][s] >= 0 && X[off[i] + pos[i][s]] > 0);
      for (let z = L2.length - 1; z > 0; z--) { const y = Math.floor(rnd() * (z + 1)); const t = L2[z]; L2[z] = L2[y]; L2[y] = t; }
      for (const i of L2) {
        const a = pos[i][s];
        while (X[off[i] + a] > 0) {
          let k = one ? 1 : X[off[i] + a], c = bestTo(i, a, k, s);
          while (c < 0 && k > 1) { k--; c = bestTo(i, a, k, s); }
          if (c < 0) return false;
          put(i, a, -k); put(i, c, k);
          const t = cand[i][c]; if (stamp[t] !== tick) { stamp[t] = tick; open.push(t); }
        }
      }
      return true;
    };
    // valeur max d'un envoi NON suivi, par type de vendeur (0 : toujours suivi, rien à gagner)
    const lims = memo.map((t) => { if (t.tr || S.alwaysTracked || !t.table) return 0; let m = 0; for (const x of t.table) if (!x.virtual && !x.tracked && isFinite(x.maxValue) && x.maxValue > m) m = x.maxValue; return Math.round(m * 100); });
    // allège une commande : ses exemplaires partent UN PAR UN ailleurs, les plus chers d'abord, jusqu'à repasser sous la limite de la
    // lettre simple (3 cartes à 16 € chez le même vendeur = colis suivi ; chez 3 vendeurs = 3 lettres)
    const lighten = (s, max, luck) => {
      listOpen();
      const lim = lims[typeOf[s]];
      if (!lim || V[s] <= lim) return false;
      for (let g = 0; g < max && V[s] > lim; g++) {
        let bi = -1, bp = -1;
        for (const i of act) {
          const a = pos[i][s]; if (a < 0) continue; const x = X[off[i] + a]; if (!x) continue;
          const p = (pre[i][a][x] - pre[i][a][x - 1]) * (luck ? 0.3 + rnd() : 1);
          if (p > bp) { bp = p; bi = i; }
        }
        if (bi < 0) return false;
        const a = pos[bi][s], c = bestTo(bi, a, 1, s);
        if (c < 0) return false;
        put(bi, a, -1); put(bi, c, 1);
        const t = cand[bi][c]; if (stamp[t] !== tick) { stamp[t] = tick; open.push(t); }
      }
      return V[s] <= lim;
    };
    // amène chez un vendeur tout ce qui y est moins cher (à la carte) que là où c'est
    const pull = (s, slack) => {
      for (const i of act) {
        const b = pos[i][s]; if (b < 0) continue;
        for (const a of used[i].slice()) {
          if (a === b) continue;
          const k = Math.min(X[off[i] + a], cap[i][b] - X[off[i] + b]);
          if (k < 1) continue;
          const pa = pre[i][a], pb = pre[i][b], xa = X[off[i] + a], xb = X[off[i] + b];
          if (pa[xa - k] - pa[xa] + pb[xb + k] - pb[xb] <= slack) { put(i, a, -k); put(i, b, k); }
        }
      }
    };
    // descente : tant qu'un déplacement fait baisser le total. rapide = vendeurs du panier + les 12 moins chers seulement
    const descend = (quick) => {
      for (let again = true, g = 0; again && g < 50; g++) {
        again = false; listOpen();
        for (const i of act) for (const a of used[i].slice()) for (let k = X[off[i] + a]; k >= 1; k--) {
          if (X[off[i] + a] < k) continue;
          let bc = -1, bd = -0.5; const C = cand[i], xo = off[i];
          const test = (c) => { if (c < 0 || c === a || cap[i][c] - X[xo + c] < k) return; const d = dMove(i, a, c, k); if (d < bd) { bd = d; bc = c; } };
          if (quick) { for (const s of open) test(pos[i][s]); const m = Math.min(12, C.length); for (let c = 0; c < m; c++) test(c); } else for (let c = 0; c < C.length; c++) test(c);
          if (bc >= 0) { put(i, a, -k); put(i, bc, k); again = true; }
        }
      }
    };
    // vendeurs qui ont le plus de tes cartes, à un prix correct
    const cov = new Float64Array(nS);
    for (const i of act) { const m = Math.min(cand[i].length, 150); for (let c = 0; c < m; c++) cov[cand[i][c]] += Math.min(cap[i][c], P.L[i].qty) / P.L[i].qty; }
    const order = [...cov.keys()].filter((s) => cov[s] > 0).sort((a, b) => cov[b] - cov[a] || a - b).slice(0, 200);

    const units = act.reduce((t, i) => t + P.L[i].qty, 0);
    const t0 = Date.now(), late = () => Date.now() - t0 > ms;
    const heads = []; // meilleurs départs, tous différents
    const note = () => { if (heads.some((h) => h.c === cost)) return; heads.push({ c: cost, x: X.slice() }); heads.sort((a, b) => a.c - b.c); if (heads.length > 4) heads.pop(); };
    for (const st of starts) { load(st); keep(); descend(); keep(); note(); }
    // un départ par « gros » vendeur : on lui prend tout ce qu'il a (à un écart de prix près), puis on complète
    const base = heads[0].x;
    for (const s of order.slice(0, 60)) for (const gap of [20, 1e9]) { if (Date.now() - t0 > ms / 5) break; X.set(base); recount(); pull(s, gap); descend(true); for (const q of listOpen().slice()) if (lims[typeOf[q]] && V[q] > lims[typeOf[q]]) { const c0 = cost; log = []; if (lighten(q, 30, false) && cost < c0) log = null; else undo(); } keep(); note(); }
    const PC = 0.95;
    // RUNS essais libres, puis KR essais limités aux vendeurs des 10 meilleurs paniers trouvés (on combine leurs bonnes idées)
    const RUNS = 12, KR = 12, ITER = Math.min(1200000, 60000 + units * 1500);
    let stop = false;
    const ends = []; // paniers finis, différents
    const endNote = () => { if (ends.some((e) => e.c === cost)) return; ends.push({ c: cost, x: X.slice() }); ends.sort((a, b) => a.c - b.c); if (ends.length > 10) ends.pop(); };
    let near = act.reduce((m, i) => { m[i] = cand[i].map((_, c) => c); return m; }, []);
    const all = near;
    const restrict = () => { const U = new Uint8Array(nS); for (const e of ends) for (const i of act) for (let c = 0; c < cand[i].length; c++) if (e.x[off[i] + c]) U[cand[i][c]] = 1;
      near = []; for (const i of act) near[i] = Int32Array.from([...all[i]].filter((c) => U[cand[i][c]])); };
    for (let run = 0; run < RUNS + KR && !stop; run++) {
      if (run < RUNS && ends.length && Date.now() - t0 > ms * 0.4) run = RUNS; // PC lent : on garde du temps pour la 2e partie
      if (run >= RUNS) restrict();
      X.set(run < heads.length ? heads[run].x : bestX); recount();
      const T0 = run >= RUNS ? [100, 50, 150][(run - RUNS) % 3] : [100, 60, 160, 60, 100, 60][run % 6], T1 = 1.5, dec = Math.pow(T1 / T0, 1 / (ITER / 256));
      let T = T0;
      for (let it = 0; it < ITER; it++) {
        if (!(it & 255)) { T *= dec; if (!(it & 4095) && Date.now() - t0 > ms * 0.75) { stop = true; break; } }
        const r = rnd();
        if (r < PC) {
          const i = act[Math.floor(rnd() * act.length)], u = used[i], a = u[u.length === 1 ? 0 : Math.floor(rnd() * u.length)], C = cand[i];
          if (C.length < 2) continue;
          let b;
          if (r < 0.55) { const j = act[Math.floor(rnd() * act.length)], w = used[j]; b = pos[i][cand[j][w[Math.floor(rnd() * w.length)]]]; if (b < 0) continue; } else { const z = rnd(), Q = near[i]; b = run >= RUNS ? Q[Math.floor(z * Q.length)] : Math.floor(z * z * z * C.length); }
          if (b === a) continue;
          const xa = X[off[i] + a], room = cap[i][b] - X[off[i] + b];
          if (room < 1) continue;
          let k = xa < room ? xa : room; if (k > 1 && rnd() < 0.4) k = 1 + Math.floor(rnd() * k);
          const d = dMove(i, a, b, k);
          if (d <= 0 || rnd() < Math.exp(-d / T)) { put(i, a, -k); put(i, b, k); if (cost < bestC) keep(); }
        } else {
          const c0 = cost; log = [];
          let ok = true;
          const z0 = (r - PC) / (1 - PC);
          if (z0 < 0.6) { const j = act[Math.floor(rnd() * act.length)], w = used[j], s = cand[j][w[Math.floor(rnd() * w.length)]], lim = lims[typeOf[s]]; ok = lim && V[s] > lim && z0 < 0.4 ? lighten(s, 12, true) : close(s, rnd() < 0.5); } else {
            const j = act[Math.floor(rnd() * act.length)], z = rnd(), s = run >= RUNS ? cand[j][near[j][Math.floor(z * near[j].length)]] : cand[j][Math.floor(z * z * cand[j].length)];
            pull(s, rnd() < 0.5 ? 0 : Math.floor(rnd() * 40));
          }
          const d = cost - c0;
          if (ok && (d <= 0 || rnd() < Math.exp(-d / T))) { log = null; if (cost < bestC) keep(); } else undo();
        }
      }
      descend(); keep(); endNote(); // le point d'arrivée de cet essai, bien fini
    }
    // vérification finale, vendeur par vendeur : « et si on ouvrait celui-ci ? », « et si on fermait celui-là ? »
    for (let again = true, g = 0; again && g < 6 && !late(); g++) {
      again = false;
      for (const s of order) {
        for (const how of [0, 25, -1, -3, -2]) {
          X.set(bestX); recount();
          if (how === -2) { if (N[s] <= n0[s] || !lighten(s, 30, false)) continue; } else if (how < 0) { if (N[s] <= n0[s] || !close(s, how === -3)) continue; } else pull(s, how);
          descend(true);
          if (cost < bestC) { keep(); again = true; }
        }
        if (late()) break;
      }
      X.set(bestX); recount(); descend(); if (cost < bestC) { keep(); again = true; }
    }
    // retour aux options habituelles (les mêmes offres, les moins chères de chaque vendeur)
    return P.L.map((l, i) => {
      if (!isAct[i]) return fixedOpt(i) || null;
      const parts = [];
      for (let c = 0; c < cand[i].length; c++) {
        const x = bestX[off[i] + c]; if (!x) continue;
        const seller = names[cand[i][c]], cs = l.copies.get(seller).slice(0, x), byOffer = new Map();
        cs.forEach((e) => byOffer.set(e.o, (byOffer.get(e.o) || 0) + 1));
        parts.push({ seller, units: x, cost: cs.reduce((t, e) => t + e.price, 0), picked: [...byOffer].map(([o, t]) => ({ ...o, take: t })) });
      }
      parts.sort((a, b) => b.units - a.units || a.cost - b.cost);
      return mkOpt(parts, l.qty);
    });
  }

  function optimize(lines, settings) {
    const S = { ...DEFAULTS, ...(settings || {}) };
    const P = buildProblem(lines, S);
    const base = P.L.map((l) => l.options[0] || l.fallback || null);

    // Départ 1 : chaque carte au moins cher (sans regarder le port)
    const naive = evaluate(P, base, S);

    // Départs suivants : on part des vendeurs qui ont le plus de cartes
    const coverage = new Map();
    P.L.forEach((l) => l.options.forEach((o) => { if (!o.multi) coverage.set(o.seller, (coverage.get(o.seller) || 0) + 1); }));
    const deep = !!S.deep; // recherche approfondie : plus lente (quelques secondes de plus) mais trouve encore mieux
    const budget = deep ? (+S.searchMs || 12000) : 6000; // (recherche rapide : 6 s au plus, 3 s en général)
    const topSellers = [...coverage.entries()].sort((a, b) => b[1] - a[1]).slice(0, deep ? 60 : 25).map((e) => e[0]);
    const pref = (l, i, s) => l.options.find((o) => !o.multi && o.seller === s) || l.options.find((o) => o.sellers.includes(s)) || base[i];

    // produits scellés (port affiché par le vendeur) dans la liste : l'ancienne recherche choisit d'abord leur vendeur,
    // puis la recherche rapide place les cartes autour
    const sealed = P.L.some((l) => (l.offers || []).some((o) => +o.ship > 0));
    const fast = deep && !S.oldSearch && !sealed;
    const starts = [base.slice()];
    // départ imposé (ex. le panier du Shopping Wizard) : testé en premier, donc le résultat ne peut pas être plus cher que lui
    const seedOpt = (l, i, v) => {
      if (!v) return base[i];
      const ss = [...new Set(Array.isArray(v) ? v : [v])], k = ss.slice().sort().join('|');
      return l.options.find((o) => o.sellers.slice().sort().join('|') === k)
        || l.options.find((o) => !o.multi && o.seller === ss[0])
        || l.options.find((o) => ss.every((x) => o.sellers.includes(x)))
        || l.options.find((o) => o.sellers.includes(ss[0])) || base[i];
    };
    const seedList = (S.seeds || []).concat(S.seed ? [S.seed] : []).filter(Boolean);
    for (const seed of seedList.slice().reverse()) starts.unshift(P.L.map((l, i) => seedOpt(l, i, seed[l.id])));
    const nSeeds = starts.length;
    for (const s of fast ? topSellers.slice(0, 5) : topSellers) starts.push(P.L.map((l, i) => pref(l, i, s)));

    let best = null;
    const good = []; // meilleurs paniers trouvés ici, points de départ de la recherche rapide
    const tStart = Date.now();
    for (const st of starts) {
      // garde-fou : jamais plus de quelques secondes (les départs imposés passent toujours)
      if (best && Date.now() - tStart > (fast ? 700 : deep ? budget / 2 : 6000) && !(fast && starts.indexOf(st) < nSeeds)) break;
      const a = improve(P, st, S);
      const ev = evaluate(P, a, S);
      if (fast) good.push({ a: a.slice(), t: ev.total });
      if (!best || ev.total < best.ev.total - 1e-9) best = { assign: a.slice(), ev };
    }
    // dernier passage sur la meilleure solution, avec les échanges entre commandes
    { const a = improve(P, best.assign.slice(), S, true); const ev = evaluate(P, a, S); if (ev.total < best.ev.total - 1e-9) best = { assign: a.slice(), ev }; }

    if (deep && !fast) {
      // petite liste : on essaie TOUTES les combinaisons (résultat exact)
      const sizes = P.L.map((l) => Math.max(1, l.options.length));
      const combos = sizes.reduce((t, n) => (t > 1e7 ? t : t * n), 1);
      if (combos <= 60000) {
        const a = base.slice(), idx = P.L.map(() => 0);
        for (let k = 0; k < combos; k++) {
          P.L.forEach((l, i) => { a[i] = l.options.length ? l.options[idx[i]] : base[i]; });
          const ev = evaluate(P, a, S);
          if (ev.total < best.ev.total - 1e-9) best = { assign: a.slice(), ev };
          for (let i = 0; i < idx.length; i++) { if (++idx[i] < sizes[i]) break; idx[i] = 0; }
        }
      } else {
        // grande liste : on secoue la meilleure solution (quelques cartes changent de vendeur) puis on l'améliore,
        // tant que ça trouve mieux. Hasard reproductible : le même calcul donne toujours le même panier.
        let seed = 1234567;
        const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const mov = P.L.map((l, i) => i).filter((i) => P.L[i].options.length > 1);
        let stale = 0;
        while (mov.length && Date.now() - tStart < budget && stale < 400) {
          const a = best.assign.slice();
          if (rnd() < 0.35) { // ferme une commande au hasard : toutes ses cartes partent ailleurs
            const sellers = [...new Set(a.filter(Boolean).flatMap((o) => o.sellers))];
            const s0 = sellers[Math.floor(rnd() * sellers.length)];
            P.L.forEach((l, i) => { if (a[i] && a[i].sellers.includes(s0)) { const alt = l.options.filter((o) => !o.sellers.includes(s0)); if (alt.length) a[i] = alt[Math.floor(rnd() * Math.min(alt.length, 6))]; } });
          } else {
            const k = 1 + Math.floor(rnd() * Math.max(2, Math.ceil(mov.length * 0.2)));
            for (let j = 0; j < k; j++) { const i = mov[Math.floor(rnd() * mov.length)]; const o = P.L[i].options; a[i] = o[Math.floor(rnd() * Math.min(o.length, 8))]; }
          }
          const b2 = improve(P, a, S, true), ev = evaluate(P, b2, S);
          if (ev.total < best.ev.total - 1e-9) { best = { assign: b2.slice(), ev }; stale = 0; } else stale++;
        }
      }
    }

    if (deep && !S.oldSearch) {
      good.push({ a: best.assign, t: best.ev.total });
      const a = anneal(P, good.sort((x, y) => x.t - y.t).slice(0, 4).map((g) => g.a), S, Math.min(budget, 6000));
      if (a) { const ev = evaluate(P, a, S); if (ev.total < best.ev.total - 1e-9) best = { assign: a.slice(), ev }; }
    }

    // Finition : chez les vendeurs déjà dans le panier, on essaie toutes les répartitions de chaque carte
    // (ex. 1 chez A + 2 chez B au lieu de 2 + 1 : un palier de poids ou une lettre au lieu d'un suivi en moins).
    // Ne garde un changement que s'il fait baisser le total -> jamais plus cher qu'avant.
    { const a = polish(P, best.assign.slice(), S); const ev = evaluate(P, a, S); if (ev.total < best.ev.total - 1e-9) best = { assign: a.slice(), ev }; }

    // Construction des commandes (une carte répartie apparaît chez chacun de ses vendeurs)
    const orders = new Map();
    P.L.forEach((l, i) => {
      const o = best.assign[i];
      if (!o) return;
      o.parts.forEach((p) => {
        if (!orders.has(p.seller)) orders.set(p.seller, { seller: p.seller, lines: [], items: 0, n: 0, nc: 0, fix: 0 });
        const ord = orders.get(p.seller);
        const opt = { seller: p.seller, cost: p.cost, units: p.units, picked: p.picked, enough: o.enough };
        ord.lines.push({ line: l, opt, missing: o.enough || o.parts.length > 1 ? 0 : l.qty - o.units, part: o.parts.length > 1 });
        ord.items += p.cost; ord.n += p.units; ord.nc += p.wn; ord.fix = Math.max(ord.fix, p.fx || 0);
      });
    });
    const orderList = [...orders.values()].map((o) => {
      const tracked = !!P.sellerTracked.get(o.seller);
      const sh = shipping(o.nc, o.items, tracked, S, P.sellerTable.get(o.seller), o.fix);
      const duty = customs(o.items, sh.cost, P.sellerCustoms.get(o.seller));
      const trust = trustee(o.items, sh, P.sellerPro.get(o.seller));
      return { ...o, tracked, trackWish: !tracked && !S.alwaysTracked && o.nc >= HI && o.items <= 25, ship: sh.cost, shipName: sh.name, fixed: !!sh.fixed, shipTracked: !!sh.tracked, duty, trust, total: o.items + sh.cost + duty + trust };
    }).sort((a, b) => b.lines.length - a.lines.length || a.total - b.total);

    // Regroupements vérifiés : pour chaque commande, peut-on tout envoyer chez un autre vendeur du panier ? (et pourquoi c'est plus cher)
    const orderCost = (seller, n, value, fix) => { const sh = shipping(n, value, !!P.sellerTracked.get(seller), S, P.sellerTable.get(seller), fix); return { sh, duty: customs(value, sh.cost, P.sellerCustoms.get(seller)) + trustee(value, sh, P.sellerPro.get(seller)) }; };
    for (const a of orderList) {
      if (a.lines.some((x) => x.part)) continue;
      let note = null;
      for (const b of orderList) {
        if (a === b) continue;
        const opts = a.lines.map((x) => x.line.options.find((o) => !o.multi && o.seller === b.seller));
        if (opts.some((o) => !o)) continue;
        const addItems = opts.reduce((t, o) => t + o.cost, 0), addN = opts.reduce((t, o) => t + o.units, 0);
        const addNc = opts.reduce((t, o) => t + o.parts[0].wn, 0), addFx = opts.reduce((m, o) => Math.max(m, o.parts[0].fx || 0), 0);
        const m = orderCost(b.seller, b.nc + addNc, b.items + addItems, Math.max(b.fix, addFx));
        const merged = b.items + addItems + m.sh.cost + m.duty;
        const extra = merged - (a.total + b.total);
        if (extra > -1e-9 && (!note || extra < note.extra)) note = { into: b.seller, extra, n: b.n + addN, shipName: m.sh.name, ship: m.sh.cost };
      }
      if (note) a.mergeNote = note;
    }

    // Top vendeurs (une seule commande chez eux pour ce qu'ils ont)
    const top = topSellersTable(P, S);
    const sum = (k) => orderList.reduce((t, o) => t + o[k], 0);
    return {
      settings: S,
      total: sum('total'), items: sum('items'), ship: sum('ship'), duty: sum('duty'), trust: sum('trust'),
      orders: orderList,
      naive,
      single: top.find((t) => t.covered === P.L.filter((l) => l.options.length).length && t.covered > 0) || null,
      top,
      unavailable: P.L.filter((l) => !l.options.length && !l.fallback),
      short: P.L.filter((l) => !l.options.length && l.fallback).map((l) => ({ ...l, missing: l.qty - l.fallback.units })),
      split: P.L.filter((l, i) => best.assign[i] && best.assign[i].multi), // cartes prises chez plusieurs vendeurs
      nLines: P.L.length,
    };
  }

  function topSellersTable(P, S) {
    const map = new Map();
    P.L.forEach((l) => l.options.forEach((o) => {
      if (o.multi) return;
      if (!map.has(o.seller)) map.set(o.seller, { seller: o.seller, covered: 0, items: 0, n: 0, nc: 0, fix: 0 });
      const t = map.get(o.seller);
      t.covered++; t.items += o.cost; t.n += o.units; t.nc += o.parts[0].wn; t.fix = Math.max(t.fix, o.parts[0].fx || 0);
    }));
    return [...map.values()].map((t) => {
      const sh = shipping(t.nc, t.items, !!P.sellerTracked.get(t.seller), S, P.sellerTable.get(t.seller), t.fix);
      const duty = customs(t.items, sh.cost, P.sellerCustoms.get(t.seller));
      const trust = trustee(t.items, sh, P.sellerPro.get(t.seller));
      return { ...t, ship: sh.cost, shipName: sh.name, duty, trust, total: t.items + sh.cost + duty + trust, tracked: !!P.sellerTracked.get(t.seller) };
    }).sort((a, b) => b.covered - a.covered || a.total - b.total).slice(0, 30);
  }

  // Contrôle du résultat (dans l'extension après chaque calcul, et dans les tests) : renvoie la liste des problèmes trouvés.
  // Chaque carte a sa quantité, chaque exemplaire vient d'une vraie offre (prix, stock), chaque commande et le total
  // sont recalculés à part, et le meilleur panier n'est jamais plus cher que « chaque carte au moins cher ».
  function verify(lines, r, settings) {
    const S = { ...DEFAULTS, ...(settings || {}) }, bad = [], eps = 0.011;
    const byId = new Map(lines.map((l) => [l.id, l]));
    const pro = new Set(); lines.forEach((l) => (l.offers || []).forEach((q) => { if (q.pro) pro.add(q.seller); }));
    const used = new Map(), got = new Map();
    const shortIds = new Set((r.short || []).map((l) => l.id)), noneIds = new Set((r.unavailable || []).map((l) => l.id));
    let sum = 0;
    for (const o of r.orders) {
      let items = 0, nc = 0, fix = 0;
      for (const x of o.lines) {
        const l = byId.get(x.line.id);
        if (!l) { bad.push(`carte inconnue ${x.line.id}`); continue; }
        for (const p of x.opt.picked) {
          // un vendeur peut avoir plusieurs offres au même prix (état, langue…) : on additionne leur stock
          const offs = (l.offers || []).filter((q) => q.seller === o.seller && Math.abs(q.price - p.price) < 1e-9 && (q.aid == null || p.aid == null || q.aid === p.aid));
          if (!offs.length) { bad.push(`${l.name || l.id} : offre introuvable chez ${o.seller} à ${p.price}`); continue; }
          const k = l.id + '|' + o.seller + '|' + p.price + '|' + (p.aid == null ? '' : p.aid), stock = offs.reduce((t, q) => t + (+q.qty || 1), 0);
          used.set(k, (used.get(k) || 0) + (p.take || 1));
          if (used.get(k) > stock) bad.push(`${l.name || l.id} : ${used.get(k)} exemplaire(s) pris chez ${o.seller} pour ${stock} en stock`);
          items += p.price * (p.take || 1);
          if (+p.ship > 0) fix = Math.max(fix, +p.ship);
          nc += (p.take || 1) * unitCode(p.price, l.heavy, S, +p.ship > 0);
        }
        got.set(l.id, (got.get(l.id) || 0) + x.opt.picked.reduce((t, p) => t + (p.take || 1), 0));
      }
      if (Math.abs(items - o.items) > eps) bad.push(`commande ${o.seller} : cartes ${o.items.toFixed(2)} au lieu de ${items.toFixed(2)}`);
      const sh = shipping(nc, items, !!o.tracked, S, S.shipTableFor ? S.shipTableFor(o.lines[0]?.opt.picked[0]?.country) : null, fix);
      const duty = customs(items, sh.cost, S.customsFor ? S.customsFor(o.lines[0]?.opt.picked[0]?.country) : null);
      const tot = items + sh.cost + duty + trustee(items, sh, pro.has(o.seller));
      if (Math.abs(tot - o.total) > eps) bad.push(`commande ${o.seller} : total ${o.total.toFixed(2)} au lieu de ${tot.toFixed(2)}`);
      sum += o.total;
    }
    for (const l of lines) {
      if (shortIds.has(l.id) || noneIds.has(l.id) || !(l.offers || []).length) continue;
      const n = got.get(l.id) || 0;
      if (n !== l.qty) bad.push(`${l.name || l.id} : ${n} exemplaire(s) dans le panier pour ${l.qty} voulu(s)`);
    }
    if (Math.abs(sum - r.total) > eps) bad.push(`total ${r.total.toFixed(2)} au lieu de ${sum.toFixed(2)} (somme des commandes)`);
    if (r.naive && r.total > r.naive.total + eps && !(r.short || []).length) bad.push(`plus cher (${r.total.toFixed(2)}) que « chaque carte au moins cher » (${r.naive.total.toFixed(2)})`);
    return bad;
  }

  const api = { DEFAULTS, shipping, customs, trustee, optimize, verify, maxLetterCards, weightFor, unitCode, HI };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Optimizer = api;
})(typeof window !== 'undefined' ? window : globalThis);

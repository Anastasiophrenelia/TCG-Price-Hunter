/*!
 * TCG Price Hunter — © 2026 Anastasiophrenelia. Tous droits réservés.
 * https://github.com/Anastasiophrenelia/TCG-Price-Hunter
 * Toute copie, modification ou redistribution sans autorisation écrite de l'auteur est interdite (voir LICENSE).
 */
// Page des résultats du Shopping Wizard : ajoute « Frais de port en lettre suivie » et « Total en lettre suivie »
// (le Wizard compte toujours l'envoi le moins cher). La comparaison de TCG Price Hunter relit ces valeurs.
(async () => {
  'use strict';
  if (document.getElementById('tcgph-tracked')) return;
  const I = self.I18N;
  const d = await chrome.storage.local.get('cmSettings');
  const S = d.cmSettings || {};
  try { I.setLang(S.uiLang || 'fr'); } catch {}
  const T = (s) => { try { return I.T(s); } catch { return s; } };
  const my = +S.myCountry || 12;
  const euro = (v) => v.toFixed(2).replace('.', ',') + ' €';

  // tarifs officiels (pays du vendeur -> ton pays) : ceux déjà gardés par l'extension, sinon demandés à l'extension
  const getTable = async (from) => {
    const k = `ship_${from}_${my}`;
    const c = (await chrome.storage.local.get(k))[k];
    const fix = (m) => m.map((x) => ({ ...x, maxValue: x.maxValue == null ? Infinity : x.maxValue }));
    if (c && Date.now() - c.date < 14 * 24 * 3600 * 1000) return fix(c.methods);
    const r = await chrome.runtime.sendMessage({ type: 'shipTable', from, to: my }).catch(() => null);
    return r && r.methods ? fix(r.methods) : null;
  };

  // les résultats détaillés peuvent arriver un peu après le chargement
  for (let i = 0; i < 40 && !document.querySelector('.detailed-result-card'); i++) await new Promise((r) => setTimeout(r, 250));
  const summary = document.querySelector('#ShoppingWizardResult dl');
  if (!summary || !document.querySelector('.detailed-result-card')) return;

  const res = await self.CMWizard.compute(document, getTable);
  const TIP = "Trustee Service de Cardmarket : sur les envois suivis, Cardmarket garde ton paiement jusqu'à ce que tu confirmes la réception. Frais : 0,5 % de la valeur des articles (1 % si l'envoi n'est pas assuré, ex. lettre suivie ; 0 % au-delà de 100 € en envoi assuré chez un vendeur pro), arrondi au centime supérieur, par commande.";
  const add = (dl, label, value, id, tip) => {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    const ref = dl.querySelector('dt');
    dt.className = (ref && ref.className) || ''; dd.className = (dl.querySelector('dd') || {}).className || 'text-end';
    dt.innerHTML = '<span class="me-2">🔒</span>'; dt.appendChild(document.createTextNode(label));
    dt.style.color = dd.style.color = '#1b63e0'; dd.style.fontWeight = '700';
    dd.textContent = value;
    if (tip) dt.title = dd.title = T(TIP);
    if (id) dd.id = id;
    dl.append(dt, dd);
    return dd;
  };
  // le Shopping Wizard ne compte jamais le Trustee Service : on l'écrit toujours (même à 0 €) et on l'ajoute aux totaux
  add(summary, T('Trustee Service estimé'), euro(res.trust), '', true);
  add(summary, T('Total avec Trustee Service'), euro(res.total + res.trust), 'tcgph-total-trust', true);
  add(summary, T('Frais de port en lettre suivie'), euro(res.tShip));
  add(summary, T('Trustee Service en lettre suivie'), euro(res.tTrust), '', true);
  const tot = add(summary, T('Total en lettre suivie (Trustee compris)'), euro(res.tTotal + res.tTrust), 'tcgph-tracked', true);
  // valeurs brutes (sans Trustee) relues par la comparaison de l'extension, qui ajoute le Trustee elle-même
  Object.assign(tot.dataset, { total: res.tTotal, ship: res.tShip, wizTotal: res.total, orders: res.orders.length, trust: res.trust, tTrust: res.tTrust, by: JSON.stringify(res.by) });
  // dans chaque commande : rien de plus en hauteur (Cardmarket place les cartes des vendeurs à des positions fixes,
  // une ligne de plus cache la liste des cartes) -> juste un petit 🔒 à côté du Total, le détail au survol
  for (const o of res.orders) {
    const dds = o.card.querySelectorAll('dl dd'); const dd = dds[3]; if (!dd) continue;
    const tip = [`${T('Trustee Service estimé')} : ${euro(o.trust)}`, `${T('Total avec Trustee Service')} : ${euro(o.value + o.ship + o.trust)}`];
    if (o.tShip - o.ship >= 0.005 || Math.abs(o.tTrust - o.trust) >= 0.005) tip.push(`${T('Frais de port en lettre suivie')} : ${euro(o.tShip)}`, `${T('Trustee Service en lettre suivie')} : ${euro(o.tTrust)}`, `${T('Total en lettre suivie (Trustee compris)')} : ${euro(o.value + o.tShip + o.tTrust)}`);
    const i = document.createElement('span');
    i.textContent = '🔒'; i.className = 'tcgph-tip'; i.title = tip.join('\n');
    i.style.cssText = 'cursor:help;font-size:.8em;margin-right:4px;opacity:.75';
    dd.prepend(i);
  }
})();

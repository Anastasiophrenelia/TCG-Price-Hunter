/*!
 * TCG Price Hunter — © 2026 Anastasiophrenelia. Tous droits réservés.
 * https://github.com/Anastasiophrenelia/TCG-Price-Hunter
 * Toute copie, modification ou redistribution sans autorisation écrite de l'auteur est interdite (voir LICENSE).
 */
// thème sombre uniquement
document.documentElement.dataset.theme = 'dark';
// 🪶 mode léger (petits PC) : choix gardé sur cet ordinateur, lu avant le premier affichage
try { if (localStorage.getItem('tcgph-lite') === '1') document.documentElement.dataset.lite = '1'; } catch {}

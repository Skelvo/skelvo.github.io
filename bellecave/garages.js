import { CONFIG } from './config.js?v=6';
import { api, ESSAI, CATEGORIES, esc, ht, vehicules, sansAccent, visuel, urlPhoto } from './donnees.js?v=6';
const $ = s => document.querySelector(s), fiche = $('#fiche');
let pieces = [], categorie = '', etat = '', ouverte = null;
const ETATS = { neuf: 'Neuve', occasion: 'Occasion' };
const serre = t => sansAccent(t).replace(/[^a-z0-9]/g, '');
const lireMoi = () => { try { return JSON.parse(localStorage.getItem('bcv-garage')) || {}; } catch { return {}; } };

$('#essai').hidden = !ESSAI && !CONFIG.maquette;
const tel = CONFIG.telephone && `tel:${CONFIG.telephone.replace(/[^0-9+]/g, '')}`;
if (tel) { $('#appel').href = tel; $('#appel').hidden = false; }
$('#retrait').innerHTML = `${CONFIG.adresse ? `${esc(CONFIG.adresse)}<br><a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent('Bellecave, ' + CONFIG.adresse)}" rel="noreferrer">Itinéraire</a>` : ''}${tel ? `<br><a href="${tel}">${esc(CONFIG.telephone)}</a>` : ''}`;
const jour = new Date().getDay();
$('#horaires').innerHTML = (CONFIG.horaires || []).map(([j, h, n]) => `<dt>${esc(j)}${n.includes(jour) ? ' (aujourd’hui)' : ''}</dt><dd>${esc(h)}</dd>`).join('');

const versListe = () => $('#pieces').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
$('#recherche').addEventListener('submit', e => { e.preventDefault(); tout(); $('#cherche').blur(); versListe(); });
$('#tri').addEventListener('change', () => liste());
$('#etat').addEventListener('change', () => { etat = $('#etat').value; liste(); });
$('#filtrer').addEventListener('click', e => { const o = $('#reglages').classList.toggle('ouvert'); e.currentTarget.setAttribute('aria-expanded', o); });
$('.menu').addEventListener('click', e => { if (e.target.closest('a')) $('.menu').open = false; });

function tout() { categorie = etat = $('#etat').value = ''; filtres(); liste(); }
function filtres() {
  const presentes = Object.keys(CATEGORIES).filter(c => c === categorie || pieces.some(p => p.categorie === c));
  $('#filtres').innerHTML = [['', 'Tous'], ...presentes.map(c => [c, CATEGORIES[c]])].map(([v, n]) => `<button type="button" data-v="${v}" aria-pressed="${categorie === v}">${n}</button>`).join('');
}
function liste() {
  const saisie = $('#cherche').value, mots = sansAccent(saisie).split(/\s+/).filter(Boolean), ref = serre(saisie);
  const vues = pieces.filter(p => {
    if (categorie && p.categorie !== categorie || etat && p.etat !== etat) return false;
    const t = sansAccent([p.titre, p.marque, p.reference, p.vehicule, p.notes, CATEGORIES[p.categorie]].join(' '));
    return mots.every(m => t.includes(m)) || ref.length > 2 && serre(p.reference).includes(ref);
  }).sort((a, b) => (a.statut === 'reserve') - (b.statut === 'reserve') || ($('#tri').value === 'prix' ? a.prix - b.prix : 0));
  $('#compte').textContent = vues.length ? `${vues.length} pièce${vues.length > 1 ? 's' : ''}` : '';
  $('#grille').innerHTML = vues.map(p => `<li><button type="button" class="carte${p.statut === 'reserve' ? ' prise' : ''}" data-id="${esc(p.id)}">
    <div class="image">${visuel(p)}</div>
    <h3>${esc(p.titre)}</h3><p>${ETATS[p.etat]}${p.reference ? ` · Réf. ${esc(p.reference)}` : ''}</p>${compatible(p)}
    <div class="ligne"><span class="prix">${ht(p.prix)}</span><span class="aller">${p.statut === 'reserve' ? 'Réservée' : 'Réserver'}</span></div></button></li>`).join('');
  vide(vues.length ? '' : pieces.length ? 'Aucune pièce ne correspond' : 'Rien en vente pour l’instant', pieces.length ? 'Essayez une autre référence ou retirez un filtre.' : 'De nouvelles pièces arrivent régulièrement, repassez bientôt.');
}
function compatible(p) { const v = vehicules(p); return v.length ? `<p class="auto">${esc(v[0])}${v.length > 1 ? ` <b>+${v.length - 1}</b>` : ''}</p>` : ''; }
function vide(t, d) { $('#vide').hidden = !t; $('#vide h2').textContent = t; $('#vide p').textContent = d; $('#vide button').hidden = !pieces.length; }

function ouvrir(p) {
  ouverte = p; const moi = lireMoi();
  const lignes = [['État', ETATS[p.etat]], ['Référence', p.reference], ['Marque', p.marque]].filter(l => l[1]);
  fiche.innerHTML = `<div class="fiche"><div><div class="image" id="grande">${visuel(p)}</div>${p.photos.length > 1 ? `<div class="vignettes">${p.photos.map((x, i) => `<button type="button" data-photo="${i}" aria-pressed="${!i}" aria-label="Photo ${i + 1}"><img src="${esc(urlPhoto(x))}" alt=""></button>`).join('')}</div>` : ''}</div>
  <div class="texte"><div class="tete"><h2 id="titre-fiche">${esc(p.titre)}</h2><button type="button" class="fermer" data-fermer>Fermer</button></div>
  <p class="gros">${ht(p.prix)}</p><dl>${lignes.map(([a, b]) => `<dt>${a}</dt><dd>${esc(b)}</dd>`).join('')}</dl>${vehicules(p).length ? `<div class="compat"><h3>Véhicules compatibles</h3><ul>${vehicules(p).map(v => `<li>${esc(v)}</li>`).join('')}</ul></div>` : ''}${p.notes ? `<p class="notes">${esc(p.notes)}</p>` : ''}
  ${p.statut === 'reserve' ? '<p><strong>Cette pièce est déjà réservée.</strong></p>' : `<form id="resa">
    <div class="duo"><label class="champ">Prénom<input name="prenom" required maxlength="60" autocomplete="given-name" value="${esc(moi.prenom)}"></label>
    <label class="champ">Nom<input name="nom" required maxlength="60" autocomplete="family-name" value="${esc(moi.nom)}"></label></div>
    <label class="champ">Nom du garage<input name="garage" required minlength="2" maxlength="80" autocomplete="organization" value="${esc(moi.garage)}"></label>
    <label class="champ">Téléphone<input name="telephone" type="tel" required maxlength="22" autocomplete="tel" value="${esc(moi.telephone)}"></label>
    <label class="champ">Message, si besoin<input name="message" maxlength="300" placeholder="Je passe demain matin"></label>
    <p class="erreur" role="alert"></p><button class="bouton">Réserver cette pièce</button><p class="petit">Le magasin vous rappelle pour confirmer, puis garde la pièce 48 heures. Vous payez au comptoir.</p></form>`}
  <button type="button" class="bouton clair" id="partager">Copier le lien</button></div></div>`;
  if (!fiche.open) fiche.showModal();
  history.replaceState(null, '', '#' + p.id);
}
const fermer = () => fiche.close();
fiche.addEventListener('close', () => { ouverte = null; history.replaceState(null, '', location.pathname + location.search); });
fiche.addEventListener('click', async e => {
  if (e.target === fiche || e.target.closest('[data-fermer]')) return fermer();
  const v = e.target.closest('[data-photo]');
  if (v) { $('#grande').innerHTML = visuel(ouverte, +v.dataset.photo); fiche.querySelectorAll('[data-photo]').forEach(b => b.setAttribute('aria-pressed', b === v)); }
  if (e.target.id === 'partager') { try { await navigator.clipboard.writeText(location.href); e.target.textContent = 'Lien copié'; } catch { prompt('Lien de la pièce', location.href); } }
});
fiche.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, d = Object.fromEntries(new FormData(f)), err = f.querySelector('.erreur'), b = f.querySelector('.bouton'), p = ouverte;
  for (const k in d) d[k] = d[k].trim(); const tel = d.telephone.replace(/[^0-9+]/g, '');
  err.textContent = '';
  if (!d.nom || !d.prenom) return void (err.textContent = 'Indiquez votre prénom et votre nom.');
  if (d.garage.length < 2) return void (err.textContent = 'Indiquez le nom du garage.');
  if (!/^\+?\d{9,15}$/.test(tel)) return void (err.textContent = 'Vérifiez le numéro de téléphone.');
  b.disabled = true; b.textContent = 'Réservation…';
  try {
    await api.reserver(p.id, { ...d, telephone: tel });
    try { localStorage.setItem('bcv-garage', JSON.stringify({ nom: d.nom, prenom: d.prenom, garage: d.garage, telephone: d.telephone })); } catch { }
    p.statut = 'reserve'; liste();
    if (ouverte === p) f.outerHTML = `<div role="status"><h3>Demande envoyée</h3><p>${ESSAI || CONFIG.maquette ? 'C’est une maquette : personne ne vous rappellera pour cette pièce d’exemple.' : `Le magasin vous rappelle au ${esc(d.telephone)}. Après l’appel, la pièce est gardée 48 heures au nom de ${esc(d.garage)}.`}</p></div>`;
  } catch (x) {
    err.textContent = x.message; b.disabled = false; b.textContent = 'Réserver cette pièce';
    if (x.code === 'bcv_prise') { b.disabled = true; p.statut = 'reserve'; liste(); }
  }
});
$('#filtres').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  categorie = b.dataset.v; filtres(); liste(); const n = $(`#filtres [data-v="${categorie}"]`); n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest', inline: 'center' });
});
$('#vide').addEventListener('click', e => { if (e.target.closest('button')) { $('#cherche').value = ''; tout(); } });
$('#cherche').addEventListener('input', () => liste());
$('#grille').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) ouvrir(pieces.find(p => p.id === b.dataset.id)); });

async function charger(premiere) {
  try { const l = await api.pieces(); if (ouverte) return; pieces = l; filtres(); liste(); }
  catch (x) { if (premiere) { $('#compte').textContent = ''; vide('Les pièces ne s’affichent pas', x.message); } return; }
  if (premiere && location.hash.length > 1) { const p = pieces.find(p => p.id === location.hash.slice(1)); if (p) ouvrir(p); else { $('#compte').textContent = 'La pièce de ce lien n’est plus en vente. Voici les autres.'; } }
}
charger(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); });

// Les pièces en 3D bougent avec le scroll. On lisse une seule valeur, la position de la page,
// et chaque pièce en déduit la sienne : c'est ce qui reste fluide sur téléphone.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const disque = $('.disque'), roue = $('#tourne'), [ressort, piston, roulement] = document.querySelectorAll('.vol img');
  let taille, course, course2, vol, page = scrollY, avant = 0, actif = false;
  // -1 : le bloc entre par le bas de l'écran, 0 : au milieu, 1 : il sort par le haut
  const passage = b => Math.max(-1, Math.min(1, (page + innerHeight / 2 - b.milieu) / ((innerHeight + b.haut) / 2)));
  const bloc = e => { const r = e.getBoundingClientRect(); return { milieu: r.top + scrollY + r.height / 2, haut: r.height, large: r.width }; };
  const poser = () => {
    const x = Math.min(1, Math.max(0, page / course)) * course2;
    disque.style.transform = `translate3d(${x}px,0,0)`;
    roue.style.transform = `rotate(${x / (taille * .4255)}rad)`; // un vrai roulement : distance / rayon
    const p = passage(vol), l = vol.large;
    if (Math.abs(p) < 1) {
      ressort.style.transform = `translate3d(0,${-p * l * .06}px,0) rotate(-27deg) scaleY(${.84 + .26 * Math.cos(p * 7)}) rotate(27deg)`; // se comprime dans son axe
      const c = Math.sin(p * 6) * l * .07; piston.style.transform = `translate3d(${c * .45}px,${-c}px,0)`; // coulisse dans son axe
      roulement.style.transform = `translate3d(${p * l * .2}px,0,0) rotate(${p * 110}deg)`;
    }
  };
  const image = t => {
    page += (scrollY - page) * (1 - Math.exp(-Math.min(50, t - avant) / 90)); avant = t;
    if (Math.abs(scrollY - page) < .2) { page = scrollY; actif = false; } else requestAnimationFrame(image);
    poser();
  };
  const lancer = () => { if (!actif) { actif = true; avant = performance.now() - 16; requestAnimationFrame(image); } };
  const mesurer = () => {
    taille = disque.offsetWidth; course = $('.scene').getBoundingClientRect().bottom + scrollY - $('.site').offsetHeight; course2 = $('.scene').offsetWidth - disque.offsetLeft; vol = bloc($('.vol'));
    poser();
  };
  // Se déclenche quand la page change de hauteur (annonces chargées, filtre) ou de largeur, pas pendant le scroll.
  new ResizeObserver(mesurer).observe(document.body);
  addEventListener('scroll', lancer, { passive: true });
}

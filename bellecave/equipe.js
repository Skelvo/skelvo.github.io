import { CONFIG } from './config.js?v=12';
import { api, ESSAI, CATEGORIES, esc, euros, reduction, vehicules, visuel, urlPhoto } from './donnees.js?v=12';
import { scanner, arreter, chercherCode, famille, estCode } from './scan.js?v=12';
const $ = s => document.querySelector(s), boite = $('#boite');
let d = { pieces: [], reservations: [], depenses: [] }, onglet = 'reserve', photos = [], nouvelles = [], edite = null, minuteur;
const ETATS = { neuf: 'Neuve', occasion: 'Occasion' };
const jour = t => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const mot = t => { $('#mot').textContent = t; $('#mot').hidden = false; clearTimeout(minuteur); minuteur = setTimeout(() => { $('#mot').hidden = true; }, 4500); };
const souci = x => { if (x.code === 'session') { if (boite.open) boite.close(); entree(); } mot(x.message); };

const vers = t => { const x = new Date(t); return `${x.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })} vers ${x.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`; };
const suivi = r => !r.garde_jusqu ? 'À rappeler' : new Date(r.garde_jusqu) < new Date() ? 'Les 48 heures sont passées' : `Gardée jusqu’au ${jour(r.garde_jusqu)}`;

function entree() {
  const ok = api.connecte();
  $('#connexion').hidden = ok; $('#espace').hidden = $('#cagnotte').hidden = !ok; $('#sortir').hidden = !ok || ESSAI;
  return ok;
}
/* ---------- Alertes : sur iPhone, seulement depuis l'appli ajoutée à l'écran d'accueil ---------- */
const IPHONE = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const APPLI = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const POSSIBLE = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const veilleur = async () => { await navigator.serviceWorker.register('sw.js'); return navigator.serviceWorker.ready; };
const abonnement = async () => POSSIBLE ? (await navigator.serviceWorker.getRegistration('./'))?.pushManager.getSubscription() : null;
async function alertes() {
  const z = $('#alertes'), dire = (t, p, b) => { z.hidden = false; z.innerHTML = `<div><h2>${t}</h2><p>${p}</p></div>${b ? `<button type="button" class="bouton" data-alerte>${b}</button>` : ''}`; };
  z.hidden = true;
  if (ESSAI) return;
  if (IPHONE && !APPLI) return dire('Recevoir les réservations sur cet iPhone', 'Dans Safari, touchez Partager, puis « Sur l’écran d’accueil ». Ouvrez ensuite l’appli Bellecave et connectez-vous dedans pour activer les alertes.');
  if (!api.connecte()) return;
  if (!POSSIBLE) return dire('Alertes impossibles ici', 'Ce navigateur ne sait pas recevoir d’alertes. Mettez le téléphone à jour ou essayez un autre navigateur.');
  if (Notification.permission === 'denied') return dire('Alertes bloquées', 'Autorisez les notifications de Bellecave dans les réglages du téléphone, puis rouvrez cette page.');
  const a = Notification.permission === 'granted' && await abonnement().catch(() => null);
  if (!a) return dire('Soyez prévenu à chaque réservation', 'Ce téléphone sonnera dès qu’un garage réserve une pièce.', 'Activer les alertes');
  try { await api.alerter(a.toJSON(), false); } catch (x) { if (x.code !== 'session') dire('Alertes non vérifiées', 'La connexion a échoué. Rouvrez cette page dans un instant.'); }
}
$('#alertes').addEventListener('click', async e => {
  const b = e.target.closest('[data-alerte]'); if (!b) return;
  b.disabled = true; b.textContent = 'Activation…';
  try {
    if (await Notification.requestPermission() === 'granted') { // à demander en premier, juste après le toucher
      const [v, cle] = await Promise.all([veilleur(), api.cleAlerte()]);
      if (!cle) throw Error('Les alertes ne sont pas encore prêtes.');
      const a = await v.pushManager.getSubscription() || await v.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(cle.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)) });
      await api.alerter(a.toJSON(), true); mot('Alertes activées. Un message d’essai arrive.');
    }
  } catch (x) { x.code === 'session' ? souci(x) : mot(x.name === 'Error' ? x.message : 'Les alertes n’ont pas pu être activées. Réessayez.'); }
  alertes();
});
if (POSSIBLE) navigator.serviceWorker.addEventListener('message', () => relire());

async function charger() { try { d = await api.equipe(); montrer(); } catch (x) { souci(x); } }

function montrer() {
  const par = s => d.pieces.filter(p => p.statut === s), somme = (l, c) => l.reduce((t, x) => t + Math.round(x[c] * 100), 0) / 100;
  const ventes = somme(par('vendu'), 'prix'), sorties = somme(d.depenses, 'montant');
  $('#solde').textContent = euros(Math.round((ventes - sorties) * 100) / 100);
  $('#detail').textContent = `${euros(ventes)} de ventes, ${euros(sorties)} dépensés`;
  const noms = { reserve: ['À remettre', par('reserve').length], dispo: ['En vente', par('dispo').length], vendu: ['Vendues', par('vendu').length], depenses: ['Dépenses', d.depenses.length] };
  $('#onglets').innerHTML = Object.entries(noms).map(([k, [n, c]]) => `<button type="button" data-o="${k}" aria-pressed="${k === onglet}">${n} (${c})</button>`).join('');
  document.title = `${noms.reserve[1] ? `(${noms.reserve[1]}) ` : ''}Espace équipe Bellecave`;
  const b = (a, t, clair = 1) => `<button type="button" class="bouton${clair ? ' clair' : ''}" data-a="${a}">${t}</button>`;
  let l = onglet === 'depenses' ? d.depenses : par(onglet);
  const passage = p => d.reservations.find(r => r.piece_id === p.id)?.retrait || '9';
  if (onglet === 'reserve') l.sort((x, y) => passage(x).localeCompare(passage(y)));
  if (onglet === 'vendu') l.sort((x, y) => y.vendu_le.localeCompare(x.vendu_le));
  $('#lignes').classList.toggle('sans', onglet === 'depenses');
  $('#lignes').innerHTML = onglet === 'depenses'
    ? l.map(x => `<li data-id="${esc(x.id)}"><div><h3>${esc(x.libelle)}, ${euros(x.montant)}</h3><p>${jour(x.cree_le)}</p></div><div class="actions">${b('effacer', 'Retirer')}</div></li>`).join('')
    : l.map(p => {
      const r = d.reservations.find(r => r.piece_id === p.id);
      return `<li data-id="${esc(p.id)}"><div class="image">${visuel(p)}</div><div><h3>${esc(p.titre)}, ${euros(p.prix)}${reduction(p) ? ` <small>au lieu de ${euros(p.prix_origine)}, -${reduction(p)} %</small>` : ''}</h3>
      ${r ? `<p class="suivi${r.garde_jusqu && new Date(r.garde_jusqu) < new Date() ? ' tard' : ''}">${suivi(r)}</p>${r.retrait ? `<p class="qui">Veut passer ${esc(vers(r.retrait))}</p>` : ''}<p class="qui"><strong>${esc(r.garage)}</strong>, ${esc(r.prenom)} ${esc(r.nom)}<br><a href="tel:${esc(r.telephone)}">${esc(r.telephone)}</a></p>${r.message ? `<p class="qui">${esc(r.message)}</p>` : ''}<p>Demande reçue le ${jour(r.cree_le)}</p>` : ''}
      <p>${[ETATS[p.etat], p.reference && 'réf. ' + esc(p.reference), esc(vehicules(p).slice(0, 3).join(', ') + (vehicules(p).length > 3 ? ` et ${vehicules(p).length - 3} autres` : '')), p.vendu_le && 'vendue le ' + jour(p.vendu_le)].filter(Boolean).join(', ')}</p></div>
      <div class="actions">${{ reserve: (r && !r.garde_jusqu ? b('garder', 'Rappelé, garder 48 h', 0) : '') + b('vendu', 'Payée et remise', r && !r.garde_jusqu) + b('dispo', 'Remettre en vente'), dispo: b('vendu', 'Vendue', 0) + b('modifier', 'Modifier') + b('supprimer', 'Supprimer'), vendu: b('dispo', 'Annuler la vente') }[onglet]}</div></li>`;
    }).join('');
  const t = { reserve: ['Aucune réservation en attente', 'Dès qu’un garage réserve une pièce, elle arrive ici avec son numéro. Rappelez-le pour confirmer.'], dispo: ['Rien en vente', 'Ajoutez une première pièce avec une photo et un prix.'], vendu: ['Aucune vente pour l’instant', 'Les pièces payées s’ajoutent ici et à la cagnotte.'], depenses: ['Aucune dépense', 'Notez ici les chocolats et le reste, la cagnotte se met à jour.'] }[onglet];
  $('#vide').hidden = !!l.length; $('#vide h2').textContent = t[0]; $('#vide p').textContent = t[1];
}

/* ---------- Photos : réduites sur le téléphone avant l'envoi ---------- */
async function reduire(f) {
  const u = URL.createObjectURL(f);
  try {
    const i = new Image(); i.src = u; await i.decode();
    const e = Math.min(1, (ESSAI ? 700 : 1400) / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * e); c.height = Math.round(i.naturalHeight * e);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
    return await new Promise((ok, non) => c.toBlob(b => b ? ok(b) : non(), 'image/jpeg', .8));
  } catch { throw Error('Cette photo ne peut pas être lue.'); } finally { URL.revokeObjectURL(u); }
}
const montrerPhotos = () => { $('#choix').innerHTML = photos.map((p, i) => `<figure><img src="${esc(urlPhoto(p))}" alt="Photo ${i + 1}"><button type="button" data-ote="${i}">Retirer</button></figure>`).join(''); };

/* ---------- Aide à la saisie : chercher la référence, coller la liste, reprendre une fiche connue ---------- */
const cleRef = t => String(t || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
const ranger = t => {
  const vus = new Set();
  return t.replace(/\r/g, '').split('\n').map(l => l.replace(/[\t\u00a0 ]+/g, ' ').replace(/^[\s•·*›>–-]+/, '').trim()).filter(l => {
    const k = l.toLowerCase();
    if (l.length < 2 || vus.has(k) || /^(véhicules? compatibles?|compatibilités?|voir (plus|moins|tout)|afficher (plus|moins|tout)|marque|modèle|motorisation|années?)\s*:?$/i.test(l)) return false;
    return vus.add(k);
  }).join('\n');
};
function lienRecherche() {
  const f = $('#piece'), ref = f.reference.value.trim(), a = $('#chercher-ref');
  a.hidden = !ref;
  a.href = 'https://www.google.com/search?q=' + encodeURIComponent(`"${ref}" ${f.marque.value.trim()} ${f.titre.value.trim()} véhicules compatibles`.replace(/\s+/g, ' '));
  $('#aide-ref').textContent = ref ? 'Ouvrez une fiche (Norauto, Oscaro, site de la marque…), vérifiez que la référence est la même, copiez la liste des véhicules et collez-la dessous.' : 'Écrivez la référence pour chercher ses véhicules sur internet.';
}
function finScan() { arreter(); const c = $('#camera'); if (c) { c.hidden = true; $('#scanner').hidden = false; } }
async function demarrerScan() {
  const z = $('#reprise'); z.textContent = 'Visez le code-barres de l’étiquette.'; $('#camera').hidden = false; $('#scanner').hidden = true;
  try { await scanner($('#video'), code => { finScan(); parCode(code); }); }
  catch (x) {
    finScan(); if (!$('#reprise')) return;
    $('#reprise').textContent = x.name === 'NotAllowedError' ? 'L’appareil photo est refusé. Autorisez-le dans les réglages du téléphone, ou écrivez la référence.' : 'Le scan ne marche pas sur cet appareil. Écrivez la référence ou les chiffres du code-barres dans la case Référence.';
  }
}
async function parCode(code) {
  const f = $('#piece'), z = $('#reprise'); z.textContent = `Code ${code} : recherche…`;
  let ref; try { ref = await chercherCode(code); } catch { if (f.isConnected) z.textContent = `Code ${code} lu, mais Scanette ne répond pas. Écrivez la référence.`; return; }
  if (!f.isConnected) return;
  if (!ref) { if (estCode(f.reference.value)) f.reference.value = ''; lienRecherche(); z.textContent = `Le code ${code} n’est pas dans Scanette. Écrivez la référence de l’étiquette.`; return; }
  f.reference.value = ref; reprendre(); const connue = z.textContent, q = famille(code, ref);
  for (const c of ['titre', 'marque']) if (!f[c].value.trim() && q[c]) f[c].value = q[c];
  if (f.categorie.value === 'autre' && q.categorie) f.categorie.value = q.categorie;
  lienRecherche(); z.textContent = connue || `Référence trouvée : ${ref}. ${q.titre ? 'Le nom et la marque sont déduits de la référence, vérifiez-les.' : q.marque ? 'La marque est déduite du code-barres, vérifiez-la.' : 'Complétez le nom et la marque.'}`;
}
function reprendre() { // même référence déjà saisie : on remplit seulement les cases vides
  const f = $('#piece'), k = cleRef(f.reference.value), z = $('#reprise'); z.textContent = '';
  const q = k.length > 2 && d.pieces.find(x => x.id !== edite?.id && cleRef(x.reference) === k); if (!q || edite) return;
  let n = 0;
  for (const c of ['titre', 'marque', 'vehicule', 'prix_origine']) if (!f[c].value.trim() && q[c]) { f[c].value = c === 'prix_origine' ? String(q[c]).replace('.', ',') : q[c]; n++; }
  if (f.categorie.value === 'autre' && q.categorie !== 'autre') { f.categorie.value = q.categorie; n++; }
  if (n) z.textContent = 'Référence déjà connue : la fiche a été remplie. Vérifiez-la.';
}
boite.addEventListener('input', e => { if (['reference', 'marque', 'titre'].includes(e.target.name) && $('#piece')) lienRecherche(); });
boite.addEventListener('paste', e => {
  if (e.target.name !== 'vehicule') return;
  const t = e.clipboardData?.getData('text/plain'); if (!t) return;
  e.preventDefault(); const z = e.target;
  z.setRangeText(t, z.selectionStart, z.selectionEnd, 'end'); z.value = ranger(z.value);
  const n = z.value.split('\n').filter(Boolean).length;
  $('#compte-vehicules').textContent = `${n} ligne${n > 1 ? 's' : ''}. Retirez ce qui n’est pas un véhicule.`;
});

function formulaire(p) {
  edite = p; photos = [...(p?.photos || [])]; nouvelles = []; p ??= { etat: 'occasion', categorie: 'autre' };
  const options = (o, v) => Object.entries(o).map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('');
  boite.innerHTML = `<form class="formulaire" id="piece"><div class="tete"><h2 id="titre-boite">${edite ? 'Modifier la pièce' : 'Ajouter une pièce'}</h2><button type="button" class="fermer" data-fermer>Fermer</button></div>
  <button type="button" class="bouton clair" id="scanner">Scanner le code-barres</button>
  <div class="camera" id="camera" hidden><video id="video" muted playsinline></video><button type="button" class="bouton clair" id="stop-scan">Arrêter</button></div>
  <p class="petit" id="reprise" role="status"></p>
  <label class="champ">Photos, 4 au maximum<input id="fichiers" type="file" accept="image/*" multiple></label><div class="choix" id="choix"></div>
  <label class="champ">Nom de la pièce<input name="titre" required minlength="2" maxlength="90" value="${esc(p.titre)}" placeholder="Alternateur"></label>
  <div class="duo"><label class="champ">Prix de vente<input name="prix" required inputmode="decimal" value="${p.prix == null ? '' : String(p.prix).replace('.', ',')}"></label><label class="champ">Prix d’origine<input name="prix_origine" inputmode="decimal" value="${p.prix_origine == null ? '' : String(p.prix_origine).replace('.', ',')}"></label></div>
  <p class="petit">Le prix d’origine est le vrai prix garage de la pièce neuve, hors taxes. Laissez vide si vous ne le connaissez pas.</p>
  <label class="champ">État<select name="etat">${options(ETATS, p.etat)}</select></label>
  <div class="duo"><label class="champ">Catégorie<select name="categorie">${options(CATEGORIES, p.categorie)}</select></label><label class="champ">Marque<input name="marque" maxlength="60" value="${esc(p.marque)}"></label></div>
  <label class="champ">Référence<input name="reference" maxlength="80" value="${esc(p.reference)}" autocapitalize="characters" autocomplete="off"></label>
  <div class="aide"><a class="bouton clair" id="chercher-ref" target="_blank" rel="noopener" hidden>Chercher les véhicules sur internet</a><p class="petit" id="aide-ref">Écrivez la référence pour chercher ses véhicules sur internet.</p></div>
  <label class="champ">Véhicules compatibles<textarea name="vehicule" rows="5" placeholder="Un véhicule par ligne : modèle, moteur, années">${esc(p.vehicule)}</textarea><small id="compte-vehicules">Collez ici la liste copiée, elle se range toute seule. Relisez-la.</small></label>
  <label class="champ">À savoir<textarea name="notes" rows="3" maxlength="800">${esc(p.notes)}</textarea><small>Défaut, carton abîmé, élément manquant.</small></label>
  <p class="erreur" role="alert"></p><button class="bouton">${edite ? 'Enregistrer' : 'Mettre en vente'}</button></form>`;
  montrerPhotos(); lienRecherche(); boite.showModal();
}
function depense() {
  boite.innerHTML = `<form class="formulaire" id="depense"><div class="tete"><h2 id="titre-boite">Noter une dépense</h2><button type="button" class="fermer" data-fermer>Fermer</button></div>
  <label class="champ">Quoi<input name="libelle" required maxlength="80" placeholder="Chocolats"></label><label class="champ">Montant en euros<input name="montant" required inputmode="decimal"></label>
  <p class="erreur" role="alert"></p><button class="bouton">Enregistrer</button></form>`;
  boite.showModal();
}
const montant = t => { const n = t.replace(/[\s€]/g, '').replace(',', '.'); return /^\d{1,6}(\.\d{1,2})?$/.test(n) ? Number(n) : NaN; };

boite.addEventListener('close', () => { arreter(); if (nouvelles.length) api.effacerPhotos(nouvelles).catch(() => { }); nouvelles = []; });
boite.addEventListener('click', e => {
  if (e.target.closest('[data-fermer]')) boite.close();
  if (e.target.id === 'scanner') demarrerScan();
  if (e.target.id === 'stop-scan') { finScan(); $('#reprise').textContent = ''; }
  const o = e.target.closest('[data-ote]'); if (o) { photos.splice(+o.dataset.ote, 1); montrerPhotos(); }
});
boite.addEventListener('change', async e => {
  if (e.target.name === 'reference') { if (estCode(e.target.value)) return void parCode(e.target.value.replace(/\s/g, '')); reprendre(); lienRecherche(); return; }
  if (e.target.id !== 'fichiers') return;
  const err = boite.querySelector('.erreur'), b = boite.querySelector('button.bouton'), l = [...e.target.files], place = 4 - photos.length, f = e.target.form;
  err.textContent = l.length > place ? '4 photos au maximum : les suivantes sont laissées de côté.' : '';
  const texte = b.textContent; b.disabled = e.target.disabled = true; b.textContent = 'Envoi des photos…';
  for (const x of l.slice(0, place)) {
    try { const n = await api.photo(await reduire(x)); if (!f.isConnected || !boite.open) { api.effacerPhotos([n]).catch(() => { }); break; } photos.push(n); nouvelles.push(n); montrerPhotos(); }
    catch (x) { err.textContent = x.message; }
  }
  e.target.value = ''; b.disabled = e.target.disabled = false; b.textContent = texte;
});
boite.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f)), err = f.querySelector('.erreur'), b = f.querySelector('button.bouton');
  for (const k in v) if (typeof v[k] === 'string') v[k] = v[k].trim();
  err.textContent = ''; const champ = f.id === 'piece' ? 'prix' : 'montant'; v[champ] = montant(v[champ]);
  if (Number.isNaN(v[champ]) || champ === 'montant' && !v.montant) return void (err.textContent = 'Écrivez le montant en chiffres, par exemple 12,50.');
  if (f.id === 'piece') {
    v.vehicule = ranger(v.vehicule);
    if (v.vehicule.length > 6000) return void (err.textContent = 'La liste des véhicules est trop longue. Gardez les principaux.');
    v.prix_origine = v.prix_origine ? montant(v.prix_origine) : null;
    if (Number.isNaN(v.prix_origine)) return void (err.textContent = 'Écrivez le prix d’origine en chiffres, ou laissez vide.');
    if (v.prix_origine !== null && v.prix_origine <= v.prix) return void (err.textContent = 'Le prix d’origine doit être plus haut que le prix de vente.');
  }
  if (f.id === 'piece' && v.titre.length < 2 || f.id === 'depense' && !v.libelle) return void (err.textContent = 'Il manque le nom.');
  if (b.disabled) return; b.disabled = true;
  try {
    if (f.id === 'piece') {
      await api.enregistrer({ ...v, photos }, edite?.id);
      const jetees = [...(edite?.photos || []), ...nouvelles].filter(x => !photos.includes(x)); nouvelles = [];
      api.effacerPhotos(jetees).catch(() => { });
      onglet = 'dispo'; mot(edite ? 'Pièce modifiée.' : 'Pièce en vente.');
    } else { await api.depenser(v); onglet = 'depenses'; mot('Dépense notée.'); }
    boite.close(); await charger();
  } catch (x) { if (x.code === 'session') souci(x); else err.textContent = x.message; b.disabled = false; }
});
$('#lignes').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = b.closest('li').dataset.id, p = d.pieces.find(p => p.id === id);
  if (a === 'modifier') return formulaire(p);
  if (a === 'supprimer' && !confirm(`Supprimer « ${p.titre} » ?`)) return;
  if (a === 'dispo' && p.statut === 'reserve' && !confirm('Remettre en vente ? Les coordonnées du garage seront effacées.')) return;
  b.disabled = true;
  try {
    if (a === 'effacer') await api.annulerDepense(id);
    else if (a === 'garder') { await api.garder(id); mot('Pièce gardée 48 heures.'); }
    else if (a === 'supprimer') await api.supprimer(p);
    else { await api.statut(id, p.statut, a); mot(a === 'vendu' ? `${euros(p.prix)} de plus dans la cagnotte.` : 'Pièce remise en vente.'); }
  } catch (x) { souci(x); }
  await charger();
});
$('#onglets').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b) { onglet = b.dataset.o; montrer(); $(`[data-o=${onglet}]`).focus(); } });
$('#ajouter').addEventListener('click', () => formulaire());
$('#depenser').addEventListener('click', depense);
$('#sortir').addEventListener('click', async () => {
  try { const a = await Promise.race([abonnement(), new Promise(r => setTimeout(r, 1500))]); if (a) { await api.taire(a.endpoint); await a.unsubscribe(); } } catch { } // plus d'alerte sur un téléphone déconnecté
  api.deconnexion(); d = { pieces: [], reservations: [], depenses: [] }; $('#lignes').replaceChildren(); entree(); alertes(); });
$('#connexion').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector('button'), err = f.querySelector('.erreur'); err.textContent = ''; b.disabled = true;
  try { await api.connexion(f.email.value.trim(), f.passe.value); f.reset(); entree(); alertes(); await charger(); } catch (x) { err.textContent = x.message; }
  b.disabled = false;
});
$('#essai').hidden = !ESSAI; $('#demo').hidden = !CONFIG.maquette;
if (entree()) charger();
alertes();
const relire = () => { if (!document.hidden && !boite.open && api.connecte()) charger(); };
setInterval(relire, 60000); document.addEventListener('visibilitychange', relire);

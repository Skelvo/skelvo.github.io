// Page « Commentaires » de l'appli (demande d'Axoo du 29 décembre 2026) : tous les comptes au même endroit, d'abord ceux qui attendent sa réponse.
// Sous chaque commentaire à répondre, une réponse déjà écrite : un bouton la copie et ouvre le réseau, Axoo colle et envoie lui-même.
// Lecture seule : « Répondre » ouvre le commentaire ou la vidéo sur le réseau. Les textes viennent d'inconnus : toujours posés en textContent, jamais gardés sur l'appareil.
{
const CO = { qdpdaily: ["qdp", "QDP Daily", "icone-192.png"], splitlings: ["splitlings", "Splitlings", "splitlings.jpg"], remonte: ["remonte", "Remonte", "remonte.jpg"], versio: ["versio", "Versio", "versio.jpg"], cavale: ["cavale", "Cavale", "cavale.jpg"] };
const RE = { youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok" };
const lienSur = u => /^https:\/\/www\.(youtube\.com|instagram\.com|tiktok\.com)\/[^\s]*$/.test(u || "") ? u : "";
const el = (t, o = {}, ...e) => { const x = Object.assign(document.createElement(t), o); x.append(...e.filter(y => y != null)); return x; };
const depuis = t => { const m = Math.max(1, Math.round((Date.now() - Date.parse(t)) / 6e4)); return m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : m < 43200 ? `il y a ${Math.round(m / 1440)} j` : "le " + new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }); };
let data = null, boite, bouton, compte = "tous", quoi = "attend", lu = 0, enCours = false, rate = false, relit = false, aide = "";
const copies = new Set(), cle = f => f.id + f.dernier;
// Copie tout de suite, dans le geste même : sur iPhone, la copie doit être finie avant que TikTok ou Instagram prenne l'écran
const copier = t => {
  const z = el("textarea", { value: t, readOnly: true }); z.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px"; document.body.append(z); z.focus({ preventScroll: true }); z.select(); z.setSelectionRange(0, t.length);
  let ok = false; try { ok = document.execCommand("copy"); } catch {} z.remove(); return ok;
};
// En attendant la réponse écrite par Claude (trois passages par jour) : une réponse neutre, qui va partout. Rien pour une question, elle mérite mieux.
const rapide = f => {
  const x = (f.reponses.at(-1) || f).texte.trim(); if (/\?/.test(x)) return "";
  if (!/\p{L}{2}/u.test(x)) return "🙏❤️";
  const fr = /[éèêàçùœ]|\b(le|la|les|un|une|des|est|et|tu|je|j'|c'|il|elle|pas|pour|trop|bien|avec|merci|mdr+|ptdr|quoi|mais|que|qui)(?![\p{L}])/iu.test(x), bien = /\b(bien|bravo|super|génial|excellent|adore|cool|nice|love|amazing|great|awesome|best|wow|incroyable|merci|thanks)(?!\p{L})|[❤🔥😍👏🙌]/iu.test(x);
  return fr ? (bien ? "Merci, ça fait trop plaisir 🙏" : "Merci d'avoir regardé 🙏") : bien ? "Thank you, that means a lot 🙏" : "Thanks for watching 🙏";
};
const duCompte = f => CO[f.c] && (compte === "tous" || CO[f.c][0] === compte);
function compter(){
  const n = data ? data.fils.filter(f => CO[f.c] && f.attend).length : 0;
  const p = bouton.querySelector(".past"); p.hidden = !n; p.textContent = n > 99 ? "99+" : n; bouton.setAttribute("aria-label", "Commentaires" + (n ? `, ${n} à répondre` : ""));
}
const message = (x, premier) => el("div", { className: "mot" + (x.moi ? " moi" : "") }, el("small", { textContent: [x.moi ? "Toi" : x.auteur || (premier ? "Quelqu'un" : "Réponse"), depuis(x.le)].join(", ") }), el("p", { textContent: x.texte || "(sans texte)" }));
async function marquer(f, vu, b){
  b.disabled = true;
  try { if (await window.envois.commentaireVu(f.id, vu) !== true) throw Error("refus"); f.attend = !vu; f.passe = vu; aide = ""; }
  catch { aide = "Pas enregistré, réessaie."; }
  dessiner();
}
function carte(f){
  const c = CO[f.c], lien = lienSur(f.lien), r = f.reponses, caches = Math.max(0, r.length - 3);
  const agir = el("div", { className: "r" });
  const vite = f.attend && f.prop == null ? rapide(f) : "", prop = f.attend && f.prop ? f.prop : vite, go = async (e, ouvre) => {
    if (copier(prop)) { copies.add(cle(f)); aide = ""; setTimeout(dessiner, 300); return; }
    if (ouvre) e.preventDefault();   // jamais ouvrir le réseau sans la réponse copiée
    try { await navigator.clipboard.writeText(prop); copies.add(cle(f)); aide = ouvre ? "Réponse copiée. Rappuie pour ouvrir." : ""; } catch { aide = "La copie n'a pas marché. Appuie longtemps sur la réponse pour la copier."; } dessiner(); };
  if (lien && prop){ const a = el("a", { className: "b go", href: lien, target: "_blank", rel: "noopener", textContent: "Copier et ouvrir " + RE[f.r] }); a.onclick = e => go(e, true); agir.append(a); }
  else if (lien) agir.append(el("a", { className: "b" + (f.attend ? " go" : ""), href: lien, target: "_blank", rel: "noopener", textContent: f.attend ? "Répondre sur " + RE[f.r] : "Voir sur " + RE[f.r] }));
  if (f.attend){ const b = el("button", { type: "button", className: "b", textContent: "C'est répondu" }); b.onclick = () => marquer(f, true, b); agir.append(b); }
  if (f.attend || f.passe){ const b = el("button", { type: "button", className: "b", textContent: f.attend ? "Pas besoin" : "Remettre à répondre" }); b.onclick = () => marquer(f, f.attend, b); agir.append(b); }
  return el("article", { className: "com" }, el("div", { className: "tcom" }, el("img", { src: c[2], alt: "" }), el("div", {}, el("b", { textContent: `${c[1]} sur ${RE[f.r]}` }), el("small", { textContent: f.titre }))),
    message(f, true), caches ? el("small", { className: "note", textContent: caches > 1 ? `${caches} réponses avant` : "1 réponse avant" }) : null, ...r.slice(-3).map(x => message(x)),
    prop ? el("div", { className: "prop" }, el("small", { textContent: copies.has(cle(f)) ? "Réponse copiée, tu n'as plus qu'à coller" : vite ? "Réponse rapide, en attendant une réponse sur mesure" : "Réponse proposée" }), el("p", { textContent: prop })) : f.attend ? el("small", { className: "note", textContent: f.prop === "" ? "Mieux vaut l'ignorer." : "Réponse en préparation." }) : null, agir);
}
function manque(){
  if (!data) return [];
  return Object.entries(RE).flatMap(([r, nom]) => {
    const comptes = Object.keys(CO).filter(c => compte === "tous" || CO[c][0] === compte).filter(c => r === "youtube" || c !== "cavale").filter(c => r !== "tiktok" || c !== "versio"), e = comptes.map(c => ({ c, e: data.etat.find(x => x.c === c && x.r === r) }));
    const jamais = e.filter(x => !x.e?.maj), panne = e.filter(x => x.e?.maj && x.e.refus), noms = l => l.length === comptes.length && l.length > 1 ? "" : " pour " + l.map(x => CO[x.c][1]).join(" et ");
    return [...(jamais.length ? [`${nom} : pas encore lu${noms(jamais)}.`] : []), ...(panne.length ? [`${nom} : la dernière lecture a raté${noms(panne)}, la liste peut être en retard.`] : [])];
  });
}
function dessiner(){
  compter(); if (!boite || boite.hidden) return;
  if (compte === "pompon") return boite.replaceChildren(el("p", { textContent: "Pas de commentaires sur Pompon : YouTube les coupe sur les vidéos pour enfants." }));
  if (!data) return boite.replaceChildren(el("p", { textContent: rate ? "Les commentaires ne se chargent pas. Vérifie ta connexion, je réessaie tout seul." : "Je lis tes commentaires…" }));
  const tous = data.fils.filter(duCompte), attend = tous.filter(f => f.attend), vus = quoi === "attend" ? attend : tous;
  const seg = el("div", { className: "seg", role: "group", ariaLabel: "Quels commentaires" }, ...[["attend", `À répondre (${attend.length})`], ["tous", `Tous (${tous.length})`]].map(([v, t]) => { const b = el("button", { type: "button", textContent: t }); b.setAttribute("aria-pressed", quoi === v); b.onclick = () => { quoi = v; dessiner(); }; return b; }));
  const infos = manque(), lus = data.etat.filter(x => x.r !== "tiktok" && x.maj && CO[x.c]).map(x => x.maj).sort(), maj = el("button", { type: "button", className: "b", textContent: relit ? "Je cherche…" : "Actualiser", disabled: relit }); maj.onclick = () => relire();
  if (compte === "tous" || compte === "versio") infos.push("TikTok ne donne pas les commentaires de Versio.");
  if (compte !== "versio" && compte !== "cavale") infos.push("Ceux de TikTok arrivent avec du retard, et il peut en manquer.");
  boite.replaceChildren(seg, el("div", { className: "maj" }, el("small", { textContent: lus.length ? "Instagram et YouTube lus " + depuis(lus[0]) : "" }), maj), ...(aide ? [el("p", { role: "alert", textContent: aide })] : []), ...(rate ? [el("p", { className: "note", textContent: "Pas de connexion : ce sont les derniers commentaires reçus." })] : []),
    ...(vus.length ? vus.map(carte) : [el("p", { textContent: quoi === "attend" ? "Rien à répondre." : "Aucun commentaire pour l'instant." })]),
    ...(infos.length ? [el("p", { className: "note", textContent: infos.join(" ") })] : []));
}
async function lire(){
  if (enCours || document.hidden || !window.envois?.commentaires || Date.now() - lu < (rate ? 3e4 : 3 * 6e4)) return; enCours = true; lu = Date.now();
  try { const d = await window.envois.commentaires(); if (!d) throw Error("refus"); data = d; rate = false; } catch (e) { console.warn(e); rate = true; } finally { enCours = false; }
  dessiner();
}
// Demande un relevé tout de suite (au plus un par minute, la base s'en assure), puis relit la liste
async function relire(){
  if (relit || !window.envois?.commentairesRelire) return; relit = true; dessiner();
  try { if (await window.envois.commentairesRelire()) await new Promise(f => setTimeout(f, 8000)); } catch (e) { console.warn(e); }
  relit = false; lu = 0; await lire(); dessiner();
}
window.commentaires = { afficher(b, bt, oui, c){ const ouvre = oui && (!boite || boite.hidden), change = !boite || b.hidden === oui || c !== compte; boite = b; bouton = bt; b.hidden = !oui; compte = c; if (change) dessiner(); lire(); if (ouvre) relire(); } };
// En revenant de YouTube ou d'Instagram, on relit
addEventListener("visibilitychange", () => { if (!document.hidden && bouton){ if (boite.hidden) lire(); else relire(); } }); addEventListener("online", () => { lu = 0; if (bouton) lire(); }); setInterval(() => bouton && lire(), 60000);
}

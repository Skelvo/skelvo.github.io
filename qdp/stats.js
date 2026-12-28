// Page « Stats » de l'appli : le total des trois plateformes, chaque profil par plateforme, puis YouTube jour par jour.
// Instagram est lu tout seul, TikTok aussi mais par Buffer, qui ne donne un nouveau chiffre qu'environ une fois par jour. À défaut, ce sont les captures d'Axoo (table qdp_captures). La date du relevé est toujours affichée.
// Chiffres bruts lus par window.envois.stats() (fonction Supabase qdp_courbes). Rien n'est inventé : un jour que YouTube
// n'a pas encore séparé est une moyenne, montrée comme telle, et remplacée toute seule par le vrai chiffre.
{
const CH = { qdp: ["qdpdaily", "QDP Daily", "icone-192.png"], splitlings: ["splitlings", "Splitlings", "splitlings.jpg"], remonte: ["remonte", "Remonte", "remonte.jpg"], versio: ["versio", "Versio", "versio.jpg"], pompon: ["pompon", "Pompon", "pompon.jpg"], cavale: ["cavale", "Cavale", "cavale.jpg"] };
const PF = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram" };
const jourPlus = (j, n) => { const d = new Date(j + "T12:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ecart = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
// Pour une chaîne et une mesure (vues ou likes) : { jour: { v, estime } }
function parJour(d, c, k){
  const A = {}, r = {}, R = d.releves.filter(x => x.c === c); for (const x of d.jours) if (x.c === c) A[x.j] = x[k] || 0;
  if (!R.length){ for (const j in A) r[j] = { v: A[j] }; return r; }
  const F = R[0].j; let connu = 0; for (const j in A) if (j < F){ r[j] = { v: A[j] }; connu += A[j]; }
  // entre le dernier jour détaillé par YouTube et notre premier relevé, on ne connaît que la somme
  const reste = Math.max(0, (R[0][k] || 0) - connu), fin = Object.keys(A).filter(j => j < F).sort().at(-1), flou = [];
  for (let j = fin ? jourPlus(fin, 1) : F; j < F; j = jourPlus(j, 1)) if (j >= (d.debuts[c] || F)) flou.push(j); else r[j] = { v: 0 };
  partager([...flou, F], reste);
  for (let i = 1; i < R.length; i++){ const l = []; for (let j = jourPlus(R[i - 1].j, 1); j <= R[i].j; j = jourPlus(j, 1)) l.push(j); partager(l, R[i][k === "vues" ? "dv" : "dl"] || 0); }
  function partager(l, n){ const p = Math.floor(n / l.length); l.forEach((j, i) => r[j] = { v: i === l.length - 1 ? n - p * (l.length - 1) : p, ...(l.length > 1 ? { estime: true } : {}) }); }
  return r;
}
function calculer(d, k){
  const s = {}, tous = new Set(); for (const c in CH){ s[c] = parJour(d, CH[c][0], k); for (const j in s[c]) if (s[c][j].v > 0) tous.add(j); }
  const l = [...tous].sort(), jours = []; if (!l.length) return { jours, series: {} };
  const fin = d.releves.map(x => x.j).sort().at(-1) || l.at(-1); for (let j = l[0]; j <= fin; j = jourPlus(j, 1)) jours.push(j);
  const series = {}; for (const c in s){ let t = 0; series[c] = jours.map(j => ({ jour: s[c][j]?.v || 0, estime: !!s[c][j]?.estime, total: t += s[c][j]?.v || 0 })); }
  return { jours, series };
}
// Dernier total connu, par chaîne et par plateforme. YouTube et Instagram sont relus toutes les 10 minutes, TikTok environ une fois par jour ; une plateforme sans chiffre reste absente, jamais zéro.
function plateformes(d){
  const t = {}; for (const c in CH){ const id = CH[c][0], y = d.releves.filter(x => x.c === id).at(-1); t[c] = {};
    if (y) t[c].youtube = { vues: calculer(d, "vues").series[c]?.at(-1)?.total ?? y.vues, le: d.maj, abonnes: d.abonnes?.[id] };
    for (const x of d.autres?.totaux || []) if (x.c === id && PF[x.r]) t[c][x.r] = x; }
  return t;
}
if (typeof window === "undefined") Object.assign(globalThis, { calculerStats: calculer, plateformesStats: plateformes });
else {
const nb = n => Math.round(n).toLocaleString("fr-FR"), NS = "http://www.w3.org/2000/svg";
const el = (t, o = {}, ...e) => { const x = Object.assign(document.createElement(t), o); x.append(...e); return x; };
const svg = (t, a, ...e) => { const x = document.createElementNS(NS, t); for (const k in a) x.setAttribute(k, a[k]); x.append(...e); return x; };
const garde = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, ranger = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let data = garde("qdp-stats", null), reglage = { mode: "total", mesure: "vues", duree: 0, ou: "tout", ...garde("qdp-stats-vue", {}) }, boite, compte = "tous", lu = 0, enCours = false, rate = false, vu = false, large = 0;
const jolie = j => new Date(j + "T12:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }).replace(/ 1 /, " 1er ");
const court = j => new Date(j + "T12:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const aujourdhui = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
const choix = (nom, cle, options) => el("div", { className: "seg", role: "group", ariaLabel: nom }, ...options.map(([v, t]) => { const b = el("button", { type: "button", textContent: t }); b.setAttribute("aria-pressed", reglage[cle] === v); b.onclick = () => { reglage[cle] = v; ranger("qdp-stats-vue", reglage); vu = false; dessiner(); }; return b; }));
function graduer(max){ if (max <= 0) return [0, 1]; const p = 10 ** Math.floor(Math.log10(max / 3)), pas = Math.max(1, [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x * 3.6 >= max)), l = []; for (let v = 0; v < max + pas * .999; v += pas) l.push(v); return l; }
const axe = v => v >= 1e6 ? (v / 1e6).toLocaleString("fr-FR") + " M" : v >= 1e4 ? (v / 1e3).toLocaleString("fr-FR") + " k" : nb(v);
function dessiner(){
  if (!boite || boite.hidden) return; large = boite.clientWidth;
  if (!data) return boite.replaceChildren(el("p", { textContent: rate ? "Les stats ne se chargent pas. Vérifie ta connexion, je réessaie tout seul." : "Je lis tes stats…" }));
  const k = reglage.mesure, mot = k === "vues" ? "vues" : "j'aime", tout = calculer(data, k), long = tout.jours.length > 8;
  if (!tout.jours.length) return boite.replaceChildren(el("p", { textContent: "Pas encore de chiffres." }));
  // Un compte tout neuf n'apparaît dans « Tous » qu'avec son premier chiffre
  const aDesChiffres = c => [...data.releves, ...(data.autres?.totaux || [])].some(x => x.c === CH[c][0]);
  if (compte !== "tous" && !aDesChiffres(compte)) return boite.replaceChildren(el("p", { textContent: `Pas encore de chiffres pour ${CH[compte][1]} : ils arriveront avec la première vidéo en ligne.` }));
  const d = long && reglage.duree ? Math.max(0, tout.jours.length - reglage.duree) : 0, jours = tout.jours.slice(d);
  const lesCh = Object.keys(CH).filter(c => compte === "tous" ? aDesChiffres(c) : c === compte), S = Object.fromEntries(lesCh.map(c => [c, tout.series[c].slice(d)])), m = reglage.mode, fin = jours.length - 1, seul = lesCh.length === 1;
  // En haut, le global : toutes les plateformes réunies, puis chaque profil
  const T = plateformes(data), reseaux = Object.keys(PF), somme = l => l.reduce((a, x) => a + (x?.vues || 0), 0), env = l => l.some(x => x?.arrondi) ? "≈ " : "", jourMeme = x => x.toDateString() === new Date().toDateString(), moment = (t, heure) => { const x = new Date(t); return heure && jourMeme(x) ? "à " + x.toLocaleTimeString("fr-FR", { hour: "numeric", minute: "2-digit" }).replace(/^0(?=\d)/, "").replace(":", " h ") : "du " + court(x.toLocaleDateString("en-CA")); };
  const barre = l => { const b = el("div", { className: "part", ariaHidden: "true" }); for (const r of reseaux) if (l[r]?.vues){ const i = el("i", { className: r }); i.style.flexGrow = l[r].vues; b.append(i); } return b; };
  const detail = (l, date) => el("div", { className: "pfs" }, ...reseaux.map(r => { const x = l[r]; return el("div", {}, el("span", { className: "pf" }, el("i", { className: r }), PF[r]), el("b", { textContent: x ? (x.arrondi ? "≈ " : "") + nb(x.vues) : "?" }), el("small", { textContent: !x ? "pas de chiffre" : date ? r === "youtube" || !x.main ? "relevé " + moment(x.le, true) : "capture " + moment(x.le).slice(3) : x.abonnes == null ? "" : x.abonnes + (x.abonnes > 1 ? " abonnés" : " abonné") })); }));
  const reunir = {}; for (const r of reseaux){ const l = lesCh.map(c => T[c][r]).filter(Boolean); if (l.length) reunir[r] = { vues: somme(l), arrondi: l.some(x => x.arrondi), main: l.some(x => x.main), le: l.map(x => x.le).sort()[0], abonnes: seul ? l[0].abonnes : null }; }
  const captures = reseaux.filter(r => reunir[r]?.main), directs = reseaux.filter(r => r === "youtube" || r !== "tiktok" && reunir[r] && !reunir[r].main), lent = reunir.tiktok && !reunir.tiktok.main, lister = l => l.map(r => PF[r]).join(" et ");
  const toutes = Object.values(reunir), manque = reseaux.filter(r => !reunir[r]);
  // Les vues venues de la pub restent dans le total, mais on dit toujours ce qu'il vaut sans elles (demande d'Axoo du 27 décembre 2026)
  const sansPub = l => { const p = l.reduce((a, x) => a + (x.pub || 0), 0); return p ? [el("small", { className: "pub", textContent: `${env(l)}${nb(somme(l) - p)} sans la vidéo en pub` })] : []; };
  const global = el("section", { className: "global" }, el("p", {}, el("b", { className: "gros", textContent: env(toutes) + nb(somme(toutes)) }), el("span", { textContent: `vues en tout${seul ? " pour " + CH[lesCh[0]][1] : ""}${manque.length ? ", sans " + manque.map(r => PF[r]).join(" ni ") : ""}` }), ...sansPub(lesCh.flatMap(c => Object.values(T[c])))), barre(reunir), detail(reunir, true));
  const profils = seul ? [el("p", { className: "note", textContent: "Abonnés : " + reseaux.filter(r => T[lesCh[0]][r]?.abonnes != null).map(r => `${T[lesCh[0]][r].abonnes} sur ${PF[r]}`).join(", ") + "." })] : [el("h2", { textContent: "Par profil" }), ...lesCh.map(c => el("section", { className: "profil " + c }, el("div", { className: "nom" }, el("img", { src: CH[c][2], alt: "" }), el("span", { textContent: CH[c][1] }), el("b", { textContent: env(Object.values(T[c])) + nb(somme(Object.values(T[c]))) })), barre(T[c]), detail(T[c]), ...sansPub(Object.values(T[c])))) ];
  // YouTube jour par jour : les cartes suivent le jour touché sur le graphique
  const gros = el("b"), sous = el("span"), date = el("p", { className: "le" });
  const cartes = lesCh.map(c => { const t = el("b"), p = el("span"), a = data.abonnes?.[CH[c][0]];
    return { c, t, p, e: el("div", { className: "ch " + c }, el("div", { className: "nom" }, el("img", { src: CH[c][2], alt: "" }), CH[c][1]), t, p, el("small", { textContent: a == null ? "" : a + (a > 1 ? " abonnés" : " abonné") })) }; });
  const total = i => lesCh.reduce((s, c) => s + S[c][i].total, 0), jour = i => lesCh.reduce((s, c) => s + S[c][i].jour, 0);
  const montrer = i => { const h = jours[i] === aujourdhui(), est = lesCh.some(c => S[c][i].estime);
    date.textContent = (h ? "Aujourd'hui, " : "") + jolie(jours[i]); date.textContent = date.textContent[0].toUpperCase() + date.textContent.slice(1);
    gros.textContent = nb(total(i)); sous.textContent = ` ${mot} au total, dont ${est ? "environ " : ""}${nb(jour(i))} ${h ? "aujourd'hui" : "ce jour-là"}`;
    for (const x of cartes){ const v = S[x.c][i]; x.t.textContent = nb(m === "total" ? v.total : v.jour); x.p.textContent = m === "total" ? (v.estime ? "≈ +" : "+") + nb(v.jour) + (h ? " auj." : "") : v.estime ? "≈ moyenne" : h ? "aujourd'hui" : "ce jour"; } };
  // Le graphique
  const L = Math.max(280, large - 26), H = Math.min(340, Math.max(250, L * .72)), g = 42, dr = 30, ha = 16, ba = 30, pts = jours.map((_, i) => i);
  const avant = m === "total" && d === 0;   // la courbe du total part de zéro, la veille du premier jour
  const n = jours.length + (avant ? 1 : 0), x = i => g + (n === 1 ? (L - g - dr) / 2 : (i + (avant ? 1 : 0)) * (L - g - dr) / (n - 1));
  const max = Math.max(1, ...lesCh.flatMap(c => S[c].map(v => v[m]))), gr = graduer(max), haut = gr.at(-1), y = v => ha + (H - ha - ba) * (1 - v / haut);
  const s = svg("svg", { viewBox: `0 0 ${L} ${H}`, width: L, height: H, tabindex: 0, role: "img", "aria-label": `${mot} ${m === "total" ? "au total" : "par jour"}, du ${jolie(jours[0])} au ${jolie(jours[fin])}. Les chiffres sont dans le tableau plus bas.` });
  for (const v of gr) s.append(svg("line", { x1: g, x2: L - dr + 6, y1: y(v), y2: y(v), class: "gr" }), svg("text", { x: g - 8, y: y(v) + 4, class: "ax", "text-anchor": "end" }, axe(v)));
  const pasX = Math.max(1, Math.ceil(jours.length * 52 / (L - g - dr))); for (const i of pts) if ((fin - i) % pasX === 0) s.append(svg("text", { x: x(i), y: H - 8, class: "ax", "text-anchor": "middle" }, court(jours[i])));
  const curseur = svg("line", { y1: ha, y2: H - ba, class: "cu" }); s.append(curseur);
  const ronds = {}, bouts = lesCh.map(c => ({ c, y: y(S[c][fin][m]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < bouts.length; i++) bouts[i].y = Math.max(bouts[i].y, bouts[i - 1].y + 25);   // les logos ne se couvrent jamais
  { const v = c => y(S[c][fin][m]), dec = bouts.reduce((a, b) => a + b.y - v(b.c), 0) / bouts.length; if (dec > 0) for (const b of bouts) b.y = Math.max(ha - 4, b.y - dec); for (let i = 1; i < bouts.length; i++) bouts[i].y = Math.max(bouts[i].y, bouts[i - 1].y + 25); }
  { const bas = bouts.at(-1).y - (H - ba); if (bas > 0) for (let i = bouts.length - 1, lim = H - ba; i >= 0; i--){ bouts[i].y = Math.min(bouts[i].y, lim); lim = bouts[i].y - 25; } }
  for (const c of lesCh){
    const P = [...(avant ? [[x(-1), y(0), false]] : []), ...pts.map(i => [x(i), y(S[c][i][m]), S[c][i].estime])], G = svg("g", { class: c });
    if (seul) G.append(svg("path", { class: "aire", d: `M${P[0][0]},${y(0)}L` + P.map(p => p[0] + "," + p[1]).join("L") + `L${P.at(-1)[0]},${y(0)}Z` }));
    // trait plein = chiffre de YouTube, pointillé = moyenne en attendant le vrai chiffre
    for (let i = 1, a = 0; i < P.length; i++) if (i === P.length - 1 || P[i + 1][2] !== P[i][2]){ G.append(svg("path", { class: "co" + (P[i][2] ? " es" : ""), ...(P[i][2] ? {} : { pathLength: 1 }), d: "M" + P.slice(a, i + 1).map(p => p[0] + "," + p[1]).join("L") })); a = i; }
    G.append(ronds[c] = svg("circle", { r: 5, class: "ro" })); s.append(G);
  }
  for (const b of bouts){ const id = "rond-" + b.c, X = L - dr / 2 + 1; s.append(svg("clipPath", { id }, svg("circle", { cx: X, cy: b.y, r: 10 })), svg("g", { class: b.c }, svg("circle", { cx: X, cy: b.y, r: 12, class: "an" }), svg("image", { href: CH[b.c][2], x: X - 10, y: b.y - 10, width: 20, height: 20, "clip-path": `url(#${id})` }))); }
  let ici = fin; const aller = i => { ici = Math.max(0, Math.min(fin, i)); curseur.setAttribute("x1", x(ici)); curseur.setAttribute("x2", x(ici)); curseur.style.opacity = ici === fin ? 0 : 1; for (const c of lesCh){ ronds[c].setAttribute("cx", x(ici)); ronds[c].setAttribute("cy", y(S[c][ici][m])); } montrer(ici); };
  const viser = e => { const r = s.getBoundingClientRect(), X = (e.clientX - r.left) * L / r.width; aller(pts.reduce((a, i) => Math.abs(x(i) - X) < Math.abs(x(a) - X) ? i : a, fin)); };
  s.onpointerdown = s.onpointermove = viser; s.onpointerleave = e => { if (e.pointerType === "mouse") aller(fin); };
  s.onkeydown = e => { const p = { ArrowLeft: ici - 1, ArrowRight: ici + 1, Home: 0, End: fin }[e.key]; if (p === undefined) return; e.preventDefault(); aller(p); };
  aller(fin); if (!vu) s.classList.add("trace"); vu = true;
  const flous = jours.filter((_, i) => lesCh.some(c => S[c][i].estime)), note = [];
  if (flous.length) note.push(`${flous.map(court).join(" et ")} : YouTube n'a pas encore séparé ces jours. En pointillé, c'est leur moyenne. Le vrai chiffre arrivera tout seul.`);
  // Les vidéos qui marchent le mieux
  const ou = reglage.ou, tries = [...data.videos.map(v => ({ ...v, r: "youtube" })), ...(data.autres?.videos || [])].filter(v => lesCh.some(c => CH[c][0] === v.c) && v.vues != null && (ou === "tout" || v.r === ou)).sort((a, b) => b.vues - a.vues), vids = [...tries.filter(v => !v.pub).slice(0, 5), ...tries.filter(v => v.pub)], top = vids[0]?.vues || 1;
  const liste = el("ol", { className: "top" }, ...vids.map(v => { const c = lesCh.find(c => CH[c][0] === v.c), b = el("i", { className: c }); if (v.pub) b.hidden = true; else b.style.width = Math.max(1, v.vues / top * 100) + "%";
    const t = [el("img", { src: CH[c][2], alt: CH[c][1] }), el("span", {}, el("span", { className: "ti", textContent: v.titre }), ...(ou === "tout" || v.pub ? [el("small", { textContent: PF[v.r] + (v.pub ? ", avec de la pub : hors classement" : "") })] : []), el("span", { className: "ba" }, b)), el("b", { textContent: (v.arrondi ? "≈ " : "") + nb(v.vues) })];
    return el("li", {}, /^https:\/\/www\.(youtube\.com\/shorts\/[\w-]+|instagram\.com\/reel\/[\w-]+\/|tiktok\.com\/@[\w.]+\/video\/\d+)$/.test(v.lien || "") ? el("a", { href: v.lien, target: "_blank", rel: "noopener" }, ...t) : el("div", {}, ...t)); }));
  const tab = el("table", {}, el("thead", {}, el("tr", {}, el("th", { textContent: "Jour" }), ...lesCh.map(c => el("th", {}, lesCh.length > 3 ? el("img", { src: CH[c][2], alt: CH[c][1] }) : CH[c][1])))), el("tbody", {}, ...pts.toReversed().map(i => el("tr", {}, el("th", { textContent: court(jours[i]) }), ...lesCh.map(c => el("td", { textContent: (S[c][i].estime ? "≈ " : "") + nb(S[c][i].jour) }))))));
  const ouvert = boite.querySelector("details")?.open, det = el("details", { className: "ag" }, el("summary", { textContent: `Les ${mot} de chaque jour` }), tab); det.open = !!ouvert;
  const cadre = el("div", { className: "cadre" }); cadre.append(s);
  boite.replaceChildren(global, ...profils, el("h2", { textContent: "YouTube, jour par jour" }), el("div", { className: "tete" }, date, el("p", {}, gros, sous)), el("div", { className: "chs" }, ...cartes.map(x => x.e)),
    el("div", { className: "segs" }, choix("Affichage", "mode", [["total", "Au total"], ["jour", "Par jour"]]), choix("Mesure", "mesure", [["vues", "Vues"], ["likes", "J'aime"]]), ...(long ? [choix("Période", "duree", [[7, "7 jours"], [30, "30 jours"], [0, "Tout"]])] : [])),
    cadre, el("p", { className: "note", textContent: ["Glisse ton doigt sur la courbe pour voir un jour.", ...note].join(" ") }),
    det, el("h2", { textContent: "Les plus vues" }), choix("Plateforme", "ou", [["tout", "Toutes"], ...Object.entries(PF)]), liste,
    el("p", { className: "note", textContent: `${lister(directs)} se ${directs.length > 1 ? "mettent" : "met"} à jour toutes les 10 minutes${rate ? " (pas de connexion, ce sont les derniers chiffres reçus)" : ""}. ${lent ? "TikTok ne donne ses chiffres qu'environ une fois par jour. " : ""}${captures.length ? `${lister(captures)} ${captures.length > 1 ? "viennent" : "vient"} de tes captures : ça bouge quand tu en envoies de nouvelles. ` : ""}La courbe, c'est YouTube seulement. « ≈ » veut dire arrondi.` }));
}
async function lire(){
  if (enCours || !boite || boite.hidden || document.hidden || Date.now() - lu < 5 * 60000) return; enCours = true;
  try { const d = await window.envois.stats(); if (!d) throw Error("refus"); lu = Date.now(); rate = false; if (JSON.stringify(d) !== JSON.stringify(data)){ data = d; ranger("qdp-stats", d); } dessiner(); }
  catch (e) { console.warn(e); rate = true; dessiner(); } finally { enCours = false; }
}
window.stats = { afficher(b, oui, c){ const change = !boite || b.hidden === oui || c !== compte; boite = b; b.hidden = !oui; compte = c; if (!oui || !change) return; vu = false; dessiner(); lire(); } };
addEventListener("resize", () => { if (boite && !boite.hidden && boite.clientWidth !== large) dessiner(); });
addEventListener("visibilitychange", lire); addEventListener("online", () => { lu = 0; lire(); }); setInterval(lire, 60000);
}
}

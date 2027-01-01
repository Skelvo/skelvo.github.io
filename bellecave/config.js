// Réglages du site. Tant que `base` est vide, le site tourne en mode essai :
// des exemples s'affichent et tout reste dans le navigateur de la personne.
export const CONFIG = {
  maquette: true,    // affiche le bandeau de maquette ; passer à false à l'ouverture
  base: 'https://aitbhskkwoqmoqfpogph.supabase.co',          // adresse du projet Supabase, ex. https://xxxx.supabase.co
  cle: 'sb_publishable_84rSs3LwBpdWs4qbPd5zkA_dOh-ci4s',           // clé publique (sb_publishable_…), jamais la clé secrète
  telephone: '05 59 46 30 60',     // téléphone du comptoir, affiché aux garages
  adresse: '36 chemin de Sabalce, zone de Donzacq, 64100 Bayonne',       // adresse de retrait
  horaires: 'Lundi au vendredi, 7 h 30 à 12 h et 13 h 30 à 18 h. Samedi, 8 h à 12 h et 14 h à 17 h.',      // ex. Lundi au vendredi, 8 h à 12 h et 14 h à 18 h
};

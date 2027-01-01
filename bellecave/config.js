// Réglages du site. Tant que `base` est vide, le site tourne en mode essai :
// des exemples s'affichent et tout reste dans le navigateur de la personne.
export const CONFIG = {
  maquette: true,    // affiche le bandeau de maquette ; passer à false à l'ouverture
  base: 'https://aitbhskkwoqmoqfpogph.supabase.co',          // adresse du projet Supabase, ex. https://xxxx.supabase.co
  cle: 'sb_publishable_84rSs3LwBpdWs4qbPd5zkA_dOh-ci4s',           // clé publique (sb_publishable_…), jamais la clé secrète
  // Scanette : code-barres vers référence. Clé publique, lecture seule depuis ce site.
  scanette: { base: 'https://crlajjxiztvlkveitjpy.supabase.co', cle: 'sb_publishable_xxdT_igdGriNkQeM28vhzQ_6q3AI7SU' },
  telephone: '05 59 46 30 60',     // téléphone du comptoir, affiché aux garages
  adresse: '36 chemin de Sabalce, zone de Donzacq, 64100 Bayonne',       // adresse de retrait
  horaires: [        // [jours, heures affichées, numéros des jours (0 = dimanche), plages pour choisir l'heure de passage]
    ['Lundi au vendredi', '7 h 30 à 12 h, 13 h 30 à 18 h', [1, 2, 3, 4, 5], [['7:30', '12:00'], ['13:30', '18:00']]],
    ['Samedi', '8 h à 12 h, 14 h à 17 h', [6], [['8:00', '12:00'], ['14:00', '17:00']]],
    ['Dimanche', 'Fermé', [0], []],
  ],
  // Les jours fériés sont fermés automatiquement. Ajouter ici les autres fermetures : ['2027-08-02', '2027-08-03']
  fermetures: [],
};

// commun/api/garde.js - ce que l'assistant et le formulaire de contact verifient
// avant de travailler : d'ou vient la requete, et a quel rythme.

const ORIGINES_DES_SITES = new Set([
  'https://french-names-australia.vercel.app',
  'https://www.frenchplacenames.au',
  'https://frenchplacenames.au',
  'https://www.frenchplacenames.com',
  'https://frenchplacenames.com',
  'https://flinders-place-names.vercel.app',
  'https://www.flindersplacenames.au',
  'https://flindersplacenames.au',
]);

function lisAdresse(valeur) {
  try {
    return new URL(valeur);
  } catch {
    return null;
  }
}

/**
 * L'origine de la requete si c'est l'un des deux sites, sinon null.
 *
 * Une page servie par l'hote meme qui repond est toujours chez elle : cela
 * couvre les apercus de Vercel et le serveur local sans les enumerer.
 *
 * Ce controle ecarte les autres sites web, pas un script : celui-ci ecrit
 * l'en-tete Origin qu'il veut. C'est le limiteur qui borne la depense.
 */
export function origineAutorisee(req) {
  for (const valeur of [req.headers.origin, req.headers.referer]) {
    const adresse = lisAdresse(valeur);
    if (!adresse) continue;
    if (ORIGINES_DES_SITES.has(adresse.origin) || adresse.host === req.headers.host) {
      return adresse.origin;
    }
  }
  return null;
}

/** L'adresse du visiteur. Vercel pose lui-meme x-forwarded-for. */
export function adresseClient(req) {
  const relais = req.headers['x-forwarded-for'];
  if (typeof relais === 'string' && relais.trim()) return relais.split(',')[0].trim();
  return req.socket?.remoteAddress || 'inconnue';
}

/**
 * Un compteur a fenetre glissante : rend false quand la cle a epuise son quota.
 *
 * Il vit dans la memoire d'une instance de la fonction. Vercel peut en ouvrir
 * plusieurs, et chacune compte de son cote : la limite freine un abus, elle ne
 * l'interdit pas. La limite ferme est la regle du pare-feu Vercel, et le
 * plafond de depense regle chez OpenAI (voir commun/README.md).
 */
export function creeLimiteur({ fenetreMs, max }) {
  const passages = new Map();
  return (cle) => {
    const maintenant = Date.now();
    for (const [autre, dates] of passages) {
      const recentes = dates.filter((d) => maintenant - d < fenetreMs);
      if (recentes.length) passages.set(autre, recentes);
      else passages.delete(autre);
    }
    const dates = passages.get(cle) ?? [];
    if (dates.length >= max) return false;
    passages.set(cle, [...dates, maintenant]);
    return true;
  };
}

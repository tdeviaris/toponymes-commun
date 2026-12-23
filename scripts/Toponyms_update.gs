// ============================================================================
// Classeur « Toponymes » -> fichiers JSON du site, sur GitHub.
//
// Trois expéditions désormais, et deux onglets :
//
//   - « Source »   porte d'Entrecasteaux et Baudin, triés par la colonne
//                  Expedition, et produit deux fichiers ;
//   - « Flinders » porte les lieux nommés par Matthew Flinders, avec treize
//                  colonnes de plus que les autres : le bâtiment, la date, le
//                  secteur, la typologie du choix de nom, la planche, les
//                  notes de Dany, et le crédit des images libres.
//
// LE MENU N'A QUE DEUX ENTRÉES, et c'est délibéré (20 septembre 2026). Il en
// comptait six : comparer au dépôt, importer les visuels, les importer en
// écrasant, configurer le jeton. Autant d'occasions de se tromper d'ordre --
// et publier sans avoir importé les visuels amputait le site de ses images.
// Rien de tout cela n'était une décision : c'étaient des étapes. Le script
// les enchaîne donc lui-même, dans le seul ordre correct :
//
//     jeton (demandé s'il manque)
//       -> import des visuels du dépôt dans l'onglet Flinders
//       -> lecture des deux onglets
//       -> contrôles (voir controlesAvantEnvoi)
//       -> comparaison au dépôt, puis envoi de ce qui a bougé
//
// Les deux entrées qui restent sont le même travail ; la seconde passe outre
// la limite d'un envoi par jour. C'est le seul arbitrage qui appartienne
// encore à l'utilisatrice.
//
// Deux garde-fous ont été ajoutés le 19 septembre 2026, parce que le site
// avait atteint le plafond de stockage de Vercel : chaque envoi crée un
// déploiement, et le dépôt entier y est recopié.
//
//   - on n'envoie rien si le fichier est déjà identique sur GitHub. Cela se
//     vérifie sans rien télécharger, en comparant l'empreinte que git donne
//     au contenu ;
//   - au-delà d'un envoi par jour, il faut passer par « Forcer la mise à
//     jour » : la limite est un garde-fou, pas une serrure.
// ============================================================================

// ----- 1. VOS VARIABLES À CONFIGURER -----
const GITHUB_TOKEN_NAME = 'GITHUB_TOKEN';
const GITHUB_USER = 'tdeviaris'; // Votre nom d'utilisateur GitHub
const GITHUB_REPO = 'FrenchNamesAustralia'; // Le dépôt du site French Place Names
// Depuis le 4 octobre 2026, les toponymes de Flinders ont leur propre site,
// Flinders Place Names : l'onglet « Flinders » y est publié en premier lieu,
// et les visuels Flinders s'y lisent. Chaque fichier part aussi en copie
// dans l'autre dépôt, dont l'assistant (et, côté French, le serveur MCP et
// la base de connaissance) a besoin pour reconnaître tous les noms.
const DEPOT_FLINDERS = 'FlindersPlaceNames';

// Les chemins des TROIS fichiers JSON de sortie
const ENTRECASTEAUX_PATH = 'data/entrecasteaux.json';
const BAUDIN_PATH = 'data/baudin.json';
const FLINDERS_PATH = 'data/flinders.json';
// Les italiques des colonnes N a Q de l'onglet Source (Caracteristiques,
// Characteristic, Histoire, Story). Les valeurs lues par getValues() perdent
// la mise en forme partielle d'une cellule : on la relit en texte enrichi et
// l'on publie, a part, les fragments en italique de chaque fiche. La carte
// les remet en italique dans les fiches (popupItalicTerms, carte.js).
const ITALIQUES_PATH = 'data/popup_italics.json';
// Les quatre colonnes de recit, memes en-tetes dans les onglets Source et Flinders.
const CHAMPS_ITALIQUES = [
  ['Caracteristiques (FR)', 'characteristic_fr'],
  ['Characteristic (EN)', 'characteristic'],
  ['Histoire (FR)', 'history_fr'],
  ['Story (EN)', 'history']
];
// Un italique reduit a l'un de ces mots serait mis en italique partout : ignore.
const MOTS_VIDES = new Set(['le', 'la', 'les', "l'", 'l’', 'de', 'du', 'des', 'un', 'une', 'et',
                            'the', 'a', 'an', 'of', 'and']);

const SHEET_NAME = 'Source';       // d'Entrecasteaux et Baudin
const FLINDERS_SHEET = 'Flinders'; // Flinders, avec ses colonnes propres

// Les visuels retenus pour les toponymes de Flinders, choisis hors du
// classeur puis importés dans son onglet. Voir scripts/applique_visuels.py.
const VISUELS_PATH = 'data/visuels_flinders.json';

// Mémorise la date du dernier envoi effectif, pour la limite quotidienne.
const CLE_DERNIER_ENVOI = 'DERNIER_ENVOI';
// ------------------------------------------


/**
 * Le point d'entrée du menu. Respecte la limite d'un envoi par jour.
 */
function updateJsonFilesOnGitHub() {
  majGitHub(false);
}

/**
 * Le même travail, mais sans la limite quotidienne : pour une correction
 * qui doit paraître tout de suite.
 */
function forcerMiseAJourGitHub() {
  majGitHub(true);
}


/**
 * Les boites de dialogue.
 *
 * L'ancienne interface de Sheets, Browser.msgBox, rend mal, et son defaut le
 * plus couteux est qu'on ne sait pas la distinguer d'un calcul : le
 * 20 septembre 2026, une execution restee douze minutes « en cours » a fait
 * croire a un dialogue en attente, faute de pouvoir verifier.
 * SpreadsheetApp.getUi() est l'interface actuelle.
 *
 * getUi() n'existe pas hors d'une session ouverte -- un declencheur horaire,
 * un doPost n'en ont pas. Le repli est le journal, qui a de toute facon deja
 * tout ecrit : un message perdu ne doit pas faire echouer un envoi.
 */
function dis(titre, message) {
  Logger.log(`${titre} : ${message}`);
  try {
    const ui = SpreadsheetApp.getUi();
    ui.alert(titre, message, ui.ButtonSet.OK);
  } catch (e) {
    Logger.log("Pas d'interface pour afficher ce message.");
  }
}


/**
 * Une question fermee. Sans interface, on repond non : ne pas publier est
 * toujours le choix reversible.
 */
function demande(titre, message) {
  Logger.log(`${titre} : ${message}`);
  try {
    const ui = SpreadsheetApp.getUi();
    return ui.alert(titre, message, ui.ButtonSet.YES_NO) === ui.Button.YES;
  } catch (e) {
    Logger.log("Pas d'interface pour poser la question : on s'abstient.");
    return false;
  }
}


function majGitHub(forcer) {
  try {
    const classeur = SpreadsheetApp.getActiveSpreadsheet();

    // Étape 0 : le jeton. Sans lui rien n'est possible, et le demander ici
    // évite d'aller chercher une entrée de menu qui n'existe plus.
    if (!jetonGitHub()) {
      dis('Mise à jour annulée', "Aucun jeton GitHub : rien n'a été envoyé.");
      return;
    }

    if (!forcer && dejaEnvoyeAujourdHui()) {
      const msg = "Un envoi a déjà eu lieu aujourd'hui.\n\n"
        + "Chaque envoi déclenche un déploiement du site, et le stockage est "
        + "compté. Pour publier tout de même, utilisez « Forcer la mise à "
        + "jour » dans le menu GitHub.";
      dis('Mise à jour différée', msg);
      return;
    }

    // Étape 1 : verser dans l'onglet Flinders les visuels retenus dans le
    // dépôt. C'était autrefois un geste séparé, qu'il fallait penser à faire
    // avant celui-ci ; l'oublier publiait un fichier privé de ses images.
    // La mise à jour s'en charge maintenant, et dans le seul ordre correct.
    Logger.log('Étape 1 : import des visuels depuis le dépôt.');
    const visuels = importeVisuels();

    // Étape 2 : lire les deux onglets, l'onglet Flinders après l'import.
    const t0 = Date.now();
    const etape = (quoi) => Logger.log(`Étape : ${quoi} (${
      ((Date.now() - t0) / 1000).toFixed(1)} s depuis l'import)`);

    etape('lecture de l’onglet Source');
    const datasets = convertSheetToTwoDatasets();
    etape('onglet Source lu');
    if (!datasets) {
      const errorMsg = "Conversion annulée : feuille vide ou colonne 'Expedition' manquante.";
      dis('Erreur', errorMsg);
      return;
    }

    // L'onglet Flinders peut manquer sans que tout s'arrête : les deux autres
    // expéditions partent quand même, et le fichier Flinders reste tel quel.
    const flinders = convertFlindersSheet();
    etape('onglet Flinders lu');

    Logger.log(`Trouvé ${datasets.entrecasteaux.length} entrées pour d'Entrecasteaux.`);
    Logger.log(`Trouvé ${datasets.baudin.length} entrées pour Baudin.`);
    Logger.log(flinders ? `Trouvé ${flinders.length} entrées pour Flinders.`
                        : `Onglet « ${FLINDERS_SHEET} » absent : Flinders n'est pas touché.`);

    // Étape 3 : les contrôles, tous faits ici. Ce qui suit ne dit jamais
    // « tout va bien » ; il ne parle que de ce qui cloche, et demande
    // confirmation avant de publier quelque chose d'abîmé.
    const soucis = visuels.soucis
      .concat(controlesSource(datasets))
      .concat(controlesAvantEnvoi(flinders));
    if (soucis.length) {
      const question = "Avant de publier, à vérifier :\n\n"
        + soucis.map((s) => '• ' + s).join('\n')
        + "\n\nPublier quand même ?";
      if (!demande('Contrôles avant envoi', question)) {
        classeur.toast("Rien n'a été envoyé.", 'Mise à jour annulée', 8);
        return;
      }
    }

    // Étape 4 : envoyer chaque fichier, en sautant ceux qui n'ont pas bougé.
    // La comparaison au dépôt se fait ici, sans rien télécharger : c'est ce
    // que faisait « Comparer avec GitHub », devenu inutile comme geste.
    // Chaque fichier part d'abord dans le dépôt de son site, puis en copie
    // dans l'autre. Un fichier inchangé n'est pas renvoyé : pas de commit,
    // donc pas de déploiement.
    // Les italiques de l'onglet Flinders rejoignent ceux de l'onglet Source.
    Object.assign(datasets.italiques, italiquesFlinders());

    const envois = [
      { chemin: ENTRECASTEAUX_PATH, donnees: datasets.entrecasteaux,
        nom: "d'Entrecasteaux", depots: [GITHUB_REPO, DEPOT_FLINDERS] },
      { chemin: BAUDIN_PATH, donnees: datasets.baudin, nom: 'Baudin',
        depots: [GITHUB_REPO, DEPOT_FLINDERS] },
      { chemin: ITALIQUES_PATH, donnees: datasets.italiques, nom: 'Italiques des fiches',
        depots: [GITHUB_REPO, DEPOT_FLINDERS],
        compte: Object.keys(datasets.italiques).length - 1 }
    ];
    if (flinders) {
      envois.push({ chemin: FLINDERS_PATH, donnees: flinders, nom: 'Flinders',
                    depots: [DEPOT_FLINDERS, GITHUB_REPO] });
    }

    const resume = visuels.lignes.slice();
    let auMoinsUnEnvoi = false;

    envois.forEach((envoi) => {
      const json = JSON.stringify(envoi.donnees, null, 2);
      envoi.depots.forEach((depot) => {
        etape(`envoi de ${envoi.chemin} vers ${depot}, ${(json.length / 1024).toFixed(0)} Ko`);
        const resultat = uploadToGitHub(envoi.chemin, json,
                                        `Mise à jour automatique (${envoi.nom})`, depot);
        if (!resultat.success) {
          throw new Error(`Échec de l'upload de ${envoi.nom} vers ${depot} : ${resultat.error}`);
        }
        if (resultat.inchange) {
          resume.push(`${envoi.nom} (${depot}) : inchangé`);
        } else {
          auMoinsUnEnvoi = true;
          const nombre = envoi.compte !== undefined ? envoi.compte : envoi.donnees.length;
          resume.push(`${envoi.nom} (${depot}) : ${nombre} entrées envoyées`);
        }
      });
    });
    if (!flinders) {
      resume.push(`Flinders : onglet « ${FLINDERS_SHEET} » absent, fichier laissé tel quel`);
    }

    // La limite quotidienne ne compte que les envois réels : relancer le
    // script sans avoir rien modifié ne doit pas consommer la journée.
    if (auMoinsUnEnvoi) {
      PropertiesService.getScriptProperties()
        .setProperty(CLE_DERNIER_ENVOI, dateDuJour());
    }

    const successMsg = auMoinsUnEnvoi
      ? `Mise à jour réussie. ${resume.join(' · ')}`
      : `Rien à envoyer : les fichiers sont déjà à jour sur GitHub. ${resume.join(' · ')}`;
    Logger.log(successMsg);
    classeur.toast(successMsg, auMoinsUnEnvoi ? 'Mise à jour réussie' : 'Aucun changement', 10);

  } catch (e) {
    const errorMsg = `Erreur lors de la mise à jour GitHub : ${e.toString()}`;
    Logger.log(`Erreur complète : ${e.stack || e.toString()}`);
    dis('Erreur', errorMsg);
  }
}


/**
 * Ce qu'il faut regarder avant de publier l'onglet Source : un toponyme sans
 * nom français ne s'affiche plus sur sa fiche.
 */
function controlesSource(datasets) {
  const soucis = [];
  [['d’Entrecasteaux', datasets.entrecasteaux], ['Baudin', datasets.baudin]]
    .forEach(([nom, lieux]) => {
      const sansNom = lieux.filter((l) => !(l.frenchName || '').toString().trim())
                           .map((l, i) => l.code || `entrée ${i + 1}`);
      if (sansNom.length) {
        soucis.push(`${nom} : ${sansNom.length} toponyme(s) sans nom français : `
                    + sansNom.slice(0, 8).join(', '));
      }
    });
  return soucis;
}


/**
 * Ce qu'il faut regarder avant de publier l'onglet Flinders.
 *
 * Rend la liste de ce qui cloche, vide si tout va bien. Aucun de ces défauts
 * n'empêche techniquement l'envoi : ils font un fichier valide mais fautif,
 * et c'est précisément ce qu'un contrôle automatique doit attraper, puisque
 * l'œil ne le verra qu'une fois le site en ligne.
 */
function controlesAvantEnvoi(flinders) {
  const soucis = [];
  if (!flinders) return soucis;

  const codes = {};
  const doublons = [];
  const sansCode = [];
  const sansNom = [];
  const sansPosition = [];
  const imagesSansCredit = [];

  flinders.forEach((lieu, i) => {
    const code = (lieu.code || '').toString().trim();
    if (!code) { sansCode.push(`ligne ${i + 2}`); }
    else if (codes[code]) { doublons.push(code); }
    else { codes[code] = true; }

    if (!(lieu.frenchName || '').toString().trim()) {
      sansNom.push(code || `ligne ${i + 2}`);
    }
    if (lieu.lat === null || lieu.lon === null) {
      sansPosition.push(code || `ligne ${i + 2}`);
    }
    // Wikimedia impose l'attribution : une image sans crédit ne se publie pas.
    if ((lieu.imgUrl || '').toString().trim()
        && !(lieu.imgCredit || '').toString().trim()) {
      imagesSansCredit.push(code);
    }
  });

  if (sansCode.length) {
    soucis.push(`${sansCode.length} ligne(s) sans code : ` + sansCode.slice(0, 8).join(', '));
  }
  if (doublons.length) {
    soucis.push(`code(s) en double : ` + doublons.slice(0, 8).join(', '));
  }
  if (sansNom.length) {
    soucis.push(`${sansNom.length} toponyme(s) sans nom : ` + sansNom.slice(0, 8).join(', '));
  }
  if (imagesSansCredit.length) {
    soucis.push(`${imagesSansCredit.length} image(s) sans crédit, ce que Wikimedia `
                + `n'autorise pas : ` + imagesSansCredit.slice(0, 8).join(', '));
  }
  // Les positions manquantes sont connues et admises : on les compte sans en
  // faire un défaut, pour que leur nombre ne dérive pas sans qu'on le voie.
  if (sansPosition.length) {
    Logger.log(`${sansPosition.length} lieu(x) sans position, ce qui est prévu.`);
  }
  return soucis;
}


/**
 * La date d'aujourd'hui dans le fuseau du classeur, en yyyy-MM-dd.
 */
function fuseauDuClasseur() {
  return SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
}

function dateDuJour() {
  return Utilities.formatDate(new Date(), fuseauDuClasseur(), 'yyyy-MM-dd');
}

function dejaEnvoyeAujourdHui() {
  const dernier = PropertiesService.getScriptProperties()
    .getProperty(CLE_DERNIER_ENVOI);
  return dernier === dateDuJour();
}


/**
 * Lit l'onglet « Source » et le divise en deux listes.
 */
function convertSheetToTwoDatasets() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  if (!sheet) {
    Logger.log(`Erreur : L'onglet "${SHEET_NAME}" est introuvable.`);
    return null;
  }

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    Logger.log("Feuille vide ou ne contient que l'en-tête.");
    return null;
  }

  const headers = data.shift();

  // Trouve l'index de la colonne 'Expedition', qui est cruciale pour le tri.
  const expeditionIndex = headers.indexOf('Expedition');
  if (expeditionIndex === -1) {
      Logger.log("Erreur critique : La colonne 'Expedition' est introuvable dans les en-têtes.");
      return null;
  }

  // Crée un mappage des en-têtes vers leur index pour un accès facile.
  // Les en-têtes sont normalisés (espaces, casse) : le 1er octobre 2026, un
  // en-tête « French name » retouché dans le classeur n'a plus été reconnu,
  // et tous les noms français sont partis vides sur le site.
  const norme = (h) => (h || '').toString().replace(/\s+/g, ' ').trim().toLowerCase();
  const headerMap = {};
  headers.forEach((header, index) => {
    headerMap[norme(header)] = index;
  });

  // Sans ces colonnes, le fichier produit serait valide mais vidé de
  // l'essentiel : on s'arrête plutôt que de publier.
  const requises = ['Code', 'French name', 'latitude South', 'longitude East',
                    'fiche detaillee F', 'detailed information sheet E'];
  const manquantes = requises.filter((h) => !(norme(h) in headerMap));
  if (manquantes.length) {
    throw new Error(`Onglet « ${SHEET_NAME} » : colonne(s) introuvable(s) : `
                    + manquantes.join(', ') + '. Vérifiez la ligne d’en-tête.');
  }

  const entrecasteaux_data = [];
  const baudin_data = [];

  // Texte enrichi des quatre colonnes de recit, lu d'un bloc par colonne.
  const richesParChamp = {};
  CHAMPS_ITALIQUES.forEach(([entete, champ]) => {
    const i = headerMap[norme(entete)];
    if (i === undefined || !data.length) return;
    richesParChamp[champ] = sheet.getRange(2, i + 1, data.length, 1).getRichTextValues();
  });
  const italiques = {
    _meta: {
      spreadsheetId: SpreadsheetApp.getActiveSpreadsheet().getId(),
      sheet: `${SHEET_NAME}, ${FLINDERS_SHEET}`,
      fields: CHAMPS_ITALIQUES.map((c) => c[1])
    }
  };

  data.forEach((row, idx) => {
    try {
      const expedition_value = (row[expeditionIndex] || '').toString().trim().toLowerCase();

      // Fonction pour obtenir une valeur de manière sûre
      const getValue = (headerName) => {
        const value = row[headerMap[norme(headerName)]];
        return value !== null && value !== undefined ? value : '';
      };

      // Conversion des coordonnées en nombres (float) avec garde-fous
      const safeNumber = (headerName) => {
        const raw = getValue(headerName);
        // Assurons-nous que la valeur est une chaîne de caractères avant de la manipuler.
        const asString = (raw || '0').toString();
        const normalized = asString.replace(',', '.');
        const num = parseFloat(normalized);
        return isNaN(num) ? 0.0 : num;
      };

      const lat = safeNumber('latitude South');
      const lon = safeNumber('longitude East');

      // Crée l'objet "place" exactement comme dans le script Python
      const place = {
        "code": getValue('Code'),
        "expedition": getValue('Expedition'),
        "state": getValue('State'),
        "frenchName": getValue('French name'),
        "variantName": getValue('Variant and other historical name'),
        "ausEName": getValue('Australian name'),
        "indigenousName": getValue('Aboriginal name'),
        "indigenousLanguage": getValue('Aboriginal language group'),
        "lat": lat,
        "lon": lon,
        "characteristic_fr": getValue('Caracteristiques (FR)'),
        "characteristic": getValue('Characteristic (EN)'),
        "history_fr": getValue('Histoire (FR)'),
        "history": getValue('Story (EN)'),
        "wiki_fr": getValue('URL WIKI FR'),
        "wiki_en": getValue('URL WIKi EN'),
        "imgUrl": getValue('URL IMG'),
        "other_link": getValue('URL DIV'),
        "mapUrl": getValue('URL Carte'),
        "mapTitle_fr": getValue('Titre Carte (FR)'),
        "mapTitle_en": getValue('Map title (EN)'),
        "origin_fr": getValue('Origine du nom version initiale'),
        "detailsLink": getValue('fiche detaillee F'),
        "detailsLink_en": getValue('detailed information sheet E')
      };

      // Trie l'objet dans la bonne liste
      let retenu = true;
      if (expedition_value === "d'entrecasteaux" || expedition_value === "entrecasteaux") {
          entrecasteaux_data.push(place);
      } else if (expedition_value === 'baudin') {
          baudin_data.push(place);
      } else {
          retenu = false;
      }

      // Les fragments en italique de cette fiche, champ par champ.
      const code = String(place.code || '').trim();
      if (retenu && code) {
        const fiche = {};
        Object.keys(richesParChamp).forEach((champ) => {
          const cellule = richesParChamp[champ][idx];
          const fragments = fragmentsItaliques(cellule && cellule[0]);
          if (fragments.length) fiche[champ] = fragments;
        });
        if (Object.keys(fiche).length) italiques[code] = fiche;
      }
    } catch (err) {
      const rowInfo = `Ligne ${idx + 2} (après en-tête)`;
      const newErr = new Error(`Erreur à la ${rowInfo} : ${err.message}`);
      Logger.log(`${newErr.message}\nStack: ${err.stack}`);
      throw newErr;
    }
  });

  return { entrecasteaux: entrecasteaux_data, baudin: baudin_data, italiques: italiques };
}


/**
 * Les passages en italique d'une cellule en texte enrichi. Les tronçons
 * italiques contigus sont réunis ; un italique qui coupe un mot (« L » romain
 * suivi de « e Naturaliste » en italique) est étendu au mot entier ; les
 * espaces de bord sont retirés ; un fragment trop court ou réduit à un article
 * est ignoré ; chaque fragment n'est gardé qu'une fois.
 */
function fragmentsItaliques(texteEnrichi) {
  if (!texteEnrichi) return [];
  const texte = texteEnrichi.getText();
  const lettre = (c) => /[\p{L}\p{N}]/u.test(c || '');
  const plages = [];
  texteEnrichi.getRuns().forEach((troncon) => {
    const style = troncon.getTextStyle();
    if (!(style && style.isItalic())) return;
    const a = troncon.getStartIndex(), b = troncon.getEndIndex();
    const derniere = plages[plages.length - 1];
    if (derniere && derniere[1] === a) derniere[1] = b; else plages.push([a, b]);
  });
  const fragments = [];
  plages.forEach(([a, b]) => {
    while (a > 0 && lettre(texte[a - 1]) && lettre(texte[a])) a--;
    while (b < texte.length && lettre(texte[b]) && lettre(texte[b - 1])) b++;
    const f = texte.slice(a, b).trim();
    if (f.length < 3 || MOTS_VIDES.has(f.toLowerCase()) || fragments.includes(f)) return;
    fragments.push(f);
  });
  return fragments;
}


/**
 * Les italiques des colonnes de récit de l'onglet Flinders, par code. Même
 * règle que pour l'onglet Source ; ils rejoignent le même fichier.
 */
function italiquesFlinders() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FLINDERS_SHEET);
  if (!sheet) return {};
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return {};
  const entetes = data[0].map((h) => (h || '').toString().trim());
  const iCode = entetes.indexOf('Code');
  if (iCode < 0) return {};
  const riches = {};
  CHAMPS_ITALIQUES.forEach(([entete, champ]) => {
    const i = entetes.indexOf(entete);
    if (i >= 0) riches[champ] = sheet.getRange(2, i + 1, data.length - 1, 1).getRichTextValues();
  });
  const resultat = {};
  data.slice(1).forEach((row, idx) => {
    const code = String(row[iCode] || '').trim();
    if (!code) return;
    const fiche = {};
    Object.keys(riches).forEach((champ) => {
      const cellule = riches[champ][idx];
      const fragments = fragmentsItaliques(cellule && cellule[0]);
      if (fragments.length) fiche[champ] = fragments;
    });
    if (Object.keys(fiche).length) resultat[code] = fiche;
  });
  return resultat;
}


/**
 * Lit l'onglet « Flinders ». Retourne null si l'onglet n'existe pas, pour que
 * l'absence n'empêche pas les deux autres expéditions de partir.
 *
 * Trois différences avec l'onglet « Source », et chacune a sa raison :
 *
 *   - treize colonnes de plus, propres à Flinders ;
 *   - une coordonnée vide reste vide, elle ne devient pas zéro. Vingt-cinq
 *     lieux n'ont pas de position relevée ; à zéro ils s'afficheraient au
 *     large de l'Afrique ;
 *   - « Incertain » est une vraie valeur logique, pas un texte.
 */
function convertFlindersSheet() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FLINDERS_SHEET);
  if (!sheet) {
    Logger.log(`L'onglet "${FLINDERS_SHEET}" est introuvable : Flinders est ignoré.`);
    return null;
  }

  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) {
    Logger.log(`L'onglet "${FLINDERS_SHEET}" est vide : Flinders est ignoré.`);
    return null;
  }

  const headers = data.shift();
  const headerMap = {};
  headers.forEach((header, index) => {
    headerMap[header.toString().trim()] = index;
  });

  // On vérifie les colonnes indispensables plutôt que de produire en silence
  // un fichier amputé.
  const requises = ['Code', 'French name', 'latitude South', 'longitude East',
                    'Caracteristiques (FR)', 'Characteristic (EN)'];
  const manquantes = requises.filter((c) => headerMap[c] === undefined);
  if (manquantes.length) {
    throw new Error(`Onglet « ${FLINDERS_SHEET} » : colonne(s) introuvable(s) : `
                    + manquantes.join(', '));
  }

  const flinders_data = [];

  data.forEach((row, idx) => {
    try {
      const texte = (headerName) => {
        const i = headerMap[headerName];
        if (i === undefined) return '';
        const value = row[i];
        if (value === null || value === undefined) return '';
        // Une cellule devenue vraie date rendrait « Mon Dec 07 1801 00:00:00
        // GMT+0009 ». Les journées de Flinders vont de 1796 à 1803, en deçà
        // du 30 décembre 1899 où commence le calendrier des tableurs : la
        // colonne doit rester du texte, et l'import se fait sans conversion.
        // Si malgré tout une date s'y glisse, on la remet en yyyy-MM-dd.
        if (value instanceof Date) {
          return Utilities.formatDate(value, fuseauDuClasseur(), 'yyyy-MM-dd');
        }
        return value.toString();
      };

      // Une coordonnée absente reste absente : null, jamais zéro.
      const coordonnee = (headerName) => {
        const brut = texte(headerName).trim();
        if (brut === '') return null;
        const nombre = parseFloat(brut.replace(',', '.'));
        return isNaN(nombre) ? null : nombre;
      };

      // La cellule peut rendre un vrai booléen, ou le texte qu'on y a importé.
      const logique = (headerName) => {
        const i = headerMap[headerName];
        if (i === undefined) return false;
        const brut = row[i];
        if (typeof brut === 'boolean') return brut;
        const s = (brut === null || brut === undefined ? '' : brut.toString())
                    .trim().toLowerCase();
        return s === 'vrai' || s === 'true' || s === 'oui' || s === '1';
      };

      // Une ligne sans code n'est pas un toponyme : séparateur, ligne de
      // travail, ou simple blanc en fin de feuille.
      if (texte('Code').trim() === '') return;

      flinders_data.push({
        "code": texte('Code'),
        "expedition": texte('Expedition') || 'Flinders',
        "state": texte('State'),
        "frenchName": texte('French name'),
        "variantName": texte('Variant and other historical name'),
        "ausEName": texte('Australian name'),
        "indigenousName": texte('Aboriginal name'),
        "indigenousLanguage": texte('Aboriginal language group'),
        "lat": coordonnee('latitude South'),
        "lon": coordonnee('longitude East'),
        "characteristic": texte('Characteristic (EN)'),
        "characteristic_fr": texte('Caracteristiques (FR)'),
        "history": texte('Story (EN)'),
        "history_fr": texte('Histoire (FR)'),
        "detailsLink": texte('fiche detaillee F'),
        "detailsLink_en": texte('detailed information sheet E'),
        "imgUrl": texte('URL IMG'),
        "mapUrl": texte('URL Carte'),
        "mapTitle_fr": texte('Titre Carte (FR)'),
        "mapTitle_en": texte('Map title (EN)'),
        "origin_fr": texte('Origine du nom version initiale'),
        "other_link": texte('URL DIV'),
        "wiki_fr": texte('URL WIKI FR'),
        "wiki_en": texte('URL WIKi EN'),
        // --- les treize colonnes propres à Flinders
        "navire": texte('Navire'),
        "campagne": texte('Campagne'),
        "date": texte('Date'),
        "secteur": texte('Secteur'),
        "categorie": texte('Categorie'),
        "sousCategorie": texte('Sous-categorie'),
        "classe": texte('Classe'),
        "planche": texte('Planche'),
        "commentaire": texte('Commentaire'),
        "incertain": logique('Incertain'),
        "imgCredit": texte('Credit image'),
        "imgSource": texte('Source image'),
        "imgSujet": texte('Sujet image')
      });
    } catch (err) {
      const rowInfo = `Onglet ${FLINDERS_SHEET}, ligne ${idx + 2}`;
      const newErr = new Error(`Erreur à la ${rowInfo} : ${err.message}`);
      Logger.log(`${newErr.message}\nStack: ${err.stack}`);
      throw newErr;
    }
  });

  return flinders_data;
}


/**
 * L'empreinte que git donnerait à ce contenu.
 *
 * git nomme un fichier par le SHA-1 de « blob <longueur en octets>\0 » suivi
 * du contenu. La même empreinte est celle que l'API de GitHub renvoie sous le
 * nom « sha ». La calculer ici permet de savoir si le fichier a changé sans
 * le télécharger -- ce qui compte : baudin.json pèse trois mégaoctets, et
 * l'API refuse de rendre le contenu au-delà d'un mégaoctet.
 */
function gitBlobSha(contenu) {
  const corps = Utilities.newBlob(contenu).getBytes();          // UTF-8
  const entete = Utilities.newBlob('blob ' + corps.length).getBytes();
  const octets = entete.concat([0]).concat(corps);
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_1, octets);
  return digest.map(function (o) {
    const v = (o < 0 ? o + 256 : o).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}


/**
 * Envoie un fichier sur GitHub, sauf s'il y est déjà à l'identique.
 *
 * Retourne { success, inchange } : « inchangé » n'est pas un échec, c'est le
 * cas le plus fréquent et le plus désirable -- pas de commit, donc pas de
 * déploiement, donc pas de stockage consommé.
 */
function uploadToGitHub(filePath, jsonContent, commitMessage, depot = GITHUB_REPO) {
  try {
    const token = PropertiesService.getScriptProperties().getProperty(GITHUB_TOKEN_NAME);
    if (!token) {
      return { success: false, error: "Jeton GitHub absent." };
    }

    const apiUrl = `https://api.github.com/repos/${GITHUB_USER}/${depot}/contents/${filePath}`;
    const headers = {
      'Authorization': `token ${token}`,
      'Accept': 'application/vnd.github.v3+json'
    };

    let currentSha = null;
    try {
      const getResponse = UrlFetchApp.fetch(apiUrl, {
        method: 'get',
        headers: headers,
        muteHttpExceptions: true
      });
      if (getResponse.getResponseCode() == 200) {
        const responseData = JSON.parse(getResponse.getContentText());
        currentSha = responseData.sha;
      }
    } catch (e) {
      Logger.log(`Fichier ${filePath} n'existe pas encore (première création)`);
    }

    // Rien n'a bougé : on s'arrête là. C'est ce test qui évite les dizaines de
    // commits « Mise à jour automatique » sans différence réelle.
    if (currentSha && currentSha === gitBlobSha(jsonContent)) {
      Logger.log(`${filePath} : identique sur GitHub, aucun envoi.`);
      return { success: true, inchange: true };
    }

    const contentBase64 = Utilities.base64Encode(jsonContent, Utilities.Charset.UTF_8);
    const payload = {
      message: commitMessage,
      content: contentBase64,
      branch: 'main'
    };

    if (currentSha) {
      payload.sha = currentSha;
    }

    const putOptions = {
      method: 'put',
      headers: headers,
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    };

    const putResponse = UrlFetchApp.fetch(apiUrl, putOptions);
    const responseCode = putResponse.getResponseCode();

    if (responseCode == 200 || responseCode == 201) {
      Logger.log(`Succès ! Fichier ${filePath} mis à jour/créé.`);
      return { success: true, inchange: false };
    } else {
      const errorMsg = `Échec de l'upload pour ${filePath}. Code: ${responseCode}, Réponse: ${putResponse.getContentText()}`;
      Logger.log(errorMsg);
      return { success: false, error: errorMsg };
    }
  } catch (e) {
    Logger.log(`Erreur dans uploadToGitHub pour ${filePath}: ${e.toString()}`);
    return { success: false, error: e.toString() };
  }
}


/**
 * Lit un fichier du dépôt et rend son texte.
 *
 * L'API rend le contenu en base64, coupé en lignes qu'il faut recoller avant
 * de décoder. Elle refuse au-delà d'un mégaoctet : ce fichier-ci en pèse
 * seize kilo-octets, on est loin du compte.
 */
function lisFichierGitHub(chemin, depot = GITHUB_REPO) {
  const token = PropertiesService.getScriptProperties().getProperty(GITHUB_TOKEN_NAME);
  if (!token) throw new Error("Jeton GitHub absent.");
  const url = `https://api.github.com/repos/${GITHUB_USER}/${depot}/contents/${chemin}`;
  const r = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { 'Authorization': `token ${token}`,
               'Accept': 'application/vnd.github.v3+json' },
    muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) {
    throw new Error(`${chemin} illisible sur GitHub (code ${r.getResponseCode()})`);
  }
  const base64 = JSON.parse(r.getContentText()).content.replace(/\s+/g, '');
  return Utilities.newBlob(Utilities.base64Decode(base64)).getDataAsString('UTF-8');
}


/**
 * Verse dans l'onglet « Flinders » les visuels retenus dans le dépôt.
 *
 * Les images viennent de Wikimedia Commons, choisies sur une planche de
 * contrôle produite hors du classeur, avec leur auteur et leur licence --
 * l'attribution est une obligation, pas un ornement.
 *
 * Cette étape n'est plus une entrée de menu : la mise à jour l'exécute
 * d'elle-même, juste avant de lire l'onglet. L'oubli de l'import était le
 * seul moyen de publier un fichier amputé de ses images ; il n'existe plus.
 *
 * Une cellule déjà remplie n'est jamais touchée : le classeur fait foi, et
 * une image changée à la main le reste. Rien n'est écrit dans le dépôt.
 *
 * Ne lève pas : rend un compte rendu, que la mise à jour joint au sien. Si
 * le dépôt est injoignable, l'onglet garde ce qu'il a déjà, et l'on continue.
 */
function importeVisuels() {
  const compte = { lignes: [], soucis: [] };
  try {
    const debut = Date.now();
    const jalon = (quoi) => Logger.log(`importeVisuels : ${quoi} (${
      ((Date.now() - debut) / 1000).toFixed(1)} s)`);

    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(FLINDERS_SHEET);
    if (!sheet) return compte;   // pas d'onglet Flinders : rien à faire

    jalon('onglet ouvert');
    const data = sheet.getDataRange().getValues();
    jalon(`onglet lu, ${data.length} lignes`);
    if (data.length <= 1) return compte;
    const entetes = data[0].map((h) => h.toString().trim());

    // Le champ du fichier -> la colonne de l'onglet. Les deux dernières
    // portent les liens Wikipédia du bénéficiaire du toponyme, comme les
    // fiches Baudin et d'Entrecasteaux en ont déjà. Attention à la casse de
    // « URL WIKi EN » : c'est l'en-tête tel qu'il est écrit dans l'onglet.
    const colonnes = {
      imgUrl:    'URL IMG',
      imgCredit: 'Credit image',
      imgSource: 'Source image',
      imgSujet:  'Sujet image',
      wiki_fr:   'URL WIKI FR',
      wiki_en:   'URL WIKi EN'
    };
    // Les quatre colonnes d'image sont indispensables : sans elles l'import
    // n'a rien à faire. Les deux colonnes de liens sont facultatives -- si
    // l'onglet ne les porte pas encore, on pose les images sans elles et on
    // le dit au journal. Une colonne en option ne doit ni bloquer la
    // publication ni réclamer un clic : c'est ce qu'elle a fait le
    // 20 septembre 2026, laissant l'exécution attendre douze minutes.
    const FACULTATIVES = { wiki_fr: true, wiki_en: true };
    const rang = {};
    const absentes = [];
    const ignorees = [];
    Object.keys(colonnes).forEach((champ) => {
      const i = entetes.indexOf(colonnes[champ]);
      if (i !== -1) { rang[champ] = i; return; }
      if (FACULTATIVES[champ]) { ignorees.push(colonnes[champ]); delete colonnes[champ]; }
      else { absentes.push(colonnes[champ]); }
    });
    if (ignorees.length) {
      Logger.log("Colonne(s) de liens absente(s) de « " + FLINDERS_SHEET
                 + " », ignorée(s) : " + ignorees.join(', '));
      compte.lignes.push("Liens Wikipédia : colonne(s) absente(s) de l’onglet, "
                         + "rien n’a été posé (" + ignorees.join(', ') + ")");
    }
    if (absentes.length) {
      compte.soucis.push("colonne(s) d'image introuvable(s) dans « "
                         + FLINDERS_SHEET + " » : " + absentes.join(', '));
      return compte;
    }

    const rangCode = entetes.indexOf('Code');
    if (rangCode === -1) {
      compte.soucis.push("colonne « Code » introuvable dans l'onglet Flinders.");
      return compte;
    }

    const visuels = JSON.parse(lisFichierGitHub(VISUELS_PATH, DEPOT_FLINDERS));
    jalon(`${Object.keys(visuels).length} visuels lus dans le dépôt`);

    // Où se trouve chaque toponyme dans la feuille.
    const ligneDe = {};
    for (let i = 1; i < data.length; i++) {
      const code = (data[i][rangCode] || '').toString().trim();
      if (code) ligneDe[code] = i;
    }

    let poses = 0, preserves = 0;
    const inconnus = [];
    const modifiees = {};          // champ -> true si la colonne a bougé

    Object.keys(visuels).forEach((code) => {
      const i = ligneDe[code];
      if (i === undefined) { inconnus.push(code); return; }
      let touche = false;
      Object.keys(colonnes).forEach((champ) => {
        const neuf = (visuels[code][champ] || '').toString();
        const actuel = (data[i][rang[champ]] || '').toString();
        if (actuel === neuf) return;
        // Une cellule déjà remplie fait foi : c'est le choix de Dany.
        if (actuel.trim()) { preserves++; return; }
        data[i][rang[champ]] = neuf;
        modifiees[champ] = true;
        touche = true;
      });
      if (touche) poses++;
    });

    jalon(`${poses} ligne(s) à compléter, ${Object.keys(modifiees).length} colonne(s) à écrire`);

    // Une colonne entière d'un coup : six écritures, pas six cents.
    Object.keys(modifiees).forEach((champ) => {
      const colonne = data.slice(1).map((row) => [row[rang[champ]]]);
      sheet.getRange(2, rang[champ] + 1, colonne.length, 1).setValues(colonne);
      jalon(`colonne « ${colonnes[champ]} » écrite`);
    });
    // Les écritures sont mises en file : sans ce vidage, la lecture qui suit
    // rendrait l'onglet tel qu'il était avant l'import.
    if (Object.keys(modifiees).length) {
      SpreadsheetApp.flush();
      jalon('écritures encaissées par Sheets');
    }

    compte.lignes.push(poses
      ? `Visuels : ${poses} toponyme(s) complété(s) depuis le dépôt`
      : `Visuels : rien à compléter (${Object.keys(visuels).length} déjà en place)`);
    if (preserves) {
      compte.lignes.push(`Visuels : ${preserves} cellule(s) remplies à la main, respectées`);
    }
    // Un code retenu qui ne trouve pas sa ligne perdrait son image en
    // silence : c'est exactement ce qu'il faut dire avant de publier.
    if (inconnus.length) {
      compte.soucis.push("code(s) du fichier des visuels absent(s) de l'onglet « "
                         + FLINDERS_SHEET + " », leur image ne paraîtra pas : "
                         + inconnus.join(', '));
    }
  } catch (e) {
    Logger.log(`importeVisuels : ${e.stack || e.toString()}`);
    compte.soucis.push("visuels du dépôt illisibles (" + e.toString()
                       + ") : l'onglet garde ce qu'il a déjà");
  }
  return compte;
}


// ----- FONCTIONS DU MENU -----

/**
 * Le jeton GitHub, demandé s'il manque.
 *
 * Il n'y a plus d'entrée de menu pour le poser : on ne fait pas figurer une
 * question de plomberie à côté du seul geste qui compte. Il est stocké une
 * fois pour toutes, et la mise à jour le réclame le jour où il manque.
 */
function jetonGitHub() {
  const proprietes = PropertiesService.getScriptProperties();
  let token = proprietes.getProperty(GITHUB_TOKEN_NAME);
  if (token) return token;
  let reponse;
  try {
    const ui = SpreadsheetApp.getUi();
    reponse = ui.prompt(
      'Jeton GitHub',
      "Le jeton d'accès GitHub n'est pas encore enregistré.\n"
      + "Collez-le ici : il sera conservé, et cette question ne reviendra pas.",
      ui.ButtonSet.OK_CANCEL);
    if (reponse.getSelectedButton() !== ui.Button.OK) return null;
    token = reponse.getResponseText();
  } catch (e) {
    Logger.log("Pas d'interface pour réclamer le jeton GitHub.");
    return null;
  }
  if (!token) return null;
  token = token.trim();
  if (!token) return null;
  proprietes.setProperty(GITHUB_TOKEN_NAME, token);
  return token;
}


function onOpen() {
  // Deux entrées, et pas une de plus. Tout ce que les autres faisaient --
  // comparer au dépôt, importer les visuels -- la mise à jour le fait
  // d'elle-même, dans le bon ordre. Le second bouton n'est pas un autre
  // travail : c'est le même, sans la limite d'un envoi par jour.
  SpreadsheetApp.getUi()
    .createMenu('GitHub')
    .addItem('Mettre à jour les JSONs', 'updateJsonFilesOnGitHub')
    .addItem('Forcer la mise à jour (hors limite quotidienne)', 'forcerMiseAJourGitHub')
    .addToUi();
}


// ─── Formulaire de contact ─────────────────────────────────────────────────
// Ce bloc vivait dans le classeur sans figurer dans le dépôt : il a été
// retrouvé le 19 septembre 2026, en comparant l'éditeur Apps Script à la
// copie versionnée, avant de remplacer le script. Sans cette vérification, le
// collage l'aurait effacé.
//
// Il reçoit les soumissions du formulaire de contact et les écrit dans un
// onglet « Contacts ». Déployé comme application web, accès : tout le monde.
//
// Il est bien en service, et le supprimer ferait perdre la trace écrite des
// messages. La chaîne est à trois maillons : contact.html poste sur
// /api/contact ; cette fonction Vercel envoie le courriel par Resend, puis
// appelle ici, à l'adresse que porte sa variable GOOGLE_SHEET_WEBHOOK. Le
// courriel et l'onglet sont deux dépôts indépendants : si l'un échoue,
// l'autre passe quand même, et la fonction le consigne.

const CONTACT_SHEET_NAME = 'Contacts';

/**
 * Le texte d'un visiteur, sans qu'il puisse devenir une formule.
 *
 * appendRow lit « =… » comme une formule, et cet onglet partage le classeur
 * avec les toponymes. L'apostrophe de tête force la lecture en texte ; une
 * valeur qui en porte déjà une (posée par /api/contact) reste telle quelle.
 */
function neutraliseFormule(valeur) {
  const texte = String(valeur || '');
  return /^\s*[=+\-@]/.test(texte) ? "'" + texte : texte;
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(CONTACT_SHEET_NAME);

    // Crée l'onglet s'il n'existe pas encore
    if (!sheet) {
      sheet = ss.insertSheet(CONTACT_SHEET_NAME);
      const headers = ['Date', 'Type', 'Nom', 'Email', 'Objet', 'Message'];
      sheet.appendRow(headers);
      sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    }

    sheet.appendRow([
      neutraliseFormule(data.timestamp || new Date().toISOString()),
      neutraliseFormule(data.type),
      neutraliseFormule(data.name),
      neutraliseFormule(data.email),
      neutraliseFormule(data.subject),
      neutraliseFormule(data.message),
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({ success: true }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
function testeJetonFlinders() {
  const token = PropertiesService.getScriptProperties().getProperty(GITHUB_TOKEN_NAME);
  const r = UrlFetchApp.fetch('https://api.github.com/repos/' + GITHUB_USER + '/' + DEPOT_FLINDERS, {
    headers: { Authorization: 'token ' + token, Accept: 'application/vnd.github.v3+json' },
    muteHttpExceptions: true
  });
  const h = r.getHeaders();
  Logger.log('Code : ' + r.getResponseCode());
  Logger.log('Droits du jeton (jeton classique) : ' + (h['x-oauth-scopes'] || h['X-OAuth-Scopes'] || 'aucun → jeton fine-grained'));
  Logger.log('Expiration : ' + (h['github-authentication-token-expiration'] || h['GitHub-Authentication-Token-Expiration'] || 'non indiquée'));
}

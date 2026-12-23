// assistant.js -- moteur de l'assistant Q&R, commun aux sites French Place Names et
// Flinders Place Names (depot toponymes-commun). La page declare
// window.ASSISTANT_CONFIG (voir README.md) puis charge ce script, qui construit
// l'interface dans <div id="assistant-ui"></div>.
(() => {
    const CFG = window.ASSISTANT_CONFIG;
    const attr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const QUESTIONS = (CFG.questions || []).map((q, i) => `
                        <button class="question-chip" data-i18n="expert-q${i + 1}" data-question-fr="${attr(q.fr)}" data-question-en="${attr(q.en)}">${q.fr}</button>`).join('');
    const place = document.getElementById('assistant-ui');
    place.insertAdjacentHTML('beforebegin', `<main class="container" id="top">
        <div class="expert-container content-section">
            <div class="expert-header">
                <h1 class="expert-title">
                    <span data-i18n="expert-title">AI Assistant</span>
                </h1>
            </div>

            <div class="chat-container">
                <div id="chat-intro">
                    <div class="chat-intro-message">
                        <p data-i18n="expert-welcome"></p>
                    </div>
                    <div class="suggested-questions">${QUESTIONS}
                    </div>
                </div>
                <div class="chat-messages" id="chat-messages"></div>

                <div class="chat-input-container">
                    <form class="chat-input-form" id="chat-form">
                        <input
                            type="text"
                            class="chat-input"
                            id="chat-input"
                            placeholder="Ask your question..."
                            data-i18n-placeholder="expert-input-placeholder"
                            autocomplete="off"
                            maxlength="2000"
                        >
                        <button type="submit" class="chat-send-button" id="send-button" aria-label="Send">
                            <!-- Icones injectées via JS -->
                        </button>
                    </form>
                    <div class="chat-actions">
                        <button type="button" class="chat-reset-button" id="save-button"
                                data-i18n="expert-save">Sauvegarder la conversation</button>
                        <button type="button" class="chat-reset-button" id="reset-button"
                                data-i18n="expert-reset">Nouvelle conversation</button>
                    </div>
                </div>
            </div>
        </div>
    </main>`);
    place.remove();

        // Configuration de l'URL de l'API — toujours same-origin
        const API_URL = `${window.location.origin}/api/responses-chat`;

        const chatMessages = document.getElementById('chat-messages');
        const chatForm = document.getElementById('chat-form');
        const chatInput = document.getElementById('chat-input');
        const sendButton = document.getElementById('send-button');
        const resetButton = document.getElementById('reset-button');
        const saveButton = document.getElementById('save-button');

        // La réponse arrive mot à mot, et le fil se recollait en bas à chaque
        // fragment reçu. Celui qui avait commencé à lire voyait sa ligne fuir
        // vers le haut à chaque phrase : impossible de suivre.
        //
        // Désormais le fil ne suit la réponse que si le lecteur se trouve déjà
        // en bas. Dès qu'il remonte, on le laisse tranquille et le texte
        // continue de s'accumuler hors de vue. S'il redescend au bas du fil,
        // le suivi reprend de lui-même — c'est ce que font les autres
        // messageries, et cela n'exige aucun bouton.
        // Le fil suit la réponse tant que le lecteur n'a rien demandé. Au
        // premier geste de défilement de sa part, il prend la main : le texte
        // continue de s'écrire, mais le fil se fige et c'est lui qui avance au
        // rythme de sa lecture. Il garde la main jusqu'à sa prochaine question.
        //
        // On guette le geste — molette, doigt, touche — plutôt que la position.
        // La position ne distingue pas le lecteur du code : c'est nous qui
        // recollons le fil en bas à chaque fragment reçu, et l'événement
        // « scroll » qui en résulte est indiscernable du sien. Une version
        // antérieure s'y fiait et rendait la main au code dès que le lecteur,
        // en suivant son texte, repassait près du bas — le fil repartait sous
        // ses yeux, ce qu'il venait justement d'interrompre.
        let lecteurAPrisLaMain = false;

        const GESTES_DE_LECTURE = ['wheel', 'touchmove', 'pointerdown'];
        for (const geste of GESTES_DE_LECTURE) {
            chatMessages.addEventListener(geste, () => { lecteurAPrisLaMain = true; },
                                          { passive: true });
        }
        // Les touches de navigation valent le même geste, pour qui lit au clavier.
        const TOUCHES_DE_LECTURE = new Set([
            'PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' ']);
        chatMessages.addEventListener('keydown', (evt) => {
            if (TOUCHES_DE_LECTURE.has(evt.key)) lecteurAPrisLaMain = true;
        });

        // Recolle le fil en bas et rend la main au code. Pour les gestes
        // délibérés : envoi d'une question, erreur à montrer, reprise d'un
        // historique — autant de moments où le lecteur veut voir le bas du fil.
        const colleLeFilEnBas = () => {
            chatMessages.scrollTop = chatMessages.scrollHeight;
            lecteurAPrisLaMain = false;
        };
        let slowResponseTimer = null;
        let slowResponseNote = null;
        let chatHistory = [];

        const HISTORY_STORAGE_KEY = 'expert2ChatHistory';
        const HISTORY_TTL_MS = 30 * 60 * 1000; // 30 minutes

        let responseId = null; // Pour l'API Responses (previous_response_id)
        let isProcessing = false;
        let abortController = null;

        // Fonction pour nettoyer et formater le contenu
        function cleanAndFormatContent(content) {
            // Citations de l'API Responses : un bloc délimité par des caractères
            // de la zone Unicode à usage privé — U+E200 en tête, U+E202 entre
            // les renvois, U+E201 en queue. Rien ne les rend à l'écran, si bien
            // que le lecteur verrait « fileciteturn0file4turn0file6 » en clair
            // au milieu d'une phrase.
            content = content.replace(/[\s\S]*?/g, '');
            // Pendant le streaming le bloc arrive parfois coupé : on efface
            // aussi l'amorce restée ouverte en fin de texte, qui sans cela
            // clignoterait le temps d'un ou deux fragments.
            //
            // On ne le fait QUE si l'amorce est dans la queue du texte, ce
            // qu'elle est par construction pendant le streaming. Sans cette
            // reserve, une amorce restee ouverte au milieu d'une reponse
            // emporterait tout ce qui suit -- et, pire, la version amputee
            // partirait dans l'historique local, ou elle resterait apres
            // rechargement. Ailleurs qu'en queue, la regle suivante se
            // contente de retirer le delimiteur et garde le texte.
            const amorce = content.lastIndexOf('\uE200');
            if (amorce !== -1 && amorce >= content.length - 400) {
                content = content.slice(0, amorce);
            }
            // Ceinture et bretelles : tout délimiteur isolé de cette zone.
            // Aucun texte légitime du corpus n'y puise.
            content = content.replace(/[-]/g, '');
            // Ancien format des citations, du temps de l'API Assistants
            content = content.replace(/【[^】]*】/g, '');
            // Normaliser les retours à la ligne, conserver la mise en forme d'origine
            return content.replace(/\r\n?/g, '\n').trim();
        }

        // Mode sans Markdown : rendu brut sécurisé
        const escapeHtml = (str) => str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');

        const escapeAttr = (str) => str
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;');

        const buildSafeExternalUrl = (rawValue) => {
            if (!rawValue) {
                return null;
            }

            if (/["'<>`]/.test(rawValue)) {
                return null;
            }

            const candidate = rawValue.startsWith('http://') || rawValue.startsWith('https://')
                ? rawValue
                : `https://${rawValue}`;

            try {
                const url = new URL(candidate);
                if (!['http:', 'https:'].includes(url.protocol)) {
                    return null;
                }
                return url.toString();
            } catch {
                return null;
            }
        };

        const buildSafeWikipediaUrl = (lang, rawValue) => {
            if (!rawValue) {
                return null;
            }

            const normalizedLang = lang === 'fr' ? 'fr' : 'en';
            let title = rawValue.trim();
            if (!title) {
                return null;
            }
            // Un identifiant déjà encodé (« d%27Alembert ») serait encodé deux fois.
            try { title = decodeURIComponent(title); } catch (e) { /* « % » isolé : tel quel */ }

            return `https://${normalizedLang}.wikipedia.org/wiki/${encodeURIComponent(title)}`;
        };

        // Dany Breelle, auteure du projet, n'a pas de fiche Wikipedia : son nom
        // mene a la page « L'auteure » du site plutot qu'a une page inexistante.
        const estAuteure = (valeur) => {
            let v = String(valeur || '');
            try { v = decodeURIComponent(v); } catch (e) { /* tel quel */ }
            v = v.replace(/_/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
                .replace(/\s+/g, ' ').trim().toLowerCase();
            return /^dany (breelle|brelle)$/.test(v);
        };
        const lienAuteure = (texte) =>
            `<a href="author.html" data-auteure="1">${escapeHtml(texte)}</a>`;

        // Le modele propose des fiches Wikipedia qui n'existent pas toujours.
        // Chaque lien est verifie aupres de l'API de Wikipedia : fiche absente
        // dans la langue demandee -> on essaie l'autre langue (fr/en) ; absente
        // dans les deux -> le lien disparait, le nom reste en texte. Les
        // reponses sont mises en cache pour la session. En cas d'erreur reseau,
        // on laisse le lien tel quel.
        const cacheWiki = new Map();
        const ficheExiste = (lang, titre) => {
            const cle = `${lang}:${titre}`;
            if (!cacheWiki.has(cle)) {
                const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&titles=${encodeURIComponent(titre)}`;
                cacheWiki.set(cle, fetch(url)
                    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
                    .then((j) => {
                        const pages = Object.values(j?.query?.pages || {});
                        return pages.length > 0 && pages.every((pg) => !('missing' in pg) && !('invalid' in pg));
                    })
                    .catch(() => { cacheWiki.delete(cle); return null; }));
            }
            return cacheWiki.get(cle);
        };
        const urlWikipediaValide = async (href) => {
            const m = String(href).match(/^https?:\/\/(fr|en)\.(?:m\.)?wikipedia\.org\/wiki\/([^#?]+)/i);
            if (!m) return href;
            const lang = m[1].toLowerCase();
            let titre = m[2];
            try { titre = decodeURIComponent(titre); } catch (e) { /* tel quel */ }
            titre = titre.replace(/_/g, ' ');
            const ici = await ficheExiste(lang, titre);
            if (ici !== false) return href; // existe, ou verification impossible
            const autre = lang === 'fr' ? 'en' : 'fr';
            if (await ficheExiste(autre, titre) === true) {
                return `https://${autre}.wikipedia.org/wiki/${encodeURIComponent(titre.replace(/ /g, '_'))}`;
            }
            return null;
        };
        const nettoieLiensWikipedia = (conteneur) => Promise.all(
            [...conteneur.querySelectorAll('a[href*="wikipedia.org/wiki/"]:not([data-wiki])')].map((a) => {
                a.setAttribute('data-wiki', 'verif');
                return urlWikipediaValide(a.getAttribute('href')).then((url) => {
                    if (url) {
                        a.setAttribute('href', url);
                        a.setAttribute('data-wiki', 'ok');
                    } else {
                        a.replaceWith(document.createTextNode(a.textContent));
                    }
                });
            }));
        // Les reponses sont reecrites a chaque fragment recu, et les
        // conversations restaurees sont rendues d'un bloc : on observe le fil
        // et l'on verifie tout nouveau lien Wikipedia qui y apparait.
        let verifWikiPrevue = false;
        new MutationObserver(() => {
            if (verifWikiPrevue) return;
            verifWikiPrevue = true;
            requestAnimationFrame(() => {
                verifWikiPrevue = false;
                nettoieLiensWikipedia(chatMessages);
            });
        }).observe(chatMessages, { childList: true, subtree: true });
        nettoieLiensWikipedia(chatMessages);

        // Chaque toponyme et chaque journee de journal s'ouvrent sur la carte du
        // site qui les porte : Flinders sur Flinders Place Names, Baudin et
        // d'Entrecasteaux sur French Place Names. Sur son propre site, le lien
        // reste relatif ; hors de la page (conversation enregistree), il est
        // absolu.
        const SITE_PUBLIC = CFG.sites[CFG.ici];
        const NAVIRES_FLINDERS = ["l'investigator", 'le porpoise', 'le cumberland'];
        const versSite = (site, ancre, absolu) => (site === CFG.ici && !absolu)
            ? `map.html#${encodeURIComponent(ancre)}`
            : `${CFG.sites[site]}/map.html#${encodeURIComponent(ancre)}`;
        const lienCarte = (code, absolu = false) =>
            versSite(/^flinders/i.test(code) ? 'flinders' : 'french', code, absolu);
        const lienJournee = (cible, absolu = false) => {
            const navire = (String(cible).split('@')[1] || '').trim().toLowerCase();
            return versSite(NAVIRES_FLINDERS.includes(navire) ? 'flinders' : 'french', cible, absolu);
        };

        const buildSafeMapHref = (rawValue) => {
            if (!rawValue) {
                return null;
            }

            const code = rawValue.trim();
            if (!/^(Baudin|Entre|Flinders)[A-Za-z0-9_-]+$/i.test(code)) {
                return null;
            }

            return lienCarte(code);
        };

        const normalizePlaceCode = (rawValue = '') => {
            const trimmed = rawValue.trim();
            if (!trimmed) {
                return '';
            }

            const baudinMatch = trimmed.match(/^baudin(\d+)$/i);
            if (baudinMatch) {
                return `Baudin${baudinMatch[1].padStart(3, '0')}`;
            }

            const entreMatch = trimmed.match(/^entre(\d+)$/i);
            if (entreMatch) {
                return `Entre${entreMatch[1].padStart(2, '0')}`;
            }

            // Les 351 toponymes de Flinders sont codes Flinders001 a Flinders351.
            const flindersMatch = trimmed.match(/^flinders(\d+)$/i);
            if (flindersMatch) {
                return `Flinders${flindersMatch[1].padStart(3, '0')}`;
            }

            return '';
        };

        // Index mémoire des lieux (chargé à la demande)
        let placeIndexPromise = null;

        const normalizeName = (name) => name
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[.'’-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const stripFrenchArticles = (value) => value
            .replace(/\b(l|le|la|les|d|de|des|du|au|aux)\b/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const buildPlaceNameVariants = (rawName) => {
            const variants = new Set();
            const addVariant = (value) => {
                const normalized = normalizeName(value);
                if (normalized) {
                    variants.add(normalized);
                }
            };

            addVariant(rawName);
            const base = normalizeName(rawName);
            if (!base) {
                return variants;
            }

            const saintExpanded = base
                .replace(/\bst\b/g, 'saint')
                .replace(/\bste\b/g, 'sainte');

            const saintAbbreviated = base
                .replace(/\bsaint\b/g, 'st')
                .replace(/\bsainte\b/g, 'ste');

            [base, saintExpanded, saintAbbreviated].forEach((value) => {
                addVariant(value);
                addVariant(stripFrenchArticles(value));
                addVariant(value.replace(/\baignant\b/g, 'aignan'));
                addVariant(value.replace(/\baignan\b/g, 'aignant'));
            });

            return variants;
        };

        const levenshteinDistance = (a, b) => {
            if (a === b) {
                return 0;
            }
            if (!a.length) {
                return b.length;
            }
            if (!b.length) {
                return a.length;
            }

            const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
            for (let i = 0; i < a.length; i += 1) {
                let diagonal = previous[0];
                previous[0] = i + 1;

                for (let j = 0; j < b.length; j += 1) {
                    const nextDiagonal = previous[j + 1];
                    const cost = a[i] === b[j] ? 0 : 1;
                    previous[j + 1] = Math.min(
                        previous[j + 1] + 1,
                        previous[j] + 1,
                        diagonal + cost
                    );
                    diagonal = nextDiagonal;
                }
            }

            return previous[b.length];
        };

        const resolveUniqueCodeFromMatches = (matches) => {
            const codes = new Set();
            matches.forEach((match) => match.forEach((code) => codes.add(code)));
            return codes.size === 1 ? [...codes][0] : null;
        };

        const getStateAliases = (state) => {
            const upperState = (state || '').toUpperCase();
            const aliases = {
                TAS: 'tas tasmania tasmanie',
                WA: 'wa western australia australie occidentale',
                SA: 'sa south australia australie meridionale australie méridionale',
                VIC: 'vic victoria',
                NSW: 'nsw new south wales nouvelle galles du sud'
            };
            return aliases[upperState] || upperState.toLowerCase();
        };

        const tokenizeContext = (text) => {
            const stopWords = new Set([
                'dans', 'avec', 'pour', 'that', 'this', 'from', 'sur', 'des', 'les', 'the',
                'une', 'est', 'and', 'par', 'aux', 'du', 'de', 'la', 'le', 'en', 'au', 'un',
                'its', 'son', 'ses', 'mais', 'plus', 'near', 'into', 'lui', 'elle'
            ]);

            return [...new Set(
                normalizeName(text)
                    .split(' ')
                    .filter((token) => token.length >= 4 && !stopWords.has(token))
            )];
        };

        const scoreCandidateAgainstContext = (entry, contextText) => {
            if (!contextText) {
                return 0;
            }

            const haystack = normalizeName([
                entry.frenchName,
                entry.variantName,
                entry.ausEName,
                entry.characteristic_fr,
                entry.characteristic,
                entry.history_fr,
                entry.history,
                getStateAliases(entry.state)
            ].filter(Boolean).join(' '));

            if (!haystack) {
                return 0;
            }

            let score = 0;
            tokenizeContext(contextText).forEach((token) => {
                if (haystack.includes(token)) {
                    score += token.length >= 8 ? 3 : 1;
                }
            });

            return score;
        };

        const disambiguateCodesWithContext = (codes, entriesByCode, contextText) => {
            if (!contextText || codes.size <= 1) {
                return null;
            }

            let bestCode = null;
            let bestScore = 0;
            let isTie = false;

            codes.forEach((code) => {
                const entry = entriesByCode.get(code);
                const score = scoreCandidateAgainstContext(entry, contextText);
                if (score > bestScore) {
                    bestScore = score;
                    bestCode = code;
                    isTie = false;
                } else if (score === bestScore) {
                    isTie = true;
                }
            });

            return bestScore > 0 && !isTie ? bestCode : null;
        };

        async function loadPlaceIndex() {
            if (placeIndexPromise) return placeIndexPromise;

            placeIndexPromise = (async () => {
                try {
                    // Les trois expeditions, comme map.html : sans flinders.json,
                    // les 351 toponymes de Flinders s'affichaient en lien bleu
                    // mais ne menaient nulle part, la carte ne recevant aucun code.
                    const [baudin, entre, flinders] = await Promise.all([
                        fetch('data/baudin.json', { cache: 'no-cache' }).then((r) => r.json()),
                        fetch('data/entrecasteaux.json', { cache: 'no-cache' }).then((r) => r.json()),
                        fetch('data/flinders.json', { cache: 'no-cache' }).then((r) => r.json())
                    ]);

                    const index = new Map();
                    const searchableKeys = [];
                    const knownCodes = new Set();
                    const entriesByCode = new Map();

                    const addEntry = (entry) => {
                        const normalizedCode = normalizePlaceCode(entry.code || '');
                        if (normalizedCode) {
                            knownCodes.add(normalizedCode);
                            entriesByCode.set(entry.code, entry);
                        }

                        const names = [entry.frenchName, entry.variantName, entry.ausEName].filter(Boolean);
                        names.forEach((n) => {
                            // Trim les espaces en début et fin AVANT normalisation
                            const trimmed = (n || '').trim();
                            if (!trimmed) return;

                            buildPlaceNameVariants(trimmed).forEach((key) => {
                                if (!index.has(key)) index.set(key, new Set());
                                index.get(key).add(entry.code);
                                searchableKeys.push({ key, code: entry.code });
                            });
                        });
                    };

                    [...baudin, ...entre, ...flinders].forEach(addEntry);
                    return { index, searchableKeys, knownCodes, entriesByCode };
                } catch (err) {
                    console.error('Failed to load place index', err);
                    return { index: new Map(), searchableKeys: [], knownCodes: new Set(), entriesByCode: new Map() };
                }
            })();

            return placeIndexPromise;
        }

        async function resolvePlaceToCode(name, contextText = '') {
            if (!name) return null;
            const { index, searchableKeys, knownCodes, entriesByCode } = await loadPlaceIndex();
            const directCode = normalizePlaceCode(name);
            if (directCode && knownCodes.has(directCode)) {
                return directCode;
            }

            const inputVariants = [...buildPlaceNameVariants(name)];
            const directMatches = inputVariants
                .map((key) => index.get(key))
                .filter(Boolean);

            const directMatchCode = resolveUniqueCodeFromMatches(
                directMatches
            );
            if (directMatchCode) {
                return directMatchCode;
            }

            const disambiguatedDirectCode = disambiguateCodesWithContext(
                new Set(directMatches.flatMap((match) => [...match])),
                entriesByCode,
                contextText
            );
            if (disambiguatedDirectCode) {
                return disambiguatedDirectCode;
            }

            let bestDistance = Infinity;
            let bestCodes = new Set();

            inputVariants.forEach((inputKey) => {
                searchableKeys.forEach(({ key, code }) => {
                    const distance = levenshteinDistance(inputKey, key);
                    if (distance > 2) {
                        return;
                    }

                    if (distance < bestDistance) {
                        bestDistance = distance;
                        bestCodes = new Set([code]);
                    } else if (distance === bestDistance) {
                        bestCodes.add(code);
                    }
                });
            });

            if (bestDistance <= 2 && bestCodes.size === 1) {
                return [...bestCodes][0];
            }

            if (bestDistance <= 2) {
                return disambiguateCodesWithContext(bestCodes, entriesByCode, contextText);
            }

            return null;
        }

        async function handlePlaceClick(event, placeName, contextText = '') {
            event.preventDefault();
            const code = await resolvePlaceToCode(placeName, contextText);
            if (code) {
                sessionStorage.setItem('expertScrollY', window.scrollY);
                sessionStorage.setItem('expertChatScrollTop', chatMessages.scrollTop);
                window.location.href = lienCarte(code);
            }
        }

        document.addEventListener('click', (evt) => {
            const link = evt.target.closest('a[data-place]');
            if (!link) return;
            const placeName = link.getAttribute('data-place');
            const messageContent = link.closest('.message-content');
            const contextText = messageContent ? messageContent.textContent || '' : '';
            handlePlaceClick(evt, placeName, contextText);
        });

        // --- Renvois vers une journée de journal -----------------------------
        //
        // Le modèle peut citer une journée précise d'un journal de bord. La
        // carte sait ouvrir la fiche du jour, qui porte déjà les récits tenus
        // ce jour-là à ce bord. Encore faut-il qu'un relevé existe : bien des
        // journées de journal n'en ont pas, et Flinders ne donne sa position
        // que de loin en loin.
        //
        // On ne fait donc pas confiance au modèle : la page vérifie dans
        // data/journaux_reperes.json qu'un point existe pour cette date et
        // cette coque. Sinon, le texte reste du texte. Un renvoi mort est
        // impossible.
        let reperesJournaux = null;
        fetch('data/journaux_reperes.json', { cache: 'force-cache' })
            .then((r) => (r.ok ? r.json() : null))
            .then((index) => { reperesJournaux = index; })
            .catch(() => { reperesJournaux = null; });

        // Une valeur de renvoi : 1801-07-18@l'Investigator
        const RENVOI_JOURNEE = /^(\d{4}-\d{2}-\d{2})\s*@\s*(.+)$/;

        const journeeExiste = (date, navire) => {
            if (!reperesJournaux) return false;
            const coques = reperesJournaux[date];
            if (!coques) return false;
            const voulu = navire.trim().toLowerCase();
            return coques.some((c) => c.toLowerCase() === voulu);
        };

        document.addEventListener('click', (evt) => {
            const lien = evt.target.closest('a[data-journal]');
            if (!lien) return;
            // Autre site (nouvel onglet) ou Cmd/Ctrl+clic : on laisse faire le navigateur.
            if (lien.target === '_blank' || evt.metaKey || evt.ctrlKey || evt.shiftKey) return;
            evt.preventDefault();
            sessionStorage.setItem('expertScrollY', window.scrollY);
            sessionStorage.setItem('expertChatScrollTop', chatMessages.scrollTop);
            window.location.href = lienJournee(lien.getAttribute('data-journal'));
        });

        // Gras **texte** et italique *texte*, sur un fragment déjà échappé
        function rendreEnLigne(fragment) {
            return fragment
                .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
                .replace(/\*(.+?)\*/g, '<em>$1</em>');
        }

        const LIGNE_TABLEAU = /^\s*\|.*\|\s*$/;
        const SEPARATEUR_TABLEAU = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
        const ELEMENT_LISTE = /^(\s*)([-*+•]|\d{1,3}[.)])\s+(.*)$/;

        function cellulesTableau(ligne) {
            return ligne.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
        }

        // Tableau Markdown (en-tête, séparateur |---|, lignes) -> <table>.
        // Aucun saut de ligne dans le HTML produit : .message-content est en
        // white-space: pre-wrap, et il s'afficherait comme une ligne vide.
        function rendreTableau(lignes) {
            const alignements = cellulesTableau(lignes[1]).map((c) =>
                c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : '');
            const cellule = (balise, contenu, i) => {
                const align = alignements[i] ? ` style="text-align:${alignements[i]}"` : '';
                return `<${balise}${align}>${rendreEnLigne(contenu)}</${balise}>`;
            };
            const entete = cellulesTableau(lignes[0]);
            const corps = lignes.slice(2).map((l) => {
                const cellules = cellulesTableau(l);
                return '<tr>' + entete.map((_, i) => cellule('td', cellules[i] || '', i)).join('') + '</tr>';
            });
            return '<div class="chat-table-wrap"><table class="chat-table"><thead><tr>'
                + entete.map((c, i) => cellule('th', c, i)).join('')
                + '</tr></thead><tbody>' + corps.join('') + '</tbody></table></div>';
        }

        // Liste à puces ou numérotée, avec imbrication selon l'indentation
        function rendreListe(elements) {
            let html = '';
            const pile = [];
            elements.forEach(({ indent, ordonnee, debut, contenu }) => {
                while (pile.length && indent < pile[pile.length - 1].indent) {
                    html += `</li></${pile.pop().balise}>`;
                }
                const balise = ordonnee ? 'ol' : 'ul';
                let sommet = pile[pile.length - 1];
                if (sommet && indent === sommet.indent && sommet.balise !== balise) {
                    // puces puis numéros au même niveau : deux listes distinctes
                    html += `</li></${pile.pop().balise}>`;
                    sommet = pile[pile.length - 1];
                }
                if (!sommet || indent > sommet.indent) {
                    const start = ordonnee && debut !== 1 ? ` start="${debut}"` : '';
                    html += `<${balise}${start}>`;
                    pile.push({ indent, balise });
                } else {
                    html += '</li>';
                }
                html += `<li>${rendreEnLigne(contenu)}`;
            });
            while (pile.length) html += `</li></${pile.pop().balise}>`;
            return html;
        }

        // Assemble les lignes échappées en blocs : tableaux, listes, texte.
        function rendreBlocs(lignes) {
            const blocs = [];
            let i = 0;
            while (i < lignes.length) {
                const ligne = lignes[i];

                if (LIGNE_TABLEAU.test(ligne) && SEPARATEUR_TABLEAU.test(lignes[i + 1] || '')) {
                    const lignesTableau = [ligne, lignes[i + 1]];
                    i += 2;
                    while (i < lignes.length && LIGNE_TABLEAU.test(lignes[i])) lignesTableau.push(lignes[i++]);
                    blocs.push({ bloc: true, html: rendreTableau(lignesTableau) });
                    continue;
                }

                if (ELEMENT_LISTE.test(ligne)) {
                    const elements = [];
                    while (i < lignes.length) {
                        const m = lignes[i].match(ELEMENT_LISTE);
                        if (m) {
                            elements.push({
                                indent: m[1].replace(/\t/g, '    ').length,
                                ordonnee: /\d/.test(m[2]),
                                debut: parseInt(m[2], 10) || 1,
                                contenu: m[3]
                            });
                            i++;
                        } else if (lignes[i].trim() === '' && ELEMENT_LISTE.test(lignes[i + 1] || '')) {
                            i++; // ligne vide entre deux éléments : la liste continue
                        } else if (lignes[i].trim() !== '' && /^\s{2,}/.test(lignes[i])) {
                            // ligne de suite indentée : rattachée à l'élément courant
                            elements[elements.length - 1].contenu += '<br>' + lignes[i].trim();
                            i++;
                        } else {
                            break;
                        }
                    }
                    blocs.push({ bloc: true, html: rendreListe(elements) });
                    continue;
                }

                // Titres Markdown, de # a ###### => bleu + gras.
                const titre = ligne.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
                blocs.push({
                    bloc: false,
                    vide: ligne.trim() === '',
                    html: titre
                        ? `<strong style="color: var(--primary-blue);">${rendreEnLigne(titre[1])}</strong>`
                        : rendreEnLigne(ligne)
                });
                i++;
            }

            // Les lignes de texte sont reliées par <br> ; autour d'un tableau ou
            // d'une liste, les lignes vides sont superflues (le bloc a ses marges).
            let html = '';
            let dernier = null;
            blocs.forEach((b, k) => {
                const prec = blocs[k - 1];
                const suiv = blocs[k + 1];
                if (b.vide && ((prec && prec.bloc) || (suiv && suiv.bloc))) return;
                if (!b.bloc && dernier && !dernier.bloc) html += '<br>';
                html += b.html;
                dernier = b;
            });
            return html;
        }

        // Rendu minimal : échappement + gras/italique + tableaux + listes + liens (format personnalisé [texte]{type:valeur})
        function markdownToHtml(text) {
            const placeholders = [];
            const token = (id) => `__PLACEHOLDER_${id}__`;
            const currentLang = localStorage.getItem('language') || 'en';

            let intermediate = text;

            // Nouveau format personnalisé [texte]{type:identifiant}
            intermediate = intermediate.replace(/\[([^\]]+)\]\{([^}]+)\}/g, (match, label, id) => {
                let html;

                const typedMatch = id.match(/^([a-zA-Z]+):(.*)$/);
                if (typedMatch) {
                    const [, rawType, rawValue] = typedMatch;
                    const type = rawType.toLowerCase();
                    const value = rawValue.trim();

                    if (type === 'url') {
                        const url = buildSafeExternalUrl(value);
                        if (!url) {
                            html = escapeHtml(label);
                        } else {
                            const wikiMatch = url.match(/wikipedia\.org\/wiki\/([^#?\s]+)/i);
                            const linkText = wikiMatch
                                ? decodeURIComponent(wikiMatch[1]).replace(/_/g, ' ')
                                : label;
                            html = `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkText)}</a>`;
                        }
                    } else if (type === 'person' && estAuteure(value)) {
                        html = lienAuteure(label || 'Dany Bréelle');
                    } else if (type === 'person') {
                        const wikiLang = currentLang === 'fr' ? 'fr' : 'en';
                        const wikiUrl = buildSafeWikipediaUrl(wikiLang, value);
                        const linkText = label || decodeURIComponent(value).replace(/_/g, ' ');
                        html = wikiUrl
                            ? `<a href="${escapeAttr(wikiUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkText)}</a>`
                            : escapeHtml(linkText);
                    } else if (type === 'place') {
                        html = `<a href="#" data-place="${escapeAttr(value)}" class="place-link">${escapeHtml(label)}</a>`;
                    } else if (type === 'journal') {
                        // On n'affiche le renvoi que si le relevé existe. La
                        // fonction est rejouée à chaque fragment reçu : même si
                        // l'index n'était pas encore chargé au premier passage,
                        // le rendu final, lui, tranchera avec l'index en main.
                        const jour = value.match(RENVOI_JOURNEE);
                        if (jour && journeeExiste(jour[1], jour[2])) {
                            const cible = `${jour[1]}@${jour[2].trim()}`;
                            // Le lien porte sa vraie destination : la barre d'etat
                            // la montre, et Cmd+clic l'ouvre dans un onglet. Une
                            // journee tenue a bord d'un navire de l'autre site
                            // (le Geographe vu depuis Flinders, l'Investigator vu
                            // depuis French Place Names) n'est cartographiee que
                            // la-bas : on l'ouvre dans un nouvel onglet, signale
                            // par une fleche, pour ne pas perdre la conversation.
                            const href = lienJournee(cible);
                            const ailleurs = /^https?:/i.test(href);
                            const nomSite = /flinders/i.test(href) ? 'Flinders Place Names' : 'French Place Names';
                            const navire = jour[2].trim();
                            const infobulle = currentLang === 'fr'
                                ? `S'ouvre dans un nouvel onglet, sur la carte de ${nomSite} (journal ${('de ' + navire).replace(/^de le /i, 'du ').replace(/^de les /i, 'des ')})`
                                : `Opens in a new tab, on the ${nomSite} map (log of ${navire})`;
                            html = ailleurs
                                ? `<a href="${escapeAttr(href)}" data-journal="${escapeAttr(cible)}" class="journal-link journal-link-ailleurs" target="_blank" rel="noopener" title="${escapeAttr(infobulle)}">${escapeHtml(label)}&nbsp;↗</a>`
                                : `<a href="${escapeAttr(href)}" data-journal="${escapeAttr(cible)}" class="journal-link">${escapeHtml(label)}</a>`;
                        } else {
                            html = escapeHtml(label);
                        }
                    } else {
                        // fallback type inconnu -> lien externe si ressemble à URL, sinon texte simple
                        if (value.startsWith('http')) {
                            const safeUrl = buildSafeExternalUrl(value);
                            html = safeUrl
                                ? `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`
                                : escapeHtml(label);
                        } else {
                            html = escapeHtml(label);
                        }
                    }
                } else if (id.startsWith('https://') || id.startsWith('http://')) {
                    const safeUrl = buildSafeExternalUrl(id);
                    if (safeUrl) {
                        const wikiMatch = safeUrl.match(/wikipedia\.org\/wiki\/([^#?\s]+)/i);
                        const linkText = wikiMatch
                            ? decodeURIComponent(wikiMatch[1]).replace(/_/g, ' ')
                            : label;
                        html = `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkText)}</a>`;
                    } else {
                        html = escapeHtml(label);
                    }
                } else if (/^Baudin/i.test(id) || /^Entre/i.test(id)) {
                    // Compat legacy: codes directs
                    const safeMapHref = buildSafeMapHref(id);
                    html = safeMapHref
                        ? `<a href="${escapeAttr(safeMapHref)}">${escapeHtml(label)}</a>`
                        : escapeHtml(label);
                } else if (estAuteure(id)) {
                    html = lienAuteure(label || 'Dany Bréelle');
                } else {
                    // Fallback: supposé Wikipedia EN/FR selon langue
                    const wikiLang = currentLang === 'fr' ? 'fr' : 'en';
                    const wikiUrl = buildSafeWikipediaUrl(wikiLang, id);
                    const linkText = decodeURIComponent(id).replace(/_/g, ' ');
                    html = wikiUrl
                        ? `<a href="${escapeAttr(wikiUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkText)}</a>`
                        : escapeHtml(linkText);
                }

                const placeholderId = placeholders.length;
                placeholders.push(html);
                return token(placeholderId);
            });

            // Anciens liens markdown [label](url) - pour compatibilité
            intermediate = intermediate.replace(/\[([^\]]+)\]\((https?:[^\s)]+)\)/g, (match, label, url) => {
                const safeUrl = buildSafeExternalUrl(url);
                const wikiMatch = safeUrl && safeUrl.match(/wikipedia\.org\/wiki\/([^#?\s]+)/i);
                const linkText = wikiMatch
                    ? decodeURIComponent(wikiMatch[1]).replace(/_/g, ' ')
                    : label;
                const html = safeUrl
                    ? `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkText)}</a>`
                    : escapeHtml(label);
                const id = placeholders.length;
                placeholders.push(html);
                return token(id);
            });

            // URLs nues -> liens cliquables
            intermediate = intermediate.replace(/https?:\/\/[^\s<>"']+/g, (url) => {
                const safeUrl = buildSafeExternalUrl(url);
                const wikiMatch = safeUrl && safeUrl.match(/wikipedia\.org\/wiki\/([^#?\s]+)/i);
                const linkText = wikiMatch
                    ? decodeURIComponent(wikiMatch[1]).replace(/_/g, ' ')
                    : url.replace(/^https?:\/\//, '');
                const html = safeUrl
                    ? `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkText)}</a>`
                    : escapeHtml(url);
                const id = placeholders.length;
                placeholders.push(html);
                return token(id);
            });

            // Échapper le reste, puis découper en blocs (tableaux, listes, texte)
            let safe = rendreBlocs(escapeHtml(intermediate).split('\n'));

            // Restaurer les liens
            placeholders.forEach((html, idx) => {
                // Par une fonction : dans une chaine de remplacement, un « $` »
                // venu du texte recopierait le HTML qui precede.
                safe = safe.replace(token(idx), () => html);
            });

            return safe;
        }

        // Fonction pour ajouter un message
        function addMessage(content, isUser = false) {
            const messageDiv = document.createElement('div');
            messageDiv.className = `message ${isUser ? 'message-user' : 'message-assistant'}`;

            const contentDiv = document.createElement('div');
            contentDiv.className = 'message-content';

            if (isUser) {
                contentDiv.textContent = content;
            } else {
                // Nettoyer le contenu (supprimer citations)
                content = cleanAndFormatContent(content);
                // Afficher le texte brut avec retours à la ligne
                contentDiv.innerHTML = escapeHtml(content).replace(/\n/g, '<br>');
            }

            messageDiv.appendChild(contentDiv);
            chatMessages.appendChild(messageDiv);
            colleLeFilEnBas();

            return contentDiv;
        }

        // Fonction pour afficher l'indicateur de frappe
        function showTypingIndicator() {
            const typingDiv = document.createElement('div');
            typingDiv.className = 'message message-assistant';
            typingDiv.id = 'typing-indicator';

            const indicator = document.createElement('div');
            indicator.className = 'typing-indicator';
            indicator.innerHTML = '<span></span><span></span><span></span>';

            typingDiv.appendChild(indicator);
            chatMessages.appendChild(typingDiv);
            colleLeFilEnBas();
        }

        // Fonction pour masquer l'indicateur de frappe
        function hideTypingIndicator() {
            const indicator = document.getElementById('typing-indicator');
            if (indicator) {
                indicator.remove();
            }
        }

        // Fonction pour afficher une erreur
        function showError(message) {
            const errorDiv = document.createElement('div');
            errorDiv.className = 'error-message';
            errorDiv.textContent = message;
            chatMessages.appendChild(errorDiv);
            colleLeFilEnBas();
        }

        const sendIcon = `
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3.4 20.6 21 12 3.4 3.4 3 10.5l10.5 1.5L3 13.5z"/>
            </svg>`;
        const stopIcon = `
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="4" y="4" width="16" height="16" rx="2" ry="2"/>
            </svg>`;

        const scrollChatToBottom = () => {
            requestAnimationFrame(() => {
                colleLeFilEnBas();
            });
        };

        const saveChatHistory = () => {
            const payload = {
                timestamp: Date.now(),
                messages: chatHistory,
                responseId
            };
            try {
                localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(payload));
            } catch (err) {
                console.warn('Unable to persist chat history', err);
            }
        };

        // Repart d'une conversation vierge. C'est aussi la porte de sortie quand
        // le fil s'est envase : une reponse tranchee, un identifiant devenu
        // caduc, un historique qu'on ne veut plus voir.
        const remetLaConversationAZero = () => {
            try {
                abortController?.abort();
            } catch {
                // rien a faire : la requete etait deja close
            }
            chatHistory = [];
            responseId = null;
            isProcessing = false;
            try {
                localStorage.removeItem(HISTORY_STORAGE_KEY);
            } catch (err) {
                console.warn('Unable to clear chat history', err);
            }
            chatMessages.innerHTML = '';
            const intro = document.getElementById('chat-intro');
            if (intro) intro.hidden = false;
            clearSlowResponseNote();
            hideTypingIndicator();
            colleLeFilEnBas();
            chatInput.value = '';
            chatInput.focus();
        };

        // --- Sauvegarde de la conversation ----------------------------------
        //
        // Le fil s'efface au bout d'une demi-heure et le bouton de remise a zero
        // ne previent plus : il faut pouvoir emporter un echange qu'on a mis du
        // temps a construire. On ecrit du Markdown, lisible tel quel et
        // reutilisable ailleurs.
        const COMPTEUR_SAUVEGARDE = 'expertNumeroSauvegarde';

        const prochainNomDeFichier = () => {
            let numero = 1;
            try {
                numero = Math.max(1, parseInt(localStorage.getItem(COMPTEUR_SAUVEGARDE), 10) || 1);
            } catch {
                // stockage indisponible : on repart de un
            }
            const jour = new Date().toISOString().slice(0, 10);
            return `FrenchPlacenames-${jour}-${String(numero).padStart(3, '0')}.html`;
        };

        const avanceLeCompteur = () => {
            try {
                const numero = parseInt(localStorage.getItem(COMPTEUR_SAUVEGARDE), 10) || 1;
                localStorage.setItem(COMPTEUR_SAUVEGARDE, String(numero + 1));
            } catch {
                // sans compteur, le nom propose restera le meme : sans gravite
            }
        };

        // Les renvois du chatbot ne valent que dans la page : un lien de lieu ne
        // porte qu'un nom, que la page resout en code avant d'ouvrir la carte.
        // Hors d'ici, il faut une adresse complete. On rejoue donc la resolution
        // et l'on reecrit chaque ancre ; celles qu'on ne sait pas resoudre
        // perdent leur lien plutot que de mener nulle part.
        const rendAbsoluesLesAncres = async (conteneur, texteDeContexte) => {
            for (const lien of conteneur.querySelectorAll('a[data-auteure]')) {
                lien.setAttribute('href', `${SITE_PUBLIC}/author.html`);
                lien.removeAttribute('data-auteure');
            }
            await nettoieLiensWikipedia(conteneur);
            for (const lien of conteneur.querySelectorAll('a[data-journal]')) {
                const cible = lien.getAttribute('data-journal');
                lien.setAttribute('href', lienJournee(cible, true));
                lien.removeAttribute('data-journal');
            }
            for (const lien of conteneur.querySelectorAll('a[data-place]')) {
                const nom = lien.getAttribute('data-place');
                const code = await resolvePlaceToCode(nom, texteDeContexte);
                if (code) {
                    lien.setAttribute('href', lienCarte(code, true));
                } else {
                    lien.replaceWith(document.createTextNode(lien.textContent));
                    continue;
                }
                lien.removeAttribute('data-place');
            }
            for (const lien of conteneur.querySelectorAll('a[href]')) {
                lien.setAttribute('target', '_blank');
                lien.setAttribute('rel', 'noopener noreferrer');
                lien.removeAttribute('class');
            }
        };

        // Un document autonome : peu de gens ouvrent un .md, et ses liens ne se
        // cliquent pas. Le HTML s'ouvre dans n'importe quel navigateur et mene
        // au site d'un clic.
        const conversationEnHtml = async () => {
            const lang = localStorage.getItem('language') || 'en';
            const fr = lang === 'fr';
            const titre = fr ? 'Conversation — Noms français du littoral australien'
                             : 'Conversation — French place names along the Australian coastline';
            const quand = new Date().toLocaleString(fr ? 'fr-FR' : 'en-AU');

            const corps = document.createElement('div');
            for (const entree of chatHistory) {
                const bloc = document.createElement('div');
                bloc.className = entree?.role === 'user' ? 'question' : 'reponse';
                if (entree?.role === 'user') {
                    bloc.textContent = entree.content || '';
                } else {
                    bloc.innerHTML = markdownToHtml(cleanAndFormatContent(entree?.content || ''));
                    await rendAbsoluesLesAncres(bloc, entree?.content || '');
                }
                corps.appendChild(bloc);
            }

            return `<!DOCTYPE html>
<html lang="${fr ? 'fr' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(titre)}</title>
<style>
  body { max-width: 46rem; margin: 2rem auto; padding: 0 1.2rem;
         font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
         color: #222; }
  h1 { font-size: 1.5rem; border-bottom: 2px solid #0056b3; padding-bottom: .4rem; }
  .date { color: #777; font-size: .9rem; margin-bottom: 2rem; }
  .question { background: #0056b3; color: #fff; padding: .7rem 1.1rem;
              border-radius: 14px; margin: 1.6rem 0 .8rem; white-space: pre-wrap; }
  .reponse { background: #fafafa; border: 1px solid #e6e6e6; padding: .9rem 1.1rem;
             border-radius: 14px; margin-bottom: 1.2rem; }
  a { color: #0056b3; }
  footer { margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid #ddd;
           color: #777; font-size: .9rem; }
</style>
</head>
<body>
<h1>${escapeHtml(titre)}</h1>
<p class="date">${fr ? 'Enregistrée le' : 'Saved on'} ${escapeHtml(quand)}</p>
${corps.innerHTML}
<footer>${fr ? 'Les liens renvoient à la carte du site' : 'Links point back to the site map'} —
<a href="${SITE_PUBLIC}/expert.html">${SITE_PUBLIC}</a></footer>
</body>
</html>
`;
        };

        const sauvegardeLaConversation = async () => {
            const lang = localStorage.getItem('language') || 'en';
            if (!chatHistory.length) {
                showError(lang === 'fr'
                    ? "Il n'y a rien à sauvegarder pour le moment."
                    : 'There is nothing to save yet.');
                return;
            }
            const nom = prochainNomDeFichier();
            const contenu = await conversationEnHtml();

            // Firefox et Safari ne connaissent pas encore le selecteur de fichier ;
            // on retombe alors sur un telechargement ordinaire, qui atterrit dans
            // le dossier habituel sans demander ou.
            if (window.showSaveFilePicker) {
                try {
                    const fichier = await window.showSaveFilePicker({
                        suggestedName: nom,
                        types: [{ description: 'Page web', accept: { 'text/html': ['.html'] } }],
                    });
                    const flux = await fichier.createWritable();
                    await flux.write(contenu);
                    await flux.close();
                    avanceLeCompteur();
                    return;
                } catch (erreur) {
                    if (erreur?.name === 'AbortError') return;
                    console.warn('Sélecteur de fichier indisponible', erreur);
                }
            }

            const lien = document.createElement('a');
            const url = URL.createObjectURL(new Blob([contenu], { type: 'text/html' }));
            lien.href = url;
            lien.download = nom;
            document.body.appendChild(lien);
            lien.click();
            document.body.removeChild(lien);
            URL.revokeObjectURL(url);
            avanceLeCompteur();
        };

        // Signale une reponse tranchee en cours de route. Sans ce mot, une phrase
        // qui s'arrete en plein milieu passe pour une panne du site.
        const afficheCoupure = (bulle) => {
            if (!bulle) return;
            const note = document.createElement('div');
            note.className = 'message-coupure';
            const lang = localStorage.getItem('language') || 'en';
            note.textContent = lang === 'fr'
                ? "Réponse interrompue : elle dépassait le temps accordé. "
                  + "Reformulez en demandant une partie à la fois."
                : 'Answer cut short: it exceeded the time allowed. '
                  + 'Try asking for one part at a time.';
            bulle.appendChild(note);
        };

        const loadChatHistory = () => {
            try {
                const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
                if (!raw) return null;
                const parsed = JSON.parse(raw);
                if (!parsed || !Array.isArray(parsed.messages) || !parsed.timestamp) {
                    return null;
                }
                const age = Date.now() - parsed.timestamp;
                if (age > HISTORY_TTL_MS) {
                    localStorage.removeItem(HISTORY_STORAGE_KEY);
                    return null;
                }
                return {
                    messages: parsed.messages,
                    responseId: typeof parsed.responseId === 'string' ? parsed.responseId : null
                };
            } catch (err) {
                console.warn('Unable to load chat history', err);
                return null;
            }
        };

        const renderChatHistory = (history = []) => {
            if (!history.length) {
                return;
            }
            chatMessages.innerHTML = '';
            history.forEach((entry) => {
                const role = entry?.role === 'user' ? 'user' : 'assistant';
                const rawContent = entry?.content || '';
                const cleaned = cleanAndFormatContent(rawContent);
                // Une reponse vide ne donne qu'une bulle blanche muette, que le
                // rechargement ramene indefiniment. Mieux vaut ne rien montrer :
                // la question reste, et l'on peut la reposer.
                if (role === 'assistant' && !cleaned) {
                    return;
                }
                if (role === 'user') {
                    addMessage(cleaned, true);
                } else {
                    const node = addMessage('');
                    node.innerHTML = markdownToHtml(cleaned);
                }
            });
            scrollChatToBottom();
        };

        const setButtonToSend = () => {
            sendButton.classList.remove('is-stop');
            sendButton.classList.remove('is-pulsing');
            sendButton.innerHTML = sendIcon;
            sendButton.setAttribute('aria-label', 'Send');
        };

        const setButtonToStop = () => {
            sendButton.classList.add('is-stop');
            sendButton.classList.add('is-pulsing');
            sendButton.innerHTML = stopIcon;
            sendButton.setAttribute('aria-label', 'Stop');
        };

        setButtonToSend();

        // Chips de questions suggérées
        const chatIntroDiv = document.getElementById('chat-intro');
        const hideSuggestedQuestions = () => {
            if (chatIntroDiv) chatIntroDiv.style.display = 'none';
        };
        if (chatIntroDiv) {
            chatIntroDiv.querySelectorAll('.question-chip').forEach(btn => {
                btn.addEventListener('click', () => {
                    const lang = localStorage.getItem('language') || 'en';
                    const question = lang === 'fr'
                        ? btn.getAttribute('data-question-fr')
                        : btn.getAttribute('data-question-en');
                    chatInput.value = question;
                    hideSuggestedQuestions();
                    chatForm.dispatchEvent(new Event('submit'));
                });
            });
        }

        const showSlowResponseNote = () => {
            if (slowResponseNote) {
                return;
            }
            const note = document.createElement('div');
            note.className = 'message message-assistant';
            const inner = document.createElement('div');
            inner.className = 'message-content';
            inner.style.fontStyle = 'italic';
            inner.textContent = 'Toujours en cours ...';
            note.appendChild(inner);
            chatMessages.appendChild(note);
            if (!lecteurAPrisLaMain) {
                chatMessages.scrollTop = chatMessages.scrollHeight;
            }
            slowResponseNote = note;
        };

        const clearSlowResponseNote = () => {
            if (slowResponseTimer) {
                clearTimeout(slowResponseTimer);
                slowResponseTimer = null;
            }
            if (slowResponseNote) {
                slowResponseNote.remove();
                slowResponseNote = null;
            }
        };

        async function readSseStream(stream, onData) {
            const reader = stream.getReader();
            const decoder = new TextDecoder();
            let buffer = '';

            const flushBuffer = () => {
                let normalized = buffer.replace(/\r\n/g, '\n');
                let separatorIndex = normalized.indexOf('\n\n');

                while (separatorIndex !== -1) {
                    const rawEvent = normalized.slice(0, separatorIndex);
                    buffer = normalized.slice(separatorIndex + 2);

                    const data = rawEvent
                        .split('\n')
                        .filter((line) => line.startsWith('data:'))
                        .map((line) => line.slice(5).replace(/^ /, ''))
                        .join('\n');

                    if (data) {
                        onData(data);
                    }

                    normalized = buffer.replace(/\r\n/g, '\n');
                    separatorIndex = normalized.indexOf('\n\n');
                }
            };

            while (true) {
                const { done, value } = await reader.read();
                if (value) {
                    buffer += decoder.decode(value, { stream: !done });
                    flushBuffer();
                }

                if (done) {
                    buffer += decoder.decode();
                    flushBuffer();

                    const trailingData = buffer
                        .replace(/\r\n/g, '\n')
                        .split('\n')
                        .filter((line) => line.startsWith('data:'))
                        .map((line) => line.slice(5).replace(/^ /, ''))
                        .join('\n');

                    if (trailingData) {
                        onData(trailingData);
                    }
                    break;
                }
            }
        }

        // Restaurer l'historique si encore valide
        const existingHistory = loadChatHistory();
        if (existingHistory && existingHistory.messages.length) {
            chatHistory = existingHistory.messages;
            responseId = existingHistory.responseId;
            renderChatHistory(chatHistory);
            hideSuggestedQuestions();

            // Restaurer la position de scroll si on revient depuis la carte
            const savedScrollY = sessionStorage.getItem('expertScrollY');
            const savedChatScrollTop = sessionStorage.getItem('expertChatScrollTop');
            if (savedScrollY !== null) {
                requestAnimationFrame(() => {
                    window.scrollTo(0, parseInt(savedScrollY, 10));
                    if (savedChatScrollTop !== null) {
                        chatMessages.scrollTop = parseInt(savedChatScrollTop, 10);
                    }
                    sessionStorage.removeItem('expertScrollY');
                    sessionStorage.removeItem('expertChatScrollTop');
                });
            } else {
                scrollChatToBottom();
            }
        }

        // Gérer la soumission du formulaire
        resetButton?.addEventListener('click', remetLaConversationAZero);
        saveButton?.addEventListener('click', sauvegardeLaConversation);

        chatForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            // Si une requête est en cours, cliquer/submit agit comme "stop"
            if (isProcessing) {
                if (abortController) {
                    abortController.abort();
                }
                return;
            }

            if (!chatInput.value.trim()) {
                return;
            }

            const userMessage = chatInput.value.trim();
            chatInput.value = '';
            hideSuggestedQuestions();

            // Ajouter le message de l'utilisateur
            addMessage(userMessage, true);
            chatHistory.push({ role: 'user', content: userMessage });
            saveChatHistory();

            // Désactiver l'input pendant le traitement
            isProcessing = true;
            chatInput.disabled = true;
            setButtonToStop();
            abortController = new AbortController();
            clearSlowResponseNote();
            slowResponseTimer = setTimeout(showSlowResponseNote, 10000);

            // Afficher l'indicateur de frappe
            showTypingIndicator();

            try {
                // Appeler l'API
                // Récupérer la langue actuelle de l'interface
                const currentLanguage = localStorage.getItem('language') || 'en';

                const response = await fetch(API_URL, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                        message: userMessage,
                        responseId: responseId,
                        language: currentLanguage
                    }),
                    signal: abortController.signal
                });

                if (!response.ok) {
                    const echec = new Error(`HTTP error! status: ${response.status}`);
                    echec.status = response.status;
                    throw echec;
                }

                // Masquer l'indicateur de frappe
                hideTypingIndicator();

                // Créer un message vide pour l'assistant
                const assistantMessage = addMessage('');
                let fullResponse = '';
                let gotFirstChunk = false;
                // Le serveur clot par [DONE]. Sans lui, le flux a ete tranche :
                // Vercel n'accorde qu'une minute a la fonction, et une reponse
                // trop longue s'arrete en plein mot.
                let fluxAcheve = false;

                // Lire le stream SSE de façon robuste même si un événement
                // est découpé sur plusieurs chunks réseau.
                await readSseStream(response.body, (data) => {
                    if (data === '[DONE]') {
                        fluxAcheve = true;
                        return;
                    }

                    try {
                        const parsed = JSON.parse(data);

                        // Sauvegarder le responseId s'il est fourni
                        if (parsed.responseId) {
                            responseId = parsed.responseId;
                            saveChatHistory();
                        }

                        if (parsed.content) {
                            fullResponse += parsed.content;
                            if (!gotFirstChunk) {
                                gotFirstChunk = true;
                                clearSlowResponseNote();
                            }

                            // Nettoyer et mettre à jour le message progressivement
                            const cleanedResponse = cleanAndFormatContent(fullResponse);

                            // Appliquer le formatage Markdown directement
                            assistantMessage.innerHTML = markdownToHtml(cleanedResponse);

                            // Le texte s'accumule quoi qu'il arrive ; on ne
                            // déplace le fil que tant que le lecteur n'a pas
                            // pris la main.
                            if (!lecteurAPrisLaMain) {
                                chatMessages.scrollTop = chatMessages.scrollHeight;
                            }
                        }
                    } catch (e) {
                        console.warn('Unable to parse SSE payload', e);
                    }
                });

                // La continuité de conversation est gérée via previous_response_id
                // (on conserve l'historique côté client uniquement pour l'affichage)

                // Sauvegarder l'échange complet (assistant)
                const cleanedFinal = cleanAndFormatContent(fullResponse);
                // Un flux interrompu, une coupure reseau : la reponse peut etre
                // vide. L'enregistrer condamnerait le lecteur a une bulle
                // blanche a chaque rechargement, sans moyen de s'en defaire.
                if (cleanedFinal) {
                    chatHistory.push({ role: 'assistant', content: cleanedFinal });
                    saveChatHistory();
                }

                // Une phrase qui s'arrete en plein mot sans un mot d'explication
                // laisse croire a une panne. On le dit, et l'on dit quoi faire.
                if (!fluxAcheve && cleanedFinal) {
                    afficheCoupure(assistantMessage);
                }

            } catch (error) {
                console.error('Error:', error);
                hideTypingIndicator();
                if (error.name !== 'AbortError') {
                    const fr = (localStorage.getItem('language') || 'en') === 'fr';
                    if (error.status === 429) {
                        showError(fr
                            ? 'Trop de questions en peu de temps. Merci de réessayer dans quelques minutes.'
                            : 'Too many questions in a short time. Please try again in a few minutes.');
                    } else {
                        showError(fr
                            ? "L'assistant est injoignable pour le moment. Merci de réessayer plus tard."
                            : 'Unable to reach the AI assistant. Please try again later.');
                    }
                }
            } finally {
                clearSlowResponseNote();
                isProcessing = false;
                chatInput.disabled = false;
                setButtonToSend();
                abortController = null;
                chatInput.focus();
            }
        });

        // Gérer les traductions pour le placeholder
        document.addEventListener('languageChanged', () => {
            const currentLang = localStorage.getItem('language') || 'en';
            const placeholderKey = chatInput.getAttribute('data-i18n-placeholder');

            if (placeholderKey && translations[currentLang][placeholderKey]) {
                chatInput.placeholder = translations[currentLang][placeholderKey];
            }
        });
})();

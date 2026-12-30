// carte.js -- moteur de la carte interactive, commun aux sites
// French Place Names et Flinders Place Names (depot toponymes-commun).
//
// La page fournit window.CARTE_CONFIG (voir README.md) puis charge ce
// script. Le moteur construit l'interface (panneau des expeditions, barre
// mobile, frise, fenetres), puis anime la carte Leaflet. Rien de propre a
// un site ne doit figurer ici : ce qui differe d'un site a l'autre passe
// par la configuration.
(() => {
    const CFG = window.CARTE_CONFIG;
    if (!CFG) {
        console.error('carte.js : window.CARTE_CONFIG manquant');
        return;
    }

    // --- Interface ----------------------------------------------------------
    const attr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    const couleur = (l) => l.couleur ? ` style="--toggle-color: ${attr(l.couleur)}"` : '';
    const nomLigne = (l) => `<span class="lt-name" data-i18n="${attr(l.nomI18n)}">${l.nom}</span>`;
    const caseLigne = (classe, c, extra = '') => `
            <label class="lt-cell${classe}" data-i18n-aria-label="${attr(c.ariaI18n)}" aria-label="${attr(c.aria)}">
                <input type="checkbox" id="${attr(c.id)}"${extra}>
            </label>`;
    const ligneHtml = (l) => {
        if (l.avenir) {
            const vide = '\n            <span class="lt-cell is-disabled"><input type="checkbox" disabled tabindex="-1" aria-hidden="true"></span>';
            return `
        <div class="lt-row lt-row--avenir ${attr(l.classe)}"${couleur(l)} title="${attr(l.titreAvenir || 'À venir / Coming soon')}">
            ${nomLigne(l)}${vide}${vide}${vide}
        </div>`;
        }
        let s = `
        <div class="lt-row ${attr(l.classe)}"${couleur(l)}>
            ${nomLigne(l)}`;
        s += l.lieux ? caseLigne('', l.lieux, l.lieux.coche ? ' checked' : '') : '\n            <span class="lt-cell"></span>';
        s += l.route ? caseLigne(' route-toggle', l.route) : '\n            <span class="lt-cell"></span>';
        s += l.carte ? caseLigne(' carte-toggle', l.carte, ` data-carte="${attr(l.carte.nom)}"`) : '\n            <span class="lt-cell"></span>';
        s += '\n        </div>';
        if (l.navires) {
            const titre = l.navires.titreI18n ? ` data-i18n="${attr(l.navires.titreI18n)}"` : '';
            s += `
        <div class="ship-block" id="${attr(l.navires.bloc)}" hidden>
            <div class="ship-block-title"${titre}>${l.navires.titre}</div>
            <div class="ship-list" id="${attr(l.navires.liste)}"></div>
        </div>`;
        }
        return s;
    };
    const PANNEAU = `    <div class="layer-toggle" role="group" aria-label="${attr(CFG.panneauAria || '')}">
        <div class="lt-head" aria-hidden="true">
            <span></span>
            <span data-i18n="map-col-places">Lieux</span>
            <span data-i18n="map-col-route">Route</span>
            <span data-i18n="map-col-map">Carte</span>
        </div>${CFG.lignes.map(ligneHtml).join('')}
    </div>`;
    const choixMobile = (l, cible) => `                <label class="mobile-choix ${attr(l.classe)}"${couleur(l)}>${nomLigne(l)}
                    <span class="lt-cell"><input type="checkbox" data-cible="${attr(cible)}"></span></label>
`;
    const MOBILE_LIEUX = CFG.lignes.filter((l) => l.lieux).map((l) => choixMobile(l, l.lieux.id)).join('');
    const MOBILE_ROUTES = CFG.lignes.filter((l) => l.route).map((l) => choixMobile(l, l.route.id)).join('');

    const place = document.getElementById('carte-ui');
    place.insertAdjacentHTML('beforebegin', `

${PANNEAU}

    <!-- Sur mobile, le panneau des expeditions cede la place a deux menus,
         Lieux et Routes, dont chaque case commande celle du panneau. Le
         bouton de lecture ne parait qu'avec une route. -->
    <div class="mobile-barre" id="mobile-barre">
        <button type="button" class="mobile-play" id="mobile-play" hidden
                aria-pressed="false" title="Lancer" aria-label="Lancer">
            <span class="mobile-icon-play" aria-hidden="true"></span>
        </button>
        <div class="mobile-menu">
            <button type="button" class="mobile-menu-btn" aria-expanded="false"
                    aria-controls="mobile-liste-lieux">
                <span data-i18n="map-col-places">Lieux</span> <span aria-hidden="true">&#9662;</span>
            </button>
            <div class="mobile-menu-liste" id="mobile-liste-lieux" hidden>
${MOBILE_LIEUX}            </div>
        </div>
        <div class="mobile-menu">
            <button type="button" class="mobile-menu-btn" aria-expanded="false"
                    aria-controls="mobile-liste-routes">
                <span data-i18n="map-col-route">Route</span> <span aria-hidden="true">&#9662;</span>
            </button>
            <div class="mobile-menu-liste" id="mobile-liste-routes" hidden>
${MOBILE_ROUTES}            </div>
        </div>
        <span class="mobile-date" id="mobile-date" hidden></span>
    </div>

    <!-- Les deux panneaux de droite s'empilent : le calendrier, puis les dates
         remarquables. Le second remonte de lui-meme quand le premier s'efface. -->
    <div class="panneaux-droite" id="panneaux-droite">
    <div class="timeline-panel" id="timeline-panel" hidden aria-label="Curseur temporel">
        <!-- L'expedition suivie, la date affichee, et au bout de la ligne
             l'icone qui ouvre le calendrier de saisie. Celui-ci ne propose que
             les jours de l'expedition. -->
        <div class="timeline-date-row">
          <div class="timeline-date-zone">
            <button type="button" class="timeline-exped" id="timeline-exped" disabled>
                <span id="timeline-exped-nom">&mdash;</span>
                <span class="timeline-exped-swap" aria-hidden="true">&#8646;</span>
            </button>
            <div class="timeline-date" id="timeline-date">&mdash;</div>
          </div>
          <div class="timeline-cal-zone">
            <button type="button" class="timeline-cal-btn" id="timeline-cal-btn"
                    title="Choisir une date" aria-label="Choisir une date"
                    aria-haspopup="dialog" aria-expanded="false">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor"
                     stroke-width="1.4" aria-hidden="true">
                    <rect x="1.7" y="3" width="12.6" height="11.3" rx="1.6"/>
                    <path d="M1.7 6.4h12.6M5.2 1.7v2.6M10.8 1.7v2.6"/>
                    <rect x="4.2" y="8.6" width="2.2" height="2.2" rx="0.5"
                          fill="currentColor" stroke="none"/>
                </svg>
            </button>
            <div class="timeline-calendar" id="timeline-calendar" hidden
                 role="dialog" aria-label="Choisir une date">
                <div class="cal-head">
                    <button type="button" class="cal-nav" id="cal-prev"
                            title="Mois précédent" aria-label="Mois précédent">&lsaquo;</button>
                    <select id="cal-mois" aria-label="Mois"></select>
                    <select id="cal-annee" aria-label="Année"></select>
                    <button type="button" class="cal-nav" id="cal-next"
                            title="Mois suivant" aria-label="Mois suivant">&rsaquo;</button>
                </div>
                <div class="cal-dows" id="cal-dows" aria-hidden="true"></div>
                <div class="cal-grid" id="cal-grid"></div>
            </div>
          </div>
        </div>
        <div class="timeline-row">
            <div class="timeline-ruler">
                <div class="timeline-hors" id="timeline-hors-avant"></div>
                <div class="timeline-hors" id="timeline-hors-apres"></div>
                <button type="button" class="timeline-bracket" id="timeline-bracket-debut"
                        title="Début de la période affichée"
                        aria-label="Début de la période affichée">[</button>
                <button type="button" class="timeline-bracket" id="timeline-bracket-fin"
                        title="Fin de la période affichée"
                        aria-label="Fin de la période affichée">]</button>
                <div class="timeline-ticks" id="timeline-ticks" aria-hidden="true"></div>
                <div class="timeline-months" id="timeline-months" aria-hidden="true"></div>
                <input type="range" id="timeline-slider" min="0" max="0" value="0" step="1"
                       aria-label="Date affichée">
                <div class="timeline-years" id="timeline-years" aria-hidden="true"></div>
            </div>
            <div class="timeline-buttons">
                <div class="timeline-btn-row">
                    <button type="button" id="timeline-stop" class="timeline-btn" title="Arrêter">
                        <span class="timeline-icon-stop"></span>
                    </button>
                    <button type="button" id="timeline-play" class="timeline-btn" title="Lancer">
                        <span class="timeline-icon-play"></span>
                    </button>
                </div>
                <div class="timeline-btn-row">
                    <button type="button" id="timeline-prev" class="timeline-btn" title="Point précédent">
                        <span class="timeline-icon-prev"></span>
                    </button>
                    <button type="button" id="timeline-next" class="timeline-btn" title="Point suivant">
                        <span class="timeline-icon-next"></span>
                    </button>
                </div>
            </div>
        </div>
    </div>

    <div class="remarquables-panel" id="remarquables-panel" hidden>
        <select class="remarquables-select" id="remarquables-select"
                aria-label="Dates remarquables"></select>
    </div>
    </div>

    <!-- Search Interface -->
    <div class="search-container">
        <div class="search-box">
            <input type="text" class="search-input" id="search-input" placeholder="Rechercher un lieu...">
            <button type="button" class="search-clear" id="search-clear" title="Effacer">&times;</button>
            <button type="button" class="search-button" id="search-button" title="Rechercher">🔍</button>
        </div>
        <div class="search-results" id="search-results">
            <button type="button" class="search-nav-button" id="search-prev" title="Précédent">‹</button>
            <span id="search-count">0 occurrence(s)</span>
            <button type="button" class="search-nav-button" id="search-next" title="Suivant">›</button>
        </div>
    </div>

    <div id="image-modal" class="image-modal" aria-hidden="true" role="dialog" aria-modal="true">
        <div class="image-modal-container">
            <img src="" alt="" id="image-modal-image">
            <button type="button" id="image-modal-close" aria-label="Fermer l'image">&times;</button>
        </div>
    </div>

    <div id="note-modal" class="note-modal" aria-hidden="true" role="dialog" aria-modal="true">
        <div class="note-modal-content">
            <button type="button" class="note-modal-close" id="note-modal-close" aria-label="Fermer">&times;</button>
            <p id="note-modal-text"></p>
        </div>
    </div>

    <div id="map-modal" class="map-modal" aria-hidden="true" role="dialog" aria-modal="true">
        <div class="map-modal-content">
            <div class="map-modal-header">
                <div class="map-modal-header-row">
                    <h3 class="map-modal-title" id="map-modal-title"></h3>
                    <button type="button" class="map-modal-close" id="map-modal-close" aria-label="Close map">&times;</button>
                </div>
                <div class="map-modal-loader hidden" id="map-modal-loader">
                    <div class="map-modal-loader-spinner" aria-hidden="true"></div>
                    <span class="map-modal-loader-message" id="map-modal-loader-message"></span>
                </div>
            </div>
            <div class="map-modal-body" id="map-modal-body"></div>
        </div>
    </div>

    <div id="details-modal" class="details-modal" aria-hidden="true" role="dialog" aria-modal="true">
        <div class="details-modal-dialog" tabindex="-1">
            <div class="details-modal-header">
                <h3 class="details-modal-title" id="details-modal-title"></h3>
                <button type="button" class="details-modal-close" id="details-modal-close" aria-label="Close details">&times;</button>
            </div>
            <div class="details-modal-body">
                <div class="details-modal-loading" id="details-modal-loading">
                    <div class="details-modal-spinner" aria-hidden="true"></div>
                    <span id="details-loading-message">Loading…</span>
                </div>
                <iframe id="details-modal-frame" class="details-modal-frame" title="Details" loading="lazy"></iframe>
            </div>
        </div>
    </div>

`);
    place.remove();

    // --- Moteur -------------------------------------------------------------

        const defaultCenter = [-27, 135];
        // Ajuster le zoom en fonction de la taille de l'écran
        // Sur mobile portrait, réduire le zoom pour voir toute l'Australie
        const getDefaultZoom = () => {
            const width = window.innerWidth;
            const height = window.innerHeight;
            const isPortrait = height > width;

            let zoom;
            if (isPortrait && width < 768) {
                // Mobile portrait : zoom beaucoup plus petit pour la largeur
                zoom = 3.5;
            } else if (width < 768) {
                // Mobile paysage
                zoom = 4.0;
            } else if (width < 1024) {
                // Tablette
                zoom = 4.3;
            } else {
                // Desktop
                zoom = 4.5;
            }

            return zoom;
        };
        const defaultZoom = getDefaultZoom();
        const focusZoomLevel = 8;
        const popupTopMargin = 180;
        const popupBottomMargin = 50;
        const popupHeightRatio = 0.65;

        const getPopupOverlayMargins = () => {
            const mapContainer = map.getContainer();
            if (!mapContainer) {
                return { top: popupTopMargin, bottom: popupBottomMargin };
            }

            const mapRect = mapContainer.getBoundingClientRect();
            let topMargin = popupTopMargin;
            let bottomMargin = popupBottomMargin;

            const searchOverlay = document.querySelector('.search-container');
            if (searchOverlay) {
                const searchRect = searchOverlay.getBoundingClientRect();
                const overlap = Math.max(0, searchRect.bottom - mapRect.top);
                if (overlap > 0) {
                    // Ajouter 50px supplémentaires pour éviter le chevauchement avec le compteur d'occurrences
                    topMargin = Math.max(topMargin, overlap + 50);
                }
                // Sur mobile, le compteur sort du cadre de la recherche : il se
                // range sur la ligne de Lieux et Route.
                const compteur = searchOverlay.querySelector('.search-results.visible');
                if (compteur) {
                    topMargin = Math.max(topMargin, compteur.getBoundingClientRect().bottom - mapRect.top + 8);
                }
            }

            const bottomOverlay = document.querySelector('.leaflet-bottom.leaflet-left');
            if (bottomOverlay) {
                const bottomRect = bottomOverlay.getBoundingClientRect();
                const overlap = Math.max(0, mapRect.bottom - bottomRect.top);
                if (overlap > 0) {
                    bottomMargin = Math.max(bottomMargin, overlap + 8);
                }
            }

            return { top: topMargin, bottom: bottomMargin };
        };

        const getCurrentLanguage = () => localStorage.getItem('language') || 'en';
        const translate = (key) => translations[getCurrentLanguage()]?.[key] || '';

        const disableMarkerTooltips = (() => {
            const touchPoints = navigator.maxTouchPoints || navigator.msMaxTouchPoints || 0;
            if (touchPoints > 0) {
                return true;
            }
            if ('ontouchstart' in window) {
                return true;
            }
            if (window.matchMedia) {
                if (window.matchMedia('(hover: none)').matches || window.matchMedia('(pointer: coarse)').matches) {
                    return true;
                }
            }
            return false;
        })();

        const map = L.map('map', {
            zoomControl: false, // We will add it back in a different position
            zoomSnap: 0,        // Allow any fractional zoom level for maximum fluidity.
            zoomDelta: 0.5,     // Zoom in/out by 0.5 levels with buttons for less abrupt changes.
            wheelPxPerZoomLevel: 4 // Dramatically increase sensitivity of wheel/trackpad zoom (lower is more sensitive).
        }).setView(defaultCenter, defaultZoom);
        L.control.zoom({ position: 'topright' }).addTo(map);
        window.addEventListener('navheightchange', () => {
            setTimeout(() => map.invalidateSize(false), 0);
        });
        // Leaflet n'ecoute que le « resize » de la fenetre. Sur telephone, les
        // barres du navigateur et le clavier changent la hauteur de la carte
        // sans toujours le declencher : c'est donc la carte qu'on observe.
        if (window.ResizeObserver) {
            new ResizeObserver(() => {
                if (map.getContainer().clientHeight) {
                    map.invalidateSize({ debounceMoveend: true });
                }
            }).observe(map.getContainer());
        }

        // --- Layer Control ---
        const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors'
        });
        const esriImagery = L.esri.basemapLayer('Imagery', { zIndex: 10 });
        // Noms de lieux actuels : ils accompagnent la vue satellite seule. Sur une
        // carte ancienne ils se superposeraient à la toponymie gravée, qui est le
        // sujet : on les retire alors (voir appliquerFond).
        const esriLabels  = L.esri.basemapLayer('ImageryLabels', { zIndex: 30 });

        // --- Cartes anciennes calées ---------------------------------------
        // Tuiles XYZ posées sur leur quadrillage gravé, publiées avec les autres
        // cartes dans le dépôt « cartes » (voir map-viewer.html).
        const RACINE_CARTES = 'https://tdeviaris.github.io/cartes/';
        const MERIDIEN_PARIS = 2 + 20 / 60 + 14 / 3600;   // Paris vers Greenwich

        // Une carte générale et ses cartes détaillées, qui prennent le relais à
        // partir du zoom 8 (minZoom), s'affichent et se règlent ensemble.
        const avecDetails = (generale, ...details) => {
            const groupe = L.layerGroup([generale, ...details]);
            groupe.setOpacity = o => groupe.eachLayer(c => c.setOpacity(o));
            return groupe;
        };

        // zIndex 20 : au-dessus de l'imagerie satellite (10).
        const cartesAnciennes = {
            freycinet: L.tileLayer(RACINE_CARTES + 'fonds/freycinet/{z}/{x}/{y}.webp', {
                minZoom: 3, maxNativeZoom: 9, maxZoom: 19, zIndex: 20,
                bounds: [[-45, 95 + MERIDIEN_PARIS], [-5, 165 + MERIDIEN_PARIS]],
                attribution: 'Freycinet 1808, <a href="https://www.davidrumsey.com/luna/servlet/detail/RUMSEY~8~1~338524~90106484" target="_blank" rel="noopener">D. Rumsey</a> CC BY-NC-SA'
            }),
            // Pas d'option bounds : la carte franchit l'antiméridien (Nouvelle-Zélande,
            // Tonga) et ses tuiles sont repliées, x modulo 2^z. Des bornes la
            // couperaient net à 180°. La carte particulière du canal d'Entrecasteaux
            // est recalée sur la géographie moderne, et la carte générale corrigée
            // sur la Tasmanie pour que la bascule se fasse sans saut.
            beautemps: avecDetails(
                L.tileLayer(RACINE_CARTES + 'fonds/beautemps/{z}/{x}/{y}.webp', {
                    minZoom: 3, maxNativeZoom: 8, maxZoom: 19, zIndex: 20,
                    attribution: 'Beautemps-Beaupré 1807, <a href="https://nla.gov.au/nla.obj-230810237/view" target="_blank" rel="noopener">NLA</a>'
                }),
                L.tileLayer(RACINE_CARTES + 'fonds/beautemps-canal/{z}/{x}/{y}.webp', {
                    minZoom: 8, maxNativeZoom: 13, maxZoom: 19, zIndex: 21,
                    bounds: [[-43.80, 146.70], [-42.55, 147.85]],
                    attribution: 'Canal Dentrecasteaux 1807, <a href="https://nla.gov.au/nla.obj-230810562/view" target="_blank" rel="noopener">NLA</a>'
                })
            ),
            // Longitudes comptées depuis Greenwich : pas de décalage de méridien.
            flinders: L.tileLayer(RACINE_CARTES + 'fonds/flinders/{z}/{x}/{y}.webp', {
                minZoom: 3, maxNativeZoom: 9, maxZoom: 19, zIndex: 20,
                bounds: [[-44.5, 102.5], [-6.5, 165.5]],
                attribution: 'Flinders 1814, <a href="https://www.davidrumsey.com/luna/servlet/detail/RUMSEY~8~1~331867~90100273" target="_blank" rel="noopener">D. Rumsey</a> CC BY-NC-SA'
            })
        };

        // Fonds modernes offerts par le sélecteur : la vue par défaut.
        const FONDS = [
            { id: 'satellite', cle: 'basemap-satellite' },
            { id: 'osm',       cle: 'basemap-osm' }
        ];
        // Une carte ancienne se pose par-dessus ce fond, choisie par la
        // colonne « Carte » du panneau des expéditions ; le curseur règle son
        // opacité. Pour ajouter une carte : une entrée dans cartesAnciennes,
        // et la case correspondante devient active d'elle-même.

        const OPACITE_DEFAUT = 75;

        const lireOpacite = () => {
            const v = parseInt(localStorage.getItem('mapBasemapOpacity'), 10);
            return Number.isFinite(v) && v >= 0 && v <= 100 ? v : OPACITE_DEFAUT;
        };
        // Reprend le choix précédent ; les visiteurs qui avaient l'ancienne case
        // à cocher gardent le fond qu'ils avaient retenu. Freycinet figurait
        // naguère parmi les fonds : il revient en carte, sur le satellite.
        const lireFond = () => {
            const enregistre = localStorage.getItem('mapBasemap');
            if (enregistre && FONDS.some(f => f.id === enregistre)) return enregistre;
            if (enregistre && cartesAnciennes[enregistre]) return 'satellite';
            return localStorage.getItem('satelliteView') === 'false' ? 'osm' : 'satellite';
        };
        const lireAncienne = () => {
            let nom = localStorage.getItem('mapCarteAncienne');
            if (nom === null) nom = localStorage.getItem('mapBasemap');
            return nom && cartesAnciennes[nom] ? nom : null;
        };

        let fondActuel = lireFond();
        let ancienneActuelle = lireAncienne();
        let opaciteAncienne = lireOpacite();

        // `ancienne` : nom de la carte posée par-dessus, ou null. Omis, on
        // garde celle qui est affichée.
        const appliquerFond = (id, ancienne = ancienneActuelle) => {
            const fond = FONDS.find(f => f.id === id) || FONDS[0];
            ancienne = ancienne && cartesAnciennes[ancienne] ? ancienne : null;

            // fond moderne : OpenStreetMap, ou l'imagerie satellite
            const veutOsm = fond.id === 'osm';
            const veutImagerie = !veutOsm;
            // les noms de lieux actuels ne vont qu'avec le satellite nu
            const veutNoms = veutImagerie && !ancienne;

            if (veutOsm && !map.hasLayer(osm)) osm.addTo(map);
            if (!veutOsm && map.hasLayer(osm)) map.removeLayer(osm);
            if (veutImagerie && !map.hasLayer(esriImagery)) esriImagery.addTo(map);
            if (!veutImagerie && map.hasLayer(esriImagery)) map.removeLayer(esriImagery);
            if (veutNoms && !map.hasLayer(esriLabels)) esriLabels.addTo(map);
            if (!veutNoms && map.hasLayer(esriLabels)) map.removeLayer(esriLabels);

            Object.keys(cartesAnciennes).forEach(nom => {
                const couche = cartesAnciennes[nom];
                if (ancienne === nom) {
                    couche.setOpacity(opaciteAncienne / 100);
                    if (!map.hasLayer(couche)) couche.addTo(map);
                } else if (map.hasLayer(couche)) {
                    map.removeLayer(couche);
                }
            });

            fondActuel = fond.id;
            ancienneActuelle = ancienne;
            try {
                localStorage.setItem('mapBasemap', fond.id);
                localStorage.setItem('mapCarteAncienne', ancienne || '');
            } catch (e) {}
            majControleFond();
        };

        const scaleControl = L.control.scale({ position: 'bottomleft', metric: true, imperial: false });
        scaleControl.addTo(map);

        let coordinatesElement;
        let basemapSelect;
        let opacityWrapper;
        let opacitySlider;
        let opacityOutput;
        let opacityLabelElement;

        // Sur mobile, le panneau des expéditions est masqué : le sélecteur du
        // fond propose alors aussi les cartes anciennes, dans l'ordre des
        // lignes du panneau.
        const ecranMobile = window.matchMedia('(max-width: 768px)');

        const CARTES_DU_SELECTEUR = CFG.cartesSelecteur || [];
        const PREFIXE_ANCIENNE = 'ancienne:';

        const remplitSelecteurFond = () => {
            if (!basemapSelect) return;
            basemapSelect.textContent = '';
            FONDS.forEach(fond => {
                const option = document.createElement('option');
                option.value = fond.id;
                option.textContent = translate(fond.cle);
                basemapSelect.appendChild(option);
            });
            if (!ecranMobile.matches) return;
            const groupe = document.createElement('optgroup');
            groupe.label = translate('basemap-old-maps');
            CARTES_DU_SELECTEUR.filter(c => cartesAnciennes[c.nom]).forEach(c => {
                const option = document.createElement('option');
                option.value = PREFIXE_ANCIENNE + c.nom;
                option.textContent = c.libelle;
                groupe.appendChild(option);
            });
            basemapSelect.appendChild(groupe);
        };

        // Le curseur ne sert que pour une carte ancienne : ailleurs il disparaît.
        function majControleFond() {
            if (!basemapSelect) return;
            basemapSelect.value = (ecranMobile.matches && ancienneActuelle)
                ? PREFIXE_ANCIENNE + ancienneActuelle : fondActuel;
            if (opacityWrapper) opacityWrapper.hidden = !ancienneActuelle;
            if (opacitySlider) opacitySlider.value = opaciteAncienne;
            if (opacityOutput) opacityOutput.textContent = opaciteAncienne + ' %';
        }

        // Pose les couches maintenant que majControleFond a ses variables.
        appliquerFond(fondActuel);

        const majLibellesFond = () => {
            if (basemapSelect) {
                basemapSelect.setAttribute('title', translate('basemap-label'));
                basemapSelect.setAttribute('aria-label', translate('basemap-label'));
                remplitSelecteurFond();
                majControleFond();
            }
            if (opacityLabelElement) opacityLabelElement.textContent = translate('basemap-opacity-short');
            if (opacitySlider) {
                opacitySlider.setAttribute('title', translate('basemap-opacity-label'));
                opacitySlider.setAttribute('aria-label', translate('basemap-opacity-label'));
            }
        };

        const mapInfoControl = L.control({ position: 'bottomleft' });
        mapInfoControl.onAdd = () => {
            const container = L.DomUtil.create('div', 'map-info-control');
            coordinatesElement = L.DomUtil.create('div', 'map-info-coordinates', container);
            coordinatesElement.textContent = 'Lat: --°  Long: --°';

            const scaleWrapper = L.DomUtil.create('div', 'map-info-scale-wrapper', container);

            // le choix du fond, puis son opacité, et l'échelle à leur droite
            const basemapWrapper = L.DomUtil.create('div', 'map-info-basemap', scaleWrapper);
            basemapSelect = L.DomUtil.create('select', '', basemapWrapper);
            remplitSelecteurFond();

            opacityWrapper = L.DomUtil.create('div', 'map-info-opacity', scaleWrapper);
            opacityLabelElement = L.DomUtil.create('span', '', opacityWrapper);
            opacitySlider = L.DomUtil.create('input', '', opacityWrapper);
            opacitySlider.type = 'range';
            opacitySlider.min = 0;
            opacitySlider.max = 100;
            opacitySlider.step = 1;
            opacityOutput = L.DomUtil.create('output', '', opacityWrapper);

            const scaleContainer = scaleControl._container;
            if (scaleContainer) {
                scaleContainer.classList.remove('leaflet-control');
                scaleWrapper.appendChild(scaleContainer);
            }

            L.DomEvent.disableClickPropagation(scaleWrapper);
            L.DomEvent.disableScrollPropagation(scaleWrapper);

            // Une carte ancienne se pose sur le fond moderne en place ; un fond
            // moderne choisi sur mobile retire la carte ancienne, que rien
            // d'autre n'y permet de décocher.
            basemapSelect.addEventListener('change', function () {
                if (this.value.startsWith(PREFIXE_ANCIENNE)) {
                    appliquerFond(fondActuel, this.value.slice(PREFIXE_ANCIENNE.length));
                } else {
                    appliquerFond(this.value, ecranMobile.matches ? null : ancienneActuelle);
                }
                majCasesCarte();
            });

            opacitySlider.addEventListener('input', function () {
                opaciteAncienne = parseInt(this.value, 10);
                if (ancienneActuelle) cartesAnciennes[ancienneActuelle].setOpacity(opaciteAncienne / 100);
                if (opacityOutput) opacityOutput.textContent = opaciteAncienne + ' %';
                try { localStorage.setItem('mapBasemapOpacity', opaciteAncienne); } catch (e) {}
            });

            majControleFond();
            majLibellesFond();
            document.addEventListener('languageChanged', majLibellesFond);

            return container;
        };
        mapInfoControl.onRemove = () => {
            document.removeEventListener('languageChanged', majLibellesFond);
            coordinatesElement = undefined;
            basemapSelect = undefined;
            opacityWrapper = undefined;
            opacitySlider = undefined;
            opacityOutput = undefined;
            opacityLabelElement = undefined;
        };
        mapInfoControl.addTo(map);

        // Mesurée une fois la barre posée : avant, elle n'existe pas encore.
        // La barre d'info change de largeur (curseur d'opacité des cartes
        // anciennes, rotation) : la mention des sources prend le reste.
        const barreInfo = document.querySelector('.map-info-control');
        if (barreInfo && window.ResizeObserver) {
            new ResizeObserver(() => {
                const place = Math.max(60, window.innerWidth - barreInfo.getBoundingClientRect().right - 4);
                document.documentElement.style.setProperty('--place-attribution', `${place}px`);
            }).observe(barreInfo);
        }

        // Colonne « Carte » : une seule carte ancienne à la fois. Cocher une
        // case décoche les autres ; décocher rend le fond par défaut. Une case
        // dont la carte n'est pas encore calée reste grisée, « à venir ».
        const casesCarte = Array.from(document.querySelectorAll('.carte-toggle input[data-carte]'));
        const majCasesCarte = () => {
            casesCarte.forEach(input => {
                const dispo = Boolean(cartesAnciennes[input.dataset.carte]);
                input.disabled = !dispo;
                input.checked = dispo && input.dataset.carte === ancienneActuelle;
                const cellule = input.closest('.lt-cell');
                cellule.classList.toggle('is-disabled', !dispo);
                if (dispo) cellule.removeAttribute('title');
                else cellule.setAttribute('title', translate('map-coming-soon'));
            });
        };
        casesCarte.forEach(input => {
            input.addEventListener('change', () => {
                appliquerFond(fondActuel, input.checked ? input.dataset.carte : null);
                majCasesCarte();
            });
        });
        majCasesCarte();
        document.addEventListener('languageChanged', majCasesCarte);
        // Passer d'un écran large à un écran étroit ajoute ou retire les
        // cartes anciennes du sélecteur.
        const surChangementEcran = () => { remplitSelecteurFond(); majControleFond(); };
        if (ecranMobile.addEventListener) ecranMobile.addEventListener('change', surChangementEcran);
        else if (ecranMobile.addListener) ecranMobile.addListener(surChangementEcran);

        const updateCoordinates = (event) => {
            if (!coordinatesElement) {
                return;
            }
            const { lat, lng } = event.latlng;
            coordinatesElement.textContent = `Lat: ${lat.toFixed(4)}°  Long: ${lng.toFixed(4)}°`;
        };

        map.on('mousemove', updateCoordinates);
        map.on('mouseout', () => {
            if (coordinatesElement) {
                coordinatesElement.textContent = 'Lat: --°  Long: --°';
            }
        });
        // Le fond n'est plus changé qu'à partir du sélecteur, qui tient l'état
        // à jour lui-même : plus besoin de le resynchroniser sur les couches.

        // Ramene la fiche a la hauteur que la carte peut lui laisser. Le calcul
        // est immediat : la fiche n'est jamais montree a sa hauteur brute.
        const borneHauteurFiche = (popup) => {
            const popupElement = popup.getElement();
            const contentElement = popupElement?.querySelector('.leaflet-popup-content');
            const mapHeight = map.getContainer().clientHeight;
            if (!contentElement || !mapHeight) {
                return;
            }

            contentElement.classList.remove('has-scrollbar');
            contentElement.style.maxHeight = '';
            contentElement.style.overflowY = '';

            const { top, bottom } = getPopupOverlayMargins();
            const availableHeight = Math.max(120, mapHeight - top - bottom);
            const ratioHeight = Math.floor(mapHeight * popupHeightRatio);
            const maxPopupHeight = Math.max(120, Math.min(ratioHeight, availableHeight));
            const popupHeight = popupElement.offsetHeight;

            if (popupHeight > maxPopupHeight) {
                const nonContentHeight = popupHeight - contentElement.offsetHeight;
                contentElement.style.maxHeight = `${Math.max(120, maxPopupHeight - nonContentHeight)}px`;
                contentElement.style.overflowY = 'auto';
                contentElement.classList.add('has-scrollbar');
            }
        };

        map.on('resize', () => {
            const popup = map._popup;
            if (!popup?.isOpen()) {
                return;
            }
            if (popup._source?.__isParcoursPoint) {
                popup.update();
                borneHauteurFiche(popup);
                volVersFiche(popup);
            } else if (ouvertureFiche) {
                // Encore en preparation : tout est a recalculer.
                ouvreFicheEnPlace(popup);
            } else {
                dimensionneFiche(popup);
                volVersFiche(popup);
            }
        });

        // Animation pour attirer l'attention sur les images dans les popups
        map.on('popupopen', function(e) {
            const popupElement = e.popup.getElement();
            if (!popupElement) return;

            const imageButtons = popupElement.querySelectorAll('.popup-image-button');
            imageButtons.forEach((imageButton) => {
                // Démarre l'animation après 5 secondes
                const startAnimationTimeout = setTimeout(() => {
                    imageButton.classList.add('image-attention');
                }, 5000);

                // Arrête l'animation au premier survol pour ne pas être gênant
                const stopAnimation = () => {
                    clearTimeout(startAnimationTimeout); // Annule le démarrage si on survole avant
                    imageButton.classList.remove('image-attention');
                };
                
                imageButton.addEventListener('mouseover', stopAnimation, { once: true });
                imageButton.addEventListener('focus', stopAnimation, { once: true });


                // Assure-toi que l'animation est enlevée si la popup est fermée
                e.popup.on('remove', () => {
                    clearTimeout(startAnimationTimeout);
                    imageButton.classList.remove('image-attention');
                });
            });
        });

        const nameForTooltip = (place, lang) => {
            if (!place) {
                return '';
            }
            if (lang === 'fr') {
                return (place.frenchName || place.ausEName || '').trim();
            }
            return (place.ausEName || place.frenchName || '').trim();
        };

        const isFiniteNumber = (value) => (Number.isFinite ? Number.isFinite(value) : isFinite(value));
        // Un identifiant Wikipédia peut arriver déjà encodé (« d%27Alembert ») :
        // on le décode avant de l'encoder, sans quoi « %27 » devient « %2527 ».
        const titreWikipedia = (value = '') => {
            let titre = String(value).trim();
            try { titre = decodeURIComponent(titre); } catch (e) { /* « % » isolé : on garde tel quel */ }
            return encodeURIComponent(titre);
        };
        const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => {
            const chars = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
            return chars[char] || char;
        });
        const escapeRegExp = (value = '') => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        let activeSearchWordsRaw = [];
        let highlightRegex = null;
        const rebuildHighlightRegex = () => {
            if (!activeSearchWordsRaw.length) {
                highlightRegex = null;
                return;
            }
            const uniqueWords = Array.from(new Set(activeSearchWordsRaw.filter(Boolean).map(w => escapeRegExp(w))));
            // Highlight only at word boundaries (prefix logic); no pure substrings
            highlightRegex = uniqueWords.length ? new RegExp(`\\b(${uniqueWords.join('|')})`, 'gi') : null;
        };
        const highlightMatches = (text) => {
            if (!text) return '';
            const escaped = escapeHtml(text);
            if (!highlightRegex) {
                return escaped;
            }
            return escaped.replace(highlightRegex, '<span class="search-match">$1</span>');
        };
        const highlightHtml = (html) => {
            if (!html || !highlightRegex) {
                return html || '';
            }
            const parts = html.split(/(<[^>]+>)/g);
            return parts.map(part => {
                if (part.startsWith('<') && part.endsWith('>')) {
                    return part;
                }
                return part.replace(highlightRegex, '<span class="search-match">$1</span>');
            }).join('');
        };
        const resolveDetailsUrl = (rawValue = '') => {
            const value = (rawValue || '').trim();
            if (!value) {
                return '';
            }
            if (/^(?:https?:|data:|mailto:|#)/i.test(value)) {
                return value;
            }
            const normalizedValue = value.replace(/,rtf$/i, '.rtf').replace(/\.rtf$/i, '.html');
            if (normalizedValue.startsWith('details/')) {
                return normalizedValue;
            }
            return `details/${normalizedValue}`;
        };

        const wikiCardState = {
            card: null,
            link: null,
            hideTimeout: null,
            cache: new Map(),
            pendingRequest: null  // Track pending fetch requests
        };
        const WIKI_CARD_HEIGHT = 240;

        const fetchWikiSummary = (lang, title) => {
            const key = `${lang}:${title}`;
            if (wikiCardState.cache.has(key)) {
                return Promise.resolve(wikiCardState.cache.get(key));
            }
            const url = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
            return fetch(url)
                .then((response) => response.ok ? response.json() : null)
                .then((data) => {
                    if (data) {
                        wikiCardState.cache.set(key, data);
                    }
                    return data;
                })
                .catch(() => null);
        };

        const createWikiCard = (data, lang) => {
            if (!data) {
                return null;
            }
            const card = document.createElement('div');
            card.className = 'wiki-card';

            // Only add the image if it exists in the data
            if (data.thumbnail && data.thumbnail.source) {
                const imageWrapper = document.createElement('div');
                imageWrapper.className = 'wiki-card-image';
                const img = document.createElement('img');
                img.src = data.thumbnail.source;
                img.alt = data.title || '';
                imageWrapper.appendChild(img);
                card.appendChild(imageWrapper);
                card.classList.add('has-image');
            }

            const content = document.createElement('div');
            content.className = 'wiki-card-content';

            const title = document.createElement('div');
            title.className = 'wiki-card-title';
            title.textContent = data.title || '';

            const text = document.createElement('div');
            text.className = 'wiki-card-text';
            const paragraph = document.createElement('p');
            paragraph.textContent = data.extract || '';
            text.appendChild(paragraph);

            const source = document.createElement('div');
            source.className = 'wiki-card-source';
            const link = document.createElement('a');
            link.textContent = 'Wikipedia';
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.href = (data.content_urls && data.content_urls.desktop && data.content_urls.desktop.page)
                || `https://${lang}.wikipedia.org/wiki/${titreWikipedia(data.title || '')}`;
            const label = lang === 'fr' ? 'Source\xa0: ' : 'Source: ';
            source.append(label);
            source.appendChild(link);

            content.appendChild(title);
            content.appendChild(text);
            content.appendChild(source);

            card.appendChild(content);
            document.body.appendChild(card);
            return card;
        };

        const positionWikiCard = (card, link) => {
            const rect = link.getBoundingClientRect();
            const cardRect = card.getBoundingClientRect();
            const margin = 12;
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            let top;
            let left;

            if (vh - rect.bottom >= WIKI_CARD_HEIGHT + margin) {
                top = rect.bottom + margin;
            } else if (rect.top >= WIKI_CARD_HEIGHT + margin) {
                top = rect.top - WIKI_CARD_HEIGHT - margin;
            } else {
                top = Math.max(margin, Math.min(rect.bottom + margin, vh - WIKI_CARD_HEIGHT - margin));
            }

            if (vw - rect.left >= cardRect.width + margin) {
                left = rect.left;
            } else {
                left = rect.right - cardRect.width;
                if (left < margin) {
                    left = margin;
                }
            }

            card.style.top = `${top + window.scrollY}px`;
            card.style.left = `${left + window.scrollX}px`;
        };

        const logWiki = () => {};

        const hideWikiCard = (immediate = false) => {
            // Cancel any pending request
            if (wikiCardState.pendingRequest) {
                wikiCardState.pendingRequest.cancelled = true;
                wikiCardState.pendingRequest = null;
            }

            if (wikiCardState.hideTimeout) {
                clearTimeout(wikiCardState.hideTimeout);
                wikiCardState.hideTimeout = null;
            }

            const cleanup = () => {
                // Remove the tracked card
                if (wikiCardState.card) {
                    wikiCardState.card.remove();
                    wikiCardState.card = null;
                }
                // Also remove any orphaned wiki cards that might exist
                document.querySelectorAll('.wiki-card').forEach(card => card.remove());
                wikiCardState.link = null;
            };

            if (immediate) {
                cleanup();
                return;
            }
            wikiCardState.hideTimeout = setTimeout(cleanup, 200);
        };

        const getWikiUrlForLink = (link, lang, title) => {
            if (!link) {
                return '';
            }
            const href = link.getAttribute('href');
            if (href && href !== '#') {
                return href;
            }
            if (title) {
                const wikiLang = lang === 'fr' ? 'fr' : 'en';
                return `https://${wikiLang}.wikipedia.org/wiki/${titreWikipedia(title)}`;
            }
            return '';
        };

        const openWikiPage = (url) => {
            if (!url) {
                return;
            }
            const tempLink = document.createElement('a');
            tempLink.href = url;
            tempLink.target = '_blank';
            tempLink.rel = 'noopener noreferrer';
            tempLink.style.display = 'none';
            document.body.appendChild(tempLink);
            tempLink.click();
            tempLink.remove();
        };

        const showWikiCard = (link) => {
            const lang = (link.dataset.lang === 'fr') ? 'fr' : 'en';
            const title = link.dataset.title;
            if (!title) {
                return;
            }
            // Clean up immediately (this also cancels any pending requests)
            hideWikiCard(true);

            // Create a request token to track this specific request
            const requestToken = { cancelled: false };
            wikiCardState.pendingRequest = requestToken;
            fetchWikiSummary(lang, title).then((data) => {
                // Check if this request was cancelled
                if (requestToken.cancelled) {
                    return;
                }

                // Check if we're still the active request
                if (wikiCardState.pendingRequest !== requestToken) {
                    return;
                }

                const card = createWikiCard(data, lang);
                if (!card) {
                    wikiCardState.pendingRequest = null;
                    return;
                }

                // One final check before showing the card
                if (requestToken.cancelled) {
                    card.remove();
                    return;
                }

                wikiCardState.card = card;
                wikiCardState.link = link;
                wikiCardState.pendingRequest = null;

                positionWikiCard(card, link);
                card.addEventListener('mouseenter', () => {
                    if (wikiCardState.hideTimeout) {
                        clearTimeout(wikiCardState.hideTimeout);
                        wikiCardState.hideTimeout = null;
                    }
                });
                card.addEventListener('mouseleave', () => hideWikiCard(false));
                card.addEventListener('click', (event) => {
                    event.preventDefault();
                    const url = getWikiUrlForLink(wikiCardState.link, lang, title);
                    hideWikiCard(true);
                    openWikiPage(url);
                });
            }).catch(() => {
                // Clean up on error
                if (wikiCardState.pendingRequest === requestToken) {
                    wikiCardState.pendingRequest = null;
                }
            });
        };

        const bindWikiLink = (link) => {
            if (!link || link.dataset.wikiBound === 'true') {
                return;
            }
            const handleEnter = () => showWikiCard(link);
            const handleLeave = () => hideWikiCard(false);

            link.addEventListener('mouseenter', handleEnter);
            link.addEventListener('pointerenter', handleEnter);
            link.addEventListener('focus', handleEnter);

            link.addEventListener('mouseleave', handleLeave);
            link.addEventListener('pointerleave', handleLeave);
            link.addEventListener('blur', handleLeave);

            link.addEventListener('click', (event) => {
                const lang = (link.dataset.lang === 'fr') ? 'fr' : 'en';
                const title = link.dataset.title;
                const href = getWikiUrlForLink(link, lang, title);
                if (!href) {
                    event.preventDefault();
                    openWikiPage(getWikiUrlForLink(link, lang, title));
                }
            });
            link.dataset.wikiBound = 'true';
        };

        const initializeWikiLinks = (root = document) => {
            root.querySelectorAll('.wiki-link').forEach(bindWikiLink);
        };

        // Délégation en secours : si un lien échappe au binding, on capte quand même le survol
        document.addEventListener('pointerover', (event) => {
            const link = event.target.closest('.wiki-link');
            if (!link) { return; }
            showWikiCard(link);
        });
        document.addEventListener('pointerout', (event) => {
            const link = event.target.closest('.wiki-link');
            if (!link) { return; }
            hideWikiCard(false);
        });

        document.addEventListener('pointerdown', (event) => {
            const card = wikiCardState.card;
            if (!card) {
                return;
            }
            if (card.contains(event.target)) {
                return;
            }
            if (wikiCardState.link && wikiCardState.link.contains(event.target)) {
                return;
            }
            hideWikiCard(true);
        });

        const extractWikiIdentifier = (url = '') => {
            if (!url) {
                return '';
            }
            const match = url.match(/\/wiki\/([^#?]+)/i);
            if (match && match[1]) {
                return decodeURIComponent(match[1]);
            }
            return '';
        };

        // Un champ wiki_fr / wiki_en ne contient pas toujours un lien. Le
        // classeur d'origine a laisse des tirets et des « n/a » la ou personne
        // n'avait trouve d'article, et au moins une fois le code du toponyme
        // lui-meme. Tester que la chaine n'est pas vide ne suffit donc pas :
        // un tiret passait le test et fabriquait un lien vers
        // fr.wikipedia.org/wiki/-, sous un intitule « Wikipedia » trompeur.
        // Quand rien n'est exploitable, on n'affiche ni lien ni intitule.
        const estLienWikiExploitable = (valeur) => {
            if (!valeur || typeof valeur !== 'string') return false;
            const v = valeur.trim();
            if (!v) return false;
            // Tirets de toutes sortes, points de suspension, mentions d'absence.
            if (/^[-–—.\s_]*$/.test(v)) return false;
            if (/^(n\/?a|na|nc|none|null|aucun|sans|\?+)$/i.test(v)) return false;
            // Un code de toponyme egare : Cap Tourville portait « Baudin385 ».
            if (/^(Baudin|Entre|Flinders)\d+$/i.test(v)) return false;
            // Sinon c'est une URL complete, ou un titre d'article dont
            // createWikiLinkMarkup sait reconstruire l'adresse.
            return true;
        };

        const createWikiLinkMarkup = (url, label, lang) => {
            if (!url || !label) {
                return '';
            }
            const safeLabel = escapeHtml(label);
            const safeUrl = escapeHtml(url);
            const identifier = extractWikiIdentifier(url);
            const wikiLang = lang === 'fr' ? 'fr' : 'en';

            if (identifier) {
                const safeIdentifier = escapeHtml(identifier);
                return `<a href="${safeUrl}" class="wiki-link" data-lang="${wikiLang}" data-title="${safeIdentifier}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`;
            }

            return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`;
        };

        let popupItalicsByCode = Object.create(null);

        const popupItalicTerms = (place, field) => {
            const record = popupItalicsByCode[place?.code];
            const terms = record?.[field];
            return Array.isArray(terms) ? terms : [];
        };

        const enhanceWikiText = (text, lang, italicTerms = []) => {
            if (!text || typeof text !== 'string') {
                return '';
            }
            const defaultDomain = lang === 'fr' ? 'fr' : 'en';
            const pattern = /\$([^$]+)\$([^$]+)\$/g;
            const linkTokens = [];

            const replacer = (match, label, identifier) => {
                let currentDomain = defaultDomain;
                let finalIdentifier = (identifier || '').trim();
                const trimmedLabel = (label || '').trim();

                if (finalIdentifier.startsWith('FR')) {
                    currentDomain = 'fr';
                    finalIdentifier = finalIdentifier.substring(2).trim();
                } else if (finalIdentifier.startsWith('EN')) {
                    currentDomain = 'en';
                    finalIdentifier = finalIdentifier.substring(2).trim();
                }

                if (trimmedLabel && finalIdentifier) {
                    const safeLabel = escapeHtml(trimmedLabel);
                    const safeIdentifier = escapeHtml(finalIdentifier);
                    const wikiUrl = `https://${currentDomain}.wikipedia.org/wiki/${titreWikipedia(finalIdentifier)}`;
                    const tokenIndex = linkTokens.length;
                    linkTokens.push(`<a href="${wikiUrl}" class="wiki-link" data-lang="${currentDomain}" data-title="${safeIdentifier}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`);
                    return `\uE000${tokenIndex}\uE001`;
                }
                return match; // Return original if invalid
            };

            let safeText = escapeHtml(text.replace(pattern, replacer));
            const terms = Array.from(new Set(
                italicTerms
                    .filter(term => typeof term === 'string' && term.trim())
                    .map(term => escapeHtml(term.trim()))
            )).sort((a, b) => b.length - a.length);

            if (terms.length) {
                // Mot entier seulement : un italique ne deborde jamais sur un
                // mot plus long (« la » dans « laisse », « Recherche » dans
                // « Recherches »).
                const italicPattern = new RegExp(
                    `(?<![\\p{L}\\p{N}])(?:${terms.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
                safeText = safeText.replace(italicPattern, match => `<em>${match}</em>`);
            }

            return safeText
                .replace(/\r\n/g, '\n')
                .replace(/\n/g, '<br>')
                .replace(/\uE000(\d+)\uE001/g, (match, index) => linkTokens[Number(index)] || match);
        };

        const extractCoordinates = (place) => {
            const lat = Number(place.lat);
            const lon = Number(place.lon);

            if (!isFiniteNumber(lat) || !isFiniteNumber(lon) || lat === 0 || lon === 0) {
                return null;
            }

            return [lat, lon];
        };
        const formatCoordinates = (lat, lon, code, trans) => {
            const latValue = Math.abs(lat).toFixed(3);
            const lonValue = Math.abs(lon).toFixed(3);
            const latDir = lat > 0 ? trans['direction-north'] : trans['direction-south'];
            const lonDir = lon > 0 ? trans['direction-east'] : trans['direction-west'];

            // Extract marker number from code (Entre01 -> 01, Baudin001 -> 001)
            const markerNumber = code.replace(/^[A-Za-z]+/, '');

            return `${latValue}° ${latDir} ${lonValue}° ${lonDir} #${markerNumber}`;
        };

        const modal = document.getElementById('image-modal');
        const modalImage = document.getElementById('image-modal-image');
        const modalCloseButton = document.getElementById('image-modal-close');

        const mapModal = document.getElementById('map-modal');
        const mapModalBody = document.getElementById('map-modal-body');
        const mapModalTitle = document.getElementById('map-modal-title');
        const mapModalCloseButton = document.getElementById('map-modal-close');
        const mapModalLoader = document.getElementById('map-modal-loader');
        const mapModalLoaderMessage = document.getElementById('map-modal-loader-message');
        let mapModalOverlayOpenedAt = 0;
        const placeNamesByUrl = Object.create(null);

        const detailsModal = document.getElementById('details-modal');
        const detailsModalDialog = detailsModal?.querySelector('.details-modal-dialog');
        const detailsModalFrame = document.getElementById('details-modal-frame');
        const detailsModalLoading = document.getElementById('details-modal-loading');
        const detailsModalLoadingMessage = document.getElementById('details-loading-message');
        const detailsModalTitle = document.getElementById('details-modal-title');
        const detailsModalCloseButton = document.getElementById('details-modal-close');
        const detailsUrlAvailabilityCache = new Map();
        let detailsModalRequestToken = 0;
        let detailsModalFrameLoadHandler = null;

        const nowMs = () => {
            if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
                return performance.now();
            }
            return Date.now();
        };

        const showMapModalOverlay = (messageKey) => {
            const message = translate(messageKey) || translate('map-loading-message') || 'Loading map...';
            mapModalOverlayOpenedAt = nowMs();
            if (mapModalLoaderMessage) {
                mapModalLoaderMessage.textContent = message;
            }
            if (mapModalLoader) {
                mapModalLoader.classList.remove('hidden', 'error');
            }
        };

        const hideMapModalOverlay = (callback) => {
            const elapsed = nowMs() - mapModalOverlayOpenedAt;
            const minimum = 650;
            const finalize = () => {
                if (mapModalLoader) {
                    mapModalLoader.classList.add('hidden');
                    mapModalLoader.classList.remove('error');
                }
                callback?.();
            };
            if (Number.isFinite(elapsed) && elapsed >= minimum) {
                finalize();
            } else {
                const delay = Number.isFinite(elapsed) ? Math.max(0, minimum - elapsed) : minimum;
                setTimeout(finalize, delay);
            }
        };

        const showMapModalOverlayError = () => {
            const message = translate('map-loading-error') || 'Unable to load the map. Please try again.';
            mapModalOverlayOpenedAt = nowMs();
            if (mapModalLoaderMessage) {
                mapModalLoaderMessage.textContent = message;
            }
            if (mapModalLoader) {
                mapModalLoader.classList.remove('hidden');
                mapModalLoader.classList.add('error');
            }
        };

        const closeDetailsModal = () => {
            detailsModalRequestToken += 1;
            if (!detailsModal) {
                return;
            }
            detailsModal.classList.remove('open');
            detailsModal.setAttribute('aria-hidden', 'true');
            if (detailsModalFrame && detailsModalFrameLoadHandler) {
                detailsModalFrame.removeEventListener('load', detailsModalFrameLoadHandler);
                detailsModalFrameLoadHandler = null;
            }
            if (detailsModalFrame) {
                detailsModalFrame.src = 'about:blank';
            }
            if (detailsModalLoading) {
                detailsModalLoading.classList.remove('error');
                detailsModalLoading.classList.remove('hidden');
            }
        };

        const buildDetailsUrlCandidates = (resolvedUrl) => {
            const candidates = [];
            const pushCandidate = (value) => {
                const normalized = (value || '').trim();
                if (!normalized || candidates.includes(normalized)) {
                    return;
                }
                candidates.push(normalized);
            };

            pushCandidate(resolvedUrl);

            // Common typo in data files.
            if (/\.htlm(\?|#|$)/i.test(resolvedUrl)) {
                pushCandidate(resolvedUrl.replace(/\.htlm(\?|#|$)/i, '.html$1'));
            }

            // Another typo seen in data (Baufin -> Baudin).
            if (/Baufin/i.test(resolvedUrl)) {
                pushCandidate(resolvedUrl.replace(/Baufin/gi, 'Baudin'));
            }

            return candidates;
        };

        const canProbeDetailsUrl = (url) => {
            try {
                const parsed = new URL(url, window.location.href);
                if (!/^https?:$/i.test(parsed.protocol)) {
                    return false;
                }
                return parsed.origin === window.location.origin;
            } catch {
                return false;
            }
        };

        const probeDetailsUrl = async (url) => {
            if (!canProbeDetailsUrl(url)) {
                return true;
            }
            if (detailsUrlAvailabilityCache.has(url)) {
                return detailsUrlAvailabilityCache.get(url);
            }

            let ok = false;
            try {
                const headResponse = await fetch(url, {
                    method: 'HEAD',
                    cache: 'no-store'
                });
                if (headResponse.ok) {
                    ok = true;
                } else if (headResponse.status === 405 || headResponse.status === 501) {
                    const getResponse = await fetch(url, { cache: 'no-store' });
                    ok = getResponse.ok;
                } else {
                    ok = false;
                }
            } catch {
                ok = false;
            }

            detailsUrlAvailabilityCache.set(url, ok);
            return ok;
        };

        const resolveExistingDetailsUrl = async (resolvedUrl) => {
            const candidates = buildDetailsUrlCandidates(resolvedUrl);
            for (const candidate of candidates) {
                if (await probeDetailsUrl(candidate)) {
                    return candidate;
                }
            }
            return '';
        };

        const showDetailsModalError = () => {
            if (detailsModalLoadingMessage) {
                detailsModalLoadingMessage.textContent = translate('details-loading-error') || 'Unable to display this page.';
            }
            if (detailsModalLoading) {
                detailsModalLoading.classList.remove('hidden');
                detailsModalLoading.classList.add('error');
            }
            if (detailsModalFrame) {
                detailsModalFrame.src = 'about:blank';
            }
        };

        const openDetailsModal = async (rawUrl, title) => {
            const resolvedUrl = resolveDetailsUrl(rawUrl);
            if (!resolvedUrl) {
                return;
            }
            if (!detailsModal || !detailsModalFrame || !detailsModalLoading) {
                window.location.href = resolvedUrl;
                return;
            }

            if (detailsModalTitle) {
                const currentLang = getCurrentLanguage();
                const labels = placeNamesByUrl[resolvedUrl] || {};
                const frLabel = (labels.fr || '').trim();
                const enLabel = (labels.en || '').trim();
                const fallback = (title || '').trim();
                let headerText = '';
                if (frLabel && enLabel) {
                    headerText = currentLang === 'fr'
                        ? `${frLabel} - ${enLabel}`
                        : `${enLabel} - ${frLabel}`;
                } else if (currentLang === 'fr') {
                    headerText = frLabel || enLabel || fallback;
                } else {
                    headerText = enLabel || frLabel || fallback;
                }
                detailsModalTitle.textContent = headerText;
            }
            if (detailsModalCloseButton) {
                detailsModalCloseButton.setAttribute('aria-label', translate('details-close-label') || 'Close');
            }
            if (detailsModalLoadingMessage) {
                detailsModalLoadingMessage.textContent = translate('details-loading-message') || 'Loading page...';
            }

            detailsModalLoading.classList.remove('error');
            detailsModalLoading.classList.remove('hidden');
            detailsModal.classList.add('open');
            detailsModal.setAttribute('aria-hidden', 'false');

            if (detailsModalDialog) {
                detailsModalDialog.focus({ preventScroll: true });
            }

            const requestToken = ++detailsModalRequestToken;
            const finalUrl = await resolveExistingDetailsUrl(resolvedUrl);
            if (requestToken !== detailsModalRequestToken) {
                return;
            }
            if (!finalUrl) {
                showDetailsModalError();
                return;
            }

            if (detailsModalFrameLoadHandler) {
                detailsModalFrame.removeEventListener('load', detailsModalFrameLoadHandler);
            }

            detailsModalFrameLoadHandler = () => {
                if (requestToken !== detailsModalRequestToken) {
                    return;
                }
                detailsModalLoading.classList.add('hidden');
                detailsModalLoading.classList.remove('error');
                detailsModalFrame.removeEventListener('load', detailsModalFrameLoadHandler);
                detailsModalFrameLoadHandler = null;
            };

            detailsModalFrame.addEventListener('load', detailsModalFrameLoadHandler);
            detailsModalFrame.setAttribute('title', title || translate('details-frame-title') || 'Details');
            detailsModalFrame.src = finalUrl;
        };

        const closeImageModal = () => {
            if (!modal) { return; }
            modal.classList.remove('open');
            modal.setAttribute('aria-hidden', 'true');
            modalImage.src = '';
            modalImage.alt = '';
            document.getElementById('map')?.focus({ preventScroll: true });
        };

        // `secours` : adresses a essayer tour a tour si l'image ne vient pas.
        const openImageModal = (src, alt, secours = '') => {
            if (!modal || !modalImage) { return; }
            modalImage.dataset.secours = secours;
            modalImage.onerror = () => imageSecours(modalImage);
            modalImage.src = src;
            modalImage.alt = alt;
            modal.classList.add('open');
            modal.setAttribute('aria-hidden', 'false');
            if (modalCloseButton) {
                modalCloseButton.focus({ preventScroll: true });
            }
        };

        const closeMapModal = () => {
            if (!mapModal) { return; }
            mapModal.classList.remove('open');
            mapModal.setAttribute('aria-hidden', 'true');
            if (mapModalBody) {
                mapModalBody.innerHTML = '';
            }
            if (mapModalTitle) {
                mapModalTitle.textContent = '';
            }
            if (mapModalLoaderMessage) {
                mapModalLoaderMessage.textContent = '';
            }
            hideMapModalOverlay();
        };

        // urlSecours : l'original distant, quand `url` est la copie locale.
        // La copie peut manquer ; on ne le decouvre qu'en essayant, et c'est
        // tres bien ainsi -- l'essai ne coute rien de plus que l'affichage.
        const openMapModal = (url, title, urlSecours) => {
            if (!mapModal || !mapModalBody) { return; }
            const normalizedUrl = (() => {
                if (!url) { return ''; }
                const hasRepresentativeImage = /representativeimage/i.test(url);
                if (!hasRepresentativeImage) {
                    return url;
                }
                const hasQuery = url.includes('?');
                const widParam = hasQuery ? '&wid=2000' : '?wid=2000';
                if (/wid=\d+/i.test(url)) {
                    return url;
                }
                return url + widParam;
            })();
            mapModalBody.innerHTML = '';
            const contentWrapper = document.createElement('div');
            contentWrapper.className = 'map-modal-content-wrapper';
            mapModalBody.appendChild(contentWrapper);

            let settled = false;
            const revealContent = () => {
                if (settled) { return; }
                settled = true;
                hideMapModalOverlay(() => {
                    contentWrapper.classList.add('visible');
                });
            };
            const handleError = () => {
                if (settled) { return; }
                settled = true;
                // La copie locale manque : on reprend tout avec l'original
                // distant, une seule fois -- il n'a pas de secours a son tour.
                if (urlSecours && urlSecours !== url) {
                    openMapModal(urlSecours, title);
                    return;
                }
                showMapModalOverlayError();
            };

            if (mapModalTitle) {
                mapModalTitle.textContent = title || '';
            }
            showMapModalOverlay('map-loading-message');
            mapModal.classList.add('open');
            mapModal.setAttribute('aria-hidden', 'false');
            if (mapModalCloseButton) {
                mapModalCloseButton.focus({ preventScroll: true });
            }

            requestAnimationFrame(() => {
                const isImage = /\.(jpg|jpeg|png|gif|webp)(\?|$)/i.test(normalizedUrl) || /representativeimage/i.test(normalizedUrl);
                if (isImage) {
                    const image = new Image();
                    image.alt = title || '';
                    const attachImage = () => {
                        if (!contentWrapper.contains(image)) {
                            contentWrapper.appendChild(image);
                        }
                        revealContent();
                    };
                    image.addEventListener('load', () => {
                        if (typeof image.decode === 'function') {
                            image.decode().then(attachImage).catch(attachImage);
                        } else {
                            attachImage();
                        }
                    }, { once: true });
                    image.addEventListener('error', handleError, { once: true });
                    image.src = normalizedUrl;
                    return;
                }

                const frame = document.createElement('iframe');
                frame.src = normalizedUrl;
                frame.title = title || 'Map viewer';
                frame.setAttribute('loading', 'lazy');
                frame.style.visibility = 'hidden';
                contentWrapper.appendChild(frame);
                frame.addEventListener('load', () => {
                    frame.style.visibility = 'visible';
                    revealContent();
                }, { once: true });
                frame.addEventListener('error', handleError, { once: true });
            });
        };

        if (modal) {
            modal.addEventListener('click', (event) => {
                if (event.target === modal) {
                    closeImageModal();
                    document.getElementById('map')?.focus({ preventScroll: true });
                }
            });
        }
        if (modalCloseButton) {
            modalCloseButton.addEventListener('click', () => {
                closeImageModal();
                document.getElementById('map')?.focus({ preventScroll: true });
            });
        }
        if (mapModal) {
            mapModal.addEventListener('click', (event) => {
                if (event.target === mapModal) {
                    closeMapModal();
                }
            });
        }
        if (mapModalCloseButton) {
            mapModalCloseButton.addEventListener('click', closeMapModal);
        }
        if (detailsModal) {
            detailsModal.addEventListener('click', (event) => {
                if (event.target === detailsModal) {
                    closeDetailsModal();
                }
            });
        }
        if (detailsModalCloseButton) {
            detailsModalCloseButton.addEventListener('click', closeDetailsModal);
        }
        document.addEventListener('keydown', (event) => {
            const escapePressed = event.key === 'Escape';
            if (!escapePressed) {
                return;
            }
            if (modal?.classList.contains('open')) {
                closeImageModal();
                return;
            }
            if (detailsModal?.classList.contains('open')) {
                closeDetailsModal();
                return;
            }
            if (mapModal?.classList.contains('open')) {
                closeMapModal();
            }
        });

        // Fallback global: ensure popup "Original map / Carte originale" always opens the modal
        document.addEventListener('click', (event) => {
            if (event.defaultPrevented) {
                return;
            }
            const mapLink = event.target.closest('.popup-map-link');
            if (!mapLink) {
                return;
            }
            const url = mapLink.dataset.mapUrl || '';
            const title = mapLink.dataset.mapTitle || '';
            if (url && url.trim() !== '') {
                event.preventDefault();
                openMapModal(url, title, mapLink.dataset.mapUrlRemote);
            }
        });

        // Fallback global: ensure popup "Detailed page / Page détaillée" always opens the modal
        document.addEventListener('click', (event) => {
            if (event.defaultPrevented) {
                return;
            }
            const detailsLink = event.target.closest('.popup-details-link');
            if (!detailsLink) {
                return;
            }
            const url = detailsLink.dataset.detailsUrl || detailsLink.getAttribute('href') || '';
            const title = detailsLink.dataset.detailsTitle || detailsLink.textContent || '';
            if (url && url.trim() !== '' && url.trim() !== '#') {
                event.preventDefault();
                openDetailsModal(url, title);
            }
        });

        // Fallback global: ensure popup image buttons always open the modal
        document.addEventListener('click', (event) => {
            const button = event.target.closest('.popup-image-button');
            if (!button) {
                return;
            }
            const popupRoot = button.closest('.leaflet-popup');
            const buttonImg = button.dataset.img || button.querySelector('img')?.src || '';
            const buttonAlt = button.dataset.alt || button.querySelector('img')?.alt || '';
            if (buttonImg) {
                openImageModal(buttonImg, buttonAlt, button.dataset.secours || '');
            }
        });

        // ---------------------------------------------------------------
        //  Ouverture d'une fiche de lieu. Elle est composee cachee, mise a
        //  sa taille definitive, la carte vole jusqu'a l'endroit voulu, et
        //  la fiche ne parait qu'une fois tout en place.
        // ---------------------------------------------------------------
        const DUREE_VOL = 0.45;                 // secondes
        const ATTENTE_IMAGE = 900;              // ms laissees a l'image, depuis l'ouverture
        const ATTENTE_CLAVIER = 1000;           // ms laissees au clavier du telephone pour se fermer
        const PROPORTIONS_PAR_DEFAUT = '4 / 5'; // un portrait, le cas le plus courant
        let ouvertureFiche = null;              // l'ouverture en cours, ou null
        let volEnCours = null;                  // le dernier vol lance vers une fiche

        const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

        // Certains navigateurs de telephone retrecissent la page quand le
        // clavier s'ouvre. Une fiche mesuree a ce moment-la serait minuscule.
        let hauteurAvantSaisie = 0;
        document.addEventListener('focusin', (event) => {
            if (event.target.matches('input, textarea')) {
                hauteurAvantSaisie = map.getContainer().clientHeight;
            }
        });
        const clavierReduitLaCarte = () => hauteurAvantSaisie - map.getContainer().clientHeight > 120;

        // Largeur, hauteur et ancrage de la fiche. popup.update() ferait de
        // meme, mais en refaisant le contenu : l'image repartirait de zero.
        const dimensionneFiche = (popup) => {
            const el = popup.getElement();
            el.classList.toggle('popup-has-image', !!el.querySelector('.popup-image-wrapper'));
            popup._updateLayout();
            borneHauteurFiche(popup);
            popup._updatePosition();
        };

        // Ou centrer la carte pour que la fiche tienne entre la recherche et
        // la barre du bas, et a quel zoom.
        const cadrageFiche = (popup) => {
            const latLng = popup._source.getLatLng();
            const zoom = Math.max(map.getZoom(), focusZoomLevel);
            const popupElement = popup.getElement();
            const popupHeight = popupElement.offsetHeight;
            const anchorHeight = popupElement.querySelector('.leaflet-popup-tip')?.offsetHeight || 0;
            const mapHeight = map.getSize().y;
            if (!popupHeight || !mapHeight) {
                return { centre: latLng, zoom };
            }

            const { top, bottom } = getPopupOverlayMargins();
            const usableHeight = Math.max(0, mapHeight - top - bottom);
            const minMarkerY = popupHeight - anchorHeight + top;
            const maxMarkerY = mapHeight - bottom - anchorHeight;
            let markerY = top + (usableHeight / 2) + (popupHeight / 2) - anchorHeight;
            if (minMarkerY <= maxMarkerY) {
                markerY = Math.min(Math.max(markerY, minMarkerY), maxMarkerY);
            }

            const markerPixel = map.project(latLng, zoom);
            const centre = map.unproject([markerPixel.x, markerPixel.y + (mapHeight / 2) - markerY], zoom);
            return { centre, zoom };
        };

        // Deplace la carte ; la promesse est tenue a l'arrivee. Un vol peut ne
        // pas arriver : carte saisie en route, ou animations gelees (Safari le
        // fait pendant que le clavier se ferme). Le minuteur conclut alors, en
        // posant la carte a destination si personne ne l'a prise en main.
        const volVersFiche = (popup) => new Promise((resolve) => {
            const { centre, zoom } = cadrageFiche(popup);
            const arrivee = () => map.getZoom() === zoom
                && map.latLngToContainerPoint(centre).distanceTo(map.getSize().divideBy(2)) < 1;
            if (arrivee()) {
                resolve();
                return;
            }
            const carte = map.getContainer();
            let saisie = false;
            const saisit = () => { saisie = true; };
            const termine = () => {
                clearTimeout(minuteur);
                map.off('moveend', verifie);
                carte.removeEventListener('pointerdown', saisit);
                resolve();
            };
            const verifie = () => { if (arrivee()) termine(); };
            const minuteur = setTimeout(() => {
                const remplacee = !popup.isOpen() || volEnCours !== vol;
                if (!saisie && !remplacee) map.setView(centre, zoom, { animate: false });
                termine();
            }, DUREE_VOL * 1000 + 300);
            const vol = {};
            volEnCours = vol;
            carte.addEventListener('pointerdown', saisit);
            map.on('moveend', verifie);
            map.flyTo(centre, zoom, { duration: DUREE_VOL, easeLinearity: 0.2 });
        });

        // Une image dit sa taille des ses premiers octets, bien avant d'etre
        // entiere. Rend false si elle tarde ou si toutes ses adresses echouent.
        const attendDimensions = async (img) => {
            const limite = Date.now() + ATTENTE_IMAGE;
            while (!img.naturalWidth) {
                const perdue = img.complete && !img.dataset.secours;
                if (perdue || Date.now() > limite) return false;
                await pause(16);
            }
            return true;
        };

        // Reserve a l'illustration la place qu'elle prendra : ni son arrivee
        // ni le passage de l'apercu a la planche ne bougent plus la fiche.
        const reservePlaceImage = async (img, popupElement) => {
            const proportions = () => `${img.naturalWidth} / ${img.naturalHeight}`;
            if (await attendDimensions(img)) {
                img.style.aspectRatio = proportions();
                return;
            }
            if (img.complete) return;   // introuvable : rien a reserver
            img.style.aspectRatio = PROPORTIONS_PAR_DEFAUT;
            img.addEventListener('load', () => {
                // Les vraies proportions, sauf si la fiche devait en changer de taille.
                const hauteur = popupElement.offsetHeight;
                img.style.aspectRatio = proportions();
                if (popupElement.offsetHeight !== hauteur) {
                    img.style.aspectRatio = PROPORTIONS_PAR_DEFAUT;
                }
            }, { once: true });
        };

        const imageArrivee = (img) => (img.complete ? null : new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
        }));

        const ouvreFicheEnPlace = async (popup) => {
            const el = popup.getElement();
            const ouverture = {};
            ouvertureFiche = ouverture;
            const abandonnee = () => ouvertureFiche !== ouverture;
            const delaiImages = pause(ATTENTE_IMAGE);

            el.classList.add('fiche-en-attente');
            dimensionneFiche(popup);

            if (clavierReduitLaCarte()) {
                // Des que la carte retrouve sa hauteur, son « resize » relance
                // l'ouverture et celle-ci est abandonnee.
                await pause(ATTENTE_CLAVIER);
                if (abandonnee()) return;
                hauteurAvantSaisie = 0;
            }

            // Hors de l'ecran, une image « lazy » attendrait la fin du vol.
            // Celles que la feuille de style masque ne sont pas demandees.
            const images = Array.from(el.querySelectorAll('img')).filter((img) => img.offsetParent);
            images.forEach((img) => { img.loading = 'eager'; });
            const illustration = images.find((img) => img.matches('.popup-image'));

            if (illustration) {
                const place = reservePlaceImage(illustration, el);
                // Le texte suffit souvent a remplir la fiche : sa taille est
                // alors connue sans l'image, et la carte part tout de suite.
                const contenu = el.querySelector('.leaflet-popup-content');
                if (contenu.scrollHeight <= contenu.clientHeight) {
                    await place;
                    if (abandonnee()) return;
                    dimensionneFiche(popup);
                }
            }

            await volVersFiche(popup);
            if (abandonnee()) return;
            await Promise.race([Promise.all(images.map(imageArrivee)), delaiImages]);
            if (abandonnee()) return;

            ouvertureFiche = null;
            el.classList.remove('fiche-en-attente');
        };

        const attachPopupActions = (popup, attempt = 0) => {
            const popupElement = popup.getElement();
            if (!popupElement && attempt < 5) {
                requestAnimationFrame(() => attachPopupActions(popup, attempt + 1));
                return;
            }
            if (!popupElement) { return; }
            const imageButtons = popupElement.querySelectorAll('.popup-image-button');
            const mainImage = popupElement.querySelector('.popup-image-wrapper .popup-image');
            imageButtons.forEach((button) => {
                if (button.dataset.modalBound === 'true') {
                    return;
                }
                const buttonImg = button.dataset.img || button.querySelector('img')?.src || mainImage?.src;
                const buttonAlt = button.dataset.alt || button.querySelector('img')?.alt || mainImage?.alt || '';
                if (buttonImg) {
                    button.addEventListener('click', () => openImageModal(
                        button.dataset.img || buttonImg, buttonAlt, button.dataset.secours || ''));
                    button.dataset.modalBound = 'true';
                }
            });

            const mapLinks = popupElement.querySelectorAll('.popup-map-link');
            mapLinks.forEach((mapLink) => {
                if (mapLink.dataset.modalBound === 'true') {
                    return;
                }
                mapLink.addEventListener('click', (event) => {
                    const url = mapLink.dataset.mapUrl || mapLink.getAttribute('href') || '';
                    const title = mapLink.dataset.mapTitle || '';
                    if (url && url.trim() !== '') {
                        event.preventDefault();
                        openMapModal(url, title, mapLink.dataset.mapUrlRemote);
                    }
                });
                mapLink.dataset.modalBound = 'true';
            });

            const detailsLinks = popupElement.querySelectorAll('.popup-details-link');
            detailsLinks.forEach((detailsLink) => {
                if (detailsLink.dataset.detailsBound === 'true') {
                    return;
                }
                detailsLink.addEventListener('click', (event) => {
                    event.preventDefault();
                    const url = detailsLink.dataset.detailsUrl || detailsLink.getAttribute('href') || '';
                    const title = detailsLink.dataset.detailsTitle || detailsLink.textContent || '';
                    openDetailsModal(url, title);
                });
                detailsLink.dataset.detailsBound = 'true';
            });

            initializeWikiLinks(popupElement);
        };

        // Désactive le clic droit sur les images et les fonds d'écran CSS (protection "Enregistrer sous")
        // Phase capture (true) pour intercepter avant le stopPropagation de Leaflet
        document.addEventListener('contextmenu', (e) => {
            const t = e.target;
            if (t.tagName === 'IMG') { e.preventDefault(); return; }
            const bg = window.getComputedStyle(t).backgroundImage;
            if (bg && bg !== 'none') e.preventDefault();
        }, true);        // Remplace les espaces autour des guillemets et parenthèses par des insécables
        // Opère sur la chaîne HTML : uniquement dans le contenu texte (entre > et <)
        function fixTypoInHtml(html) {
            return html.replace(/>([^<]+)</g, (_, text) =>
                '>' + text.replace(/([«(]) /g, '$1\u00A0').replace(/ ([»)])/g, '\u00A0$1') + '<'
            );
        }

        const cp1252Reverse = new Map([
            [0x20AC, 0x80], [0x201A, 0x82], [0x0192, 0x83], [0x201E, 0x84],
            [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87], [0x02C6, 0x88],
            [0x2030, 0x89], [0x0160, 0x8A], [0x2039, 0x8B], [0x0152, 0x8C],
            [0x017D, 0x8E], [0x2018, 0x91], [0x2019, 0x92], [0x201C, 0x93],
            [0x201D, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
            [0x02DC, 0x98], [0x2122, 0x99], [0x0161, 0x9A], [0x203A, 0x9B],
            [0x0153, 0x9C], [0x017E, 0x9E], [0x0178, 0x9F]
        ]);

        const suspiciousMojibakeRegex = /[\u00C2\u00C3\u00C6\u00C8\u00E2\u2039\u0160\uFFFD]/g;

        function mojibakeScore(text) {
            if (!text || typeof text !== 'string') return 0;
            const matches = text.match(suspiciousMojibakeRegex);
            return matches ? matches.length : 0;
        }

        function toCp1252Bytes(text) {
            const bytes = [];
            for (const ch of text) {
                const codePoint = ch.codePointAt(0);
                if (codePoint <= 0xFF) {
                    bytes.push(codePoint);
                } else if (cp1252Reverse.has(codePoint)) {
                    bytes.push(cp1252Reverse.get(codePoint));
                } else {
                    return null;
                }
            }
            return Uint8Array.from(bytes);
        }

        function decodeMojibakeOnce(text) {
            const bytes = toCp1252Bytes(text);
            if (!bytes) return text;
            return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        }

        function repairMojibakeText(text) {
            if (!text || typeof text !== 'string') return text;

            let current = text;
            let best = text;
            let bestScore = mojibakeScore(text);

            for (let i = 0; i < 8; i += 1) {
                if (mojibakeScore(current) === 0) break;
                const next = decodeMojibakeOnce(current);
                if (!next || next === current) break;

                const nextScore = mojibakeScore(next);
                if (nextScore < bestScore || (nextScore === bestScore && next.length <= best.length)) {
                    best = next;
                    bestScore = nextScore;
                }
                if (nextScore > bestScore + 8) break;

                current = next;
            }

            return best
                .replace(/È[‹Š](?=le|les|lot|lots)/g, 'Î')
                .replace(/Presqu['’]Île/g, "Presqu'île")
                .replace(/\u00C2\u00AB/g, '\u00AB')
                .replace(/\u00C2\u00BB/g, '\u00BB')
                .replace(/\u00C2\u00B0/g, '\u00B0')
                .replace(/\u00C2 /g, '\u00A0');
        }

        function repairPlaceEncoding(place) {
            if (!place || typeof place !== 'object') return place;

            const repaired = { ...place };
            Object.keys(repaired).forEach((key) => {
                if (typeof repaired[key] === 'string') {
                    repaired[key] = repairMojibakeText(repaired[key]);
                }
            });

            return repaired;
        }
        // Preview AVIF → JPEG pour les images locales des popups
        // Wikimedia refuse en rafale les fichiers originaux (HTTP 429) et
        // demande qu'on se serve de ses vignettes, aux largeurs qu'il publie.
        // Une image deja plus etroite que la vignette n'en a pas : l'original
        // reste alors en dernier recours.
        const vignetteWikimedia = (url, largeur) => {
            const valeur = (url || '').trim();
            const directe = /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/[a-z]+)\/([0-9a-f])\/([0-9a-f]{2})\/([^/?#]+)(?:[?#].*)?$/i.exec(valeur);
            if (directe) {
                const [, base, a, ab, nom] = directe;
                const ext = /\.tiff?$/i.test(nom) ? '.jpg' : (/\.svg$/i.test(nom) ? '.png' : '');
                return `${base}/thumb/${a}/${ab}/${nom}/${largeur}px-${nom}${ext}`;
            }

            // La colonne URL IMG peut conserver le lien lisible d'une page
            // Commons. Special:Redirect le transforme en image et accepte une
            // largeur, sans qu'il soit necessaire de recopier l'URL technique
            // upload.wikimedia.org dans le tableau.
            const page = /^https:\/\/commons\.wikimedia\.org\/wiki\/(?:File:|File%3A)([^?#]+)(?:[?#].*)?$/i.exec(valeur);
            if (!page) return null;
            let nom;
            try { nom = decodeURIComponent(page[1]); }
            catch (err) { nom = page[1]; }
            nom = nom.replace(/ /g, '_');
            return `https://commons.wikimedia.org/wiki/Special:Redirect/file/${encodeURIComponent(nom)}?width=${largeur}`;
        };

        // Passe a l'adresse suivante de data-secours ; la liste epuisee,
        // l'image renonce. Appelee par l'attribut onerror des fiches.
        window.imageSecours = (img) => {
            const liste = (img.dataset.secours || '').split('|').filter(Boolean);
            const suivante = liste.shift();
            img.dataset.secours = liste.join('|');
            if (!suivante) { img.onerror = null; return; }
            img.src = suivante;
        };

        const enhancePopupImagesWithAvif = (() => {
            return (popupEl) => {
                if (!popupEl) return;
                for (const img of popupEl.querySelectorAll('img[src]')) {
                    const src = img.getAttribute('src');
                    if (!src || !/^img_telecharg\/.+\.jpg$/i.test(src)) continue;
                    if (img.dataset.avifDone) continue;
                    img.dataset.avifDone = '1';

                    // L'apercu suit la planche reellement servie : une planche
                    // mutualisee n'a pas d'apercu a son ancien nom.
                    const avifSrc = aliasTelecharg(src.replace(/\.jpg$/i, '.avif'));
                    // La liste des apercus est connue d'avance : la fiche ne
                    // demande plus au serveur, image par image, s'il en a un.
                    if (!imgAvif.has(avifSrc.replace(/^img_telecharg\//, ''))) continue;

                    const parent = img.parentNode;
                    if (!parent) continue;

                    const picture = document.createElement('picture');
                    const source = document.createElement('source');
                    source.type = 'image/avif';
                    source.srcset = avifSrc;
                    picture.appendChild(source);
                    parent.insertBefore(picture, img);
                    picture.appendChild(img);

                    // Une fois l'AVIF affiché, charge le JPEG complet
                    const jpgSrc = src;
                    img.addEventListener('load', () => {
                        if (/\.avif$/i.test(img.currentSrc || img.src || '')) {
                            requestAnimationFrame(() => {
                                source.srcset = '';
                                img.src = jpgSrc;
                            });
                        }
                    }, { once: true });
                }
            };
        })();

        // Track currently open marker for language refresh
        let currentOpenMarker = null;

        map.on('popupopen', (event) => {
            // Store reference to the marker that owns this popup
            currentOpenMarker = event.popup?._source || null;
            if (!currentOpenMarker) {
                map.eachLayer((layer) => {
                    if (layer.getPopup && layer.getPopup() === event.popup) {
                        currentOpenMarker = layer;
                    }
                });
            }
            // Les points de parcours ne declenchent pas de recentrage/zoom.
            if (!currentOpenMarker?.__isParcoursPoint) {
                ouvreFicheEnPlace(event.popup);
            }
            attachPopupActions(event.popup);
            enhancePopupImagesWithAvif(event.popup.getElement());
        });
        map.on('popupclose', () => {
            hideWikiCard(true);
            currentOpenMarker = null;
            ouvertureFiche = null;
        });

        // ---------------------------------------------------------------
        //  Fiche de parcours agrandie. Le mode vaut pour les fiches
        //  suivantes : passer au point suivant garde la fiche etalee.
        // ---------------------------------------------------------------
        let ficheAgrandie = false;
        const ficheHote = document.createElement('div');
        // La classe de la carte garde aux boutons de la fiche leur habit.
        ficheHote.className = 'leaflet-container fiche-hote';
        document.body.appendChild(ficheHote);

        const visible = (el) => el && !el.hidden && el.offsetParent !== null;
        const cadreFiche = () => {
            const s = ficheHote.style;
            // Sur un telephone, la fiche agrandie prend l'ecran entier, barre
            // de navigation comprise : il n'y a pas de place a partager.
            if (ecranMobile.matches) {
                s.setProperty('--fiche-left', '0px');
                s.setProperty('--fiche-top', '0px');
                s.setProperty('--fiche-w', `${window.innerWidth}px`);
                s.setProperty('--fiche-h', `${window.innerHeight}px`);
                return;
            }
            const marge = 10;
            const carte = map.getContainer().getBoundingClientRect();
            const exped = document.querySelector('.layer-toggle');
            const left = visible(exped) ? exped.getBoundingClientRect().right + marge : carte.left + marge;
            let top = carte.top + marge;
            ['timeline-panel', 'remarquables-panel'].forEach((id) => {
                const el = document.getElementById(id);
                if (visible(el)) top = Math.max(top, el.getBoundingClientRect().bottom + marge);
            });
            s.setProperty('--fiche-left', `${left}px`);
            s.setProperty('--fiche-top', `${top}px`);
            s.setProperty('--fiche-w', `${Math.max(280, window.innerWidth - marge - left)}px`);
            s.setProperty('--fiche-h', `${Math.max(200, window.innerHeight - marge - top)}px`);
        };
        const appliqueFiche = (popup) => {
            const el = popup.getElement();
            if (!el) return;
            if (ficheAgrandie) {
                cadreFiche();
                if (el.parentNode !== ficheHote) ficheHote.appendChild(el);
                el.classList.add('fiche-agrandie');
            } else {
                el.classList.remove('fiche-agrandie');
                if (el.parentNode === ficheHote) {
                    map.getPane('popupPane').appendChild(el);
                    popup.update();
                }
            }
            const b = el.querySelector('.fiche-taille');
            const croix = el.querySelector('.leaflet-popup-close-button');
            if (b && croix) {
                // A cote de la croix, a la meme hauteur, quelle que soit la
                // place que lui donnent les feuilles de style.
                b.style.top = `${croix.offsetTop + (croix.offsetHeight - 26) / 2}px`;
                b.style.right = `${el.clientWidth - croix.offsetLeft + 6}px`;
            }
            if (b) {
                // Meme diagonale pour les deux : fleches vers l'exterieur pour
                // agrandir, vers le centre pour reduire.
                b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" '
                    + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'
                    + (ficheAgrandie ? 'M14 4v6h6M10 20v-6H4M14 10l7-7M10 14l-7 7'
                                     : 'M14 3h7v7M10 21H3v-7M21 3l-7 7M3 21l7-7')
                    + '"/></svg>';
                b.title = ficheAgrandie ? 'Réduire la fiche' : 'Agrandir la fiche pour lire les journaux';
                b.setAttribute('aria-label', b.title);
            }
        };
        map.on('popupopen', (event) => {
            const popup = event.popup;
            const el = popup.getElement();
            if (!el || !el.querySelector('.parcours-popup')) return;
            if (!el.querySelector('.fiche-taille')) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'fiche-taille';
                b.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    ficheAgrandie = !ficheAgrandie;
                    appliqueFiche(popup);
                });
                el.appendChild(b);
            }
            appliqueFiche(popup);
        });
        window.addEventListener('resize', () => { if (ficheAgrandie) cadreFiche(); });
        if (window.ResizeObserver) {
            // Le calendrier ou les dates qui s'ouvrent deplacent le haut du cadre.
            const obs = new ResizeObserver(() => { if (ficheAgrandie) cadreFiche(); });
            ['panneaux-droite'].forEach((id) => { const el = document.getElementById(id); if (el) obs.observe(el); });
            const exped = document.querySelector('.layer-toggle');
            if (exped) obs.observe(exped);
        }

        window.addEventListener('scroll', () => {
            if (wikiCardState.card && wikiCardState.link) {
                positionWikiCard(wikiCardState.card, wikiCardState.link);
            }
        });
        window.addEventListener('resize', () => {
            if (wikiCardState.card && wikiCardState.link) {
                positionWikiCard(wikiCardState.card, wikiCardState.link);
            }
        });

        // Search functionality
        let allPlaces = [];
        let allMarkers = [];
        let markersByCode = new Map();
        let searchResults = [];
        let currentSearchIndex = 0;
        let pendingHashCode = '';
        const clearUrlHash = () => {
            if (!window.location.hash) {
                return;
            }
            const cleanUrl = window.location.pathname + window.location.search;
            history.replaceState(null, document.title, cleanUrl);
        };
        const normalizeMarkerCode = (value = '') => {
            const trimmed = value.replace(/^#/, '').trim();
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
            if (/^\d+$/.test(trimmed)) {
                return trimmed;
            }
            return trimmed;
        };
        function trackPopupPageView(marker) {
            if (!marker?.place || typeof window.gtag !== 'function') {
                return;
            }

            const place = marker.place;
            const currentLang = localStorage.getItem('language') || 'en';
            const preferredName = currentLang === 'fr'
                ? (place.frenchName || place.ausEName || place.code || 'Unknown place')
                : (place.ausEName || place.frenchName || place.code || 'Unknown place');
            const popupCode = normalizeMarkerCode(place.code || '') || 'unknown';
            const popupPath = `${window.location.pathname}?popup=${encodeURIComponent(popupCode)}`;
            const popupLocation = `${window.location.origin}${popupPath}`;

            window.gtag('event', 'page_view', {
                page_title: `Carte | ${popupCode} | ${preferredName}`,
                page_path: popupPath,
                page_location: popupLocation,
                popup_code: popupCode,
                popup_name: preferredName,
                expedition: marker.expeditionKey || place.expeditionKey || ''
            });
        }
        const openMarkerByCode = (rawCode) => {
            const normalized = normalizeMarkerCode(rawCode);
            if (!normalized) {
                return;
            }
            pendingHashCode = normalized; // keep latest requested code
            const marker = markersByCode.get(normalized.toLowerCase());
            if (!marker) {
                pendingHashCode = '';
                clearUrlHash();
                return;
            }
            ensureExpeditionEnabled(marker.expeditionKey);
            map.closePopup();
            trackPopupPageView(marker);
            marker.openPopup();
            pendingHashCode = '';
            clearUrlHash();
        };
        // A quelle expedition rattacher une coque. Le Q&R renvoie vers une
        // journee de journal en nommant le navire ; c'est lui qui dit sur
        // quelle couche chercher le point.
        const EXPEDITION_DE_LA_COQUE = {
            'le géographe': 'B', 'le naturaliste': 'B', 'le casuarina': 'B',
            'les corvettes': 'B',
            "l'investigator": 'F', 'le porpoise': 'F', 'le cumberland': 'F',
            'la recherche': 'E', "l'espérance": 'E'
        };

        // Ouvre la fiche du parcours d'un jour donne, pour un navire donne.
        // La fiche porte deja les journaux tenus ce jour-la a ce bord : il
        // suffit donc d'amener le lecteur sur le bon point.
        //
        // On s'appuie sur remarquableOuvre, qui sait deja charger la couche,
        // rouvrir la tranche si la date en sort, rendre la coque visible si
        // elle avait ete decochee, recentrer et ouvrir la fiche.
        const ouvreJourneeDeJournal = async (date, navire) => {
            const coque = String(navire || '').trim().toLowerCase();
            const exp = EXPEDITION_DE_LA_COQUE[coque];
            if (!exp) return false;

            // remarquableOuvre se rabat sur n'importe quel point de la date
            // quand aucun ne porte le navire demande. C'est ce qu'il faut pour
            // une date remarquable, ou la date fait foi ; c'est faux ici, ou le
            // navire fait foi : le journal de Flinders le 31 juillet 1801
            // ouvrirait la fiche du Geographe, qui raconte une autre traversee
            // a des centaines de lieues de la. On verifie donc nous-memes, et
            // l'on refuse plutot que d'egarer le lecteur.
            const couche = REMARQUABLES_EXPEDITIONS[exp]?.couche;
            if (!couche) return false;
            await loadParcours(couche);
            const t = Date.parse(`${date}T00:00:00Z`);
            if (!Number.isFinite(t)) return false;
            const duJour = parcoursMarqueurs[couche]?.get(t) || [];
            const pourCetteCoque = duJour.some((m) =>
                (m.__coques || [m.__parcoursGroupe])
                    .some((c) => String(c).toLowerCase() === coque));
            if (!pourCetteCoque) return false;

            // Les routes sont decochees au premier affichage : sans cela, le
            // point existe en memoire mais n'est pas sur la carte, et sa fiche
            // ne s'ouvre pas. On coche la case comme l'aurait fait le lecteur,
            // en passant par l'evenement pour que la couche se charge et que
            // le volet du navire suive.
            const idRoute = REMARQUABLES_EXPEDITIONS[exp]?.route;
            const caseRoute = idRoute ? document.getElementById(idRoute) : null;
            if (caseRoute && !caseRoute.checked) {
                caseRoute.checked = true;
                caseRoute.dispatchEvent(new Event('change'));
            }

            await remarquableOuvre({ expedition: exp, date, navire: String(navire).trim() });
            return true;
        };

        // Une ancre de journee : 1801-07-18@l'Investigator. Le navire est
        // obligatoire -- deux coques peuvent avoir un point le meme jour, et
        // leurs journaux ne racontent pas la meme traversee.
        const ANCRE_JOURNEE = /^(\d{4}-\d{2}-\d{2})@(.+)$/;

        const handleHashNavigation = () => {
            if (!window.location.hash) {
                return;
            }
            let brut = window.location.hash.substring(1);
            try { brut = decodeURIComponent(brut); } catch { /* ancre malformee */ }
            const journee = brut.match(ANCRE_JOURNEE);
            if (journee) {
                ouvreJourneeDeJournal(journee[1], journee[2])
                    .then((ouvert) => { if (ouvert) clearUrlHash(); });
                return;
            }
            openMarkerByCode(brut);
        };
        const tryOpenPendingHash = () => {
            if (!pendingHashCode) {
                return;
            }
            const marker = markersByCode.get(pendingHashCode.toLowerCase());
            if (marker) {
                map.closePopup();
                trackPopupPageView(marker);
                marker.openPopup();
                pendingHashCode = '';
                clearUrlHash();
            } else {
                pendingHashCode = '';
                clearUrlHash();
            }
        };

        const searchInput = document.getElementById('search-input');
        const searchClear = document.getElementById('search-clear');
        const searchButton = document.getElementById('search-button');
        const searchResultsDiv = document.getElementById('search-results');
        const searchCount = document.getElementById('search-count');
        const searchPrev = document.getElementById('search-prev');
        const searchNext = document.getElementById('search-next');

        // Normalize text for search (remove accents, lowercase)
        const normalizeText = (text) => {
            if (!text) return '';
            return text.toLowerCase()
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, ''); // Remove accents
        };

        const synonymLookup = new Map([
            ['baie', 'bay'],
            ['bay', 'bay'],
            ['cap', 'cape'],
            ['cape', 'cape'],
            ['ile', 'island'],
            ['iles', 'island'],
            ['island', 'island'],
            ['islands', 'island'],
            ['mont', 'mount'],
            ['montagne', 'mountain'],
            ['mountain', 'mountain'],
            ['pointe', 'point'],
            ['point', 'point'],
            ['golfe', 'gulf'],
            ['gulf', 'gulf'],
            ['havre', 'harbour'],
            ['harbour', 'harbour'],
            ['harbor', 'harbour'],
            ['lac', 'lake'],
            ['lake', 'lake'],
            ['riviere', 'river'],
            ['rivieres', 'river'],
            ['river', 'river']
        ]);

        const normalizeForSearch = (text) => {
            const normalized = normalizeText(text);
            if (!normalized) return '';
            return normalized.replace(/\b([a-z']+)\b/g, (word) => synonymLookup.get(word) || word);
        };

        const splitQueryWords = (value) => normalizeForSearch(value).split(/\s+/).filter(Boolean);

        const matchWeights = {
            primary: { exact: 120, prefix: 80, substring: 0 },
            alias: { exact: 70, prefix: 35, substring: 0 },
            text: { exact: 30, prefix: 20, substring: 0 }
        };

        const getMatchCategoryScore = (text, queryWords, weights) => {
            if (!text || queryWords.length === 0) return 0;
            const normalizedText = normalizeForSearch(text);
            if (!normalizedText) return 0;

            const normalizedQuery = queryWords.join(' ');
            if (normalizedText === normalizedQuery) {
                return weights.exact;
            }

            const textWords = normalizedText.split(/[\s\-,.'()]+/).filter(Boolean);
            let best = 0;

            const allPrefix = queryWords.every(qw => textWords.some(tw => tw.startsWith(qw)));
            if (allPrefix) {
                best = Math.max(best, weights.prefix);
            }

            if (weights.substring > 0) {
                const allSubstring = queryWords.every(qw => normalizedText.includes(qw));
                if (allSubstring) {
                    best = Math.max(best, weights.substring);
                }
            }

            return best;
        };

        const computeMatchScore = (place, queryWords) => {
            const primaryScore = Math.max(
                getMatchCategoryScore(place.frenchName, queryWords, matchWeights.primary),
                getMatchCategoryScore(place.ausEName, queryWords, matchWeights.primary)
            );

            const aliasScore = getMatchCategoryScore(place.variantName, queryWords, matchWeights.alias);
            const nameScore = Math.max(primaryScore, aliasScore);

            const characteristicScore = Math.max(
                getMatchCategoryScore(place.characteristic_fr, queryWords, matchWeights.text),
                getMatchCategoryScore(place.characteristic, queryWords, matchWeights.text)
            );

            const historyScore = Math.max(
                getMatchCategoryScore(place.history_fr, queryWords, matchWeights.text),
                getMatchCategoryScore(place.history, queryWords, matchWeights.text)
            );

            return nameScore + characteristicScore + historyScore;
        };

        const computeTextLength = (place) => {
            const characteristicLen = (place.characteristic_fr || '').length + (place.characteristic || '').length;
            const historyLen = (place.history_fr || '').length + (place.history || '').length;
            return characteristicLen + historyLen;
        };

        const computeRichness = (place) => {
            const hasImage = !!(place.imgUrl && place.imgUrl.trim() !== '');
            const hasMap = !!(place.mapUrl && place.mapUrl.trim() !== '');
            const hasDetails = !!(
                (place.detailsLink && place.detailsLink.trim() !== '') ||
                (place.detailsLink_en && place.detailsLink_en.trim() !== '')
            );

            const textLength = computeTextLength(place);
            let textBonus = 0;
            if (textLength > 1800) {
                textBonus = 10;
            } else if (textLength > 1200) {
                textBonus = 8;
            } else if (textLength > 800) {
                textBonus = 6;
            } else if (textLength > 400) {
                textBonus = 4;
            } else if (textLength > 0) {
                textBonus = 2;
            }

            const baseRichness = (hasImage ? 25 : 0) + (hasMap ? 12 : 0) + (hasDetails ? 12 : 0) + textBonus;
            const richnessPenalty = baseRichness === 0 ? -40 : 0; // stronger de-prioritization for empty fiches
            const richnessScore = baseRichness + richnessPenalty;

            place.richnessScore = richnessScore;
            place.richnessTextLength = textLength;
            place.richnessHasImage = hasImage;
        };

        // Check if place has valid GPS coordinates
        const hasValidCoordinates = (place) => {
            return place.lat !== 0 || place.lon !== 0;
        };

        const isPlaceActive = (place) => {
            const expKey = place.expeditionKey || normalizeExpeditionKey(place.expedition || '');
            return expKey ? selectedExpeditions.has(expKey) : true;
        };

        const createPinIcon = (color) => {
            const fill = color || '#0b63d1';
            return L.divIcon({
                className: '',
                iconSize: [25, 41],
                iconAnchor: [12, 41],
                popupAnchor: [1, -34],
                html: `
                    <svg width="25" height="41" viewBox="0 0 25 41" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                        <path d="M12.5 0C5.6 0 0 5.6 0 12.5 0 23 12.5 41 12.5 41S25 23 25 12.5C25 5.6 19.4 0 12.5 0z" fill="${fill}" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>
                        <circle cx="12.5" cy="12.5" r="5" fill="#fff" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>
                    </svg>
                `
            });
        };

        // Perform search in specified fields
        const performSearch = (query) => {
            activeSearchWordsRaw = query.trim().split(/\s+/).filter(Boolean);
            rebuildHighlightRegex();
            const normalizedQuery = normalizeText(query).trim();
            if (!normalizedQuery) {
                activeSearchWordsRaw = [];
                rebuildHighlightRegex();
                searchResults = [];
                updateSearchUI();
                return;
            }

            const queryWords = splitQueryWords(normalizedQuery);
            const resultsWithScores = [];

            allPlaces.forEach(place => {
                if (!hasValidCoordinates(place)) return;
                if (!isPlaceActive(place)) return;

                const matchScore = computeMatchScore(place, queryWords);
                if (matchScore <= 0) return;

                const richnessScore = place.richnessScore || 0;
                resultsWithScores.push({ place, matchScore, richnessScore });
            });

            // Deduplicate by code; keep the highest total score per code
            const uniqueResults = new Map();
            resultsWithScores.forEach(entry => {
                const code = entry.place.code;
                const existing = uniqueResults.get(code);
                const entryScore = entry.matchScore + entry.richnessScore;
                const existingScore = existing ? (existing.matchScore + existing.richnessScore) : -Infinity;
                if (!existing || entryScore > existingScore) {
                    uniqueResults.set(code, entry);
                }
            });

            const sorted = Array.from(uniqueResults.values()).sort((a, b) => {
                const totalA = a.matchScore + a.richnessScore;
                const totalB = b.matchScore + b.richnessScore;
                if (totalA !== totalB) {
                    return totalB - totalA;
                }

                const imgA = a.place.richnessHasImage ? 1 : 0;
                const imgB = b.place.richnessHasImage ? 1 : 0;
                if (imgA !== imgB) {
                    return imgB - imgA;
                }

                const textLenA = a.place.richnessTextLength || 0;
                const textLenB = b.place.richnessTextLength || 0;
                if (textLenA !== textLenB) {
                    return textLenB - textLenA;
                }

                const frA = (a.place.frenchName || '').toLowerCase();
                const frB = (b.place.frenchName || '').toLowerCase();
                if (frA !== frB) {
                    return frA.localeCompare(frB);
                }

                const enA = (a.place.ausEName || '').toLowerCase();
                const enB = (b.place.ausEName || '').toLowerCase();
                return enA.localeCompare(enB);
            });

            searchResults = sorted.map(entry => entry.place);
            currentSearchIndex = 0;
            updateSearchUI();

            if (searchResults.length > 0) {
                // Au doigt, le clavier resté ouvert cacherait la fiche trouvée.
                if (window.matchMedia('(pointer: coarse)').matches) searchInput.blur();
                focusOnResult(0);
            } else {
                // Afficher "Pas d'occurrences" pendant 1 seconde puis effacer
                const trans = translations[getCurrentLanguage()] || {};
                const noResultsText = trans['search-no-results'] || 'No occurrences';
                searchCount.textContent = noResultsText;
                searchResultsDiv.classList.add('visible', 'sans-resultat');

                setTimeout(() => {
                    searchResultsDiv.classList.remove('visible');
                    searchInput.value = '';
                    searchInput.focus();
                    updateSearchUI();
                }, 1000);
            }
        };

        // Update search UI
        const updateSearchUI = () => {
            const count = searchResults.length;
            const trans = translations[getCurrentLanguage()] || {};
            const occurrenceText = count === 1
                ? trans['search-count-singular'] || 'occurrence'
                : trans['search-count-plural'] || 'occurrences';

            let displayText = `${count}`;
            if (count > 0) {
                const currentNum = currentSearchIndex + 1;
                const totalNum = count.toString().padStart(3, ' ');
                displayText = `${currentNum}/${totalNum.trim()}`;
            }

            // Le mot est à part : la feuille de style le retire sur mobile.
            const mot = document.createElement('span');
            mot.className = 'search-count-mot';
            mot.textContent = ` ${occurrenceText}`;
            searchCount.replaceChildren(displayText, mot);
            searchResultsDiv.classList.remove('sans-resultat');
            searchResultsDiv.classList.toggle('visible', count > 0);

            searchPrev.disabled = count === 0 || currentSearchIndex === 0;
            searchNext.disabled = count === 0 || currentSearchIndex === count - 1;
        };

        // Focus on search result
        const focusOnResult = (index) => {
            if (index < 0 || index >= searchResults.length) return;

            currentSearchIndex = index;
            const place = searchResults[index];
            const coordinates = extractCoordinates(place);

            if (coordinates) {
                const [lat, lon] = coordinates;

                // Find the corresponding marker first
                const targetMarker = allMarkers.find(marker => {
                    const markerPlace = marker.place;
                    return markerPlace && markerPlace.code === place.code;
                });

                if (targetMarker) {
                    ensureExpeditionEnabled(targetMarker.expeditionKey);
                    // Close any open popup first
                    map.closePopup();

                    // Simply open the popup: ouvreFicheEnPlace handles positioning
                    // This mimics exactly what happens with manual marker clicks
                    trackPopupPageView(targetMarker);
                    targetMarker.openPopup();
                }
            }

            updateSearchUI();
        };

        // Update translations for search interface
        const updateSearchTranslations = () => {
            const trans = translations[getCurrentLanguage()] || {};
            searchInput.placeholder = trans['search-placeholder'] || 'Search for a place...';
            searchClear.title = trans['search-clear-title'] || 'Clear';
            searchButton.title = trans['search-button-title'] || 'Search';
            searchPrev.title = trans['search-prev-title'] || 'Previous';
            searchNext.title = trans['search-next-title'] || 'Next';
        };

        // Event listeners
        searchInput.addEventListener('input', (e) => {
            const value = e.target.value;
            searchClear.classList.toggle('visible', value.length > 0);

            // Clear search results immediately if input is empty
            if (value.trim().length === 0) {
                searchResults = [];
                activeSearchWordsRaw = [];
                rebuildHighlightRegex();
                updateSearchUI();
            }
            // No automatic search - user must click magnifier
        });

        searchInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                performSearch(searchInput.value);
            }
        });

        searchButton.addEventListener('click', () => {
            performSearch(searchInput.value);
        });

        searchClear.addEventListener('click', () => {
            searchInput.value = '';
            searchClear.classList.remove('visible');
            searchResults = [];
            activeSearchWordsRaw = [];
            rebuildHighlightRegex();
            updateSearchUI();
            searchInput.focus();
        });

        searchPrev.addEventListener('click', () => {
            if (currentSearchIndex > 0) {
                focusOnResult(currentSearchIndex - 1);
            }
        });

        searchNext.addEventListener('click', () => {
            if (currentSearchIndex < searchResults.length - 1) {
                focusOnResult(currentSearchIndex + 1);
            }
        });

        // Update search interface translations when language changes
        document.addEventListener('DOMContentLoaded', updateSearchTranslations);
        const refreshOpenPopup = () => {
            // Use the tracked marker reference
            if (currentOpenMarker) {
                // Save reference before closing (close event will set currentOpenMarker to null)
                const markerToRefresh = currentOpenMarker;
                // Close and reopen the popup to refresh with new language
                markerToRefresh.closePopup();
                setTimeout(() => {
                    markerToRefresh.openPopup();
                }, 100);
            }
        };

        // Listen for the languageChanged event dispatched by main.js
        document.addEventListener('languageChanged', () => {
            updateSearchTranslations();
            refreshOpenPopup();
        });

        // Catalogue des jeux de lieux connus des deux sites. Chaque site choisit
        // les siens dans CARTE_CONFIG.expeditions, et peut en preciser les
        // reglages (libelle, filtre, masqueAuDepart...).
        const EXPEDITIONS_CATALOGUE = {
            baudin: {
                key: 'baudin',
                label: 'Baudin',
                color: '#0b63d1',
                dataUrl: `data/baudin.json`
            },
            entre: {
                key: 'entre',
                label: "d'Entrecasteaux",
                color: '#238b45',
                dataUrl: `data/entrecasteaux.json`
            },
            // Les noms de Flinders ne sont pas francais : la fiche les annonce
            // autrement, d'ou `libelleNom`.
            flinders: {
                key: 'flinders',
                label: 'Flinders',
                color: '#c2255c',
                dataUrl: `data/flinders.json`,
                libelleNom: 'popup-flinders-name'
            }
        };
        const expeditionConfigs = Object.fromEntries(
            Object.entries(CFG.expeditions).map(([k, v]) => [k, { ...EXPEDITIONS_CATALOGUE[k], ...v }]));

        const expeditionLayers = Object.fromEntries(Object.keys(expeditionConfigs).map((k) =>
            [k, expeditionConfigs[k].masqueAuDepart ? L.layerGroup() : L.layerGroup().addTo(map)]));
        let selectedExpeditions = new Set(
            Object.keys(expeditionConfigs).filter((k) => !expeditionConfigs[k].masqueAuDepart));

        const ensureRoutesPane = () => {
            const paneName = 'routesPane';
            if (map.getPane(paneName)) {
                return paneName;
            }
            map.createPane(paneName);
            const pane = map.getPane(paneName);
            if (pane && pane.style) {
                pane.style.zIndex = '700';
            }
            return paneName;
        };

        const loadJsonFile = async (url) => {
            // Try standard fetch (works when served via http/https)
            try {
                const response = await fetch(url, { cache: 'no-cache' });
                if (response.ok) {
                    return await response.json();
                }
            } catch (err) {
                // silent
            }

            // Fallback for file:// access using dynamic import of JSON
            try {
                const module = await import(`${url}`, { assert: { type: 'json' } });
                return module.default || module;
            } catch (err) {
                return null;
            }
        };

        // --- Nouveaux parcours (GeoJSON journaliers, trajectoires pre-construites par navire) ---
        // Catalogue des routes connues des deux sites ; CARTE_CONFIG.parcours
        // choisit celles du site et peut en surcharger les reglages.
        const PARCOURS_CATALOGUE = {
            baudin: {
                url: 'data/baudin_parcours.geojson',
                // Une couleur par coque, et une seule. Un trajet parcouru de
                // conserve se trace des deux couleurs, la seconde en tirets
                // par-dessus la premiere.
                shipOrder: ['le Géographe', 'le Naturaliste', 'le Casuarina'],
                // Les cases se rangent en volets, chacun commande par sa
                // propre case « route ». Un batiment qu'aucun volet ne nomme
                // retombe dans le premier.
                volets: [
                    { liste: 'ship-list-baudin',
                      bloc: 'ship-block-baudin',
                      route: 'toggle-baudin-parcours',
                      navires: ['le Géographe', 'le Naturaliste', 'le Casuarina',
                                'les corvettes'] }
                ],
                colors: {
                    'le Géographe': '#e8590c',
                    'le Naturaliste': '#0b63d1',
                    'le Casuarina': '#7048e8'
                },
                // "les corvettes" ne designe pas la meme paire tout au long du
                // voyage : le Naturaliste quitte Port Jackson pour la France le
                // 18 novembre 1802, remplace par le Casuarina achete sur place.
                compagnons: {
                    'les corvettes': [
                        { until: '1802-11-18', navires: ['le Géographe', 'le Naturaliste'] },
                        { navires: ['le Géographe', 'le Casuarina'] }
                    ]
                }
            },
            entre: {
                url: 'data/dentrecasteaux_parcours.geojson',
                shipOrder: ['la Recherche'],
                colors: { 'la Recherche': '#238b45' },
                // La Recherche fait deux fois le tour de l'Australie et les deux passages
                // se recoupent. On les distingue par la teinte, la couleur n'ayant pas
                // d'autre role ici : l'expedition compte deux navires, mais une seule
                // route. La Recherche et l'Esperance ont navigue de conserve d'un bout
                // a l'autre du voyage, et les tables ne relevent qu'une position pour
                // les deux : le trace est commun, et `shipOrder` ne nomme que la coque
                // sous laquelle les donnees le consignent. Les deux noms s'affichent
                // via `shipDisplayNames` et la frise les montre l'un et l'autre.
                // Bascule au depart d'Amboine, deja marque par un changement de section.
                campaigns: [
                    {
                        key: 'aller',
                        until: '1792-10-13',
                        color: '#238b45'
                    },
                    {
                        key: 'retour',
                        color: '#9acd32'
                    }
                ]
            },
            // Flinders change deux fois de bord en 1803 : l'Investigator est
            // condamne a Port Jackson, le Porpoise se perd sur Wreck Reef, et
            // il finit sur la goelette Cumberland. Trois coques, trois traces.
            flinders: {
                url: 'data/flinders_parcours.geojson',
                // Flinders ne donne sa position que de loin en loin : avec le
                // seuil commun, sa route se briserait en une vingtaine de
                // troncons. On la garde d'un seul tenant.
                ruptureJours: {
                    "l'Investigator": 400,
                    'le Porpoise': 400,
                    'le Cumberland': 400
                },
                shipOrder: ["l'Investigator", 'le Porpoise', 'le Cumberland'],
                colors: {
                    "l'Investigator": '#c2255c',
                    'le Porpoise': '#2f9e44',
                    'le Cumberland': '#0c8599'
                }
            }
        };
        const PARCOURS_SOURCES = Object.fromEntries(
            Object.entries(CFG.parcours).map(([k, v]) => [k, { ...PARCOURS_CATALOGUE[k], ...v }]));
        // Un etat par route du site.
        const parParcours = (f) => Object.fromEntries(Object.keys(PARCOURS_SOURCES).map((k) => [k, f()]));

        // Ecart maximal entre les deux releves encadrant une interruption pour la
        // tenir pour un mouillage. Les donnees separent nettement : 59 km au plus
        // pour les escales, 170 km au moins pour les deplacements.
        const TIMELINE_MOUILLAGE_KM = 60;

        const distanceKm = (a, b) => {
            const lat = (a[0] + b[0]) / 2;
            return Math.hypot((b[1] - a[1]) * Math.cos(lat * Math.PI / 180), b[0] - a[0]) * 111.32;
        };

        // Au-dela de ce silence, deux releves consecutifs ne sont plus relies :
        // le navire a bien navigue, mais sa route est consignee sous un autre libelle
        // (ou pas consignee du tout). Tracer une droite inventerait un trajet.
        const PARCOURS_RUPTURE_JOURS = 15;

        // Séries temporelles du curseur : par expédition, par groupe de navires,
        // chaque point portant sa date et son numéro de tronçon. On n'interpole
        // jamais entre deux tronçons : pendant une interruption, la position est
        // inconnue, pas approximable.
        const parcoursTimeline = parParcours(() => ({}));
        // Groupe d'affichage -> nom de navire d'origine. "les corvettes" est scindé
        // en deux groupes de couleur, mais c'est une seule coque qui poursuit :
        // les positions doivent former une série continue.
        const parcoursOrigine = parParcours(() => ({}));
        // Marqueurs indexés par date, pour que le pas à pas ouvre la fiche du point.
        const parcoursMarqueurs = parParcours(() => new Map());

        // Les traces parcourus de conserve existent en double, une fois par coque.
        // Celui de la seconde coque se porte en tirets par-dessus celui de la
        // premiere, de sorte que le trait montre les deux couleurs. Mais si l'on
        // eteint la premiere, les tirets resteraient seuls et se liraient comme
        // une route interrompue : on les rend alors pleins. D'ou ce registre,
        // relu a chaque bascule de navire.
        const parcoursPaires = parParcours(() => []);
        // Un releve n'a qu'un point, meme quand deux coques le partagent : le
        // marqueur est donc unique et vit dans sa propre couche, affichee des
        // qu'une des coques concernees est visible. Le dupliquer donnerait deux
        // fiches pour la meme journee et fausserait l'index du curseur.
        const parcoursPointLayers = parParcours(() => L.layerGroup());
        const parcoursPoints = parParcours(() => []);
        // Chaque trace garde la date de chacun de ses points : c'est ce qui permet
        // aux crochets de la frise de n'en montrer qu'une tranche.
        const parcoursLignes = parParcours(() => []);
        // Bornes de la periode affichee, en millisecondes. null = tout le voyage.
        const parcoursFenetre = parParcours(() => null);

        const parcoursLayers = parParcours(() => L.layerGroup());
        const parcoursWanted = parParcours(() => false);
        const parcoursShipLayers = parParcours(() => ({}));
        const parcoursShipWanted = parParcours(() => ({}));
        // Pendant le defilement, les points de releve s'effacent : le trait de
        // la route suffit a lire le chemin, et les quelque mille cercles qui le
        // jalonnent masquaient les badges des batiments en marche. Rien n'est
        // defait pour autant -- la couche des points est seulement retiree, et
        // revient telle quelle.
        let pointsCachesParDefilement = false;
        const parcoursLoadPromise = parParcours(() => null);

        // Les volets declares par la source, ou le volet unique par defaut.
        const voletsDe = (key) => {
            const source = PARCOURS_SOURCES[key] || {};
            return Array.isArray(source.volets) && source.volets.length
                ? source.volets
                : [{ liste: `ship-list-${key}`, bloc: `ship-block-${key}` }];
        };

        const updateShipBlockVisibility = (key) => {
            const shipCount = Object.keys(parcoursShipLayers[key] || {}).length;
            // Un seul navire : le sous-bloc n'apporte rien.
            const montrer = Boolean(parcoursWanted[key]) && shipCount > 1;
            voletsDe(key).forEach((v) => {
                const block = document.getElementById(v.bloc);
                if (!block) return;
                // Un volet dont aucun batiment n'est charge reste ferme.
                const liste = document.getElementById(v.liste);
                const garni = liste && liste.querySelector('.ship-item');
                block.hidden = !(montrer && garni);
            });
        };

        const updateParcoursVisibility = (key) => {
            const group = parcoursLayers[key];
            if (!group) return;
            const shouldShow = Boolean(parcoursWanted[key]);
            const visible = (ship) => shouldShow
                && parcoursShipWanted[key][ship] !== false;

            Object.keys(parcoursShipLayers[key] || {}).forEach((ship) => {
                const shipLayer = parcoursShipLayers[key][ship];
                if (!shipLayer) return;
                if (visible(ship)) {
                    group.addLayer(shipLayer);
                } else {
                    group.removeLayer(shipLayer);
                }
            });

            // Les crochets de la frise bornent la periode montree : on rejoue
            // chaque trace sur la seule tranche retenue. Les sommets d'un meme
            // troncon se suivent dans le temps, la tranche reste donc continue.
            const fenetre = parcoursFenetre[key];
            const dansFenetre = (t) => !fenetre || !Number.isFinite(t)
                || (t >= fenetre[0] && t <= fenetre[1]);
            (parcoursLignes[key] || []).forEach(({ line, pts, fleches }) => {
                const gardes = fenetre ? pts.filter((p) => dansFenetre(p.t)) : pts;
                line.setLatLngs(gardes.length > 1 ? gardes.map((p) => p.latLng) : []);
                if (fleches && typeof fleches.setPaths === 'function') {
                    fleches.setPaths(line);
                }
            });

            // Un trait de conserve ne reste en tirets que tant que la coque qui
            // porte le trait plein est affichee. Seule, il redevient plein et
            // retrouve ses fleches : autrement il se lirait comme une route
            // interrompue.
            (parcoursPaires[key] || []).forEach(({ line, ship, compagnon, fleches }) => {
                const accompagne = visible(compagnon);
                line.setStyle({ dashArray: accompagne ? '9 9' : null });
                if (!fleches) return;
                const shipLayer = parcoursShipLayers[key][ship];
                if (!shipLayer) return;
                if (!accompagne && visible(ship)) {
                    if (!shipLayer.hasLayer(fleches)) shipLayer.addLayer(fleches);
                } else if (shipLayer.hasLayer(fleches)) {
                    shipLayer.removeLayer(fleches);
                }
            });

            // Les points vivent a part : chacun s'affiche des qu'une des coques
            // qu'il concerne est visible.
            const couchePoints = parcoursPointLayers[key];
            if (couchePoints) {
                (parcoursPoints[key] || []).forEach((marker) => {
                    const coques = marker.__coques || [marker.__parcoursGroupe];
                    const montrer = coques.some(visible) && dansFenetre(marker.__t);
                    if (montrer) {
                        if (!couchePoints.hasLayer(marker)) couchePoints.addLayer(marker);
                    } else if (couchePoints.hasLayer(marker)) {
                        couchePoints.removeLayer(marker);
                    }
                });
                if (shouldShow && !pointsCachesParDefilement) {
                    group.addLayer(couchePoints);
                } else {
                    group.removeLayer(couchePoints);
                }
            }

            if (shouldShow) {
                map.addLayer(group);
            } else {
                map.removeLayer(group);
            }
            updateShipBlockVisibility(key);
        };

        const buildShipControls = (key) => {
            const source = PARCOURS_SOURCES[key] || {};
            const volets = voletsDe(key);
            const listes = volets.map((v) => document.getElementById(v.liste));
            if (!listes[0]) return;
            const ships = Object.keys(parcoursShipLayers[key] || {});
            const order = Array.isArray(source.shipOrder) ? source.shipOrder : [];
            ships.sort((a, b) => {
                const ia = order.indexOf(a);
                const ib = order.indexOf(b);
                return (ia < 0 ? order.length : ia) - (ib < 0 ? order.length : ib);
            });
            listes.forEach((l) => { if (l) l.textContent = ''; });
            // Un batiment va dans le premier volet qui le nomme ; a defaut,
            // dans le premier volet tout court.
            const voletDe = (ship) => {
                const i = volets.findIndex((v) => Array.isArray(v.navires)
                    && v.navires.indexOf(ship) >= 0);
                return i < 0 ? 0 : i;
            };
            ships.forEach((ship) => {
                const list = listes[voletDe(ship)] || listes[0];
                const label = document.createElement('label');
                label.className = 'ship-item';
                const input = document.createElement('input');
                input.type = 'checkbox';
                input.checked = parcoursShipWanted[key][ship] !== false;
                input.addEventListener('change', () => {
                    parcoursShipWanted[key][ship] = input.checked;
                    updateParcoursVisibility(key);
                    // L'etendue de la reglette suit les batiments affiches.
                    timelineSynchronise();
                });
                const swatch = document.createElement('span');
                swatch.className = 'ship-swatch';
                swatch.style.background = source.colors?.[ship] || expeditionConfigs[key]?.color || '#666';
                const text = document.createElement('span');
                text.textContent = shipPanelName(ship, getCurrentLanguage());
                label.appendChild(input);
                label.appendChild(swatch);
                label.appendChild(text);
                list.appendChild(label);
            });
        };

        // Plusieurs toponymes figurent sur la meme planche gravee, et chacun en
        // gardait sa copie sous son propre code : une planche de 3,8 Mo etait
        // stockee trente-trois fois. La planche n'existe plus qu'une fois, et
        // les autres codes y renvoient par cette table. Elle est dressee par
        // scripts/dedoublonne.py, qui la reecrit en entier a chaque passage.
        //
        // La table arrive avant les toponymes : une fiche ne s'ouvre qu'apres.
        // Si le chargement echoue, chaque code garde son propre nom -- la
        // planche manquera, mais la fiche s'affichera, et le lien distant
        // prend le relais comme pour toute image absente.
        let imgAlias = {};
        let imgSources = {};
        // Les apercus AVIF presents dans img_telecharg/. La liste est dressee par
        // scripts/liste_avif.py, et un test verifie qu'elle suit le dossier.
        let imgAvif = new Set();
        const chargeImgAvif = async () => {
            try {
                const r = await fetch('data/img_avif.json', { cache: 'no-cache' });
                if (r.ok) imgAvif = new Set(await r.json());
            } catch (err) {
                // Sans la liste, la fiche montre le JPEG, comme avant l'AVIF.
            }
        };
        const chargeImgAlias = async () => {
            try {
                const r = await fetch('data/img_alias.json', { cache: 'no-cache' });
                if (r.ok) imgAlias = await r.json();
            } catch (err) {
                // silencieux : l'absence de table n'empeche pas la carte
            }
        };
        const chargeImgSources = async () => {
            try {
                const r = await fetch('data/img_sources.json', { cache: 'no-cache' });
                if (r.ok) imgSources = await r.json();
            } catch (err) {
                // Les anciennes images sans manifeste continuent de fonctionner.
            }
        };
        // Le meme renvoi, pour un chemin deja forme.
        const aliasTelecharg = (chemin) => {
            const nom = chemin.replace(/^img_telecharg\//, '');
            return `img_telecharg/${imgAlias[nom] || nom}`;
        };
        // Le chemin d'une image de telechargement, planche ou illustration.
        const cheminTelecharg = (code, suffixe) => {
            if (!code) return null;
            return aliasTelecharg(`img_telecharg/${code}_${suffixe}.jpg`);
        };

        // --- Helpers de formatage pour les infobulles du parcours ---
        const parcoursLabels = {
            fr: { temperature: 'Température', pressure: 'Pression', winds: 'Vents',
                  empty: 'Pas de relevé pour ce jour.', extrapolated: 'Position extrapolée',
                  interpolated: 'Position estimée par interpolation',
                  atAnchor: 'Position au mouillage',
                  logbook: 'Position d’après le journal de bord',
                  corrected: 'Relevé corrigé',
                  fromChart: 'Position relevée sur la carte',
                  original: '', traduit: '' },
            en: { temperature: 'Temperature', pressure: 'Pressure', winds: 'Winds',
                  empty: 'No reading for this day.', extrapolated: 'Extrapolated position',
                  interpolated: 'Position estimated by interpolation',
                  atAnchor: 'Position at anchor',
                  logbook: 'Position from the ship’s log',
                  corrected: 'Corrected reading',
                  fromChart: 'Position taken from the chart',
                  original: '(French original)', traduit: '(translated from the French)' }
        };

        // La mention depend de la langue d'ORIGINE du journal, non de celle du
        // site. Baudin ecrit en francais : c'est l'anglais qui est traduit.
        // Flinders ecrit en anglais : c'est le francais. Le lecteur doit savoir
        // lequel des deux textes est de la main de l'auteur.
        const MENTION_TRADUIT = {
            fr: { en: '(traduit de l’anglais)' },
            en: { fr: '(translated from the French)' }
        };
        const MENTION_ORIGINAL = {
            fr: { en: '(texte anglais, non traduit)' },
            en: { fr: '(French original)' }
        };
        // Un journal traduit peut s'afficher dans sa langue d'origine, sans
        // changer celle du site : mention et bouton de la bascule.
        const MENTION_VO = {
            fr: { en: '(texte original anglais)' },
            en: { fr: '(French original)' }
        };
        const BASCULE_ORIGINAL = {
            fr: { original: 'Voir l’original', traduction: 'Voir la traduction' },
            en: { original: 'Show original', traduction: 'Show translation' }
        };
        // Champs des journaux que le lecteur a basculés vers l'original.
        const journauxEnOriginal = new Set();
        document.addEventListener('click', (e) => {
            const bouton = e.target.closest('.journal-bascule');
            if (!bouton) return;
            e.preventDefault();
            const bloc = bouton.closest('[data-journal]');
            if (!bloc) return;
            const champ = bloc.getAttribute('data-journal');
            const vo = !bloc.classList.contains('journal-vo');
            if (vo) journauxEnOriginal.add(champ); else journauxEnOriginal.delete(champ);
            const aCharger = bloc.getAttribute('data-charger');
            if (vo && aCharger) {
                // L'original arrive : chargeJournaux recompose la fiche ouverte.
                const [cle, langue] = aCharger.split(':');
                bouton.disabled = true;
                chargeJournaux(cle, langue).then(() => { bouton.disabled = false; });
                return;
            }
            bloc.classList.toggle('journal-vo', vo);
            bouton.textContent = bouton.getAttribute(vo ? 'data-vers-traduction' : 'data-vers-original');
        });

        const parcoursLabelsFor = (lang) => parcoursLabels[lang] || parcoursLabels.en;

        // Sources citees dans les fiches. Les relevés viennent des tables de route
        // publiées, pas des journaux de bord eux-mêmes.
        const SOURCES_PARCOURS = {
            baudin: {
                nom: { fr: 'Source : Freycinet 1815', en: 'Source: Freycinet 1815' },
                url: 'https://gallica.bnf.fr/ark:/12148/bpt6k74602q',
                // La trace de l'Investigator ne vient pas des tables de
                // Freycinet mais du recit que Flinders a publie lui-meme.
                // Le Porpoise et la Cumberland n'occupent que la fin du
                // second volume : le lien y renvoie directement.
                parNavire: {
                    "l'Investigator": {
                        nom: { fr: "Source : 'Voyage to Terra Australis' de Flinders",
                               en: "Source: Flinders's 'A Voyage to Terra Australis'" },
                        url: 'https://gutenberg.net.au/ebooks/e00049.html'
                    },
                    'le Porpoise': {
                        nom: { fr: "Source : 'Voyage to Terra Australis' de Flinders",
                               en: "Source: Flinders's 'A Voyage to Terra Australis'" },
                        url: 'https://gutenberg.net.au/ebooks/e00050.html'
                    },
                    'le Cumberland': {
                        nom: { fr: "Source : 'Voyage to Terra Australis' de Flinders",
                               en: "Source: Flinders's 'A Voyage to Terra Australis'" },
                        url: 'https://gutenberg.net.au/ebooks/e00050.html'
                    }
                }
            },
            entre: {
                nom: { fr: 'Source : Rossel 1808', en: 'Source: Rossel 1808' },
                url: ''
            },
            flinders: {
                nom: { fr: "Source : 'Voyage to Terra Australis' de Flinders",
                       en: "Source: Flinders's 'A Voyage to Terra Australis'" },
                url: 'https://gutenberg.net.au/ebooks/e00049.html',
                parNavire: {
                    'le Porpoise': {
                        nom: { fr: "Source : 'Voyage to Terra Australis' de Flinders",
                               en: "Source: Flinders's 'A Voyage to Terra Australis'" },
                        url: 'https://gutenberg.net.au/ebooks/e00050.html'
                    },
                    'le Cumberland': {
                        nom: { fr: "Source : 'Voyage to Terra Australis' de Flinders",
                               en: "Source: Flinders's 'A Voyage to Terra Australis'" },
                        url: 'https://gutenberg.net.au/ebooks/e00050.html'
                    }
                }
            }
        };

        // Deux journaux de bord anonymes, tenus à bord de deux navires différents.
        // Chaque journal declare la ou les coques ou il fut tenu : un releve qui
        // ne concerne qu'un navire ne montre que les recits ecrits a son bord.
        const SOURCES_JOURNAUX = [
            {
                // Journal de d'Entrecasteaux, redige par Rossel (1808), tome 1 :
                // transcription integrale de decembre 2026, repartie par
                // journee. Integration : scripts/integre_entrecasteaux.py.
                champ: 'journal_entrecasteaux',
                miseEnForme: true,
                traductionAutomatique: true,
                nom: { fr: "Source : Voyage de Dentrecasteaux, rédigé par M. de Rossel",
                       en: "Source: Voyage de Dentrecasteaux, edited by M. de Rossel" },
                note: { fr: "Voyage de Dentrecasteaux envoyé à la recherche de La Pérouse, "
                            + "rédigé par M. de Rossel (Paris, 1808), tome I, transcription "
                            + "intégrale du récit (décembre 2026). Le journal de d'Entrecasteaux "
                            + "s'arrête à la page 439 ; Rossel a continué la relation. Les "
                            + "passages entre crochets « sic » et « date incertaine » sont des "
                            + "remarques du site. Gallica, ark:/12148/bpt6k9782601t.",
                        en: "Voyage de Dentrecasteaux envoyé à la recherche de La Pérouse, "
                            + "edited by M. de Rossel (Paris, 1808), vol. I, full transcription "
                            + "of the narrative (December 2026), translated from the French. "
                            + "D'Entrecasteaux's journal ends on page 439; Rossel continued the "
                            + "account. Passages in brackets marked “sic” and “uncertain date” "
                            + "are remarks by this site. Gallica, ark:/12148/bpt6k9782601t." }
            },
            {
                // Labillardiere, naturaliste embarque sur la Recherche :
                // Relation du voyage a la recherche de La Perouse (an VIII),
                // transcription integrale de septembre 2026, repartie par
                // journee. Integration : scripts/integre_labillardiere.py.
                champ: 'journal_labillardiere',
                // Transcription balisee : paragraphes, titres (#), italique
                // (*...*), exposants (<sup>) et renvois de page [t. I, p. N].
                miseEnForme: true,
                // Traduction anglaise (septembre 2026) : la fiche la signale et
                // permet de revenir a l'original.
                traductionAutomatique: true,
                nom: { fr: 'Source : Labillardière, Relation du voyage à la recherche de La Pérouse',
                       en: "Source: Labillardière's account of the voyage in search of La Pérouse" },
                note: { fr: "Jacques-Julien Houtou de Labillardière, naturaliste de l'expédition, "
                            + "Relation du voyage à la recherche de La Pérouse (Paris, an VIII), "
                            + "transcription intégrale des deux tomes (septembre 2026). Les dates "
                            + "républicaines de l'auteur sont corrigées d'un jour.",
                        en: "Jacques-Julien Houtou de Labillardière, the expedition's naturalist, "
                            + "Relation du voyage à la recherche de La Pérouse (Paris, 1800), "
                            + "full transcription of both volumes (September 2026), translated from the French." }
            },
            {
                // Flinders a publie son recit lui-meme en 1814 ; le texte est
                // ici dans sa langue, et c'est le site francais qui le donnera
                // comme non traduit.
                champ: 'journal_flinders',
                langue: 'en',
                // Flinders tient son journal sur chacune de ses coques.
                navires: ["l'Investigator", 'le Porpoise', 'le Cumberland'],
                nom: { fr: "Source : 'Voyage to Terra Australis' de Flinders",
                       en: "Source: Flinders's 'A Voyage to Terra Australis'" },
                // L'original est anglais : seule la version francaise est
                // traduite, et la fiche ne le signale donc qu'en francais.
                traductionAutomatique: true,
                url: { fr: 'https://gutenberg.net.au/ebooks/e00049.html' }
            },
            {
                // Le journal tenu au jour le jour sur l'Investigator, et non
                // le recit remanie pour l'impression. Transcription de la
                // Mitchell Library (CC BY 4.0), en deux volumes : le lien
                // renvoie a celui de la fiche. Integration :
                // scripts/journal_navigation_flinders.py.
                champ: 'journal_flinders_navigation',
                langue: 'en',
                navires: ["l'Investigator"],
                nom: { fr: 'Source : Journal de navigation de Flinders',
                       en: "Source: Flinders' logbook" },
                traductionAutomatique: true,
                // Les releves de quart se lisent ligne a ligne.
                lignes: true,
                urlParPeriode: [
                    { jusqua: '1802-07-22',
                      url: 'https://www.sl.nsw.gov.au/collection-items/matthew-flinders-journal-hms-investigator-vol-1-1801-1802' },
                    { url: 'https://www.sl.nsw.gov.au/matthew-flinders-journal-hms-investigator-vol2-1802-1803' }
                ]
            },
            {
                // Transcription du manuscrit autographe de Baudin (Archives
                // nationales, Marine 5JJ/36 a 5JJ/40) par Marc Soviche,
                // capitaine de la marine marchande, mort en 2024. Son travail
                // a ete confie a Dany avec l'accord de l'utiliser. Le lien
                // pointera vers la page du site qui lui rend hommage.
                champ: 'journal_baudin_autographe',
                navires: ['le Géographe'],
                nom: { fr: 'Source : Journal de mer de Baudin',
                       en: "Source: Baudin's sea journal" },
                // L'original est francais, dans la transcription de Marc
                // Soviche : c'est la version anglaise qui est traduite.
                traductionAutomatique: true,
                note: { fr: "Transcription effectuée par Marc Soviche, Capitaine de Marine "
                            + "Marchande, auteur du livre « 30 ans à la mer ».",
                        en: "Transcribed by Marc Soviche, Master Mariner, author of the "
                            + "book « 30 ans à la mer »." }
            },
            {
                champ: 'journal_baudin',
                navires: ['le Géographe'],
                nom: { fr: 'Source : Journal de mer de Baudin',
                       en: "Source: Baudin's sea journal" },
                traductionAutomatique: true,
                url: { fr: 'https://baudin.sydney.edu.au/wp-content/uploads/2021/07/N-Baudin-Journal-de-mer-vol-1-.pdf' }
            },
            {
                // Journal du capitaine de fregate Hamelin, commandant du Naturaliste
                // (Archives nationales, Marine 5JJ 41-42). Cahier 1 (juillet 1800 -
                // aout 1801) : transcription de Dany Breelle. Integration :
                // scripts/integre_hamelin.py.
                champ: 'journal_hamelin',
                traductionAutomatique: true,
                navires: ['le Naturaliste'],
                nom: { fr: 'Source : Journal de Hamelin, commandant du Naturaliste',
                       en: "Source: Hamelin's journal, commander of the Naturaliste" },
                // Les releves horaires et les tableaux se lisent ligne a ligne.
                lignes: true,
                note: { fr: "Journal du capitaine de frégate Jacques Félix Emmanuel Hamelin, "
                            + "cahier 1 (juillet 1800 - août 1801), transcription de Dany Bréelle.",
                        en: "Journal of Captain Jacques Félix Emmanuel Hamelin, notebook 1 "
                            + "(July 1800 - August 1801), transcribed by Dany Bréelle." }
            },
            {
                // Cahier 2 (aout 1801 - juin 1803, AN Marine 5JJ 42) : lecture
                // automatique du manuscrit (septembre 2026), non encore relue.
                champ: 'journal_hamelin_manuscrit',
                traductionAutomatique: true,
                navires: ['le Naturaliste'],
                nom: { fr: 'Source : Journal de Hamelin, commandant du Naturaliste (lecture du manuscrit à relire)',
                       en: "Source: Hamelin's journal, commander of the Naturaliste (manuscript reading, to be checked)" },
                lignes: true,
                note: { fr: "Journal de Hamelin, cahier 2 (août 1801 - juin 1803, Archives nationales, "
                            + "Marine 5JJ 42) : lecture automatique du manuscrit, non encore relue. "
                            + "[?] signale une lecture douteuse, [illisible] un mot non déchiffré.",
                        en: "Hamelin's journal, notebook 2 (August 1801 - June 1803, Archives nationales, "
                            + "Marine 5JJ 42): automatic reading of the manuscript, not yet proofread. "
                            + "[?] marks a doubtful reading, [illegible] an undeciphered word." }
            },
            {
                champ: 'journal_anonyme',
                navires: ['le Naturaliste'],
                nom: { fr: 'Source : Anonyme à bord du Naturaliste',
                       en: 'Source: anonymous, aboard the Naturaliste' },
                traductionAutomatique: true,
                url: { fr: 'https://baudin.sydney.edu.au/wp-content/uploads/2024/06/anon2.pdf' }
            },
            {
                champ: 'journal_geographe',
                navires: ['le Géographe'],
                nom: { fr: 'Source : Anonyme à bord du Géographe',
                       en: 'Source: anonymous, aboard the Géographe' },
                url: { fr: 'https://baudin.sydney.edu.au/wp-content/uploads/2019/07/anon1journalbaud.pdf',
                       en: 'https://baudin.sydney.edu.au/wp-content/uploads/2019/07/anon1english.pdf' }
            },
            {
                champ: 'journal_breton_geographe',
                navires: ['le Géographe'],
                nom: { fr: 'Source : Journal de Breton à bord du Géographe',
                       en: "Source: Breton's journal, aboard the Géographe" },
                traductionAutomatique: true,
                url: { fr: 'https://baudin.sydney.edu.au/wp-content/uploads/2019/07/breton.pdf' }
            },
            {
                champ: 'journal_breton_naturaliste',
                navires: ['le Naturaliste'],
                nom: { fr: 'Source : Journal de Breton à bord du Naturaliste',
                       en: "Source: Breton's journal, aboard the Naturaliste" },
                traductionAutomatique: true,
                url: { fr: 'https://baudin.sydney.edu.au/wp-content/uploads/2019/07/breton.pdf' }
            },
            {
                // Souvenirs dictes bien apres le voyage par Charles Baudin,
                // aspirant sur le Geographe (SHD Vincennes, 1 GG2, carton 11).
                // Recit peu date : chaque passage va a la date la plus proche
                // du parcours, la fin au dernier point (7 aout 1803). La
                // version anglaise est la traduction publiee par Sydney.
                // Integration : scripts/journal_charles_baudin.py.
                champ: 'journal_charles_baudin',
                navires: ['le Géographe'],
                miseEnForme: true,
                // Traduction publiee (Malcolm Leader), non automatique : la
                // fiche anglaise garde le bouton vers l'original francais.
                traduction: true,
                nom: { fr: "Source : Souvenirs de jeunesse de l'amiral Charles Baudin",
                       en: 'Source: Memories of My Youth by Admiral Charles Baudin' },
                url: { fr: 'https://baudin.sydney.edu.au/wp-content/uploads/2019/06/charlesbaudinsouvenirsFr.pdf',
                       en: 'https://baudin.sydney.edu.au/wp-content/uploads/2019/06/charlesbaudinsouvenirsenglish.pdf' }
            }
        ];

        // Les textes de journaux vivent hors du GeoJSON : le parcours s'affiche
        // sans les attendre, et chaque langue a son propre fichier.
        const JOURNAUX_FICHIERS = {
            baudin: { fr: 'data/journaux/baudin_fr.json', en: 'data/journaux/baudin_en.json' },
            // Flinders ecrit en anglais : l'anglais est donc l'original, et
            // le francais une traduction, signalee comme telle dans la fiche.
            flinders: { en: 'data/journaux/flinders_en.json',
                        fr: 'data/journaux/flinders_fr.json' },
            // Labillardiere ecrit en francais : l'anglais est une traduction.
            entre: { fr: 'data/journaux/entrecasteaux_fr.json',
                     en: 'data/journaux/entrecasteaux_en.json' }
        };
        const journauxTextes = {};        // clé `${expedition}:${langue}` -> { date: { champ: texte } }
        const journauxEnCours = {};

        // Une expedition peut porter la trace d'un navire etranger : ses
        // journaux se chargent avec les siens.
        const chargeJournauxExpedition = (key, lang) => {
            chargeJournaux(key, lang);
            // Pas de version dans la langue du site : on charge l'original,
            // sur lequel la fiche se rabat.
            if (!JOURNAUX_FICHIERS[key]?.[lang]) {
                Object.keys(JOURNAUX_FICHIERS[key] || {}).forEach((l) => chargeJournaux(key, l));
            }
            // Un journal joint n'existe pas forcement dans la langue du site :
            // celui de Flinders n'est qu'en anglais. On charge donc toutes les
            // versions qu'il declare, et la fiche se rabattra sur l'original.
            (PARCOURS_SOURCES[key]?.journauxJoints || []).forEach((k) => {
                Object.keys(JOURNAUX_FICHIERS[k] || {}).forEach((l) => chargeJournaux(k, l));
            });
        };

        const chargeJournaux = (key, lang) => {
            const fichier = JOURNAUX_FICHIERS[key]?.[lang];
            if (!fichier) return Promise.resolve(null);
            const cle = `${key}:${lang}`;
            if (journauxTextes[cle]) return Promise.resolve(journauxTextes[cle]);
            if (journauxEnCours[cle]) return journauxEnCours[cle];
            journauxEnCours[cle] = loadJsonFile(fichier).then((data) => {
                journauxTextes[cle] = data || {};
                // Une fiche déjà ouverte se recompose avec le texte fraîchement arrivé.
                const ouvert = map._popup;
                if (ouvert && ouvert._source && ouvert._source.__isParcoursPoint) {
                    ouvert.update();
                }
                return journauxTextes[cle];
            });
            return journauxEnCours[cle];
        };

        const textesJournaux = (key, date) => {
            const lang = getCurrentLanguage();
            const propre = journauxTextes[`${key}:${lang}`]?.[date] || {};
            // À défaut de traduction, on montre l'original plutôt que rien.
            // L'original n'est pas toujours le français : Flinders écrit en
            // anglais, et c'est alors le site français qui se rabat sur lui.
            const autre = lang === 'fr' ? 'en' : 'fr';
            const secours = journauxTextes[`${key}:${autre}`]?.[date] || {};
            return { propre, secours, lang };
        };

        const valeurLangue = (v, lang) => {
            if (v === null || v === undefined) return '';
            if (typeof v === 'string') return v;
            return v[lang] || v.fr || v.en || '';
        };

        const lienSource = (src, lang) => {
            const nom = escapeHtmlText(valeurLangue(src.nom, lang));
            const url = valeurLangue(src.url, lang);
            if (url) {
                return `<a class="parcours-popup-lien" href="${escapeHtmlText(url)}"`
                    + ` target="_blank" rel="noopener">${nom}</a>`;
            }
            // Certaines sources n'ont pas de document en ligne mais une note
            // à afficher : le nom reste cliquable et ouvre un carton.
            const note = valeurLangue(src.note, lang);
            if (note) {
                return `<a class="parcours-popup-lien" href="#"`
                    + ` data-note="${escapeHtmlText(note)}">${nom}</a>`;
            }
            return `<span class="parcours-popup-lien">${nom}</span>`;
        };

        const noteModal = document.getElementById('note-modal');
        const noteModalTexte = document.getElementById('note-modal-text');
        const fermeNote = () => {
            noteModal.classList.remove('open');
            noteModal.setAttribute('aria-hidden', 'true');
        };
        document.addEventListener('click', (e) => {
            const lien = e.target.closest('[data-note]');
            if (lien) {
                e.preventDefault();
                noteModalTexte.textContent = lien.getAttribute('data-note');
                noteModal.classList.add('open');
                noteModal.setAttribute('aria-hidden', 'false');
                return;
            }
            if (e.target === noteModal
                || e.target.id === 'note-modal-close') fermeNote();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && noteModal.classList.contains('open')) {
                fermeNote();
            }
        });

        // Les traces nomment desormais les coques une a une ; ce tableau ne sert
        // plus qu'aux libelles collectifs que portent encore les donnees brutes.
        const shipDisplayNames = {
            'les corvettes': { fr: 'le Géographe & le Naturaliste', en: 'Géographe & Naturaliste' },
            // La Recherche et l'Espérance ont navigué de conserve d'un bout à l'autre
            // du voyage : les tables ne consignent qu'une position pour les deux.
            'la Recherche': { fr: "la Recherche & l'Espérance", en: 'Recherche & Espérance' },
            // `court` sert dans le volet, dont le titre nomme deja Flinders ;
            // le libelle complet reste celui des fiches et de la frise, ou il
            // faut distinguer ces coques de celles de Baudin.
            "l'Investigator": { fr: "l'Investigator (Flinders)", en: 'Investigator (Flinders)',
                                court: { fr: "l'Investigator", en: 'Investigator' } },
            'le Porpoise': { fr: 'le Porpoise (Flinders)', en: 'Porpoise (Flinders)',
                             court: { fr: 'le Porpoise', en: 'Porpoise' } },
            'le Cumberland': { fr: 'la Cumberland (Flinders)', en: 'Cumberland (Flinders)',
                               court: { fr: 'la Cumberland', en: 'Cumberland' } }
        };

        // Les tables de Baudin sont numerotees de plusieurs facons : "4 - Titre",
        // "TABLE 17.e - Titre", "TABLE 30.e Titre", "Suite de la TABLE 32.e Titre".
        // On ne garde que l'intitule.
        const MOTIF_NUMERO_TABLE = /^(?:Suite de la\s+)?(?:TABLE\s+)?\d+(?:\.e)?\s*[-–—]?\s*/;

        const libelleSource = (props) => {
            // d'Entrecasteaux consigne une section, Baudin une table.
            const section = String(props?.section || '').trim();
            if (section) return section;
            const table = String(props?.table || '').trim();
            return table ? table.replace(MOTIF_NUMERO_TABLE, '') : '';
        };

        const shipDisplayName = (ship, lang) => {
            // Deux coques de conserve : on les nomme toutes les deux, dans l'ordre
            // ou le trace les porte.
            if (Array.isArray(ship)) {
                return ship.map((s) => shipDisplayName(s, lang)).join(' & ');
            }
            const entry = shipDisplayNames[ship];
            if (!entry) return ship;
            return entry[lang] || entry.en || ship;
        };

        // Le nom tel que le porte le volet des navires : plus court quand le
        // titre du volet dit deja a quelle expedition la coque appartient.
        const shipPanelName = (ship, lang) => {
            const court = shipDisplayNames[ship]?.court;
            return court ? (court[lang] || court.en || ship)
                         : shipDisplayName(ship, lang);
        };

        const formatParcoursDate = (value) => {
            const text = String(value || '').trim();
            return text || null;
        };

        const parcoursMonthNames = {
            fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin',
                 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
            en: ['January', 'February', 'March', 'April', 'May', 'June',
                 'July', 'August', 'September', 'October', 'November', 'December']
        };

        // Date en toutes lettres pour la fiche ("15 mai 1792" / "15 May 1792").
        // L'etiquette de survol conserve le format ISO.
        const formatParcoursDateLong = (value, lang) => {
            const text = String(value || '').trim();
            const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
            if (!match) return text || null;
            const year = Number(match[1]);
            const monthIndex = Number(match[2]) - 1;
            const day = Number(match[3]);
            const months = parcoursMonthNames[lang] || parcoursMonthNames.en;
            if (monthIndex < 0 || monthIndex > 11) return text;
            const dayLabel = (lang === 'fr' && day === 1) ? '1er' : String(day);
            return `${dayLabel} ${months[monthIndex]} ${year}`;
        };

        // Virgule decimale en francais, point en anglais.
        const formatDecimal = (num, digits, lang) => {
            const text = num.toFixed(digits);
            return lang === 'fr' ? text.replace('.', ',') : text;
        };

        const formatTemperature = (value, lang) => {
            if (value === null || value === undefined) return null;
            const text = String(value).trim();
            if (!text) return null;
            // Les sources notent la decimale a la francaise ("14,0").
            const num = Number.parseFloat(text.replace(',', '.'));
            if (!isFiniteNumber(num)) return null;
            return `${formatDecimal(num, 1, lang)} °C`;
        };

        const formatPressure = (value) => {
            if (value === null || value === undefined) return null;
            const num = Number.parseFloat(String(value).replace(',', '.'));
            if (!isFiniteNumber(num)) return null;
            return `${Math.round(num)} hPa`;
        };

        const formatWinds = (value) => {
            const text = String(value || '').trim();
            return text || null;
        };

        const escapeHtmlText = (value) => String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        // Texte d'un journal : les ratures du manuscrit, notees entre ⟦ et ⟧
        // (journal de navigation de Flinders), s'affichent barrees.
        const texteJournalHtml = (value) => escapeHtmlText(value)
            .replace(/⟦([^⟦⟧]*)⟧/g, '<del class="journal-rature">$1</del>');

        // Relation de Labillardiere : la transcription garde les paragraphes,
        // les titres de chapitre, l'italique et les exposants de l'imprime.
        // Le texte est echappe d'abord ; seules ces marques redeviennent du HTML.
        // Appels de note [^164-1] : le numero de la note dans la page, en
        // exposant comme dans l'imprime (1).
        const enLigne = (html) => html
            .replace(/\[\^\d+-(\d+)\]/g, '<sup class="journal-note">($1)</sup>')
            .replace(/&lt;sup&gt;(.*?)&lt;\/sup&gt;/g, '<sup>$1</sup>')
            .replace(/\^([a-z]+)/g, '<sup>$1</sup>')
            .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
        const texteMisEnFormeHtml = (value) => escapeHtmlText(value)
            .split(/\n{2,}/)
            .map((para) => para.split('\n').map((ligne) => {
                const l = ligne.trim();
                if (!l) return '';
                if (/^\[t\. I+, p\. [^\]]*\]$/.test(l)) {
                    return `<span class="journal-page">${l}</span>`;
                }
                const note = l.match(/^\[\^\d+-(\d+)\]:\s*(.*)$/);
                if (note) return `<span class="journal-note-texte">(${note[1]}) ${enLigne(note[2])}</span>`;
                const titre = l.match(/^#+\s+(.*)$/);
                if (titre) return `<span class="journal-titre">${enLigne(titre[1])}</span>`;
                return enLigne(l);
            }).filter(Boolean).join(' '))
            .filter(Boolean)
            .map((p) => `<p class="journal-para">${p}</p>`)
            .join('');
        // Journal lu ligne a ligne (Hamelin) : les releves horaires sont
        // transcrits en lignes a barres (« 1 | SSE | O 40° S | 3,0 | … »). Un
        // bloc de telles lignes devient un tableau ; sa premiere ligne en est
        // l'en-tete quand elle ne commence pas par un chiffre (« H. | Vents »).
        const estLigneTableau = (l) => (l.match(/\|/g) || []).length >= 2;
        const tableauJournalHtml = (lignes) => {
            const rangees = lignes.map((l) => l.split('|').map((c) => c.trim()));
            const largeur = Math.max(...rangees.map((r) => r.length));
            const entete = !/^\d/.test(rangees[0][0] || '') ? rangees.shift() : null;
            const cellules = (r, balise) => Array.from({ length: largeur },
                (_, i) => `<${balise}>${texteJournalHtml(r[i] || '')}</${balise}>`).join('');
            return `<div class="journal-tableau-cadre"><table class="journal-tableau">`
                + (entete ? `<thead><tr>${cellules(entete, 'th')}</tr></thead>` : '')
                + `<tbody>${rangees.map((r) => `<tr>${cellules(r, 'td')}</tr>`).join('')}</tbody>`
                + `</table></div>`;
        };
        const texteLignesHtml = (value) => {
            const blocs = [];
            String(value).split('\n').forEach((l) => {
                const tableau = estLigneTableau(l);
                const dernier = blocs[blocs.length - 1];
                if (dernier && dernier.tableau === tableau) dernier.lignes.push(l);
                else blocs.push({ tableau, lignes: [l] });
            });
            return blocs.map((b) => (b.tableau
                ? tableauJournalHtml(b.lignes)
                : `<div class="journal-texte">${texteJournalHtml(b.lignes.join('\n'))}</div>`)).join('');
        };
        const texteSourceHtml = (src, value) => (src.miseEnForme
            ? texteMisEnFormeHtml(value)
            : (src.lignes ? texteLignesHtml(value) : texteJournalHtml(value)));

        const buildParcoursPopup = (props, ship, campaign, expedition) => {
            const lang = getCurrentLanguage();
            const labels = parcoursLabelsFor(lang);
            const temperature = formatTemperature(props?.thermometre, lang);
            const pressure = formatPressure(props?.barometre_hpa);
            const winds = formatWinds(props?.vents_etat_du_ciel);

            const remark = String(props?.remarque || '').trim();

            const date = formatParcoursDateLong(props?.date, lang) || '—';
            let html = `<div class="parcours-popup">`
                + `<div class="parcours-popup-date">${escapeHtmlText(date)}</div>`;
            // Sous-titre : les navires concernes par le releve.
            const subtitle = ship ? shipDisplayName(ship, lang) : '';
            if (subtitle) {
                html += `<div class="parcours-popup-ship">${escapeHtmlText(subtitle)}</div>`;
            }
            // Les references de Flinders sont redigees en francais dans les
            // donnees (« Londres, 1814 ») : le site anglais nomme la ville.
            const source = lang === 'en'
                ? libelleSource(props).replace(/, Londres,/g, ', London,')
                : libelleSource(props);
            if (source) {
                html += `<div class="parcours-popup-source">${escapeHtmlText(source)}</div>`;
            }

            // Mesures courtes sur une ligne chacune, vents en bloc pleine largeur.
            const shortRows = [];
            if (temperature) shortRows.push([labels.temperature, temperature]);
            if (pressure) shortRows.push([labels.pressure, pressure]);

            // Position calculee : ce n'est pas un releve.
            const extrapolated = Boolean(props?.extrapole);
            // ... mais une escale n'est pas calculee pour autant : le navire
            // est au mouillage, en un lieu nomme et date, et les tables se
            // taisent simplement tant qu'il n'y a pas de route a consigner.
            // L'annoncer « extrapolee » ferait douter d'une position sure.
            const auMouillage = extrapolated && Boolean(props?.mouillage);
            // Retour du Naturaliste : la position vient des journaux du bord,
            // les tables de Freycinet s'arrêtant à Port Jackson.
            const fromLog = Boolean(props?.position_journal);
            // Un point joint vient d'une autre expedition : il porte alors sa
            // propre etiquette. Les journaux de bord de l'expedition hote ne
            // sont pas les siens -- ils raconteraient la journee d'un autre
            // navire, a des centaines de lieues de la.
            // Un point joint vient d'une autre expedition : ses journaux sont
            // les siens, non ceux de l'expedition hote, qui raconteraient la
            // journee d'un autre navire a des centaines de lieues de la.
            const venuDe = String(props?.expedition || '').trim();
            const joint = Boolean(venuDe);
            const cleJournaux = joint ? venuDe.toLowerCase() : expedition;
            const { propre, secours } = textesJournaux(cleJournaux, String(props?.date || ''));
            // Les coques que le releve concerne. Separees, chacune n'a droit
            // qu'aux recits tenus a son bord ; de conserve, elles n'ont qu'un
            // point, et ce point reunit les recits de celles qui le partagent.
            // « Les corvettes » ne designent plus le Naturaliste apres son
            // depart de Port Jackson : le Geographe et le Casuarina n'ont alors
            // pas droit au journal de Hamelin.
            const coques = Array.isArray(ship) ? ship : (ship ? [ship] : []);
            const dansLeBord = (src) => !Array.isArray(src.navires)
                || !coques.length
                || coques.some((c) => src.navires.includes(c));
            const journaux = SOURCES_JOURNAUX
                .filter(dansLeBord)
                .map((src) => {
                    const traduit = String(propre?.[src.champ] || '').trim();
                    const origine = String(secours?.[src.champ] || '').trim();
                    // `langue` est celle dans laquelle l'auteur a ecrit ; a
                    // defaut le francais, qui est le cas de tous les journaux
                    // de l'expedition Baudin.
                    const source = src.langue || 'fr';
                    const machine = Boolean(traduit)
                        && (src.traductionAutomatique || src.traduction)
                        && source !== lang;
                    // Un texte traduit garde son original a portee : la fiche
                    // permet de basculer de l'un a l'autre.
                    return { src, texte: traduit || origine, langueSource: source,
                             nonTraduit: !traduit && !!origine, machine,
                             original: machine ? origine : '' };
                })
                .filter((j) => j.texte);
            // Le premier bloc ne s'ouvre que s'il porte vraiment du contenu de source.
            // Un point joint n'a ni remarque ni mesures, mais il doit tout de
            // meme nommer sa source : on lui ouvre le bloc.
            const contenuTables = Boolean(remark) || shortRows.length
                || Boolean(winds) || joint;
            // Un chiffre des tables que ses voisins dementent et que le recit
            // contredit : la fiche dit lequel, et pourquoi.
            // Le site anglais affiche la note traduite (releve_corrige_en).
            const corrige = String((lang === 'en' && props?.releve_corrige_en)
                || props?.releve_corrige || '').trim();
            // Position lue sur une gravure d'epoque plutot qu'observee : la
            // fiche le dit, et donne le repere date d'ou elle vient.
            const surCarte = String((lang === 'en' && props?.releve_carte_en)
                || props?.releve_carte || '').trim();
            // Le motif n'accompagne que les positions calculees. Sur un releve
            // ordinaire, le meme champ porte des notes techniques -- « longitude
            // estimee », « longitude montre » -- qui n'ont rien a dire au lecteur.
            // Les mouillages ajoutes d'apres Labillardiere portent aussi leur
            // nom en anglais (alerte_en) pour le site anglais.
            const motif = extrapolated
                ? String((lang === 'en' && props?.alerte_en) || props?.alerte || '').trim() : '';

            if (extrapolated || fromLog || corrige || surCarte || contenuTables) {
                html += `<div class="parcours-popup-body">`;
                if (extrapolated) {
                    // Une journée du récit sans position, placée entre deux
                    // relevés en attendant d'être calée sur la carte de Flinders.
                    const interpolee = Boolean(props?.interpole) && !props?.cale;
                    html += `<div class="parcours-popup-extrapolated">`
                        + `${escapeHtmlText(auMouillage ? labels.atAnchor
                                            : interpolee ? labels.interpolated
                                                         : labels.extrapolated)}</div>`;
                    if (motif) {
                        html += `<div class="parcours-popup-motif">`
                            + `${escapeHtmlText(motif)}</div>`;
                    }
                }
                if (corrige) {
                    html += `<div class="parcours-popup-extrapolated">`
                        + `${escapeHtmlText(labels.corrected)}</div>`
                        + `<div class="parcours-popup-motif">`
                        + `${escapeHtmlText(corrige)}</div>`;
                }
                if (surCarte) {
                    html += `<div class="parcours-popup-extrapolated">`
                        + `${escapeHtmlText(labels.fromChart)}</div>`
                        + `<div class="parcours-popup-motif">`
                        + `${escapeHtmlText(surCarte)}</div>`;
                }
                if (fromLog) {
                    html += `<div class="parcours-popup-extrapolated">`
                        + `${escapeHtmlText(labels.logbook)}</div>`;
                }
                if (contenuTables) {
                    const racine = SOURCES_PARCOURS[expedition];
                    const src = racine?.parNavire?.[String(props?.navire || '')]
                        || racine;
                    if (src) {
                        html += `<div class="parcours-popup-src">${lienSource(src, lang)}</div>`;
                    }
                    if (remark) {
                        html += `<div class="parcours-popup-remark">${escapeHtmlText(remark)}</div>`;
                    }
                    if (shortRows.length) {
                        html += `<dl class="parcours-popup-rows">${shortRows.map(([k, v]) =>
                            `<dt>${escapeHtmlText(k)}</dt><dd>${escapeHtmlText(v)}</dd>`).join('')}</dl>`;
                    }
                    if (winds) {
                        html += `<div class="parcours-popup-winds">`
                            + `<span class="parcours-popup-winds-label">${escapeHtmlText(labels.winds)}</span>`
                            + `<span class="parcours-popup-winds-text">${escapeHtmlText(winds)}</span>`
                            + `</div>`;
                    }
                }
                html += `</div>`;
            }

            journaux.forEach(({ src: source, texte, nonTraduit, machine, langueSource, original }) => {
                // Un journal en plusieurs volumes renvoie a celui de la date.
                const date = String(props?.date || '');
                const periode = (source.urlParPeriode || [])
                    .find((p) => !p.jusqua || date <= p.jusqua);
                const src = periode ? { ...source, url: periode.url } : source;
                const mention = nonTraduit
                    ? (MENTION_ORIGINAL[lang]?.[langueSource] || labels.original)
                    : (machine ? (MENTION_TRADUIT[lang]?.[langueSource] || labels.traduit) : '');
                const classeJournal = `parcours-popup-journal${src.lignes ? ' parcours-popup-journal-lignes' : ''}`;
                if (!machine) {
                    html += `<div class="parcours-popup-body">`
                        + `<div class="parcours-popup-src">${lienSource(src, lang)}`
                        + (mention
                            ? ` <span class="parcours-popup-vo">${escapeHtmlText(mention)}</span>`
                            : '')
                        + `</div>`
                        + `<div class="${classeJournal}">${texteSourceHtml(src, texte)}</div>`
                        + `</div>`;
                    return;
                }
                // Traduction et original sont tous deux dans la fiche ; le
                // bouton montre l'un ou l'autre sans toucher a la langue du
                // site. Le choix vaut pour ce journal jusqu'au rechargement.
                // L'original n'est pas toujours charge (4 Mo pour Baudin) : le
                // premier clic va le chercher, et la fiche se recompose.
                const vo = journauxEnOriginal.has(src.champ) && Boolean(original);
                const libelles = BASCULE_ORIGINAL[lang] || BASCULE_ORIGINAL.en;
                const mentionVo = MENTION_VO[lang]?.[langueSource] || '';
                const autreLangue = lang === 'fr' ? 'en' : 'fr';
                html += `<div class="parcours-popup-body${vo ? ' journal-vo' : ''}" data-journal="${escapeHtmlText(src.champ)}"`
                    + (original ? '' : ` data-charger="${escapeHtmlText(cleJournaux)}:${autreLangue}"`) + `>`
                    + `<div class="parcours-popup-src">${lienSource(src, lang)}`
                    + ` <span class="parcours-popup-vo vo-traduit">${escapeHtmlText(mention)}</span>`
                    + `<span class="parcours-popup-vo vo-original">${escapeHtmlText(mentionVo)}</span>`
                    + ` <button type="button" class="journal-bascule"`
                    + ` data-vers-original="${escapeHtmlText(libelles.original)}"`
                    + ` data-vers-traduction="${escapeHtmlText(libelles.traduction)}">`
                    + `${escapeHtmlText(vo ? libelles.traduction : libelles.original)}</button>`
                    + `</div>`
                    + `<div class="${classeJournal} vo-traduit">${texteSourceHtml(src, texte)}</div>`
                    + `<div class="${classeJournal} vo-original">${texteSourceHtml(src, original)}</div>`
                    + `</div>`;
            });

            if (!extrapolated && !fromLog && !corrige && !surCarte
                    && !contenuTables && !journaux.length) {
                html += `<div class="parcours-popup-empty">${escapeHtmlText(labels.empty)}</div>`;
            }
            return html + `</div>`;
        };

        // Les etiquettes doivent passer au-dessus du pane des routes (z-index 700).
        const ensureParcoursTooltipPane = () => {
            const paneName = 'parcoursTooltipPane';
            if (!map.getPane(paneName)) {
                map.createPane(paneName);
                const pane = map.getPane(paneName);
                if (pane && pane.style) {
                    pane.style.zIndex = '800';
                    pane.style.pointerEvents = 'none';
                }
            }
            return paneName;
        };

        // Deroule les longitudes pour que le trace franchisse le 180e meridien
        // au lieu de sauter a l'autre bord de la carte.
        const unwrapLatLngs = (lonLatPairs) => {
            const out = [];
            let previousLon = null;
            lonLatPairs.forEach(([lon, lat]) => {
                let adjusted = lon;
                if (previousLon !== null) {
                    while (adjusted - previousLon > 180) adjusted -= 360;
                    while (adjusted - previousLon < -180) adjusted += 360;
                }
                previousLon = adjusted;
                out.push([lat, adjusted]);
            });
            return out;
        };

        // Un point estimé par interpolation se dessine creux : le lecteur voit
        // d'un coup d'œil ce qui fut relevé et ce qui est déduit.
        const styleParcoursPoint = (props, color, pane) => {
            const estime = Boolean(props?.interpole) && !props?.cale;
            return estime
                ? { pane, radius: 3.5, color, weight: 1.5, fillColor: '#ffffff', fillOpacity: 0.9 }
                : { pane, radius: 3.5, color: '#ffffff', weight: 1, fillColor: color, fillOpacity: 0.95 };
        };

        const loadParcours = (key) => {
            if (parcoursLoadPromise[key]) return parcoursLoadPromise[key];
            const source = PARCOURS_SOURCES[key];
            if (!source) return Promise.resolve();
            parcoursLoadPromise[key] = (async () => {
                const geojson = await loadJsonFile(source.url);
                if (!geojson || !Array.isArray(geojson.features)) {
                    console.warn(`Parcours introuvable : ${source.url}`);
                    return;
                }
                // Une expedition peut se voir adjoindre la trace d'un autre
                // navire, tenue dans son propre fichier : on concatene les
                // points, chacun gardant son navire et sa source.
                for (const jointe of (source.urlsJointes || [])) {
                    const autre = await loadJsonFile(jointe);
                    if (autre && Array.isArray(autre.features)) {
                        geojson.features = geojson.features.concat(autre.features);
                    } else {
                        console.warn(`Parcours joint introuvable : ${jointe}`);
                    }
                }
                const paneName = ensureRoutesPane();
                const tooltipPaneName = ensureParcoursTooltipPane();
                const fallbackColor = expeditionConfigs[key]?.color || '#666';

                // Les LineStrings du fichier sont coupees a l'antimeridien : on ne s'en sert
                // que pour connaitre le nom du navire, et on rebatit les traces depuis les points.
                const shipNamesFromLines = [];
                geojson.features.forEach((feature) => {
                    if (feature?.geometry?.type !== 'LineString') return;
                    const ship = String(feature?.properties?.navire || '').trim();
                    if (ship && !shipNamesFromLines.includes(ship)) shipNamesFromLines.push(ship);
                });
                const defaultShip = shipNamesFromLines.length === 1 ? shipNamesFromLines[0] : 'trajet';

                // Les coques nommement relevees ce jour-la. « Les corvettes »
                // designe la table du batiment amiral ; quand un compagnon tient
                // sa propre table le meme jour, c'est qu'il etait releve a part,
                // et la position des « corvettes » n'est plus que celle du
                // Geographe. Les donnees le disent d'elles-memes : les deux
                // releves viennent de deux tables publiees distinctes.
                const nommeesParDate = new Map();
                geojson.features.forEach((feature) => {
                    if (feature?.geometry?.type !== 'Point') return;
                    const nav = String(feature?.properties?.navire || '').trim();
                    const date = String(feature?.properties?.date || '');
                    if (!nav || !date || source.compagnons?.[nav]) return;
                    if (!nommeesParDate.has(date)) nommeesParDate.set(date, new Set());
                    nommeesParDate.get(date).add(nav);
                });

                // Un libelle collectif se resout en une ou deux coques.
                const coquesPour = (ship, dateIso) => {
                    const regles = source.compagnons?.[ship];
                    if (!Array.isArray(regles) || !regles.length) return [ship];
                    let paire = regles[regles.length - 1].navires;
                    for (const r of regles) {
                        if (!r.until || String(dateIso) < r.until) { paire = r.navires; break; }
                    }
                    const apart = nommeesParDate.get(String(dateIso));
                    const ensemble = paire.filter((c) => !apart || !apart.has(c));
                    return ensemble.length ? ensemble : [paire[0]];
                };

                // Chaque releve sait desormais quelles coques il concerne : une
                // seule, ou deux quand elles naviguaient de conserve.
                const releves = [];
                const grouped = new Map();
                geojson.features.forEach((feature, index) => {
                    if (feature?.geometry?.type !== 'Point') return;
                    const coords = feature.geometry.coordinates;
                    if (!Array.isArray(coords) || !isFiniteNumber(coords[0]) || !isFiniteNumber(coords[1])) return;
                    const brut = String(feature?.properties?.navire || '').trim() || defaultShip;
                    const coques = coquesPour(brut, String(feature?.properties?.date || ''));
                    const releve = { index, coords, props: feature.properties || {}, coques, brut };
                    releves.push(releve);
                    coques.forEach((ship) => {
                        parcoursOrigine[key][ship] = ship;
                        if (!grouped.has(ship)) grouped.set(ship, []);
                        grouped.get(ship).push(releve);
                    });
                });

                grouped.forEach((entries, ship) => {
                    entries.sort((a, b) => {
                        const da = String(a.props?.date || '');
                        const db = String(b.props?.date || '');
                        if (da !== db) return da < db ? -1 : 1;
                        return a.index - b.index;
                    });
                    const latLngs = unwrapLatLngs(entries.map((e) => e.coords));
                    if (latLngs.length < 2) return;

                    // Decoupe la suite chronologique en troncons de couleur distincte.
                    // Chaque troncon reprend le dernier point du precedent pour que la
                    // ligne reste continue a la jonction.
                    const campaigns = Array.isArray(source.campaigns) ? source.campaigns : null;
                    const campaignFor = (dateIso) => {
                        if (!campaigns || campaigns.length < 2) return null;
                        for (const c of campaigns) {
                            if (!c.until || String(dateIso) < c.until) return c;
                        }
                        return campaigns[campaigns.length - 1];
                    };
                    const joursEntre = (a, b) => {
                        const ta = Date.parse(`${a}T00:00:00Z`);
                        const tb = Date.parse(`${b}T00:00:00Z`);
                        if (!Number.isFinite(ta) || !Number.isFinite(tb)) return 0;
                        return Math.round((tb - ta) / 86400000);
                    };

                    // Le compagnon du moment : l'autre coque du meme releve, s'il
                    // y en a une. Il change en cours de route, et le trace doit
                    // changer avec lui puisque c'est lui qui donne la seconde
                    // couleur.
                    const compagnonDe = (entry) => entry.coques.find((c) => c !== ship) || null;
                    const rupture_jours = (source.ruptureJours || {})[ship]
                        ?? PARCOURS_RUPTURE_JOURS;

                    const runs = [];
                    let current = null;
                    let previousDate = null;
                    entries.forEach((entry, i) => {
                        const date = String(entry.props?.date || '');
                        const campaign = campaignFor(date);
                        const compagnon = compagnonDe(entry);
                        // Un long silence ne rompt le trace que si le navire a
                        // reellement bouge : au mouillage, les tables cessent
                        // simplement de repeter les coordonnees.
                        const rupture = previousDate !== null
                            && joursEntre(previousDate, date) > rupture_jours
                            && distanceKm(latLngs[i - 1], latLngs[i]) > TIMELINE_MOUILLAGE_KM;
                        if (!current || rupture || current.campaign !== campaign
                                || current.compagnon !== compagnon) {
                            const previous = current;
                            current = { campaign, compagnon, indices: [] };
                            // Changement de campagne ou de compagnon : on raccorde
                            // pour que la ligne reste continue. Rupture : surtout pas.
                            if (!rupture && previous && previous.indices.length) {
                                current.indices.push(previous.indices[previous.indices.length - 1]);
                            }
                            runs.push(current);
                        }
                        current.indices.push(i);
                        previousDate = date;
                    });

                    if (!parcoursShipLayers[key][ship]) {
                        parcoursShipLayers[key][ship] = L.layerGroup();
                        if (parcoursShipWanted[key][ship] === undefined) {
                            parcoursShipWanted[key][ship] = true;
                        }
                    }
                    const shipLayer = parcoursShipLayers[key][ship];
                    const shipColor = source.colors?.[ship] || fallbackColor;

                    const ordre = Array.isArray(source.shipOrder) ? source.shipOrder : [];
                    runs.forEach((run) => {
                        const color = run.campaign?.color || shipColor;
                        const coords = run.indices.map((i) => latLngs[i]);
                        if (coords.length < 2) return;

                        // De conserve, l'une des deux coques porte le trait plein
                        // et l'autre les tirets. L'ordre de la legende decide, pour
                        // que le choix soit le meme des deux cotes.
                        const second = Boolean(run.compagnon)
                            && ordre.indexOf(ship) > ordre.indexOf(run.compagnon);
                        const line = L.polyline(coords, {
                            pane: paneName,
                            color,
                            // Un trait de conserve est un peu plus epais : deux
                            // couleurs dans un trait fin ne se lisent plus au dezoom.
                            weight: run.compagnon ? 4 : 3,
                            opacity: 0.95,
                            lineJoin: 'round',
                            lineCap: 'round',
                            dashArray: second ? '9 9' : null
                        });
                        line.addTo(shipLayer);
                        // Chaque sommet garde sa date : les crochets de la frise
                        // rejouent ensuite la ligne sur la seule tranche voulue.
                        const pts = run.indices.map((i) => ({
                            latLng: latLngs[i],
                            t: Date.parse(`${String(entries[i].props?.date || '')}T00:00:00Z`)
                        }));
                        const inscrite = { line, ship, pts, fleches: null };
                        parcoursLignes[key].push(inscrite);
                        if (second) {
                            parcoursPaires[key].push({ line, ship, compagnon: run.compagnon });
                        }

                        // Fleches de sens de marche, espacees regulierement a l'ecran
                        // (repeat en pixels : la densite reste lisible a tous les zooms).
                        if (L.polylineDecorator && L.Symbol && L.Symbol.arrowHead) {
                            const fleches = L.polylineDecorator(line, {
                                pane: paneName,
                                patterns: [{
                                    offset: 40,
                                    repeat: 110,
                                    symbol: L.Symbol.arrowHead({
                                        pixelSize: 8,
                                        headAngle: 60,
                                        polygon: false,
                                        pathOptions: {
                                            pane: paneName,
                                            stroke: true,
                                            color,
                                            weight: 2,
                                            opacity: 0.95
                                        }
                                    })
                                }]
                            });
                            inscrite.fleches = fleches;
                            // Les fleches ne se portent pas en double sur un trait
                            // de conserve : celles de la coque en tirets n'
                            // apparaissent que si elle se retrouve seule.
                            if (second) {
                                parcoursPaires[key][parcoursPaires[key].length - 1].fleches = fleches;
                            } else {
                                fleches.addTo(shipLayer);
                            }
                        }
                    });

                    // Serie temporelle du groupe, pour le curseur et l'animation.
                    const serie = [];
                    runs.forEach((run, numeroRun) => {
                        run.indices.forEach((i) => {
                            const iso = String(entries[i].props?.date || '');
                            const t = Date.parse(`${iso}T00:00:00Z`);
                            if (!Number.isFinite(t)) return;
                            if (serie.length && serie[serie.length - 1].i === i) return;
                            serie.push({ i, t, run: numeroRun, latLng: latLngs[i] });
                        });
                    });
                    serie.sort((a, b) => a.t - b.t || a.i - b.i);
                    const origine = parcoursOrigine[key][ship] || ship;
                    const deja = parcoursTimeline[key][origine];
                    if (deja) {
                        // Deux groupes de la meme coque : on concatene en decalant les
                        // numeros de troncon pour ne pas les confondre.
                        const decalage = Math.max(...deja.map((x) => x.run)) + 1;
                        parcoursTimeline[key][origine] = deja
                            .concat(serie.map((x) => ({ ...x, run: x.run + decalage })))
                            .sort((a, b) => a.t - b.t);
                    } else {
                        parcoursTimeline[key][origine] = serie;
                    }

                    // Un marqueur par releve, a la couleur de son troncon.
                    const campaignByIndex = new Map();
                    runs.forEach((run) => {
                        run.indices.forEach((i) => {
                            // Le point de jonction appartient au troncon qui le suit.
                            if (!campaignByIndex.has(i)) campaignByIndex.set(i, run.campaign);
                        });
                    });

                    entries.forEach((entry, i) => {
                        // Un releve partage par deux coques ne donne qu'un point :
                        // c'est la premiere des deux qui le porte.
                        if (entry.coques[0] !== ship) return;
                        const campaign = campaignByIndex.get(i) || null;
                        const color = campaign?.color || shipColor;
                        const marker = L.circleMarker(latLngs[i],
                            styleParcoursPoint(entry.props, color, paneName));
                        marker.__couleur = color;
                        // Le sommet du tracé est un tableau [lat, lon] que le
                        // cercle a recopié : le mode calage déplace les deux.
                        marker.__sommet = latLngs[i];
                        // La fiche se recompose depuis ces propriétés : le mode
                        // calage les met à jour en place.
                        marker.__props = entry.props;
                        // Signale au gestionnaire de popup de ne pas recentrer/zoomer.
                        marker.__isParcoursPoint = true;
                        const date = formatParcoursDate(entry.props?.date);
                        if (date) {
                            marker.bindTooltip(date, {
                                direction: 'top',
                                offset: [0, -4],
                                pane: tooltipPaneName
                            });
                        }
                        // De conserve, la fiche nomme les deux coques.
                        const popupShip = entry.coques.length > 1 ? entry.coques : ship;
                        // Contenu recalcule a chaque ouverture : suit la langue courante.
                        // Un clic sur un point cale aussi le curseur sur sa date.
                        const dateMs = Date.parse(`${String(entry.props?.date || '')}T00:00:00Z`);
                        if (Number.isFinite(dateMs)) {
                            marker.on('click', () => timelineAllerA(dateMs));
                        }
                        marker.bindPopup(() => buildParcoursPopup(marker.__props, popupShip, campaign, key), {
                            // Accorde a la largeur que la feuille de style
                            // donne a la fiche parcours.
                            maxWidth: 460,
                            minWidth: 200,
                            // Deplacement simple pour degager la barre de recherche et les
                            // filtres, sans changer le niveau de zoom.
                            autoPan: true,
                            autoPanPaddingTopLeft: [20, 90],
                            autoPanPaddingBottomRight: [20, 30]
                        });
                        marker.__parcoursGroupe = ship;
                        // Les coques concernees : le point reste visible tant que
                        // l'une d'elles l'est.
                        marker.__coques = entry.coques;
                        marker.__t = Number.isFinite(dateMs) ? dateMs : null;
                        // Un point de contournement partage la date de son
                        // voisin : il ne doit pas lui voler la fiche.
                        marker.__contournement = Boolean(entry.props?.contournement);
                        if (Number.isFinite(dateMs)) {
                            const liste = parcoursMarqueurs[key].get(dateMs) || [];
                            liste.push(marker);
                            parcoursMarqueurs[key].set(dateMs, liste);
                        }
                        parcoursPoints[key].push(marker);
                        marker.addTo(parcoursPointLayers[key]);
                    });
                });

                buildShipControls(key);
            })();
            return parcoursLoadPromise[key];
        };

        // Les cases du panneau, construites d'apres CARTE_CONFIG.lignes : la
        // case des lieux de chaque expedition, et les cases de route, chacune
        // avec la couche de traces qu'elle commande.
        const casesExpedition = {};
        const casesRoute = [];
        CFG.lignes.forEach((l) => {
            if (l.lieux) casesExpedition[l.cle] = document.getElementById(l.lieux.id);
            if (l.route) casesRoute.push({ parcours: l.route.parcours, el: document.getElementById(l.route.id) });
        });
        const routeAffichee = () => casesRoute.some((c) => c.el && c.el.checked);
        // Set to true to re-enable the expedition route controls.
        const ENABLE_ROUTE_TOGGLES = true;

        const normalizeExpeditionKey = (value = '') => {
            const lower = value.toLowerCase();
            if (lower.includes('baudin')) return 'baudin';
            if (lower.includes('entre') || lower.includes("d'entrecasteaux")) return 'entre';
            if (lower.includes('flinders')) return 'flinders';
            return '';
        };

        const ensureExpeditionEnabled = (key) => {
            if (!key) return;
            if (!selectedExpeditions.has(key)) {
                selectedExpeditions.add(key);
                const case_ = casesExpedition[key];
                if (case_) case_.checked = true;
                if (expeditionLayers[key]) map.addLayer(expeditionLayers[key]);
            }
        };

        const setExpeditionVisibility = (key, visible) => {
            const layer = expeditionLayers[key];
            if (!layer) return;
            // Ne pilote que les lieux : la route reste maitresse de son propre affichage,
            // ce qui permet de masquer les marqueurs pour alleger la carte.
            if (visible) {
                map.addLayer(layer);
                selectedExpeditions.add(key);
            } else {
                map.removeLayer(layer);
                selectedExpeditions.delete(key);
            }
            if (searchInput.value.trim()) {
                performSearch(searchInput.value);
            } else {
                searchResults = [];
                updateSearchUI();
            }
        };

        const applyRouteToggleAvailability = () => {
            const controls = casesRoute.map((c) => c.el);
            controls.forEach((input) => {
                if (!input) return;
                input.checked = false;
                input.disabled = !ENABLE_ROUTE_TOGGLES;
                const label = input.closest('.route-toggle');
                if (label) {
                    label.classList.toggle('is-disabled', !ENABLE_ROUTE_TOGGLES);
                    label.setAttribute('aria-disabled', String(!ENABLE_ROUTE_TOGGLES));
                }
            });
            if (!ENABLE_ROUTE_TOGGLES) {
                Object.keys(parcoursWanted).forEach((k) => {
                    parcoursWanted[k] = false;
                    updateParcoursVisibility(k);
                });
            }
        };

        applyRouteToggleAvailability();

        Object.entries(casesExpedition).forEach(([cle, el]) => {
            if (el) el.addEventListener('change', () => setExpeditionVisibility(cle, el.checked));
        });
        // Les deux routes restent exclusives l'une de l'autre. L'affichage des lieux,
        // lui, n'est plus touche : chaque case d'expedition le pilote seule.
        // Afficher une route met l'autre expedition en retrait : sa route est decochee,
        // et ses lieux aussi, pour degager la carte autour du parcours consulte.
        // Une route demande la carte entiere : on efface d'abord tous les
        // marqueurs de lieux, qui la couvriraient. Chaque expedition se
        // rallume ensuite d'une case, si on la veut.
        const masqueTousLesToponymes = () => {
            Object.keys(expeditionConfigs).forEach((exp) => {
                const places = casesExpedition[exp];
                if (places) places.checked = false;
                setExpeditionVisibility(exp, false);
            });
        };

        // Une couche de traces peut etre commandee par plusieurs cases : celle
        // de Baudin et celle de Flinders reglent la meme, chacune n'allumant
        // que les batiments de son volet. `volet` vaut null pour une expedition
        // dont la case commande tout.
        const basculeParcours = async (key, input, volet) => {
            const want = input.checked;
            if (want) {
                masqueTousLesToponymes();
            }
            const volets = voletsDe(key);
            if (volet) {
                // Chaque volet suit sa propre case, y compris celui qu'on ne
                // vient pas de toucher : sans quoi les batiments encore
                // indecis s'allumeraient tout seuls au chargement. Ce qu'on
                // ajoute ensuite a la main tient jusqu'a la prochaine bascule.
                volets.forEach((v) => {
                    const coche = v.route
                        && document.getElementById(v.route)?.checked;
                    (v.navires || []).forEach((n) => {
                        parcoursShipWanted[key][n] = Boolean(coche);
                    });
                });
            }
            // La couche reste tracee tant qu'une des cases de route la demande.
            const cases = volets.map((v) => v.route && document.getElementById(v.route))
                                .filter(Boolean);
            parcoursWanted[key] = cases.length
                ? cases.some((el) => el.checked)
                : want;
            if (parcoursWanted[key]) {
                await loadParcours(key);
            }
            if (volet) {
                // Les cases du volet refletent ce qu'on vient de decider.
                buildShipControls(key);
            }
            updateParcoursVisibility(key);
            majRechercheVisible();
            if (want) {
                // En tâche de fond : le tracé ne l'attend pas.
                chargeJournauxExpedition(key, getCurrentLanguage());
            }
            timelineSynchronise();
            remarquablesMaj();
        };

        // Tant qu'une route est affichée, les lieux sont masqués : la
        // recherche, qui ne trouverait rien à montrer, s'efface avec eux.
        const searchContainer = document.querySelector('.search-container');
        const majRechercheVisible = () => {
            if (searchContainer) searchContainer.classList.toggle('is-hidden', routeAffichee());
            mobileSynchronise();
        };

        const attachParcoursToggle = (key, input) => {
            if (!ENABLE_ROUTE_TOGGLES || !input) return;
            const volet = voletsDe(key).find((v) => v.route === input.id) || null;
            input.addEventListener('change', () => basculeParcours(key, input, volet));
        };

        // ---------------------------------------------------------------
        //  Barre mobile. Ses cases ne tiennent aucun etat propre : chacune
        //  coche celle du panneau qu'elle nomme et declenche son `change`,
        //  puis toutes se relisent sur le panneau, qui a pu en decocher
        //  d'autres (une route efface les lieux).
        // ---------------------------------------------------------------
        const mobileBarre = document.getElementById('mobile-barre');
        const mobilePlay = document.getElementById('mobile-play');
        const mobileDate = document.getElementById('mobile-date');
        const mobileCases = Array.from(mobileBarre.querySelectorAll('input[data-cible]'));
        const mobileMenus = Array.from(mobileBarre.querySelectorAll('.mobile-menu'));

        function mobileSynchronise() {
            mobileCases.forEach((c) => {
                const cible = document.getElementById(c.dataset.cible);
                if (!cible) return;
                c.checked = cible.checked;
                c.disabled = cible.disabled;
            });
            const routeVisible = routeAffichee();
            mobileBarre.classList.toggle('en-haut', routeVisible);
            mobilePlay.hidden = !routeVisible;
            mobileDate.hidden = !routeVisible;
            mobileCarteDeLaRoute();
        }

        // Sur mobile, une route affichée seule amène la carte ancienne de son
        // expédition. Zéro ou plusieurs routes : on rend le fond d'avant, sauf
        // si le visiteur en a choisi un autre entre-temps. On n'agit que lorsque
        // les routes cochées changent, pour respecter ce choix.
        let routesVues = '';
        let carteAuto = null;      // carte posée d'office, ou null
        let carteAvantAuto = null; // celle qu'elle a remplacée, ou null
        function mobileCarteDeLaRoute() {
            const lignes = CFG.lignes.filter((l) => l.route && document.getElementById(l.route.id)?.checked);
            const routes = lignes.map((l) => l.route.id).join(' ');
            if (routes === routesVues) return;
            routesVues = routes;
            if (!ecranMobile.matches) return;

            const nom = lignes.length === 1 && lignes[0].carte ? lignes[0].carte.nom : null;
            const autoEnPlace = carteAuto !== null && ancienneActuelle === carteAuto;
            if (nom && cartesAnciennes[nom]) {
                if (!autoEnPlace) carteAvantAuto = ancienneActuelle;
                carteAuto = nom;
                appliquerFond(fondActuel, nom);
                // Choix de circonstance : la prochaine visite n'en hérite pas.
                try { localStorage.setItem('mapCarteAncienne', carteAvantAuto || ''); } catch (e) {}
            } else {
                carteAuto = null;
                if (autoEnPlace) appliquerFond(fondActuel, carteAvantAuto);
            }
            majCasesCarte();
        }

        mobileCases.forEach((c) => {
            c.addEventListener('change', () => {
                const cible = document.getElementById(c.dataset.cible);
                if (!cible || cible.disabled) return;
                cible.checked = c.checked;
                cible.dispatchEvent(new Event('change'));
                mobileSynchronise();
            });
        });

        const mobileFermeMenus = (sauf) => {
            mobileMenus.forEach((m) => {
                if (m === sauf) return;
                m.querySelector('.mobile-menu-liste').hidden = true;
                m.querySelector('.mobile-menu-btn').setAttribute('aria-expanded', 'false');
            });
        };
        mobileMenus.forEach((m) => {
            const bouton = m.querySelector('.mobile-menu-btn');
            const liste = m.querySelector('.mobile-menu-liste');
            bouton.addEventListener('click', () => {
                mobileFermeMenus(m);
                mobileSynchronise();
                liste.hidden = !liste.hidden;
                bouton.setAttribute('aria-expanded', String(!liste.hidden));
            });
        });
        // Un toucher ailleurs referme le menu ouvert.
        document.addEventListener('pointerdown', (e) => {
            if (!mobileMenus.some((m) => m.contains(e.target))) mobileFermeMenus();
        });
        L.DomEvent.disableClickPropagation(mobileBarre);
        L.DomEvent.disableScrollPropagation(mobileBarre);


        // ---------------------------------------------------------------
        //  Curseur temporel : rejoue la progression des navires
        // ---------------------------------------------------------------
        const JOUR_MS = 86400000;
        const TIMELINE_DUREE_MS = 120000;   // 2 minutes pour une expedition entiere
        // Lettres affichees pour chaque groupe. "les corvettes" designe deux
        // batiments naviguant de conserve : on montre les deux.
        // Chaque batiment garde la couleur de sa route individuelle, quel que soit
        // le libelle sous lequel la table le consigne. L'Esperance n'a pas de route
        // propre : elle partage celle de la Recherche.
        const TIMELINE_COULEURS = {
            'G': '#e8590c',
            'N': '#0b63d1',
            'C': '#7048e8',
            'I': '#c2255c',
            'P': '#2f9e44',
            'Cu': '#0c8599',
            'R': '#238b45',
            'E': '#238b45'
        };

        // Lettre -> table propre du batiment. Quand celle-ci donne une position,
        // elle fait foi : un libelle collectif ne peut pas le placer ailleurs.
        const TIMELINE_SERIE_PROPRE = {
            'G': 'le Géographe',
            'N': 'le Naturaliste',
            'C': 'le Casuarina',
            'I': "l'Investigator",
            'P': 'le Porpoise',
            'Cu': 'le Cumberland'
        };

        const TIMELINE_NAVIRES = {
            'les corvettes': ['G', 'N'],
            'le Géographe': ['G'],
            'le Naturaliste': ['N'],
            'le Casuarina': ['C'],
            "l'Investigator": ['I'],
            'le Porpoise': ['P'],
            'le Cumberland': ['Cu'],
            'la Recherche': ['R', 'E']
        };

        const timelinePanel = document.getElementById('timeline-panel');
        const timelineDateEl = document.getElementById('timeline-date');
        const timelineSlider = document.getElementById('timeline-slider');
        const timelineTicks = document.getElementById('timeline-ticks');
        const timelineMonths = document.getElementById('timeline-months');
        const timelineYears = document.getElementById('timeline-years');
        const timelineCrochets = [
            document.getElementById('timeline-bracket-debut'),
            document.getElementById('timeline-bracket-fin')
        ];
        const timelineHors = [
            document.getElementById('timeline-hors-avant'),
            document.getElementById('timeline-hors-apres')
        ];
        // Periode retenue entre les deux crochets, en millisecondes.
        let timelineTranche = null;
        // On ne laisse pas les crochets se refermer l'un sur l'autre.
        const TIMELINE_TRANCHE_MINI_JOURS = 7;

        const timelinePctDe = (t) => {
            const total = timelineFin - timelineDebut;
            if (!total) return 0;
            return Math.min(100, Math.max(0, ((t - timelineDebut) / total) * 100));
        };

        const timelinePlaceCrochets = () => {
            if (!timelineActive() || !timelineTranche) return;
            const a = timelinePctDe(timelineTranche[0]);
            const b = timelinePctDe(timelineTranche[1]);
            timelineCrochets[0].style.left = `${a}%`;
            timelineCrochets[1].style.left = `${b}%`;
            timelineHors[0].style.left = '0';
            timelineHors[0].style.width = `${a}%`;
            timelineHors[1].style.left = `${b}%`;
            timelineHors[1].style.width = `${100 - b}%`;
        };

        // Les crochets grands ouverts valent « tout le voyage » : on retire alors
        // la fenetre plutot que de la poser aux bornes, pour que rien ne soit
        // recoupe inutilement.
        const timelineAppliqueTranche = () => {
            if (!timelineActive() || !timelineTranche) return;
            const pleine = timelineTranche[0] <= timelineDebut
                && timelineTranche[1] >= timelineFin;
            parcoursFenetre[timelineKey] = pleine ? null : timelineTranche.slice();
            timelinePlaceCrochets();
            updateParcoursVisibility(timelineKey);
            timelineDessineBadges();
        };

        const timelineRouvreCrochets = () => {
            if (!timelineActive()) return;
            timelineTranche = [timelineDebut, timelineFin];
            parcoursFenetre[timelineKey] = null;
            timelinePlaceCrochets();
        };

        const timelineBougeCrochet = (cote, t) => {
            const mini = TIMELINE_TRANCHE_MINI_JOURS * JOUR_MS;
            if (cote === 0) {
                timelineTranche[0] = Math.max(timelineDebut,
                    Math.min(t, timelineTranche[1] - mini));
            } else {
                timelineTranche[1] = Math.min(timelineFin,
                    Math.max(t, timelineTranche[0] + mini));
            }
            timelineAppliqueTranche();
        };

        timelineCrochets.forEach((el, cote) => {
            if (!el) return;
            let prise = false;
            const dateSous = (clientX) => {
                const r = el.parentElement.getBoundingClientRect();
                const f = r.width ? (clientX - r.left) / r.width : 0;
                const t = timelineDebut
                    + Math.min(1, Math.max(0, f)) * (timelineFin - timelineDebut);
                return Math.round(t / JOUR_MS) * JOUR_MS;   // au jour près
            };
            el.addEventListener('pointerdown', (ev) => {
                if (!timelineActive() || !timelineTranche) return;
                prise = true;
                el.classList.add('is-drag');
                try { el.setPointerCapture(ev.pointerId); } catch (e) { /* sans capture */ }
                ev.preventDefault();
            });
            el.addEventListener('pointermove', (ev) => {
                if (!prise || !timelineActive() || !timelineTranche) return;
                timelineBougeCrochet(cote, dateSous(ev.clientX));
            });
            const lache = (ev) => {
                if (!prise) return;
                prise = false;
                el.classList.remove('is-drag');
                try { el.releasePointerCapture(ev.pointerId); } catch (e) { /* deja lache */ }
            };
            el.addEventListener('pointerup', lache);
            el.addEventListener('pointercancel', lache);
            // Double-clic : ce crochet retourne a son extremite.
            el.addEventListener('dblclick', (ev) => {
                ev.preventDefault();
                if (!timelineActive() || !timelineTranche) return;
                timelineBougeCrochet(cote, cote === 0 ? timelineDebut : timelineFin);
            });
            // Au clavier, une semaine par flèche.
            el.addEventListener('keydown', (ev) => {
                const pas = ev.key === 'ArrowLeft' ? -7
                    : ev.key === 'ArrowRight' ? 7 : 0;
                if (!pas || !timelineActive() || !timelineTranche) return;
                ev.preventDefault();
                timelineBougeCrochet(cote, timelineTranche[cote] + pas * JOUR_MS);
            });
        });
        const timelinePlay = document.getElementById('timeline-play');
        const timelineStop = document.getElementById('timeline-stop');
        const timelinePrev = document.getElementById('timeline-prev');
        const timelineNext = document.getElementById('timeline-next');

        const timelineBadges = L.layerGroup();
        let timelineKey = null;          // expedition suivie
        let timelineDebut = null;
        let timelineFin = null;
        let timelineJour = 0;            // position du curseur, en jours depuis le debut
        let timelineAnim = null;         // identifiant d'animation
        let timelineDernierTick = 0;
        let timelineReperes = [];        // dates des releves, tous navires confondus

        const timelineActive = () => timelineKey !== null;

        // La reglette ne couvre que ce qui est a l'ecran : decocher un batiment
        // resserre ses bornes sur ceux qui restent. Sans quoi Flinders seul
        // ferait partir le curseur du depart de Baudin, neuf mois plus tot.
        const timelineBornes = (key) => {
            const balaie = (filtre) => {
                let min = Infinity, max = -Infinity;
                Object.entries(parcoursTimeline[key] || {}).forEach(([origine, serie]) => {
                    if (filtre && parcoursShipWanted[key]?.[origine] === false) return;
                    serie.forEach((p) => {
                        if (p.t < min) min = p.t;
                        if (p.t > max) max = p.t;
                    });
                });
                return Number.isFinite(min) ? { min, max } : null;
            };
            // Toutes les cases decochees : on garde l'etendue entiere plutot que
            // de reduire la reglette a rien.
            return balaie(true) || balaie(false);
        };

        // Position d'un groupe a un instant donne. Interpolation lineaire a
        // l'interieur d'un troncon seulement : au-dela, la position est inconnue.
        const timelinePosition = (serie, t) => {
            if (!serie || serie.length === 0) return null;
            if (t < serie[0].t || t > serie[serie.length - 1].t) return null;
            let lo = 0, hi = serie.length - 1;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (serie[mid].t < t) lo = mid + 1; else hi = mid;
            }
            const apres = serie[lo];
            if (apres.t === t) return apres.latLng;
            const avant = serie[lo - 1];
            if (!avant) return null;
            if (avant.run !== apres.run) {
                // Les tables ne repetent pas les coordonnees d'un navire au mouillage :
                // l'interruption laisse alors le batiment sur place. On la franchit
                // quand les deux releves qui l'encadrent sont proches ; au-dela, le
                // navire a reellement navigue ailleurs et sa position reste inconnue.
                if (distanceKm(avant.latLng, apres.latLng) > TIMELINE_MOUILLAGE_KM) return null;
            }
            const f = (t - avant.t) / (apres.t - avant.t);
            return [
                avant.latLng[0] + (apres.latLng[0] - avant.latLng[0]) * f,
                avant.latLng[1] + (apres.latLng[1] - avant.latLng[1]) * f
            ];
        };

        const timelineCouleur = (key, groupe) =>
            PARCOURS_SOURCES[key]?.colors?.[groupe] || expeditionConfigs[key]?.color || '#333';

        const timelineDessineBadges = () => {
            timelineBadges.clearLayers();
            if (!timelineActive()) return;
            const t = timelineDebut + timelineJour * JOUR_MS;
            const groupes = parcoursTimeline[timelineKey] || {};

            // Batiments dont la table propre donne deja une position a cette date.
            const positionPropre = new Set();
            Object.entries(TIMELINE_SERIE_PROPRE).forEach(([lettre, origine]) => {
                if (timelinePosition(groupes[origine], t)) positionPropre.add(lettre);
            });
            const seriesPropres = new Set(Object.values(TIMELINE_SERIE_PROPRE));

            const source = PARCOURS_SOURCES[timelineKey] || {};
            const iso = new Date(t).toISOString().slice(0, 10);
            const groupePourDate = (origine) => {
                const regles = source.shipSplits?.[origine];
                if (!Array.isArray(regles) || !regles.length) return origine;
                for (const r of regles) {
                    if (!r.until || iso < r.until) return r.key;
                }
                return regles[regles.length - 1].key;
            };

            // On releve d'abord toutes les lettres a poser, puis on les groupe :
            // deux batiments qui font route ensemble occupent le meme point, et
            // deux marqueurs poses la se recouvrent exactement -- on n'en voyait
            // qu'un seul. Groupes, ils s'alignent cote a cote.
            const aPoser = [];
            Object.keys(groupes).forEach((origine) => {
                const groupe = groupePourDate(origine);
                if (parcoursShipWanted[timelineKey]?.[groupe] === false) return;
                const latLng = timelinePosition(groupes[origine], t);
                if (!latLng) return;
                let lettres = TIMELINE_NAVIRES[groupe] || [groupe.slice(0, 1).toUpperCase()];
                // Sur un libelle collectif, on retire les batiments que leur propre
                // table situe ailleurs : sinon le meme navire s'affiche deux fois.
                if (!seriesPropres.has(origine)) {
                    lettres = lettres.filter((l) => !positionPropre.has(l));
                }
                if (!lettres.length) return;
                aPoser.push({ latLng, groupe, lettres });
            });

            // Le voisinage se mesure a l'ecran, non en degres : deux positions
            // distantes d'un mille se confondent au loin et se separent de pres.
            const CHEVAUCHEMENT_PX = 22;
            const amas = [];
            aPoser.forEach((item) => {
                const p = map.latLngToLayerPoint(item.latLng);
                const proche = amas.find((a) => a.p.distanceTo(p) < CHEVAUCHEMENT_PX);
                if (proche) {
                    item.lettres.forEach((l) => {
                        if (!proche.lettres.some((x) => x.l === l)) {
                            proche.lettres.push({ l, groupe: item.groupe });
                        }
                    });
                } else {
                    amas.push({ p, latLng: item.latLng,
                                lettres: item.lettres.map((l) => ({ l, groupe: item.groupe })) });
                }
            });

            amas.forEach((a) => {
                const html = a.lettres.map(({ l, groupe }) => {
                    const couleur = TIMELINE_COULEURS[l]
                        || timelineCouleur(timelineKey, groupe);
                    return `<span class="ship-badge" style="background:${couleur}">${l}</span>`;
                }).join('');
                const n = a.lettres.length;
                L.marker(a.latLng, {
                    pane: ensureParcoursTooltipPane(),
                    interactive: false,
                    keyboard: false,
                    icon: L.divIcon({
                        className: 'ship-badge-wrapper',
                        html: `<div style="display:flex;gap:2px">${html}</div>`,
                        // Juste au-dessous du point du parcours.
                        iconSize: [n * 19, 17],
                        iconAnchor: [n * 19 / 2, -6]
                    })
                }).addTo(timelineBadges);
            });
        };

        const timelineMajDate = () => {
            if (!timelineActive()) return;
            const iso = new Date(timelineDebut + timelineJour * JOUR_MS).toISOString().slice(0, 10);
            timelineDateEl.textContent = formatParcoursDateLong(iso, getCurrentLanguage()) || iso;
            mobileDate.textContent = timelineDateEl.textContent;
        };

        const TIMELINE_INITIALES = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

        const timelineConstruitRegle = () => {
            timelineTicks.textContent = '';
            timelineMonths.textContent = '';
            timelineYears.textContent = '';
            if (!timelineActive()) return;
            const total = timelineFin - timelineDebut;
            const pct = (t) => ((t - timelineDebut) / total) * 100;
            const d = new Date(timelineDebut);

            // Un pas par mois : trait a la bascule, initiale centree dans le mois.
            let moisDebut = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
            const spansParAnnee = new Map();
            while (moisDebut <= timelineFin) {
                const c = new Date(moisDebut);
                const moisFin = Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 1);
                const visibleDebut = Math.max(moisDebut, timelineDebut);
                const visibleFin = Math.min(moisFin, timelineFin);
                if (visibleFin > visibleDebut) {
                    if (moisDebut > timelineDebut) {
                        const tick = document.createElement('div');
                        tick.className = 'timeline-tick'
                            + (c.getUTCMonth() === 0 ? ' is-year' : '');
                        tick.style.left = `${pct(moisDebut)}%`;
                        timelineTicks.appendChild(tick);
                    }
                    const lab = document.createElement('span');
                    lab.className = 'timeline-month';
                    lab.textContent = TIMELINE_INITIALES[c.getUTCMonth()];
                    const centreMois = pct((visibleDebut + visibleFin) / 2);
                    // Les initiales des mois tronques aux extremites sont calees
                    // sur le bord plutot que centrees.
                    if (centreMois < 1.5) {
                        lab.style.left = '0';
                        lab.style.transform = 'none';
                    } else if (centreMois > 98.5) {
                        lab.style.right = '0';
                        lab.style.transform = 'none';
                    } else {
                        lab.style.left = `${centreMois}%`;
                    }
                    timelineMonths.appendChild(lab);

                    const annee = c.getUTCFullYear();
                    const span = spansParAnnee.get(annee) || { min: Infinity, max: -Infinity };
                    span.min = Math.min(span.min, visibleDebut);
                    span.max = Math.max(span.max, visibleFin);
                    spansParAnnee.set(annee, span);
                }
                moisDebut = moisFin;
            }

            // L'annee est centree sur son etendue visible, de janvier a decembre.
            spansParAnnee.forEach((span, annee) => {
                const centre = pct((span.min + span.max) / 2);
                const lab = document.createElement('span');
                lab.className = 'timeline-year';
                lab.textContent = String(annee);
                if (centre < 5) {
                    lab.style.left = '0';
                    lab.style.transform = 'none';
                } else if (centre > 95) {
                    lab.style.right = '0';
                    lab.style.transform = 'none';
                } else {
                    lab.style.left = `${centre}%`;
                }
                timelineYears.appendChild(lab);
            });
        };

        // Rend les points, qu'on efface le temps du defilement. Appelee par le
        // bouton d'arret, par la fin du parcours, et des qu'on reprend la main
        // sur le curseur ou les fleches.
        // Le defilement ne laisse que le trait des routes : les points de toutes
        // les routes affichees et les marqueurs des lieux s'effacent, sans que
        // les cases bougent. L'arret les rend tels qu'on les avait.
        const timelineCacheLesPoints = () => {
            pointsCachesParDefilement = true;
            Object.keys(parcoursLayers).forEach((k) => updateParcoursVisibility(k));
            Object.values(expeditionLayers).forEach((couche) => map.removeLayer(couche));
        };

        const timelineRendLesPoints = () => {
            if (!pointsCachesParDefilement) return;
            pointsCachesParDefilement = false;
            Object.keys(parcoursLayers).forEach((k) => updateParcoursVisibility(k));
            selectedExpeditions.forEach((k) => {
                if (expeditionLayers[k]) map.addLayer(expeditionLayers[k]);
            });
        };

        // Recadrage en cours avant le depart : son rappel, pour que l'arret
        // l'annule.
        let timelineAttenteDepart = null;

        const timelineMajBoutonsLecture = (enCours) => {
            timelinePlay.setAttribute('aria-pressed', String(enCours));
            if (mobilePlay) mobilePlay.setAttribute('aria-pressed', String(enCours));
        };

        const timelineStopAnim = () => {
            if (timelineAnim !== null) {
                cancelAnimationFrame(timelineAnim);
                timelineAnim = null;
            }
            if (timelineAttenteDepart) {
                map.off('moveend', timelineAttenteDepart);
                timelineAttenteDepart = null;
            }
            timelineMajBoutonsLecture(false);
            timelineRendLesPoints();
        };

        const timelineArret = () => {
            timelineStopAnim();
            timelineBadges.clearLayers();      // le stop desactive l'affichage des logos
        };

        const timelineBoucle = (horodatage) => {
            if (!timelineActive()) return;
            const totalJours = Math.round((timelineFin - timelineDebut) / JOUR_MS);
            const dt = timelineDernierTick ? horodatage - timelineDernierTick : 0;
            timelineDernierTick = horodatage;
            timelineJour += (dt / TIMELINE_DUREE_MS) * totalJours;
            if (timelineJour >= totalJours) {
                timelineJour = totalJours;
                timelineSlider.value = String(Math.round(timelineJour));
                timelineMajDate();
                timelineDessineBadges();
                timelineStopAnim();
                return;
            }
            timelineSlider.value = String(Math.round(timelineJour));
            timelineMajDate();
            timelineDessineBadges();
            timelineAnim = requestAnimationFrame(timelineBoucle);
        };

        // Positions des batiments affiches au moment ou le defilement part. Un
        // navire dont la position est inconnue a cette date compte pour son
        // prochain releve : c'est la qu'on le verra apparaitre.
        const timelinePointsDeDepart = (t) => {
            const points = [];
            Object.entries(parcoursTimeline[timelineKey] || {}).forEach(([origine, serie]) => {
                if (parcoursShipWanted[timelineKey]?.[origine] === false) return;
                const ici = timelinePosition(serie, t)
                    || serie.find((p) => p.t >= t)?.latLng;
                if (ici) points.push(ici);
            });
            return points;
        };

        // Etendue de l'Australie, que le recadrage garde toujours a l'ecran.
        const TIMELINE_AUSTRALIE = [[-44, 112], [-10, 154]];

        // Route qui reste a parcourir depuis la date de depart : les
        // traversees de l'Atlantique, a l'aller comme au retour, doivent tenir
        // dans le cadre, pas seulement le port de depart.
        const timelineRouteRestante = (t) => {
            const points = [];
            Object.entries(parcoursTimeline[timelineKey] || {}).forEach(([origine, serie]) => {
                if (parcoursShipWanted[timelineKey]?.[origine] === false) return;
                serie.forEach((p) => { if (p.t >= t) points.push(p.latLng); });
            });
            return points;
        };

        const timelineDemarre = () => {
            if (!timelineActive() || timelineAnim !== null || timelineAttenteDepart) return;
            // Le defilement va parcourir toutes les dates : le repere affiche
            // ne dirait plus ou l'on est.
            remarquablesRaz();
            // La fiche ouverte masquerait le defilement : on la referme.
            map.closePopup();
            const totalJours = Math.round((timelineFin - timelineDebut) / JOUR_MS);
            if (timelineJour >= totalJours) timelineJour = 0;
            timelineDernierTick = 0;
            // La carte se degage : le trait des routes reste, les points s'en
            // vont, et les badges avancent dessus sans rien qui les brouille.
            timelineCacheLesPoints();
            timelineMajBoutonsLecture(true);

            // Un depart hors du cadre -- Brest, Le Havre, Spithead -- se
            // montrerait dans le vide : on recule d'abord jusqu'a le voir, avec
            // l'Australie entiere, et le defilement part une fois la carte posee.
            const depart = timelinePointsDeDepart(timelineDebut + timelineJour * JOUR_MS);
            const cadre = map.getBounds().pad(-0.05);
            if (depart.length && !depart.every((ll) => cadre.contains(ll))) {
                const bornes = L.latLngBounds(TIMELINE_AUSTRALIE);
                depart.forEach((ll) => bornes.extend(ll));
                timelineRouteRestante(timelineDebut + timelineJour * JOUR_MS)
                    .forEach((ll) => bornes.extend(ll));
                timelineAttenteDepart = () => {
                    timelineAttenteDepart = null;
                    timelineAnim = requestAnimationFrame(timelineBoucle);
                };
                map.once('moveend', timelineAttenteDepart);
                map.flyToBounds(bornes, {
                    paddingTopLeft: [20, 70],
                    paddingBottomRight: [20, 50],
                    duration: 1.2
                });
                return;
            }
            timelineAnim = requestAnimationFrame(timelineBoucle);
        };

        // Appelee par le clic sur un point du parcours.
        function timelineAllerA(dateMs) {
            if (!timelineActive() || !Number.isFinite(dateMs)) return;
            remarquablesRaz();
            const jour = Math.round((dateMs - timelineDebut) / JOUR_MS);
            const totalJours = Math.round((timelineFin - timelineDebut) / JOUR_MS);
            timelineJour = Math.min(Math.max(jour, 0), totalJours);
            timelineSlider.value = String(timelineJour);
            timelineMajDate();
            timelineDessineBadges();
            timelineMajBoutonsPas();
        }

        // Dates auxquelles au moins un navire a un releve : ce sont les points
        // de la route sur lesquels les fleches se calent.
        const timelineConstruitReperes = () => {
            const dates = new Set();
            // Comme les bornes, les reperes ne retiennent que les batiments
            // coches : les fleches ne doivent pas s'arreter sur un point absent.
            Object.entries(parcoursTimeline[timelineKey] || {}).forEach(([origine, serie]) => {
                if (parcoursShipWanted[timelineKey]?.[origine] === false) return;
                serie.forEach((p) => dates.add(p.t));
            });
            timelineReperes = Array.from(dates).sort((a, b) => a - b);
        };

        const timelineMajBoutonsPas = () => {
            if (!timelineActive() || !timelineReperes.length) return;
            const t = timelineDebut + timelineJour * JOUR_MS;
            const reperes = timelineReperesDe(timelineNavireOuvert());
            timelinePrev.disabled = !reperes.some((d) => d < t - 1);
            timelineNext.disabled = !reperes.some((d) => d > t + 1);
        };
        // Ouvrir ou fermer une fiche change le batiment que suivent les fleches.
        map.on('popupopen popupclose', () => setTimeout(timelineMajBoutonsPas, 0));

        // Plusieurs batiments peuvent avoir un releve le meme jour : une seule
        // fiche s'ouvre, et c'est celle du navire le plus haut dans cet ordre.
        // Les coques de Baudin d'abord, celles de Flinders ensuite.
        const TIMELINE_ORDRE_FICHE = [
            'le Géographe', 'le Naturaliste', 'le Casuarina',
            "l'Investigator", 'le Porpoise', 'le Cumberland',
            'la Recherche', 'les corvettes'
        ];
        const timelineRangFiche = (m) => {
            const coques = m.__coques || [m.__parcoursGroupe];
            let rang = TIMELINE_ORDRE_FICHE.length;
            coques.forEach((c) => {
                const i = TIMELINE_ORDRE_FICHE.indexOf(c);
                if (i !== -1 && i < rang) rang = i;
            });
            return rang;
        };

        // Le marqueur dont la fiche s'ouvrirait a cette date, ou null. On ecarte
        // les batiments decoches et les points que les crochets ont retires de
        // la carte : deployer la fiche d'un point absent n'aurait pas de sens.
        // `navire` : ne retenir que les points de ce batiment.
        const timelineMarqueurFiche = (t, navire = null) => {
            const liste = parcoursMarqueurs[timelineKey]?.get(t);
            if (!liste || !liste.length) return null;
            const fenetre = parcoursFenetre[timelineKey];
            const montrable = (m) => {
                const coques = m.__coques || [m.__parcoursGroupe];
                if (navire && !coques.includes(navire)) return false;
                if (!coques.some((c) => parcoursShipWanted[timelineKey]?.[c] !== false)) {
                    return false;
                }
                return !fenetre || !Number.isFinite(m.__t)
                    || (m.__t >= fenetre[0] && m.__t <= fenetre[1]);
            };
            // Le releve prime sur le detour qui partage sa date ; a egalite,
            // l'ordre des navires tranche.
            const candidats = liste.filter(montrable).sort((a, b) =>
                (a.__contournement ? 1 : 0) - (b.__contournement ? 1 : 0)
                || timelineRangFiche(a) - timelineRangFiche(b));
            return candidats[0] || null;
        };

        const timelineOuvreFiche = (t, navire = null) => {
            const marqueur = timelineMarqueurFiche(t, navire);
            if (marqueur) marqueur.openPopup();
        };

        // Fiche de parcours ouverte : les fleches suivent son batiment, sans
        // sauter sur un autre qui aurait un releve plus proche. Un point
        // partage par deux coques de conserve garde celle qu'on suivait deja ;
        // a defaut, la premiere dans l'ordre des fiches.
        let timelineNavireSuivi = null;
        const timelineNavireOuvert = () => {
            const m = currentOpenMarker;
            if (!m || !m.__isParcoursPoint || !Number.isFinite(m.__t)) return null;
            if (!(parcoursMarqueurs[timelineKey]?.get(m.__t) || []).includes(m)) return null;
            const coques = m.__coques || [m.__parcoursGroupe];
            if (timelineNavireSuivi && coques.includes(timelineNavireSuivi)) return timelineNavireSuivi;
            const rang = (c) => {
                const i = TIMELINE_ORDRE_FICHE.indexOf(c);
                return i === -1 ? TIMELINE_ORDRE_FICHE.length : i;
            };
            return coques.slice().sort((a, b) => rang(a) - rang(b))[0];
        };

        // Dates ou les fleches peuvent s'arreter : celles du batiment suivi
        // quand une fiche est ouverte, sinon celles de tous.
        const timelineReperesDe = (navire) => (navire
            ? timelineReperes.filter((d) => timelineMarqueurFiche(d, navire))
            : timelineReperes);

        const timelinePas = (sens) => {
            if (!timelineActive() || !timelineReperes.length) return;
            timelineStopAnim();
            const navire = timelineNavireOuvert();
            timelineNavireSuivi = navire;
            const reperes = timelineReperesDe(navire);
            const t = timelineDebut + timelineJour * JOUR_MS;
            let cible;
            if (sens > 0) {
                cible = reperes.find((d) => d > t + 1);
            } else {
                const avant = reperes.filter((d) => d < t - 1);
                cible = avant[avant.length - 1];
            }
            if (cible === undefined) return;
            timelineAllerA(cible);
            // Le pas a pas ouvre la fiche et la laisse ouverte ; seul le
            // defilement automatique les referme.
            timelineOuvreFiche(cible, navire);
        };

        // ---------------------------------------------------------------
        //  L'expedition que la reglette suit. Les deux voyages sont separes de
        //  sept ans : une seule reglette ne peut pas les couvrir tous deux sans
        //  se vider en son milieu. On les affiche donc ensemble sur la carte,
        //  mais le curseur n'en suit qu'un, nomme ici, et que l'on change d'un
        //  clic quand les deux sont a l'ecran.
        // ---------------------------------------------------------------
        const timelineExped = document.getElementById('timeline-exped');
        const timelineExpedNom = document.getElementById('timeline-exped-nom');
        // Case de route -> nom porte par le selecteur. Baudin et Flinders
        // commandent la meme couche : leurs deux noms s'y joignent.
        const TIMELINE_NOMS_ROUTE = Object.fromEntries(
            CFG.lignes.filter((l) => l.route).map((l) => [l.route.id, l.route.nomFrise || l.nom]));
        // Nom de repli, pour une couche dont la case commande tout et qui n'a
        // donc pas de volet nomme.
        const TIMELINE_NOMS_COUCHE = Object.fromEntries(
            CFG.lignes.filter((l) => l.route).map((l) => [l.route.parcours, l.route.nomFrise || l.nom]));

        let timelineChoix = null;

        const timelineCouchesAffichees = () =>
            Object.keys(PARCOURS_SOURCES).filter((k) => parcoursWanted[k]);

        // Le choix tient tant que la couche retenue reste a l'ecran : cocher une
        // seconde expedition ne doit pas deplacer le curseur sous les yeux.
        const timelineExpedRetenue = () => {
            const dispo = timelineCouchesAffichees();
            if (!dispo.length) return null;
            if (!timelineChoix || !dispo.includes(timelineChoix)) timelineChoix = dispo[0];
            return timelineChoix;
        };

        const timelineNomCouche = (key) => {
            const noms = voletsDe(key)
                .map((v) => (v.route && document.getElementById(v.route)?.checked)
                    ? TIMELINE_NOMS_ROUTE[v.route] : null)
                .filter(Boolean);
            // Une expedition dont la case commande tout n'a pas de volet nomme.
            return noms.join(' & ') || TIMELINE_NOMS_COUCHE[key] || key;
        };

        const timelineMajExped = () => {
            if (!timelineActive()) return;
            timelineExpedNom.textContent = timelineNomCouche(timelineKey);
            const choix = timelineCouchesAffichees().length > 1;
            timelineExped.disabled = !choix;
            timelineExped.title = choix
                ? 'Changer l’expédition que suit le curseur'
                : 'Expédition que suit le curseur';
        };

        timelineExped.addEventListener('click', () => {
            const dispo = timelineCouchesAffichees();
            if (dispo.length < 2) return;
            timelineChoix = dispo.find((k) => k !== timelineChoix) || dispo[0];
            map.closePopup();
            timelineSynchronise();
        });

        const timelineSynchronise = () => {
            const key = timelineExpedRetenue();
            if (key === null) {
                timelineArret();
                timelineKey = null;
                calFerme();
                timelinePanel.hidden = true;
                map.removeLayer(timelineBadges);
                return;
            }
            const bornes = timelineBornes(key);
            if (!bornes) return;                 // parcours pas encore charge
            const changement = key !== timelineKey;
            // L'instant ou l'on se trouve, a garder sous les yeux si les bornes
            // bougent : le curseur se compte en jours depuis le debut, et ce
            // debut vient de se deplacer.
            const instant = timelineActive()
                ? timelineDebut + timelineJour * JOUR_MS : null;
            const deplacement = timelineDebut !== bornes.min || timelineFin !== bornes.max;
            timelineKey = key;
            timelineDebut = bornes.min;
            timelineFin = bornes.max;
            const totalJours = Math.round((timelineFin - timelineDebut) / JOUR_MS);
            timelineSlider.max = String(totalJours);
            if (changement) {
                timelineArret();
                // Les bornes ne sont plus les memes : la grille ouverte ment.
                calFerme();
                timelineJour = 0;
                timelineSlider.value = '0';
                timelineConstruitRegle();
                timelineRouvreCrochets();
            } else if (deplacement) {
                // Meme expedition, mais une case de navire a change l'etendue :
                // on reconstruit les graduations et on rattrape le curseur.
                calFerme();
                const jour = Math.round((instant - timelineDebut) / JOUR_MS);
                timelineJour = Math.min(Math.max(jour, 0), totalJours);
                timelineSlider.value = String(timelineJour);
                timelineConstruitRegle();
                if (timelineTranche) {
                    timelineTranche = [
                        Math.max(timelineDebut, Math.min(timelineTranche[0], timelineFin)),
                        Math.min(timelineFin, Math.max(timelineTranche[1], timelineDebut))
                    ];
                } else {
                    timelineRouvreCrochets();
                }
            } else if (!timelineTranche) {
                timelineRouvreCrochets();
            }
            timelineMajExped();
            timelineAppliqueTranche();
            timelineConstruitReperes();
            timelinePanel.hidden = false;
            map.addLayer(timelineBadges);
            timelineMajDate();
            timelineDessineBadges();
            timelineMajBoutonsPas();
        };

        // ---------------------------------------------------------------
        //  Calendrier de saisie : l'icone a droite de la date ouvre une
        //  grille mensuelle. Seuls les jours compris entre le premier et le
        //  dernier releve de l'expedition affichee s'y prennent ; une pastille
        //  signale ceux ou un navire a laisse un point.
        // ---------------------------------------------------------------
        const calBouton = document.getElementById('timeline-cal-btn');
        const calPanneau = document.getElementById('timeline-calendar');
        const calMoisSelect = document.getElementById('cal-mois');
        const calAnneeSelect = document.getElementById('cal-annee');
        const calPrev = document.getElementById('cal-prev');
        const calNext = document.getElementById('cal-next');
        const calDows = document.getElementById('cal-dows');
        const calGrille = document.getElementById('cal-grid');
        // Mois actuellement feuillete, independant de la date retenue.
        let calAnneeVue = null;
        let calMoisVue = null;

        const CAL_JOURS = {
            fr: ['L', 'M', 'M', 'J', 'V', 'S', 'D'],
            en: ['M', 'T', 'W', 'T', 'F', 'S', 'S']
        };
        const CAL_JOURS_LONGS = {
            fr: ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'],
            en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
        };

        // Minuit UTC du jour d'un horodatage : la reglette et les releves se
        // comptent en jours pleins, les comparaisons doivent en faire autant.
        const calJourDe = (ms) => {
            const d = new Date(ms);
            return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
        };
        const calOuvert = () => !calPanneau.hidden;

        const calRemplitAnnees = () => {
            const a1 = new Date(timelineDebut).getUTCFullYear();
            const a2 = new Date(timelineFin).getUTCFullYear();
            calAnneeSelect.textContent = '';
            for (let a = a1; a <= a2; a += 1) {
                const opt = document.createElement('option');
                opt.value = String(a);
                opt.textContent = String(a);
                calAnneeSelect.appendChild(opt);
            }
        };

        const calRemplitMois = (lang) => {
            const noms = parcoursMonthNames[lang] || parcoursMonthNames.en;
            const borneMin = calJourDe(timelineDebut);
            const borneMax = calJourDe(timelineFin);
            calMoisSelect.textContent = '';
            noms.forEach((nom, i) => {
                const opt = document.createElement('option');
                opt.value = String(i);
                opt.textContent = nom;
                // Un mois entierement hors du voyage ne se propose pas.
                const finMois = Date.UTC(calAnneeVue, i + 1, 0);
                const debutMois = Date.UTC(calAnneeVue, i, 1);
                opt.disabled = finMois < borneMin || debutMois > borneMax;
                calMoisSelect.appendChild(opt);
            });
        };

        // Jours ou un navire affiche a un releve, pour la pastille. Un point
        // dont la fiche ne s'ouvrirait pas -- batiment decoche, ou ecarte par
        // les crochets -- ne se signale pas.
        const calJoursAvecReleve = () => {
            const set = new Set();
            timelineReperes.forEach((t) => {
                if (timelineMarqueurFiche(t)) set.add(calJourDe(t));
            });
            return set;
        };

        const calRend = () => {
            if (!timelineActive() || calAnneeVue === null) return;
            const lang = getCurrentLanguage();
            const courts = CAL_JOURS[lang] || CAL_JOURS.en;
            const longs = CAL_JOURS_LONGS[lang] || CAL_JOURS_LONGS.en;
            const borneMin = calJourDe(timelineDebut);
            const borneMax = calJourDe(timelineFin);
            const choisi = calJourDe(timelineDebut + timelineJour * JOUR_MS);
            const releves = calJoursAvecReleve();

            calRemplitMois(lang);
            calMoisSelect.value = String(calMoisVue);
            calAnneeSelect.value = String(calAnneeVue);

            calDows.textContent = '';
            courts.forEach((j, i) => {
                const el = document.createElement('div');
                el.className = 'cal-dow';
                el.textContent = j;
                el.title = longs[i];
                calDows.appendChild(el);
            });

            calGrille.textContent = '';
            const premier = Date.UTC(calAnneeVue, calMoisVue, 1);
            // getUTCDay() compte a partir du dimanche ; la grille part du lundi.
            const decalage = (new Date(premier).getUTCDay() + 6) % 7;
            const nbJours = new Date(Date.UTC(calAnneeVue, calMoisVue + 1, 0)).getUTCDate();
            for (let i = 0; i < decalage; i += 1) {
                const vide = document.createElement('button');
                vide.type = 'button';
                vide.className = 'cal-jour is-vide';
                vide.disabled = true;
                vide.tabIndex = -1;
                calGrille.appendChild(vide);
            }
            for (let j = 1; j <= nbJours; j += 1) {
                const t = Date.UTC(calAnneeVue, calMoisVue, j);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'cal-jour';
                btn.textContent = String(j);
                if (t < borneMin || t > borneMax) {
                    btn.disabled = true;
                } else {
                    if (releves.has(t)) btn.classList.add('a-releve');
                    if (t === choisi) {
                        btn.classList.add('is-choisi');
                        btn.setAttribute('aria-current', 'date');
                    }
                    btn.title = formatParcoursDateLong(
                        new Date(t).toISOString().slice(0, 10), lang) || '';
                    btn.addEventListener('click', () => calChoisit(t));
                }
                calGrille.appendChild(btn);
            }

            // Un mois de recul ou d'avance reste-t-il dans le voyage ?
            calPrev.disabled = Date.UTC(calAnneeVue, calMoisVue, 0) < borneMin;
            calNext.disabled = Date.UTC(calAnneeVue, calMoisVue + 1, 1) > borneMax;
        };

        // La date saisie doit toujours aboutir a une fiche. Si le jour demande
        // ne porte pas de releve ouvrable -- jour de haute mer sans position
        // consignee, ou point d'un batiment decoche --, on se reporte sur le
        // releve le plus proche, avant ou apres, et le curseur l'y suit.
        const calRepereOuvrable = (t) => {
            let meilleur = null;
            let ecart = Infinity;
            timelineReperes.forEach((d) => {
                const e = Math.abs(calJourDe(d) - t);
                // A egalite d'ecart, le repere anterieur l'emporte.
                if (e < ecart && timelineMarqueurFiche(d)) {
                    ecart = e;
                    meilleur = d;
                }
            });
            return meilleur;
        };

        const calChoisit = (t) => {
            calFerme();
            timelineStopAnim();
            const repere = calRepereOuvrable(t);
            if (repere === null) {
                timelineAllerA(t);
                return;
            }
            timelineAllerA(repere);
            timelineOuvreFiche(repere);
        };

        function calFerme() {
            if (!calOuvert()) return;
            calPanneau.hidden = true;
            calBouton.setAttribute('aria-expanded', 'false');
        }

        const calOuvre = () => {
            if (!timelineActive()) return;
            const courant = new Date(calJourDe(timelineDebut + timelineJour * JOUR_MS));
            calAnneeVue = courant.getUTCFullYear();
            calMoisVue = courant.getUTCMonth();
            calRemplitAnnees();
            calRend();
            calPanneau.hidden = false;
            calBouton.setAttribute('aria-expanded', 'true');
        };

        // Feuillete d'un mois, en restant dans l'etendue du voyage.
        const calBouge = (pas) => {
            const t = Date.UTC(calAnneeVue, calMoisVue + pas, 1);
            const d = new Date(t);
            calAnneeVue = d.getUTCFullYear();
            calMoisVue = d.getUTCMonth();
            calRemplitAnnees();
            calRend();
        };

        calBouton.addEventListener('click', () => {
            if (calOuvert()) calFerme(); else calOuvre();
        });
        calPrev.addEventListener('click', () => calBouge(-1));
        calNext.addEventListener('click', () => calBouge(1));
        calMoisSelect.addEventListener('change', () => {
            calMoisVue = Number(calMoisSelect.value);
            calRend();
        });
        calAnneeSelect.addEventListener('change', () => {
            calAnneeVue = Number(calAnneeSelect.value);
            // L'annee changee, le mois affiche peut sortir du voyage : on le
            // ramene alors sur la borne la plus proche.
            const borneMin = calJourDe(timelineDebut);
            const borneMax = calJourDe(timelineFin);
            if (Date.UTC(calAnneeVue, calMoisVue + 1, 0) < borneMin) {
                calMoisVue = new Date(borneMin).getUTCMonth();
            } else if (Date.UTC(calAnneeVue, calMoisVue, 1) > borneMax) {
                calMoisVue = new Date(borneMax).getUTCMonth();
            }
            calRend();
        });
        // Un clic ailleurs ou la touche d'echappement referment la grille.
        document.addEventListener('pointerdown', (e) => {
            if (!calOuvert()) return;
            if (!calPanneau.contains(e.target) && !calBouton.contains(e.target)) calFerme();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && calOuvert()) {
                calFerme();
                calBouton.focus();
            }
        });
        document.addEventListener('languageChanged', () => { if (calOuvert()) calRend(); });

        timelineSlider.addEventListener('input', () => {
            remarquablesRaz();
            timelineStopAnim();
            timelineJour = Number(timelineSlider.value);
            timelineMajDate();
            timelineDessineBadges();
            timelineMajBoutonsPas();
        });
        timelinePlay.addEventListener('click', timelineDemarre);
        // Sur mobile, un seul bouton : lecture, puis pause.
        mobilePlay.addEventListener('click', () => {
            if (timelineAnim !== null || timelineAttenteDepart) timelineStopAnim();
            else timelineDemarre();
        });
        timelineStop.addEventListener('click', timelineArret);
        timelinePrev.addEventListener('click', () => timelinePas(-1));
        timelineNext.addEventListener('click', () => timelinePas(1));
        document.addEventListener('languageChanged', timelineMajDate);
        // Rattache le panneau au cadre de la carte : sans cela il se positionne
        // par rapport a la page et chevauche la barre de navigation.
        // ---------------------------------------------------------------
        //  Dates remarquables : quelques jours qui comptent, par expedition.
        //  Choisir une ligne cale le curseur sur la date et ouvre la fiche du
        //  point correspondant.
        // ---------------------------------------------------------------
        const remarquablesPanel = document.getElementById('remarquables-panel');
        const remarquablesSelect = document.getElementById('remarquables-select');
        // Lettre du fichier -> couche de traces et case de route qui la commande.
        // Baudin et Flinders partagent une couche, mais pas leur case.
        const REMARQUABLES_EXPEDITIONS = CFG.remarquables || {};
        let remarquables = [];

        const remarquablesTexte = (valeur, lang) => {
            if (!valeur) return '';
            if (typeof valeur === 'string') return valeur;
            return valeur[lang] || valeur.fr || valeur.en || '';
        };

        // Ne figurent dans la liste que les expeditions dont la route est cochee.
        const remarquablesRetenues = () => remarquables.filter((r) => {
            const exp = REMARQUABLES_EXPEDITIONS[r.expedition];
            return exp && document.getElementById(exp.route)?.checked;
        });

        // Date courte, en tete de ligne : toutes font la meme largeur, et les
        // libelles se lisent l'un sous l'autre sans decalage.
        const remarquablesDate = (iso) => {
            const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
            return m ? `${m[3]}-${m[2]}-${m[1]}` : String(iso || '');
        };

        const remarquablesInvite = (lang) => {
            const dico = (typeof translations === 'object' && translations)
                ? translations[lang] : null;
            return dico?.['map-remarkable-choose']
                || (lang === 'en' ? 'Choose a notable date…'
                                  : 'Choisir une date remarquable…');
        };

        function remarquablesMaj() {
            if (!remarquablesPanel || !remarquablesSelect) return;
            const lang = getCurrentLanguage();
            const liste = remarquablesRetenues();
            remarquablesPanel.hidden = !liste.length;
            // Le repere deja choisi reste sous les yeux s'il figure encore.
            const choix = remarquablesSelect.value;
            remarquablesSelect.innerHTML = '';
            const vide = document.createElement('option');
            vide.value = '';
            vide.textContent = remarquablesInvite(lang);
            remarquablesSelect.appendChild(vide);
            liste.forEach((r) => {
                const opt = document.createElement('option');
                opt.value = String(r.__id);
                // L'espace insecable tient l'ecart : le navigateur reduirait
                // deux espaces ordinaires a un seul.
                opt.textContent = `${remarquablesDate(r.date)}\u00a0 ${remarquablesTexte(r.libelle, lang)}`;
                remarquablesSelect.appendChild(opt);
            });
            remarquablesSelect.value =
                liste.some((r) => String(r.__id) === choix) ? choix : '';
        }

        // Des que la date change autrement que par la liste -- un point clique,
        // une fleche, le curseur --, le repere affiche ne dit plus ou l'on est :
        // la liste revient a son invite.
        let remarquableEnCours = false;
        function remarquablesRaz() {
            if (remarquableEnCours || !remarquablesSelect) return;
            remarquablesSelect.value = '';
        }

        const remarquableOuvre = async (repere) => {
            const exp = REMARQUABLES_EXPEDITIONS[repere.expedition];
            if (!exp) return;
            const key = exp.couche;
            await loadParcours(key);
            const t = Date.parse(`${String(repere.date)}T00:00:00Z`);
            if (!Number.isFinite(t)) return;
            timelineStopAnim();
            // Un repere hors de la tranche tenue par les crochets ne serait pas
            // trace : on rouvre le voyage entier plutot que de laisser le choix
            // sans effet.
            if (timelineKey === key && timelineTranche
                    && (t < timelineTranche[0] || t > timelineTranche[1])) {
                timelineRouvreCrochets();
                timelineAppliqueTranche();
            }
            const liste = parcoursMarqueurs[key]?.get(t) || [];
            // Deux points peuvent porter le meme jour quand un contournement
            // s'insere : la date remarquable vise le releve, non le detour.
            const duNavire = liste.filter((m) =>
                (m.__coques || [m.__parcoursGroupe]).includes(repere.navire));
            const candidats = duNavire.length ? duNavire : liste;
            const marqueur = candidats.find((m) => !m.__contournement) || candidats[0];
            if (!marqueur) return;
            // Le navire du repere a pu etre decoche dans son volet : son point
            // serait absent de la carte, et la fiche ne s'ouvrirait pas.
            const coques = marqueur.__coques || [marqueur.__parcoursGroupe];
            if (coques.every((c) => parcoursShipWanted[key]?.[c] === false)) {
                parcoursShipWanted[key][repere.navire] = true;
                buildShipControls(key);
                updateParcoursVisibility(key);
            }
            remarquableEnCours = true;
            try {
                timelineAllerA(t);
                map.panTo(marqueur.getLatLng());
                marqueur.openPopup();
            } finally {
                remarquableEnCours = false;
            }
        };

        if (remarquablesSelect) {
            remarquablesSelect.addEventListener('change', () => {
                const repere = remarquables.find(
                    (r) => String(r.__id) === remarquablesSelect.value);
                if (repere) remarquableOuvre(repere);
            });
        }

        loadJsonFile('data/dates_remarquables.json').then((data) => {
            remarquables = (Array.isArray(data) ? data : [])
                .map((r, i) => ({ ...r, __id: i }))
                .sort((a, b) => String(a.date).localeCompare(String(b.date)));
            remarquablesMaj();
        }).catch(() => { /* sans le fichier, le bloc reste ferme */ });

        const timelineConteneur = map.getContainer();
        const panneauxDroite = document.getElementById('panneaux-droite');
        if (timelineConteneur && panneauxDroite
                && panneauxDroite.parentElement !== timelineConteneur) {
            timelineConteneur.appendChild(panneauxDroite);
        }
        // Les panneaux ne doivent pas faire glisser la carte sous eux.
        [timelinePanel, remarquablesPanel].forEach((el) => {
            if (!el) return;
            L.DomEvent.disableClickPropagation(el);
            L.DomEvent.disableScrollPropagation(el);
        });

        casesRoute.forEach((c) => attachParcoursToggle(c.parcours, c.el));

        // ---------------------------------------------------------------
        //  Mode calage : map.html?calage=flinders, servi en local par
        //  scripts/calage_flinders.py. Chaque journée de Flinders estimée
        //  par interpolation se recale d'un clic droit sur le point de midi
        //  que Flinders a gravé sur sa carte générale. Le serveur enregistre
        //  la position, ré-interpole les journées encore estimées, et la
        //  route se redessine sans recharger la page.
        // ---------------------------------------------------------------
        // La couche et la case qui portent la route de l'Investigator, si le
        // site en a une.
        const CALAGE_COUCHE = Object.keys(PARCOURS_SOURCES)
            .find((k) => (PARCOURS_SOURCES[k].shipOrder || []).includes("l'Investigator"));
        const CALAGE_LIGNE = CFG.lignes.find((l) => l.route && l.route.parcours === CALAGE_COUCHE);
        if (CALAGE_LIGNE && new URLSearchParams(location.search).get('calage') === 'flinders') {
            const toggleFlindersParcours = document.getElementById(CALAGE_LIGNE.route.id);
            const panneau = document.createElement('div');
            panneau.className = 'calage-panel';
            panneau.innerHTML = `
                <div class="calage-ligne">
                    <button type="button" class="calage-fleche" data-cal="prec" title="Jour précédent (←)">◀</button>
                    <div class="calage-titre"><span class="calage-date">Chargement…</span>
                        <span class="calage-statut"></span><div class="calage-navire calage-aide"></div></div>
                    <button type="button" class="calage-fleche" data-cal="suiv" title="Jour suivant (→)">▶</button>
                </div>
                <div class="calage-ligne">
                    <button type="button" data-cal="nonCale" title="Prochain jour à caler (N)">Prochain à caler</button>
                    <button type="button" data-cal="sans" title="Pas de point gravé ce jour-là (S)">Sans point sur la carte</button>
                    <button type="button" data-cal="annuler" title="Revenir à la position estimée (U)">Annuler le calage</button>
                    <span class="calage-progres"></span>
                </div>
                <div class="calage-ligne calage-aide">Clic droit sur le point de midi gravé par Flinders pour caler cette journée. ←/→ parcourent tous les points, relevés de la source compris ; N va au prochain estimé.</div>
                <div class="calage-extrait"></div>`;
            document.body.appendChild(panneau);
            L.DomEvent.disableClickPropagation(panneau);
            L.DomEvent.disableScrollPropagation(panneau);
            const el = (sel) => panneau.querySelector(sel);

            let points = [];     // renvoyés par le serveur, dans l'ordre du parcours
            let courant = 0;
            const viseur = L.circleMarker([0, 0], { radius: 11, color: '#e8590c', weight: 2.5,
                fill: false, interactive: false, pane: 'markerPane' });

            const cleDe = (p) => `${p.date}@${p.navire}@${p.rang || 0}`;
            const marqueurDe = (p) => {
                const t = Date.parse(`${p.date}T00:00:00Z`);
                return (parcoursMarqueurs[CALAGE_COUCHE]?.get(t) || [])
                    .filter((m) => !m.__contournement && m.__coques?.[0] === p.navire)[p.rang || 0] || null;
            };

            const texteDuJour = (date) => {
                const lang = getCurrentLanguage();
                const t = journauxTextes[`flinders:${lang}`]?.[date]?.journal_flinders
                    || journauxTextes['flinders:en']?.[date]?.journal_flinders || '';
                return String(t).trim();
            };

            const affiche = (recentrer = true) => {
                const p = points[courant];
                if (!p) return;
                const etat = p.cale ? ['cale', p.releve ? 'calé (source corrigée)' : 'calé']
                    : p.sans_point_carte ? ['sans', 'sans point gravé']
                    : p.releve ? ['rel', p.mouillage ? 'source (mouillage)' : 'source']
                    : ['est', p.mouillage ? 'estimé (mouillage)' : 'estimé'];
                el('.calage-date').textContent = formatParcoursDateLong(p.date, getCurrentLanguage()) || p.date;
                const statut = el('.calage-statut');
                statut.className = 'calage-statut ' + etat[0];
                statut.textContent = etat[1];
                el('.calage-navire').textContent = `${p.navire} — ${courant + 1} / ${points.length}`;
                const cales = points.filter((x) => x.cale).length;
                const sans = points.filter((x) => x.sans_point_carte && !x.cale).length;
                const reste = points.filter((x) => x.estime && !x.sans_point_carte).length;
                el('.calage-progres').textContent = `calés ${cales} · sans point ${sans} · estimés à caler ${reste}`;
                el('.calage-extrait').textContent = texteDuJour(p.date) || '(pas de texte pour ce jour)';
                const ll = L.latLng(p.lat, p.lon);
                viseur.setLatLng(ll).addTo(map);
                if (recentrer) {
                    const z = Math.max(map.getZoom(), 8);
                    if (map.getZoom() < 8 || !map.getBounds().pad(-0.2).contains(ll)) map.setView(ll, z);
                }
                try { sessionStorage.setItem('calageFlinders', cleDe(p)); } catch (e) {}
            };

            // Met la carte à jour d'après la réponse du serveur, sans recharger.
            const applique = (nouveaux) => {
                let manquants = 0;
                nouveaux.forEach((p) => {
                    const m = marqueurDe(p);
                    if (!m) { manquants++; return; }
                    m.setLatLng([p.lat, p.lon]);
                    // Le tracé est retracé depuis ces sommets par
                    // updateParcoursVisibility, un peu plus bas.
                    if (m.__sommet) { m.__sommet[0] = p.lat; m.__sommet[1] = p.lon; }
                    Object.keys(m.__props).forEach((k) => delete m.__props[k]);
                    Object.assign(m.__props, p.props);
                    const { pane, ...style } = styleParcoursPoint(p.props, m.__couleur, null);
                    m.setStyle(style);
                });
                points = nouveaux;
                updateParcoursVisibility(CALAGE_COUCHE);
                if (manquants) {
                    el('.calage-aide').innerHTML = `<span class="calage-erreur">${manquants} point(s) introuvable(s) sur la carte : recharger la page.</span>`;
                }
            };

            const envoie = async (corps) => {
                const r = await fetch('/api/calage', { method: 'POST',
                    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
                const res = await r.json();
                if (!r.ok) throw new Error(res.erreur || r.status);
                const cle = points[courant] && cleDe(points[courant]);
                applique(res.points);
                const i = points.findIndex((x) => cleDe(x) === cle);
                if (i >= 0) courant = i;
            };

            const prochainACaler = (depuis) => {
                for (let k = 1; k <= points.length; k++) {
                    const i = (depuis + k) % points.length;
                    if (points[i].estime && !points[i].sans_point_carte) return i;
                }
                return depuis;
            };

            const agit = async (quoi, extra = {}) => {
                const p = points[courant];
                if (!p) return;
                try {
                    await envoie({ action: quoi, date: p.date, navire: p.navire, rang: p.rang || 0, ...extra });
                    if (quoi === 'caler' || (quoi === 'sans' && points[courant]?.sans_point_carte)) {
                        courant = prochainACaler(courant);
                    }
                    affiche();
                } catch (e) {
                    el('.calage-aide').innerHTML = `<span class="calage-erreur">Échec : ${escapeHtmlText(e.message)}</span>`;
                }
            };

            map.on('contextmenu', (e) => agit('caler', { lat: e.latlng.lat, lon: e.latlng.lng }));
            panneau.addEventListener('click', (e) => {
                const b = e.target.closest('[data-cal]');
                if (!b) return;
                const quoi = b.dataset.cal;
                if (quoi === 'prec') { courant = Math.max(0, courant - 1); affiche(); }
                else if (quoi === 'suiv') { courant = Math.min(points.length - 1, courant + 1); affiche(); }
                else if (quoi === 'nonCale') { courant = prochainACaler(courant); affiche(); }
                else if (quoi === 'sans') agit('sans_point');
                else if (quoi === 'annuler') agit('annuler');
            });
            document.addEventListener('keydown', (e) => {
                if (e.target.closest('input, textarea, select')) return;
                if (e.key === 'ArrowLeft') { courant = Math.max(0, courant - 1); affiche(); }
                else if (e.key === 'ArrowRight') { courant = Math.min(points.length - 1, courant + 1); affiche(); }
                else if (e.key === 'n' || e.key === 'N') { courant = prochainACaler(courant); affiche(); }
                else if (e.key === 's' || e.key === 'S') agit('sans_point');
                else if (e.key === 'u' || e.key === 'U') agit('annuler');
                else return;
                e.preventDefault();
            });

            (async () => {
                try {
                    const r = await fetch('/api/calage');
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    points = (await r.json()).points;
                } catch (e) {
                    el('.calage-date').innerHTML = '<span class="calage-erreur">Serveur de calage absent</span>';
                    el('.calage-extrait').textContent = 'Lancer : python3 scripts/calage_flinders.py serveur';
                    return;
                }
                // La route de Flinders et sa carte, sans les lieux qui la couvriraient.
                if (!toggleFlindersParcours.checked) toggleFlindersParcours.click();
                const carte = CALAGE_LIGNE.carte && document.getElementById(CALAGE_LIGNE.carte.id);
                if (carte && !carte.checked) carte.click();
                await loadParcours(CALAGE_COUCHE);
                await Promise.all([chargeJournaux('flinders', 'en'), chargeJournaux('flinders', 'fr')]);
                // Un clic sur un point de la route amène le panneau sur sa journée.
                points.forEach((p) => {
                    const m = marqueurDe(p);
                    if (!m || m.__calageClic) return;
                    m.__calageClic = true;
                    m.on('click', () => {
                        const i = points.findIndex((x) => marqueurDe(x) === m);
                        if (i >= 0) { courant = i; affiche(false); }
                    });
                });
                let repris = null;
                try { repris = sessionStorage.getItem('calageFlinders'); } catch (e) {}
                const i = points.findIndex((x) => cleDe(x) === repris
                    || `${x.date}@${x.navire}` === repris);
                courant = i >= 0 ? i : prochainACaler(-1);
                affiche();
                // L'affichage de la route recadre la carte un instant plus
                // tard : on revient ensuite sur la journée courante.
                setTimeout(() => affiche(), 1500);
            })();
        }

        // Les noms de navires suivent la langue du site.
        document.addEventListener('languageChanged', () => {
            remarquablesMaj();
            Object.keys(parcoursWanted).forEach((key) => {
                if (parcoursWanted[key]) chargeJournauxExpedition(key, getCurrentLanguage());
            });
            Object.keys(parcoursShipLayers).forEach((key) => {
                if (Object.keys(parcoursShipLayers[key] || {}).length) {
                    buildShipControls(key);
                }
            });
        });

        const sessionStorageSafe = (() => {
            try {
                return window.sessionStorage;
            } catch (err) {
                return null;
            }
        })();


        const addPlacesToMap = (places) => {
            const bounds = L.latLngBounds();

            places.forEach(place => {
                const coordinates = extractCoordinates(place);
                if (!coordinates) {
                    return;
                }

                const [lat, lon] = coordinates;
                const expKey = place.expeditionKey || normalizeExpeditionKey(place.expedition) || Object.keys(expeditionConfigs)[0];
                const cfg = expeditionConfigs[expKey];
                const layer = expeditionLayers[expKey] || map;
                const markerColor = cfg?.color || '#0056b3';

                // Custom pin icon matching previous style (teardrop with inner white dot)
                const marker = L.marker([lat, lon], { icon: createPinIcon(markerColor) }).addTo(layer);

                marker.place = place;
                marker.expeditionKey = expKey;
                allMarkers.push(marker);
                marker.on('click', () => trackPopupPageView(marker));
                const normalizedCode = normalizeMarkerCode(place.code || '');
                if (normalizedCode) {
                    markersByCode.set(normalizedCode.toLowerCase(), marker);
                }

                bounds.extend([lat, lon]);

                if (!disableMarkerTooltips) {
                    marker.bindTooltip('', {
                        direction: 'top',
                        offset: [0, -10],
                        opacity: 0.95,
                        sticky: true
                    });

                    const refreshTooltip = () => {
                        const currentLang = localStorage.getItem('language') || 'en';
                        const tooltipName = nameForTooltip(place, currentLang);
                        if (!tooltipName) {
                            marker.closeTooltip();
                            return;
                        }
                        marker.setTooltipContent(tooltipName);
                    };

                    marker.on('mouseover', () => {
                        refreshTooltip();
                        if (marker.getTooltip()) {
                            marker.openTooltip();
                        }
                    });
                    marker.on('mouseout', () => marker.closeTooltip());
                }

                // Pas de prechargement : les 339 photos de fiche (374 Ko en moyenne)
                // etaient toutes demandees des l'ouverture de la carte, ce qui laissait
                // l'onglet en chargement plusieurs minutes. Les images sont desormais
                // recuperees a l'ouverture de la fiche, ou le balisage est construit.

                marker.bindPopup(() => {
                    const currentLang = localStorage.getItem('language') || 'en';
                    const trans = translations[currentLang];
                    const safeAlt = escapeHtml(place.frenchName || '');
                    const aliasLabel = trans['popup-alias-name'] || 'Alias :';

                    // Les noms de Flinders sont anglais : les annoncer comme
                    // « Nom francais » serait faux. Chaque expedition peut donc
                    // nommer son propre libelle.
                    const cleNom = expeditionConfigs[place.expeditionKey]?.libelleNom
                        || 'popup-french-name';
                    const libelleNom = trans[cleNom] || trans['popup-french-name'];
                    let textHtml = `<p><strong>${libelleNom}</strong> ${highlightMatches(place.frenchName || '')}</p>`;
                    if (place.variantName && place.variantName.trim() !== "") {
                        textHtml += `<p class="popup-alias-p"><strong>${aliasLabel}</strong> ${highlightMatches(place.variantName)}</p>`;
                    }
                    textHtml += `<p class="popup-ause-name-p"><strong>${trans['popup-ause-name']}</strong> ${highlightMatches(place.ausEName || '')}</p>`;

                    const indigenousName = place.indigenousName?.trim();
                    const traditionalCountry = (currentLang === 'fr' && place.indigenousLanguage_fr?.trim())
                        || place.indigenousLanguage?.trim();
                    if (indigenousName) {
                        textHtml += `<p class="popup-indigenous-p"><strong>${trans['popup-indigenous-name']}</strong> ${escapeHtml(indigenousName)}</p>`;
                    }
                    if (traditionalCountry) {
                        textHtml += `<p class="popup-indigenous-p"><strong>${trans['popup-traditional-country']}</strong> ${escapeHtml(traditionalCountry)}</p>`;
                    }

                    const coordinatesText = formatCoordinates(lat, lon, place.code, trans);
                    textHtml += `<p><strong>${trans['popup-coordinates']}</strong> ${coordinatesText}</p>`;

                    const detailsUrl = (currentLang === 'fr') ? place.detailsLink : (place.detailsLink_en || place.detailsLink);
                    const linkSegments = [];

                    if (place.mapUrl && place.mapUrl.trim() !== "") {
                        const mapTitle = (currentLang === 'fr' && place.mapTitle_fr) ? place.mapTitle_fr : place.mapTitle_en;
                        const safeMapTitle = mapTitle && mapTitle.trim() !== '' ? escapeHtml(mapTitle) : safeAlt;
                        const localCartePath = cheminTelecharg(place.code, 'Carte');
                        if (localCartePath) {
                            const safeRemoteMapUrl = escapeHtml(place.mapUrl);
                            // Le lien porte les deux adresses : la copie
                            // locale, servie d'abord, et l'original distant.
                            // Une sonde <img style="display:none"> verifiait
                            // autrefois la presence de la copie -- mais un
                            // navigateur telecharge une image cachee comme
                            // une autre, et ces cartes pesent jusqu'a 18 Mo.
                            // Ouvrir la fiche les tirait toutes, sans que
                            // personne les regarde. La visionneuse se charge
                            // desormais du repli, au clic et sans surcout.
                            linkSegments.push(`<a href="#" class="popup-map-link" data-map-url="${localCartePath}" data-map-url-remote="${safeRemoteMapUrl}" data-map-title="${safeMapTitle}">${trans['popup-map-link']}</a>`);
                        } else {
                            const safeMapUrl = escapeHtml(place.mapUrl);
                            linkSegments.push(`<a href="#" class="popup-map-link" data-map-url="${safeMapUrl}" data-map-title="${safeMapTitle}">${trans['popup-map-link']}</a>`);
                        }
                    }

                    if (detailsUrl && detailsUrl.trim() !== '' && detailsUrl.trim() !== '#') {
                        const resolvedDetailsHref = resolveDetailsUrl(detailsUrl);
                        if (resolvedDetailsHref) {
                            const frLabelRaw = (place.frenchName || '').trim();
                            const enLabelRaw = (place.ausEName || '').trim();
                            if (!placeNamesByUrl[resolvedDetailsHref]) {
                                placeNamesByUrl[resolvedDetailsHref] = {
                                    fr: frLabelRaw,
                                    en: enLabelRaw
                                };
                            }
                            const detailsTitle = currentLang === 'fr'
                                ? (frLabelRaw || enLabelRaw)
                                : (enLabelRaw || frLabelRaw);
                            linkSegments.push(`<a href="${escapeHtml(resolvedDetailsHref)}" class="popup-details-link" data-details-url="${escapeHtml(resolvedDetailsHref)}" data-details-title="${escapeHtml(detailsTitle)}">${trans['popup-details-link']}</a>`);
                        }
                    }

                    if (linkSegments.length) {
                        textHtml += `<p class="popup-link-row">${linkSegments.join('<span class="popup-link-separator">|</span>')}</p>`;
                    }

                    const fullWidthBlocks = [];

                    const wikiLang = currentLang === 'fr' ? 'fr' : 'en';
                    const characteristicField = (currentLang === 'fr') ? 'characteristic_fr' : 'characteristic';
                    const characteristicText = place[characteristicField];
                    if (characteristicText && characteristicText.trim() !== "") {
                        const enrichedCharacteristic = enhanceWikiText(
                            characteristicText,
                            wikiLang,
                            popupItalicTerms(place, characteristicField)
                        );
                        const highlightedCharacteristic = highlightHtml(enrichedCharacteristic);
                        fullWidthBlocks.push(`<p class="popup-characteristic-p"><strong>${trans['popup-characteristic-label']}</strong> ${highlightedCharacteristic}</p>`);
                    }

                    const historyField = (currentLang === 'fr') ? 'history_fr' : 'history';
                    const historyText = place[historyField];
                    if (historyText && historyText.trim() !== "") {
                        const enrichedHistory = enhanceWikiText(
                            historyText,
                            wikiLang,
                            popupItalicTerms(place, historyField)
                        );
                        const highlightedHistory = highlightHtml(enrichedHistory);
                        fullWidthBlocks.push(`<p><strong>${trans['popup-history-label']}</strong> ${highlightedHistory}</p>`);
                    }

                    const wikiLink = (currentLang === 'fr') ? place.wiki_fr : place.wiki_en;
                    if (estLienWikiExploitable(wikiLink)) {
                        let linkText = wikiLink.trim().substring(wikiLink.trim().lastIndexOf('/') + 1);
                        linkText = decodeURIComponent(linkText).replace(/_/g, ' ');
                        const wikiMarkup = createWikiLinkMarkup(wikiLink.trim(), linkText, wikiLang);
                        fullWidthBlocks.push(`<p><strong>${trans['popup-wiki-label']}</strong> ${wikiMarkup}</p>`);
                    }

                    if (place.other_link && place.other_link.trim() !== "") {
                        const otherSourceLabel = trans['popup-othersource-label'];
                        fullWidthBlocks.push(`<p class="popup-other-source"><a class="popup-other-source-link" href="${place.other_link}" target="_blank" rel="noopener noreferrer"><strong>${otherSourceLabel}</strong></a></p>`);
                    }

                    if (place.imgUrl && place.imgUrl.trim() !== "") {
                        const distante = place.imgUrl.trim();
                        const sourceLocale = imgSources[`${place.code}_Img`];
                        // Une copie suivie dont l'URL a changé est périmée :
                        // l'image distante devient prioritaire jusqu'au prochain
                        // passage du téléchargeur. Les copies historiques, sans
                        // manifeste, gardent le comportement antérieur.
                        const localImgPath = (!sourceLocale || sourceLocale === distante)
                            ? cheminTelecharg(place.code, 'Img')
                            : null;
                        // Chaque image tente d'abord la copie locale, puis une
                        // vignette Wikimedia, et l'original en dernier.
                        const chaine = (...urls) => escapeHtml(
                            urls.filter((u, i) => u && urls.indexOf(u) === i).join('|'));
                        const vignetteGrande = vignetteWikimedia(distante, 1280);
                        const imgSrc = localImgPath || escapeHtml(vignetteGrande || distante);
                        const secoursGrand = localImgPath
                            ? chaine(vignetteGrande, distante)
                            : chaine(vignetteGrande ? distante : null);
                        const surErreur = ` onerror="imageSecours(this);var b=this.closest('button');if(b){b.dataset.img=this.src;b.dataset.secours=this.dataset.secours;}"`;
                        const imgOnerror = ` data-secours="${secoursGrand}"${surErreur}`;
                        // La vignette du telephone n'a que faire de cinq mille
                        // pixels : elle prend la miniature, quand elle existe.
                        // Une image deja petite n'a pas de miniature : la
                        // copie locale entiere la remplace alors.
                        const miniSrc = localImgPath
                            ? localImgPath.replace(/\.jpg$/i, '_min.jpg') : null;
                        const vignettePetite = vignetteWikimedia(distante, 330);
                        const thumbSrc = miniSrc || escapeHtml(vignettePetite || distante);
                        const thumbOnerror = ` data-secours="${miniSrc
                            ? chaine(localImgPath, vignettePetite, distante)
                            : chaine(vignettePetite ? distante : null)}" onerror="imageSecours(this);"`;
                        const mobileThumbHtml = `
                                <button type="button" class="popup-image-button popup-image-thumb" data-img="${imgSrc}" data-secours="${secoursGrand}" data-alt="${safeAlt}" aria-label="${trans['popup-image-expand-label']}">
                                    <img src="${thumbSrc}" alt="${safeAlt}" loading="lazy"${thumbOnerror}>
                                </button>`;

                        textHtml = `${mobileThumbHtml}${textHtml}`;

                        // Les images libres demandent leur attribution : la
                        // fiche la porte sous l'image, en petits caracteres.
                        const credit = ((currentLang === 'fr'
                            ? place.imgCredit_fr
                            : place.imgCredit) || place.imgCredit || place.imgCredit_fr || '').trim();
                        // Les crédits peuvent entourer le titre d'un ouvrage de
                        // simples astérisques. Le texte est d'abord échappé, puis
                        // cette seule mise en forme sûre est appliquée.
                        const creditMarkup = escapeHtml(credit)
                            .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
                        const creditHtml = credit
                            ? `<p class="popup-image-credit">${place.imgSource
                                ? `<a href="${escapeHtml(place.imgSource)}" target="_blank" rel="noopener noreferrer">${creditMarkup}</a>`
                                : creditMarkup}</p>`
                            : '';

                        const imageHtml = `
                                <div class="popup-image-wrapper">
                                    <button type="button" class="popup-image-button" data-img="${imgSrc}" data-secours="${secoursGrand}" data-alt="${safeAlt}" aria-label="${trans['popup-image-expand-label']}">
                                        <img src="${imgSrc}" alt="${safeAlt}" class="popup-image" loading="lazy"${imgOnerror}>
                                    </button>
                                    ${creditHtml}
                                </div>`;

                        return fixTypoInHtml(`<div class="popup-layout">
                                    <div class="popup-text-container">${textHtml}${fullWidthBlocks.join('')}</div>
                                    ${imageHtml}
                                </div>`);
                    }

                    return fixTypoInHtml(`<div class="popup-text-container">${textHtml}${fullWidthBlocks.join('')}</div>`);
                }, { maxWidth: 700, autoPan: false }); // voir ouvreFicheEnPlace
            });
        };

        // ---------------------------------------------------------------
        //  Toucher au doigt. Un point de route fait 8 px de large et une
        //  épingle 25, quand un doigt en demande une quarantaine. Agrandir
        //  chaque point les ferait se recouvrir, et le dernier dessiné
        //  répondrait à la place du bon : un toucher tombé à côté ouvre
        //  plutôt la fiche du point le plus proche. La souris n'est pas
        //  concernée.
        // ---------------------------------------------------------------
        const MARGE_TACTILE = 18;       // px acceptés autour du dessin d'un point
        const GLISSE_TACTILE = 10;      // px en deçà desquels le doigt n'a pas glissé
        const GLISSE_SOURIS = L.Draggable.prototype.options.clickTolerance;
        let auDoigt = false;

        map.getContainer().addEventListener('pointerdown', (e) => {
            auDoigt = e.pointerType === 'touch';
            // Leaflet prend tout écart de 3 px pour un déplacement de la carte
            // et annule le clic : un doigt bouge toujours un peu plus.
            const glissement = map.dragging._draggable;
            if (glissement) {
                glissement.options.clickTolerance = auDoigt ? GLISSE_TACTILE : GLISSE_SOURIS;
            }
        }, true);

        // Distance, en pixels, du doigt au bord du point dessiné.
        const ecartAuPoint = (marker, doigt) => {
            const p = map.latLngToContainerPoint(marker.getLatLng());
            if (marker.__isParcoursPoint) {
                return Math.max(0, doigt.distanceTo(p) - marker.getRadius());
            }
            const { iconSize, iconAnchor } = marker.options.icon.options;
            const gauche = p.x - iconAnchor[0];
            const haut = p.y - iconAnchor[1];
            return Math.hypot(
                Math.max(gauche - doigt.x, 0, doigt.x - gauche - iconSize[0]),
                Math.max(haut - doigt.y, 0, doigt.y - haut - iconSize[1])
            );
        };

        // La carte ne reçoit que les touchers qui n'ont atteint aucun point.
        map.on('click', (e) => {
            if (!auDoigt || e.originalEvent.target.closest('.leaflet-control')) return;
            const doigt = map.mouseEventToContainerPoint(e.originalEvent);
            let choisi = null;
            let ecart = MARGE_TACTILE;
            [...allMarkers, ...Object.values(parcoursPoints).flat()].forEach((marker) => {
                if (!map.hasLayer(marker)) return;
                const d = ecartAuPoint(marker, doigt);
                // À égalité, le dernier : c'est celui dessiné par-dessus.
                if (d <= ecart) {
                    choisi = marker;
                    ecart = d;
                }
            });
            if (choisi) {
                choisi.fire('click', { latlng: choisi.getLatLng(), originalEvent: e.originalEvent });
            }
        });

        const loadExpedition = async (cfg) => {
            const normalize = (places) => places.filter(cfg.filtre || (() => true)).map((p) => {
                const repaired = repairPlaceEncoding(p);
                return {
                    ...repaired,
                    expeditionKey: normalizeExpeditionKey(repaired.expedition || cfg.label) || cfg.key
                };
            });

            // Try standard fetch (works when served via http/https)
            try {
                const response = await fetch(cfg.dataUrl, { cache: 'no-cache' });
                if (response.ok) {
                    const places = await response.json();
                    return normalize(places);
                }
            } catch (err) {
                // silent
            }

            // Fallback for file:// access using dynamic import of JSON
            try {
                const module = await import(`${cfg.dataUrl}`, { assert: { type: 'json' } });
                const data = module.default || module;
                return normalize(data);
            } catch (err) {
                return [];
            }
        };

        (async () => {
            try {
                // La table d'alias des planches, avant toute fiche.
                await Promise.all([chargeImgAlias(), chargeImgSources(), chargeImgAvif()]);
                popupItalicsByCode = await loadJsonFile('data/popup_italics.json') || Object.create(null);
                // Toutes les expeditions declarees, dans l'ordre du registre.
                const lots = [];
                for (const cfg of Object.values(expeditionConfigs)) {
                    lots.push(await loadExpedition(cfg));
                }
                allPlaces = lots.flat();
                allPlaces.forEach(place => computeRichness(place));
                allMarkers = [];
                markersByCode = new Map();
                addPlacesToMap(allPlaces);
                (() => {
                    if (!sessionStorageSafe) {
                        map.setView(defaultCenter, defaultZoom);
                        return;
                    }
                    try {
                        const raw = sessionStorageSafe.getItem('map-view-restore');
                        if (!raw) {
                            map.setView(defaultCenter, defaultZoom);
                            return;
                        }
                        sessionStorageSafe.removeItem('map-view-restore');
                        const parsed = JSON.parse(raw);
                        const lat = parsed?.lat;
                        const lng = parsed?.lng;
                        const zoom = parsed?.zoom;
                        if (isFiniteNumber(lat) && isFiniteNumber(lng) && isFiniteNumber(zoom)) {
                            map.setView([lat, lng], zoom);
                        } else {
                            map.setView(defaultCenter, defaultZoom);
                        }
                    } catch (err) {
                        map.setView(defaultCenter, defaultZoom);
                    }
                })();
                window.addEventListener('resize', () => {
                    const newZoom = getDefaultZoom();
                    if (Math.abs(map.getZoom() - defaultZoom) < 0.5) {
                        map.setView(defaultCenter, newZoom, { animate: false });
                    }
                });

                updateSearchTranslations();
                handleHashNavigation();
                tryOpenPendingHash();
                window.addEventListener('hashchange', handleHashNavigation);
            } catch (error) {
                console.error('Failed to load expedition data:', error);
            }
        })();
})();

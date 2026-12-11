/**
 * src/lib/calendrierBanques.js
 * ----------------------------------------------------------------------------
 * Calendrier des décisions de taux de la BCE et de la Fed (widget de la page
 * News, WidgetBceFed.jsx).
 *
 * Une date = le jour où la décision est annoncée :
 *   - BCE : 2e jour de la réunion (un jeudi), 14 h 15 heure de Francfort ;
 *   - Fed : 2e jour de la réunion (un mercredi), 14 h heure de New York
 *     (20 h en Belgique).
 *
 * ⚠️ À compléter chaque année (vers novembre-décembre), à partir des sources
 * officielles :
 *   - BCE : ecb.europa.eu → Press → Calendars → Meetings of the Governing Council
 *     (ne garder que les réunions « monetary policy ») ;
 *   - Fed : federalreserve.gov → Monetary Policy → FOMC meeting calendars.
 * Quand les dates d'une banque sont épuisées, le widget l'affiche (« dates à
 * ajouter ») au lieu de la faire disparaître.
 *
 * 2027, relevé le 11 décembre 2026 :
 *   - Fed : calendrier « révisé, provisoire » publié le 12 novembre 2026.
 *     Huit réunions, mais celle du 26-27 octobre est consacrée à la stratégie
 *     de politique monétaire, SANS décision de taux : elle n'est pas listée.
 *     Plus de réunion en décembre : la dernière décision de l'année est le
 *     17 novembre.
 *   - BCE : huit réunions de politique monétaire.
 *   Les sites officiels n'étaient pas joignables depuis l'environnement de
 *   travail : dates recoupées sur plusieurs reprises du calendrier officiel et
 *   du communiqué de la Fed. À revérifier sur les sites officiels.
 * ----------------------------------------------------------------------------
 */

export const DECISIONS = {
  bce: [
    '2026-06-11', '2026-07-23', '2026-09-10', '2026-10-29', '2026-12-17',
    '2027-02-04', '2027-03-18', '2027-04-29', '2027-06-10',
    '2027-07-22', '2027-09-09', '2027-10-28', '2027-12-16',
  ],
  fed: [
    '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09',
    '2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09',
    '2027-07-28', '2027-09-15', '2027-11-17',
  ],
}

/**
 * « 2027-02-04 » → minuit HEURE LOCALE ce jour-là.
 * (new Date('2027-02-04') donnerait minuit UTC : la veille au soir sur le
 * continent américain.)
 */
export function dateLocale(iso) {
  const [annee, mois, jour] = iso.split('-').map(Number)
  return new Date(annee, mois - 1, jour)
}

/** Minuit local du jour de `maintenant`. */
function debutDuJour(maintenant) {
  return new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate())
}

/** Prochaine date de décision (aujourd'hui compris), ou null si épuisé. */
export function prochaineDecision(dates, maintenant = new Date()) {
  const aujourdhui = debutDuJour(maintenant)
  return dates.find((d) => dateLocale(d) >= aujourdhui) ?? null
}

/** Nombre de jours entre aujourd'hui et la date (0 = c'est aujourd'hui). */
export function joursAvant(iso, maintenant = new Date()) {
  // Math.round absorbe les journées de 23 h / 25 h (changement d'heure).
  return Math.round((dateLocale(iso) - debutDuJour(maintenant)) / 86_400_000)
}

/**
 * Décisions encore à venir (aujourd'hui compris) dans la même année que
 * `iso` : « 1 réunion restante en 2026 », puis « 8 réunions restantes en 2027 ».
 */
export function restantesDansLAnnee(dates, iso, maintenant = new Date()) {
  const aujourdhui = debutDuJour(maintenant)
  const annee = iso.slice(0, 4)
  return dates.filter((d) => d.startsWith(annee) && dateLocale(d) >= aujourdhui).length
}

/** Année dont il faut ajouter les dates (après la dernière connue, au plus tôt l'année en cours). */
export function anneeAAjouter(dates, maintenant = new Date()) {
  return Math.max(Number(dates[dates.length - 1].slice(0, 4)) + 1, maintenant.getFullYear())
}

// ----------------------------------------------------------------------------
// Calendrier annuel (pop-up du widget)
// ----------------------------------------------------------------------------

/** Années présentes dans le calendrier, triées : [2026, 2027]. */
export function anneesConnues() {
  const annees = new Set()
  for (const dates of Object.values(DECISIONS)) {
    for (const d of dates) annees.add(Number(d.slice(0, 4)))
  }
  return [...annees].sort((a, b) => a - b)
}

/** « AAAA-MM-JJ » → banques qui annoncent leurs taux ce jour-là (['bce'], ['bce', 'fed']…). */
export function banquesDuJour(iso) {
  return Object.keys(DECISIONS).filter((banque) => DECISIONS[banque].includes(iso))
}

/**
 * Année ouverte par défaut dans le calendrier : celle qui a le plus de
 * décisions encore à venir. En décembre 2026 : 2027 (15 à venir) plutôt que
 * 2026 (1 seule). À égalité, la plus proche.
 */
export function anneeParDefaut(maintenant = new Date()) {
  const aujourdhui = debutDuJour(maintenant)
  const annees = anneesConnues()
  let meilleure = annees[annees.length - 1]
  let max = -1
  for (const annee of annees) {
    const aVenir = Object.values(DECISIONS)
      .flat()
      .filter((d) => d.startsWith(String(annee)) && dateLocale(d) >= aujourdhui).length
    if (aVenir > max) { max = aVenir; meilleure = annee }
  }
  // Tout est passé : la dernière année connue (la plus récente).
  return max > 0 ? meilleure : annees[annees.length - 1]
}

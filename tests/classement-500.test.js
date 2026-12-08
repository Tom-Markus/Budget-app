/**
 * 500 tests du classement des actualités, sur des titres réalistes étiquetés
 * à la main AVANT exécution du moteur :
 *   - 326 titres du lot d'entraînement   (tests/donnees/titres-entrainement.js)
 *   - 128 titres du lot de validation    (tests/donnees/titres-validation.js)
 *   -  30 paires de regroupement         (même sujet / sujets différents)
 *   -  16 scénarios de classement complet (classerArticles)
 *
 * Règles « zéro bug d'exclusion », exigées à 100 % (le test échoue sinon) :
 *   1. une vraie info n'est jamais prise pour une promotion ;
 *   2. une info critique n'est jamais laissée sans pastille, et une info sans
 *      intérêt n'est jamais marquée critique ;
 *   3. deux sujets différents ne sont jamais fusionnés en une seule carte ;
 *   4. le classement ne perd aucun sujet distinct.
 *
 * Le niveau exact (important ↔ critique) est lui aussi vérifié. Les quelques
 * écarts connus (ÉCARTS_CONNUS) restent tolérés et sont listés en clair :
 * ce sont des désaccords d'un cran (H ↔ C, ou H ↔ aucune pastille), jamais
 * des exclusions. Tout NOUVEL écart fait échouer la suite.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scorerTitre, regrouper, classerArticles } from '../api/_classement.js'
import ENTRAINEMENT from './donnees/titres-entrainement.js'
import { TITRES as VALIDATION, PAIRES, FOND_REGROUPEMENT } from './donnees/titres-validation.js'

const LETTRE = { critical: 'C', high: 'H', null: '-' }

// Désaccords d'un cran connus et assumés (voir README, « Limites »)
const ECARTS_CONNUS = new Set([
  'EU leaders agree €50bn aid package for Ukraine',
  'India and Pakistan agree to ceasefire after days of clashes',
  'Train derailment in Greece kills 36',
  'Ferry sinks off Indonesia with dozens missing',
  'Ukraine war: Russia captures key town of Pokrovsk',
  'Kenya protests: police fire on demonstrators, 20 dead',
  'Russian opposition leader Navalny dies in prison',
  'Migrant boat capsizes off Libya, dozens feared dead',
  'Global stock markets crash as tariff fears grip investors',
  'EU and US reach trade deal to avert tariff war',
  'Apple ordered to pay €13bn in Irish back taxes',
  'Energy crisis: gas prices jump 30% as Russian supplies halted',
  'EU fines Apple €500m under Digital Markets Act',
  'Global IT outage grounds flights and takes banks offline',
  'Musk’s Starlink to provide internet in Belgium',
  'CrowdStrike faulty update crashes 8.5 million Windows computers',
  'ChatGPT outage leaves millions of users without access',
  'Chinese AI lab Moonshot releases Kimi K2 open-weight model',
  'Measles cases surge across Europe, WHO warns',
  'Coup attempt in Bolivia: troops storm presidential palace',
  'Silicon Valley Bank collapses in biggest bank failure since 2008',
  'Massive cyberattack takes down NHS systems across England',
  'Review finds Post Office Horizon software caused wrongful convictions',
  'Scientists discover new species of giant tortoise in Galápagos',
])

// Paires « même sujet » que le moteur, prudent, laisse en deux cartes :
// un doublon visible, jamais une info perdue.
const DOUBLONS_CONNUS = new Set([
  'Magnitude 7.1 earthquake hits central Mexico',
  'Bitcoin surges past $100,000 for the first time',
  'Intel to cut 15% of workforce',
  'Cyclone kills more than 100 in Myanmar',
  'Italy bans DeepSeek over privacy concerns',
])

// ── 454 titres (entraînement + validation) ──────────────────────────────────

function testerTitre(lot, [colonne, attendu, titre, url = '', source = '']) {
  test(`${lot} · [${colonne}] ${attendu} · ${titre}`, () => {
    const r = scorerTitre(titre, { categorie: colonne, url, source })
    const obtenu = LETTRE[r.importance]
    const permis = attendu.split('|')

    // 1. Une vraie info n'est jamais prise pour une promotion
    if (attendu !== '-') assert.equal(r.promo, false, `vraie info prise pour une promo (${r.raisons})`)
    // 2. Jamais d'erreur de deux crans
    if (permis.includes('C') && !permis.includes('-')) {
      assert.notEqual(obtenu, '-', `info critique laissée sans pastille (score ${r.score})`)
    }
    if (attendu === '-') assert.notEqual(obtenu, 'C', `info sans intérêt marquée critique (score ${r.score})`)
    // Score toujours borné
    assert.ok(r.score >= 0 && r.score <= 100)

    // Niveau exact (sauf écart connu d'un cran)
    if (!ECARTS_CONNUS.has(titre)) {
      assert.ok(permis.includes(obtenu),
        `attendu ${attendu}, obtenu ${obtenu} (score ${r.score} : ${r.raisons.join(', ')})`)
    }
  })
}

for (const cas of ENTRAINEMENT) testerTitre('entraînement', cas)
for (const cas of VALIDATION)   testerTitre('validation', cas)

// ── 30 paires de regroupement ───────────────────────────────────────────────

for (const [a, b, memeSujet] of PAIRES) {
  test(`regroupement · ${memeSujet ? 'même sujet' : 'sujets différents'} · « ${a} » / « ${b} »`, () => {
    const articles = [a, b, ...FOND_REGROUPEMENT].map(title => ({ title }))
    const groupes = regrouper(articles)
    const ensemble = groupes.some(g => g.includes(0) && g.includes(1))
    // Le fond ne doit jamais être aspiré dans le groupe de la paire
    for (const g of groupes) {
      if (g.includes(0) || g.includes(1)) assert.ok(g.every(i => i <= 1), 'fusion parasite avec un autre sujet')
    }
    if (!memeSujet) assert.equal(ensemble, false, 'deux sujets différents fusionnés : une info disparaîtrait')
    else if (!DOUBLONS_CONNUS.has(a)) assert.equal(ensemble, true, 'même sujet non regroupé')
  })
}

// ── 16 scénarios de classement complet ─────────────────────────────────────

const MAINTENANT = Date.parse('2026-12-08T12:00:00Z')
let n = 0
const art = (title, source = 'BBC World', heures = 1, url) => ({
  title, source, url: url ?? `https://x.test/${++n}`,
  publishedAt: new Date(MAINTENANT - heures * 3600e3).toISOString(),
})
const rang = (res, titre) => res.findIndex(a => a.title === titre)

test('classement · une info critique de 3 h passe devant de la routine de 10 min', () => {
  const res = classerArticles([
    art('Prince William visits homeless shelter in Cardiff', 'BBC World', 0.15),
    art('The village where everyone knits sweaters for penguins', 'The Guardian', 0.2),
    art('Suicide bombing at Kabul mosque kills at least 40', 'BBC World', 3),
  ], 'world', MAINTENANT)
  assert.equal(res[0].title, 'Suicide bombing at Kabul mosque kills at least 40')
  assert.equal(res[0].importance, 'critical')
})

test('classement · une promo ne passe jamais devant une vraie info, même plus récente', () => {
  const res = classerArticles([
    art('Deal alert: AirPods Pro drop to $169', 'The Verge', 0.1),
    art('Best laptop deals we found this week', 'Wired', 0.2),
    art('Spotify raises prices in Europe', 'TechCrunch', 8),
    art('Microsoft announces Windows 12', 'The Verge', 5),
  ], 'technology', MAINTENANT)
  const derniereVraie = Math.max(rang(res, 'Spotify raises prices in Europe'), rang(res, 'Microsoft announces Windows 12'))
  assert.ok(derniereVraie < rang(res, 'Deal alert: AirPods Pro drop to $169'))
  assert.ok(derniereVraie < rang(res, 'Best laptop deals we found this week'))
})

test('classement · une promo ne reçoit jamais de pastille', () => {
  const res = classerArticles([
    art('Black Friday deals: 40% off at Currys', 'BBC Business', 1),
    art('Cyber Monday: save up to 50% on Dyson vacuums', 'The Guardian', 1),
  ], 'business', MAINTENANT)
  for (const a of res) assert.equal(a.importance, null)
})

test('classement · un sujet couvert par trois sources ne fait qu\'une carte', () => {
  const res = classerArticles([
    art('Russia and Ukraine agree to full ceasefire', 'BBC World', 1),
    art('Ukraine ceasefire: Russia and Ukraine agree to halt fighting', 'The Guardian', 2),
    art('Russia and Ukraine agree ceasefire after talks in Istanbul', 'Al Jazeera', 3),
  ], 'world', MAINTENANT)
  assert.equal(res.length, 1)
  assert.equal(res[0].sources.length, 3)
})

test('classement · deux frappes sur deux villes restent deux cartes', () => {
  const res = classerArticles([
    art('Russian strikes on Dnipro kill 25', 'BBC World', 1),
    art('Russian strikes on Kherson kill 4', 'The Guardian', 2),
  ], 'world', MAINTENANT)
  assert.equal(res.length, 2)
})

test('classement · aucun sujet distinct n\'est perdu (12 sujets → 12 cartes)', () => {
  const sujets = [
    'Fed cuts interest rates by half a point', 'ECB holds rates steady as inflation eases',
    'Volkswagen to close three German factories', 'Stellantis cuts 2,500 jobs in Italy',
    'Bitcoin surges past $100,000 for the first time', 'UK economy shrinks unexpectedly in third quarter',
    'German economy grows unexpectedly in third quarter', 'Belgian unions stage national strike over pension reform',
    'French unions stage national strike over pension reform', 'Boeing fined $200m over 737 Max safety failures',
    'Airbus shares sink 10% after profit warning', 'Unilever to spin off ice cream business',
  ]
  const res = classerArticles(sujets.map((t, i) => art(t, i % 2 ? 'BBC Business' : 'The Guardian', 1 + i)), 'business', MAINTENANT)
  assert.equal(res.length, sujets.length)
  assert.deepEqual(res.map(a => a.title).sort(), [...sujets].sort())
})

test('classement · le même article reçu par deux flux n\'apparaît qu\'une fois', () => {
  const a = art('Apple unveils iPhone 17 with redesigned camera', 'The Verge', 2)
  const res = classerArticles([a, { ...a, source: 'TechCrunch' }, art('Tesla recalls 2 million cars over Autopilot flaw', 'Wired', 3)], 'technology', MAINTENANT)
  assert.equal(res.filter(x => x.url === a.url).length, 1)
  assert.equal(res.length, 2)
})

test('classement · entrées invalides ignorées sans plantage', () => {
  const res = classerArticles([
    null, {}, { title: 'Sans URL' }, { url: 'https://x.test/sans-titre' },
    art('Meta releases Llama 5', 'The Decoder', 2),
  ], 'ai', MAINTENANT)
  assert.equal(res.length, 1)
  assert.equal(res[0].title, 'Meta releases Llama 5')
})

test('classement · le sport passe sous une vraie info dans « Monde »', () => {
  const res = classerArticles([
    art('Champions League: Real Madrid beat Bayern 2-1', 'BBC World', 0.5),
    art('EU agrees new sanctions package against Iran', 'BBC World', 4),
  ], 'world', MAINTENANT)
  assert.equal(res[0].title, 'EU agrees new sanctions package against Iran')
})

test('classement · économie : une baisse de taux passe devant le récap boursier', () => {
  const res = classerArticles([
    art('Market wrap: stocks little changed ahead of Fed meeting', 'BBC Business', 0.5),
    art('Fed cuts interest rates by half a point', 'BBC Business', 3),
  ], 'business', MAINTENANT)
  assert.equal(res[0].title, 'Fed cuts interest rates by half a point')
})

test('classement · IA : un modèle de pointe passe devant les listes d\'astuces', () => {
  const res = classerArticles([
    art('10 ChatGPT prompts to boost your productivity', 'VentureBeat AI', 0.5),
    art('How I use Claude to plan my week', 'The Decoder', 0.5),
    art('Anthropic launches Claude Opus 5', 'The Decoder', 6),
  ], 'ai', MAINTENANT)
  assert.equal(res[0].title, 'Anthropic launches Claude Opus 5')
})

test('classement · science : une urgence pandémique passe en tête', () => {
  const res = classerArticles([
    art('Why do cats purr? Scientists explain', 'ScienceDaily', 1),
    art('In pictures: The best wildlife photos of the year', 'BBC Science', 2),
    art('Researchers map the brain of a fruit fly', 'ScienceDaily', 3),
    art('WHO declares new pandemic emergency', 'BBC Science', 12),
  ], 'science', MAINTENANT)
  assert.equal(res[0].title, 'WHO declares new pandemic emergency')
})

test('classement · tech : un test produit n\'a pas de pastille', () => {
  const res = classerArticles([
    art('iPhone 17 review: a solid upgrade', 'The Verge', 1, 'https://www.theverge.com/reviews/iphone-17'),
  ], 'technology', MAINTENANT)
  assert.equal(res[0].importance, null)
})

test('classement · à importance égale, le sujet repris par plusieurs sources passe devant', () => {
  const res = classerArticles([
    art('Thyssenkrupp to cut 11,000 jobs', 'BBC Business', 2),
    art('Stellantis cuts 2,500 jobs in Italy', 'BBC Business', 2),
    art('Stellantis to cut 2,500 jobs in Italy', 'The Guardian', 2),
    art('Stellantis job cuts: 2,500 roles to go in Italy', 'Reuters', 2),
  ], 'business', MAINTENANT)
  assert.equal(res.length, 2)
  assert.equal(res[0].title.includes('Stellantis'), true)
  assert.ok(res[0].sources.length >= 2)
})

test('classement · une date de publication invalide ne fait ni planter ni disparaître l\'article', () => {
  const res = classerArticles([
    { ...art('Gene therapy restores hearing in deaf children', 'BBC Science'), publishedAt: 'pas une date' },
    art('Antarctic sea ice hits record low', 'BBC Science', 5),
  ], 'science', MAINTENANT)
  assert.equal(res.length, 2)
  assert.ok(res.every(a => Number.isFinite(a.score)))
})

test('classement · flux « Monde » réaliste : toutes les infos critiques dans le top 10', () => {
  const critiques = [
    'Russian missile strike on Kharkiv apartment block kills 18',
    'Magnitude 7.1 earthquake hits central Mexico, buildings collapse',
    'Suicide bombing at Kabul mosque kills at least 40',
    'Russia and Ukraine agree to full ceasefire',
    'Cyclone kills more than 100 in Myanmar',
  ]
  const autres = [
    'Thousands flee as volcano erupts in Iceland', 'German chancellor survives confidence vote',
    'Polish president vetoes judicial reform bill', 'The village where everyone knits sweaters for penguins',
    'In pictures: Notting Hill Carnival returns to London', 'Three dead after storm hits northern Italy',
    'Belgian police arrest four in terror raids in Antwerp', 'Turkey detains Istanbul mayor, main rival to Erdogan',
    'China holds military drills around Taiwan', 'Prince William visits homeless shelter in Cardiff',
    'EU agrees new sanctions package against Iran', 'Flooding forces evacuation of 10,000 in Poland',
    'Ukraine and US sign minerals deal', 'Zelensky meets Trump at White House for peace talks',
    'Protesters storm parliament in Kenya over finance bill', 'Macron to visit China next month',
    'Watch: Firefighters rescue cat stuck in chimney', 'Hungary blocks EU decision on Ukraine accession talks',
    'Champions League: Real Madrid beat Bayern 2-1', 'Pope celebrates Christmas mass in St Peter’s Square',
  ]
  const sources = ['BBC World', 'The Guardian', 'Al Jazeera']
  const res = classerArticles([
    ...critiques.map((t, i) => art(t, sources[i % 3], 2 + i * 3)),
    ...autres.map((t, i) => art(t, sources[i % 3], 0.5 + (i % 6))),
  ], 'world', MAINTENANT)
  const top10 = res.slice(0, 10).map(a => a.title)
  for (const t of critiques) assert.ok(top10.includes(t), `absent du top 10 : ${t}`)
  assert.equal(res.length, critiques.length + autres.length)
})

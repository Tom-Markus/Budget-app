/** Classement des actualités : score, regroupement, tri (aucun appel réseau). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  scorerTitre, classerArticles, regrouper, normaliser, victimes, montantMax,
  SEUIL_CRITIQUE, SEUIL_IMPORTANT,
} from '../api/_classement.js'
import { repartirArticles } from '../src/lib/repartitionNews.js'
import handler from '../api/news.js'

const niveau = (titre, categorie = 'world', url = '') =>
  scorerTitre(titre, { categorie, url }).importance

// ── Normalisation ──────────────────────────────────────────────────────────

test('normalisation : apostrophe typographique, possessif, ponctuation, milliers', () => {
  assert.equal(normaliser('Apple’s iPhone: “launch”, 1,200 dead'), ' apple iphone launch 1200 dead ')
  assert.equal(normaliser("Nvidia's $1.2bn deal"), ' nvidia $1.2bn deal ')
})

test('grandeurs : victimes et montants', () => {
  assert.equal(victimes(normaliser('Russian strikes on Kyiv kill 12 people')), 12)
  assert.equal(victimes(normaliser('At least 200 dead as floods sweep Bangladesh')), 200)
  assert.equal(victimes(normaliser('Israeli strikes kill dozens')), 24)
  assert.equal(montantMax(normaliser('Nvidia shares plunge, wiping $400bn off value')), 400e9)
  assert.equal(montantMax(normaliser('EU fines Apple €1.8bn')), 1.8e9)
  assert.equal(montantMax(normaliser('Startup raises £5m')), 5e6)
})

// ── Faux positifs corrigés de l'ancien algorithme ─────────────────────────

test('le sport n\'est jamais critique (ancien bug : « India beats England » = critique)', () => {
  assert.equal(niveau('India beats England by six wickets in third Test'), null)
  assert.equal(niveau('France beats Germany to reach Euro final'), null)
  assert.equal(niveau('Spain beat England 2-1 to win the Euros', 'world', 'https://www.bbc.co.uk/sport/football/1'), null)
})

test('une entité seule ne suffit pas (« Trump says… »)', () => {
  assert.equal(niveau('Trump says he enjoyed his weekend golf trip'), null)
  assert.equal(niveau('Apple’s new iPhone fails to impress', 'technology'), null)
})

test('pas de correspondance dans un mot (ancien bug : « bipolar » contenait « ipo »)', () => {
  assert.equal(niveau('Bipolar disorder linked to gut bacteria', 'science'), null)
  assert.equal(niveau('Shipowners face new climate rules', 'business'), null)
})

test('apostrophe typographique reconnue (ancien bug : « Apple’s » ratait « apple »)', () => {
  const droite = scorerTitre("Apple's new iPhone launches in Europe", { categorie: 'technology' })
  const courbe = scorerTitre('Apple’s new iPhone launches in Europe', { categorie: 'technology' })
  assert.equal(courbe.score, droite.score)
  assert.equal(courbe.importance, 'high')
})

test('promotions : jamais de pastille, mais « trade deal » n\'est pas une promo', () => {
  assert.equal(niveau('Cyber Monday: the best Apple deals we found', 'business'), null)
  assert.equal(niveau('The best savings accounts for 2026', 'business'), null)
  assert.equal(scorerTitre('US and China agree trade deal', { categorie: 'business' }).promo, false)
  assert.equal(scorerTitre('US and China agree trade deal', { categorie: 'business' }).importance !== null, true)
})

test('formats non-news pénalisés (vidéo, édito, explicatif)', () => {
  assert.equal(niveau('Watch: Moment Mars bar factory celebrates 100 years'), null)
  assert.equal(niveau('Why is everyone talking about Labubu?'), null)
  assert.equal(niveau('The Guardian view on rail fares | Editorial', 'world', 'https://www.theguardian.com/commentisfree/2026/x'), null)
})

test('étiquette « Sujet : » minorée : un reportage n\'est pas un événement', () => {
  assert.equal(niveau('Ukraine war: The farmers clearing mines from their fields', 'world', 'https://www.bbc.co.uk/news/av/world-1'), null)
})

// ── Vrais événements correctement détectés ────────────────────────────────

test('événements graves : critiques (l\'ancien algorithme les ratait tous)', () => {
  assert.equal(niveau('Russian forces strike Kyiv, killing 12'), 'critical')
  assert.equal(niveau('Israeli strikes on Gaza kill dozens, health officials say'), 'critical')
  assert.equal(niveau('At least 200 dead as floods sweep through Bangladesh'), 'critical')
  assert.equal(niveau('Earthquake of magnitude 7.8 hits Turkey and Syria'), 'critical')
  assert.equal(niveau('Belgium’s government collapses after budget row'), 'critical')
})

test('finance, tech et IA', () => {
  assert.equal(niveau('ECB cuts interest rates for fifth time', 'business'), 'critical')
  assert.equal(niveau('US imposes 25% tariffs on EU cars', 'business'), 'critical')
  assert.equal(niveau('Shell to cut 3,000 jobs', 'business'), 'high')
  assert.equal(niveau('OpenAI launches GPT-6', 'ai'), 'critical')
  assert.equal(niveau('Anthropic releases Claude 5', 'ai'), 'critical')
  assert.equal(niveau('Anthropic sued by authors over training data', 'ai'), 'high')
  assert.equal(niveau('Startup builds AI assistant for dentists', 'ai'), null)
})

test('« Bank of England raises rates » n\'est pas une levée de fonds', () => {
  const r = scorerTitre('Bank of England raises interest rates to 5.25%', { categorie: 'business' })
  assert.ok(!r.raisons.includes('levée de fonds'))
  assert.ok(r.raisons.includes('taux directeurs'))
})

test('le conditionnel pèse moins qu\'un fait accompli', () => {
  const fait = scorerTitre('Trump and Xi meet in Beijing for trade talks').score
  const prevu = scorerTitre('Trump and Xi to meet in Beijing for trade talks').score
  assert.ok(prevu < fait)
})

test('la colonne compte : un conflit pèse plus dans « Monde » que dans « IA »', () => {
  const t = 'Russian forces strike Kyiv, killing 12'
  assert.ok(scorerTitre(t, { categorie: 'world' }).score > scorerTitre(t, { categorie: 'ai' }).score)
})

test('seuils cohérents et score borné', () => {
  assert.ok(SEUIL_CRITIQUE > SEUIL_IMPORTANT)
  for (const t of ['', 'war war war war invasion nuclear coup genocide 1000 killed $5tn', '???']) {
    const { score } = scorerTitre(t)
    assert.ok(score >= 0 && score <= 100, `${t} → ${score}`)
  }
})

// ── Regroupement par sujet ────────────────────────────────────────────────

const art = (title, source = 'BBC World', heures = 1, maintenant = Date.parse('2026-12-08T12:00:00Z')) => ({
  title, source, url: `https://x.test/${encodeURIComponent(title)}`,
  publishedAt: new Date(maintenant - heures * 3600e3).toISOString(),
})

test('regroupe le même sujet couvert par deux sources (synonymes inclus)', () => {
  const A = [
    art('Israel and Hamas agree Gaza ceasefire deal'),
    art('Gaza ceasefire: Israel and Hamas agree to halt fighting', 'The Guardian'),
    art('France’s prime minister loses confidence vote', 'The Guardian'),
    art('French government falls after PM loses confidence vote'),
    art('The village where everyone knits'),
  ]
  const groupes = regrouper(A).filter(g => g.length > 1).map(g => g.sort())
  assert.deepEqual(groupes, [[0, 1], [2, 3]])
})

test('ne fusionne pas deux événements différents sur le même pays', () => {
  const A = [
    art('Russia launches massive drone attack on Ukraine’s energy grid'),
    art('Ukraine says Russia attacked hospital in Kharkiv', 'The Guardian'),
    art('Russian strikes on Kyiv kill 12 people'),
    art('Zelensky meets Trump at White House'),
    art('Pope celebrates Christmas mass'),
  ]
  assert.equal(regrouper(A).filter(g => g.length > 1).length, 0)
})

// ── Classement final ──────────────────────────────────────────────────────

const MAINTENANT = Date.parse('2026-12-08T12:00:00Z')

test('l\'importance prime sur la fraîcheur… dans une certaine mesure', () => {
  const res = classerArticles([
    art('The town where everyone rides a bike', 'BBC World', 0.2),
    art('Russian forces strike Kyiv, killing 12', 'BBC World', 6),
    art('Pope celebrates Christmas mass', 'The Guardian', 0.5),
  ], 'world', MAINTENANT)
  assert.equal(res[0].title, 'Russian forces strike Kyiv, killing 12')
})

test('un événement critique vieux de 40 h passe derrière une info importante toute fraîche', () => {
  const res = classerArticles([
    art('Earthquake of magnitude 7.8 hits Turkey and Syria', 'BBC World', 40),
    art('Shell to cut 3,000 jobs as oil prices slump', 'BBC World', 1),
    ...['a', 'b', 'c', 'd'].map(x => art(`Local fair number ${x} opens`, 'The Guardian', 3)),
  ], 'business', MAINTENANT)
  assert.equal(res[0].title, 'Shell to cut 3,000 jobs as oil prices slump')
})

test('un sujet couvert par plusieurs sources : une seule carte, bonus de couverture', () => {
  const res = classerArticles([
    art('Israel and Hamas agree Gaza ceasefire deal', 'BBC World', 2),
    art('Gaza ceasefire: Israel and Hamas agree to halt fighting', 'The Guardian', 3),
  ], 'world', MAINTENANT)
  assert.equal(res.length, 1)
  assert.deepEqual(res[0].sources.sort(), ['BBC World', 'The Guardian'])
  const seul = classerArticles([art('Israel and Hamas agree Gaza ceasefire deal', 'BBC World', 2)], 'world', MAINTENANT)
  assert.ok(res[0].score > seul[0].score)
  assert.ok(res[0].raisons[0] === '2 sources')
})

test('doublons d\'URL retirés ; article sans date ni favorisé ni perdu', () => {
  const a = art('Fed holds rates steady as inflation cools', 'BBC Business', 2)
  const sansDate = { ...art('Bakery chain to open 50 new shops', 'BBC Business'), publishedAt: null }
  const res = classerArticles([a, { ...a }, sansDate], 'business', MAINTENANT)
  assert.equal(res.length, 2)
  assert.equal(res[0].title, a.title)
  assert.equal(res[1].publishedAt, null)
})

test('diversité : une source ne monopolise pas le haut de la colonne à importance égale', () => {
  const res = classerArticles([
    art('Startup Alpha opens office', 'VentureBeat AI', 1),
    art('Startup Beta opens office', 'VentureBeat AI', 1),
    art('Startup Gamma opens office', 'VentureBeat AI', 1),
    art('Startup Delta opens office', 'The Decoder', 1.3),
  ], 'ai', MAINTENANT)
  assert.ok(res.slice(0, 2).some(a => a.source === 'The Decoder'))
})

test('entrée vide ou invalide : liste vide', () => {
  assert.deepEqual(classerArticles([], 'world'), [])
  assert.deepEqual(classerArticles([{ title: '', url: '' }, null], 'world'), [])
})

// ── Répartition entre colonnes (client) ───────────────────────────────────

test('un article présent dans « Tech » et « IA » n\'est affiché qu\'en IA', () => {
  const commun = { url: 'https://mit.test/a' }
  const res = repartirArticles({
    technology: [commun, { url: 't1' }, { url: 't2' }, { url: 't3' }],
    ai: [commun, { url: 'a1' }],
  })
  assert.deepEqual(res.ai.map(a => a.url), ['https://mit.test/a', 'a1'])
  assert.deepEqual(res.technology.map(a => a.url), ['t1', 't2', 't3'])
})

test('chaque colonne est coupée à sa limite (5 en IA, 3 ailleurs)', () => {
  const liste = n => Array.from({ length: n }, (_, i) => ({ url: `${n}-${i}` }))
  const res = repartirArticles({ ai: liste(9), world: liste(8) })
  assert.equal(res.ai.length, 5)
  assert.equal(res.world.length, 3)
})

// ── Bout en bout : /api/news avec des flux simulés ────────────────────────

test('/api/news : parse RSS + Atom, classe, renvoie le nouveau format', async () => {
  const rss = `<rss><channel>
    <item><title>The town where everyone rides a bike</title><link>https://bbc.test/1</link><pubDate>${new Date(Date.now() - 600e3).toUTCString()}</pubDate></item>
    <item><title><![CDATA[Russian forces strike Kyiv, killing 12]]></title><link>https://bbc.test/2</link><pubDate>${new Date(Date.now() - 4 * 3600e3).toUTCString()}</pubDate></item>
    <item><title>Bad link</title><link>javascript:alert(1)</link></item>
  </channel></rss>`
  const atom = `<feed><entry><title>Israel and Hamas agree Gaza ceasefire deal</title><link href="https://gu.test/3"/><updated>${new Date(Date.now() - 3600e3).toISOString()}</updated></entry></feed>`
  const fetchOrigine = globalThis.fetch
  globalThis.fetch = async (url) => ({ ok: true, text: async () => (String(url).includes('bbc') ? rss : atom) })
  try {
    const res = {
      statut: 200, corps: null, setHeader() {},
      status(c) { this.statut = c; return this }, json(b) { this.corps = b; return this },
    }
    await handler({ method: 'GET', query: { category: 'world' } }, res)
    assert.equal(res.statut, 200)
    const titres = res.corps.items.map(a => a.title)
    assert.ok(!titres.includes('Bad link'), 'lien javascript: rejeté')
    assert.equal(titres.at(-1), 'The town where everyone rides a bike')
    for (const a of res.corps.items) {
      assert.ok('score' in a && Array.isArray(a.sources) && Array.isArray(a.raisons))
    }
  } finally {
    globalThis.fetch = fetchOrigine
  }
})

// ── Régressions trouvées à la relecture ───────────────────────────────────

test('un âge n\'est pas un bilan (« Actor, 85, dies »), un vrai bilan oui', () => {
  assert.equal(niveau('Hollywood actor Gene Smith, 85, dies'), null)
  assert.equal(niveau('Veteran broadcaster, 91, has died'), null)
  assert.equal(niveau('At least 40 people died in the fire, officials say'), 'high')
})

test('des infos réelles ne sont plus cachées comme promotions', () => {
  assert.equal(scorerTitre('Government deal to save 2,000 jobs at steel plant', { categorie: 'business' }).promo, false)
  assert.equal(scorerTitre('Nvidia shares now 20% off their record high', { categorie: 'business' }).promo, false)
  assert.equal(scorerTitre('Save up to 40% off at Currys this weekend', { categorie: 'business' }).promo, true)
})

test('homonymes : méta-analyse, forêt amazonienne, fenêtres, opérateur O2', () => {
  assert.equal(
    scorerTitre('Meta-analysis links ultra-processed food to cancer', { categorie: 'science' }).score,
    scorerTitre('Analysis links ultra-processed food to cancer', { categorie: 'science' }).score,
  )
  assert.equal(
    scorerTitre('Amazon rainforest emissions hit record high', { categorie: 'science' }).score,
    scorerTitre('Rainforest emissions hit record high', { categorie: 'science' }).score,
  )
  assert.equal(scorerTitre('Rioters smash windows in Dublin').score, scorerTitre('Rioters smash doors in Dublin').score)
  assert.ok(!scorerTitre('O2 network outage hits millions of customers', { categorie: 'business' }).raisons.includes('nouveau modèle IA'))
  assert.ok(scorerTitre('OpenAI releases o3', { categorie: 'ai' }).raisons.includes('nouveau modèle IA'))
})

test('« in May » (le mois) n\'est pas du conditionnel', () => {
  assert.equal(niveau('UK inflation rose in May to 3.4%', 'business'), 'high')
  assert.ok(scorerTitre('Fed may cut rates next month', { categorie: 'business' }).score
    < scorerTitre('Fed cuts rates', { categorie: 'business' }).score)
})

test('vocabulaire de l\'ancien algorithme conservé (groupes terroristes, « crisis »)', () => {
  assert.equal(niveau('Islamic State claims deadly attack in Mozambique'), 'high')
  assert.ok(scorerTitre('Energy crisis deepens', { categorie: 'business' }).raisons.includes('crise'))
})

test('« war of words » n\'est pas une guerre', () => {
  assert.equal(niveau('Russia and Ukraine in war of words over grain'), null)
})

test('URL « /best-… » reconnue comme guide d\'achat', () => {
  assert.ok(scorerTitre('The best Samsung phones', { categorie: 'technology', url: 'https://www.wired.com/story/best-samsung-phones/' })
    .raisons.includes('− test / bons plans'))
})

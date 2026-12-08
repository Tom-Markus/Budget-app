// Vercel serverless — proxy RSS multi-sources par catégorie
// Fetche tous les flux en parallèle, trie par date, renvoie les N plus récents.
import { refuserRequete, urlSure } from './_securite.js'

const FEEDS = {
  business: [
    { url: 'https://feeds.bbci.co.uk/news/business/rss.xml',  source: 'BBC Business' },
    { url: 'https://www.theguardian.com/business/rss',        source: 'The Guardian' },
  ],
  technology: [
    { url: 'https://techcrunch.com/feed/',                    source: 'TechCrunch'     },
    { url: 'https://www.wired.com/feed/rss',                  source: 'Wired'          },
    { url: 'https://www.technologyreview.com/feed/',          source: 'MIT Tech Review' },
  ],
  ai: [
    { url: 'https://venturebeat.com/category/ai/feed/',                           source: 'VentureBeat AI'   },
    { url: 'https://the-decoder.com/feed/',                                       source: 'The Decoder'      },
    { url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed', source: 'MIT Tech Review'  },
    { url: 'https://openai.com/news/rss.xml',                                     source: 'OpenAI'           },
    { url: 'https://blog.google/technology/ai/rss/',                              source: 'Google AI'        },
    { url: 'https://feeds.arstechnica.com/arstechnica/technology-lab',            source: 'Ars Technica'     },
  ],
  science: [
    { url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', source: 'BBC Science'   },
    { url: 'https://www.sciencedaily.com/rss/top/science.xml',              source: 'Science Daily' },
  ],
  world: [
    { url: 'https://feeds.bbci.co.uk/news/world/rss.xml',    source: 'BBC World'    },
    { url: 'https://www.theguardian.com/world/rss',          source: 'The Guardian' },
  ],
}

// Nombre d'articles à retourner par catégorie (défaut : 3)
const LIMITS = {
  ai: 5,
}

function extractTag(xml, tag) {
  const cdata = new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, 'i').exec(xml)
  if (cdata) return cdata[1].trim()
  const plain = new RegExp(`<${tag}[^>]*>([^<]*)<\\/${tag}>`, 'i').exec(xml)
  return plain ? plain[1].trim() : null
}

// collapses? couvre le verbe "collapses" + substantif "collapse"
// shooting : capturé ici (et non dans majorPhrases) — nécessite entité/action pour éviter les FP "film shooting"
const MAJOR_WORD_RE = /\b(war|crisis|collapses?|recession|emergency|banned|leaked|hacked|shooting)\b/i

// Promotions commerciales récurrentes : jamais de pastille
const PROMO_RE = /\b(prime\s+day|black\s+friday)\b/i

function scoreImportance(title, source, isAICategory = false) {
  if (PROMO_RE.test(title)) return null

  // Strip possessives ('s) avant matching — évite que "Apple's" rate le match ' apple '
  const t  = ' ' + title.toLowerCase().replace(/'s\b/g, '') + ' '
  // Version normalisée pour les entités : les tirets → espaces
  // couvre "Ukraine-Russia", "China-Taiwan", etc. sans casser les actions comme "open-weight"
  const tn = t.replace(/-/g, ' ')

  const entities = [
    // Labs IA & modèles
    'openai', 'anthropic', ' deepmind', 'mistral', ' xai ', 'meta ai',
    'chatgpt', ' claude ', ' gemini', 'gpt', 'deepseek',
    'hugging face', 'perplexity', 'midjourney', 'stability ai',
    // Big tech & hardware IA
    'nvidia', 'microsoft', ' apple ', 'samsung', 'tesla', ' google ', 'spacex',
    ' amazon ', ' meta ', ' amd ',
    // Marchés financiers
    'bitcoin', 'ethereum', 'stock market', 'interest rate', ' crypto ', 'cryptocurrency',
    // Figures clés & institutions financières
    'elon musk', 'sam altman', 'trump',
    'federal reserve', ' the fed ', ' ecb ', 'european central bank', 'bank of england',
    'european union', ' eu ',
    // Géopolitique & holdings
    ' nato ', 'alphabet',
    // Pays & acteurs géopolitiques
    ' china ', ' russia ', ' iran ', ' ukraine ', ' taiwan ',
    ' israel ', 'hamas', 'hezbollah', 'taliban', 'islamic state',
    'boko haram', 'al shabaab', 'al qaeda',
    ' japan ', ' india ', ' france ', ' germany ', ' britain ',
    ' north korea ',
    // Dirigeants mondiaux
    'vladimir putin', 'xi jinping', 'kim jong', 'zelensky',
    // Institutions internationales
    'world health organization', ' imf ', ' opec ',
    ' pentagon ', 'white house', ' nasa ', 'ipcc',
    // Spatial
    ' mars ',
  ]

  // Actions fortes : événement concret et immédiat (lancement effectif, sanction, acquisition…)
  const strongActions = [
    'releases ', 'released ', 'releasing ',
    'launches ', 'launched ', ' launch ',
    'unveils ', 'unveiled ',
    'introduces ', 'introduced ', 'introducing ',
    'open-sources ', 'open-weight', 'open weight',
    ' drops ', 'debuts ', 'crashes ',
    'acquired ', 'acquires ',
    'overtakes ', 'outperforms ', 'beats ',
    'raises ', 'raised ',
    'sues ', 'sued ',
    'bans ',
    ' fires ', ' fired ', ' cuts ',
    'recalls ', 'merges ',
    'surpasses ',
    ' fined ',
    'shuts down', 'shut down',
    // Militaires & géopolitiques
    'invades ', 'invaded ',
    'declares ', 'declared ',
    ' strikes ',
    ' hits ',
    ' buys ',
    'plunges ', 'plunge ',
    ' soars ',
    'surges ', 'surged ',
    'collapses ',
    ' escalates ',
    'seizes ',
    'expels ',
    'freed ', 'rescued ',
  ]

  // Actions douces : annonce ou révélation (peut être futur ou spéculatif)
  const softActions = [
    'announces ', 'announced ', 'announcing ',
    'reveals ', 'revealed ',
    'partners with',
    ' warns ', ' warned ',
    ' meets ',
    'discovers ', 'discover ',
    'confirms ', 'confirmed ',
    'says ',
    'plans to',
  ]

  // Phrases non-ambiguës : substring suffit
  const majorPhrases = [
    'acquisition', 'merger', 'ipo',
    'bankrupt', 'layoff',
    ' agi ', 'superintelligence',
    'regulation', 'executive order', 'antitrust',
    ' billion', ' trillion',
    'ceasefire', 'sanctions',
    'data breach', 'market crash', 'crypto crash',
    // Catastrophes naturelles & sanitaires
    'earthquake', 'tsunami', 'hurricane',
    'pandemic', 'outbreak',
    ' nuclear ',
    // Crises politiques & sécurité
    'invasion',
    'assassination',
    'mass shooting',
    'military coup',
    'impeachment',
    'terror attack', 'terrorist attack',
    'war crimes',
    'state of emergency',
    'famine',
    // Économie & science
    'oil prices',
    ' covid',
    'climate crisis', 'climate change',
    'breakthrough',
    // Cybersécurité
    'ransom', 'ransomware',
    // Santé
    'cancer risk',
  ]

  // $1.75tn / $10bn / €2bn / £5tn — montants financiers abrégés
  const hasFinancialScale = /[$€£][\d.,]+\s*[bt]n\b/i.test(title)
  const hasMajorPhrase    = majorPhrases.some(p => t.includes(p))
  const hasMajorWord      = MAJOR_WORD_RE.test(title)
  const hasMajor          = hasMajorPhrase || hasMajorWord || hasFinancialScale

  // tn pour les entités : normalise "Ukraine-Russia" → "Ukraine Russia" etc.
  const hasEntity  = entities.some(e => tn.includes(e))
  const hasStrong  = strongActions.some(a => t.includes(a))
  const hasSoft    = softActions.some(a => t.includes(a))

  const isPrimary = ['OpenAI', 'Google AI'].includes(source)
  // Sources 100% IA : seulement dans le contexte catégorie IA
  const isAISrc   = isAICategory && ['VentureBeat AI', 'The Decoder', 'OpenAI', 'Google AI', 'MIT Tech Review'].includes(source)

  // critical = événement fort confirmé OU majeur + entité OU source primaire qui agit
  if ((hasEntity && hasStrong) || (hasMajor && hasEntity) || (isPrimary && (hasStrong || hasSoft))) return 'critical'
  // high = entité + annonce douce OU phrase/signal financier seul OU mot-choc + signal supplémentaire
  //        hasMajorWord seul (sans entité ni action) exclu pour éviter les FP lifestyle ("War and Peace", etc.)
  if (
    (hasEntity && hasSoft) ||
    hasMajorPhrase ||
    hasFinancialScale ||
    (hasMajorWord && (hasEntity || hasStrong || hasSoft)) ||
    (isAISrc && hasStrong)
  ) return 'high'
  return null
}

function decodeEntities(str) {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    // Entités numériques (&#8217; &#x2019; …) — apostrophes typographiques,
    // tirets cadratins, etc. fréquents dans les titres de presse
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    // &amp; en dernier pour ne pas décoder deux fois (&amp;#39; → &#39; → ')
    .replace(/&amp;/g, '&')
}

async function parseFeed({ url, source }, isAICategory = false) {
  const r = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; RSSReader/1.0)',
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
    },
  })
  if (!r.ok) throw new Error(`${source}: HTTP ${r.status}`)
  const xml = await r.text()

  const items = []
  // RSS 2.0 (<item>) et Atom (<entry>) : certaines sources (blogs IA
  // notamment) publient en Atom — sans ce support elles étaient muettes.
  const itemRe = /<(item|entry)[^>]*>([\s\S]*?)<\/\1>/gi
  let match
  while ((match = itemRe.exec(xml)) !== null && items.length < 10) {
    const chunk = match[2]
    const title = extractTag(chunk, 'title')
    const link =
      (/<link>([^<]+)<\/link>/i.exec(chunk) || [])[1]?.trim() ||
      (/<link[^>]+href="([^"]+)"/i.exec(chunk) || [])[1]?.trim()
    // pubDate = RSS ; published/updated = Atom
    const pubDate = extractTag(chunk, 'pubDate')
      || extractTag(chunk, 'published')
      || extractTag(chunk, 'updated')
    // Lien vérifié : uniquement http(s) — un flux compromis ne doit pas
    // pouvoir glisser un lien « javascript: » dans l'app
    const lienSur = link ? urlSure(decodeEntities(link)) : null
    if (title && lienSur) {
      const cleanTitle = decodeEntities(title)
      items.push({
        title:       cleanTitle,
        url:         lienSur,
        source,
        publishedAt: pubDate || new Date().toISOString(),
        importance:  scoreImportance(cleanTitle, source, isAICategory),
      })
    }
  }
  return items
}

export default async function handler(req, res) {
  if (refuserRequete(req, res, ['category'])) return
  res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=900')

  const { category } = req.query
  const feeds = FEEDS[category]
  if (!feeds) return res.status(400).json({ error: 'Catégorie inconnue' })

  const isAICategory = category === 'ai'
  const results = await Promise.allSettled(feeds.map(f => parseFeed(f, isAICategory)))

  const allItems = []
  results.forEach(r => { if (r.status === 'fulfilled') allItems.push(...r.value) })

  if (allItems.length === 0) return res.status(502).json({ error: 'Aucun flux disponible' })

  const limit = LIMITS[category] ?? 3
  const items = allItems
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .slice(0, limit)

  res.json({ items })
}

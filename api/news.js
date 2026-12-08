// Vercel serverless — proxy RSS multi-sources par catégorie
// Fetche tous les flux en parallèle, puis classe les articles par importance
// et fraîcheur (voir _classement.js) : regroupement des sujets couverts par
// plusieurs sources, doublons retirés, diversité des sources.
import { refuserRequete, urlSure } from './_securite.js'
import { classerArticles } from './_classement.js'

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

// Articles renvoyés par catégorie, déjà classés. Le client en affiche 3 (5
// pour l'IA) après avoir retiré ceux qui apparaissent déjà dans une autre
// colonne : la marge évite une colonne à moitié vide.
const MAX_RENVOYES = 10
// Articles lus par flux : assez pour repérer un même sujet couvert par
// plusieurs sources, sans parser des jours d'archives.
const MAX_PAR_FLUX = 25
const DELAI_FLUX_MS = 6000

function extractTag(xml, tag) {
  const cdata = new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>`, 'i').exec(xml)
  if (cdata) return cdata[1].trim()
  const plain = new RegExp(`<${tag}[^>]*>([^<]*)<\\/${tag}>`, 'i').exec(xml)
  return plain ? plain[1].trim() : null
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

async function parseFeed({ url, source }) {
  const r = await fetch(url, {
    // Un flux qui ne répond pas ne doit pas bloquer toute la colonne
    signal: AbortSignal.timeout(DELAI_FLUX_MS),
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
  while ((match = itemRe.exec(xml)) !== null && items.length < MAX_PAR_FLUX) {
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
      // Date absente ou illisible → null (et non « maintenant », ce qui
      // faisait passer les articles non datés pour les plus frais)
      const ts = pubDate ? Date.parse(pubDate) : NaN
      items.push({
        // Titres parfois balisés (<b>, <em>) une fois les entités décodées
        title:       decodeEntities(title).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(),
        url:         lienSur,
        source,
        publishedAt: Number.isNaN(ts) ? null : new Date(ts).toISOString(),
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

  const results = await Promise.allSettled(feeds.map(f => parseFeed(f)))

  const allItems = []
  results.forEach(r => { if (r.status === 'fulfilled') allItems.push(...r.value) })

  if (allItems.length === 0) return res.status(502).json({ error: 'Aucun flux disponible' })

  const items = classerArticles(allItems.filter(a => a.title), category).slice(0, MAX_RENVOYES)
  res.json({ items })
}

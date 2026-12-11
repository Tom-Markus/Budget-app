/**
 * src/pages/News.jsx — News and markets
 * Terminal de veille & marchés : prix temps réel, météo, sentiment, actualités.
 */
import { useState, useEffect, useCallback, useMemo, Component } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { RefreshCw, Star } from 'lucide-react'
import { BarChart2, Brain, Cpu, FlaskConical, Globe2 } from 'lucide-react'
import { fetchNewsCategory, fetchMarkets, fetchStocks, clearNewsCache } from '../lib/newsApi'
import { repartirArticles } from '../lib/repartitionNews'
import { supabase } from '../lib/supabase'

import { GrapheModal }      from '../components/news/GrapheModal'
import { WidgetMeteo }     from '../components/news/WidgetMeteo'
import { WidgetFearGreed } from '../components/news/WidgetFearGreed'
import { WidgetFx }        from '../components/news/WidgetFx'
import { fetchWeather, fetchFearGreed, fetchFx } from '../lib/widgetsApi'
import { WidgetBceFed }    from '../components/news/WidgetBceFed'
import { WidgetPortfolio } from '../components/news/WidgetPortfolio'
import { WidgetMarche, SepGroupe } from '../components/news/BarreMarches'
import { ColonneNews, SectionFavoris } from '../components/news/ColonneNews'
import BoutonVerre from '../components/verre/BoutonVerre'
import PastilleVerre from '../components/verre/PastilleVerre'

// Error boundary : contient les crashes de GrapheModal pour ne pas tuer la page
class ModalBoundary extends Component {
  state = { dead: false }
  static getDerivedStateFromError() { return { dead: true } }
  componentDidCatch() { this.props.onError?.() }
  componentDidUpdate(prev) {
    if (prev.itemKey !== this.props.itemKey) this.setState({ dead: false })
  }
  render() { return this.state.dead ? null : this.props.children }
}

// ── Constantes ────────────────────────────────────────────────────────────────

const CATEGORIES = [
  { id: 'business',   label: 'Finance',                   labelCourt: 'Finance',  Icon: BarChart2    },
  { id: 'technology', label: 'Tech',                      labelCourt: 'Tech',     Icon: Cpu          },
  { id: 'science',    label: 'Sciences',                  labelCourt: 'Sciences', Icon: FlaskConical },
  { id: 'world',      label: 'Monde',                     labelCourt: 'Monde',    Icon: Globe2       },
  { id: 'ai',         label: 'Intelligence Artificielle', labelCourt: 'IA',       Icon: Brain        },
]

// Ordre des onglets sur mobile : IA juste après Tech
const CATEGORIES_MOBILE = ['business', 'technology', 'ai', 'science', 'world']
  .map(id => CATEGORIES.find(c => c.id === id))

// Onglets mobile : les catégories, puis Favoris (index = CATEGORIES_MOBILE.length)
const ONGLETS_MOBILE = [
  ...CATEGORIES_MOBILE.map(({ id, labelCourt, Icon }) => ({ id, label: labelCourt, Icon })),
  { id: 'favoris', label: 'Favoris', Icon: Star },
]

function fmt(val, dec = 0) {
  if (val == null) return null
  return val.toLocaleString('fr-BE', { minimumFractionDigits: dec, maximumFractionDigits: dec })
}

// ── Page principale ───────────────────────────────────────────────────────────

export default function News() {
  const [activeTab,      setActiveTab]      = useState(0)

  // Flèches / Début / Fin dans la barre d'onglets mobile (motif ARIA tablist)
  function naviguerOnglets(e) {
    const n = ONGLETS_MOBILE.length
    const cibles = { ArrowRight: (activeTab + 1) % n, ArrowLeft: (activeTab - 1 + n) % n, Home: 0, End: n - 1 }
    if (!(e.key in cibles)) return
    e.preventDefault()
    const i = cibles[e.key]
    setActiveTab(i)
    document.getElementById(`news-onglet-${ONGLETS_MOBILE[i].id}`)?.focus()
  }
  const [markets,        setMarkets]        = useState(null)
  const [marketsLoading, setMarketsLoading] = useState(true)
  const [newsData,       setNewsData]       = useState({})
  const [newsLoading,    setNewsLoading]    = useState(Object.fromEntries(CATEGORIES.map(c => [c.id, true])))
  const [newsError,      setNewsError]      = useState({})
  const [lastRefresh,    setLastRefresh]    = useState(null)
  const [refreshing,     setRefreshing]     = useState(false)
  const [chartItem,      setChartItem]      = useState(null)
  const [weather,        setWeather]        = useState(undefined)
  const [fg,             setFg]             = useState(undefined)
  const [fx,             setFx]             = useState(undefined)
  const [stocks,         setStocks]         = useState(null)

  // ── Favoris (localStorage + Supabase user_metadata pour sync multi-appareils)
  // Chaque écriture est horodatée (news_favoris_updated_at) : au chargement,
  // la version la plus RÉCENTE gagne — y compris une liste vide. Sans ça,
  // des favoris supprimés sur un appareil ressuscitaient depuis un autre.
  const [savedArticles, setSavedArticles] = useState(() => {
    try {
      const raw = localStorage.getItem('news_favoris')
      return raw ? JSON.parse(raw) : []
    } catch { return [] }
  })

  const savedUrls = useMemo(() => new Set(savedArticles.map(a => a.url)), [savedArticles])

  useEffect(() => {
    async function loadFavorisRemote() {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        const remote = user?.user_metadata?.news_favoris
        const remoteTs = Number(user?.user_metadata?.news_favoris_updated_at) || 0
        let localTs = 0
        try { localTs = Number(localStorage.getItem('news_favoris_updated_at')) || 0 } catch { /* ignore */ }
        if (Array.isArray(remote) && remoteTs > localTs) {
          setSavedArticles(remote)
          try {
            localStorage.setItem('news_favoris', JSON.stringify(remote))
            localStorage.setItem('news_favoris_updated_at', String(remoteTs))
          } catch { /* stockage indisponible */ }
        }
      } catch { /* silencieux */ }
    }
    loadFavorisRemote()
  }, [])

  const toggleSave = useCallback((article) => {
    setSavedArticles(prev => {
      // Seulement l'essentiel : les favoris vivent dans user_metadata, qui
      // voyage dans chaque jeton de session (score/raisons inutiles ici)
      const { title, url, source, publishedAt } = article
      const next = prev.some(a => a.url === url)
        ? prev.filter(a => a.url !== url)
        : [...prev, { title, url, source, publishedAt }]
      const ts = Date.now()
      // Persistance locale (instantanée)
      try {
        localStorage.setItem('news_favoris', JSON.stringify(next))
        localStorage.setItem('news_favoris_updated_at', String(ts))
      } catch { /* stockage indisponible */ }
      // Sync Supabase (cross-device) — asynchrone et silencieuse
      supabase.auth.updateUser({
        data: { news_favoris: next, news_favoris_updated_at: ts },
      }).catch(() => {})
      return next
    })
  }, [])

  const chargerMarches = useCallback(async () => {
    setMarketsLoading(true)
    try {
      const [m, s] = await Promise.all([fetchMarkets(), fetchStocks()])
      setMarkets(m)
      setStocks(s)
    } catch {
      setMarkets(null)
    } finally {
      setMarketsLoading(false)
    }
  }, [])

  const chargerNews = useCallback(async () => {
    const results = await Promise.allSettled(CATEGORIES.map(c => fetchNewsCategory(c.id)))
    const data = {}, errors = {}
    CATEGORIES.forEach((cat, i) => {
      if (results[i].status === 'fulfilled') data[cat.id] = results[i].value
      else errors[cat.id] = results[i].reason?.message || 'Erreur inconnue'
    })
    // Un article présent dans deux colonnes n'est gardé qu'une fois
    setNewsData(repartirArticles(data))
    setNewsError(errors)
    setLastRefresh(new Date())
  }, [])

  const chargerWidgets = useCallback(async () => {
    setWeather(undefined)
    setFg(undefined)
    setFx(undefined)
    const [w, f, x] = await Promise.all([fetchWeather(), fetchFearGreed(), fetchFx()])
    setWeather(w)
    setFg(f)
    setFx(x)
  }, [])

  useEffect(() => {
    const init = async () => {
      await Promise.all([chargerMarches(), chargerNews(), chargerWidgets()])
      setNewsLoading({})
    }
    init()
  }, [chargerMarches, chargerNews, chargerWidgets])

  const handleRefresh = useCallback(async () => {
    if (refreshing) return
    clearNewsCache()
    setRefreshing(true)
    setNewsLoading(Object.fromEntries(CATEGORIES.map(c => [c.id, true])))
    await Promise.all([chargerMarches(), chargerNews(), chargerWidgets()])
    setNewsLoading({})
    setRefreshing(false)
  }, [refreshing, chargerMarches, chargerNews, chargerWidgets])

  const widgetRows = useMemo(() => {
    const btc  = markets?.bitcoin
    const eth  = markets?.ethereum
    const sol  = markets?.solana
    const xrp  = markets?.ripple
    const bnb  = markets?.binancecoin
    const avax = markets?.avalanche
    const fmtS = (v, d = 2) => v != null ? fmt(v, d) : null
    return [
      // ── Ligne 1 : Crypto + Indices ───────────────────────────────────────
      [
        {
          key: 'crypto', label: 'Crypto',
          items: [
            { label: 'Bitcoin',  prix: fmtS(btc?.usd),  unite: '$', change: btc?.usd_24h_change  ?? null, coinId: 'bitcoin',     indexSymbol: null },
            { label: 'Ethereum', prix: fmtS(eth?.usd),  unite: '$', change: eth?.usd_24h_change  ?? null, coinId: 'ethereum',    indexSymbol: null },
            { label: 'Solana',   prix: fmtS(sol?.usd),  unite: '$', change: sol?.usd_24h_change  ?? null, coinId: 'solana',      indexSymbol: null },
            { label: 'XRP',      prix: fmtS(xrp?.usd),  unite: '$', change: xrp?.usd_24h_change  ?? null, coinId: 'ripple',      indexSymbol: null },
            { label: 'BNB',      prix: fmtS(bnb?.usd),  unite: '$', change: bnb?.usd_24h_change  ?? null, coinId: 'binancecoin', indexSymbol: null },
            { label: 'AVAX',     prix: fmtS(avax?.usd), unite: '$', change: avax?.usd_24h_change ?? null, coinId: 'avalanche-2', indexSymbol: null },
          ],
        },
        {
          key: 'indices', label: 'Indices',
          items: [
            { label: 'CAC 40',  prix: fmtS(markets?.cac40?.price), unite: 'pts', change: markets?.cac40?.change ?? null, coinId: null, indexSymbol: '^FCHI' },
            { label: 'S&P 500', prix: fmtS(markets?.sp500?.price), unite: 'pts', change: markets?.sp500?.change ?? null, coinId: null, indexSymbol: '^GSPC' },
            { label: 'BEL 20',  prix: fmtS(markets?.bel20?.price), unite: 'pts', change: markets?.bel20?.change ?? null, coinId: null, indexSymbol: '^BFX'  },
          ],
        },
      ],
      // ── Ligne 2 : Or + Actions ────────────────────────────────────────────
      [
        {
          key: 'or', label: 'Matières premières',
          items: [
            { label: 'Or (XAU)',      prix: fmtS(markets?.gold?.usd),   unite: '$',    change: markets?.gold?.usd_24h_change ?? null, coinId: 'pax-gold', indexSymbol: null  },
            { label: 'Pétrole (WTI)',   prix: fmtS(markets?.oil?.price,   2), unite: '$/b', change: markets?.oil?.change   ?? null, coinId: null, indexSymbol: 'CL=F' },
            { label: 'Pétrole (Brent)', prix: fmtS(markets?.brent?.price, 2), unite: '$/b', change: markets?.brent?.change ?? null, coinId: null, indexSymbol: 'BZ=F' },
          ],
        },
        {
          key: 'actions', label: 'Actions',
          items: [
            { label: 'NVIDIA',    prix: fmtS(stocks?.nvda?.price), unite: '$', change: stocks?.nvda?.change ?? null, coinId: null, indexSymbol: 'NVDA' },
            { label: 'Tesla',     prix: fmtS(stocks?.tsla?.price), unite: '$', change: stocks?.tsla?.change ?? null, coinId: null, indexSymbol: 'TSLA' },
            { label: 'Apple',     prix: fmtS(stocks?.aapl?.price), unite: '$', change: stocks?.aapl?.change ?? null, coinId: null, indexSymbol: 'AAPL' },
            { label: 'Oracle',    prix: fmtS(stocks?.orcl?.price), unite: '$', change: stocks?.orcl?.change ?? null, coinId: null, indexSymbol: 'ORCL' },
            { label: 'Microsoft', prix: fmtS(stocks?.msft?.price), unite: '$', change: stocks?.msft?.change ?? null, coinId: null, indexSymbol: 'MSFT' },
            { label: 'Meta',      prix: fmtS(stocks?.meta?.price), unite: '$', change: stocks?.meta?.change ?? null, coinId: null, indexSymbol: 'META' },
          ],
        },
      ],
    ]
  }, [markets, stocks])

  const heureRefresh = useMemo(() =>
    lastRefresh ? lastRefresh.toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit' }) : null,
    [lastRefresh]
  )

  return (
    <div className="space-y-5">

      {/* ── En-tête ── */}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-serif font-medium text-[31px] text-encre leading-none tracking-tight">
            News and markets
          </h1>
          <p className="font-sans mt-1 text-[14px]" style={{ color: 'var(--encre-tertiaire)' }}>
            {heureRefresh ? `Actualisé à ${heureRefresh} · Cache 15 min` : 'Chargement…'}
          </p>
        </div>
        <BoutonVerre
          onClick={handleRefresh}
          disabled={refreshing}
          aria-label="Actualiser les données"
          className="group shrink-0 gap-2"
        >
          <RefreshCw size={14} strokeWidth={1.75} className={refreshing ? 'animate-spin' : 'group-hover:text-or transition-colors duration-200'} aria-hidden="true" />
          Actualiser
        </BoutonVerre>
      </div>

      {/* ── Barre marchés ── */}
      {/* bg-nuit class = hook CSS pour le scope-fix dark mode (text-velin-clair reste clair) */}
      <div className="bg-nuit rounded-xl overflow-hidden relative" style={{ background: 'var(--nuit)' }}>
        <span
          className="absolute bottom-0 left-0 right-0 h-px pointer-events-none"
          style={{ background: 'var(--gradient-signature)' }}
          aria-hidden="true"
        />

        <div className="px-5 pt-3 pb-2 border-b flex items-center gap-2" style={{ borderColor: 'rgba(241,236,224,0.08)' }}>
          <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-60" style={{ background: 'var(--vert)' }} />
            <span className="relative inline-flex rounded-full h-1.5 w-1.5" style={{ background: 'var(--vert)' }} />
          </span>
          <span className="text-[10px] uppercase tracking-[0.22em] font-sans font-medium" style={{ color: 'rgba(241,236,224,0.35)' }}>
            Marchés — temps réel
          </span>
        </div>

        {widgetRows.map((groups, rowIdx) => (
          <div key={rowIdx} className={`relative ${rowIdx > 0 ? 'border-t' : ''}`} style={rowIdx > 0 ? { borderColor: 'rgba(241,236,224,0.08)' } : {}}>
            <div
              className="absolute left-0 top-0 bottom-0 w-6 pointer-events-none z-10"
              style={{ background: 'linear-gradient(to right, var(--nuit), transparent)' }}
              aria-hidden="true"
            />
            <div
              className="absolute right-0 top-0 bottom-0 w-6 pointer-events-none z-10"
              style={{ background: 'linear-gradient(to left, var(--nuit), transparent)' }}
              aria-hidden="true"
            />
            <div className="overflow-x-auto scrollbar-none flex">
              <div className="flex min-w-max px-4 mx-auto">
                {groups.map((group, gi) => (
                  <div key={group.key} className="flex shrink-0">
                    {gi > 0 && <SepGroupe label={group.label} />}
                    {group.items.map(w => (
                      <WidgetMarche
                        key={w.label}
                        loading={marketsLoading}
                        {...w}
                        onChartClick={setChartItem}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Widgets — ligne 1 : 3 petits (même hauteur) ── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
        <WidgetMeteo weather={weather} />
        <WidgetBceFed />
        <WidgetFearGreed fg={fg} />
      </div>

      {/* ── Widgets — ligne 2 : convertisseur pleine largeur ── */}
      <WidgetPortfolio markets={markets} loading={marketsLoading} />

      {/* ── Widgets — ligne 3 : taux de change pleine largeur ── */}
      <WidgetFx fx={fx} />

      {/* ── Onglets mobile : capsule de verre liquide posée sur le fond doré
             (motif de SousOnglets.jsx : tablist, flèches du clavier).
             Pas collée en haut : 3 à 5 articles par catégorie, rien ne
             défilerait dessous. Pastille mesurée dans cette barre
             (docs/verre-liquide.md). Sombre : texte 11 px un peu plus clair
             que l'encre secondaire, sinon trop pâle sur le verre. ── */}
      <div className="md:hidden">
        <div
          role="tablist"
          aria-label="Catégories d'articles"
          onKeyDown={naviguerOnglets}
          className="verre-liquide flex gap-0.5 p-[3px] rounded-full"
        >
          <PastilleVerre actif={activeTab} />
          {ONGLETS_MOBILE.map(({ id, label, Icon }, i) => {
            const actif = activeTab === i
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={`news-onglet-${id}`}
                aria-selected={actif}
                data-pastille={actif ? 'actif' : 'option'}
                aria-controls="news-panneau"
                tabIndex={actif ? 0 : -1}
                onClick={() => setActiveTab(i)}
                className={`relative flex-1 min-w-0 min-h-[52px] flex flex-col items-center justify-center gap-1
                  rounded-full text-[11px] font-sans font-medium transition-colors duration-300 ease-noble
                  focus-visible:outline-offset-[-2px]
                  ${actif ? 'text-encre' : 'text-encre-secondaire [[data-theme=dark]_&]:text-encre/85 hover:text-encre'}`}
              >
                <Icon
                  size={15}
                  strokeWidth={actif ? 2 : 1.5}
                  fill={id === 'favoris' && actif ? 'currentColor' : 'none'}
                  className={`relative ${actif ? 'text-or' : ''}`}
                  aria-hidden="true"
                />
                <span className="relative truncate max-w-full px-0.5">{label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* ── Grille desktop ── */}
      <div className="hidden md:grid grid-cols-2 gap-4 items-start">
        {CATEGORIES.map((cat, i) => (
          <ColonneNews
            key={cat.id}
            className={i === CATEGORIES.length - 1 && CATEGORIES.length % 2 !== 0 ? 'col-span-2' : ''}
            category={cat}
            articles={newsData[cat.id] || []}
            loading={!!newsLoading[cat.id]}
            error={newsError[cat.id] || null}
            savedUrls={savedUrls}
            onToggleSave={toggleSave}
          />
        ))}
      </div>

      {/* ── Section favoris desktop (en dessous de la grille) ── */}
      {savedArticles.length > 0 && (
        <div className="hidden md:block">
          <SectionFavoris articles={savedArticles} onToggleSave={toggleSave} />
        </div>
      )}

      {/* ── Colonne active mobile ── */}
      <div
        className="md:hidden"
        id="news-panneau"
        role="tabpanel"
        aria-labelledby={`news-onglet-${ONGLETS_MOBILE[activeTab].id}`}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
          >
            {activeTab === CATEGORIES_MOBILE.length ? (
              savedArticles.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-16 text-center">
                  <Star size={32} strokeWidth={1.5} className="text-or/30" aria-hidden="true" />
                  <p className="font-serif italic text-encre-secondaire">Aucun article sauvegardé</p>
                  <p className="text-sm text-encre-tertiaire">
                    Clique sur l'étoile d'un article pour le retrouver ici.
                  </p>
                </div>
              ) : (
                <SectionFavoris articles={savedArticles} onToggleSave={toggleSave} />
              )
            ) : (
              <ColonneNews
                category={CATEGORIES_MOBILE[activeTab]}
                articles={newsData[CATEGORIES_MOBILE[activeTab].id] || []}
                loading={!!newsLoading[CATEGORIES_MOBILE[activeTab].id]}
                error={newsError[CATEGORIES_MOBILE[activeTab].id] || null}
                savedUrls={savedUrls}
                onToggleSave={toggleSave}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* ── Modal graphe prix ── */}
      <ModalBoundary itemKey={chartItem?.label} onError={() => setChartItem(null)}>
        <AnimatePresence>
          {chartItem && (
            <GrapheModal
              key="chart-modal"
              item={chartItem}
              onClose={() => setChartItem(null)}
            />
          )}
        </AnimatePresence>
      </ModalBoundary>

    </div>
  )
}

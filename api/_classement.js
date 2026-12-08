// Classement des actualités par importance (le préfixe « _ » empêche Vercel
// d'exposer ce fichier comme une route).
//
// Deux étages :
//   1. scorerTitre()     → note d'importance 0–100 d'UN article, à partir de
//                          son titre, de son URL et de sa catégorie.
//   2. classerArticles() → regroupe les articles qui parlent du même sujet
//                          (plusieurs sources = sujet plus important), retire
//                          les doublons, mêle importance et fraîcheur, puis
//                          trie en évitant qu'une seule source monopolise la
//                          colonne.
//
// Tout est déterministe et sans appel réseau : testable avec `npm test`.

// ── Seuils des pastilles ───────────────────────────────────────────────────
export const SEUIL_CRITIQUE  = 60
export const SEUIL_IMPORTANT = 38

// ── Normalisation ──────────────────────────────────────────────────────────
// Minuscules, accents retirés, apostrophes typographiques unifiées,
// possessifs retirés (« Apple’s » → « apple »), ponctuation → espace.
// Les nombres sont préservés : « 1,200 » → « 1200 », « $1.2bn » intact.
export function normaliser(titre) {
  return ' ' + String(titre ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/'s\b/g, '')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')         // séparateur de milliers
    .replace(/(\d)[.,](\d)/g, '$1§$2')          // décimale protégée
    .replace(/[^a-z0-9$€£%§&\s]/g, ' ')
    .replace(/§/g, '.')
    .replace(/\s+/g, ' ')
    .trim() + ' '
}

// ── Lexique des événements ─────────────────────────────────────────────────
// [regex sur le titre normalisé, poids, famille, raison affichée]
// Le poids mesure la gravité / portée de l'événement en lui-même.
const SIGNAUX = [
  // Conflits & sécurité
  [/\b(invades?|invaded|invasion|annex(es|ed|ation)?)\b/,                     40, 'conflit', 'invasion'],
  [/(?<!price |culture |console |bidding |talent |format |star |streaming |browser |flame |cola |turf |words? )\bwars?\b(?! of words)/, 30, 'conflit', 'guerre'],
  [/\b(air ?strikes?|drone (strikes?|attacks?)|missile(s| strikes?| attacks?)?|bombing|bombard\w*|shelling|rockets? fire)\b/, 32, 'conflit', 'frappes'],
  [/\b(strikes?|struck)\b/,                                                    16, 'conflit', 'frappe / grève'],
  [/\b(ceasefire|truce|peace (deal|talks|plan|agreement|accord))\b/,          30, 'conflit', 'cessez-le-feu'],
  [/\b(troops|army|military|forces|soldiers|offensive|front ?line|mobilis\w*|mobiliz\w*)\b/, 18, 'conflit', 'militaire'],
  [/\b(exchange fire|open(s|ed)? fire|border clash\w*|clashes|gunfire|skirmish\w*)\b/, 28, 'conflit', 'affrontements'],
  [/\bnuclear\b/,                                                              24, 'conflit', 'nucléaire'],
  [/\b(coup|martial law|assassinat\w*)\b/,                                     42, 'conflit', 'coup / assassinat'],
  [/\b(terror\w*|mass shooting|gunman|gunmen)\b/,                              32, 'conflit', 'attentat'],
  [/\b(attacks?|attacked)\b/,                                                 18, 'conflit', 'attaque'],
  [/\bshooting\b/,                                                             16, 'conflit', 'fusillade'],
  [/\b(hostages?|kidnapp\w*|abduct\w*)\b/,                                     24, 'conflit', 'otages'],
  [/\b(genocide|war crimes?|massacre|ethnic cleansing|atrocit\w*)\b/,          38, 'conflit', 'crimes de guerre'],
  [/\b(escalat\w*|expels?|expelled|seizes?|seized)\b/,                           18, 'conflit', 'escalade'],
  [/\b(freed|rescued|released hostages?)\b/,                                   14, 'conflit', 'libération'],
  [/\bsanctions?\b/,                                                           24, 'conflit', 'sanctions'],
  [/\b(protests?|protesters|riots?|unrest|uprising|crackdown)\b/,              18, 'conflit', 'manifestations'],
  [/\b(thousands|tens of thousands|hundreds of thousands|millions) (of \w+ )?(protest\w*|march\w*|rall(y|ies|ied)|flee|fled|evacuat\w*|displaced|without power|at risk|face|facing|need)\b/, 28, 'catastrophe', 'population touchée'],
  [/\bdeath toll\b/,                                                           30, 'catastrophe', 'bilan humain'],

  // Catastrophes
  [/\b(earthquake|quake|tsunami)\b/,                                           36, 'catastrophe', 'séisme'],
  [/\b(storms?|hurricane|typhoon|cyclone|tornado(es)?|floods?|flooding|wildfires?|heatwave|landslides?|volcan\w*|eruption)\b/, 24, 'catastrophe', 'catastrophe naturelle'],
  [/\b(famine|starvation)\b/,                                                  32, 'catastrophe', 'famine'],
  [/\b(plane crash|air crash|derail\w*|explosion|blast|building collapse)\b/,  22, 'catastrophe', 'accident'],
  [/\b(crisis|crises|emergency)\b/,                                           16, 'politique', 'crise'],
  [/\bstate of emergency\b/,                                                   32, 'catastrophe', "état d'urgence"],

  // Santé
  [/\b(pandemic|epidemic)\b/,                                                  34, 'sante', 'pandémie'],
  [/\b(outbreak|bird flu|h5n1|ebola|measles|mpox|cholera|marburg)\b/,          24, 'sante', 'épidémie'],
  [/\bcovid\b/,                                                                14, 'sante', 'covid'],
  [/\bvaccines?\b/,                                                            12, 'sante', 'vaccin'],

  // Macro-économie
  [/\b(recession|stagflation|depression)\b/,                                   30, 'economie', 'récession'],
  [/\b(inflation|deflation|cpi)\b/,                                            22, 'economie', 'inflation'],
  [/\binterest rates?\b|\brates? (cut|cuts|hike|hikes|rise|decision)\b|\b(cuts?|raises?|holds?|hikes?|keeps?|lowers?) (interest )?rates\b/, 30, 'economie', 'taux directeurs'],
  [/\b(gdp|unemployment|jobless|jobs report|payrolls|economic growth)\b/,      18, 'economie', 'conjoncture'],
  [/\b(tariffs?|trade (war|deal|talks|deficit)|export (controls?|curbs?|bans?)|import duties)\b/, 28, 'economie', 'commerce mondial'],
  [/\b(oil prices?|crude|brent|oil (supply|output|facility|field)|gas prices?|energy prices?|opec)\b/,                        22, 'economie', 'énergie'],
  [/\b(budget|taxes|tax (rise|rises|cut|cuts|hike)|pensions?|national debt|deficit)\b/, 14, 'economie', 'budget / fiscalité'],
  [/\b(bailout|bank run|debt default|defaults? on|sovereign debt)\b/,          34, 'economie', 'crise financière'],

  // Marchés
  [/\b(stock market|stocks|shares|markets?|wall street|ftse|dow jones|s&p|nasdaq|bel ?20|cac ?40|dax|bond yields?|bonds|treasur(y|ies))\b/, 10, 'marches', 'marchés'],
  [/\b(plunges?|plunged|plummet\w*|tumbles?|tumbled|slumps?|slumped|sell ?off|rout|soars?|soared|surges?|surged|jumps?|jumped|sinks?|sank|skyrocket\w*)\b/, 18, 'marches', 'mouvement de marché'],
  [/\b(market crash|stocks? crash\w*|markets? crash\w*|meltdown|bear market)\b/, 26, 'marches', 'krach'],
  [/\b(bitcoin|crypto\w*|ethereum|stablecoins?)\b/,                            10, 'marches', 'crypto'],

  // Entreprises
  [/\b(acquires?|acquired|acquisition|takeover|buyout|mergers?|merges?|to buy|buys|bought)\b/, 24, 'entreprises', 'rachat / fusion'],
  [/\b(ipo|goes public|stock market debut|files to go public)\b/,              22, 'entreprises', 'introduction en bourse'],
  [/\b(valuation|valued at)\b/,                                               8, 'entreprises', 'valorisation'],
  [/\b(invests?|investing|investment|stake)\b/,                               14, 'entreprises', 'investissement'],
  [/\b(poach\w*|hires?|hired|joins|defects?|talent war)\b/,                   14, 'entreprises', 'transfert de talents'],
  [/\b(raises?|raised|raising) [$€£]|\b(funding round|seed round|series [a-f])\b/, 14, 'entreprises', 'levée de fonds'],
  [/\b(bankrupt\w*|insolven\w*|chapter 11|(goes|enters|collapses?) into administration|collapses?|collapsed)\b/, 34, 'entreprises', 'faillite / effondrement'],
  [/\b(layoffs?|lay(s|ing)? off|laid off|job cuts|cuts? \d+ jobs|axes? \d+ jobs|\d+ jobs (at risk|cut|lost)|redundanc\w*)\b/, 24, 'entreprises', 'licenciements'],
  [/\b(resigns?|resigned|resignation|steps? down|stepped down|ousted|sacked|quits|fires (its |the )?(ceo|chief|boss|head))\b/, 24, 'politique', 'démission'],
  [/\b(profit warning|(beats?|miss(es|ed)?) (expectations|estimates|forecasts)|record (profits?|revenue|sales|loss))\b/, 18, 'entreprises', 'résultats'],
  [/\b(profits?|revenue|earnings|quarterly results)\b/,                        8, 'entreprises', 'résultats'],
  [/\b(recalls?|recalled)\b/,                                                  16, 'entreprises', 'rappel produit'],
  [/\b(shuts? down|shut down|shutting down|closes? (all|its))\b/,              16, 'entreprises', 'fermeture'],
  [/\b(outage|goes down|went down)\b/,                                         20, 'tech', 'panne'],

  // Justice & régulation
  [/\b(sues|sued|suing|lawsuit|class action)\b/,                               20, 'justice', 'procès'],
  [/\b(convicted|sentenced|guilty|indicted|charged|arrests?|arrested|arrest warrant|jailed|detained)\b/, 24, 'justice', 'justice pénale'],
  [/\b(court|judge|ruling|rules|verdict|supreme court)\b/,                     12, 'justice', 'décision de justice'],
  [/\b(fined?|fines|penalt(y|ies))\b/,                                         20, 'justice', 'amende'],
  [/\b(antitrust|monopoly|competition (probe|watchdog|authority)|regulators?|regulation|ai act|digital markets act|dma|dsa|gdpr)\b/, 22, 'justice', 'régulation'],
  [/\b(bans?|banned|banning|blocks?|blocked)\b/,                               18, 'justice', 'interdiction'],
  [/\b(probe|investigation|investigates?|inquiry)\b/,                          14, 'justice', 'enquête'],
  [/\bexecutive orders?\b/,                                                    24, 'politique', 'décret'],

  // Politique
  [/\b(elections?|re ?elected|elected|referendum|wins? (vote|presidency|majority))\b/, 20, 'politique', 'élections'],
  [/\b(impeach\w*|no confidence|confidence vote|loses? (a )?vote|government (collapses?|falls?|fell)|toppled|snap election|dissolves? parliament|falls? from power)\b/, 36, 'politique', 'crise politique'],
  [/\b(far right|far left|populists?|hard right)\b/,                           14, 'politique', 'extrêmes'],
  [/\b(summit|talks|meets|meeting)\b/,                                         14, 'politique', 'sommet / négociations'],
  [/\b(deal|agreement|accord|treaty|pact)\b/,                                  12, 'politique', 'accord'],
  [/\b(warns?|warned|warning)\b/,                                              8, 'politique', 'avertissement'],

  // Tech & IA
  [/\b(launch(es|ed)?(?! (an? )?(\w+ )?(attacks?|strikes?|offensive|missiles?|drones?|rockets?|invasion|raids?))|unveil(s|ed)?|releases?|released|introduc(es|ed|ing)|debuts?|rolls? out|rolled out|announces?|announced|ships)\b/, 16, 'tech', 'lancement'],
  [/\b(gpt|claude|gemini|llama|grok|mistral|deepseek|qwen|sora|veo|kimi|phi)\s?(\d+(\.\d+)?|r\d|v\d)\b|\bo[1345]( mini| pro)?\b/, 24, 'tech', 'nouveau modèle IA'],
  [/\b(open sources?|open sourced|open weights?|open model)\b/,                16, 'tech', 'open source'],
  [/\b(agi|superintelligence|frontier model)\b/,                               20, 'tech', 'IA de pointe'],
  [/\b(benchmarks?|state of the art|outperforms?|surpasses)\b/,                12, 'tech', 'performance'],
  [/\b(chips?|semiconductors?|gpus?|data cent(er|re)s?)\b/,                    10, 'tech', 'puces / data centers'],
  [/\b(data breach|breach|hack(ed|ers?|ing)?|cyber ?attacks?|ransomware|leak(ed|s)?|vulnerabilit\w*|zero day|spyware|malware)\b/, 24, 'tech', 'cybersécurité'],
  [/\b(global outage|crashes (millions|thousands)|millions of (computers|devices|users|customers|people))\b/, 22, 'tech', 'incident massif'],

  // Science & climat
  [/\b(breakthrough|first ever|world first|for the first time|landmark)\b/,    22, 'science', 'percée'],
  [/\b(signs? of life|alien life|extraterrestrial|habitable)\b/,               30, 'science', 'vie extraterrestre'],
  [/\b(hottest|warmest) (year|month|day|summer|decade) (on record|ever)\b/,   30, 'science', 'record climatique'],
  [/\b(on record|record (high|low|levels?)|record breaking|all time (high|low))\b/, 14, 'record', 'record'],
  [/\b(discover(y|ies|ed|s)?|scientists find|study finds|researchers find)\b/, 8, 'science', 'découverte'],
  [/\b(fusion|quantum|black holes?|exoplanets?|dark matter|gene editing|crispr|alzheimer\w*|dementia|cancer|cure)\b/, 16, 'science', 'recherche de pointe'],
  [/\b(climate change|global warming|emissions|net zero|cop ?\d+|ipcc|record temperatures?|hottest|warmest|carbon dioxide|co2|sea ice|ice sheets?|glaciers?|arctic|antarctic\w*)\b/, 20, 'science', 'climat'],
  [/\b(extinct\w*|endangered|biodiversity|coral bleaching)\b/,                 12, 'science', 'biodiversité'],
  [/\b(nasa|esa|spacex|rocket|asteroid|telescope|space station|starship|moon landing|mars mission|voyager|hubble|james webb|artemis|probe lands?)\b/, 10, 'science', 'spatial'],
  [/\b(lost contact|loses contact|goes silent|goes dark|out of control)\b/,     18, 'science', 'perte de contact'],
]

// ── Entités : de qui / de quoi parle l'article ─────────────────────────────
// Le poids reflète la portée mondiale (ou la pertinence pour un lecteur belge).
// Les entités d'un même groupe ne se cumulent pas (OpenAI + ChatGPT = 1).
// `brut: true` → recherche sensible à la casse sur le titre original
// (sigles ambigus en minuscules : « US » ≠ « us », « Fed » ≠ « fed up »).
const ENTITES = [
  // Belgique & Europe — pertinence directe pour le lecteur
  { re: /\b(belgium|belgian|brussels|flanders|flemish|wallonia|antwerp|de wever|bel ?20|ab inbev|kbc|proximus|ucb)\b/, poids: 24, groupe: 'belgique' },
  { re: /\b(european union|european commission|eurozone|euro zone|von der leyen|european parliament|european central bank|ecb|lagarde)\b/, poids: 24, groupe: 'ue' },
  { re: /\b(EU|EU's)\b/, brut: true, poids: 22, groupe: 'ue' },
  { re: /\b(europe|european)\b/, poids: 14, groupe: 'ue' },

  // Puissances & dirigeants
  { re: /(?<![\w.])(US|U\.S\.?|USA|America)(?!\w)/, brut: true, poids: 20, groupe: 'usa' },
  { re: /\b(united states|american|washington|white house|pentagon|congress|senate|trump|vance)\b/, poids: 20, groupe: 'usa' },
  { re: /\b(china|chinese|beijing|xi jinping)\b/, poids: 22, groupe: 'chine' },
  { re: /\b(russia|russian|moscow|kremlin|putin)\b/, poids: 22, groupe: 'russie' },
  { re: /\b(ukraine|ukrainian|kyiv|kiev|zelensky\w*)\b/, poids: 20, groupe: 'ukraine' },
  { re: /\b(nato|united nations|security council|g7|g20|imf|world bank|world health organization|wto|opec)\b/, poids: 20, groupe: 'institutions' },
  { re: /\b(UN|WHO)\b/, brut: true, poids: 18, groupe: 'institutions' },
  { re: /\b(federal reserve|powell|bank of england|bank of japan|central bank)\b/, poids: 20, groupe: 'banques-centrales' },
  { re: /\bFed\b/, brut: true, poids: 20, groupe: 'banques-centrales' },
  { re: /\b(israel|israeli|gaza|hamas|hezbollah|west bank|netanyahu|palestin\w*)\b/, poids: 20, groupe: 'proche-orient' },
  { re: /\b(iran|iranian|tehran)\b/, poids: 20, groupe: 'iran' },
  { re: /\b(taiwan|taiwanese|north korea|kim jong)\b/, poids: 20, groupe: 'asie-tensions' },
  { re: /\b(france|french|macron|paris|germany|german|berlin|merz|britain|british|london|starmer|italy|spain|poland|netherlands|dutch)\b/, poids: 14, groupe: 'europe-pays' },
  { re: /\b(UK)\b/, brut: true, poids: 14, groupe: 'europe-pays' },
  { re: /\b(islamic state|isis|al qaeda|al shabaab|boko haram|houthis?)\b/, poids: 18, groupe: 'terrorisme' },
  { re: /\b(india|indian|modi|japan|japanese|pakistan|syria|turkey|saudi|venezuela|sudan|lebanon|yemen|afghanistan|taliban|mexico|canada|brazil)\b/, poids: 12, groupe: 'monde-pays' },

  // IA
  { re: /\b(openai|chatgpt|sam altman|gpt\s?\d*|sora)\b/, poids: 22, groupe: 'openai' },
  { re: /\b(anthropic|claude)\b/, poids: 22, groupe: 'anthropic' },
  { re: /\b(deepmind|gemini)\b/, poids: 22, groupe: 'google' },
  { re: /\b(deepseek|mistral|xai|grok|meta ai|llama|hugging face|perplexity|qwen|alibaba|midjourney|stability ai)\b/, poids: 16, groupe: 'ia-autres' },

  // Big tech & marchés
  { re: /\b(nvidia|jensen huang)\b/, poids: 22, groupe: 'nvidia' },
  { re: /\b(apple|iphone|tim cook)\b/, poids: 20, groupe: 'apple' },
  { re: /\b(microsoft|satya nadella|azure)\b/, poids: 20, groupe: 'microsoft' },
  { re: /\b(google|alphabet|sundar pichai|youtube)\b/, poids: 20, groupe: 'google' },
  // « Windows » (produit) seulement avec majuscule : « smash windows » ≠ Microsoft
  { re: /\bWindows\b/, brut: true, poids: 20, groupe: 'microsoft' },
  // ni la forêt amazonienne, ni une méta-analyse
  { re: /\b(amazon(?! (rainforest|river|basin|forest|jungle|region|tribe))|aws)\b/, poids: 18, groupe: 'amazon' },
  { re: /\b(meta(?! analys\w*)|facebook|instagram|whatsapp|zuckerberg)\b/, poids: 18, groupe: 'meta' },
  { re: /\b(tesla|elon musk|musk|spacex|starlink)\b/, poids: 18, groupe: 'musk' },
  { re: /\b(tsmc|asml|intel|amd|samsung|qualcomm|broadcom)\b/, poids: 14, groupe: 'semi' },
  { re: /\bArm\b/, brut: true, poids: 14, groupe: 'semi' },
  { re: /\b(bitcoin|ethereum)\b/, poids: 14, groupe: 'crypto' },
  { re: /\b(boeing|airbus|volkswagen|stellantis|exxon|jpmorgan|goldman sachs|blackrock|berkshire)\b/, poids: 12, groupe: 'grandes-entreprises' },
  // « shell » (obus) et « bp » en minuscules sont ambigus
  { re: /\b(BP|Shell)\b/, brut: true, poids: 12, groupe: 'grandes-entreprises' },
  { re: /\bnasa\b/, poids: 12, groupe: 'spatial' },
  { re: /\bESA\b/, brut: true, poids: 12, groupe: 'spatial' },
]

// ── Pénalités : formats et thèmes qui ne sont pas de « l'actualité forte » ─
const PENALITES = [
  // Sport : le flux Monde/Business BBC en contient régulièrement
  [/\b(football|cricket|wickets?|premier league|champions league|world cup|euros? 20\d\d|olympics?|olympic|grand prix|formula (one|1)|f1|tennis|wimbledon|golf|nba|nfl|rugby|six nations|tour de france|striker|midfielder|goalkeeper|transfer window|semi final|quarter final|hat trick|test match|derby)\b/, 40, 'sport'],
  [/\b\d{1,2} \d{1,2} (win|draw|defeat|victory|loss)\b/, 30, 'sport'],
  // Divertissement / art de vivre
  [/\b(recipes?|celebrit\w*|horoscope|red carpet|box office|album|playlist|crossword|wordle|quiz|puzzle|wedding|fashion week|royal baby|tv show|netflix series|reality tv|eurovision)\b/, 28, 'divertissement'],
  // Formats non-news
  [/^ (watch|video|listen|podcast|in pictures|pictures|quiz|photos?|gallery)\b/, 16, 'format vidéo / photo'],
  [/\b(podcast|newsletter|week in review|this week in|the download|weekly roundup|livestream)\b/, 18, 'récapitulatif'],
  [/^ (how to|how do|what is|what are|who is|why do|why does|why is|why are|explainer)\b/, 10, 'explicatif'],
  [/\b(obituary|hands on|first look|tips for|guide to|things to know|everything we know|tested and reviewed)\b/, 12, 'test / guide'],
]

// Formats signalés par la ponctuation du titre original (« Review: … »,
// « … | Letters ») : la normalisation les effacerait.
const PENALITES_BRUTES = [
  [/^\s*(review|opinion|comment|analysis|letters?|editorial|the guardian view)\s*[:|–—-]/i, 12, 'opinion / test'],
  [/[|–—-]\s*(letters?|opinion|editorial|review|podcast|video|quiz|in pictures)\s*$/i,     12, 'opinion / test'],
  [/\?\s*$/, 6, 'question'],
]

// Promotions : jamais de pastille, rangées en bas.
// « deal » seul est exclu (trade deal, peace deal…) : seulement ses formes
// commerciales (« best deals », « deal of the day », « 30% off »…).
const PROMO_RE = /\b(prime (big deal )?day|black friday|cyber monday|best \w* ?deals|deals? (on|of the day|alert)|early deals|(up to |save )\d+% off|\d+% off (at|with|code|coupon|everything|sitewide)|save (up to )?[$€£]\d+|flash sale|coupons?|promo codes?|gift guides?|best (\w+ ){0,3}(to buy|for \d{4}|of \d{4}|under \$?\d+)|buying guide)\b/

// Rubriques identifiables dans l'URL (plus fiable que le titre)
const URL_RUBRIQUES = [
  [/\/(sport|football|cricket|tennis|formula1|golf|rugby-union|rugby-league|cycling|athletics)\//, 40, 'sport'],
  [/\/(lifeandstyle|fashion|food|travel|tv-and-radio|film|music|books|games|culture|stage|artanddesign|wellness|gear\/review)\//, 25, 'rubrique loisirs'],
  [/\/(commentisfree|opinion|podcasts?|newsletters?)\//, 14, 'opinion / podcast'],
  [/\/(gallery|video|videos|av|in-pictures)\//, 10, 'vidéo / photo'],
  [/\/(reviews?\/|best-|deals?[/-])/, 30, 'test / bons plans'],
]
const URL_LIVE = /\/(live|live-news)\//

// Sources primaires : annonces de première main (posts officiels)
const SOURCES_PRIMAIRES = new Set(['OpenAI', 'Google AI'])

// Pondération des familles selon la colonne : une même info n'a pas le même
// poids dans « Monde » (géopolitique d'abord) et dans « IA » (tech d'abord).
const FAMILLES = {
  world:      { conflit: 1.2,  catastrophe: 1.15, politique: 1.1,  sante: 1.05, economie: 0.95, marches: 0.75, entreprises: 0.7,  justice: 1,   tech: 0.75, science: 0.85 },
  business:   { conflit: 0.9,  catastrophe: 0.85, politique: 0.95, sante: 0.8,  economie: 1.2,  marches: 1.2,  entreprises: 1.15, justice: 1.05, tech: 0.9, science: 0.6  },
  technology: { conflit: 0.75, catastrophe: 0.7,  politique: 0.85, sante: 0.75, economie: 0.95, marches: 1,    entreprises: 1.1,  justice: 1.1, tech: 1.2,  science: 0.95 },
  ai:         { conflit: 0.7,  catastrophe: 0.6,  politique: 0.85, sante: 0.7,  economie: 0.9,  marches: 0.95, entreprises: 1.1,  justice: 1.1, tech: 1.25, science: 1    },
  science:    { conflit: 0.8,  catastrophe: 1.1,  politique: 0.8,  sante: 1.2,  economie: 0.7,  marches: 0.6,  entreprises: 0.7,  justice: 0.8, tech: 1,    science: 1.35 },
}

// ── Grandeurs chiffrées ────────────────────────────────────────────────────
const MULT_MONTANT = { tn: 1e12, trillion: 1e12, bn: 1e9, billion: 1e9, m: 1e6, mn: 1e6, million: 1e6 }

/** Plus gros montant cité (en unités monétaires), ou 0. */
export function montantMax(t) {
  let max = 0
  const avecDevise = /[$€£]\s?(\d+(?:\.\d+)?)\s?(tn|trillion|bn|billion|mn|million|m)\b/g
  const sansDevise = /\b(\d+(?:\.\d+)?)\s?(trillion|billion)\b/g
  for (const re of [avecDevise, sansDevise]) {
    for (const m of t.matchAll(re)) max = Math.max(max, parseFloat(m[1]) * MULT_MONTANT[m[2]])
  }
  return max
}

function pointsMontant(v) {
  if (v >= 1e12)  return 24
  if (v >= 1e11)  return 18
  if (v >= 1e10)  return 14
  if (v >= 1e9)   return 8
  if (v >= 1e8)   return 5
  return 0
}

const MOTS_NOMBRE = { dozens: 24, scores: 24, hundreds: 200, thousands: 2000, millions: 2e6 }

/** Nombre de victimes cité (morts ; blessés comptés pour moitié), ou 0. */
export function victimes(t) {
  let max = 0
  const nb = s => MOTS_NOMBRE[s] ?? parseInt(s, 10)
  const morts = /\b(\d+|dozens|scores|hundreds|thousands)\s+(?:\w+\s+){0,2}?(?:are\s+|were\s+|have been\s+)?(killed|dead|die|died|deaths|feared dead)\b/g
  const tue   = /\bkill(?:s|ing|ed)?\s+(?:at least\s+|more than\s+|over\s+)?(\d+|dozens|scores|hundreds|thousands)\b/g
  const bless = /\b(\d+|dozens|hundreds|thousands)\s+(?:\w+\s+){0,2}?(?:are\s+|were\s+)?(injured|wounded|hurt)\b/g
  for (const m of t.matchAll(morts)) max = Math.max(max, nb(m[1]))
  for (const m of t.matchAll(tue))   max = Math.max(max, nb(m[1]))
  for (const m of t.matchAll(bless)) max = Math.max(max, nb(m[1]) / 2)
  return max
}

// Ampleur ajoutée au score (en plus du signal « victimes » de base)
function pointsVictimes(n) {
  if (n >= 1000) return 30
  if (n >= 100)  return 26
  if (n >= 20)   return 22
  if (n >= 10)   return 18
  if (n >= 5)    return 14
  if (n >= 1)    return 8
  return 0
}

/** Magnitude de séisme citée (« magnitude 7.8 », « 6.1-magnitude »). */
function pointsMagnitude(t) {
  const m = /\bmagnitude (\d(?:\.\d)?)\b|\b(\d\.\d) magnitude\b/.exec(t)
  const v = m ? parseFloat(m[1] ?? m[2]) : 0
  if (v >= 7) return 14
  if (v >= 6) return 7
  return 0
}

/** Ampleur humaine hors victimes : « 50 million customers », « 2m users ». */
function pointsPersonnesTouchees(t) {
  const m = /\b(\d+(?:\.\d+)?)\s?(million|billion|m|bn)\s(?:\w+\s)?(users|customers|people|accounts|records|households|patients|passwords|children)\b/.exec(t)
  if (!m) return 0
  const n = parseFloat(m[1]) * (m[2].startsWith('b') ? 1e9 : 1e6)
  return n >= 1e8 ? 16 : n >= 1e7 ? 12 : 8
}

// Annonce au conditionnel / au futur : moins solide qu'un fait accompli
const SPECULATIF_RE = /\b(to meet|plans? to|planning to|could|might|considers?|considering|weighs?|weighing|mulls?|expected to|threatens? to|proposes?|calls for|urges?|eyes|in talks to|seeks? to)\b/

// « Ukraine war: The farmers… » : le préfixe est une étiquette de rubrique.
// Un signal présent UNIQUEMENT dans l'étiquette compte moins que s'il
// décrit l'événement lui-même.
const ETIQUETTE_RE = /^\s*([^:]{3,40}):\s+(.+)$/
const POIDS_ETIQUETTE = 0.55

function pointsPourcentage(t) {
  let max = 0
  for (const m of t.matchAll(/\b(\d+(?:\.\d+)?)\s?(?:%|per ?cent)/g)) max = Math.max(max, parseFloat(m[1]))
  if (max >= 20) return 10
  if (max >= 10) return 7
  if (max >= 5)  return 4
  return 0
}

/** a + 0.45·b + 0.2·c… : plusieurs signaux renforcent sans s'additionner bêtement. */
function cumulDegressif(valeurs, coefs = [1, 0.45, 0.2, 0.1]) {
  return [...valeurs].sort((x, y) => y - x)
    .reduce((s, v, i) => s + v * (coefs[i] ?? 0), 0)
}

// ── Étage 1 : importance d'un article ──────────────────────────────────────
/**
 * @param {string} titre
 * @param {{ categorie?: string, source?: string, url?: string }} ctx
 * @returns {{ score: number, importance: 'critical'|'high'|null, raisons: string[], promo: boolean }}
 */
export function scorerTitre(titre, { categorie = 'world', source = '', url = '' } = {}) {
  const t = normaliser(titre)
  const familles = FAMILLES[categorie] ?? FAMILLES.world
  const chemin = (() => { try { return new URL(url).pathname.toLowerCase() } catch { return '' } })()

  const promo = PROMO_RE.test(t) || /\/(deals?|coupons?)\//.test(chemin)

  // Signaux d'événement (corps du titre ; étiquette « Sujet : » minorée)
  const etiquette = ETIQUETTE_RE.exec(String(titre))
  const tCorps = etiquette ? normaliser(etiquette[2]) : t
  const tEtiquette = etiquette ? normaliser(etiquette[1]) : ''
  const touches = []
  for (const [re, poids, famille, raison] of SIGNAUX) {
    const coef = re.test(tCorps) ? 1 : (etiquette && re.test(tEtiquette) ? POIDS_ETIQUETTE : 0)
    if (coef) touches.push({ v: poids * coef * (familles[famille] ?? 1), raison })
  }
  // « Gene Smith, 85, dies » : un âge entre virgules n'est pas un bilan
  const nVictimes = victimes(normaliser(String(titre).replace(/,\s*\d{1,3}\s*,/g, ',')))
  if (nVictimes > 0) touches.push({ v: 20 * (familles.conflit ?? 1), raison: 'victimes' })
  touches.sort((a, b) => b.v - a.v)
  // « may » minuscule dans le titre original = verbe ; « May » = le mois
  const speculatif = SPECULATIF_RE.test(t) || /\bmay\b/.test(String(titre))
  const signal = Math.min(65, cumulDegressif(touches.map(x => x.v)) * (speculatif ? 0.85 : 1))

  // Entités (un seul compte par groupe, le plus lourd)
  const parGroupe = new Map()
  for (const e of ENTITES) {
    const ok = e.brut ? e.re.test(` ${titre} `) : e.re.test(t)
    if (ok) parGroupe.set(e.groupe, Math.max(parGroupe.get(e.groupe) ?? 0, e.poids))
  }
  let entites = Math.min(32, cumulDegressif([...parGroupe.values()], [1, 0.4, 0.15]))
  // Une entité seule (« Trump dit… », « Apple : notre test ») n'est pas un événement
  if (signal < 15) entites *= 0.5

  const montant = pointsMontant(montantMax(t))
  const ampleur = pointsPourcentage(t) + pointsMagnitude(t) + pointsPersonnesTouchees(t) + pointsVictimes(nVictimes)

  let bonus = 0
  if (SOURCES_PRIMAIRES.has(source) && (categorie === 'ai' || categorie === 'technology')
      && touches.some(x => x.raison === 'lancement' || x.raison === 'nouveau modèle IA')) bonus += 8
  if (URL_LIVE.test(chemin)) bonus += 8   // suivi en direct = événement en cours

  let malus = 0
  const raisonsMalus = []
  for (const [re, poids, raison] of PENALITES) {
    if (re.test(t)) { malus += poids; raisonsMalus.push(raison) }
  }
  for (const [re, poids, raison] of PENALITES_BRUTES) {
    if (re.test(String(titre))) { malus += poids; raisonsMalus.push(raison) }
  }
  for (const [re, poids, raison] of URL_RUBRIQUES) {
    if (re.test(chemin)) { malus += poids; raisonsMalus.push(raison) }
  }
  if (promo) { malus += 60; raisonsMalus.push('promotion') }
  malus = Math.min(80, malus)

  const brut = signal + entites + montant + ampleur + bonus - malus
  const score = Math.max(0, Math.min(100, Math.round(brut)))

  const raisons = [...new Set(touches.map(x => x.raison))].slice(0, 3)
  if (montant >= 10) raisons.push('montant élevé')
  if (raisonsMalus.length) raisons.push(...raisonsMalus.map(r => `− ${r}`))

  return { score, importance: promo ? null : niveau(score), raisons, promo }
}

export function niveau(score) {
  if (score >= SEUIL_CRITIQUE)  return 'critical'
  if (score >= SEUIL_IMPORTANT) return 'high'
  return null
}

// ── Étage 2 : regroupement, fraîcheur, tri ─────────────────────────────────

// Mots vides : ne disent rien du sujet de l'article
const MOTS_VIDES = new Set(`a an the and or but of to in on at for from by with as is are was were be been being it its this that these those
  after before over under into about amid against than then up down out off new says said say will would could can may might
  has have had not no more most first last year years day days week weeks month months time how why what who when where which
  his her their our your my he she they we you i us them him all some any just now also very still one two three four five
  says report reports amid live latest update updates news`.split(/\s+/).filter(Boolean))

/** Racine grossière (anglais) : suffisant pour rapprocher « strikes » / « strike ». */
function racine(mot) {
  if (mot.length > 5 && mot.endsWith('ing')) return mot.slice(0, -3)
  if (mot.length > 4 && mot.endsWith('ed'))  return mot.slice(0, -2)
  if (mot.length > 4 && mot.endsWith('es'))  return mot.slice(0, -2)
  if (mot.length > 3 && mot.endsWith('s') && !mot.endsWith('ss')) return mot.slice(0, -1)
  return mot
}

// Formes équivalentes ramenées à une seule (« French » et « France »
// désignent le même sujet ; « PM » = « prime minister »).
const CANONIQUES = {
  french: 'france', british: 'britain', uk: 'britain', german: 'germany', russian: 'russia',
  ukrainian: 'ukraine', kyiv: 'ukraine', israeli: 'israel', chinese: 'china', beijing: 'china',
  american: 'america', iranian: 'iran', belgian: 'belgium', european: 'europe', japanese: 'japan',
  indian: 'india', palestinian: 'palestine', kremlin: 'russia', pm: 'prime minister',
  truce: 'ceasefire', quake: 'earthquake', airstrike: 'strike', airstrikes: 'strike',
}

export function motsCles(titre) {
  return new Set(
    normaliser(titre).trim().split(' ')
      .flatMap(m => (CANONIQUES[m] ?? m).split(' '))
      .filter(m => m.length >= 3 && !MOTS_VIDES.has(m) && !/^\d+$/.test(m))
      .map(racine)
  )
}

/**
 * Regroupe les articles qui traitent du même sujet.
 * Similarité = poids (IDF) des mots partagés / poids du titre le plus court.
 * L'IDF rend « ukraine » peu discriminant s'il apparaît dans 8 titres sur 30,
 * et « zaporizhzhia » très discriminant.
 * @returns {number[][]} groupes d'indices
 */
export function regrouper(articles, seuil = 0.6) {
  const mots = articles.map(a => motsCles(a.title))
  const df = new Map()
  for (const s of mots) for (const m of s) df.set(m, (df.get(m) ?? 0) + 1)
  const N = articles.length
  const idf = m => Math.log(1 + N / (df.get(m) ?? 1))
  const poids = s => [...s].reduce((acc, m) => acc + idf(m), 0)

  const parent = articles.map((_, i) => i)
  const racineUF = i => (parent[i] === i ? i : (parent[i] = racineUF(parent[i])))

  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const communs = [...mots[i]].filter(m => mots[j].has(m))
      if (communs.length < 2) continue
      const p = Math.min(poids(mots[i]), poids(mots[j]))
      const sim = p > 0 ? poids(communs) / p : 0
      // Fusionner deux sujets distincts ferait disparaître une info : on
      // exige 3 mots communs, ou 2 seulement si la ressemblance est forte.
      if (sim >= (communs.length >= 3 ? seuil : 0.8)) parent[racineUF(j)] = racineUF(i)
    }
  }
  const groupes = new Map()
  articles.forEach((_, i) => {
    const r = racineUF(i)
    if (!groupes.has(r)) groupes.set(r, [])
    groupes.get(r).push(i)
  })
  return [...groupes.values()]
}

// Demi-vie de la fraîcheur (heures) et âge maximal (heures) par colonne :
// l'actualité mondiale vieillit vite, une découverte scientifique moins.
const DEMI_VIE = { world: 10, business: 14, technology: 20, ai: 24, science: 48 }
const AGE_MAX  = { world: 48, business: 60, technology: 96, ai: 120, science: 240 }
const AGE_INCONNU = 18          // date absente : ni favorisée ni écrasée
const BONUS_PAR_SOURCE = 8      // chaque source supplémentaire sur le même sujet
const BONUS_COUVERTURE_MAX = 16

function ageHeures(date, maintenant) {
  const ts = date ? Date.parse(date) : NaN
  if (Number.isNaN(ts)) return AGE_INCONNU
  return Math.max(0, (maintenant - ts) / 3_600_000)
}

/**
 * @param {Array<{title:string,url:string,source:string,publishedAt:string|null}>} articles
 * @param {string} categorie
 * @param {number} maintenant  timestamp ms (injectable pour les tests)
 * @returns articles uniques, triés du plus au moins pertinent, enrichis de
 *          { importance, score, sources, raisons }
 */
export function classerArticles(articles, categorie, maintenant = Date.now()) {
  // 1. Doublons stricts d'URL (même article dans deux flux)
  const vus = new Set()
  const uniques = articles.filter(a => a?.title && a?.url && !vus.has(a.url) && vus.add(a.url))
  if (uniques.length === 0) return []

  // 2. Score individuel
  const notes = uniques.map(a => ({
    a,
    age: ageHeures(a.publishedAt, maintenant),
    ...scorerTitre(a.title, { categorie, source: a.source, url: a.url }),
  }))

  // 3. Fenêtre d'âge (on l'élargit si elle laisse trop peu d'articles)
  const ageMax = AGE_MAX[categorie] ?? 72
  let candidats = notes.filter(n => n.age <= ageMax)
  if (candidats.length < 5) candidats = notes

  // 4. Regroupement par sujet → une seule carte par sujet
  const demiVie = DEMI_VIE[categorie] ?? 16
  const sujets = regrouper(candidats.map(n => n.a)).map(indices => {
    const membres = indices.map(i => candidats[i])
    // Représentant : le mieux noté, puis le plus récent
    membres.sort((x, y) => (y.score - x.score) || (x.age - y.age))
    const rep = membres[0]
    const sources = [...new Set(membres.map(m => m.a.source))]
    const couverture = Math.min(BONUS_COUVERTURE_MAX, (sources.length - 1) * BONUS_PAR_SOURCE)
    const score = rep.promo ? rep.score : Math.min(100, rep.score + couverture)
    // Un sujet encore couvert récemment reste « frais »
    const age = Math.min(...membres.map(m => m.age))
    const fraicheur = 0.25 + 0.75 * Math.pow(0.5, age / demiVie)
    const raisons = sources.length > 1 ? [`${sources.length} sources`, ...rep.raisons] : rep.raisons
    return {
      article: {
        title:       rep.a.title,
        url:         rep.a.url,
        source:      rep.a.source,
        publishedAt: rep.a.publishedAt ?? null,
        importance:  rep.promo ? null : niveau(score),
        score,
        sources,
        raisons:     raisons.slice(0, 5),
      },
      rang: (12 + score) * fraicheur,
    }
  })

  // 5. Tri glouton avec diversité : chaque article déjà retenu d'une même
  //    source réduit de 20 % le rang des suivants de cette source.
  const restants = [...sujets]
  const resultat = []
  const parSource = new Map()
  while (restants.length) {
    let meilleur = 0, meilleurRang = -Infinity
    restants.forEach((s, i) => {
      const r = s.rang * Math.pow(0.8, parSource.get(s.article.source) ?? 0)
      if (r > meilleurRang) { meilleurRang = r; meilleur = i }
    })
    const [choisi] = restants.splice(meilleur, 1)
    resultat.push(choisi.article)
    parSource.set(choisi.article.source, (parSource.get(choisi.article.source) ?? 0) + 1)
  }
  return resultat
}

// Classement des actualités par importance (le préfixe « _ » empêche Vercel
// d'exposer ce fichier comme une route).
//
// Deux étages :
//   1. scorerTitre()     → note d'importance 0–100 d'UN article, à partir de
//                          son titre, de son URL et de sa colonne.
//   2. classerArticles() → regroupe les articles qui parlent du même sujet
//                          (plusieurs sources = sujet plus important), retire
//                          les doublons, mêle importance et fraîcheur, puis
//                          trie en évitant qu'une seule source monopolise la
//                          colonne.
//
// Ce n'est pas une IA : ce sont des règles écrites à la main (lexiques
// pondérés), déterministes et explicables. Testé par tests/classement*.test.js
// sur 500 cas (dont un lot de validation jamais utilisé pour le réglage).

// ── Seuils des pastilles ───────────────────────────────────────────────────
// Une pastille signifie « important DANS cette colonne ». Les articles de
// sciences citent rarement un pays ou une entreprise : à importance égale,
// leur note brute est plus basse, d'où des seuils propres à la colonne.
// Valeurs réglées sur le lot d'entraînement, puis arrondies vers la
// prudence (l'optimum brut, trop collé au lot, aurait mis une pastille
// presque partout sur de vrais flux).
export const SEUIL_CRITIQUE  = 68
export const SEUIL_IMPORTANT = 32
const SEUILS_COLONNE = {
  world:      { critique: 66, important: 32 },
  business:   { critique: 70, important: 28 },
  technology: { critique: 68, important: 28 },
  ai:         { critique: 68, important: 28 },
  science:    { critique: 66, important: 24 },
}

export function niveau(score, categorie) {
  const s = SEUILS_COLONNE[categorie] ?? { critique: SEUIL_CRITIQUE, important: SEUIL_IMPORTANT }
  if (score >= s.critique)  return 'critical'
  if (score >= s.important) return 'high'
  return null
}

// ── Normalisation ──────────────────────────────────────────────────────────
// Minuscules, accents retirés, apostrophes typographiques unifiées,
// possessifs retirés (« Apple’s » → « apple »), ponctuation → espace.
// Les nombres sont préservés : « 1,200 » → « 1200 », « $1.2bn » intact.
export function normaliser(titre) {
  return ' ' + String(titre ?? '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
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

// Rôles de dirigeants (chef d'État, de gouvernement, d'entreprise…)
const ROLE = '(?:president|prime minister|pm|chancellor|king|queen|pope|emperor|supreme leader|dictator|ceo|chief executive|boss|chairman|founder|opposition leader|leader)'
// Nombres écrits en toutes lettres
const MOTS_NOMBRES = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
  dozens: 24, scores: 24, hundreds: 200, thousands: 2000, millions: 2e6,
}
const NB = `(\\d+|${Object.keys(MOTS_NOMBRES).join('|')})`

// ── Lexique des événements ─────────────────────────────────────────────────
// [regex sur le titre normalisé, poids, famille, raison affichée]
// Le poids mesure la gravité / portée de l'événement en lui-même.
const SIGNAUX = [
  // Conflits & sécurité
  [/\b(invades?|invaded|invasion|annex(es|ed|ation)?|ground (offensive|invasion|operation))\b/, 40, 'conflit', 'invasion'],
  [/(?<!price |culture |console |bidding |talent |format |star |streaming |browser |flame |cola |turf |words? |tariff |trade |currency |chip |subsidy |rate |bidding |streaming |pricing )\bwars?\b(?! of words)/, 30, 'conflit', 'guerre'],
  [/\b(air ?strikes?|drone (strikes?|attacks?)|missile(s| strikes?| attacks?)?|bombing|bombard\w*|shelling|rockets? fire)\b/, 32, 'conflit', 'frappes'],
  [/\b(icbm|intercontinental|ballistic missiles?|hypersonic)\b/,               34, 'conflit', 'missile balistique'],
  [/\b(strikes?(?! (a |an )?(\w+ )?(deal|agreement|pact|partnership))|struck(?! (a |an )?(\w+ )?deal))\b/, 16, 'conflit', 'frappe / grève'],
  [/\bdrones?\b/,                                                              18, 'conflit', 'drones'],
  [/\b(shot down|shoots down|intercept(s|ed)?)\b/,                             20, 'conflit', 'interception'],
  [/\b(ceasefire|truce|peace (deal|agreement|accord))\b/,                    30, 'conflit', 'cessez-le-feu'],
  [/\bpeace (talks|plan|process|summit|envoy)\b/,                               20, 'conflit', 'négociations de paix'],
  [/\b(troops|army|military|forces|soldiers|offensive|front ?line|mobilis\w*|mobiliz\w*)\b/, 18, 'conflit', 'militaire'],
  [/\b(rebels|insurgents|militants|jihadists|militias?|paramilitary)\b/,       18, 'conflit', 'groupes armés'],
  [/\b(captures?|captured|seizes?|seized) (\w+ ){0,2}(town|city|capital|territory|island|region|village|airport)\b|\b(take|takes|seize) control of\b/, 28, 'conflit', 'conquête'],
  [/\b(exchange fire|open(s|ed)? fire|border clash\w*|clashes|gunfire|skirmish\w*)\b/, 28, 'conflit', 'affrontements'],
  [/\b(collide|collided|collision|rammed|rams)\b/,                             18, 'conflit', 'incident'],
  [/\bnuclear\b/,                                                              24, 'conflit', 'nucléaire'],
  [/\b(coup|martial law|assassinat\w*|seizes? power|seized power|takes power|junta|overthrow\w*|toppled|regime (falls|fell|collapses)|falls to rebels)\b/, 42, 'conflit', "coup d'État"],
  [/\b(terror(ist)? (attacks?|bombings?)|terrorists?(?! (raids?|arrests?|suspects?|charges?|plots?|probe))|terrorism(?! (raids?|arrests?|suspects?|charges?|probe))|mass shooting|gunman|gunmen|suicide bomb\w*)\b/, 32, 'conflit', 'attentat'],
  [/\b(terror|terrorism|terrorist) (raids?|arrests?|suspects?|charges?|plots?|probe|investigation)\b/, 18, 'conflit', 'antiterrorisme'],
  [/\b(attacks?|attacked)\b/,                                                 18, 'conflit', 'attaque'],
  [/\b(storms?|stormed) (the )?(presidential palace|parliament|capitol|congress|national assembly)\b/, 28, 'conflit', 'assaut'],
  [/\b(shooting|shot dead|stabbing|stabbed)\b/,                                18, 'conflit', 'fusillade / agression'],
  [/\b(hostages?|kidnapp\w*|abduct\w*)\b/,                                     24, 'conflit', 'otages'],
  [/\b(genocide|war crimes?|massacre|ethnic cleansing|atrocit\w*)\b/,          38, 'conflit', 'crimes de guerre'],
  [/\b(escalat\w*|expels?|expelled|seizes?|seized)\b/,                         18, 'conflit', 'escalade'],
  [/\b(freed|released hostages?|prisoner (swap|exchange))\b/,                  14, 'conflit', 'libération'],
  [/\bsanctions?\b/,                                                           24, 'conflit', 'sanctions'],
  [/\b((defence|defense|military) (spending|budget)|rearm\w*)\b/,              22, 'conflit', 'défense'],
  [/\b(military |humanitarian )?aid (package|convoy|deal|cut|cuts)\b|\b(military|humanitarian) aid\b/, 18, 'conflit', 'aide'],
  [/\b(protests?|protesters|riots?|unrest|uprising|crackdown|demonstrators|march(es|ed)? against)\b/, 18, 'conflit', 'manifestations'],
  [/\b(thousands|tens of thousands|hundreds of thousands|millions) (\w+ )?(of \w+ )?(protest\w*|march\w*|rall(y|ies|ied))\b/, 20, 'conflit', 'mobilisation de masse'],
  [/\b(thousands|tens of thousands|hundreds of thousands|millions|hundreds) (of \w+ )?(to )?(flee|fled|evacuat\w*|displaced|without power|at risk|homeless|stranded)\b|\bforce[sd]? (\w+ ){0,2}to (flee|evacuate)\b/, 28, 'catastrophe', 'population touchée'],
  [/\bdeath toll\b/,                                                           30, 'catastrophe', 'bilan humain'],

  // Catastrophes & accidents
  [/\b(earthquake|quake|tsunami)\b/,                                           32, 'catastrophe', 'séisme'],
  [/\b((?<!(troops|police|protesters|rioters|crowds?|soldiers|forces|gunmen|fans|supporters|demonstrators|mob|students) )storms?(?! (the |a )?(parliament|palace|presidential|capitol|congress|building|embassy|prison|stage|out|off|into))|hurricane|typhoon|cyclone|tornado(es)?|floods?|flooding|wildfires?|bushfires?|heatwave|landslides?|volcan\w*|eruption|avalanche|drought)\b/, 24, 'catastrophe', 'catastrophe naturelle'],
  [/\b(makes? landfall|landfall)\b/,                                           12, 'catastrophe', 'catastrophe naturelle'],
  [/\b(famine|starvation)\b/,                                                  32, 'catastrophe', 'famine'],
  [/\b(plane|jet|aircraft|airliner|helicopter|train|bus|ferry|boat|ship|vessel)s? (\w+ ){0,4}(crash(es|ed)?|sinks?|sank|capsiz\w*|derail\w*)\b|\b(plane crash|air crash|derail\w*|capsiz\w*|shipwreck)\b/, 26, 'catastrophe', 'accident grave'],
  [/\b(explosion|blast|building collapse|stampede|crush|fire kills)\b/,        22, 'catastrophe', 'accident'],
  [/\bstate of emergency\b/,                                                   32, 'catastrophe', "état d'urgence"],

  // Santé
  [/\b(pandemic|epidemic)\b/,                                                  34, 'sante', 'pandémie'],
  [/\b(declares?|declared) (\w+ ){0,3}(emergency|pandemic)\b|\bhealth emergency\b/, 26, 'sante', 'urgence sanitaire'],
  [/\b(outbreak|bird flu|h5n1|ebola|measles|mpox|cholera|marburg|dengue|polio)\b/, 24, 'sante', 'épidémie'],
  [/\b(new variant|spreads? rapidly|cases (surge|rise|soar))\b/,              18, 'sante', 'propagation'],
  [/\b(variant|spreads?|spreading)\b/,                                        10, 'sante', 'propagation'],
  [/\bcovid\b/,                                                                14, 'sante', 'covid'],
  [/\bvaccines?\b/,                                                            12, 'sante', 'vaccin'],
  [/\b(superbugs?|antimicrobial resistance|drug resistant|antibiotic resistance)\b/, 22, 'sante', 'résistance antibiotique'],
  [/\b(microplastics?|forever chemicals|pfas|air pollution|toxic)\b/,          16, 'sante', 'pollution'],

  // Dirigeants
  [new RegExp(`\\b${ROLE}\\b(.*)\\b(dies|died|dead|death|killed|shot dead|assassinated)\\b`), 44, 'politique', "mort d'un dirigeant"],
  [new RegExp(`\\b${ROLE}\\b(.*)\\b(diagnosed|hospitali[sz]ed|in hospital|surgery)\\b`), 26, 'politique', "santé d'un dirigeant"],
  [new RegExp(`\\b${ROLE}\\b(.*)\\b(steps? down|stepped down|resigns?|resigned|ousted|quits|fired|sacked|replaced)\\b`), 30, 'politique', "départ d'un dirigeant"],

  // Macro-économie
  [/\b(recession|stagflation|depression)\b/,                                   30, 'economie', 'récession'],
  [/\b(inflation|deflation|cpi)\b/,                                            22, 'economie', 'inflation'],
  [/\b(cut|cuts|raise|raises|hike|hikes|lower|lowers) (its |the |key |benchmark )?(interest )?rates?\b|\b(interest )?rates? (cut|cuts|hike|hikes|rise|increase)\b/, 30, 'economie', 'taux directeurs'],
  [/\binterest rates?\b|\b(holds?|keeps?|leaves?) (its |the |key |benchmark )?(interest )?rates\b|\brates? (decision|steady|unchanged)\b/, 20, 'economie', 'taux directeurs'],
  [/\b(gdp|unemployment|jobless|jobs report|payrolls|economic growth|growth forecast|economy (grows|grew|shrinks|shrank|contracts|contracted|expands|stalls|stalled)|adds \d+ jobs)\b/, 18, 'economie', 'conjoncture'],
  [/\b(tariffs?|trade (war|deal|talks|deficit|truce)|export (controls?|curbs?|bans?)|import duties)\b/, 28, 'economie', 'commerce mondial'],
  [/\b(strait of hormuz|hormuz|suez canal|panama canal|red sea|bosphorus)\b(.*)\b(closed|closes|close|blocked|blocks|shut|attack\w*|disrupt\w*)\b|\b(closed|closes|close|blocked|blocks|shut|attack\w*|disrupt\w*)\b(.*)\b(strait of hormuz|hormuz|suez canal|panama canal|red sea|bosphorus)\b/, 30, 'economie', 'choc d’approvisionnement'],
  [/\b(oil prices?|crude|brent|oil (supply|supplies|output|facility|facilities|field)|gas (prices?|supply|supplies)|energy (prices?|crisis|bills)|opec)\b/, 22, 'economie', 'énergie'],
  [/\b(budget|taxes|tax (rise|rises|cut|cuts|hike)|pensions?|national debt|deficit)\b/, 14, 'economie', 'budget / fiscalité'],
  [/\b(bank (failure|collapse)s?|banks? (fails?|failed|collapses?|collapsed))\b/, 40, 'economie', 'faillite bancaire'],
  [/\b(bailout|bank run|debt default|defaults? on|sovereign debt|rescued by|emergency (takeover|rescue|loan|funding)|rescue (deal|package))\b/, 34, 'economie', 'crise financière'],
  [/\b(national|general|rail|airport|transport|union|unions|nurses|doctors|teachers|pilots|dock) (\w+ )?strikes?\b|\bstrike action\b|\bwalk ?outs?\b|\bnationwide strike\b|\bcancels? (all )?(flights|departures|trains)\b/, 22, 'economie', 'grève'],

  // Marchés
  [/\b(stock market|stocks|shares|markets?(?! act)|wall street|ftse|dow jones|s&p|nasdaq|bel ?20|cac ?40|dax|bond yields?|bonds|treasur(y|ies))\b/, 10, 'marches', 'marchés'],
  [/\b(plunges?|plunged|plummet\w*|tumbles?|tumbled|slumps?|slumped|sell ?off|rout|soars?|soared|surges?|surged|jumps?|jumped|sinks?|sank|skyrocket\w*)\b/, 18, 'marches', 'mouvement de marché'],
  [/\b(falls?|fell|rises?|rose|gains?|drops?|dropped|slides?|slid|rall(y|ies|ied)|closes (higher|lower)|edges? (up|down))\b/, 10, 'marches', 'variation'],
  [/\b(market crash|stocks? crash\w*|markets? crash\w*|meltdown|bear market|black monday)\b/, 36, 'marches', 'krach'],
  [/\b(worth [$€£]\d+(\.\d+)? ?(tn|trillion)|market (value|cap|capitali[sz]ation)|first company (worth|to hit|to reach)|most valuable (company|firm|listed company|public company))\b/, 20, 'marches', 'capitalisation'],
  [/\b(bitcoin|crypto\w*|ethereum|stablecoins?)\b/,                            10, 'marches', 'crypto'],
  [/\b(record (high|low)|all time (high|low)|hits (a )?record|record [$€£]\d)\b/, 16, 'marches', 'record boursier'],

  // Entreprises
  [/\b(acquires?|acquired|acquisition|takeover|buyout|mergers?|merges?|spins? off|spin-off|spinning off|demerge\w*|(to buy|buys|bought)(?! (\w+ ){0,3}(chips|gpus|processors|shares|bonds|oil|gas|weapons|jets|aircraft|planes|tickets|electricity|power)\b))\b/, 24, 'entreprises', 'rachat / fusion'],
  [/\b(ipo|goes public|stock market debut|files to go public)\b/,              22, 'entreprises', 'introduction en bourse'],
  [/\b(valuation|valued at)\b/,                                               8, 'entreprises', 'valorisation'],
  [/\b(invests?|investing|investment|stake)\b/,                               14, 'entreprises', 'investissement'],
  [/\b(build|builds|building|open|opens) (\w+ ){0,3}(plant|factory|fab|gigafactory|data cent\w+)\b/, 16, 'entreprises', 'investissement industriel'],
  [/\b(poach\w*|hires?|hired|joins|defects?|talent war)\b/,                   14, 'entreprises', 'transfert de talents'],
  [/\b(raises?|raised|raising) [$€£]|\b(funding round|seed round|series [a-f])\b/, 14, 'entreprises', 'levée de fonds'],
  [/\b(bankrupt\w*|insolven\w*|chapter 11|liquidat\w*|wound up|(goes|enters|collapses?) into administration|collapses?|collapsed)\b/, 34, 'entreprises', 'faillite / effondrement'],
  [/\b(cut|cuts|cutting|axe|axes|axing|slash|slashes|shed|sheds|eliminat\w*) ([\w%]+ ){0,3}(jobs|workers|staff|roles|positions|workforce|employees)\b|\b\d+ (\w+ )?(jobs|workers|staff|roles|employees) (cut|lost|at risk|to go)\b|\b(layoffs?|lay(s|ing)? off|laid off|job cuts|redundanc\w*)\b/, 24, 'entreprises', 'licenciements'],
  [/\bsave (\w+ ){0,2}\d+ jobs\b/,                                             16, 'entreprises', 'emplois sauvés'],
  [/\bclos(e|es|ing|ure of) (\w+ ){0,3}(factor(y|ies)|plants?|stores|shops|sites|mines?|branches|offices)\b/, 24, 'entreprises', 'fermetures de sites'],
  [/\b(resigns?|resigned|resignation|steps? down|stepped down|ousted|sacked|quits|leaves (openai|anthropic|google|deepmind|meta|apple|microsoft|tesla|nvidia|xai|the company|the board|office|government))\b/, 24, 'politique', 'démission'],
  [/\b(profit warning|(beats?|miss(es|ed)?) (expectations|estimates|forecasts)|record (profits?|revenue|sales|loss))\b/, 18, 'entreprises', 'résultats'],
  [/\b(profits?|revenue|sales|earnings) (\w+ )?(fall|falls|fell|drop|drops|dropped|plunge\w*|slump\w*|jump\w*|rise|rises|rose|soar\w*|surge\w*|tumble\w*|slide|slides|double\w*|halve\w*)\b/, 18, 'entreprises', 'résultats'],
  [/\b(profits?|revenue|earnings|quarterly results)\b/,                        8, 'entreprises', 'résultats'],
  [/\b(recalls?|recalled)\b/,                                                  16, 'entreprises', 'rappel produit'],
  [/\b(delays?|delayed|postpone\w*|scraps?|scrapped|cancels?|cancelled|canceled|halts?|halted|suspends?|suspended|end(s)? support|discontinu\w*|pulls? out)\b/, 14, 'entreprises', 'report / annulation'],
  [/\b(shuts? down|shut down|shutting down|closes? (all|its))\b/,              16, 'entreprises', 'fermeture'],
  [/\b(agrees?|agreed|signs?|signed|strikes?|struck|reach(es)?|reached|seals?|sealed) (a |an )?(\w+ ){0,3}(deal|pact|agreement|accord|treaty|partnership)\b|\b(partners? with|partnership with|teams? up with)\b/, 18, 'politique', 'accord conclu'],
  [/\b(outage|outages|goes down|went down|goes dark|offline)\b/,               20, 'tech', 'panne'],

  // Justice & régulation
  [/\b(sues|sued|suing|lawsuit|class action)\b/,                               20, 'justice', 'procès'],
  [/\b(settle[sd]?|settlement)\b/,                                             18, 'justice', 'accord judiciaire'],
  [/\b(convicted|sentenced|guilty|indicted|charged|arrests?|arrested|arrest warrant|jailed|detains?|detained)\b/, 24, 'justice', 'justice pénale'],
  [/\b(detains?|detained|arrests?|arrested|jails?|jailed|sentenced)\b(.*)\b(mayor|opposition|rival|former (president|prime minister|pm)|journalists?|activists?|dissidents?)\b/, 22, 'politique', 'arrestation politique'],
  [/\b(wrongful(ly)? convict\w*|wrongly convicted|miscarriages? of justice)\b/,  24, 'justice', 'erreur judiciaire'],
  [/\b(corruption|bribery|fraud|embezzl\w*|money laundering|on trial|stands? trial|trial (begins|opens|of|testimony))\b/,         16, 'justice', 'corruption / procès'],
  [/\b(accuses?|accused|alleges?|allegations)\b/,                              12, 'justice', 'accusations'],
  [/\b(court|judge|ruling|rules|verdict|supreme court)\b/,                     12, 'justice', 'décision de justice'],
  [/\b(orders? (\w+ ){0,3}to|ordered to) (sell|break up|divest|pay|stop|halt|hand over|liquidate|open|scrap|change|allow)\b/, 24, 'justice', 'injonction'],
  [/\b(fined?|fines|penalt(y|ies))\b/,                                         20, 'justice', 'amende'],
  [/\b(antitrust|monopoly|competition (probe|watchdog|authority)|regulators?|regulation|ai act|digital markets act|digital services act|dma|dsa|gdpr)\b/, 22, 'justice', 'régulation'],
  [/\b(comes? into force|takes? effect|signs? (\w+ ){0,2}into law|pass(es)? (\w+ ){0,2}(law|bill)|new law|legislation)\b/, 20, 'justice', 'loi'],
  [/\b(bans?|banned|banning|blocks|blocked)\b/,                                18, 'justice', 'interdiction'],
  [/\b((?<!(space|lunar|moon|mars|solar|robotic|chinese|nasa|esa|indian|japanese) )probe(?! (lands?|landed|returns?|returned|reaches|reached|launch\w*|touches down))|investigation|investigates?|inquiry)\b/,                          14, 'justice', 'enquête'],
  [/\b(copyright|copying|plagiar\w*|intellectual property)\b/,                 14, 'justice', 'propriété intellectuelle'],
  [/\bexecutive orders?\b/,                                                    24, 'politique', 'décret'],

  // Politique
  [/\b(elections?|re ?elected|elected|elects|referendum|polls open|snap election|wins? (\w+ ){0,2}(vote|presidency|majority|seats|election)|tops (the )?(vote|poll))\b/, 20, 'politique', 'élections'],
  [/\b(impeach\w*|no confidence|confidence vote|loses? (a )?vote|government (collapses?|falls?|fell)|toppled|dissolves? parliament|falls? from power)\b/, 40, 'politique', 'crise politique'],
  [/\b(disputed (vote|election)|election fraud|vote rigging|stolen election|(annuls?|annulled|overturns?|overturned|cancels?|cancelled) (\w+ ){0,2}(election|vote))\b/, 22, 'politique', 'élection contestée'],
  [/\b(goes into hiding|flees? (the )?country|in exile|seeks? asylum)\b/,      18, 'politique', 'exil'],
  [/\b(far right|far left|populists?|hard right)\b/,                           14, 'politique', 'extrêmes'],
  [/\b(crisis|crises|emergency)\b/,                                           16, 'politique', 'crise'],
  [/\b(summit|talks|meets|meeting)\b/,                                         14, 'politique', 'sommet / négociations'],
  [/\b(deal|agreement|accord|treaty|pact|agree|agrees|agreed)\b/,              12, 'politique', 'accord'],
  [/\b(refuses?|rejects?|rejected|snubs?|boycott\w*)\b/,                      12, 'politique', 'refus'],
  [/\b(vetoes|vetoed|veto)\b/,                                                 22, 'politique', 'veto'],
  [/\b(threat|threats|threatens?|ultimatum)\b/,                                12, 'politique', 'menace'],
  [/\b(warns?|warned|warning)\b/,                                              8, 'politique', 'avertissement'],
  [/\bfirst (woman|female|black|openly gay)\b/,                                16, 'politique', 'première historique'],

  // Tech & IA
  [/\b(launch(es|ed)?(?! (an? )?(\w+ )?(attacks?|strikes?|offensive|missiles?|drones?|rockets?|invasion|raids?))|unveil(s|ed)?|releases?|released|introduc(es|ed|ing)|debuts?|rolls? out|rolled out|announces?|announced|ships|is here|now available|generally available)\b/, 16, 'tech', 'lancement'],
  [/\b(gpt|claude|gemini|llama|grok|mistral|deepseek|qwen|sora|veo|kimi|phi|alphafold|imagen)( (opus|sonnet|haiku|pro|ultra|large|medium|small|flash|nano|mini|turbo|lite))?\s?(\d+(\.\d+)?|r\d|v\d|k\d)\b|\bo[1345]\b/, 24, 'tech', 'nouveau modèle IA'],
  [/\b(most (capable|intelligent|powerful|advanced)|smartest|frontier model|state of the art)\b/, 22, 'tech', 'modèle de pointe'],
  [/\b(open sources?|open sourced|open weights?|open model)\b/,                12, 'tech', 'open source'],
  [/\b(agi|superintelligence)\b/,                                              20, 'tech', 'IA de pointe'],
  [/\b(benchmarks?|outperforms?|surpasses)\b/,                                 12, 'tech', 'performance'],
  [/\b(beats? (human|humans|world champions?|experts|doctors|\w+ gold medallists)|gold medal\w*|olympiad|superhuman|human level|(better|more accurately|faster) than (humans|doctors|experts|forecasters|radiologists|lawyers|scientists))\b/, 26, 'tech', 'performance surhumaine'],
  [/\b(blackmail|decepti\w*|deceiv\w*|scheming|misalign\w*|jailbreak\w*|existential risk|safety (risk|risks|concerns|warning|pledge|commitments?|summit|institute)|rogue ai)\b/, 22, 'tech', 'sécurité de l’IA'],
  [/\b(wrong answers|hallucinat\w*|inaccura\w*|misinformation|disinformation|deepfakes?)\b/, 20, 'tech', 'fiabilité / désinformation'],
  [/\b(reaches|passes|tops|surpasses|hits|crosses) (\w+ ){0,2}\d+(\.\d+)? ?(million|billion|m|bn) (\w+ )?(users|subscribers|customers|downloads)\b/, 18, 'tech', "cap d'utilisateurs"],
  [/\b(chips?|semiconductors?|gpus?|data cent(er|re)s?)\b/,                    10, 'tech', 'puces / data centers'],
  [/\b(data breach|breach|hack(ed|ers?|ing)?|cyber ?attacks?|ransomware|leak(ed|s)?|vulnerabilit\w*|zero day|spyware|malware|exploited)\b/, 24, 'tech', 'cybersécurité'],
  [/\b(global (\w+ )?outage|massive outage|(massive|major|huge|large-scale|crippling) (cyber ?attacks?|hacks?|breach|outage)|takes? down (\w+ ){0,3}(systems?|networks?|services?|websites?)|grounds? flights|flights grounded|takes? (\w+ ){0,2}offline|knocks? (\w+ ){0,2}offline|crash(es|ed)? (\d+(\.\d+)? million|millions)|millions of (computers|devices|users|customers|people))\b/, 30, 'tech', 'incident massif'],

  // Science & climat
  [/\b(breakthrough|first ever|world first|for (the )?first time|landmark)\b/,    22, 'science', 'percée'],
  [/\bfirst (\w+ ){0,2}(flight|launch|landing|orbit|orbital|case|transplant|image|detection|evidence|synthetic|patient|samples?)\b/, 18, 'science', 'première'],
  [/\b(signs? of (\w+ )?life|alien life|extraterrestrial|habitable)\b/,        30, 'science', 'vie extraterrestre'],
  [/\b(hottest|warmest) (year|month|day|summer|decade) (on record|ever)\b|\bconfirmed as (the )?(hottest|warmest)\b/, 30, 'science', 'record climatique'],
  [/\b(on record|record (high|low|levels?)|record breaking|all time (high|low))\b/, 14, 'record', 'record'],
  [/\b(biggest|largest|worst|highest|lowest|slowest|fastest|deadliest|strongest|weakest|steepest|hottest) (\w+ ){0,3}(in|since|for) (decades|years|a decade|a century|a generation|\d+ years|19\d\d|20\d\d)\b|\b(biggest|largest|worst|deadliest) (\w+ ){0,3}(ever|on record|in history)\b|\bsince (19\d\d|20\d\d)\b|\bin decades\b/, 20, 'record', 'historique'],
  [/\b(faster than expected|worse than expected|accelerat\w*|tipping point)\b/, 12, 'science', 'ampleur inattendue'],
  [/\b(doubles?|doubled|triples?|tripled|halves|halved)\b/,                    10, 'record', 'variation forte'],
  [/\b(discover(y|ies|ed|s)?|scientists find|study finds|researchers find|study suggests)\b/, 8, 'science', 'découverte'],
  [/\b(restores? (sight|hearing|vision|movement|mobility|speech)|(paralys\w+|blind|deaf) (\w+ ){0,3}(walk|see|hear)\w*)\b/, 22, 'science', 'percée médicale'],
  [/\b(reaches|reached|enters?|entered|arrives? (at|in)) (\w+ ){0,2}(orbit|mars|jupiter|saturn|venus|mercury|asteroid|lunar)\b/, 20, 'science', 'arrivée de mission'],
  [/\b(fusion|net energy gain|quantum|black holes?|exoplanets?|dark matter|gene editing|gene therapy|crispr|stem cells?|alzheimer\w*|dementia|parkinson\w*|cancer|cures?|cured|transplant\w*|embryos?|state of matter|antibiotic)\b/, 16, 'science', 'recherche de pointe'],
  [/\b(climate change|global warming|emissions|net zero|cop ?\d+|ipcc|1\.5 ?c|paris (agreement|target)|record temperatures?|hottest|warmest|carbon dioxide|co2|methane|sea ice|ice sheets?|glaciers?|arctic|antarctic\w*|ozone|renewable\w*|atlantic current|amoc|gulf stream|sea levels?|deforestation|rainforest|coral bleaching|mass bleaching)\b/, 20, 'science', 'climat'],
  [/\b(extinct\w*|endangered|biodiversity|coral bleaching|bleaching event|species at risk)\b/, 12, 'science', 'biodiversité'],
  [/\b(nasa|esa|spacex|rocket|asteroid|telescope|space station|starship|moon landing|mars mission|voyager|hubble|james webb|artemis|ariane|astronauts?|spacewalk|space probe|lunar probe|lander|rover|far side)\b/, 10, 'science', 'spatial'],
  [/\b(chance of hitting|on collision course|could hit earth|impact risk)\b/,  24, 'science', 'menace astéroïde'],
  [/\b(astronauts?|crew(ed)?|spacewalk)\b(.*)\b(moon|lunar|mars|orbit|space station|return|launch)\b|\bmoon landing\b/, 20, 'science', 'mission habitée'],
  [/\b(earth (inner )?core|magnetic field|tectonic|mantle)\b/,                14, 'science', 'géophysique'],
  [/\b(solar storm|geomagnetic storm|solar flare)\b/,                          18, 'science', 'tempête solaire'],
  [/\b(lost contact|loses contact|goes silent|out of control)\b/,              18, 'science', 'perte de contact'],
]

// ── Entités : de qui / de quoi parle l'article ─────────────────────────────
// Le poids reflète la portée mondiale (ou la pertinence pour un lecteur belge).
// Les entités d'un même groupe ne se cumulent pas (OpenAI + ChatGPT = 1).
// `brut: true` → recherche sensible à la casse sur le titre original
// (sigles ou mots ambigus : « US » ≠ « us », « Fed » ≠ « fed up »,
//  « Shell » (l'entreprise) ≠ « shell » (un obus)).
const ENTITES = [
  // Belgique & Europe — pertinence directe pour le lecteur
  { re: /\b(belgium|belgian|brussels|flanders|flemish|wallonia|antwerp|ghent|liege|de wever|bel ?20|ab inbev|kbc|proximus|ucb|belfius|bpost|brussels airlines)\b/, poids: 24, groupe: 'belgique' },
  { re: /\b(european union|european commission|eurozone|euro zone|von der leyen|european parliament|european central bank|ecb|lagarde)\b/, poids: 24, groupe: 'ue' },
  { re: /\b(EU|EU's)\b/, brut: true, poids: 22, groupe: 'ue' },
  { re: /\b(europe|european)\b/, poids: 14, groupe: 'ue' },

  // Puissances & dirigeants
  { re: /(?<![\w.])(US|U\.S\.?|USA|America)(?!\w)/, brut: true, poids: 20, groupe: 'usa' },
  { re: /\b(united states|american|washington|white house|pentagon|congress|senate|trump|vance|florida|california|texas|new york)\b/, poids: 20, groupe: 'usa' },
  { re: /\b(china|chinese|beijing|xi jinping)\b/, poids: 22, groupe: 'chine' },
  { re: /\b(russia|russian|moscow|kremlin|putin)\b/, poids: 22, groupe: 'russie' },
  { re: /\b(ukraine|ukrainian|kyiv|kiev|zelensky\w*)\b/, poids: 20, groupe: 'ukraine' },
  { re: /\b(nato|united nations|security council|g7|g20|imf|world bank|world health organization|wto|opec|iea|oecd|icc|international criminal court)\b/, poids: 20, groupe: 'institutions' },
  { re: /\b(UN|WHO)\b/, brut: true, poids: 18, groupe: 'institutions' },
  { re: /\b(federal reserve|powell|bank of england|bank of japan|central bank)\b/, poids: 20, groupe: 'banques-centrales' },
  { re: /\bFed\b/, brut: true, poids: 20, groupe: 'banques-centrales' },
  { re: /\b(israel|israeli|gaza|hamas|hezbollah|west bank|netanyahu|palestin\w*)\b/, poids: 20, groupe: 'proche-orient' },
  { re: /\b(iran|iranian|tehran)\b/, poids: 20, groupe: 'iran' },
  { re: /\b(taiwan|taiwanese|north korea|kim jong|south china sea)\b/, poids: 20, groupe: 'asie-tensions' },
  { re: /\b(pope|vatican)\b/, poids: 18, groupe: 'vatican' },
  { re: /\b(france|french|macron|paris|germany|german|berlin|merz|britain|british|london|starmer|italy|italian|spain|spanish|poland|polish|netherlands|dutch|austria|austrian|greece|greek|portugal|ireland|irish|sweden|denmark|finland|norway|switzerland|swiss|hungary|romania|czech|luxembourg)\b/, poids: 14, groupe: 'europe-pays' },
  { re: /\b(UK)\b/, brut: true, poids: 14, groupe: 'europe-pays' },
  { re: /\b(islamic state|isis|al qaeda|al shabaab|boko haram|houthis?)\b/, poids: 18, groupe: 'terrorisme' },
  { re: /\b(india|indian|modi|japan|japanese|pakistan|syria|syrian|assad|damascus|turkey|turkish|saudi|venezuela|sudan|lebanon|yemen|afghanistan|taliban|mexico|canada|brazil|australia|philippines|indonesia|nigeria|south korea|niger|kenya|egypt|iraq|libya|georgia|serbia|greenland)\b/, poids: 12, groupe: 'monde-pays' },

  // IA
  { re: /\b(openai|chatgpt|sam altman|gpt\s?\d*|sora)\b/, poids: 22, groupe: 'openai' },
  { re: /\b(anthropic|claude)\b/, poids: 22, groupe: 'anthropic' },
  { re: /\b(deepmind|gemini|alphafold)\b/, poids: 22, groupe: 'google' },
  { re: /\b(deepseek|mistral|xai|grok|meta ai|llama|hugging face|perplexity|qwen|alibaba|midjourney|stability ai|moonshot|kimi)\b/, poids: 16, groupe: 'ia-autres' },

  // Big tech & marchés
  { re: /\b(nvidia|jensen huang)\b/, poids: 22, groupe: 'nvidia' },
  { re: /\b(apple|iphone|tim cook|siri)\b/, poids: 20, groupe: 'apple' },
  { re: /\b(microsoft|satya nadella|azure|copilot)\b/, poids: 20, groupe: 'microsoft' },
  // « Windows » (produit) seulement avec majuscule : « smash windows » ≠ Microsoft
  { re: /\bWindows\b/, brut: true, poids: 20, groupe: 'microsoft' },
  { re: /\b(google|alphabet|sundar pichai|youtube|chrome)\b/, poids: 20, groupe: 'google' },
  // ni la forêt amazonienne, ni une méta-analyse
  { re: /\b(amazon(?! (rainforest|river|basin|forest|jungle|region|tribe))|aws)\b/, poids: 18, groupe: 'amazon' },
  { re: /\b(meta(?! analys\w*)|facebook|instagram|whatsapp|zuckerberg)\b/, poids: 18, groupe: 'meta' },
  { re: /\b(tesla|elon musk|musk|spacex|starlink|starship)\b/, poids: 18, groupe: 'musk' },
  // « X » (ex-Twitter) seulement en majuscule isolée
  { re: /(?<![\w-])X(?![\w-])/, brut: true, poids: 14, groupe: 'musk' },
  { re: /\b(tiktok|bytedance)\b/, poids: 16, groupe: 'tiktok' },
  { re: /\b(tsmc|asml|intel|amd|samsung|qualcomm|broadcom|oracle)\b/, poids: 14, groupe: 'semi' },
  { re: /\bArm\b/, brut: true, poids: 14, groupe: 'semi' },
  { re: /\b(bitcoin|ethereum)\b/, poids: 14, groupe: 'crypto' },
  { re: /\b(ftse( 100)?|dow jones|s&p 500|nasdaq|bel ?20|cac ?40|dax|nikkei|stoxx|wall street)\b/, poids: 14, groupe: 'indices' },
  { re: /\b(boeing|airbus|volkswagen|stellantis|exxon|jpmorgan|goldman sachs|blackrock|berkshire|ubs|credit suisse|deutsche bank|hsbc|barclays|bnp paribas|evergrande|aramco|lvmh|nestle|toyota|byd|ryanair|siemens|novo nordisk|crowdstrike|netflix|unilever|nissan|intel|samsung|thyssenkrupp|bayer|basf|airbnb|uber)\b/, poids: 12, groupe: 'grandes-entreprises' },
  // « shell » (obus), « bp », « ing » en minuscules sont ambigus
  { re: /\b(BP|Shell|ING)\b/, brut: true, poids: 12, groupe: 'grandes-entreprises' },
  { re: /\bnasa\b/, poids: 12, groupe: 'spatial' },
  { re: /\b(ESA|European Space Agency)\b/, brut: true, poids: 12, groupe: 'spatial' },
]

// ── Pénalités ──────────────────────────────────────────────────────────────
// `suspensible` : thème ou format qui n'enlève rien à un drame. « Stadium
// crush kills 125 » parle de football, mais c'est une catastrophe : la
// pénalité « sport » ne doit pas l'enterrer (bug d'exclusion).
const PENALITES = [
  // Sport
  [/\b(football|cricket|wickets?|premier league|champions league|world cup|euros? 20\d\d|olympics?|olympic|grand prix|formula (one|1)|f1|tennis|wimbledon|golf|nba|nfl|rugby|six nations|tour de france|striker|midfielder|goalkeeper|transfer window|semi final|quarter final|hat trick|test match|derby|el clasico)\b/, 40, 'sport', true],
  [/\b\d{1,2} \d{1,2} (win|draw|defeat|victory|loss)\b|\bbeat \w+ \d{1,2} \d{1,2}\b/, 30, 'sport', true],
  // Divertissement / art de vivre
  [/\b(recipes?|celebrit\w*|horoscope|red carpet|box office|album|playlist|crossword|wordle|quiz|puzzle|wedding|fashion week|royal baby|tv show|netflix series|reality tv|eurovision|fireworks|concert|birthday|skydiver|oldest)\b/, 28, 'divertissement', true],
  // Formats
  [/^ (watch|video|listen|in pictures|pictures|photos?|gallery)\b/, 16, 'format vidéo / photo', true],
  [/\b(podcast|newsletter|week in review|this week in|the download|weekly roundup|livestream|mobility|battlefield|applications now open|speakers announced|market wrap|markets? (today|live)|little changed)\b/, 18, 'récapitulatif', false],
  [/^ (how to|how do|what is|what are|who is|why do|why does|why is|why are|can ai|can you|is it|is now|explainer|\d+ ways|\d+ things|\d+ tips|\d+ ai tools|five ways|ten ways|\d+ tools)\b/, 12, 'explicatif / pratique', false],
  [/\b(obituary|hands on|first look|tips for|guide to|beginner\w* guide|things to know|everything (new|we know)|tested and reviewed|how to)\b/, 12, 'test / guide', false],
  [/\b(black friday|prime day|cyber monday)\b/,                                15, 'saisonnier', false],
  // Petit événement explicitement sans gravité
  [/\b(small|minor|no damage|no injuries|no casualties|no one (hurt|injured)|unharmed|false alarm|safely|harmless)\b/, 18, 'sans gravité', false],
]

// Formats signalés par la ponctuation du titre original (« Review: … »,
// « … | Letters ») : la normalisation les effacerait.
const PENALITES_BRUTES = [
  [/^\s*(review|opinion|comment|analysis|letters?|editorial|the guardian view)\s*[:|–—-]/i, 12, 'opinion / test'],
  [/[|–—-]\s*(letters?|opinion|editorial|review|podcast|video|quiz|in pictures)\s*$/i,     12, 'opinion / test'],
  [/\?\s*$/, 6, 'question'],
]

// Promotions : jamais de pastille, rangées en bas.
// Uniquement le vocabulaire marchand (« best deals », « 30% off at »…) :
// « trade deal », « save 2,000 jobs » ou « Black Friday sales fall » sont de
// vraies informations et ne doivent pas être cachées.
const PROMO_RE = /\b(best (\w+ ){0,2}deals|deals? (on|of the day|alert|we have found|we found)|early deals|(up to |save )\d+% off|\d+% off (at|with|code|coupon|everything|sitewide)|save (up to )?[$€£]\d+|flash sale|coupons?|promo codes?|gift guides?|best (\w+ ){0,3}(to buy|for \d{4}|of \d{4}|under \$?\d+|we ve tested|we have tested)|buying guide|our favou?rite)\b/

// Rubriques identifiables dans l'URL (plus fiable que le titre)
const URL_RUBRIQUES = [
  [/\/(sport|football|cricket|tennis|formula1|golf|rugby-union|rugby-league|cycling|athletics)\//, 40, 'sport', true],
  [/\/(lifeandstyle|fashion|food|travel|tv-and-radio|film|music|books|games|culture|stage|artanddesign|wellness)\//, 25, 'rubrique loisirs', true],
  [/\/(commentisfree|opinion|podcasts?|newsletters?)\//, 14, 'opinion / podcast', false],
  [/\/(video|videos|av|in-pictures)\//, 10, 'vidéo / photo', true],
  [/\/(reviews?\/|gallery\/best-|best-|deals?[/-])|-review\/?$/, 30, 'test / bons plans', false],
  [/-podcast-\d+\/?$|\/podcast/, 14, 'podcast', false],
]
const URL_LIVE = /\/(live|live-news)\//

// Sources primaires : annonces de première main (posts officiels)
const SOURCES_PRIMAIRES = new Set(['OpenAI', 'Google AI'])

// Pondération des familles selon la colonne : une même info n'a pas le même
// poids dans « Monde » (géopolitique d'abord) et dans « IA » (tech d'abord).
const FAMILLES = {
  world:      { conflit: 1.2,  catastrophe: 1.15, politique: 1.1,  sante: 1.05, economie: 0.95, marches: 0.75, entreprises: 0.7,  justice: 1,    tech: 0.75, science: 0.85 },
  business:   { conflit: 0.9,  catastrophe: 0.85, politique: 0.95, sante: 0.8,  economie: 1.2,  marches: 1.2,  entreprises: 1.15, justice: 1.05, tech: 0.9,  science: 0.6  },
  technology: { conflit: 0.75, catastrophe: 0.7,  politique: 0.85, sante: 0.75, economie: 0.95, marches: 1,    entreprises: 1.1,  justice: 1.1,  tech: 1.2,  science: 0.95 },
  ai:         { conflit: 0.7,  catastrophe: 0.6,  politique: 0.85, sante: 0.7,  economie: 0.9,  marches: 0.95, entreprises: 1.1,  justice: 1.1,  tech: 1.25, science: 1    },
  science:    { conflit: 0.8,  catastrophe: 1.1,  politique: 0.8,  sante: 1.2,  economie: 0.7,  marches: 0.6,  entreprises: 0.7,  justice: 0.8,  tech: 1,    science: 1.35 },
}
// Familles « graves » : leurs signaux suspendent les pénalités de thème
const FAMILLES_GRAVES = new Set(['conflit', 'catastrophe', 'sante'])
// Familles dont un signal placé dans l'étiquette « Sujet : » est minoré
// (« Ukraine war: … ») ; pas la tech : « Gemini 3: … » nomme le sujet.
const FAMILLES_ETIQUETTE = new Set(['conflit', 'catastrophe', 'politique', 'sante', 'economie', 'justice'])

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

const nombre = s => MOTS_NOMBRES[s] ?? parseInt(s, 10)

/** Nombre de victimes cité (morts ; blessés et disparus comptés pour moitié), ou 0. */
export function victimes(t) {
  let max = 0
  const morts = new RegExp(`\\b${NB}\\s+(?:\\w+\\s+){0,2}?(?:are\\s+|were\\s+|have been\\s+)?(killed|dead|die|died|deaths|feared dead|shot dead)\\b`, 'g')
  const tue   = new RegExp(`\\bkill(?:s|ing|ed)?\\s+(?:at least\\s+|more than\\s+|over\\s+|up to\\s+)?${NB}\\b`, 'g')
  const bilan = /\bdeath toll (?:\w+ ){0,3}?(\d+)\b/g
  const moitie = new RegExp(`\\b${NB}\\s+(?:\\w+\\s+){0,2}?(?:are\\s+|were\\s+)?(injured|wounded|hurt|missing)\\b`, 'g')
  for (const m of t.matchAll(morts)) max = Math.max(max, nombre(m[1]))
  for (const m of t.matchAll(tue))   max = Math.max(max, nombre(m[1]))
  for (const m of t.matchAll(bilan)) max = Math.max(max, nombre(m[1]))
  for (const m of t.matchAll(moitie)) max = Math.max(max, nombre(m[1]) / 2)
  return max
}

// « 12,000 deaths a year », « could kill 39 million by 2050 » : une
// statistique ou une projection, pas un drame en cours
const STATISTIQUE_RE = /\b(a year|per year|each year|every year|annually|by 20\d\d|over the next|could kill|linked to)\b/

// Ampleur ajoutée au score (en plus du signal « victimes » de base)
function pointsVictimes(n) {
  if (n >= 1000) return 34
  if (n >= 100)  return 30
  if (n >= 20)   return 22
  if (n >= 10)   return 18
  if (n >= 5)    return 14
  if (n >= 1)    return 8
  return 0
}

/** Ampleur d'un mouvement de taux : un demi-point pèse plus qu'un quart. */
const GROS_MOUVEMENT_TAUX_RE = /\b(half (a )?(percentage )?point|(50|75|100) basis points|(50|75|100) ?bp|0\.5 (percentage )?points?|three quarters of a point|full (percentage )?point|jumbo)\b/

/** Magnitude de séisme citée (« magnitude 7.8 », « 6.1-magnitude »). */
function pointsMagnitude(t) {
  const m = /\bmagnitude (\d(?:\.\d)?)\b|\b(\d\.\d) magnitude\b/.exec(t)
  const v = m ? parseFloat(m[1] ?? m[2]) : 0
  if (v >= 7.5) return 24
  if (v >= 7)   return 18
  if (v >= 6)   return 8
  return 0
}

/** Ampleur humaine hors victimes : « 50 million customers », « 2m cars ». */
function pointsPersonnesTouchees(t) {
  const m = /\b(\d+(?:\.\d+)?)\s?(million|billion|m|bn)\s(?:\w+\s)?(users|customers|people|accounts|records|households|patients|passwords|children|computers|devices|machines|cars|vehicles)\b/.exec(t)
  if (!m) return 0
  const n = parseFloat(m[1]) * (m[2].startsWith('b') ? 1e9 : 1e6)
  return n >= 1e8 ? 16 : n >= 1e7 ? 12 : 8
}

/** Emplois en jeu : « 15,000 workers », « 2,000 jobs ». */
function pointsEmplois(t) {
  let max = 0
  for (const m of t.matchAll(/\b(\d+) (\w+ )?(jobs|workers|staff|employees|roles)\b/g)) max = Math.max(max, parseInt(m[1], 10))
  if (max >= 10000) return 12
  if (max >= 1000)  return 8
  return 0
}

/** Chaleur extrême : « temperatures hit 45C ». */
function pointsChaleur(t) {
  const m = /\b(\d{2})\s?c\b/.exec(t)
  return m && /temperature|heat/.test(t) && parseInt(m[1], 10) >= 40 ? 12 : 0
}

/** Portée géographique explicite. */
function pointsPortee(t) {
  return /\b(worldwide|nationwide|across (europe|england|the uk|britain|the us|the country|france|germany|belgium)|around the world)\b|\bglobal (\w+ )?(outage|recession|crisis|crash|shortage|sell ?off|markets?|pandemic|blackout)\b/.test(t) ? 8 : 0
}

// Annonce au conditionnel / au futur : moins solide qu'un fait accompli
const SPECULATIF_RE = /\b(to meet|plans? to|planning to|could|might|considers?|considering|weighs?|weighing|mulls?|expected to|threatens? to|threat to|proposes?|calls for|urges?|eyes|in talks to|seeks? to)\b/

// Événement évité ou démenti : « narrowly avoids recession », « denies… »
const EVITE_RE = /\b(survives? (a |the )?(no )?confidence vote|wins? (a |the )?confidence vote|avoids|avoided|averts|averted|denies|denied|rules out|ruled out|no evidence|false (claims?|reports?)|hoax)\b/

// Contexte boursier : sans lui, « surge », « sinks », « falls »… décrivent
// autre chose (« measles cases surge », « ferry sinks », « government falls »)
const CONTEXTE_MARCHE_RE = /\b(stocks?|shares|markets?|index|indices|ftse|dow|s&p|nasdaq|bel ?20|cac|dax|nikkei|bitcoin|crypto\w*|ethereum|prices?|oil|crude|brent|gas|gold|pound|sterling|euro|dollar|yen|yuan|currency|bonds?|yields?|valuation|value|wall street|sales|profits?|revenue)\b/

// Petits modèles d'IA : une annonce, mais pas un modèle phare
const PETIT_MODELE_RE = /\b(mini|nano|flash|lite|small|haiku)\b/

// « Ukraine war: The farmers… » : le préfixe est une étiquette de rubrique.
const ETIQUETTE_RE = /^\s*([^:]{3,40}):\s+(.+)$/
const POIDS_ETIQUETTE = 0.55
// Étiquette-rubrique (« Ukraine war: », « Energy crisis: ») : minorée.
// Étiquette-événement (« Coup attempt in Bolivia: ») : comptée pleinement.
const RUBRIQUE_RE = /\b(war|wars|conflict|crisis|crises|election|elections|vote|protests?|unrest|talks|trial|inquiry|row|scandal|latest|live|explained|analysis|recap|briefing|updates?|outbreak|pandemic|tariffs|economy|budget|news)\s*$/
// Corps d'étiquette qui annonce un reportage plutôt qu'un événement
const REPORTAGE_RE = /^ (the|how|why|what|inside|meet|my|our|a|an|life|i|when|where|who|living|on the)\b/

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
  const brutTitre = String(titre ?? '')
  const t = normaliser(brutTitre)
  const familles = FAMILLES[categorie] ?? FAMILLES.world
  const chemin = (() => { try { return new URL(url).pathname.toLowerCase() } catch { return '' } })()

  const promo = PROMO_RE.test(t) || /\/(deals?|coupons?)\//.test(chemin)

  // Signaux d'événement (corps du titre ; étiquette « Sujet : » minorée)
  const etiquette = ETIQUETTE_RE.exec(brutTitre)
  const tCorps = etiquette ? normaliser(etiquette[2]) : t
  const tEtiquette = etiquette ? normaliser(etiquette[1]) : ''
  const touches = []
  for (const [re, poids, famille, raison] of SIGNAUX) {
    let coef = 0
    const corps = re.test(tCorps)
    if (corps) coef = 1
    else if (etiquette && re.test(tEtiquette)) coef = FAMILLES_ETIQUETTE.has(famille) && RUBRIQUE_RE.test(tEtiquette) ? POIDS_ETIQUETTE : 1
    else if (re.test(t)) coef = 1    // motif à cheval sur les deux parties
    if (!coef) continue
    if (raison === 'nouveau modèle IA' && PETIT_MODELE_RE.test(t)) coef *= 0.6
    if ((raison === 'mouvement de marché' || raison === 'variation' || raison === 'record boursier')
        && !CONTEXTE_MARCHE_RE.test(t)) continue
    touches.push({ v: poids * coef * (familles[famille] ?? 1), raison, famille, corps })
  }

  // Victimes (un âge entre virgules — « Gene Smith, 85, dies » — n'en est pas)
  const nVictimes = victimes(normaliser(brutTitre.replace(/,\s*\d{1,3}\s*,/g, ',')))
  const statistique = STATISTIQUE_RE.test(t)
  if (nVictimes > 0) {
    touches.push({ v: 20 * (statistique ? 0.6 : 1) * (familles.conflit ?? 1), raison: 'victimes', famille: 'conflit', corps: true })
  }
  touches.sort((a, b) => b.v - a.v)
  // « may » minuscule dans le titre original = verbe ; « May » = le mois
  const speculatif = SPECULATIF_RE.test(t) || /\bmay\b/.test(brutTitre)
  const evite = EVITE_RE.test(t)
  const signal = Math.min(65, cumulDegressif(touches.map(x => x.v)) * (speculatif ? 0.85 : 1) * (evite ? 0.6 : 1))
  const grave = nVictimes >= 5 || touches.some(x => FAMILLES_GRAVES.has(x.famille) && x.v >= 28)

  // Entités (un seul compte par groupe, le plus lourd)
  const parGroupe = new Map()
  for (const e of ENTITES) {
    const ok = e.brut ? e.re.test(` ${brutTitre} `) : e.re.test(t)
    if (ok) parGroupe.set(e.groupe, Math.max(parGroupe.get(e.groupe) ?? 0, e.poids))
  }
  let entites = Math.min(32, cumulDegressif([...parGroupe.values()], [1, 0.4, 0.15]))
  // Une entité seule (« Trump dit… », « Apple : notre test ») n'est pas un événement
  if (signal < 15) entites *= 0.5

  // Une capitalisation boursière se chiffre en milliers de milliards : sa
  // taille compte moins qu'un montant réellement dépensé ou perdu
  const capitalisation = touches.some(x => x.raison === 'capitalisation')
  const montant = pointsMontant(montantMax(t)) * (capitalisation ? 0.5 : 1)
  const ampleur = pointsPourcentage(t) + pointsMagnitude(t) + pointsPersonnesTouchees(t)
    + pointsVictimes(nVictimes) * (statistique ? 0.5 : 1) + pointsChaleur(t) + pointsPortee(t) + pointsEmplois(t)

  let bonus = 0
  if (touches.some(x => x.raison === 'taux directeurs') && GROS_MOUVEMENT_TAUX_RE.test(t)) bonus += 8
  if (SOURCES_PRIMAIRES.has(source) && (categorie === 'ai' || categorie === 'technology')
      && touches.some(x => ['lancement', 'nouveau modèle IA', 'modèle de pointe'].includes(x.raison))) bonus += 8
  if (URL_LIVE.test(chemin)) bonus += 8   // suivi en direct = événement en cours
  // Colonne IA : un nouveau modèle des trois laboratoires de pointe pèse
  // plus lourd que celui d'un acteur secondaire (choix éditorial assumé)
  if (categorie === 'ai' && touches.some(x => x.raison === 'nouveau modèle IA')
      && ['openai', 'anthropic', 'google'].some(g => parGroupe.has(g))) bonus += 8

  let malus = 0
  const raisonsMalus = []
  const appliquer = (poids, raison, suspensible) => {
    malus += suspensible && grave ? poids * 0.1 : poids
    raisonsMalus.push(raison)
  }
  for (const [re, poids, raison, suspensible] of PENALITES) if (re.test(t)) appliquer(poids, raison, suspensible)
  for (const [re, poids, raison] of PENALITES_BRUTES) if (re.test(brutTitre)) appliquer(poids, raison, false)
  for (const [re, poids, raison, suspensible] of URL_RUBRIQUES) if (re.test(chemin)) appliquer(poids, raison, suspensible)
  // Reportage sous étiquette (« Ukraine war: The volunteers knitting… »)
  if (etiquette && REPORTAGE_RE.test(tCorps) && !touches.some(x => x.corps && x.v >= 24)) {
    appliquer(20, 'reportage', false)
  }
  if (promo) { malus += 60; raisonsMalus.push('promotion') }
  malus = Math.min(80, malus)

  const brut = signal + entites + montant + ampleur + bonus - malus
  const score = Math.max(0, Math.min(100, Math.round(brut)))

  const raisons = [...new Set(touches.map(x => x.raison))].slice(0, 3)
  if (montant >= 10) raisons.push('montant élevé')
  if (raisonsMalus.length) raisons.push(...[...new Set(raisonsMalus)].map(r => `− ${r}`))

  return { score, importance: promo ? null : niveau(score, categorie), raisons, promo }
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
  if (mot.length > 5 && mot.endsWith('ing')) mot = mot.slice(0, -3)
  else if (mot.length > 4 && mot.endsWith('ed')) mot = mot.slice(0, -2)
  else if (mot.length > 4 && mot.endsWith('es')) mot = mot.slice(0, -2)
  else if (mot.length > 3 && mot.endsWith('s') && !mot.endsWith('ss')) mot = mot.slice(0, -1)
  // « banned » → « bann » → « ban » ; « collapse » / « collapses » → « collaps »
  if (/([bdgmnprt])\1$/.test(mot)) mot = mot.slice(0, -1)
  if (mot.length > 4 && mot.endsWith('e')) mot = mot.slice(0, -1)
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
  italian: 'italy', spanish: 'spain', polish: 'poland', dutch: 'netherlands', turkish: 'turkey',
  mexican: 'mexico', canadian: 'canada', korean: 'korea', brazilian: 'brazil', swiss: 'switzerland',
  austrian: 'austria', greek: 'greece', irish: 'ireland', swedish: 'sweden', danish: 'denmark',
  norwegian: 'norway', finnish: 'finland', portuguese: 'portugal', hungarian: 'hungary',
  syrian: 'syria', lebanese: 'lebanon', egyptian: 'egypt', saudi: 'saudi arabia', afghan: 'afghanistan',
  pakistani: 'pakistan', venezuelan: 'venezuela', argentine: 'argentina', australian: 'australia',
  vw: 'volkswagen', plant: 'factory', plants: 'factory', factories: 'factory',
  shut: 'close', shuts: 'close', closes: 'close', closing: 'close', closure: 'close', closures: 'close',
  cow: 'cattle', cows: 'cattle', detected: 'found', detects: 'found', finds: 'found',
  unveils: 'launch', unveiled: 'launch', unveil: 'launch', releases: 'launch', released: 'launch',
  release: 'launch', launches: 'launch', launched: 'launch', introduces: 'launch',
}

// Expressions de plusieurs mots ramenées à un seul jeton avant découpage
const EXPRESSIONS = [
  [/ federal reserve /g, ' fed '], [/ silicon valley bank /g, ' svb '],
  [/ united states /g, ' america '], [/ united kingdom /g, ' britain '],
  [/ european union /g, ' eu '], [/ saudi arabia /g, ' saudiarabia '],
  [/ south korea /g, ' korea '], [/ north korea /g, ' northkorea '],
]

// Pays (forme canonique) : deux titres qui citent des pays entièrement
// différents parlent de deux sujets différents (« grève en Belgique » ≠
// « grève en France »), même si tout le reste du vocabulaire est commun.
const PAYS = new Set(`france britain germany russia ukraine israel china america iran belgium japan india
  palestine italy spain poland netherlands turkey mexico canada korea northkorea brazil switzerland austria
  greece ireland sweden denmark norway finland portugal hungary syria lebanon egypt saudiarabia afghanistan
  pakistan venezuela argentina australia taiwan philippines indonesia nigeria niger kenya sudan yemen iraq
  libya georgia serbia greenland gaza myanmar bangladesh vietnam thailand chile colombia peru bolivia
  ethiopia somalia congo morocco algeria tunisia qatar jordan armenia azerbaijan belarus moldova romania
  bulgaria croatia czechia slovakia luxembourg iceland cuba haiti`.split(/\s+/).filter(Boolean))

function jetons(titre) {
  let t = normaliser(titre)
  for (const [re, par] of EXPRESSIONS) t = t.replace(re, par)
  const mots = t.trim().split(' ').flatMap(m => (CANONIQUES[m] ?? m).split(' '))
  // « US » / « U.S. » (mot vide en minuscules) : repéré sur le titre brut
  if (/\b(US|USA)\b|\bU\.S\.(?!\w)/.test(titre)) mots.push('america')
  return mots
}

/**
 * Noms propres d'un titre (mots portant une majuscule : « Dnipro »,
 * « Netflix », « iPhone »), ramenés à la même forme que motsCles.
 */
export function nomsPropres(titre) {
  const propres = new Set()
  // Suites de mots à majuscule prises ensemble : « Silicon Valley Bank » → svb
  for (const suite of titre.match(/[\w'’.-]*[A-Z][\w'’.-]*(?: [\w'’.-]*[A-Z][\w'’.-]*)*/g) ?? []) {
    for (const m of motsCles(suite)) propres.add(m)
  }
  return propres
}

/** Pays cités dans un titre (forme canonique). */
export function paysCites(titre) {
  return new Set(jetons(titre).filter(m => PAYS.has(m)))
}

export function motsCles(titre) {
  return new Set(
    jetons(titre)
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
  const pays = articles.map(a => paysCites(a.title))
  const propres = articles.map(a => nomsPropres(a.title))
  const absentDe = (i, j) => [...propres[i]].some(p => !mots[j].has(p))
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
      // Pays cités des deux côtés mais aucun en commun : sujets distincts
      if (pays[i].size && pays[j].size && ![...pays[i]].some(p => pays[j].has(p))) continue
      // Chaque titre nomme quelqu'un / quelque chose que l'autre ignore
      // (« frappes sur Dnipro » / « frappes sur Kherson », « Netflix » /
      // « Spotify » augmente ses prix) : deux sujets distincts
      if (absentDe(i, j) && absentDe(j, i)) continue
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
    // Une info critique reste d'actualité plus longtemps (un cessez-le-feu
    // annoncé ce matin doit encore figurer en haut de colonne ce soir)
    const critique = !rep.promo && niveau(score, categorie) === 'critical'
    const fraicheur = critique
      ? 0.5 + 0.5 * Math.pow(0.5, age / (demiVie * 2))
      : 0.25 + 0.75 * Math.pow(0.5, age / demiVie)
    const raisons = sources.length > 1 ? [`${sources.length} sources`, ...rep.raisons] : rep.raisons
    return {
      article: {
        title:       rep.a.title,
        url:         rep.a.url,
        source:      rep.a.source,
        publishedAt: rep.a.publishedAt ?? null,
        importance:  rep.promo ? null : niveau(score, categorie),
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

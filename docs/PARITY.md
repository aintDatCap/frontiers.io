# Stato di parità con HOI3 / TFH

La build frontiers.io implementa un insieme ampio di meccaniche indipendenti. **Nessuna riga implica equivalenza 1:1**: senza installazione originale accessibile, dati completi e confronto sistematico, non è possibile certificare parità.

| Area               | Implementazione presente                                                                                                                              | Differenze e lavoro residuo                                                                                |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Tempo/scenari      | Tick orario/giornaliero, seed, quattro scenari 1936/39/41/44, snapshot locale                                                                         | Date, condizioni di partenza e confini approssimati; scenari minori assenti                                |
| Mappa              | Province, zone marine, proprietà/controllo, infrastrutture, terreno, basi, forti, VP, raster locale                                                   | Mappa indipendente semplificata; geografia storica, fiumi, stretti e regole originali incomplete           |
| Economia           | Sette materiali, energia a flusso, stabilimenti provinciali interi e cantieri, investimenti, linee di equipaggiamento, scorte, personale indipendente | Modello originale e dati sintetici; bilanciamento di lungo periodo e precisione storica non certificati    |
| Ricerca            | Programmi nazionali, capacità finite con prerequisiti, modelli sbloccabili, licenze e apprendimento                                                   | Catalogo e formule indipendenti; alberi/modelli storici incompleti                                         |
| Comando            | Divisioni, brigate, flotte, aviazione, HQ e gerarchia, ordini contestuali e piani eseguibili                                                          | OOB storici, leader, ranghi e tratti incompleti; automatismi semplificati                                  |
| Combattimento      | Frontage, riserve, stacking, corazza/penetrazione, combined arms, terreno/meteo, ritirata                                                             | Formule, selezione tattiche, progressione e comportamento esatto non verificati                            |
| Logistica          | Rete terrestre, carburante, convogli con inventario mercantile e carico finito, accesso militare, porti, raggio navale                                | Capacità e distribuzione logistica non equivalenti; trasporto acquisti immediato su rotte ammissibili      |
| Aviazione e marina | Missioni aeree, bombardamenti, intercettazione, pattugliamento, raid su convogli                                                                      | Modelli, screening, posizionamento, missioni e interazioni dettagliate non completi                        |
| Operazioni         | Trasporto, sbarchi, assalti aviotrasportati, ridispiegamento strategico                                                                               | Assalti e trasporti semplificati, senza tutti i vincoli originali                                          |
| Politica           | Leggi, ministri generici, partiti, elezioni, occupazione, resistenza                                                                                  | Personaggi e storia originali, condizioni ed effetti incompleti                                            |
| Diplomazia         | Fazioni, guerra/pace, influenza, patti, garanzie, accesso, lend-lease, war goals                                                                      | Esiti, regole diplomatiche e scenari storici incompleti                                                    |
| Intelligence       | Spie, missioni, controspionaggio                                                                                                                      | Operazioni coperte e probabilità originali non complete                                                    |
| Eventi e decisioni | Selezione di eventi storici, decisioni, resa, statistiche                                                                                             | Nessun interprete completo degli script HOI3                                                               |
| IA                 | Pianificazione di linee, scorte, commercio, investimenti, ricerca e reclutamento con vincoli reali; ordini militari e delega HQ                       | Ottimizzazione strategica e calibrazione su campagne lunghe non certificate                                |
| TFH                | Custom Game, armor/piercing, combined arms, piani operativi eseguibili, lend-lease, ledger                                                            | Tratti acquisiti completi, unità élite nazionali, tattiche e scenari dedicati non riprodotti integralmente |
| Interfaccia        | Mappa Three.js/PixiJS, schede di gestione, ricerca, velocità, salvataggi e import/export                                                              | UI autonoma in inglese, niente multiplayer, mod escluse su richiesta                                       |

## Stato e verifiche

Il contratto gameplay per lo schema v7 è [UNIFIED_GAMEPLAY.md](UNIFIED_GAMEPLAY.md); [STRATEGIC_COMMAND.md](STRATEGIC_COMMAND.md) conserva i contratti condivisi.
La revisione visiva Strategic Atlas è implementata; vedere [MAP.md](MAP.md) e [STRATEGIC_ATLAS_REVIEW.md](STRATEGIC_ATLAS_REVIEW.md).
Il formato corrente dei salvataggi è v7. Le precedenti versioni non sono supportate.
I risultati storici dei test sono nella storia Git; verificare HEAD con i
comandi del README. Non sono certificate campagne complete fino al 1948,
parità storica, importazione reale o bilanciamento di lungo periodo.

## Riferimenti e criterio di completamento

Riferimento pubblico: [manuale Their Finest Hour](https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/214986/manuals/HeartsofIronIII_TheirFinestHour_Onlinemanual.pdf?t=1589808801), [scheda Steam TFH](https://store.steampowered.com/app/214986/). Per dichiarare un clone completo occorre individuare edizione/patch, confrontare ogni meccanica e dataset con il gioco originale, verificare importazione reale, aggiungere le parti mancanti, eseguire test di bilanciamento e campagne lunghe. Questa build non soddisfa ancora quel criterio.

# Stato di parità con HOI3 / TFH

La build frontiers.io implementa un insieme ampio di meccaniche indipendenti. **Nessuna riga implica equivalenza 1:1**: senza installazione originale accessibile, dati completi e confronto sistematico, non è possibile certificare parità.

| Area               | Implementazione presente                                                                            | Differenze e lavoro residuo                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Tempo/scenari      | Tick orario/giornaliero, seed, quattro scenari 1936/39/41/44, snapshot locale                       | Date, condizioni di partenza e confini approssimati; scenari minori assenti                                |
| Mappa              | Province, zone marine, proprietà/controllo, infrastrutture, terreno, basi, forti, VP, raster locale | Mappa indipendente semplificata; geografia storica, fiumi, stretti e regole originali incomplete           |
| Economia           | IC, risorse, conversioni, bilancio, produzione, riserve, rinforzi, aggiornamenti, manpower          | Bilanciamento, catalogo, formule e bonus non equivalenti                                                   |
| Ricerca            | Coda, prerequisiti, leadership, dottrine, esperienza pratica e decadimento                          | Alberi tecnologici e modelli storici incompleti                                                            |
| Comando            | Divisioni, brigate, flotte, aviazione, HQ e gerarchia, obiettivi e stances                          | OOB storici, leader, ranghi e tratti incompleti; automatismi semplificati                                  |
| Combattimento      | Frontage, riserve, stacking, corazza/penetrazione, combined arms, terreno/meteo, ritirata           | Formule, selezione tattiche, progressione e comportamento esatto non verificati                            |
| Logistica          | Rete terrestre, carburante, convogli, accesso militare, porti, raggio navale                        | Capacità e distribuzione logistica non equivalenti                                                         |
| Aviazione e marina | Missioni aeree, bombardamenti, intercettazione, pattugliamento, raid su convogli                    | Modelli, screening, posizionamento, missioni e interazioni dettagliate non completi                        |
| Operazioni         | Trasporto, sbarchi, assalti aviotrasportati, ridispiegamento strategico                             | Assalti e trasporti semplificati, senza tutti i vincoli originali                                          |
| Politica           | Leggi, ministri generici, partiti, elezioni, occupazione, resistenza                                | Personaggi e storia originali, condizioni ed effetti incompleti                                            |
| Diplomazia         | Fazioni, guerra/pace, influenza, patti, garanzie, accesso, lend-lease, war goals                    | Esiti, regole diplomatiche e scenari storici incompleti                                                    |
| Intelligence       | Spie, missioni, controspionaggio                                                                    | Operazioni coperte e probabilità originali non complete                                                    |
| Eventi e decisioni | Selezione di eventi storici, decisioni, resa, statistiche                                           | Nessun interprete completo degli script HOI3                                                               |
| IA                 | Bilanci, ricerca, produzione, ordini, ricerca percorsi; delega HQ                                   | Nessuna equivalenza con l'IA originale, calibrazione lunga campagna necessaria                             |
| TFH                | Custom Game, armor/piercing, combined arms, piani grafici, lend-lease, ledger                       | Tratti acquisiti completi, unità élite nazionali, tattiche e scenari dedicati non riprodotti integralmente |
| Interfaccia        | Mappa Three.js/PixiJS, schede di gestione, ricerca, velocità, salvataggi e import/export            | UI autonoma in inglese, niente multiplayer, mod escluse su richiesta                                       |

## Verifiche svolte

- 43 test TypeScript: tra gli altri mappa, scenari, round trip salvataggi, economia, operazioni, governo, teatro, ordini.
- 4 test Python: parser/importatore su fixture.
- Build TypeScript/Vite completato.
- Browser locale: avvio campagna, produzione, avanzamento di un giorno, salvataggio, Custom Game, politica.
- Simulazioni brevi dei quattro scenari; nessuna certificazione di campagne complete fino al 1948.

## Riferimenti e criterio di completamento

Riferimento pubblico: [manuale Their Finest Hour](https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/214986/manuals/HeartsofIronIII_TheirFinestHour_Onlinemanual.pdf?t=1589808801), [scheda Steam TFH](https://store.steampowered.com/app/214986/). Per dichiarare un clone completo occorre individuare edizione/patch, confrontare ogni meccanica e dataset con il gioco originale, verificare importazione reale, aggiungere le parti mancanti, eseguire test di bilanciamento e campagne lunghe. Questa build non soddisfa ancora quel criterio.

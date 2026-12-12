# Mappa di frontiers.io

## Dati e generazione

La mappa indipendente usa i confini Natural Earth 1:50m distribuiti con world-atlas. Le province di gioco sono generate con un partizionamento Voronoi perturbato e ritagliato per territorio, non sono province amministrative storiche né le province originali di HOI3. I territori separati, comprese le isole, vengono separati in componenti connesse; le adiacenze sono ricavate dai bordi condivisi, non dalle distanze fra i centri.

- 25.948 province e zone marine: 22.031 terrestri, 3.917 marine.
- 72 nazioni giocabili nella mappa indipendente.
- Raster ID 3.600 × 1.500 (5.400.000 celle), contro le precedenti 360 × 150.
- RLE a coppie ID/lunghezza, decodificato in Int32Array con controlli di validità.
- Coordinate geografiche periodiche: i poligoni che attraversano l'antimeridiano sono srotolati prima della rasterizzazione; le adiacenze attraversano ±180°. La visualizzazione inizia a −160° per non spezzare la Siberia orientale.

## Rendering

Three.js renderizza tre livelli di geometria con quote dal DEM 1.440 × 600, illuminate e amplificate per leggibilità. Le mesh operative e tattiche sono suddivise in chunk di 60 × 60 unità cartografiche, con UV globali, normali coerenti e frustum culling automatico. Un materiale GPU composito usa una texture Natural Earth I (7.200 × 3.000, WebP) con copertura vegetale e rilievo ombreggiato, combinandola con rilievo 3D e microtexture procedurali continue. Foreste, pianure, rocce e deserti sono materiali coerenti con il paesaggio; non ci sono più alberi e dune istanziati casualmente. I fiumi sono nastri tridimensionali basati sui centerline Natural Earth.

La vista politica applica un LOD continuo: colori nazionali dominanti fino a circa 1×, transizione graduale fino a 10×, poi terreno dominante; i dettagli di superficie aumentano tra 4× e 18×. La modalità Terrain mostra sempre il terreno; le altre modalità tematiche conservano la propria colorazione. Lo zoom massimo è 48×.

I contorni sono polilinee condivise estratte dalla raster ID, con giunzioni preservate, smussatura limitata a una frazione di cella e semplificazione geometrica. Sono indicizzati spazialmente per disegnare solo le linee visibili; i confini nazionali sono prioritari, quelli provinciali e marittimi sono assenti fino a 8×, poi emergono gradualmente fino a 14×. Anche il contorno della provincia selezionata rispetta la soglia (il marker rimane visibile). La selezione utilizza le stesse curve (per le mappe importate e ridimensionate mantiene il raster originale). Gli ID, le adiacenze e i salvataggi non cambiano. Le linee seguono il rilievo; lo spessore di linee, contatori e selezione è controllato in pixel a schermo. La camera ortografica rimane verticale fino a 4× e raggiunge gradualmente i 30° a 12×; proiezione e picking usano le quote del LOD effettivo.

Controlli: trascinamento col tasto sinistro o centrale, WASD/frecce direzionali, rotella con ancoraggio al cursore, pulsanti +/−, World e Capital; clic sinistro per selezionare e destro per ordinare il movimento di un'unità. In caso di indisponibilità della seconda istanza WebGL, la mappa PixiJS rimane piatta e giocabile.

## Budget grafico e diagnostica

| Livello    | Zoom     | Triangoli del terreno globale   | Confini e dettagli                                                                                                                          |
| ---------- | -------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Strategico | Sotto 4× | 12.000                          | Confini nazionali e coste semplificati, shader a due texture senza rumore procedurale fino a 3,2×, contatori aggregati per nazione e cella. |
| Operativo  | 4–12×    | 108.000 (solo i chunk visibili) | Rilievo medio, fiumi principali da 6×, confini provinciali da oltre 8×.                                                                     |
| Tattico    | Da 12×   | 432.000 (solo i chunk visibili) | Rilievo completo, tutti i fiumi, shader dettagliato e contorni completi a 14×.                                                              |

La cache strategica dei bordi è invalidata solo quando cambia il controllo territoriale. PixiJS riutilizza contatori ed etichette; il calcolo della visibilità militare non viene ripetuto a ogni movimento della camera. Il rendering è su richiesta: a camera ferma e con stato invariato, non viene disegnato alcun frame. La risoluzione del solo terreno scende temporaneamente durante i movimenti (DPR 0,75/0,85/1 a seconda del livello), tornando a quella nativa, limitata a 2, quando il movimento termina. La risoluzione di PixiJS e dell'interfaccia resta indipendente.

Premere **F3** per vedere il livello LOD, zoom, FPS e intervallo medio tra frame durante il movimento, tempo CPU di preparazione/invio, triangoli e draw call Three.js, risoluzione, contorni provinciali, ricostruzioni dei bordi e frame PixiJS. Le misurazioni CPU non rappresentano il tempo di esecuzione GPU; a camera ferma il pannello segnala idle (on demand).

### Benchmark riproducibile

Con Chrome installato e un server del gioco già in esecuzione:

```bash
PLAYWRIGHT_CHANNEL=chrome node scripts/benchmark-map.mjs http://127.0.0.1:5173/
```

Lo script avvia Chrome headless con SwiftShader (rendering software), risoluzione 1.440 × 900 e DPR 1. Misura callback requestAnimationFrame e invocazioni di quattro funzioni WebGL2 durante 2,5 secondi di inattività a vista mondo e 2,5 secondi di panning alternato a circa 2,31×. Gli FPS a riposo rappresentano la cadenza del browser, non frame effettivamente disegnati. Le chiamate WebGL2 contate non sono una misura del tempo GPU.

Confronto isolato sullo stesso snapshot di simulazione 5d4c23e, prima e dopo l'applicazione delle modifiche alla sola mappa (singola esecuzione per versione, build statici):

| Metrica                      |   Prima |   Dopo |
| ---------------------------- | ------: | -----: |
| FPS durante panning          |     2,1 |   18,5 |
| Chiamate WebGL2 a riposo     |       9 |      0 |
| Triangoli globali strategici | 432.000 | 12.000 |

È una prova sotto carico software, non una garanzia di FPS sulla GPU fisica. Il benchmark serve a individuare regressioni e confrontare configurazioni equivalenti.

## Riproducibilità

```bash
npm ci
npm run map
npm run map:rivers
uv venv .venv
uv pip install --python .venv/bin/python Pillow
.venv/bin/python scripts/setup-elevation.py
.venv/bin/python scripts/setup-terrain.py
```

Gli asset risultanti sono versionati, quindi giocare non richiede rete esterna. La rigenerazione della texture, dei fiumi e delle quote richiede accesso ai rispettivi dataset pubblici. Non è necessario Blender. Crediti e attribuzioni completi in [public/map-credits.txt](../public/map-credits.txt).

## Limiti

La geografia politica del 1936 è una ricostruzione approssimata da dati contemporanei con regole storiche; non garantisce esattezza amministrativa. La copertura vegetale visiva proviene da Natural Earth e i biomi di gioco sono stimati per fasce e regioni: non si tratta di una ricostruzione storica del 1936. I contorni vettoriali levigano il raster delle province senza introdurre nuovi dati geografici amministrativi. Le quote sono reali ma semplificate. Il taglio grafico sul Pacifico resta un limite della proiezione bidimensionale della superficie terrestre; non è un globo navigabile senza fine.

L'importatore locale conserva i suoi dati e la propria identità di mappa: l'altimetria e i fiumi geografici indipendenti non vengono applicati a coordinate importate potenzialmente diverse. Le vecchie campagne generate con la griglia precedente non possono essere caricate nella nuova mappa perché gli ID e le adiacenze sono cambiati. Il formato di salvataggio legacy viene comunque riconosciuto quando l'identità della mappa coincide.

### Animazioni delle miniature e combattimento

Le miniature utilizzano il clock accumulato della presentazione, non quello della simulazione. La finestra di rendering su richiesta dipende dal ciclo più lungo tra le miniature attive e dalle transizioni; i cicli navali possono raggiungere la propria fine prima di sospendere il rendering. La pausa esplicita sospende il clock e il cambio LOD mantiene la fase delle formazioni ancora candidate. La visibilità resta filtrata dalle regole esistenti di fog of war. I soldati appiedati, gli aerei in decollo e i siluri sono parti grafiche, non entità militari aggiuntive.

Le trasformazioni delle parti rigide e la loro opacità sono raggruppate per asset con instancing e una texture dati per batch. I limiti di 64 miniature e 100.000 triangoli, il fallback ai contatori e i due contesti WebGL esistenti sono preservati. La diagnostica comprende `unitModelCombatVisuals`, che conta le parti transitorie dedicate visibili. Il [rapporto comparativo](unit-model-review/combat-overhaul/README.md) include un benchmark con 24 battaglie risolte e prove browser sulla mappa reale.

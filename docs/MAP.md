# Mappa di frontiers.io

## Dati e generazione

La mappa indipendente usa i confini Natural Earth 1:50m distribuiti con world-atlas. Le province di gioco sono generate con un partizionamento Voronoi perturbato e ritagliato per territorio, non sono province amministrative storiche né le province originali di HOI3. I territori separati, comprese le isole, vengono separati in componenti connesse; le adiacenze sono ricavate dai bordi condivisi, non dalle distanze fra i centri.

- 25.948 province e zone marine: 22.031 terrestri, 3.917 marine.
- 72 nazioni giocabili nella mappa indipendente.
- Raster ID 3.600 × 1.500 (5.400.000 celle), contro le precedenti 360 × 150.
- RLE a coppie ID/lunghezza, decodificato in Int32Array con controlli di validità.
- Coordinate geografiche periodiche: i poligoni che attraversano l'antimeridiano sono srotolati prima della rasterizzazione; le adiacenze attraversano ±180°. La visualizzazione inizia a −160° per non spezzare la Siberia orientale.

## Rendering

Three.js renderizza una mesh di 720 × 300 suddivisioni, con quote dal DEM 1.440 × 600, illuminate e amplificate per leggibilità. Un materiale GPU composito usa una texture Natural Earth I (7.200 × 3.000, WebP) con copertura vegetale e rilievo ombreggiato, combinandola con rilievo 3D e microtexture procedurali continue. Foreste, pianure, rocce e deserti sono materiali coerenti con il paesaggio; non ci sono più alberi e dune istanziati casualmente. I fiumi sono nastri tridimensionali basati sui centerline Natural Earth.

La vista politica applica un LOD continuo: colori nazionali dominanti fino a circa 1×, transizione graduale fino a 10×, poi terreno dominante; i dettagli di superficie aumentano tra 2× e 18×. La modalità Terrain mostra sempre il terreno; le altre modalità tematiche conservano la propria colorazione. Lo zoom massimo è 48×.

I contorni sono polilinee condivise estratte dalla raster ID, con giunzioni preservate, smussatura limitata a una frazione di cella e semplificazione geometrica. Sono indicizzati spazialmente per disegnare solo le linee visibili; i confini nazionali sono prioritari, quelli provinciali emergono gradualmente durante lo zoom. La selezione utilizza le stesse curve (per le mappe importate e ridimensionate mantiene il raster originale). Gli ID, le adiacenze e i salvataggi non cambiano. Le linee seguono il rilievo; lo spessore di linee, contatori e selezione è controllato in pixel a schermo. La camera ortografica passa gradualmente dalla vista verticale a 30° d'inclinazione.

Controlli: trascinamento col tasto sinistro o centrale, WASD/frecce direzionali, rotella con ancoraggio al cursore, pulsanti +/−, World e Capital; clic sinistro per selezionare e destro per ordinare il movimento di un'unità. In caso di indisponibilità della seconda istanza WebGL, la mappa PixiJS rimane piatta e giocabile.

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

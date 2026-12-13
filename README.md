# frontiers.io — sviluppo web

Grand strategy indipendente ispirato a Hearts of Iron III / Their Finest Hour. È una build giocabile, non una riproduzione 1:1 del motore o dei dati originali.

## Avvio

```bash
cd ~/Projects/frontiers-io
npm ci
npm run dev
```

Aprire http://127.0.0.1:5173/ sul PC. Node.js recente richiesto (sviluppato con Node 26). Il server è vincolato a localhost.

```bash
npm run build
npm run preview
npm test
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
npm run format:check
uvx ruff format --check scripts tests
.venv/bin/python -m unittest discover -s tests -p '*_test.py'
```

Il test browser usa Chrome già installato; in alternativa eseguire `npx playwright install chromium` e poi `npm run test:browser`. Il build statico si trova in `dist/`. Per i test Python creare un ambiente virtuale e installare Pillow se non già presente:

```bash
uv venv .venv
uv pip install --python .venv/bin/python Pillow
```

## Giocare

Scegliere scenario e nazione, oppure personalizzare diplomazia, tecnologie e schieramenti con Custom Game. La simulazione parte in pausa. Selezionare province e unità sulla mappa, impartire ordini e regolare la velocità. Le schede consentono di gestire industria, ricerca, comando, operazioni, politica, diplomazia, intelligence, convogli, piani e statistiche. Salvataggi locali in IndexedDB con esportazione/importazione JSON. Il formato corrente è frontiers.io v4: le versioni 1–3 e Iron Atlas non sono supportate; i dati precedenti non vengono cancellati. Avviare una nuova campagna. La mappa supporta trascinamento, WASD/frecce, zoom graduale verso il cursore, rilievi 3D e selezione delle province.

## Architettura

- TypeScript: stato serializzabile, simulazione oraria/giornaliera, moduli economici, militari e politici.
- Three.js: superficie 3D con altimetria, fiumi, foreste e deserti; PixiJS: contatori, selezione, camera tattica, modalità mappa e piani.
- Vite: sviluppo e distribuzione statica.
- Mappa indipendente: 25.948 province/zone irregolari (22.031 terrestri, 3.917 marine), 72 nazioni giocabili, dati Natural Earth tramite world-atlas, rielaborazione geometrica e storica approssimata. Raster 3.600 × 1.500. Rigenerazione e dettagli in [MAP.md](docs/MAP.md).
- Importatore Python facoltativo per una copia locale di HOI3, vedi [IMPORT.md](docs/IMPORT.md).

## Stato della build

Verifiche automatiche: 122 test TypeScript e 12 scenari browser end-to-end, inclusa la mappa 3D (selezione, zoom, ordini, modalità, camera, antimeridiano e riavvio della campagna). Non è stato possibile verificare l'importazione contro una vera installazione del gioco: i file originali non sono stati trovati. I test sintetici non dimostrano parità con HOI3. Interfaccia in inglese, nessun supporto mod o multiplayer.

Per le differenze e i limiti vedere [PARITY.md](docs/PARITY.md).

## Prossima revisione — Strategic Command

La build corrente è Foundations (commit 0dd5b15, formato v4). Il nuovo redesign è documentato ma non ancora implementato.

- [STRATEGIC_COMMAND.md](docs/STRATEGIC_COMMAND.md): specifica unica per architettura, gameplay, economia, ricerca, produzione, UX e accettazione.
- [ART_BIBLE.md](docs/ART_BIBLE.md): direzione artistica, asset illustrati e pipeline.
- [UNIT_MODELS.md](docs/UNIT_MODELS.md): modelli, animazioni, LOD e rendering.
- [MANPOWER.md](docs/MANPOWER.md): contabilità del personale.
- [ECONOMY_IMPLEMENTATION.md](docs/ECONOMY_IMPLEMENTATION.md): riferimento tecnico storico e benchmark, non specifica normativa.

Le specifiche superate sono conservate nella storia Git. In caso di conflitto Strategic Command prevale per il nuovo intervento.

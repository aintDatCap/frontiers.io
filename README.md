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

Scegliere scenario e nazione, oppure personalizzare diplomazia, tecnologie e schieramenti con Custom Game. La simulazione parte in pausa. Selezionare province e unità sulla mappa, impartire ordini e regolare la velocità. Le schede consentono di gestire industria, ricerca, comando, operazioni, politica, diplomazia, intelligence, convogli e statistiche; i piani operativi si creano sulla mappa. Salvataggi locali in IndexedDB con esportazione/importazione JSON. Il formato corrente è frontiers.io v7: durante lo sviluppo intensivo è supportato solo il formato corrente, senza migrazioni né compatibilità con versioni precedenti o Iron Atlas. I dati precedenti non vengono cancellati. Avviare una nuova campagna. La mappa supporta trascinamento, WASD/frecce, zoom graduale verso il cursore, rilievi 3D e selezione delle province.

## UI Studio

Aprire http://127.0.0.1:5173/ui-studio.html per esaminare componenti, stati e illustrazioni della nuova interfaccia. I dati dimostrativi dello Studio sono sintetici; il gioco continua a usare lo stato reale della campagna.

## Architettura

- TypeScript: stato serializzabile, simulazione oraria/giornaliera, moduli economici, militari e politici.
- Three.js: superficie 3D e miniature; la nuova direzione stilizzata è specificata in MAP.md; PixiJS: contatori, selezione, camera tattica, modalità mappa e piani.
- Vite: sviluppo e distribuzione statica.
- Mappa indipendente: 25.948 province/zone irregolari (22.031 terrestri, 3.917 marine), 72 nazioni giocabili, dati Natural Earth tramite world-atlas, rielaborazione geometrica e storica approssimata. Raster 3.600 × 1.500. Rigenerazione e dettagli in [MAP.md](docs/MAP.md).
- Importatore Python facoltativo per una copia locale di HOI3, vedi [IMPORT.md](docs/IMPORT.md).

## Stato della build

La build è giocabile. I risultati dei test dipendono dalla revisione; eseguire i comandi sopra per verificare HEAD. L'importazione reale di HOI3 e la parità storica non sono certificate. Interfaccia in inglese, nessun supporto mod o multiplayer. Per differenze e limiti vedere [PARITY.md](docs/PARITY.md).

## Documentazione attiva

- [UNIFIED_GAMEPLAY.md](docs/UNIFIED_GAMEPLAY.md): nuova direzione approvata, da implementare, per produzione, ricerca, addestramento e guerra.
- [STRATEGIC_COMMAND.md](docs/STRATEGIC_COMMAND.md): contratti condivisi di simulazione, UX, economia e diplomazia.
- [GAME_INTERFACE.md](docs/GAME_INTERFACE.md): interfaccia di gioco, componenti, responsive layout e criteri di verifica.
- [ART_BIBLE.md](docs/ART_BIBLE.md): direzione artistica e pipeline.
- [MAP.md](docs/MAP.md): nuovo atlante 3D stilizzato, colori politici persistenti, LOD e accettazione (implementato).
- [UNIT_MODELS.md](docs/UNIT_MODELS.md): modelli, animazioni, LOD e ciclo di revisione indipendente.
- [MANPOWER.md](docs/MANPOWER.md): contabilità del personale.
- [GAME_DESIGN_GUIDE.md](docs/GAME_DESIGN_GUIDE.md): standard di progettazione e workflow LLM.
- [IMPORT.md](docs/IMPORT.md): importazione locale facoltativa.

Le specifiche superate e i vecchi report sono consultabili nella storia Git.
I rapporti di revisione dei modelli documentano evidenze di revisioni specifiche,
non sostituiscono le specifiche attive.

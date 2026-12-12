# frontiers.io — sviluppo web

Grand strategy indipendente ispirato a Hearts of Iron III / Their Finest Hour. È una build giocabile, non una riproduzione 1:1 del motore o dei dati originali.

## Avvio

```bash
cd /home/cap/Projects/hoi3-web
npm ci
npm run dev
```

Aprire http://127.0.0.1:5173/ sul PC. Node.js recente richiesto (sviluppato con Node 26). Il server è vincolato a localhost.

```bash
npm run build
npm run preview
npm test
.venv/bin/python -m unittest discover -s tests -p '*_test.py'
```

Il build statico si trova in `dist/`. Per i test Python creare un ambiente virtuale e installare Pillow se non già presente:

```bash
uv venv .venv
uv pip install --python .venv/bin/python Pillow
```

## Giocare

Scegliere scenario e nazione, oppure personalizzare diplomazia, tecnologie e schieramenti con Custom Game. La simulazione parte in pausa. Selezionare province e unità sulla mappa, impartire ordini e regolare la velocità. Le schede consentono di gestire industria, ricerca, comando, operazioni, politica, diplomazia, intelligence, convogli, piani e statistiche. Salvataggi locali in IndexedDB con esportazione/importazione JSON. I salvataggi dipendono dalla mappa utilizzata.

## Architettura

- TypeScript: stato serializzabile, simulazione oraria/giornaliera, moduli economici, militari e politici.
- PixiJS: rendering cartografico, contatori, selezione, zoom, modalità mappa e piani.
- Vite: sviluppo e distribuzione statica.
- Mappa indipendente: 18.425 province/zone (15.555 terrestri, 2.870 marine), 71 nazioni giocabili, dati Natural Earth tramite world-atlas, rielaborazione geometrica e storica approssimata. Rigenerazione: `npm run map`.
- Importatore Python facoltativo per una copia locale di HOI3, vedi [IMPORT.md](docs/IMPORT.md).

## Stato della build

43 test TypeScript e 4 Python passati; build di produzione riuscito. Verifiche browser: avvio, Custom Game, produzione, avanzamento temporale, salvataggio, politica. Non è stato possibile verificare l'importazione contro una vera installazione del gioco: i file originali non sono stati trovati. I test sintetici non dimostrano parità con HOI3. Interfaccia in inglese, nessun supporto mod o multiplayer.

Per le differenze e i limiti vedere [PARITY.md](docs/PARITY.md).

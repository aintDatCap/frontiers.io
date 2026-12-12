# Importazione locale opzionale di HOI3

L'importatore non scarica il gioco e legge soltanto file della propria installazione. Richiede Python e Pillow. Da questa cartella:

```bash
.venv/bin/python scripts/import-hoi3.py "/percorso/Hearts of Iron III" --tfh "/percorso/Hearts of Iron III/tfh" --date 1936-01-01 --oob
```

Omettere `--tfh` per il gioco base, `--oob` se non si desidera importare le formazioni, e `--date` per il default 1936-01-01. Usare una data nell'intervallo della campagna. Gli output in `public/local/` sono sostituiti a ogni importazione e ignorati da Git. Non distribuire dati o risorse proprietari. Riavviare/ricaricare il gioco e scegliere la mappa locale, quando disponibile; per il build statico occorre rigenerare il build. È disponibile uno snapshot importato per volta.

## Schema 1

- map.json: data, dimensioni, pixel sconosciuti, province, paesi, righe di adiacenza speciale, regole terreno/mappa, eventuali initialUnits e riepilogo OOB.
- province-ids.png: raster RGB lossless; ID = (R << 16) | (G << 8) | B; zero è non identificato.
- Province: ID originale, nome, storico alla data, pixel, centroide e vicini geometrici.
- Paesi: tag, nome, storico. Il convertitore web traduce i campi riconosciuti nel modello runtime.
- OOB: importazione opzionale delle formazioni riconosciute alla data; le nazioni senza formazioni riconosciute usano un fallback sintetico.

`src/local-map.ts` integra il formato nel runtime, preserva gli ID non consecutivi, normalizza dati/cartografia e ricostruisce le formazioni compatibili. Il renderer usa il raster per la selezione delle province.

## Limiti

L'overlay TFH per file omonimi non replica completamente replace_path. Parser Clausewitz semplificato, CP1252, CSV con punto e virgola, localizzazione prima lingua, snapshot storico senza valutazione degli eventi. Non sono importati integralmente modelli delle unità, leader, esperienza, trasporti/cargo, statistiche individuali, tecnologie, eventi e regole speciali. Terreni e rotte speciali non hanno equivalenza con tutte le regole originali. Dati non riconosciuti possono essere approssimati, saltati o sostituiti da fallback.

Quattro test Python su fixture sintetiche sono passati. Nessuna installazione autentica è stata trovata o testata sul PC: il supporto ai file reali e alle differenze fra edizioni/patch resta da validare.

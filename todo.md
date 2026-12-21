# todo — aanbieding

Doel: huidige supermarkt-aanbiedingen tonen met oordeel (goede deal / huismerk of merk goedkoper per kg/l), filter op
supermarkt, familie en oordeel. Stand: AH, Jumbo, Aldi en Lidl werken, Dirk en Boon's (week 52) werken ook; PWA op :8092, tailscale :8445, en sinds 2026-10-11 openbaar op https://abons.github.io/superaanbieding/ (GitHub Action `publiceer.yml`, dagelijks 04:00 UTC).

## Hier begint de volgende sessie

1. Boon's elke week (nieuwe folder ~donderdag voor de week; nooit data verzinnen). W52 (21-27 dec, kerstmagazine, 40 losse pagina's) staat in `invoer/boons-w52.json`
   (2026-12-21, 163 regels, 1 onzeker: Gourmetschotel populair p25, kiloprijs klopt niet); W46-W49 en W51 niet ingevoerd. Volgende: **W53, geldig 2026-12-28 t/m 2027-01-03**.
   W52: `boons-render.mjs` met `CHROME` = chrome.exe onder `Program Files (x86)`; 4 agents (10 pagina's elk) in ~1 min.
   Cloudsessie (geen toegang tot boonsmarkt.nl): Action `boons-folder` starten (of vrijdag afwachten), dan `git fetch origin boons-folder`
   en de `spreadNN.png` daar lezen. Werkwijze: `node boons-folder.mjs` (zoekt de "Boons Markt"-folder op `boonsmarkt.nl/folder`, niet Dagmarkt) -> spreads als jpg + svg;
   ⚠️ de jpg heeft geen prijzen, render jpg+svg samen (`spreadSS.html`, headless Chrome `--screenshot`) en lees dat; 3 agents parallel
   (pagina 1-8/9-16/17-24) met het formaat uit de kop van `winkels/boons.mjs` ging in ~5 min. Normaalprijs "x/y" -> null + opmerking.
   W50: 24 losse pagina's (1079x2050, geen spreads); per pagina twee ingezoomde helften gerenderd (`margin-top:-1000px`,
   `--force-device-scale-factor=1.5 --window-size=1079,1050`), agents lazen die + `tekstNN.txt` als controle: ~80 s per agent, alles leesbaar.

## Openstaand

- Boon's-categorieën (`CATS` in `winkels/boons.mjs`): W52 nog 50 van 158 'Overig', vooral vlees, kaas, fruit en groente. Die bewust niet grof indelen: binnen zo'n categorie raadt `vergelijk.mjs` gehakt aan bij biefstuk. Kan pas met fijnere categorieën (of families).
- Deelfamilies (2026-10-11, `familie.mjs`) zijn nog grof: Knorr-sauzen tegenover pastasaus, plantaardige plakken en `kaas-snack`-regels (gewone `blokjes` zijn dichter bij plakken dan bij hapjes) niet op echte data nagelopen; steekproeven op `vergelijking: "familie"` herhalen, na een verse `node vergelijk.mjs`. W52 (2026-12-21) toont onzin-alternatieven: gerookte zalm(tartaar) -> saladeschotel ei/rund/zalm, rosbief -> schouderham.
- Boon's-aanbiedingen zonder `normaalPrijs` én zonder mechanisme zijn niet te onderscheiden van een gewone prijs en kunnen toch `beste`/`huismerk-goedkoper` krijgen (`docs/besluiten/zonder-normaalprijs.md`): filteren op mechanisme of per winkel overwegen. W52: 31 van 163 regels zonder actie en zonder normaalprijs.
- Een mislukte referentie-categorie geeft een waarschuwing, maar `vergelijk.mjs` weet niet welke ontbreekt (vals `beste`/`goed` mogelijk); producten uit het vorige `data/<winkel>.json` hergebruiken is de betere oplossing.
- Online-multipacks: "N flessen" wijn zonder volume-voordeel blijft `stuk`; N x 0,75 l overwegen. 45 groente/fruit-aanbiedingen met "N-pack" verloren hun stukprijs (pakmaat onbekend).
- Plus ontbreekt bewust (besluit 2026-10-11, `docs/bronnen.md`); nog niet onderzocht: folder-aggregators (folderz.nl) voor Plus. Heroverwegen bij een open feed of toestemming.
- Mobiele layout (390 px) niet op een echte telefoon bekeken; filterrij controleren op de Motorola.

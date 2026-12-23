# Contract tussen verzamelaars, samenvoeger en pagina

Node 22 ES modules, geen dependencies. Dutch UI. Geld in euro's als getal, datums `YYYY-MM-DD`.

## Verzamelaar -> `data/<winkel>.json`

Eén bestand per winkel (`winkels/<winkel>.mjs` schrijft het; `winkel` = `ah`, `dirk`, ...):

```json
{
  "winkel": "ah",
  "naam": "Albert Heijn",
  "gemaakt": "2026-10-11T08:00:00.000Z",
  "aanbiedingen": [ Product ],
  "referentie": [ Product ]
}
```

`aanbiedingen` = producten die nu in de aanbieding zijn. `referentie` = gewone (niet-aanbieding) producten uit
dezelfde categorieen, alleen bedoeld om mee te vergelijken (huismerk en merk), zonder `aanbieding`-velden.

Product:

| veld | type | betekenis |
| --- | --- | --- |
| `id` | string | stabiel per winkel |
| `titel` | string | |
| `merk` | string/null | |
| `huismerk` | boolean | eigen merk van de winkel |
| `categorie` | string | zo specifiek als de winkel geeft (bv. "Cola regular"); vergelijking gebeurt hierop |
| `inhoud` | string/null | zoals de winkel het toont ("12 x 0,33 l") |
| `eenheid` | `"kg"` / `"l"` / `"stuk"` / null | waarop `prijsPerEenheid` slaat |
| `prijs` | number | huidige prijs voor de verpakking (aanbiedingsprijs bij een aanbieding) |
| `normaalPrijs` | number/null | prijs zonder aanbieding; null als de winkel hem niet geeft (Aldi op=op, Boon's folder, AH BONUS: 256 van 11537 op 2026-10-11): zo'n aanbieding blijft staan en wordt gewoon beoordeeld, alleen zonder doorgestreepte prijs op de kaart; zie `docs/besluiten/zonder-normaalprijs.md` |
| `prijsPerEenheid` | number/null | euro per kg of l bij `prijs`; null als niet te bepalen |
| `normaalPerEenheid` | number/null | euro per kg of l zonder aanbieding |
| `mechanisme` | string/null | "2e halve prijs", "2 voor 5,00", "25% korting" |
| `geldigTot` | string/null | laatste dag van de aanbieding |
| `afbeelding` | string/null | https-url |
| `online` | boolean, optioneel | alleen in de webshop te krijgen (AH Online-actie, Jumbo "alleen online"); ontbreekt = ook in de winkel. De pagina heeft er een filter voor; een online product mag als `alternatief` dienen, en de kaart zet dan "alleen online" erbij; bij een winkelaanbieding pas als er geen goedkoper winkelalternatief is |

`vergelijk.mjs` controleert dit bij het inlezen (`valideerProducten`) en geeft per winkel een waarschuwing (niets wordt uitgesloten of
aangepast): `geldigTot` dat niet de vorm `jjjj-mm-dd` heeft (de verloopcontrole vergelijkt alleen de eerste tien tekens als die op `jjjj-mm-dd` beginnen, zodat datum+tijd werkt maar ook de melding geeft; bij een ander formaat telt hij als niet verlopen; een onmogelijke datum als 2026-02-30 wordt niet herkend; `pagina.html` doet hetzelfde), en aanbiedingen zonder `titel` of met
een `prijs` die geen getal > 0 is (die worden genegeerd).

Geef `prijsPerEenheid` zelf door als de winkel hem levert; zo niet, reken hem uit de inhoud. Bij meervoudsaanbiedingen
("2 voor 5,00") is `prijsPerEenheid` de effectieve prijs per kg/l bij afname van de actie.

## Samenvoeger -> `data/aanbiedingen.json` (`vergelijk.mjs`)

Leest alle `data/<winkel>.json`, geeft elke aanbieding een `oordeel` en `alternatief`:

```json
{ "gemaakt": "...", "winkels": [{"id":"ah","naam":"Albert Heijn"}], "aanbiedingen": [ Product + {
  "winkel": "ah", "oordeel": "beste|goed|huismerk-goedkoper|merk-goedkoper|onbekend", "familie": "Brood", "vergelijking": "categorie|familie|null",
  "alternatief": { "winkel":"ah","id":"...","titel":"...","merk":"...","huismerk":true,"online":false,"prijsPerEenheid":1.2,
                   "eenheid":"kg","aanbieding":false } | null,   // aanbieding = was het zelf een aanbieding (anders referentie)
  "besparing": 0.35 } ] }
```

Regel (`beoordeel` in `vergelijk.mjs`, families in `familie.mjs`): vergelijk `prijsPerEenheid` op dezelfde `eenheid`.
1. Elk product krijgt een grove **familie** (brood, kaas, melk, cola, ...) uit categorie + titel (trefwoorden, eerste treffer wint;
   grabbelbakken als non-food en maaltijden krijgen geen familie, 'Overig' op de pagina).
2. Kandidaten = referentie + alle aanbiedingen (alle winkels, behalve de aanbieding zelf: uitgesloten op objectidentiteit, of op
   winkel + `id` als die er is, want de referentielijst kan hem ook bevatten). Niet mee tellen: verlopen aanbiedingen
   (`geldigTot` < vandaag, Nederlandse tijd) en aanbiedingen met `prijs` >= `normaalPrijs` (geen echte korting); die krijgen zelf ook geen oordeel.
   Eerste keus: dezelfde winkelcategorie; categorie leeg, 'Overig' of 'Overige ...' doet alleen via de familie mee.
   De familie-terugval staat uit voor families in `GEEN_TERUGVAL` (`familie.mjs`, nu alleen kruiden: kervel tegen zwarte peper gaf onzin).
   In brede families (vlees, fruit, groente, kaas, vis, soep, salades, ...: `SOORTEN` in `familie.mjs`) telt in de terugval alleen dezelfde
   **soort** (mango tegen mango, filet americain niet tegen leverworst); geen herkende soort = geen familie-vergelijking. Bij vis telt gerookt apart (gerookte zalm niet tegen rauwe zalm of gerookte haring).
   Een collector slaat één falende referentie-categorie over (waarschuwing in het bestand) maar faalt bij meer dan max(1, 25%) mislukte
   categorieën (Jumbo: 10%, een hoofdcategorie is een heel schap), zodat het vorige bestand blijft staan.
   `pagina.html` laat uit een oude cache aanbiedingen met `geldigTot` < vandaag weg en meldt dat in de offline-balk.
   **Plausibiliteitsgrens** (`MIN_VERHOUDING` 0,2 voor categorie, `MIN_VERHOUDING_FAMILIE` 0,5 voor familie): een kandidaat met
   `prijsPerEenheid` < grens x die van de aanbieding wordt genegeerd (verkeerd ingedeeld of gemeten; zie `docs/besluiten/plausibiliteitsgrens.md`).
   Alleen als daar niet **genoeg** is (>= 3 kandidaten en minstens een van een andere winkel of een ander merk; alle huismerken
   van een winkel tellen als een merk) wordt de hele familie genomen (`vergelijking: "familie"`, anders `"categorie"`).
3. `beste` = er is genoeg vergelijking en de aanbieding is het goedkoopste (of gelijk eraan); `goed` = idem maar tot 5% duurder dan het
   goedkoopste (de pagina sorteert `beste` boven `goed`); anders `huismerk-goedkoper` als het goedkoopste
   een huismerk is, anders `merk-goedkoper` (met `alternatief` en `besparing` = euro per kg/l verschil). `onbekend` (pagina: 'Geen goede
   vergelijking', `vergelijking: null`) zonder eenheidsprijs of zonder genoeg vergelijking; `beste` en `goed` hebben nooit een alternatief.
   Een product met `geenOordeel: true` (Boon's-folderregel zonder actie en zonder oude prijs) is altijd `onbekend`, maar telt wel als kandidaat.
4. Eenheid `stuk` wordt alleen vergeleken waar dat zinvol is: over de hele familie bij brood, broodjes en eieren, en bij groente en fruit
   alleen binnen dezelfde winkelcategorie (ananas is geen banaan); een half brood is een eigen familie.
   Brood per kg (Dirk 500 g, Boons ca. 600 g) en per stuk (gewicht onbekend, 400-800 g) worden bewust niet omgerekend naar elkaar (besluit 2026-10-11): een aangenomen standaardgewicht zou een verzonnen prijs per kg geven.
   `eenheid` wordt bij het inlezen rechtgezet (KG, ltr, liter, stuks); elke andere waarde wordt `null` met een waarschuwing. Verder gaat het om gewichtprijs (kg/l); per stuk zonder zinvolle familie is `onbekend`.

`familie` (nette naam, bv. "Brood", "Overig") en `vergelijking` staan in de volledige vorm; `familie` ook in de compacte vorm.

## Pagina

`serve.mjs` serveert `build/` op 127.0.0.1:**8092** (8090 is growatt), alleen loopback; later tailscale https :8445.
`index.html` is statisch en haalt `aanbiedingen.json` op (fetch); beide worden door `sw.js` gecachet. `serve.mjs` levert
de vooraf gemaakte `.gz` als de browser gzip accepteert. Filters (onthouden in localStorage, `sa-`-sleutels) en zoekveld:
- winkels: scrollbare chiprij, meerkeuze (leeg = alle);
- oordeel: keuzelijst (Alle, Beste deal, Goede deal, Huismerk goedkoper, Merk goedkoper, Geen vergelijking); 'Goede deal' omvat ook 'Beste deal';
- kanaal: keuzelijst Winkel en online / In de winkel / Alleen online (op `online`);
- familie: dropdown met aantallen, die passen bij de andere filters.

Sorteren: standaard grootste besparing per verpakking (`besparing * prijs / prijsPerEenheid`, door de pagina berekend), bij gelijke besparing beste, goed, huis-/merk-goedkoper, onbekend, dan titel. Of op laagste
prijs per kg/l (per eenheid gegroepeerd: kg, l, stuk; aanbiedingen zonder eenheidsprijs onderaan). De lijst toont 60 kaarten per keer ('Toon meer').

### `build/aanbiedingen.json` (compacte vorm voor de pagina)

`data/aanbiedingen.json` houdt de volledige vorm hierboven; `build/aanbiedingen.json` (`inkort()` in `vergelijk.mjs`) is:

```json
{ "gemaakt": "...", "fixtures": false, "fout": "waarschuwingen of ''", "winkels": [{"id":"ah","naam":"..."}],
  "alternatieven": [ {"winkel":"ah","titel":"...","prijsPerEenheid":1.2,"huismerk":true,"online":true} ],   // huismerk/online alleen als true
  "afbeeldingen": { "ah": {"voor":"https://static.ah.nl/dam/product/","na":"?revLabel=1&..."} },
  "aanbiedingen": [ {"winkel","titel","prijs","oordeel","familie", + alleen aanwezige: merk, categorie, inhoud, eenheid, normaalPrijs,
    prijsPerEenheid, mechanisme, geldigTot, afbeelding, besparing, online, alternatief} ] }
```

`alternatief` is een index in `alternatieven`. `afbeelding` is `voor + waarde + na` als de waarde niet met `https://` begint
(per winkel het gemeenschappelijke begin/einde eraf). Weggelaten: `id`, `huismerk`, `normaalPerEenheid`, null/0/false-velden.

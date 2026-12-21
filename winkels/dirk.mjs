// Verzamelaar Dirk -> data/dirk.json (contract: docs/contract.md). Gebruik: node winkels/dirk.mjs
//
// Bronnen (aanbiedingen en referentie apart). Winkel-id van de site: storeId 66 (Int).
//
//  - Aanbiedingen: GET https://www.dirk.nl/api/offers/default (JSON, de eigen API van de site; gevonden in de Nuxt-bundel).
//      Secties { name, offers: [{ offerId, packagingDescription, actionPrice, imageFilename, disclaimerEndDate,
//      articles: [{ productId, offerPrice, normalPrice, productInformation { headerText packaging image department
//      webgroup brand } }] }] }. Een aanbieding kan meerdere producten hebben (smaken); wij maken een Product per product.
//      offerPrice/normalPrice horen bij de packaging van het artikel (los/vers kan afwijken van actionPrice).
//      normalPrice 0 = onbekend. De GraphQL-query listOffers bestaat sinds ~2026-11-30 niet meer (HTTP 400).
//  - GraphQL voor de referentie: https://web-gateway.dirk.nl/graphql (POST, JSON, User-Agent Mozilla/5.0), introspectie uit.
//  - Referentie: listDepartments { departments { id description webGroups { description webGroupId } } } en per webgroep
//    listWebGroupProducts(webGroupId: Int) { productAssortment(storeId: 66) { productId normalPrice offerPrice endDate
//      productInformation { ... } } }. De lijst bevat veel null's (niet in dit filiaal): weglaten.
//    offerPrice > 0 = nu in de aanbieding, 0 = gewone prijs (normalPrice).
//    listWebSubGroupProducts(webSubGroupId) werkt niet bruikbaar (lege/rommelige lijsten): categorie = webgroup.
//  - Afbeelding: https://web-fileserver.dirk.nl/<productInformation.image>.
//  - Huismerk: geen vlag in de API; bepaald uit merkenlijst hieronder (eigen/Superunie-merken die alleen bij supermarkten
//    als huismerk voorkomen; "1 de Beste" is het A-huismerk van Dirk).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GW = 'https://web-gateway.dirk.nl/graphql';
const STORE = 66;
const PAUZE = 350; // ms tussen verzoeken
const BASIS_IMG = 'https://web-fileserver.dirk.nl/';
// Gecontroleerd 2026-10-11: dirk.nl "Dirk-merken" (1 de Beste, Bakker van der Akker, De Vleeschmeesters, Doornbosch, Wonderwel,
// Natural Cool, Boterboer) en superunie.nl (g'woon, Bonbébé, Melkan, First Choice Cola, Bio+, Sum & Sam, 1 de Beste).
// Verwijderd: Zonnatura en Grand'Italia (A-merken: AH en Jumbo verkopen ze ook als merk).
const HUISMERKEN = new Set(['1 de beste', 'bio+', 'melkan', 'silvo', 'vleeschmeesters', 'bonbébé',
  'bits & bites', 'derlon', 'bakker van der akker', 'doornbosch', 'wonderwel', 'natural cool', 'boterboer',
  'first choice cola', 'first choice', "g'woon", 'sum & sam']);

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function gql(query, poging = 1) {
  try {
    const r = await fetch(GW, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0' }, body: JSON.stringify({ query }), signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (j.errors && !j.data) throw new Error(j.errors[0]?.message || 'graphql-fout');
    return j.data;
  } catch (e) {
    if (poging >= 3) throw e;
    await sleep(2000 * poging);
    return gql(query, poging + 1);
  }
}

const AANBIEDINGEN = 'https://www.dirk.nl/api/offers/default';
const PI = 'headerText subText packaging image department webgroup brand';
const r2 = n => Math.round(n * 100) / 100;
const dag = s => (s ? String(s).slice(0, 10) : null);

// "6 x 330 ml", "1,5 liter", "500 g", "1 kg (ca. 2 stuks)", "10 Stuks", "Per stuk" -> { eenheid, hoeveelheid (in kg/l/stuk) }
function parseInhoud(txt) {
  if (!txt) return { eenheid: null, hoeveelheid: null };
  const t = txt.toLowerCase().replace(/\s+/g, ' ').trim();
  const getal = s => parseFloat(s.replace(',', '.'));
  let m = t.match(/^(\d+)\s*x\s*(\d+(?:[.,]\d+)?)\s*(kg|g|gr|gram|l|liter|ml|cl|dl)\b/);
  let mult = 1, n, u;
  if (m) { mult = +m[1]; n = getal(m[2]); u = m[3]; }
  else if ((m = t.match(/^(\d+(?:[.,]\d+)?)\s*(kg|kilo|g|gr|gram|l|liter|ml|cl|dl)\b/))) { n = getal(m[1]); u = m[2]; }
  if (u) {
    const f = { kg: 1, kilo: 1, g: 0.001, gr: 0.001, gram: 0.001 };
    const l = { l: 1, liter: 1, ml: 0.001, cl: 0.01, dl: 0.1 };
    if (u in f) return { eenheid: 'kg', hoeveelheid: mult * n * f[u] };
    return { eenheid: 'l', hoeveelheid: mult * n * l[u] };
  }
  if (/^per (stuk|paar|bos|bak|zak|pak|fles|blik|set|tros|net|doos|rol)\b/.test(t)) return { eenheid: 'stuk', hoeveelheid: 1 };
  m = t.match(/^(\d+)\s*(stuks?|st|zakjes|tabs|capsules|rollen|rol|tabletten|plakken|sachets)\b/);
  if (m) return { eenheid: 'stuk', hoeveelheid: +m[1] };
  return { eenheid: null, hoeveelheid: null };
}

function maakProduct(id, pi, prijs, normaal, einde, offerImg, aanbieding) {
  const titel = (pi.headerText || '').trim();
  const merkRuw = (pi.brand || '').trim();
  const { eenheid, hoeveelheid } = parseInhoud(pi.packaging);
  const ppe = (p) => (p != null && p > 0 && eenheid && hoeveelheid ? r2(p / hoeveelheid) : null);
  const img = pi.image || offerImg;
  const normaalPrijs = normaal > 0 ? r2(normaal) : null;
  let mechanisme = null;
  if (aanbieding && normaalPrijs && prijs < normaalPrijs) mechanisme = `${Math.round((1 - prijs / normaalPrijs) * 100)}% korting`;
  return {
    id: String(id),
    titel,
    merk: merkRuw || null,
    huismerk: HUISMERKEN.has(merkRuw.toLowerCase()),
    categorie: pi.webgroup || pi.department || 'Overig',
    inhoud: pi.packaging || null,
    eenheid,
    prijs: r2(prijs),
    normaalPrijs: aanbieding ? normaalPrijs : r2(prijs),
    prijsPerEenheid: ppe(prijs),
    normaalPerEenheid: aanbieding ? ppe(normaalPrijs) : ppe(prijs),
    mechanisme,
    geldigTot: aanbieding ? dag(einde) : null,
    afbeelding: img ? BASIS_IMG + img : null,
  };
}

async function haalSecties(poging = 1) {
  try {
    const r = await fetch(AANBIEDINGEN, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!Array.isArray(j)) throw new Error('aanbiedingen: geen lijst, structuur gewijzigd?');
    return j;
  } catch (e) {
    if (poging >= 3) throw e;
    await sleep(2000 * poging);
    return haalSecties(poging + 1);
  }
}

async function main() {
  const aanbiedingen = [];
  const inAanbieding = new Set();
  const gezien = new Set();
  for (const sectie of await haalSecties()) {
    if (/kanskoopjes/i.test(sectie.name || '')) continue; // non-food restpartijen, geen weekaanbieding
    for (const o of sectie.offers || []) {
      for (const p of o.articles || []) {
        if (!p || !p.productInformation) continue;
        inAanbieding.add(p.productId);
        const sleutel = o.offerId + ':' + p.productId;
        if (gezien.has(sleutel)) continue;
        gezien.add(sleutel);
        const prijs = p.offerPrice > 0 ? p.offerPrice : o.actionPrice;
        if (!(prijs > 0)) continue;
        const pr = maakProduct(p.productId, p.productInformation, prijs, p.normalPrice, o.disclaimerEndDate, o.imageFilename, true);
        if (/op\s*=\s*op/i.test(o.packagingDescription || '')) pr.mechanisme = [pr.mechanisme, 'op=op'].filter(Boolean).join(', ');
        aanbiedingen.push(pr);
      }
    }
  }
  const cats = new Set(aanbiedingen.map(a => a.categorie));

  const dep = (await gql('{listDepartments{departments{id description webGroups{description webGroupId}}}}')).listDepartments.departments;
  const referentie = [];
  const refGezien = new Set();
  const mislukt = [];
  let teDoen = 0;
  for (const dp of dep) for (const g of dp.webGroups) {
    if (!cats.has(g.description)) continue; // alleen categorieen waarin een aanbieding zit
    teDoen++;
    let data;
    try { data = await gql(`{listWebGroupProducts(webGroupId:${g.webGroupId}){productAssortment(storeId:${STORE}){productId normalPrice offerPrice productInformation{${PI}}}}}`); } catch (e) {
      mislukt.push(g.description); // één falende webgroep (na retries) overslaan, met waarschuwing in het bestand
      console.error(`dirk.mjs: referentie '${g.description}' mislukt: ${e.message}`);
      continue;
    }
    for (const p of data?.listWebGroupProducts?.productAssortment || []) {
      if (!p || !p.productInformation || refGezien.has(p.productId) || inAanbieding.has(p.productId)) continue;
      if (p.offerPrice > 0 || !(p.normalPrice > 0)) continue;
      refGezien.add(p.productId);
      referentie.push(maakProduct(p.productId, p.productInformation, p.normalPrice, null, null, null, false));
    }
    await sleep(PAUZE);
  }

  // Te weinig aanbiedingen (0 of < 50% van het vorige bestand): niets wegschrijven.
  let vorig = 0;
  try { vorig = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'dirk.json'), 'utf8')).aanbiedingen.length; } catch { /* geen of kapot vorig bestand */ }
  if (!aanbiedingen.length || (aanbiedingen.length < vorig * 0.5 && !process.env.SA_FORCEER)) throw new Error(`${aanbiedingen.length} aanbiedingen (vorige run ${vorig}), structuur gewijzigd? (bij een echte daling: SA_FORCEER=1 of data/dirk.json weghalen)`);

  // Meer dan een kwart van de webgroepen mislukt: de API is stuk, niet één groep; vorig bestand laten staan.
  if (mislukt.length > Math.max(1, teDoen * 0.25)) throw new Error(`${mislukt.length} van ${teDoen} referentie-webgroepen mislukt`);

  const uit = { winkel: 'dirk', naam: 'Dirk', gemaakt: new Date().toISOString(),
    ...(mislukt.length ? { waarschuwing: `referentie ontbreekt voor ${mislukt.length} categorie(en): ${mislukt.slice(0, 5).join(', ')}` } : {}),
    aanbiedingen, referentie };
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'dirk.json'), JSON.stringify(uit, null, 1));
  const metPpe = l => l.filter(x => x.prijsPerEenheid != null).length;
  console.log(`dirk: ${aanbiedingen.length} aanbiedingen (${metPpe(aanbiedingen)} met prijs/eenheid), ${referentie.length} referentie (${metPpe(referentie)} met prijs/eenheid), ${cats.size} categorieen`);
}

main().catch(e => { console.error('dirk.mjs mislukt:', e.message); process.exit(1); });

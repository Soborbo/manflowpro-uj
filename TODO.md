# TODO — MANFLOW / BEAUTYFLOW FOR MEN

Minden nyitott kérdés egy helyen, a 2026-08-30-i brief alapján. A weboldal
felépült és épít, de az alábbi pontok nélkül **nem publikálható**.

Aki ezt olvassa: a legtöbb tétel egyetlen adat megerősítése. Ahol lehetett, a
kódban már ott a hely, ahova a válasz kerül, és oda is beírtam, melyik fájl az.

---

## 0. Amit ebből a futásból tudni kell

**Semmilyen árat, időtartamot, kezelésszámot, garanciát, nyitvatartást,
csapattagot vagy ügyféltörténetet nem találtam ki.** Ahol nem volt adat, ott
vagy nincs semmi az oldalon, vagy ki van írva, hogy konzultáció után mondunk
számot.

Három dolgot **szándékosan nem tettem ki** az oldalra, mert a brief így kérte:

| Mi | Hol van a kódban | Hogyan lehet visszakapcsolni |
|---|---|---|
| ATHLETE csomag | `src/data/pricing.json` → `publish: false` | `true`-ra állítani, ha tisztázódott a tartalma |
| Bármilyen százalékos kedvezmény | `PackageCard` `showDiscountBadge`, `PriceTable` `showDiscounts` | a propot `true`-ra állítani a hívás helyén |
| Wax „−50% tetovált terület" mondat | sehol nincs a kódban | meg kell fogalmazni, majd `pricing.json`-ba |

És egy dolgot **részlegesen** nem: azoknál a csomagoknál, ahol az áthúzott ár
ellentmond a saját lézer-táblázatunknak, csak egy ár jelenik meg. Lásd 2.3.

---

## 1. BLOKKOLÓ — a brief 1. szakasza

### 1.1 Márkanév: MANFLOW vagy BEAUTYFLOW FOR MEN

**Státusz:** nyitott. A kód `MANFLOW`-val fut.

A márkanév egyetlen helyen van definiálva: `src/config/site.config.ts` →
`name`. Innen jön a `<title>`, az Organization schema, a footer, az e-mailek és
a logó `alt` szövege. **Sehol máshol nincs beégetve**, tehát a névváltás egy sor.

> A brief `src/config/brand.ts`-t kért. Nem hoztam létre, mert a template
> alapszabálya (CLAUDE.md 1. invariáns), hogy konfiguráció egyetlen helyről
> jöhet, és egy második fájl pont azt a kettősséget hozná vissza, amit a kérés
> el akar kerülni. A `site.config.ts` `name` mezője ugyanezt a célt szolgálja.

Amit a döntés még érint, és nincs a kódban: domain, logófájlok
(`public/images/logo.png`, `logo-dark.png`), Google cégprofil, Ads fiók, Notino
profil.

### 1.2 A „-20%" badge

**Státusz:** megkerülve, döntés kell.

A weboldalon **nincs egyetlen százalék sem**. A csomagoknál két ár látszik, a
lézer-táblázat fejlécében csak az alkalomszám.

Amit a számok mondanak, ha segít a döntésben: a 10 alkalmas oszlop **pontosan
−20%** minden sorban. A 3 alkalmas 9,7–11,9%, a 6 alkalmas 14,6–15,5%.

Döntés kell: vagy az árak igazodnak a kiírt százalékhoz, vagy a badge „AKCIÓ" /
„NYITÁSI ÁR" lesz szám nélkül.

### 1.3 ATHLETE csomag

**Státusz:** nincs kint az oldalon.

Tartalma szó szerint azonos a BACK CLEAN-ével („Teljes hát + váll"), 30 000 Ft
különbséggel, és a 87 000 Ft-os alapár egyetlen területkombinációból sem jön ki.
Az adat megvan `pricing.json`-ban `publish: false`-szal, a `disputeNote` mezőben
a magyarázattal. Ha tisztázódik, egy mező átírása.

### 1.4 Bérlet-kedvezmények: -5/-10/-20 vagy -10/-15/-20

**Státusz:** nyitott, de az oldalt nem blokkolja.

A weboldal egyik változatot sem állítja. Annyit mond, hogy a több alkalmas árak
olcsóbbak, ami mindkét változat mellett igaz (leellenőrizve: **minden sorban**
kevesebb, mint N × az egy alkalmas ár — erre teszt is van,
`test/pricing-data.test.ts`).

A táblázat saját számai a **-10/-15/-20**-at igazolják.

Ami még nyitott, és a briefből sem derül ki: **a bérlet-kedvezmény rájön-e a
csomagárakra is, vagy csak az egyedi területekre?** A `/csomagok/` oldal GYIK-je
jelenleg azt mondja, hogy ezt a konzultáción tisztázzuk. Ez a legkevésbé jó
válasz az oldalon, cseréljük le, amint megvan a döntés.

### 1.5 INTIMATE csomag „kedvezménye"

**Státusz:** az áthúzott ár nincs kint.

A csomag 24 000 Ft-ért megy, áthúzott ár nélkül. A 30 000 Ft-os áthúzott árnak
nincs alapja: ugyanez a terület a lézer-táblázatban egy alkalomra 24 000 Ft, és
ez a két szám ugyanazon az oldalon egymás mellett lenne látható.

Ha a 30 000 Ft-nak van valós alapja, `pricing.json` → `intimate` →
`listPriceDisputed: false`, és az áthúzott ár visszajön.

### 1.6 A csomagok drágábban számolnak, mint az à la carte

**Státusz:** az érintett áthúzott árak nincsenek kint.

Öt csomagnál az áthúzott ár külön mellkas + külön has árral számol, miközben a
táblázatban a „Mellkas + has" kombináció 32 000 Ft:

| Csomag | Áthúzott ár a lapon | Kombinációval valójában |
|---|---|---|
| GYM | 55 000 | 47 000 |
| BEACH READY | 57 000 | 49 000 |
| ALPHA | 104 000 | 96 000 |
| ELITE | 120 000 | 112 000 |

Ezeknél egy ár jelenik meg. Négy csomagnál (EXECUTIVE, OFFICE, BACK CLEAN,
FOOTBALL PLAYER) az áthúzott ár **pontosan** a területek összege, ott mindkét ár
kint van.

### 1.7 Carbon peeling (arc) = Hydra + carbon kombináció (arc)

**Státusz:** a brief számai vannak kint, megjelölve.

Mindkettő 45 000 Ft / 110 perc, ami a kombinációt értelmetlenné teszi.

**Új információ a döntéshez:** a szalon korábbi kozmetikai árlapján (amiből a
repo előző verziója dolgozott) a „Carbon peeling – Arc" **25 000 Ft / 60 perc**
volt, a „Hydra + Carbon peeling – Arc" pedig 45 000 Ft / 110 perc. Ez pontosan
megmagyarázná az ütközést: elírás, a kombináció sora csúszott rá a carbon sorra.

Nem írtam át, mert ez a tulajdonos döntése. `pricing.json`-ban mindkét sor
`disputed: true`.

### 1.8 Hiányzó árlisták

- **Tetoválás-eltávolítás:** a `/tetovalas-eltavolitas/` oldal megépült, ár
  nélkül. Az oldal végig azt mondja, hogy felmérés után adunk árat, és
  elmagyarázza, miért (méret, szín, festék, kor). Az `/arlista/` oldalon is van
  egy blokk, ami ezt kiírja, hogy senki ne higgye, hogy nem csináljuk.
  A `Service` schema **nem tartalmaz `offers` node-ot** ezen az oldalon.
- **Barber:** ugyanez, `/barbershop/`.

Amint van árlista: `src/data/pricing.json` → `tattoo` / `barber` tömbök.

### 1.9 Érvényességi dátum

Az árlapokon „2026. 09.01-től", a nyitás 09-14.

Jelenleg az oldal ezt írja: **„Az árak 2026. 09. 01-től érvényesek. A
változtatás jogát fenntartjuk."** (`src/data/pricing.ts` → `priceValidity`).

Megerősítendő, hogy ez a dátum az, amihez a vendégeket tartjuk.

### 1.10 Nyitás előtti állapot

- **AggregateRating sehol nincs a kódban.** Leellenőrizve a legenerált HTML-en:
  0 oldal tartalmazza.
- **A barber-oldal nem ígér konkrét szolgáltatót.** Ki is mondja, hogy még nincs
  szerződtetett barber, és hogy aki kizárólag hajvágásra jönne, várjon.
- **Nincs kitalált csapattag.** A `TeamGrid` azt jeleníti meg, ami a configban
  van (Fanni és Gábor, vezetéknév nélkül, mert az nincs megadva).
- **Fotók:** minden képhely a meglévő, korábbról örökölt fotókat használja.
  Ezek helyére valós fotó kell. Lásd 5. szakasz.

---

## 2. Amit én döntöttem el, és felülbírálható

Ezek nem a briefből jöttek, hanem abból, hogy építés közben ütköztem beléjük.
Mindegyik egy sor a kódban.

### 2.1 Eltávolított állítások

Ezek korábbról benne voltak az oldalban, de a 2026-08-30-i brief egyik
forrásában sem szerepelnek, ezért levettem őket (`src/config/site.config.ts`,
a kommentekben is jelölve):

| Amit levettem | Miért |
|---|---|
| „5.0 Google értékelés" | 1.10: nincs még Google-értékelés |
| „Díjnyertes szalon" | egyetlen forrás sem nevez meg díjat |
| „1500+ elégedett vendég" (USP-sávból) | Beautyflow-szám, itt nincs megerősítve |
| „Egyszer használatos eszköz minden vendégnél" | higiéniai állítás, nincs forrása |
| „−40% nyitási kedvezmény" (hero árhorgony) | kitalált százalék, ütközik 1.2-vel |
| „Ingyenes konzultáció" (CTA alatti szöveg) | egyetlen forrás sem mondja, hogy ingyenes |

**A „több mint 1500 elégedett vendég" megmaradt** a `/rolunk/` oldal
alapítótörténetében és Fanni bemutatkozásában, mert az a tulajdonos saját, korábban
leírt szövege a testvérszalonról. **Ezt is erősítsétek meg vagy vegyük ki.**

Az árhorgony most: „Lézeres szőrtelenítés 7 000 Ft-tól. Minden ár kint van."
A szolgáltatásoldalak ezt felülírják a saját legolcsóbb soruk árával, amit a
`pricing.json`-ból számolunk.

### 2.2 „Végleges szőrtelenítés" helyett „tartós szőrcsökkentés"

A brief 8. szakasza szerint. Az oldal sehol nem mondja, hogy végleges, és a
lézer-oldal külön bekezdésben és GYIK-válaszban is kimondja, mi a különbség.

**Döntés kell:** vállalja-e a tulajdonos ezt a megfogalmazást, vagy mást szeretne.

### 2.3 Áthúzott árak és a magyar fogyasztóvédelem

Túl az 1.2-n, van egy általánosabb kérdés, amit a brief nem tárgyal, és
érdemes megnézetni jogásszal:

Az uniós Omnibus-irányelv (Magyarországon a 4/2009. GKM rendelet módosítása)
szerint az áthúzott „korábbi ár" az a legalacsonyabb ár kell legyen, amit a
kereskedő az elmúlt **30 napban** alkalmazott. Egy 2026-09-14-én nyitó szalonnak
definíció szerint nincs korábbi ára semmire.

Ez nem az én döntésem, és nem is állítom biztosan, hogy így alkalmazandó egy
szolgáltatásra. De ha kiderül, hogy igen, akkor **egyetlen áthúzott ár sem
mehet ki** a nyitás utáni első 30 napban, és a „NYITÁSI ÁR" megfogalmazás (szám
és áthúzás nélkül) a biztonságos út.

Ha ez a döntés születik: `pricing.json`-ban minden csomagnál
`listPriceDisputed: true`, és eltűnik az összes áthúzott ár.

### 2.4 A saját foglalási funnel (`/quote/`)

A brief 10. szakasza szerint a saját naptárfejlesztés on hold, a Notino a
rendszer. A `/quote/` oldal ezért:

- **noindex**, és **nincs benne a sitemapban** (mindkettő automatikusan
  kikapcsol, ha `config.contact.bookingUrl` üresre kerül),
- semmi nem linkel rá.

**Nem töröltem**, mert a template e2e tesztje erre az oldalra fut. Viszont még
mindig a template demo (angol, költöztetős) szövegeit tartalmazza. Ha végleg
nem kell, törölhető a `src/pages/quote.astro`, a `src/features/calculator/` és a
hozzájuk tartozó tesztek.

### 2.5 Blog

A `src/data/blog.ts` demó bejegyzése egy angol nyelvű, brit költöztetős cikk
volt. Kiürítettem. A `/blog/` oldal üres listával **noindex**, és nincs a
sitemapban.

**Döntés kell:** legyen-e blog. Ha igen, ez az egyik legjobb eszköz a
keresletgenerálásra ebben a kategóriában (2. szakasz: a keresési volumen nulla
közeli, tehát a hosszú farok és a problémamegfogalmazás a cél).

---

## 3. Oldalankénti nyitott kérdések

### Minden lézeres oldal

- **`TODO(kozmetikus)`: hány alkalom kell reálisan, területenként?** Jelenleg
  minden oldal azt mondja, hogy a konzultáción mondjuk meg. Ez őszinte, de egy
  tartomány („általában 6–10 alkalom") sokkal jobban konvertál. Nem írtam be
  számot, mert nincs megadva.
- **`TODO(kozmetikus)`: a pontos kontraindikációs lista.** Jelenleg ez van kint
  minden lézeres oldalon: friss napozás/szolárium, tetovált terület, terhesség,
  fényérzékenységet okozó gyógyszerek, aktív gyulladás/nyílt seb. Ez a brief 7.4
  pontjából és általános szakmai gyakorlatból áll össze. **Nézze át szakember**,
  mielőtt kimegy.
- **`TODO`: kezelési időtartamok.** A lézeres oldalak nem mondanak percet, mert
  nincs megadva. A kozmetikai oldalakon van, mert az árlista tartalmazza.

### `/lezeres-szortelenites/hat-vall/`

- **`TODO`: van-e külön díja az előborotválásnak?** A beszélgetésen ~3 000 Ft
  hangzott el, de ez nincs megerősítve, ezért **nincs kint szám**. Az oldal és a
  GYIK annyit mond, hogy szólj előre és megoldjuk, és hogy az árlista mutatja,
  ha külön tétel. Ha van díja, `pricing.json`-ba kell.

### `/lezeres-szortelenites/mellkas-has/`

- **`TODO`: Showtime / The Brownies együttműködés.** Nincs megemlítve sehol, a
  brief szerint csak akkor kerülhet ki, ha már létrejött.

### `/lezeres-szortelenites/intim/`

- **`TODO`: ki végzi a kezelést?** Az oldal jelenleg azt írja, hogy képzett
  szakember, és hogy a foglalásnál jelezhető, ha számít a kezelő neme. Ha van
  konkrét válasz, sokkal erősebb.
- **`TODO`: van-e külön bejárat / diszkrét időpont?** A brief 2. szakasza
  explicit üzenetként kéri a diszkréciót, de azt is mondja, hogy ne ígérjünk
  olyan körülményt, ami fizikailag nem áll fenn. Ezért az oldal csak azt
  ígéri, ami biztosan igaz: online foglalás, nem kérdezünk semmit.

### `/lezeres-szortelenites/nyak-tarko/`

- Ez a legalacsonyabb belépési küszöbű termék (9 000 Ft-tól a tarkó/nyak), a
  CTA ennek megfelelően bátrabb. **Megjegyzés:** a brief 9 000 Ft-ot ír
  belépőárként, a táblázatban viszont a **fül 7 000 Ft**, ami olcsóbb. A
  főoldali árhorgony ezért 7 000 Ft-tól indul. Ha a kommunikációban a 9 000 a
  szándék, szóljatok.

### `/tetovalas-eltavolitas/`

- **`TODO`: teljes árazás** (1.8).
- **`TODO`: valóban van próbafolt a protokollban?** Az oldal folyamatleírásában
  szerepel. Ha nincs, ki kell venni.

### `/ferfi-kozmetika/problemas-bor/`

- **`TODO(jogi)`: 18 év alatti kezelés.** Az oldal külön alszekcióban szól a
  tiniknek és a szülőnek, és kimondja, hogy 18 alatt szülői hozzájárulás kell.
  **Amíg nincs formanyomtatvány és a foglalási folyamatban kezelve, ne
  hirdessünk aktívan tinire.** Ez a legnagyobb jogi kockázat az oldalon.
- **`TODO`: a Green Sea Peel szezonalitása** (október–május) minden érintett
  helyen ki van írva, a `pricing.json` `seasonal` mezőjéből. Megerősítendő.

### `/barbershop/`

- **`TODO`: barber személye, árak, fotók.** Az oldal ezt kimondja, nem ígér
  semmit, és a nyitás utánra utal.

### `/gyantazas/`

- **`TODO`: mit jelent a „−50% kedvezmény tetovált terület esetén, ha csak az
  egyik végtag érintett"?** Nincs kint, és nincs is a `pricing.json`-ban, hogy
  véletlenül se kerülhessen ki.
- **`TODO`: milyen hosszú szőr kell?** Az oldal annyit mond, hogy „elég hosszú
  ahhoz, hogy a gyanta megfogja", mert konkrét mm nincs megadva.
- **Eltérés a korábbi adattal:** a repo előző árlistájában szerepelt egy
  **„Bajusz gyanta 2 500 Ft"** tétel, ami a mostani wax-listán nincs rajta.
  Kikerült. Ha létezik, vissza kell tenni.

### `/arlista/`

- Az érvényességi dátum és a változtatás jogának fenntartása kint van (1.9).
- **Eltérés a korábbi adattal:** a repo előző kozmetikai listája a szalon saját
  CSV-exportjából **36 kezelést** tartalmazott (koreai kezelések, anti-aging,
  plazmaterápia, nanotűs kezelések, Lazer Peel, BioHerb50, Oxy Bubble…) és
  **15 extrát**. A mostani brief 5.4 pontja **11 kezelést** és **10 extrát** ad.
  A brief szerint építettem. **Kérdés: a férfi oldal csak a szűkített listát
  vigye, vagy a teljes szalon-kínálatot?**

### `/kapcsolat/`

- **`TODO`: nyitvatartás.** Jelenleg H–P 9:00–19:00, Szo 9:00–14:00 van a
  configban, **megjelölve, hogy ez tervezet**. Ez a `LocalBusiness` JSON-LD-be
  is bekerül, tehát tényállítás. **Nyitás előtt kötelező megerősíteni.**
- **`TODO`: tömegközlekedés.** Az oldal annyit mond, hogy a Lehel tér és az
  Árpád híd között van. Konkrét busz-/villamosszám nincs, mert nincs megadva.
- **`TODO`: parkolás.** „Ingyenes utcai parkolás" szerepel, a korábbi
  wireframe-ből. **Erősítsétek meg**, hogy tényleg ingyenes az az utcaszakasz.
- **`TODO`: utcanév.** A brief „Reiter Ferenc utca 90."-et ír, a kódban
  **„Reitter Ferenc utca 90."** van (két t-vel), mert a XIII. kerületi utca így
  írandó. Megerősítendő.

### `/rolunk/`

- Az LMBTQ-befogadás egy tiszta mondatként van kint, a értékek után, és egy
  értékként („Mindenki ugyanúgy"). Nem kampánytéma, ahogy a brief kérte.
- **`TODO`: Fanni és Gábor vezetékneve**, ha kikerülhet.
- **`TODO`: valós fotók** a csapatról.

### Főoldal

- A brief 4.1.2 szerint az USP az, hogy **Magyarországon ez az első hely, ahol
  a barber és a férfi kozmetika/lézer egy helyen van.** Az oldal leírja a
  forgatókönyvet (bejössz hajvágásra, a barber szól a tarkódra, tíz perc múlva
  megvan), de **nem állítja, hogy „Magyarország első"**, mert ez ellenőrizhetetlen
  szuperlatívusz. Ha a tulajdonos vállalja, egy mondat a
  `src/pages/index.astro` „Mi ez a hely" szekciójában.

---

## 4. Mérés és foglalás

- **`TODO`: a valós Notino foglalási URL.** Jelenleg `https://www.notino.hu/`
  van a configban (`contact.bookingUrl`). **Minden CTA erre mutat**, tehát egy
  érték átírása az egész oldalt átállítja.
- **`booking_click` bekötve.** Mivel a foglalás külső rendszerben zajlik, a
  konverzió a kimenő kattintás. 157 foglalás-gomb van az oldalon, **mind a 157
  attribútumozva** (`data-cta-location`, illetve `data-cta` tartalékként), és az
  event `page_path`-ot is visz, tehát látszik, melyik oldalról jön a foglalás.
  Az event `value`-t **nem** visz, mert egy kattintás nem befejezett foglalás.
- **`TODO(GTM)`: a `booking_click` és a `newsletter_signup` eventhez trigger
  kell a GTM konténerben.** Addig a dataLayerbe kerülnek, de nem csinálnak semmit.
- **`TODO`: GTM konténer id** (`config.tracking.gtmId`, jelenleg placeholder,
  és a placeholder miatt a GTM **nem töltődik be** — ez szándékos).
- **`TODO`: melyik CMP fut ezen a domainen** (CookieYes vagy serverside)? A
  consent-réteg CookieYes API-ra van kötve.
- **`TODO`: hírlevél.** A brief szerint a másodlagos konverzió a feliratkozás,
  és a jelenlegi élő landing ezért készült. **Ebben a repóban nincs hírlevél
  űrlap**, tehát nem volt mit megtartani. Az event (`newsletter_signup`) készen
  áll, az űrlapot át kell hozni vagy megépíteni. Ez külön feladat (tárolás,
  szolgáltató, dupla opt-in, GDPR).
- GCLID és UTM: az első érintés mostantól **localStorage**-ban, 90 napig (a
  Google Ads kattintás-konverzió ablaka), mert a látogató elmegy a Notinóra és
  napokkal később jöhet vissza. Az utolsó érintés maradt sessionStorage-ban.

---

## 5. Képek

**Minden fotó a korábbi verzióból örökölt kép.** Nem generáltam AI-fotót
emberekről vagy a szalonról.

| Hol | Fájl | Mi kell |
|---|---|---|
| Hero (főoldal) | `src/assets/images/hero-main.jpg` | valós fotó |
| Lézer oldalak | `src/assets/images/services/lezeres-szortelenites*.jpg` | valós fotó |
| Kozmetika | `src/assets/images/services/ferfi-kozmetika*.jpg` | valós fotó |
| Gyantázás | `src/assets/images/services/gyantazas*.jpg` | valós fotó |
| Barber | `src/assets/images/services/barbershop*.jpg` | valós fotó |
| Csapat | `src/assets/images/team/{fanni,gabor}.jpg` | valós fotó |
| Rólunk | `src/assets/images/about-hero.jpg` | valós fotó |
| OG kép | `src/assets/images/og-default.jpg` | márkázott kép |

A tetoválás-eltávolítás oldalnak **nincs saját képe**, mert nincs miből.
Az oldal ettől működik: a „Miért nálunk" szekció kép nélküli szövegkártyákat
rendez ki, ha nincs fotó.

Előtte/utána képek: a főoldalról **kikerült** a `BeforeAfter` szekció, mert
csak valós, saját, engedélyezett képpel szabad (8. szakasz), és olyan nincs.

---

## 6. Jogi

- **`TODO`: cégadatok.** A configban `ATRIA NOX Kft.`, cégjegyzékszám
  `01 09 456681`, adószám `33054245-1-43` szerepel korábbról.
  **Erősítsétek meg, hogy ez a cég üzemelteti a MANFLOW-t.**
- **`TODO`: Adatkezelési tájékoztató** (`src/pages/privacy.astro`) és
  **ÁSZF / kezelési feltételek** (`src/pages/terms.astro`) tartalmi átnézése.
  Ezek még a template szövegei. **A lemondási szabály hiányzik**, pedig az
  időpontos szolgáltatásnál ez a legfontosabb pont.
- **`TODO`: Impresszum.** Külön oldal nincs; a cégadatok a footerben vannak.
- **`TODO`: 18 év alatti kezelés** — lásd `/ferfi-kozmetika/problemas-bor/`.
- Egészségügyi állítás: az oldal nem ígér gyógyulást, nincs „100%", nincs
  eredménygarancia. Minden lézeres és kozmetikai oldalon van kötelező
  fenntartás („Amit érdemes előre tudni") és kizáró szűrő („Kinek nem ajánljuk"),
  ezek a tartalmi séma **kötelező mezői**, tehát oldal nem publikálható nélkülük.

---

## 7. Amit a nyitás előtt még le kell futtatni

- [ ] `npm run check:site-readiness` — jelenleg 4 tétel: PROJECT.md
      (kitöltve), GTM id, Turnstile sitekey, és a `/quote/` + `en.json` demó
      szövegek (mindkettő publikálatlan felület)
- [ ] Lighthouse mobil mérés valós URL-en (perf ≥ 90, a11y ≥ 95). A repó saját
      `check:performance` gate-je 26/26 oldalon átment, de az nem valódi
      Lighthouse-futás.
- [ ] Rich Results Test + Schema.org validator a legenerált oldalakon
- [ ] `wrangler kv namespace create RATE_LIMIT_KV` és az id beírása
- [ ] Secretek: `wrangler secret put` a `.env.example` szerint
- [ ] Cloudflare zóna: Always Use HTTPS, www↔bare Bulk Redirect,
      `workers_dev: false`
- [ ] `public/favicon.svg` és `public/apple-touch-icon.png` cseréje

---

## 8. Ami elkészült és leellenőrizve működik

Nem TODO, csak hogy tudjátok, mit ne kelljen újra megnézni:

- 15 oldal + főoldal, mind egyedi `title`, `description` és `h1` értékkel
  (leellenőrizve: nincs duplikátum, oldalanként pontosan egy `h1`)
- Minden ár **egyetlen forrásból**, `src/data/pricing.json`. Nincs beégetett
  szám sem oldalban, sem komponensben. 26 lézeres terület, 18 wax tétel,
  11 kozmetikai kezelés, 10 extra, 9 publikált csomag.
- `PriceTable` mobilon **kártyás nézetre vált 640px alatt** — nulla vízszintes
  görgetés az oldalon
- Belső linkháló a 3. szakasz szabálya szerint, gépileg leellenőrizve:
  pillér → minden aloldal, aloldal → pillér, minden szolgáltatásoldal →
  `/arlista/`, és `nyak-tarko` ↔ `barbershop` oda-vissza
- `Service` schema minden szolgáltatásoldalon, `provider` a `#business`-re,
  `areaServed: Budapest`, `offers` a `pricing.json`-ból (a tetkó és barber
  oldalon szándékosan nincs `offers`)
- `FAQPage` oldalanként egy, ugyanazzal a tömbbel, amit az oldal ki is rendez
- `BreadcrumbList` mindenhol egyezik a látható morzsamenüvel
- **AggregateRating: 0 oldal**
- `sitemap.xml` 21 URL, mind indexelhető; `robots.txt`, 404 oldal megvan
- `npm run check` 0 hiba, `npm test` 174 teszt zöld, `npm run build` átmegy

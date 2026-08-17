/**
 * THE price list — one module, three tables, because that is how the salon
 * publishes it and how every page needs to read it.
 *
 * The /arlista page renders all three in full; each service page renders
 * exactly one (filtered by `service`), which is why the tables are exported
 * separately rather than as one flat list with a discriminator.
 *
 * SOURCES, and how much to trust each:
 *   cosmetic  — the salon's own sheet ("20260801_árlista_Kozmetikai"),
 *               transcribed programmatically from its CSV export. Complete.
 *   laser/wax — the wireframe brief, which quotes the MANFLOW men's sheet.
 *               PARTIAL: see PRICING_GAPS below. The multi-session columns are
 *               internally consistent with the headline discounts (verified:
 *               1 alkalom x N, less the column's percentage, rounded to 500 Ft).
 *   barber    — MISSING ENTIRELY. No barber prices exist in any supplied source.
 *
 * Prices are strings, not numbers: they are display values in the salon's own
 * formatting ("32.000 Ft"), and the site never does arithmetic on them.
 */

/** What is still owed before this list can be called complete. */
export const PRICING_GAPS = [
  'Lézeres szőrtelenítés: 7 of ~29 areas transcribed — the full sheet is needed.',
  'Wax szőrtelenítés: 9 of ~19 items transcribed — the full sheet is needed.',
  'Barber: no price data supplied in any source.',
  'Orr gyanta is 3.000 Ft in the MANFLOW brief but 1.500 Ft on the salon sheet — the MANFLOW price is used here; confirm which is right.',
] as const;

export interface LaserRow {
  /** Body area. */
  area: string;
  /** Single session. */
  one: string;
  /** 3 sessions, -10%. */
  three: string;
  /** 6 sessions, -15%. */
  six: string;
  /** 10 sessions, -20%. */
  ten: string;
}

export interface SimpleRow {
  treatment: string;
  price: string;
  /** Grouping heading within the table ("Arc", "Test"). */
  group?: string;
}

export interface CosmeticRow {
  category: string;
  treatment: string;
  price: string;
  duration: string;
  description: string;
}

/* ── LÉZERES SZŐRTELENÍTÉS ──────────────────────────
 * PARTIAL — see PRICING_GAPS. */
export const laserPricing: LaserRow[] = [
  { area: "Fülek",                  one: "7.000 Ft",  three: "18.500 Ft",  six: "35.500 Ft",  ten: "56.000 Ft" },
  { area: "Szakáll kontúr",         one: "12.000 Ft", three: "32.000 Ft",  six: "61.000 Ft",  ten: "96.000 Ft" },
  { area: "Hónalj",                 one: "15.000 Ft", three: "40.500 Ft",  six: "76.500 Ft",  ten: "120.000 Ft" },
  { area: "Comb",                   one: "28.000 Ft", three: "75.500 Ft",  six: "142.500 Ft", ten: "224.000 Ft" },
  { area: "Mellkas + has",          one: "32.000 Ft", three: "86.500 Ft",  six: "163.000 Ft", ten: "256.000 Ft" },
  { area: "Teljes hát (tarkóval)",  one: "32.000 Ft", three: "86.500 Ft",  six: "163.000 Ft", ten: "256.000 Ft" },
  { area: "Teljes láb (combtőtől)", one: "46.000 Ft", three: "124.000 Ft", six: "234.500 Ft", ten: "368.000 Ft" },
];

/** Column headings for the laser table — the discount lives in the header,
 *  not in every cell, so the numbers stay scannable. */
export const laserColumns = [
  { key: 'one',   label: '1 alkalom' },
  { key: 'three', label: '3 alkalom', note: '−10%' },
  { key: 'six',   label: '6 alkalom', note: '−15%' },
  { key: 'ten',   label: '10 alkalom', note: '−20%' },
] as const;

export const laserPasses = 'Bérlet-kedvezmények: 3 alkalmas −5%, 6 alkalmas −10%, 10 alkalmas −20%.';

/** Package names from the brief. TODO(client): the per-package contents and
 *  prices (the brief gives only the 25.000–99.000 Ft range and 16–20% saving). */
export const laserPackages = {
  note: 'Csomagárak 25.000–99.000 Ft között, 16–20% kedvezménnyel az egyenkénti árakhoz képest.',
  tiers: [
    { tier: 'BASIC',    names: ['Executive', 'Office'] },
    { tier: 'ADVANCED', names: ['Back Clean', 'Gym', 'Beach Ready', 'Football Player'] },
    { tier: 'PREMIUM',  names: ['Intimate', 'Athlete', 'Alpha', 'Elite'] },
  ],
};

/* ── WAX SZŐRTELENÍTÉS ──────────────────────────────
 * PARTIAL — see PRICING_GAPS. */
export const waxPricing: SimpleRow[] = [
  { group: "Arc",  treatment: "Szemöldök szedés gyantával",  price: "4.000 Ft" },
  { group: "Arc",  treatment: "Bajusz gyanta",               price: "2.500 Ft" },
  { group: "Arc",  treatment: "Orr gyanta",                  price: "3.000 Ft" },
  { group: "Test", treatment: "Vállak",                      price: "4.000 Ft" },
  { group: "Test", treatment: "Hónalj",                      price: "5.000 Ft" },
  { group: "Test", treatment: "Teljes kar (ujjakkal együtt)", price: "12.000 Ft" },
  { group: "Test", treatment: "Mellkas + has",               price: "15.000 Ft" },
  { group: "Test", treatment: "Hát + tarkó + váll",          price: "16.000 Ft" },
  { group: "Test", treatment: "Teljes intim",                price: "17.000 Ft" },
  { group: "Test", treatment: "Teljes láb (ujjakkal együtt)", price: "18.000 Ft" },
];

export const waxNote = '−50% kedvezmény tetovált terület esetén, ha csak az egyik végtag érintett.';

/* ── KOZMETIKAI KEZELÉSEK ───────────────────────────
 * Complete — transcribed from the salon's sheet. */
export const cosmeticPricing: CosmeticRow[] = [
  { category: "Bőrdiagnosztika", treatment: "Bőrdiagnosztika", price: "10.000 Ft", duration: "60 perc", description: "Tartalmazza a mikrokamerás diagnosztikát, kezeléssorozat felállítását és az otthoni termékajánlót. Professzionális termékek vásárlására a szalonban van lehetőség." },
  { category: "Koreai speciális kezelések", treatment: "Inflacure KRX", price: "30.000 Ft", duration: "75 perc", description: "Rosaceás, aknés és gyulladt bőr megnyugtatására." },
  { category: "Koreai speciális kezelések", treatment: "Korea Peel – Dactor Peel", price: "25.000 Ft", duration: "60 perc", description: "Kíméletes bőrmegújító kezelés, nyáron és várandósság alatt is biztonságos." },
  { category: "Koreai speciális kezelések", treatment: "Recovery Exosode kezelés", price: "25.000 Ft", duration: "60 perc", description: "Érzékeny vagy ekcémára hajlamos bőr regenerálására és a bőr védőrétegének helyreállítására." },
  { category: "Anti-aging kezelések", treatment: "Thread-fill kezelés", price: "25.000 Ft", duration: "60 perc", description: "Felszívódó kollagénszálakkal támogatja a bőr feszességét, csökkenti a finom ráncokat és segíti a fiatalosabb megjelenést." },
  { category: "Anti-aging kezelések", treatment: "V-tox lifting kezelés", price: "30.000 Ft", duration: "75 perc", description: "Az arckontúrok feszesítésére és a megereszkedett bőr látványosabb lifting hatású kezelésére." },
  { category: "Anti-aging kezelések", treatment: "Carboxy terápia", price: "25.000 Ft", duration: "75 perc", description: "Oxigénhiányos, fakó és fáradt bőr revitalizálására, a bőr ragyogásának visszaállítására." },
  { category: "Anti-aging kezelések", treatment: "Carboxy terápia + Thread-fill", price: "45.000 Ft", duration: "90 perc", description: "Komplex bőrfiatalító kezelés, amely egyszerre támogatja a kollagéntermelést és a bőr oxigénellátását." },
  { category: "Anti-aging kezelések", treatment: "Carboxy terápia + V-tox", price: "50.000 Ft", duration: "120 perc", description: "Prémium lifting kezelés a feszesebb arckontúrokért, üdébb és fiatalosabb bőrért." },
  { category: "Anti-aging kezelések", treatment: "Prémium lézeres arcfiatalítás", price: "50.000 Ft", duration: "90 perc", description: "A carbon peeling leghightechebb verziója, ami kétszer hatékonyabb eredményt ad, mint egy hagyományos carbonozás." },
  { category: "Tisztító & problémás bőrre", treatment: "Hydra tisztító kezelés – Arc", price: "30.000 Ft", duration: "75 perc", description: "Intenzív tisztítás és hidratálás egy kezelésben." },
  { category: "Tisztító & problémás bőrre", treatment: "Hydra tisztító kezelés – Hát", price: "35.000 Ft", duration: "90 perc", description: "Mélytisztító hátkezelés problémás bőrre." },
  { category: "Tisztító & problémás bőrre", treatment: "Hydra tisztító – Arc + Nyak + Dekoltázs", price: "40.000 Ft", duration: "110 perc", description: "Teljes körű mélytisztítás és hidratálás." },
  { category: "Tisztító & problémás bőrre", treatment: "Hydra + Carbon peeling – Arc", price: "45.000 Ft", duration: "110 perc", description: "A leghatékonyabb tisztító és pórusfinomító kombináció." },
  { category: "Tisztító & problémás bőrre", treatment: "Hydra + Carbon prémium – Hát", price: "55.000 Ft", duration: "120 perc", description: "Intenzív hátkezelés makacs bőrproblémákra." },
  { category: "Tisztító & problémás bőrre", treatment: "Carbon peeling – Arc", price: "25.000 Ft", duration: "60 perc", description: "Mélytisztítás, pórusösszehúzás és ragyogóbb bőrkép." },
  { category: "Tisztító & problémás bőrre", treatment: "Carbon peeling – Arc + Dekoltázs", price: "40.000 Ft", duration: "120 perc", description: "Komplex tisztító és bőrmegújító kezelés." },
  { category: "Tisztító & problémás bőrre", treatment: "Carbon peeling – Dekoltázs", price: "25.000 Ft", duration: "45 perc", description: "Aknés, napkárosodott vagy foltos dekoltázs kezelésére." },
  { category: "Tisztító & problémás bőrre", treatment: "Carbon peeling – Hát", price: "35.000 Ft", duration: "75 perc", description: "Háti aknék és eltömődött pórusok kezelésére." },
  { category: "Tisztító & problémás bőrre", treatment: "Carbon peeling – Kézfej", price: "15.000 Ft", duration: "30 perc", description: "Pigmentfoltok és egyenetlen bőrtónus halványítására." },
  { category: "Tisztító & problémás bőrre", treatment: "Carbon hónalj halványítás", price: "15.000 Ft", duration: "30 perc", description: "Sötétebb hónaljbőr világosítására és egységesítésére." },
  { category: "Bőrmegújító kezelések", treatment: "BioHerb50 kezelés", price: "30.000 Ft", duration: "75 perc", description: "Sav nélküli hámlasztás pigmentfoltokra, aknéra. Nyáron is biztonságos!" },
  { category: "Bőrmegújító kezelések", treatment: "Green Sea Peel - Arc", price: "30.000 Ft", duration: "75 perc", description: "Hámlással járó, sav nélküli hámlasztás. Aknés, heges bőrre. Kizárólag október-május között!" },
  { category: "Bőrmegújító kezelések", treatment: "Green Sea Peel - Hát", price: "50.000 Ft", duration: "90 perc", description: "Hámlással járó, sav nélküli hámlasztás. Aknés, heges bőrre. Kizárólag október-május között!" },
  { category: "Bőrmegújító kezelések", treatment: "Lazer Peel kezelés", price: "25.000 Ft", duration: "60 perc", description: "Hiperpigmentáció elleni bőregységesítő kezelés." },
  { category: "Bőrmegújító kezelések", treatment: "Oxy Bubble (Oxy Pod)", price: "20.000 Ft", duration: "60 perc", description: "Megvastagodott bőrre ajánlott, visszaadja a rugalmasságot." },
  { category: "Nanotűs kezelések 0.5mm", treatment: "Biopen arckezelés", price: "30.000 Ft", duration: "60 perc", description: "Nano vagy mikrotűs bőrmegújító kezelés, orvosi tisztaságú hatóanyagokkal, amit személyreszabottan választunk ki, a bőr állapotának megfelelően (pigmentfolt, akne)." },
  { category: "Nanotűs kezelések 0.5mm", treatment: "Biopen KRX - Hialuron porral", price: "35.000 Ft", duration: "75 perc", description: "Nanotűs kezelés Hialuron porral, ami intenzíven hidratálja a bőrt és támogatja a bőr regenerálódását, valamint javítja a rugalmasságát." },
  { category: "Nanotűs kezelések 0.5mm", treatment: "Biopen KRX - B.tox ampullával", price: "35.000 Ft", duration: "75 perc", description: "Nanotűs kezelés B.tox ampullával a simább, feszesebb bőrért. Segíti csökkenteni a finom ráncok láthatóságát." },
  { category: "Nanotűs kezelések 0.5mm", treatment: "Biopen KRX - Thread fillel", price: "45.000 Ft", duration: "90 perc", description: "Intenzív feszesítő, volumenfokozó minrotűs eljárás, felszívódó kollagénszálakkal." },
  { category: "Plazmaterápia - bőrfeszesítés & lifting", treatment: "Plasma Therapy", price: "35.000 Ft", duration: "60 perc", description: "Látványos bőrfeszesítés, kollagéntermelés serkentése és természetes lifting műtét nélkül." },
  { category: "Plazmaterápia - bőrfeszesítés & lifting", treatment: "Plasma Glow - Full face + szemhéj + szarkalábak", price: "50.000 Ft", duration: "75 perc", description: "Teljes arcfiatalítás a szemkörnyék intenzív feszesítésével." },
  { category: "Plazmaterápia - bőrfeszesítés & lifting", treatment: "Plasma Glow - Alsó + felső szemhéj + szemkörnyék + homlok", price: "30.000 Ft", duration: "60 perc", description: "Megereszkedett szemhéj, finom ráncok és homlokráncok célzott kezelése." },
  { category: "Plazmaterápia - bőrfeszesítés & lifting", treatment: "Plasma Glow - Nyak + dekoltázs", price: "25.000 Ft", duration: "45 perc", description: "A nyak és dekoltázs bőrének feszesítésére és megújítására." },
  { category: "Plazmaterápia - bőrfeszesítés & lifting", treatment: "Plasma Glow - Mosolyránc (cigarettaránc)", price: "20.000 Ft", duration: "30 perc", description: "A száj körüli finom ráncok halványítására és feszesítésére." },
  { category: "Plazmaterápia - bőrfeszesítés & lifting", treatment: "Plasma Glow - Full face + nyak + dekoltázs", price: "65.000 Ft", duration: "90 perc", description: "Komplex lifting kezelés az arc, nyak és dekoltázs teljes megújítására." },
];

/** Add-ons. Only bookable alongside a treatment, never on their own. */
export const cosmeticExtras: SimpleRow[] = [
  { treatment: "Ultrahang + hatóanyag", price: "+5.000 Ft" },
  { treatment: "Hatóanyagos szérum", price: "+2.000 Ft" },
  { treatment: "KRX Hialuron feltöltő por", price: "+4.000 Ft" },
  { treatment: "KRX Thread-fill ampulla", price: "+5.000 Ft" },
  { treatment: "Esthemax Hydrojelly maszk", price: "+3.000 Ft" },
  { treatment: "Hidroabrációs peeling", price: "+2.000 Ft" },
  { treatment: "Vio - Ózonos kezelés", price: "+2.000 Ft" },
  { treatment: "Hideg/meleg terápia", price: "+2.500 Ft" },
  { treatment: "LED maszk fényterápia", price: "+2.500 Ft" },
  { treatment: "Mikrokamerás bőranalízis", price: "+3.000 Ft" },
  { treatment: "Rádiófrekvencia", price: "+3.500 Ft" },
  { treatment: "Masszázs géppel", price: "+2.500 Ft" },
  { treatment: "Carboxy-terápiás maszk", price: "+5.000 Ft" },
  { treatment: "Bőr analizátor", price: "+5.000 Ft" },
  { treatment: "Fusion Plasma bőrfertőtlenítés", price: "+10.000 Ft" },
];

export const cosmeticExtrasNote =
  'Csak kiegészítésként kérhetőek meglévő kezelések mellé. Foglaláskor írd be a megjegyzésbe az extra szolgáltatás nevét.';

/** Which table belongs to which service page. */
export const pricingByService = {
  'lezeres-szortelenites': 'laser',
  'wax-szortelenites': 'wax',
  'kozmetika': 'cosmetic',
  'barber': null,
} as const;

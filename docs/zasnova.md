# Zasnova aplikacije Delovni čas

Osebna aplikacija za beleženje, za kaj gre delovni čas. En uporabnik, en telefon, brez strežnika.
Ta dokument opisuje odločitve in pravila. Kdor spreminja kodo, naj najprej prebere razdelka 2 in 3.

## 1. Odločitve

| Tema | Odločitev | Zakaj |
|---|---|---|
| Tehnologija | HTML, CSS in JavaScript (moduli ES), brez ogrodja, brez knjižnic, brez gradnje | Objavljene datoteke so izvorna koda. Čez leta ni treba oživljati orodij. |
| Zavrnjeno | React ali Svelte z orodji za gradnjo; prava mobilna aplikacija | Za nekaj zaslonov prinesejo predvsem vzdrževanje, podpisovanje in račune razvijalca. |
| Podatki | IndexedDB v telefonu, nič ne gre na splet | Zahteva uporabnika. Splošna varnostna politika strani (CSP) to tehnično prepreči. |
| Enota zapisa | Prisotnost (prihod–odhod), razdeljena na odseke | Vrzeli in prekrivanja ne morejo nastati, zato se vsota ujema po zasnovi. |
| Čas | Cele minute UTC (celo število minut od 1. 1. 1970) | Prikazane vsote se ujemajo brez zaokroževanja. Premik ure ne pokvari trajanja. |
| Pisava | iPhone uporabi Times New Roman, Android vgrajeni Tinos | Android ime »Times New Roman« tiho zamenja z Noto Serif, zato ima aplikacija svojo družino `Serif za zaslon`. |

## 2. Pravila

**Beleženje**
- Dotik dejavnosti konča prejšnji zapis in začne novega. Prvi dotik je prihod, »Konec dela« je odhod. Vmes vedno teče natanko en zapis.
- Začetek se odreže na celo minuto. Dva dotika v isti minuti: velja drugi. Če se drugi vrne na prejšnjo dejavnost, prejšnji zapis teče naprej, kot da napačnega dotika ni bilo.
- Nov zapis se začne z izredno = ne, lahko predam = ne in brez projekta. »Nadaljuj« prekopira dejavnost, obe oznaki in projekt ali stroj prejšnjega opravila, opombe pa ne.
- Izredno delo: ni bilo v načrtu dneva in ni moglo počakati do naslednjega delovnega dne.

**Popravki**
- Sosednja zapisa imata skupno mejo. Premik meje enega podaljša in drugega skrajša.
- Izbrisan zapis postane »nezabeleženo«; prihod in odhod se ne premakneta. Tekočega zapisa ni mogoče izbrisati.
- Popravek, ki bi izbrisal kak drug zapis, najprej vpraša in zapis imenuje.
- Cel prihod–odhod je mogoče izbrisati z vprašanjem (npr. naključen dotik na prost dan).
- Vsako spremembo je mogoče razveljaviti do naslednje spremembe, največ eno uro.

**Pozabljeni dotiki**
- Aplikacija vpraša, ali zapis drži, ko od zadnjega dotika minejo 4 ure ali od prihoda 12 ur. Ure nikoli ne predlaga.
- Vprašanje ne zadrži novega dela: nov zapis steče takoj, prejšnji ostane označen kot nepotrjen, dokler ni odgovora. Enako velja ob »Konec dela«.

**Dan in vsote**
- Prisotnost spada k datumu prihoda, po krajevnem času kraja prihoda. Nočna izmena 22–6 je v celoti v dnevu začetka.
- Dan ima lahko več prisotnosti. Čas med njimi ni nezabeležen.
- Za vsako prisotnost velja: delo + odmor + nezabeleženo = odhod − prihod.
- Osnova za deleže je delo, brez odmora in brez nezabeleženega časa.

**Podatki**
- Uvoz varnostne kopije zamenja vse podatke, v eni transakciji. Ob napaki ostanejo stari.
- Dejavnost, ki ima zapise, se lahko samo skrije.
- V kodi, testih in dokumentih ni imen strojev, projektov ali ljudi.

## 3. Podatkovni model

```js
/** Minuta: celo število minut od 1. 1. 1970 UTC. */

Odsek = {
  id,          // celo število > 0, enolično med vsemi odseki in prisotnostmi
  zacetek,     // minuta; konec odseka je začetek naslednjega, zadnjega pa konec prisotnosti
  vrsta,       // 'delo' | 'odmor' | 'prazno'   ('prazno' = nezabeleženo)
  dejavnost,   // id dejavnosti (niz) pri 'delo', sicer null
  izredno,     // bool; pri 'odmor' in 'prazno' vedno false
  predam,      // bool; »lahko predam«; pri 'odmor' in 'prazno' vedno false
  predmet,     // id projekta ali stroja (celo število) ali null; pri 'odmor' in 'prazno' null
  opomba,      // niz, lahko ''; pri 'prazno' ''
  nepotrjeno,  // true samo, kadar zapis čaka na odgovor; sicer polja NI
}

Prisotnost = {
  id,
  pas,         // časovni pas ob prihodu, npr. 'Europe/Ljubljana'
  konec,       // minuta odhoda ali null, če še traja
  potrjeno,    // minuta zadnjega dotika ob tekočem zapisu
  odseki,      // vsaj eden, po naraščajočem začetku
}

Dejavnost = { id, ime, skrita }          // vrstni red je vrstni red v seznamu
Predmet   = { id, ime, skrit }           // projekt ali stroj
```

Seznam prisotnosti je urejen po prihodu. Vedno velja (preverja `preveri`):
- začetki odsekov strogo naraščajo, konec je večji od zadnjega začetka;
- prisotnosti se ne prekrivajo (konec ≤ naslednji prihod), odprta (konec = null) je lahko samo zadnja;
- tekoči odsek ni 'prazno' in ni `nepotrjeno`, dva soseda nista oba 'prazno';
- vsi id-ji so različni.

## 4. Moduli

Vse funkcije v teh modulih so čiste: ne berejo ure, ne spreminjajo argumentov, vračajo nove vrednosti.
Nespremenjene prisotnosti v vrnjenem seznamu ostanejo isti objekti.

### `js/cas.js`: časovni pasovi in izpis

```js
minutaZdaj(ms = Date.now())                 // Math.floor(ms / 60000)
pasNaprave()                                // ime pasu iz Intl
lokalno(minuta, pas)                        // { leto, mesec, dan, ura, minuta }
danOd(minuta, pas)                          // 'YYYY-MM-DD'
minuteZaUro(dan, ura, minuta, pas)          // [] | [m] | [m1, m2], naraščajoče: ura, ki je ni / je ena / sta dve
kandidatiZaUro(ura, minuta, od, do_, pas)   // vse minute v [od, do_] s to krajevno uro, naraščajoče
preberiUro(besedilo)                        // { ura, minuta } | null
razresiUro(besedilo, { od, do, blizu }, pas)// { minuta } | { izbira: [m1, m2] } | { napaka: 'oblika' | 'ni-ure' | 'izven' }
premakniDan(dan, n)                         // 'YYYY-MM-DD'
danVTednu(dan)                              // 1 = ponedeljek … 7 = nedelja
isoTeden(dan)                               // { leto, teden }
izpisUre(minuta, pas)                       // '6:55', '14:05'
izpisTrajanja(minut)                        // '45 min', '8 h', '1 h 12 min' (med številom in enoto nedeljivi presledek U+00A0)
izpisUrMinut(minut)                         // '0:45', '8:00', '27:05'
izpisDneva(dan)                             // 'četrtek, 31. 12. 2026'
```

- `preberiUro` sprejme `7`, `07`, `705`, `0705`, `1505`, `7:05`, `15:05`, `15.05`, `15,05` in presledke na robovih. Eno- in dvomestno število pomeni polno uro. Ura je 0–23, minuta 0–59; vse drugo je `null`.
- `razresiUro` med kandidati v oknu izbere datum: najbližjega `blizu`, če je podan, sicer prvega. Če se ura na izbrani datum zgodi dvakrat (jesenski premik) in sta obe v oknu, vrne `izbira`. Če kandidatov v oknu ni, ker ure ta dan sploh ni (pomladni premik), vrne `ni-ure`; sicer `izven`. Neberljivo besedilo je `oblika`.

### `js/prisotnost.js`: pravila beleženja

```js
class Napaka extends Error { koda; podatki }
VPRASAJ_PO_DOTIKU = 240;  VPRASAJ_PO_PRIHODU = 720;  URA_NAZAJ_DOPUSTNO = 2

preveri(prisotnosti)                                   // vrže Napaka('NEVELJAVNO', { razlog }) ali ne vrne ničesar
odprta(prisotnosti)                                    // zadnja prisotnost s konec === null ali null
tekoci(prisotnosti)                                    // tekoči odsek ali null
najdi(prisotnosti, odsekId)                            // { prisotnost, odsek, mesto, od, do } (do = null pri tekočem) ali null

preklopi(prisotnosti, novo, zdaj, pas)                 // dotik ploščice, odmora ali »Nadaljuj«
konecDela(prisotnosti, zdaj)
uredi(prisotnosti, odsekId, { od, do, lastnosti }, zdaj)
premakniOdhod(prisotnosti, prisotnostId, minuta, zdaj)
razdeli(prisotnosti, odsekId, minuta, zdaj)
dodaj(prisotnosti, novo, od, do_, zdaj, pas)
izbrisi(prisotnosti, odsekId)
izbrisiPrisotnost(prisotnosti, prisotnostId)

vprasanje(prisotnosti, zdaj)                           // null | { vrsta, razlog, prisotnostId, odsekId, od, do }
potrdi(prisotnosti, odsekId, zdaj)                     // »Drži«
odselOb(prisotnosti, odsekId, minuta, zdaj)            // »Odšel sem ob …«
vmesOb(prisotnosti, odsekId, minuta, novo, zdaj)       // »Začel sem kaj drugega ob …«; novo = null pomeni nezabeleženo

primerjaj(prej, potem, zdaj)                           // { izbrisani, spremenjeni, novi }
```

Vse operacije vrnejo nov seznam prisotnosti. `novo` je `{ vrsta: 'delo', dejavnost, izredno?, predam?, predmet?, opomba? }` ali `{ vrsta: 'odmor', opomba? }`; izpuščene lastnosti so false, null in ''.

**Kode napak:** `URA_NAZAJ` (ura telefona je pred zadnjim zapisom), `PRIHODNOST` (čas po `zdaj`), `VRSTNI_RED` (konec ni po začetku ali čas ni znotraj zapisa), `PREKRIVANJE` `{ meja }` (segel bi v drugo prisotnost; `meja` je najbližja dovoljena minuta), `PREMIK` (premik mimo soseda), `TEKOCI`, `PRAZNO`, `NI_PRISOTNOSTI`, `NI_ODSEKA`, `NEVELJAVNO`.

**`preklopi`**
- Ni odprte prisotnosti: nastane nova z začetkom `zdaj`. Odmor brez prihoda je `NI_PRISOTNOSTI`.
- Zadnja prisotnost se je končala v isti minuti: odhod se prekliče in prisotnost teče naprej.
- Odprta, `zdaj` po začetku tekočega: doda se nov odsek.
- Odprta, `zdaj` enak začetku tekočega (ista minuta): novi odsek nadomesti tekočega. Če je odsek pred njim isto opravilo, tekoči odpade in prejšnji teče naprej. Isto opravilo pomeni isto vrsto in dejavnost, pri čemer se morajo lastnosti izredno, predam in predmet, kadar so v `novo` podane, ujemati.
- `zdaj` je do 2 minuti pred zadnjim shranjenim časom (začetek tekočega ali zadnji odhod): šteje kot ista minuta. Več kot 2 minuti: `URA_NAZAJ`.
- Če ob dotiku čaka vprašanje za tekoči zapis, ta dobi `nepotrjeno: true`, nov zapis pa vseeno steče. Vrnitev na isto opravilo v isti minuti oznako odstrani, ker pomeni »drži«.
- `potrjeno` odprte prisotnosti postane `zdaj`.

**`konecDela`** zapre odprto prisotnost ob `zdaj`. Če je tekoči odsek dolg 0 minut, odpade; če je bil edini, izgine cela prisotnost. Če ob dotiku čaka vprašanje za tekoči zapis, ta dobi `nepotrjeno: true`. Brez odprte prisotnosti `NI_PRISOTNOSTI`. Za uro, ki gre nazaj, velja isto kot pri `preklopi`.

**`uredi`** spremeni meje in lastnosti enega zapisa. Nov začetek premakne konec soseda pred njim, nov konec premakne začetek soseda za njim; odsek, ki ga novi čas v celoti prekrije, izgine. Začetek prvega odseka je prihod, konec zadnjega je odhod, zato se premakneta z njima.
- `do` pri tekočem je `TEKOCI`. Začetek tekočega sme biti enak `zdaj`.
- Nov čas mora prekrivati starega, sicer `PREMIK`; izjema je edini odsek v prisotnosti, ki se sme premakniti kamorkoli.
- Seganje v drugo prisotnost je `PREKRIVANJE`. Stik (konec ene = začetek druge) je dovoljen.
- Urejanje odseka 'prazno' je `PRAZNO`. Sprememba v odmor počisti obe oznaki in predmet.
- `uredi` odstrani `nepotrjeno`; pri tekočem postavi `potrjeno` na `zdaj`.

**`premakniOdhod`** premakne konec zaprte prisotnosti; odseki, ki se začnejo ob novem odhodu ali po njem, izginejo. Pri odprti `TEKOCI`, pred prihodom ali ob njem `VRSTNI_RED`.

**`razdeli`** naredi iz zapisa dva z enakimi lastnostmi; prvi obdrži id. Meja mora biti strogo znotraj zapisa; pri tekočem sme biti enaka `zdaj`.

**`dodaj`** vstavi zapis `[od, do_)`. Novi zapis prevlada: sosede skrajša, zapis okoli sebe razreže na dva (prvi del obdrži id), prekrite odstrani. Če se ne dotika nobene prisotnosti, dobi svojo. Če se je dotika ali jo prekriva, jo podaljša; če se dotika dveh, ju združi.

**`izbrisi`** spremeni zapis v 'prazno' in združi sosednje prazne. Tekoči: `TEKOCI`. Že prazen: `PRAZNO`.

**`vprasanje`**: najprej zadnji odsek z `nepotrjeno` → `{ vrsta: 'koncan', razlog: null, … }`. Sicer tekoči odsek: `{ vrsta: 'tece', razlog: 'dotik', do: null, … }`, če je od kasnejšega izmed `potrjeno` in začetka odseka minilo vsaj 240 minut; `razlog: 'prihod'`, če je od prihoda minilo vsaj 720 minut in je `potrjeno` pred to mejo.

**`potrdi`** odstrani `nepotrjeno`, pri tekočem postavi `potrjeno` na `zdaj`.

**`odselOb`**: zapis se konča ob `minuta`, ki je hkrati odhod (`začetek < minuta ≤ konec` ali `zdaj`). Kar mu v isti prisotnosti sledi, postane nova prisotnost z lastnim prihodom; vodilni prazni odseki pri tem odpadejo.

**`vmesOb`**: zapis se konča ob `minuta`, od tam do njegovega starega konca velja `novo`. Pri tekočem postane `novo` tekoči in ne sme biti null (`TEKOCI`).

**`primerjaj`** po id-jih primerja zapise (brez 'prazno'): `izbrisani` `[{ odsek, od, do }]` so tisti, ki so prej trajali vsaj 1 minuto in jih ni več; `spremenjeni` `[{ odsek, prejOd, prejDo, od, do }]` imajo drug čas; `novi` `[{ odsek, od, do }]`. Konec tekočega je `zdaj`.

### `js/povzetek.js`: pregledi

```js
danPrisotnosti(prisotnost)                 // 'YYYY-MM-DD'
prisotnostiDneva(prisotnosti, dan)
privzetiDan(prisotnosti, zdaj, pas)        // dan odprte prisotnosti, sicer današnji
povzetekDneva(prisotnosti, dan, zdaj)
  // { dan, prisotnost, delo, odmor, prazno, izredno, predam,            minute
  //   poDejavnosti: [{ dejavnost, minut, izredno, predam, zapisov, najdaljsi }],   padajoče po minutah
  //   prisotnosti: [{ id, pas, prihod, odhod, tece, minut, odseki: [{ ...odsek, od, do, minut, tece }] }] }
nadaljuj(prisotnosti, zdaj, najvec = 2)    // [{ dejavnost, izredno, predam, predmet }] zadnja različna opravila, najnovejše prvo
```

- Pri tekoči prisotnosti je konec `zdaj`, `odhod` je null, `tece` je true.
- `nadaljuj` gleda zapise vrste 'delo', ki so se končali v zadnjih 24 urah, in izpusti opravilo, enako tekočemu. Isto opravilo je ista dejavnost na istem projektu ali stroju; oznaki se vzameta iz njegovega zadnjega zapisa.

### `js/kopija.js`: varnostna kopija

```js
izdelajKopijo({ prisotnosti, dejavnosti, predmeti }, ms)   // niz JSON
preberiKopijo(besedilo)                                    // { prisotnosti, dejavnosti, predmeti, izdelana }
```

Oblika: `{ "aplikacija": "delovni-cas", "oblika": 1, "izdelana": "<ISO čas>", "prisotnosti": […], "dejavnosti": […], "predmeti": […] }`.
Napake: `KOPIJA_NEBERLJIVA` (ni JSON), `KOPIJA_TUJA` (ni naša), `KOPIJA_NOVEJSA` (oblika > 1), `KOPIJA_POKVARJENA` `{ razlog }` (krši pravila iz razdelka 3 ali se sklicuje na neobstoječo dejavnost ali predmet).

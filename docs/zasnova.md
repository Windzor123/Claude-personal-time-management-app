# Zasnova aplikacije Delovni čas

Osebna aplikacija za beleženje, za kaj gre delovni čas. En uporabnik, en telefon, brez strežnika.
Ta dokument opisuje odločitve in pravila. Kdor spreminja kodo, naj najprej prebere razdelka 2 in 3, po spremembi pa zažene vse iz razdelka 7.

## 1. Odločitve

| Tema | Odločitev | Zakaj |
|---|---|---|
| Tehnologija | HTML, CSS in JavaScript (moduli ES), brez ogrodja, brez knjižnic, brez gradnje | Objavljene datoteke so izvorna koda. Čez leta ni treba oživljati orodij. |
| Zavrnjeno | React ali Svelte z orodji za gradnjo; prava mobilna aplikacija | Za nekaj zaslonov prinesejo predvsem vzdrževanje, podpisovanje in račune razvijalca. |
| Podatki | IndexedDB v telefonu, nič ne gre na splet | Zahteva uporabnika. Varnostna politika vsebine (CSP) to tehnično prepreči. |
| Enota zapisa | Prisotnost (prihod–odhod), razdeljena na odseke | Vrzeli in prekrivanja ne morejo nastati, zato se vsota ujema po zasnovi. |
| Čas | Cele minute UTC (celo število minut od 1. 1. 1970) | Prikazane vsote se ujemajo brez zaokroževanja. Premik ure ne pokvari trajanja. |
| Pisava | iPhone uporabi Times New Roman, Android vgrajeni Tinos | Android ime »Times New Roman« tiho zamenja z Noto Serif, zato ima aplikacija svojo družino `Serif za zaslon`. |

## 2. Pravila

**Beleženje**
- Dotik dejavnosti konča prejšnji zapis in začne novega. Prvi dotik je prihod, »Konec dela« je odhod. Vmes vedno teče natanko en zapis.
- Dotik dejavnosti, ki že teče, ne naredi ničesar novega: odpre njen zapis. Nov zapis iste dejavnosti začne gumb »Nov zapis od zdaj«. Izjema: če aplikacija prav takrat sprašuje, ali tekoči zapis drži, dotik začne nov zapis.
- Drugi dotik na istem mestu v 0,4 sekunde ne šteje, da ne zadene gumba, ki se je pod prstom pojavil šele po prvem. Izjema je ponovljen dotik puščice za dan.
- Začetek se odreže na celo minuto. Dva dotika v isti minuti: velja drugi. Če se drugi vrne na prejšnjo dejavnost, prejšnji zapis teče naprej, kot da napačnega dotika ni bilo. Zapisa, ki čaka na odgovor, to ne nadaljuje.
- Nov zapis se začne z izredno = ne, lahko predam = ne in brez projekta. »Nadaljuj« prekopira dejavnost, obe oznaki in projekt ali stroj prejšnjega opravila, opombe pa ne.
- Izredno delo: ni bilo v načrtu dneva in ni moglo počakati do naslednjega delovnega dne.
- Preklop »Izredno« velja za ves tekoči zapis. »Šele od zdaj« ga razdeli, da prejšnji del ostane, kar je bil. Ponudi se v obe smeri, do 5 minut po preklopu.

**Popravki**
- Sosednja zapisa imata skupno mejo. Premik meje za največ 60 minut je pozen dotik: en zapis se podaljša, drugi skrajša.
- Če zapis skrajšaš za več kot 60 minut, sosed tega časa ne dobi. Vmes ostane »nezabeleženo«, ker aplikacija ne ve, kaj se je takrat dogajalo.
- Izbrisan zapis postane »nezabeleženo«; prihod in odhod se ne premakneta. Tekočega zapisa ni mogoče izbrisati.
- »Od … do … nisem bil v službi« iz nezabeleženega časa naredi odhod in nov prihod, na robu prisotnosti pa premakne prihod ali odhod.
- Obrazec pred shranitvijo našteje, kako popravek spremeni druge zapise in kateri čas na novo ostane nezabeležen. Popravek, ki bi kak drug zapis izbrisal, poleg tega vpraša.
- Cel prihod–odhod je mogoče izbrisati z vprašanjem (npr. naključen dotik na prost dan).
- Vsako spremembo je mogoče razveljaviti do naslednje spremembe, največ eno uro.

**Pozabljeni dotiki**
- Aplikacija vpraša, ali zapis drži, ko od zadnjega dotika minejo 4 ure ali od prihoda 12 ur. Ure nikoli ne predlaga.
- Vprašanje ne zadrži novega dela: nov zapis steče takoj, prejšnji ostane označen kot nepotrjen, dokler ni odgovora. Enako velja ob »Konec dela«.
- Tekoči zapis ima prednost pred starejšim neodgovorjenim vprašanjem, ker še raste.
- Dokler zapis čaka na odgovor, njegov dotik najprej pokaže vprašanje, od tam pa pelje tudi na popravek.
- Odgovora sta samo dva: »Drži«, enako tudi »Shrani« v obrazcu, ki je vprašanje pokazal, in konec zapisa, ki ga vpišeš sam (»Odšel sem ob«, »Začel sem drugo delo ob«, »Končal sem prej« ali nov konec v obrazcu). Če zapis tudi potem traja 12 ur ali več, vprašanje ostane.
- Drugi popravki niso odgovor: »Začel sem prej« pri naslednjem zapisu, delitev, dodan zapis, poznejši prihod. Po njih vprašanje odpade samo tam, kjer nima več razloga, ker zapis traja manj kot 4 ure in se konča manj kot 12 ur po prihodu. Velja torej enako, kot če bi se uporabnik dotaknil že ob popravljenih urah. Jutranji popravek za 5 minut zato ne potrdi zapisa, pozabljenega čez noč, klic, dodan sredi njega, pa ne časa pred klicem in po njem.
- Če popravek razdeli tekoči zapis, o katerem aplikacija prav takrat sprašuje, gre vprašanje s prvim delom.

**Dan in vsote**
- Prisotnost spada k datumu prihoda, po krajevnem času kraja prihoda. Nočna izmena 22–6 je v celoti v dnevu začetka.
- Zaslon »Dan« se odpre na dnevu odprtega prihoda ali zadnjega prihoda, ki se je končal danes. Po nočni izmeni je to do polnoči dan, ko se je začela.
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

Funkcije so čiste: ne berejo ure, ne spreminjajo argumentov, vračajo nove vrednosti. Izjeme so `minutaZdaj`, `pasNaprave` in `shramba.js`.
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
izpisDatuma(dan)                            // '31. 12. 2026'
```

- `preberiUro` sprejme `7`, `07`, `705`, `0705`, `1505`, `7:05`, `15:05`, `15.05`, `15,05` in presledke na robovih. Eno- in dvomestno število pomeni polno uro. Ura je 0–23, minuta 0–59; vse drugo je `null`.
- `razresiUro` med kandidati v oknu izbere datum: najbližjega `blizu`, če je podan, sicer prvega. Če se ura na izbrani datum zgodi dvakrat (jesenski premik) in sta obe v oknu, vrne `izbira`. Če kandidatov v oknu ni, ker ure ta dan sploh ni (pomladni premik), vrne `ni-ure`; sicer `izven`. Neberljivo besedilo je `oblika`.

### `js/prisotnost.js`: pravila beleženja

```js
class Napaka extends Error { koda; podatki }

preveri(prisotnosti)                                   // vrže Napaka('NEVELJAVNO', { razlog }) ali ne vrne ničesar
odprta(prisotnosti)                                    // zadnja prisotnost s konec === null ali null
tekoci(prisotnosti)                                    // tekoči odsek ali null
najdi(prisotnosti, odsekId)                            // { prisotnost, odsek, mesto, od, do } (do = null pri tekočem) ali null
zahtevajOdsek(prisotnosti, odsekId)                    // enako, le da namesto null vrže NI_ODSEKA

preklopi(prisotnosti, novo, zdaj, pas)                 // dotik ploščice, odmora ali »Nadaljuj«
konecDela(prisotnosti, zdaj)
uredi(prisotnosti, odsekId, { od, do, lastnosti }, zdaj)
premakniOdhod(prisotnosti, prisotnostId, minuta, zdaj)
razdeli(prisotnosti, odsekId, minuta, zdaj)
dodaj(prisotnosti, novo, od, do_, zdaj, pas)
izbrisi(prisotnosti, odsekId)
izbrisiPrisotnost(prisotnosti, prisotnostId)
izvzemi(prisotnosti, odsekId)                          // »Od … do … nisem bil v službi«

vprasanje(prisotnosti, zdaj)                           // null | { vrsta, razlog, prisotnostId, odsekId, od, do }
caka(prisotnosti, odsekId, zdaj)                       // ali ta zapis čaka na odgovor
potrdi(prisotnosti, odsekId, zdaj)                     // »Drži«
odselOb(prisotnosti, odsekId, minuta, zdaj)            // »Odšel sem ob …«
vmesOb(prisotnosti, odsekId, minuta, novo, zdaj)       // »Začel sem drugo delo ob …«; novo = null pomeni nezabeleženo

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
- Če ob dotiku čaka vprašanje za tekoči zapis, ta dobi `nepotrjeno: true`, nov zapis pa vseeno steče. Takega zapisa dotik istega opravila v isti minuti ne nadaljuje, ampak začne novega.
- `potrjeno` odprte prisotnosti postane `zdaj`.

**`konecDela`** zapre odprto prisotnost ob `zdaj`. Če je tekoči odsek dolg 0 minut, odpade; če je bil edini, izgine cela prisotnost. Če ob dotiku čaka vprašanje za tekoči zapis, ta dobi `nepotrjeno: true`. Brez odprte prisotnosti `NI_PRISOTNOSTI`. Za uro, ki gre nazaj, velja isto kot pri `preklopi`.

**`uredi`** spremeni meje in lastnosti enega zapisa. Nov začetek premakne konec soseda pred njim, nov konec premakne začetek soseda za njim; odsek, ki ga novi čas v celoti prekrije, izgine. Začetek prvega odseka je prihod, konec zadnjega je odhod, zato se premakneta z njima.
- Če je začetek več kot 60 minut poznejši ali konec več kot 60 minut zgodnejši, se sosed ne spremeni: vmes nastane odsek 'prazno' (in se združi s sosednjim praznim).
- `zdaj` omejuje samo mejo, ki se spremeni.
- `do` pri tekočem je `TEKOCI`. Začetek tekočega sme biti enak `zdaj`.
- Nov čas mora prekrivati starega, sicer `PREMIK`; izjema je edini odsek v prisotnosti, ki se sme premakniti kamorkoli.
- Seganje v drugo prisotnost je `PREKRIVANJE`. Stik (konec ene = začetek druge) je dovoljen.
- Urejanje odseka 'prazno' je `PRAZNO`. Sprememba v odmor počisti obe oznaki in predmet.
- Nov konec zapisu odstrani `nepotrjeno`, če ta potem traja manj kot 720 minut.
- Po popravku izgubi `nepotrjeno` tudi vsak drug odsek te prisotnosti, ki zanj nima več razloga: traja manj kot 240 minut in se konča manj kot 720 minut po prihodu. To pravilo velja še pri `razdeli`, `dodaj`, `izvzemi` in `odselOb`.
- Pri tekočem postavi `potrjeno` na `zdaj`, razen če zanj prav takrat čaka vprašanje.

**`premakniOdhod`** premakne konec zaprte prisotnosti; odseki, ki se začnejo ob novem odhodu ali po njem, izginejo, zadnjemu preostalemu pa se odstrani `nepotrjeno`, če traja manj kot 720 minut. Pri odprti `TEKOCI`, pred prihodom ali ob njem `VRSTNI_RED`.

**`razdeli`** naredi iz zapisa dva z enakimi lastnostmi; prvi obdrži id. Meja mora biti strogo znotraj zapisa; pri tekočem sme biti enaka `zdaj`. Oba dela obdržita `nepotrjeno`, če imata zanj še razlog. Če zapis teče in zanj prav takrat čaka vprašanje, velja za nepotrjenega prvi del, drugi pa teče brez oznake; enako pri `dodaj`, `odselOb` in `vmesOb`.

**`dodaj`** vstavi zapis `[od, do_)`. Novi zapis prevlada: sosede skrajša, zapis okoli sebe razreže na dva (prvi del obdrži id), prekrite odstrani. Če se ne dotika nobene prisotnosti, dobi svojo. Če se je dotika ali jo prekriva, jo podaljša; če se dotika dveh, ju združi. Deli zapisov, ki jih skrajša, obdržijo `nepotrjeno`, če imajo zanj še razlog.

**`izbrisi`** spremeni zapis v 'prazno' in združi sosednje prazne. Tekoči: `TEKOCI`. Že prazen: `PRAZNO`.

**`izvzemi`** izreže odsek 'prazno' iz prisotnosti: na začetku ali koncu jo skrajša, sredi nje jo razdeli na dve, edini odsek pa izgine skupaj z njo. Odsek druge vrste je `NI_ODSEKA`.

**`vprasanje`**: najprej tekoči odsek, ker še raste: `{ vrsta: 'tece', razlog: 'dotik', do: null, … }`, če je od kasnejšega izmed `potrjeno` in začetka odseka minilo vsaj 240 minut; `razlog: 'prihod'`, če je od prihoda minilo vsaj 720 minut in je `potrjeno` pred to mejo. Sicer zadnji odsek z `nepotrjeno` → `{ vrsta: 'koncan', razlog: null, … }`.

**`potrdi`** odstrani `nepotrjeno`, pri tekočem postavi `potrjeno` na `zdaj`.

**`odselOb`**: zapis se konča ob `minuta`, ki je hkrati odhod (`začetek < minuta ≤ konec` ali `zdaj`). To je odgovor, zato zapis izgubi `nepotrjeno`; če tudi potem traja 720 minut ali več, vprašanje ostane (najbrž napačen dan). Kar mu v isti prisotnosti sledi, postane nova prisotnost z lastnim prihodom; vodilni prazni odseki pri tem odpadejo.

**`vmesOb`**: zapis se konča ob `minuta` (omejitve kot pri `razdeli`), kar je odgovor kot pri `odselOb`. Od tam do njegovega starega konca velja `novo`. Pri tekočem postane `novo` tekoči in ne sme biti null (`TEKOCI`). Če bi tudi `novo` trajalo 720 minut ali več, čaka na odgovor še to.

**`caka`**: končan zapis čaka, dokler je `nepotrjeno`; tekoči, kadar je `vprasanje` odprto zanj.

**`primerjaj`** po id-jih primerja zapise (brez 'prazno'): `izbrisani` `[{ odsek, od, do }]` so tisti, ki so prej trajali vsaj 1 minuto in jih ni več; `spremenjeni` `[{ odsek, prejOd, prejDo, od, do }]` imajo drug čas; `novi` `[{ odsek, od, do }]`. Konec tekočega je `zdaj`.

### `js/povzetek.js`: pregledi

```js
danPrisotnosti(prisotnost)                 // 'YYYY-MM-DD'
prisotnostiDneva(prisotnosti, dan)
privzetiDan(prisotnosti, zdaj, pas)        // dan odprte ali danes končane zadnje prisotnosti, sicer današnji
povzetekDneva(prisotnosti, dan, zdaj)
  // { dan, prisotnost, delo, odmor, prazno, izredno, predam,            minute
  //   poDejavnosti: [{ dejavnost, minut, izredno, predam, zapisov, najdaljsi }],   padajoče po minutah
  //   prisotnosti: [{ id, pas, prihod, odhod, tece, minut, odseki: [{ ...odsek, od, do, minut, tece }] }] }
nadaljuj(prisotnosti, zdaj, najvec = 2)    // [{ dejavnost, izredno, predam, predmet }] zadnja različna opravila, najnovejše prvo
predlaganiPredmeti(prisotnosti, predmeti, iskano, izbran = '', najvec = 6)   // projekti in stroji za izbiro z dotikom
```

- Pri tekoči prisotnosti je konec `zdaj`, `odhod` je null, `tece` je true.
- `predlaganiPredmeti` vrne samo tiste, ki so v kakem zapisu, nazadnje uporabljene najprej, brez skritih in brez že izbranega (`izbran` je ime v polju, `iskano` vtipkano besedilo). Napačno vpisano ime zato izgine s seznama, ko ga popraviš v zapisu.
- `nadaljuj` gleda zapise vrste 'delo', ki so se končali v zadnjih 24 urah, in izpusti opravilo, enako tekočemu. Isto opravilo je ista dejavnost na istem projektu ali stroju; oznaki se vzameta iz njegovega zadnjega zapisa.

### `js/kopija.js`: varnostna kopija

```js
izdelajKopijo({ prisotnosti, dejavnosti, predmeti }, ms)   // niz JSON
preberiKopijo(besedilo)                                    // { prisotnosti, dejavnosti, predmeti, izdelana }
```

Oblika: `{ "aplikacija": "delovni-cas", "oblika": 1, "izdelana": "<ISO čas>", "prisotnosti": […], "dejavnosti": […], "predmeti": […] }`.
Napake: `KOPIJA_NEBERLJIVA` (ni JSON), `KOPIJA_TUJA` (ni naša), `KOPIJA_NOVEJSA` (oblika > 1), `KOPIJA_POKVARJENA` `{ razlog }` (krši pravila iz razdelka 3 ali se sklicuje na neobstoječo dejavnost ali predmet).

### `js/stanje.js`: vse spremembe na enem mestu

Stanje je `{ razlicica, sprememb, prisotnosti, dejavnosti, predmeti, kopija, razveljavi }`.

- `uveljavi(stanje, f, { zdaj, opis, dovoljeniIzbrisi })` je edina pot do spremembe zapisov. Novo stanje preveri (`preveri`), zavrne nepotrjen izbris (`POTRDI_IZBRIS { izbrisani, stanje }`) in shrani obratno spremembo za »Razveljavi«. `opis` je besedilo ali funkcija novega stanja, kadar mora povedati, kaj se je res zgodilo.
- `razveljavi` vrne stanje pred zadnjo spremembo; naslednji klic ga ponovi. Velja 60 minut.
- `uvozi`, `potrdiKopijo`, `opozoriloKopije`: kopija si zapomni števec `sprememb` ob pripravi, zato vemo, ali vsebuje vse. Opozorilo se pokaže po 7 dneh, in sicer samo, če so od takrat nove spremembe.
- `sPredmetom(predmeti, ime)` poišče projekt ali stroj po imenu (ne glede na velikost črk in presledke) ali ga doda.

### `js/vnos.js`: razlaga vtipkanih ur

```js
razresiObdobje({ od, do }, { stari, dan, znotraj, zdaj }, pas)   // { od, do } | { izbira: [minute], polje } | { napaka, polje }
razresiOdhod(besedilo, prisotnost, zdaj)                         // { minuta } | { izbira, polje } | { napaka, polje }
```

Uporabnik vpiše samo uro, datum določi aplikacija in ga pokaže. Najprej izbere datum, šele nato preveri, ali je ura že bila in ali ta dan sploh obstaja. V obratnem vrstnem redu bi ura, ki bo šele čez pet minut, tiho postala včerajšnja.

- Pri popravku je to datum, na katerem se zapis dotika starega (z okolico 3 ur), sicer isti datum kot prej.
- Pri dodajanju je to datum, na katerem se zapis dotika prihoda–odhoda izbranega dne, sicer izbrani datum. Če je takih datumov več ali če bi zapis na sosednjem datumu prihod–odhod podaljšal, mogoč pa je tudi na izbranem, aplikacija vpraša, kateri dan velja. Zgled: nočni izmeni 22–6 dodani zapis 6–7.
- Zapis čez polnoč sprejme samo, če je verjeten: do 16 ur. Šele če take razlage ni, sprejme pri popravku še toliko, kolikor je zapis trajal že prej, in 12 ur.
- Ura, ki je v noči premika dvakrat, zahteva izbiro; ure, ki je ni, ne sprejme. Polje, ki ga nisi spremenil, ne more biti napačno.

### `js/besedila.js`: besedila, skupna več zaslonom

Imena, obdobja, števne oblike, razlage napak in `posledice(stanje, potem, zdaj, pas, brezId)`, ki pred shranitvijo našteje vse zapise, ki jih popravek skrajša, podaljša, razdeli ali izbriše, in čas, ki na novo ostane nezabeležen. `katera(moznosti, pas)` sestavi vprašanje in napise gumbov, kadar vpisana ura ni enolična.

### `js/shramba.js`: IndexedDB

- Ena baza `delovni-cas`, shrambi `prisotnosti` (po ena vrstica na prihod–odhod) in `ostalo` (vse drugo pod ključem `stanje`).
- Vsak ukaz je ena transakcija: prebere zadnje stanje, izvede čisto funkcijo, zapiše samo razlike. Dve odprti okni si zato ne prepišeta podatkov.
- Ukazi se izvajajo po vrsti. `poVrsti(opravilo)` počaka, da so shranjeni vsi prejšnji, zato opravilo vidi stanje po zadnjem dotiku.
- Ob napaki ostane prejšnje stanje, uporabnik pa dobi razlago.
- Če podatkov ob zagonu ni mogoče prebrati, aplikacija vse, kar je v bazi, ponudi kot datoteko (`resiPodatke`). Ta je urejena po času in ima obliko varnostne kopije, zato jo po ročnem popravku sprejme »Obnovi iz kopije«.

## 5. Vmesnik

- `aplikacija.js` zažene zaslone in da vsem isti predmet `app`: `stanje`, `zdaj()`, `pas()`, `spremeni(f, opis, dovoljeniIzbrisi)`, `izvedi(f)`, `poVrsti(opravilo)`, `razveljavi()`, `pokazi(zavihek)`.
- `app.spremeni` ob `POTRDI_IZBRIS` našteje zapise, vpraša in šele nato ponovi z dovoljenjem. Zasloni tega ne preverjajo sami.
- Vsak dotik na zaslonu »Zdaj« gre skozi `poVrsti`. »Izredno« takoj po dotiku ploščice zato velja za novi zapis, ne za prejšnjega.
- Trajanje se vedno izračuna iz shranjenega začetka. Minutni časovnik samo osveži prikaz.
- `gradniki.js`: `narisi(element, model, zgradi)` vsebino zamenja samo, če se je model spremenil, da osvežitev ne prekine dotika.
- Ploščice so v vseh stanjih na istem mestu; zaslon nad njimi ima stalno višino, vse skupaj pa je na uporabnikovem telefonu vidno brez pomikanja. Pod njimi je zato največ eno obvestilo: nova različica ima prednost pred kopijo.
- Okno zapisa odpre `odpriZapis`: dokler zapis čaka na odgovor, je to vprašanje, sicer obrazec.
- Zaslon »Dan« po shranitvi obrazca pokaže dan, h kateremu zapis spada. Po drugih spremembah ostane na prikazanem dnevu; če te vse prikazane zapise prestavijo na drug dan, gre z njimi. »Razveljavi« ponudi v vrstici na dnu, dokler ne zapustiš zavihka.
- Zelena je načrtovano, oranžna izredno delo. Odmor je tanka črta in nezabeleženo šrafura, da razlika ni odvisna samo od barve.
- Gesta nazaj zapre okno (enako kot Prekliči; obrazec z že vnesenimi popravki prej vpraša), nato pelje na »Zdaj«, nato iz aplikacije.

## 6. Objava in delovanje brez interneta

- GitHub Pages objavi datoteke, kakršne so v repozitoriju. Podatki uporabnika so vezani na naslov strani; če se naslov spremeni, jih je treba prenesti z varnostno kopijo.
- `sw.js` ob prvem obisku shrani vse datoteke v telefon. Seznam z zgoščenkami vpiše `npm run pripravi`; če ga kdo pozabi zagnati, pade test.
- Nova različica se namesti samo v celoti. Če gostovanje še vrača katero od starih datotek, počaka. Prevzame jo dotik »Posodobi« ali naslednji zagon.
- `id` v `manifest.webmanifest` in ime baze se ne smeta nikoli spremeniti.

## 7. Preizkusi

```
npm test            računanje časa in pravila, samo Node
npm run brskalnik   vmesnik v Chromiumu pri velikosti uporabnikovega telefona; potrebuje Playwright
npm run pripravi    po vsaki spremembi objavljenih datotek
```

- `testi/posebni-primeri.test.js` je nastal neodvisno: avtor je poznal samo ta dokument, ne pa kode.
- `testi/nakljucno.test.js` naključna zaporedja dotikov in popravkov izvede v kodi in v preprostem modelu (trak minut) ter ju primerja minuto za minuto. Zaporedja so vsakič enaka; ob neskladju izpiše vse korake. Kdor spremeni pravilo iz razdelka 4, ga mora spremeniti tudi v modelu.
- Nov preizkus najprej zaženi brez popravka: če ne pade, ne preverja ničesar.

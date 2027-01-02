# Delovni čas

Osebna aplikacija za telefon: za kaj gre delovni čas in koliko ga vzame izredno delo.

- Dotik dejavnosti konča prejšnji zapis in začne novega. Prvi dotik je prihod, »Konec dela« odhod.
- Deluje brez interneta. Brez prijave, strežnika in analitike.
- Zapisi ostanejo v telefonu. V tem repozitoriju je samo koda; vanj nikoli ne dodajaj varnostnih kopij ali izvozov.

Narejeni so beleženje, popravki, dnevni pregled in varnostna kopija. Sledijo tedenski in mesečni pregled, urejanje dejavnosti in izvoz CSV.

## Podatki

Zapisi so vezani na naslov, s katerega je aplikacija nameščena. Izbriše jih brisanje podatkov brskalnika, na iPhonu odstranitev aplikacije. Zato ima aplikacija varnostno kopijo, eno datoteko, ki jo shraniš zunaj telefona in iz katere obnoviš vse. Kopija ni šifrirana.

## Razvoj

Potrebuješ samo Node 22 ali novejši; aplikacija nima knjižnic in se ne gradi.

```
npm run zazeni      aplikacija na http://localhost:8080/delovni-cas/
npm test            računanje časa in pravila
npm run brskalnik   vmesnik v Chromiumu pri velikosti telefona (potrebuje Playwright)
npm run pripravi    po vsaki spremembi aplikacije; vpiše seznam datotek v sw.js
```

Pravila, podatkovni model in razlogi za odločitve so v [docs/zasnova.md](docs/zasnova.md).

## Objava

GitHub Pages: Settings → Pages → Deploy from a branch → `main`, `/ (root)`. Objavljene datoteke so kar izvorna koda. Nova različica se v telefon prenese v ozadju in počaka na dotik »Posodobi« ali naslednji zagon.

Pisava Tinos je objavljena pod licenco [SIL OFL 1.1](pisave/OFL.txt).

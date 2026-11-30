# Schoolzaken: een eigen Magister-app voor Android

Een kleine, snelle app voor je **rooster**, **huiswerk**, **cijfers** en **afwezigheid** uit Magister.

- **Rooster** met weekbalk: tik op een dag of swipe naar een andere dag/week, uitval en wijzigingen gemarkeerd, tik op een les voor het huiswerk
- **Huiswerk** en toetsen voor de komende 3 weken
- **Cijfers**: je laatste cijfers en een cijferoverzicht als tabel (per PTA/periode, in landschap op volledig scherm)
- **Cijfercalculator** per vak: wat moet je halen voor een bepaald gemiddelde, en een grafiek waarover je sleept om te zien wat elk cijfer met je gemiddelde doet
- **Afwezigheid**: te laat, ziek, absent, geoorloofd of niet
- **Examen** (vmbo, havo, vwo): aftellen naar je eerste examen, het examenrooster van 2027 voor je eigen vakken, een slaag-zakcheck met je SE-cijfers uit Magister, en per vak wat je op je CE moet halen, oefenexamens en de syllabus
- **Meldingen** als een les vervalt of verandert, of als er een nieuw cijfer is (zelf aan te zetten, cijfer in de melding tonen is optioneel)
- **Widget** voor je startscherm met de lessen van vandaag (of de volgende schooldag), tik erop om de app te openen
- **Werkt ook als Magister plat ligt**: je rooster (deze en volgende week), cijfers en afwezigheid blijven zichtbaar
- **Instellingen**: app-versie, een updateknop die de nieuwe versie in de app downloadt en installeert, en logs (zonder cijfers of namen) om problemen te melden
De app is alleen-lezen: hij verandert nooit iets in Magister.

## Waarom je hier wél kunt inloggen

De meeste Magister-wrappers vragen in hun eigen scherm om je gebruikersnaam en wachtwoord.
Daarna moet je maar hopen dat de maker er niets mee doet. Deze app werkt anders:

1. Je tikt op **Inloggen via Magister**.
2. De **echte** inlogpagina `accounts.magister.net` opent in Chrome (een *Custom Tab*, dus je
   eigen browser). Daar zie je gewoon het slotje en de echte URL. De app kan niet meekijken en
   niet meetypen.
3. Je logt in zoals altijd, ook met schoolaccount of tweestapsverificatie.
4. Magister stuurt een eenmalige code terug naar de app. De app ruilt die code om voor een token.
   Dat is standaard OAuth 2.0 met PKCE.

**Wat er op je telefoon wordt bewaard:** de refresh token en je schoolnaam, in
`expo-secure-store`. Dat is versleuteld met de Android Keystore en staat niet in je
Google-backup. Daarnaast een kopie van je rooster (deze en volgende week), cijfers en
afwezigheid in de afgeschermde opslag van de app, zodat de app ook werkt als Magister plat
ligt. Andere apps kunnen daar niet bij, er wordt geen backup van gemaakt en bij uitloggen
wordt alles gewist ([`src/cache.ts`](src/cache.ts)). Je examenvakken en de CE-cijfers die je zelf
invult staan ook in `expo-secure-store` en worden bij uitloggen gewist.

**Meldingen zonder server:** als je meldingen aanzet, laat Android de app ongeveer elk kwartier
zelf bij Magister kijken ([`src/meldingen.ts`](src/meldingen.ts)). Om te weten wat nieuw is,
onthoudt de app alleen de ID's van lessen en cijferkolommen die al gemeld zijn, geen cijfers.

**Permissies:** `INTERNET`, en voor de meldingen `POST_NOTIFICATIONS`, `VIBRATE`,
`RECEIVE_BOOT_COMPLETED` (de controle na een herstart weer inplannen), `WAKE_LOCK`,
`ACCESS_NETWORK_STATE` en `FOREGROUND_SERVICE` (de achtergrondcontrole), en `REQUEST_INSTALL_PACKAGES` (zodat
de updateknop de nieuwe versie kan installeren; Android vraagt je daar zelf eerst toestemming voor). Geen opslag, geen
locatie, geen contacten.

**Wat er níét is:** een server. Alle verkeer gaat rechtstreeks van je telefoon naar
`accounts.magister.net` en `<jouwschool>.magister.net`. Er is geen analytics en er zijn geen
trackers.

Wil je het controleren? Alle inlogcode staat in [`src/auth.ts`](src/auth.ts) (~200 regels) en
alle API-aanroepen in [`src/api.ts`](src/api.ts). Zoek op `fetch(`: elke URL waar de app
naartoe praat staat daar.

## Installeren

**[⬇️ Download de nieuwste Schoolzaken.apk](https://github.com/deany1014/schoolzaken/releases/latest/download/Schoolzaken.apk)**

1. Open de link hierboven op je Android-telefoon.
2. Open het gedownloade bestand en sta *installeren uit onbekende bronnen* toe.
3. Krijg je een melding van Google Play Protect? Kies "Toch installeren" of "Niet sturen". De app
   staat niet in de Play Store, daarom kent Google hem niet.
4. Open **Schoolzaken**, vul je schoolnaam in (het deel vóór `.magister.net`) en log in.

Updates: ga naar **Instellingen** en tik op **Updaten naar …** als er een nieuwe versie is. De app downloadt de
nieuwe APK en Android vraagt of je wilt updaten. De eerste keer moet je Schoolzaken toestaan apps te installeren.
Je blijft ingelogd. (Vanaf versie 1.6.0; heb je een oudere versie, installeer de nieuwe APK dan nog één keer via de link hierboven.)

### Zelf bouwen
```powershell
npm install
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
npx expo prebuild --platform android
cd android; .\gradlew assembleRelease
```

> Expo Go werkt hier niet: de app heeft een eigen URL-scheme (`m6loapp://`) en een eigen klein
> native module (`modules/insets`) nodig.

### Nieuwe versie uitbrengen
```powershell
git tag v1.1.0; git push origin v1.1.0
```
GitHub Actions bouwt dan de APK, ondertekent hem met de vaste sleutel en zet hem bij
[Releases](https://github.com/deany1014/schoolzaken/releases). De geheimen `KEYSTORE_BASE64`,
`KEYSTORE_PASSWORD` en `KEY_ALIAS` staan in de repo-instellingen.

## Bekende eigenaardigheden

- **"Openen met…"-keuze na het inloggen**: staat de officiële Magister-app ook op je telefoon?
  Dan luisteren beide apps naar `m6loapp://`. Kies dan **Schoolzaken** (en eventueel "Altijd").
- **Onofficieel**: Magister heeft geen openbare API. De app gebruikt dezelfde login en API als
  de officiële app en elke andere wrapper. Verandert Magister iets, dan kan de app (tijdelijk)
  stuk gaan.

## Technisch

- Expo SDK 58 / React Native 0.88, TypeScript
- Login: `accounts.magister.net/connect/authorize`, `response_type=code id_token`, PKCE S256,
  scopes `openid profile offline_access magister.mobile magister.ecs`
- API: `GET /api/account`, `GET /api/personen/{id}/afspraken?van=&tot=`,
  `GET /api/personen/{id}/cijfers/laatste?top=50`, `GET /api/personen/{id}/aanmeldingen`,
  `GET /api/personen/{id}/aanmeldingen/{aid}/cijfers/cijferoverzichtvooraanmelding`,
  `GET /api/personen/{id}/aanmeldingen/{aid}/cijfers/extracijferkolominfo/{kolomId}` (weging),
  `GET /api/personen/{id}/absenties?van=&tot=`
- Updatecheck: alleen `api.github.com/repos/deany1014/schoolzaken/releases/latest` (versienummer); de updateknop
  downloadt `github.com/deany1014/schoolzaken/releases/latest/download/Schoolzaken.apk`

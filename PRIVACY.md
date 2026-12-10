# Privacyverklaring Schoolzaken

*Laatst bijgewerkt: 10 december 2026* · [English version below](#privacy-policy-schoolzaken)

Schoolzaken is een onofficiële Android-app waarmee je je eigen Magister-gegevens bekijkt: rooster, huiswerk, cijfers, afwezigheid en een examencalculator. De app is gemaakt door een particuliere ontwikkelaar en heeft niets te maken met Magister, Iddink of je school.

**Het korte verhaal:** de app heeft geen eigen server en geen account, en bevat geen reclame, analytics of trackers. Je gegevens gaan rechtstreeks van Magister naar je telefoon en blijven daar. De ontwikkelaar kan je cijfers, rooster of andere gegevens nooit zien.

## 1. Welke gegevens de app gebruikt

| Gegeven | Waar het vandaan komt | Waar het blijft |
|---|---|---|
| Inlogtoken van Magister | Magister, nadat je inlogt | Versleuteld op je telefoon (Android Keystore) |
| Schooladres (bijv. `jouwschool.magister.net`) | Jij vult het in | Op je telefoon |
| Naam, rooster, huiswerk, cijfers, afwezigheid | Magister | Een kopie in de afgeschermde opslag van de app op je telefoon |
| Eigen afspraken die jij inplant | Jij | In Magister (zoals wanneer je ze in de Magister-app zelf maakt) |
| Instellingen (thema, taal, meldingen, examenvakken) | Jij | Op je telefoon |
| Huiswerktekst die je laat vertalen | Magister | Wordt naar Google Translate gestuurd, alleen als je op *Vertaal* tikt |

Je **wachtwoord** ziet de app nooit. Je logt in op de echte inlogpagina van Magister (`accounts.magister.net`), en de app krijgt daarna alleen een inlogtoken.

De app verzamelt **geen** locatie, contacten, foto's, advertentie-ID, apparaat-ID of gebruiksstatistieken. Er zit geen crashrapportage in, en de uitgebrachte versie houdt geen logbestanden bij.

## 2. Met wie de app verbinding maakt

De app maakt alleen verbinding met deze diensten, telkens rechtstreeks vanaf je telefoon:

- **Magister** (`accounts.magister.net` en het Magister-adres van je school): om in te loggen, je gegevens op te halen en eigen afspraken toe te voegen of te verwijderen als jij dat doet. Verder kan de app in Magister alleen lezen. Voor die gegevens gelden de privacyregels van je school en van Magister/Iddink.
- **Google Cloud Translation** (`translation.googleapis.com`): de vertaalknop staat standaard uit. Zet je hem aan in Instellingen, dan gaat er alleen iets naar Google als je op *Vertaal* tikt. Dan gaat de tekst van dat ene lesonderdeel naar Google, samen met de gekozen doeltaal. Je naam, je school en je inloggegevens gaan niet mee. Google ziet wel, zoals elke server, het IP-adres van je verbinding.
- **GitHub** (`api.github.com` en `github.com`): bij het opstarten vraagt de app het nummer van de nieuwste versie op. Tik je op *Nu installeren*, dan downloadt de app de nieuwe versie van GitHub en opent Android het installatiescherm; Android installeert hem alleen als hij met dezelfde sleutel is ondertekend als de app die je hebt. Daarbij worden geen gegevens over jou verstuurd; GitHub ziet alleen het IP-adres van je verbinding.

Links naar bijvoorbeeld examenblad.nl openen in je eigen browser. Voor die sites gelden hun eigen privacyregels.

De ontwikkelaar verkoopt geen gegevens en deelt ze met niemand. Er is ook niets om te delen: de gegevens komen nooit bij de ontwikkelaar terecht.

## 3. Waarvoor de gegevens gebruikt worden

Alleen om de app te laten werken:

- je rooster, huiswerk, cijfers en afwezigheid tonen, ook in de widget en als Magister even niet bereikbaar is;
- meldingen geven bij nieuwe cijfers of roosterwijzigingen als je die aanzet. De app controleert dat op de achtergrond op je telefoon zelf; er komt geen pushserver aan te pas;
- je examenuitslag berekenen;
- huiswerk vertalen als jij daarom vraagt.

## 4. Grondslag

De ontwikkelaar verwerkt zelf geen persoonsgegevens van je: alles gebeurt op je eigen telefoon. Alleen de vertaalfunctie stuurt tekst naar Google, via een sleutel van de ontwikkelaar. Dat gebeurt alleen als jij erom vraagt (toestemming, art. 6 lid 1 sub a AVG) en is nodig om de functie te leveren.

## 5. Hoe lang gegevens bewaard blijven

- Gegevens op je telefoon blijven staan tot je **uitlogt**. Bij uitloggen worden het inlogtoken, de kopie van je gegevens, je examenvakken en het meldingsoverzicht gewist, en gaan de meldingen uit. Thema, taal en vertaaltaal blijven bewaard.
- Als je de app **verwijdert**, wist Android alles.
- De app slaat vertalingen alleen op in het geheugen, zolang de app open is, zodat je niet twee keer voor hetzelfde hoeft te wachten.
- Hoe lang Google of GitHub verzoeken in hun eigen logs bewaren, bepalen zij.

## 6. Beveiliging

- Het inlogtoken staat versleuteld in de Android Keystore.
- Alle verbindingen gaan via HTTPS. Voor Magister en Google Translate controleert de app bovendien het certificaat (certificate pinning), zodat iemand op je netwerk niet kan meekijken.
- De vertaalsleutel werkt alleen in de officiële app, en Google houdt een daglimiet bij.
- Geen enkel systeem is 100% veilig. Gebruik een schermvergrendeling op je telefoon, want wie je ontgrendelde telefoon heeft, kan de app openen.

## 7. Kinderen

De app is bedoeld voor middelbare scholieren, dus ook voor jongeren onder de 16. De app verzamelt zelf niets en stuurt niets naar de ontwikkelaar. De vertaalfunctie gebruik je alleen als je er zelf op tikt.

## 8. Je rechten

Onder de AVG heb je recht op inzage, correctie, verwijdering, beperking en overdracht van je gegevens, en mag je bezwaar maken.

- De **app-gegevens** op je telefoon wis je zelf door uit te loggen of de app te verwijderen.
- Voor je **Magister-gegevens** (cijfers, rooster, enz.) is je school verantwoordelijk. Neem daarvoor contact op met je school.
- Vragen over deze app stel je via de contactgegevens hieronder.

Ben je het ergens niet mee eens, dan kun je een klacht indienen bij de [Autoriteit Persoonsgegevens](https://autoriteitpersoonsgegevens.nl).

## 9. Wijzigingen

Als de app iets anders met gegevens gaat doen, wordt deze verklaring eerst bijgewerkt. De datum bovenaan laat zien wanneer dat voor het laatst is gebeurd. Belangrijke wijzigingen worden ook in de release-notities van de update genoemd.

## 10. Contact

Vragen of verzoeken over privacy: open een issue op [github.com/deany1014/schoolzaken](https://github.com/deany1014/schoolzaken/issues). Je krijgt binnen 30 dagen antwoord.

Op deze verklaring is Nederlands recht van toepassing.

---

# Privacy Policy Schoolzaken

*Last updated: 10 December 2026*

Schoolzaken is an unofficial Android app for viewing your own Magister data: schedule, homework, grades, absences and an exam calculator. It is made by a private developer and is not affiliated with Magister, Iddink or your school.

**In short:** the app has no server of its own, no account, no ads, no analytics and no trackers. Your data goes straight from Magister to your phone and stays there. The developer can never see your grades, schedule or any other data.

## 1. Data the app uses

| Data | Comes from | Stays |
|---|---|---|
| Magister login token | Magister, after you log in | Encrypted on your phone (Android Keystore) |
| School address (e.g. `yourschool.magister.net`) | You | On your phone |
| Name, schedule, homework, grades, absences | Magister | A copy in the app's private storage on your phone |
| Your own appointments | You | In Magister (as if made in the Magister app) |
| Settings (theme, language, notifications, exam subjects) | You | On your phone |
| Homework text you translate | Magister | Sent to Google Translate, only when you tap *Translate* |

The app never sees your **password**. You log in on Magister's real login page (`accounts.magister.net`), and the app only receives a login token.

The app does **not** collect location, contacts, photos, advertising ID, device ID or usage statistics. It has no crash reporting, and the released version keeps no logs.

## 2. Who the app talks to

The app only connects to these services, always directly from your phone:

- **Magister** (`accounts.magister.net` and your school's Magister address): to log in, fetch your data, and add or delete your own appointments when you do so. Otherwise the app can only read from Magister. Your school's and Magister/Iddink's privacy terms apply to that data.
- **Google Cloud Translation** (`translation.googleapis.com`): the translate button is off by default. If you switch it on in Settings, something only goes to Google when you tap *Translate*. The text of that one lesson item goes to Google, together with the target language. Your name, school and login details are not sent. Like any server, Google does see the IP address of your connection.
- **GitHub** (`api.github.com` and `github.com`): at start-up the app asks for the newest version number. When you tap *Install now*, the app downloads the new version from GitHub and Android opens its installer; Android only installs it when it is signed with the same key as the app you have. No data about you is sent; GitHub only sees the IP address of your connection.

Links to sites such as examenblad.nl open in your own browser, under those sites' own privacy terms.

The developer does not sell or share any data. There is nothing to share: the data never reaches the developer.

## 3. What the data is used for

Only to make the app work:

- showing your schedule, homework, grades and absences, also in the widget and when Magister is unreachable;
- notifications about new grades or schedule changes, if you turn them on. The phone itself checks for these in the background; no push server is involved;
- calculating your exam result;
- translating homework when you ask for it.

## 4. Legal basis

The developer does not process any of your personal data: everything happens on your own phone. Only the translate feature sends text to Google, through the developer's key. That happens only when you ask for it (consent, Art. 6(1)(a) GDPR) and is needed to provide the feature.

## 5. Retention

- Data on your phone stays until you **log out**. Logging out wipes the login token, the copy of your data, your exam subjects and the notification summary, and turns notifications off. Theme, language and translation language are kept.
- **Uninstalling** the app makes Android delete everything.
- The app keeps translations only in memory while it is open, so you don't wait twice for the same text.
- How long Google or GitHub keep requests in their own logs is up to them.

## 6. Security

- The login token is stored encrypted in the Android Keystore.
- All connections use HTTPS. For Magister and Google Translate the app also checks the certificate (certificate pinning), so nobody on your network can listen in.
- The translation key only works in the official app, and Google enforces a daily limit.
- No system is 100% secure. Use a screen lock on your phone, because anyone with your unlocked phone can open the app.

## 7. Children

The app is meant for secondary school students, including people under 16. The app itself collects nothing and sends nothing to the developer. You only use the translate feature when you tap it yourself.

## 8. Your rights

Under the GDPR you have the right to access, correct, delete, restrict and port your data, and to object.

- You can wipe the **app data** on your phone yourself by logging out or uninstalling the app.
- Your school is responsible for your **Magister data** (grades, schedule, etc.). Contact your school about that.
- Questions about this app go to the contact details below.

You can also file a complaint with the Dutch Data Protection Authority, the [Autoriteit Persoonsgegevens](https://autoriteitpersoonsgegevens.nl).

## 9. Changes

If the app starts doing anything different with data, this policy is updated first. The date at the top shows when it last changed. Important changes are also mentioned in the release notes of the update.

## 10. Contact

Privacy questions or requests: open an issue at [github.com/deany1014/schoolzaken](https://github.com/deany1014/schoolzaken/issues). You will get an answer within 30 days.

Dutch law applies to this policy.

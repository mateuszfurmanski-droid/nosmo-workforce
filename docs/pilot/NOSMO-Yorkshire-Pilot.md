# NOSMO Worker i Agency — pilotaż w Yorkshire

## Kandydat Android

| Aplikacja | Pakiet | Kandydat | Wersja dostępna testerom wewnętrznym Google Play 8 grudnia 2026 |
| --- | --- | --- | --- |
| NOSMO Work | `tech.nosmo.work` | 1.0218 (10218), API 36 | 1.0217 (10217) |
| NOSMO Agency | `tech.nosmo.agency` | 1.0051 (10051), API 36 | 1.0049 (10049) |

CI porównuje kody z metadanych APK z powyższym stanem Google Play zapisanym w `.github/scripts/check-android-apks.py`. Przed przygotowaniem podpisanych AAB sprawdź najnowsze kody we wszystkich ścieżkach każdego pakietu i zaktualizuj wartości w dokumentacji oraz weryfikatorze.

[Draft PR #34](https://github.com/mateuszfurmanski-droid/nosmo-workforce/pull/34) jest wspólną gałęzią testów. [PR #25](https://github.com/mateuszfurmanski-droid/nosmo-workforce/pull/25) pozostaje punktem odniesienia dla Folda. Kandydat obejmuje PR #26–33. PR #18 pozostaje otwarty i ma konflikt z główną gałęzią. W Nexus MVP PR #192 i #193 dotyczą odbioru szkiców z Workera. SOS ma osobne repozytorium i pakiet.

Debug APK obu aplikacji zawierają skompilowany interfejs. Domyślnie uruchamiają tryb lokalny z wyłączonym dostępem do API pilotażowego. Test osobnego wdrożenia backendów, natywne logowanie i podpisanie AAB są warunkami uruchomienia testów zewnętrznych. Nie przekazuj testującym debug APK jako aktualizacji instalacji z Play. Skorzystaj z emulatora lub osobnego urządzenia/profilu testowego, aby uniknąć konfliktu różnych certyfikatów podpisu.

### Instalacja wewnętrzna

Do próby służy **NOSMO Worker QA Fold** z pakietem `tech.nosmo.work.qa.fold`. Instaluje się obok Workera z Play i poprzedniej paczki QA. W **Scan document** zrób zdjęcie testowe, przytnij je albo obróć i zapisz. Otwórz **Work Camera** z paska, **Easy Work Mode** i **Apps**, a następnie sprawdź zdjęcie z poziomicą oraz dyktowanie do pola **Notes**. Aparat i dyktowanie potrzebują odpowiednio dostępu do kamery i mikrofonu. Na rozłożonym i złożonym ekranie sprawdź ponowne otwarcie zapisu w trybie samolotowym.

Na czystej instalacji Worker zaczyna od pustego profilu i pustej listy zapisanych ofert. Wprowadź fikcyjne dane z poniższego scenariusza. Na potrzeby demonstracji użyj osobnego profilu Android lub emulatora, bo aktualizacja zachowuje dane zapisane lokalnie.

Krok **Verify offline launch and Worker camera on Android API 36** sprawdza instalację, ekrany startowe oraz anulowanie, zrobienie i zapis zdjęcia Work Camera w trybie samolotowym. Test fizycznego Folda obejmuje aparat, import z galerii, ponowne otwarcie zdjęcia i zmianę rozłożenia telefonu.

1. W GitHub Actions otwórz zieloną kompilację dla testowanego SHA. Pobierz oddzielne archiwa `nosmo-work-debug-apk-<SHA>` i `nosmo-agency-debug-apk-<SHA>` i wypakuj APK.
2. Zainstaluj oba APK w środowisku testowym. W ustawieniach systemowych sprawdź etykiety, ikony i wersje oraz uruchom każdą aplikację w trybie samolotowym.
3. Na Foldzie sprawdź aparat, anulowanie aparatu, wybór obrazu z galerii, powrót do aplikacji i zmianę rozłożenia telefonu z otwartym wyborem pliku. Użyj fikcyjnego obiektu, zapisz zdjęcie lokalnie i sprawdź, czy wraca po wymuszonym zamknięciu.
4. Osobno przetestuj odmowę GPS i przyznanie przybliżonej lokalizacji na ekranie zdjęcia. Sprawdź zoom dwoma palcami, przewijanie, Before/After, adnotację i eksport. W Agency sprawdź ekran startowy, nawigację i wybór pliku na obu ekranach Folda.

### Logowanie Agency na stagingu

Kompilacja Agency z `-PnosmoAgencyWebHost=<host-staging>` pokazuje przycisk **Open Agency pilot in browser**. Otwiera HTTPS `/api/pilot` w przeglądarce systemowej. Po zalogowaniu wybierz **Open Agency workspace** w tej samej przeglądarce. Wróć na `/api/pilot` i wybierz **Sign out** przed zmianą konta. Wylogowanie zamyka sesję serwera i prosi przeglądarkę o usunięcie danych zapisanych lokalnie dla tego hosta. Użyj osobnego hosta staging z wdrożeniem z tego samego SHA, zarejestruj `/api/callback` i adres `/api/pilot` jako powrót po wylogowaniu u dostawcy OIDC.

Obszar roboczy w WebView Agency pozostaje lokalny. Pakiet debug budowany w CI bez hosta sprawdza start offline. Przepływ w przeglądarce, wylogowanie i zmiana konta wymagają próby na stagingu z fikcyjnymi danymi przed przekazaniem instalatora testującym.

### Przygotowanie ścieżki zamkniętej Google Play

- Worker wymaga uzupełnienia Privacy policy, Sign-in details, Content ratings, Target audience and content, Data safety i Health apps. Agency wymaga Data safety, Sign-in details oraz Target audience and content. Odpowiedzi muszą odpowiadać rzeczywistemu zakresowi danych i dostępowi w podpisanym wydaniu.
- Sprawdź kod wersji i certyfikat upload przed podpisaniem. Nowy klucz przesyłania Agency obowiązuje od 8 grudnia 2026 o 06:55 UTC. Podpisz każde AAB właściwym kluczem dla odpowiadającego mu pakietu. Google Play wymaga [API 36 dla nowych aktualizacji](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en-GB_ALL).
- Po zielonym teście staging, weryfikacji podpisu i akceptacji uzupełnionych deklaracji utwórz zamkniętą ścieżkę UK, dodaj zaakceptowaną listę testerów i prześlij właściwy AAB dla każdej aplikacji. Udostępnij osobny link zapisu dla Worker i Agency. Tester otwiera link na tym samym koncie Google, którego adres widnieje na zatwierdzonej liście, i zgłasza wersję zainstalowanej aplikacji. [Instrukcja ścieżek testowych Google Play](https://support.google.com/googleplay/android-developer/answer/9845334?hl=en-GB)

## 30 dni pilotażu

CI sprawdza zaproszenie, zgodę, dostępność, cofnięcie zgody i import rejestru przez lokalne API Worker i Agency na osobnej bazie PostgreSQL. Używa dwóch fikcyjnych agencji i dwóch pracowników. Agency przechodzi callback OIDC, wymianę kodu z PKCE, zapis sesji i wylogowanie z lokalnym dostawcą testowym. Worker używa fikcyjnych danych tożsamości w nagłówkach bramy. Logowanie u właściwych dostawców i na urządzeniu wymaga osobnej próby na stagingu.

Próba odtworzenia w CI używa `pg_dump` i `pg_restore` na osobnej, pustej bazie PostgreSQL. Po odtworzeniu oba serwery startują ponownie, a test przez HTTP sprawdza dostępność Worker, importowany rejestr Agency, przypisania i izolację po cofnięciu zgody. Ponowna zgoda przywraca widok tego samego przypisania. Po odtworzeniu rekruterzy ponownie logują się przez testowego dostawcę OIDC. Odtworzenie środowiska staging i logowanie u dostawców mają osobne pozycje na checkliście.

Dopasowanie w Agency wymaga sprawdzenia przy niepotwierdzonych datach lub lokalizacji. Niedostępność i data dostępności późniejsza od rozpoczęcia zlecenia dają status BLOCKED. Scenariusz CI sprawdza powody wyświetlane przy próbie przypisania oraz zapis przypisania kandydata READY w jego agencji.

Cofnięcie zgody ukrywa aplikacje, przypisania i zdarzenia powiązane z profilem Worker w danej agencji. Rekordy zostają w bazie, a nowe zaproszenie i ponowna zgoda przywracają widok tych samych rekordów. Własny rejestr agencji pozostaje dostępny, a dostęp innych agencji nadal wynika z ich osobnych zgód.

Zacznij od dwóch niezależnych agencji budowlanych i maksymalnie jednego uczestnika rezerwowego. Proponowany zakres to 1–2 rekruterów na agencję, 4–6 testerów po stronie Worker i jeden rodzaj zlecenia terminowego. Pierwsze przejście wykorzystuje tylko fikcyjne profile, certyfikaty i CV. Nowe zaproszenia przechowują token we fragmencie linku, a Worker usuwa go z paska adresu przed sprawdzeniem zaproszenia. Kontakt z firmami nastąpi po akceptacji Mateusza.

| Dni | Cel | Dowód |
| --- | --- | --- |
| 1–3 | Instalacja, logowanie dwoma osobnymi agencjami i dwoma pracownikami | Właściwy pakiet, sesja, wersja i uprawnienia dla każdej roli |
| 4–10 | Zaproszenie, zgoda, profil, dostępność i cofnięcie zgody | Zmiana statusu pojawia się tylko w uprawnionej agencji. Stare zaproszenie nie daje ponownego dostępu |
| 11–17 | Import z arkusza, zlecenie, dopasowanie, aplikacja, kontakt i przypisanie | Przegląd pól i duplikatów, historia etapów oraz wskazanie brakujących kwalifikacji |
| 18–24 | Zdjęcia i szkice offline, wznowienie, eksport oraz próba odtworzenia | Dane pozostają dostępne po ponownym otwarciu, bez duplikatów po synchronizacji. Odtworzenie na osobnej bazie udokumentowane |
| 25–30 | Powtórzenie najważniejszych ścieżek i rozmowy podsumowujące | Zero otwartych błędów blokujących instalację, logowanie albo izolację. Wyniki potwierdzone przez dwie agencje |

### Scenariusz demonstracji

1. Rekruter z fikcyjnej firmy **Yorkshire Joinery Test Ltd** tworzy zapotrzebowanie na dwóch stolarzy w Leeds i zaprasza testowego pracownika. Druga fikcyjna firma **Aire Valley Fitout Test Ltd** ma osobne konto i osobny wakat w Bradford.
2. Pracownik otwiera zaproszenie, wpisuje imię i nazwisko, fach i obszar pracy, a następnie wybiera **Ready on date**. Sprawdza podgląd danych i dopiero wtedy łączy konto z agencją. Rekruter sprawdza fach, obszar i datę dostępności. Zmiana samej dostępności zachowuje dane profilu. Druga firma otrzymuje dostęp po osobnej zgodzie.
3. Pracownik aplikuje, rekruter przesuwa aplikację przez etapy i zapisuje kontakt testowy. Pracownik cofa zgodę dla jednej firmy. Sprawdź dostęp z obu kont oraz ważność nowego zaproszenia.
4. W **Work Camera** pracownik fotografuje drzwi **D-01** na budowie **Demo Site 01**, wybiera **Defect / snag** i zapisuje zdjęcie. Po ponownym otwarciu aplikacji w trybie samolotowym wybiera **Export D-01 snag to Nexus** i zapisuje plik JSON. W **Nexus → Integrations → Worker field records** otwiera kartę **Door D-01** i importuje plik. Przypisanie, zgłoszenie wykonania i decyzja kierownika demonstracyjnego zapisują się ze zdjęciem w przeglądarce. Do tej próby używamy wyłącznie zdjęcia testowego.

### Formularz błędu

```text
Aplikacja i wersja
Commit lub link do instalatora
Telefon i Android
Fold złożony / rozłożony / nie dotyczy
Rola oraz fikcyjny identyfikator testowy
Godzina i stan sieci
Kroki odtworzenia
Wynik oczekiwany
Wynik rzeczywisty
Częstotliwość
Załącznik z fikcyjnymi danymi
Priorytet: blokuje / utrudnia / kosmetyka
```

Wewnętrzne zgłoszenia używają identyfikatorów QA. Zrzuty i logi muszą wykluczać prywatne dokumenty, tokeny, adresy e-mail i dane prawdziwych pracowników.

### Potencjalni uczestnicy

| Firma | Powód dopasowania | Rejestr |
| --- | --- | --- |
| Albion Search Limited, Leeds | Lokalna agencja do sprawdzenia przepływu od zaproszenia do aplikacji | [Companies House](https://find-and-update.company-information.service.gov.uk/company/15818933) |
| Approved Workforce Limited, Leeds | Lokalna agencja pracy tymczasowej do scenariusza dostępności i kilku zmian | [Companies House](https://find-and-update.company-information.service.gov.uk/company/07417580) |
| Orchard Recruitment Solutions Limited, Wakefield | Specjalizacja budowlana. Kandydat rezerwowy do scenariusza importu i etapów naboru | [Companies House](https://find-and-update.company-information.service.gov.uk/company/06133201) · [Profil firmy](https://www.orchardrecruitment.co.uk/about) |

Wszystkie trzy wpisy były aktywne przy sprawdzeniu. Zakres pilotażu zakłada mały zespół po stronie agencji. Liczba zatrudnionych i zainteresowanie udziałem wymagają potwierdzenia.

## Porównanie na rynku UK

| System | Funkcje pokazane w materiałach dostawcy | Co musi pokazać pilotaż NOSMO |
| --- | --- | --- |
| Bullhorn | ATS/CRM od pozyskania do obsadzenia, integracje i onboarding dokumentów | Zaproszenie, zgoda, dostępność i zamknięcie przypisania bez ręcznego przepisywania danych. [Bullhorn UK](https://www.bullhorn.com/uk/recruiting-role/) · [Onboarding](https://www.bullhorn.com/uk/products/onboarding/) |
| Access Vincere | ATS/CRM, portale kandydata i klienta, timesheets i automatyzacja | Statusy widoczne osobno dla rekrutera i pracownika oraz eksport procesu dla agencji. [Access Vincere](https://www.vincere.io/recruitment-crm/) |
| Access Recruitment CRM | Integracja z brytyjskim Pay & Bill, timesheets, fakturowanie i payroll | Mapowanie danych do eksportu. Płace i fakturowanie pozostają poza pilotażem. [Access Pay & Bill](https://help-accessrecruitmentcrm.theaccessgroup.com/en/articles/16772516-what-does-the-pay-and-bill-integration-do) |
| JobAdder | Import i parsowanie CV, etapy aplikacji, komunikacja i wyszukiwanie | Import CSV z podglądem, wykrywanie duplikatów oraz wyszukanie po fachu i dostępności. [JobAdder ATS](https://jobadder.com/gb/applicant-tracking/) · [Recruitment CRM](https://jobadder.com/gb/recruitment-crm/) |
| Influence | Brytyjski planista ekip budowlanych, dostępność, obsady i dokumentacja | Dopasowanie stolarzy i innych fachów do lokalizacji, dat i wymaganych kwalifikacji. [Influence Construction Recruitment](https://influence-it.com/construction-recruitment-software/) |
| Mercury | Wspólna historia klientów, kandydatów, rozmów, wakatów i przypisań | Czytelny audyt etapów i aktywności pomiędzy Worker i Agency. [Mercury](https://wearemercury.com/products/sales-and-recruiting) |
| CompanyCam | Praca ze zdjęciami offline, adnotacje, Before/After i raporty | Zdjęcie przypięte do obiektu, zapis przy braku sieci, narzędzia zdjęciowe i późniejsza synchronizacja. [CompanyCam](https://companycam.com/construction-app) · [Tryb offline](https://help.companycam.com/en/articles/6828443-using-offline-mode) |
| SiteDocs | Formularze BHP, podpisy, działania naprawcze i monitoring terminów | Poprawność szkiców, przypisania, terminy i oddzielne zatwierdzanie przez uprawnione osoby. [SiteDocs UK](https://www.sitedocs.com/uk-lp-safety-forms/) |

### Gotowość komercyjna

- [ ] Jeden SHA z potwierdzonymi kompilacjami, podpisami i testami Folda oraz obu ścieżek w Play.
- [ ] Prawdziwe logowanie i wylogowanie na Androidzie. Status i zgoda sprawdzone z różnymi kontami. Profile, aplikacje, wiadomości i przypisania przeżywają ponowne logowanie.
- [ ] Druga agencja nie może odczytać ani zmienić cudzych danych. Cofnięcie zgody odbiera aktywny dostęp. Profil można ponownie udostępnić nowym zaproszeniem.
- [ ] Import CSV/ATS ma podgląd i mapowanie, pomaga scalić duplikaty i można go wycofać. Dopasowania pokazują kryteria i ewentualne luki.
- [ ] Próba kopii zapasowej i odtworzenia na izolowanej bazie. Niezależnie zweryfikowana dostępność danych po awarii, pierwsze logowanie i odcięcie zgody.
- [ ] Aktualne polityki i deklaracje Play oraz obsługa zgłoszeń, właściciel każdego błędu i termin poprawki.
- [ ] Zatwierdzony wybór agencji, zakres próby i cennik.

| Plan roboczy | Cena do zatwierdzenia |
| --- | --- |
| Pilot | 30 dni bezpłatnie |
| Founding Partner | £29.99 miesięcznie za rekrutera |
| Agency Standard | £59 miesięcznie za rekrutera |
| Agency Professional | £89 miesięcznie za rekrutera |
| Worker Free | £0 |
| Worker Pro | £14.99 miesięcznie |

W pilotażu porównaj czas od zgłoszenia zapotrzebowania do potwierdzenia obsady z typowym procesem agencji. Zapisz liczbę zmian faktycznie obsadzonych i decyzję rekrutera o dalszym korzystaniu po zakończeniu 30 dni. £29.99 to cena do sprawdzenia z pierwszymi partnerami.

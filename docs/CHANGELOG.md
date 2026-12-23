# Changelog — myMarket

## [1.20.2] — 2026-12-23 (tylko frontend)
- **Historia portfela:** dymek z wartościami stoi teraz nad wykresem, tuż nad kreską, więc nie zasłania linii. W miejscu palca na liniach pojawiają się kropki.

## [1.20.1] — 2026-12-23 (backend; wymaga nowego Code.gs)
- **Poprawka „Dziś” dla akcji:** od wersji 1.9.0 zmiana dzienna w trakcie sesji i po niej liczyła się od zamknięcia sprzed dwóch sesji (pole `chartPreviousClose` przy zapytaniu o 2 dni). Teraz liczy się od poprzedniej sesji (`previousClose`). Dotyczyło portfela i Watchlisty; wartość portfela, wyniki, historia i BTC (24 h) były poprawne.
- **Testy:** 4 nowe; atrapa odpowiedzi Yahoo ma teraz różne wartości obu pól.

## [1.20.0] — 2026-12-23 (backend + frontend)
- **Prostsze dywidendy:** w wierszu DIVIDEND wpisujesz łączną kwotę brutto w Price i łączny podatek w Fee, a Quantity zostaje puste — tak jak pokazuje to makler. Podatek wpisany z minusem też jest poprawnie odejmowany.
- **Zgodność wstecz:** wiersze z wypełnionym Quantity są liczone jak dotąd (ilość × dywidenda na akcję), niczego nie trzeba przepisywać.
- **Arkusz:** zaktualizowane notatki przy nagłówkach i opis w zakładce startowej (po „1. Setup sheet”).
- **Aplikacja:** historia transakcji pokazuje dywidendę jako łączną kwotę; dymek „i” opisuje nowy sposób wpisywania.
- **Testy:** 3 nowe.

## [1.19.5] — 2026-12-22 (tylko frontend)
- **Poprawka: chipy naprawdę się ukrywają.** Styl `.chip` nadpisywał klasę `hidden`, więc „Pre/Post” (w portfelu i na Watchliście) był widoczny zawsze, także w trakcie sesji — mimo poprawki logiki w 1.19.2. Dotyczyło to też pozostałych chipów: gotówki, BTC i PLN, gdy nie mają zastosowania.

## [1.19.4] — 2026-12-22 (tylko frontend)
- **Dywidendy:** usunięty wiersz „Ostatnie 12 miesięcy” — zostają „W tym roku” (od 1 stycznia) i „Łącznie”. Pole nie zależy już od przełącznika BTC (krypto nie ma dywidend), dymek „i” odpowiednio uproszczony.

## [1.19.3] — 2026-12-22 (tylko frontend)
- **Przyciski „i”** w stylu reszty aplikacji: przy opisie widoku PLN (krótka linia z kursem + dymek z objaśnieniem zakupów, sprzedaży i pozycji otwartych) oraz w polu „Dywidendy” (dymek zamiast stałego opisu).

## [1.19.2] — 2026-12-22 (tylko frontend)
- **Pre/Post tylko poza sesją regularną:** w trakcie otwartej sesji chip „Pre/Post” znika, a wczorajszy kurs „post” nie jest już pokazywany (ani podmieniany jako cena). Po sesji i w pre-markecie działa jak dotąd; w pre-markecie pierwszeństwo ma dzisiejszy „pre” przed wczorajszym „post”.
- **Testy:** 3 nowe.

## [1.19.1] — 2026-12-22 (poprawki wyglądu, tylko frontend)
- **Dywidendy:** nagłówek i okrągła strzałka rozwijania w tym samym stylu co „Portfolio history”.
- **Pull-to-refresh:** bez dodatkowego kółka na środku — po puszczeniu kręci się tylko strzałka ⟳ w nagłówku (jak przy przycisku odświeżania).
- **Chipy w pasku narzędzi:** ciaśniejsze odstępy (mieszczą się w jednym rzędzie na iPhonie), ikony bliżej napisów, „Crypto/Krypto” zastąpione krótszym „BTC”. Opis widoku PLN wyjaśnia teraz, że także sprzedaże liczone są po kursie z dnia transakcji.

## [1.19.0] — 2026-12-22 (instrumenty w PLN, np. GPW — etap 4A)
- **Notowania w PLN (i innych walutach 3-literowych) są przeliczane na USD** po bieżącym kursie — wcześniej cena z GPW byłaby traktowana jak dolary. Koszt zakupu transakcji w PLN jest przeliczany po kursie NBP z dnia zakupu (jak dotąd). W szczegółach pozycji pod ceną widać cenę w walucie notowania (np. `80,00 PLN`).
- **Historia portfela:** ceny z serii w obcej walucie przeliczane po **bieżącym** kursie (przybliżenie — bez historii kursów). Waluta z notowania, a dla dawno zamkniętych pozycji — z kolumny `Currency` w `Instruments`.
- **Widok PLN** obsługuje takie pozycje (cena w PLN zostaje bez zmian).
- **Ograniczenia:** waluty z częściami ułamkowymi (np. `GBp` — pensy) i brak kursu → cena bez przeliczenia + ostrzeżenie w „Uwagach z arkusza”. Waluty typu EUR dla *transakcji* (kurs do USD z dnia zakupu) to osobny, niewdrożony etap (4B).
- **Backend:** pobiera kurs do USD dla walut notowań i walut z `Instruments` (pole `cashRates`). `RECOMMENDED_BACKEND` = 1.19.0 — wymagana aktualizacja `Code.gs`.
- **Testy:** 7 nowych.

## [1.18.0] — 2026-12-22 (tylko frontend)
- **Portfolio history:** nowy horyzont **5Y** (5 lat) między 1Y a All. Przy krótszej historii pokazuje cały okres, tak jak All.
- **Testy:** 1 nowy.

## [1.17.0] — 2026-12-22 (widok w PLN)
- **Przełącznik „zł PLN”** (chip w pasku narzędzi, globalny): wszystkie wartości, koszty i wyniki w PLN. Koszt liczony po kursach NBP USD/PLN z dni transakcji (kolumna `FX PLN (auto)`), wartość i notowania po dzisiejszym kursie NBP — zysk w PLN zawiera więc efekt zmiany kursu. Transakcje wpisane od razu w PLN zostają bez zmian. Pod chipami widać użyty kurs i jego datę.
- Wykres historii zostaje w USD (także w widoku PLN). Brakujący kurs przy transakcji → użyty najbliższy znany, z ostrzeżeniem w „Uwagach z arkusza”.
- **Wycofanie:** moduł `web/js/pln.js` + haki oznaczone `[PLN-VIEW]` (index.html, app.js, main.js, i18n). Backend: `usdPln` w odpowiedzi (opcjonalne — bez niego użyty zostanie ostatni kurs z transakcji).
- **Backend:** nowe pole `usdPln` (najświeższy kurs NBP). Zalecana aktualizacja `Code.gs`.
- **Testy:** 7 nowych.


## [1.16.0] — 2026-12-22 (tylko frontend)
- **Podsumowanie dywidend:** zwijana linia „Dywidendy (netto)” pod listą pozycji (widoczna tylko, gdy w arkuszu są wiersze DIVIDEND). Po rozwinięciu: suma netto w tym roku, w ostatnich 12 miesiącach i łącznie oraz rozbicie na spółki (liczba wypłat, ostatnia data). Podatek u źródła jest odjęty. Respektuje przełącznik Crypto.
- **Wycofanie:** `web/js/dividends.js`, import w `main.js`, kontener `#div-section` w `index.html` i jedna linia w `app.js` (`[DIVIDENDS]`); silnik tylko zbiera zdarzenia (`dividendEvents`), co niczego nie psuje.
- **Testy:** 2 nowe.

## [1.15.0] — 2026-12-22 (limit „Max %” dla kategorii)
- **Opcjonalna kolumna `Max %` w arkuszu `Categories`** (kolumna C): wypełniasz tylko tam, gdzie chcesz mieć limit; puste = brak limitu. Udział kategorii = suma udziałów jej pozycji (akcje/ETF względem innych akcji/ETF, krypto względem całości — jak przy pozycjach). Po przekroczeniu: znaczek `⚠ >X%` na liście „By category” i wiersz udziału z limitem w szczegółach kategorii. Bez ostrzeżenia w „Uwagach z arkusza”.
- **Backend:** odczyt kolumny, `1. Setup sheet` dodaje ją wraz z notatką przy nagłówku. Wymaga aktualizacji `Code.gs`; bez niej aplikacja działa jak dotąd.
- **Demo:** kategoria „Półprzewodniki…” ma limit 40%. **Testy:** 5 nowych.

## [1.14.0] — 2026-12-22 (tylko frontend)
- **Pull-to-refresh:** przeciągnięcie strony w dół na samej górze (próg ok. 90 px) odświeża dane tak jak przycisk ⟳ (ze świeżymi notowaniami). Działa tylko w aplikacji z ekranu głównego — w zwykłej Safari jest własny gest przeglądarki. Gest nie działa nad wysuwaną kartą, oknami i wykresem historii.
- **Wycofanie:** plik `web/js/ptr.js` + import w `main.js` i jedna linia w `app.js` (`[PTR]`).

## [1.13.3] — 2026-12-22 (tylko frontend)
- **Poprawka:** dotknięcie wycinka koła na telefonie zmienia teraz także wysuwaną kartę szczegółów (wcześniej zmieniało się tylko koło), a odkliknięcie nie wraca do poprzedniego zaznaczenia. Przyczyna: iPhone udaje „najechanie myszką” przy dotyku — koło reaguje na nie teraz tylko na urządzeniach z myszką (tak jak lista).

## [1.13.2] — 2026-12-21 (tylko frontend)
- **Przekroczenie limitu „Max %”** nie pojawia się już w żółtym polu „Uwagi z arkusza” (informacja zostaje przy pozycji na liście i w szczegółach).

## [1.13.1] — 2026-12-21 (poprawki dymków i udziału, tylko frontend)
- **Dymki „i” w historii portfela:** krótsze, w formie punktów; usunięty podpis pod tytułem karty.
- **Zamykanie dymków:** każdy dymek zamyka się dotknięciem w dowolnym miejscu (także w sam dymek) lub klawiszem Esc — dotyczy też dymka „Zrealizowany wynik”.
- **Udział w portfelu:** akcje/ETF-y liczone są względem pozostałych akcji/ETF-ów (bez krypto), krypto — względem wszystkich otwartych pozycji. Limit „Max %” używa tej samej podstawy. Przy pozycji dymek „i” wyjaśnia podstawę, a dodatkowo widać udział „z krypto”.
- **Testy:** nowy test podstawy udziału (86 razem).

## [1.13.0] — 2026-12-21 (etap 4c)
- **Historia transakcji w szczegółach:** rozwijana lista „Transakcje (n)” w szczegółach pozycji otwartej (bieżący cykl) i zamkniętego cyklu — data, typ (kupno/sprzedaż/dywidenda/split), ilość, cena, podatek od dywidendy i notatka z arkusza.
- **Notatka pozycji:** w szczegółach pozycji otwartej wyświetlana jest ostatnia niepusta notatka (`Note`) z transakcji bieżącego cyklu.
- **Limit udziału „Max %”:** nowa opcjonalna kolumna w `Instruments` (np. `25`, dla NVDA). Udział pozycji = jej wartość / wartość wszystkich otwartych pozycji (bez gotówki). Po przekroczeniu limitu: znaczek `⚠ >25%` na liście, wiersz „Udział w portfelu” w szczegółach i ostrzeżenie w „Uwagach z arkusza”. `1. Setup sheet` dodaje kolumnę (w H, obok legendy kolorów) wraz z notatką przy nagłówku. Wartości „25”, „25%” i komórka z formatem procentowym są rozpoznawane.
- **Backend:** odczyt kolumny `Max %` (nagłówek: `Max %`, aliasy: Limit, Max Position). Wymaga aktualizacji `Code.gs`.
- **Testy:** 4 nowe.

## [1.12.3] — 2026-12-21 (poprawki karty historii, tylko frontend)
- **Przycisk rozwijania** karty to teraz okrągły przycisk z wyraźnym chevronem (obraca się po rozwinięciu).
- **Objaśnienia w dymkach „i”:** opis wykresu (TWR/S&P 500 w trybie %, linia ciągła/przerywana w trybie $) i opis słupków; skrócony podpis karty. Poprawione angielskie teksty.
- **Tryb $:** legenda z próbkami linii (ciągła = wartość, przerywana = koszt nabycia); oś nie schodzi poniżej zera dla wartości nieujemnych.
- **Wykres liniowy:** przeciąganie palcem po wykresie nie przewija już strony, więc linia podglądu nie znika przy ruchu w dół (stronę przewijasz dotykając poza wykresem).

## [1.12.2] — 2026-12-20
- **Słupki realized result są klikalne:** dotknięcie (lub kliknięcie) słupka pokazuje nad wykresem jego okres i wartość (np. `2025-08: +$400.00`), a pozostałe słupki przygasają; ponowne dotknięcie odznacza. Cały pionowy pas słupka jest obszarem dotyku (łatwo trafić także w niskie słupki).

## [1.12.1] — 2026-12-20 (poprawki karty historii, tylko frontend)
- **Nowa nazwa i podpis karty:** „Historia portfela” + opis „Wszystkie pozycje, także zamknięte · bez gotówki · reaguje na przełącznik Crypto”.
- **Kręcące się kółko** z napisem „Ładuję historię cen…” zamiast szarego prostokąta.
- **Słupki zrealizowanego wyniku:** opis wyjaśnia, że to wszystkie sprzedaże (także częściowe) + dywidendy netto, inaczej niż lista Closed; puste miesiące/lata pokazują się jako zero (ciągła oś); słupki podążają za wybranym zakresem (1M…All).
- **Podpis pod wykresem %:** TWR liczy każdy okres jednakowo, więc może się różnić od realnego zysku w %.

## [1.12.0] — 2026-12-20 (etap 4b: historia wartości portfela i wykres)
- **Nowa karta „Wynik w czasie”** pod listą pozycji (rozwijana; dane pobierają się dopiero po rozwinięciu):
  - przełącznik **% / $** i zakresy **1M · 3M · YTD · 1Y · All**;
  - **%:** stopa zwrotu portfela (TWR — niezależna od tego, kiedy dopłacałeś) na tle **S&P 500** (SPY, z dywidendami);
  - **$:** wartość portfela i koszt nabycia w czasie;
  - dotknięcie/najechanie na wykres pokazuje datę i wartość; opcjonalne **słupki zrealizowanego wyniku** (sprzedaże + dywidendy netto) miesięcznie lub rocznie.
- **Historia jest odtwarzana z Twoich transakcji i dziennych cen z Yahoo** — wykres od razu sięga pierwszej transakcji, nic nie trzeba zbierać (nie ma zakładki `History`). Splity z zakładki `Stocks` są uwzględniane (ilości przeliczane na ceny skorygowane).
- **Backend:** nowa akcja `history` (dzienne ceny, cache 1 h na symbol, do 40 symboli). Wymaga aktualizacji `Code.gs`.
- **Zasady liczenia:** gotówka nie wchodzi do wykresu; dzienny zwrot wg zmodyfikowanej metody Dietza (zakupy ważone połową dnia), co chroni przed zawyżeniem stopy zwrotu przy dużym zakupie do małego portfela; braki cen oznaczane notką pod wykresem; tryb demo ma sztuczne ceny.
- **Testy:** 10 nowych testów (wartość, TWR, S&P, split, dywidenda, zakresy, zamknięcie pozycji, backend `history`).

## [1.11.0] — 2026-12-20 (etap 4a: dywidendy i splity)
- **Nowe typy transakcji** w zakładce `Stocks` (lista rozwijana w kolumnie `Type`): `DIVIDEND` i `SPLIT` (aliasy: `dywidenda`, `podział`).
  - `DIVIDEND`: `Quantity` = liczba akcji, `Price` = dywidenda brutto na akcję, `Fee` = łączny podatek u źródła. Do wyniku wlicza się kwota netto (brutto − podatek). Dywidenda nie zmienia ilości ani kosztu pozycji; jeśli cykl już zamknięto, trafia do ostatniego zamkniętego cyklu.
  - `SPLIT`: `Quantity` = współczynnik (10 dla 10:1, 0,5 dla odwrotnego 1:2), `Price` zostaje pusta. Zmienia ilość i średnią cenę, ale nie koszt ani wynik.
- **Aplikacja:** wiersz „Dywidendy (netto)” (z podatkiem u źródła) w szczegółach pozycji, zamkniętego cyklu i kategorii; dywidendy wchodzą do zysku, % od maks. zainwestowanego i XIRR (jako wpływ w dniu wypłaty). Nowe ostrzeżenia dla splitu/dywidendy bez pozycji.
- **Backend:** rozpoznawanie nowych typów i walidacja; ilość posiadana liczona chronologicznie (split mnoży ilość). Kolumna `Fee` dla dywidendy jest podatkiem. Instrukcja jest w zakładce Start oraz w notatkach przy nagłówkach `Type`, `Quantity`, `Price` i `Fee` (dodaje je `1. Setup sheet`).
- **Testy:** 6 nowych testów. **Wymaga aktualizacji `Code.gs`** (nowa wersja + nowe wdrożenie), potem `1. Setup sheet` (odświeża listę typów).

## [1.10.0] — 2026-12-20 (etap 3b: liczby i interfejs, tylko frontend)
- **Procent zysku od szczytowego zainwestowanego kapitału:** zysk (zrealizowany + niezrealizowany) dzielony przez największy kapitał zainwestowany w danym cyklu pozycji (przy sprzedaży części nie „puchnie” procent). Dotyczy pozycji, kategorii, zamkniętych cykli i podsumowań Open/Closed/All. W trybie All mianownikiem jest suma szczytów poszczególnych cykli.
- **XIRR (roczna stopa zwrotu)** w szczegółach pozycji otwartej i zamkniętego cyklu, liczona z dat zakupów/sprzedaży i obecnej wartości. Poniżej roku historii pokazuje „—” (przy krótszym okresie roczna stopa byłaby tylko mylącą ekstrapolacją). W szczegółach także „Maks. zainwestowane”.
- **Szczegóły jako bottom sheet na telefonie:** panel wysuwa się od dołu, zamyka się przeciągnięciem w dół (lub kliknięciem w tło); na komputerze bez zmian.
- **Data przy nieaktualnym kursie** („quote from …”, gdy kurs akcji ma ponad 4 dni, a krypto ponad 6 godzin).
- **„Today” widoczne także w trybie All** (również gdy są pozycje zamknięte).
- **Pasek narzędzi:** przełączniki By stock/By category i Open/All/Closed bez zmian; chipy Cash/Crypto/Pre/Post w jednym równym wierszu z ikonami; sortowanie jako większa pigułka z ikoną ↕ (Portfolio i Watchlist).
- **Testy:** 5 nowych testów (peak, XIRR, All). Backend `Code.gs` bez zmian (nadal 1.9.0).

## [1.9.0] — 2026-12-20 (etap 3a: backend i dane)
- **Backend – kursy:** `range=2d` (mniej danych), status rynku (PRE/REGULAR/POST/CLOSED) liczony przy każdym zapytaniu z godzin sesji, a nie zapamiętany w cache; TTL zależny od stanu rynku (60 s w sesji, do 15 min poza). Krypto: zmiana „24h” to realna zmiana z ostatnich 24 godzin (etykieta `24h` zamiast `today`).
- **Zapas GOOGLEFINANCE:** stałe formuły w ukrytej zakładce `_Quotes`, odczyt z odpytywaniem co 0,5 s (do ok. 6 s), cache 5 min, sprzątanie nieużywanych wierszy.
- **Jeden wybór symbolu:** backend zwraca mapę `symbols` (ticker → symbol Yahoo); frontend jej używa — koniec rozbieżności między warstwami.
- **Gotówka w innych walutach** (PLN, EUR…) przeliczana kursem Yahoo (`USDPLN=X`, `EURUSD=X`) zamiast pomijania.
- **Kursy NBP dla wszystkich transakcji** (PLN i USD), nowe kursy uzupełniane tylko w pustych komórkach `FX PLN (auto)`.
- **Daty i liczby wpisane tekstem** (`15.01.2026`, `15/01/2026`, `1 234,56`, `1.234,56`) są rozpoznawane; wiersze z nierozpoznaną datą są pomijane z ostrzeżeniem zamiast po cichu źle liczone.
- **Wyniki spółek (earnings):** awaria Yahoo jest zapamiętywana tylko 15 min (wcześniej „brak daty” na 6 h), przy 401/403 sesja Yahoo odświeżana raz automatycznie.
- **Bezpieczny Setup:** `1. Setup sheet` nie usuwa już żadnych kolumn (tylko raportuje nieużywane), opisy w Settings wpisuje wyłącznie do pustych komórek, wszystkie formatowania szukają kolumn po nagłówkach.
- **Ostrzeżenia z kodem i parametrami**, tłumaczone w aplikacji (EN/PL); teksty błędów API i nazwa portfela przeniesione do słownika tłumaczeń.
- **Auto-odświeżanie:** co 60 s gdy trwa sesja giełdowa, co 5 min gdy otwarty jest tylko rynek krypto, wcale gdy wszystko zamknięte.
- **Testy:** 34 nowe testy backendu (Code.gs uruchamiany na atrapach usług Google) i silnika.
- **Wymaga aktualizacji `Code.gs`** w arkuszu (nowa wersja do wklejenia + nowe wdrożenie).

## [1.8.0] — 2026-12-20
- **Nowoczesne podanie aplikacji (Vite):** frontend jest budowany przez GitHub Actions (`npm run build` → `dist/`). Kod aplikacji pozostaje w JavaScript i działa tak samo, ale pliki dostają unikalne nazwy (telefon zawsze pobiera świeże), a wersja jest w jednym miejscu — `package.json` (znikły ręczne `?v=` w HTML).
- **Skompilowany Tailwind** zamiast `cdn.tailwindcss.com`: do aplikacji trafia mały gotowy plik CSS (ok. 25 KB, 6 KB po kompresji) — koniec z mignięciem nieostylowanej strony przy starcie.
- **Czcionka Inter w pakiecie aplikacji** (łacina + polskie znaki) zamiast Google Fonts — wygląd nie zależy od internetu.
- **Service worker (PWA offline):** aplikacja zapisuje swoje pliki na telefonie, otwiera się natychmiast i bez internetu. Bez sieci pokazuje ostatnie zapisane dane z komunikatem „Offline. Showing data saved on …”. Zapytania do API (Apps Script) nigdy nie są cache'owane przez service worker.
- **Aktualizacje:** po wdrożeniu nowej wersji pojawia się komunikat „New version available · Refresh”. Aplikacja sprawdza aktualizacje przy każdym powrocie do niej i co godzinę. Przycisk `Reload app` w Ustawieniach działa teraz jako awaryjny reset (usuwa service worker i jego pamięć podręczną, potem ładuje aplikację od nowa).
- **Kontrola wersji backendu:** gdy `Code.gs` w arkuszu jest starszy niż zalecany (v1.7.1), aplikacja pokazuje zamykany komunikat z instrukcją aktualizacji. `Code.gs` bez zmian.
- **CI:** testy → budowanie → publikacja `dist/`.

## [1.7.1] — 2026-12-20
- **Kolory bez automatycznego przydzielania:** backend nie wpisuje już kolorów do arkusza — kolory w `Instruments` i `Categories` ustawia wyłącznie użytkownik. Spółki i kategorie bez koloru dostają w aplikacji kolor zastępczy (wyliczany z nazwy, tylko do wyświetlenia, nic nie jest zapisywane).
- **Legenda kolorów w arkuszu:** `myMarket → 1. Setup sheet` dodaje obok danych w `Instruments` (kolumny I–K) i `Categories` (kolumny D–F) legendę 20 kolorów: próbka, kod `#HEX` do skopiowania i nazwa. Legenda trafia tylko w pusty obszar — istniejące dane nie są nadpisywane.

## [1.7.0] — 2026-12-19
- **Cykle pozycji ([web/js/engine.js](../web/js/engine.js)):** pełne zamknięcie pozycji kończy cykl, który trafia do `Closed` z własnym okresem, kosztem i wynikiem; kolejny zakup tej samej spółki otwiera nowy cykl (nowa średnia, nowy koszt, nowa data). Częściowa sprzedaż nadal nie zamyka pozycji. W szczegółach otwartej pozycji pojawia się linijka `Earlier closed cycles (n)` z łącznym wynikiem wcześniejszych cykli, a wiersze w `Closed` pokazują okres (np. `May–Aug 2025`).
- **Poprawna zmiana dzienna w $:** `wartość teraz − wartość na wczorajszym zamknięciu − dzisiejsze zakupy + dzisiejsze sprzedaże`. Akcje kupione dziś liczą się od ceny zakupu, sprzedane dziś — po cenie sprzedaży; pozycje zamknięte dzisiaj nadal wliczają się do `Today`. Procent dzienny spółki to dalej ruch samego kursu.
- **Stałe kolory:** kolor z arkusza zawsze wygrywa; brakujące kolory backend wybiera z palety i zapisuje do pustych komórek `Color` w `Instruments` i `Categories` (wpisane kolory nigdy nie są nadpisywane). Frontend ma deterministyczny zapas (z nazwy tickera / kategorii), więc kolory nie zmieniają się przy przetasowaniu pozycji.
- **Backend ([apps-script/Code.gs](../apps-script/Code.gs)):** kurs zawiera `sessionDate` (dzień sesji w strefie giełdy, krypto: UTC); kursy pobierane także dla spółek z transakcjami z ostatnich 7 dni (zmiana dzienna pozycji zamkniętych dzisiaj).
- **Testy:** testy silnika obliczeń (Vitest, `npm test`) uruchamiane w GitHub Actions przed każdą publikacją — nieudane testy blokują wdrożenie.

## [1.6.0] — 2026-12-07
- **Pełna obsługa BTC — transakcje w PLN (auto NBP) oraz prowizja `Fee BTC`:**
  - Backend ([apps-script/Code.gs](../apps-script/Code.gs)):
    - Nowa kolumna `Fee BTC` w zakładce `Crypto` (dodawana selektywnie i niedestrukcyjnie zaraz po `Fee` przez `1. Setup sheet`).
    - Automatyczne pobieranie historycznych kursów `USD/PLN` z **API NBP (Tabela A, ostatni dzień roboczy przed datą transakcji)** w paczkach 90-dniowych dla wszystkich transakcji w `PLN` z pustym polem `FX PLN (auto)` — działa zarówno w locie przy odświeżaniu aplikacji (z trwałym zapisem do arkusza), jak i na żądanie przez nowe menu `myMarket → Update FX rates (NBP)`. Ręcznie wpisane kursy nigdy nie są nadpisywane.
    - `formatTxSheet_` dopasowuje formatowanie i walidacje dynamicznie po nazwach nagłówków (obsługa 10 kolumn w `Stocks` i 11 w `Crypto`).
  - Frontend ([web/js/engine.js](../web/js/engine.js)):
    - Przeliczanie transakcji w `PLN` na `USD` przez `FX PLN (auto)` (`price / fxPln`, `fee / fxPln`), umożliwiające łączenie historycznych zakupów BTC w PLN z nowymi w USD.
    - Dokładna obsługa `Fee BTC` dla `BUY` (`netQty = quantity − feeBtc`, pełny koszt gotówkowy) oraz `SELL` (`outQty = quantity + feeBtc`).

## [1.5.1] — 2026-11-27
- Ukrycie zduplikowanego pustego komunikatu w zakładce `Closed` gdy brak całkowicie zamkniętych pozycji; wielkie litery w etykietach sortowania.

## [1.5.0] — 2026-11-27
- **Standaryzacja Arkusza Google na język angielski ([apps-script/Code.gs](../apps-script/Code.gs)):**
  - Nowy standard nazw zakładek (`Stocks`, `Crypto`, `Watchlist`, `Instruments`, `Categories`, `Cash`, `Settings`), angielskich nagłówków, menu `myMarket` oraz wartości (`BUY`/`SELL`, `Stock`/`ETF`/`Crypto`).
  - Pełna niedestrukcyjna migracja w `1. Setup sheet`: automatycznie przemianowuje istniejące polskie zakładki, tłumaczy nagłówki, zamienia wartości `KUPNO`/`SPRZEDAŻ` → `BUY`/`SELL` i `Akcja`/`Krypto` → `Stock`/`Crypto`, a także usuwa nieużywaną kolumnę `Aktywny` z `Instruments` bez naruszania żadnych danych.
  - Dodana rozwijana lista dla kolumny `Category` w `Instruments` zasilana z zakładki `Categories`.

## [1.4.4] — 2026-11-27
- Przycisk **Reload app / Przeładuj aplikację** w Ustawieniach — wymusza pobranie najnowszej wersji aplikacji z pominięciem 10-minutowego cache GitHub Pages (szczególnie przydatne w ikonie PWA na iPhonie).

## [1.4.3] — 2026-11-27
- Obniżone progi widoczności symboli `$` i `₿` na wykresie w [web/js/chart.js](../web/js/chart.js): sam symbol wyświetla się już od `1.2%` udziału (z dopasowanym rozmiarem czcionki), a symbol z procentem od `4.5%`.

## [1.4.2] — 2026-11-27
- Naprawa znikającej karty szczegółów przy kliknięciu bezpośrednio w wiersz listy (Portfel i Watchlist) — karta otwiera się teraz wyłącznie po kliknięciu/tapnięciu (nie przesuwa listy na `mouseenter`).
- Przewidywalne zamykanie karty szczegółów: ponowne kliknięcie wybranej pozycji (na kole lub na liście) albo kliknięcie dowolnego pustego tła (w tym środka koła) zamyka kartę; przełączniki w pasku narzędzi nie zamykają otwartej karty.

## [1.4.1] — 2026-11-27
- Odchudzenie i oczyszczenie UI:
  - Nagłówek zastąpiony ikoną aplikacji + tytułem **`myMarket`** (usunięta niebieska kapsułka i napis `Portfolio structure`), skrócony wiersz statusu (`● After-hours · 20:15`, bez zdublowanej kapsułki `with Pre/Post`).
  - Usunięte wszystkie podpowiedzi (`Hover / Tap…`) oraz dolny pasek `Total` pod listą — karta szczegółów (w Portfelu, Zamkniętych i Watchliście) jest ukryta dopóki nic nie jest wybrane.
  - Usunięta etykieta `Sort:` oraz zdublowany nagłówek `Watchlist` (zastąpiony zgrabnym licznikiem pozycji).

## [1.4.0] — 2026-11-27
- **Watchlist z progami cenowymi (`Kup ≤` / `Sprzedaj ≥`):**
  - Backend ([apps-script/Code.gs](../apps-script/Code.gs)): nowa, uproszczona zakładka `Watchlist` (`Ticker` z listą rozwijaną z `Instrumenty`, `Kup ≤`, `Sprzedaj ≥`, `Notatka` — nazwa i kategoria zaciągane ze słownika `Instrumenty`) dodawana selektywnie przez `1. Przygotuj arkusz` (automatycznie usuwa wycofane kolumny `Nazwa` i `Kategoria` bez naruszania pozostałych danych); wspólne pobieranie kursów (z Pre/Post) i dat wyników z deduplikacją symboli.
  - Frontend: przełącznik `Portfolio | Watchlist` z zielonym licznikiem trafień, kompaktowa lista 2-liniowa z podświetleniem trafionych (`BUY TARGET` / `SELL TARGET`) i bliskich (≤ 5%, `NEAR`) celów, karta szczegółów z dystansem `$` / `%`, datą wyników i notatką, wsparcie EN/PL oraz sekcja `## Watchlist` w eksporcie AI.

## [1.3.8] — 2026-11-27
- Symbole **`$`** (dla gotówki) i **`₿`** (dla krypto) na segmentach wykresu pierścieniowego — wyświetlane zarówno w trybie spółek, jak i kategorii, również dla wąskich segmentów (od `2.2%` udziału; powyżej `7%` z dopiskiem `%`).

## [1.3.7] — 2026-11-24
- Zmiana nazwy animacji na `mm-spin-ccw` w [web/css/app.css](../web/css/app.css), ponieważ Tailwind CDN nadpisywał globalne `@keyframes spin` kierunkiem w prawo.
- Precyzyjne przewijanie `window.scrollTo` do dokładnie `12 px` nad górną krawędzią karty szczegółów (niezawodne w Safari iOS i Chrome).

## [1.3.6] — 2026-11-24
- Poprawiony kierunek obrotu ikony odświeżania (zgodny z grotami strzałek).
- Poprawione przewijanie do karty szczegółów (`block: 'start'` + `scroll-mt-3`), dzięki czemu widok wraca dokładnie do górnej krawędzi karty szczegółów bez odsłaniania wykresu powyżej.

## [1.3.5] — 2026-11-24
- Stały, jednolity układ karty szczegółów dla wszystkich pozycji (otwartych i kategorii): zawsze widoczne pola `Open`, `Realized` (z liczbą sprzedanych akcji lub `—`), `Category`, `Next earnings` (lub `—`) i `Pre/Post` (lub `—`) w równych kolumnach — gwarantuje `0 px` przeskoku wysokości między dowolnymi spółkami.

## [1.3.4] — 2026-11-24
- Stabilna wysokość karty szczegółów po zaznaczeniu pozycji (`min-h` + układ `justify-between`) oraz stałe pole `Next earnings: TBD / brak` dla akcji bez ogłoszonej daty wyników — eliminuje przeskakiwanie listy przy klikaniu po spółkach.

## [1.3.3] — 2026-11-24
- Kompaktowa lista pozycji i kategorii: 2-liniowe wiersze (~52 px zamiast ~104 px) we wspólnej białej ramce z cienkimi liniami podziału i wyraźnym paskiem zaznaczenia z lewej, dzięki czemu bez przewijania widać ok. 2× więcej pozycji bez utraty czytelności.

## [1.3.2] — 2026-11-24
- Globalna zamiana etykiety waluty `USD` na kompaktowy symbol `$` (np. `$11,735.85`).
- Poszerzony środek wykresu pierścieniowego (`OUTER_R = 188`, `INNER_R = 124`, z zachowaniem marginesów wokół koła) oraz dwuliniowy blok `TODAY` nad zmianą dzienną z pełną precyzją groszy, dzięki czemu wszystkie wartości mieszczą się czysto w kole również przy dużych kwotach.

## [1.3.1] — 2026-11-23
- Usunięto fallback na `api.nasdaq.com` w [apps-script/Code.gs](../apps-script/Code.gs) (serwery Nasdaq zawieszały połączenia z Google Apps Script) — daty wyników pobierane są teraz wyłącznie szybko przez Yahoo Finance.
- Dodano 25-sekundowy timeout w [web/js/api.js](../web/js/api.js), dzięki czemu ikona odświeżania nigdy nie zawiesza się w nieskończoność.

## [1.3.0] — 2026-11-23
- **Najbliższe wyniki finansowe (Earnings):**
  - Backend ([apps-script/Code.gs](../apps-script/Code.gs)): zbiorcze pobieranie nadchodzących dat wyników dla otwartych akcji (Yahoo Finance `v7/finance/quote` z sesyjnym cookie/crumb + fallback Nasdaq, cache 6h) oraz podgląd w menu `myMarket → Testuj kursy`.
  - Frontend: wyświetlanie najbliższej daty wyników z odliczaniem dni (oraz oznaczeniem `est. / szac.`) w karcie szczegółów spółki pod wykresem (wyróżnienie na niebiesko w ciągu 14 dni), w tooltipie na desktopie oraz w eksporcie dla AI.

## [1.2.1] — 2026-11-23
- Poprawka układu w środku wykresu pierścieniowego w trybie `All / Wszystkie`: rozbicie `Open` i `Closed` ułożone jedna pod drugą z kolorowaniem kwot, dzięki czemu bez problemu mieści się w kole również dla dużych wartości.

## [1.2.0] — 2026-11-23
- **Dwujęzyczność EN / PL (domyślnie angielski):**
  - Nowy moduł [web/js/i18n.js](../web/js/i18n.js) oraz przełącznik języka `English | Polski` w Ustawieniach.
  - Automatyczne formatowanie liczb i dat zgodnie z wybranym językiem (`10,823.35 USD` w EN vs `10 823,35 USD` w PL).
  - Pełne tłumaczenie interfejsu, dialogów oraz eksportu dla AI.

## [1.1.0] — 2026-11-23
- **Zakres pozycji: Otwarte / Wszystkie / Zamknięte (Krok 2):**
  - W trybie **Otwarte** wynik otwartej pozycji uwzględnia również zrealizowany zysk/stratę z częściowych sprzedaży tego samego tickera (procent liczony od całego kosztu zakupów; w karcie szczegółów pod kołem pojawia się rozbicie `Otwarte / Zrealizowane`).
  - W trybie **Wszystkie** środek wykresu pokazuje łączny wynik historyczny (otwarte + całkowicie zamknięte) z rozbiciem `Otw. / Zamk.`, a pod listą otwartych wyświetla się osobna sekcja zamkniętych pozycji.
  - W trybie **Zamknięte** wyświetla się czysta karta podsumowania zrealizowanego wyniku (USD, %, zainwestowany kapitał, przychód, bilans zysk/strata) oraz lista całkowicie zamkniętych pozycji lub kategorii ze szczegółami po kliknięciu.
  - Rozszerzony eksport **AI** o sekcję pozycji zamkniętych i rozbicie częściowych sprzedaży.

## [1.0.3] — 2026-11-23
- **Ujednolicenie szczegółów pozycji (Krok 1):** szczegóły wybranej spółki lub kategorii pokazują się wyłącznie w karcie pod wykresem (w układzie z wartością, udziałem %, wynikiem % i zmianą dzienną); wiersz na liście tylko się podświetla, bez dublowania treści. Na mniejszych ekranach kliknięcie pozycji delikatnie przewija do karty szczegółów, jeśli jest poza widokiem.

## [1.0.2] — 2026-11-22
- Wersjonowanie zasobów statycznych (cache-busting) oraz wklejanie całego linku połączenia w Ustawieniach (ułatwienie konfiguracji w ikonie PWA na iPhonie).

## [1.0.0] — 2026-11-22
Pierwsza wersja robocza (MVP):
- **Backend (Apps Script):** [Code.gs](../apps-script/Code.gs) — automatyczne tworzenie zakładek (`Akcje`, `Krypto`, `Instrumenty`, `Kategorie`, `Gotówka`, `Ustawienia`, `Start`), walidacja wierszy, JSON API chronione tokenem, pobieranie kursów z Yahoo Finance (z pre-market / after-hours i cache) + fallback na `GOOGLEFINANCE()`, okno QR „Połącz z aplikacją”.
- **Frontend PWA:** [web/index.html](../web/index.html) — interaktywny wykres pierścieniowy / kołowy SVG, lista pozycji z rozwijanymi szczegółami, przełączniki `Wg spółek / Wg kategorii`, `Gotówka`, `Krypto`, `Pre/Post`, sortowanie, cache lokalny, tryb demo, obsługa iPhone (ikona + ekran początkowy).
- **Eksport dla AI:** kopiowanie stanu portfela w formacie Markdown lub JSON, opcja ukrycia kwot (tylko udziały % i wyniki %), opcjonalny prompt i udostępnianie z iPhone’a.
- **Dokumentacja:** [PRD.md](PRD.md), [SETUP.md](SETUP.md), workflow GitHub Pages.

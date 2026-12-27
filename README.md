# Złota godzina

Wschód, zachód, złota i niebieska godzina dla wybranego miasta. Przydaje się przy zdjęciach, spacerze i planowaniu, ile dnia jeszcze zostało.

Czasy liczy przeglądarka. Lista polskich miast i zapisane miejsca działają bez internetu. Szukanie dowolnej miejscowości korzysta z Open-Meteo.

![Widok dla Warszawy: złota wieczorna, pasek doby i godziny wschodu oraz zachodu](podglad.png)

## Jak używać

1. Wybierz miasto z listy albo wpisz nazwę.
2. Na górze widać, co dzieje się teraz: złota poranna, złota wieczorna, niebieska godzina albo dzień.
3. Pasek doby pokazuje te okna na osi od północy do północy. Kreska to bieżąca chwila.
4. Przełącz dni (strzałki w lewo i prawo też działają), żeby zobaczyć najbliższy tydzień.
5. Zapisz miejsce. Zostaje tylko w tej przeglądarce (`localStorage`).

Można też użyć lokalizacji urządzenia. Współrzędne nie są wysyłane na serwer — służą wyłącznie do rachunku.

Link z miejscem: `?lat=54.35&lon=18.65&tz=Europe/Warsaw&name=Gdańsk`.

## Co widać na stronie

Duży napis mówi, które okno światła jest teraz albo za ile się zacznie. Pod spodem są konkretne godziny: wschód, zachód, długość dnia, południe słoneczne, złota poranna i wieczorna, niebieska poranna i wieczorna.

Zimą, gdy słońce nie dochodzi do 6° nad horyzont, cały dzień między wschodem a zachodem jest opisany jako miękkie światło. Przy dniu i nocy polarnej aplikacja nie wymyśla wschodu.

## API

[Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) — publiczne, bez klucza i bez rejestracji, z CORS. Używane tylko przy wyszukiwaniu miejscowości.

Położenie słońca: wzory z biblioteki [SunCalc](https://github.com/mourner/suncalc) © Vladimir Agafonkin, licencja MIT. Dokładność około 1–2 minut, horyzont płaski, bez gór i bez zachmurzenia.

## Wersja live

https://piolunson.github.io/2026-12-27-zlota/

## Licencja

MIT. Szczegóły w pliku LICENSE.

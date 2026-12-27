/* Sun position adapted from SunCalc by Vladimir Agafonkin (c) 2011-2015, MIT.
   https://github.com/mourner/suncalc — sun times only. */
(function () {
  "use strict";

  var PI = Math.PI;
  var rad = PI / 180;
  var dayMs = 86400000;
  var J1970 = 2440588;
  var J2000 = 2451545;
  var e = rad * 23.4397;
  var J0 = 0.0009;

  function toJulian(date) { return date.valueOf() / dayMs - 0.5 + J1970; }
  function fromJulian(j) { return new Date((j + 0.5 - J1970) * dayMs); }
  function toDays(date) { return toJulian(date) - J2000; }

  function declination(l, b) {
    return Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  }

  function solarMeanAnomaly(d) { return rad * (357.5291 + 0.98560028 * d); }

  function eclipticLongitude(M) {
    var C = rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    var P = rad * 102.9372;
    return M + C + P + PI;
  }

  function julianCycle(d, lw) { return Math.round(d - J0 - lw / (2 * PI)); }
  function approxTransit(Ht, lw, n) { return J0 + (Ht + lw) / (2 * PI) + n; }
  function solarTransitJ(ds, M, L) { return J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L); }

  function hourAngle(h, phi, dec) {
    return Math.acos((Math.sin(h) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec)));
  }

  function getSetJ(h, lw, phi, dec, n, M, L) {
    var w = hourAngle(h, phi, dec);
    var a = approxTransit(w, lw, n);
    return solarTransitJ(a, M, L);
  }

  function getSunTimes(date, lat, lng) {
    var lw = rad * -lng;
    var phi = rad * lat;
    var d = toDays(date);
    var n = julianCycle(d, lw);
    var ds = approxTransit(0, lw, n);
    var M = solarMeanAnomaly(ds);
    var L = eclipticLongitude(M);
    var dec = declination(L, 0);
    var Jnoon = solarTransitJ(ds, M, L);
    var result = { solarNoon: fromJulian(Jnoon) };
    var angles = [
      [-0.833, "sunrise", "sunset"],
      [-6, "dawn", "dusk"],
      [6, "goldenHourEnd", "goldenHour"]
    ];
    for (var i = 0; i < angles.length; i += 1) {
      var time = angles[i];
      var Jset = getSetJ(time[0] * rad, lw, phi, dec, n, M, L);
      var Jrise = Jnoon - (Jset - Jnoon);
      result[time[1]] = fromJulian(Jrise);
      result[time[2]] = fromJulian(Jset);
    }
    return result;
  }

  var PRESETS = [
    ["Warszawa", 52.2297, 21.0122],
    ["Kraków", 50.0647, 19.945],
    ["Łódź", 51.7592, 19.456],
    ["Wrocław", 51.1079, 17.0385],
    ["Poznań", 52.4064, 16.9252],
    ["Gdańsk", 54.352, 18.6466],
    ["Szczecin", 53.4285, 14.5528],
    ["Lublin", 51.2465, 22.5684],
    ["Białystok", 53.1325, 23.1688],
    ["Katowice", 50.2649, 19.0238],
    ["Rzeszów", 50.0413, 21.999],
    ["Zakopane", 49.2992, 19.9496],
    ["Kołobrzeg", 54.1756, 15.576],
    ["Suwałki", 54.1118, 22.9308]
  ];

  var KEY = "zlota-v1";
  var state = { place: null, days: [], selected: 0, saved: [], todayKey: "", announced: "", dayStart: null, dayEnd: null };
  var searchAbort = null;
  var searchTimer = null;
  var searchGen = 0;

  function validDate(d) { return d instanceof Date && !Number.isNaN(d.getTime()); }

  function zonedParts(date, timeZone) {
    var dtf = new Intl.DateTimeFormat("en-GB", {
      timeZone: timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    var map = {};
    var parts = dtf.formatToParts(date);
    for (var i = 0; i < parts.length; i += 1) {
      if (parts[i].type !== "literal") map[parts[i].type] = parts[i].value;
    }
    if (map.hour === "24") map.hour = "00";
    return {
      y: Number(map.year),
      m: Number(map.month),
      d: Number(map.day),
      hh: Number(map.hour),
      mm: Number(map.minute),
      ss: Number(map.second)
    };
  }

  function tzOffsetMs(utcDate, timeZone) {
    var p = zonedParts(utcDate, timeZone);
    return Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - utcDate.getTime();
  }

  function zonedTimeToUtc(y, m, d, hh, mm, timeZone) {
    var utc = Date.UTC(y, m - 1, d, hh, mm, 0);
    for (var i = 0; i < 4; i += 1) {
      var next = Date.UTC(y, m - 1, d, hh, mm, 0) - tzOffsetMs(new Date(utc), timeZone);
      if (next === utc) break;
      utc = next;
    }
    return new Date(utc);
  }

  function isValidTz(tz) {
    try {
      new Intl.DateTimeFormat("pl-PL", { timeZone: tz }).format(new Date());
      return true;
    } catch (err) {
      return false;
    }
  }

  function addDays(y, m, d, n) {
    var dt = new Date(Date.UTC(y, m - 1, d + n));
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
  }

  function todayParts(timeZone, now) {
    var p = zonedParts(now, timeZone);
    return { y: p.y, m: p.m, d: p.d };
  }

  function formatTime(date, timeZone) {
    if (!validDate(date)) return "—";
    return new Intl.DateTimeFormat("pl-PL", {
      timeZone: timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).format(date);
  }

  function formatDuration(ms) {
    var total = Math.max(0, Math.round(ms / 60000));
    var h = Math.floor(total / 60);
    var m = total % 60;
    if (h <= 0) return m + " min";
    if (m === 0) return h + " godz.";
    return h + " godz. " + m + " min";
  }

  function formatCountdown(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    if (h > 0) return h + " godz. " + m + " min";
    if (m > 0) return m + " min " + s + " s";
    return s + " s";
  }

  function formatDayLabel(parts, timeZone) {
    var noon = zonedTimeToUtc(parts.y, parts.m, parts.d, 12, 0, timeZone);
    return new Intl.DateTimeFormat("pl-PL", {
      timeZone: timeZone,
      weekday: "long",
      day: "numeric",
      month: "long"
    }).format(noon);
  }

  function formatCoord(lat, lon) {
    var ns = lat >= 0 ? "N" : "S";
    var ew = lon >= 0 ? "E" : "W";
    var num = function (n) { return Math.abs(n).toFixed(2).replace(".", ","); };
    return num(lat) + "° " + ns + ", " + num(lon) + "° " + ew;
  }

  function clean(s, max) {
    return String(s || "").replace(/\s+/g, " ").trim().slice(0, max || 80);
  }

  function placeId(p) {
    return Number(p.latitude).toFixed(2) + "," + Number(p.longitude).toFixed(2);
  }

  function normalizePlace(raw) {
    if (!raw) return null;
    var lat = Number(raw.latitude);
    var lon = Number(raw.longitude);
    var tz = raw.timezone || "Europe/Warsaw";
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
    if (!isValidTz(tz)) tz = "UTC";
    return {
      name: clean(raw.name) || "Miejsce",
      admin1: clean(raw.admin1, 80),
      country: clean(raw.country, 60),
      latitude: lat,
      longitude: lon,
      timezone: tz
    };
  }

  function loadStore() {
    try {
      var data = JSON.parse(localStorage.getItem(KEY) || "{}");
      var saved = Array.isArray(data.saved) ? data.saved.map(normalizePlace).filter(Boolean) : [];
      return { saved: saved, last: normalizePlace(data.last) };
    } catch (err) {
      return { saved: [], last: null };
    }
  }

  function persist() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ saved: state.saved, last: state.place }));
    } catch (err) { /* prywatny tryb albo pełny dysk */ }
  }

  function placeFromUrl() {
    var q = new URLSearchParams(location.search);
    if (!q.has("lat") || !q.has("lon")) return null;
    return normalizePlace({
      name: q.get("name") || "Miejsce z linku",
      country: q.get("country") || "",
      latitude: q.get("lat"),
      longitude: q.get("lon"),
      timezone: q.get("tz") || "UTC"
    });
  }

  function timesFor(parts, place) {
    var noon = zonedTimeToUtc(parts.y, parts.m, parts.d, 12, 0, place.timezone);
    return getSunTimes(noon, place.latitude, place.longitude);
  }

  function afterDark(tomorrow, now, tz) {
    var ft = function (d) { return formatTime(d, tz); };
    if (tomorrow && validDate(tomorrow.dawn) && tomorrow.dawn > now) {
      var end = validDate(tomorrow.sunrise) ? tomorrow.sunrise : tomorrow.dusk;
      return {
        kicker: "Najbliżej",
        title: "Niebieska poranna",
        sub: "Jutro " + ft(tomorrow.dawn) + "–" + ft(end) + " · za " + formatCountdown(tomorrow.dawn - now)
      };
    }
    if (tomorrow && validDate(tomorrow.sunrise) && tomorrow.sunrise > now) {
      return {
        kicker: "Najbliżej",
        title: "Wschód słońca",
        sub: "Jutro o " + ft(tomorrow.sunrise) + " · za " + formatCountdown(tomorrow.sunrise - now)
      };
    }
    if (tomorrow && validDate(tomorrow.goldenHourEnd) && !validDate(tomorrow.sunrise)) {
      return { kicker: "Najbliżej", title: "Dzień polarny", sub: "Jutro słońce też nie zachodzi." };
    }
    return { kicker: "Dziś", title: "Ciemno", sub: "Brak kolejnego wschodu w najbliższą dobę." };
  }

  function liveMessage(t, tomorrow, now, tz) {
    var ft = function (d) { return formatTime(d, tz); };
    var cd = function (ms) { return formatCountdown(ms); };
    var sunrise = validDate(t.sunrise) ? t.sunrise : null;
    var sunset = validDate(t.sunset) ? t.sunset : null;
    var dawn = validDate(t.dawn) ? t.dawn : null;
    var dusk = validDate(t.dusk) ? t.dusk : null;
    var gEnd = validDate(t.goldenHourEnd) ? t.goldenHourEnd : null;
    var g0 = validDate(t.goldenHour) ? t.goldenHour : null;

    if (!sunrise && !sunset && !dawn && !dusk) {
      return { kicker: "Dziś", title: "Noc polarna", sub: "Słońce zostaje głęboko pod horyzontem." };
    }
    if (!sunrise && !sunset && gEnd && g0) {
      if (now < gEnd || now >= g0) {
        var end = now < gEnd ? gEnd : (tomorrow && validDate(tomorrow.goldenHourEnd) ? tomorrow.goldenHourEnd : null);
        var tail = end ? " Poniżej 6° jeszcze " + cd(end - now) + ", do " + ft(end) + "." : "";
        return { kicker: "Teraz", title: "Słońce jest nisko", sub: "Nie zachodzi." + tail };
      }
      return {
        kicker: "Dziś",
        title: "Dzień polarny",
        sub: "Słońce nie zachodzi. Nisko zejdzie za " + cd(g0 - now) + ", od " + ft(g0) + "."
      };
    }
    if (!sunrise && !sunset && dawn && dusk) {
      if (now < dawn) {
        return { kicker: "Najbliżej", title: "Zmierzch cywilny", sub: "Zaczyna się za " + cd(dawn - now) + ". Słońce nie wzejdzie." };
      }
      if (now <= dusk) {
        return { kicker: "Teraz", title: "Tylko zmierzch", sub: "Słońce pod horyzontem. Światło jeszcze " + cd(dusk - now) + "." };
      }
      return afterDark(tomorrow, now, tz);
    }
    if (dawn && now < dawn) {
      var blueEnd = sunrise || dusk;
      return { kicker: "Najbliżej", title: "Niebieska poranna", sub: "Zaczyna się za " + cd(dawn - now) + " · " + ft(dawn) + "–" + ft(blueEnd) };
    }
    if (sunrise && now < sunrise) {
      return { kicker: "Teraz", title: "Niebieska poranna", sub: "Jeszcze " + cd(sunrise - now) + " · do " + ft(sunrise) };
    }
    if (sunrise && gEnd && now < gEnd) {
      return { kicker: "Teraz", title: "Złota poranna", sub: "Jeszcze " + cd(gEnd - now) + " · do " + ft(gEnd) };
    }
    if (sunrise && !gEnd && sunset && now < sunset) {
      return { kicker: "Teraz", title: "Miękkie światło", sub: "Słońce nie dojdzie do 6°. Zachód za " + cd(sunset - now) + "." };
    }
    if (g0 && now < g0) {
      return { kicker: "Najbliżej", title: "Złota wieczorna", sub: "Zaczyna się za " + cd(g0 - now) + " · " + ft(g0) + "–" + ft(sunset) };
    }
    if (sunset && now < sunset) {
      return { kicker: "Teraz", title: "Złota wieczorna", sub: "Jeszcze " + cd(sunset - now) + " · do " + ft(sunset) };
    }
    if (dusk && now < dusk) {
      return { kicker: "Teraz", title: "Niebieska wieczorna", sub: "Jeszcze " + cd(dusk - now) + " · do " + ft(dusk) };
    }
    return afterDark(tomorrow, now, tz);
  }

  function planMessage(t, tz, label) {
    var ft = function (d) { return formatTime(d, tz); };
    var sunrise = validDate(t.sunrise) ? t.sunrise : null;
    var sunset = validDate(t.sunset) ? t.sunset : null;
    var dawn = validDate(t.dawn) ? t.dawn : null;
    var dusk = validDate(t.dusk) ? t.dusk : null;
    var gEnd = validDate(t.goldenHourEnd) ? t.goldenHourEnd : null;
    var g0 = validDate(t.goldenHour) ? t.goldenHour : null;
    if (!sunrise && !sunset && gEnd && g0) {
      return { kicker: label, title: "Dzień polarny", sub: "Słońce nie zachodzi. Poniżej 6° od " + ft(g0) + " do " + ft(gEnd) + "." };
    }
    if (!sunrise && !sunset && dawn && dusk) {
      return { kicker: label, title: "Bez wschodu", sub: "Tylko zmierzch cywilny " + ft(dawn) + "–" + ft(dusk) + "." };
    }
    if (!sunrise && !sunset) {
      return { kicker: label, title: "Noc polarna", sub: "Słońce zostaje pod horyzontem." };
    }
    var extra = gEnd && g0
      ? "Złota " + ft(sunrise) + "–" + ft(gEnd) + " i " + ft(g0) + "–" + ft(sunset) + "."
      : "Słońce nie dojdzie do 6° — miękkie światło przez cały dzień.";
    return {
      kicker: label,
      title: ft(sunrise) + "–" + ft(sunset),
      sub: "Dzień trwa " + formatDuration(sunset - sunrise) + ". " + extra
    };
  }

  function statItems(t, tz) {
    var ft = function (d) { return validDate(d) ? formatTime(d, tz) : "—"; };
    var sunrise = validDate(t.sunrise) ? t.sunrise : null;
    var sunset = validDate(t.sunset) ? t.sunset : null;
    var dawn = validDate(t.dawn) ? t.dawn : null;
    var dusk = validDate(t.dusk) ? t.dusk : null;
    var gEnd = validDate(t.goldenHourEnd) ? t.goldenHourEnd : null;
    var g0 = validDate(t.goldenHour) ? t.goldenHour : null;
    var dayLen = "—";
    if (sunrise && sunset && sunset > sunrise) dayLen = formatDuration(sunset - sunrise);
    else if (!sunrise && !sunset && gEnd) dayLen = "24 godz.";
    else if (!sunrise && !sunset) dayLen = "bez wschodu";

    var goldM = "—";
    var goldE = "—";
    if (sunrise && sunset && gEnd && g0) {
      goldM = ft(sunrise) + "–" + ft(gEnd);
      goldE = ft(g0) + "–" + ft(sunset);
    } else if (sunrise && sunset) {
      goldM = ft(sunrise) + "–" + ft(sunset);
      goldE = "poniżej 6° cały dzień";
    } else if (!sunrise && gEnd && g0) {
      goldM = "od północy do " + ft(gEnd);
      goldE = "od " + ft(g0) + " do północy";
    }

    var blueM = "—";
    var blueE = "—";
    if (dawn && sunrise) blueM = ft(dawn) + "–" + ft(sunrise);
    else if (dawn && dusk && !sunrise) blueM = ft(dawn) + "–" + ft(dusk);
    if (sunset && dusk) blueE = ft(sunset) + "–" + ft(dusk);

    return [
      ["Wschód", sunrise ? ft(sunrise) : "nie wzejdzie"],
      ["Zachód", sunset ? ft(sunset) : "nie zachodzi"],
      ["Długość dnia", dayLen],
      ["Południe słoneczne", ft(t.solarNoon)],
      ["Złota poranna", goldM],
      ["Złota wieczorna", goldE],
      ["Niebieska poranna", blueM],
      ["Niebieska wieczorna", blueE]
    ];
  }

  function $(id) { return document.getElementById(id); }

  function setStatus(text, isError) {
    var node = $("search-status");
    node.textContent = text || "";
    if (isError) node.setAttribute("data-error", "true");
    else node.removeAttribute("data-error");
  }

  function clearResults() {
    var list = $("results");
    list.hidden = true;
    while (list.firstChild) list.removeChild(list.firstChild);
  }

  function showResults(rows) {
    var list = $("results");
    while (list.firstChild) list.removeChild(list.firstChild);
    rows.forEach(function (row) {
      var li = document.createElement("li");
      var btn = document.createElement("button");
      btn.type = "button";
      var name = document.createElement("span");
      name.className = "result-name";
      name.textContent = row.name;
      var meta = document.createElement("span");
      meta.className = "result-meta";
      meta.textContent = [row.admin1, row.country].filter(Boolean).join(", ");
      btn.appendChild(name);
      btn.appendChild(meta);
      btn.addEventListener("click", function () {
        $("query").value = row.name;
        clearResults();
        setStatus("");
        selectPlace(row);
      });
      li.appendChild(btn);
      list.appendChild(li);
    });
    list.hidden = false;
  }

  function selectPlace(raw) {
    var place = normalizePlace(raw);
    if (!place) {
      setStatus("To miejsce ma nieprawidłowe współrzędne.", true);
      return;
    }
    state.place = place;
    state.selected = 0;
    state.announced = "";
    persist();
    render();
  }

  function renderHeader() {
    var place = state.place;
    $("place-title").textContent = place.name;
    var bits = [place.admin1, place.country].filter(Boolean);
    var where = bits.join(", ");
    $("place-meta").textContent = (where ? where + " · " : "") + formatCoord(place.latitude, place.longitude);
    document.title = "Złota godzina · " + place.name;
  }

  function renderChips() {
    var box = $("chips");
    while (box.firstChild) box.removeChild(box.firstChild);
    var current = placeId(state.place);
    PRESETS.forEach(function (row) {
      var place = { name: row[0], latitude: row[1], longitude: row[2], timezone: "Europe/Warsaw", country: "Polska" };
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = place.name;
      var on = placeId(place) === current;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.addEventListener("click", function () { selectPlace(place); });
      box.appendChild(btn);
    });
  }

  function renderDays() {
    var box = $("days");
    while (box.firstChild) box.removeChild(box.firstChild);
    var tz = state.place.timezone;
    state.days.forEach(function (parts, index) {
      var noon = zonedTimeToUtc(parts.y, parts.m, parts.d, 12, 0, tz);
      var weekday = new Intl.DateTimeFormat("pl-PL", { timeZone: tz, weekday: "short" }).format(noon);
      var dm = new Intl.DateTimeFormat("pl-PL", { timeZone: tz, day: "numeric", month: "short" }).format(noon);
      if (index === 0) weekday = "dziś";
      if (index === 1) weekday = "jutro";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.dataset.i = String(index);
      var selected = index === state.selected;
      btn.setAttribute("aria-selected", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
      var strong = document.createElement("strong");
      strong.textContent = weekday;
      var small = document.createElement("small");
      small.textContent = dm;
      btn.appendChild(strong);
      btn.appendChild(small);
      btn.addEventListener("click", function () {
        state.selected = index;
        renderDays();
        renderDetail(new Date());
        var again = box.querySelector('[data-i="' + index + '"]');
        if (again) again.focus();
      });
      box.appendChild(btn);
    });
  }

  function paintBand(track, a, b, kind) {
    if (!validDate(a) || !validDate(b)) return;
    var start = Math.max(a.getTime(), state.dayStart.getTime());
    var end = Math.min(b.getTime(), state.dayEnd.getTime());
    if (end <= start) return;
    var span = state.dayEnd.getTime() - state.dayStart.getTime();
    var seg = document.createElement("span");
    seg.className = "seg " + kind;
    seg.style.left = ((start - state.dayStart.getTime()) / span) * 100 + "%";
    seg.style.width = ((end - start) / span) * 100 + "%";
    track.appendChild(seg);
  }

  function renderTrack(times) {
    var track = $("track");
    while (track.firstChild) track.removeChild(track.firstChild);
    var sunrise = validDate(times.sunrise) ? times.sunrise : null;
    var sunset = validDate(times.sunset) ? times.sunset : null;
    var dawn = validDate(times.dawn) ? times.dawn : null;
    var dusk = validDate(times.dusk) ? times.dusk : null;
    var gEnd = validDate(times.goldenHourEnd) ? times.goldenHourEnd : null;
    var g0 = validDate(times.goldenHour) ? times.goldenHour : null;
    if (sunrise && sunset) {
      if (dawn) paintBand(track, dawn, sunrise, "blue");
      if (dusk) paintBand(track, sunset, dusk, "blue");
      if (gEnd && g0 && gEnd > sunrise && g0 < sunset && gEnd < g0) {
        paintBand(track, sunrise, gEnd, "gold");
        paintBand(track, gEnd, g0, "day");
        paintBand(track, g0, sunset, "gold");
      } else {
        paintBand(track, sunrise, sunset, "gold");
      }
    } else if (dawn && dusk) {
      paintBand(track, dawn, dusk, "blue");
    } else if (gEnd && g0 && gEnd < g0) {
      paintBand(track, state.dayStart, gEnd, "gold");
      paintBand(track, gEnd, g0, "day");
      paintBand(track, g0, state.dayEnd, "gold");
    }
    updateNowMarker();
    var scale = $("scale");
    while (scale.firstChild) scale.removeChild(scale.firstChild);
    var parts = state.days[state.selected];
    [0, 6, 12, 18, 24].forEach(function (hour) {
      var span = document.createElement("span");
      span.textContent = String(hour);
      var left = hour === 24 ? 100 : ((zonedTimeToUtc(parts.y, parts.m, parts.d, hour, 0, state.place.timezone) - state.dayStart) / (state.dayEnd - state.dayStart)) * 100;
      span.style.left = left + "%";
      scale.appendChild(span);
    });
  }

  function updateNowMarker() {
    var track = $("track");
    var old = track.querySelector(".now");
    if (old) old.remove();
    if (state.selected !== 0 || !state.dayStart || !state.dayEnd) return;
    var now = Date.now();
    var span = state.dayEnd.getTime() - state.dayStart.getTime();
    var p = ((now - state.dayStart.getTime()) / span) * 100;
    if (p < 0 || p > 100) return;
    var mark = document.createElement("span");
    mark.className = "now";
    mark.style.left = p + "%";
    track.appendChild(mark);
  }

  function renderStats(times) {
    var dl = $("stats");
    while (dl.firstChild) dl.removeChild(dl.firstChild);
    statItems(times, state.place.timezone).forEach(function (row) {
      var wrap = document.createElement("div");
      var dt = document.createElement("dt");
      dt.textContent = row[0];
      var dd = document.createElement("dd");
      dd.textContent = row[1];
      wrap.appendChild(dt);
      wrap.appendChild(dd);
      dl.appendChild(wrap);
    });
  }

  function applyHero(msg) {
    $("hero-kicker").textContent = msg.kicker;
    $("hero-title").textContent = msg.title;
    $("hero-sub").textContent = msg.sub;
    var spoken = msg.title + ". " + msg.sub;
    if (state.announced !== msg.title) {
      state.announced = msg.title;
      $("hero-live").textContent = spoken;
    }
  }

  function renderDetail(now) {
    var place = state.place;
    var parts = state.days[state.selected];
    var next = addDays(parts.y, parts.m, parts.d, 1);
    state.dayStart = zonedTimeToUtc(parts.y, parts.m, parts.d, 0, 0, place.timezone);
    state.dayEnd = zonedTimeToUtc(next.y, next.m, next.d, 0, 0, place.timezone);
    var times = timesFor(parts, place);
    var tomorrow = timesFor(next, place);
    var msg = state.selected === 0
      ? liveMessage(times, tomorrow, now, place.timezone)
      : planMessage(times, place.timezone, formatDayLabel(parts, place.timezone));
    applyHero(msg);
    renderTrack(times);
    renderStats(times);
  }

  function updateHero(now) {
    if (state.selected !== 0) return;
    var place = state.place;
    var parts = state.days[0];
    var next = addDays(parts.y, parts.m, parts.d, 1);
    applyHero(liveMessage(timesFor(parts, place), timesFor(next, place), now, place.timezone));
  }

  function renderSaved() {
    var list = $("saved");
    var empty = $("saved-empty");
    while (list.firstChild) list.removeChild(list.firstChild);
    empty.hidden = state.saved.length > 0;
    state.saved.forEach(function (place, index) {
      var li = document.createElement("li");
      var pick = document.createElement("button");
      pick.type = "button";
      pick.className = "pick";
      var label = place.name;
      if (place.country) label += " · " + place.country;
      pick.textContent = label;
      pick.addEventListener("click", function () { selectPlace(place); });
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove ghost";
      remove.textContent = "Usuń";
      remove.setAttribute("aria-label", "Usuń " + place.name);
      remove.addEventListener("click", function () {
        state.saved.splice(index, 1);
        persist();
        renderSaved();
        updateFav();
      });
      li.appendChild(pick);
      li.appendChild(remove);
      list.appendChild(li);
    });
  }

  function updateFav() {
    var btn = $("fav");
    var on = state.saved.some(function (p) { return placeId(p) === placeId(state.place); });
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.textContent = on ? "Zapisane" : "Zapisz miejsce";
  }

  function render() {
    var now = new Date();
    var today = todayParts(state.place.timezone, now);
    state.days = [];
    for (var i = 0; i < 7; i += 1) state.days.push(addDays(today.y, today.m, today.d, i));
    state.todayKey = today.y + "-" + today.m + "-" + today.d;
    renderHeader();
    renderChips();
    renderDays();
    renderDetail(now);
    renderSaved();
    updateFav();
  }

  function tick() {
    if (!state.place) return;
    var now = new Date();
    var today = todayParts(state.place.timezone, now);
    var key = today.y + "-" + today.m + "-" + today.d;
    if (key !== state.todayKey) {
      state.selected = 0;
      state.announced = "";
      render();
      return;
    }
    if (state.selected === 0) {
      updateHero(now);
      updateNowMarker();
    }
  }

  async function search(query) {
    var q = clean(query, 80);
    var gen = ++searchGen;
    if (searchAbort) searchAbort.abort();
    if (q.length < 2) {
      clearResults();
      setStatus(q ? "Wpisz co najmniej 2 znaki." : "", false);
      return;
    }
    if (navigator.onLine === false) {
      clearResults();
      setStatus("Jesteś offline. Wybierz miasto z listy albo zapisane miejsce.", true);
      return;
    }
    searchAbort = new AbortController();
    var signal = searchAbort.signal;
    setStatus("Szukam miejscowości…", false);
    try {
      var url = "https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(q) + "&count=6&language=pl&format=json";
      var res = await fetch(url, { signal: signal });
      if (gen !== searchGen) return;
      if (!res.ok) throw new Error("status " + res.status);
      var data = await res.json();
      if (gen !== searchGen) return;
      var rows = (data.results || []).map(normalizePlace).filter(Boolean);
      if (!rows.length) {
        clearResults();
        setStatus("Brak wyników dla „" + q + "”.", true);
        return;
      }
      setStatus("", false);
      showResults(rows);
    } catch (err) {
      if (gen !== searchGen) return;
      if (err && err.name === "AbortError") return;
      clearResults();
      setStatus("Nie udało się wyszukać miejscowości. Sprawdź połączenie albo wybierz miasto z listy.", true);
    }
  }

  function init() {
    var stored = loadStore();
    state.saved = stored.saved;
    state.place = placeFromUrl() || stored.last || normalizePlace({
      name: "Warszawa",
      country: "Polska",
      latitude: 52.2297,
      longitude: 21.0122,
      timezone: "Europe/Warsaw"
    });

    $("search-form").addEventListener("submit", function (event) {
      event.preventDefault();
      if (searchTimer) clearTimeout(searchTimer);
      search($("query").value);
    });

    $("query").addEventListener("input", function () {
      if (searchTimer) clearTimeout(searchTimer);
      var value = $("query").value;
      searchTimer = setTimeout(function () { search(value); }, 400);
    });

    $("days").addEventListener("keydown", function (event) {
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      var dir = event.key === "ArrowRight" ? 1 : -1;
      state.selected = (state.selected + dir + 7) % 7;
      renderDays();
      renderDetail(new Date());
      var btn = $("days").querySelector('[data-i="' + state.selected + '"]');
      if (btn) btn.focus();
    });

    $("geo").addEventListener("click", function () {
      if (!navigator.geolocation) {
        setStatus("Ta przeglądarka nie udostępnia lokalizacji.", true);
        return;
      }
      var btn = $("geo");
      btn.disabled = true;
      setStatus("Odczytuję lokalizację…", false);
      navigator.geolocation.getCurrentPosition(function (pos) {
        btn.disabled = false;
        setStatus("", false);
        var tz = "UTC";
        try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (err) { tz = "UTC"; }
        selectPlace({
          name: "Moja lokalizacja",
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          timezone: tz
        });
      }, function (err) {
        btn.disabled = false;
        var msg = "Nie udało się odczytać lokalizacji. Wybierz miasto z listy.";
        if (err && err.code === 1) msg = "Brak zgody na lokalizację. Wybierz miasto z listy albo wyszukaj.";
        if (err && err.code === 3) msg = "Lokalizacja nie odpowiedziała w porę. Wybierz miasto z listy.";
        setStatus(msg, true);
      }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 });
    });

    $("fav").addEventListener("click", function () {
      var id = placeId(state.place);
      var idx = -1;
      state.saved.forEach(function (p, i) { if (placeId(p) === id) idx = i; });
      if (idx >= 0) state.saved.splice(idx, 1);
      else state.saved.unshift(state.place);
      if (state.saved.length > 12) state.saved.length = 12;
      persist();
      renderSaved();
      updateFav();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") clearResults();
    });

    render();
    setInterval(tick, 1000);
  }

  init();
})();

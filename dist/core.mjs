// Core query parser, demo fixtures, warning filter, and Open-Meteo API helpers.
export const DEMO_CLOCK = '2026-10-24T06:00:00Z';

export const LOCATIONS = Object.freeze([
  { id: 'jayal', name: 'Jayal', hi: 'जायल', district: 'Nagaur', lat: 27.214, lon: 74.184, subtitle: 'Nagaur district · Rajasthan' },
  { id: 'nagaur', name: 'Nagaur', hi: 'नागौर', district: 'Nagaur', lat: 27.202, lon: 73.733, subtitle: 'Rajasthan' },
  { id: 'puri', name: 'Puri', hi: 'पुरी', district: 'Puri', lat: 19.813, lon: 85.831, subtitle: 'Coastal Odisha · warning exercise' },
  { id: 'gopalpur', name: 'Gopalpur', hi: 'गोपालपुर', district: 'Ganjam', lat: 19.258, lon: 84.906, subtitle: 'Ganjam district · Odisha' },
]);

const n = (v, min = -Infinity, max = Infinity) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;

const validDate = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value + 'T00:00:00Z')) &&
  new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;

const validTime = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value) &&
  validDate(value.slice(0, 10));

const pad = (v) => String(v).padStart(2, '0');

const indiaDate = (input) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(input));

const plusDays = (date, count) =>
  new Date(Date.parse(date + 'T00:00:00Z') + count * 86400000).toISOString().slice(0, 10);

const queryDefaults = (id) => ({
  variable: 'unsupported',
  period: 'today',
  locationId: id,
  needsClarification: false,
});

const knownAliases = [
  ...LOCATIONS.map((l) => [l.id, [l.name.toLowerCase(), l.hi]]),
  ['jayal', ['jayel']],
];

export function parseQuery(text, selectedLocationId = 'jayal') {
  const original = String(text ?? '').trim();
  const q = original.toLowerCase();
  const result = queryDefaults(selectedLocationId);

  if (!q) {
    return {
      ...result,
      needsClarification: true,
      message: 'Ask about rain, temperature, wind, or the difference between weather and climate.',
    };
  }

  if (/\bsafe\b|\bevacuate\b|\bswim\b|\bsail\b|\bfly\b|\btravel\b|सुरक्षित|खतरा|निकासी|तैर|यात्रा/.test(q)) {
    return {
      ...result,
      needsClarification: true,
      message: 'This app cannot decide whether travel, swimming or evacuation is safe. Consult current official warnings and local authority instructions.',
    };
  }

  if (/\bat\s+\d{1,2}(?::\d{2})?(?:\s*[ap]m)?\b|\b\d{1,2}\s*[ap]m\b|\b\d{1,2}:\d{2}\b|[0-9०-९]+\s*बजे/.test(q)) {
    return {
      ...result,
      needsClarification: true,
      message: 'Specific clock-time questions are not supported. Choose a daily forecast or the next 48 hours.',
    };
  }

  if (/\b(?:after|past|previous|last)\b|हुई|था|थी|बीते|पिछले/.test(q) && !/climate|जलवायु/.test(q)) {
    return {
      ...result,
      needsClarification: true,
      message: 'This app supplies short-term forecasts, not historical weather. Ask about today, tomorrow or the next two days.',
    };
  }

  const numberedDays = [...q.matchAll(/(\d+)\s*(?:days?|दिन|दिनों)/g)];
  if (numberedDays.some((match) => Number(match[1]) !== 2)) {
    return {
      ...result,
      needsClarification: true,
      message: 'Only today, tomorrow, the next two days, or the next 48 hours are supported.',
    };
  }

  if ([...q.matchAll(/(\d+)\s*(?:hours?|घंटे|घंटों)/g)].some((match) => Number(match[1]) !== 48)) {
    return {
      ...result,
      needsClarification: true,
      message: 'Hourly requests currently support the next 48 hours only.',
    };
  }

  if (/\bin (?:two|2) days\b|next\s*(?:one|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty)\s*days|अगले\s*(?:तीन|चार|पांच|पाँच|छह|सात|आठ|नौ|दस)\s*दिन/.test(q)) {
    return {
      ...result,
      needsClarification: true,
      message: 'Please choose today, tomorrow, the next two days, or the next 48 hours.',
    };
  }

  if (/\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b|जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर/.test(q) && !/climate|जलवायु/.test(q)) {
    return {
      ...result,
      needsClarification: true,
      message: 'Calendar-date requests are not supported here. Ask about today, tomorrow, the next two days, or the next 48 hours.',
    };
  }

  if (/\b48\s*(?:h|hours?)\b|अगले\s*48|अगले\s*४८/.test(q)) {
    result.period = '48h';
  } else if (/today\s*(?:and|&)\s*tomorrow|आज\s*(?:और|व)\s*कल|next\s*(?:two|2)\s*days|two\s*days|अगले\s*(?:दो|2|२)\s*दिन|दो\s*दिन/.test(q)) {
    result.period = 'two-days';
  } else if (/\btomorrow\b|\bkal\b|कल/.test(q)) {
    result.period = 'tomorrow';
  }

  if (/climate|जलवायु/.test(q)) {
    result.variable = 'climate';
  } else if (/rain|precipitation|बारिश|बरसात|वर्षा|barish|baarish/.test(q)) {
    result.variable = 'rain';
  } else if (/temperature|\bhot\b|\bcold\b|heat|तापमान|गर्मी|ठंड|garmi/.test(q)) {
    result.variable = 'temperature';
  } else if (/wind|हवा|पवन|hawa/.test(q)) {
    result.variable = 'wind';
  } else if (/weather|मौसम|mausam/.test(q)) {
    result.variable = 'temperature';
  }

  if (result.variable === 'climate' && /trend|average|normal|projection|change|warming|statistics|\d{4}|औसत|बदलाव|रुझान/.test(q)) {
    return {
      ...result,
      needsClarification: true,
      message: 'This demo explains weather and climate definitions only. Local climate trends require a named long-term dataset, period and analysis; none is connected here.',
    };
  }

  const matches = new Set();
  for (const [id, aliases] of knownAliases) {
    for (const alias of aliases) {
      const found = /^[a-z]+$/.test(alias)
        ? new RegExp('\\b' + alias + '\\b').test(q)
        : q.includes(alias);
      if (found) matches.add(id);
    }
  }

  if (matches.size > 1) {
    return {
      ...result,
      needsClarification: true,
      message: 'Your question names more than one location. Choose one location and ask again.',
    };
  }

  if (matches.size === 1) {
    result.locationId = [...matches][0];
  }

  // Keep out-of-range time requests explicit instead of falling back to today's weather.
  if (
    /\b(?:later|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/]\d{1,2}(?:[/]\d{2,4})?|yesterday|last\s+(?:week|month|year)|next\s+(?:week|month|year)|(?:next\s*)?(?:three|four|five|seven|ten|[3-9])\s*days|पिछले|अगले\s*(?:हफ्ते|सप्ताह|महीने)|परसों/.test(q) &&
    result.variable !== 'climate'
  ) {
    return {
      ...result,
      needsClarification: true,
      message: 'This demo supports today, tomorrow, the next two days, or the next 48 hours. Please choose one of these windows.',
    };
  }

  // Check location prepositions followed by unknown place names.
  const locationPhrase = q.match(/\b(?:in|at|over|near|for)\s+([a-z][a-z\s-]*?)(?=\s+(?:today|tomorrow|tonight|next|during|for|in|over|at|will|is|the|on|within)\b|[?.!,]|$)/);
  if (locationPhrase) {
    const phrase = locationPhrase[1].trim();
    const common = /^(?:the\s+)?(?:next|today|tomorrow|two days|48 hours|rain|wind|temperature|weather|me|us|my (?:location|village|city)|this (?:location|village|city))$/;
    const recognized =
      [...knownAliases].some(([, a]) => a.some((s) => phrase.includes(s))) ||
      phrase === String(selectedLocationId).toLowerCase();
    if (!recognized && !common.test(phrase)) {
      return {
        ...result,
        needsClarification: true,
        message: 'I could not verify the named place. Select it with Find a place, then ask without repeating the place name.',
      };
    }
  }

  // Also catch bare capitalized place names (e.g. 'Jaipur rain tomorrow').
  if (!matches.size) {
    const allowed = new Set([
      'will', 'what', 'how', 'is', 'does', 'do', 'tell', 'please', 'can', 'could',
      'show', 'give', 'i', 'rain', 'wind', 'temperature', 'weather', 'climate',
      'today', 'tomorrow', 'next', 'the', 'in', 'at', 'for', 'my', 'english',
      'hindi', 'it', 'and', 'explain',
    ]);
    const unknownCapitalized = (original.match(/\b[A-Z][a-z]{2,}\b/g) || [])
      .filter((word) => !allowed.has(word.toLowerCase()));
    const bareBefore = q.match(/^([a-z][a-z -]+?)\s+(?:weather|rain|temperature|wind)\b/);
    const bareAfter = q.match(/\b(?:weather|rain|temperature|wind)\s+([a-z][a-z -]*?)(?=\s+(?:today|tomorrow|next)\b|[?.!]|$)/);
    const generic = new Set([
      ...allowed, 'going', 'to', 'be', 'expected', 'forecast', 'forecasting',
      'likely', 'any', 'there', 'a', 'an', 'chance', 'chances', 'of', 'about',
      'with', 'speed', 'much', 'maximum', 'minimum', 'max', 'min', 'like',
      'this', 'location', 'over', 'near',
    ]);
    const suspiciousBare = [bareBefore?.[1], bareAfter?.[1]]
      .filter(Boolean)
      .some((phrase) => phrase.split(/[ -]+/).some((word) => !generic.has(word)));

    if (unknownCapitalized.length || (suspiciousBare && result.variable !== 'climate')) {
      return {
        ...result,
        needsClarification: true,
        message: 'I could not verify the named place. Select it with Find a place, then ask without repeating the place name.',
      };
    }
  }

  // Catch unknown Hindi place names before में/मे.
  const hindiPlace = q.match(/(?:^|\s)([^\s]+)\s+(?:में|मे)\s/);
  if (hindiPlace && !matches.size && !/^(?:दिन|दिनों|घंटे|घंटों|मौसम|जलवायु|भारत|गर्मी|सर्दी)$/.test(hindiPlace[1])) {
    return {
      ...result,
      needsClarification: true,
      message: 'जगह की पुष्टि नहीं हुई। पहले Find a place से जगह चुनें, फिर जगह का नाम दोहराए बिना पूछें।',
    };
  }

  if (result.variable === 'unsupported') {
    return {
      ...result,
      needsClarification: true,
      message: 'This app handles rain, temperature, wind, and weather-versus-climate questions. Please choose one.',
    };
  }

  return result;
}

export function getDemoForecast(locationId = 'jayal') {
  const coastal = locationId === 'puri' || locationId === 'gopalpur';
  const rain = coastal ? [82, 76, 48] : [18, 32, 12];

  const daily = rain.map((p, i) => ({
    date: plusDays('2026-10-24', i),
    tempMax: coastal ? 29 + i : 33 + i,
    tempMin: coastal ? 25 : 21 + i,
    rainProbability: p,
    rainMm: coastal ? [42, 27, 8][i] : [0.2, 1.8, 0][i],
    windMax: coastal ? [55, 42, 24][i] : [16, 18, 14][i],
  }));

  const hourly = Array.from({ length: 72 }, (_, i) => {
    const d = daily[Math.floor(i / 24)];
    const hour = i % 24;
    return {
      time: d.date + 'T' + pad(hour) + ':00',
      temperature: Math.round((d.tempMin + (d.tempMax - d.tempMin) * (1 + Math.sin(((hour - 8) * Math.PI) / 12)) / 2) * 10) / 10,
      rainProbability: d.rainProbability,
      rainMm: Math.round((d.rainMm / 24) * 10) / 10,
      wind: d.windMax,
    };
  });

  return {
    source: 'Demo fixture',
    mode: 'demo',
    retrievedAt: DEMO_CLOCK,
    issuedAt: '2026-10-24T00:00:00Z',
    timezone: 'Asia/Kolkata',
    daily,
    hourly,
  };
}

export const WARNING_TEXT =
  'TRAINING EXERCISE ONLY. Cyclonic weather is expected over Puri district during the exercise validity period. Follow instructions from the district administration. Do not enter the sea. This is a sample demo message, not an official warning.';

export function getScenarioWarning(scenario = 'clear') {
  if (scenario === 'clear') return null;
  if (!['cyclone', 'expired', 'cancelled'].includes(scenario)) return null;

  return {
    id: 'EXERCISE-PURI-001',
    district: 'Puri',
    issuedAt: '2026-10-24T03:00:00Z',
    expiresAt: scenario === 'expired' ? '2026-10-24T05:00:00Z' : '2026-10-25T06:00:00Z',
    status: 'Exercise',
    msgType: scenario === 'cancelled' ? 'Cancel' : 'Alert',
    references: scenario === 'cancelled' ? ['EXERCISE-PURI-001'] : [],
    severity: 'Severe',
    headline: 'Cyclone warning exercise',
    source: 'Demo scenario',
    text: WARNING_TEXT,
  };
}

export function activeWarnings(warnings, district, at = DEMO_CLOCK) {
  const list = warnings.filter(Boolean);
  const now = Date.parse(at);
  if (!Number.isFinite(now) || !district) return [];

  const cancellations = new Set(
    list
      .filter((w) => w.msgType === 'Cancel' && Number.isFinite(Date.parse(w.issuedAt)) && Date.parse(w.issuedAt) <= now)
      .flatMap((w) => [w.id, ...(w.references || [])])
  );

  return list.filter(
    (w) =>
      w.district === district &&
      w.msgType !== 'Cancel' &&
      !cancellations.has(w.id) &&
      Number.isFinite(Date.parse(w.issuedAt)) &&
      Number.isFinite(Date.parse(w.expiresAt)) &&
      Date.parse(w.issuedAt) <= now &&
      now < Date.parse(w.expiresAt)
  );
}

export function selectForecast(forecast, query, now = DEMO_CLOCK) {
  const today = indiaDate(now);
  const period = query.period || 'today';

  if (period === '48h') {
    const start = new Date(now);
    const end = new Date(start.getTime() + 48 * 3600000);
    // Open-Meteo hourly precipitation values cover the preceding hour.
    // Include only complete future hourly intervals.
    const parseTime = (time) => Date.parse(time.length === 16 ? time + ':00+05:30' : time);
    const hourly = forecast.hourly.filter((h) => {
      const t = parseTime(h.time);
      return t - 3600000 >= start.getTime() && t <= end.getTime();
    });

    return {
      period,
      daily: [],
      hourly,
      windowStart: start.toISOString(),
      windowEnd: end.toISOString(),
      coverageStart: hourly.length ? new Date(parseTime(hourly[0].time) - 3600000).toISOString() : null,
      coverageEnd: hourly.length ? new Date(parseTime(hourly.at(-1).time)).toISOString() : null,
      coverageHours: hourly.length,
      hourlySemantics: 'complete preceding-hour intervals',
    };
  }

  const first = period === 'tomorrow' ? plusDays(today, 1) : today;
  const last = period === 'two-days' ? plusDays(first, 1) : first;

  return {
    period,
    daily: forecast.daily.filter((d) => d.date >= first && d.date <= last),
    hourly: [],
    windowStart: first,
    windowEnd: last,
  };
}

export function normalizeForecast(data, retrievedAt = new Date().toISOString()) {
  if (!data || !data.daily || !Array.isArray(data.daily.time) || !data.hourly || !Array.isArray(data.hourly.time)) {
    throw new Error('The forecast service returned an incomplete response.');
  }

  const d = data.daily;
  const h = data.hourly;

  if (d.time.some((date) => !validDate(date)) || h.time.some((time) => !validTime(time))) {
    throw new Error('The forecast service returned invalid dates or times.');
  }

  if (data.timezone && data.timezone !== 'Asia/Kolkata' && data.timezone !== 'Asia/Calcutta') {
    throw new Error('The forecast service returned an unexpected timezone.');
  }

  const daily = d.time.map((date, i) => ({
    date,
    tempMax: n(d.temperature_2m_max?.[i], -100, 70),
    tempMin: n(d.temperature_2m_min?.[i], -100, 70),
    rainProbability: n(d.precipitation_probability_max?.[i], 0, 100),
    rainMm: n(d.precipitation_sum?.[i], 0),
    windMax: n(d.wind_speed_10m_max?.[i], 0),
  }));

  const hourly = h.time.map((time, i) => ({
    time,
    temperature: n(h.temperature_2m?.[i], -100, 70),
    rainProbability: n(h.precipitation_probability?.[i], 0, 100),
    rainMm: n(h.precipitation?.[i], 0),
    wind: n(h.wind_speed_10m?.[i], 0),
  }));

  if (!daily.length || !hourly.length) {
    throw new Error('No forecast times were supplied.');
  }

  return {
    source: 'Open-Meteo numerical forecast',
    mode: 'live',
    retrievedAt,
    issuedAt: null,
    timezone: data.timezone || 'Asia/Kolkata',
    daily,
    hourly,
  };
}

async function fetchJson(url, signal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  const abort = () => controller.abort();

  if (signal?.aborted) {
    clearTimeout(timeout);
    throw new Error('Request cancelled.');
  }

  signal?.addEventListener('abort', abort, { once: true });

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error('Data service returned HTTP ' + response.status + '.');
    }
    return await response.json();
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('The data request timed out or was cancelled. Please retry.');
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export async function fetchLiveForecast(location, { signal } = {}) {
  const l = typeof location === 'string' ? LOCATIONS.find((x) => x.id === location) : location;
  if (!l || !Number.isFinite(l.lat) || !Number.isFinite(l.lon)) {
    throw new Error('Choose a confirmed location first.');
  }

  const params = new URLSearchParams({
    latitude: String(l.lat),
    longitude: String(l.lon),
    timezone: 'Asia/Kolkata',
    forecast_days: '4',
    hourly: 'temperature_2m,precipitation_probability,precipitation,wind_speed_10m',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max',
    wind_speed_unit: 'kmh',
    temperature_unit: 'celsius',
    precipitation_unit: 'mm',
  });

  return normalizeForecast(await fetchJson('https://api.open-meteo.com/v1/forecast?' + params, signal));
}

export async function geocodeLocation(query, { signal } = {}) {
  const name = String(query).trim();
  if (name.length < 2) {
    throw new Error('Enter at least two letters.');
  }

  const params = new URLSearchParams({
    name,
    count: '10',
    language: 'en',
    format: 'json',
    countryCode: 'IN',
  });

  const data = await fetchJson('https://geocoding-api.open-meteo.com/v1/search?' + params, signal);

  return (data.results || [])
    .filter((p) => p.country_code === 'IN')
    .slice(0, 5)
    .map((p) => ({
      id: 'geo-' + p.id,
      name: p.name,
      hi: p.name,
      district: null,
      lat: p.latitude,
      lon: p.longitude,
      subtitle: [p.admin2, p.admin1, p.country].filter(Boolean).join(' · '),
      warningDistrictVerified: false,
    }));
}

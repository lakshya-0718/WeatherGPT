import {
  LOCATIONS,
  DEMO_CLOCK,
  parseQuery,
  getDemoForecast,
  getScenarioWarning,
  activeWarnings,
  selectForecast,
  fetchLiveForecast,
  geocodeLocation,
} from './core.mjs';

const $ = (id) => document.getElementById(id);

const escapeHTML = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

const state = {
  mode: 'demo',
  location: LOCATIONS[0],
  language: 'en',
  scenario: 'clear',
  forecast: null,
  forecastLocation: null,
  messages: [],
  loading: false,
  request: 0,
  controller: null,
};

let recognition = null;
let toastTimer;

const finite = (value) => typeof value === 'number' && Number.isFinite(value);
const value = (v, unit = '') =>
  finite(v) ? `${Number.isInteger(v) ? v : v.toFixed(1)}${unit}` : 'Not supplied';

const now = () => (state.mode === 'demo' ? DEMO_CLOCK : new Date().toISOString());
const locale = (lang) => (lang === 'hi' ? 'hi-IN' : 'en-IN');

const formatTime = (iso, lang = 'en') =>
  iso
    ? new Intl.DateTimeFormat(locale(lang), {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      }).format(new Date(iso)) + ' IST'
    : 'Not supplied';

const formatDay = (date, lang = 'en') =>
  new Intl.DateTimeFormat(locale(lang), {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(date + 'T00:00:00+05:30'));

const locations = [...LOCATIONS];

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $('toast').hidden = true;
  }, 5500);
}

function fillLocations() {
  $('location').replaceChildren(
    ...locations.map((l) => {
      const option = document.createElement('option');
      option.value = l.id;
      option.textContent = l.name + (l.district ? ' · ' + l.district : '');
      return option;
    })
  );
  $('location').value = state.location.id;
}

function getWarnings() {
  return state.mode === 'demo'
    ? activeWarnings([getScenarioWarning(state.scenario)], state.location.district, DEMO_CLOCK)
    : [];
}

function warningHTML(w, inline = false) {
  if (inline) {
    return (
      `<div class="inline-warning">` +
      `<strong>TRAINING SCENARIO · NOT AN OFFICIAL OR LIVE ALERT</strong>` +
      `<pre>${escapeHTML(w.text)}</pre>` +
      `<small>Original demo text · ${escapeHTML(w.district)} district · valid until ${escapeHTML(formatTime(w.expiresAt))}</small>` +
      `</div>`
    );
  }

  return (
    `<section class="warning" role="status" aria-label="Synthetic exercise warning">` +
    `<header>` +
    `<div><span class="eyebrow">WARNING FIRST / TRAINING SCENARIO ONLY</span>` +
    `<h2>Cyclone alert exercise · ${escapeHTML(w.district)} district</h2></div>` +
    `<span class="warning-pill">NOT A LIVE ALERT</span>` +
    `</header>` +
    `<div class="warning-original">${escapeHTML(w.text)}</div>` +
    `<p>Original demo text, unchanged. Issued ${escapeHTML(formatTime(w.issuedAt))}; expires ${escapeHTML(formatTime(w.expiresAt))}. Scenario clock: ${escapeHTML(formatTime(DEMO_CLOCK))}.</p>` +
    `<p>For real warnings: <a href="https://mausam.imd.gov.in/" target="_blank" rel="noopener noreferrer">IMD ↗</a> · <a href="https://sachet.ndma.gov.in/" target="_blank" rel="noopener noreferrer">NDMA Sachet ↗</a></p>` +
    `</section>`
  );
}

function renderWarnings() {
  const region = $('warning-region');
  if (state.mode === 'live') {
    region.innerHTML =
      '<div class="warning-neutral warning-unknown"><strong>Official warning feed not connected — status unknown.</strong> A model forecast cannot establish whether an official warning exists. Check <a href="https://mausam.imd.gov.in/" target="_blank" rel="noopener noreferrer">IMD ↗</a> or <a href="https://sachet.ndma.gov.in/" target="_blank" rel="noopener noreferrer">NDMA Sachet ↗</a>.</div>';
    return;
  }

  const warnings = getWarnings();
  if (warnings.length) {
    region.innerHTML = warnings.map((w) => warningHTML(w)).join('');
    return;
  }

  const reason =
    state.scenario === 'expired'
      ? 'The demo alert has expired at the fixed scenario clock.'
      : state.scenario === 'cancelled'
        ? 'The demo alert was cancelled.'
        : state.scenario === 'cyclone'
          ? 'The Puri exercise warning does not match the selected district.'
          : 'The routine scenario contains no alert.';

  region.innerHTML = `<div class="warning-neutral"><strong>Exercise state:</strong> ${escapeHTML(reason)} This is not information about current official warnings.</div>`;
}

function renderNotice() {
  $('demo-mode').classList.toggle('selected', state.mode === 'demo');
  $('live-mode').classList.toggle('selected', state.mode === 'live');
  $('demo-mode').setAttribute('aria-pressed', String(state.mode === 'demo'));
  $('live-mode').setAttribute('aria-pressed', String(state.mode === 'live'));
  $('scenario').disabled = state.mode === 'live';
  $('notify').disabled = state.mode === 'live';

  $('mode-notice').innerHTML =
    state.mode === 'demo'
      ? `<strong>Training data only.</strong> Fixed scenario: ${escapeHTML(formatTime(DEMO_CLOCK))}. All forecast values and alert text in this mode are synthetic; they are not today’s weather.`
      : '<strong>Live numerical forecast.</strong> Open-Meteo model data, not station observations. No official warning feed is connected. Network access is required.';

  $('outlook-kicker').textContent = state.mode === 'demo' ? 'TRAINING OUTLOOK' : 'LIVE MODEL OUTLOOK';
  renderWarnings();
}

function renderForecast(error) {
  $('forecast-place').textContent = state.location.name;
  $('forecast-place-detail').textContent = state.location.subtitle;
  const root = $('forecast-content');

  if (state.loading) {
    root.innerHTML = '<div class="loading-skeleton" role="status">Retrieving forecast…</div>';
    return;
  }

  if (error) {
    root.innerHTML = `<p class="error-text">Forecast unavailable: ${escapeHTML(error)} No training data has been substituted.</p>`;
    return;
  }

  const f = state.forecast;
  if (!f) {
    root.innerHTML = '<p class="error-text">Choose a supported location to view data.</p>';
    return;
  }

  const shownDays = f.daily.slice(0, 3);
  const validRange =
    shownDays.length > 1
      ? `${formatDay(shownDays[0].date)} – ${formatDay(shownDays[shownDays.length - 1].date)}`
      : shownDays.length === 1
        ? formatDay(shownDays[0].date)
        : 'Not supplied';
  const day = f.daily[0];
  root.innerHTML =
    `<div class="large-temp">${finite(day?.tempMax) ? escapeHTML(day.tempMax) : '—'}<sup>°C</sup></div>` +
    `<div class="temperature-caption">${day ? escapeHTML(formatDay(day.date)) : ''} · Forecast daily maximum</div>` +
    `<div class="outlook-stat-row">` +
    `<div>${escapeHTML(value(day?.rainProbability, '%'))}<small>Peak hourly rain probability</small></div>` +
    `<div>${escapeHTML(value(day?.windMax))}<small>Max wind · km/h</small></div>` +
    `</div>` +
    `<div class="outlook-days">${shownDays
      .map(
        (d) =>
          `<div class="outlook-day"><span>${escapeHTML(formatDay(d.date))}</span><span class="rain-prob">${escapeHTML(value(d.rainProbability, '%'))}</span><b>${escapeHTML(value(d.tempMin, '°'))} / ${escapeHTML(value(d.tempMax, '°'))}</b></div>`
      )
      .join('')}</div>` +
    `<div class="outlook-meta">Daily rows: peak hourly rain probability · min / max °C.<br>` +
    `Source: ${escapeHTML(f.source)}<br>` +
    `Valid: ${escapeHTML(validRange)}<br>` +
    `${f.mode === 'demo' ? 'Fixture issue: ' + escapeHTML(formatTime(f.issuedAt)) : 'Forecast issue time: not supplied by this API'}<br>` +
    `${f.mode === 'demo' ? 'Scenario retrieval' : 'Retrieved'}: ${escapeHTML(formatTime(f.retrievedAt))}</div>`;
}

async function refresh() {
  const request = ++state.request;
  state.controller?.abort();
  state.controller = new AbortController();
  state.forecast = null;
  state.forecastLocation = null;
  state.loading = true;
  $('send').disabled = true;
  $('refresh').disabled = true;
  renderNotice();
  renderForecast();

  try {
    if (state.mode === 'demo' && !LOCATIONS.some((l) => l.id === state.location.id)) {
      throw new Error('This place has no demo fixture. Choose a demonstration place or Live forecast.');
    }
    const forecast =
      state.mode === 'demo'
        ? getDemoForecast(state.location.id)
        : await fetchLiveForecast(state.location, { signal: state.controller.signal });

    if (request !== state.request) return;
    state.forecast = forecast;
    state.forecastLocation = state.location.id;
    state.loading = false;
    renderForecast();
  } catch (error) {
    if (request !== state.request) return;
    state.loading = false;
    renderForecast(error.message || 'The service could not be reached.');
  } finally {
    if (request === state.request) {
      state.loading = false;
      $('send').disabled = false;
      $('refresh').disabled = false;
    }
  }
}

function addMessage(role, text, html = null, speech = null, lang = state.language) {
  const entry = {
    role,
    text,
    at: new Date().toISOString(),
    dataMode: state.mode,
    location: state.location.name,
    language: lang,
  };
  state.messages.push(entry);

  const box = document.createElement('article');
  box.className = 'message ' + role;

  const label = document.createElement('div');
  label.className = 'message-label';
  label.innerHTML =
    role === 'assistant'
      ? '<span class="assistant-dot" aria-hidden="true">✳</span> WeatherGPT'
      : 'You';
  box.append(label);

  const body = document.createElement('div');
  body.lang = lang === 'hi' ? 'hi' : 'en';
  if (html !== null) {
    body.innerHTML = html;
  } else {
    const p = document.createElement('p');
    p.textContent = text;
    body.append(p);
  }
  box.append(body);

  if (role === 'assistant' && speech) {
    const read = document.createElement('button');
    read.type = 'button';
    read.className = 'read-button';
    read.textContent = lang === 'hi' ? '◖ उत्तर सुनें' : '◖ Read answer aloud';
    read.addEventListener('click', () => speak(speech, lang));
    box.append(read);
  }

  $('messages').append(box);
  $('messages').scrollTop = $('messages').scrollHeight;
}

function welcome() {
  addMessage(
    'assistant',
    'Ask about rain, temperature or wind for today, tomorrow or the next two days. Choose a place above, or name one of our demonstration places: Jayal, Nagaur, Puri or Gopalpur. Training mode is fixed on 24 October 2026. All numbers are synthetic.',
    null,
    null
  );
}

function composeForecast(f, q, lang) {
  const isHi = lang === 'hi';
  const selection = selectForecast(f, q, now());
  const l = state.location;
  const periodLabels = {
    today: isHi ? 'आज' : 'today',
    tomorrow: isHi ? 'कल' : 'tomorrow',
    'two-days': isHi ? 'आज और कल' : 'today and tomorrow',
    '48h': isHi ? 'अगले 48 घंटे' : 'next 48 hours',
  };

  const warnings = getWarnings();
  let body = warnings.map((w) => warningHTML(w, true)).join('');
  let plain = warnings.map((w) => w.text).join('\n');

  if (state.mode === 'live') {
    const warning = isHi
      ? 'आधिकारिक चेतावनी स्रोत जुड़ा नहीं है; चेतावनी की स्थिति अज्ञात है।'
      : 'Official warning feed is not connected; warning status is unknown.';
    body += `<p><strong>${escapeHTML(warning)}</strong></p>`;
    plain += '\n' + warning;
  }

  const header = isHi
    ? `${l.hi || l.name} के लिए ${periodLabels[q.period]} का ${f.mode === 'demo' ? 'प्रशिक्षण उदाहरण' : 'मॉडल पूर्वानुमान'}।`
    : `${f.mode === 'demo' ? 'Training example' : 'Model forecast'} for ${l.name} · ${periodLabels[q.period]}.`;
  body += `<p><strong>${escapeHTML(header)}</strong></p>`;
  plain += '\n' + header;

  if (q.period === '48h') {
    const hours = selection.hourly;
    if (!hours.length) {
      return {
        html: body + '<p>No complete forecast hours are available in that window.</p>',
        plain: plain + ' No complete forecast hours available.',
      };
    }

    const field = q.variable === 'rain' ? 'rainProbability' : q.variable === 'wind' ? 'wind' : 'temperature';
    const vals = hours.map((h) => h[field]).filter(finite);
    const complete = vals.length === hours.length;

    let result;
    if (!vals.length) {
      result = isHi ? 'चुने समय में यह आंकड़ा उपलब्ध नहीं है।' : 'This variable is not supplied for the selected window.';
    } else if (q.variable === 'rain') {
      result = isHi
        ? `उपलब्ध घंटों में वर्षा की अधिकतम प्रति-घंटा संभावना ${Math.max(...vals)}% है। यह पूरे 48 घंटों में बारिश होने की संभावना नहीं है।`
        : `Peak hourly precipitation probability among available hours: ${Math.max(...vals)}%. This is not the probability of rain over the whole 48-hour window.`;
    } else if (q.variable === 'wind') {
      result = isHi
        ? `उपलब्ध घंटों का अधिकतम मॉडल पवन वेग ${value(Math.max(...vals), ' km/h')} है।`
        : `Highest model wind speed among available hours: ${value(Math.max(...vals), ' km/h')}.`;
    } else {
      result = isHi
        ? `उपलब्ध घंटों का मॉडल तापमान ${value(Math.min(...vals), '°C')} से ${value(Math.max(...vals), '°C')} है।`
        : `Model temperature across available hours: ${value(Math.min(...vals), '°C')} to ${value(Math.max(...vals), '°C')}.`;
    }

    if (!complete) {
      result += isHi ? ' कुछ घंटे का आंकड़ा अनुपलब्ध है।' : ' Some hourly values are missing.';
    }

    const range = `${selection.coverageHours || hours.length} complete hourly intervals: ${formatTime(selection.coverageStart || selection.windowStart)} to ${formatTime(selection.coverageEnd || selection.windowEnd)}. Partial boundary hours are excluded; this may be less than 48 hours.`;
    body += `<p>${escapeHTML(result)}</p><p class="fine">${escapeHTML(range)}</p>`;
    plain += '\n' + result + ' ' + range;
  } else {
    const days = selection.daily;
    if (!days.length) {
      body += '<p>No daily forecast is available for the resolved dates.</p>';
      plain += ' No daily data available.';
    } else {
      body +=
        '<div class="answer-days">' +
        days
          .map((d) => {
            let metric, label, detail;
            if (q.variable === 'rain') {
              metric = value(d.rainProbability, '%');
              label = isHi ? 'अधिकतम प्रति-घंटा संभावना' : 'Peak hourly rain probability';
              detail = isHi ? `मॉडल वर्षण योग: ${value(d.rainMm, ' mm')}` : `Model precipitation total: ${value(d.rainMm, ' mm')}`;
            } else if (q.variable === 'wind') {
              metric = value(d.windMax, ' km/h');
              label = isHi ? 'दैनिक अधिकतम मॉडल पवन' : 'Daily maximum model wind';
              detail = isHi ? 'झोंकों का वेग नहीं' : 'Not a wind-gust prediction';
            } else {
              metric = `${value(d.tempMin, '°')} – ${value(d.tempMax, '°')}`;
              label = isHi ? 'न्यूनतम / अधिकतम °C' : 'Daily minimum / maximum °C';
              detail = isHi ? 'मॉडल से, स्टेशन माप नहीं' : 'Model output, not a station reading';
            }
            plain += `\n${formatDay(d.date, lang)}: ${metric}. ${label}. ${detail}.`;
            return `<div class="answer-day"><span>${escapeHTML(formatDay(d.date, lang))}</span><strong>${escapeHTML(metric)}</strong><small>${escapeHTML(label)}</small><small>${escapeHTML(detail)}</small></div>`;
          })
          .join('') +
        '</div>';

      if (q.variable === 'rain') {
        const note = isHi
          ? 'ये दैनिक अधिकतम प्रति-घंटा संभावनाएँ हैं। इन्हें जोड़कर दो दिनों की बारिश की संभावना नहीं निकाली जा सकती।'
          : 'These are daily maximum hourly probabilities. They cannot be added or treated as a two-day chance of rain.';
        body += `<p>${escapeHTML(note)}</p>`;
        plain += ' ' + note;
      }
    }
  }

  const uncertainty = isHi
    ? 'अनिश्चितता: इस ऐप में कैलिब्रेटेड विश्वसनीयता स्कोर या मॉडल सहमति का आंकड़ा उपलब्ध नहीं है। ग्रिड का पूर्वानुमान गांव के हर खेत की गारंटी नहीं है।'
    : 'Uncertainty: no calibrated confidence score or model-agreement measure is supplied by this API. A grid forecast does not guarantee conditions at every field or street.';
  body += `<p>${escapeHTML(uncertainty)}</p>`;
  plain += '\n' + uncertainty;

  const issue =
    f.mode === 'demo'
      ? `Fixture issue: ${formatTime(f.issuedAt)}`
      : 'Forecast issue time: not supplied by this API';

  body +=
    `<div class="reply-details">` +
    `<strong>Resolved query</strong> · ${escapeHTML(l.name)} (${l.lat.toFixed(3)}, ${l.lon.toFixed(3)}) · ${escapeHTML(q.variable)} · ${escapeHTML(selection.windowStart)} to ${escapeHTML(selection.windowEnd)}<br>` +
    `<strong>Source</strong> · ${escapeHTML(f.source)}<br>` +
    `${escapeHTML(issue)}<br>` +
    `${f.mode === 'demo' ? 'Scenario retrieval' : 'Retrieved'}: ${escapeHTML(formatTime(f.retrievedAt))}<br>` +
    `${f.mode === 'demo' ? 'Synthetic demonstration; not current weather.' : 'Forecast model grid; issue timestamp and official warning coverage are unavailable. <a href="https://open-meteo.com/en/docs" target="_blank" rel="noopener noreferrer">Data documentation ↗</a>'}` +
    `</div>`;

  plain +=
    '\n' +
    issue +
    '. ' +
    (f.mode === 'demo' ? 'Synthetic demonstration; not current weather.' : 'Retrieved ' + formatTime(f.retrievedAt));

  return { html: body, plain };
}

async function ask() {
  const text = $('query').value.trim();
  if (!text || state.loading) return;

  const lang = /[\u0900-\u097F]/.test(text) ? 'hi' : state.language;
  addMessage('user', text, null, null, lang);
  $('query').value = '';

  const q = parseQuery(text, state.location.id);
  if (q.needsClarification) {
    addMessage('assistant', q.message, null, q.message, lang);
    return;
  }

  if (q.variable === 'climate') {
    const answer =
      lang === 'hi'
        ? 'मौसम किसी स्थान और समय की वायुमंडलीय स्थिति है। जलवायु लंबे समय के मौसम का स्वरूप और बदलाव है। जलवायु सामान्य मान 30 साल के औसत होते हैं। इस डेमो में स्थानीय जलवायु आंकड़े या भविष्य के जलवायु अनुमान जुड़े नहीं हैं।'
        : 'Weather describes atmospheric conditions at a particular place and time. Climate describes patterns and variability over longer periods. Climate normals use a 30-year period. This demo has no local climate statistics or climate projections connected.';
    addMessage(
      'assistant',
      answer,
      `<p>${escapeHTML(answer)}</p><p><a href="https://wmo.int/topics/climate" target="_blank" rel="noopener noreferrer">Source: World Meteorological Organization ↗</a></p>`,
      answer,
      lang
    );
    return;
  }

  if (q.locationId !== state.location.id) {
    const location = locations.find((l) => l.id === q.locationId);
    if (!location) {
      addMessage('assistant', 'Please confirm a location using the location selector.');
      return;
    }
    state.location = location;
    $('location').value = location.id;
    await refresh();
  }

  if (!state.forecast || state.forecastLocation !== state.location.id) {
    addMessage(
      'assistant',
      lang === 'hi'
        ? 'पूर्वानुमान उपलब्ध नहीं है। डेटा दोबारा लोड करें या Training demo चुनें।'
        : 'The forecast is unavailable. Refresh the data or explicitly choose Training demo. Synthetic weather has not been substituted.'
    );
    return;
  }

  const answer = composeForecast(state.forecast, q, lang);
  addMessage('assistant', answer.plain, answer.html, answer.plain, lang);
}

function speak(text, lang) {
  if (!('speechSynthesis' in window)) {
    toast('Speech playback is unavailable in this browser. The text answer remains available.');
    return;
  }

  const voices = speechSynthesis.getVoices();
  const prefix = lang === 'hi' ? 'hi' : 'en';
  const voice = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
  if (!voice) {
    toast(
      lang === 'hi'
        ? 'इस ब्राउज़र में हिंदी आवाज़ उपलब्ध नहीं है। कृपया लिखित उत्तर पढ़ें।'
        : 'No English voice is available in this browser. Please read the text answer.'
    );
    return;
  }

  speechSynthesis.cancel();
  const speech = new SpeechSynthesisUtterance(text);
  speech.voice = voice;
  speech.lang = locale(lang);
  speech.rate = 0.95;
  speech.onerror = () => toast('Speech playback failed. Please use the text answer.');
  speechSynthesis.speak(speech);
}

function beginVoice() {
  $('voice-dialog').close();
  const API = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!API) {
    toast('Voice input is unavailable in this browser. Type your question instead.');
    return;
  }

  recognition?.abort();
  recognition = new API();
  recognition.lang = locale(state.language);
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => {
    $('voice').classList.add('listening');
    $('voice').querySelector('span').textContent = 'Listening… click to stop';
  };

  recognition.onresult = (event) => {
    $('query').value = event.results[0][0].transcript;
    $('query').focus();
    toast('Transcript ready. Review it, then select Send.');
  };

  recognition.onerror = (event) => {
    toast('Voice input ' + event.error + '. You can type your question instead.');
  };

  recognition.onend = () => {
    $('voice').classList.remove('listening');
    $('voice').querySelector('span').textContent = state.language === 'hi' ? 'बोलकर पूछें' : 'Use voice';
    recognition = null;
  };

  try {
    recognition.start();
  } catch {
    toast('Microphone could not start. Please type your question.');
  }
}

function showView(view) {
  document.querySelectorAll('.view').forEach((el) => {
    el.hidden = el.id !== view + '-view';
  });

  document.querySelectorAll('[data-view]').forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) {
      button.setAttribute('aria-current', 'page');
    } else {
      button.removeAttribute('aria-current');
    }
  });

  const label = view === 'weather' ? 'Weather desk' : view === 'climate' ? 'Climate library' : 'How it works';
  document.querySelector('.breadcrumb').innerHTML = label + ' <span>/</span> India';
}

fillLocations();
welcome();
refresh();

$('chat-form').addEventListener('submit', (e) => {
  e.preventDefault();
  ask();
});

$('query').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    ask();
  }
});

document.querySelectorAll('[data-prompt]').forEach((button) =>
  button.addEventListener('click', () => {
    $('query').value = button.dataset.prompt;
    $('query').focus();
    ask();
  })
);

$('location').addEventListener('change', () => {
  state.location = locations.find((l) => l.id === $('location').value);
  refresh();
});

$('demo-mode').addEventListener('click', () => {
  state.mode = 'demo';
  if (!LOCATIONS.some((l) => l.id === state.location.id)) {
    state.location = LOCATIONS[0];
    $('location').value = state.location.id;
    toast('Training mode uses the Jayal fixture.');
  }
  refresh();
});

$('live-mode').addEventListener('click', () => {
  state.mode = 'live';
  refresh();
});

$('refresh').addEventListener('click', refresh);

$('scenario').addEventListener('change', async () => {
  state.scenario = $('scenario').value;
  if (state.scenario !== 'clear') {
    state.location = LOCATIONS.find((l) => l.id === 'puri');
    $('location').value = 'puri';
  }
  await refresh();
  if (state.scenario === 'cyclone') {
    toast('Exercise alert received for Puri. Original text is shown before the forecast.');
  }
});

$('find-location').addEventListener('click', () => {
  $('location-search').hidden = false;
  $('place-query').focus();
});

$('close-search').addEventListener('click', () => {
  $('location-search').hidden = true;
});

$('place-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const result = $('place-results');
  result.textContent = 'Searching…';

  try {
    const found = await geocodeLocation($('place-query').value);
    result.replaceChildren();

    if (!found.length) {
      result.textContent = 'No matching Indian place found. Try a nearby town or a different spelling.';
      return;
    }

    for (const place of found) {
      const button = document.createElement('button');
      button.className = 'place-result';
      button.type = 'button';
      button.innerHTML = `${escapeHTML(place.name)}<small>${escapeHTML(place.subtitle)} · ${place.lat.toFixed(3)}, ${place.lon.toFixed(3)}</small>`;
      button.addEventListener('click', () => {
        if (!locations.some((l) => l.id === place.id)) locations.push(place);
        state.location = place;
        state.mode = 'live';
        fillLocations();
        $('location-search').hidden = true;
        toast('Place selected. Live forecast mode enabled; official warning district is unverified.');
        refresh();
      });
      result.append(button);
    }
  } catch (error) {
    result.textContent = 'Place search unavailable: ' + error.message;
  }
});

$('language').addEventListener('change', () => {
  state.language = $('language').value;
  $('query').placeholder =
    state.language === 'hi'
      ? 'जायल में अगले दो दिन बारिश होगी?'
      : 'Will it rain in Jayal over the next two days?';
  $('voice').querySelector('span').textContent = state.language === 'hi' ? 'बोलकर पूछें' : 'Use voice';
  toast(state.language === 'hi' ? 'उत्तर और वॉइस भाषा: हिन्दी।' : 'Answer and voice language: English.');
});

$('voice').addEventListener('click', () => {
  if (recognition) {
    recognition.stop();
    return;
  }
  if (!(window.SpeechRecognition || window.webkitSpeechRecognition)) {
    toast('Voice input is not supported here. Type your question instead.');
    return;
  }
  $('voice-dialog').showModal();
});

$('cancel-voice').addEventListener('click', () => $('voice-dialog').close());
$('start-voice').addEventListener('click', beginVoice);

$('notify').addEventListener('click', async () => {
  if (!('Notification' in window)) {
    toast('System notifications are unavailable. Use the in-page exercise warning.');
    return;
  }

  let permission = Notification.permission;
  try {
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      toast('Notification permission not granted. The in-page warning is still available.');
      return;
    }

    const notification = new Notification('WeatherGPT — TRAINING ONLY', {
      body: 'Sample demo notification. This is not an official or current weather warning.',
      tag: 'weathergpt-training',
    });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
    toast('Training notification requested. Delivery depends on browser settings.');
  } catch {
    toast('Notifications are not supported in this context. Use the in-page warning.');
  }
});

$('export-chat').addEventListener('click', () => {
  const blob = new Blob(
    [
      JSON.stringify(
        {
          project: 'WeatherGPT',
          exportedAt: new Date().toISOString(),
          notice: 'Historical conversation snapshots may use demo fixture data. Not an official warning service.',
          messages: state.messages,
        },
        null,
        2
      ),
    ],
    { type: 'application/json' }
  );
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'weathergpt-conversation.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Conversation exported as JSON.');
});

$('clear-chat').addEventListener('click', () => {
  state.messages = [];
  $('messages').replaceChildren();
  window.speechSynthesis?.cancel?.();
  welcome();
  toast('Conversation cleared from this page.');
});

document.querySelectorAll('[data-view]').forEach((button) =>
  button.addEventListener('click', () => showView(button.dataset.view))
);

document.querySelector('.brand').addEventListener('click', (e) => {
  e.preventDefault();
  showView('weather');
});

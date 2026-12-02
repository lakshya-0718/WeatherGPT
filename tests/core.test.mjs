import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_CLOCK,
  parseQuery,
  getDemoForecast,
  getScenarioWarning,
  WARNING_TEXT,
  activeWarnings,
  selectForecast,
  normalizeForecast,
} from '../dist/core.mjs';

test('English and Hindi query slots resolve known place, variable and window', () => {
  assert.deepEqual(
    parseQuery('Will it rain in Puri in the next two days?', 'jayal'),
    { variable: 'rain', period: 'two-days', locationId: 'puri', needsClarification: false }
  );
  assert.equal(parseQuery('जायल में कल बारिश होगी?', 'puri').locationId, 'jayal');
  assert.equal(parseQuery('जायल में कल बारिश होगी?', 'puri').period, 'tomorrow');
  assert.equal(parseQuery('wind in Nagaur for 48 hours', 'jayal').period, '48h');
});

test('Unknown places, multiple places, empty queries and unsupported horizons need clarification', () => {
  const queries = [
    'Will it rain in Atlantis tomorrow?',
    'Rain in Puri and Nagaur',
    '',
    'rain next week',
    'जयपुर में कल बारिश होगी?',
  ];
  for (const q of queries) {
    assert.equal(parseQuery(q, 'jayal').needsClarification, true, q);
  }
});

test('Warning payload remains verbatim and synthetic', () => {
  const w = getScenarioWarning('cyclone');
  assert.equal(w.text, WARNING_TEXT);
  assert.equal(w.status, 'Exercise');
  assert.equal(getScenarioWarning('clear'), null);
});

test('Warning uses district, issue and expiry boundaries; invalid clocks fail closed', () => {
  const w = getScenarioWarning('cyclone');
  assert.equal(activeWarnings([w], 'Puri', DEMO_CLOCK).length, 1);
  assert.equal(activeWarnings([w], 'Ganjam', DEMO_CLOCK).length, 0);
  assert.equal(activeWarnings([w], 'Puri', '2026-10-24T02:00:00Z').length, 0);
  assert.equal(activeWarnings([w], 'Puri', w.expiresAt).length, 0);
  assert.equal(activeWarnings([getScenarioWarning('expired')], 'Puri', DEMO_CLOCK).length, 0);
  assert.equal(activeWarnings([w], 'Puri', 'invalid').length, 0);
});

test('Cancellation suppresses prior alert and never appears as active alert', () => {
  assert.deepEqual(
    activeWarnings([getScenarioWarning('cyclone'), getScenarioWarning('cancelled')], 'Puri', DEMO_CLOCK),
    []
  );
});

test('Two-day forecast returns separate days without invented combined probability', () => {
  const s = selectForecast(getDemoForecast('puri'), { period: 'two-days' }, DEMO_CLOCK);
  assert.equal(s.daily.length, 2);
  assert.deepEqual(
    s.daily.map((x) => x.rainProbability),
    [82, 76]
  );
  assert.equal(s.probability, undefined);
});

test('Rolling 48 hours uses only complete future hourly intervals, with explicit coverage', () => {
  const s = selectForecast(getDemoForecast('jayal'), { period: '48h' }, DEMO_CLOCK);
  assert.equal(s.hourly.length, 47);
  assert.equal(s.hourly[0].time, '2026-10-24T13:00');
  assert.equal(s.hourly[46].time, '2026-10-26T11:00');
  assert.equal(s.coverageStart, '2026-10-24T06:30:00.000Z');
  assert.equal(s.coverageEnd, '2026-10-26T05:30:00.000Z');
  assert.equal(s.coverageHours, 47);
});

test('India date selection works around UTC midnight', () => {
  const s = selectForecast(getDemoForecast(), { period: 'tomorrow' }, '2026-10-23T20:00:00Z');
  assert.equal(s.daily[0].date, '2026-10-25');
});

test('Null forecast values stay unknown; zero stays zero; retrieval is not issue time', () => {
  const f = normalizeForecast(
    {
      timezone: 'Asia/Kolkata',
      daily: { time: ['2026-10-24'], temperature_2m_max: [null], precipitation_probability_max: [0] },
      hourly: { time: ['2026-10-24T12:00'], precipitation: [0], temperature_2m: ['30'] },
    },
    DEMO_CLOCK
  );
  assert.equal(f.daily[0].tempMax, null);
  assert.equal(f.daily[0].rainProbability, 0);
  assert.equal(f.hourly[0].rainMm, 0);
  assert.equal(f.hourly[0].temperature, null);
  assert.equal(f.issuedAt, null);
  assert.equal(f.retrievedAt, DEMO_CLOCK);
});

test('Malformed forecast cannot masquerade as success', () => {
  assert.throws(() => normalizeForecast({}), /incomplete/);
  assert.throws(() => normalizeForecast({ daily: { time: [] }, hourly: { time: [] } }), /No forecast/);
});

test('Safety decisions, unsupported dates and local climate claims are not fabricated', () => {
  const queries = [
    'Is it safe to sail in Puri tomorrow?',
    'rain in Puri later',
    'rain on Monday',
    'rain 2026-11-06',
    'rain 5 days',
    'climate trends in Nagaur',
    'Jaipur rain tomorrow',
    'Jaipur weather tomorrow',
    'rain on 15 November',
    'rain next 10 days',
    'rain next 12 days',
    'rain next 30 days',
    'कल बारिश हुई थी?',
    'jaipur weather tomorrow',
    'rain jaipur tomorrow',
    'rain next 72 hours',
    'rain in two days',
  ];
  for (const q of queries) {
    assert.equal(parseQuery(q, 'jayal').needsClarification, true, q);
  }
  assert.equal(parseQuery('What is the difference between weather and climate?').needsClarification, false);
});

test('Today and tomorrow select two days; precise clock requests need clarification', () => {
  assert.equal(parseQuery('rain today and tomorrow').period, 'two-days');
  assert.equal(parseQuery('आज और कल बारिश होगी?').period, 'two-days');
  for (const query of ['rain at 3 pm', 'rain at 15:00', 'rain tomorrow 3pm', 'कल ३ बजे बारिश होगी?']) {
    assert.equal(parseQuery(query).needsClarification, true, query);
  }
});

test('Invalid weather magnitudes become unknown instead of plausible-looking values', () => {
  const f = normalizeForecast({
    daily: {
      time: ['2026-10-24'],
      temperature_2m_max: [71],
      temperature_2m_min: [-101],
      precipitation_probability_max: [101],
      precipitation_sum: [-1],
      wind_speed_10m_max: [-2],
    },
    hourly: {
      time: ['2026-10-24T12:00'],
      temperature_2m: [Infinity],
      precipitation_probability: [-1],
      precipitation: [-0.1],
      wind_speed_10m: [-10],
    },
  });
  for (const [key, value] of Object.entries(f.daily[0])) {
    if (key !== 'date') assert.equal(value, null, key);
  }
  for (const [key, value] of Object.entries(f.hourly[0])) {
    if (key !== 'time') assert.equal(value, null, key);
  }
});

test('Invalid dates, clock times and unexpected timezone reject the response', () => {
  for (const date of ['2026-02-30', '2026-13-01', 'not-a-date']) {
    assert.throws(
      () => normalizeForecast({ daily: { time: [date] }, hourly: { time: ['2026-10-24T12:00'] } }),
      /invalid dates/
    );
  }
  for (const time of ['2026-10-24T25:00', '2026-10-24T12:60', '2026-02-30T12:00']) {
    assert.throws(
      () => normalizeForecast({ daily: { time: ['2026-10-24'] }, hourly: { time: [time] } }),
      /invalid dates/
    );
  }
  assert.throws(
    () => normalizeForecast({ timezone: 'UTC', daily: { time: ['2026-10-24'] }, hourly: { time: ['2026-10-24T12:00'] } }),
    /unexpected timezone/
  );
});

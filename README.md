# WeatherGPT

A bilingual (English / हिन्दी) web application for weather forecasts and alert presentation, built with vanilla HTML, CSS, and ES modules with no external runtime dependencies or build step.

## Features

- **Two data modes**
  - **Training demo**: Offline mode using synthetic forecast fixtures (fixed at 24 October 2026, 11:30 IST) for four locations: **Jayal**, **Nagaur**, **Puri**, and **Gopalpur**.
  - **Live forecast**: Fetches real-time numerical model forecasts from [Open-Meteo](https://open-meteo.com/) and supports searching Indian towns/villages via the Open-Meteo Geocoding API.
- **Warning-first presentation**
  - In training mode, active exercise alerts (filtered by district, issue time, expiry, and cancellation status) are displayed verbatim above routine forecast answers.
  - In live mode, the app explicitly notes that no official warning feed is connected rather than implying an all-clear.
- **Bilingual Q&A (`en` / `hi`)**
  - Rule-based query parser supporting **rain**, **temperature**, **wind**, and **weather vs. climate** questions across **today**, **tomorrow**, **today & tomorrow**, and **next 48 hours**.
  - Requests outside supported patterns (unknown locations, unsupported dates/clock times, safety/travel decisions) ask for clarification instead of guessing.
- **Extras**
  - Optional browser voice dictation and read-aloud (`SpeechRecognition` / `speechSynthesis`), sample browser notification trigger, a **Climate library** tab, and JSON conversation export.

## Project Structure

```text
dist/
├── index.html       # App layout and views (Weather desk, Climate library, How it works)
├── styles.css       # Responsive styling
├── app.mjs          # UI logic, bilingual response rendering, voice & JSON export
└── core.mjs         # Query parser, synthetic fixtures, warning filter, Open-Meteo adapters
tests/
└── core.test.mjs    # Unit tests for parsing, warnings, time windows, and data validation
package.json         # Test and syntax-check scripts
```

## Getting Started

### Run locally

Opening `dist/index.html` directly via `file://` will be blocked by browsers because the app uses ES modules. Serve it over HTTP using either method below:

#### Option 1: VS Code Live Server (easiest)

1. Open the `WeatherGPT` folder in **VS Code**.
2. Install the **Live Server** extension (by Ritwick Dey, or any Live Server / Live Preview extension).
3. Open `dist/index.html` and click **Go Live** in the bottom-right status bar (or right-click `dist/index.html` and choose **Open with Live Server**).

#### Option 2: Terminal

```bash
npm start
```

Or run the static server directly:

```bash
python3 -m http.server 8000 --directory dist
```

Then open [http://localhost:8000](http://localhost:8000) in your browser.

### Run tests & syntax checks

Requires Node.js 20+:

```bash
npm test
npm run check
```

Or run directly:

```bash
node --test tests/*.test.mjs
node --check dist/app.mjs && node --check dist/core.mjs
```

## External APIs & Notes

- **Forecasts**: `https://api.open-meteo.com/v1/forecast` (`Asia/Kolkata` timezone, 4-day daily and hourly fields).
- **Place Search**: `https://geocoding-api.open-meteo.com/v1/search` (filtered to `IN`).
- **Scope**: Educational project; live mode displays Open-Meteo numerical model data and is not connected to live IMD or NDMA Sachet official alert feeds.

## Course & Team

- **Institution**: Indian Institute of Technology Ropar
- **Course**: HS202 · Group 22 (Reference: SIH26068)
- **Supervisor**: Dr. Amritesh

| Member | Roll Number |
|---|---|
| Vivansh Bajaj | 2024MCB1318 |
| Jatan Singh Gurjar | 2024CEB1034 |
| Prajwal Dadas | 2024CEB1042 |
| Bhavya Bansal | 2024MCB1333 |
| Lakhan Yadav | 2024CEB1038 |
| Tanishq | 2024MCB1314 |
| Lakshya Sachdeva | 2024MCB1300 |
| Preet Unadkat | 2024MCB1315 |
| Himanshu Puri | 2024MCB1294 |
| Aakash Muhal | 2024MCB1286 |

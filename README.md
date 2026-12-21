<div align="center">
  <img src="assets/climatecraft%20logo.png" alt="ClimateCraft Logo" width="120">

  <h1>ClimateCraft</h1>

  <p><strong>AI-Powered Climate &amp; Disaster Intelligence Platform</strong></p>

  <p><em>Understand. Predict. Protect.</em></p>

  [![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
  [![Flask](https://img.shields.io/badge/Flask-3.x-000000?style=flat-square&logo=flask&logoColor=white)](https://flask.palletsprojects.com/)
  [![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENCE)
  [![Status](https://img.shields.io/badge/Status-Live%20on%20Render-10b981?style=flat-square)](https://climatecraft.onrender.com)
</div>

---

## Overview

**ClimateCraft** is a full-stack climate risk and disaster intelligence platform that converts live meteorological telemetry into normalized multi-hazard risk scores, interactive GIS maps, multi-day forecast charts, and AI-assisted safety guidance.

- **Live Weather & 5-Hazard Assessment:** Fetches real-time weather and 5-day forecasts for any city worldwide and scores Flood, Heatwave, Wildfire, Cyclone, and Drought risks (`0.00–1.00`).
- **Interactive GIS & Analytics:** Combines Leaflet OpenStreetMap visualization and Chart.js forecast trends in one dashboard.
- **Gemini-Powered Bilingual AI:** Pairs Google Gemini 2.5 Flash with a 10,100-record disaster knowledge base and a 206-record conversational dataset for context-aware English and Bengali assistance.

---

## Features

- **Live Weather & Geocoding:** City, state, and country lookup with Nominatim city autocomplete and browser geolocation reverse-geocoding.
- **Multi-Hazard Risk Engine:** Computes real-time scores, confidence percentages, and `LOW` / `MEDIUM` / `HIGH` levels against backend alert thresholds (`Flood ≥ 0.65`, `Heat ≥ 0.75`, `Wildfire ≥ 0.65`, `Cyclone ≥ 0.60`, `Drought ≥ 0.70`).
- **Analysis Dashboard:** Full weather snapshot, 5-day hazard forecast cards, safety recommendations, and simulated alert dispatch logs.
- **Interactive GIS Climate Map:** Leaflet map with OpenStreetMap tiles, location marker, popup, and a risk-colored 10 km radius overlay.
- **Weather & Trend Charts:** Chart.js visualizations for 5-day temperature/rainfall, daily hazard risk trends, and 7-day regional temperature curves (Open-Meteo).
- **ClimateBot AI Assistant:** Floating conversational widget powered by `ai_chatbot/chatbot.py` and Google Gemini 2.5 Flash, supporting natural-language English, Bengali, and transliterated Bengali queries, conversational intent recognition, 10,100-record disaster knowledge retrieval, active weather and hazard context awareness, session-isolated history, and graceful offline fallback.

---

## AI Chatbot & Knowledge Base

ClimateBot combines Google Gemini AI with two strictly separated local JSONL datasets so everyday conversation and domain-specific disaster intelligence never collide.

### A. Disaster Knowledge Base

- **Total Records:** `10,100` unique, validated JSONL records across 15 domain files (`ai_chatbot/knowledge_base/data/*.jsonl`).
- **Languages:** English (`7,874`) and Bengali (`2,226`).
- **Coverage:** Floods, cyclones, heatwaves, droughts, wildfires, landslides, heavy rainfall, lightning, climate change, weather science, disaster preparedness, emergency safety, recovery, environmental science, and India regional climate risks.
- **Retrieval:** Loaded once per process and cached via `@lru_cache`, ranked with bilingual weighted TF-IDF search (`ai_chatbot/knowledge_base/search.py`).
- **Safety Boundary:** Used strictly as educational reference material—never represented as live weather observations or current alerts.

### B. Conversational Knowledge Base

- **Total Records:** `206` unique conversational examples in `ai_chatbot/knowledge_base/data/conversation.jsonl`.
- **Languages:** English, Bengali, and transliterated Bengali (`bn-latn`).
- **Categories (18):** Greetings, introductions, gratitude, farewells, small talk, capabilities, identity, help requests, acknowledgements, affirmations, negations, apologies, clarifications, follow-ups, appreciation, language preferences, general conversation, and unclear inputs.
- **Isolation:** Excluded from the 10,100-record disaster knowledge base loader and matched independently via `ai_chatbot/knowledge_base/conversation.py`.

### C. Gemini AI Integration

- **Provider & Model:** Google Gemini REST API (`gemini-2.5-flash`).
- **Configuration:** Reads `GEMINI_API_KEY` exclusively from server-side environment variables (never exposed in frontend code or committed to GitHub).
- **Context Grounding:** Receives the detected conversational intent, top retrieved disaster knowledge records, per-session conversation history (up to 10 turns), and active ClimateCraft weather/risk analysis context when available.
- **Graceful Fallback:** Automatically falls back to the conversational dataset or disaster knowledge base if `GEMINI_API_KEY` is missing, a request times out, or the API returns an error (e.g., HTTP `429` or `500`).

### D. Response Flow

1. User submits a message from the ClimateBot UI (`POST /chatbot`).
2. ClimateBot checks conversational intent first (`match_conversational_intent()`), giving ordinary messages like `hello` and `thank you` priority over disaster retrieval.
3. If no conversational intent matches, `search_knowledge()` retrieves the top relevant disaster/climate records.
4. When `GEMINI_API_KEY` is configured, Gemini 2.5 Flash generates a natural-language response in the user's language using the detected intent, retrieved knowledge, conversation history, and any active ClimateCraft analysis context.
5. If Gemini is unavailable, ClimateBot returns the matched conversational fallback or the top retrieved disaster knowledge record with source attribution.
6. If neither matches, ClimateBot returns a safe unknown-query response without fabricating weather data or risk scores.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Python, Flask, Flask-CORS, Requests, python-dotenv, Gunicorn |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript |
| **Maps & Charts** | Leaflet `1.9.4` (OpenStreetMap), Chart.js (CDN), Open-Meteo API |
| **Weather & Geo APIs** | OpenWeatherMap (Geocoding, Reverse Geocoding, Weather, Forecast), Nominatim |
| **AI Assistant** | Python orchestration (`ai_chatbot/chatbot.py`), Google Gemini 2.5 Flash, JSONL knowledge datasets, custom bilingual intent recognition, cached TF-IDF retrieval, and context-aware fallback |
| **Testing & Hosting** | Pytest, Playwright UI scripts, Node.js (`--check`), Render |

---

## Architecture

```mermaid
flowchart TB
    subgraph Frontend["Frontend"]
        direction TB
        FE_PAGES["index.html & analysis.html"]
        FE_UI["ClimateBot UI · Leaflet GIS · Chart.js"]
        FE_PAGES --- FE_UI
    end

    subgraph Backend["Flask Backend (backend/alertsystem.py)"]
        direction TB
        WX_ROUTES["Weather & GIS Routes"]
        CHAT_EP["POST /chatbot"]
    end

    WX_CTX["Live Context (OpenWeather · Nominatim · Open-Meteo)"]

    subgraph AI["AI Chatbot (ai_chatbot/chatbot.py)"]
        direction TB
        ORCH["AI Orchestration Layer"]
        GEMINI["Google Gemini 2.5 Flash API"]
        CONV_KB["Conversational KB (206 records)"]
        DIS_KB["Disaster KB (10,100 records)"]

        ORCH -->|"1. Intent"| CONV_KB
        ORCH -->|"2. Retrieval"| DIS_KB
        ORCH -->|"3. Primary AI"| GEMINI
        GEMINI -.->|"Fallback on error"| CONV_KB
        GEMINI -.->|"Fallback on error"| DIS_KB
    end

    FE_UI -->|"Weather & GIS"| WX_ROUTES
    WX_ROUTES --> WX_CTX
    WX_CTX -->|"Weather & 5-Hazard Scores"| ORCH
    FE_UI -->|"Message + Context"| CHAT_EP
    CHAT_EP --> ORCH
    ORCH -->|"Response"| CHAT_EP
    CHAT_EP -->|"JSON Reply"| FE_UI

    classDef core fill:#0f2922,stroke:#10b981,color:#ecfdf5,stroke-width:1.5px;
    classDef ai fill:#0c2432,stroke:#06b6d4,color:#ecfeff,stroke-width:1.5px;
    classDef kb fill:#18181b,stroke:#52525b,color:#e4e4e7,stroke-width:1.2px;
    classDef ctx fill:#111827,stroke:#34d399,color:#f0fdf4,stroke-width:1.2px;

    class FE_PAGES,FE_UI,WX_ROUTES,CHAT_EP,ORCH core;
    class GEMINI ai;
    class CONV_KB,DIS_KB kb;
    class WX_CTX ctx;
```

---

## Project Structure

```text
ClimateCraft/
├── .github/
│   ├── ISSUE_TEMPLATE/        # Bug report, feature, docs, and general templates
│   └── workflows/             # CodeQL security analysis workflow
├── ai_chatbot/
│   ├── __init__.py
│   ├── chatbot.py             # Gemini + knowledge-base orchestration layer
│   └── knowledge_base/
│       ├── __init__.py
│       ├── conversation.py    # Conversational intent loader & matcher
│       ├── loader.py          # Cached JSONL loader for disaster datasets
│       ├── search.py          # Bilingual weighted TF-IDF retrieval engine
│       ├── validation.py      # Knowledge-base integrity & retrieval validator
│       └── data/
│           ├── conversation.jsonl
│           └── [15 disaster knowledge JSONL datasets]
├── assets/
│   ├── background.webp        # Hero and CTA background image
│   ├── chatbot logo.png       # ClimateBot icon
│   ├── climatecraft logo.png  # Brand logo
│   └── favicon.png            # Site favicon
├── backend/
│   ├── __init__.py
│   ├── alertsystem.py         # Flask app, static routes, weather & risk engine
│   └── test_alertsystem.py    # Backend pytest unit tests
├── frontend/
│   ├── analysis.css           # Dashboard stylesheet
│   ├── analysis.html          # Climate Risk Analysis Dashboard
│   ├── analysis.js            # Dashboard logic, Leaflet map & Chart.js charts
│   ├── backend-config.example.js
│   ├── chatbot.js             # Floating ClimateBot UI & offline fallback
│   ├── index.html             # Landing page
│   ├── navbar.js              # Floating pill navbar & mobile drawer
│   ├── script.js              # Landing page weather lookup & interactions
│   └── style.css              # Landing page stylesheet
├── tests/
│   ├── fix/                   # CSS maintenance helper scripts
│   ├── test_clicks.py         # Playwright homepage interaction script
│   ├── test_clicks_analysis.py# Playwright dashboard interaction script
│   └── test_overlap.py        # Playwright UI overlap check script
├── .env.example               # Environment variable template
├── .gitignore
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── LICENCE
├── package.json
├── package-lock.json
├── README.md
├── render.yaml                # Render deployment blueprint
└── requirements.txt           # Python dependencies
```

---

## Installation & Setup

### Prerequisites

- Python `3.12+`
- An [OpenWeatherMap API key](https://openweathermap.org/api)
- A [Google AI Studio Gemini API key](https://aistudio.google.com/) (optional; ClimateBot falls back to local knowledge bases if omitted)

### 1. Clone the Repository

```bash
git clone https://github.com/rahulde2007/ClimateCraft.git
cd ClimateCraft
```

### 2. Create a Virtual Environment & Install Dependencies

**Windows (PowerShell):**

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

**Linux / macOS:**

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

---

## Environment Variables

Create a `.env` file in the project root from `.env.example`:

```bash
cp .env.example .env
```

| Variable | Required | Default | Description |
| :--- | :---: | :--- | :--- |
| `OPENWEATHER_API_KEY` | Yes | — | OpenWeatherMap API key for geocoding, weather, and forecast |
| `GEMINI_API_KEY` | Recommended | — | Google AI Studio API key for Gemini 2.5 Flash (falls back to local KB if omitted) |
| `FLASK_DEBUG` | No | `false` | Enables Flask debug mode when set to `true` |
| `PORT` | No | `5000` | Port for the local Flask server |
| `CORS_ORIGINS` | No | `*` | Allowed CORS origins (comma-separated or `*`) |
| `GIS_ALERTS_URL` | No | `https://example.com/gis/alerts` | External GIS alert feed endpoint |
| `LOG_LEVEL` | No | `INFO` | Application logging level |

> **Security Note:** Obtain `GEMINI_API_KEY` from Google AI Studio, store it in your local `.env` file for development, and configure it in Render's **Environment Variables** for production. Never expose API keys in frontend code or commit `.env` to GitHub.

---

## Running Locally

Start the Flask server from the repository root:

```bash
python -m backend.alertsystem
```

Open in your browser:

- **Homepage:** `http://127.0.0.1:5000/`
- **Analysis Dashboard:** `http://127.0.0.1:5000/analysis.html`
- **Health Check:** `http://127.0.0.1:5000/health`

*(Optional)* Run backend tests, Python compilation, knowledge-base validation, and JavaScript syntax checks:

```bash
pytest backend/test_alertsystem.py -v
python -m py_compile backend/alertsystem.py ai_chatbot/chatbot.py ai_chatbot/knowledge_base/loader.py ai_chatbot/knowledge_base/search.py ai_chatbot/knowledge_base/validation.py ai_chatbot/knowledge_base/conversation.py
python -m ai_chatbot.knowledge_base.validation
python -c "from ai_chatbot.knowledge_base import get_conversational_stats; print(get_conversational_stats())"
node --check frontend/script.js frontend/analysis.js frontend/chatbot.js frontend/navbar.js
```

---

## API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Service health check (`200`) |
| `GET` | `/` | Serves `frontend/index.html` |
| `GET` | `/<filename>` | Serves static files from `frontend/` (e.g., `/analysis.html`) |
| `GET` | `/assets/<filename>` | Serves static assets from `assets/` |
| `POST` | `/weather` | Live weather, 5-hazard risk scores, alerts, and 5-day forecast |
| `POST` | `/reverse-geocode` | Resolves latitude/longitude to city, state, and country |
| `GET` | `/city-suggestions` | City autocomplete via Nominatim (`?q=<query>&country=<code_optional>`) |
| `GET` | `/gis-alerts` | Proxies external GIS alerts (`503`/`504` on upstream failure) |
| `POST` | `/chatbot` | Context-aware ClimateBot response |

### `GET /health`

```json
{
  "status": "ok",
  "service": "climatecraft"
}
```

### `POST /weather`

Request:

```json
{
  "city": "Mumbai",
  "state": "Maharashtra",
  "country": "India"
}
```

Response (`200`):

```json
{
  "success": true,
  "location": { "city": "Mumbai", "state": "Maharashtra", "country": "IN", "latitude": 19.076, "longitude": 72.8777 },
  "weather": { "temperature": 31.2, "humidity": 68, "rainfall": 0, "wind_speed": 14.4 },
  "risks": {
    "flood_risk": 0.218,
    "flood_risk_confidence": 21.8,
    "flood_risk_level": "LOW"
  },
  "forecast": [],
  "alerts": ["✅ No major climate threats detected."]
}
```

### `POST /reverse-geocode`

Request:

```json
{
  "latitude": 19.076,
  "longitude": 72.8777
}
```

Response (`200`):

```json
{
  "success": true,
  "city": "Mumbai",
  "state": "Maharashtra",
  "country": "IN"
}
```

### `POST /chatbot`

Request:

```json
{
  "message": "What precautions should I take during floods?",
  "context": null
}
```

Response (`200`):

```json
{
  "success": true,
  "response": "You should avoid low-lying areas during floods."
}
```

---

## Deployment on Render

ClimateCraft is configured for Render via [`render.yaml`](render.yaml):

| Setting | Value |
| :--- | :--- |
| **Runtime** | Python |
| **Build Command** | `pip install -r requirements.txt` |
| **Start Command** | `gunicorn backend.alertsystem:app --bind 0.0.0.0:$PORT` |
| **Required Env Vars** | `OPENWEATHER_API_KEY`, `GEMINI_API_KEY` |

Set `OPENWEATHER_API_KEY` and `GEMINI_API_KEY` in the Render service's **Environment** settings (never commit secrets to the repository).

---

## Contributing

Contributions, bug reports, and feature ideas are welcome! Please review [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) before submitting a pull request.

---

## Support

If you find ClimateCraft helpful, consider giving the repository a ⭐ on [GitHub](https://github.com/rahulde2007/ClimateCraft)!

- 🐛 **Report a Bug:** [GitHub Issues](https://github.com/rahulde2007/ClimateCraft/issues)
- 💬 **Ask a Question:** [GitHub Discussions](https://github.com/rahulde2007/ClimateCraft/discussions)

---

<div align="center">

<h2 align="center">Author</h2>

<p align="center"><strong>RAHUL DE</strong></p>

<h2 align="center">License</h2>

<p align="center"><a href="LICENCE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License: MIT"></a></p>

<p align="center">ClimateCraft is open source and can be used, modified, and distributed under the terms of the <a href="LICENCE">MIT License</a>.</p>

</div>

# 🤝 Contributing to ClimateCraft

Thank you for your interest in contributing to **ClimateCraft** (*Understand. Predict. Protect.*), an **AI-Powered Climate & Disaster Intelligence Platform**.

We welcome contributions that improve:

* Live weather monitoring and five-hazard risk assessment
* Interactive GIS visualization and forecast analytics
* Google Gemini-powered ClimateBot and bilingual knowledge retrieval
* Frontend design and responsiveness
* Performance, testing, and deployment

---

# 📌 Before You Start

Please:

* Read the README carefully
* Check existing issues and pull requests
* Keep contributions focused and clean
* Follow the project structure

---

# 🚀 Getting Started

## 1️⃣ Fork the Repository

Click the **Fork** button on GitHub.

---

## 2️⃣ Clone Your Fork

```bash id="8u8e6g"
git clone https://github.com/rahulde2007/ClimateCraft.git

cd ClimateCraft
```

---

## 3️⃣ Create Virtual Environment

### Windows (PowerShell)

```bash
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

### Linux / macOS

```bash
python3 -m venv .venv
source .venv/bin/activate
```

---

## 4️⃣ Install Dependencies

```bash
pip install -r requirements.txt
```

---

## 5️⃣ Configure Environment Variables

Copy `.env.example` to `.env` in the root directory and configure your keys:

```env
OPENWEATHER_API_KEY=your_openweather_api_key_here
GEMINI_API_KEY=your_gemini_api_key_here
```

Get your API keys from:

* OpenWeatherMap: https://openweathermap.org/api
* Google AI Studio (Gemini, optional for local fallback): https://aistudio.google.com/

---

## 6️⃣ Run Locally

Start the Flask application from the repository root:

```bash
python -m backend.alertsystem
```

---

# 📂 Project Structure

```text
ClimateCraft/
├── ai_chatbot/
│   ├── __init__.py
│   ├── chatbot.py                 # Gemini 2.5 Flash & KB orchestration layer
│   └── knowledge_base/
│       ├── __init__.py
│       ├── conversation.py        # Conversational intent loader & matcher
│       ├── loader.py              # Cached JSONL loader for disaster datasets
│       ├── search.py              # Bilingual weighted TF-IDF search
│       ├── validation.py          # Knowledge-base integrity validator
│       └── data/
│           ├── conversation.jsonl # 206 conversational examples (EN/BN/bn-latn)
│           └── [15 disaster JSONL datasets] # 10,100 climate/disaster records
├── assets/
├── backend/
├── frontend/
├── tests/
├── .env.example
├── CODE_OF_CONDUCT.md
├── CONTRIBUTING.md
├── LICENCE
├── README.md
├── render.yaml
└── requirements.txt
```

---

# 🌱 Creating a Branch

Create a new feature branch before making changes:

```bash id="q4f7tw"
git checkout -b feature/your-feature-name
```

Examples:

* `feature/chatbot-improvements`
* `feature/flood-visualization`
* `fix/api-error`

---

# 🛠 Contribution Guidelines

## ✅ Code Style

* Use meaningful variable names
* Keep functions modular
* Write readable code
* Add comments where necessary

---

## ✅ Frontend Guidelines

* Keep UI responsive
* Maintain existing design consistency
* Avoid unnecessary libraries
* Use clean animations

---

## ✅ Backend Guidelines

* Handle exceptions properly
* Validate API responses
* Avoid hardcoded secrets
* Keep APIs lightweight

---

## ✅ AI Chatbot & Knowledge Base Guidelines

* Keep `ai_chatbot/chatbot.py` as an orchestration layer for **Google Gemini 2.5 Flash** (`GEMINI_API_KEY`), conversational intent matching, and knowledge retrieval—do not add large hardcoded Q&A databases to `chatbot.py`
* Keep the **10,100-record Disaster Knowledge Base** (`ai_chatbot/knowledge_base/data/*.jsonl`) separate from the **206-record Conversational Knowledge Base** (`ai_chatbot/knowledge_base/data/conversation.jsonl`)
* Add new educational records to the appropriate disaster JSONL file and everyday conversational examples to `conversation.jsonl`
* Support English, Bengali, and transliterated Bengali (`bn-latn`) naturally
* Preserve session-isolated conversation history, active weather/hazard context grounding, and graceful offline fallback
* Never present static knowledge-base records as live weather observations or risk scores
* Never commit API keys or secrets

---

# 🔐 Security Rules

## NEVER commit:

* `.env`
* API keys
* secret credentials
* tokens

Make sure `.gitignore` includes:

```gitignore
.env
__pycache__/
.venv/
.pytest_cache/
```

---

# 🧪 Testing

Before submitting, run the verification checks from the repository root:

```bash
pytest backend/test_alertsystem.py -v
python -m py_compile backend/alertsystem.py ai_chatbot/chatbot.py ai_chatbot/knowledge_base/loader.py ai_chatbot/knowledge_base/search.py ai_chatbot/knowledge_base/validation.py ai_chatbot/knowledge_base/conversation.py
python -m ai_chatbot.knowledge_base.validation
python -c "from ai_chatbot.knowledge_base import get_conversational_stats; print(get_conversational_stats())"
node --check frontend/script.js frontend/analysis.js frontend/chatbot.js frontend/navbar.js
```

Also verify:

* Frontend interactions and responsive layouts
* Live weather analysis and risk scoring
* Chatbot responses (Gemini and local fallback)

---

# 📤 Submitting Changes

## ⭐ Star the repo 

---

## 1️⃣ Commit Changes

```bash id="9s5a2m"
git add .

git commit -m "Add: short description"
```

---

## 2️⃣ Push Changes

```bash id="9q4y0k"
git push origin feature/your-feature-name
```

---

## 3️⃣ Open Pull Request

Create a Pull Request describing:

* What changed and which files were modified
* Why the change was needed
* Test results (pytest, validation, and syntax checks)
* Screenshots (if UI changes)

Please also ensure your PR:

* Keeps changes focused and avoids unrelated formatting edits
* Preserves existing application behavior
* Never exposes API keys or secrets

---

# 🐞 Reporting Bugs

When reporting bugs include:

* Error message
* Steps to reproduce
* Screenshots/logs
* Browser/OS information

---

# 💡 Suggested Contributions

You can contribute:

* Better weather analytics
* ML prediction models
* Interactive maps
* Notification systems
* Mobile responsiveness
* Accessibility improvements
* Performance optimizations
* Documentation improvements

---

# 🌍 Vision

ClimateCraft aims to make climate awareness:

* accessible
* intelligent
* real-time
* community-driven

Your contributions help improve disaster preparedness and climate awareness for everyone.

---

# ⭐ Thank You

Thank you for supporting ClimateCraft. Please Star the repo

Together we can build smarter climate resilience systems.

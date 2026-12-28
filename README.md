# PS05 - Multi-Agent AI Safety and Action Verification Framework

A security-aware multi-agent AI monorepo combining LangGraph agent orchestration, an independent Security Gateway, a Controlled Execution Engine, and the VeriGate full-stack web platform.

## Repository Structure

```text
MultiAgent/
├── backend/                        # Controlled Execution Engine & Audit Service
│   ├── models/                     # SQLAlchemy audit log models
│   ├── services/                   # Audit logging service
│   ├── tools/                      # Action registry, execution service & mock tools
│   ├── tests/                      # Execution engine unit tests (pytest)
│   ├── database.py                 # Database configuration and session helpers
│   └── exceptions.py               # Security and execution exceptions
│
├── Multi-Ai-Agent-Assistant/       # LangGraph Multi-Agent CLI & Security Gateway
│   ├── agents/                     # Research, Analysis, Planning, Execution & Verification agents
│   ├── schemas/                    # Pydantic action & security decision schemas
│   ├── security/                   # RBAC, risk scoring, decision, approval & audit engines
│   ├── tools/                      # Mock gateway tools
│   ├── tests/                      # Security & workflow test suite (pytest)
│   ├── main.py                     # CLI entry point
│   └── README.md                   # Detailed CLI & security gateway documentation
│
├── verigate/                       # VeriGate Full-Stack Web Application (React + Express)
│   ├── server/                     # Express API, orchestrator & TypeScript security modules
│   ├── src/                        # React frontend, Drizzle ORM schema & Firebase auth
│   ├── package.json                # Node/TypeScript scripts and dependencies
│   └── README.md                   # VeriGate setup instructions
│
├── security_prototypes/            # Standalone Python security & PII modules
│   ├── action_interceptor.py       # Decorator-based tool action interceptor
│   ├── interceptor_tools.py        # LangChain tool wrapper using ActionInterceptor
│   ├── permissions.py              # Role-based permission policy prototype
│   ├── pii_anonymizer.py           # Presidio PII detection and anonymization
│   ├── policy_engine.py            # Rule-based policy evaluation engine
│   └── threat_detector.py          # Deterministic & LLM-assisted threat scanner
│
├── archive/                        # Superseded early prototypes
│   └── v1_prototype/               # Initial root-level agent prototype
│
├── .env.example                    # Environment variable template
├── .gitignore                      # Git ignore rules
├── pytest.ini                      # Root pytest configuration
└── requirements.txt                # Python dependencies
```

## Quick Start

### 1. Python Environment (Backend & Multi-Agent CLI)

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Add your `GROQ_API_KEY` inside `.env`.

#### Run Backend Execution Engine Tests

```powershell
python -m pytest
```

#### Run Multi-Agent Assistant CLI & Tests

```powershell
cd Multi-Ai-Agent-Assistant
python main.py
python -m pytest tests/ -q --tb=short
```

### 2. VeriGate Web Application (Integrated with Python Backend)

Start the Python Controlled Execution Engine API from the repo root:

```powershell
.\.venv\Scripts\python.exe -m backend.api
```

In a second terminal, start the VeriGate full-stack server & React UI:

```powershell
cd verigate
npm install
npm run lint
npm run dev
```

VeriGate connects to `BACKEND_URL` (`http://127.0.0.1:8000` by default) via `/api/backend/health` and `/api/backend/execute`, delegating supported tool executions to the Python Controlled Execution Engine (with automatic fallback to the TypeScript sandbox when offline).

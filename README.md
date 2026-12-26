# PS05 - Multi-Agent AI Safety and Action Verification Framework

## Project Overview

A security-aware multi-agent AI system built using
Python, LangChain, LangGraph and Groq.

The framework coordinates specialized AI agents to
understand user requests, analyze information, generate
action plans, propose structured actions and verify
execution outcomes.

External actions are designed to pass through an
independent Security Gateway before execution.

## AI Agents

| Agent              | Responsibility                                      |
| ------------------ | --------------------------------------------------- |
| Research Agent     | Identifies relevant information and requirements    |
| Analysis Agent     | Evaluates information, feasibility and dependencies |
| Planning Agent     | Generates structured execution plans                |
| Execution Agent    | Generates validated action proposals                |
| Verification Agent | Evaluates execution outcomes                        |

## Technology Stack

- Python 3.11
- LangChain
- LangGraph
- Groq API
- Pydantic
- Python-dotenv
- HTTPX
- Pytest
- Git and GitHub

## System Architecture

```mermaid
flowchart TD
    A[User Input] --> B[Research Agent]
    B --> C[Analysis Agent]
    C --> D[Planning Agent]
    D --> E[Execution Agent]
    E --> F{External Action Required?}
    F -->|Yes| G[Security Gateway]
    F -->|No| K[End Workflow]
    G --> H[Authorization and Execution Result]
    H --> I[Verification Agent]
    I --> K
```

## Features

- Multi-agent orchestration using LangGraph
- LLM integration using Groq and LangChain
- Shared state management
- Structured action proposals using Pydantic
- Conditional workflow routing
- Mock Security Gateway for development testing
- Simulated execution verification
- Approval, rejection, modification and escalation handling

## Project Structure

```text
ps05-safety-ai/
├── agents/
│   ├── research_agent.py
│   ├── analysis_agent.py
│   ├── planning_agent.py
│   ├── execution_agent.py
│   ├── verification_agent.py
│   ├── state.py
│   └── orchestrator.py
├── schemas/
├── tools/
│   └── mock_gateway.py
├── llm_client.py
├── main.py
├── requirements.txt
├── .env.example
├── .gitignore
└── README.md
```

## Installation

### 1. Clone the Repository

Clone this repository using Git and open the project
folder in VS Code.

### 2. Create a Virtual Environment

```powershell
py -3.11 -m venv venv
```

### 3. Activate the Virtual Environment

```powershell
.\venv\Scripts\Activate.ps1
```

### 4. Install Dependencies

```powershell
python -m pip install -r requirements.txt
```

### 5. Configure Environment Variables

Copy `.env.example` to `.env`:

```powershell
Copy-Item .env.example .env
```

Add your own Groq API key inside the `.env` file.

Never commit your actual API key to GitHub.

### 6. Run the Application

```powershell
python main.py
```

## Example Task

Send an email to manager@example.com with subject
Sales Report and body December revenue was Rs. 500000.

For local testing, select one of the mock decisions:

- APPROVE
- REJECT
- MODIFY
- ESCALATE

## Development Status

- [x] Research Agent
- [x] Analysis Agent
- [x] Planning Agent
- [x] Execution Agent
- [x] Verification Agent
- [x] Basic LangGraph orchestration
- [x] Shared state management
- [x] Mock Security Gateway
- [x] Basic conditional routing
- [ ] Complete conditional routing tests
- [ ] Advanced document relevance filtering
- [ ] Real Security Gateway integration
- [ ] Final automated testing
- [ ] Platform integration

## Security Note

The current development version uses a Mock Security
Gateway for simulated authorization and execution.

It does not perform real email delivery, file deletion
or other sensitive external actions.

Production authorization and controlled execution will
be handled by the independent Security Gateway.

## Team Responsibilities

- Member 1: Multi-Agent Intelligence and LangGraph
- Member 2: Security Gateway and Policy Enforcement
- Member 3: Platform, Database and Frontend Integration

## Author

Karan Chaudhari

Member 1 - Multi-Agent Intelligence

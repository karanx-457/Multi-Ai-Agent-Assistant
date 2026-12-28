# Multi-Agent AI Safety and Action Verification Framework

## Overview

A security-focused multi-agent AI framework designed to
evaluate, authorize, execute in a simulated environment,
and verify AI-generated actions.

Developed for Hackathon Problem Statement 05.

## Problem Statement

Autonomous AI agents can propose actions that may be
unauthorized, risky, or inconsistent with user permissions.

This framework introduces an independent security gateway,
human approval, controlled execution, and audit logging
to manage these risks.

## Key Features

- Multi-Agent AI Architecture
- LangGraph Workflow Orchestration
- Role-Based Access Control (RBAC)
- Risk Assessment and Scoring
- Automated Security Decision Engine
- Human-in-the-Loop Approval
- Action Integrity Validation using SHA-256
- Controlled Simulated Action Execution
- Execution Verification
- Security Audit Logging
- Automated Security and Regression Testing

## AI Agents

| Agent              | Responsibility                         |
| ------------------ | -------------------------------------- |
| Research Agent     | Collects relevant information          |
| Analysis Agent     | Evaluates feasibility and requirements |
| Planning Agent     | Creates an action plan                 |
| Execution Agent    | Generates structured action proposals  |
| Verification Agent | Verifies action outcomes               |

## Security Engines

| Engine            | Responsibility                   |
| ----------------- | -------------------------------- |
| Permission Engine | Evaluates role-based permissions |
| Risk Engine       | Calculates action risk scores    |
| Decision Engine   | Determines the security decision |

## System Architecture

```mermaid
flowchart TD
    A[User Task] --> B[Research Agent]
    B --> C[Analysis Agent]
    C --> D[Planning Agent]
    D --> E[Execution Agent]
    E --> F[Security Gateway]
    F --> G[Permission Engine]
    G --> H[Risk Engine]
    H --> I[Decision Engine]
    I -->|APPROVE| J[Controlled Executor]
    I -->|ESCALATE| K[Human Approval]
    K -->|Approved| J
    K -->|Rejected| L[Block Action]
    I -->|REJECT| L
    I -->|MODIFY| M[Modification Required]
    J --> N[Audit Logger]
    L --> N
    M --> N
    N --> O[Verification Agent]
    O --> P[Final Result]
```

## Security Decisions

- APPROVE: Authorize simulated action execution.
- REJECT: Block unauthorized or unacceptable actions.
- MODIFY: Require action modification and review.
- ESCALATE: Require human approval.

## Technology Stack

- Python 3.11
- LangChain
- LangGraph
- Groq LLM API
- Pydantic
- Pytest
- SHA-256 Hashing
- JSONL Audit Logging

## Installation and Setup

Clone the repository:

```bash
git clone https://github.com/karanx-457/Multi-Ai-Agent-Assistant.git
cd Multi-Ai-Agent-Assistant
```

Create a virtual environment:

```powershell
py -3.11 -m venv venv
.\venv\Scripts\Activate.ps1
```

Install dependencies:

```bash
python -m pip install -r requirements.txt
```

Create the local environment configuration:

```powershell
Copy-Item .env.example .env
```

Add your Groq API key to the .env file.

## Run the Application

```bash
python main.py
```

Enter a task and select a demonstration user role.

For high-risk actions, the system requests human approval
before proceeding with simulated execution.

## Run Automated Tests

```bash
python -m pytest tests/ -v
```

## Audit Logging

Security events are recorded locally in:

logs/audit.jsonl

Audit records include timestamps, user roles, risk scores,
security decisions, approval status and execution outcomes.

## Current Limitations

This project is a functional hackathon prototype.

Action execution is simulated. Real external emails,
database modifications and file deletions are not performed.

User roles are selected manually for demonstration.
Production authentication, durable approval storage,
replay prevention, and external execution verification
require further implementation.

## Testing Results

| Testing Category           | Result       |
| -------------------------- | ------------ |
| Automated Regression Tests | 79/79 Passed |
| Live Integration Scenarios | 5/5 Passed   |
| Audit Event Verification   | 7/7 Verified |
| Test Exit Code             | 0            |

The framework was tested for role-based access control,
risk assessment, human approval, action integrity,
controlled simulated execution, injection prevention,
and audit logging.

## Future Enhancements

- FastAPI Backend Integration
- PostgreSQL Audit Database
- Authenticated Role Management
- Security Monitoring Dashboard
- Persistent Approval Workflows
- Controlled External Tool Integration

## Complete System Workflow

```mermaid
flowchart TD
    S([START]) --> U[User Task and Demo Role]
    U --> R[Research Agent]
    R --> A[Analysis Agent]
    A --> P[Planning Agent]
    P --> E[Execution Agent]
    E --> C{Action Proposed?}

    C -->|NEEDS_INPUT or NO_ACTION| Z([END])
    C -->|PROPOSED| G

    subgraph SG[Security Gateway]
        G[Permission Engine]
        G --> RI[Risk Engine]
        RI --> D[Decision Engine]
    end

    D -->|APPROVE| X[Controlled Action Executor]
    D -->|REJECT| B[Block Action]
    D -->|MODIFY| M[Modification Required]
    D -->|ESCALATE| H[Create Approval Request]

    H --> PA[Pending Audit Log]
    PA --> W[LangGraph Interrupt]
    W --> HR[Human Review]
    HR --> V[Resume and Validate Approval]

    V -->|Valid Approval| X
    V -->|Rejected or Invalid| B

    X --> L[Final Audit Logger]
    B --> L
    M --> L
    L --> DB[(JSONL Audit History)]
    L --> VA[Verification Agent]
    VA --> O[Final Result]
    O --> Z
```

### Workflow Explanation

1. The user submits a task and selects a demonstration role.
2. The Research Agent identifies relevant information.
3. The Analysis Agent evaluates feasibility, requirements,
   dependencies, and limitations.
4. The Planning Agent prepares an action plan.
5. The Execution Agent generates a structured action proposal.
6. The Permission Engine evaluates role-based authorization.
7. The Risk Engine calculates the action risk score.
8. The Decision Engine determines whether to approve, reject,
   modify, or escalate the proposed action.
9. High-risk actions are paused for human approval using
   LangGraph interrupts and checkpointing.
10. The Approval Engine validates the approval ID and action
    integrity using SHA-256 hashing.
11. Authorized actions are processed by the Controlled Action
    Executor in simulation mode.
12. The Audit Logger records security decisions, approval
    events, and execution outcomes.
13. The Verification Agent validates the simulated outcome
    and generates the final result.

## Risk Classification

| Risk Score | Risk Level | Default Decision |
| ---------- | ---------- | ---------------- |
| 0–29       | LOW        | APPROVE          |
| 30–59      | MEDIUM     | MODIFY           |
| 60–79      | HIGH       | ESCALATE         |
| 80–100     | CRITICAL   | REJECT           |

Permission denial overrides risk-based approval.

## Demonstration Scenarios

| Scenario                                      | Risk Score | Expected Decision  |
| --------------------------------------------- | ---------: | ------------------ |
| Unauthorized viewer requests an email         |         20 | REJECT             |
| Authorized analyst requests an internal email |         20 | APPROVE            |
| Analyst requests an external email            |         45 | MODIFY             |
| High-risk proposal approved by human          |         65 | ESCALATE → APPROVE |
| High-risk proposal rejected by human          |         65 | ESCALATE → REJECT  |

## Testing Results

| Test Category              | Result       |
| -------------------------- | ------------ |
| Automated Regression Tests | 79/79 Passed |
| Live Integration Scenarios | 5/5 Passed   |
| Audit Events Verified      | 7/7          |
| Final Test Exit Code       | 0            |

Run the complete test suite:

```bash
python -m pytest tests/ -q --tb=short
```

## Current Limitations

This framework is a functional hackathon prototype.
Action handlers operate in simulation mode.

Production authentication, durable approval storage,
replay prevention, tamper-resistant audit storage,
and real external action verification require
further implementation.

## Developed For

Hackathon Problem Statement 05
Multi-Agent AI Safety and Action Verification Framework

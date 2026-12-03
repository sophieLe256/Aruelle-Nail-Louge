# Aurelle Nail Lounge — AI Concierge

A salon website project with a Python multi-agent AI concierge prototype for natural customer conversations and appointment inquiries.

> **Status:** Prototype. Multi-turn terminal chat is working; actual appointment availability checks, database writes, and confirmation messages are **not yet connected**.

## Repository overview

This repository currently contains two parts:

| Directory | Purpose | Technology |
| --- | --- | --- |
| Root application (`app/`, `components/`, etc.) | Salon website / web application | Next.js 16, React 19, TypeScript, Tailwind CSS, vinext / Cloudflare tooling |
| `agent-engine/` | Terminal-based AI concierge prototype | Python, OpenAI Agents SDK, OpenAI API |

The AI engine is currently a separate prototype. Do not assume it is already integrated into the web app or a production booking database.

## AI concierge

The concierge uses an **orchestrator** that delegates to specialist agents:

```mermaid
flowchart TD
    Customer[Customer] --> CLI[Terminal chat · main.py]
    CLI --> Orchestrator[Orchestrator Agent]
    Orchestrator --> Receptionist[Receptionist Agent]
    Orchestrator --> Booking[Booking Agent]
    Orchestrator --> Technician[Technician Agent]
    Receptionist --> Orchestrator
    Booking --> Orchestrator
    Technician --> Orchestrator
    Orchestrator --> CLI
    Orchestrator -. future .-> API[Salon booking API]
    API -. future .-> DB[(Appointment database)]
```

- **Orchestrator:** Coordinates a human-friendly conversation, remembers context within the session, and consults specialists.
- **Receptionist:** Provides a warm, concise salon-receptionist style.
- **Booking specialist:** Interprets requested services, dates, times and contact details.
- **Technician specialist:** Handles technician-related requests and preferences.

### Example conversation

```text
Aurelle: Hi there! Welcome to Aurelle Nail Lounge.
         How can I help you today?
Customer: I wanna get my nails done.
Aurelle: Great! Are you thinking about a manicure, pedicure, or maybe a new set?
Customer: Gel manicure Saturday at 2 PM with Nina.
Aurelle: [Collects any remaining information and discusses the request.]
```

**Important:** The assistant may currently sound overly formal or say that it will check availability later, even though no live availability-checking tool is connected. Treat any such response as **unverified**, not an appointment confirmation.

## Run the website locally

Requirements: Node.js **22.13+** and npm.

```bash
npm ci
npm run dev
```

Open the local URL displayed in the terminal. The available scripts also include `npm run build`, `npm run start`, and `npm run lint`. Local deployment and database setup may require additional Cloudflare configuration.

## Run the AI concierge locally

Requirements: Python (use a compatible version for the pinned dependencies), an OpenAI API key with available credits, and the files under `agent-engine/`.

```bash
cd agent-engine
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Create `agent-engine/.env`:

```dotenv
OPENAI_API_KEY=your_api_key_here
```

Then run:

```bash
python main.py
```

Type `reset` to start another conversation or `exit` to quit. The prototype uses `gpt-4.1-mini` for its agents. API requests incur usage charges; ChatGPT subscriptions do not include API credits.

## Intended booking workflow

```mermaid
flowchart TD
    A[Understand request] --> B[Collect service and preferred date/time]
    B --> C[Check real availability]
    C --> D{Available?}
    D -->|No| E[Offer alternatives]
    E --> C
    D -->|Yes| F[Collect contact details]
    F --> G[Review appointment details]
    G --> H{Customer confirms?}
    H -->|No / edit| B
    H -->|Yes| I[Create appointment in backend]
    I --> J[Send confirmation]
```

This is the **target behavior**, not a currently completed end-to-end feature. The production workflow should use deterministic checks for availability, prices, confirmation and booking writes rather than trusting the language model alone.

## Roadmap

- [x] Orchestrator and specialist-agent Python modules
- [x] Multi-turn terminal conversation
- [x] Basic receptionist voice and prompts
- [ ] Confirm specialist delegation with tests / traces
- [ ] Connect structured booking state and workflow engine
- [ ] Integrate actual services, prices, technician schedules and availability
- [ ] Prevent double-booking and require explicit customer confirmation
- [ ] Connect the concierge to the website
- [ ] Add email/SMS confirmations, secure storage and customer privacy controls
- [ ] Add CI, automated tests and production deployment

## Safety and configuration

- Keep `.env`, API keys, database credentials and session data out of Git.
- Do not use real customer phone numbers or email addresses in sample conversations, tests or commits.
- Avoid logging private contact information in production.
- Never tell customers an appointment is booked until the backend has saved it successfully.
- Add authentication, authorization, rate limiting, privacy controls and transactional conflict checking before production use.

## Development note

The repository name is currently `Aruelle-Nail-Louge`; the customer-facing brand is **Aurelle Nail Lounge**.

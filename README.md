# Aurelle Nail Lounge

**Full-stack salon website & multi-agent AI concierge**

Aurelle is a portfolio project that combines a polished salon website, a database-backed appointment request API, and a conversational AI prototype built with the OpenAI Agents SDK.

<p align="center">
  <img src="docs/images/aurelle-home-desktop.jpg" alt="Aurelle Nail Lounge desktop homepage with luxury nail salon hero, navigation, and booking calls to action" width="100%" />
</p>

<p align="center">
  <sub>Desktop homepage — premium brand presentation, service discovery, and direct booking calls to action.</sub>
</p>

<p align="center">
  <img src="docs/images/aurelle-booking-desktop.jpg" alt="Aurelle Nail Lounge desktop appointment form with service, date, time, technician, and customer fields" width="100%" />
</p>

<p align="center">
  <sub>Appointment workflow — customers choose a service, preferred date and time, technician, contact details, and design notes.</sub>
</p>

[Website source](app) · [Booking API](app/api/bookings/route.ts) · [AI engine](agent-engine) · [Local setup](#getting-started)

## Project highlights

- Responsive salon website with a service catalog, gallery, business hours, contact and policy pages.
- Appointment request form with service, preferred date/time, technician selection, customer contact details and design notes.
- Server-side booking request validation, unique reference codes and persistent storage using Cloudflare D1 and Drizzle ORM.
- Python multi-agent concierge with an orchestrator, specialist agents, multi-turn conversation history and error handling.
- Separate web and AI layers designed for future integration.

## First-visit offer

The homepage offers 15% off to first-time clients, once per browser tab session. Guests can reopen it from the homepage and request it through the booking form. The request is saved with the booking notes so the salon can confirm eligibility. It cannot be combined with other offers and does not automatically change prices or collect payment.

## Website UI

The responsive customer experience uses plum and ivory tones, editorial typography, original salon artwork and clear booking calls to action. The screenshots above show the real application—not a design mockup.

### Homepage experience

The homepage guides a guest through the complete discovery flow:

1. **Brand introduction** — premium hero treatment and immediate booking CTA.
2. **Service discovery** — manicure, enhancement and pedicure categories.
3. **Trust and positioning** — sanitation, consultation and personalized-design standards.
4. **Pricing preview** — popular services with clear starting prices.
5. **Conversion** — studio hours and a second appointment CTA.
6. **Responsive navigation** — clear desktop navigation with a compact, touch-friendly mobile menu.

| Screen | Key functionality | Source |
| --- | --- | --- |
| Home | Hero, service categories, featured prices, studio hours and booking navigation | [Home](app/page.tsx) |
| Services | Grouped service menu, prices, estimated durations and add-ons | [Services](app/services/page.tsx) |
| Booking | Appointment request form, loading/error states and reference code | [Booking](app/booking/page.tsx) |
| Gallery | Nail design inspiration and booking CTA | [Gallery](app/gallery/page.tsx) |
| Contact | Studio hours and location information (final address/phone pending) | [Contact](app/contact/page.tsx) |
| Policy | Salon policy information | [Policy](app/policy) |

### Functional flow

| User action | Application behavior |
| --- | --- |
| Browse services | Reads the centralized salon catalog and presents grouped services, descriptions, durations and prices |
| Request an appointment | Collects service, date/time, technician preference, contact details and design notes |
| Submit booking | Sends JSON to the server-side booking route for validation and persistence |
| Receive reference | Returns a unique `AU-XXXXXXXX` request code and displays success/error state in the UI |
| Explore the salon | Provides gallery, contact, business-hours and policy pages through responsive navigation |
| Start an AI conversation | Routes messages through the Python orchestrator to receptionist, booking or technician specialists |

## Technology stack

| Layer | Technology |
| --- | --- |
| Web UI | Next.js 16, React 19, TypeScript, Tailwind CSS 4, Lucide |
| Web runtime | vinext, Vite, Cloudflare Workers |
| API | Next.js route handlers |
| Database | Cloudflare D1 (SQLite), Drizzle ORM |
| AI | Python, OpenAI Agents SDK, OpenAI API |
| Configuration | python-dotenv, npm, Wrangler |
| Version control | Git and GitHub |

## System architecture

```mermaid
flowchart LR
    Browser[Customer browser] --> UI[Salon website]
    UI --> Form[Booking form]
    Form --> API[POST /api/bookings]
    API --> ORM[Drizzle ORM]
    ORM --> DB[(Cloudflare D1)]
    API --> Form
    Terminal[Customer terminal] --> Runner[Python Runner]
    Runner --> O[Orchestrator]
    O --> R[Receptionist]
    O --> B[Booking specialist]
    O --> T[Technician specialist]
    O -. planned integration .-> API
```

The website booking API and Python concierge currently run separately. The dashed connection is planned, not implemented.

## Important functions

### 1. Website appointment requests

The [booking form](components/booking-form.tsx) sends JSON to `POST /api/bookings`. The [route handler](app/api/bookings/route.ts) checks required fields and email format, generates a unique reference code, inserts the request through Drizzle and returns HTTP 201 on success.

```mermaid
sequenceDiagram
    actor Customer
    participant UI as Booking form
    participant API as Booking API
    participant DB as D1 database
    Customer->>UI: Select service and enter details
    UI->>API: POST /api/bookings
    API->>API: Validate required fields and email
    alt Valid request
        API->>DB: Insert booking with requested status
        DB-->>API: Insert succeeds
        API-->>UI: 201 + confirmationCode
        UI-->>Customer: Display request reference
    else Invalid request
        API-->>UI: 400 + error
    else Database error
        API-->>UI: 500 + error
    end
```

The reference code acknowledges a **request**, not a confirmed appointment. Live schedule validation, conflict prevention and actual email delivery are not implemented.

### 2. API example

Use synthetic data only. Replace the port with the one printed by the local server, and choose a future date.

```bash
curl -X POST http://localhost:5173/api/bookings \
  -H 'Content-Type: application/json' \
  -d '{
    "service": "Gel Manicure",
    "appointmentDate": "2027-01-09",
    "appointmentTime": "2:00 PM",
    "technician": "No preference",
    "firstName": "Demo",
    "lastName": "Customer",
    "email": "demo@example.com",
    "phone": "202-555-0100",
    "notes": "Portfolio test"
  }'
```

Example successful response (illustrative code):

```json
{"confirmationCode":"AU-1234ABCD"}
```

The [database schema](db/schema.ts) stores the request reference, service, preferred date/time, technician, contact information, notes, status and creation timestamp.

### 3. Multi-agent AI concierge

The [orchestrator](agent-engine/salon_agents/orchestrator.py) exposes three specialist agents as callable tools.

| Agent | Responsibility |
| --- | --- |
| Orchestrator | Understand intent, coordinate specialists, produce one customer-facing response |
| Receptionist | Friendly tone, conversational guidance and concise questions |
| Booking | Interpret services, date/time and missing appointment details |
| Technician | Interpret technician preferences and scheduling requests |

```mermaid
flowchart TD
    A[Customer message] --> H[Conversation history]
    H --> O[Orchestrator]
    O --> R[Receptionist tool]
    O --> B[Booking tool]
    O --> T[Technician tool]
    R --> O
    B --> O
    T --> O
    O --> F[Final response]
    F --> H
```

**How the chat works, step by step**

1. `main.py` loads environment variables and displays a welcome message.
2. The customer enters a natural-language request.
3. The message is appended to the session history.
4. `Runner.run(orchestrator, input=request_history, max_turns=8)` executes the agent.
5. The orchestrator can call specialists through `Agent.as_tool()` when needed.
6. The final response is printed and `result.to_input_list()` preserves conversation context for the next turn.
7. The loop continues until the customer enters `exit`, `quit` or `bye`. Enter `reset` to clear the session.

The receptionist, booking agent and orchestrator explicitly use `gpt-4.1-mini`; the technician agent currently uses the SDK default model. The engine handles API rate-limit and connection errors.

#### Example conversation

```text
Aurelle: Hi there! Welcome to Aurelle Nail Lounge.
         How can I help you today?

Customer: I wanna get my nails done.
Aurelle: Great! Are you thinking about a manicure,
         pedicure, or maybe a new set?

Customer: Gel manicure Saturday at 2 PM with Nina.
Aurelle: [Understands the service, time and technician
         and collects remaining information.]
```

This illustrates the current terminal prototype. The model can still make unsupported promises about checking availability later; no live availability tool or automatic confirmation is connected. The following is the intended production workflow:

```mermaid
flowchart TD
    A[Identify booking intent] --> B[Collect service and preferred date/time]
    B --> C[Check backend availability]
    C --> D{Available?}
    D -->|No| E[Offer alternative times]
    E --> C
    D -->|Yes| F[Collect contact details]
    F --> G[Review request]
    G --> H{Explicit confirmation?}
    H -->|Edit| B
    H -->|Yes| I[Save booking transaction]
    I --> J[Send confirmation]
```

## Cloudflare deployment

See the [preview and production deployment runbook](docs/cloudflare-deployment.md). Automatic production deployment is opt-in. Email delivery is not part of this workflow.

## Getting started

### Prerequisites

- Git
- Node.js 22.13 or later and npm
- Python 3 with support for the pinned requirements (the original local demo used Python 3.14)
- OpenAI API key with available API credits, only for the AI engine

### Step 1 — Clone the repository

```bash
git clone https://github.com/sophieLe256/Aruelle-Nail-Louge.git
cd Aruelle-Nail-Louge
```

### Step 2 — Install website dependencies

```bash
node -v
npm ci
```

If using nvm on macOS/Linux and your Node version is too old:

```bash
nvm install 22
nvm use 22
```

### Step 3 — Start the website

```bash
npm run dev
```

Open the URL printed in the terminal (the portable development profile normally starts at http://localhost:5173).

Navigate to `/services`, `/booking`, `/gallery` and `/contact` to explore the interface.

### Step 4 — Configure local database storage

Browsing the site does not require an OpenAI key. Saving appointment requests requires a D1 binding named `DB` and an applied schema migration.

For a standalone local Worker preview, configure the D1 binding in the hosting/build environment, then build:

```bash
npm run build
```

If the build generates `dist/server/wrangler.json` with the DB binding, apply the existing migration:

```bash
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_natural_wendigo.sql
```

Then preview the built Worker:

```bash
npm start
```

Use the URL printed by Wrangler. Hosting-specific configuration may be required; if the DB binding is missing, see [db/index.ts](db/index.ts). Do not apply local test migrations to a production database.

### Step 5 — Set up the AI concierge

Open a second terminal in the cloned repository:

```bash
cd agent-engine
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

On Windows PowerShell, use `.venv\Scripts\Activate.ps1` and `Copy-Item .env.example .env` instead of the macOS/Linux activation and copy commands.

Open `.env` in your editor and set:

```dotenv
OPENAI_API_KEY=your_api_key_here
```

Obtain a key from [OpenAI Platform](https://platform.openai.com/api-keys). API billing is separate from ChatGPT subscriptions. The example file also contains a placeholder `BACKEND_URL`; it is not used to connect the current CLI to the website.

### Step 6 — Run and test the AI chat

```bash
python main.py
```

Try these messages:

| Input | What to observe |
| --- | --- |
| Hi | Friendly greeting |
| I want to get my nails done | Clarifying service question |
| Gel manicure Saturday at 2 PM with Nina | Extraction of several preferences from one message |
| Actually, Sunday works better | Context retention and preference changes |
| reset | Start a fresh conversation |
| exit | Close the CLI |

If you receive HTTP 429 with an insufficient-credit message, check API billing. If imports fail, verify the virtual environment and installed dependencies.

### Step 7 — Build and quality checks

From the repository root:

```bash
npm run lint
npm run build
```

The AI engine has a tests directory scaffold but no verified automated test suite yet. Manual conversation testing is currently the primary validation method.

## Project structure

```text
Aruelle-Nail-Louge/
├── app/
│   ├── api/bookings/route.ts
│   ├── booking/
│   ├── services/
│   ├── gallery/
│   ├── contact/
│   ├── policy/
│   └── page.tsx
├── components/
│   ├── booking-form.tsx
│   ├── site-header.tsx
│   └── site-footer.tsx
├── lib/                  # Shared salon data
├── db/                   # D1 connection and Drizzle schema
├── drizzle/              # SQL migrations
├── public/images/        # Website artwork
├── agent-engine/
│   ├── salon_agents/     # Orchestrator and specialist agents
│   ├── tools/            # Future backend tool scaffolding
│   ├── workflows/        # Workflow scaffolding
│   ├── tests/
│   ├── main.py
│   ├── requirements.txt
│   └── .env.example
├── package.json
└── README.md
```

## Implementation status & roadmap

- [x] Salon website and navigation
- [x] Booking form and request API implementation
- [x] D1 schema and migration
- [x] Multi-agent CLI and session conversation history
- [ ] Verify fresh-clone setup and end-to-end database execution
- [x] Add real desktop UI screenshots from the running application
- [ ] Add a public live demo link
- [ ] Connect AI chat to the website through a server-side API
- [ ] Implement structured booking state, real availability checks and transactional conflict prevention
- [ ] Implement rescheduling, cancellation and email/SMS confirmations
- [ ] Add automated tests, CI and production security controls

## Security and privacy

Keep API keys and database credentials in ignored environment files. Use fictional customer details in demos. Never expose OpenAI credentials in browser code. Production use requires authentication/authorization where appropriate, rate limiting, stricter request validation, private customer-data handling and reliable booking confirmation logic.

## Engineering focus

This project demonstrates full-stack web development, REST-style API design, relational data modeling, asynchronous Python programming, multi-agent orchestration and conversational UX. It is an evolving portfolio project rather than a production salon system.

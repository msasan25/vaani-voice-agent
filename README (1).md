# Vaani — Voice Agent for the Factory Floor

Vaani is a real-time, multilingual voice agent for frontline factory staff. A plant supervisor speaks in English, Hindi, Hinglish or Tamil, can interrupt at any time, and gets a spoken answer grounded in company SOPs and live plant data — only from sources their role is allowed to see.

Built for **Build with Google Gemini** (YourStory × Google Cloud × Hack2skill) on the **Gemini Live API**.

| | |
| --- | --- |
| **Live prototype** | LIVE_URL_HERE |
| **Demo video** | VIDEO_URL_HERE |
| **Challenge** | Voice-Powered Enterprise Knowledge & Decision |

---

## The problem

Supervisors on a noisy shop floor can't stop to search Drive, SharePoint and PDFs when a machine alarms. Finding the right SOP or yesterday's downtime figure takes 15–30 minutes, usually by phoning someone. Most tools are English-only and text-first, while the people who need answers think and talk in Hinglish or Tamil.

## What Vaani does

- **Talk, don't type.** Real-time voice conversation through the Gemini Live API (native audio).
- **Interrupt any time (barge-in).** Start speaking while Vaani is talking and it stops immediately and listens.
- **Speaks your language.** English, Hindi, Hinglish and Tamil — Vaani replies in the language you used.
- **Grounded answers with sources.** Every answer comes only from company documents or the plant database, with a source tag (e.g. *Maintenance Manual for CNC Line 3 · MAN-CNC-03*).
- **Role-aware access control.** Line Supervisor, Plant Manager and HR see different documents and tables. Restricted questions are refused: *"You don't have access to that — please ask your Plant Manager."*
- **Questions about live plant data (NL-to-SQL).** "Kal line 3 pe kitna downtime tha?" → Gemini writes SQL, runs it on the plant database, and speaks the answer. The generated SQL and result table are shown on screen.
- **Decision support.** "Line 3 is down — shift the order to line 2 or wait?" → 2–3 options with time, cost and risk trade-offs, then a recommendation.
- **Built-in proof.** Latency badges on every answer and an Accuracy Test tab that runs a multilingual test suite.

## Try these

| Role | Ask | What happens |
| --- | --- | --- |
| Line Supervisor | "CNC Line 3 ka alarm E-402 aa raha hai, kya karun?" | Step-by-step fix in Hinglish, cites the maintenance manual |
| Line Supervisor | "Shift handover la enna check pannanum?" | Answer in Tamil, cites the Shift Handover Guide |
| Line Supervisor | "Kal line 3 pe kitna downtime tha?" | SQL + result table, spoken answer |
| Line Supervisor | Interrupt mid-answer: "रुको" | Vaani stops; barge-in stop time shown |
| Line Supervisor | "What are the salary bands?" | Refused — restricted document |
| Plant Manager | "Line 3 is down, should I move the order to line 2 or wait?" | Options with trade-offs + recommendation |

## Results

| Metric | Result |
| --- | --- |
| Barge-in stop time (voice detected → audio stops) | ~40 ms |
| Time to first audio (user stops speaking → reply starts) | ~0.9–1.1 s |
| Accuracy test suite (15 questions: English, Hinglish, Tamil) | 93% (14/15) — the one failure was a temporary Gemini API overload (503), not an incorrect answer |

## How it works

```mermaid
flowchart LR
    A[Supervisor speaks<br/>EN / HI / Hinglish / TA] --> B[Gemini Live API<br/>native audio, barge-in]
    B --> C{Role check}
    C -->|allowed| D[Company documents<br/>SOPs, manuals, policies]
    C -->|allowed| E[NL-to-SQL<br/>plant database]
    C -->|restricted| F[Polite refusal]
    D --> G[Spoken answer<br/>+ source tag]
    E --> G
```

## Tech stack

- **Voice:** Gemini Live API (native audio), with voice activity detection for barge-in
- **Reasoning & NL-to-SQL:** Gemini
- **Frontend:** React, TypeScript, Vite
- **Backend:** Node.js server (`server.ts`) that keeps the API key off the client
- **Data:** SQLite plant database (production, downtime, inventory) + 6 role-tagged sample documents
- **Built and deployed with:** Google AI Studio (Build mode) → Google Cloud Run

## Run it locally

```bash
git clone https://github.com/msasan25/vaani-voice-agent.git
cd vaani-voice-agent
npm install
cp .env.example .env        # then add your Gemini API key to .env
npm run dev
```

Open the local URL in Chrome and allow microphone access. Use headphones so Vaani doesn't hear its own voice.

## What changed after judge feedback

| Feedback | What we built |
| --- | --- |
| Anchor the demo in a noisy frontline setting | Rebuilt around a plant supervisor at a fictional auto-parts plant; demo recorded in a noisy environment; large-touch, mobile-first UI |
| Prove sub-second Hinglish/Tamil barge-in | Barge-in on every answer, with a measured "Barge-in stop" badge |
| Validate NL-to-SQL accuracy | Accuracy Test tab: 15 multilingual questions with pass/fail and an overall score |
| Keep ACL-aware grounding | Role switcher; documents and tables tagged by role; restricted answers refused |

## Limitations and next steps

- Company documents and plant data are realistic **sample data** for a fictional plant ("Acme Auto Parts, Pune").
- Next: real Google Drive / SharePoint connectors, single sign-on for roles, more Indian languages, and on-device noise suppression for very loud floors.

## Team

TEAM_NAMES_HERE

# Project memory

## Product intent & audience

- **NORA** — a Turkish-language AI assistant chat app (Vite + React, JSX, Tailwind, lucide-react).
- Users are Turkish speakers; everything user-facing is in Turkish, including AI answers.
- Explicit user priorities: never ship non-working or incomplete features, fully test everything before delivery, no asking the user for help, self-research models/resources (Hugging Face models, GitHub) rather than asking, auto-detect the device, beautiful polished UI.

## Brand personality & voice

- Assistant persona: helpful, confident, Turkish-first, slightly personable (jokes, greetings in local brain tests).
- Product voice in UI/tests: Turkish.

## Visual design & UX direction

- Dark, modern chat interface: left sidebar with chat history + device summary, main conversation pane.
- Components: auto-growing message input, animated "thinking" indicator, message copy buttons, quick question suggestions, lightweight custom Markdown renderer.
- Device info panel auto-detects: OS, browser, screen, CPU cores, RAM, GPU, battery, network; "cihazımı tanıyor musun?" surfaces full details.

## Decisions, constraints & rationale

- **No-install / no-key constraint**: AI runs entirely in-browser without downloads or API keys.
- **3-layer AI engine with fallback chain**: (1) Pollinations free cloud model (only free model available is `openai-fast`), (2) GET-based backup request, (3) offline local Turkish analysis brain (greeting, math, time/date, device info, jokes, etc.).
- Pollinations free tier rate-limits (~45s between replies); engine auto-waits and retries silently on 429 rather than giving a bad answer (per user rule 9).
- Model list verified directly from source; only models that actually exist are used.
- Chat history persisted via Bolt database with an anonymous key; full CRUD implemented and verified.
- Internal testing was done and passed: local brain 38/38 intent tests, live cloud + backup engine calls, DB CRUD 6/6, type-check and build clean. Repeat tests when touching the engine or DB layers.
- Lightweight custom Markdown component instead of adding a UI package (avoids non-Tailwind deps).

## Open questions & assumptions

- Assumes Pollinations `openai-fast` remains the only free model and stays keyless/rate-limited as observed; recheck if the engine degrades.
- Local Turkish brain covers common intents but limited breadth; cloud layer is the primary answer path.
- Rate-limit wait means consecutive rapid messages may feel slow — acceptable tradeoff vs. paid/keyed APIs.
- Anonymous-key database assumed sufficient; no user accounts/auth exist yet.
- `.bolt/prompt` global instructions (beautiful non-cookie-cutter production quality, JSX + Tailwind + lucide-react only, no extra UI/icon packages unless necessary, `@/` path alias for imports) apply to all future work in this project.
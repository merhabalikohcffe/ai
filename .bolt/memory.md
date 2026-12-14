# Project memory

## Product intent & audience

- **NORA** — a Turkish-language AI assistant chat app (Vite + React, JSX, Tailwind, lucide-react).
- Users are Turkish speakers; everything user-facing is in Turkish, including AI answers.
- Explicit user priorities: never ship non-working or incomplete features, fully test everything before delivery, no asking the user for help, self-research models/resources (Hugging Face, GitHub) rather than asking, beautiful polished UI.

## Brand personality & voice

- Assistant persona: helpful, confident, Turkish-first, slightly personable (jokes, greetings in local brain tests).
- UI voice: Turkish throughout.

## Visual design & UX direction

- **UI now follows ChatGPT's layout** (per user request "chatgpt arayüzü yap"):
  - Collapsible left sidebar: new-chat button, chat history, device summary at bottom.
  - Balloon message layout: user messages right-aligned in gray bubbles; NORA's replies left with a round logo avatar; copy button appears on hover.
  - Centered pill-shaped composer at bottom, auto-growing while typing; send button appears only when there's input (black in light mode, white in dark).
  - Greeting screen: large centered "Merhaba, ben NORA" heading with quick-question cards.
- **Light/dark theme toggle** (top-right moon/sun button), preference persisted; ChatGPT-like palette — clean white / dark gray tones.
- Previously dark-only; light mode is now default alongside dark.
- Custom lightweight Markdown renderer, lucide-react icons for logos.

## Decisions, constraints & rationale

- **No-install / no-key constraint**: AI runs entirely in-browser without downloads or API keys.
- **3-layer AI engine with fallback chain**: (1) Pollinations free cloud model (only free model available is `openai-fast`), (2) GET-based backup request, (3) offline local Turkish analysis brain (greeting, math, time/date, device info, jokes, etc.).
- Pollinations free tier rate-limits (~45s between replies); engine auto-waits and retries silently on 429 rather than giving a bad answer.
- Model list verified from source; only actually-existing models used.
- Chat history persisted via Bolt database with an anonymous key; full CRUD implemented and verified. Keep the key only in secure storage — never hardcode it in source or memory.
- Internal testing passed: local brain 38/38 intent tests, live cloud + backup calls, DB CRUD 6/6, type-check and build clean. Re-run these when touching engine, DB, or UI layers.
- Lightweight custom Markdown component instead of adding a UI package (avoids non-Tailwind deps).
- Engine, device detection, and history logic were left untouched during the UI redesign; verified via code review + build since browser preview couldn't fully render without DB keys in the test environment.

## Open questions & assumptions

- Assumes Pollinations `openai-fast` remains the only free model and stays keyless/rate-limited; recheck if the engine degrades.
- Local Turkish brain covers common intents but limited breadth; cloud layer is the primary answer path.
- Rate-limit wait makes rapid consecutive messages slow — accepted tradeoff vs. paid/keyed APIs.
- No user accounts/auth exist; anonymous-key database assumed sufficient.
- UI redesign not yet visually verified in a real browser by the user — watch for reported layout/theme issues on next turn.
- `.bolt/prompt` global instructions (production-quality non-cookie-cutter design, JSX + Tailwind + lucide-react only, no extra UI/icon packages unless necessary, `@/` path alias) apply to all future work.
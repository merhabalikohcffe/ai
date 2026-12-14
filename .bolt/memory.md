# Project memory

## Product intent & audience

- **NORA** — a Turkish-language AI assistant chat app (Vite + React, JSX, Tailwind, lucide-react).
- Users are Turkish speakers; everything user-facing is in Turkish, including AI answers.
- Explicit user priorities: never ship non-working or incomplete features, fully test everything before delivery, no asking the user for help, self-research models/resources (Hugging Face, GitHub) rather than asking, beautiful polished UI.

## Brand personality & voice

- Assistant persona: helpful, confident, Turkish-first, slightly personable (jokes, greetings in local brain tests).
- UI voice: Turkish throughout.

## Visual design & UX direction

- UI follows ChatGPT's layout, refined to match a user-provided reference screenshot:
  - Narrow, simple collapsible left sidebar with top NORA title and panel-collapse button; chat history; device summary.
  - Centered "Nereden başlayalım?" start screen with quick-question cards (greeting heading text changed from "Merhaba, ben NORA").
  - Balloon message layout: user messages right in gray bubbles; NORA replies left with round logo avatar; copy button on hover.
  - Wide, rounded ChatGPT-style pill composer at bottom, auto-growing; send button only when input present (black in light mode, white in dark).
- **Top-right must stay completely empty** — no sign-in/register/account text or buttons (explicit user request "sağ üsteki oturum açma yazıları olmasın").
- Theme toggle moved from top-right into the bottom of the left panel.
- Light mode default alongside dark; clean white / dark-gray palette.
- Custom lightweight Markdown renderer, lucide-react icons for logos.

## Decisions, constraints & rationale

- **No-install / no-key constraint**: AI runs entirely in-browser without downloads or API keys.
- **3-layer AI engine with fallback chain**: (1) Pollinations free cloud model (only free model: `openai-fast`), (2) GET-based backup request, (3) offline local Turkish analysis brain (greeting, math, time/date, device info, jokes, etc.).
- Pollinations free tier rate-limits (~45s between replies); engine auto-waits and retries silently on 429.
- Model list verified from source; only actually-existing models used.
- Chat history persisted via Bolt database with an anonymous key; full CRUD implemented and verified. Keep the key only in secure storage — never hardcode it in source or memory.
- Internal testing passed: local brain 38/38 intent tests, live cloud + backup calls, DB CRUD 6/6, type-check and build clean. Re-run when touching engine, DB, or UI layers.
- Lightweight custom Markdown component instead of adding a UI package (avoids non-Tailwind deps).
- Engine, device detection, and history logic left untouched during UI redesigns; verified via code review + build since browser preview couldn't fully render without DB keys in the test environment.
- No user accounts/auth exist by design — user explicitly wants no sign-in UI; anonymous-key database assumed sufficient.

## Open questions & assumptions

- Assumes Pollinations `openai-fast` remains the only free model and stays keyless/rate-limited; recheck if the engine degrades.
- Local Turkish brain covers common intents but limited breadth; cloud layer is the primary answer path.
- Rate-limit wait makes rapid consecutive messages slow — accepted tradeoff vs. paid/keyed APIs.
- Latest sidebar/start-screen redesign not yet visually confirmed by the user in a real browser — watch for reported layout/theme issues on next turn.
- `.bolt/prompt` global instructions (production-quality non-cookie-cutter design, JSX + Tailwind + lucide-react only, no extra UI/icon packages unless necessary, `@/` path alias) apply to all future work.
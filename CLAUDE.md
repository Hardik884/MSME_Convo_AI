@AGENTS.md

# MSME Conversational AI

A conversational AI workspace for consultants and NGO field staff who help micro and small
enterprises in India. Users capture information about an enterprise through chat; the AI
builds a structured profile, asks follow-up questions, identifies problems, researches
solutions, produces usable outputs, and learns from outcomes.

## Seven capabilities (all in one chat workspace)
1. Information capture – user types/speaks notes into chat.
2. Enterprise memory – structured profile (6 discovery sections) + facts with embeddings.
3. Dynamic investigation – AI asks follow-ups aimed at the weakest profile sections.
4. Problem identification – problems with evidence (fact ids), severity, priority.
5. Solution development – web research (Tavily) + 2-4 compared options.
6. Execution – AI produces usable outputs (messages, costings, checklists, plans).
7. Outcome and learning – results recorded, problem status + profile updated.

Six discovery sections: business, value_creation, economics, operations, aspirations,
constraints_opportunities.

## Constraints
- Must run entirely on free tiers: Next.js (App Router, TypeScript) on Vercel Hobby,
  Supabase free (Postgres, Storage, pgvector), Google Gemini API free tier, Tavily free tier.
- All LLM calls go through `src/lib/ai/provider.ts`. Provider and model names come from env
  vars (`AI_PROVIDER=gemini|groq`, `AI_MODEL`, `AI_EMBED_MODEL`).
- Mobile-first UI (field staff use low-cost Android phones on slow networks). Tailwind with
  small in-house components in `src/components/ui.tsx` (no heavy client libraries).
  Always dark: true-black theme (tokens in `src/app/globals.css`), Figtree font, `lucide-react`
  icons (no emoji as icons).
- Simple English in the UI; all UI strings live in `src/lib/strings.ts` (Hindi/Marathi later).
- Never store secrets in code. Use `.env.local`; `.env.example` documents every variable.
- Every AI-proposed change to the enterprise profile must be reviewed (accept/edit/reject)
  by the user before it is saved.
- Sign-in is email + password. There is one team (`SHARED_ORG_ID` in
  `src/lib/workspace.ts`): every account joins it when created (no approval), so the
  link must stay inside the team. Members see the same enterprises and chats. Access is
  enforced by Row Level Security (`20261221000000_team_login.sql`); API routes start with
  `requireMember()`.
- Screens stay in sync: database triggers send a small note to the team's private Realtime
  channel, and `src/lib/team-sync.ts` tells screens what to reload. New tables that teammates see
  need the `notify_team` trigger.
- AI answers: calculations are written by the model as `{{= expr}}` and filled in by
  `src/lib/calc.ts`; chat replies cite the context as [S3] (`src/lib/ai/citations.ts`); older chat
  is folded into `enterprises.chat_summary` after each reply.
- Small, readable code. README explains setup and deployment for a non-expert.

## Architecture notes
- Next.js 16 with Cache Components: pages are thin server files that render client
  components inside `<Suspense>`. Data is read in the browser with the Supabase browser
  client with the public anon key. AI work happens in route handlers under `src/app/api/`.
- Database schema: `supabase/migrations/`. Run tests with `npm test`.

# MSME Conversational AI

A conversational AI workspace for consultants and NGO field staff who support micro and small
enterprises (MSMEs) in India. You talk about an enterprise in a chat; the AI builds a structured
profile, asks follow-up questions, identifies problems, researches solutions, produces usable
documents, and learns from outcomes. It runs entirely on free tiers.

## What it does: the seven capabilities

| Capability | How the user experiences it |
|---|---|
| Information capture | Type (or speak, English/Hindi) notes into the chat, or attach documents with 📎 |
| Team library | Shared documents for the whole team (scheme guidelines, your playbook, trusted suppliers and buyers). Relevant passages are used for every enterprise |
| Web links | Add the business's website, Google Maps listing, Instagram or shop page; the AI reads it |
| Monthly numbers | Sales, costs and units per month; the AI sees profit, margin and trends |
| Registrations checklist | Udyam, GST, FSSAI, bank account, loans… as yes / no / applied (never ID numbers) |
| Market prices | "Check mandi price" shows today's wholesale prices (Agmarknet) and can save them to the record |
| Feedback | 👍 / 👎 on answers and documents. Notes on what was wrong go into later briefings; liked or corrected documents become examples |
| Learning across enterprises | Results from similar enterprises (same sector or place) are shown to the AI |
| Document reading | Upload PDFs (even scanned), photos of bills or registers, Word, Excel, PowerPoint, text or voice notes. The AI reads them, summarises them, adds facts, proposes profile updates, and uses the relevant passages in later answers |
| Enterprise memory | AI remembers facts and the profile; relevant facts are retrieved for every reply |
| Dynamic investigation | AI asks 1–2 follow-up questions aimed at the weakest profile sections |
| Problem identification | Every 3 messages (or "Find problems") the AI proposes problems with evidence, severity and priority |
| Solution development | "Research solutions" searches the web (Tavily) and compares 2–4 options with cost, effort, impact and sources |
| Execution | "Create output" produces supplier comparisons, WhatsApp messages (English + Hindi), costing sheets, scheme checklists, action plans and listings. Copy, share on WhatsApp, or save as PDF |
| Outcome and learning | Report results in chat or with "Record outcome"; problem status, profile and learnings update |

Every profile change the AI proposes is reviewed (accept / edit / reject) before it is saved.

The profile follows six discovery sections: **Business, Value creation, Economics, Operations,
Aspirations, Constraints & opportunities**.

## Free stack

| Part | Service | Free-tier notes |
|---|---|---|
| Web app | Next.js on **Vercel** (Hobby) | Hobby is for non-commercial use. For paid client work use Vercel Pro or Cloudflare |
| Database, memory | **Supabase** (Postgres, pgvector) | 500 MB. Pauses after 7 days without use; restore from the dashboard |
| Uploaded files | **Supabase Storage** (private bucket) | 1 GB. Files up to 15 MB each |
| AI model | **Google Gemini API** (free tier) | Google may use free-tier data to improve its models. Don't enter personal IDs or bank details |
| Backup AI | **Groq** (Llama) | Set `AI_PROVIDER=groq` |
| Web research, web links | **Tavily** | ~1,000 credits/month. Search results are cached for 7 days |
| Market prices | **data.gov.in** (Agmarknet) | Free API key. Prices cached for a day |

---

## Setup, step by step

### 1. Accounts and keys (all free)
1. **Supabase**: go to https://supabase.com, choose *New project*, and pick a region near India (Mumbai).
   Save the database password somewhere safe.
2. **Gemini key**: go to https://aistudio.google.com, choose *Get API key*, then *Create API key*.
3. **Tavily key** (optional, for web research): go to https://app.tavily.com and copy your API key.
4. **Groq key** (optional backup): go to https://console.groq.com, then *API Keys*.
5. **data.gov.in key** (optional, for mandi prices): sign up at https://data.gov.in, then
   *My Account* → copy your API key.

### 2. Create the database
1. In Supabase, open **SQL Editor** and choose **New query**.
2. Open `supabase/migrations/20261218000000_init.sql` from this project, copy all of it,
   paste it in, and click **Run**. You should see "Success".
3. Choose **New query** again and do the same with
   `supabase/migrations/20261218010000_demo_data.sql` (older sample data; a later file removes it, but the files must run in order).
4. Do the same once more with `supabase/migrations/20261219000000_documents.sql`
   (document uploads, team library, web links: tables, search, and the private `documents` storage bucket).
5. Then `supabase/migrations/20261219010000_learning_and_numbers.sql`
   (registrations checklist, monthly numbers, feedback, learning across enterprises).
6. Then `supabase/migrations/20261220000000_shared_workspace.sql` (one shared workspace).
7. Then `supabase/migrations/20261220010000_api_grants.sql`
   (lets the app reach the tables; newer Supabase projects need this).
8. Then `supabase/migrations/20261221000000_team_login.sql`
   (sign-in, live updates; only team members can see anything).
9. Then `supabase/migrations/20261222000000_owner_approval.sql`.
10. Then `supabase/migrations/20261223000000_open_sign_up.sql`
   (anyone who creates an account is in the team).
11. And finally `supabase/migrations/20261224000000_chat_summary.sql`
   (a running summary of long chats).
12. Go to **Authentication → Sign In / Providers → Email** and turn **Confirm email** off. The free
   plan sends only a few emails an hour, so people could get stuck waiting for one.

### 3. Run it on your computer
You need Node.js 20 or newer.

```bash
npm install
cp .env.example .env.local     # on Windows PowerShell: Copy-Item .env.example .env.local
```

Open `.env.local` and fill in:
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`: in Supabase, go to **Project Settings → API**
  (the "anon / public" key).
- `GEMINI_API_KEY`, and optionally `TAVILY_API_KEY` / `GROQ_API_KEY` / `GEMINI_BACKUP_API_KEY`.

```bash
npm run dev
```

Open http://localhost:3000, and choose **Create account**.
The first account is marked as the team's owner.

### 4. Deploy to Vercel (free)
1. Push this project to GitHub.
2. At https://vercel.com, choose **Add New → Project**, import the repository, and keep the defaults.
3. Under **Environment Variables**, add the same values as in `.env.local`.
4. Click **Deploy**. When it finishes, open your URL (e.g. `https://msme-conversational-ai.vercel.app`)
   and share it only with your team: anyone with the link can create an account and see everything.

## Working as a team
Everyone signs in with their own email and password, and shares **one workspace**: the same
enterprises, chats, team library, numbers and results.

- **Same chat, live.** When a teammate writes, or the AI replies to them, it appears on your screen
  within a second or two, with their name on it. Profile, problems, outputs and files update too.
- **Team progress** (in the side menu) shows every enterprise: its stage, profile %, open problems,
  outputs, results, and who last wrote.
- **Adding people.** Send them the app's link; they choose **Create account** and are in straight
  away. **Keep the link inside the team:** anyone who has it can create an account and read and
  change all your enterprises. To lock someone out, delete their user in Supabase
  (**Authentication → Users**), though they could create a new account with the link.
- **Forgotten password.** The app has no reset emails yet (they need an email service). In Supabase,
  open **Authentication → Users**, delete that user, and let them create an account again.
  Their chats and records stay, but their name no longer shows on older messages.

## How the AI keeps answers reliable
- **What it reads.** Each reply sees the profile, monthly numbers, the most relevant facts and
  document passages, team-library passages, problems, results, team feedback, and the recent chat.
  Limits are in `src/lib/ai/memory.ts`.
- **Long chats.** The newest messages are read in full. Older ones are folded into a running
  summary for each enterprise, updated in the background after a reply.
- **Sums are done by the app, not the AI.** The AI writes each calculation as `{{= 200*30}}` and
  the app puts in the exact result (`src/lib/calc.ts`). A calculation that cannot be worked out
  shows as "[check: …]".
- **Hindi, Marathi and Hinglish.** Notes can be in any of these, typed or by voice. Facts are
  saved in simple English, and spoken amounts get their exact number first ("dedh lakh" →
  150000, `src/lib/indian-numbers.ts`). A question in Hindi or Marathi gets an answer in the same
  language.
- **Sources.** Chat replies mark what they rely on with small numbers. Tap a number, or
  **Based on … sources** under the reply, to see the note, document or profile it came from.
  The AI is told to say "I don't know" rather than guess.

## Checking AI answers (test set)
`npm run eval` sends 8 realistic cases to the real AI and checks the answers: notes in Hinglish,
Hindi and Marathi, a plain question, a sum, a loan EMI, a question it cannot answer, and a question
in Hindi. It uses 8 requests from your free quota, so run it after changing prompts or models.
Answers vary a little, and a busy model can fail a case: run it again before changing anything.
The cases are in `evals/answers.eval.ts`; add new ones there when you find a bad answer.

## Switching AI models later
All AI calls go through `src/lib/ai/provider.ts`:
- `AI_PROVIDER=groq` uses Groq (Llama 3.3 70B by default).
- `AI_MODEL=...` picks another model. The default is `gemini-3.5-flash-lite`, which answers in 1-2
  seconds; when its free quota is busy, or it is slow to start, the app switches to
  `gemini-3.1-flash-lite` by itself. If both are busy it tries `gemini-3-flash-preview`,
  `gemini-3.8-flash`, `3.6-flash`, `3.5-flash`, `gemini-helium` and `gemini-4-hydrogen` (about 20 free
  requests a day each), and last the weaker `gemma-4` models (14,400 a day). `AI_FALLBACK_MODEL` sets your own comma-separated
  backup list, or `none`.
- **More capacity:** set `GEMINI_BACKUP_API_KEY` to a key from a Google project with billing turned
  on. It is used only when every model is out of quota on the main key, so you pay only for the
  overflow. Set a budget alert in Google Cloud. (Google's terms do not allow extra free projects
  to get around free limits.) The Vercel logs show "(backup key)" whenever it is used.
- Each model has its own free daily quota. Plain questions in chat use one AI request; messages
  with new information use two (reply + saving notes).
- Don't change `AI_EMBED_MODEL` once you have data: memory saved with one embedding model can't be
  searched with another.
- To use a paid model (e.g. Claude) once you have clients, add a branch in `provider.ts`.
  The rest of the app does not change.

## Development

```bash
npm run dev        # local server
npm test           # unit tests (schemas, parsing, profile logic)
npm run lint       # eslint
npm run typecheck  # TypeScript
npm run build      # production build
```

Project layout:

```
supabase/migrations/      database schema, access rules, team sign-in
src/proxy.ts              sends signed-out people to the sign-in page
src/lib/workspace.ts      the team id everyone belongs to
src/lib/team-sync.ts      live updates between teammates
src/lib/profile.ts        six discovery sections, fields, completeness
src/lib/ai/provider.ts    Gemini / Groq / embeddings (only place that calls an LLM)
src/lib/ai/prompts.ts     all prompts
src/lib/ai/extract.ts     facts + profile proposals + outcomes from a message
src/lib/ai/memory.ts      builds the context the AI sees (profile, relevant facts, documents, problems…) and the chat summary
src/lib/ai/citations.ts   source numbers in chat replies
src/lib/calc.ts           exact arithmetic for AI answers
src/lib/ai/ingest.ts      reads an uploaded document or web page: text → passages → summary, facts, proposals
src/lib/numbers.ts        monthly numbers: profit, margin, trends for the AI
src/lib/registrations.ts  registrations checklist
src/lib/market.ts         mandi prices from data.gov.in
src/lib/doc-text.ts       reads Word / Excel / PowerPoint files; splits text into passages
src/lib/research.ts       Tavily web search with caching
src/app/api/...           chat (streaming), documents, problems, solutions, outputs, outcomes, summary
src/components/workspace  chat, profile, problems, outputs, files UI
src/lib/strings.ts        all UI text (for Hindi/Marathi later)
```

## Troubleshooting
- **"The free AI quota is busy"**: the Gemini free tier allows a limited number of requests per
  minute. Wait a minute, or set `AI_PROVIDER=groq`.
- **Uploading a document shows "Bucket not found"** or a permission error: run the third SQL file
  (setup step 2.4).
- **Monthly numbers, registrations or 👍/👎 don't save**: run the fourth SQL file (setup step 2.5).
- **"Row-level security" or "permission denied" errors, or the enterprise list stays empty**:
  run the last six SQL files in order (setup steps 2.6 to 2.11).
- **"Account created. Open the link we emailed you"**: *Confirm email* is still on (setup step 2.12).
- **A teammate's messages only show after a refresh**: check that step 2.8 ran without errors.
- **"Market prices need DATA_GOV_API_KEY"**: add the free key from data.gov.in (setup step 1.5).
- **A web link says "could not be read"**: Instagram and Google Maps often block reading. Use the
  business's own website, or copy the details (reviews, prices) into the chat.
- **"Reading PDFs, photos and voice notes needs GEMINI_API_KEY"**: these are read by Gemini even
  when chat uses Groq. Word, Excel, PowerPoint and text files work without it.
- **An old `.doc` or `.xls` file is refused**: open it and save it as `.docx`, `.xlsx` or PDF.
- **Nothing loads after a week of no use**: Supabase paused the free project. Open the
  Supabase dashboard and click *Restore*.

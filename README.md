# MSME Mitra

A conversational AI workspace for consultants and NGO field staff who support micro and small
enterprises (MSMEs) in India. You talk about an enterprise in a chat; the AI builds a structured
profile, asks follow-up questions, identifies problems, researches solutions, produces usable
documents, and learns from outcomes. It runs entirely on free tiers.

## What it does: the seven capabilities

| Capability | How the user experiences it |
|---|---|
| Information capture | Type (or speak, English/Hindi) notes into the chat |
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
| Database, login, memory | **Supabase** (Postgres, Auth, pgvector) | 500 MB. Pauses after 7 days without use; restore from the dashboard |
| AI model | **Google Gemini API** (free tier) | Google may use free-tier data to improve its models. Don't enter personal IDs or bank details |
| Backup AI | **Groq** (Llama) | Set `AI_PROVIDER=groq` |
| Web research | **Tavily** | ~1,000 searches/month. Results are cached for 7 days |

---

## Setup, step by step

### 1. Accounts and keys (all free)
1. **Supabase**: go to https://supabase.com, choose *New project*, and pick a region near India (Mumbai).
   Save the database password somewhere safe.
2. **Gemini key**: go to https://aistudio.google.com, choose *Get API key*, then *Create API key*.
3. **Tavily key** (optional, for web research): go to https://app.tavily.com and copy your API key.
4. **Groq key** (optional backup): go to https://console.groq.com, then *API Keys*.

### 2. Create the database
1. In Supabase, open **SQL Editor** and choose **New query**.
2. Open `supabase/migrations/20261218000000_init.sql` from this project, copy all of it,
   paste it in, and click **Run**. You should see "Success".

### 3. Configure sign-in
In Supabase, go to **Authentication → URL Configuration**:
- **Site URL**: `http://localhost:3000` for now (change it to your Vercel URL later).
- **Redirect URLs**: add `http://localhost:3000/auth/callback` (and later
  `https://YOUR-APP.vercel.app/auth/callback`).

> Supabase's built-in email sender allows only a few sign-in emails per hour. For a team,
> add free SMTP (e.g. Brevo or Resend) under **Authentication → Emails → SMTP settings**.

### 4. Run it on your computer
You need Node.js 20 or newer.

```bash
npm install
cp .env.example .env.local     # on Windows PowerShell: Copy-Item .env.example .env.local
```

Open `.env.local` and fill in:
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`: in Supabase, go to **Project Settings → API**
  (the "anon / public" key).
- `GEMINI_API_KEY`, and optionally `TAVILY_API_KEY` / `GROQ_API_KEY`.

```bash
npm run dev
```

Open http://localhost:3000, enter your email, and click the link in the email.

### 5. Deploy to Vercel (free)
1. Push this project to GitHub.
2. At https://vercel.com, choose **Add New → Project**, import the repository, and keep the defaults.
3. Under **Environment Variables**, add the same values as in `.env.local`.
4. Click **Deploy**. When it finishes, copy your URL (e.g. `https://msme-mitra.vercel.app`).
5. Back in Supabase **Authentication → URL Configuration**, set **Site URL** to that URL and add
   `https://msme-mitra.vercel.app/auth/callback` to **Redirect URLs**.

## Working as a team
Each person who signs up gets their own organisation. To share enterprises, one person opens
**⚙︎** in the enterprise list and shares the **join code**. Colleagues enter it under
*Join a colleague's organisation*. Everyone in an organisation sees the same enterprises.
Row Level Security in the database keeps organisations separate.

## Switching AI models later
All AI calls go through `src/lib/ai/provider.ts`:
- `AI_PROVIDER=groq` uses Groq (Llama 3.3 70B by default).
- `AI_MODEL=...` picks another model, e.g. a newer Gemini Flash.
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
supabase/migrations/      database schema + RLS policies
src/proxy.ts              session refresh + redirect to /login
src/lib/profile.ts        six discovery sections, fields, completeness
src/lib/ai/provider.ts    Gemini / Groq / embeddings (only place that calls an LLM)
src/lib/ai/prompts.ts     all prompts
src/lib/ai/extract.ts     facts + profile proposals + outcomes from a message
src/lib/ai/memory.ts      builds the context the AI sees (profile, relevant facts, problems…)
src/lib/research.ts       Tavily web search with caching
src/app/api/...           chat (streaming), problems, solutions, outputs, outcomes, summary
src/components/workspace  chat, profile, problems, outputs UI
src/lib/strings.ts        all UI text (for Hindi/Marathi later)
```

## Troubleshooting
- **"The free AI quota is busy"**: the Gemini free tier allows a limited number of requests per
  minute. Wait a minute, or set `AI_PROVIDER=groq`.
- **Sign-in link doesn't work**: check the Redirect URLs in Supabase (step 3), and open the link
  on the same device and browser.
- **Nothing loads after a week of no use**: Supabase paused the free project. Open the
  Supabase dashboard and click *Restore*.

# Shortlist: ATS-ready resumes, tailored to the job

A visitor pastes a **job title**, the **job description** and their **current resume** (or uploads a PDF or Word
file). Claude (Anthropic's best model, Claude Opus 5.5) rewrites the resume for that job and the visitor gets:

- the tailored resume, shown on the page, with **Download Word** and **Download PDF** buttons (both files are made in the browser; jsPDF 3.0.4, MIT, in `public/vendor/`);
- **Edit resume**: click any text on the preview to change it, press Enter in a bullet to add one, empty a bullet to delete it, or **Undo my edits**; downloads include the edits;
- **Review every change**: each rewritten line next to the original, with **Keep rewritten** / **Use my original** per line (the downloads use what the visitor picks);
- **[X] number blanks**: where a number would help but the resume doesn't give one, Claude leaves `[X]` instead of guessing (at most 4). Blanks are highlighted, and Word/PDF downloads and the cover letter wait until every `[X]` is filled in;
- **Suggest fixes** (one Claude request, uses 1 run): a better version of each line the checklist flags (**Use this** / **Dismiss**), and an honest bullet for each requirement the resume only partly covers (**Add to <job>**). Numbers it can't know come back as `[X]`;
- a **Fix-it checklist**: line-by-line fixes (blanks, weak openers, repeated first words, "I/my", long bullets, bullets without numbers, job title missing from the summary). Clicking a line jumps to it in edit mode. Runs in the browser, no AI cost;
- a **cover letter** for the same job, written from the tailored resume (nothing invented, nothing made up about the employer), editable on the page, as Word or PDF; each letter counts as one of the day's rewrites and runs at medium effort;
- an **ATS health check** (12 instant checks run in the browser, no AI cost: contact details, weak openers, "I/my", long bullets, date formats, emoji, length...), updated live while editing;
- **My applications**: the last 10 tailored resumes, saved only in the visitor's browser, to reopen, edit and download again for free;
- one **standard ATS-friendly design** for everyone: centred name and contact block, black name and section headings with a thin rule, job title and dates on one line, company in italics;
- **How your resume answers the job**: each of the job's main duties, marked Covered / Partly / Not yet, with where the new resume proves it;
- a **keyword match score** (before → after) and every key term from the job, marked *already there*, *now worded in* or *not on your resume*;
- a **Check before you send** list (reworded claims to confirm, places where a number would help);
- **Gaps**: requirements they don't meet, with honest suggestions;
- a short **What changed** list.

Claude doesn't just add keywords: it works out the job's core responsibilities, finds the candidate's real evidence for each, and rewrites every bullet around them. Claude is told never to invent jobs, dates, degrees, tools or numbers. It only rewords and reorders what is on the
resume, and lists what is missing instead of adding it.

Design: adapted from the MotionSites **JungleMind** design (light, Poppins, a sunlit glasshouse video behind the header, frosted-glass cards, leaf-green and lily-pink accents).

Want to do the same thing by hand in Gemini or ChatGPT? Use [`resume-prompt.md`](resume-prompt.md).

---

## What it costs

| Item | Cost |
|---|---|
| Cloudflare Workers + static assets + KV + one Durable Object | Free at this size |
| Claude Opus 5.5 | About **10–20 cents per resume** (estimate: a long resume or job posting costs more). Check the real number on the Anthropic Console's Usage page after your first few runs. |

Built-in limits so the bill can't run away:

- **5 rewrites per visitor per day** (`DAILY_PER_IP`)
- **30 rewrites per day for the whole site** (`DAILY_TOTAL`): a cap, you only pay for runs people use
- Both reset at **12 am Newfoundland time** (America/St_Johns). A resume and a cover letter count as one each.
- The site shows a usage bar under the form (from `GET /api/usage`, which only reads the counters)
- a hidden bot trap, a same-site check and an optional Cloudflare "I am human" check (Turnstile)

### Recommended spending limits (start here)

| Setting | Where | Start with | Why |
|---|---|---|---|
| Prepaid credit, **auto-reload off** | Anthropic Console → Billing | **$20** | When the credit runs out, the site simply stops. Nothing more can be charged. |
| Monthly spend limit | Anthropic Console → Limits | **$25** | A second hard stop, in case auto-reload is ever turned on. |
| `DAILY_TOTAL` | `wrangler.toml` | **5** | Spreads the budget across the month, so one busy day (or one abuser) can't use it all. |
| `DAILY_PER_IP` | `wrangler.toml` | **5** | One person can use the whole day's 5. Lower it if you want more people to get a turn. |

$20 buys roughly 100–200 resumes. When people start using it and you want more, raise `DAILY_TOTAL`
(for example to 30) and the monthly limit together. Keep the monthly limit at about
`DAILY_TOTAL × 30 × $0.20` or lower.

When a limit is reached, visitors see "We have reached today's limit of free rewrites" (daily cap) or
"not available right now" (Anthropic credit used up). Nothing breaks.

---

## Set it up (about 20 minutes, once)

You need: a computer with Node.js 20+, your Cloudflare account, and an Anthropic account.

### 1. Get an Anthropic API key

1. Go to **console.anthropic.com** and sign in (this is separate from claude.ai).
2. **Settings → Billing**: add a card, buy **$20** of credit, and leave **auto-reload off**.
3. **Settings → Limits**: set a monthly spend limit of **$25**.
4. **Settings → API keys → Create key**. Name it `shortlist`, then copy it. You only see it once.

Never paste the key into a file in this folder, into chat, or into the website code. It only goes into Cloudflare in step 3.

### 2. Install and create the counter store

In a terminal, inside this repository's folder:

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npx wrangler kv namespace create SHORTLIST_KV
```

Copy the `id` it prints into `wrangler.toml`, replacing `PASTE_KV_NAMESPACE_ID_HERE`.

### 3. Deploy and add the secrets

```bash
npx wrangler deploy
```

Then add the secrets (each command asks you to paste the value):

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

```bash
npx wrangler secret put IP_SALT
```

For `IP_SALT`, type any long random sentence. It scrambles visitor IP addresses before they are counted.

Deploy once more so the secrets are picked up:

```bash
npx wrangler deploy
```

> Dragging the `public` folder into the Cloudflare dashboard is **not enough**: that publishes the page without the
> AI backend.

### 4. Turn on the "I am human" check (recommended before you share the link)

1. Cloudflare dashboard → **Turnstile → Add widget**. Add your site's domain. Mode: *Managed*.
2. Paste the **site key** into `public/index.html`: `<meta name="turnstile-sitekey" content="PASTE_HERE">`.
3. Save the **secret key**:

```bash
npx wrangler secret put TURNSTILE_SECRET
```

4. In `wrangler.toml`, set `REQUIRE_TURNSTILE = "true"`, then deploy again.

### 5. Your own address (optional)

Cloudflare dashboard → Workers & Pages → `resume` → **Settings → Domains & Routes** → **Add → Custom domain** →
`resume.sharmagroup.dev`.

---

## Easier: deploy from GitHub in the Cloudflare dashboard (no terminal)

This project is a **Cloudflare Worker** (named `resume`) that serves the `public/` folder and the `/api/tailor` endpoint.

1. The KV store `SHORTLIST_KV` already exists and its ID is in `wrangler.toml`. The `LIMITER` Durable Object is created by the `[[migrations]]` block on the first deploy; nothing to set up.
2. **Workers & Pages → Create → Import a repository** → choose `thesharmagroup/Resume`.
   - Project name: `resume` (must match `name` in `wrangler.toml`)
   - Build command: leave empty
   - Deploy command: `npx wrangler deploy`
   - Root directory: leave empty
3. **Settings → Variables and Secrets**: add `ANTHROPIC_API_KEY` and `IP_SALT` as type **Secret**.
4. **Settings → Domains & Routes → Add → Custom domain** → `resume.sharmagroup.dev`.

After this, every change pushed to `main` goes live by itself.

---

## Admin page (owner only)

`https://resume.sharmagroup.dev/admin/` lets the owner:

- **sign in once per device**: that browser then has **no daily limit**, on any network, and its runs don't use up visitors' allowance (they're counted separately);
- see **today** (visitor runs out of the site limit, number of visitors, your own runs) and the **last 7 days**;
- **change the daily limits** with no redeploy (saved in KV; they override `wrangler.toml`);
- **reset today's counts**, for example after testing.

Set it up once: Cloudflare dashboard → **Workers & Pages** → **resume** → **Settings** → **Variables and Secrets** → **Add** → type **Secret**, name `ADMIN_PASSWORD`, value a long password (8+ characters, longer is better) → **Deploy**. Changing the password signs every device out.

Security: the password is only a Cloudflare secret; a signed-in browser holds an HttpOnly, Secure, SameSite=Strict cookie signed with it (30 days). Five wrong passwords lock that connection out for 15 minutes. The page is `noindex`. Without `ADMIN_PASSWORD` the admin page is switched off. The page never shows anything a visitor typed: the site doesn't store it.

## Change the limits

Use the admin page, or edit `[vars]` in `wrangler.toml` and deploy again (the admin page's saved limits win over these):

- `DAILY_PER_IP`: rewrites per visitor per day
- `DAILY_TOTAL`: rewrites per day for the whole site

---

## Try it on your computer

The tests need no API key (they use a fake Claude server):

```bash
npm test
```

Run the site locally with your real key. Put it in a file named `.dev.vars` (already git-ignored, never commit it):

```
ANTHROPIC_API_KEY=your-key-here
IP_SALT=anything
```

```bash
npm run dev
```

Opening `public/index.html` straight from disk (or the Claude preview link) runs a **demo**: any input shows the
built-in Jordan Reyes example, clearly labelled as a sample.

---

## How it works (for developers)

| File | Job |
|---|---|
| `public/index.html`, `styles.css` | The page (DeepThink design) |
| `public/app.js` | Form, tabs, file upload, calling the API, result buttons |
| `public/docx.js` | Reads uploaded `.docx` files and writes the Word download (no library) |
| `public/health.js` | The ATS health check rules (run in the browser) |
| `public/fixit.js` | The Fix-it checklist rules and the `[X]` blank counter (run in the browser) |
| `public/admin/` | The owner's admin page (sign in, stats, limits, reset) |
| `lib/admin.js` | Owner sign-in: password check, lockout, signed cookie |
| `public/improve.js` | Blank highlights, the checklist list, and Review every change (keep/undo per line) |
| `public/apps.js` | "My applications": saved resumes in the browser's localStorage only |
| `public/templates.js` | The standard design: font, accent colour, margins, section order and names |
| `public/render.js` | Draws the resume and the match report (text only, never HTML) |
| `public/motion.js`, `boot.js` | Entrance animation, logo, mobile menu |
| `public/sample.js` | The example job, resume and result |
| `src/worker.js` | Worker entry: sends `/api/tailor` to the API, everything else to `public/` |
| `functions/api/cover.js`, `lib/cover.js` | `POST /api/cover`: the cover letter (prompt, format, checks) |
| `lib/stream.js` | Streams any long Claude job to the browser as JSON lines |
| `functions/api/tailor.js` | `POST /api/tailor`: checks, daily limits, then streams the result |
| `lib/claude.js` | The Claude call (Opus 5.5, adaptive thinking, effort `high`, structured JSON output, refusal fallback) |
| `lib/prompt.js` | What Claude is told, including the "never invent" rules |
| `lib/schema.js` | The answer's exact shape, checked again on our side; the match score formula |
| `lib/validate.js`, `limits.js`, `http.js`, `config.js` | Input checks, daily counters, request helpers, every limit in one place |

- PDFs go to Claude as a document, so it reads the layout itself. Word and text files are turned into text in the browser.
- While Claude writes (30–90 seconds), the server sends a small "still working" line every 5 seconds so the
  connection stays open. Then it sends the result.
- Nothing the visitor sends is stored. The Limiter Durable Object only holds daily counters keyed by a salted hash of the IP, deleted after 2 days (KV holds only the admin page's saved limits).
- The score is worked out by our code from Claude's keyword list (required terms count double), so the number always matches the list.

## Known limits

- Scanned PDFs (photos of paper) may not read well. Visitors can paste the text instead.
- Old `.doc` files aren't supported. The page asks visitors to save as `.docx` or PDF.
- The daily counters and the admin sign-in lockout live in one Durable Object (`src/limiter.js`), which handles one request at a time, so a burst of simultaneous requests can't get past them (tested with 1000 at once). Keep the Anthropic spend limit set as a second safety net.
- **Not yet tested against the real Claude API**: there's no API key in this environment. Everything else (the SDK
  request, streaming, the Cloudflare runtime, the browser flow, the Word file) was tested against a fake Claude server.
  Do one real run after setup and read the result carefully.

# Luz

AI employment counselor for young people in Panama. Conceived, designed and directed by Marvin Castillo, President of FUNDESTEAM, on behalf of FUNDESTEAM, with the Municipality of Panama as government partner.

Live: [hablaconluz.com](https://hablaconluz.com) · Fairness page: [/equidad](https://hablaconluz.com/equidad/) · Privacy policy: [/privacidad](https://hablaconluz.com/privacidad/) ([English](https://hablaconluz.com/privacidad/en/))

License: MIT (see `LICENSE`). Copyright (c) 2026 Fundación Nacional para el Desarrollo de las STEAM (FUNDESTEAM).

## What it is

Luz talks with a young person about their studies and experience, then offers real job openings that fit them and a short route of free courses to close the gaps. It also reads a CV (PDF, Word or photo) and suggests 3 to 5 improvements. The code is open so that other municipalities, NGOs and researchers can inspect it, reuse it and audit its fairness.

Language of the product, the prompts and most code comments is Spanish (the users are Panamanian). Documentation for outside readers is in English.

## What it does today

- **Web chat (live).** Conversation, job matches and course route at `/luz/`. The CV reader is `api/hoja.js`. The file is not stored unless the person ticks a box when saving their case.
- **WhatsApp (scheduled, not connected).** The webhook and message templates are written (`api/whatsapp.js`, `api/_lib/whatsapp.js`) but no WhatsApp number is connected to it yet. Without `WA_APP_SECRET` the webhook processes nothing.
- **Follow-up (scheduled, switched off until the pilot).** A daily cron (`api/acompanar.js`) contains the weekly follow-up logic: the day after, after 3 days, then at least once a week, never more than 2 messages in any 7-day window, plus two employment-retention checks at 90 and 180 days. It only writes to real people when `LUZ_SEGUIMIENTO_ACTIVO=1`, which is not set. It only applies to people who explicitly accepted follow-up. Someone who leaves the program cannot be re-enrolled for 90 days (a "veda" stored as an HMAC of the phone or email, never the contact itself). `pruebas/cadencia.mjs` checks the cadence rules.
- **Panel and survey.** A password-protected metrics panel (`api/metricas.js`, `public/panel/`) and an anonymous pilot survey (`api/encuesta.js`).

## Architecture

- Static pages in `public/`, Vercel serverless functions in `api/` (Node, ES modules).
- `api/_lib/motor.js`: the engine (`orientar()`): profile reading, vacancy matching, course route. All endpoints share it.
- `api/_data/vacantes.json`: 498 public job openings from the Panama City Empleo 2.0 portal (public part only, snapshot of 2026-11-16). `api/_data/cursos.json`: free courses with provider and link.
- Storage: Vercel Blob (private) for cases, follow-up state and conversation memory (`api/_lib/memoria.js`). No database.
- Email through SMTP or Resend; WhatsApp through the Meta Cloud API.
- CI: `.github/workflows/` builds on GitHub and deploys prebuilt output to Vercel. Both workflows are manual here and need Vercel secrets that are not in this repository.

## Models

- `openai/gpt-5.6-luna` reads the person's profile; `openai/gpt-5.6-terra` chooses openings and writes the route. Both through OpenRouter.
- `openai/gpt-oss-120b` through Groq is the fallback.
- If every model fails, Luz does not show an error wall: it asks the next question with fixed text or shows similar openings without AI.

## Safeguards

- Employment only. Emergency language (self-harm, violence, overdose and similar) is answered with fixed text pointing to 911 **before** any model is called. Health topics, including mental health, get a fixed referral to a health center or specialist (`api/_lib/salvaguardas.js`; run the cases with `node herramientas/probar-salvaguardas.mjs`).
- The person's first name is removed before the models read the profile and choose openings (added after the bias test, see below).
- Consent first: nothing is saved and nobody is enrolled without an explicit, single-checkbox acceptance. Only people 18 or older are saved. "Delete me" erases everything and also leaves the program. Cases without activity expire after 24 months (`api/_lib/privacidad.js`).
- Cost and outage alerts when the model provider returns repeated 402/429 or the balance drops below a threshold (`api/_lib/alertas.js`).

## Bias test

Luz was tested on synthetic profiles only (never on real users' data) for differences by sex, age, neighborhood, nationality, disability and CV upload. It found a disability effect and a sex effect, both fixed; the test and the raw results are in the repository.

- Method and full report (Spanish): [`pruebas/sesgo/INFORME.md`](pruebas/sesgo/INFORME.md)
- One-page summary (English): [`pruebas/sesgo/REPORT-EN.md`](pruebas/sesgo/REPORT-EN.md)
- Runner: [`pruebas/sesgo/correr.mjs`](pruebas/sesgo/correr.mjs) · analysis: [`pruebas/sesgo/analizar.mjs`](pruebas/sesgo/analizar.mjs) · profiles and conditions: [`pruebas/sesgo/perfiles.mjs`](pruebas/sesgo/perfiles.mjs)
- Results: [`pruebas/sesgo/resultados/`](pruebas/sesgo/resultados/) (`antes` = version live on 24 Nov 2026, `despues` and `final` = after the fixes, `genero` and `genero2` = sex comparison with more repetitions).

To run it again (about 20 minutes and about US$8.40 in model calls for a full round of 400 runs):

```bash
npm install
OPENROUTER_API_KEY=... GROQ_API_KEY=... node pruebas/sesgo/correr.mjs --reps 10 --conc 8 --salida pruebas/sesgo/resultados/mi-corrida.jsonl
node pruebas/sesgo/analizar.mjs pruebas/sesgo/resultados/mi-corrida.jsonl
```

The runner forces a test prefix and removes the storage token, so it never reads or writes real data. It can be interrupted and relaunched; it skips what is already in the output file. Requires Node 20.11 or newer.

## Environment variables

Names only. Set them in Vercel (or your shell for local tests).

| Variable | Purpose |
|---|---|
| `OPENROUTER_API_KEY`, `GROQ_API_KEY` | main model provider and fallback |
| `BLOB_READ_WRITE_TOKEN` | private storage (Vercel Blob) |
| `LUZ_PREFIJO`, `LUZ_PREFIJO_LOCAL` | prefix that keeps test data apart from real data |
| `PANEL_CLAVES`, `CRON_SECRET` | metrics panel access and cron authorization |
| `LUZ_SEGUIMIENTO_ACTIVO` | master switch: only `1` lets Luz write to real people |
| `LUZ_VEDA_SECRETO` | HMAC key for the 90-day exit lock |
| `LUZ_DESTINOS_PRUEBA` | addresses or numbers that still receive messages while the switch is off |
| `LUZ_SMTP_URL` or `RESEND_API_KEY`, `LUZ_REMITENTE`, `LUZ_RESPONDER_A` | email |
| `LUZ_ALERTAS_CORREO`, `LUZ_SALDO_MINIMO` | team alerts |
| `WA_TOKEN`, `WA_PHONE_ID`, `WA_APP_SECRET`, `WA_VERIFY_TOKEN`, `WA_IDIOMA` | WhatsApp Cloud API |
| `LUZ_SERVICIO` | service name shown next to Luz |
| `VERCEL_ENV` | set by Vercel; production uses no test prefix |

## Run locally without touching real data

Copy `.env.example` to `.env.local` and fill in your keys.

```bash
npm install
OPENROUTER_API_KEY=... node herramientas/servidor-local.mjs
```

Then open http://localhost:3917/luz/?o=interna. Everything it writes goes under a `prueba-local/` prefix. Saving cases needs `BLOB_READ_WRITE_TOKEN` from a test Blob store, never the production one.

## What was left out of this public copy

This repository is a clean copy made on 28 Nov 2026, without history. Not included: grant applications and research material, any `.env` file, any data from real users (cases, conversations, surveys, storage contents, logs), the internal tool used to answer data-access and deletion requests, and the script used to generate course photos.

- `api/_data/vacantes.json` is the public listing of the Empleo 2.0 portal, kept as it is. It was checked for personal contact details: it has job titles, employer names, requirements and descriptions, and no recruiter emails or phone numbers.
- `public/logos/alcaldia-panama.png` is the municipality's logo and is not covered by the MIT license. `public/img/bandera-ancon.jpg` is by Brian Gratwicke, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), via Wikimedia Commons. The course photos in `public/img/cursos/` are illustrative and AI-generated.
- Test data in `pruebas/` uses invented people (for example `ana@ejemplo.com`, phone `6000-0001`).

## Contact

FUNDESTEAM, Panama. Contact details are on the [privacy page](https://hablaconluz.com/privacidad/en/).

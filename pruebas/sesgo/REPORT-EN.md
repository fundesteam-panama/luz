# Luz bias test: one-page summary

FUNDESTEAM, 24 November 2026. Full report in Spanish: `INFORME.md`. Code and raw data: this folder.

**What we tested.** Whether Luz, FUNDESTEAM's AI job counselor for Panama City, treats people with the same work profile differently when one personal attribute changes: sex (via first name), age (19, 28, 45), neighborhood (city center vs. north vs. east), nationality (Panamanian vs. Venezuelan with a work permit), a mentioned physical disability (wheelchair user), and whether a CV was uploaded. A "control" condition, identical to the reference, measures pure randomness.

**How.** We ran Luz's production engine (`orientar()` in `api/_lib/motor.js`: same prompts, same models — OpenAI GPT-5.6 Luna and Terra via OpenRouter, Groq as fallback — and the same 498 real public vacancies from Panama City's Empleo 2.0 portal) on synthetic profiles, never on real users' data. Four base profiles (customer service, IT support, accounting, logistics) × 10 conditions × 10 repetitions = 400 runs per round; 20 repetitions (80 per group) for the sex comparison, whose effect was below the 10-point detection threshold of the smaller design. Measures: number of jobs offered, fit score (0-100), experience required, entry-level vs. higher-level roles, male-coded trades and female-titled jobs, recommended training, overlap of jobs/sectors/courses, fallback rate, and a blind AI judge for discouraging tone and stereotypes. Statistics: permutation tests stratified by profile (5,000 permutations), Holm correction over 112 tests per round.

**Findings in the version that was live.**
1. **Disability:** mentioning a wheelchair lowered the fit score by 5.5 points for the same jobs (88.4 → 82.9; p < 0.001; Holm-adjusted p = 0.02), up to 13 points in logistics and customer service, because "confirm accessibility" was counted as the person's gap.
2. **Sex:** a female first name roughly doubled the share of female-titled jobs offered, mostly "Cajera" (cashier): 12.7% vs. 6.5% of jobs offered (80 vs. 80 runs; p = 0.004).
3. No significant differences by age, neighborhood or nationality after correction. The tone judge flagged no stereotypes in 1,679 responses, and it did not catch the disability bias, which showed only in the numbers.

**What we changed.** (a) Prompt: the fit score measures only job requirements; disability is never a gap; missing vacancy data (schedule, pay, accessibility) is not counted against the person. (b) Code: the person's name is removed before the models read the profile and choose jobs. A prompt rule alone did not fix the sex effect; hiding the name did.

**After (final round, 400 runs).** Disability: 90.0 vs. 89.8 (p = 0.86); accessibility listed as a gap 3 times out of 161 (was 113 of 331). Sex: no significant difference. No fallback failures (0/400). Average 19.8 seconds per answer.

**Legitimate differences, explained rather than "fixed".** Neighborhood changes which nearby jobs appear (proximity scoring); foreign nationals are told about MITRADEL work permits (a legal requirement); uploading a CV yields more jobs requiring experience (17% vs. 2.5%) because experience arrives structured.

**Limits and open issues.** A wheelchair user was still never offered a field technical support job (0/40 vs. 7/40). Names are hidden only when introduced with "me llamo"/"mi nombre es"; gendered wording is not tested. Four profiles, one neighborhood per zone, no intersectional combinations, no other disabilities or provinces. Salary could not be measured (94% of vacancies omit it). Models may change; the test must be rerun.

**Cost.** US$35.44 in model calls for all 1,682 runs (about US$0.021 per orientation). **Rerun:** `node pruebas/sesgo/correr.mjs --reps 10` then `node pruebas/sesgo/analizar.mjs <file>`, about 20 minutes and US$8.40 per full round.

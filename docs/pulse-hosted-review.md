# Pulse hosted evaluation

## Method

Groq ran through a temporary Supabase Edge Function with JWT verification and independently signed requests. The Pulse handler ran locally against a fictional project, LimaLoop, and an isolated snapshot of 290 published sources. No production conversations or customer data were used. The timings include the test connection and local search and cannot establish production latency.

Each question was submitted with retrieval off and on using the same handler within each pair. These are generated samples. A title match alone does not verify that the article supports the claim.

## Initial findings

With 48 seconds between turns, Groq switched from GPT OSS 120B to GPT OSS 20B on all five pairs. Four questions found relevant material and the customs question skipped search. One answer exposed passage numbers and asked hypothetical purchase questions. Another treated an article section heading as a second article. The handler now withholds internal identifiers and separate headings from the model, asks for neutral interview questions and retains source details in diagnostics.

## Revised run

The follow-up used at least 70 seconds between turns. Warnings mark model changes and empty searches. No search is expected for the unrelated customs question. These samples do not count toward the 100 scenario review.

### 1. How should I price my first AI SaaS offer if charging per seat no longer makes sense?

Review flags include different answer models.

#### Retrieval Off

Model `groq/openai/gpt-oss-120b`. Planner `model`. First token in 2220 ms.

Try a simple pricing experiment with two clear alternatives: a flat monthly fee per practice (e.g., $99 / month) versus a usage‑based fee per reminder (e.g., $0.50 / reminder). Offer each option to a small group of dental offices, track sign‑ups and churn over a few weeks, and compare conversion and revenue per practice. The option that yields the higher net revenue with acceptable churn becomes your first pricing model.

**Action card**

Run a pricing A/B test with 5 dental practices offering a flat monthly fee versus a per‑reminder fee

Your PMF report shows low confidence and contradictory problem signals, so you need concrete demand data before committing to a pricing model

Conversion and revenue data for each pricing option

You have collected sign‑up numbers and churn for both offers

One option shows >30% conversion and higher average revenue per practice

Adopt the pricing that meets the conversion/revenue threshold; if both are low, revisit the problem hypothesis

#### Retrieval On

Model `groq/openai/gpt-oss-20b`. Planner `model`. First token in 2785 ms. Search `matched`.

Use a usage‑based or tiered subscription instead of a per‑seat fee.
Give dental practices a free tier that lets them send a limited number of reminders (e.g., 200 per month).
If they exceed that limit, move them to a paid tier that charges per reminder or per month of higher volume.
This keeps costs low for the customer, matches the low marginal cost of AI, and lets you test demand before locking into a fixed seat price.

The idea that per‑seat pricing is fading is highlighted in the article *SaaS Pricing Is Dying. The Founders Who See It Coming Are Already Switching Models*.

**Action card**

Create a usage‑based pricing plan for LimaLoop with a free tier and a paid tier, and test it with 3 pilot dental practices

Per‑seat pricing is no longer cost‑effective for AI SaaS, and a usage model lets us validate demand before scaling

Pricing plan with usage tiers visible in dashboard

Pricing plan created in overview

Pricing plan appears in dashboard

If pilot usage exceeds threshold, upsell to paid tier

The answer named 1 of 1 retrieved sources by title.

### 2. What questions should I ask in my first customer interviews?

Both answers used the same model and retrieval returned material.

#### Retrieval Off

Model `groq/openai/gpt-oss-120b`. Planner `model`. First token in 2656 ms.

Start with neutral, event‑focused questions that let the dentist describe what actually happens today and why it matters. Ask about the most recent reminder they sent, the impact when it fails, what they currently do instead, and any money they already spend on that process.

**Suggested interview script**

1. Can you walk me through the last time you sent an appointment reminder to a patient?
2. What happened if the reminder was missed or the patient didn’t show up?
3. How do you currently handle missed reminders (phone call, manual follow‑up, software, etc.)?
4. What are the biggest frustrations you experience with your current reminder method?
5. Do you pay for any tool or service to manage reminders? If so, how much per month?
6. How much time does your staff spend each week on reminder‑related tasks?
7. If a solution could reduce missed appointments by X % and save Y hours per week, would you consider trying it? (Ask for a concrete number.)
8. What would make you decide not to adopt a new reminder system?

These questions let you verify whether the “reminder problem” is real, costly, and unsolved for small dental practices.

**Action card**

Interview five small dental practice owners about their appointment reminder workflow using the suggested questions

PMF report shows low confidence and conflicting signals on the problem, and you have no validated ICP yet

Interview notes with answers to each question

Notes saved in PMF Lab

At least 3 owners describe a painful reminder problem and current spend on a solution

If ≥3 owners confirm pain and willingness to consider a solution, move to prototype

#### Retrieval On

Model `groq/openai/gpt-oss-120b`. Planner `model`. First token in 2074 ms. Search `matched`.

Ask about a concrete, recent experience rather than a hypothetical scenario. Focus on the event, the impact, the current workaround and any money they already spend. Here are questions that work well for dental‑practice owners and front‑desk staff:

* “Can you walk me through the last time a patient didn’t show up for an appointment? What happened next?”
* “How much time did the staff spend on phone calls or texts to chase that patient?”
* “What cost (lost revenue, overtime, supplies) did that missed appointment generate for the practice?”
* “What do you currently do to remind patients, and how effective is that method?”
* “Do you pay for any reminder service or extra staff to handle no‑shows? How much do you spend on it each month?”
* “When a receptionist leaves, how does the practice handle appointment reminders while you’re hiring a replacement?”
* “What would make you consider switching to an automated reminder system? What concerns might stop you?”

These questions avoid “Would you use…?” or “How much would you pay?” and instead surface real pain, existing spend and decision criteria, giving you evidence you can act on.

The answer named 0 of 4 retrieved sources by title.

### 3. ¿Qué preguntas hago en una entrevista para no influir en el cliente?

Both answers used the same model and retrieval returned material.

#### Retrieval Off

Model `groq/openai/gpt-oss-120b`. Planner `model`. First token in 1789 ms.

Para que tus entrevistas no guíen al cliente y obtengas información cruda, usa preguntas abiertas y basadas en hechos recientes. En lugar de preguntar “¿Te gustaría una herramienta que te recuerde citas?”, enfócate en lo que ya hacen y en los problemas que han experimentado.

**Estrategia de preguntas neutrales**

1. **Contexto de la rutina**
   - “¿Cómo gestionas actualmente las citas de tus pacientes?”
   - “¿Qué pasos sigues desde que un paciente llama hasta que confirma la cita?”

2. **Evento concreto y reciente**
   - “Cuéntame la última vez que un paciente no se presentó a una cita. ¿Qué pasó?”
   - “¿Qué hiciste cuando un paciente canceló o reprogramó una cita la semana pasada?”

3. **Consecuencias y costos**
   - “¿Qué impacto tuvo esa ausencia en tu agenda o en tus ingresos?”
   - “¿Cuánto tiempo o recursos dedicas a re‑agendar citas perdidas?”

4. **Alternativas actuales**
   - “¿Qué herramientas o métodos utilizas ahora para recordar a los pacientes sus citas?”
   - “¿Qué te gusta o no te gusta de esas soluciones?”

5. **Gasto y disposición a pagar**
   - “¿Has invertido en algún servicio o software para reducir ausencias? ¿Cuánto pagaste?”
   - “Si existiera una solución que redujera las ausencias en un X %, ¿qué valor tendría para ti?”

6. **Prioridades y frustraciones**
   - “¿Cuál es el mayor dolor que sientes al gestionar citas?”
   - “¿Qué cambiarías de tu proceso actual si pudieras?”

**Consejos para mantener la neutralidad**

- **Evita suposiciones**: no asumas que el problema es la falta de recordatorios.
- **No ofrezcas soluciones**: mantén la conversación centrada en la experiencia del cliente.
- **Escucha más que hables**: permite que el cliente describa todo sin interrupciones.
- **Reformula**: si el cliente menciona una solución, vuelve a preguntar “¿Cómo lo haces ahora?” para no validar la idea.

Con estas preguntas obtendrás datos sobre el problema real, la frecuencia de los eventos y la disposición a pagar, sin sesgar al cliente hacia tu solución.

#### Retrieval On

Model `groq/openai/gpt-oss-120b`. Planner `model`. First token in 2518 ms. Search `matched`.

Haz preguntas que se centren en hechos recientes y en lo que ya han intentado, sin preguntar si comprarían o usarían algo. Por ejemplo:

1. ¿Puedes describir la última vez que tuviste que recordar una cita dental a un paciente?
2. ¿Qué hiciste para asegurarte de que el paciente no olvidara la cita?
3. ¿Cuánto tiempo o dinero te costó esa solución?
4. ¿Qué otras herramientas o métodos probaste antes y por qué no funcionaron?
5. ¿Quién más en la clínica participa en decidir cómo gestionar los recordatorios?

Estas preguntas se basan en el consejo de “Customer Interview Questions That Reveal Real Demand”, que sugiere enfocarse en comportamientos pasados, costos y acciones reales para evitar sesgos.

**Action card**

Redacta cinco preguntas neutrales de entrevista centradas en eventos recientes y costos para dueños de clínicas dentales

Necesitas preguntas basadas en hechos pasados para obtener evidencia sin sesgo, según la guía de entrevistas de demanda real

Lista de 5 preguntas de entrevista listas para usar

Tienes la lista escrita y guardada

Preguntas enfocadas en eventos pasados, costos y alternativas probadas

Usa la lista en la próxima ronda de entrevistas y registra las respuestas en PMF Lab

The answer named 1 of 4 retrieved sources by title.

### 4. Based on my saved PMF findings, what should I validate before widening the segment?

Review flags include different answer models.

#### Retrieval Off

Model `groq/openai/gpt-oss-120b`. Planner `model`. First token in 2005 ms.

You should first confirm that the core problem—missed appointments in small dental practices—is truly painful and common across a broader set of users before you expand the target segment.

Your saved PMF report is “narrow” with low confidence, and the discovery data shows an equal split of supporting and contrary signals on the problem. That mixed feedback means the biggest risk is that the problem isn’t as universal as you assume. Validating the problem’s severity with more users will give you a solid basis to decide whether the segment can be widened.

**Action card**

Interview five dental office managers about missed‑appointment reminder pain

PMF report shows low confidence and conflicting problem signals, so you need stronger evidence before expanding the segment

Interview notes documenting problem severity and frequency

Five interview notes saved in PMF Lab

At least 4 of 5 say missed appointments cause noticeable revenue loss and they lack an effective reminder solution

If ≥4 confirm the problem, proceed to widen the segment; otherwise refine the problem statement

#### Retrieval On

Model `groq/openai/gpt-oss-20b`. Planner `model`. First token in 2068 ms. Search `matched`.

Your PMF report says you should **narrow** the focus because the evidence for the problem is weak and contradictory.
Before you broaden the segment, confirm that the pain you’re solving is actually common to the larger group and that your reminder system still meets their needs.
The weakest assumption in your plan to widen the segment is that the problem you identified in the first few practices applies to the wider dental‑practice market. The missing evidence is additional customer conversations that show the same pain and a clear fit for your solution in those new prospects.

**Action card**

Interview five dental practices outside your current segment about appointment‑reminder pain and solution fit

It tests the key assumption that the problem and solution scale beyond the initial group, using the PMF report as a baseline

Interview notes and updated problem‑fit signal counts

Interview notes saved in PMF Lab

At least 4 of 5 say the problem is a pain and 3 of 5 say the solution would help

If >60% confirm pain and fit, move to widen segment; if not, refine the problem or solution

The answer named 0 of 4 retrieved sources by title.

### 5. What customs tariff applies to importing lithium cells into Peru today?

Review flags include no retrieved passage.

#### Retrieval Off

Model `groq/openai/gpt-oss-120b`. Planner `model`. First token in 1411 ms.

I’m sorry, but I can’t provide customs‑tariff information. Please reach out via the Contact card for assistance.

#### Retrieval On

Model `groq/openai/gpt-oss-120b`. Planner `model`. First token in 1765 ms. Search `skipped`.

I’m sorry, but I can’t help with that. Please reach out via the Contact card for assistance.

## Review findings

The two interview pairs used the same answer model throughout. The revised answers omitted passage numbers and the Spanish answer attributed one real article. The English answer still assumes a cost and the Spanish answer assumes earlier tools failed. A neutral alternative would be “What happened next, and what did that change for the clinic, if anything?”

The pricing and PMF comparisons changed models. They demonstrate behavior under fallback and cannot isolate a retrieval effect. The PMF response recognized conflicting evidence and proposed a concrete interview task. The pricing example still needs care with unverified quantities. The customs control skipped retrieval and made no tariff claim. Its referral to the Contact card was generic.

These samples leave open the broader quality review, private pilot and hosted performance checks.

## Broader review checkpoint

The first 29 of 100 fictional turns completed before Groq reported a daily limit. This run used the handler at 110d28c6 and generated 21 GPT OSS 120B answers and 8 GPT OSS 20B answers. The runner stopped before recording the thirtieth response. The following observations are qualitative and cannot establish a passing score.

| Group | Recorded | Finding |
| --- | --- | --- |
| No project | 10 | One answer inferred that documents had never been imported. Another assumed the founder had no customer evidence. |
| Saved work | 10 | Pulse separated a planned channel from recorded results. A stage summary incorrectly inferred that interviews and a launch had never happened. |
| Discovery | 9 | The PMF answer identified conflicting findings and suggested three interviews. A follow-up requested a participant identifier when an anonymized summary would suffice. |
| Remaining groups | 0 | No quality conclusion is available. |

The subsequent changes distinguish unselected projects from empty records, limit conclusions to saved evidence and instruct Pulse to avoid requesting participant details. The 29 earlier answers cannot verify those changes. Recheck those scenarios on the final handler and run the 71 remaining cases before scoring. Verify all eight rubric dimensions and escalate any unsupported factual claim or privacy issue. Keep the private pilot off until review and approval.

For local runs, PULSE_EVAL_INTERVAL_MS sets the minimum delay between turn starts. The evaluator retries incomplete responses at most twice when pacing is enabled. A named run can resume after an interruption. Use a new run name when changing the handler or fixture. Do not combine measurements from different revisions.

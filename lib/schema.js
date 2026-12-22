import { z } from 'zod';

/* The shape Claude must answer in. The JSON Schema goes to the API (structured outputs), and the
   matching zod schema re-checks the reply on our side before anything reaches the browser. */

const str = { type: 'string' };
const strList = { type: 'array', items: str };
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false
});

export const OUTPUT_SCHEMA = obj({
  input_problem: str,
  resume: obj({
    name: str,
    headline: str,
    contact: obj({ email: str, phone: str, location: str, links: strList }),
    summary: str,
    skills: { type: 'array', items: obj({ group: str, items: strList }) },
    experience: {
      type: 'array',
      items: obj({ title: str, company: str, location: str, start: str, end: str, bullets: strList })
    },
    education: {
      type: 'array',
      items: obj({ credential: str, school: str, location: str, end: str, details: strList })
    },
    certifications: strList,
    projects: { type: 'array', items: obj({ name: str, bullets: strList }) },
    extra_sections: { type: 'array', items: obj({ heading: str, items: strList }) }
  }),
  report: obj({
    keywords: {
      type: 'array',
      items: obj({
        term: str,
        importance: { type: 'string', enum: ['required', 'preferred'] },
        status: { type: 'string', enum: ['matched', 'added', 'missing'] }
      })
    },
    coverage: {
      type: 'array',
      items: obj({
        requirement: str,
        strength: { type: 'string', enum: ['strong', 'partial', 'none'] },
        where: str
      })
    },
    employer: str,
    rewrites: { type: 'array', items: obj({ before: str, after: str }) },
    changes: strList,
    verify: strList,
    gaps: strList,
    recruiter_read: obj({
      first_impression: str,
      red_flags: { type: 'array', items: obj({ flag: str, fix: str }) },
      skim: { type: 'array', items: obj({ section: str, verdict: { type: 'string', enum: ['read', 'skim', 'skip'] }, why: str }) }
    })
  })
});

const s = z.string();
const list = z.array(z.string());

export const OutputSchema = z.object({
  input_problem: s,
  resume: z.object({
    name: s,
    headline: s,
    contact: z.object({ email: s, phone: s, location: s, links: list }),
    summary: s,
    skills: z.array(z.object({ group: s, items: list })),
    experience: z.array(z.object({ title: s, company: s, location: s, start: s, end: s, bullets: list })),
    education: z.array(z.object({ credential: s, school: s, location: s, end: s, details: list })),
    certifications: list,
    projects: z.array(z.object({ name: s, bullets: list })),
    extra_sections: z.array(z.object({ heading: s, items: list }))
  }),
  report: z.object({
    keywords: z.array(z.object({
      term: s,
      importance: z.enum(['required', 'preferred']),
      status: z.enum(['matched', 'added', 'missing'])
    })),
    coverage: z.array(z.object({
      requirement: s,
      strength: z.enum(['strong', 'partial', 'none']),
      where: s
    })),
    employer: s,
    rewrites: z.array(z.object({ before: s, after: s })),
    changes: list,
    verify: list,
    gaps: list,
    recruiter_read: z.object({
      first_impression: s,
      red_flags: z.array(z.object({ flag: s, fix: s })),
      skim: z.array(z.object({ section: s, verdict: z.enum(['read', 'skim', 'skip']), why: s }))
    })
  })
});

/** Keyword match before and after, 0-100. Required terms count double. Worked out here, not by the model,
 *  so the number always agrees with the keyword list the visitor sees. */
export function matchScores(keywords) {
  let total = 0, before = 0, after = 0;
  for (const k of keywords) {
    const w = k.importance === 'required' ? 2 : 1;
    total += w;
    if (k.status === 'matched') before += w;
    if (k.status !== 'missing') after += w;
  }
  if (!total) return { before: 0, after: 0 };
  return { before: Math.round((before / total) * 100), after: Math.round((after / total) * 100) };
}

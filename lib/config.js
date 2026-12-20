/** Every limit the service enforces, in one place. */
export const LIMITS = Object.freeze({
  titleMax: 120,
  jobMin: 200,             // characters: shorter than this is not a real job posting
  jobMax: 20000,
  resumeMin: 300,
  resumeMax: 40000,
  pdfMaxBytes: 5 * 1024 * 1024,
  requestMaxBytes: 7.5 * 1024 * 1024, // a 5 MB PDF is ~6.7 MB once base64-encoded
  perIpPerDay: 5,          // override with the DAILY_PER_IP variable
  totalPerDay: 5,          // override with DAILY_TOTAL: a hard cap on what one day can cost
  heartbeatMs: 5000
});

export const MODEL = Object.freeze({
  id: 'claude-opus-5-5',
  effort: 'medium', // same model, a little less thinking: lower cost per resume
  maxTokens: 32000,
  fallbackBeta: 'server-side-fallback-2026-07-01'
});

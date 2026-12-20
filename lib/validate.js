import { LIMITS } from './config.js';

const clean = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim() : '');

/** Strict base64 check plus the decoded size, without decoding the whole file. */
function base64Size(b64) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) return -1;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return (b64.length / 4) * 3 - pad;
}

/**
 * Check what the visitor sent. Returns { ok: true, value } or { ok: false, errors: {field: message} }.
 * The resume arrives as pasted/extracted text OR as a PDF (base64) that Claude reads directly.
 */
export function validateRequest(body) {
  const errors = {};
  const title = clean(body.title);
  const job = clean(body.job);
  const resumeText = clean(body.resumeText);
  const pdf = typeof body.resumePdf === 'string' ? body.resumePdf.trim() : '';

  if (!title) errors.title = 'Enter the job title you are applying for.';
  else if (title.length > LIMITS.titleMax) errors.title = `Keep the job title under ${LIMITS.titleMax} characters.`;

  if (job.length < LIMITS.jobMin) errors.job = 'Paste the full job description (the duties and requirements), not just a line.';
  else if (job.length > LIMITS.jobMax) errors.job = 'That job description is very long. Paste only the posting itself.';

  if (pdf) {
    const size = base64Size(pdf);
    if (size < 0) errors.resume = 'That PDF could not be read. Try uploading it again, or paste the text.';
    else if (size > LIMITS.pdfMaxBytes) errors.resume = 'That PDF is over 5 MB. Save a smaller copy, or paste the text.';
    else if (!pdf.startsWith('JVBER')) errors.resume = 'That file is not a PDF. Upload a PDF or Word file, or paste the text.';
  } else if (resumeText.length < LIMITS.resumeMin) {
    errors.resume = 'Paste your current resume, or upload it as a PDF or Word file.';
  } else if (resumeText.length > LIMITS.resumeMax) {
    errors.resume = 'That resume is very long. Paste only the resume itself.';
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { title, job, resumeText: pdf ? '' : resumeText, resumePdf: pdf } };
}

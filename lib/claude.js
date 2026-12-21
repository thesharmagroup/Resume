import Anthropic from '@anthropic-ai/sdk';
import { MODEL } from './config.js';
import { HttpError } from './http.js';
import { OUTPUT_SCHEMA, OutputSchema, matchScores } from './schema.js';
import { SYSTEM_PROMPT, buildUserContent } from './prompt.js';

export function makeClient(env) {
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'The resume service is not set up yet. Please try again later.');
  return new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    // Only for local testing against a mock server; leave unset in production.
    ...(env.ANTHROPIC_BASE_URL ? { baseURL: env.ANTHROPIC_BASE_URL } : {}),
    maxRetries: 2,
    timeout: 5 * 60 * 1000
  });
}

/** Turn an SDK error into something safe to show a visitor, and log the detail for us. */
function toHttpError(err) {
  if (err instanceof HttpError) return err;
  // The API's own reason (it describes the request, never the visitor's data), shown in small print so a
  // problem can be reported exactly. "refund" gives the visitor their daily rewrite back: nothing was billed.
  const detail = String(err?.error?.error?.message || '').slice(0, 300);
  if (err instanceof Anthropic.RateLimitError) return new HttpError(503, 'We are very busy right now. Please try again in a minute.', { refund: true });
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    console.error('Anthropic key problem', err.status, err.message);
    return new HttpError(503, 'The resume service is not available right now. Please try again later.', { refund: true, detail });
  }
  if (err instanceof Anthropic.BadRequestError) {
    console.error('Anthropic rejected the request', err.message);
    return new HttpError(422, 'The AI service rejected this request, so nothing was charged and your daily rewrite was given back. Please send us the details below.', { refund: true, detail });
  }
  if (err instanceof Anthropic.APIError) {
    console.error('Anthropic API error', err.status, err.message);
    return new HttpError(503, 'The AI service had a problem. Please try again in a minute.', { refund: true, detail });
  }
  console.error('Unexpected error calling Claude', err);
  return new HttpError(503, 'Something went wrong. Please try again in a minute.');
}

/**
 * One structured request to Claude: stream it (long answers), then check the stop reason and
 * validate the JSON against the zod schema before anything reaches the browser.
 * `messages` are the visitor-facing texts for a refusal and a cut-off answer.
 */
export async function askClaude(client, { system, content, jsonSchema, zodSchema, effort, messages }) {
  let message;
  try {
    const stream = client.beta.messages.stream({
      model: MODEL.id,
      max_tokens: MODEL.maxTokens,
      betas: [MODEL.fallbackBeta],
      fallbacks: 'default',
      thinking: { type: 'adaptive' },
      output_config: { effort: effort || MODEL.effort, format: { type: 'json_schema', schema: jsonSchema } },
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content }]
    });
    message = await stream.finalMessage();
  } catch (err) {
    throw toHttpError(err);
  }

  if (message.stop_reason === 'refusal') {
    console.error('Claude declined', message.stop_details?.category);
    throw new HttpError(422, messages.refusal);
  }
  if (message.stop_reason === 'max_tokens') throw new HttpError(422, messages.tooLong);

  const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let parsed;
  try {
    parsed = zodSchema.parse(JSON.parse(text));
  } catch (err) {
    console.error('Claude reply did not match the schema', err?.message);
    throw new HttpError(503, 'The AI returned an incomplete answer. Please try again.');
  }
  if (parsed.input_problem) throw new HttpError(422, parsed.input_problem, { code: 'input_problem' });
  return parsed;
}

/** The tailored resume and its report. */
export async function tailorResume(client, input) {
  const parsed = await askClaude(client, {
    system: SYSTEM_PROMPT,
    content: buildUserContent(input),
    jsonSchema: OUTPUT_SCHEMA,
    zodSchema: OutputSchema,
    messages: {
      refusal: 'We could not rewrite this resume. Please check that you pasted a real job description and resume.',
      tooLong: 'That resume was too long to finish. Try removing older or unrelated roles and run it again.'
    }
  });
  return { ...parsed, scores: matchScores(parsed.report.keywords) };
}

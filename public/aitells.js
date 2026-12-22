/* "Sounds AI-written" check, adapted for resumes from Wikipedia's "Signs of AI writing" (WP:AISIGNS):
   AI vocabulary, puffed-up significance and copula swaps ("serves as"), tacked-on "-ing" phrases,
   negative parallelisms ("not just X, but Y"), em dashes, sentence-opening filler, stiff words, chatbot
   leftovers, markdown and emoji. Ordinary resume verbs (improved, enhanced, streamlined, key) are left
   alone on purpose. Wikipedia's own caveat applies: these are signals, not proof. */
(function (window) {
  'use strict';
  // base word -> [pattern, plainer wording]
  var WORDS = [
    ['delve', /\bdelv(?:e|es|ed|ing)\b/i, 'looked into, studied'],
    ['tapestry', /\btapestr(?:y|ies)\b/i, 'say what the mix actually was'],
    ['testament', /\btestaments?\b/i, 'drop it and give the fact'],
    ['pivotal', /\bpivotal\b/i, 'say what you did instead'],
    ['crucial', /\bcrucial(?:ly)?\b/i, 'important, or drop it'],
    ['vibrant', /\bvibrant\b/i, 'drop it'],
    ['intricate', /\bintrica(?:te|cies|cy)\b/i, 'complex, or name the detail'],
    ['interplay', /\binterplay\b/i, 'how X affects Y'],
    ['meticulous', /\bmeticulous(?:ly)?\b/i, 'careful, or show the detail'],
    ['underscore', /\bunderscor(?:e|es|ed|ing)\b/i, 'show'],
    ['showcase', /\bshowcas(?:e|es|ed|ing)\b/i, 'show, present'],
    ['foster', /\bfoster(?:s|ed|ing)?\b/i, 'build, grow'],
    ['garner', /\bgarner(?:s|ed|ing)?\b/i, 'won, earned, got'],
    ['bolster', /\bbolster(?:s|ed|ing)?\b/i, 'strengthened, raised'],
    ['boast', /\bboast(?:s|ed|ing)?\b/i, 'has'],
    ['leverage', /\bleverag(?:e|es|ed|ing)\b/i, 'used'],
    ['robust', /\brobust\b/i, 'say what made it reliable'],
    ['multifaceted', /\bmulti-?faceted\b/i, 'name the parts'],
    ['seamless', /\bseamless(?:ly)?\b/i, 'say what made it smooth'],
    ['realm', /\brealms?\b/i, 'field, area'],
    ['landscape', /\blandscapes?\b/i, 'market, field'],
    ['enduring', /\benduring\b/i, 'lasting, or drop it'],
    ['align with', /\balign(?:s|ed|ing)? with\b/i, 'match, fit'],
    ['deep dive', /\bdeep[- ]dives?\b/i, 'review, analysis']
  ];
  var RULES = [
    { id: 'puffery', label: 'Puffed-up significance', tip: 'Say what you did and what changed, plainly. Use “is” instead of “serves as”.',
      re: /\b(?:play(?:s|ed|ing)? an? (?:crucial|pivotal|vital|significant|key|instrumental|integral) role|(?:serv|stand|function|operat)(?:e|es|ed|ing|s)? as|stood as|set(?:ting)? the stage|indelible mark|deeply rooted|evolving landscape|focal point|(?:marks?|marking|marked) a shift|turning point|commitment to|in the heart of|groundbreaking|renowned|diverse array|nestled|ever-changing)\b/i },
    { id: 'ing-tail', label: 'Tacked-on “-ing” phrase', tip: 'End on the result. Turn “, ensuring X” into its own fact, or cut it.',
      re: /,\s*(?:highlighting|underscoring|emphasi[sz]ing|showcasing|ensuring|reflecting|symboli[sz]ing|contributing to|cultivating|fostering|encompassing|enhancing|demonstrating|solidifying|reinforcing|driving)\b/i },
    { id: 'parallel', label: '“Not just X, but Y”', tip: 'State the point directly instead of setting up a contrast.',
      re: /\bnot (?:just|only|merely|simply)\b[^.;]*\bbut\b|\bit[’']?s not\b[^.;,]*[,;]\s*it[’']?s\b|\b(?:doesn|didn|isn|wasn)[’']?t just\b/i },
    { id: 'dash', label: 'Em dash', tip: 'Use a comma, a colon or a new sentence. Em dashes are one of the best-known AI habits.', re: /\u2014|\s--\s/ },
    { id: 'filler', label: 'Filler opener', tip: 'Start with the action. Drop “Additionally,” and “Moreover,”.',
      re: /(?:^|[.!?]\s+)(?:Additionally|Moreover|Furthermore|Notably|Importantly|In summary|In conclusion|Overall|Ultimately),/ },
    { id: 'stiff', label: 'Stiff wording', tip: 'Use the plain word: “used” not “utilized”, “to” not “in order to”.', re: /\butili[sz](?:e|es|ed|ing)\b|\bin order to\b/i },
    { id: 'chatbot', label: 'Chatbot leftover', tip: 'Delete it: this is chat text, not resume text.',
      re: /\b(?:I hope this helps|certainly!|of course!|you[’']re absolutely right|let me know|is there anything else|here is (?:your|the|an?)\b|as an AI\b|as a (?:large )?language model|as of my last)/i },
    { id: 'markdown', label: 'Markdown symbols', tip: 'Remove the ** or # symbols. The download does its own formatting.', re: /\*\*|__|(?:^|\s)#{1,6}\s|`/ },
    { id: 'emoji', label: 'Emoji', tip: 'Remove emoji: many applicant tracking systems garble them.', re: /\p{Extended_Pictographic}/u }
  ];

  function scan(text) {
    var t = String(text || ''), out = [], seen = {};
    if (!t.trim()) return out;
    WORDS.forEach(function (w) {
      if (w[1].test(t) && !seen['vocab:' + w[0]]) {
        seen['vocab:' + w[0]] = 1;
        out.push({ id: 'vocab', word: w[0], label: 'AI vocabulary', tip: 'Instead of “' + w[0] + '”: ' + w[2] + '.' });
      }
    });
    RULES.forEach(function (r) {
      var m = r.re.exec(t);
      if (m) out.push({ id: r.id, word: m[0].replace(/^[,.!?\s]+/, '').trim().toLowerCase(), label: r.label, tip: r.tip });
    });
    return out;
  }

  window.ShortlistAiTells = { scan: scan, VOCAB: WORDS.map(function (w) { return w[0]; }) };
})(window);

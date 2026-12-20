/* Resume templates. All are ATS-safe: one column, real text, standard section names, no tables or graphics.
   They differ in font, heading style, header layout, spacing and the order of sections. */
window.SHORTLIST_TEMPLATES = [
  {
    id: 'classic', name: 'Classic', desc: 'Calibri, ruled headings. Safe for any job.',
    font: 'Calibri', size: 22, nameSize: 36, accent: '111111', headingRule: true, headingCaps: true, center: false,
    margin: 1080, gap: 1,
    order: ['summary', 'skills', 'experience', 'projects', 'education', 'certifications', 'extra']
  },
  {
    id: 'modern', name: 'Modern', desc: 'Arial with navy headings. Experience first.',
    font: 'Arial', size: 21, nameSize: 40, accent: '1F4E79', headingRule: false, headingCaps: false, center: false,
    margin: 1008, gap: 1,
    order: ['summary', 'experience', 'skills', 'projects', 'education', 'certifications', 'extra']
  },
  {
    id: 'executive', name: 'Executive', desc: 'Georgia serif, centred header. For senior roles.',
    font: 'Georgia', size: 21, nameSize: 38, accent: '222222', headingRule: true, headingCaps: true, center: true,
    margin: 1152, gap: 1.15,
    order: ['summary', 'experience', 'education', 'skills', 'projects', 'certifications', 'extra']
  },
  {
    id: 'compact', name: 'Compact', desc: 'Tighter spacing to fit one page.',
    font: 'Calibri', size: 20, nameSize: 30, accent: '333333', headingRule: false, headingCaps: true, center: false,
    margin: 720, gap: 0.7,
    order: ['summary', 'skills', 'experience', 'education', 'projects', 'certifications', 'extra']
  }
];

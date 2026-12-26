/* The one resume design every visitor gets: centred name and contact block, section headings in black, with
   a thin rule, job title and dates in bold on one line (dates right-aligned), then company and city in italics
   on the next (city right-aligned). Certifications come before education.
   One column and real text throughout, so every ATS reads it in order. Colour is used only for the name and
   headings, and is dark enough to print well in black and white. */
window.SHORTLIST_TEMPLATES = [
  {
    id: 'standard', name: 'Standard',
    font: 'Calibri', size: 21, nameSize: 40, accent: '111111', margin: 1008,
    order: ['summary', 'skills', 'experience', 'projects', 'certifications', 'education', 'extra'],
    headings: { summary: 'Professional Summary', skills: 'Core Skills', experience: 'Work Experience', projects: 'Projects', education: 'Education', certifications: 'Licences & Certifications' }
  }
];

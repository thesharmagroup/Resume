/* The one resume design every visitor gets: centred name and contact block, section headings in a dark
   green accent with a thin rule, job title and dates on one line (dates right-aligned), company in italics.
   One column and real text throughout, so every ATS reads it in order. Colour is used only for the name and
   headings, and is dark enough to print well in black and white. */
window.SHORTLIST_TEMPLATES = [
  {
    id: 'standard', name: 'Standard',
    font: 'Calibri', size: 21, nameSize: 40, accent: '1F5C3F', margin: 1008,
    order: ['summary', 'skills', 'experience', 'projects', 'education', 'certifications', 'extra'],
    headings: { summary: 'Professional Summary', skills: 'Core Skills', experience: 'Work Experience', projects: 'Projects', education: 'Education', certifications: 'Certifications' }
  }
];

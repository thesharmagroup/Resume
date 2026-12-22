/* A fictional example: used by "Try an example" and as the result shown in demo mode (no backend). */
window.SHORTLIST_SAMPLE = {
  /* Demo "Suggest fixes" result, in the shape /api/fixes returns (lines keyed by path and current text). */
  fixes: {
    lines: [
      { path: 'experience.0.bullets.0', text: 'Write SQL queries to pull sales and inventory data from the company database for weekly reporting', better: 'Write SQL queries that pull sales and inventory data for [X] weekly reports used by department managers', why: 'Shows who uses the work and leaves room for how many reports you run.' },
      { path: 'experience.0.bullets.2', text: 'Produce weekly sales and inventory KPI reports for department managers', better: 'Produce weekly sales and inventory KPI reports for [X] department managers, tracking stock levels and sales against targets', why: 'Names what the KPIs track, which matches the posting’s KPI duty.' },
      { path: 'experience.0.bullets.4', text: 'Gather reporting requirements from managers across departments and turn them into reports they use', better: 'Gather reporting requirements from managers in [X] departments and turn them into reports they use every week', why: 'Adds scope: how many teams rely on you.' },
      { path: 'experience.1.bullets.0', text: 'Compiled weekly sales figures in Excel and reported them to the district manager', better: 'Compiled weekly sales figures in Excel and presented them to the district manager, flagging trends for [X] product lines', why: 'Turns a task into presenting findings, which the job asks for.' }
    ],
    coverage: [
      { requirement: 'Track KPIs (delivery, cost, utilization)', bullet: 'Tracked stock turnover and ordering costs each week to keep inventory within budget', role: 1, note: 'Add this only if you tracked costs or turnover at Coastal Outfitters.' },
      { requirement: 'Present findings to non-technical stakeholders', bullet: 'Presented weekly sales and inventory findings to [X] store and department managers in plain language', role: 0, note: 'Add this only if you walked managers through your reports.' },
      { requirement: 'Advanced Excel (pivot tables, Power Query)', bullet: 'Built pivot-table summaries in Excel to compare weekly sales across [X] product categories', role: 0, note: 'Add Power Query too, but only if you have used it.' }
    ]
  },

  cover: {
    input_problem: '',
    greeting: 'Dear Hiring Manager,',
    paragraphs: [
      'I am applying for the Data Analyst role at Harbourline Logistics. Harbourline needs someone who can turn operational data into clear decisions, and for the past two years at Northwind Supply Co. that has been my job: pulling sales and inventory data with SQL and turning it into reports managers use every week.',
      'At Northwind I build and maintain Power BI dashboards that the sales team uses to track performance, and I produce weekly sales and inventory KPI reports for department managers. When the weekly inventory report still had to be copied by hand, I automated it with an Excel macro, saving about four hours a week. Much of my work starts with sitting down with managers across departments to understand what they need, then building reports that answer it.',
      'Before moving into reporting, I spent four years as an Assistant Store Manager at Coastal Outfitters, where I compiled weekly sales figures for the district manager and managed ordering and stock counts. That retail background means I understand the operations behind the numbers, which matters in logistics.',
      'I would welcome the chance to talk about how I can help Harbourline track and improve its operations. Thank you for your time and consideration.'
    ],
    closing: 'Sincerely,',
    signature: 'Jordan Reyes'
  },
  title: 'Data Analyst',
  job: [
    'Data Analyst - Harbourline Logistics (St. John\'s, NL, hybrid)',
    '',
    'Harbourline moves freight across Atlantic Canada. We are looking for a Data Analyst to turn shipment, warehouse and customer data into decisions.',
    '',
    'What you will do',
    '- Write SQL queries to pull and clean data from our operational databases',
    '- Build and maintain dashboards in Power BI for operations and finance leaders',
    '- Track KPIs such as on-time delivery, cost per shipment and warehouse utilization',
    '- Present findings to non-technical stakeholders and recommend improvements',
    '- Automate recurring reports and improve data quality',
    '',
    'Required',
    '- 2+ years in a data or reporting role',
    '- Strong SQL',
    '- Power BI or Tableau',
    '- Advanced Excel (pivot tables, Power Query)',
    '- Clear communication and stakeholder management',
    '',
    'Nice to have',
    '- Python for data analysis',
    '- Experience in logistics, supply chain or retail',
    '- Data visualization best practices',
    '- Snowflake or another cloud data warehouse'
  ].join('\n'),
  resume: [
    'Jordan Reyes',
    'St. John\'s, NL | jordan.reyes@example.com | (709) 555-0142 | linkedin.com/in/jordan-reyes-example',
    '',
    'Objective',
    'Hard-working professional looking for a new opportunity to grow my skills.',
    '',
    'Experience',
    'Reporting Coordinator, Northwind Supply Co., St. John\'s, NL - Mar 2022 to Present',
    '- Responsible for weekly sales and inventory reports',
    '- Made dashboards in Power BI for the sales team',
    '- Used SQL to get data from the company database',
    '- Worked with managers in different departments to understand what reports they needed',
    '- Set up an Excel macro so the inventory report did not need to be copied by hand anymore, saved about 4 hours a week',
    '',
    'Assistant Store Manager, Coastal Outfitters, Mount Pearl, NL - Jun 2018 to Feb 2022',
    '- Managed a team of 8 staff',
    '- Did the weekly sales numbers in Excel and sent them to the district manager',
    '- Handled ordering and stock counts',
    '- Helped customers',
    '',
    'Education',
    'Business Administration Diploma, College of the North Atlantic, 2018',
    '',
    'Skills',
    'Excel (pivot tables, VLOOKUP, macros), Power BI, SQL, Microsoft Office, teamwork, customer service'
  ].join('\n'),
  result: {
    input_problem: '',
    resume: {
      name: 'Jordan Reyes',
      headline: 'Data Analyst',
      contact: {
        email: 'jordan.reyes@example.com',
        phone: '(709) 555-0142',
        location: 'St. John\'s, NL',
        links: ['linkedin.com/in/jordan-reyes-example']
      },
      summary: 'Reporting and data professional with 2+ years turning sales and inventory data into weekly KPI reporting and Power BI dashboards. Writes SQL to pull data from operational databases, automates recurring reports in Excel, and works directly with managers across departments to define what they need. Brings four years of retail operations experience in inventory, ordering and team leadership.',
      skills: [
        { group: 'Data & Analytics', items: ['SQL', 'Power BI', 'Data visualization', 'KPI reporting', 'Report automation'] },
        { group: 'Excel', items: ['Advanced Excel', 'Pivot tables', 'VLOOKUP', 'Macros'] },
        { group: 'Business', items: ['Stakeholder management', 'Inventory management', 'Retail operations', 'Team leadership'] }
      ],
      experience: [
        {
          title: 'Reporting Coordinator',
          company: 'Northwind Supply Co.',
          location: 'St. John\'s, NL',
          start: 'Mar 2022',
          end: 'Present',
          bullets: [
            'Write SQL queries to pull sales and inventory data from the company database for weekly reporting',
            'Build and maintain [X] Power BI dashboards (data visualization) used by the sales team to track performance',
            'Produce weekly sales and inventory KPI reports for department managers',
            'Automated the weekly inventory report with an Excel macro, removing manual copying and saving about 4 hours a week',
            'Gather reporting requirements from managers across departments and turn them into reports they use'
          ]
        },
        {
          title: 'Assistant Store Manager',
          company: 'Coastal Outfitters',
          location: 'Mount Pearl, NL',
          start: 'Jun 2018',
          end: 'Feb 2022',
          bullets: [
            'Compiled weekly sales figures in Excel and reported them to the district manager',
            'Managed ordering and stock counts for the store and led a team of 8 staff'
          ]
        }
      ],
      education: [
        { credential: 'Business Administration Diploma', school: 'College of the North Atlantic', location: '', end: '2018', details: [] }
      ],
      certifications: [],
      projects: [],
      extra_sections: []
    },
    report: {
      keywords: [
        { term: 'SQL', importance: 'required', status: 'matched' },
        { term: 'Power BI', importance: 'required', status: 'matched' },
        { term: 'Advanced Excel', importance: 'required', status: 'added' },
        { term: 'Pivot tables', importance: 'required', status: 'matched' },
        { term: 'Power Query', importance: 'required', status: 'missing' },
        { term: 'Dashboards', importance: 'required', status: 'matched' },
        { term: 'Stakeholder management', importance: 'required', status: 'added' },
        { term: 'KPI reporting', importance: 'required', status: 'added' },
        { term: 'Report automation', importance: 'required', status: 'added' },
        { term: '2+ years in a data or reporting role', importance: 'required', status: 'matched' },
        { term: 'Data visualization', importance: 'preferred', status: 'added' },
        { term: 'Retail experience', importance: 'preferred', status: 'matched' },
        { term: 'Python', importance: 'preferred', status: 'missing' },
        { term: 'Snowflake / cloud data warehouse', importance: 'preferred', status: 'missing' }
      ],
      coverage: [
        { requirement: 'Write SQL queries to pull and clean operational data', strength: 'strong', where: 'Northwind: the first bullet, SQL queries for weekly sales and inventory reporting.' },
        { requirement: 'Build and maintain Power BI dashboards for leaders', strength: 'strong', where: 'Northwind: Power BI dashboards bullet, plus Skills.' },
        { requirement: 'Track KPIs (delivery, cost, utilization)', strength: 'partial', where: 'Northwind: weekly sales and inventory KPI reports. Logistics KPIs are not shown yet.' },
        { requirement: 'Present findings to non-technical stakeholders', strength: 'partial', where: 'Northwind: gathering report needs from managers. Presenting findings is not shown; add it if you have done it.' },
        { requirement: 'Automate recurring reports and improve data quality', strength: 'strong', where: 'Northwind: Excel macro bullet that saves about 4 hours a week.' },
        { requirement: '2+ years in a data or reporting role', strength: 'strong', where: 'Reporting Coordinator since Mar 2022, plus the Summary.' },
        { requirement: 'Advanced Excel (pivot tables, Power Query)', strength: 'partial', where: 'Skills: pivot tables, VLOOKUP and macros. Power Query is not shown.' }
      ],
      employer: 'Harbourline Logistics',
      rewrites: [
        { before: 'Hard-working professional looking for a new opportunity to grow my skills.', after: 'Reporting and data professional with 2+ years turning sales and inventory data into weekly KPI reporting and Power BI dashboards. Writes SQL to pull data from operational databases, automates recurring reports in Excel, and works directly with managers across departments to define what they need. Brings four years of retail operations experience in inventory, ordering and team leadership.' },
        { before: '- Used SQL to get data from the company database', after: 'Write SQL queries to pull sales and inventory data from the company database for weekly reporting' },
        { before: '- Made dashboards in Power BI for the sales team', after: 'Build and maintain [X] Power BI dashboards (data visualization) used by the sales team to track performance' },
        { before: '- Set up an Excel macro so the inventory report did not need to be copied by hand anymore, saved about 4 hours a week', after: 'Automated the weekly inventory report with an Excel macro, removing manual copying and saving about 4 hours a week' },
        { before: '- Worked with managers in different departments to understand what reports they needed', after: 'Gather reporting requirements from managers across departments and turn them into reports they use' },
        { before: '- Did the weekly sales numbers in Excel and sent them to the district manager', after: 'Compiled weekly sales figures in Excel and reported them to the district manager' }
      ],
      changes: [
        'Replaced the generic objective with a summary aimed at a Data Analyst role.',
        'Rewrote Northwind bullets with strong verbs and the posting\'s terms (SQL queries, Power BI dashboards, KPI reports).',
        'Put the Excel automation result (about 4 hours a week saved) in its own bullet so it stands out.',
        'Shortened the retail role to the two bullets that relate to reporting and inventory.',
        'Grouped skills and removed "Microsoft Office", "teamwork" and "customer service", which add nothing for this job.'
      ],
      verify: [
        '"Advanced Excel" is based on your pivot tables, VLOOKUP and macros. Make sure you\'re comfortable being tested on it.',
        '"KPI reports" describes your weekly sales and inventory reports. Check that this matches what they tracked.',
        'Fill in [X] in the Power BI bullet: how many dashboards you build and maintain.'
      ],
      gaps: [
        'Power Query is listed as required. If you have used it, add it to your skills. If not, a short free course before applying would help.',
        'Python and Snowflake are nice-to-haves you don\'t show. Leave them off unless you have real experience.'
      ],
      recruiter_read: {
        first_impression: 'The SQL and Power BI work this job needs is in there, but a generic objective and plain duty bullets hide it, so at a glance it reads like an entry-level application.',
        red_flags: [
          { flag: 'Generic objective up top', fix: 'Replaced with a summary that names the job’s top needs and your evidence for each.' },
          { flag: 'Duties, not results', fix: 'Bullets now lead with what changed, like the 4 hours a week your Excel macro saves. Fill in the one [X] to add another number.' },
          { flag: 'The job’s own words are missing', fix: 'SQL queries, Power BI dashboards and KPI reporting are now worded the way the posting says them.' }
        ],
        skim: [
          { section: 'Summary', verdict: 'read', why: 'Names the role and backs it with SQL, Power BI and reporting experience in two lines.' },
          { section: 'Skills', verdict: 'read', why: 'Grouped, with the posting’s exact tool names first.' },
          { section: 'Northwind Supply Co.', verdict: 'read', why: 'Every bullet matches a core duty of the job, and the first one starts with SQL.' },
          { section: 'Coastal Outfitters', verdict: 'skim', why: 'Older retail work; kept to the two bullets that show inventory and reporting, which is enough.' },
          { section: 'Education', verdict: 'skim', why: 'Supports the role but won’t decide it, so it stays short.' }
        ]
      }
    }
  }
};

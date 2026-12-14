/**
 * The demo company, Acme Digital & Tech Pvt Ltd: a 28-person software and design agency in Bengaluru.
 * Pure data: scripts/demo/seedDemo.js turns it into records through the app's own services. Every
 * date is an offset in working days from the day the seed runs, so a fresh seed always looks current.
 *
 * People are referred to by key. `manager` is another person's key (null: the founder, top of the
 * org). The list is ordered so that every manager comes before the people reporting to them.
 */

export const DEMO_COMPANY = Object.freeze({
  name: 'Acme Digital & Tech Pvt Ltd',
  shortCode: 'ACME',
  timeZone: 'Asia/Kolkata',
});

export const DEMO_OFFICE = Object.freeze({
  name: 'Acme Bengaluru HQ',
  code: 'BLR',
  coordinates: { lat: 12.9716, lng: 77.5946 },
  timeZone: 'Asia/Kolkata',
  workday: { shiftStartLocalTime: '09:30', shiftEndLocalTime: '18:30', lateGraceMinutes: 15, halfDayAfterMinutes: 240 },
});

/** Where everyone works, for the CTC breakdown and professional tax. */
export const DEMO_PAYROLL = Object.freeze({ workCity: 'Bengaluru', professionalTaxState: 'KA', taxRegime: 'new' });

export const DEMO_DEPARTMENTS = Object.freeze([
  { key: 'lead', name: 'Leadership', code: 'LEAD', budgetCode: 'CC-100', head: 'founder' },
  { key: 'eng', name: 'Engineering', code: 'ENG', budgetCode: 'CC-200', head: 'priya' },
  { key: 'des', name: 'Design', code: 'DES', budgetCode: 'CC-300', head: 'rohan' },
  { key: 'mkt', name: 'Marketing', code: 'MKT', budgetCode: 'CC-400', head: 'nikhil' },
  { key: 'hr', name: 'Human Resources', code: 'HR', budgetCode: 'CC-500', head: 'hr' },
  { key: 'fin', name: 'Finance', code: 'FIN', budgetCode: 'CC-600', head: 'finance' },
  { key: 'it', name: 'IT', code: 'IT', budgetCode: 'CC-700', head: 'it' },
]);

const person = (key, name, role, designation, department, manager, details) => ({
  key,
  name,
  role,
  designation,
  department,
  manager,
  ...details,
});

/** level: job level; work: Onsite | Hybrid | Remote; joined: YYYY-MM-DD; ctc: annual CTC in rupees. */
export const DEMO_PEOPLE = Object.freeze([
  person('founder', 'Aditya Kapoor', 'admin', 'Founder & CEO', 'lead', null, {
    email: 'founder',
    level: 'ceo',
    work: 'Hybrid',
    joined: '2021-04-01',
    ctc: 4_800_000,
  }),
  person('hr', 'Neha Bhatia', 'hr', 'HR Manager', 'hr', 'founder', {
    email: 'hr',
    level: 'head_of_department',
    work: 'Onsite',
    joined: '2021-08-16',
    ctc: 1_800_000,
  }),
  person('finance', 'Suresh Iyer', 'finance', 'Finance & Payroll Lead', 'fin', 'founder', {
    email: 'finance',
    level: 'head_of_department',
    work: 'Onsite',
    joined: '2021-10-04',
    ctc: 2_000_000,
  }),
  person('it', 'Manoj Pillai', 'it_admin', 'IT Administrator', 'it', 'founder', {
    email: 'it',
    level: 'head_of_department',
    work: 'Onsite',
    joined: '2022-01-10',
    ctc: 1_600_000,
  }),
  person('priya', 'Priya Sharma', 'employee', 'Engineering Manager', 'eng', 'founder', {
    level: 'head_of_department',
    work: 'Hybrid',
    joined: '2021-06-01',
    ctc: 3_200_000,
  }),
  person('rohan', 'Rohan Mehta', 'employee', 'Design Lead', 'des', 'founder', {
    level: 'head_of_department',
    work: 'Hybrid',
    joined: '2022-02-14',
    ctc: 2_400_000,
  }),
  person('nikhil', 'Nikhil Bose', 'employee', 'Marketing Manager', 'mkt', 'founder', {
    level: 'manager',
    work: 'Hybrid',
    joined: '2022-07-01',
    ctc: 2_100_000,
  }),
  person('support', 'Divya Menon', 'agent', 'Support Lead', 'it', 'it', {
    email: 'support',
    level: 'team_lead',
    work: 'Onsite',
    joined: '2022-09-12',
    ctc: 1_100_000,
  }),
  person('rahul', 'Rahul Verma', 'employee', 'Senior Software Engineer', 'eng', 'priya', {
    level: 'team_lead',
    work: 'Hybrid',
    joined: '2022-03-21',
    ctc: 2_600_000,
  }),
  person('arjun', 'Arjun Nair', 'employee', 'Software Engineer', 'eng', 'priya', {
    level: 'individual_contributor',
    work: 'Remote',
    joined: '2023-01-09',
    ctc: 1_500_000,
  }),
  person('sneha', 'Sneha Iyer', 'employee', 'Software Engineer', 'eng', 'priya', {
    level: 'individual_contributor',
    work: 'Hybrid',
    joined: '2023-04-03',
    ctc: 1_400_000,
  }),
  person('vikram', 'Vikram Rao', 'employee', 'Backend Engineer', 'eng', 'rahul', {
    level: 'individual_contributor',
    work: 'Onsite',
    joined: '2023-07-17',
    ctc: 1_300_000,
  }),
  person('ishaan', 'Ishaan Gupta', 'employee', 'Frontend Engineer', 'eng', 'rahul', {
    level: 'individual_contributor',
    work: 'Hybrid',
    joined: '2024-02-05',
    ctc: 1_100_000,
  }),
  person('meera', 'Meera Joshi', 'employee', 'QA Engineer', 'eng', 'priya', {
    level: 'individual_contributor',
    work: 'Onsite',
    joined: '2023-09-11',
    ctc: 900_000,
  }),
  person('karthik', 'Karthik Reddy', 'employee', 'Mobile Engineer', 'eng', 'rahul', {
    level: 'individual_contributor',
    work: 'Remote',
    joined: '2024-06-03',
    ctc: 1_200_000,
  }),
  person('ananya', 'Ananya Das', 'employee', 'Associate Software Engineer', 'eng', 'rahul', {
    level: 'individual_contributor',
    work: 'Onsite',
    joined: '2025-01-13',
    ctc: 700_000,
  }),
  person('zoya', 'Zoya Ali', 'employee', 'DevOps Engineer', 'eng', 'priya', {
    level: 'individual_contributor',
    work: 'Hybrid',
    joined: '2024-03-18',
    ctc: 1_600_000,
  }),
  person('tanvi', 'Tanvi Shah', 'employee', 'UI Designer', 'des', 'rohan', {
    level: 'individual_contributor',
    work: 'Hybrid',
    joined: '2023-05-08',
    ctc: 1_000_000,
  }),
  person('kabir', 'Kabir Malhotra', 'employee', 'UX Designer', 'des', 'rohan', {
    level: 'individual_contributor',
    work: 'Hybrid',
    joined: '2023-11-20',
    ctc: 1_100_000,
  }),
  person('sara', 'Sara Thomas', 'employee', 'Visual Designer', 'des', 'rohan', {
    level: 'individual_contributor',
    work: 'Remote',
    joined: '2024-08-12',
    ctc: 800_000,
  }),
  person('neel', 'Neel Kulkarni', 'employee', 'Product Designer', 'des', 'rohan', {
    level: 'individual_contributor',
    work: 'Onsite',
    joined: '2025-02-03',
    ctc: 1_200_000,
  }),
  person('aisha', 'Aisha Khan', 'employee', 'Content Strategist', 'mkt', 'nikhil', {
    level: 'individual_contributor',
    work: 'Remote',
    joined: '2023-06-19',
    ctc: 900_000,
  }),
  person('dev', 'Dev Patel', 'employee', 'Performance Marketer', 'mkt', 'nikhil', {
    level: 'individual_contributor',
    work: 'Hybrid',
    joined: '2024-04-01',
    ctc: 1_000_000,
  }),
  person('pooja', 'Pooja Nair', 'employee', 'Talent Acquisition Specialist', 'hr', 'hr', {
    level: 'individual_contributor',
    work: 'Onsite',
    joined: '2023-02-27',
    ctc: 800_000,
  }),
  person('riya', 'Riya Sen', 'employee', 'HR Generalist', 'hr', 'hr', {
    level: 'individual_contributor',
    work: 'Hybrid',
    joined: '2024-10-07',
    ctc: 700_000,
  }),
  person('kavitha', 'Kavitha Rao', 'employee', 'Accountant', 'fin', 'finance', {
    level: 'individual_contributor',
    work: 'Onsite',
    joined: '2022-11-14',
    ctc: 900_000,
  }),
  person('amit', 'Amit Joshi', 'employee', 'Payroll Executive', 'fin', 'finance', {
    level: 'individual_contributor',
    work: 'Onsite',
    joined: '2024-05-20',
    ctc: 650_000,
  }),
  person('farhan', 'Farhan Sheikh', 'employee', 'IT Support Engineer', 'it', 'it', {
    level: 'individual_contributor',
    work: 'Onsite',
    joined: '2023-08-28',
    ctc: 600_000,
  }),
]);

/** The chartered accountant who files Form 16s: an account on the Form 16 portal, not an employee. */
export const DEMO_CA = Object.freeze({ key: 'ca', name: 'CA Ramesh Gupta', role: 'ca', email: 'ca' });

/**
 * Leave, in working days from today (negative = past). `type` is a leave type code from the company's
 * template. Approved leave is submitted and approved at the time it would have been, through the
 * leave services, so balances and the ledger are exactly what the app would hold.
 */
export const DEMO_LEAVE = Object.freeze({
  approved: [
    { who: 'arjun', type: 'CL', from: -38, days: 2, reason: 'Family function in Kochi' },
    { who: 'sneha', type: 'SL', from: -31, days: 1, reason: 'Viral fever' },
    { who: 'vikram', type: 'EL', from: -27, days: 3, reason: 'Trip to Coorg' },
    { who: 'aisha', type: 'CL', from: -22, days: 1, reason: 'Personal errand' },
    { who: 'kavitha', type: 'EL', from: -18, days: 2, reason: 'Sister’s wedding' },
    { who: 'meera', type: 'SL', from: -12, days: 1, reason: 'Migraine' },
    { who: 'dev', type: 'CL', from: -6, days: 1, reason: 'Bank and passport appointment' },
  ],
  // Tanvi and Kabir share a manager (Rohan) and overlap: each approval card names the other.
  pending: [
    { who: 'tanvi', type: 'CL', from: 8, days: 2, reason: 'Cousin’s wedding in Jaipur', waitingHours: 52 },
    { who: 'kabir', type: 'EL', from: 8, days: 3, reason: 'Family vacation to Goa' },
    { who: 'ishaan', type: 'CL', from: 4, days: 1, reason: 'Moving to a new flat' },
    { who: 'pooja', type: 'EL', from: 15, days: 4, reason: 'Visiting parents in Thrissur' },
  ],
});

/** Fixed-date holidays; the seed adds the next four after today. */
export const DEMO_HOLIDAY_CALENDAR = Object.freeze([
  { monthDay: '01-01', name: 'New Year’s Day' },
  { monthDay: '01-26', name: 'Republic Day' },
  { monthDay: '05-01', name: 'May Day' },
  { monthDay: '08-15', name: 'Independence Day' },
  { monthDay: '10-02', name: 'Gandhi Jayanti' },
  { monthDay: '11-01', name: 'Kannada Rajyotsava' },
  { monthDay: '12-25', name: 'Christmas' },
]);

/**
 * Task boards. `status` is where the task ends up; `review` moves an In review task on (a lead
 * approves it or asks for changes). due / start are working days from today. `follows` names
 * another task's ref on the same board.
 */
export const DEMO_SPRINTS = Object.freeze({
  eng: {
    name: 'Sprint 24 · Client portal v2',
    goal: 'Ship the client portal v2 beta to two pilot customers',
    length: 10,
  },
  des: {
    name: 'Design sprint 9 · Onboarding refresh',
    goal: 'Final onboarding screens handed to Engineering',
    length: 10,
  },
});

export const DEMO_TASKS = Object.freeze({
  eng: [
    {
      ref: 'auth',
      title: 'Migrate client portal login to OTP',
      assignee: 'rahul',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      type: 'STORY',
      points: 8,
      start: -6,
      due: -2,
      sprint: true,
    },
    {
      ref: 'invoice',
      title: 'Fix invoice PDF totals rounding for GST',
      assignee: 'vikram',
      status: 'IN_REVIEW',
      priority: 'URGENT',
      type: 'BUG',
      points: 3,
      start: -3,
      due: 1,
      sprint: true,
    },
    {
      ref: 'dashboard',
      title: 'Client dashboard: project burn-down chart',
      assignee: 'sneha',
      status: 'IN_PROGRESS',
      review: 'REQUEST_CHANGES',
      reviewNote: 'Use the company colours and show the sprint end date on the x-axis.',
      priority: 'MEDIUM',
      type: 'STORY',
      points: 5,
      start: -5,
      due: 2,
      sprint: true,
    },
    {
      ref: 'pipeline',
      title: 'Speed up the CI pipeline below 8 minutes',
      assignee: 'zoya',
      status: 'DONE',
      review: 'APPROVE',
      priority: 'MEDIUM',
      type: 'TASK',
      points: 3,
      start: -8,
      due: -3,
      sprint: true,
    },
    {
      ref: 'mobile',
      title: 'Push notifications for the mobile app',
      assignee: 'karthik',
      status: 'TODO',
      priority: 'MEDIUM',
      type: 'STORY',
      points: 5,
      start: 0,
      due: 5,
      sprint: true,
    },
    {
      ref: 'tests',
      title: 'Regression suite for the billing module',
      assignee: 'meera',
      status: 'TODO',
      priority: 'HIGH',
      type: 'TASK',
      points: 3,
      due: 0,
      sprint: true,
      follows: 'invoice',
    },
    {
      ref: 'onboarding',
      title: 'Build the new onboarding screens (hand-off from Design: DES onboarding refresh)',
      description:
        'Hand-off from Design. Implement the onboarding flow Rohan’s team finalised this sprint. Figma link in the Design task.',
      assignee: 'ishaan',
      status: 'TODO',
      priority: 'MEDIUM',
      type: 'STORY',
      points: 8,
      due: 9,
      handOffFrom: { board: 'des', ref: 'flows' },
    },
    {
      ref: 'docs',
      title: 'API docs for the client webhook',
      assignee: 'ananya',
      status: 'IN_PROGRESS',
      priority: 'LOW',
      type: 'TASK',
      points: 2,
      due: 6,
    },
  ],
  des: [
    {
      ref: 'flows',
      title: 'Final onboarding flow screens',
      assignee: 'kabir',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      type: 'STORY',
      points: 5,
      start: -4,
      due: 3,
      sprint: true,
    },
    {
      ref: 'brand',
      title: 'Refresh the client portal icon set',
      assignee: 'tanvi',
      status: 'IN_REVIEW',
      priority: 'MEDIUM',
      type: 'TASK',
      points: 3,
      due: 2,
      sprint: true,
    },
    {
      ref: 'campaign',
      title: 'Q1 campaign landing page creatives',
      assignee: 'sara',
      status: 'TODO',
      priority: 'MEDIUM',
      type: 'TASK',
      points: 3,
      due: 7,
      sprint: true,
    },
    {
      ref: 'research',
      title: 'Usability test with 5 pilot customers',
      assignee: 'neel',
      status: 'DONE',
      review: 'APPROVE',
      priority: 'MEDIUM',
      type: 'TASK',
      points: 3,
      start: -9,
      due: -4,
      sprint: true,
    },
  ],
  hr: [
    {
      ref: 'joiner',
      title: 'Onboard new joiner: Ishita Verma (Frontend Engineer, starts Monday)',
      assignee: 'pooja',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      type: 'TASK',
      due: 3,
    },
    {
      ref: 'reviews',
      title: 'Close H2 performance review cycle',
      assignee: 'hr',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      type: 'TASK',
      start: -10,
      due: -1,
    },
    {
      ref: 'policy',
      title: 'Publish updated hybrid work policy',
      assignee: 'riya',
      status: 'DONE',
      priority: 'MEDIUM',
      type: 'TASK',
      due: -5,
    },
    {
      ref: 'party',
      title: 'Plan the year-end team offsite',
      assignee: 'riya',
      status: 'TODO',
      priority: 'LOW',
      type: 'TASK',
      due: 12,
    },
  ],
  it: [
    {
      ref: 'laptop',
      title: 'Provision laptop and accounts for Ishita Verma (hand-off from HR)',
      description:
        'Hand-off from HR (Neha Bhatia): new joiner starts Monday. MacBook Pro 14", Google Workspace, Slack, GitHub and VPN access. See the HR onboarding task for the joining details.',
      assignee: 'farhan',
      status: 'TODO',
      priority: 'HIGH',
      type: 'TASK',
      due: 2,
      handOffFrom: { board: 'hr', ref: 'joiner' },
    },
    {
      ref: 'patching',
      title: 'Monthly OS patching for all laptops',
      assignee: 'farhan',
      status: 'IN_PROGRESS',
      priority: 'MEDIUM',
      type: 'TASK',
      due: 4,
    },
    {
      ref: 'backup',
      title: 'Verify the office NAS backup restore',
      assignee: 'it',
      status: 'DONE',
      priority: 'MEDIUM',
      type: 'TASK',
      due: -2,
    },
  ],
});

/**
 * Support conversations. state: 'ai' (the AI is handling it), 'waiting' (escalated, in the agents'
 * queue) or 'claimed' (an agent took it). Messages alternate as written.
 */
export const DEMO_CONVERSATIONS = Object.freeze([
  {
    customer: 'karthik',
    topic: 'IT',
    state: 'ai',
    worker: 'tech_agent',
    messages: [
      ['customer', 'My VPN keeps disconnecting every 10 minutes on home Wi-Fi. Can’t reach the staging server.'],
      [
        'ai',
        'Sorry about that. Please update the VPN client to the latest version from the IT portal, switch the protocol to TCP in Settings → Connection, and reconnect. If it still drops, tell me your router model and I’ll pass it to IT.',
      ],
      ['customer', 'Updated the client, trying TCP now.'],
    ],
  },
  {
    customer: 'aisha',
    topic: 'HR',
    state: 'ai',
    worker: 'supervisor',
    messages: [
      ['customer', 'How many casual leaves can I carry forward to next year?'],
      [
        'ai',
        'Casual leave does not carry forward: unused CL lapses at the end of the leave year (31 March). Earned leave carries forward up to 30 days, and anything above that is encashed.',
      ],
    ],
  },
  {
    customer: 'dev',
    topic: 'Finance',
    state: 'waiting',
    messages: [
      ['customer', 'My client lunch reimbursement of ₹2,180 from last month is not in my payslip.'],
      [
        'ai',
        'I can see this needs the Finance team to check your claim. I’ve passed it to a person, who will reply here shortly.',
      ],
    ],
  },
  {
    customer: 'neel',
    topic: 'IT',
    state: 'waiting',
    messages: [
      ['customer', 'I need a Figma Professional seat for the onboarding refresh project. Who approves it?'],
      [
        'ai',
        'Software licences need IT approval, so I’ve handed this to the support team. Someone will pick it up soon.',
      ],
    ],
  },
  {
    customer: 'zoya',
    topic: 'IT',
    state: 'claimed',
    messages: [
      ['customer', 'My laptop battery looks swollen, the trackpad is lifting.'],
      ['ai', 'Please stop using the laptop and unplug it. I’m escalating this to the IT team right away.'],
      [
        'agent',
        'Hi Zoya, Divya here. Please keep it switched off. Bring it to the IT desk today; we’ll give you a loaner and send yours for battery replacement.',
      ],
      ['customer', 'Thanks! Coming over at 3 pm.'],
    ],
  },
  {
    customer: 'kavitha',
    topic: 'HR',
    state: 'claimed',
    messages: [
      ['customer', 'Can I get a letter confirming my employment for a home loan application?'],
      ['ai', 'An employment letter is prepared by HR, so I’ve handed this to the team.'],
      ['agent', 'Hi Kavitha, I’ve asked HR to issue it on letterhead. You’ll have it in your documents by tomorrow.'],
    ],
  },
]);

/** Attrition and burnout scores (0-100) for the workforce risk view; people not listed stay unscored. */
export const DEMO_RISK_SCORES = Object.freeze({
  rahul: [28, 71],
  arjun: [62, 44],
  sneha: [35, 58],
  vikram: [22, 30],
  karthik: [71, 39],
  zoya: [18, 64],
  tanvi: [41, 52],
  kabir: [55, 47],
  aisha: [67, 35],
  dev: [24, 22],
  pooja: [15, 33],
  farhan: [48, 61],
});

/** Attendance requests the AI could not approve, waiting for the manager. */
export const DEMO_CORRECTIONS = Object.freeze([
  {
    who: 'ishaan',
    daysAgo: 1,
    claimedPunchInTime: '09:40',
    reason: 'Forgot to punch in, was in sprint planning from 9:40.',
    routingReason: 'no_activity_proof',
  },
  {
    who: 'farhan',
    daysAgo: 2,
    claimedPunchInTime: '10:05',
    reason: 'Phone battery died on the way to office.',
    routingReason: 'clarification_limit_reached',
  },
]);

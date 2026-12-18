// The ForgeMind lead-data standard: every lead field and its allowed values.
// Used by the server (to check data) and by the pages (to draw forms and filters).

export const STAGES = ['New', 'Contacted', 'Webinar registered', 'Attended', 'Payment pending', 'Enrolled', 'Lost'];
export const OPEN_STAGES = STAGES.filter((s) => s !== 'Enrolled' && s !== 'Lost');
export const TEMPERATURES = ['Hot', 'Warm', 'Cold'];
export const LOST_REASONS = ['Price', 'No time', 'Not interested', 'No reply', 'Wrong fit', 'Joined later batch'];

export const CITIES = [
  'Chennai', 'Coimbatore', 'Trichy', 'Madurai', 'Salem', 'Tirunelveli', 'Erode', 'Vellore', 'Thanjavur', 'Tiruppur',
  'Pondicherry', 'Bengaluru', 'Hyderabad', 'Mumbai', 'Colombo', 'Jaffna', 'Dubai', 'Abu Dhabi', 'Riyadh', 'Muscat', 'Other',
];
export const COUNTRIES = ['Tamil Nadu', 'Karnataka', 'Other India', 'Sri Lanka', 'UAE', 'Saudi Arabia', 'Oman', 'Other'];
export const LANGUAGES = ['Tamil', 'English', 'Tanglish'];

export const ROLES = ['Working professional', 'Business owner', 'Freelancer / consultant', 'Marketer', 'Teacher / trainer', 'Student', 'Other'];
export const GOALS = ['Use AI at work', 'Grow my business', 'Serve clients', 'Switch career', 'Studies'];
export const HOURS = ['Under 2', '2–4', '4–6', '6+'];
export const AI_TOOLS = ['ChatGPT', 'Gemini', 'Copilot', 'Claude', 'None'];
export const YES_NO = ['Yes', 'No'];
export const CLAUDE_PLANS = ['Free', 'Paid', 'None'];

export const CHANNELS = ['Meta ad', 'Direct (WhatsApp / DM)', 'Website', 'Referral', 'Webinar', 'Organic Instagram', 'YouTube', 'Cross-sell'];
export const PLATFORMS = ['Instagram', 'Facebook', 'Unknown'];
export const WA_NUMBERS = ['ForgeMind default', 'ForgeMind second number', 'Salesperson number'];

export const TRACKS = ['A', 'B', 'C'];
export const TRACK_LABELS = { A: 'A · attended / landing page', B: "B · registered, didn't attend", C: 'C · failed or part payment' };
export const TRACK_DAYS = ['0', '1', '2', '3', '5', '7'];
export const OBJECTIONS = ['No time', 'Price', 'Not technical', 'Free on YouTube', 'Already use ChatGPT', 'Ask family/boss', 'Next batch'];

export const TOUCH_CHANNELS = ['WhatsApp', 'Call', 'Instagram DM', 'Email', 'Note'];
export const DIRECTIONS = ['Outgoing', 'Incoming'];

export const PAYMENT_STATUSES = ['Paid', 'Part-paid', 'Unpaid'];
export const PAYMENT_METHODS = ['UPI', 'Card', 'Netbanking', 'Wallet'];
export const ONBOARDING_STEPS = [
  ['ob_student_form', 'Student form'],
  ['ob_batch_assigned', 'Batch assigned'],
  ['ob_group_added', 'Added to batch WhatsApp group'],
  ['ob_access_given', 'Tool / course access'],
  ['ob_reminder_sent', 'Pre-batch reminder'],
  ['ob_gst_invoice', 'GST invoice (if GST details given)'],
];

// Lead fields, grouped into the sections of the standard.
// type: text | email | phone | number | date | datetime | select | multi | bool | textarea | owner
export const LEAD_SECTIONS = [
  {
    title: 'Contact',
    fields: [
      { key: 'name', label: 'Name', type: 'text', required: true, max: 120 },
      { key: 'phone', label: 'WhatsApp number', type: 'phone', required: true, hint: 'With country code, e.g. +91 98765 43210' },
      { key: 'email', label: 'Email', type: 'email', hint: 'Needed before payment' },
      { key: 'city', label: 'City', type: 'select', options: CITIES },
      { key: 'country', label: 'State / country', type: 'select', options: COUNTRIES },
      { key: 'language', label: 'Language', type: 'select', options: LANGUAGES },
    ],
  },
  {
    title: 'Profile',
    fields: [
      { key: 'role', label: 'Role', type: 'select', options: ROLES },
      { key: 'age', label: 'Age', type: 'number', min: 10, max: 100 },
      { key: 'goal', label: 'Goal', type: 'select', options: GOALS },
      { key: 'hours_per_week', label: 'Hours per week', type: 'select', options: HOURS },
      { key: 'ai_tools', label: 'AI tools used', type: 'multi', options: AI_TOOLS },
      { key: 'used_claude', label: 'Used Claude', type: 'select', options: YES_NO },
      { key: 'claude_plan', label: 'Claude plan', type: 'select', options: CLAUDE_PLANS },
    ],
  },
  {
    title: 'Source',
    fields: [
      { key: 'channel', label: 'Channel', type: 'select', options: CHANNELS },
      { key: 'platform', label: 'Platform (ads)', type: 'select', options: PLATFORMS, hint: 'From utm_source: ig / fb' },
      { key: 'campaign_id', label: 'Campaign ID', type: 'text', max: 60 },
      { key: 'ad_code', label: 'Ad code', type: 'text', max: 60, hint: 'e.g. 101, 701-sesh, poster-4' },
      { key: 'wa_number', label: 'WhatsApp number used', type: 'select', options: WA_NUMBERS },
      { key: 'how_found', label: 'How did you find us?', type: 'text', max: 300, hint: 'In their words' },
      { key: 'referred_by', label: 'Referred by', type: 'text', max: 120 },
    ],
  },
  {
    title: 'Stage & follow-up',
    fields: [
      { key: 'stage', label: 'Stage', type: 'select', options: STAGES, required: true },
      { key: 'temperature', label: 'Temperature', type: 'select', options: TEMPERATURES },
      { key: 'lost_reason', label: 'Lost reason', type: 'select', options: LOST_REASONS, hint: 'Required when Lost' },
      { key: 'owner_id', label: 'Owner', type: 'owner' },
      { key: 'next_follow_up', label: 'Next follow-up', type: 'date', hint: 'Set after every touch' },
      { key: 'track', label: 'Track', type: 'select', options: TRACKS, labels: TRACK_LABELS },
      { key: 'track_day', label: 'Day in track', type: 'select', options: TRACK_DAYS },
      { key: 'main_objection', label: 'Main objection', type: 'select', options: OBJECTIONS },
      { key: 'arrived_at', label: 'Lead arrived', type: 'datetime' },
    ],
  },
  {
    title: 'Webinar',
    fields: [
      { key: 'webinar_registered', label: 'Registered', type: 'bool' },
      { key: 'webinar_slot', label: 'Slot', type: 'datetime' },
      { key: 'webinar_attended', label: 'Attended', type: 'bool' },
      { key: 'webinar_pct', label: '% watched', type: 'number', min: 0, max: 100 },
      { key: 'webinar_question', label: 'Asked a question', type: 'bool' },
    ],
  },
];
export const LEAD_FIELDS = LEAD_SECTIONS.flatMap((s) => s.fields);

export const ENROLLMENT_FIELDS = [
  { key: 'course_id', label: 'Product', type: 'course', required: true },
  { key: 'price', label: 'Price offered (₹)', type: 'number', min: 0, max: 1000000, required: true },
  { key: 'payment_status', label: 'Payment status', type: 'select', options: PAYMENT_STATUSES, required: true },
  { key: 'amount_paid', label: 'Amount paid (₹)', type: 'number', min: 0, max: 1000000 },
  { key: 'payment_method', label: 'Payment method', type: 'select', options: PAYMENT_METHODS },
  { key: 'instalments_planned', label: 'Instalments planned', type: 'number', min: 1, max: 24 },
  { key: 'instalments_paid', label: 'Instalments paid', type: 'number', min: 0, max: 24 },
  { key: 'failed_attempts', label: 'Failed payment attempts', type: 'number', min: 0, max: 50 },
  { key: 'batch', label: 'Batch', type: 'text', max: 60 },
  ...ONBOARDING_STEPS.map(([key, label]) => ({ key, label, type: 'bool' })),
];

export const PHONE_RE = /^\+[1-9]\d{7,14}$/;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const normalisePhone = (v) => String(v ?? '').replace(/[\s\-()]/g, '');

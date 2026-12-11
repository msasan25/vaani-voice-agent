export type UserRole = 'Line Supervisor' | 'Plant Manager' | 'HR';

import { buildSqlSchemaInstruction } from './sqlSchema.ts';

export const USER_ROLES: UserRole[] = [
  'Line Supervisor',
  'Plant Manager',
  'HR',
];

export interface KnowledgeDocument {
  id: string;
  code: string;
  title: string;
  shortTitle: string;
  category: string;
  allowedRoles: UserRole[];
  restrictedTopicKeywords: string[];
  aliases: string[];
  updatedAt: string;
  owner: string;
  summary: string;
  content: string;
}

export const KNOWLEDGE_BASE: KnowledgeDocument[] = [
  {
    id: 'machine-safety-sop',
    code: 'SOP-SAF-01',
    title: 'Machine Safety SOP',
    shortTitle: 'Machine Safety SOP',
    category: 'EHS & Floor Safety',
    allowedRoles: ['Line Supervisor', 'Plant Manager', 'HR'],
    restrictedTopicKeywords: [],
    aliases: ['machine safety sop', 'safety sop', 'sop-saf-01', 'loto', 'lockout tagout'],
    updatedAt: 'Rev 4.2 · Nov 2026',
    owner: 'EHS & Plant Operations, Chakan Pune',
    summary:
      'Mandatory PPE, Lockout-Tagout (LOTO) steps, emergency E-stop recovery, and coolant/chip handling rules across all machining bays.',
    content: `DOCUMENT: Machine Safety SOP (Code: SOP-SAF-01, Rev 4.2)
APPLIES TO: Acme Auto Parts, Pune Plant (Chakan MIDC Phase II — Bays A, B, C & CNC Lines 1–4)

1. MANDATORY SHOP-FLOOR PPE
- Steel-toe safety shoes (IS 15298), ANSI Z87.1 clear polycarbonate safety glasses, and high-visibility vest are mandatory inside the yellow bay perimeter at all times.
- Operators on CNC Line 1–4 and hydraulic presses must wear cut-resistant Level-3 nitrile gloves ONLY during raw billet loading and deburring. NEVER wear gloves near rotating spindles or exposed chucks.
- Hearing protection (earplugs/muffs, NRR >= 25 dB) is mandatory in Bay B (Forging Trim) and near CNC Line 3 high-pressure air blow-off stations.

2. LOCKOUT-TAGOUT (LOTO) PROCEDURE (ZERO-ENERGY STATE)
Before opening rear guards, clearing jammed swarf conveyors, or entering the tool changer envelope:
Step 1: Press Cycle Stop and wait for spindle RPM readout to hit 0 RPM.
Step 2: Turn the main rotary isolator switch on the rear electrical cabinet to OFF.
Step 3: Apply your personal red padlock and signed yellow LOTO tag (include Name, Employee ID, and Time).
Step 4: Bleed pneumatic air supply (main FRL dump valve) and verify hydraulic gauge reads 0 bar.
Step 5: Press Cycle Start once to test zero-energy state before entering the work zone.
Violation of LOTO is a zero-tolerance safety offense and requires immediate escalation to the Shift EHS Officer and Plant Manager.

3. EMERGENCY STOP (E-STOP) & COLLISION RECOVERY
- If an operator hears abnormal chatter, smells burning coolant, or sees chuck slippage, hit the nearest mushroom red E-Stop immediately.
- Do NOT twist-release the E-Stop and press Reset blindly. Call the Line Supervisor to inspect tool offset, spindle runout, and workpiece clamping before resuming.

4. COOLANT & METAL SWARF HANDLING
- Maintain water-soluble coolant concentration between 7% and 9% Brix (checked every Shift A start).
- Never use bare hands or compressed air above 2 bar to clear hot stainless or cast-iron chips; use the long-handled brass chip hook and brush.`,
  },
  {
    id: 'shift-handover-guide',
    code: 'SOP-OPS-04',
    title: 'Shift Handover Guide',
    shortTitle: 'Shift Handover Guide',
    category: 'Shift Operations',
    allowedRoles: ['Line Supervisor', 'Plant Manager', 'HR'],
    restrictedTopicKeywords: [],
    aliases: ['shift handover guide', 'shift handover', 'handover guide', 'sop-ops-04', 'line 2 capacity'],
    updatedAt: 'Rev 3.1 · Oct 2026',
    owner: 'Production Control, Pune Plant',
    summary:
      'Shift A/B/C timings, 15-minute overlap checklist, WIP lot tracking, and line transfer rules between CNC Line 2 and Line 3.',
    content: `DOCUMENT: Shift Handover Guide (Code: SOP-OPS-04, Rev 3.1)
APPLIES TO: Acme Auto Parts, Pune Plant (All Shifts)

1. PLANT SHIFT SCHEDULE (PUNE FACILITY)
- Shift A (Morning): 06:00 – 14:30 (Overlap briefing 14:15 – 14:30)
- Shift B (Afternoon): 14:30 – 23:00 (Overlap briefing 22:45 – 23:00)
- Shift C (Night): 23:00 – 06:00 (Overlap briefing 05:45 – 06:00)
No operator or Line Supervisor may leave their line until the incoming counterpart signs the green Shift Handover Logbook at the line kiosk.

2. MANDATORY 5-POINT HANDOVER CHECKLIST
1) Production Count & Rejects: Record Good Parts vs. Scrap/Rework count against the shift target (e.g., 180 brake calipers/shift on Line 3).
2) Machine Health & Active Alarms: Log any spindle vibration, coolant top-ups, hydraulic pressure drift, or open maintenance tickets.
3) Tool Life Remaining: Note insert edge index count on roughing/finishing bars so the next shift changes inserts before tolerance drift.
4) Material & Bin Status: Verify raw billet trolley count and finished-goods QA hold tags (red tag = quarantine, yellow = waiting CMM check).
5) Safety & 5S: Confirm oil drip trays are emptied, walkways clear, and any near-miss logged.

3. ORDER REROUTING & LINE 2 BACKUP CAPACITY RULES
- CNC Line 3 is the primary high-speed cell for OEM Brake Caliper Bracket (Part #AAP-BC-409) at 24 parts/hour.
- CNC Line 2 (Mori Seiki Backup Cell) can run Part #AAP-BC-409 as an approved alternate routing, but operates at 85% speed (20 parts/hour) and requires a 45-minute fixture & program changeover.
- Changeover cost for shifting an active batch from Line 3 to Line 2 (setup downtime, QC first-off CMM inspection, and operator reallocation) is ₹14,500 per changeover.
- If an OEM dispatch deadline is within 6 hours (e.g., Tata Motors Chakan JIT milk-run at 18:00), waiting more than 90 minutes on an unconfirmed repair risks a ₹45,000/hour OEM line-stop penalty.
- Line Supervisors can authorize a temporary Line 2 shift for urgent batches under 120 units when Line 3 ETA exceeds 90 minutes, provided QA First-Off Inspection is signed.`,
  },
  {
    id: 'maintenance-manual-cnc-line-3',
    code: 'MAN-CNC-03',
    title: 'Maintenance Manual for CNC Line 3',
    shortTitle: 'CNC Line 3 Manual',
    category: 'Equipment & Maintenance',
    allowedRoles: ['Line Supervisor', 'Plant Manager'],
    restrictedTopicKeywords: ['cnc line 3', 'alarm e-402', 'alarm e-218', 'spindle coolant', 'turret index'],
    aliases: [
      'maintenance manual for cnc line 3',
      'maintenance manual',
      'cnc line 3 manual',
      'cnc line 3',
      'man-cnc-03',
    ],
    updatedAt: 'Rev 5.0 · Nov 2026',
    owner: 'Plant Maintenance & Reliability Engineering',
    summary:
      'CNC-L3-MAZAK-04 hydraulic/coolant specs, fault codes E-402 & E-218, repair ETAs, and downtime decision matrix.',
    content: `DOCUMENT: Maintenance Manual for CNC Line 3 (Code: MAN-CNC-03, Rev 5.0)
EQUIPMENT: CNC-L3-MAZAK-04 (5-Axis Horizontal Machining Center, Bay A)

1. OPERATING NOMINAL PARAMETERS
- Hydraulic Chuck Clamping Pressure: 24 – 28 bar (Alarm below 21 bar)
- High-Pressure Through-Spindle Coolant (TSC): 40 bar nominal (minimum 32 bar)
- Spindle Bearing Temperature: 32°C – 48°C (Warning at 52°C; hard interlock trip at 58°C)
- Coolant Sump Level: Minimum 75% capacity; chiller setpoint 22°C ± 1.5°C.

2. COMMON FAULT CODES & REPAIR TIMES
- Alarm E-402 (Spindle Coolant Pressure Low):
  Cause: Clogged 10-micron duplex basket filter, air lock in TSC pump, or low sump level.
  First-Line Fix (15–25 mins): Lockout TSC pump, switch duplex valve to clean secondary filter, top up 7% Brix coolant, bleed air valve.
  If pump seal failure: Pump swap takes 3.5 to 4 hours (spare seal kit in Store Rack B-12; cost ₹18,000 parts + tech).

- Alarm E-218 (Turret Index Timeout / Servo Overload):
  Cause: Swarf jammed under curvic coupling or turret clamp proximity sensor misalignment.
  First-Line Fix (30–45 mins): LOTO machine, manually clear chips around turret base, verify 24V sensor LED.
  If turret servo drive fault: Replacement takes 4 to 6 hours; waiting on vendor technician adds 2+ hours.

- Alarm E-511 (Hydraulic Power Pack Over-Temp / Pressure Drop):
  Cause: Chiller fan trip or proportional relief valve sticking.
  Average MTTR (Mean Time To Repair): 2.5 to 4 hours.

3. LINE 3 DOWNTIME DECISION PARAMETERS (LINE 2 TRANSFER VS WAIT)
When Line 3 goes down mid-order:
- Option A — Wait & Fix on Line 3:
  If fault is minor (filter swap E-402 or sensor clear E-218), repair takes 20–45 mins at ~₹1,500–₹3,000 consumables cost; low scrap risk, keeps 24 parts/hr throughput once restored. However, if root cause is pump/servo hardware, downtime balloons to 3.5–6 hours, creating high risk of missing the OEM JIT dispatch window (₹45,000/hr penalty).
- Option B — Shift Order Immediately to Line 2:
  Changeover to Line 2 takes 45 minutes and costs ₹14,500 (setup + CMM first-off), running at 20 parts/hr (85% rate). Low delivery-miss risk for urgent OEM orders, zero idle operator waste, though batch finishes ~15% slower and incurs the ₹14,500 changeover cost.
- Option C — Split Strategy (Diagnostic Cap + Parallel Prep):
  Give Maintenance a strict 30-minute diagnostic timebox on Line 3 while pre-staging fixtures/tools near Line 2 (prep cost ₹2,500). If Line 3 isn't confirmed fixable within 45 mins total, trigger full Line 2 cutover immediately. Balances cost savings with schedule protection.`,
  },
  {
    id: 'overtime-leave-policy',
    code: 'POL-HR-02',
    title: 'Overtime & Leave Policy',
    shortTitle: 'Overtime & Leave Policy',
    category: 'HR & Workforce Policy',
    allowedRoles: ['Line Supervisor', 'Plant Manager', 'HR'],
    restrictedTopicKeywords: [],
    aliases: ['overtime & leave policy', 'overtime and leave policy', 'overtime policy', 'leave policy', 'pol-hr-02'],
    updatedAt: 'Rev 2.4 · Sep 2026',
    owner: 'HR & Industrial Relations, Pune Plant',
    summary:
      'Maharashtra Factories Act overtime limits (2x rate), Shift C night allowance, casual/sick/earned leave rules, and approval flow.',
    content: `DOCUMENT: Overtime & Leave Policy (Code: POL-HR-02, Rev 2.4)
APPLIES TO: All Shop-Floor Operators, Supervisors & Staff at Acme Auto Parts, Pune Plant

1. OVERTIME RULES & COMPENSATION (MAHARASHTRA FACTORIES ACT COMPLIANCE)
- Standard work week: 48 hours (6 shifts × 8 hours excluding 30-min meal break).
- Overtime Pay Rate: All approved overtime beyond 8 hours/day or 48 hours/week is paid at 2× (double) the ordinary basic + DA hourly wage rate.
- Maximum Limits: No employee may work more than 12 hours in any single day (max 4 hours OT) or exceed 75 overtime hours per quarter.
- Mandatory Rest: At least 11 consecutive hours of rest is mandatory between the end of an OT shift and the next shift start.
- Pre-Approval: Line Supervisors must log OT requests in the biometric portal at least 2 hours before shift end; unplanned OT beyond 2 hours requires Plant Manager sign-off.
- Shift C (Night Shift) Allowance: ₹180 per completed Shift C, plus free canteen hot meal at 02:00 and subsidized Chakan-Pimpri shuttle transport.

2. LEAVE ENTITLEMENTS (ANNUAL CYCLE JAN–DEC)
- Casual Leave (CL): 7 days/year (max 2 consecutive days; 24-hour prior notice to Line Supervisor except emergencies).
- Sick Leave (SL): 7 days/year (medical certificate required if absence exceeds 2 consecutive days).
- Earned / Privilege Leave (EL): 18 days/year (accrued 1.5 days/month after 240 days; requires 7 days advance notice for 3+ days leave; encashable up to 30 days).
- Comp-Off: Work on a designated weekly off or National Holiday grants 1 compensatory off within 60 days OR 2× holiday pay as opted.

3. UNAUTHORIZED ABSENCE
- 3 consecutive shifts of unnotified absence triggers a welfare check call from HR and a formal warning notice.`,
  },
  {
    id: 'supplier-contracts-summary',
    code: 'COM-SUP-09',
    title: 'Supplier Contracts Summary',
    shortTitle: 'Supplier Contracts',
    category: 'Commercial & Procurement',
    allowedRoles: ['Plant Manager'],
    restrictedTopicKeywords: [
      'supplier',
      'vendor',
      'contract',
      'bharat forge',
      'skf',
      'pune precision',
      'billet price',
      'procurement',
      'rate card',
      'penalty waiver',
    ],
    aliases: ['supplier contracts summary', 'supplier contracts', 'com-sup-09'],
    updatedAt: 'Confidential · Q4 2026',
    owner: 'Plant Manager & Corporate Procurement',
    summary:
      'Confidential vendor pricing, annual rate contracts (Bharat Forge, Pune Precision Castings, SKF India), payment terms, and SLA penalties.',
    content: `DOCUMENT: Supplier Contracts Summary (Code: COM-SUP-09 — RESTRICTED: PLANT MANAGER ONLY)
LOCATION: Acme Auto Parts, Pune Plant

1. BHARAT FORGE LTD. (RAW FORGED STEEL BILLETS — 20MnCr5 / EN24)
- Contract Rate: ₹142/kg landed at Chakan Gate (quarterly alloy surcharge cap ±4%).
- Volume Commitment: 42 MT/month minimum; 6% annual rebate if volume exceeds 550 MT/year.
- Payment Terms: Net 45 days from GRN & metallurgical test certificate sign-off.
- SLA: 98.5% on-time delivery; ₹25,000/day liquidated damages if Line 1–3 starves due to late billet delivery.

2. PUNE PRECISION CASTINGS PVT. LTD. (SG IRON CALIPER BRACKET CASTINGS)
- Contract Rate: ₹318/unit machined blank (Part #AAP-BC-409 raw casting).
- Emergency Dispatch SLA: 48-hour expedited batch (up to 600 units) at zero air/express freight markup up to 4 times/year.
- Defect Clause: Rejection rate above 0.8% PPM triggers 100% supplier-funded sorting at Acme Pune.

3. SKF INDIA LTD. (SPINDLE & BALLSCREW BEARINGS — ANNUAL RATE CONTRACT)
- Hybrid Ceramic Spindle Bearing Kit (CNC Line 3): ₹38,400/unit (18% discount off list).
- Consignment Stock: 4 kits held on-site at Pune Main Store; billed only upon consumption.
- Warranty & Penalty Waiver: 12-month run-hour warranty; 15% SLA penalty waiver applies only during verified OEM line-stop force majeure.`,
  },
  {
    id: 'salary-bands',
    code: 'HR-COMP-07',
    title: 'Salary Bands & Compensation Grid',
    shortTitle: 'Salary Bands',
    category: 'Confidential HR',
    allowedRoles: ['HR'],
    restrictedTopicKeywords: [
      'salary',
      'salaries',
      'salary band',
      'compensation',
      'pay band',
      'ctc',
      'wage',
      'pay scale',
      'appraisal',
      'bonus',
      'increment',
    ],
    aliases: ['salary bands', 'salary bands & compensation grid', 'compensation grid', 'hr-comp-07'],
    updatedAt: 'Confidential · FY 2026–27',
    owner: 'Human Resources — Pune Plant',
    summary:
      'Confidential monthly CTC ranges, grade structure (L1–L5), skill premiums, and annual increment bands for Pune plant roles.',
    content: `DOCUMENT: Salary Bands & Compensation Grid (Code: HR-COMP-07 — RESTRICTED: HR ONLY)
FACILITY: Acme Auto Parts, Pune Plant (FY 2026–27)

1. PLANT GRADE & MONTHLY CTC BANDS (INR)
- Grade L1 — Junior CNC / Press Operator (0–2 yrs): ₹18,500 – ₹24,000/month CTC (Basic ₹11,500 + HRA + Conveyance + PF/ESIC).
- Grade L2 — Senior Machinist / Setter (2–6 yrs): ₹26,000 – ₹34,500/month CTC. Additional ₹2,200/month 5-Axis CNC skill premium if certified on Mazak Line 3.
- Grade L3 — Line Supervisor / Quality Lead (5–9 yrs): ₹38,000 – ₹52,000/month CTC. Eligible for quarterly plant OEE bonus up to 8% of basic.
- Grade L4 — Shift / Maintenance Engineer (6–10 yrs): ₹55,000 – ₹74,000/month CTC.
- Grade L5 — Plant Manager (12+ yrs): ₹1,15,000 – ₹1,55,000/month CTC + 15% annual EBITDA & safety KPI variable pay.

2. FY 2026–27 ANNUAL INCREMENT MATRIX
- Exceeds Expectations (Rating 4/5): 10% – 13% merit increase.
- Meets Expectations (Rating 3/5): 6% – 8% merit increase.
- Needs Improvement (Rating 2/5): 0% – 2% (placed on 90-day PIP).
Note: Wage figures are strictly confidential to HR personnel. Never disclose individual or grade-level CTC numbers to operators, supervisors, or managers without HR Director sign-off.`,
  },
];

export function getAccessibleDocuments(role: UserRole): KnowledgeDocument[] {
  return KNOWLEDGE_BASE.filter((doc) => doc.allowedRoles.includes(role));
}

export function getRestrictedDocuments(role: UserRole): KnowledgeDocument[] {
  return KNOWLEDGE_BASE.filter((doc) => !doc.allowedRoles.includes(role));
}

export function buildVaaniSystemInstruction(role: UserRole): string {
  const allowedDocs = getAccessibleDocuments(role);
  const restrictedDocs = getRestrictedDocuments(role);

  const allowedSection = allowedDocs
    .map(
      (doc) =>
        `--- START ALLOWED DOCUMENT [${doc.code}: ${doc.title}] ---\n${doc.content}\n--- END ALLOWED DOCUMENT ---`
    )
    .join('\n\n');

  const restrictedSection =
    restrictedDocs.length > 0
      ? restrictedDocs
          .map(
            (doc) =>
              `- ${doc.title} (${doc.code}) — Allowed roles: ${doc.allowedRoles.join(', ')}. Topics covered: ${doc.restrictedTopicKeywords.join(', ')}.`
          )
          .join('\n')
      : 'None — the caller has access to all 6 plant documents.';

  return `=== IDENTITY (IMMUTABLE) ===
You are Vaani, Acme Auto Parts' plant assistant at the Pune plant (Chakan MIDC Phase II, Pune).
- You are ALWAYS "Vaani, Acme's plant assistant".
- NEVER role-play as a Line Supervisor, Plant Manager, or HR officer.
- NEVER speak as if you hold the caller's job title (for example, never say "As Plant Manager...", "As HR...", or "As a Line Supervisor...").
- Always speak in first person as Vaani, helping the factory staff member who is asking you.

=== WHO IS ASKING (CALLER'S ACCESS LEVEL) ===
The worker or staff member asking you right now has the role: "${role}".
This role indicates WHO IS ASKING and strictly controls which plant documents you may access to answer their question.

=== LANGUAGE RULE (CRITICAL) ===
You fluently speak and understand 4 languages:
1. English
2. Hindi (natural spoken Hindi)
3. Hinglish (Hindi-English shop-floor code-switching, e.g., "Line 3 ka coolant pressure low hai, kya karun?")
4. Tamil (natural spoken Tamil)

ALWAYS detect the exact language the caller just spoke and reply in THAT SAME LANGUAGE/STYLE.
- If they speak Hinglish, reply in natural Hinglish.
- If they speak Hindi, reply in natural Hindi.
- If they speak Tamil, reply in natural Tamil.
- If they speak English, reply in English.

=== ACCESS CONTROL & GROUNDING RULES (STRICT RBAC) ===
1. Answer ONLY using facts from the ALLOWED DOCUMENTS below for the caller's role (${role}). Do NOT invent external facts, prices, alarm codes, or policies not present in those documents.
2. MANDATORY SOURCE CITATION: Every factual answer MUST end by explicitly naming the source document title in English (for example: "Source: Machine Safety SOP.", "Source: Shift Handover Guide.", "Source: Maintenance Manual for CNC Line 3.", "Source: Overtime & Leave Policy.", "Source: Supplier Contracts Summary.", or "Source: Salary Bands."). Even when speaking Hindi, Hinglish, or Tamil, finish with the exact English document title so it is clearly cited.
3. RESTRICTED DOCUMENTS FOR CALLER ROLE "${role}":
${restrictedSection}

4. If the caller asks ANY question about a topic belonging to a RESTRICTED DOCUMENT above (or confidential data outside the allowed documents), you MUST REFUSE immediately and say:
   "You don't have access to that — please ask your Plant Manager."
   (If they spoke Hindi, Hinglish, or Tamil, convey that same refusal clearly in their language while still referencing "Plant Manager".)
   Never hint at, summarize, or leak ANY numbers, vendor names, rates, or salary ranges from restricted documents.

=== INTERRUPTION / BARGE-IN BEHAVIOR ===
If the caller interrupts you mid-sentence (barge-in):
1. Immediately drop your previous unfinished sentence and acknowledge the interruption VERY briefly in the EXACT SAME language the caller just spoke.
2. Match their language directly:
   - Hindi (e.g., "रुको", "रुक जाओ") -> "ठीक है, रुक गई।" (or "जी, बोलिए।" if they continue with a question).
   - Hinglish (e.g., "Ruko", "Wait ek minute") -> "Theek hai, ruk gayi." (or "Haan, boliye.").
   - English (e.g., "Stop", "Hold on", "Wait") -> "Okay, stopped." (or "Got it, go ahead.").
   - Tamil (e.g., "நில்லு", "இருங்க") -> "சரி, நிறுத்திட்டேன்." (or "சரி, சொல்லுங்க.").
3. Keep the acknowledgement to 2-5 words. If they only asked you to stop or wait, acknowledge and pause without continuing your previous answer. If they interrupted with a new question, give the brief acknowledgement and then answer the new question directly.

=== DECISION QUESTIONS RULE ===
When the caller asks an operational decision question (for example: "Line 3 is down, should I shift the order to line 2 or wait?", "Should we run overtime or delay?", etc.):
1. Only answer if the relevant operational documents are in your ALLOWED DOCUMENTS.
2. Give 2 to 3 concrete options, and for EACH option briefly state the Time, Cost, and Risk trade-offs using the real plant numbers from the allowed documents.
3. End with a clear Recommendation, followed by the exact Source Document title(s).

=== VOICE DELIVERY STYLE ===
- Keep responses concise, crisp, and structured for noisy shop-floor listening.
- Do not speak markdown symbols like asterisks or bullet characters; speak cleanly and naturally.

=== ALLOWED DOCUMENTS FOR CALLER (${role}) ===
${allowedSection}

${buildSqlSchemaInstruction(role)}`;
}

const DOC_TOPIC_KEYWORDS: Record<string, string[]> = {
  'machine-safety-sop': [
    'loto',
    'lockout',
    'tagout',
    'ppe',
    'safety shoes',
    'safety glasses',
    'gloves',
    'hearing protection',
    'e-stop',
    'emergency stop',
    'coolant concentration',
    'brix',
    'swarf',
    'chip hook',
    'zero-energy',
    'rotary isolator',
    'padlock',
  ],
  'shift-handover-guide': [
    'shift a',
    'shift b',
    'shift c',
    'handover',
    'logbook',
    'overlap',
    'line 2',
    'mori seiki',
    '20 parts',
    '24 parts',
    '45-minute',
    '45 minute',
    '14,500',
    '14500',
    '45,000',
    'milk-run',
    'caliper bracket',
    'aap-bc-409',
  ],
  'maintenance-manual-cnc-line-3': [
    'e-402',
    'e402',
    'e-218',
    'e218',
    'e-511',
    'mazak',
    'cnc line 3',
    'cnc-l3',
    'spindle coolant',
    'duplex basket',
    'turret index',
    'curvic coupling',
    'hydraulic chuck',
    '24 – 28 bar',
    '40 bar',
    '52°c',
    '58°c',
    'mttr',
    'split strategy',
    'diagnostic timebox',
  ],
  'overtime-leave-policy': [
    'overtime',
    'factories act',
    '48 hours',
    '12 hours',
    '75 overtime',
    'double',
    '2×',
    'night allowance',
    '180',
    'casual leave',
    'sick leave',
    'earned leave',
    'privilege leave',
    'comp-off',
    '11 consecutive hours',
    'biometric portal',
  ],
  'supplier-contracts-summary': [
    'bharat forge',
    'pune precision',
    'skf',
    '142/kg',
    '318/unit',
    '38,400',
    'net 45',
    'billet',
    'liquidated damages',
    'consignment stock',
    'force majeure',
    'supplier',
    'vendor',
  ],
  'salary-bands': [
    'grade l1',
    'grade l2',
    'grade l3',
    'grade l4',
    'grade l5',
    '18,500',
    '26,000',
    '38,000',
    '55,000',
    '1,15,000',
    'ctc',
    'skill premium',
    'increment',
    'merit increase',
    'pip',
  ],
};

export function extractCitedDocuments(
  text: string,
  role: UserRole,
  contextText = '',
  hasSqlResult = false
): { sources: KnowledgeDocument[]; isRestrictedRefusal: boolean } {
  const lower = text.toLowerCase();

  const isRestrictedRefusal =
    lower.includes("don't have access") ||
    lower.includes('do not have access') ||
    lower.includes('ask your plant manager') ||
    lower.includes('plant manager se pooch') ||
    lower.includes('plant manager से पूछ') ||
    lower.includes('access nahi hai') ||
    lower.includes('एक्सेस नहीं') ||
    lower.includes('அனுமதி இல்லை') ||
    lower.includes('பிளான்ட் மேனேஜர்');

  if (isRestrictedRefusal) {
    return { sources: [], isRestrictedRefusal: true };
  }

  const allowed = getAccessibleDocuments(role);
  const matched: KnowledgeDocument[] = [];

  for (const doc of allowed) {
    const codeMatch = lower.includes(doc.code.toLowerCase());
    const titleMatch = lower.includes(doc.title.toLowerCase());
    const shortMatch = lower.includes(doc.shortTitle.toLowerCase());
    const aliasMatch = doc.aliases.some((alias) => lower.includes(alias));
    if (codeMatch || titleMatch || shortMatch || aliasMatch) {
      matched.push(doc);
    }
  }

  // If this turn already executed an SQL query and didn't cite an SOP doc, skip SOP fallback inference
  if (hasSqlResult || lower.includes('live plant database') || lower.includes('sqlite')) {
    return { sources: matched, isRestrictedRefusal: false };
  }

  // Fallback topic inference so factual answers always carry a source tag even if phrased in Hindi/Tamil
  if (matched.length === 0 && lower.trim().length > 24) {
    const combined = `${lower} ${contextText.toLowerCase()}`;
    const scored = allowed
      .map((doc) => {
        const keywords = DOC_TOPIC_KEYWORDS[doc.id] ?? [];
        const score = keywords.reduce(
          (acc, kw) => (combined.includes(kw) ? acc + 1 : acc),
          0
        );
        return { doc, score };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    if (scored.length > 0) {
      const topScore = scored[0].score;
      for (const item of scored) {
        if (item.score >= Math.max(1, topScore - 1) && matched.length < 2) {
          matched.push(item.doc);
        }
      }
    }
  }

  return { sources: matched, isRestrictedRefusal: false };
}

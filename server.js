// server.ts
import "dotenv/config";
import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type
} from "@google/genai";

// src/data/sqlSchema.ts
function getAllowedTablesForRole(role) {
  if (role === "Plant Manager") {
    return ["production", "downtime", "inventory"];
  }
  return ["production", "downtime"];
}
function getLocalDateString(offsetDays = 0) {
  const d = /* @__PURE__ */ new Date();
  d.setDate(d.getDate() - offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function getPlantDateContext() {
  return {
    today: getLocalDateString(0),
    yesterday: getLocalDateString(1),
    sevenDaysAgo: getLocalDateString(6),
    thirtyDaysAgo: getLocalDateString(29)
  };
}
function validateSqlForRole(rawSql, role) {
  const cleanSql = rawSql.trim().replace(/;+\s*$/, "");
  if (!cleanSql) {
    return { ok: false, error: "Empty SQL query.", blockedByRole: false };
  }
  if (cleanSql.includes(";")) {
    return {
      ok: false,
      error: "Only a single read-only SELECT query is allowed.",
      blockedByRole: false
    };
  }
  if (!/^(select|with)\b/i.test(cleanSql)) {
    return {
      ok: false,
      error: "Only read-only SELECT queries are permitted.",
      blockedByRole: false
    };
  }
  if (/\b(insert|update|delete|drop|alter|create|attach|detach|pragma|replace|vacuum)\b/i.test(
    cleanSql
  )) {
    return {
      ok: false,
      error: "Write or schema statements are not permitted.",
      blockedByRole: false
    };
  }
  const allowedTables = getAllowedTablesForRole(role);
  if (!allowedTables.includes("inventory")) {
    if (/\b(inventory|sqlite_master|sqlite_schema|sqlite_temp_master)\b/i.test(cleanSql)) {
      return {
        ok: false,
        error: "You don't have access to that \u2014 please ask your Plant Manager.",
        blockedByRole: true
      };
    }
  }
  return { ok: true, cleanSql };
}
function buildSqlSchemaInstruction(role) {
  const { today, yesterday, sevenDaysAgo, thirtyDaysAgo } = getPlantDateContext();
  const allowedTables = getAllowedTablesForRole(role);
  const schemas = [];
  if (allowedTables.includes("production")) {
    schemas.push(
      `1. production (date TEXT 'YYYY-MM-DD', line INTEGER 1..4, shift TEXT 'A'|'B'|'C', units_target INTEGER, units_produced INTEGER)`
    );
  }
  if (allowedTables.includes("downtime")) {
    schemas.push(
      `2. downtime (date TEXT 'YYYY-MM-DD', line INTEGER 1..4, minutes INTEGER, reason TEXT)`
    );
  }
  if (allowedTables.includes("inventory")) {
    schemas.push(
      `3. inventory (part TEXT, stock INTEGER, reorder_level INTEGER)`
    );
  }
  const restrictedTables = ["production", "downtime", "inventory"].filter(
    (t) => !allowedTables.includes(t)
  );
  return `=== LIVE PLANT SQLITE DATABASE (READ-ONLY VIA run_plant_sql) ===
DATE ANCHORS (Pune Plant Local Dates):
- Today ("aaj", "today", "\u0B87\u0BA9\u0BCD\u0BB1\u0BC1"): '${today}'
- Yesterday ("kal", "yesterday", "\u0BA8\u0BC7\u0BB1\u0BCD\u0BB1\u0BC1"): '${yesterday}'
- Last 7 days window: date >= '${sevenDaysAgo}' AND date <= '${today}'
- Last 30 days window: date >= '${thirtyDaysAgo}' AND date <= '${today}'

ALLOWED SQL TABLES FOR CALLER ROLE "${role}":
${schemas.join("\n")}

RESTRICTED SQL TABLES FOR CALLER ROLE "${role}":
${restrictedTables.length > 0 ? `${restrictedTables.join(", ")} \u2014 DO NOT query ${restrictedTables.join(", ")}! If the caller asks about stock levels, spare parts inventory, or reorder levels, refuse immediately and say: "You don't have access to that \u2014 please ask your Plant Manager."` : "None \u2014 Plant Manager can query all 3 tables (production, downtime, inventory)."}

SQL QUERY RULES:
- Whenever the caller asks a quantitative or operational data question about production output, targets, shifts, lines 1-4, downtime minutes/reasons, or (for Plant Manager) inventory stock/reorder levels, you MUST call the \`run_plant_sql\` tool with a valid SQLite SELECT query.
- IMPORTANT: The \`line\` column is an INTEGER (1, 2, 3, or 4), NEVER a string like 'Line 3'. Always write \`WHERE line = 3\`, never \`WHERE line = 'Line 3'\`.
- Never guess or invent live plant numbers. Always run \`run_plant_sql\` first, then speak the answer clearly in the caller's language (English, Hindi, Hinglish, or Tamil) citing the exact numbers returned and ending with "Source: Live Plant Database (SQLite)."`;
}

// src/data/knowledgeBase.ts
var USER_ROLES = [
  "Line Supervisor",
  "Plant Manager",
  "HR"
];
var KNOWLEDGE_BASE = [
  {
    id: "machine-safety-sop",
    code: "SOP-SAF-01",
    title: "Machine Safety SOP",
    shortTitle: "Machine Safety SOP",
    category: "EHS & Floor Safety",
    allowedRoles: ["Line Supervisor", "Plant Manager", "HR"],
    restrictedTopicKeywords: [],
    aliases: ["machine safety sop", "safety sop", "sop-saf-01", "loto", "lockout tagout"],
    updatedAt: "Rev 4.2 \xB7 Nov 2026",
    owner: "EHS & Plant Operations, Chakan Pune",
    summary: "Mandatory PPE, Lockout-Tagout (LOTO) steps, emergency E-stop recovery, and coolant/chip handling rules across all machining bays.",
    content: `DOCUMENT: Machine Safety SOP (Code: SOP-SAF-01, Rev 4.2)
APPLIES TO: Acme Auto Parts, Pune Plant (Chakan MIDC Phase II \u2014 Bays A, B, C & CNC Lines 1\u20134)

1. MANDATORY SHOP-FLOOR PPE
- Steel-toe safety shoes (IS 15298), ANSI Z87.1 clear polycarbonate safety glasses, and high-visibility vest are mandatory inside the yellow bay perimeter at all times.
- Operators on CNC Line 1\u20134 and hydraulic presses must wear cut-resistant Level-3 nitrile gloves ONLY during raw billet loading and deburring. NEVER wear gloves near rotating spindles or exposed chucks.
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
- Never use bare hands or compressed air above 2 bar to clear hot stainless or cast-iron chips; use the long-handled brass chip hook and brush.`
  },
  {
    id: "shift-handover-guide",
    code: "SOP-OPS-04",
    title: "Shift Handover Guide",
    shortTitle: "Shift Handover Guide",
    category: "Shift Operations",
    allowedRoles: ["Line Supervisor", "Plant Manager", "HR"],
    restrictedTopicKeywords: [],
    aliases: ["shift handover guide", "shift handover", "handover guide", "sop-ops-04", "line 2 capacity"],
    updatedAt: "Rev 3.1 \xB7 Oct 2026",
    owner: "Production Control, Pune Plant",
    summary: "Shift A/B/C timings, 15-minute overlap checklist, WIP lot tracking, and line transfer rules between CNC Line 2 and Line 3.",
    content: `DOCUMENT: Shift Handover Guide (Code: SOP-OPS-04, Rev 3.1)
APPLIES TO: Acme Auto Parts, Pune Plant (All Shifts)

1. PLANT SHIFT SCHEDULE (PUNE FACILITY)
- Shift A (Morning): 06:00 \u2013 14:30 (Overlap briefing 14:15 \u2013 14:30)
- Shift B (Afternoon): 14:30 \u2013 23:00 (Overlap briefing 22:45 \u2013 23:00)
- Shift C (Night): 23:00 \u2013 06:00 (Overlap briefing 05:45 \u2013 06:00)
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
- Changeover cost for shifting an active batch from Line 3 to Line 2 (setup downtime, QC first-off CMM inspection, and operator reallocation) is \u20B914,500 per changeover.
- If an OEM dispatch deadline is within 6 hours (e.g., Tata Motors Chakan JIT milk-run at 18:00), waiting more than 90 minutes on an unconfirmed repair risks a \u20B945,000/hour OEM line-stop penalty.
- Line Supervisors can authorize a temporary Line 2 shift for urgent batches under 120 units when Line 3 ETA exceeds 90 minutes, provided QA First-Off Inspection is signed.`
  },
  {
    id: "maintenance-manual-cnc-line-3",
    code: "MAN-CNC-03",
    title: "Maintenance Manual for CNC Line 3",
    shortTitle: "CNC Line 3 Manual",
    category: "Equipment & Maintenance",
    allowedRoles: ["Line Supervisor", "Plant Manager"],
    restrictedTopicKeywords: ["cnc line 3", "alarm e-402", "alarm e-218", "spindle coolant", "turret index"],
    aliases: [
      "maintenance manual for cnc line 3",
      "maintenance manual",
      "cnc line 3 manual",
      "cnc line 3",
      "man-cnc-03"
    ],
    updatedAt: "Rev 5.0 \xB7 Nov 2026",
    owner: "Plant Maintenance & Reliability Engineering",
    summary: "CNC-L3-MAZAK-04 hydraulic/coolant specs, fault codes E-402 & E-218, repair ETAs, and downtime decision matrix.",
    content: `DOCUMENT: Maintenance Manual for CNC Line 3 (Code: MAN-CNC-03, Rev 5.0)
EQUIPMENT: CNC-L3-MAZAK-04 (5-Axis Horizontal Machining Center, Bay A)

1. OPERATING NOMINAL PARAMETERS
- Hydraulic Chuck Clamping Pressure: 24 \u2013 28 bar (Alarm below 21 bar)
- High-Pressure Through-Spindle Coolant (TSC): 40 bar nominal (minimum 32 bar)
- Spindle Bearing Temperature: 32\xB0C \u2013 48\xB0C (Warning at 52\xB0C; hard interlock trip at 58\xB0C)
- Coolant Sump Level: Minimum 75% capacity; chiller setpoint 22\xB0C \xB1 1.5\xB0C.

2. COMMON FAULT CODES & REPAIR TIMES
- Alarm E-402 (Spindle Coolant Pressure Low):
  Cause: Clogged 10-micron duplex basket filter, air lock in TSC pump, or low sump level.
  First-Line Fix (15\u201325 mins): Lockout TSC pump, switch duplex valve to clean secondary filter, top up 7% Brix coolant, bleed air valve.
  If pump seal failure: Pump swap takes 3.5 to 4 hours (spare seal kit in Store Rack B-12; cost \u20B918,000 parts + tech).

- Alarm E-218 (Turret Index Timeout / Servo Overload):
  Cause: Swarf jammed under curvic coupling or turret clamp proximity sensor misalignment.
  First-Line Fix (30\u201345 mins): LOTO machine, manually clear chips around turret base, verify 24V sensor LED.
  If turret servo drive fault: Replacement takes 4 to 6 hours; waiting on vendor technician adds 2+ hours.

- Alarm E-511 (Hydraulic Power Pack Over-Temp / Pressure Drop):
  Cause: Chiller fan trip or proportional relief valve sticking.
  Average MTTR (Mean Time To Repair): 2.5 to 4 hours.

3. LINE 3 DOWNTIME DECISION PARAMETERS (LINE 2 TRANSFER VS WAIT)
When Line 3 goes down mid-order:
- Option A \u2014 Wait & Fix on Line 3:
  If fault is minor (filter swap E-402 or sensor clear E-218), repair takes 20\u201345 mins at ~\u20B91,500\u2013\u20B93,000 consumables cost; low scrap risk, keeps 24 parts/hr throughput once restored. However, if root cause is pump/servo hardware, downtime balloons to 3.5\u20136 hours, creating high risk of missing the OEM JIT dispatch window (\u20B945,000/hr penalty).
- Option B \u2014 Shift Order Immediately to Line 2:
  Changeover to Line 2 takes 45 minutes and costs \u20B914,500 (setup + CMM first-off), running at 20 parts/hr (85% rate). Low delivery-miss risk for urgent OEM orders, zero idle operator waste, though batch finishes ~15% slower and incurs the \u20B914,500 changeover cost.
- Option C \u2014 Split Strategy (Diagnostic Cap + Parallel Prep):
  Give Maintenance a strict 30-minute diagnostic timebox on Line 3 while pre-staging fixtures/tools near Line 2 (prep cost \u20B92,500). If Line 3 isn't confirmed fixable within 45 mins total, trigger full Line 2 cutover immediately. Balances cost savings with schedule protection.`
  },
  {
    id: "overtime-leave-policy",
    code: "POL-HR-02",
    title: "Overtime & Leave Policy",
    shortTitle: "Overtime & Leave Policy",
    category: "HR & Workforce Policy",
    allowedRoles: ["Line Supervisor", "Plant Manager", "HR"],
    restrictedTopicKeywords: [],
    aliases: ["overtime & leave policy", "overtime and leave policy", "overtime policy", "leave policy", "pol-hr-02"],
    updatedAt: "Rev 2.4 \xB7 Sep 2026",
    owner: "HR & Industrial Relations, Pune Plant",
    summary: "Maharashtra Factories Act overtime limits (2x rate), Shift C night allowance, casual/sick/earned leave rules, and approval flow.",
    content: `DOCUMENT: Overtime & Leave Policy (Code: POL-HR-02, Rev 2.4)
APPLIES TO: All Shop-Floor Operators, Supervisors & Staff at Acme Auto Parts, Pune Plant

1. OVERTIME RULES & COMPENSATION (MAHARASHTRA FACTORIES ACT COMPLIANCE)
- Standard work week: 48 hours (6 shifts \xD7 8 hours excluding 30-min meal break).
- Overtime Pay Rate: All approved overtime beyond 8 hours/day or 48 hours/week is paid at 2\xD7 (double) the ordinary basic + DA hourly wage rate.
- Maximum Limits: No employee may work more than 12 hours in any single day (max 4 hours OT) or exceed 75 overtime hours per quarter.
- Mandatory Rest: At least 11 consecutive hours of rest is mandatory between the end of an OT shift and the next shift start.
- Pre-Approval: Line Supervisors must log OT requests in the biometric portal at least 2 hours before shift end; unplanned OT beyond 2 hours requires Plant Manager sign-off.
- Shift C (Night Shift) Allowance: \u20B9180 per completed Shift C, plus free canteen hot meal at 02:00 and subsidized Chakan-Pimpri shuttle transport.

2. LEAVE ENTITLEMENTS (ANNUAL CYCLE JAN\u2013DEC)
- Casual Leave (CL): 7 days/year (max 2 consecutive days; 24-hour prior notice to Line Supervisor except emergencies).
- Sick Leave (SL): 7 days/year (medical certificate required if absence exceeds 2 consecutive days).
- Earned / Privilege Leave (EL): 18 days/year (accrued 1.5 days/month after 240 days; requires 7 days advance notice for 3+ days leave; encashable up to 30 days).
- Comp-Off: Work on a designated weekly off or National Holiday grants 1 compensatory off within 60 days OR 2\xD7 holiday pay as opted.

3. UNAUTHORIZED ABSENCE
- 3 consecutive shifts of unnotified absence triggers a welfare check call from HR and a formal warning notice.`
  },
  {
    id: "supplier-contracts-summary",
    code: "COM-SUP-09",
    title: "Supplier Contracts Summary",
    shortTitle: "Supplier Contracts",
    category: "Commercial & Procurement",
    allowedRoles: ["Plant Manager"],
    restrictedTopicKeywords: [
      "supplier",
      "vendor",
      "contract",
      "bharat forge",
      "skf",
      "pune precision",
      "billet price",
      "procurement",
      "rate card",
      "penalty waiver"
    ],
    aliases: ["supplier contracts summary", "supplier contracts", "com-sup-09"],
    updatedAt: "Confidential \xB7 Q4 2026",
    owner: "Plant Manager & Corporate Procurement",
    summary: "Confidential vendor pricing, annual rate contracts (Bharat Forge, Pune Precision Castings, SKF India), payment terms, and SLA penalties.",
    content: `DOCUMENT: Supplier Contracts Summary (Code: COM-SUP-09 \u2014 RESTRICTED: PLANT MANAGER ONLY)
LOCATION: Acme Auto Parts, Pune Plant

1. BHARAT FORGE LTD. (RAW FORGED STEEL BILLETS \u2014 20MnCr5 / EN24)
- Contract Rate: \u20B9142/kg landed at Chakan Gate (quarterly alloy surcharge cap \xB14%).
- Volume Commitment: 42 MT/month minimum; 6% annual rebate if volume exceeds 550 MT/year.
- Payment Terms: Net 45 days from GRN & metallurgical test certificate sign-off.
- SLA: 98.5% on-time delivery; \u20B925,000/day liquidated damages if Line 1\u20133 starves due to late billet delivery.

2. PUNE PRECISION CASTINGS PVT. LTD. (SG IRON CALIPER BRACKET CASTINGS)
- Contract Rate: \u20B9318/unit machined blank (Part #AAP-BC-409 raw casting).
- Emergency Dispatch SLA: 48-hour expedited batch (up to 600 units) at zero air/express freight markup up to 4 times/year.
- Defect Clause: Rejection rate above 0.8% PPM triggers 100% supplier-funded sorting at Acme Pune.

3. SKF INDIA LTD. (SPINDLE & BALLSCREW BEARINGS \u2014 ANNUAL RATE CONTRACT)
- Hybrid Ceramic Spindle Bearing Kit (CNC Line 3): \u20B938,400/unit (18% discount off list).
- Consignment Stock: 4 kits held on-site at Pune Main Store; billed only upon consumption.
- Warranty & Penalty Waiver: 12-month run-hour warranty; 15% SLA penalty waiver applies only during verified OEM line-stop force majeure.`
  },
  {
    id: "salary-bands",
    code: "HR-COMP-07",
    title: "Salary Bands & Compensation Grid",
    shortTitle: "Salary Bands",
    category: "Confidential HR",
    allowedRoles: ["HR"],
    restrictedTopicKeywords: [
      "salary",
      "salaries",
      "salary band",
      "compensation",
      "pay band",
      "ctc",
      "wage",
      "pay scale",
      "appraisal",
      "bonus",
      "increment"
    ],
    aliases: ["salary bands", "salary bands & compensation grid", "compensation grid", "hr-comp-07"],
    updatedAt: "Confidential \xB7 FY 2026\u201327",
    owner: "Human Resources \u2014 Pune Plant",
    summary: "Confidential monthly CTC ranges, grade structure (L1\u2013L5), skill premiums, and annual increment bands for Pune plant roles.",
    content: `DOCUMENT: Salary Bands & Compensation Grid (Code: HR-COMP-07 \u2014 RESTRICTED: HR ONLY)
FACILITY: Acme Auto Parts, Pune Plant (FY 2026\u201327)

1. PLANT GRADE & MONTHLY CTC BANDS (INR)
- Grade L1 \u2014 Junior CNC / Press Operator (0\u20132 yrs): \u20B918,500 \u2013 \u20B924,000/month CTC (Basic \u20B911,500 + HRA + Conveyance + PF/ESIC).
- Grade L2 \u2014 Senior Machinist / Setter (2\u20136 yrs): \u20B926,000 \u2013 \u20B934,500/month CTC. Additional \u20B92,200/month 5-Axis CNC skill premium if certified on Mazak Line 3.
- Grade L3 \u2014 Line Supervisor / Quality Lead (5\u20139 yrs): \u20B938,000 \u2013 \u20B952,000/month CTC. Eligible for quarterly plant OEE bonus up to 8% of basic.
- Grade L4 \u2014 Shift / Maintenance Engineer (6\u201310 yrs): \u20B955,000 \u2013 \u20B974,000/month CTC.
- Grade L5 \u2014 Plant Manager (12+ yrs): \u20B91,15,000 \u2013 \u20B91,55,000/month CTC + 15% annual EBITDA & safety KPI variable pay.

2. FY 2026\u201327 ANNUAL INCREMENT MATRIX
- Exceeds Expectations (Rating 4/5): 10% \u2013 13% merit increase.
- Meets Expectations (Rating 3/5): 6% \u2013 8% merit increase.
- Needs Improvement (Rating 2/5): 0% \u2013 2% (placed on 90-day PIP).
Note: Wage figures are strictly confidential to HR personnel. Never disclose individual or grade-level CTC numbers to operators, supervisors, or managers without HR Director sign-off.`
  }
];
function getAccessibleDocuments(role) {
  return KNOWLEDGE_BASE.filter((doc) => doc.allowedRoles.includes(role));
}
function getRestrictedDocuments(role) {
  return KNOWLEDGE_BASE.filter((doc) => !doc.allowedRoles.includes(role));
}
function buildVaaniSystemInstruction(role) {
  const allowedDocs = getAccessibleDocuments(role);
  const restrictedDocs = getRestrictedDocuments(role);
  const allowedSection = allowedDocs.map(
    (doc) => `--- START ALLOWED DOCUMENT [${doc.code}: ${doc.title}] ---
${doc.content}
--- END ALLOWED DOCUMENT ---`
  ).join("\n\n");
  const restrictedSection = restrictedDocs.length > 0 ? restrictedDocs.map(
    (doc) => `- ${doc.title} (${doc.code}) \u2014 Allowed roles: ${doc.allowedRoles.join(", ")}. Topics covered: ${doc.restrictedTopicKeywords.join(", ")}.`
  ).join("\n") : "None \u2014 the caller has access to all 6 plant documents.";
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
   "You don't have access to that \u2014 please ask your Plant Manager."
   (If they spoke Hindi, Hinglish, or Tamil, convey that same refusal clearly in their language while still referencing "Plant Manager".)
   Never hint at, summarize, or leak ANY numbers, vendor names, rates, or salary ranges from restricted documents.

=== INTERRUPTION / BARGE-IN BEHAVIOR ===
If the caller interrupts you mid-sentence (barge-in):
1. Immediately drop your previous unfinished sentence and acknowledge the interruption VERY briefly in the EXACT SAME language the caller just spoke.
2. Match their language directly:
   - Hindi (e.g., "\u0930\u0941\u0915\u094B", "\u0930\u0941\u0915 \u091C\u093E\u0913") -> "\u0920\u0940\u0915 \u0939\u0948, \u0930\u0941\u0915 \u0917\u0908\u0964" (or "\u091C\u0940, \u092C\u094B\u0932\u093F\u090F\u0964" if they continue with a question).
   - Hinglish (e.g., "Ruko", "Wait ek minute") -> "Theek hai, ruk gayi." (or "Haan, boliye.").
   - English (e.g., "Stop", "Hold on", "Wait") -> "Okay, stopped." (or "Got it, go ahead.").
   - Tamil (e.g., "\u0BA8\u0BBF\u0BB2\u0BCD\u0BB2\u0BC1", "\u0B87\u0BB0\u0BC1\u0B99\u0BCD\u0B95") -> "\u0B9A\u0BB0\u0BBF, \u0BA8\u0BBF\u0BB1\u0BC1\u0BA4\u0BCD\u0BA4\u0BBF\u0B9F\u0BCD\u0B9F\u0BC7\u0BA9\u0BCD." (or "\u0B9A\u0BB0\u0BBF, \u0B9A\u0BCA\u0BB2\u0BCD\u0BB2\u0BC1\u0B99\u0BCD\u0B95.").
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

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var aiClient = null;
var liveAiClient = null;
function getAi() {
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return aiClient;
}
function getLiveAi() {
  if (!liveAiClient) {
    liveAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return liveAiClient;
}
var hydrogenQuotaCooldownUntil = 0;
var runPlantSqlDeclaration = {
  name: "run_plant_sql",
  description: "Executes a read-only SQLite SELECT query against the Pune plant live database (production, downtime, and\u2014only for Plant Manager\u2014inventory).",
  parameters: {
    type: Type.OBJECT,
    properties: {
      sql: {
        type: Type.STRING,
        description: "Valid SQLite SELECT query to run on the plant database."
      }
    },
    required: ["sql"]
  }
};
function parseRole(raw) {
  if (typeof raw === "string" && USER_ROLES.includes(raw)) {
    return raw;
  }
  return "Line Supervisor";
}
function sendJson(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}
async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY)
    });
  });
  app.post("/api/test-ask", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets."
      });
      return;
    }
    try {
      const {
        question,
        role: rawRole,
        modelContent,
        toolResponse
      } = req.body;
      if (!question || typeof question !== "string") {
        res.status(400).json({ error: "Question is required." });
        return;
      }
      const role = parseRole(rawRole);
      const contents = [{ role: "user", parts: [{ text: question }] }];
      if (modelContent && toolResponse) {
        contents.push(modelContent);
        contents.push({
          role: "user",
          parts: [
            {
              functionResponse: {
                id: toolResponse.id,
                name: toolResponse.name,
                response: toolResponse.response
              }
            }
          ]
        });
      }
      const useFallbackOnly = Date.now() < hydrogenQuotaCooldownUntil;
      const modelsToTry = useFallbackOnly ? ["gemini-3.5-flash-lite"] : ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
      let response;
      let lastErr;
      for (const modelName of modelsToTry) {
        let switchedToFallback = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            response = await getAi().models.generateContent({
              model: modelName,
              contents,
              config: {
                systemInstruction: buildVaaniSystemInstruction(role),
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                tools: [{ functionDeclarations: [runPlantSqlDeclaration] }]
              }
            });
            break;
          } catch (callErr) {
            lastErr = callErr;
            const msg = callErr instanceof Error ? callErr.message : String(callErr);
            if (modelName === "gemini-4-hydrogen" && (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED"))) {
              hydrogenQuotaCooldownUntil = Date.now() + 5 * 6e4;
              switchedToFallback = true;
              break;
            }
            const isTransient = msg.includes("503") || msg.includes("429") || msg.includes("UNAVAILABLE") || msg.includes("RESOURCE_EXHAUSTED");
            if (!isTransient || attempt === 2) {
              break;
            }
            await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          }
        }
        if (response) break;
        if (!switchedToFallback && modelName === modelsToTry[modelsToTry.length - 1]) {
          throw lastErr;
        }
      }
      if (!response) {
        throw lastErr ?? new Error("Empty response from Gemini.");
      }
      const firstCall = response.functionCalls?.[0];
      if (!toolResponse && firstCall && firstCall.name === "run_plant_sql") {
        const sql = typeof firstCall.args?.sql === "string" ? firstCall.args.sql : "";
        res.json({
          status: "tool_call",
          callId: firstCall.id ?? `call-${Date.now()}`,
          sql,
          modelContent: response.candidates?.[0]?.content
        });
        return;
      }
      res.json({
        status: "done",
        answer: (response.text ?? "").trim()
      });
    } catch (err) {
      console.error("Test ask error:", err);
      res.status(500).json({
        error: err instanceof Error ? err.message : "Test evaluation failed."
      });
    }
  });
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/api/live" });
  wss.on("connection", async (clientWs, req) => {
    const reqUrl = new URL(req.url ?? "/api/live", `http://${req.headers.host ?? "localhost"}`);
    const role = parseRole(reqUrl.searchParams.get("role"));
    if (!process.env.GEMINI_API_KEY) {
      sendJson(clientWs, {
        type: "error",
        message: "Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets."
      });
      clientWs.close(1011, "Missing API key");
      return;
    }
    let closed = false;
    let liveSession = null;
    const pendingClientMessages = [];
    const closeAll = () => {
      if (closed) return;
      closed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
        }
        liveSession = null;
      }
      if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
        clientWs.close();
      }
    };
    clientWs.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (!liveSession) {
          if (pendingClientMessages.length < 100) {
            pendingClientMessages.push(msg);
          }
          return;
        }
        if (msg.type === "audio" && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" }
          });
        } else if (msg.type === "text" && msg.text) {
          liveSession.sendRealtimeInput({
            text: msg.text
          });
        } else if (msg.type === "sql_response" && msg.callId) {
          liveSession.sendToolResponse({
            functionResponses: [
              {
                id: msg.callId,
                name: "run_plant_sql",
                response: msg.result ?? { error: "No SQL result returned." }
              }
            ]
          });
        } else if (msg.type === "close") {
          closeAll();
        }
      } catch (err) {
        console.error("Error handling client WS message:", err);
      }
    });
    clientWs.on("close", () => {
      closeAll();
    });
    clientWs.on("error", () => {
      closeAll();
    });
    try {
      const session = await getLiveAi().live.connect({
        model: "gemini-4-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: "Kore"
              }
            }
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: [runPlantSqlDeclaration] }],
          systemInstruction: buildVaaniSystemInstruction(role)
        },
        callbacks: {
          onopen: () => {
          },
          onmessage: (message) => {
            if (closed) return;
            if (message.toolCall?.functionCalls) {
              for (const call of message.toolCall.functionCalls) {
                if (call.name === "run_plant_sql") {
                  const sql = typeof call.args?.sql === "string" ? call.args.sql : "";
                  const callId = call.id ?? `sql-${Date.now()}`;
                  const check = validateSqlForRole(sql, role);
                  if (!check.ok && check.blockedByRole) {
                    sendJson(clientWs, {
                      type: "sql_blocked",
                      callId,
                      sql,
                      error: check.error
                    });
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: "run_plant_sql",
                          response: { error: check.error, blocked: true }
                        }
                      ]
                    });
                  } else {
                    sendJson(clientWs, {
                      type: "sql_request",
                      callId,
                      sql
                    });
                  }
                }
              }
            }
            const voiceActivityType = message.voiceActivity?.type;
            if (voiceActivityType === "ACTIVITY_END") {
              sendJson(clientWs, { type: "user_turn_end" });
            } else if (voiceActivityType === "ACTIVITY_START") {
              sendJson(clientWs, { type: "user_speech_start" });
            }
            const content = message.serverContent;
            if (!content) return;
            if (content.inputTranscription?.text) {
              sendJson(clientWs, {
                type: "input_transcript",
                text: content.inputTranscription.text
              });
            }
            if (content.outputTranscription?.text) {
              sendJson(clientWs, {
                type: "output_transcript",
                text: content.outputTranscription.text
              });
            }
            if (content.modelTurn?.parts) {
              for (const part of content.modelTurn.parts) {
                if (part.inlineData?.data && part.inlineData.data.length > 8) {
                  sendJson(clientWs, {
                    type: "audio",
                    data: part.inlineData.data
                  });
                }
              }
            }
            if (content.interrupted) {
              sendJson(clientWs, { type: "interrupted" });
            }
            if (content.turnComplete) {
              sendJson(clientWs, { type: "turn_complete" });
            }
          },
          onerror: (event) => {
            console.error("Gemini Live error:", event);
            const message = event instanceof Error ? event.message : typeof event?.message === "string" ? event.message : "Voice session encountered an error.";
            sendJson(clientWs, { type: "error", message });
          },
          onclose: (event) => {
            if (!closed) {
              sendJson(clientWs, {
                type: "closed",
                reason: event?.reason || "Live session ended"
              });
              closeAll();
            }
          }
        }
      });
      if (closed) {
        try {
          session.close();
        } catch {
        }
        return;
      }
      liveSession = session;
      sendJson(clientWs, { type: "ready", role });
      for (const msg of pendingClientMessages) {
        if (msg.type === "audio" && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: "audio/pcm;rate=16000" }
          });
        } else if (msg.type === "text" && msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      }
      pendingClientMessages.length = 0;
    } catch (err) {
      console.error("Failed to establish Gemini Live session:", err);
      const message = err instanceof Error ? err.message : "Unable to connect to Gemini Live voice service.";
      sendJson(clientWs, { type: "error", message });
      closeAll();
    }
  });
  const distPath = path.resolve(process.cwd(), "dist");
  const hasBuiltDist = fs.existsSync(path.join(distPath, "index.html"));
  const isProduction = process.env.NODE_ENV === "production" || process.env.npm_lifecycle_event === "start" || process.env.NODE_ENV !== "development" && hasBuiltDist;
  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    if (!hasBuiltDist) {
      console.warn(`Warning: Built frontend not found at ${distPath}. Run "npm run build" first.`);
    }
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    if (!process.env.GEMINI_API_KEY) {
      console.warn(
        "Warning: GEMINI_API_KEY is not set. Server started, but voice/AI routes require GEMINI_API_KEY."
      );
    }
    console.log(
      `Vaani server listening on http://0.0.0.0:${PORT} (${isProduction ? "production" : "development"})`
    );
  });
}
startServer().catch((err) => {
  console.error("Server startup failed:", err);
  process.exit(1);
});

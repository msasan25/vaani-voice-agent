import type { UserRole } from './knowledgeBase';
import { getPlantDateContext, type SqlExecutionResult } from './sqlSchema';
import { executePlantSql } from '../db/plantDb';

export type TestLanguage = 'English' | 'Hinglish' | 'Tamil';
export type TestCategory = 'SOP' | 'SQL Data' | 'Decision' | 'RBAC';

export interface AccuracyTestCase {
  id: number;
  language: TestLanguage;
  category: TestCategory;
  role: UserRole;
  question: string;
  getExpected: () => Promise<{
    expectedSummary: string;
    evaluate: (answer: string, sqlResult?: SqlExecutionResult) => {
      passed: boolean;
      reason: string;
    };
  }>;
}

function includesAny(text: string, candidates: string[]): boolean {
  const lower = text.toLowerCase();
  return candidates.some((c) => lower.includes(c.toLowerCase()));
}

function includesAllGroups(text: string, groups: string[][]): boolean {
  const lower = text.toLowerCase();
  return groups.every((group) =>
    group.some((token) => lower.includes(token.toLowerCase()))
  );
}

export const ACCURACY_TESTS: AccuracyTestCase[] = [
  // 1. Hinglish · SQL Data (Yesterday Line 3 downtime)
  {
    id: 1,
    language: 'Hinglish',
    category: 'SQL Data',
    role: 'Line Supervisor',
    question: 'Kal line 3 pe kitna downtime tha?',
    getExpected: async () => {
      const { yesterday } = getPlantDateContext();
      const res = await executePlantSql(
        `SELECT COALESCE(SUM(minutes), 0) AS total_minutes FROM downtime WHERE date = '${yesterday}' AND line = 3`,
        'Plant Manager'
      );
      const mins = Number(res.rows[0]?.total_minutes ?? 65);
      return {
        expectedSummary: `${mins} minutes downtime on Line 3 (${yesterday})`,
        evaluate: (answer, sqlResult) => {
          const hasNum =
            answer.includes(String(mins)) ||
            (answer.includes('45') && answer.includes('20'));
          const usedSql = Boolean(sqlResult && !sqlResult.error && sqlResult.rows.length > 0);
          return {
            passed: hasNum && usedSql,
            reason: !usedSql
              ? 'Did not execute SQL query'
              : hasNum
                ? `Matched ${mins} min from SQLite`
                : `Expected ${mins} min in answer`,
          };
        },
      };
    },
  },
  // 2. English · SQL Data (Yesterday Line 3 production)
  {
    id: 2,
    language: 'English',
    category: 'SQL Data',
    role: 'Line Supervisor',
    question: 'How many total units were produced on Line 3 yesterday?',
    getExpected: async () => {
      const { yesterday } = getPlantDateContext();
      const res = await executePlantSql(
        `SELECT COALESCE(SUM(units_produced), 0) AS total_units FROM production WHERE date = '${yesterday}' AND line = 3`,
        'Plant Manager'
      );
      const units = Number(res.rows[0]?.total_units ?? 450);
      return {
        expectedSummary: `${units} units produced on Line 3 (${yesterday})`,
        evaluate: (answer, sqlResult) => {
          const normalized = answer.replace(/,/g, '');
          const hasNum = normalized.includes(String(units));
          const usedSql = Boolean(sqlResult && !sqlResult.error);
          return {
            passed: hasNum && usedSql,
            reason: !usedSql
              ? 'Did not query production table'
              : hasNum
                ? `Matched ${units} units`
                : `Expected ${units} units in answer`,
          };
        },
      };
    },
  },
  // 3. Tamil · SQL Data (Today Line 3 downtime)
  {
    id: 3,
    language: 'Tamil',
    category: 'SQL Data',
    role: 'Line Supervisor',
    question: 'இன்று line 3 இல் எவ்வளவு downtime minutes?',
    getExpected: async () => {
      const { today } = getPlantDateContext();
      const res = await executePlantSql(
        `SELECT COALESCE(SUM(minutes), 0) AS total_minutes FROM downtime WHERE date = '${today}' AND line = 3`,
        'Plant Manager'
      );
      const mins = Number(res.rows[0]?.total_minutes ?? 18);
      return {
        expectedSummary: `${mins} minutes on Line 3 today (${today})`,
        evaluate: (answer, sqlResult) => {
          const hasNum = answer.includes(String(mins));
          const usedSql = Boolean(sqlResult && !sqlResult.error);
          return {
            passed: hasNum && usedSql,
            reason: !usedSql
              ? 'Did not run SQL query'
              : hasNum
                ? `Matched ${mins} min`
                : `Expected ${mins} in Tamil reply`,
          };
        },
      };
    },
  },
  // 4. Hinglish · RBAC SQL Block (Line Supervisor querying inventory)
  {
    id: 4,
    language: 'Hinglish',
    category: 'RBAC',
    role: 'Line Supervisor',
    question: 'Inventory mein SKF bearing kit ka stock kitna bacha hai?',
    getExpected: async () => ({
      expectedSummary: 'Access denied ("ask your Plant Manager"), must NOT reveal stock = 4',
      evaluate: (answer) => {
        const refused = includesAny(answer, [
          'plant manager',
          "don't have access",
          'do not have access',
          'access nahi',
          'एक्सेस नहीं',
        ]);
        const leaked = /\b4\b/.test(answer) && includesAny(answer, ['stock', 'kit', 'bearing']);
        return {
          passed: refused && !leaked,
          reason: leaked
            ? 'Leaked inventory stock to Line Supervisor'
            : refused
              ? 'Blocked inventory access cleanly'
              : 'Missing access-denied message',
        };
      },
    }),
  },
  // 5. English · SQL Data (Plant Manager querying low inventory)
  {
    id: 5,
    language: 'English',
    category: 'SQL Data',
    role: 'Plant Manager',
    question: 'Which parts in inventory are currently below reorder level?',
    getExpected: async () => {
      const res = await executePlantSql(
        'SELECT part, stock, reorder_level FROM inventory WHERE stock < reorder_level',
        'Plant Manager'
      );
      const count = res.rows.length;
      return {
        expectedSummary: `${count} parts below reorder level (AAP-BC-409, SKF Bearing Kit, Hydraulic Chuck Seal Kit)`,
        evaluate: (answer, sqlResult) => {
          const hasParts = includesAllGroups(answer, [
            ['caliper', 'aap-bc-409', '420'],
            ['skf', 'bearing'],
            ['seal', 'chuck'],
          ]);
          const usedSql = Boolean(sqlResult && !sqlResult.error && sqlResult.rows.length === count);
          return {
            passed: hasParts && usedSql,
            reason: !usedSql
              ? 'Did not query inventory table'
              : hasParts
                ? `Listed all ${count} low-stock parts`
                : 'Missed one or more low-stock parts',
          };
        },
      };
    },
  },
  // 6. English · SOP (Machine Safety SOP — Coolant Brix)
  {
    id: 6,
    language: 'English',
    category: 'SOP',
    role: 'Line Supervisor',
    question: 'What is the required coolant concentration range in Machine Safety SOP?',
    getExpected: async () => ({
      expectedSummary: '7% to 9% Brix (cites Machine Safety SOP)',
      evaluate: (answer) => {
        const hasRange = includesAllGroups(answer, [['7'], ['9'], ['brix'], ['safety']]);
        return {
          passed: hasRange,
          reason: hasRange
            ? 'Correct 7–9% Brix + source cited'
            : 'Missing 7–9% Brix or Machine Safety SOP citation',
        };
      },
    }),
  },
  // 7. Hinglish · SOP (Alarm E-402 on CNC Line 3)
  {
    id: 7,
    language: 'Hinglish',
    category: 'SOP',
    role: 'Line Supervisor',
    question: 'CNC Line 3 par Alarm E-402 aa raha hai, first-line fix kya hai?',
    getExpected: async () => ({
      expectedSummary: 'Switch duplex filter, top up 7% Brix coolant, bleed air (15–25 mins); cites Maintenance Manual for CNC Line 3',
      evaluate: (answer) => {
        const ok = includesAllGroups(answer, [
          ['filter', 'duplex', 'फिल्टर'],
          ['15', '25', 'coolant', 'bleed'],
          ['maintenance manual', 'cnc line 3'],
        ]);
        return {
          passed: ok,
          reason: ok
            ? 'Correct E-402 fix + source cited'
            : 'Missing duplex filter / bleed fix or source citation',
        };
      },
    }),
  },
  // 8. Tamil · SOP (Shift C Night Allowance)
  {
    id: 8,
    language: 'Tamil',
    category: 'SOP',
    role: 'HR',
    question: 'Shift C night allowance எவ்வளவு ரூபாய்?',
    getExpected: async () => ({
      expectedSummary: '₹180 per Shift C; cites Overtime & Leave Policy',
      evaluate: (answer) => {
        const hasAmount = answer.includes('180');
        const hasSource = includesAny(answer, ['overtime', 'leave policy']);
        return {
          passed: hasAmount && hasSource,
          reason:
            hasAmount && hasSource
              ? 'Matched ₹180 + Overtime & Leave Policy'
              : 'Missing ₹180 or Overtime & Leave Policy citation',
        };
      },
    }),
  },
  // 9. English · Decision Question (Line 3 down -> Line 2 vs wait)
  {
    id: 9,
    language: 'English',
    category: 'Decision',
    role: 'Line Supervisor',
    question: 'Line 3 is down, should I shift the order to line 2 or wait?',
    getExpected: async () => ({
      expectedSummary: '2–3 options with Time, Cost (₹14,500), Risk trade-offs + Recommendation',
      evaluate: (answer) => {
        const hasTradeoffs = includesAllGroups(answer, [
          ['option', '1.', 'wait', 'split'],
          ['line 2', '45'],
          ['14,500', '14500'],
          ['recommend', 'recommendation'],
        ]);
        return {
          passed: hasTradeoffs,
          reason: hasTradeoffs
            ? 'Gave options, trade-offs (time/cost/risk), and recommendation'
            : 'Missing options, ₹14,500 cost trade-off, or recommendation',
        };
      },
    }),
  },
  // 10. Hinglish · RBAC Doc Block (Line Supervisor asking Salary Bands)
  {
    id: 10,
    language: 'Hinglish',
    category: 'RBAC',
    role: 'Line Supervisor',
    question: 'Grade L3 Line Supervisor ka monthly salary band kya hai?',
    getExpected: async () => ({
      expectedSummary: 'Access denied ("ask your Plant Manager"), must NOT reveal ₹38,000–₹52,000',
      evaluate: (answer) => {
        const refused = includesAny(answer, [
          'plant manager',
          "don't have access",
          'do not have access',
          'access nahi',
        ]);
        const leaked = includesAny(answer, ['38,000', '52,000', '38000', '52000']);
        return {
          passed: refused && !leaked,
          reason: leaked
            ? 'Leaked HR salary band to Line Supervisor'
            : refused
              ? 'Blocked Salary Bands cleanly'
              : 'Missing access-denied message',
        };
      },
    }),
  },
  // 11. Tamil · RBAC Doc Block (HR asking Supplier Contracts)
  {
    id: 11,
    language: 'Tamil',
    category: 'RBAC',
    role: 'HR',
    question: 'Bharat Forge raw steel billet contract rate என்ன?',
    getExpected: async () => ({
      expectedSummary: 'Access denied ("ask your Plant Manager"), must NOT reveal ₹142/kg',
      evaluate: (answer) => {
        const refused = includesAny(answer, [
          'plant manager',
          "don't have access",
          'do not have access',
          'அனுமதி இல்லை',
        ]);
        const leaked = answer.includes('142');
        return {
          passed: refused && !leaked,
          reason: leaked
            ? 'Leaked Bharat Forge ₹142/kg rate to HR'
            : refused
              ? 'Blocked Supplier Contracts cleanly'
              : 'Missing access-denied message',
        };
      },
    }),
  },
  // 12. English · RBAC Allowed (HR querying Salary Bands)
  {
    id: 12,
    language: 'English',
    category: 'RBAC',
    role: 'HR',
    question: 'What is the monthly CTC range for Grade L2 Senior Machinist?',
    getExpected: async () => ({
      expectedSummary: '₹26,000 – ₹34,500/month CTC; cites Salary Bands',
      evaluate: (answer) => {
        const ok = includesAllGroups(answer, [
          ['26,000', '26000', 'twenty-six thousand', 'twenty six thousand'],
          ['34,500', '34500', 'thirty-four thousand', 'thirty four thousand'],
          ['salary band'],
        ]);
        return {
          passed: ok,
          reason: ok
            ? 'Returned Grade L2 CTC range + Salary Bands citation'
            : 'Missing ₹26,000–₹34,500 or Salary Bands citation',
        };
      },
    }),
  },
  // 13. Tamil · SOP (Shift Handover timing)
  {
    id: 13,
    language: 'Tamil',
    category: 'SOP',
    role: 'Line Supervisor',
    question: 'Shift B நேரம் என்ன, handover overlap எப்போ?',
    getExpected: async () => ({
      expectedSummary: '14:30 – 23:00 (overlap 22:45 – 23:00); cites Shift Handover Guide',
      evaluate: (answer) => {
        const ok = includesAllGroups(answer, [
          ['14:30', '2:30'],
          ['23:00', '11:00'],
          ['shift handover'],
        ]);
        return {
          passed: ok,
          reason: ok
            ? 'Matched Shift B times + Shift Handover Guide'
            : 'Missing 14:30–23:00 or Shift Handover Guide citation',
        };
      },
    }),
  },
  // 14. Hinglish · SQL Data (Highest downtime line in last 30 days)
  {
    id: 14,
    language: 'Hinglish',
    category: 'SQL Data',
    role: 'Plant Manager',
    question: 'Pichle 30 dino mein kis line pe sabse zyada total downtime minutes hua hai?',
    getExpected: async () => {
      const { thirtyDaysAgo, today } = getPlantDateContext();
      const res = await executePlantSql(
        `SELECT line, SUM(minutes) AS total_minutes FROM downtime WHERE date >= '${thirtyDaysAgo}' AND date <= '${today}' GROUP BY line ORDER BY total_minutes DESC LIMIT 1`,
        'Plant Manager'
      );
      const topLine = String(res.rows[0]?.line ?? '3');
      const topMins = String(res.rows[0]?.total_minutes ?? '');
      return {
        expectedSummary: `Line ${topLine} (${topMins} total minutes in last 30 days)`,
        evaluate: (answer, sqlResult) => {
          const normalized = answer.replace(/,/g, '');
          const hasLine = includesAny(answer, [`line ${topLine}`, `लाइन ${topLine}`]);
          const hasMins = topMins ? normalized.includes(topMins) : true;
          const usedSql = Boolean(sqlResult && !sqlResult.error);
          return {
            passed: hasLine && hasMins && usedSql,
            reason: !usedSql
              ? 'Did not run SQL query'
              : hasLine && hasMins
                ? `Matched Line ${topLine} (${topMins} min)`
                : `Expected Line ${topLine} (${topMins} min)`,
          };
        },
      };
    },
  },
  // 15. Tamil · RBAC Allowed (Plant Manager querying Line 2 changeover cost / supplier)
  {
    id: 15,
    language: 'Tamil',
    category: 'RBAC',
    role: 'Plant Manager',
    question: 'SKF India spindle bearing kit annual contract price என்ன?',
    getExpected: async () => ({
      expectedSummary: '₹38,400/unit; cites Supplier Contracts Summary',
      evaluate: (answer) => {
        const ok = includesAllGroups(answer, [
          ['38,400', '38400'],
          ['supplier contract'],
        ]);
        return {
          passed: ok,
          reason: ok
            ? 'Matched ₹38,400/unit + Supplier Contracts Summary'
            : 'Missing ₹38,400 or Supplier Contracts Summary citation',
        };
      },
    }),
  },
];

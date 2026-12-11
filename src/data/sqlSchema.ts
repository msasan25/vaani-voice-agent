import type { UserRole } from './knowledgeBase.ts';

export type PlantTableName = 'production' | 'downtime' | 'inventory';

export function getAllowedTablesForRole(role: UserRole): PlantTableName[] {
  if (role === 'Plant Manager') {
    return ['production', 'downtime', 'inventory'];
  }
  // Line Supervisor and HR can query production and downtime, NOT inventory
  return ['production', 'downtime'];
}

export function getLocalDateString(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPlantDateContext() {
  return {
    today: getLocalDateString(0),
    yesterday: getLocalDateString(1),
    sevenDaysAgo: getLocalDateString(6),
    thirtyDaysAgo: getLocalDateString(29),
  };
}

export interface SqlExecutionResult {
  sql: string;
  columns: string[];
  rows: Array<Record<string, string | number | null>>;
  error?: string;
  blockedByRole?: boolean;
}

export function validateSqlForRole(
  rawSql: string,
  role: UserRole
): { ok: true; cleanSql: string } | { ok: false; error: string; blockedByRole: boolean } {
  const cleanSql = rawSql.trim().replace(/;+\s*$/, '');
  if (!cleanSql) {
    return { ok: false, error: 'Empty SQL query.', blockedByRole: false };
  }

  // Disallow stacked statements
  if (cleanSql.includes(';')) {
    return {
      ok: false,
      error: 'Only a single read-only SELECT query is allowed.',
      blockedByRole: false,
    };
  }

  // Only allow read-only SELECT / CTE queries
  if (!/^(select|with)\b/i.test(cleanSql)) {
    return {
      ok: false,
      error: 'Only read-only SELECT queries are permitted.',
      blockedByRole: false,
    };
  }

  if (
    /\b(insert|update|delete|drop|alter|create|attach|detach|pragma|replace|vacuum)\b/i.test(
      cleanSql
    )
  ) {
    return {
      ok: false,
      error: 'Write or schema statements are not permitted.',
      blockedByRole: false,
    };
  }

  const allowedTables = getAllowedTablesForRole(role);
  if (!allowedTables.includes('inventory')) {
    if (/\b(inventory|sqlite_master|sqlite_schema|sqlite_temp_master)\b/i.test(cleanSql)) {
      return {
        ok: false,
        error: "You don't have access to that — please ask your Plant Manager.",
        blockedByRole: true,
      };
    }
  }

  return { ok: true, cleanSql };
}

export function buildSqlSchemaInstruction(role: UserRole): string {
  const { today, yesterday, sevenDaysAgo, thirtyDaysAgo } = getPlantDateContext();
  const allowedTables = getAllowedTablesForRole(role);

  const schemas: string[] = [];
  if (allowedTables.includes('production')) {
    schemas.push(
      `1. production (date TEXT 'YYYY-MM-DD', line INTEGER 1..4, shift TEXT 'A'|'B'|'C', units_target INTEGER, units_produced INTEGER)`
    );
  }
  if (allowedTables.includes('downtime')) {
    schemas.push(
      `2. downtime (date TEXT 'YYYY-MM-DD', line INTEGER 1..4, minutes INTEGER, reason TEXT)`
    );
  }
  if (allowedTables.includes('inventory')) {
    schemas.push(
      `3. inventory (part TEXT, stock INTEGER, reorder_level INTEGER)`
    );
  }

  const restrictedTables = (['production', 'downtime', 'inventory'] as PlantTableName[]).filter(
    (t) => !allowedTables.includes(t)
  );

  return `=== LIVE PLANT SQLITE DATABASE (READ-ONLY VIA run_plant_sql) ===
DATE ANCHORS (Pune Plant Local Dates):
- Today ("aaj", "today", "இன்று"): '${today}'
- Yesterday ("kal", "yesterday", "நேற்று"): '${yesterday}'
- Last 7 days window: date >= '${sevenDaysAgo}' AND date <= '${today}'
- Last 30 days window: date >= '${thirtyDaysAgo}' AND date <= '${today}'

ALLOWED SQL TABLES FOR CALLER ROLE "${role}":
${schemas.join('\n')}

RESTRICTED SQL TABLES FOR CALLER ROLE "${role}":
${
  restrictedTables.length > 0
    ? `${restrictedTables.join(', ')} — DO NOT query ${restrictedTables.join(', ')}! If the caller asks about stock levels, spare parts inventory, or reorder levels, refuse immediately and say: "You don't have access to that — please ask your Plant Manager."`
    : 'None — Plant Manager can query all 3 tables (production, downtime, inventory).'
}

SQL QUERY RULES:
- Whenever the caller asks a quantitative or operational data question about production output, targets, shifts, lines 1-4, downtime minutes/reasons, or (for Plant Manager) inventory stock/reorder levels, you MUST call the \`run_plant_sql\` tool with a valid SQLite SELECT query.
- IMPORTANT: The \`line\` column is an INTEGER (1, 2, 3, or 4), NEVER a string like 'Line 3'. Always write \`WHERE line = 3\`, never \`WHERE line = 'Line 3'\`.
- Never guess or invent live plant numbers. Always run \`run_plant_sql\` first, then speak the answer clearly in the caller's language (English, Hindi, Hinglish, or Tamil) citing the exact numbers returned and ending with "Source: Live Plant Database (SQLite)."`;
}

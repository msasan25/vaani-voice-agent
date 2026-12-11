import initSqlJs, { type Database } from 'sql.js';
import type { UserRole } from '../data/knowledgeBase';
import {
  getLocalDateString,
  validateSqlForRole,
  type SqlExecutionResult,
} from '../data/sqlSchema';

let dbPromise: Promise<Database> | null = null;

function deterministicNoise(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

const DOWNTIME_REASONS = [
  'Spindle Coolant Pressure E-402',
  'Turret Index Timeout E-218',
  'Tool Insert Changeover',
  'Hydraulic Chuck Calibration',
  'Raw Billet Conveyor Jam',
  'QA First-Off CMM Wait',
  'Scheduled Preventive Check',
];

function seedDatabase(db: Database) {
  db.run(`
    CREATE TABLE production (
      date TEXT NOT NULL,
      line INTEGER NOT NULL,
      shift TEXT NOT NULL,
      units_target INTEGER NOT NULL,
      units_produced INTEGER NOT NULL
    );
    CREATE TABLE downtime (
      date TEXT NOT NULL,
      line INTEGER NOT NULL,
      minutes INTEGER NOT NULL,
      reason TEXT NOT NULL
    );
    CREATE TABLE inventory (
      part TEXT NOT NULL,
      stock INTEGER NOT NULL,
      reorder_level INTEGER NOT NULL
    );
  `);

  const lineTargets: Record<number, number> = {
    1: 150,
    2: 135,
    3: 185,
    4: 120,
  };
  const shifts = ['A', 'B', 'C'] as const;

  const prodStmt = db.prepare(
    'INSERT INTO production (date, line, shift, units_target, units_produced) VALUES (?, ?, ?, ?, ?)'
  );
  const downStmt = db.prepare(
    'INSERT INTO downtime (date, line, minutes, reason) VALUES (?, ?, ?, ?)'
  );

  // 30 days of realistic deterministic plant data (offset 29 -> 0)
  for (let offset = 29; offset >= 0; offset--) {
    const dateStr = getLocalDateString(offset);

    for (let line = 1; line <= 4; line++) {
      // Production for all 3 shifts
      for (let sIdx = 0; sIdx < shifts.length; sIdx++) {
        const shift = shifts[sIdx];
        const baseTarget = lineTargets[line] - (shift === 'C' ? 15 : 0);
        const variance = deterministicNoise(offset * 31 + line * 7 + sIdx * 13);

        let produced = Math.round(baseTarget * (0.88 + variance * 0.14));

        // Explicit memorable values for yesterday (offset 1) and today (offset 0)
        if (offset === 1 && line === 3) {
          produced = shift === 'A' ? 162 : shift === 'B' ? 148 : 140;
        } else if (offset === 0 && line === 3) {
          produced = shift === 'A' ? 178 : shift === 'B' ? 172 : 155;
        }

        prodStmt.run([dateStr, line, shift, baseTarget, produced]);
      }

      // Downtime records across lines 1-4
      if (offset === 1 && line === 3) {
        // Yesterday on Line 3: total 65 minutes (45 + 20)
        downStmt.run([dateStr, 3, 45, 'Spindle Coolant Pressure E-402']);
        downStmt.run([dateStr, 3, 20, 'Tool Insert Changeover']);
      } else if (offset === 1 && line === 2) {
        downStmt.run([dateStr, 2, 25, 'QA First-Off CMM Wait']);
      } else if (offset === 1 && line === 1) {
        downStmt.run([dateStr, 1, 15, 'Scheduled Preventive Check']);
      } else if (offset === 1 && line === 4) {
        downStmt.run([dateStr, 4, 30, 'Raw Billet Conveyor Jam']);
      } else if (offset === 0 && line === 3) {
        downStmt.run([dateStr, 3, 18, 'Tool Insert Changeover']);
      } else if (offset === 0 && line === 2) {
        downStmt.run([dateStr, 2, 12, 'Scheduled Preventive Check']);
      } else {
        const n = deterministicNoise(offset * 17 + line * 19);
        if (n > 0.35) {
          const mins = Math.round(10 + n * 55);
          const reason =
            DOWNTIME_REASONS[
              Math.floor(deterministicNoise(offset * 11 + line * 23) * DOWNTIME_REASONS.length)
            ];
          downStmt.run([dateStr, line, mins, reason]);
        }
      }
    }
  }

  prodStmt.free();
  downStmt.free();

  // Inventory table (realistic Pune plant parts)
  const inventoryRows: Array<[string, number, number]> = [
    ['Brake Caliper Bracket Blank (AAP-BC-409)', 420, 500],
    ['20MnCr5 Forged Steel Billet', 1850, 1200],
    ['SKF Hybrid Spindle Bearing Kit', 4, 6],
    ['CNMG 120408 Carbide Inserts', 140, 100],
    ['7% Brix Water-Soluble Coolant (Liters)', 680, 400],
    ['Hydraulic Chuck Seal Kit (Mazak L3)', 2, 5],
    ['SG Iron Axle Hub Casting', 960, 800],
    ['10-Micron Duplex Filter Cartridge', 18, 15],
  ];

  const invStmt = db.prepare(
    'INSERT INTO inventory (part, stock, reorder_level) VALUES (?, ?, ?)'
  );
  for (const row of inventoryRows) {
    invStmt.run(row);
  }
  invStmt.free();
}

export async function getPlantDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = initSqlJs({
      locateFile: () => '/sql-wasm.wasm',
    }).then((SQL) => {
      const db = new SQL.Database();
      seedDatabase(db);
      return db;
    });
  }
  return dbPromise;
}

export async function executePlantSql(
  rawSql: string,
  role: UserRole
): Promise<SqlExecutionResult> {
  const validation = validateSqlForRole(rawSql, role);
  if (!validation.ok) {
    return {
      sql: rawSql,
      columns: [],
      rows: [],
      error: validation.error,
      blockedByRole: validation.blockedByRole,
    };
  }

  try {
    const db = await getPlantDb();
    const results = db.exec(validation.cleanSql);
    if (results.length === 0) {
      return {
        sql: validation.cleanSql,
        columns: [],
        rows: [],
      };
    }

    const first = results[0];
    const columns = first.columns;
    const rows = first.values.slice(0, 50).map((vals) => {
      const record: Record<string, string | number | null> = {};
      columns.forEach((col, idx) => {
        const v = vals[idx];
        record[col] =
          v === null || v === undefined
            ? null
            : typeof v === 'number' || typeof v === 'string'
              ? v
              : String(v);
      });
      return record;
    });

    return {
      sql: validation.cleanSql,
      columns,
      rows,
    };
  } catch (err) {
    return {
      sql: validation.cleanSql,
      columns: [],
      rows: [],
      error: err instanceof Error ? err.message : 'SQL execution failed.',
    };
  }
}

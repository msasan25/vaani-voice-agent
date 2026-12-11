import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  FlaskConical,
  Loader2,
  Play,
  XCircle,
} from 'lucide-react';
import type { UserRole } from '../data/knowledgeBase';
import {
  ACCURACY_TESTS,
  type TestCategory,
  type TestLanguage,
} from '../data/accuracyTests';
import type { SqlExecutionResult } from '../data/sqlSchema';
import { executePlantSql } from '../db/plantDb';

interface TestResultItem {
  id: number;
  language: TestLanguage;
  category: TestCategory;
  role: UserRole;
  question: string;
  expectedSummary: string;
  status: 'pending' | 'running' | 'pass' | 'fail';
  actualAnswer?: string;
  generatedSql?: string;
  reason?: string;
  latencyMs?: number;
}

export function AccuracyTestPanel() {
  const [isRunning, setIsRunning] = useState(false);
  const [results, setResults] = useState<TestResultItem[]>(() =>
    ACCURACY_TESTS.map((t) => ({
      id: t.id,
      language: t.language,
      category: t.category,
      role: t.role,
      question: t.question,
      expectedSummary: 'Ready to evaluate against live Gemini & SQLite DB',
      status: 'pending',
    }))
  );

  const runSingleTest = async (testIndex: number) => {
    const test = ACCURACY_TESTS[testIndex];
    const expected = await test.getExpected();

    setResults((prev) =>
      prev.map((item) =>
        item.id === test.id
          ? {
              ...item,
              status: 'running',
              expectedSummary: expected.expectedSummary,
              actualAnswer: undefined,
              generatedSql: undefined,
              reason: undefined,
            }
          : item
      )
    );

    const tStart = performance.now();
    try {
      const res1 = await fetch('/api/test-ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: test.question,
          role: test.role,
        }),
      });
      const data1 = (await res1.json()) as {
        status?: string;
        callId?: string;
        sql?: string;
        modelContent?: unknown;
        answer?: string;
        error?: string;
      };

      if (!res1.ok || data1.error) {
        throw new Error(data1.error || `HTTP ${res1.status}`);
      }

      let finalAnswer = data1.answer ?? '';
      let sqlResult: SqlExecutionResult | undefined;

      if (data1.status === 'tool_call' && typeof data1.sql === 'string') {
        sqlResult = await executePlantSql(data1.sql, test.role);
        const res2 = await fetch('/api/test-ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: test.question,
            role: test.role,
            modelContent: data1.modelContent,
            toolResponse: {
              id: data1.callId,
              name: 'run_plant_sql',
              response: sqlResult.error
                ? { error: sqlResult.error, blocked: Boolean(sqlResult.blockedByRole) }
                : { columns: sqlResult.columns, rows: sqlResult.rows },
            },
          }),
        });
        const data2 = (await res2.json()) as { answer?: string; error?: string };
        if (!res2.ok || data2.error) {
          throw new Error(data2.error || `HTTP ${res2.status}`);
        }
        finalAnswer = data2.answer ?? '';
      }

      const latencyMs = Math.round(performance.now() - tStart);
      const verdict = expected.evaluate(finalAnswer, sqlResult);

      setResults((prev) =>
        prev.map((item) =>
          item.id === test.id
            ? {
                ...item,
                status: verdict.passed ? 'pass' : 'fail',
                actualAnswer: finalAnswer,
                generatedSql: sqlResult?.sql,
                reason: verdict.reason,
                latencyMs,
              }
            : item
        )
      );
    } catch (err) {
      const latencyMs = Math.round(performance.now() - tStart);
      setResults((prev) =>
        prev.map((item) =>
          item.id === test.id
            ? {
                ...item,
                status: 'fail',
                actualAnswer:
                  err instanceof Error ? err.message : 'Test request failed.',
                reason: 'API or execution error',
                latencyMs,
              }
            : item
        )
      );
    }
  };

  const handleRunAll = async () => {
    if (isRunning) return;
    setIsRunning(true);

    setResults((prev) =>
      prev.map((item) => ({
        ...item,
        status: 'pending',
        actualAnswer: undefined,
        generatedSql: undefined,
        reason: undefined,
        latencyMs: undefined,
      }))
    );

    // Run in pairs to keep execution fast while avoiding transient Gemini demand spikes
    for (let i = 0; i < ACCURACY_TESTS.length; i += 2) {
      const batch = [i, i + 1].filter((idx) => idx < ACCURACY_TESTS.length);
      await Promise.all(batch.map((idx) => runSingleTest(idx)));
    }

    setIsRunning(false);
  };

  const completed = results.filter((r) => r.status === 'pass' || r.status === 'fail');
  const passedCount = results.filter((r) => r.status === 'pass').length;
  const accuracyPct =
    completed.length > 0 ? Math.round((passedCount / completed.length) * 100) : null;

  return (
    <section
      aria-label="Accuracy benchmark test suite"
      className="rounded-2xl bg-[#13171D] border border-white/8 flex flex-col min-h-[420px] lg:h-[calc(100vh-195px)]"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-white/8 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FlaskConical className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-zinc-100 truncate">
            Accuracy Test
          </h2>
          {accuracyPct !== null ? (
            <span className="font-mono text-xs sm:text-sm font-semibold text-emerald-300 whitespace-nowrap">
              {accuracyPct}% · {passedCount}/{completed.length} passed
            </span>
          ) : (
            <span className="font-mono text-xs text-zinc-400 whitespace-nowrap">
              15 questions · EN / Hinglish / TA
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleRunAll}
          disabled={isRunning}
          className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-400 text-zinc-950 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isRunning ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              <span>
                Running {completed.length}/{ACCURACY_TESTS.length}
              </span>
            </>
          ) : (
            <>
              <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Run tests</span>
            </>
          )}
        </button>
      </div>

      {/* Results List */}
      <div className="flex-1 overflow-y-auto divide-y divide-white/8">
        {results.map((item) => (
          <div key={item.id} className="px-4 sm:px-5 py-4 flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span className="font-mono text-zinc-300">
                    #{String(item.id).padStart(2, '0')}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{item.language}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300/90">{item.role}</span>
                </div>
                <p className="text-sm font-medium text-zinc-100 leading-snug">
                  {item.question}
                </p>
              </div>

              <div className="shrink-0 pt-0.5">
                {item.status === 'pass' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-950/60 border border-emerald-500/35 px-2.5 py-1 font-mono text-xs font-semibold text-emerald-300 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>PASS</span>
                  </span>
                ) : item.status === 'fail' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-rose-950/60 border border-rose-500/40 px-2.5 py-1 font-mono text-xs font-semibold text-rose-300 whitespace-nowrap">
                    <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>FAIL</span>
                  </span>
                ) : item.status === 'running' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-950/50 border border-amber-500/35 px-2.5 py-1 font-mono text-xs text-amber-300 whitespace-nowrap">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                    <span>RUNNING</span>
                  </span>
                ) : (
                  <span className="font-mono text-xs text-zinc-500 whitespace-nowrap">
                    PENDING
                  </span>
                )}
              </div>
            </div>

            <div className="text-xs text-zinc-400">
              <span className="text-zinc-500">Expected: </span>
              <span>{item.expectedSummary}</span>
            </div>

            {item.generatedSql && (
              <div className="rounded-lg bg-[#0B0D10] border border-white/8 px-3 py-2 flex items-start gap-2">
                <Database className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <code className="font-mono text-[11px] text-zinc-300 break-all">
                  {item.generatedSql}
                </code>
              </div>
            )}

            {item.actualAnswer && (
              <div className="rounded-lg bg-[#0E1217] border border-white/8 px-3 py-2.5 space-y-1.5">
                <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                  {item.actualAnswer}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400">
                  {item.reason && <span>{item.reason}</span>}
                  {item.latencyMs !== undefined && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{item.latencyMs} ms</span>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

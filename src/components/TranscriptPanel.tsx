import { useEffect, useRef } from 'react';
import {
  Database,
  FileText,
  Hand,
  Lock,
  MessageSquare,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import type { KnowledgeDocument } from '../data/knowledgeBase';
import type { TranscriptEntry } from '../hooks/useVaaniLive';

interface TranscriptPanelProps {
  entries: TranscriptEntry[];
  avgTtfaMs: number | null;
  answerCount: number;
  onClear: () => void;
  onSelectSourceDoc: (doc: KnowledgeDocument) => void;
}

export function TranscriptPanel({
  entries,
  avgTtfaMs,
  answerCount,
  onClear,
  onSelectSourceDoc,
}: TranscriptPanelProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [entries]);

  return (
    <section
      aria-label="Live conversation transcript"
      className="rounded-2xl bg-[#13171D] border border-white/8 flex flex-col min-h-[420px] lg:h-[calc(100vh-195px)]"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-white/8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <MessageSquare className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-zinc-100 truncate">
            Live Transcript
          </h2>
          {avgTtfaMs !== null ? (
            <span className="text-xs text-zinc-400 font-mono whitespace-nowrap">
              avg {avgTtfaMs} ms · {answerCount}{' '}
              {answerCount === 1 ? 'answer' : 'answers'}
            </span>
          ) : (
            <span className="text-xs text-zinc-500 font-mono whitespace-nowrap">
              {entries.filter((e) => e.speaker !== 'notice').length} turns
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onClear}
          disabled={entries.length === 0}
          className="min-h-[44px] px-3 rounded-lg text-xs font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/5 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Clear</span>
        </button>
      </div>

      {/* Scrollable Feed */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4">
        {entries.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-10 px-4 gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#1A2028] border border-white/8 flex items-center justify-center text-amber-400">
              <MessageSquare className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1 max-w-sm">
              <p className="font-display text-base font-semibold text-zinc-200">
                Ready for shop-floor questions
              </p>
              <p className="text-sm text-zinc-400 leading-relaxed">
                Tap the mic button and speak in English, Hindi, Hinglish, or Tamil.
                Every answer cites its source document and reports first-audio latency.
              </p>
            </div>
          </div>
        ) : (
          entries.map((entry) => {
            if (entry.speaker === 'notice') {
              return (
                <div
                  key={entry.id}
                  className="py-1.5 flex items-center justify-center gap-2 text-xs text-zinc-400"
                >
                  <span className="h-px flex-1 bg-white/8" />
                  <span className="font-mono whitespace-nowrap px-2">
                    {entry.text} · {entry.timestamp}
                  </span>
                  <span className="h-px flex-1 bg-white/8" />
                </div>
              );
            }

            const isUser = entry.speaker === 'user';

            return (
              <article
                key={entry.id}
                className={`flex flex-col gap-2 ${
                  isUser ? 'items-end' : 'items-start'
                }`}
              >
                {/* Turn Metadata Line */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 px-1">
                  <span className="font-semibold text-zinc-200">
                    {isUser ? entry.role : 'Vaani'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{entry.timestamp}</span>
                </div>

                {/* Message Bubble */}
                <div
                  className={`max-w-[92%] sm:max-w-[86%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? 'bg-[#1D2430] border border-white/10 text-zinc-100'
                      : 'bg-[#0E1217] border border-white/8 text-zinc-100'
                  }`}
                >
                  {entry.text ? (
                    <p className="whitespace-pre-wrap">{entry.text}</p>
                  ) : (
                    <p className="text-zinc-400 italic">
                      {entry.sqlQuery ? 'Querying plant database...' : 'Speaking audio response...'}
                    </p>
                  )}

                  {/* Generated SQL & Live Result Table */}
                  {!isUser && entry.sqlQuery && (
                    <div className="mt-3 rounded-xl bg-[#090B0E] border border-white/10 overflow-hidden">
                      <div className="px-3 py-2 border-b border-white/8 flex items-center justify-between gap-2 bg-[#10141B]">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium text-amber-300">
                          <Database className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Generated SQL (SQLite)</span>
                        </span>
                        {!entry.sqlQuery.error && (
                          <span className="font-mono text-[11px] text-zinc-400">
                            {entry.sqlQuery.rows.length}{' '}
                            {entry.sqlQuery.rows.length === 1 ? 'row' : 'rows'}
                          </span>
                        )}
                      </div>

                      <pre className="px-3 py-2.5 font-mono text-[11px] text-zinc-300 overflow-x-auto whitespace-pre-wrap break-words border-b border-white/8">
                        {entry.sqlQuery.sql}
                      </pre>

                      {entry.sqlQuery.error ? (
                        <div className="px-3 py-2.5 text-xs text-rose-300 flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{entry.sqlQuery.error}</span>
                        </div>
                      ) : entry.sqlQuery.rows.length > 0 ? (
                        <div className="overflow-x-auto max-h-56">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-white/8 bg-[#12161D] text-zinc-400">
                                {entry.sqlQuery.columns.map((col) => (
                                  <th
                                    key={col}
                                    className="px-3 py-2 font-mono font-medium whitespace-nowrap"
                                  >
                                    {col}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/6">
                              {entry.sqlQuery.rows.map((row, rIdx) => (
                                <tr key={rIdx} className="hover:bg-white/[0.02]">
                                  {entry.sqlQuery!.columns.map((col) => (
                                    <td
                                      key={col}
                                      className="px-3 py-2 font-mono text-zinc-200 whitespace-nowrap"
                                    >
                                      {row[col] === null ? 'NULL' : String(row[col])}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <div className="px-3 py-2 text-xs text-zinc-400">
                          Query returned 0 rows.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Latency Badges & Source Tags on Vaani Turns */}
                  {!isUser && (
                    <div className="mt-3 pt-2.5 border-t border-white/8 flex flex-wrap items-center gap-2">
                      {entry.ttfaMs !== undefined && (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-950/50 border border-emerald-500/30 px-2 py-1 font-mono text-[11px] font-medium text-emerald-300 whitespace-nowrap">
                          <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Time to first audio: {entry.ttfaMs} ms</span>
                        </span>
                      )}

                      {entry.interruptedAtMs !== undefined && (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-rose-950/60 border border-rose-500/40 px-2 py-1 font-mono text-[11px] font-medium text-rose-300 whitespace-nowrap">
                          <Hand className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Interrupted at {entry.interruptedAtMs} ms</span>
                        </span>
                      )}

                      {entry.bargeInStopMs !== undefined && (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-950/55 border border-amber-500/40 px-2 py-1 font-mono text-[11px] font-medium text-amber-300 whitespace-nowrap">
                          <Square className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Barge-in stop: {entry.bargeInStopMs} ms</span>
                        </span>
                      )}

                      {(entry.isRestrictedRefusal || entry.sqlQuery?.blockedByRole) && (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-950/50 border border-amber-500/40 px-2 py-1 text-[11px] font-medium text-amber-300 whitespace-nowrap">
                          <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Access Restricted</span>
                        </span>
                      )}

                      {entry.sqlQuery && !entry.sqlQuery.error && (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-[#181E27] border border-amber-500/30 px-2.5 py-1 text-[11px] font-medium text-amber-300 whitespace-nowrap">
                          <Database className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Source: Live Plant Database (SQLite)</span>
                        </span>
                      )}

                      {entry.sources &&
                        entry.sources.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => onSelectSourceDoc(doc)}
                            className="min-h-[32px] inline-flex items-center gap-1.5 rounded-md bg-[#181E27] hover:bg-[#222A36] border border-amber-500/30 px-2.5 py-1 text-[11px] font-medium text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>Source: {doc.title}</span>
                            <span aria-hidden="true" className="text-zinc-500">·</span>
                            <span className="font-mono text-zinc-400">{doc.code}</span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </section>
  );
}

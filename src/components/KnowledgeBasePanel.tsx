import { CheckCircle2, FileText, Lock, X } from 'lucide-react';
import {
  KNOWLEDGE_BASE,
  type KnowledgeDocument,
  type UserRole,
} from '../data/knowledgeBase';

interface KnowledgeBasePanelProps {
  activeRole: UserRole;
  selectedDoc: KnowledgeDocument | null;
  onSelectDoc: (doc: KnowledgeDocument | null) => void;
}

export function KnowledgeBasePanel({
  activeRole,
  selectedDoc,
  onSelectDoc,
}: KnowledgeBasePanelProps) {
  const accessibleCount = KNOWLEDGE_BASE.filter((d) =>
    d.allowedRoles.includes(activeRole)
  ).length;

  return (
    <section
      aria-label="Plant knowledge base"
      className="rounded-2xl bg-[#13171D] border border-white/8 flex flex-col min-h-[420px] lg:h-[calc(100vh-195px)]"
    >
      {/* Header */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-white/8 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileText className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-zinc-100 truncate">
            Plant Knowledge Base
          </h2>
        </div>
        <span className="font-mono text-xs text-zinc-400 whitespace-nowrap shrink-0">
          {accessibleCount} of {KNOWLEDGE_BASE.length} unlocked
        </span>
      </div>

      {/* Document List or Active Document Viewer */}
      {selectedDoc ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-4 sm:px-5 py-3 bg-[#10141A] border-b border-white/8 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span className="font-mono text-amber-400">{selectedDoc.code}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedDoc.category}</span>
              </div>
              <h3 className="font-display text-base font-semibold text-zinc-100 truncate mt-0.5">
                {selectedDoc.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onSelectDoc(null)}
              aria-label="Close document reader"
              className="min-h-[44px] min-w-[44px] rounded-lg bg-[#1A2028] hover:bg-[#242C37] border border-white/10 flex items-center justify-center text-zinc-200 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5">
            {selectedDoc.allowedRoles.includes(activeRole) ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span>Owner: {selectedDoc.owner}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedDoc.updatedAt}</span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-sm text-zinc-200 leading-relaxed bg-[#0B0D10] border border-white/8 rounded-xl p-4">
                  {selectedDoc.content}
                </pre>
              </div>
            ) : (
              <div className="rounded-xl bg-rose-950/35 border border-rose-500/35 p-5 flex flex-col gap-3">
                <div className="flex items-center gap-2 text-rose-300 font-semibold text-sm">
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Access Restricted for {activeRole}</span>
                </div>
                <p className="text-sm text-zinc-200 leading-relaxed">
                  You don&apos;t have access to that — please ask your Plant Manager.
                </p>
                <p className="text-xs text-zinc-400">
                  Authorized roles: {selectedDoc.allowedRoles.join(', ')}
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-white/8">
          {KNOWLEDGE_BASE.map((doc) => {
            const isAllowed = doc.allowedRoles.includes(activeRole);
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => onSelectDoc(doc)}
                className="w-full min-h-[68px] text-left px-4 sm:px-5 py-4 hover:bg-white/[0.03] transition-colors flex items-start justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                    <span className="font-mono text-zinc-300">{doc.code}</span>
                    <span aria-hidden="true">·</span>
                    <span>{doc.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>Access: {doc.allowedRoles.join(', ')}</span>
                  </div>
                  <h3 className="font-display text-sm sm:text-base font-semibold text-zinc-100">
                    {doc.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-snug line-clamp-2">
                    {isAllowed
                      ? doc.summary
                      : 'Restricted document — content hidden for current role.'}
                  </p>
                </div>

                <div className="shrink-0 pt-1">
                  {isAllowed ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Allowed</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
                      <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Restricted</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

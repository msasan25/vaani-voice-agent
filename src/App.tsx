import { useState } from 'react';
import {
  BookOpen,
  Factory,
  FlaskConical,
  MessageSquare,
  Mic,
  MicOff,
} from 'lucide-react';
import { AccuracyTestPanel } from './components/AccuracyTestPanel';
import { KnowledgeBasePanel } from './components/KnowledgeBasePanel';
import { MicConsole } from './components/MicConsole';
import { RoleSwitcher } from './components/RoleSwitcher';
import { TranscriptPanel } from './components/TranscriptPanel';
import {
  KNOWLEDGE_BASE,
  getAccessibleDocuments,
  type KnowledgeDocument,
  type UserRole,
} from './data/knowledgeBase';
import { getAllowedTablesForRole } from './data/sqlSchema';
import { useVaaniLive } from './hooks/useVaaniLive';

type RightTab = 'transcript' | 'documents' | 'tests';

export default function App() {
  const [activeRole, setActiveRole] = useState<UserRole>('Line Supervisor');
  const [activeTab, setActiveTab] = useState<RightTab>('transcript');
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeDocument | null>(null);

  const {
    connectionState,
    errorMsg,
    transcript,
    micLevel,
    speakerLevel,
    lastTtfaMs,
    avgTtfaMs,
    answerCount,
    lastInterruptedMs,
    lastBargeInStopMs,
    avgBargeInStopMs,
    bargeInStopCount,
    toggleMic,
    sendTextPrompt,
    switchRole,
    clearTranscript,
  } = useVaaniLive(activeRole);

  const isVoiceActive =
    connectionState === 'listening' ||
    connectionState === 'speaking' ||
    connectionState === 'connecting';

  const accessibleCount = getAccessibleDocuments(activeRole).length;
  const allowedTablesCount = getAllowedTablesForRole(activeRole).length;

  const handleRoleChange = (nextRole: UserRole) => {
    setActiveRole(nextRole);
    setSelectedDoc(null);
    switchRole(nextRole);
  };

  const handleOpenSourceDoc = (doc: KnowledgeDocument) => {
    setSelectedDoc(doc);
    setActiveTab('documents');
  };

  return (
    <div className="min-h-screen bg-[#0B0D10] text-zinc-100 flex flex-col">
      {/* Compact 3-Zone Top Bar */}
      <header className="border-b border-white/8 bg-[#0E1116]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-xl font-bold tracking-tight text-zinc-100 whitespace-nowrap shrink-0"
          >
            Vaani
          </a>

          <nav
            aria-label="Workspace sections"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-zinc-400"
          >
            <a
              href="#voice-console"
              className="hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0"
            >
              Voice Console
            </a>
            <button
              type="button"
              onClick={() => setActiveTab('transcript')}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'transcript' ? 'text-zinc-100' : ''
              }`}
            >
              Transcript
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('documents')}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'documents' ? 'text-zinc-100' : ''
              }`}
            >
              Knowledge Base
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tests')}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'tests' ? 'text-zinc-100' : ''
              }`}
            >
              Accuracy Test
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={toggleMic}
              className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isVoiceActive
                  ? 'bg-rose-600 hover:bg-rose-500 text-white'
                  : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
              }`}
            >
              {isVoiceActive ? (
                <>
                  <MicOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Stop Voice</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Start Voice</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main
        id="top"
        className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 flex flex-col gap-4 sm:gap-5"
      >
        {/* Plant Context & Top Role Switcher */}
        <section
          id="role-bar"
          aria-label="Plant and role configuration"
          className="flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-zinc-400">
            <Factory className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="font-medium text-zinc-200">
              Acme Auto Parts, Pune Plant
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-xs text-zinc-400">
              {accessibleCount}/{KNOWLEDGE_BASE.length} docs
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-xs text-zinc-400">
              {allowedTablesCount}/3 SQL tables
            </span>
          </div>

          <div className="w-full lg:w-auto lg:min-w-[460px]">
            <RoleSwitcher
              activeRole={activeRole}
              onSelectRole={handleRoleChange}
              disabled={connectionState === 'connecting'}
            />
          </div>
        </section>

        {/* Primary Mobile-First 2-Column Console */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Big Mic Console */}
          <div id="voice-console" className="lg:col-span-5">
            <MicConsole
              connectionState={connectionState}
              micLevel={micLevel}
              speakerLevel={speakerLevel}
              lastTtfaMs={lastTtfaMs}
              avgTtfaMs={avgTtfaMs}
              answerCount={answerCount}
              lastInterruptedMs={lastInterruptedMs}
              lastBargeInStopMs={lastBargeInStopMs}
              avgBargeInStopMs={avgBargeInStopMs}
              bargeInStopCount={bargeInStopCount}
              errorMsg={errorMsg}
              onToggleMic={toggleMic}
              onSendText={sendTextPrompt}
            />
          </div>

          {/* Right Column: Tabbed Transcript, Knowledge Base & Accuracy Test */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            <div
              role="tablist"
              aria-label="Workspace panel view"
              className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#11151B] p-1.5 border border-white/8"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'transcript'}
                onClick={() => setActiveTab('transcript')}
                className={`min-h-[44px] px-2.5 sm:px-3 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'transcript'
                    ? 'bg-[#1D2430] text-zinc-100 border border-white/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Transcript</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'documents'}
                onClick={() => setActiveTab('documents')}
                className={`min-h-[44px] px-2.5 sm:px-3 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'documents'
                    ? 'bg-[#1D2430] text-zinc-100 border border-white/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Docs ({accessibleCount}/{KNOWLEDGE_BASE.length})
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'tests'}
                onClick={() => setActiveTab('tests')}
                className={`min-h-[44px] px-2.5 sm:px-3 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'tests'
                    ? 'bg-[#1D2430] text-zinc-100 border border-white/10'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <FlaskConical className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Accuracy Test</span>
              </button>
            </div>

            {activeTab === 'transcript' ? (
              <TranscriptPanel
                entries={transcript}
                avgTtfaMs={avgTtfaMs}
                answerCount={answerCount}
                onClear={clearTranscript}
                onSelectSourceDoc={handleOpenSourceDoc}
              />
            ) : activeTab === 'documents' ? (
              <KnowledgeBasePanel
                activeRole={activeRole}
                selectedDoc={selectedDoc}
                onSelectDoc={setSelectedDoc}
              />
            ) : (
              <AccuracyTestPanel />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

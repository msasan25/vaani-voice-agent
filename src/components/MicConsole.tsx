import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Hand,
  Loader2,
  Mic,
  MicOff,
  Send,
  Volume2,
  Zap,
} from 'lucide-react';
import type { ConnectionState } from '../hooks/useVaaniLive';

interface MicConsoleProps {
  connectionState: ConnectionState;
  micLevel: number;
  speakerLevel: number;
  lastTtfaMs: number | null;
  avgTtfaMs: number | null;
  answerCount: number;
  lastInterruptedMs: number | null;
  lastBargeInStopMs: number | null;
  avgBargeInStopMs: number | null;
  bargeInStopCount: number;
  errorMsg: string | null;
  onToggleMic: () => void;
  onSendText: (text: string) => void;
}

const SAMPLE_PROMPTS = [
  {
    lang: 'SQL · Hinglish',
    text: 'Kal line 3 pe kitna downtime tha?',
  },
  {
    lang: 'SQL · Inventory',
    text: 'Which inventory parts are below reorder level?',
  },
  {
    lang: 'Decision · EN',
    text: 'Line 3 is down, should I shift the order to line 2 or wait?',
  },
  {
    lang: 'Hinglish · SOP',
    text: 'CNC Line 3 ka alarm E-402 aa raha hai, kya karun?',
  },
  {
    lang: 'Tamil · Handover',
    text: 'Shift handover checklist sollu',
  },
  {
    lang: 'RBAC · Salary',
    text: 'What is the salary band for Line Supervisor?',
  },
];

export function MicConsole({
  connectionState,
  micLevel,
  speakerLevel,
  lastTtfaMs,
  avgTtfaMs,
  answerCount,
  lastInterruptedMs,
  lastBargeInStopMs,
  avgBargeInStopMs,
  bargeInStopCount,
  errorMsg,
  onToggleMic,
  onSendText,
}: MicConsoleProps) {
  const [draft, setDraft] = useState('');

  const isListening = connectionState === 'listening';
  const isSpeaking = connectionState === 'speaking';
  const isConnecting = connectionState === 'connecting';
  const isActive = isListening || isSpeaking;

  const activeEnergy = isSpeaking ? speakerLevel : isListening ? micLevel : 0;
  const outerRingScale = 1 + activeEnergy * 0.34;
  const innerRingScale = 1 + activeEnergy * 0.18;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendText(draft);
    setDraft('');
  };

  return (
    <section
      aria-label="Voice control console"
      className="rounded-2xl bg-[#13171D] border border-white/8 p-5 sm:p-6 flex flex-col gap-5"
    >
      {/* Active voice status & language coverage */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span className="font-medium text-zinc-200">Voice Channel</span>
          <span aria-hidden="true">·</span>
          <span>EN · हिंदी · Hinglish · தமிழ்</span>
        </div>
        <span className="font-mono text-xs text-zinc-400 whitespace-nowrap shrink-0">
          {isConnecting
            ? 'Connecting'
            : isSpeaking
              ? 'Vaani Speaking'
              : isListening
                ? 'Live Mic'
                : 'Standby'}
        </span>
      </div>

      {/* Big Mic Button & Audio Rings */}
      <div className="py-3 flex flex-col items-center justify-center gap-4">
        <div className="relative flex items-center justify-center w-44 h-44 sm:w-48 sm:h-48">
          {/* Outer reactive audio halo (compositor transform + opacity only) */}
          <div
            aria-hidden="true"
            style={{
              transform: `scale(${outerRingScale})`,
              opacity: isActive ? 0.28 + activeEnergy * 0.5 : 0,
            }}
            className={`absolute inset-2 rounded-full transition-transform duration-75 pointer-events-none ${
              isSpeaking
                ? 'bg-emerald-500/30 border border-emerald-400/50'
                : 'bg-amber-500/25 border border-amber-400/50'
            }`}
          />

          {/* Inner reactive ring */}
          <div
            aria-hidden="true"
            style={{
              transform: `scale(${innerRingScale})`,
              opacity: isActive ? 0.45 + activeEnergy * 0.45 : 0.12,
            }}
            className={`absolute inset-5 rounded-full border transition-transform duration-75 pointer-events-none ${
              isSpeaking
                ? 'border-emerald-400/70'
                : isListening
                  ? 'border-amber-400/80'
                  : 'border-white/15'
            }`}
          />

          {/* Primary Touch Mic Button (>= 128px tactile industrial target) */}
          <button
            type="button"
            onClick={onToggleMic}
            disabled={isConnecting}
            aria-label={
              isActive
                ? 'Stop voice session'
                : 'Start real-time voice conversation with Vaani'
            }
            className={`relative z-10 w-32 h-32 sm:w-36 sm:h-36 rounded-full flex flex-col items-center justify-center gap-1.5 border-2 transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400/50 cursor-pointer shadow-xl ${
              isSpeaking
                ? 'bg-[#0F241D] border-emerald-400 text-emerald-300'
                : isListening
                  ? 'bg-amber-500 border-amber-300 text-zinc-950'
                  : isConnecting
                    ? 'bg-[#1C222B] border-amber-500/50 text-amber-400'
                    : 'bg-[#1A2028] border-amber-500/70 text-amber-400 hover:bg-[#212833] hover:border-amber-400'
            }`}
          >
            {isConnecting ? (
              <Loader2 className="w-10 h-10 animate-spin" aria-hidden="true" />
            ) : isSpeaking ? (
              <Volume2 className="w-10 h-10" aria-hidden="true" />
            ) : isListening ? (
              <Mic className="w-10 h-10" aria-hidden="true" />
            ) : (
              <MicOff className="w-9 h-9" aria-hidden="true" />
            )}
            <span className="font-display text-xs sm:text-sm font-semibold tracking-wide whitespace-nowrap">
              {isConnecting
                ? 'Connecting'
                : isSpeaking
                  ? 'Speaking'
                  : isListening
                    ? 'Listening'
                    : 'Tap to Talk'}
            </span>
          </button>
        </div>

        {/* Instruction & Barge-In Hint */}
        <p className="text-center text-sm text-zinc-300 max-w-xs leading-snug">
          {isSpeaking
            ? 'Start speaking anytime to interrupt Vaani immediately.'
            : isListening
              ? 'Speak in English, Hindi, Hinglish, or Tamil. Tap mic to end.'
              : 'Tap the mic to speak hands-free on the shop floor.'}
        </p>

        {/* Live Latency Telemetry Readout */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div className="rounded-xl bg-[#0E1217] border border-white/8 px-3 py-2.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="truncate">First audio</span>
              </span>
              <span className="font-mono text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap">
                {lastTtfaMs !== null ? `${lastTtfaMs} ms` : '—'}
              </span>
            </div>
            <div className="font-mono text-[11px] text-zinc-400 truncate">
              {avgTtfaMs !== null
                ? `avg ${avgTtfaMs} ms · ${answerCount} ${answerCount === 1 ? 'answer' : 'answers'}`
                : 'No answers yet'}
            </div>
          </div>

          <div className="rounded-xl bg-[#0E1217] border border-white/8 px-3 py-2.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Hand className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
                <span className="truncate">Barge-in stop</span>
              </span>
              <span className="font-mono text-xs sm:text-sm font-semibold text-zinc-100 whitespace-nowrap">
                {lastBargeInStopMs !== null ? `${lastBargeInStopMs} ms` : '—'}
              </span>
            </div>
            <div className="font-mono text-[11px] text-zinc-400 truncate">
              {avgBargeInStopMs !== null
                ? `avg ${avgBargeInStopMs} ms · ${bargeInStopCount} ${bargeInStopCount === 1 ? 'stop' : 'stops'}`
                : lastInterruptedMs !== null
                  ? `Last cut at ${lastInterruptedMs} ms`
                  : 'Speak anytime to interrupt'}
            </div>
          </div>
        </div>
      </div>

      {/* Error alert if mic/key fails */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-200"
        >
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Quick-Ask Shop Floor Prompts (1-tap voice testing) */}
      <div className="border-t border-white/8 pt-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-xs text-zinc-400">
          <span className="font-medium text-zinc-300">Quick Shop-Floor Prompts</span>
          <span>Tap to send</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
          {SAMPLE_PROMPTS.map((item) => (
            <button
              key={item.text}
              type="button"
              disabled={isConnecting}
              onClick={() => onSendText(item.text)}
              className="min-h-[48px] w-full text-left rounded-xl bg-[#181D25] hover:bg-[#1F2630] active:scale-[0.99] border border-white/8 px-3.5 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer flex flex-col gap-0.5"
            >
              <span className="font-mono text-[11px] text-amber-400/90">
                {item.lang}
              </span>
              <span className="text-xs sm:text-sm text-zinc-200 leading-snug line-clamp-2">
                {item.text}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Fallback Text Input for Noisy Environments */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
        <label htmlFor="vaani-text-input" className="sr-only">
          Type a question in English, Hindi, Hinglish, or Tamil
        </label>
        <input
          id="vaani-text-input"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Or type in EN / HI / Hinglish / TA..."
          className="flex-1 min-h-[48px] rounded-xl bg-[#0E1217] border border-white/10 px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
        />
        <button
          type="submit"
          disabled={!draft.trim() || isConnecting}
          aria-label="Send question"
          className="min-h-[48px] min-w-[48px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 font-semibold flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}

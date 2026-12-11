import { useCallback, useEffect, useRef, useState } from 'react';
import {
  extractCitedDocuments,
  type KnowledgeDocument,
  type UserRole,
} from '../data/knowledgeBase';
import type { SqlExecutionResult } from '../data/sqlSchema';
import { executePlantSql, getPlantDb } from '../db/plantDb';
import {
  base64Int16ToFloat32,
  calculateRms,
  float32ToInt16Base64,
  resampleTo16kHz,
} from '../utils/audio';

export type ConnectionState = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error';

export interface TranscriptEntry {
  id: string;
  speaker: 'user' | 'vaani' | 'notice';
  text: string;
  timestamp: string;
  role: UserRole;
  ttfaMs?: number;
  interruptedAtMs?: number;
  bargeInStopMs?: number;
  sqlQuery?: SqlExecutionResult;
  sources?: KnowledgeDocument[];
  isRestrictedRefusal?: boolean;
  isStreaming?: boolean;
}

const CAPTURE_WORKLET_CODE = `
class VaaniPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(2048);
    this._offset = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || channel.length === 0) return true;
    for (let i = 0; i < channel.length; i++) {
      this._buffer[this._offset++] = channel[i];
      if (this._offset >= this._buffer.length) {
        this.port.postMessage(this._buffer.slice());
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('vaani-pcm-capture', VaaniPcmCaptureProcessor);
`;

function formatTimeNow(): string {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useVaaniLive(activeRole: UserRole) {
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [speakerLevel, setSpeakerLevel] = useState<number>(0);
  const [lastTtfaMs, setLastTtfaMs] = useState<number | null>(null);
  const [ttfaSamples, setTtfaSamples] = useState<number[]>([]);
  const [lastInterruptedMs, setLastInterruptedMs] = useState<number | null>(null);
  const [lastBargeInStopMs, setLastBargeInStopMs] = useState<number | null>(null);
  const [bargeInStopSamples, setBargeInStopSamples] = useState<number[]>([]);

  const roleRef = useRef<UserRole>(activeRole);
  roleRef.current = activeRole;

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletBlobUrlRef = useRef<string | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const nextStartTimeRef = useRef<number>(0);
  const connectionStateRef = useRef<ConnectionState>('idle');
  const isModelPlayingRef = useRef<boolean>(false);
  const turnCompleteReceivedRef = useRef<boolean>(false);

  // Latency & barge-in timing refs
  const isUserSpeakingRef = useRef<boolean>(false);
  const userTurnEndAtRef = useRef<number | null>(null);
  const turnFirstAudioAtRef = useRef<number | null>(null);
  const currentTurnInterruptedRef = useRef<boolean>(false);
  const ignoringOldAudioUntilServerInterruptRef = useRef<boolean>(false);
  const ignoreTimeoutRef = useRef<number | null>(null);
  const bargeInConsecutiveFramesRef = useRef<number>(0);
  const bargeInDetectedAtRef = useRef<number | null>(null);
  const awaitingToolReplyRef = useRef<boolean>(false);

  // Streaming transcript refs
  const activeUserEntryIdRef = useRef<string | null>(null);
  const activeVaaniEntryIdRef = useRef<string | null>(null);
  const lastUserUtteranceRef = useRef<string>('');
  const pendingTextRef = useRef<string | null>(null);

  // Pre-warm in-browser SQLite WASM DB on mount
  useEffect(() => {
    getPlantDb().catch((err) => {
      console.error('Failed to initialize in-browser SQLite:', err);
    });
  }, []);

  const updateConnectionState = useCallback((next: ConnectionState) => {
    connectionStateRef.current = next;
    setConnectionState(next);
  }, []);

  const stopPlaybackImmediately = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped source errors
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    isModelPlayingRef.current = false;
    setSpeakerLevel(0);
    if (
      connectionStateRef.current === 'speaking' ||
      connectionStateRef.current === 'listening'
    ) {
      updateConnectionState('listening');
    }
  }, [updateConnectionState]);

  const recordInterruption = useCallback(
    (source: 'local' | 'server') => {
      if (currentTurnInterruptedRef.current) return;
      if (turnFirstAudioAtRef.current === null) return;

      const detectedAt = bargeInDetectedAtRef.current ?? performance.now();
      bargeInDetectedAtRef.current = null;

      const elapsedMs = Math.max(
        1,
        Math.round(performance.now() - turnFirstAudioAtRef.current)
      );
      currentTurnInterruptedRef.current = true;
      setLastInterruptedMs(elapsedMs);

      if (source === 'local' && !turnCompleteReceivedRef.current) {
        ignoringOldAudioUntilServerInterruptRef.current = true;
        if (ignoreTimeoutRef.current) {
          window.clearTimeout(ignoreTimeoutRef.current);
        }
        ignoreTimeoutRef.current = window.setTimeout(() => {
          ignoringOldAudioUntilServerInterruptRef.current = false;
        }, 800);
      } else {
        ignoringOldAudioUntilServerInterruptRef.current = false;
      }

      stopPlaybackImmediately();
      const audioStoppedAt = performance.now();
      const bargeInStopMs = Math.max(1, Math.round(audioStoppedAt - detectedAt));
      setLastBargeInStopMs(bargeInStopMs);
      setBargeInStopSamples((prev) => [...prev, bargeInStopMs]);

      const targetId = activeVaaniEntryIdRef.current;
      if (targetId) {
        setTranscript((prev) =>
          prev.map((item) =>
            item.id === targetId
              ? {
                  ...item,
                  interruptedAtMs: elapsedMs,
                  bargeInStopMs,
                  isStreaming: false,
                }
              : item
          )
        );
      }
    },
    [stopPlaybackImmediately]
  );

  const cleanupResources = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (ignoreTimeoutRef.current) {
      window.clearTimeout(ignoreTimeoutRef.current);
      ignoreTimeoutRef.current = null;
    }

    stopPlaybackImmediately();

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      workletNodeRef.current = null;
    }

    if (workletBlobUrlRef.current) {
      URL.revokeObjectURL(workletBlobUrlRef.current);
      workletBlobUrlRef.current = null;
    }

    if (scriptProcessorRef.current) {
      try {
        scriptProcessorRef.current.onaudioprocess = null;
        scriptProcessorRef.current.disconnect();
      } catch {
        // Ignore
      }
      scriptProcessorRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    const ws = wsRef.current;
    if (ws) {
      wsRef.current = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'close' }));
          ws.close();
        } else if (ws.readyState === WebSocket.CONNECTING) {
          ws.onopen = () => {
            try {
              ws.close();
            } catch {
              // Ignore
            }
          };
        }
      } catch {
        // Ignore
      }
    }

    outputAnalyserRef.current = null;
    activeUserEntryIdRef.current = null;
    activeVaaniEntryIdRef.current = null;
    isUserSpeakingRef.current = false;
    userTurnEndAtRef.current = null;
    turnFirstAudioAtRef.current = null;
    currentTurnInterruptedRef.current = false;
    ignoringOldAudioUntilServerInterruptRef.current = false;
    bargeInConsecutiveFramesRef.current = 0;
    bargeInDetectedAtRef.current = null;
    awaitingToolReplyRef.current = false;
    setMicLevel(0);
    setSpeakerLevel(0);
  }, [stopPlaybackImmediately]);

  const appendUserTranscriptChunk = useCallback((chunkText: string) => {
    if (!chunkText.trim()) return;

    if (!activeUserEntryIdRef.current) {
      const newId = makeId();
      activeUserEntryIdRef.current = newId;
      const trimmed = chunkText.trimStart();
      lastUserUtteranceRef.current = trimmed;
      setTranscript((prev) => [
        ...prev.map((item) =>
          item.isStreaming ? { ...item, isStreaming: false } : item
        ),
        {
          id: newId,
          speaker: 'user',
          text: trimmed,
          timestamp: formatTimeNow(),
          role: roleRef.current,
          isStreaming: true,
        },
      ]);
    } else {
      const targetId = activeUserEntryIdRef.current;
      setTranscript((prev) =>
        prev.map((item) => {
          if (item.id !== targetId) return item;
          const combined = `${item.text}${chunkText}`;
          lastUserUtteranceRef.current = combined;
          return { ...item, text: combined };
        })
      );
    }
  }, []);

  const attachSqlToActiveVaaniTurn = useCallback((sqlQuery: SqlExecutionResult) => {
    if (!activeVaaniEntryIdRef.current) {
      const newId = makeId();
      activeVaaniEntryIdRef.current = newId;
      setTranscript((prev) => [
        ...prev.map((item) =>
          item.isStreaming ? { ...item, isStreaming: false } : item
        ),
        {
          id: newId,
          speaker: 'vaani',
          text: '',
          timestamp: formatTimeNow(),
          role: roleRef.current,
          sqlQuery,
          isStreaming: true,
        },
      ]);
    } else {
      const targetId = activeVaaniEntryIdRef.current;
      setTranscript((prev) =>
        prev.map((item) =>
          item.id === targetId ? { ...item, sqlQuery } : item
        )
      );
    }
  }, []);

  const appendVaaniTranscriptChunk = useCallback(
    (chunkText: string, ttfaMs?: number) => {
      if (!activeVaaniEntryIdRef.current) {
        const newId = makeId();
        activeVaaniEntryIdRef.current = newId;
        const initialText = chunkText.trimStart();
        const cited = extractCitedDocuments(
          initialText,
          roleRef.current,
          lastUserUtteranceRef.current,
          false
        );

        setTranscript((prev) => [
          ...prev.map((item) =>
            item.isStreaming ? { ...item, isStreaming: false } : item
          ),
          {
            id: newId,
            speaker: 'vaani',
            text: initialText,
            timestamp: formatTimeNow(),
            role: roleRef.current,
            ttfaMs,
            sources: cited.sources,
            isRestrictedRefusal: cited.isRestrictedRefusal,
            isStreaming: true,
          },
        ]);
      } else {
        const targetId = activeVaaniEntryIdRef.current;
        setTranscript((prev) =>
          prev.map((item) => {
            if (item.id !== targetId) return item;
            const combined = `${item.text}${chunkText}`;
            const cited = extractCitedDocuments(
              combined,
              roleRef.current,
              lastUserUtteranceRef.current,
              Boolean(item.sqlQuery)
            );
            return {
              ...item,
              text: combined,
              ttfaMs: item.ttfaMs ?? ttfaMs,
              sources: cited.sources,
              isRestrictedRefusal: cited.isRestrictedRefusal,
            };
          })
        );
      }
    },
    []
  );

  const scheduleAudioChunk = useCallback(
    (base64Audio: string): number | null => {
      const ctx = outputCtxRef.current;
      if (!ctx) return null;

      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const float32 = base64Int16ToFloat32(base64Audio);
      if (float32.length <= 4) return null;

      const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
      audioBuffer.copyToChannel(new Float32Array(float32), 0);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;

      if (outputAnalyserRef.current) {
        source.connect(outputAnalyserRef.current);
      } else {
        source.connect(ctx.destination);
      }

      const nowCtx = ctx.currentTime;
      const playAtCtx =
        nextStartTimeRef.current < nowCtx
          ? nowCtx + 0.015
          : nextStartTimeRef.current;

      const delayUntilPlayMs = Math.max(0, (playAtCtx - nowCtx) * 1000);
      const playbackStartPerf = performance.now() + delayUntilPlayMs;

      source.start(playAtCtx);
      nextStartTimeRef.current = playAtCtx + audioBuffer.duration;
      activeSourcesRef.current.add(source);
      isModelPlayingRef.current = true;
      updateConnectionState('speaking');

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0) {
          isModelPlayingRef.current = false;
          setSpeakerLevel(0);
          if (
            connectionStateRef.current === 'speaking' &&
            turnCompleteReceivedRef.current
          ) {
            updateConnectionState('listening');
          }
        }
      };

      return playbackStartPerf;
    },
    [updateConnectionState]
  );

  const startSession = useCallback(
    async (roleOverride?: UserRole, options?: { allowNoMic?: boolean }) => {
      const targetRole = roleOverride ?? roleRef.current;
      cleanupResources();
      setErrorMsg(null);
      updateConnectionState('connecting');

      try {
        let stream: MediaStream | null = null;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
          });
          mediaStreamRef.current = stream;
        } catch (micErr) {
          if (!options?.allowNoMic) {
            throw micErr;
          }
        }

        const inputCtx = stream ? new AudioContext() : null;
        const outputCtx = new AudioContext({ sampleRate: 24000 });
        if (inputCtx && inputCtx.state === 'suspended') {
          inputCtx.resume().catch(() => {});
        }
        if (outputCtx.state === 'suspended') {
          outputCtx.resume().catch(() => {});
        }
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;

        const analyser = outputCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.connect(outputCtx.destination);
        outputAnalyserRef.current = analyser;

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/api/live?role=${encodeURIComponent(
          targetRole
        )}`;
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const tickOutputMeter = () => {
          if (outputAnalyserRef.current && isModelPlayingRef.current) {
            outputAnalyserRef.current.getByteFrequencyData(freqData);
            let sum = 0;
            for (let i = 0; i < freqData.length; i++) sum += freqData[i];
            const avg = sum / (freqData.length * 255);
            setSpeakerLevel(Math.min(1, avg * 2.4));
          } else {
            setSpeakerLevel(0);
          }
          animFrameRef.current = requestAnimationFrame(tickOutputMeter);
        };
        animFrameRef.current = requestAnimationFrame(tickOutputMeter);

        ws.onmessage = async (event) => {
          const msg = JSON.parse(event.data) as {
            type: string;
            data?: string;
            text?: string;
            message?: string;
            reason?: string;
            callId?: string;
            sql?: string;
            error?: string;
          };

          if (msg.type === 'ready') {
            updateConnectionState('listening');

            if (pendingTextRef.current && ws.readyState === WebSocket.OPEN) {
              const queuedText = pendingTextRef.current;
              pendingTextRef.current = null;
              userTurnEndAtRef.current = performance.now();
              ws.send(JSON.stringify({ type: 'text', text: queuedText }));
            }
            return;
          }

          if (msg.type === 'error') {
            setErrorMsg(msg.message || 'Voice connection error.');
            updateConnectionState('error');
            cleanupResources();
            return;
          }

          if (msg.type === 'user_speech_start' || msg.type === 'user_turn_end') {
            return;
          }

          if (msg.type === 'sql_request' && msg.callId && typeof msg.sql === 'string') {
            awaitingToolReplyRef.current = true;
            activeUserEntryIdRef.current = null;
            const sqlRes = await executePlantSql(msg.sql, roleRef.current);
            attachSqlToActiveVaaniTurn(sqlRes);

            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'sql_response',
                  callId: msg.callId,
                  result: sqlRes.error
                    ? { error: sqlRes.error, blocked: Boolean(sqlRes.blockedByRole) }
                    : { columns: sqlRes.columns, rows: sqlRes.rows },
                })
              );
            }
            return;
          }

          if (msg.type === 'sql_blocked' && typeof msg.sql === 'string') {
            awaitingToolReplyRef.current = true;
            activeUserEntryIdRef.current = null;
            attachSqlToActiveVaaniTurn({
              sql: msg.sql,
              columns: [],
              rows: [],
              error: msg.error || "You don't have access to that — please ask your Plant Manager.",
              blockedByRole: true,
            });
            return;
          }

          if (msg.type === 'input_transcript' && msg.text) {
            if (isModelPlayingRef.current && !currentTurnInterruptedRef.current) {
              recordInterruption('server');
            }
            appendUserTranscriptChunk(msg.text);
            return;
          }

          if (msg.type === 'interrupted') {
            if (!currentTurnInterruptedRef.current && turnFirstAudioAtRef.current !== null) {
              recordInterruption('server');
            } else {
              ignoringOldAudioUntilServerInterruptRef.current = false;
              stopPlaybackImmediately();
            }
            return;
          }

          if (msg.type === 'audio' && msg.data) {
            if (ignoringOldAudioUntilServerInterruptRef.current) {
              return;
            }

            const playbackStartPerf = scheduleAudioChunk(msg.data);
            if (playbackStartPerf === null) {
              return;
            }

            awaitingToolReplyRef.current = false;

            if (turnFirstAudioAtRef.current === null) {
              turnCompleteReceivedRef.current = false;
              currentTurnInterruptedRef.current = false;
              activeUserEntryIdRef.current = null;
              turnFirstAudioAtRef.current = playbackStartPerf;

              const startRef = userTurnEndAtRef.current;
              userTurnEndAtRef.current = null;

              const measuredTtfa =
                startRef !== null
                  ? Math.max(1, Math.round(playbackStartPerf - startRef))
                  : undefined;

              if (measuredTtfa !== undefined) {
                setLastTtfaMs(measuredTtfa);
                setTtfaSamples((prev) => [...prev, measuredTtfa]);
              }
              appendVaaniTranscriptChunk('', measuredTtfa);
            }
            return;
          }

          if (msg.type === 'output_transcript' && msg.text) {
            if (ignoringOldAudioUntilServerInterruptRef.current) {
              return;
            }
            awaitingToolReplyRef.current = false;
            activeUserEntryIdRef.current = null;
            appendVaaniTranscriptChunk(msg.text);
            return;
          }

          if (msg.type === 'turn_complete') {
            // Live API emits an intermediate turn_complete right after emitting toolCall
            if (awaitingToolReplyRef.current && turnFirstAudioAtRef.current === null) {
              return;
            }

            turnCompleteReceivedRef.current = true;
            ignoringOldAudioUntilServerInterruptRef.current = false;
            awaitingToolReplyRef.current = false;

            const targetId = activeVaaniEntryIdRef.current;
            if (targetId) {
              setTranscript((prev) =>
                prev.map((item) => {
                  if (item.id !== targetId) return item;
                  const cited = extractCitedDocuments(
                    item.text,
                    roleRef.current,
                    lastUserUtteranceRef.current,
                    Boolean(item.sqlQuery)
                  );
                  return {
                    ...item,
                    sources: cited.sources,
                    isRestrictedRefusal: cited.isRestrictedRefusal,
                    isStreaming: false,
                  };
                })
              );
            }
            activeVaaniEntryIdRef.current = null;
            turnFirstAudioAtRef.current = null;
            currentTurnInterruptedRef.current = false;

            if (activeSourcesRef.current.size === 0) {
              isModelPlayingRef.current = false;
              updateConnectionState('listening');
            }
            return;
          }

          if (msg.type === 'closed') {
            if (connectionStateRef.current !== 'idle') {
              updateConnectionState('idle');
              cleanupResources();
            }
          }
        };

        ws.onerror = () => {
          setErrorMsg('WebSocket connection failed. Please tap the mic to reconnect.');
          updateConnectionState('error');
          cleanupResources();
        };

        ws.onclose = () => {
          if (
            connectionStateRef.current !== 'idle' &&
            connectionStateRef.current !== 'error'
          ) {
            updateConnectionState('idle');
            cleanupResources();
          }
        };

        if (stream && inputCtx) {
          const SPEECH_RMS_THRESHOLD = 0.02;
          const BARGE_IN_RMS_THRESHOLD = 0.06;

          const handleAudioFrame = (raw: Float32Array) => {
            const rms = calculateRms(raw);
            setMicLevel(Math.min(1, rms * 5.5));

            if (isModelPlayingRef.current && !currentTurnInterruptedRef.current) {
              if (rms > BARGE_IN_RMS_THRESHOLD) {
                if (bargeInConsecutiveFramesRef.current === 0) {
                  bargeInDetectedAtRef.current = performance.now();
                }
                bargeInConsecutiveFramesRef.current += 1;
                if (bargeInConsecutiveFramesRef.current >= 2) {
                  isUserSpeakingRef.current = true;
                  userTurnEndAtRef.current = null;
                  recordInterruption('local');
                  bargeInConsecutiveFramesRef.current = 0;
                }
              } else {
                bargeInConsecutiveFramesRef.current = 0;
                bargeInDetectedAtRef.current = null;
              }
            } else {
              bargeInConsecutiveFramesRef.current = 0;
              bargeInDetectedAtRef.current = null;

              // Start TTFA timer at the moment mic input drops below speech threshold
              if (rms >= SPEECH_RMS_THRESHOLD) {
                isUserSpeakingRef.current = true;
                userTurnEndAtRef.current = null;
              } else if (isUserSpeakingRef.current) {
                isUserSpeakingRef.current = false;
                userTurnEndAtRef.current = performance.now();
              }
            }

            if (ws.readyState === WebSocket.OPEN) {
              const resampled = resampleTo16kHz(raw, inputCtx.sampleRate);
              const base64 = float32ToInt16Base64(resampled);
              ws.send(JSON.stringify({ type: 'audio', data: base64 }));
            }
          };

          const source = inputCtx.createMediaStreamSource(stream);
          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0;

          if (typeof AudioWorkletNode !== 'undefined' && inputCtx.audioWorklet) {
            const blob = new Blob([CAPTURE_WORKLET_CODE], {
              type: 'application/javascript',
            });
            const blobUrl = URL.createObjectURL(blob);
            workletBlobUrlRef.current = blobUrl;

            await inputCtx.audioWorklet.addModule(blobUrl);
            if (!inputCtxRef.current || inputCtxRef.current !== inputCtx) {
              return;
            }
            const workletNode = new AudioWorkletNode(inputCtx, 'vaani-pcm-capture');
            workletNodeRef.current = workletNode;
            workletNode.port.onmessage = (ev: MessageEvent<Float32Array>) => {
              handleAudioFrame(ev.data);
            };
            source.connect(workletNode);
            workletNode.connect(silentGain);
            silentGain.connect(inputCtx.destination);
          } else {
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            scriptProcessorRef.current = processor;
            processor.onaudioprocess = (e) => {
              handleAudioFrame(e.inputBuffer.getChannelData(0));
            };
            source.connect(processor);
            processor.connect(silentGain);
            silentGain.connect(inputCtx.destination);
          }
        }
      } catch (err) {
        const message =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Microphone permission denied. Please allow mic access in your browser.'
            : err instanceof Error
              ? err.message
              : 'Could not start microphone session.';
        setErrorMsg(message);
        updateConnectionState('error');
        cleanupResources();
      }
    },
    [
      appendUserTranscriptChunk,
      appendVaaniTranscriptChunk,
      attachSqlToActiveVaaniTurn,
      cleanupResources,
      recordInterruption,
      scheduleAudioChunk,
      stopPlaybackImmediately,
      updateConnectionState,
    ]
  );

  const stopSession = useCallback(() => {
    cleanupResources();
    updateConnectionState('idle');
  }, [cleanupResources, updateConnectionState]);

  const toggleMic = useCallback(() => {
    if (
      connectionStateRef.current === 'idle' ||
      connectionStateRef.current === 'error'
    ) {
      startSession();
    } else {
      stopSession();
    }
  }, [startSession, stopSession]);

  const sendTextPrompt = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (isModelPlayingRef.current && !currentTurnInterruptedRef.current) {
        bargeInDetectedAtRef.current = performance.now();
        recordInterruption('local');
      }

      activeUserEntryIdRef.current = null;
      activeVaaniEntryIdRef.current = null;
      turnFirstAudioAtRef.current = null;
      currentTurnInterruptedRef.current = false;
      awaitingToolReplyRef.current = false;
      lastUserUtteranceRef.current = trimmed;

      setTranscript((prev) => [
        ...prev.map((item) =>
          item.isStreaming ? { ...item, isStreaming: false } : item
        ),
        {
          id: makeId(),
          speaker: 'user',
          text: trimmed,
          timestamp: formatTimeNow(),
          role: roleRef.current,
          isStreaming: false,
        },
      ]);

      if (
        wsRef.current &&
        wsRef.current.readyState === WebSocket.OPEN &&
        (connectionStateRef.current === 'listening' ||
          connectionStateRef.current === 'speaking')
      ) {
        userTurnEndAtRef.current = performance.now();
        wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
      } else {
        pendingTextRef.current = trimmed;
        await startSession(undefined, { allowNoMic: true });
      }
    },
    [recordInterruption, startSession]
  );

  const switchRole = useCallback(
    async (newRole: UserRole) => {
      if (newRole === roleRef.current) return;
      roleRef.current = newRole;

      setTranscript((prev) => [
        ...prev.map((item) =>
          item.isStreaming ? { ...item, isStreaming: false } : item
        ),
        {
          id: makeId(),
          speaker: 'notice',
          text: `Caller role switched to ${newRole}`,
          timestamp: formatTimeNow(),
          role: newRole,
        },
      ]);

      const wasActive =
        connectionStateRef.current === 'listening' ||
        connectionStateRef.current === 'speaking' ||
        connectionStateRef.current === 'connecting';

      if (wasActive) {
        await startSession(newRole, { allowNoMic: !mediaStreamRef.current });
      }
    },
    [startSession]
  );

  const clearTranscript = useCallback(() => {
    setTranscript([]);
    setLastTtfaMs(null);
    setTtfaSamples([]);
    setLastInterruptedMs(null);
    setLastBargeInStopMs(null);
    setBargeInStopSamples([]);
  }, []);

  const answerCount = ttfaSamples.length;
  const avgTtfaMs =
    answerCount > 0
      ? Math.round(ttfaSamples.reduce((sum, val) => sum + val, 0) / answerCount)
      : null;

  const bargeInStopCount = bargeInStopSamples.length;
  const avgBargeInStopMs =
    bargeInStopCount > 0
      ? Math.round(
          bargeInStopSamples.reduce((sum, val) => sum + val, 0) / bargeInStopCount
        )
      : null;

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  return {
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
    startSession,
    stopSession,
    sendTextPrompt,
    switchRole,
    clearTranscript,
  };
}

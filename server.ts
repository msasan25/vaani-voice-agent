import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import {
  USER_ROLES,
  buildVaaniSystemInstruction,
  type UserRole,
} from './src/data/knowledgeBase.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function parseRole(raw: string | null): UserRole {
  if (raw && USER_ROLES.includes(raw as UserRole)) {
    return raw as UserRole;
  }
  return 'Line Supervisor';
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/api/live' });

  wss.on('connection', async (clientWs, req) => {
    const reqUrl = new URL(req.url ?? '/api/live', `http://${req.headers.host ?? 'localhost'}`);
    const role = parseRole(reqUrl.searchParams.get('role'));

    if (!process.env.GEMINI_API_KEY) {
      sendJson(clientWs, {
        type: 'error',
        message: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets.',
      });
      clientWs.close(1011, 'Missing API key');
      return;
    }

    let closed = false;
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingClientMessages: Array<{ type: string; data?: string; text?: string }> = [];

    const closeAll = () => {
      if (closed) return;
      closed = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors
        }
        liveSession = null;
      }
      if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
        clientWs.close();
      }
    };

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type: string; data?: string; text?: string };
        if (!liveSession) {
          if (pendingClientMessages.length < 100) {
            pendingClientMessages.push(msg);
          }
          return;
        }
        if (msg.type === 'audio' && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && msg.text) {
          liveSession.sendRealtimeInput({
            text: msg.text,
          });
        } else if (msg.type === 'close') {
          closeAll();
        }
      } catch (err) {
        console.error('Error handling client WS message:', err);
      }
    });

    clientWs.on('close', () => {
      closeAll();
    });

    clientWs.on('error', () => {
      closeAll();
    });

    try {
      const session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: 'Kore',
              },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: buildVaaniSystemInstruction(role),
        },
        callbacks: {
          onopen: () => {
            // Ready event is emitted once liveSession is assigned below
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;

            const voiceActivityType = (
              message as { voiceActivity?: { type?: string } }
            ).voiceActivity?.type;
            if (voiceActivityType === 'ACTIVITY_END') {
              sendJson(clientWs, { type: 'user_turn_end' });
            } else if (voiceActivityType === 'ACTIVITY_START') {
              sendJson(clientWs, { type: 'user_speech_start' });
            }

            const content = message.serverContent;
            if (!content) return;

            if (content.inputTranscription?.text) {
              sendJson(clientWs, {
                type: 'input_transcript',
                text: content.inputTranscription.text,
              });
            }

            if (content.outputTranscription?.text) {
              sendJson(clientWs, {
                type: 'output_transcript',
                text: content.outputTranscription.text,
              });
            }

            if (content.modelTurn?.parts) {
              for (const part of content.modelTurn.parts) {
                if (part.inlineData?.data && part.inlineData.data.length > 8) {
                  sendJson(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }
            }

            if (content.interrupted) {
              sendJson(clientWs, { type: 'interrupted' });
            }

            if (content.turnComplete) {
              sendJson(clientWs, { type: 'turn_complete' });
            }
          },
          onerror: (event) => {
            console.error('Gemini Live error:', event);
            const message =
              event instanceof Error
                ? event.message
                : typeof (event as { message?: string })?.message === 'string'
                  ? (event as { message: string }).message
                  : 'Voice session encountered an error.';
            sendJson(clientWs, { type: 'error', message });
          },
          onclose: (event) => {
            if (!closed) {
              sendJson(clientWs, {
                type: 'closed',
                reason: event?.reason || 'Live session ended',
              });
              closeAll();
            }
          },
        },
      });

      if (closed) {
        try {
          session.close();
        } catch {
          // Ignore
        }
        return;
      }

      liveSession = session;
      sendJson(clientWs, { type: 'ready', role });

      // Flush any buffered audio/text frames sent while connecting
      for (const msg of pendingClientMessages) {
        if (msg.type === 'audio' && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && msg.text) {
          liveSession.sendRealtimeInput({ text: msg.text });
        }
      }
      pendingClientMessages.length = 0;
    } catch (err) {
      console.error('Failed to establish Gemini Live session:', err);
      const message =
        err instanceof Error ? err.message : 'Unable to connect to Gemini Live voice service.';
      sendJson(clientWs, { type: 'error', message });
      closeAll();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Vaani server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});

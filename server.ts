import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';
import {
  USER_ROLES,
  buildVaaniSystemInstruction,
  type UserRole,
} from './src/data/knowledgeBase.ts';
import { validateSqlForRole } from './src/data/sqlSchema.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

let aiClient: GoogleGenAI | null = null;
let liveAiClient: GoogleGenAI | null = null;

function getAi(): GoogleGenAI {
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

function getLiveAi(): GoogleGenAI {
  if (!liveAiClient) {
    liveAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return liveAiClient;
}

let hydrogenQuotaCooldownUntil = 0;

const runPlantSqlDeclaration: FunctionDeclaration = {
  name: 'run_plant_sql',
  description:
    'Executes a read-only SQLite SELECT query against the Pune plant live database (production, downtime, and—only for Plant Manager—inventory).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      sql: {
        type: Type.STRING,
        description: 'Valid SQLite SELECT query to run on the plant database.',
      },
    },
    required: ['sql'],
  },
};

function parseRole(raw: unknown): UserRole {
  if (typeof raw === 'string' && USER_ROLES.includes(raw as UserRole)) {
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
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Accuracy Test endpoint using Gemini 4 Hydrogen + browser-executed SQLite tool loop
  app.post('/api/test-ask', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Gemini API key is missing. Configure GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    try {
      const {
        question,
        role: rawRole,
        modelContent,
        toolResponse,
      } = req.body as {
        question?: string;
        role?: string;
        modelContent?: Content;
        toolResponse?: { id?: string; name: string; response: Record<string, unknown> };
      };

      if (!question || typeof question !== 'string') {
        res.status(400).json({ error: 'Question is required.' });
        return;
      }

      const role = parseRole(rawRole);
      const contents: Content[] = [{ role: 'user', parts: [{ text: question }] }];

      if (modelContent && toolResponse) {
        contents.push(modelContent);
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                id: toolResponse.id,
                name: toolResponse.name,
                response: toolResponse.response,
              },
            },
          ],
        });
      }

      const useFallbackOnly = Date.now() < hydrogenQuotaCooldownUntil;
      const modelsToTry = useFallbackOnly
        ? (['gemini-3.5-flash-lite'] as const)
        : (['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const);

      let response: Awaited<ReturnType<GoogleGenAI['models']['generateContent']>> | undefined;
      let lastErr: unknown;

      for (const modelName of modelsToTry) {
        let switchedToFallback = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            response = await getAi().models.generateContent({
              model: modelName,
              contents,
              config: {
                systemInstruction: buildVaaniSystemInstruction(role),
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                tools: [{ functionDeclarations: [runPlantSqlDeclaration] }],
              },
            });
            break;
          } catch (callErr) {
            lastErr = callErr;
            const msg = callErr instanceof Error ? callErr.message : String(callErr);
            if (
              modelName === 'gemini-4-hydrogen' &&
              (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED'))
            ) {
              hydrogenQuotaCooldownUntil = Date.now() + 5 * 60_000;
              switchedToFallback = true;
              break;
            }
            const isTransient =
              msg.includes('503') ||
              msg.includes('429') ||
              msg.includes('UNAVAILABLE') ||
              msg.includes('RESOURCE_EXHAUSTED');
            if (!isTransient || attempt === 2) {
              break;
            }
            await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          }
        }
        if (response) break;
        if (!switchedToFallback && modelName === modelsToTry[modelsToTry.length - 1]) {
          throw lastErr;
        }
      }
      if (!response) {
        throw lastErr ?? new Error('Empty response from Gemini.');
      }

      const firstCall = response.functionCalls?.[0];
      if (!toolResponse && firstCall && firstCall.name === 'run_plant_sql') {
        const sql =
          typeof (firstCall.args as { sql?: unknown })?.sql === 'string'
            ? (firstCall.args as { sql: string }).sql
            : '';
        res.json({
          status: 'tool_call',
          callId: firstCall.id ?? `call-${Date.now()}`,
          sql,
          modelContent: response.candidates?.[0]?.content,
        });
        return;
      }

      res.json({
        status: 'done',
        answer: (response.text ?? '').trim(),
      });
    } catch (err) {
      console.error('Test ask error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Test evaluation failed.',
      });
    }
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
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    const pendingClientMessages: Array<{
      type: string;
      data?: string;
      text?: string;
      callId?: string;
      result?: Record<string, unknown>;
    }> = [];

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
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          data?: string;
          text?: string;
          callId?: string;
          result?: Record<string, unknown>;
        };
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
        } else if (msg.type === 'sql_response' && msg.callId) {
          liveSession.sendToolResponse({
            functionResponses: [
              {
                id: msg.callId,
                name: 'run_plant_sql',
                response: msg.result ?? { error: 'No SQL result returned.' },
              },
            ],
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
      const session = await getLiveAi().live.connect({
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
          tools: [{ functionDeclarations: [runPlantSqlDeclaration] }],
          systemInstruction: buildVaaniSystemInstruction(role),
        },
        callbacks: {
          onopen: () => {
            // Ready event is emitted once liveSession is assigned below
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;

            if (message.toolCall?.functionCalls) {
              for (const call of message.toolCall.functionCalls) {
                if (call.name === 'run_plant_sql') {
                  const sql =
                    typeof (call.args as { sql?: unknown })?.sql === 'string'
                      ? (call.args as { sql: string }).sql
                      : '';
                  const callId = call.id ?? `sql-${Date.now()}`;
                  const check = validateSqlForRole(sql, role);
                  if (!check.ok && check.blockedByRole) {
                    // Enforce RBAC immediately on server and notify client for transcript
                    sendJson(clientWs, {
                      type: 'sql_blocked',
                      callId,
                      sql,
                      error: check.error,
                    });
                    liveSession?.sendToolResponse({
                      functionResponses: [
                        {
                          id: callId,
                          name: 'run_plant_sql',
                          response: { error: check.error, blocked: true },
                        },
                      ],
                    });
                  } else {
                    // Forward to browser so the in-browser sql.js DB executes it
                    sendJson(clientWs, {
                      type: 'sql_request',
                      callId,
                      sql,
                    });
                  }
                }
              }
            }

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

  const distPath = path.resolve(process.cwd(), 'dist');
  const hasBuiltDist = fs.existsSync(path.join(distPath, 'index.html'));
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start' ||
    (process.env.NODE_ENV !== 'development' && hasBuiltDist);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (!hasBuiltDist) {
      console.warn(`Warning: Built frontend not found at ${distPath}. Run "npm run build" first.`);
    }
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    if (!process.env.GEMINI_API_KEY) {
      console.warn(
        'Warning: GEMINI_API_KEY is not set. Server started, but voice/AI routes require GEMINI_API_KEY.'
      );
    }
    console.log(
      `Vaani server listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});

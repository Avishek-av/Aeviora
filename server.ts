import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createHttpServer } from 'http';
import { fileURLToPath } from 'url';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Load projectId only (verifyIdToken needs zero IAM and works on Starter Tier & user-owned projects)
function loadFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return typeof raw.projectId === 'string' && raw.projectId && raw.projectId !== 'remixed-project-id'
      ? raw.projectId
      : null;
  } catch {
    return null;
  }
}

const firebaseProjectId = loadFirebaseProjectId();
const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;
const adminAuth = adminApp ? getAuth(adminApp) : null;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// In-memory sliding-window rate limiter keyed by verified Firebase UID
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = 10;
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(uid: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = rateBuckets.get(uid) ?? [];
  const active = existing.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (active.length >= RATE_MAX_REQUESTS) {
    const oldest = active[0];
    const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - oldest)) / 1000));
    rateBuckets.set(uid, active);
    return { allowed: false, retryAfterSec };
  }
  active.push(now);
  rateBuckets.set(uid, active);
  return { allowed: true, retryAfterSec: 0 };
}

// Cleanup stale buckets periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, timestamps] of rateBuckets.entries()) {
    const kept = timestamps.filter((ts) => now - ts < RATE_WINDOW_MS);
    if (kept.length === 0) rateBuckets.delete(key);
    else rateBuckets.set(key, kept);
  }
}, 5 * 60 * 1000).unref();

interface AuthenticatedRequest extends Request {
  verifiedUid?: string;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (!adminAuth) {
    res.status(503).json({
      error: 'Authentication verifier is not initialized. Please check Firebase setup.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Please sign in to run an AI symptom check.',
    });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    res.status(401).json({
      error: 'Invalid sign-in session. Please sign in again.',
    });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.uid) {
      res.status(401).json({ error: 'Unable to verify user identity.' });
      return;
    }
    req.verifiedUid = decoded.uid;
    next();
  } catch {
    res.status(401).json({
      error: 'Your session expired or could not be verified. Please sign in again.',
    });
  }
}

// Deterministic red-flag pre-screen executed BEFORE calling any LLM
const CRISIS_PATTERNS = [
  /\bsuicid/i,
  /\bkill\s+myself\b/i,
  /\bend\s+my\s+life\b/i,
  /\bwant\s+to\s+die\b/i,
  /\bself[\s-]?harm\b/i,
  /\bhurt\s+myself\b/i,
  /\boverdose\b/i,
];

const MEDICAL_EMERGENCY_PATTERNS = [
  /\bchest\s+(pain|pressure|tightness|crushing)\b/i,
  /\bcan'?t\s+breathe\b/i,
  /\bdifficulty\s+breathing\b/i,
  /\bsevere\s+shortness\s+of\s+breath\b/i,
  /\bfacial\s+droop\b/i,
  /\bslurred\s+speech\b/i,
  /\bone[\s-]?sided\s+weakness\b/i,
  /\bstroke\b/i,
  /\buncontrolled\s+bleed/i,
  /\bcoughing\s+up\s+blood\b/i,
  /\banaphylax/i,
  /\bthroat\s+(closing|swelling)\b/i,
  /\bloss\s+of\s+consciousness\b/i,
  /\bpassed\s+out\b/i,
  /\bunconscious\b/i,
  /\bseizure\b/i,
];

function runEmergencyPreScreen(text: string): 'mental_crisis' | 'medical_emergency' | null {
  if (CRISIS_PATTERNS.some((rx) => rx.test(text))) return 'mental_crisis';
  if (MEDICAL_EMERGENCY_PATTERNS.some((rx) => rx.test(text))) return 'medical_emergency';
  return null;
}

const NEPAL_EMERGENCY_NOTE =
  'In Nepal: call 102 for Ambulance, 100 for Police, 101 for Fire, 103 for Traffic Police, 1166 for the 24/7 National Suicide Prevention Helpline (Lagankhel Mental Hospital / TPO Nepal), or 1660-01-02005 for toll-free Psychosocial Support.';

const TRIAGE_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    urgencyLevel: {
      type: 'string',
      enum: ['emergency', 'urgent_care', 'same_day_telehealth', 'routine_visit', 'self_care'],
      description: 'Conservative clinical triage urgency classification.',
    },
    urgencyLabel: {
      type: 'string',
      description: 'Short plain-language urgency heading.',
    },
    headline: {
      type: 'string',
      description: 'Concise 1-sentence guidance statement without claiming a diagnosis.',
    },
    summary: {
      type: 'string',
      description: 'Empathetic, cautious 2-4 sentence care navigation summary.',
    },
    recommendedSpecialty: {
      type: 'string',
      enum: ['Primary Care', 'Mental Health', 'Cardiology', 'Dermatology', 'Pediatrics'],
      description: 'Best matching specialty from the portal directory.',
    },
    uncertaintyNote: {
      type: 'string',
      description: 'Clear note about what information is missing or uncertain and why clinician evaluation matters.',
    },
    possibleConsiderations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 4 non-diagnostic topics to discuss with a licensed clinician.',
    },
    redFlags: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 4 warning signs requiring immediate emergency care.',
    },
    selfCareSteps: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 4 general comfort or monitoring steps while awaiting professional review.',
    },
    followUpQuestions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 3 clarifying questions to share with a clinician.',
    },
    disclaimer: {
      type: 'string',
      description: 'Clear educational non-diagnostic disclaimer with Nepal emergency guidance.',
    },
  },
  required: [
    'urgencyLevel',
    'urgencyLabel',
    'headline',
    'summary',
    'recommendedSpecialty',
    'uncertaintyNote',
    'possibleConsiderations',
    'redFlags',
    'selfCareSteps',
    'followUpQuestions',
    'disclaimer',
  ],
};

const TRIAGE_SYSTEM_INSTRUCTION = `You are a conservative, empathetic care-navigation assistant inside Clearpath Health serving users in Nepal.

Strict clinical safety rules:
1. NEVER diagnose a condition or state "you have [disease]". Frame possibleConsiderations strictly as "topics to discuss with a clinician".
2. NEVER prescribe medications, recommend specific drug dosages, or tell a patient to stop prescribed treatment.
3. Handle uncertainty CONSERVATIVELY: if symptoms are vague, incomplete, unusual, worsening, affect vulnerable groups (children, older adults, pregnancy), or could overlap with serious conditions, DO NOT classify as "self_care"—escalate to "same_day_telehealth", "urgent_care", or "emergency" and clearly explain the uncertainty in uncertaintyNote.
4. Immediately classify life-threatening or crisis signs as "emergency".
5. Include Nepal-specific emergency context in the disclaimer: ${NEPAL_EMERGENCY_NOTE}
6. Map symptoms to one specialty: "Primary Care", "Mental Health", "Cardiology", "Dermatology", "Pediatrics".
7. Keep arrays strictly bounded: max 4 items in possibleConsiderations, redFlags, selfCareSteps; max 3 in followUpQuestions.
8. Return strictly valid JSON matching the schema.`;

const ALLOWED_SEVERITIES = new Set(['mild', 'moderate', 'severe']);
const ALLOWED_DURATIONS = new Set(['just_started', 'days', 'weeks', 'months']);
const ALLOWED_SPECIALTIES = new Set([
  'Primary Care',
  'Mental Health',
  'Cardiology',
  'Dermatology',
  'Pediatrics',
]);
const ALLOWED_URGENCY = new Set([
  'emergency',
  'urgent_care',
  'same_day_telehealth',
  'routine_visit',
  'self_care',
]);

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeStringArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

async function runTriageWithRetry(prompt: string, attempt = 0): Promise<string> {
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: TRIAGE_SYSTEM_INSTRUCTION,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: TRIAGE_RESPONSE_SCHEMA,
      },
      generation_config: {
        thinking_level: 'low',
      },
    });
    const output = interaction.output_text?.trim();
    if (!output) {
      throw new Error('Empty triage output');
    }
    return output;
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (attempt < 1 && (status === 429 || status === 503 || status === 500)) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return runTriageWithRetry(prompt, attempt + 1);
    }
    throw err;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      authVerifierReady: Boolean(adminAuth),
      triageConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post(
    '/api/triage',
    requireFirebaseAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = req.verifiedUid!;
        const rate = checkRateLimit(uid);
        if (!rate.allowed) {
          res.setHeader('Retry-After', String(rate.retryAfterSec));
          res.status(429).json({
            error: `You have reached the symptom check limit. Please wait ${rate.retryAfterSec} seconds before trying again.`,
          });
          return;
        }

        const body = req.body ?? {};
        const symptoms = sanitizeString(body.symptoms, 1200);
        const area = sanitizeString(body.area, 80) || 'General';
        const duration = sanitizeString(body.duration, 32);
        const severity = sanitizeString(body.severity, 32);
        const ageGroup = sanitizeString(body.ageGroup, 40) || 'Adult';
        const additionalContext = sanitizeString(body.additionalContext, 600);

        if (symptoms.length < 5) {
          res.status(400).json({
            error: 'Please describe your symptoms in at least a few words so triage can help.',
          });
          return;
        }

        const safeDuration = ALLOWED_DURATIONS.has(duration) ? duration : 'days';
        const safeSeverity = ALLOWED_SEVERITIES.has(severity) ? severity : 'moderate';

        // 1. Deterministic pre-screen runs BEFORE calling the LLM
        const combinedText = `${symptoms} ${additionalContext}`;
        const emergencyMatch = runEmergencyPreScreen(combinedText);

        if (emergencyMatch === 'mental_crisis') {
          res.json({
            result: {
              urgencyLevel: 'emergency',
              urgencyLabel: 'Immediate Crisis Support Needed',
              headline: 'You do not have to carry this alone—please reach out for immediate human support right now.',
              summary:
                'Your description includes language indicating severe emotional distress or risk of self-harm. Online triage cannot provide crisis care. Contact a free, confidential 24/7 helpline or emergency service immediately.',
              recommendedSpecialty: 'Mental Health',
              uncertaintyNote:
                'This safety screen triggered automatically before AI analysis to prioritize your immediate wellbeing.',
              possibleConsiderations: [
                'Stay near someone you trust if possible while reaching out.',
                'Move away from anything that could cause harm.',
              ],
              redFlags: [
                'Call 1166 (National Suicide Prevention Helpline — 24/7, free & confidential in Nepal).',
                'Call 1660-01-02005 (Toll-Free Psychosocial Support Helpline — Nepal Telecom).',
                'Call 102 (Ambulance) or 100 (Nepal Police) if in immediate danger.',
              ],
              selfCareSteps: [
                'Take slow, steady breaths and stay connected with a trusted friend, family member, or counselor.',
                'Go to the nearest hospital emergency department if you cannot stay safe.',
              ],
              followUpQuestions: [
                'Is there a trusted person nearby who can stay with you right now?',
              ],
              disclaimer: `Automated safety escalation (non-diagnostic). ${NEPAL_EMERGENCY_NOTE}`,
              preScreened: true,
            },
          });
          return;
        }

        if (emergencyMatch === 'medical_emergency') {
          res.json({
            result: {
              urgencyLevel: 'emergency',
              urgencyLabel: 'Seek Emergency Medical Care Now',
              headline: 'Your description includes potential emergency warning signs that require immediate in-person evaluation.',
              summary:
                'Because this symptom check detected possible life-threatening indicators, online triage paused automated suggestions. Do not wait for a routine video visit—contact emergency services or go to the nearest hospital emergency room right away.',
              recommendedSpecialty: area.includes('Heart') ? 'Cardiology' : 'Primary Care',
              uncertaintyNote:
                'This safety alert triggered automatically from symptom keywords to ensure conservative escalation; a physician must evaluate you in person.',
              possibleConsiderations: [
                'Do not drive yourself if you feel faint, dizzy, or short of breath.',
                'Share exact onset time and current medications with emergency responders.',
              ],
              redFlags: [
                'Call 102 for Ambulance Service in Nepal immediately.',
                'Call 100 for Nepal Police rescue assistance if needed.',
                'Call 103 for Traffic Police if related to a road accident.',
              ],
              selfCareSteps: [
                'Rest in a safe position while waiting for emergency transport.',
                'Keep your phone line open for emergency dispatchers.',
              ],
              followUpQuestions: [
                'When did these symptoms start, and are they getting worse right now?',
              ],
              disclaimer: `Automated safety escalation (non-diagnostic). ${NEPAL_EMERGENCY_NOTE}`,
              preScreened: true,
            },
          });
          return;
        }

        // 2. Stateless Gemini evaluation (no symptom text logged!)
        if (!process.env.GEMINI_API_KEY) {
          res.status(503).json({
            error: 'AI triage is currently unavailable because the server API key is not configured.',
          });
          return;
        }

        const durationLabels: Record<string, string> = {
          just_started: 'Less than 24 hours',
          days: '1 to 7 days',
          weeks: '1 to 4 weeks',
          months: 'More than a month',
        };

        const structuredPrompt = [
          `Patient Intake (de-identified):`,
          `- Age group: ${ageGroup}`,
          `- Primary area: ${area}`,
          `- Reported severity: ${safeSeverity}`,
          `- Duration: ${durationLabels[safeDuration]}`,
          `- Description: ${symptoms}`,
          additionalContext ? `- Extra context: ${additionalContext}` : '',
          `Provide conservative, non-diagnostic care navigation JSON with uncertaintyNote.`,
        ]
          .filter(Boolean)
          .join('\n');

        const rawJson = await runTriageWithRetry(structuredPrompt);
        const parsed = JSON.parse(rawJson);

        let urgencyLevel = ALLOWED_URGENCY.has(parsed.urgencyLevel)
          ? parsed.urgencyLevel
          : 'same_day_telehealth';

        // Conservative safety floor: never downgrade severe symptoms or young children to self_care
        if (
          urgencyLevel === 'self_care' &&
          (safeSeverity === 'severe' || ageGroup.startsWith('Child'))
        ) {
          urgencyLevel = 'same_day_telehealth';
        }

        const normalized = {
          urgencyLevel,
          urgencyLabel: sanitizeString(parsed.urgencyLabel, 120) || 'Clinician Review Recommended',
          headline:
            sanitizeString(parsed.headline, 240) ||
            'Please discuss these symptoms with a licensed clinician for personalized guidance.',
          summary: sanitizeString(parsed.summary, 1200),
          recommendedSpecialty: ALLOWED_SPECIALTIES.has(parsed.recommendedSpecialty)
            ? parsed.recommendedSpecialty
            : 'Primary Care',
          uncertaintyNote:
            sanitizeString(parsed.uncertaintyNote, 400) ||
            'Online triage cannot examine you physically or rule out underlying conditions. When in doubt, consult a qualified clinician.',
          possibleConsiderations: sanitizeStringArray(parsed.possibleConsiderations, 4, 240),
          redFlags: sanitizeStringArray(parsed.redFlags, 4, 240),
          selfCareSteps: sanitizeStringArray(parsed.selfCareSteps, 4, 240),
          followUpQuestions: sanitizeStringArray(parsed.followUpQuestions, 3, 240),
          disclaimer:
            sanitizeString(parsed.disclaimer, 360) ||
            `Educational triage guidance only — not a medical diagnosis. ${NEPAL_EMERGENCY_NOTE}`,
          preScreened: false,
        };

        res.json({ result: normalized });
      } catch (err) {
        // Log only status/safe tag — never log symptom text or user identifiers
        const status = (err as { status?: number })?.status;
        console.error('Triage request failed', { status: status ?? 500 });
        const httpStatus =
          typeof status === 'number' && status >= 400 && status < 600 ? status : 500;
        const clientMessage =
          httpStatus === 429
            ? 'The triage service is temporarily busy. Please wait a moment and try again.'
            : httpStatus === 403 || httpStatus === 401
            ? 'Unable to authorize the triage request. Please verify the API key in Settings > Secrets.'
            : 'Unable to complete symptom triage right now. Please consult a clinician or call 102 in an emergency.';
        res.status(httpStatus).json({ error: clientMessage });
      }
    }
  );

  const httpServer = createHttpServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Clearpath Health server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'unknown');
  process.exit(1);
});

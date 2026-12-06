import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_CATEGORIES = [
  'Groceries',
  'Dining',
  'Housing',
  'Utilities',
  'Transport',
  'Travel',
  'Shopping',
  'Health',
  'Entertainment',
  'Subscriptions',
  'Gifts',
  'Other',
];

const VALID_CURRENCIES = [
  'EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'SEK', 'NOK', 'DKK', 'INR', 'SGD', 'NZD',
];

// ============================================================================
// Firebase ID Token Cryptographic Verification (Google Public X.509 Certs)
// ============================================================================

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> | null = null;
let certsExpiresAt = 0;

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && now < certsExpiresAt) {
    return cachedCerts;
  }

  const resp = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) {
    throw new Error('Unable to fetch Google Auth verification certificates.');
  }

  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 21600) : 3600;

  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

function base64UrlDecode(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

interface VerifiedFirebaseToken {
  uid: string;
  email?: string;
  emailVerified: boolean;
}

async function verifyFirebaseIdToken(
  token: string,
  expectedProjectId: string
): Promise<VerifiedFirebaseToken> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token signing algorithm.');
  }

  let certs = await getGooglePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Unknown signing key identifier.');
  }

  const signedContent = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = base64UrlDecode(signatureB64);
  const isValidSig = crypto.verify('RSA-SHA256', signedContent, certPem, signature);
  if (!isValidSig) {
    throw new Error('Invalid token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== expectedProjectId) {
    throw new Error('Token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error('Token issuer mismatch.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Authentication token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issue time.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid token subject.');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    emailVerified: payload.email_verified === true,
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (IS_PROD && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  const firebaseProjectId =
    (process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '').trim();

  // Require a valid, email-verified Firebase ID token on protected backend routes
  const requireVerifiedFirebaseAuth = async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token || !firebaseProjectId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    try {
      const verified = await verifyFirebaseIdToken(token, firebaseProjectId);
      if (!verified.emailVerified) {
        return res
          .status(403)
          .json({ error: 'Please verify your email address before using this feature.' });
      }
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication session.' });
    }
  };

  // Live FX rate proxy using Frankfurter API (authenticated)
  app.get('/api/fx-rate', requireVerifiedFirebaseAuth, async (req, res) => {
    const from = String(req.query.from || '').toUpperCase().trim();
    const to = String(req.query.to || '').toUpperCase().trim();

    if (!VALID_CURRENCIES.includes(from) || !VALID_CURRENCIES.includes(to)) {
      return res.status(400).json({ error: 'Unsupported currency code.' });
    }
    if (from === to) {
      return res.json({ from, to, rate: 1, date: new Date().toISOString().slice(0, 10) });
    }

    try {
      const fxResponse = await fetch(
        `https://api.frankfurter.app/latest?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (!fxResponse.ok) {
        throw new Error(`FX API returned status ${fxResponse.status}`);
      }
      const fxData = (await fxResponse.json()) as {
        rates?: Record<string, number>;
        date?: string;
      };
      const rate = fxData.rates?.[to];
      if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
        throw new Error(`No exchange rate returned for ${from} to ${to}`);
      }
      return res.json({
        from,
        to,
        rate: Number(rate.toFixed(6)),
        date: fxData.date || new Date().toISOString().slice(0, 10),
      });
    } catch (err) {
      const message =
        !IS_PROD && err instanceof Error
          ? err.message
          : 'Failed to fetch live exchange rate. Please enter a rate manually.';
      return res.status(502).json({ error: message });
    }
  });

  // AI Bank Statement Parser (authenticated PDF / CSV -> Structured JSON via Gemini)
  app.post('/api/parse-statement', requireVerifiedFirebaseAuth, async (req, res) => {
    try {
      const { fileName, mimeType, base64Data, textContent, baseCurrency } = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
        textContent?: string;
        baseCurrency?: string;
      };

      const allowedMimeTypes = ['application/pdf', 'text/csv'];
      const cleanMime = typeof mimeType === 'string' && allowedMimeTypes.includes(mimeType)
        ? mimeType
        : null;
      if (!cleanMime) {
        return res.status(400).json({ error: 'Only PDF and CSV statements are supported.' });
      }

      const safeFileName = String(fileName || 'statement')
        .replace(/[\r\n\t\x00-\x1f]/g, ' ')
        .trim()
        .slice(0, 80);

      const targetCurrency = VALID_CURRENCIES.includes(String(baseCurrency || '').toUpperCase())
        ? String(baseCurrency).toUpperCase()
        : 'EUR';

      if (cleanMime === 'application/pdf') {
        if (typeof base64Data !== 'string' || base64Data.length === 0 || base64Data.length > 14_000_000) {
          return res.status(400).json({ error: 'Invalid or oversized PDF statement payload.' });
        }
      } else if (typeof textContent !== 'string' || textContent.trim().length === 0) {
        return res.status(400).json({ error: 'No CSV statement content was provided.' });
      }

      const ai = getGeminiClient();
      const todayIso = new Date().toISOString().slice(0, 10);

      const promptText = `Extract all expense/debit transactions from the uploaded bank or credit card statement (${safeFileName}).
Rules:
1. Return ONLY outgoing purchases/expenses (ignore incoming salary, refunds, or balance summary rows unless clearly an expense; flag internal transfers or credit card bill payments with isLikelyTransfer: true so the user can review/ignore them).
2. Normalize every date to YYYY-MM-DD (if the year is omitted, infer from statement header or default to ${todayIso.slice(0, 4)}).
3. Normalize every amount to a positive decimal number (no minus signs, no currency symbols).
4. Detect the 3-letter ISO currency code from the statement; if unclear, default to ${targetCurrency}. Allowed currencies: ${VALID_CURRENCIES.join(', ')}.
5. Clean merchant/description names to concise, human-readable titles (max 80 chars, remove noisy terminal IDs).
6. Assign suggestedCategory strictly from: ${VALID_CATEGORIES.join(', ')}.`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (cleanMime === 'application/pdf' && base64Data) {
        parts.push({
          inlineData: {
            mimeType: 'application/pdf',
            data: base64Data,
          },
        });
        parts.push({ text: promptText });
      } else {
        const csvSlice = String(textContent || '').slice(0, 120000);
        parts.push({
          text: `${promptText}\n\nStatement Content:\n${csvSlice}`,
        });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction:
            'You are a precise financial document parser for DuoSpend. Extract structured transaction line items accurately without fabricating entries.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              items: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    date: {
                      type: Type.STRING,
                      description: 'Transaction date in YYYY-MM-DD format.',
                    },
                    title: {
                      type: Type.STRING,
                      description: 'Cleaned merchant name or expense description.',
                    },
                    amount: {
                      type: Type.NUMBER,
                      description: 'Positive numeric transaction amount.',
                    },
                    currency: {
                      type: Type.STRING,
                      description: '3-letter ISO currency code (e.g., EUR, USD, GBP).',
                    },
                    suggestedCategory: {
                      type: Type.STRING,
                      description: 'Best matching spending category.',
                    },
                    isLikelyTransfer: {
                      type: Type.BOOLEAN,
                      description: 'True if this looks like an internal transfer or credit card payment.',
                    },
                  },
                  required: ['date', 'title', 'amount', 'currency', 'suggestedCategory', 'isLikelyTransfer'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const rawText = (response.text ?? '{"items":[]}').trim();
      const parsed = JSON.parse(rawText) as {
        items?: Array<{
          date?: string;
          title?: string;
          amount?: number;
          currency?: string;
          suggestedCategory?: string;
          isLikelyTransfer?: boolean;
        }>;
      };

      const sanitizedItems = (parsed.items || [])
        .filter((item) => typeof item.amount === 'number' && Number.isFinite(item.amount) && Math.abs(item.amount) > 0)
        .map((item, idx) => {
          const cleanDate =
            typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date.trim())
              ? item.date.trim()
              : todayIso;
          const cleanCurrency = VALID_CURRENCIES.includes(String(item.currency || '').toUpperCase())
            ? String(item.currency).toUpperCase()
            : targetCurrency;
          const cleanCategory = VALID_CATEGORIES.includes(String(item.suggestedCategory || ''))
            ? String(item.suggestedCategory)
            : 'Other';
          const cleanTitle = String(item.title || 'Untitled Expense').trim().slice(0, 120) || 'Untitled Expense';

          return {
            id: `stage_${Date.now()}_${idx}`,
            date: cleanDate,
            title: cleanTitle,
            amount: Number(Math.abs(item.amount!).toFixed(2)),
            currency: cleanCurrency,
            category: cleanCategory,
            isLikelyTransfer: Boolean(item.isLikelyTransfer),
          };
        });

      return res.json({ items: sanitizedItems });
    } catch (err) {
      console.error('Statement parse error:', err);
      const message =
        !IS_PROD && err instanceof Error
          ? err.message
          : 'Failed to parse bank statement. Please try again.';
      return res.status(500).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DuoSpend server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

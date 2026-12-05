import 'dotenv/config';
import express from 'express';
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
  app.use(express.json({ limit: '15mb' }));

  // Live FX rate proxy using Frankfurter API so browser CSP/CORS never blocks lookups
  app.get('/api/fx-rate', async (req, res) => {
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
      const message = err instanceof Error ? err.message : 'Failed to fetch live exchange rate';
      return res.status(502).json({ error: message });
    }
  });

  // AI Bank Statement Parser (PDF / CSV -> Structured JSON line items via Gemini)
  app.post('/api/parse-statement', async (req, res) => {
    try {
      const { fileName, mimeType, base64Data, textContent, baseCurrency } = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
        textContent?: string;
        baseCurrency?: string;
      };

      const targetCurrency = VALID_CURRENCIES.includes(String(baseCurrency || '').toUpperCase())
        ? String(baseCurrency).toUpperCase()
        : 'EUR';

      if (!base64Data && !textContent) {
        return res.status(400).json({ error: 'No statement file content was provided.' });
      }

      const ai = getGeminiClient();
      const todayIso = new Date().toISOString().slice(0, 10);

      const promptText = `Extract all expense/debit transactions from the uploaded bank or credit card statement (${fileName || 'statement'}).
Rules:
1. Return ONLY outgoing purchases/expenses (ignore incoming salary, refunds, or balance summary rows unless clearly an expense; flag internal transfers or credit card bill payments with isLikelyTransfer: true so the user can review/ignore them).
2. Normalize every date to YYYY-MM-DD (if the year is omitted, infer from statement header or default to ${todayIso.slice(0, 4)}).
3. Normalize every amount to a positive decimal number (no minus signs, no currency symbols).
4. Detect the 3-letter ISO currency code from the statement; if unclear, default to ${targetCurrency}. Allowed currencies: ${VALID_CURRENCIES.join(', ')}.
5. Clean merchant/description names to concise, human-readable titles (max 80 chars, remove noisy terminal IDs).
6. Assign suggestedCategory strictly from: ${VALID_CATEGORIES.join(', ')}.`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (mimeType === 'application/pdf' && base64Data) {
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
      const message = err instanceof Error ? err.message : 'Failed to parse bank statement.';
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

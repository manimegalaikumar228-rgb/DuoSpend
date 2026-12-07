# DuoSpend — Vercel & Firebase Deployment Guide

This guide covers deploying DuoSpend from Git to **Vercel** (with serverless `/api/*` support) and configuring your **Firebase** project for your custom domain, Vercel preview domains, and terminal-based Firestore rules deployment.

---

## 1. Configure Environment Variables in Vercel

Never put real API keys in `.env.example` or commit `.env` to Git. Instead, open **Vercel Dashboard → Your Project → Settings → Environment Variables** and add these variables for **Production** and **Preview**:

| Variable | Scope | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Production, Preview (Server-only) | Private Gemini API key used strictly inside `/api/parse-statement` |
| `VITE_FIREBASE_API_KEY` | Production, Preview | Firebase Web SDK API key (public client identifier) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Production, Preview | `<your-project-id>.firebaseapp.com` (no `https://`) |
| `VITE_FIREBASE_PROJECT_ID` | Production, Preview | Your Firebase project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Production, Preview | `<your-project-id>.firebasestorage.app` (or `.appspot.com`) |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Production, Preview | Firebase messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Production, Preview | Firebase web app ID |
| `VITE_FIREBASE_DATABASE_ID` | Production, Preview (Optional) | Leave blank or set `(default)` unless using a named Firestore database |

> **Tip:** After adding or updating any environment variable in Vercel, trigger a **Redeploy** so both the Vite build and serverless functions pick up the latest values.

---

## 2. Authorize Domains in Firebase Console

Open **Firebase Console → Authentication → Settings → Authorized domains → Add domain** and add each bare hostname (no `https://` or trailing `/`):

1. **Your custom production domain** (e.g., `duospend.yourdomain.com` and/or `yourdomain.com`)
2. **Your stable Vercel production domain** (e.g., `duospend.vercel.app`)
3. **Optional staging subdomain for previews** (e.g., `staging.yourdomain.com` assigned to a staging Git branch in Vercel → Domains)
4. **AI Studio preview domains** (if you also test inside AI Studio)

> **Security Note on Vercel Preview Domains:** Never add the bare root domain `vercel.app` to Firebase Authorized Domains—that would allow unrelated third-party `*.vercel.app` sites to initiate OAuth against your Firebase project. For one-off PR preview URLs (`yourapp-git-branch-user.vercel.app`), either test on your fixed staging domain or use the **Copy** button shown in DuoSpend's sign-in error banner to temporarily authorize that exact hostname.

Also confirm under **Authentication → Sign-in method** that both **Google** and **Email/Password** are enabled.

---

## 3. Restrict Your Firebase Browser API Key (Google Cloud Console)

Open **Google Cloud Console → APIs & Services → Credentials**, select your Firebase browser API key (`VITE_FIREBASE_API_KEY`), and configure:

- **Application restrictions → Websites (HTTP referrers)**:
  - `https://yourdomain.com/*`
  - `https://*.yourdomain.com/*` (if using subdomains like `staging.yourdomain.com`)
  - `https://your-project.vercel.app/*`
- **API restrictions → Restrict key**:
  - Allow only the Firebase services DuoSpend uses (**Identity Toolkit API**, **Token Service API**, **Cloud Firestore API**, **Firebase Installations API**).
  - Do **not** allow the **Generative Language API** on this browser key (keep Gemini exclusively on your server-side `GEMINI_API_KEY`).

---

## 4. Deploy Firestore Security Rules & Composite Indexes from Terminal

`firebase.json` and `firestore.indexes.json` are configured in the project root so you can deploy both the hardened `firestore.rules` and all required compound query indexes directly from your terminal:

```bash
# 1. Sign in to Firebase CLI once
npx firebase-tools login

# 2. Link this repo to your Firebase project (select your project ID when prompted)
npx firebase-tools use --add

# 3. Lint rules locally before publishing
npx eslint firestore.rules

# 4. Deploy both Firestore security rules and composite indexes
npm run firebase:deploy:firestore
```

Or deploy rules only without saving a `.firebaserc` alias:

```bash
npx firebase-tools deploy --only firestore --project <your-firebase-project-id>
```

> Please review `firestore.rules` before sharing the app broadly to confirm the access rules match your project requirements.

---

## 5. Deploy to Vercel via Git

1. Push your updated repository (`vercel.json`, `api/index.ts`, `server/apiApp.ts`, `firebase.json`, `firestore.indexes.json`) to GitHub.
2. Vercel automatically detects **Vite** via `vercel.json`:
   - Builds the React SPA into `dist/` (`npm run build`).
   - Deploys `api/index.ts` as a serverless function handling `/api/firebase-config`, `/api/fx-rate`, and `/api/parse-statement` (with up to 60s execution timeout).
   - Serves security headers and `Cross-Origin-Opener-Policy: same-origin-allow-popups` so Google Sign-In popups work cleanly.
3. **Serverless upload size note**: Vercel caps serverless request payloads at ~4.5 MB, so keep PDF bank statements under ~3 MB (or upload CSV exports) when using the AI Statement Inbox on Vercel.

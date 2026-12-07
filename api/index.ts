import { createApiApp } from '../server/apiApp.ts';

// Vercel Serverless Function entry point (do not call app.listen here)
const app = createApiApp();

export default app;

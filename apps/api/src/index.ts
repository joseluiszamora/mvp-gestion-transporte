import express from 'express';
import { createRuntimeApp } from './runtime.js';

const app = express();
app.disable('x-powered-by');
if (process.env.VERCEL === '1' || process.env.TRUST_PROXY === '1') {
  app.set('trust proxy', 1);
}
app.use(createRuntimeApp());

export default app;

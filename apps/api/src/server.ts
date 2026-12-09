import { createRuntimeApp } from './runtime.js';

const host = process.env.API_HOST ?? '127.0.0.1';
const port = Number(process.env.API_PORT ?? '3000');

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('API_PORT debe ser un entero entre 1 y 65535.');
}

const app = createRuntimeApp();

app.listen(port, host, () => {
  console.info(`API disponible en http://${host}:${port}`);
});

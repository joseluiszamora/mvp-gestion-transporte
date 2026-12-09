import type { IncomingMessage, ServerResponse } from 'node:http';
import { createRuntimeApp } from './runtime.js';

export { createApp } from './create-app.js';

let runtimeApp: ReturnType<typeof createRuntimeApp> | undefined;

export default function handler(request: IncomingMessage, response: ServerResponse) {
  runtimeApp ??= createRuntimeApp();
  runtimeApp(request, response);
}

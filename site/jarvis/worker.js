// Le modèle tourne dans ce worker pour que l'écran reste fluide pendant qu'il réfléchit.
import { WebWorkerMLCEngineHandler } from './web-llm.js';

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = msg => handler.onmessage(msg);

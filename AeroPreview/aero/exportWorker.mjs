// Receive the selected session and confirmed cuts from the main process.
// Exit after the batch so the worker does not retain a second library in memory.
import { parentPort, workerData } from 'node:worker_threads';
import { createLibrary } from './library.mjs';

const { output, job } = workerData;
const api = createLibrary(output);
const results = await api.runExport(job, (done, total) => parentPort.postMessage({ done, total }));
parentPort.postMessage({ results });

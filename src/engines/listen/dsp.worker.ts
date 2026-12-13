/// <reference lib="webworker" />
import { DspEngine } from './engine';
import type { CaptureChunk, FromWorker, ToWorker } from './protocol';

/** Worker de DSP (ADR 0010): recibe los trozos del worklet y devuelve ventanas analizadas. */
const scope = self as unknown as DedicatedWorkerGlobalScope;
let engine: DspEngine | null = null;

function send(message: FromWorker, transfer: Transferable[] = []): void {
  scope.postMessage(message, transfer);
}

scope.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  switch (message.type) {
    case 'init': {
      engine = new DspEngine(message.inputRate, message.config, message.harmonics);
      message.port.onmessage = (chunk: MessageEvent<CaptureChunk>) => {
        if (!engine) return;
        for (const frame of engine.process(chunk.data)) {
          send({ type: 'frame', frame }, [frame.chroma.buffer, frame.pitches.buffer]);
        }
      };
      send({ type: 'ready', analysisRate: engine.analysisRate });
      break;
    }
    case 'config':
      engine?.configure(message.config, message.harmonics);
      break;
    case 'record': {
      if (!engine) break;
      if (message.on) engine.startRecording();
      else {
        const recording = engine.stopRecording();
        if (recording) send({ type: 'recording', ...recording }, [recording.samples.buffer]);
      }
      break;
    }
    case 'reference':
      engine?.addReference(message.notes);
      break;
    case 'reference-clear':
      engine?.clearReference();
      break;
  }
};

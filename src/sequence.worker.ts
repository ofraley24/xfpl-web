// Runs the transfer-sequence search off the page's own thread, so the page stays responsive while it plans.
import { planSequence, type SeqInput } from "./sequence";

self.onmessage = (e: MessageEvent<SeqInput>) => (self as unknown as Worker).postMessage(planSequence(e.data));

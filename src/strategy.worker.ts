// Runs the joint transfer and chip plan off the page's own thread; each step is sent as soon as it is known.
import { planStrategy, type StrategyInput } from "./strategy";

self.onmessage = (e: MessageEvent<StrategyInput>) => { planStrategy(e.data, (s) => (self as unknown as Worker).postMessage(s)); };

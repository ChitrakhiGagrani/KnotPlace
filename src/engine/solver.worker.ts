import { SolverInput, solveSeating } from './solverCore';

self.onmessage = (e: MessageEvent<SolverInput>) => {
  const output = solveSeating(e.data);
  self.postMessage(output);
};

import { useEffect, useRef, useState } from 'react';
import { MODEL, connect, download } from '../import/ollama';
import { useAction } from './useAction';

/** Finds Ollama on this computer and runs long jobs with it, one at a time, that Stop can end. */
export function useOllama() {
  const [found, setFound] = useState(null); // null until we look, which may make the browser ask for permission
  const [model, setModel] = useState('');
  const [step, setStep] = useState('');
  const { busy, error, run } = useAction();
  const stopper = useRef(null);
  useEffect(() => () => stopper.current?.abort(), []);

  /** The model to use, or '' when something still has to be set up. */
  const look = async () => {
    const now = await connect();
    setFound(now);
    const use = now.models.includes(model) ? model : (now.models.find((m) => m === MODEL) ?? now.models[0] ?? '');
    setModel(use);
    return use;
  };
  const work = (job) =>
    run(async () => {
      stopper.current = new AbortController();
      const { signal } = stopper.current;
      try {
        await job(signal);
      } catch (e) {
        if (signal.aborted) return;
        throw e instanceof TypeError ? new Error('Ollama stopped answering. Check that it’s still open, then try again.') : e;
      } finally {
        setStep('');
      }
    });
  const get = () =>
    work(async (signal) => {
      setStep('Downloading…');
      await download(MODEL, (part) => setStep(`Downloading… ${Math.floor(part * 100)}%`), signal);
      await look();
    });
  return { found, model, setModel, step, setStep, busy, error, look, work, get, stop: () => stopper.current?.abort() };
}

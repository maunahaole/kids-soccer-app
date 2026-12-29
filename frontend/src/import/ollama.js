// Talks to Ollama (https://ollama.com) on this same computer. Nothing here goes to our server or anyone else's.
const OLLAMA = 'http://127.0.0.1:11434';

/** The smallest Gemma 4. It reads text and pictures, and fits in the memory of an ordinary computer. */
export const MODEL = 'gemma4:e2b';

// fetch fails with a TypeError when nothing answers. Only here does that mean Ollama, so only here is it called that.
const gone = (e) => {
  throw e instanceof TypeError ? new Error('Ollama stopped answering. Check that it’s still open, then try again.') : e;
};

const call = (path, body, signal) =>
  fetch(OLLAMA + path, { signal, ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }).catch(gone);

/** { state: 'ready', models }, 'off' when Ollama isn't there, or 'blocked' when it won't answer this website. */
export async function connect() {
  try {
    const { models } = await (await call('/api/tags')).json();
    // A cloud model would send the file to someone else's computer.
    const here = models.filter((m) => !m.remote_host && !m.remote_model && !m.name.endsWith('cloud'));
    return { state: 'ready', models: here.map((m) => m.name) };
  } catch {
    // Without permission the browser hides the answer, but can still tell whether anything is there.
    const there = await fetch(OLLAMA, { mode: 'no-cors' }).then(
      () => true,
      () => false,
    );
    return { state: there ? 'blocked' : 'off', models: [] };
  }
}

const explain = (error) => (/memory|killed|terminated/i.test(error) ? `This computer ran out of memory. Close other programs, or pick a smaller model such as ${MODEL}.` : error);

/** Ollama answers with one JSON object per line while it works. */
async function* lines(response) {
  if (!response.ok) throw new Error(explain((await response.json().catch(() => null))?.error ?? 'Ollama had a problem.'));
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  for (;;) {
    const { value, done } = await reader.read().catch(gone);
    const parts = (rest + (value ?? '')).split('\n');
    rest = done ? '' : parts.pop();
    for (const part of parts) {
      if (!part.trim()) continue;
      const line = JSON.parse(part);
      if (line.error) throw new Error(explain(line.error));
      yield line;
    }
    if (done) return;
  }
}

export async function download(model, onProgress, signal) {
  let sizes = {};
  for await (const { digest, total, completed = 0 } of lines(await call('/api/pull', { model }, signal))) {
    if (!digest || !total) continue;
    sizes = { ...sizes, [digest]: [completed, total] };
    const all = Object.values(sizes);
    onProgress(all.reduce((n, s) => n + s[0], 0) / all.reduce((n, s) => n + s[1], 0));
  }
}

export async function canSee(model) {
  const { capabilities = [] } = await (await call('/api/show', { model })).json();
  return capabilities.includes('vision');
}

/** Asks for an answer in the shape of a JSON schema. */
export async function ask({ model, system, content, pictures = [], schema, signal, temperature = 0, tooLong }) {
  const response = await call(
    '/api/chat',
    {
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content, ...(pictures.length && { images: pictures }) },
      ],
      format: schema,
      think: false,
      options: { temperature, num_ctx: 16384 },
    },
    signal,
  );
  let answer = '';
  for await (const line of lines(response)) {
    answer += line.message?.content ?? '';
    if (line.done_reason === 'length') throw new Error(tooLong);
  }
  try {
    return JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1));
  } catch {
    throw new Error('The model’s answer didn’t make sense. Try again, or pick a bigger model.');
  }
}

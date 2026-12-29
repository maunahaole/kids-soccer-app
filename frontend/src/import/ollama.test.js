import { afterEach, describe, expect, it, vi } from 'vitest';
import { ask } from './ollama';

const asking = () => ask({ model: 'm', system: 's', content: 'c', schema: {}, tooLong: 'Too long.' });

describe('ask', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says Ollama stopped answering when the request to it fails', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(asking()).rejects.toThrow(/^Ollama stopped answering/);
  });

  it('leaves a stopped request as it is, so Stop stays quiet', async () => {
    const stopped = new DOMException('Stopped', 'AbortError');
    vi.stubGlobal('fetch', () => Promise.reject(stopped));
    await expect(asking()).rejects.toBe(stopped);
  });

  it('reads the answer out of the lines Ollama sends', async () => {
    const body = ['{"message":{"content":"{\\"people\\":"}}', '{"message":{"content":"[]}"},"done":true}', ''].join('\n');
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(body)));
    await expect(asking()).resolves.toEqual({ people: [] });
  });
});

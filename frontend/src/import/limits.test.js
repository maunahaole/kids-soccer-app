import { describe, expect, it } from 'vitest';
import { MOST, TooMuch, checkAsks, checkFile, checkFiles, checkPages } from './limits';

const file = (name, size) => ({ name, size });

describe('limits', () => {
  it('lets an ordinary file through', () => {
    expect(() => checkFile(file('roster.pdf', 300_000))).not.toThrow();
    expect(() => checkFile(file('roster.pdf', MOST.bytes))).not.toThrow();
  });

  it('stops a file that is too big, and names it', () => {
    expect(() => checkFile(file('league.pdf', MOST.bytes + 1))).toThrow(TooMuch);
    expect(() => checkFile(file('league.pdf', MOST.bytes + 1))).toThrow(/league\.pdf is too big.*20 MB/);
  });

  it('stops too many files, or one big file among small ones', () => {
    const many = Array.from({ length: MOST.files + 1 }, (_, n) => file(`${n}.txt`, 10));
    expect(() => checkFiles(many.slice(1))).not.toThrow();
    expect(() => checkFiles(many)).toThrow(/11 files.*up to 10/);
    expect(() => checkFiles([file('a.txt', 10), file('b.xlsx', MOST.bytes * 2)])).toThrow(/b\.xlsx is too big/);
  });

  it('stops a PDF with too many pages', () => {
    expect(() => checkPages('a.pdf', MOST.pages)).not.toThrow();
    expect(() => checkPages('a.pdf', 300)).toThrow(/a\.pdf has 300 pages.*up to 50/);
  });

  it('stops too many questions for the model', () => {
    expect(() => checkAsks(MOST.asks)).not.toThrow();
    expect(() => checkAsks(MOST.asks + 1)).toThrow(TooMuch);
  });
});

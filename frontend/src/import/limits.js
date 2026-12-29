// How much one go may hold. Everything is read in the coach's own browser, and a small model takes minutes for each part,
// so a whole league's file would freeze the tab or run all night. These stop it first, and say what to do instead.
export const MOST = {
  bytes: 20 * 1024 * 1024, // one file
  files: 10,
  pages: 50, // of one PDF
  asks: 24, // questions for the model, about two for each part of a file
};

/** Too much for one go. Its message is for the coach. */
export class TooMuch extends Error {}

const ONLY = 'Save only the pages for your team as a new file, and try that.';

/** Before a file is opened. */
export function checkFile(file) {
  if (file.size > MOST.bytes) throw new TooMuch(`${file.name} is too big to read here (over ${MOST.bytes / 1024 / 1024} MB). ${ONLY}`);
}

export function checkFiles(files) {
  if (files.length > MOST.files) throw new TooMuch(`That’s ${files.length} files, and this reads up to ${MOST.files} in one go. Remove some, and add the rest afterwards.`);
  files.forEach(checkFile);
}

/** Before any page of a PDF is read. */
export function checkPages(name, pages) {
  if (pages > MOST.pages) throw new TooMuch(`${name} has ${pages} pages, and this reads up to ${MOST.pages}. ${ONLY}`);
}

/** Before the model is asked anything. */
export function checkAsks(asks) {
  if (asks > MOST.asks) throw new TooMuch(`That’s too much to read in one go: ${asks} parts, when ${MOST.asks} is the most. Use only the pages for your team, and check that the team name matches how the file writes it.`);
}

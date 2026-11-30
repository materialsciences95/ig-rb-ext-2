// `npm test`'s last line: how many tests passed, were skipped and failed (the dot reporter
// beside it prints a dot per test and the failures in full, instead of TAP's 1,500 lines).
export default async function* countReporter(source) {
  const counts = { pass: 0, skipped: 0, fail: 0 };
  for await (const { type, data } of source) {
    if (data?.details?.type === 'suite') continue;
    if (type === 'test:pass') counts[data.skip || data.todo ? 'skipped' : 'pass']++;
    if (type === 'test:fail') counts.fail++;
  }
  yield `\nnpm test: ${counts.pass} pass, ${counts.skipped} skipped, ${counts.fail} fail\n`;
}

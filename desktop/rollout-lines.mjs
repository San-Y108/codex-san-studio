// Scan each byte once, even when a single JSONL row spans thousands of chunks.
// LF is the only separator. Keep UTF-8 intact across chunk boundaries, including
// U+2028 and U+2029 inside JSON strings. Live files may end in a partial write.
export async function readRolloutLines(stream, visit, {final = true} = {}) {
  let parts = [], trailing = 0;
  function emit(buf) {
    if (trailing) {
      parts.push(buf);
      buf = Buffer.concat(parts, trailing + buf.length);
      parts = [];
      trailing = 0;
    }
    if (buf.length) visit(buf.toString('utf8'));
  }
  for await (const chunk of stream) {
    let start = 0, lf;
    while ((lf = chunk.indexOf(10, start)) !== -1) {
      emit(chunk.subarray(start, lf));
      start = lf + 1;
    }
    if (start < chunk.length) {
      parts.push(chunk.subarray(start));
      trailing += chunk.length - start;
    }
  }
  if (final && trailing) emit(Buffer.alloc(0));
  return trailing;
}

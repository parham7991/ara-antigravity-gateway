/** Conservative custom-model preflight: file reference resolution is disabled.
 * Any matching object key is rejected, including in nested tool arguments.
 * This can reject legitimate payloads and is not a general SSRF defense. */
export function assertNoFileReferences(input: unknown): void {
  const pending: unknown[] = [input];
  const seen = new WeakSet<object>();
  let count = 0;
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    if (++count > 100000) throw new Error('Request structure is too complex to inspect.');
    if (Object.prototype.hasOwnProperty.call(value, 'fileData') || Object.prototype.hasOwnProperty.call(value, 'file_data')) {
      throw new Error('File references are not supported on custom-model routes.');
    }
    for (const child of Object.values(value)) pending.push(child);
  }
}

import { GitProviderError } from "@koklo/domain";

export const PAGE_SIZE = 100;

type Iterator<T> = AsyncIterable<{ data: T[]; headers: { link?: string | undefined } }>;

/**
 * Reads all the pages of a list (100 per page) with a safety bound: beyond
 * `maxPages` pages with a next one, an explicit failure rather than silent truncation (H5).
 * The port never sees pagination.
 */
export async function collectPages<T>(
  pages: Iterator<T>,
  operation: string,
  maxPages: number,
): Promise<T[]> {
  const items: T[] = [];
  let read = 0;
  for await (const page of pages) {
    read += 1;
    items.push(...page.data);
    if (read >= maxPages && /rel="next"/.test(page.headers.link ?? "")) {
      throw new GitProviderError(
        operation,
        `Liste Git trop longue (plus de ${maxPages} pages) : opération ${operation} interrompue.`,
      );
    }
  }
  return items;
}

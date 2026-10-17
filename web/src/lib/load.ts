import "server-only";

export type Loaded<T> = { ok: true; data: T } | { ok: false };

// A query failure (e.g. Neon cold start or outage) becomes a state the page can
// render; the error itself is logged by code only, never shown.
export async function load<T>(query: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await query() };
  } catch (error) {
    console.warn(`WEB_QUERY_FAILED|reason=${(error as { code?: string }).code ?? (error as Error).name}`);
    return { ok: false };
  }
}

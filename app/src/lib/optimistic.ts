import type { QueryClient, QueryKey } from "@tanstack/react-query";

export type Change = { key: QueryKey; apply: (client: QueryClient) => void };

/** The expected effect of a write on one cached query. Does nothing when the query has no data. */
export function change<Data>(key: QueryKey, update: (data: Data) => Data): Change {
  return {
    key,
    apply: (client) =>
      void client.setQueryData<Data>(key, (data) => (data === undefined ? data : update(data))),
  };
}

/**
 * Shows the expected result at once, then sends the request. A failed request puts the cached data
 * back and rethrows. `onApplied` runs after the cache changed and the request started, so it is the
 * place to navigate.
 */
export async function optimistic<Result>(
  client: QueryClient,
  changes: Change[],
  request: () => Promise<Result>,
  onApplied?: () => void,
): Promise<Result> {
  // A fetch that is already running would overwrite the expected data with the old data.
  await Promise.all(changes.map(({ key }) => client.cancelQueries({ queryKey: key, exact: true })));
  const previous = changes.map(({ key, apply }) => {
    const data = client.getQueryData(key);
    apply(client);
    return [key, data] as const;
  });
  const pending = request();
  onApplied?.();

  try {
    return await pending;
  } catch (error) {
    for (const [key, data] of previous) client.setQueryData(key, data);
    throw error;
  } finally {
    for (const [key] of previous) void client.invalidateQueries({ queryKey: key, exact: true });
  }
}

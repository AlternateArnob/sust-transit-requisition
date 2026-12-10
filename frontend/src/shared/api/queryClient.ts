import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "./client";

/** Server answers in the 4xx range will not change by asking again; network and 5xx errors are retried twice. */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) =>
        failureCount < 2 &&
        !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
});

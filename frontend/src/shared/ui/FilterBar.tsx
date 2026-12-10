import type { ReactNode } from "react";

import { FILTER_BAR_CLASS } from "./formStyles";

/** The white card above a table that holds its search box and filters. */
export default function FilterBar({ children }: { children: ReactNode }) {
  return <div className={FILTER_BAR_CLASS}>{children}</div>;
}

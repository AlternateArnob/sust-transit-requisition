import { useCallback, useRef, useState } from "react";

import ConfirmDialog, { type ConfirmOptions } from "./ConfirmDialog";

/**
 * Promise-based confirmation, so a handler reads like the old `window.confirm` code:
 *
 *   const { confirm, confirmDialog } = useConfirm();
 *   if (!(await confirm({ title: "Delete vehicle", message: "…", tone: "danger" }))) return;
 *   …
 *   return <>{page}{confirmDialog}</>;
 */
export default function useConfirm() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((answer: boolean) => void) | null>(null);

  const confirm = useCallback((next: ConfirmOptions) => {
    resolver.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const answer = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  }, []);

  const confirmDialog = options ? (
    <ConfirmDialog {...options} onConfirm={() => answer(true)} onCancel={() => answer(false)} />
  ) : null;

  return { confirm, confirmDialog };
}

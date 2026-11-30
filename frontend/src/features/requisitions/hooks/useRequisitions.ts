import { useEffect, useState } from "react";
import type { Requisition } from "@/types";
import { STORAGE_KEYS } from "@/shared/config/storageKeys";

const STORAGE_KEY = STORAGE_KEYS.requisitions;

export default function useRequisitions() {
  const [requisitions] = useState<Requisition[]>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);

    if (!stored) {
      return [];
    }

    try {
      return JSON.parse(stored);
    } catch {
      return [];
    }
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(requisitions));
  }, [requisitions]);

  return {
    requisitions,
  };
}

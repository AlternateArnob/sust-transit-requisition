import type { UserAccount } from "@/types";

/**
 * TEMPORARY. The requisition pages still look up other people in a local list (to address
 * notifications and to show the requester). Accounts now live on the server and the server creates
 * those notifications and sends the requester with each requisition, so this list is empty.
 * Deleted together with its callers in the requisition steps (23.5 to 23.8).
 */
export default function useLegacyUsers() {
  const users: UserAccount[] = [];
  return { users, findById: (id: string): UserAccount | undefined => void id };
}

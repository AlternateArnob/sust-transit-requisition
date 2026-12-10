import { useContext } from "react";

import { AuthContext } from "@/features/auth/context/AuthContext";

/** The signed-in user and the session actions. Needs `<AuthProvider>` above it (see main.tsx). */
export default function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside <AuthProvider>.");
  return {
    ...context,
    isAuthenticated: context.currentUser !== null,
    isVerified: context.currentUser?.isVerified ?? false,
  };
}

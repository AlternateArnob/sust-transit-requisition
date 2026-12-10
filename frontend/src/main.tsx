// Serif used for the brand name and public headings (self-hosted; only the Latin subset loads).
import "@fontsource-variable/source-serif-4";
import "@/index.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router-dom";

import router from "@/app/router";
import AuthProvider from "@/features/auth/context/AuthProvider";
import { queryClient } from "@/shared/api/queryClient";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);

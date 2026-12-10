import { useState } from "react";
import { Outlet } from "react-router-dom";

import useAuth from "@/features/auth/hooks/useAuth";
import { isDepartmentHead } from "@/shared/utils/permissions";

import ApplicantHeader from "./ApplicantHeader";
import Navbar from "./Navbar";
import Sidebar from "./Sidebar";

/** The /admin shell. `<Outlet />` is where the matched child page renders. */
export default function AdminLayout() {
  const { currentUser } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Department / Office Heads get the same top bar as the applicant pages on every screen they use
  // (Dashboard, Request, New Requisition…), with no left sidebar, so the navigation never jumps.
  if (isDepartmentHead(currentUser?.role)) {
    return (
      <div className="min-h-screen bg-surface">
        <ApplicantHeader />
        <main className="mx-auto max-w-6xl p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <Navbar title="SUST Transit Admin" onMenuClick={() => setSidebarOpen(true)} />
      <div className="flex flex-1">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

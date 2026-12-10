import { lazy, type ReactNode, Suspense } from "react";
import { createBrowserRouter, type RouteObject } from "react-router-dom";

import AdminLayout from "@/app/layout/AdminLayout";
import PageLoader from "@/app/PageLoader";
import NotFoundPage from "@/app/pages/NotFoundPage";
import RouteErrorPage from "@/app/pages/RouteErrorPage";
import { childPath, PATHS } from "@/app/paths";
import RequireAuth from "@/features/auth/components/RequireAuth";
import { ADMIN_LAYOUT_ROLES, APPLICANT_SIDE_ROLES } from "@/shared/utils/permissions";
import type { UserRole } from "@/types";

// Each page is its own file, downloaded the first time it is opened, so the first visit does not
// load the code of every screen (the directory, the PDF slips, the fleet pages…) at once.
const LoginPage = lazy(() => import("@/features/auth/pages/LoginPage"));
const OtpPage = lazy(() => import("@/features/auth/pages/OtpPage"));
const ProfileSetupPage = lazy(() => import("@/features/auth/pages/ProfileSetupPage"));
const RegisterPage = lazy(() => import("@/features/auth/pages/RegisterPage"));
const ApplicantDashboardPage = lazy(
  () => import("@/features/dashboard/pages/ApplicantDashboardPage"),
);
const DashboardPage = lazy(() => import("@/features/dashboard/pages/DashboardPage"));
const AuthoritiesPage = lazy(() => import("@/features/directory/pages/AuthoritiesPage"));
const DesignationsPage = lazy(() => import("@/features/directory/pages/DesignationsPage"));
const DirectoryUnitsPage = lazy(() => import("@/features/directory/pages/DirectoryUnitsPage"));
const ImportPage = lazy(() => import("@/features/directory/pages/ImportPage"));
const PeoplePage = lazy(() => import("@/features/directory/pages/PeoplePage"));
const DriverPage = lazy(() => import("@/features/fleet/pages/DriverPage"));
const SchedulePage = lazy(() => import("@/features/fleet/pages/SchedulePage"));
const TransportSchedulePage = lazy(() => import("@/features/fleet/pages/TransportSchedulePage"));
const VehiclePage = lazy(() => import("@/features/fleet/pages/VehiclePage"));
const LandingPage = lazy(() => import("@/features/landing/pages/LandingPage"));
const MileagePage = lazy(() => import("@/features/mileage/pages/MileagePage"));
const MyMileagePage = lazy(() => import("@/features/mileage/pages/MyMileagePage"));
const NotificationsPage = lazy(() => import("@/features/notifications/pages/NotificationsPage"));
const ApplyRequisitionPage = lazy(
  () => import("@/features/requisitions/pages/ApplyRequisitionPage"),
);
const MyRequisitionsPage = lazy(() => import("@/features/requisitions/pages/MyRequisitionsPage"));
const RecommendedByMePage = lazy(
  () => import("@/features/requisitions/pages/recommender/RecommendedByMePage"),
);
const RecommenderInboxPage = lazy(
  () => import("@/features/requisitions/pages/recommender/RecommenderInboxPage"),
);
const RecommenderRequisitionDetailPage = lazy(
  () => import("@/features/requisitions/pages/recommender/RecommenderRequisitionDetailPage"),
);
const RequisitionsPage = lazy(() => import("@/features/requisitions/pages/RequisitionsPage"));
const ProfilePage = lazy(() => import("@/features/users/pages/ProfilePage"));
const UsersPage = lazy(() => import("@/features/users/pages/UsersPage"));

/** Signed-in only; with `roles`, only those roles (others go to their own home page). */
function guard(element: ReactNode, roles?: ReadonlyArray<UserRole>): ReactNode {
  return <RequireAuth roles={roles}>{page(element)}</RequireAuth>;
}

/** A lazily loaded page, with a spinner while its code downloads. */
function page(element: ReactNode): ReactNode {
  return <Suspense fallback={<PageLoader />}>{element}</Suspense>;
}

const TRANSPORT_IN_CHARGE: ReadonlyArray<UserRole> = ["TransportInCharge"];
const TRANSPORT_OFFICE: ReadonlyArray<UserRole> = ["TransportInCharge", "TransportAdministrator"];
const SUPER_ADMIN: ReadonlyArray<UserRole> = ["SuperAdmin"];
const HEAD: ReadonlyArray<UserRole> = ["DepartmentHead"];

/**
 * Pages inside the /admin shell, by who may open them. These match the sidebar (Sidebar.tsx): a
 * role never sees a link to a page it would be sent away from. Requirements §18 decide the split:
 * fleet and mileage are the In-Charge's, requisitions the Transport Office's, the directory and
 * accounts the Super Admin's.
 */
const adminChildren: RouteObject[] = [
  { index: true, element: page(<DashboardPage />) },
  // Every role in the shell has a profile and notifications.
  { path: childPath(PATHS.adminProfile), element: page(<ProfilePage />) },
  { path: childPath(PATHS.adminNotifications), element: page(<NotificationsPage />) },

  // Transport In-Charge
  { path: childPath(PATHS.vehicles), element: guard(<VehiclePage />, TRANSPORT_IN_CHARGE) },
  { path: childPath(PATHS.drivers), element: guard(<DriverPage />, TRANSPORT_IN_CHARGE) },
  {
    path: childPath(PATHS.transportSchedule),
    element: guard(<TransportSchedulePage />, TRANSPORT_IN_CHARGE),
  },
  {
    path: childPath(PATHS.scheduleLookup),
    element: guard(<SchedulePage />, TRANSPORT_IN_CHARGE),
  },
  { path: childPath(PATHS.mileage), element: guard(<MileagePage />, TRANSPORT_IN_CHARGE) },

  // Transport In-Charge and Transport Administrator
  {
    path: childPath(PATHS.requisitions),
    element: guard(<RequisitionsPage />, TRANSPORT_OFFICE),
  },

  // Super Admin: accounts and the university directory
  { path: childPath(PATHS.users), element: guard(<UsersPage />, SUPER_ADMIN) },
  { path: childPath(PATHS.people), element: guard(<PeoplePage />, SUPER_ADMIN) },
  { path: childPath(PATHS.importPeople), element: guard(<ImportPage />, SUPER_ADMIN) },
  { path: childPath(PATHS.authorities), element: guard(<AuthoritiesPage />, SUPER_ADMIN) },
  {
    path: childPath(PATHS.departments),
    element: guard(<DirectoryUnitsPage kind="Department" />, SUPER_ADMIN),
  },
  {
    path: childPath(PATHS.offices),
    element: guard(<DirectoryUnitsPage kind="Office" />, SUPER_ADMIN),
  },
  { path: childPath(PATHS.designations), element: guard(<DesignationsPage />, SUPER_ADMIN) },

  // Department / Office Head: requisitions waiting for their recommendation
  { path: childPath(PATHS.recommender), element: guard(<RecommenderInboxPage />, HEAD) },
  { path: childPath(PATHS.recommenderHistory), element: guard(<RecommendedByMePage />, HEAD) },
  {
    path: `${childPath(PATHS.recommender)}/:requisitionId`,
    element: guard(<RecommenderRequisitionDetailPage />, HEAD),
  },
];

const routes: RouteObject[] = [
  {
    // Every page shares one friendly error screen instead of React Router's developer screen.
    errorElement: <RouteErrorPage />,
    children: [
      // Public
      { path: PATHS.home, element: page(<LandingPage />) },
      { path: PATHS.login, element: page(<LoginPage />) },
      { path: PATHS.register, element: page(<RegisterPage />) },
      { path: PATHS.otp, element: page(<OtpPage />) },

      // Any signed-in user who still has to finish (or wants to edit) their profile
      { path: PATHS.profileSetup, element: guard(<ProfileSetupPage />) },

      // Applicants. A Department Head's own dashboard and notifications live under /admin.
      { path: PATHS.dashboard, element: guard(<ApplicantDashboardPage />, ["Applicant"]) },
      { path: PATHS.notifications, element: guard(<NotificationsPage />, ["Applicant"]) },

      // Everyone who applies for vehicles: Applicants and Department / Office Heads
      { path: PATHS.apply, element: guard(<ApplyRequisitionPage />, APPLICANT_SIDE_ROLES) },
      { path: PATHS.myRequisitions, element: guard(<MyRequisitionsPage />, APPLICANT_SIDE_ROLES) },
      { path: PATHS.myMileage, element: guard(<MyMileagePage />, APPLICANT_SIDE_ROLES) },

      // Staff and heads
      {
        path: PATHS.admin,
        element: guard(<AdminLayout />, ADMIN_LAYOUT_ROLES),
        children: adminChildren,
      },

      { path: "*", element: <NotFoundPage /> },
    ],
  },
];

const router = createBrowserRouter(routes);

export default router;

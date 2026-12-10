import "@fontsource-variable/source-serif-4";

import useAuth from "@/features/auth/hooks/useAuth";
import { homePathFor, isApplicantSide } from "@/shared/utils/permissions";

import Hero from "../components/Hero";
import Highlights from "../components/Highlights";
import HowItWorks from "../components/HowItWorks";
import LandingFooter from "../components/LandingFooter";
import LandingHeader from "../components/LandingHeader";
import RequisitionTypes from "../components/RequisitionTypes";
import WhoCanApply from "../components/WhoCanApply";

/**
 * Public front page of the Transport Office portal, in the university's identity: navy with the
 * gold and green of the SUST logo, a serif for headings, and an illustration of Sylhet's tea
 * hills. Signed-in users get a shortcut to their own home; the serif font loads with this page
 * only.
 */
export default function LandingPage() {
  const { currentUser, isAuthenticated } = useAuth();
  const homePath = homePathFor(currentUser?.role);
  // Visitors may start an application (they are asked to log in first); staff accounts cannot apply.
  const canApply = !currentUser || isApplicantSide(currentUser.role);

  return (
    <div className="flex min-h-screen flex-col bg-surface text-text">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-primary focus:shadow"
      >
        Skip to content
      </a>
      <LandingHeader isAuthenticated={isAuthenticated} homePath={homePath} />
      <main id="main" className="flex-1">
        <Hero isAuthenticated={isAuthenticated} homePath={homePath} canApply={canApply} />
        <Highlights />
        <HowItWorks />
        <RequisitionTypes />
        <WhoCanApply />
      </main>
      <LandingFooter isAuthenticated={isAuthenticated} homePath={homePath} canApply={canApply} />
    </div>
  );
}

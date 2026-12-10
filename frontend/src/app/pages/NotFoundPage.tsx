import { House, LayoutDashboard, SearchX } from "lucide-react";

import useAuth from "@/features/auth/hooks/useAuth";
import ButtonLink from "@/shared/ui/ButtonLink";
import { homePathFor } from "@/shared/utils/permissions";

import StatusPage from "./StatusPage";

/** Any URL that matches no route. */
export default function NotFoundPage() {
  const { currentUser } = useAuth();
  const home = currentUser ? homePathFor(currentUser.role) : "/";

  return (
    <StatusPage
      icon={SearchX}
      code="404"
      title="Page not found"
      message="The page you asked for does not exist, or it has moved."
      action={
        <ButtonLink to={home} icon={currentUser ? LayoutDashboard : House}>
          {currentUser ? "Go to my dashboard" : "Go to the home page"}
        </ButtonLink>
      }
    />
  );
}

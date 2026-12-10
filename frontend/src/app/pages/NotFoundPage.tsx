import { Link } from "react-router-dom";

import useAuth from "@/features/auth/hooks/useAuth";
import { buttonClass } from "@/shared/ui/buttonStyles";
import { homePathFor } from "@/shared/utils/permissions";

import StatusPage from "./StatusPage";

/** Any URL that matches no route. */
export default function NotFoundPage() {
  const { currentUser } = useAuth();
  const home = currentUser ? homePathFor(currentUser.role) : "/";

  return (
    <StatusPage
      code="404"
      title="Page not found"
      message="The page you asked for does not exist, or it has moved."
      action={
        <Link to={home} className={buttonClass("primary")}>
          {currentUser ? "Go to my dashboard" : "Go to the home page"}
        </Link>
      }
    />
  );
}

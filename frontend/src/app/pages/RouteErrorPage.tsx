import { House, RotateCw, SearchX, TriangleAlert } from "lucide-react";
import { isRouteErrorResponse, useRouteError } from "react-router-dom";

import Button from "@/shared/ui/Button";
import { buttonClass, buttonIconClass } from "@/shared/ui/buttonStyles";

import StatusPage from "./StatusPage";

/**
 * Shown instead of React Router's developer screen when a page throws while rendering. The error
 * still reaches the console in development, so nothing is hidden from the developer.
 */
export default function RouteErrorPage() {
  const error = useRouteError();

  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <StatusPage
        icon={SearchX}
        code="404"
        title="Page not found"
        message="The page you asked for does not exist, or it has moved."
        action={
          <a href="/" className={buttonClass("primary")}>
            <House aria-hidden="true" className={buttonIconClass()} />
            Go to the home page
          </a>
        }
      />
    );
  }

  return (
    <StatusPage
      icon={TriangleAlert}
      code="Error"
      title="Something went wrong"
      message="This page could not be shown. Reload to try again; if it keeps happening, tell the Transport Office."
      action={
        <>
          <Button icon={RotateCw} onClick={() => window.location.reload()}>
            Reload
          </Button>
          <Button icon={House} variant="secondary" onClick={() => window.location.assign("/")}>
            Home page
          </Button>
        </>
      }
    />
  );
}

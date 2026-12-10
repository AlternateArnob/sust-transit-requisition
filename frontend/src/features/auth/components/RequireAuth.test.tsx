// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";

import type { AuthContextValue } from "@/features/auth/context/AuthContext";
import { makeUser, renderWithAuth } from "@/test/renderWithAuth";
import type { UserRole } from "@/types";

import RequireAuth from "./RequireAuth";

/** Shows where the router ended up, and the state it carried. */
function Where() {
  const location = useLocation();
  return (
    <p data-testid="where">
      {location.pathname}
      {location.state ? ` ${JSON.stringify(location.state)}` : ""}
    </p>
  );
}

function renderAt(path: string, auth: Partial<AuthContextValue>, roles?: UserRole[]) {
  return renderWithAuth(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/apply"
          element={
            <RequireAuth roles={roles}>
              <p>secret page</p>
            </RequireAuth>
          }
        />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
    auth,
  );
}

describe("RequireAuth", () => {
  it("waits while the session is being restored", () => {
    renderAt("/apply", { isLoading: true });
    expect(screen.getByText("Loading…")).toBeTruthy();
  });

  it("sends a signed-out visitor to /login and remembers the page", () => {
    renderAt("/apply?draft=7", {});
    expect(screen.getByTestId("where").textContent).toBe('/login {"from":"/apply?draft=7"}');
  });

  it("shows the page to an allowed role", () => {
    renderAt("/apply", { currentUser: makeUser("Applicant") }, ["Applicant", "DepartmentHead"]);
    expect(screen.getByText("secret page")).toBeTruthy();
  });

  it("sends a staff member who opens an applicant page to their own home (/admin)", () => {
    renderAt("/apply", { currentUser: makeUser("TransportInCharge") }, ["Applicant"]);
    expect(screen.getByTestId("where").textContent).toBe("/admin");
  });

  it("sends an applicant who opens a staff page to /dashboard", () => {
    renderAt("/apply", { currentUser: makeUser("Applicant") }, ["SuperAdmin"]);
    expect(screen.getByTestId("where").textContent).toBe("/dashboard");
  });

  it("sends an unfinished account to the profile setup first", () => {
    renderAt("/apply", { currentUser: makeUser("Applicant", { nextStep: "profile-setup" }) });
    expect(screen.getByTestId("where").textContent).toBe("/profile-setup");
  });
});

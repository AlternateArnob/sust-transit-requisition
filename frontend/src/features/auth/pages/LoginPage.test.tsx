// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { makeUser, renderWithAuth } from "@/test/renderWithAuth";
import type { UserRole } from "@/types";

import LoginPage from "./LoginPage";

function Where() {
  return <p data-testid="where">{useLocation().pathname + useLocation().search}</p>;
}

async function signIn(role: UserRole, from?: string) {
  const login = vi.fn().mockResolvedValue({ kind: "session", user: makeUser(role) });
  renderWithAuth(
    <MemoryRouter initialEntries={[{ pathname: "/login", state: from ? { from } : null }]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>,
    { login },
  );
  fireEvent.change(screen.getByLabelText(/Email/), { target: { value: " Someone@SUST.edu " } });
  fireEvent.change(screen.getByLabelText(/Password/), { target: { value: "secret123" } });
  fireEvent.click(screen.getByRole("button", { name: /Continue/ }));
  await waitFor(() => expect(screen.getByTestId("where")).toBeTruthy());
  return login;
}

describe("LoginPage", () => {
  it("signs in with the trimmed, lower-case email", async () => {
    const login = await signIn("Applicant");
    expect(login).toHaveBeenCalledWith("someone@sust.edu", "secret123");
  });

  it("goes to the user's home page when no page was asked for", async () => {
    await signIn("Applicant");
    expect(screen.getByTestId("where").textContent).toBe("/dashboard");
  });

  it("goes back to the page the user was sent away from", async () => {
    await signIn("Applicant", "/my-requisitions?open=12");
    expect(screen.getByTestId("where").textContent).toBe("/my-requisitions?open=12");
  });

  it("never follows a return address to another site", async () => {
    await signIn("TransportInCharge", "//evil.example/steal");
    expect(screen.getByTestId("where").textContent).toBe("/admin");
  });
});

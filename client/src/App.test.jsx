// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { authAPI } from "./api/client.js";
import { useAppStore } from "./store/useAppStore.js";

beforeEach(() => {
  localStorage.setItem("access_token", "test-token");
  useAppStore.setState({ user: null }); // what a page reload leaves behind
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

test("Settings shows the signed-in user's details after a page reload", async () => {
  vi.spyOn(authAPI, "getMe").mockResolvedValue({ data: { id: "u1", email: "student@example.com", full_name: "Asha Rao" } });

  render(
    <MemoryRouter initialEntries={["/settings"]}>
      <App />
    </MemoryRouter>
  );

  expect(await screen.findByDisplayValue("student@example.com")).toBeTruthy();
  expect(screen.getByDisplayValue("Asha Rao")).toBeTruthy();
});

## Step 23 — Frontend cut-over — 2026-11-30

- The React app runs on the API in twelve sub-steps (`docs/STEP_23_FRONTEND_CUTOVER_PLAN.md`, commits `Step 23.N`). Server state is read and changed through TanStack Query; the access token lives in memory and the refresh cookie is httpOnly. No `localStorage` data store is left in `frontend/src` (`grep -rn localStorage frontend/src` finds only a comment in `shared/api/client.ts`).
- 23.12 removed the last leftovers: `useLocalStorageCollection`, `storageKeys`, `useRequisitions` (an empty localStorage list), `useLegacyUsers`.
- Browser journeys: `frontend/e2e/` (Playwright, `npm run e2e`) has one spec per role of §21 item 7, against the real API and `sust_transit_test`; see `frontend/e2e/README.md`.

Deviations / notes:

- **The five journeys have been written but not run.** The authoring environment could not download a Playwright browser or start MySQL, so the selectors and request shapes were checked against the component source and the OpenAPI file, not executed. The first `npm run e2e` on a machine with Docker is the real check; expect to adjust some locators. The step is not fully done until the five specs pass.
- The specs prepare data through the API and drive the role's own screens in the browser. The long requisition form is not driven; the Transport Office steps inside the applicant journey are API calls.
- The staff requisition view no longer shows the requester's signature: the requisition API does not expose another user's signature (it appears on the slips), and the old lookup returned an empty list, so the block always read "No signature on file".
- A Department Head's dashboard is the applicant dashboard, shown inside the admin layout at `/admin`.
- "Pending Requisitions" on the Transport dashboards is the caller's own queue (as Step 20 documented), so it differs from the old prototype whenever the other queue is non-empty.


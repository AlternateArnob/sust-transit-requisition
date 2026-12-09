import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/auth.js";
import { importPreviewLimiter } from "../../middleware/rateLimit.js";
import { acceptCsv } from "../../middleware/upload.js";
import { validate } from "../../middleware/validate.js";
import { createPersonAccountBody } from "../users/user.admin.schemas.js";
import * as admin from "./directory.admin.controller.js";
import * as controller from "./directory.controller.js";
import {
  assignAuthorityBody,
  authorityIdParams,
  createDesignationBody,
  createPersonBody,
  createUnitBody,
  deactivatePersonBody,
  designationIdParams,
  importBatchParams,
  listAuthoritiesQuery,
  listDesignationsQuery,
  listPeopleQuery,
  listUnitsQuery,
  personIdParams,
  resetAccountBody,
  unitIdParams,
  updateDesignationBody,
  updatePersonBody,
  updateUnitBody,
} from "./directory.schemas.js";

/** Part 1 §12.2. The two name lists are public: the registration screen needs them before login. */
export const directoryRouter = Router();

directoryRouter.get("/departments", controller.departments);
directoryRouter.get("/offices", controller.offices);

// Everything below is the university directory's management, Super Admin only (Requirements v3 §3.2).
directoryRouter.use(authenticate(), requireRole("SuperAdmin"));

directoryRouter.get("/units", validate({ query: listUnitsQuery }), admin.listUnits);
directoryRouter.post("/units", validate({ body: createUnitBody }), admin.createUnit);
directoryRouter.patch(
  "/units/:id",
  validate({ params: unitIdParams, body: updateUnitBody }),
  admin.updateUnit,
);
directoryRouter.delete("/units/:id", validate({ params: unitIdParams }), admin.deleteUnit);

directoryRouter.get(
  "/designations",
  validate({ query: listDesignationsQuery }),
  admin.listDesignations,
);
directoryRouter.post(
  "/designations",
  validate({ body: createDesignationBody }),
  admin.createDesignation,
);
directoryRouter.patch(
  "/designations/:id",
  validate({ params: designationIdParams, body: updateDesignationBody }),
  admin.updateDesignation,
);
directoryRouter.delete(
  "/designations/:id",
  validate({ params: designationIdParams }),
  admin.deleteDesignation,
);

directoryRouter.get("/people", validate({ query: listPeopleQuery }), admin.listPeople);
directoryRouter.post("/people", validate({ body: createPersonBody }), admin.createPerson);
directoryRouter.get("/people/:id", validate({ params: personIdParams }), admin.getPerson);
directoryRouter.patch(
  "/people/:id",
  validate({ params: personIdParams, body: updatePersonBody }),
  admin.updatePerson,
);

// An account a Super Admin creates for a person, with a typed first password (D5.1).
directoryRouter.post(
  "/people/:id/account",
  validate({ params: personIdParams, body: createPersonAccountBody }),
  admin.createPersonAccount,
);

// Ending, restoring and resetting access (D5).
directoryRouter.post(
  "/people/:id/deactivate",
  validate({ params: personIdParams, body: deactivatePersonBody }),
  admin.deactivatePerson,
);
directoryRouter.post(
  "/people/:id/reactivate",
  validate({ params: personIdParams }),
  admin.reactivatePerson,
);
directoryRouter.post(
  "/people/:id/reset-account",
  validate({ params: personIdParams, body: resetAccountBody }),
  admin.resetAccount,
);

// Approval authority: who may recommend for which unit (D6).
directoryRouter.get(
  "/authorities",
  validate({ query: listAuthoritiesQuery }),
  admin.listAuthorities,
);
directoryRouter.post(
  "/authorities",
  validate({ body: assignAuthorityBody }),
  admin.assignAuthority,
);
directoryRouter.post(
  "/authorities/:id/revoke",
  validate({ params: authorityIdParams }),
  admin.revokeAuthority,
);

// CSV import with preview (Requirements v3 §2.1).
directoryRouter.get("/template.csv", admin.importTemplate);
directoryRouter.post("/import/preview", importPreviewLimiter, acceptCsv(), admin.importPreview);
directoryRouter.post(
  "/import/:batchId/confirm",
  validate({ params: importBatchParams }),
  admin.importConfirm,
);

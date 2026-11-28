import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/auth.js";
import { uploadLimiter } from "../../middleware/rateLimit.js";
import { acceptDocument } from "../../middleware/upload.js";
import { validate } from "../../middleware/validate.js";
import * as controller from "./requisition.controller.js";
import {
  createRequisitionBody,
  requisitionIdParams,
  submitDraftBody,
  updateDraftBody,
} from "./requisition.schemas.js";

/** Requisitions, mounted at `/requisitions` (Part 1 §12.7). Later steps add their actions here. */
export const requisitionsRouter = Router();

requisitionsRouter.use(authenticate());

/** The people who apply for vehicles. */
const applicants = requireRole("Applicant", "DepartmentHead");
const params = validate({ params: requisitionIdParams });

// Fixed paths first, so `mine` and `next-number` are never read as an application number.
requisitionsRouter.get("/next-number", controller.nextNumber);
requisitionsRouter.get("/mine", applicants, controller.listMine);

requisitionsRouter.post(
  "/",
  applicants,
  validate({ body: createRequisitionBody }),
  controller.create,
);
requisitionsRouter.get("/:id", params, controller.get);
requisitionsRouter.put(
  "/:id",
  applicants,
  validate({ params: requisitionIdParams, body: updateDraftBody }),
  controller.updateDraft,
);
requisitionsRouter.post(
  "/:id/submit",
  applicants,
  validate({ params: requisitionIdParams, body: submitDraftBody }),
  controller.submitDraft,
);
requisitionsRouter.delete("/:id", applicants, params, controller.deleteDraft);
requisitionsRouter.post(
  "/:id/supporting-document",
  applicants,
  params,
  uploadLimiter,
  acceptDocument(),
  controller.uploadDocument,
);

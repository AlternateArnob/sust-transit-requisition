import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/auth.js";
import { uploadLimiter } from "../../middleware/rateLimit.js";
import { acceptDocument } from "../../middleware/upload.js";
import { validate } from "../../middleware/validate.js";
import * as controller from "./requisition.controller.js";
import {
  createRequisitionBody,
  recommendBody,
  rejectBody,
  requisitionIdParams,
  sendBackBody,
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

// Department Head actions (Part 1 §12.8). Out-of-scope requisitions are a 404 inside the service.
const heads = requireRole("DepartmentHead");
requisitionsRouter.post(
  "/:id/recommend",
  heads,
  validate({ params: requisitionIdParams, body: recommendBody }),
  controller.recommend,
);
requisitionsRouter.post(
  "/:id/reject",
  heads,
  validate({ params: requisitionIdParams, body: rejectBody }),
  controller.reject,
);
// Step 14 adds the Transport In-Charge to this endpoint.
requisitionsRouter.post(
  "/:id/send-back-to-applicant",
  heads,
  validate({ params: requisitionIdParams, body: sendBackBody }),
  controller.sendBackToApplicant,
);

/** `/recommender/*`: the Department Head's inbox, history and badge count. */
export const recommenderRouter = Router();
recommenderRouter.use(authenticate(), heads);
recommenderRouter.get("/inbox/count", controller.recommenderInboxCount);
recommenderRouter.get("/inbox", controller.recommenderInbox);
recommenderRouter.get("/history", controller.recommenderHistory);

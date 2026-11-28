import { Router } from "express";
import { authenticate, requireRole } from "../../middleware/auth.js";
import { uploadLimiter } from "../../middleware/rateLimit.js";
import { acceptDocument } from "../../middleware/upload.js";
import { validate } from "../../middleware/validate.js";
import { slipsRouter } from "../slips/slip.routes.js";
import * as administrator from "./administrator.controller.js";
import * as controller from "./requisition.controller.js";
import {
  createRequisitionBody,
  recommendBody,
  rejectBody,
  requisitionIdParams,
  resubmitBody,
  sendBackBody,
  sendBackToInChargeBody,
  submitDraftBody,
  updateDraftBody,
} from "./requisition.schemas.js";

/** Requisitions, mounted at `/requisitions` (Part 1 §12.7). Later steps add their actions here. */
export const requisitionsRouter = Router();

requisitionsRouter.use(authenticate());
requisitionsRouter.use(slipsRouter);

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
// Shared by the Department Head (note required) and the Transport In-Charge (note optional).
requisitionsRouter.post(
  "/:id/send-back-to-applicant",
  requireRole("DepartmentHead", "TransportInCharge"),
  validate({ params: requisitionIdParams, body: sendBackBody }),
  controller.sendBackToApplicant,
);

// The owner corrects a returned requisition and sends it again (Part 1 §11.4).
requisitionsRouter.put(
  "/:id/resubmit",
  applicants,
  validate({ params: requisitionIdParams, body: resubmitBody }),
  controller.resubmit,
);

// Transport In-Charge: forward to the Administrator (Part 1 §12.9).
requisitionsRouter.post(
  "/:id/forward",
  requireRole("TransportInCharge"),
  params,
  controller.forward,
);

// Transport Administrator: send the requisition back to the In-Charge (Part 1 §12.9).
requisitionsRouter.post(
  "/:id/send-back-to-in-charge",
  requireRole("TransportAdministrator"),
  validate({ params: requisitionIdParams, body: sendBackToInChargeBody }),
  administrator.sendBackToInCharge,
);

/** `/recommender/*`: the Department Head's inbox, history and badge count. */
export const recommenderRouter = Router();
recommenderRouter.use(authenticate(), heads);
recommenderRouter.get("/inbox/count", controller.recommenderInboxCount);
recommenderRouter.get("/inbox", controller.recommenderInbox);
recommenderRouter.get("/history", controller.recommenderHistory);

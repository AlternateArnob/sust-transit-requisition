import type { Request, Response } from "express";
import { validation } from "../../errors/AppError.js";
import { auditContext } from "../../services/audit.js";
import { IDEMPOTENCY_HEADER, hashRequest, parseIdempotencyKey } from "./idempotency.js";
import * as inCharge from "./inCharge.service.js";
import * as recommender from "./recommender.service.js";
import type {
  CreateRequisitionBody,
  RecommendBody,
  RejectBody,
  ResubmitBody,
  SendBackBody,
  SubmitDraftBody,
  UpdateDraftBody,
} from "./requisition.schemas.js";
import * as service from "./requisition.service.js";

/** `authenticate` ran first, so `req.user` is set. */
const context = (req: Request) => {
  const base = auditContext(req);
  return { ...base, actor: base.actor! };
};

const idOf = (req: Request): string => String(req.params.id);

export async function nextNumber(_req: Request, res: Response): Promise<void> {
  res.json(await service.previewNextNumber());
}

export async function create(req: Request, res: Response): Promise<void> {
  const body = req.body as CreateRequisitionBody;
  const key = parseIdempotencyKey(req.get(IDEMPOTENCY_HEADER));
  const result = await service.create(
    context(req),
    req.user!,
    body,
    key ? { key, hash: hashRequest(body) } : undefined,
  );
  if (result.replayed) res.setHeader("Idempotent-Replay", "true");
  res.status(result.status).json(result.body);
}

export async function listMine(req: Request, res: Response): Promise<void> {
  res.json(await service.listMine(req.user!));
}

export async function get(req: Request, res: Response): Promise<void> {
  res.json(await service.getById(req.user!, idOf(req)));
}

export async function updateDraft(req: Request, res: Response): Promise<void> {
  res.json(
    await service.updateDraft(context(req), req.user!, idOf(req), req.body as UpdateDraftBody),
  );
}

export async function submitDraft(req: Request, res: Response): Promise<void> {
  res.json(
    await service.submitDraft(context(req), req.user!, idOf(req), req.body as SubmitDraftBody),
  );
}

export async function deleteDraft(req: Request, res: Response): Promise<void> {
  await service.deleteDraft(context(req), req.user!, idOf(req));
  res.status(204).end();
}

export async function uploadDocument(req: Request, res: Response): Promise<void> {
  if (!req.file) {
    throw validation([{ path: "file", message: "A document is required." }]);
  }
  res.json(
    await service.uploadSupportingDocument(context(req), req.user!, idOf(req), {
      buffer: req.file.buffer,
      originalName: req.file.originalname,
    }),
  );
}

// --- Department Head (recommender) ---------------------------------------------------------------

export async function recommenderInbox(req: Request, res: Response): Promise<void> {
  res.json(await recommender.inbox(req.user!));
}

export async function recommenderInboxCount(req: Request, res: Response): Promise<void> {
  res.json(await recommender.inboxCount(req.user!));
}

export async function recommenderHistory(req: Request, res: Response): Promise<void> {
  res.json(await recommender.history(req.user!));
}

export async function recommend(req: Request, res: Response): Promise<void> {
  res.json(
    await recommender.recommend(context(req), req.user!, idOf(req), req.body as RecommendBody),
  );
}

export async function reject(req: Request, res: Response): Promise<void> {
  res.json(await recommender.reject(context(req), req.user!, idOf(req), req.body as RejectBody));
}

/** Shared endpoint: the caller's role picks the rules (head: note required, In-Charge: optional). */
export async function sendBackToApplicant(req: Request, res: Response): Promise<void> {
  const send =
    req.user!.role === "TransportInCharge"
      ? inCharge.sendBackByInCharge
      : recommender.sendBackByHead;
  res.json(await send(context(req), req.user!, idOf(req), req.body as SendBackBody));
}

export async function resubmit(req: Request, res: Response): Promise<void> {
  res.json(
    await service.resubmit(context(req), req.user!, idOf(req), req.body as ResubmitBody),
  );
}

export async function forward(req: Request, res: Response): Promise<void> {
  res.json(await inCharge.forward(context(req), req.user!, idOf(req)));
}

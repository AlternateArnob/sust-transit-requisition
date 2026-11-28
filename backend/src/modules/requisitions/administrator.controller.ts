import type { Request, Response } from "express";
import { auditContext } from "../../services/audit.js";
import * as administrator from "./administrator.service.js";
import type { RejectBody, SendBackToInChargeBody } from "./requisition.schemas.js";

/** `authenticate` + the Administrator role check ran first, so `req.user` is set. */
const context = (req: Request) => {
  const base = auditContext(req);
  return { ...base, actor: base.actor! };
};

const tripIdOf = (req: Request): string => String(req.params.tripId);

export async function approveTrip(req: Request, res: Response): Promise<void> {
  res.json(await administrator.approveTrip(context(req), req.user!, tripIdOf(req)));
}

export async function rejectTrip(req: Request, res: Response): Promise<void> {
  res.json(
    await administrator.rejectTrip(context(req), req.user!, tripIdOf(req), req.body as RejectBody),
  );
}

export async function resetDecision(req: Request, res: Response): Promise<void> {
  res.json(await administrator.resetDecision(context(req), req.user!, tripIdOf(req)));
}

export async function sendBackToInCharge(req: Request, res: Response): Promise<void> {
  res.json(
    await administrator.sendBackToInCharge(
      context(req),
      req.user!,
      String(req.params.id),
      req.body as SendBackToInChargeBody,
    ),
  );
}

import type { Request, Response } from "express";
import { auditContext } from "../../services/audit.js";
import { completeTrip } from "../requisitions/completion.service.js";
import type { MileageListQuery, RecordMileageBody } from "./mileage.schemas.js";
import * as service from "./mileage.service.js";

/** `authenticate` + the role check ran first, so `req.user` is set. */
const context = (req: Request) => {
  const base = auditContext(req);
  return { ...base, actor: base.actor! };
};

const tripIdOf = (req: Request): string => String(req.params.tripId);

export async function complete(req: Request, res: Response): Promise<void> {
  res.json(await completeTrip(context(req), req.user!, tripIdOf(req)));
}

export async function record(req: Request, res: Response): Promise<void> {
  const body = req.body as RecordMileageBody;
  res.status(201).json(await service.recordMileage(context(req), req.user!, tripIdOf(req), body));
}

export async function awaiting(req: Request, res: Response): Promise<void> {
  res.json(await service.awaiting(req.query as unknown as MileageListQuery));
}

export async function list(req: Request, res: Response): Promise<void> {
  res.json(await service.listEntries(req.query as unknown as MileageListQuery));
}

export async function mine(req: Request, res: Response): Promise<void> {
  res.json(await service.mine(req.user!));
}

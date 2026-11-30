import type { Request, Response } from "express";
import { auditContext } from "../../services/audit.js";
import type { GenerateDutySlipBody } from "./slip.schemas.js";
import * as service from "./slip.service.js";

/** `authenticate` + the role check ran first, so `req.user` is set. */
const context = (req: Request) => {
  const base = auditContext(req);
  return { ...base, actor: base.actor! };
};

const idOf = (req: Request): string => String(req.params.id);

export async function confirmationSlip(req: Request, res: Response): Promise<void> {
  res.json(await service.confirmationSlip(context(req), req.user!, idOf(req)));
}

export async function listDutySlips(req: Request, res: Response): Promise<void> {
  res.json(await service.listDutySlips(idOf(req)));
}

export async function generateDutySlip(req: Request, res: Response): Promise<void> {
  const body = req.body as GenerateDutySlipBody;
  res
    .status(201)
    .json(await service.generateDutySlip(context(req), req.user!, idOf(req), body.driverId));
}

export async function dutySlipData(req: Request, res: Response): Promise<void> {
  res.json(await service.dutySlipData(idOf(req), String(req.params.driverId)));
}

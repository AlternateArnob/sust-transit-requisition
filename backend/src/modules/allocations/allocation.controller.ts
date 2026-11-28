import type { Request, Response } from "express";
import { auditContext } from "../../services/audit.js";
import type { AssignVehicleBody } from "./allocation.schemas.js";
import * as service from "./allocation.service.js";

/** `authenticate` + the role check ran first, so `req.user` is set. */
const context = (req: Request) => {
  const base = auditContext(req);
  return { ...base, actor: base.actor! };
};

const tripIdOf = (req: Request): string => String(req.params.tripId);

export async function vehicleOptions(req: Request, res: Response): Promise<void> {
  res.json(await service.vehicleOptions(tripIdOf(req)));
}

export async function assign(req: Request, res: Response): Promise<void> {
  res.json(
    await service.assignVehicle(
      context(req),
      req.user!,
      tripIdOf(req),
      req.body as AssignVehicleBody,
    ),
  );
}

export async function remove(req: Request, res: Response): Promise<void> {
  await service.removeAllocation(context(req), req.user!, tripIdOf(req));
  res.status(204).end();
}

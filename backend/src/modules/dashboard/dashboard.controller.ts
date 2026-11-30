import type { Request, Response } from "express";
import * as service from "./dashboard.service.js";

/** `authenticate()` and the role check ran first, so `req.user` is set. */
export async function operations(req: Request, res: Response): Promise<void> {
  res.json(await service.operations(req.user!));
}

export async function applicant(req: Request, res: Response): Promise<void> {
  res.json(await service.applicant(req.user!));
}

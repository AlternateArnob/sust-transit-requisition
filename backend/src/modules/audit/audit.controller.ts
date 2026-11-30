import type { Request, Response } from "express";
import type { ListAuditLogsQuery } from "./audit.schemas.js";
import * as service from "./audit.service.js";

export async function list(req: Request, res: Response): Promise<void> {
  res.json(await service.listAuditLogs(req.query as unknown as ListAuditLogsQuery));
}

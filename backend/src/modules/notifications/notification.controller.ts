import type { Request, Response } from "express";
import type { NotificationListQuery } from "./notification.schemas.js";
import * as service from "./notification.service.js";

/** `authenticate()` ran first, so `req.user` is set. */
export async function list(req: Request, res: Response): Promise<void> {
  res.json(await service.listOwn(req.user!, req.query as unknown as NotificationListQuery));
}

export async function unreadCount(req: Request, res: Response): Promise<void> {
  res.json(await service.unreadCount(req.user!));
}

export async function read(req: Request, res: Response): Promise<void> {
  res.json(await service.markRead(req.user!, String(req.params.id)));
}

export async function readAll(req: Request, res: Response): Promise<void> {
  await service.markAllRead(req.user!);
  res.status(204).end();
}

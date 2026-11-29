import type { Request, Response } from "express";
import { getFileStore } from "../../services/fileStore.js";
import * as fileService from "./file.service.js";

/** Streams a stored file after the access check (Part 1 §12.17). */
export async function download(req: Request, res: Response): Promise<void> {
  const file = await fileService.getReadableFile(String(req.params.id), req.user!);

  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, max-age=0, must-revalidate");
  if (file.mime_type.startsWith("image/")) {
    res.setHeader("Content-Disposition", "inline");
  } else {
    res.attachment(file.original_name);
  }
  res.type(file.mime_type);

  await getFileStore().send(res, file);
}

import type { Request, Response } from "express";
import { IMPORT_TEMPLATE_CSV } from "../../domain/directoryImport.js";
import { auditContext } from "../../services/audit.js";
import type { CreatePersonAccountBody } from "../users/user.admin.schemas.js";
import * as users from "../users/user.admin.service.js";
import * as authorities from "./directory.authority.service.js";
import * as service from "./directory.admin.service.js";
import * as importService from "./directory.import.service.js";
import type {
  ListAuthoritiesQuery,
  ListDesignationsQuery,
  ListPeopleQuery,
  ListUnitsQuery,
} from "./directory.schemas.js";

/** `authenticate` + `requireRole("SuperAdmin")` ran first, so `req.user` is set. */
const context = (req: Request) => {
  const base = auditContext(req);
  return { ...base, actor: base.actor! };
};
const numericId = (req: Request) => Number(req.params.id);

export async function listUnits(req: Request, res: Response): Promise<void> {
  res.json(await service.listUnits(req.query as unknown as ListUnitsQuery));
}
export async function createUnit(req: Request, res: Response): Promise<void> {
  res.status(201).json(await service.createUnit(context(req), req.body));
}
export async function updateUnit(req: Request, res: Response): Promise<void> {
  res.json(await service.updateUnit(context(req), numericId(req), req.body));
}

export async function listDesignations(req: Request, res: Response): Promise<void> {
  res.json(await service.listDesignations(req.query as unknown as ListDesignationsQuery));
}
export async function createDesignation(req: Request, res: Response): Promise<void> {
  res.status(201).json(await service.createDesignation(context(req), req.body));
}
export async function updateDesignation(req: Request, res: Response): Promise<void> {
  res.json(await service.updateDesignation(context(req), numericId(req), req.body));
}

export async function deleteUnit(req: Request, res: Response): Promise<void> {
  await service.deleteUnit(context(req), numericId(req));
  res.status(204).end();
}
export async function deleteDesignation(req: Request, res: Response): Promise<void> {
  await service.deleteDesignation(context(req), numericId(req));
  res.status(204).end();
}

export async function listPeople(req: Request, res: Response): Promise<void> {
  res.json(await service.listPeople(req.query as unknown as ListPeopleQuery));
}
export async function getPerson(req: Request, res: Response): Promise<void> {
  res.json(await service.getPerson(String(req.params.id)));
}
export async function createPerson(req: Request, res: Response): Promise<void> {
  res.status(201).json(await service.createPerson(context(req), req.body));
}
export async function updatePerson(req: Request, res: Response): Promise<void> {
  res.json(await service.updatePerson(context(req), String(req.params.id), req.body));
}

export async function deactivatePerson(req: Request, res: Response): Promise<void> {
  res.json(await service.deactivatePerson(context(req), String(req.params.id), req.body));
}
export async function reactivatePerson(req: Request, res: Response): Promise<void> {
  res.json(await service.reactivatePerson(context(req), String(req.params.id)));
}
export async function resetAccount(req: Request, res: Response): Promise<void> {
  res.json(await service.resetAccount(context(req), String(req.params.id), req.body));
}

export function importTemplate(_req: Request, res: Response): void {
  res
    .status(200)
    .type("text/csv; charset=utf-8")
    .set("Content-Disposition", 'attachment; filename="directory-template.csv"')
    .send(IMPORT_TEMPLATE_CSV);
}
export async function importPreview(req: Request, res: Response): Promise<void> {
  res.status(201).json(await importService.preview(context(req), req.file));
}
export async function importConfirm(req: Request, res: Response): Promise<void> {
  res.json(await importService.confirm(context(req), String(req.params.batchId)));
}

/** Creates the person's account with the password the Super Admin typed (no email code). */
export async function createPersonAccount(req: Request, res: Response): Promise<void> {
  const { password } = req.body as CreatePersonAccountBody;
  res.status(201).json(await users.createForPerson(context(req), String(req.params.id), password));
}

// --- approval authorities (D6) ---------------------------------------------------------------

export async function listAuthorities(req: Request, res: Response): Promise<void> {
  res.json(await authorities.listAuthorities(req.query as unknown as ListAuthoritiesQuery));
}
export async function assignAuthority(req: Request, res: Response): Promise<void> {
  res.status(201).json(await authorities.assignAuthority(context(req), req.body));
}
export async function revokeAuthority(req: Request, res: Response): Promise<void> {
  res.json(await authorities.revokeAuthority(context(req), String(req.params.id)));
}

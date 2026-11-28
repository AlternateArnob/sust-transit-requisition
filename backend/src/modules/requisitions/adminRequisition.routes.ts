import type { Request, Response } from "express";
import { Router } from "express";
import { isAdminRole } from "../../domain/permissions.js";
import { authenticate, requireCapability } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import * as service from "./adminRequisition.service.js";
import { adminListQuery, type AdminListQuery } from "./adminRequisition.schemas.js";
import { requisitionIdParams } from "./requisition.schemas.js";

/** `/admin/requisitions`: the Transport Office's list and detail (In-Charge, Administrator, Super Admin). */
export const adminRequisitionsRouter = Router();

adminRequisitionsRouter.use(authenticate(), requireCapability(isAdminRole));

adminRequisitionsRouter.get(
  "/",
  validate({ query: adminListQuery }),
  async (req: Request, res: Response) => {
    res.json(await service.list(req.user!, req.query as unknown as AdminListQuery));
  },
);

adminRequisitionsRouter.get(
  "/:id",
  validate({ params: requisitionIdParams }),
  async (req: Request, res: Response) => {
    res.json(await service.detail(req.user!, String(req.params.id)));
  },
);

import { Router } from "express";
import { administratorTripsRouter } from "./modules/requisitions/administrator.routes.js";
import { adminRequisitionsRouter } from "./modules/requisitions/adminRequisition.routes.js";
import { tripsRouter } from "./modules/allocations/allocation.routes.js";
import { auditLogsRouter } from "./modules/audit/audit.routes.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes.js";
import { directoryRouter } from "./modules/directory/directory.routes.js";
import { driversRouter } from "./modules/drivers/driver.routes.js";
import { filesRouter } from "./modules/files/file.routes.js";
import { healthRouter } from "./modules/health/health.routes.js";
import { mileageRouter, mileageTripsRouter } from "./modules/mileage/mileage.routes.js";
import { notificationsRouter } from "./modules/notifications/notification.routes.js";
import { offDaysRouter } from "./modules/offDays/offDay.routes.js";
import {
  recommenderRouter,
  requisitionsRouter,
} from "./modules/requisitions/requisition.routes.js";
import {
  scheduleLookupRouter,
  transportScheduleRouter,
} from "./modules/transportSchedule/transportSchedule.routes.js";
import { internalRouter } from "./modules/maintenance/maintenance.routes.js";
import { meRouter } from "./modules/users/profile.routes.js";
import { usersRouter } from "./modules/users/user.admin.routes.js";
import { vehiclesRouter } from "./modules/vehicles/vehicle.routes.js";

/** Mounted at env.API_BASE_PATH by app.ts. Later steps register their module routers here. */
export const apiRouter = Router();

apiRouter.use(healthRouter);
apiRouter.use("/internal", internalRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/directory", directoryRouter);
apiRouter.use("/me", meRouter);
apiRouter.use("/files", filesRouter);
apiRouter.use("/users", usersRouter);
apiRouter.use("/drivers", driversRouter);
apiRouter.use("/vehicles", vehiclesRouter);
apiRouter.use("/off-days", offDaysRouter);
apiRouter.use("/transport-schedule", transportScheduleRouter);
apiRouter.use("/schedule", scheduleLookupRouter);
apiRouter.use("/requisitions", requisitionsRouter);
apiRouter.use("/recommender", recommenderRouter);
apiRouter.use("/trips", tripsRouter);
apiRouter.use("/trips", administratorTripsRouter);
apiRouter.use("/trips", mileageTripsRouter);
apiRouter.use("/mileage", mileageRouter);
apiRouter.use("/admin/requisitions", adminRequisitionsRouter);
apiRouter.use("/notifications", notificationsRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/audit-logs", auditLogsRouter);

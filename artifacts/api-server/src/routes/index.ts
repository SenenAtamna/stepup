import { Router, type IRouter } from "express";
import healthRouter from "./health";
import smartContentRouter from "./smart-content";
import generatePdfRouter from "./generate-pdf";
import createUserRouter from "./create-user";
import childFilesRouter from "./child-files";
import adminSubscriptionRouter from "./admin-subscription";
import joinRequestsRouter from "./join-requests";

const router: IRouter = Router();

router.use(healthRouter);
router.use(smartContentRouter);
router.use(generatePdfRouter);
router.use(createUserRouter);
router.use(childFilesRouter);
router.use(adminSubscriptionRouter);
router.use(joinRequestsRouter);

export default router;

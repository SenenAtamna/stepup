import { Router, type IRouter } from "express";
import healthRouter from "./health";
import smartContentRouter from "./smart-content";
import generatePdfRouter from "./generate-pdf";
import createUserRouter from "./create-user";
import childFilesRouter from "./child-files";
import adminSubscriptionRouter from "./admin-subscription";
import joinRequestsRouter from "./join-requests";
import documentDeliveriesRouter from "./document-deliveries";
import childSharingRouter from "./child-sharing";
import sessionPreparationsRouter from "./session-preparations";
import profileRouter from "./profile";
import adminChildCountsRouter from "./admin-child-counts";
import adminUsersRouter from "./admin-users";
import childrenRouter from "./children";
import adminSupportMessagesRouter from "./admin-support-messages";
import adminAIUsageRouter from "./admin-ai-usage";

const router: IRouter = Router();

router.use(healthRouter);
router.use(smartContentRouter);
router.use(generatePdfRouter);
router.use(createUserRouter);
router.use(childFilesRouter);
router.use(adminSubscriptionRouter);
router.use(joinRequestsRouter);
router.use(documentDeliveriesRouter);
router.use(childSharingRouter);
router.use(sessionPreparationsRouter);
router.use(profileRouter);
router.use(adminChildCountsRouter);
router.use(adminUsersRouter);
router.use(childrenRouter);
router.use(adminSupportMessagesRouter);
router.use(adminAIUsageRouter);

export default router;

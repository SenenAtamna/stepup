import { Router, type IRouter } from "express";
import healthRouter from "./health";
import smartContentRouter from "./smart-content";
import generatePdfRouter from "./generate-pdf";
import createUserRouter from "./create-user";
import childFilesRouter from "./child-files";

const router: IRouter = Router();

router.use(healthRouter);
router.use(smartContentRouter);
router.use(generatePdfRouter);
router.use(createUserRouter);
router.use(childFilesRouter);

export default router;

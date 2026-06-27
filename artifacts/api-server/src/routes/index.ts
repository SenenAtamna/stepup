import { Router, type IRouter } from "express";
import healthRouter from "./health";
import smartContentRouter from "./smart-content";
import generatePdfRouter from "./generate-pdf";
import createUserRouter from "./create-user";

const router: IRouter = Router();

router.use(healthRouter);
router.use(smartContentRouter);
router.use(generatePdfRouter);
router.use(createUserRouter);

export default router;

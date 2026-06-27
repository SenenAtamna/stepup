import { Router, type IRouter } from "express";
import healthRouter from "./health";
import smartContentRouter from "./smart-content";

const router: IRouter = Router();

router.use(healthRouter);
router.use(smartContentRouter);

export default router;

import { Router } from "express";
import { getCities, getEventCategories, getPlaceTypes } from "./catalog.controller";

const router = Router();

router.get("/cities", getCities);
router.get("/place-types", getPlaceTypes);
router.get("/event-categories", getEventCategories);

export default router;


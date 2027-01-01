import { authorizeRoles } from "../middleware/authMiddleware.js";
// Backend/routes/classroomRoutes.js
import express from "express";
import { 
  createClassroom, 
  joinClassroom, 
  getClassrooms,
  getClassroomById,
  deleteClassroom // ✅ NEW
} from "../controllers/classroomController.js";

const router = express.Router();

router.post("/create", authorizeRoles("teacher"), createClassroom);
router.post("/join", authorizeRoles("student"), joinClassroom);
router.get("/", getClassrooms);
router.get("/:classId", getClassroomById);
router.delete("/:classId", authorizeRoles("teacher"), deleteClassroom); // ✅ NEW - Delete classroom

export default router;
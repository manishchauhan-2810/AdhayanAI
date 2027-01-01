import Quiz from "../models/Quiz.js";
import QuizSubmission from "../models/QuizSubmission.js";
import Assignment from "../models/Assignment.js";
import AssignmentSubmission from "../models/AssignmentSubmission.js";
import TestPaper from "../models/TestPaper.js";
import TestSubmission from "../models/TestSubmission.js";
import { assessmentRoutes } from "../controllers/assessmentController.js";
import { submissionRoutes } from "../controllers/submissionController.js";

const types = [
  { Model: Quiz, Submission: QuizSubmission, kind: "quiz", key: "quizId", plural: "quizzes", label: "Quiz", route: "quiz", path: "quiz" },
  { Model: Assignment, Submission: AssignmentSubmission, kind: "assignment", key: "assignmentId", plural: "assignments", label: "Assignment", route: "assignment", path: "assignment" },
  { Model: TestPaper, Submission: TestSubmission, kind: "testPaper", key: "testPaperId", plural: "testPapers", label: "Test paper", route: "test", path: "test-paper" }
];

export function mountAssessments(app) {
  for (const config of types) {
    app.use("/api/" + config.path, assessmentRoutes(config));
    app.use("/api/" + config.route + "-submission", submissionRoutes(config));
  }
}

// FrontendStudent/src/api/assignmentApi.js
import axios from "../client";



// Get active assignments for classroom
export const getActiveAssignments = async (classroomId) => {
  const res = await axios.get(`/assignment/active/classroom/${classroomId}`);
  return res.data;
};

// Get assignment by ID
export const getAssignmentById = async (assignmentId) => {
  const res = await axios.get(`/assignment/${assignmentId}`);
  return res.data;
};

// Submit assignment
export const submitAssignment = async (assignmentId, studentId, answers) => {
  const res = await axios.post(`/assignment-submission/submit`, {
    assignmentId,
    studentId,
    answers
  });
  return res.data;
};

// Check if student submitted
export const checkSubmission = async (assignmentId, studentId) => {
  const res = await axios.get(`/assignment-submission/check/${assignmentId}/${studentId}`);
  return res.data;
};

// Get assignment result
export const getAssignmentResult = async (assignmentId, studentId) => {
  const res = await axios.get(`/assignment-submission/result/${assignmentId}/${studentId}`);
  return res.data;
};
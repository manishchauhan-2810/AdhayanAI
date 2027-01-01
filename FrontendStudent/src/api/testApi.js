// FrontendStudent/src/api/testApi.js
import axios from "../client";



// Get active test papers for classroom
export const getActiveTestPapers = async (classroomId) => {
  const res = await axios.get(`/test-paper/active/classroom/${classroomId}`);
  return res.data;
};

// Get test paper by ID
export const getTestPaperById = async (testId) => {
  const res = await axios.get(`/test-paper/${testId}`);
  return res.data;
};

// Submit test
export const submitTest = async (testPaperId, studentId, answers) => {
  const res = await axios.post(`/test-submission/submit`, {
    testPaperId,
    studentId,
    answers
  });
  return res.data;
};

// Check if student submitted
export const checkSubmission = async (testPaperId, studentId) => {
  const res = await axios.get(`/test-submission/check/${testPaperId}/${studentId}`);
  return res.data;
};

// Get test result
export const getTestResult = async (testPaperId, studentId) => {
  const res = await axios.get(`/test-submission/result/${testPaperId}/${studentId}`);
  return res.data;
};
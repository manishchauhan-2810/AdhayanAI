// FrontendTeacher/src/api/classroomApi.js
import axios, { apiClient, API as base } from "../client";

const API = apiClient(base + "/classroom");

// ✅ Create new classroom
export const createClassroom = async (teacherId, name, subject, color) => {
  try {
    const response = await API.post("/create", { teacherId, name, subject, color });
    return response.data;
  } catch (error) {
    console.error("Error creating classroom:", error);
    throw error;
  }
};

// ✅ Join classroom
export const joinClassroom = async (studentId, classCode) => {
  try {
    const response = await API.post("/join", { studentId, classCode });
    return response.data;
  } catch (error) {
    console.error("Error joining classroom:", error);
    throw error;
  }
};

// ✅ Get classrooms for teacher/student
export const getClassrooms = async (userId, role) => {
  try {
    const response = await API.get("/", { params: { userId, role } });
    return response.data.classrooms;
  } catch (error) {
    console.error("Error fetching classrooms:", error);
    throw error;
  }
};

// ✅ Get single classroom details with populated students
export const getClassroomDetails = async (classId) => {
  try {
    const response = await axios.get(`/classroom/${classId}`);
    return response.data;
  } catch (error) {
    console.error("Error fetching classroom details:", error);
    throw error;
  }
};

// ✅ NEW - Delete classroom
export const deleteClassroom = async (classId, teacherId) => {
  try {
    const response = await API.delete(`/${classId}`, {
      data: { teacherId }
    });
    return response.data;
  } catch (error) {
    console.error("Error deleting classroom:", error);
    throw error;
  }
};
import axios from "../client";

export const getDoubts = async (classId) => {
  const res = await axios.get(`/doubts/${classId}`);
  return res.data;
};

export const createDoubt = async (payload) => {
  const res = await axios.post("/doubts", payload);
  return res.data;
};

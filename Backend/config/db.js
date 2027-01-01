import mongoose from "mongoose";

export default async function connectDB() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("MongoDB connected.");
  } catch (error) {
    throw new Error("Cannot connect to MongoDB. Check MONGODB_URI and database access. " + error.name);
  }
}

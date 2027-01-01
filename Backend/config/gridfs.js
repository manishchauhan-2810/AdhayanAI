import mongoose from "mongoose";

// Use the application's connected database so files and metadata stay together.
export function notesBucket() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "notes" });
}

import { embeddings, modelName } from "../rag/embeddings.js";
const vector = await embeddings.embedQuery("Classroom notes");
console.log(modelName, "is ready.", vector.length, "dimensions.");

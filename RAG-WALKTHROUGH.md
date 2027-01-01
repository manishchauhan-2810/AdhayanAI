# How RAG works in Adhyayan.ai

Start with [README.md](README.md) to install and run the project.

## A question you can trace

Suppose a teacher uploads a ten-page operating systems PDF. Page 10 says “The Bluebird scheduler assigns 37 milliseconds to each job.” A student asks “What time quantum does Bluebird use?”

The system looks for evidence in that student's classroom. If the best passage is on page 10, the model receives the passage with a number such as 1. A possible answer is “Each job gets 37 milliseconds [1].” Clicking [1] opens the PDF at page 10. The citation number is the position in the search results. The original page number comes from the PDF reader.

RAG means retrieval-augmented generation. The application looks up passages at request time and uses them to supply context for a language model. Updating a PDF changes the evidence available for the next request. This process does not train the language model.

## 1. Upload and index

1. **Authenticate.** Each React portal uses src/client.js to read the session token and attach it to API calls. Backend/middleware/authMiddleware.js verifies the JWT and loads the user. Backend/middleware/access.js checks the classroom record. The uploader must be the owner.
2. **Save the original.** POST /api/notes/upload receives a PDF, a title and a classroom ID. Backend/controllers/noteController.js streams the file to MongoDB GridFS, stores the file ID on Note and marks the note pending. The UI can display the original immediately.
3. **Extract pages.** Backend/rag/indexing.js claims queued work from MongoDB. Backend/utils/pdfExtractor.js uses PDF.js to extract text from each page. It returns LangChain Document objects with pageContent and metadata.page. Empty pages are skipped without renumbering the remaining pages.
4. **Split.** RecursiveCharacterTextSplitter divides each page into passages of up to 750 characters with a target overlap of 110 characters. It prefers natural separators. The overlap helps keep a sentence near a boundary available in adjacent chunks. Splitting each page separately preserves page attribution.
5. **Embed.** In Backend/rag/embeddings.js, MiniLMEmbeddings implements the LangChain Embeddings interface. Its embedDocuments method uses Transformers.js and a quantized MiniLM model running on the server CPU. It converts each passage into a normalized 384-dimensional vector. A vector is a list of numbers used to compare texts by meaning.
6. **Store.** Backend/models/NoteChunk.js keeps the vector, passage text, classroom ID, note ID, page, position and revision. A completed revision becomes searchable only after every batch succeeds. The note's status changes to ready. The UI displays the page and passage counts.
7. **Maintain.** Missing or failed jobs can be queued from Notes or through Backend/scripts/reindex.js. Replacing an index removes the preceding revision after activation. Deleting a note removes the corresponding searchable passages, question bank and original file. Deleting a class also removes its notes, so check the class before confirming deletion. Existing assessments and submissions are separate records.

## 2. Retrieve and answer

Both portals use src/Pages/AskNotes.jsx. The page sends this kind of request to POST /api/rag/ask with a bearer token.

~~~json
{
  "classroomId": "CLASSROOM_ID_FROM_MONGODB",
  "question": "What time quantum does Bluebird use?"
}
~~~

The optional noteIds array further limits search to selected notes. The interface offers a single PDF or all ready PDFs. The API supports 1 to 12 explicit IDs. Omit noteIds to search the whole class.

The flow in Backend/routes/ragRoutes.js is short enough to read end to end.

| Step | Code to look for | Why it matters |
| --- | --- | --- |
| Check request | retrieverFor in Backend/rag/retriever.js | Validates membership and intersects requested IDs with ready notes for this classroom. A mixed selection containing unauthorized notes is rejected. |
| Retrieve | retriever.invoke(question) | LangChain calls ClassroomRetriever._getRelevantDocuments. The question goes through embedQuery using the same model as the stored passages. |
| Rank | similarity in Backend/rag/retriever.js | Computes cosine similarity by dot product of normalized vectors. Adds up to 0.12 for exact term matches. Keeps at most five passages scoring at least 0.27. These scores indicate retrieval rank. They do not measure factual certainty. |
| Augment | asSources and generateJSON | Numbers the selected passages. Only the question, passage numbers and text are needed in the Q&A prompt. |
| Generate | Backend/rag/chain.js | ChatPromptTemplate builds system and user messages. ChatGroq invokes the configured language model. JsonOutputParser reads JSON. Zod checks the expected fields. |
| Check and display | Backend/routes/ragRoutes.js and src/Pages/AskNotes.jsx | Rejects absent or out-of-range citation IDs. The server attaches real page, title, excerpt and file ID from retrieval. PdfView requests the file with authorization and uses PDF.js to draw the referenced page. The viewer has Previous, Next and Download PDF controls. |

A weak match can return an insufficient-evidence message without calling Groq. The same response appears if the model says the evidence is insufficient or produces invalid citation numbers. A valid number shows where to look. It cannot establish that every sentence in an answer is true. Review the displayed passage.

### Where LangChain fits

The actual calls, abbreviated from the project, are below.

~~~js
const documents = await splitter.splitDocuments(pages);
const vectors = await embeddings.embedDocuments(batch.map(d => d.pageContent));
const sources = asSources(await retriever.invoke(question));
const chain = prompt.pipe(model).pipe(new JsonOutputParser());
const raw = await chain.invoke({ task, input: JSON.stringify(input) });
~~~

LangChain supplies the document format, splitter, embeddings and retriever interfaces, prompt template, model adapter, composition and output parser. Our code supplies the class checks, retrieval algorithm and database queries. Transformers.js computes the vectors, Groq runs the generation model, Express handles requests and MongoDB stores the data. You can follow the imports from @langchain/core, @langchain/textsplitters and @langchain/groq in Backend/rag.

## 3. Create and check assessments

The three assessment endpoints use a common controller. Backend/routes/assessments.js maps each URL to its schema. Backend/controllers/assessmentController.js calls draftFromNotes in Backend/rag/assessments.js.

For a topic such as “CPU scheduling”, the server embeds that focus. If the teacher leaves it blank, the query uses note titles and general learning objectives. It ranks passages from each selected PDF, then takes turns across files to collect up to 12 passages. This coverage mode always includes material from each selected file. Check that questions really address the focus, especially when the PDF barely mentions it.

| Feature | Endpoint | Output |
| --- | --- | --- |
| Quiz | POST /api/quiz/generate-ai | 20 multiple-choice questions, four options each and an exact matching key |
| Assignment | POST /api/assignment/generate-ai | Five short answers worth two marks each |
| Test paper | POST /api/test-paper/generate-ai | Five short, four medium and two long answers, totaling 50 marks |
| Practice bank | POST /api/question-bank/generate | 30 practice questions for one PDF, 10 per difficulty level |

The model returns each question with a source number. The server verifies structure, counts and source range, maps the number to the original page, and saves a draft for the teacher. The bank is private to the teacher and can be regenerated. Students see published assessments without answer keys in the question list.

**Grading.** Backend/controllers/submissionController.js derives student identity from the session, checks the submission window and matches answers against the saved questions. Quiz scoring compares options directly. For written work, buildRubric retrieves a passage for each teacher question from the original selected notes. The server sends the passage, question, teacher key, guidelines and student answer to Groq in batches of up to four answers. It gives blank answers zero, validates the returned marks and saves feedback only after the complete submission is valid. A failed call leaves that submission pending. Teachers can modify marks and publish results. If source PDFs have been removed, use manual grading.

## Boundaries and operational choices

- New uploads accept PDFs up to 10 MB, 400 pages, 1.2 million extracted characters and 3,000 passages. Split larger files. The server does not perform OCR. The default embedding model works best with English text.
- The app uses an exact vector scan over the allowed MongoDB records with bounded batches. This keeps local setup simple. Latency grows with classroom size, especially for grading, which searches once per question. A large deployment should move ranking into a vector index with the same classroom and revision restrictions.
- Groq receives selected text and questions for generation. Written grading also sends student answer text and the marking rubric. The original PDF and embeddings stay in your database. Keep keys on the backend. Use appropriate classroom permissions before processing real coursework.
- Drafts and answers depend on the selected model, its quotas and retrieved content. Validate important answers and marks. The test fixture checks integration and validation logic. Use your own Groq key to judge live answer quality.
- Classroom discussions use the database and Socket.IO. They are separate from AI queries. The app does not treat classmates' messages as official study material.
- For a public deployment, plan for provider quotas, request throttling, monitoring, backups and a background job system for large grading batches. This code is designed for a classroom project and local demonstration.

## How to explain it in an interview

“I built a retrieval pipeline with LangChain.js for a virtual classroom. A teacher uploads a PDF, and the backend splits its pages into overlapping passages. MiniLM embeds the passages locally, and MongoDB stores the vectors with classroom and page metadata. For each question, a custom retriever searches only authorized notes. A LangChain prompt passes the strongest passages to a Groq-hosted model. I show page citations so students can verify answers. The same retrieval layer supports teacher drafts and written-answer feedback, with teachers controlling final marks and publication.”

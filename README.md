# Adhyayan.ai

A classroom app with two React portals, an Express API and a shared MongoDB database. Teachers can index handouts, create assessments from them and review marks. Students can ask questions with page references, join discussions, take assessments and see published feedback.

## First run on Windows

Use Node.js 24 LTS with npm. Use either a running local MongoDB server or an existing MongoDB Atlas database. Get a [Groq API key](https://console.groq.com/keys) for generation. The embedding model runs on your machine. It needs internet access on first setup to download its files.

1. Extract the ZIP to a new folder. In VS Code, open the folder that contains this file and the three application folders. Open a PowerShell terminal there.
2. Run the following from that folder.

   ~~~powershell
   node --version
   npm run setup
   ~~~

   Setup runs npm ci inside Backend, FrontendStudent and FrontendTeacher. It creates Backend/.env with a random secret only if the file does not exist. It downloads MiniLM to Backend/.models and checks for 384 output values. You should see a message that the model is ready.

3. Open Backend/.env. Keep the generated JWT_SECRET. Fill GROQ_API_KEY with your own key. The default database is mongodb://127.0.0.1:27017/adhyayan. To use Atlas, set MONGODB_URI to your connection string including the database name and allow the backend to connect. To recover old PDFs, use the database that contains your old notes and GridFS files. A GitHub clone or source ZIP contains no classroom database.
4. Start MongoDB if you use it locally. For old notes, run npm run reindex once from the root, preferably before the server starts. Skip this for a new database.
5. Start all three services from the project root.

   ~~~powershell
   npm run dev
   ~~~

| Service | Local URL |
| --- | --- |
| Student | http://localhost:5173 |
| Teacher | http://localhost:5174 |
| API health | http://localhost:5000/ |

Use localhost in the browser. Keep the terminal open and press Ctrl+C to stop. For separate terminals, the equivalent commands from the root are npm --prefix Backend start, npm --prefix FrontendStudent run dev and npm --prefix FrontendTeacher run dev. Restart the backend when changing its environment settings.

## Try the complete workflow

1. Open the teacher portal, sign up, log in and create a class. Copy the displayed class code. Use a different email to register in the student portal, then choose Join Class and enter the code.
2. In the teacher's Notes tab, upload a title and a PDF with selectable text. Wait for **Ready for AI**. A file that is still being indexed can be previewed and downloaded. For an older file, click **Index PDF**. To retry or refresh a completed file, use **Reindex**.
3. Open **Ask Notes** from either portal. Pick one PDF or all ready PDFs. Ask a specific question, then open a numbered citation to inspect the passage and page. Each question is independent. Repeat with a topic missing from the document to check how the app handles insufficient evidence.
4. For a quick demo, use the original three-page sample in FrontendStudent/public/NoteCrafts_Synopsis_With_Diagrams.pdf. Ask “According to the synopsis, what does the Flashcard model represent?” Look for the model descriptions on page 3. That older PDF describes a previous design. This README describes the current code.
5. For assessment generation, use detailed course notes. Open Quizzes, Assignments or Test Papers and click **Create with AI**. Select ready notes, optionally enter a topic, and generate a draft. Open the editor to check questions, page references and keys. Edit before publishing. For a practice set, open **Question bank** on one ready PDF in Notes.
6. On the student side, open the relevant tab, complete the assessment and submit it. The server scores a quiz by comparing selected options with the saved answer key. For written work, the teacher opens results, asks AI to check pending submissions, reviews each answer and adjusts marks as needed. Use **Publish Results** to release them. A manual mark change requires publishing again. Students can reopen the tab to refresh.
7. Use **Doubts** for a live class discussion. Messages here go to the class, while Ask Notes sends a private question to the retrieval endpoint. Ask Notes does not post the question into the discussion.

Read [the code walkthrough](RAG-WALKTHROUGH.md) for the exact modules, example API requests, retrieval formula, limits and interview explanation.

## Troubleshooting

| Symptom | Next step |
| --- | --- |
| Setup cannot download the model | Allow the first download from Hugging Face. After installing dependencies, run npm --prefix Backend run prepare-model. Keep Backend/.models on a persistent drive. |
| MongoDB connection failed | Check the local MongoDB service or Atlas user, URI, database name and network access. A desktop database viewer alone does not start the database server. |
| No old classes or notes | Check the database name and sign in with the original account. Use npm run reindex for existing PDFs. |
| Indexing failed | Use an unlocked text PDF. Scanned images need OCR outside the app. Split very large files. Retry from Notes. A worker interrupted mid-file can reclaim a stale job after 15 minutes. |
| No AI response | Check the backend key and [available Groq models](https://console.groq.com/docs/models). A 429 indicates rate limiting. Wait before retrying. A 502 can mean a provider failure or output that failed validation. |
| Portal points at a previous deployment | If copying into an older checkout, replace old frontend .env settings with the values from each .env.example or remove stale overrides. Restart Vite. A new JWT secret requires signing in again. |
| Deployment on different domains | Set VITE_API_URL to the full API address ending in /api, set both portal URLs in each frontend, and list both allowed origins in Backend CLIENT_ORIGINS. Rebuild both frontends. Configure SPA fallback to index.html and support Socket.IO on the API host. |
| Empty result or missing pages | Confirm that the PDF has extractable text on those pages. Try a specific question and select the relevant PDF. Very short questions, diagrams and non-English pages can retrieve poorly. |

## What changed in this version

- The old direct Gemini calls and fixed-length excerpts were replaced by a LangChain retrieval pipeline with a Groq chat model. The original notes, classes, quizzes and submission collections are reused. Searchable passages live in a new collection.
- The original file upload, preview and assessment routes now check classroom ownership or enrolment. Submitted marks and answer keys stay hidden until the relevant result is available.
- Both portal logins now stay on the current domain. Teacher signup selects the teacher role, the course search works and class subject and colour selections persist. Environment examples replace the hardcoded deployment addresses.
- The teacher discussion reply path now works, and students can use the live discussion. The PDF viewer draws individual pages and offers a download option.
- Upcoming assessments, time zones, quiz submissions, manual mark edits and result visibility have additional checks. The published quiz and test end times govern the student timer.

## Maintenance

- npm run build builds both portals. npm run lint checks both React applications.
- npm test runs the ranking check. The integration check is opt-in. With a local MongoDB server running, set $env:TEST_MONGO_PORT = "27017" in PowerShell and run npm test. It uses a new randomly named local test database, removes it after the run and routes model requests to a local fixture. No real key is needed for this test.
- npm run reindex processes missing, failed or outdated indexes. To rebuild every available note run npm --prefix Backend run reindex -- --all.
- If you want to copy the project into an existing Git checkout, use a new branch, keep private .env files out of Git and remove the retired Gemini modules and older assessment controllers. The clean folder here can also be used directly. No Git history, database, API key, dependency directory or model cache is included.

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const root = __dirname;
const dataFile = process.env.DATA_FILE || path.join(root, "data", "submissions.json");
const port = Number(process.env.PORT) || 3000;
const maxBodyBytes = 64 * 1024;
const maxSubmissions = 10000;
const allowedFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/reponses.html", ["reponses.html", "text/html; charset=utf-8"]]
]);

let submissions = [];
let saveQueue = Promise.resolve();

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(value));
}

function isValidSubmission(value) {
  return value && Array.isArray(value.responses)
    && value.responses.length > 0 && value.responses.length <= 100
    && value.responses.every(response => response
      && typeof response.question === "string" && response.question.length <= 1000
      && typeof response.selectedAnswer === "string" && response.selectedAnswer.length <= 1000
      && typeof response.correctAnswer === "string" && response.correctAnswer.length <= 1000
      && typeof response.isCorrect === "boolean")
    && value.responses.every(response =>
      response.isCorrect === (response.selectedAnswer === response.correctAnswer));
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    let bytes = 0;
    let tooLarge = false;
    request.setEncoding("utf8");
    request.on("data", chunk => {
      if (tooLarge) return;
      bytes += Buffer.byteLength(chunk);
      if (bytes > maxBodyBytes) {
        tooLarge = true;
        reject(Object.assign(new Error("La requête est trop volumineuse."), { status: 413 }));
        return;
      }
      body += chunk;
    });
    request.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Le corps de la requête doit être un JSON valide."), { status: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function persistSubmissions() {
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    const temporaryFile = `${dataFile}.${randomUUID()}.tmp`;
    await fs.writeFile(temporaryFile, JSON.stringify(submissions), "utf8");
    await fs.rename(temporaryFile, dataFile);
  });
  return saveQueue;
}

async function handleApi(request, response, pathname) {
  if (pathname === "/api/submissions" && request.method === "GET") {
    sendJson(response, 200, { submissions });
    return;
  }
  if (pathname !== "/api/submissions") {
    sendJson(response, 404, { error: "Ressource introuvable." });
    return;
  }
  if (request.method !== "POST") {
    response.setHeader("Allow", "GET, POST");
    sendJson(response, 405, { error: "Méthode non autorisée." });
    return;
  }
  const submission = await readRequestBody(request);
  if (!isValidSubmission(submission)) {
    sendJson(response, 400, { error: "Les réponses du test sont incomplètes ou invalides." });
    return;
  }
  if (submissions.length >= maxSubmissions) {
    sendJson(response, 503, { error: "La capacité de stockage des résultats est atteinte." });
    return;
  }
  const correctCount = submission.responses.filter(answer => answer.isCorrect).length;
  const entry = {
    submissionId: randomUUID(),
    submittedAt: new Date().toISOString(),
    score: correctCount,
    total: submission.responses.length,
    percentage: Math.round(correctCount / submission.responses.length * 100),
    responses: submission.responses.map((answer, index) => ({
      questionNumber: index + 1,
      question: answer.question,
      selectedAnswer: answer.selectedAnswer,
      correctAnswer: answer.correctAnswer,
      isCorrect: answer.isCorrect
    }))
  };
  submissions.push(entry);
  try {
    await persistSubmissions();
  } catch (error) {
    const failedIndex = submissions.findIndex(item => item.submissionId === entry.submissionId);
    if (failedIndex >= 0) submissions.splice(failedIndex, 1);
    console.error("Impossible d’enregistrer le résultat du quiz.", error);
    sendJson(response, 500, { error: "Le résultat n’a pas pu être enregistré. Réessaie." });
    return;
  }
  sendJson(response, 201, { submission: entry });
}

const server = http.createServer(async (request, response) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'self'; frame-ancestors 'none'");
  const pathname = new URL(request.url, "http://localhost").pathname;
  try {
    if (pathname.startsWith("/api/")) {
      await handleApi(request, response, pathname);
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end();
      return;
    }
    const file = allowedFiles.get(pathname);
    if (!file) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Page introuvable.");
      return;
    }
    const content = await fs.readFile(path.join(root, file[0]));
    response.writeHead(200, {
      "Content-Type": file[1],
      "Cache-Control": "no-cache"
    });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch (error) {
    if (response.headersSent || response.destroyed) return;
    console.error("Erreur du serveur.", error);
    sendJson(response, error.status || 500, {
      error: error.status ? error.message : "Erreur interne du serveur."
    });
  }
});

async function start() {
  try {
    const content = await fs.readFile(dataFile, "utf8");
    const parsed = JSON.parse(content);
    if (!Array.isArray(parsed)) throw new Error("Le fichier de résultats doit contenir un tableau JSON.");
    submissions = parsed;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    await fs.writeFile(dataFile, "[]", "utf8");
  }
  server.listen(port, "0.0.0.0", () => {
    console.log(`Quiz en ligne à l’écoute sur le port ${port}.`);
  });
}

start().catch(error => {
  console.error("Impossible de démarrer le serveur du quiz.", error);
  process.exitCode = 1;
});


import express from "express";
import multer from "multer";
import OpenAI, { toFile } from "openai";
import archiver from "archiver";
import PDFDocument from "pdfkit";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID, timingSafeEqual } from "crypto";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const IMAGE_MODEL =
  process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";

const IMAGE_QUALITY = "low";
const IMAGE_SIZE = "1024x1536";
const PREVIEW_COUNT = 3;
const MAX_UPLOAD_SIZE = 12 * 1024 * 1024;
const MAX_PAGE_RETRIES = 2;
const JOB_EXPIRY = 3 * 60 * 60 * 1000;

const jobs = new Map();

const alphabet = [
  ["A", "Apple", "{name} enjoys a juicy red apple."],
  ["B", "Ball", "{name} plays happily with a colourful ball."],
  ["C", "Cat", "{name} meets a cute little cat."],
  ["D", "Dog", "{name} plays with a friendly dog."],
  ["E", "Elephant", "{name} meets a gentle elephant."],
  ["F", "Fish", "{name} watches colourful fish swimming."],
  ["G", "Giraffe", "{name} sees a tall giraffe."],
  ["H", "House", "{name} visits a beautiful little house."],
  ["I", "Ice Cream", "{name} enjoys delicious ice cream."],
  ["J", "Juice", "{name} drinks a glass of fresh juice."],
  ["K", "Kite", "{name} flies a bright kite."],
  ["L", "Lion", "{name} sees a friendly lion."],
  ["M", "Monkey", "{name} watches a playful monkey."],
  ["N", "Nest", "{name} discovers a little bird's nest."],
  ["O", "Orange", "{name} picks a fresh orange."],
  ["P", "Parrot", "{name} meets a colourful parrot."],
  ["Q", "Queen", "{name} visits a kind queen."],
  ["R", "Rabbit", "{name} plays with a fluffy rabbit."],
  ["S", "Sun", "{name} enjoys the warm sunshine."],
  ["T", "Train", "{name} takes a happy train ride."],
  ["U", "Umbrella", "{name} opens a colourful umbrella."],
  ["V", "Van", "{name} travels in a little van."],
  ["W", "Watch", "{name} looks at a lovely watch."],
  ["X", "Xylophone", "{name} plays a musical xylophone."],
  ["Y", "Yellow", "{name} finds a beautiful yellow flower."],
  ["Z", "Zebra", "{name} meets a striped zebra."]
];

const outfits = {
  A: "bright yellow T-shirt, blue denim dungarees and white sneakers",
  B: "royal blue traditional kurta, white pajama trousers and sandals",
  C: "red polo shirt, beige shorts and sporty shoes",
  D: "emerald green hoodie, dark blue jeans and sneakers",
  E: "white T-shirt, orange shorts and colourful sandals",
  F: "turquoise sports jersey, navy athletic shorts and running shoes",
  G: "orange and white striped shirt, denim shorts and sneakers",
  H: "bright yellow raincoat, waterproof trousers and rain boots",
  I: "purple knitted sweater, grey trousers and brown shoes",
  J: "light blue checked shirt, olive green shorts and sneakers",
  K: "magenta T-shirt, black jogger pants and colourful sneakers",
  L: "cream waistcoat over a maroon shirt, traditional trousers and shoes",
  M: "sky blue dungarees over a white T-shirt and red sneakers",
  N: "forest green kurta, cream pajama trousers and sandals",
  O: "orange sweatshirt, dark blue jeans and white sneakers",
  P: "pink floral shirt, white shorts and sandals",
  Q: "royal purple festive jacket, cream trousers and traditional shoes",
  R: "teal T-shirt, brown cargo shorts and sporty shoes",
  S: "light green summer shirt, navy shorts and sandals",
  T: "red and navy train-driver inspired outfit with a child-safe cap",
  U: "lavender sweater, dark grey trousers and colourful boots",
  V: "mustard yellow jacket, blue jeans and brown sneakers",
  W: "white and blue sailor-style shirt, navy shorts and shoes",
  X: "coral orange T-shirt, turquoise trousers and colourful sneakers",
  Y: "bright yellow festive kurta, white pajama and sandals",
  Z: "blue denim jacket over a red T-shirt, beige trousers and sneakers"
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_SIZE
  },
  fileFilter: (req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return cb(new Error("Upload a JPG, PNG or WebP image."));
    }
    cb(null, true);
  }
});

app.use(express.static(path.join(__dirname, "public")));

// OWNER AUTHENTICATION

function ownerAuth(req, res, next) {
  const configured = process.env.OWNER_ACCESS_TOKEN;

  if (!configured) {
    return res.status(503).json({
      error: "Owner access is not configured."
    });
  }

  const supplied = (req.headers.authorization || "")
    .replace(/^Bearer\s+/i, "");

  const a = Buffer.from(supplied);
  const b = Buffer.from(configured);

  if (!supplied || a.length !== b.length || !timingSafeEqual(a, b)) {
    return res.status(401).json({
      error: "Owner authentication required."
    });
  }

  next();
}

// JOB HELPERS

function readyCount(job) {
  return job.pages.filter(p => p.status === "ready").length;
}

function failedCount(job) {
  return job.pages.filter(p => p.status === "failed").length;
}

function updateStatus(job) {
  const preview = job.pages.slice(0, PREVIEW_COUNT);

  if (job.stage === "preview") {
    const inProgress = preview.some(p =>
      ["queued", "generating"].includes(p.status)
    );

    if (inProgress) {
      job.status = "preview_generating";
    } else if (preview.every(p => p.status === "ready")) {
      job.status = "awaiting_owner";
    } else {
      job.status = "preview_failed";
    }
  } else {
    if (job.pages.every(p => p.status === "ready")) {
      job.status = "completed";
    } else if (job.pages.every(p =>
      ["ready", "failed"].includes(p.status)
    )) {
      job.status = "partial_failed";
    } else {
      job.status = "generating_remaining";
    }
  }

  job.completed = readyCount(job);
  job.failed = failedCount(job);
  job.updatedAt = Date.now();
}

function getJob(req, res) {
  const job = jobs.get(req.params.id);

  if (!job) {
    res.status(404).json({
      error: "Storybook not found or expired."
    });
    return null;
  }

  return job;
}

// CUSTOMER DATA: ONLY A-C

function publicJob(job) {
  const pages = job.pages.slice(0, PREVIEW_COUNT);

  return {
    jobId: job.id,
    characterName: job.characterName,
    status: job.status,
    stage: job.stage,
    total: 3,
    previewCompleted: pages.filter(p => p.status === "ready").length,
    previewTotal: 3,
    pages: pages.map(p => ({
      index: p.index,
      letter: p.letter,
      word: p.word,
      sentence: p.sentence,
      status: p.status,
      retryCount: p.retryCount,
      error: p.error
    }))
  };
}

// OWNER DATA: ALL 26 PAGES

function ownerJob(job) {
  return {
    jobId: job.id,
    characterName: job.characterName,
    status: job.status,
    stage: job.stage,
    completed: readyCount(job),
    failed: failedCount(job),
    total: 26,
    pages: job.pages.map(p => ({
      index: p.index,
      letter: p.letter,
      word: p.word,
      sentence: p.sentence,
      status: p.status,
      retryCount: p.retryCount,
      error: p.error
    }))
  };
}

// IMAGE PROMPT

function makePrompt(name, letter, word, sentence, outfit) {
  return `
Create one premium children's alphabet storybook illustration.

CHARACTER IDENTITY:
Use the uploaded original photograph as the identity reference.
Preserve the child's recognizable face, face shape, skin tone,
eyes, hairstyle, hair colour and approximate age.
Use the same original photo for every page.

CHARACTER NAME: ${name}
PAGE: ${letter} - ${word}
STORY: ${sentence}

CLOTHING:
${outfit}

Do not copy clothing from the reference photograph.
Do not reuse clothing from another alphabet page.

SCENE:
Show ${name} naturally interacting with ${word}.
Create a suitable imaginative environment and a distinct pose.

STYLE:
Colourful premium 3D children's storybook illustration.
Soft cinematic lighting, cheerful colours, natural expression,
detailed but uncluttered surroundings and portrait composition.

Do not write the child's name or story inside the image.
No captions, random letters, watermarks or logos.
One complete portrait illustration. No collage.
`;
}

// GENERATE ONE PAGE

async function generatePage(job, index) {
  const [letter, word, template] = alphabet[index];

  const sentence = template.replaceAll(
    "{name}",
    job.characterName
  );

  const extension =
    job.mimeType === "image/png" ? "png" :
    job.mimeType === "image/webp" ? "webp" : "jpg";

  const reference = await toFile(
    job.photo,
    `original-child-reference.${extension}`,
    { type: job.mimeType }
  );

  const result = await openai.images.edit({
    model: IMAGE_MODEL,
    image: reference,
    prompt: makePrompt(
      job.characterName,
      letter,
      word,
      sentence,
      outfits[letter]
    ),
    size: IMAGE_SIZE,
    quality: IMAGE_QUALITY,
    output_format: "jpeg",
    output_compression: 88
  });

  const base64 = result.data?.[0]?.b64_json;

  if (!base64) {
    throw new Error(`No image returned for ${letter}.`);
  }

  return {
    buffer: Buffer.from(base64, "base64"),
    sentence
  };
}

// GENERATE PAGE AND UPDATE STATUS

async function generateOne(job, index) {
  const page = job.pages[index];

  page.status = "generating";
  page.error = null;
  updateStatus(job);

  try {
    const result = await generatePage(job, index);

    page.buffer = result.buffer;
    page.sentence = result.sentence;
    page.status = "ready";
    page.error = null;

    console.log(`${page.letter} completed.`);
  } catch (error) {
    console.error(`${page.letter} failed:`, error);

    page.status = "failed";
    page.error = error.message || "Image generation failed.";
  }

  updateStatus(job);
}

async function generateRange(job, start, end) {
  for (let i = start; i < end; i++) {
    if (job.pages[i].status !== "ready") {
      await generateOne(job, i);
    }
  }

  updateStatus(job);
}

// HEALTH CHECK

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    application: "A-Z Photo Storybook Generator",
    model: IMAGE_MODEL,
    ownerConfigured: Boolean(process.env.OWNER_ACCESS_TOKEN)
  });
});

// CUSTOMER: CREATE A-C

app.post("/api/storybooks", upload.single("photo"), async (req, res) => {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return res.status(500).json({
        error: "OpenAI API key is not configured."
      });
    }

    if (!req.file) {
      return res.status(400).json({
        error: "Please upload a reference photo."
      });
    }

    const characterName = String(
      req.body.characterName ||
      req.body.name ||
      req.body.childName ||
      ""
    ).trim().replace(/\s+/g, " ").slice(0, 40);

    if (!characterName) {
      return res.status(400).json({
        error: "Please enter a character name."
      });
    }

    const active = [...jobs.values()].some(job =>
      ["preview_generating", "generating_remaining"].includes(job.status)
    );

    if (active) {
      return res.status(429).json({
        error: "Another storybook is being generated. Please try later."
      });
    }

    const job = {
      id: randomUUID(),
      characterName,
      photo: req.file.buffer,
      mimeType: req.file.mimetype,

      pages: alphabet.map(([letter, word, sentence], index) => ({
        index,
        letter,
        word,
        sentence: sentence.replaceAll("{name}", characterName),
        status: "queued",
        retryCount: 0,
        error: null,
        buffer: null
      })),

      stage: "preview",
      status: "preview_generating",
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    jobs.set(job.id, job);

    res.status(202).json({
      jobId: job.id,
      characterName,
      status: job.status,
      previewTotal: 3
    });

    generateRange(job, 0, PREVIEW_COUNT).catch(error => {
      console.error("Preview generation error:", error);
      updateStatus(job);
    });

  } catch (error) {
    console.error("Create error:", error);

    if (!res.headersSent) {
      res.status(500).json({
        error: "Could not start storybook generation."
      });
    }
  }
});

// CUSTOMER: CHECK A-C PROGRESS

app.get("/api/storybooks/:id", (req, res) => {
  const job = getJob(req, res);
  if (job) res.json(publicJob(job));
});

// CUSTOMER: IMAGE ACCESS ONLY A-C

app.get("/api/storybooks/:id/pages/:index", (req, res) => {
  const job = getJob(req, res);
  if (!job) return;

  const index = Number(req.params.index);

  if (!Number.isInteger(index) || index < 0 || index >= PREVIEW_COUNT) {
    return res.status(403).json({
      error: "Only the three preview pages are available."
    });
  }

  const page = job.pages[index];

  if (page.status !== "ready" || !page.buffer) {
    return res.status(404).json({
      error: "Preview illustration is not ready."
    });
  }

  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Cache-Control", "no-store");
  res.send(page.buffer);
});

// OWNER: AUTHENTICATION

app.get("/api/owner/check", ownerAuth, (req, res) => {
  res.json({ ok: true });
});

// OWNER: LOAD COMPLETE JOB

app.get("/api/owner/storybooks/:id", ownerAuth, (req, res) => {
  const job = getJob(req, res);
  if (job) res.json(ownerJob(job));
});

// OWNER: GENERATE D-Z

app.post(
  "/api/owner/storybooks/:id/generate-remaining",
  ownerAuth,
  (req, res) => {
    const job = getJob(req, res);
    if (!job) return;

    if (job.stage !== "preview" || job.status !== "awaiting_owner") {
      return res.status(409).json({
        error: "All three preview pages must be ready before generating D-Z."
      });
    }

    job.stage = "remaining";
    job.status = "generating_remaining";

    res.status(202).json({
      message: "Generating the remaining 23 pages."
    });

    generateRange(job, 3, 26).catch(error => {
      console.error("D-Z generation error:", error);
      updateStatus(job);
    });
  }
);

// OWNER: RETRY FAILED PAGES

app.post(
  "/api/owner/storybooks/:id/pages/:index/retry",
  ownerAuth,
  async (req, res) => {
    const job = getJob(req, res);
    if (!job) return;

    const index = Number(req.params.index);

    if (!Number.isInteger(index) || index < 0 || index >= 26) {
      return res.status(400).json({
        error: "Invalid page index."
      });
    }

    const page = job.pages[index];

    if (page.status === "generating") {
      return res.status(409).json({
        error: "Page is already generating."
      });
    }

    if (page.status !== "failed") {
      return res.status(409).json({
        error: "Only failed pages can be retried."
      });
    }

    if (page.retryCount >= MAX_PAGE_RETRIES) {
      return res.status(429).json({
        error: "Maximum retry limit reached."
      });
    }

    if (index >= 3 && job.stage !== "remaining") {
      return res.status(409).json({
        error: "Generate D-Z first."
      });
    }

    page.retryCount++;

    res.status(202).json({
      message: `Retrying page ${page.letter}.`
    });

    generateOne(job, index).catch(error => {
      console.error("Retry error:", error);
    });
  }
);

// OWNER: DOWNLOAD ZIP

app.get(
  "/api/owner/storybooks/:id/download.zip",
  ownerAuth,
  (req, res) => {
    const job = getJob(req, res);
    if (!job) return;

    if (job.status !== "completed") {
      return res.status(409).json({
        error: "All 26 pages must be completed before downloading."
      });
    }

    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="az-storybook.zip"'
    );

    const archive = archiver("zip", {
      zlib: { level: 5 }
    });

    archive.on("error", error => {
      console.error("ZIP error:", error);

      if (!res.headersSent) res.status(500).end();
      else res.destroy(error);
    });

    archive.pipe(res);

    for (const page of job.pages) {
      archive.append(page.buffer, {
        name: `${page.letter}-${page.word}.jpg`
      });
    }

    archive.finalize();
  }
);

// OWNER: DOWNLOAD PDF

app.get(
  "/api/owner/storybooks/:id/download.pdf",
  ownerAuth,
  (req, res) => {
    const job = getJob(req, res);
    if (!job) return;

    if (job.status !== "completed") {
      return res.status(409).json({
        error: "All 26 pages must be completed before downloading."
      });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="az-storybook.pdf"'
    );

    const pdf = new PDFDocument({
      size: "A4",
      margin: 0,
      autoFirstPage: false,
      compress: true
    });

    pdf.on("error", error => {
      console.error("PDF error:", error);

      if (!res.headersSent) res.status(500).end();
      else res.destroy(error);
    });

    pdf.pipe(res);

    for (const page of job.pages) {
      pdf.addPage({ size: "A4", margin: 0 });

      pdf.image(page.buffer, 0, 0, {
        fit: [595.28, 841.89],
        align: "center",
        valign: "center"
      });
    }

    pdf.end();
  }
);

// TEMPORARY JOB CLEANUP

setInterval(() => {
  const now = Date.now();

  for (const [id, job] of jobs.entries()) {
    const active = [
      "preview_generating",
      "generating_remaining"
    ].includes(job.status);

    if (!active && now - job.updatedAt > JOB_EXPIRY) {
      jobs.delete(id);
    }
  }
}, 10 * 60 * 1000).unref();

// ERROR HANDLER

app.use((error, req, res, next) => {
  console.error("Application error:", error);

  if (res.headersSent) return next(error);

  res.status(error instanceof multer.MulterError ? 400 : 400).json({
    error: error.message || "Something went wrong."
  });
});

// START SERVER

app.listen(PORT, "0.0.0.0", () => {
  console.log(`A-Z Storybook server running on port ${PORT}`);
  console.log(`Image model: ${IMAGE_MODEL}`);
  console.log(`Image quality: ${IMAGE_QUALITY}`);
});

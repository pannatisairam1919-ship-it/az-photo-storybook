
import express from "express";
import multer from "multer";
import OpenAI, { toFile } from "openai";
import archiver from "archiver";
import PDFDocument from "pdfkit";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const IMAGE_MODEL =
  process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";

const MAX_UPLOAD_SIZE = 12 * 1024 * 1024;
const JOB_EXPIRY = 3 * 60 * 60 * 1000;

// Temporary in-memory storage.
// Jobs disappear if the server restarts.
const jobs = new Map();

const alphabet = [
  ["A", "Apple", "Yakshu enjoys a juicy red apple."],
  ["B", "Ball", "Yakshu plays happily with a colourful ball."],
  ["C", "Cat", "Yakshu meets a cute little cat."],
  ["D", "Dog", "Yakshu plays with a friendly dog."],
  ["E", "Elephant", "Yakshu meets a gentle elephant."],
  ["F", "Fish", "Yakshu watches colourful fish swimming."],
  ["G", "Giraffe", "Yakshu sees a tall giraffe."],
  ["H", "House", "Yakshu visits a beautiful little house."],
  ["I", "Ice Cream", "Yakshu enjoys delicious ice cream."],
  ["J", "Juice", "Yakshu drinks a glass of fresh juice."],
  ["K", "Kite", "Yakshu flies a bright kite."],
  ["L", "Lion", "Yakshu sees a friendly lion."],
  ["M", "Monkey", "Yakshu watches a playful monkey."],
  ["N", "Nest", "Yakshu discovers a little bird's nest."],
  ["O", "Orange", "Yakshu picks a fresh orange."],
  ["P", "Parrot", "Yakshu meets a colourful parrot."],
  ["Q", "Queen", "Yakshu visits a kind queen."],
  ["R", "Rabbit", "Yakshu plays with a fluffy rabbit."],
  ["S", "Sun", "Yakshu enjoys the warm sunshine."],
  ["T", "Train", "Yakshu takes a happy train ride."],
  ["U", "Umbrella", "Yakshu opens a colourful umbrella."],
  ["V", "Van", "Yakshu travels in a little van."],
  ["W", "Watch", "Yakshu looks at a lovely watch."],
  ["X", "Xylophone", "Yakshu plays a musical xylophone."],
  ["Y", "Yellow", "Yakshu finds a beautiful yellow flower."],
  ["Z", "Zebra", "Yakshu meets a striped zebra."]
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_SIZE
  },
  fileFilter: (req, file, callback) => {
    const allowed = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowed.includes(file.mimetype)) {
      return callback(
        new Error("Upload a JPG, PNG or WebP image.")
      );
    }

    callback(null, true);
  }
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    application: "A-Z Photo Storybook Generator"
  });
});

function makePrompt(characterName, letter, word, sentence) {
  return `
Create one beautiful children's alphabet storybook illustration.

REFERENCE PHOTO:
Use the uploaded photo as the visual identity reference
for the main child character.

CHARACTER:
The character's name is ${characterName}.
Preserve the recognizable facial identity, face shape,
eyes, hairstyle and overall appearance from the reference.
Do not replace the character with a different person.

STORY SCENE:
Letter: ${letter}
Word: ${word}
Story sentence: ${sentence}

Create a charming, colourful, polished 3D storybook
illustration suitable for a children's alphabet book.

Show the character naturally interacting with:
${word}.

STYLE:
- Warm, joyful children's picture-book atmosphere.
- Soft cinematic lighting.
- Beautiful colours and detailed surroundings.
- Friendly expressions and age-appropriate presentation.
- Portrait page composition.
- Keep the character clearly visible.
- Leave some uncluttered space at the top and bottom
  for the alphabet letter and story text.

IMPORTANT:
Do not add watermarks, logos, signatures or random text.
Do not create a collage or multiple panels.
Generate only one complete portrait illustration.
`;
}

async function generatePage(job, item, index) {
  const [letter, word, sentence] = item;

  const extension =
    job.mimeType === "image/png" ? "png" :
    job.mimeType === "image/webp" ? "webp" : "jpg";

  const reference = await toFile(
    job.photo,
    `reference.${extension}`,
    { type: job.mimeType }
  );

  const result = await openai.images.edit({
    model: IMAGE_MODEL,
    image: reference,
    prompt: makePrompt(
      job.characterName,
      letter,
      word,
      sentence
    ),
    size: "1024x1536",
    quality: "medium",
    output_format: "png"
  });

  const imageBase64 = result.data?.[0]?.b64_json;

  if (!imageBase64) {
    throw new Error(`No image returned for letter ${letter}.`);
  }

  return {
    index,
    letter,
    word,
    sentence,
    buffer: Buffer.from(imageBase64, "base64")
  };
}

async function processStorybook(job) {
  try {
    job.status = "processing";

    for (let i = 0; i < alphabet.length; i++) {
      const page = await generatePage(
        job,
        alphabet[i],
        i
      );

      job.pages.push(page);
      job.completed = job.pages.length;
      job.updatedAt = Date.now();
    }

    job.status = "completed";
    job.updatedAt = Date.now();

  } catch (error) {
    console.error("Storybook generation error:", error);

    job.status = "failed";
    job.error =
      "Image generation failed. Check your API billing, model access and server logs.";
    job.updatedAt = Date.now();
  }
}

// Start a new A-Z storybook.
app.post(
  "/api/storybooks",
  upload.single("photo"),
  async (req, res) => {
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

      const activeJob = [...jobs.values()].some(
        job => job.status === "processing"
      );

      if (activeJob) {
        return res.status(429).json({
          error: "Another storybook is being generated. Please try later."
        });
      }

      const characterName =
        String(req.body.characterName || "Yakshu")
          .trim()
          .slice(0, 40);

      if (!characterName) {
        return res.status(400).json({
          error: "Please enter a character name."
        });
      }

      const job = {
        id: randomUUID(),
        characterName,
        photo: req.file.buffer,
        mimeType: req.file.mimetype,
        pages: [],
        completed: 0,
        total: alphabet.length,
        status: "queued",
        error: null,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      jobs.set(job.id, job);

      res.status(202).json({
        jobId: job.id,
        status: job.status,
        total: job.total
      });

      // Run in the background after responding.
      processStorybook(job);

    } catch (error) {
      console.error(error);

      res.status(500).json({
        error: "Could not start storybook generation."
      });
    }
  }
);

// Check generation progress.
app.get("/api/storybooks/:id", (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job) {
    return res.status(404).json({
      error: "Storybook not found or expired."
    });
  }

  res.json({
    jobId: job.id,
    characterName: job.characterName,
    status: job.status,
    completed: job.completed,
    total: job.total,
    error: job.error
  });
});

// Preview or download one generated illustration.
app.get(
  "/api/storybooks/:id/pages/:index",
  (req, res) => {
    const job = jobs.get(req.params.id);
    const index = Number(req.params.index);

    if (!job || !Number.isInteger(index) ||
        index < 0 || index >= job.pages.length) {
      return res.status(404).json({
        error: "Page not found."
      });
    }

    const page = job.pages[index];

    res.setHeader("Content-Type", "image/png");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${page.letter}-${page.word}.png"`
    );

    res.send(page.buffer);
  }
);

// Download all generated images as a ZIP.
app.get("/api/storybooks/:id/download.zip", (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job || job.status !== "completed") {
    return res.status(409).json({
      error: "The complete storybook is not ready yet."
    });
  }

  res.setHeader(
    "Content-Type",
    "application/zip"
  );

  res.setHeader(
    "Content-Disposition",
    'attachment; filename="az-storybook.zip"'
  );

  const archive = archiver("zip", {
    zlib: { level: 5 }
  });

  archive.on("error", error => {
    console.error("ZIP error:", error);
    if (!res.headersSent) {
      res.status(500).end();
    }
  });

  archive.pipe(res);

  for (const page of job.pages) {
    archive.append(page.buffer, {
      name: `${page.letter}-${page.word}.png`
    });
  }

  archive.finalize();
});

// Download all generated illustrations as a PDF.
app.get("/api/storybooks/:id/download.pdf", (req, res) => {
  const job = jobs.get(req.params.id);

  if (!job || job.status !== "completed") {
    return res.status(409).json({
      error: "The complete storybook is not ready yet."
    });
  }

  res.setHeader(
    "Content-Type",
    "application/pdf"
  );

  res.setHeader(
    "Content-Disposition",
    'attachment; filename="az-storybook.pdf"'
  );

  const pdf = new PDFDocument({
    size: "A4",
    margin: 0,
    autoFirstPage: false
  });

  pdf.pipe(res);

  for (const page of job.pages) {
    pdf.addPage({
      size: "A4",
      margin: 0
    });

    pdf.image(
      page.buffer,
      0,
      0,
      {
        fit: [595.28, 841.89],
        align: "center",
        valign: "center"
      }
    );
  }

  pdf.end();
});

// Remove old completed or failed jobs.
setInterval(() => {
  const now = Date.now();

  for (const [id, job] of jobs.entries()) {
    if (
      job.status !== "processing" &&
      now - job.updatedAt > JOB_EXPIRY
    ) {
      jobs.delete(id);
    }
  }
}, 10 * 60 * 1000).unref();

// Handle upload and application errors.
app.use((error, req, res, next) => {
  console.error(error);

  if (res.headersSent) {
    return next(error);
  }

  res.status(400).json({
    error: error.message || "Something went wrong."
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(
    `A-Z Storybook server running on port ${PORT}`
  );
});

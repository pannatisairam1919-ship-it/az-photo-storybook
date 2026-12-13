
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

const jobs = new Map();

// =====================================
// A-Z ALPHABET STORY DATA
// {name} is replaced with the user's
// entered character name.
// =====================================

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

// =====================================
// FILE UPLOAD CONFIGURATION
// =====================================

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

// Serve frontend files from public folder.
app.use(express.static(path.join(__dirname, "public")));

// =====================================
// HEALTH CHECK
// =====================================

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    application: "A-Z Photo Storybook Generator"
  });
});

// =====================================
// PERSONALIZED IMAGE PROMPT
// =====================================

function makePrompt(characterName, letter, word, sentence) {

  return `
Create one beautiful children's alphabet storybook illustration.

REFERENCE PHOTO:
Use the uploaded photo as the visual identity reference
for the main character.

CHARACTER NAME:
${characterName}

IMPORTANT CHARACTER IDENTITY:
- The character's name is ${characterName}.
- Preserve the recognizable facial identity from the
  uploaded reference photo.
- Maintain similar face shape, eyes, hairstyle and
  overall appearance.
- Use the same main character throughout the A-Z book.
- Do not replace the character with another person.
- Do not use the name Yakshu unless the supplied
  character name is actually Yakshu.

STORY SCENE:
Alphabet letter: ${letter}
Alphabet word: ${word}
Story: ${sentence}

ILLUSTRATION:
Show the main character naturally interacting with
${word}.

Create a charming, colourful, polished 3D children's
storybook illustration.

VISUAL STYLE:
- Warm and joyful children's picture-book atmosphere.
- Soft cinematic lighting.
- Beautiful colours and detailed surroundings.
- Friendly and natural expressions.
- Age-appropriate presentation.
- Portrait page composition.
- Keep the character clearly visible.
- Leave uncluttered space at the top and bottom
  for the alphabet letter and story text.

TEXT INSTRUCTIONS:
- Do not write the character name inside the image.
- Do not add story sentences inside the illustration.
- Do not add random letters or words.
- Do not add watermarks, logos or signatures.

IMAGE COMPOSITION:
- Generate only one complete portrait illustration.
- Do not create a collage or multiple panels.
- Make the image suitable for a children's A-Z book.
`;
}

// =====================================
// GENERATE ONE ALPHABET PAGE
// =====================================

async function generatePage(job, item, index) {

  const [letter, word, sentenceTemplate] = item;

  // Replace {name} with the actual user-entered name.
  const sentence = sentenceTemplate.replaceAll(
    "{name}",
    job.characterName
  );

  const extension =
    job.mimeType === "image/png" ? "png" :
    job.mimeType === "image/webp" ? "webp" : "jpg";

  const reference = await toFile(
    job.photo,
    `reference.${extension}`,
    { type: job.mimeType }
  );

  const prompt = makePrompt(
    job.characterName,
    letter,
    word,
    sentence
  );

  console.log(
    `Generating ${letter} for character: ${job.characterName}`
  );

  const result = await openai.images.edit({
    model: IMAGE_MODEL,
    image: reference,
    prompt,
    size: "1024x1536",
    quality: "medium",
    output_format: "png"
  });

  const imageBase64 = result.data?.[0]?.b64_json;

  if (!imageBase64) {
    throw new Error(
      `No image returned for letter ${letter}.`
    );
  }

  return {
    index,
    letter,
    word,
    sentence,
    buffer: Buffer.from(imageBase64, "base64")
  };
}

// =====================================
// PROCESS COMPLETE STORYBOOK
// =====================================

async function processStorybook(job) {

  try {

    job.status = "processing";

    console.log(
      `Starting A-Z storybook for ${job.characterName}`
    );

    for (let i = 0; i < alphabet.length; i++) {

      const page = await generatePage(
        job,
        alphabet[i],
        i
      );

      job.pages.push(page);

      job.completed = job.pages.length;
      job.updatedAt = Date.now();

      console.log(
        `${job.characterName}: ${page.letter} completed. ` +
        `${job.completed}/26`
      );
    }

    job.status = "completed";
    job.updatedAt = Date.now();

    console.log(
      `Storybook completed for ${job.characterName}`
    );

  } catch (error) {

    console.error(
      "Storybook generation error:",
      error
    );

    job.status = "failed";

    job.error =
      "Image generation failed. Check OpenAI API billing, model access and server logs.";

    job.updatedAt = Date.now();
  }
}

// =====================================
// START NEW STORYBOOK
// =====================================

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

      // Get the actual name entered by the user.
      const characterName = String(
        req.body.characterName || ""
      )
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 40);

      if (!characterName) {
        return res.status(400).json({
          error: "Please enter a character name."
        });
      }

      // Prevent simultaneous generation jobs.
      const activeJob = [...jobs.values()].some(
        job => job.status === "processing" ||
               job.status === "queued"
      );

      if (activeJob) {
        return res.status(429).json({
          error: "Another storybook is being generated. Please try later."
        });
      }

      // Create a new personalized job.
      const job = {
        id: randomUUID(),

        characterName: characterName,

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

      console.log(
        `New storybook requested by character: ${job.characterName}`
      );

      // Respond immediately to frontend.
      res.status(202).json({
        jobId: job.id,
        characterName: job.characterName,
        status: job.status,
        total: job.total
      });

      // Generate images in the background.
      processStorybook(job);

    } catch (error) {

      console.error(
        "Could not start storybook:",
        error
      );

      res.status(500).json({
        error: "Could not start storybook generation."
      });
    }
  }
);

// =====================================
// CHECK GENERATION PROGRESS
// =====================================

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

// =====================================
// PREVIEW ONE GENERATED PAGE
// =====================================

app.get(
  "/api/storybooks/:id/pages/:index",

  (req, res) => {

    const job = jobs.get(req.params.id);

    const index = Number(req.params.index);

    if (
      !job ||
      !Number.isInteger(index) ||
      index < 0 ||
      index >= job.pages.length
    ) {
      return res.status(404).json({
        error: "Page not found."
      });
    }

    const page = job.pages[index];

    res.setHeader(
      "Content-Type",
      "image/png"
    );

    res.setHeader(
      "Content-Disposition",
      `inline; filename="${page.letter}-${page.word}.png"`
    );

    res.send(page.buffer);
  }
);

// =====================================
// DOWNLOAD ALL IMAGES AS ZIP
// =====================================

app.get(
  "/api/storybooks/:id/download.zip",

  (req, res) => {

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
  }
);

// =====================================
// DOWNLOAD STORYBOOK AS PDF
// =====================================

app.get(
  "/api/storybooks/:id/download.pdf",

  (req, res) => {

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
  }
);

// =====================================
// CLEAN UP EXPIRED JOBS
// =====================================

setInterval(() => {

  const now = Date.now();

  for (const [id, job] of jobs.entries()) {

    if (
      job.status !== "processing" &&
      job.status !== "queued" &&
      now - job.updatedAt > JOB_EXPIRY
    ) {
      jobs.delete(id);
    }
  }

}, 10 * 60 * 1000).unref();

// =====================================
// ERROR HANDLING
// =====================================

app.use((error, req, res, next) => {

  console.error("Application error:", error);

  if (res.headersSent) {
    return next(error);
  }

  res.status(400).json({
    error: error.message || "Something went wrong."
  });
});

// =====================================
// START SERVER
// =====================================

app.listen(PORT, "0.0.0.0", () => {

  console.log(
    `A-Z Storybook server running on port ${PORT}`
  );

  console.log(
    `Image model: ${IMAGE_MODEL}`
  );
});
        

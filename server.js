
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
// A-Z STORY DATA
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
// UNIQUE OUTFITS FOR EVERY LETTER
// =====================================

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
// IMAGE PROMPT
// =====================================

function makePrompt(
  characterName,
  letter,
  word,
  sentence,
  outfit
) {
  return `
Create one beautiful children's alphabet storybook illustration.

CHARACTER NAME:
${characterName}

CHARACTER IDENTITY REFERENCE:
Use the supplied reference image ONLY to understand
the main child's facial identity.

Preserve:
- Same recognizable face and face shape.
- Same skin tone.
- Same eye shape and appearance.
- Same hairstyle and hair colour.
- Same approximate age and childlike appearance.

The main character must look like the same child
throughout all 26 illustrations.

IMPORTANT CLOTHING RULES:
The outfit for this specific page is:

${outfit}

- Dress the child in exactly this outfit.
- The outfit must be clearly visible.
- Do not copy clothing from the reference image.
- Do not reuse the outfit from another alphabet page.
- Do not retain the reference image's clothing colours.
- Do not combine the new outfit with the old outfit.
- Keep clothing age-appropriate and natural.

IMPORTANT:
The reference image is for facial identity only.
Do not copy its pose, background, scene or clothing.

STORY SCENE:
Alphabet letter: ${letter}
Alphabet word: ${word}
Story: ${sentence}

SCENE INSTRUCTIONS:
Show ${characterName} naturally interacting with ${word}.
Create a new pose and a suitable environment for this
alphabet activity.

VISUAL STYLE:
- Colourful 3D children's storybook illustration.
- Soft cinematic lighting.
- Beautiful, cheerful colours.
- Detailed but uncluttered surroundings.
- Friendly natural expression.
- High-quality children's picture-book appearance.
- Portrait page composition.
- Character clearly visible from head to toe.

TEXT INSTRUCTIONS:
- Do not write the child's name inside the image.
- Do not add story sentences inside the illustration.
- Do not add random letters or words.
- No watermarks, logos or signatures.

COMPOSITION:
- One complete portrait illustration.
- No collage or multiple panels.
- Suitable for a printed children's A-Z book.
`;
}

// =====================================
// GENERATE ONE ALPHABET PAGE
// =====================================

async function generatePage(job, item, index) {
  const [letter, word, sentenceTemplate] = item;

  const sentence = sentenceTemplate.replaceAll(
    "{name}",
    job.characterName
  );

  const outfit = outfits[letter];

  // Page A uses the original uploaded photograph.
  // Pages B-Z use the generated A-page as the
  // consistent character identity reference.

  const isFirstPage = index === 0;

  const referenceBuffer = isFirstPage
    ? job.photo
    : job.characterReferenceImage;

  const referenceMimeType = isFirstPage
    ? job.mimeType
    : "image/png";

  const extension =
    referenceMimeType === "image/png" ? "png" :
    referenceMimeType === "image/webp" ? "webp" : "jpg";

  if (!referenceBuffer) {
    throw new Error(
      "Character reference image is unavailable."
    );
  }

  const reference = await toFile(
    referenceBuffer,
    `character-reference.${extension}`,
    { type: referenceMimeType }
  );

  const prompt = makePrompt(
    job.characterName,
    letter,
    word,
    sentence,
    outfit
  );

  console.log(
    `Generating ${letter} for ${job.characterName}. Outfit: ${outfit}`
  );

  const result = await openai.images.edit({
    model: IMAGE_MODEL,
    image: reference,
    prompt,
    size: "1024x1536",
    quality: "low",
    output_format: "png"
  });

  const imageBase64 = result.data?.[0]?.b64_json;

  if (!imageBase64) {
    throw new Error(
      `No image returned for letter ${letter}.`
    );
  }

  const buffer = Buffer.from(imageBase64, "base64");

  // Save page A as the reference for all remaining pages.
  if (isFirstPage) {
    job.characterReferenceImage = buffer;
  }

  return {
    index,
    letter,
    word,
    sentence,
    outfit,
    buffer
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
    console.error("Storybook generation error:", error);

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

      const activeJob = [...jobs.values()].some(
        job =>
          job.status === "processing" ||
          job.status === "queued"
      );

      if (activeJob) {
        return res.status(429).json({
          error: "Another storybook is being generated. Please try later."
        });
      }

      const job = {
        id: randomUUID(),
        characterName,
        photo: req.file.buffer,
        mimeType: req.file.mimetype,

        // Generated after page A is completed.
        characterReferenceImage: null,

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
        `New storybook requested by ${characterName}`
      );

      res.status(202).json({
        jobId: job.id,
        characterName: job.characterName,
        status: job.status,
        total: job.total
      });

      processStorybook(job);

    } catch (error) {
      console.error("Could not start storybook:", error);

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

    res.setHeader("Content-Type", "image/png");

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

    res.setHeader("Content-Type", "application/pdf");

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

  console.log(`Image model: ${IMAGE_MODEL}`);
  console.log("Image quality: low");
  console.log("Outfit variation: enabled for all 26 letters");
});

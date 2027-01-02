import express from "express";
import multer from "multer";
import OpenAI, { toFile } from "openai";
import archiver from "archiver";
import PDFDocument from "pdfkit";
import sharp from "sharp";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID, timingSafeEqual } from "crypto";
import { readFile } from "fs/promises";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = path.dirname(fileURLToPath(import.meta.url));

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";
const IMAGE_SIZE = "1024x1536";
const IMAGE_QUALITY = "medium";
const COVER_IMAGE_SIZE = "1024x1536";
const COVER_IMAGE_QUALITY = "medium";

const FRONT_COVER_TEMPLATE = path.join(
  ROOT,
  "public",
  "front-cover-template.png"
);

const BACK_COVER_PATH = path.join(
  ROOT,
  "public",
  "back-cover.png"
);


// PRINT SETTINGS - 8 x 12 inches at 300 DPI
const PRINT_WIDTH = 2400;
const PRINT_HEIGHT = 3600;
const PRINT_DPI = 300;
const PREVIEW_COUNT = 3;
const MAX_UPLOAD_SIZE = 12 * 1024 * 1024;
const MAX_PAGE_RETRIES = 3;
const JOB_EXPIRY = 3 * 60 * 60 * 1000;

const jobs = new Map();
// Independent owner custom-letter jobs.
// These jobs do not use or modify customer-order jobs.
const customLetterJobs = new Map();

app.use(express.json());
app.use(express.static(path.join(ROOT, "public")));

// ==========================================
// A-Z STORYBOOK CONTENT
// ==========================================

const alphabet = [
  ["A", "Apple", "A is for Apple. The character picks a shiny red apple."],
  ["B", "Ball", "B is for Ball. The character plays with a colourful ball."],
  ["C", "Cat", "C is for Cat. The character meets a cute little cat."],
  ["D", "Dog", "D is for Dog. The character makes a new puppy friend."],
  ["E", "Elephant", "E is for Elephant. The character meets a gentle elephant."],
  ["F", "Fish", "F is for Fish. The character watches fish swim."],
  ["G", "Giraffe", "G is for Giraffe. The character sees a tall giraffe."],
  ["H", "House", "H is for House. The character builds a little dream house."],
  ["I", "Ice Cream", "I is for Ice Cream. The character enjoys a yummy treat."],
  ["J", "Juice", "J is for Juice. The character drinks fresh fruit juice."],
  ["K", "Kite", "K is for Kite. The character flies a kite in the sky."],
  ["L", "Lion", "L is for Lion. The character meets the king of the jungle."],
  ["M", "Monkey", "M is for Monkey. The character watches a playful monkey."],
  ["N", "Nest", "N is for Nest. The character discovers a bird's nest."],
  ["O", "Orange", "O is for Orange. The character finds a juicy orange."],
  ["P", "Parrot", "P is for Parrot. The character meets a colourful parrot."],
  ["Q", "Queen", "Q is for Queen. The character visits a kind queen."],
  ["R", "Rabbit", "R is for Rabbit. The character plays with a fluffy rabbit."],
  ["S", "Sun", "S is for Sun. The character enjoys a sunny morning."],
  ["T", "Train", "T is for Train. The character goes on a train adventure."],
  ["U", "Umbrella", "U is for Umbrella. The character dances in the rain."],
  ["V", "Van", "V is for Van. The character takes a fun road trip."],
  ["W", "Watch", "W is for Watch. The character learns to tell the time."],
  ["X", "Xylophone", "X is for Xylophone. The character plays a happy tune."],
  ["Y", "Yellow", "Y is for Yellow. The character finds a bright yellow flower."],
  ["Z", "Zebra", "Z is for Zebra. The character meets a striped zebra."]
].map(([letter, word, sentence]) => ({
  letter,
  word,
  sentence
}));

const scenes = [
  "A sunny orchard filled with shiny red apples and green trees.",
  "A colourful playground with a bright ball and green grass.",
  "A cosy garden with a cute friendly cat.",
  "A cheerful park with a playful puppy.",
  "A beautiful wildlife sanctuary with a gentle elephant.",
  "A clear blue pond with colourful fish swimming.",
  "A green safari landscape with a tall giraffe.",
  "A colourful garden beside a beautiful little house.",
  "A cheerful ice cream shop with colourful decorations.",
  "A tropical fruit garden with fresh juice.",
  "A sunny open field with a colourful kite flying.",
  "A lush green jungle with a friendly lion.",
  "A tropical forest with a playful monkey.",
  "A leafy tree with a little bird nest.",
  "A sunny fruit garden filled with orange trees.",
  "A tropical garden with a colourful parrot.",
  "A beautiful royal palace with a friendly queen.",
  "A flower garden with a fluffy rabbit.",
  "A sunny meadow with bright flowers.",
  "A beautiful railway station with a colourful train.",
  "A rainy garden with colourful umbrellas.",
  "A scenic country road with a cheerful van.",
  "A colourful learning room with a watch.",
  "A musical room with a bright xylophone.",
  "A flower garden filled with yellow flowers.",
  "A green safari landscape with a friendly zebra."
];

// ==========================================
// CLOTHING AND POSE RANDOMISATION
// ==========================================

const outfits = [
  "casual round-neck T-shirt and denim jeans",
  "colourful polo T-shirt and shorts",
  "stylish hoodie and jogger pants",
  "checked casual shirt and trousers",
  "denim jacket over a plain T-shirt",
  "striped T-shirt and cotton shorts",
  "smart casual shirt and chinos",
  "colourful sweatshirt and jeans",
  "modern athletic tracksuit",
  "sports jersey and sports shorts",
  "sleeveless sports T-shirt and joggers",
  "stylish bomber jacket and jeans",
  "casual blazer over a modern T-shirt",
  "summer shirt and cargo shorts",
  "zip-up sports jacket and track pants",
  "colour-blocked athletic outfit",
  "modern oversized T-shirt and cargo pants",
  "varsity jacket and denim jeans",
  "premium casual shirt and slim-fit trousers",
  "running T-shirt and athletic shorts",
  "stylish denim shirt and chinos",
  "modern windbreaker jacket and joggers",
  "basketball jersey and sports shorts",
  "comfortable activewear set",
  "modern sweatshirt and cargo trousers",
  "fashionable layered casual outfit"
];
const colours = [
  "royal blue and white", "mustard yellow and navy",
  "emerald green and cream", "coral orange and beige",
  "lavender and white", "burgundy and cream",
  "turquoise and grey", "sky blue and dark blue",
  "mint green and white", "magenta and charcoal",
  "peach and olive green", "red and beige",
  "purple and gold", "teal and mustard",
  "pink and navy", "orange and turquoise",
  "forest green and brown", "cream and maroon",
  "aqua and coral", "lime green and navy",
  "chocolate brown and cream", "peach and white",
  "cobalt blue and yellow", "dusty rose and grey",
  "sea green and beige", "sunshine yellow and white"
];

const poses = [
  "standing naturally and smiling",
  "walking happily towards the camera",
  "sitting comfortably and smiling",
  "slightly turning towards the camera",
  "raising one hand excitedly",
  "looking at the featured object curiously",
  "kneeling and interacting with the object",
  "gently reaching towards the featured object",
  "standing sideways with a natural smile",
  "jumping joyfully",
  "holding the featured object naturally",
  "looking towards the background with wonder",
  "sitting on a colourful bench",
  "taking a playful step forward",
  "waving happily towards the camera",
  "bending slightly to explore something",
  "standing with hands naturally positioned",
  "laughing naturally",
  "turning around to look at the object",
  "walking through the environment",
  "sitting on the grass and smiling",
  "standing with one foot slightly forward",
  "pointing towards the featured object",
  "looking upwards with excitement",
  "holding both hands together happily",
  "standing beside the featured object"
];

function shuffle(array) {
  const result = [...array];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function createPageStyles() {
  const a = shuffle(outfits);
  const b = shuffle(colours);
  const c = shuffle(poses);

  return alphabet.map((_, index) => ({
    outfit: a[index],
    colour: b[index],
    pose: c[index]
  }));
}

// ==========================================
// UPLOAD CONFIGURATION
// ==========================================

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_SIZE },
  fileFilter(req, file, callback) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return callback(new Error("Please upload a JPG, PNG or WebP image."));
    }

    callback(null, true);
  }
});

// ==========================================
// OWNER AUTHENTICATION
// ==========================================

function ownerAuth(req, res, next) {
  const expectedToken = process.env.OWNER_ACCESS_TOKEN;
  const suppliedToken = (req.headers.authorization || "")
    .replace(/^Bearer\s+/i, "");

  if (!expectedToken) {
    return res.status(500).json({
      error: "OWNER_ACCESS_TOKEN is not configured in Render."
    });
  }

  const expected = Buffer.from(expectedToken);
  const supplied = Buffer.from(suppliedToken);

  if (
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  ) {
    return res.status(401).json({
      error: "Invalid owner access token."
    });
  }

  next();
}

// ==========================================
// JOB HELPERS
// ==========================================

function getJob(id) {
  return jobs.get(id);
}

function readyCount(job) {
  return job.pages.filter(p => p.status === "ready").length;
}

function failedCount(job) {
  return job.pages.filter(p => p.status === "failed").length;
}

function updateStatus(job) {
  const ready = readyCount(job);
  const failed = failedCount(job);
  const processing = job.pages.some(p => p.status === "processing");

  if (ready === 26) {
    job.status = "completed";
  } else if (processing) {
    job.status = ready >= 3 ? "generating_remaining" : "processing";
  } else if (ready >= 3) {
    job.status = failed ? "partial" : "preview_ready";
  } else if (failed) {
    job.status = ready ? "preview_failed" : "failed";
  } else {
    job.status = "processing";
  }

  job.updatedAt = Date.now();
}

function getStage(job) {
  if (job.generatingRemaining) return "generating_remaining";

  if (job.pages.some(p => p.status === "processing")) {
    return readyCount(job) >= 3
      ? "generating_remaining"
      : "generating_preview";
  }

  if (job.status === "completed") return "completed";
  if (job.status === "preview_ready") return "preview_ready";
  if (job.status === "preview_failed") return "preview_failed";
  if (job.status === "failed") return "failed";

  return job.status;
}


function publicJob(job) {
  return {
    id: job.id,
    jobId: job.id,
    orderId: job.id,
    characterName: job.characterName,
    status: job.status,
    stage: getStage(job),

    frontCoverStatus: job.frontCoverStatus,
    frontCoverError: job.frontCoverError,

    pages: job.pages.slice(0, 3).map(p => ({
      index: p.index,
      letter: p.letter,
      word: p.word,
      sentence: p.sentence,
      status: p.status,
      error: p.error
    })),

    readyCount: readyCount(job),
    failedCount: failedCount(job)
  };
}


function ownerJob(job) {
  if (!job.ownerImageToken) {
    job.ownerImageToken = randomUUID();
  }

  return {
    id: job.id,
    jobId: job.id,
    orderId: job.id,
    characterName: job.characterName,
    status: job.status,
    stage: getStage(job),

    frontCoverStatus: job.frontCoverStatus,
    frontCoverError: job.frontCoverError,

    pages: job.pages.map(p => ({
      index: p.index,
      letter: p.letter,
      word: p.word,
      sentence: p.sentence,
      status: p.status,
      error: p.error,
      retries: p.retries,

      imageUrl:
        p.status === "ready" && p.image
          ? `/api/owner-image/${encodeURIComponent(job.id)}/pages/${p.index}?token=${job.ownerImageToken}`
          : null
    })),

    readyCount: readyCount(job),
failedCount: failedCount(job),

nextBatchStart: job.nextBatchStart ?? 3,
generatingRemaining: job.generatingRemaining,

generationBusy: job.generationBusy ?? false,
pendingBatch: job.pendingBatch ?? null,
customPendingRelease: job.customPendingRelease ?? [],
batchError: job.batchError || null
  };
}


// ==========================================
// IMAGE PROMPT
// ==========================================


function makePrompt(job, index, customSentence = null) {
  const item = alphabet[index];
  const scene = scenes[index];
  const style = job.pageStyles[index];
  const name = job.characterName.trim();

  // Remove "A is for Apple." and retain only the story.
  const sentenceSource =
  customSentence || job.pages[index].sentence || item.sentence;

const sentence = sentenceSource
  .replace(/^[A-Z]\s+is\s+for\s+[^.]+\.\s*/i, "")
  .replace(/The character/gi, name);

  const displayLetter =
    item.letter + item.letter.toLowerCase();

  const emotionalDirection = [
    "Show genuine excitement while discovering the apple.",
    "Show energetic happiness while playing with the ball.",
    "Show tenderness and affection while meeting the cat.",
    "Show joyful excitement while making friends with the puppy.",
    "Show wonder while interacting with the elephant.",
    "Show curiosity while observing colourful fish.",
    "Show surprise while looking up at the giraffe.",
    "Show happiness while building the little house.",
    "Show delight while enjoying ice cream.",
    "Show refreshing happiness while drinking fruit juice.",
    "Show excitement while flying the kite.",
    "Show curiosity while meeting the lion.",
    "Show playful amusement while watching the monkey.",
    "Show curiosity while discovering the bird's nest.",
    "Show delight while discovering the orange.",
    "Show excitement while meeting the colourful parrot.",
    "Show admiration while visiting the queen.",
    "Show affection while playing with the rabbit.",
    "Show peaceful happiness while enjoying the sunshine.",
    "Show adventurous excitement while exploring the train.",
    "Show playful joy while dancing in the rain.",
    "Show excitement during the road trip.",
    "Show curiosity while learning the time.",
    "Show musical excitement while playing the xylophone.",
    "Show delight while discovering yellow flowers.",
    "Show friendly excitement while meeting the zebra."
  ];

  return `
Create ONE premium-quality vertical A-Z children's
storybook illustration.

CHARACTER NAME:
${name}

REFERENCE PHOTO AND FACE IDENTITY:

Use the uploaded original photograph as the primary
identity reference for the child.

Preserve the child's recognizable facial identity,
including face shape, eyes, nose, lips, skin tone,
hairline and distinctive facial features.

Keep the face realistic, natural and consistent.
Do not replace the child with a generic character.
Never use another generated page as the face reference.

ART STYLE:

Premium realistic 3D children's storybook illustration.
High-end animated movie quality with realistic facial
details, expressive eyes, natural hair and soft skin texture.

Beautiful cinematic lighting, rich colours,
natural proportions and polished professional quality.

PAGE CONTENT:

Alphabet: ${item.letter}
Featured word: ${item.word}
Main heading: ${displayLetter}

SCENE:

${scene}

CHARACTER ACTION:

${style.pose}

CLOTHING:

${style.outfit}
Colour combination: ${style.colour}

Use only the specified outfit.
Use modern casual western clothing or sportswear.
Do not add religious clothing or religious headwear.
Keep the character's head uncovered.

FACIAL EXPRESSION:

${emotionalDirection[index]}

Make the facial expression match the action and story.
Use natural body language and believable hand positions.

TOP ALPHABET HEADING:

Display ONLY "${displayLetter}".

Position the letters in the UPPER-LEFT CORNER.

Use large, bold, elegant serif typography
in DEEP BURGUNDY colour (#800020).

Make uppercase and lowercase letters clearly readable.
Keep the lettering attractive, clean and professional.

Place the letters directly over the natural sky
or background of the illustration.

No banner, no box, no border, no frame,
no background shape and no decorative panel.

Do not display the featured word separately.
Do not write "A is for Apple" or "B is for Ball".

CENTRE CHARACTER ILLUSTRATION:

The child must be the main focus of the page.

Show the child naturally interacting with the featured
object or animal.

Use a beautiful full-page environment with attractive
background details, natural depth and cinematic lighting.

Keep the child's face clear and unobstructed.
Make the featured object or animal clearly visible.

BOTTOM STORY SENTENCE:

Display ONLY this exact sentence:

"${sentence}"

Position the sentence near the BOTTOM CENTRE.

Use clean, attractive, medium-large serif typography
in CHOCOLATE BROWN colour (#4B3621).

Place plain text directly over the natural background.

Keep it on one line whenever possible.
If necessary, use two balanced lines.

Use a subtle natural text shadow if needed
to make the sentence readable.

No banner, no caption box, no border,
no frame, no background panel and no text container.

Do not repeat the alphabet heading.
Do not add the featured word separately.
Do not add any extra text.

OVERALL PAGE COMPOSITION:

UPPER LEFT:
Large decorative uppercase and lowercase letters
in deep burgundy (#800020).

CENTRE:
Child interacting with the featured object or animal.

BOTTOM:
Only the exact story sentence in chocolate brown (#4B3621).

The page must look like one seamless,
full-page professional storybook illustration.

Keep all text inside the image boundaries.
Ensure the sentence does not overlap the child's face
or the featured object.

FINAL QUALITY:

Premium children's hardcover storybook appearance.
Consistent recognizable character identity.
Modern colourful clothing.
Beautiful natural backgrounds.
Expressive and realistic facial details.
Clean, readable typography.

No watermark, no logo, no unrelated text,
no extra alphabet letters, no banners,
no borders, no frames and no text boxes.
`;
}



//
// ==========================================
// GENERATE ONE PAGE
// ==========================================


async function generatePage(job, index, options = {}) {
  const page = job.pages[index];

  const photoBuffer = options.photoBuffer || job.photo;
  const photoMimeType = options.photoMimeType || job.photoMimeType;
  const customSentence = options.sentence || null;

  page.status = "processing";
  page.error = null;
  job.updatedAt = Date.now();

  let originalImage = null;

  try {
    const photoFile = await toFile(
      photoBuffer,
      "reference-photo",
      { type: photoMimeType }
    );

    const result = await openai.images.edit({
      model: IMAGE_MODEL,
      image: photoFile,
      prompt: makePrompt(job, index, customSentence),
      size: IMAGE_SIZE,
      quality: IMAGE_QUALITY
    });

    const base64 = result.data?.[0]?.b64_json;

    if (!base64) {
      throw new Error("OpenAI did not return an image.");
    }

    originalImage = Buffer.from(base64, "base64");

    const outputImage = await sharp(originalImage)
      .resize(PRINT_WIDTH, PRINT_HEIGHT, {
        fit: "fill",
        kernel: sharp.kernel.lanczos3
      })
      .withMetadata({
        density: PRINT_DPI
      })
      .png({
        compressionLevel: 6
      })
      .toBuffer();

    if (customSentence) {
      page.sentence = customSentence;
    }

    page.image = outputImage;
    page.status = "ready";
    page.error = null;

  } catch (error) {
    console.error(
      `Image generation failed for ${page.letter}:`,
      error.message
    );

    page.status = "failed";
    page.error = error.message || "Image generation failed.";

  } finally {
    originalImage = null;
    updateStatus(job);
  }
}


async function generateFrontCover(job) {
  job.frontCoverStatus = "processing";
  job.frontCoverError = null;
  job.updatedAt = Date.now();

  try {
    const templateBuffer = await readFile(FRONT_COVER_TEMPLATE);

    const templateFile = await toFile(
      templateBuffer,
      "front-cover-template.png",
      { type: "image/png" }
    );

    const customerPhoto = await toFile(
      job.photo,
      "customer-photo",
      { type: job.photoMimeType }
    );

    const prompt = `
Edit the first image, using the second image as the
customer's face identity reference.

Character name: ${job.characterName.trim()}

Replace the child in the centre with the child from
the customer photo. Preserve recognisable facial
identity, face shape, eyes, nose, lips and skin tone.

Replace Yakshu in the title with:
${job.characterName.trim()}

Preserve the original cover design:
magical rainbow, castle, garden, tree, lantern,
waterfall, stone bridge, A B C letters on the left,
X Y Z letters on the right, glowing book, burgundy
outfit, title style and subtitle.

Keep the child's central position and overall layout.

Do not redesign the background.
Do not add animals, characters or extra text.
Do not add a watermark.

Make the result as close as possible to the
original cover template, personalising only
the child and character name.
`;

    const result = await openai.images.edit({
      model: IMAGE_MODEL,
      image: [templateFile, customerPhoto],
      prompt,
      size: COVER_IMAGE_SIZE,
      quality: COVER_IMAGE_QUALITY
    });

    const base64 = result.data?.[0]?.b64_json;

    if (!base64) {
      throw new Error("OpenAI did not return the front cover.");
    }

    const originalImage = Buffer.from(base64, "base64");

    job.frontCover = await sharp(originalImage)
      .resize(PRINT_WIDTH, PRINT_HEIGHT, {
        fit: "fill",
        kernel: sharp.kernel.lanczos3
      })
      .withMetadata({
        density: PRINT_DPI
      })
      .png({
        compressionLevel: 6
      })
      .toBuffer();

    job.frontCoverStatus = "ready";
    job.frontCoverError = null;

  } catch (error) {
    console.error("Front cover error:", error.message);

    job.frontCoverStatus = "failed";
    job.frontCoverError =
      error.message || "Front cover generation failed.";

  } finally {
    job.updatedAt = Date.now();
  }
}

// ==========================================
// GENERATE COVERS AFTER ALL A-Z PAGES
// ==========================================

async function generateFinalCovers(job) {
  const allPagesReady = job.pages.every(
  page => page.status === "ready"
);

  if (!allPagesReady) {
    return;
  }

  if (
    job.coversGenerating ||
    job.frontCoverStatus === "ready"
  ) {
    return;
  }

  job.coversGenerating = true;
  job.frontCoverStatus = "processing";
  job.frontCoverError = null;

  try {
    // Load the fixed back cover only at the final stage.
    const backCoverOriginal = await readFile(BACK_COVER_PATH);

    job.backCover = await sharp(backCoverOriginal)
      .resize(PRINT_WIDTH, PRINT_HEIGHT, {
        fit: "fill",
        kernel: sharp.kernel.lanczos3
      })
      .withMetadata({
        density: PRINT_DPI
      })
      .png({
        compressionLevel: 6
      })
      .toBuffer();

    // Generate the personalised front cover.
    await generateFrontCover(job);

  } catch (error) {
    console.error("Final cover generation error:", error.message);

    job.frontCoverStatus = "failed";
    job.frontCoverError =
      error.message || "Final cover generation failed.";

  } finally {
    job.coversGenerating = false;
    job.updatedAt = Date.now();
  }
}

// ==========================================
// GENERATE PAGES SEQUENTIALLY
// ==========================================

async function generateRange(job, start, end) {
  for (let i = start; i <= end; i++) {
    await generatePage(job, i);
  }

  updateStatus(job);
}

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "A-Z Storybook API is running."
  });
});

// ==========================================
// CREATE STORYBOOK
// ==========================================


app.post(
  "/api/storybooks",
  upload.single("photo"),
  async (req, res) => {
    try {
      if (!process.env.OPENAI_API_KEY) {
        return res.status(500).json({
          error: "OPENAI_API_KEY is missing in Render."
        });
      }

      if (!req.file) {
        return res.status(400).json({
          error: "Please upload a photo."
        });
      }

      const characterName = String(
        req.body.characterName || ""
      ).trim();

      if (!characterName) {
        return res.status(400).json({
          error: "Please enter the character name."
        });
      }

      const id = randomUUID();

      const job = {
        id,
        characterName,
        photo: req.file.buffer,
        photoMimeType: req.file.mimetype,

        frontCover: null,
frontCoverStatus: "pending",
frontCoverError: null,
backCover: null,
coversGenerating: false,

        pageStyles: createPageStyles(),

        pages: alphabet.map((item, index) => ({
          index,
          letter: item.letter,
          word: item.word,
          sentence: item.sentence,
          status: "pending",
          image: null,
          error: null,
          retries: 0
        })),

        status: "processing",

generatingRemaining: false,
generationBusy: false,

pendingBatch: null,
customPendingRelease: [],

nextBatchStart: 3,
createdAt: Date.now(),
updatedAt: Date.now()
      };

      jobs.set(id, job);

// Start A-C generation only.
// Covers will be generated after all A-Z pages are ready.
// Lock generation while A-C preview pages are processing.
job.generationBusy = true;

generateRange(job, 0, 2)
  .catch(error => {
    console.error("Preview process error:", error);
  })
  .finally(() => {
    job.generationBusy = false;
    job.updatedAt = Date.now();
  });

      res.status(202).json({
        success: true,
        id,
        jobId: id,
        orderId: id,
        characterName,
        status: "processing",
        stage: "generating_preview"
      });

    } catch (error) {
      console.error("Create storybook error:", error);

      res.status(500).json({
        error: error.message || "Unable to create storybook."
      });
    }
  }
);


// ==========================================
// CUSTOMER STATUS
// ==========================================

app.get("/api/storybooks/:id", (req, res) => {
  const job = getJob(req.params.id);

  if (!job) {
    return res.status(404).json({
      error: "Storybook not found. Please create it again."
    });
  }

  res.json(publicJob(job));
});

// ==========================================
// CUSTOMER PREVIEW IMAGES A-C
// ==========================================

app.get("/api/storybooks/:id/pages/:index", (req, res) => {
  const job = getJob(req.params.id);
  const index = Number(req.params.index);

  if (!job) {
    return res.status(404).json({
      error: "Storybook not found."
    });
  }

  if (!Number.isInteger(index) || index < 0 || index > 2) {
    return res.status(403).json({
      error: "Only A-C preview pages are available."
    });
  }

  const page = job.pages[index];

  if (!page.image || page.status !== "ready") {
    return res.status(404).json({
      error: "Image is not ready."
    });
  }

  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "no-store");
  res.send(page.image);
});


// ==========================================
// CUSTOMER FRONT COVER
// ==========================================

app.get("/api/storybooks/:id/covers/front", (req, res) => {
  const job = getJob(req.params.id);

  if (!job) {
    return res.status(404).json({
      error: "Storybook not found."
    });
  }

  if (!job.frontCover || job.frontCoverStatus !== "ready") {
    return res.status(202).json({
      status: job.frontCoverStatus,
      error: job.frontCoverError
    });
  }

  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "no-store");
  res.send(job.frontCover);
});

// ==========================================
// CUSTOMER BACK COVER
// ==========================================

app.get("/api/storybooks/:id/covers/back", (req, res) => {
  const job = getJob(req.params.id);

  if (!job || !job.backCover) {
    return res.status(404).json({
      error: "Back cover not available."
    });
  }

  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "no-store");
  res.send(job.backCover);
});


// ==========================================
// OWNER LOGIN CHECK
// ==========================================

app.get("/api/owner/check", ownerAuth, (req, res) => {
  res.json({
    success: true,
    authenticated: true
  });
});

// ==========================================
// OWNER STORYBOOK DETAILS
// ==========================================

app.get(
  "/api/owner/storybooks/:id",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    res.json(ownerJob(job));
  }
);

// ==========================================
// SECURE DIRECT OWNER IMAGE ACCESS
// ==========================================

app.get(
  "/api/owner-image/:id/pages/:index",
  (req, res) => {

    const job = getJob(req.params.id);

    const index = Number(req.params.index);

    const suppliedToken = String(
      req.query.token || ""
    );

    if (!job || !job.ownerImageToken) {
      return res.status(404).send(
        "Storybook not found."
      );
    }

    const expected = Buffer.from(
      job.ownerImageToken
    );

    const supplied = Buffer.from(
      suppliedToken
    );

    if (
      expected.length !== supplied.length ||
      !timingSafeEqual(expected, supplied)
    ) {
      return res.status(403).send(
        "Invalid image access token."
      );
    }

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= 26
    ) {
      return res.status(400).send(
        "Invalid page index."
      );
    }

    const page = job.pages[index];

    if (!page.image || page.status !== "ready") {
      return res.status(404).send(
        "Image is not ready."
      );
    }

    res.setHeader(
      "Content-Type",
      "image/png"
    );

    res.setHeader(
  "Cache-Control",
  "no-store"
);

    res.send(page.image);
  }
);

// ==========================================
// OWNER A-Z IMAGES
// ==========================================

app.get(
  "/api/owner/storybooks/:id/pages/:index",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);
    const index = Number(req.params.index);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    if (!Number.isInteger(index) || index < 0 || index >= 26) {
      return res.status(400).json({
        error: "Invalid page index."
      });
    }

    const page = job.pages[index];

    if (!page.image || page.status !== "ready") {
      return res.status(404).json({
        error: "Image is not ready."
      });
    }

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.send(page.image);
  }
);

// ==========================================
// OWNER FRONT COVER IMAGE
// ==========================================

app.get(
  "/api/owner/storybooks/:id/covers/front",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    if (!job.frontCover || job.frontCoverStatus !== "ready") {
      return res.status(404).json({
        error: "Front cover is not ready."
      });
    }

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.send(job.frontCover);
  }
);

// ==========================================
// OWNER BACK COVER IMAGE
// ==========================================

app.get(
  "/api/owner/storybooks/:id/covers/back",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job || !job.backCover) {
      return res.status(404).json({
        error: "Back cover is not ready."
      });
    }

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.send(job.backCover);
  }
);

// ==========================================
// OWNER GENERATE REMAINING D-Z
// ==========================================

// ==========================================
// OWNER GENERATE NEXT 4 PAGES
// ==========================================

app.post(
  "/api/owner/storybooks/:id/generate-remaining",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    if (job.generationBusy) {
      return res.status(409).json({
        error: "Another generation task is running."
      });
    }

    if (job.pendingBatch) {
      return res.status(409).json({
        error: "Download and clear the previous batch first."
      });
    }

    if (job.pages.slice(0, 3).some(p => p.status !== "ready")) {
      return res.status(409).json({
        error: "A-C preview pages must be ready first."
      });
    }

    const start = job.nextBatchStart ?? 3;
    const end = Math.min(start + 3, 25);

    if (start >= 26) {
      return res.status(409).json({
        error: "All alphabet batches have been processed."
      });
    }

    job.generationBusy = true;
    job.generatingRemaining = true;

    res.status(202).json({
      success: true,
      message: `Generating ${job.pages[start].letter} to ${job.pages[end].letter}.`
    });

    (async () => {
      try {
        for (let i = start; i <= end; i++) {
          if (
            job.pages[i].status !== "ready" ||
            !job.pages[i].image
          ) {
            await generatePage(job, i);
          }
        }

        const failed = [];

        for (let i = start; i <= end; i++) {
          if (
            job.pages[i].status !== "ready" ||
            !job.pages[i].image
          ) {
            failed.push(job.pages[i].letter);
          }
        }

        if (failed.length) {
          job.batchError =
            `Generation failed for: ${failed.join(", ")}.`;
          return;
        }

        job.pendingBatch = {
          start,
          end,
          letters: job.pages
            .slice(start, end + 1)
            .map(p => p.letter)
        };

        job.batchError = null;

        if (end === 25) {
          await generateFinalCovers(job);
        }

      } catch (error) {
        console.error("Batch generation error:", error);
        job.batchError =
          error.message || "Batch generation failed.";

      } finally {
        job.generationBusy = false;
        job.generatingRemaining = false;
        updateStatus(job);
      }
    })();
  }
);

// ==========================================
// OWNER CLEAR DOWNLOADED BATCH
// ==========================================

app.post(
  "/api/owner/storybooks/:id/clear-batch",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    if (job.generationBusy) {
      return res.status(409).json({
        error: "Wait until the current generation finishes."
      });
    }

    const batch = job.pendingBatch;

    if (!batch) {
      return res.status(409).json({
        error: "There is no pending batch to clear."
      });
    }

    // Verify every image is ready before clearing.
    for (let i = batch.start; i <= batch.end; i++) {
      if (
        job.pages[i].status !== "ready" ||
        !job.pages[i].image
      ) {
        return res.status(409).json({
          error: `Image ${job.pages[i].letter} is not ready.`
        });
      }
    }

    // Clear A-C preview buffers when confirming the first batch.
    if (batch.start === 3) {
      for (let i = 0; i < 3; i++) {
        job.pages[i].image = null;
      }
    }

    // Clear the current batch image buffers.
    for (let i = batch.start; i <= batch.end; i++) {
      job.pages[i].image = null;
    }

    // Move to the next batch.
    job.nextBatchStart = batch.end + 1;
    job.pendingBatch = null;
    job.batchError = null;
    job.updatedAt = Date.now();

    return res.json({
      success: true,
      message: "Batch image Buffers cleared successfully.",
      nextBatchStart: job.nextBatchStart
    });
  }
);

app.post(
  "/api/owner/storybooks/:id/generate-selected",
  ownerAuth,
  upload.single("photo"),
  async (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    if (job.generationBusy) {
      return res.status(409).json({
        error: "Another generation task is running."
      });
    }

    let letters;
    let storyTexts = {};

    try {
      letters = JSON.parse(req.body.letters || "[]");
      storyTexts = JSON.parse(req.body.storyTexts || "{}");
    } catch {
      return res.status(400).json({
        error: "Invalid selected letters or story text."
      });
    }

    if (
      !Array.isArray(letters) ||
      letters.length === 0 ||
      letters.some(letter =>
        typeof letter !== "string" ||
        !/^[A-Z]$/i.test(letter)
      )
    ) {
      return res.status(400).json({
        error: "Select one or more valid alphabet letters."
      });
    }

    letters = [...new Set(
      letters.map(letter => letter.toUpperCase())
    )];

    const indexes = letters.map(letter =>
      alphabet.findIndex(item => item.letter === letter)
    );

    if (indexes.some(index => index < 0)) {
      return res.status(400).json({
        error: "Invalid alphabet selection."
      });
    }

    // Don't overwrite an active batch awaiting download.
    if (job.pendingBatch) {
      const pendingIndexes = [];

      for (
        let i = job.pendingBatch.start;
        i <= job.pendingBatch.end;
        i++
      ) {
        pendingIndexes.push(i);
      }

      if (indexes.some(index => pendingIndexes.includes(index))) {
        return res.status(409).json({
          error: "One or more selected letters belong to the current batch. Download and clear that batch first."
        });
      }
    }

    for (const letter of letters) {
      const sentence = String(storyTexts[letter] || "").trim();

      if (sentence.length > 500) {
        return res.status(400).json({
          error: `Story text for ${letter} is too long. Maximum 500 characters.`
        });
      }
    }

    const photoBuffer = req.file?.buffer || job.photo;
    const photoMimeType = req.file?.mimetype || job.photoMimeType;

    job.generationBusy = true;

    res.status(202).json({
      success: true,
      message: `Custom generation started for ${letters.join(", ")}.`,
      letters
    });

    try {
      const completed = [];

      for (const index of indexes) {
        const letter = job.pages[index].letter;
        const sentence = String(storyTexts[letter] || "").trim();

        await generatePage(job, index, {
          photoBuffer,
          photoMimeType,
          sentence: sentence || null
        });

        if (
          job.pages[index].status === "ready" &&
          job.pages[index].image
        ) {
          completed.push(index);
        }
      }

      job.customPendingRelease = [
        ...new Set([
          ...(job.customPendingRelease || []),
          ...completed
        ])
      ];

      // A custom generation does not advance nextBatchStart.
      updateStatus(job);

    } catch (error) {
      console.error("Custom alphabet generation error:", error);

    } finally {
      job.generationBusy = false;
      job.updatedAt = Date.now();
    }
  }
);

app.post(
  "/api/owner/storybooks/:id/clear-selected",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    if (job.generationBusy) {
      return res.status(409).json({
        error: "Wait until custom generation finishes."
      });
    }

    const indexes = req.body.indexes;

    if (!Array.isArray(indexes) || indexes.length === 0) {
      return res.status(400).json({
        error: "No custom pages selected for clearing."
      });
    }

    // Do not clear images belonging to the current pending batch.
if (
  job.pendingBatch &&
  indexes.some(
    index =>
      index >= job.pendingBatch.start &&
      index <= job.pendingBatch.end
  )
) {
  return res.status(409).json({
    error: "Clear the pending batch before clearing these custom images."
  });
}
    const allowed = new Set(job.customPendingRelease || []);

    for (const index of indexes) {
      if (
        !Number.isInteger(index) ||
        !allowed.has(index)
      ) {
        return res.status(400).json({
          error: "Invalid custom page release request."
        });
      }
    }

    for (const index of indexes) {
      job.pages[index].image = null;
    }

    job.customPendingRelease =
      job.customPendingRelease.filter(
        index => !indexes.includes(index)
      );

    job.updatedAt = Date.now();

    return res.json({
      success: true,
      message: "Custom image Buffers cleared."
    });
  }
);


// ==========================================
// INDEPENDENT OWNER CUSTOM LETTER GENERATOR
// ==========================================

// Create a separate custom job using an uploaded photo,
// character name and selected alphabet letters.
app.post(
  "/api/owner/custom-letters",
  ownerAuth,
  upload.single("photo"),
  async (req, res) => {
    try {
      if (!process.env.OPENAI_API_KEY) {
        return res.status(500).json({
          error: "OPENAI_API_KEY is missing in Render."
        });
      }

      if (!req.file) {
        return res.status(400).json({
          error: "Please upload a reference photo."
        });
      }

      const characterName = String(
        req.body.characterName || ""
      ).trim();

      if (!characterName) {
        return res.status(400).json({
          error: "Enter the character name."
        });
      }

      let letters;

      try {
        letters = JSON.parse(req.body.letters || "[]");
      } catch {
        return res.status(400).json({
          error: "Invalid alphabet selection."
        });
      }

      if (
        !Array.isArray(letters) ||
        letters.length === 0 ||
        letters.some(letter =>
          typeof letter !== "string" ||
          !/^[A-Z]$/i.test(letter)
        )
      ) {
        return res.status(400).json({
          error: "Select at least one valid alphabet letter."
        });
      }

      letters = [...new Set(
        letters.map(letter => letter.toUpperCase())
      )];

      const indexes = letters.map(letter =>
        alphabet.findIndex(item => item.letter === letter)
      );

      if (indexes.some(index => index < 0)) {
        return res.status(400).json({
          error: "Invalid alphabet selection."
        });
      }

      const id = randomUUID();

      // This job is independent of the customer jobs Map.
      const job = {
        id,
        characterName,
        photo: req.file.buffer,
        photoMimeType: req.file.mimetype,
        pageStyles: createPageStyles(),
        selectedIndexes: indexes,
        generationBusy: true,
        status: "processing",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        frontCover: null,
frontCoverStatus: "not_requested",
frontCoverError: null,

backCover: null,
backCoverStatus: "not_requested",
backCoverError: null,

coversGenerating: false,

        pages: alphabet.map((item, index) => ({
          index,
          letter: item.letter,
          word: item.word,
          sentence: item.sentence,
          status: indexes.includes(index)
            ? "pending"
            : "not_selected",
          image: null,
          imageCleared: false,
          error: null,
          retries: 0
        }))
      };

      customLetterJobs.set(id, job);

      res.status(202).json({
        success: true,
        jobId: id,
        message: `Generating ${letters.join(", ")}.`
      });

      // Run generation in the background.
      (async () => {
        try {
          for (const index of indexes) {
            await generatePage(job, index, {
              photoBuffer: job.photo,
              photoMimeType: job.photoMimeType
            });
          }

          const failed = indexes.filter(
            index => job.pages[index].status !== "ready"
          );

          job.status = failed.length
            ? "partial"
            : "completed";

          job.failedLetters = failed.map(
            index => job.pages[index].letter
          );

        } catch (error) {
          console.error(
            "Owner custom-letter generation error:",
            error
          );

          job.status = "failed";

        } finally {
          // Release the uploaded reference photo after generation.
          job.photo = null;
          job.generationBusy = false;
          job.updatedAt = Date.now();
        }
      })();

    } catch (error) {
      console.error("Custom letter request error:", error);

      if (!res.headersSent) {
        res.status(500).json({
          error: error.message ||
            "Unable to start custom letter generation."
        });
      }
    }
  }
);


// ==========================================
// CUSTOM LETTER JOB STATUS
// ==========================================


app.get(
  "/api/owner/custom-letters/:id",
  ownerAuth,
  (req, res) => {
    const job = customLetterJobs.get(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Custom letter job not found."
      });
    }

    res.json({
      id: job.id,
      status: job.status,
      generationBusy: Boolean(job.generationBusy),
      characterName: job.characterName,

      // FRONT COVER STATUS
      frontCoverStatus: job.frontCoverStatus || "not_requested",
      frontCoverAvailable: Boolean(job.frontCover),
      frontCoverError: job.frontCoverError || null,

      // BACK COVER STATUS
      backCoverStatus: job.backCoverStatus || "not_requested",
      backCoverAvailable: Boolean(job.backCover),
      backCoverError: job.backCoverError || null,

      // COVER GENERATION STATUS
      coversGenerating: Boolean(job.coversGenerating),

      // ALPHABET ILLUSTRATION STATUS
      pages: job.selectedIndexes.map(index => {
        const page = job.pages[index];

        return {
          index: page.index,
          letter: page.letter,
          word: page.word,
          status: page.status,
          error: page.error,
          imageAvailable: Boolean(page.image)
        };
      }),

      failedLetters: job.failedLetters || []
    });
  }
);



// ==========================================
// CUSTOM LETTER IMAGE DOWNLOAD
// ==========================================

app.get(
  "/api/owner/custom-letters/:id/pages/:index",
  ownerAuth,
  (req, res) => {
    const job = customLetterJobs.get(req.params.id);
    const index = Number(req.params.index);

    if (!job) {
      return res.status(404).json({
        error: "Custom letter job not found."
      });
    }

    if (
      !Number.isInteger(index) ||
      !job.selectedIndexes.includes(index)
    ) {
      return res.status(400).json({
        error: "Invalid selected letter."
      });
    }

    const page = job.pages[index];

    if (!page.image || page.status !== "ready") {
      return res.status(404).json({
        error: "Illustration is not available."
      });
    }

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");

    res.send(page.image);
  }
);

// ==========================================
// GENERATE CUSTOM OWNER COVERS
// ==========================================

app.post(
  "/api/owner/custom-letters/:id/covers",
  ownerAuth,
  upload.single("photo"),
  async (req, res) => {
    const job = customLetterJobs.get(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Custom letter job not found."
      });
    }

    if (job.generationBusy || job.coversGenerating) {
      return res.status(409).json({
        error: "Wait until the current generation finishes."
      });
    }

    if (!req.file) {
      return res.status(400).json({
        error: "Upload the reference photo again for cover generation."
      });
    }

    let coverTypes;

    try {
      coverTypes = JSON.parse(req.body.coverTypes || "[]");
    } catch {
      return res.status(400).json({
        error: "Invalid cover selection."
      });
    }

    if (
      !Array.isArray(coverTypes) ||
      coverTypes.length === 0 ||
      coverTypes.some(type => !["front", "back"].includes(type))
    ) {
      return res.status(400).json({
        error: "Select a front cover, back cover or both."
      });
    }

    coverTypes = [...new Set(coverTypes)];

    job.coversGenerating = true;
    job.updatedAt = Date.now();

    if (coverTypes.includes("front")) {
      job.frontCoverStatus = "processing";
      job.frontCoverError = null;
      job.frontCover = null;
    }

    if (coverTypes.includes("back")) {
      job.backCoverStatus = "processing";
      job.backCoverError = null;
      job.backCover = null;
    }

    res.status(202).json({
      success: true,
      message: "Custom cover generation started."
    });

    // Generate covers independently from customer jobs.
    (async () => {
      try {
        if (coverTypes.includes("front")) {
          job.photo = req.file.buffer;
          job.photoMimeType = req.file.mimetype;

          await generateFrontCover(job);

          job.photo = null;
        }

        if (coverTypes.includes("back")) {
          try {
            const original = await readFile(BACK_COVER_PATH);

            job.backCover = await sharp(original)
              .resize(PRINT_WIDTH, PRINT_HEIGHT, {
                fit: "fill",
                kernel: sharp.kernel.lanczos3
              })
              .withMetadata({
                density: PRINT_DPI
              })
              .png({
                compressionLevel: 6
              })
              .toBuffer();

            job.backCoverStatus = "ready";
            job.backCoverError = null;

          } catch (error) {
            console.error("Custom back cover error:", error.message);

            job.backCoverStatus = "failed";
            job.backCoverError =
              error.message || "Back cover generation failed.";
          }
        }

      } catch (error) {
        console.error("Custom cover generation error:", error);

        if (coverTypes.includes("front")) {
          job.frontCoverStatus = "failed";
          job.frontCoverError =
            error.message || "Front cover generation failed.";
        }

      } finally {
        job.photo = null;
        job.coversGenerating = false;
        job.updatedAt = Date.now();
      }
    })();
  }
);


// ==========================================
// CUSTOM OWNER COVER IMAGE ACCESS
// ==========================================

app.get(
  "/api/owner/custom-letters/:id/covers/:type",
  ownerAuth,
  (req, res) => {
    const job = customLetterJobs.get(req.params.id);
    const type = req.params.type;

    if (!job) {
      return res.status(404).json({
        error: "Custom letter job not found."
      });
    }

    if (!["front", "back"].includes(type)) {
      return res.status(400).json({
        error: "Invalid cover type."
      });
    }

    const image = type === "front"
      ? job.frontCover
      : job.backCover;

    const status = type === "front"
      ? job.frontCoverStatus
      : job.backCoverStatus;

    if (!image || status !== "ready") {
      return res.status(404).json({
        error: "Cover image is not available."
      });
    }

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.send(image);
  }
);


// ==========================================
// CLEAR DOWNLOADED CUSTOM LETTER BUFFERS
// ==========================================

app.post(
  "/api/owner/custom-letters/:id/clear",
  ownerAuth,
  (req, res) => {
    const job = customLetterJobs.get(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Custom letter job not found."
      });
    }

    // Prevent clearing during generation.
    if (job.generationBusy || job.coversGenerating) {
      return res.status(409).json({
        error: "Wait until all generation tasks finish."
      });
    }

    const indexes = req.body.indexes || [];
    const covers = req.body.covers || [];

    if (!Array.isArray(indexes) || !Array.isArray(covers)) {
      return res.status(400).json({
        error: "Invalid clearing selection."
      });
    }

    if (indexes.length === 0 && covers.length === 0) {
      return res.status(400).json({
        error: "Select illustrations or covers to clear."
      });
    }

    // Validate cover selection.
    for (const cover of covers) {
      if (!["front", "back"].includes(cover)) {
        return res.status(400).json({
          error: "Invalid cover selection."
        });
      }
    }

    // Validate alphabet illustrations.
    for (const index of indexes) {
      if (
        !Number.isInteger(index) ||
        !job.selectedIndexes.includes(index)
      ) {
        return res.status(400).json({
          error: "Invalid custom illustration selection."
        });
      }

      const page = job.pages[index];

      if (page.status !== "ready" || !page.image) {
        return res.status(409).json({
          error: `Image ${page.letter} is not available to clear.`
        });
      }
    }

    // Validate front cover.
    if (covers.includes("front") && !job.frontCover) {
      return res.status(409).json({
        error: "Front cover is not available to clear."
      });
    }

    // Validate back cover.
    if (covers.includes("back") && !job.backCover) {
      return res.status(409).json({
        error: "Back cover is not available to clear."
      });
    }

    // Clear alphabet image buffers.
    for (const index of indexes) {
      job.pages[index].image = null;
      job.pages[index].imageCleared = true;
    }

    // Clear front cover buffer.
    if (covers.includes("front")) {
      job.frontCover = null;
      job.frontCoverStatus = "cleared";
    }

    // Clear back cover buffer.
    if (covers.includes("back")) {
      job.backCover = null;
      job.backCoverStatus = "cleared";
    }

    job.updatedAt = Date.now();

    return res.json({
      success: true,
      message: "Selected illustration and cover buffers cleared."
    });
  }
);


// ==========================================
// OWNER RETRY PAGE
// ==========================================

app.post(
  "/api/owner/storybooks/:id/pages/:index/retry",
  ownerAuth,
  async (req, res) => {
    const job = getJob(req.params.id);
    const index = Number(req.params.index);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }
    
    if (job.generationBusy) {
  return res.status(409).json({
    error: "Please wait until the current generation finishes."
  });
    }
    
    if (!Number.isInteger(index) || index < 0 || index >= 26) {
      return res.status(400).json({
        error: "Invalid page index."
      });
    }
    // Prevent retry while this page belongs to a pending batch.
if (
  job.pendingBatch &&
  index >= job.pendingBatch.start &&
  index <= job.pendingBatch.end
) {
  return res.status(409).json({
    error: "Download and clear the current batch before retrying this page."
  });
}

    const page = job.pages[index];

    if (page.status === "processing") {
      return res.status(409).json({
        error: "Page is already generating."
      });
    }

    if (page.retries >= MAX_PAGE_RETRIES) {
      return res.status(429).json({
        error: "Maximum retry attempts reached."
      });
    }

    page.retries++;

job.generationBusy = true;

res.status(202).json({
  success: true,
  message: `Retry started for ${page.letter}.`
});

try {
  await generatePage(job, index);

  // Generate covers if this retry completed the last missing page.
  await generateFinalCovers(job);

} catch (error) {
  console.error("Retry generation error:", error);

} finally {
  job.generationBusy = false;
  job.updatedAt = Date.now();
}
  }
);
// ==========================================
// OWNER ZIP DOWNLOAD
// ==========================================


app.get(
  "/api/owner/storybooks/:id/download.zip",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    const allPagesReady = job.pages.every(
      p => p.status === "ready" && p.image
    );

    if (
      job.frontCoverStatus !== "ready" ||
      !job.frontCover ||
      !job.backCover ||
      !allPagesReady
    ) {
      return res.status(409).json({
        error: "Front cover and all A-Z pages must be ready."
      });
    }

    res.setHeader("Content-Type", "application/zip");

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="storybook-${job.id}.zip"`
    );

    const archive = archiver("zip", {
      zlib: { level: 6 }
    });

    archive.on("error", error => {
      console.error("ZIP error:", error);
      res.destroy(error);
    });

    archive.pipe(res);

    archive.append(job.frontCover, {
      name: "00-Front-Cover.png"
    });

    for (const page of [...job.pages].sort(
      (a, b) => a.index - b.index
    )) {
      archive.append(page.image, {
        name: `${String(page.index + 1).padStart(2, "0")}-${page.letter}-${page.word}.png`
      });
    }

    archive.append(job.backCover, {
      name: "27-Back-Cover.png"
    });

    archive.finalize();
  }
);


// ==========================================
// OWNER PDF DOWNLOAD
// ==========================================


app.get(
  "/api/owner/storybooks/:id/download.pdf",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    const allPagesReady = job.pages.every(
      p => p.status === "ready" && p.image
    );

    if (
      job.frontCoverStatus !== "ready" ||
      !job.frontCover ||
      !job.backCover ||
      !allPagesReady
    ) {
      return res.status(409).json({
        error: "Front cover and all A-Z pages must be ready."
      });
    }

    res.setHeader("Content-Type", "application/pdf");

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="storybook-${job.id}.pdf"`
    );

    const pdf = new PDFDocument({
      size: [576, 864],
      margin: 0,
      autoFirstPage: false
    });

    pdf.on("error", error => {
      console.error("PDF error:", error);
      res.destroy(error);
    });

    pdf.pipe(res);

    const images = [
      job.frontCover,
      ...[...job.pages]
        .sort((a, b) => a.index - b.index)
        .map(page => page.image),
      job.backCover
    ];

    for (const image of images) {
      pdf.addPage({
        size: [576, 864],
        margin: 0
      });

      pdf.image(image, 0, 0, {
        width: 576,
        height: 864
      });
    }

    pdf.end();
  }
);



// ==========================================
// EXPIRE OLD JOBS
// ==========================================

setInterval(() => {
  const now = Date.now();

  // Expire normal customer storybook jobs.
  for (const [id, job] of jobs.entries()) {
    const busy =
      job.generationBusy ||
      job.generatingRemaining ||
      job.frontCoverStatus === "processing" ||
      job.pages.some(p => p.status === "processing");

    if (!busy && now - job.updatedAt > JOB_EXPIRY) {
      jobs.delete(id);
    }
  }

  // Expire independent owner custom-letter jobs.
  // Expire independent owner custom-letter jobs.
for (const [id, job] of customLetterJobs.entries()) {
  const customJobBusy =
    job.generationBusy ||
    job.coversGenerating ||
    job.frontCoverStatus === "processing" ||
    job.backCoverStatus === "processing";

  if (
    !customJobBusy &&
    now - job.updatedAt > JOB_EXPIRY
  ) {
    customLetterJobs.delete(id);
  }
}

}, 15 * 60 * 1000);


// ==========================================
// ERROR HANDLER
// ==========================================

app.use((error, req, res, next) => {
  console.error("Request error:", error);

  if (res.headersSent) {
    return next(error);
  }

  res.status(400).json({
    error: error.message || "Request failed."
  });
});

// ==========================================
// START SERVER
// ==========================================

app.listen(PORT, () => {
  console.log(`A-Z Storybook server running on port ${PORT}`);
});

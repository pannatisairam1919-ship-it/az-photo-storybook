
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

// ==========================================
// ALPHABET STORIES
// ==========================================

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
  ["Z", "Zebra", "{name} meets a friendly zebra."]
];

// ==========================================
// UNIQUE ALPHABET SCENES
// ==========================================

const alphabetScenes = {
  A: {
    setting: "Magical apple orchard with red apple trees and flowers.",
    colours: "apple red, fresh green and golden yellow",
    action: "The child picks a shiny red apple.",
    camera: "Medium-wide orchard composition."
  },
  B: {
    setting: "Colourful sports playground with balloons and green grass.",
    colours: "royal blue, orange and fresh green",
    action: "The child plays with a colourful ball.",
    camera: "Dynamic full-body composition."
  },
  C: {
    setting: "Beautiful flower cottage garden with butterflies and kitten.",
    colours: "pink, lavender, cream and pastel green",
    action: "The child gently pets a cute kitten.",
    camera: "Warm eye-level composition."
  },
  D: {
    setting: "Puppy adventure park with doghouse and colourful flowers.",
    colours: "emerald green, sunny yellow and brown",
    action: "The child plays with a friendly puppy.",
    camera: "Playful low-angle composition."
  },
  E: {
    setting: "Tropical jungle with giant leaves and waterfall.",
    colours: "tropical green, turquoise and golden sunlight",
    action: "The child meets a gentle elephant.",
    camera: "Wide jungle composition."
  },
  F: {
    setting: "Magical underwater kingdom with coral reefs and bubbles.",
    colours: "aqua blue, coral orange and turquoise",
    action: "The child watches colourful fish swimming.",
    camera: "Dreamlike underwater composition."
  },
  G: {
    setting: "African safari with tall grass and acacia trees.",
    colours: "golden orange, earthy brown and sky blue",
    action: "The child observes a tall giraffe.",
    camera: "Wide safari landscape."
  },
  H: {
    setting: "Fantasy village with beautiful house and winding pathway.",
    colours: "pastel pink, sky blue and bright green",
    action: "The child explores a beautiful house.",
    camera: "Storybook architectural composition."
  },
  I: {
    setting: "Fantasy ice cream wonderland with colourful candy decorations.",
    colours: "strawberry pink, mint green and vanilla cream",
    action: "The child enjoys delicious ice cream.",
    camera: "Whimsical playful composition."
  },
  J: {
    setting: "Tropical fruit garden with palm trees and juice stand.",
    colours: "mango orange, lemon yellow and tropical green",
    action: "The child enjoys fresh fruit juice.",
    camera: "Bright fruit composition."
  },
  K: {
    setting: "Open hillside with wildflowers and floating kites.",
    colours: "magenta, bright blue and fresh green",
    action: "The child flies a bright kite.",
    camera: "Wide scenic composition."
  },
  L: {
    setting: "Magical jungle kingdom with waterfall and tropical plants.",
    colours: "royal gold, deep green and warm orange",
    action: "The child meets a friendly lion.",
    camera: "Grand adventure composition."
  },
  M: {
    setting: "Tropical rainforest with hanging vines and exotic plants.",
    colours: "sky blue, jungle green and vibrant yellow",
    action: "The child watches a playful monkey.",
    camera: "Lively rainforest composition."
  },
  N: {
    setting: "Peaceful springtime forest with flowering branches.",
    colours: "soft green, sky blue and blush pink",
    action: "The child discovers a little bird's nest.",
    camera: "Gentle composition."
  },
  O: {
    setting: "Orange farm with fruit trees and fresh fruit baskets.",
    colours: "vibrant orange, leaf green and golden yellow",
    action: "The child picks a fresh orange.",
    camera: "Fruit orchard composition."
  },
  P: {
    setting: "Tropical paradise with flowers, palm trees and parrot.",
    colours: "pink, turquoise, emerald green and yellow",
    action: "The child meets a colourful parrot.",
    camera: "Bright tropical composition."
  },
  Q: {
    setting: "Magnificent royal palace with golden doors and fountains.",
    colours: "royal purple, gold and burgundy",
    action: "The child visits a kind queen.",
    camera: "Grand royal composition."
  },
  R: {
    setting: "Flower-filled meadow with soft grass and wildflowers.",
    colours: "lavender, pastel green and sunshine yellow",
    action: "The child plays with a fluffy rabbit.",
    camera: "Soft natural meadow composition."
  },
  S: {
    setting: "Beautiful sunrise landscape with rolling hills and sunflowers.",
    colours: "golden yellow, orange and soft blue",
    action: "The child enjoys the warm sunshine.",
    camera: "Warm sunrise composition."
  },
  T: {
    setting: "Mountain railway station with colourful train and mountains.",
    colours: "red, blue, green and bright yellow",
    action: "The child enjoys a happy train adventure.",
    camera: "Wide travel composition."
  },
  U: {
    setting: "Colourful rainy city street with puddles and umbrellas.",
    colours: "lavender, aqua blue and bright pink",
    action: "The child opens a colourful umbrella.",
    camera: "Playful rainy-day composition."
  },
  V: {
    setting: "Countryside road with green hills, flowers and little van.",
    colours: "mustard yellow, sky blue and fresh green",
    action: "The child travels in a little van.",
    camera: "Scenic road-trip composition."
  },
  W: {
    setting: "Clockmaker workshop with colourful gears and wooden shelves.",
    colours: "teal, bronze, cream and gold",
    action: "The child looks at a lovely watch.",
    camera: "Detailed workshop composition."
  },
  X: {
    setting: "Musical wonderland with giant musical notes and instruments.",
    colours: "coral orange, turquoise, purple and yellow",
    action: "The child plays a colourful xylophone.",
    camera: "Energetic musical composition."
  },
  Y: {
    setting: "Yellow flower paradise with sunflowers and butterflies.",
    colours: "sunshine yellow, gold and fresh green",
    action: "The child discovers a beautiful yellow flower.",
    camera: "Bright floral composition."
  },
  Z: {
    setting: "African wildlife safari with golden grasslands.",
    colours: "golden brown, black, white and green",
    action: "The child meets a friendly zebra.",
    camera: "Wide wildlife composition."
  }
};


// ==========================================
// RANDOM CLOTHING OPTIONS
// ==========================================

const outfitStyles = [
  "colourful casual T-shirt with denim shorts and sneakers",
  "traditional Indian kurta with pajama trousers",
  "stylish dungarees over a printed T-shirt",
  "premium casual shirt with cotton trousers",
  "colourful hoodie with jogger pants",
  "festive ethnic jacket with traditional trousers",
  "striped polo shirt with comfortable shorts",
  "printed shirt with denim jeans",
  "smart waistcoat over casual shirt and trousers",
  "colourful sweatshirt with stylish joggers",
  "traditional Indian festive outfit with embroidery",
  "summer shirt with cargo shorts",
  "denim jacket over bright T-shirt and trousers",
  "colourful kurta with Nehru jacket and pajama",
  "sporty tracksuit with sneakers",
  "floral shirt with beige shorts",
  "pastel sweater with smart trousers",
  "modern casual jacket with jeans",
  "colourful cotton shirt with relaxed trousers",
  "elegant traditional Indian outfit",
  "short-sleeved checked shirt with chinos",
  "colourful bomber jacket with casual trousers",
  "sleeveless jacket over a comfortable kurta",
  "soft cotton sweatshirt with denim trousers",
  "smart casual blazer over a colourful T-shirt",
  "traditional printed kurta with comfortable sandals"
];

const outfitColours = [
  "royal blue and white",
  "mustard yellow and navy",
  "emerald green and cream",
  "coral orange and beige",
  "lavender and white",
  "burgundy and cream",
  "turquoise and grey",
  "sky blue and dark blue",
  "mint green and white",
  "magenta and charcoal",
  "peach and olive green",
  "red and beige",
  "purple and gold",
  "teal and mustard",
  "pink and navy",
  "orange and turquoise",
  "forest green and brown",
  "cream and maroon",
  "aqua and coral",
  "lime green and navy",
  "chocolate brown and cream",
  "peach and white",
  "cobalt blue and yellow",
  "dusty rose and grey",
  "sea green and beige",
  "sunshine yellow and white"
];

const poseStyles = [
  "standing naturally with a cheerful smile",
  "walking happily towards the camera",
  "sitting comfortably and smiling",
  "slightly turning towards the camera",
  "raising one hand excitedly",
  "looking at the featured object with curiosity",
  "kneeling down and interacting with the object",
  "gently reaching towards the featured object",
  "standing sideways with a natural smile",
  "joyfully jumping with excitement",
  "holding the featured object naturally",
  "looking towards the background with wonder",
  "sitting on a colourful bench",
  "taking a playful step forward",
  "waving happily towards the camera",
  "bending slightly to explore something",
  "standing with hands naturally positioned",
  "laughing naturally while interacting with the scene",
  "turning around to look at the featured object",
  "walking through the environment",
  "sitting on the grass and smiling",
  "standing with one foot slightly forward",
  "gently pointing towards the featured object",
  "looking upwards with excitement",
  "holding both hands together happily",
  "standing beside the featured object"
];

// ==========================================
// RANDOMISE PAGE STYLES
// ==========================================

function shuffle(items) {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function createRandomPageStyles() {
  const outfits = shuffle(outfitStyles);
  const colours = shuffle(outfitColours);
  const poses = shuffle(poseStyles);

  return alphabet.map((page, index) => ({
    outfit: outfits[index],
    colour: colours[index],
    pose: poses[index]
  }));
}

// ==========================================
// FILE UPLOAD CONFIGURATION
// ==========================================

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_SIZE
  },
  fileFilter: (req, file, callback) => {
    if (!file.mimetype.startsWith("image/")) {
      return callback(new Error("Please upload a valid image file."));
    }

    callback(null, true);
  }
});

// ==========================================
// STATIC FRONTEND
// ==========================================

app.use(express.static(path.join(__dirname, "public")));
app.use(express.json());

// ==========================================
// OWNER AUTHENTICATION
// ==========================================

function ownerAuth(req, res, next) {
  const expectedToken = process.env.OWNER_ACCESS_TOKEN;
  const authHeader = req.headers.authorization || "";
  const suppliedToken = authHeader.replace(/^Bearer\s+/i, "");

  if (!expectedToken) {
    return res.status(500).json({
      error: "Owner access token is not configured."
    });
  }

  const expected = Buffer.from(expectedToken);
  const supplied = Buffer.from(suppliedToken);

  if (
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  ) {
    return res.status(401).json({
      error: "Unauthorised owner access."
    });
  }

  next();
}

// ==========================================
// JOB HELPER FUNCTIONS
// ==========================================

function readyCount(job) {
  return job.pages.filter(page => page.status === "ready").length;
}

function failedCount(job) {
  return job.pages.filter(page => page.status === "failed").length;
}

function updateStatus(job) {
  const ready = readyCount(job);
  const failed = failedCount(job);

  if (ready === 26) {
    job.status = "completed";
  } else if (ready >= PREVIEW_COUNT && ready < 26) {
    job.status = failed > 0 ? "partial" : "preview_ready";
  } else if (failed > 0 && ready === 0) {
    job.status = "failed";
  } else if (failed > 0 && ready < PREVIEW_COUNT) {
    job.status = "preview_failed";
  } else {
    job.status = "processing";
  }

  job.updatedAt = Date.now();
}

function getJob(id) {
  return jobs.get(id);
}

function publicJob(job) {
  return {
    id: job.id,
    characterName: job.characterName,
    status: job.status,
    pages: job.pages.slice(0, PREVIEW_COUNT).map(page => ({
      index: page.index,
      letter: page.letter,
      word: page.word,
      status: page.status,
      error: page.error || null
    })),
    readyCount: readyCount(job),
    failedCount: failedCount(job),
    createdAt: job.createdAt,
    updatedAt: job.updatedAt
  };
}

function ownerJob(job) {
  return {
    id: job.id,
    characterName: job.characterName,
    status: job.status,
    pages: job.pages.map(page => ({
      index: page.index,
      letter: page.letter,
      word: page.word,
      sentence: page.sentence,
      status: page.status,
      error: page.error || null
    })),
    readyCount: readyCount(job),
    failedCount: failedCount(job),
    createdAt: job.createdAt,
    updatedAt: job.updatedAt
  };
}

// ==========================================
// IMAGE GENERATION PROMPT
// ==========================================

function makePrompt(name, letter, word, sentence, style) {
  const scene = alphabetScenes[letter];

  return `
Create a high-quality, realistic 3D children's A-Z storybook illustration.

CHARACTER IDENTITY:
The main character is ${name}.
Use the uploaded original photograph as the face identity reference.
Preserve the person's facial identity, face shape, eyes, nose, lips,
skin tone and natural facial features as closely as possible.
Do not replace the face with a different person.
Do not use any previously generated page as the face reference.

STORY:
Letter: ${letter}
Word: ${word}
Story sentence: ${sentence}

CLOTHING:
Dress the character in ${style.outfit}.
Use the colour combination ${style.colour}.
Make the outfit attractive, age-appropriate and visually appealing.

POSE:
${style.pose}.

SCENE:
${scene.setting}
The character should interact naturally with the featured object.
Use a colourful, detailed and child-friendly environment.
Background details: ${scene.colours}.
Action: ${scene.action}.
Camera: ${scene.camera}.

IMAGE QUALITY:
Vertical portrait composition, 1024x1536.
Beautiful lighting, realistic textures and detailed environment.
Keep the face natural and recognisable.
Show the full character clearly.
Do not add watermarks, logos, borders or unwanted text.
Do not write the story sentence inside the image.
`;
}

// ==========================================
// GENERATE ONE STORYBOOK PAGE
// ==========================================

async function generatePage(job, index) {
  const page = job.pages[index];

  page.status = "processing";
  page.error = null;
  job.updatedAt = Date.now();

  try {
    const style = job.pageStyles[index];

    // Always use the original uploaded photo.
    const originalPhoto = await toFile(
      job.photo,
      "original-face.png",
      { type: job.photoMimeType }
    );

    const prompt = makePrompt(
      job.characterName,
      page.letter,
      page.word,
      page.sentence,
      style
    );

    const response = await openai.images.edit({
      model: IMAGE_MODEL,
      image: originalPhoto,
      prompt,
      size: IMAGE_SIZE,
      quality: IMAGE_QUALITY
    });

    const imageBase64 = response.data?.[0]?.b64_json;

    if (!imageBase64) {
      throw new Error("Image generation returned no image.");
    }

    page.image = Buffer.from(imageBase64, "base64");
    page.status = "ready";
    page.error = null;

  } catch (error) {
    console.error(
      `Failed generating ${page.letter}:`,
      error.message
    );

    page.status = "failed";
    page.error = error.message || "Image generation failed.";
  }

  updateStatus(job);
}

// ==========================================
// GENERATE A RANGE OF PAGES
// ==========================================

async function generateRange(job, start, end) {
  for (let index = start; index <= end; index++) {
    await generatePage(job, index);
  }

  updateStatus(job);
}

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "A-Z Storybook server is running."
  });
});

// ==========================================
// CREATE NEW STORYBOOK
// ==========================================

app.post(
  "/api/storybooks",
  upload.single("photo"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          error: "Please upload your photo."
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
        pageStyles: createRandomPageStyles(),
        status: "processing",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        pages: alphabet.map((item, index) => ({
          index,
          letter: item.letter,
          word: item.word,
          sentence: item.sentence,
          status: "pending",
          image: null,
          error: null,
          retries: 0
        }))
      };

      jobs.set(id, job);

      // Start generating the first three preview pages.
      generateRange(job, 0, PREVIEW_COUNT - 1)
        .catch(error => {
          console.error("Preview generation error:", error);
          updateStatus(job);
        });

      res.status(202).json({
        success: true,
        id,
        characterName,
        status: "processing",
        message: "Your storybook preview is being generated."
      });

    } catch (error) {
      console.error("Create storybook error:", error);

      res.status(500).json({
        error: "Unable to create storybook."
      });
    }
  }
);

// ==========================================
// CUSTOMER STORYBOOK STATUS
// ==========================================

app.get("/api/storybooks/:id", (req, res) => {
  const job = getJob(req.params.id);

  if (!job) {
    return res.status(404).json({
      error: "Storybook not found or expired."
    });
  }

  res.json(publicJob(job));
});

// ==========================================
// CUSTOMER PREVIEW IMAGE
// ONLY A, B AND C ARE PUBLIC
// ==========================================

app.get(
  "/api/storybooks/:id/pages/:index",
  (req, res) => {
    const job = getJob(req.params.id);
    const index = Number(req.params.index);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found or expired."
      });
    }

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= PREVIEW_COUNT
    ) {
      return res.status(403).json({
        error: "Only A-C preview pages are available."
      });
    }

    const page = job.pages[index];

    if (!page || page.status !== "ready" || !page.image) {
      return res.status(404).json({
        error: "Preview image is not ready."
      });
    }

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.send(page.image);
  }
);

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
        error: "Storybook not found or expired."
      });
    }

    res.json(ownerJob(job));
  }
);

// ==========================================
// OWNER ACCESS TO ALL A-Z IMAGES
// ==========================================

app.get(
  "/api/owner/storybooks/:id/pages/:index",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);
    const index = Number(req.params.index);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found or expired."
      });
    }

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= 26
    ) {
      return res.status(400).json({
        error: "Invalid page index."
      });
    }

    const page = job.pages[index];

    if (!page || page.status !== "ready" || !page.image) {
      return res.status(404).json({
        error: "Page image is not ready."
      });
    }

    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "no-store");
    res.send(page.image);
  }
);

// ==========================================
// OWNER GENERATE REMAINING D-Z PAGES
// ==========================================

app.post(
  "/api/owner/storybooks/:id/generate-remaining",
  ownerAuth,
  async (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found or expired."
      });
    }

    if (job.generatingRemaining) {
      return res.status(409).json({
        error: "Generation is already running."
      });
    }

    job.generatingRemaining = true;

    res.status(202).json({
      success: true,
      message: "Remaining pages generation started."
    });

    try {
      for (let index = PREVIEW_COUNT; index < 26; index++) {
        if (job.pages[index].status !== "ready") {
          await generatePage(job, index);
        }
      }
    } catch (error) {
      console.error("Remaining generation error:", error);
    } finally {
      job.generatingRemaining = false;
      updateStatus(job);
    }
  }
);

// ==========================================
// OWNER RETRY FAILED PAGE
// ==========================================

app.post(
  "/api/owner/storybooks/:id/pages/:index/retry",
  ownerAuth,
  async (req, res) => {
    const job = getJob(req.params.id);
    const index = Number(req.params.index);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found or expired."
      });
    }

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= 26
    ) {
      return res.status(400).json({
        error: "Invalid page index."
      });
    }

    const page = job.pages[index];

    if (page.status === "processing") {
      return res.status(409).json({
        error: "This page is already generating."
      });
    }

    if (page.retries >= MAX_PAGE_RETRIES) {
      return res.status(429).json({
        error: "Maximum retry attempts reached."
      });
    }

    page.retries++;

    res.status(202).json({
      success: true,
      message: `Retry started for page ${page.letter}.`
    });

    await generatePage(job, index);
  }
);

// ==========================================
// DOWNLOAD COMPLETE STORYBOOK AS ZIP
// ==========================================

app.get(
  "/api/owner/storybooks/:id/download.zip",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found or expired."
      });
    }

    const availablePages = job.pages.filter(
      page => page.status === "ready" && page.image
    );

    if (availablePages.length === 0) {
      return res.status(400).json({
        error: "No generated pages available."
      });
    }

    res.setHeader(
      "Content-Type",
      "application/zip"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${job.characterName}-storybook.zip"`
    );

    const archive = archiver("zip", {
      zlib: { level: 9 }
    });

    archive.on("error", error => {
      console.error("ZIP error:", error);
      if (!res.headersSent) {
        res.status(500).end("Unable to create ZIP.");
      } else {
        res.destroy(error);
      }
    });

    archive.pipe(res);

    for (const page of availablePages) {
      archive.append(page.image, {
        name: `${page.letter}-${page.word}.png`
      });
    }

    archive.finalize();
  }
);

// ==========================================
// DOWNLOAD STORYBOOK AS PDF
// ==========================================

app.get(
  "/api/owner/storybooks/:id/download.pdf",
  ownerAuth,
  (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found or expired."
      });
    }

    const availablePages = job.pages.filter(
      page => page.status === "ready" && page.image
    );

    if (availablePages.length === 0) {
      return res.status(400).json({
        error: "No generated pages available."
      });
    }

    res.setHeader(
      "Content-Type",
      "application/pdf"
    );

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${job.characterName}-storybook.pdf"`
    );

    const pdf = new PDFDocument({
      size: "A4",
      margin: 0,
      autoFirstPage: false
    });

    pdf.pipe(res);

    for (const page of availablePages) {
      pdf.addPage({
        size: "A4",
        margin: 0
      });

      pdf.image(page.image, 0, 0, {
        fit: [595.28, 841.89],
        align: "center",
        valign: "center"
      });
    }

    pdf.end();
  }
);

// ==========================================
// CLEANUP EXPIRED STORYBOOKS
// ==========================================

setInterval(() => {
  const now = Date.now();

  for (const [id, job] of jobs.entries()) {
    if (
      now - job.updatedAt > JOB_EXPIRY &&
      !job.generatingRemaining &&
      !job.pages.some(page => page.status === "processing")
    ) {
      jobs.delete(id);
      console.log(`Expired storybook removed: ${id}`);
    }
  }
}, 15 * 60 * 1000);

// ==========================================
// ERROR HANDLER
// ==========================================

app.use((error, req, res, next) => {
  console.error("Server error:", error);

  if (res.headersSent) {
    return next(error);
  }

  res.status(500).json({
    error: error.message || "Something went wrong."
  });
});

// ==========================================
// START SERVER
// ==========================================

app.listen(PORT, () => {
  console.log(`A-Z Storybook server running on port ${PORT}`);
});


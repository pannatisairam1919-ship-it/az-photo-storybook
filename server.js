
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

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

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
  ["Z", "Zebra", "{name} meets a friendly zebra."]
];

// Unique environment for every alphabet.

const alphabetScenes = {
  A: {
    setting: "Magical apple orchard with red apple trees, wooden baskets and autumn flowers.",
    colours: "apple red, fresh green and golden yellow",
    action: "The child picks a shiny red apple.",
    camera: "Medium-wide view with apple branches framing the scene."
  },
  B: {
    setting: "Colourful sports playground with balloons and green grass.",
    colours: "royal blue, orange and fresh green",
    action: "The child plays with a colourful ball.",
    camera: "Dynamic full-body action composition."
  },
  C: {
    setting: "Beautiful flower cottage garden with butterflies and a cute kitten.",
    colours: "pink, lavender, cream and pastel green",
    action: "The child gently pets a cute kitten.",
    camera: "Warm eye-level composition."
  },
  D: {
    setting: "Puppy adventure park with wooden doghouse and colourful flowers.",
    colours: "emerald green, sunny yellow and brown",
    action: "The child plays with a friendly puppy.",
    camera: "Playful low-angle composition."
  },
  E: {
    setting: "Tropical jungle with giant leaves, waterfall and gentle elephant.",
    colours: "tropical green, turquoise and golden sunlight",
    action: "The child meets a gentle elephant.",
    camera: "Wide cinematic jungle composition."
  },
  F: {
    setting: "Magical underwater kingdom with coral reefs, bubbles and colourful fish.",
    colours: "aqua blue, coral orange and turquoise",
    action: "The child watches colourful fish swimming.",
    camera: "Dreamlike underwater perspective."
  },
  G: {
    setting: "African safari with tall grass, acacia trees and a friendly giraffe.",
    colours: "golden orange, earthy brown and sky blue",
    action: "The child observes a tall giraffe.",
    camera: "Wide safari landscape."
  },
  H: {
    setting: "Fantasy village with a beautiful little house, flowers and winding pathway.",
    colours: "pastel pink, sky blue and bright green",
    action: "The child explores a beautiful house.",
    camera: "Storybook architectural composition."
  },
  I: {
    setting: "Fantasy ice cream wonderland with giant cones and colourful candy decorations.",
    colours: "strawberry pink, mint green and vanilla cream",
    action: "The child enjoys delicious ice cream.",
    camera: "Whimsical playful composition."
  },
  J: {
    setting: "Tropical fruit garden with palm trees and a colourful juice stand.",
    colours: "mango orange, lemon yellow and tropical green",
    action: "The child enjoys fresh fruit juice.",
    camera: "Bright composition with fruits in foreground."
  },
  K: {
    setting: "Open hillside with wildflowers, rolling hills and floating kites.",
    colours: "magenta, bright blue and fresh green",
    action: "The child flies a bright kite.",
    camera: "Wide scenic composition."
  },
  L: {
    setting: "Magical jungle kingdom with waterfall, tropical plants and friendly lion.",
    colours: "royal gold, deep green and warm orange",
    action: "The child meets a friendly lion.",
    camera: "Grand adventure composition."
  },
  M: {
    setting: "Tropical rainforest with hanging vines, exotic plants and playful monkeys.",
    colours: "sky blue, jungle green and vibrant yellow",
    action: "The child watches a playful monkey.",
    camera: "Lively rainforest composition."
  },
  N: {
    setting: "Peaceful springtime forest with flowering branches and a bird's nest.",
    colours: "soft green, sky blue and blush pink",
    action: "The child discovers a little bird's nest.",
    camera: "Gentle close-to-medium composition."
  },
  O: {
    setting: "Orange farm with fruit trees, fresh fruit baskets and sunny countryside.",
    colours: "vibrant orange, leaf green and golden yellow",
    action: "The child picks a fresh orange.",
    camera: "Fruit orchard composition."
  },
  P: {
    setting: "Tropical paradise with colourful flowers, palm trees and beautiful parrot.",
    colours: "pink, turquoise, emerald green and yellow",
    action: "The child meets a colourful parrot.",
    camera: "Bright tropical composition."
  },
  Q: {
    setting: "Magnificent royal palace with golden doors, elegant gardens and fountains.",
    colours: "royal purple, gold and burgundy",
    action: "The child visits a kind queen.",
    camera: "Grand royal portrait composition."
  },
  R: {
    setting: "Flower-filled meadow with soft grass, wildflowers and fluffy rabbit.",
    colours: "lavender, pastel green and sunshine yellow",
    action: "The child plays with a fluffy rabbit.",
    camera: "Soft natural meadow composition."
  },
  S: {
    setting: "Beautiful sunrise landscape with rolling hills and golden sunflowers.",
    colours: "golden yellow, orange and soft blue",
    action: "The child enjoys the warm sunshine.",
    camera: "Warm cinematic sunrise composition."
  },
  T: {
    setting: "Mountain railway station with colourful train and distant mountains.",
    colours: "red, blue, green and bright yellow",
    action: "The child enjoys a happy train adventure.",
    camera: "Wide travel adventure composition."
  },
  U: {
    setting: "Colourful rainy city street with puddles, sparkling raindrops and umbrellas.",
    colours: "lavender, aqua blue and bright pink",
    action: "The child opens a colourful umbrella.",
    camera: "Playful rainy-day composition."
  },
  V: {
    setting: "Countryside road with green hills, wildflowers, trees and little van.",
    colours: "mustard yellow, sky blue and fresh green",
    action: "The child travels in a little van.",
    camera: "Scenic road-trip composition."
  },
  W: {
    setting: "Clockmaker's workshop with beautiful clocks, colourful gears and wooden shelves.",
    colours: "teal, bronze, cream and gold",
    action: "The child looks at a lovely watch.",
    camera: "Detailed creative workshop composition."
  },
  X: {
    setting: "Musical wonderland with giant musical notes, colourful instruments and xylophone.",
    colours: "coral orange, turquoise, purple and yellow",
    action: "The child plays a colourful xylophone.",
    camera: "Energetic musical composition."
  },
  Y: {
    setting: "Yellow flower paradise with sunflowers, butterflies and green meadows.",
    colours: "sunshine yellow, gold and fresh green",
    action: "The child discovers a beautiful yellow flower.",
    camera: "Bright floral composition."
  },
  Z: {
    setting: "African wildlife safari with golden grasslands and friendly striped zebra.",
    colours: "golden brown, black, white and green",
    action: "The child meets a friendly zebra.",
    camera: "Wide wildlife adventure composition."
  }
};

// 26 clothing styles and colour combinations.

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

// Randomise styles once for each new book.
// A retry uses the saved style for that page.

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
    outfit: `${outfits[index]}, in ${colours[index]} colour combination`,
    pose: poses[index]
  }));
}

// Upload configuration.

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_SIZE },
  fileFilter: (req, file, cb) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return cb(new Error("Upload a JPG, PNG or WebP image."));
    }

    cb(null, true);
  }
});

app.use(express.static(path.join(__dirname, "public")));

// Owner authentication.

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

// Job helpers.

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

// Image prompt.

function makePrompt(name, letter, word, sentence, outfit, pose) {
  const scene = alphabetScenes[letter];

  return `
Create one premium, colourful 3D children's alphabet storybook illustration in portrait format.

CRITICAL: ORIGINAL FACE IDENTITY

The uploaded original photograph is the ONLY source of the child's facial identity.
Recreate the SAME child shown in the photograph.

Preserve the child's recognisable identity:
- Original face shape and facial structure.
- Original eye shape, size and position.
- Eyebrows and natural nose shape.
- Lips and natural smile.
- Original skin tone and complexion.
- Hairline, hairstyle and hair colour.
- Natural facial proportions and age.

Do not replace the original child.
Do not generate another child's face.
Do not create a generic cartoon face.
Do not beautify or redesign facial features.
Do not change skin tone or face proportions.
Do not exaggerate facial features.

The face should remain as close as possible to the original uploaded photograph.
Only change clothing, body pose, body position, background and surrounding environment.

CHARACTER DETAILS
Name: ${name}
Alphabet: ${letter}
Word: ${word}
Story: ${sentence}

NEW UNIQUE CLOTHING
Dress the child in: ${outfit}
The outfit must be age-appropriate, colourful, attractive and naturally fitted.

NEW BODY POSE
Use this pose: ${pose}
The body pose should look natural and should not distort the child's face.

UNIQUE BACKGROUND
Environment: ${scene.setting}
Colour palette: ${scene.colours}
Activity: ${scene.action}
Camera composition: ${scene.camera}

CREATIVE VISUAL STYLE
Premium 3D children's storybook illustration.
Vibrant colours and beautiful lighting.
Rich environmental details.
Natural child proportions.
Natural facial expression.
Detailed clothing textures.
Beautiful depth and perspective.
Attractive foreground and background.
Every alphabet page should have a different environment, outfit, pose and composition.

STRICT RESTRICTIONS
Do not add text inside the image.
No alphabet letters, captions or watermarks.
No logos.
No collage or multiple panels.
Do not distort the child's face.
Do not crop important parts of the child.
Create exactly one complete portrait illustration.
`;
}

// Generate one page using the original uploaded photo.

async function generatePage(job, index) {
  const [letter, word, template] = alphabet[index];

  const sentence = template.replaceAll(
    "{name}",
    job.characterName
  );

  const style = job.pageStyles[index];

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
      style.outfit,
      style.pose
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

// Health check.

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    app

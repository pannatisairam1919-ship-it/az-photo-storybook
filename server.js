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
const ROOT = path.dirname(fileURLToPath(import.meta.url));

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";
const IMAGE_SIZE = "1024x1536";
const IMAGE_QUALITY = "medium";
const PREVIEW_COUNT = 3;
const MAX_UPLOAD_SIZE = 12 * 1024 * 1024;
const MAX_PAGE_RETRIES = 3;
const JOB_EXPIRY = 3 * 60 * 60 * 1000;

const jobs = new Map();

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
  return {
    id: job.id,
    jobId: job.id,
    orderId: job.id,
    characterName: job.characterName,
    status: job.status,
    stage: getStage(job),
    pages: job.pages.map(p => ({
      index: p.index,
      letter: p.letter,
      word: p.word,
      sentence: p.sentence,
      status: p.status,
      error: p.error,
      retries: p.retries
    })),
    readyCount: readyCount(job),
    failedCount: failedCount(job)
  };
}

// ==========================================
// IMAGE PROMPT
// ==========================================




function makePrompt(job, index) {
  const item = alphabet[index];
  const scene = scenes[index];
  const style = job.pageStyles[index];
  const name = job.characterName.trim();

  const sentence = item.sentence
    .replace(/The character/gi, name);

  const displayLetter =
    item.letter + item.letter.toLowerCase();

  const emotionalDirection = [
    "Show genuine excitement and delight while discovering the apple.",
    "Show energetic happiness and playful concentration while playing with the ball.",
    "Show tenderness and affection with a gentle smile while meeting the cat.",
    "Show joyful excitement and warmth while making friends with the puppy.",
    "Show wonder and amazement while gently interacting with the elephant.",
    "Show fascinated curiosity while observing colourful fish.",
    "Show surprise and wonder while looking up at the tall giraffe.",
    "Show pride and happiness while building the little house.",
    "Show joyful anticipation and delight while enjoying ice cream.",
    "Show refreshing happiness while drinking fruit juice.",
    "Show excitement and concentration while flying the kite.",
    "Show respectful curiosity and wonder while meeting the lion.",
    "Show playful amusement while watching the monkey.",
    "Show gentle curiosity while discovering the bird's nest.",
    "Show cheerful delight while discovering the orange.",
    "Show friendly excitement while meeting the colourful parrot.",
    "Show admiration and happiness while visiting the queen.",
    "Show affection and tenderness while playing with the rabbit.",
    "Show peaceful happiness while enjoying the sunshine.",
    "Show adventurous excitement while exploring the train.",
    "Show playful joy while dancing in the rain.",
    "Show excitement and confidence during the road trip.",
    "Show concentration and curiosity while learning the time.",
    "Show musical excitement while playing the xylophone.",
    "Show delight and wonder while discovering yellow flowers.",
    "Show friendly excitement while meeting the zebra."
  ];

  return `
Create ONE premium-quality vertical A-Z children's
storybook illustration page.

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
Do not use another generated page as the face reference.

ART STYLE:
Premium hybrid 3D children's storybook illustration.
Beautiful animated movie quality with realistic facial
details, expressive eyes, natural hair and soft skin texture.

Use colourful environments, cinematic lighting,
rich details and polished professional illustration quality.

PAGE CONTENT:
Featured alphabet: ${item.letter}
Featured word: ${item.word}
Decorative alphabet heading: ${displayLetter}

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
Use natural body language, believable hand positions
and appropriate eye direction.

PAGE DESIGN AND TYPOGRAPHY:

TOP HEADING:
Display ONLY these two alphabet characters:

"${displayLetter}"

For example:
Aa, Bb, Cc, Dd.

Do NOT write:
"A is for Apple"
"B is for Ball"
or any featured word in the top heading.

Make the uppercase and lowercase letters large,
beautiful, decorative and attractive to children.

Use playful premium 3D typography with:
- Attractive contrasting colours.
- Soft shadows and elegant outlines.
- A beautiful storybook-style decorative banner.
- Clear separation between uppercase and lowercase letters.

The two letters must be clearly readable.

BOTTOM STORY CAPTION:
Create a beautiful decorative storybook caption panel
at the bottom of the illustration.

Display this EXACT sentence:


function makePrompt(job, index) {
  const item = alphabet[index];
  const scene = scenes[index];
  const style = job.pageStyles[index];
  const name = job.characterName.trim();

  const sentence = item.sentence
    .replace(/The character/gi, name);

  const displayLetter =
    item.letter + item.letter.toLowerCase();

  const emotionalDirection = [
    "Show genuine excitement and delight while discovering the apple.",
    "Show energetic happiness and playful concentration while playing with the ball.",
    "Show tenderness and affection with a gentle smile while meeting the cat.",
    "Show joyful excitement and warmth while making friends with the puppy.",
    "Show wonder and amazement while gently interacting with the elephant.",
    "Show fascinated curiosity while observing colourful fish.",
    "Show surprise and wonder while looking up at the tall giraffe.",
    "Show pride and happiness while building the little house.",
    "Show joyful anticipation and delight while enjoying ice cream.",
    "Show refreshing happiness while drinking fruit juice.",
    "Show excitement and concentration while flying the kite.",
    "Show respectful curiosity and wonder while meeting the lion.",
    "Show playful amusement while watching the monkey.",
    "Show gentle curiosity while discovering the bird's nest.",
    "Show cheerful delight while discovering the orange.",
    "Show friendly excitement while meeting the colourful parrot.",
    "Show admiration and happiness while visiting the queen.",
    "Show affection and tenderness while playing with the rabbit.",
    "Show peaceful happiness while enjoying the sunshine.",
    "Show adventurous excitement while exploring the train.",
    "Show playful joy while dancing in the rain.",
    "Show excitement and confidence during the road trip.",
    "Show concentration and curiosity while learning the time.",
    "Show musical excitement while playing the xylophone.",
    "Show delight and wonder while discovering yellow flowers.",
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
Use natural body language, believable hand positions
and appropriate eye direction.

========================================
TOP ALPHABET HEADING
========================================

Display ONLY:

"${displayLetter}"

Position the alphabet heading in the UPPER-LEFT
CORNER of the image.

Make both uppercase and lowercase letters
large, bold, elegant and clearly readable.

Use beautiful dark royal-blue serif typography,
similar to a premium children's alphabet picture book.

The letters must appear directly over the natural
sky or background of the illustration.

Use subtle natural text shadow if needed.

ABSOLUTELY NO:
- Banner
- Box
- Border
- Frame
- Decorative panel
- Background shape
- Extra heading text

Do not display the featured word separately.
Do not write "A is for Apple".
Do not write "B is for Ball".

========================================
CENTRE CHARACTER ILLUSTRATION
========================================

The child must be the main focus of the page.

Show the child naturally interacting with the
featured object or animal.

Use a beautiful full-page environment with
attractive background details and natural depth.

Keep the child's face clear, prominent and unobstructed.

Make the featured object or animal clearly visible.

Use natural body proportions and realistic hands.

========================================
BOTTOM STORY SENTENCE
========================================

Display ONLY this exact sentence:

"${sentence}"

Position the sentence near the BOTTOM CENTRE
of the image.

Use clean, attractive, medium-large dark-blue typography.

Use plain text directly over the natural background.

Keep the sentence on one line whenever possible.
If necessary, use two balanced lines without changing
the exact wording.

Make the sentence clearly readable using
a subtle natural text shadow if needed.

ABSOLUTELY NO:
- Banner
- Caption box
- Border
- Frame
- Background panel
- Decorative text container
- Extra heading
- Repeated alphabet text

Do not include "A is for Apple" or
"B is for Ball" in the bottom text.

========================================
OVERALL PAGE COMPOSITION
========================================

Follow this exact visual hierarchy:

UPPER LEFT:
Large decorative "Aa", "Bb", "Cc" lettering.

CENTRE:
Child interacting with the featured object or animal.

BOTTOM:
Only the exact story sentence in plain text.

The page must look like one seamless,
full-page professional storybook illustration.

Do not create separate sections or text panels.

Keep all text inside the image boundaries.
Ensure the story sentence does not overlap
the child's face or the featured object.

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

async function generatePage(job, index) {
  const page = job.pages[index];

  page.status = "processing";
  page.error = null;
  job.updatedAt = Date.now();

  try {
    const photoFile = await toFile(
      job.photo,
      "original-photo",
      { type: job.photoMimeType }
    );

    const result = await openai.images.edit({
      model: IMAGE_MODEL,
      image: photoFile,
      prompt: makePrompt(job, index),
      size: IMAGE_SIZE,
      quality: IMAGE_QUALITY
    });

    const base64 = result.data?.[0]?.b64_json;

    if (!base64) {
      throw new Error("OpenAI did not return an image.");
    }

    page.image = Buffer.from(base64, "base64");
    page.status = "ready";
    page.error = null;

  } catch (error) {
    console.error(
      `Image generation failed for ${page.letter}:`,
      error.message
    );

    page.status = "failed";
    page.error = error.message || "Image generation failed.";
  }

  updateStatus(job);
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
        createdAt: Date.now(),
        updatedAt: Date.now()
      };

      jobs.set(id, job);

      // Start A-C generation in the background.
      generateRange(job, 0, 2).catch(error => {
        console.error("Preview process error:", error);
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
// OWNER GENERATE REMAINING D-Z
// ==========================================

app.post(
  "/api/owner/storybooks/:id/generate-remaining",
  ownerAuth,
  async (req, res) => {
    const job = getJob(req.params.id);

    if (!job) {
      return res.status(404).json({
        error: "Storybook not found."
      });
    }

    if (job.generatingRemaining) {
      return res.status(409).json({
        error: "Generation is already running."
      });
    }

    if (job.pages.slice(0, 3).some(p => p.status !== "ready")) {
      return res.status(409).json({
        error: "Please make sure all preview pages A-C are ready first."
      });
    }

    job.generatingRemaining = true;

    res.status(202).json({
      success: true,
      jobId: job.id,
      message: "Remaining page generation started."
    });

    try {
      for (let i = 3; i < 26; i++) {
        if (job.pages[i].status !== "ready") {
          await generatePage(job, i);
        }
      }
    } finally {
      job.generatingRemaining = false;
      updateStatus(job);
    }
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

    if (!Number.isInteger(index) || index < 0 || index >= 26) {
      return res.status(400).json({
        error: "Invalid page index."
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

    res.status(202).json({
      success: true,
      message: `Retry started for ${page.letter}.`
    });

    await generatePage(job, index);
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

    const pages = job.pages.filter(
      p => p.status === "ready" && p.image
    );

    if (!pages.length) {
      return res.status(400).json({
        error: "No images available."
      });
    }

    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="storybook-${job.id}.zip"`
    );

    const archive = archiver("zip", {
      zlib: { level: 9 }
    });

    archive.on("error", error => {
      console.error("ZIP error:", error);
      res.destroy(error);
    });

    archive.pipe(res);

    for (const page of pages) {
      archive.append(page.image, {
        name: `${page.letter}-${page.word}.png`
      });
    }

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

    const pages = job.pages.filter(
      p => p.status === "ready" && p.image
    );

    if (!pages.length) {
      return res.status(400).json({
        error: "No images available."
      });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="storybook-${job.id}.pdf"`
    );

    const pdf = new PDFDocument({
      size: "A4",
      margin: 0,
      autoFirstPage: false
    });

    pdf.on("error", error => {
      console.error("PDF error:", error);
      res.destroy(error);
    });

    pdf.pipe(res);

   for (const page of pages) {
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
// EXPIRE OLD JOBS
// ==========================================

setInterval(() => {
  const now = Date.now();

  for (const [id, job] of jobs.entries()) {
    const busy =
      job.generatingRemaining ||
      job.pages.some(p => p.status === "processing");

    if (!busy && now - job.updatedAt > JOB_EXPIRY) {
      jobs.delete(id);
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


"use strict";

/* =====================================
   A-Z PHOTO STORYBOOK
   Personalized frontend application
===================================== */

// All story sentences use {name}.
// The user's entered name replaces this placeholder.

const alphabet = [
  { letter: "A", word: "Apple", sentence: "A is for Apple. {name} picks a shiny red apple." },
  { letter: "B", word: "Ball", sentence: "B is for Ball. {name} plays with a colourful ball." },
  { letter: "C", word: "Cat", sentence: "C is for Cat. {name} meets a cute little cat." },
  { letter: "D", word: "Dog", sentence: "D is for Dog. {name} makes a new puppy friend." },
  { letter: "E", word: "Elephant", sentence: "E is for Elephant. {name} meets a gentle elephant." },
  { letter: "F", word: "Fish", sentence: "F is for Fish. {name} watches fish swim." },
  { letter: "G", word: "Giraffe", sentence: "G is for Giraffe. {name} sees a tall giraffe." },
  { letter: "H", word: "House", sentence: "H is for House. {name} builds a little dream house." },
  { letter: "I", word: "Ice Cream", sentence: "I is for Ice Cream. {name} enjoys a yummy treat." },
  { letter: "J", word: "Juice", sentence: "J is for Juice. {name} drinks fresh fruit juice." },
  { letter: "K", word: "Kite", sentence: "K is for Kite. {name} flies a kite in the sky." },
  { letter: "L", word: "Lion", sentence: "L is for Lion. {name} meets the king of the jungle." },
  { letter: "M", word: "Monkey", sentence: "M is for Monkey. {name} watches a playful monkey." },
  { letter: "N", word: "Nest", sentence: "N is for Nest. {name} discovers a bird's nest." },
  { letter: "O", word: "Orange", sentence: "O is for Orange. {name} finds a juicy orange." },
  { letter: "P", word: "Parrot", sentence: "P is for Parrot. {name} meets a colourful parrot." },
  { letter: "Q", word: "Queen", sentence: "Q is for Queen. {name} visits a kind queen." },
  { letter: "R", word: "Rabbit", sentence: "R is for Rabbit. {name} plays with a fluffy rabbit." },
  { letter: "S", word: "Sun", sentence: "S is for Sun. {name} enjoys a sunny morning." },
  { letter: "T", word: "Train", sentence: "T is for Train. {name} goes on a train adventure." },
  { letter: "U", word: "Umbrella", sentence: "U is for Umbrella. {name} dances in the rain." },
  { letter: "V", word: "Van", sentence: "V is for Van. {name} takes a fun road trip." },
  { letter: "W", word: "Watch", sentence: "W is for Watch. {name} learns to tell the time." },
  { letter: "X", word: "Xylophone", sentence: "X is for Xylophone. {name} plays a happy tune." },
  { letter: "Y", word: "Yellow", sentence: "Y is for Yellow. {name} finds a bright yellow flower." },
  { letter: "Z", word: "Zebra", sentence: "Z is for Zebra. {name} meets a striped zebra." }
];

/* =====================================
   HTML ELEMENTS
===================================== */

const form = document.getElementById("storybookForm");
const photoInput = document.getElementById("photo");
const characterNameInput = document.getElementById("characterName");

const uploadArea = document.getElementById("uploadArea");
const uploadPlaceholder = document.getElementById("uploadPlaceholder");
const photoPreviewContainer = document.getElementById("photoPreviewContainer");
const photoPreview = document.getElementById("photoPreview");
const photoFileName = document.getElementById("photoFileName");

const choosePhotoBtn = document.getElementById("choosePhotoBtn");
const changePhotoBtn = document.getElementById("changePhotoBtn");

const generateBtn = document.getElementById("generateBtn");

const progressSection = document.getElementById("progressSection");
const progressMessage = document.getElementById("progressMessage");
const progressCount = document.getElementById("progressCount");
const progressPercent = document.getElementById("progressPercent");
const progressFill = document.getElementById("progressFill");
const progressBar = document.getElementById("progressBar");

const resultsSection = document.getElementById("resultsSection");
const resultsMessage = document.getElementById("resultsMessage");
const pagesGrid = document.getElementById("pagesGrid");

const downloadActions = document.getElementById("downloadActions");
const downloadZipBtn = document.getElementById("downloadZipBtn");
const downloadPdfBtn = document.getElementById("downloadPdfBtn");

const errorMessage = document.getElementById("errorMessage");
const errorText = document.getElementById("errorText");

const restartArea = document.getElementById("restartArea");
const createAnotherBtn = document.getElementById("createAnotherBtn");

/* =====================================
   APPLICATION STATE
===================================== */

let currentJobId = null;
let currentCharacterName = "";
let pollingTimer = null;
let currentPhotoUrl = null;
let displayedPages = new Set();
let isGenerating = false;

const MAX_FILE_SIZE = 12 * 1024 * 1024;

/* =====================================
   PERSONALIZED STORY SENTENCE
===================================== */

function getPersonalizedSentence(page) {
  return page.sentence.replaceAll(
    "{name}",
    currentCharacterName
  );
}

/* =====================================
   PHOTO UPLOAD AND PREVIEW
===================================== */

choosePhotoBtn.addEventListener("click", () => {
  photoInput.click();
});

changePhotoBtn.addEventListener("click", () => {
  photoInput.click();
});

uploadArea.addEventListener("click", (event) => {
  if (
    event.target.closest("button") ||
    event.target.closest("#photoPreviewContainer")
  ) {
    return;
  }

  photoInput.click();
});

photoInput.addEventListener("change", () => {
  const file = photoInput.files[0];

  if (!file) return;

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp"
  ];

  if (!allowedTypes.includes(file.type)) {
    showError("Please select a JPG, PNG or WebP image.");
    photoInput.value = "";
    return;
  }

  if (file.size > MAX_FILE_SIZE) {
    showError(
      "Your photo is larger than 12 MB. Please choose a smaller image."
    );

    photoInput.value = "";
    return;
  }

  hideError();

  if (currentPhotoUrl) {
    URL.revokeObjectURL(currentPhotoUrl);
  }

  currentPhotoUrl = URL.createObjectURL(file);

  photoPreview.src = currentPhotoUrl;
  photoFileName.textContent = file.name;

  uploadPlaceholder.hidden = true;
  photoPreviewContainer.hidden = false;
});

/* =====================================
   FORM SUBMISSION
===================================== */

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (isGenerating) return;

  const photo = photoInput.files[0];

  const characterName = characterNameInput.value
    .trim()
    .replace(/\s+/g, " ");

  if (!photo) {
    showError("Please upload a photo first.");
    return;
  }

  if (!characterName) {
    showError("Please enter your character name.");
    characterNameInput.focus();
    return;
  }

  if (characterName.length > 40) {
    showError("Character name cannot exceed 40 characters.");
    return;
  }

  // Save the actual user-entered name.
  currentCharacterName = characterName;

  hideError();
  resetPreviousResults();

  isGenerating = true;
  setGenerateButton(true);

  progressSection.hidden = false;
  resultsSection.hidden = false;
  downloadActions.hidden = true;

  progressMessage.textContent =
    `Preparing ${currentCharacterName}'s storybook...`;

  resultsMessage.textContent =
    `Getting ${currentCharacterName}'s A–Z adventure ready...`;

  progressSection.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  try {

    const formData = new FormData();

    formData.append("photo", photo);
    formData.append("characterName", currentCharacterName);

    const response = await fetch("/api/storybooks", {
      method: "POST",
      body: formData
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.error ||
        data.message ||
        "Unable to start storybook generation."
      );
    }

    currentJobId = data.jobId || data.id;

    if (!currentJobId) {
      throw new Error(
        "The server did not return a storybook job ID."
      );
    }

    downloadZipBtn.href =
      `/api/storybooks/${encodeURIComponent(currentJobId)}/download.zip`;

    downloadPdfBtn.href =
      `/api/storybooks/${encodeURIComponent(currentJobId)}/download.pdf`;

    progressMessage.textContent =
      `Creating ${currentCharacterName}'s illustrations...`;

    startPolling();

  } catch (error) {

    showError(
      error.message ||
      "Something went wrong while uploading your photo."
    );

    finishGeneration();
  }
});

/* =====================================
   GENERATION PROGRESS
===================================== */

function startPolling() {
  stopPolling();
  pollJobStatus();
}

async function pollJobStatus() {

  if (!currentJobId) return;

  try {

    const response = await fetch(
      `/api/storybooks/${encodeURIComponent(currentJobId)}`,
      { cache: "no-store" }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        data.error ||
        data.message ||
        "Unable to check generation status."
      );
    }

    const job = data.job || data;

    // Confirm the character name returned by the backend.
    if (
      job.characterName &&
      job.characterName !== currentCharacterName
    ) {
      console.warn(
        "Character name mismatch between frontend and backend."
      );
    }

    const completed = getCompletedCount(job);
    const total = getTotalCount(job);

    updateProgress(completed, total);

    await renderAvailablePages(completed);

    const status = String(job.status || "").toLowerCase();

    if (
      status === "completed" ||
      status === "complete" ||
      status === "done" ||
      status === "success"
    ) {

      updateProgress(total, total);

      await renderAvailablePages(total);

      progressMessage.textContent =
        `${currentCharacterName}'s A–Z adventure is ready!`;

      resultsMessage.textContent =
        `All illustrated pages for ${currentCharacterName} are ready to explore.`;

      downloadActions.hidden = false;
      restartArea.hidden = false;

      finishGeneration();
      return;
    }

    if (
      status === "failed" ||
      status === "error"
    ) {
      throw new Error(
        job.error ||
        job.message ||
        "Storybook generation failed."
      );
    }

    if (completed >= total && total > 0) {

      progressMessage.textContent =
        `Finishing ${currentCharacterName}'s storybook...`;

    } else {

      progressMessage.textContent =
        `Creating page ${Math.min(completed + 1, total)} of ${total} for ${currentCharacterName}...`;
    }

    pollingTimer = setTimeout(
      pollJobStatus,
      2500
    );

  } catch (error) {

    showError(
      error.message ||
      "Unable to retrieve storybook progress."
    );

    finishGeneration();
  }
}

/* =====================================
   READ GENERATION COUNTS
===================================== */

function getCompletedCount(job) {

  const candidates = [
    job.completedPages,
    job.pagesCompleted,
    job.completed,
    job.generatedPages,
    job.progress
  ];

  for (const value of candidates) {

    if (
      typeof value === "number" &&
      Number.isFinite(value)
    ) {

      if (value > 26) {
        return Math.min(
          26,
          Math.floor(value / 100 * 26)
        );
      }

      return Math.max(
        0,
        Math.min(26, Math.floor(value))
      );
    }
  }

  return 0;
}

function getTotalCount(job) {

  const candidates = [
    job.totalPages,
    job.total,
    job.pageCount
  ];

  for (const value of candidates) {

    if (
      typeof value === "number" &&
      value > 0
    ) {
      return Math.min(
        26,
        Math.floor(value)
      );
    }
  }

  return 26;
}

/* =====================================
   UPDATE PROGRESS BAR
===================================== */

function updateProgress(completed, total) {

  const percentage = total > 0
    ? Math.round((completed / total) * 100)
    : 0;

  progressCount.textContent =
    `${completed} of ${total} pages`;

  progressPercent.textContent =
    `${percentage}%`;

  progressFill.style.width =
    `${percentage}%`;

  progressBar.setAttribute(
    "aria-valuenow",
    completed
  );
}

/* =====================================
   DISPLAY STORYBOOK PAGES
===================================== */

async function renderAvailablePages(completedCount) {

  for (
    let index = 0;
    index < completedCount;
    index++
  ) {

    if (displayedPages.has(index)) {
      continue;
    }

    displayedPages.add(index);

    const page = alphabet[index];

    if (!page) continue;

    const card = document.createElement("article");
    card.className = "page-card";
    card.dataset.pageIndex = index;

    // Illustration container.
    const art = document.createElement("div");
    art.className = "page-art";

    const image = document.createElement("img");

    image.alt =
      `${page.letter} is for ${page.word}`;

    image.loading = "lazy";

    image.src =
      `/api/storybooks/${encodeURIComponent(currentJobId)}/pages/${index}`;

    image.addEventListener("error", () => {

      image.alt = "Illustration is not available yet.";
      image.style.display = "none";

      const placeholder = document.createElement("div");

      placeholder.className = "page-placeholder";

      placeholder.textContent =
        "Illustration temporarily unavailable";

      art.appendChild(placeholder);

    }, { once: true });

    const letter = document.createElement("div");

    letter.className = "page-letter";
    letter.textContent = page.letter;

    art.appendChild(image);
    art.appendChild(letter);

    // Caption container.
    const caption = document.createElement("div");

    caption.className = "page-caption";

    const heading = document.createElement("h3");

    heading.textContent =
      `${page.letter} – ${page.word}`;

    const sentence = document.createElement("p");

    // Dynamically insert the user's name.
    sentence.textContent =
      getPersonalizedSentence(page);

    // Individual image download.
    const download = document.createElement("a");

    download.className = "page-download";

    download.textContent =
      "Download illustration";

    download.href = image.src;

    download.download =
      `${page.letter}-${page.word.replace(/\s+/g, "-")}.png`;

    caption.appendChild(heading);
    caption.appendChild(sentence);
    caption.appendChild(download);

    card.appendChild(art);
    card.appendChild(caption);

    pagesGrid.appendChild(card);
  }
}

/* =====================================
   RESET PREVIOUS RESULTS
===================================== */

function resetPreviousResults() {

  stopPolling();

  displayedPages.clear();

  pagesGrid.innerHTML = "";

  progressFill.style.width = "0%";

  progressCount.textContent =
    "0 of 26 pages";

  progressPercent.textContent = "0%";

  progressBar.setAttribute(
    "aria-valuenow",
    "0"
  );

  restartArea.hidden = true;
  downloadActions.hidden = true;

  currentJobId = null;
}

/* =====================================
   STOP STATUS POLLING
===================================== */

function stopPolling() {

  if (pollingTimer) {

    clearTimeout(pollingTimer);

    pollingTimer = null;
  }
}

/* =====================================
   GENERATION BUTTON
===================================== */

function finishGeneration() {

  stopPolling();

  isGenerating = false;

  setGenerateButton(false);
}

function setGenerateButton(loading) {

  generateBtn.disabled = loading;

  generateBtn.querySelector("span").textContent =
    loading
      ? "⏳ Creating your storybook..."
      : "✨ Generate my A–Z storybook";
}

/* =====================================
   ERROR HANDLING
===================================== */

function showError(message) {

  errorText.textContent = message;

  errorMessage.hidden = false;

  errorMessage.scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
}

function hideError() {

  errorMessage.hidden = true;

  errorText.textContent = "";
}

/* =====================================
   CREATE ANOTHER STORYBOOK
===================================== */

createAnotherBtn.addEventListener("click", () => {

  stopPolling();

  currentJobId = null;
  currentCharacterName = "";

  displayedPages.clear();

  pagesGrid.innerHTML = "";

  downloadActions.hidden = true;
  progressSection.hidden = true;
  resultsSection.hidden = true;
  restartArea.hidden = true;

  hideError();

  finishGeneration();

  form.reset();

  photoPreview.src = "";

  photoFileName.textContent = "";

  if (currentPhotoUrl) {

    URL.revokeObjectURL(currentPhotoUrl);

    currentPhotoUrl = null;
  }

  photoPreviewContainer.hidden = true;
  uploadPlaceholder.hidden = false;

  document.getElementById("creator").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
});

/* =====================================
   INITIAL PAGE SETUP
===================================== */

progressSection.hidden = true;
resultsSection.hidden = true;
restartArea.hidden = true;
downloadActions.hidden = true;

hideError();
                                  

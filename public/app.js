
"use strict";

/* =====================================
   A-Z PHOTO STORYBOOK FRONTEND
===================================== */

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

// =====================================
// HTML ELEMENTS
// =====================================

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

// =====================================
// APPLICATION STATE
// =====================================

let currentJobId = null;
let currentCharacterName = "";
let pollingTimer = null;
let currentPhotoUrl = null;
let isGenerating = false;
let approvalPanel = null;
let approvalButton = null;
let pageCards = new Map();

const MAX_FILE_SIZE = 12 * 1024 * 1024;

// =====================================
// PERSONALIZED SENTENCE
// =====================================

function getSentence(page) {
  return page.sentence.replaceAll("{name}", currentCharacterName);
}

// =====================================
// PHOTO UPLOAD
// =====================================

choosePhotoBtn.addEventListener("click", () => photoInput.click());
changePhotoBtn.addEventListener("click", () => photoInput.click());

uploadArea.addEventListener("click", event => {
  if (
    event.target.closest("button") ||
    event.target.closest("#photoPreviewContainer")
  ) return;

  photoInput.click();
});

photoInput.addEventListener("change", () => {
  const file = photoInput.files[0];
  if (!file) return;

  const allowed = ["image/jpeg", "image/png", "image/webp"];

  if (!allowed.includes(file.type)) {
    showError("Please select a JPG, PNG or WebP image.");
    photoInput.value = "";
    return;
  }

  if (file.size > MAX_FILE_SIZE) {
    showError("Your photo is larger than 12 MB.");
    photoInput.value = "";
    return;
  }

  hideError();

  if (currentPhotoUrl) URL.revokeObjectURL(currentPhotoUrl);

  currentPhotoUrl = URL.createObjectURL(file);
  photoPreview.src = currentPhotoUrl;
  photoFileName.textContent = file.name;

  uploadPlaceholder.hidden = true;
  photoPreviewContainer.hidden = false;
});

// =====================================
// CREATE WORKFLOW CONTROLS
// =====================================

function createApprovalPanel() {
  if (approvalPanel) return;

  approvalPanel = document.createElement("div");
  approvalPanel.className = "approval-panel";
  approvalPanel.style.cssText =
    "padding:18px;margin:18px 0;border:1px solid #ddd;border-radius:14px;";

  const heading = document.createElement("h3");
  heading.textContent = "Preview your first 3 pages";

  const description = document.createElement("p");
  description.textContent =
    "Check your child's face and illustration style. Approve these previews to generate the remaining 23 pages.";

  approvalButton = document.createElement("button");
  approvalButton.type = "button";
  approvalButton.textContent = "Approve and Generate Remaining 23 Pages";
  approvalButton.disabled = true;

  approvalButton.addEventListener("click", approvePreview);

  approvalPanel.append(heading, description, approvalButton);

  resultsSection.insertBefore(approvalPanel, pagesGrid);
}

function removeApprovalPanel() {
  if (approvalPanel) approvalPanel.remove();
  approvalPanel = null;
  approvalButton = null;
}

// =====================================
// FORM SUBMISSION
// =====================================

form.addEventListener("submit", async event => {
  event.preventDefault();

  if (isGenerating) return;

  const photo = photoInput.files[0];
  const characterName = characterNameInput.value
    .trim()
    .replace(/\s+/g, " ");

  if (!photo) return showError("Please upload a photo first.");
  if (!characterName) {
    showError("Please enter your character name.");
    characterNameInput.focus();
    return;
  }

  if (characterName.length > 40) {
    return showError("Character name cannot exceed 40 characters.");
  }

  currentCharacterName = characterName;

  hideError();
  resetPreviousResults();

  isGenerating = true;
  setGenerateButton(true);

  progressSection.hidden = false;
  resultsSection.hidden = false;
  downloadActions.hidden = true;

  progressMessage.textContent =
    `Preparing ${characterName}'s three preview pages...`;

  resultsMessage.textContent =
    "First, we will create three sample illustrations.";

  createApprovalPanel();

  progressSection.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  try {
    const formData = new FormData();
    formData.append("photo", photo);
    formData.append("characterName", characterName);

    const response = await fetch("/api/storybooks", {
      method: "POST",
      body: formData
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Unable to start generation.");
    }

    currentJobId = data.jobId;

    if (!currentJobId) {
      throw new Error("Server did not return a job ID.");
    }

    downloadZipBtn.href =
      `/api/storybooks/${encodeURIComponent(currentJobId)}/download.zip`;

    downloadPdfBtn.href =
      `/api/storybooks/${encodeURIComponent(currentJobId)}/download.pdf`;

    startPolling();

  } catch (error) {
    showError(error.message || "Photo upload failed.");
    finishGeneration();
  }
});

// =====================================
// APPROVE PREVIEW
// =====================================

async function approvePreview() {
  if (!currentJobId || !approvalButton) return;

  approvalButton.disabled = true;
  approvalButton.textContent = "Starting remaining pages...";

  try {
    const response = await fetch(
      `/api/storybooks/${encodeURIComponent(currentJobId)}/approve`,
      { method: "POST" }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Could not approve preview.");
    }

    approvalPanel.remove();
    approvalPanel = null;
    approvalButton = null;

    progressMessage.textContent =
      `Your preview is approved! Creating the remaining 23 pages for ${currentCharacterName}.`;

    resultsMessage.textContent =
      "Your complete A–Z storybook is being created.";

    startPolling();

  } catch (error) {
    showError(error.message || "Approval failed.");

    if (approvalButton) {
      approvalButton.disabled = false;
      approvalButton.textContent =
        "Approve and Generate Remaining 23 Pages";
    }
  }
}

// =====================================
// POLLING
// =====================================

function startPolling() {
  stopPolling();
  pollJobStatus();
}

function stopPolling() {
  if (pollingTimer) {
    clearTimeout(pollingTimer);
    pollingTimer = null;
  }
}

async function pollJobStatus() {
  if (!currentJobId) return;

  try {
    const response = await fetch(
      `/api/storybooks/${encodeURIComponent(currentJobId)}`,
      { cache: "no-store" }
    );

    const job = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(job.error || "Unable to check progress.");
    }

    const status = job.status;
    const completed = Number(job.completed || 0);
    const total = Number(job.total || 26);

    updateProgress(job);
    renderPages(job.pages || []);

    if (status === "awaiting_approval") {
      progressMessage.textContent =
        "Your 3 preview pages are ready. Please review and approve them.";

      resultsMessage.textContent =
        "Preview A, B and C. Approve to create the remaining 23 pages.";

      if (approvalButton) {
        approvalButton.disabled = false;
        approvalButton.textContent =
          "Approve and Generate Remaining 23 Pages";
      }

      finishGeneration();
      return;
    }

    if (status === "preview_failed") {
      progressMessage.textContent =
        "One or more preview pages failed. Retry the failed page below.";

      resultsMessage.textContent =
        "Please retry failed preview pages before approval.";

      finishGeneration();
      return;
    }

    if (status === "completed") {
      updateProgress(job);

      progressMessage.textContent =
        `${currentCharacterName}'s complete A–Z storybook is ready!`;

      resultsMessage.textContent =
        "All 26 illustrations have been created successfully.";

      downloadActions.hidden = false;
      restartArea.hidden = false;

      finishGeneration();
      return;
    }

    if (status === "partial_failed") {
      progressMessage.textContent =
        `${completed} of 26 pages are ready. ${job.failed} page(s) need retrying.`;

      resultsMessage.textContent =
        "Retry the failed illustrations below. Downloads unlock when all pages are ready.";

      finishGeneration();
      return;
    }

    if (status === "preview_generating") {
      progressMessage.textContent =
        `Creating preview pages: ${job.previewCompleted || 0} of 3...`;
    } else if (status === "generating_remaining") {
      progressMessage.textContent =
        `Creating your storybook: ${completed} of ${total} pages completed...`;
    }

    pollingTimer = setTimeout(pollJobStatus, 2500);

  } catch (error) {
    showError(error.message || "Unable to retrieve progress.");
    finishGeneration();
  }
}

// =====================================
// PROGRESS BAR
// =====================================

function updateProgress(job) {
  let completed;
  let total;

  if (job.stage === "preview") {
    completed = Number(job.previewCompleted || 0);
    total = 3;
  } else {
    completed = Number(job.completed || 0);
    total = 26;
  }

  const percentage = Math.round((completed / total) * 100);

  progressCount.textContent = `${completed} of ${total} pages`;
  progressPercent.textContent = `${percentage}%`;
  progressFill.style.width = `${percentage}%`;

  progressBar.setAttribute("aria-valuenow", completed);
}

// =====================================
// DISPLAY PAGES AND RETRY BUTTONS
// =====================================

function renderPages(pages) {
  for (const page of pages) {
    if (!["ready", "failed", "generating"].includes(page.status)) {
      continue;
    }

    let card = pageCards.get(page.index);

    if (!card) {
      card = createPageCard(page);
      pageCards.set(page.index, card);
      pagesGrid.appendChild(card);
    }

    updatePageCard(card, page);
  }
}

function createPageCard(page) {
  const card = document.createElement("article");
  card.className = "page-card";
  card.dataset.pageIndex = page.index;

  const art = document.createElement("div");
  art.className = "page-art";

  const image = document.createElement("img");
  image.alt = `${page.letter} is for ${page.word}`;
  image.loading = "lazy";

  const letter = document.createElement("div");
  letter.className = "page-letter";
  letter.textContent = page.letter;

  art.append(image, letter);

  const caption = document.createElement("div");
  caption.className = "page-caption";

  const heading = document.createElement("h3");
  heading.textContent = `${page.letter} – ${page.word}`;

  const sentence = document.createElement("p");
  sentence.textContent =
    getSentence(alphabet[page.index]);

  const status = document.createElement("p");
  status.className = "page-status";

  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Retry this page";
  retry.hidden = true;

  retry.addEventListener("click", () => retryPage(page.index, retry));

  const download = document.createElement("a");
  download.className = "page-download";
  download.textContent = "Download illustration";
  download.hidden = true;
  download.download =
    `${page.letter}-${page.word.replace(/\s+/g, "-")}.jpg`;

  caption.append(heading, sentence, status, retry, download);
  card.append(art, caption);

  return card;
}

function updatePageCard(card, page) {
  const image = card.querySelector("img");
  const status = card.querySelector(".page-status");
  const retry = card.querySelector("button");
  const download = card.querySelector(".page-download");

  if (page.status === "ready") {
    image.style.display = "block";
    image.src =
      `/api/storybooks/${encodeURIComponent(currentJobId)}/pages/${page.index}?v=${Date.now()}`;

    status.textContent = "Illustration ready";
    retry.hidden = true;

    download.hidden = false;
    download.href = image.src;

  } else if (page.status === "failed") {
    image.style.display = "none";
    status.textContent = page.error || "Generation failed.";

    retry.hidden = false;
    retry.disabled = page.retryCount >= 2;

    if (page.retryCount >= 2) {
      retry.textContent = "Retry limit reached";
    }

    download.hidden = true;

  } else if (page.status === "generating") {
    image.style.display = "none";
    status.textContent = "Generating illustration...";
    retry.hidden = true;
    download.hidden = true;
  }
}

// =====================================
// RETRY FAILED PAGE
// =====================================

async function retryPage(index, button) {
  if (!currentJobId) return;

  button.disabled = true;
  button.textContent = "Retrying...";

  try {
    const response = await fetch(
      `/api/storybooks/${encodeURIComponent(currentJobId)}/pages/${index}/retry`,
      { method: "POST" }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Retry failed.");
    }

    startPolling();

  } catch (error) {
    showError(error.message || "Could not retry page.");
    button.disabled = false;
    button.textContent = "Retry this page";
  }
}

// =====================================
// RESET PREVIOUS RESULTS
// =====================================

function resetPreviousResults() {
  stopPolling();

  pageCards.clear();
  pagesGrid.innerHTML = "";

  removeApprovalPanel();

  progressFill.style.width = "0%";
  progressCount.textContent = "0 of 3 pages";
  progressPercent.textContent = "0%";

  progressBar.setAttribute("aria-valuenow", "0");

  restartArea.hidden = true;
  downloadActions.hidden = true;
  currentJobId = null;
}

// =====================================
// BUTTON STATE
// =====================================

function finishGeneration() {
  stopPolling();
  isGenerating = false;
  setGenerateButton(false);
}

function setGenerateButton(loading) {
  generateBtn.disabled = loading;

  const span = generateBtn.querySelector("span");

  if (span) {
    span.textContent = loading
      ? "⏳ Creating your storybook..."
      : "✨ Generate my A–Z storybook";
  }
}

// =====================================
// ERROR HANDLING
// =====================================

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

// =====================================
// CREATE ANOTHER STORYBOOK
// =====================================

createAnotherBtn.addEventListener("click", () => {
  stopPolling();

  currentJobId = null;
  currentCharacterName = "";

  pageCards.clear();
  pagesGrid.innerHTML = "";

  removeApprovalPanel();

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

// =====================================
// INITIAL SETUP
// =====================================

progressSection.hidden = true;
resultsSection.hidden = true;
restartArea.hidden = true;
downloadActions.hidden = true;

hideError();

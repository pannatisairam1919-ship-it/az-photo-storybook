
"use strict";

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

const errorMessage = document.getElementById("errorMessage");
const errorText = document.getElementById("errorText");
const restartArea = document.getElementById("restartArea");
const createAnotherBtn = document.getElementById("createAnotherBtn");
const orderButton = document.getElementById("orderWhatsAppBtn");

const MAX_FILE_SIZE = 12 * 1024 * 1024;
const WHATSAPP_NUMBER = "919848244317";

let currentJobId = null;
let currentCharacterName = "";
let pollingTimer = null;
let currentPhotoUrl = null;
let isGenerating = false;
let pageCards = new Map();

// OWNER STATE

let ownerToken = "";
let ownerJobId = "";
let ownerPollingTimer = null;

function showError(message) {
  errorText.textContent = message;
  errorMessage.hidden = false;
  errorMessage.scrollIntoView({ behavior: "smooth", block: "center" });
}

function hideError() {
  errorMessage.hidden = true;
  errorText.textContent = "";
}

function stopPolling() {
  if (pollingTimer) {
    clearTimeout(pollingTimer);
    pollingTimer = null;
  }
}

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
      ? "⏳ Creating your previews..."
      : "✨ Generate my A–Z previews";
  }
}

function resetResults() {
  stopPolling();
  pageCards.clear();
  pagesGrid.innerHTML = "";
  currentJobId = null;
  orderButton.hidden = true;
  restartArea.hidden = true;

  progressFill.style.width = "0%";
  progressCount.textContent = "0 of 3 preview pages";
  progressPercent.textContent = "0%";
  progressBar.setAttribute("aria-valuenow", "0");
}

function updateProgress(job) {
  const completed = Number(job.previewCompleted || 0);
  const percentage = Math.round((completed / 3) * 100);

  progressCount.textContent = `${completed} of 3 preview pages`;
  progressPercent.textContent = `${percentage}%`;
  progressFill.style.width = `${percentage}%`;
  progressBar.setAttribute("aria-valuenow", completed);
}

// PHOTO UPLOAD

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

  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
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

// CUSTOMER CREATES A-C

form.addEventListener("submit", async event => {
  event.preventDefault();

  if (isGenerating) return;

  const photo = photoInput.files[0];
  const name = characterNameInput.value.trim().replace(/\s+/g, " ");

  if (!photo) return showError("Please upload a photo first.");
  if (!name) return showError("Please enter a character name.");
  if (name.length > 40) {
    return showError("Character name cannot exceed 40 characters.");
  }

  currentCharacterName = name;
  hideError();
  resetResults();

  isGenerating = true;
  setGenerateButton(true);

  progressSection.hidden = false;
  resultsSection.hidden = false;

  progressMessage.textContent = `Preparing ${name}'s three preview pages...`;
  resultsMessage.textContent = "Your A, B and C sample illustrations are being created.";

  orderButton.hidden = true;

  progressSection.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  try {
    const formData = new FormData();
    formData.append("photo", photo);
    formData.append("characterName", name);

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

    startPolling();

  } catch (error) {
    showError(error.message || "Photo upload failed.");
    finishGeneration();
  }
});

// CUSTOMER PROGRESS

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

    const job = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(job.error || "Unable to check progress.");
    }

    updateProgress(job);
    renderPages(job.pages || []);

    if (job.status === "awaiting_owner") {
      progressMessage.textContent = "Your three preview pages are ready!";

      resultsMessage.textContent =
        "Review A, B and C. Contact us on WhatsApp to order the complete 26-page book.";

      const message = [
        "Hi, I would like to order a personalised A-Z Photo Storybook.",
        `Character name: ${currentCharacterName}`,
        `Preview reference: ${currentJobId}`,
        "I have viewed the A, B and C previews. Please share the price and ordering details."
      ].join("\n");

      orderButton.href =
        `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

      orderButton.hidden = false;
      restartArea.hidden = false;

      finishGeneration();
      return;
    }

    if (job.status === "preview_failed") {
      progressMessage.textContent = "One or more preview illustrations failed.";
      resultsMessage.textContent =
        "Please create another preview request or contact us for assistance.";

      restartArea.hidden = false;
      finishGeneration();
      return;
    }

    if (job.status === "preview_generating") {
      progressMessage.textContent =
        `Creating preview pages: ${job.previewCompleted || 0} of 3...`;
    }

    pollingTimer = setTimeout(pollJobStatus, 2500);

  } catch (error) {
    showError(error.message || "Unable to retrieve progress.");
    finishGeneration();
  }
}

// DISPLAY PREVIEW PAGES

function renderPages(pages) {
  for (const page of pages) {
    if (!["ready", "failed", "generating"].includes(page.status)) continue;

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
  sentence.textContent = page.sentence || "";

  const status = document.createElement("p");
  status.className = "page-status";

  caption.append(heading, sentence, status);
  card.append(art, caption);

  return card;
}

function updatePageCard(card, page) {
  const image = card.querySelector("img");
  const status = card.querySelector(".page-status");

  if (page.status === "ready") {
    image.style.display = "block";
    image.src =
      `/api/storybooks/${encodeURIComponent(currentJobId)}/pages/${page.index}?v=${Date.now()}`;

    status.textContent = "Preview illustration ready";
  } else {
    image.style.display = "none";

    status.textContent = page.status === "failed"
      ? (page.error || "Generation failed.")
      : "Generating illustration...";
  }
}

// CREATE ANOTHER BOOK

createAnotherBtn.addEventListener("click", () => {
  stopPolling();

  currentJobId = null;
  currentCharacterName = "";

  pageCards.clear();
  pagesGrid.innerHTML = "";

  orderButton.hidden = true;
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

// OWNER DASHBOARD

const ownerLoginForm = document.getElementById("ownerLoginForm");
const ownerPassword = document.getElementById("ownerPassword");
const ownerLoginMessage = document.getElementById("ownerLoginMessage");
const ownerPanel = document.getElementById("ownerPanel");
const ownerJobInput = document.getElementById("ownerJobId");
const ownerLoadBtn = document.getElementById("ownerLoadBtn");
const ownerGenerateBtn = document.getElementById("ownerGenerateBtn");
const ownerStatus = document.getElementById("ownerStatus");
const ownerPages = document.getElementById("ownerPages");
const ownerDownloads = document.getElementById("ownerDownloads");
const ownerLogoutBtn = document.getElementById("ownerLogoutBtn");

async function ownerFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${ownerToken}`);

  return fetch(url, { ...options, headers });
}

ownerLoginForm.addEventListener("submit", async event => {
  event.preventDefault();
  ownerLoginMessage.textContent = "";

  const candidate = ownerPassword.value;

  try {
    const response = await fetch("/api/owner/check", {
      headers: { Authorization: `Bearer ${candidate}` }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || "Login failed.");
    }

    ownerToken = candidate;
    ownerPassword.value = "";
    ownerPanel.hidden = false;
    ownerLoginMessage.textContent = "Owner access verified.";

  } catch (error) {
    ownerLoginMessage.textContent = error.message;
  }
});

ownerLoadBtn.addEventListener("click", loadOwnerJob);

async function loadOwnerJob() {
  ownerJobId = ownerJobInput.value.trim();

  if (!ownerJobId) {
    ownerStatus.textContent = "Enter the preview reference ID.";
    return;
  }

  if (ownerPollingTimer) clearTimeout(ownerPollingTimer);

  await pollOwnerJob();
}

async function pollOwnerJob() {
  if (!ownerToken || !ownerJobId) return;

  try {
    const response = await ownerFetch(
      `/api/owner/storybooks/${encodeURIComponent(ownerJobId)}`
    );

    const job = await response.json();

    if (!response.ok) {
      throw new Error(job.error || "Could not load storybook.");
    }

    ownerStatus.textContent =
      `${job.characterName}: ${job.completed}/26 ready · ` +
      `${job.failed} failed · Status: ${job.status}`;

    renderOwnerPages(job.pages || []);

    ownerGenerateBtn.disabled = !(
      job.pages.slice(0, 3).every(p => p.status === "ready") &&
      job.stage === "preview"
    );

    ownerGenerateBtn.textContent =
      job.stage === "remaining"
        ? "D–Z generation started"
        : "Generate remaining 23 pages (D–Z)";

    ownerDownloads.hidden = job.status !== "completed";

    if (job.status === "generating_remaining") {
      ownerPollingTimer = setTimeout(pollOwnerJob, 3000);
    }

  } catch (error) {
    ownerStatus.textContent = error.message;
  }
}

function renderOwnerPages(pages) {
  ownerPages.innerHTML = "";

  for (const page of pages) {
    const row = document.createElement("div");
    row.className = "owner-page-row";

    const label = document.createElement("span");
    label.textContent =
      `${page.letter} – ${page.word}: ${page.status}` +
      (page.error ? ` (${page.error})` : "");

    row.append(label);

    if (page.status === "failed" && page.retryCount < 2) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Retry";

      button.addEventListener("click", async () => {
        button.disabled = true;

        try {
          const response = await ownerFetch(
            `/api/owner/storybooks/${encodeURIComponent(ownerJobId)}/pages/${page.index}/retry`,
            { method: "POST" }
          );

          const data = await response.json();

          if (!response.ok) {
            throw new Error(data.error || "Retry failed.");
          }

          ownerStatus.textContent = data.message;
          await pollOwnerJob();

        } catch (error) {
          ownerStatus.textContent = error.message;
          button.disabled = false;
        }
      });

      row.append(button);
    }

    ownerPages.append(row);
  }
}

ownerGenerateBtn.addEventListener("click", async () => {
  if (!ownerJobId) return;

  ownerGenerateBtn.disabled = true;
  ownerStatus.textContent = "Starting D–Z generation...";

  try {
    const response = await ownerFetch(
      `/api/owner/storybooks/${encodeURIComponent(ownerJobId)}/generate-remaining`,
      { method: "POST" }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Could not start generation.");
    }

    ownerStatus.textContent = data.message;
    await pollOwnerJob();

  } catch (error) {
    ownerStatus.textContent = error.message;
    ownerGenerateBtn.disabled = false;
  }
});

// OWNER DOWNLOADS

async function ownerDownload(kind) {
  try {
    const response = await ownerFetch(
      `/api/owner/storybooks/${encodeURIComponent(ownerJobId)}/download.${kind}`
    );

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "Download failed.");
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `az-storybook.${kind}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

  } catch (error) {
    ownerStatus.textContent = error.message;
  }
}

document.getElementById("ownerZipBtn").addEventListener("click", () => {
  ownerDownload("zip");
});

document.getElementById("ownerPdfBtn").addEventListener("click", () => {
  ownerDownload("pdf");
});

ownerLogoutBtn.addEventListener("click", () => {
  ownerToken = "";
  ownerJobId = "";

  if (ownerPollingTimer) clearTimeout(ownerPollingTimer);

  ownerPanel.hidden = true;
  ownerPages.innerHTML = "";
  ownerDownloads.hidden = true;
  ownerStatus.textContent = "Logged out.";
});

// INITIAL SETUP

progressSection.hidden = true;
resultsSection.hidden = true;
orderButton.hidden = true;

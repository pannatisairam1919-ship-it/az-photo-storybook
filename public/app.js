
const $ = id => document.getElementById(id);

const form = $("storybookForm");
const photoInput = $("photo");
const nameInput = $("characterName");

let currentJobId = null;
let ownerToken = "";
let customerPollTimer = null;
let ownerPollTimer = null;
const ownerImageCache = new Map();

const WHATSAPP_NUMBER = "919848244317";

function show(element, visible = true) {
  if (element) element.hidden = !visible;
}

function setText(id, value) {
  const element = $(id);
  if (element) element.textContent = value;
}

function setMessage(id, message, isError = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.style.color = isError ? "#b42318" : "";
}

function stopCustomerPolling() {
  if (customerPollTimer) clearTimeout(customerPollTimer);
  customerPollTimer = null;
}

function stopOwnerPolling() {
  if (ownerPollTimer) clearTimeout(ownerPollTimer);
  ownerPollTimer = null;
}

async function api(url, options = {}) {
  const response = await fetch(url, options);
  const contentType = response.headers.get("content-type") || "";

  if (!response.ok) {
    let message = `Request failed (${response.status})`;

    if (contentType.includes("application/json")) {
      const data = await response.json();
      message = data.error || data.message || message;
    } else {
      message = await response.text() || message;
    }

    throw new Error(message);
  }

  if (contentType.includes("application/json")) {
    return response.json();
  }

  return response;
}

// ==========================================
// PHOTO PREVIEW
// ==========================================

function displaySelectedPhoto(file) {
  if (!file) return;

  const preview = $("photoPreview");

  if (preview) {
    if (preview.dataset.objectUrl) {
      URL.revokeObjectURL(preview.dataset.objectUrl);
    }

    const objectUrl = URL.createObjectURL(file);
    preview.src = objectUrl;
    preview.dataset.objectUrl = objectUrl;
  }

  setText("photoFileName", file.name);
  show($("uploadPlaceholder"), false);
  show($("photoPreviewContainer"), true);
}

photoInput?.addEventListener("change", () => {
  const file = photoInput.files?.[0];
  if (file) displaySelectedPhoto(file);
});

$("choosePhotoBtn")?.addEventListener("click", () => {
  photoInput?.click();
});

$("changePhotoBtn")?.addEventListener("click", () => {
  photoInput?.click();
});

// ==========================================
// CUSTOMER GENERATION
// ==========================================

form?.addEventListener("submit", async event => {
  event.preventDefault();
  stopCustomerPolling();

  const photo = photoInput?.files?.[0];
  const characterName = nameInput?.value.trim();

  if (!photo) {
    show($("errorMessage"));
    setText("errorText", "Please select a photo.");
    return;
  }

  if (!characterName) {
    show($("errorMessage"));
    setText("errorText", "Please enter the character name.");
    return;
  }

  if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
    show($("errorMessage"));
    setText("errorText", "Please upload a JPG, PNG or WebP photo.");
    return;
  }

  if (photo.size > 12 * 1024 * 1024) {
    show($("errorMessage"));
    setText("errorText", "Photo size must be below 12 MB.");
    return;
  }

  const formData = new FormData();
  formData.append("photo", photo);
  formData.append("characterName", characterName);

  const button = $("generateBtn");

  if (button) {
    button.disabled = true;
    button.textContent = "Creating your storybook...";
  }

  currentJobId = null;

  show($("errorMessage"), false);
  show($("resultsSection"), true);
  show($("orderPanel"), false);
  show($("restartArea"), false);
  show($("progressSection"), true);

  if ($("pagesGrid")) $("pagesGrid").innerHTML = "";

  setText("resultsMessage", "Your illustrations will appear here one by one.");
  setText("progressMessage", "Uploading your photo...");
  setText("progressCount", "0 / 3");
  setText("progressPercent", "0%");

  if ($("progressFill")) {
    $("progressFill").style.width = "0%";
  }

  try {
    const result = await api("/api/storybooks", {
      method: "POST",
      body: formData
    });

    currentJobId = result.jobId || result.id || result.orderId;

    if (!currentJobId) {
      throw new Error("The server did not return an order ID.");
    }

    await pollCustomerJob();

  } catch (error) {
    stopCustomerPolling();

    show($("progressSection"), false);
    show($("errorMessage"), true);

    setText(
      "errorText",
      error.message || "Unable to create your storybook."
    );

    if (button) {
      button.disabled = false;
      button.textContent = "✨ Create My First 3 Pages";
    }
  }
});

// ==========================================
// CUSTOMER POLLING
// ==========================================


async function pollCustomerJob() {
  if (!currentJobId) return;

  try {
    const job = await api(
      `/api/storybooks/${encodeURIComponent(currentJobId)}`
    );

    const pages = (job.pages || []).slice(0, 3);

    renderCustomerProgress(job);
renderCustomerPages(job);

const pagesFinished =
  pages.length === 3 &&
  pages.every(page =>
    ["ready", "failed"].includes(page.status)
  );

if (pagesFinished) {
      stopCustomerPolling();

      show($("progressSection"), false);
      show($("restartArea"), true);

      const readyCount = pages.filter(
        page => page.status === "ready"
      ).length;

      if (readyCount === 3) {
  setText(
    "resultsMessage",
    "Your three preview illustrations are ready! Contact us to order your complete personalised A-Z storybook."
  );

  show($("orderPanel"), true);

      } else if (readyCount > 0) {
        setText(
          "resultsMessage",
          "Some preview pages are ready. Please contact us for assistance."
        );

        show($("orderPanel"), true);

      } else {
        show($("resultsSection"), false);
        show($("errorMessage"), true);

        setText(
          "errorText",
          "The preview images could not be generated. Please try again."
        );
      }

      const button = $("generateBtn");

      if (button) {
        button.disabled = false;
        button.textContent = "✨ Create My First 3 Pages";
      }

      return;
    }

    customerPollTimer = setTimeout(pollCustomerJob, 2500);

  } catch (error) {
    stopCustomerPolling();

    show($("progressSection"), false);
    show($("errorMessage"), true);

    setText(
      "errorText",
      error.message || "Unable to check generation status."
    );

    if ($("generateBtn")) {
      $("generateBtn").disabled = false;
    }
  }
}


function renderCustomerProgress(job) {
  const pages = (job.pages || []).slice(0, 3);

  const ready = pages.filter(
    page => page.status === "ready"
  ).length;

  const percent = Math.round((ready / 3) * 100);

  setText("progressCount", `${ready} / 3`);
  setText("progressPercent", `${percent}%`);

  if ($("progressFill")) {
    $("progressFill").style.width = `${percent}%`;
  }

  setText(
    "progressMessage",
    ready === 3
      ? "All your preview pages are ready!"
      : `Creating illustrations... ${ready} of 3 completed.`
  );
}


function renderCoverCard(title, imageUrl, status, error = null) {
  const card = document.createElement("article");
  card.className = "page-card cover-card";

  const heading = document.createElement("h3");
  heading.textContent = title;
  card.appendChild(heading);

  const statusText = document.createElement("p");
  statusText.textContent = `Status: ${status || "pending"}`;
  card.appendChild(statusText);

  if (status === "ready" && imageUrl) {
    const imageWrap = document.createElement("div");
    imageWrap.className = "page-image-wrap";

    const image = document.createElement("img");
    image.src = imageUrl;
    image.alt = title;
    image.loading = "lazy";

    imageWrap.appendChild(image);
    card.appendChild(imageWrap);

    const download = document.createElement("a");
    download.className = "page-download";
    download.href = imageUrl;
    download.download =
      `${title.toLowerCase().replaceAll(" ", "-")}.png`;
    download.textContent = "↓ Download Cover";

    card.appendChild(download);

  } else {
    const message = document.createElement("p");
    message.className = "pending-card";

    message.textContent =
      status === "failed"
        ? error || "Cover generation failed."
        : "Creating your cover...";

    card.appendChild(message);
  }

  return card;
}

// ==========================================
// CUSTOMER COVER PREVIEW
// ==========================================

function renderCustomerCovers(job) {
  const grid = $("pagesGrid");
  if (!grid || !grid.parentNode) return;

  let container = $("customerCovers");

  if (!container) {
    container = document.createElement("div");
    container.id = "customerCovers";
    container.className = "pages-grid";

    grid.parentNode.insertBefore(container, grid);
  }

  container.innerHTML = "";

  const front = renderCoverCard(
    "Front Cover",
    job.frontCoverStatus === "ready"
      ? `/api/storybooks/${encodeURIComponent(currentJobId)}/covers/front`
      : null,
    job.frontCoverStatus,
    job.frontCoverError
  );

  const back = renderCoverCard(
    "Back Cover",
    `/api/storybooks/${encodeURIComponent(currentJobId)}/covers/back`,
    "ready"
  );

  container.appendChild(front);
  container.appendChild(back);
}


function renderCustomerPages(job) {
  const grid = $("pagesGrid");
  if (!grid) return;

  grid.innerHTML = "";

  (job.pages || []).slice(0, 3).forEach((page, index) => {
    const card = document.createElement("article");
    card.className = "page-card";

    if (page.status === "ready") {
      const imageWrap = document.createElement("div");
      imageWrap.className = "page-image-wrap";

      const image = document.createElement("img");

      image.src =
        `/api/storybooks/${encodeURIComponent(currentJobId)}/pages/${index}`;

      image.alt = `Illustrated storybook page ${page.letter}`;
      image.loading = "lazy";

      imageWrap.appendChild(image);
      card.appendChild(imageWrap);

      const download = document.createElement("a");
      download.className = "page-download";
      download.href = image.src;
      download.download = `storybook-${page.letter}.png`;
      download.textContent = "↓ Download Illustration";

      card.appendChild(download);

    } else {
      const pending = document.createElement("div");
      pending.className = "pending-card";

      const letter = document.createElement("strong");
      letter.textContent = page.letter;

      const message = document.createElement("span");
      message.textContent =
        page.status === "failed"
          ? "This illustration could not be generated."
          : "Creating your beautiful illustration...";

      pending.appendChild(letter);
      pending.appendChild(message);
      card.appendChild(pending);
    }

    grid.appendChild(card);
  });
}

// ==========================================
// WHATSAPP ORDER
// ==========================================

$("orderWhatsAppBtn")?.addEventListener("click", () => {
  const characterName = nameInput?.value.trim() || "My Storybook";

  if (!currentJobId) {
    setMessage(
      "resultsMessage",
      "Please generate your previews first.",
      true
    );
    return;
  }

  const message =
    `Hello! I would like to order the complete A-Z photo storybook.\n` +
    `Character name: ${characterName}\n` +
    `Order ID: ${currentJobId}`;

  const url =
    `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;

  window.open(url, "_blank", "noopener,noreferrer");
});

// ==========================================
// CREATE ANOTHER STORYBOOK
// ==========================================

$("createAnotherBtn")?.addEventListener("click", () => {
  stopCustomerPolling();

  currentJobId = null;
  form?.reset();

  const preview = $("photoPreview");

  if (preview?.dataset.objectUrl) {
    URL.revokeObjectURL(preview.dataset.objectUrl);
    delete preview.dataset.objectUrl;
  }

  if (preview) preview.removeAttribute("src");

  show($("photoPreviewContainer"), false);
  show($("uploadPlaceholder"), true);
  show($("progressSection"), false);
  show($("resultsSection"), false);
  show($("orderPanel"), false);
  show($("restartArea"), false);
  show($("errorMessage"), false);

  if ($("pagesGrid")) $("pagesGrid").innerHTML = "";

  if ($("generateBtn")) {
    $("generateBtn").disabled = false;
    $("generateBtn").textContent = "✨ Create My First 3 Pages";
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
});

// ==========================================
// OWNER LOGIN
// ==========================================

$("ownerLoginForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  ownerToken = $("ownerPassword")?.value.trim() || "";

  if (!ownerToken) {
    setMessage("ownerLoginMessage", "Enter your owner access token.", true);
    return;
  }

  try {
    await api("/api/owner/check", {
      headers: {
        Authorization: `Bearer ${ownerToken}`
      }
    });

    setMessage("ownerLoginMessage", "Login successful.");
    show($("ownerPanel"), true);

  } catch (error) {
    ownerToken = "";

    setMessage(
      "ownerLoginMessage",
      error.message || "Invalid owner token.",
      true
    );

    show($("ownerPanel"), false);
  }
});

// ==========================================
// OWNER API
// ==========================================

async function ownerApi(url, options = {}) {
  return api(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${ownerToken}`
    }
  });
}

// ==========================================
// LOAD OWNER IMAGE WITH AUTHENTICATION
// ==========================================

async function loadOwnerImage(imageUrl, imageElement) {
  // Reuse an image already downloaded.
  const cachedUrl = ownerImageCache.get(imageUrl);

  if (cachedUrl) {
    imageElement.src = cachedUrl;
    return;
  }

  try {
    const response = await ownerApi(imageUrl);
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    ownerImageCache.set(imageUrl, objectUrl);
    imageElement.src = objectUrl;

  } catch (error) {
    console.error("Owner image loading failed:", error);
    imageElement.alt = "Unable to load illustration";
  }
}

$("ownerLoadBtn")?.addEventListener("click", loadOwnerJob);

async function loadOwnerJob() {
  stopOwnerPolling();

  const jobId = $("ownerJobId")?.value.trim();

  if (!jobId) {
    setMessage("ownerStatus", "Enter a storybook order ID.", true);
    return;
  }

  try {
    const job = await ownerApi(
      `/api/owner/storybooks/${encodeURIComponent(jobId)}`
    );

    currentJobId = job.jobId || job.id || job.orderId;

    show($("ownerPanel"), true);
    renderOwnerJob(job);

    if (
  job.stage === "generating_preview" ||
  job.stage === "generating_remaining" ||
  job.frontCoverStatus === "pending" ||
  job.frontCoverStatus === "processing"
) {
  scheduleOwnerPolling();
    }

  } catch (error) {
    setMessage(
      "ownerStatus",
      error.message || "Unable to load order.",
      true
    );
  }
}


async function renderOwnerJob(job) {
  const container = $("ownerPages");
  if (!container) return;

  container.innerHTML = "";

  const jobId = job.jobId || job.id;

  // ==========================================
  // A-Z PAGE PREVIEWS
  // ==========================================

  (job.pages || []).forEach((page, index) => {
    const card = document.createElement("div");
    card.className = "owner-page-card";

    const heading = document.createElement("h3");
    heading.textContent = `${page.letter} - ${page.word}`;
    card.appendChild(heading);

    const status = document.createElement("p");
    status.textContent = `Status: ${page.status}`;
    card.appendChild(status);

    if (page.status === "ready") {

  // ==========================================
  // DIRECT IMAGE PREVIEW
  // ==========================================

  const image = document.createElement("img");

  image.alt = `Page ${page.letter}`;
  image.loading = "lazy";

  // Use secure direct image URL from server.
  const imageUrl = page.imageUrl;

  if (imageUrl) {
  image.src = imageUrl;
} else {
  image.alt = `Page ${page.letter} has been downloaded and cleared.`;

  const clearedMessage = document.createElement("p");
  clearedMessage.textContent =
    "This page's image file has been cleared from the server.";

  card.appendChild(clearedMessage);
  }

  card.appendChild(image);


  // ==========================================
  // DIRECT IMAGE DOWNLOAD
  // ==========================================

  if (imageUrl) {

    const downloadButton =
      document.createElement("a");

    downloadButton.className = "page-download";

    downloadButton.href = imageUrl;

    downloadButton.download =
      `storybook-${page.letter}-${page.word}.png`;

    downloadButton.textContent =
      "↓ Download Illustration";

    card.appendChild(downloadButton);
  }
    }

    if (page.status === "failed") {
      const retryButton = document.createElement("button");

      retryButton.type = "button";
      retryButton.textContent = `Retry ${page.letter}`;

      retryButton.addEventListener("click", () => {
        retryOwnerPage(jobId, index);
      });

      card.appendChild(retryButton);
    }

    container.appendChild(card);
  });

  // ==========================================
// CLEAR COMPLETED BATCH
// ==========================================

if (job.pendingBatch) {
  const batchStart = job.pendingBatch.start;
  const batchEnd = job.pendingBatch.end;

  const batchMessage = document.createElement("p");
  batchMessage.textContent =
    `Batch ready: pages ${batchStart + 1} to ${batchEnd + 1}. ` +
    "Download these illustrations before clearing the batch.";

  container.appendChild(batchMessage);

  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.textContent = "Clear Downloaded Batch";
  clearButton.disabled = Boolean(job.generationBusy);

  clearButton.addEventListener("click", () => {
    clearOwnerBatch(jobId);
  });

  container.appendChild(clearButton);
}

  // ==========================================
  // STATUS
  // ==========================================

  const ready = (job.pages || []).filter(
    page => page.status === "ready"
  ).length;

  const failed = (job.pages || []).filter(
    page => page.status === "failed"
  ).length;

  const stage = job.stage || job.status;

  setText(
    "ownerStatus",
    `${ready} of 26 pages ready. ` +
    `${failed} failed. ` +
    `Front cover: ${job.frontCoverStatus || "pending"}. ` +
    `Current stage: ${stage}.`
  );

  // ==========================================
  // GENERATION BUTTON
  // ==========================================

  const generateButton = $("ownerGenerateBtn");

  if (generateButton) {
  generateButton.textContent = "Generate Next 4 Pages";

  generateButton.disabled =
    Boolean(job.generationBusy) ||
    Boolean(job.generatingRemaining) ||
    Boolean(job.pendingBatch) ||
    ready < 3 ||
    ready === 26;
  }

  // ==========================================
  // FINAL COVERS
  // Show only after all A-Z pages and cover
  // generation are complete.
  // ==========================================

  const coversReady =
    ready === 26 &&
    job.frontCoverStatus === "ready";

  if (coversReady) {
    const coverSection = document.createElement("div");
    coverSection.className = "pages-grid";

    // Front cover.
    const frontCard = document.createElement("div");
    frontCard.className = "owner-page-card";

    const frontHeading = document.createElement("h3");
    frontHeading.textContent = "Front Cover";
    frontCard.appendChild(frontHeading);

    const frontImage = document.createElement("img");
    frontImage.alt = "Personalised front cover";
    frontImage.loading = "lazy";
    frontCard.appendChild(frontImage);

    loadOwnerImage(
      `/api/owner/storybooks/${encodeURIComponent(jobId)}/covers/front`,
      frontImage
    );

    coverSection.appendChild(frontCard);

    // Back cover.
    const backCard = document.createElement("div");
    backCard.className = "owner-page-card";

    const backHeading = document.createElement("h3");
    backHeading.textContent = "Back Cover";
    backCard.appendChild(backHeading);

    const backImage = document.createElement("img");
    backImage.alt = "Back cover";
    backImage.loading = "lazy";
    backCard.appendChild(backImage);

    loadOwnerImage(
      `/api/owner/storybooks/${encodeURIComponent(jobId)}/covers/back`,
      backImage
    );

    coverSection.appendChild(backCard);

    container.appendChild(coverSection);
  }

  // ==========================================
  // COMPLETE BOOK DOWNLOADS
  // ==========================================

  const allPagesReady =
  (job.pages || []).length === 26 &&
  (job.pages || []).every(
    page => page.status === "ready"
  );

const allPageImagesAvailable =
  (job.pages || []).length === 26 &&
  (job.pages || []).every(
    page => page.status === "ready" && Boolean(page.imageUrl)
  );

show(
  $("ownerDownloads"),
  allPagesReady &&
  coversReady &&
  allPageImagesAvailable
);

} // End of renderOwnerJob()

// ==========================================
// GENERATE D-Z
// ==========================================

// ==========================================
// GENERATE NEXT 4 PAGES
// ==========================================

$("ownerGenerateBtn")?.addEventListener(
  "click",
  generateRemainingPages
);

async function generateRemainingPages() {
  const jobId = $("ownerJobId")?.value.trim();

  if (!jobId) {
    setMessage("ownerStatus", "Load an order first.", true);
    return;
  }

  const button = $("ownerGenerateBtn");

  if (button) {
    button.disabled = true;
    button.textContent = "Generating 4 Pages...";
  }

  try {
    const result = await ownerApi(
      `/api/owner/storybooks/${encodeURIComponent(jobId)}/generate-remaining`,
      { method: "POST" }
    );

    setMessage(
      "ownerStatus",
      result.message || "Generating the next batch..."
    );

    scheduleOwnerPolling();

  } catch (error) {
    setMessage(
      "ownerStatus",
      error.message || "Unable to generate the next batch.",
      true
    );

    if (button) {
      button.disabled = false;
      button.textContent = "Generate Next 4 Pages";
    }
  }
}

// ==========================================
// CLEAR DOWNLOADED BATCH
// ==========================================

async function clearOwnerBatch(jobId) {
  const confirmed = window.confirm(
    "Have you downloaded all illustrations in this batch? " +
    "The server will clear these image files so the next batch can be generated."
  );

  if (!confirmed) return;

  try {
    setMessage("ownerStatus", "Clearing completed batch...");

    await ownerApi(
      `/api/owner/storybooks/${encodeURIComponent(jobId)}/clear-batch`,
      { method: "POST" }
    );

    setMessage(
      "ownerStatus",
      "Batch cleared successfully. You can generate the next 4 pages."
    );

    await loadOwnerJob();

  } catch (error) {
    setMessage(
      "ownerStatus",
      error.message || "Unable to clear the batch.",
      true
    );
  }
}

// ==========================================
// RETRY OWNER PAGE
// ==========================================

async function retryOwnerPage(jobId, index) {
  try {
    await ownerApi(
      `/api/owner/storybooks/${encodeURIComponent(jobId)}/pages/${index}/retry`,
      { method: "POST" }
    );

    setMessage("ownerStatus", "Retry started.");
    scheduleOwnerPolling();

  } catch (error) {
    setMessage(
      "ownerStatus",
      error.message || "Retry failed.",
      true
    );
  }
}

// ==========================================
// OWNER STATUS POLLING
// ==========================================


function scheduleOwnerPolling() {
  stopOwnerPolling();

  async function poll() {
    const jobId = $("ownerJobId")?.value.trim();

    if (!jobId || !ownerToken) return;

    try {
      const job = await ownerApi(
        `/api/owner/storybooks/${encodeURIComponent(jobId)}`
      );

      renderOwnerJob(job);

      const pagesProcessing =
  Boolean(job.generationBusy) ||
  Boolean(job.generatingRemaining) ||
  job.stage === "generating_preview" ||
  job.stage === "generating_remaining";

      const coverProcessing =
        job.frontCoverStatus === "pending" ||
        job.frontCoverStatus === "processing";

      if (pagesProcessing || coverProcessing) {
        ownerPollTimer = setTimeout(poll, 4000);
      }

    } catch (error) {
      stopOwnerPolling();

      setMessage(
        "ownerStatus",
        error.message || "Owner status check failed.",
        true
      );
    }
  }

  ownerPollTimer = setTimeout(poll, 3000);
}


// ==========================================
// OWNER DOWNLOADS
// ==========================================

async function downloadOwnerFile(type) {
  const jobId = $("ownerJobId")?.value.trim();

  if (!jobId) {
    setMessage("ownerStatus", "Load an order first.", true);
    return;
  }

  try {
    const response = await ownerApi(
      `/api/owner/storybooks/${encodeURIComponent(jobId)}/download.${type}`
    );

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `storybook-${jobId}.${type}`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

    setMessage(
      "ownerStatus",
      `${type.toUpperCase()} download started.`
    );

  } catch (error) {
    setMessage(
      "ownerStatus",
      error.message || "Download failed.",
      true
    );
  }
}

$("ownerZipBtn")?.addEventListener("click", () => {
  downloadOwnerFile("zip");
});

$("ownerPdfBtn")?.addEventListener("click", () => {
  downloadOwnerFile("pdf");
});

// ==========================================
// OWNER LOGOUT
// ==========================================

$("ownerLogoutBtn")?.addEventListener("click", () => {
  stopOwnerPolling();

  ownerToken = "";
  currentJobId = null;

  if ($("ownerPassword")) $("ownerPassword").value = "";
  if ($("ownerJobId")) $("ownerJobId").value = "";

  show($("ownerPanel"), false);

  setMessage("ownerLoginMessage", "You have logged out.");
  setMessage("ownerStatus", "");
});

show($("ownerPanel"), false);

// ==========================================
// INDEPENDENT OWNER CUSTOM LETTER GENERATOR
// ==========================================

let ownerCustomJobId = null;
let ownerCustomPollTimer = null;
let ownerCustomPages = [];
let ownerCustomCoverState = {};


// Create A-Z checkboxes.
const customLetterContainer = $("ownerCustomLetters");

if (customLetterContainer) {
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").forEach(letter => {
    const label = document.createElement("label");

    label.style.cssText =
      "display:flex;align-items:center;justify-content:center;" +
      "gap:4px;margin:0;padding:9px 3px;" +
      "border:1px solid #ded8e9;border-radius:9px;" +
      "background:#fcfaff;";

    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.value = letter;
    checkbox.name = "customLetter";

    label.appendChild(checkbox);
    label.appendChild(document.createTextNode(letter));

    customLetterContainer.appendChild(label);
  });
}


// Stop custom job polling.
function stopOwnerCustomPolling() {
  if (ownerCustomPollTimer) {
    clearTimeout(ownerCustomPollTimer);
  }

  ownerCustomPollTimer = null;
}


// Render generated custom illustrations.
function renderOwnerCustomPages(pages) {
  const container = $("ownerCustomResults");

  if (!container) return;

  container.innerHTML = "";

  let hasDownloadableImages = false;

  pages.forEach(page => {
    const card = document.createElement("div");
    card.className = "owner-page-card";

    const heading = document.createElement("h3");
    heading.textContent = `${page.letter} - ${page.word}`;
    card.appendChild(heading);

    const status = document.createElement("p");
    status.textContent = `Status: ${page.status}`;
    card.appendChild(status);

    if (page.status === "ready" && page.imageAvailable) {
      hasDownloadableImages = true;

      const image = document.createElement("img");
      image.alt = `Custom ${page.letter} illustration`;
      image.loading = "lazy";

      card.appendChild(image);

      const imageUrl =
        `/api/owner/custom-letters/${encodeURIComponent(ownerCustomJobId)}` +
        `/pages/${page.index}`;

      // Load the authenticated image as a blob.
      ownerApi(imageUrl)
        .then(response => response.blob())
        .then(blob => {
          image.src = URL.createObjectURL(blob);
        })
        .catch(error => {
          image.alt = error.message || "Image loading failed.";
        });

      const downloadButton = document.createElement("button");

      downloadButton.type = "button";
      downloadButton.textContent = "Download Illustration";

      downloadButton.addEventListener("click", async () => {
        try {
          downloadButton.disabled = true;
          downloadButton.textContent = "Preparing download...";

          const response = await ownerApi(imageUrl);
          const blob = await response.blob();
          const objectUrl = URL.createObjectURL(blob);

          const link = document.createElement("a");
          link.href = objectUrl;
          link.download =
            `custom-${page.letter}-${page.word}.png`;

          document.body.appendChild(link);
          link.click();
          link.remove();

          setTimeout(() => URL.revokeObjectURL(objectUrl), 3000);

          downloadButton.textContent = "Download Again";

        } catch (error) {
          setMessage(
            "ownerCustomStatus",
            error.message || "Download failed.",
            true
          );

          downloadButton.textContent = "Download Illustration";

        } finally {
          downloadButton.disabled = false;
        }
      });

      card.appendChild(downloadButton);

    } else if (page.status === "failed") {
      const error = document.createElement("p");
      error.className = "error-text";
      error.textContent = page.error || "Generation failed.";
      card.appendChild(error);

    } else if (page.imageAvailable === false && page.status === "ready") {
      const cleared = document.createElement("p");
      cleared.textContent = "Image buffer cleared.";
      card.appendChild(cleared);
    }

    container.appendChild(card);
  });

  show(
    $("ownerCustomClearBtn"),
    hasDownloadableImages
  );
}
// ==========================================
// CUSTOM OWNER COVER PREVIEW AND DOWNLOAD
// ==========================================

async function renderOwnerCustomCovers(job) {
  const container = $("ownerCustomCoverResults");

  if (!container) return;

  container.innerHTML = "";

  ownerCustomCoverState = {
    frontCoverStatus: job.frontCoverStatus,
    frontCoverAvailable: job.frontCoverAvailable,
    frontCoverError: job.frontCoverError,

    backCoverStatus: job.backCoverStatus,
    backCoverAvailable: job.backCoverAvailable,
    backCoverError: job.backCoverError,

    coversGenerating: job.coversGenerating
  };

  const covers = [
    {
      type: "front",
      title: "Front Cover",
      status: job.frontCoverStatus,
      available: job.frontCoverAvailable,
      error: job.frontCoverError
    },
    {
      type: "back",
      title: "Back Cover",
      status: job.backCoverStatus,
      available: job.backCoverAvailable,
      error: job.backCoverError
    }
  ];

  for (const cover of covers) {
    if (
      cover.status === "not_requested" ||
      !cover.status
    ) {
      continue;
    }

    const card = document.createElement("article");
    card.className = "owner-page-card";

    const heading = document.createElement("h3");
    heading.textContent = cover.title;
    card.appendChild(heading);

    const status = document.createElement("p");
    status.textContent = `Status: ${cover.status}`;
    card.appendChild(status);

    if (cover.available && cover.status === "ready") {
      const image = document.createElement("img");

      image.alt = cover.title;
      image.loading = "lazy";
      image.style.width = "100%";
      image.style.height = "auto";

      card.appendChild(image);

      const url =
        `/api/owner/custom-letters/${encodeURIComponent(ownerCustomJobId)}` +
        `/covers/${cover.type}`;

      try {
        const response = await ownerApi(url);
        const blob = await response.blob();

        image.src = URL.createObjectURL(blob);

      } catch (error) {
        image.alt = "Unable to load cover preview.";

        const errorText = document.createElement("p");
        errorText.textContent = error.message;
        card.appendChild(errorText);
      }

      const download = document.createElement("button");
      download.type = "button";
      download.textContent = "Download Cover";

      download.addEventListener("click", async () => {
        try {
          download.disabled = true;
          download.textContent = "Preparing download...";

          const response = await ownerApi(url);
          const blob = await response.blob();
          const objectUrl = URL.createObjectURL(blob);

          const link = document.createElement("a");
          link.href = objectUrl;
          link.download = `custom-${cover.type}-cover.png`;

          document.body.appendChild(link);
          link.click();
          link.remove();

          setTimeout(() => URL.revokeObjectURL(objectUrl), 3000);

          download.textContent = "Download Again";

        } catch (error) {
          setMessage(
            "ownerCustomCoverStatus",
            error.message || "Cover download failed.",
            true
          );

          download.textContent = "Download Cover";

        } finally {
          download.disabled = false;
        }
      });

      card.appendChild(download);

    } else if (cover.status === "failed") {
      const error = document.createElement("p");
      error.className = "error-text";
      error.textContent = cover.error || "Cover generation failed.";
      card.appendChild(error);

    } else if (cover.status === "cleared") {
      const cleared = document.createElement("p");
      cleared.textContent = "Cover image buffer cleared.";
      card.appendChild(cleared);

    } else {
      const pending = document.createElement("p");
      pending.textContent = "Generating cover...";
      card.appendChild(pending);
    }

    container.appendChild(card);
  }

  const hasCoverBuffers =
    Boolean(job.frontCoverAvailable) ||
    Boolean(job.backCoverAvailable);

  const hasPageBuffers = ownerCustomPages.some(
    page => page.status === "ready" && page.imageAvailable
  );

  show(
    $("ownerCustomClearBtn"),
    hasCoverBuffers || hasPageBuffers
  );
}

// Fetch custom generation status.
async function pollOwnerCustomJob() {
  if (!ownerCustomJobId || !ownerToken) return;

  try {
    const job = await ownerApi(
      `/api/owner/custom-letters/${encodeURIComponent(ownerCustomJobId)}`
    );

    ownerCustomPages = job.pages || [];

renderOwnerCustomPages(ownerCustomPages);
await renderOwnerCustomCovers(job);

    if (job.generationBusy || job.coversGenerating) {
      setMessage(
  "ownerCustomStatus",
  job.coversGenerating
    ? "Generating your selected covers..."
    : "Generating your selected alphabet illustrations..."
);

      ownerCustomPollTimer =
        setTimeout(pollOwnerCustomJob, 3000);

      return;
    }

    stopOwnerCustomPolling();

    const ready = ownerCustomPages.filter(
      page => page.status === "ready" && page.imageAvailable
    ).length;

    const failed = ownerCustomPages.filter(
      page => page.status === "failed"
    ).length;

    setMessage(
      "ownerCustomStatus",
      `Generation finished. ${ready} illustrations ready, ${failed} failed.`
    );

    const button = $("ownerCustomGenerateBtn");

    if (button) {
      button.disabled = false;
      button.textContent = "Generate Selected Illustrations";
    }

  } catch (error) {
    stopOwnerCustomPolling();

    setMessage(
      "ownerCustomStatus",
      error.message || "Unable to check custom generation status.",
      true
    );

    const button = $("ownerCustomGenerateBtn");

    if (button) button.disabled = false;
  }
}


// Start independent custom generation.
$("ownerCustomForm")?.addEventListener(
  "submit",
  async event => {
    event.preventDefault();

    stopOwnerCustomPolling();

    const name = $("ownerCustomName")?.value.trim();
    const photo = $("ownerCustomPhoto")?.files?.[0];

    const selectedLetters = Array.from(
      document.querySelectorAll(
        'input[name="customLetter"]:checked'
      )
    ).map(input => input.value);

    if (!name) {
      setMessage(
        "ownerCustomStatus",
        "Enter the character name.",
        true
      );
      return;
    }

    if (!photo) {
      setMessage(
        "ownerCustomStatus",
        "Upload a reference photo.",
        true
      );
      return;
    }

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(photo.type)
    ) {
      setMessage(
        "ownerCustomStatus",
        "Upload a JPG, PNG or WebP photo.",
        true
      );
      return;
    }

    if (photo.size > 12 * 1024 * 1024) {
      setMessage(
        "ownerCustomStatus",
        "Photo size must be below 12 MB.",
        true
      );
      return;
    }

    if (selectedLetters.length === 0) {
      setMessage(
        "ownerCustomStatus",
        "Select at least one alphabet letter.",
        true
      );
      return;
    }

    const formData = new FormData();

    formData.append("photo", photo);
    formData.append("characterName", name);
    formData.append("letters", JSON.stringify(selectedLetters));

    const button = $("ownerCustomGenerateBtn");

    if (button) {
      button.disabled = true;
      button.textContent = "Starting generation...";
    }

    ownerCustomJobId = null;
    ownerCustomPages = [];

    if ($("ownerCustomResults")) {
      $("ownerCustomResults").innerHTML = "";
    }

    show($("ownerCustomClearBtn"), false);

    try {
      const result = await ownerApi(
        "/api/owner/custom-letters",
        {
          method: "POST",
          body: formData
        }
      );

      ownerCustomJobId = result.jobId;

      setMessage(
        "ownerCustomStatus",
        result.message || "Custom generation started."
      );

      ownerCustomPollTimer =
        setTimeout(pollOwnerCustomJob, 2000);

    } catch (error) {
      setMessage(
        "ownerCustomStatus",
        error.message || "Unable to start custom generation.",
        true
      );

      if (button) {
        button.disabled = false;
        button.textContent = "Generate Selected Illustrations";
      }
    }
  }
);


// Clear downloaded custom image buffers.
// Clear downloaded custom image and cover buffers.
$("ownerCustomClearBtn")?.addEventListener(
  "click",
  async () => {
    if (!ownerCustomJobId) return;

    // Collect available alphabet illustrations.
    const indexes = ownerCustomPages
      .filter(page =>
        page.status === "ready" && page.imageAvailable
      )
      .map(page => page.index);

    // Collect available covers.
    const covers = [];

    if (ownerCustomCoverState.frontAvailable) {
      covers.push("front");
    }

    if (ownerCustomCoverState.backAvailable) {
      covers.push("back");
    }

    if (indexes.length === 0 && covers.length === 0) {
      setMessage(
        "ownerCustomStatus",
        "There are no image buffers to clear.",
        true
      );
      return;
    }

    const confirmed = window.confirm(
      "Have you downloaded all required illustrations and covers? " +
      "The server will permanently clear these image buffers."
    );

    if (!confirmed) return;

    const button = $("ownerCustomClearBtn");

    if (button) button.disabled = true;

    try {
      const result = await ownerApi(
        `/api/owner/custom-letters/${encodeURIComponent(ownerCustomJobId)}/clear`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            indexes: indexes,
            covers: covers
          })
        }
      );

      setMessage(
        "ownerCustomStatus",
        result.message || "Image buffers cleared."
      );

      await pollOwnerCustomJob();

    } catch (error) {
      setMessage(
        "ownerCustomStatus",
        error.message || "Unable to clear image buffers.",
        true
      );

    } finally {
      if (button) button.disabled = false;
    }
  }
);
// ==========================================
// START CUSTOM OWNER COVER GENERATION
// ==========================================

async function generateOwnerCustomCovers(coverTypes) {
  if (!ownerToken) {
    setMessage(
      "ownerCustomCoverStatus",
      "Please log in to the owner dashboard first.",
      true
    );
    return;
  }

  const name = $("ownerCustomName")?.value.trim();
  const photo = $("ownerCustomPhoto")?.files?.[0];

  if (!ownerCustomJobId) {
    setMessage(
      "ownerCustomCoverStatus",
      "Generate at least one custom alphabet job first.",
      true
    );
    return;
  }

  if (!name || !photo) {
    setMessage(
      "ownerCustomCoverStatus",
      "Enter the character name and upload the reference photo.",
      true
    );
    return;
  }

  if (
    !["image/jpeg", "image/png", "image/webp"].includes(photo.type)
  ) {
    setMessage(
      "ownerCustomCoverStatus",
      "Upload a JPG, PNG or WebP photo.",
      true
    );
    return;
  }

  if (photo.size > 12 * 1024 * 1024) {
    setMessage(
      "ownerCustomCoverStatus",
      "Photo size must be below 12 MB.",
      true
    );
    return;
  }

  stopOwnerCustomPolling();

  const buttons = [
    $("ownerCustomFrontCoverBtn"),
    $("ownerCustomBackCoverBtn"),
    $("ownerCustomBothCoversBtn")
  ];

  buttons.forEach(button => {
    if (button) button.disabled = true;
  });

  const formData = new FormData();

  formData.append("photo", photo);
  formData.append("coverTypes", JSON.stringify(coverTypes));

  try {
    const result = await ownerApi(
      `/api/owner/custom-letters/${encodeURIComponent(ownerCustomJobId)}/covers`,
      {
        method: "POST",
        body: formData
      }
    );

    setMessage(
      "ownerCustomCoverStatus",
      result.message || "Cover generation started."
    );

    ownerCustomPollTimer =
      setTimeout(pollOwnerCustomJob, 1500);

  } catch (error) {
    setMessage(
      "ownerCustomCoverStatus",
      error.message || "Unable to start cover generation.",
      true
    );

  } finally {
    buttons.forEach(button => {
      if (button) button.disabled = false;
    });
  }
}


$("ownerCustomFrontCoverBtn")?.addEventListener(
  "click",
  () => generateOwnerCustomCovers(["front"])
);

$("ownerCustomBackCoverBtn")?.addEventListener(
  "click",
  () => generateOwnerCustomCovers(["back"])
);

$("ownerCustomBothCoversBtn")?.addEventListener(
  "click",
  () => generateOwnerCustomCovers(["front", "back"])
);


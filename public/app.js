
const $ = (id) => document.getElementById(id);

const form = $("storybookForm");
const photoInput = $("photo");
const nameInput = $("characterName");

let currentJobId = null;
let ownerToken = "";
let customerPollTimer = null;
let ownerPollTimer = null;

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

// PHOTO UPLOAD PREVIEW

function displaySelectedPhoto(file) {
  if (!file) return;

  const preview = $("photoPreview");
  const placeholder = $("uploadPlaceholder");
  const previewContainer = $("photoPreviewContainer");

  if (preview) {
    if (preview.dataset.objectUrl) {
      URL.revokeObjectURL(preview.dataset.objectUrl);
    }

    const objectUrl = URL.createObjectURL(file);
    preview.src = objectUrl;
    preview.dataset.objectUrl = objectUrl;
  }

  if ($("photoFileName")) {
    $("photoFileName").textContent = file.name;
  }

  show(placeholder, false);
  show(previewContainer, true);
}

if (photoInput) {
  photoInput.addEventListener("change", () => {
    const file = photoInput.files?.[0];
    if (file) displaySelectedPhoto(file);
  });
}

$("choosePhotoBtn")?.addEventListener("click", () => {
  photoInput?.click();
});

$("changePhotoBtn")?.addEventListener("click", () => {
  photoInput?.click();
});

// CUSTOMER STORYBOOK GENERATION

form?.addEventListener("submit", async (event) => {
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
    setText("errorText", "Please enter a character name.");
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

  const generateButton = $("generateBtn");
  if (generateButton) {
    generateButton.disabled = true;
    generateButton.textContent = "Generating previews...";
  }

  show($("errorMessage"), false);
  show($("resultsSection"), false);
  show($("restartArea"), false);
  show($("progressSection"), true);

  setText("progressMessage", "Uploading your photo...");
  setText("progressCount", "0 / 3");
  setText("progressPercent", "0%");
  setText("progressFill", "");
  if ($("progressFill")) $("progressFill").style.width = "0%";

  try {
    const result = await api("/api/storybooks", {
      method: "POST",
      body: formData
    });

    currentJobId = result.jobId;
    await pollCustomerJob();
  } catch (error) {
    show($("progressSection"), false);
    show($("errorMessage"), true);
    setText("errorText", error.message || "Unable to create your storybook.");
    if (generateButton) {
      generateButton.disabled = false;
      generateButton.textContent = "Generate Storybook";
    }
  }
});

async function pollCustomerJob() {
  if (!currentJobId) return;

  try {
    const job = await api(`/api/storybooks/${encodeURIComponent(currentJobId)}`);
    renderCustomerProgress(job);

    if (job.stage === "preview_ready" || job.stage === "awaiting_owner") {
      stopCustomerPolling();
      show($("progressSection"), false);
      show($("resultsSection"), true);
      show($("restartArea"), true);
      renderCustomerPages(job);
      setText("resultsMessage", "Your A, B and C previews are ready!");
      return;
    }

    if (job.stage === "preview_failed") {
      stopCustomerPolling();
      show($("progressSection"), false);
      show($("errorMessage"), true);
      setText("errorText", "Some previews could not be generated. Please contact us on WhatsApp.");
      show($("restartArea"), true);
      return;
    }

    customerPollTimer = setTimeout(pollCustomerJob, 3000);
  } catch (error) {
    stopCustomerPolling();
    show($("progressSection"), false);
    show($("errorMessage"), true);
    setText("errorText", error.message || "Unable to check generation status.");
  }
}

function renderCustomerProgress(job) {
  const pages = job.pages || [];
  const previewPages = pages.slice(0, 3);

  const ready = previewPages.filter(page => page.status === "ready").length;
  const total = 3;
  const percent = Math.round((ready / total) * 100);

  setText("progressCount", `${ready} / ${total}`);
  setText("progressPercent", `${percent}%`);

  if ($("progressFill")) {
    $("progressFill").style.width = `${percent}%`;
  }

  const generating = previewPages.some(page => page.status === "generating");
  setText(
    "progressMessage",
    ready === 3
      ? "Your previews are ready!"
      : generating
        ? "Creating your storybook pages..."
        : "Preparing your storybook..."
  );
}

function renderCustomerPages(job) {
  const grid = $("pagesGrid");
  if (!grid) return;

  grid.innerHTML = "";

  (job.pages || []).slice(0, 3).forEach((page, index) => {
    const card = document.createElement("div");
    card.className = "page-card";

    const heading = document.createElement("h3");
    heading.textContent = `${page.letter || String.fromCharCode(65 + index)} - ${page.word || ""}`;
    card.appendChild(heading);

    if (page.status === "ready") {
      const image = document.createElement("img");
      image.src = `/api/storybooks/${encodeURIComponent(currentJobId)}/pages/${index}`;
      image.alt = `Storybook page ${page.letter}`;
      image.loading = "lazy";
      card.appendChild(image);
    } else {
      const message = document.createElement("p");
      message.textContent = "Preview unavailable";
      card.appendChild(message);
    }

    grid.appendChild(card);
  });

  const orderButton = $("orderWhatsAppBtn");
  if (orderButton) {
    orderButton.onclick = () => {
      const characterName = nameInput?.value.trim() || "My Storybook";
      const message = `Hello! I would like to order the complete A-Z photo storybook.\nCharacter name: ${characterName}\nOrder ID: ${currentJobId}`;
      const url = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
      window.open(url, "_blank", "noopener,noreferrer");
    };
  }
}

// CREATE ANOTHER STORYBOOK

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
  show($("restartArea"), false);
  show($("errorMessage"), false);

  if ($("generateBtn")) {
    $("generateBtn").disabled = false;
    $("generateBtn").textContent = "Generate Storybook";
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
});

// OWNER LOGIN

$("ownerLoginForm")?.addEventListener("submit", async (event) => {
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
    setMessage("ownerLoginMessage", error.message || "Invalid owner token.", true);
    show($("ownerPanel"), false);
  }
});

// OWNER API

async function ownerApi(url, options = {}) {
  return api(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${ownerToken}`
    }
  });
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

    currentJobId = job.jobId;
    show($("ownerPanel"), true);
    renderOwnerJob(job);
    setMessage("ownerStatus", "Order loaded successfully.");

    if (job.stage === "generating_preview" || job.stage === "generating_remaining") {
      scheduleOwnerPolling();
    }
  } catch (error) {
    setMessage("ownerStatus", error.message || "Unable to load order.", true);
  }
}

function renderOwnerJob(job) {
  const pagesContainer = $("ownerPages");
  if (!pagesContainer) return;

  pagesContainer.innerHTML = "";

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
      const image = document.createElement("img");
      image.src = `/api/owner/storybooks/${encodeURIComponent(job.jobId)}/pages/${index}`;
      image.alt = `Page ${page.letter}`;
      image.loading = "lazy";
      card.appendChild(image);
    }

    if (page.status === "failed") {
      const retryButton = document.createElement("button");
      retryButton.type = "button";
      retryButton.textContent = `Retry ${page.letter}`;
      retryButton.addEventListener("click", () => retryOwnerPage(job.jobId, index));
      card.appendChild(retryButton);
    }

    pagesContainer.appendChild(card);
  });

  const readyCount = (job.pages || []).filter(page => page.status === "ready").length;
  setText("ownerStatus", `${readyCount} of 26 pages ready. Current stage: ${job.stage}`);

  const generateButton = $("ownerGenerateBtn");
  if (generateButton) {
    generateButton.disabled = !["preview_ready", "preview_failed"].includes(job.stage);
  }

  show($("ownerDownloads"), readyCount === 26);
}

$("ownerGenerateBtn")?.addEventListener("click", generateRemainingPages);

async function generateRemainingPages() {
  const jobId = $("ownerJobId")?.value.trim();

  if (!jobId) {
    setMessage("ownerStatus", "Load an order first.", true);
    return;
  }

  const button = $("ownerGenerateBtn");
  if (button) button.disabled = true;

  try {
    await ownerApi(
      `/api/owner/storybooks/${encodeURIComponent(jobId)}/generate-remaining`,
      { method: "POST" }
    );

    setMessage("ownerStatus", "Generating remaining pages D-Z...");
    scheduleOwnerPolling();
  } catch (error) {
    setMessage("ownerStatus", error.message || "Unable to generate remaining pages.", true);
    if (button) button.disabled = false;
  }
}

async function retryOwnerPage(jobId, index) {
  try {
    await ownerApi(
      `/api/owner/storybooks/${encodeURIComponent(jobId)}/pages/${index}/retry`,
      { method: "POST" }
    );

    setMessage("ownerStatus", "Retry started.");
    scheduleOwnerPolling();
  } catch (error) {
    setMessage("ownerStatus", error.message || "Retry failed.", true);
  }
}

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

      if (["generating_preview", "generating_remaining"].includes(job.stage)) {
        ownerPollTimer = setTimeout(poll, 4000);
      }
    } catch (error) {
      stopOwnerPolling();
      setMessage("ownerStatus", error.message || "Owner status check failed.", true);
    }
  }

  ownerPollTimer = setTimeout(poll, 3000);
}

// OWNER DOWNLOADS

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

    URL.revokeObjectURL(objectUrl);
    setMessage("ownerStatus", `${type.toUpperCase()} download started.`);
  } catch (error) {
    setMessage("ownerStatus", error.message || "Download failed.", true);
  }
}

$("ownerZipBtn")?.addEventListener("click", () => downloadOwnerFile("zip"));
$("ownerPdfBtn")?.addEventListener("click", () => downloadOwnerFile("pdf"));

// OWNER LOGOUT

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

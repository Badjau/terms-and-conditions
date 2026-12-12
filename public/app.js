const TERMS_FILE = "terms.txt";
const QUESTIONS_FILE = "questions.json";
const TERMS_VERSION = "2026-07-13-tattoo-consent";
let sending = false;
const form = document.querySelector("#acceptance-form");
const questionsElement = document.querySelector("#questions");
const acceptButton = document.querySelector("#accept-button");
const statusElement = document.querySelector("#status");

let formDefinition = null;
let termsMarkdown = null;
const signaturePads = new Map();

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function inlineMarkdown(value) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

function renderMarkdown(markdown) {
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  const output = [];
  let listType = null;

  function closeList() {
    if (listType) output.push(`</${listType}>`);
    listType = null;
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const unordered = line.match(/^[-*]\s+(.+)$/);
    const ordered = line.match(/^\d+\.\s+(.+)$/);

    if (heading) {
      closeList();
      const level = heading[1].length;
      output.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
    } else if (unordered || ordered) {
      const nextListType = unordered ? "ul" : "ol";
      if (listType !== nextListType) {
        closeList();
        listType = nextListType;
        output.push(`<${listType}>`);
      }
      output.push(`<li>${inlineMarkdown((unordered || ordered)[1])}</li>`);
    } else if (line.startsWith("> ")) {
      closeList();
      output.push(`<blockquote>${inlineMarkdown(line.slice(2))}</blockquote>`);
    } else if (line) {
      closeList();
      output.push(`<p>${inlineMarkdown(line)}</p>`);
    } else {
      closeList();
    }
  }

  closeList();
  return output.join("\n");
}

function assertQuestion(question) {
  if (!question || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(question.id || "")) {
    throw new Error("Every question needs a unique, safe id.");
  }

  if (!question.label || !["text", "singleChoice", "checkbox", "signature"].includes(question.type)) {
    throw new Error(`Question ${question.id} has an invalid label or type.`);
  }

  if (question.type === "singleChoice" && (!Array.isArray(question.options) || question.options.length < 2)) {
    throw new Error(`Question ${question.id} needs at least two options.`);
  }
}

// Decode locally. Only the fitted canvas is included in the consent record.
async function readSignature(file) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    throw new Error("Choose a PNG, JPG or WebP image.");
  }
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose an image under 10 MB.");

  const image = await createImageBitmap(file);
  const sheet = document.createElement("canvas");
  const ctx = sheet.getContext("2d");
  try {
    const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
    sheet.width = Math.max(1, Math.round(image.width * scale));
    sheet.height = Math.max(1, Math.round(image.height * scale));
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, sheet.width, sheet.height);
    ctx.drawImage(image, 0, 0, sheet.width, sheet.height);
  } finally {
    image.close();
  }

  // Fade light paper and measure the dark strokes before trimming the margins.
  const { width, height } = sheet;
  const pixels = ctx.getImageData(0, 0, width, height);
  const rgba = pixels.data;
  let left = width, top = height, right = -1, bottom = -1, count = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const light = (rgba[i] * 3 + rgba[i + 1] * 6 + rgba[i + 2]) / 10;
    rgba[i + 3] = (225 - light) * 3;
    if (light > 165) continue;
    const x = (i / 4) % width;
    const y = Math.floor(i / 4 / width);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
    count++;
  }
  if (count < 12 || right - left < 3 || bottom - top < 2) {
    throw new Error("No clear signature found. Try darker ink on a light background.");
  }
  ctx.putImageData(pixels, 0, 0);
  return { sheet, left, top, w: right - left + 1, h: bottom - top + 1 };
}

function createSignatureQuestion(question) {
  const group = document.createElement("fieldset");
  const legend = document.createElement("legend");
  const canvas = document.createElement("canvas");
  const controls = document.createElement("div");
  const help = document.createElement("p");
  const clearButton = document.createElement("button");
  const context = canvas.getContext("2d");
  let drawing = false;
  let hasInk = false;

  group.className = "question question-signature";
  legend.textContent = question.label;
  canvas.className = "signature-pad";
  canvas.width = 1200;
  canvas.height = 360;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `${question.label} drawing area`);
  help.className = "field-help";
  clearButton.className = "clear-signature";
  clearButton.type = "button";
  clearButton.textContent = "Clear signature";
  controls.className = "signature-controls";
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = "image/png,image/jpeg,image/webp";
  picker.hidden = true;
  const importButton = document.createElement("button");
  importButton.type = "button";
  importButton.className = "import-signature";
  importButton.textContent = "Import signature";
  const notice = document.createElement("p");
  notice.className = "signature-message";
  notice.setAttribute("role", "status");
  help.textContent = "Draw above or import dark ink on a light or transparent background. PNG, JPG or WebP up to 10 MB.";
  controls.append(importButton, clearButton);
  importButton.addEventListener("click", () => picker.click());
  picker.addEventListener("change", async () => {
    const file = picker.files[0];
    if (!file) return;
    picker.value = "";
    importButton.disabled = clearButton.disabled = true;
    notice.textContent = "Reading image...";
    updateButtonState();
    try {
      const { sheet, left, top, w, h } = await readSignature(file);
      const scale = Math.min((canvas.width - 80) / w, (canvas.height - 60) / h);
      const fitted = document.createElement("canvas");
      fitted.width = canvas.width;
      fitted.height = canvas.height;
      const ctx = fitted.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, fitted.width, fitted.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(sheet, left, top, w, h, (canvas.width - w * scale) / 2,
        (canvas.height - h * scale) / 2, w * scale, h * scale);
      if (fitted.toDataURL("image/jpeg", 0.9).length > 190000) {
        throw new Error("Try a closer crop with a plain background.");
      }
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(sheet, left, top, w, h, (canvas.width - w * scale) / 2,
        (canvas.height - h * scale) / 2, w * scale, h * scale);
      hasInk = true;
      notice.textContent = "Signature imported. Check it above before submitting.";
    } catch (error) {
      notice.textContent = error.constructor === Error ? error.message : "Could not read that image. Try another file.";
    } finally {
      importButton.disabled = clearButton.disabled = false;
      updateButtonState();
    }
  });

  if (!context) throw new Error("This browser does not support the signature pad.");

  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = 5;
  context.strokeStyle = "#35251c";

  function pointFromEvent(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * (canvas.width / bounds.width),
      y: (event.clientY - bounds.top) * (canvas.height / bounds.height)
    };
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (importButton.disabled) return;
    notice.textContent = "";
    drawing = true;
    hasInk = true;
    canvas.setPointerCapture(event.pointerId);
    const point = pointFromEvent(event);
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineTo(point.x + 0.1, point.y + 0.1);
    context.stroke();
    updateButtonState();
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!drawing) return;
    const point = pointFromEvent(event);
    context.lineTo(point.x, point.y);
    context.stroke();
  });

  function stopDrawing(event) {
    if (!drawing) return;
    drawing = false;
    context.closePath();
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  }

  canvas.addEventListener("pointerup", stopDrawing);
  canvas.addEventListener("pointercancel", stopDrawing);

  clearButton.addEventListener("click", () => {
    notice.textContent = "";
    context.clearRect(0, 0, canvas.width, canvas.height);
    hasInk = false;
    updateButtonState();
  });

  signaturePads.set(question.id, {
    canvas,
    clear() {
      notice.textContent = "";
      context.clearRect(0, 0, canvas.width, canvas.height);
      hasInk = false;
    },
    hasInk: () => hasInk && !importButton.disabled,
    toDataUrl() {
      const copy = document.createElement("canvas");
      copy.width = canvas.width;
      copy.height = canvas.height;
      const ctx = copy.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, copy.width, copy.height);
      ctx.drawImage(canvas, 0, 0);
      return copy.toDataURL("image/jpeg", 0.9);
    }
  });

  group.append(legend, canvas, controls, help, notice, picker);
  return group;
}

function createTextQuestion(question) {
  const group = document.createElement("div");
  const label = document.createElement("label");
  const input = document.createElement("input");

  group.className = "question question-text";
  label.htmlFor = question.id;
  label.textContent = question.label;
  input.id = question.id;
  input.name = question.id;
  input.type = ["text", "email", "number", "date"].includes(question.inputType) ? question.inputType : "text";
  input.required = Boolean(question.required);
  input.placeholder = question.placeholder || "";
  if (question.autocomplete) input.autocomplete = question.autocomplete;
  if (question.maxLength) input.maxLength = question.maxLength;
  if (question.min !== undefined) input.min = resolveInputDateValue(question.min);
  if (question.max !== undefined) input.max = resolveInputDateValue(question.max);
  if (question.step !== undefined) input.step = question.step;
  if (question.defaultValue !== undefined) {
    const defaultValue = resolveInputDateValue(question.defaultValue);
    input.value = defaultValue;
    input.defaultValue = defaultValue;
  }

  group.append(label, input);
  if (question.id === "email") {
    group.classList.add("email-pair");
    label.textContent = "Email address";
    input.placeholder = "you@example.com";
    const confirmLabel = document.createElement("label");
    confirmLabel.htmlFor = "confirm-email";
    confirmLabel.textContent = "Confirm email address";
    const confirm = document.createElement("input");
    confirm.type = "email";
    confirm.id = confirmLabel.htmlFor;
    confirm.required = true;
    confirm.autocomplete = "off";
    confirm.placeholder = input.placeholder;
    const check = () => confirm.setCustomValidity(input.value === confirm.value ? "" : "Email addresses must match.");
    input.addEventListener("input", check);
    confirm.addEventListener("input", check);
    const note = document.createElement("small");
    note.id = "email-note";
    note.textContent = "Your signed PDF will be sent here. It includes your health answers and signature.";
    input.setAttribute("aria-describedby", note.id);
    group.append(confirmLabel, confirm, note);
  }
  if (question.id === "signedDate") label.textContent = "Signed date";
  if (question.id === "age") input.placeholder = "Age";
  return group;
}

function todayAsInputDate() {
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
}

function resolveInputDateValue(value) {
  return value === "today" ? todayAsInputDate() : String(value);
}

function createCheckboxQuestion(question) {
  const group = document.createElement("div");
  const label = document.createElement("label");
  const input = document.createElement("input");
  const text = document.createElement("span");

  group.className = "question question-checkbox";
  label.className = "confirmation";
  label.htmlFor = question.id;
  input.id = question.id;
  input.name = question.id;
  input.type = "checkbox";
  input.required = Boolean(question.required);
  text.textContent = question.label;

  label.append(input, text);
  group.append(label);
  return group;
}

function createSingleChoiceQuestion(question) {
  const fieldset = document.createElement("fieldset");
  const legend = document.createElement("legend");
  const options = document.createElement("div");
  const otherInput = question.other ? document.createElement("input") : null;

  fieldset.className = "question question-choice";
  legend.textContent = question.label;
  options.className = "choice-options";

  const choices = [...question.options];
  if (question.other) choices.push({ value: "__other__", label: question.other.label || "Other" });

  choices.forEach((choice, index) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    const text = document.createElement("span");

    input.type = "radio";
    input.name = question.id;
    input.value = choice.value;
    input.required = Boolean(question.required) && index === 0;
    input.id = `${question.id}-${index + 1}`;
    text.textContent = choice.label;
    label.htmlFor = input.id;
    label.append(input, text);
    options.append(label);
  });

  if (otherInput) {
    otherInput.className = "other-input";
    otherInput.name = `${question.id}Other`;
    otherInput.type = "text";
    otherInput.placeholder = question.other.placeholder || "Please specify";
    otherInput.hidden = true;
    otherInput.disabled = true;
    otherInput.maxLength = question.other.maxLength || 250;

    options.addEventListener("change", () => {
      const selected = form.elements[question.id].value;
      const usesOther = selected === "__other__";
      otherInput.hidden = !usesOther;
      otherInput.disabled = !usesOther;
      otherInput.required = usesOther;
      if (!usesOther) otherInput.value = "";
      updateButtonState();
    });
  }

  fieldset.append(legend, options);
  if (otherInput) fieldset.append(otherInput);
  return fieldset;
}

function getConfiguredQuestions(definition = formDefinition) {
  if (!definition || !Array.isArray(definition.sections)) return [];
  return definition.sections.flatMap((section) =>
    (section.questions || []).map((question) => ({
      ...question,
      sectionId: section.id,
      sectionTitle: section.title
    }))
  );
}

function createQuestionElement(question) {
  if (question.type === "text") return createTextQuestion(question);
  if (question.type === "checkbox") return createCheckboxQuestion(question);
  if (question.type === "singleChoice") return createSingleChoiceQuestion(question);
  if (question.type === "signature") return createSignatureQuestion(question);
  throw new Error(`Question ${question.id} has an unsupported type.`);
}

function renderQuestions(definition) {
  if (!Array.isArray(definition.sections) || definition.sections.length === 0) {
    throw new Error("questions.json does not contain any sections.");
  }

  const ids = new Set();
  const fragment = document.createDocumentFragment();

  definition.sections.forEach((section) => {
    if (!section.id || !section.title || !Array.isArray(section.questions)) {
      throw new Error("Every form section needs an id, title, and questions array.");
    }

    const sectionElement = document.createElement("section");
    const heading = document.createElement("h2");
    const fields = document.createElement("div");
    sectionElement.className = "form-section";
    sectionElement.dataset.section = section.id;
    heading.textContent = section.title;
    fields.className = "section-fields";
    sectionElement.append(heading);

    if (section.includeTerms) {
      if (termsMarkdown === null) throw new Error("The waiver text has not loaded.");
      const terms = document.createElement("article");
      terms.id = "terms";
      terms.className = "waiver-text";
      terms.innerHTML = renderMarkdown(termsMarkdown);
      sectionElement.append(terms);
    }

    section.questions.forEach((question) => {
      assertQuestion(question);
      if (ids.has(question.id)) throw new Error(`Question id ${question.id} is duplicated.`);
      ids.add(question.id);
      fields.append(createQuestionElement(question));
    });

    sectionElement.append(fields);
    fragment.append(sectionElement);
  });

  questionsElement.replaceChildren(fragment);
  questionsElement.dataset.loaded = "true";
  questionsElement.setAttribute("aria-busy", "false");
  acceptButton.textContent = definition.submitLabel || "Submit";
}

function updateButtonState() {
  const ready = termsMarkdown !== null && questionsElement.dataset.loaded === "true";
  acceptButton.disabled = sending || !ready || !form.checkValidity() || !requiredSignaturesComplete();
}

function requiredSignaturesComplete() {
  return getConfiguredQuestions()
    .filter((question) => question.type === "signature" && question.required)
    .every((question) => signaturePads.get(question.id)?.hasInk());
}

function showReceipt(bytes, message, filename) {
  const receipt = document.createElement("section");
  receipt.className = "receipt";
  const title = document.createElement("h2");
  title.tabIndex = -1;
  title.textContent = "Consent saved";
  const description = document.createElement("p");
  description.textContent = message;
  const download = document.createElement("a");
  download.className = "download-form";
  download.download = filename || "toolesspokes-consent.pdf";
  download.href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  download.textContent = "Download form";
  const hint = document.createElement("small");
  hint.textContent = "Your signed PDF includes health information. This download expires in 5 minutes.";
  const done = document.createElement("button");
  done.type = "button";
  done.textContent = "Finish and close";
  receipt.append(title, description, download, hint, done);
  form.hidden = true;
  form.after(receipt);
  title.focus({preventScroll:true});
  window.scrollTo(0, 0);

  // Remove the private PDF before this device is handed to another client.
  const timer = setTimeout(closeReceipt, 300000);
  function closeReceipt() {
    clearTimeout(timer);
    window.removeEventListener("pagehide", closeReceipt);
    URL.revokeObjectURL(download.href);
    receipt.remove();
    statusElement.textContent = "";
    form.hidden = false;
  }
  done.addEventListener("click", closeReceipt);
  window.addEventListener("pagehide", closeReceipt);
}

function collectAnswers() {
  return getConfiguredQuestions().map((question) => {
    let value;
    const field = form.elements[question.id];

    if (question.type === "signature") {
      value = signaturePads.get(question.id)?.hasInk() ? "Signed" : "Not signed";
    } else if (question.type === "checkbox") {
      value = field.checked ? "Yes" : "No";
    } else if (question.type === "singleChoice" && field.value === "__other__") {
      value = `Other: ${form.elements[`${question.id}Other`].value.trim()}`;
    } else {
      value = field.value.trim();
      if (question.inputType === "number" && value !== "") value = Number(value);
    }

    return {
      id: question.id,
      label: question.label,
      value,
      sectionId: question.sectionId,
      sectionTitle: question.sectionTitle
    };
  });
}

function getSignatureDataUrl() {
  const signatureQuestion = getConfiguredQuestions().find((question) => question.type === "signature");
  if (!signatureQuestion) return null;
  const signaturePad = signaturePads.get(signatureQuestion.id);
  return signaturePad?.hasInk() ? signaturePad.toDataUrl() : null;
}

async function loadTerms() {
  const response = await fetch(TERMS_FILE, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Could not load ${TERMS_FILE}`);
  termsMarkdown = await response.text();
}

async function loadQuestions() {
  const response = await fetch(QUESTIONS_FILE, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Could not load ${QUESTIONS_FILE}`);
  formDefinition = await response.json();
}

function showLoadError(error) {
  statusElement.textContent = error.message;
  statusElement.classList.add("error");
  questionsElement.setAttribute("aria-busy", "false");
}

form.addEventListener("input", updateButtonState);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  statusElement.classList.remove("error");

  if (!form.reportValidity() || !requiredSignaturesComplete() || !formDefinition || termsMarkdown === null) return;

  if (sending) return;
  if (form.elements.email.value !== form.elements["confirm-email"].value) {
    statusElement.textContent = "Email addresses must match.";
    return;
  }
  sending = true;
  acceptButton.disabled = true;
  statusElement.textContent = "Saving your consent form...";
  try {
    const response = await fetch("/api/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        termsVersion: TERMS_VERSION,
        questionsVersion: formDefinition.version,
        answers: Object.fromEntries(collectAnswers().map(({id,value}) => [id,value])),
        signature: getSignatureDataUrl()
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    form.reset();
    document.querySelectorAll(".other-input").forEach(input => {
      input.hidden = input.disabled = true;
      input.required = false;
    });
    signaturePads.forEach(pad => pad.clear());
    const message = result.sent
      ? "Gmail accepted your email for delivery. You can also download your signed PDF here."
      : "We couldn't confirm your PDF email. Please contact the studio without submitting again.";
    if (result.pdf) {
      showReceipt(Uint8Array.from(atob(result.pdf), char => char.charCodeAt(0)), message, result.filename);
    } else {
      statusElement.textContent = "Consent saved. " + message;
    }
  } catch (error) {
    statusElement.textContent = error instanceof TypeError || error instanceof SyntaxError
      ? "Connection interrupted. Check with the studio before submitting again." : error.message;
    statusElement.classList.add("error");
  } finally {
    sending = false;
    updateButtonState();
  }
});

Promise.all([loadTerms(), loadQuestions()])
  .then(() => {
    renderQuestions(formDefinition);
    updateButtonState();
  })
  .catch(showLoadError);

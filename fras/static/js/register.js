let cam = null;
let currentStudentId = null;
let autoCaptureTimer = null;
const TARGET_SAMPLES = 20;

function getQueryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

function renderDots(count) {
  const wrap = document.getElementById("captureDots");
  let html = "";
  for (let i = 0; i < TARGET_SAMPLES; i++) {
    html += `<div class="capture-dot ${i < count ? "filled" : ""}"></div>`;
  }
  wrap.innerHTML = html;
  document.getElementById("sampleCountText").textContent = `${count} / ${TARGET_SAMPLES} recommended`;
}

async function loadStudentSelect() {
  const select = document.getElementById("studentSelect");
  const students = await apiGet("/api/students");
  if (students.length === 0) {
    select.innerHTML = `<option value="">No students yet — add one first</option>`;
    return;
  }
  select.innerHTML = students.map(s =>
    `<option value="${s.id}" data-samples="${s.face_samples}">${escapeHtml(s.name)} (${escapeHtml(s.roll_no)})</option>`
  ).join("");

  const preselect = getQueryParam("student_id");
  if (preselect) select.value = preselect;
  currentStudentId = select.value;
  renderDots(parseInt(select.selectedOptions[0]?.dataset.samples || "0", 10));
}

document.getElementById("studentSelect").addEventListener("change", (e) => {
  currentStudentId = e.target.value;
  const samples = parseInt(e.target.selectedOptions[0]?.dataset.samples || "0", 10);
  renderDots(samples);
});

document.getElementById("btnStartCam").addEventListener("click", async () => {
  const btn = document.getElementById("btnStartCam");
  const placeholder = document.getElementById("camPlaceholder");

  if (cam && cam.isRunning()) {
    cam.stop();
    clearInterval(autoCaptureTimer);
    placeholder.style.display = "flex";
    btn.textContent = "Start Camera";
    document.getElementById("btnCaptureSample").disabled = true;
    document.getElementById("btnAutoCapture").disabled = true;
    return;
  }

  try {
    cam = cam || new WebcamController(document.getElementById("video"), document.getElementById("overlay"));
    await cam.start();
    placeholder.style.display = "none";
    btn.textContent = "Stop Camera";
    document.getElementById("btnCaptureSample").disabled = false;
    document.getElementById("btnAutoCapture").disabled = false;
  } catch (e) {
    toast("Could not access webcam: " + e.message, "error");
  }
});

async function captureOneSample() {
  if (!currentStudentId) {
    toast("Select a student first.", "error");
    return false;
  }
  if (!cam || !cam.isRunning()) return false;

  const frame = cam.captureFrame();
  try {
    const result = await apiPost(`/api/students/${currentStudentId}/capture`, { image: frame });
    if (result.box) {
      cam.drawBox(result.box, { color: result.ok ? "#22c55e" : "#f59e0b" });
    }
    if (result.ok) {
      renderDots(result.samples_captured);
      const select = document.getElementById("studentSelect");
      if (select.selectedOptions[0]) select.selectedOptions[0].dataset.samples = result.samples_captured;
      return true;
    } else {
      toast(result.message, "error");
      return false;
    }
  } catch (e) {
    toast("Capture failed: " + e.message, "error");
    return false;
  }
}

document.getElementById("btnCaptureSample").addEventListener("click", async () => {
  const ok = await captureOneSample();
  if (ok) toast("Sample captured.", "success");
});

document.getElementById("btnAutoCapture").addEventListener("click", () => {
  const btn = document.getElementById("btnAutoCapture");
  if (autoCaptureTimer) {
    clearInterval(autoCaptureTimer);
    autoCaptureTimer = null;
    btn.textContent = "Auto Capture (20)";
    return;
  }
  btn.textContent = "Stop Auto Capture";
  toast("Auto-capturing — move your head slightly for varied samples.");
  autoCaptureTimer = setInterval(async () => {
    await captureOneSample();
  }, 700);
});

async function loadRegStudents() {
  const tbody = document.getElementById("regStudentsBody");
  const students = await apiGet("/api/students");
  if (students.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--muted);padding:20px;">No students yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = students.map(s => `
    <tr>
      <td>${escapeHtml(s.name)}</td>
      <td>${escapeHtml(s.roll_no)}</td>
      <td>${s.face_samples || 0}</td>
      <td>${s.trained ? '<span class="pill present">Yes</span>' : '<span class="pill absent">No</span>'}</td>
    </tr>
  `).join("");
}

document.getElementById("btnTrain").addEventListener("click", async () => {
  const btn = document.getElementById("btnTrain");
  const status = document.getElementById("trainStatus");
  btn.disabled = true;
  status.textContent = "Training in progress...";
  status.style.color = "var(--muted)";
  try {
    const result = await apiPost("/api/train", {});
    if (result.ok) {
      status.textContent = `✓ ${result.message} (${result.trained_count} student${result.trained_count === 1 ? "" : "s"} in model)`;
      status.style.color = "var(--green)";
      toast("Model trained successfully!", "success");
      loadRegStudents();
      loadStudentSelect();
    } else {
      status.textContent = result.message;
      status.style.color = "var(--red)";
      toast(result.message, "error");
    }
  } catch (e) {
    status.textContent = "Training failed: " + e.message;
    status.style.color = "var(--red)";
  }
  btn.disabled = false;
});

loadStudentSelect();
loadRegStudents();

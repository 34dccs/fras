let cam = null;
let recognitionTimer = null;

async function loadStats() {
  try {
    const s = await apiGet("/api/stats");
    document.getElementById("statTotal").textContent = s.total_students;
    document.getElementById("statPresent").textContent = s.present_today;
    document.getElementById("statAbsent").textContent = s.absent_today;
    document.getElementById("statAccuracy").textContent = s.accuracy + "%";

    document.getElementById("stripToday").textContent = s.attendance_today_pct + "%";
    document.getElementById("barToday").style.width = s.attendance_today_pct + "%";
    document.getElementById("stripWeek").textContent = s.week_pct + "%";
    document.getElementById("barWeek").style.width = s.week_pct + "%";
    document.getElementById("stripMonth").textContent = s.month_pct + "%";
    document.getElementById("barMonth").style.width = s.month_pct + "%";
    document.getElementById("stripRecords").textContent = s.total_records;
  } catch (e) {
    console.error(e);
  }
}

async function loadTodayAttendance() {
  const tbody = document.getElementById("attendanceBody");
  try {
    const rows = await apiGet("/api/attendance?scope=today");
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:24px;">No students registered yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = rows.map((r, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(r.name)}</td>
        <td>${escapeHtml(r.roll_no)}</td>
        <td>${r.time === "-" ? "-" : escapeHtml(r.time)}</td>
        <td><span class="pill ${r.status === "Present" ? "present" : "absent"}">${r.status}</span></td>
      </tr>
    `).join("");
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--red);padding:24px;">Failed to load attendance.</td></tr>`;
  }
}

function showRecognizedBanner(result) {
  const banner = document.getElementById("recognizedBanner");
  const title = document.getElementById("rbTitle");
  const sub = document.getElementById("rbSub");

  if (result.found && result.student) {
    banner.classList.remove("unknown");
    banner.style.display = "flex";
    title.textContent = result.marked ? "Recognized & Marked" : "Recognized";
    sub.textContent = `${result.student.name} (${result.student.roll_no})`;
  } else if (result.found && !result.student) {
    banner.classList.add("unknown");
    banner.style.display = "flex";
    title.textContent = "Unknown Face";
    sub.textContent = result.message === "Model not trained yet"
      ? "No trained model yet — register students first."
      : "Face not recognized in database.";
  } else {
    banner.style.display = "none";
  }
}

async function runRecognitionOnce(markAttendance) {
  if (!cam || !cam.isRunning()) return;
  const frame = cam.captureFrame();
  try {
    const result = await apiPost("/api/recognize", { image: frame });
    if (result.box) {
      const color = result.student ? "#22c55e" : "#ef4444";
      const label = result.student ? result.student.name : "Unknown";
      cam.drawBox(result.box, { color, label });
    } else {
      cam.clearBox();
    }
    showRecognizedBanner(result);

    if (markAttendance && result.marked) {
      toast(`Marked present: ${result.student.name}`, "success");
      loadStats();
      loadTodayAttendance();
    } else if (markAttendance && result.already_marked) {
      toast(`${result.student.name} is already marked present today.`);
    } else if (markAttendance && result.found && !result.student) {
      toast("Face not recognized. Try registering this student first.", "error");
    } else if (markAttendance && !result.found) {
      toast("No face detected. Please face the camera.", "error");
    }
  } catch (e) {
    console.error(e);
    if (markAttendance) toast("Recognition failed: " + e.message, "error");
  }
}

document.getElementById("btnStart").addEventListener("click", async () => {
  const btn = document.getElementById("btnStart");
  const placeholder = document.getElementById("camPlaceholder");
  const status = document.getElementById("camStatus");
  const captureBtn = document.getElementById("btnCapture");

  if (cam && cam.isRunning()) {
    // stop
    cam.stop();
    clearInterval(recognitionTimer);
    recognitionTimer = null;
    placeholder.style.display = "flex";
    status.textContent = "Camera off";
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none"><path d="M6 4l14 8-14 8V4z" fill="currentColor"/></svg> Start Recognition`;
    captureBtn.disabled = true;
    document.getElementById("recognizedBanner").style.display = "none";
    return;
  }

  try {
    cam = cam || new WebcamController(document.getElementById("video"), document.getElementById("overlay"));
    await cam.start();
    placeholder.style.display = "none";
    status.textContent = "Live";
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none"><rect x="6" y="5" width="4" height="14" fill="currentColor"/><rect x="14" y="5" width="4" height="14" fill="currentColor"/></svg> Stop Camera`;
    captureBtn.disabled = false;

    recognitionTimer = setInterval(() => runRecognitionOnce(true), 2500);
    runRecognitionOnce(true);
  } catch (e) {
    toast("Could not access webcam: " + e.message, "error");
  }
});

document.getElementById("btnCapture").addEventListener("click", () => {
  runRecognitionOnce(true);
});

loadStats();
loadTodayAttendance();
setInterval(loadStats, 8000);

async function loadStudents() {
  const tbody = document.getElementById("studentsBody");
  try {
    const students = await apiGet("/api/students");
    document.getElementById("studentCount").textContent = students.length;

    if (students.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px;">No students yet. Add one above.</td></tr>`;
      return;
    }

    tbody.innerHTML = students.map((s, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(s.name)}</td>
        <td>${escapeHtml(s.roll_no)}</td>
        <td>${s.face_samples || 0} samples</td>
        <td>
          ${s.trained
            ? '<span class="pill present">Trained</span>'
            : '<span class="pill absent">Not trained</span>'}
        </td>
        <td>
          <a href="/register?student_id=${s.id}" class="btn btn-outline btn-sm">Register Face</a>
          <button class="btn btn-danger btn-sm" onclick="deleteStudent(${s.id}, '${escapeHtml(s.name).replace(/'/g, "\\'")}')">Delete</button>
        </td>
      </tr>
    `).join("");
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--red);padding:24px;">Failed to load students.</td></tr>`;
  }
}

async function deleteStudent(id, name) {
  if (!confirm(`Delete ${name}? This removes their record and all captured face samples.`)) return;
  try {
    await apiDelete(`/api/students/${id}`);
    toast(`${name} deleted.`, "success");
    loadStudents();
  } catch (e) {
    toast("Failed to delete student.", "error");
  }
}

document.getElementById("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("fName").value.trim();
  const roll_no = document.getElementById("fRoll").value.trim();
  if (!name || !roll_no) return;
  try {
    const student = await apiPost("/api/students", { name, roll_no });
    toast(`${name} added. Now register their face.`, "success");
    document.getElementById("fName").value = "";
    document.getElementById("fRoll").value = "";
    loadStudents();
    setTimeout(() => {
      window.location.href = `/register?student_id=${student.id}`;
    }, 900);
  } catch (e) {
    toast(e.message, "error");
  }
});

loadStudents();

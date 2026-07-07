async function loadAttendance(params = "scope=today") {
  const tbody = document.getElementById("attBody");
  tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px;">Loading...</td></tr>`;
  try {
    const rows = await apiGet(`/api/attendance?${params}`);
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px;">No records found.</td></tr>`;
      return;
    }
    tbody.innerHTML = rows.map((r, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(r.name)}</td>
        <td>${escapeHtml(r.roll_no)}</td>
        <td>${escapeHtml(r.date)}</td>
        <td>${r.time === "-" ? "-" : escapeHtml(r.time)}</td>
        <td><span class="pill ${r.status === "Present" ? "present" : "absent"}">${r.status}</span></td>
      </tr>
    `).join("");
  } catch (e) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--red);padding:24px;">Failed to load.</td></tr>`;
  }
}

document.getElementById("dateFilter").addEventListener("change", (e) => {
  if (e.target.value) loadAttendance(`date=${e.target.value}`);
});
document.getElementById("btnToday").addEventListener("click", () => {
  document.getElementById("dateFilter").value = "";
  loadAttendance("scope=today");
});
document.getElementById("btnAll").addEventListener("click", () => {
  document.getElementById("dateFilter").value = "";
  loadAttendance("scope=all");
});

loadAttendance("scope=today");

async function loadReports() {
  try {
    const data = await apiGet("/api/reports");
    document.getElementById("repTotalStudents").textContent = data.total_students;
    document.getElementById("repTotalRecords").textContent = data.total_records;

    const chart = document.getElementById("dailyChart");
    const daily = [...data.daily].reverse();
    if (daily.length === 0) {
      chart.innerHTML = `<div class="empty-state" style="width:100%;">No attendance data yet.</div>`;
    } else {
      const max = Math.max(...daily.map(d => d.c), 1);
      chart.innerHTML = daily.map(d => `
        <div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;justify-content:flex-end;">
          <div style="font-size:11px;color:var(--muted);font-weight:600;">${d.c}</div>
          <div style="width:100%;max-width:28px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--indigo),#9b8dfb);height:${(d.c / max) * 100}%;min-height:4px;"></div>
          <div style="font-size:10px;color:var(--muted);writing-mode:vertical-rl;">${d.date.slice(5)}</div>
        </div>
      `).join("");
    }

    const tbody = document.getElementById("perStudentBody");
    if (data.per_student.length === 0) {
      tbody.innerHTML = `<tr><td colspan="3" style="text-align:center;color:var(--muted);padding:20px;">No students yet.</td></tr>`;
    } else {
      tbody.innerHTML = data.per_student.map(s => `
        <tr>
          <td>${escapeHtml(s.name)}</td>
          <td>${escapeHtml(s.roll_no)}</td>
          <td>${s.present_days}</td>
        </tr>
      `).join("");
    }
  } catch (e) {
    console.error(e);
  }
}

loadReports();

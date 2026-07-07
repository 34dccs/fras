import os
from datetime import datetime, timedelta
from flask import Flask, render_template, request, jsonify # type: ignore

import database as db
import face_engine as fe

app = Flask(__name__)
db.init_db()


# ---------------------------------------------------------------- PAGES ----

@app.route("/")
def dashboard():
    return render_template("dashboard.html", active="dashboard")


@app.route("/students")
def students_page():
    return render_template("students.html", active="students")


@app.route("/register")
def register_page():
    return render_template("register.html", active="register")


@app.route("/attendance")
def attendance_page():
    return render_template("attendance.html", active="attendance")


@app.route("/reports")
def reports_page():
    return render_template("reports.html", active="reports")


@app.route("/settings")
def settings_page():
    return render_template("settings.html", active="settings")


# ------------------------------------------------------------- API: core ---

@app.route("/api/stats")
def api_stats():
    conn = db.get_db()
    total_students = conn.execute("SELECT COUNT(*) c FROM students").fetchone()["c"]
    today = db.now_date()
    present_today = conn.execute(
        "SELECT COUNT(*) c FROM attendance WHERE date = ? AND status = 'Present'",
        (today,),
    ).fetchone()["c"]
    absent_today = max(total_students - present_today, 0)

    avg_conf_row = conn.execute(
        "SELECT AVG(confidence) c FROM attendance WHERE confidence IS NOT NULL"
    ).fetchone()
    if avg_conf_row["c"] is not None:
        # LBPH confidence is a distance (lower = better match). Convert to an
        # intuitive "accuracy" percentage for the dashboard tile.
        accuracy = max(0, min(100, round(100 - avg_conf_row["c"], 1)))
    else:
        accuracy = 0

    def pct_for_days(days):
        start = (datetime.now() - timedelta(days=days - 1)).strftime("%Y-%m-%d")
        possible = total_students * days
        if possible == 0:
            return 0
        actual = conn.execute(
            "SELECT COUNT(*) c FROM attendance WHERE date >= ? AND status='Present'",
            (start,),
        ).fetchone()["c"]
        return round(min(actual, possible) / possible * 100)

    attendance_today_pct = round((present_today / total_students * 100)) if total_students else 0
    week_pct = pct_for_days(7)
    month_pct = pct_for_days(30)
    total_records = conn.execute("SELECT COUNT(*) c FROM attendance").fetchone()["c"]

    conn.close()
    return jsonify({
        "total_students": total_students,
        "present_today": present_today,
        "absent_today": absent_today,
        "accuracy": accuracy,
        "attendance_today_pct": attendance_today_pct,
        "week_pct": week_pct,
        "month_pct": month_pct,
        "total_records": total_records,
    })


# ---------------------------------------------------------- API: students --

@app.route("/api/students", methods=["GET"])
def api_students_list():
    conn = db.get_db()
    rows = conn.execute("SELECT * FROM students ORDER BY id DESC").fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])


@app.route("/api/students", methods=["POST"])
def api_students_add():
    data = request.get_json(force=True)
    name = (data.get("name") or "").strip()
    roll_no = (data.get("roll_no") or "").strip()
    if not name or not roll_no:
        return jsonify({"error": "Name and roll number are required."}), 400

    conn = db.get_db()
    try:
        conn.execute(
            "INSERT INTO students (name, roll_no, created_at) VALUES (?, ?, ?)",
            (name, roll_no, datetime.now().isoformat()),
        )
        conn.commit()
        new_id = conn.execute(
            "SELECT * FROM students WHERE roll_no = ?", (roll_no,)
        ).fetchone()
        result = dict(new_id)
    except Exception as e:
        conn.close()
        return jsonify({"error": f"Could not add student (roll number may already exist): {e}"}), 400
    conn.close()
    return jsonify(result), 201


@app.route("/api/students/<int:student_id>", methods=["DELETE"])
def api_students_delete(student_id):
    conn = db.get_db()
    conn.execute("DELETE FROM students WHERE id = ?", (student_id,))
    conn.commit()
    conn.close()
    fe.delete_student_faces(student_id)
    return jsonify({"ok": True})


# ------------------------------------------------------- API: face capture -

@app.route("/api/students/<int:student_id>/capture", methods=["POST"])
def api_capture(student_id):
    data = request.get_json(force=True)
    image_data = data.get("image")
    if not image_data:
        return jsonify({"error": "No image provided."}), 400

    conn = db.get_db()
    student = conn.execute(
        "SELECT * FROM students WHERE id = ?", (student_id,)
    ).fetchone()
    if student is None:
        conn.close()
        return jsonify({"error": "Student not found."}), 404

    img = fe.decode_base64_image(image_data)
    sample_index = fe.count_samples(student_id) + 1
    ok, message, box = fe.save_face_sample(student_id, img, sample_index)

    if ok:
        total_samples = fe.count_samples(student_id)
        conn.execute(
            "UPDATE students SET face_samples = ? WHERE id = ?",
            (total_samples, student_id),
        )
        conn.commit()
    else:
        total_samples = fe.count_samples(student_id)
    conn.close()

    return jsonify({
        "ok": ok,
        "message": message,
        "box": box,
        "samples_captured": total_samples,
    })


@app.route("/api/train", methods=["POST"])
def api_train():
    conn = db.get_db()
    students = conn.execute("SELECT * FROM students").fetchall()
    ok, message, trained_count = fe.train_model(students)
    if ok:
        conn.execute("UPDATE students SET trained = 1")
        conn.commit()
    conn.close()
    return jsonify({"ok": ok, "message": message, "trained_count": trained_count})


# ---------------------------------------------------------- API: recognize -

@app.route("/api/recognize", methods=["POST"])
def api_recognize():
    data = request.get_json(force=True)
    image_data = data.get("image")
    if not image_data:
        return jsonify({"error": "No image provided."}), 400

    img = fe.decode_base64_image(image_data)
    result = fe.recognize_face(img)

    marked = False
    already_marked = False

    if result["found"] and result["student"] is not None:
        student = result["student"]
        conn = db.get_db()
        today = db.now_date()
        existing = conn.execute(
            "SELECT * FROM attendance WHERE student_id = ? AND date = ?",
            (student["student_id"], today),
        ).fetchone()
        if existing is None:
            conn.execute(
                "INSERT INTO attendance (student_id, date, time, status, confidence) "
                "VALUES (?, ?, ?, 'Present', ?)",
                (student["student_id"], today, db.now_time(), result["confidence"]),
            )
            conn.commit()
            marked = True
        else:
            already_marked = True
        conn.close()

    return jsonify({
        "found": result["found"],
        "box": result["box"],
        "student": result["student"],
        "confidence": result["confidence"],
        "message": result["message"],
        "marked": marked,
        "already_marked": already_marked,
    })


# --------------------------------------------------------- API: attendance -

@app.route("/api/attendance")
def api_attendance():
    scope = request.args.get("scope", "today")
    date_param = request.args.get("date")
    conn = db.get_db()

    if date_param:
        rows = conn.execute(
            """SELECT a.*, s.name, s.roll_no FROM attendance a
               JOIN students s ON s.id = a.student_id
               WHERE a.date = ? ORDER BY a.time DESC""",
            (date_param,),
        ).fetchall()
    elif scope == "today":
        rows = conn.execute(
            """SELECT a.*, s.name, s.roll_no FROM attendance a
               JOIN students s ON s.id = a.student_id
               WHERE a.date = ? ORDER BY a.time DESC""",
            (db.now_date(),),
        ).fetchall()
    else:
        rows = conn.execute(
            """SELECT a.*, s.name, s.roll_no FROM attendance a
               JOIN students s ON s.id = a.student_id
               ORDER BY a.date DESC, a.time DESC LIMIT 500"""
        ).fetchall()

    # For "today" scope, also include absent students who haven't been marked
    result = [dict(r) for r in rows]
    if scope == "today" and not date_param:
        marked_ids = {r["student_id"] for r in result}
        all_students = conn.execute("SELECT * FROM students").fetchall()
        for s in all_students:
            if s["id"] not in marked_ids:
                result.append({
                    "id": None,
                    "student_id": s["id"],
                    "name": s["name"],
                    "roll_no": s["roll_no"],
                    "date": db.now_date(),
                    "time": "-",
                    "status": "Absent",
                    "confidence": None,
                })
    conn.close()
    return jsonify(result)


@app.route("/api/reports")
def api_reports():
    conn = db.get_db()
    total_students = conn.execute("SELECT COUNT(*) c FROM students").fetchone()["c"]
    total_records = conn.execute("SELECT COUNT(*) c FROM attendance").fetchone()["c"]

    daily = conn.execute(
        """SELECT date, COUNT(*) c FROM attendance
           WHERE status='Present' GROUP BY date ORDER BY date DESC LIMIT 14"""
    ).fetchall()

    per_student = conn.execute(
        """SELECT s.name, s.roll_no, COUNT(a.id) present_days
           FROM students s LEFT JOIN attendance a
           ON a.student_id = s.id AND a.status='Present'
           GROUP BY s.id ORDER BY present_days DESC"""
    ).fetchall()

    conn.close()
    return jsonify({
        "total_students": total_students,
        "total_records": total_records,
        "daily": [dict(r) for r in daily],
        "per_student": [dict(r) for r in per_student],
    })


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)

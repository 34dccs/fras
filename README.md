# FRAS — Face Recognition Attendance System

A fully working face-recognition attendance system:

- **Backend:** Python + Flask + SQLite
- **Face detection & recognition:** OpenCV (Haar Cascade for detection, LBPH for
  recognition) — trained for real on your machine, not simulated
- **Frontend:** HTML/CSS/JS, webcam access via `getUserMedia`
- **No cloud services, no API keys, no internet required to run**

## 1. Requirements

- Python 3.9+
- A webcam
- pip

## 2. Install & run

```bash
# from inside the fras/ folder
pip install -r requirements.txt
python app.py
```

Then open **http://localhost:5000** in your browser (Chrome/Edge recommended —
they handle webcam permissions most reliably). Allow camera access when prompted.

> Webcam access requires either `http://localhost` or `https://`. It will NOT
> work if you open the page over plain `http://` from another machine's IP —
> browsers block camera access on non-secure origins except localhost.

## 3. How to use it

1. **Students** — add a student (name + roll number).
2. **Face Register** — select the student, click **Start Camera**, then either
   click **Capture Sample** repeatedly (move your head slightly each time —
   look left, right, up, smile, etc.) or click **Auto Capture (20)** to grab 20
   samples automatically over ~14 seconds. Aim for 15–20 samples per student.
3. Click **Train Model Now**. This runs a real OpenCV LBPH training pass over
   every captured face sample and saves the model to `data/model.yml`.
4. **Dashboard** — click **Start Recognition**. The system grabs a frame every
   2.5 seconds, detects the largest face, runs it through the trained model,
   draws a bounding box (green = recognized, red = unknown), and automatically
   marks the student "Present" for today (once per day per student). Use
   **Capture & Mark** for an on-demand single check.
5. **Attendance** — browse full attendance history, filter by date.
6. **Reports** — attendance trends over the last 14 days and per-student totals.

## 4. How the recognition actually works

- `face_engine.py` uses `cv2.CascadeClassifier` with the bundled
  `haarcascade_frontalface_alt2.xml` to detect the largest face in a frame.
- Captured face crops are converted to grayscale, resized to 200×200, and
  saved under `data/faces/<student_id>/`.
- `POST /api/train` loads every saved sample, trains a
  `cv2.face.LBPHFaceRecognizer`, and writes `data/model.yml` +
  `data/labels.json` (label → student mapping).
- `POST /api/recognize` detects a face in the incoming frame and calls
  `recognizer.predict()`. LBPH returns a *distance* (lower = better match); a
  match is accepted when the distance is ≤ 75 (tunable via
  `CONFIDENCE_THRESHOLD` in `face_engine.py`).
- Attendance is written to SQLite with a `UNIQUE(student_id, date)` constraint,
  so a student can only be marked present once per day.

## 5. Project structure

```
fras/
├── app.py                 # Flask routes + REST API
├── database.py            # SQLite schema & helpers
├── face_engine.py         # Face detection / training / recognition (OpenCV)
├── requirements.txt
├── templates/              # Jinja2 HTML pages
│   ├── base.html          # Sidebar + topbar layout
│   ├── dashboard.html
│   ├── students.html
│   ├── register.html
│   ├── attendance.html
│   ├── reports.html
│   └── settings.html
├── static/
│   ├── css/style.css
│   └── js/
│       ├── api.js         # fetch helpers, toast notifications
│       ├── webcam.js      # getUserMedia + canvas overlay controller
│       ├── dashboard.js
│       ├── students.js
│       ├── register.js
│       ├── attendance.js
│       └── reports.js
└── data/                   # created automatically at runtime
    ├── attendance.db       # SQLite database
    ├── faces/<id>/*.jpg    # captured face samples per student
    ├── model.yml           # trained LBPH model
    └── labels.json         # label -> student mapping
```

## 6. Tuning accuracy

- Capture more samples (20–30) per student, in varied lighting/angles, for
  better accuracy.
- Adjust `CONFIDENCE_THRESHOLD` in `face_engine.py` — lower it (e.g. 50) for
  stricter matching (fewer false positives, more "Unknown" results), raise it
  (e.g. 90) if real students are being marked "Unknown" too often.
- Good, even lighting on the face improves both detection and recognition
  substantially — this matters more than any threshold tweak.

## 7. Resetting data

Stop the server and delete the `data/` folder to wipe all students, samples,
attendance records, and the trained model. It will be recreated automatically
on next run.

import os
import json
import base64
import numpy as np
import cv2

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FACES_DIR = os.path.join(BASE_DIR, "data", "faces")
MODEL_PATH = os.path.join(BASE_DIR, "data", "model.yml")
LABELS_PATH = os.path.join(BASE_DIR, "data", "labels.json")

FACE_SIZE = (200, 200)
# LBPH "confidence" is actually a distance -> lower is a better match.
CONFIDENCE_THRESHOLD = 75.0

_cascade = cv2.CascadeClassifier(
    cv2.data.haarcascades + "haarcascade_frontalface_alt2.xml"
)


def _ensure_dirs():
    os.makedirs(FACES_DIR, exist_ok=True)


def decode_base64_image(data_url):
    """Decode a data:image/jpeg;base64,... string into a BGR OpenCV image."""
    if "," in data_url:
        data_url = data_url.split(",", 1)[1]
    img_bytes = base64.b64decode(data_url)
    arr = np.frombuffer(img_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return img


def detect_largest_face(image_bgr):
    """Return (x, y, w, h) of the largest detected face, or None."""
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    gray = cv2.equalizeHist(gray)
    faces = _cascade.detectMultiScale(
        gray, scaleFactor=1.1, minNeighbors=6, minSize=(80, 80)
    )
    if len(faces) == 0:
        return None, gray
    # pick the largest face by area
    faces = sorted(faces, key=lambda r: r[2] * r[3], reverse=True)
    return tuple(faces[0]), gray


def save_face_sample(student_id, image_bgr, sample_index):
    """Detect a face in the frame, crop + normalize it, and save to disk.
    Returns (success: bool, message: str, box or None)
    """
    _ensure_dirs()
    face_box, gray = detect_largest_face(image_bgr)
    if face_box is None:
        return False, "No face detected. Please face the camera directly.", None

    x, y, w, h = face_box
    face_crop = gray[y:y + h, x:x + w]
    face_crop = cv2.resize(face_crop, FACE_SIZE)

    student_dir = os.path.join(FACES_DIR, str(student_id))
    os.makedirs(student_dir, exist_ok=True)
    out_path = os.path.join(student_dir, f"{sample_index}.jpg")
    cv2.imwrite(out_path, face_crop)
    return True, "Sample captured.", [int(v) for v in face_box]


def count_samples(student_id):
    student_dir = os.path.join(FACES_DIR, str(student_id))
    if not os.path.isdir(student_dir):
        return 0
    return len([f for f in os.listdir(student_dir) if f.endswith(".jpg")])


def train_model(students):
    """Train an LBPH face recognizer over all students' captured samples.
    `students` is a list of sqlite3.Row objects (id, name, roll_no).
    Returns (success, message, trained_count).
    """
    _ensure_dirs()
    faces = []
    labels = []
    label_map = {}  # int label -> {id, name, roll_no}
    next_label = 0

    for student in students:
        sid = student["id"]
        student_dir = os.path.join(FACES_DIR, str(sid))
        if not os.path.isdir(student_dir):
            continue
        samples = [f for f in os.listdir(student_dir) if f.endswith(".jpg")]
        if not samples:
            continue

        label_map[next_label] = {
            "student_id": sid,
            "name": student["name"],
            "roll_no": student["roll_no"],
        }
        for fname in samples:
            img = cv2.imread(os.path.join(student_dir, fname), cv2.IMREAD_GRAYSCALE)
            if img is None:
                continue
            faces.append(img)
            labels.append(next_label)
        next_label += 1

    if not faces:
        return False, "No face samples found. Register faces before training.", 0

    recognizer = cv2.face.LBPHFaceRecognizer_create(
        radius=1, neighbors=8, grid_x=8, grid_y=8
    )
    recognizer.train(faces, np.array(labels))
    recognizer.write(MODEL_PATH)

    with open(LABELS_PATH, "w") as f:
        json.dump(label_map, f)

    return True, "Model trained successfully.", len(label_map)


def model_exists():
    return os.path.exists(MODEL_PATH) and os.path.exists(LABELS_PATH)


def recognize_face(image_bgr):
    """Detect + recognize a face in a frame.
    Returns a dict with keys: found, box, student (or None), confidence, message
    """
    face_box, gray = detect_largest_face(image_bgr)
    if face_box is None:
        return {"found": False, "box": None, "student": None,
                "confidence": None, "message": "No face detected"}

    if not model_exists():
        return {"found": True, "box": list(map(int, face_box)), "student": None,
                "confidence": None, "message": "Model not trained yet"}

    recognizer = cv2.face.LBPHFaceRecognizer_create()
    recognizer.read(MODEL_PATH)
    with open(LABELS_PATH) as f:
        label_map = json.load(f)

    x, y, w, h = face_box
    face_crop = gray[y:y + h, x:x + w]
    face_crop = cv2.resize(face_crop, FACE_SIZE)

    label, confidence = recognizer.predict(face_crop)

    if confidence <= CONFIDENCE_THRESHOLD and str(label) in label_map:
        student = label_map[str(label)]
        return {
            "found": True,
            "box": [int(v) for v in face_box],
            "student": student,
            "confidence": round(float(confidence), 2),
            "message": "Recognized",
        }
    else:
        return {
            "found": True,
            "box": [int(v) for v in face_box],
            "student": None,
            "confidence": round(float(confidence), 2),
            "message": "Unknown face",
        }


def delete_student_faces(student_id):
    student_dir = os.path.join(FACES_DIR, str(student_id))
    if os.path.isdir(student_dir):
        for f in os.listdir(student_dir):
            os.remove(os.path.join(student_dir, f))
        os.rmdir(student_dir)

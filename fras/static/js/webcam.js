// Reusable webcam controller.
// Usage: const cam = new WebcamController(videoEl, overlayCanvasEl);
//        await cam.start();
//        const b64 = cam.captureFrame();     // data:image/jpeg;base64,...
//        cam.drawBox([x,y,w,h], {color, label});
//        cam.clearBox();
//        cam.stop();

class WebcamController {
  constructor(videoEl, overlayCanvasEl) {
    this.video = videoEl;
    this.overlay = overlayCanvasEl;
    this.stream = null;
  }

  async start() {
    if (this.stream) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      audio: false,
    });
    this.video.srcObject = this.stream;
    await this.video.play();
    this._syncOverlaySize();
    window.addEventListener("resize", () => this._syncOverlaySize());
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.clearBox();
  }

  isRunning() {
    return !!this.stream;
  }

  _syncOverlaySize() {
    if (!this.overlay) return;
    const rect = this.video.getBoundingClientRect();
    this.overlay.width = rect.width;
    this.overlay.height = rect.height;
  }

  // Grab current frame as a JPEG data URL at the native video resolution.
  captureFrame(quality = 0.85) {
    const w = this.video.videoWidth || 640;
    const h = this.video.videoHeight || 480;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.translate(w, 0);
    ctx.scale(-1, 1); // mirror to match the visually-mirrored preview
    ctx.drawImage(this.video, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", quality);
  }

  // Draw a bounding box (in native video coordinates) scaled onto the overlay.
  drawBox(box, opts = {}) {
    if (!this.overlay) return;
    this._syncOverlaySize();
    const ctx = this.overlay.getContext("2d");
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
    if (!box) return;

    const vw = this.video.videoWidth || 640;
    const vh = this.video.videoHeight || 480;
    const scaleX = this.overlay.width / vw;
    const scaleY = this.overlay.height / vh;

    let [x, y, w, h] = box;
    // account for mirrored capture: flip x
    x = vw - x - w;

    const color = opts.color || "#22c55e";
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(x * scaleX, y * scaleY, w * scaleX, h * scaleY);

    if (opts.label) {
      ctx.font = "600 13px Inter, sans-serif";
      const textWidth = ctx.measureText(opts.label).width;
      const labelY = Math.max(y * scaleY - 24, 0);
      ctx.fillStyle = color;
      ctx.fillRect(x * scaleX, labelY, textWidth + 16, 22);
      ctx.fillStyle = "#fff";
      ctx.fillText(opts.label, x * scaleX + 8, labelY + 15);
    }
  }

  clearBox() {
    if (!this.overlay) return;
    const ctx = this.overlay.getContext("2d");
    ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
  }
}

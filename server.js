const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const RECORDS_DIR = path.join(__dirname, "recordings");

if (!fs.existsSync(RECORDS_DIR)) {
  fs.mkdirSync(RECORDS_DIR, { recursive: true });
}

const activeRecordings = {};

function sanitize(text) {
  return String(text || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .replace(/^_+|_+$/g, "") || "emisora";
}

function buildRecordingPattern(stationName) {
  return path.join(RECORDS_DIR, `${sanitize(stationName)}_%Y-%m-%d_%H-%M-%S.mp3`);
}

app.post("/api/start", (req, res) => {
  const { name, url } = req.body || {};
  const stationName = String(name || "").trim();
  const streamUrl = String(url || "").trim();

  if (!stationName || !streamUrl) {
    return res.status(400).json({
      success: false,
      message: "Nombre y URL requeridos"
    });
  }

  if (!/^https?:\/\//i.test(streamUrl)) {
    return res.status(400).json({
      success: false,
      message: "La URL del stream debe comenzar con http:// o https://"
    });
  }

  if (activeRecordings[stationName]) {
    return res.status(400).json({
      success: false,
      message: "Ya se está grabando esta emisora"
    });
  }

  const outputPattern = buildRecordingPattern(stationName);
  const ffmpeg = spawn(
    "ffmpeg",
    [
      "-y",
      "-i",
      streamUrl,
      "-vn",
      "-c:a",
      "copy",
      "-f",
      "segment",
      "-segment_time",
      "3600",
      "-reset_timestamps",
      "1",
      "-strftime",
      "1",
      outputPattern
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  activeRecordings[stationName] = {
    process: ffmpeg,
    file: path.basename(outputPattern),
    start: new Date()
  };

  ffmpeg.stderr.on("data", (data) => {
    console.log(`[ffmpeg:${stationName}] ${data.toString().trim()}`);
  });

  ffmpeg.on("error", (error) => {
    console.error(`[ffmpeg:${stationName}] error:`, error.message);
    delete activeRecordings[stationName];
  });

  ffmpeg.on("close", (code) => {
    console.log(`[ffmpeg:${stationName}] cerrado con código ${code}`);
    delete activeRecordings[stationName];
  });

  return res.json({
    success: true,
    message: "Grabación iniciada",
    name: stationName,
    file: path.basename(outputPattern)
  });
});

app.post("/api/stop", (req, res) => {
  const { name } = req.body || {};
  const stationName = String(name || "").trim();

  if (!stationName || !activeRecordings[stationName]) {
    return res.status(404).json({
      success: false,
      message: "No existe grabación activa para esa emisora"
    });
  }

  const record = activeRecordings[stationName];
  record.process.kill("SIGINT");

  return res.json({
    success: true,
    message: "Grabación detenida",
    name: stationName
  });
});

app.get("/api/status", (req, res) => {
  const list = Object.entries(activeRecordings).map(([name, record]) => ({
    name,
    file: record.file,
    started: record.start.toISOString()
  }));

  res.json(list);
});

app.get("/api/files", (req, res) => {
  if (!fs.existsSync(RECORDS_DIR)) {
    return res.json([]);
  }

  const files = fs
    .readdirSync(RECORDS_DIR)
    .filter((file) => /\.mp3$/i.test(file))
    .sort((a, b) => b.localeCompare(a));

  return res.json(files);
});

app.use("/recordings", express.static(RECORDS_DIR));

app.listen(PORT, () => {
  console.log(`Servidor iniciado en puerto ${PORT}`);
});

function updateRealTime(player) {
  const startTime = Number(player.dataset.start || 0);

  if (!startTime) return;

  const currentSeconds = Math.floor(player.currentTime || 0);
  const realEmissionTime = new Date(startTime + currentSeconds * 1000);

  const formatted = realEmissionTime.toLocaleTimeString("es-VE", {
    timeZone: "America/Caracas",
    hour12: false
  });

  const clock = player.parentElement?.querySelector(".real-clock");
  if (clock) {
    clock.textContent = formatted;
  }
}

function renderActiveRecordings(list) {
  const activeContainer = document.getElementById("active");
  const activeCount = document.getElementById("activeCount");

  if (!activeContainer || !activeCount) return;

  activeCount.textContent = String(list.length);

  if (!list.length) {
    activeContainer.innerHTML = '<div class="empty">No hay emisoras activas</div>';
    return;
  }

  activeContainer.innerHTML = list
    .map(
      (item) => `
        <div class="list-item">
          <div class="station">📻 ${item.name}</div>
          <div class="file">Archivo: ${item.file}</div>
          <div class="start-info">Iniciado: ${new Date(item.started).toLocaleString("es-VE", { timeZone: "America/Caracas" })}</div>
          <button class="btn-stop" onclick="stopRecording('${item.name.replace(/'/g, "\\'")}', true)">
            <i class="fa-solid fa-circle-stop"></i>
            Detener
          </button>
        </div>
      `
    )
    .join("");
}

async function refreshActive() {
  try {
    const response = await fetch("/api/status");
    const list = await response.json();
    renderActiveRecordings(list || []);
  } catch (error) {
    console.error("Error al obtener estado:", error);
  }
}

async function loadFiles() {
  try {
    const response = await fetch("/api/files");
    const files = await response.json();

    const container = document.getElementById("files");
    if (!container) return;

    if (!files.length) {
      container.innerHTML = '<div class="empty">No existen grabaciones</div>';
      return;
    }

    let html = "";

    files
      .slice()
      .reverse()
      .forEach((file) => {
        const match = file.match(/^(.*?)_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})\.mp3$/);

        let timestamp = 0;
        let formattedDate = "Desconocido";

        if (match) {
          const [, stationName, year, month, day, hours, minutes, seconds] = match;
          timestamp = new Date(`${year}-${month}-${day}T${hours}:${minutes}:${seconds}-04:00`).getTime();
          formattedDate = `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
        }

        html += `
          <div class="list-item">
            <div class="station">📻 ${file}</div>
            <div class="start-info">Inicio grabación: ${formattedDate}</div>
            <audio controls preload="metadata" data-start="${timestamp}" ontimeupdate="updateRealTime(this)">
              <source src="/recordings/${file}" type="audio/mpeg" />
            </audio>
            <div class="live-time">
              Hora de emisión:
              <span class="real-clock">--:--:--</span>
            </div>
          </div>
        `;
      });

    container.innerHTML = html;
  } catch (error) {
    console.error("Error al cargar grabaciones:", error);
  }
}

async function startRecording({ automatic = false } = {}) {
  const nameInput = document.getElementById("name");
  const urlInput = document.getElementById("url");

  if (!nameInput || !urlInput) return;

  const url = urlInput.value.trim();
  let name = nameInput.value.trim();

  if (!name && /^https?:\/\//i.test(url)) {
    try {
      name = new URL(url).hostname.replace(/^www\./i, "");
    } catch {
      name = "emisora";
    }
  }

  if (!name || !url) {
    if (!automatic) {
      alert("Debes completar el nombre y la URL del stream");
    }
    return;
  }

  try {
    const response = await fetch("/api/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, url })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Error al iniciar la grabación");
    }

    nameInput.value = "";
    urlInput.value = "";
    await refreshActive();
    await loadFiles();
    if (!automatic) {
      alert(result.message);
    }
  } catch (error) {
    if (!automatic) {
      alert(error.message);
    } else {
      console.error("Error al iniciar la grabación automática:", error);
    }
  }
}

async function stopRecording(name = null, silent = false) {
  const targetName = name || document.getElementById("name")?.value.trim();

  if (!targetName) {
    alert("Debes indicar el nombre de la emisora a detener");
    return;
  }

  try {
    const response = await fetch("/api/stop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: targetName })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || "Error al detener la grabación");
    }

    if (!silent) {
      alert(result.message);
    }

    await refreshActive();
    await loadFiles();
  } catch (error) {
    alert(error.message);
  }
}

refreshActive();
loadFiles();
setInterval(refreshActive, 5000);
setInterval(loadFiles, 15000);

document.getElementById("url")?.addEventListener("change", () => {
  startRecording({ automatic: true });
});

// ---------- Enregistrement du service worker ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("/sw.js").catch(console.error)
  );
}

// ---------- Bouton « Installer l'application » ----------
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const btn = document.getElementById("btn-install");
  if (btn) btn.hidden = false;
});
document.addEventListener("click", async (e) => {
  if (e.target.id === "btn-install" && deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    e.target.hidden = true;
  }
});

// ---------- Indicateur en ligne / hors ligne ----------
function majEtat() {
  const el = document.getElementById("etat-reseau");
  if (!el) return;
  el.textContent = navigator.onLine ? "En ligne" : "Hors ligne";
  el.className = "badge " + (navigator.onLine ? "ok" : "off");
}
window.addEventListener("online", () => { majEtat(); synchroniser(); });
window.addEventListener("offline", majEtat);
document.addEventListener("DOMContentLoaded", () => { majEtat(); synchroniser(); });

// ---------- File d'attente hors-ligne (IndexedDB) ----------
function ouvrirDB() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("collecte", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("file", { keyPath: "client_id" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function mettreEnFile(item) {
  const db = await ouvrirDB();
  return new Promise((res, rej) => {
    const tx = db.transaction("file", "readwrite");
    tx.objectStore("file").put(item);
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
}
async function lireFile() {
  const db = await ouvrirDB();
  return new Promise((res, rej) => {
    const rq = db.transaction("file").objectStore("file").getAll();
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
}
async function retirerDeFile(id) {
  const db = await ouvrirDB();
  return new Promise((res) => {
    const tx = db.transaction("file", "readwrite");
    tx.objectStore("file").delete(id);
    tx.oncomplete = res;
  });
}

function construireFormData(item) {
  const fd = new FormData();
  for (const k of ["client_id", "quartier", "type_dechet", "description", "latitude", "longitude"]) {
    if (item[k] !== undefined && item[k] !== null) fd.append(k, item[k]);
  }
  if (item.photo) fd.append("photo", item.photo, "photo.jpg");
  return fd;
}

async function synchroniser() {
  if (!navigator.onLine) return 0;
  let envoyes = 0;
  for (const item of await lireFile()) {
    try {
      const r = await fetch("/api/signalements", { method: "POST", body: construireFormData(item) });
      if (r.ok) { await retirerDeFile(item.client_id); envoyes++; }
    } catch (_) { break; }
  }
  const info = document.getElementById("info-file");
  if (info) {
    const reste = (await lireFile()).length;
    info.textContent = reste ? `${reste} signalement(s) en attente d'envoi` : "";
  }
  return envoyes;
}

// ---------- Formulaire de signalement ----------
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("form-signal");
  if (!form) return;

  const msg = document.getElementById("msg");
  const gpsInfo = document.getElementById("gps-info");
  let coords = null;

  document.getElementById("btn-gps").addEventListener("click", () => {
    if (!navigator.geolocation) { gpsInfo.textContent = "GPS non disponible."; return; }
    gpsInfo.textContent = "Recherche de la position…";
    navigator.geolocation.getCurrentPosition(
      (p) => {
        coords = { lat: p.coords.latitude, lng: p.coords.longitude };
        gpsInfo.textContent = `Position : ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
      },
      () => { gpsInfo.textContent = "Position refusée ou indisponible."; },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const photoFile = f.get("photo");
    const item = {
      client_id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random(),
      quartier: f.get("quartier"),
      type_dechet: f.get("type_dechet"),
      description: f.get("description"),
      latitude: coords ? coords.lat : null,
      longitude: coords ? coords.lng : null,
      photo: photoFile && photoFile.size ? photoFile : null,
    };

    try {
      if (!navigator.onLine) throw new Error("hors ligne");
      const r = await fetch("/api/signalements", { method: "POST", body: construireFormData(item) });
      if (!r.ok) throw new Error("serveur");
      msg.textContent = "Signalement envoyé. Merci !";
      msg.className = "msg ok";
    } catch (_) {
      await mettreEnFile(item);
      msg.textContent = "Pas de réseau : signalement enregistré, il sera envoyé automatiquement.";
      msg.className = "msg warn";
    }
    form.reset();
    coords = null;
    gpsInfo.textContent = "";
    synchroniser();
  });
});

// ---------- Liste des signalements ----------
document.addEventListener("DOMContentLoaded", async () => {
  const cont = document.getElementById("liste");
  if (!cont) return;
  try {
    const data = await (await fetch("/api/signalements")).json();
    if (!data.length) { cont.innerHTML = "<p class='vide'>Aucun signalement pour le moment.</p>"; return; }
    cont.innerHTML = data.map((s) => `
      <article class="carte">
        <div class="ligne"><strong>${esc(s.quartier)}</strong>
          <span class="statut s-${s.statut.replace(/\s|é/g, "")}">${esc(s.statut)}</span></div>
        <div class="meta">${esc(s.type_dechet)} · ${esc(s.cree_le)}</div>
        ${s.description ? `<p>${esc(s.description)}</p>` : ""}
        ${s.photo ? `<img src="/uploads/${esc(s.photo)}" alt="Photo du dépôt" loading="lazy">` : ""}
        ${s.latitude ? `<a href="https://www.openstreetmap.org/?mlat=${s.latitude}&mlon=${s.longitude}#map=17/${s.latitude}/${s.longitude}" target="_blank" rel="noopener">Voir sur la carte</a>` : ""}
      </article>`).join("");
  } catch (_) {
    cont.innerHTML = "<p class='vide'>Impossible de charger la liste (hors ligne ?).</p>";
  }
});

// ---------- Planning ----------
document.addEventListener("DOMContentLoaded", async () => {
  const cont = document.getElementById("planning");
  if (!cont) return;
  try {
    const data = await (await fetch("/api/passages")).json();
    cont.innerHTML = data.map((p) => `
      <article class="carte ligne"><strong>${esc(p.quartier)}</strong>
      <span>${esc(p.jour)} à ${esc(p.heure)}</span></article>`).join("");
  } catch (_) {
    cont.innerHTML = "<p class='vide'>Planning indisponible.</p>";
  }
});

function esc(t) {
  return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

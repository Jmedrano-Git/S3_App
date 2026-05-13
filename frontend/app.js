const API = ''; // Mismo origen si servimos frontend desde el backend; usa 'http://localhost:3000' si los separas
const MAX_SIZE_MB = 5;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

const statusEl = document.getElementById('status');
const galleryEl = document.getElementById('gallery');
const fileInput = document.getElementById('file');
const uploadBtn = document.getElementById('uploadBtn');

function setStatus(msg, type = 'info') {
  statusEl.textContent = msg;
  statusEl.className = type;
}

uploadBtn.addEventListener('click', async () => {
  const file = fileInput.files[0];
  if (!file) return setStatus('Selecciona un archivo primero', 'error');

  if (!ALLOWED.includes(file.type))
    return setStatus('Tipo no permitido. Solo JPG, PNG o WEBP.', 'error');
  if (file.size > MAX_SIZE_MB * 1024 * 1024)
    return setStatus(`Archivo demasiado grande (máx ${MAX_SIZE_MB} MB)`, 'error');

  try {
    setStatus('Solicitando URL prefirmada...', 'info');

    // 1) Pedir presigned URL al backend
    const r1 = await fetch(`${API}/api/upload-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name,
        contentType: file.type,
        sizeBytes: file.size,
      }),
    });
    if (!r1.ok) {
      const err = await r1.json();
      return setStatus(`Error backend: ${err.error}`, 'error');
    }
    const { uploadUrl } = await r1.json();

    // 2) PUT directo del navegador a S3 (no pasa por el backend)
    setStatus('Subiendo a S3...', 'info');
    const r2 = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
    });
    if (!r2.ok) return setStatus(`Error subiendo a S3 (${r2.status})`, 'error');

    setStatus('✅ Subida completa', 'success');
    fileInput.value = '';
    loadGallery();
  } catch (e) {
    setStatus(`Error: ${e.message}`, 'error');
  }
});

async function loadGallery() {
  try {
    const res = await fetch(`${API}/api/images`);
    const items = await res.json();
    if (!items.length) {
      galleryEl.innerHTML = '<p class="hint">No hay imágenes todavía.</p>';
      return;
    }
    galleryEl.innerHTML = items.map(i => `
      <div class="card">
        <img src="${i.url}" alt="${i.key}" loading="lazy">
        <div class="card-info">
          <small>${(i.size / 1024).toFixed(1)} KB</small>
          <button class="del-btn" data-key="${encodeURIComponent(i.key)}">Eliminar</button>
        </div>
      </div>
    `).join('');

    document.querySelectorAll('.del-btn').forEach(b => {
      b.addEventListener('click', () => del(b.dataset.key));
    });
  } catch (e) {
    galleryEl.innerHTML = `<p class="error">Error cargando galería: ${e.message}</p>`;
  }
}

async function del(encodedKey) {
  if (!confirm('¿Eliminar esta imagen?')) return;
  const r = await fetch(`${API}/api/images/${encodedKey}`, { method: 'DELETE' });
  if (r.ok) {
    setStatus('Imagen eliminada', 'success');
    loadGallery();
  } else {
    setStatus('Error al eliminar', 'error');
  }
}

loadGallery();

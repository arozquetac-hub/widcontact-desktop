'use strict';

const status = document.getElementById('status');
const track = document.getElementById('track');
const fill = document.getElementById('fill');
const detail = document.getElementById('detail');
const version = new URLSearchParams(location.search).get('version') || '';
detail.textContent = version ? `Versión ${version}` : '';

function progress(percent) {
  track.classList.remove('indeterminate');
  track.setAttribute('aria-valuenow', String(percent));
  fill.style.width = `${percent}%`;
}

window.widcontactSplash?.onStatus(update => {
  if (update.phase === 'checking') status.textContent = 'Buscando actualizaciones…';
  if (update.phase === 'opening') status.textContent = 'Abriendo tu estudio…';
  if (update.phase === 'downloading') {
    if (update.version) detail.textContent = `Versión ${version} → ${update.version}`;
    status.textContent = `Descargando la nueva versión… ${update.percent || 0}%`;
    progress(update.percent || 0);
  }
  if (update.phase === 'installing') {
    status.textContent = 'Instalando la actualización…';
    detail.textContent = 'WidContact se reiniciará en un momento.';
    progress(100);
  }
});

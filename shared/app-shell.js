import { initUploadButton } from './upload-button.js?v=20260828-v2-filename-fix-2';

const config = window.FLIGHT_CANVAS_CONFIG || { appId: 'sillage', projectName: 'Sillage du Ciel', canvasMode: 'grid', logoMode: 'svg', features: {} };
document.documentElement.classList.add('flight-canvas-loading');

async function loadScript(src) {
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.body.append(script);
  });
}

const response = await fetch('../shared/shell.html?v=20260831-tag-selection-controls');
if (!response.ok) throw new Error(`Shared shell failed: ${response.status}`);
document.body.innerHTML = (await response.text()).replaceAll('Sillage du Ciel', config.projectName);
document.body.dataset.canvasMode = config.canvasMode;
document.body.dataset.appId = config.appId || config.canvasMode;
document.body.dataset.canvasSizeEditable = String(config.features?.editableCanvasSize === true);

if (config.features?.alignment !== true) document.querySelector('#calque-align-control')?.remove();
if (config.features?.editableCanvasSize !== true) {
  document.querySelector('#canvas-size-edit')?.remove();
  document.querySelector('#canvas-size-editor')?.remove();
}
if (config.features?.backgroundMedia !== true) {
  document.querySelector('#app-style-extension')?.remove();
  document.querySelector('#app-background-settings')?.remove();
}

if (config.canvasMode === 'freeform' && config.features?.backgroundMedia !== false) {
  const extension = document.querySelector('#app-style-extension');
  extension.innerHTML = `
    <div class="preview-control calque-media-mode-control">
      <span class="calque-media-label">&#24213;&#23618;<br />&#23186;&#20307;</span>
      <div class="calque-media-choice frame-shell" role="group" aria-label="&#24213;&#23618;&#23186;&#20307;">
        <div class="calque-upload-embed" id="calque-upload-button-host" title="&#24213;&#23618;&#23186;&#20307;&#36873;&#25321;"></div>
      </div>
    </div>`;
  const host = document.querySelector('#calque-upload-button-host');
  const mediaChoice = extension.querySelector('.calque-media-choice');
  document.querySelector('#app-background-settings').replaceChildren();
  mediaChoice.insertAdjacentHTML('beforeend', `<div class="calque-route-settings"><label class="calque-route-setting"><span class="inspector-label">&#26426;&#22330;&#21517;&#31216;</span><div class="inspector-actions segmented-choice" data-background-choice="airportLabelMode"><button data-value="chinese" type="button">&#20013;&#25991;</button><button data-value="iata" type="button">&#19977;&#23383;&#30721;</button><button class="active-choice" data-value="both" type="button">&#20013;&#25991; + &#19977;&#23383;&#30721;</button></div></label><label class="calque-route-setting"><span class="inspector-label">&#26426;&#22330;&#21517;&#29260;</span><div class="inspector-actions segmented-choice" data-background-choice="airportNameplateMode"><button class="active-choice" data-value="hanging" type="button">&#24748;&#25346;&#22312;&#19978;&#26041;</button><button data-value="self" type="button">&#33258;&#36523;</button><button data-value="none" type="button">&#19981;&#26174;&#31034;</button></div></label><label class="calque-route-setting"><span class="inspector-label">&#39640;&#20142;&#33322;&#32447;&#65288;&#26368;&#22810; 3 &#26465;&#65289;</span><input class="inspector-input" id="calque-background-highlights" type="text" maxlength="47" placeholder="PEK-SHA;PVG-CAN" /></label></div><div class="calque-background-actions"><button id="calque-background-reset" class="calque-background-reset" type="button">&#8599; &#37325;&#32622;&#35270;&#35282;</button><button id="calque-background-confirm" class="calque-background-confirm" type="button">&#30830;&#23450;&#25490;&#29256; ^</button></div>`);
  const settings = mediaChoice;
  const setBackgroundEditing = (active) => {
    const expanded = Boolean(active);
    mediaChoice.classList.toggle('expanded', expanded);
    host.querySelectorAll('.calque-background-drawer-toggle').forEach((button) => { button.hidden = expanded; });
    document.body.classList.toggle('calque-background-editing', expanded);
    window.dispatchEvent(new CustomEvent('calque-background-editing', { detail: { active: expanded } }));
  };
  mediaChoice.addEventListener('pointerdown', () => setBackgroundEditing(true));
  const control = initUploadButton(host, {
    onModeChange: (mode) => { setBackgroundEditing(true); window.dispatchEvent(new CustomEvent('calque-media-change', { detail: { mode } })); },
    onFile: (file, inferredName) => {
      if (!file) return;
      const imageName = file.name || inferredName || '';
      window.dispatchEvent(new CustomEvent('calque-media-change', { detail: { mode: 'image', imageName } }));
      const reader = new FileReader();
      reader.onload = () => window.dispatchEvent(new CustomEvent('calque-media-change', { detail: { mode: 'image', imageData: reader.result, imageName } }));
      reader.readAsDataURL(file);
    }
  });
  const syncRouteSettings = (media) => {
    const mapSettings = media?.mapSettings || {};
    settings.querySelectorAll('[data-background-choice]').forEach((group) => {
      const fallback = group.dataset.backgroundChoice === 'airportLabelMode' ? 'both' : 'hanging';
      const value = mapSettings[group.dataset.backgroundChoice] || fallback;
      group.querySelectorAll('button[data-value]').forEach((button) => button.classList.toggle('active-choice', button.dataset.value === value));
    });
    const highlights = settings.querySelector('#calque-background-highlights');
    if (highlights) highlights.value = mapSettings.highlightRoutes || '';
  };
  window.addEventListener('calque-media-restored', (event) => {
    const media = event.detail || {};
    if (media.mode === 'image' && (media.imageData || media.imageName)) control.setImageState(media);
    syncRouteSettings(media);
  });
  host.querySelectorAll('.route-content, .plane-content').forEach((content) => content.insertAdjacentHTML('beforeend', `<button class="calque-background-drawer-toggle" type="button" aria-label="&#25171;&#24320;&#24213;&#23618;&#23186;&#20307;&#35774;&#32622;"><i aria-hidden="true"></i></button>`));
  let lastTheme = '', lastAccent = '', lastMediaKey = '';
  const syncAppearance = () => {
    const preview = document.querySelector('#canvas-preview') || document.querySelector('.canvas-preview');
    const dark = preview?.classList.contains('theme-dark') || (!preview?.classList.contains('theme-light') && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    const theme = dark ? 'dark' : 'light';
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    if (theme !== lastTheme) { lastTheme = theme; control.setTheme(theme); }
    if (/^#[0-9a-f]{6}$/i.test(accent) && accent !== lastAccent) { lastAccent = accent; control.setRouteColor(accent); }
    control.setFlightCount(Number.parseInt(document.documentElement.dataset.flightCount || '0', 10) || 0);
    const media = window.__calqueMediaState;
    const mediaMode = document.documentElement.dataset.calqueMediaMode || media?.mode || '';
    const imageName = document.documentElement.dataset.calqueImageName || media?.imageName || '';
    const imageData = media?.imageData || '';
    const mediaKey = mediaMode === 'image' && (imageName || imageData) ? `${imageName}|${imageData.length}` : '';
    if (mediaKey && mediaKey !== lastMediaKey) { lastMediaKey = mediaKey; control.setImageState({ name: imageName, imageData }); }
  };
  syncAppearance();
  window.setInterval(syncAppearance, 500);
  settings.querySelectorAll('[data-background-choice]').forEach((group) => group.addEventListener('click', (event) => { const button = event.target.closest('button[data-value]'); if (!button) return; group.querySelectorAll('button').forEach((item) => item.classList.toggle('active-choice', item === button)); window.dispatchEvent(new CustomEvent('calque-background-update', { detail: { key: group.dataset.backgroundChoice, value: button.dataset.value } })); }));
  settings.querySelector('#calque-background-highlights').addEventListener('input', (event) => window.dispatchEvent(new CustomEvent('calque-background-update', { detail: { key: 'highlightRoutes', value: event.target.value } })));
  settings.querySelector('#calque-background-reset').addEventListener('click', () => window.dispatchEvent(new CustomEvent('calque-background-update', { detail: { key: 'resetView' } })));
  const confirmLayout = settings.querySelector('#calque-background-confirm');
  confirmLayout.addEventListener('pointerdown', (event) => event.stopPropagation());
  confirmLayout.addEventListener('click', () => setBackgroundEditing(false));
  host.querySelectorAll('.calque-background-drawer-toggle').forEach((button) => {
    button.addEventListener('pointerdown', (event) => event.stopPropagation());
    button.addEventListener('click', () => setBackgroundEditing(true));
  });
}

try {
  await loadScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js');
  await loadScript('https://unpkg.com/leaflet-polylinedecorator@1.6.0/dist/leaflet.polylineDecorator.js');
  await loadScript('../assets/minimal_basemap.js');
  await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
  await loadScript('../assets/html-to-image.js');
  await import('./runtime.js?v=20260901-nameplate-panel-height');
  await window.__flightCanvasInitialization;
} finally {
  document.documentElement.classList.remove('flight-canvas-loading');
}

const canvas = document.getElementById("drawing-board");
const context = canvas.getContext("2d");
const colorControl = document.getElementById("color-control");
const colorButton = document.getElementById("color-button");
const colorPopover = document.getElementById("color-popover");
const hexColorInput = document.getElementById("hex-color");
const colorOptionButtons = document.querySelectorAll(".color-option");
const sizeInput = document.getElementById("pen-size");
const sizeValue = document.getElementById("size-value");
const modeControl = document.getElementById("mode-control");
const modeButton = document.getElementById("mode-button");
const modeMenu = document.getElementById("mode-menu");
const modeOptionButtons = document.querySelectorAll("[data-brush-mode]");
const importButton = document.getElementById("import-button");
const imageUpload = document.getElementById("image-upload");
const imageControlsLayer = document.getElementById("image-controls-layer");
const clearButton = document.getElementById("clear-button");
const clearControl = document.getElementById("clear-control");
const clearMenu = document.getElementById("clear-menu");
const clearDrawingButton = document.getElementById("clear-drawing-button");
const clearAllButton = document.getElementById("clear-all-button");
const saveButton = document.getElementById("save-button");
const gridToggleInput = document.getElementById("grid-toggle");
const textEditor = document.getElementById("text-editor");
const mapToggleButton = document.getElementById("map-toggle");
const mapPanel = document.getElementById("map-panel");
const mapPreviewCanvas = document.getElementById("map-preview-canvas");
const mapSearchForm = document.getElementById("map-search-form");
const mapSearchInput = document.getElementById("map-search-input");
const mapSearchResultsElement = document.getElementById("map-search-results");
const mapStyleButtons = document.querySelectorAll("[data-map-style]");
const mapZoomInButton = document.getElementById("map-zoom-in");
const mapZoomOutButton = document.getElementById("map-zoom-out");
const mapAddButton = document.getElementById("map-add-button");
const mapCloseButton = document.getElementById("map-close-button");
const mapStatus = document.getElementById("map-status");

const images = [];
const textLayers = [];
const strokes = [];
const undoStack = [];
const maxUndoSteps = 40;
const gridSpacing = 36;
const gridDotOpacity = 0.62;
const textFontFamily = "\"Permanent Marker\", \"Comic Sans MS\", cursive";
const textLineHeight = 1.18;
const defaultTextScreenSize = 54;
const minTextFontSize = 8;
const maxTextFontSize = 360;
const view = {
  scale: 1,
  offsetX: 0,
  offsetY: 0
};
const minZoom = 0.2;
const maxZoom = 6;
const brushModes = {
  line: "line",
  dots: "dots",
  snap: "snap",
  text: "text"
};
const brushModeLabels = {
  [brushModes.line]: "Pen",
  [brushModes.dots]: "Dot",
  [brushModes.snap]: "Snap",
  [brushModes.text]: "Text"
};
const tileSize = 256;
const minMapZoom = 2;
const maxMapZoom = 18;
const defaultMapZoom = 3;
const mapSnapshotWidth = 720;
const mapSnapshotHeight = 460;
const mapStyles = {
  street: {
    label: "OSM",
    attribution: "© OpenStreetMap contributors",
    filter: "none",
    tileUrl: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
  },
  mono: {
    label: "B/W",
    attribution: "© OpenStreetMap contributors",
    filter: "grayscale(1) contrast(1.08)",
    tileUrl: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
  },
  satellite: {
    label: "Satellite",
    attribution: "Tiles © Esri",
    filter: "none",
    tileUrl: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`
  }
};

let isDrawing = false;
let isPanning = false;
let isColorPickerOpen = false;
let isGridVisible = false;
let isAddingText = false;
let activePointerId = null;
let panPointerId = null;
let currentStroke = null;
let activeImageAction = null;
let activeTextAction = null;
let activeImageId = null;
let activeTextId = null;
let editingTextId = null;
let textEditorWorldPosition = null;
let lastX = 0;
let lastY = 0;
let penColor = cssThemeColor("--text") || "#111111";
let penMode = brushModes.line;
let dotGrowthFrame = null;
let lastDotGrowthTime = 0;
let nextImageId = 1;
let nextTextId = 1;
let isMapPickerOpen = false;
let activeMapPointerId = null;
let activeMapLayerPointerId = null;
let mapRenderToken = 0;
let mapDragStart = null;
let mapLayerDragStart = null;
let mapSearchResults = [];
let mapSearchDebounce = null;
let mapSearchController = null;
let colorPickerCloseTimer = null;
const tileCache = new Map();
const mapState = {
  style: "street",
  centerLat: 0,
  centerLon: 0,
  zoom: defaultMapZoom
};

function updateColorPreview() {
  document.documentElement.style.setProperty("--pen-preview", penColor);
  hexColorInput.value = penColor;

  colorOptionButtons.forEach((button) => {
    button.classList.toggle("is-selected", colorOptionValue(button) === penColor);
  });
}

function normalizeHexColor(value) {
  const trimmedValue = String(value || "").trim();
  const shortHexMatch = trimmedValue.match(/^#?([0-9a-f]{3})$/i);
  const fullHexMatch = trimmedValue.match(/^#?([0-9a-f]{6})$/i);

  if (shortHexMatch) {
    return `#${shortHexMatch[1].split("").map((character) => character + character).join("")}`.toLowerCase();
  }

  if (fullHexMatch) {
    return `#${fullHexMatch[1]}`.toLowerCase();
  }

  return null;
}

function normalizeRgbColor(value) {
  const colorValue = String(value || "").trim();
  const commaRgbMatch = colorValue.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  const spaceRgbMatch = colorValue.match(/^rgba?\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)/i);
  const rgbMatch = commaRgbMatch || spaceRgbMatch;

  if (!rgbMatch) {
    return null;
  }

  const channels = rgbMatch.slice(1, 4).map((channel) => Math.round(Number(channel)));

  if (channels.some((channel) => !Number.isFinite(channel))) {
    return null;
  }

  return `#${channels.map((channel) => clamp(channel, 0, 255).toString(16).padStart(2, "0")).join("")}`;
}

function normalizeCssColor(value) {
  return normalizeHexColor(value) || normalizeRgbColor(value);
}

function cssThemeColor(variableName) {
  return normalizeCssColor(getComputedStyle(document.documentElement).getPropertyValue(variableName));
}

function hexToRgba(color, alpha) {
  const normalizedColor = normalizeCssColor(color);
  const safeAlpha = Math.min(Math.max(alpha, 0), 1);

  if (!normalizedColor) {
    return `rgba(0, 0, 0, ${safeAlpha})`;
  }

  const red = Number.parseInt(normalizedColor.slice(1, 3), 16);
  const green = Number.parseInt(normalizedColor.slice(3, 5), 16);
  const blue = Number.parseInt(normalizedColor.slice(5, 7), 16);

  return `rgba(${red}, ${green}, ${blue}, ${safeAlpha})`;
}

function cssThemeRgba(variableName, alpha) {
  return hexToRgba(cssThemeColor(variableName), alpha);
}

function colorOptionValue(button) {
  const buttonStyles = getComputedStyle(button);

  return normalizeCssColor(buttonStyles.getPropertyValue("--option-color")) ||
    normalizeCssColor(buttonStyles.backgroundColor) ||
    normalizeCssColor(button.dataset.color);
}

function syncColorOptions() {
  colorOptionButtons.forEach((button) => {
    const optionColor = colorOptionValue(button);

    if (optionColor) {
      button.dataset.color = optionColor;
    }
  });
}

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

function updateRangeProgress(input) {
  const minimum = Number(input.min) || 0;
  const maximum = Number(input.max) || 100;
  const value = Number(input.value);
  const progress = maximum === minimum ? 0 : ((value - minimum) / (maximum - minimum)) * 100;

  input.style.setProperty("--range-progress", `${clamp(progress, 0, 100)}%`);
}

function setMapStatus(message = "") {
  mapStatus.textContent = message;
}

function mapStyle() {
  return mapStyles[mapState.style] || mapStyles.street;
}

function cloneMapState(state = mapState) {
  return {
    style: state.style,
    centerLat: state.centerLat,
    centerLon: state.centerLon,
    zoom: state.zoom
  };
}

function mapSnapshot() {
  return cloneMapState(mapState);
}

function longitudeToTileX(longitude, zoom) {
  return ((longitude + 180) / 360) * (2 ** zoom);
}

function latitudeToTileY(latitude, zoom) {
  const latitudeRadians = clamp(latitude, -85.05112878, 85.05112878) * Math.PI / 180;

  return (1 - Math.log(Math.tan(latitudeRadians) + 1 / Math.cos(latitudeRadians)) / Math.PI) / 2 * (2 ** zoom);
}

function tileXToLongitude(tileX, zoom) {
  return tileX / (2 ** zoom) * 360 - 180;
}

function tileYToLatitude(tileY, zoom) {
  const mercator = Math.PI * (1 - 2 * tileY / (2 ** zoom));

  return Math.atan(Math.sinh(mercator)) * 180 / Math.PI;
}

function wrappedTileX(tileX, zoom) {
  const tileCount = 2 ** zoom;

  return ((tileX % tileCount) + tileCount) % tileCount;
}

function isValidTileY(tileY, zoom) {
  return tileY >= 0 && tileY < 2 ** zoom;
}

function mapCenterPixel(state = mapState) {
  return {
    x: longitudeToTileX(state.centerLon, state.zoom) * tileSize,
    y: latitudeToTileY(state.centerLat, state.zoom) * tileSize
  };
}

function updateMapStateCenterFromPixel(state, pixelX, pixelY, zoom = state.zoom) {
  state.centerLon = tileXToLongitude(pixelX / tileSize, zoom);
  state.centerLat = clamp(tileYToLatitude(pixelY / tileSize, zoom), -85.05112878, 85.05112878);
}

function updateMapCenterFromPixel(pixelX, pixelY, zoom = mapState.zoom) {
  updateMapStateCenterFromPixel(mapState, pixelX, pixelY, zoom);
}

function mapTileCacheKey(styleKey, zoom, tileX, tileY) {
  return `${styleKey}:${zoom}:${tileX}:${tileY}`;
}

function mapTileUrls(style, zoom, tileX, tileY) {
  if (style.tileUrls) {
    return style.tileUrls.map((tileUrl) => tileUrl(zoom, tileX, tileY));
  }

  return [style.tileUrl(zoom, tileX, tileY)];
}

function loadMapTile(styleKey, zoom, tileX, tileY) {
  if (!isValidTileY(tileY, zoom)) {
    return Promise.resolve(null);
  }

  const style = mapStyles[styleKey] || mapStyles.street;
  const safeTileX = wrappedTileX(tileX, zoom);
  const cacheKey = mapTileCacheKey(styleKey, zoom, safeTileX, tileY);
  const cachedTile = tileCache.get(cacheKey);

  if (cachedTile?.image) {
    return Promise.resolve(cachedTile.image);
  }

  if (cachedTile?.promise) {
    return cachedTile.promise;
  }

  const image = new Image();
  const tileRecord = {};
  const urls = mapTileUrls(style, zoom, safeTileX, tileY);
  let activeTileUrlIndex = 0;

  function tryTileUrl(urlIndex = 0) {
    if (urlIndex >= urls.length) {
      tileCache.delete(cacheKey);
      return;
    }

    activeTileUrlIndex = urlIndex;
    image.src = urls[urlIndex];
  }

  image.crossOrigin = "anonymous";
  tileRecord.promise = new Promise((resolve) => {
    image.addEventListener("load", () => {
      tileRecord.image = image;
      resolve(image);
    }, { once: true });

    image.addEventListener("error", () => {
      if (activeTileUrlIndex < urls.length - 1) {
        tryTileUrl(activeTileUrlIndex + 1);
        return;
      }

      tileCache.delete(cacheKey);
      resolve(null);
    });
  });

  tileCache.set(cacheKey, tileRecord);
  tryTileUrl();

  return tileRecord.promise;
}

function mapTilesForViewport(state, width, height) {
  const centerPixel = mapCenterPixel(state);
  const topLeftX = centerPixel.x - width / 2;
  const topLeftY = centerPixel.y - height / 2;
  const startTileX = Math.floor(topLeftX / tileSize);
  const endTileX = Math.floor((topLeftX + width) / tileSize);
  const startTileY = Math.floor(topLeftY / tileSize);
  const endTileY = Math.floor((topLeftY + height) / tileSize);
  const tiles = [];

  for (let tileX = startTileX; tileX <= endTileX; tileX++) {
    for (let tileY = startTileY; tileY <= endTileY; tileY++) {
      tiles.push({
        x: Math.round(tileX * tileSize - topLeftX),
        y: Math.round(tileY * tileSize - topLeftY),
        tileX,
        tileY
      });
    }
  }

  return tiles;
}

function drawMapAttribution(targetContext, width, height, styleKey) {
  const attribution = (mapStyles[styleKey] || mapStyles.street).attribution;

  targetContext.save();
  targetContext.font = "12px system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif";
  const textWidth = targetContext.measureText(attribution).width;
  const left = Math.max(8, width - textWidth - 14);
  const top = height - 24;

  targetContext.fillStyle = "rgba(255, 255, 255, 0.82)";
  targetContext.fillRect(left - 4, top - 2, textWidth + 8, 18);
  targetContext.fillStyle = "#17202a";
  targetContext.fillText(attribution, left, height - 10);
  targetContext.restore();
}

async function drawMapToCanvas(targetCanvas, state, options = {}) {
  const width = targetCanvas.width;
  const height = targetCanvas.height;
  const targetContext = targetCanvas.getContext("2d");
  const style = mapStyles[state.style] || mapStyles.street;
  const tiles = mapTilesForViewport(state, width, height);
  const loadedTiles = await Promise.all(tiles.map(async (tile) => ({
    ...tile,
    image: await loadMapTile(state.style, state.zoom, tile.tileX, tile.tileY)
  })));

  if (options.isStale?.()) {
    return null;
  }

  const hasLoadedTile = loadedTiles.some((tile) => tile.image);

  targetContext.save();
  targetContext.fillStyle = "#f8fafc";
  targetContext.fillRect(0, 0, width, height);

  if (!hasLoadedTile) {
    targetContext.fillStyle = "#17202a";
    targetContext.font = "700 16px system-ui, -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif";
    targetContext.textAlign = "center";
    targetContext.fillText("Map tiles unavailable", width / 2, height / 2);
    targetContext.restore();
    return false;
  }

  targetContext.filter = style.filter;

  loadedTiles.forEach((tile) => {
    if (tile.image) {
      targetContext.drawImage(tile.image, tile.x, tile.y, tileSize, tileSize);
    }
  });

  targetContext.filter = "none";
  drawMapAttribution(targetContext, width, height, state.style);
  targetContext.restore();

  return true;
}

function createMapSourceCanvas() {
  const mapCanvas = document.createElement("canvas");

  mapCanvas.width = mapSnapshotWidth;
  mapCanvas.height = mapSnapshotHeight;

  return mapCanvas;
}

async function renderMapLayerSource(imageLayer) {
  if (!imageLayer?.map) {
    return false;
  }

  const renderToken = (imageLayer.mapRenderToken || 0) + 1;
  const mapCanvas = createMapSourceCanvas();

  imageLayer.mapRenderToken = renderToken;
  const rendered = await drawMapToCanvas(mapCanvas, cloneMapState(imageLayer.map), {
    isStale: () => imageLayer.mapRenderToken !== renderToken
  });

  if (!rendered) {
    return rendered;
  }

  mapCanvas.toDataURL("image/png");
  imageLayer.image = mapCanvas;
  renderCanvas();

  return true;
}

function resizeMapPreviewCanvas() {
  const bounds = mapPreviewCanvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(bounds.width));
  const height = Math.max(1, Math.round(bounds.height));

  if (mapPreviewCanvas.width !== width || mapPreviewCanvas.height !== height) {
    mapPreviewCanvas.width = width;
    mapPreviewCanvas.height = height;
  }
}

async function renderMapPreview(message = "") {
  if (!isMapPickerOpen) {
    return;
  }

  resizeMapPreviewCanvas();
  setMapStatus(message || "Loading map...");
  const renderToken = ++mapRenderToken;
  const rendered = await drawMapToCanvas(mapPreviewCanvas, mapSnapshot(), {
    isStale: () => renderToken !== mapRenderToken
  });

  if (rendered) {
    setMapStatus("");
  } else if (rendered === false) {
    setMapStatus("Map tiles unavailable");
  }
}

function isTextField(target) {
  return target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLInputElement && ["search", "text"].includes(target.type));
}

function setPenColor(color) {
  const normalizedColor = normalizeCssColor(color);

  if (!normalizedColor) {
    return;
  }

  penColor = normalizedColor;
  updateColorPreview();
}

function openColorPicker() {
  closeClearMenu();
  closeBrushModeMenu();
  clearTimeout(colorPickerCloseTimer);
  isColorPickerOpen = true;
  colorPopover.hidden = false;
  colorButton.setAttribute("aria-expanded", "true");
}

function closeColorPicker() {
  clearTimeout(colorPickerCloseTimer);
  isColorPickerOpen = false;
  colorPopover.hidden = true;
  colorButton.setAttribute("aria-expanded", "false");
}

function closeColorPickerSoon() {
  clearTimeout(colorPickerCloseTimer);
  colorPickerCloseTimer = setTimeout(closeColorPicker, 220);
}

function toggleColorPicker() {
  if (isColorPickerOpen) {
    closeColorPicker();
  } else {
    openColorPicker();
  }
}

function openClearMenu() {
  closeBrushModeMenu();
  closeColorPicker();
  clearMenu.hidden = false;
  clearButton.setAttribute("aria-expanded", "true");
}

function closeClearMenu() {
  clearMenu.hidden = true;
  clearButton.setAttribute("aria-expanded", "false");
}

function toggleClearMenu() {
  if (clearMenu.hidden) {
    openClearMenu();
  } else {
    closeClearMenu();
  }
}

function updateMapStyleButtons() {
  mapStyleButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.mapStyle === mapState.style));
  });
}

function openMapPicker() {
  stopAddingText();
  commitTextEditor();
  closeColorPicker();
  closeClearMenu();
  isMapPickerOpen = true;
  mapPanel.hidden = false;
  mapToggleButton.setAttribute("aria-expanded", "true");
  updateMapStyleButtons();
  renderMapPreview();
}

function closeMapPicker() {
  isMapPickerOpen = false;
  activeMapPointerId = null;
  mapDragStart = null;
  hideMapSearchResults();

  if (mapSearchController) {
    mapSearchController.abort();
    mapSearchController = null;
  }

  mapPanel.hidden = true;
  mapPreviewCanvas.classList.remove("is-panning");
  mapToggleButton.setAttribute("aria-expanded", "false");
}

function toggleMapPicker() {
  if (isMapPickerOpen) {
    closeMapPicker();
  } else {
    openMapPicker();
  }
}

function mapPreviewPosition(event) {
  const bounds = mapPreviewCanvas.getBoundingClientRect();

  return {
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top
  };
}

function setMapStateZoom(state, nextZoom, anchorPosition = null, viewportWidth = mapSnapshotWidth, viewportHeight = mapSnapshotHeight) {
  const currentZoom = state.zoom;
  const zoom = clamp(Math.round(nextZoom), minMapZoom, maxMapZoom);

  if (zoom === currentZoom) {
    return false;
  }

  if (anchorPosition) {
    const centerPixel = mapCenterPixel(state);
    const anchorPixelX = centerPixel.x + anchorPosition.x - viewportWidth / 2;
    const anchorPixelY = centerPixel.y + anchorPosition.y - viewportHeight / 2;
    const anchorLongitude = tileXToLongitude(anchorPixelX / tileSize, currentZoom);
    const anchorLatitude = tileYToLatitude(anchorPixelY / tileSize, currentZoom);

    state.zoom = zoom;
    updateMapStateCenterFromPixel(
      state,
      longitudeToTileX(anchorLongitude, zoom) * tileSize - anchorPosition.x + viewportWidth / 2,
      latitudeToTileY(anchorLatitude, zoom) * tileSize - anchorPosition.y + viewportHeight / 2,
      zoom
    );
  } else {
    state.zoom = zoom;
  }

  return true;
}

function setMapZoom(nextZoom, anchorPosition = null) {
  if (setMapStateZoom(mapState, nextZoom, anchorPosition, mapPreviewCanvas.width, mapPreviewCanvas.height)) {
    renderMapPreview();
  }
}

function startMapPreviewPan(event) {
  if (event.button !== undefined && event.button !== 0) {
    return;
  }

  event.preventDefault();
  const centerPixel = mapCenterPixel();

  activeMapPointerId = event.pointerId;
  mapDragStart = {
    x: event.clientX,
    y: event.clientY,
    centerPixelX: centerPixel.x,
    centerPixelY: centerPixel.y
  };
  mapPreviewCanvas.classList.add("is-panning");
  mapPreviewCanvas.setPointerCapture(event.pointerId);
}

function updateMapPreviewPan(event) {
  if (event.pointerId !== activeMapPointerId || !mapDragStart) {
    return;
  }

  event.preventDefault();
  updateMapCenterFromPixel(
    mapDragStart.centerPixelX - (event.clientX - mapDragStart.x),
    mapDragStart.centerPixelY - (event.clientY - mapDragStart.y)
  );
  renderMapPreview();
}

function finishMapPreviewPan(event) {
  if (event.pointerId !== activeMapPointerId) {
    return;
  }

  if (mapPreviewCanvas.hasPointerCapture?.(event.pointerId)) {
    mapPreviewCanvas.releasePointerCapture(event.pointerId);
  }

  activeMapPointerId = null;
  mapDragStart = null;
  mapPreviewCanvas.classList.remove("is-panning");
}

function startMapLayerPan(event, imageLayer) {
  if (event.button !== undefined && event.button !== 0) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  const centerPixel = mapCenterPixel(imageLayer.map);

  activeImageId = imageLayer.id;
  activeTextId = null;
  activeMapLayerPointerId = event.pointerId;
  mapLayerDragStart = {
    imageId: imageLayer.id,
    x: event.clientX,
    y: event.clientY,
    centerPixelX: centerPixel.x,
    centerPixelY: centerPixel.y,
    sourceWidth: imageLayer.image.width || mapSnapshotWidth,
    sourceHeight: imageLayer.image.height || mapSnapshotHeight,
    screenWidth: imageLayer.width * view.scale,
    screenHeight: imageLayer.height * view.scale,
    rotation: imageLayer.rotation || 0
  };
  event.target.setPointerCapture(event.pointerId);
}

function updateMapLayerPan(event) {
  if (event.pointerId !== activeMapLayerPointerId || !mapLayerDragStart) {
    return;
  }

  const imageLayer = findImageById(mapLayerDragStart.imageId);

  if (!imageLayer?.map) {
    activeMapLayerPointerId = null;
    mapLayerDragStart = null;
    return;
  }

  event.preventDefault();
  const deltaX = event.clientX - mapLayerDragStart.x;
  const deltaY = event.clientY - mapLayerDragStart.y;
  const cos = Math.cos(-mapLayerDragStart.rotation);
  const sin = Math.sin(-mapLayerDragStart.rotation);
  const localDeltaX = deltaX * cos - deltaY * sin;
  const localDeltaY = deltaX * sin + deltaY * cos;
  const sourceDeltaX = localDeltaX * (mapLayerDragStart.sourceWidth / mapLayerDragStart.screenWidth);
  const sourceDeltaY = localDeltaY * (mapLayerDragStart.sourceHeight / mapLayerDragStart.screenHeight);

  updateMapStateCenterFromPixel(
    imageLayer.map,
    mapLayerDragStart.centerPixelX - sourceDeltaX,
    mapLayerDragStart.centerPixelY - sourceDeltaY
  );
  renderMapLayerSource(imageLayer);
}

function finishMapLayerPan(event) {
  if (event.pointerId !== activeMapLayerPointerId) {
    return;
  }

  if (event.target.hasPointerCapture?.(event.pointerId)) {
    event.target.releasePointerCapture(event.pointerId);
  }

  activeMapLayerPointerId = null;
  mapLayerDragStart = null;
}

function toggleMapLayerPan(imageLayer) {
  if (!imageLayer?.map) {
    return;
  }

  imageLayer.mapPanEnabled = !imageLayer.mapPanEnabled;
  activeImageId = imageLayer.id;
  activeTextId = null;
  renderCanvas();
}

function zoomMapLayer(imageLayer, direction) {
  if (!imageLayer?.map) {
    return;
  }

  const zoomDelta = direction === "in" ? 1 : -1;

  activeImageId = imageLayer.id;
  activeTextId = null;
  if (setMapStateZoom(
    imageLayer.map,
    imageLayer.map.zoom + zoomDelta,
    null,
    imageLayer.image.width || mapSnapshotWidth,
    imageLayer.image.height || mapSnapshotHeight
  )) {
    renderMapLayerSource(imageLayer);
  }
}

function updateCanvasCursor() {
  canvas.classList.toggle("is-panning", isPanning);
  canvas.classList.toggle("is-adding-text", isAddingText || isTextEditorOpen());
}

function isTextEditorOpen() {
  return !textEditor.hidden;
}

function resizeCanvas() {
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.floor(window.innerWidth * pixelRatio);
  canvas.height = Math.floor(window.innerHeight * pixelRatio);
  canvas.style.width = `${window.innerWidth}px`;
  canvas.style.height = `${window.innerHeight}px`;
  renderCanvas();
}

function pointerPosition(event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top
  };
}

function screenToWorld(point) {
  return {
    x: (point.x - view.offsetX) / view.scale,
    y: (point.y - view.offsetY) / view.scale
  };
}

function worldToScreen(point) {
  return {
    x: point.x * view.scale + view.offsetX,
    y: point.y * view.scale + view.offsetY
  };
}

function clonePoint(point) {
  const clonedPoint = {
    x: point.x,
    y: point.y
  };

  if (Number.isFinite(point.radius)) {
    clonedPoint.radius = point.radius;
  }

  return clonedPoint;
}

function cloneStrokes(source = strokes) {
  return source.map((stroke) => ({
    color: stroke.color,
    size: stroke.size,
    mode: stroke.mode || brushModes.line,
    points: stroke.points.map(clonePoint)
  }));
}

function saveUndoState() {
  undoStack.push(cloneStrokes());

  if (undoStack.length > maxUndoSteps) {
    undoStack.shift();
  }
}

function restoreStrokes(snapshot) {
  strokes.splice(0, strokes.length, ...cloneStrokes(snapshot));
  currentStroke = null;
  isDrawing = false;
  renderCanvas();
}

function undoLastAction() {
  const previousStrokes = undoStack.pop();

  if (previousStrokes) {
    restoreStrokes(previousStrokes);
  }
}

function drawDotStroke(stroke) {
  context.fillStyle = stroke.color;

  stroke.points.forEach((point) => {
    const screenPoint = worldToScreen(point);
    const radius = Math.max((point.radius || stroke.size / 2) * view.scale, 0.5);

    context.beginPath();
    context.arc(screenPoint.x, screenPoint.y, radius, 0, Math.PI * 2);
    context.fill();
  });
}

function drawStroke(stroke) {
  if (!stroke.points.length) {
    return;
  }

  if ((stroke.mode || brushModes.line) === brushModes.dots) {
    drawDotStroke(stroke);
    return;
  }

  const firstPoint = worldToScreen(stroke.points[0]);
  const screenWidth = Math.max(stroke.size * view.scale, 0.5);

  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = stroke.color;
  context.fillStyle = stroke.color;
  context.lineWidth = screenWidth;

  if (stroke.points.length === 1) {
    context.beginPath();
    context.arc(firstPoint.x, firstPoint.y, screenWidth / 2, 0, Math.PI * 2);
    context.fill();
    return;
  }

  context.beginPath();
  context.moveTo(firstPoint.x, firstPoint.y);

  stroke.points.slice(1).forEach((point) => {
    const screenPoint = worldToScreen(point);
    context.lineTo(screenPoint.x, screenPoint.y);
  });

  context.stroke();
}

function drawImageLayer(imageLayer) {
  const imageCenter = worldToScreen(imageLayerCenter(imageLayer));
  const imageWidth = imageLayer.width * view.scale;
  const imageHeight = imageLayer.height * view.scale;
  const imageRotation = imageLayer.rotation || 0;

  context.save();
  context.translate(imageCenter.x, imageCenter.y);
  context.rotate(imageRotation);
  context.globalAlpha = imageLayer.opacity;
  context.drawImage(imageLayer.image, -imageWidth / 2, -imageHeight / 2, imageWidth, imageHeight);
  context.restore();
}

function drawImageLayers() {
  images.forEach(drawImageLayer);
}

function textLines(text) {
  return text.split(/\r?\n/);
}

function setTextFont(fontSize) {
  context.font = `${fontSize}px ${textFontFamily}`;
  context.textBaseline = "top";
}

function measureTextLayer(textLayer) {
  const lines = textLines(textLayer.text);
  const lineHeight = textLayer.fontSize * textLineHeight;

  context.save();
  setTextFont(textLayer.fontSize);
  const width = Math.max(...lines.map((line) => context.measureText(line || " ").width));
  context.restore();

  return {
    width,
    height: lineHeight * lines.length
  };
}

function textLayerCenter(textLayer, dimensions = measureTextLayer(textLayer)) {
  return {
    x: textLayer.x + dimensions.width / 2,
    y: textLayer.y + dimensions.height / 2
  };
}

function isPointInTextLayer(point, textLayer) {
  const dimensions = measureTextLayer(textLayer);
  const center = textLayerCenter(textLayer, dimensions);
  const deltaX = point.x - center.x;
  const deltaY = point.y - center.y;
  const cos = Math.cos(-textLayer.rotation);
  const sin = Math.sin(-textLayer.rotation);
  const localX = deltaX * cos - deltaY * sin + dimensions.width / 2;
  const localY = deltaX * sin + deltaY * cos + dimensions.height / 2;
  const padding = 8 / view.scale;

  return localX >= -padding &&
    localX <= dimensions.width + padding &&
    localY >= -padding &&
    localY <= dimensions.height + padding;
}

function findTextAtPoint(point) {
  for (let index = textLayers.length - 1; index >= 0; index--) {
    if (isPointInTextLayer(point, textLayers[index])) {
      return textLayers[index];
    }
  }

  return null;
}

function selectTextLayer(textId) {
  activeImageId = null;
  activeTextId = Number(textId);
  renderCanvas();
}

function toggleImageLayerEdit(imageId) {
  if (activeImageId === Number(imageId)) {
    activeImageId = null;
  } else {
    activeTextId = null;
    activeImageId = Number(imageId);
  }

  renderCanvas();
}

function clearActiveTextLayer() {
  if (activeTextId === null) {
    return;
  }

  activeTextId = null;
  renderCanvas();
}

function clearActiveImageLayer() {
  if (activeImageId === null) {
    return;
  }

  activeImageId = null;
  renderCanvas();
}

function rotatedScreenBounds(position, width, height, rotation) {
  const centerX = position.x + width / 2;
  const centerY = position.y + height / 2;
  const corners = [
    { x: position.x, y: position.y },
    { x: position.x + width, y: position.y },
    { x: position.x + width, y: position.y + height },
    { x: position.x, y: position.y + height }
  ].map((corner) => {
    const deltaX = corner.x - centerX;
    const deltaY = corner.y - centerY;

    return {
      x: centerX + deltaX * Math.cos(rotation) - deltaY * Math.sin(rotation),
      y: centerY + deltaX * Math.sin(rotation) + deltaY * Math.cos(rotation)
    };
  });

  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);

  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys)
  };
}

function imageLayerCenter(imageLayer) {
  return {
    x: imageLayer.x + imageLayer.width / 2,
    y: imageLayer.y + imageLayer.height / 2
  };
}

function isPointInImageLayer(point, imageLayer) {
  const center = imageLayerCenter(imageLayer);
  const deltaX = point.x - center.x;
  const deltaY = point.y - center.y;
  const cos = Math.cos(-(imageLayer.rotation || 0));
  const sin = Math.sin(-(imageLayer.rotation || 0));
  const localX = deltaX * cos - deltaY * sin + imageLayer.width / 2;
  const localY = deltaX * sin + deltaY * cos + imageLayer.height / 2;

  return localX >= 0 &&
    localX <= imageLayer.width &&
    localY >= 0 &&
    localY <= imageLayer.height;
}

function findImageAtPoint(point) {
  for (let index = images.length - 1; index >= 0; index--) {
    if (isPointInImageLayer(point, images[index])) {
      return images[index];
    }
  }

  return null;
}

function drawTextLayer(textLayer) {
  const dimensions = measureTextLayer(textLayer);
  const center = textLayerCenter(textLayer, dimensions);
  const screenCenter = worldToScreen(center);
  const fontSize = textLayer.fontSize * view.scale;
  const lineHeight = fontSize * textLineHeight;

  context.save();
  context.translate(screenCenter.x, screenCenter.y);
  context.rotate(textLayer.rotation);
  context.globalAlpha = textLayer.opacity;
  context.fillStyle = textLayer.color;
  setTextFont(fontSize);

  textLines(textLayer.text).forEach((line, index) => {
    context.fillText(
      line,
      -(dimensions.width * view.scale) / 2,
      -(dimensions.height * view.scale) / 2 + index * lineHeight
    );
  });

  context.restore();
}

function drawTextLayers() {
  textLayers.forEach((textLayer) => {
    if (isTextEditorOpen() && textLayer.id === editingTextId) {
      return;
    }

    drawTextLayer(textLayer);
  });
}

function drawDotGrid() {
  if (!isGridVisible) {
    return;
  }

  const topLeft = screenToWorld({ x: 0, y: 0 });
  const bottomRight = screenToWorld({ x: window.innerWidth, y: window.innerHeight });
  const startX = Math.floor(topLeft.x / gridSpacing) * gridSpacing;
  const startY = Math.floor(topLeft.y / gridSpacing) * gridSpacing;
  const dotRadius = clamp(view.scale * 1.15, 0.75, 2.4);

  context.save();
  context.fillStyle = cssThemeRgba("--button-hover", gridDotOpacity);
  context.beginPath();

  for (let x = startX; x <= bottomRight.x; x += gridSpacing) {
    for (let y = startY; y <= bottomRight.y; y += gridSpacing) {
      const screenPoint = worldToScreen({ x, y });

      context.moveTo(screenPoint.x + dotRadius, screenPoint.y);
      context.arc(screenPoint.x, screenPoint.y, dotRadius, 0, Math.PI * 2);
    }
  }

  context.fill();
  context.restore();
}

function renderCanvas(updateControls = true) {
  const pixelRatio = window.devicePixelRatio || 1;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, window.innerWidth, window.innerHeight);
  context.fillStyle = getComputedStyle(document.body).backgroundColor || "#ffffff";
  context.fillRect(0, 0, window.innerWidth, window.innerHeight);
  drawDotGrid();
  drawImageLayers();
  drawTextLayers();
  strokes.forEach((stroke) => drawStroke(stroke));

  if (updateControls) {
    renderImageControls();
  }
}

function fitImageSourceToView(image, sourceWidth, sourceHeight) {
  const viewportWidth = window.innerWidth / view.scale;
  const viewportHeight = window.innerHeight / view.scale;
  const scale = Math.min(
    (viewportWidth * 0.82) / sourceWidth,
    (viewportHeight * 0.76) / sourceHeight,
    1
  );
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  const center = screenToWorld({
    x: window.innerWidth / 2,
    y: window.innerHeight / 2
  });
  const imageOffset = (images.length % 6) * (24 / view.scale);

  return {
    id: nextImageId++,
    image,
    opacity: 1,
    x: center.x - width / 2 + imageOffset,
    y: center.y - height / 2 + imageOffset,
    width,
    height,
    rotation: 0
  };
}

function fitImageToView(image) {
  return fitImageSourceToView(image, image.naturalWidth, image.naturalHeight);
}

function fitCanvasToView(sourceCanvas) {
  return fitImageSourceToView(sourceCanvas, sourceCanvas.width, sourceCanvas.height);
}

function createTextLayer(text, position, anchor = "center") {
  const textLayer = {
    id: nextTextId++,
    text,
    color: penColor,
    opacity: 1,
    x: position.x,
    y: position.y,
    fontSize: defaultTextScreenSize / view.scale,
    rotation: 0
  };
  const dimensions = measureTextLayer(textLayer);

  if (anchor === "center") {
    textLayer.x = position.x - dimensions.width / 2;
    textLayer.y = position.y - dimensions.height / 2;
  }

  textLayers.push(textLayer);
  activeTextId = null;
  renderCanvas();
}

function startAddingText() {
  if (isTextEditorOpen()) {
    commitTextEditor();
  }

  isAddingText = !isAddingText;
  activeTextId = null;
  updateBrushModeButton();
  renderCanvas();
  updateCanvasCursor();
}

function stopAddingText() {
  if (!isAddingText) {
    return;
  }

  isAddingText = false;
  updateBrushModeButton();
  updateCanvasCursor();
}

function resizeTextEditor() {
  textEditor.style.width = "1px";
  textEditor.style.height = "1px";
  textEditor.style.width = `${Math.max(textEditor.scrollWidth + 8, 120)}px`;
  textEditor.style.height = `${Math.max(textEditor.scrollHeight + 4, 58)}px`;
}

function normalizeTextEditorValue() {
  const normalizedValue = textEditor.value.replace(/[\r\n]+/g, " ");

  if (normalizedValue !== textEditor.value) {
    textEditor.value = normalizedValue;
  }
}

function openTextEditor(position, textLayer = null) {
  const editorPosition = textLayer ? { x: textLayer.x, y: textLayer.y } : position;
  const screenPosition = worldToScreen(editorPosition);
  const fontSize = textLayer ? textLayer.fontSize * view.scale : defaultTextScreenSize;

  stopAddingText();
  editingTextId = textLayer ? textLayer.id : null;
  activeTextId = textLayer ? textLayer.id : null;
  textEditorWorldPosition = editorPosition;
  textEditor.value = textLayer ? textLayer.text : "";
  textEditor.hidden = false;
  textEditor.style.left = `${screenPosition.x}px`;
  textEditor.style.top = `${screenPosition.y}px`;
  textEditor.style.color = textLayer ? textLayer.color : penColor;
  textEditor.style.fontSize = `${fontSize}px`;
  textEditor.style.transform = `rotate(${textLayer ? textLayer.rotation : 0}rad)`;
  resizeTextEditor();
  renderCanvas();
  textEditor.focus();
  textEditor.select();
}

function closeTextEditor() {
  textEditor.hidden = true;
  textEditor.value = "";
  textEditor.style.transform = "rotate(0rad)";
  textEditorWorldPosition = null;
  editingTextId = null;
  updateCanvasCursor();
}

function commitTextEditor() {
  if (!isTextEditorOpen()) {
    return;
  }

  const text = textEditor.value.trim();
  const position = textEditorWorldPosition;
  const editedTextId = editingTextId;
  const editedTextLayer = editedTextId === null ? null : findTextById(editedTextId);

  closeTextEditor();

  if (editedTextLayer) {
    if (text) {
      editedTextLayer.text = text;
      activeTextId = null;
    } else {
      const textIndex = textLayers.findIndex((textLayer) => textLayer.id === editedTextLayer.id);

      if (textIndex !== -1) {
        textLayers.splice(textIndex, 1);
      }

      activeTextId = null;
    }

    renderCanvas();
  } else if (text && position) {
    createTextLayer(text, position, "top-left");
  } else {
    renderCanvas();
  }
}

function cancelTextEditor() {
  if (!isTextEditorOpen()) {
    return;
  }

  closeTextEditor();
  renderCanvas();
}

function isTextControlTarget(target) {
  return modeControl.contains(target) ||
    target === textEditor ||
    textEditor.contains(target) ||
    Boolean(target.closest?.(".text-frame, .text-panel, [data-text-action], [data-text-opacity], [data-text-delete]"));
}

function isImageControlTarget(target) {
  return Boolean(target.closest?.(
    ".image-frame, .image-panel, [data-image-action], [data-image-opacity], [data-image-delete], [data-map-layer-action], [data-map-layer-pan], [data-map-layer-zoom]"
  ));
}

function placeText(event) {
  if (event.button !== undefined && event.button !== 0) {
    return;
  }

  event.preventDefault();
  openTextEditor(screenToWorld(pointerPosition(event)));
}

function editTextLayer(textLayer) {
  openTextEditor({ x: textLayer.x, y: textLayer.y }, textLayer);
}

function renderImageControls() {
  imageControlsLayer.innerHTML = "";

  images.forEach((imageLayer) => {
    const isActiveImage = imageLayer.id === activeImageId;
    const isMapLayer = imageLayer.type === "map" && imageLayer.map;
    const imagePosition = worldToScreen({ x: imageLayer.x, y: imageLayer.y });
    const imageWidth = imageLayer.width * view.scale;
    const imageHeight = imageLayer.height * view.scale;
    const imageRotation = imageLayer.rotation || 0;
    const bounds = rotatedScreenBounds(imagePosition, imageWidth, imageHeight, imageRotation);
    const panelTop = bounds.bottom + 8;
    const maxPanelLeft = Math.max(8, window.innerWidth - (isMapLayer ? 352 : 246));
    const panelLeft = Math.min(Math.max(bounds.left, 8), maxPanelLeft);
    const opacityPercent = Math.round(imageLayer.opacity * 100);

    const frame = document.createElement("div");
    frame.className = `image-frame${isActiveImage ? " is-active" : " is-inactive"}`;
    frame.style.left = `${imagePosition.x}px`;
    frame.style.top = `${imagePosition.y}px`;
    frame.style.width = `${imageWidth}px`;
    frame.style.height = `${imageHeight}px`;
    frame.style.transform = `rotate(${imageRotation}rad)`;
    frame.innerHTML = `
      <button type="button" class="image-edit-toggle" data-image-edit="${imageLayer.id}" aria-pressed="${isActiveImage ? "true" : "false"}" aria-label="${isActiveImage ? "Hide edit options" : "Edit image"}">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 20h9"></path>
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"></path>
        </svg>
      </button>
      ${isActiveImage ? `
        ${isMapLayer && imageLayer.mapPanEnabled ? `<div class="map-pan-hit" data-map-layer-action="pan" data-image-id="${imageLayer.id}"></div>` : ""}
        <div class="image-move-hit top" data-image-action="move" data-image-id="${imageLayer.id}"></div>
        <div class="image-move-hit bottom" data-image-action="move" data-image-id="${imageLayer.id}"></div>
        <div class="image-move-hit left" data-image-action="move" data-image-id="${imageLayer.id}"></div>
        <div class="image-move-hit right" data-image-action="move" data-image-id="${imageLayer.id}"></div>
        <div class="rotate-handle" data-image-action="rotate" data-image-id="${imageLayer.id}" aria-label="Rotate image"></div>
        <div class="image-resize-handle" data-image-action="resize" data-image-id="${imageLayer.id}"></div>
      ` : ""}
    `;

    imageControlsLayer.append(frame);

    if (!isActiveImage) {
      return;
    }

    const panel = document.createElement("div");
    panel.className = "image-panel";
    panel.style.left = `${panelLeft}px`;
    panel.style.top = `${panelTop}px`;
    panel.innerHTML = `
      ${isMapLayer ? `
        <div class="map-layer-controls" aria-label="Map layer controls">
          <button type="button" data-map-layer-zoom="${imageLayer.id}" data-map-layer-zoom-direction="out" aria-label="Zoom map out">-</button>
          <button type="button" data-map-layer-pan="${imageLayer.id}" aria-pressed="${imageLayer.mapPanEnabled ? "true" : "false"}">Pan</button>
          <button type="button" data-map-layer-zoom="${imageLayer.id}" data-map-layer-zoom-direction="in" aria-label="Zoom map in">+</button>
        </div>
      ` : ""}
      <input type="range" min="0" max="100" value="${opacityPercent}" aria-label="Image opacity" data-image-opacity="${imageLayer.id}">
      <span class="image-opacity-value">${opacityPercent}%</span>
      <button type="button" class="image-delete" data-image-delete="${imageLayer.id}">Delete</button>
    `;

    imageControlsLayer.append(panel);
    updateRangeProgress(panel.querySelector("input[type=\"range\"]"));
  });

  textLayers.filter((textLayer) => !isTextEditorOpen() && textLayer.id === activeTextId).forEach((textLayer) => {
    const dimensions = measureTextLayer(textLayer);
    const textPosition = worldToScreen({ x: textLayer.x, y: textLayer.y });
    const textWidth = dimensions.width * view.scale;
    const textHeight = dimensions.height * view.scale;
    const bounds = rotatedScreenBounds(textPosition, textWidth, textHeight, textLayer.rotation);
    const panelTop = bounds.bottom + 10;
    const maxPanelLeft = Math.max(8, window.innerWidth - 246);
    const panelLeft = Math.min(Math.max(bounds.left, 8), maxPanelLeft);
    const opacityPercent = Math.round(textLayer.opacity * 100);

    const frame = document.createElement("div");
    frame.className = "image-frame text-frame";
    frame.style.left = `${textPosition.x}px`;
    frame.style.top = `${textPosition.y}px`;
    frame.style.width = `${textWidth}px`;
    frame.style.height = `${textHeight}px`;
    frame.style.transform = `rotate(${textLayer.rotation}rad)`;
    frame.innerHTML = `
      <div class="image-move-hit top" data-text-action="move" data-text-id="${textLayer.id}"></div>
      <div class="image-move-hit bottom" data-text-action="move" data-text-id="${textLayer.id}"></div>
      <div class="image-move-hit left" data-text-action="move" data-text-id="${textLayer.id}"></div>
      <div class="image-move-hit right" data-text-action="move" data-text-id="${textLayer.id}"></div>
      <div class="rotate-handle" data-text-action="rotate" data-text-id="${textLayer.id}" aria-label="Rotate text"></div>
      <div class="image-resize-handle" data-text-action="resize" data-text-id="${textLayer.id}"></div>
    `;

    const panel = document.createElement("div");
    panel.className = "image-panel text-panel";
    panel.style.left = `${panelLeft}px`;
    panel.style.top = `${panelTop}px`;
    panel.innerHTML = `
      <input type="range" min="0" max="100" value="${opacityPercent}" aria-label="Text opacity" data-text-opacity="${textLayer.id}">
      <span class="image-opacity-value">${opacityPercent}%</span>
      <button type="button" class="image-delete" data-text-delete="${textLayer.id}">Delete</button>
    `;

    imageControlsLayer.append(frame, panel);
    updateRangeProgress(panel.querySelector("input[type=\"range\"]"));
  });
}

function loadImageFile(file) {
  if (!file) {
    return;
  }

  const image = new Image();
  const imageUrl = URL.createObjectURL(file);

  image.addEventListener("load", () => {
    const imageLayer = fitImageToView(image);

    images.push(imageLayer);
    activeImageId = imageLayer.id;
    activeTextId = null;
    URL.revokeObjectURL(imageUrl);
    renderCanvas();
  }, { once: true });

  image.src = imageUrl;
}

function selectMapStyle(styleKey) {
  if (!mapStyles[styleKey]) {
    return;
  }

  mapState.style = styleKey;
  updateMapStyleButtons();
  renderMapPreview();
}

function hideMapSearchResults() {
  mapSearchResults = [];
  mapSearchResultsElement.innerHTML = "";
  mapSearchResultsElement.hidden = true;
  mapSearchInput.setAttribute("aria-expanded", "false");
}

function showMapSearchResults(results) {
  mapSearchResults = results;
  mapSearchResultsElement.innerHTML = "";

  results.forEach((result, index) => {
    const resultButton = document.createElement("button");

    resultButton.type = "button";
    resultButton.setAttribute("role", "option");
    resultButton.dataset.mapSearchIndex = String(index);
    resultButton.textContent = result.display_name || "Unnamed place";
    mapSearchResultsElement.append(resultButton);
  });

  mapSearchResultsElement.hidden = results.length === 0;
  mapSearchInput.setAttribute("aria-expanded", String(results.length > 0));
}

async function fetchMapSearchResults(query, options = {}) {
  const searchUrl = new URL("https://nominatim.openstreetmap.org/search");

  searchUrl.searchParams.set("format", "jsonv2");
  searchUrl.searchParams.set("limit", String(options.limit || 5));
  searchUrl.searchParams.set("q", query);

  const response = await fetch(searchUrl.toString(), {
    headers: {
      "Accept": "application/json"
    },
    signal: options.signal
  });

  if (!response.ok) {
    throw new Error("Search failed");
  }

  return response.json();
}

async function updateMapSearchSuggestions() {
  const query = mapSearchInput.value.trim();

  if (query.length < 3) {
    hideMapSearchResults();
    return;
  }

  if (mapSearchController) {
    mapSearchController.abort();
  }

  mapSearchController = new AbortController();

  try {
    const results = await fetchMapSearchResults(query, {
      signal: mapSearchController.signal
    });

    showMapSearchResults(results);
    setMapStatus(results.length ? `${results.length} address options` : "No address found");
  } catch (error) {
    if (error.name !== "AbortError") {
      setMapStatus("Map search unavailable");
    }
  }
}

function scheduleMapSearchSuggestions() {
  window.clearTimeout(mapSearchDebounce);
  mapSearchDebounce = window.setTimeout(updateMapSearchSuggestions, 320);
}

async function selectMapSearchResult(result) {
  if (!result) {
    return;
  }

  mapSearchInput.value = result.display_name || mapSearchInput.value;
  mapState.centerLat = Number(result.lat);
  mapState.centerLon = Number(result.lon);
  mapState.zoom = Math.max(mapState.zoom, 15);
  hideMapSearchResults();
  await renderMapPreview();
  setMapStatus(result.display_name || "Address found");
}

async function searchMapAddress(event) {
  event.preventDefault();
  const query = mapSearchInput.value.trim();

  if (!query) {
    mapSearchInput.focus();
    return;
  }

  setMapStatus("Searching...");

  try {
    const results = mapSearchResults.length ? mapSearchResults : await fetchMapSearchResults(query);
    const result = results[0];

    if (!result) {
      setMapStatus("No address found");
      return;
    }

    await selectMapSearchResult(result);
  } catch (error) {
    setMapStatus("Map search unavailable");
  }
}

async function addCurrentMapToCanvas() {
  mapAddButton.disabled = true;
  setMapStatus("Adding map...");

  try {
    const mapCanvas = createMapSourceCanvas();
    const layerMapState = mapSnapshot();

    const rendered = await drawMapToCanvas(mapCanvas, layerMapState);

    if (!rendered) {
      throw new Error("Map tiles unavailable");
    }

    mapCanvas.toDataURL("image/png");
    const mapLayer = {
      ...fitCanvasToView(mapCanvas),
      type: "map",
      map: layerMapState,
      mapPanEnabled: false,
      mapRenderToken: 0
    };

    images.push(mapLayer);
    activeImageId = mapLayer.id;
    activeTextId = null;
    closeMapPicker();
    renderCanvas();
  } catch (error) {
    setMapStatus("Map tiles unavailable");
  } finally {
    mapAddButton.disabled = false;
  }
}

function findImageById(imageId) {
  return images.find((imageLayer) => imageLayer.id === Number(imageId));
}

function deleteImage(imageId) {
  const imageIndex = images.findIndex((imageLayer) => imageLayer.id === Number(imageId));

  if (imageIndex === -1) {
    return;
  }

  images.splice(imageIndex, 1);
  if (activeImageId === Number(imageId)) {
    activeImageId = null;
  }
  renderCanvas();
}

function updateImageOpacity(imageId, value, valueLabel) {
  const imageLayer = findImageById(imageId);

  if (!imageLayer) {
    return;
  }

  imageLayer.opacity = Number(value) / 100;
  valueLabel.textContent = `${value}%`;
  renderCanvas(false);
}

function findTextById(textId) {
  return textLayers.find((textLayer) => textLayer.id === Number(textId));
}

function deleteText(textId) {
  const textIndex = textLayers.findIndex((textLayer) => textLayer.id === Number(textId));

  if (textIndex === -1) {
    return;
  }

  if (activeTextId === Number(textId)) {
    activeTextId = null;
  }

  textLayers.splice(textIndex, 1);
  renderCanvas();
}

function updateTextOpacity(textId, value, valueLabel) {
  const textLayer = findTextById(textId);

  if (!textLayer) {
    return;
  }

  textLayer.opacity = Number(value) / 100;
  valueLabel.textContent = `${value}%`;
  renderCanvas(false);
}

function startImageAction(event, actionType, imageLayer) {
  const pointerWorld = screenToWorld(pointerPosition(event));
  const center = imageLayerCenter(imageLayer);
  const startPointerAngle = Math.atan2(pointerWorld.y - center.y, pointerWorld.x - center.x);
  const startPointerDistance = Math.hypot(pointerWorld.x - center.x, pointerWorld.y - center.y);

  event.preventDefault();
  event.stopPropagation();
  activeImageId = imageLayer.id;
  activeTextId = null;
  activeImageAction = {
    type: actionType,
    pointerId: event.pointerId,
    imageId: imageLayer.id,
    startPointerX: pointerWorld.x,
    startPointerY: pointerWorld.y,
    startX: imageLayer.x,
    startY: imageLayer.y,
    startWidth: imageLayer.width,
    startRotation: imageLayer.rotation || 0,
    startCenterX: center.x,
    startCenterY: center.y,
    startPointerAngle,
    startPointerDistance: Math.max(startPointerDistance, 1),
    aspectRatio: imageLayer.width / imageLayer.height
  };
  event.target.setPointerCapture(event.pointerId);
}

function startTextAction(event, actionType, textLayer) {
  const pointerWorld = screenToWorld(pointerPosition(event));
  const dimensions = measureTextLayer(textLayer);
  const center = textLayerCenter(textLayer, dimensions);
  const startPointerAngle = Math.atan2(pointerWorld.y - center.y, pointerWorld.x - center.x);
  const startPointerDistance = Math.hypot(pointerWorld.x - center.x, pointerWorld.y - center.y);

  event.preventDefault();
  event.stopPropagation();
  activeTextId = textLayer.id;
  activeTextAction = {
    type: actionType,
    pointerId: event.pointerId,
    textId: textLayer.id,
    startPointerX: pointerWorld.x,
    startPointerY: pointerWorld.y,
    startX: textLayer.x,
    startY: textLayer.y,
    startFontSize: textLayer.fontSize,
    startRotation: textLayer.rotation,
    startCenterX: center.x,
    startCenterY: center.y,
    startPointerAngle,
    startPointerDistance: Math.max(startPointerDistance, 1)
  };
  event.target.setPointerCapture(event.pointerId);
}

function updateImageAction(event) {
  if (!activeImageAction || event.pointerId !== activeImageAction.pointerId) {
    return;
  }

  const imageLayer = findImageById(activeImageAction.imageId);

  if (!imageLayer) {
    activeImageAction = null;
    return;
  }

  event.preventDefault();
  const pointerWorld = screenToWorld(pointerPosition(event));
  const deltaX = pointerWorld.x - activeImageAction.startPointerX;
  const deltaY = pointerWorld.y - activeImageAction.startPointerY;

  if (activeImageAction.type === "move") {
    imageLayer.x = activeImageAction.startX + deltaX;
    imageLayer.y = activeImageAction.startY + deltaY;
  }

  if (activeImageAction.type === "resize") {
    const center = {
      x: activeImageAction.startCenterX,
      y: activeImageAction.startCenterY
    };
    const distance = Math.hypot(pointerWorld.x - center.x, pointerWorld.y - center.y);
    const scale = distance / activeImageAction.startPointerDistance;
    const nextWidth = Math.max(24, activeImageAction.startWidth * scale);

    imageLayer.width = nextWidth;
    imageLayer.height = nextWidth / activeImageAction.aspectRatio;
    imageLayer.x = center.x - imageLayer.width / 2;
    imageLayer.y = center.y - imageLayer.height / 2;
  }

  if (activeImageAction.type === "rotate") {
    const angle = Math.atan2(
      pointerWorld.y - activeImageAction.startCenterY,
      pointerWorld.x - activeImageAction.startCenterX
    );

    imageLayer.rotation = activeImageAction.startRotation + angle - activeImageAction.startPointerAngle;
  }

  renderCanvas();
}

function finishImageAction(event) {
  if (!activeImageAction || event.pointerId !== activeImageAction.pointerId) {
    return;
  }

  if (event.target.hasPointerCapture?.(event.pointerId)) {
    event.target.releasePointerCapture(event.pointerId);
  }

  activeImageAction = null;
  renderCanvas();
}

function updateTextAction(event) {
  if (!activeTextAction || event.pointerId !== activeTextAction.pointerId) {
    return;
  }

  const textLayer = findTextById(activeTextAction.textId);

  if (!textLayer) {
    activeTextAction = null;
    return;
  }

  event.preventDefault();
  const pointerWorld = screenToWorld(pointerPosition(event));
  const deltaX = pointerWorld.x - activeTextAction.startPointerX;
  const deltaY = pointerWorld.y - activeTextAction.startPointerY;

  if (activeTextAction.type === "move") {
    textLayer.x = activeTextAction.startX + deltaX;
    textLayer.y = activeTextAction.startY + deltaY;
  }

  if (activeTextAction.type === "resize") {
    const center = {
      x: activeTextAction.startCenterX,
      y: activeTextAction.startCenterY
    };
    const distance = Math.hypot(pointerWorld.x - center.x, pointerWorld.y - center.y);
    const scale = distance / activeTextAction.startPointerDistance;

    textLayer.fontSize = clamp(activeTextAction.startFontSize * scale, minTextFontSize, maxTextFontSize);
    const dimensions = measureTextLayer(textLayer);
    textLayer.x = center.x - dimensions.width / 2;
    textLayer.y = center.y - dimensions.height / 2;
  }

  if (activeTextAction.type === "rotate") {
    const angle = Math.atan2(
      pointerWorld.y - activeTextAction.startCenterY,
      pointerWorld.x - activeTextAction.startCenterX
    );

    textLayer.rotation = activeTextAction.startRotation + angle - activeTextAction.startPointerAngle;
  }

  renderCanvas();
}

function finishTextAction(event) {
  if (!activeTextAction || event.pointerId !== activeTextAction.pointerId) {
    return;
  }

  if (event.target.hasPointerCapture?.(event.pointerId)) {
    event.target.releasePointerCapture(event.pointerId);
  }

  activeTextAction = null;
  renderCanvas();
}

function currentBrushSize() {
  return Number(sizeInput.value) / view.scale;
}

function closeBrushModeMenu() {
  modeMenu.hidden = true;
  modeButton.setAttribute("aria-expanded", "false");
}

function openBrushModeMenu() {
  closeClearMenu();
  closeColorPicker();
  modeMenu.hidden = false;
  modeButton.setAttribute("aria-expanded", "true");
}

function toggleBrushModeMenu() {
  if (modeMenu.hidden) {
    openBrushModeMenu();
  } else {
    closeBrushModeMenu();
  }
}

function isBrushModeAvailable(mode) {
  return mode !== brushModes.snap || isGridVisible;
}

function selectBrushMode(mode) {
  if (!Object.values(brushModes).includes(mode) || !isBrushModeAvailable(mode)) {
    return;
  }

  if (mode === brushModes.text) {
    if (isTextEditorOpen()) {
      commitTextEditor();
    }

    penMode = brushModes.line;
    startAddingText();
    closeBrushModeMenu();
    return;
  }

  stopAddingText();
  penMode = mode;
  updateBrushModeButton();
  closeBrushModeMenu();
}

function updateBrushModeButton() {
  if (penMode === brushModes.snap && !isGridVisible) {
    penMode = brushModes.line;
  }

  const visibleMode = isAddingText ? brushModes.text : penMode;

  modeButton.textContent = brushModeLabels[visibleMode] || brushModeLabels[brushModes.line];
  modeButton.classList.toggle("is-alternate", isAddingText || penMode !== brushModes.line);
  modeButton.title = isAddingText ? "Click the page to place text" : "Choose brush mode";

  modeOptionButtons.forEach((button) => {
    const mode = button.dataset.brushMode;
    const isAvailable = isBrushModeAvailable(mode);
    const isChecked = mode === brushModes.text ? isAddingText : !isAddingText && mode === penMode;

    button.disabled = !isAvailable;
    button.setAttribute("aria-disabled", String(!isAvailable));
    button.setAttribute("aria-checked", String(isChecked));
  });
}

function baseDotRadius(stroke) {
  return stroke.size / 2;
}

function maximumDotRadius(stroke) {
  return stroke.size * 2.5;
}

function dotGrowthRate(stroke) {
  return stroke.size * 1.8;
}

function dotSpacing(stroke) {
  return Math.max(stroke.size * 1.8, 5 / view.scale);
}

function snapPointToGrid(position) {
  return {
    x: Math.round(position.x / gridSpacing) * gridSpacing,
    y: Math.round(position.y / gridSpacing) * gridSpacing
  };
}

function pointsMatch(firstPoint, secondPoint) {
  return Math.abs(firstPoint.x - secondPoint.x) < 0.001 &&
    Math.abs(firstPoint.y - secondPoint.y) < 0.001;
}

function addDotPoint(stroke, position) {
  stroke.points.push({
    x: position.x,
    y: position.y,
    radius: baseDotRadius(stroke)
  });
}

function addDotsToStroke(stroke, position) {
  const lastPoint = stroke.points[stroke.points.length - 1];
  const distance = Math.hypot(position.x - lastPoint.x, position.y - lastPoint.y);
  const spacing = dotSpacing(stroke);

  if (distance < spacing) {
    return false;
  }

  const dotCount = Math.floor(distance / spacing);

  for (let index = 1; index <= dotCount; index++) {
    const progress = (spacing * index) / distance;

    addDotPoint(stroke, {
      x: lastPoint.x + (position.x - lastPoint.x) * progress,
      y: lastPoint.y + (position.y - lastPoint.y) * progress
    });
  }

  return true;
}

function growCurrentDot(timestamp) {
  if (!isDrawing || !currentStroke || currentStroke.mode !== brushModes.dots) {
    dotGrowthFrame = null;
    return;
  }

  if (!lastDotGrowthTime) {
    lastDotGrowthTime = timestamp;
  }

  const elapsedSeconds = Math.min((timestamp - lastDotGrowthTime) / 1000, 0.08);
  const activeDot = currentStroke.points[currentStroke.points.length - 1];
  const nextRadius = Math.min(
    maximumDotRadius(currentStroke),
    activeDot.radius + dotGrowthRate(currentStroke) * elapsedSeconds
  );

  lastDotGrowthTime = timestamp;

  if (nextRadius !== activeDot.radius) {
    activeDot.radius = nextRadius;
    renderCanvas(false);
  }

  dotGrowthFrame = requestAnimationFrame(growCurrentDot);
}

function startDotGrowth() {
  stopDotGrowth();
  lastDotGrowthTime = performance.now();
  dotGrowthFrame = requestAnimationFrame(growCurrentDot);
}

function stopDotGrowth() {
  if (dotGrowthFrame !== null) {
    cancelAnimationFrame(dotGrowthFrame);
  }

  dotGrowthFrame = null;
  lastDotGrowthTime = 0;
}

function shouldStartPanning(event) {
  return event.button === 1 || event.button === 2;
}

function startDrawing(event) {
  if (event.button !== undefined && event.button !== 0) {
    return;
  }

  event.preventDefault();
  saveUndoState();
  const pointerWorldPosition = screenToWorld(pointerPosition(event));
  const position = penMode === brushModes.snap ? snapPointToGrid(pointerWorldPosition) : pointerWorldPosition;
  currentStroke = {
    color: penColor,
    size: currentBrushSize(),
    mode: penMode,
    points: []
  };
  if (currentStroke.mode === brushModes.dots) {
    addDotPoint(currentStroke, position);
    startDotGrowth();
  } else {
    currentStroke.points.push(position);
  }
  strokes.push(currentStroke);
  isDrawing = true;
  activePointerId = event.pointerId;
  canvas.setPointerCapture(event.pointerId);
  renderCanvas();
}

function draw(event) {
  if (!isDrawing || event.pointerId !== activePointerId || !currentStroke) {
    return;
  }

  event.preventDefault();
  const pointerWorldPosition = screenToWorld(pointerPosition(event));
  const position = currentStroke.mode === brushModes.snap ? snapPointToGrid(pointerWorldPosition) : pointerWorldPosition;
  if (currentStroke.mode === brushModes.dots) {
    if (addDotsToStroke(currentStroke, position)) {
      lastDotGrowthTime = performance.now();
    }
  } else if (currentStroke.mode === brushModes.snap) {
    const startPoint = currentStroke.points[0];

    if (pointsMatch(startPoint, position)) {
      currentStroke.points.splice(1);
    } else if (currentStroke.points.length === 1) {
      currentStroke.points.push(position);
    } else {
      currentStroke.points[1] = position;
    }
  } else {
    currentStroke.points.push(position);
  }
  renderCanvas(false);
}

function stopDrawing(event) {
  if (!isDrawing || event.pointerId !== activePointerId) {
    return;
  }

  isDrawing = false;
  activePointerId = null;
  stopDotGrowth();
  currentStroke = null;

  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }
}

function startPanning(event) {
  event.preventDefault();
  const position = pointerPosition(event);
  isPanning = true;
  panPointerId = event.pointerId;
  lastX = position.x;
  lastY = position.y;
  canvas.setPointerCapture(event.pointerId);
  updateCanvasCursor();
}

function pan(event) {
  if (!isPanning || event.pointerId !== panPointerId) {
    return;
  }

  event.preventDefault();
  const position = pointerPosition(event);
  view.offsetX += position.x - lastX;
  view.offsetY += position.y - lastY;
  lastX = position.x;
  lastY = position.y;
  renderCanvas();
}

function stopPanning(event) {
  if (!isPanning || event.pointerId !== panPointerId) {
    return;
  }

  isPanning = false;
  panPointerId = null;

  if (canvas.hasPointerCapture(event.pointerId)) {
    canvas.releasePointerCapture(event.pointerId);
  }

  updateCanvasCursor();
}

function handlePointerDown(event) {
  if (shouldStartPanning(event)) {
    startPanning(event);
    return;
  }

  if (isTextEditorOpen()) {
    event.preventDefault();
    commitTextEditor();
    return;
  }

  if (isAddingText) {
    placeText(event);
    return;
  }

  if (event.button === undefined || event.button === 0) {
    const worldPoint = screenToWorld(pointerPosition(event));
    const hitTextLayer = findTextAtPoint(worldPoint);

    if (hitTextLayer) {
      event.preventDefault();
      selectTextLayer(hitTextLayer.id);
      return;
    }

    const hitImageLayer = findImageAtPoint(worldPoint);

    if (activeTextId !== null) {
      event.preventDefault();
      clearActiveTextLayer();
      return;
    }

    if (activeImageId !== null) {
      const currentActiveImageId = activeImageId;
      clearActiveImageLayer();

      if (!hitImageLayer || hitImageLayer.id !== currentActiveImageId) {
        event.preventDefault();
        return;
      }
    }
  }

  startDrawing(event);
}

function handleCanvasDoubleClick(event) {
  if (event.button !== undefined && event.button !== 0) {
    return;
  }

  const hitTextLayer = findTextAtPoint(screenToWorld(pointerPosition(event)));

  if (!hitTextLayer) {
    return;
  }

  event.preventDefault();
  editTextLayer(hitTextLayer);
}

function handlePointerMove(event) {
  if (isPanning) {
    pan(event);
  } else {
    draw(event);
  }
}

function handlePointerUp(event) {
  stopPanning(event);
  stopDrawing(event);
}

function clearCanvas() {
  saveUndoState();
  strokes.length = 0;
  currentStroke = null;
  stopDotGrowth();
  renderCanvas();
}

function clearAllCanvas() {
  saveUndoState();
  cancelTextEditor();
  images.length = 0;
  strokes.length = 0;
  textLayers.length = 0;
  activeImageAction = null;
  activeTextAction = null;
  activeMapLayerPointerId = null;
  activeImageId = null;
  activeTextId = null;
  currentStroke = null;
  mapLayerDragStart = null;
  imageUpload.value = "";
  stopAddingText();
  stopDotGrowth();
  renderCanvas();
}

function zoomAt(screenX, screenY, nextScale) {
  const worldPoint = screenToWorld({ x: screenX, y: screenY });
  view.scale = clamp(nextScale, minZoom, maxZoom);
  view.offsetX = screenX - worldPoint.x * view.scale;
  view.offsetY = screenY - worldPoint.y * view.scale;
  renderCanvas();
}

function saveDrawing() {
  const exportCanvas = document.createElement("canvas");
  const exportContext = exportCanvas.getContext("2d");
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const downloadLink = document.createElement("a");

  commitTextEditor();
  renderCanvas();
  exportCanvas.width = canvas.width;
  exportCanvas.height = canvas.height;
  exportContext.fillStyle = getComputedStyle(document.body).backgroundColor || "#ffffff";
  exportContext.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  exportContext.drawImage(canvas, 0, 0);

  downloadLink.href = exportCanvas.toDataURL("image/png");
  downloadLink.download = `doodle-${timestamp}.png`;
  downloadLink.style.display = "none";
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
}

sizeInput.addEventListener("input", () => {
  sizeValue.textContent = sizeInput.value;
  updateRangeProgress(sizeInput);
});
modeButton.addEventListener("click", toggleBrushModeMenu);
modeOptionButtons.forEach((button) => {
  button.addEventListener("click", () => {
    selectBrushMode(button.dataset.brushMode);
  });
});
textEditor.addEventListener("input", () => {
  normalizeTextEditorValue();
  resizeTextEditor();
});
textEditor.addEventListener("blur", commitTextEditor);
textEditor.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    textEditor.blur();
    return;
  }

  if (event.key === "Escape") {
    event.preventDefault();
    cancelTextEditor();
    modeButton.focus();
  }
});
gridToggleInput.addEventListener("change", () => {
  isGridVisible = gridToggleInput.checked;
  updateBrushModeButton();
  renderCanvas();
});
mapToggleButton.addEventListener("click", toggleMapPicker);
mapCloseButton.addEventListener("click", closeMapPicker);
mapStyleButtons.forEach((button) => {
  button.addEventListener("click", () => {
    selectMapStyle(button.dataset.mapStyle);
  });
});
mapSearchForm.addEventListener("submit", searchMapAddress);
mapSearchInput.addEventListener("input", scheduleMapSearchSuggestions);
mapSearchInput.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    hideMapSearchResults();
  }
});
mapSearchResultsElement.addEventListener("click", (event) => {
  const resultButton = event.target.closest("[data-map-search-index]");

  if (!resultButton) {
    return;
  }

  selectMapSearchResult(mapSearchResults[Number(resultButton.dataset.mapSearchIndex)]);
});
mapZoomInButton.addEventListener("click", () => {
  setMapZoom(mapState.zoom + 1);
});
mapZoomOutButton.addEventListener("click", () => {
  setMapZoom(mapState.zoom - 1);
});
mapAddButton.addEventListener("click", addCurrentMapToCanvas);
mapPreviewCanvas.addEventListener("pointerdown", startMapPreviewPan);
mapPreviewCanvas.addEventListener("pointermove", updateMapPreviewPan);
mapPreviewCanvas.addEventListener("pointerup", finishMapPreviewPan);
mapPreviewCanvas.addEventListener("pointercancel", finishMapPreviewPan);
mapPreviewCanvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const zoomDelta = event.deltaY < 0 ? 1 : -1;

  setMapZoom(mapState.zoom + zoomDelta, mapPreviewPosition(event));
}, { passive: false });

imageUpload.addEventListener("change", () => {
  Array.from(imageUpload.files).forEach(loadImageFile);
  imageUpload.value = "";
});
importButton.addEventListener("click", () => {
  imageUpload.click();
});
imageControlsLayer.addEventListener("pointerdown", (event) => {
  const mapPanElement = event.target.closest("[data-map-layer-action=\"pan\"]");

  if (mapPanElement) {
    const imageLayer = findImageById(mapPanElement.dataset.imageId);

    if (imageLayer) {
      startMapLayerPan(event, imageLayer);
    }

    return;
  }

  const textActionElement = event.target.closest("[data-text-action]");

  if (textActionElement) {
    const textLayer = findTextById(textActionElement.dataset.textId);

    if (textLayer) {
      startTextAction(event, textActionElement.dataset.textAction, textLayer);
    }

    return;
  }

  const actionElement = event.target.closest("[data-image-action]");

  if (!actionElement) {
    return;
  }

  const imageLayer = findImageById(actionElement.dataset.imageId);

  if (imageLayer) {
    startImageAction(event, actionElement.dataset.imageAction, imageLayer);
  }
});
imageControlsLayer.addEventListener("input", (event) => {
  const textOpacityInput = event.target.closest("[data-text-opacity]");

  if (textOpacityInput) {
    const valueLabel = textOpacityInput.parentElement.querySelector(".image-opacity-value");
    updateRangeProgress(textOpacityInput);
    updateTextOpacity(textOpacityInput.dataset.textOpacity, textOpacityInput.value, valueLabel);
    return;
  }

  const opacityInput = event.target.closest("[data-image-opacity]");

  if (!opacityInput) {
    return;
  }

  const valueLabel = opacityInput.parentElement.querySelector(".image-opacity-value");
  updateRangeProgress(opacityInput);
  updateImageOpacity(opacityInput.dataset.imageOpacity, opacityInput.value, valueLabel);
});
imageControlsLayer.addEventListener("click", (event) => {
  const editButton = event.target.closest("[data-image-edit]");

  if (editButton) {
    toggleImageLayerEdit(editButton.dataset.imageEdit);
    return;
  }

  const mapZoomButton = event.target.closest("[data-map-layer-zoom]");

  if (mapZoomButton) {
    zoomMapLayer(findImageById(mapZoomButton.dataset.mapLayerZoom), mapZoomButton.dataset.mapLayerZoomDirection);
    return;
  }

  const mapPanButton = event.target.closest("[data-map-layer-pan]");

  if (mapPanButton) {
    toggleMapLayerPan(findImageById(mapPanButton.dataset.mapLayerPan));
    return;
  }

  const textDeleteButton = event.target.closest("[data-text-delete]");

  if (textDeleteButton) {
    deleteText(textDeleteButton.dataset.textDelete);
    return;
  }

  const deleteButton = event.target.closest("[data-image-delete]");

  if (deleteButton) {
    deleteImage(deleteButton.dataset.imageDelete);
  }
});
imageControlsLayer.addEventListener("wheel", (event) => {
  const mapPanElement = event.target.closest("[data-map-layer-action=\"pan\"]");

  if (!mapPanElement) {
    return;
  }

  event.preventDefault();
  zoomMapLayer(findImageById(mapPanElement.dataset.imageId), event.deltaY < 0 ? "in" : "out");
}, { passive: false });
colorButton.addEventListener("click", toggleColorPicker);
colorControl.addEventListener("mouseenter", () => {
  clearTimeout(colorPickerCloseTimer);
});
colorControl.addEventListener("mouseleave", closeColorPickerSoon);
colorOptionButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setPenColor(colorOptionValue(button));
    closeColorPicker();
    colorButton.focus();
  });
});
hexColorInput.addEventListener("input", () => {
  setPenColor(hexColorInput.value);
});
hexColorInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    setPenColor(hexColorInput.value);
    closeColorPicker();
    colorButton.focus();
  }
});
clearButton.addEventListener("click", toggleClearMenu);
clearDrawingButton.addEventListener("click", () => {
  clearCanvas();
  closeClearMenu();
});
clearAllButton.addEventListener("click", () => {
  clearAllCanvas();
  closeClearMenu();
});
saveButton.addEventListener("click", saveDrawing);
canvas.addEventListener("wheel", (event) => {
  event.preventDefault();
  const position = pointerPosition(event);
  const zoomFactor = Math.exp(-event.deltaY * 0.0015);
  zoomAt(position.x, position.y, view.scale * zoomFactor);
}, { passive: false });
document.addEventListener("pointerdown", (event) => {
  if (activeTextId !== null && event.target !== canvas && !isTextControlTarget(event.target)) {
    clearActiveTextLayer();
  }

  if (activeImageId !== null && event.target !== canvas && !isImageControlTarget(event.target)) {
    clearActiveImageLayer();
  }

  if (!clearMenu.hidden && !clearControl.contains(event.target)) {
    closeClearMenu();
  }

  if (!modeMenu.hidden && !modeControl.contains(event.target)) {
    closeBrushModeMenu();
  }

  if (!isColorPickerOpen || colorControl.contains(event.target)) {
    return;
  }

  closeColorPicker();

  if (event.target === canvas) {
    event.preventDefault();
    event.stopPropagation();
  }
}, true);
document.addEventListener("keydown", (event) => {
  const isUndoShortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z";

  if (event.key === "Escape" && isAddingText) {
    stopAddingText();
    modeButton.focus();
    return;
  }

  if (event.key === "Escape" && isColorPickerOpen) {
    closeColorPicker();
    colorButton.focus();
    return;
  }

  if (event.key === "Escape" && !clearMenu.hidden) {
    closeClearMenu();
    clearButton.focus();
    return;
  }

  if (event.key === "Escape" && !modeMenu.hidden) {
    closeBrushModeMenu();
    modeButton.focus();
    return;
  }

  if (event.key === "Escape" && isMapPickerOpen) {
    closeMapPicker();
    mapToggleButton.focus();
    return;
  }

  if (isTextField(event.target)) {
    return;
  }

  if (isUndoShortcut) {
    event.preventDefault();
    undoLastAction();
  }
});
document.addEventListener("pointermove", updateImageAction);
document.addEventListener("pointermove", updateTextAction);
document.addEventListener("pointermove", updateMapLayerPan);
document.addEventListener("pointerup", finishImageAction);
document.addEventListener("pointerup", finishTextAction);
document.addEventListener("pointerup", finishMapLayerPan);
document.addEventListener("pointercancel", finishImageAction);
document.addEventListener("pointercancel", finishTextAction);
document.addEventListener("pointercancel", finishMapLayerPan);
canvas.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});
canvas.addEventListener("dblclick", handleCanvasDoubleClick);
canvas.addEventListener("pointerdown", handlePointerDown);
canvas.addEventListener("pointermove", handlePointerMove);
canvas.addEventListener("pointerup", handlePointerUp);
canvas.addEventListener("pointercancel", handlePointerUp);
window.addEventListener("resize", () => {
  resizeCanvas();
  renderMapPreview();
});
document.fonts?.ready?.then(() => renderCanvas());

syncColorOptions();
updateColorPreview();
updateRangeProgress(sizeInput);
isGridVisible = gridToggleInput.checked;
updateBrushModeButton();
stopAddingText();
updateCanvasCursor();
resizeCanvas();

/* ==========================================================================
   PBWZ AMIGA WORKBENCH 2.6 — MAIN APPLICATION CONTROLLER
   Controls SVG Floppy Boot + Parallel GitHub CDN Preloader (version.txt,
   last-changes.txt, platform-info.json & tile-gfx.jpg + SVG Fallback),
   4-Step FlashMaster with esptool-js Single-Bundle Multi-Chip Stub Engine,
   Hardware Mismatch Warning, Non-Intrusive Live UART + "/version" C&C,
   DiagScope Visualizer, Intelligent AmigaShell CLI & Hidden CTF Admin Panel
   ========================================================================== */

import {
  ESP_CHIP_IDS,
  BAUD_RATES,
  SUMMARY_MAX_LENGTH,
  UNIVERSAL_FLASHER_ID,
  isUniversalFlasherProject,
  buildTilePlaceholderSvgDataUri,
  getProjectTileImageCandidates,
  isLocalAssetImage,
  createEmptyProjectTemplate,
  normalizeGithubUrl,
  loadProjectsCatalog,
  fetchPlatformInfoFromGithub,
  applyPlatformInfoToProject,
  fetchLiveCdnReleaseInfo,
  preloadAllProjectsFromCdn,
  checkLocalAdminServer,
  saveProjectsToLocalServer,
  uploadImageToLocalServer
} from "./firmware-catalog.js";
import { WebSerialEspAdapter } from "./esp-serial-adapter.js";
import {
  LANGUAGES,
  detectInitialLanguage,
  saveSessionLanguage,
  getLangMeta,
  getNextLangCode,
  translate,
  getTargetSummary
} from "./i18n.js";

const state = {
  lang: detectInitialLanguage(),
  projects: [],
  liveCdnByProjectId: {},
  liveFetchSeq: 0,
  catalogSchemaVersion: 2,
  catalogOk: true,
  catalogError: null,
  selectedTargetId: "pbwz26-p4",
  activeView: "flasher", // flasher | diag | vault | info
  shellMode: "split",    // split | expanded | minimized
  detectedHw: null,
  hwMismatch: null,
  versionStatus: null,   // { installedVersion, onlineVersion, behind }
  adminOpen: false,
  adminWritable: false,
  adminSelectedIndex: 0,
  adminDirty: false,
  dragSrcIndex: null,
  universalFiles: {
    fw: null, // { name, bytes, sizeKB }
    bl: null,
    pt: null
  },
  matrixRaf: null,
  wbTheme: "wb13",       // wb13 | wb20
  scanlines: true,
  monitorPowered: true,
  bootTimer: null
};

function t(key, vars = {}) {
  return translate(state.lang, key, vars);
}

/* DOM References */
const els = {
  crtTube: document.getElementById("crtTube"),
  kickstartScreen: document.getElementById("kickstartScreen"),
  bootFloppyGroup: document.getElementById("bootFloppyGroup"),
  bootFloppyShutter: document.getElementById("bootFloppyShutter"),
  bootStatusLabel: document.getElementById("bootStatusLabel"),
  bootTrackCounter: document.getElementById("bootTrackCounter"),
  bootProgressBar: document.getElementById("bootProgressBar"),
  bootSubLog: document.getElementById("bootSubLog"),
  btnSkipBoot: document.getElementById("btnSkipBoot"),

  workbenchOs: document.getElementById("workbenchOs"),
  wbDesktopArea: document.getElementById("wbDesktopArea"),
  mainWbWindow: document.getElementById("mainWbWindow"),
  catalogErrorBanner: document.getElementById("catalogErrorBanner"),
  catalogErrorMsg: document.getElementById("catalogErrorMsg"),
  btnReloadCatalog: document.getElementById("btnReloadCatalog"),

  topChipBadge: document.getElementById("topChipBadge"),
  topPortBadge: document.getElementById("topPortBadge"),
  btnTopThemeSwitch: document.getElementById("btnTopThemeSwitch"),
  langControl: document.getElementById("langControl"),
  btnLangCycle: document.getElementById("btnLangCycle"),
  langActiveFlag: document.getElementById("langActiveFlag"),
  langActiveCode: document.getElementById("langActiveCode"),
  btnLangMenu: document.getElementById("btnLangMenu"),
  langMenuDropdown: document.getElementById("langMenuDropdown"),
  readmeContentBody: document.getElementById("readmeContentBody"),

  mainWinTitle: document.getElementById("mainWinTitle"),
  viewFlasher: document.getElementById("viewFlasher"),
  viewDiag: document.getElementById("viewDiag"),
  viewVault: document.getElementById("viewVault"),
  viewInfo: document.getElementById("viewInfo"),

  controllerGrid: document.getElementById("controllerGrid"),
  selectedArchHint: document.getElementById("selectedArchHint"),
  btnChanStable: document.getElementById("btnChanStable"),
  btnChanBeta: document.getElementById("btnChanBeta"),
  firmwareVersionBox: document.getElementById("firmwareVersionBox"),
  firmwareDetailsBox: document.getElementById("firmwareDetailsBox"),
  step2ProjectPanel: document.getElementById("step2ProjectPanel"),
  step2UniversalPanel: document.getElementById("step2UniversalPanel"),
  univFwFile: document.getElementById("univFwFile"),
  univFwName: document.getElementById("univFwName"),
  univFwOffset: document.getElementById("univFwOffset"),
  univFwClear: document.getElementById("univFwClear"),
  univBlFile: document.getElementById("univBlFile"),
  univBlName: document.getElementById("univBlName"),
  univBlOffset: document.getElementById("univBlOffset"),
  univBlClear: document.getElementById("univBlClear"),
  univPtFile: document.getElementById("univPtFile"),
  univPtName: document.getElementById("univPtName"),
  univPtOffset: document.getElementById("univPtOffset"),
  univPtClear: document.getElementById("univPtClear"),
  univBaudSelect: document.getElementById("univBaudSelect"),
  univStubToggle: document.getElementById("univStubToggle"),
  univEraseToggle: document.getElementById("univEraseToggle"),
  univStdPtFallback: document.getElementById("univStdPtFallback"),
  btnUnivEraseOnly: document.getElementById("btnUnivEraseOnly"),
  univStatusHint: document.getElementById("univStatusHint"),

  chkKeepProfiles: document.getElementById("chkKeepProfiles"),
  chkCustomStub: document.getElementById("chkCustomStub"),

  deviceVersionBadge: document.getElementById("deviceVersionBadge"),
  portInfoText: document.getElementById("portInfoText"),
  hwMismatchBanner: document.getElementById("hwMismatchBanner"),
  hwMismatchText: document.getElementById("hwMismatchText"),
  btnConnectSerial: document.getElementById("btnConnectSerial"),
  btnStartFlash: document.getElementById("btnStartFlash"),
  btnQuickVerify: document.getElementById("btnQuickVerify"),
  flashStageText: document.getElementById("flashStageText"),
  flashPercentText: document.getElementById("flashPercentText"),
  flashProgressFill: document.getElementById("flashProgressFill"),
  projectGithubLink: document.getElementById("projectGithubLink"),

  btnToggleTelemetry: document.getElementById("btnToggleTelemetry"),
  pinMatrixGrid: document.getElementById("pinMatrixGrid"),
  gyroBubble: document.getElementById("gyroBubble"),
  diagImuName: document.getElementById("diagImuName"),
  diagPitchVal: document.getElementById("diagPitchVal"),
  diagRollVal: document.getElementById("diagRollVal"),
  diagBridgeStatus: document.getElementById("diagBridgeStatus"),
  btnSimMacRoll: document.getElementById("btnSimMacRoll"),
  romVaultTableBody: document.getElementById("romVaultTableBody"),

  amigaShellWindow: document.getElementById("amigaShellWindow"),
  iconAmigaShell: document.getElementById("iconAmigaShell"),
  shellLiveBadge: document.getElementById("shellLiveBadge"),
  iconReplayBoot: document.getElementById("iconReplayBoot"),
  btnShellExpand: document.getElementById("btnShellExpand"),
  btnShellClear: document.getElementById("btnShellClear"),
  btnShellMinimize: document.getElementById("btnShellMinimize"),
  shellConnLabel: document.getElementById("shellConnLabel"),
  amigaShellOutput: document.getElementById("amigaShellOutput"),
  amigaShellForm: document.getElementById("amigaShellForm"),
  amigaShellInput: document.getElementById("amigaShellInput"),
  minimizedShellBar: document.getElementById("minimizedShellBar"),
  minimizedShellLastLine: document.getElementById("minimizedShellLastLine"),

  /* Hidden CTF Gate & Matrix Canvas */
  btnEasterEggStripes: document.getElementById("btnEasterEggStripes"),
  ctfAuthModal: document.getElementById("ctfAuthModal"),
  ctfMatrixCanvas: document.getElementById("ctfMatrixCanvas"),
  ctfAuthForm: document.getElementById("ctfAuthForm"),
  ctfPassInput: document.getElementById("ctfPassInput"),
  ctfErrorMsg: document.getElementById("ctfErrorMsg"),
  btnCtfClose: document.getElementById("btnCtfClose"),
  btnCtfCancel: document.getElementById("btnCtfCancel"),

  /* Admin Panel Controls */
  adminPanelWindow: document.getElementById("adminPanelWindow"),
  btnAdminExpand: document.getElementById("btnAdminExpand"),
  btnAdminClose: document.getElementById("btnAdminClose"),
  adminModeBadge: document.getElementById("adminModeBadge"),
  adminSaveStatus: document.getElementById("adminSaveStatus"),
  adminProjectSelect: document.getElementById("adminProjectSelect"),
  btnAdminAdd: document.getElementById("btnAdminAdd"),
  btnAdminDelete: document.getElementById("btnAdminDelete"),
  admId: document.getElementById("admId"),
  admName: document.getElementById("admName"),
  admShortChip: document.getElementById("admShortChip"),
  admChipId: document.getElementById("admChipId"),
  admSummary: document.getElementById("admSummary"),
  admSummaryCount: document.getElementById("admSummaryCount"),
  admArch: document.getElementById("admArch"),
  admGithubUrl: document.getElementById("admGithubUrl"),
  admImage: document.getElementById("admImage"),
  admImageUpload: document.getElementById("admImageUpload"),
  btnAdminImgReload: document.getElementById("btnAdminImgReload"),
  admChannel: document.getElementById("admChannel"),
  admFirmwarePath: document.getElementById("admFirmwarePath"),
  admBaud: document.getElementById("admBaud"),
  admMockPort: document.getElementById("admMockPort"),
  admImu: document.getElementById("admImu"),
  admBridge: document.getElementById("admBridge"),
  admMockMac: document.getElementById("admMockMac"),
  btnAdminPreviewReload: document.getElementById("btnAdminPreviewReload"),
  adminPreviewCard: document.getElementById("adminPreviewCard"),
  adminPreviewImg: document.getElementById("adminPreviewImg"),
  adminPreviewChip: document.getElementById("adminPreviewChip"),
  adminPreviewBeta: document.getElementById("adminPreviewBeta"),
  adminPreviewTitle: document.getElementById("adminPreviewTitle"),
  adminPreviewSummary: document.getElementById("adminPreviewSummary"),
  btnAdminSave: document.getElementById("btnAdminSave"),
  btnAdminDownload: document.getElementById("btnAdminDownload"),
  btnAdminReloadFile: document.getElementById("btnAdminReloadFile"),

  /* Admin One-Time GitHub Config Import Modal */
  btnOpenGithubImport: document.getElementById("btnOpenGithubImport"),
  githubImportModal: document.getElementById("githubImportModal"),
  btnGhImportClose: document.getElementById("btnGhImportClose"),
  btnGhImportCancel: document.getElementById("btnGhImportCancel"),
  ghImportForm: document.getElementById("ghImportForm"),
  ghImportUrlInput: document.getElementById("ghImportUrlInput"),
  ghImportChanStable: document.getElementById("ghImportChanStable"),
  ghImportChanBeta: document.getElementById("ghImportChanBeta"),
  ghImportStatusMsg: document.getElementById("ghImportStatusMsg"),
  btnGhImportRun: document.getElementById("btnGhImportRun"),

  btnToggleScanlines: document.getElementById("btnToggleScanlines"),
  btnBezelTheme: document.getElementById("btnBezelTheme"),
  btnMonitorPower: document.getElementById("btnMonitorPower"),
  monitorPowerLed: document.getElementById("monitorPowerLed"),
  amigaPowerLed: document.getElementById("amigaPowerLed"),
  amigaDriveLed: document.getElementById("amigaDriveLed")
};

/* Helpers */
function getActiveTarget() {
  return state.projects.find((p) => p.id === state.selectedTargetId) || state.projects[0];
}

function getActiveLiveInfo() {
  const target = getActiveTarget();
  return target ? (state.liveCdnByProjectId[target.id] || null) : null;
}

function getActiveFirmware() {
  const target = getActiveTarget();
  if (!target) return null;
  const baseFw = target.firmware;
  const live = state.liveCdnByProjectId[target.id];
  if (!live) return baseFw;
  return {
    ...baseFw,
    version: live.version || baseFw.version,
    date: live.date || baseFw.date,
    size: live.size || baseFw.size,
    partitions: live.partitions?.length ? live.partitions : baseFw.partitions
  };
}

function appendCacheBust(url) {
  if (!url) return "";
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith("data:")) return trimmed;
  const sep = trimmed.includes("?") ? "&" : "?";
  return `${trimmed}${sep}r=${Date.now()}`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/* Binds multi-tier tile-gfx.jpg fallback ending with a generated SVG placeholder */
function attachTileImageWithSvgFallback(imgEl, project, forceBust = false) {
  if (!imgEl || !project) return;
  const hasLocalImg = isLocalAssetImage(project.image);
  const liveTile = (!forceBust && !hasLocalImg) ? state.liveCdnByProjectId[project.id]?.tileImageUrl : null;
  const candidates = getProjectTileImageCandidates(project);
  const queue = liveTile
    ? [liveTile, ...candidates.filter((c) => c !== liveTile)]
    : candidates.map((c) => (forceBust && !c.startsWith("data:") ? appendCacheBust(c) : c));

  let idx = 0;
  imgEl.style.opacity = "1";
  imgEl.onerror = () => {
    idx++;
    if (idx < queue.length) {
      imgEl.src = queue[idx];
    } else {
      imgEl.onerror = null;
      imgEl.src = buildTilePlaceholderSvgDataUri(project);
    }
  };
  imgEl.src = queue[0] || buildTilePlaceholderSvgDataUri(project);
}

/* ==========================================================================
   AMIGASHELL LOGGING & ASCII BANNER (UI LOGS + LIVE UART SIDE-BY-SIDE)
   ========================================================================== */
function shellPrint(text, cssClass = "") {
  const line = document.createElement("div");
  line.className = `shell-line ${cssClass}`.trim();
  line.textContent = text;
  els.amigaShellOutput.appendChild(line);
  els.amigaShellOutput.scrollTop = els.amigaShellOutput.scrollHeight;

  if (text.trim() && !text.startsWith("====")) {
    els.minimizedShellLastLine.textContent = `1.DF0:PBWZ> ${text.trim().slice(0, 88)}`;
  }
}

function printAmigaAsciiWelcome() {
  els.amigaShellOutput.innerHTML = "";
  const banner = [
    "╔══════════════════════════════════════════════╗",
    "║ COMMODORE AMIGA • PBWZ FLASH & UART SHELL    ║",
    "║ esptool-js v0.7.1 • ALL ESP STUBS BUNDLED    ║",
    "╚══════════════════════════════════════════════╝"
  ];
  banner.forEach((b) => shellPrint(b, "t-ascii"));
  shellPrint(t("shellWelcome1"), "t-info");
  shellPrint(t("shellWelcome2"), "t-dim");
}

/* ==========================================================================
   REAL WEBSERIAL + ESPTOOL-JS + LIVE UART ADAPTER INSTANCE
   ========================================================================== */
const espAdapter = new WebSerialEspAdapter({
  t: (key, vars) => t(key, vars),
  onLog: (msg, cls) => shellPrint(msg, cls),
  onDriveActivity: (active) => {
    els.amigaDriveLed.classList.toggle("is-active", Boolean(active));
  },
  onHardwareCheck: (detectedHw, mismatch) => {
    state.detectedHw = detectedHw;
    state.hwMismatch = mismatch;
    renderHardwareMismatchBanner();
    updateConnectionBadges();
  },
  onVersionRead: (verStatus) => {
    state.versionStatus = verStatus;
    renderDeviceVersionBadge();
  },
  onDisconnect: () => {
    state.detectedHw = null;
    state.hwMismatch = null;
    state.versionStatus = null;
    renderHardwareMismatchBanner();
    renderDeviceVersionBadge();
    updateConnectionBadges();
    els.flashStageText.textContent = t("flashDisconnected");
  },
  onTelemetry: ({ pitch, roll, activePin }) => {
    els.diagPitchVal.textContent = `${pitch >= 0 ? "+" : ""}${pitch.toFixed(1)}°`;
    els.diagRollVal.textContent = `${roll >= 0 ? "+" : ""}${roll.toFixed(1)}°`;

    const clamp = (v) => Math.max(10, Math.min(90, 50 + v * 2.2));
    els.gyroBubble.style.left = `${clamp(pitch)}%`;
    els.gyroBubble.style.top = `${clamp(roll)}%`;

    const indicators = els.pinMatrixGrid.querySelectorAll(".pin-indicator");
    indicators.forEach((node) => {
      if (node.dataset.manualHold === "1") return;
      node.classList.toggle("is-pressed", node.dataset.pin === activePin);
    });
  }
});

function renderHardwareMismatchBanner() {
  if (!els.hwMismatchBanner || !els.hwMismatchText) return;
  if (espAdapter.connected && state.hwMismatch && state.hwMismatch.summary) {
    els.hwMismatchText.textContent = state.hwMismatch.summary;
    els.hwMismatchBanner.style.display = "block";
  } else {
    els.hwMismatchText.textContent = "";
    els.hwMismatchBanner.style.display = "none";
  }
}

function renderDeviceVersionBadge() {
  if (!els.deviceVersionBadge) return;
  if (!espAdapter.connected || !state.versionStatus) {
    els.deviceVersionBadge.style.display = "none";
    return;
  }

  els.deviceVersionBadge.style.display = "inline-block";
  els.deviceVersionBadge.classList.remove("is-up-to-date", "is-behind", "is-muted");

  const { installedVersion, behind } = state.versionStatus;
  if (!installedVersion || installedVersion === "cant read") {
    els.deviceVersionBadge.textContent = t("devVerCantRead");
    els.deviceVersionBadge.classList.add("is-muted");
  } else if (typeof behind === "number" && behind > 0) {
    els.deviceVersionBadge.textContent = t("devVerBehind", { ver: installedVersion, behind });
    els.deviceVersionBadge.classList.add("is-behind");
  } else if (typeof behind === "number" && behind === 0) {
    els.deviceVersionBadge.textContent = t("devVerUpToDate", { ver: installedVersion });
    els.deviceVersionBadge.classList.add("is-up-to-date");
  } else {
    els.deviceVersionBadge.textContent = t("devVerSimple", { ver: installedVersion });
  }
}

/* ==========================================================================
   0. LOAD PROJECTS CATALOG & PRELOAD ALL GITHUB CDN ASSETS DURING BOOT
   ========================================================================== */
async function reloadCatalogFromJson(announce = true, preloadAll = true) {
  const result = await loadProjectsCatalog();
  state.projects = result.projects;
  state.catalogSchemaVersion = result.schemaVersion;
  state.catalogOk = result.ok;
  state.catalogError = result.error;
  state.adminDirty = false;

  if (!state.projects.some((p) => p.id === state.selectedTargetId)) {
    state.selectedTargetId = state.projects[0]?.id || "";
  }

  if (state.adminSelectedIndex >= state.projects.length) {
    state.adminSelectedIndex = Math.max(0, state.projects.length - 1);
  }

  if (!result.ok) {
    els.catalogErrorBanner.style.display = "flex";
    els.catalogErrorMsg.textContent = result.error;
    shellPrint(`[CONFIG-ERROR] ${result.error}`, "t-err");
  } else {
    els.catalogErrorBanner.style.display = "none";
    if (result.warnings.length > 0) {
      els.catalogErrorBanner.style.display = "flex";
      els.catalogErrorMsg.textContent = result.warnings.join(" | ");
      result.warnings.forEach((w) => shellPrint(`[CONFIG-WARN] ${w}`, "t-accent"));
    } else if (announce) {
      shellPrint(`[CONFIG] Loaded ${state.projects.length} project tiles from data/projects.json.`, "t-ok");
    }
  }

  renderAllTargetBoundUI();
  renderRomVaultTable();

  if (preloadAll) {
    // Background preload of version.txt, last-changes.txt, platform-info.json & tile-gfx.jpg for ALL projects during boot
    preloadAllProjectsFromCdn(state.projects, (projId, liveData) => {
      state.liveCdnByProjectId[projId] = liveData;
      // Update tile image smoothly if already rendered in grid
      const tileImg = els.controllerGrid.querySelector(`img[data-proj-img="${projId}"]`);
      if (tileImg && liveData.tileImageUrl && tileImg.src !== liveData.tileImageUrl) {
        tileImg.src = liveData.tileImageUrl;
      }
      if (getActiveTarget()?.id === projId) {
        renderFirmwareControls();
        if (espAdapter.connected) {
          espAdapter.recheckForTarget(getActiveTarget(), liveData);
        }
      }
      renderRomVaultTable();
    });
  } else {
    refreshLiveCdnInfoForActiveTarget();
  }

  if (state.adminOpen) {
    renderAdminProjectSelect();
    populateAdminForm();
  }
}

/* ==========================================================================
   0B. LIVE GITHUB CDN VERSION & CHANGELOG FETCH FOR ACTIVE TARGET
   ========================================================================== */
async function refreshLiveCdnInfoForActiveTarget(forceRefresh = false) {
  const target = getActiveTarget();
  if (!target) return;
  const reqSeq = ++state.liveFetchSeq;
  const live = await fetchLiveCdnReleaseInfo(target, forceRefresh);
  if (!live || reqSeq !== state.liveFetchSeq) return;

  state.liveCdnByProjectId[target.id] = live;
  if (getActiveTarget()?.id === target.id) {
    renderFirmwareControls();
    renderRomVaultTable();
    const tileImg = els.controllerGrid.querySelector(`img[data-proj-img="${target.id}"]`);
    if (tileImg && live.tileImageUrl) {
      tileImg.src = live.tileImageUrl;
    }
    if (espAdapter.connected) {
      espAdapter.recheckForTarget(target, live);
    }
  }
}

/* ==========================================================================
   1. SVG FLOPPY BOOT SEQUENCE (DF0: PBWZ-WORKBENCH)
   ========================================================================== */
function runFloppyBootSequence() {
  if (state.bootTimer) {
    clearInterval(state.bootTimer);
    state.bootTimer = null;
  }

  els.kickstartScreen.classList.remove("is-hidden");

  [els.bootFloppyGroup, els.bootFloppyShutter].forEach((node) => {
    if (!node) return;
    node.style.animation = "none";
    void node.offsetHeight;
    node.style.animation = "";
  });

  const bootSteps = [
    { trk: 0,  pct: 6,  msg: t("bootStep0") },
    { trk: 7,  pct: 24, msg: t("bootStep1") },
    { trk: 16, pct: 48, msg: t("bootStep2") },
    { trk: 27, pct: 76, msg: t("bootStep3") },
    { trk: 39, pct: 100, msg: t("bootStep4") }
  ];

  let stepIdx = 0;
  els.bootProgressBar.style.width = "0%";
  els.bootTrackCounter.textContent = "TRK 00 / 39";
  els.bootStatusLabel.textContent = t("bootInserting");

  state.bootTimer = setInterval(() => {
    const item = bootSteps[stepIdx];
    if (!item) {
      finishBootSequence();
      return;
    }

    els.amigaDriveLed.classList.toggle("is-active", stepIdx % 2 === 0 || stepIdx === 3);
    els.bootTrackCounter.textContent = `TRK ${String(item.trk).padStart(2, "0")} / 39`;
    els.bootProgressBar.style.width = `${item.pct}%`;
    els.bootSubLog.textContent = item.msg;
    if (stepIdx >= 1) {
      els.bootStatusLabel.textContent = t("bootBooting");
    }
    stepIdx++;
  }, 470);
}

function finishBootSequence() {
  if (state.bootTimer) {
    clearInterval(state.bootTimer);
    state.bootTimer = null;
  }
  els.amigaDriveLed.classList.remove("is-active");
  els.kickstartScreen.classList.add("is-hidden");
}

/* ==========================================================================
   2. RENDER CONTROLLER CARDS, STEP 2 FLASH OPTIONS & ROM VAULT
   ========================================================================== */
function clearDropIndicators() {
  els.controllerGrid.querySelectorAll(".controller-card").forEach((card) => {
    card.classList.remove("is-drag-source", "is-drop-before", "is-drop-after");
  });
}

function updateUniversalStatusHint() {
  if (!els.univStatusHint) return;
  const loaded = [];
  if (state.universalFiles.fw) loaded.push(`FW (${state.universalFiles.fw.sizeKB} KB)`);
  if (state.universalFiles.bl) loaded.push(`BL (${state.universalFiles.bl.sizeKB} KB)`);
  if (state.universalFiles.pt) loaded.push(`PT (${state.universalFiles.pt.sizeKB} KB)`);

  const chipInfo = espAdapter.connected && state.detectedHw
    ? `Connected: ${state.detectedHw.chipName} (${state.detectedHw.flashSizeStr})`
    : "USB Offline (auto-detect on connect)";

  const fileText = loaded.length > 0
    ? `Loaded: ${loaded.join(", ")}`
    : "No .bin files selected yet";

  els.univStatusHint.textContent = `${fileText} • ${chipInfo} • 14 stubs bundled (incl. ESP8266).`;
}

function renderControllerCards() {
  els.controllerGrid.innerHTML = "";

  state.projects.forEach((target, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const isPinned = isUniversalFlasherProject(target) || idx === 0 && target.isPinned;
    btn.className = `controller-card ${target.id === state.selectedTargetId ? "is-selected" : ""}${isPinned ? " is-pinned-tile" : ""}`;
    btn.dataset.projIndex = String(idx);
    btn.draggable = Boolean(state.adminOpen && !isPinned);

    const safeName = escapeHtml(target.name);
    const safeChip = escapeHtml(target.shortChip || target.chipId || "ESP32");
    const safeSummary = escapeHtml(getTargetSummary(state.lang, target));
    const isBeta = target.channel === "beta";
    const betaTagHtml = isBeta ? `<span class="controller-beta-tag">BETA</span>` : "";
    const pinTagHtml = state.adminOpen && isPinned ? `<span class="controller-pin-tag">PINNED</span>` : "";

    btn.innerHTML = `
      <div class="controller-thumb-wrap">
        <img data-proj-img="${escapeHtml(target.id)}" alt="${safeName}" loading="eager" />
        <div class="controller-tag-cluster">
          <span class="controller-chip-tag">${safeChip}</span>
          ${betaTagHtml}
          ${pinTagHtml}
        </div>
        <span class="controller-sel-check">${escapeHtml(t("activeBadge"))}</span>
      </div>
      <div class="controller-card-title">${safeName}</div>
      <div class="controller-card-meta">${safeSummary}</div>
    `;

    const imgEl = btn.querySelector("img");
    attachTileImageWithSvgFallback(imgEl, target, false);

    btn.addEventListener("click", async () => {
      if (espAdapter.busy) return;
      state.selectedTargetId = target.id;
      renderAllTargetBoundUI();
      refreshLiveCdnInfoForActiveTarget();
      if (state.adminOpen) {
        state.adminSelectedIndex = idx;
        renderAdminProjectSelect();
        populateAdminForm();
      }
      shellPrint(t("targetSwitched", { name: target.name, chip: target.shortChip }), "t-accent");

      // Keep USB serial connection alive when switching tiles & immediately re-evaluate hardware match!
      if (espAdapter.connected) {
        espAdapter.recheckForTarget(target, state.liveCdnByProjectId[target.id]);
      }
    });

    /* Admin-mode-only drag & drop reordering (index 0 Universal Flasher is locked) */
    if (state.adminOpen) {
      if (!isPinned) {
        btn.addEventListener("dragstart", (e) => {
          state.dragSrcIndex = idx;
          btn.classList.add("is-drag-source");
          e.dataTransfer.effectAllowed = "move";
          try {
            e.dataTransfer.setData("text/plain", String(idx));
          } catch (_) {
            /* ignore */
          }
        });

        btn.addEventListener("dragend", () => {
          state.dragSrcIndex = null;
          clearDropIndicators();
        });
      }

      btn.addEventListener("dragover", (e) => {
        if (state.dragSrcIndex === null) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        clearDropIndicators();
        if (state.dragSrcIndex !== idx) {
          if (isPinned) {
            btn.classList.add("is-drop-after");
          } else {
            const rect = btn.getBoundingClientRect();
            const isAfter = e.clientX > rect.left + rect.width / 2;
            btn.classList.add(isAfter ? "is-drop-after" : "is-drop-before");
          }
        }
      });

      btn.addEventListener("dragleave", () => {
        btn.classList.remove("is-drop-before", "is-drop-after");
      });

      btn.addEventListener("drop", (e) => {
        e.preventDefault();
        const fromIdx = state.dragSrcIndex;
        state.dragSrcIndex = null;
        clearDropIndicators();
        if (fromIdx === null || fromIdx <= 0 || fromIdx >= state.projects.length) return;

        let insertIdx;
        if (isPinned) {
          insertIdx = 1; // Always keep Universal Flasher pinned at index 0
        } else {
          const rect = btn.getBoundingClientRect();
          const isAfter = e.clientX > rect.left + rect.width / 2;
          insertIdx = isAfter ? idx + 1 : idx;
        }
        if (insertIdx === fromIdx || insertIdx === fromIdx + 1) return;

        const currentEditProj = state.projects[state.adminSelectedIndex];
        const [moved] = state.projects.splice(fromIdx, 1);
        const adjustedIdx = fromIdx < insertIdx ? insertIdx - 1 : insertIdx;
        const clampedIdx = Math.max(1, Math.min(state.projects.length, adjustedIdx));
        state.projects.splice(clampedIdx, 0, moved);

        const newSelIdx = state.projects.indexOf(currentEditProj);
        state.adminSelectedIndex = newSelIdx >= 0 ? newSelIdx : 1;
        state.adminDirty = true;

        renderAdminProjectSelect();
        renderAllTargetBoundUI();
        renderRomVaultTable();
        els.adminSaveStatus.textContent = `Reordered "${moved.name}" -> pos #${clampedIdx + 1} (unsaved *)`;
        shellPrint(`[ADMIN] Reordered "${moved.name}" to position #${clampedIdx + 1} (save JSON to persist).`, "t-accent");
      });
    }

    els.controllerGrid.appendChild(btn);
  });
}

function renderFirmwareControls() {
  const target = getActiveTarget();
  if (!target) return;

  els.topChipBadge.textContent = `${t("targetPrefix")}: ${target.name.toUpperCase()} (${target.shortChip || target.chipId})`;
  els.selectedArchHint.textContent = target.arch;
  els.diagImuName.textContent = target.imu;
  els.diagBridgeStatus.textContent = target.bridge;

  const isUniv = isUniversalFlasherProject(target);
  if (els.step2ProjectPanel && els.step2UniversalPanel) {
    els.step2ProjectPanel.style.display = isUniv ? "none" : "block";
    els.step2UniversalPanel.style.display = isUniv ? "flex" : "none";
  }

  /* Step 4 Project GitHub Link (independent of platform-info.json availability) */
  if (els.projectGithubLink) {
    const gitUrl = normalizeGithubUrl(target.githubUrl);
    if (gitUrl) {
      els.projectGithubLink.href = gitUrl;
      els.projectGithubLink.textContent = gitUrl;
      els.projectGithubLink.classList.remove("is-empty");
    } else {
      els.projectGithubLink.removeAttribute("href");
      els.projectGithubLink.textContent = t("step4NoLink");
      els.projectGithubLink.classList.add("is-empty");
    }
  }

  if (isUniv) {
    updateUniversalStatusHint();
    return;
  }

  /* STABLE / BETA indicators (inactive grey pill outputs Step 1 selection hint to AmigaShell on click) */
  const isBeta = target.channel === "beta";
  els.btnChanStable.classList.toggle("is-active", !isBeta);
  els.btnChanBeta.classList.toggle("is-active", isBeta);

  /* Read-only dark-blue version display box (keeps size readout here!) */
  const activeFw = getActiveFirmware();
  const live = state.liveCdnByProjectId[target.id];
  if (els.firmwareVersionBox) {
    if (activeFw) {
      const displayVer = live?.version || activeFw.version;
      const displayDate = live?.date || activeFw.date;
      const sizeVal = live?.size || activeFw.size;
      const sizePart = sizeVal ? `  •  ${sizeVal}` : "";
      els.firmwareVersionBox.textContent = `${displayVer}  •  [${displayDate}]${sizePart}`;
    } else {
      els.firmwareVersionBox.textContent = "n/a";
    }
  }

  /* 4-line scrollable Release-Info box + compact single-row partition pills without "(xxKB)" */
  const lines = live?.changelogLines?.length
    ? live.changelogLines
    : activeFw?.notes
      ? String(activeFw.notes).split(/\r?\n/).filter(Boolean)
      : ["No changelog entries available."];

  const changelogHtml = lines
    .map((ln) => `<div class="fw-changelog-line">${escapeHtml(ln)}</div>`)
    .join("");

  const pills = (activeFw?.partitions || [])
    .map((p) => `<span class="fw-part-pill">${escapeHtml(p.name)} @ ${escapeHtml(p.offset)}</span>`)
    .join("");

  els.firmwareDetailsBox.innerHTML = `
    <div class="fw-changelog-scroll" aria-label="Scrollable Release Changelog">
      <div><strong>${escapeHtml(t("releaseInfoLabel"))}</strong></div>
      ${changelogHtml}
    </div>
    <div class="fw-partitions-strip">${pills}</div>
  `;
}

function renderRomVaultTable() {
  els.romVaultTableBody.innerHTML = "";
  state.projects.forEach((target) => {
    const fw = target.firmware;
    if (!fw) return;
    const live = state.liveCdnByProjectId[target.id];
    const ver = live?.version || fw.version;
    const dt = live?.date || fw.date;
    const sz = live?.size || fw.size;
    const tr = document.createElement("tr");
    const chanBadge = target.channel === "beta"
      ? `<strong style="color:#ff5c5c;">BETA</strong>`
      : `<strong style="color:#43ea70;">STABLE</strong>`;
    tr.innerHTML = `
      <td><strong>${escapeHtml(target.name)}</strong><br/><span style="opacity:0.75">${escapeHtml(target.shortChip)}</span></td>
      <td>${chanBadge}</td>
      <td>${escapeHtml(ver)}<br/><span style="opacity:0.75">${escapeHtml(dt)}</span></td>
      <td>${escapeHtml(sz)}<br/><span style="opacity:0.75">${escapeHtml(target.defaultBaud)} Bd</span></td>
      <td><button type="button" class="wb-btn" data-pick-target="${escapeHtml(target.id)}">${escapeHtml(t("btnLoadVault"))}</button></td>
    `;
    els.romVaultTableBody.appendChild(tr);
  });

  els.romVaultTableBody.querySelectorAll("[data-pick-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedTargetId = btn.dataset.pickTarget;
      renderAllTargetBoundUI();
      refreshLiveCdnInfoForActiveTarget();
      switchMainView("flasher");
      shellPrint(t("romLoaded", { version: getActiveFirmware()?.version || "", name: getActiveTarget()?.name || "" }), "t-ok");
      if (espAdapter.connected) {
        espAdapter.recheckForTarget(getActiveTarget(), getActiveLiveInfo());
      }
    });
  });
}

function updateConnectionBadges() {
  const target = getActiveTarget();
  if (!target) return;
  if (espAdapter.connected) {
    const hw = state.detectedHw;
    const portShort = hw?.chipName || espAdapter.portLabel || "USB";
    const fullPortDesc = hw
      ? `${hw.chipName} (${hw.flashSizeStr} • ${espAdapter.portLabel})`
      : espAdapter.portLabel;
    els.topPortBadge.textContent = t("portOnline", { port: portShort });
    els.topPortBadge.classList.add("is-connected");
    els.portInfoText.textContent = t("portConnected", { port: fullPortDesc });
    els.btnConnectSerial.textContent = t("btnDisconnect");
    els.shellConnLabel.textContent = `UART: ${portShort} @ 115200 8N1 (Flash: ${target.defaultBaud})`;
  } else {
    els.topPortBadge.textContent = t("portOffline");
    els.topPortBadge.classList.remove("is-connected");
    els.portInfoText.textContent = t("portNotConnected");
    els.btnConnectSerial.textContent = t("btnConnect");
    els.shellConnLabel.textContent = t("shellConnStandby");
  }
}

function renderAllTargetBoundUI() {
  renderControllerCards();
  renderFirmwareControls();
  renderHardwareMismatchBanner();
  renderDeviceVersionBadge();
  updateConnectionBadges();
}

/* ==========================================================================
   3. WORKBENCH VIEW SWITCHING & INTELLIGENT TERMINAL / ADMIN SCALING
   ========================================================================== */
function switchMainView(viewName) {
  state.activeView = viewName;
  els.viewFlasher.style.display = viewName === "flasher" ? "flex" : "none";
  els.viewDiag.style.display = viewName === "diag" ? "flex" : "none";
  els.viewVault.style.display = viewName === "vault" ? "flex" : "none";
  els.viewInfo.style.display = viewName === "info" ? "flex" : "none";

  const titles = {
    flasher: t("winTitleFlasher"),
    diag: t("winTitleDiag"),
    vault: t("winTitleVault"),
    info: t("winTitleInfo")
  };
  els.mainWinTitle.textContent = titles[viewName] || titles.flasher;

  document.querySelectorAll("[data-open-app]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.openApp === viewName);
  });
}

function setShellMode(mode) {
  state.shellMode = mode;
  els.wbDesktopArea.classList.toggle("layout-term-expanded", mode === "expanded");
  els.wbDesktopArea.classList.toggle("layout-term-minimized", mode === "minimized");
  els.minimizedShellBar.classList.toggle("is-visible", mode === "minimized");

  const label = mode === "expanded" ? t("shellNormal") : t("shellExpand");
  els.btnShellExpand.textContent = label;
  els.btnAdminExpand.textContent = label;
  els.iconAmigaShell.classList.toggle("is-active", mode === "expanded");
  els.shellLiveBadge.textContent = mode === "minimized" ? "MIN" : mode === "expanded" ? "MAX" : "ON";
}

function toggleWorkbenchTheme() {
  state.wbTheme = state.wbTheme === "wb13" ? "wb20" : "wb13";
  els.workbenchOs.setAttribute("data-wb-theme", state.wbTheme);
  const themeName = state.wbTheme === "wb13"
    ? "Workbench 1.3 Classic (Blue/Orange)"
    : "Workbench 2.0 Pro (Steel Grey/Copper)";
  shellPrint(t("themeSwitched", { theme: themeName }), "t-info");
}

/* ==========================================================================
   4. HIDDEN CTF MATRIX GATE (EOR #$2B + SPLIT HEX PASSPHRASE)
   ========================================================================== */
function startMatrixRain() {
  const canvas = els.ctfMatrixCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const resize = () => {
    canvas.width = els.ctfAuthModal.clientWidth || 800;
    canvas.height = els.ctfAuthModal.clientHeight || 500;
  };
  resize();

  const fontSize = 14;
  const cols = Math.max(10, Math.floor(canvas.width / fontSize));
  const drops = Array.from({ length: cols }, () => Math.floor(Math.random() * 24));
  const chars = "01アイウエオカキクケコサシスセソPBWZ$#@*+-=<>";

  const draw = () => {
    ctx.fillStyle = "rgba(2, 10, 4, 0.14)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = `${fontSize}px Consolas, monospace`;

    for (let i = 0; i < drops.length; i++) {
      const ch = chars[Math.floor(Math.random() * chars.length)];
      const x = i * fontSize;
      const y = drops[i] * fontSize;
      ctx.fillStyle = Math.random() > 0.92 ? "#d0ffdf" : "#24e063";
      ctx.fillText(ch, x, y);
      if (y > canvas.height && Math.random() > 0.975) {
        drops[i] = 0;
      }
      drops[i]++;
    }
    state.matrixRaf = requestAnimationFrame(draw);
  };

  stopMatrixRain();
  state.matrixRaf = requestAnimationFrame(draw);
}

function stopMatrixRain() {
  if (state.matrixRaf) {
    cancelAnimationFrame(state.matrixRaf);
    state.matrixRaf = null;
  }
}

function openCtfModal() {
  els.ctfErrorMsg.textContent = "";
  els.ctfPassInput.value = "";
  els.ctfAuthModal.style.display = "flex";
  startMatrixRain();
  setTimeout(() => els.ctfPassInput.focus(), 40);
}

function closeCtfModal() {
  stopMatrixRain();
  els.ctfAuthModal.style.display = "none";
}

function verifyCtfAccess(candidate) {
  /* Split hex chunks encoded with EOR #$2B */
  const _k = 0x2B;
  const _p1 = [0x4C, 0x59, 0x44, 0x5C]; // chunk A (EOR #2B)
  const _p2 = [0x49, 0x47, 0x44, 0x53]; // chunk B (EOR #2B)

  const _dec = (arr) => arr.map((b) => String.fromCharCode(b ^ _k)).join("");

  if (candidate.trim() === (_dec(_p1) + String.fromCharCode(0x2D) + _dec(_p2))) {
    closeCtfModal();
    openAdminPanel();
    return true;
  }
  return false;
}

/* ==========================================================================
   5. ADMIN PANEL (LIVE EDIT, UPLOAD, SAVE JSON, DOWNLOAD BACKUP)
   ========================================================================== */
function populateAdminStaticDropdowns() {
  els.admChipId.innerHTML = "";
  ESP_CHIP_IDS.forEach((chip) => {
    const opt = document.createElement("option");
    opt.value = chip;
    opt.textContent = chip;
    els.admChipId.appendChild(opt);
  });

  els.admBaud.innerHTML = "";
  BAUD_RATES.forEach((baud) => {
    const opt = document.createElement("option");
    opt.value = String(baud);
    opt.textContent = `${baud} Baud`;
    els.admBaud.appendChild(opt);
  });
}

async function openAdminPanel() {
  state.adminOpen = true;
  if (state.shellMode === "minimized") {
    setShellMode("split");
  }
  els.amigaShellWindow.style.display = "none";
  els.adminPanelWindow.style.display = "flex";
  els.mainWbWindow.classList.add("is-admin-editing");
  switchMainView("flasher");

  const idx = state.projects.findIndex((p) => p.id === state.selectedTargetId);
  state.adminSelectedIndex = idx >= 0 ? idx : 0;

  renderAdminProjectSelect();
  populateAdminForm();
  renderControllerCards();

  const srv = await checkLocalAdminServer();
  state.adminWritable = srv.writable;
  if (srv.writable) {
    els.adminModeBadge.textContent = "LOCAL WRITE READY";
    els.adminModeBadge.classList.add("is-writable");
    els.adminModeBadge.classList.remove("is-readonly");
    els.btnAdminSave.disabled = false;
    els.adminSaveStatus.textContent = "Ready to write data/projects.json";
  } else {
    els.adminModeBadge.textContent = "READ-ONLY (NETLIFY / STATIC)";
    els.adminModeBadge.classList.add("is-readonly");
    els.adminModeBadge.classList.remove("is-writable");
    els.btnAdminSave.disabled = true;
    els.adminSaveStatus.textContent = "Clone repo locally to save (or use Download JSON)";
  }

  shellPrint("[ADMIN] Hidden tile editor opened in AmigaShell slot.", "t-ok");
}

function closeAdminPanel() {
  state.adminOpen = false;
  els.adminPanelWindow.style.display = "none";
  els.amigaShellWindow.style.display = "flex";
  els.mainWbWindow.classList.remove("is-admin-editing");
  state.dragSrcIndex = null;
  clearDropIndicators();
  renderControllerCards();
  shellPrint("[ADMIN] Closed. Returned to AmigaShell.", "t-info");
}

function renderAdminProjectSelect() {
  els.adminProjectSelect.innerHTML = "";
  state.projects.forEach((proj, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    const chanTag = isUniversalFlasherProject(proj)
      ? " [PINNED]"
      : proj.channel === "beta"
        ? " [BETA]"
        : "";
    opt.textContent = `${idx + 1}. ${proj.name}${chanTag} (${proj.chipId || proj.shortChip})`;
    opt.selected = idx === state.adminSelectedIndex;
    els.adminProjectSelect.appendChild(opt);
  });
}

function updateSummaryCounter(val) {
  const len = (val || "").length;
  els.admSummaryCount.textContent = `${len} / ${SUMMARY_MAX_LENGTH}`;
  els.admSummaryCount.classList.toggle("is-limit", len >= SUMMARY_MAX_LENGTH);
}

function updateAdminTilePreview(forceReload = false) {
  const proj = state.projects[state.adminSelectedIndex];
  if (!proj) return;
  els.adminPreviewTitle.textContent = proj.name || "Untitled";
  els.adminPreviewChip.textContent = proj.shortChip || proj.chipId || "ESP32";
  if (els.adminPreviewBeta) {
    els.adminPreviewBeta.style.display = proj.channel === "beta" ? "inline-block" : "none";
  }
  els.adminPreviewSummary.textContent = proj.summary || "";
  attachTileImageWithSvgFallback(els.adminPreviewImg, proj, forceReload);
}

function populateAdminForm() {
  const proj = state.projects[state.adminSelectedIndex];
  if (!proj) return;
  const isPinned = isUniversalFlasherProject(proj);

  [
    els.admId, els.admName, els.admShortChip, els.admChipId,
    els.admSummary, els.admArch, els.admGithubUrl, els.admImage,
    els.admChannel, els.admFirmwarePath, els.admBaud, els.admMockPort,
    els.admImu, els.admBridge, els.admMockMac, els.btnAdminDelete,
    els.btnOpenGithubImport
  ].forEach((el) => {
    if (el) el.disabled = isPinned;
  });
  if (isPinned && els.adminSaveStatus) {
    els.adminSaveStatus.textContent = "Universal Flasher is pinned at #1 (protected). Drag tiles #2+ to reorder.";
  }

  els.admId.value = proj.id || "";
  els.admName.value = proj.name || "";
  els.admShortChip.value = proj.shortChip || "";
  els.admChipId.value = ESP_CHIP_IDS.includes(proj.chipId) ? proj.chipId : "ESP32-S3";
  els.admSummary.value = proj.summary || "";
  updateSummaryCounter(els.admSummary.value);
  els.admArch.value = proj.arch || "";
  if (els.admGithubUrl) {
    els.admGithubUrl.value = proj.githubUrl || "";
  }
  els.admImage.value = proj.image || "";
  if (els.admChannel) {
    els.admChannel.value = proj.channel === "beta" ? "beta" : "stable";
  }
  if (els.admFirmwarePath) {
    els.admFirmwarePath.value = proj.firmwarePath || "";
  }
  els.admBaud.value = String(BAUD_RATES.includes(Number(proj.defaultBaud)) ? proj.defaultBaud : 921600);
  els.admMockPort.value = proj.mockPort || "";
  els.admImu.value = proj.imu || "";
  els.admBridge.value = proj.bridge || "";
  els.admMockMac.value = proj.mockMac || "";
  updateAdminTilePreview(false);
}

function applyAdminFormToCurrentProject() {
  const proj = state.projects[state.adminSelectedIndex];
  if (!proj || isUniversalFlasherProject(proj)) return;

  const newId = els.admId.value.trim() || `project-${state.adminSelectedIndex + 1}`;
  const wasSelected = state.selectedTargetId === proj.id;

  proj.id = newId;
  proj.name = els.admName.value;
  proj.shortChip = els.admShortChip.value;
  proj.chipId = els.admChipId.value;
  proj.summary = els.admSummary.value.slice(0, SUMMARY_MAX_LENGTH);
  proj.arch = els.admArch.value;
  if (els.admGithubUrl) {
    proj.githubUrl = normalizeGithubUrl(els.admGithubUrl.value);
  }
  proj.image = els.admImage.value.trim();
  if (els.admChannel) {
    proj.channel = els.admChannel.value === "beta" ? "beta" : "stable";
  }
  if (els.admFirmwarePath) {
    proj.firmwarePath = els.admFirmwarePath.value.trim();
  }
  proj.defaultBaud = Number(els.admBaud.value) || 921600;
  proj.mockPort = els.admMockPort.value;
  proj.imu = els.admImu.value;
  proj.bridge = els.admBridge.value;
  proj.mockMac = els.admMockMac.value;

  if (wasSelected) {
    state.selectedTargetId = proj.id;
  }

  delete state.liveCdnByProjectId[proj.id];
  state.adminDirty = true;
  updateSummaryCounter(proj.summary);
  renderAdminProjectSelect();
  updateAdminTilePreview(false);
  renderAllTargetBoundUI();
  renderRomVaultTable();
  if (espAdapter.connected && wasSelected) {
    espAdapter.recheckForTarget(proj, null);
  }
  els.adminSaveStatus.textContent = "Unsaved live changes (*)";
}

function buildCatalogPayload() {
  return {
    schemaVersion: state.catalogSchemaVersion || 2,
    updatedAt: new Date().toISOString(),
    projects: state.projects.filter((p) => !isUniversalFlasherProject(p))
  };
}

function downloadProjectsJsonBackup() {
  const payload = buildCatalogPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "projects.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  els.adminSaveStatus.textContent = "Downloaded projects.json backup";
  shellPrint("[ADMIN] Exported projects.json backup via browser download.", "t-ok");
}

async function handleAdminSaveJson() {
  if (!state.adminWritable) {
    els.adminSaveStatus.textContent = "Read-only host — use DOWNLOAD JSON or run locally";
    return;
  }
  try {
    els.btnAdminSave.disabled = true;
    els.adminSaveStatus.textContent = "Saving data/projects.json...";
    const res = await saveProjectsToLocalServer(buildCatalogPayload());
    state.adminDirty = false;
    els.adminSaveStatus.textContent = `Saved ${res.count} projects ✓`;
    shellPrint(`[ADMIN] Saved ${res.count} projects to data/projects.json.`, "t-ok");
    await reloadCatalogFromJson(false, false);
  } catch (err) {
    els.adminSaveStatus.textContent = `Save error: ${err.message}`;
    shellPrint(`[ADMIN-ERR] ${err.message}`, "t-err");
  } finally {
    els.btnAdminSave.disabled = !state.adminWritable;
  }
}

async function handleAdminImageUpload(file) {
  if (!file) return;
  if (!state.adminWritable) {
    els.adminSaveStatus.textContent = "Upload requires local dev server (start-lokal-server.bat)";
    els.admImageUpload.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      els.adminSaveStatus.textContent = `Uploading ${file.name}...`;
      const result = await uploadImageToLocalServer(file.name, String(reader.result));
      els.admImage.value = result.path;
      applyAdminFormToCurrentProject();
      const currentProj = state.projects[state.adminSelectedIndex];
      if (currentProj && state.liveCdnByProjectId[currentProj.id]) {
        state.liveCdnByProjectId[currentProj.id].tileImageUrl = result.path;
      }
      renderControllerCards();
      updateAdminTilePreview(true);
      els.adminSaveStatus.textContent = `Uploaded -> ${result.path}`;
      shellPrint(`[ADMIN] Uploaded image to ${result.path} (${result.bytes} B).`, "t-ok");
    } catch (err) {
      els.adminSaveStatus.textContent = `Upload error: ${err.message}`;
      shellPrint(`[ADMIN-ERR] ${err.message}`, "t-err");
    } finally {
      els.admImageUpload.value = "";
    }
  };
  reader.readAsDataURL(file);
}

/* ==========================================================================
   5B. ONE-TIME GITHUB ./FIRMWARE/platform-info.json CONFIG IMPORTER (VIA CDN)
   ========================================================================== */
function setGithubImportStatus(msg, mode = "") {
  if (!els.ghImportStatusMsg) return;
  els.ghImportStatusMsg.textContent = msg;
  els.ghImportStatusMsg.classList.toggle("is-error", mode === "error");
  els.ghImportStatusMsg.classList.toggle("is-ok", mode === "ok");
}

function openGithubImportModal() {
  const proj = state.projects[state.adminSelectedIndex];
  if (!proj || !els.githubImportModal) return;
  if (isUniversalFlasherProject(proj)) {
    els.adminSaveStatus.textContent = "Universal Flasher is pinned & cannot be overwritten by import.";
    return;
  }

  const currentGitUrl = proj.githubUrl || "";
  els.ghImportUrlInput.value = currentGitUrl;

  const isBeta = proj.channel === "beta" || /\/tree\/beta\b/i.test(currentGitUrl);
  els.ghImportChanBeta.checked = isBeta;
  els.ghImportChanStable.checked = !isBeta;

  setGithubImportStatus(`Target tile: ${proj.name} (${proj.id}) — Ready to fetch ./FIRMWARE/platform-info.json`);
  els.githubImportModal.style.display = "flex";
  setTimeout(() => {
    els.ghImportUrlInput.focus();
    els.ghImportUrlInput.select();
  }, 40);
}

function closeGithubImportModal() {
  if (!els.githubImportModal) return;
  els.githubImportModal.style.display = "none";
}

async function handleGithubConfigImport(e) {
  e.preventDefault();
  const proj = state.projects[state.adminSelectedIndex];
  if (!proj) return;

  const rawUrl = els.ghImportUrlInput.value.trim();
  if (!rawUrl) {
    setGithubImportStatus("Please paste a GitHub project URL first.", "error");
    return;
  }

  const targetChannel = els.ghImportChanBeta.checked ? "beta" : "stable";
  els.btnGhImportRun.disabled = true;
  setGithubImportStatus("Fetching ./FIRMWARE/platform-info.json via CDN...");

  try {
    proj.githubUrl = normalizeGithubUrl(rawUrl);

    const importResult = await fetchPlatformInfoFromGithub(rawUrl);
    const importedFw = applyPlatformInfoToProject(proj, importResult, targetChannel);
    delete state.liveCdnByProjectId[proj.id];

    state.selectedTargetId = proj.id;
    state.adminDirty = true;

    renderAdminProjectSelect();
    populateAdminForm();
    renderAllTargetBoundUI();
    renderRomVaultTable();
    refreshLiveCdnInfoForActiveTarget(true);

    if (state.adminWritable) {
      const saveRes = await saveProjectsToLocalServer(buildCatalogPayload());
      state.adminDirty = false;
      els.adminSaveStatus.textContent = `Imported & saved (${saveRes.count} projects) — fields remain editable`;
      setGithubImportStatus(
        `✓ Imported ${importedFw.version} (${proj.chipId}) & saved to data/projects.json. You may continue editing freely.`,
        "ok"
      );
      shellPrint(
        `[GITHUB-IMPORT] Imported ${importResult.sourceUrl} -> ${proj.name} [${targetChannel.toUpperCase()}] & saved locally.`,
        "t-ok"
      );
    } else {
      els.adminSaveStatus.textContent = `Imported ${importedFw.version} (read-only host: use DOWNLOAD JSON)`;
      setGithubImportStatus(
        `✓ Imported ${importedFw.version} (${proj.chipId}) into Admin Panel. Host is read-only — use DOWNLOAD JSON or save locally.`,
        "ok"
      );
      shellPrint(
        `[GITHUB-IMPORT] Imported ${importResult.sourceUrl} -> ${proj.name} [${targetChannel.toUpperCase()}].`,
        "t-ok"
      );
    }

    setTimeout(() => {
      closeGithubImportModal();
    }, 950);
  } catch (err) {
    populateAdminForm();
    renderAllTargetBoundUI();
    setGithubImportStatus(`Import failed: ${err.message}`, "error");
    els.adminSaveStatus.textContent = "GitHub import failed (check URL or push FIRMWARE/platform-info.json)";
    shellPrint(`[GITHUB-IMPORT-ERR] ${err.message}`, "t-err");
  } finally {
    els.btnGhImportRun.disabled = false;
  }
}

/* ==========================================================================
   6. ACTIONS: CONNECT, FLASH, DIAG & AMIGASHELL COMMAND PARSER
   ========================================================================== */
async function handleConnectToggle() {
  const target = getActiveTarget();
  if (!target) return;
  const useStub = isUniversalFlasherProject(target)
    ? Boolean(els.univStubToggle?.checked)
    : Boolean(els.chkCustomStub?.checked);
  if (espAdapter.connected) {
    await espAdapter.disconnect();
    els.flashStageText.textContent = t("flashDisconnected");
  } else {
    els.flashStageText.textContent = t("flashConnecting", { port: "WebSerial USB" });
    const ok = await espAdapter.connect(target, useStub, getActiveLiveInfo());
    if (ok) {
      const chipLabel = state.detectedHw?.chipDescription || target.shortChip;
      els.flashStageText.textContent = t("flashReadyTarget", { chip: chipLabel });
    } else {
      els.flashStageText.textContent = t("flashReady");
    }
  }
  updateConnectionBadges();
  if (isUniversalFlasherProject(target)) updateUniversalStatusHint();
}

async function handleFlashStart() {
  if (espAdapter.busy) return;
  const target = getActiveTarget();
  if (!target) return;

  if (isUniversalFlasherProject(target)) {
    const localFiles = [];
    if (state.universalFiles.fw) {
      localFiles.push({
        name: state.universalFiles.fw.name,
        bytes: state.universalFiles.fw.bytes,
        offset: els.univFwOffset?.value.trim() || "0x10000"
      });
    }
    if (state.universalFiles.bl) {
      localFiles.push({
        name: state.universalFiles.bl.name,
        bytes: state.universalFiles.bl.bytes,
        offset: els.univBlOffset?.value.trim() || "0x0"
      });
    }
    if (state.universalFiles.pt) {
      localFiles.push({
        name: state.universalFiles.pt.name,
        bytes: state.universalFiles.pt.bytes,
        offset: els.univPtOffset?.value.trim() || "0x8000"
      });
    }

    const eraseAll = Boolean(els.univEraseToggle?.checked);
    if (localFiles.length === 0 && !eraseAll) {
      shellPrint("[UNIV] Select at least one .bin file (Firmware / Bootpart / Part-Table) or enable Clear Flash.", "t-err");
      els.flashStageText.textContent = "Select a .bin file or enable Clear Flash.";
      return;
    }

    els.topPortBadge.classList.add("is-flashing");
    els.btnStartFlash.disabled = true;
    if (els.btnUnivEraseOnly) els.btnUnivEraseOnly.disabled = true;
    els.flashProgressFill.style.width = "0%";
    els.flashPercentText.textContent = "0%";

    try {
      await espAdapter.flashLocalBinaries({
        target,
        localFiles,
        baud: Number(els.univBaudSelect?.value) || 921600,
        useCustomStub: Boolean(els.univStubToggle?.checked),
        eraseAll,
        useStdPartTableFallback: Boolean(els.univStdPtFallback?.checked),
        onProgress: (pct, label) => {
          els.flashProgressFill.style.width = `${pct}%`;
          els.flashPercentText.textContent = `${pct}%`;
          els.flashStageText.textContent = label;
        }
      });
      updateConnectionBadges();
      updateUniversalStatusHint();
    } finally {
      els.topPortBadge.classList.remove("is-flashing");
      els.btnStartFlash.disabled = false;
      if (els.btnUnivEraseOnly) els.btnUnivEraseOnly.disabled = false;
    }
    return;
  }

  const firmware = getActiveFirmware();
  if (!firmware) return;

  els.topPortBadge.classList.add("is-flashing");
  els.btnStartFlash.disabled = true;
  els.flashProgressFill.style.width = "0%";
  els.flashPercentText.textContent = "0%";

  try {
    await espAdapter.flashFirmware({
      target,
      firmware,
      liveInfo: getActiveLiveInfo(),
      keepProfiles: els.chkKeepProfiles.checked,
      useCustomStub: els.chkCustomStub.checked,
      onProgress: (pct, label) => {
        els.flashProgressFill.style.width = `${pct}%`;
        els.flashPercentText.textContent = `${pct}%`;
        els.flashStageText.textContent = label;
      }
    });
    updateConnectionBadges();
  } finally {
    els.topPortBadge.classList.remove("is-flashing");
    els.btnStartFlash.disabled = false;
  }
}

async function executeShellCommand(rawCmd) {
  const trimmed = rawCmd.trim();
  if (!trimmed) return;

  shellPrint(`1.DF0:PBWZ> ${trimmed}`, "t-accent");
  const normalized = trimmed.toLowerCase().replace(/^\/+/, "");
  const target = getActiveTarget();
  const fw = getActiveFirmware();
  const live = getActiveLiveInfo();

  switch (normalized) {
    case "help":
    case "?":
      shellPrint(t("helpHeader"), "t-info");
      t("helpLines").forEach((line) => shellPrint(line));
      break;

    case "version":
    case "ver": {
      const onlineVer = fw ? fw.version : "n/a";
      if (!espAdapter.connected) {
        shellPrint(t("versionCmdOffline", { online: `${onlineVer} (${target?.name || ""})` }), "t-info");
      } else {
        await espAdapter.probeInstalledVersion(target, live);
      }
      break;
    }

    case "sysinfo": {
      if (!target) break;
      const hwLine = espAdapter.connected && state.detectedHw
        ? `${state.detectedHw.chipDescription} (${state.detectedHw.flashSizeStr})`
        : "USB Offline";
      const devFw = espAdapter.connected
        ? (state.versionStatus?.installedVersion || "cant read")
        : "n/a (offline)";
      [
        `┌── PBWZ HARDWARE & STUB PROFILE ───────────────────────┐`,
        `│ Project : ${target.name.padEnd(44, " ").slice(0, 44)}│`,
        `│ Channel : ${target.channel.toUpperCase().padEnd(44, " ").slice(0, 44)}│`,
        `│ Target  : ${(target.chipId + " • " + target.shortChip).padEnd(44, " ").slice(0, 44)}│`,
        `│ USB HW  : ${hwLine.padEnd(44, " ").slice(0, 44)}│`,
        `│ Online  : ${(fw ? fw.version : "n/a").padEnd(44, " ").slice(0, 44)}│`,
        `│ Device  : ${devFw.padEnd(44, " ").slice(0, 44)}│`,
        `│ Engine  : ${("esptool-js v" + espAdapter.esptoolVersion + " (14 bundled stubs)").padEnd(44, " ").slice(0, 44)}│`,
        `└───────────────────────────────────────────────────────┘`
      ].forEach((l) => shellPrint(l, "t-ascii"));
      break;
    }

    case "scan":
      if (!target) break;
      if (!espAdapter.connected) {
        await handleConnectToggle();
      } else {
        shellPrint(
          t("scanAlready", {
            port: espAdapter.portLabel,
            mac: state.detectedHw?.mac || "n/a"
          }),
          "t-ok"
        );
      }
      break;

    case "flash":
      switchMainView("flasher");
      await handleFlashStart();
      break;

    case "verify":
      if (!target) break;
      await espAdapter.verifyChipAndPartitions(target, live);
      updateConnectionBadges();
      break;

    case "diag":
      switchMainView("diag");
      break;

    case "theme":
      toggleWorkbenchTheme();
      break;

    case "reboot":
      runFloppyBootSequence();
      break;

    case "clear":
    case "cls":
      printAmigaAsciiWelcome();
      break;

    default:
      // Forward custom C&C commands over UART when connected to a real ESP device
      if (espAdapter.connected && trimmed.startsWith("/")) {
        const sent = await espAdapter.sendUartCommand(trimmed);
        if (sent) {
          shellPrint(`[UART-TX] ${trimmed}`, "t-dim");
          break;
        }
      }
      shellPrint(t("unknownCmd", { cmd: trimmed }), "t-err");
  }
}

function toggleTelemetryStreamUI() {
  if (espAdapter.telemetryTimer) {
    espAdapter.stopTelemetryStream();
    els.btnToggleTelemetry.textContent = t("diagStartStream");
    els.btnToggleTelemetry.classList.remove("is-active");
  } else {
    espAdapter.startTelemetryStream(getActiveTarget());
    els.btnToggleTelemetry.textContent = t("diagStopStream");
    els.btnToggleTelemetry.classList.add("is-active");
  }
}

/* ==========================================================================
   7. MULTILINGUAL UI UPDATER & COOKIE-FREE SESSION SWITCHER
   ========================================================================== */
function renderLanguageMenu() {
  const meta = getLangMeta(state.lang);
  els.langActiveFlag.innerHTML = meta.flagSvg;
  els.langActiveCode.textContent = meta.short;
  els.btnLangCycle.title = t("langBtnTitle");

  els.langMenuDropdown.innerHTML = "";
  LANGUAGES.forEach((item) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `wb-lang-item ${item.code === state.lang ? "is-active" : ""}`;
    btn.innerHTML = `<span class="wb-lang-flag">${item.flagSvg}</span><span>${item.name}</span>`;
    btn.addEventListener("click", () => {
      closeLanguageMenu();
      applyLanguage(item.code, true);
    });
    els.langMenuDropdown.appendChild(btn);
  });
}

function closeLanguageMenu() {
  els.langMenuDropdown.classList.remove("is-open");
  els.btnLangMenu.setAttribute("aria-expanded", "false");
}

function applyLanguage(langCode, persistSession = false) {
  state.lang = langCode;
  if (persistSession) {
    saveSessionLanguage(langCode);
  }
  document.documentElement.lang = langCode;
  document.title = t("pageTitle");

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });

  if (els.readmeContentBody) {
    els.readmeContentBody.innerHTML = t("readmeHtml");
  }

  const expandLabel = state.shellMode === "expanded" ? t("shellNormal") : t("shellExpand");
  els.btnShellExpand.textContent = expandLabel;
  els.btnAdminExpand.textContent = expandLabel;
  els.btnToggleTelemetry.textContent = espAdapter.telemetryTimer ? t("diagStopStream") : t("diagStartStream");
  if (!espAdapter.busy && !espAdapter.connected) {
    els.flashStageText.textContent = t("flashReady");
  }

  if (espAdapter.connected && state.detectedHw) {
    state.hwMismatch = espAdapter.evaluateHardwareCompatibility(getActiveTarget(), state.detectedHw, getActiveLiveInfo());
  }

  renderLanguageMenu();
  renderAllTargetBoundUI();
  renderRomVaultTable();
  switchMainView(state.activeView);

  if (persistSession) {
    const meta = getLangMeta(langCode);
    shellPrint(t("langSwitched", { lang: meta.name }), "t-info");
  }
}

/* ==========================================================================
   8. EVENT BINDINGS & INITIALIZATION
   ========================================================================== */
function bindEvents() {
  /* Boot Screen Skip */
  els.btnSkipBoot.addEventListener("click", finishBootSequence);
  els.kickstartScreen.addEventListener("click", (e) => {
    if (e.target === els.kickstartScreen) finishBootSequence();
  });
  window.addEventListener("keydown", (e) => {
    if (!els.kickstartScreen.classList.contains("is-hidden") && (e.code === "Space" || e.code === "Escape")) {
      e.preventDefault();
      finishBootSequence();
    } else if (e.code === "Escape" && els.ctfAuthModal.style.display !== "none") {
      closeCtfModal();
    } else if (e.code === "Escape" && els.githubImportModal && els.githubImportModal.style.display !== "none") {
      closeGithubImportModal();
    }
  });

  /* JSON Config Reload Button on Warning Banner */
  els.btnReloadCatalog.addEventListener("click", () => reloadCatalogFromJson(true, true));

  /* Desktop Icons & Window Gadgets */
  document.querySelectorAll("[data-open-app]").forEach((btn) => {
    btn.addEventListener("click", () => switchMainView(btn.dataset.openApp));
  });
  document.querySelectorAll("[data-switch-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchMainView(btn.dataset.switchView));
  });

  els.iconReplayBoot.addEventListener("click", () => {
    runFloppyBootSequence();
    preloadAllProjectsFromCdn(state.projects, (projId, liveData) => {
      state.liveCdnByProjectId[projId] = liveData;
      if (getActiveTarget()?.id === projId) renderFirmwareControls();
      renderRomVaultTable();
    });
  });

  /* Step 2 Inactive (Grey) Channel Button Click -> Hint in Terminal pointing to Step 1 */
  els.btnChanBeta.addEventListener("click", () => {
    const target = getActiveTarget();
    if (!target || target.channel === "beta") return;
    shellPrint(t("chanStep1Hint", { targetChan: "BETA" }), "t-accent");
  });
  els.btnChanStable.addEventListener("click", () => {
    const target = getActiveTarget();
    if (!target || target.channel !== "beta") return;
    shellPrint(t("chanStep1Hint", { targetChan: "STABLE" }), "t-accent");
  });

  /* Intelligent AmigaShell & Admin Shared Size Controls */
  els.iconAmigaShell.addEventListener("click", () => {
    if (state.shellMode === "minimized") setShellMode("split");
    else if (state.shellMode === "split") setShellMode("expanded");
    else setShellMode("split");
  });
  const toggleExpand = () => setShellMode(state.shellMode === "expanded" ? "split" : "expanded");
  els.btnShellExpand.addEventListener("click", toggleExpand);
  els.btnAdminExpand.addEventListener("click", toggleExpand);
  els.btnShellMinimize.addEventListener("click", () => setShellMode("minimized"));
  els.minimizedShellBar.addEventListener("click", () => setShellMode("split"));
  els.btnShellClear.addEventListener("click", printAmigaAsciiWelcome);

  /* Hidden CTF Trigger on Commodore Rainbow Stripes */
  els.btnEasterEggStripes.addEventListener("click", () => {
    if (state.adminOpen) {
      closeAdminPanel();
    } else {
      openCtfModal();
    }
  });
  els.btnCtfClose.addEventListener("click", closeCtfModal);
  els.btnCtfCancel.addEventListener("click", closeCtfModal);
  els.ctfAuthForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const ok = verifyCtfAccess(els.ctfPassInput.value);
    if (!ok) {
      els.ctfErrorMsg.textContent = "ACCESS DENIED :: INVALID KEY HASH";
      els.ctfPassInput.select();
    }
  });

  /* Admin Panel Controls */
  els.btnAdminClose.addEventListener("click", closeAdminPanel);
  els.adminProjectSelect.addEventListener("change", () => {
    state.adminSelectedIndex = Number(els.adminProjectSelect.value) || 0;
    const proj = state.projects[state.adminSelectedIndex];
    if (proj) {
      state.selectedTargetId = proj.id;
    }
    populateAdminForm();
    renderAllTargetBoundUI();
    refreshLiveCdnInfoForActiveTarget();
    if (espAdapter.connected && proj) {
      espAdapter.recheckForTarget(proj, state.liveCdnByProjectId[proj.id]);
    }
  });

  els.btnAdminAdd.addEventListener("click", () => {
    const newProj = createEmptyProjectTemplate(state.projects.length);
    state.projects.push(newProj);
    state.adminSelectedIndex = state.projects.length - 1;
    state.selectedTargetId = newProj.id;
    state.adminDirty = true;
    renderAdminProjectSelect();
    populateAdminForm();
    renderAllTargetBoundUI();
    renderRomVaultTable();
    els.adminSaveStatus.textContent = `Added "${newProj.name}" (unsaved *)`;
  });

  els.btnAdminDelete.addEventListener("click", () => {
    const current = state.projects[state.adminSelectedIndex];
    if (!current) return;
    if (isUniversalFlasherProject(current)) {
      els.adminSaveStatus.textContent = "Universal Flasher is pinned at #1 and cannot be deleted.";
      return;
    }
    if (state.projects.filter((p) => !isUniversalFlasherProject(p)).length <= 1) {
      els.adminSaveStatus.textContent = "Cannot delete the last remaining project.";
      return;
    }
    if (!confirm(`Delete project "${current.name}" from the catalog?`)) return;
    state.projects.splice(state.adminSelectedIndex, 1);
    state.adminSelectedIndex = Math.max(0, state.adminSelectedIndex - 1);
    const next = state.projects[state.adminSelectedIndex];
    state.selectedTargetId = next?.id || "";
    state.adminDirty = true;
    renderAdminProjectSelect();
    populateAdminForm();
    renderAllTargetBoundUI();
    renderRomVaultTable();
    els.adminSaveStatus.textContent = `Deleted "${current.name}" (unsaved *)`;
  });

  [
    els.admId, els.admName, els.admShortChip, els.admChipId,
    els.admSummary, els.admArch, els.admGithubUrl, els.admImage,
    els.admChannel, els.admFirmwarePath, els.admBaud, els.admMockPort,
    els.admImu, els.admBridge, els.admMockMac
  ].forEach((inputEl) => {
    if (!inputEl) return;
    const evt = inputEl.tagName === "SELECT" ? "change" : "input";
    inputEl.addEventListener(evt, applyAdminFormToCurrentProject);
  });

  els.admImageUpload.addEventListener("change", () => {
    handleAdminImageUpload(els.admImageUpload.files?.[0]);
  });

  const forceReloadImg = () => {
    updateAdminTilePreview(true);
    els.adminSaveStatus.textContent = "Preview image reloaded";
  };
  els.btnAdminImgReload.addEventListener("click", forceReloadImg);
  els.btnAdminPreviewReload.addEventListener("click", forceReloadImg);
  els.adminPreviewCard.addEventListener("click", forceReloadImg);

  els.btnAdminSave.addEventListener("click", handleAdminSaveJson);
  els.btnAdminDownload.addEventListener("click", downloadProjectsJsonBackup);
  els.btnAdminReloadFile.addEventListener("click", () => reloadCatalogFromJson(true, true));

  /* Admin One-Time GitHub Config Import Modal Events */
  if (els.btnOpenGithubImport) {
    els.btnOpenGithubImport.addEventListener("click", openGithubImportModal);
  }
  if (els.btnGhImportClose) {
    els.btnGhImportClose.addEventListener("click", closeGithubImportModal);
  }
  if (els.btnGhImportCancel) {
    els.btnGhImportCancel.addEventListener("click", closeGithubImportModal);
  }
  if (els.githubImportModal) {
    els.githubImportModal.addEventListener("click", (e) => {
      if (e.target === els.githubImportModal) closeGithubImportModal();
    });
  }
  if (els.ghImportUrlInput) {
    els.ghImportUrlInput.addEventListener("input", () => {
      if (/\/tree\/beta\b/i.test(els.ghImportUrlInput.value)) {
        els.ghImportChanBeta.checked = true;
      }
    });
  }
  if (els.ghImportForm) {
    els.ghImportForm.addEventListener("submit", handleGithubConfigImport);
  }

  /* Language Flag Button & Dropdown Menu */
  els.btnLangCycle.addEventListener("click", () => {
    closeLanguageMenu();
    applyLanguage(getNextLangCode(state.lang), true);
  });
  els.btnLangMenu.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = els.langMenuDropdown.classList.toggle("is-open");
    els.btnLangMenu.setAttribute("aria-expanded", String(isOpen));
  });
  document.addEventListener("click", (e) => {
    if (!els.langControl.contains(e.target)) {
      closeLanguageMenu();
    }
  });

  /* FlashMaster Buttons */
  els.btnConnectSerial.addEventListener("click", handleConnectToggle);
  els.btnStartFlash.addEventListener("click", handleFlashStart);

  /* Universal Flasher local .bin file pickers & standalone Erase button */
  const bindUnivFilePicker = (slotKey, inputEl, nameEl, clearEl, emptyText) => {
    if (!inputEl || !nameEl) return;
    inputEl.addEventListener("change", async () => {
      const file = inputEl.files?.[0];
      if (!file) return;
      try {
        const ab = await file.arrayBuffer();
        const bytes = new Uint8Array(ab);
        const sizeKB = Math.max(1, Math.round(bytes.byteLength / 1024));
        state.universalFiles[slotKey] = { name: file.name, bytes, sizeKB };
        nameEl.textContent = `${file.name} (${sizeKB} KB)`;
        nameEl.classList.add("has-file");
        shellPrint(`[UNIV] Loaded ${slotKey.toUpperCase()}: ${file.name} (${sizeKB} KB)`, "t-ok");
      } catch (err) {
        shellPrint(`[UNIV-ERR] Failed to read ${file.name}: ${err.message}`, "t-err");
      } finally {
        updateUniversalStatusHint();
      }
    });
    if (clearEl) {
      clearEl.addEventListener("click", () => {
        state.universalFiles[slotKey] = null;
        inputEl.value = "";
        nameEl.textContent = emptyText;
        nameEl.classList.remove("has-file");
        updateUniversalStatusHint();
      });
    }
  };

  bindUnivFilePicker("fw", els.univFwFile, els.univFwName, els.univFwClear, "no file selected");
  bindUnivFilePicker("bl", els.univBlFile, els.univBlName, els.univBlClear, "optional (bootloader.bin)");
  bindUnivFilePicker("pt", els.univPtFile, els.univPtName, els.univPtClear, "std fallback (/std-bin-files/)");

  if (els.btnUnivEraseOnly) {
    els.btnUnivEraseOnly.addEventListener("click", async () => {
      if (espAdapter.busy) return;
      const target = getActiveTarget();
      if (!target || !isUniversalFlasherProject(target)) return;
      if (!confirm("Erase the ENTIRE flash memory of the connected ESP chip?")) return;
      els.topPortBadge.classList.add("is-flashing");
      els.btnStartFlash.disabled = true;
      els.btnUnivEraseOnly.disabled = true;
      els.flashProgressFill.style.width = "0%";
      els.flashPercentText.textContent = "0%";
      try {
        await espAdapter.eraseFlashOnly({
          target,
          baud: Number(els.univBaudSelect?.value) || 921600,
          useCustomStub: Boolean(els.univStubToggle?.checked),
          onProgress: (pct, label) => {
            els.flashProgressFill.style.width = `${pct}%`;
            els.flashPercentText.textContent = `${pct}%`;
            els.flashStageText.textContent = label;
          }
        });
        updateConnectionBadges();
        updateUniversalStatusHint();
      } finally {
        els.topPortBadge.classList.remove("is-flashing");
        els.btnStartFlash.disabled = false;
        els.btnUnivEraseOnly.disabled = false;
      }
    });
  }
  els.btnQuickVerify.addEventListener("click", async () => {
    const target = getActiveTarget();
    if (!target) return;
    await espAdapter.verifyChipAndPartitions(target, getActiveLiveInfo());
    updateConnectionBadges();
  });

  /* DiagScope Interactive Test Buttons */
  els.btnToggleTelemetry.addEventListener("click", toggleTelemetryStreamUI);
  els.pinMatrixGrid.querySelectorAll(".pin-indicator").forEach((pinEl) => {
    pinEl.addEventListener("click", () => {
      const held = pinEl.dataset.manualHold === "1";
      pinEl.dataset.manualHold = held ? "0" : "1";
      pinEl.classList.toggle("is-pressed", !held);
      espAdapter.pulseDrive(90);
      shellPrint(`[BUTTON-TEST] ${pinEl.dataset.pin} -> ${!held ? "PRESSED (LOW)" : "RELEASED (HIGH)"}`, "t-info");
    });
  });

  els.btnSimMacRoll.addEventListener("click", () => {
    const saltHex = Array.from({ length: 6 }, () =>
      Math.floor(Math.random() * 256).toString(16).padStart(2, "0").toUpperCase()
    ).join(":");
    espAdapter.pulseDrive(150);
    shellPrint(t("macRolled", { mac: saltHex }), "t-ok");
  });

  /* AmigaShell Input & Quick Prompt Chips ([/help] [/version] [/sysinfo]) */
  document.querySelectorAll("[data-shell-cmd]").forEach((chip) => {
    chip.addEventListener("click", () => {
      if (state.shellMode === "minimized") setShellMode("split");
      executeShellCommand(chip.dataset.shellCmd);
    });
  });

  els.amigaShellForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const val = els.amigaShellInput.value;
    els.amigaShellInput.value = "";
    executeShellCommand(val);
  });

  /* Monitor Bezel Hardware Buttons */
  els.btnTopThemeSwitch.addEventListener("click", toggleWorkbenchTheme);
  els.btnBezelTheme.addEventListener("click", toggleWorkbenchTheme);

  els.btnToggleScanlines.addEventListener("click", () => {
    state.scanlines = !state.scanlines;
    els.crtTube.classList.toggle("scanlines-on", state.scanlines);
    els.btnToggleScanlines.classList.toggle("is-pressed", state.scanlines);
  });

  els.btnMonitorPower.addEventListener("click", () => {
    state.monitorPowered = !state.monitorPowered;
    els.crtTube.classList.toggle("powered-off", !state.monitorPowered);
    els.monitorPowerLed.classList.toggle("is-off", !state.monitorPowered);
    els.amigaPowerLed.classList.toggle("is-off", !state.monitorPowered);
  });
}

async function init() {
  populateAdminStaticDropdowns();
  printAmigaAsciiWelcome();
  bindEvents();
  runFloppyBootSequence();
  await reloadCatalogFromJson(true, true);
  applyLanguage(state.lang, false);
}

init();

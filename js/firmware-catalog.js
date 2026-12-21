/* ==========================================================================
   PBWZ HARDWARE TARGETS, DYNAMIC JSON CATALOG LOADER & JSDELIVR CDN READER
   Each project tile maps 1:1 to a single firmware bundle (./FIRMWARE/) and
   carries a single channel label ("stable" | "beta").
   All binaries, tile graphics (FIRMWARE/tile-gfx.jpg), version.txt,
   last-changes.txt & one-time platform-info.json imports are fetched online
   via jsDelivr GitHub CDN (with GitHub Fastly raw CDN fallback for repos > 50 MB).
   If FIRMWARE/tile-gfx.jpg is absent, an authentic Amiga/PCB SVG placeholder
   is generated dynamically so zero local firmware/project images live in the repo.
   ========================================================================== */

export const PROJECTS_JSON_URL = "data/projects.json";
export const SUMMARY_MAX_LENGTH = 90;
export const UNIVERSAL_FLASHER_ID = "esp32-universal-flasher";

export function createUniversalFlasherProject() {
  return {
    id: UNIVERSAL_FLASHER_ID,
    name: "ESP32 UNIVERSAL FLASHER",
    channel: "stable",
    shortChip: "ESP32 UNIVERSAL",
    chipId: "AUTO",
    isUniversalFlasher: true,
    isPinned: true,
    arch: "Universal ESP WebSerial Flasher • 14 Bundled Stubs (ESP8266 / ESP32 / S2 / S3 / C2..C6 / H2 / P4)",
    summary: "Universal ESP flasher: local .bin upload, baud, stub & full erase",
    imu: "N/A (Universal Flash Mode)",
    bridge: "Direct USB-UART / USB-JTAG-Serial",
    image: "assets/GFX/esp32-universal-flasher.jpg",
    githubUrl: "https://github.com/VR-addicted/PBWZ-ESP32-BROWSER-FLASH-TOOL",
    defaultBaud: 921600,
    mockPort: "USB Serial (Auto)",
    mockMac: "AUTO-DETECT",
    firmwarePath: "",
    firmware: {
      id: `${UNIVERSAL_FLASHER_ID}-local`,
      version: "LOCAL BIN",
      versionStyle: "manual",
      date: "MANUAL",
      size: "Select files",
      notes: "Load local firmware.bin, bootloader.bin and optional partition-table.bin directly in your browser.",
      partitions: []
    }
  };
}

export function isUniversalFlasherProject(project) {
  return Boolean(project && (project.isUniversalFlasher || project.id === UNIVERSAL_FLASHER_ID));
}

export function withPinnedUniversalFlasher(projects) {
  const list = Array.isArray(projects) ? projects : [];
  const filtered = list.filter((p) => !isUniversalFlasherProject(p));
  return [createUniversalFlasherProject(), ...filtered];
}

export const ESP_CHIP_IDS = [
  "ESP8266",
  "ESP32",
  "ESP32-S2",
  "ESP32-S3",
  "ESP32-C2",
  "ESP32-C3",
  "ESP32-C5",
  "ESP32-C6",
  "ESP32-H2",
  "ESP32-P4"
];

export const BAUD_RATES = [115200, 230400, 460800, 921600, 1500000];

const CDN_CACHE_PREFIX = "pbwz_cdn_live_v2:";
const CDN_CACHE_TTL_MS = 90 * 1000; // 90s session cache for polite CDN usage

/* ==========================================================================
   GENERATED SVG TILE PLACEHOLDER (WHEN FIRMWARE/tile-gfx.jpg IS NOT FOUND)
   ========================================================================== */
function escapeSvgText(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildTilePlaceholderSvgDataUri(project) {
  const title = escapeSvgText((project?.name || "ESP32 PROJECT").slice(0, 24));
  const chip = escapeSvgText((project?.chipId || project?.shortChip || "ESP32").slice(0, 16));
  const isBeta = project?.channel === "beta";
  const accent = isBeta ? "#ff4d4d" : "#ff8800";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 190" width="320" height="190">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#071630"/>
        <stop offset="55%" stop-color="#0c2550"/>
        <stop offset="100%" stop-color="#050e21"/>
      </linearGradient>
    </defs>
    <rect width="320" height="190" fill="url(#bg)"/>
    <g stroke="#1b4684" stroke-width="1" opacity="0.55">
      <path d="M0 38 H320 M0 76 H320 M0 114 H320 M0 152 H320"/>
      <path d="M54 0 V190 M108 0 V190 M162 0 V190 M216 0 V190 M270 0 V190"/>
    </g>
    <g stroke="${accent}" stroke-width="1.6" fill="none" opacity="0.45">
      <path d="M22 142 H82 L102 122 H122"/>
      <path d="M298 52 H238 L216 74 H198"/>
      <circle cx="22" cy="142" r="3" fill="${accent}"/>
      <circle cx="298" cy="52" r="3" fill="${accent}"/>
    </g>
    <g transform="translate(116, 44)">
      <rect x="10" y="10" width="68" height="68" rx="4" fill="#091326" stroke="${accent}" stroke-width="2"/>
      <rect x="20" y="20" width="48" height="48" fill="#0f2347" stroke="#4c79bd" stroke-width="1"/>
      <path d="M0 22 H10 M0 36 H10 M0 50 H10 M0 64 H10 M78 22 H88 M78 36 H88 M78 50 H88 M78 64 H88" stroke="#c8d9f5" stroke-width="2.2"/>
      <path d="M22 0 V10 M36 0 V10 M50 0 V10 M64 0 V10 M22 78 V88 M36 78 V88 M50 78 V88 M64 78 V88" stroke="#c8d9f5" stroke-width="2.2"/>
      <circle cx="26" cy="26" r="2.2" fill="${accent}"/>
      <text x="44" y="48" text-anchor="middle" fill="#ffcf87" font-family="Consolas, monospace" font-size="10.5" font-weight="bold">${chip}</text>
    </g>
    <rect x="16" y="148" width="288" height="26" rx="2" fill="#050d1c" fill-opacity="0.82" stroke="#365c96" stroke-width="1"/>
    <text x="160" y="165" text-anchor="middle" fill="#ffffff" font-family="Consolas, monospace" font-size="12" font-weight="bold">${title}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/* Minimal emergency fallback used ONLY when data/projects.json is missing/corrupt */
export function createFallbackProject() {
  return {
    id: "recovery-mode",
    name: "CONFIG RECOVERY",
    channel: "stable",
    shortChip: "ESP32-S3",
    chipId: "ESP32-S3",
    arch: "Fallback mode — data/projects.json could not be parsed",
    summary: "Check data/projects.json or open the admin panel to repair.",
    imu: "N/A (Config Error)",
    bridge: "N/A (Config Error)",
    image: "",
    githubUrl: "https://github.com/VR-addicted",
    defaultBaud: 921600,
    mockPort: "USB Serial",
    mockMac: "00:00:00:00:00:00",
    firmwarePath: "",
    firmware: {
      id: "recovery-fw",
      version: "v0.00 (Recovery)",
      versionStyle: "major.build",
      date: new Date().toISOString().slice(0, 10),
      size: "0 KB",
      notes: "Repair data/projects.json to restore firmware definitions.",
      partitions: []
    }
  };
}

export function createEmptyProjectTemplate(existingCount = 0) {
  const num = existingCount + 1;
  const slug = `new-project-${num}`;
  return {
    id: slug,
    name: `New Project ${num}`,
    channel: "stable",
    shortChip: "ESP32-S3",
    chipId: "ESP32-S3",
    arch: "Dual-Core @ 240 MHz • Custom Firmware Target",
    summary: "Short English description (max 90 chars) for the Amiga tile.",
    imu: "N/A",
    bridge: "USB-UART / BLE HID",
    image: "",
    githubUrl: "https://github.com/VR-addicted",
    defaultBaud: 921600,
    mockPort: `COM${12 + existingCount} (USB-Serial)`,
    mockMac: "00:AA:BB:CC:DD:EE",
    firmwarePath: "",
    firmware: {
      id: `${slug}-v1.01`,
      version: "v1.01",
      versionStyle: "major.build",
      date: new Date().toISOString().slice(0, 10),
      size: "1.02 MB",
      notes: "Initial standardized FIRMWARE bundle.",
      partitions: [
        { name: "bootloader.bin", offset: "0x0", sizeKB: 24 },
        { name: "partition-table.bin", offset: "0x8000", sizeKB: 4 },
        { name: "firmware.bin", offset: "0x10000", sizeKB: 1000 }
      ]
    }
  };
}

export function normalizeGithubUrl(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  if (/^(https?:\/\/)/i.test(s)) return s;
  if (
    /^(www\.)?github\.com\//i.test(s) ||
    /^cdn\.jsdelivr\.net\//i.test(s) ||
    /^raw\.githubusercontent\.com\//i.test(s)
  ) {
    return `https://${s.replace(/^www\./i, "")}`;
  }
  return s;
}

function normalizeSingleFirmware(rawFw, fallbackPath, channel, projectId) {
  if (rawFw && typeof rawFw === "object") {
    const ver = String(rawFw.version || "v1.00").trim();
    return {
      id: String(rawFw.id || `${projectId}-fw`).trim(),
      version: ver,
      versionStyle: rawFw.versionStyle || (/v\d+\.\d+\.\d+-b\d+/i.test(ver) ? "semver-build" : "major.build"),
      date: String(rawFw.date || new Date().toISOString().slice(0, 10)).trim(),
      size: String(rawFw.size || "n/a").trim(),
      notes: String(rawFw.notes || "").trim(),
      partitions: Array.isArray(rawFw.partitions)
        ? rawFw.partitions.map((p) => ({
            name: String(p?.name || "firmware.bin"),
            offset: String(p?.offset || "0x10000"),
            sizeKB: Number.isFinite(Number(p?.sizeKB)) ? Number(p.sizeKB) : 0
          }))
        : []
    };
  }

  const fileName = (fallbackPath || "").split(/[\\/]/).pop() || "firmware.bin";
  return {
    id: `${projectId}-fw`,
    version: channel === "beta" ? "v1.00-beta" : "v1.00",
    versionStyle: "major.build",
    date: new Date().toISOString().slice(0, 10),
    size: "custom",
    notes: fallbackPath ? `Path: ${fallbackPath}` : "No firmware metadata configured yet.",
    partitions: [
      { name: fileName, offset: "0x10000", sizeKB: 1024 }
    ]
  };
}

export function normalizeProject(raw, idx = 0) {
  if (!raw || typeof raw !== "object") {
    throw new Error(`Project entry #${idx + 1} is not a valid object.`);
  }
  const id = String(raw.id || `project-${idx + 1}`).trim();
  const name = String(raw.name || `Project ${idx + 1}`).trim();
  const channel = String(raw.channel || "").toLowerCase() === "beta" ? "beta" : "stable";
  const chipId = ESP_CHIP_IDS.includes(raw.chipId) ? raw.chipId : "ESP32-S3";
  const shortChip = String(raw.shortChip || chipId).trim();
  const summary = String(raw.summary || "").trim().slice(0, SUMMARY_MAX_LENGTH);
  const githubUrl = normalizeGithubUrl(raw.githubUrl);

  const firmwarePath = String(
    raw.firmwarePath ||
    (channel === "beta" ? raw.betaFirmwarePath : raw.stableFirmwarePath) ||
    raw.stableFirmwarePath ||
    ""
  ).trim();

  const rawSingleFw =
    raw.firmware ||
    (channel === "beta" ? raw.firmwares?.beta?.[0] : raw.firmwares?.stable?.[0]) ||
    raw.firmwares?.stable?.[0] ||
    raw.firmwares?.beta?.[0] ||
    null;

  const firmware = normalizeSingleFirmware(rawSingleFw, firmwarePath, channel, id);

  // Keep local asset image paths (e.g. assets/GFX/...) as highest-priority overrides.
  // Only fall back to GitHub CDN FIRMWARE/tile-gfx.jpg when no image is configured.
  let rawImg = String(raw.image || "").trim();
  if (!rawImg) {
    const coords = parseGithubRepoCoordinates(githubUrl || firmwarePath);
    if (coords) {
      rawImg = `${coords.cdnBase}/tile-gfx.jpg`;
    }
  }

  return {
    id,
    name,
    channel,
    shortChip,
    chipId,
    arch: String(raw.arch || chipId).trim(),
    summary,
    imu: String(raw.imu || "N/A").trim(),
    bridge: String(raw.bridge || "USB-UART").trim(),
    image: rawImg,
    githubUrl,
    defaultBaud: BAUD_RATES.includes(Number(raw.defaultBaud)) ? Number(raw.defaultBaud) : 921600,
    mockPort: String(raw.mockPort || "COM6 (USB-UART)").trim(),
    mockMac: String(raw.mockMac || "00:00:00:00:00:00").trim(),
    firmwarePath,
    firmware
  };
}

export async function loadProjectsCatalog(url = PROJECTS_JSON_URL) {
  const warnings = [];
  try {
    const bust = `${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`;
    const res = await fetch(bust, { cache: "no-store" });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} (${res.statusText || "Fetch failed"}) while loading ${url}`);
    }
    const rawText = await res.text();
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (jsonErr) {
      throw new Error(`JSON syntax error in ${url}: ${jsonErr.message}`);
    }

    const list = Array.isArray(parsed) ? parsed : parsed?.projects;
    if (!Array.isArray(list) || list.length === 0) {
      throw new Error(`${url} does not contain a non-empty "projects" array.`);
    }

    const projects = [];
    list.forEach((item, idx) => {
      try {
        projects.push(normalizeProject(item, idx));
      } catch (entryErr) {
        warnings.push(entryErr.message);
      }
    });

    if (projects.length === 0) {
      throw new Error(`${url} contained no valid project entries.`);
    }

    return {
      ok: true,
      error: null,
      warnings,
      schemaVersion: Number(parsed?.schemaVersion || 2),
      updatedAt: parsed?.updatedAt || null,
      projects: withPinnedUniversalFlasher(projects)
    };
  } catch (err) {
    return {
      ok: false,
      error: err.message || String(err),
      warnings,
      schemaVersion: 2,
      updatedAt: null,
      projects: withPinnedUniversalFlasher([createFallbackProject()])
    };
  }
}

/* ==========================================================================
   GITHUB -> JSDELIVR & FASTLY RAW CDN URL RESOLVER
   Converts GitHub project links to https://cdn.jsdelivr.net/gh/<owner>/<repo>@<branch>/FIRMWARE
   ========================================================================== */
export function parseGithubRepoCoordinates(rawInput) {
  let clean = normalizeGithubUrl(rawInput).replace(/\/+$/, "");
  if (!clean) return null;

  clean = clean.replace(/\.git$/i, "").replace(/\/FIRMWARE(\/.*)?$/i, "");

  // https://github.com/<owner>/<repo>/tree/<branch>[/<subpath>]
  const treeMatch = clean.match(/^https?:\/\/(www\.)?github\.com\/([^/]+)\/([^/]+)\/tree\/([^/]+)(?:\/(.*))?$/i);
  if (treeMatch) {
    const [, , owner, repo, branch, subPath] = treeMatch;
    const sub = subPath ? `/${subPath.replace(/^\/+|\/+$/g, "")}` : "";
    return {
      owner,
      repo,
      branch,
      subPath: sub,
      explicitBranch: true,
      webUrl: `https://github.com/${owner}/${repo}${branch !== "main" && branch !== "master" ? `/tree/${branch}` : ""}`,
      cdnBase: `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}${sub}/FIRMWARE`,
      rawCdnBase: `https://raw.githubusercontent.com/${owner}/${repo}/${branch}${sub}/FIRMWARE`
    };
  }

  // https://github.com/<owner>/<repo>
  const repoMatch = clean.match(/^https?:\/\/(www\.)?github\.com\/([^/]+)\/([^/]+)$/i);
  if (repoMatch) {
    const [, , owner, repo] = repoMatch;
    if (!owner || !repo) return null;
    return {
      owner,
      repo,
      branch: "main",
      subPath: "",
      explicitBranch: false,
      webUrl: `https://github.com/${owner}/${repo}`,
      cdnBase: `https://cdn.jsdelivr.net/gh/${owner}/${repo}@main/FIRMWARE`,
      rawCdnBase: `https://raw.githubusercontent.com/${owner}/${repo}/main/FIRMWARE`
    };
  }

  // https://cdn.jsdelivr.net/gh/<owner>/<repo>@<branch>[/<subpath>]
  const cdnMatch = clean.match(/^https?:\/\/cdn\.jsdelivr\.net\/gh\/([^/]+)\/([^/@]+)@([^/]+)(?:\/(.*))?$/i);
  if (cdnMatch) {
    const [, owner, repo, branch, subPath] = cdnMatch;
    const sub = subPath ? `/${subPath.replace(/^\/+|\/+$/g, "")}` : "";
    return {
      owner,
      repo,
      branch,
      subPath: sub,
      explicitBranch: true,
      webUrl: `https://github.com/${owner}/${repo}${branch !== "main" && branch !== "master" ? `/tree/${branch}` : ""}`,
      cdnBase: `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}${sub}/FIRMWARE`,
      rawCdnBase: `https://raw.githubusercontent.com/${owner}/${repo}/${branch}${sub}/FIRMWARE`
    };
  }

  // https://raw.githubusercontent.com/<owner>/<repo>/<branch>[/<subpath>]
  const rawMatch = clean.match(/^https?:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)(?:\/(.*))?$/i);
  if (rawMatch) {
    const [, owner, repo, branch, subPath] = rawMatch;
    const sub = subPath ? `/${subPath.replace(/^\/+|\/+$/g, "")}` : "";
    return {
      owner,
      repo,
      branch,
      subPath: sub,
      explicitBranch: true,
      webUrl: `https://github.com/${owner}/${repo}${branch !== "main" && branch !== "master" ? `/tree/${branch}` : ""}`,
      cdnBase: `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}${sub}/FIRMWARE`,
      rawCdnBase: `https://raw.githubusercontent.com/${owner}/${repo}/${branch}${sub}/FIRMWARE`
    };
  }

  return null;
}

export function isLocalAssetImage(imgPath) {
  const s = String(imgPath || "").trim();
  if (!s) return false;
  return !/^(https?:\/\/|data:)/i.test(s);
}

/* Returns ordered candidate URLs for a project's tile image (ending with SVG placeholder).
   Local asset images (e.g. assets/GFX/*) take strict priority and skip GitHub CDN queries. */
export function getProjectTileImageCandidates(project) {
  const candidates = [];
  const customImg = String(project?.image || "").trim();

  if (isLocalAssetImage(customImg)) {
    candidates.push(customImg);
    candidates.push(buildTilePlaceholderSvgDataUri(project));
    return candidates;
  }

  const coords = parseGithubRepoCoordinates(project?.githubUrl || project?.firmwarePath || customImg);

  if (customImg && !customImg.startsWith("data:")) {
    candidates.push(customImg);
  }
  if (coords) {
    const jsdTile = `${coords.cdnBase}/tile-gfx.jpg`;
    const rawTile = `${coords.rawCdnBase}/tile-gfx.jpg`;
    if (!candidates.includes(jsdTile)) candidates.push(jsdTile);
    if (!candidates.includes(rawTile)) candidates.push(rawTile);
  }
  candidates.push(buildTilePlaceholderSvgDataUri(project));
  return candidates;
}

function probeSingleImage(url, timeoutMs = 4500) {
  if (!url || url.startsWith("data:")) return Promise.resolve(Boolean(url));
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    img.onload = () => done(img.naturalWidth > 0);
    img.onerror = () => done(false);
    img.src = url;
  });
}

export async function preloadProjectTileImage(project) {
  const candidates = getProjectTileImageCandidates(project);
  for (const cand of candidates) {
    if (cand.startsWith("data:")) return cand;
    const ok = await probeSingleImage(cand);
    if (ok) return cand;
  }
  return buildTilePlaceholderSvgDataUri(project);
}

/* ==========================================================================
   ONE-TIME GITHUB ./FIRMWARE/platform-info.json IMPORTER
   ========================================================================== */
export function resolveGithubPlatformInfoTargets(rawInput) {
  const clean = normalizeGithubUrl(rawInput).replace(/\/+$/, "");
  if (!clean) {
    throw new Error("Please enter a GitHub project URL.");
  }

  const coords = parseGithubRepoCoordinates(clean);
  if (coords) {
    const branches = coords.explicitBranch ? [coords.branch] : ["main", "master"];
    const candidates = [];
    // Tier 1: jsDelivr GitHub CDN (primary platform-info.json, legacy fallback platform-info.txt)
    for (const br of branches) {
      const cdnBase = `https://cdn.jsdelivr.net/gh/${coords.owner}/${coords.repo}@${br}${coords.subPath}/FIRMWARE`;
      candidates.push({ infoUrl: `${cdnBase}/platform-info.json`, firmwareBaseUrl: cdnBase });
      candidates.push({ infoUrl: `${cdnBase}/platform-info.txt`, firmwareBaseUrl: cdnBase });
    }
    // Tier 2: GitHub Fastly Edge CDN fallback (for large repos > 50 MB like PBWZ-26)
    for (const br of branches) {
      const rawCdnBase = `https://raw.githubusercontent.com/${coords.owner}/${coords.repo}/${br}${coords.subPath}/FIRMWARE`;
      candidates.push({ infoUrl: `${rawCdnBase}/platform-info.json`, firmwareBaseUrl: rawCdnBase });
      candidates.push({ infoUrl: `${rawCdnBase}/platform-info.txt`, firmwareBaseUrl: rawCdnBase });
    }
    return {
      webUrl: coords.webUrl,
      detectedBranch: coords.branch,
      candidates
    };
  }

  const baseFw = clean.endsWith("/FIRMWARE") ? clean : `${clean}/FIRMWARE`;
  return {
    webUrl: clean,
    detectedBranch: "main",
    candidates: [
      { infoUrl: `${baseFw}/platform-info.json`, firmwareBaseUrl: baseFw },
      { infoUrl: `${baseFw}/platform-info.txt`, firmwareBaseUrl: baseFw }
    ]
  };
}

export async function fetchPlatformInfoFromGithub(rawInputUrl) {
  const resolved = resolveGithubPlatformInfoTargets(rawInputUrl);
  const triedUrls = [];
  let lastStatus = null;

  for (const cand of resolved.candidates) {
    triedUrls.push(cand.infoUrl);
    const res = await fetch(cand.infoUrl, { cache: "reload" });
    if (!res.ok) {
      lastStatus = `HTTP ${res.status}`;
      continue;
    }
    const text = await res.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (err) {
      throw new Error(`Found ${cand.infoUrl}, but JSON parsing failed: ${err.message}`);
    }
    if (!parsed || typeof parsed !== "object") {
      throw new Error(`Invalid JSON object in ${cand.infoUrl}`);
    }
    return {
      platformInfo: parsed,
      sourceUrl: cand.infoUrl,
      firmwareBaseUrl: cand.firmwareBaseUrl,
      webUrl: normalizeGithubUrl(parsed.githubUrl) || resolved.webUrl,
      detectedBranch: resolved.detectedBranch
    };
  }

  throw new Error(
    `Could not find FIRMWARE/platform-info.json via CDN (${lastStatus || "unreachable"}). Checked: ${triedUrls[0]}`
  );
}

export function applyPlatformInfoToProject(project, importResult, targetChannel = "stable") {
  const info = importResult.platformInfo || {};
  const hw = info.hardware || {};
  const flash = info.flash || {};
  const channel = targetChannel === "beta" ? "beta" : "stable";

  project.channel = channel;
  project.githubUrl = importResult.webUrl || project.githubUrl || "";

  if (info.name) {
    project.name = String(info.name).trim();
  }
  if (info.summary) {
    project.summary = String(info.summary).trim().slice(0, SUMMARY_MAX_LENGTH);
  }
  const incomingChip = hw.chipId || info.chipId;
  if (incomingChip && ESP_CHIP_IDS.includes(incomingChip)) {
    project.chipId = incomingChip;
  }
  if (hw.shortChip || info.shortChip) {
    project.shortChip = String(hw.shortChip || info.shortChip).trim();
  }
  if (hw.arch || info.arch) {
    project.arch = String(hw.arch || info.arch).trim();
  }
  if (hw.imu || info.imu) {
    project.imu = String(hw.imu || info.imu).trim();
  }
  if (hw.bridge || info.bridge) {
    project.bridge = String(hw.bridge || info.bridge).trim();
  }
  const incomingBaud = Number(flash.defaultBaud || info.defaultBaud);
  if (BAUD_RATES.includes(incomingBaud)) {
    project.defaultBaud = incomingBaud;
  }

  project.firmwarePath = `${importResult.firmwareBaseUrl}/firmware.bin`;
  project.image = `${importResult.firmwareBaseUrl}/tile-gfx.jpg`;

  const rawParts = Array.isArray(flash.partitions)
    ? flash.partitions
    : Array.isArray(info.partitions)
      ? info.partitions
      : [];

  const partitions = rawParts.length > 0
    ? rawParts.map((p) => ({
        name: String(p.name || "firmware.bin"),
        offset: String(p.offset || "0x10000"),
        sizeKB: Number.isFinite(Number(p.sizeKB)) ? Number(p.sizeKB) : 0
      }))
    : [
        { name: "bootloader.bin", offset: String(flash.bootloaderOffset || "0x0"), sizeKB: 24 },
        { name: "partition-table.bin", offset: String(flash.partitionTableOffset || "0x8000"), sizeKB: 4 },
        { name: "firmware.bin", offset: String(flash.appOffset || "0x10000"), sizeKB: 1024 }
      ];

  const verStr = String(info.version || (info.buildNumber ? `v1.${info.buildNumber}` : "v1.00")).trim();
  const buildDate = String(info.buildDate || new Date().toISOString().slice(0, 10)).trim();
  const bundleSize = String(
    flash.totalBundleSizeFormatted ||
    info.size ||
    `${partitions.reduce((s, p) => s + (p.sizeKB || 0), 0)} KB`
  ).trim();

  const notes = String(info.lastChange || "").trim() || `Imported from ${importResult.sourceUrl}`;

  project.firmware = {
    id: `${project.id}-${verStr.replace(/[^a-zA-Z0-9._-]+/g, "")}`,
    version: verStr,
    versionStyle: /v\d+\.\d+\.\d+-b\d+/i.test(verStr) ? "semver-build" : "major.build",
    date: buildDate,
    size: bundleSize,
    notes,
    partitions
  };

  clearProjectCdnCache(project);

  return project.firmware;
}

/* ==========================================================================
   LIVE GITHUB CDN READER & BOOT BACKGROUND PRELOADER
   Fetches version.txt, last-changes.txt, tile-gfx.jpg (+ platform-info.json)
   ========================================================================== */
export function clearProjectCdnCache(project) {
  try {
    const coords = parseGithubRepoCoordinates(project?.githubUrl || project?.firmwarePath || "");
    if (!coords) return;
    sessionStorage.removeItem(`${CDN_CACHE_PREFIX}${coords.cdnBase}`);
  } catch (_) {
    /* ignore */
  }
}

function formatVersionFromBuildCounter(rawCounter, currentFw) {
  const trimmed = String(rawCounter || "").trim();
  if (!trimmed) return currentFw?.version || "v1.00";
  if (/^v?\d+\.\d+/i.test(trimmed)) {
    return trimmed.startsWith("v") ? trimmed : `v${trimmed}`;
  }
  const num = parseInt(trimmed, 10);
  if (!Number.isFinite(num)) return currentFw?.version || trimmed;

  const curVer = String(currentFw?.version || "");
  const semMatch = curVer.match(/^(v\d+\.\d+\.\d+)-b\d+/i);
  if (semMatch || currentFw?.versionStyle === "semver-build") {
    const prefix = semMatch ? semMatch[1] : "v0.1.0";
    return `${prefix}-b${num}`;
  }
  const majMatch = curVer.match(/^v(\d+)\./i);
  const major = majMatch ? majMatch[1] : "1";
  return `v${major}.${String(num).padStart(2, "0")}`;
}

async function fetchTextViaTieredCdn(coords, fileName) {
  const cdnUrl = `${coords.cdnBase}/${fileName}`;
  try {
    const r1 = await fetch(cdnUrl);
    if (r1.ok) {
      return { text: await r1.text(), source: "jsdelivr-cdn", url: cdnUrl };
    }
  } catch (_) {
    /* try Tier 2 edge CDN */
  }

  const rawCdnUrl = `${coords.rawCdnBase}/${fileName}`;
  try {
    const r2 = await fetch(rawCdnUrl);
    if (r2.ok) {
      return { text: await r2.text(), source: "github-fastly-cdn", url: rawCdnUrl };
    }
  } catch (_) {
    /* offline or missing */
  }
  return null;
}

export async function fetchLiveCdnReleaseInfo(project, forceRefresh = false) {
  if (isUniversalFlasherProject(project)) {
    const fallbackTile = await preloadProjectTileImage(project);
    return {
      cdnBase: "",
      cdnSource: "local-pinned",
      buildNumber: null,
      version: null,
      date: null,
      changelogLines: [],
      tileImageUrl: fallbackTile
    };
  }
  const coords = parseGithubRepoCoordinates(project?.githubUrl || project?.firmwarePath || "");
  if (!coords) {
    const fallbackTile = await preloadProjectTileImage(project);
    return {
      cdnBase: "",
      cdnSource: "placeholder",
      buildNumber: null,
      version: null,
      date: null,
      changelogLines: [],
      tileImageUrl: fallbackTile
    };
  }

  const cacheKey = `${CDN_CACHE_PREFIX}${coords.cdnBase}`;
  let cachedTextData = null;
  if (!forceRefresh) {
    try {
      const rawCached = sessionStorage.getItem(cacheKey);
      if (rawCached) {
        const parsed = JSON.parse(rawCached);
        if (parsed && Date.now() - parsed.ts < CDN_CACHE_TTL_MS) {
          cachedTextData = parsed.data;
        }
      }
    } catch (_) {
      /* ignore sessionStorage errors */
    }
  }

  const tilePromise = preloadProjectTileImage(project);

  if (cachedTextData) {
    const tileImageUrl = await tilePromise;
    return { ...cachedTextData, tileImageUrl };
  }

  const [verOut, changesOut, pInfoOut, tileImageUrl] = await Promise.all([
    fetchTextViaTieredCdn(coords, "version.txt"),
    fetchTextViaTieredCdn(coords, "last-changes.txt"),
    fetchTextViaTieredCdn(coords, "platform-info.json").then((r) => r || fetchTextViaTieredCdn(coords, "platform-info.txt")),
    tilePromise
  ]);

  let versionStr = null;
  let buildNumber = null;
  let latestDate = null;
  let changelogLines = [];
  let flashSize = null;
  let storageOffset = null;
  let psramRequired = false;
  let partitions = null;
  let sizeFormatted = null;
  const cdnSource = verOut?.source || changesOut?.source || pInfoOut?.source || "cdn";

  if (verOut && verOut.text) {
    const txt = verOut.text.trim();
    if (txt && txt.length < 40 && !txt.startsWith("<")) {
      const numMatch = txt.match(/(\d+)/);
      if (numMatch) buildNumber = parseInt(numMatch[1], 10);
      versionStr = formatVersionFromBuildCounter(txt, project.firmware);
    }
  }

  if (changesOut && changesOut.text) {
    const txt = changesOut.text;
    if (txt && !txt.trim().startsWith("<!DOCTYPE")) {
      changelogLines = txt
        .split(/\r?\n/)
        .map((ln) => ln.trim())
        .filter(Boolean);
      if (changelogLines.length > 0) {
        const dateMatch = changelogLines[0].match(/^(\d{4}-\d{2}-\d{2})/);
        if (dateMatch) latestDate = dateMatch[1];
      }
    }
  }

  if (pInfoOut && pInfoOut.text) {
    try {
      const pObj = JSON.parse(pInfoOut.text);
      if (pObj && typeof pObj === "object") {
        flashSize = pObj.flash?.flashSize || null;
        storageOffset = pObj.flash?.storageOffset || null;
        psramRequired = Boolean(pObj.hardware?.psramRequired);
        sizeFormatted = pObj.flash?.totalBundleSizeFormatted || null;
        if (!versionStr && pObj.version) versionStr = String(pObj.version).trim();
        if (!buildNumber && Number.isFinite(Number(pObj.buildNumber))) buildNumber = Number(pObj.buildNumber);
        if (Array.isArray(pObj.flash?.partitions) && pObj.flash.partitions.length > 0) {
          partitions = pObj.flash.partitions.map((p) => ({
            name: String(p.name || "firmware.bin"),
            offset: String(p.offset || "0x10000"),
            sizeKB: Number.isFinite(Number(p.sizeKB)) ? Number(p.sizeKB) : 0
          }));
        }
      }
    } catch (_) {
      /* ignore malformed remote platform-info */
    }
  }

  const data = {
    cdnBase: coords.cdnBase,
    cdnSource,
    buildNumber,
    version: versionStr,
    date: latestDate,
    size: sizeFormatted,
    changelogLines,
    flashSize,
    storageOffset,
    psramRequired,
    partitions
  };

  try {
    sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
  } catch (_) {
    /* ignore */
  }

  return {
    ...data,
    tileImageUrl
  };
}

/* Preloads version.txt, last-changes.txt & tile-gfx.jpg for ALL projects during Amiga boot */
export async function preloadAllProjectsFromCdn(projects, onEachProjectLoaded = null) {
  if (!Array.isArray(projects) || projects.length === 0) return {};
  const results = {};
  await Promise.all(
    projects.map(async (proj) => {
      try {
        const live = await fetchLiveCdnReleaseInfo(proj, false);
        if (live) {
          results[proj.id] = live;
          if (onEachProjectLoaded) onEachProjectLoaded(proj.id, live);
        }
      } catch (_) {
        const fallbackImg = buildTilePlaceholderSvgDataUri(proj);
        results[proj.id] = { tileImageUrl: fallbackImg, changelogLines: [] };
        if (onEachProjectLoaded) onEachProjectLoaded(proj.id, results[proj.id]);
      }
    })
  );
  return results;
}

export async function checkLocalAdminServer() {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) return { writable: false, mode: "static-readonly" };
    const info = await res.json();
    return {
      writable: Boolean(info?.ok && info?.writable),
      mode: info?.mode || "local-dev"
    };
  } catch (_) {
    return { writable: false, mode: "static-readonly" };
  }
}

export async function saveProjectsToLocalServer(catalogPayload) {
  const res = await fetch("/api/save-projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(catalogPayload)
  });
  const body = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || !body?.ok) {
    throw new Error(body?.error || `Save failed (HTTP ${res.status})`);
  }
  return body;
}

export async function uploadImageToLocalServer(filename, dataUrl) {
  const res = await fetch("/api/upload-image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, dataUrl })
  });
  const body = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || !body?.ok) {
    throw new Error(body?.error || `Image upload failed (HTTP ${res.status})`);
  }
  return body;
}

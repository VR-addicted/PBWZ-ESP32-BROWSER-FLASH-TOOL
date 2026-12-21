/* ==========================================================================
   PBWZ REAL WEBSERIAL FLASH, BUNDLED STUB & NON-INTRUSIVE LIVE UART ENGINE
   Uses single-file ./esptool-bundle.js (esptool-js v0.7.1 + all 14 chip stubs).
   Features:
   - Automatic chip & flash size detection (ESP8266, ESP32, S2, S3, C2..C6, H2, P4)
   - Hardware requirements validation against project config & platform-info.json
   - Standard fallback binaries from /std-bin-files/<chip>/ when optional files
     (storage.bin / partition-table.bin) are not present on GitHub CDN
   - Multiplexed Live UART runtime stream alongside Workbench CLI output
   - Non-blocking UART C&C "/version" probe on connect (fallback: "cant read")
   ========================================================================== */

import {
  ESPLoader,
  Transport,
  ESPRESSIF_VID,
  USB_JTAG_SERIAL_PID,
  ESPTOOL_JS_VERSION,
  ESP_BUNDLED_STUB_TARGETS
} from "./esptool-bundle.js";
import { parseGithubRepoCoordinates } from "./firmware-catalog.js";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const RUNTIME_UART_BAUD = 115200;

/* ==========================================================================
   PURE-JS RFC-1321 MD5 FOR ESPTOOL FLASH HASH VERIFICATION
   ========================================================================== */
const MD5_K = new Int32Array([
  -680876936, -389564586, 606105819, -1044525330, -176418897, 1200080426, -1473231341, -45705983,
  1770035416, -1958414417, -42063, -1990404162, 1804603682, -40341101, -1502002290, 1236535329,
  -165796510, -1069501632, 643717713, -373897302, -701558691, 38016083, -660478335, -405537848,
  568446438, -1019803690, -187363961, 1163531501, -1444681467, -51403784, 1735328473, -1926607734,
  -378558, -2022574463, 1839030562, -35309556, -1530992060, 1272893353, -155497632, -1094730640,
  681279174, -358537222, -722521979, 76029189, -640364487, -421815835, 530742520, -995338651,
  -198630844, 1126891415, -1416354905, -57434055, 1700485571, -1894986606, -1051523, -2054922799,
  1873313359, -30611744, -1560198380, 1309151649, -145523070, -1120210379, 718787259, -343485551
]);
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
];

export function computeMd5Hex(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : typeof input === "string"
      ? Uint8Array.from(input, (c) => c.charCodeAt(0) & 0xff)
      : new Uint8Array(input);

  const bitLenLo = (bytes.length << 3) >>> 0;
  const bitLenHi = (bytes.length >>> 29) >>> 0;
  const padLen = (((bytes.length + 8) >>> 6) + 1) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, bitLenLo, true);
  dv.setUint32(padLen - 4, bitLenHi, true);

  let a0 = 0x67452301;
  let b0 = -271733879;
  let c0 = -1732584194;
  let d0 = 0x10325476;

  for (let off = 0; off < padLen; off += 64) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      const word = dv.getInt32(off + g * 4, true);
      const tmp = (A + F + MD5_K[i] + word) | 0;
      const s = MD5_S[i];
      const rot = (tmp << s) | (tmp >>> (32 - s));
      A = D;
      D = C;
      C = B;
      B = (B + rot) | 0;
    }
    a0 = (a0 + A) | 0;
    b0 = (b0 + B) | 0;
    c0 = (c0 + C) | 0;
    d0 = (d0 + D) | 0;
  }

  const out = new Uint8Array(16);
  const outDv = new DataView(out.buffer);
  outDv.setInt32(0, a0, true);
  outDv.setInt32(4, b0, true);
  outDv.setInt32(8, c0, true);
  outDv.setInt32(12, d0, true);
  return Array.from(out, (b) => b.toString(16).padStart(2, "0")).join("");
}

/* ==========================================================================
   CHIP SLUG & VERSION PARSING HELPERS
   ========================================================================== */
export function chipIdToStdFolder(chipId) {
  const norm = String(chipId || "ESP32-S3").trim().toUpperCase();
  const map = {
    "ESP32": "esp32",
    "ESP32-S2": "esp32-s2",
    "ESP32-S3": "esp32-s3",
    "ESP32-C2": "esp32-c2",
    "ESP32-C3": "esp32-c3",
    "ESP32-C5": "esp32-c5",
    "ESP32-C6": "esp32-c6",
    "ESP32-H2": "esp32-h2",
    "ESP32-P4": "esp32-p4"
  };
  return map[norm] || "esp32-s3";
}

export function parseFlashSizeToBytes(sizeStr) {
  const s = String(sizeStr || "").trim().toUpperCase();
  const mMb = s.match(/^(\d+)\s*MB$/);
  if (mMb) return parseInt(mMb[1], 10) * 1024 * 1024;
  const mKb = s.match(/^(\d+)\s*KB$/);
  if (mKb) return parseInt(mKb[1], 10) * 1024;
  return 0;
}

export function extractBuildNumberFromVersion(verStr) {
  const s = String(verStr || "").trim();
  if (!s || s === "cant read") return null;
  // Semver with build e.g. v0.1.0-b57 or 0.1.0+57
  const semBuild = s.match(/[-+b](\d+)\b/i);
  if (semBuild && /v?\d+\.\d+\.\d+/i.test(s)) {
    return parseInt(semBuild[1], 10);
  }
  // Major.build e.g. v1.262 -> 262
  const majBuild = s.match(/v?\d+\.(\d+)\b/i);
  if (majBuild) {
    return parseInt(majBuild[1], 10);
  }
  const plain = s.match(/\b(\d+)\b/);
  return plain ? parseInt(plain[1], 10) : null;
}

export function extractVersionFromUartLine(line) {
  const clean = String(line || "").replace(/\x1b\[[0-9;]*m/g, "").trim();
  if (!clean) return null;

  // Ignore pure date timestamps like 2026-12-21 or ESP-IDF ROM boot headers
  if (/^ESP-ROM:/i.test(clean) || /^rst:0x/i.test(clean)) return null;

  // Match explicit JSON {"version":"v1.262"} or key-value VERSION=v1.262 / FW: v1.262
  const jsonMatch = clean.match(/"version"\s*:\s*"([^"]+)"/i);
  if (jsonMatch) {
    const v = jsonMatch[1].trim();
    return v.startsWith("v") || !/^\d/.test(v) ? v : `v${v}`;
  }

  const kvMatch = clean.match(/(?:fw_version|firmware_version|version|fw|ver)\s*[:=]\s*(v?\d+\.\d+(?:\.\d+)?(?:-b\d+)?)/i);
  if (kvMatch) {
    const v = kvMatch[1].trim();
    return v.startsWith("v") || v.startsWith("V") ? `v${v.slice(1)}` : `v${v}`;
  }

  // Match standalone or tagged v0.1.0-b57 / v1.262 (ignoring esp-idf: v5.x.x)
  if (!/esp-idf\s*:/i.test(clean)) {
    const verToken = clean.match(/\b(v\d+\.\d+(?:\.\d+)?(?:-b\d+)?)\b/i);
    if (verToken) {
      return `v${verToken[1].slice(1)}`;
    }
  }

  const buildMatch = clean.match(/\bbuild\s*#?\s*(\d{2,5})\b/i);
  if (buildMatch) {
    return `build #${buildMatch[1]}`;
  }

  return null;
}

function formatPortLabel(port) {
  if (!port || typeof port.getInfo !== "function") return "WebSerial USB";
  const info = port.getInfo() || {};
  if (info.usbVendorId && info.usbProductId) {
    const vid = info.usbVendorId.toString(16).padStart(4, "0").toUpperCase();
    const pid = info.usbProductId.toString(16).padStart(4, "0").toUpperCase();
    if (info.usbVendorId === ESPRESSIF_VID && info.usbProductId === USB_JTAG_SERIAL_PID) {
      return `USB-JTAG/Serial (${vid}:${pid})`;
    }
    if (info.usbVendorId === ESPRESSIF_VID) {
      return `Espressif USB (${vid}:${pid})`;
    }
    if (info.usbVendorId === 0x10c4) return `CP210x UART (${vid}:${pid})`;
    if (info.usbVendorId === 0x1a86) return `CH34x UART (${vid}:${pid})`;
    if (info.usbVendorId === 0x0403) return `FTDI UART (${vid}:${pid})`;
    return `USB Serial (${vid}:${pid})`;
  }
  return "USB COM Port";
}

/* ==========================================================================
   BINARY DOWNLOADER WITH TIERED GITHUB CDN & /std-bin-files FALLBACK
   ========================================================================== */
async function fetchBinaryUrl(url) {
  try {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html")) return null;
    const ab = await res.arrayBuffer();
    if (!ab || ab.byteLength === 0) return null;
    return new Uint8Array(ab);
  } catch (_) {
    return null;
  }
}

async function resolvePartitionBinary({ target, part, chipIdForStd, onLog, t }) {
  const fileName = String(part.name || "firmware.bin").trim();
  const coords = parseGithubRepoCoordinates(target.githubUrl || target.firmwarePath || "");

  const remoteCandidates = [];
  if (coords) {
    remoteCandidates.push({
      url: `${coords.cdnBase}/${fileName}`,
      label: `jsDelivr CDN (${coords.repo}@${coords.branch})`
    });
    remoteCandidates.push({
      url: `https://raw.githubusercontent.com/${coords.owner}/${coords.repo}/${coords.branch}${coords.subPath}/FIRMWARE/${fileName}`,
      label: `GitHub Fastly CDN (${coords.repo}/${coords.branch})`
    });
  } else if (target.firmwarePath) {
    const baseDir = target.firmwarePath.replace(/\/[^/]+$/, "");
    remoteCandidates.push({
      url: `${baseDir}/${fileName}`,
      label: baseDir
    });
  }

  for (const cand of remoteCandidates) {
    const bytes = await fetchBinaryUrl(cand.url);
    if (bytes) {
      return {
        bytes,
        source: cand.label,
        url: cand.url,
        isStdFallback: false
      };
    }
  }

  // Fallback to /std-bin-files/<chip>/ for standard partition tables or storage images
  const lower = fileName.toLowerCase();
  const isPartTable = lower === "partition-table.bin" || lower === "partitions.bin";
  const isStorage = lower === "storage.bin" || lower === "littlefs.bin" || lower === "spiffs.bin";

  if (isPartTable || isStorage) {
    const stdSlug = chipIdToStdFolder(chipIdForStd || target.chipId);
    const stdFile = isPartTable ? "partition-table.bin" : "storage.bin";
    const stdPath = `std-bin-files/${stdSlug}/${stdFile}`;
    const stdBytes = await fetchBinaryUrl(stdPath);
    if (stdBytes) {
      onLog(
        t("adapterStdFallback", {
          file: fileName,
          stdPath: `/${stdPath}`,
          chip: chipIdForStd || target.chipId
        }),
        "t-accent"
      );
      return {
        bytes: stdBytes,
        source: `Standard Fallback (/${stdPath})`,
        url: stdPath,
        isStdFallback: true
      };
    }
  }

  throw new Error(
    t("adapterDownloadErr", { file: fileName })
  );
}

/* ==========================================================================
   MAIN WEBSERIAL + ESPTOOL-JS + LIVE UART ADAPTER
   ========================================================================== */
export class WebSerialEspAdapter {
  constructor({ onLog, onDriveActivity, onTelemetry, onHardwareCheck, onVersionRead, onDisconnect, t }) {
    this.onLog = onLog || (() => {});
    this.onDriveActivity = onDriveActivity || (() => {});
    this.onTelemetry = onTelemetry || (() => {});
    this.onHardwareCheck = onHardwareCheck || (() => {});
    this.onVersionRead = onVersionRead || (() => {});
    this.onDisconnect = onDisconnect || (() => {});
    this.t = t || ((k) => k);

    this.port = null;
    this.portLabel = "";
    this.connected = false;
    this.busy = false;
    this.activeTarget = null;

    this.detectedHw = null;
    this.hwMismatch = null;
    this.installedVersion = null;

    // Live runtime UART reader state
    this.uartActive = false;
    this.uartReader = null;
    this.uartLoopPromise = null;
    this.uartLineBuffer = "";
    this.versionWaiters = [];

    // Demo telemetry timer for DiagScope when user clicks "START DEMO-STREAM" offline
    this.telemetryTimer = null;

    if (typeof navigator !== "undefined" && "serial" in navigator) {
      navigator.serial.addEventListener("disconnect", (evt) => {
        if (this.port && (evt.target === this.port || evt.port === this.port)) {
          this._handleUnexpectedDisconnect();
        }
      });
    }
  }

  get esptoolVersion() {
    return ESPTOOL_JS_VERSION;
  }

  get bundledStubs() {
    return ESP_BUNDLED_STUB_TARGETS;
  }

  isWebSerialSupported() {
    return typeof navigator !== "undefined" && "serial" in navigator;
  }

  pulseDrive(durationMs = 130) {
    this.onDriveActivity(true);
    setTimeout(() => this.onDriveActivity(false), durationMs);
  }

  _handleUnexpectedDisconnect() {
    this.stopTelemetryStream();
    this.uartActive = false;
    this.uartReader = null;
    this.port = null;
    const wasConnected = this.connected;
    this.connected = false;
    this.detectedHw = null;
    this.hwMismatch = null;
    this.installedVersion = null;
    if (wasConnected) {
      this.onLog(this.t("adapterUsbLost"), "t-err");
      this.onHardwareCheck(null, null);
      this.onVersionRead(null);
      this.onDisconnect();
    }
  }

  /* Validate detected ESP hardware against project config + platform-info.json */
  evaluateHardwareCompatibility(target, detectedHw, liveInfo = null) {
    if (!target || !detectedHw) return null;
    if (target.isUniversalFlasher || target.chipId === "AUTO") return null;
    const reasons = [];

    const expectedChip = String(target.chipId || "").trim().toUpperCase();
    const actualChip = String(detectedHw.chipName || "").trim().toUpperCase();
    if (expectedChip && actualChip && expectedChip !== actualChip) {
      reasons.push(
        this.t("hwMismatchChip", {
          actual: detectedHw.chipDescription || actualChip,
          expected: expectedChip,
          project: target.name
        })
      );
    }

    // Determine minimum required flash capacity from partition offsets + sizes
    const parts = liveInfo?.partitions?.length ? liveInfo.partitions : (target.firmware?.partitions || []);
    let maxEndBytes = 0;
    for (const p of parts) {
      const off = parseInt(String(p.offset || "0"), 16);
      const sz = (Number(p.sizeKB) || 0) * 1024;
      if (Number.isFinite(off) && off + sz > maxEndBytes) {
        maxEndBytes = off + sz;
      }
    }

    if (detectedHw.flashSizeBytes > 0 && maxEndBytes > detectedHw.flashSizeBytes) {
      const needMb = (maxEndBytes / (1024 * 1024)).toFixed(1);
      reasons.push(
        this.t("hwMismatchFlash", {
          actual: detectedHw.flashSizeStr,
          needed: `${needMb} MB`
        })
      );
    } else if (
      detectedHw.flashSizeBytes > 0 &&
      liveInfo?.flashSize &&
      parseFlashSizeToBytes(liveInfo.flashSize) > detectedHw.flashSizeBytes
    ) {
      reasons.push(
        this.t("hwMismatchFlashCfg", {
          actual: detectedHw.flashSizeStr,
          expected: liveInfo.flashSize
        })
      );
    }

    if (reasons.length === 0) return null;
    return {
      reasons,
      summary: reasons.join(" • ")
    };
  }

  recheckForTarget(target, liveInfo = null) {
    this.activeTarget = target;
    if (!this.connected || !this.detectedHw) {
      this.hwMismatch = null;
      this.onHardwareCheck(null, null);
      return null;
    }
    this.hwMismatch = this.evaluateHardwareCompatibility(target, this.detectedHw, liveInfo);
    this.onHardwareCheck(this.detectedHw, this.hwMismatch);
    if (this.hwMismatch) {
      this.onLog(`[HW-WARN] ${this.hwMismatch.summary}`, "t-err");
    }
    this._emitVersionComparison(target, liveInfo);
    return this.hwMismatch;
  }

  _emitVersionComparison(target, liveInfo = null) {
    if (!this.connected || !this.installedVersion) return;
    const onlineVer = liveInfo?.version || target?.firmware?.version || "";
    const onlineBuild = liveInfo?.buildNumber ?? extractBuildNumberFromVersion(onlineVer);
    const installedBuild = extractBuildNumberFromVersion(this.installedVersion);
    let behind = null;
    if (
      this.installedVersion !== "cant read" &&
      Number.isFinite(onlineBuild) &&
      Number.isFinite(installedBuild)
    ) {
      behind = Math.max(0, onlineBuild - installedBuild);
    }
    this.onVersionRead({
      installedVersion: this.installedVersion,
      onlineVersion: onlineVer,
      behind
    });
  }

  /* Hard reset helper that works reliably across UART bridges, USB-JTAG/Serial & ESP32-P4 */
  async _resetChipToRuntime(loader, transport) {
    try {
      if (loader?.chip && typeof loader.chip.watchdogReset === "function" && loader.isUsbJtagSerialPort()) {
        await loader.chip.watchdogReset(loader);
        return;
      }
    } catch (_) {
      /* fallback to RTS pulse */
    }
    try {
      await transport.setDTR(false);
      await transport.setRTS(true);
      await sleep(120);
      await transport.setRTS(false);
      await transport.setDTR(false);
      await sleep(80);
    } catch (_) {
      /* ignore signal errors on ports without RTS/DTR */
    }
  }

  _createLoaderTerminal() {
    return {
      clean: () => {},
      writeLine: (str) => {
        const clean = String(str ?? "").replace(/\r/g, "").trim();
        if (!clean) return;
        // Filter noisy per-block percentage lines since our Amiga copper progress bar renders them smoothly
        if (/^Writing at 0x[0-9a-f]+\.\.\. \(\d+%\)$/i.test(clean)) return;
        const cls = /error|fail|warning/i.test(clean)
          ? "t-err"
          : /stub running|verified|detected flash size|chip is/i.test(clean)
            ? "t-ok"
            : "t-dim";
        this.onLog(`[esptool] ${clean}`, cls);
      },
      write: (str) => {
        const clean = String(str ?? "").replace(/[\r\n]+/g, "").trim();
        if (clean && clean !== "Connecting...") {
          this.onLog(`[esptool] ${clean}`, "t-dim");
        }
      }
    };
  }

  /* ========================================================================
     CONNECT: HARDWARE INSPECTION + HARDWARE CHECK + LIVE UART + /version C&C
     ======================================================================== */
  async connect(target, useCustomStub = true, liveInfo = null) {
    if (this.busy) return false;

    if (!this.isWebSerialSupported()) {
      this.onLog(this.t("adapterNoWebSerial"), "t-err");
      return false;
    }

    this.busy = true;
    try {
      this.activeTarget = target;

      let port;
      try {
        port = await navigator.serial.requestPort();
      } catch (cancelErr) {
        this.onLog(this.t("adapterPortCancelled"), "t-dim");
        return false;
      }

      this.port = port;
      this.portLabel = formatPortLabel(port);
      this.pulseDrive(220);
      this.onLog(this.t("adapterOpening", { port: this.portLabel }), "t-info");

      const transport = new Transport(port, false);
      const loader = new ESPLoader({
        transport,
        baudrate: 115200,
        romBaudrate: 115200,
        terminal: this._createLoaderTerminal()
      });

      let chipName = "";
      let chipDescription = "";
      let chipRevision = null;
      let mac = "n/a";
      let crystal = 40;
      let flashSizeStr = "unknown";
      let flashSizeBytes = 0;

      try {
        await loader.detectChip("default_reset");
        chipName = loader.chip?.CHIP_NAME || "Unknown ESP";
        if (!loader.secureDownloadMode && loader.chip) {
          chipDescription = await loader.chip.getChipDescription(loader);
          if (loader.chip.getChipRevision) {
            chipRevision = await loader.chip.getChipRevision(loader);
          }
          mac = await loader.chip.readMac(loader);
          crystal = await loader.chip.getCrystalFreq(loader);
          if (typeof loader.chip.postConnect === "function") {
            await loader.chip.postConnect(loader);
          }
        } else {
          chipDescription = chipName;
        }

        if (useCustomStub) {
          this.pulseDrive(240);
          await loader.runStub();
        }

        if (!loader.secureDownloadMode) {
          const detectedSize = await loader.detectFlashSize();
          if (detectedSize) {
            flashSizeStr = detectedSize;
            flashSizeBytes = parseFlashSizeToBytes(detectedSize);
          }
        }

        this.detectedHw = {
          chipName,
          chipDescription,
          chipRevision,
          mac: String(mac).toUpperCase(),
          crystal,
          flashSizeStr,
          flashSizeBytes,
          usbJtag: loader.isUsbJtagSerialPort(),
          stubActive: loader.IS_STUB
        };

        this.onLog(
          this.t("adapterChipDetected", {
            chip: chipDescription || chipName,
            flash: flashSizeStr,
            mac: this.detectedHw.mac
          }),
          "t-ok"
        );
      } finally {
        // Reboot chip out of bootloader back into running firmware and release ESPLoader lock
        await this._resetChipToRuntime(loader, transport);
        try {
          await transport.disconnect();
        } catch (_) {
          /* ignore if already closed */
        }
      }

      this.connected = true;

      // Check hardware requirements against project config
      this.hwMismatch = this.evaluateHardwareCompatibility(target, this.detectedHw, liveInfo);
      this.onHardwareCheck(this.detectedHw, this.hwMismatch);
      if (this.hwMismatch) {
        this.onLog(`[HW-WARN] ${this.hwMismatch.summary}`, "t-err");
      }

      // Open Live Runtime UART stream (115200 8N1) alongside Workbench CLI logs
      const uartOpened = await this._startLiveUartRuntime();
      if (uartOpened) {
        // Probe installed firmware version via boot output or "/version" UART C&C command
        await this.probeInstalledVersion(target, liveInfo);
      } else {
        this.installedVersion = "cant read";
        this._emitVersionComparison(target, liveInfo);
      }

      return true;
    } catch (err) {
      this.onLog(`[SERIAL-ERR] ${err.message || err}`, "t-err");
      await this._safeClosePort();
      this.connected = false;
      this.detectedHw = null;
      this.hwMismatch = null;
      this.onHardwareCheck(null, null);
      this.onVersionRead(null);
      return false;
    } finally {
      this.busy = false;
    }
  }

  /* ========================================================================
     NON-INTRUSIVE LIVE RUNTIME UART LOOP & "/version" C&C PROBE
     ======================================================================== */
  async _startLiveUartRuntime(baud = RUNTIME_UART_BAUD) {
    if (!this.port) return false;
    await this._stopLiveUartRuntime();

    // Retry briefly in case native USB-CDC/JTAG took a few ms after reset
    let opened = false;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await this.port.open({ baudRate: baud });
        opened = true;
        break;
      } catch (err) {
        if (String(err?.message || "").includes("already open")) {
          opened = true;
          break;
        }
        await sleep(140);
      }
    }
    if (!opened || !this.port.readable) return false;

    this.uartActive = true;
    this.uartLineBuffer = "";
    const decoder = new TextDecoder("utf-8", { fatal: false });

    this.uartLoopPromise = (async () => {
      while (this.uartActive && this.port?.readable) {
        let reader;
        try {
          reader = this.port.readable.getReader();
          this.uartReader = reader;
          while (this.uartActive) {
            const { value, done } = await reader.read();
            if (done || !value) break;
            this.pulseDrive(45);
            const chunk = decoder.decode(value, { stream: true });
            this._processIncomingUartText(chunk);
          }
        } catch (_) {
          break;
        } finally {
          try {
            reader?.releaseLock();
          } catch (_) {
            /* ignore */
          }
          if (this.uartReader === reader) {
            this.uartReader = null;
          }
        }
      }
    })();

    return true;
  }

  _processIncomingUartText(chunk) {
    this.uartLineBuffer += chunk;
    const parts = this.uartLineBuffer.split(/\r?\n/);
    this.uartLineBuffer = parts.pop() || "";

    for (const rawLine of parts) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;

      // Print live UART data into AmigaShell alongside normal UI output
      this.onLog(`[UART] ${trimmed}`, "t-uart");

      // Check if any /version waiter is listening
      const maybeVer = extractVersionFromUartLine(trimmed);
      if (maybeVer) {
        this.installedVersion = maybeVer;
        if (this.versionWaiters.length > 0) {
          const waiters = this.versionWaiters.splice(0);
          waiters.forEach((resolve) => resolve(maybeVer));
        }
      }

      // Optional live telemetry parsing for DiagScope (pitch/roll/GPIO)
      const pitchM = trimmed.match(/pitch\s*[=:]\s*([+-]?\d+(?:\.\d+)?)/i);
      const rollM = trimmed.match(/roll\s*[=:]\s*([+-]?\d+(?:\.\d+)?)/i);
      const gpioM = trimmed.match(/\b(GPIO\s*\d+)\b/i);
      if (pitchM || rollM || gpioM) {
        this.onTelemetry({
          pitch: pitchM ? parseFloat(pitchM[1]) : 0,
          roll: rollM ? parseFloat(rollM[1]) : 0,
          activePin: gpioM ? gpioM[1].toUpperCase().replace(/\s+/, " ") : null,
          target: this.activeTarget
        });
      }
    }
  }

  async sendUartCommand(cmdText) {
    if (!this.connected || !this.uartActive || !this.port?.writable) {
      return false;
    }
    try {
      const writer = this.port.writable.getWriter();
      const payload = new TextEncoder().encode(`${cmdText}\r\n`);
      await writer.write(payload);
      writer.releaseLock();
      this.pulseDrive(70);
      return true;
    } catch (_) {
      return false;
    }
  }

  async probeInstalledVersion(target = this.activeTarget, liveInfo = null, timeoutMs = 1050) {
    if (!this.connected || !this.uartActive) {
      this.installedVersion = "cant read";
      this._emitVersionComparison(target, liveInfo);
      return "cant read";
    }

    // Brief settle window after reboot in case boot banner already printed a version
    this.installedVersion = null;
    await sleep(240);
    if (this.installedVersion) {
      this._emitVersionComparison(target, liveInfo);
      this._logVersionReadResult(target, liveInfo);
      return this.installedVersion;
    }

    const waitPromise = new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.versionWaiters.indexOf(onFound);
        if (idx >= 0) this.versionWaiters.splice(idx, 1);
        resolve(null);
      }, timeoutMs);
      function onFound(ver) {
        clearTimeout(timer);
        resolve(ver);
      }
      this.versionWaiters.push(onFound);
    });

    await this.sendUartCommand("/version");
    const detected = await waitPromise;

    // Also inspect any partial trailing line without newline
    if (!detected && this.uartLineBuffer.trim()) {
      const tailVer = extractVersionFromUartLine(this.uartLineBuffer.trim());
      if (tailVer) {
        this.onLog(`[UART] ${this.uartLineBuffer.trim()}`, "t-uart");
        this.uartLineBuffer = "";
        this.installedVersion = tailVer;
      }
    }

    if (!this.installedVersion) {
      this.installedVersion = detected || "cant read";
    }

    this._emitVersionComparison(target, liveInfo);
    this._logVersionReadResult(target, liveInfo);
    return this.installedVersion;
  }

  _logVersionReadResult(target, liveInfo = null) {
    const onlineVer = liveInfo?.version || target?.firmware?.version || "n/a";
    if (!this.installedVersion || this.installedVersion === "cant read") {
      this.onLog(
        this.t("adapterVersionCantRead", { online: onlineVer }),
        "t-dim"
      );
      return;
    }
    const onlineBuild = liveInfo?.buildNumber ?? extractBuildNumberFromVersion(onlineVer);
    const devBuild = extractBuildNumberFromVersion(this.installedVersion);
    if (Number.isFinite(onlineBuild) && Number.isFinite(devBuild)) {
      const diff = onlineBuild - devBuild;
      if (diff > 0) {
        this.onLog(
          this.t("adapterVersionBehind", {
            installed: this.installedVersion,
            online: onlineVer,
            behind: diff
          }),
          "t-accent"
        );
      } else {
        this.onLog(
          this.t("adapterVersionUpToDate", {
            installed: this.installedVersion,
            online: onlineVer
          }),
          "t-ok"
        );
      }
    } else {
      this.onLog(
        this.t("adapterVersionReadSimple", {
          installed: this.installedVersion,
          online: onlineVer
        }),
        "t-info"
      );
    }
  }

  async _stopLiveUartRuntime() {
    this.uartActive = false;
    if (this.uartReader) {
      try {
        await this.uartReader.cancel();
      } catch (_) {
        /* ignore */
      }
      this.uartReader = null;
    }
    if (this.uartLoopPromise) {
      try {
        await this.uartLoopPromise;
      } catch (_) {
        /* ignore */
      }
      this.uartLoopPromise = null;
    }
    await this._safeClosePort();
  }

  async _safeClosePort() {
    if (!this.port) return;
    try {
      await this.port.close();
    } catch (_) {
      /* already closed */
    }
  }

  async disconnect() {
    this.stopTelemetryStream();
    await this._stopLiveUartRuntime();
    if (this.connected) {
      this.pulseDrive(110);
      this.onLog(this.t("adapterClosing", { port: this.portLabel || "USB" }), "t-dim");
    }
    this.port = null;
    this.portLabel = "";
    this.connected = false;
    this.detectedHw = null;
    this.hwMismatch = null;
    this.installedVersion = null;
    this.onHardwareCheck(null, null);
    this.onVersionRead(null);
  }

  /* ========================================================================
     VERIFY CHIP-ID & PARTITIONS
     ======================================================================== */
  async verifyChipAndPartitions(target, liveInfo = null) {
    if (this.busy) return;
    if (!this.connected || !this.port) {
      const ok = await this.connect(target, true, liveInfo);
      if (!ok) return;
    }

    const hw = this.detectedHw;
    if (!hw) return;

    this.pulseDrive(220);
    this.onLog(this.t("adapterVerifyRead"), "t-info");
    this.onLog(`  ├─ Detected SoC : ${hw.chipDescription} (Target: ${target.chipId})`, hw.chipName === target.chipId ? "t-ok" : "t-err");
    this.onLog(`  ├─ SPI Flash    : ${hw.flashSizeStr} • MAC ${hw.mac} • XTAL ${hw.crystal} MHz`, "t-info");
    this.onLog(`  ├─ Stub Engine  : esptool-js v${ESPTOOL_JS_VERSION} (${hw.usbJtag ? "Native USB-JTAG/Serial" : "UART Bridge"})`, "t-ok");
    this.onLog(`  └─ Device FW    : ${this.installedVersion || "cant read"}`, this.installedVersion && this.installedVersion !== "cant read" ? "t-ok" : "t-dim");

    this.recheckForTarget(target, liveInfo);
  }

  /* ========================================================================
     FLASH FIRMWARE (ONLINE CDN DOWNLOAD + /std-bin-files FALLBACK + STUB)
     ======================================================================== */
  async flashFirmware({ target, firmware, liveInfo = null, keepProfiles = true, useCustomStub = true, onProgress }) {
    if (this.busy) return false;
    this.stopTelemetryStream();

    if (!this.isWebSerialSupported()) {
      this.onLog(this.t("adapterNoWebSerial"), "t-err");
      return false;
    }

    if (!this.connected || !this.port) {
      const ok = await this.connect(target, useCustomStub, liveInfo);
      if (!ok) return false;
    }

    // Re-verify hardware compatibility before erasing/flashing
    const mismatch = this.evaluateHardwareCompatibility(target, this.detectedHw, liveInfo);
    if (mismatch) {
      const proceed = window.confirm(
        `${this.t("hwConfirmFlashTitle")}\n\n${mismatch.reasons.join("\n")}\n\n${this.t("hwConfirmFlashAsk")}`
      );
      if (!proceed) {
        this.onLog(this.t("hwFlashAborted"), "t-err");
        return false;
      }
    }

    this.busy = true;
    const baud = useCustomStub ? (Number(target.defaultBaud) || 921600) : 115200;

    try {
      this.onLog("──────────────────────────────────────────────", "t-dim");
      this.onLog(
        this.t("adapterFlashStart", { name: target.name, version: firmware.version, baud }),
        "t-accent"
      );

      // 1. Download all required partition binaries from GitHub CDN (or /std-bin-files fallback) BEFORE touching flash!
      const rawParts = (liveInfo?.partitions?.length ? liveInfo.partitions : firmware.partitions) || [];
      const effectiveParts = rawParts.map((p) => ({ ...p }));

      // If clean install (!keepProfiles) and platform-info.json defines a storageOffset not listed in partitions, include storage.bin (with /std-bin-files fallback)
      if (
        !keepProfiles &&
        liveInfo?.storageOffset &&
        liveInfo.storageOffset !== "n/a" &&
        !effectiveParts.some((p) => /storage|littlefs|spiffs/i.test(p.name))
      ) {
        effectiveParts.push({
          name: "storage.bin",
          offset: liveInfo.storageOffset,
          sizeKB: 64
        });
      }

      if (effectiveParts.length === 0) {
        throw new Error("No flash partitions configured for this project.");
      }

      onProgress(2, this.t("adapterDownloadingStage"));
      const fileArray = [];
      const chipForStd = this.detectedHw?.chipName || target.chipId;

      for (let i = 0; i < effectiveParts.length; i++) {
        const part = effectiveParts[i];
        const addr = parseInt(String(part.offset), 16);
        if (!Number.isFinite(addr)) {
          throw new Error(`Invalid flash offset "${part.offset}" for ${part.name}`);
        }
        this.pulseDrive(140);
        const dl = await resolvePartitionBinary({
          target,
          part,
          chipIdForStd: chipForStd,
          onLog: this.onLog,
          t: this.t
        });
        const kb = Math.max(1, Math.round(dl.bytes.byteLength / 1024));
        this.onLog(
          `[CDN-OK] ${part.name} @ ${part.offset} (${kb} KB • ${dl.source})`,
          dl.isStdFallback ? "t-accent" : "t-info"
        );
        fileArray.push({
          name: part.name,
          offsetStr: part.offset,
          address: addr,
          data: dl.bytes
        });
        onProgress(Math.min(12, 2 + Math.round(((i + 1) / effectiveParts.length) * 10)), `${part.name} geladen...`);
      }

      // 2. Release Live UART reader and enter ESPLoader Bootloader + Bundled Stub
      await this._stopLiveUartRuntime();
      await sleep(80);

      const transport = new Transport(this.port, false);
      const loader = new ESPLoader({
        transport,
        baudrate: baud,
        romBaudrate: 115200,
        terminal: this._createLoaderTerminal()
      });

      try {
        onProgress(14, "Syncing ESP Bootloader & Stub...");
        await loader.detectChip("default_reset");
        if (!loader.secureDownloadMode && loader.chip && typeof loader.chip.postConnect === "function") {
          await loader.chip.postConnect(loader);
        }

        if (useCustomStub) {
          this.onLog(this.t("adapterStubUpload", { baud }), "t-accent");
          await loader.runStub();
          if (baud !== 115200) {
            await loader.changeBaud();
          }
          this.onLog(this.t("adapterStubOk"), "t-ok");
        }

        if (keepProfiles) {
          this.onLog(this.t("adapterPreserve"), "t-info");
        } else {
          this.onLog(this.t("adapterErase"), "t-err");
          onProgress(16, this.t("adapterErasingStage"));
        }

        const totalAllBytes = fileArray.reduce((sum, f) => sum + f.data.byteLength, 0) || 1;
        const completedBeforeFile = [];
        let acc = 0;
        for (const f of fileArray) {
          completedBeforeFile.push(acc);
          acc += f.data.byteLength;
        }

        await loader.writeFlash({
          fileArray: fileArray.map((f) => ({ data: f.data, address: f.address })),
          flashSize: "keep",
          flashMode: "keep",
          flashFreq: "keep",
          eraseAll: !keepProfiles,
          compress: true,
          calculateMD5Hash: (imageBytes) => computeMd5Hex(imageBytes),
          reportProgress: (fileIndex, writtenCompressed, totalCompressed) => {
            this.pulseDrive(90);
            const cur = fileArray[fileIndex];
            const fileFrac = totalCompressed > 0 ? Math.min(1, writtenCompressed / totalCompressed) : 1;
            const globalBytes = completedBeforeFile[fileIndex] + fileFrac * cur.data.byteLength;
            const pct = Math.min(99, 18 + Math.round((globalBytes / totalAllBytes) * 81));
            const filePct = Math.round(fileFrac * 100);
            onProgress(
              pct,
              this.t("adapterFlashingStage", {
                part: cur.name,
                offset: cur.offsetStr,
                pct: filePct
              })
            );
          }
        });

        onProgress(100, this.t("adapterFlashDone"));
        this.onLog(this.t("adapterBootReset", { chip: this.detectedHw?.chipName || target.shortChip }), "t-accent");
        await this._resetChipToRuntime(loader, transport);
      } finally {
        try {
          await transport.disconnect();
        } catch (_) {
          /* ignore */
        }
      }

      this.onLog(this.t("adapterFlashOk", { version: firmware.version }), "t-ok");

      // 3. Re-attach Live Runtime UART stream & re-probe /version!
      await sleep(180);
      const reopened = await this._startLiveUartRuntime();
      if (reopened) {
        await this.probeInstalledVersion(target, liveInfo);
      }

      return true;
    } catch (err) {
      this.onLog(`[FLASH-ERR] ${err.message || err}`, "t-err");
      // Try restoring runtime UART monitoring if port is still attached
      try {
        if (this.port && this.connected) {
          await this._startLiveUartRuntime();
        }
      } catch (_) {
        /* ignore */
      }
      return false;
    } finally {
      this.onDriveActivity(false);
      this.busy = false;
    }
  }

  /* ========================================================================
     UNIVERSAL FLASHER: LOCAL BINARY FILES + OPTIONAL STD FALLBACK + ERASE
     ======================================================================== */
  async flashLocalBinaries({
    target,
    localFiles,
    baud = 921600,
    useCustomStub = true,
    eraseAll = false,
    useStdPartTableFallback = true,
    onProgress
  }) {
    if (this.busy) return false;
    this.stopTelemetryStream();

    if (!this.isWebSerialSupported()) {
      this.onLog(this.t("adapterNoWebSerial"), "t-err");
      return false;
    }

    if (!this.connected || !this.port) {
      const ok = await this.connect(target, useCustomStub, null);
      if (!ok) return false;
    }

    const activeBaud = useCustomStub ? (Number(baud) || 921600) : 115200;
    const chipName = String(this.detectedHw?.chipName || "ESP32-S3").toUpperCase();
    const isEsp8266 = chipName.includes("8266");

    this.busy = true;
    try {
      const fileArray = [];
      for (const entry of (localFiles || [])) {
        if (!entry || !entry.bytes || entry.bytes.byteLength === 0) continue;
        const addr = parseInt(String(entry.offset || "0x10000"), 16);
        if (!Number.isFinite(addr) || addr < 0) {
          throw new Error(`Invalid flash offset "${entry.offset}" for ${entry.name}`);
        }
        fileArray.push({
          name: entry.name,
          offsetStr: `0x${addr.toString(16).toUpperCase()}`,
          address: addr,
          data: entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes)
        });
      }

      // Optional standard partition table fallback when user did not supply a partition-table.bin (non-ESP8266)
      const hasPartTable = fileArray.some((f) => /part/i.test(f.name) || f.address === 0x8000);
      if (!hasPartTable && useStdPartTableFallback && !isEsp8266 && fileArray.length > 0) {
        const stdSlug = chipIdToStdFolder(chipName);
        const stdPath = `std-bin-files/${stdSlug}/partition-table.bin`;
        const stdBytes = await fetchBinaryUrl(stdPath);
        if (stdBytes) {
          this.onLog(`[UNIV] Using integrated standard partition table /${stdPath} @ 0x8000 (${Math.round(stdBytes.byteLength / 1024)} KB).`, "t-accent");
          fileArray.push({
            name: `partition-table.bin (std:${stdSlug})`,
            offsetStr: "0x8000",
            address: 0x8000,
            data: stdBytes
          });
        }
      }

      if (fileArray.length === 0 && !eraseAll) {
        throw new Error("Please select at least one .bin file (e.g. firmware.bin) or enable Erase Flash.");
      }

      fileArray.sort((a, b) => a.address - b.address);

      this.onLog("──────────────────────────────────────────────", "t-dim");
      this.onLog(
        `[UNIV-FLASH] Target: ${chipName} • Baud: ${activeBaud} • Stub: ${useCustomStub ? "ON" : "OFF"} • EraseAll: ${eraseAll ? "YES" : "NO"}`,
        "t-accent"
      );
      fileArray.forEach((f) => {
        this.onLog(`  ├─ ${f.name} @ ${f.offsetStr} (${Math.max(1, Math.round(f.data.byteLength / 1024))} KB)`, "t-info");
      });

      await this._stopLiveUartRuntime();
      await sleep(80);

      const transport = new Transport(this.port, false);
      const loader = new ESPLoader({
        transport,
        baudrate: activeBaud,
        romBaudrate: 115200,
        terminal: this._createLoaderTerminal()
      });

      try {
        onProgress(5, "Syncing ESP Bootloader...");
        await loader.detectChip("default_reset");
        if (!loader.secureDownloadMode && loader.chip && typeof loader.chip.postConnect === "function") {
          await loader.chip.postConnect(loader);
        }

        if (useCustomStub) {
          this.onLog(this.t("adapterStubUpload", { baud: activeBaud }), "t-accent");
          await loader.runStub();
          if (activeBaud !== 115200) {
            await loader.changeBaud();
          }
          this.onLog(this.t("adapterStubOk"), "t-ok");
        }

        if (fileArray.length === 0 && eraseAll) {
          onProgress(35, "Erasing full chip flash...");
          this.onLog("[UNIV-ERASE] Performing full chip flash erase...", "t-err");
          await loader.eraseFlash();
          onProgress(100, "Full flash erase complete.");
          this.onLog("[UNIV-ERASE] Full chip flash erased successfully.", "t-ok");
          await this._resetChipToRuntime(loader, transport);
          return true;
        }

        if (eraseAll) {
          this.onLog("[UNIV-ERASE] Full chip erase enabled before writing...", "t-err");
          onProgress(12, this.t("adapterErasingStage"));
        }

        const totalAllBytes = fileArray.reduce((sum, f) => sum + f.data.byteLength, 0) || 1;
        const completedBeforeFile = [];
        let acc = 0;
        for (const f of fileArray) {
          completedBeforeFile.push(acc);
          acc += f.data.byteLength;
        }

        await loader.writeFlash({
          fileArray: fileArray.map((f) => ({ data: f.data, address: f.address })),
          flashSize: "keep",
          flashMode: "keep",
          flashFreq: "keep",
          eraseAll: Boolean(eraseAll),
          compress: useCustomStub,
          calculateMD5Hash: useCustomStub ? (imageBytes) => computeMd5Hex(imageBytes) : undefined,
          reportProgress: (fileIndex, written, total) => {
            this.pulseDrive(90);
            const cur = fileArray[fileIndex];
            const fileFrac = total > 0 ? Math.min(1, written / total) : 1;
            const globalBytes = completedBeforeFile[fileIndex] + fileFrac * cur.data.byteLength;
            const pct = Math.min(99, 15 + Math.round((globalBytes / totalAllBytes) * 84));
            const filePct = Math.round(fileFrac * 100);
            onProgress(
              pct,
              this.t("adapterFlashingStage", {
                part: cur.name,
                offset: cur.offsetStr,
                pct: filePct
              })
            );
          }
        });

        onProgress(100, this.t("adapterFlashDone"));
        this.onLog(this.t("adapterBootReset", { chip: chipName }), "t-accent");
        await this._resetChipToRuntime(loader, transport);
      } finally {
        try {
          await transport.disconnect();
        } catch (_) {
          /* ignore */
        }
      }

      this.onLog("[UNIV-FLASH] Local binary flash finished successfully!", "t-ok");

      await sleep(180);
      const reopened = await this._startLiveUartRuntime();
      if (reopened) {
        await this.probeInstalledVersion(target, null);
      }
      return true;
    } catch (err) {
      this.onLog(`[UNIV-FLASH-ERR] ${err.message || err}`, "t-err");
      try {
        if (this.port && this.connected) {
          await this._startLiveUartRuntime();
        }
      } catch (_) {
        /* ignore */
      }
      return false;
    } finally {
      this.onDriveActivity(false);
      this.busy = false;
    }
  }

  async eraseFlashOnly({ target, useCustomStub = true, baud = 921600, onProgress }) {
    return this.flashLocalBinaries({
      target,
      localFiles: [],
      baud,
      useCustomStub,
      eraseAll: true,
      useStdPartTableFallback: false,
      onProgress
    });
  }

  /* ========================================================================
     DIAGSCOPE DEMO OSCILLATOR (FOR VISUAL PREVIEW WHEN NO TELEMETRY STREAM)
     ======================================================================== */
  startTelemetryStream(target) {
    if (this.telemetryTimer) return;
    this.onLog(this.t("adapterDiagStart"), "t-ok");

    const pins = ["GPIO 32", "GPIO 50", "GPIO 34", "GPIO 51", "GPIO 35", "GPIO 49"];
    let tick = 0;

    this.telemetryTimer = setInterval(() => {
      tick++;
      const pitch = Math.sin(tick * 0.19) * 9.4 + (Math.random() - 0.5) * 1.2;
      const roll = Math.cos(tick * 0.14) * 7.8 + (Math.random() - 0.5) * 1.2;
      const randomPin = tick % 9 === 0 ? pins[Math.floor(Math.random() * pins.length)] : null;

      if (tick % 6 === 0) {
        this.pulseDrive(55);
      }

      this.onTelemetry({
        pitch,
        roll,
        activePin: randomPin,
        target
      });
    }, 260);
  }

  stopTelemetryStream() {
    if (this.telemetryTimer) {
      clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
      this.onLog(this.t("adapterDiagStop"), "t-dim");
    }
  }
}

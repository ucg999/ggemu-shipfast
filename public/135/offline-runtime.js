(function installOfflineRuntime() {
  "use strict";

  const runtimeDiagnostics = document.documentElement.dataset;
  runtimeDiagnostics.pgRuntime = "starting";
  const config = globalThis.__PG_OFFLINE_CONFIG__;
  const engineModule = globalThis.__PG_OFFLINE_ENGINE_MODULE__;
  const engineCore = globalThis.__PG_ENGINE_CORE__;
  if (!config) throw new Error("Offline capture config is missing");
  if (!engineCore?.createWallet) throw new Error("Offline engine core is missing");
  if (engineModule?.id !== config.engine) throw new Error("Offline engine does not match config");
  runtimeDiagnostics.pgRuntime = "active";
  const runtimeBaseUrl = new URL("./", document.currentScript?.src || location.href);
  const runtimeBasePath = runtimeBaseUrl.pathname;
  const sourceBasePath = config.sourceBasePath || "/";
  const testOutcomeStorageKey = `pg-test-outcome:${config.gameKey}`;

  function applyLaunchDefaults() {
    const defaults = new URLSearchParams(config.launchSearch || "");
    const current = new URL(location.href);
    let changed = false;
    for (const name of new Set(defaults.keys())) {
      if (current.searchParams.has(name)) continue;
      for (const value of defaults.getAll(name)) current.searchParams.append(name, value);
      changed = true;
    }
    if (!current.hash && config.launchHash) {
      current.hash = config.launchHash;
      changed = true;
    }
    if (changed) history.replaceState(history.state, "", `${current.pathname}${current.search}${current.hash}`);
  }

  applyLaunchDefaults();
  // This isolated game must not register a worker for the parent website.
  if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.resolve({active:null,installing:null,waiting:null,addEventListener(){},unregister:async()=>true});

  function preserveWebglDrawingBuffer() {
    const prototype = globalThis.HTMLCanvasElement?.prototype;
    const nativeGetContext = prototype?.getContext;
    if (!nativeGetContext || nativeGetContext.__pgPreserveDrawingBuffer) return;
    function getContext(type, attributes) {
      if (/^webgl2?$/iu.test(String(type))) {
        return nativeGetContext.call(this, type, { ...(attributes || {}), preserveDrawingBuffer: true });
      }
      return nativeGetContext.call(this, type, attributes);
    }
    Object.defineProperty(getContext, "__pgPreserveDrawingBuffer", { value: true });
    prototype.getContext = getContext;
  }

  preserveWebglDrawingBuffer();

  globalThis.dataLayer = globalThis.dataLayer || [];
  globalThis.gtag = globalThis.gtag || function gtag() {
    globalThis.dataLayer.push(arguments);
  };

  const capturedHosts = new Set(config.hosts);
  const wallet = engineCore.createWallet(config.initialBalance);
  const gameEngine = engineModule.createOfflineGameEngine({
    initialBalance: config.initialBalance,
    ...(config.engineOptions || {}),
    wallet,
  });
  const originalFetch = globalThis.fetch.bind(globalThis);
  let selectedTestOutcome = "random";
  let appliedTestOutcome = null;
  let sdkPromise = null;
  let sdkUnavailable = false;
  let walletSyncPromise = null;
  let walletInitialized = false;
  let externalMaximum = Infinity;
  let walletStatus = "local";
  let walletError = null;
  let registeredMediaCanvas = null;
  let mediaObserver = null;
  let mediaWatchPending = false;
  let mediaError = null;
  let mediaAudioContext = null;
  let mediaAudioDestination = null;
  let registeredMediaAudioSdk = null;
  let mediaAudioNativeConnect = null;
  let mediaAudioNativeDisconnect = null;
  let mediaAudioSourceCount = 0;
  const mediaAudioRoutes = new WeakMap();
  const mediaElementSources = new WeakMap();
  let livePromise = null;
  let liveStatus = "idle";
  let liveError = null;
  const expectsGgemu = (
    globalThis.parent !== globalThis
    && new URL(location.href).searchParams.get("__pg_test") !== "1"
  );

  function localUrl(rawValue) {
    if (rawValue == null) return rawValue;
    let url;
    try {
      url = new URL(String(rawValue), location.href);
    } catch {
      return rawValue;
    }
    if (url.protocol === "blob:" || url.protocol === "data:") return rawValue;
    if (/googletagmanager\.com$/iu.test(url.hostname)) return "data:text/javascript,void%200";
    const captured = capturedHosts.has(url.host);
    const local = url.origin === location.origin;
    if (!captured && !local) return rawValue;
    if (local && url.pathname.startsWith(runtimeBasePath)) {
      url.pathname = runtimeBasePath + url.pathname.slice(runtimeBasePath.length).split(runtimeBasePath.slice(1)).join('');
      return url.href;
    }
    const pathname = url.pathname.startsWith(runtimeBasePath)
      ? url.pathname.slice(runtimeBasePath.length)
      : captured && sourceBasePath !== "/" && url.pathname.startsWith(sourceBasePath)
      ? url.pathname.slice(sourceBasePath.length)
      : url.pathname.replace(/^\//u, "");
    return new URL(`${pathname}${url.search}${url.hash}`, runtimeBaseUrl).href;
  }

  function localAssetUrl(relativePath) {
    return new URL(String(relativePath).replace(/^\//u, ""), runtimeBaseUrl).href;
  }

  function mappedTarget(url) {
    const prefix = "/__pg/";
    const pathname = url.origin === location.origin && url.pathname.startsWith(runtimeBasePath)
      ? `/${url.pathname.slice(runtimeBasePath.length)}`
      : url.pathname;
    if (!pathname.startsWith(prefix)) {
      return { host: capturedHosts.has(url.host) ? url.host : null, pathname };
    }
    const rest = pathname.slice(prefix.length);
    const slash = rest.indexOf("/");
    if (slash < 0) return { host: decodeURIComponent(rest), pathname: "/" };
    return {
      host: decodeURIComponent(rest.slice(0, slash)),
      pathname: rest.slice(slash),
    };
  }

  function matchingRoute(method, rawUrl) {
    const url = new URL(String(rawUrl), location.href);
    const target = mappedTarget(url);
    const candidates = config.routes.filter((route) => (
      route.method === String(method).toUpperCase()
      && route.pathname === target.pathname
      && (!target.host || route.host === target.host)
    ));
    const exact = candidates.filter((route) => route.search === url.search);
    return (exact.length ? exact : candidates).sort((left, right) => left.id - right.id)[0] || null;
  }

  function responseHeaders(route) {
    const headers = new Headers(route.headers || {});
    for (const name of ["content-encoding", "content-length", "transfer-encoding", "connection"]) {
      headers.delete(name);
    }
    headers.set("x-pg-offline", "1");
    return headers;
  }

  function createRandom(seed) {
    let first = BigInt(seed);
    let second = first + 1n;
    return function next(maximum) {
      let value = first;
      const previous = second;
      first = previous;
      value ^= value << 23n;
      value ^= value >> 17n;
      value ^= previous;
      value ^= previous >> 26n;
      second = value;
      return Number((previous + value) % BigInt(maximum));
    };
  }

  function deshuffle(bytes, seed) {
    const next = createRandom(seed);
    const targets = new Uint32Array(bytes.length - 1);
    for (let index = bytes.length - 1; index > 0; index -= 1) {
      targets[index - 1] = next(index + 1);
    }
    for (let index = 1; index < bytes.length; index += 1) {
      const target = targets[index - 1];
      [bytes[index], bytes[target]] = [bytes[target], bytes[index]];
    }
  }

  function decryptPayload(encrypted, offset) {
    if (encrypted.length <= offset) return null;
    const key = encrypted[offset];
    const plain = new Uint8Array(encrypted.length - 1);
    plain.set(encrypted.subarray(0, offset));
    plain.set(encrypted.subarray(offset + 1), offset);
    deshuffle(plain, key + offset);
    return plain;
  }

  function encryptPayload(plainInput, key, offset) {
    const bytes = new Uint8Array(plainInput);
    const next = createRandom(key + offset);
    const targets = new Uint32Array(bytes.length - 1);
    for (let index = bytes.length - 1; index > 0; index -= 1) {
      targets[index - 1] = next(index + 1);
    }
    for (let index = bytes.length - 1; index > 0; index -= 1) {
      const target = targets[index - 1];
      [bytes[index], bytes[target]] = [bytes[target], bytes[index]];
    }
    const encrypted = new Uint8Array(bytes.length + 1);
    encrypted.set(bytes.subarray(0, offset), 0);
    encrypted[offset] = key;
    encrypted.set(bytes.subarray(offset), offset + 1);
    return encrypted;
  }

  function responseBytes(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (typeof value === "string") return new TextEncoder().encode(value);
    return new TextEncoder().encode(JSON.stringify(value));
  }

  function sdkUrl() {
    if (globalThis.GGEMU || globalThis.parent === globalThis) return null;
    if (new URL(location.href).searchParams.get("__pg_test") === "1") return null;
    try {
      const parent = new URL(document.referrer);
      if (/^(?:localhost|127\.0\.0\.1)$/u.test(parent.hostname)) {
        return `http://localhost:3000/api/ggemu-sdk.js`;
      }
    } catch {
      // Use the production SDK when the parent URL is not readable.
    }
    return config.ggemuSdkUrl || "https://ggemu.com/api/ggemu-sdk.js";
  }

  function ensureGgemu() { return Promise.resolve(parent.mahjongWaysWallet.sdk); }

  function initializeGgemu(sdk) {
    if (!globalThis.__PG_GGEMU_INITIALIZED__ && typeof sdk.init === "function") {
      sdk.init({ debug: false, parentOrigin: "*" });
      sdk.on?.("ggemu:bag-updated", (state) => applyBagState(state?.bag));
      sdk.on?.("ggemu:host-linked", () => startGgemuLive(sdk));
      sdk.on?.("ggemu:live-started", () => {
        liveStatus = "active";
        liveError = null;
      });
      sdk.on?.("ggemu:live-stopped", () => { liveStatus = "stopped"; });
      const hasCanvas = registerMediaCanvas(sdk);
      const hasAudio = registerMediaAudio(sdk);
      sdk.setReady?.({
        game: config.gameKey,
        wallet: "gcoin",
        media: hasCanvas ? (hasAudio ? "canvas+audio" : "canvas") : "pending",
      });
      watchMediaCanvas(sdk);
      if (hasCanvas && sdk.getState?.().config?.streamName) startGgemuLive(sdk);
      globalThis.__PG_GGEMU_INITIALIZED__ = true;
    }
    walletStatus = "ggemu";
    walletError = null;
    runtimeDiagnostics.pgSdk = "ready";
    return sdk;
  }

  function registerMediaCanvas(sdk) {
    const canvas = document.querySelector("#GameCanvas, canvas");
    if (
      !canvas
      || canvas === registeredMediaCanvas
      || typeof canvas.captureStream !== "function"
      || typeof sdk.registerCanvas !== "function"
    ) {
      return Boolean(registeredMediaCanvas);
    }
    try {
      sdk.registerCanvas(canvas);
      registeredMediaCanvas = canvas;
      mediaError = null;
      return true;
    } catch (error) {
      mediaError = error;
      return false;
    }
  }

  function registerMediaAudio(sdk) {
    if (!prepareMediaAudio() || typeof sdk.registerAudioStream !== "function") return false;
    if (registeredMediaAudioSdk === sdk) return true;
    try {
      sdk.registerAudioStream(mediaAudioDestination.stream);
      registeredMediaAudioSdk = sdk;
      mediaError = null;
      return true;
    } catch (error) {
      mediaError = error;
      return false;
    }
  }

  function resumeMediaAudio() {
    if (mediaAudioContext?.state !== "suspended") return;
    mediaAudioContext.resume().catch(() => {});
  }

  function installMediaAudioResume() {
    const events = ["pointerdown", "touchend", "keydown"];
    const resume = () => {
      resumeMediaAudio();
      if (mediaAudioContext?.state !== "running") return;
      for (const event of events) document.removeEventListener(event, resume, true);
    };
    for (const event of events) document.addEventListener(event, resume, true);
  }

  function routeGameAudio(source, destination, outputIndex) {
    const context = source?.context;
    if (!context || context === mediaAudioContext || destination !== context.destination) return;
    try {
      let route = mediaAudioRoutes.get(context);
      if (!route) {
        const capture = context.createMediaStreamDestination();
        const bridge = mediaAudioContext.createMediaStreamSource(capture.stream);
        mediaAudioNativeConnect.call(bridge, mediaAudioDestination);
        route = { capture, bridge };
        mediaAudioRoutes.set(context, route);
        mediaAudioSourceCount += 1;
      }
      mediaAudioNativeConnect.call(source, route.capture, Number.isInteger(outputIndex) ? outputIndex : 0, 0);
      mediaError = null;
      resumeMediaAudio();
    } catch (error) {
      mediaError = error;
    }
  }

  function unrouteGameAudio(source, destination, outputIndex) {
    const context = source?.context;
    const route = context && mediaAudioRoutes.get(context);
    if (!route || destination !== context.destination) return;
    try {
      if (Number.isInteger(outputIndex)) {
        mediaAudioNativeDisconnect.call(source, route.capture, outputIndex, 0);
      } else {
        mediaAudioNativeDisconnect.call(source, route.capture);
      }
    } catch (error) {
      mediaError = error;
    }
  }

  function installWebAudioCapture() {
    const prototype = globalThis.AudioNode?.prototype;
    const currentConnect = prototype?.connect;
    const currentDisconnect = prototype?.disconnect;
    if (!currentConnect || !currentDisconnect) return;
    if (currentConnect.__pgAudioCapture) {
      mediaAudioNativeConnect = currentConnect.__pgNativeConnect;
      mediaAudioNativeDisconnect = currentDisconnect.__pgNativeDisconnect || currentDisconnect;
      return;
    }
    mediaAudioNativeConnect = currentConnect;
    mediaAudioNativeDisconnect = currentDisconnect;
    function connect(destination, ...args) {
      const result = currentConnect.call(this, destination, ...args);
      routeGameAudio(this, destination, args[0]);
      return result;
    }
    function disconnect(...args) {
      const result = currentDisconnect.call(this, ...args);
      unrouteGameAudio(this, args[0], args[1]);
      return result;
    }
    Object.defineProperties(connect, {
      __pgAudioCapture: { value: true },
      __pgNativeConnect: { value: currentConnect },
    });
    Object.defineProperties(disconnect, {
      __pgAudioCapture: { value: true },
      __pgNativeDisconnect: { value: currentDisconnect },
    });
    prototype.connect = connect;
    prototype.disconnect = disconnect;
  }

  function captureMediaElement(element) {
    if (!mediaAudioContext || mediaElementSources.has(element)) return;
    try {
      const source = mediaAudioContext.createMediaElementSource(element);
      source.connect(mediaAudioContext.destination);
      source.connect(mediaAudioDestination);
      mediaElementSources.set(element, source);
      mediaAudioSourceCount += 1;
      mediaError = null;
      resumeMediaAudio();
    } catch (error) {
      mediaError = error;
    }
  }

  function installMediaElementCapture() {
    if (!globalThis.HTMLMediaElement) return;
    document.addEventListener("play", (event) => {
      if (event.target instanceof globalThis.HTMLMediaElement) captureMediaElement(event.target);
    }, true);
  }

  function prepareMediaAudio() {
    if (mediaAudioDestination) return true;
    const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContext) return false;
    try {
      mediaAudioContext = new AudioContext();
      mediaAudioDestination = mediaAudioContext.createMediaStreamDestination();
      installWebAudioCapture();
      installMediaElementCapture();
      installMediaAudioResume();
      mediaError = null;
      return true;
    } catch (error) {
      mediaError = error;
      return false;
    }
  }

  // No media capture or remote streaming in the independent build.

  function watchMediaCanvas(sdk) {
    if (mediaObserver || typeof MutationObserver !== "function") return;
    if (!document.documentElement) {
      if (!mediaWatchPending) {
        mediaWatchPending = true;
        document.addEventListener("DOMContentLoaded", () => {
          mediaWatchPending = false;
          watchMediaCanvas(sdk);
        }, { once: true });
      }
      return;
    }
    mediaObserver = new MutationObserver(() => {
      const previous = registeredMediaCanvas;
      if (registerMediaCanvas(sdk) && registeredMediaCanvas !== previous) {
        sdk.setReady?.({
          game: config.gameKey,
          wallet: "gcoin",
          media: mediaAudioDestination ? "canvas+audio" : "canvas",
        });
        if (sdk.getState?.().config?.streamName) startGgemuLive(sdk);
      }
    });
    mediaObserver.observe(document.documentElement, { childList: true, subtree: true });
  }

  function startGgemuLive(sdk) {
    if (!registeredMediaCanvas || typeof sdk.startLive !== "function") return null;
    if (livePromise || liveStatus === "active") return livePromise;
    liveStatus = "starting";
    liveError = null;
    livePromise = Promise.resolve()
      .then(() => sdk.startLive())
      .then((state) => {
        liveStatus = state?.liveActive === false ? "idle" : "active";
        return state;
      })
      .catch((error) => {
        liveStatus = "error";
        liveError = error;
        console.error("[PG Offline] GGEMU live start failed", error);
        return null;
      })
      .finally(() => { livePromise = null; });
    return livePromise;
  }

  function applyBagState(result) {
    const balance = Number(result?.bag_count);
    const maximum = Number(result?.bag_max);
    if (!Number.isFinite(balance)) return false;
    if (Number.isFinite(maximum)) externalMaximum = maximum;
    wallet.setState({
      balance,
      maximum: externalMaximum,
      enforceFunds: true,
      wholeUnits: false,
    });
    walletInitialized = true;
    return true;
  }

  function syncExternalWallet() {
    if (walletSyncPromise) return walletSyncPromise;
    runtimeDiagnostics.pgWallet = "syncing";
    walletSyncPromise = Promise.resolve().then(async () => {
      const sdk = await ensureGgemu();
      if (!sdk || typeof sdk.getBagStatus !== "function") {
        walletInitialized = true;
        runtimeDiagnostics.pgWallet = "local";
        return null;
      }
      const result = await sdk.getBagStatus();
      if (!applyBagState(result)) throw new Error("GGEMU returned an invalid bag balance");
      walletStatus = "ggemu";
      walletError = null;
      runtimeDiagnostics.pgWallet = `ready:${wallet.getBalance()}`;
      return sdk;
    }).catch((error) => {
      walletStatus = "error";
      walletError = error; parent.document.getElementById("notice").textContent=error.message;
      runtimeDiagnostics.pgWallet = `error:${error?.code || error?.message || "unknown"}`;
      throw error;
    }).finally(() => {
      walletSyncPromise = null;
    });
    return walletSyncPromise;
  }

  async function settleExternalWallet(sdk, changes) {
    if (!sdk) return;
    try {
      for (const change of changes) {
        const method = change.type === "debit" ? "useBagCoins" : "addBagCoins";
        if (typeof sdk[method] !== "function") throw new Error(`GGEMU.${method} is unavailable`);
        const result = await sdk[method](change.amount);
        if (result?.success === false) throw new Error(result.message || `GGEMU.${method} failed`);
        if (!applyBagState(result)) throw new Error(`GGEMU.${method} returned an invalid bag balance`);
      }
    } catch (error) {
      walletStatus = "error";
      walletError = error;
      console.error("[PG Offline] GGEMU wallet settlement failed", error);
      throw error;
    }
  }

  function engineRoundActive() {
    try {
      return Boolean(gameEngine?.snapshot?.().roundActive);
    } catch {
      return false;
    }
  }

  function applyTestOutcome(outcome) {
    selectedTestOutcome = String(outcome || "random");
    localStorage.setItem(testOutcomeStorageKey, selectedTestOutcome);
    if (selectedTestOutcome === appliedTestOutcome) return true;
    if (engineRoundActive()) return false;
    gameEngine.setTestOutcome?.(selectedTestOutcome);
    appliedTestOutcome = selectedTestOutcome;
    return true;
  }

  function patchWalletJson(bytes) {
    try {
      const value = JSON.parse(new TextDecoder().decode(bytes));
      const balance = responseWalletBalance();
      if (value?.dt && typeof value.dt === "object") {
        for (const key of ["tb", "cb", "bl"]) {
          if (key in value.dt) value.dt[key] = balance;
        }
        if (value.dt.ch && typeof value.dt.ch === "object" && "cb" in value.dt.ch) {
          value.dt.ch.cb = balance;
        }
      }
      return responseBytes(value);
    } catch {
      return bytes;
    }
  }

  function responseWalletBalance() {
    return wallet.getBalance();
  }

  function readVarint(bytes, start) {
    let value = 0n;
    let shift = 0n;
    let index = start;
    while (index < bytes.length && shift < 70n) {
      const byte = bytes[index];
      value |= BigInt(byte & 0x7f) << shift;
      index += 1;
      if ((byte & 0x80) === 0) return { value, next: index };
      shift += 7n;
    }
    throw new Error("Invalid protobuf varint");
  }

  function patchWalletProtobuf(bytes, schema) {
    const output = new Uint8Array(bytes);
    const capturedBalance = Number(schema.capturedBalance);
    const replacementBalance = responseWalletBalance();
    function patchMessage(start, end, depth) {
      let index = start;
      while (index < end) {
        const tag = readVarint(output, index);
        index = tag.next;
        const field = Number(tag.value >> 3n);
        const wire = Number(tag.value & 7n);
        if (wire === 0) index = readVarint(output, index).next;
        else if (wire === 1) {
          if (index + 8 > end) throw new Error("Invalid protobuf fixed64 field");
          const view = new DataView(output.buffer, output.byteOffset + index, 8);
          const current = view.getFloat64(0, true);
          if (
            (depth === 0 && field === Number(schema.field))
            || (Number.isFinite(capturedBalance) && current === capturedBalance)
          ) {
            view.setFloat64(0, replacementBalance, true);
          }
          index += 8;
        } else if (wire === 2) {
          const length = readVarint(output, index);
          const nestedStart = length.next;
          const nestedEnd = nestedStart + Number(length.value);
          if (nestedEnd > end) throw new Error("Invalid protobuf message length");
          if (depth < 8) {
            try { patchMessage(nestedStart, nestedEnd, depth + 1); } catch {
              // Length-delimited values can contain strings or raw bytes.
            }
          }
          index = nestedEnd;
        } else if (wire === 5) index += 4;
        else throw new Error(`Unsupported protobuf wire type ${wire}`);
        if (index > end) throw new Error("Invalid protobuf field length");
      }
    }
    patchMessage(0, output.length, 0);
    return output;
  }

  function patchWalletBody(bytes, schema) {
    if (schema?.format === "json") return patchWalletJson(bytes);
    if (schema?.format === "protobuf-double") {
      return patchWalletProtobuf(bytes, schema);
    }
    return bytes;
  }

  async function replay(request, route) {
    if (!route.isSpin) return replayInner(request, route);
    if(parent.mahjongWaysWallet.prepare){let required=0;try{const helper=globalThis.__require('SettingMenuHelper').settingMenuHelper;required=Number(helper.betLineValue*helper.betSizeValue*helper.betLevelValue)||0;}catch{}await parent.mahjongWaysWallet.prepare(required);}
    parent.mahjongWaysWallet.begin();
    try { return await replayInner(request, route); }
    catch (error) { parent.document.getElementById('notice').textContent = error.message; throw error; }
    finally { parent.mahjongWaysWallet.end(); }
  }
  async function replayInner(request, route) {
    const requestBytes = new Uint8Array(await request.clone().arrayBuffer());
    let body;
    if (route.isSpin) {
      applyTestOutcome("random");
      const sdk = await syncExternalWallet();
      wallet.drainChanges();
      const plainBytes = route.protocol?.kind === "pg-shuffle-protobuf"
        ? decryptPayload(requestBytes, route.protocol.offset)
        : requestBytes;
      try {
        body = responseBytes(await gameEngine.spin({
          bytes: requestBytes,
          plainBytes,
          text: new TextDecoder().decode(requestBytes),
          method: request.method,
          url: request.url,
        }));
      } catch (error) {
        walletStatus = "error";
        walletError = error;
        console.error("[PG Offline] Spin failed before wallet settlement", error);
        throw error;
      }
      await sdk.settle(wallet.drainChanges());
      parent.mahjongWaysWallet.roundEnded(engineRoundActive());
    } else {
      const usesPlainProtocolBody = Boolean(
        route.protocol?.kind === "pg-shuffle-protobuf" && route.protocol.plainBodyPath,
      );
      if (usesPlainProtocolBody) {
        body = new Uint8Array(await originalFetch(localAssetUrl(route.protocol.plainBodyPath))
          .then((response) => response.arrayBuffer()));
      } else {
        body = typeof route.inlineBody === "string"
          ? responseBytes(route.inlineBody)
          : new Uint8Array(await originalFetch(localAssetUrl(route.bodyPath))
            .then((response) => response.arrayBuffer()));
      }
      if (route.wallet) {
        await syncExternalWallet();
        body = patchWalletBody(body, route.wallet);
      }
    }
    if (route.protocol?.kind === "pg-shuffle-protobuf" && requestBytes.length > route.protocol.offset) {
      body = encryptPayload(body, requestBytes[route.protocol.offset], route.protocol.offset);
    }
    return new Response([101, 204, 205, 304].includes(route.status) ? null : body, {
      status: route.status,
      statusText: route.statusText,
      headers: responseHeaders(route),
    });
  }

  // Only fingerprinted static GETs can match the outer page's startup pack.
  function assetUrl(method, raw) {
    const rewritten = localUrl(raw);
    if (method === "GET" && String(rewritten).includes(".json")) {
      try {
        const url = new URL(rewritten, location.href);
        if (url.origin === location.origin && url.pathname.startsWith(runtimeBasePath)) {
          return globalThis.parent?.pgStaticUrl?.(url.pathname) || rewritten;
        }
      } catch { /* Embedded outside the game page: use normal static URLs. */ }
    }
    return rewritten;
  }

  globalThis.fetch = function offlineFetch(input, init) {
    const request = new Request(input, init);
    const route = matchingRoute(request.method, request.url);
    if (route) return replay(request, route);
    const rewritten = assetUrl(request.method, request.url);
    if (rewritten === request.url) return originalFetch(request);
    return originalFetch(new Request(new URL(rewritten, location.href), request));
  };

  const NativeXMLHttpRequest = globalThis.XMLHttpRequest;
  class OfflineXMLHttpRequest extends EventTarget {
    constructor() {
      super();
      this.native = new NativeXMLHttpRequest();
      this.local = false;
      this.localReadyState = 0;
      this.localResponse = null;
      this.localResponseText = "";
      this.localResponseUrl = "";
      this.localStatus = 0;
      this.localStatusText = "";
      this.localHeaders = new Headers();
      this.requestHeaders = new Headers();
      this.responseTypeValue = "";
      this.aborted = false;
      for (const type of ["readystatechange", "loadstart", "progress", "abort", "error", "load", "timeout", "loadend"]) {
        this.native.addEventListener(type, (event) => this.emit(type, event));
      }
    }

    emit(type, source = null) {
      const event = source instanceof ProgressEvent
        ? new ProgressEvent(type, {
          lengthComputable: source.lengthComputable,
          loaded: source.loaded,
          total: source.total,
        })
        : new Event(type);
      this.dispatchEvent(event);
      const handler = this[`on${type}`];
      if (typeof handler === "function") handler.call(this, event);
    }

    open(method, url, async = true, user, password) {
      this.method = String(method).toUpperCase();
      this.url = new URL(String(url), location.href).href;
      this.async = async !== false;
      this.route = matchingRoute(this.method, this.url);
      this.local = Boolean(this.route);
      if (!this.local) {
        const args = [this.method, assetUrl(this.method, this.url), this.async];
        if (user !== undefined) args.push(user, password);
        this.native.open(...args);
        return;
      }
      if (!this.async) throw new Error("Synchronous offline XHR is not supported");
      this.localReadyState = 1;
      this.emit("readystatechange");
    }

    setRequestHeader(name, value) {
      if (!this.local) return this.native.setRequestHeader(name, value);
      this.requestHeaders.append(name, value);
    }

    send(body = null) {
      if (!this.local) return this.native.send(body);
      this.emit("loadstart");
      const request = new Request(this.url, {
        method: this.method,
        headers: this.requestHeaders,
        body: this.method === "GET" || this.method === "HEAD" ? null : body,
      });
      replay(request, this.route).then(async (response) => {
        if (this.aborted) return;
        this.localStatus = response.status;
        this.localStatusText = response.statusText;
        this.localResponseUrl = response.url || this.url;
        this.localHeaders = response.headers;
        this.localReadyState = 2;
        this.emit("readystatechange");
        const buffer = await response.arrayBuffer();
        this.localReadyState = 3;
        this.emit("readystatechange");
        this.assignResponse(buffer, response.headers.get("content-type") || "");
        this.localReadyState = 4;
        this.emit("readystatechange");
        this.emit("load");
        this.emit("loadend");
      }).catch((error) => {
        this.localError = error;
        this.localReadyState = 4;
        this.emit("readystatechange");
        this.emit("error");
        this.emit("loadend");
      });
    }

    assignResponse(buffer, contentType) {
      const text = new TextDecoder().decode(buffer);
      this.localResponseText = text;
      if (this.responseTypeValue === "arraybuffer") this.localResponse = buffer;
      else if (this.responseTypeValue === "blob") this.localResponse = new Blob([buffer], { type: contentType });
      else if (this.responseTypeValue === "json") {
        try { this.localResponse = JSON.parse(text); } catch { this.localResponse = null; }
      } else if (this.responseTypeValue === "document") {
        this.localResponse = new DOMParser().parseFromString(text, "text/html");
      } else this.localResponse = text;
    }

    abort() {
      if (!this.local) return this.native.abort();
      this.aborted = true;
      this.localReadyState = 0;
      this.emit("abort");
      this.emit("loadend");
    }

    getResponseHeader(name) {
      return this.local ? this.localHeaders.get(name) : this.native.getResponseHeader(name);
    }

    getAllResponseHeaders() {
      if (!this.local) return this.native.getAllResponseHeaders();
      return [...this.localHeaders].map(([name, value]) => `${name}: ${value}\r\n`).join("");
    }

    overrideMimeType(value) {
      if (!this.local) this.native.overrideMimeType(value);
    }

    get readyState() { return this.local ? this.localReadyState : this.native.readyState; }
    get response() { return this.local ? this.localResponse : this.native.response; }
    get responseText() { return this.local ? this.localResponseText : this.native.responseText; }
    get responseURL() { return this.local ? this.localResponseUrl : this.native.responseURL; }
    get responseXML() {
      return this.local && this.responseTypeValue === "document" ? this.localResponse : this.native.responseXML;
    }
    get status() { return this.local ? this.localStatus : this.native.status; }
    get statusText() { return this.local ? this.localStatusText : this.native.statusText; }
    get upload() { return this.native.upload; }
    get responseType() { return this.local ? this.responseTypeValue : this.native.responseType; }
    set responseType(value) {
      this.responseTypeValue = value;
      if (!this.local) this.native.responseType = value;
    }
    get timeout() { return this.native.timeout; }
    set timeout(value) { this.native.timeout = value; }
    get withCredentials() { return this.native.withCredentials; }
    set withCredentials(value) { this.native.withCredentials = value; }
  }
  for (const [name, value] of Object.entries({ UNSENT: 0, OPENED: 1, HEADERS_RECEIVED: 2, LOADING: 3, DONE: 4 })) {
    Object.defineProperty(OfflineXMLHttpRequest, name, { value });
    Object.defineProperty(OfflineXMLHttpRequest.prototype, name, { value });
  }
  globalThis.XMLHttpRequest = OfflineXMLHttpRequest;

  if (navigator.sendBeacon) {
    const originalBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url, data) => originalBeacon(localUrl(url), data);
  }

  const originalSetAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function offlineSetAttribute(name, value) {
    const lower = String(name).toLowerCase();
    return originalSetAttribute.call(this, name, lower === "src" || lower === "href" ? localUrl(value) : value);
  };

  function patchUrlProperty(constructor, property) {
    const descriptor = Object.getOwnPropertyDescriptor(constructor.prototype, property);
    if (!descriptor?.get || !descriptor?.set) return;
    Object.defineProperty(constructor.prototype, property, {
      configurable: descriptor.configurable,
      enumerable: descriptor.enumerable,
      get: descriptor.get,
      set(value) { descriptor.set.call(this, localUrl(value)); },
    });
  }

  for (const constructor of [
    globalThis.HTMLScriptElement,
    globalThis.HTMLImageElement,
    globalThis.HTMLAudioElement,
    globalThis.HTMLVideoElement,
    globalThis.HTMLSourceElement,
    globalThis.HTMLIFrameElement,
  ].filter(Boolean)) patchUrlProperty(constructor, "src");
  if (globalThis.HTMLLinkElement) patchUrlProperty(globalThis.HTMLLinkElement, "href");

  if (globalThis.Worker) {
    const OriginalWorker = globalThis.Worker;
    globalThis.Worker = class OfflineWorker extends OriginalWorker {
      constructor(url, options) { super(localUrl(url), options); }
    };
  }

  globalThis.addEventListener("storage", (event) => {
    // Forced outcomes are disabled for funded play.
  });

  let pendingBalanceView = null;
  let balanceViewTimer = null;
  function updateBalanceView(balance) {
    if (!globalThis.__require) return false;
    let data, helper, footer, player;
    try {
      data = Object.values(globalThis.__require("WBSDataSource")).find(value => value?.playerModel);
      helper = globalThis.__require("SettingMenuHelper").settingMenuHelper;
      player = data?.playerModel;
      footer = helper?.settingInfoFooter;
    } catch { return false; }
    if (!player || !footer) return false;
    data.playerModel.balance = balance;
    helper.settingInfoFooter.updateBalance(undefined, balance, false);
    helper.checkSelectedValue(helper.betLineValue * helper.betSizeValue * helper.betLevelValue);
    runtimeDiagnostics.pgBalanceView = "ready";
    runtimeDiagnostics.pgFrontendBalance = String(data.playerModel.balance) + "/" + String(helper.settingInfoFooter.currentBalance);
    return true;
  }
  function scheduleBalanceView(balance) {
    pendingBalanceView = balance;
    if (updateBalanceView(balance)) { pendingBalanceView = null; return; }
    runtimeDiagnostics.pgBalanceView = "waiting";
    if (balanceViewTimer) return;
    balanceViewTimer = setInterval(() => {
      if (pendingBalanceView !== null && !updateBalanceView(pendingBalanceView)) return;
      pendingBalanceView = null;
      clearInterval(balanceViewTimer);
      balanceViewTimer = null;
    }, 100);
  }
  globalThis.__PG_OFFLINE__ = {
    get gameReady() {
      try { return Boolean(globalThis.__require('SettingMenuHelper').settingMenuHelper.settingInfoFooter.betOptionsButton.node.activeInHierarchy); }
      catch { return false; }
    },
    selectedBet(){try{const h=globalThis.__require('SettingMenuHelper').settingMenuHelper;return Number(h.betLineValue*h.betSizeValue*h.betLevelValue)||0;}catch{return 0;}},
    openBetSettings() {
      if (engineRoundActive()) throw new Error("请等本局结算后再调整投注");
      let helper, footer, autoplay;
      try {
        autoplay = globalThis.__require?.("AutoSpinHandler");
        helper = globalThis.__require?.("SettingMenuHelper")?.settingMenuHelper;
        footer = helper?.settingInfoFooter;
      } catch { throw new Error("投注设置正在准备，请稍后再试"); }
      if (autoplay?.shouldAutoSpin?.()) throw new Error("请先暂停自动旋转，再打开投注设置");
      if (!footer?.betOptionsButton?.interactable || typeof helper.openBetMenu !== "function") {
        throw new Error("请等待转动或结算完成后再调整投注");
      }
      helper.openBetMenu();
    },
    updateBalance(balance) {
      if (engineRoundActive()) throw new Error("请先完成本局再投币");
      applyBagState({bag_count: balance, bag_max: externalMaximum});
      scheduleBalanceView(wallet.getBalance());
      runtimeDiagnostics.pgWallet = `ready:${wallet.getBalance()}`;
    },
    enabled: true,
    gameKey: config.gameKey,
    buildMode: config.buildMode,
    engine: config.engine,
    get walletMode() { return walletStatus; },
    get walletReady() { return walletInitialized; },
    get walletBalance() { return wallet.getBalance(); },
    get mediaCanvasReady() { return Boolean(registeredMediaCanvas); },
    get mediaAudioReady() { return Boolean(mediaAudioDestination); },
    get mediaAudioSourceReady() { return mediaAudioSourceCount > 0; },
    get liveStatus() { return liveStatus; },
    get liveError() {
      return liveError ? {
        name: liveError.name,
        message: liveError.message,
        code: liveError.code || null,
        details: liveError.details || null,
      } : null;
    },
    get mediaError() {
      return mediaError ? {
        name: mediaError.name,
        message: mediaError.message,
        code: mediaError.code || null,
        details: mediaError.details || null,
      } : null;
    },
    get walletError() {
      return walletError ? {
        name: walletError.name,
        message: walletError.message,
        code: walletError.code || null,
        details: walletError.details || null,
      } : null;
    },
    get roundActive() { return engineRoundActive(); },
    disabledTestOutcome(outcome) {
      const applied = false;
      return {
        outcome: selectedTestOutcome,
        queued: !applied,
        message: !applied
          ? "当前回合结束后应用所选结果"
          : (selectedTestOutcome === "random" ? "当前：随机模式" : "已锁定指定结果，等待游戏 Spin"),
      };
    },
  };

  syncExternalWallet().catch((error) => {
    walletStatus = "error";
    walletError = error;
  });
}());

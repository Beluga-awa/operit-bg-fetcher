/**
 * BG Fetcher - ToolPkg main entry (main context)
 */

let moduleEnabled = false;
let r18Enabled = false;
let lastUri = "";
let lastSrc = "";
let lastError = "";
let runLock = false;

async function persistState(payload) {
  return ToolPkg.ipc.call(
    "bg.persist",
    payload,
    { targetRuntime: "ui", targetContextKey: "bg_fetcher_panel" }
  );
}

async function loadState() {
  return ToolPkg.ipc.call(
    "bg.load",
    null,
    { targetRuntime: "ui", targetContextKey: "bg_fetcher_panel" }
  );
}

async function doAutoFetch() {
  try {
    let st = null;
    try {
      st = await loadState();
    } catch (e) {
      st = null;
    }
    if (st) {
      moduleEnabled = st.enabled === true;
      r18Enabled = st.r18 === true;
      lastUri = st.lastUri || "";
      lastSrc = st.lastSource || "";
      lastError = st.lastError || "";
    }
    if (!moduleEnabled || runLock) return;
    runLock = true;
    try {
      const res = await ToolPkg.ipc.call(
        "bg.do_fetch",
        { enabled: moduleEnabled, r18: r18Enabled },
        { targetRuntime: "ui", targetContextKey: "bg_fetcher_panel" }
      );
      if (res) {
        lastError = res.ok ? "" : (res.reason || "fail");
        lastSrc = res.ok ? (res.source || "") : lastSrc;
        lastUri = res.ok ? (res.uri || "") : lastUri;
      }
    } catch (e) {
      /* UI not open, let UI load re-run */
    }
    try {
      await persistState({
        enabled: moduleEnabled,
        r18: r18Enabled,
        lastUri: lastUri,
        lastSource: lastSrc,
        lastError: lastError
      });
    } catch (e) {
      /* ignore */
    }
  } finally {
    runLock = false;
  }
}

async function onApplicationForeground() { await doAutoFetch(); }

function registerToolPkg() {
  const uiPanel = require("./ui/panel/index.ui.js").default;
  ToolPkg.registerToolboxUiModule({
    id: "bg_fetcher_panel",
    runtime: "compose_dsl",
    screen: uiPanel,
    title: { zh: "BG Fetcher", en: "BG Fetcher" }
  });
  ToolPkg.registerNavigationEntry({
    id: "bg_fetcher_nav",
    route: "toolpkg:com.operit.bg_fetcher:ui:bg_fetcher_panel",
    surface: "main_sidebar_plugins",
    title: { zh: "BG Fetcher", en: "BG Fetcher" },
    icon: "image",
    order: 100
  });

  ToolPkg.registerAppLifecycleHook({
    id: "bg_fetcher.on_foreground",
    event: "application_on_foreground",
    function: onApplicationForeground
  });

  ToolPkg.ipc.on("bg.get_state", async function () {
    const st = await loadState();
    if (st) {
      moduleEnabled = st.enabled === true;
      r18Enabled = st.r18 === true;
      lastUri = st.lastUri || "";
      lastSrc = st.lastSource || "";
      lastError = st.lastError || "";
    }
    return {
      enabled: moduleEnabled,
      r18: r18Enabled,
      lastUri: lastUri,
      lastSource: lastSrc,
      lastError: lastError,
      busy: runLock
    };
  });

  ToolPkg.ipc.on("bg.set_enabled", async function (payload) {
    moduleEnabled = payload.enabled === true;
    await persistState({
      enabled: moduleEnabled,
      r18: r18Enabled,
      lastUri: lastUri,
      lastSource: lastSrc,
      lastError: lastError
    });
    return { enabled: moduleEnabled };
  });

  ToolPkg.ipc.on("bg.set_r18", async function (payload) {
    r18Enabled = payload.r18 === true;
    await persistState({
      enabled: moduleEnabled,
      r18: r18Enabled,
      lastUri: lastUri,
      lastSource: lastSrc,
      lastError: lastError
    });
    return { r18: r18Enabled };
  });

  ToolPkg.ipc.on("bg.refresh_now", async function () {
    if (!moduleEnabled) return { ok: false, reason: "module_disabled" };
    if (runLock) return { ok: false, reason: "busy" };
    runLock = true;
    try {
      const res = await ToolPkg.ipc.call(
        "bg.do_fetch",
        { enabled: moduleEnabled, r18: r18Enabled },
        { targetRuntime: "ui", targetContextKey: "bg_fetcher_panel" }
      );
      if (res) {
        lastError = res.ok ? "" : (res.reason || "fail");
        lastSrc = res.ok ? (res.source || "") : lastSrc;
        lastUri = res.ok ? (res.uri || "") : lastUri;
        await persistState({
          enabled: moduleEnabled,
          r18: r18Enabled,
          lastUri: lastUri,
          lastSource: lastSrc,
          lastError: lastError
        });
      }
      return res || { ok: false, reason: "no_result" };
    } finally {
      runLock = false;
    }
  });

  return true;
}

exports.registerToolPkg = registerToolPkg;
exports.onApplicationForeground = onApplicationForeground;

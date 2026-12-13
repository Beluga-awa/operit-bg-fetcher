/**
 * BG Fetcher - UI panel (Compose DSL, ui context)
 *  - UI context holds ctx, can call ctx.callTool('bg_fetcher:fetch_bg') to run the real tool chain.
 *  - register bg.do_fetch IPC handler: dispatched by main hook / refresh now (double safeguard).
 *  - auto-run once on first panel load: covers the case where hook dispatch fails while UI not open.
 *  - switch state synced to main via ToolPkg.ipc, persisted by the subpackage tool.
 */

function PanelScreen(ctx) {
  const [enabled, setEnabled] = ctx.useState("enabled", false);
  const [r18, setR18] = ctx.useState("r18", false);
  const [busy, setBusy] = ctx.useState("busy", false);
  const [statusText, setStatusText] = ctx.useState("statusText", "ready");
  const [lastSrc, setLastSrc] = ctx.useState("lastSrc", "");
  const [autoDone, setAutoDone] = ctx.useState("autoDone", false);


  function doFetch(opts) {
    const r18Val = opts && typeof opts.r18 === "boolean" ? opts.r18 : r18;
    setBusy(true);
    return ctx
      .callTool("bg_fetcher:save_state", { state: { enabled: true, r18: r18Val } })
      .then(function () {
        return ctx.callTool("bg_fetcher:fetch_bg", {});
      })
      .then(function (res) {
        setBusy(false);
        if (res && res.ok) {
          setLastSrc(res.source || "");
          setStatusText("Refresh ok (source " + (res.source || "?") + ")");
        } else {
          setStatusText("Refresh failed: " + ((res && res.reason) || "unknown"));
        }
        return res;
      })
      .catch(function (e) {
        setBusy(false);
        setStatusText("Refresh failed: " + (e && e.message ? e.message : e));
        return { ok: false, reason: String(e) };
      });
  }


  function loadState() {
    ToolPkg.ipc.call("bg.get_state").then(function (s) {
      if (!s) return;
      setEnabled(s.enabled === true);
      setR18(s.r18 === true);
      setBusy(s.busy === true);
      setLastSrc(s.lastSource || "");
      setStatusText(
        s.lastError
          ? "Last failed: " + s.lastError
          : s.lastUri
            ? "Background applied (source " + (s.lastSource || "?") + ")"
            : "ready"
      );
    });
  }


  ToolPkg.ipc.on("bg.do_fetch", async function (payload) {
    const opt = payload || {};
    return await doFetch({ r18: typeof opt.r18 === "boolean" ? opt.r18 : r18 });
  });


  ToolPkg.ipc.on("bg.load", async function () {
    const r = await ctx.callTool("bg_fetcher:load_state", {});
    return r || null;
  });


  ToolPkg.ipc.on("bg.persist", async function (payload) {
    await ctx.callTool("bg_fetcher:save_state", { state: payload || {} });
    return true;
  });


  loadState();
  if (!autoDone) {
    setAutoDone(true);
    ToolPkg.ipc.call("bg.get_state").then(function (s) {
      if (s && s.enabled === true && s.busy !== true) {
        doFetch({ r18: s.r18 === true });
      }
    });
  }


  function onToggleModule(val) {
    setEnabled(val);
    ToolPkg.ipc.call("bg.set_enabled", { enabled: val }).then(function (r) {
      if (r) setEnabled(r.enabled === true);
      setStatusText(val ? "Module on, will auto-refresh on entering Operit" : "Module off");
    });
  }


  function onToggleR18(val) {
    setR18(val);
    ToolPkg.ipc.call("bg.set_r18", { r18: val }).then(function (r) {
      if (r) setR18(r.r18 === true);
      setStatusText(
        val ? "R18 on (falls back to SFW on failure)" : "R18 off, SFW only"
      );
    });
  }


  function refreshNow() {
    if (busy) return;
    setStatusText("Fetching and applying...");
    doFetch({ r18: r18 }).then(function () {
      loadState();
    });
  }

  return ctx.UI.Column({ padding: 16 }, [
    ctx.UI.Text({ text: "BG Fetcher", fontSize: 20, bold: true }),
    ctx.UI.Text({
      text: "Auto-fetch an image on entering Operit and apply as background",
      fontSize: 12
    }),
    ctx.UI.Spacer({ height: 16 }),

    ctx.UI.Row({ align: "center", justify: "between" }, [
      ctx.UI.Text({ text: "Master switch", fontSize: 14, bold: true }),
      ctx.UI.Switch({ checked: enabled, onCheckedChange: onToggleModule })
    ]),
    ctx.UI.Spacer({ height: 8 }),

    ctx.UI.Row({ align: "center", justify: "between" }, [
      ctx.UI.Text({ text: "R18 source", fontSize: 14, bold: true }),
      ctx.UI.Switch({ checked: r18, onCheckedChange: onToggleR18 })
    ]),
    ctx.UI.Text({
      text: "Off: SFW only. On: R18 first, falls back to SFW on failure",
      fontSize: 11
    }),
    ctx.UI.Spacer({ height: 16 }),

    ctx.UI.Button({
      text: busy ? "Refreshing..." : "Refresh background now",
      onClick: refreshNow,
      disabled: busy
    }),
    ctx.UI.Spacer({ height: 12 }),

    ctx.UI.Text({ text: "Status: " + statusText, fontSize: 12 }),
    lastSrc ? ctx.UI.Text({ text: "Last source: " + lastSrc, fontSize: 11 }) : null
  ]);
}

exports.default = PanelScreen;

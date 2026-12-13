/* METADATA
{
    "name": "bg_fetcher",
    "description": {
        "zh": "BG Fetcher core: fetch image online, save and apply as app background",
        "en": "BG Fetcher core: fetch image online, save and apply as app background"
    },
    "enabledByDefault": true,
    "env": [],
    "tools": [
        {
            "name": "fetch_bg",
            "description": {
                "zh": "Fetch one image and apply it as the Operit app background (R18-gated, reads persisted state)",
                "en": "Fetch one image and apply it as the Operit app background (R18-gated, reads persisted state)"
            },
            "parameters": []
        },
        {
            "name": "load_state",
            "description": {
                "zh": "Load persisted switch and state",
                "en": "Load persisted switch and state"
            },
            "parameters": []
        },
        {
            "name": "save_state",
            "description": {
                "zh": "Persist switch and state",
                "en": "Persist switch and state"
            },
            "parameters": [
                {
                    "name": "state",
                    "description": {
                        "zh": "State object to persist",
                        "en": "State object to persist"
                    },
                    "type": "object",
                    "required": true
                }
            ]
        }
    ]
}
*/



const BGFetcher = (function () {

  const STORE_FILE = "runtime/data/bg_fetcher/state.json";

  const ASSET_DIR = "runtime/data/user_assets/theme";
  const OPACITY = 0.45;

  const TERM_PROFILE = "rootfs_cdaa95cd58784288bb92619a32153596";


  const SFW_APIS = [
    { name: "loliapi", url: "https://www.loliapi.com/acg/?type=json", list: "root", field: "url" },
    { name: "bing-cn", url: "https://cn.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1", list: "images", base: "https://cn.bing.com", field: "url" }
  ];

  const R18_APIS = [
    { name: "yaohud-r18", url: "https://acg.yaohud.cn/R18/setu.php?type=json", list: "data", field: "url" },
    { name: "lolicon-r18", url: "https://api.lolicon.app/setu/v2?r18=1&num=1", list: "data", field: "url" },
    { name: "anosu-r18", url: "https://api.anosu.top/img/?r18=1", list: "root", field: "url" },
    { name: "nyan-r18", url: "https://sex.nyan.run/api/v2/?r18=1&num=1", list: "data", field: "url" }
  ];

  async function callTool(ctx, name, args) {
    return await toolCall(name, args);
  }


  async function readJson(ctx, path) {
    try {
      const r = await callTool(ctx, "read_file", { path });
      if (r && typeof r.content === "string" && r.content.length > 0) {
        return JSON.parse(r.content);
      }
    } catch (e) {
      /* ignore */
    }
    return null;
  }


  async function writeJson(ctx, path, obj) {
    const dir = path.indexOf("/") >= 0 ? path.slice(0, path.lastIndexOf("/")) : "";
    if (dir) {
      try {
        await callTool(ctx, "make_directory", { path: dir });
      } catch (e) {
        /* ignore */
      }
    }
    return await callTool(ctx, "write_file", {
      path: path,
      content: JSON.stringify(obj)
    });
  }


  function isCnUrl(url) {
    const h = (url || "").toLowerCase();
    const cnDomains = ["cn.bing.com", "bing.com", ".baidu.com", ".aliyun.com", ".qcloud.com", ".cn", ".com.cn", ".net.cn", ".org.cn", ".gov.cn"];
    for (let i = 0; i < cnDomains.length; i++) {
      if (h.indexOf(cnDomains[i]) >= 0) return true;
    }
    return false;
  }

  async function httpGet(ctx, url) {
    const useProxy = !isCnUrl(url);
    const args = { url: url, method: "GET", ignore_ssl: true };
    if (useProxy) {
      args.proxy_host = "127.0.0.1";
      args.proxy_port = 7080;
    }
    const r = await callTool(ctx, "http_request", args);
    if (r && r.statusCode >= 200 && r.statusCode < 300) {
      return r.content || "";
    }
    throw new Error("HTTP " + (r && r.statusCode ? r.statusCode : "fail"));
  }


  function extractUrl(api, body) {
    if (!body) return null;
    let data;
    try {
      data = JSON.parse(body);
    } catch (e) {
      return null;
    }
    let root;
    if (api.list === "root" || api.list === "url") {
      root = data;
    } else {
      root = data && data[api.list] ? data[api.list] : data;
    }
    if (Array.isArray(root) && root.length > 0) {
      const it = root[0];
      let url = null;
      if (typeof it === "string") url = it;
      else if (api.field && it && typeof it[api.field] === "string") url = it[api.field];
      else if (it && typeof it.url === "string") url = it.url;
      else if (it && it.links && typeof it.links.image === "string") url = it.links.image;
      else if (it && it.preview_url && typeof it.preview_url === "string") url = it.preview_url;
      if (url) return api.base ? api.base + url : url;
    }
    if (root && !Array.isArray(root) && typeof root.url === "string") {
      return api.base ? api.base + root.url : root.url;
    }
    return null;
  }


  async function fetchImageUrl(ctx, allowR18) {
    const order = [];
    if (allowR18) order.push.apply(order, R18_APIS);
    order.push.apply(order, SFW_APIS);
    let lastErr = "";
    for (let i = 0; i < order.length; i++) {
      const api = order[i];
      try {
        const body = await httpGet(ctx, api.url);
        const url = extractUrl(api, body);
        if (url) return { url: url, source: api.name };
        lastErr = api.name + ":empty";
      } catch (e) {
        lastErr = api.name + ":" + (e && e.message ? e.message : "err");
      }
    }
    throw new Error("all sources failed: " + lastErr);
  }


  async function downloadAsAsset(ctx, url) {
    const id = "bg_" + Date.now().toString(36);
    const path = ASSET_DIR + "/" + id + ".png";
    const useProxy = !isCnUrl(url);
    const args = { url: url, method: "GET", ignore_ssl: true };
    if (useProxy) {
      args.proxy_host = "127.0.0.1";
      args.proxy_port = 7080;
    }
    const r = await callTool(ctx, "http_request", args);
    if (r && r.statusCode >= 200 && r.statusCode < 300 && r.contentBase64) {
      await callTool(ctx, "write_file", {
        path: path,
        content: r.contentBase64,
        encoding: "base64"
      });
      return path;
    }
    throw new Error("download failed: HTTP " + (r && r.statusCode ? r.statusCode : "?"));
  }


  async function applyBackground(ctx, uri) {
    const snapshot = {
      use_background_image: true,
      background_media_type: "image",
      background_image_uri: uri,
      background_image_opacity: OPACITY
    };
    const cmd = "operit2 theme appearance-patch " + JSON.stringify(snapshot) + " " + JSON.stringify(snapshot);
    const names = ["execute_terminal", "terminal", "terminal_execute", "system_terminal", "Tools.System.terminal"];
    let lastErr = "";
    for (let i = 0; i < names.length; i++) {
      try {
        const r = await callTool(ctx, names[i], { profile: TERM_PROFILE, command: cmd });
        if (r && (r.exitCode === 0 || r.success === true || r.ok === true)) return true;
        lastErr = names[i] + ":" + JSON.stringify(r);
      } catch (e) {
        lastErr = names[i] + ":ERR " + (e && e.message ? e.message : String(e));
      }
    }
    return { ok: false, reason: "no_terminal_tool:" + lastErr };
  }


  async function fetch_bg(ctx, params) {
    const st = await readJson(ctx, STORE_FILE);
    const enabled = !!(st && st.enabled);
    if (!enabled) return { ok: false, reason: "module_disabled" };
    try {
      const r18 = !!(st && st.r18);
      const pick = await fetchImageUrl(ctx, r18);
      const uri = await downloadAsAsset(ctx, pick.url);
      await applyBackground(ctx, uri);
      return { ok: true, source: pick.source, uri: uri };
    } catch (e) {
      return { ok: false, reason: e && e.message ? e.message : String(e) };
    }
  }


  async function load_state(ctx) {
    return await readJson(ctx, STORE_FILE);
  }


  async function save_state(ctx, params) {
    const st = params && params.state ? params.state : {};
    st.updatedAt = Date.now();
    return await writeJson(ctx, STORE_FILE, st);
  }

  return {
    fetch_bg: fetch_bg,
    load_state: load_state,
    save_state: save_state
  };
})();

exports.fetch_bg = BGFetcher.fetch_bg;
exports.load_state = BGFetcher.load_state;
exports.save_state = BGFetcher.save_state;

(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const show = (id, message) => {
    $(id).textContent = message;
    $(id).hidden = !message;
  };
  if (self !== top) {
    show("sign-error", "Open Controls in its own tab to sign in.");
    return;
  }

  const service = "https://vnfjgnkcwbzqhaytozpv.supabase.co/functions/v1/arcade-controls/";
  const opaque = v => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
  let nonce = "", sent = 0, busy = false, generation = 0, session = "", until = 0, timer;
  let pending = null;

  async function post(path, body, key = "") {
    const headers = { "Content-Type": "application/json" };
    if (key) headers.Authorization = "Bearer " + key;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(service + path, {
        method: "POST", headers, mode: "cors", credentials: "omit", cache: "no-store",
        redirect: "error", referrerPolicy: "no-referrer", signal: controller.signal,
        keepalive: path === "logout", body: JSON.stringify(body)
      });
      if (!response.ok) throw Object.assign(new Error("Request failed"), {status: response.status});
      return response.status === 204 ? null : await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  function tick() {
    if (session) {
      if (Date.now() >= until) close("Your session ended. Sign in again.");
      return;
    }
    const wait = Math.max(0, Math.ceil((sent + 60000 - Date.now()) / 1000));
    $("resend").disabled = busy || !nonce || wait > 0;
    $("resend").textContent = wait ? "Resend in " + wait + "s" : "Resend code";
    if (nonce && !busy && Date.now() >= sent + 300000) {
      $("code").value = "";
      $("code").disabled = $("submit").disabled = true;
      show("sign-error", "This code expired. Request a new one.");
      clearInterval(timer);
    }
  }

  function form(waiting = false) {
    busy = waiting;
    const verify = !!nonce;
    $("email-group").hidden = $("email").disabled = verify;
    $("code-group").hidden = $("code").disabled = $("options").hidden = !verify;
    $("change").disabled = $("submit").disabled = waiting;
    $("email").readOnly = $("code").readOnly = waiting;
    $("sign-title").textContent = verify ? "Check your email" : "Admin sign-in";
    $("intro").textContent = verify
      ? "If " + $("email").value + " has access, you’ll receive an eight-digit code."
      : "Enter your email to get a sign-in code.";
    $("access-note").textContent = verify
      ? "Use the code in this tab within five minutes."
      : "Only approved admins can access Controls.";
    $("submit").textContent = verify ? (waiting ? "Signing in…" : "Sign in") : (waiting ? "Sending…" : "Send code");
    tick();
  }

  function close(reason = "", focus = true) {
    const old = session;
    generation++;
    clearInterval(timer);
    pending = null;
    nonce = session = "";
    until = sent = 0;
    if ($("confirm")?.open) $("confirm").close();
    $("private").hidden = true;
    $("private").replaceChildren();
    $("email").value = $("code").value = "";
    $("access").hidden = false;
    document.title = "Sign in · Fluid Arcade Controls";
    form();
    show("sign-error", reason);
    if (focus) $("email").focus();
    if (old) void post("logout", {}, old).catch(() => {});
  }
  // Keep credentials only in this document and clear cached pages on navigation.
  window.addEventListener("pagehide", () => close("", false));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  $("change").onclick = () => {
    clearInterval(timer);
    nonce = $("code").value = "";
    sent = 0;
    show("sign-error", "");
    form();
    $("email").focus();
  };
  $("code").addEventListener("input", e => {
    e.target.value = e.target.value.replace(/[^0-9]/g, "").slice(0, 8);
  });
  $("code").addEventListener("paste", e => {
    const digits = e.clipboardData?.getData("text").trim().replace(/[\s-]/g, "");
    if (/^[0-9]{8}$/.test(digits)) { e.preventDefault(); $("code").value = digits; }
  });

  async function authenticate(verify) {
    if (busy || session) return;
    const epoch = generation;
    show("sign-error", "");
    form(true);
    try {
      if (!verify) {
        const reply = await post("request", {email: $("email").value.trim()});
        if (!opaque(reply.nonce)) throw Error();
        if (generation !== epoch) return;
        nonce = reply.nonce;
        sent = Date.now();
        clearInterval(timer);
        timer = setInterval(tick, 1000);
      } else {
        const reply = await post("verify", {nonce, code: $("code").value});
        if (!opaque(reply.session)) throw Error();
        if (generation !== epoch) { void post("logout", {}, reply.session).catch(() => {}); return; }
        session = reply.session;
        until = Math.min(Date.parse(reply.workspace?.validUntil), Date.now() + 1800000);
        if (!Number.isFinite(until) || until <= Date.now()) throw Error();
        nonce = $("code").value = $("email").value = "";
        $("access").hidden = true;
        $("private").replaceChildren($("console").content.cloneNode(true));
        editor(reply.workspace, epoch);
        $("private").hidden = false;
        document.title = "Controls · Fluid Arcade";
        $("title").focus();
        return;
      }
    } catch (error) {
      if (epoch !== generation) return;
      if (session) { close("Couldn’t open Controls. Check your device time and sign in again."); return; }
      show("sign-error", error.status === 401
        ? "That code is incorrect or has expired. Use the latest code sent for this tab."
        : error.status === 400 ? "Check the email address and try again." : "Couldn’t reach Controls. Try again.");
    } finally {
      if (epoch === generation && !session) {
        $("code").value = "";
        form();
        $(nonce ? "code" : "email").focus();
      }
    }
  }
  $("auth").onsubmit = e => { e.preventDefault(); void authenticate(!!nonce); };
  $("resend").onclick = () => { if (!$("resend").disabled) void authenticate(false); };
  form();

  const labels = {
    adsEnabled: "Allow ads", refillAds: "Play refills", playsPerRefill: "Plays earned",
    videosPerRefill: "Videos per refill", pauseBanners: "Pause banners", reviveAds: "Revive ads",
    enabled: "Required update", minimumVersion: "Minimum version"
  };
  const fields = { ads: Object.keys(labels).slice(0,6), update: ["enabled","minimumVersion"] };
  const areas = Object.keys(fields);
  const tabs = [...areas, "history"];
  const display = v => typeof v === "boolean" ? (v ? "On" : "Off") : String(v || "None");
  const valid = v => /^[1-9][0-9]{0,2}\.(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})$/.test(v);
  const make = (name, value, className = "") => {
    const el = document.createElement(name);
    el.textContent = value;
    if (className) el.className = className;
    return el;
  };
  const amount = (n, unit) => n + " " + unit + (n === 1 ? "" : "s");

  function editor(initial, epoch) {
    let tab = "ads", base = {}, live = {}, inFlight = "";
    const conflicts = new Set();
    const alive = () => epoch === generation && !!session;
    for (const [id, max] of [["videosPerRefill",3],["playsPerRefill",10]]) {
      for (let i = 1; i <= max; i++) $(id).add(new Option(String(i), String(i)));
    }
    function values(area) {
      return Object.fromEntries(fields[area].map(id => {
        const input = $(id);
        const value = input.type === "checkbox" ? input.checked :
          id === "minimumVersion" ? ($("enabled").checked ? input.value.trim() : "") : Number(input.value);
        return [id, value];
      }));
    }
    const dirty = area => !!base[area] && Object.entries(values(area)).some(([id, v]) => base[area][id] !== v);
    function reset(area) {
      base[area] = live[area];
      for (const id of fields[area]) {
        if ($(id).type === "checkbox") $(id).checked = base[area][id];
        else $(id).value = base[area][id];
      }
      conflicts.delete(area);
    }
    function sync(data, replace) {
      if (!data?.rules?.ads || !data.rules.update || !Array.isArray(data.history)) throw Error();
      $("identity").textContent = data.email;
      live = data.rules;
      // A save in one panel must never silently rebase the other's unsaved edits.
      for (const area of areas) {
        if (replace === "all" || replace === area || !dirty(area)) reset(area);
        else if (live[area].revision !== base[area].revision) conflicts.add(area);
      }
      const list = $("events");
      list.replaceChildren();
      if (!data.history.length) list.append(make("p", "Saved changes will appear here."));
      for (const item of data.history) {
        const row = make("article", "");
        const subject = item.area === "ads" ? "Ads" : "Updates";
        row.append(make("div", subject + " · Revision " + item.revision, "stamp"),
          make("h3", new Date(item.publishedAt).toLocaleString()), make("p", item.email));
        for (const id of fields[item.area]) {
          if (item.previous[id] !== item.published[id]) {
            row.append(make("p", labels[id] + "  ·  " + display(item.previous[id]) + " → " + display(item.published[id])));
          }
        }
        list.append(row);
      }
    }
    function preview(title, summary, rows, note) {
      $("outcome").textContent = title;
      $("summary").textContent = summary;
      $("explain").textContent = note;
      $("impact").replaceChildren(...rows.map(([key, value]) => {
        const row = make("div", "", "line");
        row.append(make("dt", key), make("dd", value));
        return row;
      }));
    }
    function render(error = "", message = "") {
      const history = tab === "history";
      const changed = !history && dirty(tab);
      const conflict = conflicts.has(tab);
      const a = values("ads"), u = values("update");
      const incomplete = u.enabled && !valid(u.minimumVersion);
      $("slots").disabled = !a.adsEnabled;
      $("terms").disabled = !a.refillAds;
      $("minimum").hidden = !u.enabled;
      $("minimumVersion").disabled = !u.enabled;
      $("minimumVersion").setAttribute("aria-invalid", String(incomplete && !!u.minimumVersion));
      $("version-help").textContent = incomplete && u.minimumVersion
        ? "Enter three numbers separated by dots, like 3.5.0."
        : "Use the App Store version, for example 3.5.0.";
      $("history").hidden = !history;
      $("edit").hidden = history;
      for (const area of tabs) {
        $(area).hidden = tab !== area;
        $("tab-"+area).setAttribute("aria-pressed", String(tab === area));
        $("tab-"+area).classList.toggle("changed", area !== "history" && dirty(area));
        $("tab-"+area).disabled = !!inFlight;
      }
      $("settings").disabled = $("refresh").disabled = !!inFlight;
      $("save").disabled = !!inFlight || conflict || !changed || (tab === "update" && incomplete);
      $("discard").disabled = !!inFlight || (!changed && !conflict);
      $("save").textContent = inFlight === "save" ? "Saving…" : "Save changes";
      $("status").dataset.state = inFlight ? "waiting" : (changed || conflict) ? "draft" : "live";
      $("status").textContent = inFlight ? (inFlight === "save" ? "Saving" : "Refreshing") :
        conflict ? "Refresh needed" : changed ? "Unsaved changes" :
        message || (history ? "Last 12 changes" : "Live · Revision " + base[tab].revision);
      show("problem", error || (conflict ? "Another admin changed these settings. Refresh to review the live version before editing again." : ""));
      if (history) return;
      if (tab === "ads") {
        const refill = a.adsEnabled && a.refillAds;
        preview(!a.adsEnabled ? "Ads off" : refill ? "Play refills on" : "Unlimited starts",
          refill ? amount(a.videosPerRefill, "video") + " for " + amount(a.playsPerRefill, "play") + " when a free player runs out."
            : "Free players can start the five free games without watching an ad.",
          [["Free games", refill ? "Refills" : "Unlimited starts"],
           ["Revives", a.adsEnabled && a.reviveAds ? "Ad or Plus" : "Plus only"],
           ["Pause banners", display(a.adsEnabled && a.pauseBanners)]],
          "Plus stays ad-free. Pulse and Echo still require Plus.");
      } else {
        preview(!u.enabled ? "No update required" : incomplete ? "Choose a version" : "Update required",
          !u.enabled ? "All supported versions can keep playing." : incomplete ? "Enter the version currently available to players."
            : "Players below " + u.minimumVersion + " will need to update at the next safe break.",
          [["Live minimum", live.update.enabled ? live.update.minimumVersion : "Off"],
           ["New minimum", !u.enabled ? "Off" : incomplete ? "Enter a version" : u.minimumVersion],
           ["Store unavailable", "Allow play"]],
          "The app checks that a compatible update is available in the player’s App Store before asking them to install it.");
      }
    }

    function ask(title, note, label, action) {
      $("confirm-title").textContent = title;
      $("confirm-note").textContent = note;
      $("confirm-action").textContent = label;
      pending = action;
      $("confirm").showModal();
    }
    $("cancel").onclick = () => { pending = null; $("confirm").close(); };
    $("confirm").oncancel = () => { pending = null; };
    $("confirm-action").onclick = () => {
      const action = pending;
      pending = null;
      $("confirm").close();
      if (alive() && action) action();
    };

    async function run(kind) {
      if (inFlight || !alive() || (kind === "save" && $("save").disabled)) return;
      if (Date.now() >= until) { close("Your session ended. Sign in again."); return; }
      const area = tab;
      const save = kind === "save";
      const body = save ? {area, revision: base[area].revision, values: values(area)} : {};
      inFlight = kind;
      render();
      let warning = "", message = "";
      try {
        const reply = await post(kind, body, session);
        if (!alive()) return;
        sync(reply.workspace, save ? area : "all");
        message = (save ? "Saved" : "Refreshed") + " · Live";
      } catch (error) {
        if (!alive()) return;
        if (error.status === 401) { close("Your session ended. Sign in again."); return; }
        if (error.status === 409) conflicts.add(area);
        else if (error.status === 400) warning = "Check your settings and try again.";
        else warning = save ? "Couldn’t confirm this change. Refresh to check the live settings." : "Couldn’t refresh. Your edits are still here.";
      } finally {
        inFlight = "";
        if (alive()) render(warning, message);
      }
    }
    $("logout").onclick = () => {
      if (areas.some(dirty) && !inFlight) ask("Sign out?", "Your unsaved edits will be discarded.", "Sign out", () => close());
      else close();
    };
    $("refresh").onclick = () => {
      if (areas.some(dirty)) ask("Refresh settings?", "This will replace unsaved edits on both tabs with the live settings.", "Refresh", () => run("workspace"));
      else void run("workspace");
    };
    $("discard").onclick = () => {
      if (conflicts.has(tab)) $("refresh").click();
      else { reset(tab); render(); }
    };
    $("save").onclick = () => {
      if (tab === "update" && $("enabled").checked) {
        const version = values("update").minimumVersion;
        ask("Require " + version + "?", "Confirm this release is available in every affected region. Players on earlier supported versions will need to update.", "Require update", () => run("save"));
      } else void run("save");
    };
    for (const area of tabs) $("tab-"+area).onclick = () => { tab = area; render(); };
    $("settings").oninput = () => render();
    $("settings").onchange = () => render();
    sync(initial, "all");
    render();
  }
})();

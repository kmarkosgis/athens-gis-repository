(function () {
  var STORAGE_KEY = "athensgis_cookie_consent_v2";
  var LEGACY_STORAGE_KEY = "athensgis_cookie_consent";
  var GA_MEASUREMENT_ID = "G-BSNF6CGQ5J";
  var POSTHOG_KEY = "phc_MHHcy6vbXCCiNqQcOlSEmTZvBPIXI4bTv36F4vvQyf6";
  var POSTHOG_API_HOST = "https://eu.i.posthog.com";
  var analyticsLoaded = false;

  function addMonths(date, months) {
    var next = new Date(date.getTime());
    next.setMonth(next.getMonth() + months);
    return next;
  }

  function readStoredConsent() {
    var raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || (parsed.status !== "accepted" && parsed.status !== "rejected")) return null;
      if (typeof parsed.expiresAt !== "number") return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function readLegacyConsent() {
    var raw = null;
    try {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    } catch (e) {
      return null;
    }
    if (raw !== "accepted" && raw !== "rejected") return null;
    return raw;
  }

  function clearLegacyConsent() {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch (e) { }
  }

  function writeConsent(status) {
    var now = new Date();
    var expiresAt = addMonths(now, status === "accepted" ? 2 : 1).getTime();
    var payload = { status: status, expiresAt: expiresAt };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) { }
    clearLegacyConsent();
    return payload;
  }

  function clearConsent() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) { }
    clearLegacyConsent();
  }

  function loadScript(src, id) {
    if (id && document.getElementById(id)) return;
    var script = document.createElement("script");
    if (id) script.id = id;
    script.async = true;
    script.src = src;
    document.head.appendChild(script);
  }

  function loadGoogleAnalytics() {
    if (window.__athensGaInitialized) return;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () {
      window.dataLayer.push(arguments);
    };
    window.gtag("js", new Date());
    window.gtag("config", GA_MEASUREMENT_ID);
    loadScript("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA_MEASUREMENT_ID), "athens-ga-script");
    window.__athensGaInitialized = true;
  }

  function loadPosthog() {
    if (window.__athensPosthogInitialized) return;
    (function (t, e) {
      var o, n, p, r;
      if (e.__SV) return;
      window.posthog = e;
      e._i = [];
      e.init = function (i, s, a) {
        function g(target, key) {
          var parts = key.split(".");
          if (parts.length === 2) {
            target = target[parts[0]];
            key = parts[1];
          }
          target[key] = function () {
            target.push([key].concat(Array.prototype.slice.call(arguments, 0)));
          };
        }
        p = t.createElement("script");
        p.type = "text/javascript";
        p.async = true;
        p.id = "athens-posthog-script";
        p.src = s.api_host.replace(".i.posthog.com", "-assets.i.posthog.com") + "/static/array.js";
        r = t.getElementsByTagName("script")[0];
        r.parentNode.insertBefore(p, r);
        var u = e;
        if (a !== undefined) u = e[a] = [];
        else a = "posthog";
        u.people = u.people || [];
        u.toString = function (debug) {
          var name = "posthog";
          if (a !== "posthog") name += "." + a;
          if (!debug) name += " (stub)";
          return name;
        };
        u.people.toString = function () { return u.toString(1) + ".people (stub)"; };
        o = "init capture register register_once register_for_session unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled getFeatureFlag getFeatureFlagPayload reloadFeatureFlags group identify setPersonProperties setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags resetGroups onFeatureFlags addFeatureFlagsHandler onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey getNextSurveyStep".split(" ");
        for (n = 0; n < o.length; n += 1) g(u, o[n]);
        e._i.push([i, s, a]);
      };
      e.__SV = 1;
    })(document, window.posthog || []);

    window.posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_API_HOST,
      defaults: "2026-01-30"
    });
    window.__athensPosthogInitialized = true;
  }

  function loadAnalytics() {
    if (analyticsLoaded) return;
    loadGoogleAnalytics();
    loadPosthog();
    analyticsLoaded = true;
  }

  function shouldReprompt(consent) {
    if (!consent || typeof consent.expiresAt !== "number") return true;
    return Date.now() >= consent.expiresAt;
  }

  // ── Withdrawing consent ("Cookie settings" in every footer) ──
  // What Google Analytics / Google Ads and PostHog leave in the browser after Accept: the _ga,
  // _ga_<id>, _gcl_* and ph_* cookies, _gcl_ls and the ph_* keys in localStorage, the ph_* keys in
  // sessionStorage, and PostHog's __ph_opt_in_out_* flag (cleared too, so a later Accept works again).
  // Google's own GCL_AW_P (set on googleadservices.com after a visit from an ad) is out of reach of
  // the page: only the browser's settings can remove it.
  var ANALYTICS_NAME = /^(_ga($|_)|_gcl_|_gid$|ph_|__ph_)/;

  // A cookie can only be deleted with the domain it was set for: host-only, the host itself, or a
  // parent domain with a leading dot (Google sets _ga on the top domain, e.g. .athensgis.gr).
  function deleteCookie(name) {
    var gone = "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    document.cookie = name + gone;
    var parts = location.hostname.split(".");
    for (var i = 0; i < parts.length - 1; i++) {
      var domain = parts.slice(i).join(".");
      document.cookie = name + gone + "; domain=" + domain;
      document.cookie = name + gone + "; domain=." + domain;
    }
  }

  function clearStorageKeys(storage) {
    try {
      for (var i = storage.length - 1; i >= 0; i--) {
        var key = storage.key(i);
        if (key && ANALYTICS_NAME.test(key)) storage.removeItem(key);
      }
    } catch (e) { }
  }

  function clearAnalyticsData() {
    document.cookie.split(";").forEach(function (pair) {
      var name = pair.split("=")[0].trim();
      if (name && ANALYTICS_NAME.test(name)) deleteCookie(name);
    });
    try { clearStorageKeys(window.localStorage); } catch (e) { }
    try { clearStorageKeys(window.sessionStorage); } catch (e) { }
  }

  // Stops the tools running on this page (Google's documented ga-disable switch, PostHog's
  // opt-out), then removes what they stored.
  function stopAnalytics() {
    window["ga-disable-" + GA_MEASUREMENT_ID] = true;
    var ph = window.posthog;
    if (ph && typeof ph.opt_out_capturing === "function") {
      try {
        ph.opt_out_capturing();
        if (typeof ph.reset === "function") ph.reset();
      } catch (e) { }
    }
    clearAnalyticsData();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var box = document.getElementById("cookie-consent-box");
    var acceptBtn = document.getElementById("cookie-accept-btn");
    var rejectBtn = document.getElementById("cookie-reject-btn");
    if (!box || !acceptBtn || !rejectBtn) return;

    var stored = readStoredConsent();
    if (!stored) {
      var legacy = readLegacyConsent();
      if (legacy) {
        stored = writeConsent(legacy);
      }
    }

    if (stored && shouldReprompt(stored)) {
      clearConsent();
      stored = null;
    }

    // Without an accepted choice, nothing from the analytics tools may stay in the browser. This
    // also catches what PostHog writes back while the page unloads after a Reject (see below).
    if (!stored || stored.status !== "accepted") clearAnalyticsData();

    if (stored && stored.status === "accepted") {
      loadAnalytics();
      box.hidden = true;
    } else if (stored && stored.status === "rejected") {
      box.hidden = true;
    } else {
      box.hidden = false;
    }

    // Keep the cookie box 10px below the announcement box, whatever its height.
    // Falls back to the header offset when the announcement box is absent or not displayed.
    var announcement = document.getElementById("announcement-box");
    function positionBelowAnnouncement() {
      var top = 50;
      if (announcement && !announcement.hidden) {
        var rect = announcement.getBoundingClientRect();
        if (rect.height > 0) top = Math.round(rect.bottom + 10);
      }
      box.style.setProperty("--cookie-top", top + "px");
    }
    positionBelowAnnouncement();
    window.addEventListener("resize", positionBelowAnnouncement);
    if (announcement && window.ResizeObserver) {
      new ResizeObserver(positionBelowAnnouncement).observe(announcement);
    }

    acceptBtn.addEventListener("click", function () {
      writeConsent("accepted");
      box.hidden = true;
      // Stopped on this page by a reject in another tab: start again on a fresh load.
      if (window["ga-disable-" + GA_MEASUREMENT_ID]) {
        location.reload();
        return;
      }
      loadAnalytics();
    });

    // Reject after an earlier Accept: stop the tools, remove what they stored and reload, so
    // nothing that had already started keeps running. A first-time Reject just hides the box.
    rejectBtn.addEventListener("click", function () {
      var before = readStoredConsent();
      var wasAccepted = analyticsLoaded || (before && before.status === "accepted");
      writeConsent("rejected");
      box.hidden = true;
      if (wasAccepted) {
        stopAnalytics();
        location.reload();
      }
    });

    // "Cookie settings" (footer of every page) opens the choices again. The welcome dialog is
    // modal (showModal: everything outside it is inert), so it is closed first.
    function openCookieChoices() {
      var welcome = window.AthensGISWelcome;
      if (welcome && typeof welcome.isOpen === "function" && welcome.isOpen()) welcome.close();
      box.hidden = false;
      acceptBtn.focus();
    }
    window.athensOpenCookieChoices = openCookieChoices;
    var settingsLinks = document.querySelectorAll("[data-cookie-settings]");
    for (var i = 0; i < settingsLinks.length; i++) {
      settingsLinks[i].addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openCookieChoices();
      });
    }

    // The map and the About page share this record. If the choice is made in another tab
    // (the map opens About in a new tab), follow it here: hide the box and, on accept, start
    // analytics; on a reject while they run here, stop them and remove what they stored.
    window.addEventListener("storage", function (e) {
      if (e.key !== STORAGE_KEY) return;
      var changed = readStoredConsent();
      if (!changed || shouldReprompt(changed)) return;
      if (changed.status === "accepted") loadAnalytics();
      else if (analyticsLoaded) stopAnalytics();
      box.hidden = true;
    });
  });
})();

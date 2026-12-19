/* ClickFrame — first-paint language bootstrap.
 * Loaded as an external file in <head> because the server CSP is script-src 'self' (no inline scripts).
 * Priority: ?lang=xx  ->  saved choice (localStorage cf_lang)  ->  browser Accept-Language (navigator.languages)  ->  en
 * Before this patch the page always started in Korean, so visitors from abroad saw Korean first.
 */
(function () {
  var SUPPORTED = ["ko", "en", "ja", "zh", "zh-TW", "es", "pt", "fr", "de", "hi", "id", "vi"];
  function norm(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    var low = s.toLowerCase();
    if (low === "zh-tw" || low === "zh-hk" || low === "zh-mo" || low === "zh-hant") return "zh-TW";
    if (low === "zh" || low === "zh-cn" || low === "zh-sg" || low === "zh-hans") return "zh";
    var base = low.split("-")[0];
    for (var i = 0; i < SUPPORTED.length; i++) {
      var code = SUPPORTED[i];
      if (code.toLowerCase() === low || code.toLowerCase() === base) return code;
    }
    return "";
  }
  var fromUrl = "";
  try { fromUrl = norm(new URLSearchParams(location.search).get("lang")); } catch (e) {}
  var saved = "";
  try { saved = norm(localStorage.getItem("cf_lang")); } catch (e) {}
  var detected = "";
  try {
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""];
    for (var j = 0; j < list.length && !detected; j++) detected = norm(list[j]);
  } catch (e) {}
  var lang = fromUrl || saved || detected || "en";
  if (SUPPORTED.indexOf(lang) === -1) lang = "en";
  window.__CF_INITIAL_LANG__ = lang;
  window.__CF_LANG_FROM_URL__ = Boolean(fromUrl);
  try { document.documentElement.lang = lang; } catch (e) {}
})();

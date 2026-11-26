/* 题名镜 · Title Lens core */

(function (global) {
  "use strict";

  const CROSSREF_API = "https://api.crossref.org/works";
  const OPENALEX_API = "https://api.openalex.org/works";

  const STOPWORDS = new Set([
    "a", "an", "and", "are", "as", "at", "be", "been", "by", "for", "from",
    "in", "into", "is", "it", "its", "of", "on", "or", "that", "the", "their",
    "this", "to", "was", "were", "with", "via", "using", "based", "toward",
    "towards", "we", "our", "you", "your", "all", "can", "do", "does", "how",
    "what", "when", "where", "which", "who", "why",
  ]);

  const WOS_TAGS = new Set([
    "FN", "VR", "PT", "AU", "BA", "BE", "BF", "CA", "GP", "AF", "TI", "SO",
    "SE", "BS", "LA", "DT", "CT", "CY", "CL", "SP", "HO", "DE", "ID", "AB",
    "C1", "RP", "EM", "RI", "OI", "FU", "FX", "CR", "NR", "TC", "Z9", "U1",
    "U2", "PU", "PI", "PA", "SN", "EI", "J9", "JI", "PD", "PY", "VL", "IS",
    "BP", "EP", "AR", "PG", "WC", "SC", "GA", "UT", "OA", "PM", "DA", "D2",
    "EA", "ER", "EF", "SU", "SI", "MA", "BN", "AN", "AA", "CC", "ED", "PS",
    "PN", "CP", "CG", "CS", "DB", "DI", "EY", "ZZ",
  ]);

  const OAI_SELECT = [
    "id", "doi", "display_name", "publication_year", "publication_date",
    "authorships", "primary_location", "cited_by_count", "type", "open_access",
    "biblio", "abstract_inverted_index", "keywords", "topics",
    "locations", "ids",
  ].join(",");

  /* ---------------- General utilities ---------------- */

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/`/g, "&#96;");
  }

  function sanitizeUrl(value) {
    if (!value) return "";
    try {
      const url = new URL(String(value), global.location ? global.location.href : "https://example.org/");
      if (url.protocol === "http:" || url.protocol === "https:") return url.href;
    } catch (_) {}
    return "";
  }

  function stripMarkup(value) {
    let text = String(value == null ? "" : value);
    text = text.replace(/<jats:[^>]*>/gi, " ").replace(/<\/jats:[^>]*>/gi, " ");
    text = text.replace(/<[^>]+>/g, " ");
    return decodeEntities(text).replace(/\s+/g, " ").trim();
  }

  function cleanAbstract(value) {
    const text = stripMarkup(value);
    return text.replace(/^\s*(abstract|summary)\s*[:.\-–]?\s+/i, "").trim();
  }

  let decodeHost = null;
  function decodeEntities(value) {
    let text = String(value == null ? "" : value);
    if (!/[&][a-zA-Z#0-9]+;/.test(text)) return text;
    if (typeof document !== "undefined") {
      if (!decodeHost) decodeHost = document.createElement("textarea");
      decodeHost.innerHTML = text;
      return decodeHost.value;
    }
    return text
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ");
  }

  function normalizeText(value) {
    return String(value == null ? "" : value)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function normIssn(value) {
    const key = String(value == null ? "" : value)
      .toUpperCase()
      .replace(/[^0-9X]/g, "");
    return key.length === 8 ? key : "";
  }

  function normalizeIssns(values) {
    const list = [];
    const push = function (value) {
      String(value == null ? "" : value)
        .split(/[\s,;|/]+/)
        .forEach(function (part) {
          const key = normIssn(part);
          if (key && !list.includes(key)) list.push(key);
        });
    };
    if (Array.isArray(values)) values.forEach(push);
    else push(values);
    return list;
  }

  function formatIssn(value) {
    const key = normIssn(value);
    if (!key) return String(value || "");
    return key.slice(0, 4) + "-" + key.slice(4);
  }

  function normalizeDoi(value) {
    if (!value) return "";
    let doi = String(value).trim();
    doi = doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
    doi = doi.replace(/^doi:\s*/i, "");
    doi = doi.replace(/[.,;]+$/g, "");
    try {
      doi = decodeURIComponent(doi);
    } catch (_) {
      /* keep original */
    }
    return doi.trim();
  }

  function doiKey(value) {
    return normalizeDoi(value).toLowerCase();
  }

  function doiUrl(value) {
    const doi = normalizeDoi(value);
    return doi ? "https://doi.org/" + encodeURI(doi) : "";
  }

  function detectDoi(value) {
    const raw = String(value == null ? "" : value).trim();
    if (!raw) return "";
    let candidate = raw.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "");
    candidate = candidate.trim().replace(/[.,;]+$/g, "");
    return /^10\.\d{4,9}\/\S+$/i.test(candidate) ? normalizeDoi(candidate) : "";
  }

  function formatNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return "—";
    try {
      return new Intl.NumberFormat("zh-CN").format(n);
    } catch (_) {
      return String(n);
    }
  }

  /* ---------------- Fuzzy title scoring ---------------- */

  function levenshtein(a, b, limit) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    if (a.length > b.length) {
      const temp = a;
      a = b;
      b = temp;
    }
    if (b.length - a.length > (limit || Infinity)) return limit || b.length;
    let previous = new Array(a.length + 1);
    let current = new Array(a.length + 1);
    for (let i = 0; i <= a.length; i += 1) previous[i] = i;
    for (let j = 1; j <= b.length; j += 1) {
      current[0] = j;
      let rowMin = current[0];
      const charB = b.charCodeAt(j - 1);
      for (let i = 1; i <= a.length; i += 1) {
        const cost = a.charCodeAt(i - 1) === charB ? 0 : 1;
        current[i] = Math.min(current[i - 1] + 1, previous[i] + 1, previous[i - 1] + cost);
        if (current[i] < rowMin) rowMin = current[i];
      }
      if (limit && rowMin > limit) return limit + 1;
      const temp = previous;
      previous = current;
      current = temp;
    }
    return previous[a.length];
  }

  function tokenSimilarity(a, b) {
    if (a === b) return 1;
    // Years and other bare numbers are strong discriminators: 2020 is not a typo of 2022.
    if (/^\d+$/.test(a) || /^\d+$/.test(b)) return 0;
    const maxLen = Math.max(a.length, b.length);
    const minLen = Math.min(a.length, b.length);
    if (!minLen) return 0;
    if (minLen >= 3 && (a.startsWith(b) || b.startsWith(a)) && minLen / maxLen >= 0.62) {
      return 0.92;
    }
    if (minLen <= 2) return 0;
    const distance = levenshtein(a, b, Math.ceil(maxLen * 0.48));
    if (distance > maxLen * 0.48) return 0;
    const ratio = 1 - distance / maxLen;
    return ratio >= 0.72 ? ratio : ratio * 0.65;
  }

  function tokenWeight(token) {
    if (STOPWORDS.has(token)) return 0.32;
    return Math.min(2.5, 0.7 + Math.sqrt(token.length) * 0.48);
  }

  function diceCoefficient(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return 0;
    const bigrams = new Map();
    for (let i = 0; i < a.length - 1; i += 1) {
      const gram = a.slice(i, i + 2);
      bigrams.set(gram, (bigrams.get(gram) || 0) + 1);
    }
    let overlap = 0;
    for (let j = 0; j < b.length - 1; j += 1) {
      const gram = b.slice(j, j + 2);
      const count = bigrams.get(gram) || 0;
      if (count > 0) {
        overlap += 1;
        bigrams.set(gram, count - 1);
      }
    }
    return (2 * overlap) / (a.length + b.length - 2);
  }

  function scoreTitle(query, title) {
    const q = normalizeText(query);
    const t = normalizeText(title);
    if (!q || !t) return 0;
    if (q === t) return 1;

    let score = 0;
    const isCjk = /[\u3400-\u9fff]/.test(q);
    if (isCjk) {
      const dice = diceCoefficient(q.replace(/\s/g, ""), t.replace(/\s/g, ""));
      const containment = t.includes(q) ? 1 : q.includes(t) ? 0.82 : 0;
      score = 0.67 * dice + 0.33 * containment;
      return Math.max(0, Math.min(1, score));
    }

    const qTokens = q.split(" ");
    const tTokens = t.split(" ");
    let weightSum = 0;
    let matchedSum = 0;
    let missingImportant = 0;
    qTokens.forEach(function (qToken) {
      const weight = tokenWeight(qToken);
      weightSum += weight;
      let best = 0;
      tTokens.forEach(function (tToken) {
        const similarity = tokenSimilarity(qToken, tToken);
        if (similarity > best) best = similarity;
      });
      matchedSum += weight * best;
      if (!STOPWORDS.has(qToken) && qToken.length >= 3 && best < 0.45) missingImportant += 1;
    });
    const coverage = weightSum ? matchedSum / weightSum : 0;

    let titleWeightSum = 0;
    let titleMatchedSum = 0;
    tTokens.forEach(function (tToken) {
      const weight = tokenWeight(tToken);
      titleWeightSum += weight;
      let best = 0;
      qTokens.forEach(function (qToken) {
        const similarity = tokenSimilarity(qToken, tToken);
        if (similarity > best) best = similarity;
      });
      titleMatchedSum += weight * best;
    });
    const precision = titleWeightSum ? titleMatchedSum / titleWeightSum : 0;
    const dice = diceCoefficient(q, t);

    let containment = 0;
    if (t.includes(q)) {
      containment = Math.min(1, 0.55 + (q.length / t.length) * 0.55);
    } else if (q.includes(t)) {
      // A title that is merely a subset of the query is not a complete match.
      containment = Math.min(0.30, (t.length / q.length) * 0.30);
    }

    score = 0.64 * coverage + 0.21 * dice + 0.10 * precision + 0.05 * containment;
    if (missingImportant) score *= Math.pow(0.92, Math.min(3, missingImportant));
    if (score > 0.985 && q.length / t.length > 0.8) score = 1;
    if (/^(faculty opinions recommendation|correction to|erratum|retraction|editorial expression of concern|comment on|reply to)/i.test(String(title || ""))) {
      score *= 0.82;
    }
    return Math.max(0, Math.min(1, score));
  }

  function normalizeUt(value) {
    return String(value || "").toUpperCase().replace(/^(?:WOS|UT):\s*/, "").trim();
  }

  function rankItems(items, query) {
    const trimmed = String(query == null ? "" : query).trim();
    const doiQuery = detectDoi(trimmed);
    const utQuery = normalizeUt(trimmed);
    const hasUtQuery = /^(?:WOS|UT):/i.test(trimmed);
    const ranked = (items || []).map(function (item) {
      let score;
      if (doiQuery) {
        score = doiKey(item.doi) === doiKey(doiQuery) ? 1 : scoreTitle(trimmed, item.title) * 0.45;
      } else if (hasUtQuery) {
        score = normalizeUt(item.ut) === utQuery ? 1 : 0;
      } else if (!trimmed) {
        score = null;
      } else {
        score = scoreTitle(trimmed, item.title);
      }
      return Object.assign({}, item, { matchScore: score });
    });

    if (!trimmed) {
      return ranked.sort(function (a, b) {
        return (Number(b.year) || 0) - (Number(a.year) || 0) || (Number(b.cited) || 0) - (Number(a.cited) || 0);
      });
    }

    if (hasUtQuery) return ranked.filter(function (item) { return item.matchScore === 1; });

    ranked.sort(function (a, b) {
      const scoreDiff = (b.matchScore || 0) - (a.matchScore || 0);
      if (Math.abs(scoreDiff) > 0.0001) return scoreDiff;
      return (Number(b.cited) || 0) - (Number(a.cited) || 0) || (Number(b.year) || 0) - (Number(a.year) || 0);
    });

    const threshold = 0.27;
    const good = ranked.filter(function (item) { return (item.matchScore || 0) >= threshold; });
    if (good.length) return good;
    return ranked.slice(0, 5);
  }

  /* ---------------- Network helpers ---------------- */

  function makeError(message, code, cause) {
    const error = new Error(message);
    error.code = code || "unknown";
    if (cause) error.cause = cause;
    return error;
  }

  async function fetchJson(url, options) {
    const opts = options || {};
    const parentSignal = opts.signal;
    const timeoutMs = opts.timeout || 22000;
    if (parentSignal && parentSignal.aborted) throw makeError("请求已取消。", "aborted");

    const controller = new AbortController();
    let timedOut = false;
    const timer = global.setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = function () { controller.abort(); };
    if (parentSignal) parentSignal.addEventListener("abort", onAbort, { once: true });

    try {
      const response = await fetch(url, {
        method: "GET",
        mode: "cors",
        credentials: "omit",
        cache: opts.cache || "default",
        referrerPolicy: opts.referrerPolicy || "no-referrer",
        headers: Object.assign({ Accept: "application/json" }, opts.headers || {}),
        signal: controller.signal,
      });
      if (!response.ok) {
        let detail = "";
        try {
          const body = await response.json();
          detail = body && (body.message || body.error || body["message-type"]);
        } catch (_) { /* response is not JSON */ }
        throw makeError(
          "接口返回 HTTP " + response.status + (detail ? "：" + detail : ""),
          "http",
        );
      }
      return await response.json();
    } catch (error) {
      if (error && typeof error.code === "string") throw error;
      if (error && error.name === "AbortError") {
        if (parentSignal && parentSignal.aborted) throw makeError("请求已取消。", "aborted");
        if (timedOut) throw makeError("请求超时，请稍后重试。", "timeout");
        throw makeError("请求已取消。", "aborted");
      }
      throw makeError("无法连接在线接口（可能是网络或 CORS 限制）。", "network", error);
    } finally {
      global.clearTimeout(timer);
      if (parentSignal) parentSignal.removeEventListener("abort", onAbort);
    }
  }

  async function fetchDoajJournal(issns, options) {
    const keys = normalizeIssns(issns);
    for (let i = 0; i < keys.length; i += 1) {
      const formatted = keys[i].slice(0, 4) + "-" + keys[i].slice(4);
      const url = "https://doaj.org/api/v4/search/journals/issn:" + encodeURIComponent(formatted);
      const data = await fetchJson(url, Object.assign({}, options, { timeout: 12000, referrerPolicy: "no-referrer" }));
      const results = data && Array.isArray(data.results) ? data.results : [];
      if (data && data.total && results.length) {
        const bib = results[0].bibjson || {};
        const license = Array.isArray(bib.license) && bib.license.length ? bib.license[0].type || "" : "";
        return {
          found: true,
          title: bib.title || "",
          publisher: bib.publisher && bib.publisher.name ? bib.publisher.name : "",
          license: license,
          url: bib.ref && bib.ref.journal ? bib.ref.journal : "",
        };
      }
    }
    return { found: false };
  }

  async function fetchEasyScholarRank(publicationName, secretKey, options) {
    const name = String(publicationName || "").trim();
    const key = String(secretKey || "").trim();
    if (!name || !key) throw makeError("缺少 easyScholar 期刊名或 Key。", "config");
    const url = new URL("https://www.easyscholar.cc/open/getPublicationRank");
    url.searchParams.set("secretKey", key);
    url.searchParams.set("publicationName", name);
    return fetchJson(url.toString(), Object.assign({}, options, {
      timeout: (options && options.timeout) || 15000,
      cache: "no-store",
      referrerPolicy: "no-referrer",
    }));
  }

  async function fetchEuropePmc(doi, options) {
    const clean = normalizeDoi(doi);
    if (!clean) return null;
    const params = new URLSearchParams({
      query: "DOI:" + clean,
      format: "json",
      resultType: "lite",
      pageSize: "1",
    });
    const data = await fetchJson(
      "https://www.ebi.ac.uk/europepmc/webservices/rest/search?" + params.toString(),
      Object.assign({}, options, { timeout: (options && options.timeout) || 45000 })
    );
    const results = data && data.resultList && data.resultList.result;
    const item = Array.isArray(results) && results.length ? results[0] : null;
    if (!item) return null;
    const pmid = String(item.pmid || "").trim();
    return {
      pmid: pmid,
      pmcid: String(item.pmcid || "").trim(),
      cited: Number(item.citedByCount) || 0,
      isOpenAccess: item.isOpenAccess === "Y",
      url: pmid ? "https://europepmc.org/article/MED/" + encodeURIComponent(pmid) : "",
    };
  }

  async function fetchWikidata(doi, issns, options) {
    const clean = normalizeDoi(doi);
    const keys = normalizeIssns(issns || []);
    if (!clean && !keys.length) return null;

    const api = "https://www.wikidata.org/w/api.php";
    const getJson = function (params) {
      params.set("format", "json");
      params.set("origin", "*");
      return fetchJson(api + "?" + params.toString(), Object.assign({}, options, {
        timeout: (options && options.timeout) || 15000,
        headers: { Accept: "application/json" },
      }));
    };
    const searchEntity = async function (statement) {
      const params = new URLSearchParams({
        action: "query",
        list: "search",
        srsearch: statement,
        srlimit: "1",
      });
      const data = await getJson(params);
      const results = data && data.query && data.query.search;
      return Array.isArray(results) && results.length ? results[0].title : "";
    };
    const labelOf = function (entity) {
      if (!entity || !entity.labels) return "";
      const labels = entity.labels;
      return (labels.zh && labels.zh.value) || (labels.en && labels.en.value) || "";
    };
    const claimId = function (entity, property) {
      const claims = entity && entity.claims && entity.claims[property];
      if (!Array.isArray(claims) || !claims.length) return "";
      const main = claims[0].mainsnak;
      return main && main.datavalue && main.datavalue.value && main.datavalue.value.id
        ? main.datavalue.value.id
        : "";
    };
    const getEntities = async function (ids) {
      const params = new URLSearchParams({
        action: "wbgetentities",
        ids: ids.join("|"),
        props: "labels|claims",
        languages: "zh|en",
      });
      const data = await getJson(params);
      return (data && data.entities) || {};
    };

    let paperId = "";
    if (clean) paperId = await searchEntity('haswbstatement:P356=' + clean);
    let entityId = paperId;
    let kind = paperId ? "paper" : "journal";
    if (!entityId && keys.length) {
      for (let i = 0; i < keys.length && !entityId; i += 1) {
        const formatted = keys[i].slice(0, 4) + "-" + keys[i].slice(4);
        entityId = await searchEntity("haswbstatement:P236=" + formatted);
      }
    }
    if (!entityId) return null;
    const entities = await getEntities([entityId]);
    const entity = entities[entityId];
    if (!entity) return null;

    let journalId = kind === "paper" ? claimId(entity, "P1433") : "";
    let journalEntity = null;
    if (journalId) {
      const journalEntities = await getEntities([journalId]);
      journalEntity = journalEntities[journalId] || null;
    }
    return {
      qid: entityId,
      label: labelOf(entity),
      journal: journalEntity ? labelOf(journalEntity) : "",
      url: "https://www.wikidata.org/wiki/" + entityId,
    };
  }

  /* ---------------- Publication dates ---------------- */

  const MONTH_LOOKUP = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12,
  };

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function makeDateInfo(year, month, day) {
    const y = Number(year);
    const m = Number(month);
    const d = Number(day);
    if (!Number.isInteger(y) || y < 1000 || y > 3000) return null;
    if (!Number.isInteger(m) || m < 1 || m > 12) {
      return { iso: String(y), precision: 1, year: y };
    }
    const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (!Number.isInteger(d) || d < 1 || d > maxDay) {
      return { iso: y + "-" + pad2(m), precision: 2, year: y };
    }
    return { iso: y + "-" + pad2(m) + "-" + pad2(d), precision: 3, year: y };
  }

  function dateInfoFromParts(parts) {
    if (!Array.isArray(parts) || !parts[0]) return null;
    return makeDateInfo(parts[0], parts[1], parts[2]);
  }

  function parsePublicationDate(value) {
    const raw = String(value == null ? "" : value).trim().replace(/^[\s,;]+|[\s,;]+$/g, "");
    if (!raw) return null;

    // Full ISO datetime, then exact ISO partial dates (YYYY / YYYY-MM / YYYY-MM-DD).
    let match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
    if (match) return makeDateInfo(match[1], match[2], match[3]);
    match = raw.match(/^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/);
    if (match) return makeDateInfo(match[1], match[2], match[3]);

    // Compact YYYYMMDD.
    match = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (match) return makeDateInfo(match[1], match[2], match[3]);

    const cleaned = raw.replace(/,/g, " ").replace(/\s+/g, " ").trim();

    // 15 JUL 2021 / 15 July 2021
    match = cleaned.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s./-]+([A-Za-z]{3,9})[\s./-]+(\d{4})$/i);
    if (match) {
      const month = MONTH_LOOKUP[match[2].toLowerCase()];
      if (month) return makeDateInfo(match[3], month, match[1]);
    }

    // JUL 15 2021 / JUL 15, 2021
    match = cleaned.match(/^([A-Za-z]{3,9})[\s./-]+(\d{1,2})(?:st|nd|rd|th)?[\s./-]+(\d{4})$/i);
    if (match) {
      const month = MONTH_LOOKUP[match[1].toLowerCase()];
      if (month) return makeDateInfo(match[3], month, match[2]);
    }

    // JUL 2021
    match = cleaned.match(/^([A-Za-z]{3,9})[\s./-]+(\d{4})$/i);
    if (match) {
      const month = MONTH_LOOKUP[match[1].toLowerCase()];
      if (month) return makeDateInfo(match[2], month, null);
    }

    // 2021 JUL 15 / 2021 JUL
    match = cleaned.match(/^(\d{4})[\s./-]+([A-Za-z]{3,9})(?:[\s./-]+(\d{1,2}))?$/i);
    if (match) {
      const month = MONTH_LOOKUP[match[2].toLowerCase()];
      if (month) return makeDateInfo(match[1], month, match[3]);
    }

    // A bare year as a final fallback.
    match = cleaned.match(/^(\d{4})$/);
    if (match) return makeDateInfo(match[1], null, null);

    return null;
  }

  function pickDateCandidate(candidates) {
    let best = null;
    candidates.forEach(function (candidate) {
      if (!candidate || !candidate.info) return;
      if (!best ||
          candidate.info.precision > best.info.precision ||
          (candidate.info.precision === best.info.precision && candidate.priority < best.priority)) {
        best = candidate;
      }
    });
    return best;
  }

  function crossrefYear(item) {
    const candidates = [item["published-online"], item["published-print"], item.issued, item.published, item.created];
    for (let i = 0; i < candidates.length; i += 1) {
      const parts = candidates[i] && candidates[i]["date-parts"];
      if (Array.isArray(parts) && Array.isArray(parts[0]) && parts[0][0]) return Number(parts[0][0]);
    }
    return null;
  }

  function extractCrossrefDates(item) {
    const online = dateInfoFromParts(item["published-online"] && item["published-online"]["date-parts"] && item["published-online"]["date-parts"][0]);
    const print = dateInfoFromParts(item["published-print"] && item["published-print"]["date-parts"] && item["published-print"]["date-parts"][0]);
    const issued = dateInfoFromParts(item.issued && item.issued["date-parts"] && item.issued["date-parts"][0]) ||
      dateInfoFromParts(item.published && item.published["date-parts"] && item.published["date-parts"][0]);

    const candidates = [];
    if (issued) candidates.push({ info: issued, priority: 2, kind: "issued", label: "题录日期" });
    if (print) candidates.push({ info: print, priority: 1, kind: "print", label: "纸刊出版" });
    if (online) candidates.push({ info: online, priority: 0, kind: "online", label: "在线发表" });
    const primary = pickDateCandidate(candidates);

    return {
      primary: primary ? {
        iso: primary.info.iso,
        precision: primary.info.precision,
        year: primary.info.year,
        kind: primary.kind,
        label: primary.label,
      } : null,
      online: online ? { iso: online.iso, precision: online.precision } : null,
      print: print ? { iso: print.iso, precision: print.precision } : null,
      year: primary ? primary.info.year : crossrefYear(item),
    };
  }

  function mergePublicationDates(target, incoming) {
    if (!target || !incoming) return;
    const targetPrecision = Number(target.publicationDatePrecision) || 0;
    const incomingPrecision = Number(incoming.publicationDatePrecision) || 0;
    if (incoming.publicationDate && (!target.publicationDate || incomingPrecision > targetPrecision)) {
      target.publicationDate = incoming.publicationDate;
      target.publicationDatePrecision = incomingPrecision;
      target.publicationDateKind = incoming.publicationDateKind || "";
    }
    if (!target.onlineDate && incoming.onlineDate) target.onlineDate = incoming.onlineDate;
    if (!target.printDate && incoming.printDate) target.printDate = incoming.printDate;
    if (!target.earlyAccessDate && incoming.earlyAccessDate) target.earlyAccessDate = incoming.earlyAccessDate;
  }

  function extractAcceptanceDate(work) {
    if (!work || !Array.isArray(work.assertion)) return null;
    const candidates = [];
    work.assertion.forEach(function (assertion) {
      if (!assertion || !assertion.value) return;
      const text = normalizeText(String(assertion.name || "") + " " + String(assertion.label || ""));
      if (!/(^|\s)accept(ed|ance)(\s|$)/.test(text)) return;
      // "Accepted manuscript online" is a publication/version date, not the
      // editorial acceptance decision. Do not mislabel it as acceptance.
      if (/(online|manuscript|revision|revised|received|published)/.test(text)) return;
      const info = parsePublicationDate(assertion.value);
      if (!info) return;
      candidates.push({
        date: info.iso,
        precision: info.precision,
        label: String(assertion.label || assertion.name || "Accepted"),
      });
    });
    if (!candidates.length) return null;
    candidates.sort(function (a, b) {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.precision - a.precision;
    });
    return candidates[0];
  }

  const acceptanceCache = new Map();

  async function fetchAcceptanceDate(doi, options) {
    const opts = options || {};
    const key = doiKey(doi);
    if (!key) return null;
    if (acceptanceCache.has(key)) return acceptanceCache.get(key);

    // The singular /works/{doi} route does not support `select`; the list
    // route does, so this stays small even for records with references.
    const params = new URLSearchParams({
      filter: "doi:" + normalizeDoi(doi),
      rows: "1",
      select: "DOI,assertion",
    });
    const data = await fetchJson(CROSSREF_API + "?" + params.toString(), {
      signal: opts.signal,
      timeout: 16000,
    });
    const items = (data && data.message && data.message.items) || [];
    const match = items.find(function (item) { return doiKey(item.DOI) === key; }) || null;
    const parsed = match ? extractAcceptanceDate(match) : null;
    acceptanceCache.set(key, parsed);
    return parsed;
  }

  /* ---------------- Crossref ---------------- */

  function normalizeCrossrefAuthors(item) {
    const authors = Array.isArray(item.author) ? item.author : [];
    return authors.map(function (author, index) {
      const given = String(author.given || "").trim();
      const family = String(author.family || "").trim();
      let name = [given, family].filter(Boolean).join(" ").trim();
      if (!name) name = String(author.name || "").trim();
      const affiliations = Array.isArray(author.affiliation)
        ? author.affiliation.map(function (aff) { return String((aff && aff.name) || "").trim(); }).filter(Boolean)
        : [];
      return {
        name: name,
        given: given,
        family: family,
        position: author.sequence === "first" || index === 0 ? "first" : "additional",
        isFirst: index === 0,
        isCorresponding: false,
        affiliations: Array.from(new Set(affiliations)),
        countries: [],
        orcid: String(author.ORCID || "").replace(/^https?:\/\/orcid\.org\//i, "").trim(),
        email: "",
      };
    }).filter(function (author) { return author.name; });
  }

  function normalizeCrossrefItem(item) {
    if (!item) return null;
    const title = stripMarkup(Array.isArray(item.title) ? item.title[0] : item.title);
    if (!title) return null;
    const journal = stripMarkup(
      Array.isArray(item["container-title"]) ? item["container-title"][0] : item["container-title"],
    );
    const issns = normalizeIssns(item.ISSN || []);
    const doi = normalizeDoi(item.DOI);
    const dates = extractCrossrefDates(item);
    const year = dates.year || crossrefYear(item);
    const primary = dates.primary || (year ? {
      iso: String(year),
      precision: 1,
      year: year,
      kind: "year",
      label: "出版年份",
    } : null);
    return {
      id: doi ? "doi:" + doiKey(doi) : "crossref:" + normalizeText(title).slice(0, 100) + ":" + (year || ""),
      source: "crossref",
      sources: ["Crossref"],
      doi: doi,
      title: title,
      authors: normalizeCrossrefAuthors(item),
      journal: journal,
      issns: issns,
      year: year,
      publicationDate: primary ? primary.iso : "",
      publicationDatePrecision: primary ? primary.precision : 0,
      publicationDateKind: primary ? primary.kind : "",
      onlineDate: dates.online ? dates.online.iso : "",
      printDate: dates.print ? dates.print.iso : "",
      cited: Number(item["is-referenced-by-count"]) || 0,
      citationSource: "Crossref",
      publisher: String(item.publisher || "").trim(),
      abstract: item.abstract ? cleanAbstract(item.abstract) : "",
      volume: String(item.volume || "").trim(),
      issue: String(item.issue || "").trim(),
      page: String(item.page || "").trim(),
      url: sanitizeUrl(item.URL) || doiUrl(doi),
      type: String(item.type || ""),
      topics: [],
      keywords: Array.isArray(item.subject) ? item.subject.slice(0, 8) : [],
      oaStatus: "",
      oaUrl: "",
      isWos: false,
    };
  }

  async function fetchCrossrefTitle(query, signal) {
    const select = [
      "DOI", "title", "author", "container-title", "short-container-title", "ISSN",
      "issued", "published-print", "published-online", "is-referenced-by-count",
      "type", "publisher", "abstract", "volume", "issue", "page", "URL", "subject",
    ].join(",");
    const params = new URLSearchParams({
      "query.title": query,
      rows: "32",
      select: select,
    });
    const data = await fetchJson(CROSSREF_API + "?" + params.toString(), { signal: signal });
    const items = (data && data.message && data.message.items) || [];
    return items.map(normalizeCrossrefItem).filter(Boolean);
  }

  async function fetchCrossrefDoi(doi, signal) {
    const data = await fetchJson(CROSSREF_API + "/" + encodeURIComponent(doi), { signal: signal });
    return normalizeCrossrefItem(data && data.message);
  }

  /* ---------------- OpenAlex ---------------- */

  function reconstructAbstract(inverted) {
    if (!inverted || typeof inverted !== "object") return "";
    const pairs = [];
    Object.keys(inverted).forEach(function (word) {
      const positions = Array.isArray(inverted[word]) ? inverted[word] : [];
      positions.forEach(function (pos) { pairs.push([Number(pos), word]); });
    });
    pairs.sort(function (a, b) { return a[0] - b[0]; });
    return pairs.map(function (pair) { return pair[1]; }).join(" ").replace(/\s+([,.;:!?])/g, "$1").trim();
  }

  function openAlexAuthors(work) {
    const authorships = Array.isArray(work.authorships) ? work.authorships : [];
    return authorships.map(function (authorship, index) {
      const author = authorship.author || {};
      const name = String(author.display_name || authorship.raw_author_name || "").trim();
      let family = "";
      let given = "";
      if (name.includes(",")) {
        const pieces = name.split(",");
        family = pieces[0].trim();
        given = pieces.slice(1).join(",").trim();
      } else {
        const pieces = name.split(/\s+/).filter(Boolean);
        family = pieces.length ? pieces[pieces.length - 1] : "";
        given = pieces.slice(0, -1).join(" ");
      }
      const institutions = Array.isArray(authorship.institutions) ? authorship.institutions : [];
      const rawAffiliations = Array.isArray(authorship.raw_affiliation_strings)
        ? authorship.raw_affiliation_strings.filter(Boolean)
        : [];
      const affiliations = [];
      institutions.forEach(function (institution) {
        const label = String(institution.display_name || "").trim();
        if (label && !affiliations.includes(label)) affiliations.push(label);
      });
      if (!affiliations.length) {
        rawAffiliations.forEach(function (aff) {
          const label = String(aff || "").trim();
          if (label && !affiliations.includes(label)) affiliations.push(label);
        });
      }
      const countries = Array.from(new Set(
        (Array.isArray(authorship.countries) ? authorship.countries : [])
          .concat(institutions.map(function (inst) { return inst.country_code; }))
          .filter(Boolean),
      ));
      return {
        name: name,
        given: given,
        family: family,
        position: authorship.author_position === "first" || index === 0 ? "first" : "additional",
        isFirst: index === 0,
        isCorresponding: authorship.is_corresponding === true,
        affiliations: affiliations.slice(0, 4),
        rawAffiliations: rawAffiliations.slice(0, 2),
        countries: countries,
        orcid: String(author.orcid || "").replace(/^https?:\/\/orcid\.org\//i, "").trim(),
        email: "",
      };
    }).filter(function (author) { return author.name; });
  }

  function normalizeOpenAlexWork(work) {
    if (!work) return null;
    const title = stripMarkup(work.display_name || work.title);
    if (!title) return null;
    const source = work.primary_location && work.primary_location.source;
    const sourceIssns = source ? [source.issn_l].concat(Array.isArray(source.issn) ? source.issn : []) : [];
    const doi = normalizeDoi(work.doi);
    const ids = work.ids || {};
    const pmidMatch = String(ids.pmid || "").match(/(\d+)\s*$/);
    const pmcidMatch = String(ids.pmcid || "").match(/(?:PMC)?(\d+)\s*$/i);
    const biblio = work.biblio || {};
    const pages = [biblio.first_page, biblio.last_page].filter(Boolean).join("-");
    const topics = Array.isArray(work.topics) ? work.topics.slice(0, 5).map(function (topic) {
      return {
        name: String(topic.display_name || "").trim(),
        subfield: String((topic.subfield && topic.subfield.display_name) || "").trim(),
        field: String((topic.field && topic.field.display_name) || "").trim(),
        domain: String((topic.domain && topic.domain.display_name) || "").trim(),
      };
    }).filter(function (topic) { return topic.name; }) : [];
    const keywords = Array.isArray(work.keywords)
      ? work.keywords.map(function (keyword) { return String(keyword.display_name || "").trim(); }).filter(Boolean).slice(0, 8)
      : [];
    const oa = work.open_access || {};
    const locations = Array.isArray(work.locations) ? work.locations : [];
    const oaLocation = locations.find(function (loc) {
      return loc && (loc.is_oa || loc.pdf_url) && (loc.pdf_url || loc.landing_page_url);
    }) || (work.best_oa_location || null);
    const oaUrl = sanitizeUrl(
      (oaLocation && (oaLocation.pdf_url || oaLocation.landing_page_url)) ||
      (work.primary_location && work.primary_location.pdf_url) ||
      "",
    );
    const parsedDate = parsePublicationDate(work.publication_date);
    const dateYear = parsedDate ? parsedDate.year : (Number(work.publication_year) || null);
    const primaryDate = parsedDate || (dateYear ? makeDateInfo(dateYear, null, null) : null);
    return {
      id: doi ? "doi:" + doiKey(doi) : String(work.id || "") || "openalex:" + normalizeText(title).slice(0, 100),
      source: "openalex",
      sources: ["OpenAlex"],
      doi: doi,
      title: title,
      authors: openAlexAuthors(work),
      journal: String((source && source.display_name) || "").trim(),
      issns: normalizeIssns(sourceIssns),
      pmid: pmidMatch ? pmidMatch[1] : "",
      pmcid: pmcidMatch ? "PMC" + pmcidMatch[1] : "",
      year: dateYear,
      publicationDate: primaryDate ? primaryDate.iso : "",
      publicationDatePrecision: primaryDate ? primaryDate.precision : 0,
      publicationDateKind: primaryDate ? (parsedDate ? "openalex" : "year") : "",
      onlineDate: "",
      printDate: "",
      earlyAccessDate: "",
      cited: Number(work.cited_by_count) || 0,
      citationSource: "OpenAlex",
      publisher: String((source && source.host_organization_name) || "").trim(),
      abstract: cleanAbstract(reconstructAbstract(work.abstract_inverted_index)),
      volume: String(biblio.volume || "").trim(),
      issue: String(biblio.issue || "").trim(),
      page: pages,
      url: doiUrl(doi),
      type: String(work.type || ""),
      topics: topics,
      keywords: keywords,
      oaStatus: String(oa.oa_status || "").trim(),
      oaUrl: oaUrl,
      isWos: false,
    };
  }

  async function fetchOpenAlexTitleSearch(query, signal) {
    const params = new URLSearchParams({
      filter: "title.search:" + query,
      "per-page": "24",
      select: OAI_SELECT,
    });
    const data = await fetchJson(OPENALEX_API + "?" + params.toString(), { signal: signal, timeout: 14000 });
    return ((data && data.results) || []).map(normalizeOpenAlexWork).filter(Boolean);
  }

  async function fetchOpenAlexDoiBatch(dois, signal) {
    const unique = Array.from(new Set(dois.map(normalizeDoi).filter(Boolean))).slice(0, 16);
    if (!unique.length) return [];
    const filter = "doi:" + unique.map(function (doi) { return "https://doi.org/" + doi; }).join("|");
    const params = new URLSearchParams({
      filter: filter,
      "per-page": "25",
      select: OAI_SELECT,
    });
    const data = await fetchJson(OPENALEX_API + "?" + params.toString(), { signal: signal, timeout: 26000 });
    return ((data && data.results) || []).map(normalizeOpenAlexWork).filter(Boolean);
  }

  /* ---------------- Candidate merging & search ---------------- */

  function mergeTwoItems(base, incoming) {
    if (!base) return incoming;
    const merged = Object.assign({}, base);
    const sources = new Set([].concat(base.sources || [], incoming.sources || []));
    merged.sources = Array.from(sources);
    merged.source = base.source === "crossref" || base.source === "wos" ? base.source : incoming.source;

    if (!merged.doi && incoming.doi) merged.doi = incoming.doi;
    if (!merged.pmid && incoming.pmid) merged.pmid = incoming.pmid;
    if (!merged.pmcid && incoming.pmcid) merged.pmcid = incoming.pmcid;
    if ((!merged.title || merged.title.length < 8) && incoming.title) merged.title = incoming.title;
    if (!merged.journal && incoming.journal) merged.journal = incoming.journal;
    if (!merged.publisher && incoming.publisher) merged.publisher = incoming.publisher;
    if (!merged.abstract && incoming.abstract) merged.abstract = incoming.abstract;
    if (!merged.volume && incoming.volume) merged.volume = incoming.volume;
    if (!merged.issue && incoming.issue) merged.issue = incoming.issue;
    if (!merged.page && incoming.page) merged.page = incoming.page;
    mergePublicationDates(merged, incoming);
    if (!merged.year && incoming.year) merged.year = incoming.year;
    if (!merged.type && incoming.type) merged.type = incoming.type;
    if (!merged.oaStatus && incoming.oaStatus) merged.oaStatus = incoming.oaStatus;
    if (!merged.oaUrl && incoming.oaUrl) merged.oaUrl = incoming.oaUrl;
    if (!merged.url && incoming.url) merged.url = incoming.url;
    if ((!merged.keywords || !merged.keywords.length) && incoming.keywords && incoming.keywords.length) {
      merged.keywords = incoming.keywords;
    }
    if ((!merged.topics || !merged.topics.length) && incoming.topics && incoming.topics.length) {
      merged.topics = incoming.topics;
    }
    merged.issns = Array.from(new Set([].concat(base.issns || [], incoming.issns || [])));
    if ((!merged.authors || merged.authors.length < (incoming.authors || []).length) && incoming.authors) {
      merged.authors = incoming.authors;
    } else if (merged.authors && incoming.authors && merged.authors.length === incoming.authors.length) {
      merged.authors = merged.authors.map(function (author, index) {
        const other = incoming.authors[index] || {};
        return Object.assign({}, author, {
          isCorresponding: author.isCorresponding || other.isCorresponding,
          affiliations: (author.affiliations && author.affiliations.length) ? author.affiliations : (other.affiliations || []),
          orcid: author.orcid || other.orcid || "",
          email: author.email || other.email || "",
        });
      });
    }
    if (incoming.source === "openalex") {
      merged.cited = incoming.cited;
      merged.citationSource = incoming.citationSource;
      if (merged.authors && incoming.authors && incoming.authors.length >= merged.authors.length) {
        merged.authors = incoming.authors;
      }
    }
    if (base.source === "openalex" && incoming.source === "crossref") {
      if (base.abstract) merged.abstract = base.abstract;
      if (base.authors && base.authors.length) merged.authors = base.authors;
      merged.cited = base.cited;
      merged.citationSource = base.citationSource;
    }
    return merged;
  }

  function mergeCandidates(lists) {
    const merged = [];
    const doiMap = new Map();
    const titleMap = new Map();
    lists.forEach(function (list) {
      (list || []).forEach(function (item) {
        if (!item || !item.title) return;
        const dKey = doiKey(item.doi);
        const tKey = normalizeText(item.title);
        let existing = dKey ? doiMap.get(dKey) : null;
        if (!existing && tKey) {
          // Dedupe by title only when the DOI does not prove these are different works.
          const sameTitle = titleMap.get(tKey) || [];
          existing = sameTitle.find(function (other) {
            if (!dKey || !other.doi) return true;
            return doiKey(other.doi) === dKey;
          }) || null;
        }
        if (existing) {
          // Mutate in place so the DOI/title indexes keep pointing at the merged object.
          Object.assign(existing, mergeTwoItems(existing, item));
        } else {
          existing = Object.assign({}, item);
          merged.push(existing);
        }
        if (dKey) doiMap.set(dKey, existing);
        if (tKey) {
          const bucket = titleMap.get(tKey) || [];
          if (!bucket.includes(existing)) bucket.push(existing);
          titleMap.set(tKey, bucket);
        }
      });
    });
    return merged;
  }

  function candidateScore(item, query) {
    if (!item || !item.title) return 0;
    return scoreTitle(query, item.title);
  }

  function collapseExactDuplicates(items) {
    const groups = new Map();
    (items || []).forEach(function (item) {
      if (!item || !item.title) return;
      const key = normalizeText(item.title);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    const out = [];
    groups.forEach(function (group) {
      if (group.length === 1) {
        out.push(group[0]);
        return;
      }
      group.sort(function (a, b) {
        const aYear = Number(a.year) || 9999;
        const bYear = Number(b.year) || 9999;
        const yearGap = Math.abs(aYear - bYear);
        // A substantially earlier record with the same title is normally the
        // original; a later reprint should not displace it.
        if (yearGap >= 2) return aYear - bYear;
        const aCrossref = (a.source === "crossref" || (a.sources || []).includes("Crossref")) ? 1 : 0;
        const bCrossref = (b.source === "crossref" || (b.sources || []).includes("Crossref")) ? 1 : 0;
        // For near-contemporaneous duplicates, prefer publisher-deposited metadata.
        return bCrossref - aCrossref ||
          (Number(b.cited) || 0) - (Number(a.cited) || 0) ||
          (b.authors ? b.authors.length : 0) - (a.authors ? a.authors.length : 0) ||
          (b.doi ? 1 : 0) - (a.doi ? 1 : 0);
      });
      const best = Object.assign({}, group[0]);
      const sources = new Set();
      group.forEach(function (item) {
        (item.sources || []).forEach(function (source) { sources.add(source); });
      });
      // Keep the canonical DOI/authors, but fill bibliographic blanks from duplicates.
      group.slice(1).forEach(function (other) {
        mergePublicationDates(best, other);
        ["journal", "publisher", "abstract", "volume", "issue", "page", "oaStatus", "oaUrl", "url"].forEach(function (field) {
          if (!best[field] && other[field]) best[field] = other[field];
        });
        if (!best.year && other.year) best.year = other.year;
        if ((!best.issns || !best.issns.length) && other.issns) best.issns = other.issns;
        if ((!best.topics || !best.topics.length) && other.topics) best.topics = other.topics;
        if ((!best.keywords || !best.keywords.length) && other.keywords) best.keywords = other.keywords;
      });
      best.sources = Array.from(sources);
      out.push(best);
    });
    return out;
  }

  async function openAlexFallbackSearch(query, signal) {
    const params = new URLSearchParams({
      search: query,
      "per-page": "20",
      select: OAI_SELECT,
    });
    let firstError = null;
    try {
      const data = await fetchJson(OPENALEX_API + "?" + params.toString(), { signal: signal, timeout: 14000 });
      const results = ((data && data.results) || []).map(normalizeOpenAlexWork).filter(Boolean);
      if (results.length) return results;
    } catch (error) {
      if (error && error.code === "aborted") throw error;
      firstError = error;
    }
    try {
      return await fetchOpenAlexTitleSearch(query, signal);
    } catch (error) {
      if (error && error.code === "aborted") throw error;
      if (firstError) throw makeError("OpenAlex 检索请求失败。", "network", firstError);
      return [];
    }
  }

  async function enrichWithOpenAlex(items, signal) {
    const dois = items.map(function (item) { return item.doi; }).filter(Boolean);
    if (!dois.length) return { items: items, count: 0 };
    let enriched = [];
    try {
      enriched = await fetchOpenAlexDoiBatch(dois, signal);
    } catch (error) {
      if (error && error.code === "aborted") throw error;
      return { items: items, count: 0, failed: true };
    }
    if (!enriched.length) return { items: items, count: 0, failed: true };
    const map = new Map();
    enriched.forEach(function (item) { if (item.doi) map.set(doiKey(item.doi), item); });
    let count = 0;
    const merged = items.map(function (item) {
      const match = item.doi && map.get(doiKey(item.doi));
      if (!match) return item;
      count += 1;
      return mergeTwoItems(item, match);
    });
    return { items: merged, count: count, failed: false };
  }

  async function searchKeyword(query, options) {
    const opts = options || {};
    const trimmed = String(query == null ? "" : query).trim();
    if (!trimmed) return { results: [], meta: { query: "", keyword: true } };
    const started = Date.now();
    const params = new URLSearchParams({
      search: trimmed,
      "per-page": "30",
      select: OAI_SELECT,
    });
    const data = await fetchJson(OPENALEX_API + "?" + params.toString(), {
      signal: opts.signal,
      timeout: 18000,
    });
    const results = collapseExactDuplicates(
      ((data && data.results) || []).map(normalizeOpenAlexWork).filter(Boolean)
    ).map(function (item, index) {
      return Object.assign({}, item, { matchScore: 1 - index * 0.01 });
    });
    return {
      results: results,
      meta: { query: trimmed, keyword: true, elapsedMs: Date.now() - started },
    };
  }

  async function searchOnline(query, options) {
    const opts = options || {};
    const signal = opts.signal;
    const started = Date.now();
    const trimmed = String(query == null ? "" : query).trim();
    if (!trimmed) throw makeError("请输入论文标题。", "empty");
    const directDoi = detectDoi(trimmed);

    let crossrefItems = [];
    let crossrefError = null;
    let openAlexFallback = false;
    let openAlexTried = false;
    let openAlexError = null;

    if (directDoi) {
      try {
        const item = await fetchCrossrefDoi(directDoi, signal);
        if (item) crossrefItems.push(item);
      } catch (error) {
        if (error && error.code === "aborted") throw error;
        crossrefError = error;
      }
    } else {
      try {
        crossrefItems = await fetchCrossrefTitle(trimmed, signal);
      } catch (error) {
        if (error && error.code === "aborted") throw error;
        crossrefError = error;
      }
    }

    let candidates = crossrefItems.map(function (item) { return Object.assign({}, item); });
    const bestCrossref = crossrefItems.reduce(function (max, item) {
      return Math.max(max, candidateScore(item, trimmed));
    }, 0);

    if (!directDoi && (candidates.length < 4 || bestCrossref < 0.90)) {
      openAlexTried = true;
      try {
        const fallback = await openAlexFallbackSearch(trimmed, signal);
        if (fallback.length) {
          openAlexFallback = true;
          candidates = mergeCandidates([candidates, fallback]);
        }
      } catch (error) {
        if (error && error.code === "aborted") throw error;
        openAlexError = error;
      }
    }

    if (!candidates.length && directDoi) {
      openAlexTried = true;
      try {
        const direct = await fetchOpenAlexDoiBatch([directDoi], signal);
        if (direct.length) {
          candidates = direct;
          openAlexFallback = true;
        }
      } catch (error) {
        if (error && error.code === "aborted") throw error;
        openAlexError = error;
      }
    }

    if (!candidates.length) {
      if (crossrefError && (!openAlexTried || openAlexError)) {
        throw makeError(
          "在线题录接口暂时不可用。请检查网络后重试，或导入 WoS 导出文件继续。",
          "network",
          crossrefError,
        );
      }
      return {
        results: [],
        meta: {
          query: trimmed,
          directDoi: directDoi,
          crossrefCount: crossrefItems.length,
          openAlexFallback: openAlexFallback,
          enriched: 0,
          lowConfidence: true,
          elapsedMs: Date.now() - started,
        },
      };
    }

    candidates = collapseExactDuplicates(mergeCandidates([candidates]));
    // Crossref returns "Faculty Opinions recommendation of …" clones for many papers.
    // Drop them when real candidates exist; otherwise they crowd out the primary record.
    const withoutRecommendations = candidates.filter(function (item) {
      return !/^faculty opinions recommendation/i.test(item.title || "");
    });
    if (withoutRecommendations.length >= 3) candidates = withoutRecommendations;
    candidates = candidates.map(function (item) {
      const score = directDoi
        ? (doiKey(item.doi) === doiKey(directDoi) ? 1 : 0.2)
        : candidateScore(item, trimmed);
      return Object.assign({}, item, { matchScore: score });
    });
    candidates.sort(function (a, b) {
      return (b.matchScore || 0) - (a.matchScore || 0) ||
        (Number(b.cited) || 0) - (Number(a.cited) || 0) ||
        (Number(b.year) || 0) - (Number(a.year) || 0);
    });
    const threshold = directDoi ? 0 : 0.25;
    let shortlist = candidates.filter(function (item) { return (item.matchScore || 0) >= threshold; }).slice(0, 16);
    if (!shortlist.length) shortlist = candidates.slice(0, 8);

    const enrichment = await enrichWithOpenAlex(shortlist, signal);
    let results = collapseExactDuplicates(enrichment.items);

    results.sort(function (a, b) {
      const scoreA = directDoi ? (doiKey(a.doi) === doiKey(directDoi) ? 1 : 0.2) : scoreTitle(trimmed, a.title);
      const scoreB = directDoi ? (doiKey(b.doi) === doiKey(directDoi) ? 1 : 0.2) : scoreTitle(trimmed, b.title);
      a.matchScore = scoreA;
      b.matchScore = scoreB;
      return scoreB - scoreA ||
        (Number(b.cited) || 0) - (Number(a.cited) || 0) ||
        (Number(b.year) || 0) - (Number(a.year) || 0);
    });

    const lowConfidence = !directDoi && results.length > 0 && (results[0].matchScore || 0) < 0.52;
    return {
      results: results,
      meta: {
        query: trimmed,
        directDoi: directDoi,
        crossrefCount: crossrefItems.length,
        openAlexFallback: openAlexFallback,
        enriched: enrichment.count || 0,
        enrichmentFailed: !!enrichment.failed,
        lowConfidence: lowConfidence,
        elapsedMs: Date.now() - started,
      },
    };
  }

  /* ---------------- WoS export parsing ---------------- */

  function cleanWosValue(value) {
    return String(value == null ? "" : value)
      .replace(/\u0000/g, "")
      .replace(/[ \t]+/g, " ")
      .replace(/\s*\n\s*/g, " ")
      .trim();
  }

  function wosLines(fields, tag) {
    const values = fields[tag];
    if (!Array.isArray(values)) return [];
    const lines = [];
    values.forEach(function (value) {
      String(value || "").split(/\n/).forEach(function (line) {
        const clean = line.replace(/\s+/g, " ").trim();
        if (clean) lines.push(clean);
      });
    });
    return lines;
  }

  function wosFirst(fields, tag) {
    const lines = wosLines(fields, tag);
    return lines.length ? lines[0] : "";
  }

  function splitWosList(value) {
    return String(value || "")
      .split(/\s*;\s*/)
      .map(function (part) { return part.trim(); })
      .filter(Boolean);
  }

  function wosDisplayName(raw) {
    const value = String(raw || "").trim();
    const match = value.match(/^([^,]+),\s*(.+)$/);
    if (!match) return value;
    return (match[2] + " " + match[1]).replace(/\s+/g, " ").trim();
  }

  function wosFamilyName(raw) {
    const value = String(raw || "").trim();
    const match = value.match(/^([^,]+),/);
    return (match ? match[1] : value.split(/\s+/).slice(-1)[0] || "").trim();
  }

  function parseWosAuthor(raw, index) {
    const name = wosDisplayName(raw);
    const match = String(raw || "").match(/^([^,]+),\s*(.+)$/);
    return {
      name: name,
      raw: raw,
      given: match ? match[2].trim() : "",
      family: wosFamilyName(raw),
      position: index === 0 ? "first" : "additional",
      isFirst: index === 0,
      isCorresponding: false,
      affiliations: [],
      countries: [],
      orcid: "",
      email: "",
    };
  }

  function authorNameMatches(text, author) {
    const haystack = normalizeText(text);
    if (!haystack) return false;
    const candidates = [author.raw, author.name, author.family]
      .map(normalizeText)
      .filter(function (value) { return value && value.length >= 2; });
    return candidates.some(function (candidate) { return haystack.includes(candidate); });
  }

  function parseWosRecord(fields) {
    const title = cleanWosValue(wosLines(fields, "TI").join(" "));
    if (!title) return null;
    const journal = cleanWosValue(wosLines(fields, "SO").join(" "));
    const af = wosLines(fields, "AF");
    const au = wosLines(fields, "AU");
    const authorSource = af.length >= au.length && af.length ? af : au;
    const authors = [];
    const seenAuthors = new Set();
    authorSource.forEach(function (raw) {
      const clean = raw.replace(/;\s*$/, "").trim();
      if (!clean) return;
      clean.split(/\s*;\s*(?=[^,]+,\s*[^,]+$)/).forEach(function (part) {
        const normalized = normalizeText(part);
        if (!normalized || seenAuthors.has(normalized)) return;
        seenAuthors.add(normalized);
        authors.push(parseWosAuthor(part, authors.length));
      });
    });

    const c1Lines = wosLines(fields, "C1");
    const globalAffiliations = [];
    const bracketGroups = [];
    c1Lines.forEach(function (line) {
      const regex = /\[([^\]]+)\]\s*([^[]*)/g;
      let match;
      let matchedAny = false;
      while ((match = regex.exec(line)) !== null) {
        matchedAny = true;
        const names = match[1].split(/\s*;\s*/).map(function (name) { return name.trim(); }).filter(Boolean);
        const affiliation = match[2].replace(/^[\s,;]+|[\s,;]+$/g, "").replace(/\s+/g, " ").trim();
        if (affiliation) bracketGroups.push({ names: names, affiliation: affiliation });
      }
      if (!matchedAny) {
        const clean = line.replace(/^[\s,;]+|[\s,;]+$/g, "").trim();
        if (clean && !globalAffiliations.includes(clean)) globalAffiliations.push(clean);
      }
    });

    bracketGroups.forEach(function (group) {
      group.names.forEach(function (name) {
        authors.forEach(function (author) {
          if (authorNameMatches(name, author) || normalizeText(name) === normalizeText(author.raw)) {
            if (!author.affiliations.includes(group.affiliation)) author.affiliations.push(group.affiliation);
          }
        });
      });
    });

    if (!bracketGroups.length && globalAffiliations.length === 1) {
      authors.forEach(function (author) { author.affiliations.push(globalAffiliations[0]); });
    } else if (globalAffiliations.length) {
      authors.forEach(function (author) {
        if (!author.affiliations.length && globalAffiliations.length === 1) {
          author.affiliations.push(globalAffiliations[0]);
        }
      });
    }

    const rpLines = wosLines(fields, "RP");
    const rpText = rpLines.join(" ; ");
    const emails = Array.from(new Set(
      (rpText + " " + wosLines(fields, "EM").join(" ")).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [],
    ));
    if (rpText) {
      authors.forEach(function (author) {
        if (authorNameMatches(rpText, author)) author.isCorresponding = true;
      });
    }
    let emailIndex = 0;
    authors.forEach(function (author) {
      if (author.isCorresponding && emails[emailIndex]) {
        author.email = emails[emailIndex];
        emailIndex += 1;
      }
    });
    if (!authors.some(function (author) { return author.isCorresponding; }) && emails.length && authors.length === 1) {
      authors[0].isCorresponding = true;
      authors[0].email = emails[0];
    }

    const oiLines = wosLines(fields, "OI");
    oiLines.forEach(function (line) {
      const match = line.match(/^(.*?)\s*\[([0-9X-]{10,25})\]/i);
      if (!match) return;
      const name = match[1].trim();
      const orcid = match[2].replace(/[^0-9X-]/gi, "");
      authors.forEach(function (author) {
        if (authorNameMatches(name, author)) author.orcid = author.orcid || orcid;
      });
    });

    const keywords = splitWosList(wosLines(fields, "DE").join("; "));
    const wosCategories = splitWosList(wosLines(fields, "WC").join("; "));
    const docType = cleanWosValue(wosFirst(fields, "DT"));
    const conferenceTitle = cleanWosValue(wosFirst(fields, "CT"));
    const isProceedings = /\bproceedings?\s+paper\b/i.test(docType) ||
      (!!conferenceTitle && /\b(proceedings?|conference)\b/i.test(docType));
    const doi = normalizeDoi(wosFirst(fields, "DI"));
    const issns = normalizeIssns([wosFirst(fields, "SN"), wosFirst(fields, "EI")]);
    const publicationYear = parseInt(wosFirst(fields, "PY"), 10) || null;

    const wosDa = parsePublicationDate(wosFirst(fields, "DA"));
    const wosEa = parsePublicationDate(wosFirst(fields, "EA"));
    const wosPd = parsePublicationDate(wosFirst(fields, "PD"));
    const dateCandidates = [];
    if (wosDa) dateCandidates.push({ info: wosDa, priority: 0, kind: "wos", label: "WoS 出版日期" });
    if (wosEa) dateCandidates.push({ info: wosEa, priority: 1, kind: "early-access", label: "早期访问" });
    if (wosPd) dateCandidates.push({ info: wosPd, priority: 2, kind: "wos", label: "WoS 出版日期" });
    let primaryDate = pickDateCandidate(dateCandidates);
    if (!primaryDate && publicationYear) {
      primaryDate = {
        info: makeDateInfo(publicationYear, null, null),
        priority: 3,
        kind: "year",
        label: "出版年份",
      };
    }
    const year = primaryDate ? primaryDate.info.year : publicationYear;
    const wosPrintDate = wosDa && wosPd
      ? (wosDa.precision >= wosPd.precision ? wosDa : wosPd)
      : (wosDa || wosPd);
    const ut = wosFirst(fields, "UT");
    const pages = [wosFirst(fields, "BP"), wosFirst(fields, "EP")].filter(Boolean).join("-");
    const oaRaw = cleanWosValue(wosFirst(fields, "OA"));
    const abstract = cleanAbstract(cleanWosValue(wosLines(fields, "AB").join(" ")));
    const address = globalAffiliations.length ? globalAffiliations : c1Lines.map(cleanWosValue).filter(Boolean);

    const item = {
      id: "wos:" + (ut || doi || normalizeText(title).slice(0, 120) + ":" + (year || "")),
      source: "wos",
      sources: ["Web of Science 导出"],
      isWos: true,
      doi: doi,
      title: title,
      authors: authors,
      journal: journal,
      issns: issns,
      year: year,
      publicationDate: primaryDate ? primaryDate.info.iso : "",
      publicationDatePrecision: primaryDate ? primaryDate.info.precision : 0,
      publicationDateKind: primaryDate ? primaryDate.kind : "",
      onlineDate: "",
      printDate: wosPrintDate ? wosPrintDate.iso : "",
      earlyAccessDate: wosEa ? wosEa.iso : "",
      cited: parseInt(wosFirst(fields, "TC"), 10) || 0,
      citationSource: "WoS",
      publisher: cleanWosValue(wosFirst(fields, "PU")),
      abstract: abstract,
      volume: cleanWosValue(wosFirst(fields, "VL")),
      issue: cleanWosValue(wosFirst(fields, "IS")),
      page: pages || cleanWosValue(wosFirst(fields, "AR")),
      url: doiUrl(doi),
      type: docType,
      isProceedings: isProceedings,
      topics: [],
      keywords: keywords,
      wosCategories: wosCategories,
      ut: ut,
      oaStatus: oaRaw && !/^n\/?a$/i.test(oaRaw) ? oaRaw : "",
      oaUrl: "",
      addresses: address,
    };
    return item;
  }

  function parseWosText(text) {
    if (!text) return [];
    let source = String(text).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    if (source.includes("\u0000")) source = source.replace(/\u0000/g, "");
    const lines = source.split("\n");
    const records = [];
    let fields = null;
    let lastTag = null;

    function finalize() {
      if (fields) {
        const record = parseWosRecord(fields);
        if (record) records.push(record);
      }
      fields = null;
      lastTag = null;
    }

    function appendContinuation(lineClean) {
      if (!lastTag || !fields || !fields[lastTag] || !fields[lastTag].length) return;
      const index = fields[lastTag].length - 1;
      fields[lastTag][index] += (fields[lastTag][index] ? "\n" : "") + lineClean;
    }

    for (let i = 0; i < lines.length; i += 1) {
      const rawLine = lines[i].replace(/\t+$/g, "");
      if (!rawLine.trim()) continue;
      if (/^ER\s*$/.test(rawLine)) {
        finalize();
        continue;
      }
      if (/^EF\s*$/.test(rawLine)) break;

      if (fields === null) {
        const start = rawLine.match(/^PT[\t ](.*)$/);
        if (start) {
          fields = { PT: [start[1]] };
          lastTag = "PT";
        }
        continue;
      }

      if (/^\s/.test(rawLine)) {
        appendContinuation(rawLine.replace(/^\s+/, ""));
        continue;
      }

      const tagMatch = rawLine.match(/^([A-Z][A-Z0-9])(?:[\t ])(.*)$/);
      if (tagMatch && WOS_TAGS.has(tagMatch[1])) {
        const tag = tagMatch[1];
        if (!fields[tag]) fields[tag] = [];
        fields[tag].push(tagMatch[2]);
        lastTag = tag;
      } else if (rawLine.startsWith("ER")) {
        finalize();
      } else {
        appendContinuation(rawLine);
      }
    }
    finalize();
    return records;
  }

  async function readFileText(file) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder("utf-16le").decode(bytes);
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder("utf-16be").decode(bytes);
    }
    return new TextDecoder("utf-8").decode(bytes);
  }

  /* ---------------- Citation formatting ---------------- */

  function initials(given) {
    return String(given || "")
      .split(/[\s.-]+/)
      .filter(Boolean)
      .map(function (part) { return part.charAt(0).toUpperCase() + "."; })
      .join(" ");
  }

  function citationAuthor(author) {
    if (author.family && author.given) return author.family + ", " + initials(author.given);
    if (author.family) return author.family;
    return author.name;
  }

  function citationText(item) {
    if (!item) return "";
    const authors = Array.isArray(item.authors) ? item.authors : [];
    const rendered = authors.slice(0, 7).map(citationAuthor);
    let authorText;
    if (rendered.length > 6) authorText = rendered.slice(0, 6).join(", ") + ", et al.";
    else if (rendered.length) authorText = rendered.join(", ");
    else authorText = "Anon.";
    if (!/[.!?]$/.test(authorText)) authorText += ".";
    const year = item.year || "n.d.";
    let title = String(item.title || "").trim().replace(/\.$/, "");
    const journal = String(item.journal || "").trim();
    let source = "";
    if (journal) {
      source = journal;
      if (item.volume) source += ", " + item.volume;
      if (item.issue) source += "(" + item.issue + ")";
      if (item.page) source += ", " + item.page;
    }
    const doi = item.doi ? doiUrl(item.doi) : "";
    return [authorText, "(" + year + ").", title + ".", source ? source + "." : "", doi]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
  }

  global.TS = {
    searchOnline: searchOnline,
    searchKeyword: searchKeyword,
    rankItems: rankItems,
    escapeHtml: escapeHtml,
    escapeAttr: escapeAttr,
    normalizeText: normalizeText,
    normalizeDoi: normalizeDoi,
    doiUrl: doiUrl,
    detectDoi: detectDoi,
    formatIssn: formatIssn,
    formatNumber: formatNumber,
    citationText: citationText,
    fetchAcceptanceDate: fetchAcceptanceDate,
    fetchDoajJournal: fetchDoajJournal,
    fetchEasyScholarRank: fetchEasyScholarRank,
    fetchEuropePmc: fetchEuropePmc,
    fetchWikidata: fetchWikidata,
    parseWosText: parseWosText,
    readFileText: readFileText,
  };
})(typeof window !== "undefined" ? window : globalThis);

/* 题名镜 · Title Lens */

(function () {
  "use strict";

  const TS = window.TS;
  if (!TS) return;

  const EXAMPLES = [
    "Highly accurate protein structure prediction with AlphaFold",
    "Global cancer statistics 2020",
    "A Survey on Large Language Model based Autonomous Agents",
  ];

  const MAX_RENDERED_RESULTS = 120;
  const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
  const IS_ZH_UI = typeof window.__LENS_ZH__ === "boolean"
    ? window.__LENS_ZH__
    : /^zh/i.test(navigator.language || "");
  const SITE_NAME = IS_ZH_UI ? "题名镜" : "Title Lens";
  const DEFAULT_TITLE = IS_ZH_UI
    ? "题名镜 · 论文标题检索与期刊指标"
    : "Title Lens · Paper Title Search and Journal Metrics";
  const CREDENTIAL_KEY = "tl.credential.v1";
  const CREDENTIAL_DB = "tl-secure";
  const CREDENTIAL_STORE = "keys";
  const CREDENTIAL_ID = "easyscholar";
  const SCIMAGO_URL = "https://raw.githubusercontent.com/saramabrouk173/zotero-sjr-ranker/main/scimagojr%202024.csv";
  const SCIMAGO_EDITION = "2024";
  const SCIMAGO_DB = "tl-cache";
  const SCIMAGO_STORE = "scimago";
  const TYPE_LABELS = {
    "journal-article": "期刊论文",
    article: "期刊论文",
    "proceedings-article": "会议论文",
    "proceedings paper": "会议论文",
    "book-chapter": "图书章节",
    book: "图书",
    "posted-content": "预印本",
    preprint: "预印本",
    review: "综述",
    "review-article": "综述",
    dataset: "数据集",
    dissertation: "学位论文",
    editorial: "社论",
    "editorial material": "社论",
    letter: "通信",
    "meeting-abstract": "会议摘要",
  };
  const RIS_TYPES = {
    journal: "JOUR",
    conference: "CONF",
    chapter: "CHAP",
    book: "BOOK",
    thesis: "THES",
    report: "RPRT",
    dataset: "DATA",
    preprint: "GEN",
  };
  const ES_METRIC_LABELS = {
    sci: "JCR 分区",
    sciif: "IF",
    sciif5: "5 年 IF",
    jci: "JCI",
    esi: "ESI",
    sciBase: "中科院基础版",
    sciUp: "中科院升级版",
    sciUpTop: "中科院 Top",
    sciUpSmall: "中科院小类",
    sciWarning: "中科院预警",
    cssci: "CSSCI",
    cscd: "CSCD",
    ei: "EI",
    eii: "EI",
    pku: "北大核心",
    ccf: "CCF",
    ccfJournal: "CCF 期刊",
    ccfConference: "CCF 会议",
    ssci: "SSCI",
    ahci: "A&HCI",
    esci: "ESCI",
    abdc: "ABDC",
    ajg: "AJG",
    ft50: "FT50",
    utd24: "UTD24",
    fms: "FMS",
    cju: "中国科技核心",
  };

  const state = {
    mode: "online",
    query: "",
    results: [],
    meta: null,
    loading: false,
    error: null,
    selectedId: null,
    filter: "all",
    year: "all",
    type: "all",
    sort: "relevance",
    staggerResults: false,
    keywordSearch: false,
    wosRecords: [],
    wosFileName: "",
    loadSeq: 0,
    controller: null,
    acceptanceController: null,
    acceptanceItemId: null,
    expandedAuthors: new Set(),
    expandedAbstract: new Set(),
    expandedMetrics: new Set(),
    stickyRaf: null,
    doajController: null,
    doajCache: new Map(),
    easyScholarKey: "",
    easyScholarKeyError: "",
    easyScholarController: null,
    easyScholarCache: new Map(),
    easyScholarHoverPrefetch: true,
    europePmcCache: new Map(),
    wikidataCache: new Map(),
    europePmcController: null,
    wikidataController: null,
    scimago: { status: "idle", map: null, titleMap: null, autoPending: false, revealForId: null, checked: false },
  };

  const $ = function (selector, root) {
    return (root || document).querySelector(selector);
  };
  const $$ = function (selector, root) {
    return Array.from((root || document).querySelectorAll(selector));
  };

  const el = {
    topbar: $(".topbar"),
    easyScholarStatus: $("#easyScholarStatus"),
    importBtn: $("#importBtn"),
    refreshBtn: $("#refreshBtn"),
    risBtn: $("#risBtn"),
    privacyBtn: $("#privacyBtn"),
    footerAboutBtn: $("#footerAboutBtn"),
    searchSticky: $("#searchSticky"),
    searchForm: $("#searchForm"),
    queryInput: $("#queryInput"),
    clearBtn: $("#clearBtn"),
    searchBtn: $("#searchBtn"),
    searchBtnText: $("#searchBtnText"),
    workspace: $("#workspace"),
    resultsTitle: $("#resultsTitle"),
    resultCount: $("#resultCount"),
    importBanner: $("#importBanner"),
    importMeta: $("#importMeta"),
    clearImportBtn: $("#clearImportBtn"),
    filterBar: $("#filterBar"),
    yearSelect: $("#yearSelect"),
    typeSelect: $("#typeSelect"),
    sortSelect: $("#sortSelect"),
    doajFilterTab: $('[data-filter="doaj"]'),
    resultList: $("#resultList"),
    detailColumn: $("#detailColumn"),
    detailPanel: $("#detailPanel"),
    closeDetailBtn: $("#closeDetailBtn"),
    importDialog: $("#importDialog"),
    dropZone: $("#dropZone"),
    wosFileInput: $("#wosFileInput"),
    importStatus: $("#importStatus"),
    settingsDialog: $("#settingsDialog"),
    easyScholarKeyInput: $("#easyScholarKeyInput"),
    saveKeyBtn: $("#saveKeyBtn"),
    clearKeyBtn: $("#clearKeyBtn"),
    hoverPrefetchToggle: $("#hoverPrefetchToggle"),
    keyStatus: $("#keyStatus"),
    aboutDialog: $("#aboutDialog"),
    privacyDialog: $("#privacyDialog"),
    privacyContent: $("#privacyContent"),
    toast: $("#toast"),
  };

  let credentialKey = null;
  let privacyPromise = null;
  let searchLiftStart = null;
  let searchLiftAnimation = null;
  let mobileDetailTimer = null;
  let zoteroMetaTimer = null;
  let zoteroMetaActive = false;
  let zoteroMetaSignature = "";
  let detailRenderRaf = 0;
  let detailRenderItem = null;
  let toastTimer = 0;
  let easyScholarHoverTimer = null;
  let easyScholarHoverId = null;
  let easyScholarLastPrefetchAt = 0;
  let easyScholarPrefetchWindow = 0;
  let easyScholarPrefetchCount = 0;
  let keySaveSeq = 0;
  const ES_HOVER_DELAY = 600;
  const ES_HOVER_GAP = 2200;
  const ES_HOVER_WINDOW = 60000;
  const ES_HOVER_MAX = 4;
  const ES_HOVER_STORAGE = "tl-es-hover-prefetch";
  const dialogTimers = new WeakMap();

  /* ---------------- Utilities ---------------- */

  function esc(value) {
    return TS.escapeHtml(value);
  }

  function escAttr(value) {
    return TS.escapeAttr(value);
  }

  function icon(name) {
    return '<svg class="icon" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  }

  function formatNumber(value) {
    return TS.formatNumber(value);
  }

  function typeLabel(type) {
    const raw = String(type || "").trim();
    return TYPE_LABELS[raw.toLowerCase()] || raw || "文献";
  }

  function typeGroup(item) {
    const type = String((item && item.type) || "").toLowerCase();
    if (item && (item.isProceedings || /proceedings?|conference|meeting/.test(type))) return "proceedings";
    if (/journal|article|review|editorial|letter/.test(type)) return "journal";
    return "other";
  }

  function itemKind(item) {
    const type = String(item.type || "").toLowerCase();
    if (/dataset/.test(type)) return "dataset";
    if (/preprint|posted-content/.test(type)) return "preprint";
    if (item.isProceedings || /proceedings?|conference|meeting/.test(type)) return "conference";
    if (/book-chapter|chapter/.test(type)) return "chapter";
    if (type === "book" || type === "monograph") return "book";
    if (/dissertation|thesis/.test(type)) return "thesis";
    if (/report/.test(type)) return "report";
    return "journal";
  }

  function sourceLabel(item) {
    if (!item) return "";
    if (item.isWos) return "Web of Science 导出";
    const sources = Array.isArray(item.sources) ? item.sources.filter(Boolean) : [];
    return sources.length ? sources.join(" + ") : "Crossref";
  }

  function citationSourceLabel(item) {
    if (!item) return "";
    if (item.isWos) return "WoS";
    return item.citationSource || "Crossref";
  }

  function isOpenAccess(item) {
    if (!item) return false;
    if (item.oaUrl) return true;
    const status = String(item.oaStatus || "").toLowerCase();
    return !!status && !/closed|none|no|n\/a/.test(status);
  }

  function isDoaj(item) {
    return !!(item && item.doaj && item.doaj.found);
  }

  function datePrecision(value) {
    const date = String(value || "");
    if (!date) return 0;
    return date.split("-").filter(Boolean).length;
  }

  function precisionLabel(precision) {
    if (Number(precision) >= 3) return "";
    if (Number(precision) === 2) return "精确到月";
    if (Number(precision) === 1) return "精确到年";
    return "";
  }

  function formatDateLong(value) {
    const date = String(value || "");
    if (!date) return "日期未收录";
    const parts = date.split("-");
    if (parts.length >= 3) return parts[0] + "年" + Number(parts[1]) + "月" + Number(parts[2]) + "日";
    if (parts.length === 2) return parts[0] + "年" + Number(parts[1]) + "月";
    return parts[0] + "年";
  }

  function itemDateInfo(item) {
    const date = (item && item.publicationDate) || (item && item.year ? String(item.year) : "");
    const precision = Number(item && item.publicationDatePrecision) || datePrecision(date);
    const kind = item && item.publicationDateKind ? item.publicationDateKind : "";
    return { date, precision, kind };
  }

  function kindShort(kind) {
    const map = {
      online: "在线",
      print: "纸刊",
      issued: "题录",
      openalex: "OpenAlex",
      "early-access": "早期",
      wos: "WoS",
    };
    return map[kind] || "";
  }

  function dateBadge(item) {
    const info = itemDateInfo(item);
    if (!info.date) return "";
    const precision = precisionLabel(info.precision);
    const hint = [info.date, kindShort(info.kind), precision].filter(Boolean).join(" · ");
    return '<span class="date-badge" title="' + escAttr(hint) + '">' +
      icon("calendar") + "<strong>" + esc(info.date) + "</strong></span>";
  }

  function publicationBlockHtml(item) {
    const info = itemDateInfo(item);
    const sides = [];
    const push = function (label, value) {
      if (!value || value === info.date) return;
      if (sides.some(function (entry) { return entry.value === value; })) return;
      sides.push({ label, value });
    };
    push(item.isWos ? "WoS 出版" : "纸刊", item.printDate);
    push("录用", item.acceptanceDate);
    push("在线", item.onlineDate);
    push("早期", item.earlyAccessDate);
    const sideItems = sides.slice(0, 2);
    const kind = kindShort(info.kind);
    const precision = precisionLabel(info.precision);

    return '<div class="pub">' +
      '<div class="pub-main">' +
        '<span class="pub-label">发表</span>' +
        (info.date
          ? '<strong class="pub-date">' + esc(formatDateLong(info.date)) + "</strong>"
          : '<strong class="pub-date is-missing">日期未收录</strong>') +
        (kind ? '<span class="pub-kind">' + esc(kind) + "</span>" : "") +
        (precision ? '<span class="pub-precision">' + esc(precision) + "</span>" : "") +
      "</div>" +
      (sideItems.length
        ? '<div class="pub-side">' + sideItems.map(function (entry) {
            return '<span><em>' + esc(entry.label) + "</em>" + esc(formatDateLong(entry.value)) + "</span>";
          }).join("") + "</div>"
        : "") +
    "</div>";
  }

  let titleHighlightCache = { query: null, regex: null, tokens: null };

  function titleHighlighter(query) {
    const raw = String(query || "");
    if (titleHighlightCache.query === raw) return titleHighlightCache;
    const tokens = raw
      .split(/[\s,;:()[\]{}"'“”‘’]+/)
      .map(function (token) { return token.trim(); })
      .filter(function (token) {
        if (!/[A-Za-z0-9\u3400-\u9fff]/.test(token)) return false;
        return token.length >= 2 || /[\u3400-\u9fff]/.test(token);
      })
      .slice(0, 12);
    let regex = null;
    if (tokens.length) {
      const patterns = Array.from(new Set(tokens)).map(function (token) {
        const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return /^[A-Za-z0-9-]+$/.test(token) ? "\\b" + escaped + "\\b" : escaped;
      });
      try {
        regex = new RegExp("(" + patterns.join("|") + ")", "gi");
      } catch (_) {
        regex = null;
      }
    }
    titleHighlightCache = {
      query: raw,
      regex: regex,
      tokens: regex ? new Set(tokens.map(function (token) { return token.toLowerCase(); })) : null,
    };
    return titleHighlightCache;
  }

  function highlightTitle(title, query) {
    const safeTitle = String(title == null ? "" : title);
    if (!query || TS.detectDoi(query)) return esc(safeTitle);
    if (TS.normalizeText(query) === TS.normalizeText(safeTitle)) return esc(safeTitle);
    const highlighter = titleHighlighter(query);
    if (!highlighter.regex) return esc(safeTitle);
    return safeTitle.split(highlighter.regex).map(function (part) {
      return highlighter.tokens.has(part.toLowerCase()) ? "<mark>" + esc(part) + "</mark>" : esc(part);
    }).join("");
  }

  /* ---------------- Authors ---------------- */

  function formatAuthorName(author) {
    if (!author) return "";
    const family = String(author.family || "").trim();
    const given = String(author.given || "").trim();
    if (family && given) return family + ", " + given;
    return family || String(author.name || "").trim();
  }

  function authorLine(item) {
    const authors = Array.isArray(item.authors) ? item.authors : [];
    if (!authors.length) return "作者信息未收录";
    const names = authors.slice(0, 4).map(function (author) {
      const name = esc(author.name);
      return author.isCorresponding
        ? '<span class="corr">' + name + '<span class="corr-mark" title="通讯作者">✉</span></span>'
        : name;
    });
    let text = names.join("，");
    if (authors.length > 4) text += " 等 " + authors.length + " 位";
    return text;
  }

  function correspondingLine(item) {
    const authors = Array.isArray(item.authors) ? item.authors : [];
    const corresponding = authors.filter(function (author) { return author.isCorresponding; });
    if (!corresponding.length) return "";
    const names = corresponding.map(function (author) { return esc(author.name); }).join("、");
    const emails = corresponding
      .map(function (author) { return author.email; })
      .filter(function (email) { return email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email); });
    return '<div class="corresponding" title="通讯作者">' + icon("mail") +
      "<span>" + names + (emails.length ? " · " + emails.map(function (email) {
        return '<a href="mailto:' + escAttr(email) + '">' + esc(email) + "</a>";
      }).join(" / ") : "") + "</span></div>";
  }

  function formatAffiliation(author) {
    const affiliations = Array.isArray(author.affiliations) ? author.affiliations.filter(Boolean) : [];
    return affiliations.slice(0, 2).join(" · ");
  }

  function orcidUrl(orcid) {
    const clean = String(orcid || "").trim().replace(/^https?:\/\/orcid\.org\//i, "");
    if (!/^[0-9X-]{10,25}$/i.test(clean)) return "";
    return "https://orcid.org/" + encodeURIComponent(clean);
  }

  function authorCard(author, index) {
    const aff = formatAffiliation(author);
    const orcid = orcidUrl(author.orcid);
    const tags = [];
    if (author.isFirst) tags.push('<span class="author-tag">第一</span>');
    if (author.isCorresponding) tags.push('<span class="author-tag is-corr">通讯</span>');
    const links = [];
    if (orcid) links.push('<a href="' + escAttr(orcid) + '" target="_blank" rel="noopener noreferrer">ORCID</a>');
    if (author.email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(author.email)) {
      links.push('<a href="mailto:' + escAttr(author.email) + '">邮箱</a>');
    }
    return '<div class="author' + (author.isCorresponding ? " is-corr" : "") + '">' +
      '<div class="author-line"><span class="author-num">' + String(index + 1).padStart(2, "0") + "</span>" +
        '<strong class="author-name">' + esc(author.name) + "</strong>" +
        (tags.length ? '<span class="author-tags">' + tags.join("") + "</span>" : "") +
      "</div>" +
      (aff ? '<p class="author-aff" title="' + escAttr(aff) + '">' + esc(aff) + "</p>" : "") +
      (links.length ? '<p class="author-links">' + links.join("") + "</p>" : "") +
    "</div>";
  }

  function authorsSection(item) {
    const authors = Array.isArray(item.authors) ? item.authors : [];
    const corresponding = authors.filter(function (author) { return author.isCorresponding; });
    const expanded = state.expandedAuthors.has(item.id);
    const canExpand = authors.length > 8;
    const visible = canExpand && !expanded ? authors.slice(0, 8) : authors;
    const note = authors.length
      ? authors.length + " 位" + (corresponding.length ? " · " + corresponding.length + " 通讯" : "")
      : "未收录";

    let addresses = "";
    if (item.isWos && Array.isArray(item.addresses) && item.addresses.length) {
      addresses = '<details class="more"><summary>WoS 地址</summary><ul class="address-list">' +
        item.addresses.slice(0, 20).map(function (address) { return "<li>" + esc(address) + "</li>"; }).join("") +
        "</ul></details>";
    }

    return '<section class="paper-section">' +
      '<div class="section-head"><h3>作者</h3><span>' + note + "</span></div>" +
      correspondingLine(item) +
      (authors.length
        ? '<div class="author-grid">' + visible.map(function (author, index) {
            return authorCard(author, index);
          }).join("") + "</div>"
        : '<p class="muted">未提供作者字段。</p>') +
      (canExpand
        ? '<button class="more-button" type="button" data-action="toggle-authors" data-id="' + escAttr(item.id) + '">' +
            (expanded ? "收起" : "全部 " + authors.length + " 位") +
          "</button>"
        : "") +
      addresses +
    "</section>";
  }

  /* ---------------- easyScholar ---------------- */

  function setKeyStatus(message, kind) {
    if (!el.keyStatus) return;
    el.keyStatus.textContent = message || "";
    el.keyStatus.className = "key-status" + (kind ? " is-" + kind : "");
    el.keyStatus.hidden = !message;
  }

  function updateKeyUI() {
    if (!el.easyScholarStatus) return;
    const configured = !!state.easyScholarKey;
    const dot = $(".status-dot", el.easyScholarStatus);
    if (dot) dot.className = "status-dot" + (configured ? " is-ready" : "");
    el.easyScholarStatus.title = configured
      ? "easyScholar 已连接"
      : "easyScholar 设置";
    if (el.clearKeyBtn) el.clearKeyBtn.disabled = !configured;
    if (el.easyScholarKeyInput) {
      el.easyScholarKeyInput.placeholder = configured
        ? "已保存，输入新 Key 可替换"
        : "Secret Key";
    }
  }

  function openSettings() {
    if (!el.settingsDialog) return;
    setKeyStatus("", "");
    if (el.easyScholarKeyInput) el.easyScholarKeyInput.value = "";
    updateKeyUI();
    if (state.easyScholarKeyError) setKeyStatus(state.easyScholarKeyError, "error");
    showDialog(el.settingsDialog);
  }

  function b64FromBytes(bytes) {
    let text = "";
    for (let i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]);
    return btoa(text);
  }

  function bytesFromB64(value) {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function createDbOpener(name, version, store) {
    let promise = null;
    return function openDb() {
      if (promise) return promise;
      promise = new Promise(function (resolve, reject) {
        if (!window.indexedDB) {
          reject(new Error("IndexedDB 不可用"));
          return;
        }
        const request = indexedDB.open(name, version);
        request.onupgradeneeded = function () {
          const db = request.result;
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
        };
        request.onsuccess = function () {
          const db = request.result;
          db.onversionchange = function () {
            db.close();
            promise = null;
          };
          resolve(db);
        };
        request.onerror = function () { reject(request.error || new Error("IndexedDB 打开失败")); };
        request.onblocked = function () { reject(new Error("IndexedDB 升级被占用")); };
      });
      promise.catch(function () { promise = null; });
      return promise;
    };
  }

  const openCredentialDb = createDbOpener(CREDENTIAL_DB, 1, CREDENTIAL_STORE);

  function idbGet(key) {
    return openCredentialDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const request = db.transaction(CREDENTIAL_STORE, "readonly").objectStore(CREDENTIAL_STORE).get(key);
        request.onsuccess = function () { resolve(request.result || null); };
        request.onerror = function () { reject(request.error || new Error("读取失败")); };
      });
    });
  }

  function idbPut(key, value) {
    return openCredentialDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const request = db.transaction(CREDENTIAL_STORE, "readwrite").objectStore(CREDENTIAL_STORE).put(value, key);
        request.onsuccess = function () { resolve(); };
        request.onerror = function () { reject(request.error || new Error("写入失败")); };
      });
    });
  }

  function idbDelete(key) {
    return openCredentialDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        const request = db.transaction(CREDENTIAL_STORE, "readwrite").objectStore(CREDENTIAL_STORE).delete(key);
        request.onsuccess = function () { resolve(); };
        request.onerror = function () { reject(request.error || new Error("删除失败")); };
      });
    });
  }

  async function getCredentialKey(create) {
    if (credentialKey) return credentialKey;
    const existing = await idbGet(CREDENTIAL_ID).catch(function () { return null; });
    if (existing) {
      credentialKey = existing;
      return existing;
    }
    if (!create) return null;
    if (!window.crypto || !window.crypto.subtle) throw new Error("WebCrypto 不可用");
    const generated = await window.crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    await idbPut(CREDENTIAL_ID, generated);
    credentialKey = generated;
    return generated;
  }

  async function loadSavedKey() {
    if (!window.localStorage || !window.crypto || !window.crypto.subtle || !window.indexedDB) return "";
    const raw = localStorage.getItem(CREDENTIAL_KEY);
    if (!raw) return "";
    try {
      const payload = JSON.parse(raw);
      if (!payload || payload.v !== 1 || !payload.iv || !payload.data) return "";
      const key = await getCredentialKey(false);
      if (!key) return "";
      const plain = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytesFromB64(payload.iv) },
        key,
        bytesFromB64(payload.data)
      );
      return new TextDecoder().decode(plain);
    } catch (_) {
      return "";
    }
  }

  async function saveEncryptedKey(value) {
    if (!window.localStorage || !window.crypto || !window.crypto.subtle || !window.indexedDB) return false;
    try {
      const key = await getCredentialKey(true);
      const iv = window.crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await window.crypto.subtle.encrypt(
        { name: "AES-GCM", iv: iv },
        key,
        new TextEncoder().encode(value)
      );
      localStorage.setItem(CREDENTIAL_KEY, JSON.stringify({
        v: 1,
        iv: b64FromBytes(iv),
        data: b64FromBytes(new Uint8Array(encrypted)),
      }));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function clearSavedKey() {
    let cleared = true;
    try { localStorage.removeItem(CREDENTIAL_KEY); } catch (_) { cleared = false; }
    try { await idbDelete(CREDENTIAL_ID); } catch (_) { cleared = false; }
    credentialKey = null;
    state.easyScholarKey = "";
    state.easyScholarKeyError = "";
    state.easyScholarCache.clear();
    easyScholarResetItems();
    return cleared;
  }

  const ES_PRIMARY_KEYS = [
    "sci", "sciif", "sciif5", "sciUp", "sciBase", "sciUpTop", "sciUpSmall",
    "cssci", "cscd", "ei", "eii", "pku", "ccf", "ssci", "ahci", "esci", "jci", "esi",
  ];

  function metricLabel(key) {
    return ES_METRIC_LABELS[key] || key;
  }

  function metricPriority(key) {
    const index = ES_PRIMARY_KEYS.indexOf(key);
    return index === -1 ? ES_PRIMARY_KEYS.length : index;
  }

  function metricValue(value) {
    if (value == null) return "";
    if (Array.isArray(value)) {
      return value.map(metricValue).filter(Boolean).join(" / ");
    }
    if (typeof value === "object") return "";
    return String(value).trim();
  }

  function parseRankObject(value) {
    if (typeof value === "string") {
      try { value = JSON.parse(value); } catch (_) { return null; }
    }
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  }

  function addMetric(entries, seen, label, value, key) {
    const text = metricValue(value);
    if (!text || text === "-") return;
    const dedupe = label + "\u0000" + text;
    if (seen.has(dedupe)) return;
    seen.add(dedupe);
    entries.push({ label: label, value: text, key: key || label });
  }

  function flattenMetricObject(value, prefix, entries, seen) {
    if (!value || typeof value !== "object") return;
    Object.keys(value).forEach(function (key) {
      const child = value[key];
      if (child == null || child === "") return;
      const label = prefix ? prefix + " · " + key : key;
      if (Array.isArray(child)) {
        const scalars = child.filter(function (entry) {
          return entry == null || typeof entry !== "object";
        });
        if (scalars.length === child.length) {
          addMetric(entries, seen, label, child, label);
        } else {
          child.forEach(function (entry, index) {
            if (entry && typeof entry === "object") {
              flattenMetricObject(entry, label + " " + (index + 1), entries, seen);
            } else {
              addMetric(entries, seen, label + " " + (index + 1), entry, label + " " + (index + 1));
            }
          });
        }
      } else if (typeof child === "object") {
        flattenMetricObject(child, label, entries, seen);
      } else {
        addMetric(entries, seen, label, child, label);
      }
    });
  }

  function extractMetrics(data) {
    if (!data) return { official: [], custom: [] };
    const official = [];
    const custom = [];
    const seen = new Set();
    const all = parseRankObject(data.officialRank && data.officialRank.all);
    const select = parseRankObject(data.officialRank && data.officialRank.select);
    if (all) {
      Object.keys(all).forEach(function (key) {
        addMetric(official, seen, metricLabel(key), all[key], key);
      });
    }
    if (select) {
      Object.keys(select).forEach(function (key) {
        addMetric(official, seen, metricLabel(key), select[key], key);
      });
    }
    official.sort(function (a, b) {
      return metricPriority(a.key) - metricPriority(b.key);
    });
    const customRank = parseRankObject(data.customRank) || data.customRank;
    if (customRank && typeof customRank === "object") {
      flattenMetricObject(customRank, "自定义", custom, seen);
    }
    return { official: official, custom: custom };
  }

  function easyScholarPrepare(item, options) {
    const opts = options || {};
    if (!item) return Promise.resolve();
    if (state.mode === "wos") {
      item.easyScholar = { status: "offline" };
      return Promise.resolve(item.easyScholar);
    }
    if (!item.journal) {
      item.easyScholar = { status: "no-journal" };
      return Promise.resolve(item.easyScholar);
    }
    if (!state.easyScholarKey) {
      item.easyScholar = { status: "no-key" };
      return Promise.resolve(item.easyScholar);
    }
    const cacheKey = TS.normalizeText(item.journal);
    if (state.easyScholarCache.has(cacheKey)) {
      item.easyScholar = state.easyScholarCache.get(cacheKey);
      return Promise.resolve(item.easyScholar);
    }
    if (item._esPromise) {
      if (opts.render !== false) item._esRenderOnResolve = true;
      return item._esPromise;
    }
    item._esRenderOnResolve = opts.render !== false;
    item.easyScholar = { status: "loading" };
    if (state.easyScholarController) state.easyScholarController.abort();
    const controller = new AbortController();
    state.easyScholarController = controller;
    item._esController = controller;
    item._esPromise = TS.easyScholarFetchRank(item.journal, state.easyScholarKey, { signal: controller.signal })
      .then(function (payload) {
        if (controller.signal.aborted) return;
        let result;
        if (payload && payload.code === 200) {
          const fields = extractMetrics(payload.data);
          result = fields.official.length || fields.custom.length
            ? { status: "ok", official: fields.official, custom: fields.custom }
            : { status: "empty" };
        } else if (payload && payload.code === 40002) {
          result = { status: "error", message: "easyScholar Key 无效，请在设置中更新。" };
        } else {
          result = { status: "error", message: "easyScholar 暂未返回指标。" };
        }
        state.easyScholarCache.set(cacheKey, result);
        item.easyScholar = result;
        if (item._esRenderOnResolve) scheduleDetailRender(item);
      })
      .catch(function (error) {
        if (error && error.code === "aborted") return;
        const result = { status: "error", message: "easyScholar 查询失败，请稍后重试。" };
        state.easyScholarCache.set(cacheKey, result);
        item.easyScholar = result;
        if (item._esRenderOnResolve) scheduleDetailRender(item);
      })
      .finally(function () {
        if (item._esController === controller) {
          item._esController = null;
          item._esPromise = null;
          item._esRenderOnResolve = false;
        }
        if (state.easyScholarController === controller) state.easyScholarController = null;
      });
    return item._esPromise;
  }

  function easyScholarResetItem(item) {
    if (!item) return;
    if (item._esController) item._esController.abort();
    item._esController = null;
    item._esPromise = null;
    item._esRenderOnResolve = false;
    item.easyScholar = null;
  }

  function easyScholarResetItems() {
    if (state.easyScholarController) state.easyScholarController.abort();
    state.easyScholarController = null;
    state.results.forEach(easyScholarResetItem);
  }

  function easyScholarCancelHover(id) {
    if (id && easyScholarHoverId && easyScholarHoverId !== id) return;
    if (easyScholarHoverTimer) window.clearTimeout(easyScholarHoverTimer);
    easyScholarHoverTimer = null;
    easyScholarHoverId = null;
  }

  function easyScholarSetHoverPrefetch(enabled, persist) {
    state.easyScholarHoverPrefetch = !!enabled;
    if (el.hoverPrefetchToggle) el.hoverPrefetchToggle.checked = state.easyScholarHoverPrefetch;
    if (!state.easyScholarHoverPrefetch) easyScholarCancelHover();
    if (!persist) return;
    try {
      localStorage.setItem(ES_HOVER_STORAGE, state.easyScholarHoverPrefetch ? "1" : "0");
    } catch (_) {}
  }

  function easyScholarLoadHoverPrefetch() {
    let enabled = true;
    try {
      const saved = localStorage.getItem(ES_HOVER_STORAGE);
      if (saved === "0") enabled = false;
    } catch (_) {}
    easyScholarSetHoverPrefetch(enabled, false);
  }

  function easyScholarCanPrefetch() {
    if (!state.easyScholarHoverPrefetch || state.mode === "wos" || !state.easyScholarKey) return false;
    if (state.easyScholarController || document.hidden) return false;
    const connection = navigator.connection;
    if (connection && (connection.saveData || /^(slow-2g|2g)$/.test(connection.effectiveType || ""))) return false;
    return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }

  function easyScholarScheduleHover(item) {
    if (!item || !item.journal || item._esPromise || !easyScholarCanPrefetch()) return;
    const cacheKey = TS.normalizeText(item.journal);
    if (state.easyScholarCache.has(cacheKey)) return;
    if (easyScholarHoverTimer) window.clearTimeout(easyScholarHoverTimer);
    easyScholarHoverId = item.id;
    easyScholarHoverTimer = window.setTimeout(function () {
      easyScholarHoverTimer = null;
      if (easyScholarHoverId !== item.id) return;
      easyScholarHoverId = null;
      if (!easyScholarCanPrefetch()) return;
      if (state.easyScholarCache.has(cacheKey) || item._esPromise) return;
      const now = Date.now();
      if (now - easyScholarLastPrefetchAt < ES_HOVER_GAP) return;
      if (now - easyScholarPrefetchWindow > ES_HOVER_WINDOW) {
        easyScholarPrefetchWindow = now;
        easyScholarPrefetchCount = 0;
      }
      if (easyScholarPrefetchCount >= ES_HOVER_MAX) return;
      easyScholarPrefetchCount += 1;
      easyScholarLastPrefetchAt = now;
      easyScholarPrepare(item, { render: false });
    }, ES_HOVER_DELAY);
  }

  function metricGrid(entries) {
    return '<div class="metric-grid">' + entries.map(function (entry) {
      return '<div class="metric"><span>' + esc(entry.label) + "</span><strong>" + esc(entry.value) + "</strong></div>";
    }).join("") + "</div>";
  }

  function metricRow(label, action, actionLabel, title) {
    return '<div class="metric-row"><span>' + esc(label) + "</span>" +
      '<button class="quiet-action" type="button" data-action="' + escAttr(action) + '"' +
      (title ? ' title="' + escAttr(title) + '"' : "") + ">" + esc(actionLabel) + "</button></div>";
  }

  function sjrBlock(item) {
    if (state.mode === "wos") return "";
    const status = state.scimago.status;
    if (status === "idle") {
      return metricRow("SJR", "load-scimago", "加载", "首次加载约 11 MB");
    }
    if (status === "loading") return '<p class="metric-loading">SJR 加载中</p>';
    if (status === "error") return metricRow("SJR", "load-scimago", "重试", "重新加载 SJR 数据");
    const auto = state.scimago.autoPending && state.scimago.revealForId === item.id;
    state.scimago.autoPending = false;
    const record = scimagoRecord(item);
    if (!record) return '<p class="metric-loading">SJR 未匹配</p>';
    const metrics = [
      { label: "SJR", value: record.sjr ? record.sjr.toFixed(3) : "—" },
      { label: "分区", value: record.quartile || "—" },
      { label: "H index", value: record.hIndex ? String(record.hIndex) : "—" },
      { label: "国家", value: record.country || "—" },
    ];
    const query = (item.issns && item.issns[0]) || item.journal || "";
    const link = "https://www.scimagojr.com/journalsearch.php?q=" + encodeURIComponent(query);
    return '<div class="sjr-panel' + (auto ? " is-auto" : "") + '">' +
      '<div class="metric-subhead"><span>SJR ' + SCIMAGO_EDITION + "</span>" +
      '<a class="section-link" href="' + escAttr(link) + '" target="_blank" rel="noopener noreferrer">SCImago</a></div>' +
      metricGrid(metrics) +
      (record.categories ? '<p class="metric-caption">' + esc(record.categories) + "</p>" : "") +
    "</div>";
  }

  function metricsSection(item) {
    if (state.mode === "wos") return "";
    const es = item.easyScholar || { status: "no-key" };
    let easyScholar = "";
    if (es.status === "no-journal") {
      easyScholar = "";
    } else if (es.status === "no-key") {
      easyScholar = metricRow("easyScholar", "open-settings", "连接");
    } else if (es.status === "loading") {
      easyScholar = '<p class="metric-loading">easyScholar 查询中</p>';
    } else if (es.status === "ok") {
      const official = Array.isArray(es.official) ? es.official : [];
      const custom = Array.isArray(es.custom) ? es.custom : [];
      let primary = official.slice(0, 4);
      let rest = official.slice(4).concat(custom);
      if (!primary.length) {
        primary = custom.slice(0, 4);
        rest = custom.slice(4);
      }
      const expanded = state.expandedMetrics.has(item.id);
      if (primary.length) easyScholar += metricGrid(primary);
      if (rest.length) {
        easyScholar += '<div class="metric-rest' + (expanded ? " is-open" : "") + '" aria-hidden="' +
          (expanded ? "false" : "true") + '">' + metricGrid(rest) + "</div>";
        easyScholar += '<button class="more-button" type="button" data-action="toggle-metrics" data-id="' +
          escAttr(item.id) + '" aria-expanded="' + (expanded ? "true" : "false") + '">' +
          (expanded ? "收起" : "展开") + "</button>";
      }
      if (!primary.length && !rest.length) easyScholar = '<p class="metric-loading">暂无指标</p>';
    } else if (es.status === "empty" || es.status === "offline") {
      easyScholar = '<p class="metric-loading">暂无指标</p>';
    } else {
      easyScholar = '<p class="metric-error">' + esc(es.message || "easyScholar 查询失败。") + "</p>" +
        '<div class="metric-row"><span>easyScholar</span>' +
        '<button class="quiet-action" type="button" data-action="refresh-metrics" data-id="' +
        escAttr(item.id) + '">重试</button></div>';
    }
    const sjr = sjrBlock(item);
    if (!easyScholar && !sjr) return "";
    const sourceLink = es.status === "ok"
      ? '<a class="section-link" href="https://www.easyscholar.cc/" target="_blank" rel="noopener noreferrer">easyScholar</a>'
      : "";
    return '<section class="paper-section">' +
      '<div class="section-head"><h3>期刊指标</h3>' + sourceLink + "</div>" +
      easyScholar + sjr +
    "</section>";
  }

  /* ---------------- DOAJ ---------------- */

  function doajKey(issns) {
    return (issns || []).map(TS.formatIssn).filter(Boolean).join("|");
  }

  async function ensureDoaj(items, seq) {
    if (state.mode !== "online" || !items.length) return;
    if (state.doajController) state.doajController.abort();
    const controller = new AbortController();
    state.doajController = controller;
    const groups = new Map();
    items.forEach(function (item) {
      if (item._doajResolved) return;
      const issns = (item.issns || []).filter(Boolean);
      if (!issns.length) {
        item._doajResolved = true;
        return;
      }
      const key = doajKey(issns);
      if (!groups.has(key)) groups.set(key, { issns, items: [] });
      groups.get(key).items.push(item);
    });
    const entries = Array.from(groups.entries());
    if (!entries.length) return;
    let cursor = 0;
    const worker = async function () {
      while (cursor < entries.length) {
        if (controller.signal.aborted) return;
        const [key, group] = entries[cursor++];
        let result = state.doajCache.get(key);
        if (!result) {
          try {
            result = await TS.fetchDoajJournal(group.issns, { signal: controller.signal });
          } catch (error) {
            if (error && error.code === "aborted") return;
            result = { found: false, error: true };
          }
          if (!result.error) state.doajCache.set(key, result);
        }
        group.items.forEach(function (item) {
          item.doaj = result;
          item._doajResolved = true;
        });
      }
    };
    await Promise.all([worker(), worker()]);
    if (seq === state.loadSeq && !controller.signal.aborted) renderResults();
  }

  /* ---------------- Europe PMC, Wikidata, SCImago ---------------- */

  function issnKey(value) {
    return String(value || "").replace(/[^0-9Xx]/g, "").toUpperCase();
  }

  function scimagoRecord(item) {
    if (!item || state.scimago.status !== "ready") return null;
    const issns = (item.issns || []).map(issnKey).filter(Boolean);
    for (let i = 0; i < issns.length; i += 1) {
      const record = state.scimago.map.get(issns[i]);
      if (record) return record;
    }
    const title = TS.normalizeText(item.journal || "");
    return title ? state.scimago.titleMap.get(title) || null : null;
  }

  function enrichmentSection(item) {
    if (state.mode === "wos") return "";
    const rows = [];
    const ep = item.europePmc;
    if (ep && ep.status === "ok" && ep.data && (ep.data.pmid || ep.data.pmcid)) {
      const data = ep.data;
      const links = [];
      if (data.pmid) {
        links.push('<a href="' + escAttr(data.url || ("https://europepmc.org/article/MED/" + encodeURIComponent(data.pmid))) + '" target="_blank" rel="noopener noreferrer">PMID ' + esc(data.pmid) + "</a>");
      }
      if (data.pmcid) {
        links.push('<a href="https://europepmc.org/article/PMC/' + escAttr(data.pmcid) + '" target="_blank" rel="noopener noreferrer">' + esc(data.pmcid) + "</a>");
      }
      if (data.cited) links.push('<span class="link-meta">' + formatNumber(data.cited) + " 引用</span>");
      if (data.isOpenAccess) links.push('<span class="link-meta">OA</span>');
      rows.push('<div class="link-row"><span class="link-label">Europe PMC</span><div class="link-values">' + links.join("") + "</div></div>");
    }
    const wd = item.wikidata;
    if (wd && wd.status === "ok" && wd.data) {
      const data = wd.data;
      const links = [];
      if (data.url) links.push('<a href="' + escAttr(data.url) + '" target="_blank" rel="noopener noreferrer">' + esc(data.qid || "Wikidata") + "</a>");
      if (data.label) links.push('<span class="link-text">' + esc(data.label) + "</span>");
      if (data.journal && data.journal !== data.label) links.push('<span class="link-meta">' + esc(data.journal) + "</span>");
      if (links.length) rows.push('<div class="link-row"><span class="link-label">Wikidata</span><div class="link-values">' + links.join("") + "</div></div>");
    }
    if (!rows.length) return "";
    return '<section class="paper-section">' +
      '<div class="section-head"><h3>链接</h3></div>' +
      rows.join("") +
    "</section>";
  }

  function europePmcFallback(item) {
    const pmid = String(item.pmid || "").trim();
    const pmcid = String(item.pmcid || "").trim();
    if (!pmid && !pmcid) return null;
    return {
      status: "ok",
      data: {
        pmid: pmid,
        pmcid: pmcid,
        url: pmid ? "https://europepmc.org/article/MED/" + encodeURIComponent(pmid) : "",
        fallback: true,
      },
    };
  }

  function prepareEuropePmc(item) {
    if (!item || state.mode === "wos" || !item.doi) return;
    const key = TS.normalizeDoi(item.doi);
    if (!key) return;
    if (state.europePmcCache.has(key)) {
      item.europePmc = state.europePmcCache.get(key);
      return;
    }
    if (item._epmcLoading) return;
    item._epmcLoading = true;
    const preliminary = europePmcFallback(item);
    item.europePmc = preliminary || { status: "loading" };
    if (state.europePmcController) state.europePmcController.abort();
    const controller = new AbortController();
    state.europePmcController = controller;
    TS.fetchEuropePmc(item.doi, { signal: controller.signal })
      .then(function (data) {
        if (controller.signal.aborted) return;
        const result = data ? { status: "ok", data: data } : { status: "empty" };
        state.europePmcCache.set(key, result);
        item.europePmc = result;
        scheduleDetailRender(item);
      })
      .catch(function (error) {
        if (error && error.code === "aborted") return;
        const fallback = europePmcFallback(item);
        const result = fallback || { status: "error" };
        state.europePmcCache.set(key, result);
        item.europePmc = result;
        scheduleDetailRender(item);
      })
      .finally(function () {
        item._epmcLoading = false;
        if (state.europePmcController === controller) state.europePmcController = null;
      });
  }

  function prepareWikidata(item) {
    if (!item || state.mode === "wos") return;
    const key = TS.normalizeDoi(item.doi || "") || (item.issns || []).map(issnKey).filter(Boolean).join("|");
    if (!key) return;
    if (state.wikidataCache.has(key)) {
      item.wikidata = state.wikidataCache.get(key);
      return;
    }
    if (item._wdLoading) return;
    item._wdLoading = true;
    item.wikidata = { status: "loading" };
    if (state.wikidataController) state.wikidataController.abort();
    const controller = new AbortController();
    state.wikidataController = controller;
    TS.fetchWikidata(item.doi, item.issns, { signal: controller.signal })
      .then(function (data) {
        if (controller.signal.aborted) return;
        const result = data ? { status: "ok", data: data } : { status: "empty" };
        state.wikidataCache.set(key, result);
        item.wikidata = result;
        scheduleDetailRender(item);
      })
      .catch(function (error) {
        if (error && error.code === "aborted") return;
        const result = { status: "error" };
        state.wikidataCache.set(key, result);
        item.wikidata = result;
        scheduleDetailRender(item);
      })
      .finally(function () {
        item._wdLoading = false;
        if (state.wikidataController === controller) state.wikidataController = null;
      });
  }

  function parseCsvLine(line, delimiter) {
    const fields = [];
    let current = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const character = line[i];
      if (character === '"') {
        if (quoted && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          quoted = !quoted;
        }
      } else if (character === delimiter && !quoted) {
        fields.push(current);
        current = "";
      } else {
        current += character;
      }
    }
    fields.push(current);
    return fields;
  }

  function parseScimagoCsv(text) {
    const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/);
    const header = parseCsvLine(lines[0] || "", ";").map(function (value) {
      return value.trim();
    });
    const index = function (name) { return header.indexOf(name); };
    const idx = {
      title: index("Title"),
      issn: index("Issn"),
      sjr: index("SJR"),
      quartile: index("SJR Best Quartile"),
      hIndex: index("H index"),
      country: index("Country"),
      categories: index("Categories"),
    };
    if (Object.keys(idx).some(function (key) { return idx[key] < 0; })) {
      throw new Error("SCImago CSV 格式异常");
    }
    const map = new Map();
    const titleMap = new Map();
    const records = [];
    for (let i = 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line) continue;
      const cells = parseCsvLine(line, ";");
      if (cells.length < header.length) continue;
      const title = cells[idx.title] || "";
      const issns = String(cells[idx.issn] || "").split(",").map(issnKey).filter(Boolean);
      if (!issns.length) continue;
      const sjrRaw = String(cells[idx.sjr] || "").replace(/\./g, "").replace(",", ".");
      const record = {
        title: title,
        issns: issns,
        sjr: Number(sjrRaw) || 0,
        quartile: cells[idx.quartile] || "",
        hIndex: Number(cells[idx.hIndex]) || 0,
        country: cells[idx.country] || "",
        categories: cells[idx.categories] || "",
      };
      records.push(record);
      issns.forEach(function (key) {
        if (!map.has(key)) map.set(key, record);
      });
      const titleKey = TS.normalizeText(title);
      if (titleKey && !titleMap.has(titleKey)) titleMap.set(titleKey, record);
    }
    return { map: map, titleMap: titleMap, records: records };
  }

  function hydrateScimago(records) {
    const map = new Map();
    const titleMap = new Map();
    (Array.isArray(records) ? records : []).forEach(function (record) {
      if (!record || !Array.isArray(record.issns)) return;
      record.issns.forEach(function (key) {
        const normalized = issnKey(key);
        if (normalized && !map.has(normalized)) map.set(normalized, record);
      });
      const titleKey = TS.normalizeText(record.title || "");
      if (titleKey && !titleMap.has(titleKey)) titleMap.set(titleKey, record);
    });
    return { map: map, titleMap: titleMap };
  }

  function setScimagoReady(hydrated, autoPending) {
    state.scimago = {
      status: "ready",
      map: hydrated.map,
      titleMap: hydrated.titleMap,
      autoPending: !!autoPending,
      revealForId: autoPending ? state.selectedId || null : null,
      checked: true,
    };
  }

  let scimagoRestorePromise = null;
  let scimagoLoadPromise = null;
  const openScimagoDb = createDbOpener(SCIMAGO_DB, 1, SCIMAGO_STORE);

  async function readScimagoCache() {
    try {
      const db = await openScimagoDb();
      return await new Promise(function (resolve, reject) {
        const request = db.transaction(SCIMAGO_STORE, "readonly").objectStore(SCIMAGO_STORE).get(SCIMAGO_EDITION);
        request.onsuccess = function () {
          const value = request.result;
          resolve(value && value.edition === SCIMAGO_EDITION && Array.isArray(value.records) ? value : null);
        };
        request.onerror = function () { reject(request.error || new Error("读取缓存失败")); };
      });
    } catch (_) {
      return null;
    }
  }

  async function writeScimagoCache(records) {
    try {
      const db = await openScimagoDb();
      await new Promise(function (resolve, reject) {
        const request = db.transaction(SCIMAGO_STORE, "readwrite").objectStore(SCIMAGO_STORE)
          .put({ edition: SCIMAGO_EDITION, savedAt: Date.now(), records: records }, SCIMAGO_EDITION);
        request.onsuccess = function () { resolve(); };
        request.onerror = function () { reject(request.error || new Error("写入缓存失败")); };
      });
    } catch (_) {}
  }

  async function fetchScimagoText() {
    const controller = new AbortController();
    const timer = window.setTimeout(function () { controller.abort(); }, 60000);
    try {
      const response = await fetch(SCIMAGO_URL, {
        mode: "cors",
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.text();
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function restoreScimagoCache() {
    if (state.scimago.status !== "idle") return;
    const cached = await readScimagoCache();
    if (!cached || !cached.records.length) {
      state.scimago.checked = true;
      return;
    }
    setScimagoReady(hydrateScimago(cached.records), true);
    if (state.selectedId) renderResults();
  }

  function ensureScimagoRestore() {
    if (state.scimago.status !== "idle" || state.scimago.checked) return Promise.resolve();
    if (!scimagoRestorePromise) {
      scimagoRestorePromise = restoreScimagoCache().finally(function () {
        scimagoRestorePromise = null;
      });
    }
    return scimagoRestorePromise;
  }

  async function refreshPage() {
    if (!el.refreshBtn || el.refreshBtn.disabled) return;
    if (state.scimago.status === "loading") {
      setToast("SJR 正在加载…");
      return;
    }
    el.refreshBtn.disabled = true;
    const hasCache = state.scimago.status === "ready" || !!(await readScimagoCache());
    if (!hasCache) {
      window.location.reload();
      return;
    }
    el.refreshBtn.classList.add("is-refreshing");
    el.refreshBtn.setAttribute("aria-busy", "true");
    setToast("正在同步 SCImago…");
    try {
      const text = await fetchScimagoText();
      const parsed = parseScimagoCsv(text);
      if (!parsed.records.length) throw new Error("SCImago 数据为空");
      await writeScimagoCache(parsed.records);
      setScimagoReady(parsed, state.mode === "online");
      if (state.selectedId && state.mode === "online") renderResults();
      setToast("SCImago 已更新");
    } catch (_) {
      setToast("SCImago 同步失败");
    } finally {
      el.refreshBtn.disabled = false;
      el.refreshBtn.classList.remove("is-refreshing");
      el.refreshBtn.removeAttribute("aria-busy");
    }
  }

  function loadScimago() {
    if (state.scimago.status === "ready") return Promise.resolve();
    if (state.scimago.status === "loading" && scimagoLoadPromise) return scimagoLoadPromise;
    scimagoLoadPromise = runScimagoLoad().finally(function () {
      scimagoLoadPromise = null;
    });
    return scimagoLoadPromise;
  }

  async function runScimagoLoad() {
    if (state.scimago.status === "loading" || state.scimago.status === "ready") return;
    const cachedCheckDone = state.scimago.checked;
    state.scimago = { status: "loading", map: null, titleMap: null, autoPending: false, checked: true };
    if (state.selectedId) {
      const item = state.results.find(function (entry) { return entry.id === state.selectedId; });
      if (item) scheduleDetailRender(item);
    }
    try {
      const cached = cachedCheckDone ? null : await readScimagoCache();
      if (cached && cached.records.length) {
        setScimagoReady(hydrateScimago(cached.records), true);
      } else {
        const text = await fetchScimagoText();
        const parsed = parseScimagoCsv(text);
        if (!parsed.records.length) throw new Error("SCImago 数据为空");
        await writeScimagoCache(parsed.records);
        setScimagoReady(parsed, true);
      }
      if (state.selectedId) renderResults();
    } catch (_) {
      state.scimago = { status: "error", map: null, titleMap: null, autoPending: false, revealForId: null, checked: true };
      if (state.selectedId) {
        const item = state.results.find(function (entry) { return entry.id === state.selectedId; });
        if (item) scheduleDetailRender(item);
      }
    }
  }

  /* ---------------- Small rendering ---------------- */

  function positionToast() {
    if (!el.toast || !el.searchForm) return;
    const bottom = el.searchForm.getBoundingClientRect().bottom;
    if (!Number.isFinite(bottom)) return;
    el.toast.style.setProperty("--toast-top", Math.max(12, Math.round(bottom + 12)) + "px");
  }

  function setToast(message) {
    if (!el.toast) return;
    positionToast();
    el.toast.textContent = message;
    el.toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      el.toast.classList.remove("is-visible");
    }, 2400);
  }

  function setResultsHead(title, count) {
    if (el.resultsTitle) el.resultsTitle.textContent = title;
    if (el.resultCount) el.resultCount.textContent = count || "";
  }

  function updateModeUI() {
    const isWos = state.mode === "wos";
    if (el.queryInput) {
      el.queryInput.placeholder = isWos
        ? "筛选 " + formatNumber(state.wosRecords.length) + " 条 WoS 记录"
        : state.keywordSearch ? "输入关键词" : "输入论文标题";
    }
    const searchLabel = state.loading ? "检索中" : isWos ? "筛选" : "检索";
    if (el.searchBtnText) el.searchBtnText.textContent = searchLabel;
    if (el.searchBtn) el.searchBtn.setAttribute("aria-label", searchLabel);
    if (el.importBanner) el.importBanner.hidden = !isWos;
    if (isWos && el.importMeta) {
      el.importMeta.textContent = " · " + formatNumber(state.wosRecords.length) + " 条 · " + state.wosFileName;
    }
    if (el.doajFilterTab) el.doajFilterTab.hidden = isWos;
    if (isWos && state.filter === "doaj") state.filter = "all";
    updateFilterTabs();
    updateKeyUI();
  }

  function setSearchBusy(busy) {
    state.loading = busy;
    const label = busy ? "检索中" : state.mode === "wos" ? "筛选" : "检索";
    if (el.searchBtn) {
      el.searchBtn.disabled = busy;
      el.searchBtn.setAttribute("aria-label", label);
    }
    if (el.searchBtnText) el.searchBtnText.textContent = label;
  }

  function syncBodyResults() {
    document.body.classList.toggle("has-results", state.loading || (state.results.length > 0 && !state.error));
  }

  function setDetailVisible(visible) {
    if (el.detailColumn) el.detailColumn.hidden = !visible;
    document.body.classList.toggle("detail-visible", !!visible);
    if (!visible) clearZoteroMetadata();
  }

  function updateFilterTabs() {
    $$(".filter-tab").forEach(function (tab) {
      const active = tab.dataset.filter === state.filter;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function resetFilters() {
    state.filter = "all";
    state.year = "all";
    state.type = "all";
    state.sort = "relevance";
    if (el.yearSelect) el.yearSelect.value = "all";
    if (el.typeSelect) el.typeSelect.value = "all";
    if (el.sortSelect) el.sortSelect.value = "relevance";
    updateFilterTabs();
  }

  function populateYears(items) {
    if (!el.yearSelect) return;
    const years = Array.from(new Set(items.map(function (item) { return String(item.year || ""); })
      .filter(Boolean))).sort(function (a, b) { return Number(b) - Number(a); });
    if (state.year !== "all" && !years.includes(state.year)) state.year = "all";
    el.yearSelect.innerHTML = '<option value="all">年份</option>' + years.map(function (year) {
      return '<option value="' + escAttr(year) + '">' + esc(year) + "</option>";
    }).join("");
    el.yearSelect.value = state.year;
  }

  function cancelActiveRequests() {
    ["controller", "doajController", "easyScholarController", "europePmcController", "wikidataController"]
      .forEach(function (key) {
        if (state[key]) state[key].abort();
        state[key] = null;
      });
    cancelAcceptanceFetch();
    easyScholarCancelHover();
  }

  function beginRequestCycle() {
    cancelActiveRequests();
    state.loadSeq += 1;
    return state.loadSeq;
  }

  function renderStart() {
    closeMobileDetail({ skipFocus: true });
    beginRequestCycle();
    state.mode = "online";
    state.query = "";
    state.keywordSearch = false;
    state.results = [];
    state.meta = null;
    state.error = null;
    state.loading = false;
    state.selectedId = null;
    state.staggerResults = false;
    state.wosRecords = [];
    state.wosFileName = "";
    state.expandedAuthors.clear();
    state.expandedAbstract.clear();
    state.expandedMetrics.clear();
    state.easyScholarCache.clear();
    resetFilters();
    populateYears([]);
    if (el.queryInput) el.queryInput.value = "";
    if (el.clearBtn) el.clearBtn.hidden = true;
    updateModeUI();
    setSearchBusy(false);
    setResultsHead("示例", "");
    if (el.filterBar) el.filterBar.hidden = true;
    if (el.importBanner) el.importBanner.hidden = true;
    syncBodyResults();
    syncUrl("");
    updateRisState();
    el.resultList.setAttribute("aria-busy", "false");
    el.resultList.innerHTML = '<div class="examples">' +
      EXAMPLES.map(function (query) {
        return '<button class="example-item" type="button" data-example="' + escAttr(query) + '">' +
          esc(query) + "</button>";
      }).join("") + "</div>";
    el.detailPanel.innerHTML = "";
    setDetailVisible(false);
    window.scrollTo({ top: 0, behavior: "instant" });
    scheduleStickyUpdate();
  }

  function matchesFilters(item) {
    if (!String(item.title || "").trim()) return false;
    if (state.filter === "oa" && !isOpenAccess(item)) return false;
    if (state.filter === "doaj" && !isDoaj(item)) return false;
    if (state.year !== "all" && String(item.year || "") !== state.year) return false;
    if (state.type !== "all" && typeGroup(item) !== state.type) return false;
    return true;
  }

  function getVisibleResults() {
    const list = state.results.filter(matchesFilters);
    if (state.sort === "relevance" && state.keywordSearch) return list;
    if (state.sort === "cited") {
      list.sort(function (a, b) {
        return (Number(b.cited) || 0) - (Number(a.cited) || 0) || (Number(b.year) || 0) - (Number(a.year) || 0);
      });
    } else if (state.sort === "year") {
      list.sort(function (a, b) {
        return (Number(b.year) || 0) - (Number(a.year) || 0) || (Number(b.cited) || 0) - (Number(a.cited) || 0);
      });
    } else if (state.query) {
      list.sort(function (a, b) {
        return (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0) ||
          (Number(b.cited) || 0) - (Number(a.cited) || 0);
      });
    } else {
      list.sort(function (a, b) {
        return (Number(b.year) || 0) - (Number(a.year) || 0) || (Number(b.cited) || 0) - (Number(a.cited) || 0);
      });
    }
    return list;
  }

  function ensureSelected(visible) {
    if (!visible.length) {
      state.selectedId = null;
      return null;
    }
    let selected = visible.find(function (item) { return item.id === state.selectedId; });
    if (!selected) {
      selected = visible[0];
      state.selectedId = selected.id;
    }
    return selected;
  }

  function resultCardHtml(item, selected, index) {
    const journal = item.journal || "期刊信息未收录";
    const cited = Number(item.cited) || 0;
    const badges = [];
    if (isDoaj(item)) badges.push('<span class="badge badge-doaj">DOAJ</span>');
    else if (isOpenAccess(item)) badges.push('<span class="badge badge-oa">OA</span>');
    const sjr = state.mode === "online" ? scimagoRecord(item) : null;
    if (sjr && sjr.quartile) badges.push('<span class="badge badge-sjr">SJR ' + esc(sjr.quartile) + "</span>");
    return '<button class="result-item' + (selected ? " is-selected" : "") + '" ' +
      'style="--i:' + Math.min(index, 10) + '" ' +
      'type="button" data-result-id="' + escAttr(item.id) + '" aria-pressed="' + (selected ? "true" : "false") + '">' +
      '<span class="result-title">' + highlightTitle(item.title, state.query) + "</span>" +
      '<span class="result-authors">' + authorLine(item) + "</span>" +
      '<span class="result-foot">' +
        '<span class="badge-row">' + badges.join("") + dateBadge(item) + "</span>" +
        '<span class="result-journal">' + esc(journal) + "</span>" +
        (cited ? '<span class="result-cited">' + formatNumber(cited) + " 次被引</span>" : "") +
      "</span>" +
    "</button>";
  }

  function filterEmptyHtml() {
    return '<div class="empty-block"><p>当前筛选没有结果。</p>' +
      '<button class="text-action" type="button" data-action="reset-filter">清除筛选</button></div>';
  }

  function emptyResultsHtml() {
    return '<div class="empty-block">' +
      "<p>没有找到接近的标题。</p>" +
      '<div class="empty-actions">' +
        '<button class="text-action" type="button" data-action="clear-search">换个标题</button>' +
        '<button class="text-action" type="button" data-open-import>导入 WoS 文件</button>' +
      "</div></div>";
  }

  function renderResults() {
    updateRisState();
    const stagger = state.staggerResults;
    state.staggerResults = false;
    syncBodyResults();
    el.resultList.setAttribute("aria-busy", "false");
    el.resultList.classList.toggle("is-staggering", false);
    if (state.error) {
      renderError(state.error);
      return;
    }
    if (!state.results.length) {
      state.selectedId = null;
      cancelAcceptanceFetch();
      setResultsHead("没有结果", "0");
      if (el.filterBar) el.filterBar.hidden = true;
      el.resultList.innerHTML = emptyResultsHtml();
      el.detailPanel.innerHTML = "";
      syncResultUrl(null);
      setDetailVisible(false);
      return;
    }

    const allVisible = getVisibleResults();
    const visible = allVisible.slice(0, MAX_RENDERED_RESULTS);
    const previous = state.selectedId;
    const selected = ensureSelected(visible);
    const changed = selected && selected.id !== previous;

    if (!allVisible.length) {
      state.selectedId = null;
      cancelAcceptanceFetch();
      el.resultList.innerHTML = filterEmptyHtml();
      if (el.resultCount) el.resultCount.textContent = "0 / " + formatNumber(state.results.length);
      if (el.filterBar) el.filterBar.hidden = false;
      el.detailPanel.innerHTML = "";
      syncResultUrl(null);
      setDetailVisible(false);
      return;
    }

    let html = "";
    if (state.meta && state.meta.lowConfidence && state.mode === "online") {
      html += '<p class="result-note">近似结果</p>';
    }
    html += visible.map(function (item, index) {
      return resultCardHtml(item, selected && item.id === selected.id, index);
    }).join("");
    if (allVisible.length > MAX_RENDERED_RESULTS) {
      html += '<p class="result-note">仅显示前 ' + MAX_RENDERED_RESULTS + " 条，请补充标题关键词。</p>";
    }
    el.resultList.innerHTML = html;
    el.resultList.classList.toggle("is-staggering", stagger && visible.length > 0);
    if (el.resultCount) {
      const filtered = state.filter !== "all" || state.year !== "all" || state.type !== "all";
      el.resultCount.textContent = filtered
        ? formatNumber(allVisible.length) + " / " + formatNumber(state.results.length)
        : formatNumber(state.results.length) + " 条";
    }
    if (el.filterBar) el.filterBar.hidden = false;
    updateFilterTabs();
    syncResultUrl(selected);
    const hasDetail = el.detailPanel && el.detailPanel.querySelector(".paper");
    if (changed || !hasDetail) {
      showDetail(selected, { resetScroll: true, animate: true });
    } else {
      renderDetail(selected, { resetScroll: false });
    }
  }

  function renderLoading() {
    updateRisState();
    syncBodyResults();
    setResultsHead("检索中", "");
    if (el.filterBar) el.filterBar.hidden = true;
    el.resultList.setAttribute("aria-busy", "true");
    el.resultList.classList.remove("is-staggering");
    el.resultList.innerHTML = [0, 1, 2].map(function () {
      return '<div class="skeleton"><span></span><span></span><span></span></div>';
    }).join("");
    el.detailPanel.innerHTML = "";
    setDetailVisible(false);
  }

  function renderError(error) {
    updateRisState();
    state.error = error;
    state.selectedId = null;
    cancelAcceptanceFetch();
    syncBodyResults();
    setResultsHead("检索中断", "");
    el.resultList.setAttribute("aria-busy", "false");
    el.resultList.classList.remove("is-staggering");
    if (el.filterBar) el.filterBar.hidden = true;
    const message = error && (error.code === "network" || error.code === "timeout")
      ? "在线接口未响应。可以重试，或导入 WoS 文件。"
      : (error && error.message) || "检索失败。";
    el.resultList.innerHTML = '<div class="empty-block">' +
      "<p>" + esc(message) + "</p>" +
      '<div class="empty-actions">' +
        '<button class="text-action" type="button" data-action="retry">重试</button>' +
        '<button class="text-action" type="button" data-open-import>导入 WoS 文件</button>' +
      "</div></div>";
    el.detailPanel.innerHTML = "";
    setDetailVisible(false);
    setSearchBusy(false);
  }

  /* ---------------- Detail ---------------- */

  function journalSection(item) {
    const issns = (item.issns || []).slice(0, 2);
    const issnText = issns.map(TS.formatIssn).filter(Boolean).join(" / ");
    const issnLink = issns.length ? "https://portal.issn.org/resource/ISSN/" + encodeURIComponent(issns[0]) : "";
    const flags = [];
    if (isDoaj(item)) flags.push("DOAJ");
    else if (isOpenAccess(item)) flags.push("开放获取");
    const publisher = item.publisher ? esc(item.publisher) : "";
    return '<section class="paper-section">' +
      '<div class="section-head"><h3>期刊</h3>' +
        (issnLink
          ? '<a class="section-link" href="' + escAttr(issnLink) + '" target="_blank" rel="noopener noreferrer">' + esc(issnText) + "</a>"
          : "") +
      "</div>" +
      '<p class="journal-name">' + esc(item.journal || "期刊信息未收录") + "</p>" +
      (publisher || flags.length
        ? '<p class="journal-meta">' + [publisher, flags.join(" · ")].filter(Boolean).join(" · ") + "</p>"
        : "") +
    "</section>";
  }

  function abstractSection(item) {
    const text = String(item.abstract || "").trim();
    if (!text) return "";
    const expanded = state.expandedAbstract.has(item.id);
    const canToggle = text.length > 360;
    const wrapClass = "abstract-wrap" + (canToggle ? " is-expandable" : "") + (expanded ? " is-open" : "");
    return '<section class="paper-section">' +
      '<div class="section-head"><h3>摘要</h3></div>' +
      '<div class="' + wrapClass + '"><p class="abstract">' + esc(text) + "</p></div>" +
      (canToggle
        ? '<button class="more-button" type="button" data-action="toggle-abstract" data-id="' + escAttr(item.id) +
            '" aria-expanded="' + (expanded ? "true" : "false") + '">' + (expanded ? "收起" : "展开") + "</button>"
        : "") +
    "</section>";
  }

  function keywordsSection(item) {
    const groups = [];
    if (Array.isArray(item.wosCategories) && item.wosCategories.length) {
      groups.push({ label: "WoS", values: item.wosCategories, searchable: false });
    }
    if (Array.isArray(item.keywords) && item.keywords.length) {
      groups.push({ label: "关键词", values: item.keywords, searchable: true });
    }
    if (Array.isArray(item.topics) && item.topics.length) {
      groups.push({
        label: "主题",
        values: item.topics.map(function (topic) { return topic.name; }),
        searchable: true,
      });
    }
    if (!groups.length) return "";
    return '<section class="paper-section">' +
      '<div class="section-head"><h3>关键词</h3></div>' +
      groups.map(function (group) {
        return '<div class="chip-line">' +
          '<span class="chip-label">' + esc(group.label) + "</span>" +
          '<span class="chip-tags">' +
            group.values.map(function (value) {
              if (!group.searchable) return '<span class="chip">' + esc(value) + "</span>";
              return '<button class="chip chip-button" type="button" data-action="search-tag" ' +
                'data-tag="' + escAttr(value) + '" aria-label="用 ' + escAttr(value) + ' 检索">' +
                esc(value) + "</button>";
            }).join("") +
          "</span>" +
        "</div>";
      }).join("") +
    "</section>";
  }

  function metadataSection(item) {
    const doi = TS.normalizeDoi(item.doi);
    const doiHref = doi ? TS.doiUrl(doi) : "";
    const pages = [item.volume ? "Vol. " + item.volume : "", item.issue ? "No. " + item.issue : "", item.page || ""]
      .filter(Boolean).join(" · ");
    const wosLink = item.ut && /^WOS:/i.test(item.ut)
      ? "https://www.webofscience.com/wos/woscc/full-record/" + encodeURIComponent(item.ut)
      : "";
    const scholar = "https://scholar.google.com/scholar?q=" + encodeURIComponent(item.title || "");
    const actions = [
      '<button class="action" type="button" data-action="copy-citation" data-id="' + escAttr(item.id) + '">' + icon("copy") + "引文</button>",
      doiHref ? '<a class="action" href="' + escAttr(doiHref) + '" target="_blank" rel="noopener noreferrer">' + icon("external") + "DOI</a>" : "",
      item.oaUrl ? '<a class="action" href="' + escAttr(item.oaUrl) + '" target="_blank" rel="noopener noreferrer">' + icon("external") + "全文</a>" : "",
      wosLink ? '<a class="action" href="' + escAttr(wosLink) + '" target="_blank" rel="noopener noreferrer">' + icon("external") + "WoS</a>" : "",
      '<a class="action" href="' + escAttr(scholar) + '" target="_blank" rel="noopener noreferrer">' + icon("search") + "Scholar</a>",
      '<button class="action" type="button" data-action="save-zotero" data-id="' + escAttr(item.id) + '" title="下载 RIS；也可用浏览器 Zotero Connector 保存当前论文">' + icon("file") + "Zotero</button>",
    ].filter(Boolean).join("");

    return '<section class="paper-section">' +
      '<div class="section-head"><h3>记录</h3></div>' +
      '<dl class="facts">' +
        "<div><dt>DOI</dt><dd>" + (doiHref ? '<a href="' + escAttr(doiHref) + '" target="_blank" rel="noopener noreferrer">' + esc(doi) + "</a>" : "—") + "</dd></div>" +
        "<div><dt>卷 / 期 / 页</dt><dd>" + esc(pages || "—") + "</dd></div>" +
        "<div><dt>类型</dt><dd>" + esc(typeLabel(item.type)) + "</dd></div>" +
        "<div><dt>被引</dt><dd>" + formatNumber(item.cited || 0) + " · " + esc(citationSourceLabel(item)) + "</dd></div>" +
        "<div><dt>来源</dt><dd>" + esc(sourceLabel(item)) + "</dd></div>" +
        (item.ut ? "<div><dt>UT</dt><dd>" + esc(item.ut) + "</dd></div>" : "") +
      "</dl>" +
      '<div class="actions">' + actions + "</div>" +
    "</section>";
  }

  function removeZoteroMeta() {
    document.head.querySelectorAll('meta[data-zotero-meta="1"]').forEach(function (node) {
      node.remove();
    });
  }

  function addZoteroMeta(name, value) {
    const content = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    if (!content) return;
    const meta = document.createElement("meta");
    meta.setAttribute("name", name);
    meta.setAttribute("content", content);
    meta.setAttribute("data-zotero-meta", "1");
    document.head.appendChild(meta);
  }

  function zoteroMetaSignatureFor(item) {
    return [
      item.id,
      item.title,
      (item.authors || []).slice(0, 100).map(formatAuthorName).join("|"),
      item.publicationDate,
      item.year,
      item.type,
      item.isProceedings ? 1 : 0,
      item.journal,
      item.volume,
      item.issue,
      item.page,
      item.doi,
      item.pmid,
      (item.issns || []).join(","),
      item.publisher,
      item.abstract,
      (item.keywords || []).join("|"),
      item.oaUrl,
      item.url,
    ].join("\u0001");
  }

  function scheduleZoteroUpdate() {
    if (zoteroMetaTimer) window.clearTimeout(zoteroMetaTimer);
    zoteroMetaTimer = window.setTimeout(function () {
      zoteroMetaTimer = null;
      document.dispatchEvent(new Event("ZoteroItemUpdated", { bubbles: true, cancelable: true }));
    }, 90);
  }

  function updateZoteroMetadata(item) {
    const signature = zoteroMetaSignatureFor(item);
    if (zoteroMetaActive && signature === zoteroMetaSignature) return;
    removeZoteroMeta();
    zoteroMetaActive = true;
    zoteroMetaSignature = signature;
    document.title = item.title ? item.title + " · " + SITE_NAME : DEFAULT_TITLE;

    addZoteroMeta("citation_title", item.title);
    (item.authors || []).slice(0, 100).forEach(function (author) {
      addZoteroMeta("citation_author", formatAuthorName(author));
    });

    const date = item.publicationDate || (item.year ? String(item.year) : "");
    addZoteroMeta("citation_date", date);
    if (/^\d{4}$/.test(date)) addZoteroMeta("citation_year", date);

    const kind = itemKind(item);
    if (kind === "conference") addZoteroMeta("citation_conference_title", item.journal);
    else if (kind === "chapter") addZoteroMeta("citation_book_title", item.journal);
    else if (kind === "thesis") addZoteroMeta("citation_dissertation_institution", item.publisher || item.journal);
    else if (kind === "report") addZoteroMeta("citation_technical_report_institution", item.publisher || item.journal);
    else if (kind === "journal") addZoteroMeta("citation_journal_title", item.journal);

    if (item.issns && item.issns.length) {
      addZoteroMeta("citation_issn", TS.formatIssn(item.issns[0]) || item.issns[0]);
    }
    addZoteroMeta("citation_volume", item.volume);
    addZoteroMeta("citation_issue", item.issue);
    const pageParts = String(item.page || "").split(/\s*[-–—]\s*/);
    addZoteroMeta("citation_firstpage", pageParts[0]);
    addZoteroMeta("citation_lastpage", pageParts[1]);
    addZoteroMeta("citation_doi", item.doi);
    addZoteroMeta("citation_pmid", item.pmid);
    addZoteroMeta("citation_publisher", item.publisher);
    addZoteroMeta("citation_abstract", item.abstract);
    if (item.keywords && item.keywords.length) {
      addZoteroMeta("citation_keywords", item.keywords.join("; "));
    }

    const doiUrl = item.doi ? TS.doiUrl(item.doi) : "";
    addZoteroMeta("citation_public_url", doiUrl || item.url);
    if (item.oaUrl && /\.pdf(?:$|[?#])/i.test(item.oaUrl)) {
      addZoteroMeta("citation_pdf_url", item.oaUrl);
    }
    scheduleZoteroUpdate();
  }

  function clearZoteroMetadata() {
    if (!zoteroMetaActive) return;
    removeZoteroMeta();
    zoteroMetaActive = false;
    zoteroMetaSignature = "";
    document.title = DEFAULT_TITLE;
    scheduleZoteroUpdate();
  }

  function renderDetail(item, options) {
    if (!el.detailPanel) return;
    if (!item) {
      el.detailPanel.innerHTML = "";
      setDetailVisible(false);
      return;
    }
    setDetailVisible(true);
    easyScholarPrepare(item);
    prepareEuropePmc(item);
    prepareWikidata(item);
    const opts = options || {};
    const scroller = window.matchMedia("(max-width: 900px)").matches ? el.detailColumn : el.detailPanel;
    const oldScroll = scroller ? scroller.scrollTop : 0;
    const bits = [item.journal || "期刊信息未收录", typeLabel(item.type)];
    if (item.volume) bits.push("Vol. " + item.volume);
    if (item.issue) bits.push("No. " + item.issue);

    el.detailPanel.innerHTML = '<article class="paper">' +
      '<header class="paper-head">' +
        '<h2 class="paper-title">' + highlightTitle(item.title, state.query) + "</h2>" +
        '<p class="paper-sub">' + bits.map(esc).join(" · ") + "</p>" +
        publicationBlockHtml(item) +
      "</header>" +
      journalSection(item) +
      metricsSection(item) +
      enrichmentSection(item) +
      authorsSection(item) +
      abstractSection(item) +
      keywordsSection(item) +
      metadataSection(item) +
    "</article>";
    if (scroller) scroller.scrollTop = opts.resetScroll ? 0 : oldScroll;
    if (opts.reveal === "authors") {
      const revealTarget = el.detailPanel.querySelector(".author-grid");
      if (revealTarget) revealTarget.classList.add("is-unfolding");
    }
    loadAcceptanceDate(item);
    updateZoteroMetadata(item);
    updateStickyState();
  }

  function scheduleDetailRender(item) {
    if (!item || state.selectedId !== item.id) return;
    detailRenderItem = item;
    if (detailRenderRaf) return;
    detailRenderRaf = window.requestAnimationFrame(function () {
      detailRenderRaf = 0;
      const pending = detailRenderItem;
      detailRenderItem = null;
      if (pending && state.selectedId === pending.id) renderDetail(pending, { resetScroll: false });
    });
  }

  function animateDetailSwitch() {
    const paper = el.detailPanel && el.detailPanel.querySelector(".paper");
    if (!paper || paper._detailSwitched) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    paper._detailSwitched = true;
    const animation = paper.animate([
      { opacity: 0.2, transform: "translateY(12px) scale(0.994)" },
      { opacity: 1, transform: "translateY(0) scale(1)" },
    ], {
      duration: 460,
      easing: "cubic-bezier(0.16, 1, 0.3, 1)",
      fill: "both",
    });
    animation.onfinish = function () { animation.cancel(); };
  }

  function animateDisclosure(target, open, collapsedHeight) {
    if (!target) return;
    if (target._disclosureTimer) window.clearTimeout(target._disclosureTimer);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const startHeight = target.getBoundingClientRect().height;
    target.style.maxHeight = startHeight + "px";
    target.classList.toggle("is-open", open);
    void target.offsetHeight;
    if (reduce) {
      target.style.maxHeight = open ? "none" : collapsedHeight;
      return;
    }
    target.style.maxHeight = open ? target.scrollHeight + "px" : collapsedHeight;
    target._disclosureTimer = window.setTimeout(function () {
      target.style.maxHeight = open ? "none" : "";
      target._disclosureTimer = null;
    }, 560);
  }

  async function showDetail(item, options) {
    const opts = options || {};
    clearZoteroMetadata();
    updateZoteroMetadata(item);
    renderDetail(item, opts);
    if (opts.animate) animateDetailSwitch();
  }

  async function selectResult(id) {
    const item = state.results.find(function (entry) { return entry.id === id; });
    if (!item) return;
    easyScholarCancelHover();
    // A manual item switch should never inherit a pending auto reveal.
    if (state.selectedId && state.selectedId !== id) state.scimago.autoPending = false;
    state.selectedId = id;
    syncResultUrl(item);
    $$(".result-item", el.resultList).forEach(function (node) {
      const active = node.dataset.resultId === id;
      node.classList.toggle("is-selected", active);
      node.setAttribute("aria-pressed", active ? "true" : "false");
    });
    if (window.matchMedia("(max-width: 900px)").matches) {
      if (mobileDetailTimer) {
        window.clearTimeout(mobileDetailTimer);
        mobileDetailTimer = null;
      }
      document.body.classList.remove("detail-closing");
      document.body.classList.add("detail-open");
      updateStickyState();
      if (el.closeDetailBtn) el.closeDetailBtn.focus({ preventScroll: true });
      if (el.detailColumn) el.detailColumn.scrollTop = 0;
    }
    await showDetail(item, { resetScroll: true, animate: true });
  }

  function closeMobileDetail(options) {
    const opts = options || {};
    const finish = function () {
      mobileDetailTimer = null;
      document.body.classList.remove("detail-open", "detail-closing");
      if (!opts.skipFocus) {
        const selected = el.resultList && el.resultList.querySelector(".result-item.is-selected");
        if (selected) selected.focus({ preventScroll: true });
      }
      updateStickyState();
    };
    if (!document.body.classList.contains("detail-open") || !el.detailColumn) {
      finish();
      return;
    }
    if (mobileDetailTimer) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        !window.matchMedia("(max-width: 900px)").matches) {
      finish();
      return;
    }
    document.body.classList.add("detail-closing");
    mobileDetailTimer = window.setTimeout(finish, 260);
  }

  /* ---------------- Acceptance dates ---------------- */

  function cancelAcceptanceFetch() {
    if (state.acceptanceController) state.acceptanceController.abort();
    state.acceptanceController = null;
    state.acceptanceItemId = null;
  }

  function loadAcceptanceDate(item) {
    if (!item || state.mode === "wos" || item.isWos || !item.doi) return;
    if (item._acceptanceResolved || item._acceptanceLoading) return;
    if (state.acceptanceController && state.acceptanceItemId !== item.id) cancelAcceptanceFetch();
    if (!state.acceptanceController) {
      state.acceptanceController = new AbortController();
      state.acceptanceItemId = item.id;
    }
    const controller = state.acceptanceController;
    item._acceptanceLoading = true;
    TS.fetchAcceptanceDate(item.doi, { signal: controller.signal }).then(function (result) {
      item._acceptanceResolved = true;
      if (result && result !== item.publicationDate) item.acceptanceDate = result;
      if (result && state.mode === "online") scheduleDetailRender(item);
    }).catch(function (error) {
      if (error && error.code === "aborted") return;
      item._acceptanceResolved = true;
    }).finally(function () {
      item._acceptanceLoading = false;
      if (state.acceptanceController === controller) {
        state.acceptanceController = null;
        state.acceptanceItemId = null;
      }
    });
  }

  /* ---------------- Sticky search ---------------- */

  function updateStickyMetrics() {
    if (!el.topbar) return;
    document.documentElement.style.setProperty("--topbar-h", el.topbar.offsetHeight + "px");
    if (el.searchSticky) {
      document.documentElement.style.setProperty("--search-h", el.searchSticky.offsetHeight + "px");
    }
  }

  function updateStickyState() {
    if (!el.searchSticky || !el.topbar) return;
    const stuck = el.searchSticky.getBoundingClientRect().top <= el.topbar.offsetHeight + 1;
    el.searchSticky.classList.toggle("is-stuck", stuck);
    document.body.classList.toggle("search-stuck", stuck);
  }

  function scheduleStickyUpdate() {
    if (state.stickyRaf) return;
    state.stickyRaf = window.requestAnimationFrame(function () {
      state.stickyRaf = null;
      updateStickyState();
    });
  }

  function scrollToWorkspace() {
    if (!el.workspace) return;
    const offset = el.topbar.offsetHeight + el.searchSticky.offsetHeight;
    const top = el.workspace.getBoundingClientRect().top + window.scrollY - offset;
    if (window.scrollY < top - 80) window.scrollTo({ top: top + 2, behavior: "smooth" });
  }

  /* ---------------- Search ---------------- */

  function captureSearchLift() {
    if (!el.searchForm) return;
    searchLiftStart = el.searchForm.getBoundingClientRect();
  }

  function playSearchLift() {
    const start = searchLiftStart;
    searchLiftStart = null;
    if (!start || !el.searchForm) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    window.requestAnimationFrame(function () {
      const end = el.searchForm.getBoundingClientRect();
      const dx = start.left - end.left;
      const dy = start.top - end.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      if (searchLiftAnimation) searchLiftAnimation.cancel();
      el.searchSticky.classList.add("is-lifting");
      searchLiftAnimation = el.searchForm.animate([
        { transform: "translate3d(" + dx + "px," + dy + "px,0) scale(0.985)" },
        { transform: "translate3d(" + dx * 0.22 + "px," + (dy * 0.22 - 2) + "px,0) scale(1.004)", offset: 0.55 },
        { transform: "translate3d(0,0,0) scale(1)" },
      ], {
        duration: 950,
        easing: "cubic-bezier(0.22, 0.61, 0.36, 1)",
        fill: "both",
      });
      searchLiftAnimation.onfinish = function () {
        el.searchSticky.classList.remove("is-lifting");
        if (searchLiftAnimation) searchLiftAnimation.cancel();
        searchLiftAnimation = null;
      };
    });
  }

  async function runOnlineSearch(query, options) {
    const opts = options || {};
    const keyword = !!opts.keyword;
    const preferredId = opts.preferredId || "";
    const trimmed = String(query || "").trim();
    if (!trimmed) {
      setToast("先输入一个论文标题。");
      el.queryInput.focus();
      return;
    }
    captureSearchLift();
    closeMobileDetail({ skipFocus: true });
    const seq = beginRequestCycle();
    const controller = new AbortController();
    state.controller = controller;
    let timedOut = false;
    const searchTimer = window.setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, 45000);
    state.mode = "online";
    state.query = trimmed;
    state.keywordSearch = keyword;
    state.results = [];
    state.meta = null;
    state.error = null;
    state.selectedId = null;
    state.expandedAuthors.clear();
    state.expandedAbstract.clear();
    state.expandedMetrics.clear();
    state.easyScholarCache.clear();
    resetFilters();
    populateYears([]);
    if (el.queryInput) el.queryInput.value = trimmed;
    if (el.clearBtn) el.clearBtn.hidden = false;
    syncUrl(trimmed, keyword ? "keyword" : "");
    setSearchBusy(true);
    updateModeUI();
    renderLoading();
    updateStickyMetrics();
    playSearchLift();
    try {
      const response = keyword
        ? await TS.searchKeyword(trimmed, { signal: controller.signal })
        : await TS.searchOnline(trimmed, { signal: controller.signal });
      if (seq !== state.loadSeq) return;
      state.results = response.results || [];
      state.meta = response.meta || null;
      setSearchBusy(false);
      updateModeUI();
      if (state.results.length) {
        const preferred = preferredId
          ? state.results.find(function (item) { return item.id === preferredId; })
          : null;
        state.selectedId = (preferred || state.results[0]).id;
        state.staggerResults = true;
        setResultsHead("结果", "");
        populateYears(state.results);
        renderResults();
        ensureDoaj(state.results, seq);
        scrollToWorkspace();
      } else {
        setResultsHead("没有结果", "0");
        renderResults();
      }
    } catch (error) {
      if (seq !== state.loadSeq) return;
      if (timedOut) {
        setSearchBusy(false);
        renderError({ code: "timeout", message: "检索超时，请检查网络后重试。" });
        return;
      }
      if (error && error.code === "aborted") return;
      setSearchBusy(false);
      renderError(error);
    } finally {
      window.clearTimeout(searchTimer);
      if (state.controller === controller) state.controller = null;
      if (seq === state.loadSeq) state.loading = false;
    }
  }

  function runWosFilter(query) {
    const trimmed = String(query || "").trim();
    captureSearchLift();
    closeMobileDetail({ skipFocus: true });
    beginRequestCycle();
    state.mode = "wos";
    state.query = trimmed;
    state.keywordSearch = false;
    state.error = null;
    const filtered = TS.rankItems(state.wosRecords, trimmed);
    state.results = filtered;
    state.selectedId = null;
    state.staggerResults = true;
    state.expandedAuthors.clear();
    state.expandedAbstract.clear();
    state.expandedMetrics.clear();
    resetFilters();
    populateYears(filtered);
    setSearchBusy(false);
    setResultsHead(trimmed ? "WoS 筛选" : "WoS", "");
    syncUrl("");
    renderResults();
    updateModeUI();
    playSearchLift();
    scrollToWorkspace();
  }

  function submitSearch(event) {
    if (event) event.preventDefault();
    const query = el.queryInput.value.trim();
    if (state.mode === "wos") {
      runWosFilter(query);
      return;
    }
    if (!query) {
      setToast("先输入一个论文标题。");
      el.queryInput.focus();
      return;
    }
    runOnlineSearch(query, { keyword: state.keywordSearch && query === state.query });
  }

  /* ---------------- Import ---------------- */

  function openImportDialog() {
    if (!el.importDialog) return;
    setImportStatus("", "");
    showDialog(el.importDialog);
  }

  function showDialog(dialog) {
    if (!dialog) return;
    const timer = dialogTimers.get(dialog);
    if (timer) {
      window.clearTimeout(timer);
      dialogTimers.delete(dialog);
    }
    dialog.classList.remove("is-closing");
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute("open", "open");
    }
  }

  function closeDialog(dialog) {
    if (!dialog || dialogTimers.has(dialog)) return;
    dialog.classList.add("is-closing");
    const timer = window.setTimeout(function () {
      dialogTimers.delete(dialog);
      dialog.classList.remove("is-closing");
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else dialog.removeAttribute("open");
    }, 220);
    dialogTimers.set(dialog, timer);
  }

  function setImportStatus(message, kind) {
    if (!el.importStatus) return;
    el.importStatus.textContent = message || "";
    el.importStatus.className = "import-status" + (kind ? " is-" + kind : "");
    el.importStatus.hidden = !message;
  }

  async function handleWosFile(file) {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setImportStatus("文件超过 25 MB。", "error");
      if (el.wosFileInput) el.wosFileInput.value = "";
      return;
    }
    el.dropZone.classList.add("is-loading");
    setImportStatus("正在解析…", "working");
    try {
      const text = await TS.readFileText(file);
      const records = TS.parseWosText(text);
      if (!records.length) {
        setImportStatus("没有识别到 WoS 记录。", "error");
        return;
      }
      beginRequestCycle();
      setSearchBusy(false);
      state.mode = "wos";
      state.keywordSearch = false;
      state.wosRecords = records;
      state.wosFileName = file.name;
      state.results = records;
      state.query = "";
      state.meta = null;
      state.error = null;
      state.loading = false;
      state.selectedId = null;
      state.staggerResults = true;
      state.expandedAuthors.clear();
      state.expandedAbstract.clear();
      state.expandedMetrics.clear();
      state.easyScholarCache.clear();
      if (el.queryInput) el.queryInput.value = "";
      if (el.clearBtn) el.clearBtn.hidden = true;
      resetFilters();
      populateYears(records);
      updateModeUI();
      setSearchBusy(false);
      setResultsHead("WoS", "");
      syncUrl("");
      renderResults();
      closeDialog(el.importDialog);
      setToast("已导入 " + formatNumber(records.length) + " 条");
      updateStickyMetrics();
      window.setTimeout(scrollToWorkspace, 50);
    } catch (error) {
      setImportStatus("读取失败：" + (error.message || "未知错误"), "error");
    } finally {
      el.dropZone.classList.remove("is-loading");
      if (el.wosFileInput) el.wosFileInput.value = "";
    }
  }

  function resetToOnline() {
    renderStart();
    el.queryInput.focus();
  }

  /* ---------------- Key settings ---------------- */

  async function easyScholarVerifyKey(key) {
    const payload = await TS.easyScholarFetchRank("Nature", key, { timeout: 15000 });
    return !!(payload && payload.code === 200);
  }

  async function saveKeyFromSettings() {
    const value = el.easyScholarKeyInput ? el.easyScholarKeyInput.value.trim() : "";
    if (!value) {
      setKeyStatus("请输入 Key。", "error");
      return;
    }
    const seq = ++keySaveSeq;
    if (el.saveKeyBtn) {
      el.saveKeyBtn.disabled = true;
      el.saveKeyBtn.textContent = "保存中…";
    }
    if (el.clearKeyBtn) el.clearKeyBtn.disabled = true;
    setKeyStatus("正在验证…", "working");
    try {
      const valid = await easyScholarVerifyKey(value);
      if (seq !== keySaveSeq) return;
      if (!valid) {
        setKeyStatus("无法验证，请检查 Key 或稍后再试。", "error");
        return;
      }
      const stored = await saveEncryptedKey(value);
      if (seq !== keySaveSeq) {
        await clearSavedKey();
        return;
      }
      state.easyScholarKey = value;
      state.easyScholarKeyError = "";
      state.easyScholarCache.clear();
      easyScholarResetItems();
      if (el.easyScholarKeyInput) el.easyScholarKeyInput.value = "";
      setKeyStatus(stored
        ? "已保存。"
        : "已保存，仅本次页面有效。",
      stored ? "ok" : "warn");
      if (state.selectedId) {
        const item = state.results.find(function (entry) { return entry.id === state.selectedId; });
        if (item) showDetail(item, { resetScroll: false });
      }
    } catch (_) {
      if (seq === keySaveSeq) setKeyStatus("验证失败，请检查网络后重试。", "error");
    } finally {
      if (seq === keySaveSeq) {
        if (el.saveKeyBtn) {
          el.saveKeyBtn.disabled = false;
          el.saveKeyBtn.textContent = "保存";
        }
        updateKeyUI();
      }
    }
  }

  async function clearKeyFromSettings() {
    keySaveSeq += 1;
    if (el.saveKeyBtn) {
      el.saveKeyBtn.disabled = false;
      el.saveKeyBtn.textContent = "保存";
    }
    const cleared = await clearSavedKey();
    if (el.easyScholarKeyInput) el.easyScholarKeyInput.value = "";
    updateKeyUI();
    setKeyStatus(cleared ? "已清除。" : "当前页面已清除，但本机存储删除失败。", cleared ? "ok" : "warn");
    if (state.selectedId) {
      const item = state.results.find(function (entry) { return entry.id === state.selectedId; });
      if (item) showDetail(item, { resetScroll: false });
    }
  }

  /* ---------------- Copy and URL ---------------- */

  async function copyText(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) { /* fall through */ }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function copyCitation(id) {
    const item = state.results.find(function (entry) { return entry.id === id; });
    if (!item) return;
    const ok = await copyText(TS.citationText(item));
    setToast(ok ? "引文已复制" : "复制失败");
  }

  function risText(value) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  }

  function buildRis(items) {
    return (items || []).map(function (item) {
      const lines = [];
      const add = function (tag, value) {
        const text = risText(value);
        if (text) lines.push(tag + "  - " + text);
      };
      const type = RIS_TYPES[itemKind(item)];
      add("TY", type);
      add("TI", item.title);
      (item.authors || []).forEach(function (author) {
        add("AU", formatAuthorName(author));
      });
      const date = item.publicationDate || "";
      add("PY", item.year || date.slice(0, 4));
      add("DA", date.replace(/-/g, "/"));
      add(type === "JOUR" ? "JO" : "T2", item.journal);
      add("VL", item.volume);
      add("IS", item.issue);
      const pages = String(item.page || "").split(/\s*[-–—]\s*/);
      add("SP", pages[0]);
      add("EP", pages[1]);
      add("DO", item.doi);
      (item.issns || []).forEach(function (issn) {
        add("SN", TS.formatIssn(issn) || issn);
      });
      add("PB", item.publisher);
      add("AB", item.abstract);
      (item.keywords || []).forEach(function (keyword) { add("KW", keyword); });
      add("UR", item.doi ? TS.doiUrl(item.doi) : item.url);
      if (item.pmid) add("N1", "PMID: " + item.pmid);
      if (item.ut) add("N1", "WoS: " + String(item.ut).replace(/^(?:WOS|UT):\s*/i, ""));
      lines.push("ER  -");
      return lines.join("\r\n");
    }).join("\r\n\r\n") + "\r\n";
  }

  function downloadRis(items, filename) {
    const text = "\uFEFF" + buildRis(items);
    const blob = new Blob([text], { type: "application/x-research-info-systems;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename || "title-lens.ris";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function exportRis() {
    if (state.loading) {
      setToast("检索中，请稍候再下载。");
      return;
    }
    const items = state.results.length ? getVisibleResults() : [];
    if (!items.length) {
      if (state.results.length) setToast("当前筛选没有可下载的文献。");
      else if (state.query || state.mode === "wos") setToast("没有可下载的文献。");
      else setToast("先检索论文，或导入 WoS 文件。");
      return;
    }
    downloadRis(items, "title-lens-results.ris");
    setToast("已下载 " + formatNumber(items.length) + " 条 RIS");
  }

  function saveZoteroItem(id) {
    const item = state.results.find(function (entry) { return entry.id === id; });
    if (!item) return;
    downloadRis([item], "title-lens-item.ris");
    setToast("RIS 已下载，可用 Zotero 导入");
  }

  function countExportableResults() {
    if (state.loading) return 0;
    let count = 0;
    state.results.forEach(function (item) {
      if (matchesFilters(item)) count += 1;
    });
    return count;
  }

  function updateRisState() {
    if (!el.risBtn) return;
    const count = countExportableResults();
    el.risBtn.classList.toggle("is-empty", !count);
    el.risBtn.title = count ? "下载当前结果 RIS（" + formatNumber(count) + " 条）" : "暂无可下载的文献";
    el.risBtn.setAttribute("aria-label", count ? "下载当前结果 RIS" : "暂无可下载的文献");
  }

  function syncUrl(query, kind, itemId) {
    if (location.protocol === "file:") return;
    try {
      const url = new URL(location.href);
      if (query) url.searchParams.set("q", query);
      else url.searchParams.delete("q");
      if (query && kind === "keyword") url.searchParams.set("kind", "keyword");
      else url.searchParams.delete("kind");
      if (query && itemId) url.searchParams.set("item", itemId);
      else url.searchParams.delete("item");
      const next = url.toString();
      if (next !== location.href) history.replaceState(null, "", next);
    } catch (_) {}
  }

  function syncResultUrl(item) {
    if (state.mode !== "online" || !state.query) return;
    syncUrl(state.query, state.keywordSearch ? "keyword" : "", item ? item.id : "");
  }

  /* ---------------- Dialogs and events ---------------- */

  function openAbout() {
    if (!el.aboutDialog) return;
    showDialog(el.aboutDialog);
  }

  function inlineMarkdown(text) {
    return esc(text)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/&lt;(https?:\/\/[^&\s]+)&gt;/g,
        '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  }

  function markdownToHtml(markdown) {
    const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
    let html = "";
    let list = [];
    let paragraph = [];
    const flushList = function () {
      if (!list.length) return;
      html += "<ul>" + list.map(function (item) {
        return "<li>" + inlineMarkdown(item) + "</li>";
      }).join("") + "</ul>";
      list = [];
    };
    const flushParagraph = function () {
      if (!paragraph.length) return;
      html += "<p>" + inlineMarkdown(paragraph.join(" ")) + "</p>";
      paragraph = [];
    };
    lines.forEach(function (line) {
      const trimmed = line.trim();
      if (!trimmed) {
        flushList();
        flushParagraph();
        return;
      }
      const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
      if (heading) {
        flushList();
        flushParagraph();
        if (heading[1].length > 1) html += "<h3>" + inlineMarkdown(heading[2]) + "</h3>";
        return;
      }
      if (/^[-*]\s+/.test(trimmed)) {
        flushParagraph();
        list.push(trimmed.replace(/^[-*]\s+/, ""));
        return;
      }
      flushList();
      paragraph.push(trimmed);
    });
    flushList();
    flushParagraph();
    return html;
  }

  function loadPrivacyContent() {
    if (!el.privacyContent || location.protocol === "file:") return Promise.resolve();
    if (privacyPromise) return privacyPromise;
    privacyPromise = fetch("PRIVACY.md", { cache: "no-store" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.text();
      })
      .then(function (text) {
        if (/^\s*<!doctype html/i.test(text)) return;
        const html = markdownToHtml(text);
        if (html) el.privacyContent.innerHTML = html;
      })
      .catch(function () {
        privacyPromise = null;
      });
    return privacyPromise;
  }

  function openPrivacy() {
    if (!el.privacyDialog) return;
    showDialog(el.privacyDialog);
    loadPrivacyContent();
  }

  function bindDialog(dialog) {
    if (!dialog) return;
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) closeDialog(dialog);
    });
    dialog.addEventListener("cancel", function (event) {
      event.preventDefault();
      closeDialog(dialog);
    });
    dialog.addEventListener("close", function () {
      dialog.classList.remove("is-closing");
    });
  }

  function isTyping(target) {
    if (!target) return false;
    const tag = target.tagName ? target.tagName.toLowerCase() : "";
    return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
  }

  function bindEvents() {
    el.searchForm.addEventListener("submit", submitSearch);
    el.queryInput.addEventListener("input", function () {
      el.clearBtn.hidden = !el.queryInput.value;
      if (state.keywordSearch && el.queryInput.value.trim() !== state.query) {
        state.keywordSearch = false;
        updateModeUI();
      }
    });
    el.clearBtn.addEventListener("click", function () {
      el.queryInput.value = "";
      el.clearBtn.hidden = true;
      if (state.mode === "wos") runWosFilter("");
      else el.queryInput.focus();
    });
    el.queryInput.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        el.queryInput.value = "";
        el.clearBtn.hidden = true;
        if (state.mode === "wos") runWosFilter("");
      }
    });

    el.importBtn.addEventListener("click", openImportDialog);
    el.refreshBtn.addEventListener("click", refreshPage);
    el.risBtn.addEventListener("click", exportRis);
    el.privacyBtn.addEventListener("click", openPrivacy);
    el.footerAboutBtn.addEventListener("click", openAbout);
    el.easyScholarStatus.addEventListener("click", openSettings);
    el.clearImportBtn.addEventListener("click", resetToOnline);
    el.closeDetailBtn.addEventListener("click", function () { closeMobileDetail(); });
    el.saveKeyBtn.addEventListener("click", saveKeyFromSettings);
    el.clearKeyBtn.addEventListener("click", clearKeyFromSettings);
    if (el.hoverPrefetchToggle) {
      el.hoverPrefetchToggle.addEventListener("change", function () {
        easyScholarSetHoverPrefetch(el.hoverPrefetchToggle.checked, true);
      });
    }
    easyScholarLoadHoverPrefetch();

    $(".filter-tabs").addEventListener("click", function (event) {
      const tab = event.target.closest(".filter-tab");
      if (!tab) return;
      state.filter = tab.dataset.filter || "all";
      updateFilterTabs();
      renderResults();
    });
    el.yearSelect.addEventListener("change", function () {
      state.year = el.yearSelect.value || "all";
      renderResults();
    });
    el.typeSelect.addEventListener("change", function () {
      state.type = el.typeSelect.value || "all";
      renderResults();
    });
    el.sortSelect.addEventListener("change", function () {
      state.sort = el.sortSelect.value;
      renderResults();
    });

    el.resultList.addEventListener("pointerover", function (event) {
      const card = event.target.closest("[data-result-id]");
      if (!card || (event.relatedTarget && card.contains(event.relatedTarget))) return;
      const item = state.results.find(function (entry) { return entry.id === card.dataset.resultId; });
      if (item) easyScholarScheduleHover(item);
    });
    el.resultList.addEventListener("pointerout", function (event) {
      const card = event.target.closest("[data-result-id]");
      if (!card || (event.relatedTarget && card.contains(event.relatedTarget))) return;
      easyScholarCancelHover(card.dataset.resultId);
    });

    el.resultList.addEventListener("click", function (event) {
      const result = event.target.closest("[data-result-id]");
      if (result) {
        selectResult(result.dataset.resultId);
        return;
      }
      const example = event.target.closest("[data-example]");
      if (example) {
        const query = example.dataset.example || "";
        el.queryInput.value = query;
        el.clearBtn.hidden = false;
        runOnlineSearch(query);
        return;
      }
      const action = event.target.closest("[data-action]");
      if (!action) return;
      if (action.dataset.action === "reset-filter") {
        resetFilters();
        renderResults();
      } else if (action.dataset.action === "clear-search") {
        renderStart();
        el.queryInput.focus();
      } else if (action.dataset.action === "retry") {
        runOnlineSearch(state.query, { keyword: state.keywordSearch });
      }
    });

    el.detailPanel.addEventListener("click", function (event) {
      const action = event.target.closest("[data-action]");
      if (!action) return;
      const id = action.dataset.id || state.selectedId;
      if (action.dataset.action === "toggle-authors") {
        if (state.expandedAuthors.has(id)) state.expandedAuthors.delete(id);
        else state.expandedAuthors.add(id);
        const item = state.results.find(function (entry) { return entry.id === id; });
        if (item) renderDetail(item, { reveal: "authors" });
      } else if (action.dataset.action === "toggle-abstract") {
        const open = !state.expandedAbstract.has(id);
        if (open) state.expandedAbstract.add(id);
        else state.expandedAbstract.delete(id);
        animateDisclosure(el.detailPanel.querySelector(".abstract-wrap"), open, "13em");
        action.textContent = open ? "收起" : "展开";
        action.setAttribute("aria-expanded", open ? "true" : "false");
      } else if (action.dataset.action === "toggle-metrics") {
        const open = !state.expandedMetrics.has(id);
        if (open) state.expandedMetrics.add(id);
        else state.expandedMetrics.delete(id);
        const metricRest = el.detailPanel.querySelector(".metric-rest");
        animateDisclosure(metricRest, open, "0px");
        if (metricRest) metricRest.setAttribute("aria-hidden", open ? "false" : "true");
        action.textContent = open ? "收起" : "展开";
        action.setAttribute("aria-expanded", open ? "true" : "false");
      } else if (action.dataset.action === "search-tag") {
        const tag = action.dataset.tag || "";
        if (tag) runOnlineSearch(tag, { keyword: true });
      } else if (action.dataset.action === "save-zotero") {
        saveZoteroItem(id);
      } else if (action.dataset.action === "copy-citation") {
        copyCitation(id);
      } else if (action.dataset.action === "open-settings") {
        openSettings();
      } else if (action.dataset.action === "refresh-metrics") {
        const item = state.results.find(function (entry) { return entry.id === id; });
        if (item) {
          state.easyScholarCache.delete(TS.normalizeText(item.journal || ""));
          easyScholarResetItem(item);
          showDetail(item, { resetScroll: false });
        }
      } else if (action.dataset.action === "load-scimago") {
        loadScimago();
      }
    });

    document.addEventListener("click", function (event) {
      if (event.target.closest("[data-open-import]")) {
        event.preventDefault();
        openImportDialog();
      }
      if (event.target.closest("[data-close-dialog]")) {
        closeDialog(event.target.closest("dialog"));
      }
    });

    bindDialog(el.importDialog);
    bindDialog(el.aboutDialog);
    bindDialog(el.privacyDialog);
    bindDialog(el.settingsDialog);

    el.dropZone.addEventListener("click", function (event) {
      if (event.target === el.wosFileInput) return;
      el.wosFileInput.click();
    });
    el.dropZone.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        el.wosFileInput.click();
      }
    });
    el.wosFileInput.addEventListener("change", function () {
      const file = el.wosFileInput.files && el.wosFileInput.files[0];
      if (file) handleWosFile(file);
    });
    ["dragenter", "dragover"].forEach(function (name) {
      el.dropZone.addEventListener(name, function (event) {
        event.preventDefault();
        event.stopPropagation();
        el.dropZone.classList.add("is-dragging");
      });
    });
    ["dragleave", "dragend"].forEach(function (name) {
      el.dropZone.addEventListener(name, function (event) {
        event.preventDefault();
        event.stopPropagation();
        el.dropZone.classList.remove("is-dragging");
      });
    });
    el.dropZone.addEventListener("drop", function (event) {
      event.preventDefault();
      event.stopPropagation();
      el.dropZone.classList.remove("is-dragging");
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleWosFile(file);
    });

    document.addEventListener("keydown", function (event) {
      const dialogOpen = !!document.querySelector("dialog[open]");
      if (event.key === "Escape" && document.body.classList.contains("detail-open")) {
        closeMobileDetail();
        return;
      }
      if (event.key === "/" && !isTyping(event.target) && !dialogOpen) {
        event.preventDefault();
        el.queryInput.focus();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialogOpen) return;
        el.queryInput.focus();
      }
    });

    window.addEventListener("scroll", function () {
      scheduleStickyUpdate();
      if (el.toast && el.toast.classList.contains("is-visible")) positionToast();
    }, { passive: true });
    window.addEventListener("resize", function () {
      if (!window.matchMedia("(max-width: 900px)").matches) document.body.classList.remove("detail-open");
      updateStickyMetrics();
      scheduleStickyUpdate();
      if (el.toast && el.toast.classList.contains("is-visible")) positionToast();
    });
    window.addEventListener("load", function () {
      updateStickyMetrics();
      scheduleStickyUpdate();
    });
  }

  async function boot() {
    bindEvents();
    loadPrivacyContent();
    updateKeyUI();
    try {
      const saved = await loadSavedKey();
      if (saved) state.easyScholarKey = saved;
    } catch (_) {
      state.easyScholarKeyError = "无法读取已保存的 Key。";
    }
    updateKeyUI();
    const params = new URLSearchParams(location.search);
    const initial = (params.get("q") || "").trim();
    const initialKind = params.get("kind");
    const initialItem = (params.get("item") || "").trim();
    renderStart();
    updateStickyMetrics();
    updateStickyState();
    ensureScimagoRestore();
    if (initial) {
      el.queryInput.value = initial;
      el.clearBtn.hidden = false;
      runOnlineSearch(initial, { keyword: initialKind === "keyword", preferredId: initialItem });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();

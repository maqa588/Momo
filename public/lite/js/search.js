/*!
 * Lite Mode Search Engine (Strict ES3 / ~2010 browsers: IE8+, Opera 10+, Firefox 3.6+, Safari 4/5, Chrome 4+)
 * Reuses the main site's build-time index at /search-index/zh-cn.json (with precomputed pinyin & initials).
 * Supports Chinese bigrams, English words & prefix, full pinyin, pinyin initials, BM25-lite scoring,
 * highlighted snippets (<strong class="search-hit">), and direct #anchor links to Lite pages.
 */
(function () {
  var INDEX_URL = "/search-index/zh-cn.json";
  var K1 = 1.2;
  var PER_PAGE_LIMIT = 3;
  var TOTAL_LIMIT = 20;
  var MAX_MARKS = 24;
  var MAP_PREFIX = "k:";

  var CJK_CHAR = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/;
  var CJK_RUN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]+/g;
  var HAN_RUN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
  var INVISIBLE = /[\u0000-\u001f\u007f\u00ad\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g;
  var PUNCTUATION = /[\u3000-\u303f\uff00-\uffef!"#$%&'()*+,\-.\/:;<=>?@\[\\\]\^_`{|}~]+/g;
  var WORD_CHAR = /[a-z0-9_.\/\-]/i;
  var SPACE_CHAR = /\s/;

  var DIACRITIC_MAP = {
    "\u00e0": "a", "\u00e1": "a", "\u01ce": "a", "\u00e2": "a", "\u00e3": "a", "\u00e4": "a", "\u0101": "a",
    "\u00e8": "e", "\u00e9": "e", "\u011b": "e", "\u00ea": "e", "\u0113": "e", "\u00eb": "e",
    "\u00ec": "i", "\u00ed": "i", "\u01d0": "i", "\u00ee": "i", "\u012b": "i", "\u00ef": "i",
    "\u00f2": "o", "\u00f3": "o", "\u01d2": "o", "\u00f4": "o", "\u00f5": "o", "\u00f6": "o", "\u014d": "o",
    "\u00f9": "u", "\u00fa": "u", "\u01d4": "u", "\u00fb": "u", "\u016b": "u",
    "\u00fc": "v", "\u01d6": "v", "\u01d8": "v", "\u01da": "v", "\u01dc": "v",
    "\u0144": "n", "\u0148": "n"
  };

  function trimStr(str) {
    return String(str || "").replace(/^\s+|\s+$/g, "");
  }

  function startsWithAt(haystack, needle, pos) {
    if (!needle) return true;
    if (pos < 0 || pos + needle.length > haystack.length) return false;
    return haystack.substring(pos, pos + needle.length) === needle;
  }

  function arrIndexOf(arr, value) {
    var i;
    for (i = 0; i < arr.length; i++) {
      if (arr[i] === value) return i;
    }
    return -1;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeRegExp(str) {
    return String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function addEv(el, type, fn) {
    if (!el) return;
    if (el.addEventListener) {
      el.addEventListener(type, fn, false);
    } else if (el.attachEvent) {
      el.attachEvent("on" + type, fn);
    }
  }

  function getQueryParam(name) {
    var search = window.location.search || "";
    var pairs, i, idx, key, val;
    if (search.charAt(0) === "?") search = search.substring(1);
    if (!search) return "";
    pairs = search.split("&");
    for (i = 0; i < pairs.length; i++) {
      idx = pairs[i].indexOf("=");
      if (idx === -1) {
        key = pairs[i];
        val = "";
      } else {
        key = pairs[i].substring(0, idx);
        val = pairs[i].substring(idx + 1);
      }
      if (key === name) {
        try {
          return decodeURIComponent(val.replace(/\+/g, " "));
        } catch (e) {
          return unescape(val.replace(/\+/g, " "));
        }
      }
    }
    return "";
  }

  function createXhr() {
    if (window.XMLHttpRequest) {
      return new XMLHttpRequest();
    }
    try {
      return new ActiveXObject("Msxml2.XMLHTTP");
    } catch (e1) {
      try {
        return new ActiveXObject("Microsoft.XMLHTTP");
      } catch (e2) {
        return null;
      }
    }
  }

  function isAllowedLiteUrl(url) {
    if (!url) return false;
    return (
      url === "/about/" ||
      url === "/friends/" ||
      url === "/strophe/" ||
      url.indexOf("/blog/") === 0
    );
  }

  function toLiteUrl(url, anchor) {
    var base = "/lite" + url;
    return anchor ? base + "#" + anchor : base;
  }

  function toHalfWidth(str) {
    var out = "";
    var i, code;
    for (i = 0; i < str.length; i++) {
      code = str.charCodeAt(i);
      if (code === 0x3000) {
        out += " ";
      } else if (code >= 0xff01 && code <= 0xff5e) {
        out += String.fromCharCode(code - 0xfee0);
      } else {
        out += str.charAt(i);
      }
    }
    return out;
  }

  function normalizeText(input) {
    var text = toHalfWidth(String(input || "")).toLowerCase();
    text = text.replace(INVISIBLE, " ");
    text = text.replace(PUNCTUATION, " ");
    text = text.replace(/\s+/g, " ");
    return trimStr(text);
  }

  function cjkBigrams(text) {
    var out = [];
    var match, run, i;
    CJK_RUN.lastIndex = 0;
    while ((match = CJK_RUN.exec(text)) !== null) {
      run = match[0];
      if (run.length <= 2) {
        out.push(run);
      } else {
        for (i = 0; i < run.length - 1; i++) {
          out.push(run.substring(i, i + 2));
        }
      }
    }
    return out;
  }

  function latinTokens(text) {
    var cleaned = text.replace(CJK_RUN, " ");
    var parts = cleaned.split(/\s+/);
    var out = [];
    var i;
    for (i = 0; i < parts.length; i++) {
      if (parts[i]) out.push(parts[i]);
    }
    return out;
  }

  function uniqueLimit(arr, limit) {
    var seen = {};
    var out = [];
    var i, item, key;
    for (i = 0; i < arr.length; i++) {
      item = arr[i];
      key = MAP_PREFIX + item;
      if (!seen[key]) {
        seen[key] = true;
        out.push(item);
        if (out.length >= limit) break;
      }
    }
    return out;
  }

  function analyzeQuery(raw) {
    var normalized = normalizeText(raw);
    var cjk, latin, terms, i;
    if (!normalized) return null;

    cjk = uniqueLimit(cjkBigrams(normalized), 32);
    latin = uniqueLimit(latinTokens(normalized), 12);
    if (cjk.length === 0 && latin.length === 0) return null;

    terms = [];
    for (i = 0; i < cjk.length; i++) terms.push(cjk[i]);
    for (i = 0; i < latin.length; i++) terms.push(latin[i]);

    return {
      cjk: cjk,
      latin: latin,
      terms: terms,
      phrase: normalized.replace(/\s+/g, "")
    };
  }

  function stripDiacritics(str) {
    var out = "";
    var i, ch;
    for (i = 0; i < str.length; i++) {
      ch = str.charAt(i);
      out += DIACRITIC_MAP[ch] ? DIACRITIC_MAP[ch] : ch;
    }
    return out;
  }

  function pinyinQueryOf(analysis) {
    var i, clean, joined;
    if (analysis.cjk.length > 0 || analysis.latin.length === 0) return null;
    joined = "";
    for (i = 0; i < analysis.latin.length; i++) {
      clean = stripDiacritics(analysis.latin[i]);
      if (!/^[a-z]+$/.test(clean)) return null;
      joined += clean;
    }
    return joined.length >= 2 ? joined : null;
  }

  function preparePinyin(full, initials, text) {
    var rawParts, starts, tokens, compact, chars, match, offset, i, tok;
    if (!full) return null;

    rawParts = String(full).split(" ");
    starts = [];
    tokens = [];
    compact = "";
    for (i = 0; i < rawParts.length; i++) {
      tok = rawParts[i];
      if (!tok) continue;
      starts.push(compact.length);
      tokens.push(tok);
      compact += tok;
    }
    if (!compact) return null;

    chars = [];
    text = String(text || "");
    HAN_RUN.lastIndex = 0;
    while ((match = HAN_RUN.exec(text)) !== null) {
      offset = match.index;
      for (i = 0; i < match[0].length; i++) {
        chars.push(offset + i);
      }
    }
    if (chars.length !== tokens.length) {
      chars = [];
    }

    return {
      full: compact,
      initials: String(initials || "").replace(/\s+/g, ""),
      starts: starts,
      chars: chars
    };
  }

  function prepareIndex(file) {
    var rawPages = (file && file.pages) || [];
    var rawBlocks = (file && file.blocks) || [];
    var pages = [];
    var pageMap = {};
    var docs = [];
    var i, p, b, titleNorm, descNorm, allNorm, trail, trailNorm, bodyNorm, mappedIdx, page;

    for (i = 0; i < rawPages.length; i++) {
      p = rawPages[i];
      if (!isAllowedLiteUrl(p.u)) continue;
      titleNorm = normalizeText(p.t || "");
      descNorm = normalizeText(p.d || "");
      page = {
        url: p.u,
        title: p.t || "",
        titleNorm: titleNorm,
        titleCompact: titleNorm.replace(/\s+/g, ""),
        description: p.d || "",
        descNorm: descNorm,
        category: p.c || "",
        published: p.p || "",
        pyTitle: preparePinyin(p.pt, p.pi, p.t || ""),
        pyDesc: preparePinyin(p.pd, p.di, p.d || "")
      };
      mappedIdx = pages.length;
      pageMap[MAP_PREFIX + i] = mappedIdx;
      pages.push(page);

      allNorm = trimStr(titleNorm + " " + descNorm);
      docs.push({
        kind: "page",
        page: mappedIdx,
        anchor: "",
        trail: "",
        trailNorm: "",
        text: page.description,
        bodyNorm: descNorm,
        titleNorm: titleNorm,
        titleCompact: page.titleCompact,
        allNorm: allNorm,
        compactNorm: allNorm.replace(/\s+/g, ""),
        pyTrail: null,
        pyBody: null
      });
    }

    for (i = 0; i < rawBlocks.length; i++) {
      b = rawBlocks[i];
      mappedIdx = pageMap[MAP_PREFIX + b.p];
      if (typeof mappedIdx === "undefined") continue;
      page = pages[mappedIdx];
      trail = b.h || "";
      trailNorm = normalizeText(trail);
      bodyNorm = normalizeText(b.x || "");
      if (!bodyNorm && !trailNorm) continue;

      allNorm = trimStr(page.titleNorm + " " + trailNorm + " " + bodyNorm);
      docs.push({
        kind: "block",
        page: mappedIdx,
        anchor: b.a || "",
        trail: trail,
        trailNorm: trailNorm,
        text: b.x || "",
        bodyNorm: bodyNorm,
        titleNorm: page.titleNorm,
        titleCompact: page.titleCompact,
        allNorm: allNorm,
        compactNorm: allNorm.replace(/\s+/g, ""),
        pyTrail: preparePinyin(b.ph, b.hi, trail),
        pyBody: preparePinyin(b.px, b.xi, b.x || "")
      });
    }

    return {
      pages: pages,
      docs: docs
    };
  }

  function countAll(haystack, needle) {
    var count = 0;
    var index = 0;
    if (!haystack || !needle) return 0;
    while ((index = haystack.indexOf(needle, index)) !== -1) {
      count++;
      index += needle.length;
    }
    return count;
  }

  function countWord(haystack, word, prefix) {
    var suffix, end, re, count;
    if (!haystack || !word) return 0;
    suffix = word.length >= 4 ? "(?:s|es|ed|d|ing|ly)?(?![a-z0-9])" : "(?![a-z0-9])";
    end = prefix ? "" : suffix;
    re = new RegExp("(^|[^a-z0-9])" + escapeRegExp(word) + end, "g");
    count = 0;
    while (re.exec(haystack) !== null) {
      count++;
    }
    return count;
  }

  function countTerm(haystack, term, prefix) {
    var first = term.charAt(0);
    return CJK_CHAR.test(first) ? countAll(haystack, term) : countWord(haystack, term, prefix);
  }

  function fieldTf(doc, term, prefix) {
    var titleWeight = doc.kind === "page" ? 3 : 0;
    var trailWeight = doc.kind === "page" ? 0 : 2;
    return (
      countTerm(doc.titleNorm, term, prefix) * titleWeight +
      countTerm(doc.trailNorm, term, prefix) * trailWeight +
      countTerm(doc.bodyNorm, term, prefix)
    );
  }

  function saturation(tf) {
    return tf / (tf + K1);
  }

  function idf(df, total) {
    var val = Math.log(1 + (total - df + 0.5) / (df + 0.5));
    return val > 0 ? val : 0;
  }

  function mergeRanges(ranges) {
    var merged, i, last, cur;
    if (ranges.length < 2) return ranges;
    ranges.sort(function (a, b) {
      if (a[0] !== b[0]) return a[0] - b[0];
      return a[1] - b[1];
    });
    merged = [ranges[0]];
    for (i = 1; i < ranges.length; i++) {
      last = merged[merged.length - 1];
      cur = ranges[i];
      if (cur[0] <= last[1]) {
        if (cur[1] > last[1]) last[1] = cur[1];
      } else {
        merged.push(cur);
      }
    }
    return merged;
  }

  function pinyinFullMatch(py, query) {
    var i;
    for (i = 0; i < py.starts.length; i++) {
      if (startsWithAt(py.full, query, py.starts[i])) return true;
    }
    return false;
  }

  function pinyinStrength(py, query, fullWeight, initialsWeight) {
    var score = 0;
    if (!py) return 0;
    if (pinyinFullMatch(py, query)) score = fullWeight;
    if (py.initials.indexOf(query) !== -1 && initialsWeight > score) {
      score = initialsWeight;
    }
    return score;
  }

  function pinyinRanges(py, query) {
    var chars = py.chars;
    var ranges = [];
    var s, start, end, i, cursor, idx;
    if (!query || chars.length < py.starts.length) return [];

    for (s = 0; s < py.starts.length; s++) {
      start = py.starts[s];
      if (!startsWithAt(py.full, query, start)) continue;
      end = s;
      while (end < py.starts.length - 1 && py.starts[end + 1] - start < query.length) {
        end++;
      }
      for (i = s; i <= end; i++) {
        if (typeof chars[i] !== "undefined") {
          ranges.push([chars[i], chars[i] + 1]);
        }
      }
    }

    cursor = 0;
    while ((idx = py.initials.indexOf(query, cursor)) !== -1) {
      for (i = idx; i < idx + query.length; i++) {
        if (typeof chars[i] !== "undefined") {
          ranges.push([chars[i], chars[i] + 1]);
        }
      }
      cursor = idx + 1;
    }

    return mergeRanges(ranges);
  }

  function excerptText(text, max) {
    var clean = trimStr(String(text || "").replace(/\s+/g, " "));
    if (!max) max = 140;
    return clean.length > max ? clean.substring(0, max) + "\u2026" : clean;
  }

  function clampPartsFromRanges(source, ranges, clamp) {
    var first, radius, start, end, parts, cursor, marks, i, from, to;
    if (!source || ranges.length === 0) return [];
    first = ranges[0];
    radius = 34;
    start = clamp ? Math.max(0, first[0] - radius) : 0;
    end = clamp ? Math.min(source.length, first[1] + radius) : source.length;

    while (start < end && SPACE_CHAR.test(source.charAt(start))) start++;
    while (end > start && SPACE_CHAR.test(source.charAt(end - 1))) end--;

    if (clamp && start > 0) {
      while (start < end && WORD_CHAR.test(source.charAt(start)) && WORD_CHAR.test(source.charAt(start - 1))) {
        start++;
      }
    }
    if (clamp && end < source.length) {
      while (end > start && WORD_CHAR.test(source.charAt(end - 1)) && WORD_CHAR.test(source.charAt(end))) {
        end--;
      }
    }
    while (start < end && SPACE_CHAR.test(source.charAt(start))) start++;
    if (start >= end) return [];

    parts = [];
    cursor = start;
    marks = 0;
    for (i = 0; i < ranges.length; i++) {
      if (marks >= MAX_MARKS) break;
      from = ranges[i][0] > start ? ranges[i][0] : start;
      to = ranges[i][1] < end ? ranges[i][1] : end;
      if (to <= from) continue;
      if (from > cursor) parts.push({ text: source.substring(cursor, from), hit: false });
      parts.push({ text: source.substring(from, to), hit: true });
      cursor = to;
      marks++;
    }
    if (cursor < end) parts.push({ text: source.substring(cursor, end), hit: false });
    if (parts.length === 0) return [];

    if (clamp && start > 0) parts.unshift({ text: "\u2026", hit: false });
    if (clamp && end < source.length) parts.push({ text: "\u2026", hit: false });
    return parts;
  }

  function pinyinSnippet(source, py, query, clamp) {
    if (!source || !py) return [];
    if (typeof clamp === "undefined") clamp = true;
    return clampPartsFromRanges(source, pinyinRanges(py, query), clamp);
  }

  function buildSnippet(doc, terms) {
    var candidates = [];
    var source = "";
    var i, lower, pos, matchLength, idx, cjk, radius, start, end, ranges, cursor, term;

    if (doc.kind === "block") {
      if (doc.text) candidates.push(doc.text);
      if (doc.trail) candidates.push(doc.trail);
    } else if (doc.text) {
      candidates.push(doc.text);
    }
    if (candidates.length === 0) return [];

    for (i = 0; i < candidates.length; i++) {
      lower = candidates[i].toLowerCase();
      for (idx = 0; idx < terms.length; idx++) {
        if (lower.indexOf(terms[idx]) !== -1) {
          source = candidates[i];
          break;
        }
      }
      if (source) break;
    }
    if (!source) source = candidates[0];
    source = trimStr(source);
    if (!source) return [];

    lower = source.toLowerCase();
    pos = -1;
    matchLength = 0;
    for (i = 0; i < terms.length; i++) {
      idx = lower.indexOf(terms[i]);
      if (idx >= 0 && (pos < 0 || idx < pos)) {
        pos = idx;
        matchLength = terms[i].length;
      }
    }

    if (pos < 0 && doc.kind === "page") return [];

    cjk = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/.test(source);
    radius = cjk ? 34 : 90;
    start = pos >= 0 ? Math.max(0, pos - radius) : 0;
    end = pos >= 0 ? Math.min(source.length, pos + Math.max(matchLength, 1) + radius) : Math.min(source.length, radius * 2);

    if (!cjk && start > 0) {
      while (start > 0 && !SPACE_CHAR.test(source.charAt(start - 1))) start--;
    }
    if (!cjk && end < source.length) {
      while (end < source.length && !SPACE_CHAR.test(source.charAt(end))) end++;
    }

    ranges = [];
    for (i = 0; i < terms.length; i++) {
      term = terms[i];
      if (!term) continue;
      cursor = start;
      while ((idx = lower.indexOf(term, cursor)) !== -1 && idx < end) {
        ranges.push([idx, idx + term.length]);
        cursor = idx + Math.max(term.length, 1);
        if (ranges.length >= 60) break;
      }
    }
    ranges = mergeRanges(ranges);
    if (ranges.length === 0) {
      return [{ text: excerptText(source, radius * 2), hit: false }];
    }
    return clampPartsFromRanges(source, ranges, true);
  }

  function runNormal(index, analysis, prefix) {
    var docs = index.docs;
    var pages = index.pages;
    var total = docs.length;
    var df = {};
    var i, j, term, count, doc, score, latinMatched, cjkMatched, tf;
    var scored = [];
    var latinAll, minCjk, pool, hits, perPage, seen, item, key, page;

    if (total === 0) return [];

    for (i = 0; i < analysis.terms.length; i++) {
      term = analysis.terms[i];
      count = 0;
      for (j = 0; j < total; j++) {
        if (fieldTf(docs[j], term, prefix) > 0) count++;
      }
      df[MAP_PREFIX + term] = count;
    }

    for (i = 0; i < total; i++) {
      doc = docs[i];
      score = 0;
      latinMatched = 0;
      cjkMatched = 0;

      for (j = 0; j < analysis.latin.length; j++) {
        term = analysis.latin[j];
        tf = fieldTf(doc, term, prefix);
        if (tf <= 0) continue;
        latinMatched++;
        score += idf(df[MAP_PREFIX + term] || 0, total) * saturation(tf);
      }

      for (j = 0; j < analysis.cjk.length; j++) {
        term = analysis.cjk[j];
        tf = fieldTf(doc, term, prefix);
        if (tf <= 0) continue;
        cjkMatched++;
        score += idf(df[MAP_PREFIX + term] || 0, total) * saturation(tf);
      }

      if (score <= 0) continue;

      if (analysis.phrase.length >= 2 && analysis.phrase.length <= 200 && doc.compactNorm.indexOf(analysis.phrase) !== -1) {
        score *= 1.6;
      }
      if (doc.kind === "page" && analysis.phrase.length >= 2 && doc.titleCompact.indexOf(analysis.phrase) !== -1) {
        score *= 2;
      }

      scored.push({
        doc: doc,
        score: score,
        latinMatched: latinMatched,
        cjkMatched: cjkMatched
      });
    }

    if (scored.length === 0) return [];

    latinAll = analysis.latin.length;
    minCjk = analysis.cjk.length <= 1
      ? analysis.cjk.length
      : Math.min(12, Math.max(2, Math.ceil(analysis.cjk.length * 0.6)));

    pool = [];
    for (i = 0; i < scored.length; i++) {
      if (scored[i].latinMatched === latinAll && scored[i].cjkMatched >= minCjk) {
        pool.push(scored[i]);
      }
    }
    if (pool.length === 0) {
      for (i = 0; i < scored.length; i++) {
        if (scored[i].latinMatched + scored[i].cjkMatched >= 1) {
          pool.push(scored[i]);
        }
      }
    }
    if (pool.length === 0) return [];

    pool.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (a.doc.kind !== b.doc.kind) return a.doc.kind === "page" ? -1 : 1;
      return a.doc.page - b.doc.page;
    });

    hits = [];
    perPage = {};
    seen = {};
    for (i = 0; i < pool.length; i++) {
      item = pool[i];
      doc = item.doc;
      key = MAP_PREFIX + doc.page + "#" + doc.anchor;
      if (seen[key]) continue;
      seen[key] = true;

      count = perPage[MAP_PREFIX + doc.page] || 0;
      if (count >= PER_PAGE_LIMIT) continue;
      perPage[MAP_PREFIX + doc.page] = count + 1;

      page = pages[doc.page];
      hits.push({
        url: toLiteUrl(page.url, doc.anchor),
        page: doc.page,
        pageUrl: toLiteUrl(page.url, ""),
        title: page.title,
        trail: doc.trail,
        parts: buildSnippet(doc, analysis.terms),
        titleParts: null,
        trailParts: null,
        score: item.score,
        anchor: doc.anchor
      });

      if (hits.length >= TOTAL_LIMIT) break;
    }

    return hits;
  }

  function runPinyin(index, query) {
    var pages = index.pages;
    var blocksByPage = {};
    var groups = [];
    var i, j, doc, list, page, pageScore, bList, scoredBlocks, s, hits, lengthBoost, group, titleParts, bodyParts, text;

    for (i = 0; i < index.docs.length; i++) {
      doc = index.docs[i];
      if (doc.kind !== "block" || !doc.anchor) continue;
      list = blocksByPage[MAP_PREFIX + doc.page];
      if (!list) {
        list = [];
        blocksByPage[MAP_PREFIX + doc.page] = list;
      }
      list.push(doc);
    }

    for (i = 0; i < pages.length; i++) {
      page = pages[i];
      pageScore =
        pinyinStrength(page.pyTitle, query, 12, 8.5) +
        pinyinStrength(page.pyDesc, query, 5, 3.5);

      bList = blocksByPage[MAP_PREFIX + i] || [];
      scoredBlocks = [];
      for (j = 0; j < bList.length; j++) {
        s =
          pinyinStrength(bList[j].pyTrail, query, 7, 5.5) +
          pinyinStrength(bList[j].pyBody, query, 3, 2);
        if (s > 0) {
          scoredBlocks.push({ doc: bList[j], score: s });
        }
      }
      scoredBlocks.sort(function (a, b) {
        return b.score - a.score;
      });
      if (scoredBlocks.length > 2) scoredBlocks.length = 2;

      if (pageScore <= 0 && scoredBlocks.length === 0) continue;
      groups.push({
        pageIndex: i,
        page: page,
        pageScore: pageScore,
        blocks: scoredBlocks
      });
    }

    groups.sort(function (a, b) {
      var sa = Math.max(a.pageScore, a.blocks.length > 0 ? a.blocks[0].score : 0);
      var sb = Math.max(b.pageScore, b.blocks.length > 0 ? b.blocks[0].score : 0);
      if (sb !== sa) return sb - sa;
      return a.pageIndex - b.pageIndex;
    });

    hits = [];
    lengthBoost = 1 + Math.min(query.length, 12) * 0.04;

    for (i = 0; i < groups.length; i++) {
      group = groups[i];
      titleParts = pinyinSnippet(group.page.title, group.page.pyTitle, query, false);

      if (group.blocks.length === 0) {
        hits.push({
          url: toLiteUrl(group.page.url, ""),
          page: group.pageIndex,
          pageUrl: toLiteUrl(group.page.url, ""),
          title: group.page.title,
          trail: "",
          parts: pinyinSnippet(group.page.description, group.page.pyDesc, query, true),
          titleParts: titleParts.length > 0 ? titleParts : null,
          trailParts: null,
          score: group.pageScore * lengthBoost,
          anchor: ""
        });
      } else {
        for (j = 0; j < group.blocks.length; j++) {
          doc = group.blocks[j].doc;
          bodyParts = pinyinSnippet(doc.text, doc.pyBody, query, true);
          text = excerptText(doc.text || doc.trail, 140);
          hits.push({
            url: toLiteUrl(group.page.url, doc.anchor),
            page: group.pageIndex,
            pageUrl: toLiteUrl(group.page.url, ""),
            title: group.page.title,
            trail: doc.trail,
            parts: bodyParts.length > 0 ? bodyParts : (text ? [{ text: text, hit: false }] : []),
            titleParts: titleParts.length > 0 ? titleParts : null,
            trailParts: pinyinSnippet(doc.trail, doc.pyTrail, query, false),
            score: group.blocks[j].score * lengthBoost,
            anchor: doc.anchor
          });
        }
      }
      if (hits.length >= TOTAL_LIMIT) break;
    }

    return hits.slice(0, TOTAL_LIMIT);
  }

  function executeSearch(index, rawQuery) {
    var analysis = analyzeQuery(rawQuery);
    var hits, hasLongLatin, pyQuery, i;
    if (!analysis) return { hits: [], mode: "empty" };

    hits = runNormal(index, analysis, false);
    if (hits.length > 0) return { hits: hits, mode: "normal" };

    hasLongLatin = false;
    for (i = 0; i < analysis.latin.length; i++) {
      if (analysis.latin[i].length >= 3) {
        hasLongLatin = true;
        break;
      }
    }
    if (hasLongLatin) {
      hits = runNormal(index, analysis, true);
      if (hits.length > 0) return { hits: hits, mode: "prefix" };
    }

    pyQuery = pinyinQueryOf(analysis);
    if (pyQuery) {
      hits = runPinyin(index, pyQuery);
      if (hits.length > 0) return { hits: hits, mode: "pinyin" };
    }

    return { hits: [], mode: "none" };
  }

  function getRecentPages(index, limit) {
    var list = [];
    var i;
    for (i = 0; i < index.pages.length; i++) {
      if (index.pages[i].title) list.push(index.pages[i]);
    }
    list.sort(function (a, b) {
      var pa = a.published || "";
      var pb = b.published || "";
      if (pb > pa) return 1;
      if (pb < pa) return -1;
      return 0;
    });
    return list.slice(0, limit || 6);
  }

  function renderParts(parts, fallbackText) {
    var html = "";
    var i, part;
    if (!parts || parts.length === 0) return escapeHtml(fallbackText || "");
    for (i = 0; i < parts.length; i++) {
      part = parts[i];
      if (part.hit) {
        html += "<strong class=\"search-hit\">" + escapeHtml(part.text) + "</strong>";
      } else {
        html += escapeHtml(part.text);
      }
    }
    return html;
  }

  function renderRecentHtml(index, heading) {
    var recent = getRecentPages(index, 6);
    var html = "";
    var i, p;
    if (recent.length === 0) return "";
    html += "<div class=\"lite-search-recent\">";
    html += "<h4>" + escapeHtml(heading) + "</h4><ul>";
    for (i = 0; i < recent.length; i++) {
      p = recent[i];
      html += "<li><a href=\"" + escapeHtml(toLiteUrl(p.url, "")) + "\">" + escapeHtml(p.title) + "</a>";
      if (p.published) {
        html += " <span class=\"muted\">(" + escapeHtml(p.published) + ")</span>";
      }
      html += "</li>";
    }
    html += "</ul></div>";
    return html;
  }

  function renderResultsHtml(index, rawQuery, result) {
    var hits = result.hits;
    var groups = [];
    var groupMap = {};
    var i, j, hit, key, g, html, item;

    if (result.mode === "empty") {
      return (
        "<div class=\"lite-search-empty\">请输入关键词开始搜索，支持中文、英文、全拼（如 <code>pangluwangguan</code>）和首字母（如 <code>plwg</code>）。</div>" +
        renderRecentHtml(index, "最近文章与页面")
      );
    }

    if (hits.length === 0) {
      return (
        "<div class=\"lite-search-empty\">没有找到与\u300c<strong>" + escapeHtml(rawQuery) + "</strong>\u300d相关的内容，可以换个关键词、拼音或首字母试试。</div>" +
        renderRecentHtml(index, "可以看看这些内容")
      );
    }

    for (i = 0; i < hits.length; i++) {
      hit = hits[i];
      key = MAP_PREFIX + hit.page;
      g = groupMap[key];
      if (!g) {
        g = {
          page: hit.page,
          pageUrl: hit.pageUrl,
          title: hit.title,
          titleParts: hit.titleParts,
          items: []
        };
        groupMap[key] = g;
        groups.push(g);
      }
      g.items.push(hit);
    }

    html = "";
    for (i = 0; i < groups.length; i++) {
      g = groups[i];
      html += "<div class=\"lite-search-group\">";
      html += "<h3 class=\"lite-search-group-title\"><a href=\"" + escapeHtml(g.pageUrl) + "\">" +
        renderParts(g.titleParts, g.title) + "</a></h3>";

      for (j = 0; j < g.items.length; j++) {
        item = g.items[j];
        if (item.parts.length === 0 && !item.trail) continue;
        html += "<div class=\"lite-search-item\">";
        if (item.trail) {
          html += "<div class=\"lite-search-trail\">" + renderParts(item.trailParts, item.trail) + "</div>";
        }
        if (item.parts.length > 0) {
          html += "<a class=\"lite-search-snippet\" href=\"" + escapeHtml(item.url) + "\">" +
            renderParts(item.parts, "") + "</a>";
        } else {
          html += "<a class=\"lite-search-snippet\" href=\"" + escapeHtml(item.url) + "\">跳转至该小节 &raquo;</a>";
        }
        html += "</div>";
      }
      html += "</div>";
    }

    return html;
  }

  // Expose internal API in case automated checks want to test search directly without DOM
  window.__liteSearchEngine = {
    prepareIndex: prepareIndex,
    search: executeSearch,
    analyzeQuery: analyzeQuery,
    normalizeText: normalizeText
  };

  function boot() {
    var form = document.getElementById("lite-search-form");
    var input = document.getElementById("lite-search-input");
    var statusEl = document.getElementById("lite-search-status");
    var resultsEl = document.getElementById("lite-search-results");
    var cachedIndex = null;
    var loading = false;
    var pendingQuery = null;
    var debounceTimer = null;

    if (!form || !input || !statusEl || !resultsEl) return;

    function setStatus(text) {
      statusEl.innerHTML = escapeHtml(text);
    }

    function updateUrl(query) {
      var target = "/lite/search/" + (query ? "?q=" + encodeURIComponent(query) : "");
      if (window.history && window.history.replaceState) {
        try {
          window.history.replaceState(null, "", target);
        } catch (e) {}
      }
    }

    function runAndRender(rawQuery) {
      var q = trimStr(rawQuery);
      var result, modeTip;
      if (!cachedIndex) {
        pendingQuery = q;
        loadIndex();
        return;
      }
      result = executeSearch(cachedIndex, q);
      if (result.mode === "empty") {
        setStatus("搜索索引已就绪（共收录 " + cachedIndex.pages.length + " 个页面）。");
      } else if (result.hits.length === 0) {
        setStatus("未找到匹配结果：" + q);
      } else {
        modeTip = result.mode === "pinyin" ? "（拼音/首字母匹配）" : (result.mode === "prefix" ? "（词首匹配）" : "");
        setStatus("共找到 " + result.hits.length + " 条匹配片段" + modeTip + "。");
      }
      resultsEl.innerHTML = renderResultsHtml(cachedIndex, q, result);
    }

    function loadIndex() {
      var xhr;
      if (cachedIndex || loading) return;
      if (!(window.JSON && window.JSON.parse)) {
        setStatus("当前浏览器不支持 JSON 解析，请使用归档页浏览文章。");
        return;
      }
      xhr = createXhr();
      if (!xhr) {
        setStatus("当前浏览器不支持异步加载索引，请使用归档页浏览文章。");
        return;
      }
      loading = true;
      setStatus("正在加载搜索索引...");

      xhr.onreadystatechange = function () {
        var parsed;
        if (xhr.readyState !== 4) return;
        loading = false;
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            parsed = window.JSON.parse(xhr.responseText);
            cachedIndex = prepareIndex(parsed);
            runAndRender(pendingQuery !== null ? pendingQuery : input.value);
            pendingQuery = null;
          } catch (e) {
            setStatus("搜索索引解析失败，请稍后重试。");
          }
        } else if (xhr.status === 404) {
          setStatus("未找到搜索索引（本地开发模式不生成索引，请先运行 pnpm build 后使用 pnpm preview 预览）。");
          resultsEl.innerHTML = "<div class=\"lite-search-empty\">你也可以先前往 <a href=\"/lite/archives/\">文章归档</a> 按时间线与分类浏览。</div>";
        } else {
          setStatus("搜索索引加载失败（HTTP " + xhr.status + "）。");
        }
      };

      try {
        xhr.open("GET", INDEX_URL, true);
        xhr.send(null);
      } catch (e) {
        loading = false;
        setStatus("无法请求搜索索引，请检查网络后重试。");
      }
    }

    addEv(form, "submit", function (e) {
      var ev = e || window.event;
      if (ev.preventDefault) ev.preventDefault();
      ev.returnValue = false;
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      updateUrl(trimStr(input.value));
      runAndRender(input.value);
      return false;
    });

    addEv(input, "keyup", function (e) {
      var ev = e || window.event;
      var code = ev.keyCode || ev.which;
      if (code === 13 || code === 9 || code === 16 || code === 17 || code === 18) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () {
        runAndRender(input.value);
      }, 260);
    });

    var initialQuery = getQueryParam("q");
    if (initialQuery) {
      input.value = initialQuery;
    }
    pendingQuery = trimStr(input.value);
    loadIndex();
  }

  boot();
})();

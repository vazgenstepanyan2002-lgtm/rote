// table-viewer.js — Встроенный просмотрщик Excel/CSV таблиц и экспорт с Web Share API
(function(){
  'use strict';

  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fm = v => (+v || 0).toLocaleString('ru-RU');

  // ===== Генератор настоящего .xlsx (ZIP STORE + OOXML) с авто-шириной столбцов =====
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function makeZip(files) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const f of files) {
      const nameBytes = enc.encode(f.name);
      const dataBytes = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034B50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014B50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centralParts.push(ch);

      offset += lh.length + size;
    }

    const centralSize = centralParts.reduce((s, a) => s + a.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function xmlEsc(v) {
    return String(v == null ? '' : v)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function colLetter(idx) {
    let s = '', n = idx + 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  // Точный расчёт ширины текста в единицах Excel (ширина цифры '0' Calibri 11pt)
  let _mCtx = null, _mZeroW = 0;
  function getMeasureCtx() {
    if (_mCtx !== null) return _mCtx;
    try {
      if (typeof document !== 'undefined') {
        const cv = document.createElement('canvas');
        const ctx = cv.getContext('2d');
        if (ctx) {
          ctx.font = '11pt Calibri, "Segoe UI", Roboto, Arial, sans-serif';
          _mZeroW = ctx.measureText('0000000000').width / 10 || 7.5;
          _mCtx = ctx;
          return _mCtx;
        }
      }
    } catch (e) {}
    _mCtx = false;
    return false;
  }

  function measureExcelLine(line, isBold) {
    if (!line) return 0;
    let heur = 0;
    for (let i = 0; i < line.length; i++) {
      const ch = line.charCodeAt(i);
      // Суррогатные пары (эмодзи и т.п.)
      if (ch >= 0xD800 && ch <= 0xDBFF && i + 1 < line.length) {
        heur += 2.1;
        i++;
        continue;
      }
      if (ch >= 0x0531 && ch <= 0x0556) {
        // Армянские заглавные
        heur += 1.48;
      } else if (ch >= 0x0561 && ch <= 0x058F) {
        // Армянские строчные (широкие буквы вроде մ, շ, պ, խ, փ, թ, ծ, ձ, ճ, ջ, ա, դ, ղ, և)
        const c = line[i];
        heur += 'մշպխփթծձճջադղև'.includes(c) ? 1.42 : 1.28;
      } else if ((ch >= 0x0410 && ch <= 0x042F) || ch === 0x0401) {
        // Кириллица заглавная
        const c = line[i];
        heur += 'ЖШЩЮФМЫД'.includes(c) ? 1.48 : 1.32;
      } else if ((ch >= 0x0430 && ch <= 0x044F) || ch === 0x0451) {
        // Кириллица строчная
        const c = line[i];
        heur += 'жшщюфмы'.includes(c) ? 1.36 : 1.12;
      } else if (ch >= 65 && ch <= 90) {
        // Латиница заглавная
        const c = line[i];
        heur += (c === 'W' || c === 'M') ? 1.48 : (c === 'I' ? 0.65 : 1.22);
      } else if (ch >= 48 && ch <= 57) {
        heur += 1.04;
      } else if (ch < 128) {
        const c = line[i];
        heur += 'iljtf.,:;!| '.includes(c) ? 0.62 : ((c === 'w' || c === 'm') ? 1.35 : 1.0);
      } else {
        heur += 1.45;
      }
    }
    if (isBold) heur *= 1.10;

    let canvasW = 0;
    const ctx = getMeasureCtx();
    if (ctx && _mZeroW > 0) {
      ctx.font = (isBold ? 'bold ' : '') + '11pt Calibri, "Segoe UI", Roboto, Arial, sans-serif';
      canvasW = (ctx.measureText(line).width / _mZeroW) * 1.10;
    }
    return Math.max(heur, canvasW);
  }

  function measureExcelText(str, isBold) {
    const s = String(str == null ? '' : str);
    if (!s) return 0;
    if (!s.includes('\n')) return measureExcelLine(s, isBold);
    let best = 0;
    for (const part of s.split('\n')) {
      const w = measureExcelLine(part, isBold);
      if (w > best) best = w;
    }
    return best;
  }

  function sanitizeSheetName(name, usedSet) {
    const clean = String(name == null ? '' : name).replace(/[\\/?*\[\]:]/g, ' ').replace(/\s+/g, ' ').trim();
    const base = (clean || 'EuroBaza').slice(0, 31).trim() || 'EuroBaza';
    if (!usedSet) return base;
    let cand = base;
    let n = 2;
    while (usedSet.has(cand.toLowerCase())) {
      const suf = ' (' + n + ')';
      cand = base.slice(0, 31 - suf.length).trim() + suf;
      n++;
    }
    usedSet.add(cand.toLowerCase());
    return cand;
  }

  function buildWorksheetXml(allRows, hasTotal, mergeFirstCol, rowTypes = [], mergeCols = null, opts = null) {
    const isOptsObj = opts && typeof opts === 'object' && ('maxColWidths' in opts || 'centerCols' in opts || 'hyperlinks' in opts || 'rowGroupKeys' in opts || 'blockStyle' in opts);
    const maxColWidths = isOptsObj ? opts.maxColWidths : opts;
    const centerSet = new Set(isOptsObj && Array.isArray(opts.centerCols) ? opts.centerCols : []);
    const hyperlinks = isOptsObj && Array.isArray(opts.hyperlinks) ? opts.hyperlinks : [];
    const rowGroupKeys = isOptsObj && Array.isArray(opts.rowGroupKeys) ? opts.rowGroupKeys : null;
    const blockStyle = !!(isOptsObj && opts.blockStyle && opts.resolveStyle);
    const resolveStyle = blockStyle ? opts.resolveStyle : (id => id);
    const linkRefSet = new Set(hyperlinks.map(h => h.ref));
    const colCount = allRows.reduce((m, r) => Math.max(m, (r && r.length) || 0), 0);
    const widths = new Array(colCount).fill(0);
    const mCols = Array.isArray(mergeCols) && mergeCols.length ? mergeCols : (mergeFirstCol ? [0] : []);
    const mColSet = new Set(mCols);

    for (let r = 0; r < allRows.length; r++) {
      const row = allRows[r] || [];
      const isHead = r === 0;
      const isTot = hasTotal && r === allRows.length - 1;
      const rType = (!isHead && !isTot) ? (rowTypes[r - 1] || '') : '';
      for (let c = 0; c < colCount; c++) {
        const raw = row[c];
        const isNum = typeof raw === 'number' && isFinite(raw);
        const s = isNum ? fm(raw) : String(raw == null ? '' : raw);
        const isBold = isHead || isTot || rType === 'cat' || (mergeFirstCol && c === 0);
        let w = measureExcelText(s, isBold);
        if (isNum) w += 0.8; // небольшой запас для форматирования #,##0, чтобы не было ###
        if (w > widths[c]) widths[c] = w;
      }
    }

    const colsXml = colCount > 0 ? '<cols>' + widths.map((w, i) => {
      let cw = w <= 3.6
        ? Math.max(4.4, +(w + 2.2).toFixed(1))
        : Math.max(6.0, Math.min(255, +(w + 3.2).toFixed(1)));
      if (centerSet.has(i) && !(maxColWidths && maxColWidths[i] > 0)) cw = Math.min(255, +(cw + 3.0).toFixed(1));
      if (maxColWidths && maxColWidths[i] > 0 && cw > maxColWidths[i]) cw = maxColWidths[i];
      return `<col min="${i + 1}" max="${i + 1}" width="${cw}" bestFit="1" customWidth="1"/>`;
    }).join('') + '</cols>' : '';

    // Объединение одинаковых подряд идущих групп строк по первому столбцу (например, экипажи и их итоги)
    const merges = [];
    const skipCells = new Set();
    if (mCols.length && allRows.length > 2) {
      const lastDataIdx = hasTotal ? allRows.length - 2 : allRows.length - 1;
      const keyOf = r => (rowGroupKeys ? String(rowGroupKeys[r - 1] || '') : String((allRows[r] && allRows[r][0]) || ''));
      let i = 1;
      while (i <= lastDataIdx) {
        const rtI = rowTypes[i - 1] || '';
        const val = keyOf(i);
        if (!val || rtI === 'cat') { i++; continue; }
        let j = i;
        while (j + 1 <= lastDataIdx && (rowTypes[j] || '') !== 'cat' && keyOf(j + 1) === val) {
          j++;
        }
        if (j > i) {
          mCols.forEach(mc => {
            if (mc >= 0 && mc < colCount) {
              const colL = colLetter(mc);
              merges.push(`${colL}${i + 1}:${colL}${j + 1}`);
              for (let k = i + 1; k <= j; k++) skipCells.add(k + ':' + mc);
            }
          });
        }
        i = j + 1;
      }
    }

    const keyOf = r => (rowGroupKeys ? String(rowGroupKeys[r - 1] || '') : String((allRows[r] && allRows[r][0]) || ''));
    const lastDataIdxGlobal = hasTotal ? allRows.length - 2 : allRows.length - 1;
    const blockZebra = {}, blockStart = {}, blockEnd = {};
    if (blockStyle && allRows.length > 1) {
      const blockIdOf = {};
      let bIdx = -1, prevK = null;
      for (let r = 1; r <= lastDataIdxGlobal; r++) {
        const rt = rowTypes[r - 1] || '';
        if (rt === 'cat') { prevK = null; bIdx = -1; continue; }
        const k = keyOf(r);
        if (!k || k !== prevK) { bIdx++; prevK = k; }
        blockIdOf[r] = bIdx;
        blockZebra[r] = (bIdx % 2) === 1;
      }
      for (let r = 1; r <= lastDataIdxGlobal; r++) {
        const rt = rowTypes[r - 1] || '';
        if (rt === 'cat') { blockStart[r] = true; blockEnd[r] = true; continue; }
        blockStart[r] = (r === 1) || ((rowTypes[r - 2] || '') === 'cat') || (blockIdOf[r - 1] !== blockIdOf[r]);
        blockEnd[r] = (r === lastDataIdxGlobal) || ((rowTypes[r] || '') === 'cat') || (blockIdOf[r + 1] !== blockIdOf[r]);
      }
    }

    const rowsXml = allRows.map((row, rIdx) => {
      const rNum = rIdx + 1;
      const isHead = rIdx === 0;
      const isTot = hasTotal && rIdx === allRows.length - 1;
      const rType = (!isHead && !isTot) ? (rowTypes[rIdx - 1] || '') : '';
      const isBlockRow = blockStyle && !isHead && !isTot && rType === '';
      const isZ = isBlockRow && !!blockZebra[rIdx];
      const isStart = blockStyle && !isHead && !isTot && !!blockStart[rIdx];
      const isEnd = blockStyle && !isHead && !isTot && !!blockEnd[rIdx];
      const cells = [];
      let maxLines = 1;
      for (let c = 0; c < colCount; c++) {
        const ref = colLetter(c) + rNum;
        if (skipCells.has(rIdx + ':' + c)) {
          const skipBase = c === 0 ? (mergeFirstCol ? 6 : (maxColWidths && maxColWidths[0] ? 22 : 20)) : (mColSet.has(c) && !mergeFirstCol ? (centerSet.has(c) ? 5 : 14) : 14);
          cells.push(`<c r="${ref}" s="${resolveStyle(skipBase, isZ, isStart, isEnd, isBlockRow)}"/>`);
          continue;
        }
        const val = row && row[c] !== undefined && row[c] !== null ? row[c] : '';
        const isShort = widths[c] <= 3.5 && !(mColSet.has(c) && c > 0);
        let styleId = isHead ? ((isShort || centerSet.has(c)) ? 2 : 1) : (isTot ? (isShort ? 4 : 3) : (isShort ? 5 : 0));
        if (mergeFirstCol && c === 0 && !isHead && !isTot) styleId = 6;
        if (mergeFirstCol && c === 0 && isHead) styleId = 2;
        const isNum = typeof val === 'number' && isFinite(val);
        const isFrac = isNum && !Number.isInteger(val);
        if (rType === 'cat') styleId = isNum ? (isFrac ? 16 : 11) : 10;
        else if (rType === 'hi') styleId = isNum ? (isFrac ? 17 : 13) : 12;

        if (isNum) {
          if (rType === '' && !isHead && !isTot && (!isShort || colCount <= 4)) styleId = centerSet.has(c) ? 5 : (isFrac ? 18 : 14);
          if (isTot && (!isShort || colCount <= 4)) styleId = isFrac ? 19 : 15;
          cells.push(`<c r="${ref}" s="${resolveStyle(styleId, isZ, isStart, isEnd, isBlockRow)}"><v>${val}</v></c>`);
        } else {
          const str = String(val);
          if (str === '' && !isHead && !isTot && rType !== 'cat' && rType !== 'hi') {
            cells.push(`<c r="${ref}" s="${resolveStyle(styleId, isZ, isStart, isEnd, isBlockRow)}"/>`);
            continue;
          }
          if (!isHead && !isTot && rType === '') {
            if (linkRefSet.has(ref)) styleId = 23;
            else if (str === '✕') styleId = 7;
            else if (str === '✓') styleId = 8;
            else if (str === 'В' || str === 'Հ' || str === 'Off') styleId = 9;
            else if (c === 0 && centerSet.has(0)) styleId = 24;
            else if (mColSet.has(c)) {
              if (centerSet.has(c)) styleId = 5;
              else if (maxColWidths && maxColWidths[c] > 0) styleId = 22;
              else styleId = c === 0 ? (mergeFirstCol ? 6 : 20) : 21;
            }
            else if (centerSet.has(c)) styleId = 5;
            else if (maxColWidths && maxColWidths[c] > 0) styleId = 22;
          }
          if (!isHead && !isTot && rType !== 'cat' && maxColWidths && maxColWidths[c] > 0 && (str.includes('\n') || str.length > maxColWidths[c] - 2)) {
            const limit = Math.max(10, maxColWidths[c] - 3);
            const ln = Math.min(10, str.split('\n').reduce((acc, part) => acc + Math.max(1, Math.ceil(part.length / limit)), 0));
            if (ln > maxLines) maxLines = ln;
          }
          let isXml = `<is><t>${xmlEsc(str)}</t></is>`;
          if (styleId === 24 && str.includes('\n')) {
            const firstNl = str.indexOf('\n');
            const headPart = str.slice(0, firstNl);
            const subPart = str.slice(firstNl);
            isXml = `<is><r><rPr><b/><sz val="11"/><color rgb="FF0284C7"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${xmlEsc(headPart)}</t></r><r><rPr><sz val="8.5"/><color rgb="FF475569"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${xmlEsc(subPart)}</t></r></is>`;
          } else if (styleId !== 24 && /(?:^|\n)\d+\)\s/.test(str)) {
            const parts = str.split('\n');
            const runs = parts.map((ln, li) => {
              const nl = li > 0 ? '\n' : '';
              const gap = (li > 0 && /^\d+\)\s/.test(ln)) ? `<r><rPr><sz val="5"/><rFont val="Calibri"/></rPr><t xml:space="preserve">\n</t></r>` : '';
              const m = ln.match(/^(\d+\)\s)(.*)$/);
              if (!m) return gap + `<r><rPr><sz val="11"/><color rgb="FF000000"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${xmlEsc(nl + ln)}</t></r>`;
              return gap + `<r><rPr><b/><sz val="11"/><color rgb="FF0284C7"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${xmlEsc(nl + m[1])}</t></r><r><rPr><sz val="11"/><color rgb="FF000000"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${xmlEsc(m[2])}</t></r>`;
            });
            isXml = `<is>${runs.join('')}</is>`;
          }
          cells.push(`<c r="${ref}" t="inlineStr" s="${resolveStyle(styleId, isZ, isStart, isEnd, isBlockRow)}">${isXml}</c>`);
        }
      }
      const rowAttr = (maxColWidths && (isHead || rType === 'cat'))
        ? ` r="${rNum}" ht="24" customHeight="1"`
        : ((!isHead && !isTot && rType === '' && maxLines > 1)
          ? ` r="${rNum}" ht="${Math.round(maxLines * 15.5 + 14)}" customHeight="1"`
          : ` r="${rNum}"`);
      return `<row${rowAttr}>${cells.join('')}</row>`;
    }).join('');

    const mergeXml = merges.length
      ? `<mergeCells count="${merges.length}">${merges.map(ref => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`
      : '';
    const hyperXml = hyperlinks.length
      ? `<hyperlinks>${hyperlinks.map(h => `<hyperlink ref="${h.ref}" location="${xmlEsc(h.location)}"${h.display ? ` display="${xmlEsc(h.display).replace(/\n/g, '&#10;')}"` : ''}/>`).join('')}</hyperlinks>`
      : '';

    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + colsXml
      + '<sheetData>' + rowsXml + '</sheetData>'
      + mergeXml
      + hyperXml
      + '</worksheet>';
  }

  function createMultiXlsxBlob(sheetsList) {
    const list = (Array.isArray(sheetsList) && sheetsList.length)
      ? sheetsList
      : [{ name: 'EuroBaza', allRows: [[]], hasTotal: false, mergeFirstCol: false, rowTypes: [], mergeCols: null }];
    const baseXfs = [
      '<xf numFmtId="0" fontId="0" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="5" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="5" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="0" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="1" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="1" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>',
      '<xf numFmtId="3" fontId="1" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="0" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>',
      '<xf numFmtId="3" fontId="3" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      '<xf numFmtId="3" fontId="0" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      '<xf numFmtId="3" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      '<xf numFmtId="164" fontId="1" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      '<xf numFmtId="164" fontId="3" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      '<xf numFmtId="164" fontId="0" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      '<xf numFmtId="164" fontId="1" fillId="2" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      '<xf numFmtId="0" fontId="1" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',
      '<xf numFmtId="0" fontId="0" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
      '<xf numFmtId="0" fontId="0" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',
      '<xf numFmtId="0" fontId="6" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',
      '<xf numFmtId="0" fontId="7" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>'
    ];
    const extraXfs = [];
    const styleCache = new Map();
    const resolveStyle = (baseId, isZebra, isStart, isEnd, isBlockRow) => {
      let bId = 1;
      if (isBlockRow) {
        if (isStart && isEnd) bId = 2;
        else if (isStart && !isEnd) bId = 3;
        else if (!isStart && !isEnd) bId = 4;
        else bId = 5;
      } else if (isEnd) {
        bId = 2;
      }
      if (!isZebra && bId === 1) return baseId;
      const key = baseId + ':' + (isZebra ? 1 : 0) + ':' + bId;
      if (styleCache.has(key)) return styleCache.get(key);
      let xf = baseXfs[baseId] || baseXfs[0];
      if (isZebra) xf = xf.replace('fillId="8"', 'fillId="9"');
      if (bId !== 1) xf = xf.replace('borderId="1"', 'borderId="' + bId + '"');
      const id = baseXfs.length + extraXfs.length;
      extraXfs.push(xf);
      styleCache.set(key, id);
      return id;
    };

    const usedNames = new Set();
    const sheetMeta = list.map((sh, i) => ({
      id: i + 1,
      name: sanitizeSheetName(sh && sh.name || ('Sheet' + (i + 1)), usedNames),
      sh: sh || {}
    }));
    const normSheets = sheetMeta.map(m => {
      const sh = m.sh;
      const hyperlinks = Array.isArray(sh.links)
        ? sh.links.map(lk => {
          const tgt = sheetMeta[lk.targetSheetIdx];
          if (!tgt || !lk.targetRow) return null;
          return {
            ref: colLetter(lk.c) + (lk.r + 2),
            location: "'" + tgt.name.replace(/'/g, "''") + "'!A" + lk.targetRow,
            display: String((sh.allRows && sh.allRows[lk.r + 1] && sh.allRows[lk.r + 1][lk.c]) || '').replace(/\r/g, '')
          };
        }).filter(Boolean)
        : [];
      return {
        id: m.id,
        name: m.name,
        xml: buildWorksheetXml(
          sh.allRows || [[]],
          !!sh.hasTotal,
          !!sh.mergeFirstCol,
          sh.rowTypes || [],
          sh.mergeCols || null,
          { maxColWidths: sh.maxColWidths || null, centerCols: sh.centerCols || null, hyperlinks, rowGroupKeys: sh.rowGroupKeys || null, blockStyle: !!sh.blockStyle, resolveStyle }
        )
      };
    });

    const sheetOverrides = normSheets.map(s =>
      `<Override PartName="/xl/worksheets/sheet${s.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    ).join('');
    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + sheetOverrides
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + '</Types>';

    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '</Relationships>';

    const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      + '<sheets>' + normSheets.map(s => `<sheet name="${xmlEsc(s.name)}" sheetId="${s.id}" r:id="rId${s.id}"/>`).join('') + '</sheets>'
      + '</workbook>';

    const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + normSheets.map(s => `<Relationship Id="rId${s.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.id}.xml"/>`).join('')
      + `<Relationship Id="rId${normSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
      + '</Relationships>';

    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.###"/></numFmts>'
      + '<fonts count="8">'
      + '<font><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="11"/><color rgb="FFB91C1C"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="11"/><color rgb="FF047857"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="11"/><color rgb="FFB45309"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="11"/><color rgb="FF1E3A8A"/><name val="Calibri"/></font>'
      + '<font><u/><sz val="11"/><color rgb="FF1D4ED8"/><name val="Calibri"/></font>'
      + '<font><b/><sz val="11"/><color rgb="FF0284C7"/><name val="Calibri"/></font>'
      + '</fonts>'
      + '<fills count="10">'
      + '<fill><patternFill patternType="none"/></fill>'
      + '<fill><patternFill patternType="gray125"/></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFBFDBFE"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFFECACA"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFA7F3D0"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFD9EAD3"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/></patternFill></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>'
      + '</fills>'
      + '<borders count="6">'
      + '<border><left/><right/><top/><bottom/><diagonal/></border>'
      + '<border><left style="thin"><color rgb="FF475569"/></left><right style="thin"><color rgb="FF475569"/></right><top style="thin"><color rgb="FF475569"/></top><bottom style="thin"><color rgb="FF475569"/></bottom><diagonal/></border>'
      + '<border><left style="thin"><color rgb="FF475569"/></left><right style="thin"><color rgb="FF475569"/></right><top style="thin"><color rgb="FF475569"/></top><bottom style="medium"><color rgb="FF334155"/></bottom><diagonal/></border>'
      + '<border><left style="thin"><color rgb="FF475569"/></left><right style="thin"><color rgb="FF475569"/></right><top style="thin"><color rgb="FF475569"/></top><bottom/><diagonal/></border>'
      + '<border><left style="thin"><color rgb="FF475569"/></left><right style="thin"><color rgb="FF475569"/></right><top/><bottom/><diagonal/></border>'
      + '<border><left style="thin"><color rgb="FF475569"/></left><right style="thin"><color rgb="FF475569"/></right><top/><bottom style="medium"><color rgb="FF334155"/></bottom><diagonal/></border>'
      + '</borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + `<cellXfs count="${baseXfs.length + extraXfs.length}">${baseXfs.join('')}${extraXfs.join('')}</cellXfs>`
      + '</styleSheet>';

    const zipEntries = [
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rootRels },
      { name: 'xl/workbook.xml', data: workbook },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
      { name: 'xl/styles.xml', data: styles }
    ];
    normSheets.forEach(s => zipEntries.push({ name: `xl/worksheets/sheet${s.id}.xml`, data: s.xml }));
    return makeZip(zipEntries);
  }

  function createXlsxBlob(allRows, hasTotal, mergeFirstCol, rowTypes = [], mergeCols = null) {
    return createMultiXlsxBlob([{ name: 'EuroBaza', allRows, hasTotal, mergeFirstCol, rowTypes, mergeCols }]);
  }

  // Скачивание файла по ссылке
  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 1200);
  }

  function tvToast(msg, isErr) {
    try {
      let el = document.getElementById('tvToast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'tvToast';
        el.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%) translateY(16px);z-index:100005;max-width:90vw;padding:10px 16px;border-radius:12px;font-size:13px;font-weight:700;color:#fff;box-shadow:0 10px 30px rgba(0,0,0,.55);opacity:0;pointer-events:none;transition:opacity .18s,transform .18s;text-align:center';
        document.body.appendChild(el);
      }
      el.style.background = isErr ? 'rgba(220,38,38,.95)' : 'rgba(15,23,42,.95)';
      el.style.border = isErr ? '1px solid rgba(248,113,113,.6)' : '1px solid rgba(52,211,153,.45)';
      el.textContent = msg;
      clearTimeout(el._t);
      requestAnimationFrame(() => {
        el.style.opacity = '1';
        el.style.transform = 'translateX(-50%) translateY(0)';
      });
      el._t = setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateX(-50%) translateY(16px)';
      }, 3000);
    } catch (e) {}
  }

  // Поделиться через системное меню Android/iOS (Telegram, WhatsApp и т.д.)
  // ВАЖНО: выбор формата и вызов navigator.share() выполняются СИНХРОННО в клике,
  // чтобы не терять transient user activation в Chrome Android.
  function shareFile(blob, filename, title, allRows) {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return Promise.resolve('unsupported');
    }
    const safeTitle = title || 'EuroBaza';
    const isAndroid = /Android/i.test(navigator.userAgent || '');
    let payload = null;

    // 1. На iOS / не-Android пробуем настоящий .xlsx (Chrome Android блокирует .xlsx)
    if (!isAndroid && typeof File === 'function' && typeof navigator.canShare === 'function') {
      try {
        const xlsxFile = new File([blob], filename, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        if (navigator.canShare({ files: [xlsxFile] })) {
          payload = { files: [xlsxFile], title: safeTitle };
        }
      } catch (e) {}
    }

    // 2. На Android (и как резерв) сразу собираем .csv (text/csv разрешён в белом списке Chrome Android)
    if (!payload && Array.isArray(allRows) && allRows.length && typeof File === 'function' && typeof navigator.canShare === 'function') {
      try {
        const csvStr = '\uFEFF' + allRows.map(row => (row || []).map(v => {
          const s = String(v == null ? '' : v).replace(/"/g, '""');
          return /[",\n\r;]/.test(s) ? ('"' + s + '"') : s;
        }).join(';')).join('\r\n');
        const csvName = String(filename || 'EuroBaza.csv').replace(/\.xlsx$/i, '.csv');
        const csvFile = new File([csvStr], csvName, { type: 'text/csv' });
        if (navigator.canShare({ files: [csvFile] })) {
          payload = { files: [csvFile], title: safeTitle };
        }
      } catch (e) {}
    }

    // 3. Резервный вариант — поделиться текстом таблицы через системное меню
    if (!payload) {
      const preview = Array.isArray(allRows) && allRows.length
        ? allRows.slice(0, 60).map(row => (row || []).filter(v => v !== '' && v != null).join(' | ')).join('\n')
        : safeTitle;
      payload = { title: safeTitle, text: safeTitle + '\n\n' + preview };
    }

    // Единственный синхронный вызов navigator.share внутри жеста клика
    try {
      return navigator.share(payload).then(
        () => 'shared',
        e => {
          if (e && e.name === 'AbortError') return 'aborted';
          const msg = (e && (e.name + ': ' + e.message)) || String(e);
          console.warn('Share error:', msg);
          return 'error:' + msg;
        }
      );
    } catch (e) {
      if (e && e.name === 'AbortError') return Promise.resolve('aborted');
      const msg = (e && (e.name + ': ' + e.message)) || String(e);
      return Promise.resolve('error:' + msg);
    }
  }

  // Печать таблицы на принтер (чистый белый лист А4, альбомная для широких таблиц)
  function printTable({ title, headers = [], rows = [], totalRow = null, mergeFirstCol = false, rowTypes = [], mergeCols = null, lang = null }) {
    const isWide = headers.length > 7;
    const isCatalog = rowTypes && rowTypes.length > 0;
    const mColSet = new Set(Array.isArray(mergeCols) && mergeCols.length ? mergeCols : (mergeFirstCol ? [0] : []));
    const spans = new Array(rows.length).fill(1);
    if (mColSet.size) {
      let i = 0;
      while (i < rows.length) {
        const v = String((rows[i] && rows[i][0]) || '');
        let j = i;
        while (j + 1 < rows.length && String((rows[j + 1] && rows[j + 1][0]) || '') === v) j++;
        if (v && j > i) {
          spans[i] = j - i + 1;
          for (let k = i + 1; k <= j; k++) spans[k] = 0;
        }
        i = j + 1;
      }
    }

    const isNumCol = idx => idx > 0 && rows.some(r => r && typeof r[idx] === 'number');
    const thHtml = headers.map((h, idx) => `<th class="${isCatalog ? (idx === 1 ? '' : 'r') : (mColSet.has(idx) && idx > 0 ? 'r' : (isNumCol(idx) && !isWide ? 'r' : (idx > 1 ? 'c' : (mergeFirstCol && idx === 0 ? 'c' : ''))))}">${esc(h)}</th>`).join('');
    const tbHtml = rows.map((r, rIdx) => {
      const rt = rowTypes[rIdx] || '';
      const trCls = rt === 'cat' ? ' class="cat-r"' : (rt === 'hi' ? ' class="hi-r"' : '');
      const tds = r.map((c, idx) => {
        if (mColSet.has(idx)) {
          if (spans[rIdx] === 0) return '';
          if (idx === 0) return `<td rowspan="${spans[rIdx]}" class="crew">${esc(c)}</td>`;
          const valM = typeof c === 'number' ? fm(c) : String(c == null ? '' : c);
          return `<td rowspan="${spans[rIdx]}" class="r${idx === r.length - 1 ? ' b' : ''}" style="vertical-align:middle">${esc(valM)}</td>`;
        }
        const s = String(c == null ? '' : c);
        if (s === '✕') return `<td class="c abs">✕</td>`;
        if (s === '✓') return `<td class="c wrk">✓</td>`;
        if (s === 'В' || s === 'Հ' || s === 'Off') return `<td class="c off">${esc(s)}</td>`;
        const val = typeof c === 'number' ? fm(c) : s;
        if (isCatalog) {
          const al = idx === 1 ? '' : (idx === 2 ? 'c' : 'r');
          const bld = (rt === 'cat' || (rt === 'hi' && idx >= 2)) ? ' b' : '';
          return `<td class="${al}${bld}">${esc(val)}</td>`;
        }
        const alCls = isNumCol(idx) && !isWide ? 'r' : (idx > 1 ? 'c' : '');
        return `<td class="${alCls}${idx === r.length - 1 ? ' b' : ''}">${esc(val)}</td>`;
      }).join('');
      return `<tr${trCls}>${tds}</tr>`;
    }).join('');
    const tfHtml = totalRow ? `<tfoot><tr>${totalRow.map((c, idx) => {
      const val = typeof c === 'number' ? fm(c) : String(c == null ? '' : c);
      const cls = isCatalog ? (idx === 1 ? '' : (idx === 2 ? 'c' : 'r')) : (mColSet.has(idx) && idx > 0 ? 'r' : (isNumCol(idx) && !isWide ? 'r' : (idx > 1 ? 'c' : '')));
      return `<td class="${cls}">${esc(val)}</td>`;
    }).join('')}</tr></tfoot>` : '';
    const pLang = (lang === 'ru' || lang === 'hy' || lang === 'en')
      ? lang
      : (() => { try { const l = localStorage.getItem('EXCEL_LANG'); return (l === 'ru' || l === 'hy' || l === 'en') ? l : 'hy'; } catch (e) { return 'hy'; } })();
    const dt = new Date().toLocaleDateString(pLang === 'hy' ? 'hy-AM' : (pLang === 'en' ? 'en-US' : 'ru-RU'));
    const printLbl = pLang === 'hy' ? 'Տպման ամսաթիվը՝' : (pLang === 'en' ? 'Print date:' : 'Дата печати:');

    const html = `<!doctype html><html lang="${esc(pLang)}"><head><meta charset="utf-8"><title>${esc(title || 'EuroBaza')}</title><style>
      @page { size: A4 ${isWide ? 'landscape' : 'portrait'}; margin: 8mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; background: #fff; }
      .hd { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; border-bottom: 2px solid #3b82f6; padding-bottom: 4px; }
      .hd h1 { margin: 0; font-size: ${isWide ? '14px' : '15px'}; font-weight: 800; color: #1e3a8a; }
      .hd span { font-size: 10.5px; color: #475569; }
      table { width: 100%; border-collapse: collapse; font-size: ${isWide ? '9px' : (isCatalog ? '9.5px' : '11.5px')}; table-layout: auto; }
      th, td { border: 1px solid #475569; padding: ${isWide ? '3px 2px' : (isCatalog ? '2.5px 6px' : '6px 8px')}; text-align: left; white-space: nowrap; }
      thead th { background: #bfdbfe; font-weight: 800; color: #1e3a8a; }
      tfoot td { background: #bfdbfe; font-weight: 800; color: #1e3a8a; border-top: 2px solid #2563eb; }
      .c { text-align: center; }
      .r { text-align: right; font-variant-numeric: tabular-nums; }
      .b { font-weight: 700; }
      .crew { text-align: center; vertical-align: middle; font-weight: 800; background: #f8fafc; }
      .cat-r td { background: #d9ead3; font-weight: 800; color: #14532d; }
      .hi-r td { background: #ecfdf5; }
      .abs { background: #fecaca; color: #b91c1c; font-weight: 800; }
      .wrk { background: #a7f3d0; color: #047857; font-weight: 800; }
      .off { background: #fef3c7; color: #b45309; font-weight: 700; }
    </style></head><body>
      <div class="hd"><h1>EuroBaza · ${esc(title || 'Таблица')}</h1><span>${printLbl} ${dt}</span></div>
      <table><thead><tr>${thHtml}</tr></thead><tbody>${tbHtml}</tbody>${tfHtml}</table>
    </body></html>`;

    const old = document.getElementById('tvPrintFrame');
    if (old) old.remove();
    const fr = document.createElement('iframe');
    fr.id = 'tvPrintFrame';
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(fr);
    const doc = fr.contentDocument || (fr.contentWindow && fr.contentWindow.document);
    if (!doc) { fr.remove(); if (window.toast) window.toast('Не удалось открыть печать', window.Adm ? true : 'err'); return; }
    doc.open();
    doc.write(html);
    doc.close();
    const cleanup = () => { try { fr.remove(); } catch (e) {} };
    try { if (fr.contentWindow) fr.contentWindow.addEventListener('afterprint', cleanup, { once: true }); } catch (e) {}
    setTimeout(() => {
      try {
        fr.contentWindow.focus();
        fr.contentWindow.print();
      } catch (e) {
        if (window.toast) window.toast('Не удалось открыть печать', window.Adm ? true : 'err');
      }
      setTimeout(cleanup, 120000);
    }, 150);
  }

  // Словарь и транслитерация имён для Excel (RU / HY / EN)
  const KNOWN_NAMES = {
    narek: { ru: 'Нарек', hy: 'Նարեկ', en: 'Narek' },
    vazgen: { ru: 'Вазген', hy: 'Վազգեն', en: 'Vazgen' },
    nver: { ru: 'Нвер', hy: 'Նվեր', en: 'Nver' },
    edo: { ru: 'Эдо', hy: 'Էդո', en: 'Edo' },
    davo: { ru: 'Даво', hy: 'Դավո', en: 'Davo' },
    lyov: { ru: 'Лёв', hy: 'Լյով', en: 'Lyov' },
    vito: { ru: 'Вито', hy: 'Վիտո', en: 'Vito' },
    aleks: { ru: 'Алекс', hy: 'Ալեքս', en: 'Aleks' },
    alex: { ru: 'Алекс', hy: 'Ալեքս', en: 'Alex' },
    gor: { ru: 'Гор', hy: 'Գոռ', en: 'Gor' },
    karen: { ru: 'Карен', hy: 'Կարեն', en: 'Karen' },
    mher: { ru: 'Мгер', hy: 'Մհեր', en: 'Mher' },
    hayk: { ru: 'Айк', hy: 'Հայկ', en: 'Hayk' },
    artur: { ru: 'Артур', hy: 'Արթուր', en: 'Artur' },
    tiko: { ru: 'Тико', hy: 'Տիկո', en: 'Tiko' },
    aren: { ru: 'Арен', hy: 'Արեն', en: 'Aren' },
    sanasar: { ru: 'Санасар', hy: 'Սանասար', en: 'Sanasar' },
    sasun: { ru: 'Сасун', hy: 'Սասուն', en: 'Sasun' },
    harut: { ru: 'Арут', hy: 'Հարութ', en: 'Harut' },
    hrant: { ru: 'Грант', hy: 'Հրանտ', en: 'Hrant' },
    armen: { ru: 'Армен', hy: 'Արմեն', en: 'Armen' },
    artak: { ru: 'Артак', hy: 'Արտակ', en: 'Artak' },
    arman: { ru: 'Арман', hy: 'Արման', en: 'Arman' },
    arthur: { ru: 'Артур', hy: 'Արթուր', en: 'Arthur' },
    davit: { ru: 'Давид', hy: 'Դավիթ', en: 'Davit' },
    david: { ru: 'Давид', hy: 'Դավիթ', en: 'David' },
    tigran: { ru: 'Тигран', hy: 'Տիգրան', en: 'Tigran' },
    samvel: { ru: 'Самвел', hy: 'Սամվել', en: 'Samvel' },
    vahe: { ru: 'Ваге', hy: 'Վահե', en: 'Vahe' },
    gevorg: { ru: 'Геворг', hy: 'Գևորգ', en: 'Gevorg' },
    vahan: { ru: 'Ваган', hy: 'Վահան', en: 'Vahan' },
    hovhannes: { ru: 'Ованес', hy: 'Հովհաննես', en: 'Hovhannes' },
    aram: { ru: 'Арам', hy: 'Արամ', en: 'Aram' },
    sargis: { ru: 'Саркис', hy: 'Սարգիս', en: 'Sargis' },
    ruben: { ru: 'Рубен', hy: 'Ռուբեն', en: 'Ruben' },
    levon: { ru: 'Левон', hy: 'Լևոն', en: 'Levon' },
    grigor: { ru: 'Григор', hy: 'Գրիգոր', en: 'Grigor' },
    sergey: { ru: 'Сергей', hy: 'Սերգեյ', en: 'Sergey' },
    diana: { ru: 'Диана', hy: 'Դիանա', en: 'Diana' },
    dianna: { ru: 'Дианна', hy: 'Դիաննա', en: 'Dianna' }
  };

  function toLatinBase(s) {
    const cyr = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'yo',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'kh',ц:'ts',ч:'ch',ш:'sh',щ:'shch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' };
    const arm = { ա:'a',բ:'b',գ:'g',դ:'d',ե:'e',զ:'z',է:'e',ը:'y',թ:'t',ժ:'zh',ի:'i',լ:'l',խ:'kh',ծ:'ts',կ:'k',հ:'h',ձ:'dz',ղ:'gh',ճ:'ch',մ:'m',յ:'y',ն:'n',շ:'sh',ո:'o',չ:'ch',պ:'p',ջ:'j',ռ:'r',ս:'s',վ:'v',տ:'t',ր:'r',ց:'ts',ւ:'v',փ:'p',ք:'k',և:'ev',օ:'o',ֆ:'f' };
    return s.toLowerCase().replace(/ու/g, 'u').split('').map(ch => cyr[ch] !== undefined ? cyr[ch] : (arm[ch] !== undefined ? arm[ch] : ch)).join('');
  }

  function isKnownCrewCode(s) {
    const t = String(s || '').trim();
    if (!t) return false;
    if (window._crewsSet && window._crewsSet.has(t)) return true;
    return /^(BB|CC|VV|RR|EE|GG|XX|ZZ|ADMIN)$/.test(t);
  }

  function isCrewCodeToken(s) {
    const t = String(s || '').trim();
    if (!t) return false;
    return isKnownCrewCode(t) || /^(?=.*[A-Z])[A-Z0-9]{2,6}$/.test(t);
  }

  function translitWord(word, lang) {
    if (!word || isKnownCrewCode(word) || /^\d+$/.test(word)) return word;
    const base = toLatinBase(word);
    if (KNOWN_NAMES[base] && KNOWN_NAMES[base][lang]) return KNOWN_NAMES[base][lang];
    const cap = s => s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s;
    if (lang === 'en') {
      if (/^[A-Za-z]+$/.test(word)) return cap(word);
      return cap(base);
    }
    if (lang === 'ru') {
      if (/[А-Яа-яЁё]/.test(word)) return cap(word);
      let r = base
        .replace(/shch/g, 'щ').replace(/zh/g, 'ж').replace(/kh/g, 'х').replace(/ts/g, 'ц')
        .replace(/ch/g, 'ч').replace(/sh/g, 'ш').replace(/yu/g, 'ю').replace(/ya/g, 'я')
        .replace(/yo/g, 'ё').replace(/gh/g, 'г').replace(/dz/g, 'дз').replace(/ev/g, 'ев');
      const m = { a:'а',b:'б',c:'к',d:'д',e:'е',f:'ф',g:'г',h:'г',i:'и',j:'дж',k:'к',l:'л',m:'м',n:'н',o:'о',p:'п',q:'к',r:'р',s:'с',t:'т',u:'у',v:'в',w:'в',x:'кс',y:'й',z:'з' };
      r = r.split('').map(ch => m[ch] !== undefined ? m[ch] : ch).join('');
      return cap(r);
    }
    if (lang === 'hy') {
      if (/[\u0531-\u0587]/.test(word)) return cap(word);
      let r = base
        .replace(/sh/g, 'շ').replace(/ch/g, 'չ').replace(/zh/g, 'ժ').replace(/kh/g, 'խ')
        .replace(/ts/g, 'ծ').replace(/dz/g, 'ձ').replace(/gh/g, 'ղ').replace(/yu/g, 'յու')
        .replace(/ya/g, 'յա').replace(/yo/g, 'յո').replace(/ev/g, 'և');
      const m = { a:'ա',b:'բ',c:'ց',d:'դ',e:'ե',f:'ֆ',g:'գ',h:'հ',i:'ի',j:'ջ',k:'կ',l:'լ',m:'մ',n:'ն',o:'ո',p:'պ',q:'ք',r:'ր',s:'ս',t:'տ',u:'ու',v:'վ',w:'վ',x:'խ',y:'յ',z:'զ' };
      r = r.split('').map(ch => m[ch] !== undefined ? m[ch] : ch).join('');
      if (r.startsWith('ե')) r = 'է' + r.slice(1);
      return cap(r);
    }
    return cap(word);
  }

  function translitPersonName(name, lang) {
    const s = String(name == null ? '' : name);
    if (!s.trim()) return s;
    return s.replace(/[\p{L}]+/gu, w => translitWord(w, lang));
  }

  const EXCEL_DICT = {
    'Категория / Товар': { ru: 'Категория / Товар', hy: 'Կատեգորիա / Ապրանք', en: 'Category / Item' },
    'Дата / № накладной': { ru: 'Дата / № накладной', hy: 'Ամսաթիվ / Ապրանքագիր', en: 'Date / Invoice #' },
    'Накладная': { ru: 'Накладная', hy: 'Ապրանքագիր', en: 'Invoice' },
    'Адрес': { ru: 'Адрес', hy: 'Հասցե', en: 'Address' },
    'Телефон': { ru: 'Телефон', hy: 'Հեռախոս', en: 'Phone' },
    'Товар': { ru: 'Товар', hy: 'Ապրանք', en: 'Item' },
    'Категория': { ru: 'Категория', hy: 'Կատեգորիա', en: 'Category' },
    'Водитель': { ru: 'Водитель', hy: 'Վարորդ', en: 'Driver' },
    'Зона': { ru: 'Зона', hy: 'Գոտի', en: 'Zone' },
    'Город': { ru: 'Город', hy: 'Քաղաք', en: 'City' },
    'Район': { ru: 'Район', hy: 'Մարզ', en: 'Region' },
    'Кол-во (шт)': { ru: 'Кол-во (шт)', hy: 'Քանակ (հատ)', en: 'Qty (pcs)' },
    'Тариф (֏)': { ru: 'Тариф (֏)', hy: 'Սակագին (֏)', en: 'Rate (֏)' },
    'Сумма (֏)': { ru: 'Сумма (֏)', hy: 'Գումար (֏)', en: 'Amount (֏)' },
    '✏️ Вручную': { ru: '✏️ Вручную', hy: '✏️ Ձեռքով', en: '✏️ Manual' },
    'Без даты': { ru: 'Без даты', hy: 'Առանց ամսաթվի', en: 'No date' },
    'Прочее': { ru: 'Прочее', hy: 'Այլ', en: 'Other' },
    'ИТОГО': { ru: 'ИТОГО', hy: 'ԸՆԴԱՄԵՆԸ', en: 'TOTAL' }
  };

  function getCatalogI18nMap() {
    const map = {};
    const catApi = window.EB_CATALOG || window.EB_CAT || {};
    const cats = Array.isArray(catApi.CATEGORIES) ? catApi.CATEGORIES : [];
    cats.forEach(c => {
      if (!c || !Array.isArray(c.subs)) return;
      c.subs.forEach(s => {
        const key = c.ru + ' · ' + (s.shortRu || s.ru);
        map[key] = {
          hy: (c.hy || c.ru) + ' · ' + (s.hy || s.ru),
          en: (c.en || c.ru) + ' · ' + (s.en || s.ru)
        };
      });
    });
    return map;
  }

  function trExcelVal(val, lang, keepCrewCode, isPersonName) {
    if (typeof val === 'number' || val == null || val === '') return val;
    const s = String(val);
    // Коды экипажей (BB, CC, ... и любые созданные админом) всегда на латинском
    if (keepCrewCode) return s;
    if (isPersonName) return translitPersonName(s, lang);
    if (isCrewCodeToken(s)) return s;
    // «Экипаж BB (имена)» — переводим слово «Экипаж» и имена в скобках, код BB сохраняем
    const mCrew = s.match(/^Экипаж ([A-Z0-9]+)(?:\s*\(([^)]+)\))?(.*)$/);
    if (mCrew) {
      const pref = lang === 'hy' ? 'Անձնակազմ ' : (lang === 'en' ? 'Crew ' : 'Экипаж ');
      const names = mCrew[2] ? (' (' + translitPersonName(mCrew[2], lang) + ')') : '';
      const tail = mCrew[3] || '';
      const mSep = tail.match(/^(\s*·\s*)(.+)$/);
      const rest = mSep
        ? mSep[1] + ((lang !== 'ru' && window.i18nTranslateText) ? window.i18nTranslateText(mSep[2], lang) : mSep[2])
        : (tail ? ((lang !== 'ru' && window.i18nTranslateText) ? window.i18nTranslateText(tail, lang) : tail) : '');
      return pref + mCrew[1] + names + rest;
    }
    if (lang === 'ru') return s;
    const st = s.trim();
    if (s.includes('\n')) {
      const lines = s.split('\n');
      if (lines[0].trim().startsWith('№ ')) return s;
      const catMap = getCatalogI18nMap();
      return lines.map(ln => {
        const mNum = ln.match(/^(\s*\d+\)\s*)(.+)$/);
        const pref = mNum ? mNum[1] : '';
        const body = (mNum ? mNum[2] : ln).trim();
        if (EXCEL_DICT[body] && EXCEL_DICT[body][lang]) return pref + EXCEL_DICT[body][lang];
        if (catMap[body] && catMap[body][lang]) return pref + catMap[body][lang];
        return pref + ((window.i18nTranslateText ? window.i18nTranslateText(body, lang) : body));
      }).join('\n');
    }
    if (EXCEL_DICT[st] && EXCEL_DICT[st][lang]) return EXCEL_DICT[st][lang];
    if (st.startsWith('✏️ Вручную · ')) {
      return EXCEL_DICT['✏️ Вручную'][lang] + st.slice('✏️ Вручную'.length);
    }
    const catMap = getCatalogI18nMap();
    if (catMap[st] && catMap[st][lang]) return catMap[st][lang];
    if (window.i18nTranslateText) return window.i18nTranslateText(s, lang);
    return s;
  }

  const SHEET_NAMES = {
    'Итоги': { ru: 'Итоги', hy: 'Ամփոփում', en: 'Summary' },
    'Товары': { ru: 'Товары', hy: 'Ապրանքներ', en: 'Items' },
    'Накладные': { ru: 'Накладные', hy: 'Ապրանքագրեր', en: 'Invoices' }
  };

  function trSheetName(name, lang) {
    const s = String(name || 'EuroBaza');
    if (SHEET_NAMES[s]) return SHEET_NAMES[s][lang] || s;
    return trExcelVal(s, lang, false, false);
  }

  function buildDocsSheets(docsObj) {
    if (!docsObj || typeof docsObj !== 'object') return [];
    const dList = Object.keys(docsObj)
      .map(k => (docsObj[k] && typeof docsObj[k] === 'object') ? docsObj[k] : null)
      .filter(Boolean)
      .sort((a, b) => (+a.t || 0) - (+b.t || 0));
    if (!dList.length) return [];

    const catApi = window.EB_CATALOG || window.EB_CAT || {};
    const catsArr = Array.isArray(catApi.CATEGORIES) ? catApi.CATEGORIES : [];
    const ocrNames = catApi.OCR_CAT_NAMES || {};
    const getRuNm = catApi.nm || (v => (catApi.RU && catApi.RU[v]) || v);
    const normDocIt = v => Array.isArray(v) ? v.filter(Boolean) : (v && typeof v === 'object' ? Object.values(v).filter(Boolean) : []);
    const getCatLabel = cd => {
      const code = String(cd || '').trim();
      if (!code) return 'Прочее';
      const base = code.endsWith('_2') ? code.slice(0, -2) : code;
      if (ocrNames[base]) return String(ocrNames[base]);
      if (ocrNames[code]) return String(ocrNames[code]);
      const idx = base.indexOf('_');
      if (idx > 0) {
        const pk = base.slice(0, idx), sk = base.slice(idx + 1);
        const c = catsArr.find(y => y.pk === pk);
        const s = c && Array.isArray(c.subs) ? c.subs.find(y => y.sk === sk) : null;
        if (s) return (c.ru || pk) + ' · ' + (s.shortRu || s.ru || s.sk);
      }
      return getRuNm(code);
    };
    const getPrice = (cd, z) => {
      const code = String(cd || '').trim();
      if (!code) return 0;
      const isZ2 = code.endsWith('_2') || z === 2;
      const base = code.endsWith('_2') ? code.slice(0, -2) : code;
      if (typeof catApi.getTariff === 'function') {
        const t = catApi.getTariff(base);
        if (t && typeof t === 'object') {
          const p = isZ2 ? (t.p2 != null ? t.p2 : t.p1) : t.p1;
          return Number.isFinite(+p) ? +p : 0;
        }
      }
      return 0;
    };
    const dayKey = ts => {
      if (!ts) return 'unknown';
      const d = new Date(+ts);
      if (isNaN(d.getTime())) return 'unknown';
      const p = n => (n < 10 ? '0' + n : String(n));
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    };
    const fmtDay = dk => {
      if (dk === 'unknown') return 'Без даты';
      const ps = dk.split('-');
      return ps.length === 3 ? (ps[2] + '.' + ps[1] + '.' + ps[0]) : dk;
    };
    const fmtTime = ts => {
      if (!ts) return '';
      const d = new Date(+ts);
      if (isNaN(d.getTime())) return '';
      const p = n => (n < 10 ? '0' + n : String(n));
      return p(d.getHours()) + ':' + p(d.getMinutes());
    };

    // Порядок категорий строго как в листе «Итоги» (EB_CATALOG.CATEGORIES)
    const catOrderMap = {};
    catsArr.forEach((c, ci) => {
      if (!c || !Array.isArray(c.subs)) return;
      c.subs.forEach((s, si) => {
        catOrderMap[c.pk + '_' + s.sk] = ci * 100 + si;
      });
    });
    const getCatOrder = cd => {
      const code = String(cd || '').trim();
      const base = code.endsWith('_2') ? code.slice(0, -2) : code;
      return Object.prototype.hasOwnProperty.call(catOrderMap, base) ? catOrderMap[base] : 999999;
    };
    const sortDocNums = setObj => {
      if (!setObj || !setObj.size) return [];
      return Array.from(setObj).sort((a, b) => {
        const na = Number(a), nb = Number(b);
        if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
        return String(a).localeCompare(String(b), 'ru');
      });
    };
    const fmtDocList = setObj => {
      const arr = sortDocNums(setObj);
      if (!arr.length) return '—';
      return arr.map(n => '№ ' + n).join('\n');
    };

    // Лист 2: Товары (сводно по категориям в порядке «Итогов»)
    const catGroups = {};
    const manItems = {};
    let gQty = 0, gSum = 0;

    dList.forEach(x => {
      const isMan = x.m === 'man';
      const zNum = x.z === 2 ? 2 : 1;
      const zLbl = zNum === 2 ? 'Район' : 'Город';
      const dn = String(x.doc || '').trim();
      const rawIt = !isMan ? normDocIt(x.it) : [];
      if (rawIt.length) {
        rawIt.forEach(it => {
          const qty = +it.q || 0;
          if (!qty) return;
          const cCode = String(it.c || '').trim();
          const cName = getCatLabel(cCode);
          const cOrd = getCatOrder(cCode);
          const pr = getPrice(cCode, zNum);
          const sm = qty * pr;
          const iName = String(it.n || '').trim() || cName;
          if (!catGroups[cName]) catGroups[cName] = { name: cName, order: cOrd, qty: 0, sum: 0, map: {} };
          const cg = catGroups[cName];
          if (cOrd < cg.order) cg.order = cOrd;
          cg.qty += qty; cg.sum += sm;
          gQty += qty; gSum += sm;
          const mk = iName.toLowerCase() + '|' + zLbl;
          if (!cg.map[mk]) cg.map[mk] = { name: iName, zone: zLbl, qty: 0, price: pr, sum: 0, docs: new Set() };
          cg.map[mk].qty += qty;
          cg.map[mk].sum += sm;
          if (dn) cg.map[mk].docs.add(dn);
        });
      } else if (x.p && typeof x.p === 'object') {
        Object.keys(x.p).forEach(k => {
          const qty = +x.p[k] || 0;
          if (!qty) return;
          const pr = getPrice(k, k.endsWith('_2') ? 2 : zNum);
          const sm = qty * pr;
          const lbl = getCatLabel(k);
          const zl = k.endsWith('_2') ? 'Район' : (x.z === 2 ? 'Район' : 'Город');
          const mk = lbl + '|' + zl;
          if (!manItems[mk]) manItems[mk] = { name: lbl, zone: zl, qty: 0, price: pr, sum: 0 };
          manItems[mk].qty += qty;
          manItems[mk].sum += sm;
          gQty += qty; gSum += sm;
        });
      }
    });

    const itemsRows = [], itemsTypes = [], itemsLinks = [], itemsGroupKeys = [];
    const sortedCats = Object.values(catGroups).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'ru'));

    // Сначала строим Лист 3 («Накладные»), чтобы знать номера строк для гиперссылок из Листа 2
    const dayGroups = [], dayMap = {};
    dList.forEach(x => {
      const dk = dayKey(x.t);
      if (!dayMap[dk]) { dayMap[dk] = { dk, docs: [], qty: 0, sum: 0 }; dayGroups.push(dayMap[dk]); }
      dayMap[dk].docs.push(x);
      dayMap[dk].qty += (+x.qty || 0);
      dayMap[dk].sum += (+x.sum || 0);
    });

    const docRows = [], docTypes = [], docFirstRowMap = {};
    let dTotQ = 0, dTotS = 0;
    dayGroups.forEach(gr => {
      docRows.push(['📅 ' + fmtDay(gr.dk) + ' (' + gr.docs.length + ')', '', '', '', '', gr.qty, gr.sum]);
      docTypes.push('cat');
      gr.docs.forEach(x => {
        const isMan = x.m === 'man';
        const dn = String(x.doc || '').trim();
        if (!isMan && dn && !docFirstRowMap[dn]) docFirstRowMap[dn] = docRows.length + 2;
        const tm = fmtTime(x.t);
        let docLbl = isMan ? '✏️ Вручную' : ('№ ' + (dn || '—'));
        if (!isMan) {
          const addrLbl = String(x.addr || '').trim();
          const phoneLbl = String(x.phone || '').trim();
          if (addrLbl) docLbl += '\n📍 ' + addrLbl;
          if (phoneLbl) docLbl += '\n📞 ' + phoneLbl;
        }
        const drv = String(x.by || 'Водитель');
        const zNum = x.z === 2 ? 2 : 1;
        const zLbl = x.z === 2 ? 'Район' : (x.z === 1 ? 'Город' : '');
        const rawIt = !isMan ? normDocIt(x.it) : [];
        if (rawIt.length) {
          const multi = rawIt.length > 1;
          let qtyTot = 0, sumTot = 0;
          const namesArr = [], catsArr = [];
          rawIt.forEach((it, idx) => {
            const qty = +it.q || 0;
            const cName = getCatLabel(it.c);
            const pr = getPrice(it.c, zNum);
            const sm = qty * pr;
            qtyTot += qty; sumTot += sm;
            const nm = String(it.n || '').trim() || cName;
            const nmStr = (multi ? (idx + 1) + ') ' : '') + nm + (multi && qty > 1 ? ' ×' + qty : '');
            const catStr = (multi ? (idx + 1) + ') ' : '') + cName;
            namesArr.push(nmStr);
            catsArr.push(catStr);
            if (multi) {
              const nLines = Math.max(1, Math.ceil(nmStr.length / 64));
              const cLines = Math.max(1, Math.ceil(catStr.length / 32));
              for (let p = cLines; p < nLines; p++) catsArr.push('');
              for (let p = nLines; p < cLines; p++) namesArr.push('');
            }
          });
          dTotQ += qtyTot; dTotS += sumTot;
          docRows.push([docLbl, namesArr.join('\n'), catsArr.join('\n'), zLbl, drv, qtyTot, sumTot]);
          docTypes.push('');
        } else if (x.p && typeof x.p === 'object' && Object.keys(x.p).length) {
          const pKeys = Object.keys(x.p);
          const multi = pKeys.length > 1;
          let qtyTot = 0, sumTot = 0, hasZ2 = false;
          const catsArr = [];
          pKeys.forEach((k, idx) => {
            const qty = +x.p[k] || 0;
            const cName = getCatLabel(k);
            const isZ2 = k.endsWith('_2');
            if (isZ2) hasZ2 = true;
            const pr = getPrice(k, isZ2 ? 2 : zNum);
            qtyTot += qty; sumTot += qty * pr;
            catsArr.push((multi ? (idx + 1) + ') ' : '') + cName + (multi && qty > 1 ? ' ×' + qty : ''));
          });
          dTotQ += qtyTot; dTotS += sumTot;
          const joined = catsArr.join('\n');
          docRows.push([docLbl, joined, joined, hasZ2 ? 'Район' : zLbl, drv, qtyTot, sumTot]);
          docTypes.push('');
        } else {
          const qty = +x.qty || 0, sm = +x.sum || 0;
          dTotQ += qty; dTotS += sm;
          docRows.push([docLbl, '—', '—', zLbl, drv, qty, sm]);
          docTypes.push('');
        }
      });
    });

    sortedCats.forEach(cg => {
      itemsRows.push([cg.name, '', '', cg.qty, '', cg.sum]);
      itemsTypes.push('cat');
      itemsGroupKeys.push('');
      Object.values(cg.map)
        .sort((a, b) => a.name.localeCompare(b.name, 'ru') || (a.zone === 'Город' ? -1 : 1) - (b.zone === 'Город' ? -1 : 1))
        .forEach(it => {
          const docArr = sortDocNums(it.docs);
          if (!docArr.length) {
            itemsRows.push(['   ' + it.name, '—', it.zone, it.qty, it.price, it.sum]);
            itemsTypes.push('');
            itemsGroupKeys.push('');
            return;
          }
          const gKey = cg.name + '|' + it.name + '|' + it.zone;
          docArr.forEach(dn => {
            const rowIdx = itemsRows.length;
            itemsRows.push(['   ' + it.name, '№ ' + dn, it.zone, it.qty, it.price, it.sum]);
            itemsTypes.push('');
            itemsGroupKeys.push(gKey);
            if (docFirstRowMap[dn]) {
              itemsLinks.push({ r: rowIdx, c: 1, targetSheetKey: 'invoices', targetRow: docFirstRowMap[dn] });
            }
          });
        });
    });

    const manList = Object.values(manItems);
    if (manList.length) {
      const mQ = manList.reduce((a, x) => a + x.qty, 0);
      const mS = manList.reduce((a, x) => a + x.sum, 0);
      itemsRows.push(['✏️ Вручную', '', '', mQ, '', mS]);
      itemsTypes.push('cat');
      itemsGroupKeys.push('');
      manList.sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum)).forEach(it => {
        itemsRows.push(['   ' + it.name, '—', it.zone, it.qty, it.price, it.sum]);
        itemsTypes.push('');
        itemsGroupKeys.push('');
      });
    }

    const out = [];
    if (itemsRows.length) {
      out.push({
        name: 'Товары',
        headers: ['Категория / Товар', 'Накладная', 'Зона', 'Кол-во (шт)', 'Тариф (֏)', 'Сумма (֏)'],
        rows: itemsRows,
        totalRow: ['ИТОГО', '', '', gQty, '', gSum],
        rowTypes: itemsTypes,
        noTranslateCols: [0, 1],
        maxColWidths: { 0: 46, 1: 20 },
        centerCols: [2],
        docLinkCol: 1,
        mergeCols: [0, 2, 3, 4, 5],
        rowGroupKeys: itemsGroupKeys,
        blockStyle: true,
        links: itemsLinks
      });
    }
    if (docRows.length) {
      out.push({
        name: 'Накладные',
        sheetKey: 'invoices',
        headers: ['Накладная', 'Товар', 'Категория', 'Зона', 'Водитель', 'Кол-во (шт)', 'Сумма (֏)'],
        rows: docRows,
        totalRow: ['ИТОГО', '', '', '', '', dTotQ, dTotS],
        rowTypes: docTypes,
        nameCol: 4,
        noTranslateCols: [1],
        mergeCols: null,
        centerCols: [0, 3, 4, 5],
        maxColWidths: { 0: 32, 1: 68, 2: 36 },
        blockStyle: true
      });
    }
    return out;
  }

  const TableViewer = {
    buildDocsSheets,
    // Открыть модальное окно с таблицей
    open({ title, filename, headers = [], rows = [], totalRow = null, mergeFirstCol = false, rowTypes = [], nameCol = -1, mergeCols = null, sheets = null }) {
      const old = document.getElementById('tvMdl');
      if (old) {
        if (typeof old._tvClose === 'function') old._tvClose('replace');
        else old.remove();
      }
      window._tvSkipPopUntil = 0;

      const sheetDefs = (Array.isArray(sheets) && sheets.length)
        ? sheets
        : [{ name: 'Итоги', headers, rows, totalRow, mergeFirstCol, rowTypes, nameCol, mergeCols }];
      let activeIdx = 0;

      const isDesktop = !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) && !(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const baseXlsxName = String(filename || 'EuroBaza.xlsx').replace(/\.csv$/i, '.xlsx');
      let appLang = 'ru';
      try {
        const l = window.getLang ? window.getLang() : 'ru';
        if (l === 'ru' || l === 'hy' || l === 'en') appLang = l;
      } catch (e) {}
      let excelLang = 'hy';
      try {
        const savedL = localStorage.getItem('EXCEL_LANG');
        if (savedL === 'ru' || savedL === 'hy' || savedL === 'en') excelLang = savedL;
      } catch (e) {}
      const uiTitle = trExcelVal(title || 'Ведомость', appLang, false, false);

      const TV_UI = {
        ru: { rows: 'Строк:', search: '🔍 Поиск...', share: '📤 Поделиться', shareT: 'Поделиться', print: '🖨️ Напечатать', printT: 'Напечатать', dlT: 'Скачать Excel', empty: 'Ничего не найдено' },
        hy: { rows: 'Տողեր՝', search: '🔍 Որոնում...', share: '📤 Կիսվել', shareT: 'Կիսվել', print: '🖨️ Տպել', printT: 'Տպել', dlT: 'Ներբեռնել Excel', empty: 'Ոչինչ չի գտնվել' },
        en: { rows: 'Rows:', search: '🔍 Search...', share: '📤 Share', shareT: 'Share', print: '🖨️ Print', printT: 'Print', dlT: 'Download Excel', empty: 'Nothing found' }
      };
      const ui = TV_UI[appLang] || TV_UI.ru;

      const buildLocalized = (lang) => {
        const lTitle = trExcelVal(title || 'Ведомость', lang, false, false);
        const sheetKeyMap = {};
        sheetDefs.forEach((sd, i) => { if (sd && sd.sheetKey) sheetKeyMap[sd.sheetKey] = i; });
        const lSheets = sheetDefs.map(sd => {
          const sHeaders = (sd.headers || []).map(h => trExcelVal(h, lang, false, false));
          const sRowTypes = sd.rowTypes || [];
          const sMergeFirst = !!sd.mergeFirstCol;
          const sMergeCols = sd.mergeCols || null;
          const sNameCol = typeof sd.nameCol === 'number' ? sd.nameCol : -1;
          const noTr = new Set(Array.isArray(sd.noTranslateCols) ? sd.noTranslateCols : []);
          const sRows = (sd.rows || []).map((r, rIdx) => r.map((c, idx) => {
            if (noTr.has(idx) && sRowTypes[rIdx] !== 'cat') return c;
            return trExcelVal(c, lang, sMergeFirst && idx === 0, idx === sNameCol);
          }));
          const sTotal = sd.totalRow ? sd.totalRow.map(c => trExcelVal(c, lang, false, false)) : null;
          const sAllRows = [sHeaders, ...sRows, ...(sTotal ? [sTotal] : [])];
          const sLinks = Array.isArray(sd.links)
            ? sd.links.map(lk => ({
              r: lk.r,
              c: lk.c,
              targetSheetIdx: lk.targetSheetKey ? sheetKeyMap[lk.targetSheetKey] : lk.targetSheetIdx,
              targetRow: lk.targetRow
            })).filter(lk => Number.isInteger(lk.targetSheetIdx) && lk.targetRow > 0)
            : null;
          return {
            name: trSheetName(sd.name || 'EuroBaza', lang),
            sheetKey: sd.sheetKey || '',
            lHeaders: sHeaders,
            lRows: sRows,
            lTotal: sTotal,
            allRows: sAllRows,
            hasTotal: !!sTotal,
            mergeFirstCol: sMergeFirst,
            rowTypes: sRowTypes,
            mergeCols: sMergeCols,
            maxColWidths: sd.maxColWidths || null,
            centerCols: sd.centerCols || null,
            docLinkCol: typeof sd.docLinkCol === 'number' ? sd.docLinkCol : -1,
            rowGroupKeys: sd.rowGroupKeys || null,
            blockStyle: !!sd.blockStyle,
            links: sLinks
          };
        });
        const lBlob = sheetDefs.length > 1
          ? createMultiXlsxBlob(lSheets)
          : createXlsxBlob(lSheets[0].allRows, lSheets[0].hasTotal, lSheets[0].mergeFirstCol, lSheets[0].rowTypes, lSheets[0].mergeCols);
        const lName = lang === 'ru' ? baseXlsxName : baseXlsxName.replace(/\.xlsx$/i, '_' + lang.toUpperCase() + '.xlsx');
        return { lTitle, lSheets, lBlob, lName };
      };

      let loc = buildLocalized(excelLang);
      const curSh = () => loc.lSheets[activeIdx] || loc.lSheets[0];

      const prevHtmlOv = document.documentElement.style.overflow;
      const prevBodyOv = document.body.style.overflow;
      const prevBodyObs = document.body.style.overscrollBehavior;
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
      document.body.style.overscrollBehavior = 'none';

      const m = document.createElement('div');
      m.id = 'tvMdl';
      m.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:12px;touch-action:none;overscroll-behavior:contain;-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)';

      const midBtn = isDesktop
        ? `<button type="button" id="tvPrint" title="${esc(ui.printT)}" style="width:auto!important;margin:0!important;height:34px!important;padding:0 12px!important;border-radius:9px!important;background:linear-gradient(135deg,rgba(168,85,247,.26),rgba(124,58,237,.16))!important;border:1px solid rgba(192,132,252,.5)!important;color:#e9d5ff!important;font-size:12px!important;font-weight:700!important;display:inline-flex!important;align-items:center;gap:5px;cursor:pointer;white-space:nowrap;flex-shrink:0;box-shadow:none!important">${esc(ui.print)}</button>`
        : `<button type="button" id="tvShare" title="${esc(ui.shareT)}" style="width:auto!important;margin:0!important;height:34px!important;padding:0 10px!important;border-radius:9px!important;background:linear-gradient(135deg,rgba(56,189,248,.25),rgba(2,132,199,.15))!important;border:1px solid rgba(56,189,248,.5)!important;color:#7dd3fc!important;font-size:12px!important;font-weight:700!important;display:inline-flex!important;align-items:center;gap:4px;cursor:pointer;white-space:nowrap;flex-shrink:0;box-shadow:none!important">${esc(ui.share)}</button>`;

      const langSegBtn = (k, lbl) => `<button type="button" data-tvl="${k}" style="width:auto!important;margin:0!important;height:26px!important;padding:0 8px!important;border-radius:7px!important;font-size:11px!important;font-weight:800!important;cursor:pointer;border:1px solid ${excelLang === k ? 'rgba(250,204,21,.55)' : 'transparent'}!important;background:${excelLang === k ? 'rgba(250,204,21,.22)' : 'transparent'}!important;color:${excelLang === k ? '#fde047' : '#94a3b8'}!important;box-shadow:none!important">${lbl}</button>`;

      const isCat4 = sh => sh.lHeaders.length === 4 && sh.rowTypes && sh.rowTypes.length > 0;
      const isNumCol = (sh, idx) => idx > 0 && sh.lRows.some(r => r && typeof r[idx] === 'number');
      const renderThead = (sh) => `<tr style="background:#131c2e;position:sticky;top:0;z-index:2;box-shadow:0 1px 0 rgba(148,163,184,.28)">${sh.lHeaders.map((h, idx) => `<th style="padding:10px 14px;font-weight:700;color:#94a3b8;border:1px solid rgba(148,163,184,.22);white-space:nowrap;${isCat4(sh) ? (idx === 1 ? '' : (idx === 2 ? 'text-align:center;' : 'text-align:right;')) : (sh.mergeFirstCol && idx === 0 ? 'text-align:center;' : (isNumCol(sh, idx) ? 'text-align:right;' : 'text-align:left;'))}">${esc(h)}</th>`).join('')}</tr>`;
      const renderTfoot = (sh) => sh.lTotal ? `<tr style="background:#131c2e;position:sticky;bottom:0;z-index:2;border-top:2px solid rgba(250,204,21,.45);font-weight:800;color:#fde047">${sh.lTotal.map((c, idx) => `<td style="padding:10px 14px;white-space:nowrap;border:1px solid rgba(148,163,184,.22);${isCat4(sh) ? (idx === 1 ? '' : (idx === 2 ? 'text-align:center;' : 'text-align:right;')) : (isNumCol(sh, idx) ? 'text-align:right;' : 'text-align:left;')}">${esc(typeof c === 'number' ? fm(c) : c)}</td>`).join('')}</tr>` : '';
      const renderSheetTabs = () => loc.lSheets.length > 1
        ? `<div id="tvSheetTabs" style="display:flex;align-items:center;gap:6px;padding:7px 12px;background:rgba(255,255,255,.02);border-bottom:1px solid rgba(255,255,255,.06);overflow-x:auto;flex-shrink:0">${loc.lSheets.map((s, i) => `<button type="button" data-tvs="${i}" style="width:auto!important;margin:0!important;height:28px!important;padding:0 11px!important;border-radius:8px!important;font-size:11.5px!important;font-weight:700!important;white-space:nowrap;cursor:pointer;border:1px solid ${i === activeIdx ? 'rgba(52,211,153,.55)' : 'rgba(148,163,184,.2)'}!important;background:${i === activeIdx ? 'rgba(16,185,129,.2)' : 'rgba(255,255,255,.04)'}!important;color:${i === activeIdx ? '#6ee7b7' : '#94a3b8'}!important;box-shadow:none!important">${esc(s.name)}</button>`).join('')}</div>`
        : '';

      const sh0 = curSh();
      m.innerHTML = `
        <div class="tv-box" data-no-i18n="1" style="max-width:min(94vw,1180px);width:100%;height:min(88dvh,760px);display:flex;flex-direction:column;padding:0;overflow:hidden;border-radius:18px;background:#0d131f;border:1px solid rgba(255,255,255,.16);box-shadow:0 18px 45px rgba(0,0,0,.75);animation:cmIn .16s ease-out">
          <div class="tv-hd" style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;background:rgba(255,255,255,.03);border-bottom:1px solid rgba(255,255,255,.08);flex-shrink:0">
            <div style="min-width:0;flex:1">
              <div id="tvTitle" style="font-size:13.5px;font-weight:800;color:#f8fafc;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word">📊 ${esc(uiTitle)}</div>
              <div style="font-size:11.5px;color:#94a3b8;margin-top:2px"><span id="tvRowsLbl">${esc(ui.rows)}</span> <b id="tvRowCount">${sh0.lRows.length}</b></div>
            </div>
            <div id="tvLangBar" style="display:inline-flex;align-items:center;gap:2px;padding:3px;border-radius:10px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);flex-shrink:0">
              ${langSegBtn('ru', 'RU')}${langSegBtn('hy', 'HY')}${langSegBtn('en', 'EN')}
            </div>
            <button type="button" id="tvClose" style="width:32px!important;height:32px!important;margin:0!important;padding:0!important;background:transparent!important;border:none!important;color:#94a3b8!important;font-size:18px!important;cursor:pointer;display:flex!important;align-items:center;justify-content:center;border-radius:8px;box-shadow:none!important;flex-shrink:0">✕</button>
          </div>

          ${renderSheetTabs()}

          <div class="tv-bar" style="display:flex;align-items:center;gap:8px;padding:8px 12px;background:rgba(0,0,0,.15);border-bottom:1px solid rgba(255,255,255,.06);flex-shrink:0;box-sizing:border-box">
            <div style="position:relative;flex:1 1 auto;min-width:0;display:flex;align-items:center">
              <input type="text" id="tvSearch" placeholder="${esc(ui.search)}" style="width:100%;min-width:0;height:34px;margin:0;padding:0 32px 0 10px;border-radius:9px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:#f8fafc;font-size:12.5px;outline:none;box-sizing:border-box">
              <button type="button" id="tvSearchClr" aria-label="Очистить" style="display:none;position:absolute;right:4px;top:50%;transform:translateY(-50%);width:26px!important;height:26px!important;margin:0!important;padding:0!important;border-radius:7px!important;background:rgba(148,163,184,.18)!important;border:none!important;color:#cbd5e1!important;font-size:13px!important;font-weight:800!important;align-items:center;justify-content:center;cursor:pointer;box-shadow:none!important">✕</button>
            </div>
            ${midBtn}
            <button type="button" id="tvDownload" title="${esc(ui.dlT)}" style="width:auto!important;margin:0!important;height:34px!important;padding:0 10px!important;border-radius:9px!important;background:rgba(16,185,129,.18)!important;border:1px solid rgba(52,211,153,.45)!important;color:#6ee7b7!important;font-size:12px!important;font-weight:700!important;display:inline-flex!important;align-items:center;gap:4px;cursor:pointer;white-space:nowrap;flex-shrink:0;box-shadow:none!important">
              📥 Excel
            </button>
          </div>

          <div class="tv-scroll" style="flex:1;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:0;max-width:100%;min-width:0;touch-action:pan-x pan-y">
            <table id="tvTable" style="width:max-content;min-width:100%;border-collapse:collapse;font-size:12px;line-height:1.35;text-align:left">
              <thead id="tvThead">${renderThead(sh0)}</thead>
              <tbody id="tvTbody">${this.renderRowsHtml(sh0.lRows, sh0.mergeFirstCol, sh0.rowTypes, sh0.lHeaders.length, sh0.mergeCols, ui.empty, sh0.docLinkCol, sh0.centerCols, sh0.rowGroupKeys)}</tbody>
              <tfoot id="tvTfoot">${renderTfoot(sh0)}</tfoot>
            </table>
          </div>
        </div>
      `;

      document.body.appendChild(m);

      let closed = false;
      const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
      const close = (src) => {
        if (closed) return;
        closed = true;
        document.documentElement.style.overflow = prevHtmlOv;
        document.body.style.overflow = prevBodyOv;
        document.body.style.overscrollBehavior = prevBodyObs;
        document.removeEventListener('keydown', onKey);
        m.remove();
        if (src !== 'pop' && src !== 'replace') {
          if (window.NavBack) window.NavBack.remove('tvMdl');
        }
      };
      m._tvClose = close;
      if (window.NavBack) {
        window.NavBack.push('tvMdl', () => close('pop'), { isOpen: () => !!document.getElementById('tvMdl') });
      }
      m.addEventListener('touchmove', e => {
        if (!e.target.closest('.tv-scroll')) e.preventDefault();
      }, { passive: false });
      document.addEventListener('keydown', onKey);
      document.getElementById('tvClose').onclick = () => close();
      m.onclick = e => { if (e.target === m) close(); };

      const searchInp = document.getElementById('tvSearch');
      const searchClr = document.getElementById('tvSearchClr');
      const tbody = document.getElementById('tvTbody');
      const countEl = document.getElementById('tvRowCount');

      const applySearch = () => {
        if (searchClr) searchClr.style.display = (searchInp.value || '').length ? 'flex' : 'none';
        const sh = curSh();
        const q = (searchInp.value || '').trim().toLowerCase();
        if (!q) {
          tbody.innerHTML = this.renderRowsHtml(sh.lRows, sh.mergeFirstCol, sh.rowTypes, sh.lHeaders.length, sh.mergeCols, ui.empty, sh.docLinkCol, sh.centerCols, sh.rowGroupKeys);
          countEl.textContent = sh.lRows.length;
          return;
        }
        const filtered = [], fTypes = [], fGroupKeys = [];
        sh.lRows.forEach((r, idx) => {
          if (r.some(cell => String(cell == null ? '' : cell).toLowerCase().includes(q))) {
            filtered.push(r);
            fTypes.push(sh.rowTypes[idx] || '');
            if (sh.rowGroupKeys) fGroupKeys.push(sh.rowGroupKeys[idx] || '');
          }
        });
        tbody.innerHTML = this.renderRowsHtml(filtered, sh.mergeFirstCol, fTypes, sh.lHeaders.length, sh.mergeCols, ui.empty, sh.docLinkCol, sh.centerCols, sh.rowGroupKeys ? fGroupKeys : null);
        countEl.textContent = filtered.length;
      };

      // Клик по номеру накладной на листе «Товары» → открывает лист «Накладные» с фильтром по этому номеру
      tbody.onclick = e => {
        const btn = e.target.closest('button[data-tvdoc]');
        if (!btn) return;
        const docNum = btn.dataset.tvdoc;
        if (!docNum) return;
        const invIdx = loc.lSheets.findIndex(s => s.sheetKey === 'invoices');
        if (invIdx < 0) return;
        activeIdx = invIdx;
        searchInp.value = docNum;
        renderActiveSheet();
      };

      const renderActiveSheet = () => {
        const sh = curSh();
        const th = document.getElementById('tvThead');
        if (th) th.innerHTML = renderThead(sh);
        const tf = document.getElementById('tvTfoot');
        if (tf) tf.innerHTML = renderTfoot(sh);
        const tabsEl = document.getElementById('tvSheetTabs');
        if (tabsEl) {
          tabsEl.querySelectorAll('button[data-tvs]').forEach(x => {
            const on = +x.dataset.tvs === activeIdx;
            x.style.borderColor = on ? 'rgba(52,211,153,.55)' : 'rgba(148,163,184,.2)';
            x.style.background = on ? 'rgba(16,185,129,.2)' : 'rgba(255,255,255,.04)';
            x.style.color = on ? '#6ee7b7' : '#94a3b8';
            x.textContent = (loc.lSheets[+x.dataset.tvs] || {}).name || x.textContent;
          });
        }
        applySearch();
        const sc = m.querySelector('.tv-scroll');
        if (sc) sc.scrollTop = 0;
      };

      const tabsBar = document.getElementById('tvSheetTabs');
      if (tabsBar) {
        tabsBar.onclick = e => {
          const b = e.target.closest('button[data-tvs]');
          if (!b) return;
          const ni = +b.dataset.tvs;
          if (!Number.isInteger(ni) || ni === activeIdx || !loc.lSheets[ni]) return;
          activeIdx = ni;
          renderActiveSheet();
        };
      }

      // Переключатель языка Excel-файла и предпросмотра таблицы (RU / HY / EN)
      const langBar = document.getElementById('tvLangBar');
      if (langBar) {
        langBar.onclick = e => {
          const b = e.target.closest('button[data-tvl]');
          if (!b) return;
          const nl = b.dataset.tvl;
          if (!nl || nl === excelLang) return;
          excelLang = nl;
          try { localStorage.setItem('EXCEL_LANG', excelLang); } catch (e) {}
          loc = buildLocalized(excelLang);
          langBar.querySelectorAll('button[data-tvl]').forEach(x => {
            const on = x.dataset.tvl === excelLang;
            x.style.borderColor = on ? 'rgba(250,204,21,.55)' : 'transparent';
            x.style.background = on ? 'rgba(250,204,21,.22)' : 'transparent';
            x.style.color = on ? '#fde047' : '#94a3b8';
          });
          renderActiveSheet();
        };
      }

      // Печать (на ПК)
      const printBtn = document.getElementById('tvPrint');
      if (printBtn) {
        printBtn.onclick = () => {
          const sh = curSh();
          const pTitle = loc.lSheets.length > 1 ? (loc.lTitle + ' · ' + sh.name) : loc.lTitle;
          printTable({ title: pTitle, headers: sh.lHeaders, rows: sh.lRows, totalRow: sh.lTotal, mergeFirstCol: sh.mergeFirstCol, rowTypes: sh.rowTypes, mergeCols: sh.mergeCols, lang: excelLang });
        };
      }

      // Поделиться (на мобильном)
      const shareBtn = document.getElementById('tvShare');
      if (shareBtn) {
        let sharing = false;
        shareBtn.onclick = () => {
          if (sharing) return;
          sharing = true;
          shareFile(loc.lBlob, loc.lName, loc.lTitle, curSh().allRows).then(res => {
            if (res === 'unsupported') {
              tvToast('Системное меню «Поделиться» недоступно в этом браузере', true);
            } else if (typeof res === 'string' && res.startsWith('error:')) {
              tvToast('Не удалось поделиться: ' + res.slice(6), true);
            }
          }).finally(() => {
            sharing = false;
          });
        };
      }

      // Скачать Excel (.xlsx)
      document.getElementById('tvDownload').onclick = () => {
        downloadBlob(loc.lBlob, loc.lName);
        tvToast('Файл Excel скачан');
      };

      // Живой поиск
      searchInp.oninput = applySearch;
      if (searchClr) searchClr.onclick = () => { searchInp.value = ''; applySearch(); };
    },

    // Отрисовка строк таблицы
    renderRowsHtml(rows, mergeFirstCol = false, rowTypes = [], colSpan = 10, mergeCols = null, emptyText = 'Ничего не найдено', docLinkCol = -1, centerCols = null, rowGroupKeys = null) {
      if (!rows.length) {
        return `<tr><td colspan="${Math.max(1, colSpan || 10)}" style="padding:28px 12px;text-align:center;color:#64748b">${esc(emptyText)}</td></tr>`;
      }
      const isCatalog = rowTypes && rowTypes.some(Boolean) && colSpan === 4;
      const mColSet = new Set(Array.isArray(mergeCols) && mergeCols.length ? mergeCols : (mergeFirstCol ? [0] : []));
      const centerSet = new Set(Array.isArray(centerCols) ? centerCols : []);
      const spans = new Array(rows.length).fill(1);
      const blockZebra = new Array(rows.length).fill(false);
      const blockStart = new Array(rows.length).fill(true);
      const blockEnd = new Array(rows.length).fill(true);
      if (mColSet.size) {
        const keyOf = idx => (rowGroupKeys ? String(rowGroupKeys[idx] || '') : String((rows[idx] && rows[idx][0]) || ''));
        let i = 0;
        while (i < rows.length) {
          if ((rowTypes[i] || '') === 'cat') { i++; continue; }
          const v = keyOf(i);
          let j = i;
          while (j + 1 < rows.length && (rowTypes[j + 1] || '') !== 'cat' && keyOf(j + 1) === v) j++;
          if (v && j > i) {
            spans[i] = j - i + 1;
            for (let k = i + 1; k <= j; k++) spans[k] = 0;
          }
          i = j + 1;
        }
        const blockIdOf = new Array(rows.length).fill(-1);
        let bIdx = -1, prevK = null;
        for (let r = 0; r < rows.length; r++) {
          if ((rowTypes[r] || '') === 'cat') { prevK = null; bIdx = -1; continue; }
          const k = keyOf(r);
          if (!k || k !== prevK) { bIdx++; prevK = k; }
          blockIdOf[r] = bIdx;
          blockZebra[r] = (bIdx % 2 === 1);
        }
        for (let r = 0; r < rows.length; r++) {
          if ((rowTypes[r] || '') === 'cat') { blockStart[r] = true; blockEnd[r] = true; continue; }
          blockStart[r] = (r === 0) || ((rowTypes[r - 1] || '') === 'cat') || (blockIdOf[r - 1] !== blockIdOf[r]);
          blockEnd[r] = (r === rows.length - 1) || ((rowTypes[r + 1] || '') === 'cat') || (blockIdOf[r + 1] !== blockIdOf[r]);
        }
      } else {
        for (let r = 0; r < rows.length; r++) blockZebra[r] = (r % 2 === 1);
      }
      return rows.map((r, rIdx) => {
        const rt = rowTypes[rIdx] || '';
        const rowBorder = blockEnd[rIdx] ? 'border-bottom:1px solid rgba(148,163,184,.35);' : '';
        const bg = rt === 'cat'
          ? 'background:rgba(16,185,129,.16);border-top:1px solid rgba(52,211,153,.32);border-bottom:1px solid rgba(52,211,153,.22);'
          : (rt === 'hi'
            ? 'background:rgba(56,189,248,.07);border-bottom:1px solid rgba(255,255,255,.06);'
            : (blockZebra[rIdx] ? 'background:rgba(255,255,255,.04);' + rowBorder : rowBorder));
        return `
          <tr style="${bg}">
            ${r.map((c, idx) => {
              if (mColSet.has(idx) && rt !== 'cat') {
                if (spans[rIdx] === 0) return '';
                if (idx === 0) {
                  if (docLinkCol >= 0) {
                    return `<td rowspan="${spans[rIdx]}" style="padding:9px 14px;max-width:240px;white-space:normal;word-break:break-word;text-align:left;vertical-align:middle;color:#cbd5e1;border:1px solid rgba(148,163,184,.2)">${esc(c)}</td>`;
                  }
                  const cStr = String(c == null ? '' : c);
                  if (cStr.includes('\n')) {
                    const lines = cStr.split('\n');
                    const headHtml = `<div style="font-weight:800;color:#38bdf8;font-size:12px">${esc(lines[0])}</div>`;
                    const subHtml = lines.slice(1).map(ln => `<div style="font-size:10px;font-weight:500;line-height:1.25;margin-top:2px;color:${ln.includes('📞') ? '#93c5fd' : '#94a3b8'}">${esc(ln)}</div>`).join('');
                    return `<td rowspan="${spans[rIdx]}" style="padding:8px 12px;max-width:210px;white-space:normal;word-break:break-word;text-align:center;vertical-align:middle;border:1px solid rgba(148,163,184,.22)">${headHtml}${subHtml}</td>`;
                  }
                  return `<td rowspan="${spans[rIdx]}" style="padding:9px 14px;white-space:nowrap;text-align:center;vertical-align:middle;font-weight:800;color:#38bdf8;border:1px solid rgba(148,163,184,.22)">${esc(c)}</td>`;
                }
                const isMNum = typeof c === 'number';
                const txtM = isMNum ? fm(c) : String(c == null ? '' : c);
                if (!isMNum && txtM.length > 22) {
                  return `<td rowspan="${spans[rIdx]}" style="padding:9px 14px;max-width:240px;white-space:normal;word-break:break-word;text-align:left;vertical-align:middle;font-weight:500;color:#cbd5e1;border:1px solid rgba(148,163,184,.22)">${esc(txtM)}</td>`;
                }
                return `<td rowspan="${spans[rIdx]}" style="padding:9px 14px;white-space:nowrap;text-align:${isMNum ? 'right' : 'center'};vertical-align:middle;border:1px solid rgba(148,163,184,.22);${isMNum && idx === r.length - 1 ? 'font-weight:800;color:#fde047;' : 'font-weight:700;color:#f8fafc;'}">${esc(txtM)}</td>`;
              }
              const s = String(c == null ? '' : c);
              if (s === '✕') {
                return `<td style="padding:9px 14px;white-space:nowrap;text-align:center;font-weight:800;color:#fca5a5;background:rgba(239,68,68,.26);border:1px solid rgba(148,163,184,.22)">✕</td>`;
              }
              if (s === '✓') {
                return `<td style="padding:9px 14px;white-space:nowrap;text-align:center;font-weight:800;color:#6ee7b7;background:rgba(16,185,129,.26);border:1px solid rgba(148,163,184,.22)">✓</td>`;
              }
              if (s === 'В' || s === 'Հ' || s === 'Off') {
                return `<td style="padding:9px 14px;white-space:nowrap;text-align:center;font-weight:700;color:#fbbf24;background:rgba(245,158,11,.12);border:1px solid rgba(148,163,184,.22)">${esc(s)}</td>`;
              }
              const txt = typeof c === 'number' ? fm(c) : s;
              if (isCatalog) {
                const al = idx === 1 ? '' : (idx === 2 ? 'text-align:center;' : 'text-align:right;');
                const col = rt === 'cat'
                  ? (idx === 3 && typeof c === 'number' ? 'color:#fde047;font-weight:800;' : 'color:#6ee7b7;font-weight:800;')
                  : (rt === 'hi'
                    ? (idx === 3 ? 'color:#fde047;font-weight:800;' : (idx === 2 ? 'color:#7dd3fc;font-weight:800;' : 'color:#f8fafc;font-weight:600;'))
                    : (idx === 0 ? 'color:#64748b;' : 'color:#94a3b8;'));
                return `<td style="padding:7px 12px;white-space:nowrap;border:1px solid rgba(148,163,184,.2);${al}${col}">${esc(txt)}</td>`;
              }
              const isNum = typeof c === 'number';
              if (idx === docLinkCol && rt !== 'cat' && typeof c === 'string' && c.includes('№ ')) {
                const rawNums = c.split(/[\n,]+/).map(s => s.replace(/^№\s*/, '').trim()).filter(Boolean);
                const linksHtml = rawNums.map(num => `<button type="button" data-tvdoc="${esc(num)}" style="background:none!important;border:none!important;padding:0!important;margin:0!important;color:#60a5fa!important;text-decoration:underline;font:inherit;font-weight:700;cursor:pointer;display:inline;width:auto!important;box-shadow:none!important">${esc('№ ' + num)}</button>`).join('<br>');
                return `<td style="padding:9px 12px;white-space:nowrap;vertical-align:middle;border:1px solid rgba(148,163,184,.2);text-align:left">${linksHtml}</td>`;
              }
              if (idx === 0 && centerSet.has(0) && docLinkCol < 0 && rt !== 'cat') {
                const cStr = String(c == null ? '' : c);
                if (cStr.includes('\n')) {
                  const lines = cStr.split('\n');
                  const headHtml = `<div style="font-weight:800;color:#38bdf8;font-size:12px">${esc(lines[0])}</div>`;
                  const subHtml = lines.slice(1).map(ln => `<div style="font-size:10px;font-weight:500;line-height:1.25;margin-top:2px;color:${ln.includes('📞') ? '#93c5fd' : '#94a3b8'}">${esc(ln)}</div>`).join('');
                  return `<td style="padding:8px 12px;max-width:210px;white-space:normal;word-break:break-word;text-align:center;vertical-align:middle;border:1px solid rgba(148,163,184,.22)">${headHtml}${subHtml}</td>`;
                }
                return `<td style="padding:9px 14px;white-space:nowrap;text-align:center;vertical-align:middle;font-weight:800;color:#38bdf8;border:1px solid rgba(148,163,184,.22)">${esc(cStr)}</td>`;
              }
              const isCtr = centerSet.has(idx) && rt !== 'cat';
              const isNumList = !isNum && /(?:^|\n)\d+\)\s/.test(s);
              const wrapSt = (!isNum && !isCtr && !isNumList && rt !== 'cat') ? 'max-width:240px;white-space:normal;word-break:break-word;' : 'white-space:nowrap;';
              const hBorders = (mColSet.size && rt === '')
                ? ((blockStart[rIdx] ? 'border-top:1px solid rgba(148,163,184,.2);' : 'border-top:none;') + (blockEnd[rIdx] ? 'border-bottom:1.5px solid rgba(148,163,184,.35);' : 'border-bottom:none;'))
                : 'border-top:1px solid rgba(148,163,184,.2);border-bottom:1px solid rgba(148,163,184,.2);';
              const cellHtml = isNum
                ? esc(fm(c))
                : (isNumList
                  ? s.split('\n').map((ln, li) => {
                    const stGap = (li > 0 && /^\d+\)\s/.test(ln)) ? 'margin-top:4px;' : '';
                    const inner = ln.replace(/^(\d+\)\s)(.*)$/, (all, n, rest) => `<b style="color:#38bdf8">${esc(n)}</b>${esc(rest)}`).replace(/^(?!<b style="color:#38bdf8">)(.*)$/, all => esc(all));
                    return `<div style="${stGap}line-height:1.3">${inner}</div>`;
                  }).join('')
                  : esc(s).replace(/\n/g, '<br>'));
              return `<td style="padding:9px 14px;${wrapSt}vertical-align:middle;color:#cbd5e1;border-left:1px solid rgba(148,163,184,.2);border-right:1px solid rgba(148,163,184,.2);${hBorders}${isCtr ? 'text-align:center;' : (isNum ? 'text-align:right;' : 'text-align:left;')}${rt === 'cat' ? 'font-weight:800;color:#6ee7b7;' : (isNum && idx === r.length - 1 ? 'font-weight:800;color:#fde047;' : (isNum ? 'font-weight:700;color:#f8fafc;' : ''))}">${cellHtml}</td>`;
            }).join('')}
          </tr>
        `;
      }).join('');
    },
    _test: { makeZip, createXlsxBlob, createMultiXlsxBlob, sanitizeSheetName, buildDocsSheets, trExcelVal, translitPersonName, printTable }
  };

  window.TableViewer = TableViewer;
})();

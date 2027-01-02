// LocksMitch app: logic without DOM. Tested in Node (core.test.js), used in the browser as window.LMCore.
(function () {
  'use strict';
  const C = {};

  /** Bot answer text → object. Apps Script sometimes answers with an HTML page (redirect, error): that is "no answer", not a crash. */
  C.parseResponse = function (text) {
    try {
      const o = JSON.parse(String(text || ''));
      if (!o || typeof o !== 'object') return { ok: false, error: 'Bot did not answer' };
      return o;
    } catch (e) { return { ok: false, error: 'Bot did not answer' }; }
  };
  C.isUnauthorized = function (resp) { return !!resp && resp.ok === false && resp.error === 'unauthorized'; };

  /** Scheduled for today and not done yet: visitDay from bot v412 (Dima 2026-12-29: today's appointments on top, highlighted). Pure. */
  C.isTodayVisit = function (L, today) { return !!(L && L.visitDay && L.visitDay === (today || C.currentDay()) && /^(scheduled|parts)$/.test(L.statusKey)); };
  /** Urgent first, then today's appointments by time (no time last), then newest date, then higher number. Stable. */
  C.sortLeads = function (leads, today) {
    today = today || C.currentDay();
    const tv = function (L) { return C.isTodayVisit(L, today) ? 1 : 0; }, tm = function (L) { return L.visitMin === null || L.visitMin === undefined ? 1440 : L.visitMin; };
    return (leads || []).slice().sort(function (a, b) {
      return ((b.urgent ? 1 : 0) - (a.urgent ? 1 : 0)) || (tv(b) - tv(a)) || (tv(a) && tv(b) ? tm(a) - tm(b) : 0) || String(b.date || '').localeCompare(String(a.date || '')) || ((b.num || 0) - (a.num || 0));
    });
  };

  const digits10 = function (p) { const d = String(p || '').replace(/\D/g, ''); return d.length === 11 && d[0] === '1' ? d.slice(1) : d.length === 10 ? d : ''; };
  C.telUrl = function (phone) { const d = digits10(phone); return d ? 'tel:+1' + d : ''; };
  C.smsUrl = function (phone) { const d = digits10(phone); return d ? 'sms:+1' + d : ''; };
  // Google Maps: the https link works everywhere (Android opens the app); on iPhone the app is opened by its own scheme.
  C.mapsUrl = function (address) { const a = String(address || '').trim(); return a ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(a) + '&travelmode=driving' : ''; };
  C.gmapsAppUrl = function (address) { const a = String(address || '').trim(); return a ? 'comgooglemaps://?daddr=' + encodeURIComponent(a) + '&directionsmode=driving' : ''; };

  C.fmtMoney = function (n) { const v = Number(n) || 0; return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  C.fmtMiles = function (n) { return n === null || n === undefined || n === '' || isNaN(Number(n)) ? '' : (Math.round(Number(n) * 10) / 10) + ' mi'; };
  C.invoiceTotal = function (lines) {
    return Math.round((lines || []).reduce(function (s, L) { return s + (Number(L.qty) || 1) * (Number(L.price) || 0); }, 0) * 100) / 100;
  };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  C.monthLabel = function (ym) { const m = /^(\d{4})-(\d{2})$/.exec(String(ym || '')); return m ? MONTHS[Number(m[2]) - 1] + ' ' + m[1] : ''; };
  C.shiftMonth = function (ym, delta) { const m = /^(\d{4})-(\d{2})$/.exec(String(ym || '')); if (!m) return ''; let y = Number(m[1]), mo = Number(m[2]) - 1 + delta; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12; return y + '-' + ('0' + (mo + 1)).slice(-2); };
  C.currentMonth = function (d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); };
  // Money "Today" tab (Dima 2026-11-16): one day at a time, 'YYYY-MM-DD' in local time. Pure.
  const ymdOf = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  C.currentDay = function (d) { return ymdOf(d || new Date()); };
  C.shiftDay = function (ymd, delta) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '')); return m ? ymdOf(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta)) : ''; };
  // Неделя Mon–Sun (вкладка Week, Дима 2026-11-21). Pure.
  C.weekStart = function (ymd) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '')); if (!m) return ''; const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])); return C.shiftDay(ymd, -((d.getDay() + 6) % 7)); };
  C.weekLabel = function (mon, now) {
    const cur = C.weekStart(C.currentDay(now || new Date())); if (mon === cur) return 'This week'; if (mon === C.shiftDay(cur, -7)) return 'Last week';
    const end = C.shiftDay(mon, 6), part = function (ymd, withMonth) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd); return (withMonth ? MONTHS[Number(m[2]) - 1].slice(0, 3) + ' ' : '') + Number(m[3]); };
    if (!end) return '';
    const yr = mon.slice(0, 4) !== end.slice(0, 4) || mon.slice(0, 4) !== cur.slice(0, 4);
    return part(mon, true) + (yr ? ', ' + mon.slice(0, 4) : '') + ' \u2013 ' + part(end, mon.slice(5, 7) !== end.slice(5, 7) || yr) + (yr ? ', ' + end.slice(0, 4) : '');
  };
  // Свой диапазон дат (вкладка Range, Дима 2026-12-21). Pure.
  C.rangeNorm = function (from, to, now) {
    const today = C.currentDay(now || new Date()), ok = function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')); };
    let a = ok(from) ? from : today.slice(0, 8) + '01', b = ok(to) ? to : today;
    if (a > b) { const t = a; a = b; b = t; }
    if (b > today) b = today; if (a > today) a = today;
    return { from: a, to: b };
  };
  C.rangeLabel = function (from, to, now) {
    const cur = C.currentDay(now || new Date()).slice(0, 4), yr = from.slice(0, 4) !== cur || to.slice(0, 4) !== cur;
    const part = function (ymd, withMonth) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd); return m ? (withMonth ? MONTHS[Number(m[2]) - 1].slice(0, 3) + ' ' : '') + Number(m[3]) : ''; };
    if (from === to) return part(from, true) + (yr ? ', ' + from.slice(0, 4) : '');
    return part(from, true) + (yr ? ', ' + from.slice(0, 4) : '') + ' \u2013 ' + part(to, from.slice(5, 7) !== to.slice(5, 7) || yr) + (yr ? ', ' + to.slice(0, 4) : '');
  };
  C.dayLabel = function (ymd, now) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '')); if (!m) return '';
    const today = C.currentDay(now || new Date());
    if (ymd === today) return 'Today'; if (ymd === C.shiftDay(today, -1)) return 'Yesterday';
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()] + ' ' + (d.getMonth() + 1) + '/' + d.getDate() + (m[1] === today.slice(0, 4) ? '' : '/' + m[1]);
  };
  /** One uncashed check in the Money card: '#35 · car · service · Mon 11/16'. Pure. */
  C.checkLine = function (c, now) { return [c.num ? '#' + c.num : '', c.title || 'Check', C.dayLabel(c.date, now)].filter(Boolean).join(' · '); };
  C.daySummary = function (recent, miles, incomes) {
    const n = incomes ? incomes.length : (recent || []).filter(function (o) { return o.kind === 'income'; }).length;
    return [n ? n + (n === 1 ? ' payment' : ' payments') : 'No payments yet', Number(miles) > 0 ? C.fmtMiles(miles) : ''].filter(Boolean).join(' · ');
  };
  // Тап по доходу (Дима 2026-12-21): каждая оплата строкой «машина · услуга» и сумма, от первой работы к последней. Pure.
  C.incomeList = function (m, withDate) {
    if (!m) return [];
    const src = m.incomes ? m.incomes : (m.recent || []).filter(function (o) { return o.kind === 'income'; }).slice().reverse();
    return src.map(function (o) {
      const d = /^\d{4}-(\d{2})-(\d{2})$/.exec(o.date || ''), x = { when: withDate && d ? d[1] + '/' + d[2] : '', title: o.title || 'Income', amount: Number(o.amount) || 0 };
      // Дима 2026-12-30: одна работа, несколько оплат (cash + Zelle) одной строкой; доля коллеге за лид → «чистыми» зелёным (бот v415)
      if (o.pays && o.pays.length > 1) x.pays = o.pays.map(function (p) { return p.method + ' ' + C.fmtMoney(p.amount); }).join(' + ');
      if (Number(o.share) > 0) { x.share = Number(o.share); x.net = Number(o.net); }
      return x;
    });
  };
  // Тап по расходам (Дима 2026-12-31): куда потрачено за период, от первой траты к последней; под строкой категория и заметка. Pure.
  C.expenseList = function (m, withDate) {
    if (!m) return [];
    const src = m.expenseItems ? m.expenseItems : (m.recent || []).filter(function (o) { return o.kind === 'expense'; }).slice().reverse();
    return src.map(function (o) {
      const d = /^\d{4}-(\d{2})-(\d{2})$/.exec(o.date || ''), note = String(o.note || ''), title = o.title || 'Expense';
      return { when: withDate && d ? d[1] + '/' + d[2] : '', title: title, sub: [o.cat || '', note === title ? '' : note].filter(Boolean).join(' · '), amount: Number(o.amount) || 0 };
    });
  };
  /** Expense totals by category, biggest first; [] when there is only one category. Pure. */
  C.expenseCats = function (m) {
    const by = {}, order = [];
    ((m && m.expenseItems) || []).forEach(function (o) { const k = o.cat || 'Other'; if (!(k in by)) { by[k] = 0; order.push(k); } by[k] += Number(o.amount) || 0; });
    if (order.length < 2) return [];
    return order.map(function (k) { return { cat: k, amount: Math.round(by[k] * 100) / 100 }; }).sort(function (a, b) { return b.amount - a.amount; });
  };
  /** Money screen numbers without colleague shares (bot v416 `shares`): income − shares, expenses − shares; profit unchanged. Pure. */
  C.moneyShown = function (m) {
    const sh = Math.max(0, Number(m && m.shares) || 0), ow = Math.max(0, Number(m && m.sharesOwed) || 0), r = function (n) { return Math.round(n * 100) / 100; };
    // ow: доля Keyhub посчитана, но ещё не отправлена (бот v431): её нет в расходах, поэтому минус и из Earned, и из прибыли
    return { income: r((Number(m && m.income) || 0) - sh - ow), expenses: r(Math.max(0, (Number(m && m.expenses) || 0) - sh)), shares: sh, owed: ow, profit: r((Number(m && m.profit) || 0) - ow) };
  };
  /** Под Earned: «$308.62 to colleagues (≈$208.62 not sent yet)». Pure. */
  C.colleagueNote = function (m) {
    const sh = Math.max(0, Number(m && m.shares) || 0), ow = Math.max(0, Number(m && m.sharesOwed) || 0);
    if (!(sh + ow > 0)) return '';
    return C.fmtMoney(Math.round((sh + ow) * 100) / 100) + ' to colleagues' + (ow > 0 ? ' (≈' + C.fmtMoney(ow) + ' not sent yet)' : '');
  };
  /** Строка доли в окне Income: отправлено / ещё не отправлено. Pure. */
  C.incomeShareLabel = function (x) {
    const sh = Number(x && x.share) || 0, ow = Number(x && x.owed) || 0; if (!(sh > 0)) return '';
    return 'Colleague share −' + (x.est ? '≈' : '') + C.fmtMoney(sh) + (ow > 0 ? ' · ' + (Math.abs(ow - sh) < 0.005 ? '' : C.fmtMoney(ow) + ' ') + 'not sent yet' : '');
  };
  /** Total kept after colleague shares, or null when no line has a share. Pure. */
  C.incomeNet = function (list, total) {
    const sh = (list || []).reduce(function (s, x) { return s + (Number(x.share) || 0); }, 0);
    return sh > 0 ? Math.round((Number(total) - sh) * 100) / 100 : null;
  };
  // Ключ по работе (Дима 2026-11-16): бот угадывает ключ и цену, Дима правит только ошибки. Pure.
  C.jobKeyLine = function (j) {
    if (!j || !j.key) return 'No key' + (j && j.why ? ' · ' + j.why : '');
    const kit = (j.kit || []).map(function (x) { return ' + ' + (/chip/i.test(x.name) ? 'chip' : /blade/i.test(x.name) ? 'blade' : x.name) + ' ' + (x.est ? '~' : '') + C.fmtMoney(x.unit); }).join('');
    const keyEst = j.keyEst !== undefined ? j.keyEst : j.est;   // est у работы учитывает и мелочь; keyEst — только сам ключ (бот v274)
    return j.key + ' · ' + (keyEst ? '~' : '') + C.fmtMoney(j.unit) + kit + (j.qty > 1 ? ' × ' + j.qty : '');
  };
  // Несколько ключей на работу (бот v288, Дима 2026-11-20, #55): по строке на ключ. Pure.
  C.jobKeyLines = function (j) {
    const K = (j && j.keys) || [];
    if (K.length < 2) return [C.jobKeyLine(j)];
    return K.map(function (k) { return C.jobKeyLine({ key: k.name, unit: k.unit, qty: k.qty, keyEst: !!k.est, kit: k.kit || [] }); });
  };
  C.savedKeyLine = function (k) { return k.name + ' · ' + (k.est ? '~' : '') + C.fmtMoney(k.unit) + (k.qty > 1 ? ' × ' + k.qty : '') + (k.off > 0 ? ' · from stock' : ''); };
  C.jobsSummary = function (t) { t = t || {}; return 'Paid ' + C.fmtMoney(t.paid) + ' · Keys ' + (t.est ? '~' : '') + C.fmtMoney(t.keys) + (Number(t.other) > 0 ? ' · Other ' + C.fmtMoney(t.other) : '') + ' · Left ' + C.fmtMoney(t.net); };
  // VIN и PIN лида для карточки (бот v273)
  C.leadCodes = function (L) { L = L || {}; return [['VIN', L.vin], ['PIN', L.pin]].filter(function (x) { return x[1]; }).map(function (x) { return { lab: x[0], val: String(x[1]) }; }); };
  // примерное списание за мили по ставке IRS (бот считает mileDeduct по дате каждой поездки), Дима 2026-11-21
  C.mileDeductLine = function (m) { m = m || {}; if (!(Number(m.miles) > 0) || !(Number(m.mileDeduct) > 0)) return ''; return '≈ ' + C.fmtMoney(m.mileDeduct) + ' write-off' + (Number(m.mileRate) > 0 ? ' · ' + (Math.round(Number(m.mileRate) * 1000) / 10) + '¢/mi' : ''); };
  // реальное электричество Теслы (бот v331, поле elec): под плиткой Miles и карточка Tesla. Дима 2026-12-06: «сравнивать, сколько реально потрачено»
  C.elecLine = function (m) { var e = m && m.elec; if (!e || !(Number(e.bizMiles) > 0) || !(Number(e.bizCost) > 0)) return ''; return '⚡ ' + (e.bizEst ? '~' : '') + C.fmtMoney(e.bizCost) + ' electricity'; };
  // Supercharger за период (бот v393, поле sc из истории Tesla), Дима 2026-12-27
  C.scLine = function (m) { var s = m && m.sc; if (!s || !(Number(s.n) > 0)) return ''; return 'Supercharger: ' + s.n + (Number(s.n) === 1 ? ' charge' : ' charges') + (Number(s.kwh) > 0 ? ' · ' + s.kwh + ' kWh' : '') + ' · ' + C.fmtMoney(s.cost); };
  C.teslaLines = function (m) {
    var e = m && m.elec, out = [], sl = C.scLine(m); if (!e) return sl ? [sl] : out;
    if (Number(e.carMiles) > 0) out.push('Car drove ' + C.fmtMiles(e.carMiles) + ' · ' + e.whmi + ' Wh/mi · ' + e.kwh + ' kWh · ' + C.fmtMoney(e.cost) + ' (' + e.cpm + '¢/mi)');
    if (sl) out.push(sl);
    if (Number(e.bizMiles) > 0 && Number(m.mileDeduct) > 0) out.push('Business ' + C.fmtMiles(e.bizMiles) + ': write-off ' + C.fmtMoney(m.mileDeduct) + ', electricity ' + (e.bizEst ? '~' : '') + C.fmtMoney(e.bizCost) + (e.bizEst ? ' (avg ' + e.avgCpm + '¢/mi)' : ''));
    if (e.since) out.push('Since last charge: ' + C.fmtMiles(e.since.mi) + ' · ' + e.since.whmi + ' Wh/mi' + (e.since.partial ? ' (counted from Dec 6)' : ''));
    if (e.gap || (e.since && e.since.gap)) out.push('A charge away from home was missed: real use is higher.');
    return out;
  };
  // прочие расходы работы (PIN-код и т.п., расходы с «лид #N»)
  C.jobExtrasLine = function (j) { return ((j && j.extras) || []).map(function (x) { return (x.vendor || 'Cost') + ' ' + C.fmtMoney(x.amount); }).join(' · '); };
  const MAKE_ALIAS = { chevy: 'Chevrolet', vw: 'Volkswagen', benz: 'Mercedes', mercedes: 'Mercedes' };
  C.makeWord = function (vehicle) { const w = String(vehicle || '').replace(/\b(19|20)\d{2}\b/g, ' ').trim().split(/\s+/)[0] || ''; return MAKE_ALIAS[w.toLowerCase()] || w; };
  /** Выбор ключа после Done (бот v299 отдаёт jobKey): угаданный ключ из стока уже выбран, иначе поиск по марке. ask = null — открыли по ссылке из Telegram */
  C.keyAskEdit = function (num, ask) {
    const g = (ask && ask.guess) || null, stock = !!(g && g.how === 'stock' && g.name), veh = (ask && ask.vehicle) || '';
    return { num: num, where: 'lead', vehicle: veh, q: stock ? '' : C.makeWord(veh), sel: stock ? g.name : '', unit: stock ? Number(g.unit) || 0 : '', qty: (g && Number(g.qty)) || 1, take: true, items: null, keys: [], rm: 0 };
  };
  /** Ссылка «Other key» из Telegram: ?key=54 → 54, иначе 0 */
  C.keyLinkNum = function (search) { const m = /[?&]key=(\d{1,6})(?:&|$)/.exec(String(search || '')); return m ? Number(m[1]) : 0; };
  C.filterStock = function (items, query) {
    const flat = x => String(x || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ');
    const words = flat(query).trim().split(' ').filter(Boolean);
    return (items || []).filter(function (it) { const f = ' ' + flat(it.name) + ' ', g = f.replace(/ /g, ''); return words.every(function (w) { return f.indexOf(' ' + w) >= 0 || (w.length >= 4 && g.indexOf(w) >= 0); }); })
      .map(function (it, i) { return { it: it, i: i }; }).sort(function (a, b) { return ((b.it.qty > 0) - (a.it.qty > 0)) || (a.i - b.i); }).map(function (x) { return x.it; });
  };
  C.fmtPhone = function (p) { const d = String(p || '').replace(/\D/g, '').replace(/^1(\d{10})$/, '$1'); if (d.length === 10) return '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6); if (d.length === 7) return d.slice(0, 3) + '-' + d.slice(3); return d; };
  C.needsLeads = function (state, filter, now) { const box = state && state.leads && state.leads[filter]; return !box || (now - (box.at || 0)) >= 60000; };
  C.paymentOptions = ['cash', 'check', 'zelle', 'card', 'square', 'cashapp', 'venmo'];
  /** Chip label: 'cashapp' → 'Cash App', 'zelle' → 'Zelle'. Pure. */
  C.payLabel = o => o === 'cashapp' ? 'Cash App' : String(o).charAt(0).toUpperCase() + String(o).slice(1);
  C.lineValid = function (L) { return !!(L && String(L.desc || '').trim()) && !isNaN(Number(L.price)) && String(L.price) !== '' && Number(L.price) >= 0; };
  /** Days for the Today tab picker: Tomorrow, Today, Yesterday, then 'Fri 11/13' back to 6 days ago (local time). Pure.
   *  Tomorrow (Dima 2026-12-25): see who is booked for tomorrow. */
  C.dayOptions = function (now) {
    const W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], out = [], base = new Date(now);
    for (let i = -1; i < 7; i++) {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - i);
      const ymd = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      out.push({ ymd: ymd, label: i === -1 ? 'Tomorrow' : i === 0 ? 'Today' : i === 1 ? 'Yesterday' : W[d.getDay()] + ' ' + (d.getMonth() + 1) + '/' + d.getDate() });
    }
    return out;
  };
  /** Cache key for a lead list: each day of the Today tab is kept apart. Pure. */
  C.leadsKey = function (filter, day) { return filter === 'search' ? 'search:' + C.searchQuery(day) : filter === 'today' && day ? 'today:' + day : filter; };
  /** Search box text → query for the bot: trimmed, lower case, single spaces; '' under 2 letters (Dima 2026-12-04: Miata lost in Open). Pure. */
  C.searchQuery = function (q) { const s = String(q || '').toLowerCase().replace(/\s+/g, ' ').trim(); return s.length >= 2 ? s : ''; };
  /** Status label for the pill: scheduled leads show when (Dima 2026-11-15). Pure. */
  C.statusText = function (L) {
    if (L && L.statusKey === 'done' && L.noCharge) return (L.status || 'Done') + ' \u00b7 free';   // Done с $0 (Дима 2026-11-25)
    if (L && L.colleague && L.statusKey === 'done') return (L.status || 'Done') + ' \u00b7 hand off';   // работа коллеги (Дима 2026-11-25)
    if (L && L.colleague && !/^(lost|spam)$/.test(L.statusKey)) return 'Handed off';
    if (!L || L.statusKey !== 'scheduled' || L.visit === undefined) return (L && L.status) || '';   // undefined: bot not yet sending visit
    return (L.status || 'Scheduled') + ' · ' + (L.visit || 'no time set');
  };
  /** Ярлык канала на карточке: Facebook / Instagram по источнику лида (Дима 2026-12-16) */
  C.channelTag = function (L) { const s = String((L && L.source) || ''); return /instagram/i.test(s) ? { label: 'Instagram', cls: 'ch-ig' } : /facebook|messenger/i.test(s) ? { label: 'Facebook', cls: 'ch-fb' } : null; };
  C.statusClass = function (key) { return 'st-' + (/^(site|new|pending|thinking|parts|callback|scheduled|done|lost|spam)$/.test(key) ? key : 'new'); };

  // ---------- оплата по лиду (Дима 2026-11-20) ----------
  /** A done lead with no payment recorded: the card shows "Add payment". Colleague jobs and "no charge" jobs are not asked. Pure. */
  /** Задаток (бот v402): у не сделанного лида есть оплата в «Доходах» → «Deposit $50», в карточке ещё остаток к оплате (Дима 2026-12-28, Cadillac #309) */
  C.depositText = function (L) { return L && L.statusKey !== 'done' && Number(L.deposit) > 0 ? 'Deposit ' + C.fmtMoney(L.deposit) : ''; };
  C.depositLine = function (L) {
    if (!C.depositText(L)) return '';
    const left = Number(L.quoted) > 0 ? Math.round((Number(L.quoted) - Number(L.deposit)) * 100) / 100 : 0;
    return 'Deposit paid: ' + C.fmtMoney(L.deposit) + (left > 0 ? ' · left to pay: ' + C.fmtMoney(left) : '');
  };
  C.needsPayment = function (L) { return !!L && L.statusKey === 'done' && !(Number(L.usd) > 0) && !L.colleague && !L.noCharge; };
  C.unpaidLine = function (u, now) { return ['#' + u.num + (u.name ? ' ' + u.name : ''), u.title, C.dayLabel(u.date, now)].filter(Boolean).join(' \u00b7 '); };
  /** Done with 0 typed in the amount = a free job (Dima 2026-11-25: «если я ставлю 0, пусть будет free»). Empty field is not 0. Pure. */
  C.isFreeAmount = function (v) { const t = String(v == null ? '' : v).trim(); return t !== '' && Number(t) === 0; };
  C.payAmount = function (v) { const t = String(v == null ? '' : v).trim(), n = Number(t); return t !== '' && isFinite(n) && n > 0 ? n : null; };
  /** Jobs to pick for "+ Income": done but not paid first, then open leads. Pure. */
  C.incomeChoices = function (unpaid, open) {
    const seen = {}, out = [];
    (unpaid || []).forEach(function (u) { seen[u.num] = 1; out.push({ num: u.num, label: ['#' + u.num + (u.name ? ' ' + u.name : ''), u.title].filter(Boolean).join(' \u00b7 '), quoted: Number(u.quoted) || 0, done: true, colleague: false }); });
    (open || []).forEach(function (L) { if (seen[L.num]) return; seen[L.num] = 1; out.push({ num: L.num, label: ['#' + L.num + (L.name ? ' ' + L.name : ''), L.vehicle, L.service].filter(Boolean).join(' \u00b7 '), quoted: Number(L.quoted) || 0, done: false, colleague: !!L.colleague }); });
    return out;
  };

  // ---------- hand-off: лид отдан коллеге (Дима 2026-11-20) ----------
  /** Hand-off is offered unless the lead is lost/spam or you were paid for it yourself. A colleague lead can be opened again to set the name or the job amount. Pure. */
  /** Trips to the customer (bot v316, «+ Trip»): «2 trips · 37.2 mi» */
  C.tripsLine = function (trips) { trips = trips || []; if (!trips.length) return ''; var mi = trips.reduce(function (a, t) { return a + (Number(t.miles) || 0); }, 0); return trips.length + (trips.length === 1 ? ' trip' : ' trips') + ' · ' + C.fmtMiles(mi); };
  // Доля Keyhub за его лид (бот v419, 2026-12-31): 50% от чистой прибыли работы; sent = уже переведено, в скобках разница с расчётом
  C.jobKeyhubLine = function (j) {
    const k = j && j.keyhub; if (!k) return '';
    const share = Number(k.share) || 0, sent = Number(k.sent) || 0, d = Math.round((sent - share) * 100) / 100;
    const pc = C.keyhubPct(j);
    if (Number(k.scheme) === 2) return 'Keyhub share ' + (pc !== 50 ? pc + '% ' : '') + (k.est ? '≈' : '') + C.fmtMoney(share) + ' · of ' + C.fmtMoney(k.net) + ' (paid − keys' + (Number(k.other) ? ' − codes' : '') + '; no miles, no fees)' +
      (sent ? ' · sent ' + C.fmtMoney(sent) + (Math.abs(d) >= 0.01 ? ' (' + (d > 0 ? '+' : '−') + C.fmtMoney(Math.abs(d)) + ')' : '') : '');   // схема 2 (Саша, 2027-01-01)
    return 'Keyhub share ' + (pc !== 50 ? pc + '% ' : '') + (k.est ? '≈' : '') + C.fmtMoney(share) + ' · net ' + C.fmtMoney(k.net) + ' (' + (Number(k.miles) || 0) + ' mi × $' + (Number(k.rate) || 0) + ' = ' + C.fmtMoney(k.mileCost) + ')' +
      (sent ? ' · sent ' + C.fmtMoney(sent) + (Math.abs(d) >= 0.01 ? ' (' + (d > 0 ? '+' : '−') + C.fmtMoney(Math.abs(d)) + ')' : '') : '');
  };
  // Процент доли Keyhub на работу (бот v430, Дима 2027-01-01: «по умолчанию 50, для европейских машин меняем»)
  C.keyhubPct = function (j) { const v = Number(j && j.keyhub && j.keyhub.pct); return v > 0 && v <= 100 ? v : 50; };
  /** Ввод процента: число 0 < p ≤ 100, иначе null. Pure. */
  C.pctInput = function (s) { const t = String(s == null ? '' : s).trim(); if (!/^\d+(\.\d+)?$/.test(t)) return null; const v = Number(t); return v > 0 && v <= 100 ? v : null; };
  // Текст Саше с расчётом доли (Дима 2026-12-31: «кнопку, чтобы сразу скопировалось сообщение для Саши»), по-русски, как Дима писал сам
  C.keyhubMsg = function (j) {
    const k = j && j.keyhub; if (!k) return '';
    const m = C.fmtMoney, car = String(j.title || '').split(' · ')[0].trim();
    const parts = [m(k.paid)];
    if (Number(k.keys)) parts.push('ключ ' + m(k.keys));
    if (Number(k.fees)) parts.push('комиссия ' + m(k.fees));
    if (Number(k.miles)) parts.push((Number(k.miles) || 0) + ' миль ' + m(k.mileCost) + ' (по $' + (Number(k.rate) || 0) + ')');
    if (Number(k.other)) parts.push((Number(k.scheme) === 2 ? 'коды ' : 'прочее ') + m(k.other));
    const share = Number(k.share) || 0, sent = Number(k.sent) || 0, d = Math.round((share - sent) * 100) / 100;
    let t = (car ? car + ' (#' + j.num + '): ' : '#' + j.num + ': ') + parts.join(' − ') + ' = ' + m(k.net) + (Number(k.scheme) === 2 ? ', ' : ' чистыми, ') + (C.keyhubPct(j) === 50 ? 'половина ' : C.keyhubPct(j) + '% ') + (k.est ? '≈' : '') + m(share) + (Number(k.scheme) === 2 ? ' (мили и комиссию не считаем)' : '') + '.';
    if (sent) t += ' Отправил ' + m(sent) + (Math.abs(d) >= 0.01 ? (d > 0 ? ', ещё должен ' + m(d) : ', переплатил ' + m(-d)) : ', всё сходится') + '.';
    return t;
  };
  // Налоговая отложка (бот v422, 2026-12-31): с 2027-01-01 откладываем pct% от чистой каждой работы, переводит Дима сам
  C.jobTaxLine = function (j) {
    const t = j && j.tax; if (!t) return '';
    return 'Tax ' + t.pct + '%: ' + (Number(t.base) > 0 ? (t.est ? '≈' : '') + C.fmtMoney(t.amount) + ' of net ' + C.fmtMoney(t.base) : '$0 (no profit)');
  };
  /** Карточка «Tax set-aside» на Money: { lab, owe, main, sub } или null. Pure. */
  C.taxCard = function (t) {
    if (!t) return null;
    const lab = 'Tax set-aside · ' + t.pct + '%';
    if (!t.started) { const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(t.start || '')), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return { lab: lab, owe: 0, main: p ? 'Starts ' + M[Number(p[2]) - 1] + ' ' + Number(p[3]) + ', ' + p[1] : 'Not started', sub: t.pct + '% of the net of each job' }; }
    const owe = Math.round((Number(t.owe) || 0) * 100) / 100;
    return { lab: lab, owe: owe > 0 ? owe : 0,
      main: owe >= 0.01 ? 'Transfer now ' + (t.est ? '≈' : '') + C.fmtMoney(owe) : 'Nothing to transfer' + (owe <= -0.01 ? ' · ahead by ' + C.fmtMoney(-owe) : ''),
      sub: t.year + ': set aside ' + C.fmtMoney(t.accrued) + ' · transferred ' + C.fmtMoney(t.sent) };
  };
  C.jobMilesLine = function (j) { return j && Number(j.miles) > 0 ? C.fmtMiles(j.miles) + ' driven' : ''; };
  C.canTrip = function (L) { return !!L && !!L.address && !L.colleague && !/^(lost|spam)$/.test(L.statusKey); };
  /** 🧭 To Tesla (bot v332): address to the car navigation, for a lead of your own with an address (not lost/spam). Pure. */
  C.canToCar = function (L) { return !!L && !!L.address && !L.colleague && !/^(lost|spam)$/.test(L.statusKey); };   // Done тоже: бывает второй выезд к тому же клиенту (Дима 2026-12-26)
  C.canHandoff = function (L) { return !!L && !/^(lost|spam)$/.test(L.statusKey) && (!!L.colleague || !(Number(L.usd) > 0)); };
  C.handoffWho = function (chip, typed) { return String(typed || '').trim() || String(chip || '').trim(); };

  // карточка With colleagues: отданные лиды ждут, пока коллега сделает, заплатит или откажется (Дима 2026-11-20)
  C.collLine = function (c) { return (c.who || 'Colleague') + ' \u00b7 ' + (c.state === 'owed' ? 'owes you ~' + C.fmtMoney(c.expect) + ' of ' + C.fmtMoney(c.job) : c.done ? 'done, amount not set' : Number(c.agreed) > 0 ? 'agreed ' + C.fmtMoney(c.agreed) + ' \u00b7 not done yet' : 'handed off, waiting'); };   // agreed = цена при передаче, не долг (Дима 2026-12-22)
  C.collActions = function (c) { const waiting = c.state !== 'owed'; return { job: true, paid: true, back: !c.done, lost: !c.done, nothing: waiting && !!c.done }; };
  C.collOwedTotal = function (list) { return Math.round((list || []).reduce(function (s, c) { return s + (c.state === 'owed' ? Number(c.expect) || 0 : 0); }, 0) * 100) / 100; };
  /** Folded With colleagues card: "3 jobs", no money total (Dima 2026-12-20). Pure. */
  /** With colleagues on the Money screen: only jobs handed off in the chosen period (day / week from Monday / month / range), by the job's date. Pure. (Дима 2026-12-22) */
  C.collInPeriod = function (list, mode, p) {
    p = p || {}; let from = '', to = '';
    if (mode === 'day') from = to = p.day || '';
    else if (mode === 'week') { from = p.week || ''; to = from ? C.shiftDay(from, 6) : ''; }
    else if (mode === 'range') { from = (p.range || {}).from || ''; to = (p.range || {}).to || ''; }
    else { from = (p.month || '') + '-01'; to = (p.month || '') + '-31'; }
    return (list || []).filter(function (c) { const d = String((c && c.date) || ''); return !!d && !!from && d >= from && d <= to; });
  };
  C.collSummary = function (list) { var n = (list || []).length; return n ? n + (n === 1 ? ' job' : ' jobs') : ''; };

  /** Thank-you preview: the switch button offers the opposite of what the text has now (bot v284 says it in `warranty`). Pure. */
  C.thanksSwitch = function (kind, r) {
    const has = r && typeof r.warranty === 'boolean' ? r.warranty : kind !== 'thanksnw';
    return has ? { kind: 'thanksnw', label: 'Without warranty' } : { kind: r && typeof r.warranty === 'boolean' ? 'thanksw' : 'thanks', label: 'With warranty' };
  };

  /** State transitions. Pure: returns a new state object. */
  /** Карточка лида сразу из уже загруженного списка (Open/Today/Done/поиск), пока бот собирает остальное (Дима 2026-12-08: «долго грузится»). Pure. */
  C.leadFromLists = function (leads, num) {
    const boxes = leads ? Object.keys(leads).map(function (k) { return leads[k]; }) : [];
    for (let i = 0; i < boxes.length; i++) { const L = ((boxes[i] && boxes[i].leads) || []).filter(function (x) { return x && x.num === num; })[0]; if (L) return { lead: Object.assign({}, L), partial: true }; }
    return null;
  };
  /** Последние ответы Money по периодам: показать сразу, обновить в фоне. Хранит max свежих ключей. Pure. */
  C.moneyCachePut = function (cache, key, data, max) {
    const order = ((cache && cache.order) || []).filter(function (k) { return k !== key; }).concat([key]).slice(-(max || 6)), items = {};
    order.forEach(function (k) { items[k] = k === key ? data : cache.items[k]; });
    return { order: order, items: items };
  };
  C.moneyCacheGet = function (cache, key) { return cache && cache.items && cache.items[key] !== undefined ? cache.items[key] : null; };

  C.reduce = function (state, ev) {
    const s = Object.assign({}, state || {});
    switch (ev && ev.type) {
      case 'leads': s.leads = Object.assign({}, s.leads || {}); s.leads[ev.filter] = { at: ev.at || Date.now(), leads: String(ev.filter).indexOf('search:') === 0 ? (ev.leads || []).slice() : C.sortLeads(ev.leads) }; return s;   // поиск: порядок бота (точное совпадение первым)
      case 'unauthorized': s.key = ''; s.view = 'login'; s.lead = null; s.leads = {}; return s;
      case 'offline': s.offline = !!ev.on; return s;
      case 'key': s.key = ev.key || ''; s.view = s.key ? 'leads' : 'login'; return s;
      case 'view': s.view = ev.view; return s;
      case 'lead': s.lead = ev.lead; s.view = 'lead'; return s;
      case 'leadPatch': {   // optimistic: apply the patch, remember the previous values for rollback
        if (!s.lead || !s.lead.lead || s.lead.lead.num !== ev.num) return s;
        const prev = {}; Object.keys(ev.patch || {}).forEach(function (k) { prev[k] = s.lead.lead[k]; });
        s.lead = Object.assign({}, s.lead, { lead: Object.assign({}, s.lead.lead, ev.patch) });
        s.pending = Object.assign({}, s.pending || {}); s.pending[ev.num] = true;
        s.prev = Object.assign({}, s.prev || {}); s.prev[ev.num] = Object.assign({}, s.prev[ev.num] || {}, prev);
        return s;
      }
      case 'leadRollback': {
        const prev = (s.prev || {})[ev.num];
        if (s.lead && s.lead.lead && s.lead.lead.num === ev.num && prev) s.lead = Object.assign({}, s.lead, { lead: Object.assign({}, s.lead.lead, prev) });
        s.pending = Object.assign({}, s.pending || {}); delete s.pending[ev.num];
        s.prev = Object.assign({}, s.prev || {}); delete s.prev[ev.num];
        return s;
      }
      case 'lines': s.inv = Object.assign({}, s.inv || {}, { lines: (ev.lines || []).slice() }); return s;
      case 'leadSettled': {
        s.pending = Object.assign({}, s.pending || {}); delete s.pending[ev.num];
        s.prev = Object.assign({}, s.prev || {}); delete s.prev[ev.num];
        return s;
      }
      default: return s;
    }
  };

  /** Useful links (static, work offline and without the bot). Dima 2026-12-19: "if something breaks, I can do it by hand". */
  C.LINKS = [
    { group: 'VIN → key part number', items: [
      { name: 'EZ-Codes', url: 'https://ez-codes.net', note: 'VIN → OEM key PN, FCC, buttons. Free 2/day, Google sign-in. Hyundai/Kia first' },
      { name: 'Kia Parts Now', url: 'https://www.kiapartsnow.com', note: 'VIN → Kia smart key PN and emergency blade (Car Key)' },
      { name: 'Hyundai Parts Deal', url: 'https://www.hyundaipartsdeal.com', note: 'VIN → Hyundai smart key PN (95440-xxxxx)' },
      { name: 'OEM Hyundai Parts', url: 'https://www.oemhyundaiparts.com', note: 'Hyundai catalog by VIN, fob descriptions by trim' },
      { name: 'NHTSA VIN decoder', url: 'https://vpic.nhtsa.dot.gov/decoder/', note: 'Year, model, trim, hybrid/PHEV, plant. Free' },
      { name: 'MB decoder', url: 'https://www.mbdecoder.com', note: 'Mercedes VIN → options, key system (FBS3/FBS4)' }
    ] },
    { group: 'FCC and key codes', items: [
      { name: 'fccid.io', url: 'https://fccid.io', note: 'FCC ID → frequency, photos, manufacturer' },
      { name: 'Lockcodes FILL On Line', url: 'https://www.lockcodes.com/fill/index.htm', note: 'Bitting from known depths → codes. Subscription, sign in' },
      { name: 'Lockcodes', url: 'https://www.lockcodes.com', note: 'Codes On Line, KBX' }
    ] },
    { group: 'Dealer software', items: [
      { name: 'ACDelco TDS', url: 'https://www.acdelcotds.com', note: 'GM SPS2 / Techline Connect, 1 VIN ~$51, device RLink' },
      { name: 'ToyRollCode', url: 'https://toyrollcode.com', note: 'Toyota/Lexus rolling code: $10 one code, $20 unlimited same VIN 48 h. Upload a photo of the tool screen (VIN, Data 1-3)' }
    ] },
    { group: 'Tools and forums', items: [
      { name: 'diag.net', url: 'https://diag.net', note: 'Locksmith forum: who did which car, with what tool' },
      { name: 'Original Lishi', url: 'https://www.originallishi.com', note: 'Check a Lishi is genuine, list of dealers' }
    ] },
    { group: 'Suppliers', items: [
      { name: 'Keys4Less', url: 'https://keys4less.net', note: 'Elite prices, FedEx overnight $20, free 2-day from $300. Search by PN' },
      { name: 'Car Key Zone', url: 'https://fl.carkeyzone.com', note: 'Same SKUs as K4L, free shipping from $250' },
      { name: 'My Key Supply', url: 'https://mykeysupply.com', note: 'Cheapest Xhorse, no GA tax, free shipping from $149. Search by car name' },
      { name: 'UHS Hardware', url: 'https://www.uhs-hardware.com', note: 'Cheap remote heads, free shipping from $99' },
      { name: 'Locksmith Keyless', url: 'https://www.locksmithkeyless.com', note: 'Tools, GODIAG, hard-to-find keys' },
      { name: 'Royal Key Supply', url: 'https://www.royalkeysupply.com', note: 'OEM fobs (Hyundai, etc.)' }
    ] },
    { group: 'My sheets', items: [
      { name: 'Keys in stock', url: 'https://docs.google.com/spreadsheets/d/1h8HR8ymzC2kYzunBhaX_hdqIkuDTAIR0d6-7VT0xXnc/edit', note: 'Column «Кол-во» = left' },
      { name: 'Lishi arsenal', url: 'https://docs.google.com/spreadsheets/d/1oROeHca2WgLVTirrOgLQhky_25yi6WxzD5_IbpSga2w/edit', note: 'Which Lishi I have' },
      { name: 'Price list', url: 'https://docs.google.com/spreadsheets/d/14uc1gVaICTeqQUNTXDPiM18JkdE-Im6lAZtIbLpnZHI/edit', note: 'Bot prices by make' }
    ] },
    { group: 'For customers', items: [
      { name: 'Google review link', url: 'https://g.page/r/CZ9reQq45jlvEBM/review', note: 'Send after the job', copy: true },
      { name: 'locksmitch.com', url: 'https://locksmitch.com', note: 'My site' }
    ] }
  ];
  /** Links filtered by a search word (name, note, group); empty query = all groups */
  C.filterLinks = function (groups, q) {
    const w = String(q || '').trim().toLowerCase();
    if (!w) return groups;
    return groups.map(g => ({ group: g.group, items: g.items.filter(i => (g.group + ' ' + i.name + ' ' + i.note + ' ' + i.url).toLowerCase().includes(w)) })).filter(g => g.items.length);
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = C;
  if (typeof window !== 'undefined') window.LMCore = C;
})();

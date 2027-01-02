// LocksMitch app: screens and bot calls. Logic without DOM lives in core.js (window.LMCore).
(function () {
  'use strict';
  const C = window.LMCore;
  const API = 'https://script.google.com/macros/s/AKfycbynxb1ruxrGOtdWw-uGXRYzHs_Pz7L-ad5lc9KdyqKUzbRcSfJ1-L97VLvmfUbY_cZh/exec';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };

  let state = { key: store.get('lm_key', ''), view: 'login', filter: 'open', day: '', q: '', leads: {}, lead: null, offline: false, busy: false, pending: {}, prev: {}, sheet: false, fold: {} };
  ['open', 'today', 'done'].forEach(f => { const c = store.get('lm_leads_' + f, null); if (c) state.leads[f] = c; });
  state.view = state.key ? 'leads' : 'login';
  let moneyCache = store.get('lm_money', null);   // последние ответы Money: показываем сразу, обновляем в фоне (Дима 2026-12-08: «долго грузится»)

  function dispatch(ev) { state = C.reduce(state, ev); if (ev.type === 'lines') { renderInvoice(); return; } if (ev.type === 'offline') { $('offline').hidden = !state.offline; return; }   // не перерисовываем: иначе теряются набранные строки чека и форма расхода
    if (ev.type === 'unauthorized') { store.del('lm_key'); ['open', 'today', 'done'].forEach(f => store.del('lm_leads_' + f)); store.del('lm_money'); moneyCache = null; } if (ev.type === 'key') store.set('lm_key', state.key); if (ev.type === 'leads' && ev.filter.indexOf(':') < 0) store.set('lm_leads_' + ev.filter, state.leads[ev.filter]); /* прошлые дни Today не храним */ render(); }

  /** One call to the bot. Plain POST with a JSON string body: no headers, so no CORS preflight. */
  async function call(action, params) {
    const body = JSON.stringify(Object.assign({ action: action, key: state.key }, params || {}));
    let text; setBusy(true);
    try { const r = await fetch(API, { method: 'POST', body: body, redirect: 'follow' }); text = await r.text(); dispatch({ type: 'offline', on: false }); }
    catch (e) { dispatch({ type: 'offline', on: true }); return { ok: false, error: 'No connection' }; }
    finally { setBusy(false); }
    const resp = C.parseResponse(text);
    if (C.isUnauthorized(resp)) { dispatch({ type: 'unauthorized' }); toast('Signed out. Send /app to the bot for a new code.', true); }
    return resp;
  }

  function copyText(t) {
    const legacy = () => { const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length); let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} ta.remove(); return ok; };
    return navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t).then(() => true, () => legacy()) : Promise.resolve(legacy());
  }
  let toastT = 0;
  function toast(msg, bad) { const t = $('toast'); t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, bad ? 5000 : 2500); }
  let busyN = 0;
  function setBusy(on) { busyN = Math.max(0, busyN + (on ? 1 : -1)); state.busy = busyN > 0; $('bar').hidden = !state.busy; $('refresh').innerHTML = state.busy ? '<span class="spin"></span>' : '&#8635;'; }
  /** Spinner inside the pressed button while fn runs; the button is disabled meanwhile */
  async function withBtn(btn, fn) { if (btn) { btn.classList.add('loading'); btn.disabled = true; } try { return await fn(); } finally { if (btn && btn.isConnected) { btn.classList.remove('loading'); btn.disabled = false; } } }

  // ---------- screens ----------
  function render() {
    document.querySelectorAll('section[data-view]').forEach(s => { s.hidden = s.dataset.view !== state.view; });
    $('back').hidden = state.view !== 'lead' && state.view !== 'invoice' && !(state.view === 'links' && !state.key);
    $('refresh').hidden = state.view === 'login' || state.view === 'links';
    $('offline').hidden = !state.offline;
    $('nav').hidden = state.view === 'login' || !state.key;
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.go === (state.view === 'lead' || state.view === 'invoice' ? 'leads' : state.view)));
    $('title').textContent = state.view === 'lead' && state.lead ? '#' + state.lead.lead.num + (state.lead.lead.name ? ' ' + state.lead.lead.name : '') : state.view === 'invoice' ? (state.inv && state.inv.number ? (state.inv.type === 'estimate' ? 'Estimate ' : 'Invoice ') + state.inv.number : 'New invoice') : state.view === 'money' ? 'Money' : state.view === 'links' ? 'Useful links' : 'LocksMitch';
    if (state.view === 'leads') renderLeads();
    if (state.view === 'lead') renderLead();
    if (state.view === 'invoice') renderInvoice();
    if (state.view === 'money') renderMoney();
    if (state.view === 'links') renderLinks();
  }

  /** Полезные ссылки: статичный список из core.js, работает без бота и офлайн (Дима 2026-12-19) */
  let linkQ = '';
  function renderLinks() {
    const groups = C.filterLinks(C.LINKS, linkQ);
    $('linksBox').innerHTML = groups.length ? groups.map(g => '<div class="card links"><div class="lab">' + esc(g.group) + '</div>' +
      g.items.map(i => '<div class="lnk"><a href="' + esc(i.url) + '" target="_blank" rel="noopener noreferrer"><b>' + esc(i.name) + '</b> <span class="muted">&#8599;</span></a>' +
        (i.copy ? ' <button class="linkcopy" data-lcopy="' + esc(i.url) + '" aria-label="Copy link">&#10697; Copy</button>' : '') +
        '<div class="sub">' + esc(i.note) + '</div></div>').join('') + '</div>').join('') : '<p class="muted">No links found.</p>';
  }

  /** Ключ списка: день у Today, запрос у Search */
  function keyFor(f) { return C.leadsKey(f, f === 'today' ? state.day : f === 'search' ? state.q : ''); }
  function chTag(L, inline) { const t = C.channelTag(L); return t ? '<span class="pill ch' + (inline ? ' inl' : '') + ' ' + t.cls + '">' + t.label + '</span>' : ''; }
  function renderLeads() {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.filter === state.filter));
    const days = C.dayOptions(Date.now()), dayOpt = days.find(d => d.ymd === state.day);
    if (state.day && !dayOpt) state.day = '';   // выбранный день ушёл из недели (приложение открыто с вчера)
    document.querySelector('#tabs button[data-filter="today"]').textContent = (dayOpt ? dayOpt.label : 'Today') + (state.filter === 'today' ? ' \u25BE' : '');
    const isS = state.filter === 'search', sq = C.searchQuery(state.q); $('searchBox').hidden = !isS;
    const box = state.leads[keyFor(state.filter)], leads = isS && !sq ? [] : box ? box.leads : [];
    $('leadList').innerHTML = leads.map(L => '<li data-num="' + L.num + '" class="' + (L.urgent ? 'urgent' : C.isTodayVisit(L) ? 'todayv' : '') + '">' +
      '<div class="row1"><b>#' + L.num + (L.name ? ' ' + esc(L.name) : '') + '</b>' + chTag(L) + (C.depositText(L) ? '<span class="pill dep">' + esc(C.depositText(L)) + '</span>' : '') + '<span class="pill ' + C.statusClass(L.statusKey) + '">' + esc(C.statusText(L)) + '</span></div>' +
      '<div>' + esc([L.vehicle, L.service].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="sub">' + esc([L.city || (L.address ? 'address on card' : 'no address'), L.source, L.date, L.quoted ? 'quoted ' + C.fmtMoney(L.quoted) : '', L.usd ? C.fmtMoney(L.usd) : '', C.needsPayment(L) ? 'not paid' : '', L.spanish ? 'Spanish' : ''].filter(Boolean).join(' · ')) + '</div></li>').join('');
    $('leadsEmpty').hidden = leads.length > 0 || (isS && sq && !box);   // поиск ещё идёт: без «Nothing here»
    $('leadsEmpty').textContent = isS ? (sq ? 'No leads found.' : 'Type a name, car, phone or lead #.') : 'Nothing here.';
  }

  function renderLead() {
    const d = state.lead; if (!d) return;
    const L = d.lead, tel = C.telUrl(L.phone), sms = C.smsUrl(L.phone), map = C.mapsUrl(L.address);
    const act = (href, ico, label) => href ? '<a href="' + esc(href) + '"><span class="ico">' + ico + '</span>' + label + '</a>' : '<button disabled><span class="ico">' + ico + '</span>' + label + '</button>';
    $('leadCard').innerHTML =
      '<div class="card"><div class="row1"><h2>' + esc([L.vehicle, L.service].filter(Boolean).join(' · ') || 'No vehicle') + '</h2><span class="pill ' + C.statusClass(L.statusKey) + '">' + esc(C.statusText(L)) + '</span></div>' +
      (L.address ? '<div class="addr" data-copy="' + esc(L.address) + '" title="Tap to copy">' + esc(L.address) + ' <span class="copyico">&#10697;</span>' + (d.miles !== null && d.miles !== undefined ? ' <span class="muted">· ' + C.fmtMiles(d.miles) + '</span>' : '') + '</div>' : '<div class="muted">No address</div>') +
      '<div class="sub">' + chTag(L, true) + esc([L.visit ? 'Visit: ' + L.visit : '', L.source, L.date, C.fmtPhone(L.phone), L.colleague ? 'colleague job' : '', L.spanish ? 'Spanish' : ''].filter(Boolean).join(' · ')) + '</div></div>' +
      '<div class="actions3' + (C.canToCar(L) ? ' four' : '') + '">' + act(tel, '&#9742;', 'Call') + act(sms, '&#9993;', 'Text') + act(map, '&#10148;', 'Go').replace('<a ', '<a data-go="1" ') +
        (C.canToCar(L) ? '<button data-tocar="1"><span class="ico">&#129517;</span>Tesla</button>' : '') + '</div>' +
      (d.partial ? '<div class="card muted">' + (d.loadErr ? 'Could not load the details. Tap &#8635; to try again.' : '<span class="spin"></span> Loading details…') + '</div>' : '') +
      (C.leadCodes(L).length ? '<div class="card codes"><div class="lab">Codes</div>' + C.leadCodes(L).map(c => '<div class="addr" data-copy="' + esc(c.val) + '" title="Tap to copy"><span class="muted">' + c.lab + '</span> <b>' + esc(c.val) + '</b> <span class="copyico">&#10697;</span></div>').join('') + (L.pin ? '' : '<div class="sub">PIN: add a note like "PIN 1234"</div>') + '</div>' : '') +
      ((L.quoted || L.usd || L.verdict || L.estimate || C.depositText(L)) ? '<div class="card"><div class="lab">Job</div>' + [L.verdict ? esc(L.verdict) : '', L.estimate ? 'Estimate: ' + esc(L.estimate) : '', L.quoted ? 'Quoted to customer: ' + C.fmtMoney(L.quoted) : '', C.depositLine(L) ? '<b class="deptxt">' + esc(C.depositLine(L)) + '</b>' : '', L.usd ? 'Received: ' + C.fmtMoney(L.usd) : ''].filter(Boolean).join('<br>') + '</div>' : '') +
      (d.priceText ? '<div class="card"><div class="lab">Suggested price</div><pre class="notes">' + esc(d.priceText.replace(/^.*\n/, '')) + '</pre></div>' : '') +
      (d.invoices && d.invoices.length ? '<div class="card"><div class="lab">Invoices</div>' + d.invoices.map(i => '<div class="row1" data-inv="' + esc(i.number) + '" style="cursor:pointer;padding:6px 0"><span>' + esc(i.type === 'estimate' ? 'Estimate ' : 'Invoice ') + esc(i.number) + (i.paid ? ' · paid ' + esc(i.paid.method) : '') + '</span><b>' + C.fmtMoney(i.total) + ' &#8250;</b></div>').join('') + '</div>' : '') +
      (d.trips && d.trips.length ? '<div class="card"><div class="lab">Trips · ' + esc(C.tripsLine(d.trips)) + '</div>' + d.trips.map(t => '<div class="sub">🚗 ' + esc(t.date) + ' · ' + C.fmtMiles(t.miles) + (t.extra ? ' · extra' : '') + '</div>').join('') + '</div>' : '') +
      (L.notes ? '<div class="card"><div class="lab">Notes</div><pre class="notes">' + esc(L.notes.replace(/;\s*/g, '\n')) + '</pre></div>' : '');
    const pend = state.pending && state.pending[L.num];
    $('leadActions').innerHTML = '<div class="actgrid' + (d.partial ? ' stale' : '') + '">' +
      (L.statusKey !== 'done' ? '<button class="done" data-act="done"' + (pend ? ' disabled' : '') + '>' + (pend ? '<span class="spin"></span>' : '&#10003; Done') + '</button>' : C.needsPayment(L) ? '<button class="done" data-act="done"' + (pend ? ' disabled' : '') + '>' + (pend ? '<span class="spin"></span>' : '&#36; Add payment') + '</button>' : '') +
      '<button data-act="callback">&#9742; Call back</button><button data-act="scheduled">&#128197; Scheduled</button>' +
      '<button data-act="thinking">&#129300; Thinking</button><button data-act="parts">&#128230; Waiting for keys</button>' +
      '<button data-act="price">&#36; Price</button><button data-act="note">&#9998; Note</button>' +
      '<button data-act="address">&#128205; Address</button>' +
      '<button data-act="confirm"' + (L.phone ? '' : ' disabled') + '>&#9993; Confirm text</button><button data-act="thanks"' + (L.phone ? '' : ' disabled') + '>&#9993; Thank-you text</button>' +
      (C.canHandoff(L) ? '<button data-act="handoff">&#129309; ' + (L.colleague ? 'Colleague job' : 'Hand off') + '</button>' : '') +
      (C.canTrip(L) ? '<button data-act="trip">&#128663; + Trip</button>' : '') +
      '<button data-act="lost" class="danger">&#10005; Lost</button><button data-act="invoice"' + (((C.canHandoff(L) ? 1 : 0) + (C.canTrip(L) ? 1 : 0) + 1) % 2 === 1 ? ' class="wide"' : '') + '>&#129534; Invoice</button></div>';
    if (!state.sheet) $('sheet').hidden = true;
  }

  // ---------- action sheets ----------
  function sheet(html) { const el = $('sheet'); el.innerHTML = html; el.hidden = false; state.sheet = true; el.scrollIntoView({ block: 'nearest' }); }
  function closeSheet() { $('sheet').hidden = true; $('sheet').innerHTML = ''; state.sheet = false; if (state.keyEdit && state.keyEdit.where === 'lead') state.keyEdit = null; }
  const chips = (name, opts, on) => '<div class="chips" data-chips="' + name + '">' + opts.map(o => '<button type="button" data-v="' + o + '" class="' + (o === on ? 'on' : '') + '">' + (C.payLabel(o)) + '</button>').join('') + '</div>';
  const chipVal = name => { const b = document.querySelector('[data-chips="' + name + '"] button.on'); return b ? b.dataset.v : ''; };

  /** Hand-off form: who took the job (chips from the bot + any name) and, if known, the job amount */
  const handNames = () => (state.meta && state.meta.colleagues && state.meta.colleagues.length ? state.meta.colleagues : ['Sasha', 'OZ']);
  const handForm = (who, typed, amt) => chips('who', handNames(), who || '') + '<input data-f="who" placeholder="Other name" autocomplete="off" value="' + esc(typed || '') + '">' +
    '<input data-f="amt" type="number" inputmode="decimal" step="0.01" placeholder="Agreed price $ (optional)" value="' + esc(amt || '') + '">' +
    '<div class="sub">The lead leaves your Open list and waits in Money → With colleagues until he does the job, pays you, or you take it back. The price is not a debt: when he finishes, open the job there and tap He did it.</div>';
  async function handoffSheet() { await ensureMeta(); const L = state.lead.lead; sheet('<h3>' + (L.colleague ? 'Colleague job: who and how much' : 'Hand off to a colleague') + '</h3>' + handForm('', '', '') + '<div class="row">' + (L.colleague && L.statusKey !== 'done' ? '<button class="secondary" id="goBack">Back to me</button>' : '') + '<button class="secondary" data-close="1">Cancel</button><button class="primary" id="goHand">' + (L.colleague ? 'Save' : 'Hand off') + '</button></div>'); }

  /** Optimistic lead action: patch now, call the bot, reload the card on success, roll back on error. */
  async function leadAction(action, params, patch, okMsg, btn, after) {
    const num = state.lead.lead.num;
    if (btn) { btn.classList.add('loading'); btn.disabled = true; }
    dispatch({ type: 'leadPatch', num: num, patch: patch || {} });
    closeSheet();
    const r = await call(action, Object.assign({ num: num }, params));
    if (r.ok) { dispatch({ type: 'leadSettled', num: num }); toast(okMsg || (r.text ? r.text.split('\n')[0] : 'Saved')); ['open', 'today', 'done'].forEach(f => store.del('lm_leads_' + f)); state.leads = {}; openLead(num); if (after) after(r); }
    else { dispatch({ type: 'leadRollback', num: num }); if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true); }
  }

  function openActionSheet(act) {
    const L = state.lead.lead;
    if (act === 'done') sheet('<h3>' + (L.statusKey === 'done' ? 'Payment' : 'Done') + ': how much did you get?</h3><div class="row"><input id="amt" type="number" inputmode="decimal" step="0.01" placeholder="Amount $" value="' + (L.quoted || '') + '"></div>' + chips('pay', C.paymentOptions, 'cash') +
      (L.colleague ? '<div class="sub">Colleague job: your share is counted, not income.</div>' : '') +
      '<div class="row">' + (L.statusKey === 'done' ? '<button class="secondary" id="goNoCharge">No charge</button>' : '') + '<button class="secondary" data-close="1">Cancel</button><button class="primary" id="goDone">Record</button></div>');
    else if (act === 'callback' || act === 'scheduled' || act === 'lost' || act === 'thinking' || act === 'parts') sheet('<h3>' + { callback: 'Call back', scheduled: 'Scheduled', lost: 'Lost', thinking: 'Customer is thinking', parts: 'Waiting for keys' }[act] + '</h3><input id="nt" placeholder="' + (act === 'scheduled' ? 'When, e.g. tomorrow 10 am' : 'Note (optional)') + '"><div class="row"><button class="secondary" data-close="1">Cancel</button><button class="primary" id="goStatus" data-st="' + act + '">Save</button></div>');
    else if (act === 'address') sheet('<h3>Address</h3><textarea id="adr" rows="2" placeholder="Street, city, ZIP">' + esc(L.address || '') + '</textarea><div class="row"><button class="secondary" data-close="1">Cancel</button><button class="primary" id="goAddr">Save</button></div>');   // Дима 2026-12-30: адрес с телефона
    else if (act === 'note') sheet('<h3>Note</h3><textarea id="nt" rows="3" placeholder="What to remember"></textarea><div class="row"><button class="secondary" data-close="1">Cancel</button><button class="primary" id="goNote">Save</button></div>');
    else if (act === 'price') sheet('<h3>Price for the customer</h3><div class="row"><input id="pr" type="number" inputmode="numeric" placeholder="Price $" value="' + (L.quoted || '') + '"></div><div class="row"><button class="secondary" data-close="1">Cancel</button><button class="secondary" id="goQuote">Save only</button><button class="primary" id="goPricePreview">Preview text</button></div>');
    else if (act === 'trip') { const today = new Date().toLocaleDateString('en-CA'); sheet('<h3>Another trip to this customer</h3><div class="row"><input id="tripDate" type="date" value="' + today + '" max="' + today + '"></div>' +
      '<div class="sub">Adds Home → customer → Home' + (state.lead.miles ? ' (' + C.fmtMiles(Math.round(state.lead.miles * 20) / 10) + ')' : '') + ' to Mileage for this day. Done logs its own trip: use this for the other visits.</div>' +
      '<div class="row"><button class="secondary" data-close="1">Cancel</button><button class="primary" id="goTrip">Add trip</button></div>'); }
    else if (act === 'confirm' || act === 'thanks') smsPreview(act, 0);
    else if (act === 'invoice') openInvoiceDraft();
  }
  async function toCar() {   // 🧭 адрес лида в навигацию Теслы (бот v332): сразу, а если машина спит, бот отправит, когда проснётся
    const r = await call('leadToCar', { num: state.lead.lead.num });
    if (r.ok) toast(r.text || 'Sent', /^⚠️/.test(r.text || '')); else if (!C.isUnauthorized(r)) toast(r.error || 'Not sent', true);
  }
  async function smsPreview(kind, price) {
    const r = await call('leadSms', { num: state.lead.lead.num, kind: kind, price: price || 0, send: false });
    if (!r.ok) { if (!C.isUnauthorized(r)) toast(r.error || 'No text', true); return; }
    sheet('<h3>' + (r.already ? 'Already sent earlier' : 'Text to ' + C.fmtPhone(r.phone)) + '</h3><div class="preview">' + esc(r.text) + '</div>' +
      (r.warrantyChoice && !r.already ? (sw => '<div class="row"><button class="secondary" id="goSwitch" data-kind="' + sw.kind + '">' + sw.label + '</button></div>')(C.thanksSwitch(kind, r)) : '') +
      '<div class="row"><button class="secondary" data-close="1">Cancel</button>' + (r.already ? '' : '<button class="primary" id="goSend" data-kind="' + kind + '" data-price="' + (price || 0) + '">Send</button>') + '</div>');
  }
  async function smsSend(kind, price) {
    const num = state.lead.lead.num;
    closeSheet();
    const r = await call('leadSms', { num: num, kind: kind, price: price || 0, send: true });
    if (r.ok && r.sent) { toast('Text sent'); if (kind === 'price') { ['open', 'today', 'done'].forEach(f => store.del('lm_leads_' + f)); state.leads = {}; openLead(num); } }
    else if (!C.isUnauthorized(r)) { toast(r.error || 'Not sent', true); if (r.text) sheet('<h3>Not sent. Send it yourself:</h3><div class="preview">' + esc(r.text) + '</div><div class="row"><button class="secondary" data-close="1">Close</button>' + (C.smsUrl(state.lead.lead.phone) ? '<a class="primary" style="display:flex;align-items:center;justify-content:center;text-decoration:none;border-radius:10px" href="' + esc(C.smsUrl(state.lead.lead.phone) + '&body=' + encodeURIComponent(r.text)) + '">Open Messages</a>' : '') + '</div>'); }
  }

  $('leadActions').addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return; const act = b.dataset.act; if (act === 'confirm' || act === 'thanks') withBtn(b, () => smsPreview(act, 0)); else if (act === 'handoff') withBtn(b, handoffSheet); else if (act === 'invoice') withBtn(b, openInvoiceDraft); else if (act === 'tocar') withBtn(b, toCar); else openActionSheet(act); });
  $('sheet').addEventListener('input', e => keyInput(e, $('sheet')));
  $('sheet').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.close) return closeSheet();
    if (t.closest('[data-chips]')) { t.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t)); return; }
    if (keyClick(t)) return;
    const L = state.lead.lead;
    const B = t;
    if (t.id === 'goDone') { if (C.isFreeAmount($('amt').value) && !L.colleague) return leadAction('leadNoCharge', {}, { status: 'Done', statusKey: 'done', noCharge: true }, 'Recorded: free job', B, r => { if (r.jobKey) openKeyAsk(L.num, r.jobKey); });
      const amt = Number($('amt').value); if (!(amt > 0)) { toast('Enter the amount (0 = free)', true); return; } const pay = chipVal('pay'); const coll = !!L.colleague;
      return leadAction('leadDone', { amount: amt, payment: pay, colleague: coll ? 'colleague' : '' }, { status: 'Done', statusKey: 'done', usd: coll ? L.usd : amt }, 'Recorded ' + C.fmtMoney(amt), B, r => { if (r.jobKey) openKeyAsk(L.num, r.jobKey); }); }
    if (t.id === 'goHand') { const who = C.handoffWho(chipVal('who'), $('sheet').querySelector('[data-f="who"]').value), amt = Number($('sheet').querySelector('[data-f="amt"]').value) || 0;
      return leadAction('leadHandoff', { who: who, amount: amt }, { colleague: true }, 'Handed off' + (who ? ' to ' + who : ''), B); }
    if (t.id === 'goTrip') { const dt = $('tripDate').value; if (!dt) { toast('Pick the date', true); return; } return leadAction('leadTrip', { date: dt }, {}, '', B); }
    if (t.id === 'goBack') return leadAction('leadTakeBack', {}, { colleague: false }, 'Lead is back with you', B);
    if (t.id === 'goNoCharge') return leadAction('leadNoCharge', {}, { noCharge: true }, 'Marked: no charge', B);
    if (t.id === 'goStatus') { const st = t.dataset.st, lab = { callback: ['Call back', 'callback'], scheduled: ['Scheduled', 'scheduled'], lost: ['Lost', 'lost'], thinking: ['Customer thinking', 'thinking'], parts: ['Waiting for keys', 'parts'] }[st]; return leadAction('leadStatus', { status: st, note: $('nt').value.trim() }, { status: lab[0], statusKey: lab[1] }, '', B); }
    if (t.id === 'goAddr') { const ad = $('adr').value.trim(); if (ad.length < 5) { toast('Enter the address', true); return; } return leadAction('leadAddress', { address: ad }, {}, 'Address saved', B); }
    if (t.id === 'goNote') { const nt = $('nt').value.trim(); if (!nt) { toast('Write something first', true); return; } return leadAction('leadNote', { note: nt }, {}, 'Note saved', B); }
    if (t.id === 'goQuote') { const pr = Number($('pr').value); if (!(pr > 0)) { toast('Enter the price', true); return; } return leadAction('leadQuote', { price: pr }, { quoted: pr }, 'Quoted ' + C.fmtMoney(pr), B); }
    if (t.id === 'goPricePreview') { const pr = Number($('pr').value); if (!(pr > 0)) { toast('Enter the price', true); return; } return withBtn(B, () => smsPreview('price', pr)); }
    if (t.id === 'goSwitch') return withBtn(B, () => smsPreview(t.dataset.kind, 0));
    if (t.id === 'goSend') return withBtn(B, () => smsSend(t.dataset.kind, Number(t.dataset.price) || 0));
  });

  // ---------- data ----------
  async function loadLeads(filter, force) {
    if (filter === 'search' && !C.searchQuery(state.q)) return;
    const box = state.leads[keyFor(filter)];
    if (!force && box && Date.now() - box.at < 60000) return;
    $('main').classList.add('dim');
    try { await loadLeadsInner(filter); } finally { $('main').classList.remove('dim'); }
  }
  async function loadLeadsInner(filter) {
    const day = filter === 'today' ? state.day : '', q = filter === 'search' ? C.searchQuery(state.q) : '', k = keyFor(filter);   // ключ до ответа: пока ждём, запрос могли поменять
    const r = await call('leads', { filter: filter, day: day, q: q });
    if (r.ok) dispatch({ type: 'leads', filter: k, leads: r.leads, at: Date.now() });
    else if (!C.isUnauthorized(r)) toast(r.error || 'Could not load leads', true);
  }
  /** instant (тап из списка): карточка сразу из строки списка, кнопки действий ждут полный ответ бота */
  let leadSeq = 0;
  async function openLead(num, instant) {
    const seq = ++leadSeq, quick = instant ? C.leadFromLists(state.leads, num) : null;
    if (quick) dispatch({ type: 'lead', lead: quick });
    const r = await call('lead', { num: num });
    if (seq !== leadSeq) return;   // пока грузилось, открыли другой лид
    if (quick && (state.view !== 'lead' || !state.lead || state.lead.lead.num !== num)) return;   // ушли назад
    if (r.ok) dispatch({ type: 'lead', lead: r });
    else { if (quick && state.lead && state.lead.partial) { state.lead.loadErr = true; render(); } if (!C.isUnauthorized(r)) toast(r.error || 'Could not open the lead', true); }
  }

  // ---------- invoice ----------
  function lineRow(L, i) { return '<div class="line" data-i="' + i + '"><input data-f="desc" placeholder="Description" value="' + esc(L.desc) + '"><input data-f="qty" type="number" inputmode="numeric" min="1" value="' + esc(L.qty || 1) + '"><input data-f="price" type="number" inputmode="decimal" step="0.01" placeholder="$" value="' + esc(L.price === 0 ? 0 : (L.price || '')) + '"><button class="x" data-del="' + i + '" aria-label="Remove line">&#10005;</button></div>'; }
  function renderInvoice() {
    const inv = state.inv; if (!inv) return;
    const box = $('invoiceBox');
    if (!inv.number) {   // draft: editable lines
      box.innerHTML = '<div class="card"><div class="lab">Customer</div><div><b>' + esc(inv.name || 'No name') + '</b>' + (inv.vehicle ? ' · ' + esc(inv.vehicle) : '') + '</div></div>' +
        '<div class="card"><div class="lab">Lines</div><div class="lines" id="lines">' + inv.lines.map(lineRow).join('') + '</div><button class="secondary" id="addLine" style="margin-top:8px;width:100%">+ Add line</button>' +
        '<div class="total"><span>Total</span><span id="invTotal">' + C.fmtMoney(C.invoiceTotal(inv.lines)) + '</span></div></div>' +
        '<div class="btnrow stack"><button id="mkInvoice" class="primary">Create invoice</button></div><div class="btnrow two"><button id="mkEstimate">Create estimate</button><button data-close="inv">Cancel</button></div>';
      return;
    }
    const kind = inv.type === 'estimate' ? 'Estimate' : 'Invoice';
    box.innerHTML = '<div class="card"><div class="row1"><h2>' + kind + ' ' + esc(inv.number) + '</h2>' + (inv.paid ? '<span class="paidmark">PAID · ' + esc(inv.paid.method) + '</span>' : '') + '</div><div>' + esc(inv.name || '') + (inv.vehicle ? ' · ' + esc(inv.vehicle) : '') + '</div>' +
      inv.lines.map(L => '<div class="row1" style="padding:4px 0"><span>' + esc(L.desc) + (Number(L.qty) > 1 ? ' × ' + esc(L.qty) : '') + '</span><span>' + C.fmtMoney((Number(L.qty) || 1) * Number(L.price)) + '</span></div>').join('') +
      '<div class="total"><span>Total</span><span>' + C.fmtMoney(inv.total) + '</span></div></div>' +
      '<div class="btnrow">' + (inv.pdfUrl ? '<a href="' + esc(inv.pdfUrl) + '" target="_blank" rel="noopener">&#128196; PDF</a>' : '<button disabled>PDF</button>') + '<a href="' + esc(inv.signUrl) + '" target="_blank" rel="noopener">&#9998; Sign</a><a href="' + esc(inv.printUrl) + '" target="_blank" rel="noopener">&#128424; Print</a></div>' +
      (inv.type !== 'estimate' && !inv.paid ? '<div class="card"><div class="lab">Mark paid</div><div class="btnrow"><button data-paid="cash" class="primary">Cash</button><button data-paid="check">Check</button><button data-paid="zelle">Zelle</button><button data-paid="card">Card</button><button data-paid="cashapp">Cash App</button><button data-paid="venmo">Venmo</button></div><div class="sub">Square card payments are picked up automatically.</div></div>' : '') +
      '<p class="sub">Sign and Print links work for 2 hours; reopen the invoice for fresh ones.</p>';
  }
  function readLines() { return Array.from(document.querySelectorAll('#lines .line')).map(r => ({ desc: r.querySelector('[data-f="desc"]').value.trim(), qty: Number(r.querySelector('[data-f="qty"]').value) || 1, price: r.querySelector('[data-f="price"]').value === '' ? '' : Number(r.querySelector('[data-f="price"]').value) })); }
  async function openInvoiceDraft() {
    const r = await call('invoiceDraft', { num: state.lead.lead.num });
    if (!r.ok) { if (!C.isUnauthorized(r)) toast(r.error || 'Could not start an invoice', true); return; }
    state.inv = { number: '', name: r.draft.name, vehicle: r.draft.vehicle, lines: r.draft.lines.length ? r.draft.lines : [{ desc: '', qty: 1, price: '' }] };
    state.view = 'invoice'; render();
  }
  async function openInvoice(number) {
    const r = await call('invoiceGet', { number: number });
    if (!r.ok) { if (!C.isUnauthorized(r)) toast(r.error || 'Could not open the invoice', true); return; }
    state.inv = r.invoice; state.view = 'invoice'; render();
  }
  async function createInvoice(type) {
    const lines = readLines();
    if (!lines.length || !lines.every(C.lineValid)) { toast('Every line needs a description and a price', true); return; }
    $('mkInvoice').disabled = true; $('mkEstimate').disabled = true;
    const r = await call('invoiceCreate', { num: state.lead.lead.num, lines: lines, type: type });
    if (!r.ok) { if (!C.isUnauthorized(r)) toast(r.error || 'Could not create', true); if ($('mkInvoice')) { $('mkInvoice').disabled = false; $('mkEstimate').disabled = false; } return; }
    toast((type === 'estimate' ? 'Estimate ' : 'Invoice ') + r.invoice.number + ' created, PDF is in Telegram too');
    state.inv = r.invoice; render();
  }
  async function invoicePaid(method) {
    const number = state.inv.number;
    document.querySelectorAll('#invoiceBox [data-paid]').forEach(b => { b.disabled = true; });
    const r = await call('invoicePaid', { number: number, method: method });
    if (!r.ok) { if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true); return; }
    toast(r.text ? r.text.split('\n')[0] : 'Paid'); ['open', 'today', 'done'].forEach(f => store.del('lm_leads_' + f)); state.leads = {};
    state.inv = r.invoice; render();   // repeated:true тоже приходит сюда с первым текстом и тем же чеком
  }
  $('invoiceBox').addEventListener('click', e => {
    const t = e.target.closest('button, a'); if (!t || t.tagName === 'A') return;
    if (t.id === 'addLine') { dispatch({ type: 'lines', lines: readLines().concat([{ desc: '', qty: 1, price: '' }]) }); return; }
    if (t.dataset.del !== undefined) { const L = readLines(); L.splice(Number(t.dataset.del), 1); dispatch({ type: 'lines', lines: L.length ? L : [{ desc: '', qty: 1, price: '' }] }); return; }
    if (t.id === 'mkInvoice') return withBtn(t, () => createInvoice('invoice'));
    if (t.id === 'mkEstimate') return withBtn(t, () => createInvoice('estimate'));
    if (t.dataset.close === 'inv') { state.inv = null; state.view = 'lead'; render(); return; }
    if (t.dataset.paid) return withBtn(t, () => invoicePaid(t.dataset.paid));
  });
  $('invoiceBox').addEventListener('input', e => { if (e.target.closest('#lines') && $('invTotal')) { const L = readLines(); if (state.inv) state.inv.lines = L; $('invTotal').textContent = C.fmtMoney(C.invoiceTotal(L)); } });   // набранное живёт в state: перерисовка не стирает

  // ---------- money ----------
  function moneyDefaults() {
    if (!state.month) state.month = C.currentMonth();
    if (!state.moneyMode) state.moneyMode = 'day';   // Дима 2026-11-16: сначала видно, сколько заработано сегодня
    if (!state.moneyDay) state.moneyDay = C.currentDay();
    if (!state.moneyWeek) state.moneyWeek = C.weekStart(C.currentDay());
    if (!state.moneyRange) state.moneyRange = C.rangeNorm('', '');   // вкладка Range (Дима 2026-12-21): по умолчанию с 1-го числа по сегодня
  }
  function renderMoney() {
    moneyDefaults();
    const m = state.money, box = $('moneyBox'), month = state.month, isDay = state.moneyMode === 'day', isWeek = state.moneyMode === 'week', isRange = state.moneyMode === 'range', rg = state.moneyRange, day = state.moneyDay, wk = state.moneyWeek;
    const tile = (lab, val, cls, sub) => '<div class="tile"><div class="lab">' + lab + '</div><div class="val ' + (cls || '') + '">' + val + '</div>' + [].concat(sub || []).filter(Boolean).map(x => '<div class="tsub">' + esc(x) + '</div>').join('') + '</div>';
    let html = '<div class="tabs">' + [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['range', 'Range']].map(t => '<button data-mode="' + t[0] + '" class="' + (state.moneyMode === t[0] ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div>';
    html += isRange ? '<div class="mhead rng"><input type="date" id="rgFrom" aria-label="From" value="' + rg.from + '" max="' + C.currentDay() + '"><span>&#8211;</span><input type="date" id="rgTo" aria-label="To" value="' + rg.to + '" max="' + C.currentDay() + '"></div>'
      : isWeek ? '<div class="mhead"><button class="iconbtn" data-w="-1" aria-label="Previous week">&#8249;</button><b>' + C.weekLabel(wk) + '</b><button class="iconbtn" data-w="1" aria-label="Next week"' + (wk >= C.weekStart(C.currentDay()) ? ' disabled' : '') + '>&#8250;</button></div>'
      : isDay
      ? '<div class="mhead"><button class="iconbtn" data-d="-1" aria-label="Previous day">&#8249;</button><b>' + C.dayLabel(day) + '</b><button class="iconbtn" data-d="1" aria-label="Next day"' + (day >= C.currentDay() ? ' disabled' : '') + '>&#8250;</button></div>'
      : '<div class="mhead"><button class="iconbtn" data-m="-1" aria-label="Previous month">&#8249;</button><b>' + C.monthLabel(month) + '</b><button class="iconbtn" data-m="1" aria-label="Next month">&#8250;</button></div>';
    if (!m) { html += '<p class="muted">Loading…</p>'; box.innerHTML = html; return; }
    const headLen = html.length;   // шапка (Day/Week/Month, стрелки) работает и пока показан прошлый ответ
    const MS = C.moneyShown(m);   // доли коллегам за лиды не в приходе и не в расходе (Дима 2026-12-30), прибыль та же
    if (isDay || isWeek || isRange) html += '<div class="today" data-inclist="1"><div class="lab">' + (isWeek ? 'Earned this week' : isRange ? 'Earned · ' + esc(C.rangeLabel(rg.from, rg.to)) : 'Earned') + '</div><div class="big">' + C.fmtMoney(MS.income) + '</div><div class="muted">' + esc([C.daySummary(m.recent, m.miles, m.incomes), C.colleagueNote(m)].filter(Boolean).join(' · ')) + '</div></div>';
    html += '<div class="tiles">' + tile('Income', C.fmtMoney(MS.income)).replace('<div class="tile">', '<div class="tile tap" data-inclist="1">') + tile('Expenses', C.fmtMoney(MS.expenses)).replace('<div class="tile">', '<div class="tile tap" data-explist="1">') + tile('Profit', C.fmtMoney(MS.profit), MS.profit >= 0 ? 'pos' : 'neg') + tile('Miles', C.fmtMiles(m.miles) || '0 mi', '', [C.mileDeductLine(m), C.elecLine(m)]) + '</div>';
    const TX = C.taxCard(m.tax);   // налоговая отложка (бот v422): к переводу, отложено и переведено за год
    if (TX) html += '<div class="card checks tax"><div class="lab">🏦 ' + esc(TX.lab) + '</div><div class="row1 chk"><span>' + esc(TX.main) + '</span>' + (m.tax.started ? '<button data-taxsent="' + TX.owe + '">Transferred</button>' : '') + '</div><div class="sub">' + esc(TX.sub) + '</div></div>';
    const TL = C.teslaLines(m);
    if (TL.length) html += '<div class="card tesla"><div class="lab">⚡ Tesla</div>' + TL.map(x => '<div class="sub">' + esc(x) + '</div>').join('') + '</div>';
    const P = state.payEdit, U = m.unpaid || [];
    if (U.length) html += '<div class="card checks unpaid"><div class="lab">Not paid yet</div>' + U.map(u => '<div class="row1 chk"><span>' + esc(C.unpaidLine(u)) + (u.quoted ? ' <span class="muted">· quoted ' + C.fmtMoney(u.quoted) + '</span>' : '') + '</span><button data-pay="' + u.num + '">Add payment</button></div>' + (P && P.where === 'row' && P.num === u.num ? paySheetHtml() : '')).join('') + '</div>';
    if (m.checks && m.checks.length) html += '<div class="card checks"><div class="lab">Checks not cashed</div>' + m.checks.map(c => '<div class="row1 chk"><span>' + esc(C.checkLine(c)) + '</span><b>' + C.fmtMoney(c.amount) + '</b><button data-cash="' + c.row + '" data-amt="' + c.amount + '">Cashed</button></div>').join('') + (m.checks.length > 1 ? '<div class="total"><span>Total</span><span>' + C.fmtMoney(m.checksTotal) + '</span></div>' : '') + '</div>';
    const jobsOpen = !!(state.fold.jobs || (state.keyEdit && state.keyEdit.where !== 'lead'));
    if (m.jobs && m.jobs.length) html += '<div class="card jobs fold' + (jobsOpen ? ' on' : '') + '"><div class="fhead" data-fold="jobs"><div class="lab">Jobs · costs</div><span class="chev">' + (jobsOpen ? '&#9662;' : '&#9656;') + '</span></div><div class="sub jsum" data-fold="jobs">' + esc(C.jobsSummary(m.jobsTotals)) + '</div>' + (!jobsOpen ? '</div>' : m.jobs.map(j => '<div class="job' + (state.keyEdit && state.keyEdit.num === j.num ? ' open' : '') + '" data-job="' + j.num + '"><div class="row1"><span>#' + j.num + ' · ' + esc(j.title) + '</span><b>' + C.fmtMoney(j.net) + '</b></div>' + C.jobKeyLines(j).map((ln, i, a) => '<div class="sub">🔑 ' + esc(ln) + (i === 0 && j.auto && j.key ? ' <span class="auto">auto</span>' : '') + (i === a.length - 1 ? ' · paid ' + C.fmtMoney(j.paid) : '') + '</div>').join('') + (C.jobExtrasLine(j) ? '<div class="sub">🧾 ' + esc(C.jobExtrasLine(j)) + '</div>' : '') + (C.jobMilesLine(j) ? '<div class="sub">🚗 ' + esc(C.jobMilesLine(j)) + '</div>' : '') + (C.jobKeyhubLine(j) ? '<div class="sub">🤝 ' + esc(C.jobKeyhubLine(j)) + ' <button class="linkcopy" data-khcopy="' + j.num + '" aria-label="Copy message for Sasha">&#10697; Copy for Sasha</button> <button class="linkcopy" data-khpct="' + j.num + '" data-pct="' + C.keyhubPct(j) + '" aria-label="Change Keyhub percent">' + C.keyhubPct(j) + '% &#9998;</button></div>' : '') + (C.jobTaxLine(j) ? '<div class="sub">🏦 ' + esc(C.jobTaxLine(j)) + '</div>' : '') + (state.keyEdit && state.keyEdit.num === j.num ? keySheetHtml() : '') + '</div>').join('') + '<div class="sub" style="margin-top:6px">Tap a job to fix the key. Profit above already counts keys and job costs (PIN codes) as expenses on the day you paid.</div></div>');
    const CL = C.collInPeriod(m.colleagues, state.moneyMode, { day: day, week: wk, month: month, range: rg }), CE = state.collEdit;   // только отданные в этот период (Дима 2026-12-22)
    const collOpen_ = !!(state.fold.coll || CE);
    if (CL.length) html += '<div class="card coll fold' + (collOpen_ ? ' on' : '') + '"><div class="fhead" data-fold="coll"><div class="lab">With colleagues</div><span class="chev">' + (collOpen_ ? '&#9662;' : '&#9656;') + '</span></div>' + (!collOpen_ ? '<div class="sub" data-fold="coll">' + esc(C.collSummary(CL)) + '</div></div>' : CL.map(c => '<div class="cjob' + (CE && CE.num === c.num ? ' open' : '') + '" data-coll="' + c.num + '"><div class="row1"><span>#' + c.num + (c.name ? ' ' + esc(c.name) : '') + (c.title ? ' · ' + esc(c.title) : '') + '</span>' + (c.state === 'owed' ? '<b>' + C.fmtMoney(c.expect) + '</b>' : '') + '</div><div class="sub">&#129309; ' + esc(C.collLine(c)) + '</div>' + (CE && CE.num === c.num ? collSheetHtml(c) : '') + '</div>').join('') +
      '<div class="sub" style="margin-top:6px">Tap a job: he did it, he paid you, or take it back.</div></div>');
    html += '<div class="btnrow two"><button class="primary" id="addInc">+ Income</button><button class="primary" id="addExp">+ Expense</button></div><div id="incSheet">' + (P && P.where === 'pick' ? paySheetHtml() : state.payPick ? payPickHtml() : '') + '</div><div id="expSheet"></div>';
    html += '<div class="lab" style="margin:8px 2px 6px;color:var(--muted);font-size:13px;text-transform:uppercase;letter-spacing:.05em">' + (isDay ? 'This day' : isWeek ? 'This week' : isRange ? 'These dates' : 'Latest') + '</div>';
    html += m.recent.length ? '<div class="ops">' + m.recent.map(o => '<div class="op"><div class="t"><div>' + esc(o.title) + '</div><div>' + esc([o.date, o.note].filter(Boolean).join(' · ').slice(0, 80)) + (o.check ? ' <span class="ck ' + (o.check === 'cashed' ? 'cashed' : 'uncashed') + '">' + (o.check === 'cashed' ? 'check cashed' : 'check not cashed') + '</span>' : '') + '</div></div><div class="a ' + (o.kind === 'income' ? 'in' : o.kind === 'miles' ? 'mi' : '') + '">' + (o.kind === 'miles' ? C.fmtMiles(o.amount) : (o.kind === 'income' ? '+' : '-') + C.fmtMoney(o.amount)) + '</div></div>').join('') + '</div>' : '<p class="muted">' + (isDay ? 'Nothing recorded this day.' : isWeek ? 'Nothing recorded this week.' : isRange ? 'Nothing recorded in these dates.' : 'No entries this month.') + '</p>';
    if (state.moneyStale) html = html.slice(0, headLen) + '<div class="stale">' + html.slice(headLen) + '</div>';
    box.innerHTML = html;
  }
  // ---------- доход по лиду (Дима 2026-11-20: «как добавить доход? нет кнопки, надо чтоб по каждому лиду было легко») ----------
  function payPickHtml() {
    const open = state.leads.open, list = state.payChoices = C.incomeChoices(state.money && state.money.unpaid, open ? open.leads : []);
    return '<div class="sheet psheet"><h3>Income: which job?</h3>' +
      (list.length ? '<div class="klist">' + list.map((c, i) => '<button class="kitem" data-pchoice="' + i + '"><span>' + esc(c.label) + '</span><span class="muted">' + (c.done ? 'done, not paid' : 'open') + (c.quoted ? ' · quoted ' + C.fmtMoney(c.quoted) : '') + '</span></button>').join('') + '</div>' : '') +
      (open ? (list.length ? '' : '<p class="muted">No open jobs and nothing unpaid. Income is recorded per lead.</p>') : '<p class="muted">Loading leads…</p>') +
      '<div class="row"><button class="secondary" data-pclose="1">Cancel</button></div></div>';
  }
  function paySheetHtml() {
    const P = state.payEdit;
    if (P.mode === 'hand') return '<div class="sheet psheet"><h3>' + esc(P.label) + '</h3><div class="sub">A colleague did this job: who?</div>' + handForm(P.who, P.hwho, P.hamt) + '<div class="row"><button class="secondary" data-pback="1">Back</button><button class="primary" data-phsave="1">Save</button></div></div>';
    return '<div class="sheet psheet"><h3>' + esc(P.label) + '</h3><div class="row"><input id="payAmt" type="number" inputmode="decimal" step="0.01" placeholder="Amount $" value="' + esc(P.amt) + '"></div>' + chips('ppay', C.paymentOptions, P.pay) +
      (P.colleague ? '<div class="sub">Colleague job: your share is counted, not income.</div>' : '') + (P.done ? '' : '<div class="sub">The lead will be marked Done.</div>') +
      (P.done ? '<div class="row"><button class="secondary" data-pnone="1">No charge</button><button class="secondary" data-phand="1">&#129309; Colleague did it</button></div>' : '') +
      '<div class="row"><button class="secondary" data-pclose="1">Cancel</button><button class="primary" data-psave="1">Record</button></div></div>';
  }
  function payOpen(c, where) { state.payEdit = { num: c.num, label: c.label, amt: c.quoted ? String(c.quoted) : '', pay: 'cash', done: !!c.done, colleague: !!c.colleague, where: where }; state.payPick = false; $('expSheet').innerHTML = ''; render(); const i = $('payAmt'); if (i) i.scrollIntoView({ block: 'center' }); }
  async function payPick() {
    state.payEdit = null; state.payPick = true; render();
    if (C.needsLeads(state, 'open', Date.now())) await loadLeadsInner('open');   // dispatch('leads') перерисует список
    const el = $('incSheet'); if (el && el.firstChild) el.scrollIntoView({ block: 'nearest' });
  }
  async function saveHand(btn) {
    const P = state.payEdit; if (!P) return;
    const who = C.handoffWho(P.who, P.hwho), r = await withBtn(btn, () => call('leadHandoff', { num: P.num, who: who, amount: Number(P.hamt) || 0 }));
    if (r.ok) { ['open', 'today', 'done'].forEach(f => store.del('lm_leads_' + f)); state.leads = {}; toast('Handed off' + (who ? ' to ' + who : '')); loadMoney(); }
    else if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true);
  }
  async function savePay(btn, none) {
    const P = state.payEdit; if (!P) return;
    const amt = none ? 0 : C.payAmount(P.amt);
    if (amt === null) { toast('Enter the amount', true); return; }
    const r = await withBtn(btn, () => none ? call('leadNoCharge', { num: P.num }) : call('leadDone', { num: P.num, amount: amt, payment: P.pay, colleague: P.colleague ? 'colleague' : '' }));
    if (r.ok) { ['open', 'today', 'done'].forEach(f => store.del('lm_leads_' + f)); state.leads = {}; toast(none ? 'Marked: no charge' : 'Recorded ' + C.fmtMoney(amt)); loadMoney(); }
    else if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true);
  }
  // ---------- лиды у коллег (Дима 2026-11-20: «пусть висит, как будто должен; не факт, что коллега возьмёт») ----------
  function collSheetHtml(c) {
    const E = state.collEdit, A = C.collActions(c);
    return '<div class="sheet csheet">' +
      '<div class="row"><input data-cf="job" type="number" inputmode="decimal" step="0.01" placeholder="Job amount $" value="' + esc(E.job) + '"><button class="secondary" data-cjob="1">He did it</button></div>' +
      '<div class="row"><input data-cf="paid" type="number" inputmode="decimal" step="0.01" placeholder="He paid me $" value="' + esc(E.paid) + '"><button class="primary" data-cpaid="1">Got paid</button></div>' +
      '<div class="sub">He did it: tap only when he really finished the job, then your share is counted as owed. Got paid: recorded as your income today.</div>' +
      '<div class="row wrap">' + (A.back ? '<button class="secondary" data-cback="1">Back to me</button>' : '') + (A.lost ? '<button class="secondary danger" data-clost="1">Lost</button>' : '') + (A.nothing ? '<button class="secondary" data-cnone="1">Nothing owed</button>' : '') +
      '<button class="secondary" data-copen="1">Open lead</button><button class="secondary" data-cclose="1">Close</button></div></div>';
  }
  function collOpen(num) {
    if (state.collEdit && state.collEdit.num === num) { state.collEdit = null; render(); return; }
    const c = ((state.money && state.money.colleagues) || []).filter(x => x.num === num)[0]; if (!c) return;
    state.collEdit = { num: num, job: c.job ? String(c.job) : c.agreed ? String(c.agreed) : '', paid: c.expect ? String(c.expect) : '' }; state.keyEdit = null; state.payEdit = null; state.payPick = false; render();
  }
  async function collAct(btn, kind) {
    const E = state.collEdit; if (!E) return;
    const c = ((state.money && state.money.colleagues) || []).filter(x => x.num === E.num)[0] || {};
    let req, msg;
    if (kind === 'job') { const a = C.payAmount(E.job); if (a === null) { toast('Enter the job amount', true); return; } req = ['leadDone', { num: E.num, amount: a, payment: '', colleague: c.who || 'colleague' }]; msg = 'Job ' + C.fmtMoney(a) + ' saved'; }
    else if (kind === 'paid') { const a = C.payAmount(E.paid); if (a === null) { toast('Enter what he paid you', true); return; } req = ['leadColleaguePaid', { num: E.num, amount: a }]; msg = 'Recorded ' + C.fmtMoney(a); }
    else if (kind === 'back') { req = ['leadTakeBack', { num: E.num }]; msg = 'Lead #' + E.num + ' is back in Open'; }
    else if (kind === 'lost') { req = ['leadStatus', { num: E.num, status: 'lost', note: 'colleague did not take it' }]; msg = 'Marked lost'; }
    else { req = ['leadNoCharge', { num: E.num }]; msg = 'Nothing owed'; }
    const r = await withBtn(btn, () => call(req[0], req[1]));
    if (r.ok) { ['open', 'today', 'done'].forEach(f => store.del('lm_leads_' + f)); state.leads = {}; toast(msg); loadMoney(); }
    else if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true);
  }
  // ---------- ключ по работе (Дима 2026-11-16) ----------
  function keyListHtml() {
    const k = state.keyEdit; if (!k) return '';
    if (!k.items) return '<p class="muted">Loading stock…</p>';
    const list = C.filterStock(k.items, k.q).slice(0, 40);
    let html = list.map((it, i) => '<button class="kitem' + (it.name === k.sel ? ' on' : '') + '" data-kitem="' + i + '"><span>' + esc(it.name) + '</span><span class="muted">' + it.qty + ' pcs · ' + (it.est ? '~' : '') + C.fmtMoney(it.unit) + '</span></button>').join('');
    if (k.q.trim() && !list.length) html += '<button class="kitem' + (k.sel === k.q.trim() ? ' on' : '') + '" data-kcustom="1"><span>Not in stock: “' + esc(k.q.trim()) + '”</span></button>';
    k.shown = list;
    return html;
  }
  function keySheetHtml() {
    const k = state.keyEdit;
    const saved = k.keys || [];
    const savedHtml = saved.length ? '<div class="kkeys"><div class="sub">Keys on this job:</div>' + saved.map(x => '<div class="kkey"><span>' + esc(C.savedKeyLine(x)) + '</span><button class="secondary' + (k.rm === x.row ? ' danger' : '') + '" data-krm="' + x.row + '">' + (k.rm === x.row ? 'Remove' : '✕') + '</button></div>').join('') + '<div class="sub">Add another key below.</div></div>' : '';
    return '<div class="sheet ksheet">' + savedHtml + '<input id="kq" placeholder="Search stock: Ford, N5F, flip…" value="' + esc(k.q) + '" autocomplete="off"><div class="klist" id="klist">' + keyListHtml() + '</div>' +
      '<div class="row"><label class="fld">Cost per key $<input id="kunit" type="number" inputmode="decimal" step="0.01" value="' + (k.unit === '' ? '' : esc(String(k.unit))) + '"></label><label class="fld">Keys<input id="kqty" type="number" inputmode="numeric" min="1" max="10" value="' + k.qty + '"></label></div>' +
      '<label class="chk"><input id="ktake" type="checkbox"' + (k.take ? ' checked' : '') + '> Take from stock (−' + k.qty + ')</label>' +
      '<div class="row"><button class="secondary" data-knone="1">No key</button><button class="secondary" data-kclose="1">Cancel</button><button class="primary" data-ksave="1">' + (saved.length ? '+ Add key' : 'Save') + '</button></div></div>';
  }
  // Выбор ключа живёт в Money (Jobs) и в карточке лида после Done (where: 'lead', Дима 2026-11-23: «когда Done, сразу списать со стока»)
  function keyLeadHtml() { const k = state.keyEdit; return '<h3>&#128273; #' + k.num + (k.vehicle ? ' ' + esc(k.vehicle) : '') + ': which key did you use?</h3><div class="sub">Pick it and keep “Take from stock” checked so stock stays right. No key = lockout or the customer’s key.</div>' + keySheetHtml(); }
  function keyRefresh() {
    const k = state.keyEdit;
    if (k && k.where === 'lead') { const el = $('sheet'); if (!el.hidden && state.sheet) el.innerHTML = keyLeadHtml(); return; }
    render();
  }
  function keyDone(msg) {
    const lead = state.keyEdit && state.keyEdit.where === 'lead';
    state.keyEdit = null; toast(msg);
    if (lead) closeSheet(); else loadMoney();
  }
  /** Кнопки выбора ключа (общие для Money и карточки лида) → true, если нажата одна из них */
  function keyClick(t) {
    if (!state.keyEdit) return false;
    if (t.dataset.kitem !== undefined) { const it = (state.keyEdit.shown || [])[Number(t.dataset.kitem)]; if (it) { state.keyEdit.sel = it.name; state.keyEdit.unit = it.unit; keyRefresh(); } return true; }
    if (t.dataset.kcustom) { state.keyEdit.sel = state.keyEdit.q.trim(); state.keyEdit.take = false; keyRefresh(); return true; }
    if (t.dataset.kclose) { const lead = state.keyEdit.where === 'lead'; state.keyEdit = null; if (lead) closeSheet(); else render(); return true; }
    if (t.dataset.knone) { saveKey(t, true); return true; }
    if (t.dataset.ksave) { saveKey(t, false); return true; }
    if (t.dataset.krm) { removeKey(t, Number(t.dataset.krm)); return true; }
    return false;
  }
  function keyInput(e, root) {
    const k = state.keyEdit; if (!k) return;
    if (e.target.id === 'kq') { k.q = e.target.value; const l = root.querySelector('#klist'); if (l) l.innerHTML = keyListHtml(); }
    else if (e.target.id === 'kunit') k.unit = e.target.value;
    else if (e.target.id === 'kqty') { k.qty = Math.max(1, Math.min(10, Number(e.target.value) || 1)); }
    else if (e.target.id === 'ktake') k.take = e.target.checked;
  }
  /** Карточка лида: окно выбора ключа со списанием из стока. ask — jobKey из ответа leadDone, null — по ссылке «Other key» из Telegram */
  async function openKeyAsk(num, ask) {
    state.keyEdit = C.keyAskEdit(num, ask);
    sheet(keyLeadHtml());
    const r = await call('jobKeyOptions', { num: num });
    const k = state.keyEdit; if (!k || k.num !== num || k.where !== 'lead') return;
    if (!r.ok) { state.keyEdit = null; closeSheet(); if (!C.isUnauthorized(r)) toast(r.error || 'Could not load stock', true); return; }
    k.items = r.items; if (Array.isArray(r.keys)) k.keys = r.keys; if (!k.vehicle) k.vehicle = r.vehicle || '';
    if (!k.q) k.q = C.makeWord(r.vehicle || k.vehicle);   // как в Money: список сразу по марке, угаданный ключ остаётся выбранным
    keyRefresh();
  }
  async function openKey(num) {
    if (state.keyEdit && state.keyEdit.num === num) { state.keyEdit = null; render(); return; }
    const j = (state.money.jobs || []).filter(x => x.num === num)[0]; if (!j) return;
    const hasSaved = !j.auto && (j.keys || []).length > 0, guessed = !hasSaved && j.key && !/\(average\)$/.test(j.key);
    state.keyEdit = { num: num, q: guessed ? '' : C.makeWord(String(j.title).split(' · ')[0]), sel: guessed ? j.key : '', unit: hasSaved ? '' : j.key ? j.unit : '', qty: hasSaved ? 1 : j.qty || 1, take: true, items: null,
      keys: hasSaved ? j.keys.map(x => ({ row: x.row, name: x.name, unit: x.unit, qty: x.qty, est: x.est, off: x.off })) : [], rm: 0 };
    render();
    const r = await call('jobKeyOptions', { num: num });
    if (!state.keyEdit || state.keyEdit.num !== num) return;
    if (r.ok) { state.keyEdit.items = r.items; if (Array.isArray(r.keys)) state.keyEdit.keys = r.keys; if (state.keyEdit.sel && !state.keyEdit.q) state.keyEdit.q = C.makeWord(r.vehicle || String(j.title).split(' · ')[0]); if (r.saved && r.saved.off > 0) state.keyEdit.take = true; render(); }
    else { state.keyEdit = null; render(); if (!C.isUnauthorized(r)) toast(r.error || 'Could not load stock', true); }
  }
  async function saveKey(btn, none) {
    const k = state.keyEdit; if (!k) return;
    const body = { num: k.num };
    if (none) body.none = true;
    else {
      if (!k.sel) { toast('Pick a key from the list', true); return; }
      const unit = Number(k.unit); if (k.unit === '' || !(unit >= 0)) { toast('Enter the key cost', true); return; }
      Object.assign(body, { name: k.sel, unit: unit, qty: Math.max(1, Number(k.qty) || 1), take: !!k.take && (k.items || []).some(it => it.name === k.sel) });
    }
    const add = !none && (k.keys || []).length > 0;   // у работы уже есть записанные ключи: ещё один (бот v288)
    const r = await withBtn(btn, () => call(add ? 'jobKeyAdd' : 'jobKeySet', body));
    if (r.ok) { keyDone(r.text || 'Saved'); } else if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true);
  }
  async function removeKey(btn, row) {
    const k = state.keyEdit; if (!k) return;
    if (k.rm !== row) { k.rm = row; keyRefresh(); return; }   // первый тап: «Remove», второй убирает
    const x = (k.keys || []).filter(e => e.row === row)[0]; if (!x) return;
    const r = await withBtn(btn, () => call('jobKeyRemove', { num: k.num, row: row, name: x.name }));
    if (r.ok) keyDone(r.text || 'Removed'); else { k.rm = 0; if (!C.isUnauthorized(r)) toast(r.error || 'Not removed', true); keyRefresh(); }
  }
  $('moneyBox').addEventListener('input', e => {
    if (e.target.id === 'payAmt' && state.payEdit) { state.payEdit.amt = e.target.value; return; }
    if (state.collEdit && e.target.dataset.cf) { state.collEdit[e.target.dataset.cf] = e.target.value; return; }
    if (state.payEdit && e.target.dataset.f === 'who') { state.payEdit.hwho = e.target.value; return; }
    if (state.payEdit && e.target.dataset.f === 'amt') { state.payEdit.hamt = e.target.value; return; }
    keyInput(e, $('moneyBox'));
  });
  // окно «за что доход» (Дима 2026-12-21): по нажатию на Earned / Income
  function incomePopup() {
    const m = state.money; if (!m || state.moneyStale) return;
    const isDay = state.moneyMode === 'day', L = C.incomeList(m, !isDay);
    const head = isDay ? C.dayLabel(state.moneyDay) : state.moneyMode === 'week' ? C.weekLabel(state.moneyWeek) : state.moneyMode === 'range' ? C.rangeLabel(state.moneyRange.from, state.moneyRange.to) : C.monthLabel(state.month);
    const box = document.createElement('div'); box.className = 'pop'; box.id = 'incPop';
    box.innerHTML = '<div class="popcard" role="dialog" aria-label="Income"><div class="pophead"><b>Income · ' + esc(head) + '</b><button class="iconbtn" data-popclose="1" aria-label="Close">&#10005;</button></div>' +
      (L.length ? '<div class="poplist">' + L.map((x, i) => '<div class="prow"><span class="pt">' + (i + 1) + '. ' + (x.when ? '<span class="muted">' + x.when + '</span> ' : '') + esc(x.title) +
          (x.pays ? '<br><span class="muted small">' + esc(x.pays) + '</span>' : '') + (x.share ? '<br><span class="muted small">' + esc(C.incomeShareLabel(x)) + '</span>' : '') + '</span>' +
          (x.share ? '<span class="pamt"><b class="pfull">' + C.fmtMoney(x.amount) + '</b><b class="pnet">' + C.fmtMoney(x.net) + '</b></span>' : '<b>' + C.fmtMoney(x.amount) + '</b>') + '</div>').join('') + '</div>' +
        '<div class="prow ptotal"><span>Total</span><b' + (C.incomeNet(L, m.income) !== null ? ' class="pfull"' : '') + '>' + C.fmtMoney(m.income) + '</b></div>' +
        (C.incomeNet(L, m.income) !== null ? '<div class="prow ptotal"><span>Kept after shares</span><b class="pnet">' + C.fmtMoney(C.incomeNet(L, m.income)) + '</b></div>' : '') : '<p class="muted">No income in this period.</p>') + '</div>';
    box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-popclose]')) box.remove(); });
    const old = $('incPop'); if (old) old.remove();
    document.body.appendChild(box);
  }
  // окно «куда потрачено» (Дима 2026-12-31): по нажатию на Expenses, как у доходов. Доли коллегам за лиды не входят (их нет и в плитке)
  function expensePopup() {
    const m = state.money; if (!m || state.moneyStale) return;
    const isDay = state.moneyMode === 'day', L = C.expenseList(m, !isDay), cats = C.expenseCats(m);
    const head = isDay ? C.dayLabel(state.moneyDay) : state.moneyMode === 'week' ? C.weekLabel(state.moneyWeek) : state.moneyMode === 'range' ? C.rangeLabel(state.moneyRange.from, state.moneyRange.to) : C.monthLabel(state.month);
    const box = document.createElement('div'); box.className = 'pop'; box.id = 'expPop';
    box.innerHTML = '<div class="popcard" role="dialog" aria-label="Expenses"><div class="pophead"><b>Expenses · ' + esc(head) + '</b><button class="iconbtn" data-popclose="1" aria-label="Close">&#10005;</button></div>' +
      (L.length ? '<div class="poplist">' + L.map((x, i) => '<div class="prow"><span class="pt">' + (i + 1) + '. ' + (x.when ? '<span class="muted">' + x.when + '</span> ' : '') + esc(x.title) +
          (x.sub ? '<br><span class="muted small">' + esc(x.sub) + '</span>' : '') + '</span><b>' + C.fmtMoney(x.amount) + '</b></div>').join('') + '</div>' +
        '<div class="prow ptotal"><span>Total</span><b>' + C.fmtMoney(C.moneyShown(m).expenses) + '</b></div>' +
        (cats.length ? '<div class="popcats"><div class="muted small">By category</div>' + cats.map(c => '<div class="prow"><span>' + esc(c.cat) + '</span><b>' + C.fmtMoney(c.amount) + '</b></div>').join('') + '</div>' : '') : '<p class="muted">No expenses in this period.</p>') + '</div>';
    box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-popclose]')) box.remove(); });
    const old = $('expPop'); if (old) old.remove();
    document.body.appendChild(box);
  }
  $('moneyBox').addEventListener('click', e => {
    if (e.target.closest('[data-inclist]')) { incomePopup(); return; }
    if (e.target.closest('[data-explist]')) { expensePopup(); return; }
    const kh = e.target.closest('[data-khcopy]'); if (kh) { const jb = ((state.money && state.money.jobs) || []).find(x => String(x.num) === kh.dataset.khcopy); const t = C.keyhubMsg(jb); copyText(t).then(ok => toast(ok ? 'Copied for Sasha: ' + (jb && jb.keyhub ? C.fmtMoney(jb.keyhub.share) : '') : 'Could not copy', !ok)); return; }
    if (e.target.closest('.ksheet, .csheet')) return;
    const fh = e.target.closest('[data-fold]'); if (fh) { const k = fh.dataset.fold; state.fold[k] = !(state.fold[k] || (k === 'coll' ? state.collEdit : state.keyEdit)); if (!state.fold[k]) { if (k === 'coll') state.collEdit = null; else state.keyEdit = null; } render(); return; }
    const cr = e.target.closest('[data-coll]'); if (cr) { collOpen(Number(cr.dataset.coll)); return; }
    const row = e.target.closest('[data-job]'); if (row) openKey(Number(row.dataset.job));
  });
  async function loadMoney(month) {
    if (month) state.month = month;
    moneyDefaults();
    const ask = state.moneyMode === 'range' ? { from: state.moneyRange.from, to: state.moneyRange.to } : state.moneyMode === 'day' ? { day: state.moneyDay } : state.moneyMode === 'week' ? { week: state.moneyWeek } : { month: state.month }, key = JSON.stringify(ask);
    const cached = C.moneyCacheGet(moneyCache, key);
    state.moneyKey = key; state.money = cached; state.moneyStale = !!cached; state.keyEdit = null; state.payEdit = null; state.payPick = false; state.collEdit = null; render();
    const r = await call('money', ask);
    if (state.moneyKey !== key) return;   // пока грузилось, переключили день/месяц
    if (r.ok) { state.money = r; state.moneyStale = false; moneyCache = C.moneyCachePut(moneyCache, key, r, 6); store.set('lm_money', moneyCache); render(); } else if (!C.isUnauthorized(r)) toast(r.error || 'Could not load', true);
  }
  $('moneyBox').addEventListener('change', e => {   // вкладка Range: выбрали дату — сразу считаем
    const id = e.target.id; if (id !== 'rgFrom' && id !== 'rgTo') return;
    const f = $('rgFrom').value, t = $('rgTo').value; if (!f || !t) return;
    state.moneyRange = C.rangeNorm(f, t); return loadMoney();
  });
  async function ensureMeta() { if (state.meta) return state.meta; const r = await call('meta'); if (r.ok) state.meta = r; return state.meta; }
  async function expenseSheet() {
    const meta = await ensureMeta(); if (!meta) { toast('Could not load categories', true); return; }
    const opts = list => list.map(c => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
    $('expSheet').innerHTML = '<div class="sheet"><h3>New expense</h3>' + chips('scope', ['business', 'personal'], 'business') +
      '<div class="row"><input id="exAmt" type="number" inputmode="decimal" step="0.01" placeholder="Amount $"><input id="exVendor" placeholder="Where (store, service)"></div>' +
      '<select id="exCat" data-b="' + esc(JSON.stringify(meta.categories)) + '" data-p="' + esc(JSON.stringify(meta.personalCategories)) + '">' + opts(meta.categories) + '</select>' +
      '<input id="exDesc" placeholder="What (optional)"><div class="row"><button class="secondary" data-close="exp">Cancel</button><button class="primary" id="goExp">Save</button></div></div>';
  }
  $('moneyBox').addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.m) return loadMoney(C.shiftMonth(state.month, Number(t.dataset.m)));
    if (t.dataset.d) { const nd = C.shiftDay(state.moneyDay, Number(t.dataset.d)); if (nd > C.currentDay()) return; state.moneyDay = nd; return loadMoney(); }
    if (t.dataset.w) { const nw = C.shiftDay(state.moneyWeek, 7 * Number(t.dataset.w)); if (nw > C.weekStart(C.currentDay())) return; state.moneyWeek = nw; return loadMoney(); }
    if (t.dataset.mode) { const curW = C.weekStart(C.currentDay()); if (t.dataset.mode === state.moneyMode) { if (t.dataset.mode === 'day' && state.moneyDay !== C.currentDay()) { state.moneyDay = C.currentDay(); return loadMoney(); } if (t.dataset.mode === 'week' && state.moneyWeek !== curW) { state.moneyWeek = curW; return loadMoney(); } return; } state.moneyMode = t.dataset.mode; if (state.moneyMode === 'day') state.moneyDay = C.currentDay(); if (state.moneyMode === 'week') state.moneyWeek = curW; return loadMoney(); }
    if (keyClick(t)) return;
    if (t.dataset.khpct) {   // процент доли Keyhub на эту работу (Дима 2027-01-01: по умолчанию 50, для европейских машин меняем)
      const v = prompt('Keyhub share for #' + t.dataset.khpct + ', percent:\n50 = normal job (OBD)\n30 = complex (module off, soldering, board work): 70 to me', t.dataset.pct || '50');
      if (v === null) return;
      const p = C.pctInput(v); if (p === null) return toast('Enter a percent from 1 to 100', true);
      const r = await withBtn(t, () => call('keyhubPct', { num: Number(t.dataset.khpct), pct: p }));
      if (r.ok) { toast(r.text || 'Saved'); loadMoney(); } else if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true);
      return;
    }
    if (t.dataset.taxsent !== undefined) {   // перевод на налоговый savings: сумма по умолчанию = к переводу, можно поменять
      const v = prompt('How much did you move to tax savings?', Number(t.dataset.taxsent) > 0 ? String(t.dataset.taxsent) : '');
      if (v === null) return;
      const a = Math.round(Number(String(v).replace(/[$,\s]/g, '')) * 100) / 100;
      if (!(a > 0)) return toast('Enter an amount', true);
      const r = await withBtn(t, () => call('taxSent', { amount: a }));
      if (r.ok) { toast(r.text || 'Recorded'); loadMoney(); } else if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true);
      return;
    }
    if (t.dataset.cash) {
      const r = await withBtn(t, () => call('checkCashed', { row: Number(t.dataset.cash), amount: Number(t.dataset.amt) }));
      if (r.ok) { toast(r.text || 'Check cashed'); loadMoney(); } else if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true);
      return;
    }
    if (t.dataset.cjob) return collAct(t, 'job');
    if (t.dataset.cpaid) return collAct(t, 'paid');
    if (t.dataset.cback) return collAct(t, 'back');
    if (t.dataset.clost) return collAct(t, 'lost');
    if (t.dataset.cnone) return collAct(t, 'none');
    if (t.dataset.copen && state.collEdit) { const n = state.collEdit.num; state.collEdit = null; return withBtn(t, () => openLead(n)); }
    if (t.dataset.cclose) { state.collEdit = null; render(); return; }
    if (t.dataset.pay) { const u = (state.money.unpaid || []).filter(x => x.num === Number(t.dataset.pay))[0]; if (u) payOpen(C.incomeChoices([u], [])[0], 'row'); return; }
    if (t.dataset.pchoice !== undefined) { const c = (state.payChoices || [])[Number(t.dataset.pchoice)]; if (c) payOpen(c, 'pick'); return; }
    if (t.dataset.pclose) { state.payEdit = null; state.payPick = false; render(); return; }
    if (t.dataset.psave) return savePay(t, false);
    if (t.dataset.pnone) return savePay(t, true);
    if (t.dataset.phand && state.payEdit) { await withBtn(t, ensureMeta); if (state.payEdit) { state.payEdit.mode = 'hand'; render(); } return; }
    if (t.dataset.pback && state.payEdit) { state.payEdit.mode = ''; render(); return; }
    if (t.dataset.phsave) return saveHand(t);
    if (t.closest('[data-chips="who"]')) { t.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t)); if (state.payEdit) state.payEdit.who = t.dataset.v; return; }
    if (t.closest('[data-chips="ppay"]')) { t.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t)); if (state.payEdit) state.payEdit.pay = t.dataset.v; return; }
    if (t.id === 'addInc') return withBtn(t, payPick);
    if (t.id === 'addExp') { state.payEdit = null; state.payPick = false; render(); return withBtn($('addExp'), expenseSheet); }
    if (t.dataset.close === 'exp') { $('expSheet').innerHTML = ''; return; }
    if (t.closest('[data-chips="scope"]')) { t.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === t)); const sel = $('exCat'), list = JSON.parse(sel.dataset[t.dataset.v === 'personal' ? 'p' : 'b']); sel.innerHTML = list.map(c => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join(''); return; }
    if (t.id === 'goExp') {
      const amt = Number($('exAmt').value), vendor = $('exVendor').value.trim();
      if (!(amt > 0)) { toast('Enter the amount', true); return; } if (!vendor) { toast('Where was it?', true); return; }
      const r = await withBtn(t, () => call('expenseAdd', { amount: amt, vendor: vendor, category: $('exCat').value, scope: chipVal('scope'), description: $('exDesc').value.trim() }));
        if (r.ok) { toast(r.text ? r.text.split('\n')[0] : 'Saved'); loadMoney(); } else { t.disabled = false; if (!C.isUnauthorized(r)) toast(r.error || 'Not saved', true); }
    }
  });

  // ---------- events ----------
  $('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const code = $('code').value.replace(/\D/g, '');
    $('loginErr').hidden = true;
    if (code.length !== 6) { $('loginErr').textContent = 'Enter the 6-digit code from the bot.'; $('loginErr').hidden = false; return; }
    const r = await call('auth', { code: code });
    if (r.ok && r.key) { $('code').value = ''; dispatch({ type: 'key', key: r.key }); loadLeads('open', true); }
    else { $('loginErr').textContent = r.error || 'Could not sign in'; $('loginErr').hidden = false; }
  });
  $('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.filter === 'today' && state.filter === 'today' && $('dayMenu').hidden) {   // второй тап по Today: выбрать день недели
      const td = C.currentDay(new Date()); $('dayMenu').innerHTML = C.dayOptions(Date.now()).map(d => { const v = d.ymd === td ? '' : d.ymd; return '<button data-day="' + v + '" class="' + (v === state.day ? 'on' : '') + '">' + d.label + '</button>'; }).join(''); $('dayMenu').hidden = false; return; }
    $('dayMenu').hidden = true; state.filter = b.dataset.filter; render(); if (state.filter === 'search') $('leadSearch').focus(); loadLeads(state.filter, false); });
  let searchT = 0;   // поиск по лидам (Дима 2026-12-04): ждём паузу в наборе, потом спрашиваем бота
  $('leadSearch').addEventListener('input', e => { clearTimeout(searchT); const v = e.target.value; searchT = setTimeout(() => { state.q = v; render(); loadLeads('search', false); }, 350); });
  $('leadSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchT); state.q = e.target.value; e.target.blur(); render(); loadLeads('search', false); } });
  $('dayMenu').addEventListener('click', e => { const b = e.target.closest('button[data-day]'); if (!b) return; $('dayMenu').hidden = true; state.day = b.dataset.day; render(); loadLeads('today', false); });
  $('leadList').addEventListener('click', e => { const li = e.target.closest('li'); if (!li || li.classList.contains('loading')) return; li.classList.add('loading'); openLead(Number(li.dataset.num), true).finally(() => li.classList.remove('loading')); });
  $('back').addEventListener('click', () => { closeSheet(); if (state.view === 'links' && !state.key) { state.view = 'login'; render(); return; } if (state.view === 'invoice' && state.lead) { state.view = 'lead'; render(); openLead(state.lead.lead.num); return; } state.lead = null; state.view = 'leads'; render(); if (C.needsLeads(state, keyFor(state.filter), Date.now())) loadLeads(state.filter, true); });
  $('leadCard').addEventListener('click', e => {
    const r = e.target.closest('[data-inv]'); if (r) { openInvoice(r.dataset.inv); return; }
    const t = e.target.closest('button[data-tocar]'); if (t) { if (!t.disabled) withBtn(t, toCar); return; }   // 🧭 To Tesla рядом с Go (Дима 2026-12-14)
    const c = e.target.closest('[data-copy]'); if (c) { copyText(c.dataset.copy).then(ok => toast(ok ? 'Address copied' : 'Could not copy', !ok)); return; }
    const g = e.target.closest('a[data-go]');
    // iPhone: open the Google Maps app by its own scheme (a web link from the home-screen app would stay in the browser).
    // No timed fallback: iOS may first ask "Open in Google Maps?", and a timer would also open the web page behind it.
    if (g && /iPhone|iPad|iPod/.test(navigator.userAgent) && state.lead) { e.preventDefault(); location.href = C.gmapsAppUrl(state.lead.lead.address); }
  });
  $('loginLinks').addEventListener('click', () => { state.view = 'links'; render(); });
  $('linkSearch').addEventListener('input', e => { linkQ = e.target.value; renderLinks(); });
  $('linksBox').addEventListener('click', e => { const b = e.target.closest('[data-lcopy]'); if (b) copyText(b.dataset.lcopy).then(ok => toast(ok ? 'Link copied' : 'Could not copy', !ok)); });
  $('refresh').addEventListener('click', () => { if (state.view === 'lead' && state.lead) openLead(state.lead.lead.num); else if (state.view === 'leads') loadLeads(state.filter, true); else if (state.view === 'money') loadMoney(); else if (state.view === 'invoice' && state.inv && state.inv.number) openInvoice(state.inv.number); });
  $('nav').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; closeSheet(); state.view = b.dataset.go; render(); if (state.view === 'leads') loadLeads(state.filter, false); if (state.view === 'money') loadMoney(); });
  window.addEventListener('online', () => dispatch({ type: 'offline', on: false }));
  window.addEventListener('offline', () => dispatch({ type: 'offline', on: true }));

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  render();
  if (state.key) loadLeads('open', false);
  const linkNum = C.keyLinkNum(location.search);   // «Other key» из Telegram: открыть лид и выбор ключа
  if (linkNum) { try { history.replaceState(null, '', location.pathname); } catch (e) {} if (state.key) openLead(linkNum).then(() => { if (state.view === 'lead' && state.lead && state.lead.lead.num === linkNum) openKeyAsk(linkNum, null); }); }
})();

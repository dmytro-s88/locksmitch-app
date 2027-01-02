const test = require('node:test'), assert = require('node:assert'), C = require('./core.js');
test('parseResponse non-json', () => { const r = C.parseResponse('<html>Moved</html>'); assert.equal(r.ok, false); assert.match(r.error, /did not answer/); });
test('parseResponse ok', () => assert.deepEqual(C.parseResponse('{"ok":true,"a":1}'), { ok: true, a: 1 }));
test('unauthorized clears key', () => { const s = C.reduce({ key: 'k', view: 'leads' }, { type: 'unauthorized' }); assert.equal(s.key, ''); assert.equal(s.view, 'login'); });
test('sortLeads urgent first then newest', () => { const L = [{ num: 1, date: '2026-11-07', urgent: false }, { num: 2, date: '2026-11-05', urgent: true }, { num: 3, date: '2026-11-07', urgent: false }]; assert.deepEqual(C.sortLeads(L).map(x => x.num), [2, 3, 1]); });
test('urls', () => { assert.equal(C.telUrl('6785495406'), 'tel:+16785495406'); assert.equal(C.telUrl(''), ''); assert.equal(C.mapsUrl(''), ''); });
test('google maps urls', () => {
  assert.equal(C.mapsUrl('440 Ansley Park Way, Cumming, GA'), 'https://www.google.com/maps/dir/?api=1&destination=440%20Ansley%20Park%20Way%2C%20Cumming%2C%20GA&travelmode=driving');
  assert.equal(C.gmapsAppUrl('64 New Brunswick Ct'), 'comgooglemaps://?daddr=64%20New%20Brunswick%20Ct&directionsmode=driving');
  assert.equal(C.gmapsAppUrl('  '), '');
});
test('money and miles', () => { assert.equal(C.fmtMoney(1234), '$1,234.00'); assert.equal(C.fmtMiles(11.3), '11.3 mi'); assert.equal(C.fmtMiles(null), ''); assert.equal(C.invoiceTotal([{ qty: 2, price: 10.005 }, { qty: '', price: 5 }]), 25.01); });
test('leadPatch then rollback restores', () => { const s0 = { lead: { lead: { num: 22, status: 'Needs contact', statusKey: 'new' } }, pending: {} };
  const s1 = C.reduce(s0, { type: 'leadPatch', num: 22, patch: { status: 'Call back', statusKey: 'callback' } });
  assert.equal(s1.lead.lead.status, 'Call back'); assert.equal(s1.pending[22], true);
  const s2 = C.reduce(s1, { type: 'leadRollback', num: 22 }); assert.equal(s2.lead.lead.status, 'Needs contact'); assert.equal(s2.lead.lead.statusKey, 'new'); assert.equal(s2.pending[22], undefined); });
test('leadPatch marks pending flag and leadSettled clears it', () => { const s1 = C.reduce({ lead: { lead: { num: 5 } }, pending: {} }, { type: 'leadPatch', num: 5, patch: { usd: 180 } });
  assert.equal(s1.pending[5], true); const s2 = C.reduce(s1, { type: 'leadSettled', num: 5 }); assert.equal(s2.pending[5], undefined); assert.equal(s2.lead.lead.usd, 180); assert.deepEqual(C.paymentOptions, ['cash', 'check', 'zelle', 'card', 'square', 'cashapp', 'venmo']); assert.equal(C.payLabel('cashapp'), 'Cash App'); assert.equal(C.payLabel('zelle'), 'Zelle'); });
test('lineValid rejects empty desc and NaN price', () => { assert.equal(C.lineValid({ desc: 'Key', qty: 1, price: 150 }), true); assert.equal(C.lineValid({ desc: '', qty: 1, price: 150 }), false); assert.equal(C.lineValid({ desc: 'Key', qty: 1, price: 'abc' }), false); assert.equal(C.lineValid({ desc: 'Free', qty: 1, price: 0 }), true); });
test('invoice total updates after lines event', () => { const s = C.reduce({ inv: { lines: [{ desc: 'a', qty: 1, price: 10 }] } }, { type: 'lines', lines: [{ desc: 'a', qty: 2, price: 10 }, { desc: 'b', qty: 1, price: 5.5 }] }); assert.equal(s.inv.lines.length, 2); assert.equal(C.invoiceTotal(s.inv.lines), 25.5); });
test('monthLabel', () => { assert.equal(C.monthLabel('2026-11'), 'November 2026'); assert.equal(C.monthLabel('2026-01'), 'January 2026'); });
test('shiftMonth across year', () => { assert.equal(C.shiftMonth('2026-01', -1), '2025-12'); assert.equal(C.shiftMonth('2026-12', 1), '2027-01'); assert.equal(C.shiftMonth('2026-11', -1), '2026-10'); });
test('currentMonth uses local date', () => { const d = new Date(2026, 10, 30, 23, 30); assert.equal(C.currentMonth(d), '2026-11'); assert.equal(C.currentMonth(new Date(2026, 0, 1, 0, 5)), '2026-01'); });
test('fmtPhone handles odd lengths', () => { assert.equal(C.fmtPhone('6785495406'), '(678) 549-5406'); assert.equal(C.fmtPhone('5495406'), '549-5406'); assert.equal(C.fmtPhone(''), ''); assert.equal(C.fmtPhone('16785495406'), '(678) 549-5406'); });
test('needsLeads when box missing or stale', () => { const now = 1000000; assert.equal(C.needsLeads({ leads: {} }, 'open', now), true); assert.equal(C.needsLeads({ leads: { open: { at: now - 1000, leads: [] } } }, 'open', now), false); assert.equal(C.needsLeads({ leads: { open: { at: now - 61000, leads: [] } } }, 'open', now), true); });
test('offline event keeps invoice draft and view', () => { const s = C.reduce({ view: 'invoice', inv: { lines: [{ desc: 'x', qty: 1, price: 5 }] } }, { type: 'offline', on: true }); assert.equal(s.view, 'invoice'); assert.equal(s.inv.lines[0].desc, 'x'); assert.equal(s.offline, true); });
test('unauthorized clears cached leads', () => { const s = C.reduce({ key: 'k', leads: { open: { at: 1, leads: [{ num: 1 }] } } }, { type: 'unauthorized' }); assert.deepEqual(s.leads, {}); });
test('statusText shows visit time for scheduled leads', () => {
  assert.equal(C.statusText({ status: 'Scheduled', statusKey: 'scheduled', visit: 'Mon 11/16, 12:00 PM' }), 'Scheduled · Mon 11/16, 12:00 PM');
  assert.equal(C.statusText({ status: 'Scheduled', statusKey: 'scheduled', visit: '' }), 'Scheduled · no time set');
  assert.equal(C.statusText({ status: 'Needs contact', statusKey: 'new', visit: 'Mon 11/16' }), 'Needs contact');
  assert.equal(C.statusText({ status: 'Done', statusKey: 'done' }), 'Done');
  assert.equal(C.statusText({ status: 'Scheduled', statusKey: 'scheduled' }), 'Scheduled'); });
test('dayOptions: tomorrow, today, yesterday, then weekday dates for a week', () => {
  const now = new Date(2026, 10, 15, 19, 43).getTime();   // Sun Nov 15 2026, local time
  const o = C.dayOptions(now);
  assert.equal(o.length, 8);
  assert.deepEqual(o[0], { ymd: '2026-11-16', label: 'Tomorrow' });
  assert.deepEqual(o[1], { ymd: '2026-11-15', label: 'Today' });
  assert.deepEqual(o[2], { ymd: '2026-11-14', label: 'Yesterday' });
  assert.deepEqual(o[3], { ymd: '2026-11-13', label: 'Fri 11/13' });
  assert.deepEqual(o[7], { ymd: '2026-11-09', label: 'Mon 11/9' });
  assert.equal(C.dayOptions(new Date(2026, 11, 31, 22).getTime())[0].ymd, '2027-01-01'); });
test('leadsKey separates days of the Today tab', () => {
  assert.equal(C.leadsKey('open', '2026-11-14'), 'open');
  assert.equal(C.leadsKey('today', ''), 'today');
  assert.equal(C.leadsKey('today', '2026-11-14'), 'today:2026-11-14'); });
test('shiftDay across month and year', () => { assert.equal(C.shiftDay('2026-11-01', -1), '2026-10-31'); assert.equal(C.shiftDay('2026-12-31', 1), '2027-01-01'); assert.equal(C.shiftDay('2026-11-16', 0), '2026-11-16'); assert.equal(C.shiftDay('bad', 1), ''); });
test('currentDay uses local date', () => { assert.equal(C.currentDay(new Date(2026, 10, 16, 23, 50)), '2026-11-16'); assert.equal(C.currentDay(new Date(2026, 0, 1, 0, 5)), '2026-01-01'); });
test('dayLabel: Today, Yesterday, then weekday date', () => { const now = new Date(2026, 10, 16, 10); assert.equal(C.dayLabel('2026-11-16', now), 'Today'); assert.equal(C.dayLabel('2026-11-15', now), 'Yesterday'); assert.equal(C.dayLabel('2026-11-13', now), 'Fri 11/13'); assert.equal(C.dayLabel('2025-12-31', now), 'Wed 12/31/2025'); });
test('daySummary: payments count and miles', () => { assert.equal(C.daySummary([{ kind: 'income' }, { kind: 'income' }, { kind: 'expense' }, { kind: 'miles' }], 88.4), '2 payments · 88.4 mi'); assert.equal(C.daySummary([{ kind: 'income' }], 0), '1 payment'); assert.equal(C.daySummary([], 0), 'No payments yet'); });
test('checkLine: lead number, car, date', () => { const now = new Date(2026, 10, 18, 10); assert.equal(C.checkLine({ num: 35, title: '2020 Lexus RX · key programming', date: '2026-11-16' }, now), '#35 · 2020 Lexus RX · key programming · Mon 11/16'); assert.equal(C.checkLine({ num: 0, title: 'Check', date: '2026-11-18' }, now), 'Check · Today'); });
test('statusClass knows thinking and parts', () => { assert.equal(C.statusClass('thinking'), 'st-thinking'); assert.equal(C.statusClass('parts'), 'st-parts'); assert.equal(C.statusClass('weird'), 'st-new'); });
test('jobKeyLine: kit parts (super chip, blade) shown after the key', () => {
  assert.equal(C.jobKeyLine({ key: 'Xhorse Toyota Flip (Wired)', unit: 7.9, qty: 1, est: false, kit: [{ name: 'Super chip (VVDI Super Chip XT27A)', unit: 1.69 }, { name: 'Blade (TR47)', unit: 0.8 }] }), 'Xhorse Toyota Flip (Wired) · $7.90 + chip $1.69 + blade $0.80');
  assert.equal(C.jobKeyLine({ key: 'X Wired', unit: 8, qty: 2, est: true, kit: [{ name: 'Super chip', unit: 2, est: true }] }), 'X Wired · ~$8.00 + chip ~$2.00 × 2');
  assert.equal(C.jobKeyLine({ key: 'X Wired', unit: 7.9, qty: 1, est: true, keyEst: false, kit: [{ name: 'Super chip', unit: 2, est: true }] }), 'X Wired · $7.90 + chip ~$2.00'); });
test('jobKeyLine: key and cost, estimate marked, no key reason', () => {
  assert.equal(C.jobKeyLine({ key: 'SUPALAND Ford flip', unit: 16.03, qty: 1, cost: 16.03, est: false, auto: true }), 'SUPALAND Ford flip · $16.03');
  assert.equal(C.jobKeyLine({ key: 'Remote key (average)', unit: 8.93, qty: 2, cost: 17.86, est: true }), 'Remote key (average) · ~$8.93 × 2');
  assert.equal(C.jobKeyLine({ key: '', why: 'lockout' }), 'No key · lockout');
  assert.equal(C.jobKeyLine({ key: '', why: '' }), 'No key'); });
test('jobsSummary: other job costs shown only when there are some', () => {
  assert.equal(C.jobsSummary({ paid: 200, keys: 20, other: 42, net: 138, est: false }), 'Paid $200.00 · Keys $20.00 · Other $42.00 · Left $138.00'); });
test('jobExtrasLine: vendor and amount of each job cost', () => {
  assert.equal(C.jobExtrasLine({ extras: [{ vendor: 'AutoCode', amount: 42, what: 'PIN' }, { vendor: 'Keys4Less', amount: 8.5 }] }), 'AutoCode $42.00 · Keys4Less $8.50');
  assert.equal(C.jobExtrasLine({ extras: [] }), ''); assert.equal(C.jobExtrasLine({}), ''); });
test('leadCodes: VIN and PIN rows only when present', () => {
  assert.deepEqual(C.leadCodes({ vin: '3KPF34AD7ME292169', pin: '4821' }), [{ lab: 'VIN', val: '3KPF34AD7ME292169' }, { lab: 'PIN', val: '4821' }]);
  assert.deepEqual(C.leadCodes({ vin: '', pin: '' }), []); assert.deepEqual(C.leadCodes({}), []); });
test('jobsSummary: paid, keys, left', () => {
  assert.equal(C.jobsSummary({ paid: 1926, keys: 131.47, net: 1794.53, est: true }), 'Paid $1,926.00 · Keys ~$131.47 · Left $1,794.53');
  assert.equal(C.jobsSummary({ paid: 250, keys: 16.03, net: 233.97, est: false }), 'Paid $250.00 · Keys $16.03 · Left $233.97'); });
test('makeWord: make from the vehicle', () => { assert.equal(C.makeWord('2019 Ford Ranger'), 'Ford'); assert.equal(C.makeWord('Honda Ridgeline'), 'Honda'); assert.equal(C.makeWord('2016 Chevy Colorado'), 'Chevrolet'); assert.equal(C.makeWord(''), ''); });
test('filterStock: every word must match, in stock first', () => {
  const items = [{ name: 'Ford 4 Button Remote Head Key 164-R7976', qty: 0 }, { name: 'SUPALAND Ford 3-button flip key fob, N5F-A08TAA', qty: 1 }, { name: 'Honda Smart Key', qty: 2 }];
  assert.deepEqual(C.filterStock(items, 'ford').map(i => i.qty), [1, 0]);
  assert.deepEqual(C.filterStock(items, 'ford flip').map(i => i.name), ['SUPALAND Ford 3-button flip key fob, N5F-A08TAA']);
  assert.deepEqual(C.filterStock(items, 'n5fa08').length, 1);
  assert.equal(C.filterStock(items, '').length, 3); });
// оплата по лиду (Дима 2026-11-20: «как добавить доход? нет кнопки, надо чтоб по каждому лиду было легко»)
test('needsPayment: a done lead with nothing received', () => {
  assert.equal(C.needsPayment({ statusKey: 'done', usd: 0 }), true);
  assert.equal(C.needsPayment({ statusKey: 'done', usd: 100 }), false);
  assert.equal(C.needsPayment({ statusKey: 'done', usd: 0, colleague: true }), false);
  assert.equal(C.needsPayment({ statusKey: 'done', usd: 0, noCharge: true }), false);
  assert.equal(C.needsPayment({ statusKey: 'scheduled', usd: 0 }), false);
  assert.equal(C.needsPayment(null), false); });
test('unpaidLine: lead number with name, car, day', () => { const now = new Date(2026, 10, 20, 7);
  assert.equal(C.unpaidLine({ num: 60, name: 'Tim', title: '2017 Dodge Ram Truck · lockout', date: '2026-11-20' }, now), '#60 Tim · 2017 Dodge Ram Truck · lockout · Today');
  assert.equal(C.unpaidLine({ num: 36, name: '', title: '', date: '2026-11-13' }, now), '#36 · Fri 11/13'); });
test('payAmount: a positive amount or null', () => {
  assert.equal(C.payAmount('100'), 100); assert.equal(C.payAmount(' 75.50 '), 75.5); assert.equal(C.payAmount(''), null); assert.equal(C.payAmount('0'), null); assert.equal(C.payAmount('-5'), null); assert.equal(C.payAmount('abc'), null); });
test('incomeChoices: unpaid done jobs first, then open leads, no doubles', () => {
  const list = C.incomeChoices([{ num: 60, name: 'Tim', title: 'Ram · lockout', date: '2026-11-20', quoted: 100 }],
    [{ num: 61, name: 'Ann', vehicle: 'Kia Soul', service: 'spare key', quoted: 150, colleague: false, statusKey: 'scheduled' }, { num: 60, name: 'Tim', vehicle: 'Ram', service: 'lockout', statusKey: 'new' }, { num: 62, vehicle: '', service: '', colleague: true, statusKey: 'new' }]);
  assert.deepEqual(list, [{ num: 60, label: '#60 Tim · Ram · lockout', quoted: 100, done: true, colleague: false }, { num: 61, label: '#61 Ann · Kia Soul · spare key', quoted: 150, done: false, colleague: false }, { num: 62, label: '#62', quoted: 0, done: false, colleague: true }]);
  assert.deepEqual(C.incomeChoices(null, null), []); });
// hand-off (Дима 2026-11-20: «когда я отдал другому локсмиту, чтобы у меня этот лид не светился»)
test('canHandoff: any lead that is not lost and has no payment of your own', () => {
  assert.equal(C.canHandoff({ statusKey: 'new', usd: 0 }), true);
  assert.equal(C.canHandoff({ statusKey: 'done', usd: 0 }), true);
  assert.equal(C.canHandoff({ statusKey: 'done', usd: 350 }), false);
  assert.equal(C.canHandoff({ statusKey: 'done', usd: 50, colleague: true }), true);
  assert.equal(C.canHandoff({ statusKey: 'lost', usd: 0 }), false);
  assert.equal(C.canHandoff({ statusKey: 'spam', usd: 0 }), false);
  assert.equal(C.canHandoff(null), false); });
test('handoffWho: a typed name wins over the chip', () => {
  assert.equal(C.handoffWho('Sasha', ''), 'Sasha'); assert.equal(C.handoffWho('Sasha', '  Vlad '), 'Vlad'); assert.equal(C.handoffWho('', ''), ''); assert.equal(C.handoffWho(undefined, null), ''); });
// карточка With colleagues (Дима 2026-11-20: «пусть висит, как будто должен; не факт, что коллега возьмёт»)
test('collLine: who and where the job stands', () => {
  assert.equal(C.collLine({ who: 'Vlad', state: 'waiting', done: false }), 'Vlad · handed off, waiting');
  assert.equal(C.collLine({ who: '', state: 'waiting', done: true }), 'Colleague · done, amount not set');
  assert.equal(C.collLine({ who: 'OZ', state: 'owed', done: true, job: 200, expect: 100 }), 'OZ · owes you ~$100.00 of $200.00'); });
test('collActions: what can be done with a lead that is with a colleague', () => {
  assert.deepEqual(C.collActions({ state: 'waiting', done: false }), { job: true, paid: true, back: true, lost: true, nothing: false });
  assert.deepEqual(C.collActions({ state: 'waiting', done: true }), { job: true, paid: true, back: false, lost: false, nothing: true });
  assert.deepEqual(C.collActions({ state: 'owed', done: true }), { job: true, paid: true, back: false, lost: false, nothing: false }); });
test('collOwedTotal: sum of expected shares', () => { assert.equal(C.collOwedTotal([{ state: 'owed', expect: 100 }, { state: 'waiting', expect: 0 }, { state: 'owed', expect: 62.5 }]), 162.5); assert.equal(C.collOwedTotal(null), 0); });
// Дима 2026-11-20: кнопка «With warranty» должна быть и тогда, когда бот сам гарантию не поставил
test('thanksSwitch: the button offers the opposite of what the text has now', () => {
  assert.deepEqual(C.thanksSwitch('thanks', { warranty: true }), { kind: 'thanksnw', label: 'Without warranty' });
  assert.deepEqual(C.thanksSwitch('thanks', { warranty: false }), { kind: 'thanksw', label: 'With warranty' });
  assert.deepEqual(C.thanksSwitch('thanksw', { warranty: true }), { kind: 'thanksnw', label: 'Without warranty' });
  assert.deepEqual(C.thanksSwitch('thanksnw', { warranty: false }), { kind: 'thanksw', label: 'With warranty' });
  assert.deepEqual(C.thanksSwitch('thanks', {}), { kind: 'thanksnw', label: 'Without warranty' });   // old bot: no warranty field
  assert.deepEqual(C.thanksSwitch('thanksnw', {}), { kind: 'thanks', label: 'With warranty' }); });
test('jobKeyLines: one line per key when a job has several (bot v288)', () => {
  const j = { key: 'Autel Toyota 8A', unit: 26, qty: 2, keyEst: true, kit: [], keys: [{ name: 'Autel Toyota 8A', unit: 26, qty: 2, est: true, kit: [] }, { name: 'Honda smart', unit: 32.62, qty: 1, est: false, kit: [{ name: 'Blade (HON66)', unit: 1 }] }] };
  assert.deepEqual(C.jobKeyLines(j), ['Autel Toyota 8A · ~$26.00 × 2', 'Honda smart · $32.62 + blade $1.00']);
  assert.deepEqual(C.jobKeyLines({ key: 'SUPALAND', unit: 16.03, qty: 1, est: false, keys: [{ name: 'SUPALAND', unit: 16.03, qty: 1 }] }), ['SUPALAND · $16.03']);
  assert.deepEqual(C.jobKeyLines({ key: '', why: 'lockout', keys: [] }), ['No key · lockout']);
  assert.equal(C.savedKeyLine({ name: 'Autel Toyota 8A', unit: 26, qty: 2, est: true, off: 2 }), 'Autel Toyota 8A · ~$26.00 × 2 · from stock'); });
test('mileDeductLine: approximate IRS write-off under the Miles tile (Dima 2026-11-21)', () => {
  assert.equal(C.mileDeductLine({ miles: 113, mileDeduct: 85.88, mileRate: 0.76 }), '≈ $85.88 write-off · 76¢/mi');
  assert.equal(C.mileDeductLine({ miles: 10, mileDeduct: 7.25, mileRate: 0.725 }), '≈ $7.25 write-off · 72.5¢/mi');
  assert.equal(C.mileDeductLine({ miles: 0, mileDeduct: 0, mileRate: 0.76 }), '');
  assert.equal(C.mileDeductLine({ miles: 12 }), ''); });
test('weekStart: Monday of the week (Sunday belongs to the week before)', () => { assert.equal(C.weekStart('2026-11-21'), '2026-11-16'); assert.equal(C.weekStart('2026-11-16'), '2026-11-16'); assert.equal(C.weekStart('2026-11-22'), '2026-11-16'); assert.equal(C.weekStart('2026-11-23'), '2026-11-23'); assert.equal(C.weekStart('2027-01-01'), '2026-12-28'); assert.equal(C.weekStart('bad'), ''); });
test('weekLabel: This week, Last week, then date range', () => { const now = new Date(2026, 10, 21, 10); assert.equal(C.weekLabel('2026-11-16', now), 'This week'); assert.equal(C.weekLabel('2026-11-09', now), 'Last week'); assert.equal(C.weekLabel('2026-11-02', now), 'Nov 2 – 8'); assert.equal(C.weekLabel('2026-10-26', now), 'Oct 26 – Nov 1'); assert.equal(C.weekLabel('2025-12-29', now), 'Dec 29, 2025 – Jan 4, 2026'); });

test('keyAskEdit: stock guess preselected, average guess searches by make', () => {
  const a = C.keyAskEdit(54, { vehicle: '2019 Hyundai Santa Fe', guess: { name: 'Hyundai Smart Key TQ8-FOB-4F19', unit: 24.5, qty: 1, est: false, how: 'stock' } });
  assert.equal(a.sel, 'Hyundai Smart Key TQ8-FOB-4F19'); assert.equal(a.unit, 24.5); assert.equal(a.q, ''); assert.equal(a.take, true); assert.equal(a.where, 'lead'); assert.equal(a.qty, 1);
  const b = C.keyAskEdit(69, { vehicle: '2018 Honda Accord', guess: { name: 'Smart key (average)', unit: 23, qty: 2, est: true, how: 'avg' } });
  assert.equal(b.sel, ''); assert.equal(b.unit, ''); assert.equal(b.q, 'Honda'); assert.equal(b.qty, 2);
  const c = C.keyAskEdit(7, null);
  assert.equal(c.sel, ''); assert.equal(c.q, ''); assert.equal(c.qty, 1);
});
test('keyLinkNum: ?key=N from the Telegram button', () => {
  assert.equal(C.keyLinkNum('?key=54'), 54); assert.equal(C.keyLinkNum('?a=1&key=7'), 7); assert.equal(C.keyLinkNum('?key=54&x=1'), 54);
  assert.equal(C.keyLinkNum(''), 0); assert.equal(C.keyLinkNum('?key=abc'), 0); assert.equal(C.keyLinkNum('?monkey=5'), 0);
});
test('free job: Done with 0 means no charge, the pill and list say free', () => {
  assert.equal(C.isFreeAmount('0'), true); assert.equal(C.isFreeAmount(' 0.00 '), true);
  assert.equal(C.isFreeAmount(''), false); assert.equal(C.isFreeAmount('50'), false); assert.equal(C.isFreeAmount('abc'), false);
  assert.equal(C.statusText({ status: 'Done', statusKey: 'done', noCharge: true }), 'Done · free');
  assert.equal(C.statusText({ status: 'Done', statusKey: 'done' }), 'Done');
  assert.equal(C.needsPayment({ statusKey: 'done', usd: 0, noCharge: true }), false); });
test('hand-off: colleague jobs say so in the pill', () => {
  assert.equal(C.statusText({ status: 'Done', statusKey: 'done', colleague: true }), 'Done · hand off');
  assert.equal(C.statusText({ status: 'Need to contact', statusKey: 'new', colleague: true }), 'Handed off');
  assert.equal(C.statusText({ status: 'Lost', statusKey: 'lost', colleague: true }), 'Lost'); });

test('trips: line, job miles, who can add a trip', () => {
  assert.equal(C.tripsLine([{ date: '2026-11-28', miles: 18.6 }, { date: '2026-12-02', miles: 18.6 }]), '2 trips · 37.2 mi');
  assert.equal(C.tripsLine([{ miles: 10 }]), '1 trip · 10 mi'); assert.equal(C.tripsLine([]), ''); assert.equal(C.tripsLine(undefined), '');
  assert.equal(C.jobMilesLine({ miles: 55.8 }), '55.8 mi driven'); assert.equal(C.jobMilesLine({ miles: 0 }), ''); assert.equal(C.jobMilesLine({}), '');
  assert.ok(C.canTrip({ address: 'x', statusKey: 'done' })); assert.ok(C.canTrip({ address: 'x', statusKey: 'new' }));
  assert.ok(!C.canTrip({ address: '', statusKey: 'new' })); assert.ok(!C.canTrip({ address: 'x', colleague: true })); assert.ok(!C.canTrip({ address: 'x', statusKey: 'lost' })); assert.ok(!C.canTrip(null));
});
test('lead search: query normalized, own cache key, bot ranking kept (Miata #90, 2026-12-04)', () => {
  assert.equal(C.searchQuery('  Mazda   MIATA '), 'mazda miata'); assert.equal(C.searchQuery('m'), ''); assert.equal(C.searchQuery(''), ''); assert.equal(C.searchQuery(undefined), '');
  assert.equal(C.leadsKey('search', ' Miata '), 'search:miata'); assert.equal(C.leadsKey('search', 'm'), 'search:'); assert.equal(C.leadsKey('open', 'x'), 'open'); assert.equal(C.leadsKey('today', '2026-12-04'), 'today:2026-12-04');
  const s = C.reduce({ leads: {} }, { type: 'leads', filter: 'search:miata', leads: [{ num: 90, date: '2026-11-27' }, { num: 92, date: '2026-12-01', urgent: true }], at: 1 });
  assert.deepEqual(s.leads['search:miata'].leads.map(L => L.num), [90, 92]);
  const o = C.reduce({ leads: {} }, { type: 'leads', filter: 'open', leads: [{ num: 90, date: '2026-11-27' }, { num: 92, date: '2026-12-01' }], at: 1 });
  assert.deepEqual(o.leads.open.leads.map(L => L.num), [92, 90]);
});

test('elecLine and teslaLines: real electricity next to the mileage write-off (Dima 2026-12-06)', () => {
  const m = { miles: 30, mileDeduct: 22.8, elec: { carMiles: 42, kwh: 13, cost: 2.37, whmi: 310, cpm: 5.6, bizMiles: 30, bizCost: 1.64, bizEst: false, avgCpm: 5.6, since: { mi: 50, whmi: 300, partial: true } } };
  assert.equal(C.elecLine(m), '⚡ $1.64 electricity');
  assert.deepEqual(C.teslaLines(m), ['Car drove 42 mi · 310 Wh/mi · 13 kWh · $2.37 (5.6¢/mi)', 'Business 30 mi: write-off $22.80, electricity $1.64', 'Since last charge: 50 mi · 300 Wh/mi (counted from Dec 6)']);
  const est = { miles: 5, mileDeduct: 3.8, elec: { carMiles: 0, bizMiles: 5, bizCost: 0.28, bizEst: true, avgCpm: 5.6, gap: true } };
  assert.equal(C.elecLine(est), '⚡ ~$0.28 electricity');
  assert.deepEqual(C.teslaLines(est), ['Business 5 mi: write-off $3.80, electricity ~$0.28 (avg 5.6¢/mi)', 'A charge away from home was missed: real use is higher.']);
  assert.equal(C.elecLine({ miles: 5 }), ''); assert.deepEqual(C.teslaLines({}), []);
});

test('Supercharger line in the Tesla card: period sum from Tesla history (Dima 2026-12-27)', () => {
  const m = { miles: 30, mileDeduct: 22.8, sc: { n: 2, cost: 25.04, kwh: 61.3 }, elec: { carMiles: 42, kwh: 13, cost: 2.37, whmi: 310, cpm: 5.6 } };
  assert.equal(C.scLine(m), 'Supercharger: 2 charges · 61.3 kWh · $25.04');
  assert.deepEqual(C.teslaLines(m), ['Car drove 42 mi · 310 Wh/mi · 13 kWh · $2.37 (5.6¢/mi)', 'Supercharger: 2 charges · 61.3 kWh · $25.04']);
  assert.deepEqual(C.teslaLines({ sc: { n: 1, cost: 6, kwh: 0 } }), ['Supercharger: 1 charge · $6.00']);
  assert.equal(C.scLine({ sc: null }), ''); assert.equal(C.scLine({ sc: { n: 0 } }), '');
});

test('To Tesla button: open own lead with address only (bot v332)', () => {
  assert.equal(C.canToCar({ address: '1 Main St', statusKey: 'scheduled' }), true);
  assert.equal(C.canToCar({ address: '', statusKey: 'scheduled' }), false);
  assert.equal(C.canToCar({ address: '1 Main St', statusKey: 'done' }), true);
  assert.equal(C.canToCar({ address: '1 Main St', statusKey: 'lost' }), false);
  assert.equal(C.canToCar({ address: '1 Main St', statusKey: 'open', colleague: 'Sasha' }), false);
});

test('lead card opens at once from any loaded list (speed 2026-12-08)', () => {
  const leads = { open: { at: 1, leads: [{ num: 5, name: 'A' }] }, 'today:2026-12-07': { at: 1, leads: [{ num: 9, name: 'B' }] } };
  assert.deepEqual(C.leadFromLists(leads, 9), { lead: { num: 9, name: 'B' }, partial: true });
  assert.equal(C.leadFromLists(leads, 7), null); assert.equal(C.leadFromLists({}, 5), null); assert.equal(C.leadFromLists(null, 5), null);
  const p = C.leadFromLists(leads, 5); p.lead.name = 'changed'; assert.equal(leads.open.leads[0].name, 'A');   // копия, список не портится
});
test('money keeps the last answers per period, newest 6 (speed 2026-12-08)', () => {
  let c = {}; for (let i = 1; i <= 8; i++) c = C.moneyCachePut(c, 'k' + i, { income: i }, 6);
  assert.deepEqual(Object.keys(c.items).sort(), ['k3', 'k4', 'k5', 'k6', 'k7', 'k8']);
  assert.deepEqual(C.moneyCacheGet(c, 'k8'), { income: 8 }); assert.equal(C.moneyCacheGet(c, 'k1'), null); assert.equal(C.moneyCacheGet(null, 'k1'), null);
  c = C.moneyCachePut(c, 'k3', { income: 33 }, 6); c = C.moneyCachePut(c, 'k9', { income: 9 }, 6);
  assert.deepEqual(C.moneyCacheGet(c, 'k3'), { income: 33 }); assert.equal(C.moneyCacheGet(c, 'k4'), null);   // обновлённый k3 стал свежим, ушёл k4
});
test('channel tag: Facebook / Instagram from the lead source (2026-12-16)', () => {
  assert.deepEqual(C.channelTag({ source: 'Facebook Messenger' }), { label: 'Facebook', cls: 'ch-fb' });
  assert.deepEqual(C.channelTag({ source: 'Instagram Direct' }), { label: 'Instagram', cls: 'ch-ig' });
  assert.equal(C.channelTag({ source: 'Website: Google search' }), null);
  assert.equal(C.channelTag({}), null);
});
test('links: all https, unique urls, filter', () => {
  const all = C.LINKS.flatMap(g => g.items);
  assert.ok(all.length > 15);
  all.forEach(i => assert.match(i.url, /^https:\/\//));
  assert.equal(new Set(all.map(i => i.url)).size, all.length);
  assert.equal(C.filterLinks(C.LINKS, '').length, C.LINKS.length);
  const h = C.filterLinks(C.LINKS, 'hyundai').flatMap(g => g.items).map(i => i.name);
  assert.ok(h.includes('Hyundai Parts Deal')); assert.ok(!h.includes('fccid.io'));
  assert.deepEqual(C.filterLinks(C.LINKS, 'zzzz'), []);
});
// Money: карточки Jobs · costs и With colleagues свёрнуты по умолчанию (Дима 2026-12-20)
test('collSummary: one line for the folded With colleagues card, no money total (Dima 2026-12-20)', () => {
  assert.equal(C.collSummary([{ state: 'owed', expect: 600 }, { state: 'waiting' }, { state: 'waiting' }]), '3 jobs');
  assert.equal(C.collSummary([{ state: 'waiting' }]), '1 job');
  assert.equal(C.collSummary([]), ''); });
// тап по расходам (Дима 2026-12-31): куда потрачено за период, как у доходов
test('expenseList: bot expenseItems in order, category and note under the title', () => {
  const m = { expenseItems: [{ date: '2026-12-30', title: 'Square fee', note: 'Square fee', cat: 'Комиссии (Square, банк)', amount: 5.4 }, { date: '2026-12-30', title: 'ToyRollCode', note: 'rolling code · лид #333', cat: 'Доступы', amount: 20 }] };
  assert.deepEqual(C.expenseList(m, false), [{ when: '', title: 'Square fee', sub: 'Комиссии (Square, банк)', amount: 5.4 }, { when: '', title: 'ToyRollCode', sub: 'Доступы · rolling code · лид #333', amount: 20 }]);
  assert.deepEqual(C.expenseList(m, true).map(x => x.when), ['12/30', '12/30']);
  // старый ответ бота без expenseItems: из recent, только расходы, старые первыми
  const old = { recent: [{ kind: 'income', date: '2026-12-21', title: 'B', amount: 2 }, { kind: 'expense', date: '2026-12-21', title: 'Shop', amount: 5, note: 'tape' }, { kind: 'expense', date: '2026-12-20', title: 'Gas', amount: 9, note: '' }] };
  assert.deepEqual(C.expenseList(old, false).map(x => x.title + '|' + x.sub), ['Gas|', 'Shop|tape']);
  assert.deepEqual(C.expenseList(null, false), []);
});
test('expenseCats: totals by category, biggest first, empty when only one category', () => {
  const m = { expenseItems: [{ cat: 'Доступы', amount: 20 }, { cat: 'Ключи', amount: 35.5 }, { cat: 'Доступы', amount: 10 }, { cat: '', amount: 3 }] };
  assert.deepEqual(C.expenseCats(m), [{ cat: 'Ключи', amount: 35.5 }, { cat: 'Доступы', amount: 30 }, { cat: 'Other', amount: 3 }]);
  assert.deepEqual(C.expenseCats({ expenseItems: [{ cat: 'Ключи', amount: 5 }, { cat: 'Ключи', amount: 1 }] }), []);
  assert.deepEqual(C.expenseCats({ recent: [] }), []);
});
// тап по доходу (Дима 2026-12-21): машина · услуга и сумма, по порядку от первой работы
test('incomeList: bot incomes in order, short date only for week/month', () => {
  const m = { incomes: [{ date: '2026-12-20', title: '2019 Kia Soul · Spare key', amount: 180 }, { date: '2026-12-21', title: '2016 Toyota Corolla · Lockout', amount: 150 }] };
  assert.deepEqual(C.incomeList(m, false), [{ when: '', title: '2019 Kia Soul · Spare key', amount: 180 }, { when: '', title: '2016 Toyota Corolla · Lockout', amount: 150 }]);
  assert.deepEqual(C.incomeList(m, true).map(x => x.when), ['12/20', '12/21']);
  // старый ответ бота без incomes: из recent, только доходы, старые первыми
  const old = { recent: [{ kind: 'expense', date: '2026-12-21', title: 'Shop', amount: 5 }, { kind: 'income', date: '2026-12-21', title: 'B', amount: 2 }, { kind: 'income', date: '2026-12-20', title: 'A', amount: 1 }] };
  assert.deepEqual(C.incomeList(old, false).map(x => x.title), ['A', 'B']);
  assert.deepEqual(C.incomeList(null, false), []);
});
test('rangeNorm: swaps reversed, caps at today, defaults to month start..today (Дима 2026-12-21)', () => { const now = new Date(2026, 11, 21, 10);
  assert.deepEqual(C.rangeNorm('', '', now), { from: '2026-12-01', to: '2026-12-21' });
  assert.deepEqual(C.rangeNorm('2026-12-10', '2026-11-05', now), { from: '2026-11-05', to: '2026-12-10' });
  assert.deepEqual(C.rangeNorm('2026-12-10', '2027-01-03', now), { from: '2026-12-10', to: '2026-12-21' });
  assert.deepEqual(C.rangeNorm('2026-12-25', '2026-12-30', now), { from: '2026-12-21', to: '2026-12-21' }); });
test('rangeLabel: short dates, year only when not this year', () => { const now = new Date(2026, 11, 21, 10);
  assert.equal(C.rangeLabel('2026-12-01', '2026-12-21', now), 'Dec 1 \u2013 21');
  assert.equal(C.rangeLabel('2026-11-20', '2026-12-21', now), 'Nov 20 \u2013 Dec 21');
  assert.equal(C.rangeLabel('2026-12-05', '2026-12-05', now), 'Dec 5');
  assert.equal(C.rangeLabel('2025-12-29', '2026-01-04', now), 'Dec 29, 2025 \u2013 Jan 4, 2026'); });
test('daySummary: counts the full incomes list when given (long Range would cut recent)', () => {
  assert.equal(C.daySummary([{ kind: 'income' }, { kind: 'expense' }], 12, [{ amount: 1 }, { amount: 2 }, { amount: 3 }]), '3 payments · 12 mi');
  assert.equal(C.daySummary([{ kind: 'income' }], 0), '1 payment'); });
test('collInPeriod: With colleagues shows only jobs handed off in the chosen period (Дима 2026-12-22)', () => {
  const L = [{ num: 73, date: '2026-11-23' }, { num: 154, date: '2026-12-12' }, { num: 6, date: '2026-10-22' }, { num: 9, date: '2026-12-14' }, { num: 10 }];
  const nums = a => a.map(c => c.num);
  assert.deepEqual(nums(C.collInPeriod(L, 'day', { day: '2026-12-22' })), []);
  assert.deepEqual(nums(C.collInPeriod(L, 'day', { day: '2026-12-12' })), [154]);
  assert.deepEqual(nums(C.collInPeriod(L, 'week', { week: '2026-12-07' })), [154]);
  assert.deepEqual(nums(C.collInPeriod(L, 'week', { week: '2026-12-14' })), [9]);
  assert.deepEqual(nums(C.collInPeriod(L, 'month', { month: '2026-11' })), [73]);
  assert.deepEqual(nums(C.collInPeriod(L, 'range', { range: { from: '2026-10-01', to: '2026-12-12' } })), [73, 154, 6]);
  assert.deepEqual(C.collInPeriod(null, 'day', { day: '2026-12-22' }), []); });
test('collLine: agreed price at hand-off is not a debt (Дима 2026-12-22)', () => {
  assert.equal(C.collLine({ who: 'Sasha', state: 'waiting', done: false, agreed: 1200 }), 'Sasha · agreed $1,200.00 · not done yet');
  assert.equal(C.collLine({ who: 'Vlad', state: 'waiting', done: false, agreed: 0 }), 'Vlad · handed off, waiting'); });

// v0.49: задаток (бот v402)
{
  assert.equal(C.depositText({ statusKey: 'parts', deposit: 50 }), 'Deposit $50.00');
  assert.equal(C.depositText({ statusKey: 'done', deposit: 50 }), '');
  assert.equal(C.depositText({ statusKey: 'new' }), '');
  assert.equal(C.depositLine({ statusKey: 'parts', deposit: 50, quoted: 340 }), 'Deposit paid: $50.00 · left to pay: $290.00');
  assert.equal(C.depositLine({ statusKey: 'parts', deposit: 50 }), 'Deposit paid: $50.00');
}
test('sortLeads: today appointments under urgent, by time (v0.50)', () => {
  const today = '2026-12-29', L = [
    { num: 1, date: '2026-12-29', statusKey: 'done', visitDay: today, visitMin: 600 },
    { num: 2, date: '2026-12-24', statusKey: 'scheduled', visitDay: today, visitMin: 780 },
    { num: 3, date: '2026-12-21', statusKey: 'scheduled', visitDay: today, visitMin: 570 },
    { num: 4, date: '2026-12-28', statusKey: 'pending', urgent: true },
    { num: 5, date: '2026-12-29', statusKey: 'scheduled', visitDay: '2026-12-30', visitMin: 780 },
    { num: 6, date: '2026-12-20', statusKey: 'scheduled', visitDay: today, visitMin: null }];
  assert.deepEqual(C.sortLeads(L, today).map(x => x.num), [4, 3, 2, 6, 5, 1]);
  assert.equal(C.isTodayVisit(L[1], today), true); assert.equal(C.isTodayVisit(L[0], today), false); assert.equal(C.isTodayVisit(L[4], today), false);
});

test('incomeList: split payments joined, colleague share gives net (bot v415)', () => {
  const m = { incomes: [{ date: '2026-12-30', title: 'Corolla', amount: 315, pays: [{ method: 'Cash', amount: 100 }, { method: 'Zelle', amount: 215 }] }, { date: '2026-12-30', title: 'SRX', amount: 300, share: 100, net: 200 }] };
  const L = C.incomeList(m, false);
  assert.equal(L[0].pays, 'Cash $100.00 + Zelle $215.00');
  assert.equal(L[1].net, 200); assert.equal(L[1].share, 100);
  assert.equal(C.incomeNet(L, 615), 515);
  assert.equal(C.incomeNet([{ amount: 5 }], 5), null);
});

test('moneyShown: colleague shares out of income and expenses (bot v416)', () => {
  assert.deepEqual(C.moneyShown({ income: 1095, expenses: 556.56, shares: 100, profit: 538.44 }), { income: 995, expenses: 456.56, shares: 100, owed: 0, profit: 538.44 });
  assert.deepEqual(C.moneyShown({ income: 50, expenses: 5, profit: 45 }), { income: 50, expenses: 5, shares: 0, owed: 0, profit: 45 });
});
test('Keyhub share line on a job card (v0.54, 2026-12-31)', () => {
  const kh = { paid: 300, keys: 40, fees: 8.1, other: 20, miles: 40, rate: 0.725, mileCost: 29, net: 202.9, share: 101.45, sent: 100, est: false };
  assert.equal(C.jobKeyhubLine({ keyhub: kh }), 'Keyhub share $101.45 · net $202.90 (40 mi × $0.725 = $29.00) · sent $100.00 (−$1.45)');
  assert.equal(C.jobKeyhubLine({ keyhub: Object.assign({}, kh, { sent: 110 }) }), 'Keyhub share $101.45 · net $202.90 (40 mi × $0.725 = $29.00) · sent $110.00 (+$8.55)');
  assert.equal(C.jobKeyhubLine({ keyhub: Object.assign({}, kh, { sent: 101.45, est: true }) }), 'Keyhub share ≈$101.45 · net $202.90 (40 mi × $0.725 = $29.00) · sent $101.45');
  assert.equal(C.jobKeyhubLine({ keyhub: Object.assign({}, kh, { sent: 0 }) }), 'Keyhub share $101.45 · net $202.90 (40 mi × $0.725 = $29.00)');
  assert.equal(C.jobKeyhubLine({}), ''); assert.equal(C.jobKeyhubLine(null), '');
});

test('Tax set-aside: job line and Money card (v0.55, 2026-12-31)', () => {
  assert.equal(C.jobTaxLine({ tax: { pct: 20, base: 234.7, amount: 46.94, est: false } }), 'Tax 20%: $46.94 of net $234.70');
  assert.equal(C.jobTaxLine({ tax: { pct: 20, base: 234.7, amount: 46.94, est: true } }), 'Tax 20%: ≈$46.94 of net $234.70');
  assert.equal(C.jobTaxLine({ tax: { pct: 20, base: -46, amount: 0, est: false } }), 'Tax 20%: $0 (no profit)');
  assert.equal(C.jobTaxLine({}), ''); assert.equal(C.jobTaxLine(null), '');
  assert.deepEqual(C.taxCard({ started: false, start: '2027-01-01', pct: 20 }), { lab: 'Tax set-aside · 20%', owe: 0, main: 'Starts Jan 1, 2027', sub: '20% of the net of each job' });
  assert.deepEqual(C.taxCard({ started: true, pct: 20, year: 2027, accrued: 120.5, sent: 100, owe: 20.5, est: true }), { lab: 'Tax set-aside · 20%', owe: 20.5, main: 'Transfer now ≈$20.50', sub: '2027: set aside $120.50 · transferred $100.00' });
  assert.equal(C.taxCard({ started: true, pct: 20, year: 2027, accrued: 100, sent: 110, owe: -10 }).main, 'Nothing to transfer · ahead by $10.00');
  assert.equal(C.taxCard({ started: true, pct: 20, year: 2027, accrued: 0, sent: 0, owe: 0 }).main, 'Nothing to transfer');
  assert.equal(C.taxCard(null), null);
});

test('Copy for Sasha: Keyhub share message (v0.56, 2026-12-31)', () => {
  const j = { num: 342, title: '2020 Honda Accord · All keys lost', keyhub: { paid: 350, keys: 20, fees: 0, other: 0, miles: 64, rate: 0.76, mileCost: 48.64, net: 281.36, share: 140.68, sent: 0 } };
  assert.equal(C.keyhubMsg(j), '2020 Honda Accord (#342): $350.00 − ключ $20.00 − 64 миль $48.64 (по $0.76) = $281.36 чистыми, половина $140.68.');
  assert.equal(C.keyhubMsg(Object.assign({}, j, { keyhub: Object.assign({}, j.keyhub, { sent: 100, fees: 3.5 }) })),
    '2020 Honda Accord (#342): $350.00 − ключ $20.00 − комиссия $3.50 − 64 миль $48.64 (по $0.76) = $281.36 чистыми, половина $140.68. Отправил $100.00, ещё должен $40.68.');
  assert.equal(C.keyhubMsg(Object.assign({}, j, { keyhub: Object.assign({}, j.keyhub, { sent: 140.68 }) })).endsWith('Отправил $140.68, всё сходится.'), true);
  assert.equal(C.keyhubMsg({ num: 1 }), '');
});

test('Keyhub percent per job (v0.58, 2027-01-01)', () => {
  const kh = { pct: 40, paid: 500, keys: 0, fees: 0, other: 0, miles: 0, rate: 0.765, mileCost: 0, net: 500, share: 200, sent: 0, est: false };
  assert.equal(C.jobKeyhubLine({ keyhub: kh }), 'Keyhub share 40% $200.00 · net $500.00 (0 mi × $0.765 = $0.00)');
  assert.equal(C.jobKeyhubLine({ keyhub: Object.assign({}, kh, { pct: 50, share: 250 }) }), 'Keyhub share $250.00 · net $500.00 (0 mi × $0.765 = $0.00)');
  assert.equal(C.keyhubMsg({ num: 353, title: '2018 BMW 330i · All keys lost', keyhub: kh }), '2018 BMW 330i (#353): $500.00 = $500.00 чистыми, 40% $200.00.');
  assert.equal(C.keyhubPct({ keyhub: kh }), 40); assert.equal(C.keyhubPct({ keyhub: { share: 1 } }), 50); assert.equal(C.keyhubPct(null), 50);
  assert.equal(C.pctInput('40'), 40); assert.equal(C.pctInput(' 33.5 '), 33.5); assert.equal(C.pctInput('0'), null); assert.equal(C.pctInput('101'), null); assert.equal(C.pctInput('abc'), null);
});

test('Keyhub share owed but not sent: out of Earned and Profit (v0.59, 2027-01-01)', () => {
  assert.deepEqual(C.moneyShown({ income: 1190, expenses: 111.35, profit: 1078.65, shares: 0, sharesOwed: 208.62 }), { income: 981.38, expenses: 111.35, shares: 0, owed: 208.62, profit: 870.03 });
  assert.equal(C.colleagueNote({ shares: 100, sharesOwed: 208.62 }), '$308.62 to colleagues (≈$208.62 not sent yet)');
  assert.equal(C.colleagueNote({ shares: 100 }), '$100.00 to colleagues');
  assert.equal(C.colleagueNote({}), '');
  assert.equal(C.incomeShareLabel({ share: 208.62, owed: 208.62, est: true }), 'Colleague share −≈$208.62 · not sent yet');
  assert.equal(C.incomeShareLabel({ share: 114.8, owed: 14.8 }), 'Colleague share −$114.80 · $14.80 not sent yet');
  assert.equal(C.incomeShareLabel({ share: 100 }), 'Colleague share −$100.00');
  assert.equal(C.incomeShareLabel({}), '');
});

test('Keyhub scheme 2: no miles, keys and codes before split (v0.60, 2027-01-01)', () => {
  const kh = { scheme: 2, pct: 30, paid: 300, keys: 40, fees: 0, other: 20, miles: 0, rate: 0.725, mileCost: 0, net: 240, ownNet: 202.9, share: 72, sent: 0, est: false };
  assert.equal(C.jobKeyhubLine({ keyhub: kh }), 'Keyhub share 30% $72.00 · of $240.00 (paid − keys − codes; no miles, no fees)');
  assert.equal(C.keyhubMsg({ num: 360, title: '2019 BMW X5 · All keys lost', keyhub: kh }), '2019 BMW X5 (#360): $300.00 − ключ $40.00 − коды $20.00 = $240.00, 30% $72.00 (мили и комиссию не считаем).');
  assert.equal(C.keyhubMsg({ num: 361, title: 'Camry · spare', keyhub: Object.assign({}, kh, { pct: 50, share: 120, other: 0, net: 260 }) }), 'Camry (#361): $300.00 − ключ $40.00 = $260.00, половина $120.00 (мили и комиссию не считаем).');
});

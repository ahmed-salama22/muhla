/* Mohla prototype — app logic (vanilla JS). */
(function () {
  const M = window.MOHLA;
  const $ = (s) => document.querySelector(s);
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const MONL = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const D = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const addDays = (s, n) => iso(D(s) + n * 864e5);
  const fd = (s) => { if (!s) return '—'; const d = new Date(D(s)); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const days = (s) => Math.round((D(s) - D(M.today)) / 864e5);
  const money = (n) => { if (!n) return '—'; if (n >= 1e6) return 'SAR ' + (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M'; return 'SAR ' + Math.round(n / 1e3) + 'K'; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const V = (id) => M.vendors.find((v) => v.id === id);
  const C = (id) => M.contracts.find((c) => c.id === id);
  const vname = (c) => V(c.vendor).name;

  /* ---------- State ---------- */
  const init = () => ({
    page: 'repository', role: 'legal', data: 'sample', upload: 'works', ai: 'cites', navOpen: true,
    asst: false, asstCtx: null, msgs: [], vmsgs: [], expanded: { 'c-hayat': true }, q: '', fType: '', fDept: '',
    renView: 'calendar', year: 2027, evOn: { optout: true, renewal: true, expiry: true, option: true, obligation: false },
    cmpQ: '', cmpCols: null, cmpRows: null, oblDir: 'all', oblStatus: '', oblQ: '',
    kbTab: 'playbook', rep: 'r1', repLoading: false, repCustom: null,
    trust: {}, oblDone: {}, viewer: null, vtab: 'extracted', hl: null,
    srchQ: '', srchRes: null, homeMode: 'search',
    saved: [
      { id: 's1', q: 'Where can we exit early without a penalty?', cons: 'Termination and exit rights · Penalties', hits: 14, saved: '2026-12-12', last: '12 Dec 2026' },
      { id: 's2', q: 'Vendors that handle personal data', cons: 'Data protection', hits: 9, saved: '2026-11-28', last: '28 Nov 2026' }
    ],
    rules: [
      { when: 90, of: 'opt-out deadline', scope: 'All contracts', who: 'Contract owner', ch: 'Slack' },
      { when: 30, of: 'opt-out deadline', scope: 'All contracts', who: 'Contract owner and Procurement', ch: 'Email' },
      { when: 30, of: 'expiry (guarantees, insurance)', scope: 'All contracts', who: 'Contract owner', ch: 'Email' }
    ],
    agents: JSON.parse(JSON.stringify(M.agents)), reports: JSON.parse(JSON.stringify(M.reports)), integ: M.integrations.map((i) => i.on), lawsOn: M.laws.map((l) => l.used)
  });
  let S = init();

  /* ---------- Derived contract facts ---------- */
  const optOut = (c) => (c.autoRenew && c.notice ? addDays(c.end, -c.notice) : null);
  const keyDate = (c) => {
    if (optOut(c)) return { date: optOut(c), label: 'Opt-out deadline' };
    if (c.breakTo) return { date: c.breakTo, label: 'Break option closes' };
    if (c.guaranteeExpiry) return { date: c.guaranteeExpiry, label: 'Guarantee expires' };
    if (c.type === 'Insurance policy') return { date: c.end, label: 'Policy ends' };
    return { date: c.end, label: 'Ends' };
  };
  const conflict = (c) => !!c.noticeAlt && !S.trust[c.id + ':notice'];
  const trustOf = (c, k) => S.trust[c.id + ':' + k] || (c.trust && c.trust[k]) || 'a';
  const TB = { v: ['Verified', 'b-ok'], a: ['AI read', 'b-pri'], r: ['Needs review', 'b-warn'], n: ['Not found', 'b-gray'], c: ['Conflict', 'b-err'] };
  const tbadge = (t) => `<span class="badge ${TB[t][1]}">${TB[t][0]}</span>`;
  const events = (c) => {
    const e = [];
    if (optOut(c)) e.push({ c, date: optOut(c), type: 'optout', label: 'Opt-out deadline (calculated)' });
    if (c.autoRenew) e.push({ c, date: c.end, type: 'renewal', label: 'Renews for ' + c.renewalTerm + ' months' });
    else if (c.type === 'Insurance policy') e.push({ c, date: c.end, type: 'expiry', label: 'Policy ends' });
    else if (!c.breakTo && c.type !== 'NDA') e.push({ c, date: c.end, type: 'renewal', label: 'Contract ends' });
    if (c.guaranteeExpiry) e.push({ c, date: c.guaranteeExpiry, type: 'expiry', label: 'Bank guarantee expires' });
    if (c.breakFrom) { e.push({ c, date: c.breakFrom, type: 'option', label: 'Break option opens', to: c.breakTo }); e.push({ c, date: c.breakTo, type: 'option', label: 'Break option closes' }); }
    return e;
  };
  const allEvents = () => {
    let e = [];
    M.contracts.forEach((c) => (e = e.concat(events(c))));
    M.obligations.filter((o) => o.status !== 'done').forEach((o) => e.push({ c: C(o.contract), date: o.due, type: 'obligation', label: o.title, o }));
    return e.sort((a, b) => D(a.date) - D(b.date));
  };
  const EVC = { optout: ['Opt-out deadline', '#E27122'], renewal: ['Renewal or end', '#456EB2'], expiry: ['Expiry', '#C92316'], option: ['Option window', '#475569'], obligation: ['Obligation due', '#3B873E'] };
  const EVT = {
    optout: 'Opt-out deadline — the last day to send written notice if you do not want the contract to renew. Mohla calculates it: end date minus the notice period.',
    renewal: 'Renewal or end — the day the term ends: the contract either renews automatically for a new term, or simply stops.',
    expiry: 'Expiry — the day a protection stops covering you, such as a bank guarantee or an insurance policy, unless it is renewed.',
    option: 'Option window — the period in which you may use a one-time right, such as a lease break option. It has an opening and a closing date.',
    obligation: 'Obligation due — the day something owed under a contract falls due, by us or by the vendor, such as a report, a payment or an SLA credit claim.'
  };

  const KT = {
    'Opt-out deadline': 'the last day to send written notice if you do not want the contract to renew. Mohla calculates it: end date minus the notice period.',
    'Break option closes': 'the last day to use the one-time right to end this contract early.',
    'Guarantee expires': 'the day the vendor’s bank guarantee stops covering you unless it is renewed.',
    'Policy ends': 'the day cover ends. There is no automatic renewal, so a new quote is needed.',
    'Ends': 'the day the contract ends. It does not renew automatically.'
  };
  const statusBadge = (c) => {
    const k = keyDate(c); const d = days(k.date);
    const what = (KT[k.label] || '').replace(/^the/, 'the');
    if (Object.values(c.trust || {}).some((t) => t === 'c') && !S.trust[c.id + ':notice']) return `<span class="badge b-err" title="Conflict to review — the Arabic and English wordings give different notice periods (${c.notice} vs ${c.noticeAlt} days), so the ${k.label.toLowerCase()} cannot be trusted yet. Legal chooses which language controls.">Conflict to review</span>`;
    if (c.status === 'review') return `<span class="badge b-warn" title="Needs review — this contract is a scan and Mohla read some values with low confidence. Open it and confirm the fields marked Needs review.">Needs review</span>`;
    if (d >= 0 && d <= 30) return `<span class="badge b-err" title="${k.label}: ${fd(k.date)}, ${d} days left — ${what} Red means less than 30 days to act.">${k.label} in ${d} days</span>`;
    if (d >= 0 && d <= 90) return `<span class="badge b-warn" title="${k.label}: ${fd(k.date)}, ${d} days left — ${what} Orange means less than 90 days to act.">${k.label} in ${d} days</span>`;
    return `<span class="badge b-ok" title="Active — nothing needs a decision in the next 90 days. Next date: ${k.label.toLowerCase()} on ${fd(k.date)}.">Active</span>`;
  };

  /* ---------- Documents (generated text, cited by clause) ---------- */
  const CL = { term: '3.1', renewal: '3.2', break: '5.3', fees: '6.1', increase: '6.4', payment: '7.1', sla: '9.1', guarantee: '11.2', cap: '12.1', termination: '15.3', dp: '16.1', law: '27' };
  const clausesFor = (c, doc) => {
    const v = V(c.vendor);
    if (doc.kind === 'Amendment') return [
      { key: 'a1', num: '1', title: 'Purpose', text: `This amendment changes the ${c.type.toLowerCase()} between ${M.org} and ${v.name} dated ${fd(c.start)}.` },
      { key: 'a2', num: '2', title: 'Changes', text: c.id === 'c-hayat' ? 'Two sites are added to Schedule 1: Olaya Street office and the Al-Malqa warehouse. Fees for the added sites are included in the yearly fees in Clause 6.1.' : 'The scope in Schedule 1 is updated as set out in the attached variation. All other terms stay the same.' },
      { key: 'a3', num: '3', title: 'Effect', text: 'Except as changed here, the agreement continues in full force.' }];
    if (doc.kind !== 'Master') return [
      { key: 'x1', num: '1', title: doc.kind, text: `${doc.name} under the ${c.type.toLowerCase()} with ${v.name}.` },
      { key: 'x2', num: '2', title: 'Details', text: doc.kind === 'Guarantee' ? `Performance guarantee of ${money(c.guarantee)} issued in favour of ${M.org}, valid until ${fd(c.guaranteeExpiry)}.` : 'Services, quantities and prices as listed. Terms of the master agreement apply.' }];
    const L = [];
    L.push({ key: 'parties', num: '1', title: 'Parties', text: `This agreement is made between ${M.org} ("the Client") and ${v.name}, commercial registration ${v.cr}, ${v.city} ("the Provider").` });
    L.push({ key: 'term', num: CL.term, title: 'Term', text: `This agreement starts on ${fd(c.start)} and ends on ${fd(c.end)}.` });
    if (c.autoRenew) L.push({ key: 'renewal', num: CL.renewal, title: 'Renewal', text: `The agreement renews automatically for successive periods of ${c.renewalTerm} months unless either party gives written notice at least ${c.noticeAlt || c.notice} days before the end of the current term.`,
      ar: c.noticeAlt ? 'يتجدد هذا العقد تلقائياً لمدد متتالية مدة كل منها اثنا عشر (12) شهراً ما لم يُخطر أحد الطرفين الآخر كتابياً قبل تسعين (90) يوماً على الأقل من تاريخ انتهاء المدة.' : null });
    if (c.breakFrom) L.push({ key: 'break', num: CL.break, title: 'Break option', text: `The Client may end this lease once, by written notice served between ${fd(c.breakFrom)} and ${fd(c.breakTo)}, effective six months after service.` });
    if (c.annual) L.push({ key: 'fees', num: CL.fees, title: 'Fees', text: c.oneOff ? `The contract price is ${money(c.annual)}, paid against milestones.` : `The yearly fees are ${money(c.annual)}.` });
    if (c.increase != null) L.push({ key: 'increase', num: CL.increase, title: 'Price adjustment', text: c.increase === 0 ? 'Fees stay fixed for the full term and any renewal.' : `On each renewal the fees increase by ${c.increase}%` + (c.increaseCap ? `, capped at ${c.increaseCap}% a year.` : '.') });
    L.push({ key: 'payment', num: CL.payment, title: 'Payment', text: `Payment terms: ${c.payment}.` });
    if (c.sla) L.push({ key: 'sla', num: CL.sla, title: 'Service levels', text: c.sla + '.' });
    if (c.guarantee) L.push({ key: 'guarantee', num: CL.guarantee, title: 'Performance guarantee', text: `The Provider keeps a performance guarantee of ${money(c.guarantee)} valid for the full term and renews it at least 30 days before expiry.` });
    L.push({ key: 'cap', num: CL.cap, title: 'Limitation of liability', text: c.cap ? `Each party’s total liability under this agreement is limited to ${money(c.cap)}.` : 'Each party is liable for direct losses caused by its breach.' });
    L.push({ key: 'termination', num: CL.termination, title: 'Termination', text: c.termination + '.' });
    if (c.dp === 'Yes') L.push({ key: 'dp', num: CL.dp, title: 'Data protection', text: 'The Provider processes personal data only on the Client’s instructions and in line with the Personal Data Protection Law.' });
    L.push({ key: 'law', num: CL.law, title: 'Governing law and language', text: `This agreement is governed by the laws of ${c.law}. Language: ${c.language}.` });
    return L;
  };
  const masterDoc = (c) => c.docs.find((d) => d.kind === 'Master') || c.docs[0];
  const cite = (c, key, n) => `<button class="cite" data-act="doc" data-arg="${masterDoc(c).id}|${key}" title="${esc(masterDoc(c).name)}, clause ${CL[key] || ''}">${n}</button>`;

  /* ---------- Navigation ---------- */
  const NAV = [
    ['home', 'Quick Search', 'fa-solid fa-magnifying-glass'],
    ['repository', 'Contracts', 'fa-regular fa-folder-open'],
    ['renewals', 'Renewals', 'fa-regular fa-calendar'],
    ['obligations', 'Obligations', 'fa-solid fa-list-check'],
    ['vendors', 'Vendors', 'fa-regular fa-building'],
    ['reports', 'AI reports', 'fa-solid fa-chart-column'],
    ['agents', 'Agents', 'fa-solid fa-robot'],
    ['kb', 'Knowledge base', 'fa-solid fa-book'],
    ['saved', 'Saved searches', 'fa-regular fa-bookmark']
  ];
  const renderNav = () => {
    const navEl = document.querySelector('.mainnav');
    navEl.classList.toggle('mini', !S.navOpen);
    const bb = $('#brandBtn');
    bb.title = S.navOpen ? 'Collapse menu' : 'Expand menu';
    bb.setAttribute('aria-expanded', S.navOpen ? 'true' : 'false');
    $('#nav').innerHTML = NAV.map(([id, l, ic]) => `<button class="mn-item ${S.page === id ? 'active' : ''}" data-act="nav" data-arg="${id}" title="${l}"><span class="mnt"><i class="${ic}"></i></span><span class="mnl">${l}</span></button>`).join('');
    $('#nav2').innerHTML = `<button class="mn-item ${S.asst ? 'active' : ''}" data-act="asst" title="Assistant"><span class="mnt"><i class="fa-solid fa-wand-magic-sparkles"></i></span><span class="mnl">Assistant</span></button>
      <button class="mn-item ${S.page === 'integrations' ? 'active' : ''}" data-act="nav" data-arg="integrations" title="Integrations"><span class="mnt"><i class="fa-solid fa-plug"></i></span><span class="mnl">Integrations</span></button>`;
    const u = M.users[S.role];
    $('#uav').textContent = u.initials; $('#uname').textContent = u.name; $('#urole').textContent = u.role + ' · ' + M.org;
  };

  const ph = (title, sub, right) => `<div class="ph"><div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="sp"></div>${right || ''}</div>`;
  const empty = (ic, h, p, btn) => `<div class="card"><div class="empty"><div class="ic"><i class="${ic}"></i></div><h3>${h}</h3><p>${p}</p>${btn || ''}</div></div>`;
  const uploadBtn = `<button class="btn btn-primary" data-act="upload"><i class="fa-solid fa-arrow-up-from-bracket"></i>Upload contracts</button>`;
  const askBtn = `<button class="btn btn-outline" data-act="asst"><i class="fa-solid fa-wand-magic-sparkles"></i>Ask</button>`;

  /* ---------- Page: Home ---------- */
  const HOME_EX = {
    legal: ['termination for convenience', 'liability cap', 'personal data processing', 'governing law and language'],
    procurement: ['price increase on renewal', 'notice period to stop renewal', 'payment terms', 'performance guarantee'],
    executive: ['yearly fees', 'automatic renewal', 'service level credits', 'late delivery penalty']
  };
  const HOME_CMP = {
    legal: ['Liability caps and termination rights across vendors', 'Data protection for vendors handling personal data', 'Notice periods across auto-renewing contracts', 'Governing law and language across vendors'],
    procurement: ['Price increases and notice periods for IT contracts', 'Renewal terms across facilities contracts', 'Payment terms across vendors', 'Liability caps across vendors'],
    executive: ['Renewal terms and price increases across the portfolio', 'Termination rights across vendors', 'Payment terms across facilities contracts', 'Liability caps across IT contracts']
  };
  const HOME_MODES = [
    ['search', 'Search clauses', 'Find the wording itself, anywhere in the portfolio', 'fa-solid fa-magnifying-glass'],
    ['compare', 'Compare vendors', 'Put one term side by side across vendors', 'fa-solid fa-table-columns']
  ];
  const pHome = () => {
    const first = M.users[S.role].name.split(' ')[0];
    if (S.data === 'empty') return `<div class="home"><div class="hw"><h1>Hello ${esc(first)}, let’s wake up your contracts</h1><p class="hsub">Mohla reads every signed contract and answers in plain words, with the clause behind each answer. Bring contracts in from Signit, Google Drive, OneDrive or your computer to begin.</p>${uploadBtn}</div></div>`;
    const cmp = S.homeMode === 'compare';
    return `<div class="home"><div class="hw"><h1>Quick Search</h1>
      <p class="hsub">${cmp ? 'Ask one question and Mohla builds a side-by-side table of the vendors it applies to.' : 'Mohla searches the meaning of every clause, not only the words you type.'}</p>
      <div class="modesw">${HOME_MODES.map(([k, t, s, ic]) => `<button class="${S.homeMode === k ? 'on' : ''}" data-act="homeMode" data-arg="${k}" aria-pressed="${S.homeMode === k}"><span class="mi"><i class="${ic}"></i></span><span class="mt"><b>${t}</b><span>${s}</span></span><span class="rd"></span></button>`).join('')}</div>
      <form class="askhero" id="homeForm"><i class="fa-solid ${cmp ? 'fa-table-columns' : 'fa-magnifying-glass'} lead"></i><input id="homeQ" placeholder="${cmp ? 'What do you want to compare across your portfolio contracts?' : `Search clauses across ${M.contracts.length} contracts — try “termination without penalty”`}" aria-label="${cmp ? 'Compare a term across your contracts' : 'Search clauses across your contracts'}"><button class="btn btn-primary" type="submit">${cmp ? 'Compare' : 'Search'}</button></form>
      <div class="exl">${cmp ? 'Suggested comparisons' : 'Try one of these'}</div>
      <div class="chiprow">${(cmp ? HOME_CMP : HOME_EX)[S.role].map((x) => `<button class="qchip" data-act="${cmp ? 'cmpGo' : 'homeAsk'}" data-arg="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <p class="hfoot">${cmp ? 'Mohla picks the terms, finds them in each contract and flags values that break your playbook. Every cell links to its clause, and you can keep the table under Saved searches.' : 'Each result opens at the clause it came from, and you can keep a search under Saved searches.'}</p></div></div>`;
  };

  /* ---------- Semantic search ---------- */
  const SRCH_CONCEPTS = [
    { l: 'Termination and exit rights', w: ['terminat', 'exit', 'cancel', 'walk away', 'convenience', 'breach', 'leave early', 'end early', 'get out'], k: ['termination', 'break'] },
    { l: 'Liability and indemnity', w: ['liab', 'cap', 'indemn', 'damages', 'exposure'], k: ['cap'] },
    { l: 'Renewal and notice', w: ['renew', 'notice', 'opt out', 'auto', 'extend', 'roll over'], k: ['renewal', 'term'] },
    { l: 'Price increases and fees', w: ['price', 'increase', 'fee', 'cost', 'escalat', 'uplift', 'charge', 'expensive'], k: ['fees', 'increase'] },
    { l: 'Payment terms', w: ['payment', 'pay', 'invoice', 'advance', 'instal', 'milestone', 'retention'], k: ['payment'] },
    { l: 'Data protection', w: ['data', 'privacy', 'pdpl', 'personal'], k: ['dp'] },
    { l: 'Service levels and credits', w: ['sla', 'service level', 'uptime', 'credit', 'availab', 'coverage', 'performance'], k: ['sla'] },
    { l: 'Guarantees and security', w: ['guarantee', 'bond', 'deposit', 'warrant'], k: ['guarantee'] },
    { l: 'Penalties', w: ['penalt', 'fine', 'late', 'delay', 'liquidated'], k: ['sla', 'guarantee', 'termination'] },
    { l: 'Governing law and language', w: ['law', 'jurisdiction', 'court', 'language', 'arabic', 'english', 'dispute', 'differ'], k: ['law'] },
    { l: 'Term and dates', w: ['term', 'start', 'end date', 'duration', 'expiry', 'how long'], k: ['term'] },
    { l: 'Parties and scope', w: ['who is', 'parties', 'scope', 'site'], k: ['parties', 'a2', 'x1', 'x2'] }
  ];
  const SRCH_STOP = new Set(['the', 'and', 'for', 'with', 'what', 'which', 'where', 'that', 'our', 'are', 'does', 'can', 'was', 'have', 'has', 'any', 'all', 'contract', 'contracts', 'across', 'about', 'from', 'this', 'their', 'there', 'when', 'how', 'much', 'many', 'than', 'they', 'them', 'not', 'without', 'under', 'into']);
  const hilite = (text, hits) => {
    let s = esc(text);
    [...new Set(hits)].filter((w) => w.length > 2).forEach((w) => {
      s = s.replace(new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[a-z]*)(?![^<]*>)', 'ig'), '<mark>$1</mark>');
    });
    return s;
  };
  const runSearch = (q) => {
    const t = q.toLowerCase();
    const cons = SRCH_CONCEPTS.filter((c) => c.w.some((w) => t.includes(w)));
    const keys = new Set(); cons.forEach((c) => c.k.forEach((k) => keys.add(k)));
    const words = [...new Set((t.match(/[a-z]{3,}/g) || []).map((w) => w.replace(/(ies|s)$/, '')))].filter((w) => w.length > 2 && !SRCH_STOP.has(w));
    const items = [];
    M.contracts.forEach((c) => {
      const meta = (vname(c) + ' ' + c.type + ' ' + c.dept + ' ' + V(c.vendor).category).toLowerCase();
      const vhit = words.some((w) => meta.includes(w));
      c.docs.forEach((d) => {
        clausesFor(c, d).forEach((cl) => {
          const hay = (cl.title + ' ' + cl.text).toLowerCase();
          const hits = words.filter((w) => hay.includes(w));
          const concept = keys.has(cl.key);
          if (!hits.length && !concept) return;
          let score = hits.length * 3 + (concept ? 4 : 0) + (vhit ? 1 : 0);
          if (d.kind !== 'Master') score -= 1;
          items.push({ c, d, cl, score, hits, meaning: !hits.length });
        });
      });
    });
    items.sort((a, b) => b.score - a.score || (b.c.annual || 0) - (a.c.annual || 0));
    S.srchQ = q; S.srchRes = { cons: cons.map((c) => c.l), items: items.slice(0, 40), total: items.length };
  };
  const SRCH_EX = ['termination without penalty', 'liability cap', 'price increase on renewal', 'personal data processing'];
  const pSearch = () => {
    const cmp = S.homeMode === 'compare';
    const curQ = cmp ? S.cmpQ : S.srchQ, hasRes = cmp ? !!S.cmpCols : !!S.srchRes;
    const isSaved = !!curQ && S.saved.some((s) => s.q.toLowerCase() === curQ.toLowerCase() && (s.kind || 'search') === (cmp ? 'compare' : 'search'));
    const right = `<button class="btn btn-outline" data-act="saveSrch" ${!hasRes || isSaved ? 'disabled style="opacity:.55"' : ''}><i class="fa-regular fa-bookmark"></i>${isSaved ? 'Saved' : 'Save search'}</button>`;
    let h = ph('Quick Search', cmp ? 'Puts one term side by side across the contracts it applies to' : 'Searches the meaning of every clause in every contract, not only the words', right);
    if (S.data === 'empty') return h + empty('fa-solid fa-magnifying-glass', 'Nothing to search yet', 'Upload signed contracts and Mohla reads every clause, so you can search by meaning.', uploadBtn);
    h += `<div class="card"><div class="modesw" style="margin-bottom:14px">${HOME_MODES.map(([k, mt, ms, mi]) => `<button class="${S.homeMode === k ? 'on' : ''}" data-act="homeMode" data-arg="${k}" aria-pressed="${S.homeMode === k}"><span class="mi"><i class="${mi}"></i></span><span class="mt"><b>${mt}</b><span>${ms}</span></span><span class="rd"></span></button>`).join('')}</div>
      <form class="askhero" id="srchForm"><i class="fa-solid ${cmp ? 'fa-table-columns' : 'fa-magnifying-glass'} lead"></i><input id="srchQ" placeholder="${cmp ? 'What do you want to compare across your portfolio contracts?' : `Search clauses across ${M.contracts.length} contracts — try “termination without penalty”`}" aria-label="${cmp ? 'Compare a term across your contracts' : 'Search clauses across your contracts'}" value="${esc(curQ)}"><button class="btn btn-primary" type="submit">${cmp ? 'Compare' : 'Search'}</button></form>
      <div class="chiprow">${(cmp ? HOME_CMP[S.role] : SRCH_EX).map((x) => `<button class="qchip" data-act="${cmp ? 'cmp' : 'srch'}" data-arg="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
    if (cmp) {
      return h + (S.cmpCols ? cmpBody() : `<div class="card"><div class="empty" style="padding:32px"><div class="ic"><i class="fa-solid fa-table-columns"></i></div><h3>Ask a comparison question</h3><p>Mohla picks the terms, finds them in each contract, and marks values that break your playbook. Every cell links to its clause.</p></div></div>`);
    }
    if (!S.srchRes) return h + `<div class="card"><div class="empty" style="padding:32px"><div class="ic"><i class="fa-solid fa-magnifying-glass"></i></div><h3>Search in your own words</h3><p>Mohla matches clauses that mean what you asked, even when they use different wording. Every result opens at its clause.</p></div></div>`;
    const R = S.srchRes;
    if (S.ai === 'notfound' || !R.items.length) return h + `<div class="alert a-gray"><i class="fa-solid fa-circle-info"></i><span>Nothing in your contracts matches “${esc(S.srchQ)}”. Searched ${M.contracts.length} contracts and ${M.contracts.reduce((n, c) => n + c.docs.length, 0)} documents. Try other words.</span></div>`;
    const cset = new Set(R.items.map((i) => i.c.id));
    h += `<div class="understood">Understood as ${(R.cons.length ? R.cons : ['Exact words only']).map((l) => `<span class="tchip">${esc(l)}</span>`).join('')}<span class="tchip"><i class="fa-regular fa-folder-open muted"></i>${M.contracts.length} contracts searched</span><span style="flex:1"></span><button class="btn btn-sm btn-outline" data-act="cmpGo" data-arg="${esc(S.srchQ)}"><i class="fa-solid fa-table-columns"></i>Compare side by side</button><button class="btn btn-sm btn-outline" data-act="asstAsk" data-arg="${esc(S.srchQ)}"><i class="fa-solid fa-wand-magic-sparkles"></i>Ask the assistant</button></div>`;
    h += `<p class="muted sm" style="margin-bottom:10px">${R.total} passages in ${cset.size} contracts${R.total > R.items.length ? ', showing the 40 strongest' : ''}</p>`;
    h += R.items.map((i) => `<button class="res" data-act="doc" data-arg="${i.d.id}|${i.cl.key}"><div class="rt"><b>${esc(vname(i.c))}</b><span class="muted sm">${esc(i.c.title)}</span><span class="badge b-gray">Clause ${i.cl.num} · ${esc(i.cl.title)}</span>${i.meaning ? '<span class="badge b-pri" title="Matched by meaning: this clause covers what you asked about, in other words.">Meaning match</span>' : ''}<span style="flex:1"></span><span class="lnk sm">${esc(i.d.name)}</span></div><div class="rq">${hilite(i.cl.text, i.hits)}${i.cl.ar ? `<span class="rar">${esc(i.cl.ar)}</span>` : ''}</div></button>`).join('');
    return h;
  };
  const pSaved = () => {
    let h = ph('Saved searches', 'Keep a search and run it again as new contracts arrive');
    if (S.data === 'empty' || !S.saved.length) return h + empty('fa-regular fa-bookmark', 'No saved searches yet', 'Run a search or a comparison, then choose Save search. It runs over every contract again, including the ones uploaded later.', `<button class="btn btn-primary" data-act="nav" data-arg="home"><i class="fa-solid fa-magnifying-glass"></i>Go to Quick Search</button>`);
    h += `<div class="twrap"><table><thead><tr><th style="width:46%">Search</th><th class="num">Results last run</th><th>Saved</th><th>Last run</th><th></th></tr></thead><tbody>${S.saved.map((s) => `<tr class="clk" data-act="savedRun" data-arg="${s.id}"><td class="t1">${esc(s.q)}<span class="s2">${(s.kind || 'search') === 'compare' ? 'Compare' : 'Search'} · ${esc(s.cons || 'Exact words only')}</span></td><td class="num">${s.hits}<span class="s2">${(s.kind || 'search') === 'compare' ? 'contracts' : 'passages'}</span></td><td class="nowrap">${fd(s.saved)}</td><td class="nowrap">${esc(s.last)}</td><td class="num nowrap"><button class="btn btn-sm btn-outline" data-act="savedRun" data-arg="${s.id}"><i class="fa-solid fa-rotate-right"></i>Run again</button> <button class="ibtn" data-act="savedDel" data-arg="${s.id}" aria-label="Delete saved search"><i class="fa-regular fa-trash-can"></i></button></td></tr>`).join('')}</tbody></table></div>`;
    return h;
  };

  /* ---------- Page: Contracts repository ---------- */
  const pRepository = () => {
    if (S.data === 'empty') return ph('Contracts', '') + empty('fa-regular fa-folder-open', 'No contracts yet', 'Upload signed contracts, or connect Signit, Google Drive or OneDrive. Mohla reads each one and lists its dates, money and obligations.', uploadBtn);
    let rows = M.contracts.filter((c) => (!S.fType || c.type === S.fType) && (!S.fDept || c.dept === S.fDept) && (!S.q || (vname(c) + ' ' + c.title + ' ' + c.type).toLowerCase().includes(S.q.toLowerCase())));
    rows = rows.sort((a, b) => D(keyDate(a).date) - D(keyDate(b).date));
    const types = [...new Set(M.contracts.map((c) => c.type))].sort(), depts = [...new Set(M.contracts.map((c) => c.dept))].sort();
    let h = ph('Contracts', `${M.contracts.length} contracts · ${M.contracts.reduce((n, c) => n + c.docs.length, 0)} documents`, askBtn + uploadBtn);
    h += `<div class="toolbar"><div class="search"><i class="fa-solid fa-magnifying-glass"></i><input id="repoQ" placeholder="Search vendor, contract or type" value="${esc(S.q)}"></div>
      <select class="sel" id="fType" aria-label="Type"><option value="">All types</option>${types.map((t) => `<option ${S.fType === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <select class="sel" id="fDept" aria-label="Department"><option value="">All departments</option>${depts.map((t) => `<option ${S.fDept === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="sp" style="flex:1"></div><span class="muted sm">Sorted by the next date to act</span></div>`;
    h += `<div class="twrap"><table class="wide"><thead><tr><th style="width:28%">Contract</th><th>Department</th><th>Contact person</th><th class="num">Yearly value</th><th>Renewal or end</th><th title="Conflict to review: the Arabic and English wordings disagree. Needs review: some values Mohla read still need confirming in the contract. A countdown names the next date that needs a decision, red within 30 days and orange within 90. Active: nothing due in the next 90 days.">Status</th><th></th></tr></thead><tbody>`;
    rows.forEach((c) => {
      const v = V(c.vendor), open = S.expanded[c.id], pc = v.contacts[0];
      h += `<tr class="clk" data-act="expand" data-arg="${c.id}"><td class="t1 cn"><div style="display:flex;gap:10px;align-items:flex-start"><i class="fa-solid fa-chevron-${open ? 'down' : 'right'} muted" style="font-size:11px;margin-top:4px;width:12px"></i><div>${esc(v.name)}<span class="s2">${esc(c.title)} · ${esc(c.type)}</span></div></div></td>
        <td>${c.dept}<span class="s2">${esc(c.owner)}</span></td><td>${esc(pc.name)}<span class="s2">${esc(pc.email)}</span></td>
        <td class="num">${c.annual ? money(c.annual) + (c.oneOff ? '<span class="s2">one-off</span>' : '') : '—'}</td>
        <td class="nowrap">${fd(c.end)}<span class="s2">${c.autoRenew ? 'Auto-renews ' + c.renewalTerm + ' mo' : 'No auto-renewal'}</span></td>
        <td>${statusBadge(c)}</td>
        <td class="num nowrap"><button class="btn btn-sm btn-poutline" data-act="brief" data-arg="${c.id}"><i class="fa-solid fa-wand-magic-sparkles"></i>Renewal brief</button> <button class="ibtn" data-act="rowmenu" data-arg="${c.id}" aria-label="More actions"><i class="fa-solid fa-ellipsis-vertical"></i></button></td></tr>`;
      if (open) c.docs.forEach((d) => { h += `<tr class="sub clk" data-act="doc" data-arg="${d.id}"><td class="t1" colspan="3"><i class="fa-regular fa-file-lines muted" style="margin-right:8px"></i>${esc(d.name)}<span class="s2">${d.kind} · ${fd(d.date)} · ${d.pages} pages</span></td><td colspan="3" class="muted sm">Source: ${c.source}</td><td class="num"><span class="lnk sm">Open</span></td></tr>`; });
    });
    h += `</tbody></table></div>`;
    return h;
  };

  /* ---------- Page: Renewals ---------- */
  const pRenewals = () => {
    const right = `<div class="seg2"><button class="${S.renView === 'calendar' ? 'on' : ''}" data-act="renView" data-arg="calendar"><i class="fa-regular fa-calendar"></i>Calendar</button><button class="${S.renView === 'timeline' ? 'on' : ''}" data-act="renView" data-arg="timeline"><i class="fa-solid fa-bars-staggered"></i>Timeline</button></div>
      <select class="sel" id="year" aria-label="Year">${[2026, 2027, 2028].map((y) => `<option ${S.year === y ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <button class="btn btn-outline" data-act="rules"><i class="fa-regular fa-bell"></i>Reminder rules</button>`;
    if (S.data === 'empty') return ph('Renewals', '') + empty('fa-regular fa-calendar', 'No dates yet', 'Renewal, opt-out and expiry dates appear here once contracts are uploaded.', uploadBtn);
    const ev = allEvents();
    const soon = ev.filter((e) => days(e.date) >= 0 && days(e.date) <= 90);
    const opt = soon.filter((e) => e.type === 'optout'), exp = soon.filter((e) => e.type === 'expiry'), opn = soon.filter((e) => e.type === 'option' && e.label.includes('opens'));
    const optVal = opt.reduce((n, e) => n + e.c.annual, 0);
    const first = opt[0];
    let h = ph('Renewals', 'Every date a decision is due, with the days left to act', right);
    h += `<div class="card"><div class="ch"><div><h2><i class="fa-solid fa-wand-magic-sparkles" style="color:var(--primary);margin-right:8px"></i>Next 90 days, summarised by Mohla</h2><p>Generated today from ${M.contracts.length} contracts · ${fd(M.today)}</p></div><button class="btn btn-sm btn-outline" data-act="asstAsk" data-arg="What needs a decision in the next 90 days?">Ask a follow-up</button></div>
      <p style="font-size:15px;line-height:23px;color:var(--tx1)">${opt.length} contracts worth <b>${money(optVal)} a year</b> reach their opt-out deadline, ${exp.length} protections expire and ${opn.length} break option opens. Most urgent: <b>${esc(vname(first.c))}</b>, ${days(first.date)} days left to stop a ${first.c.renewalTerm}-month renewal at +${first.c.increase}%${conflict(first.c) ? ', and its notice period needs legal review' : ''}.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">${soon.filter((e) => e.type === 'optout' || e.type === 'expiry' || (e.type === 'option' && e.label.includes('opens'))).slice(0, 6).map((e) => `<button class="qchip" data-act="evd" data-arg="${e.c.id}"><span class="dot" style="background:${EVC[e.type][1]};margin-right:6px"></span>${esc(vname(e.c))} · ${fd(e.date)}</button>`).join('')}</div></div>`;
    h += `<div class="legend" style="margin:4px 0 12px">${Object.keys(EVC).map((k) => `<label title="${esc(EVT[k])}" style="display:inline-flex;gap:6px;align-items:center;cursor:help"><input type="checkbox" style="cursor:pointer" data-ev="${k}" ${S.evOn[k] ? 'checked' : ''}><span class="dot" style="background:${EVC[k][1]}"></span>${EVC[k][0]}</label>`).join('')}</div>`;
    const yev = ev.filter((e) => S.evOn[e.type] && new Date(D(e.date)).getUTCFullYear() === S.year);
    if (S.renView === 'calendar') {
      h += `<div class="yeargrid">`;
      for (let m = 0; m < 12; m++) {
        const me = yev.filter((e) => new Date(D(e.date)).getUTCMonth() === m);
        const now = S.year === 2026 && m === 11;
        h += `<div class="mbox ${now ? 'now' : ''}"><h3>${MONL[m]} <span>${me.length ? me.length + (me.length === 1 ? ' date' : ' dates') : ''}</span></h3>${me.length ? me.map((e) => `<button class="ev" data-act="evd" data-arg="${e.c.id}${e.o ? '|' + e.o.id : ''}"><span class="d">${new Date(D(e.date)).getUTCDate()}</span><span class="dot" style="background:${EVC[e.type][1]}"></span><span class="t"><b>${esc(vname(e.c))}</b>${esc(e.label)}</span></button>`).join('') : '<div class="muted sm" style="padding:6px">No dates</div>'}</div>`;
      }
      h += `</div>`;
    } else {
      const y0 = Date.UTC(S.year, 0, 1), y1 = Date.UTC(S.year + 1, 0, 1), P = (s) => Math.max(0, Math.min(100, (D(s) - y0) / (y1 - y0) * 100));
      const inYear = (s) => D(s) >= y0 && D(s) < y1;
      const rows = M.contracts.filter((c) => events(c).some((e) => inYear(e.date)) || (c.breakFrom && inYear(c.breakFrom)));
      h += `<div class="tl"><div class="tlg"><div class="tlh">Contract</div><div class="tlm">${MON.map((m) => `<div>${m}</div>`).join('')}</div>`;
      const todayIn = inYear(M.today);
      rows.forEach((c) => {
        let bars = '';
        const oo = optOut(c);
        if (oo && S.evOn.optout) { const a = addDays(oo, -120); if (D(oo) >= y0 && D(a) < y1) { const l = P(a), w = Math.max(1.5, P(oo) - l); bars += `<div class="bar" data-act="evd" data-arg="${c.id}" style="left:${l}%;width:${w}%;background:#FEF7F2;color:#A64C01;box-shadow:inset 0 0 0 1px #F8C7A1">${w > 8 ? 'Decision window' : ''}</div>`; } }
        if (c.breakFrom && S.evOn.option && D(c.breakTo) >= y0 && D(c.breakFrom) < y1) { const l = P(c.breakFrom), w = Math.max(1.5, P(c.breakTo) - l); bars += `<div class="bar" data-act="evd" data-arg="${c.id}" style="left:${l}%;width:${w}%;background:#F1F5F9;color:#334155;box-shadow:inset 0 0 0 1px #CBD5E1">Break option</div>`; }
        events(c).filter((e) => e.type !== 'option' && S.evOn[e.type] && inYear(e.date)).forEach((e) => { bars += `<div class="mk" data-act="evd" data-arg="${c.id}" title="${esc(e.label)} · ${fd(e.date)}" style="left:${P(e.date)}%;background:${EVC[e.type][1]}"></div>`; });
        if (S.evOn.obligation) M.obligations.filter((o) => o.contract === c.id && o.status !== 'done' && inYear(o.due)).forEach((o) => { bars += `<div class="mk" data-act="evd" data-arg="${c.id}|${o.id}" title="${esc(o.title)} · ${fd(o.due)}" style="left:${P(o.due)}%;background:${EVC.obligation[1]};width:11px;height:11px;top:16px"></div>`; });
        h += `<div class="tlr" data-act="evd" data-arg="${c.id}"><b>${esc(vname(c))}</b><span>${esc(c.title)}</span></div><div class="tlc">${todayIn ? `<div class="today" style="left:${P(M.today)}%"></div>` : ''}${bars}</div>`;
      });
      h += `</div></div><p class="muted sm" style="margin-top:8px">The decision window opens 120 days before each opt-out deadline. Diamonds mark the dates; hover for details, click for the full record.</p>`;
    }
    return h;
  };

  /* ---------- Page: Compare ---------- */
  const COLS = {
    cap: { l: 'Liability cap', key: 'cap', v: (c) => c.type === 'Insurance policy' ? 'Not applicable' : c.cap ? money(c.cap) + ` <span class="muted sm">(${(c.cap / (c.annual || 1)).toFixed(2).replace(/0$/, '')}× fees)</span>` : 'Not found', bad: (c) => c.type === 'Insurance policy' ? '' : !c.cap ? 'No cap found: liability may be unlimited' : (c.annual && c.cap / c.annual < 1 ? 'Below playbook: at least 1× yearly fees' : '') },
    increase: { l: 'Price increase', key: 'increase', v: (c) => c.increase == null ? 'Not found' : c.increase + '%' + (c.increaseCap ? `, capped at ${c.increaseCap}%` : c.increase ? ', no cap' : ''), bad: (c) => c.increase > 5 ? 'Above playbook: at most 5%' : (c.increase > 3 && !c.increaseCap ? 'Uncapped increase' : '') },
    notice: { l: 'Notice to stop renewal', key: 'renewal', v: (c) => c.autoRenew ? (conflict(c) ? `${c.notice} days (Arabic) vs ${c.noticeAlt} (English)` : c.notice + ' days') : 'No auto-renewal', bad: (c) => conflict(c) ? 'Languages conflict' : (c.notice > 90 ? 'Above playbook: at most 90 days' : '') },
    term: { l: 'Renewal term', key: 'renewal', v: (c) => c.autoRenew ? c.renewalTerm + ' months' : '—', bad: (c) => c.renewalTerm >= 36 ? 'Above playbook: 12 months preferred' : '' },
    termination: { l: 'Termination', key: 'termination', v: (c) => esc(c.termination), bad: (c) => /^No termination/.test(c.termination) ? 'No exit right' : '' },
    dp: { l: 'Data protection', key: 'dp', v: (c) => c.dp, bad: (c) => c.personalData && c.dp === 'No' ? 'Required: vendor handles personal data' : '' },
    payment: { l: 'Payment terms', key: 'payment', v: (c) => esc(c.payment), bad: () => '' },
    law: { l: 'Governing law and language', key: 'law', v: (c) => esc(c.law + '; ' + c.language), bad: () => '' }
  };
  const runCompare = (q) => {
    const t = q.toLowerCase(); const cols = [];
    if (/liab|cap|indemn/.test(t)) cols.push('cap');
    if (/increase|price|escalat|uplift/.test(t)) cols.push('increase');
    if (/notice|opt|renew/.test(t)) cols.push('notice', 'term');
    if (/terminat|exit|convenience/.test(t)) cols.push('termination');
    if (/data|pdpl|privacy|personal/.test(t)) cols.push('dp');
    if (/pay/.test(t)) cols.push('payment');
    if (/law|language|jurisdiction/.test(t)) cols.push('law');
    if (!cols.length) cols.push('cap', 'increase', 'termination');
    let rows = M.contracts.filter((c) => c.type !== 'NDA');
    if (/\bit\b|software|saas|cloud|tech/.test(t)) rows = rows.filter((c) => V(c.vendor).category === 'IT');
    else if (/facilit|security|catering|clean/.test(t)) rows = rows.filter((c) => V(c.vendor).category === 'Facilities');
    S.cmpQ = q; S.cmpCols = [...new Set(cols)]; S.cmpRows = rows.map((c) => c.id);
  };
  const cmpBody = () => {
    let h = '';
    if (S.ai === 'notfound') return `<div class="alert a-gray"><i class="fa-solid fa-circle-info"></i><span>No contracts contain the terms in this question. Searched ${M.contracts.length} contracts and ${M.contracts.reduce((n, c) => n + c.docs.length, 0)} documents. Try other words.</span></div>`;
    const rows = S.cmpRows.map(C);
    const flags = rows.reduce((n, c) => n + S.cmpCols.filter((k) => COLS[k].bad(c)).length, 0);
    h += `<div class="understood">Understood as <span class="tchip"><i class="fa-regular fa-folder-open muted"></i>${rows.length} contracts</span>${S.cmpCols.map((k) => `<span class="tchip">${COLS[k].l}</span>`).join('')}<span class="tchip"><i class="fa-solid fa-book muted"></i>Checked against the playbook</span><span style="flex:1"></span><button class="btn btn-sm btn-outline" data-act="asstAsk" data-arg="${esc(S.cmpQ)}"><i class="fa-solid fa-wand-magic-sparkles"></i>Ask the assistant</button><button class="btn btn-sm btn-outline" data-act="cmpExport"><i class="fa-solid fa-download"></i>Export CSV</button></div>`;
    h += `<div class="alert ${flags ? 'a-warn' : 'a-info'}"><i class="fa-solid ${flags ? 'fa-triangle-exclamation' : 'fa-circle-check'}"></i><span>${flags ? `${flags} values break the playbook or could not be found. They are highlighted below.` : 'All values meet the playbook.'}</span></div>`;
    h += `<div class="twrap"><table><thead><tr><th>Vendor and contract</th><th class="num">Yearly value</th>${S.cmpCols.map((k) => `<th>${COLS[k].l}</th>`).join('')}</tr></thead><tbody>${rows.map((c) => `<tr><td class="t1">${esc(vname(c))}<span class="s2">${esc(c.title)}</span></td><td class="num">${money(c.annual)}</td>${S.cmpCols.map((k, i) => { const b = COLS[k].bad(c); return `<td class="cmp ${b ? 'bad' : ''}">${COLS[k].v(c)} ${cite(c, COLS[k].key, i + 1)}${b ? `<span class="flag"><i class="fa-solid fa-triangle-exclamation"></i> ${b}</span>` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
    return h;
  };

  /* ---------- Page: Obligations ---------- */
  const oStatus = (o) => (S.oblDone[o.id] ? 'done' : o.status);
  const OB = { upcoming: ['Upcoming', 'b-gray'], due: ['Due soon', 'b-warn'], overdue: ['Overdue', 'b-err'], done: ['Done', 'b-ok'] };
  const pObligations = () => {
    if (S.data === 'empty') return ph('Obligations', '') + empty('fa-solid fa-list-check', 'No obligations yet', 'Mohla lists what you and your vendors must do under each contract, with owners and due dates.', uploadBtn);
    const all = M.obligations;
    const open = all.filter((o) => oStatus(o) !== 'done');
    const in30 = open.filter((o) => days(o.due) >= 0 && days(o.due) <= 30).length;
    let rows = all.filter((o) => (S.oblDir === 'all' || o.dir === S.oblDir) && (!S.oblStatus || oStatus(o) === S.oblStatus) && (!S.oblQ || (o.title + ' ' + vname(C(o.contract))).toLowerCase().includes(S.oblQ.toLowerCase())));
    rows = rows.sort((a, b) => D(a.due) - D(b.due));
    let h = ph('Obligations', 'What we and our vendors must do, extracted from every contract', `<button class="btn btn-outline" data-act="asstAsk" data-arg="Which obligations are due in the next 30 days?"><i class="fa-solid fa-wand-magic-sparkles"></i>Ask</button>`);
    h += `<div class="kpis"><div class="kpi"><div class="l">Overdue</div><div class="v" style="color:var(--err)">${open.filter((o) => oStatus(o) === 'overdue').length}</div><div class="h">Needs action now</div></div><div class="kpi"><div class="l">Due in 30 days</div><div class="v">${in30}</div><div class="h">Across ${new Set(open.filter((o) => days(o.due) <= 30).map((o) => o.contract)).size} contracts</div></div><div class="kpi"><div class="l">Ours, open</div><div class="v">${open.filter((o) => o.dir === 'ours').length}</div><div class="h">Things we must do</div></div><div class="kpi"><div class="l">Theirs, open</div><div class="v">${open.filter((o) => o.dir === 'theirs').length}</div><div class="h">Things vendors must do</div></div></div>`;
    h += `<div class="toolbar"><div class="seg2">${[['all', 'All'], ['ours', 'Ours'], ['theirs', 'Theirs']].map(([k, l]) => `<button class="${S.oblDir === k ? 'on' : ''}" data-act="oblDir" data-arg="${k}">${l}</button>`).join('')}</div>
      <select class="sel" id="oblStatus" aria-label="Status"><option value="">All statuses</option>${Object.keys(OB).map((k) => `<option value="${k}" ${S.oblStatus === k ? 'selected' : ''}>${OB[k][0]}</option>`).join('')}</select>
      <div class="search"><i class="fa-solid fa-magnifying-glass"></i><input id="oblQ" placeholder="Search obligations" value="${esc(S.oblQ)}"></div></div>`;
    h += `<div class="twrap"><table><thead><tr><th style="width:30%">Obligation</th><th>Type</th><th>Whose</th><th>Contract</th><th>Owner</th><th>Due</th><th>Status</th><th>Source</th></tr></thead><tbody>${rows.map((o) => { const c = C(o.contract), st = oStatus(o); return `<tr class="clk" data-act="obl" data-arg="${o.id}"><td class="t1">${esc(o.title)}<span class="s2">${o.recur}${o.amount ? ' · ' + money(o.amount) : ''}</span></td><td>${o.type}</td><td>${o.dir === 'ours' ? 'Ours' : 'Theirs'}</td><td>${esc(vname(c))}</td><td>${esc(o.owner)}</td><td class="nowrap">${fd(o.due)}<span class="s2">${st === 'done' ? '' : days(o.due) < 0 ? Math.abs(days(o.due)) + ' days ago' : 'in ' + days(o.due) + ' days'}</span></td><td><span class="badge ${OB[st][1]}">${OB[st][0]}</span></td><td><button class="lnk sm" data-act="doc" data-arg="${masterDoc(c).id}">${o.clause}</button></td></tr>`; }).join('')}</tbody></table></div>`;
    return h;
  };

  /* ---------- Page: Vendors ---------- */
  const vendorRows = () => {
    const catTot = {};
    M.contracts.forEach((c) => { const cat = V(c.vendor).category; if (!c.oneOff) catTot[cat] = (catTot[cat] || 0) + c.annual; });
    const catN = {};
    M.vendors.forEach((v) => (catN[v.category] = (catN[v.category] || 0) + 1));
    return M.vendors.map((v) => {
      const cs = M.contracts.filter((c) => c.vendor === v.id);
      const val = cs.reduce((n, c) => n + c.annual, 0);
      const share = catTot[v.category] ? Math.round(cs.filter((c) => !c.oneOff).reduce((n, c) => n + c.annual, 0) / catTot[v.category] * 100) : 0;
      const next = cs.map(keyDate).sort((a, b) => D(a.date) - D(b.date))[0];
      return { v, cs, val, share, multi: catN[v.category] > 1, next };
    });
  };
  const pVendors = () => {
    if (S.data === 'empty') return ph('Vendors', '') + empty('fa-regular fa-building', 'No vendors yet', 'Vendors are created from the parties in your contracts, with their contacts and spend.', uploadBtn);
    const R = vendorRows();
    let h = ph('Vendors', `${R.length} vendors from ${M.contracts.length} contracts`, `<button class="btn btn-outline" data-act="vexport"><i class="fa-solid fa-download"></i>Export CSV</button>`);
    h += `<div class="twrap"><table><thead><tr><th style="width:24%">Vendor</th><th>Category</th><th class="num">Contracts</th><th class="num">Yearly value</th><th class="num">Share of category</th><th>Next date</th><th>Primary contact</th><th>Flags</th></tr></thead><tbody>${R.map((r) => `<tr class="clk" data-act="vendor" data-arg="${r.v.id}"><td class="t1">${esc(r.v.name)}<span class="s2">CR ${r.v.cr} · ${r.v.city}</span></td><td>${r.v.category}</td><td class="num">${r.cs.length}</td><td class="num">${money(r.val)}</td><td class="num">${r.multi ? r.share + '%' : '—'}</td><td class="nowrap">${fd(r.next.date)}<span class="s2">${r.next.label}</span></td><td>${esc(r.v.contacts[0].name)}<span class="s2">${esc(r.v.contacts[0].role)}</span></td><td>${r.multi && r.share > 50 ? '<span class="badge b-warn">Concentration</span> ' : ''}${r.v.critical ? '<span class="badge b-gray">Critical service</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`;
    return h;
  };

  /* ---------- Page: AI reports ---------- */
  const bars = (data, unit) => {
    const max = Math.max(...data.map((d) => d.v), 1);
    return `<div style="display:flex;flex-direction:column;gap:10px">${data.map((d) => `<div style="display:grid;grid-template-columns:minmax(80px,140px) minmax(60px,1fr) auto;gap:12px;align-items:center;font-size:13px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(d.l)}">${esc(d.l)}</span><div style="height:14px;background:var(--bg-subtle);border-radius:4px"><div style="height:14px;border-radius:4px;background:#456EB2;width:${(d.v / max) * 100}%"></div></div><span class="num" style="text-align:right;font-weight:600">${unit === '%' ? d.v + '%' : money(d.v)}</span></div>`).join('')}</div>`;
  };
  const dash = (id) => {
    const live = M.contracts.filter((c) => c.annual && D(c.end) >= D('2027-01-01'));
    if (id === 'r1') {
      const by = {}; live.forEach((c) => (by[c.dept] = (by[c.dept] || 0) + c.annual));
      const data = Object.keys(by).map((k) => ({ l: k, v: by[k] })).sort((a, b) => b.v - a.v);
      const tot = data.reduce((n, d) => n + d.v, 0);
      return `<div class="kpis k3"><div class="kpi bd"><div class="l">Committed in 2027</div><div class="v">${money(tot)}</div><div class="h">${live.length} contracts</div></div><div class="kpi bd"><div class="l">Largest department</div><div class="v">${data[0].l}</div><div class="h">${money(data[0].v)}</div></div><div class="kpi bd"><div class="l">Renews if nobody acts</div><div class="v">${money(live.filter((c) => c.autoRenew).reduce((n, c) => n + c.annual, 0))}</div><div class="h">Auto-renewing contracts</div></div></div>
        <div class="dgrid"><div class="panel"><h4>Committed spend by department</h4>${bars(data)}</div><div class="panel"><h4>Largest contracts</h4>${bars(live.sort((a, b) => b.annual - a.annual).slice(0, 6).map((c) => ({ l: vname(c), v: c.annual })))}</div></div>`;
    }
    if (id === 'r2') {
      const lim = addDays(M.today, 182);
      const ev = allEvents().filter((e) => ['optout', 'expiry', 'option', 'renewal'].includes(e.type) && D(e.date) >= D(M.today) && D(e.date) <= D(lim) && !(e.type === 'option' && e.label.includes('closes')));
      return `<div class="kpis k3"><div class="kpi bd"><div class="l">Dates in the next 6 months</div><div class="v">${ev.length}</div></div><div class="kpi bd"><div class="l">Opt-out deadlines</div><div class="v">${ev.filter((e) => e.type === 'optout').length}</div></div><div class="kpi bd"><div class="l">Yearly value at stake</div><div class="v">${money([...new Set(ev.map((e) => e.c))].reduce((n, c) => n + c.annual, 0))}</div></div></div>
        <div class="twrap"><table><thead><tr><th>Date</th><th>Vendor</th><th>What happens</th><th class="num">Yearly value</th></tr></thead><tbody>${ev.map((e) => `<tr class="clk" data-act="evd" data-arg="${e.c.id}"><td class="nowrap">${fd(e.date)}</td><td class="t1">${esc(vname(e.c))}</td><td><span class="dot" style="background:${EVC[e.type][1]};margin-right:6px"></span>${esc(e.label)}</td><td class="num">${money(e.c.annual)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    if (id === 'r3') {
      const R = vendorRows().filter((r) => r.multi).sort((a, b) => b.share - a.share);
      return `<div class="dgrid"><div class="panel"><h4>Share of category spend</h4>${bars(R.map((r) => ({ l: r.v.name, v: r.share })), '%')}</div><div class="panel"><h4>Above 50% of their category</h4>${R.filter((r) => r.share > 50).map((r) => `<p style="margin-bottom:8px"><b>${esc(r.v.name)}</b> holds ${r.share}% of ${r.v.category} spend (${money(r.val)} a year)${r.v.critical ? ' and runs a critical service' : ''}.</p>`).join('')}</div></div>`;
    }
    const issues = [];
    M.contracts.filter((c) => c.type !== 'NDA').forEach((c) => ['cap', 'increase', 'notice', 'term', 'termination', 'dp'].forEach((k) => { const b = COLS[k].bad(c); if (b) issues.push({ c, k, b }); }));
    return `<div class="kpis k3"><div class="kpi bd"><div class="l">Playbook issues</div><div class="v">${issues.length}</div></div><div class="kpi bd"><div class="l">Contracts affected</div><div class="v">${new Set(issues.map((i) => i.c.id)).size}</div></div><div class="kpi bd"><div class="l">Most common</div><div class="v" style="font-size:18px">Liability cap</div></div></div>
      <div class="twrap"><table><thead><tr><th>Vendor</th><th>Clause</th><th>Issue</th><th>Source</th></tr></thead><tbody>${issues.map((i, n) => `<tr><td class="t1">${esc(vname(i.c))}</td><td>${COLS[i.k].l}</td><td>${i.b}</td><td>${cite(i.c, COLS[i.k].key, n + 1)}</td></tr>`).join('')}</tbody></table></div>`;
  };
  const genReport = (v) => {
    S.page = 'reports';
    const ex = S.reports.find((r) => r.q.toLowerCase() === v.toLowerCase());
    if (ex) { S.rep = ex.id; S.repLoading = true; render(); setTimeout(() => { S.repLoading = false; ex.last = 'Just now'; render(); }, 900); return; }
    const t = v.toLowerCase();
    const base = /renew|expir|next|month/.test(t) ? 'r2' : /concentr|share|depend|half of/.test(t) ? 'r3' : /playbook|break|risk|issue|missing/.test(t) ? 'r4' : 'r1';
    const r = { id: 'q' + Date.now(), q: v, last: 'Just now', base, custom: true };
    S.reports.unshift(r); S.rep = r.id; S.repLoading = true; render();
    setTimeout(() => { S.repLoading = false; render(); }, 1100);
  };
  const homeGo = (q) => { runSearch(q); S.page = 'search'; render(); };
  const pReports = () => {
    if (S.data === 'empty') return ph('AI reports', '') + empty('fa-solid fa-chart-column', 'No data to report on yet', 'Ask questions about your contracts once they are uploaded, and get a dashboard you can export.', uploadBtn);
    const cur = S.reports.find((r) => r.id === S.rep) || S.reports[0];
    let h = ph('AI reports', 'Ask a question, get a dashboard, export it to PowerPoint');
    h += `<div class="rlay"><div class="card" style="padding:12px;align-self:start"><div style="display:flex;justify-content:space-between;align-items:center;padding:4px 6px 10px"><b>Saved reports</b><button class="lnk sm" data-act="repNew">+ New</button></div><div class="sq">${S.reports.map((r) => `<div class="sqi ${r.id === cur.id ? 'on' : ''}"><button class="q" style="text-align:left" data-act="rep" data-arg="${r.id}">${esc(r.q)}<small>Last run ${r.last}</small></button><button class="ibtn" data-act="repRun" data-arg="${r.id}" title="Run again" aria-label="Run again"><i class="fa-solid fa-rotate-right"></i></button></div>`).join('')}</div></div>
      <div><div class="card"><form class="askhero" id="repForm"><i class="fa-solid fa-wand-magic-sparkles lead"></i><input id="repQ" placeholder="What do you want to report? — try “committed spend by vendor for 2027”" aria-label="What do you want to report?"><button class="btn btn-primary" type="submit">Generate</button></form></div>
      <div class="card"><div class="ch"><div><h2>${esc(cur.q)}</h2><p>Last run ${cur.last} · from ${M.contracts.length} contracts · every figure links to its contracts</p></div><div style="display:flex;gap:8px"><button class="btn btn-sm btn-outline" data-act="repRun" data-arg="${cur.id}"><i class="fa-solid fa-rotate-right"></i>Run again</button><button class="btn btn-sm btn-primary" data-act="repPpt"><i class="fa-regular fa-file-powerpoint"></i>Export to PowerPoint</button></div></div>
      ${S.repLoading ? '<div class="empty"><div class="typing"><span></span><span></span><span></span></div><p>Reading contracts and building the dashboard</p></div>' : (S.ai === 'notfound' && cur.custom ? '<div class="alert a-gray"><i class="fa-solid fa-circle-info"></i><span>The contracts do not hold the data this question needs. Mohla will not estimate it.</span></div>' : dash(cur.base || cur.id))}</div></div></div>`;
    return h;
  };

  /* ---------- Page: Agents ---------- */
  const pAgents = () => {
    let h = ph('Agents', 'Work that runs on its own and reaches you in Slack, Teams or email', `<button class="btn btn-primary" data-act="agentNew"><i class="fa-solid fa-plus"></i>New agent</button>`);
    h += `<div class="alert a-info"><i class="fa-solid fa-shield-halved"></i><span>Agents message your own team. Anything addressed to a vendor is saved as a draft for a person to send.</span></div>`;
    h += `<div class="agrid">${S.agents.map((a, i) => `<div class="acard"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px"><h3><i class="fa-solid fa-robot" style="color:var(--primary)"></i>${esc(a.name)}</h3><label class="tg ${a.on ? 'on' : ''}" data-act="agentToggle" data-arg="${i}"><span class="tr"></span>${a.on ? 'On' : 'Off'}</label></div>
      <div class="arow"><span>Trigger</span><span>${esc(a.trigger)}</span></div><div class="arow"><span>Only if</span><span>${esc(a.cond)}</span></div><div class="arow"><span>Task</span><span>${esc(a.task)}</span></div><div class="arow"><span>Sends to</span><span>${esc(a.action)}</span></div>
      <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--bd);padding-top:12px"><span class="muted sm">Last run: ${esc(a.last)}</span><div style="display:flex;gap:6px"><button class="btn btn-sm btn-outline" data-act="agentTest" data-arg="${i}">Test run</button><button class="btn btn-sm btn-flat" data-act="agentEdit" data-arg="${i}">Edit</button></div></div></div>`).join('')}</div>`;
    return h;
  };
  const TRIG_CUSTOM = 'Custom (describe it)';
  const TRIG = ['Days before an opt-out deadline', 'Days before a renewal or end date', 'Days before a guarantee or insurance expires', 'An obligation is due or overdue', 'A new contract is signed on Signit', 'A new contract is uploaded', 'An extracted term matches a condition', 'A contract breaks the playbook', 'A law or knowledge base document changes', 'A vendor goes above a share of category spend', 'On a schedule (daily, weekly, monthly)', TRIG_CUSTOM];
  const ACT = ['Slack message', 'Microsoft Teams message', 'Gmail email to my team', 'Gmail draft to the vendor (a person sends it)', 'Task in Mohla'];

  /* ---------- Page: Knowledge base ---------- */
  const pKb = () => {
    let h = ph('Knowledge base', 'Context Mohla uses when it reads, compares and answers', `<button class="btn btn-primary" data-act="kbUpload"><i class="fa-solid fa-arrow-up-from-bracket"></i>Upload document</button>`);
    h += `<div class="tabs">${[['playbook', 'Playbook'], ['laws', 'Laws and regulations'], ['docs', 'Company documents']].map(([k, l]) => `<button class="tab ${S.kbTab === k ? 'on' : ''}" data-act="kbTab" data-arg="${k}">${l}</button>`).join('')}</div>`;
    if (S.kbTab === 'playbook') {
      h += `<div class="alert a-info"><i class="fa-solid fa-circle-info"></i><span>Compare, reports and the new contract check flag values against these positions.</span></div>`;
      h += `<div class="twrap"><table><thead><tr><th>Clause</th><th>Preferred</th><th>Fallback</th><th>Not acceptable</th><th>Applies to</th></tr></thead><tbody>${M.playbook.map((p) => `<tr><td class="t1">${p.clause}</td><td>${esc(p.preferred)}</td><td>${esc(p.fallback)}</td><td>${esc(p.no)}</td><td>${p.applies}</td></tr>`).join('')}</tbody></table></div>`;
    } else if (S.kbTab === 'laws') {
      h += `<div class="alert a-warn"><i class="fa-solid fa-scale-balanced"></i><span>Laws are reference context for flags and answers. Mohla shows what contracts say and what follows from them; it does not give legal advice. Keep these texts up to date.</span></div>`;
      h += `<div class="twrap"><table><thead><tr><th style="width:44%">Document</th><th>Jurisdiction</th><th>Area</th><th>Added</th><th>Used by AI</th></tr></thead><tbody>${M.laws.map((l, i) => `<tr><td class="t1">${esc(l.name)}</td><td>${l.juris}</td><td>${l.area}</td><td>${fd(l.added)}</td><td><label class="tg ${S.lawsOn[i] ? 'on' : ''}" data-act="lawToggle" data-arg="${i}"><span class="tr"></span>${S.lawsOn[i] ? 'On' : 'Off'}</label></td></tr>`).join('')}</tbody></table></div>`;
    } else {
      h += `<div class="twrap"><table><thead><tr><th style="width:44%">Document</th><th>Area</th><th>Added</th><th>Used by AI</th></tr></thead><tbody>${M.companyDocs.map((d) => `<tr><td class="t1"><i class="fa-regular fa-file-lines muted" style="margin-right:8px"></i>${esc(d.name)}</td><td>${d.area}</td><td>${fd(d.added)}</td><td><span class="badge b-ok">On</span></td></tr>`).join('')}</tbody></table></div>`;
    }
    return h;
  };

  /* ---------- Page: Integrations ---------- */
  const pIntegrations = () => ph('Integrations', 'Where contracts come from and where agents send their work') + `<div class="igrid">${M.integrations.map((it, i) => `<div class="icard"><div style="display:flex;justify-content:space-between;align-items:flex-start"><div class="ilogo"><i class="${it.icon}"></i></div>${S.integ[i] ? '<span class="badge b-ok">Connected</span>' : '<span class="badge b-gray">Not connected</span>'}</div><b>${it.name}</b><p class="muted" style="font-size:13px">${it.desc}</p><div><button class="btn btn-sm ${S.integ[i] ? 'btn-outline' : 'btn-primary'}" data-act="integ" data-arg="${i}">${S.integ[i] ? 'Disconnect' : 'Connect'}</button></div></div>`).join('')}</div>`;

  /* ---------- Assistant ---------- */
  const brief = (c) => {
    const v = V(c.vendor), oo = optOut(c);
    const peers = M.contracts.filter((x) => x.id !== c.id && V(x.vendor).category === v.category && x.increase != null);
    const capped = peers.filter((x) => x.increaseCap && x.increaseCap <= 5).length;
    const r = vendorRows().find((x) => x.v.id === v.id);
    let h = `<h4>Renewal brief: ${esc(v.name)}</h4><p style="color:var(--tx2);font-size:12px">${esc(c.title)} · ${c.dept} · owner ${esc(c.owner)}</p><h4>Key dates</h4><ul>`;
    if (oo) h += `<li>Renews on ${fd(c.end)} for ${c.renewalTerm} months unless notice reaches ${esc(v.name)} by <b>${fd(oo)}</b> (${days(oo)} days left) ${cite(c, 'renewal', 1)}.</li>`;
    else if (c.breakFrom) h += `<li>One-time break option from ${fd(c.breakFrom)} to <b>${fd(c.breakTo)}</b> ${cite(c, 'break', 1)}.</li>`;
    else h += `<li>Ends on ${fd(c.end)} with no auto-renewal ${cite(c, 'term', 1)}.</li>`;
    if (conflict(c)) h += `<li>The Arabic text says ${c.notice} days’ notice, the English says ${c.noticeAlt}. Arabic prevails ${cite(c, 'law', 2)}, so the earlier date is used until legal confirms.</li>`;
    h += `</ul><h4>What we pay</h4><ul><li>${money(c.annual)} a year; ${esc(c.payment.toLowerCase())} ${cite(c, 'fees', 3)}.</li>`;
    if (c.increase != null) h += `<li>${c.increase ? `+${c.increase}% on renewal${c.increaseCap ? ', capped' : ', with no cap'}` : 'Fees fixed on renewal'} ${cite(c, 'increase', 4)}.</li>`;
    h += `</ul><h4>Leverage</h4><ul>`;
    if (c.increase > 3) h += `<li>Your playbook prefers at most 3% a year, 5% as a fallback.</li>`;
    if (peers.length) h += `<li>${capped} of ${peers.length} other ${v.category.toLowerCase()} contracts cap yearly increases at 5% or less.</li>`;
    if (r && r.multi) h += `<li>${esc(v.name)} holds ${r.share}% of ${v.category.toLowerCase()} spend${r.share > 50 ? ', a concentration worth reducing' : ''}.</li>`;
    if (c.sla) h += `<li>Service levels to review before deciding: ${esc(c.sla)} ${cite(c, 'sla', 5)}.</li>`;
    h += `</ul><h4>Risks</h4><ul>`;
    if (!c.cap && c.type !== 'Insurance policy') h += `<li>No liability cap found in the contract or its amendments; liability may be unlimited.</li>`;
    if (c.renewalTerm >= 36) h += `<li>Renewal locks in ${c.renewalTerm} months; ${esc(c.termination.toLowerCase())}.</li>`;
    if (c.personalData && c.dp === 'No') h += `<li>The vendor handles personal data but there is no data protection clause.</li>`;
    if (c.cap && c.increase <= 3 && c.renewalTerm < 36) h += `<li>No playbook issues found.</li>`;
    h += `</ul><h4>Suggested ask</h4><p>${c.increase > 3 ? 'Hold the price or cap increases at 3–5% a year' : 'Keep current pricing'}${!c.cap ? ', add a liability cap of at least one year of fees' : ''}${c.renewalTerm >= 36 ? ', shorten the renewal to 12 months or add an exit right' : ''}.</p>`;
    h += `<div class="tools"><button class="btn btn-sm btn-outline" data-act="toast" data-arg="Brief sent to ${esc(c.owner)} in Slack">Send to ${esc(c.owner.split(' ')[0])}</button><button class="btn btn-sm btn-flat" data-act="toast" data-arg="Brief copied">Copy</button></div>`;
    return h;
  };
  const answer = (q, ctxId) => {
    const t = q.toLowerCase();
    if (S.ai === 'notfound') return `<p>I couldn’t find this in your contracts. I searched ${ctxId ? '1 contract and its ' + C(ctxId).docs.length + ' documents' : M.contracts.length + ' contracts'} and found no clause that answers it. I won’t guess; try other words, or check documents in Pending review.</p>`;
    const ctx = ctxId ? C(ctxId) : null;
    const m = t.match(/renewal brief(?: for| of)? (.+?)(?:\?|$)/);
    if (ctx && /brief/.test(t)) return brief(ctx);
    if (m) { const c = M.contracts.find((x) => vname(x).toLowerCase().includes(m[1].trim().replace(/[.?]/g, ''))); if (c) return brief(c); }
    const set = ctx ? [ctx] : M.contracts.filter((c) => c.type !== 'NDA');
    if (/liab|cap/.test(t)) return `<p>${ctx ? '' : 'Liability caps across your vendor contracts:'}</p><ul>${set.map((c, i) => `<li><b>${esc(vname(c))}</b>: ${c.cap ? money(c.cap) + ` (${(c.cap / (c.annual || 1)).toFixed(2)}× yearly fees)` : 'no cap found'} ${cite(c, 'cap', i + 1)}</li>`).join('')}</ul><p>${set.filter((c) => !c.cap || c.cap < c.annual).length} are below your playbook of at least 1× yearly fees.</p>`;
    if (/terminat|exit|end early|get out/.test(t)) return `<ul>${set.map((c, i) => `<li><b>${esc(vname(c))}</b>: ${esc(c.termination)} ${cite(c, 'termination', i + 1)}</li>`).join('')}</ul>`;
    if (/increase|price|uplift/.test(t)) return `<ul>${set.filter((c) => c.increase != null).map((c, i) => `<li><b>${esc(vname(c))}</b>: ${c.increase}%${c.increaseCap ? ', capped' : c.increase ? ', no cap' : ''} ${cite(c, 'increase', i + 1)}</li>`).join('')}</ul>`;
    if (/oblig|due|must do/.test(t)) { const os = M.obligations.filter((o) => oStatus(o) !== 'done' && (!ctx || o.contract === ctx.id) && days(o.due) <= 30); return os.length ? `<p>Due in the next 30 days or overdue:</p><ul>${os.map((o, i) => `<li><b>${fd(o.due)}</b>: ${esc(o.title)} (${o.dir === 'ours' ? 'ours' : 'theirs'}, ${esc(vname(C(o.contract)))}) ${cite(C(o.contract), 'term', i + 1)}</li>`).join('')}</ul>` : '<p>Nothing is due in the next 30 days.</p>'; }
    if (/data|pdpl|personal/.test(t)) return `<ul>${set.map((c, i) => `<li><b>${esc(vname(c))}</b>: ${c.dp === 'Yes' ? 'data protection clause found' : c.personalData ? '<b>no data protection clause</b>, though the vendor handles personal data' : 'not applicable'} ${cite(c, c.dp === 'Yes' ? 'dp' : 'law', i + 1)}</li>`).join('')}</ul>`;
    if (/90 days|decision|renew|opt|notice|coming/.test(t)) { const ev = allEvents().filter((e) => (!ctx || e.c.id === ctx.id) && ['optout', 'expiry', 'option'].includes(e.type) && days(e.date) >= 0 && days(e.date) <= 90); return `<p>Decisions due in the next 90 days:</p><ul>${ev.map((e, i) => `<li><b>${fd(e.date)}</b>: ${esc(vname(e.c))}, ${esc(e.label.toLowerCase())} (${days(e.date)} days) ${cite(e.c, e.type === 'option' ? 'break' : e.type === 'expiry' ? (e.c.guarantee ? 'guarantee' : 'term') : 'renewal', i + 1)}</li>`).join('')}</ul><p>Ask for a renewal brief on any of them.</p>`; }
    if (ctx) return `<p><b>${esc(vname(ctx))}</b>, ${esc(ctx.title.toLowerCase())}: ${money(ctx.annual)} a year, ${fd(ctx.start)} to ${fd(ctx.end)} ${cite(ctx, 'term', 1)}. ${ctx.autoRenew ? `Renews for ${ctx.renewalTerm} months unless notice by ${fd(optOut(ctx))} ${cite(ctx, 'renewal', 2)}.` : ''} Termination: ${esc(ctx.termination.toLowerCase())} ${cite(ctx, 'termination', 3)}.</p>`;
    return `<p>Your portfolio has ${M.contracts.length} contracts with ${M.vendors.length} vendors, worth ${money(M.contracts.filter((c) => !c.oneOff).reduce((n, c) => n + c.annual, 0))} a year. Ask about dates, money, liability, termination, data protection or obligations, or ask for a renewal brief.</p>`;
  };
  const SUG = {
    legal: ['Which contracts have no liability cap?', 'Where can we terminate for convenience?', 'Which vendors handle personal data without a data protection clause?'],
    procurement: ['What needs a decision in the next 90 days?', 'Renewal brief for Hayat Facilities', 'Which contracts have uncapped price increases?'],
    executive: ['What needs a decision in the next 90 days?', 'Which obligations are due in the next 30 days?', 'Renewal brief for Rihla Cloud']
  };
  const renderAsst = () => {
    const el = $('#asst'); el.classList.toggle('on', S.asst);
    if (!S.asst) return;
    const ctx = S.asstCtx ? C(S.asstCtx) : null;
    const sug = ctx ? ['Renewal brief for this contract', 'What are the termination rights?', 'What obligations are due?'] : SUG[S.role];
    el.innerHTML = `<div class="ah"><div class="aic"><i class="fa-solid fa-wand-magic-sparkles"></i></div><div style="flex:1;min-width:0"><b>Assistant</b><div class="ctx">${ctx ? 'Asking about ' + esc(vname(ctx)) + ' · <button class="lnk" data-act="asstCtx">All contracts</button>' : 'Asking across all ' + M.contracts.length + ' contracts'}</div></div><button class="ibtn" data-act="asstClear" title="New chat" aria-label="New chat"><i class="fa-regular fa-pen-to-square"></i></button><button class="ibtn" data-act="asst" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="ab" id="ab">${S.msgs.length ? S.msgs.map((m) => (m.u ? `<div class="msg-u">${esc(m.u)}</div>` : m.wait ? '<div class="msg-a"><div class="typing"><span></span><span></span><span></span></div></div>' : `<div class="msg-a">${m.a}</div>`)).join('') : `<p class="muted">Answers come from your contracts only, and every fact links to the clause it came from.</p><div class="sugs">${sug.map((x) => `<button class="sug" data-act="asstAsk" data-arg="${esc(x)}">${esc(x)}</button>`).join('')}</div>`}</div>
      <form class="af" id="asstForm"><div class="abox"><textarea id="asstIn" placeholder="Ask about your contracts" aria-label="Ask about your contracts"></textarea><button class="btn btn-primary btn-sm" type="submit" aria-label="Send"><i class="fa-solid fa-arrow-up"></i></button></div></form>`;
    const ab = $('#ab'); ab.scrollTop = ab.scrollHeight;
  };
  const ask = (q, ctx) => {
    if (ctx !== undefined) { if (ctx !== S.asstCtx) S.msgs = []; S.asstCtx = ctx; }
    S.asst = true; S.msgs.push({ u: q }); S.msgs.push({ wait: true }); renderNav(); renderAsst();
    setTimeout(() => { S.msgs.pop(); S.msgs.push({ a: answer(q.replace('this contract', ''), S.asstCtx) }); renderAsst(); }, 650);
  };

  /* ---------- Document viewer ---------- */
  const openDoc = (docId, key) => {
    const c = M.contracts.find((x) => x.docs.some((d) => d.id === docId));
    S.viewer = { c: c.id, d: docId }; S.hl = key || null; S.vtab = 'extracted'; S.vmsgs = []; renderViewer();
    if (key) setTimeout(() => { const n = document.getElementById('cl-' + key); if (n) n.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 60);
  };
  const extracted = (c) => {
    const oo = optOut(c);
    const g = [
      ['Terms', [['Parties', `${M.org} and ${esc(vname(c))}`, 'parties', 'v'], ['Type', c.type, 'parties', 'v'], ['Start date', fd(c.start), 'term', 'v'], ['End date', fd(c.end), 'term', trustOf(c, 'end')], ['Governing law', c.law, 'law', 'v'], ['Language', c.language, 'law', 'v']]],
      ['Renewal', [['Auto-renewal', c.autoRenew ? 'Yes, ' + c.renewalTerm + ' months' : 'No', c.autoRenew ? 'renewal' : 'term', 'v'], ['Notice period', c.notice ? (conflict(c) ? `${c.notice} days (Arabic) · ${c.noticeAlt} days (English)` : c.notice + ' days') : '—', 'renewal', trustOf(c, 'notice')], ['Opt-out deadline', oo ? `${fd(oo)} <span class="muted sm">calculated: end date − ${c.notice} days</span>` : c.breakTo ? 'Break option ' + fd(c.breakFrom) + ' to ' + fd(c.breakTo) : '—', c.breakTo ? 'break' : 'renewal', c.breakTo ? trustOf(c, 'breakFrom') : trustOf(c, 'notice')]]],
      ['Financials', [['Value', c.annual ? money(c.annual) + (c.oneOff ? ' total' : ' a year') : '—', 'fees', trustOf(c, 'annual')], ['Price increase', c.increase == null ? 'Not found' : c.increase + '%' + (c.increaseCap ? ', capped at ' + c.increaseCap + '%' : c.increase ? ', no cap' : ''), 'increase', trustOf(c, 'increase')], ['Payment terms', esc(c.payment), 'payment', 'a']].concat(c.guarantee ? [['Guarantee', money(c.guarantee) + ' until ' + fd(c.guaranteeExpiry), 'guarantee', 'a']] : [])],
      ['Risk and protections', [['Liability cap', c.cap ? money(c.cap) : 'Not found', 'cap', trustOf(c, 'cap')], ['Termination', esc(c.termination), 'termination', 'a'], ['Data protection', c.dp, c.dp === 'Yes' ? 'dp' : 'law', c.personalData && c.dp === 'No' ? 'n' : 'a']].concat(c.sla ? [['Service levels', esc(c.sla), 'sla', 'a']] : [])]
    ];
    let h = '';
    g.forEach(([t, rows]) => { h += `<div class="eg">${t}</div>`; rows.forEach(([l, v, k, tr]) => { h += `<button class="ef" data-act="hl" data-arg="${k}"><span class="el">${l}</span><span class="evv">${v}<div style="margin-top:4px;display:flex;gap:6px;align-items:center">${tbadge(tr)}${tr === 'r' || tr === 'c' ? `<span class="lnk sm" data-act="verify" data-arg="${c.id}|${k === 'renewal' ? 'notice' : k === 'break' ? 'breakFrom' : k}">${tr === 'c' ? 'Resolve: Arabic prevails' : 'Mark verified'}</span>` : ''}</div></span></button>`; }); });
    const os = M.obligations.filter((o) => o.contract === c.id);
    h += `<div class="eg">Obligations</div>` + (os.length ? os.map((o) => `<button class="ef" data-act="obl" data-arg="${o.id}"><span class="el">${o.dir === 'ours' ? 'Ours' : 'Theirs'} · ${fd(o.due)}</span><span class="ev">${esc(o.title)}</span></button>`).join('') : '<p class="muted sm" style="padding:8px 0">None found.</p>');
    return h;
  };
  const renderViewer = () => {
    const el = $('#viewer');
    if (!S.viewer) { el.classList.remove('on'); el.innerHTML = ''; return; }
    const c = C(S.viewer.c), doc = c.docs.find((d) => d.id === S.viewer.d), cls = clausesFor(c, doc);
    el.classList.add('on');
    el.innerHTML = `<div class="vh"><button class="btn btn-sm btn-flat" data-act="vclose"><i class="fa-solid fa-arrow-left"></i>Back</button><div style="flex:1;min-width:0"><b>${esc(vname(c))} · ${esc(doc.name)}</b><div class="muted sm">${doc.kind} · ${fd(doc.date)} · ${doc.pages} pages · source ${c.source}</div></div>
      <select class="sel" id="vdoc" aria-label="Document in this contract">${c.docs.map((d) => `<option value="${d.id}" ${d.id === doc.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select><button class="btn btn-sm btn-poutline" data-act="brief" data-arg="${c.id}"><i class="fa-solid fa-wand-magic-sparkles"></i>Renewal brief</button></div>
      <div class="vb"><div class="vdoc"><div class="page"><h2>${esc(doc.name)}</h2><div class="pm">${esc(M.org)} and ${esc(vname(c))} · ${fd(doc.date)}</div>${cls.map((k) => `<div class="cl ${S.hl === k.key ? 'hl' : ''}" id="cl-${k.key}"><b>${k.num} ${k.title}.</b> ${esc(k.text)}${k.ar ? `<span class="ar" lang="ar">${k.ar}</span>` : ''}</div>`).join('')}</div></div>
      <div class="vside"><div class="tabs"><button class="tab ${S.vtab === 'extracted' ? 'on' : ''}" data-act="vtab" data-arg="extracted">Extracted</button><button class="tab ${S.vtab === 'ask' ? 'on' : ''}" data-act="vtab" data-arg="ask">Ask this contract</button></div>
      ${S.vtab === 'extracted' ? `<div class="vpane">${extracted(c)}</div>` : `<div class="vpane" id="vab" style="display:flex;flex-direction:column;gap:14px">${S.vmsgs.length ? S.vmsgs.map((m) => (m.u ? `<div class="msg-u">${esc(m.u)}</div>` : m.wait ? '<div class="msg-a"><div class="typing"><span></span><span></span><span></span></div></div>' : `<div class="msg-a">${m.a}</div>`)).join('') : `<p class="muted">Ask anything about this contract and its ${c.docs.length} documents.</p><div class="sugs">${['Can we end it early?', 'What is the liability cap?', 'What obligations are due?', 'Renewal brief'].map((x) => `<button class="sug" data-act="vask" data-arg="${x}">${x}</button>`).join('')}</div>`}</div><form class="af" id="vForm"><div class="abox"><textarea id="vIn" placeholder="Ask about this contract" aria-label="Ask about this contract"></textarea><button class="btn btn-primary btn-sm" type="submit" aria-label="Send"><i class="fa-solid fa-arrow-up"></i></button></div></form>`}</div></div>`;
    const v = $('#vab'); if (v) v.scrollTop = v.scrollHeight;
  };
  const vask = (q) => { S.vmsgs.push({ u: q }, { wait: true }); renderViewer(); setTimeout(() => { S.vmsgs.pop(); S.vmsgs.push({ a: answer(q, S.viewer.c) }); renderViewer(); }, 600); };

  /* ---------- Drawers & modals ---------- */
  const drawer = (html, wide) => { const d = $('#drawer'); d.innerHTML = html; d.classList.add('on'); d.classList.toggle('wide', !!wide); $('#scrim').classList.add('on'); };
  const modal = (html, wide) => { const m = $('#modal'); m.innerHTML = html; m.classList.add('on'); m.classList.toggle('wide', !!wide); $('#scrim').classList.add('on'); };
  const closeAll = () => { $('#drawer').classList.remove('on'); $('#modal').classList.remove('on'); $('#scrim').classList.remove('on'); $('#menu').classList.remove('on'); };
  const dhead = (t, sub) => `<div class="dh"><div style="min-width:0"><h2>${t}</h2>${sub ? `<div class="muted" style="margin-top:2px">${sub}</div>` : ''}</div><div class="sp"></div><button class="ibtn" data-act="close" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div>`;

  const evDrawer = (arg) => {
    const [cid, oid] = arg.split('|'); const c = C(cid);
    if (oid) return oblDrawer(oid);
    const oo = optOut(c);
    const rules = S.rules.filter((r) => (r.of.startsWith('opt') && oo) || (r.of.startsWith('expiry') && (c.guaranteeExpiry || c.type === 'Insurance policy')));
    drawer(dhead(esc(vname(c)), esc(c.title) + ' · ' + c.type) + `<div class="db"><div style="display:flex;gap:6px;margin-bottom:16px">${statusBadge(c)}${c.source === 'Signit' ? '<span class="badge b-pri">Signed on Signit</span>' : ''}</div>
      <div class="sec"><h3>Dates</h3><dl class="kv"><dt>Start</dt><dd>${fd(c.start)}</dd><dt>End or renewal</dt><dd>${fd(c.end)} ${cite(c, 'term', 1)}</dd>
      ${c.autoRenew ? `<dt>Auto-renewal</dt><dd>${c.renewalTerm} months ${cite(c, 'renewal', 2)}</dd><dt>Notice period</dt><dd>${c.notice} days${conflict(c) ? ` <span class="badge b-err">English says ${c.noticeAlt}</span>` : ''}</dd><dt>Opt-out deadline</dt><dd><b>${fd(oo)}</b> · ${days(oo)} days left<br><span class="muted sm">Calculated: ${fd(c.end)} − ${c.notice} days</span></dd>` : ''}
      ${c.breakFrom ? `<dt>Break option</dt><dd>${fd(c.breakFrom)} to <b>${fd(c.breakTo)}</b> ${cite(c, 'break', 2)}</dd>` : ''}${c.guaranteeExpiry ? `<dt>Guarantee expires</dt><dd><b>${fd(c.guaranteeExpiry)}</b> · ${money(c.guarantee)} ${cite(c, 'guarantee', 3)}</dd>` : ''}</dl></div>
      <div class="sec"><h3>Money</h3><dl class="kv"><dt>Value</dt><dd>${money(c.annual)}${c.oneOff ? ' total' : ' a year'}</dd><dt>Increase on renewal</dt><dd>${c.increase == null ? '—' : c.increase + '%' + (c.increaseCap ? ', capped' : c.increase ? ', no cap' : '')}</dd><dt>Payment</dt><dd>${esc(c.payment)}</dd></dl></div>
      <div class="sec"><h3>People</h3><dl class="kv"><dt>Owner</dt><dd>${esc(c.owner)}, ${esc(c.ownerRole)}</dd><dt>Vendor contact</dt><dd>${esc(V(c.vendor).contacts[0].name)}<br><span class="muted sm">${esc(V(c.vendor).contacts[0].email)}</span></dd></dl></div>
      <div class="sec"><h3>Reminders</h3>${rules.length ? `<ul class="bl">${rules.map((r) => `<li>${r.when} days before the ${r.of} → ${r.who}, by ${r.ch}</li>`).join('')}</ul>` : '<p class="muted">No reminder rule applies.</p>'}<button class="lnk sm" style="margin-top:8px" data-act="rules">Edit reminder rules</button></div></div>
      <div class="df"><button class="btn btn-outline" data-act="doc" data-arg="${masterDoc(c).id}">Open contract</button><button class="btn btn-primary" data-act="brief" data-arg="${c.id}"><i class="fa-solid fa-wand-magic-sparkles"></i>Renewal brief</button></div>`);
  };
  const oblDrawer = (id) => {
    const o = M.obligations.find((x) => x.id === id), c = C(o.contract), st = oStatus(o);
    drawer(dhead(esc(o.title), esc(vname(c)) + ' · ' + esc(c.title)) + `<div class="db"><div style="display:flex;gap:6px;margin-bottom:16px"><span class="badge ${OB[st][1]}">${OB[st][0]}</span><span class="badge b-gray">${o.dir === 'ours' ? 'Ours' : 'Theirs'}</span><span class="badge b-gray">${o.type}</span></div>
      <dl class="kv"><dt>Due</dt><dd>${fd(o.due)}${st !== 'done' ? ` · ${days(o.due) < 0 ? Math.abs(days(o.due)) + ' days overdue' : 'in ' + days(o.due) + ' days'}` : ''}</dd><dt>Repeats</dt><dd>${o.recur}</dd>${o.amount ? `<dt>Amount</dt><dd>${money(o.amount)}</dd>` : ''}<dt>Owner</dt><dd>${esc(o.owner)}</dd><dt>Counterparty</dt><dd>${esc(vname(c))}</dd><dt>If missed</dt><dd>${esc(o.consequence)}</dd><dt>Source</dt><dd><button class="lnk" data-act="doc" data-arg="${masterDoc(c).id}">${o.clause}, ${esc(masterDoc(c).name)}</button></dd></dl>
      <div class="sec" style="margin-top:20px"><h3>Evidence</h3><div class="drop" style="padding:16px"><p class="muted">Attach a receipt, report or email to close this obligation.</p></div></div></div>
      <div class="df"><button class="btn btn-outline" data-act="toast" data-arg="Reminder set for ${esc(o.owner)}">Remind owner</button>${st === 'done' ? '' : `<button class="btn btn-primary" data-act="oblDone" data-arg="${o.id}">Mark done</button>`}</div>`);
  };
  const vendorDrawer = (id) => {
    const r = vendorRows().find((x) => x.v.id === id), v = r.v;
    drawer(dhead(esc(v.name), v.category + ' · CR ' + v.cr + ' · ' + v.city) + `<div class="db"><div class="kpis k3"><div class="kpi bd"><div class="l">Yearly value</div><div class="v" style="font-size:20px">${money(r.val)}</div></div><div class="kpi bd"><div class="l">Share of category</div><div class="v" style="font-size:20px">${r.multi ? r.share + '%' : '—'}</div></div><div class="kpi bd"><div class="l">Contracts</div><div class="v" style="font-size:20px">${r.cs.length}</div></div></div>
      <div class="sec"><h3>Contacts</h3>${v.contacts.map((ct) => `<div style="padding:8px 0;border-bottom:1px solid var(--bd-subtle)"><b>${esc(ct.name)}</b> <span class="muted">· ${esc(ct.role)}</span><div class="muted sm">${esc(ct.email)}${ct.phone ? ' · ' + esc(ct.phone) : ''}</div></div>`).join('')}</div>
      <div class="sec"><h3>Contracts</h3>${r.cs.map((c) => `<div style="padding:10px 0;border-bottom:1px solid var(--bd-subtle);display:flex;gap:10px;align-items:center"><div style="flex:1"><b>${esc(c.title)}</b><div class="muted sm">${c.type} · ${money(c.annual)} · ${keyDate(c).label} ${fd(keyDate(c).date)}</div></div><button class="btn btn-sm btn-outline" data-act="doc" data-arg="${masterDoc(c).id}">Open</button></div>`).join('')}</div></div>
      <div class="df"><button class="btn btn-outline" data-act="vexport1" data-arg="${v.id}"><i class="fa-solid fa-download"></i>Export</button><button class="btn btn-primary" data-act="asstAsk" data-arg="Renewal brief for ${esc(v.name)}">Renewal brief</button></div>`);
  };
  const rulesModal = () => modal(dhead('Reminder rules', 'Applied in bulk to every matching contract') + `<div class="db"><div class="twrap"><table><thead><tr><th>When</th><th>Applies to</th><th>Notify</th><th>Channel</th><th></th></tr></thead><tbody>${S.rules.map((r, i) => `<tr><td>${r.when} days before ${r.of}</td><td>${r.scope}</td><td>${r.who}</td><td>${r.ch}</td><td class="num"><button class="ibtn" data-act="ruleDel" data-arg="${i}" aria-label="Delete rule"><i class="fa-regular fa-trash-can"></i></button></td></tr>`).join('')}</tbody></table></div>
      <h3 style="font-size:14px;margin:18px 0 10px">Add a rule</h3><div style="display:grid;grid-template-columns:90px 1fr 1fr 1fr 110px;gap:8px;align-items:end">
      <div class="fld" style="margin:0"><label for="rDays">Days</label><input class="inp" id="rDays" type="number" value="60" min="1"></div>
      <div class="fld" style="margin:0"><label for="rOf">Before</label><select class="sel" id="rOf"><option>opt-out deadline</option><option>renewal or end date</option><option>expiry (guarantees, insurance)</option><option>obligation due date</option></select></div>
      <div class="fld" style="margin:0"><label for="rScope">Applies to</label><select class="sel" id="rScope"><option>All contracts</option><option>Contracts above SAR 1M</option><option>IT department</option><option>Facilities department</option></select></div>
      <div class="fld" style="margin:0"><label for="rWho">Notify</label><select class="sel" id="rWho"><option>Contract owner</option><option>Contract owner and Procurement</option><option>Legal</option><option>Finance</option></select></div>
      <div class="fld" style="margin:0"><label for="rCh">Channel</label><select class="sel" id="rCh"><option>Email</option><option>Slack</option><option>Teams</option></select></div></div></div>
      <div class="df"><button class="btn btn-outline" data-act="close">Cancel</button><button class="btn btn-primary" data-act="ruleAdd">Add rule</button></div>`, true);
  const uploadModal = (src) => {
    let body;
    if (!src) body = `<div class="drop"><div><i class="fa-solid fa-cloud-arrow-up"></i></div><b>Drop PDF, Word or scanned files here</b><p class="muted" style="margin-top:4px">Arabic and English. Up to 200 files at once.</p></div><div class="srcs"><button class="src" data-act="upsrc" data-arg="Browse"><i class="fa-regular fa-folder-open"></i>Browse files</button><button class="src" data-act="upsrc" data-arg="Google Drive"><i class="fa-brands fa-google-drive"></i>Google Drive</button><button class="src" data-act="upsrc" data-arg="OneDrive"><i class="fa-brands fa-microsoft"></i>OneDrive</button></div><p class="muted sm" style="margin-top:12px">Contracts signed on Signit arrive by themselves.</p>`;
    else body = `<p class="muted" style="margin-bottom:8px">From ${esc(src)} · 3 files</p><div id="uplist"></div>`;
    modal(dhead('Upload contracts', 'Mohla reads each file and groups amendments with their contract') + `<div class="db">${body}</div><div class="df"><button class="btn btn-outline" data-act="close">Close</button>${src ? '<button class="btn btn-primary" id="upGo" data-act="goList" disabled>Go to contracts</button>' : ''}</div>`);
    if (src) {
      const files = ['Gulf Print Co. – Printing services.pdf', 'Hayat Facilities – Amendment 2.pdf', 'Warehouse lease – Dammam (scan).pdf'];
      const res = (i) => S.upload === 'works' || i === 0 ? ['Ready: 18 values found', 'b-pri'] : S.upload === 'review' ? (i === 2 ? ['Needs review: page 3 unreadable', 'b-warn'] : ['Ready: grouped with Hayat contract', 'b-pri']) : (i === 2 ? ['Failed: file is password-protected', 'b-err'] : ['Ready: grouped with Hayat contract', 'b-pri']);
      $('#uplist').innerHTML = files.map((f, i) => `<div class="up"><i class="fa-regular fa-file-pdf muted"></i><span class="nm">${esc(f)}</span><span id="ups${i}"><div class="prog"><div id="upp${i}" style="width:5%"></div></div></span></div>`).join('');
      files.forEach((f, i) => { setTimeout(() => { const p = $('#upp' + i); if (p) p.style.width = '100%'; }, 150 + i * 250); setTimeout(() => { const s = $('#ups' + i); if (s) { const [t, b] = res(i); s.innerHTML = `<span class="badge ${b}">${t}</span>`; } if (i === 2) { const g = $('#upGo'); if (g) g.disabled = false; } }, 900 + i * 400); });
    }
  };
  const agentDrawer = (i) => {
    const a = i == null ? { name: '', trigger: TRIG[0], cond: '', task: '', action: ACT[0] } : S.agents[i];
    const isCustom = i != null && !TRIG.includes(a.trigger);
    drawer(dhead(i == null ? 'New agent' : 'Edit agent', 'Runs on its own and sends the result where you work') + `<div class="db">
      <div class="fld"><label for="aName">Name</label><input class="inp" id="aName" value="${esc(a.name)}" placeholder="For example: Renewal heads-up"></div>
      <div class="fld"><label for="aTrig">Trigger</label><select class="sel" id="aTrig">${TRIG.map((t) => `<option ${(isCustom ? t === TRIG_CUSTOM : a.trigger === t) ? 'selected' : ''}>${t}</option>`).join('')}</select><input class="inp" id="aTrigCustom" style="${isCustom ? '' : 'display:none'}" value="${isCustom ? esc(a.trigger) : ''}" placeholder="For example: a contract above SAR 1M is signed with no liability cap"><span class="help" id="aTrigHelp">${isCustom ? 'Written in your own words. Mohla checks it once a day against every contract it has read.' : (i == null ? '' : 'Current: ' + esc(a.trigger))}</span></div>
      <div class="fld" id="aCondFld" style="${isCustom ? 'display:none' : ''}"><label for="aCond">Only if</label><input class="inp" id="aCond" value="${isCustom ? '' : esc(a.cond)}" placeholder="For example: contract value above SAR 500K, IT department"></div>
      <div class="fld"><label for="aTask">Task</label><textarea class="inp" id="aTask" placeholder="Write what the agent should do, as you would ask a colleague">${esc(a.task)}</textarea></div>
      <div class="fld"><label for="aAct">Send result to</label><select class="sel" id="aAct">${ACT.map((t) => `<option ${a.action.toLowerCase().startsWith(t.split(' ')[0].toLowerCase()) ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="fld"><label for="aTo">Recipient</label><input class="inp" id="aTo" placeholder="#procurement, a person, or an email address"></div>
      <div class="alert a-gray"><i class="fa-solid fa-lock"></i><span>Messages to vendors are always saved as drafts. A person reviews and sends them.</span></div><div id="aPrev"></div></div>
      <div class="df"><button class="btn btn-outline" data-act="agentTest" data-arg="${i == null ? -1 : i}">Test run</button><button class="btn btn-primary" data-act="agentSave" data-arg="${i == null ? -1 : i}">Save agent</button></div>`);
  };
  const agentPreview = (i) => {
    const a = i >= 0 ? S.agents[i] : { name: ($('#aName') && $('#aName').value) || 'New agent', action: ($('#aAct') && $('#aAct').value) || 'Slack message' };
    const out = `<div class="card" style="border:1px solid var(--bd);margin:0"><div class="muted sm" style="margin-bottom:6px"><i class="fa-brands fa-slack"></i> Preview of the message · ${esc(a.action)}</div><b>${esc(a.name)}</b><p style="margin-top:6px">Hayat Facilities Services renews on 31 Mar 2027 unless notice is sent by <b>31 Dec 2026</b> (11 days). It renews at +7% with no cap; 2 of 2 other facilities contracts cap increases at 5%. Owner: Saad Al-Otaibi.</p><div style="display:flex;gap:8px;margin-top:10px"><span class="badge b-gray">Renew</span><span class="badge b-gray">Renegotiate</span><span class="badge b-gray">Exit</span><span class="lnk sm">Open in Mohla</span></div></div>`;
    if ($('#aPrev') && $('#drawer').classList.contains('on')) $('#aPrev').innerHTML = '<div class="sec" style="margin-top:6px"><h3>Test run result</h3>' + out + '</div>';
    else drawer(dhead('Test run: ' + esc(a.name), 'Nothing was sent') + `<div class="db">${out}</div><div class="df"><button class="btn btn-primary" data-act="close">Done</button></div>`);
  };

  /* ---------- Toast, menu, CSV ---------- */
  let tt;
  const toast = (t) => { const el = $('#toast'); el.querySelector('span').textContent = t; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), 2600); };
  const csv = (name, rows) => { const s = rows.map((r) => r.map((x) => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([s], { type: 'text/csv' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  const rowMenu = (btn, cid) => {
    const m = $('#menu'), r = btn.getBoundingClientRect(), f = $('#frame').getBoundingClientRect(), c = C(cid);
    m.innerHTML = `<button data-act="doc" data-arg="${masterDoc(c).id}"><i class="fa-regular fa-file-lines"></i>Open contract</button><button data-act="asstCtxSet" data-arg="${cid}"><i class="fa-solid fa-wand-magic-sparkles"></i>Ask about this contract</button><button data-act="evd" data-arg="${cid}"><i class="fa-regular fa-bell"></i>Dates and reminders</button><button data-act="vendor" data-arg="${c.vendor}"><i class="fa-regular fa-building"></i>Vendor details</button>`;
    m.style.top = (r.bottom - f.top + 4) + 'px'; m.style.left = Math.max(8, r.right - f.left - 220) + 'px'; m.classList.add('on');
  };

  /* ---------- Prototype controls ---------- */
  const renderPc = () => {
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${S[key] === v ? 'on' : ''}" data-act="pcSet" data-arg="${key}|${v}">${l}</button>`).join('')}</div>`;
    $('#pc').innerHTML = `<div class="pc-h"><b>Prototype controls</b><button data-act="pcHide">Hide</button></div><p class="pc-help">Outside the product. Changes the person, the data and edge cases.</p>
      <div class="pc-s"><div class="pc-l">View as</div>${seg('role', [['legal', 'Legal<br>(Reem)'], ['procurement', 'Procurement<br>(Fahad)'], ['executive', 'CFO<br>(Khalid)']])}</div>
      <div class="pc-s"><div class="pc-l">Data</div>${seg('data', [['sample', 'Sample portfolio'], ['empty', 'First day (empty)']])}</div>
      <div class="pc-s"><div class="pc-l">Upload result</div>${seg('upload', [['works', 'All read'], ['review', 'Needs review'], ['fails', 'One fails']])}</div>
      <div class="pc-s"><div class="pc-l">AI answers</div>${seg('ai', [['cites', 'Found, with citations'], ['notfound', 'Not in contracts']])}</div>
      <div class="pc-s"><div class="pc-l">Jump to</div><div class="pc-chips">${[['home', 'Home search'], ['search', 'Search results'], ['brief', 'Renewal brief'], ['viewer', 'Document viewer'], ['conflict', 'Language conflict'], ['upload', 'Upload'], ['compare', 'Compare result'], ['timeline', 'Renewals timeline'], ['rules', 'Reminder rules'], ['obligation', 'Obligation details'], ['vendor', 'Vendor details'], ['report', 'AI report'], ['agent', 'Agent builder']].map(([k, l]) => `<button class="pc-chip" data-act="jump" data-arg="${k}">${l}</button>`).join('')}</div></div>
      <button class="pc-reset" data-act="reset"><i class="fa-solid fa-rotate-left"></i>Reset prototype</button>`;
  };
  const jump = (k) => {
    closeAll(); S.viewer = null; renderViewer(); if (S.data === 'empty') S.data = 'sample';
    const go = (p) => { S.page = p; render(); };
    if (k === 'home') { S.homeMode = 'search'; go('home'); }
    else if (k === 'search') { S.homeMode = 'search'; runSearch('Where can we exit early without a penalty?'); go('search'); }
    else if (k === 'brief') { go('repository'); ask('Renewal brief for Hayat Facilities', 'c-hayat'); }
    else if (k === 'viewer') { go('repository'); openDoc('d-rihla-msa', 'cap'); }
    else if (k === 'conflict') { go('repository'); openDoc('d-hayat-msa', 'renewal'); }
    else if (k === 'upload') { go('repository'); uploadModal(); }
    else if (k === 'compare') { runCompare('Liability caps and termination rights across vendors'); S.homeMode = 'compare'; go('search'); }
    else if (k === 'timeline') { S.renView = 'timeline'; S.year = 2027; go('renewals'); }
    else if (k === 'rules') { go('renewals'); rulesModal(); }
    else if (k === 'obligation') { go('obligations'); oblDrawer('o3'); }
    else if (k === 'vendor') { go('vendors'); vendorDrawer('rihla'); }
    else if (k === 'report') { S.rep = 'r1'; go('reports'); }
    else if (k === 'agent') { go('agents'); agentDrawer(null); }
  };

  /* ---------- Render ---------- */
  const PAGES = { home: pHome, search: pSearch, saved: pSaved, repository: pRepository, renewals: pRenewals, obligations: pObligations, vendors: pVendors, reports: pReports, agents: pAgents, kb: pKb, integrations: pIntegrations };
  const render = () => { renderNav(); $('#content').innerHTML = PAGES[S.page](); renderAsst(); renderPc(); };

  /* ---------- Events ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) { if (!e.target.closest('#menu')) $('#menu').classList.remove('on'); return; }
    const a = t.dataset.act, g = t.dataset.arg;
    if (a !== 'rowmenu') $('#menu').classList.remove('on');
    if (t.closest('.drawer, .modal, .menu') && !['close', 'ruleDel', 'ruleAdd', 'agentTest', 'agentSave', 'upsrc', 'goList', 'oblDone', 'toast', 'vexport1'].includes(a)) closeAll();
    switch (a) {
      case 'nav': S.page = g; S.viewer = null; renderViewer(); closeAll(); render(); break;
      case 'navToggle': S.navOpen = !S.navOpen; renderNav(); break;
      case 'asst': S.asst = !S.asst; renderNav(); renderAsst(); break;
      case 'asstAsk': e.stopPropagation(); ask(g, (g.startsWith('Renewal brief for') && (M.contracts.find((c) => g.includes(vname(c))) || {}).id) || S.asstCtx); break;
      case 'homeAsk': e.stopPropagation(); homeGo(g); break;
      case 'homeMode': { S.homeMode = g; render(); const n = $('#homeQ'); if (n) n.focus(); } break;
      case 'srch': e.stopPropagation(); runSearch(g); S.page = 'search'; render(); break;
      case 'cmpGo': runCompare(g); S.homeMode = 'compare'; S.page = 'search'; render(); break;
      case 'saveSrch': { const isC = S.homeMode === 'compare'; const q = isC ? S.cmpQ : S.srchQ; if (!q || (isC ? !S.cmpCols : !S.srchRes)) break; const kind = isC ? 'compare' : 'search'; if (!S.saved.some((s) => s.q.toLowerCase() === q.toLowerCase() && (s.kind || 'search') === kind)) S.saved.unshift({ id: 's' + Date.now(), kind, q, cons: isC ? S.cmpCols.map((k) => COLS[k].l).join(' · ') : S.srchRes.cons.join(' · '), hits: isC ? S.cmpRows.length : S.srchRes.total, saved: M.today, last: 'Just now' }); render(); toast((isC ? 'Comparison' : 'Search') + ' saved. Find it under Saved searches'); } break;
      case 'savedRun': { const s = S.saved.find((x) => x.id === g); if (!s) break; if ((s.kind || 'search') === 'compare') { runCompare(s.q); S.homeMode = 'compare'; s.hits = S.cmpRows.length; s.cons = S.cmpCols.map((k) => COLS[k].l).join(' · '); } else { runSearch(s.q); S.homeMode = 'search'; s.hits = S.srchRes.total; s.cons = S.srchRes.cons.join(' · '); } s.last = 'Just now'; S.page = 'search'; render(); } break;
      case 'savedDel': S.saved = S.saved.filter((x) => x.id !== g); render(); toast('Saved search removed'); break;
      case 'asstClear': S.msgs = []; renderAsst(); break;
      case 'asstCtx': S.asstCtx = null; S.msgs = []; renderAsst(); break;
      case 'asstCtxSet': S.asstCtx = g; S.msgs = []; S.asst = true; renderNav(); renderAsst(); break;
      case 'brief': e.stopPropagation(); { const c = C(g); S.viewer = null; renderViewer(); ask('Renewal brief for ' + vname(c), c.id); } break;
      case 'expand': S.expanded[g] = !S.expanded[g]; render(); break;
      case 'rowmenu': e.stopPropagation(); rowMenu(t, g); break;
      case 'doc': e.stopPropagation(); { const [d, k] = g.split('|'); closeAll(); openDoc(d, k); } break;
      case 'vclose': S.viewer = null; renderViewer(); break;
      case 'vtab': S.vtab = g; renderViewer(); break;
      case 'vask': vask(g); break;
      case 'hl': S.hl = g; renderViewer(); { const n = document.getElementById('cl-' + g); if (n) n.scrollIntoView({ block: 'center', behavior: 'smooth' }); } break;
      case 'verify': e.stopPropagation(); { const [cid, k] = g.split('|'); S.trust[cid + ':' + k] = 'v'; renderViewer(); render(); toast(k === 'notice' ? 'Arabic text set as controlling: 90 days. Deadline confirmed for 31 Dec 2026' : 'Value verified'); } break;
      case 'upload': uploadModal(); break;
      case 'upsrc': uploadModal(g); break;
      case 'goList': closeAll(); S.page = 'repository'; render(); toast('Contracts added to the list'); break;
      case 'renView': S.renView = g; render(); break;
      case 'evd': e.stopPropagation(); evDrawer(g); break;
      case 'rules': rulesModal(); break;
      case 'ruleDel': S.rules.splice(+g, 1); rulesModal(); break;
      case 'ruleAdd': S.rules.push({ when: +$('#rDays').value || 60, of: $('#rOf').value, scope: $('#rScope').value, who: $('#rWho').value, ch: $('#rCh').value }); rulesModal(); toast('Rule applied to every matching contract'); break;
      case 'cmp': runCompare(g); S.homeMode = 'compare'; S.page = 'search'; render(); break;
      case 'cmpExport': csv('mohla-compare.csv', [['Vendor', 'Contract', 'Yearly value'].concat(S.cmpCols.map((k) => COLS[k].l))].concat(S.cmpRows.map(C).map((c) => [vname(c), c.title, c.annual].concat(S.cmpCols.map((k) => COLS[k].v(c).replace(/<[^>]+>/g, '')))))); toast('Comparison exported'); break;
      case 'oblDir': S.oblDir = g; render(); break;
      case 'obl': e.stopPropagation(); oblDrawer(g); break;
      case 'oblDone': S.oblDone[g] = true; closeAll(); render(); toast('Obligation marked done'); break;
      case 'vendor': e.stopPropagation(); vendorDrawer(g); break;
      case 'vexport': csv('mohla-vendors.csv', [['Vendor', 'Category', 'CR', 'City', 'Contracts', 'Yearly value (SAR)', 'Share of category', 'Primary contact', 'Email', 'Phone']].concat(vendorRows().map((r) => [r.v.name, r.v.category, r.v.cr, r.v.city, r.cs.length, r.val, r.multi ? r.share + '%' : '', r.v.contacts[0].name, r.v.contacts[0].email, r.v.contacts[0].phone]))); toast('Vendors exported'); break;
      case 'vexport1': { const r = vendorRows().find((x) => x.v.id === g); csv('mohla-' + g + '.csv', [['Vendor', 'Contract', 'Type', 'Yearly value (SAR)', 'Next date']].concat(r.cs.map((c) => [r.v.name, c.title, c.type, c.annual, fd(keyDate(c).date)]))); toast('Vendor exported'); } break;
      case 'rep': S.rep = g; render(); break;
      case 'repRun': { const r = S.reports.find((x) => x.id === g); S.rep = g; S.repLoading = true; render(); setTimeout(() => { S.repLoading = false; r.last = 'Just now'; render(); }, 900); } break;
      case 'repNew': { const i = $('#repQ'); if (i) i.focus(); } break;
      case 'repPpt': toast('Exporting this dashboard as PowerPoint'); break;
      case 'agentNew': agentDrawer(null); break;
      case 'agentEdit': agentDrawer(+g); break;
      case 'agentToggle': S.agents[+g].on = !S.agents[+g].on; render(); break;
      case 'agentTest': agentPreview(+g); break;
      case 'agentSave': { const i = +g; const ct = $('#aTrigCustom'); const a = { name: $('#aName').value || 'New agent', trigger: $('#aTrig').value === TRIG_CUSTOM ? ((ct && ct.value.trim()) || 'Custom trigger') : $('#aTrig').value, cond: $('#aTrig').value === TRIG_CUSTOM ? 'Included in the trigger' : ($('#aCond').value || 'Any contract'), task: $('#aTask').value || '—', action: $('#aAct').value + ($('#aTo').value ? ': ' + $('#aTo').value : ''), on: true, last: 'Never run' }; if (i >= 0) S.agents[i] = Object.assign(S.agents[i], a); else S.agents.unshift(a); closeAll(); render(); toast('Agent saved and on'); } break;
      case 'kbTab': S.kbTab = g; render(); break;
      case 'kbUpload': toast('Upload a playbook, policy or law text; Mohla uses it as context'); break;
      case 'lawToggle': S.lawsOn[+g] = !S.lawsOn[+g]; render(); break;
      case 'integ': S.integ[+g] = !S.integ[+g]; render(); toast(M.integrations[+g].name + (S.integ[+g] ? ' connected' : ' disconnected')); break;
      case 'toast': toast(g); break;
      case 'close': closeAll(); break;
      case 'pcHide': $('#pc').classList.remove('on'); break;
      case 'pcSet': { const [k, v] = g.split('|'); S[k] = v; if (k === 'role') { S.page = M.users[v].home; S.msgs = []; S.asstCtx = null; } closeAll(); S.viewer = null; renderViewer(); render(); } break;
      case 'jump': jump(g); break;
      case 'reset': S = init(); closeAll(); renderViewer(); render(); break;
    }
  });
  $('#scrim').addEventListener('click', closeAll);
  $('#btnPc').addEventListener('click', () => $('#pc').classList.toggle('on'));
  $('#btnReset').addEventListener('click', () => { S = init(); closeAll(); renderViewer(); render(); });
  document.addEventListener('input', (e) => {
    const id = e.target.id;
    if (id === 'repoQ') { S.q = e.target.value; const pos = e.target.selectionStart; render(); const n = $('#repoQ'); n.focus(); n.setSelectionRange(pos, pos); }
    if (id === 'oblQ') { S.oblQ = e.target.value; const pos = e.target.selectionStart; render(); const n = $('#oblQ'); n.focus(); n.setSelectionRange(pos, pos); }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'aTrig') { const ci = $('#aTrigCustom'), hp = $('#aTrigHelp'), on = t.value === TRIG_CUSTOM; if (ci) { ci.style.display = on ? '' : 'none'; if (on) ci.focus(); } { const cf = $('#aCondFld'); if (cf) cf.style.display = on ? 'none' : ''; } if (hp) hp.textContent = on ? 'Written in your own words. Mohla checks it once a day against every contract it has read.' : ''; }
    if (t.id === 'fType') { S.fType = t.value; render(); }
    if (t.id === 'fDept') { S.fDept = t.value; render(); }
    if (t.id === 'year') { S.year = +t.value; render(); }
    if (t.id === 'oblStatus') { S.oblStatus = t.value; render(); }
    if (t.id === 'vdoc') { S.viewer.d = t.value; S.hl = null; renderViewer(); }
    if (t.dataset.ev) { S.evOn[t.dataset.ev] = t.checked; render(); }
  });
  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.id;
    if (f === 'asstForm') { const v = $('#asstIn').value.trim(); if (v) ask(v); }
    if (f === 'vForm') { const v = $('#vIn').value.trim(); if (v) vask(v); }
    if (f === 'homeForm') { const v = $('#homeQ').value.trim(); if (v) { if (S.homeMode === 'compare') { runCompare(v); S.page = 'search'; render(); } else homeGo(v); } }
    if (f === 'srchForm') { const v = $('#srchQ').value.trim(); if (v) { if (S.homeMode === 'compare') runCompare(v); else runSearch(v); S.page = 'search'; render(); } }
    if (f === 'repForm') { const v = $('#repQ').value.trim(); if (v) genReport(v); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && (e.target.id === 'asstIn' || e.target.id === 'vIn')) { e.preventDefault(); e.target.closest('form').requestSubmit(); }
    if (e.key === 'Escape') { if ($('#drawer').classList.contains('on') || $('#modal').classList.contains('on')) closeAll(); else if (S.viewer) { S.viewer = null; renderViewer(); } }
  });

  S.page = M.users[S.role].home;
  render();
})();

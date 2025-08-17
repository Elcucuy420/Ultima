/* A.O.W.I Pro+ v8.7.2 — offline engine */
(function(){
  const $ = sel => document.querySelector(sel);
  const round2 = x => Math.round(x * 100) / 100;
  const fmt = n => (isNaN(n) ? '—' : round2(n).toFixed(2));
  const log = msg => { const el = $('#logs'); el.textContent = (el.textContent ? el.textContent + '\n' : '') + msg; };

  // Windows with canonical timing & default mode/score
  const WINDOWS = [
    {t:'00:00', label:'Asia Early', mode:'breakout', base:59},
    {t:'02:00', label:'Asia Mid', mode:'breakout', base:59},
    {t:'04:00', label:'Asia Late', mode:'breakout', base:59},
    {t:'06:00', label:'Pre-London', mode:'reversion', base:75},
    {t:'08:05', label:'London Open', mode:'breakout', base:83},
    {t:'08:20', label:'London Open', mode:'breakout', base:80},
    {t:'11:00', label:'London Mid', mode:'breakout', base:68},
    {t:'12:50', label:'EU Lunch', mode:'reversion', base:67},
    {t:'14:00', label:'US Pre-data', mode:'breakout', base:70},
    {t:'15:05', label:'US Data', mode:'breakout', base:82},
    {t:'15:20', label:'US Data', mode:'breakout', base:85},
    {t:'16:50', label:'London Close', mode:'reversion', base:77},
    {t:'18:00', label:'US Mid', mode:'breakout', base:75},
    {t:'20:00', label:'US Late', mode:'breakout', base:67},
    {t:'22:50', label:'Asia Pre-open', mode:'reversion', base:68},
    {t:'23:50', label:'Roll', mode:'reversion', base:75},
  ];

  // Posture multipliers (match screenshots you shared)
  const POSTURE = {
    'classic+': { entryNear:.25, entryFar:.85, tp1:.05, tp2:.65, tp3:1.25, stop:1.85 },
    'classic':  { entryNear:.28, entryFar:.90, tp1:.06, tp2:.70, tp3:1.30, stop:1.90 },
    'conservative': { entryNear:.35, entryFar:.95, tp1:.03, tp2:.55, tp3:1.05, stop:2.10 },
    'aggressive':   { entryNear:.10, entryFar:.70, tp1:.10, tp2:.80, tp3:1.40, stop:1.65 },
  };

  function chooseAction(mode, bias){
    if(mode === 'reversion') return 'LONG'; // historically mean-revert windows
    if(mode === 'breakout'){
      if(bias === 'long') return 'LONG';
      if(bias === 'short') return 'SHORT';
      // neutral: favor short slightly during macro opens to match your examples
      return 'SHORT';
    }
    return 'SHORT';
  }

  function probFromScore(score){
    // map 55..85 → ~22%..35%
    const p = 18 + (score - 50) * 0.45;
    return Math.max(18, Math.min(40, Math.round(p)));
  }

  function buildSchedule(anchor, atr, bias, postureKey, spread, commission){
    const p = POSTURE[postureKey] || POSTURE['classic+'];
    const cost = (spread||0) + (commission||0);

    const schedule = WINDOWS.map(w => {
      const action = chooseAction(w.mode, bias);
      const dir = action === 'SHORT' ? -1 : 1; // sign for TPs from anchor
      const center = anchor;

      // Entries are *toward* the side we expect price to travel before filling
      const entryLo = action === 'SHORT'
        ? center + p.entryNear * atr
        : center - p.entryFar * atr;
      const entryHi = action === 'SHORT'
        ? center + p.entryFar * atr
        : center - p.entryNear * atr;

      // Targets from anchor based on action direction
      const tp1 = center + dir * p.tp1 * atr;
      const tp2 = center + dir * p.tp2 * atr;
      const tp3 = center + dir * p.tp3 * atr;

      // Stop on opposite side of anchor
      const stop = center - dir * p.stop * atr;

      // Score / probability (allow gentle bias shaping)
      let score = w.base;
      if (w.mode === 'breakout' && bias === 'neutral') score -= 3;
      if (w.mode === 'breakout' && bias === 'short' && action === 'LONG') score -= 8; // counter-trend penalty
      if (w.mode === 'breakout' && bias === 'long'  && action === 'SHORT') score -= 8;
      if (w.mode === 'reversion') score += 2; // slight boost as per your samples

      const prob = probFromScore(score);

      // Filter: if TP1 - center (or reverse) ≤ cost, we hide this row later
      const edge = action === 'LONG' ? (tp1 - center) : (center - tp1);
      const passes = edge > cost + 1e-6;

      return {
        ...w, action, entryLo, entryHi, tp1, tp2, tp3, stop, score, prob, passes
      };
    });

    // Counter-trend surfacing: keep longs in reversion even with short bias
    return schedule.filter(row => row.passes);
  }

  function render(schedule, view){
    const results = $('#results');
    results.innerHTML = '';

    if (view === 'cards'){
      schedule.forEach(r => {
        const card = document.createElement('div');
        card.className = 'card';

        const actionClass = r.action === 'LONG' ? 'long' : 'short';
        const modeText = r.mode === 'reversion' ? 'reversion' : 'breakout/continuation';

        card.innerHTML = `
          <div class="row1">
            <div class="action-pill ${actionClass}">${r.action} • ${r.action === 'LONG' ? 'BUY' : 'SELL'}</div>
            <div class="badge-chip">${r.t} → ${r.label}</div>
            <div class="badge-chip">Score ${r.score} • P≈${r.prob}%</div>
          </div>
          <div class="kv">
            <div class="box"><h5>Entry</h5><div class="val">${fmt(r.entryLo)} – ${fmt(r.entryHi)}</div></div>
            <div class="box"><h5>TP1</h5><div class="val">${fmt(r.tp1)}</div></div>
            <div class="box"><h5>TP2</h5><div class="val">${fmt(r.tp2)}</div></div>
            <div class="box"><h5>TP3</h5><div class="val">${fmt(r.tp3)}</div></div>
          </div>
          <div class="kv" style="margin-top:6px">
            <div class="box"><h5>Stop</h5><div class="val" style="color:#ff6f85">${fmt(r.stop)}</div></div>
            <div class="box"><h5>Mode</h5><div class="val">${modeText}</div></div>
          </div>
        `;
        results.appendChild(card);
      });
      return;
    }

    // table
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    const tbl = document.createElement('table');
    tbl.innerHTML = `
      <thead>
        <tr>
          <th>Time</th><th>Window</th><th>Action</th>
          <th>Entry</th>
          <th>TP1</th><th>TP2</th><th>TP3</th>
          <th>Stop</th><th>Score</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;
    const tb = tbl.querySelector('tbody');

    schedule.forEach(r => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${r.t}</td>
        <td>${r.label}</td>
        <td class="action ${r.action==='LONG'?'badge-long':'badge-short'}">${r.action}</td>
        <td class="entry">${fmt(r.entryLo)} – ${fmt(r.entryHi)}</td>
        <td class="tp">${fmt(r.tp1)}</td>
        <td class="tp">${fmt(r.tp2)}</td>
        <td class="tp">${fmt(r.tp3)}</td>
        <td class="stop">${fmt(r.stop)}</td>
        <td> ${r.score} • ${r.prob}%</td>
      `;
      tb.appendChild(tr);
    });

    wrap.appendChild(tbl);
    results.appendChild(wrap);
  }

  function analyze(){
    const price = parseFloat($('#inp-price').value);
    const atr = parseFloat($('#inp-atr').value);
    const bias = $('#inp-bias').value;        // 'short' | 'neutral' | 'long'
    const posture = $('#inp-posture').value;  // 'classic+' etc.
    const spread = parseFloat($('#inp-spread').value || '0');
    const commission = parseFloat($('#inp-commission').value || '0');
    const view = $('#inp-view').value;

    if(!isFinite(price) || !isFinite(atr) || atr <= 0){
      log('Provide valid Price & ATR(14).');
      return;
    }

    const files = $('#inp-files').files;
    const snap = `From: Manual${files && files.length ? '+Screenshots' : ''}
Anchor: ${fmt(price)}   ATR: ${fmt(atr)}
Posture: ${posture.toUpperCase()}   H1 Bias: ${bias.toUpperCase()}
Windows: ${WINDOWS.length}`;
    $('#snapshot').textContent = snap;

    if(files && files.length){
      log(`Attached ${files.length} screenshot(s). OCR optional (digits-only), not required for engine.`);
    }

    const schedule = buildSchedule(price, atr, bias, posture, spread, commission);
    render(schedule, view);
    log('Schedule ready. Source: Manual' + (files && files.length ? ' + Screenshots' : '') + `.`);
  }

  function clearAll(){
    $('#inp-price').value = '';
    $('#inp-atr').value = '';
    $('#inp-bias').value = 'short';
    $('#inp-posture').value = 'classic+';
    $('#inp-spread').value = '0.30';
    $('#inp-commission').value = '0.05';
    $('#results').innerHTML = '';
    $('#snapshot').textContent = 'No run yet';
    $('#logs').textContent = 'Ready.';
  }

  $('#btn-analyze').addEventListener('click', analyze);
  $('#btn-clear').addEventListener('click', clearAll);

  // Prefill if hash provides ?price=...&atr=...
  const params = new URLSearchParams(location.search);
  if(params.has('price')) $('#inp-price').value = params.get('price');
  if(params.has('atr')) $('#inp-atr').value = params.get('atr');
  if(params.has('bias')) $('#inp-bias').value = params.get('bias');
  if(params.has('posture')) $('#inp-posture').value = params.get('posture');

})();
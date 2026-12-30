/**
 * forms/controlTiempos.js  (v112)
 * -------------------------------------------------------------------------
 * Resultados → pestaña "Control de tiempos" y Operaciones → "Estudios de tiempo"
 * (abrir(): ventana propia para Operaciones y Maestro, empieza por Tiempo en planta).
 * Solo servicios con el seguimiento COMPLETO (_seguimientoCompleto).
 * Tiempos (horas):
 *  - Planta: llegada planta → salida planta.
 *  - Ida con TM: salida depósito (SALIDA VACIO) → llegada planta; sin TM = − T MUERTOS 1.
 *  - Retorno con TM: salida planta → llegada cola puerto; sin TM = − T MUERTOS 2.
 *  - Tiempos muertos ida / retorno: T MUERTOS 1 / 2 del seguimiento.
 *  - Gasificado: inicio → fin gasificado (aparte, no se suma a nada).
 *  - Viaje completo: inicio de ruta → fin de ruta.
 * Tiempos negativos o > 200 h no entran al promedio ("fechas a revisar").
 * Datos: listarConSeguimiento (backend v112 agrega _inicioRuta, _finRuta, _tm1, _tm2).
 * -------------------------------------------------------------------------
 */
const FormControlTiempos = {
  _datos: null,
  IND: [
    { k: 'planta', t: 'Tiempo en planta', d: 'llegada → salida de planta' },
    { k: 'idaCon', t: 'Ida (con t. muertos)', d: 'salida depósito → llegada planta' },
    { k: 'idaSin', t: 'Ida (sin t. muertos)', d: 'ida − tiempos muertos de ida' },
    { k: 'tm1', t: 'T. muertos de ida', d: 'registrados en el seguimiento' },
    { k: 'retCon', t: 'Retorno (con t. muertos)', d: 'salida planta → llegada cola puerto' },
    { k: 'retSin', t: 'Retorno (sin t. muertos)', d: 'retorno − tiempos muertos de retorno' },
    { k: 'tm2', t: 'T. muertos de retorno', d: 'registrados en el seguimiento' },
    { k: 'gas', t: 'Gasificado', d: 'inicio → fin del gasificado' },
    { k: 'total', t: 'Viaje completo', d: 'inicio de ruta → fin de ruta' }
  ],

  _f: function (v) { if (!v) return null; const d = v instanceof Date ? v : new Date(v); return isNaN(d.getTime()) ? null : d; },
  _h: function (a, b) { a = this._f(a); b = this._f(b); return (a && b) ? (b - a) / 3600000 : null; },
  _n: function (v) { const s = String(v == null ? '' : v).replace(',', '.').trim(); if (s === '' || s === '-') return null; const n = Number(s); return isNaN(n) ? null : n; },
  _ok: function (h) { return h !== null && h >= 0 && h <= 200; },
  _txt: function (h) {
    if (h === null || h === undefined || isNaN(h)) return '—';
    const hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    return '<span title="' + hh + ' h ' + String(mm).padStart(2, '0') + ' min">' + h.toFixed(1) + ' h</span>';
  },

  /** Calcula los tiempos de un viaje. Devuelve {valores:{k:h}, revisar:[k...]} */
  _calc: function (x) {
    const self = this, v = {}, rev = [];
    const put = function (k, h) { if (h === null) return; if (self._ok(h)) v[k] = h; else rev.push(k); };
    const tm1 = this._n(x._tm1), tm2 = this._n(x._tm2);
    put('planta', this._h(x._llegadaPlanta, x._salidaPlanta));
    const ida = this._h(x._salidaVacio, x._llegadaPlanta);
    put('idaCon', ida);
    if (ida !== null) put('idaSin', ida - (tm1 || 0));
    if (tm1 !== null) put('tm1', tm1);
    const ret = this._h(x._salidaPlanta, x._llegadaPuerto);
    put('retCon', ret);
    if (ret !== null) put('retSin', ret - (tm2 || 0));
    if (tm2 !== null) put('tm2', tm2);
    put('gas', this._h(x._gasIni, x._gasFin));
    put('total', this._h(x._inicioRuta, x._finRuta));
    return { valores: v, revisar: rev };
  },

  /** Ventana "Estudios de tiempo" (Operaciones y Maestro). */
  abrir: function () {
    const self = this;
    abrirPanel('Estudios de tiempo', '<div id="etCont"></div>', function (raiz) {
      self.mostrar(raiz.querySelector('#etCont'), { indicador: 'planta', orden: -1 });
    }, { ancho: true });
  },

  /** op.indicador: indicador inicial; op.orden: 1 menor a mayor, -1 mayor a menor. */
  mostrar: async function (cont, op) {
    const self = this;
    op = op || {};
    const indIni = op.indicador || 'total';
    self._datos = null;
    self._cont = cont;
    cont.innerHTML = `
      <style>
        .ct-barra { display:grid; grid-template-columns: repeat(7, minmax(0,1fr)); gap:10px; align-items:end; margin-bottom:10px; }
        .ct-barra .campo { margin:0; }
        .ct-kpis { display:grid; grid-template-columns: repeat(5, minmax(0,1fr)); gap:10px; margin-bottom:12px; }
        .ct-kpi { border-radius:10px; padding:8px 11px; background:#f1f5f9; border-left:5px solid #1c3a5e; }
        .ct-kpi.gas { border-left-color:#7c3aed; background:#f5f3ff; } .ct-kpi.tot { border-left-color:#16a34a; background:#f0fdf4; } .ct-kpi.tm { border-left-color:#d97706; background:#fffbeb; }
        .ct-kpi span { display:block; font-size:.66rem; text-transform:uppercase; color:#64748b; font-weight:700; letter-spacing:.3px; }
        .ct-kpi b { font-size:1.2rem; color:#1c3a5e; } .ct-kpi b span { display:inline; font-size:inherit; color:inherit; text-transform:none; letter-spacing:0; } .ct-kpi small { display:block; font-size:.68rem; color:#64748b; }
        .ct-card { background:#fff; border:1px solid #dbe2ea; border-radius:10px; padding:10px 12px; margin-bottom:12px; }
        .ct-card h3 { margin:0 0 8px; font-size:.86rem; color:#1c3a5e; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; }
        .ct-t { width:100%; table-layout:fixed; border-collapse:collapse; font-size:.76rem; }
        .ct-t th, .ct-t td { padding:5px 5px; border-bottom:1px solid #eef2f7; text-align:right; overflow-wrap:anywhere; }
        .ct-t th:first-child, .ct-t td:first-child { text-align:left; width:22%; }
        .ct-t th { color:#1c3a5e; font-size:.69rem; background:#f8fafc; }
        .ct-t tr.tot td { font-weight:700; background:#eef4fb; }
        .ct-t td small { color:#94a3b8; }
        .ct-seg { display:inline-flex; border:1px solid #cbd5e1; border-radius:9px; overflow:hidden; }
        .ct-seg button { border:0; background:#fff; padding:5px 11px; font-size:.78rem; cursor:pointer; color:#334155; }
        .ct-seg button.act { background:#1c3a5e; color:#fff; }
        @media (max-width: 1100px) { .ct-barra, .ct-kpis { grid-template-columns: repeat(2, minmax(0,1fr)); } }
      </style>
      <div class="ct-barra">
        <div class="campo"><label>Impo / Expo</label><div id="ctTipo"></div></div>
        <div class="campo"><label>Conductor</label><div id="ctCond"></div></div>
        <div class="campo"><label>Cliente</label><div id="ctCli"></div></div>
        <div class="campo"><label>Planta</label><div id="ctPlanta"></div></div>
        <div class="campo"><label>Destino</label><div id="ctDest"></div></div>
        <div class="campo"><label>Desde (fecha del servicio)</label><input type="date" id="ctDesde"></div>
        <div class="campo"><label>Hasta</label><input type="date" id="ctHasta"></div>
      </div>
      <div id="ctAviso" style="font-size:.8rem;color:#64748b;margin:-2px 0 10px">Cargando…</div>
      <div class="ct-kpis" id="ctKpis"></div>
      <div class="ct-card">
        <h3><span>Promedios por grupo (horas) <small style="font-weight:400;color:#64748b">· clic en un encabezado para ordenar (▲ menor a mayor)</small></span>
          <span class="ct-seg" id="ctPor"><button data-p="PLANTA" class="act">Por planta</button><button data-p="DESTINO">Por destino</button><button data-p="CONDUCTOR">Por conductor</button><button data-p="CLIENTE">Por cliente</button><button data-p="TIPO">Por Impo/Expo</button><button data-p="VIAJE">Viaje por viaje</button></span></h3>
        <div id="ctTabla"></div>
      </div>
      <div class="ct-card">
        <h3><span>Gráficos y análisis comparativo</span>
          <span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label style="font-size:.78rem;font-weight:600;color:#475569">Indicador</label><select id="ctInd" style="width:auto"></select>
          <button type="button" class="boton-secundario" id="ctExportar" style="padding:5px 12px">⬇ Exportar Excel</button></span></h3>
        <div id="ctAnal" style="font-size:.82rem;color:#334155;margin-bottom:10px"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div><b style="font-size:.78rem;color:#1c3a5e" id="ctG1Tit">Promedio por grupo</b><div style="position:relative;height:320px"><canvas id="ctG1"></canvas></div></div>
          <div><b style="font-size:.78rem;color:#1c3a5e">¿En qué se va el tiempo del viaje? (promedio por grupo)</b><div style="position:relative;height:320px"><canvas id="ctG2"></canvas></div></div>
          <div style="grid-column:1/-1"><b style="font-size:.78rem;color:#1c3a5e">Evolución mensual (promedios)</b><div style="position:relative;height:260px"><canvas id="ctG3"></canvas></div></div>
        </div>
      </div>
      <div class="ct-card" id="ctRevCard"><h3><span>Viajes con fechas a revisar (no entran al promedio)</span></h3><div id="ctRev"></div></div>`;
    const $ = id => cont.querySelector('#' + id);
    const repintar = () => self._pintar();
    self._ms = {
      tipo: crearMultiSelect($('ctTipo'), { textoTodos: 'Todos', onChange: repintar }),
      cond: crearMultiSelect($('ctCond'), { textoTodos: 'Todos', onChange: repintar }),
      cli: crearMultiSelect($('ctCli'), { textoTodos: 'Todos', onChange: repintar }),
      planta: crearMultiSelect($('ctPlanta'), { textoTodos: 'Todas', onChange: repintar }),
      dest: crearMultiSelect($('ctDest'), { textoTodos: 'Todos', onChange: repintar })
    };
    ['ctDesde', 'ctHasta'].forEach(id => $(id).addEventListener('change', repintar));
    self._por = 'PLANTA';
    self._sortK = indIni; self._sortDir = op.orden || 1;
    $('ctInd').innerHTML = self.IND.map(i => '<option value="' + i.k + '"' + (i.k === indIni ? ' selected' : '') + '>' + i.t + '</option>').join('');
    $('ctInd').addEventListener('change', () => self._graficos());
    $('ctExportar').addEventListener('click', () => self._exportar());
    $('ctTabla').addEventListener('click', function (ev) {
      const th = ev.target.closest('th[data-sort]'); if (!th) return;
      const k = th.dataset.sort;
      if (self._sortK === k) self._sortDir = -self._sortDir; else { self._sortK = k; self._sortDir = 1; }
      self._pintar();
    });
    $('ctPor').addEventListener('click', function (ev) {
      const b = ev.target.closest('button[data-p]'); if (!b) return;
      self._por = b.dataset.p;
      $('ctPor').querySelectorAll('button').forEach(x => x.classList.toggle('act', x === b));
      self._pintar();
    });
    let r = null;
    try { r = await llamarBackend('listarConSeguimiento', { origen: 'controlTiempos' }); } catch (e) { r = null; }
    if (self._cont !== cont || !document.contains(cont)) return; // se cerró la ventana mientras cargaba
    const lista = r ? Object.values(r).filter(x => x && typeof x === 'object' && x['CODIGO SERVICIO']) : [];
    if (!lista.length) { $('ctAviso').innerHTML = '<span style="color:#b91c1c">No se pudo cargar la información del seguimiento.</span>'; return; }
    const U = s => String(s || '').trim().toUpperCase();
    self._datos = lista.filter(x => x._seguimientoCompleto === true).map(function (x) {
      const c = self._calc(x);
      return { x: x, v: c.valores, rev: c.revisar, tipo: U(x['TIPO DE CARGA']) || 'SIN TIPO', cond: U(x['CONDUCTOR']) || 'SIN CONDUCTOR', cli: U(x['CLIENTE PARA FACTURACIÓN']) || 'SIN CLIENTE',
        planta: U(x['PACKING']) || 'SIN PLANTA', dest: U(x['DESTINO 1']) || 'SIN DESTINO', fecha: self._f(x['FECHA DE PROGRAMACION']) };
    });
    self._totalServicios = lista.length;
    const opc = k => Array.from(new Set(self._datos.map(d => d[k]))).sort();
    self._ms.tipo.setOpciones(opc('tipo'));
    self._ms.cond.setOpciones(opc('cond'));
    self._ms.cli.setOpciones(opc('cli'));
    self._ms.planta.setOpciones(opc('planta'));
    self._ms.dest.setOpciones(opc('dest'));
    self._pintar();
  },

  _vis: function () {
    const self = this, $ = id => self._cont.querySelector('#' + id);
    const de = $('ctDesde').value, ha = $('ctHasta').value;
    const dDe = de ? new Date(de + 'T00:00:00') : null, dHa = ha ? new Date(ha + 'T23:59:59') : null;
    return (self._datos || []).filter(d => self._ms.tipo.cumple(d.tipo) && self._ms.cond.cumple(d.cond) && self._ms.cli.cumple(d.cli) && self._ms.planta.cumple(d.planta) && self._ms.dest.cumple(d.dest) &&
      (!dDe || (d.fecha && d.fecha >= dDe)) && (!dHa || (d.fecha && d.fecha <= dHa)));
  },

  _est: function (arr, k) {
    const xs = arr.map(d => d.v[k]).filter(h => h !== undefined);
    if (!xs.length) return null;
    const s = xs.reduce((a, b) => a + b, 0);
    return { n: xs.length, prom: s / xs.length, min: Math.min.apply(null, xs), max: Math.max.apply(null, xs) };
  },

  _pintar: function () {
    const self = this, $ = id => self._cont.querySelector('#' + id);
    if (!self._datos) return;
    if (typeof _refrescarSnapshotFormulario === 'function') setTimeout(_refrescarSnapshotFormulario, 0);
    const vis = self._vis();
    $('ctAviso').innerHTML = '<b>' + vis.length + '</b> viajes con seguimiento completo en el filtro (de ' + self._datos.length + ' completos y ' + self._totalServicios + ' servicios). Pasa el mouse sobre una hora para verla en h:min.';
    // KPIs
    $('ctKpis').innerHTML = self.IND.map(function (i) {
      const e = self._est(vis, i.k);
      const cls = i.k === 'gas' ? ' gas' : i.k === 'total' ? ' tot' : (i.k === 'tm1' || i.k === 'tm2') ? ' tm' : '';
      return '<div class="ct-kpi' + cls + '" title="' + esc(i.d) + '"><span>' + i.t + '</span><b>' + (e ? self._txt(e.prom) : '—') + '</b>' +
        '<small>' + (e ? e.n + ' viajes · mín ' + e.min.toFixed(1) + ' · máx ' + e.max.toFixed(1) : 'sin datos') + '</small><small>' + esc(i.d) + '</small></div>';
    }).join('');
    // Tabla por grupo o viaje por viaje
    const fl = k => self._sortK === k ? (self._sortDir > 0 ? ' ▲' : ' ▼') : '';
    const thS = 'cursor:pointer;user-select:none';
    const cab = '<tr><th data-sort="nombre" style="' + thS + '">' + ({ PLANTA: 'Planta', DESTINO: 'Destino', CONDUCTOR: 'Conductor', CLIENTE: 'Cliente', TIPO: 'Impo / Expo', VIAJE: 'Viaje' })[self._por] + fl('nombre') + '</th><th data-sort="n" style="' + thS + '">Viajes' + fl('n') + '</th>' +
      self.IND.map(i => '<th data-sort="' + i.k + '" style="' + thS + '" title="' + esc(i.d) + ' · clic para ordenar">' + i.t.replace(' (con t. muertos)', ' c/TM').replace(' (sin t. muertos)', ' s/TM').replace('Tiempo en planta', 'Planta') + fl(i.k) + '</th>').join('') + '</tr>';
    const ordenar = function (arr, val, nom) {
      const k = self._sortK, dir = self._sortDir;
      return arr.sort(function (a, b) {
        if (k === 'nombre') return dir * String(nom(a)).localeCompare(String(nom(b)), 'es', { numeric: true });
        const va = val(a, k), vb = val(b, k);
        if (va === null && vb === null) return 0; if (va === null) return 1; if (vb === null) return -1;
        return dir * (va - vb);
      });
    };
    let filas = '';
    if (self._por === 'VIAJE') {
      const ord = ordenar(vis.slice(), (d, k) => k === 'n' ? 1 : (d.v[k] !== undefined ? d.v[k] : null), d => d.x['CODIGO SERVICIO']);
      filas = ord.map(d => '<tr><td><b>' + esc(d.x['CODIGO SERVICIO']) + '</b><br><small>' + esc(d.planta) + ' · ' + esc(d.dest) + '<br>' + esc(d.cond) + ' · ' + esc(d.cli) + '</small></td><td>1</td>' +
        self.IND.map(i => '<td>' + (d.v[i.k] !== undefined ? self._txt(d.v[i.k]) : (d.rev.indexOf(i.k) >= 0 ? '<span style="color:#b45309" title="Fechas a revisar">⚠</span>' : '—')) + '</td>').join('') + '</tr>').join('');
    } else {
      const key = { PLANTA: 'planta', DESTINO: 'dest', CONDUCTOR: 'cond', CLIENTE: 'cli', TIPO: 'tipo' }[self._por];
      const g = {};
      vis.forEach(d => { (g[d[key]] = g[d[key]] || []).push(d); });
      const est = {}; Object.keys(g).forEach(n => { est[n] = {}; self.IND.forEach(i => { const e = self._est(g[n], i.k); est[n][i.k] = e ? e.prom : null; }); });
      filas = ordenar(Object.keys(g), (n, k) => k === 'n' ? g[n].length : est[n][k], n => n).map(function (n) {
        return '<tr><td>' + esc(n) + '</td><td>' + g[n].length + '</td>' + self.IND.map(function (i) {
          const e = self._est(g[n], i.k);
          return '<td>' + (e ? self._txt(e.prom) + (e.n < g[n].length ? '<br><small>' + e.n + ' v.</small>' : '') : '—') + '</td>';
        }).join('') + '</tr>';
      }).join('');
      filas += '<tr class="tot"><td>TOTAL</td><td>' + vis.length + '</td>' + self.IND.map(function (i) { const e = self._est(vis, i.k); return '<td>' + (e ? self._txt(e.prom) : '—') + '</td>'; }).join('') + '</tr>';
    }
    $('ctTabla').innerHTML = vis.length ? '<table class="ct-t"><thead>' + cab + '</thead><tbody>' + filas + '</tbody></table>' : '<p style="color:#64748b">No hay viajes con estos filtros.</p>';
    // Fechas a revisar
    const rev = vis.filter(d => d.rev.length);
    const nom = {}; self.IND.forEach(i => { nom[i.k] = i.t; });
    $('ctRevCard').style.display = rev.length ? '' : 'none';
    $('ctRev').innerHTML = rev.length ? '<table class="ct-t"><thead><tr><th>Código</th><th style="text-align:left">Conductor</th><th style="text-align:left">Planta / destino</th><th style="text-align:left;width:40%">Tiempo con fechas a revisar</th></tr></thead><tbody>' +
      rev.map(d => '<tr><td><b>' + esc(d.x['CODIGO SERVICIO']) + '</b></td><td style="text-align:left">' + esc(d.cond) + '</td><td style="text-align:left">' + esc(d.planta) + ' · ' + esc(d.dest) + '</td><td style="text-align:left">' + d.rev.map(k => nom[k]).join(', ') + '</td></tr>').join('') +
      '</tbody></table><p style="font-size:.76rem;color:#64748b;margin:6px 0 0">Corrige las fechas en Datos del viaje → Seguimiento y estos viajes entrarán al promedio.</p>' : '';
    self._graficos();
  },

  /** Grupos según "Ver por" (en "Viaje por viaje" los gráficos agrupan por planta). */
  _grupos: function (vis) {
    const key = { PLANTA: 'planta', DESTINO: 'dest', CONDUCTOR: 'cond', CLIENTE: 'cli', TIPO: 'tipo', VIAJE: 'planta' }[this._por];
    const g = {}; vis.forEach(d => { (g[d[key]] = g[d[key]] || []).push(d); });
    return g;
  },
  _chart: function () {
    if (window.Chart) return Promise.resolve();
    if (this._cargandoChart) return this._cargandoChart;
    this._cargandoChart = new Promise(function (ok, no) {
      const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';
      s.onload = () => ok(); s.onerror = () => no(new Error('No se pudo cargar Chart.js')); document.head.appendChild(s);
    });
    return this._cargandoChart;
  },
  _graficos: async function () {
    const self = this, $ = id => self._cont.querySelector('#' + id);
    if (!$('ctG1')) return;
    const vis = self._vis(), k = $('ctInd').value || 'total';
    const ind = self.IND.find(i => i.k === k);
    const g = self._grupos(vis);
    const flota = self._est(vis, k);
    const nomGrupo = ({ PLANTA: 'planta', DESTINO: 'destino', CONDUCTOR: 'conductor', CLIENTE: 'cliente', TIPO: 'tipo de carga', VIAJE: 'planta' })[self._por];
    // Análisis comparativo
    const filas = Object.keys(g).map(n => ({ n: n, e: self._est(g[n], k) })).filter(x => x.e && x.e.n >= 3).sort((a, b) => a.e.prom - b.e.prom);
    let an = '';
    if (!flota) an = '<span style="color:#94a3b8">Sin datos para ' + esc(ind.t) + ' con estos filtros.</span>';
    else {
      const pct = v => (v >= flota.prom ? '+' : '') + Math.round((v / flota.prom - 1) * 100) + '%';
      const li = x => '<b>' + esc(x.n) + '</b> ' + x.e.prom.toFixed(1) + ' h (' + pct(x.e.prom) + ', ' + x.e.n + ' v.)';
      const altos = filas.filter(x => x.e.prom > flota.prom * 1.2);
      an = '<b>' + esc(ind.t) + '</b>: promedio general <b>' + flota.prom.toFixed(1) + ' h</b> (' + flota.n + ' viajes). ' +
        (filas.length ? '<br>🟢 Más rápidos por ' + nomGrupo + ': ' + filas.slice(0, 3).map(li).join(' · ') +
          '<br>🔴 Más lentos: ' + filas.slice(-3).reverse().map(li).join(' · ') +
          (altos.length ? '<br>⚠ ' + altos.length + ' ' + nomGrupo + '(s) superan en más de 20% el promedio: ' + altos.map(x => esc(x.n)).join(', ') + '.' : '<br>Ningún grupo supera en más de 20% el promedio.') +
          '<br><small style="color:#64748b">Solo se comparan grupos con 3 o más viajes.</small>' : '');
    }
    $('ctAnal').innerHTML = an;
    $('ctG1Tit').textContent = ind.t + ' · promedio por ' + nomGrupo + ' (de menor a mayor) vs promedio general';
    try { await self._chart(); } catch (e) { $('ctAnal').innerHTML += '<br><span style="color:#b91c1c">No se pudieron cargar los gráficos.</span>'; return; }
    (self._charts || []).forEach(c => c.destroy()); self._charts = [];
    const corto = s => s.length > 28 ? s.slice(0, 27) + '…' : s;
    const todos = Object.keys(g).map(n => ({ n: n, e: self._est(g[n], k) })).filter(x => x.e).sort((a, b) => a.e.prom - b.e.prom).slice(0, 25);
    self._charts.push(new Chart($('ctG1'), {
      data: { labels: todos.map(x => corto(x.n)), datasets: [
        { type: 'bar', label: ind.t + ' (h)', data: todos.map(x => +x.e.prom.toFixed(2)), backgroundColor: todos.map(x => flota && x.e.prom > flota.prom * 1.2 ? '#f87171' : (flota && x.e.prom < flota.prom ? '#4ade80' : '#60a5fa')) },
        { type: 'line', label: 'Promedio general', data: todos.map(() => flota ? +flota.prom.toFixed(2) : null), borderColor: '#1c3a5e', borderDash: [6, 4], pointRadius: 0 }] },
      options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { afterLabel: c => c.datasetIndex === 0 ? todos[c.dataIndex].e.n + ' viajes' : '' } } }, scales: { x: { title: { display: true, text: 'horas' } } } }
    }));
    const comp = [['idaSin', 'Ida s/TM', '#60a5fa'], ['tm1', 'T. muertos ida', '#fbbf24'], ['planta', 'Planta', '#a78bfa'], ['retSin', 'Retorno s/TM', '#34d399'], ['tm2', 'T. muertos retorno', '#f97316']];
    const gs = Object.keys(g).map(n => ({ n: n, t: self._est(g[n], 'total') })).sort((a, b) => (a.t ? a.t.prom : 9e9) - (b.t ? b.t.prom : 9e9)).slice(0, 15);
    self._charts.push(new Chart($('ctG2'), {
      type: 'bar',
      data: { labels: gs.map(x => corto(x.n)), datasets: comp.map(c => ({ label: c[1], backgroundColor: c[2], data: gs.map(x => { const e = self._est(g[x.n], c[0]); return e ? +e.prom.toFixed(2) : 0; }) })) },
      options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { x: { stacked: true, title: { display: true, text: 'horas' } }, y: { stacked: true } } }
    }));
    const meses = {};
    vis.forEach(d => { if (!d.fecha) return; const m = d.fecha.getFullYear() + '-' + String(d.fecha.getMonth() + 1).padStart(2, '0'); (meses[m] = meses[m] || []).push(d); });
    const ms = Object.keys(meses).sort();
    const serie = (kk, col) => ({ label: self.IND.find(i => i.k === kk).t, borderColor: col, backgroundColor: col, tension: .25, data: ms.map(m => { const e = self._est(meses[m], kk); return e ? +e.prom.toFixed(2) : null; }) });
    self._charts.push(new Chart($('ctG3'), {
      type: 'line',
      data: { labels: ms.map(m => { const p = m.split('-'); return ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'][+p[1] - 1] + ' ' + p[0]; }),
        datasets: [serie('total', '#16a34a'), serie('idaCon', '#2563eb'), serie('retCon', '#059669'), serie('planta', '#7c3aed'), serie(k === 'total' || k === 'idaCon' || k === 'retCon' || k === 'planta' ? 'tm1' : k, '#f59e0b')] },
      options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { title: { display: true, text: 'horas' } } } }
    }));
  },

  _exportar: async function () {
    const self = this;
    if (!window.XLSX) {
      try {
        await new Promise(function (ok, no) { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
      } catch (e) { mostrarMensaje('No se pudo cargar el exportador de Excel.', 'error'); return; }
    }
    const vis = self._vis();
    if (!vis.length) { mostrarMensaje('No hay viajes con estos filtros.', 'error'); return; }
    const r2 = v => v === undefined || v === null ? '' : Math.round(v * 100) / 100;
    const fF = d => d ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() : '';
    const nom = {}; self.IND.forEach(i => { nom[i.k] = i.t + ' (h)'; });
    const wb = XLSX.utils.book_new();
    const porTxt = ({ PLANTA: 'Planta', DESTINO: 'Destino', CONDUCTOR: 'Conductor', CLIENTE: 'Cliente', TIPO: 'Impo-Expo', VIAJE: 'Planta' })[self._por];
    const g = self._grupos(vis);
    const resumen = Object.keys(g).map(n => { const o = {}; o[porTxt] = n; o['Viajes'] = g[n].length; self.IND.forEach(i => { const e = self._est(g[n], i.k); o[nom[i.k]] = e ? r2(e.prom) : ''; }); return o; })
      .sort((a, b) => (a[nom.total] === '' ? 9e9 : a[nom.total]) - (b[nom.total] === '' ? 9e9 : b[nom.total]));
    const tot = { [porTxt]: 'TOTAL / PROMEDIO GENERAL', 'Viajes': vis.length }; self.IND.forEach(i => { const e = self._est(vis, i.k); tot[nom[i.k]] = e ? r2(e.prom) : ''; }); resumen.push(tot);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), ('Promedio por ' + porTxt).slice(0, 31));
    const ind = self.IND.map(i => { const e = self._est(vis, i.k); return { 'Indicador': i.t, 'Cómo se mide': i.d, 'Viajes': e ? e.n : 0, 'Promedio (h)': e ? r2(e.prom) : '', 'Mínimo (h)': e ? r2(e.min) : '', 'Máximo (h)': e ? r2(e.max) : '' }; });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ind), 'Indicadores');
    const viajes = vis.slice().sort((a, b) => (a.fecha || 0) - (b.fecha || 0)).map(d => {
      const o = { 'Código': d.x['CODIGO SERVICIO'], 'Fecha': fF(d.fecha), 'Impo/Expo': d.tipo, 'Conductor': d.cond, 'Placa': d.x['PLACA TRACTO'] || '', 'Planta': d.planta, 'Destino': d.dest, 'Cliente': d.x['CLIENTE PARA FACTURACIÓN'] || '' };
      self.IND.forEach(i => { o[nom[i.k]] = r2(d.v[i.k]); });
      o['Fechas a revisar'] = d.rev.map(k => self.IND.find(i => i.k === k).t).join(', ');
      return o;
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(viajes), 'Viajes');
    const hoy = new Date();
    XLSX.writeFile(wb, 'Control de tiempos ' + fF(hoy).replace(/\//g, '-') + '.xlsx');
  }
};

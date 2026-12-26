/**
 * forms/programacion.js
 * -------------------------------------------------------------------------
 * Cuadro de PROGRAMACIÓN (Operaciones): los servicios por salir con los datos
 * que se mandan al cliente (conductor, brevete, DNI, teléfono, tracto, carreta,
 * citas, planta, depósitos). Filtros: fecha de retiro, cliente, estado, BK.
 *
 * Regla: entre los servicios PROGRAMADO / REPROGRAMADO no se puede repetir
 * conductor, tracto, carreta, booking ni contenedor. Si hay repetidos el cuadro
 * los marca en rojo, no deja copiar ni exportar, y cada fila tiene "Corregir"
 * (abre el mismo formulario de "Editar datos" de Acarreo y vuelve aquí).
 * Registrar servicio también bloquea grabar un dato repetido
 * (FormProgramacion.validarAntesDeGrabar, llamado desde forms/servicio.js).
 * Solo frontend: usa listarServiciosPendientes y listarDocumentos (CONDUCTORES).
 * -------------------------------------------------------------------------
 */
const FormProgramacion = {
  ACTIVOS: ['PROGRAMADO', 'REPROGRAMADO'],
  CAMPOS: [
    { col: 'CONDUCTOR', etq: 'Conductor' },
    { col: 'PLACA TRACTO', etq: 'Tracto', placa: true },
    { col: 'PLACA CARRETA', etq: 'Carreta', placa: true },
    { col: 'BOOKING', etq: 'Booking' },
    { col: 'N° CONTENEDOR', etq: 'Contenedor' }
  ],

  // ---------- utilidades ----------
  _norm: function (v, placa) {
    let s = String(v == null ? '' : v).toUpperCase().trim().replace(/\s+/g, ' ');
    if (placa) s = s.replace(/[\s-]/g, '');
    if (!s || /^(-+|SBK|S\/N|SN|POR ASIGNAR|PENDIENTE|NA|N\/A|0)$/.test(s)) return '';
    return s;
  },
  _fecha: function (v) {
    if (!v) return null;
    if (v instanceof Date) return v;
    const s = String(v);
    let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
    const d = new Date(s);
    return isNaN(d) ? null : d;
  },
  _iso: function (d) { return d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : ''; },
  _dmy: function (d) { return d ? String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear() : ''; },
  _fh: function (f, colF, colH) {
    const d = this._fecha(f[colF]);
    if (!d) return '';
    const h = String(f[colH] || '').trim();
    return this._dmy(d) + (h && h !== '-' ? ' ' + h.slice(0, 5) : '');
  },
  _lista: function (r) {
    if (Array.isArray(r)) return r;
    if (r && typeof r === 'object') return r.servicios || r.datos || r.filas || Object.values(r).find(Array.isArray) || [];
    return [];
  },

  /** Devuelve { porFila: {fila: [{col, etq, valor, con:[códigos]}]}, total } de los repetidos entre activos. */
  conflictos: function (servicios, extra) {
    const self = this;
    const act = servicios.filter(f => self.ACTIVOS.indexOf(String(f.ESTADO || '').toUpperCase().trim()) >= 0);
    if (extra) act.push(extra);
    const porFila = {};
    let total = 0;
    self.CAMPOS.forEach(function (c) {
      const grupos = {};
      act.forEach(function (f) {
        const k = self._norm(f[c.col], c.placa);
        if (!k) return;
        (grupos[k] = grupos[k] || []).push(f);
      });
      Object.keys(grupos).forEach(function (k) {
        const g = grupos[k];
        if (g.length < 2) return;
        total++;
        g.forEach(function (f) {
          const id = f._fila;
          (porFila[id] = porFila[id] || []).push({
            col: c.col, etq: c.etq, valor: f[c.col],
            con: g.filter(o => o !== f).map(o => o['CODIGO SERVICIO'] || ('fila ' + o._fila))
          });
        });
      });
    });
    return { porFila: porFila, total: total };
  },

  /**
   * Llamado por FormServicio antes de grabar. payload = datos del formulario.
   * Devuelve '' si está bien o el texto del error si repite datos de otro programado.
   */
  validarAntesDeGrabar: async function (payload, modoEdicion, filaEdicion) {
    try {
      const lista = this._lista(await llamarBackend('listarServiciosPendientes', { fechaDesde: '', fechaHasta: '' }));
      if (!lista.length) return '';
      let estado = 'PROGRAMADO';
      if (modoEdicion) {
        const yo = lista.find(f => String(f._fila) === String(filaEdicion));
        estado = String((yo && yo.ESTADO) || '').toUpperCase().trim();
      }
      if (this.ACTIVOS.indexOf(estado) < 0) return '';
      const otros = lista.filter(f => String(f._fila) !== String(filaEdicion));
      const nuevo = {
        _fila: '__nuevo', ESTADO: estado, 'CODIGO SERVICIO': 'este servicio',
        CONDUCTOR: payload.conductor, 'PLACA TRACTO': payload.placaTracto, 'PLACA CARRETA': payload.placaCarreta,
        BOOKING: payload.booking, 'N° CONTENEDOR': payload.contenedor
      };
      const c = this.conflictos(otros, nuevo).porFila['__nuevo'];
      if (!c || !c.length) return '';
      return 'No se puede grabar: estos datos ya están en otro servicio programado.\n' +
        c.map(x => '• ' + x.etq + ' ' + x.valor + ' → ' + x.con.join(', ')).join('\n') +
        '\n\nCorrige el dato aquí o el del otro servicio (Programación → Corregir, o Acarreo → Editar datos).';
    } catch (e) {
      return ''; // si no se pudo revisar, no se bloquea (el cuadro de Programación lo marcará)
    }
  },

  // ---------- pantalla ----------
  abrir: async function () {
    const self = this;
    const [rs, rd] = await Promise.all([
      llamarBackend('listarServiciosPendientes', { fechaDesde: '', fechaHasta: '' }),
      llamarBackend('listarDocumentos', { tipoEntidad: 'CONDUCTORES' }).catch(() => null)
    ]);
    self._serv = self._lista(rs);
    if (!self._serv.length && !(Array.isArray(rs))) { mostrarMensaje('No se pudo cargar la programación.', 'error'); return; }
    self._cond = ((rd && rd.entidades) || []).filter(c => !c._baja);

    const hoy = self._iso(new Date());
    const f0 = Object.assign({ prog: '' }, self._filtros || { desde: hoy, hasta: '', bk: '', clientes: [], estados: ['PROGRAMADO', 'REPROGRAMADO'] });
    const html = `
      <style>
        .pg-barra{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:end;margin-bottom:8px}
        .pg-barra .campo{margin:0;min-width:120px}
        .pg-t{width:100%;table-layout:fixed;border-collapse:collapse;font-size:.72rem}
        .pg-t th{background:#1c3a5e;color:#fff;font-size:.66rem;padding:5px 4px;text-align:left;position:sticky;top:0;z-index:1}
        .pg-t td{padding:5px 4px;border-bottom:1px solid #e5eaf0;vertical-align:top;overflow-wrap:anywhere}
        .pg-t small{color:#64748b;display:block}
        .pg-t tr.pg-mal td{background:#fef2f2}
        .pg-rep{background:#dc2626;color:#fff;border-radius:4px;padding:0 4px;font-weight:700}
        .pg-tag{display:inline-block;border-radius:6px;padding:0 5px;font-size:.62rem;font-weight:700;margin:1px 2px 0 0}
        .pg-ct{background:#dbeafe;color:#1e40af}.pg-gas{background:#fee2e2;color:#b91c1c}.pg-pre{background:#dcfce7;color:#166534}
        .pg-wrap{max-height:60vh;overflow-y:auto;overflow-x:hidden;border:1px solid #e1e6ec;border-radius:10px}
        .pg-alerta{background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;border-radius:10px;padding:8px 12px;margin-bottom:8px;font-size:.8rem}
        .pg-ok{background:#f0fdf4;border:1px solid #86efac;color:#166534;border-radius:10px;padding:6px 12px;margin-bottom:8px;font-size:.8rem}
        .pg-btn{font-size:.68rem;padding:3px 7px;border-radius:6px;border:1px solid #dc2626;background:#fff;color:#dc2626;cursor:pointer;font-weight:700}
        .pg-t td.pg-cond{font-weight:700;color:#0f172a;font-size:.76rem}
        .pg-t td.pg-dato{font-weight:600;color:#0f172a;font-size:.76rem}
        .pg-btn.sec{border-color:#94a3b8;color:#334155;font-weight:500}
      </style>
      <div class="pg-barra">
        <div class="campo"><label>Fecha de programación</label><input type="date" id="pgProg" value="${f0.prog}"></div>
        <div class="campo"><label>Retiro desde</label><input type="date" id="pgDesde" value="${f0.desde}"></div>
        <div class="campo"><label>Retiro hasta</label><input type="date" id="pgHasta" value="${f0.hasta}"></div>
        <div class="campo" style="min-width:180px"><label>Cliente</label><div id="pgCli"></div></div>
        <div class="campo" style="min-width:180px"><label>Estado</label><div id="pgEst"></div></div>
        <div class="campo" style="flex:1;min-width:160px"><label>BK / código / contenedor</label><input id="pgBk" value="${esc(f0.bk)}" autocomplete="off" style="text-transform:uppercase" placeholder="Buscar"></div>
        <button class="boton-secundario" id="pgProgHoy" type="button" title="Programados hoy">Prog. hoy</button>
        <button class="boton-secundario" id="pgProgMan" type="button" title="Programados para mañana">Prog. mañana</button>
        <button class="boton-secundario" id="pgHoy" type="button">Hoy</button>
        <button class="boton-secundario" id="pgTodo" type="button">Todas las fechas</button>
      </div>
      <div id="pgAviso"></div>
      <div class="pg-wrap"><table class="pg-t">
        <colgroup><col style="width:5%"><col style="width:6%"><col style="width:8%"><col style="width:7%"><col style="width:8%"><col style="width:14%"><col style="width:7%"><col style="width:6%"><col style="width:6%"><col style="width:5%"><col style="width:5%"><col style="width:10%"><col style="width:8%"><col style="width:5%"></colgroup>
        <thead><tr><th>Cliente</th><th>Producto</th><th>Booking</th><th>Cita retiro</th><th>Empresa de transporte</th><th>Conductor</th><th>Brevete</th><th>DNI</th><th>Teléfono</th><th>Tracto</th><th>Carreta</th><th>Posicionamiento / planta</th><th>Estado</th><th></th></tr></thead>
        <tbody id="pgCuerpo"></tbody></table></div>
      <div class="panel-footer" style="padding-top:10px;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <span id="pgCuenta" style="font-size:.8rem;color:#475569"></span>
        <span style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="boton-secundario" id="pgRecargar" type="button">↻ Actualizar</button>
          <button class="boton-primario" id="pgImagen" type="button">📷 Copiar imagen para WhatsApp</button>
          <button class="boton-primario" id="pgTexto" type="button">📝 Copiar texto por BK</button>
          <button class="boton-secundario" id="pgCopiar" type="button">📋 Copiar tabla para correo</button>
          <button class="boton-primario" id="pgExcel" type="button">⬇ Exportar Excel</button>
          <button class="boton-secundario" id="pgCerrar" type="button">Cerrar</button>
        </span>
      </div>`;

    abrirPanel('Programación', html, function (raiz) {
      self._raiz = raiz;
      const $ = id => raiz.querySelector('#' + id);
      const clientes = [...new Set(self._serv.map(f => String(f['CLIENTE PARA FACTURACIÓN'] || '').trim()).filter(Boolean))].sort();
      const estados = [...new Set(self._serv.map(f => String(f.ESTADO || '').trim()).filter(Boolean))].sort();
      self._msCli = crearMultiSelect($('pgCli'), { textoTodos: 'Todos', onChange: () => self._pintar() });
      self._msCli.setOpciones(clientes);
      self._msEst = crearMultiSelect($('pgEst'), { textoTodos: 'Todos', onChange: () => self._pintar() });
      self._msEst.setOpciones(estados);
      if (self._msCli.setValores && f0.clientes.length) self._msCli.setValores(f0.clientes);
      if (self._msEst.setValores) self._msEst.setValores(f0.estados.filter(e => estados.indexOf(e) >= 0));
      ['pgDesde', 'pgHasta', 'pgProg'].forEach(id => $(id).addEventListener('change', () => self._pintar()));
      const progDia = n => { const d = new Date(); d.setDate(d.getDate() + n); $('pgProg').value = self._iso(d); $('pgDesde').value = ''; $('pgHasta').value = ''; self._pintar(); };
      $('pgProgHoy').addEventListener('click', () => progDia(0));
      $('pgProgMan').addEventListener('click', () => progDia(1));
      $('pgBk').addEventListener('input', () => self._pintar());
      $('pgHoy').addEventListener('click', () => { $('pgDesde').value = self._iso(new Date()); $('pgHasta').value = ''; self._pintar(); });
      $('pgTodo').addEventListener('click', () => { $('pgDesde').value = ''; $('pgHasta').value = ''; $('pgProg').value = ''; self._pintar(); });
      $('pgRecargar').addEventListener('click', () => { self._guardarFiltros(); self.abrir(); });
      $('pgCerrar').addEventListener('click', () => { self._guardarFiltros(); cerrarPanel(); });
      $('pgCopiar').addEventListener('click', () => self._copiar());
      $('pgImagen').addEventListener('click', () => self._imagen());
      $('pgTexto').addEventListener('click', () => self._copiarTexto());
      $('pgExcel').addEventListener('click', () => self._excel());
      $('pgCuerpo').addEventListener('click', function (ev) {
        const b = ev.target.closest('[data-corregir]'); if (!b) return;
        self._guardarFiltros();
        FormServicio.abrir(+b.dataset.corregir, { volver: () => FormProgramacion.abrir() });
      });
      self._pintar();
    }, { ancho: true });
  },

  _guardarFiltros: function () {
    const r = this._raiz; if (!r) return;
    this._filtros = {
      desde: r.querySelector('#pgDesde').value, hasta: r.querySelector('#pgHasta').value, prog: r.querySelector('#pgProg').value,
      bk: r.querySelector('#pgBk').value,
      clientes: this._msCli ? this._msCli.valores() : [], estados: this._msEst ? this._msEst.valores() : []
    };
  },

  _datosCond: function (nombre) {
    const pal = s => String(s || '').toUpperCase().split(/\s+/).filter(w => w.length > 2);
    const p = pal(nombre);
    let mejor = null, max = 1;
    (this._cond || []).forEach(function (c) {
      const q = pal(c.NOMBRE);
      const n = p.filter(w => q.indexOf(w) >= 0).length;
      if (n > max) { max = n; mejor = c; }
    });
    return mejor || {};
  },

  _visibles: function () {
    const self = this, r = self._raiz;
    const desde = r.querySelector('#pgDesde').value, hasta = r.querySelector('#pgHasta').value;
    const bk = r.querySelector('#pgBk').value.toUpperCase().trim();
    const prog = r.querySelector('#pgProg').value;
    return self._serv.filter(function (f) {
      const d = self._iso(self._fecha(f['FECHA DE RETIRO']));
      if (desde && (!d || d < desde)) return false;
      if (hasta && (!d || d > hasta)) return false;
      if (prog && self._iso(self._fecha(f['FECHA DE PROGRAMACION'])) !== prog) return false;
      if (!self._msCli.cumple(String(f['CLIENTE PARA FACTURACIÓN'] || '').trim())) return false;
      if (!self._msEst.cumple(String(f.ESTADO || '').trim())) return false;
      if (bk && [f.BOOKING, f['CODIGO SERVICIO'], f['N° CONTENEDOR']].join(' ').toUpperCase().indexOf(bk) < 0) return false;
      return true;
    }).sort(function (a, b) {
      const fa = self._fecha(a['FECHA DE RETIRO']), fb = self._fecha(b['FECHA DE RETIRO']);
      const ka = (fa ? self._iso(fa) : '9') + String(a['HORA DE RETIRO'] || ''), kb = (fb ? self._iso(fb) : '9') + String(b['HORA DE RETIRO'] || '');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  },

  _filaPlana: function (f) {
    const c = this._datosCond(f.CONDUCTOR);
    const trat = String(f['TIPO DE TRATAMIENTO'] || '').toUpperCase();
    const obs = String(f.OBSERVACION || '').toUpperCase();
    const emp = String(f['EMPRESA QUE DIO EL SERVICIO'] || 'TRANSPORTES SSI S.A.C.').trim();
    return {
      'Empresa de transporte': emp, 'RUC transporte': /SSI/i.test(emp) ? '20603169221' : '',
      'Cliente': f['CLIENTE PARA FACTURACIÓN'] || '', 'Producto': f['TIPO DE PRODUCTO'] || '',
      'Booking': f.BOOKING || '', 'Código': f['CODIGO SERVICIO'] || '', 'Contenedor': f['N° CONTENEDOR'] || '',
      'Cita retiro': this._fh(f, 'FECHA DE RETIRO', 'HORA DE RETIRO'),
      'Cold Treatment': /COLD|\bCT\b/.test(trat) ? 'Sí' : 'No', 'Gasificado': /GASIF/.test(obs) ? 'Sí' : 'No', 'Preenfriado': /PREENF/.test(obs) ? 'Sí' : 'No',
      'Conductor': f.CONDUCTOR || '', 'Brevete': c.BREVETE || '', 'DNI': c.DNI || '', 'Teléfono': c.TELEFONO || '',
      'Tracto': f['PLACA TRACTO'] || '', 'Carreta': f['PLACA CARRETA'] || '',
      'Depósito retiro': f['DEPOSITO DE RETIRO'] || '',
      'Posicionamiento': this._fh(f, 'FECHA DE POSICIONAMIENTO 1', 'HORA DE POSICIONAMIENTO 1'),
      'Planta': f.PACKING || '', 'Depósito retorno': f['DEPOSITO DE DEVOLUCION'] || '', 'Zona': f['DESTINO 1'] || '',
      'Estado': f.ESTADO || ''
    };
  },

  _pintar: function () {
    const self = this, r = self._raiz;
    const conf = self.conflictos(self._serv);
    self._conf = conf;
    const vis = self._visibles();
    self._vis = vis;
    const rep = (f, col) => (conf.porFila[f._fila] || []).find(x => x.col === col);
    const cel = (f, col, txt) => {
      const x = rep(f, col);
      return x ? '<span class="pg-rep" title="Repetido con ' + esc(x.con.join(', ')) + '">' + esc(txt) + '</span>' : esc(txt);
    };
    const filasMal = Object.keys(conf.porFila);
    const aviso = r.querySelector('#pgAviso');
    if (conf.total) {
      const det = filasMal.map(id => {
        const f = self._serv.find(s => String(s._fila) === String(id)); if (!f) return '';
        return '<li><b>' + esc(f['CODIGO SERVICIO'] || 'fila ' + id) + '</b>: ' + conf.porFila[id].map(x => esc(x.etq + ' ' + x.valor) + ' (también en ' + esc(x.con.join(', ')) + ')').join('; ') +
          ' <button class="pg-btn" data-corregir="' + f._fila + '">✎ Corregir</button></li>';
      }).join('');
      aviso.innerHTML = '<div class="pg-alerta"><b>⚠ Hay ' + conf.total + ' dato(s) repetido(s) entre servicios programados.</b> Corrígelos para poder copiar o exportar la programación.<ul style="margin:4px 0 0 18px;padding:0">' + det + '</ul></div>';
      aviso.onclick = function (ev) { const b = ev.target.closest('[data-corregir]'); if (!b) return; self._guardarFiltros(); FormServicio.abrir(+b.dataset.corregir, { volver: () => FormProgramacion.abrir() }); };
    } else {
      aviso.innerHTML = '<div class="pg-ok">✓ Sin datos repetidos entre los servicios programados.</div>';
    }
    ['pgCopiar', 'pgExcel', 'pgImagen', 'pgTexto'].forEach(id => { const b = r.querySelector('#' + id); b.disabled = !!conf.total || !vis.length; b.style.opacity = b.disabled ? .5 : 1; b.title = conf.total ? 'Primero corrige los datos repetidos' : ''; });

    r.querySelector('#pgCuerpo').innerHTML = vis.length ? vis.map(function (f) {
      const p = self._filaPlana(f);
      const mal = !!conf.porFila[f._fila];
      const tags = (p['Cold Treatment'] === 'Sí' ? '<span class="pg-tag pg-ct">CT</span>' : '') + (p['Gasificado'] === 'Sí' ? '<span class="pg-tag pg-gas">GASIFICADO</span>' : '') + (p['Preenfriado'] === 'Sí' ? '<span class="pg-tag pg-pre">PREENFRIADO</span>' : '');
      return '<tr class="' + (mal ? 'pg-mal' : '') + '">' +
        '<td><b>' + esc(p.Cliente) + '</b><small>' + esc(p.Zona) + '</small></td>' +
        '<td>' + esc(p.Producto) + '<br>' + tags + '</td>' +
        '<td>' + cel(f, 'BOOKING', p.Booking || '—') + (p.Contenedor ? '<small>' + cel(f, 'N° CONTENEDOR', p.Contenedor) + '</small>' : '') + '</td>' +
        '<td><b>' + esc(p['Cita retiro']) + '</b><small>' + esc(p['Depósito retiro']) + '</small></td>' +
        '<td><b>' + esc(p['Empresa de transporte']) + '</b>' + (p['RUC transporte'] ? '<small>RUC ' + p['RUC transporte'] + '</small>' : '') + '</td>' +
        '<td class="pg-cond">' + cel(f, 'CONDUCTOR', p.Conductor || '—') + '</td>' +
        '<td class="pg-dato">' + esc(p.Brevete || '—') + '</td>' +
        '<td class="pg-dato">' + esc(p.DNI || '—') + '</td>' +
        '<td class="pg-dato">' + esc(p['Teléfono'] || '—') + '</td>' +
        '<td class="pg-dato">' + cel(f, 'PLACA TRACTO', p.Tracto || '—') + '</td>' +
        '<td class="pg-dato">' + cel(f, 'PLACA CARRETA', p.Carreta || '—') + '</td>' +
        '<td><b>' + esc(p.Posicionamiento) + '</b><small>' + esc(p.Planta) + '</small><small>Retorno: ' + esc(p['Depósito retorno'] || '—') + '</small></td>' +
        '<td>' + esc(p.Estado) + '</td>' +
        '<td style="text-align:center"><button class="pg-btn' + (mal ? '' : ' sec') + '" data-corregir="' + f._fila + '" title="Abre Editar datos (igual que en Acarreo)">✎ ' + (mal ? 'Corregir' : 'Editar') + '</button></td></tr>';
    }).join('') : '<tr><td colspan="14"style="text-align:center;color:#64748b;padding:18px">No hay servicios con estos filtros.</td></tr>';
    r.querySelector('#pgCuenta').textContent = vis.length + ' servicio(s)';
  },

  // Lo que se manda al cliente (imagen para WhatsApp y tabla para correo)
  COLS_COPIA: ['Conductor', 'Brevete', 'DNI', 'Tracto', 'Carreta', 'Teléfono', 'Booking', 'Cita retiro'],
  ETQ_COPIA: { 'Tracto': 'TRACTOS', 'Carreta': 'CARRETAS', 'Cita retiro': 'RETIRO' },
  // Columnas del Excel (todo)
  COLS_EXCEL: ['Empresa de transporte', 'RUC transporte', 'Cliente', 'Producto', 'Booking', 'Contenedor', 'Cita retiro', 'Cold Treatment', 'Gasificado', 'Preenfriado', 'Conductor', 'Brevete', 'DNI', 'Teléfono', 'Tracto', 'Carreta', 'Depósito retiro', 'Posicionamiento', 'Planta', 'Depósito retorno', 'Zona', 'Estado'],

  _tituloCopia: function () {
    const emps = [...new Set(this._vis.map(f => { const p = this._filaPlana(f); return (p['Empresa de transporte'] + (p['RUC transporte'] ? ' - ' + p['RUC transporte'] : '')).toUpperCase(); }))];
    return emps.length === 1 ? emps[0].replace('S.A.C.', 'SAC') : 'TRANSPORTES SSI SAC - 20603169221';
  },

  /** Celdas de la imagen (igual que la tabla de la pantalla, sin el botón Editar). */
  COLS_IMG: [
    { t: 'Cliente', w: 70 }, { t: 'Producto', w: 95 }, { t: 'Booking', w: 115 }, { t: 'Cita retiro', w: 125 },
    { t: 'Empresa de transporte', w: 150 }, { t: 'Conductor', w: 230 }, { t: 'Brevete', w: 100 }, { t: 'DNI', w: 85 },
    { t: 'Teléfono', w: 95 }, { t: 'Tracto', w: 75 }, { t: 'Carreta', w: 75 }, { t: 'Posicionamiento / planta', w: 185 }, { t: 'Estado', w: 105 }
  ],
  _celdasImg: function (p) {
    const B = t => ({ t: t || '—', b: true }), N = t => ({ t: t || '—' }), S = t => ({ t: t, s: true });
    const tags = [p['Cold Treatment'] === 'Sí' ? 'CT' : '', p['Gasificado'] === 'Sí' ? 'GASIFICADO' : '', p['Preenfriado'] === 'Sí' ? 'PREENFRIADO' : ''].filter(Boolean).join(' · ');
    return [
      [B(p.Cliente), S(p.Zona)],
      [N(p.Producto)].concat(tags ? [{ t: tags, s: true, c: '#1e40af', b: true }] : []),
      [N(p.Booking)].concat(p.Contenedor ? [S(p.Contenedor)] : []),
      [B(p['Cita retiro']), S(p['Depósito retiro'])],
      [B(p['Empresa de transporte'])].concat(p['RUC transporte'] ? [S('RUC ' + p['RUC transporte'])] : []),
      [B(p.Conductor)], [B(p.Brevete)], [B(p.DNI)], [B(p['Teléfono'])], [B(p.Tracto)], [B(p.Carreta)],
      [B(p.Posicionamiento), S(p.Planta), S('Retorno: ' + (p['Depósito retorno'] || '—'))],
      [N(p.Estado)]
    ];
  },

  /** Texto para WhatsApp: un bloque por BK. */
  _textoWsp: function () {
    const filas = this._vis.map(f => this._filaPlana(f));
    const porBk = {};
    filas.forEach(p => { const k = p.Booking || 'SIN BK'; (porBk[k] = porBk[k] || []).push(p); });
    const lin = ['*PROGRAMACIÓN · ' + this._tituloCopia() + '*', ''];
    Object.keys(porBk).forEach(bk => {
      const g = porBk[bk], p0 = g[0];
      const tags = [p0['Cold Treatment'] === 'Sí' ? 'CT' : '', p0['Gasificado'] === 'Sí' ? 'GASIFICADO' : '', p0['Preenfriado'] === 'Sí' ? 'PREENFRIADO' : ''].filter(Boolean).join(', ');
      lin.push('*BK: ' + bk + '*' + (p0.Cliente ? ' · ' + p0.Cliente : '') + (p0.Producto ? ' · ' + p0.Producto : '') + (tags ? ' (' + tags + ')' : ''));
      g.forEach(p => {
        lin.push('🚛 Conductor: *' + p.Conductor + '*');
        lin.push('Brevete: ' + (p.Brevete || '—') + ' · DNI: ' + (p.DNI || '—'));
        lin.push('Teléfono: ' + (p['Teléfono'] || '—'));
        lin.push('Tracto: ' + (p.Tracto || '—') + ' · Carreta: ' + (p.Carreta || '—'));
        if (p.Contenedor) lin.push('Contenedor: ' + p.Contenedor);
        lin.push('Retiro: ' + (p['Cita retiro'] || '—') + (p['Depósito retiro'] ? ' · ' + p['Depósito retiro'] : ''));
        lin.push('Posicionamiento: ' + (p.Posicionamiento || '—') + (p.Planta ? ' · ' + p.Planta : ''));
        lin.push('Empresa: ' + p['Empresa de transporte'] + (p['RUC transporte'] ? ' · RUC ' + p['RUC transporte'] : ''));
        lin.push('');
      });
    });
    return lin.join('\n').trim();
  },

  _copiarTexto: async function () {
    if (this._conf && this._conf.total) { mostrarMensaje('Primero corrige los datos repetidos.', 'error'); return; }
    const txt = this._textoWsp();
    try { await navigator.clipboard.writeText(txt); }
    catch (e) { const t = document.createElement('textarea'); t.value = txt; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    mostrarMensaje('Texto copiado (por BK). Pégalo en WhatsApp con Ctrl+V.', 'exito');
  },

  /** Dibuja la tabla como se ve en pantalla en un PNG y la copia al portapapeles (con el texto por BK). */
  _imagen: async function () {
    if (this._conf && this._conf.total) { mostrarMensaje('Primero corrige los datos repetidos.', 'error'); return; }
    const cols = this.COLS_IMG, filas = this._vis.map(f => this._filaPlana(f));
    const k = 2, pad = 7, altoTit = 30, altoHead = 26, lh = 16, lhS = 13;
    const cv = document.createElement('canvas'), cx = cv.getContext('2d');
    const f = (b, s) => (b ? 'bold ' : '') + (s ? 11 : 13) + 'px Inter, Segoe UI, Arial, sans-serif';
    // partir texto en líneas según el ancho
    const partir = (txt, w, b, s) => {
      cx.font = f(b, s); const out = []; let act = '';
      String(txt).split(' ').forEach(pal => {
        const prueba = act ? act + ' ' + pal : pal;
        if (cx.measureText(prueba).width > w && act) { out.push(act); act = pal; } else act = prueba;
      });
      if (act) out.push(act); return out;
    };
    const filasLin = filas.map(p => this._celdasImg(p).map((cel, i) => {
      const r = []; cel.forEach(it => partir(it.t, cols[i].w - pad * 2, it.b, it.s).forEach(l => r.push(Object.assign({}, it, { t: l })))); return r;
    }));
    const altos = filasLin.map(fl => Math.max(...fl.map(cel => cel.reduce((a, it) => a + (it.s ? lhS : lh), 0))) + pad * 2);
    const W = cols.reduce((a, c) => a + c.w, 0), H = altoTit + altoHead + altos.reduce((a, b) => a + b, 0);
    cv.width = W * k; cv.height = H * k; cx.scale(k, k);
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
    cx.textBaseline = 'top';
    // título
    cx.fillStyle = '#ffc000'; cx.fillRect(0, 0, W, altoTit);
    cx.fillStyle = '#000'; cx.font = 'bold 15px Inter, Segoe UI, Arial, sans-serif'; cx.textAlign = 'center';
    cx.fillText('PROGRAMACIÓN · ' + this._tituloCopia(), W / 2, 8);
    cx.textAlign = 'left';
    // encabezado
    let x = 0, y = altoTit;
    cx.fillStyle = '#1c3a5e'; cx.fillRect(0, y, W, altoHead);
    cx.fillStyle = '#fff'; cx.font = 'bold 12px Inter, Segoe UI, Arial, sans-serif';
    cols.forEach(c => { cx.fillText(c.t, x + pad, y + 7); x += c.w; });
    y += altoHead;
    // filas
    filasLin.forEach((fl, r) => {
      if (r % 2) { cx.fillStyle = '#f8fafc'; cx.fillRect(0, y, W, altos[r]); }
      x = 0;
      fl.forEach((cel, i) => {
        let yy = y + pad;
        cel.forEach(it => {
          cx.font = f(it.b, it.s); cx.fillStyle = it.c || (it.s ? '#64748b' : '#0f172a');
          cx.fillText(it.t, x + pad, yy); yy += it.s ? lhS : lh;
        });
        x += cols[i].w;
      });
      y += altos[r];
      cx.strokeStyle = '#e5eaf0'; cx.beginPath(); cx.moveTo(0, y - 0.5); cx.lineTo(W, y - 0.5); cx.stroke();
    });
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    this._ultimaImagen = blob;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      mostrarMensaje('Imagen copiada (' + filas.length + ' servicios). Pégala en WhatsApp con Ctrl+V. Para el texto por BK usa "Copiar texto por BK".', 'exito');
    } catch (e) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'PROGRAMACION SSI ' + this._dmy(new Date()).replace(/\//g, '-') + '.png'; a.click();
      mostrarMensaje('No se pudo copiar al portapapeles: se descargó la imagen para enviarla por WhatsApp.', 'exito');
    }
  },

  _copiar: async function () {
    if (this._conf && this._conf.total) { mostrarMensaje('Primero corrige los datos repetidos.', 'error'); return; }
    const cols = this.COLS_COPIA, et = this.ETQ_COPIA, filas = this._vis.map(f => this._filaPlana(f));
    const th = 'background:#fce4d6;color:#000;padding:5px 9px;border:1px solid #9ca3af;font-family:Calibri,Arial;font-size:12px';
    const td = 'padding:4px 9px;border:1px solid #9ca3af;font-family:Calibri,Arial;font-size:12px;text-align:center;font-weight:bold';
    const html = '<table style="border-collapse:collapse"><tr><th colspan="' + cols.length + '" style="' + th + ';background:#ffc000">' + esc(this._tituloCopia()) + '</th></tr><tr>' +
      cols.map(c => '<th style="' + th + '">' + esc((et[c] || c).toUpperCase()) + '</th>').join('') + '</tr>' +
      filas.map(p => '<tr>' + cols.map(c => '<td style="' + td + '">' + esc(p[c]) + '</td>').join('') + '</tr>').join('') + '</table>';
    const txt = this._tituloCopia() + '\n' + cols.map(c => (et[c] || c).toUpperCase()).join('\t') + '\n' + filas.map(p => cols.map(c => p[c]).join('\t')).join('\n');
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([txt], { type: 'text/plain' }) })]);
    } catch (e) {
      const d = document.createElement('div'); d.innerHTML = html; d.style.position = 'fixed'; d.style.left = '-9999px'; document.body.appendChild(d);
      const rg = document.createRange(); rg.selectNode(d); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); document.execCommand('copy'); s.removeAllRanges(); d.remove();
    }
    mostrarMensaje('Programación copiada (' + filas.length + ' servicios). Pégala en el correo o WhatsApp.', 'exito');
  },

  _cargarSheetJS: function () {
    if (window.XLSX) return Promise.resolve();
    return new Promise(function (ok, mal) {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
      s.onload = ok; s.onerror = mal; document.head.appendChild(s);
    });
  },

  _excel: async function () {
    if (this._conf && this._conf.total) { mostrarMensaje('Primero corrige los datos repetidos.', 'error'); return; }
    try { await this._cargarSheetJS(); } catch (e) { mostrarMensaje('No se pudo cargar el generador de Excel.', 'error'); return; }
    const cols = this.COLS_EXCEL;
    const aoa = [cols].concat(this._vis.map(f => { const p = this._filaPlana(f); return cols.map(c => p[c]); }));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = cols.map(c => ({ wch: Math.max(10, c.length + 2) }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: cols.length - 1 } }) };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Programación');
    XLSX.writeFile(wb, 'PROGRAMACION SSI ' + this._dmy(new Date()).replace(/\//g, '-') + '.xlsx');
  }
};

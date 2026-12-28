/**
 * forms/selServicioContabilidad.js
 * -------------------------------------------------------------------------
 * Módulo "Acarreo": lista los servicios de SERVICIOS y permite cambiar su
 * ESTADO siguiendo la secuencia del viaje (Programado → Retirando → En Ruta
 * Cliente → En Cliente → En Ruta Retorno → Cola Puerto → Culminado) o
 * marcarlo como Falso Flete, Reprogramado o Cancelado.
 *
 * Filtros: Estado, Conductor, Cliente y Planta son de selección múltiple
 * (se pueden elegir varios a la vez; sin nada marcado = todos). Además
 * Booking (búsqueda al escribir), rango de fechas y Datos completos /
 * incompletos.
 * -------------------------------------------------------------------------
 */
const FormSelServicioContabilidad = {

  _filaSeleccionada: null,

  ESTADOS: ['PROGRAMADO', 'RETIRANDO', 'EN RUTA CLIENTE', 'EN CLIENTE', 'EN RUTA RETORNO', 'COLA PUERTO',
    'CULMINADO', 'FALSO FLETE', 'REPROGRAMADO', 'CANCELADO'],

  abrir: async function (opts) {
    // 19/11: modo consulta (Facturación): solo ver, imprimir el servicio y ver/imprimir los documentos del acarreo
    this._soloLectura = !!(opts && opts.soloLectura) || (typeof Sesion !== 'undefined' && !Sesion.puede('OPER'));
    const html = `
      <div class="barra-filtros">
        <div class="campo"><label>Estado</label><div id="msEstado"></div></div>
        <div class="campo"><label>Conductor</label><div id="msConductor"></div></div>
        <div class="campo"><label>Cliente</label><div id="msCliente"></div></div>
        <div class="campo"><label>Planta (packing)</label><div id="msPacking"></div></div>
        <div class="campo"><label>Destino</label><div id="msDestino"></div></div>
        <div class="campo"><label>Booking</label>
          <input type="text" id="filtroBooking" placeholder="Escriba el booking" autocomplete="off">
        </div>
        <div class="campo"><label>Desde</label><input type="text" id="filtroDesde" placeholder="dd/mm/yyyy"></div>
        <div class="campo"><label>Hasta</label><input type="text" id="filtroHasta" placeholder="dd/mm/yyyy"></div>
        <div class="campo"><label>Datos</label>
          <select id="filtroDatos">
            <option value="">Todos</option>
            <option value="completo">Completo</option>
            <option value="incompleto">Datos incompletos</option>
          </select>
        </div>
        <button class="boton-secundario" id="btnBorrarFiltro">Borrar filtro</button>
      </div>
      <style>
        .barra-filtros select, .barra-filtros input { max-width: 210px; }
        .barra-filtros #filtroDesde, .barra-filtros #filtroHasta, .barra-filtros #filtroDatos { max-width: 130px; }
        .acarreo-tabla-wrap { max-height: calc(74vh - 230px); min-height: 220px; overflow-y: auto; overflow-x: hidden; }
        #tablaServicios { width: 100%; table-layout: fixed; font-size: .74rem; }
        #tablaServicios th, #tablaServicios td { padding: 5px 5px; white-space: normal; overflow-wrap: anywhere; word-break: break-word; vertical-align: top; }
        #tablaServicios th { font-size: .7rem; position: sticky; top: 0; z-index: 1; }
        #tablaServicios .badge-datos { font-size: .66rem; padding: 2px 6px; word-break: normal; overflow-wrap: normal; display: inline-block; line-height: 1.25; }
        #tablaServicios td .sub { color: #64748b; font-size: .68rem; margin-top: 2px; }
        .btn-acarreo { border: 1px solid #cbd5e1; border-radius: 8px; padding: 2px 6px; font-size: .66rem; font-weight: 700; cursor: pointer; background: #fff; white-space: nowrap; }
        .btn-acarreo.ac-ok { background: #dcfce7; color: #166534; border-color: #86efac; } .btn-acarreo.ac-pend { background: #fef3c7; color: #92400e; border-color: #fcd34d; }
        .btn-datos { border: 1px solid #cbd5e1; border-radius: 8px; padding: 2px 6px; font-size: .66rem; font-weight: 700; cursor: pointer; background: #fff; color: #1c3a5e; white-space: nowrap; }
        .btn-datos .dt-punto { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 4px; vertical-align: middle; }
        .btn-datos.dt-ok .dt-punto { background: #16a34a; } .btn-datos.dt-pend .dt-punto { background: #f59e0b; }
        .btn-datos:hover { background: #f1f5f9; }
        .badge-obs { display: inline-block; background: #e0f2fe; color: #075985; border-radius: 8px; padding: 1px 6px; font-size: .66rem; font-weight: 700; }
        .badge-estado { display: inline-block; border-radius: 8px; padding: 2px 6px; font-size: .66rem; font-weight: 700; background: #f1f5f9; color: #334155; }
        .est-programado { background: #e2e8f0; color: #334155; }
        .est-retirando { background: #fef3c7; color: #92400e; }
        .est-en-ruta-cliente, .est-en-ruta { background: #dbeafe; color: #1e40af; }
        .est-en-cliente { background: #ede9fe; color: #5b21b6; }
        .est-en-ruta-retorno { background: #cffafe; color: #155e75; }
        .est-cola-puerto { background: #ffedd5; color: #9a3412; }
        .est-culminado { background: #dcfce7; color: #166534; }
        .est-falso-flete { background: #fce7f3; color: #9d174d; }
        .est-reprogramado { background: #fef9c3; color: #854d0e; }
        .est-cancelado { background: #fee2e2; color: #991b1b; }
        .acarreo-pie { display: flex; flex-direction: column; gap: 8px; width: 100%; }
        .acarreo-fila { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
        .acarreo-caja { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 12px; background: #f8fafc; }
        .acarreo-caja.estado { background: #eff6ff; border-color: #bfdbfe; }
        .acarreo-caja .boton-secundario, .acarreo-caja .boton-primario, .acarreo-fila .boton-peligro { padding: 7px 10px; font-size: .8rem; }
        .acarreo-lbl { font-size: .72rem; font-weight: 700; color: #1c3a5e; text-transform: uppercase; letter-spacing: .03em; }
        .acarreo-caja select { padding: 6px 8px; border: 1px solid #94a3b8; border-radius: 8px; font-weight: 700; font-size: .85rem; min-width: 190px; }
        .acarreo-caja button:disabled, .acarreo-caja select:disabled { opacity: .45; cursor: not-allowed; }
        .acarreo-conf { font-size: .82rem; color: #1e293b; display: none; align-items: center; gap: 6px; }
        .acarreo-sel { font-size: .8rem; color: #475569; }
        .acarreo-sel b { color: #1c3a5e; }
      </style>
      <div class="acarreo-tabla-wrap">
        <table class="tabla-lista" id="tablaServicios">
          <colgroup>
            <col style="width:6.5%"><col style="width:5.5%"><col style="width:9%"><col style="width:6.5%"><col style="width:7.5%">
            <col style="width:8.5%"><col style="width:9%"><col style="width:7.5%"><col style="width:5%"><col style="width:7%">
            <col style="width:6.5%"><col style="width:6%"><col style="width:6%"><col style="width:3%"><col style="width:6.5%">
          </colgroup>
          <thead><tr>
            <th>Fecha</th><th>Cliente</th><th>Conductor</th><th>Unidad</th><th>Booking</th>
            <th>Retiro</th><th>Destino 1 / posic.</th><th>Packing</th><th>Destino 2 / posic.</th><th>Devolución</th>
            <th>Observación</th><th>Datos</th><th title="Contenedor, cita de devolución y 3 documentos">Completar acarreo</th><th>Imp.</th><th>Estado</th>
          </tr></thead>
          <tbody></tbody>
        </table>
      </div>
      <div class="panel-footer" style="padding-top:10px;">
        <div class="acarreo-pie">
          <div class="acarreo-fila acarreo-estados">
            <div class="acarreo-caja estado">
              <span class="acarreo-lbl">Estado del viaje</span>
              <select id="selEstadoViaje" disabled>
                <option value="">— Seleccione un servicio —</option>
                <optgroup label="Flujo del viaje">
                  <option value="PROGRAMADO">Programado</option>
                  <option value="RETIRANDO">Retirando</option>
                  <option value="EN RUTA CLIENTE">En ruta cliente</option>
                  <option value="EN CLIENTE">En cliente</option>
                  <option value="EN RUTA RETORNO">En ruta retorno</option>
                  <option value="COLA PUERTO">Cola puerto</option>
                  <option value="CULMINADO">Culminado</option>
                </optgroup>
                <optgroup label="Otros estados">
                  <option value="REPROGRAMADO">Reprogramado</option>
                  <option value="FALSO FLETE">Falso flete</option>
                  <option value="CANCELADO">Cancelado (cancelar viaje)</option>
                </optgroup>
              </select>
              <button class="boton-primario" id="btnSigEstado" disabled>Siguiente ➜</button>
              <span class="acarreo-conf" id="confEstado"><span id="confEstadoTxt"></span>
                <button class="boton-primario" id="confEstadoSi" style="padding:5px 10px;font-size:.78rem">Sí, cambiar</button>
                <button class="boton-secundario" id="confEstadoNo" style="padding:5px 10px;font-size:.78rem">No</button></span>
            </div>
            <div class="acarreo-caja">
              <span class="acarreo-lbl">Acciones del servicio</span>
              <button class="boton-secundario acc-serv" id="btnQrComb" title="Ver, pegar o subir el QR de combustible Repsol del servicio (lo ve el conductor en su app)">⛽ QR combustible</button>
              <button class="boton-secundario acc-serv" id="btnReprogPos" title="Cambiar la cita de posicionamiento y cobrar la reprogramación">📅 Reprogramar posicionamiento</button>
              <button class="boton-secundario acc-serv" id="btnCambioCond" title="Robo, falla o accidente: el viaje sigue con otro conductor y/o tracto">🔁 Cambio de conductor / tracto</button>
              <button class="boton-secundario acc-serv" id="btnTramos" title="Ver los tramos del viaje y liquidar el tramo interrumpido">🧾 Tramos</button>
              <button class="boton-secundario acc-serv" id="btnLinkDocs" title="Link para el cliente con los documentos del conductor, tracto y carreta (vence en 2 días)">🔗 Link de documentos</button>
            </div>
          </div>
          <div class="acarreo-fila" style="justify-content:space-between;">
            <span class="acarreo-sel" id="acarreoSel">Ningún servicio seleccionado. Haz clic en una fila.</span>
            <div style="display:flex; gap:8px;">
              <button class="boton-peligro" id="btnBorrarServicio" style="display:none;background:#7f1d1d" title="Solo maestros: borra el servicio y todo lo amarrado">🗑 Borrar servicio</button>
              <button class="boton-secundario" id="btnCancelarSelServicio">Cerrar</button>
            </div>
          </div>
        </div>
      </div>`;

    abrirPanel(this._soloLectura ? 'Acarreo - Consulta' : 'Acarreo - Selección', html, (raiz) => {
      if (this._soloLectura) { const e = raiz.querySelector('.acarreo-estados'); if (e) e.style.display = 'none'; }
      this._wire(raiz);
    }, { ancho: true });
  },

  _wire: function (raiz) {
    const self = this;
    self._filaSeleccionada = null;
    self._filasCache = null;

    function numero(v) {
      if (v === null || v === undefined) return 0;
      const n = parseFloat(String(v).replace(/S\//g, '').replace(/\$/g, '').replace(/\s/g, '').replace(',', '.'));
      return isNaN(n) ? 0 : n;
    }

    function formatoFecha(v) {
      if (!v) return '';
      const d = new Date(v);
      if (isNaN(d.getTime())) return String(v);
      return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    }

    function formatoHora(v) {
      // Google Sheets guarda celdas de solo-hora como fecha/hora completa
      // (epoch 1899-12-30) al leerlas via API; hay que extraer solo HH:mm.
      if (v === null || v === undefined || v === '' || v === '-') return '';
      if (v instanceof Date) {
        return String(v.getUTCHours()).padStart(2, '0') + ':' + String(v.getUTCMinutes()).padStart(2, '0');
      }
      const texto = String(v).trim();
      if (/^\d{1,2}:\d{2}/.test(texto)) return texto.slice(0, 5);
      const d = new Date(texto);
      if (!isNaN(d.getTime()) && /T\d{2}:\d{2}/.test(texto)) {
        return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
      }
      return texto;
    }

    function fechaHoraOAviso(fecha, hora) {
      const sinFecha = !fecha || String(fecha).trim() === '-' || isNaN(new Date(fecha).getTime());
      const h = formatoHora(hora);
      if (sinFecha && h && h !== '-') return '<span title="Tiene hora pero falta la fecha" style="display:inline-block;padding:1px 5px;border-radius:7px;background:#fef3c7;color:#92400e;font-weight:700">Falta fecha · ' + h + '</span>';
      return formatoFechaHora(fecha, hora);
    }
    function formatoFechaHora(fecha, hora) {
      const f = formatoFecha(fecha);
      const h = formatoHora(hora);
      if (f === '' && h === '') return '';
      if (h === '') return f;
      return (f + ' ' + h).trim();
    }

    // Un registro se considera "completo" cuando NINGUNA casilla del
    // formulario de Registrar Servicio quedó vacía. "-" significa "no
    // aplica"; "" (celda vacía) significa que el campo no se llenó.
    function vacio(v) {
      return v === null || v === undefined || String(v).trim() === '';
    }

    function esServicioCompleto(f) {
      const esConsolidado = String(f['TIPO DE CARGA'] || '').trim().toUpperCase() === 'CARGA CONSOLIDADO';

      const campos = [
        'FECHA DE PROGRAMACION', 'CLIENTE PARA FACTURACIÓN', 'EMPRESA QUE DIO EL SERVICIO', 'CONDUCTOR',
        'PLACA TRACTO', 'PLACA CARRETA', 'BOOKING', 'N° CONTENEDOR', 'TIPO DE CARGA', 'TIPO DE PRODUCTO',
        'TIPO DE TRATAMIENTO', 'PACKING', 'DEPOSITO DE RETIRO',
        'CIUDAD DE RETIRO', 'CIUDAD DE DEVOLUCION',
        'FECHA DE RETIRO', 'HORA DE RETIRO', 'DESTINO 1',
        'LUGAR DE POSICIONAMIENTO 1', 'FECHA DE POSICIONAMIENTO 1', 'HORA DE POSICIONAMIENTO 1',
        'DEPOSITO DE DEVOLUCION',
        'COSTO DEL PETRÓLEO X GALÓN', 'GL TRACTO', 'GL GENERADOR', 'TIPO DE ABASTECIMIENTO',
        'VIATICO', 'PEAJE', 'COCHERA', 'TOTAL POR VIAJE', 'MONTO DEPOSITADO', 'TARIFA 1'
      ];
      for (let i = 0; i < campos.length; i++) {
        if (vacio(f[campos[i]])) return false;
      }

      // El bloque de posicionamiento 2 solo es obligatorio en consolidado.
      if (esConsolidado) {
        if (vacio(f['DESTINO 2']) || String(f['DESTINO 2']).trim() === '-') return false;
        if (vacio(f['LUGAR DE POSICIONAMIENTO 2'])) return false;
        if (vacio(f['FECHA DE POSICIONAMIENTO 2'])) return false;
        if (vacio(f['HORA DE POSICIONAMIENTO 2'])) return false;
      }
      return true;
    }

    const estadoDe = function (f) { return String(f['ESTADO'] || '').trim().toUpperCase() || 'PROGRAMADO'; };
    const mayus = function (v) { return String(v || '').trim().toUpperCase(); };
    const unicos = function (filas, campo) {
      return Array.from(new Set(filas.map(f => mayus(f[campo])).filter(v => v !== '' && v !== '-')))
        .sort((a, b) => a.localeCompare(b, 'es'));
    };

    // Filtros de selección múltiple: solo vuelven a filtrar lo ya traído.
    const refiltrar = function () { cargar(true); };
    const msEstado = crearMultiSelect(raiz.querySelector('#msEstado'), { textoTodos: 'Todos', onChange: refiltrar });
    const msConductor = crearMultiSelect(raiz.querySelector('#msConductor'), { textoTodos: 'Todos', onChange: refiltrar });
    const msCliente = crearMultiSelect(raiz.querySelector('#msCliente'), { textoTodos: 'Todos', onChange: refiltrar });
    const msPacking = crearMultiSelect(raiz.querySelector('#msPacking'), { textoTodos: 'Todas', onChange: refiltrar });
    const msDestino = crearMultiSelect(raiz.querySelector('#msDestino'), { textoTodos: 'Todos', onChange: refiltrar });
    // 10/12/2026: destinos del servicio = DESTINO 1 + destinos adicionales (DESTINO 2 "A / B")
    const destinosDe = function (f) {
      const d2 = mayus(f['DESTINO 2']);
      return [mayus(f['DESTINO 1'])].concat(d2 && d2 !== '-' ? d2.split('/').map(x => x.trim()) : [])
        .filter(v => v !== '' && v !== '-');
    };
    msEstado.setOpciones(self.ESTADOS);
    // Ordenar por columna: clic en el encabezado (asc → desc → orden normal)
    self._ordenCol = null; self._ordenDir = 1;
    raiz.querySelector('#tablaServicios thead').addEventListener('click', function (ev) {
      const th = ev.target.closest('th'); if (!th || th.style.cursor !== 'pointer') return;
      const i = Array.prototype.indexOf.call(th.parentNode.children, th);
      if (self._ordenCol !== i) { self._ordenCol = i; self._ordenDir = 1; }
      else if (self._ordenDir === 1) self._ordenDir = -1;
      else { self._ordenCol = null; self._ordenDir = 1; }
      cargar(true, true);
    });

    // soloFiltrar === true: vuelve a filtrar lo ya traído, sin ir al backend.
    async function cargar(soloFiltrar, nuevoOrden) {
      const filtros = {
        fechaDesde: raiz.querySelector('#filtroDesde').value.trim(),
        fechaHasta: raiz.querySelector('#filtroHasta').value.trim()
      };
      let filas;
      if (soloFiltrar === true && self._filasCache) {
        filas = self._filasCache.slice();
      } else {
        avisoCargandoTabla(raiz.querySelector('#tablaServicios tbody'));
        const resp = await Promise.all([llamarBackend('listarServiciosPendientes', filtros), FormAcarreoDocs.cargar(true)]);
        filas = resp[0];
        self._filasCache = filas.slice();
      }

      msConductor.setOpciones(unicos(self._filasCache, 'CONDUCTOR'));
      msCliente.setOpciones(unicos(self._filasCache, 'CLIENTE PARA FACTURACIÓN'));
      msPacking.setOpciones(unicos(self._filasCache, 'PACKING'));
      msDestino.setOpciones(Array.from(new Set([].concat.apply([], self._filasCache.map(destinosDe)))).sort((a, b) => a.localeCompare(b, 'es')));
      const estadosEnDatos = unicos(self._filasCache, 'ESTADO').filter(e => self.ESTADOS.indexOf(e) === -1);
      msEstado.setOpciones(self.ESTADOS.concat(estadosEnDatos));

      filas = filas.filter(function (f) {
        return msEstado.cumple(estadoDe(f)) &&
          msConductor.cumple(mayus(f['CONDUCTOR'])) &&
          msCliente.cumple(mayus(f['CLIENTE PARA FACTURACIÓN'])) &&
          msPacking.cumple(mayus(f['PACKING'])) &&
          (destinosDe(f).length ? destinosDe(f) : ['']).some(d => msDestino.cumple(d));
      });

      const booking = raiz.querySelector('#filtroBooking').value.trim().toUpperCase();
      if (booking) filas = filas.filter(f => (String(f['BOOKING'] || '') + ' ' + String(f['CODIGO SERVICIO'] || '')).toUpperCase().indexOf(booking) !== -1);

      const datos = raiz.querySelector('#filtroDatos').value;
      if (datos === 'completo') filas = filas.filter(f => esServicioCompleto(f));
      if (datos === 'incompleto') filas = filas.filter(f => !esServicioCompleto(f));

      // Orden por defecto: programados → en curso → reprogramados → culminados (más recientes primero)
      // → otros → falsos fletes y cancelados al final (más recientes primero).
      function prioridadEstado(estado) {
        const e = String(estado || '').trim().toUpperCase();
        if (e === '' || e === 'PROGRAMADO') return 0;
        if (['RETIRANDO', 'EN RUTA CLIENTE', 'EN CLIENTE', 'EN RUTA RETORNO', 'COLA PUERTO', 'EN RUTA'].indexOf(e) !== -1) return 1;
        if (e === 'REPROGRAMADO') return 2;
        if (e === 'CULMINADO') return 3;
        if (e === 'FALSO FLETE' || e === 'CANCELADO') return 5;
        return 4;
      }
      function tiempo(v) { const d = new Date(v); return isNaN(d.getTime()) ? null : d.getTime(); }
      function distanciaHoy(f) {
        const t = tiempo(f['FECHA DE PROGRAMACION']);
        return t === null ? Infinity : Math.abs(t - Date.now());
      }
      const fechaDesc = (a, b) => (tiempo(b['FECHA DE PROGRAMACION']) || 0) - (tiempo(a['FECHA DE PROGRAMACION']) || 0);
      // Orden elegido por columna (clic en el encabezado): asc → desc → orden por defecto
      const COLS = [
        f => tiempo(f['FECHA DE PROGRAMACION']), f => mayus(f['CLIENTE PARA FACTURACIÓN']), f => mayus(f['CONDUCTOR']), f => mayus(f['PLACA TRACTO']),
        f => mayus(f['BOOKING']), f => tiempo(f['FECHA DE RETIRO']), f => mayus(f['DESTINO 1']), f => mayus(f['PACKING']),
        f => { const d = mayus(f['DESTINO 2']); return d === '-' ? '' : d; }, f => tiempo(f['FECHA DE DEVOLUCION']), f => mayus(f['OBSERVACION']),
        f => esServicioCompleto(f) ? 1 : 0, f => (typeof FormAcarreoDocs !== 'undefined' && FormAcarreoDocs.boton ? String(FormAcarreoDocs.boton(f)).indexOf('Completo') >= 0 ? 1 : 0 : 0), null,
        f => mayus(f['ESTADO']) || 'PROGRAMADO'
      ];
      const oc = self._ordenCol, od = self._ordenDir || 1;
      filas = filas.slice().sort(function (a, b) {
        if (oc !== undefined && oc !== null && COLS[oc]) {
          const va = COLS[oc](a), vb = COLS[oc](b);
          const na = va === null || va === '', nb = vb === null || vb === '';
          if (na !== nb) return na ? 1 : -1; // vacíos siempre al final
          if (!na) {
            const c = (typeof va === 'number' && typeof vb === 'number') ? va - vb : String(va).localeCompare(String(vb), 'es', { numeric: true });
            if (c) return c * od;
          }
          return fechaDesc(a, b);
        }
        const pa = prioridadEstado(a['ESTADO']);
        const pb = prioridadEstado(b['ESTADO']);
        if (pa !== pb) return pa - pb;
        if (pa >= 3) return fechaDesc(a, b);
        const ca = esServicioCompleto(a) ? 1 : 0;
        const cb = esServicioCompleto(b) ? 1 : 0;
        if (ca !== cb) return ca - cb;
        return distanciaHoy(a) - distanciaHoy(b);
      });
      raiz.querySelectorAll('#tablaServicios thead th').forEach(function (th, i) {
        if (!COLS[i]) return;
        th.style.cursor = 'pointer';
        th.title = 'Ordenar (clic: menor a mayor / A→Z, otro clic: mayor a menor / Z→A, otro clic: orden normal)';
        th.dataset.base = th.dataset.base || th.textContent;
        th.textContent = th.dataset.base + (oc === i ? (od === 1 ? ' ▲' : ' ▼') : '');
      });

      const tbody = raiz.querySelector('#tablaServicios tbody');
      paginarFilas(tbody, filas, function (f) {
        const completo = esServicioCompleto(f);
        const tr = document.createElement('tr');
        tr.dataset.fila = f._fila;
        if (self._filaSeleccionada === f._fila) tr.classList.add('seleccionada');
        const reeferSeco = String(f['REEFER O DRY'] || '').trim().toUpperCase() === 'DRY' ? 'SECO' : (f['REEFER O DRY'] || '');
        // Dos datos por celda (valor + fecha/hora debajo) para que la tabla
        // entre completa en pantalla sin barra horizontal.
        const linea = function (a, b) {
          a = String(a || '').trim(); b = String(b || '').trim();
          if (a && b) return a + '<div class="sub">' + b + '</div>';
          return a || (b ? '<div class="sub">' + b + '</div>' : '');
        };
        const d2 = (f['DESTINO 2'] && String(f['DESTINO 2']).trim() !== '-') ? f['DESTINO 2'] : '';
        const estadoTxt = String(f['ESTADO'] || '').trim().toUpperCase();
        const obs = String(f['OBSERVACION'] || '').trim();
        tr.innerHTML = `
          <td>${formatoFecha(f['FECHA DE PROGRAMACION'])}</td>
          <td>${f['CLIENTE PARA FACTURACIÓN'] || ''}</td>
          <td>${f['CONDUCTOR'] || ''}${(function () { try { const t = JSON.parse(String(f['TRAMOS'] || '[]')); return t.length > 1 ? '<div><span class="badge-obs" style="background:#fee2e2;color:#991b1b" title="Hubo cambio de conductor/tracto">' + t.length + ' tramos</span></div>' : ''; } catch (e) { return ''; } })()}</td>
          <td>${linea(f['PLACA TRACTO'], reeferSeco)}</td>
          <td>${f['BOOKING'] || ''}${f['CODIGO SERVICIO'] ? '<div style="font-size:.7rem;color:#64748b">' + f['CODIGO SERVICIO'] + '</div>' : ''}</td>
          <td>${linea([f['CIUDAD DE RETIRO'], f['DEPOSITO DE RETIRO']].filter(Boolean).join(' · '), formatoFechaHora(f['FECHA DE RETIRO'], f['HORA DE RETIRO']))}</td>
          <td>${linea(f['DESTINO 1'], formatoFechaHora(f['FECHA DE POSICIONAMIENTO 1'], f['HORA DE POSICIONAMIENTO 1']))}</td>
          <td>${f['PACKING'] || ''}${(function () { try { const p = JSON.parse(String(f['PUNTOS'] || '[]')); return p.length > 1 ? '<div><span class="badge-obs" style="background:#dcfce7;color:#166534" title="' + p.map(function (x, i) { return (i + 1) + '° ' + String(x.nombre || '').replace(/"/g, ''); }).join(' / ') + '">' + p.length + ' puntos</span></div>' : ''; } catch (e) { return ''; } })()}</td>
          <td>${d2 ? linea(d2, formatoFechaHora(f['FECHA DE POSICIONAMIENTO 2'], f['HORA DE POSICIONAMIENTO 2'])) : '-'}</td>
          <td>${linea(f['DEPOSITO DE DEVOLUCION'], fechaHoraOAviso(f['FECHA DE DEVOLUCION'], f['HORA DE DEVOLUCION']))}</td>
          <td>${obs ? '<span class="badge-obs">' + obs + '</span>' : ''}</td>
          <td style="text-align:center;">${self._soloLectura ? '<span style="font-size:.72rem;color:' + (completo ? '#166534' : '#b45309') + '">' + (completo ? '✓ Completos' : 'Incompletos') + '</span>' :
            '<button type="button" class="btn-datos ' + (completo ? 'dt-ok' : 'dt-pend') + '" title="' + (completo ? 'Datos completos' : 'Faltan datos del servicio') + ' · clic para editar"><span class="dt-punto"></span>✎ Editar datos</button>'}
          </td>
          <td style="text-align:center;">${self._soloLectura ? FormAcarreoDocs.botonVer(f) : FormAcarreoDocs.boton(f)}</td>
          <td style="text-align:center;"><button type="button" class="btn-imprimir-fila" title="Imprimir este servicio" style="cursor:pointer; font-size:15px; border:none; background:transparent; padding:0;">🖨️</button></td>
          <td><span class="badge-estado est-${estadoTxt.replace(/\s+/g, '-').toLowerCase()}">${f['ESTADO'] || ''}</span></td>`;

        const bDat = tr.querySelector('.btn-datos');
        if (bDat) bDat.addEventListener('click', function (ev) {
          ev.stopPropagation();
          FormServicio.abrir(f._fila);
        });

        tr.querySelector('.btn-acarreo').addEventListener('click', function (ev) {
          ev.stopPropagation();
          if (self._soloLectura) FormAcarreoDocs.ver(f);
          else FormAcarreoDocs.abrir(f, function () { cargar(); });
        });

        tr.querySelector('.btn-imprimir-fila').addEventListener('click', function (ev) {
          ev.stopPropagation();
          FormServicio.imprimirDesdeFila(f._fila);
        });

        tr.addEventListener('click', function () {
          tbody.querySelectorAll('tr').forEach(x => x.classList.remove('seleccionada'));
          tr.classList.add('seleccionada');
          self._filaSeleccionada = Number(tr.dataset.fila);
          self._servicioSeleccionado = f;
          if (self._pintarBarra) self._pintarBarra();
        });
        tbody.appendChild(tr);
      }, { mostrar: nuevoOrden ? null : self._filaSeleccionada, reiniciar: nuevoOrden });

      // Si el booking escrito ubica un solo servicio, queda seleccionado.
      if (booking && filas.length === 1) tbody.querySelector('tr').click();
      else {
        // Mantener seleccionado el mismo servicio tras recargar (p. ej. después de cambiar el estado).
        const trSel = self._filaSeleccionada !== null && tbody.querySelector('tr[data-fila="' + self._filaSeleccionada + '"]');
        const enOtraPagina = !trSel && self._filaSeleccionada !== null && filas.find(f => Number(f._fila) === Number(self._filaSeleccionada));
        if (trSel) trSel.click();
        else if (enOtraPagina) { self._servicioSeleccionado = enOtraPagina; if (self._pintarBarra) self._pintarBarra(); }
        else { self._filaSeleccionada = null; self._servicioSeleccionado = null; if (self._pintarBarra) self._pintarBarra(); }
      }
      if (filas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="15" style="text-align:center; color:#64748b; padding:14px;">' +
          (booking ? 'No se encontró ningún servicio con ese booking.' : 'No hay servicios con estos filtros.') + '</td></tr>';
      }
      // Cambiar filtros no cuenta como "datos sin guardar" al cerrar.
      if (typeof _refrescarSnapshotFormulario === 'function') _refrescarSnapshotFormulario();
    }

    ['filtroDesde', 'filtroHasta'].forEach(function (id) {
      raiz.querySelector('#' + id).addEventListener('change', function () { cargar(); });
    });
    raiz.querySelector('#filtroDatos').addEventListener('change', refiltrar);

    let esperaBooking = null;
    raiz.querySelector('#filtroBooking').addEventListener('input', function () {
      clearTimeout(esperaBooking);
      esperaBooking = setTimeout(refiltrar, 250);
    });

    raiz.querySelector('#btnBorrarFiltro').addEventListener('click', function () {
      msEstado.limpiar(); msConductor.limpiar(); msCliente.limpiar(); msPacking.limpiar(); msDestino.limpiar();
      raiz.querySelector('#filtroDesde').value = '';
      raiz.querySelector('#filtroHasta').value = '';
      raiz.querySelector('#filtroDatos').value = '';
      raiz.querySelector('#filtroBooking').value = '';
      cargar();
    });

    async function cambiarEstado(nuevoEstado) {
      if (self._filaSeleccionada === null) {
        mostrarMensaje('Seleccione un servicio para continuar.', 'error');
        return;
      }
      if (nuevoEstado === 'CULMINADO' && self._servicioSeleccionado && !esServicioCompleto(self._servicioSeleccionado)) {
        mostrarMensaje('No se puede marcar como Culminado: el servicio tiene datos incompletos.', 'error');
        return;
      }
      await llamarBackend('cambiarEstadoServicio', { fila: self._filaSeleccionada, nuevoEstado: nuevoEstado });
      cargar();
    }

    // Barra de estado: lista (con confirmación) + botón "Siguiente".
    const FLUJO = ['PROGRAMADO', 'RETIRANDO', 'EN RUTA CLIENTE', 'EN CLIENTE', 'EN RUTA RETORNO', 'COLA PUERTO', 'CULMINADO'];
    const NOMBRE_EST = { 'PROGRAMADO': 'Programado', 'RETIRANDO': 'Retirando', 'EN RUTA CLIENTE': 'En ruta cliente', 'EN CLIENTE': 'En cliente', 'EN RUTA RETORNO': 'En ruta retorno', 'COLA PUERTO': 'Cola puerto', 'CULMINADO': 'Culminado', 'REPROGRAMADO': 'Reprogramado', 'FALSO FLETE': 'Falso flete', 'CANCELADO': 'Cancelado' };
    const selEst = raiz.querySelector('#selEstadoViaje');
    const btnSig = raiz.querySelector('#btnSigEstado');
    const conf = raiz.querySelector('#confEstado');
    const ocultarConf = () => { conf.style.display = 'none'; };
    const estadoSel = (f) => String((f && f['ESTADO']) || '').trim().toUpperCase() || 'PROGRAMADO';
    self._pintarBarra = function () {
      const f = self._servicioSeleccionado;
      ocultarConf();
      const hay = self._filaSeleccionada !== null && !!f;
      selEst.disabled = !hay;
      raiz.querySelectorAll('.acc-serv').forEach(b => { b.disabled = !hay; });
      const info = raiz.querySelector('#acarreoSel');
      if (!hay) {
        selEst.value = ''; btnSig.disabled = true; btnSig.textContent = 'Siguiente ➜';
        info.textContent = 'Ningún servicio seleccionado. Haz clic en una fila.';
        return;
      }
      const est = estadoSel(f);
      selEst.value = NOMBRE_EST[est] ? est : '';
      const i = FLUJO.indexOf(est);
      const sig = (i >= 0 && i < FLUJO.length - 1) ? FLUJO[i + 1] : (est === 'REPROGRAMADO' ? 'PROGRAMADO' : '');
      btnSig.disabled = !sig;
      btnSig.dataset.estado = sig;
      btnSig.textContent = sig ? 'Siguiente: ' + NOMBRE_EST[sig] + ' ➜' : 'Siguiente ➜';
      info.innerHTML = 'Servicio seleccionado: <b>' + esc(f['CODIGO SERVICIO'] || ('fila ' + self._filaSeleccionada)) + '</b> · ' +
        esc(f['CONDUCTOR'] || '') + ' · ' + esc(f['PLACA TRACTO'] || '') + ' · estado actual <b>' + esc(NOMBRE_EST[est] || est || '-') + '</b>';
    };
    btnSig.addEventListener('click', function () { if (btnSig.dataset.estado) cambiarEstado(btnSig.dataset.estado); });
    selEst.addEventListener('change', function () {
      const f = self._servicioSeleccionado;
      const nuevo = selEst.value, actual = estadoSel(f);
      if (!nuevo || nuevo === actual) { ocultarConf(); return; }
      raiz.querySelector('#confEstadoTxt').innerHTML = (nuevo === 'CANCELADO' ? '⚠️ ¿<b>Cancelar el viaje</b>?' : '¿Cambiar a <b>' + esc(NOMBRE_EST[nuevo]) + '</b>?');
      conf.style.display = 'inline-flex';
    });
    raiz.querySelector('#confEstadoSi').addEventListener('click', function () { const n = selEst.value; ocultarConf(); self._pintarBarra(); cambiarEstado(n); });
    raiz.querySelector('#confEstadoNo').addEventListener('click', function () { ocultarConf(); self._pintarBarra(); });
    self._pintarBarra();

    // v107: borrar servicio completo (solo MAESTRO).
    const esMaestroAc = typeof Sesion !== 'undefined' && Sesion.datos && (Sesion.datos() || {}).rol === 'MAESTRO';
    if (esMaestroAc) raiz.querySelector('#btnBorrarServicio').style.display = '';
    raiz.querySelector('#btnBorrarServicio').addEventListener('click', async function () {
      const f = self._servicioSeleccionado;
      if (self._filaSeleccionada === null || !f) { mostrarMensaje('Seleccione un servicio para continuar.', 'error'); return; }
      const btnB = this; btnB.disabled = true;
      let info;
      try { info = await llamarBackend('borrarServicioInfo', { fila: f._fila, codigo: f['CODIGO SERVICIO'] || '' }); } finally { btnB.disabled = false; }
      if (!info || !info.ok) { mostrarMensaje((info && info.mensaje) || 'No se pudo revisar el servicio.', 'error'); return; }
      const clave = info.codigo || ('FILA ' + f._fila);
      const lista = (info.items || []).map(x => '<li>' + esc(x.etiqueta) + ': <b>' + x.cantidad + '</b></li>').join('');
      const bloq = (info.bloqueos || []).length;
      const velo = document.createElement('div');
      velo.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px';
      velo.innerHTML = `
        <div style="background:#fff;border-radius:14px;max-width:540px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.3)">
          <div style="background:#7f1d1d;color:#fff;padding:12px 16px;border-radius:14px 14px 0 0;display:flex;justify-content:space-between;align-items:center">
            <b>🗑 Borrar servicio</b><button type="button" id="bsX" style="background:none;border:0;color:#fff;font-size:20px;cursor:pointer">×</button></div>
          <div style="padding:14px 16px;font-size:.88rem;color:#334155">
            <div style="background:#f1f5f9;border-radius:9px;padding:8px 10px;display:flex;flex-wrap:wrap;gap:4px 14px">
              <span>Código: <b>${esc(info.codigo || '-')}</b></span><span>Booking: <b>${esc(info.booking)}</b></span><span>Contenedor: <b>${esc(info.contenedor)}</b></span>
              <span>Cliente: <b>${esc(info.cliente)}</b></span><span>Conductor: <b>${esc(info.conductor)}</b></span><span>Estado: <b>${esc(info.estado || 'PROGRAMADO')}</b></span>
            </div>
            ${bloq
              ? '<div style="margin-top:10px;background:#fee2e2;color:#991b1b;border-radius:9px;padding:9px 11px"><b>No se puede borrar:</b><ul style="margin:4px 0 0 18px;padding:0">' + info.bloqueos.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>Primero anule la factura o reabra la liquidación.</div>'
              : `<div style="margin-top:10px">Se borrará el servicio y además:</div><ul style="margin:4px 0 0 18px;padding:0">${lista}</ul>
                 <div style="margin-top:8px;font-size:.8rem;color:#64748b">Queda una copia completa en la hoja SERVICIOS_BORRADOS (con enlace al respaldo en Drive). Los documentos del acarreo van a la papelera de Drive (30 días).</div>
                 <div class="campo" style="margin-top:10px"><label>Motivo del borrado</label><input id="bsMotivo" autocomplete="off" placeholder="Ej. Servicio registrado por error / duplicado"></div>
                 <div class="campo"><label>Para confirmar escriba el código: <b>${esc(clave)}</b></label><input id="bsConf" autocomplete="off" style="text-transform:uppercase"></div>`}
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
              <button type="button" class="boton-secundario" id="bsCancelar">${bloq ? 'Cerrar' : 'Cancelar'}</button>
              ${bloq ? '' : '<button type="button" class="boton-peligro" id="bsBorrar" disabled style="background:#7f1d1d">Borrar definitivamente</button>'}
            </div>
          </div>
        </div>`;
      document.body.appendChild(velo);
      const q = id => velo.querySelector('#' + id);
      const cerrarB = () => velo.remove();
      q('bsX').addEventListener('click', cerrarB); q('bsCancelar').addEventListener('click', cerrarB);
      if (bloq) return;
      const revisar = () => { q('bsBorrar').disabled = !(q('bsMotivo').value.trim() && q('bsConf').value.trim().toUpperCase() === clave.toUpperCase()); };
      q('bsMotivo').addEventListener('input', revisar); q('bsConf').addEventListener('input', revisar);
      q('bsBorrar').addEventListener('click', async function () {
        const b = this; b.disabled = true; b.textContent = 'Borrando…';
        try {
          const r = await llamarBackend('borrarServicio', { fila: f._fila, codigo: f['CODIGO SERVICIO'] || '', confirmacion: q('bsConf').value.trim(), motivo: q('bsMotivo').value.trim() });
          if (!r || !r.ok) throw new Error((r && r.mensaje) || 'No se pudo borrar.');
          cerrarB();
          self._filaSeleccionada = null; self._servicioSeleccionado = null;
          mostrarMensaje(r.mensaje, 'exito');
          cargar();
        } catch (e) {
          mostrarMensaje(e.message || String(e), 'error');
          b.textContent = 'Borrar definitivamente'; revisar();
        }
      });
    });

    // v137: QR de combustible Repsol del servicio (ver / subir imagen).
    raiz.querySelector('#btnQrComb').addEventListener('click', async function () {
      const f = self._servicioSeleccionado;
      if (self._filaSeleccionada === null || !f) { mostrarMensaje('Seleccione un servicio para continuar.', 'error'); return; }
      const codigo = String(f['CODIGO SERVICIO'] || '').trim();
      if (!codigo) { mostrarMensaje('El servicio no tiene código.', 'error'); return; }
      const velo = document.createElement('div');
      velo.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px';
      velo.innerHTML = '<div style="background:#fff;border-radius:14px;max-width:460px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.25)">' +
        '<div style="background:#1c3a5e;color:#fff;padding:12px 16px;border-radius:14px 14px 0 0;display:flex;justify-content:space-between;align-items:center"><b>⛽ QR combustible · ' + esc(codigo) + '</b><button type="button" id="qrX" style="background:none;border:0;color:#fff;font-size:20px;cursor:pointer">×</button></div>' +
        '<div style="padding:14px 16px"><div style="font-size:.85rem;color:#334155">' + esc(f['CONDUCTOR'] || '') + ' · ' + esc(f['PLACA TRACTO'] || '') + '</div>' +
        '<div id="qrVista" style="text-align:center;margin:12px 0;color:#64748b">Cargando…</div>' +
        '<label style="font-weight:700;font-size:.85rem">Subir / reemplazar QR</label>' +
        '<div id="qrPegar" tabindex="0" style="margin:6px 0;border:2px dashed #94a3b8;border-radius:10px;padding:14px;text-align:center;color:#475569;cursor:text;outline:none;background:#f8fafc">📋 Haz clic aquí y pega la imagen del QR (Ctrl+V)</div>' +
        '<div style="font-size:.75rem;color:#64748b">o elige un archivo: <input type="file" id="qrArch" accept="image/*" style="font-size:.75rem"></div>' +
        '<div style="display:flex;gap:8px;margin-top:8px"><input id="qrTarj" placeholder="N° tarjeta (opcional)" style="flex:1;padding:6px;border:1px solid #cbd5e1;border-radius:8px"><input id="qrVig" placeholder="Vigente hasta dd/mm/aaaa" style="flex:1;padding:6px;border:1px solid #cbd5e1;border-radius:8px"></div>' +
        '<button type="button" id="qrSub" class="boton-primario" style="margin-top:10px;width:100%">Guardar QR</button>' +
        '<div style="font-size:.75rem;color:#64748b;margin-top:6px">El conductor lo ve en su app → "Mi servicio y QR".</div></div></div>';
      document.body.appendChild(velo);
      const cerrar = () => velo.remove();
      velo.querySelector('#qrX').addEventListener('click', cerrar);
      const vista = velo.querySelector('#qrVista');
      try {
        const q = await llamarBackend('qrVer', { codigo: codigo });
        vista.innerHTML = (q && q.ok && q.dataUrl) ? '<img src="' + q.dataUrl + '" style="width:240px;max-width:100%"><div style="font-size:.85rem">Tarjeta ' + esc(q.tarjeta || '') + ' · generado ' + esc(q.generado || '') + ' · vence ' + esc(q.vigencia || '') + '</div>' : 'Este servicio aún no tiene QR.';
      } catch (e) { vista.textContent = 'Este servicio aún no tiene QR.'; }
      const hoy = new Date(); const dd = String(hoy.getDate()).padStart(2, '0') + '/' + String(hoy.getMonth() + 1).padStart(2, '0') + '/' + hoy.getFullYear();
      velo.querySelector('#qrVig').value = dd;
      const zona = velo.querySelector('#qrPegar');
      let qrDataUrl = '';
      const leer = (file) => new Promise((ok, mal) => { const rd = new FileReader(); rd.onload = () => ok(rd.result); rd.onerror = mal; rd.readAsDataURL(file); });
      const ponerImagen = async (file) => {
        if (!file || !/^image\//.test(file.type)) { mostrarMensaje('Lo pegado no es una imagen.', 'error'); return; }
        qrDataUrl = await leer(file);
        zona.style.borderColor = '#16a34a'; zona.style.background = '#f0fdf4';
        zona.innerHTML = '<img src="' + qrDataUrl + '" style="width:200px;max-width:100%"><div style="font-size:.8rem;color:#166534;margin-top:4px">✓ Imagen lista. Pulsa "Guardar QR" (o pega otra para cambiarla).</div>';
      };
      zona.addEventListener('click', () => zona.focus());
      zona.addEventListener('paste', async (ev) => {
        ev.preventDefault();
        const it = [...((ev.clipboardData && ev.clipboardData.items) || [])].find(x => x.kind === 'file' && /^image\//.test(x.type));
        if (!it) { mostrarMensaje('No hay una imagen copiada. Copia el QR (o haz una captura con Win+Shift+S) y vuelve a pegar.', 'error'); return; }
        await ponerImagen(it.getAsFile());
      });
      velo.querySelector('#qrArch').addEventListener('change', async function () { if (this.files[0]) await ponerImagen(this.files[0]); });
      setTimeout(() => zona.focus(), 50);
      velo.querySelector('#qrSub').addEventListener('click', async function () {
        const dataUrl = qrDataUrl;
        if (!dataUrl) { mostrarMensaje('Pega la imagen del QR o elige un archivo.', 'error'); return; }
        this.disabled = true;
        const r = await llamarBackend('qrGuardar', { codigo: codigo, placa: f['PLACA TRACTO'] || '', tarjeta: velo.querySelector('#qrTarj').value.trim(), generado: dd, vigencia: velo.querySelector('#qrVig').value.trim() || dd, dataUrl: dataUrl });
        this.disabled = false;
        if (!r || !r.ok) { mostrarMensaje((r && r.mensaje) || 'No se pudo guardar el QR.', 'error'); return; }
        mostrarMensaje(r.mensaje, 'exito'); cerrar();
      });
    });

    // v106: reprogramar el posicionamiento (nueva cita + cobro de la reprogramación).
    raiz.querySelector('#btnReprogPos').addEventListener('click', function () {
      const f = self._servicioSeleccionado;
      if (self._filaSeleccionada === null || !f) { mostrarMensaje('Seleccione un servicio para continuar.', 'error'); return; }
      const est = estadoDe(f);
      if (est === 'CANCELADO') { mostrarMensaje('El servicio está CANCELADO: no se puede reprogramar.', 'error'); return; }
      let hist = [];
      try { hist = JSON.parse(String(f['REPROGRAMACIONES'] || '[]')) || []; } catch (e) { hist = []; }
      const histHtml = hist.length
        ? '<div style="margin-top:10px;font-size:.78rem"><b style="color:#1c3a5e">Reprogramaciones anteriores</b>' + hist.map(h =>
          '<div style="border-top:1px dashed #e2e8f0;padding:4px 0">' + esc(h.antes || '-') + ' → <b>' + esc(h.despues) + '</b> · ' + esc(h.motivo) +
          (h.tarifa > 0 ? ' · cobro ' + esc(h.moneda) + ' ' + Number(h.tarifa).toFixed(2) : ' · sin cobro') + ' <span style="color:#94a3b8">(' + esc(h.por || '') + ' ' + esc(h.fecha || '') + ')</span></div>').join('') + '</div>'
        : '';
      const velo = document.createElement('div');
      velo.className = 'ac-velo';
      velo.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px';
      velo.innerHTML = `
        <div style="background:#fff;border-radius:14px;max-width:560px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.25)">
          <div style="background:#1c3a5e;color:#fff;padding:12px 16px;border-radius:14px 14px 0 0;display:flex;justify-content:space-between;align-items:center">
            <b>📅 Reprogramar posicionamiento</b><button type="button" id="rpX" style="background:none;border:0;color:#fff;font-size:20px;cursor:pointer">×</button></div>
          <div style="padding:14px 16px">
            <div style="background:#f1f5f9;border-radius:9px;padding:8px 10px;font-size:.82rem;color:#334155;display:flex;flex-wrap:wrap;gap:4px 14px">
              <span>Cliente: <b>${esc(f['CLIENTE PARA FACTURACIÓN'] || '')}</b></span><span>Booking: <b>${esc(f['BOOKING'] || '')}</b></span>
              <span>Código: <b>${esc(f['CODIGO SERVICIO'] || '')}</b></span><span>Destino: <b>${esc(f['DESTINO 1'] || '')}</b></span>
            </div>
            <div style="display:flex;justify-content:space-between;background:#eef4fb;border-radius:8px;padding:7px 10px;margin-top:10px;font-size:.85rem">
              <span>Cita actual de posicionamiento</span><b>${esc(formatoFechaHora(f['FECHA DE POSICIONAMIENTO 1'], f['HORA DE POSICIONAMIENTO 1']) || 'Sin dato')}</b></div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px">
              <div class="campo" style="grid-column:1/-1"><label>Nueva cita de posicionamiento (fecha y hora)</label><input type="datetime-local" id="rpNueva"></div>
              <div class="campo" style="grid-column:1/-1"><label>Motivo</label><input id="rpMotivo" list="rpMotivos" autocomplete="off" placeholder="Ej. Cliente indicó cargar al día siguiente">
                <datalist id="rpMotivos"><option value="CLIENTE INDICÓ CARGAR AL DÍA SIGUIENTE"><option value="PLANTA SIN CARGA LISTA"><option value="CAMBIO DE HORARIO DEL CLIENTE"><option value="CONTENEDOR DETENIDO EN PLANTA"></datalist></div>
              <div class="campo"><label>Tarifa de la reprogramación (con IGV)</label><input type="number" id="rpTarifa" min="0" step="0.01" placeholder="0.00"></div>
              <div class="campo"><label>Moneda</label><select id="rpMoneda"><option value="$">Dólares ($)</option><option value="S/">Soles (S/)</option></select></div>
            </div>
            <div style="font-size:.78rem;color:#64748b;margin-top:6px">Se cambia la cita del servicio y se crea el sobrecosto <b>REPROGRAMACIÓN</b> con esta tarifa, listo en Facturar.</div>
            ${histHtml}
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px">
              <button type="button" class="boton-secundario" id="rpCancelar">Cancelar</button>
              <button type="button" class="boton-primario" id="rpGrabar">Reprogramar</button>
            </div>
          </div>
        </div>`;
      document.body.appendChild(velo);
      const q = id => velo.querySelector('#' + id);
      const cerrarRp = () => velo.remove();
      q('rpX').addEventListener('click', cerrarRp); q('rpCancelar').addEventListener('click', cerrarRp);
      q('rpGrabar').addEventListener('click', async function () {
        const v = q('rpNueva').value, motivo = q('rpMotivo').value.trim(), tarifa = Number(q('rpTarifa').value) || 0;
        if (!v) { mostrarMensaje('Ingrese la nueva fecha y hora de posicionamiento.', 'error'); return; }
        if (!motivo) { mostrarMensaje('Ingrese el motivo de la reprogramación.', 'error'); return; }
        if (!(tarifa > 0)) { mostrarMensaje('Ingrese la tarifa de la reprogramación.', 'error'); return; }
        const p = v.split('T');
        const btn = this; btn.disabled = true; btn.textContent = 'Guardando…';
        try {
          const r = await llamarBackend('reprogramarPosicionamiento', {
            fila: f._fila, codigo: f['CODIGO SERVICIO'] || '', fecha: p[0].split('-').reverse().join('/'), hora: (p[1] || '').slice(0, 5),
            motivo: motivo.toUpperCase(), tarifa: tarifa, moneda: q('rpMoneda').value
          });
          if (!r || !r.ok) throw new Error((r && r.mensaje) || 'No se pudo reprogramar.');
          cerrarRp();
          mostrarMensaje(r.mensaje, r.parcial ? 'info' : 'exito');
          cargar();
        } catch (e) {
          mostrarMensaje(e.message || String(e), 'error');
          btn.disabled = false; btn.textContent = 'Reprogramar';
        }
      });
    });

    // v120: cambio de conductor/tracto en el mismo viaje y liquidación por tramos.
    raiz.querySelector('#btnCambioCond').addEventListener('click', function () {
      const f = self._servicioSeleccionado;
      if (self._filaSeleccionada === null || !f) { mostrarMensaje('Seleccione un servicio para continuar.', 'error'); return; }
      if (estadoDe(f) === 'CANCELADO') { mostrarMensaje('El servicio está CANCELADO.', 'error'); return; }
      FormTramos.abrirCambio(f, self._filasCache || [], function () { cargar(); });
    });
    raiz.querySelector('#btnTramos').addEventListener('click', function () {
      const f = self._servicioSeleccionado;
      if (self._filaSeleccionada === null || !f) { mostrarMensaje('Seleccione un servicio para continuar.', 'error'); return; }
      FormTramos.abrir(f);
    });

    // v147: link público con los documentos de una o varias reservas (vence en 2 días).
    raiz.querySelector('#btnLinkDocs').addEventListener('click', function () {
      const f = self._servicioSeleccionado;
      if (self._filaSeleccionada === null || !f) { mostrarMensaje('Seleccione un servicio para continuar.', 'error'); return; }
      const cod0 = String(f['CODIGO SERVICIO'] || '').trim().toUpperCase();
      const todos = (self._filasCache || []).filter(x => String(x['CODIGO SERVICIO'] || '').trim());
      const elegidos = {}; if (cod0) elegidos[cod0] = 1;
      const velo = document.createElement('div');
      velo.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:3000;display:flex;align-items:center;justify-content:center;padding:16px';
      velo.innerHTML = '<div style="background:#fff;border-radius:14px;max-width:620px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.25)">' +
        '<div style="background:#1c3a5e;color:#fff;padding:12px 16px;border-radius:14px 14px 0 0;display:flex;justify-content:space-between;align-items:center"><b>🔗 Link de documentos para el cliente</b><button type="button" id="ldX" style="background:none;border:0;color:#fff;font-size:20px;cursor:pointer">×</button></div>' +
        '<div style="padding:14px 16px" id="ldCuerpo">' +
        '<div style="font-size:.85rem;color:#334155;margin-bottom:6px">Marque las reservas. El cliente verá: <b>conductor</b> (DNI, licencia, antecedentes penales y policiales, SCTR, foto), <b>tracto</b> y <b>carreta</b> (todos sus documentos). El link vence en <b>2 días</b>.</div>' +
        '<input id="ldBus" placeholder="Buscar por BK, código, conductor o placa" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:8px;margin-bottom:6px">' +
        '<div id="ldLista" style="max-height:300px;overflow:auto;border:1px solid #e2e8f0;border-radius:8px"></div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><span id="ldCnt" style="font-size:.85rem;color:#475569"></span><button type="button" id="ldGen" class="boton-primario">Generar link</button></div>' +
        '</div></div>';
      document.body.appendChild(velo);
      const cerrar = () => velo.remove();
      velo.querySelector('#ldX').addEventListener('click', cerrar);
      const lista = velo.querySelector('#ldLista'), bus = velo.querySelector('#ldBus');
      const pintar = () => {
        const t = bus.value.trim().toUpperCase();
        const vis = todos.filter(x => elegidos[String(x['CODIGO SERVICIO']).trim().toUpperCase()] ||
          (t && [x['BOOKING'], x['CODIGO SERVICIO'], x['CONDUCTOR'], x['PLACA TRACTO'], x['PLACA CARRETA'], x['N° CONTENEDOR']].join(' ').toUpperCase().indexOf(t) !== -1)).slice(0, 60);
        lista.innerHTML = vis.length ? vis.map(x => { const c = String(x['CODIGO SERVICIO']).trim().toUpperCase();
          return '<label style="display:flex;gap:8px;align-items:center;padding:6px 8px;border-bottom:1px solid #f1f5f9;cursor:pointer;font-size:.83rem;margin:0;font-weight:400"><input type="checkbox" data-c="' + esc(c) + '"' + (elegidos[c] ? ' checked' : '') + ' style="width:auto;margin:0"><span><b>' + esc(x['BOOKING'] || '-') + '</b> · ' + esc(c) + '<br><span style="color:#64748b">' + esc(x['CONDUCTOR'] || '') + ' · ' + esc(x['PLACA TRACTO'] || '') + ' / ' + esc(x['PLACA CARRETA'] || '') + ' · ' + esc(estadoDe(x)) + '</span></span></label>'; }).join('')
          : '<div style="padding:10px;color:#64748b;font-size:.83rem">Escriba arriba para agregar otra reserva.</div>';
        velo.querySelector('#ldCnt').textContent = Object.keys(elegidos).length + ' reserva(s) marcada(s)';
      };
      lista.addEventListener('change', ev => { const c = ev.target.dataset.c; if (!c) return; if (ev.target.checked) elegidos[c] = 1; else delete elegidos[c]; velo.querySelector('#ldCnt').textContent = Object.keys(elegidos).length + ' reserva(s) marcada(s)'; });
      bus.addEventListener('input', pintar);
      pintar();
      velo.querySelector('#ldGen').addEventListener('click', async function () {
        const cods = Object.keys(elegidos);
        if (!cods.length) { mostrarMensaje('Marque al menos una reserva.', 'error'); return; }
        this.disabled = true; this.textContent = 'Generando…';
        const r = await llamarBackend('docLinkCrear', { codigos: cods });
        if (!r || !r.ok) { this.disabled = false; this.textContent = 'Generar link'; mostrarMensaje((r && r.mensaje) || 'No se pudo generar el link.', 'error'); return; }
        const url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'docs.html?t=' + r.token;
        const bks = (r.bookings || []).join(' / ');
        const wsp = 'Buenas, le comparto la documentación del conductor, tracto y carreta de ' + ((r.bookings || []).length > 1 ? 'las reservas ' : 'la reserva ') + bks + ':\n' + url + '\n(Link válido hasta el ' + r.vence + ')\nTransportes SSI S.A.C.';
        const copiar = async (txt, btn) => { try { await navigator.clipboard.writeText(txt); const o = btn.textContent; btn.textContent = '✓ Copiado'; setTimeout(() => { btn.textContent = o; }, 1500); } catch (e) { prompt('Copie el texto:', txt); } };
        velo.querySelector('#ldCuerpo').innerHTML =
          '<div style="font-size:.9rem;margin-bottom:6px">Link generado para <b>' + esc(bks) + '</b> · válido hasta el <b>' + esc(r.vence) + '</b></div>' +
          '<input id="ldUrl" readonly value="' + esc(url) + '" style="width:100%;padding:7px;border:1px solid #cbd5e1;border-radius:8px;font-size:.8rem">' +
          '<textarea id="ldWsp" readonly rows="5" style="width:100%;margin-top:8px;padding:7px;border:1px solid #cbd5e1;border-radius:8px;font-size:.8rem">' + esc(wsp) + '</textarea>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">' +
          '<button type="button" class="boton-primario" id="ldCopW">📋 Copiar para WhatsApp</button>' +
          '<button type="button" class="boton-secundario" id="ldCopL">Copiar solo el link</button>' +
          '<button type="button" class="boton-secundario" id="ldAbrir">Ver como el cliente</button>' +
          '<button type="button" class="boton-secundario" id="ldAnular" style="color:#b91c1c">Anular link</button></div>';
        velo.querySelector('#ldCopW').addEventListener('click', function () { copiar(wsp, this); });
        velo.querySelector('#ldCopL').addEventListener('click', function () { copiar(url, this); });
        velo.querySelector('#ldAbrir').addEventListener('click', () => window.open(url, '_blank'));
        velo.querySelector('#ldAnular').addEventListener('click', async function () {
          if (!confirm('¿Anular este link? El cliente ya no podrá ver los documentos.')) return;
          const a = await llamarBackend('docLinkAnular', { token: r.token });
          if (a && a.ok) { mostrarMensaje('Link anulado.', 'exito'); cerrar(); } else mostrarMensaje((a && a.mensaje) || 'No se pudo anular.', 'error');
        });
      });
    });

    raiz.querySelector('#btnCancelarSelServicio').addEventListener('click', cerrarPanel);

    cargar();
  }
};

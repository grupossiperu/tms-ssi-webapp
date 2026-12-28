/**
 * forms/estadoResultados.js
 * -------------------------------------------------------------------------
 * Pestaña "Estado de resultados" del módulo Resultados (usa la sesión ya
 * iniciada). Últimos 12 meses en columnas, con filtros por cliente, placa,
 * conductor y destino, gráfico de tendencia y rentabilidad agrupada por
 * unidad / cliente / conductor / destino. Exporta a Excel (CSV).
 *
 * Ingresos: servicios CULMINADOS y FALSO FLETE (tarifa 1 + tarifa 2) por
 * fecha del servicio, más sobrecostos. Los dólares se pasan a soles con el
 * tipo de cambio de la fecha (o el más cercano anterior).
 * Costos: gastos de viaje, combustible (inicial y recargas) y depósitos
 * adicionales del CONSOLIDADO; mantenimiento (costo de taller de
 * MT_MANTENIMIENTO, solo se reparte por placa).
 *
 * 28/12/2026 Dashboard arriba: vendido, facturado, sobrecostos, gasto, costo
 * y utilidad del mes elegido o de 12 meses, con el detalle de cada gasto.
 * Regla de costos (28/12/2026, definida por Adrián). Todo queda sin IGV:
 *   COSTO  = petróleo y peaje: solo la base imponible (monto / 1.18). El 18%
 *            restante no es costo, va a la cuenta de impuestos (crédito de IGV).
 *   GASTO  = monto completo: peaje S.D.C.F., peaje adicional, viáticos, cochera,
 *            llantas, lavado, otros y todos los bonos del conductor.
 *   Costos variables = costo + gasto.
 *   Costos fijos = planilla, local, energía, etc., importados de un Excel.
 *   Utilidad bruta = vendido + sobrecostos - variables - mantenimiento.
 *   Utilidad final = utilidad bruta - costos fijos.
 *   La balanza no cuenta: se refactura al cliente.
 *   Los depósitos adicionales se reparten por motivo (llantas, viático, lavado,
 *   peajes, otros...). Pagan gastos que ya están en su concepto del consolidado,
 *   así que no se suman otra vez; si el concepto está en cero, sí se agregan.
 * Los costos fijos se guardan en el servidor (hoja COSTOS_FIJOS, backend v149).
 * Combustible: solo cuenta el REAL, el de las notas de venta que se registran en el
 *   consolidado ("Recargas en ruta"). El "petróleo inicial" es el estimado de
 *   Registrar servicio y no se suma. Si un viaje no tiene nota de venta se avisa.
 *   Excepción: los viajes históricos anteriores a REAL_DESDE cargados del Excel sin
 *   nota de venta usan los galones que trae su consolidado (es su único dato).
 * Backend: resultadosEstado({token}) y consolidadoExportar (separa S.D.C.F., peaje adicional y balanza),
 *          listarDepositosAdicionales, costosFijosListar y costosFijosGuardar.
 * -------------------------------------------------------------------------
 */
const FormEstadoResultados = {

  _datos: null,
  _token: null,
  _grafico: null,

  LINEAS: [
    { k: 'tit', t: 'INGRESOS' },
    { k: 'fletes', t: 'Fletes (tarifa base)' },
    { k: 'adicDestinos', t: 'Destinos adicionales' },
    { k: 'vendido', t: 'Total vendido (viajes)', total: true },
    { k: 'sobrecostos', t: 'Sobrecostos (sin IGV)' },
    { k: 'ingresos', t: 'Total ingresos', total: true },
    { k: 'tit', t: 'COSTOS VARIABLES · COSTO (BASE IMPONIBLE, SIN IGV)' },
    { k: 'recargas', t: 'Combustible real (notas de venta)' },
    { k: 'petroleoInicial', t: 'Combustible histórico jun–set (Excel, sin nota de venta)', siHay: true },
    { k: 'peaje', t: 'Peaje' },
    { k: 'costo', t: 'Total costo', total: true },
    { k: 'tit', t: 'COSTOS VARIABLES · GASTO (MONTO COMPLETO)' },
    { k: 'peajeSdcf', t: 'Peaje S.D.C.F.' },
    { k: 'peajeAdic', t: 'Peaje adicional' },
    { k: 'viatico', t: 'Viáticos' },
    { k: 'cochera', t: 'Cochera' },
    { k: 'llanta', t: 'Llantas' },
    { k: 'lavado', t: 'Lavado' },
    { k: 'otros', t: 'Otros' },
    { k: 'bonos', t: 'Bonos (bono + dominical + feriado)' },
    { k: 'gasto', t: 'Total gasto', total: true },
    { k: 'variables', t: 'TOTAL COSTOS VARIABLES', total: true },
    { k: 'mantenimiento', t: 'Mantenimiento (talleres y servicios)' },
    { k: 'utilidad', t: 'UTILIDAD BRUTA (antes de costos fijos)', total: true, fuerte: true },
    { k: 'margen', t: 'Margen bruto %', pct: true },
    { k: 'tit', t: 'COSTOS FIJOS' },
    { k: 'fijos', t: 'Total costos fijos (Excel importado)' },
    { k: 'utilFinal', t: 'UTILIDAD DESPUÉS DE COSTOS FIJOS', total: true, fuerte: true },
    { k: 'margenFinal', t: 'Margen final %', pct: true },
    { k: 'tit', t: 'INDICADORES' },
    { k: 'viajes', t: 'Viajes (culminados + falsos fletes)', cant: true },
    { k: 'sinCons', t: 'Viajes sin consolidado (costos pendientes)', cant: true },
    { k: 'nSinReal', t: 'Viajes sin combustible real (no se contó)', cant: true, siHay: true },
    { k: 'utilViaje', t: 'Utilidad bruta por viaje' },
    { k: 'tit', t: 'FACTURACIÓN (SIN IGV)' },
    { k: 'facturado', t: 'Facturado de viajes' },
    { k: 'scFacturado', t: 'Facturado de sobrecostos' },
    { k: 'totFacturado', t: 'Total facturado', total: true },
    { k: 'porFacturar', t: 'Viajes por facturar' },
    { k: 'scPorFacturar', t: 'Sobrecostos por facturar' },
    { k: 'tit', t: 'IMPUESTOS (IGV, REFERENCIAL)' },
    { k: 'igvVentas', t: 'IGV de lo facturado' },
    { k: 'igvPetroleo', t: 'IGV del petróleo' },
    { k: 'igvPeaje', t: 'IGV del peaje' },
    { k: 'igvFijos', t: 'IGV de costos fijos con factura' },
    { k: 'igvNeto', t: 'IGV de ventas menos IGV de compras', total: true },
    { k: 'tit', t: 'DEPÓSITOS ADICIONALES POR MOTIVO (YA ESTÁN EN SU CONCEPTO)' },
    { k: 'ad_LLANTAS', t: 'Llantas', siHay: true },
    { k: 'ad_VIATICO', t: 'Viático', siHay: true },
    { k: 'ad_LAVADO', t: 'Lavado', siHay: true },
    { k: 'ad_PEAJES', t: 'Mal cuadre de peajes', siHay: true },
    { k: 'ad_COMBUSTIBLE', t: 'Combustible', siHay: true },
    { k: 'ad_POLICIA', t: 'Policía / control', siHay: true },
    { k: 'ad_MECANICO', t: 'Mecánico', siHay: true },
    { k: 'ad_COMPRA', t: 'Compra', siHay: true },
    { k: 'ad_OTROS', t: 'Otros', siHay: true },
    { k: 'ad_SINMOTIVO', t: 'Sin motivo', siHay: true },
    { k: 'adicionales', t: 'Total depósitos adicionales', total: true },
    { k: 'tit', t: 'SE REFACTURA AL CLIENTE' },
    { k: 'balanza', t: 'Balanza' }
  ],
  // Cuadro de costos variables del dashboard. igv: campo con el impuesto que se separa.
  VARIABLES: [
    { t: 'Petróleo', v: o => o.petroleoInicial + o.recargas, igv: o => o.igvPetroleo, costo: true },
    { t: 'Peaje', v: o => o.peaje, igv: o => o.igvPeaje, costo: true },
    { t: 'Peaje S.D.C.F.', v: o => o.peajeSdcf },
    { t: 'Peaje adicional', v: o => o.peajeAdic },
    { t: 'Viáticos', v: o => o.viatico },
    { t: 'Cochera', v: o => o.cochera },
    { t: 'Llantas', v: o => o.llanta },
    { t: 'Lavado', v: o => o.lavado },
    { t: 'Otros', v: o => o.otros },
    { t: 'Bonos de conductores', v: o => o.bonos }
  ],
  IGV: 1.18,
  // Motivo del depósito adicional -> conceptos del consolidado donde ya se registra (el primero recibe lo que falte)
  AD_CONCEPTO: { LLANTAS: ['llanta'], VIATICO: ['viatico'], LAVADO: ['lavado', 'otros'], PEAJES: ['otros', 'peajeFactura', 'peajeSdcf', 'peajeAdic'],
    COMBUSTIBLE: ['otros', 'recargas', 'petroleoInicial'], POLICIA: ['otros'], MECANICO: ['otros', 'llanta'], COMPRA: ['otros'], OTROS: ['otros'] },
  AD_DONDE: { LLANTAS: 'en Llantas', VIATICO: 'en Viáticos', LAVADO: 'en Lavado u Otros', PEAJES: 'en Peaje', COMBUSTIBLE: 'en Petróleo' },
  CLAVE_FIJOS: 'tms_costos_fijos_v1',
  REAL_DESDE: '2026-10-01',
  COSTO: ['petroleoInicial', 'recargas', 'peaje'],
  GASTO: ['peajeSdcf', 'peajeAdic', 'viatico', 'cochera', 'llanta', 'lavado', 'otros', 'bonos'],
  MESES: ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'],

  mostrar: async function (cont, token) {
    const self = this;
    if (cont.dataset.listo === '1' && self._datos) return;
    self._token = token;
    cont.innerHTML = '<div class="res-vacio">Cargando estado de resultados…</div>';
    const nada = function () { return null; };
    const [r, cons, dep, fij] = await Promise.all([
      llamarBackend('resultadosEstado', { token: token }),
      llamarBackend('consolidadoExportar', {}).catch(nada),
      llamarBackend('listarDepositosAdicionales', {}).catch(nada),
      llamarBackend('costosFijosListar', {}).catch(nada)
    ]);
    if (!r || !r.ok) { cont.innerHTML = '<div class="res-vacio">' + esc((r && r.mensaje) || 'No se pudo cargar.') + '</div>'; return; }
    self._datos = r;
    self._separar(r, cons);
    self._repartirAdicionales(r, dep);
    self._fijos = fij && fij.ok && Array.isArray(fij.filas) ? fij.filas : null;
    await self._subirFijosLocales();
    cont.dataset.listo = '1';
    self._armar(cont);
  },

  /** Separa el peaje (con factura, S.D.C.F. y adicional) y la balanza, que el servidor manda sumados. */
  _separar: function (r, cons) {
    const n = v => Number(String(v === null || v === undefined ? '' : v).replace(/S\/|\s|,/g, '')) || 0;
    const por = {};
    this._sinSeparar = 0;
    if (cons && cons.ok && Array.isArray(cons.columnas)) {
      const col = cons.columnas, iCod = col.findIndex(x => /^CODIGO (DEL )?SERVICIO$/i.test(x));
      const iS = col.indexOf('PEAJE S.D.C.F.'), iA = col.indexOf('PEAJE ADICIONAL'), iB = col.indexOf('BALANZA');
      if (iCod >= 0 && iS >= 0 && iA >= 0 && iB >= 0) (cons.filas || []).forEach(function (f) {
        por[String(f[iCod]).trim().toUpperCase()] = { s: n(f[iS]), a: n(f[iA]), b: n(f[iB]) };
      });
    }
    const self = this;
    r.servicios.forEach(function (x) {
      if (!x.costos) return;
      const p = por[String(x.costos.codigo || '').trim().toUpperCase()];
      if (!p) self._sinSeparar += 1;
      const k = x.costos, d = p || { s: 0, a: 0, b: 0 };
      k.peajeSdcf = Math.min(d.s, Number(k.peaje) || 0);
      k.peajeAdic = Math.min(d.a, (Number(k.peaje) || 0) - k.peajeSdcf);
      k.peajeFactura = (Number(k.peaje) || 0) - k.peajeSdcf - k.peajeAdic;
      k.balanza = Math.min(d.b, Number(k.lavadoBalanza) || 0);
      k.lavado = (Number(k.lavadoBalanza) || 0) - k.balanza;
    });
  },

  /** Depósitos adicionales por motivo. Si el gasto ya está en su concepto del consolidado no se suma otra vez. */
  _repartirAdicionales: function (r, dep) {
    const self = this;
    const may = v => String(v === null || v === undefined ? '' : v).trim().toUpperCase();
    const clave = function (motivo, obs) {
      const m = may(motivo), o = may(obs);
      if (/LLANTA/.test(m)) return 'LLANTAS';
      if (/VIATICO|ALIMENTACION/.test(m)) return 'VIATICO';
      if (/PEAJE/.test(m)) return 'PEAJES';
      if (/COMBUSTIBLE/.test(m)) return 'COMBUSTIBLE';
      if (/POLICIA/.test(m)) return 'POLICIA';
      if (/MECANICO/.test(m)) return 'MECANICO';
      if (/COMPRA/.test(m)) return 'COMPRA';
      return /LAVADO/.test(o) ? 'LAVADO' : 'OTROS';
    };
    const por = {}, lotes = {};
    (Array.isArray(dep) ? dep : []).forEach(function (a) {
      const est = may(a['ESTADO']);
      if (est && est !== 'DEPOSITADO') return;
      const cod = may(a['CODIGO SERVICIO']); if (!cod) return;
      const lote = may(a['LOTE']);
      let det = null;
      try { const j = JSON.parse(a['MOTIVOS DETALLE'] || ''); if (Array.isArray(j) && j.length) det = j; } catch (e) { /* registro antiguo */ }
      if (det && lote) { if (lotes[lote]) return; lotes[lote] = 1; } // el reparto del lote se cuenta una sola vez
      if (!det) det = [{ motivo: a['MOTIVO'], monto: a['MONTO'], observacion: a['OBSERVACION'] }];
      const o = por[cod] || (por[cod] = {});
      det.forEach(function (x) { const k = clave(x.motivo, x.observacion); o[k] = (o[k] || 0) + (Number(x.monto) || 0); });
    });
    self._adFaltaban = [];
    r.servicios.forEach(function (x) {
      if (!x.costos) return;
      const k = x.costos, m = por[may(k.codigo)] || (Array.isArray(dep) ? {} : (Number(k.adicionales) ? { SINMOTIVO: Number(k.adicionales) } : {}));
      k.adMot = m;
      Object.keys(m).forEach(function (mot) {
        const cs = self.AD_CONCEPTO[mot];
        if (!cs || cs.some(c => Number(k[c]) > 0)) return;
        k[cs[0]] = (Number(k[cs[0]]) || 0) + m[mot];
        self._adFaltaban.push({ codigo: k.codigo, fecha: x.fecha, monto: m[mot] });
      });
    });
  },

  /* ---------------- costos fijos (Excel importado, guardados en el servidor) ---------------- */
  _fijos: null,
  _leerFijos: function () { return this._fijos || []; },
  _guardarFijos: async function (meses, filas) {
    const r = await llamarBackend('costosFijosGuardar', { meses: meses, filas: filas });
    if (!r || !r.ok) throw new Error((r && r.mensaje) || 'No se pudieron guardar los costos fijos.');
    this._fijos = r.filas || [];
  },
  /** La versión 20261228f los guardaba en este navegador: se pasan al servidor una sola vez. */
  _subirFijosLocales: async function () {
    if (!this._fijos) return;
    let v = null;
    try { v = JSON.parse(localStorage.getItem(this.CLAVE_FIJOS) || 'null'); } catch (e) { return; }
    if (!Array.isArray(v) || !v.length) return;
    const ya = this._fijos.map(x => x.mes), sube = v.filter(x => ya.indexOf(x.mes) < 0);
    try {
      if (sube.length) await this._guardarFijos(Array.from(new Set(sube.map(x => x.mes))), sube);
      localStorage.removeItem(this.CLAVE_FIJOS);
    } catch (e) { /* se intentará la próxima vez */ }
  },
  _netoFijo: function (x) { return x.igv ? x.monto / this.IGV : x.monto; },
  _xlsx: function () { return FormConsolidadoServicios._xlsx(); },
  _plantillaFijos: async function (mes) {
    const X = await this._xlsx();
    const m = mes.split('-');
    const texto = m[1] + '/' + m[0];
    const filas = [['Planilla', 'Planilla administrativa'], ['Planilla', 'Planilla de conductores (sueldo fijo)'], ['Planilla', 'EsSalud, CTS, gratificaciones'],
      ['Local', 'Alquiler del local'], ['Local', 'Energía eléctrica'], ['Local', 'Agua'], ['Local', 'Internet y teléfono'],
      ['Flota', 'Seguros y pólizas'], ['Flota', 'GPS y telemetría'], ['Administración', 'Contador'], ['Administración', 'Otros']];
    const ws = X.utils.aoa_to_sheet([['MES', 'CATEGORIA', 'CONCEPTO', 'MONTO S/', 'FACTURA CON IGV (SI/NO)']].concat(filas.map(f => [texto, f[0], f[1], '', 'NO'])));
    ws['!cols'] = [{ wch: 10 }, { wch: 18 }, { wch: 40 }, { wch: 14 }, { wch: 24 }];
    const ayuda = X.utils.aoa_to_sheet([['Cómo llenarlo'], ['MES: mes/año, por ejemplo 12/2026. Puedes poner varios meses en el mismo archivo.'],
      ['MONTO S/: el total pagado. Las filas sin monto no se importan.'],
      ['FACTURA CON IGV: SI = el sistema quita el IGV y lo pasa a impuestos. NO = se toma el monto completo.'],
      ['Al importar, los meses del archivo reemplazan a los que ya estaban; los demás meses no se tocan.']]);
    ayuda['!cols'] = [{ wch: 100 }];
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, 'Costos fijos');
    X.utils.book_append_sheet(wb, ayuda, 'Ayuda');
    X.writeFile(wb, 'Plantilla_costos_fijos_' + mes + '.xlsx');
  },
  _mesDeCelda: function (v) {
    const p2 = n => String(n).padStart(2, '0');
    const bien = (a, m) => (Number(m) >= 1 && Number(m) <= 12 && Number(a) > 2000 && Number(a) < 2100) ? a + '-' + p2(Number(m)) : '';
    if (v instanceof Date) return bien(v.getUTCFullYear(), v.getUTCMonth() + 1);
    if (typeof v === 'number' && v > 36000 && v < 74000) { const d = new Date(Math.round((v - 25569) * 86400000)); return bien(d.getUTCFullYear(), d.getUTCMonth() + 1); }
    const t = String(v === null || v === undefined ? '' : v).trim().toUpperCase();
    let m = t.match(/^(\d{4})[-\/](\d{1,2})/); if (m) return bien(m[1], m[2]);
    m = t.match(/^(?:\d{1,2}[-\/])?(\d{1,2})[-\/](\d{4})$/); if (m) return bien(m[2], m[1]);
    m = t.match(/^([A-ZÁÉÍÓÚ]{3,})\.?\s*(?:DE\s+)?[-\/]?\s*(\d{4})$/);
    if (m) { const i = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SET', 'OCT', 'NOV', 'DIC'].indexOf(m[1].slice(0, 3).replace('SEP', 'SET')); if (i >= 0) return bien(m[2], i + 1); }
    return '';
  },
  /** Lee la hoja (matriz) y devuelve { filas, errores }. */
  _interpretarFijos: function (matriz) {
    const self = this, norm = v => String(v === null || v === undefined ? '' : v).trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const iCab = matriz.findIndex(f => (f || []).some(x => norm(x) === 'MES') && (f || []).some(x => /^MONTO/.test(norm(x))));
    if (iCab < 0) return { filas: [], errores: ['No encontré las columnas MES y MONTO S/. Usa la plantilla.'] };
    const cab = Array.from(matriz[iCab], norm), col = re => cab.findIndex(x => re.test(x));
    const iM = col(/^MES$/), iCat = col(/^CATEGORIA/), iCon = col(/^CONCEPTO/), iMon = col(/^MONTO/), iI = col(/IGV/);
    const filas = [], errores = [];
    matriz.slice(iCab + 1).forEach(function (f, i) {
      const n = iCab + i + 2, bruto = f ? f[iMon] : '';
      if (bruto === '' || bruto === null || bruto === undefined) return;
      const monto = typeof bruto === 'number' ? bruto : (/^\s*(S\/\.?)?\s*\d{1,3}(,?\d{3})*(\.\d+)?\s*$/.test(String(bruto)) ? Number(String(bruto).replace(/S\/\.?|\s|,/g, '')) : NaN);
      const concepto = iCon >= 0 ? String(f[iCon] === null || f[iCon] === undefined ? '' : f[iCon]).trim() : '';
      if (/^TOTAL/.test(norm(concepto)) || /^TOTAL/.test(norm(f[iM]))) return;
      const mes = self._mesDeCelda(f[iM]);
      if (monto === 0) return;
      if (!mes) { errores.push('Fila ' + n + ': el mes "' + (f[iM] === undefined ? '' : f[iM]) + '" no se entiende (usa 12/2026).'); return; }
      if (!isFinite(monto) || monto < 0) { errores.push('Fila ' + n + ': el monto "' + bruto + '" no es válido (usa 1234.50).'); return; }
      const ig = iI >= 0 ? norm(f[iI]) : '';
      if (ig && ['SI', 'NO', 'S', 'N'].indexOf(ig) < 0) { errores.push('Fila ' + n + ': en FACTURA CON IGV pon SI o NO.'); return; }
      filas.push({ mes: mes, categoria: (iCat >= 0 && String(f[iCat] || '').trim()) || 'Otros', concepto: concepto || 'Sin nombre', monto: monto, igv: ig === 'SI' || ig === 'S' });
    });
    return { filas: filas, errores: errores };
  },
  _importarFijos: async function (archivo, alTerminar) {
    const X = await this._xlsx();
    const wb = X.read(await archivo.arrayBuffer(), { type: 'array' });
    const r = this._interpretarFijos(X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }));
    if (r.errores.length) { mostrarMensaje('No se importó nada. Corrige el Excel:\n' + r.errores.slice(0, 10).join('\n') + (r.errores.length > 10 ? '\n… y ' + (r.errores.length - 10) + ' más.' : ''), 'error'); return; }
    if (!r.filas.length) { mostrarMensaje('El Excel no tiene montos llenos.', 'error'); return; }
    const meses = Array.from(new Set(r.filas.map(x => x.mes))).sort();
    if (!this._fijos) throw new Error('no se pudo leer lo que ya está guardado. Pulsa Actualizar y vuelve a intentar.');
    const antes = this._leerFijos(), pisa = meses.filter(m => antes.some(x => x.mes === m));
    if (pisa.length && !confirmar('Ya hay costos fijos de ' + pisa.join(', ') + '. ¿Reemplazarlos por los del archivo?')) return;
    await this._guardarFijos(meses, r.filas);
    alTerminar();
    mostrarMensaje('Costos fijos importados: ' + r.filas.length + ' concepto(s) de ' + meses.join(', ') + '.', 'exito');
  },

  /* ---------------- utilidades ---------------- */
  _tcFechas: null,
  _tc: function (fecha) {
    const tc = this._datos.tc || {};
    if (!this._tcFechas) this._tcFechas = Object.keys(tc).sort();
    const f = this._tcFechas;
    if (!f.length) return 0;
    if (tc[fecha]) return tc[fecha];
    let ant = null;
    for (let i = 0; i < f.length; i++) { if (f[i] <= fecha) ant = f[i]; else break; }
    return tc[ant || f[0]];
  },
  _soles: function (monto, dolares, fecha) { return dolares ? monto * this._tc(fecha || '') : monto; },
  _mes: function (fecha) { return String(fecha || '').slice(0, 7); },
  _fmt: function (n) { return (Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 0 }); },
  _ultimos12: function (hasta) {
    const p = hasta.split('-').map(Number);
    const out = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(p[0], p[1] - 1 - i, 1);
      out.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
    }
    return out;
  },
  _vacio: function () {
    const o = {};
    this.LINEAS.forEach(function (l) { if (l.k !== 'tit') o[l.k] = 0; });
    o.estimadoSinReal = 0; o.nHist = 0;
    return o;
  },
  _cerrar: function (o) {
    const self = this;
    o.vendido = o.fletes + o.adicDestinos;
    o.ingresos = o.vendido + o.sobrecostos;
    const suma = l => l.reduce(function (a, k) { return a + o[k]; }, 0);
    o.costo = suma(self.COSTO);
    o.gasto = suma(self.GASTO);
    o.variables = o.costo + o.gasto;
    o.totFacturado = o.facturado + o.scFacturado;
    o.utilidad = o.ingresos - o.variables - o.mantenimiento;
    o.margen = o.ingresos ? o.utilidad / o.ingresos * 100 : 0;
    o.utilFinal = o.utilidad - o.fijos;
    o.margenFinal = o.ingresos ? o.utilFinal / o.ingresos * 100 : 0;
    o.costosTodos = o.variables + o.mantenimiento + o.fijos;
    o.igvVentas = o.totFacturado * (self.IGV - 1);
    o.igvPetroleo = (o.petroleoInicial + o.recargas) * (self.IGV - 1);
    o.igvPeaje = o.peaje * (self.IGV - 1);
    o.igvNeto = o.igvVentas - o.igvPetroleo - o.igvPeaje - o.igvFijos;
    o.utilViaje = o.viajes ? o.utilidad / o.viajes : 0;
    return o;
  },

  /** Suma movimientos al acumulador según la clave de agrupación (mes, placa, cliente...). */
  _acumular: function (f, claveDe, filtroMant) {
    const self = this;
    const d = self._datos;
    const acc = {};
    const tomar = function (k) { if (!acc[k]) acc[k] = self._vacio(); return acc[k]; };
    d.servicios.forEach(function (s) {
      if (!f.servicio(s)) return;
      const k = claveDe(s, 'servicio');
      if (k === null) return;
      const o = tomar(k);
      o.viajes += 1;
      o.fletes += self._soles(s.tarifa1, s.dolares, s.fecha);
      o.adicDestinos += self._soles(s.tarifa2, s.dolares, s.fecha);
      const venta = self._soles(s.tarifa1 + s.tarifa2, s.dolares, s.fecha);
      // Facturado = valor de venta en soles de la factura (con el tipo de cambio de la factura).
      if (s.facturado) o.facturado += Number(s.facturado.soles) > 0 ? Number(s.facturado.soles) : venta; else o.porFacturar += venta;
      if (!s.costos) { o.sinCons += 1; return; }
      ['viatico', 'cochera', 'llanta', 'lavado', 'otros', 'bonos', 'peajeSdcf', 'peajeAdic', 'balanza']
        .forEach(function (c) { o[c] += Number(s.costos[c]) || 0; });
      Object.keys(s.costos.adMot || {}).forEach(function (m) { o['ad_' + m] += s.costos.adMot[m]; o.adicionales += s.costos.adMot[m]; });
      // Petróleo y peaje vienen con IGV: como costo entra solo la base imponible.
      o.peaje += s.costos.peajeFactura / self.IGV;
      const ini = (Number(s.costos.petroleoInicial) || 0) / self.IGV, rec = (Number(s.costos.recargas) || 0) / self.IGV;
      o.recargas += rec;
      if (!(rec > 0) && ini > 0) {
        if (s.fecha < self.REAL_DESDE) { o.petroleoInicial += ini; o.nHist += 1; }
        else { o.nSinReal += 1; o.estimadoSinReal += ini * self.IGV; }
      }
    });
    d.sobrecostos.forEach(function (x) {
      if (!f.sobrecosto(x)) return;
      const k = claveDe(x, 'sobrecosto');
      if (k === null) return;
      // El sobrecosto se registra con IGV; las ventas van sin IGV: se lleva a la misma base.
      const o = tomar(k), sc = self._soles(x.total, x.dolares, x.fecha) / 1.18;
      o.sobrecostos += sc;
      if (/(FACT\.|\sF\.)\s*$/.test(String(x.tipo || '').trim().toUpperCase())) o.scFacturado += sc; else o.scPorFacturar += sc;
    });
    if (filtroMant) {
      d.mantenimiento.forEach(function (m) {
        if (!f.mant(m)) return;
        const k = claveDe(m, 'mant');
        if (k === null) return;
        tomar(k).mantenimiento += self._soles(m.costo, m.dolares, m.fecha);
      });
    }
    Object.keys(acc).forEach(function (k) { self._cerrar(acc[k]); });
    return acc;
  },

  /* ---------------- pantalla ---------------- */
  _armar: function (cont) {
    const self = this;
    const d = self._datos;
    const hoy = new Date();
    const mesActual = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0');
    const meses = Array.from(new Set(d.servicios.map(s => self._mes(s.fecha)).concat([mesActual]).filter(Boolean))).sort().reverse();
    const nombreMes = function (m) { const p = m.split('-'); return self.MESES[Number(p[1]) - 1] + ' ' + p[0]; };

    cont.innerHTML = `
      <style>
        .res-tabs{ display:flex; gap:6px; margin-bottom:12px; }
        .er-barra{ display:flex; flex-wrap:wrap; gap:10px; align-items:end; background:#fff; border:1px solid #dde4ec; border-radius:12px; padding:10px 14px; margin-bottom:14px; }
        .er-barra .campo{ margin:0; min-width:150px; }
        .er-tabla-wrap{ background:#fff; border:1px solid #dde4ec; border-radius:12px; overflow:auto; margin-bottom:14px; }
        .er-tabla{ width:100%; border-collapse:collapse; font-size:.76rem; font-variant-numeric:tabular-nums; }
        .er-tabla th{ background:#1c3a5e; color:#fff; padding:7px 6px; text-align:right; font-size:.72rem; position:sticky; top:0; white-space:nowrap; }
        .er-tabla th:first-child{ text-align:left; position:sticky; left:0; z-index:2; min-width:230px; }
        .er-tabla td{ padding:5px 6px; text-align:right; border-bottom:1px solid #eef2f6; white-space:nowrap; }
        .er-tabla td:first-child{ text-align:left; position:sticky; left:0; background:#fff; white-space:normal; }
        .er-tabla tr.tit td{ background:#eef3f8 !important; font-weight:800; color:#1c3a5e; font-size:.7rem; letter-spacing:.5px; }
        .er-tabla tr.tot td{ font-weight:800; border-top:1.5px solid #c7ced8; }
        .er-tabla tr.fuerte td{ background:#dcfce7 !important; color:#166534; font-size:.82rem; }
        .er-tabla tr.fuerte td.neg{ color:#b91c1c; }
        .er-tabla td.col-total{ background:#f8fafc; font-weight:700; }
        .er-tabla td.neg{ color:#b91c1c; }
        .er-nota{ font-size:.76rem; color:#64748b; margin:-6px 0 12px; }
        .er-grid{ display:grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap:12px; }
        @media (max-width: 1100px){ .er-grid{ grid-template-columns:1fr; } }
        .er-graf{ margin-bottom:14px; }
        .er-lienzo{ position:relative; height:clamp(320px, 56vh, 560px); }
        .er-cond{ width:100%; border-collapse:collapse; font-size:.82rem; font-variant-numeric:tabular-nums; }
        .er-cond th{ padding:6px; font-size:.7rem; color:#64748b; text-align:right; border-bottom:1.5px solid #c7ced8; }
        .er-cond td{ padding:6px; text-align:right; border-bottom:1px solid #eef2f6; white-space:nowrap; }
        .er-cond th:first-child, .er-cond td:first-child{ text-align:left; white-space:normal; }
        .er-cond td.b{ width:22%; }
        .er-cond td.b div{ height:11px; border-radius:0 4px 4px 0; min-width:1px; }
        .er-cond tr.t td{ font-weight:800; color:#1c3a5e; border-top:1.5px solid #c7ced8; }
        .er-dash-cab{ display:flex; flex-wrap:wrap; align-items:center; gap:8px 14px; margin-bottom:10px; }
        .er-dash-cab h3{ margin:0; color:#1c3a5e; font-size:1rem; }
        .er-dash-cab select{ padding:5px 9px; border-radius:7px; border:1px solid #c7ced8; font-weight:700; color:#1c3a5e; }
        .er-dash-cab label{ display:flex; align-items:center; gap:6px; font-size:.78rem; color:#475569; margin:0 0 0 auto; cursor:pointer; }
        .er-dash-cab label input{ width:auto; margin:0; }
        .er-lista{ width:100%; border-collapse:collapse; font-size:.84rem; font-variant-numeric:tabular-nums; }
        .er-lista td{ padding:6px 4px; border-bottom:1px solid #eef2f6; text-align:right; white-space:nowrap; }
        .er-lista td:first-child{ text-align:left; white-space:normal; }
        .er-lista td.p{ color:#64748b; width:58px; }
        .er-lista td.b{ width:34%; }
        .er-lista td.b div{ background:#1c3a5e; height:10px; border-radius:0 4px 4px 0; min-width:1px; }
        .er-lista tr.t td{ font-weight:800; color:#1c3a5e; border-top:1.5px solid #c7ced8; }
        .er-lista th{ padding:4px; font-size:.7rem; color:#64748b; text-align:right; font-weight:700; border-bottom:1px solid #dde4ec; }
        .er-lista th:first-child{ text-align:left; }
        .er-lista tr.g td{ background:#eef3f8; font-weight:800; color:#1c3a5e; font-size:.72rem; }
        .er-lista tr.apagado td{ color:#64748b; font-size:.78rem; }
        .er-fijos-acc{ display:flex; flex-wrap:wrap; gap:8px; margin-bottom:8px; }
        .er-lista tr.u td{ background:#dcfce7; color:#166534; font-weight:800; font-size:.95rem; }
        .er-lista tr.u.neg td{ background:#fee2e2; color:#b91c1c; }
      </style>
      <div class="er-barra">
        <div class="campo"><label>Hasta el mes</label><select id="erHasta">${meses.map(m => '<option value="' + m + '">' + nombreMes(m) + '</option>').join('')}</select></div>
        <div class="campo"><label>Cliente</label><div id="erCliente"></div></div>
        <div class="campo"><label>Placa</label><div id="erPlaca"></div></div>
        <div class="campo"><label>Conductor</label><div id="erConductor"></div></div>
        <div class="campo"><label>Destino</label><div id="erDestino"></div></div>
        <button class="boton-secundario" type="button" id="erLimpiar">Borrar filtros</button>
        <button class="boton-secundario" type="button" id="erRecargar">Actualizar</button>
        <button class="boton-primario" type="button" id="erExportar">Exportar a Excel</button>
      </div>
      <div class="res-card er-graf"><h3>Ingresos, costos y utilidad por mes (S/)</h3><div class="er-lienzo"><canvas id="erGrafico"></canvas></div></div>
      <div class="er-dash-cab"><h3 id="erDashTit">Dashboard</h3>
        <select id="erDashPer" aria-label="Período del dashboard"><option value="mes">Mes elegido</option><option value="12">Últimos 12 meses</option></select>
      </div>
      <div class="res-kpis" id="erKpis"></div>
      <div class="er-grid" style="margin-bottom:14px">
        <div class="res-card"><h3>Ventas, facturación y utilidad (S/)</h3><table class="er-lista" id="erVentas"></table></div>
        <div class="res-card"><h3>Costos variables (S/)</h3><table class="er-lista" id="erGastos"></table></div>
      </div>
      <div class="er-grid" style="margin-bottom:14px">
        <div class="res-card"><h3>Costos fijos (S/)</h3>
          <div class="er-fijos-acc">
            <button class="boton-primario boton-chico" type="button" id="erFijosImportar">⬆ Importar Excel</button>
            <button class="boton-secundario boton-chico" type="button" id="erFijosPlantilla">⬇ Descargar plantilla</button>
            <button class="boton-secundario boton-chico" type="button" id="erFijosQuitar">Quitar los del mes elegido</button>
            <input type="file" id="erFijosArchivo" accept=".xlsx,.xls" style="display:none">
          </div>
          <table class="er-lista" id="erFijos"></table></div>
        <div class="res-card"><h3>Impuestos: IGV separado (S/)</h3><table class="er-lista" id="erIgv"></table></div>
      </div>
      <div class="res-card" style="margin-bottom:14px"><h3 id="erCondTit">Rentabilidad por conductor (S/)</h3>
        <div style="overflow:auto"><table class="er-cond" id="erConductores"></table></div></div>
      <div class="er-nota" id="erNota"></div>
      <div class="er-tabla-wrap"><table class="er-tabla" id="erTabla"></table></div>
      <div>
        <div class="res-card">
          <h3 style="justify-content:space-between">Rentabilidad por
            <select id="erAgrupar" style="margin-left:auto;padding:4px 8px;border-radius:7px;border:1px solid #c7ced8;font-weight:700;color:#1c3a5e">
              <option value="placa">Unidad (placa)</option><option value="cliente">Cliente</option>
              <option value="conductor">Conductor</option><option value="destino">Destino</option>
            </select>
            <select id="erPeriodoGrupo" style="padding:4px 8px;border-radius:7px;border:1px solid #c7ced8"></select>
          </h3>
          <div style="max-height:300px;overflow:auto"><table class="res-tabla" id="erGrupos"></table></div>
        </div>
      </div>`;

    const unicos = function (campo) {
      return Array.from(new Set(d.servicios.map(s => s[campo]).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
    };
    const placas = Array.from(new Set(unicos('placa').concat(d.mantenimiento.map(m => m.placa).filter(Boolean)))).sort();
    const repintar = function () { self._pintar(cont); };
    self._ms = {
      cliente: crearMultiSelect(cont.querySelector('#erCliente'), { onChange: repintar }),
      placa: crearMultiSelect(cont.querySelector('#erPlaca'), { textoTodas: 'Todas', textoTodos: 'Todas', onChange: repintar }),
      conductor: crearMultiSelect(cont.querySelector('#erConductor'), { onChange: repintar }),
      destino: crearMultiSelect(cont.querySelector('#erDestino'), { onChange: repintar })
    };
    self._ms.cliente.setOpciones(unicos('cliente'));
    self._ms.placa.setOpciones(placas);
    self._ms.conductor.setOpciones(unicos('conductor'));
    self._ms.destino.setOpciones(unicos('destino'));

    cont.querySelector('#erHasta').addEventListener('change', repintar);
    cont.querySelector('#erDashPer').addEventListener('change', repintar);
    cont.querySelector('#erAgrupar').addEventListener('change', function () { self._pintarGrupos(cont); });
    cont.querySelector('#erPeriodoGrupo').addEventListener('change', function () { self._pintarGrupos(cont); });
    cont.querySelector('#erLimpiar').addEventListener('click', function () {
      Object.keys(self._ms).forEach(function (k) { self._ms[k].limpiar(); });
      repintar();
    });
    cont.querySelector('#erRecargar').addEventListener('click', async function () {
      cont.dataset.listo = '';
      self._tcFechas = null;
      await self.mostrar(cont, self._token);
    });
    const archivo = cont.querySelector('#erFijosArchivo');
    cont.querySelector('#erFijosImportar').addEventListener('click', function () { archivo.value = ''; archivo.click(); });
    archivo.addEventListener('change', async function () {
      if (!archivo.files.length) return;
      const btnImp = cont.querySelector('#erFijosImportar'); btnImp.disabled = true; btnImp.textContent = 'Importando…';
      try { await self._importarFijos(archivo.files[0], repintar); } catch (e) { mostrarMensaje('No se importó: ' + (e.message || e), 'error'); } finally { btnImp.disabled = false; btnImp.textContent = '⬆ Importar Excel'; }
    });
    cont.querySelector('#erFijosPlantilla').addEventListener('click', async function () {
      try { await self._plantillaFijos(cont.querySelector('#erHasta').value); } catch (e) { mostrarMensaje(e.message || String(e), 'error'); }
    });
    cont.querySelector('#erFijosQuitar').addEventListener('click', async function () {
      const mes = cont.querySelector('#erHasta').value, lista = self._leerFijos();
      if (!lista.some(x => x.mes === mes)) { mostrarMensaje('No hay costos fijos importados de ' + nombreMes(mes) + '.', 'error'); return; }
      if (!confirmar('¿Quitar los costos fijos de ' + nombreMes(mes) + '?')) return;
      this.disabled = true;
      try { await self._guardarFijos([mes], []); repintar(); } catch (e) { mostrarMensaje(e.message || String(e), 'error'); }
      this.disabled = false;
    });
    cont.querySelector('#erExportar').addEventListener('click', function () { self._exportar(); });
    self._pintar(cont);
  },

  _filtros: function () {
    const ms = this._ms;
    const conFiltroNoPlaca = ms.cliente.valores().length || ms.conductor.valores().length || ms.destino.valores().length;
    return {
      servicio: function (s) {
        return ms.cliente.cumple(s.cliente) && ms.placa.cumple(s.placa) && ms.conductor.cumple(s.conductor) && ms.destino.cumple(s.destino);
      },
      sobrecosto: function (x) {
        return ms.cliente.cumple(x.cliente) && ms.placa.cumple(x.placa) && ms.conductor.cumple(x.conductor) && !ms.destino.valores().length;
      },
      mant: function (m) { return ms.placa.cumple(m.placa); },
      // El mantenimiento solo se puede repartir por placa.
      incluyeMant: !conFiltroNoPlaca,
      // Los costos fijos son de toda la empresa: con un filtro no se pueden repartir.
      incluyeFijos: !conFiltroNoPlaca && !ms.placa.valores().length
    };
  },

  _pintar: function (cont) {
    const self = this;
    const f = self._filtros();
    const hasta = cont.querySelector('#erHasta').value;
    const meses = self._ultimos12(hasta);
    self._meses = meses;
    const porMes = self._acumular(f, function (x) { const m = self._mes(x.fecha); return meses.indexOf(m) === -1 ? null : m; }, f.incluyeMant);
    const fijos = f.incluyeFijos ? self._leerFijos().filter(x => meses.indexOf(x.mes) !== -1) : [];
    fijos.forEach(function (x) {
      const o = porMes[x.mes] || (porMes[x.mes] = self._vacio()), neto = self._netoFijo(x);
      o.fijos += neto; o.igvFijos += x.monto - neto;
    });
    Object.keys(porMes).forEach(m => self._cerrar(porMes[m]));
    const total = self._vacio();
    meses.forEach(function (m) {
      const o = porMes[m];
      if (!o) return;
      Object.keys(total).forEach(function (k) { total[k] += o[k] || 0; });
    });
    self._cerrar(total);
    self._porMes = porMes; self._total = total;

    // Tabla
    const nombre = function (m) { const p = m.split('-'); return self.MESES[Number(p[1]) - 1] + ' ' + p[0].slice(2); };
    const celda = function (l, o) {
      const v = o ? o[l.k] : 0;
      if (l.pct) return '<td class="' + (v < 0 ? 'neg' : '') + '">' + (o && o.ingresos ? v.toFixed(1) + '%' : '-') + '</td>';
      if (l.cant) return '<td>' + (v || '-') + '</td>';
      return '<td class="' + (v < 0 ? 'neg' : '') + '">' + (v ? self._fmt(v) : '-') + '</td>';
    };
    let h = '<thead><tr><th>Concepto (S/)</th>' + meses.map(m => '<th>' + nombre(m) + '</th>').join('') + '<th>Total 12 meses</th></tr></thead><tbody>';
    self.LINEAS.forEach(function (l) {
      if (l.k === 'tit') { h += '<tr class="tit"><td colspan="' + (meses.length + 2) + '">' + l.t + '</td></tr>'; return; }
      if (l.k === 'mantenimiento' && !f.incluyeMant) { h += '<tr><td>' + l.t + '</td><td colspan="' + (meses.length + 1) + '" style="text-align:center;color:#94a3b8">No aplica con filtro de cliente, conductor o destino</td></tr>'; return; }
      if (l.siHay && !total[l.k]) return;
      if (l.k === 'fijos' && !f.incluyeFijos) { h += '<tr><td>' + l.t + '</td><td colspan="' + (meses.length + 1) + '" style="text-align:center;color:#94a3b8">No aplica con filtros (son de toda la empresa)</td></tr>'; return; }
      h += '<tr class="' + (l.total ? 'tot ' : '') + (l.fuerte ? 'fuerte' : '') + '"><td>' + l.t + '</td>' +
        meses.map(m => celda(l, porMes[m])).join('') + celda(l, total).replace('<td class="', '<td class="col-total ') + '</tr>';
    });
    cont.querySelector('#erTabla').innerHTML = h + '</tbody>';

    // Dashboard: mes elegido (comparado con el anterior) o los 12 meses
    const doce = cont.querySelector('#erDashPer').value === '12';
    const mA = doce ? total : (porMes[hasta] || self._cerrar(self._vacio()));
    const mP = doce ? null : (porMes[meses[10]] || self._cerrar(self._vacio()));
    cont.querySelector('#erDashTit').textContent = 'Dashboard · ' + (doce ? '12 meses a ' + nombre(hasta) : nombre(hasta));
    const delta = function (k, inv) {
      if (!mP) return '';
      const a = mA[k], b = mP[k];
      if (!b) return '<div class="k-delta igual">sin datos del mes anterior</div>';
      const p = (a - b) / Math.abs(b) * 100;
      const sube = p > 0.5, baja = p < -0.5;
      const bueno = inv ? baja : sube;
      return '<div class="k-delta ' + (sube || baja ? (bueno ? 'sube' : 'baja') : 'igual') + '">' + (p > 0 ? '▲ ' : p < 0 ? '▼ ' : '') + Math.abs(p).toFixed(1) + '% vs ' + nombre(meses[10]) + '</div>';
    };
    const kpi = function (color, tit, k, sub, inv) {
      return '<div class="res-kpi ' + color + '"><div class="k-tit">' + tit + '</div><div class="k-val">S/ ' + self._fmt(mA[k]) + '</div>' + delta(k, inv) + '<div class="k-sub">' + sub + '</div></div>';
    };
    cont.querySelector('#erKpis').innerHTML =
      kpi('k-verde', 'Total vendido', 'vendido', mA.viajes + ' viaje(s)') +
      kpi('k-cian', 'Total facturado', 'totFacturado', 'viajes + sobrecostos') +
      kpi('', 'Total sobrecostos', 'sobrecostos', 'facturado S/ ' + self._fmt(mA.scFacturado)) +
      kpi('k-naranja', 'Total costo', 'costo', 'petróleo y peaje sin IGV', true) +
      kpi('k-naranja', 'Total gasto', 'gasto', 'viáticos, bonos, S.D.C.F. y demás', true) +
      kpi('k-rojo', 'Costos fijos', 'fijos', f.incluyeFijos ? (mA.fijos ? 'del Excel importado' : 'falta importar el Excel') : 'no aplica con filtros', true) +
      kpi('k-morado', 'Total utilidad', 'utilFinal', (mA.fijos ? 'después de costos fijos' : 'sin costos fijos todavía') + ' · margen ' + (mA.ingresos ? mA.margenFinal.toFixed(1) : '0.0') + '%');

    const pct = function (v, base) { return base ? (v / base * 100).toFixed(1) + '%' : '-'; };
    const fila = function (t, v, cl) { return '<tr class="' + (cl || '') + '"><td>' + t + '</td><td>' + self._fmt(v) + '</td></tr>'; };
    // Mismas columnas que costos variables: con IGV, IGV (va a impuestos) y lo que cuenta para la utilidad.
    const t18 = self.IGV - 1;
    const fila3 = function (t, v, igv, cl) {
      return '<tr class="' + (cl || '') + '"><td>' + t + '</td><td>' + self._fmt(v + igv) + '</td><td>' + (igv ? self._fmt(igv) : '-') + '</td><td><b>' + self._fmt(v) + '</b></td></tr>';
    };
    const igvCosto = mA.igvPetroleo + mA.igvPeaje, porFact = mA.porFacturar + mA.scPorFacturar;
    const igvBruta = mA.ingresos * t18 - igvCosto;
    cont.querySelector('#erVentas').innerHTML = '<thead><tr><th>Concepto</th><th>Con IGV</th><th>IGV a impuestos</th><th>Cuenta</th></tr></thead><tbody>' +
      fila3('Facturado de viajes', mA.facturado, mA.facturado * t18) + fila3('Facturado de sobrecostos', mA.scFacturado, mA.scFacturado * t18) +
      fila3('Total facturado', mA.totFacturado, mA.igvVentas, 't') +
      fila3('Falta facturar (viajes + sobrecostos)', porFact, porFact * t18) +
      fila3('Total vendido en viajes', mA.vendido, mA.vendido * t18, 't') + fila3('+ Total sobrecostos', mA.sobrecostos, mA.sobrecostos * t18) +
      fila3('− Total costo', mA.costo, igvCosto) + fila3('− Total gasto', mA.gasto, 0) + fila3('− Mantenimiento', mA.mantenimiento, 0) +
      fila3('= Utilidad bruta', mA.utilidad, igvBruta, 't') + fila3('− Costos fijos', mA.fijos, mA.igvFijos) +
      fila3('= TOTAL UTILIDAD', mA.utilFinal, igvBruta - mA.igvFijos, 'u' + (mA.utilFinal < 0 ? ' neg' : '')) + '</tbody>';
    const vars = self.VARIABLES.map(g => ({ t: g.t, costo: g.costo, v: g.v(mA), igv: g.igv ? g.igv(mA) : 0 }));
    const mayor = Math.max.apply(null, vars.map(g => g.v).concat([1]));
    const filaV = g => '<tr><td>' + g.t + '</td><td class="b"><div style="width:' + Math.max(0, g.v / mayor * 100).toFixed(1) + '%"></div></td><td>' + self._fmt(g.v + g.igv) + '</td><td>' + (g.costo ? self._fmt(g.igv) : '-') + '</td><td><b>' + self._fmt(g.v) + '</b></td><td class="p">' + pct(g.v, mA.variables) + '</td></tr>';
    const igvVar = mA.igvPetroleo + mA.igvPeaje;
    const filaT = (t, v, igv) => '<tr class="t"><td>' + t + '</td><td></td><td>' + self._fmt(v + igv) + '</td><td>' + (igv ? self._fmt(igv) : '-') + '</td><td>' + self._fmt(v) + '</td><td class="p">' + pct(v, mA.variables) + '</td></tr>';
    const apagada = (t, v, nota) => v ? '<tr class="apagado"><td>' + t + '</td><td></td><td>' + self._fmt(v) + '</td><td colspan="3">' + nota + '</td></tr>' : '';
    const adics = self.LINEAS.filter(l => /^ad_/.test(l.k) && mA[l.k]);
    cont.querySelector('#erGastos').innerHTML = '<thead><tr><th>Concepto</th><th></th><th>Pagado</th><th>IGV a impuestos</th><th>Cuenta</th><th></th></tr></thead><tbody>' +
      '<tr class="g"><td colspan="6">COSTO: solo la base imponible</td></tr>' + vars.filter(g => g.costo).map(filaV).join('') + filaT('Total costo', mA.costo, igvVar) +
      '<tr class="g"><td colspan="6">GASTO: monto completo</td></tr>' + vars.filter(g => !g.costo).map(filaV).join('') + filaT('Total gasto', mA.gasto, 0) +
      filaT('TOTAL COSTOS VARIABLES', mA.variables, igvVar) +
      apagada('⚠ Estimado no contado: ' + mA.nSinReal + ' viaje(s) sin nota de venta', mA.estimadoSinReal, 'falta registrar el real') +
      (adics.length ? '<tr class="g"><td colspan="6">DEPÓSITOS ADICIONALES POR MOTIVO: ya sumados arriba, en su concepto</td></tr>' +
        adics.map(l => apagada(l.t, mA[l.k], self.AD_DONDE[l.k.slice(3)] || 'en Otros')).join('') + apagada('<b>Total depósitos adicionales</b>', mA.adicionales, '') : '') +
      (mA.balanza ? '<tr class="g"><td colspan="6">SE REFACTURA AL CLIENTE: no es costo</td></tr>' + apagada('Balanza', mA.balanza, 'se factura aparte') : '') + '</tbody>';

    // Costos fijos del período, por categoría
    const delPer = fijos.filter(x => doce || x.mes === hasta), cats = {};
    delPer.forEach(function (x) { const k = x.categoria.toUpperCase(); (cats[k] = cats[k] || {}); cats[k][x.concepto] = (cats[k][x.concepto] || 0) + self._netoFijo(x); });
    cont.querySelector('#erFijos').innerHTML = '<tbody>' + (!f.incluyeFijos ? '<tr><td>Los costos fijos son de toda la empresa. Borra los filtros para verlos.</td></tr>'
      : !delPer.length ? '<tr><td>Todavía no hay costos fijos de este período. Descarga la plantilla, llénala (planilla, local, energía…) e impórtala.</td></tr>'
        : Object.keys(cats).sort().map(k => '<tr class="g"><td colspan="2">' + esc(k) + '</td></tr>' + Object.keys(cats[k]).map(n => fila(esc(n), cats[k][n])).join('')).join('') + fila('TOTAL COSTOS FIJOS', mA.fijos, 't')) + '</tbody>';

    cont.querySelector('#erIgv').innerHTML = '<tbody>' + fila('IGV de lo facturado (viajes + sobrecostos)', mA.igvVentas, 't') +
      fila('− IGV del petróleo', mA.igvPetroleo) + fila('− IGV del peaje', mA.igvPeaje) + fila('− IGV de costos fijos con factura', mA.igvFijos) +
      fila('= Diferencia de IGV del período', mA.igvNeto, 't') +
      '<tr class="apagado"><td colspan="2">Referencial, por fecha del servicio. No incluye el IGV del mantenimiento ni otras compras; el monto a declarar lo define tu contador.</td></tr></tbody>';
    const enPer = x => doce ? meses.indexOf(self._mes(x.fecha)) !== -1 : self._mes(x.fecha) === hasta;
    const sinReal = self._datos.servicios.filter(x => x.costos && enPer(x) && f.servicio(x) && x.fecha >= self.REAL_DESDE && !(Number(x.costos.recargas) > 0) && Number(x.costos.petroleoInicial) > 0).map(x => x.costos.codigo);
    const faltaban = (self._adFaltaban || []).filter(x => doce ? meses.indexOf(self._mes(x.fecha)) !== -1 : self._mes(x.fecha) === hasta);
    cont.querySelector('#erNota').textContent = 'Ingresos por fecha del servicio (culminados y falsos fletes); dólares convertidos con el tipo de cambio de cada fecha. ' +
      'Todo sin IGV: petróleo y peaje entran por su base imponible y los demás gastos por su monto completo. El mantenimiento entra como está registrado en taller. Los costos salen del consolidado: ' + (mA.sinCons ? mA.sinCons + ' viaje(s) de este período aún no tienen consolidado y suman ingreso sin costo.' : 'todos los viajes de este período ya lo tienen.') +
      ' El combustible es solo el real de las notas de venta del consolidado; el estimado de Registrar servicio no se suma.' +
      (mA.nSinReal ? ' ⚠ ' + mA.nSinReal + ' viaje(s) no tienen combustible real registrado (' + sinReal.join(', ') + '): su costo está en cero hasta que se ponga la nota de venta.' : '') +
      (mA.nHist ? ' ' + mA.nHist + ' viaje(s) históricos de junio a setiembre no tienen nota de venta y usan los galones cargados del Excel.' : '') +
      (self._sinSeparar ? ' ⚠ En ' + self._sinSeparar + ' viaje(s) no se pudo separar el S.D.C.F. ni la balanza.' : '') +
      (faltaban.length ? ' En ' + faltaban.map(x => x.codigo).join(', ') + ' el depósito adicional no estaba registrado como gasto en el consolidado: se agregaron S/ ' + self._fmt(faltaban.reduce((a, x) => a + x.monto, 0)) + '.' : '') +
      (f.incluyeFijos && !self._fijos ? ' ⚠ No se pudieron leer los costos fijos guardados; pulsa Actualizar.' : '') +
      (f.incluyeMant ? '' : ' El mantenimiento no se incluye porque hay filtro de cliente, conductor o destino.');

    self._pintarConductores(cont, f, doce ? meses : [hasta], doce ? '12 meses a ' + nombre(hasta) : nombre(hasta));

    // Gráfico (solo los meses con movimiento, para que se vea grande)
    if (window.Chart) {
      const conDatos = meses.filter(m => porMes[m] && (porMes[m].ingresos || porMes[m].costosTodos));
      if (self._grafico) { try { self._grafico.destroy(); } catch (e) { /* no-op */ } }
      const v = function (k) { return conDatos.map(m => Math.round(porMes[m][k])); };
      self._grafico = new Chart(cont.querySelector('#erGrafico'), {
        data: {
          labels: conDatos.map(nombre),
          datasets: [
            { type: 'bar', label: 'Ingresos', data: v('ingresos'), backgroundColor: '#1f9d55' },
            { type: 'bar', label: 'Costos', data: v('costosTodos'), backgroundColor: '#d33a3a' },
            { type: 'line', label: 'Utilidad', data: v('utilFinal'), borderColor: '#1c3a5e', backgroundColor: '#1c3a5e', tension: .25, borderWidth: 3, pointRadius: 5 }
          ]
        },
        options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
          plugins: { legend: { position: 'top', labels: { font: { size: 14 } } }, tooltip: { titleFont: { size: 14 }, bodyFont: { size: 14 }, callbacks: { label: x => ' ' + x.dataset.label + ': S/ ' + self._fmt(x.parsed.y) } } },
          scales: { x: { ticks: { font: { size: 14 } } }, y: { ticks: { font: { size: 13 }, callback: x => 'S/ ' + Number(x).toLocaleString('es-PE') } } } }
      });
    }

    // Selector de período para la rentabilidad agrupada
    const sel = cont.querySelector('#erPeriodoGrupo');
    const actual = sel.value;
    sel.innerHTML = '<option value="12">12 meses</option>' + meses.slice().reverse().map(m => '<option value="' + m + '">' + nombre(m) + '</option>').join('');
    if (actual && (actual === '12' || meses.indexOf(actual) !== -1)) sel.value = actual;
    self._pintarGrupos(cont);
  },

  /** Una fila por conductor en el período del dashboard, de mayor a menor utilidad. */
  _pintarConductores: function (cont, f, meses, periodo) {
    const self = this;
    const g = self._acumular(f, x => meses.indexOf(self._mes(x.fecha)) === -1 ? null : (String(x.conductor || '').trim().toUpperCase() || 'SIN CONDUCTOR'), false);
    const filas = Object.keys(g).map(k => Object.assign({ nombre: k }, g[k])).sort((a, b) => b.utilidad - a.utilidad);
    cont.querySelector('#erCondTit').textContent = 'Rentabilidad por conductor (S/) · ' + periodo;
    const tabla = cont.querySelector('#erConductores');
    if (!filas.length) { tabla.innerHTML = '<tbody><tr><td>Sin viajes en este período.</td></tr></tbody>'; return; }
    const mayor = Math.max.apply(null, filas.map(o => Math.abs(o.utilidad)).concat([1]));
    const t = self._vacio();
    filas.forEach(o => Object.keys(t).forEach(k => { t[k] += o[k] || 0; }));
    self._cerrar(t);
    const color = v => v < 0 ? '#b91c1c' : '#166534';
    const celdas = o => '<td>' + o.viajes + '</td><td>' + self._fmt(o.ingresos) + '</td><td>' + self._fmt(o.recargas + o.petroleoInicial) + '</td><td>' + self._fmt(o.peaje + o.peajeSdcf + o.peajeAdic) +
      '</td><td>' + self._fmt(o.bonos) + '</td><td>' + self._fmt(o.gasto - o.bonos - o.peajeSdcf - o.peajeAdic) + '</td><td>' + self._fmt(o.variables) + '</td>';
    const cierre = o => '<td style="font-weight:800;color:' + color(o.utilidad) + '">' + self._fmt(o.utilidad) + '</td><td>' + (o.ingresos ? o.margen.toFixed(1) + '%' : '-') + '</td><td>' + (o.viajes ? self._fmt(o.utilViaje) : '-') + '</td>';
    tabla.innerHTML = '<thead><tr><th>Conductor</th><th>Viajes</th><th>Ingresos</th><th>Petróleo</th><th>Peajes</th><th>Bonos</th><th>Viáticos y otros</th><th>Costos variables</th><th></th><th>Utilidad</th><th>Margen</th><th>Utilidad por viaje</th></tr></thead><tbody>' +
      filas.map(o => '<tr><td><b>' + esc(o.nombre) + '</b>' + (o.nSinReal ? ' <small style="color:#b45309" title="Tiene viajes sin nota de venta: su utilidad sale más alta de lo real">⚠ ' + o.nSinReal + ' sin combustible real</small>' : '') + '</td>' + celdas(o) +
        '<td class="b"><div style="width:' + (Math.abs(o.utilidad) / mayor * 100).toFixed(1) + '%;background:' + (o.utilidad < 0 ? '#d33a3a' : '#1f9d55') + '"></div></td>' + cierre(o) + '</tr>').join('') +
      '<tr class="t"><td>TOTAL (' + filas.length + ' conductores)</td>' + celdas(t) + '<td></td>' + cierre(t) + '</tr></tbody>';
  },

  _pintarGrupos: function (cont) {
    const self = this;
    const f = self._filtros();
    const campo = cont.querySelector('#erAgrupar').value;
    const per = cont.querySelector('#erPeriodoGrupo').value;
    const meses = per === '12' ? self._meses : [per];
    const enPeriodo = function (x) { return meses.indexOf(self._mes(x.fecha)) !== -1; };
    const incluyeMant = campo === 'placa' && f.incluyeMant;
    const grupos = self._acumular(f, function (x, tipo) {
      if (!enPeriodo(x)) return null;
      if (tipo === 'mant') return campo === 'placa' ? (x.placa || 'SIN PLACA') : null;
      if (tipo === 'sobrecosto' && campo === 'destino') return null;
      return x[campo] || 'SIN DATO';
    }, incluyeMant);
    const filas = Object.keys(grupos).map(k => Object.assign({ nombre: k }, grupos[k])).sort((a, b) => b.utilidad - a.utilidad);
    const combustible = function (o) { return o.petroleoInicial + o.recargas; };
    const viaje = function (o) { return o.variables - combustible(o); };
    cont.querySelector('#erGrupos').innerHTML = '<thead><tr><th>' + ({ placa: 'Placa', cliente: 'Cliente', conductor: 'Conductor', destino: 'Destino' })[campo] +
      '</th><th>Viajes</th><th>Ingresos</th><th>Gastos viaje</th><th>Combustible</th>' + (incluyeMant ? '<th>Mantenim.</th>' : '') +
      '<th>Utilidad</th><th>Margen</th><th>Util./viaje</th></tr></thead><tbody>' +
      (filas.length ? filas.map(o => '<tr><td><b>' + esc(o.nombre) + '</b></td><td>' + o.viajes + '</td><td>' + self._fmt(o.ingresos) + '</td><td>' + self._fmt(viaje(o)) +
        '</td><td>' + self._fmt(combustible(o)) + '</td>' + (incluyeMant ? '<td>' + self._fmt(o.mantenimiento) + '</td>' : '') +
        '<td style="font-weight:800;color:' + (o.utilidad < 0 ? '#b91c1c' : '#166534') + '">' + self._fmt(o.utilidad) + '</td><td>' + (o.ingresos ? o.margen.toFixed(1) + '%' : '-') +
        '</td><td>' + (o.viajes ? self._fmt(o.utilViaje) : '-') + '</td></tr>').join('')
        : '<tr><td colspan="9" class="res-vacio">Sin datos en el período.</td></tr>') + '</tbody>';
  },

  _exportar: function () {
    const self = this;
    if (!self._meses) return;
    const sep = ';';
    const n = function (v) { return (Math.round((Number(v) || 0) * 100) / 100).toString().replace('.', ','); };
    let csv = 'Concepto (S/)' + sep + self._meses.join(sep) + sep + 'Total 12 meses\n';
    self.LINEAS.forEach(function (l) {
      if (l.k === 'tit') { csv += l.t + '\n'; return; }
      csv += '"' + l.t + '"' + sep + self._meses.map(m => n(self._porMes[m] ? self._porMes[m][l.k] : 0)).join(sep) + sep + n(self._total[l.k]) + '\n';
    });
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Estado_de_resultados_' + self._meses[11] + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }
};

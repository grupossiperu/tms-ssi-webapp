/**
 * vistaComo.js (30/11/2026) — "Ver como": el MAESTRO puede previsualizar el sistema como lo ve
 * cada rol (Operaciones, Finanzas, Mantenimiento, Conductor). Solo cambia lo que se muestra
 * (Sesion.puede), no los permisos del servidor: lo que se grabe se graba como MAESTRO.
 * La vista elegida se guarda en localStorage 'tms_vista' (y el conductor en 'tms_vista_cond').
 * Debe cargarse después de app.js e incidencias.js.
 */
const VistaComo = {
  CLAVE: 'tms_vista',
  CLAVE_COND: 'tms_vista_cond',
  VISTAS: {
    '': { nombre: 'Maestro', mods: null, color: '#1c3a5e' },
    OPER: { nombre: 'Operaciones', mods: ['OPER', 'ALM', 'MANT', 'MAE', 'INCV'], color: '#ea580c' },
    FIN: { nombre: 'Finanzas', mods: ['FIN', 'MAE'], color: '#047857' },
    MANT: { nombre: 'Mantenimiento', mods: ['MANT', 'INCV', 'INCA'], color: '#7c3aed' },
    COND: { nombre: 'Conductor', mods: ['INC'], color: '#b45309' }
  },
  _get: function (k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } },
  _set: function (k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* sin almacenamiento */ } },
  esMaestro: function () { const d = Sesion.datos(); return !!d && d.rol === 'MAESTRO'; },
  /** Vista activa ('' = Maestro). Solo aplica si el usuario real es MAESTRO. */
  vista: function () { const v = this._get(this.CLAVE); return this.esMaestro() && this.VISTAS[v] ? v : ''; },
  conductor: function () { return this.vista() === 'COND' ? this._get(this.CLAVE_COND) : ''; },
  cambiar: function (v, conductor) {
    this._set(this.CLAVE, v || '');
    this._set(this.CLAVE_COND, v === 'COND' ? (conductor || '') : '');
    if (typeof cerrarPanel === 'function') { try { cerrarPanel(); } catch (e) { /* no-op */ } }
    location.reload();
  },
  salir: function () { this.cambiar(''); },

  /** Selector junto al nombre (solo MAESTRO) + franja de aviso si hay una vista activa. */
  pintar: function () {
    if (!this.esMaestro()) return;
    const self = this, v = this.vista();
    let sel = document.getElementById('vistaComoSel');
    if (!sel) {
      const caja = document.querySelector('.home-usuario');
      if (caja) {
        const w = document.createElement('label');
        w.id = 'vistaComoCaja';
        w.title = 'Ver el sistema como lo ve otro rol (solo vista previa)';
        w.style.cssText = 'display:inline-flex;align-items:center;gap:4px;font-size:.78rem;font-weight:700;margin:0 6px;white-space:nowrap';
        w.innerHTML = '<span>👁 Ver como</span><select id="vistaComoSel" style="font-size:.78rem;padding:3px 4px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#1c3a5e;font-weight:700">' +
          Object.keys(this.VISTAS).map(function (k) { return '<option value="' + k + '">' + self.VISTAS[k].nombre + '</option>'; }).join('') + '</select>';
        caja.insertBefore(w, document.getElementById('btn-usuarios'));
        sel = w.querySelector('select');
        sel.addEventListener('change', function () {
          const nv = this.value;
          if (nv === 'COND') { this.value = self.vista(); self.elegirConductor(); return; }
          self.cambiar(nv);
        });
      }
    }
    if (sel) sel.value = v;
    let fr = document.getElementById('vistaComoFranja');
    if (v) {
      if (!fr) {
        fr = document.createElement('div');
        fr.id = 'vistaComoFranja';
        fr.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:12px;z-index:2000;color:#fff;border-radius:999px;padding:8px 10px 8px 16px;font-size:.88rem;font-weight:700;box-shadow:0 4px 14px rgba(0,0,0,.25);display:flex;align-items:center;gap:10px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
        document.body.appendChild(fr);
      }
      fr.style.background = this.VISTAS[v].color;
      fr.innerHTML = '<span>👁 Estás viendo como <b>' + this.VISTAS[v].nombre + '</b>' + (v === 'COND' && this.conductor() ? ' (' + esc(this.conductor()) + ')' : '') + ' · solo vista previa</span>' +
        '<button type="button" id="vistaComoVolver" style="background:#fff;color:#1c3a5e;border:none;border-radius:999px;padding:5px 12px;font-weight:800;cursor:pointer">Volver a Maestro</button>';
      fr.querySelector('#vistaComoVolver').addEventListener('click', function () { self.salir(); });
    } else if (fr) fr.remove();
    const r = document.getElementById('homeUsuarioRol');
    if (r && v) r.textContent = 'Maestro · viendo como ' + this.VISTAS[v].nombre;
  },

  /** Elegir a qué conductor ver (usuarios con rol CONDUCTOR activos). */
  elegirConductor: async function () {
    const self = this;
    let lista = [];
    try {
      const r = await llamarBackend('usuariosListar', {});
      lista = ((r && r.usuarios) || []).filter(function (u) { return u.rol === 'CONDUCTOR' && u.activo; })
        .map(function (u) { return u.nombre || u.usuario; }).sort();
    } catch (e) { lista = []; }
    if (!lista.length) { mostrarMensaje('No se encontraron conductores activos.', 'error'); return; }
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:2100;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
    ov.innerHTML = '<div style="background:#fff;border-radius:14px;padding:18px;width:min(420px,92vw);max-height:80vh;overflow:auto;box-shadow:0 10px 30px rgba(0,0,0,.3)">' +
      '<b style="font-size:1.05rem;color:#1c3a5e">👁 Ver como conductor</b><p style="font-size:.85rem;color:#64748b;margin:6px 0 10px">Elige al conductor: verás su "Mi servicio y QR" y "Mi liquidación" como le aparecen a él.</p>' +
      lista.map(function (n, i) { return '<button type="button" data-i="' + i + '" style="display:block;width:100%;text-align:left;margin-bottom:6px;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc;font-weight:700;cursor:pointer">' + esc(n) + '</button>'; }).join('') +
      '<button type="button" data-c style="margin-top:6px;padding:8px 14px;border:none;border-radius:10px;background:#e2e8f0;cursor:pointer">Cancelar</button></div>';
    document.body.appendChild(ov);
    ov.querySelector('[data-c]').addEventListener('click', function () { ov.remove(); });
    ov.querySelectorAll('[data-i]').forEach(function (b) { b.addEventListener('click', function () { self.cambiar('COND', lista[+b.dataset.i]); }); });
  }
};

(function () {
  // 1) Lo que se muestra: módulos reales ∩ módulos de la vista elegida.
  const puedeReal = Sesion.puede;
  Sesion.puedeReal = function (m) { return puedeReal.call(Sesion, m); };
  Sesion.puede = function (m) {
    if (!puedeReal.call(this, m)) return false;
    const v = VistaComo.vista();
    return v ? VistaComo.VISTAS[v].mods.indexOf(m) !== -1 : true;
  };
  // 2) Al entrar: selector, franja y, en vista Conductor, su app.
  const entrar = Sesion._entrar;
  Sesion._entrar = function (r) {
    entrar.call(this, r);
    if (r && r.debeCambiar) return;
    VistaComo.pintar();
    if (VistaComo.vista() === 'COND' && typeof FormIncConductor !== 'undefined') {
      if (!VistaComo.conductor()) { VistaComo.cambiar(''); return; }
      FormIncConductor.abrir({ panel: true, volver: 'maestro' });
    }
  };
  const aplicar = Sesion.aplicarPermisos;
  Sesion.aplicarPermisos = function () { aplicar.call(this); if (Sesion.datos()) VistaComo.pintar(); };
})();

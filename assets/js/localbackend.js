/* Servidor local en JavaScript: reemplaza PHP + MySQL.
   Intercepta fetch('api/...') y responde con la misma lógica de crud.php/auth.php/data.php.
   Los datos se guardan en el navegador (localStorage). */
(function () {
'use strict';
const KEY = 'asistencia_local_v1', SKEY = 'asistencia_local_session';
const SEED_STUDENTS = [{"ID_ESTUDIANTE": "EST-80991334", "DNI": "80991334", "NOMBRES": "BRIANA ALMENDRA LEREMI", "APELLIDOS": "ALHUILLCCA JINES", "NOMBRE_COMPLETO": "ALHUILLCCA JINES BRIANA ALMENDRA LEREMI", "GRADO": "PRIMERO", "SECCION": "A", "NIVEL": "Secundaria", "TURNO": "MAÑANA", "ESTADO": "ACTIVO"}, {"ID_ESTUDIANTE": "EST-80830991", "DNI": "80830991", "NOMBRES": "ADRIANO EVER", "APELLIDOS": "ACUÑA DIAZ", "NOMBRE_COMPLETO": "ACUÑA DIAZ ADRIANO EVER", "GRADO": "SEGUNDO", "SECCION": "A", "NIVEL": "Secundaria", "TURNO": "MAÑANA", "ESTADO": "ACTIVO"}, {"ID_ESTUDIANTE": "EST-63089032", "DNI": "63089032", "NOMBRES": "JHAXEL LEONEL", "APELLIDOS": "ALARCON ORIUNDO", "NOMBRE_COMPLETO": "ALARCON ORIUNDO JHAXEL LEONEL", "GRADO": "TERCERO", "SECCION": "A", "NIVEL": "Secundaria", "TURNO": "MAÑANA", "ESTADO": "ACTIVO"}, {"ID_ESTUDIANTE": "EST-62638711", "DNI": "62638711", "NOMBRES": "SUN MI YONMI", "APELLIDOS": "ALFONCIO GARCIA", "NOMBRE_COMPLETO": "ALFONCIO GARCIA SUN MI YONMI", "GRADO": "CUARTO", "SECCION": "A", "NIVEL": "Secundaria", "TURNO": "MAÑANA", "ESTADO": "ACTIVO"}, {"ID_ESTUDIANTE": "EST-61941345", "DNI": "61941345", "NOMBRES": "NORAYA JADEN", "APELLIDOS": "ANAYA MATEO", "NOMBRE_COMPLETO": "ANAYA MATEO NORAYA JADEN", "GRADO": "QUINTO", "SECCION": "B", "NIVEL": "Secundaria", "TURNO": "MAÑANA", "ESTADO": "ACTIVO"}];
let S = null, memSession = null;

/* ---------- utilidades ---------- */
const pad = n => String(n).padStart(2, '0');
const fmtDate = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => fmtDate(new Date());
const nowTime = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); };
const nowStamp = () => today() + ' ' + nowTime();
const t8 = v => { v = String(v ?? ''); return v.length === 5 ? v + ':00' : v; };
const rand = () => Math.random().toString(16).slice(2, 10) + Math.random().toString(16).slice(2, 10);
const idgen = p => p + '_' + nowStamp().replace(/\D/g, '') + '_' + rand();
const clean = (v, max = 255) => String(v ?? '').trim().slice(0, max);
const DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
const dayName = date => DAYS[(new Date(date + 'T12:00:00').getDay() + 6) % 7];
const ts = (date, time) => new Date(date + 'T' + t8(time)).getTime();
function hashPw(s) { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; s = 'ina18|' + s; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return 'h' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16); }
class HttpErr extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, msg) => { throw new HttpErr(status, msg); };

/* ---------- permisos (copia de config/auth.php) ---------- */
const ACL_DEFAULTS = {
  DIRECTOR: ['dashboard','incidents.view','incidents.create','students.view','students.manage','students.delete','attendance.view','attendance.register','attendance.justify','parents.view','parents.manage','reports.view','users.manage','audit.view','config.manage'],
  ADMINISTRADOR: ['dashboard','incidents.view','incidents.create','students.view','students.manage','students.delete','attendance.view','attendance.register','attendance.justify','parents.view','parents.manage','reports.view','users.manage','audit.view','config.manage'],
  AUXILIAR: ['dashboard','students.view','attendance.view','attendance.register','attendance.justify','reports.view'],
  DOCENTE: ['dashboard','attendance.view','attendance.justify','reports.view','incidents.view','incidents.create'],
  SECRETARIA: ['dashboard','incidents.view','incidents.create','students.view','students.manage','students.delete','parents.view','parents.manage','reports.view']
};
const PERM_LIST = [
  ['dashboard','Ver Dashboard','General',10],['students.view','Ver estudiantes','Estudiantes',20],['students.manage','Agregar y editar estudiantes / importar Excel','Estudiantes',21],['students.delete','Trasladar y eliminar estudiantes','Estudiantes',22],
  ['qr.print','Imprimir / exportar códigos QR','Estudiantes',23],['attendance.view','Ver asistencias e historial','Asistencia',30],['attendance.register','Registrar asistencia / usar lector QR','Asistencia',31],['attendance.justify','Agregar justificaciones','Asistencia',32],['incidents.view','Ver incidentes','Incidentes',33],['incidents.create','Registrar incidentes','Incidentes',34],['early_exit.view','Ver salidas anticipadas','Salidas anticipadas',35],['permissions.view','Ver historial de permisos','Permisos',36],['permissions.create','Registrar permisos','Permisos',37],
  ['parents.view','Ver padres y apoderados','Padres',40],['parents.manage','Agregar, editar y eliminar apoderados','Padres',41],['reports.view','Ver reportes / exportaciones / historial','Reportes',50],['history.import','Importar historial desde Excel','Reportes',51],
  ['users.manage','Administrar usuarios, roles y permisos','Administración',60],['audit.view','Ver auditoría','Administración',61],['config.manage','Modificar configuración, horarios y correo','Administración',62]
].map(([PERMISO, NOMBRE, GRUPO, ORDEN]) => ({ PERMISO, NOMBRE, GRUPO, ORDEN }));
const MENU_MAP = { dashboard:'dashboard', incidents:'incidents.view', students:'students.view', attendance:'attendance.view', qr:'attendance.register', parents:'parents.view', entryHistory:'reports.view', exitHistory:'reports.view', permissionHistory:'reports.view', history:'reports.view', reports:'reports.view', users:'users.manage', audit:'audit.view', config:'config.manage', calendar:'config.manage' };
Object.keys(MENU_MAP).forEach((s, i) => PERM_LIST.push({ PERMISO: 'menu.' + s, NOMBRE: 'Acceso: ' + s, GRUPO: 'Apartados', ORDEN: 100 + PERM_LIST.length }));
function buildRolePerms() {
  const rp = {};
  Object.entries(ACL_DEFAULTS).forEach(([role, ps]) => {
    const set = new Set(ps);
    Object.entries(MENU_MAP).forEach(([sec, req]) => { if (ps.includes(req)) set.add('menu.' + sec); });
    if (['DIRECTOR','ADMINISTRADOR','AUXILIAR','SECRETARIA'].includes(role)) set.add('qr.print');
    if (['DIRECTOR','ADMINISTRADOR'].includes(role)) set.add('history.import');
    if (ps.includes('reports.view')) { set.add('early_exit.view'); set.add('permissions.view'); }
    if (ps.includes('attendance.register')) set.add('permissions.create');
    rp[role] = [...set];
  });
  return rp;
}

/* ---------- datos iniciales ---------- */
function seed() {
  const stamp = nowStamp(), pw = hashPw('admin123');
  const mkUser = (id, u, n, r) => ({ ID_USUARIO: id, USUARIO: u, NOMBRE: n, CORREO: '', ROL: r, PASSWORD_HASH: pw, ESTADO: 'ACTIVO', FECHA_CREACION: stamp, CREADO_POR: 'SISTEMA' });
  const db = {
    students: SEED_STUDENTS.map(s => ({ ...s, FECHA_CREACION: stamp, CREADO_POR: 'IMPORTACION_EXCEL' })),
    asist: [], parents: [], audit: [], incidents: [], permisos: [], calendar: [], jornadas: [], evid: {},
    users: [mkUser('USR_DIRECTOR','director','Director','DIRECTOR'), mkUser('USR_ADMIN','admin','Administrador','ADMINISTRADOR'), mkUser('USR_AUX1','auxiliar1','Auxiliar 1','AUXILIAR'), mkUser('USR_AUX2','auxiliar2','Auxiliar 2','AUXILIAR'), mkUser('USR_SECRE','secretaria','Secretaría','SECRETARIA')],
    roles: Object.keys(ACL_DEFAULTS).map(r => ({ ROL: r, NOMBRE: r, ES_SISTEMA: 1, ACTIVO: 1 })),
    rolePerms: buildRolePerms(), userPerms: {},
    config: { HORA_ENTRADA_DEFAULT: '07:00', HORA_TARDANZA_DEFAULT: '07:30', HORA_CIERRE_DEFAULT: '08:00', MINUTOS_TOLERANCIA_DEFAULT: '0', AUTO_CIERRE_ASISTENCIA: '1', EMAIL_NOTIFICATIONS_ENABLED: '0', SMS_NOTIFICATIONS_ENABLED: '0', REGISTRO_SALIDAS_HABILITADO: '1' },
    control: ['lunes','martes','miercoles','jueves','viernes'].map(d => ({ DIA: d, HORA_ENTRADA: '07:00:00', HORA_TARDANZA: '07:30:00', HORA_CIERRE: '08:00:00', MINUTOS_TOLERANCIA: 0, ACTIVO: 'ACTIVO' }))
  };
  // Padres de ejemplo
  SEED_STUDENTS.slice(0, 3).forEach((s, i) => db.parents.push({ ID_PADRE: 'PAD_DEMO_' + i, DNI_PADRE: '4' + (1000000 + i * 111111), NOMBRES: ['María', 'Luis', 'Rosa'][i], APELLIDOS: 'Apoderado Demo', NOMBRE_COMPLETO: 'Apoderado Demo ' + ['María', 'Luis', 'Rosa'][i], TELEFONO: '9' + (10000000 + i * 1234567), CORREO: '', PARENTESCO: ['Madre', 'Padre', 'Apoderada'][i], ID_ESTUDIANTE: s.ID_ESTUDIANTE, DNI_ESTUDIANTE: s.DNI, ESTUDIANTE: s.NOMBRE_COMPLETO, ESTADO: 'ACTIVO', FECHA_CREACION: stamp, CREADO_POR: 'SISTEMA' }));
  S = db;
  // Historial de ejemplo: últimos 10 días lectivos
  const pattern = [['PRESENTE','06:55:10'],['PRESENTE','06:48:30'],['TARDANZA','07:41:05'],['PRESENTE','06:59:00'],['AUSENTE',''],['PRESENTE','07:02:44'],['JUSTIFICADO',''],['PRESENTE','06:52:12'],['TARDANZA','07:35:20'],['PRESENTE','06:50:00']];
  let d = new Date(), n = 0;
  while (n < 10) {
    d = new Date(d.getTime() - 86400000);
    const date = fmtDate(d);
    if (!schoolDay(date).lectivo) continue;
    SEED_STUDENTS.forEach((s, i) => {
      const [state, hora] = pattern[(n + i * 3) % pattern.length];
      const base = { ID_ASISTENCIA: idgen('AST'), ID_ESTUDIANTE: s.ID_ESTUDIANTE, DNI: s.DNI, ESTUDIANTE: s.NOMBRE_COMPLETO, GRADO: s.GRADO, SECCION: s.SECCION, FECHA: date, FECHA_CREACION: date + ' 08:00:00', CREADO_POR: 'auxiliar1' };
      if (state === 'PRESENTE' || state === 'TARDANZA') db.asist.push({ ...base, HORA: hora, HORA_SALIDA: '13:30:00', TIPO_SALIDA: 'NORMAL', ESTADO: state, SIAGIE: state === 'PRESENTE' ? 'A' : 'T', MINUTOS_TARDANZA: state === 'TARDANZA' ? Math.round((ts(date, hora) - ts(date, '07:30:00')) / 60000) : 0, ORIGEN: 'QR_DNI' });
      else if (state === 'AUSENTE') db.asist.push({ ...base, HORA: '08:00:00', ESTADO: 'AUSENTE', SIAGIE: 'F', MINUTOS_TARDANZA: 0, ORIGEN: 'CIERRE_JORNADA' });
      else db.asist.push({ ...base, HORA: '08:00:00', ESTADO: 'JUSTIFICADO', SIAGIE: 'J', MINUTOS_TARDANZA: 0, JUSTIFICACION: 'Cita médica (ejemplo)', ORIGEN: 'JUSTIFICACION', ACTUALIZADO_POR: 'secretaria' });
    });
    n++;
  }
  save();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* sin almacenamiento: queda en memoria */ } }
function load() {
  try { if (/[?&]reset=1/.test(location.search)) { localStorage.removeItem(KEY); localStorage.removeItem(SKEY); history.replaceState(null, '', location.pathname); } } catch (e) {}
  try { const raw = localStorage.getItem(KEY); if (raw) { S = JSON.parse(raw); return; } } catch (e) {}
  seed();
}

/* ---------- sesión ---------- */
function getSession() { try { const r = localStorage.getItem(SKEY); return r ? JSON.parse(r) : null; } catch (e) { return memSession; } }
function setSession(u) { memSession = u; try { u ? localStorage.setItem(SKEY, JSON.stringify(u)) : localStorage.removeItem(SKEY); } catch (e) {} }
function effPerms(u) {
  if (!u) return [];
  const role = String(u.ROL || '').toUpperCase();
  let base = [...(S.rolePerms[role] || ACL_DEFAULTS[role] || [])];
  const up = S.userPerms[u.ID_USUARIO] || {};
  Object.entries(up).forEach(([pm, ok]) => { if (ok) { if (!base.includes(pm)) base.push(pm); } else base = base.filter(x => x !== pm); });
  if (u.USUARIO === 'admin' && !base.includes('users.manage')) base.push('users.manage');
  return [...new Set(base)];
}
const publicUser = u => { const c = { ...u }; delete c.PASSWORD_HASH; c.PERMISSIONS = effPerms(u); return c; };
function curUser() { const s = getSession(); if (!s) return null; return S.users.find(x => x.ID_USUARIO === s.ID_USUARIO) || null; }
function requireLogin() { const u = curUser(); if (!u) fail(401, 'Sesión no iniciada'); return u; }
function requirePerm(p) { const u = requireLogin(); if (!effPerms(u).includes(p)) fail(403, 'No tienes permisos para realizar esta acción.'); return u; }
function audit(action, module, target = '', detail = '', result = 'OK') {
  const u = getSession(); let est = '';
  const a = S.asist.find(x => x.ID_ASISTENCIA === target) || null, st = S.students.find(x => x.ID_ESTUDIANTE === target) || (a && S.students.find(x => x.ID_ESTUDIANTE === a.ID_ESTUDIANTE));
  est = a ? a.ESTUDIANTE : (st ? st.NOMBRE_COMPLETO : '');
  S.audit.push({ ID_AUDITORIA: idgen('AUD'), FECHA_HORA: nowStamp(), USUARIO: u?.USUARIO || 'SISTEMA', ACCION: action, MODULE: module, ESTUDIANTE_ASOCIADO: est, OBJETIVO: target, DETALLE: detail, RESULTADO: result, TIPO: 'AUDITORIA', IP: 'local' });
  if (S.audit.length > 3000) S.audit.splice(0, S.audit.length - 3000);
}
const cfg = (k, d = '') => (S.config[k] === undefined || S.config[k] === null ? d : String(S.config[k]));

/* ---------- calendario escolar ---------- */
function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da, 12); }
function holidays(y) {
  const fixed = { '01-01': 'Año Nuevo', '05-01': 'Día del Trabajo', '06-07': 'Batalla de Arica y Día de la Bandera', '06-29': 'San Pedro y San Pablo', '07-23': 'Día de la Fuerza Aérea del Perú', '07-28': 'Fiestas Patrias', '07-29': 'Fiestas Patrias', '08-06': 'Batalla de Junín', '08-30': 'Santa Rosa de Lima', '10-08': 'Combate de Angamos', '11-01': 'Todos los Santos', '12-08': 'Inmaculada Concepción', '12-09': 'Batalla de Ayacucho', '12-25': 'Navidad' };
  const r = {}; Object.entries(fixed).forEach(([md, n]) => r[y + '-' + md] = n);
  const e = easter(y); r[fmtDate(new Date(e.getTime() - 3 * 86400000))] = 'Jueves Santo'; r[fmtDate(new Date(e.getTime() - 2 * 86400000))] = 'Viernes Santo';
  return Object.fromEntries(Object.entries(r).sort());
}
function schoolDay(date) {
  const row = S.calendar.find(x => x.FECHA === date);
  if (row) return { lectivo: row.TIPO === 'LECTIVO', tipo: row.TIPO, motivo: row.MOTIVO };
  const h = holidays(+date.slice(0, 4)); if (h[date]) return { lectivo: false, tipo: 'FERIADO', motivo: h[date] };
  const dow = new Date(date + 'T12:00:00').getDay(); if (dow === 0 || dow === 6) return { lectivo: false, tipo: 'FIN_SEMANA', motivo: 'Fin de semana' };
  return { lectivo: true, tipo: 'LECTIVO', motivo: 'Día lectivo' };
}

/* ---------- helpers de datos ---------- */
const stByDni = dni => S.students.find(s => s.DNI === dni);
const stById = id => S.students.find(s => s.ID_ESTUDIANTE === id);
const normGrade = v => { const x = String(v || '').trim().toUpperCase(); const m = { '1': 'PRIMERO', '1°': 'PRIMERO', '1º': 'PRIMERO', '2': 'SEGUNDO', '2°': 'SEGUNDO', '2º': 'SEGUNDO', '3': 'TERCERO', '3°': 'TERCERO', '3º': 'TERCERO', '4': 'CUARTO', '4°': 'CUARTO', '4º': 'CUARTO', '5': 'QUINTO', '5°': 'QUINTO', '5º': 'QUINTO' }; return m[x] || x; };
const matchQ = (s, q) => { q = String(q || '').trim().toLowerCase(); return !q || String(s.NOMBRE_COMPLETO || s.ESTUDIANTE || '').toLowerCase().includes(q) || String(s.DNI || '').includes(q); };
const gradeMatch = (g, f) => !f || normGrade(g) === normGrade(f);
const sortByName = (a, b) => String(a.NOMBRE_COMPLETO || a.ESTUDIANTE).localeCompare(String(b.NOMBRE_COMPLETO || b.ESTUDIANTE), 'es');
const GRADE_ORDER = { PRIMERO: 1, SEGUNDO: 2, TERCERO: 3, CUARTO: 4, QUINTO: 5 };
const sortGrade = (a, b) => (GRADE_ORDER[normGrade(a.GRADO)] || 9) - (GRADE_ORDER[normGrade(b.GRADO)] || 9) || String(a.SECCION).localeCompare(String(b.SECCION)) || sortByName(a, b);
const realEntry = a => a.HORA && !['CIERRE_JORNADA', 'JUSTIFICACION'].includes(String(a.ORIGEN || '').toUpperCase()) && a.ESTADO !== 'AUSENTE';
function attRow(a) {
  const st = stById(a.ID_ESTUDIANTE) || {};
  const ev = S.evid[a.ID_ASISTENCIA];
  return { ...a, NOMBRES: st.NOMBRES || '', APELLIDOS: st.APELLIDOS || '', REGISTRADO_POR_NOMBRE: a.CREADO_POR || '—', JUSTIFICADO_POR_NOMBRE: a.ACTUALIZADO_POR || '—', EVIDENCIA_URL: ev?.url || '', EVIDENCIA_NOMBRE: ev?.name || '' };
}
const ok = (data = null, message = '') => ({ status: 200, body: { success: true, message, data } });
function readFile(file) { return new Promise(res => { if (!file || !file.size) return res(null); if (file.size > 300 * 1024) return res({ name: file.name, url: '' }); const r = new FileReader(); r.onload = () => res({ name: file.name, url: String(r.result) }); r.onerror = () => res({ name: file.name, url: '' }); r.readAsDataURL(file); }); }

/* ---------- auth.php ---------- */
function authApi(action, d) {
  if (action === 'me') { const u = curUser(); return ok({ authenticated: !!u, user: u ? publicUser(u) : null }); }
  if (action === 'login' || action === 'login_scanner') {
    const username = clean(d.username, 120).toLowerCase(), pass = String(d.password || '');
    const u = S.users.find(x => x.USUARIO.toLowerCase() === username);
    const valid = u && u.PASSWORD_HASH === hashPw(pass) && String(u.ESTADO).toUpperCase() === 'ACTIVO';
    if (action === 'login_scanner') {
      if (!valid || !effPerms(u).includes('attendance.register')) { audit('LOGIN_LECTOR_FALLIDO', 'AUTH', username, 'El usuario no tiene permiso para registrar asistencia', 'ERROR'); fail(403, 'Este usuario no tiene permiso para usar el lector QR.'); }
      setSession({ ID_USUARIO: u.ID_USUARIO }); audit('LOGIN_LECTOR', 'AUTH', u.USUARIO, 'Ingreso a estación exclusiva de lector QR'); save(); return ok({ user: publicUser(u) }, 'Acceso al lector correcto');
    }
    if (!valid) { audit('LOGIN_FALLIDO', 'AUTH', username, 'Credenciales inválidas', 'ERROR'); save(); fail(401, 'Usuario o contraseña incorrectos'); }
    setSession({ ID_USUARIO: u.ID_USUARIO }); audit('LOGIN', 'AUTH', u.USUARIO, 'Inicio de sesión'); save(); return ok({ user: publicUser(u) }, 'Acceso correcto');
  }
  if (action === 'logout' || action === 'logout_scanner') { const u = curUser(); if (u) audit(action === 'logout' ? 'LOGOUT' : 'LOGOUT_LECTOR', 'AUTH', u.USUARIO, 'Cierre de sesión'); setSession(null); save(); return ok(null, 'Sesión cerrada'); }
  fail(400, 'Acción no válida');
}

/* ---------- data.php ---------- */
function dataApi(p) {
  const u = requireLogin(), action = p.get('action');
  const act = () => S.students.filter(s => s.ESTADO === 'ACTIVO');
  if (action === 'dashboard') {
    const date = today(), A = act(), ids = new Set(A.map(s => s.ID_ESTUDIANTE));
    const rec = S.asist.filter(a => a.FECHA === date && ids.has(a.ID_ESTUDIANTE));
    const c = st => rec.filter(a => a.ESTADO === st).length;
    const inside = rec.filter(a => realEntry(a) && !a.HORA_SALIDA).length;
    const mon = new Date(); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    const days = [0, 1, 2, 3, 4].map(i => { const dd = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i), ds = fmtDate(dd), r = S.asist.filter(a => a.FECHA === ds); const o = { label: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'][i] + ' ' + pad(dd.getDate()), fecha: ds }; ['PRESENTE', 'TARDANZA', 'AUSENTE', 'JUSTIFICADO'].forEach(s => o[s] = r.filter(a => a.ESTADO === s).length); o.total = r.length; return o; });
    const totals = { PRESENTE: 0, TARDANZA: 0, AUSENTE: 0, JUSTIFICADO: 0 }; days.forEach(d => Object.keys(totals).forEach(k => totals[k] += d[k]));
    const j = S.jornadas.find(x => x.FECHA === date);
    const ctl = S.control.find(x => x.DIA === dayName(date));
    const recent = rec.slice().sort((a, b) => String(b.HORA).localeCompare(String(a.HORA))).slice(0, 15).map(a => ({ FECHA: a.FECHA, HORA: a.HORA, HORA_SALIDA: a.HORA_SALIDA || '', DNI: a.DNI, ESTUDIANTE: a.ESTUDIANTE, GRADO: a.GRADO, SECCION: a.SECCION, ESTADO: a.ESTADO, ORIGEN: a.ORIGEN }));
    return ok({ students: A.length, present: c('PRESENTE'), late: c('TARDANZA'), absent: c('AUSENTE'), justified: c('JUSTIFICADO'), pending: Math.max(0, A.length - rec.length), inside, exited: rec.filter(a => a.HORA_SALIDA).length, rate: A.length ? Math.round((c('PRESENTE') + c('TARDANZA')) * 1000 / A.length) / 10 : 0, today: date, jornada: j || { HORA_CIERRE: ctl?.HORA_CIERRE || t8(cfg('HORA_CIERRE_DEFAULT', '08:00:00')), ESTADO: 'ABIERTA' }, week: { days, totals }, recent, server_time: String(Date.now()) });
  }
  if (action === 'students') return ok(S.students.slice().sort(sortGrade));
  if (action === 'student_lookup') { const st = stByDni(clean(p.get('dni'), 20)); if (!st) fail(404, 'No existe el estudiante con DNI ' + p.get('dni')); return ok(st); }
  if (action === 'attendance') {
    const from = p.get('from') || today(), to = p.get('to') || from;
    let rows = S.asist.filter(a => a.FECHA >= from && a.FECHA <= to).map(attRow);
    if (from === to && from <= today() && schoolDay(from).lectivo) {
      const have = new Set(rows.map(r => r.ID_ESTUDIANTE));
      act().filter(s => !have.has(s.ID_ESTUDIANTE)).forEach(s => rows.push({ ID_ASISTENCIA: null, ID_ESTUDIANTE: s.ID_ESTUDIANTE, DNI: s.DNI, ESTUDIANTE: s.NOMBRE_COMPLETO, NOMBRES: s.NOMBRES, APELLIDOS: s.APELLIDOS, GRADO: s.GRADO, SECCION: s.SECCION, FECHA: from, HORA: null, HORA_SALIDA: null, ESTADO: 'PENDIENTE', MINUTOS_TARDANZA: 0, ORIGEN: '' }));
    }
    return ok(rows.sort((a, b) => b.FECHA.localeCompare(a.FECHA) || sortGrade(a, b)));
  }
  if (action === 'attendance_edit_candidates') {
    const date = p.get('date') || today(), q = p.get('q') || '';
    return ok(act().filter(s => matchQ(s, q)).sort(sortGrade).map(s => { const a = S.asist.find(x => x.ID_ESTUDIANTE === s.ID_ESTUDIANTE && x.FECHA === date); return { ID_ESTUDIANTE: s.ID_ESTUDIANTE, ESTUDIANTE: s.NOMBRE_COMPLETO, GRADO: s.GRADO, SECCION: s.SECCION, FECHA: date, ESTADO: a ? a.ESTADO : 'SIN_REGISTRO', HORA: a?.HORA || '', ID_ASISTENCIA: a?.ID_ASISTENCIA || null }; }));
  }
  if (action === 'parents') return ok(S.parents.map(x => { const st = stById(x.ID_ESTUDIANTE) || {}; return { ...x, GRADO: st.GRADO || '', SECCION: st.SECCION || '' }; }));
  if (action === 'config') return ok(Object.entries(S.config).map(([CLAVE, VALOR]) => ({ CLAVE, VALOR })));
  if (action === 'schedule') return ok(S.control);
  if (action === 'scanner_config') { const h = k => cfg(k).slice(0, 5); return ok({ ENTRY_START: h('QR_ENTRADA_INICIO') || '06:00', ENTRY_END: h('QR_ENTRADA_FIN') || '09:00', EXIT_START: h('QR_SALIDA_INICIO') || '12:00', EXIT_END: h('QR_SALIDA_FIN') || '16:00' }); }
  if (action === 'users') { requirePerm('users.manage'); return ok(S.users.map(publicUser)); }
  if (action === 'acl') { requirePerm('users.manage'); return ok({ permissions: PERM_LIST, roles: S.roles.filter(r => r.ACTIVO).map(r => ({ ...r, PERMISSIONS: S.rolePerms[r.ROL] || [] })) }); }
  if (action === 'audit') { requirePerm('audit.view'); return ok(S.audit.slice(-500).reverse()); }
  if (action === 'mail_log' || action === 'sms_log') return ok([]);
  if (action === 'reports') {
    const from = fmtDate(new Date(Date.now() - 30 * 86400000)), m = {};
    S.asist.filter(a => a.FECHA >= from).forEach(a => { const k = a.FECHA + '|' + a.ESTADO; m[k] = (m[k] || 0) + 1; });
    return ok(Object.entries(m).map(([k, TOTAL]) => { const [FECHA, ESTADO] = k.split('|'); return { FECHA, ESTADO, TOTAL }; }).sort((a, b) => b.FECHA.localeCompare(a.FECHA)));
  }
  if (action === 'attendance_alerts') {
    const month = p.get('month') || today().slice(0, 7), out = [];
    S.students.forEach(s => { const r = S.asist.filter(a => a.ID_ESTUDIANTE === s.ID_ESTUDIANTE && a.FECHA.startsWith(month)); const P = r.filter(a => a.ESTADO === 'PRESENTE').length, T = r.filter(a => a.ESTADO === 'TARDANZA').length, F = r.filter(a => a.ESTADO === 'AUSENTE').length, J = r.filter(a => a.ESTADO === 'JUSTIFICADO').length, tot = P + T + F + J; if (!tot) return; const pct = Math.round((P + T) * 1000 / tot) / 10; if (F >= 3 || T >= 5 || pct < 80) out.push({ DNI: s.DNI, NOMBRE_COMPLETO: s.NOMBRE_COMPLETO, GRADO: s.GRADO, SECCION: s.SECCION, FALTAS: F, TARDANZAS: T, PORCENTAJE: pct }); });
    return ok(out);
  }
  if (action === 'movement_history') {
    const type = p.get('type'), from = p.get('from') || today(), to = p.get('to') || from, g = p.get('grade'), s = (p.get('section') || '').trim().toUpperCase(), q = p.get('q');
    let rows = S.asist.filter(a => a.FECHA >= from && a.FECHA <= to && gradeMatch(a.GRADO, g) && (!s || String(a.SECCION).toUpperCase() === s) && matchQ(a, q));
    if (type === 'ENTRADA') rows = rows.filter(realEntry).map(a => ({ FECHA: a.FECHA, HORA_ENTRADA: a.HORA, DNI: a.DNI, ESTUDIANTE: a.ESTUDIANTE, GRADO: a.GRADO, SECCION: a.SECCION, ESTADO: a.ESTADO, MINUTOS_TARDANZA: a.MINUTOS_TARDANZA, ORIGEN: a.ORIGEN }));
    else rows = rows.filter(a => a.HORA_SALIDA).map(a => ({ FECHA: a.FECHA, HORA_SALIDA: a.HORA_SALIDA, DNI: a.DNI, ESTUDIANTE: a.ESTUDIANTE, GRADO: a.GRADO, SECCION: a.SECCION, TIPO_SALIDA: a.TIPO_SALIDA || 'NORMAL', MOTIVO_SALIDA: a.MOTIVO_SALIDA || '', SALIDA_AUTORIZADA_POR: a.SALIDA_AUTORIZADA_POR || '' }));
    return ok(rows.sort((a, b) => b.FECHA.localeCompare(a.FECHA) || String(b.HORA_ENTRADA || b.HORA_SALIDA).localeCompare(String(a.HORA_ENTRADA || a.HORA_SALIDA))));
  }
  if (action === 'early_exit_history') {
    const from = p.get('from') || '2000-01-01', to = p.get('to') || today(), recs = S.asist.filter(a => a.FECHA >= from && a.FECHA <= to && a.TIPO_SALIDA === 'ANTICIPADA' && gradeMatch(a.GRADO, p.get('grade')) && matchQ(a, p.get('q'))).map(a => ({ ...a, DETECCION: 'Registrada' }));
    const by = {}; recs.forEach(a => { (by[a.ID_ESTUDIANTE] ||= { ESTUDIANTE: a.ESTUDIANTE, DNI: a.DNI, GRADO: a.GRADO, SECCION: a.SECCION, TOTAL: 0, ULTIMA_SALIDA: '' }).TOTAL++; by[a.ID_ESTUDIANTE].ULTIMA_SALIDA = a.FECHA > by[a.ID_ESTUDIANTE].ULTIMA_SALIDA ? a.FECHA : by[a.ID_ESTUDIANTE].ULTIMA_SALIDA; });
    const students = Object.values(by).sort((a, b) => b.TOTAL - a.TOTAL), mo = {}; recs.forEach(a => mo[a.FECHA.slice(0, 7)] = (mo[a.FECHA.slice(0, 7)] || 0) + 1);
    return ok({ summary: { total: recs.length, students: students.length, top: students[0] || null, officialExit: '' }, students, monthly: Object.entries(mo).sort().map(([MES, TOTAL]) => ({ MES, TOTAL })), records: recs });
  }
  if (action === 'history_matrix') {
    const month = p.get('month') || today().slice(0, 7), [yy, mm] = month.split('-').map(Number), last = new Date(yy, mm, 0).getDate();
    const days = []; for (let i = 1; i <= last; i++) { const ds = month + '-' + pad(i); if (schoolDay(ds).lectivo) days.push(ds); }
    const g = p.get('grade'), sec = (p.get('section') || '').toUpperCase(), dni = (p.get('dni') || '').trim(), name = (p.get('name') || '').trim().toLowerCase();
    const list = S.students.filter(s => s.ESTADO !== 'TRASLADADO' && gradeMatch(s.GRADO, g) && (!sec || String(s.SECCION).toUpperCase() === sec) && (!dni || s.DNI.includes(dni)) && (!name || s.NOMBRE_COMPLETO.toLowerCase().includes(name))).sort(sortGrade);
    const rows = list.map(s => { const marks = {}, counts = { PRESENTE: 0, TARDANZA: 0, AUSENTE: 0, JUSTIFICADO: 0 }; S.asist.filter(a => a.ID_ESTUDIANTE === s.ID_ESTUDIANTE && a.FECHA.startsWith(month)).forEach(a => { marks[a.FECHA] = { state: a.ESTADO }; if (counts[a.ESTADO] !== undefined) counts[a.ESTADO]++; }); return { student: { DNI: s.DNI, NOMBRE_COMPLETO: s.NOMBRE_COMPLETO, GRADO: s.GRADO, SECCION: s.SECCION }, marks, counts }; });
    return ok({ month, from: days[0] || month + '-01', to: days[days.length - 1] || month + '-' + pad(last), days, rows, grades: [...new Set(S.students.map(s => s.GRADO))], sections: [...new Set(S.students.map(s => s.SECCION))].sort() });
  }
  fail(400, 'Acción no válida: ' + action);
}

/* ---------- permission_history.php / permission_register.php ---------- */
function permHistory(p) {
  requireLogin();
  const year = p.get('year') || String(new Date().getFullYear()), mn = p.get('month_num') || pad(new Date().getMonth() + 1), month = year + '-' + mn;
  const g = p.get('grade'), s = (p.get('section') || '').toUpperCase(), q = p.get('q');
  const students = S.students.filter(x => x.ESTADO === 'ACTIVO' && gradeMatch(x.GRADO, g) && (!s || String(x.SECCION).toUpperCase() === s) && matchQ(x, q)).sort(sortGrade).map(x => ({ ID_ESTUDIANTE: x.ID_ESTUDIANTE, ESTUDIANTE: x.NOMBRE_COMPLETO, DNI: x.DNI, GRADO: x.GRADO, SECCION: x.SECCION }));
  const ids = new Set(students.map(x => x.ID_ESTUDIANTE));
  const records = S.permisos.filter(r => r.FECHA.startsWith(month) && ids.has(r.ID_ESTUDIANTE));
  const yrs = new Set([+year, new Date().getFullYear()]); S.permisos.forEach(r => yrs.add(+r.FECHA.slice(0, 4)));
  return ok({ students, records, grades: [...new Set(S.students.map(x => x.GRADO))].filter(Boolean), sections: [...new Set(S.students.map(x => x.SECCION))].filter(Boolean).sort(), years: [...yrs].sort(), year, month_num: mn, month });
}
async function permRegister(fd) {
  const u = requirePerm('permissions.create');
  const st = stById(clean(fd.get('student_id'), 40)); if (!st) fail(404, 'Estudiante no encontrado.');
  const fecha = clean(fd.get('fecha'), 10), hora = t8(clean(fd.get('hora_salida'), 8)), motivo = clean(fd.get('motivo'), 500), aut = clean(fd.get('autorizado_por'), 180);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !/^\d{2}:\d{2}:\d{2}$/.test(hora) || !motivo || !aut) fail(422, 'Completa fecha, hora, motivo y quién autorizó.');
  const ev = await readFile(fd.get('evidencia')), id = idgen('PER');
  S.permisos.push({ ID_REGISTRO: id, ID_ESTUDIANTE: st.ID_ESTUDIANTE, ESTUDIANTE: st.NOMBRE_COMPLETO, DNI: st.DNI, GRADO: st.GRADO, SECCION: st.SECCION, FECHA: fecha, HORA_SALIDA: hora, MOTIVO: motivo, AUTORIZADO_POR: aut, FECHA_CREACION: nowStamp(), CREADO_POR: u.USUARIO, EVIDENCIA_ARCHIVO: ev?.url ? id : '', EVIDENCIA_URL: ev?.url || '' });
  const a = S.asist.find(x => x.ID_ESTUDIANTE === st.ID_ESTUDIANTE && x.FECHA === fecha);
  if (a && !a.HORA_SALIDA && a.ESTADO !== 'AUSENTE') Object.assign(a, { HORA_SALIDA: hora, TIPO_SALIDA: 'PERMISO', MOTIVO_SALIDA: motivo, SALIDA_AUTORIZADA_POR: aut, SALIDA_POR: u.USUARIO, FECHA_SALIDA: nowStamp() });
  audit('REGISTRAR_PERMISO', 'PERMISOS', id, st.NOMBRE_COMPLETO + ' · ' + fecha + ' ' + hora + ' · ' + motivo);
  save(); return ok({ id }, 'Salida registrada');
}

/* ---------- justification.php ---------- */
async function justification(fd) {
  const u = requirePerm('attendance.justify'), op = fd.get('op');
  if (op === 'undo') {
    const a = S.asist.find(x => x.ID_ASISTENCIA === clean(fd.get('id'), 40)); if (!a) fail(404, 'Registro no encontrado');
    if (a.ESTADO !== 'JUSTIFICADO') fail(422, 'El registro no está justificado.');
    Object.assign(a, { ESTADO: 'AUSENTE', SIAGIE: 'F', JUSTIFICACION: '', FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO }); delete S.evid[a.ID_ASISTENCIA];
    audit('REVERTIR_JUSTIFICACION', 'ASISTENCIA', a.ID_ASISTENCIA, 'Volvió a FALTA'); save(); return ok();
  }
  const tipo = String(fd.get('tipo') || '').toUpperCase(), reason = clean(fd.get('justificacion'), 500), ev = await readFile(fd.get('evidencia'));
  if (!reason) fail(422, 'El motivo es obligatorio.'); if (!['FALTA', 'TARDANZA'].includes(tipo)) fail(422, 'Tipo de justificación inválido');
  let a;
  if (op === 'justify') {
    a = S.asist.find(x => x.ID_ASISTENCIA === clean(fd.get('id'), 40)); if (!a) fail(404, 'Registro de asistencia no encontrado');
    if (!['AUSENTE', 'TARDANZA'].includes(a.ESTADO)) fail(422, 'Solo se puede justificar una falta o tardanza');
    const ns = a.ESTADO === 'TARDANZA' ? 'PRESENTE' : 'JUSTIFICADO';
    Object.assign(a, { JUSTIFICACION: reason, ESTADO: ns, SIAGIE: ns === 'PRESENTE' ? 'A' : 'J', FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO });
  } else if (op === 'justify_student') {
    const dni = String(fd.get('dni') || '').replace(/\D+/g, ''), date = clean(fd.get('fecha'), 10), st = stByDni(dni);
    if (!/^\d{6,15}$/.test(dni) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(422, 'DNI, fecha, tipo y motivo son obligatorios.'); if (!st) fail(404, 'No existe el estudiante con DNI ' + dni);
    a = S.asist.find(x => x.ID_ESTUDIANTE === st.ID_ESTUDIANTE && x.FECHA === date);
    if (a) {
      const real = realEntry(a);
      if (tipo === 'TARDANZA' && !real) fail(422, 'No hay entrada real para justificar tardanza'); if (tipo === 'FALTA' && real) fail(422, 'Hay entrada registrada: justifique tardanza');
      Object.assign(a, { JUSTIFICACION: reason, ESTADO: real ? 'PRESENTE' : 'JUSTIFICADO', SIAGIE: real ? 'A' : 'J', FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO });
    } else {
      if (tipo === 'TARDANZA') fail(422, 'No hay entrada real para justificar tardanza');
      a = { ID_ASISTENCIA: idgen('AST'), ID_ESTUDIANTE: st.ID_ESTUDIANTE, DNI: st.DNI, ESTUDIANTE: st.NOMBRE_COMPLETO, GRADO: st.GRADO, SECCION: st.SECCION, FECHA: date, HORA: nowTime(), ESTADO: 'JUSTIFICADO', SIAGIE: 'J', MINUTOS_TARDANZA: 0, JUSTIFICACION: reason, ORIGEN: 'JUSTIFICACION', FECHA_CREACION: nowStamp(), CREADO_POR: u.USUARIO }; S.asist.push(a);
    }
  } else fail(400, 'Operación no válida');
  if (ev) S.evid[a.ID_ASISTENCIA] = ev;
  audit('JUSTIFICAR', 'ASISTENCIA', a.ID_ASISTENCIA, tipo + ': ' + reason); save(); return ok({ id: a.ID_ASISTENCIA });
}

/* ---------- crud.php ---------- */
function crud(m, op, d) {
  const u = requireLogin();
  const dupMsg = 'Ya existe un registro con ese dato';
  if (m === 'students') {
    requirePerm('students.manage');
    if (op === 'save') {
      const id = clean(d.ID_ESTUDIANTE, 40) || idgen('EST'), dni = clean(d.DNI, 20);
      if (!/^\d{6,15}$/.test(dni)) fail(422, 'DNI inválido');
      const n = clean(d.NOMBRES, 100), a = clean(d.APELLIDOS, 150); if (!n || !a) fail(422, 'Nombres y apellidos son obligatorios');
      if (S.students.some(s => s.DNI === dni && s.ID_ESTUDIANTE !== id)) fail(409, dupMsg);
      let estado = clean(d.ESTADO || 'ACTIVO', 20).toUpperCase(); if (!['ACTIVO', 'INACTIVO', 'TRASLADADO'].includes(estado)) estado = 'ACTIVO';
      const row = { ID_ESTUDIANTE: id, DNI: dni, NOMBRES: n, APELLIDOS: a, NOMBRE_COMPLETO: (a + ' ' + n).trim(), GRADO: clean(d.GRADO, 30), SECCION: clean(d.SECCION, 20), NIVEL: clean(d.NIVEL, 50), TURNO: clean(d.TURNO, 30), ESTADO: estado };
      const old = stById(id); if (old) Object.assign(old, row, { FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO }); else S.students.push({ ...row, FECHA_CREACION: nowStamp(), CREADO_POR: u.USUARIO });
      audit('GUARDAR', 'ESTUDIANTES', id, row.NOMBRE_COMPLETO); save(); return ok({ id }, 'Estudiante guardado');
    }
    if (op === 'transfer' || op === 'delete' || op === 'reactivate') {
      const id = clean(d.id, 40); if (!id) fail(422, 'ID de estudiante requerido'); const st = stById(id);
      if (op !== 'reactivate') requirePerm('students.delete'); if (!st) fail(404, 'Estudiante no encontrado');
      if (op === 'transfer') { Object.assign(st, { ESTADO: 'TRASLADADO', FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO }); audit('TRASLADAR', 'ESTUDIANTES', id, 'Estudiante trasladado: ' + st.NOMBRE_COMPLETO); save(); return ok({ mode: 'TRASLADADO' }, 'Estudiante marcado como trasladado'); }
      if (op === 'reactivate') { Object.assign(st, { ESTADO: 'ACTIVO', FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO }); audit('REACTIVAR', 'ESTUDIANTES', id); save(); return ok(null, 'Estudiante reactivado'); }
      const na = S.asist.filter(a => a.ID_ESTUDIANTE === id).length, np = S.parents.filter(x => x.ID_ESTUDIANTE === id).length;
      if (na || np) fail(409, 'No se puede eliminar definitivamente porque el estudiante tiene ' + (na ? na + ' asistencia(s)' : 'historial de asistencia') + ' y ' + (np ? np + ' padre(s)/apoderado(s) relacionado(s)' : 'datos de apoderado relacionados') + '. Usa la opción 🚚 Trasladar para conservar el historial.');
      S.students = S.students.filter(s => s.ID_ESTUDIANTE !== id); audit('ELIMINAR_DEFINITIVO', 'ESTUDIANTES', id, 'Sin asistencias ni padres relacionados'); save(); return ok({ mode: 'ELIMINADO' }, 'Estudiante eliminado definitivamente de la base de datos');
    }
  }
  if (m === 'attendance') return attendanceOps(op, d, u);
  if (m === 'parents') {
    requirePerm('parents.manage');
    if (op === 'save') {
      const id = clean(d.ID_PADRE, 40) || idgen('PAD'), dniEst = String(d.DNI_ESTUDIANTE || '').replace(/\D+/g, '');
      if (!/^\d{8}$/.test(dniEst)) fail(422, 'El DNI del estudiante debe tener exactamente 8 dígitos');
      const st = stByDni(dniEst); if (!st) fail(404, 'No existe el estudiante con DNI ' + dniEst);
      const dp = clean(d.DNI_PADRE, 20); if (dp && !/^\d{6,15}$/.test(dp)) fail(422, 'DNI del padre/apoderado inválido');
      const n = clean(d.NOMBRES, 100), a = clean(d.APELLIDOS, 150), correo = clean(d.CORREO, 150); if (correo && !/^\S+@\S+\.\S+$/.test(correo)) fail(422, 'Correo del apoderado inválido');
      const row = { ID_PADRE: id, DNI_PADRE: dp, NOMBRES: n, APELLIDOS: a, NOMBRE_COMPLETO: (a + ' ' + n).trim(), TELEFONO: clean(d.TELEFONO, 30), CORREO: correo, PARENTESCO: clean(d.PARENTESCO, 50), ID_ESTUDIANTE: st.ID_ESTUDIANTE, DNI_ESTUDIANTE: st.DNI, ESTUDIANTE: st.NOMBRE_COMPLETO, ESTADO: 'ACTIVO' };
      const old = S.parents.find(x => x.ID_PADRE === id); if (old) Object.assign(old, row, { FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO }); else S.parents.push({ ...row, FECHA_CREACION: nowStamp(), CREADO_POR: u.USUARIO });
      audit('GUARDAR', 'PADRES', id, 'Relacionado al DNI estudiante ' + st.DNI); save(); return ok({ id }, 'Padre/apoderado guardado');
    }
    if (op === 'delete') { const id = clean(d.id, 40); if (!id) fail(422, 'ID requerido'); S.parents = S.parents.filter(x => x.ID_PADRE !== id); audit('ELIMINAR', 'PADRES', id); save(); return ok(null, 'Padre/apoderado eliminado'); }
  }
  if (m === 'users') {
    requirePerm('users.manage');
    if (op === 'save') {
      const id = clean(d.ID_USUARIO, 40) || idgen('USR'), pass = String(d.password || ''), role = clean(d.ROL || 'AUXILIAR', 50).toUpperCase();
      if (!S.roles.some(r => r.ROL === role && r.ACTIVO)) fail(422, 'Rol no válido');
      const old = S.users.find(x => x.ID_USUARIO === id);
      if (pass) {
        const uname = clean(d.USUARIO, 120); if (!uname) fail(422, 'Usuario requerido');
        if (S.users.some(x => x.USUARIO.toLowerCase() === uname.toLowerCase() && x.ID_USUARIO !== id)) fail(409, dupMsg);
        const row = { USUARIO: uname, NOMBRE: clean(d.NOMBRE, 180), CORREO: clean(d.CORREO || '', 180), ROL: role, PASSWORD_HASH: hashPw(pass), ESTADO: 'ACTIVO' };
        if (old) Object.assign(old, row); else S.users.push({ ID_USUARIO: id, ...row, FECHA_CREACION: nowStamp(), CREADO_POR: u.USUARIO });
      } else {
        if (!old) fail(422, 'La contraseña es obligatoria para un usuario nuevo');
        Object.assign(old, { NOMBRE: clean(d.NOMBRE, 180), CORREO: clean(d.CORREO || '', 180), ROL: role, ESTADO: d.ESTADO || 'ACTIVO' });
      }
      if (Array.isArray(d.permissions)) {
        const sel = new Set(d.permissions.map(String)), base = new Set(S.rolePerms[role] || []), up = {};
        PERM_LIST.forEach(pm => { const want = sel.has(pm.PERMISO), has = base.has(pm.PERMISO); if (want !== has) up[pm.PERMISO] = want; });
        S.userPerms[id] = up;
      }
      audit('GUARDAR', 'USUARIOS', id, 'Rol ' + role + ' y permisos actualizados'); save(); return ok(null, 'Usuario y permisos guardados');
    }
    if (op === 'save_role') {
      const role = String(d.ROL || '').trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_'), name = clean(d.NOMBRE || role, 100);
      if (!role || role.length > 50) fail(422, 'Nombre de rol inválido');
      const valid = new Set(PERM_LIST.map(x => x.PERMISO)), ps = [...new Set((Array.isArray(d.permissions) ? d.permissions : []).map(String))].filter(x => valid.has(x));
      const old = S.roles.find(r => r.ROL === role); if (old) Object.assign(old, { NOMBRE: name, ACTIVO: 1 }); else S.roles.push({ ROL: role, NOMBRE: name, ES_SISTEMA: 0, ACTIVO: 1 });
      S.rolePerms[role] = ps; audit('GUARDAR', 'ROLES', role, 'Permisos: ' + ps.join(',')); save(); return ok({ ROL: role }, 'Rol guardado');
    }
    if (op === 'toggle') {
      const t = S.users.find(x => x.ID_USUARIO === clean(d.id, 40)); if (!t) fail(404, 'Usuario no encontrado'); if (t.USUARIO === u.USUARIO) fail(409, 'No puedes desactivar tu propia cuenta');
      t.ESTADO = String(t.ESTADO).toUpperCase() === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO'; audit(t.ESTADO === 'ACTIVO' ? 'REACTIVAR' : 'DESACTIVAR', 'USUARIOS', t.ID_USUARIO, t.USUARIO); save(); return ok({ estado: t.ESTADO }, 'Estado actualizado');
    }
  }
  if (m === 'schedule') {
    requirePerm('config.manage'); const day = clean(d.DIA, 20).toLowerCase(); if (!DAYS.includes(day)) fail(422, 'Día inválido');
    if (op === 'save_day') {
      const entry = t8(clean(d.HORA_ENTRADA, 8)), late = t8(clean(d.HORA_TARDANZA, 8)), close = t8(clean(d.HORA_CIERRE, 8)), tol = parseInt(d.MINUTOS_TOLERANCIA || 0, 10), active = String(d.ACTIVO || 'ACTIVO').toUpperCase() === 'INACTIVO' ? 'INACTIVO' : 'ACTIVO';
      const rx = /^\d{2}:\d{2}:\d{2}$/; if (!rx.test(entry) || !rx.test(late) || !rx.test(close)) fail(422, 'Horas inválidas');
      if (entry >= late || late >= close) fail(422, 'La hora de entrada debe ser menor que la hora de tardanza'); if (tol < 0 || tol > 120 || isNaN(tol)) fail(422, 'Tolerancia inválida');
      const row = { DIA: day, HORA_ENTRADA: entry, HORA_TARDANZA: late, HORA_CIERRE: close, MINUTOS_TOLERANCIA: tol, ACTIVO: active }, old = S.control.find(x => x.DIA === day); if (old) Object.assign(old, row); else S.control.push(row);
      const td = today(); if (day === dayName(td)) { const j = S.jornadas.find(x => x.FECHA === td); if (!j) S.jornadas.push({ ID_JORNADA: idgen('JOR'), FECHA: td, HORA_CIERRE: close, ESTADO: 'ABIERTA' }); else if (active === 'ACTIVO' && close > nowTime()) { S.asist = S.asist.filter(a => !(a.FECHA === td && a.ORIGEN === 'CIERRE_JORNADA')); Object.assign(j, { HORA_CIERRE: close, ESTADO: 'ABIERTA', CERRADA_EN: null, CERRADA_POR: null }); } else j.HORA_CIERRE = close; }
      audit('GUARDAR', 'JORNADA', day, 'Horario ' + day + ': entrada ' + entry + ', tardanza ' + late + ', cierre ' + close + ', tolerancia ' + tol + ', estado ' + active); save(); return ok({ day, HORA_CIERRE: close }, 'Horario guardado y sincronizado');
    }
    if (op === 'delete_day') { S.control = S.control.filter(x => x.DIA !== day); audit('ELIMINAR', 'JORNADA', day, 'Horario eliminado'); save(); return ok(null, 'Horario eliminado'); }
  }
  if (m === 'config') {
    requirePerm('config.manage');
    if (op === 'test_mail') fail(500, 'No se pudo enviar el correo de prueba: el modo local no tiene conexión a Internet.');
    if (op === 'save') {
      const allowed = ['HORA_ENTRADA_DEFAULT', 'HORA_TARDANZA_DEFAULT', 'HORA_CIERRE_DEFAULT', 'MINUTOS_TOLERANCIA_DEFAULT', 'AUTO_CIERRE_ASISTENCIA', 'EMAIL_NOTIFICATIONS_ENABLED', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURITY', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM', 'SMTP_FROM_NAME', 'SMS_NOTIFICATIONS_ENABLED', 'SMS_GATEWAY_TOKEN', 'QR_ENTRADA_INICIO', 'QR_ENTRADA_FIN', 'QR_SALIDA_INICIO', 'QR_SALIDA_FIN', 'REGISTRO_SALIDAS_HABILITADO'];
      const times = ['HORA_ENTRADA_DEFAULT', 'HORA_TARDANZA_DEFAULT', 'HORA_CIERRE_DEFAULT', 'QR_ENTRADA_INICIO', 'QR_ENTRADA_FIN', 'QR_SALIDA_INICIO', 'QR_SALIDA_FIN'];
      Object.entries(d.settings || {}).forEach(([k, v]) => {
        if (!allowed.includes(k)) return; v = typeof v === 'object' ? JSON.stringify(v) : String(v);
        if (times.includes(k) && !/^\d{2}:\d{2}(:\d{2})?$/.test(v)) fail(422, 'Hora inválida para ' + k);
        if (k === 'MINUTOS_TOLERANCIA_DEFAULT' && (!/^\d+$/.test(v) || +v > 120)) fail(422, 'Tolerancia inválida');
        if (['REGISTRO_SALIDAS_HABILITADO', 'AUTO_CIERRE_ASISTENCIA'].includes(k) && !['0', '1'].includes(v)) fail(422, 'Valor inválido para ' + k);
        S.config[k] = v;
      });
      audit('GUARDAR', 'CONFIGURACION', 'JORNADA', 'Horarios de jornada actualizados por ' + u.USUARIO); save(); return ok(null, 'Configuración de jornada guardada');
    }
  }
  fail(400, 'Operación no válida');
}

function attendanceOps(op, d, u) {
  const need = p => requirePerm(p);
  if (op === 'register') {
    if (String(d.tipoSalida || '').toUpperCase() === 'PERMISO') need('permissions.create'); else need('attendance.register');
    const raw = String(d.qrCode ?? d.dni ?? '').trim();
    if (!/^\d{6,15}$/.test(raw)) fail(422, 'QR inválido. Este sistema solo acepta un QR generado por el sistema cuyo contenido sea el DNI.');
    const st = stByDni(raw); if (!st) fail(404, 'No existe un estudiante registrado con el DNI ' + raw + '. Primero registra al estudiante.');
    if (String(st.ESTADO).toUpperCase() !== 'ACTIVO') fail(409, 'El estudiante está ' + st.ESTADO.toLowerCase() + ' y no puede registrar asistencia.');
    const date = today(), time = nowTime(), sd = schoolDay(date); if (!sd.lectivo) fail(409, 'Día no lectivo: ' + sd.motivo + '. No se registra asistencia.');
    let tipo = clean(d.tipo || 'AUTO', 10).toUpperCase();
    if (tipo === 'AUTO') {
      const ein = t8(cfg('QR_ENTRADA_INICIO', '06:00:00')), efin = t8(cfg('QR_ENTRADA_FIN', '09:00:00')), sin = t8(cfg('QR_SALIDA_INICIO', '12:00:00')), sfin = t8(cfg('QR_SALIDA_FIN', '16:00:00'));
      if (time >= ein && time <= efin) tipo = 'ENTRADA'; else if (time >= sin && time <= sfin) tipo = 'SALIDA';
      else fail(409, 'Fuera del horario configurado para entrada o salida. Horarios: entrada ' + ein.slice(0, 5) + '–' + efin.slice(0, 5) + ' / salida ' + sin.slice(0, 5) + '–' + sfin.slice(0, 5) + '.');
    }
    if (!['ENTRADA', 'SALIDA'].includes(tipo)) tipo = 'ENTRADA';
    const existing = S.asist.find(a => a.ID_ESTUDIANTE === st.ID_ESTUDIANTE && a.FECHA === date);
    if (tipo === 'SALIDA') {
      const req = clean(d.tipoSalida || 'NORMAL', 30).toUpperCase();
      if (req !== 'PERMISO' && cfg('REGISTRO_SALIDAS_HABILITADO', '1') !== '1') fail(403, 'El registro de salidas está deshabilitado por administración.');
      if (!existing) fail(409, 'No se puede registrar salida: el estudiante no tiene una entrada registrada hoy.');
      if (existing.ESTADO === 'AUSENTE') fail(409, 'No se puede registrar salida porque el estudiante figura como falta.');
      if (existing.HORA_SALIDA) fail(409, 'La salida ya fue registrada hoy a las ' + existing.HORA_SALIDA + '.');
      const ts2 = ['NORMAL', 'ANTICIPADA', 'PERMISO'].includes(req) ? req : 'NORMAL', motivo = clean(d.motivoSalida, 500), aut = clean(d.autorizadoPor, 180);
      Object.assign(existing, { HORA_SALIDA: time, TIPO_SALIDA: ts2, MOTIVO_SALIDA: motivo || null, SALIDA_AUTORIZADA_POR: aut || null, SALIDA_POR: u.USUARIO, FECHA_SALIDA: nowStamp(), FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO });
      audit('REGISTRAR_SALIDA', 'ASISTENCIA', existing.ID_ASISTENCIA, 'Salida ' + ts2 + ' QR / DNI ' + raw + ' a las ' + time + (motivo ? ' · ' + motivo : '')); save();
      return ok({ student: st, mode: 'SALIDA', state: existing.ESTADO, time, entryTime: existing.HORA, exitTime: time, attendanceId: existing.ID_ASISTENCIA, mailQueued: 0, mailSent: 0, mailErrors: 0, smsQueued: 0 }, 'Salida registrada');
    }
    const jr = S.jornadas.find(j => j.FECHA === date); if (jr && String(jr.ESTADO).toUpperCase() === 'CERRADA') fail(409, 'La jornada de entrada ya está cerrada para hoy');
    if (existing) fail(409, 'La entrada ya fue registrada hoy a las ' + existing.HORA + '. Cambia el lector a modo SALIDA para registrar la salida.');
    const c = S.control.find(x => x.DIA === dayName(date)), lateStart = t8(c?.HORA_TARDANZA ?? cfg('HORA_TARDANZA_DEFAULT', '07:30:00')), tol = parseInt(c?.MINUTOS_TOLERANCIA ?? cfg('MINUTOS_TOLERANCIA_DEFAULT', '0'), 10) || 0;
    const late = ts(date, time) >= ts(date, lateStart) + tol * 60000, mins = late ? Math.max(0, Math.round((ts(date, time) - ts(date, lateStart)) / 60000)) : 0, state = late ? 'TARDANZA' : 'PRESENTE', id = idgen('AST');
    S.asist.push({ ID_ASISTENCIA: id, ID_ESTUDIANTE: st.ID_ESTUDIANTE, DNI: st.DNI, ESTUDIANTE: st.NOMBRE_COMPLETO, GRADO: st.GRADO, SECCION: st.SECCION, FECHA: date, HORA: time, ESTADO: state, SIAGIE: state === 'PRESENTE' ? 'P' : 'T', MINUTOS_TARDANZA: mins, ORIGEN: 'QR_DNI', FECHA_CREACION: nowStamp(), CREADO_POR: u.USUARIO });
    audit('REGISTRAR', 'ASISTENCIA', id, 'QR generado por sistema / DNI ' + raw); save();
    return ok({ student: st, mode: 'ENTRADA', state, time, entryTime: time, exitTime: null, minutes: mins, attendanceId: id, mailQueued: 0, mailSent: 0, mailErrors: 0, smsQueued: 0 }, 'Entrada registrada');
  }
  if (op === 'close') {
    need('attendance.justify'); const date = clean(d.fecha || today(), 10), sd = schoolDay(date); if (!sd.lectivo) fail(409, 'No se puede cerrar una jornada no lectiva: ' + sd.motivo);
    let j = S.jornadas.find(x => x.FECHA === date); const ctl = S.control.find(x => x.DIA === dayName(date));
    if (!j) { j = { ID_JORNADA: idgen('JOR'), FECHA: date, HORA_CIERRE: ctl?.HORA_CIERRE || t8(cfg('HORA_CIERRE_DEFAULT', '08:00:00')), ESTADO: 'ABIERTA' }; S.jornadas.push(j); }
    if (String(j.ESTADO).toUpperCase() === 'CERRADA') return ok({ count: 0 }, 'La jornada ya estaba cerrada');
    const have = new Set(S.asist.filter(a => a.FECHA === date).map(a => a.ID_ESTUDIANTE)), pend = S.students.filter(s => s.ESTADO === 'ACTIVO' && !have.has(s.ID_ESTUDIANTE));
    pend.forEach(st => S.asist.push({ ID_ASISTENCIA: idgen('AST'), ID_ESTUDIANTE: st.ID_ESTUDIANTE, DNI: st.DNI, ESTUDIANTE: st.NOMBRE_COMPLETO, GRADO: st.GRADO, SECCION: st.SECCION, FECHA: date, HORA: j.HORA_CIERRE, ESTADO: 'AUSENTE', SIAGIE: 'F', MINUTOS_TARDANZA: 0, ORIGEN: 'CIERRE_JORNADA', FECHA_CREACION: nowStamp(), CREADO_POR: u.USUARIO }));
    Object.assign(j, { ESTADO: 'CERRADA', CERRADA_EN: nowStamp(), CERRADA_POR: u.USUARIO }); audit('CIERRE_JORNADA', 'ASISTENCIA', date, 'Pendientes convertidos en falta: ' + pend.length); save(); return ok({ count: pend.length }, 'Jornada cerrada');
  }
  if (op === 'create_historical_record') {
    need('attendance.register'); const sid = clean(d.student_id, 40), date = String(d.fecha || '').trim(), state = clean(d.estado, 20).toUpperCase(); let time = clean(d.hora, 8); const reason = clean(d.motivo, 500);
    if (!sid || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today() || !['PRESENTE', 'TARDANZA'].includes(state) || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time) || reason.length < 5) fail(422, 'Verifica la fecha, estado, hora y motivo (mínimo 5 caracteres).');
    time = t8(time); const st = stById(sid); if (!st || st.ESTADO !== 'ACTIVO') fail(404, 'Estudiante no encontrado.');
    if (S.asist.some(a => a.ID_ESTUDIANTE === sid && a.FECHA === date)) fail(409, 'Ya existe una asistencia en esta fecha. Actualiza la lista y edita ese registro.');
    let mins = 0; if (state === 'TARDANZA') { const c = S.control.find(x => x.DIA === dayName(date)), lt = t8(c?.HORA_TARDANZA ?? cfg('HORA_TARDANZA_DEFAULT', '07:30:00')); mins = Math.max(1, Math.ceil((ts(date, time) - ts(date, lt)) / 60000)); }
    const id = idgen('AST'); S.asist.push({ ID_ASISTENCIA: id, ID_ESTUDIANTE: sid, DNI: st.DNI, ESTUDIANTE: st.NOMBRE_COMPLETO, GRADO: st.GRADO, SECCION: st.SECCION, FECHA: date, HORA: time, ESTADO: state, SIAGIE: state === 'PRESENTE' ? 'A' : 'T', MINUTOS_TARDANZA: mins, ORIGEN: 'CORRECCION_MANUAL', FECHA_CREACION: nowStamp(), CREADO_POR: u.USUARIO });
    audit('CREAR_ASISTENCIA_HISTORICA', 'ASISTENCIA', id, 'Estudiante: ' + st.NOMBRE_COMPLETO + ' · Fecha: ' + date + ' · Sin registro previo → ' + state + ' · Hora: ' + time + ' · Motivo: ' + reason); save(); return ok(null, 'Asistencia histórica registrada.');
  }
  if (op === 'modify_record') {
    need('attendance.register'); const id = clean(d.id, 40), state = clean(d.estado, 20).toUpperCase(); let time = clean(d.hora, 8); const reason = clean(d.motivo, 500);
    if (!id || !['PRESENTE', 'TARDANZA', 'AUSENTE'].includes(state) || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time) || reason.length < 5) fail(422, 'Indica un estado válido, la hora real y un motivo de al menos 5 caracteres.');
    time = t8(time); const r = S.asist.find(a => a.ID_ASISTENCIA === id); if (!r) fail(404, 'Registro no encontrado.');
    const old = r.ESTADO; if (!['AUSENTE', 'PRESENTE', 'TARDANZA'].includes(old)) fail(409, 'Este estado requiere una corrección especial; no se modificó.');
    if (state === 'AUSENTE' && old !== 'AUSENTE') fail(409, 'No se permite convertir una entrada real en falta desde esta opción.');
    if (state === 'TARDANZA' && String(r.JUSTIFICACION || '').trim()) fail(409, 'Esta asistencia tiene una justificación. Revisa la justificación antes de marcar tardanza.');
    let mins = 0; if (state === 'TARDANZA') { const c = S.control.find(x => x.DIA === dayName(r.FECHA)), lt = t8(c?.HORA_TARDANZA ?? cfg('HORA_TARDANZA_DEFAULT', '07:30:00')); mins = Math.max(1, Math.ceil((ts(r.FECHA, time) - ts(r.FECHA, lt)) / 60000)); }
    const oldTime = r.HORA; Object.assign(r, { ESTADO: state, SIAGIE: { PRESENTE: 'A', TARDANZA: 'T', AUSENTE: 'F' }[state], HORA: time, MINUTOS_TARDANZA: mins, ORIGEN: 'CORRECCION_MANUAL', FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO });
    audit('MODIFICAR_ASISTENCIA', 'ASISTENCIA', id, 'Estudiante: ' + r.ESTUDIANTE + ' · Fecha: ' + r.FECHA + ' · Estado anterior: ' + old + ' · Estado nuevo: ' + state + ' · Hora anterior: ' + oldTime + ' · Hora nueva: ' + time + ' · Motivo: ' + reason); save(); return ok(null, 'Asistencia corregida correctamente.');
  }
  if (op === 'absence_to_present') {
    need('attendance.register'); const id = clean(d.id, 40); let time = clean(d.hora, 8); const reason = clean(d.motivo, 500);
    if (!id || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time) || reason.length < 5) fail(422, 'Indica estudiante, hora válida y motivo (mínimo 5 caracteres).');
    const r = S.asist.find(a => a.ID_ASISTENCIA === id); if (!r) fail(404, 'Registro no encontrado.'); if (r.ESTADO !== 'AUSENTE') fail(409, 'Solo puedes convertir una falta existente en asistió.');
    Object.assign(r, { ESTADO: 'PRESENTE', SIAGIE: 'A', HORA: t8(time), MINUTOS_TARDANZA: 0, ORIGEN: 'CORRECCION_MANUAL', FECHA_ACTUALIZACION: nowStamp(), ACTUALIZADO_POR: u.USUARIO });
    audit('CORREGIR_FALTA_A_PRESENTE', 'ASISTENCIA', id, 'Estudiante: ' + r.ESTUDIANTE + ' · Fecha: ' + r.FECHA + ' · Hora: ' + t8(time) + ' · Motivo: ' + reason + ' · Estado previo: AUSENTE'); save(); return ok(null, 'Falta corregida a asistió');
  }
  if (op === 'correct') {
    need('attendance.register'); const id = clean(d.id, 40); let entry = clean(d.horaEntrada, 8), exit = clean(d.horaSalida, 8); const reason = clean(d.motivo, 500);
    if (!id || !reason) fail(422, 'Indica el registro y el motivo de la corrección.');
    if (entry && !/^\d{2}:\d{2}(:\d{2})?$/.test(entry)) fail(422, 'Hora de entrada inválida.'); if (exit && !/^\d{2}:\d{2}(:\d{2})?$/.test(exit)) fail(422, 'Hora de salida inválida.');
    const r = S.asist.find(a => a.ID_ASISTENCIA === id); if (!r) fail(404, 'Registro no encontrado.');
    r.HORA = entry ? t8(entry) : r.HORA; r.HORA_SALIDA = exit ? t8(exit) : null; r.FECHA_ACTUALIZACION = nowStamp(); r.ACTUALIZADO_POR = u.USUARIO;
    audit('CORREGIR_ENTRADA_SALIDA', 'ASISTENCIA', id, 'Entrada: ' + r.HORA + ' · Salida: ' + (exit ? t8(exit) : 'sin salida') + ' · Motivo: ' + reason); save(); return ok(null, 'Entrada/salida corregida y registrada en auditoría');
  }
  fail(400, 'Operación no válida');
}

/* ---------- calendar.php / incidents.php ---------- */
function calendarApi(method, p, d) {
  requireLogin();
  if (method === 'GET') { const y = +(p.get('year') || new Date().getFullYear()); return ok({ national: holidays(y), overrides: S.calendar.filter(x => x.FECHA.startsWith(String(y))) }); }
  requirePerm('config.manage'); const date = clean(d.date, 10), type = String(d.type || '').toUpperCase(), reason = clean(d.reason, 255);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(422, 'Fecha inválida'); if (!['LECTIVO', 'FERIADO', 'SUSPENSION', 'VACACIONES', 'RESET'].includes(type)) fail(422, 'Tipo no válido');
  S.calendar = S.calendar.filter(x => x.FECHA !== date);
  if (type !== 'RESET') S.calendar.push({ FECHA: date, TIPO: type, MOTIVO: reason || 'Sin clases', FUENTE: 'MANUAL' });
  audit('CALENDARIO', 'CALENDARIO', date, type + ': ' + reason); save(); return ok(null, 'Calendario actualizado');
}
function incidentsApi(method, p, d) {
  const u = requireLogin(), action = p.get('action');
  if (action === 'students') { requirePerm('incidents.view'); return ok(S.students.filter(s => s.ESTADO === 'ACTIVO').sort(sortGrade).map(s => ({ ID_ESTUDIANTE: s.ID_ESTUDIANTE, NOMBRE_COMPLETO: s.NOMBRE_COMPLETO, DNI: s.DNI, GRADO: s.GRADO, SECCION: s.SECCION }))); }
  if (action === 'list') {
    requirePerm('incidents.view'); const q = p.get('q'), f = p.get('fecha'), t = p.get('tipo'), g = p.get('grado'), s = (p.get('seccion') || '').toUpperCase();
    return ok(S.incidents.filter(x => matchQ(x, q) && (!f || x.FECHA === f) && (!t || x.TIPO === t) && gradeMatch(x.GRADO, g) && (!s || String(x.SECCION).toUpperCase() === s)).sort((a, b) => (b.FECHA + b.HORA).localeCompare(a.FECHA + a.HORA)));
  }
  if (action === 'retry') return ok({ sent: 0, errors: 0 });
  requirePerm('incidents.create'); const ids = Array.isArray(d.students) ? d.students : [], desc = clean(d.descripcion, 5000);
  if (!ids.length || !desc) fail(422, 'Selecciona estudiantes y describe el incidente.');
  let n = 0; ids.forEach(id => { const st = stById(id); if (!st) return; const correos = S.parents.filter(x => x.ID_ESTUDIANTE === id && x.CORREO).length; S.incidents.push({ ID_INCIDENTE: idgen('INC'), ID_ESTUDIANTE: id, ESTUDIANTE: st.NOMBRE_COMPLETO, DNI: st.DNI, GRADO: st.GRADO, SECCION: st.SECCION, FECHA: clean(d.fecha || today(), 10), HORA: clean(d.hora || nowTime().slice(0, 5), 8), TIPO: clean(d.tipo || 'OTRO', 40), DESCRIPCION: desc, REGISTRADO_POR_NOMBRE: u.NOMBRE || u.USUARIO, CORREOS_TOTAL: correos, CORREOS_ENVIADOS: 0, CORREOS_ERROR: 0 }); n++; });
  audit('REGISTRAR', 'INCIDENTES', '', n + ' estudiante(s): ' + desc.slice(0, 120)); save(); return ok({ students: n, emailsSent: 0, emailPending: 0, emailErrors: 0 }, 'Incidente registrado');
}

/* ---------- respaldo ---------- */
async function backupRestore(fd) {
  requirePerm('config.manage'); const f = fd.get('backup'); if (!f) fail(422, 'Selecciona un archivo de respaldo.');
  let data; try { data = JSON.parse(await f.text()); } catch (e) { fail(422, 'El respaldo debe ser un archivo .json creado por este sistema.'); }
  if (!data || !Array.isArray(data.students) || !Array.isArray(data.asist)) fail(422, 'El archivo no parece un respaldo válido.');
  S = data; save(); return ok(null, 'Copia restaurada correctamente.');
}

/* ---------- descargas (reemplazo de api/export.php, monthly_report.php, backup.php) ---------- */
function download(name, text, type = 'text/csv;charset=utf-8') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const csv = (cols, rows) => [cols.join(';'), ...rows.map(r => cols.map(c => '"' + String(r[c] ?? '').replace(/"/g, '""') + '"').join(';'))].join('\r\n');
window.localNav = function (url) {
  try {
    const u = new URL(url, location.href), type = u.searchParams.get('type'), p = u.searchParams, file = u.pathname.split('/').pop();
    if (file === 'backup.php') { const copy = { ...S }; return download('respaldo_asistencia_' + today() + '.json', JSON.stringify(copy), 'application/json'); }
    if (file === 'monthly_report.php') {
      const month = p.get('month') || today().slice(0, 7), g = p.get('grade'), s = (p.get('section') || '').toUpperCase();
      const rows = S.students.filter(x => x.ESTADO !== 'TRASLADADO' && gradeMatch(x.GRADO, g) && (!s || String(x.SECCION).toUpperCase() === s)).sort(sortGrade).map(st => { const r = S.asist.filter(a => a.ID_ESTUDIANTE === st.ID_ESTUDIANTE && a.FECHA.startsWith(month)), c = k => r.filter(a => a.ESTADO === k).length, tot = r.length; return { DNI: st.DNI, ESTUDIANTE: st.NOMBRE_COMPLETO, GRADO: st.GRADO, SECCION: st.SECCION, ASISTIO: c('PRESENTE'), TARDANZAS: c('TARDANZA'), FALTAS: c('AUSENTE'), JUSTIFICADAS: c('JUSTIFICADO'), PORCENTAJE: tot ? Math.round((c('PRESENTE') + c('TARDANZA')) * 1000 / tot) / 10 + '%' : '—' }; });
      const cols = ['DNI', 'ESTUDIANTE', 'GRADO', 'SECCION', 'ASISTIO', 'TARDANZAS', 'FALTAS', 'JUSTIFICADAS', 'PORCENTAJE'];
      if (p.get('format') === 'csv') return download('reporte_mensual_' + month + '.csv', csv(cols, rows));
      const w = window.open('', '_blank'); if (!w) return;
      w.document.write('<!doctype html><meta charset="utf-8"><title>Reporte mensual ' + month + '</title><style>body{font-family:Arial;margin:24px}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid #999;padding:5px 8px;text-align:left}th{background:#e5e7eb}</style><h2>I.E. Agropecuario N.º 18 · Reporte mensual ' + month + '</h2><table><thead><tr>' + cols.map(c => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + cols.map(c => '<td>' + String(r[c]).replace(/</g, '&lt;') + '</td>').join('') + '</tr>').join('') + '</tbody></table><script>window.onload=()=>setTimeout(()=>print(),300)<\/script>'); w.document.close(); return;
    }
    if (type === 'students') return download('estudiantes.csv', csv(['DNI', 'APELLIDOS', 'NOMBRES', 'GRADO', 'SECCION', 'NIVEL', 'TURNO', 'ESTADO'], S.students));
    if (type === 'attendance') return download('asistencia.csv', csv(['FECHA', 'HORA', 'HORA_SALIDA', 'DNI', 'ESTUDIANTE', 'GRADO', 'SECCION', 'ESTADO', 'ORIGEN'], S.asist));
    if (type === 'attendance_filtered') { const from = p.get('from') || '0000', to = p.get('to') || '9999', st = p.get('estado'), q = p.get('q'); return download('asistencia_filtrada.csv', csv(['FECHA', 'HORA', 'HORA_SALIDA', 'DNI', 'ESTUDIANTE', 'GRADO', 'SECCION', 'ESTADO', 'JUSTIFICACION'], S.asist.filter(a => a.FECHA >= from && a.FECHA <= to && (!st || a.ESTADO === st) && matchQ(a, q)))); }
    if (type === 'entry_history' || type === 'exit_history') { const e = type === 'entry_history', r = dataApi(new URLSearchParams({ action: 'movement_history', type: e ? 'ENTRADA' : 'SALIDA', from: p.get('from') || today(), to: p.get('to') || today(), grade: p.get('grade') || '', section: p.get('section') || '', q: p.get('q') || '' })).body.data; return download(type + '.csv', csv(e ? ['FECHA', 'HORA_ENTRADA', 'DNI', 'ESTUDIANTE', 'GRADO', 'SECCION', 'ESTADO', 'ORIGEN'] : ['FECHA', 'HORA_SALIDA', 'DNI', 'ESTUDIANTE', 'GRADO', 'SECCION', 'TIPO_SALIDA', 'MOTIVO_SALIDA'], r)); }
    if (type === 'history_matrix') { const r = dataApi(new URLSearchParams({ action: 'history_matrix', month: p.get('month') || today().slice(0, 7), grade: p.get('grade') || '', section: p.get('section') || '', dni: p.get('dni') || '', name: p.get('name') || '' })).body.data, cols = ['DNI', 'ESTUDIANTE', 'GRADO', 'SECCION', ...r.days, 'A', 'T', 'F', 'J'], mk = { PRESENTE: 'A', TARDANZA: 'T', AUSENTE: 'F', JUSTIFICADO: 'J' }; return download('historial_mensual.csv', csv(cols, r.rows.map(x => { const o = { DNI: x.student.DNI, ESTUDIANTE: x.student.NOMBRE_COMPLETO, GRADO: x.student.GRADO, SECCION: x.student.SECCION, A: x.counts.PRESENTE, T: x.counts.TARDANZA, F: x.counts.AUSENTE, J: x.counts.JUSTIFICADO }; r.days.forEach(d => o[d] = mk[x.marks[d]?.state] || ''); return o; }))); }
    alert('Esta exportación no está disponible en modo local.');
  } catch (e) { alert('No se pudo exportar: ' + e.message); }
};

/* ---------- enrutador de fetch ---------- */
const realFetch = window.fetch ? window.fetch.bind(window) : null;
window.fetch = async function (url, opts = {}) {
  const u = String(url);
  if (!u.startsWith('api/')) { if (realFetch) return realFetch(url, opts); throw new Error('fetch no disponible'); }
  let res;
  try {
    const [path, qs] = u.slice(4).split('?'), p = new URLSearchParams(qs || ''), method = String(opts.method || 'GET').toUpperCase();
    let fd = null, d = {};
    if (opts.body instanceof FormData) fd = opts.body; else if (typeof opts.body === 'string' && opts.body) { try { d = JSON.parse(opts.body); } catch (e) { d = {}; } }
    switch (path) {
      case 'auth.php': res = authApi(p.get('action'), d); break;
      case 'data.php': res = dataApi(p); break;
      case 'crud.php': res = crud(p.get('module'), p.get('op'), d); break;
      case 'calendar.php': res = calendarApi(method, p, d); break;
      case 'incidents.php': res = incidentsApi(method, p, d); break;
      case 'permission_history.php': res = permHistory(p); break;
      case 'permission_register.php': res = await permRegister(fd); break;
      case 'justification.php': res = await justification(fd); break;
      case 'users_delete.php': { requirePerm('users.manage'); const me = curUser(), t = S.users.find(x => x.ID_USUARIO === clean(d.id, 40)); if (!t) fail(404, 'Usuario no encontrado'); if (t.ID_USUARIO === me.ID_USUARIO) fail(409, 'No puedes eliminar tu propia cuenta'); S.users = S.users.filter(x => x !== t); delete S.userPerms[t.ID_USUARIO]; audit('ELIMINAR', 'USUARIOS', t.ID_USUARIO, t.USUARIO); save(); res = ok(null, 'Usuario eliminado'); break; }
      case 'process_mail_queue.php': requireLogin(); res = { status: 200, body: { success: true, processed: 0, sent: 0, errors: 0, message: 'Correo desactivado en modo local' } }; break;
      case 'backup.php': res = await backupRestore(fd); break;
      case 'import_excel.php': case 'import_history.php': res = { status: 200, body: { success: false, ok: false, message: 'La importación de Excel no está disponible en modo local (sin servidor). Agrega los estudiantes manualmente.' } }; break;
      default: res = { status: 404, body: { success: false, message: 'Recurso no disponible en modo local: ' + path } };
    }
  } catch (e) {
    res = e instanceof HttpErr ? { status: e.status, body: { success: false, message: e.message, data: null } } : { status: 500, body: { success: false, message: 'Error interno: ' + (e && e.message || e), data: null } };
    if (!(e instanceof HttpErr)) console.error(e);
  }
  return new Response(JSON.stringify(res.body), { status: res.status, headers: { 'Content-Type': 'application/json' } });
};

load();
window.__localBackend = { get state() { return S; }, reset() { try { localStorage.removeItem(KEY); localStorage.removeItem(SKEY); } catch (e) {} location.reload(); } };
})();

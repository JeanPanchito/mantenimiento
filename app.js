/* ===== Utilidades ===== */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const pad2=n=>String(n).padStart(2,'0');
const today=()=>{const d=new Date();return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`};
const fdate=s=>s?String(s).split('-').reverse().join('.'):'';
const nowStamp=()=>new Date().toLocaleString('es-PE');
const norm=s=>String(s||'').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
function toast(m){const t=document.createElement('div');t.className='toast';t.textContent=m;document.body.append(t);setTimeout(()=>t.remove(),2600)}
function getP(o,p){return p.split('.').reduce((a,k)=>a==null?a:a[k],o)}
function setP(o,p,v){const ks=p.split('.');let a=o;ks.slice(0,-1).forEach((k,i)=>{if(a[k]==null)a[k]=/^\d+$/.test(ks[i+1])?[]:{};a=a[k]});a[ks.at(-1)]=v}

/* ===== Almacenamiento local (IndexedDB) ===== */
const DB={db:null,mem:{},
 open(){return new Promise(r=>{try{const q=indexedDB.open('mantto',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>{this.db=q.result;r()};q.onerror=()=>r()}catch(e){r()}})},
 get(k){return new Promise(r=>{if(!this.db)return r(this.mem[k]);try{const q=this.db.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>r(q.result);q.onerror=()=>r(undefined)}catch(e){r(this.mem[k])}})},
 set(k,v){this.mem[k]=v;return new Promise(r=>{if(!this.db)return r(false);const mal=e=>{console.warn('guardar',k,e);if(!this.av){this.av=1;setTimeout(()=>this.av=0,15000);toast('⚠ No se pudo guardar en el teléfono. Libere espacio y no cierre la app.')}r(false)};
  try{const t=this.db.transaction('kv','readwrite');t.oncomplete=()=>r(true);t.onabort=()=>mal(t.error);t.objectStore('kv').put(v,k)}catch(e){mal(e)}})}};

const COLS=['config','personal','activos','ordenes','avances','reportes','alin','pedidos','tarjetas','sobre','materiales'];
const DOCS=['avances','reportes','alin','pedidos','tarjetas','sobre'];
const S={};
const TEXTOS=[['centro','Centro / sede (cabecera de reportes)','PLANTA PRINCIPAL'],['jefatura','Jefatura o área (subtítulo de formatos)','Jefatura de Mantenimiento'],['area','Cargo que firma la aprobación (pie)','Supervisor de Mantenimiento'],['gerencia','Gerencia / departamento (sobretiempo)','GERENCIA DE OPERACIONES / MANTENIMIENTO'],['gerCorta','Gerencia abreviada (sobretiempo)','GO / MANT'],['dep','Dependencia solicitante por defecto (tarjeta)','MANT'],['almacen','Almacén por defecto','A001'],['centroSAP','Centro SAP / ERP','1000'],['color','Color de los formatos (hex)','#1F3A5F']];
const DEF={
 config:()=>({...Object.fromEntries(TEXTOS.map(t=>[t[0],t[2]])),empresa:'',ruc:'',logo:null,me:'',sync:{},delq:[]}),
 personal:()=>[],activos:()=>[],ordenes:()=>[],avances:()=>[],reportes:()=>[],alin:()=>[],pedidos:()=>[],tarjetas:()=>[],sobre:()=>[],materiales:()=>[]};
const save=k=>{if(PS===k){clearTimeout(PT);PS=null}const n=JN;const pr=DB.set(k,S[k]).then(ok=>{if(ok&&n===JN){try{localStorage.removeItem('mantto_diario')}catch(_){}JR=null;if(!PS)setSaved()}return ok});if(typeof Cloud!=='undefined')Cloud.soon();return pr};
/* Autoguardado: lo escrito va al instante a un diario de respaldo y, 0,4 s después, a la base del teléfono */
let PS=null,PT=0,JR=null,JN=0;
function flush(){if(PS)return save(PS);return Promise.resolve(true)}
function later(col){if(PS&&PS!==col)flush();PS=col;clearTimeout(PT);PT=setTimeout(flush,400)}
function diario(col,id,k,v){JN++;if(!JR||JR.id!==id)JR={col,id,ch:{}};JR.ch[k]=v;try{localStorage.setItem('mantto_diario',JSON.stringify(JR))}catch(_){}}
function recuperaDiario(){try{const j=JSON.parse(localStorage.getItem('mantto_diario')||'null');if(!j)return;const d=S[j.col]?.find(r=>r.id===j.id);if(d){for(const k in j.ch)setP(d,k,j.ch[k]);touch(d);DB.set(j.col,S[j.col]).then(ok=>ok&&localStorage.removeItem('mantto_diario'))}}catch(_){}}
function setSaved(t){const e=$('#sv');if(e)e.textContent=t||'✓ Guardado '+new Date().toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit'})}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush()});addEventListener('pagehide',()=>flush());
const touch=r=>{r.actualizado=Date.now();r._d=1;return r};
const live=k=>S[k].filter(r=>!r._del);

/* ===== Activos · jerarquía ISO 14224 ===== */
const NIVELES={3:'Instalación',4:'Planta / Unidad',5:'Sección / Sistema',6:'Unidad de equipo (TAG)',7:'Subunidad',8:'Componente / ítem mantenible',9:'Parte'};
const CLASES=['Bomba','Compresor','Motor eléctrico','Turbina de vapor','Turbina de gas','Ventilador / soplador','Agitador / mezclador','Caja de engranajes','Generador eléctrico','Motor de combustión','Intercambiador de calor','Aeroenfriador','Recipiente a presión','Válvula','Tanque','Filtro','Instrumento','Tubería','Grúa / izaje','Otro'];
let ACT={},TAG={};
function buildEqIndex(){ACT={};TAG={};for(const a of live('activos')){ACT[a.id]=a;TAG[norm(a.codigo)]=a}}
function anc(a,n){let x=a,g=0;while(x&&x.nivel>n&&g++<10)x=ACT[x.padre_id];return x&&x.nivel==n?x:null}
function eq(tag){const a=TAG[norm(String(tag||'').trim())];if(!a)return null;const pl=anc(a,4),si=anc(a,5);
 return{tag:a.codigo,idEq:a.idEq||'',denom:a.nombre||'',clase:a.clase||'',tipo:(a.tipo||a.clase||'').toUpperCase(),planta:pl?.codigo||'',unidad:pl?`${pl.nombre||''}${pl.nombre?' - ':''}${pl.codigo}`:'',sistema:a.sistema||si?.nombre||'',fab:a.fabricante||'',modelo:a.modelo||'',crit:a.criticidad||'',producto:a.producto||'',nivel:a.nivel,a}}
function searchEq(q,n=12,minN=6){q=norm(q).replace(/\s+/g,'');if(q.length<2)return[];const q2=q.replace(/-/g,''),a=[],b=[];
 for(const k in TAG){const x=TAG[k];if(x.nivel<minN)continue;const t2=k.replace(/[\s-]/g,'');if(k.startsWith(q)||t2.startsWith(q2)||(x.idEq&&q.length>=3&&String(x.idEq).startsWith(q)))a.push(x);else if(t2.includes(q2)||norm(x.nombre).replace(/\s/g,'').includes(q))b.push(x);if(a.length>=n)break}
 return a.concat(b).slice(0,n)}

/* ===== Personas y roles ===== */
const ROLES={ADMIN:'Administrador',SUP:'Supervisor',PLAN:'Planificador',TEC:'Técnico'};
const ESPEC=['Mecánico','Eléctrico','Instrumentista','Civil','Soldador','Tubero','Electromecánico','Predictivo','Lubricación','Otro'];
const P=id=>id?S.personal.find(p=>!p._del&&(p.id===id||p.ficha&&p.ficha===id)):null;
const isSup=p=>!!p&&['ADMIN','SUP'].includes(p.rol);
const isGestor=p=>!!p&&['ADMIN','SUP','PLAN'].includes(p.rol);
let PROFILE=null; // perfil en la nube
function me(){if(PROFILE){const p=S.personal.find(x=>!x._del&&PROFILE.ficha&&x.ficha===PROFILE.ficha);return p?{...p,rol:PROFILE.rol}:{id:PROFILE.id,ficha:PROFILE.ficha,nombre:PROFILE.nombre,rol:PROFILE.rol,firma:null}}return P(S.config.me)}
const sups=()=>live('personal').filter(isSup);
const optsP=(list,sel,blank='— seleccionar —',key='id')=>`<option value="">${blank}</option>`+list.map(p=>`<option value="${esc(p[key]||p.id)}"${(p[key]||p.id)===sel||p.id===sel?' selected':''}>${esc(p.nombre)}${p.ficha?' · '+esc(p.ficha):''}</option>`).join('');

/* ===== Modales, firma ===== */
function modal(html){const m=document.createElement('div');m.className='modal';m.innerHTML=`<div class="box">${html}</div>`;document.body.append(m);return m}
function sigModal(title,saved){return new Promise(res=>{
 const m=modal(`<h3 style="margin-top:0">${esc(title)}</h3><canvas class="pad"></canvas><p class="mut">Firme con el dedo dentro del recuadro.</p><div class="row"><button data-a="clr">Limpiar</button>${saved?'<button data-a="saved">Usar firma registrada</button>':''}<button data-a="img">Cargar imagen</button><span style="flex:1"></span><button data-a="no">Cancelar</button><button class="p" data-a="ok">Aceptar</button></div><input type="file" accept="image/*" hidden>`);
 const c=$('canvas',m),x=c.getContext('2d');const dpr=devicePixelRatio||1;c.width=c.clientWidth*dpr;c.height=c.clientHeight*dpr;x.scale(dpr,dpr);x.lineWidth=2.2;x.lineCap='round';x.lineJoin='round';x.strokeStyle='#0a1f8f';let draw=false,dirty=false,last;
 const pt=e=>{const r=c.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
 c.onpointerdown=e=>{draw=true;dirty=true;last=pt(e);c.setPointerCapture(e.pointerId)};
 c.onpointermove=e=>{if(!draw)return;const p=pt(e);x.beginPath();x.moveTo(...last);x.lineTo(...p);x.stroke();last=p};
 c.onpointerup=()=>draw=false;
 const done=v=>{m.remove();res(v)};
 $('input',m).onchange=async e=>{const f=e.target.files[0];if(f)done(await fileToData(f,600,'image/png'))};
 m.onclick=e=>{const a=e.target.dataset.a;if(!a)return;
  if(a==='clr'){x.clearRect(0,0,c.width,c.height);dirty=false}
  if(a==='saved')done(saved);if(a==='no')done(null);if(a==='img')$('input',m).click();
  if(a==='ok')done(dirty?trimCanvas(c):null)}})}
function trimCanvas(c){const x=c.getContext('2d'),{width:w,height:h}=c,d=x.getImageData(0,0,w,h).data;let t=h,l=w,r=0,b=0;
 for(let y=0;y<h;y++)for(let i=0;i<w;i++)if(d[(y*w+i)*4+3]){if(y<t)t=y;if(y>b)b=y;if(i<l)l=i;if(i>r)r=i}
 if(r<l)return null;const o=document.createElement('canvas');o.width=r-l+12;o.height=b-t+12;o.getContext('2d').drawImage(c,l-6,t-6,o.width,o.height,0,0,o.width,o.height);return o.toDataURL('image/png')}
function fileToData(f,max=1280,type='image/jpeg'){return new Promise((res,rej)=>{const u=URL.createObjectURL(f),i=new Image();i.onload=()=>{const k=Math.min(1,max/Math.max(i.width,i.height));const c=document.createElement('canvas');c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);const x=c.getContext('2d');if(type==='image/jpeg'){x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height)}x.drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL(type,.72))};i.onerror=rej;i.src=u})}
const sigBox=(src,attr,ph='Tocar para firmar')=>`<div class="sig" ${attr}>${src?`<img alt="firma" src="${esc(src)}">`:esc(ph)}</div>`;

/* ===== Autocompletado ===== */
function suggest(inp,src,pick){const w=inp.parentElement;w.classList.add('sug');let ul,items=[],sel=0;
 const close=()=>{ul?.remove();ul=null};
 const show=()=>{items=src(inp.value);close();if(!items.length)return;ul=document.createElement('ul');ul.innerHTML=items.map((it,i)=>`<li data-i="${i}" class="${i===sel?'on':''}">${esc(it.label)}<small>${esc(it.sub||'')}</small></li>`).join('');w.append(ul);ul.onpointerdown=e=>{const li=e.target.closest('li');if(li){e.preventDefault();choose(+li.dataset.i)}}};
 const choose=i=>{const it=items[i];if(!it)return;inp.value=it.value;close();pick(it);inp.dispatchEvent(new Event('input',{bubbles:true}))};
 inp.addEventListener('input',e=>{if(e.isTrusted){sel=0;show()}});
 inp.addEventListener('keydown',e=>{if(!ul)return;if(e.key==='ArrowDown'){sel=Math.min(sel+1,items.length-1);show();e.preventDefault()}if(e.key==='ArrowUp'){sel=Math.max(sel-1,0);show();e.preventDefault()}if(e.key==='Enter'){choose(sel);e.preventDefault()}if(e.key==='Escape')close()});
 inp.addEventListener('blur',()=>setTimeout(close,150))}
const tagSrc=q=>searchEq(q).map(a=>({label:a.codigo,sub:`${a.idEq?'ID '+a.idEq+' · ':''}${a.nombre||''}${anc(a,4)?' · '+anc(a,4).codigo:''}`,value:a.codigo,a}));
const omSrc=q=>{q=norm(q);return misOM().filter(o=>o.estado!=='Cerrada'&&(norm(o.om).includes(q)||norm(o.tag).includes(q))).slice(0,10).map(o=>({label:`OM ${o.om} · ${o.tag}`,sub:o.desc,value:o.om,o}))};
const matSrc=q=>{q=norm(q);if(q.length<2)return[];return S.materiales.filter(m=>norm(m.desc).includes(q)||norm(m.codigo).includes(q)).slice(0,12).map(m=>({label:m.desc,sub:`${m.codigo||'sin código'} · ${m.um}`,value:m.desc,m}))};

/* ===== Guardar / compartir archivos ===== */
let DL=null;try{window.claude?.use?.('downloads').then(n=>DL=n).catch(()=>{})}catch(e){}
async function saveFile(name,blob){
 if(DL){try{await DL.save({filename:name,data:blob});toast('Archivo guardado');return}catch(e){if(e?.code==='declined')return false;}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000)}
function offerFile(name,blob,label='Archivo listo'){const f=new File([blob],name,{type:blob.type});const can=!DL&&navigator.canShare?.({files:[f]});
 const m=modal(`<h3 style="margin-top:0">${esc(label)}</h3><p class="mut">${esc(name)}</p><div class="row"><button class="p" data-a="dl">Descargar</button>${can?'<button data-a="sh">Compartir (WhatsApp, correo…)</button>':''}<span style="flex:1"></span><button data-a="x">Cerrar</button></div>`);
 m.onclick=async e=>{const a=e.target.dataset.a;if(a==='dl')await saveFile(name,blob);if(a==='sh'){try{await navigator.share({files:[f],title:name})}catch(_){}}if(a==='x'||a==='dl')m.remove()}}

/* ===== Navegación ===== */
const ICON=p=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const VIEWS=[['inicio','Programa','<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>'],['resumen','Resumen','<path d="M4 19V5M4 19h16M8 15l3-4 3 2 5-6"/>'],['avances','Avances','<path d="M3 20h18M6 16v-4M11 16V8M16 16v-6M21 16V4"/>'],['reportes','Reportes','<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>'],['alineamiento','Alineam.','<circle cx="6" cy="12" r="3"/><circle cx="18" cy="12" r="3"/><path d="M9 12h6M2 12h1M21 12h1"/>'],['materiales','Materiales','<path d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8"/>'],['tarjetas','Tarjeta','<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h6M7 14h10"/>'],['sobretiempo','Sobretiempo','<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'],['datos','Datos','<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>']];
let EDIT=null,PEND=null;
function route(){brand();fillWho();const v=location.hash.slice(1)||'inicio';$('#nav').innerHTML=VIEWS.map(([k,l,i])=>`<a href="#${k}" class="${k===v?'on':''}">${ICON(i)}${l}</a>`).join('');EDIT=null;if(PEND){const p=PEND;PEND=null;app().onclick=null;return openEditor(p.col,p.id)}render(v)}
function go(col,id){PEND={col,id};const h=hashOf(col);if(location.hash.slice(1)===h)route();else location.hash=h}
function render(v){app().onclick=null;const f={inicio:vInicio,resumen:vResumen,avances:()=>vList('avances'),reportes:()=>vList('reportes'),alineamiento:()=>vList('alin'),materiales:()=>vList('pedidos'),tarjetas:()=>vList('tarjetas'),sobretiempo:()=>vList('sobre'),datos:vDatos}[v]||vInicio;window.scrollTo(0,0);f()}
const app=()=>$('#app');

/* ===== Programa diario ===== */
let progFilter='hoy';
const EST=['Programada','En ejecución','Paralizada','Terminada','Cerrada'];
const pillC=e=>({'Programada':'Abierta','En ejecución':'enviado','Paralizada':'bad','Terminada':'aprobado','Cerrada':'Cerrada'}[e]||esc(e));
const misOM=()=>{const u=me(),l=live('ordenes');if(!u||isGestor(u))return l;return l.filter(o=>(o.tecnicos||[]).some(t=>t&&(t===u.ficha||t===u.id)))};
const avOf=om=>live('avances').filter(a=>a.om&&a.om===om).sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||''));
function syncOM(om){const o=live('ordenes').find(x=>x.om===om);if(!o||o.arch)return;const av=avOf(om);if(!av.length)return;const l=av.at(-1);const n={avance:+l.pct||0,estado:o.estado==='Cerrada'?o.estado:(l.estadoOM||'En ejecución'),ultAv:l.fecha};if(n.avance===o.avance&&n.estado===o.estado&&n.ultAv===o.ultAv)return;Object.assign(o,n);touch(o);save('ordenes')}
function vInicio(){const u=me(),sup=isGestor(u),hoy=today(),MO=misOM();
 const list=MO.filter(o=>progFilter==='todas'||(progFilter==='hoy'?(o.fecha===hoy||o.estado==='En ejecución'||o.estado==='Paralizada'):o.estado!=='Cerrada')).sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||''));
 const pend=['reportes','alin','avances','pedidos'].reduce((t,c)=>t+live(c).filter(r=>r.estado==='enviado').length,0);
 app().innerHTML=`<div class="hero"><div class="mut">${esc(new Date().toLocaleDateString('es-PE',{weekday:'long',day:'numeric',month:'long'}))}${u?' · '+esc(u.nombre):''}</div>
 <div class="stats"><div><div class="big">${MO.filter(o=>o.fecha===hoy).length}</div><div class="mut">trabajos hoy</div></div><div><div class="big">${MO.filter(o=>o.estado==='En ejecución').length}</div><div class="mut">en ejecución</div></div><div><div class="big">${live('avances').filter(a=>a.fecha===hoy).length}</div><div class="mut">avances de hoy</div></div><div><div class="big">${pend}</div><div class="mut">por revisar</div></div><div><div class="big">${live('activos').filter(a=>+a.nivel===6).length}</div><div class="mut">equipos en BD</div></div></div></div>
 ${rescateCard()}${sup&&!S.config.logo?'<div class="card"><b>Falta el logo de la empresa para los PDF.</b> <a href="#datos" id="goLogo">Cargarlo en Datos › Empresa</a></div>':''}${u?'':'<div class="card"><b>Primero elija su nombre</b> arriba a la derecha. Si aún no hay personal, regístrelo en <a href="#datos">Datos › Personal</a>.</div>'}${!live('activos').length&&isGestor(u)?'<div class="card"><b>Aún no hay equipos cargados.</b> Cárguelos con la plantilla ISO 14224 en <a href="#datos" id="goAct">Datos › Activos</a>.</div>':''}
 ${sup?`<div class="card"><h3 style="margin-top:0">Programar trabajo</h3><form id="fo" class="grid">
  <label>Tag del equipo<div><input name="tag" required autocomplete="off" placeholder="Ej. DP1-P-119-A"></div></label>
  <label>N° OM<input name="om" required inputmode="numeric" placeholder="4023…"></label>
  <label>Fecha<input name="fecha" type="date" value="${hoy}"></label>
  <label>Prioridad<select name="prioridad">${['ALTA','MEDIA','BAJA','EMERGENCIA'].map(x=>`<option>${x}</option>`).join('')}</select></label>
  <label style="grid-column:1/-1">Descripción de la orden<input name="desc" placeholder="Ej. Cambio de sello mecánico"></label>
  <label style="grid-column:1/-1">Técnicos asignados<select id="addTec">${optsP(live('personal').filter(p=>p.rol==='TEC'),'','+ agregar técnico','ficha')}</select><div id="tecs" class="row" style="margin-top:6px"></div></label>
  <div id="eqinfo" class="mut" style="grid-column:1/-1"></div>
  <div class="row" style="grid-column:1/-1"><button class="p">Agregar al programa</button><button type="button" id="imp">Importar programa (Excel/CSV)</button><button type="button" id="paste">Pegar desde Excel</button></div></form><input type="file" id="impf" accept=".xlsx,.xls,.csv,.txt" hidden></div>`:''}
 <div class="card"><div class="row"><h3 style="margin:0;flex:1 0 100%">Órdenes</h3>${[['hoy','Hoy y en curso'],['abiertas','Abiertas'],['todas','Todas']].map(([k,l])=>`<button class="s${progFilter===k?' p':''}" data-f="${k}">${l}</button>`).join('')}</div>
 <div id="ol">${list.map(oItem).join('')||'<p class="mut">No hay órdenes en este filtro. '+(sup?'Agregue la primera arriba o importe el programa del día.':'Su supervisor debe cargar el programa del día, o impórtelo desde Datos › Respaldo.')+'</p>'}</div></div>`;
 hookRescate();$$('[data-f]').forEach(b=>b.onclick=()=>{progFilter=b.dataset.f;vInicio()});const gl=$('#goLogo');if(gl)gl.onclick=()=>{dTab='empresa'};const ga=$('#goAct');if(ga)ga.onclick=()=>{dTab='activos'};
 $('#ol').onchange=e=>{const id=e.target.dataset.est;if(id){const o=S.ordenes.find(x=>x.id===id);o.estado=e.target.value;touch(o);save('ordenes');vInicio()}};
 $('#ol').onclick=e=>{const b=e.target.closest('button[data-a]');if(!b)return;const o=S.ordenes.find(x=>x.id===b.dataset.id);oAction(b.dataset.a,o)};
 if(!sup)return;
 const fo=$('#fo'),tecs=[];const drawT=()=>$('#tecs').innerHTML=tecs.map(id=>`<button type="button" class="s" data-rm="${esc(id)}">${esc(P(id)?.nombre||id)} ✕</button>`).join('');
 $('#addTec').onchange=e=>{if(e.target.value&&!tecs.includes(e.target.value))tecs.push(e.target.value);e.target.value='';drawT()};
 $('#tecs').onclick=e=>{const id=e.target.dataset.rm;if(id){tecs.splice(tecs.indexOf(id),1);drawT()}};
 suggest(fo.tag,tagSrc,it=>{const x=eq(it.value);$('#eqinfo').textContent=x?`${x.idEq?'ID '+x.idEq+' · ':''}${x.denom} · ${x.unidad} · ${x.tipo} · Criticidad ${x.crit}`:''});
 fo.onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(fo));d.tag=d.tag.trim().toUpperCase();const x=eq(d.tag);if(!x&&!confirmInline('El tag no está en la base de equipos. Se agregará igual.'))return;
  S.ordenes.push(touch({id:uid(),om:d.om.trim(),tag:d.tag,desc:d.desc,fecha:d.fecha,prioridad:d.prioridad,tipoEq:x?.tipo||'',sup:u.id,tecnicos:[...tecs],estado:'Programada',avance:0,recIng:''}));save('ordenes');toast('Trabajo programado');vInicio()};
 $('#imp').onclick=()=>$('#impf').click();$('#impf').onchange=e=>e.target.files[0]&&importPrograma(e.target.files[0]);
 $('#paste').onclick=pasteProg}
function confirmInline(m){toast(m);return true}
function oItem(o){const x=eq(o.tag),av=avOf(o.om),pc=Math.max(0,Math.min(100,+o.avance||0)),sup=isGestor(me());if(o.estado==='Abierta')o.estado='Programada';
 if(o.arch)return `<div class="item"><div class="t"><b>OM ${esc(o.om)} · ${esc(o.tag)}</b><span>${esc(o.desc||x?.denom||'')}</span><div class="mut">100 % el ${esc(fdate(o.arch.fin))} · archivada el ${esc(fdate(o.arch.f))}</div></div><span class="pill Cerrada">Archivada</span></div>`;
 return `<div class="item"><div class="t"><b>OM ${esc(o.om)} · ${esc(o.tag)}</b><span>${esc(o.desc||x?.denom||'')}</span><div class="mut">Inicio ${esc(fdate(o.fecha))} · ${esc(o.prioridad||'')} · ${esc((o.tecnicos||[]).map(t=>P(t)?.nombre?.split(' ')[0]||t).join(', ')||'sin técnicos')}</div>
 <div style="display:flex;align-items:center;gap:8px;margin-top:6px"><div style="flex:1;height:8px;border-radius:4px;background:var(--line)"><div style="width:${pc}%;height:100%;border-radius:4px;background:var(--acc)"></div></div><b style="font-size:14px">${pc}%</b></div>
 <div class="mut">${av.length?`${av.length} avance(s) · último ${esc(fdate(av.at(-1).fecha))}${av.at(-1).actividades?' · '+esc(av.at(-1).actividades.split('\n')[0].slice(0,70)):''}`:'Sin avances registrados'}</div>
 <div class="row" style="margin-top:6px"><button class="s p" data-a="av" data-id="${o.id}">Avance del día</button><button class="s" data-a="rc" data-id="${o.id}">Reporte final</button><button class="s" data-a="al" data-id="${o.id}">Alineamiento</button><button class="s" data-a="pm" data-id="${o.id}">Materiales</button><button class="s" data-a="tc" data-id="${o.id}">Tarjeta</button>${sup?`<button class="s" data-a="st" data-id="${o.id}">Sobretiempo</button><select data-est="${o.id}" style="width:auto;padding:6px;font-size:14px" aria-label="Estado de la OM">${EST.map(e=>`<option${e===o.estado?' selected':''}>${e}</option>`).join('')}</select><button class="s d" data-a="del" data-id="${o.id}">Borrar</button>`:''}</div></div><span class="pill ${pillC(o.estado)}">${esc(o.estado)}</span></div>`}
function oAction(a,o){if(!o)return;
 if(a==='av'){const ex=live('avances').find(r=>r.om===o.om&&r.fecha===today());return go('avances',ex?ex.id:newDoc('avances',o).id)}
 if(a==='del'){const m=modal(`<p>¿Borrar la OM ${esc(o.om)} del programa? Los reportes ya creados se mantienen.</p><div class="row"><button data-a="n">Cancelar</button><button class="p" data-a="y">Borrar</button></div>`);m.onclick=e=>{if(e.target.dataset.a==='y'){o._del=1;touch(o);save('ordenes');vInicio()}if(e.target.dataset.a)m.remove()};return}
 const col={rc:'reportes',al:'alin',pm:'pedidos',tc:'tarjetas',st:'sobre'}[a];
 const ex=live(col).find(r=>r.om===o.om&&(col!=='sobre'));
 if(ex&&col!=='pedidos')return go(col,ex.id);
 go(col,newDoc(col,o).id)}
const hashOf=c=>({avances:'avances',reportes:'reportes',alin:'alineamiento',pedidos:'materiales',tarjetas:'tarjetas',sobre:'sobretiempo'}[c]);
function pasteProg(){const m=modal(`<h3 style="margin-top:0">Pegar programa</h3><p class="mut">Copie desde Excel las columnas en este orden: <b>TAG · OM · DESCRIPCIÓN · FECHA (opcional) · PRIORIDAD (opcional) · FICHAS técnicos separadas por coma (opcional)</b>.</p><textarea rows="8" placeholder="DP1-P-119-A	40231500	Reparación integral de bomba"></textarea><div class="row" style="margin-top:8px"><button data-a="n">Cancelar</button><button class="p" data-a="y">Cargar</button></div>`);
 m.onclick=e=>{const a=e.target.dataset.a;if(a==='y'){const rows=$('textarea',m).value.split(/\r?\n/).filter(l=>l.trim()).map(l=>l.split(/\t|;/));addProgRows(rows)}if(a)m.remove()}}
async function loadXLSX(){if(window.XLSX)return;await new Promise((r,j)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';s.onload=r;s.onerror=j;document.head.append(s)})}
async function readSheet(f){if(/\.(csv|txt)$/i.test(f.name)){const t=await f.text();return t.split(/\r?\n/).filter(l=>l.trim()).map(l=>l.split(/[;,\t]/))}
 await loadXLSX();const wb=XLSX.read(await f.arrayBuffer(),{cellDates:true});return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,dateNF:'yyyy-mm-dd'}).filter(r=>r.some(c=>String(c??'').trim()))}
async function importPrograma(f){try{addProgRows(await readSheet(f))}catch(e){toast('No se pudo leer el archivo')}}
function addProgRows(rows){if(rows.length&&/TAG/i.test(rows[0][0]))rows.shift();let n=0;const u=me();
 for(const r of rows){const tag=String(r[0]||'').trim().toUpperCase(),om=String(r[1]||'').trim();if(!tag||!om)continue;let f=String(r[3]||'').trim();if(/^\d{1,2}[./-]\d{1,2}[./-]\d{4}$/.test(f)){const[d,mm,y]=f.split(/[./-]/);f=`${y}-${pad2(mm)}-${pad2(d)}`}if(!/^\d{4}-\d{2}-\d{2}/.test(f))f=today();
  const tecs=String(r[5]||'').split(/[ ,/]+/).map(x=>x.trim()).filter(Boolean).map(fi=>P(fi)?.ficha||fi);
  S.ordenes.push(touch({id:uid(),om,tag,desc:String(r[2]||'').trim(),fecha:f.slice(0,10),prioridad:String(r[4]||'MEDIA').toUpperCase(),tipoEq:eq(tag)?.tipo||'',sup:u?.id||'',tecnicos:tecs,estado:'Programada',avance:0,recIng:''}));n++}
 save('ordenes');toast(`${n} trabajos cargados`);vInicio()}

/* ===== Documentos ===== */
const LABEL={avances:['Avances diarios','Reporte diario de avance'],reportes:['Reportes correctivos','Reporte de mantenimiento – orden correctiva'],alin:['Alineamiento de ejes','Reporte de alineamiento y metrología de ejes'],pedidos:['Pedidos de materiales','Pedido de materiales'],tarjetas:['Tarjetas de control','Tarjeta de control de equipos'],sobre:['Sobretiempo','Autorización para trabajo en sobretiempo']};
function personalFrom(o){return (o?.tecnicos||[]).map(id=>{const p=P(id);return{fecha:o.fecha,ficha:p?.ficha||id,nombre:p?.nombre||'',horas:'',firma:null}})}
function newDoc(col,o){const x=eq(o?.tag),u=me(),base={id:uid(),om:o?.om||'',tag:o?.tag||'',creado:nowStamp(),estado:'borrador'};let d;
 const hdr={desc:o?.desc||'',fi:o?.fecha||today(),ff:o?.fecha||today(),permiso:'',recIng:o?.recIng||'',unidad:x?.unidad||'',prioridad:o?.prioridad||'MEDIA',tipoEq:x?.tipo||o?.tipoEq||'',sup:o?.sup||(isSup(u)?u.id:''),personal:personalFrom(o)};
 if(col==='avances'){const prev=avOf(o?.om).at(-1);d={...base,fecha:today(),desc:o?.desc||'',unidad:x?.unidad||'',personal:personalFrom(o).map(p=>({...p,fecha:today()})),actividades:'',pendientes:prev?.pendientes||'',pct:prev?.pct||'',permiso:'',estadoOM:'En ejecución',fotos:[]};if(prev&&!d.personal.length)d.personal=prev.personal.map(p=>({...p,fecha:today(),horas:'',firma:null}))}
 if(col==='reportes'){d={...base,...hdr,antecedentes:'',actividades:'',resultados:'',recomendaciones:'',fotos:[],firmaSup:null};fromAv(d)}
 if(col==='alin')d={...base,...hdr,tol:'0.05',runout:{m:{ee:[],ec:[],pc:[]},b:{ee:[],ec:[],pc:[]}},juegos:{r:[],a:[]},sal:[],dCubos:'',fijo:'',esf:{},bridas:{gs:[],gd:[]},pata:{sin:[],con:[],lai:[]},al:{rh:[],ah:[],rv:[],av:[]},obs:'',firmas:{}};
 if(col==='pedidos')d={...base,fecha:today(),titulo:o?.desc||'',desc:o?.desc||'',unidad:x?.unidad||'',solicitante:u?.id||'',almacen:S.config.almacen,items:[],obs:'',firma:null,supId:isSup(u)?u.id:(o?.sup||''),firmaSup:null};
 if(col==='tarjetas')d={...base,fecha:today(),planta:x?.planta||'',dep:S.config.dep,sistema:x?.sistema||'',producto:x?.producto||'',nl:'',sintoma:'',trabajo:o?.desc||'',recIng:o?.recIng||'',supId:isSup(u)?u.id:(o?.sup||'')};
 if(col==='sobre')d={...base,fecha:today(),filas:(o?.tecnicos||[]).map(id=>{const p=P(id);return{ficha:p?.ficha||id,nombre:p?.nombre||'',fecha:o.fecha,hi:'16:36',hf:'',motivo:motivoST(o,'')}}),actividad:'',aprobador:''};
 S[col].unshift(touch(d));save(col);return d}
/* Una fila por persona: primera y última fecha trabajadas, y suma de horas en la OM */
function juntaPers(l){const o=[],ix={};for(const p of l||[]){const k=String(p.ficha||'').trim()||norm(p.nombre).trim(),q=k&&ix[k];if(!q){const n={...p};o.push(n);if(k)ix[k]=n;continue}
  const f=[q.fecha,q.fin,p.fecha,p.fin].filter(Boolean).sort();q.fecha=f[0]||'';q.fin=f.length&&f.at(-1)!==f[0]?f.at(-1):'';
  const a=num(q.horas),b=num(p.horas);if(b!=null)q.horas=String(Math.round(((a||0)+b)*100)/100);q.firma=q.firma||p.firma;q.nombre=q.nombre||p.nombre}
 return o}
/* Avances que cambiaron después de traerlos al reporte: guarda lo traído (avB texto, avP personal) y actualiza solo lo que nadie editó a mano */
const bloqueAv=a=>`${fdate(a.fecha)} (avance ${a.pct||0} %):\n${(a.actividades||'').trim()}`;
const persAv=(om,ids)=>juntaPers(avOf(om).filter(a=>ids.includes(a.id)).flatMap(a=>(a.personal||[]).map(p=>({...p,fecha:a.fecha}))));
const kP=p=>String(p.ficha||'').trim()||norm(p.nombre).trim();
const resP=l=>Object.fromEntries(l.filter(kP).map(p=>[kP(p),[p.fecha||'',p.fin||'',String(p.horas||''),p.firma?1:0].join('|')]));
const anotaAv=d=>{d.avB=Object.fromEntries(avOf(d.om).filter(a=>d.avIds.includes(a.id)).map(a=>[a.id,bloqueAv(a)]));d.avP=resP(persAv(d.om,d.avIds))};
const avCambio=d=>!!d.avB&&!!d.avIds&&(avOf(d.om).some(a=>d.avB[a.id]!=null&&d.avB[a.id]!==bloqueAv(a))||!igual(resP(persAv(d.om,Object.keys(d.avB))),d.avP));
function refrescaAv(d){if(!avCambio(d))return null;let mano=0;
 for(const a of avOf(d.om)){const v=d.avB[a.id],n=bloqueAv(a);if(v==null||v===n)continue;if((d.actividades||'').includes(v))d.actividades=d.actividades.replace(v,()=>n);else mano++}
 for(const n of persAv(d.om,Object.keys(d.avB))){const k=kP(n);if(!k)continue;const q=d.personal.find(p=>kP(p)===k);if(!q){d.personal.push({...n});continue}
  const v=(d.avP?.[k]||'').split('|');if((q.fecha||'')===v[0]&&(q.fin||'')===(v[1]||'')){q.fecha=n.fecha;q.fin=n.fin||''}if(!String(q.horas||'').trim()||String(q.horas)===v[2])q.horas=n.horas;q.firma=q.firma||n.firma}
 anotaAv(d);return{mano}}
const rango=p=>fdate(p.fecha)+(p.fin&&p.fin!==p.fecha?' - '+fdate(p.fin):'');
/* Permiso del reporte: el del último día (el que llegó al 100 %), con "/ varios" si hubo más de uno. Respeta lo escrito a mano. */
function permisoAv(d,forzar){const av=avOf(d.om).filter(a=>String(a.permiso||'').trim());if(!av.length)return false;const l=av.filter(a=>+a.pct>=100).at(-1)||av.at(-1);
 const v=l.permiso.trim()+(new Set(av.map(a=>norm(a.permiso).trim())).size>1?' / varios':'');if(d.permiso===v||(!forzar&&d.permiso&&d.permiso!==d.permAuto))return false;d.permiso=d.permAuto=v;return true}
function fromAv(d,all){const av=avOf(d.om);if(!av.length)return 0;permisoAv(d,all);if(all||!d.avIds){if(all||!(d.actividades||'').trim()){d.avIds=[];d.personal=[];d.actividades='';d.fotos=[]}else d.avIds=av.filter(a=>d.ff&&a.fecha<=d.ff&&(d.actividades||'').includes(fdate(a.fecha))).map(a=>a.id)}
 d.personal=juntaPers(d.personal);
 const nw=av.filter(a=>!d.avIds.includes(a.id));if(!nw.length)return 0;refrescaAv(d);
 d.fi=[d.fi,av[0].fecha].filter(Boolean).sort()[0];d.ff=av.at(-1).fecha;
 for(const a of nw){d.avIds.push(a.id);(a.personal||[]).forEach(p=>d.personal.push({...p,fecha:a.fecha}));d.personal=juntaPers(d.personal);
  d.actividades=[(d.actividades||'').trim(),bloqueAv(a)].filter(Boolean).join('\n\n');
  (a.fotos||[]).forEach(f=>d.fotos.push({src:f.src,path:f.path,cap:(f.cap?f.cap+' · ':'')+fdate(a.fecha)}))}
 const l=av.at(-1);const lin=`- Al ${fdate(l.fecha)}: avance acumulado ${l.pct||0} % · estado: ${l.estadoOM||'En ejecución'}.`;
 d.resultados=(d.resultados||'').split('\n').filter(x=>!/^- Al \d\d\.\d\d\.\d{4}: avance acumulado/.test(x)).concat(lin).join('\n').trim();
 if(l.pendientes&&!(d.recomendaciones||'').includes(l.pendientes.trim()))d.recomendaciones=[(d.recomendaciones||'').trim(),l.pendientes.trim()].filter(Boolean).join('\n');
 if(all||d.avB||nw.length===av.length)anotaAv(d);
 return nw.length}
function motivoST(o,act){const x=eq(o?.tag);const tipo=(x?.tipo||'equipo').toLowerCase().replace(/^./,c=>c.toUpperCase());return `Trabajos de mantenimiento correctivo en ${tipo} ${o?.tag||''}${act?' ('+act+')':''} de la unidad ${x?.unidad||''} con alta prioridad a solicitud del personal operativo.`}

function vList(col){if(EDIT)return openEditor(EDIT.col,EDIT.id);const [t]=LABEL[col];const L=live(col);const q=listQ[col]||'';
 const f=L.filter(d=>!q||norm(JSON.stringify([d.om,d.tag,d.desc,d.estado])).includes(norm(q)));
 app().innerHTML=`<h2>${t}</h2><div class="row" style="margin-bottom:12px"><input id="q" placeholder="Buscar por OM, tag o estado" value="${esc(q)}" style="flex:1"><button class="p" id="nw">Nuevo</button></div>
 ${col==='avances'?`<div class="card"><h3 style="margin-top:0">Reporte diario consolidado</h3><p class="mut">Junta en un solo PDF todos los avances del día: todas las OMs, equipos y técnicos.</p><div class="row"><input type="date" id="dayD" value="${today()}" style="max-width:200px"><button class="p" id="dayPdf">PDF del día</button></div></div>`:''}
 <div class="card">${f.map(d=>`<div class="item" data-id="${d.id}" style="cursor:pointer"><div class="t"><b>${d.om?'OM '+esc(d.om)+' · ':''}${esc(d.tag||(col==='sobre'?'Sobretiempo '+fdate(d.fecha):'(sin tag)'))}</b><span class="mut">${esc(d.desc||d.trabajo||d.actividad||'')}</span><div class="mut">${col==='avances'?'Avance del '+esc(fdate(d.fecha))+' · '+esc(d.pct||0)+'% · ':''}${esc(d.creado||'')}</div></div><span class="pill ${esc(d.estado)}">${esc(d.estado)}</span></div>`).join('')||'<p class="mut">Aún no hay registros. Créelos desde la pestaña Programa (botón en cada OM) o con Nuevo.</p>'}</div>`;
 $('#q').oninput=e=>{listQ[col]=e.target.value;clearTimeout(vList.t);vList.t=setTimeout(()=>{vList(col);const i=$('#q');i.focus();i.setSelectionRange(i.value.length,i.value.length)},250)};
 const dp=$('#dayPdf');if(dp)dp.onclick=()=>dayPdf($('#dayD').value);
 $('#nw').onclick=()=>pickOM(o=>{const d=newDoc(col,o);openEditor(col,d.id)});
 app().onclick=e=>{const it=e.target.closest('.item[data-id]');if(it&&!EDIT)openEditor(col,it.dataset.id)}}
const listQ={};
function pickOM(cb){const ab=misOM().filter(o=>o.estado!=='Cerrada');const m=modal(`<h3 style="margin-top:0">¿Para qué orden?</h3><label>OM activa<select>${'<option value="">— Sin OM / escribir manualmente —</option>'+ab.map(o=>`<option value="${o.id}">OM ${esc(o.om)} · ${esc(o.tag)} · ${esc(o.desc)}</option>`).join('')}</select></label><div class="row" style="margin-top:10px"><button data-a="n">Cancelar</button><button class="p" data-a="y">Continuar</button></div>`);
 m.onclick=e=>{const a=e.target.dataset.a;if(a==='y'){const o=S.ordenes.find(x=>x.id===$('select',m).value);cb(o||null)}if(a)m.remove()}}

/* ===== Editor genérico ===== */
const bloq=(col,d)=>d.estado==='aprobado'||(d.estado==='enviado'&&!isSup(me()));
function redraw(col,d){if(EDIT?.id===d.id)openEditor(col,d.id,true)}
function openEditor(col,id,keep){flush();const d=S[col].find(x=>x.id===id&&!x._del);if(!d){EDIT=null;return vList(col)}EDIT={col,id};if(col==='reportes'&&!bloq(col,d)&&permisoAv(d)){touch(d);save(col)}
 const y=scrollY,ae=document.activeElement,fk=keep&&ae?.closest?.('#ed')?ae.dataset.b:null,ss=fk&&ae.selectionStart!=null?[ae.selectionStart,ae.selectionEnd]:null,dt=keep&&!!$('#ed details[open]');
 const body={avances:edAV,reportes:edRC,alin:edAL,pedidos:edPM,tarjetas:edTC,sobre:edST}[col](d);
 app().innerHTML=`<div class="row"><button id="back">‹ Volver</button><span class="pill ${esc(d.estado)}">${esc(d.estado)}</span><span class="mut" id="sv">Se guarda solo</span></div><h2 style="margin-top:10px">${esc(LABEL[col][1])}</h2>${avisos(col,d)}<div id="ed">${body}</div>
 <div class="bar">${actions(col,d)}</div>`;
 app().onclick=null;
 $('#back').onclick=()=>{flush();EDIT=null;vList(col)};
 const ed=$('#ed');
 if(bloq(col,d)){ed.addEventListener('click',e=>{if(e.target.closest('.sig')){e.stopImmediatePropagation();toast('Documento bloqueado. Use los botones de abajo para corregirlo.')}},true)}
 ed.addEventListener('input',e=>{const k=e.target.dataset.b;if(!k||bloq(col,d))return;let v=e.target.type==='checkbox'?e.target.checked:e.target.value;setP(d,k,v);d.actualizado=Date.now();diario(col,d.id,k,v);setSaved('Guardando…');later(col);if(e.target.dataset.live)liveCalc(col,d)});
 ed.addEventListener('change',e=>{if(e.target.dataset.b&&!bloq(col,d))save(col)});
 hook(col,d,ed);liveCalc(col,d);
 if(bloq(col,d))$$('input,select,textarea,button',ed).forEach(i=>i.disabled=true);
 const vc=$('#verCopia');if(vc)vc.onclick=()=>verCopias(col,d);
 $('.bar').onclick=e=>{const a=e.target.dataset.a;if(a)docAction(a,col,d)};
 if(dt){const x=$('details',ed);if(x)x.open=true}
 if(!keep)return window.scrollTo(0,0);
 if(fk){const i=$$('[data-b]',ed).find(i=>i.dataset.b===fk);if(i&&!i.disabled){i.focus({preventScroll:true});if(ss)try{i.setSelectionRange(...ss)}catch(_){}}}window.scrollTo(0,y)}
/* Explica en qué estado está el documento y a quién le toca */
function avisos(col,d){const sup=isSup(me());let t='';if(['avances','reportes','alin','pedidos'].includes(col)){
  if(d.estado==='borrador')t=sup?'<b>Borrador.</b> Se guarda solo. El técnico todavía no lo envía a revisión.':'<b>Borrador.</b> Se guarda solo mientras escribe. Cuando termine, toque <b>Enviar al supervisor</b>.';
  if(d.estado==='enviado')t=sup?'<b>Por revisar.</b> Puede corregir cualquier dato; se guarda solo. Con <b>Dar V°B°</b> lo firma y lo cierra con sus cambios, o puede devolverlo al técnico.':'<b>Enviado al supervisor.</b> Está en revisión y no se puede editar. Si le falta algo, toque <b>Corregir</b> y vuelva a enviarlo.';
  if(d.estado==='aprobado')t='<b>Aprobado con V°B°.</b> Está cerrado.'+(sup?' Para cambiar algo toque <b>Reabrir</b>.':'')}
 const nota=d.nota?.t&&d.estado==='borrador'?`<div class="card" style="border-color:var(--acc)"><b>Observación de ${esc(d.nota.por||'supervisor')}</b> · <span class="mut">${esc(d.nota.f||'')}</span><div style="white-space:pre-wrap">${esc(d.nota.t)}</div></div>`:'';
 const cp=COP.some(c=>c.k===col+':'+d.id)?'<div class="card row"><span style="flex:1">Dos personas editaron este documento a la vez. El texto que no quedó está guardado en este teléfono.</span><button id="verCopia">Ver texto</button></div>':'';
 return (t?`<div class="card">${t}</div>`:'')+nota+cp}
let COP=[];
function verCopias(col,d){const k=col+':'+d.id,m=modal(`<h3 style="margin-top:0">Texto guardado de la otra edición</h3>${COP.filter(c=>c.k===k).map(c=>`<p class="mut">${esc(c.f)}</p>${c.it.map(x=>`<label>${esc(x.c)}<textarea readonly rows="4">${esc(x.v)}</textarea></label>`).join('')}`).join('')}<div class="row" style="margin-top:10px"><button data-a="x" class="p">Cerrar</button><button data-a="d" class="d">Descartar</button></div>`);
 m.onclick=e=>{const a=e.target.dataset.a;if(a==='d'){COP=COP.filter(c=>c.k!==k);DB.set('copias',COP);redraw(col,d)}if(a)m.remove()}}
const F=(lbl,k,d,o={})=>`<label${o.full?' style="grid-column:1/-1"':''}>${lbl}${o.ta?`<textarea data-b="${k}" rows="${o.rows||4}" placeholder="${esc(o.ph||'')}">${esc(getP(d,k))}</textarea>`:o.sel?`<select data-b="${k}">${o.sel.map(x=>`<option${x===getP(d,k)?' selected':''}>${esc(x)}</option>`).join('')}</select>`:`<${o.wrap?'div':'span'}${o.wrap?'':' style="display:contents"'}><input data-b="${k}" value="${esc(getP(d,k))}" type="${o.type||'text'}" ${o.ro?'readonly':''} ${o.im?`inputmode="${o.im}"`:''} ${o.id?`id="${o.id}"`:''} ${o.live?'data-live="1"':''} autocomplete="off" placeholder="${esc(o.ph||'')}"></${o.wrap?'div':'span'}>`}</label>`;
const PRIOS=['ALTA','MEDIA','BAJA','EMERGENCIA'];
function hdrFields(d){return `<div class="card grid">${F('N° OM','om',d,{wrap:1,id:'fom',im:'numeric'})}${F('Tag','tag',d,{wrap:1,id:'ftag'})}${F('N° Permiso de trabajo','permiso',d)}${F('Fecha inicio','fi',d,{type:'date'})}${F('Fecha fin','ff',d,{type:'date'})}${F('Descripción de la orden','desc',d,{full:1})}${F('Unidad','unidad',d,{id:'funi'})}${F('Tipo de equipo','tipoEq',d,{id:'ftipo'})}${F('Prioridad','prioridad',d,{sel:PRIOS})}${F('Rec. Ingeniería','recIng',d)}
 <label>Supervisor responsable<select data-b="sup">${optsP(sups(),d.sup)}</select></label></div>`}
function hookHdr(d,ed,col){const fill=tag=>{const x=eq(tag);if(!x)return;d.unidad=x.unidad;d.tipoEq=x.tipo;if('ubicacion'in d){d.ubicacion=x.planta;const ub=$('#fubi',ed);if(ub)ub.value=x.planta}const u=$('#funi',ed),t=$('#ftipo',ed);if(u)u.value=d.unidad;if(t)t.value=d.tipoEq;if(col==='tarjetas'){d.planta=x.planta;d.sistema=d.sistema||x.sistema;d.producto=d.producto||x.producto;['planta','sistema','producto'].forEach(k=>{const i=$(`[data-b="${k}"]`,ed);if(i)i.value=d[k]})}save(col)};
 const ft=$('#ftag',ed),fo=$('#fom',ed);
 if(ft)suggest(ft,tagSrc,it=>{d.tag=it.value;fill(it.value)});
 if(fo)suggest(fo,omSrc,it=>{const o=it.o;d.om=o.om;d.tag=o.tag;if(ft)ft.value=o.tag;if('desc'in d&&!d.desc){d.desc=o.desc;const i=$('[data-b="desc"]',ed);if(i)i.value=o.desc}if(col==='tarjetas'&&!d.trabajo){d.trabajo=o.desc;$('[data-b="trabajo"]',ed).value=o.desc}fill(o.tag)})}
function persTable(d,rg){return `<div class="card"><h3 style="margin-top:0">Personal técnico</h3><div class="scroll"><table><tr>${rg?'<th>Primera fecha</th><th>Última fecha</th>':'<th>Fecha</th>'}<th>Ficha</th><th>Apellidos y nombres</th><th>${rg?'Total horas':'Horas'}</th><th>Firma</th><th></th></tr>
 ${d.personal.map((p,i)=>`<tr><td><input type="date" data-b="personal.${i}.fecha" value="${esc(p.fecha)}"></td>${rg?`<td><input type="date" data-b="personal.${i}.fin" value="${esc(p.fin||p.fecha)}"></td>`:''}<td><input data-b="personal.${i}.ficha" value="${esc(p.ficha)}" inputmode="numeric" data-fi="${i}"></td><td style="min-width:180px"><input data-b="personal.${i}.nombre" value="${esc(p.nombre)}" style="text-align:left"></td><td><input data-b="personal.${i}.horas" value="${esc(p.horas)}" inputmode="decimal"></td><td style="min-width:110px">${sigBox(p.firma,`data-sigp="${i}"`,'Firmar')}</td><td><button class="s d" data-rmp="${i}" aria-label="Quitar">✕</button></td></tr>`).join('')}</table></div>
 <div class="row" style="margin-top:8px"><select id="addP" style="max-width:340px">${optsP(S.personal,'','+ agregar persona')}</select></div></div>`}
const idp=p=>[p.ficha,p.nombre,p.fecha].join('|');
function hookPers(col,d,ed){ed.addEventListener('click',async e=>{const s=e.target.closest('[data-sigp]');if(s){const i=+s.dataset.sigp,p=d.personal[i],k0=idp(p),pp=P(p.ficha);const v=await sigModal('Firma de '+(p.nombre||'técnico'),pp?.firma);if(v){const q=d.personal.includes(p)&&idp(p)===k0?p:d.personal.find(x=>idp(x)===k0);if(!q)return toast('Esa persona ya no está en la lista');q.firma=v;d.actualizado=Date.now();save(col);redraw(col,d)}}
  const r=e.target.dataset.rmp;if(r!=null){d.personal.splice(+r,1);save(col);redraw(col,d)}});
 const a=$('#addP',ed);if(a)a.onchange=()=>{const p=P(a.value);if(p){d.personal.push({fecha:d.fi||today(),ficha:p.ficha,nombre:p.nombre,horas:'',firma:null});save(col);redraw(col,d)}};
 ed.addEventListener('change',e=>{const i=e.target.dataset.fi;if(i!=null){const p=P(e.target.value);if(p){d.personal[i].nombre=p.nombre;save(col);redraw(col,d)}}})}

/* --- Avance diario --- */
function edAV(d){return `<div class="card grid">${F('N° OM','om',d,{wrap:1,id:'fom',im:'numeric'})}${F('Tag','tag',d,{wrap:1,id:'ftag'})}${F('Fecha','fecha',d,{type:'date'})}${F('N° Permiso de trabajo','permiso',d,{ph:'Permiso de este día'})}${F('Descripción de la orden','desc',d,{full:1})}
 <label>% de avance acumulado<input data-b="pct" value="${esc(d.pct)}" type="number" min="0" max="100" inputmode="numeric" placeholder="0 a 100"></label>${F('Estado del trabajo','estadoOM',d,{sel:['En ejecución','Paralizada','Terminada']})}</div>
 ${persTable(d)}<div class="card grid">${F('Actividades realizadas hoy','actividades',d,{ta:1,full:1,rows:6,ph:'- Desmontaje de acoplamiento\n- …'})}${F('Pendientes / observaciones para el siguiente turno','pendientes',d,{ta:1,full:1,ph:'Ej. Falta rodamiento lado libre, en espera de almacén'})}</div>
 <div class="card"><h3 style="margin-top:0">Fotos del día</h3><div class="photos">${d.fotos.map((f,i)=>`<div>${fotoImg(f,i)}<button class="s" data-rmf="${i}">✕</button><input data-b="fotos.${i}.cap" value="${esc(f.cap||'')}" placeholder="Descripción"></div>`).join('')}</div><label style="margin-top:8px"><button type="button" id="addF">+ Agregar fotos</button></label><input type="file" id="ff" accept="image/*" multiple hidden></div>
 ${d.estado==='aprobado'&&d.firmaSup?`<div class="card"><b>V°B° del supervisor</b> · ${esc(d.supN||supName(d))} · ${esc(d.aprobado||'')}<div class="sig" style="cursor:default;margin-top:6px"><img alt="firma" src="${esc(d.firmaSup)}"></div></div>`:''}
 <p class="mut">Al guardar, el % y el estado se reflejan en la OM del programa. El reporte final toma estos avances automáticamente.</p>`}

/* --- Reporte correctivo --- */
function edRC(d){const av=avOf(d.om),n=av.length,nw=av.filter(a=>!(d.avIds||[]).includes(a.id)).length,cb=avCambio(d);return (n?`<div class="card row"><span style="flex:1">Esta OM tiene <b>${n} avance(s) diario(s)</b>${nw?` · <b style="color:var(--acc)">${nw} nuevo(s) sin incluir</b>`:cb?' · <b style="color:var(--acc)">se corrigieron después de traerlos</b>':' · todos incluidos'}.</span>${cb?'<button id="refAv" class="p">Actualizar con las correcciones</button>':''}<button id="fromAv"${nw?' class="p"':''}>Traer avances diarios</button></div>`:'')+hdrFields(d)+persTable(d,1)+`<div class="card grid">${F('Antecedentes (situación encontrada)','antecedentes',d,{ta:1,full:1,ph:'- Se reporta…'})}${F('Actividades correctivas ejecutadas','actividades',d,{ta:1,full:1,rows:8,ph:'- Aplicación de LOTO para bloqueo del equipo\n- …'})}${F('Resultados y conclusiones','resultados',d,{ta:1,full:1,ph:'- Equipo operativo, con prueba funcional exitosa.'})}${F('Recomendaciones','recomendaciones',d,{ta:1,full:1})}</div>
 <div class="card"><h3 style="margin-top:0">Registro fotográfico</h3><div class="photos">${d.fotos.map((f,i)=>`<div>${fotoImg(f,i)}<button class="s" data-rmf="${i}">✕</button><input data-b="fotos.${i}.cap" value="${esc(f.cap||'')}" placeholder="Descripción"></div>`).join('')}</div><label style="margin-top:8px"><button type="button" id="addF">+ Agregar fotos</button></label><input type="file" id="ff" accept="image/*" multiple hidden></div>
 <div class="card"><h3 style="margin-top:0">Firma supervisor responsable</h3>${sigBox(d.firmaSup,'id="sigS"',isSup(me())?'Tocar para firmar (supervisor)':'Pendiente de revisión del supervisor')}</div>`}
const fotoImg=(f,i)=>f.src?`<img src="${esc(f.src)}" alt="foto ${i+1}">`:'<div class="mut" style="aspect-ratio:4/3;display:flex;align-items:center;justify-content:center;border:1px dashed var(--line);border-radius:6px">Descargando…</div>';
function hookPhotos(col,d,ed){const b=$('#addF',ed);if(!b)return;b.onclick=()=>$('#ff',ed).click();$('#ff',ed).onchange=async e=>{const fs=[...e.target.files];if(!fs.length)return;await flush();toast(fs.length>1?`Agregando ${fs.length} fotos…`:'Agregando foto…');let mal=0;for(const f of fs){try{const src=await fileToData(f,1280);d.fotos.push({src,cap:''});d.actualizado=Date.now();await save(col)}catch(_){mal++}}if(mal)toast(`${mal} foto(s) no se pudieron leer`);redraw(col,d)};
 ed.addEventListener('click',e=>{const i=e.target.dataset.rmf;if(i!=null){d.fotos.splice(+i,1);save(col);redraw(col,d)}})}
function hookSupSig(col,d,ed,key='firmaSup',sel='#sigS'){const s=$(sel,ed);if(!s)return;s.onclick=async()=>{const u=me();if(!isSup(u))return toast('Solo un supervisor puede firmar aquí');const v=await sigModal('Firma de '+u.nombre,u.firma);if(v){d[key]=v;if(key==='firmaSup'){d.supFirmo=u.id;d.supN=u.nombre;d.supF=u.ficha||'';d.sup=d.sup||u.id}save(col);redraw(col,d)}}}

/* --- Alineamiento: informe del equipo láser (PDF) --- */
const PJ='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/';
async function loadPdfjs(){if(!window.pdfjsLib)await new Promise((r,j)=>{const s=document.createElement('script');s.src=PJ+'build/pdf.min.js';s.onload=r;s.onerror=()=>{s.remove();j(new Error('red'))};document.head.append(s)});pdfjsLib.GlobalWorkerOptions.workerSrc=PJ+'build/pdf.worker.min.js';return pdfjsLib}
async function pdfPages(f,max=12){const L=await loadPdfjs();const doc=await L.getDocument({data:await f.arrayBuffer(),isEvalSupported:false,standardFontDataUrl:PJ+'standard_fonts/',cMapUrl:PJ+'cmaps/',cMapPacked:true}).promise;const out=[];
 for(let i=1;i<=Math.min(doc.numPages,max);i++){const pg=await doc.getPage(i),v0=pg.getViewport({scale:1}),vp=pg.getViewport({scale:1754/Math.max(v0.width,v0.height)});const c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);await pg.render({canvasContext:c.getContext('2d'),viewport:vp,background:'#fff'}).promise;out.push(c.toDataURL('image/jpeg',.85));c.width=c.height=0}
 const n=doc.numPages;doc.destroy();return{out,n}}
function laserCard(d){const l=d.laser;return `<div class="card"><h3 style="margin-top:0">Informe del equipo láser</h3>${l?`<p><b>${esc(l.nombre)}</b> · ${(d.fotos||[]).length} de ${esc(l.paginas)} página(s) · ${esc(l.fecha)}</p><div class="photos">${(d.fotos||[]).map((f,i)=>`<div>${fotoImg(f,i)}</div>`).join('')}</div><div class="row" style="margin-top:8px"><button id="lasB">Reemplazar PDF</button><button id="lasX" class="d">Quitar</button></div>`:`<p class="mut">Si midió con equipo láser, cargue el PDF que genera. El reporte sale con una carátula y el informe completo desde la hoja 2; no hace falta llenar las tablas.</p><button id="lasB">Cargar informe láser (PDF)</button>`}<input type="file" id="lasF" accept="application/pdf,.pdf" hidden></div>`}
function hookLaser(col,d,ed){$('#lasB',ed).onclick=()=>$('#lasF',ed).click();
 $('#lasF',ed).onchange=async e=>{const f=e.target.files[0];if(!f)return;await flush();toast('Leyendo el PDF…');let r;try{r=await pdfPages(f)}catch(er){console.warn(er);return toast(er.name==='PasswordException'?'El PDF tiene contraseña. Expórtelo sin contraseña.':er.message==='red'?'Falta internet para leer el PDF la primera vez':'No se pudo leer ese PDF')}
  if(bloq(col,d))return toast('El documento ya no se puede editar');d.fotos=r.out.map((src,i)=>({src,cap:'Página '+(i+1)}));d.laser={nombre:f.name,paginas:r.n,fecha:nowStamp()};touch(d);await save(col);toast(r.n>r.out.length?`Se cargaron las primeras ${r.out.length} de ${r.n} páginas`:`Informe láser cargado: ${r.n} página(s)`);redraw(col,d)};
 const x=$('#lasX',ed);if(x)x.onclick=async()=>{if(!await pide('<p>¿Quitar el informe láser de este reporte?</p>','Quitar'))return;d.fotos=[];d.laser=null;touch(d);save(col);redraw(col,d)}}

/* --- Alineamiento --- */
function rowIn(path,n,d,live=1){return Array.from({length:n},(_,i)=>`<td><input data-b="${path}.${i}" value="${esc(getP(d,path+'.'+i)??'')}" inputmode="decimal" ${live?'data-live="1"':''}></td>`).join('')}
function edAL(d){const A=['0°','90°','180°','270°'];const apr=`<div class="card"><h3 style="margin-top:0">Aprobado por (supervisor)</h3>${sigBox(d.firmas.apr,'data-sga="apr"',isSup(me())?'Tocar para firmar (supervisor)':'Pendiente de revisión del supervisor')}</div>`,obs=`<div class="card grid">${F('Observaciones y recomendaciones','obs',d,{ta:1,full:1})}</div>`,ini=hdrFields(d)+persTable(d)+laserCard(d);
 if(d.laser)return ini+obs+apr;return ini+`
 <div class="card"><h3 style="margin-top:0">Lectura de desviaciones eje – acoplamiento (mm)</h3><label style="max-width:220px">Tolerancia máx. (mm)<input data-b="tol" value="${esc(d.tol)}" inputmode="decimal" data-live="1"></label>
 <div class="scroll" style="margin-top:8px"><table id="tRun"><tr><th rowspan="2">Runout</th><th colspan="4">Equipo motriz</th><th colspan="4">Equipo conducido</th></tr><tr>${A.map(a=>`<th>${a}</th>`).join('')}${A.map(a=>`<th>${a}</th>`).join('')}</tr>
 ${[['ee','Excentricidad del eje'],['ec','Excentricidad del cubo'],['pc','Perpendicularidad del cubo']].map(([k,l])=>`<tr><th style="text-align:left">${l}</th>${rowIn('runout.m.'+k,4,d)}${rowIn('runout.b.'+k,4,d)}</tr>`).join('')}</table></div>
 <div class="scroll" style="margin-top:10px"><table><tr><th>Juegos / salientes</th><th>Motriz</th><th>Conducido</th></tr><tr><th style="text-align:left">Radial</th>${rowIn('juegos.r',2,d,0)}</tr><tr><th style="text-align:left">Axial</th>${rowIn('juegos.a',2,d,0)}</tr><tr><th style="text-align:left">Saliente cubo / eje</th>${rowIn('sal',2,d,0)}</tr></table></div>
 <div class="grid" style="margin-top:10px">${F('Distancia entre cubos (mm)','dCubos',d,{im:'decimal'})}${F('Equipo fijo','fijo',d,{ph:'Bomba / Motor'})}</div></div>
 <div class="card"><h3 style="margin-top:0">Esfuerzo de línea en eje de bomba (mm)</h3><div class="scroll"><table><tr><th></th><th>Succión</th><th>Descarga</th></tr><tr><th>Vertical</th><td><input data-b="esf.vs" value="${esc(d.esf.vs??'')}" inputmode="decimal" data-live="1"></td><td><input data-b="esf.vd" value="${esc(d.esf.vd??'')}" inputmode="decimal" data-live="1"></td></tr><tr><th>Horizontal</th><td><input data-b="esf.hs" value="${esc(d.esf.hs??'')}" inputmode="decimal" data-live="1"></td><td><input data-b="esf.hd" value="${esc(d.esf.hd??'')}" inputmode="decimal" data-live="1"></td></tr></table></div><p class="mut" id="esfMsg">Nota 01: máx. desviación en cualquier dirección 0.05 mm (0.002").</p></div>
 <div class="card"><h3 style="margin-top:0">Alineamiento de bridas de succión y descarga (mm)</h3><div class="grid">${F('Diám. brida succión (in)','bridas.dS',d)}${F('Clase brida succión','bridas.cS',d)}${F('Diám. brida descarga (in)','bridas.dD',d)}${F('Clase brida descarga','bridas.cD',d)}</div>
 <div class="scroll" style="margin-top:8px"><table><tr><th>Punto</th>${[1,2,3,4,5,6,7,8].map(i=>`<th>${i}</th>`).join('')}<th>Máx</th><th>Δ</th></tr><tr><th>Gap succión</th>${rowIn('bridas.gs',8,d)}<td id="gsM"></td><td id="gsD"></td></tr><tr><th>Gap descarga</th>${rowIn('bridas.gd',8,d)}<td id="gdM"></td><td id="gdD"></td></tr></table></div>
 <div class="grid" style="margin-top:8px">${F('¿Pernos de succión pasan libremente?','bridas.ps',d,{sel:['','SI','NO']})}${F('¿Pernos de descarga pasan libremente?','bridas.pd',d,{sel:['','SI','NO']})}</div><p class="mut">Nota 02: solo se requieren 4 lecturas, igualmente espaciadas, en bridas de 3" o menores.</p></div>
 <div class="card"><h3 style="margin-top:0">Medición de pata coja (mm)</h3><div class="scroll"><table><tr><th>N° pata</th><th>1</th><th>2</th><th>3</th><th>4</th></tr><tr><th>Sin lainas</th>${rowIn('pata.sin',4,d,0)}</tr><tr><th>Con lainas</th>${rowIn('pata.con',4,d,0)}</tr><tr><th>Lainas instaladas</th>${rowIn('pata.lai',4,d,0)}</tr></table></div></div>
 <div class="card"><h3 style="margin-top:0">Alineamiento de ejes (mm)</h3><div class="scroll"><table id="tAl"><tr><th></th><th>Inicial</th><th>Final</th></tr>${[['rh','Radial horizontal'],['ah','Angular horizontal'],['rv','Radial vertical'],['av','Angular vertical']].map(([k,l])=>`<tr><th style="text-align:left">${l}</th>${rowIn('al.'+k,2,d)}</tr>`).join('')}</table></div><p class="mut" id="alMsg"></p></div>
 ${obs}${apr}`}
const num=v=>{const n=parseFloat(String(v??'').replace(',','.'));return isNaN(n)?null:n};
function liveCalc(col,d){if(col==='alin'){const tol=num(d.tol)??0.05;const ed=$('#ed');
  for(const k of ['gs','gd']){const v=(d.bridas[k]||[]).map(num).filter(x=>x!=null);const M=v.length?Math.max(...v):'',D=v.length?(Math.max(...v)-Math.min(...v)):'';const a=$('#'+k+'M'),b=$('#'+k+'D');if(a){a.textContent=M===''?'':M.toFixed(2);b.textContent=D===''?'':D.toFixed(2)}}
  $$('#tRun input,#tAl input',ed).forEach(i=>{const n=num(i.value);i.style.color=n!=null&&Math.abs(n)>tol&&!(/al\.\w+\.0$/.test(i.dataset.b))?'#d33':''});
  const e=['vs','vd','hs','hd'].map(k=>num(d.esf[k])).filter(x=>x!=null);const m=$('#esfMsg');if(m&&e.length){const ok=e.every(x=>Math.abs(x)<=0.05);m.innerHTML=`Nota 01: máx. 0.05 mm (0.002"). <b class="${ok?'ok':'bad'}">${ok?'Cumple':'No cumple: revisar soportería de tuberías'}</b>`}
  const f=['rh','ah','rv','av'].map(k=>num(d.al[k]?.[1])).filter(x=>x!=null);const am=$('#alMsg');if(am)am.innerHTML=f.length?`Valores finales vs tolerancia ${tol} mm: <b class="${f.every(x=>Math.abs(x)<=tol)?'ok">Dentro de tolerancia':'bad">Fuera de tolerancia'}</b>`:''}
 if(col==='sobre'){(d.filas||[]).forEach((r,i)=>{const c=$('#h'+i);if(c)c.textContent=hrs(r.hi,r.hf)})}
 if(col==='pedidos'){}}

/* --- Pedido de materiales --- */
function edPM(d){return `<div class="card grid">${F('Título del pedido','titulo',d,{full:1,ph:'Ej. Materiales para cambio de sello mecánico'})}${F('Orden (OM)','om',d,{wrap:1,id:'fom',im:'numeric',ph:'Elegir OM activa o escribir'})}${F('Tag del equipo','tag',d,{wrap:1,id:'ftag'})}${F('Fecha','fecha',d,{type:'date'})}${F('Almacén','almacen',d)}</div>
 <div class="card"><h3 style="margin-top:0">Materiales</h3><div class="scroll"><table class="stack"><tr><th>#</th><th>Código SAP</th><th>Descripción</th><th>Unidad</th><th>Cantidad</th><th>Observación</th><th></th></tr>
 ${d.items.map((it,i)=>`<tr><td>${i+1}</td><td><input data-b="items.${i}.codigo" value="${esc(it.codigo)}"></td><td style="min-width:200px"><input data-b="items.${i}.desc" value="${esc(it.desc)}" style="text-align:left"></td><td><input data-b="items.${i}.um" value="${esc(it.um)}" style="width:60px"></td><td><input data-b="items.${i}.cant" value="${esc(it.cant)}" inputmode="decimal" style="width:70px"></td><td style="min-width:140px"><input data-b="items.${i}.obs" value="${esc(it.obs||'')}" style="text-align:left"></td><td><button class="s d" data-rmi="${i}">✕</button></td></tr>`).join('')}</table></div>
 <div class="grid" style="margin-top:10px"><label>Buscar en catálogo de materiales<div><input id="msq" placeholder="Código o descripción" autocomplete="off"></div></label><div class="row" style="align-items:flex-end"><button id="addM">+ Material manual</button><button id="impM">Cargar desde plantilla Excel</button></div></div><input type="file" id="impMf" accept=".xlsx,.xls,.csv" hidden>
 <p class="mut">La plantilla es la misma de Datos › Materiales (Código SAP, Descripción, Unidad, y opcional Cantidad en la 5ª columna). Los materiales nuevos se guardan también en el catálogo.</p></div>
 <div class="card grid"><div><label>Solicitado por<select data-b="solicitante" id="solSel">${optsP(live('personal'),d.solicitante)}</select></label>${sigBox(d.firma,'id="sigPM"')}</div><div><label>Aprobado por<select data-b="supId" id="supSelPM">${optsP(sups(),d.supId)}</select></label>${sigBox(d.firmaSup,'id="sigS"',isSup(me())?'Tocar para firmar (aprobador)':'Firma del aprobador')}</div></div>
 <div class="card grid">${F('Observaciones generales','obs',d,{ta:1,full:1,rows:2})}</div>`}

/* --- Tarjeta de control --- */
function edTC(d){const s=P(d.supId);return `<div class="card grid">${F('N° OM','om',d,{wrap:1,id:'fom',im:'numeric',ph:'Elegir OM abierta'})}${F('Equipo (tag)','tag',d,{wrap:1,id:'ftag'})}${F('Fecha','fecha',d,{type:'date'})}${F('Planta','planta',d)}${F('Dependencia solicitante','dep',d)}${F('N° L°','nl',d)}${F('Sistema','sistema',d,{full:1,ph:'Ej. Sistema de desalado - 2'})}${F('Producto','producto',d,{full:1,ph:'Ej. Salmuera desnatada'})}
 <label style="grid-column:1/-1"><input type="checkbox" id="saveEq" checked style="width:auto"> Guardar sistema y producto en la base del equipo</label></div>
 <div class="card grid">${F('Síntoma de la avería','sintoma',d,{ta:1,full:1})}${F('Trabajo por efectuar','trabajo',d,{ta:1,full:1})}${F('Rec. Ingeniería','recIng',d,{full:1})}</div>
 <div class="card"><label>Supervisor de zona<select data-b="supId" id="supSel">${optsP(sups(),d.supId)}</select></label><div style="margin-top:8px">${sigBox(s?.firma,'id="supImg"',s?'Este supervisor no tiene firma registrada (Datos › Personal)':'Elija un supervisor')}</div></div>`}

/* --- Sobretiempo --- */
const hrs=(a,b)=>{if(!a||!b)return'';const[h1,m1]=a.split(':').map(Number),[h2,m2]=b.split(':').map(Number);let t=(h2*60+m2)-(h1*60+m1);if(t<0)t+=1440;return pad2(Math.floor(t/60))+':'+pad2(t%60)};
function edST(d){return `<div class="card grid">${F('Fecha del documento','fecha',d,{type:'date'})}${F('OM (opcional)','om',d,{wrap:1,id:'fom'})}${F('Tag','tag',d,{wrap:1,id:'ftag'})}${F('Actividad realizada (para el motivo)','actividad',d,{ph:'Ej. Montaje de bomba y alineamiento'})}<div class="row" style="align-items:flex-end"><button id="regen">Actualizar motivo en todas las filas</button></div></div>
 <div class="card"><div class="scroll"><table class="stack"><tr><th>Ficha</th><th>Apellidos y nombres</th><th>Fecha</th><th>Inicio</th><th>Término</th><th>Horas</th><th>Motivo</th><th></th></tr>
 ${d.filas.map((r,i)=>`<tr><td><input data-b="filas.${i}.ficha" value="${esc(r.ficha)}" data-sf="${i}" inputmode="numeric"></td><td style="min-width:170px"><input data-b="filas.${i}.nombre" value="${esc(r.nombre)}" style="text-align:left"></td><td><input type="date" data-b="filas.${i}.fecha" value="${esc(r.fecha)}"></td><td><input type="time" data-b="filas.${i}.hi" value="${esc(r.hi)}" data-live="1"></td><td><input type="time" data-b="filas.${i}.hf" value="${esc(r.hf)}" data-live="1"></td><td id="h${i}"></td><td style="min-width:220px"><textarea data-b="filas.${i}.motivo" rows="3">${esc(r.motivo)}</textarea></td><td><button class="s d" data-rmr="${i}">✕</button></td></tr>`).join('')}</table></div>
 <div class="row" style="margin-top:8px"><select id="addR" style="max-width:340px">${optsP(S.personal,'','+ agregar trabajador')}</select><button id="dupR">Duplicar filas para otro día</button></div></div>
 <div class="card grid">${F('Aprobado por','aprobador',d,{ph:'Gerente / Jefe que autoriza'})}</div>`}

/* --- Hooks por documento --- */
function hook(col,d,ed){
 if(col==='reportes'||col==='alin'||col==='avances'){hookHdr(d,ed,col);hookPers(col,d,ed)}
 if(col==='avances'){hookPhotos(col,d,ed);ed.addEventListener('change',()=>syncOM(d.om))}
 if(col==='reportes'){const rb=$('#refAv',ed);if(rb)rb.onclick=()=>{const r=refrescaAv(d);if(!r)return;touch(d);save(col);redraw(col,d);toast(r.mano?`Actualizado. ${r.mano} avance(s) tienen actividades editadas a mano aquí: revíselas.`:'Reporte actualizado con las correcciones')};const fb=$('#fromAv',ed);if(fb)fb.onclick=()=>{const m=modal(`<h3 style="margin-top:0">Traer avances diarios</h3><p><b>Agregar los nuevos</b> suma al reporte solo los avances que aún no están: personal, actividades ejecutadas, fotos, avance acumulado en conclusiones y pendientes en recomendaciones. Lo que usted ya escribió se mantiene.</p><p class="mut"><b>Rehacer desde cero</b> reemplaza personal, actividades y fotos con todos los avances.</p><div class="row"><button data-a="n">Cancelar</button><button data-a="all">Rehacer desde cero</button><button class="p" data-a="y">Agregar los nuevos</button></div>`);m.onclick=e=>{const k=e.target.dataset.a;if(k==='y'||k==='all'){const n=fromAv(d,k==='all');save(col);redraw(col,d);toast(n?`${n} avance(s) agregados al reporte`:'No hay avances nuevos')}if(k)m.remove()}}}
 if(col==='reportes'){hookPhotos(col,d,ed);hookSupSig(col,d,ed)}
 if(col==='alin')hookLaser(col,d,ed);
 if(col==='alin')ed.addEventListener('click',async e=>{const k=e.target.closest('[data-sga]')?.dataset.sga;if(!k)return;const u=me();if(k==='apr'&&!isSup(u))return toast('Solo un supervisor aprueba');const v=await sigModal('Firma de '+(u?.nombre||''),u?.firma);if(v){d.firmas[k]=v;d.firmas[k+'N']=u?.nombre||'';d.supFirmo=u.id;d.supN=u.nombre;d.supF=u.ficha||'';save(col);redraw(col,d)}});
 if(col==='pedidos'){hookHdr(d,ed,col);const ms=$('#msq',ed);suggest(ms,matSrc,it=>{d.items.push({codigo:it.m.codigo,desc:it.m.desc,um:it.m.um,cant:'1',obs:''});save(col);redraw(col,d)});
  $('#addM',ed).onclick=()=>{d.items.push({codigo:'',desc:ms.value||'',um:'UND',cant:'1',obs:''});save(col);redraw(col,d)};
  ed.addEventListener('click',async e=>{const i=e.target.dataset.rmi;if(i!=null){d.items.splice(+i,1);save(col);redraw(col,d)}});
  $('#sigPM',ed).onclick=async()=>{const u=P(d.solicitante)||me();const v=await sigModal('Firma de '+(u?.nombre||'solicitante'),u?.firma);if(v){d.firma=v;if(!d.solicitante&&u)d.solicitante=u.id;save(col);redraw(col,d)}};$('#impM',ed).onclick=()=>$('#impMf',ed).click();$('#impMf',ed).onchange=async e=>{try{const rows=await readSheet(e.target.files[0]);if(rows.length&&/C[OÓ]D|DESCRIP/i.test(rows[0].join(' ')))rows.shift();const ok=rows.filter(r=>String(r[1]||'').trim());importMateriales(rows.map(r=>r.slice(0,4)));ok.forEach(r=>d.items.push({codigo:String(r[0]||'').trim(),desc:String(r[1]).trim(),um:String(r[2]||'UND'),cant:String(r[4]||'1'),obs:''}));save(col);toast(ok.length+' materiales agregados');redraw(col,d)}catch(_){toast('No se pudo leer el archivo')}};$('#supSelPM',ed).onchange=()=>{save(col);redraw(col,d)};hookSupSig(col,d,ed)}
 if(col==='tarjetas'){hookHdr(d,ed,col);$('#supSel',ed).onchange=()=>{d.supId=$('#supSel',ed).value;save(col);redraw(col,d)};
  ed.addEventListener('change',e=>{if(['sistema','producto'].includes(e.target.dataset.b)&&$('#saveEq',ed).checked&&eq(d.tag)){const a=eq(d.tag).a;a.sistema=d.sistema;a.producto=d.producto;touch(a);save('activos')}})}
 if(col==='sobre'){hookHdr(d,ed,col);const o=()=>S.ordenes.find(x=>x.om===d.om)||{om:d.om,tag:d.tag};
  $('#regen',ed).onclick=()=>{d.filas.forEach(r=>r.motivo=motivoST(o(),d.actividad));save(col);redraw(col,d)};
  $('#addR',ed).onchange=e=>{const p=P(e.target.value);if(p){const l=d.filas.at(-1);d.filas.push({ficha:p.ficha,nombre:p.nombre,fecha:l?.fecha||d.fecha,hi:l?.hi||'',hf:l?.hf||'',motivo:l?.motivo||motivoST(o(),d.actividad)});save(col);redraw(col,d)}};
  $('#dupR',ed).onclick=()=>{const seen=new Set(),base=d.filas.filter(r=>!seen.has(r.ficha)&&seen.add(r.ficha));const last=d.filas.at(-1)?.fecha||today();const nd=new Date(last+'T12:00');nd.setDate(nd.getDate()+1);const f=`${nd.getFullYear()}-${pad2(nd.getMonth()+1)}-${pad2(nd.getDate())}`;base.forEach(r=>d.filas.push({...r,fecha:f}));save(col);redraw(col,d)};
  ed.addEventListener('click',e=>{const i=e.target.dataset.rmr;if(i!=null){d.filas.splice(+i,1);save(col);redraw(col,d)}});
  ed.addEventListener('change',e=>{const i=e.target.dataset.sf;if(i!=null){const p=P(e.target.value);if(p){d.filas[i].nombre=p.nombre;save(col);redraw(col,d)}}})}}

/* --- Acciones de documento --- */
function actions(col,d){const sup=isSup(me()),rev=['avances','reportes','alin','pedidos'].includes(col),e=d.estado;let b='';
 if(e!=='aprobado'&&!bloq(col,d))b+=`<button data-a="save">${e==='borrador'?'Guardar borrador':'Guardar cambios'}</button>`;
 if(rev&&e==='borrador'&&!sup)b+='<button class="p" data-a="send">Enviar al supervisor</button>';
 if(rev&&e==='enviado'&&!sup)b+='<button data-a="fix">Corregir</button>';
 if(sup&&e!=='aprobado')b+='<button class="p" data-a="appr">Dar V°B°</button>';
 if(sup&&rev&&e==='enviado')b+='<button data-a="back">Devolver al técnico</button>';
 if(sup&&e==='aprobado')b+='<button data-a="reopen">Reabrir</button>';
 b+='<button data-a="pdf">PDF</button>';if(col==='pedidos')b+='<button data-a="csv">CSV para SAP</button>';
 if(!PROFILE)b+='<button data-a="json">Enviar datos (.json)</button>';if(e!=='aprobado'&&!bloq(col,d)||sup)b+='<button class="d" data-a="del">Borrar</button>';return b}
const pide=(html,ok)=>new Promise(r=>{const m=modal(`${html}<div class="row" style="margin-top:10px"><button data-a="n">Cancelar</button><button class="p" data-a="y">${ok}</button></div>`);m.onclick=e=>{const a=e.target.dataset.a;if(!a)return;const t=$('textarea',m)?.value.trim();m.remove();r(a==='y'?(t??true):null)}});
async function docAction(a,col,d){const u=me();await flush();
 if(a==='save'){const ok=await save(col);if(!ok)return;setSaved();if(Cloud.on()&&navigator.onLine){setSaved('Subiendo a la nube…');await Cloud.sync();const q=S[col].find(r=>r.id===d.id),bien=q&&!isDirty(col,q);if(EDIT?.id===d.id)setSaved(bien?'✓ Guardado en la nube '+new Date().toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit'}):'⚠ Falta subir a la nube');toast(bien?'Guardado en la nube. Ya se ve en sus otros equipos':'Guardado en este equipo, pero aún no sube a la nube. No cierre la app; se reintenta sola')}else toast(Cloud.on()?'Guardado en el teléfono. Se subirá cuando haya internet':'Guardado en el teléfono');return}
 if(a==='fix'){d.estado='borrador';touch(d);save(col);toast('Ya puede corregir. Recuerde volver a enviarlo.');return redraw(col,d)}
 if(a==='back'){const t=await pide('<h3 style="margin-top:0">Devolver al técnico</h3><label>¿Qué debe corregir?<textarea rows="4"></textarea></label>','Devolver');if(t==null)return;if(d.estado!=='enviado')return toast('El documento cambió de estado');d.estado='borrador';d.nota={t:t||'Revisar y volver a enviar.',por:u.nombre,f:nowStamp()};touch(d);save(col);toast('Devuelto al técnico');return redraw(col,d)}
 if(a==='send'){const falt=(d.personal||[]).filter(p=>!p.firma).length;if(col!=='pedidos'&&!d.personal.length)return toast('Agregue al personal técnico');if(col==='pedidos'&&!d.items.length)return toast('Agregue materiales');if(falt)return toast(`Faltan ${falt} firma(s) del personal`);d.estado='enviado';d.enviado=nowStamp();touch(d);save(col);if(col==='avances')syncOM(d.om);toast(Cloud.on()?(navigator.onLine?'Enviado al supervisor':'Listo. Se enviará al supervisor cuando haya internet'):'Listo. Envíe el .json o el PDF al supervisor si usa otro teléfono');Cloud.soon();return redraw(col,d)}
 if(a==='appr'){if(!isSup(u))return;if(d.estado==='borrador'&&['avances','reportes','alin','pedidos'].includes(col)&&!await pide('<p>Este documento sigue en borrador: el técnico aún no lo envió a revisión. ¿Darle V°B° de todas formas?</p>','Dar V°B°'))return;if(col==='avances'){let v=u.firma;if(!v){v=await sigModal('Firma de '+u.nombre+' (no tiene firma registrada en Datos › Personal)',null);if(!v)return}d.firmaSup=v;d.supN=u.nombre}if(col==='reportes'&&!d.firmaSup||col==='pedidos'&&!d.firmaSup){const v=await sigModal('Firma de '+u.nombre,u.firma);if(!v)return;d.firmaSup=v}
  if(col==='alin'&&!d.firmas.apr){const v=await sigModal('Firma de '+u.nombre,u.firma);if(!v)return;d.firmas.apr=v;d.firmas.aprN=u.nombre}
  d.estado='aprobado';d.aprobado=nowStamp();d.supFirmo=u.id;d.supN=u.nombre;d.supF=u.ficha||'';if(col==='pedidos')d.supId=u.id;if(col==='reportes'){const o=S.ordenes.find(x=>x.om===d.om);if(o&&o.estado!=='Cerrada'){o.estado='Terminada';o.avance=100;touch(o);save('ordenes')}}if(!d.sup&&'sup'in d)d.sup=u.id;touch(d);save(col);toast('V°B° dado. Quedó firmado y cerrado con sus cambios.');return redraw(col,d)}
 if(a==='reopen'){d.estado=['avances','reportes','alin','pedidos'].includes(col)?'enviado':'borrador';if(col==='avances'){d.firmaSup=null;d.supN=''}touch(d);save(col);return redraw(col,d)}
 if(a==='pdf'){if(!window.jspdf)return toast('No se cargó el generador de PDF. Abra la app con internet una vez.');try{const doc=PDF[col](d);addFooters(doc,d,col);const name=`${col==='avances'?'':''}${{avances:'AVANCE',reportes:'RC',alin:'ALIN',pedidos:'PEDIDO',tarjetas:'TARJETA',sobre:'SOBRETIEMPO'}[col]}_${d.om||''}_${d.tag||fdate(d.fecha)}_${col==='avances'?fdate(d.fecha):''}.pdf`.replace(/[^\w.-]+/g,'_');offerFile(name,doc.output('blob'),'PDF listo')}catch(e){console.error(e);toast('Error al generar PDF: '+e.message)}}
 if(a==='csv'){const rows=[['ODT','MATERIAL','DESCRIPCION','CANTIDAD','UM','CENTRO','ALMACEN','EQUIPO','OBSERVACIONES'],...d.items.map(i=>[d.om,i.codigo,i.desc,i.cant,i.um,S.config.centroSAP,d.almacen,d.tag,i.obs||''])];offerFile(`PEDIDO_${d.om||'sinOM'}.csv`,new Blob(['﻿'+rows.map(r=>r.map(c=>`"${String(c??'').replace(/"/g,'""')}"`).join(';')).join('\r\n')],{type:'text/csv'}),'CSV listo para carga')}
 if(a==='json')offerFile(`${col}_${d.om||d.id}.json`,new Blob([JSON.stringify({app:'mantto',v:1,data:{[col]:[d]}})],{type:'application/json'}),'Archivo para importar en otro teléfono (Datos › Importar)');
 if(a==='del'){const m=modal(`<p>¿Borrar este documento? No se puede deshacer.</p><div class="row"><button data-a="n">Cancelar</button><button class="p" data-a="y">Borrar</button></div>`);m.onclick=e=>{if(e.target.dataset.a==='y'){d._del=1;touch(d);save(col);EDIT=null;vList(col)}if(e.target.dataset.a)m.remove()}}}

/* ===== Resumen de OM ===== */
const RF={vista:'ordenes',est:'activas',av:'todos',sinRep:false,q:''};
function repOf(om){const r=live('reportes').filter(x=>x.om===om);return r.find(x=>x.estado==='aprobado')||r.find(x=>x.estado==='enviado')||r[0]||null}
function repEstado(o){if(o.arch)return{k:'ok',t:o.arch.rep||'Archivada',c:'aprobado'};const r=repOf(o.om);if(!r)return{k:'sin',t:'Sin reporte',c:'bad'};if(r.estado==='aprobado')return{k:'ok',t:'Reporte aprobado',c:'aprobado',r};if(r.estado==='enviado')return{k:'env',t:'Reporte por aprobar',c:'enviado',r};return{k:'bor',t:'Reporte en borrador',c:'borrador',r}}
const pct=o=>Math.max(0,Math.min(100,+o.avance||0));
const AVR={todos:['Todo avance',()=>true],'0':['0 %',p=>p===0],'1-49':['1–49 %',p=>p>0&&p<50],'50-99':['50–99 %',p=>p>=50&&p<100],'100':['100 %',p=>p===100]};
const ESTF={activas:['Abiertas y en curso',o=>o.estado!=='Cerrada'],...Object.fromEntries(EST.map(e=>[e,[e,o=>o.estado===e]])),todas:['Todas',()=>true]};
const falta=o=>!o.arch&&(pct(o)===100||o.estado==='Terminada')&&repEstado(o).k!=='ok';
function resumenData(){const q=norm(RF.q);return misOM().filter(o=>ESTF[RF.est][1](o)&&AVR[RF.av][1](pct(o))&&(!RF.sinRep||falta(o))&&(!q||norm([o.om,o.tag,o.desc].join(' ')).includes(q))).sort((a,b)=>(falta(b)-falta(a))||pct(b)-pct(a)||(b.fecha||'').localeCompare(a.fecha||''))}
const dias=f=>f?Math.max(0,Math.round((new Date(today()+'T12:00')-new Date(f+'T12:00'))/864e5)):'';
function vResumen(){if(RF.vista==='corte')return vCorte();const all=misOM(),ab=all.filter(o=>o.estado!=='Cerrada');const L=resumenData();
 const K=[['abiertas',ab.length,'activas','todos',false],['programadas',ab.filter(o=>o.estado==='Programada').length,'Programada','todos',false],['en ejecución',ab.filter(o=>o.estado==='En ejecución').length,'En ejecución','todos',false],['paralizadas',ab.filter(o=>o.estado==='Paralizada').length,'Paralizada','todos',false],['al 100 %',ab.filter(o=>pct(o)===100).length,'activas','100',false],['100 % sin reporte aprobado',all.filter(falta).length,'todas','todos',true]];
 app().innerHTML=`<h2>Resumen de órdenes</h2>${tabsRes()}
 <div class="stats" style="margin-bottom:12px">${K.map(([l,v,e,a,s],i)=>`<button class="card" data-k="${i}" style="text-align:left;margin:0;${i===5&&v?'border-color:#d33':''}"><div class="big" style="font-size:32px;${i===5&&v?'color:#d33':''}">${v}</div><div class="mut">${l}</div></button>`).join('')}</div>
 <div class="card"><div class="grid"><label>Estado de la OM<select id="fE">${Object.entries(ESTF).map(([k,[l]])=>`<option value="${esc(k)}"${k===RF.est?' selected':''}>${l}</option>`).join('')}</select></label>
 <label>Avance<select id="fA">${Object.entries(AVR).map(([k,[l]])=>`<option value="${k}"${k===RF.av?' selected':''}>${l}</option>`).join('')}</select></label>
 <label>Buscar<input id="fQ" value="${esc(RF.q)}" placeholder="OM, tag o descripción"></label></div>
 <label class="row" style="margin-top:10px;color:var(--ink);font-size:15px"><input type="checkbox" id="fS" style="width:auto"${RF.sinRep?' checked':''}> Solo OM al 100 % sin reporte de ejecución aprobado</label>
 <div class="row" style="margin-top:10px"><span class="mut" style="flex:1">${L.length} OM en la lista</span><button id="rPdf">PDF del resumen</button></div></div>
 <div class="card">${L.map(oRes).join('')||'<p class="mut">No hay órdenes con esos filtros.</p>'}</div>`;
 hookTabs();$$('[data-k]').forEach(b=>b.onclick=()=>{const k=K[+b.dataset.k];Object.assign(RF,{est:k[2],av:k[3],sinRep:k[4]});vResumen()});
 $('#fE').onchange=e=>{RF.est=e.target.value;vResumen()};$('#fA').onchange=e=>{RF.av=e.target.value;vResumen()};$('#fS').onchange=e=>{RF.sinRep=e.target.checked;vResumen()};
 $('#fQ').oninput=e=>{RF.q=e.target.value;clearTimeout(vResumen.t);vResumen.t=setTimeout(()=>{vResumen();const i=$('#fQ');i.focus();i.setSelectionRange(i.value.length,i.value.length)},300)};
 $('#rPdf').onclick=()=>resumenPdf(L);
 app().onclick=e=>{const b=e.target.closest('button[data-ra]');if(!b)return;const o=S.ordenes.find(x=>x.id===b.dataset.id);if(b.dataset.ra==='rep'){const r=repOf(o.om);return r?go('reportes',r.id):oAction('rc',o)}if(b.dataset.ra==='av'){location.hash='avances';listQ.avances=o.om;return}oAction(b.dataset.ra,o)}}
function oRes(o){if(o.arch)return oItem(o);const p=pct(o),re=repEstado(o),av=avOf(o.om),f=falta(o),n=c=>live(c).filter(d=>d.om===o.om).length;
 const docs=[['Avances',av.length],['Pedidos',n('pedidos')],['Tarjeta',n('tarjetas')],['Alineam.',n('alin')],['Sobretiempo',n('sobre')]].filter(x=>x[1]).map(([l,v])=>`${l} ${v}`).join(' · ');
 return `<div class="item"${f?' style="background:light-dark(#fff4f4,#2a1515);margin:0 -14px;padding:12px 14px"':''}><div class="t"><div class="row" style="justify-content:space-between"><b>OM ${esc(o.om)} · ${esc(o.tag)}</b><span class="pill ${pillC(o.estado)}">${esc(o.estado)}</span></div>
 <span>${esc(o.desc||eq(o.tag)?.denom||'')}</span>
 <div style="display:flex;align-items:center;gap:8px;margin-top:6px"><div style="flex:1;height:10px;border-radius:5px;background:var(--line)"><div style="width:${p}%;height:100%;border-radius:5px;background:${p===100?'var(--ok)':'var(--acc)'}"></div></div><b style="font-size:14px;min-width:42px;text-align:right">${p}%</b></div>
 <div class="mut">${esc((o.tecnicos||[]).map(t=>P(t)?.nombre?.split(' ').slice(0,2).join(' ')||t).join(', ')||'sin técnicos')} · inicio ${esc(fdate(o.fecha))} (${dias(o.fecha)} d)${av.length?' · último avance '+esc(fdate(av.at(-1).fecha)):''}</div>
 ${docs?`<div class="mut">${esc(docs)}</div>`:''}
 ${av.at(-1)?.pendientes&&p<100?`<div class="mut">Pendiente: ${esc(av.at(-1).pendientes.split('\n')[0].slice(0,90))}</div>`:''}
 <div class="row" style="margin-top:6px"><span class="pill ${re.c}"${re.k==='sin'?` style="color:${f?'#d33':'var(--mut)'}"`:''}>${f?'⚠ ':''}${re.t}</span><span style="flex:1"></span><button class="s" data-ra="av" data-id="${o.id}">Avances</button><button class="s${f?' p':''}" data-ra="rep" data-id="${o.id}">${re.r?'Abrir reporte':'Crear reporte'}</button></div></div></div>`}
function resumenPdf(L){if(!window.jspdf)return toast('No se cargó el generador de PDF');const doc=newDoc_('l');const all=misOM();
 let y=pdfHead(doc,'RESUMEN DE ÓRDENES DE MANTENIMIENTO',[['Fecha',fdate(today())],['Centro',S.config.centro],['OM listadas',L.length]]);
 const K=[['OM abiertas',all.filter(o=>o.estado!=='Cerrada').length],['En ejecución',all.filter(o=>o.estado==='En ejecución').length],['Paralizadas',all.filter(o=>o.estado==='Paralizada').length],['Al 100 %',all.filter(o=>pct(o)===100&&o.estado!=='Cerrada').length],['100 % sin reporte aprobado',all.filter(falta).length]];const kw=(PW(doc)-24-4*(K.length-1))/K.length;
 K.forEach(([l,v],i)=>{const x=12+i*(kw+4);doc.setFillColor(...TINT);doc.roundedRect(x,y,kw,15,1.5,1.5,'F');doc.setFillColor(...(i===4&&v?[200,40,40]:AC));doc.rect(x,y,1.4,15,'F');doc.setFont('helvetica','bold');doc.setFontSize(15);doc.setTextColor(...(i===4&&v?[200,40,40]:AC));doc.text(String(v),x+5,y+8.5);doc.setFontSize(6.8);doc.setTextColor(...MUTE);doc.text(l.toUpperCase(),x+5,y+12.8)});y+=19;
 doc.autoTable({...tsH(),startY:y,head:[['N°','OM','Tag','Descripción','Técnicos','Inicio','Días','Estado','Avance','Último avance','Reporte de ejecución']],
  body:L.map((o,i)=>{const re=repEstado(o),av=avOf(o.om);return[i+1,o.om,o.tag,o.desc||'',(o.tecnicos||[]).map(t=>P(t)?.nombre||t).join('\n'),fdate(o.fecha),dias(o.fecha),o.estado,{content:'',pct:pct(o)},av.length?fdate(av.at(-1).fecha):'—',{content:re.t,styles:{fontStyle:'bold',textColor:falta(o)?[200,40,40]:re.k==='ok'?[16,128,72]:INK}}]}),
  alternateRowStyles:{fillColor:[248,250,252]},columnStyles:{0:{cellWidth:8,halign:'center'},1:{cellWidth:20,halign:'center'},2:{cellWidth:26},4:{cellWidth:44},5:{cellWidth:17,halign:'center'},6:{cellWidth:10,halign:'center'},7:{cellWidth:22},8:{cellWidth:28},9:{cellWidth:18,halign:'center'},10:{cellWidth:30}},
  didDrawCell:c=>{if(c.section==='body'&&c.cell.raw?.pct!=null){const p=c.cell.raw.pct,x=c.cell.x+2,w=c.cell.width-13,yy=c.cell.y+c.cell.height/2-1.3;doc.setFillColor(...TINT);doc.rect(x,yy,w,2.6,'F');doc.setFillColor(...(p===100?[16,128,72]:AC));doc.rect(x,yy,w*p/100,2.6,'F');doc.setFontSize(7.4);doc.setTextColor(...INK);doc.text(p+'%',x+w+1.5,yy+2.1)}}});
 addFooters(doc,{estado:'aprobado'},'resumen','Resumen de OM '+fdate(today()));offerFile(`RESUMEN_OM_${fdate(today())}.pdf`,doc.output('blob'),'Resumen listo')}

/* ===== Corte mensual, archivo de OM y base de datos histórica ===== */
{const st=document.createElement('style');st.textContent='button:disabled{opacity:.45;cursor:default}';document.head.append(st)}
const CF={mes:null,sel:new Set(),per:''};
const DOC_T={reportes:'Reporte de ejecución',avances:'Avance diario',alin:'Alineamiento',pedidos:'Pedido de materiales',tarjetas:'Tarjeta de control',sobre:'Sobretiempo'};
const DOC_C={reportes:'Rep.',avances:'Av.',alin:'Alin.',pedidos:'Ped.',tarjetas:'Tarj.',sobre:'Sobret.'};
const REV=['avances','reportes','alin','pedidos'];
const MES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const mesT=m=>m==='todos'?'Todos los meses':`${MES[+m.slice(5,7)-1]||''} ${m.slice(0,4)}`;
const perT=p=>/S/.test(p)?`${p.at(-1)==='1'?'Enero a junio':'Julio a diciembre'} ${p.slice(0,4)}`:'Año '+p;
const enPer=(f,p)=>String(f||'').slice(0,4)===p.slice(0,4)&&(!/S/.test(p)||(+f.slice(5,7)<=6?'1':'2')===p.at(-1));
const docsOM=om=>om?Object.keys(DOC_T).flatMap(c=>live(c).filter(d=>d.om===om).sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||'')).map(d=>({c,d}))):[];
/* Datos que quedan de una OM en la tabla. Si está archivada, son los guardados al archivar. */
function filaOM(o){if(o.arch)return{o,...o.arch};const av=avOf(o.om),r=repOf(o.om),x=eq(o.tag);let i=av.length;while(i&&+av[i-1].pct>=100)i--;
 const fin=String(av[i]?.fecha||r?.ff||o.ultAv||o.fecha||today()).slice(0,10),ini=[o.fecha,av[0]?.fecha].filter(Boolean).sort()[0]||fin,docs={};for(const{c}of docsOM(o.om))docs[c]=(docs[c]||0)+1;
 const pers=av.length?av.flatMap(a=>a.personal||[]):(r?.personal||[]),hh=Math.round(pers.reduce((t,p)=>t+(num(p.horas)||0),0)*100)/100;
 const tec=[...new Set([...(o.tecnicos||[]).map(t=>P(t)?.nombre||t),...pers.map(p=>p.nombre)].filter(Boolean))],re=repEstado(o);
 return{o,fin,ini,dias:Math.max(1,Math.round((new Date(fin+'T12:00')-new Date(ini+'T12:00'))/864e5)+1),hh,tec:tec.join(', '),sup:P(o.sup)?.nombre||'',apr:r?.estado==='aprobado'?(r.supN||supName(r)):'',rep:re.t,repOk:re.k==='ok',docs,idEq:x?.idEq||'',eqn:x?.denom||'',plan:x?.planta||''}}
const terminadas=()=>misOM().filter(o=>o.arch||pct(o)===100).map(filaOM).sort((a,b)=>b.fin.localeCompare(a.fin)||String(a.o.om).localeCompare(String(b.o.om)));
const docsTxt=d=>Object.keys(DOC_C).filter(c=>d?.[c]).map(c=>`${DOC_C[c]} ${d[c]}`).join(' · ')||'—';
/* Situación para archivar */
function sitArch(f){const o=f.o,D=docsOM(o.om);if(!o.om)return{k:'no',t:'Sin N° de OM'};if(live('ordenes').some(q=>q!==o&&q.om===o.om))return{k:'no',t:'N° de OM repetido'};
 if(o.arch)return D.length?{k:'mas',t:`Archivada · ${D.length} documento(s) nuevo(s)`}:{k:'si',t:'Archivada'};
 const p=D.filter(({c,d})=>REV.includes(c)&&d.estado!=='aprobado').length;
 return p?{k:'ojo',t:`${p} documento(s) sin V°B°`}:f.repOk?{k:'ok',t:'Lista para archivar'}:{k:'ojo',t:'Sin reporte de ejecución'}}
const tabsRes=()=>`<div class="row" style="margin-bottom:12px"><button class="s${RF.vista==='corte'?'':' p'}" data-rv="ordenes">Órdenes</button><button class="s${RF.vista==='corte'?' p':''}" data-rv="corte">Corte mensual</button></div>`;
const hookTabs=()=>$$('[data-rv]').forEach(b=>b.onclick=()=>{RF.vista=b.dataset.rv;vResumen()});
function vCorte(){const T=terminadas(),ms=[...new Set([today().slice(0,7),...T.map(f=>f.fin.slice(0,7))])].sort().reverse();if(!CF.mes||(CF.mes!=='todos'&&!ms.includes(CF.mes)))CF.mes=ms[0];
 const L=T.filter(f=>CF.mes==='todos'||f.fin.startsWith(CF.mes)),sup=isSup(me()),st=new Map(L.map(f=>[f.o.id,sitArch(f)])),puede=f=>sup&&['ok','ojo','mas'].includes(st.get(f.o.id).k);
 for(const id of[...CF.sel])if(!L.some(f=>f.o.id===id&&puede(f)))CF.sel.delete(id);
 const listas=L.filter(f=>st.get(f.o.id).k==='ok'),pf=T.filter(f=>f.o.arch?.pf?.length),A=T.filter(f=>f.o.arch);
 const pers=[...new Set(A.flatMap(f=>[f.fin.slice(0,4),f.fin.slice(0,4)+(+f.fin.slice(5,7)<=6?'-S1':'-S2')]))].sort().reverse();if(!pers.includes(CF.per))CF.per=pers.find(p=>/S/.test(p))||'';
 app().innerHTML=`<h2>Resumen de órdenes</h2>${tabsRes()}${rescateCard()}
 <div class="card"><label>Mes en que la OM llegó al 100 %<select id="cM">${['todos',...ms].map(m=>`<option value="${m}"${m===CF.mes?' selected':''}>${mesT(m)}</option>`).join('')}</select></label>
 <div class="stats">${[['terminadas al 100 %',L.length],['con reporte aprobado',L.filter(f=>f.repOk).length],['horas-hombre',Math.round(L.reduce((t,f)=>t+(+f.hh||0),0)*10)/10],['archivadas',L.filter(f=>f.o.arch).length]].map(([l,v])=>`<div><div class="big" style="font-size:32px">${v}</div><div class="mut">${l}</div></div>`).join('')}</div>
 <div class="row" style="margin-top:12px"><button id="cP">PDF del corte</button><button id="cX">Excel del corte</button></div></div>
 <div class="card">${L.length?`<div class="scroll"><table id="cT"><tr>${sup?'<th></th>':''}<th>OM</th><th>Tag</th><th style="text-align:left">Descripción</th><th>Inicio</th><th>100 %</th><th>HH</th><th>Documentos</th><th>Situación</th></tr>${L.map(f=>{const s=st.get(f.o.id);return`<tr>${sup?`<td>${puede(f)?`<input type="checkbox" data-sel="${esc(f.o.id)}" aria-label="Elegir OM ${esc(f.o.om)}" style="width:22px;height:22px;min-width:0"${CF.sel.has(f.o.id)?' checked':''}>`:''}</td>`:''}<td><b>${esc(f.o.om)}</b></td><td>${esc(f.o.tag)}</td><td style="text-align:left">${esc(f.o.desc||f.eqn||'')}</td><td>${esc(fdate(f.ini))}</td><td>${esc(fdate(f.fin))}</td><td>${esc(f.hh)}</td><td>${esc(docsTxt(f.docs))}</td><td class="${s.k==='ok'||s.k==='si'?'ok':s.k==='ojo'?'bad':''}">${esc(s.t)}</td></tr>`}).join('')}</table></div>`:'<p class="mut">Ninguna OM llegó al 100 % en este mes.</p>'}
 ${sup&&L.length?`<p class="mut">Archivar descarga un PDF por OM con todos sus documentos y fotos. Después de confirmar que lo guardó, los borra de la app y de la nube; en esta tabla queda la fila.</p><div class="row"><button id="cL"${listas.length?'':' disabled'}>Marcar las listas (${listas.length})</button><button class="p" id="cA"></button></div>`:''}</div>
 ${sup&&pf.length?`<div class="card row"><span style="flex:1"><b>Faltan borrar ${pf.reduce((t,f)=>t+f.o.arch.pf.length,0)} fotos de la nube</b> de OM ya archivadas.</span><button class="p" id="cF">Reintentar</button></div>`:''}
 ${sup?`<div class="card"><h3 style="margin-top:0">Base de datos de OM archivadas</h3><p class="mut">Cada 6 meses o cada año, descargue la tabla en Excel y luego quite esas filas de la app y de la nube.</p>${pers.length?`<div class="row"><select id="cY" style="flex:1;max-width:280px" aria-label="Período">${pers.map(p=>`<option value="${p}"${p===CF.per?' selected':''}>${perT(p)} (${A.filter(f=>enPer(f.fin,p)).length} OM)</option>`).join('')}</select><button class="p" id="cB">Descargar Excel y retirar</button></div>`:'<p class="mut">Todavía no hay OM archivadas.</p>'}</div>`:''}`;
 app().onclick=null;hookTabs();const bt=()=>{const b=$('#cA');if(b){b.textContent=`Archivar elegidas (${CF.sel.size})`;b.disabled=!CF.sel.size}};bt();
 $('#cM').onchange=e=>{CF.mes=e.target.value;CF.sel.clear();vCorte()};$('#cP').onclick=()=>cortePdf(L);$('#cX').onclick=()=>corteXlsx(L,`CORTE_OM_${CF.mes}`,'Corte');
 $$('[data-sel]').forEach(c=>c.onchange=()=>{CF.sel[c.checked?'add':'delete'](c.dataset.sel);bt()});
 const on=(i,f)=>{const b=$(i);if(b)b.onclick=f};
 on('#cL',()=>{listas.forEach(f=>CF.sel.add(f.o.id));vCorte()});on('#cA',()=>archivar(L.filter(f=>CF.sel.has(f.o.id)).map(f=>f.o.id)));
 on('#cF',async()=>{$('#cF').disabled=true;const r=await liberaFotos(pf.map(f=>f.o));toast(r.quedan?`Quedan ${r.quedan} fotos por borrar`:`${r.n} fotos borradas de la nube`);vCorte()});
 const y=$('#cY');if(y)y.onchange=()=>{CF.per=y.value};on('#cB',()=>retirar(CF.per));hookRescate()}

function cortePdf(L){if(!window.jspdf)return toast('No se cargó el generador de PDF');const doc=newDoc_('l'),t=CF.mes==='todos'?'TODAS':mesT(CF.mes).toUpperCase();
 const y=pdfHead(doc,'CORTE MENSUAL · OM TERMINADAS AL 100 %',[['Período',t],['Emitido',fdate(today())],['OM / HH',`${L.length} / ${Math.round(L.reduce((s,f)=>s+(+f.hh||0),0)*10)/10}`]]);
 doc.autoTable({...tsH(),startY:y,head:[['N°','OM','Tag','Descripción','Técnicos','Inicio','100 %','Días','HH','Documentos','Reporte','Archivo']],body:L.map((f,i)=>[i+1,f.o.om,f.o.tag,f.o.desc||f.eqn||'',f.tec,fdate(f.ini),fdate(f.fin),f.dias,f.hh,docsTxt(f.docs),{content:f.rep,styles:{fontStyle:'bold',textColor:f.repOk?[16,128,72]:[200,40,40]}},f.o.arch?'Archivada '+fdate(f.o.arch.f):'—']),
  alternateRowStyles:{fillColor:[248,250,252]},columnStyles:{0:{cellWidth:8,halign:'center'},1:{cellWidth:20,halign:'center'},2:{cellWidth:26},4:{cellWidth:46},5:{cellWidth:17,halign:'center'},6:{cellWidth:17,halign:'center'},7:{cellWidth:9,halign:'center'},8:{cellWidth:11,halign:'center'},9:{cellWidth:32},10:{cellWidth:22},11:{cellWidth:20}}});
 addFooters(doc,{estado:'aprobado'},'resumen','Corte de OM · '+mesT(CF.mes));offerFile(`CORTE_OM_${CF.mes}.pdf`,doc.output('blob'),'Corte listo')}
const COLX=[['OM',12,f=>f.o.om],['ID equipo',11,f=>f.idEq],['Tag',18,f=>f.o.tag],['Equipo',30,f=>f.eqn],['Planta',10,f=>f.plan],['Descripción',42,f=>f.o.desc],['Prioridad',12,f=>f.o.prioridad],['Inicio',11,f=>f.ini],['Fecha 100 %',11,f=>f.fin],['Días',6,f=>f.dias],['Horas-hombre',12,f=>f.hh],['Técnicos',45,f=>f.tec],['Supervisor',28,f=>f.sup],['Reporte',20,f=>f.rep],['Aprobado por',28,f=>f.apr],...Object.entries(DOC_T).map(([c,t])=>[t,12,f=>f.docs?.[c]||0]),['Archivada el',12,f=>f.o.arch?.f||''],['Archivada por',28,f=>f.o.arch?.por||'']];
const tablaX=L=>xlsxBlob([['OM',[COLX.map(c=>c[0]),...L.map(f=>COLX.map(c=>c[2](f)??''))],COLX.map(c=>c[1])]]);
async function corteXlsx(L,n,t){try{offerFile(n+'.xlsx',await tablaX(L),t+' en Excel listo')}catch(e){console.warn(e);toast('No se pudo generar el Excel (requiere internet la primera vez)')}}

/* Expediente: un solo PDF con carátula, índice y todos los documentos de la OM */
let UNO=null;
function expediente(o){const D=docsOM(o.om),f=filaOM(o),doc=new jspdf.jsPDF({unit:'mm',format:'a4',compress:true}),pos=[];doc.base=0;
 let y=pdfHead(doc,'EXPEDIENTE DE ORDEN DE MANTENIMIENTO',[['OM',o.om],['Fecha 100 %',fdate(f.fin)],['Archivado',fdate(today())]]);
 y=kv(doc,y,[[L('Tag'),V(tagId(o.tag)),L('Prioridad'),V(o.prioridad)],[L('Equipo'),{...V(f.eqn),colSpan:3}],[L('Descripción'),{...V(o.desc),colSpan:3}],[L('Inicio'),V(fdate(f.ini)),L('Horas-hombre'),V(f.hh)],[L('Técnicos'),{...V(f.tec),colSpan:3}],[L('Supervisor'),V(f.sup),L('Aprobado por'),V(f.apr)]],{0:{cellWidth:26},2:{cellWidth:26}});
 doc.autoTable({...tsH(),startY:y+4,head:[['N°','Documento','Fecha','Estado','Página']],body:D.map(({c,d},i)=>[i+1,DOC_T[c],fdate(d.fecha||d.ff||d.fi)||String(d.creado||'').split(',')[0],REV.includes(c)?d.estado:'—','']),columnStyles:{0:{cellWidth:10,halign:'center'},2:{cellWidth:28,halign:'center'},3:{cellWidth:28,halign:'center'},4:{cellWidth:20}},
  didDrawCell:c=>{if(c.section==='body'&&c.column.index===4)pos[c.row.index]=[doc.internal.getCurrentPageInfo().pageNumber,c.cell.x+c.cell.width/2,c.cell.y+c.cell.height/2]}});
 addFooters(doc,{estado:'aprobado'},'x','Expediente OM '+o.om);UNO=doc;const pg=[];
 try{for(const{c,d}of D){doc.base=doc.getNumberOfPages();pg.push(doc.base+1);PDF[c](d);addFooters(doc,d,c);doc.outline.add(null,DOC_T[c]+(c==='avances'?' '+fdate(d.fecha):''),{pageNumber:pg.at(-1)})}}finally{UNO=null}
 pg.forEach((n,i)=>{const p=pos[i];if(!p)return;doc.setPage(p[0]);doc.setFont('helvetica','bold');doc.setFontSize(8);doc.setTextColor(...INK);doc.text(String(n),p[1],p[2],{align:'center',baseline:'middle'})});
 return doc}
/* ZIP sin compresión (los PDF ya vienen comprimidos) */
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return b=>{let c=~0;for(let i=0;i<b.length;i++)c=t[(c^b[i])&255]^(c>>>8);return ~c>>>0}})();
function zip(F){const out=[],cen=[];let off=0;const h=(n,f)=>{const v=new DataView(new ArrayBuffer(n));f(v);return new Uint8Array(v.buffer)},n=new Date(),dt=((n.getFullYear()-1980)<<9)|((n.getMonth()+1)<<5)|n.getDate(),tm=(n.getHours()<<11)|(n.getMinutes()<<5);
 for(const{n:name,b}of F){const nm=new TextEncoder().encode(name),crc=CRC(b),com=(v,o)=>{v.setUint16(o,20,true);v.setUint16(o+2,0x800,true);v.setUint16(o+6,tm,true);v.setUint16(o+8,dt,true);v.setUint32(o+10,crc,true);v.setUint32(o+14,b.length,true);v.setUint32(o+18,b.length,true);v.setUint16(o+22,nm.length,true)};
  out.push(h(30,v=>{v.setUint32(0,0x04034b50,true);com(v,4)}),nm,b);const o=off;cen.push(h(46,v=>{v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);com(v,6);v.setUint32(42,o,true)}),nm);off+=30+nm.length+b.length}
 const cl=cen.reduce((t,x)=>t+x.length,0);return new Blob([...out,...cen,h(22,v=>{v.setUint32(0,0x06054b50,true);v.setUint16(8,F.length,true);v.setUint16(10,F.length,true);v.setUint32(12,cl,true);v.setUint32(16,off,true)})],{type:'application/zip'})}

/* Ventana de dos pasos: descargar, confirmar que se guardó y recién entonces borrar */
function dosPasos({titulo,cuerpo,name,blob,boton,ok}){const f=new File([blob],name,{type:blob.type}),can=!DL&&navigator.canShare?.({files:[f]}),mb=blob.size/1048576;
 const m=modal(`<h3 style="margin-top:0">${esc(titulo)}</h3>${cuerpo}<p><b>1. Guarde el archivo</b><br><span class="mut">${esc(name)} · ${mb<.1?'menos de 0,1':mb.toFixed(1).replace('.',',')} MB</span></p><div class="row"><button class="p" data-a="dl">Descargar</button>${can?'<button data-a="sh">Compartir (Drive, correo…)</button>':''}</div>
 <p><b>2. Confirme y borre de la nube</b></p><label class="row" style="color:var(--ink);font-size:15px;flex-wrap:nowrap"><input type="checkbox" style="width:22px;height:22px;flex:none" disabled> Abrí el archivo, está completo y lo guardé en mi PC o en Drive</label><p class="mut">Después de borrar no se puede recuperar desde la app.</p><div class="row"><button data-a="x">Cancelar</button><span style="flex:1"></span><button class="d" data-a="go" disabled>${esc(boton)}</button></div>`);
 const ck=$('input',m),g=$('[data-a=go]',m);ck.onchange=()=>g.disabled=!ck.checked;
 m.onclick=async e=>{const a=e.target.dataset.a;if(a==='dl'&&await saveFile(name,blob)!==false)ck.disabled=false;if(a==='sh')try{await navigator.share({files:[f],title:name});ck.disabled=false}catch(_){}
  if(a==='x')m.remove();if(a==='go'&&ck.checked){$$('button,input',m).forEach(b=>b.disabled=true);g.textContent='Un momento…';try{await ok()}catch(er){console.warn(er);toast('No se pudo completar: '+(er.message||er))}m.remove();if(!EDIT)route()}}}
const aviso=(t,h)=>{const m=modal(`<h3 style="margin-top:0">${esc(t)}</h3>${h}<div class="row"><button class="p" data-a="x">Entendido</button></div>`);m.onclick=e=>{if(e.target.dataset.a)m.remove()}};
async function archivar(ids){if(!isSup(me()))return toast('Solo un supervisor o administrador puede archivar');if(!window.jspdf)return toast('No se cargó el generador de PDF');if(ids.length>15)return toast('Archive como máximo 15 OM a la vez');
 const nube=!!PROFILE,w=modal('<p id="aP">Preparando los documentos…</p>'),pas=t=>{$('#aP',w).textContent=t};let L=[],files=[];
 try{if(nube){if(!Cloud.on()||!navigator.onLine)throw new Error('Necesita internet para archivar');
   if(!await Cloud.archListo()){w.remove();return aviso('Falta activar el archivado','<p>El administrador debe ejecutar una sola vez el archivo <b>supabase_archivar.sql</b> en Supabase › SQL Editor. No cambia los datos que ya tiene.</p>')}
   pas('Sincronizando…');await Cloud.sync()}
  for(const[i,id]of ids.entries()){let o=S.ordenes.find(x=>x.id===id&&!x._del);if(!o)throw new Error('Una de las OM ya no existe');pas(`OM ${o.om} (${i+1} de ${ids.length}): bajando documentos y fotos…`);
   if(nube){await Cloud.traeOM(o.om);o=S.ordenes.find(x=>x.id===id);if(isDirty('ordenes',o)||DOCS.some(c=>S[c].some(d=>d.om===o.om&&isDirty(c,d))))throw new Error(`La OM ${o.om} tiene cambios sin subir. Sincronice y vuelva a intentar`);
    const f=await Cloud.fotosDe(docsOM(o.om).map(x=>x.d));if(f)throw new Error(`OM ${o.om}: no se pudieron bajar ${f} foto(s). Revise su conexión y vuelva a intentar`)}
   const D=docsOM(o.om);pas(`OM ${o.om}: generando el PDF…`);await new Promise(r=>setTimeout(r,30));
   const pdf=new Uint8Array(expediente(o).output('arraybuffer'));files.push({n:`OM_${o.om}_${o.tag}${o.arch?"_ADICIONAL_"+today():""}.pdf`.replace(/[^\w.-]+/g,'_'),b:pdf});
   const{o:_,pf,...n}=filaOM(o);if(o.arch){n.docs={...n.docs};for(const{c}of D)n.docs[c]=(n.docs[c]||0)+1}
   L.push({id,om:o.om,docs:D.map(({d})=>({id:d.id,ts:d._ts||null})),locales:D.map(x=>x.d.id),arch:{...n,f:today(),por:me().nombre},s:sitArch(filaOM(o))})}
 }catch(e){console.warn(e);w.remove();return aviso('No se pudo preparar el archivo',`<p>${esc(e.message||e)}</p><p class="mut">No se borró nada.</p>`)}
 w.remove();const uno=files.length===1,ojo=L.filter(x=>x.s.k==='ojo'),blob=uno?new Blob([files[0].b],{type:'application/pdf'}):zip(files);
 dosPasos({titulo:uno?`Archivar OM ${L[0].om}`:`Archivar ${L.length} OM`,name:uno?files[0].n:`OM_ARCHIVADAS_${today()}_${new Date().toTimeString().slice(0,8).replace(/:/g,"")}.zip`,blob,boton:'Archivar y borrar de la nube',
  cuerpo:`<p>${L.map(x=>`OM ${esc(x.om)}: ${x.docs.length} documento(s)`).join('<br>')}</p>${uno?'':'<p class="mut">El archivo .zip trae un PDF por cada OM.</p>'}${ojo.length?`<p class="bad"><b>Revise antes de seguir:</b><br>${ojo.map(x=>`OM ${esc(x.om)}: ${esc(x.s.t)}`).join('<br>')}</p>`:''}`,
  ok:async()=>{const mal=[],bien=[];
   for(const x of L){if(!nube){const o=S.ordenes.find(q=>q.id===x.id),ya=docsOM(x.om);if(ya.length!==x.locales.length){mal.push(`OM ${x.om}: cambió`);continue}for(const c of DOCS)S[c]=S[c].filter(d=>d.om!==x.om);o.arch=x.arch;o.estado='Cerrada';touch(o);bien.push(x);continue}
    let error;try{({error}=await SB.rpc('archivar_om',{p_orden:x.id,p_docs:x.docs,p_arch:x.arch}))}catch(e){error=e}
    if(!error)bien.push(x);else mal.push(`OM ${x.om}: ${/CAMBIO/.test(error.message)?'alguien cambió sus documentos después de generar el PDF. Vuelva a archivarla':/REPETIDA/.test(error.message)?'el número de OM está repetido':error.message}`)}
   let r={n:0,quedan:0};if(nube){await Cloud.sync();r=await liberaFotos(bien.map(x=>S.ordenes.find(o=>o.id===x.id)))}else{COLS.forEach(c=>save(c))}
   CF.sel.clear();if(mal.length||r.quedan)aviso(`${bien.length} de ${L.length} OM archivadas`,`${mal.length?`<p>No se archivaron, y no se borró nada de ellas:<br>${mal.map(esc).join('<br>')}</p>`:''}${r.quedan?`<p>Quedan ${r.quedan} fotos por borrar de la nube. Use <b>Reintentar</b> en Corte mensual.</p>`:''}`);else toast(`${bien.length} OM archivada(s)${r.n?` · ${r.n} fotos borradas de la nube`:''}`)}})}
async function liberaFotos(os){let n=0,quedan=0;if(!Cloud.on())return{n,quedan};for(const o of os.filter(o=>o?.arch?.pf?.length)){const t=o.arch.pf.length,q=await Cloud.borraFotos(o.arch.pf);n+=t-q.length;quedan+=q.length;if(q.length!==t){o.arch={...o.arch,pf:q};touch(o)}}if(n){await save('ordenes');await Cloud.sync()}return{n,quedan}}

/* Cada 6 o 12 meses: la tabla de archivadas sale en Excel y sus filas se quitan de la nube */
async function retirar(per){const A=terminadas().filter(f=>f.o.arch&&enPer(f.fin,per)),L=A.filter(f=>!f.o.arch.pf?.length&&sitArch(f).k==='si'),no=A.length-L.length;if(!L.length)return aviso('Todavía no se puede retirar','<p>Primero termine de borrar las fotos pendientes o archive los documentos nuevos de esas OM.</p>');
 let blob;try{blob=await tablaX(L)}catch(e){console.warn(e);return toast('No se pudo generar el Excel (requiere internet la primera vez)')}
 dosPasos({titulo:`Base de datos · ${perT(per)}`,name:`BASE_OM_${per}.xlsx`,blob,boton:'Quitar filas de la nube',cuerpo:`<p>${L.length} OM archivadas en el Excel. Al quitarlas ya no saldrán en los cortes mensuales de la app.</p>${no?`<p class="bad">${no} OM no se incluyen porque tienen fotos o documentos pendientes.</p>`:''}`,
  ok:async()=>{const ids=L.map(f=>f.o.id);if(PROFILE){if(!Cloud.on()||!navigator.onLine)throw new Error('necesita internet');let n=0;
    for(const f of L){const{data,error}=await SB.from('ordenes').update({data:{id:f.o.id,om:f.o.om,arch:1,ret:1},eliminado:true}).eq('id',f.o.id).select('id');if(error)throw error;n+=data.length}await Cloud.sync();toast(`${n} filas retiradas de la nube`)}
   else{S.ordenes=S.ordenes.filter(o=>!ids.includes(o.id));save('ordenes');toast(`${ids.length} filas retiradas`)}}})}

/* Cambios que estaban solo en este equipo cuando otro archivó la OM: no se suben, pero tampoco se pierden */
let RES=[];
function rescata(col,r){const d=clon(r);delete d._d;RES=[{c:col,d,f:nowStamp()},...RES.filter(x=>x.d.id!==d.id)];DB.set('rescate',RES);toast(`La OM ${d.om||''} fue archivada. Sus cambios sin subir quedaron en Inicio`)}
const rescateCard=()=>RES.length?`<div class="card" id="resc"><b>Cambios de OM ya archivadas que no llegaron a subir</b><p class="mut">Están solo en este equipo. Descargue el PDF y entréguelo a su supervisor.</p>${RES.map((x,i)=>`<div class="item"><div class="t"><b>OM ${esc(x.d.om||'')} · ${esc(DOC_T[x.c])}</b><div class="mut">${esc(fdate(x.d.fecha)||'')} · detectado ${esc(x.f)}</div></div><button class="s" data-rp="${i}">PDF</button><button class="s d" data-rx="${i}">Quitar</button></div>`).join('')}</div>`:'';
function hookRescate(){$$('[data-rp]').forEach(b=>b.onclick=e=>{e.stopPropagation();const x=RES[+b.dataset.rp];docAction('pdf',x.c,x.d)});
 $$('[data-rx]').forEach(b=>b.onclick=async e=>{e.stopPropagation();if(await pide('<p>¿Quitar este documento? Es la única copia de esos cambios.</p>','Quitar')==null)return;RES.splice(+b.dataset.rx,1);DB.set('rescate',RES);route()})}

/* ===== Datos de prueba ===== */
function demoData(){const tec=live('personal').filter(p=>p.rol==='TEC'),sup=(isSup(me())&&me().firma?me():null)||live('personal').filter(p=>isSup(p)&&p.firma)[0]||live('personal').filter(isSup)[0]||me(),eqs=live('activos').filter(a=>+a.nivel===6),mats=live('materiales');
 if(tec.length<2||!eqs.length)return toast('Primero cargue personal (al menos 2 técnicos) y activos');
 const pick=(arr,i)=>arr[i%arr.length];const bombas=eqs.filter(a=>/bomba/i.test(a.clase||''));const E=i=>pick(bombas.length?bombas:eqs,i*7+3);
 const dt=n=>{const d=new Date();d.setDate(d.getDate()-n);return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`};
 const st=(n,h)=>{const d=new Date();d.setDate(d.getDate()-n);return d.toLocaleDateString('es-PE')+', '+h};
 const base=900001+Math.floor(Math.random()*90)*100;let k=0;const made=[];
 const PL=[
  {d:'Cambio de sello mecánico',ini:5,pasos:[[20,'- Aplicación de LOTO y permiso de trabajo\n- Drenado y desacople de bomba','Desmontar sello'],[60,'- Desmontaje de sello mecánico dañado\n- Inspección de eje y camisa: sin daños','Instalar sello nuevo'],[100,'- Montaje de sello nuevo\n- Acople y alineamiento\n- Prueba en marcha sin fugas','']],rep:'aprobado',ped:'aprobado',alin:'aprobado',tar:1,sob:1,est:'Terminada'},
  {d:'Reparación integral de bomba',ini:4,pasos:[[30,'- LOTO, desmontaje de bomba y traslado a taller','Inspección en taller'],[70,'- Cambio de rodamientos 6309 y retenes\n- Medición de juego de impulsor','Montaje en campo'],[100,'- Montaje en campo, alineamiento láser\n- Prueba funcional OK','']],rep:'borrador',ped:'enviado',alin:'enviado',tar:1,est:'Terminada'},
  {d:'Corrección de vibración alta',ini:3,pasos:[[50,'- Medición de vibraciones y verificación de base','Realinear'],[100,'- Realineamiento motor-bomba\n- Vibración dentro de rango','']],rep:null,alin:'borrador',est:'Terminada'},
  {d:'Cambio de rodamientos lado acople',ini:2,pasos:[[25,'- LOTO y desacople','Retirar rodamientos'],[60,'- Retiro de rodamientos con extractor','Esperar repuesto de almacén']],ped:'enviado',est:'En ejecución'},
  {d:'Fuga por empaquetadura',ini:3,pasos:[[30,'- Aislamiento y drenado de línea\n- Retiro de empaquetadura','Paralizado: falta empaquetadura 6" ASME 150']],ped:'borrador',tar:1,est:'Paralizada'},
  {d:'Inspección por ruido anormal',ini:1,pasos:[[15,'- Inspección sensorial y medición de temperatura de rodamientos','Programar parada']],sob:1,est:'En ejecución'},
  {d:'Mantenimiento preventivo de acoplamiento',ini:0,pasos:[],est:'Programada'},
  {d:'Cambio de impulsor',ini:8,pasos:[[50,'- Desmontaje de carcasa e impulsor','Montaje'],[100,'- Montaje de impulsor nuevo y prueba','']],rep:'aprobado',est:'Cerrada'}];
 const sig=p=>p?.firma||null,apr=(d,n)=>{d.estado='aprobado';d.aprobado=st(n,'17:30:00');d.supFirmo=sup?.id;d.firmaSup=sig(sup);d.supN=sup?.nombre};
 for(const pl of PL){const a=E(k),t=[pick(tec,k),pick(tec,k+1)];const o=touch({id:uid(),om:String(base+k),tag:a.codigo,desc:pl.d,fecha:dt(pl.ini),prioridad:['ALTA','MEDIA','EMERGENCIA'][k%3],tipoEq:eq(a.codigo)?.tipo||'',sup:sup?.id||'',tecnicos:t.map(x=>x.ficha),estado:'Programada',avance:0,recIng:'',demo:1});S.ordenes.push(o);k++;
  pl.pasos.forEach(([pc,act,pen],i)=>{const f=dt(Math.max(0,pl.ini-i));const d=newDoc('avances',o);Object.assign(d,{fecha:f,actividades:act,pendientes:pen,pct:String(pc),estadoOM:pc===100?'Terminada':(pl.est==='Paralizada'&&i===pl.pasos.length-1?'Paralizada':'En ejecución'),demo:1,creado:st(Math.max(0,pl.ini-i),'16:30:00')});d.personal=t.map(p=>({fecha:f,ficha:p.ficha,nombre:p.nombre,horas:'8',firma:sig(p)}));d.estado='enviado';if(i<pl.pasos.length-1||pc===100)apr(d,Math.max(0,pl.ini-i));touch(d)});
  syncOM(o.om);if(pl.est==='Cerrada'){o.estado='Cerrada';o.avance=100;touch(o)}
  if(pl.rep){const r=newDoc('reportes',o);r.demo=1;r.antecedentes='- Operaciones reporta '+pl.d.toLowerCase()+' en '+a.codigo+'.';r.permiso='PT-'+(4100+k);if(pl.rep!=='borrador'){r.resultados+='\n- Equipo entregado a Operaciones, operativo.';r.estado='enviado'}if(pl.rep==='aprobado'){apr(r,0)}touch(r)}
  if(pl.ped){const p=newDoc('pedidos',o);p.demo=1;p.items=[0,1,2].map(i=>pick(mats.length?mats:[{codigo:'',desc:'MATERIAL DE PRUEBA',um:'UND'}],k*3+i)).map((m,i)=>({codigo:m.codigo||'',desc:m.desc,um:m.um||'UND',cant:String(i+1),obs:i?'':'Urgente'}));p.solicitante=t[0].id;p.firma=sig(t[0]);if(pl.ped!=='borrador')p.estado='enviado';if(pl.ped==='aprobado')apr(p,1);touch(p)}
  if(pl.alin){const l=newDoc('alin',o);l.demo=1;l.al={rh:['0.21','0.03'],ah:['0.12','0.02'],rv:['0.35','0.04'],av:['0.09','0.01']};l.juegos={r:['0.10','0.12'],a:['0.20','0.22']};l.obs='Alineamiento con equipo láser. Valores finales dentro de tolerancia.';l.personal.forEach(p=>{p.horas='3';p.firma=sig(P(p.ficha))});l.firmas={elab:sig(t[0]),elabN:t[0].nombre};if(pl.alin!=='borrador')l.estado='enviado';if(pl.alin==='aprobado'){apr(l,0);l.firmas.apr=sig(sup);l.firmas.aprN=sup?.nombre}touch(l)}
  if(pl.tar){const c=newDoc('tarjetas',o);c.demo=1;c.sintoma='Fuga y ruido en lado acople';c.trabajo=pl.d;c.recIng='Verificar alineamiento al montar';c.nl=String(5000+k);touch(c)}
  if(pl.sob){const s=newDoc('sobre',o);s.demo=1;s.actividad=pl.d.toLowerCase();s.filas.forEach(f=>{f.hi='16:36';f.hf='20:00';f.motivo=motivoST(o,s.actividad)});s.aprobador=sup?.nombre||'';touch(s)}
  made.push(o.om)}
 COLS.forEach(c=>save(c));toast(`Se crearon ${made.length} OM de prueba (${made[0]}–${made.at(-1)})`);return made}
function demoClear(){let n=0;for(const c of COLS){if(c==='config')continue;for(const r of S[c])if(r.demo&&!r._del){r._del=1;touch(r);n++}save(c)}toast(`${n} registros de prueba borrados`)}

/* ===== Datos ===== */
/* ===== Datos maestros y configuración ===== */
let dTab='empresa',actPath=null,actQ='';
function vDatos(){const u=me(),g=!PROFILE||isGestor(u),adm=!PROFILE||u?.rol==='ADMIN';
 const T=[['empresa','Empresa'],...(PROFILE&&isSup(u)?[['usuarios','Usuarios']]:[]),['personal','Personal'],['activos','Activos ISO 14224'],['catalogo','Materiales'],['respaldo','Respaldo']];
 if(!T.some(t=>t[0]===dTab))dTab='empresa';
 app().innerHTML=`<h2>Datos y configuración</h2><div class="row" style="margin-bottom:12px">${T.map(([k,l])=>`<button class="s${dTab===k?' p':''}" data-t="${k}">${l}</button>`).join('')}</div><div id="dv"></div>`;
 $$('[data-t]').forEach(b=>b.onclick=()=>{dTab=b.dataset.t;vDatos()});
 ({empresa:dEmp,usuarios:dUsers,personal:dPers,activos:dAct,catalogo:dCat,respaldo:dBak})[dTab]($('#dv'),{g,adm})}

async function xlsxBlob(sheets){await loadXLSX();const wb=XLSX.utils.book_new();for(const[n,rows,w]of sheets){const ws=XLSX.utils.aoa_to_sheet(rows);if(w)ws['!cols']=w.map(x=>({wch:x}));XLSX.utils.book_append_sheet(wb,ws,n)}
 return new Blob([XLSX.write(wb,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
async function plantilla(name,sheets){try{offerFile(name,await xlsxBlob(sheets),'Plantilla lista para llenar')}catch(e){toast('No se pudo generar la plantilla (requiere internet la primera vez)')}}
const ro=x=>x?'':'disabled';

/* --- Empresa --- */
function dEmp(el,{adm}){const c=S.config;el.innerHTML=`<div class="card"><h3 style="margin-top:0">Empresa</h3>${PROFILE&&c.codigo?`<p>Código para que tu equipo se registre: <b style="font-size:22px;letter-spacing:2px;color:var(--acc)">${esc(c.codigo)}</b> <button class="s" id="cpc">Copiar</button></p>`:''}
 <div class="grid"><label>Nombre de la empresa<input data-c="empresa" value="${esc(c.empresa)}" ${ro(adm)}></label><label>RUC / ID fiscal<input data-c="ruc" value="${esc(c.ruc)}" ${ro(adm)}></label></div>
 <div style="margin-top:12px"><b>Logo (sale en todos los formatos)</b><div class="row" style="margin-top:6px">${c.logo?`<img src="${esc(c.logo)}" alt="logo" style="height:56px;background:#fff;padding:4px;border-radius:6px;border:1px solid var(--line)">`:'<span class="mut">Sin logo</span>'}${adm?`<button id="lg">${c.logo?'Cambiar logo':'Cargar logo'}</button>${c.logo?'<button id="lgx" class="d">Quitar</button>':''}`:''}</div><input type="file" id="lgf" accept="image/*" hidden></div></div>
 <div class="card"><h3 style="margin-top:0">Textos de los formatos</h3><div class="grid">${TEXTOS.map(([k,l])=>`<label>${l}<input data-c="${k}" value="${esc(c[k]??'')}" ${k==='color'?'type="color" style="height:44px;padding:4px"':''} ${ro(adm)}></label>`).join('')}</div>${adm?'':'<p class="mut">Solo el administrador puede cambiar estos datos.</p>'}</div>`;
 if(!adm)return;
 const mark=()=>{c._d=1;c.actualizado=Date.now();save('config')};
 el.oninput=e=>{const k=e.target.dataset.c;if(k){c[k]=e.target.value;mark()}};
 $('#lg').onclick=()=>$('#lgf').click();$('#lgf').onchange=async e=>{c.logo=await fileToData(e.target.files[0],600,'image/png');mark();dEmp(el,{adm})};const x=$('#lgx');if(x)x.onclick=()=>{c.logo=null;mark();dEmp(el,{adm})};
 const cp=$('#cpc');if(cp)cp.onclick=()=>navigator.clipboard?.writeText(c.codigo).then(()=>toast('Código copiado')).catch(()=>{})}

/* --- Usuarios (nube) --- */
async function dUsers(el){el.innerHTML='<div class="card"><p class="mut">Cargando usuarios…</p></div>';let list=[];try{list=await Cloud.users()}catch(e){el.innerHTML='<div class="card">Sin conexión. Los usuarios se gestionan en línea.</div>';return}
 const u=me();el.innerHTML=`<div class="card"><p class="mut">Las cuentas nuevas aparecen como pendientes. Actívalas y asígnales rol y ficha (la ficha enlaza la cuenta con el personal y con las OMs asignadas).</p>
 ${list.sort((a,b)=>a.activo-b.activo).map(p=>`<div class="item"><div class="t"><b>${esc(p.nombre||'(sin nombre)')}</b><div class="mut">${p.activo?'Activo':'<b class="bad">Pendiente de activación</b>'}</div>
 <div class="grid" style="margin-top:6px"><label>Ficha<input data-uf="${p.id}" value="${esc(p.ficha||'')}"></label><label>Rol<select data-ur="${p.id}" ${p.id===PROFILE.id?'disabled':''}>${Object.entries(ROLES).filter(([k])=>u.rol==='ADMIN'||k!=='ADMIN').map(([k,l])=>`<option value="${k}"${k===p.rol?' selected':''}>${l}</option>`).join('')}</select></label></div></div>
 ${p.id===PROFILE.id?'<span class="pill aprobado">Tú</span>':`<button class="s${p.activo?'':' p'}" data-ua="${p.id}">${p.activo?'Desactivar':'Activar'}</button>`}</div>`).join('')}</div>`;
 const upd=async(id,patch)=>{try{await Cloud.updUser(id,patch);toast('Guardado')}catch(e){toast('No se pudo guardar: '+(e.message||''))}};
 el.onchange=e=>{const t=e.target;if(t.dataset.uf)upd(t.dataset.uf,{ficha:t.value.trim()||null});if(t.dataset.ur)upd(t.dataset.ur,{rol:t.value})};
 el.onclick=async e=>{const id=e.target.dataset.ua;if(id){const p=list.find(x=>x.id===id);await upd(id,{activo:!p.activo});dUsers(el)}}}

/* --- Personal --- */
function dPers(el,{g}){const L2=live('personal').sort((a,b)=>a.nombre.localeCompare(b.nombre));
 el.innerHTML=`<div class="card"><div class="row">${g?'<button class="p" id="np">+ Agregar persona</button><button id="ip">Importar Excel</button><button id="tp">Descargar plantilla</button>':''}</div><input type="file" id="ipf" accept=".xlsx,.xls,.csv" hidden>
 <p class="mut">${L2.length} personas. Toque la firma para registrarla (dedo o imagen).</p>
 ${L2.map(p=>`<div class="item"><div class="t"><b>${esc(p.nombre)}</b><div class="mut">${[p.ficha&&'Ficha '+p.ficha,p.puesto,p.area,p.especialidad,ROLES[p.rol]].filter(Boolean).map(esc).join(' · ')}</div></div><div style="width:110px">${sigBox(p.firma,`data-sig="${esc(p.id)}"`,'Firma')}</div>${g?`<button class="s" data-ed="${esc(p.id)}">Editar</button>`:''}</div>`).join('')||'<p>Aún no hay personal. Agréguelo uno por uno o con la plantilla Excel.</p>'}</div>`;
 el.onclick=async e=>{const s=e.target.closest('[data-sig]');if(s){const p=P(s.dataset.sig);const u=me();if(PROFILE&&!g&&p.ficha!==u?.ficha)return toast('Solo puede registrar su propia firma');const v=await sigModal('Firma de '+p.nombre,p.firma);if(v){p.firma=v;touch(p);save('personal');dPers(el,{g})}}const ed=e.target.dataset.ed;if(ed)persEdit(P(ed),el,g)};
 if(!g)return;$('#np').onclick=()=>persEdit(null,el,g);$('#ip').onclick=()=>$('#ipf').click();
 $('#tp').onclick=()=>plantilla('plantilla_personal.xlsx',[['Personal',[['FICHA','APELLIDOS Y NOMBRES','PUESTO','AREA / JEFATURA','ESPECIALIDAD','ROL (ADMIN/SUP/PLAN/TEC)'],['12345','PEREZ GOMEZ JUAN','Técnico mecánico','Mantenimiento Rotativo','Mecánico','TEC'],['23456','DIAZ RUIZ ANA','Supervisora de mantenimiento','Mantenimiento Plantas','Mecánico','SUP']],[10,34,26,26,16,22]]]);
 $('#ipf').onchange=async e=>{try{const rows=await readSheet(e.target.files[0]);if(rows.length&&/FICHA|NOMBRE/i.test(rows[0].join(' ')))rows.shift();let n=0;
  for(const r of rows){const nombre=String(r[1]||'').trim();if(!nombre)continue;const fi=String(r[0]||'').trim();let p=fi&&S.personal.find(x=>x.ficha===fi&&!x._del);if(!p){p={id:uid(),firma:null};S.personal.push(p)}
   Object.assign(p,{ficha:fi,nombre,puesto:String(r[2]||''),area:String(r[3]||''),especialidad:String(r[4]||''),rol:(String(r[5]||'TEC').toUpperCase().match(/ADMIN|SUP|PLAN|TEC/)||['TEC'])[0]});touch(p);n++}
  save('personal');toast(n+' personas cargadas');dPers(el,{g})}catch(_){toast('No se pudo leer el archivo')}}}
function persEdit(p,el,g){const n=!p;p=p||{id:uid(),ficha:'',nombre:'',puesto:'',area:'',especialidad:'Mecánico',rol:'TEC',firma:null};
 const m=modal(`<h3 style="margin-top:0">${n?'Nueva persona':esc(p.nombre)}</h3><form class="grid"><label>Ficha / DNI<input name="ficha" value="${esc(p.ficha)}"></label><label>Apellidos y nombres<input name="nombre" required value="${esc(p.nombre)}"></label><label>Puesto de trabajo<input name="puesto" value="${esc(p.puesto||'')}" placeholder="Ej. Técnico mecánico"></label><label>Área / jefatura<input name="area" value="${esc(p.area||'')}"></label>
 <label>Especialidad<select name="especialidad">${ESPEC.map(x=>`<option${x===p.especialidad?' selected':''}>${x}</option>`).join('')}</select></label><label>Rol en la app<select name="rol">${Object.entries(ROLES).map(([k,l])=>`<option value="${k}"${k===p.rol?' selected':''}>${l}</option>`).join('')}</select></label>
 <div class="row" style="grid-column:1/-1">${n?'':'<button type="button" class="d" data-a="del">Eliminar</button>'}<span style="flex:1"></span><button type="button" data-a="n">Cancelar</button><button class="p">Guardar</button></div></form>`);
 $('form',m).onsubmit=e=>{e.preventDefault();Object.assign(p,Object.fromEntries(new FormData(e.target)));touch(p);if(n)S.personal.push(p);save('personal');m.remove();dPers(el,{g});fillWho()};
 m.onclick=e=>{const a=e.target.dataset.a;if(a==='del'){p._del=1;touch(p);save('personal');dPers(el,{g});fillWho()}if(a)m.remove()}}

/* --- Activos ISO 14224 --- */
function dAct(el,{g}){const all=live('activos');const cur=actPath&&ACT[actPath];
 const kids=actQ.length>=2?searchEq(actQ,60,3):all.filter(a=>cur?a.padre_id===cur.id:(!a.padre_id||!ACT[a.padre_id])).sort((a,b)=>a.nivel-b.nivel||a.codigo.localeCompare(b.codigo));
 const crumbs=[];let x=cur,gd=0;while(x&&gd++<10){crumbs.unshift(x);x=ACT[x.padre_id]}
 const nKids=id=>all.filter(a=>a.padre_id===id).length;const shown=kids.slice(0,200);
 el.innerHTML=`<div class="card"><p class="mut" style="margin-top:0">Jerarquía según ISO 14224: ${Object.entries(NIVELES).map(([k,v])=>`${k} ${v}`).join(' › ')}. ${all.length} activos cargados.</p>
 <div class="row">${g?'<button class="p" id="na">+ Agregar aquí</button><button id="ia">Importar Excel</button><button id="ta">Descargar plantilla</button>':''}</div><input type="file" id="iaf" accept=".xlsx,.xls,.csv" hidden>
 <input id="aq" placeholder="Buscar ID, código o nombre en todos los niveles" value="${esc(actQ)}" style="margin-top:10px">
 <div class="row mut" style="margin:10px 0;font-size:14px"><a href="#datos" data-go="">Inicio</a>${crumbs.map(c=>` › <a href="#datos" data-go="${esc(c.id)}">${esc(c.codigo)}</a>`).join('')}</div>
 ${shown.map(a=>{const k=nKids(a.id);return `<div class="item"><div class="t" data-go="${esc(a.id)}" style="cursor:pointer"><b>${esc(a.codigo)}</b><span>${esc(a.nombre||'')}</span><div class="mut">${a.idEq?'ID '+esc(a.idEq)+' · ':''}Nivel ${a.nivel} · ${esc(NIVELES[a.nivel])}${a.clase?' · '+esc(a.clase):''}${a.producto?' · '+esc(a.producto):''}${k?` · ${k} debajo`:''}</div></div>${g?`<button class="s" data-ea="${esc(a.id)}">Editar</button>`:''}</div>`}).join('')||'<p>No hay activos en este nivel.'+(g&&!all.length?' Descargue la plantilla, llénela con su planta y equipos, e impórtela.':'')+'</p>'}
 ${kids.length>200?`<p class="mut">Mostrando 200 de ${kids.length}. Use el buscador.</p>`:''}</div>`;
 $('#aq').oninput=e=>{actQ=e.target.value;clearTimeout(dAct.t);dAct.t=setTimeout(()=>{dAct(el,{g});const i=$('#aq');i.focus();i.setSelectionRange(i.value.length,i.value.length)},250)};
 el.onclick=e=>{const go=e.target.closest('[data-go]');if(go){e.preventDefault();actPath=go.dataset.go||null;actQ='';return dAct(el,{g})}const ea=e.target.dataset.ea;if(ea)actEdit(ACT[ea],el,g)};
 if(!g)return;$('#na').onclick=()=>actEdit(null,el,g,cur);$('#ia').onclick=()=>$('#iaf').click();
 $('#ta').onclick=()=>plantilla('plantilla_activos_ISO14224.xlsx',[['Activos',[['NIVEL (3-9)','ID EQUIPO','CODIGO / TAG','NOMBRE / DESCRIPCION','CODIGO PADRE','CLASE DE EQUIPO','TIPO','FABRICANTE','MODELO','CRITICIDAD','PRODUCTO QUE MANEJA','SISTEMA'],
  [3,'','PLT-01','Planta industrial principal','','','','','','','',''],[4,'','U-100','Unidad de destilación','PLT-01','','','','','','',''],[5,'','U-100-S01','Sistema de carga','U-100','','','','','','',''],[6,'10001','P-101-A','Bomba de carga de crudo','U-100-S01','Bomba','Centrífuga','Goulds','3196','Alta','Crudo','Sistema de carga'],[7,'','P-101-A-SE','Sello mecánico','P-101-A','','Cartucho','','','','',''],[6,'10002','P-101-AM','Motor de bomba P-101-A','U-100-S01','Motor eléctrico','Inducción','WEG','W22','Media','','']],[10,12,18,34,16,18,14,14,12,11,20,22]],
  ['Niveles ISO 14224',[['Nivel','Jerarquía','Ejemplo'],[1,'Industria (no se carga)','Petróleo y gas'],[2,'Categoría de negocio (no se carga)','Refinación'],[3,'Instalación','Refinería / planta'],[4,'Planta / unidad','Unidad de destilación'],[5,'Sección / sistema','Sistema de carga'],[6,'Unidad de equipo (TAG)','Bomba P-101-A'],[7,'Subunidad','Sello mecánico, transmisión'],[8,'Componente / ítem mantenible','Rodamiento, impulsor'],[9,'Parte','Perno, O-ring']],[8,34,30]]]);
 $('#iaf').onchange=async e=>{try{const rows=await readSheet(e.target.files[0]);let hasId=false;if(rows.length&&/NIVEL/i.test(String(rows[0][0]))){hasId=/\bID\b/i.test(String(rows[0][1]));rows.shift()}toast(`Importando ${rows.length} filas…`);const n=importActivos(hasId?rows:rows.map(r=>[r[0],'',...r.slice(1)]));toast(n+' activos cargados'+(importActivos.nuevos?` · ${importActivos.nuevos} sistemas creados para los códigos padre que faltaban`:''));dAct(el,{g})}catch(err){console.error(err);toast('No se pudo leer el archivo')}}}
function importActivos(rows){const byC={};for(const a of S.activos)if(!a._del)byC[norm(a.codigo)]=a;let n=0;const pend=[];const T=v=>String(v??'').trim();
 // columnas: NIVEL, ID EQUIPO, CODIGO/TAG, NOMBRE, CODIGO PADRE, CLASE, TIPO, FABRICANTE, MODELO, CRITICIDAD, PRODUCTO, SISTEMA
 for(const r of rows){const cod=T(r[2]);const nv=parseInt(r[0]);if(!cod||!(nv>=3&&nv<=9))continue;let a=byC[norm(cod)];if(!a){a={id:uid()};S.activos.push(a);byC[norm(cod)]=a}
  Object.assign(a,{nivel:nv,idEq:T(r[1])||a.idEq||'',codigo:cod,nombre:T(r[3])||a.nombre||'',clase:T(r[5])||a.clase||'',tipo:T(r[6])||a.tipo||'',fabricante:T(r[7])||a.fabricante||'',modelo:T(r[8])||a.modelo||'',criticidad:T(r[9])||a.criticidad||'',producto:T(r[10])||a.producto||'',sistema:T(r[11])||a.sistema||''});pend.push([a,T(r[4])]);n++}
 let nuevos=0;// padre que no está en la plantilla: se crea un nivel intermedio colgado del código de la columna SISTEMA (si existe)
 for(const[a,pc]of pend){if(pc&&!byC[norm(pc)]){const up=byC[norm(a.sistema)];const p={id:uid(),nivel:Math.max(3,a.nivel-1),idEq:'',codigo:pc,nombre:'Sistema '+pc.replace(/_SYS$/i,''),padre_id:up&&up.nivel<a.nivel-1?up.id:null,clase:'',tipo:'',fabricante:'',modelo:'',criticidad:'',producto:'',sistema:''};S.activos.push(touch(p));byC[norm(pc)]=p;nuevos++}
  a.padre_id=pc?byC[norm(pc)].id:(byC[norm(a.sistema)]&&byC[norm(a.sistema)]!==a?byC[norm(a.sistema)].id:null);touch(a)}
 save('activos');buildEqIndex();importActivos.nuevos=nuevos;return n}
function actEdit(a,el,g,parent){const n=!a;a=a||{id:uid(),nivel:parent?Math.min(9,parent.nivel+1):3,idEq:'',codigo:'',nombre:'',padre_id:parent?.id||null,clase:'',tipo:'',fabricante:'',modelo:'',criticidad:'',producto:'',sistema:''};
 const pad=ACT[a.padre_id];const f=(k,l,o='')=>`<label>${l}<input name="${k}" value="${esc(a[k]||'')}" ${o}></label>`;
 const m=modal(`<h3 style="margin-top:0">${n?'Nuevo activo':esc(a.codigo)}</h3><form class="grid"><label>Nivel ISO 14224<select name="nivel">${Object.entries(NIVELES).map(([k,v])=>`<option value="${k}"${+k===+a.nivel?' selected':''}>${k} · ${v}</option>`).join('')}</select></label>${f('idEq','ID de equipo','inputmode="numeric"')}${f('codigo','Código / TAG','required')}${f('nombre','Nombre / descripción')}
 <label>Pertenece a (código padre)<input name="padre" value="${esc(pad?.codigo||'')}" placeholder="Vacío si es nivel superior"></label><label>Clase de equipo<input name="clase" list="cls" value="${esc(a.clase||'')}"><datalist id="cls">${CLASES.map(c=>`<option>${c}</option>`).join('')}</datalist></label>${f('tipo','Tipo')}${f('fabricante','Fabricante')}${f('modelo','Modelo')}${f('criticidad','Criticidad')}${f('producto','Producto que maneja')}${f('sistema','Sistema (texto)')}
 <div class="row" style="grid-column:1/-1">${n?'':'<button type="button" class="d" data-a="del">Eliminar</button>'}<span style="flex:1"></span><button type="button" data-a="n">Cancelar</button><button class="p">Guardar</button></div></form>`);
 $('form',m).onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));const pc=d.padre.trim();delete d.padre;d.nivel=+d.nivel;const dup=TAG[norm(d.codigo)];if(dup&&dup!==a)return toast('Ese código ya existe');d.idEq=d.idEq.trim();if(d.idEq){const di=live('activos').find(x=>x!==a&&String(x.idEq||'')===d.idEq);if(di)return toast('Ese ID ya está en '+di.codigo)}
  const pp=pc?TAG[norm(pc)]:null;if(pc&&!pp)return toast('No existe el código padre '+pc);Object.assign(a,d,{padre_id:pp?.id||null});touch(a);if(n)S.activos.push(a);save('activos');buildEqIndex();m.remove();dAct(el,{g})};
 m.onclick=e=>{const x=e.target.dataset.a;if(x==='del'){a._del=1;touch(a);save('activos');buildEqIndex();dAct(el,{g})}if(x)m.remove()}}

/* --- Catálogo de materiales --- */
function dCat(el,{g}){const L2=live('materiales');el.innerHTML=`<div class="card"><p class="mut" style="margin-top:0">Estos materiales aparecen al escribir en el pedido. Cargue materiales nuevos con la plantilla Excel.</p><div class="row">${g?'<button id="nm">+ Agregar</button>':''}<button id="im">Importar Excel</button><button id="tm">Descargar plantilla</button></div><input type="file" id="imf" accept=".xlsx,.xls,.csv,.txt" hidden>
 <div class="scroll" style="margin-top:10px"><table class="stack"><tr><th>Código SAP</th><th>Descripción</th><th>Unidad</th><th>Categoría</th><th></th></tr>${L2.map(x=>`<tr><td><input data-m="${x.id}.codigo" value="${esc(x.codigo)}" ${ro(g)}></td><td><input data-m="${x.id}.desc" value="${esc(x.desc)}" style="text-align:left;min-width:220px" ${ro(g)}></td><td><input data-m="${x.id}.um" value="${esc(x.um)}" ${ro(g)}></td><td><input data-m="${x.id}.cat" value="${esc(x.cat||'')}" ${ro(g)}></td><td>${g?`<button class="s d" data-rm="${x.id}">✕</button>`:''}</td></tr>`).join('')}</table></div></div>`;
 const M=id=>S.materiales.find(m=>m.id===id);
 el.oninput=e=>{const k=e.target.dataset.m;if(k){const[i,f]=k.split('.');const m=M(i);m[f]=e.target.value;touch(m);clearTimeout(dCat.t);dCat.t=setTimeout(()=>save('materiales'),400)}};
 el.onclick=e=>{const i=e.target.dataset.rm;if(i){const m=M(i);m._del=1;touch(m);save('materiales');dCat(el,{g})}};
 const nm=$('#nm');if(nm)nm.onclick=()=>{S.materiales.unshift(touch({id:uid(),codigo:'',desc:'',um:'UND',cat:''}));save('materiales');dCat(el,{g})};
 $('#tm').onclick=()=>plantilla('plantilla_materiales.xlsx',[['Materiales',[['CODIGO SAP','DESCRIPCION','UNIDAD','CATEGORIA'],['10-200-300400','RODAMIENTO RIGIDO DE BOLAS 6309-2Z/C3','UND','Rodamientos'],['','EMPAQUETADURA ESPIROMETALICA 4" CL300 RF','UND','Juntas']],[18,52,10,18]]]);
 $('#im').onclick=()=>$('#imf').click();$('#imf').onchange=async e=>{try{const n=importMateriales(await readSheet(e.target.files[0]));toast(n+' materiales cargados');dCat(el,{g})}catch(_){toast('No se pudo leer el archivo')}}}
function importMateriales(rows){if(rows.length&&/C[OÓ]D|DESCRIP/i.test(rows[0].join(' ')))rows.shift();let n=0;const byK={};live('materiales').forEach(m=>byK[(m.codigo||'')+'|'+norm(m.desc)]=m);
 rows.forEach(r=>{const desc=String(r[1]||'').trim();if(!desc)return;const cod=String(r[0]||'').trim();let m=byK[cod+'|'+norm(desc)];if(!m){m={id:uid()};S.materiales.push(m)}Object.assign(m,{codigo:cod,desc,um:String(r[2]||'UND'),cat:String(r[3]||'')});touch(m);n++});save('materiales');return n}

/* --- Respaldo --- */
function dBak(el){el.innerHTML=`<div class="mut" style="margin-bottom:10px">Versión ${VER} de la app</div><div class="card"><h3 style="margin-top:0">${PROFILE?'Sincronización':'Pasar datos entre teléfonos'}</h3>${PROFILE?`<p>Conectado como <b>${esc(PROFILE.nombre)}</b> (${esc(ROLES[PROFILE.rol])}). Los datos se sincronizan solos con internet. Última sincronización: <b>${esc(S.config.lastSync||'—')}</b>.</p><div class="row"><button class="p" id="sy">Sincronizar ahora</button><button id="lo">Cerrar sesión</button></div>`:`<p>En modo local los datos quedan en este teléfono. Para pasar un reporte usa <b>Enviar datos (.json)</b> y aquí <b>Importar</b>.</p>`}</div>${isGestor(me())?`<div class="card"><h3 style="margin-top:0">Datos de prueba</h3><p class="mut">Crea 8 OM de ejemplo con sus técnicos, equipos y materiales: avances diarios, reportes de ejecución, pedidos, tarjetas, alineamientos y sobretiempo en distintos estados. No toca sus datos; "Quitar prueba" borra solo lo creado aquí.</p><div class="row"><button class="p" id="demo">Generar OM de prueba</button><button id="demoX">Quitar prueba (${live('ordenes').filter(o=>o.demo).length} OM)</button></div></div>`:''}
 <div class="card"><h3 style="margin-top:0">Archivo de OM antiguas</h3><p class="mut">Corte mensual de OM al 100 %, descarga de sus documentos en PDF y base de datos en Excel.</p><button id="irC">Abrir corte mensual</button></div>
 <div class="card"><h3 style="margin-top:0">Respaldo</h3><div class="row"><button id="ex">Exportar todo (.json)</button><button id="im">Importar .json</button></div><input type="file" id="imf" accept=".json,application/json" hidden></div>
 ${PROFILE?'':'<div class="card"><h3 style="margin-top:0">Borrar datos</h3><p class="mut">Elimina todo lo guardado en este teléfono.</p><button class="d" id="wipe">Borrar todo</button></div>'}`;
 const pack=keys=>new Blob([JSON.stringify({app:'mantto',v:2,data:Object.fromEntries(keys.map(k=>[k,S[k]]))})],{type:'application/json'});
 $('#irC').onclick=()=>{RF.vista='corte';location.hash='resumen'};$('#ex').onclick=()=>offerFile(`respaldo_mantto_${today()}.json`,pack(COLS),'Respaldo listo');
 $('#im').onclick=()=>$('#imf').click();$('#imf').onchange=async e=>{try{const j=JSON.parse(await e.target.files[0].text());if(j.app!=='mantto')throw 0;importData(j.data)}catch(_){toast('Archivo no válido')}};
 const dm=$('#demo');if(dm)dm.onclick=()=>{const r=demoData();if(r){RF.vista='ordenes';RF.est='activas';RF.av='todos';RF.sinRep=false;location.hash='resumen'}};const dx=$('#demoX');if(dx)dx.onclick=()=>{const m=modal(`<p>¿Quitar las OM de prueba y sus documentos? Sus datos reales no se tocan.</p><div class="row"><button data-a="n">Cancelar</button><button class="p" data-a="y">Quitar prueba</button></div>`);m.onclick=e=>{if(e.target.dataset.a==='y'){demoClear();dBak(el)}if(e.target.dataset.a)m.remove()}};const sy=$('#sy');if(sy)sy.onclick=async()=>{await Cloud.sync(true);dBak(el)};const lo=$('#lo');if(lo)lo.onclick=()=>Cloud.logout();
 const w=$('#wipe');if(w)w.onclick=()=>{const m=modal(`<p>¿Borrar todos los datos de este teléfono?</p><div class="row"><button data-a="n">Cancelar</button><button class="p" data-a="y">Borrar todo</button></div>`);m.onclick=e=>{if(e.target.dataset.a==='y'){COLS.forEach(k=>{S[k]=DEF[k]();save(k)});buildEqIndex();fillWho();route()}if(e.target.dataset.a)m.remove()}}}
function importData(data){let n=0;
 if(data.config){const keep=['logo','empresa','ruc',...TEXTOS.map(t=>t[0])];keep.forEach(k=>{if(data.config[k])S.config[k]=data.config[k]});S.config._d=1;n++}
 if(data.eqx&&!data.activos)toast('Formato de equipos antiguo: use la plantilla de activos');
 for(const k in data){if(!COLS.includes(k)||k==='config'||!Array.isArray(data[k]))continue;
  for(let r of data[k]){if(k==='personal'&&r.cargo&&!r.rol){r={...r,rol:r.cargo==='COOR'?'SUP':r.cargo};delete r.cargo}const i=S[k].findIndex(x=>x.id===r.id||(k==='personal'&&r.ficha&&x.ficha===r.ficha));
   if(i<0){S[k].unshift(touch({...r}));n++}else if((r.actualizado||0)>=(S[k][i].actualizado||0)||k==='personal'&&r.firma&&!S[k][i].firma){S[k][i]=touch({...S[k][i],...r,id:S[k][i].id});n++}}}
 COLS.forEach(save);buildEqIndex();fillWho();toast(`Importado: ${n} registros`);route()}

/* ===== PDF · diseño de ingeniería ===== */
const hexRgb=h=>{const m=String(h||'').match(/^#?([0-9a-f]{6})$/i);const n=parseInt(m?m[1]:'1F3A5F',16);return[n>>16&255,n>>8&255,n&255]};
const mix=(c,k)=>c.map(v=>Math.round(v+(255-v)*k));
let AC=[31,58,95],TINT=[232,237,243],INK=[28,32,38],MUTE=[105,114,125],RULE=[198,206,216];
function pdfTheme(){AC=hexRgb(S.config.color);TINT=mix(AC,.9)}
const TS={theme:'grid',styles:{font:'helvetica',fontSize:8,cellPadding:1.6,lineColor:[198,206,216],lineWidth:.15,textColor:[28,32,38],valign:'middle',overflow:'linebreak'},headStyles:{fontStyle:'bold',halign:'center',textColor:255,fontSize:7.6},alternateRowStyles:{},margin:{left:12,right:12}};
const tsH=()=>({...TS,headStyles:{...TS.headStyles,fillColor:AC}});
const L=t=>({content:String(t).toUpperCase().replace(/:$/,''),styles:{fontStyle:'bold',fontSize:6.6,textColor:MUTE,fillColor:TINT}});
const V=(t,o={})=>({content:String(t??''),styles:{fontStyle:'bold',textColor:INK,fontSize:8.4,...o}});
const imgFmt=s=>/^data:image\/jpe?g/.test(s)?'JPEG':'PNG';
function fitImg(doc,src,x,y,w,h){if(!src)return;try{const p=doc.getImageProperties(src);const k=Math.min(w/p.width,h/p.height);const iw=p.width*k,ih=p.height*k;doc.addImage(src,imgFmt(src),x+(w-iw)/2,y+(h-ih)/2,iw,ih)}catch(e){}}
const lastY=doc=>doc.lastAutoTable.finalY;
const PW=doc=>doc.internal.pageSize.getWidth(),PH=doc=>doc.internal.pageSize.getHeight();
const EST_C={borrador:[120,128,138],enviado:[196,120,0],aprobado:[16,128,72]};
// Cabecera: logo · empresa + título · bloque de datos del documento
function pdfHead(doc,title,meta=[],estado){pdfTheme();const W=PW(doc),M=12,H=24,y=10;doc.setDrawColor(...RULE);doc.setLineWidth(.25);doc.rect(M,y,W-2*M,H);
 const lw=44;doc.line(M+lw,y,M+lw,y+H);if(S.config.logo)fitImg(doc,S.config.logo,M+3,y+3,lw-6,H-6);else{doc.setFont('helvetica','bold');doc.setFontSize(10);doc.setTextColor(...AC);doc.text(doc.splitTextToSize(S.config.empresa||'',lw-6),M+lw/2,y+H/2,{align:'center',baseline:'middle'})}
 const rw=52,rx=W-M-rw;doc.line(rx,y,rx,y+H);
 const cx=(M+lw+rx)/2;doc.setTextColor(...MUTE);doc.setFont('helvetica','normal');doc.setFontSize(7);doc.text((S.config.empresa||'').toUpperCase(),cx,y+6,{align:'center'});
 doc.setTextColor(...INK);doc.setFont('helvetica','bold');doc.setFontSize(title.length>40?10.5:12);doc.text(doc.splitTextToSize(title,rx-M-lw-6),cx,y+12.5,{align:'center'});
 doc.setFont('helvetica','normal');doc.setFontSize(7);doc.setTextColor(...MUTE);doc.text(S.config.jefatura||'',cx,y+H-3,{align:'center'});
 const rows=[...meta];if(estado)rows.push(['Estado',estado.toUpperCase()]);const rh=H/Math.max(rows.length,1);
 rows.forEach(([k,v],i)=>{const yy=y+i*rh;if(i)doc.line(rx,yy,W-M,yy);doc.setFillColor(...TINT);doc.rect(rx,yy,20,rh,'F');doc.setFontSize(6.3);doc.setTextColor(...MUTE);doc.setFont('helvetica','bold');{const t=doc.splitTextToSize(String(k).toUpperCase(),17.5);if(t.length>1){doc.setFontSize(5.8);doc.text(t,rx+1.5,yy+rh/2-(t.length-1)*1.1+.7,{lineHeightFactor:1.08})}else doc.text(t[0],rx+1.5,yy+rh/2,{baseline:'middle'})}
  doc.setFontSize(8);doc.setTextColor(...(k==='Estado'?(EST_C[estado]||INK):INK));{const w=doc.getTextWidth(String(v??''));if(w>29)doc.setFontSize(Math.max(4.5,8*29/w))}doc.text(String(v??''),rx+21.5,yy+rh/2,{baseline:'middle'})});
 doc.setDrawColor(...RULE);doc.rect(rx,y,rw,H);doc.setFillColor(...AC);doc.rect(M,y+H+.6,W-2*M,1.1,'F');doc.setTextColor(...INK);doc.setDrawColor(0);return y+H+5}
function wm(doc,d,col){if(d.estado==='aprobado'||['tarjetas','sobre','pedidos'].includes(col))return;const n=doc.hojasPropias||doc.getNumberOfPages();for(let i=(doc.base||0)+1;i<=n;i++){doc.setPage(i);doc.saveGraphicsState();doc.setGState(new doc.GState({opacity:.07}));doc.setFontSize(80);doc.setFont('helvetica','bold');doc.setTextColor(...AC);doc.text('BORRADOR',PW(doc)/2,PH(doc)/2,{align:'center',angle:35});doc.restoreGraphicsState()}}
function addFooters(doc,d,col,label){wm(doc,d,col);const n=doc.getNumberOfPages(),b=doc.base||0;for(let i=b+1;i<=(doc.hojasPropias||n);i++){doc.setPage(i);const W=PW(doc),H=PH(doc);doc.setDrawColor(...RULE);doc.setLineWidth(.2);doc.line(12,H-10,W-12,H-10);doc.setFontSize(6.8);doc.setTextColor(...MUTE);doc.setFont('helvetica','normal');
 doc.text(`${S.config.empresa||''}${S.config.ruc?' · RUC '+S.config.ruc:''}`,12,H-6.5);doc.text(`${label||[d.om&&'OM '+d.om,d.tag].filter(Boolean).join(' · ')} · Documento generado digitalmente`,W/2,H-6.5,{align:'center'});doc.text(`Página ${i-b} de ${n-b}`,W-12,H-6.5,{align:'right'})}doc.setTextColor(...INK)}
function kv(doc,y,rows,cs){doc.autoTable({...TS,startY:y,body:rows,columnStyles:cs||{}});return lastY(doc)}
function hdrTable(doc,y,d){return kv(doc,y,[[L('Centro'),V(S.config.centro),L('Orden (OM)'),V(d.om),L('Fecha inicio'),V(fdate(d.fi)),L('Fecha fin'),V(fdate(d.ff))],
 [L('Descripción'),{...V(d.desc),colSpan:7}],[L('Tag'),{...V(tagId(d.tag)),colSpan:3},L('Prioridad'),{...V(d.prioridad),colSpan:3}],[L('Unidad'),{...V(d.unidad),colSpan:3},L('Tipo equipo'),{...V(d.tipoEq),colSpan:3}],[L('Supervisor'),{...V(P(d.sup)?.nombre||''),colSpan:3},L('Rec. ingeniería'),{...V(d.recIng),colSpan:3}]],{0:{cellWidth:22},2:{cellWidth:22},4:{cellWidth:22},6:{cellWidth:18}})}
function secHead(doc,y,title){doc.autoTable({...tsH(),startY:y,head:[[{content:title,styles:{halign:'left'}}]],body:[]});return lastY(doc)}
function persPdf(doc,d,y,rg){const L=rg?juntaPers(d.personal):d.personal;doc.autoTable({...tsH(),startY:y+3,head:[[{content:'PERSONAL TÉCNICO',colSpan:5,styles:{halign:'left'}}],['Fecha','Ficha','Apellidos y nombres',rg?'Total horas':'Horas','Firma']],body:(L.length?L:[{}]).map(p=>[rg?rango(p):fdate(p.fecha),p.ficha||'',p.nombre||'',p.horas||'',{content:'',img:p.firma}]),
 headStyles:{...tsH().headStyles},bodyStyles:{minCellHeight:9},columnStyles:{0:{cellWidth:rg?40:22,halign:'center'},1:{cellWidth:18,halign:'center'},3:{cellWidth:rg?20:14,halign:'center'},4:{cellWidth:36}},didParseCell:c=>{if(c.section==='head'&&c.row.index===1){c.cell.styles.fillColor=TINT;c.cell.styles.textColor=MUTE}},didDrawCell:c=>{if(c.section==='body'&&c.cell.raw?.img)fitImg(doc,c.cell.raw.img,c.cell.x+1,c.cell.y+.6,c.cell.width-2,c.cell.height-1.2)}});return lastY(doc)}
function secPdf(doc,y,title,text,minH=18){doc.autoTable({...tsH(),startY:y+3,head:[[{content:title,styles:{halign:'left'}}]],body:[[{content:text||'—',styles:{minCellHeight:minH,valign:'top',fontSize:8.4,cellPadding:2.4}}]],rowPageBreak:'auto'});return lastY(doc)}
function signRow(doc,y,cells,nota){const W=PW(doc),H=PH(doc);if(y+34>H-14){doc.addPage();y=16}const g=4,w=nota?90:(W-24-g*(cells.length-1))/cells.length;
 if(nota){doc.setFont('helvetica','normal');doc.setFontSize(7.6);doc.setTextColor(...MUTE);doc.text(nota.split('\n'),12,y+14)}
 cells.forEach((c,i)=>{const x=nota?W-12-w:12+i*(w+g);doc.setDrawColor(...RULE);doc.setLineWidth(.25);doc.roundedRect(x,y,w,32,1.5,1.5);doc.setFillColor(...TINT);doc.rect(x+.2,y+.2,w-.4,5.6,'F');doc.setFont('helvetica','bold');doc.setFontSize(6.8);doc.setTextColor(...MUTE);doc.text(c.t.toUpperCase().replace(/:$/,''),x+2.5,y+3.9);
  fitImg(doc,c.img,x+4,y+7,w-8,13);doc.setDrawColor(...MUTE);doc.line(x+6,y+21.5,x+w-6,y+21.5);doc.setTextColor(...INK);doc.setFontSize(7.8);doc.text(doc.splitTextToSize(c.n||'',w-6)[0]||'',x+w/2,y+25,{align:'center'});
  doc.setFont('helvetica','normal');doc.setFontSize(6.6);doc.setTextColor(...MUTE);doc.text(doc.splitTextToSize(c.r||'',w-6)[0]||'',x+w/2,y+28.2,{align:'center'});if(c.img&&c.f){doc.setFontSize(5.8);doc.text('Firmado digitalmente '+c.f,x+w/2,y+31,{align:'center'})}});doc.setTextColor(...INK);return y+35}
function photosPdf(doc,d,title='REGISTRO FOTOGRÁFICO'){doc.addPage();let y=pdfHead(doc,title,[['OM',d.om||''],['Tag',d.tag||'']]);const W=(PW(doc)-24-4)/2,Hh=68;let i=0;
 for(const f of d.fotos){if(!f.src){i++;continue}const c=i%2;if(c===0&&i>0)y+=Hh+12;if(y+Hh+10>PH(doc)-14){doc.addPage();y=pdfHead(doc,title,[['OM',d.om||''],['Tag',d.tag||'']])}const x=12+c*(W+4);
  doc.setDrawColor(...RULE);doc.setLineWidth(.25);doc.rect(x,y,W,Hh+9);fitImg(doc,f.src,x+1,y+1,W-2,Hh-1);doc.setFillColor(...AC);doc.rect(x,y+Hh,9,9,'F');doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(8);doc.text(String(i+1),x+4.5,y+Hh+4.5,{align:'center',baseline:'middle'});
  doc.setTextColor(...INK);doc.setFont('helvetica','normal');doc.setFontSize(7.4);doc.text(doc.splitTextToSize(f.cap||'Foto '+(i+1),W-13).slice(0,2),x+11,y+Hh+3.6);i++}
 return y+Hh+14}
const tagId=t=>{const x=eq(t);return String(t||'')+(x?.idEq?'  (ID '+x.idEq+')':'')};
const supName=d=>P(d.supFirmo||d.sup)?.nombre||'';
const fstamp=d=>d.aprobado?String(d.aprobado).split(',')[0]:'';
const newDoc_=(o='p')=>UNO?(UNO.setPage(UNO.getNumberOfPages()),UNO.addPage('a4',o),UNO.hojasPropias=0,UNO):new jspdf.jsPDF({orientation:o,unit:'mm',format:'a4'});
function dayPdf(f){if(!window.jspdf)return toast('No se cargó el generador de PDF');const av=live('avances').filter(a=>a.fecha===f);
 const sinAv=live('ordenes').filter(o=>o.estado!=='Cerrada'&&o.estado!=='Terminada'&&(o.fecha===f||o.estado==='En ejecución')&&!av.some(a=>a.om===o.om));
 if(!av.length&&!sinAv.length)return toast('No hay avances ni trabajos para esa fecha');
 const doc=newDoc_('l');const hh=a=>a.personal.reduce((t,p)=>t+(num(p.horas)||0),0);const tec=new Set(av.flatMap(a=>a.personal.map(p=>p.ficha||p.nombre))).size;const HH=av.reduce((t,a)=>t+hh(a),0);
 let y=pdfHead(doc,'REPORTE DIARIO DE AVANCE DE TRABAJOS',[['Fecha',fdate(f)],['Centro',S.config.centro],['Trabajos',av.length+sinAv.length]]);
 // tarjetas de indicadores
 const K=[['Órdenes con avance',av.length],['Técnicos en campo',tec],['Horas-hombre',HH],['Sin avance registrado',sinAv.length],['Terminadas hoy',av.filter(a=>a.estadoOM==='Terminada').length]];const kw=(PW(doc)-24-4*(K.length-1))/K.length;
 K.forEach(([l,v],i)=>{const x=12+i*(kw+4);doc.setFillColor(...TINT);doc.roundedRect(x,y,kw,15,1.5,1.5,'F');doc.setFillColor(...AC);doc.rect(x,y,1.4,15,'F');doc.setFont('helvetica','bold');doc.setFontSize(15);doc.setTextColor(...AC);doc.text(String(v),x+5,y+8.5);doc.setFontSize(6.8);doc.setTextColor(...MUTE);doc.text(l.toUpperCase(),x+5,y+12.8)});y+=19;
 const body=[...av.map((a,i)=>[i+1,a.om,a.tag,a.desc||'',a.personal.map(p=>p.nombre).join('\n'),hh(a)||'',{content:'',pct:+a.pct||0},a.estadoOM||'']),...sinAv.map((o,i)=>[av.length+i+1,o.om,o.tag,o.desc||'',(o.tecnicos||[]).map(t=>P(t)?.nombre||t).join('\n'),'',{content:'',pct:+o.avance||0},(o.estado||'')+' · sin avance'])];
 doc.autoTable({...tsH(),startY:y,head:[['N°','OM','Tag','Descripción','Técnicos','HH','Avance','Estado']],body,alternateRowStyles:{fillColor:[248,250,252]},columnStyles:{0:{cellWidth:9,halign:'center'},1:{cellWidth:22,halign:'center'},2:{cellWidth:30},4:{cellWidth:62},5:{cellWidth:12,halign:'center'},6:{cellWidth:30},7:{cellWidth:34}},
  didDrawCell:c=>{if(c.section==='body'&&c.cell.raw?.pct!=null){const p=Math.max(0,Math.min(100,c.cell.raw.pct)),x=c.cell.x+2,w=c.cell.width-13,yy=c.cell.y+c.cell.height/2-1.3;doc.setFillColor(...TINT);doc.rect(x,yy,w,2.6,'F');doc.setFillColor(...AC);doc.rect(x,yy,w*p/100,2.6,'F');doc.setFontSize(7.4);doc.setTextColor(...INK);doc.text(p+'%',x+w+1.5,yy+2.1)}}});
 y=lastY(doc)+2;
 av.forEach(a=>{doc.autoTable({...tsH(),startY:y+3,head:[[{content:`OM ${a.om}  ·  ${a.tag}  ·  ${a.desc||''}`,colSpan:2,styles:{halign:'left'}}]],body:[[L('Actividades realizadas'),{content:a.actividades||'—'}],[L('Pendientes / observaciones'),{content:a.pendientes||'—'}]],columnStyles:{0:{cellWidth:46}},rowPageBreak:'avoid'});y=lastY(doc)});
 const sp=me(),okAll=av.length&&av.every(a=>a.estado==='aprobado'&&a.firmaSup),la=okAll?[...av].sort((a,b)=>String(b.aprobado).localeCompare(String(a.aprobado)))[0]:null;signRow(doc,y+4,[{t:'Elaborado por',n:isGestor(sp)?sp.nombre:'',r:sp?.puesto||''},{t:'Revisado / V°B°',img:la?.firmaSup||null,n:la?(la.supN||supName(la)):'',r:S.config.area,f:la?fstamp(la):''}]);
 const fotos=av.flatMap(a=>(a.fotos||[]).filter(x=>x.src).map(x=>({src:x.src,cap:`OM ${a.om} · ${a.tag}${x.cap?' · '+x.cap:''}`})));
 if(fotos.length){let i=0,yy=0;const W=(PW(doc)-24-8)/3,H=60;fotos.forEach(ft=>{const c=i%3;if(i%6===0){doc.addPage('a4','l');yy=pdfHead(doc,'REGISTRO FOTOGRÁFICO DEL DÍA',[['Fecha',fdate(f)]])}else if(c===0)yy+=H+13;const x=12+c*(W+4);doc.setDrawColor(...RULE);doc.rect(x,yy,W,H+9);fitImg(doc,ft.src,x+1,yy+1,W-2,H-1);doc.setFontSize(7.2);doc.setFont('helvetica','normal');doc.setTextColor(...INK);doc.text(doc.splitTextToSize(ft.cap,W-4).slice(0,2),x+2,yy+H+3.6);i++})}
 addFooters(doc,{estado:'aprobado'},'dia','Reporte diario '+fdate(f));offerFile(`REPORTE_DIARIO_${fdate(f)}.pdf`,doc.output('blob'),'Reporte diario listo')}

const vals=o=>o==null||o===''?[]:typeof o==='object'?Object.values(o).flatMap(vals):[o];
const PDF={
 avances(d){const doc=newDoc_();const x=eq(d.tag);let y=pdfHead(doc,'REPORTE DIARIO DE AVANCE',[['OM',d.om],['Fecha',fdate(d.fecha)],['Permiso de trabajo',d.permiso||'—']],d.estado);
  y=kv(doc,y,[[L('Centro'),V(S.config.centro),L('Tag'),V(tagId(d.tag)),L('Avance'),V((d.pct||0)+' %')],[L('Descripción'),{...V(d.desc),colSpan:5}],[L('Unidad'),{...V(d.unidad||x?.unidad||''),colSpan:3},L('Estado'),V(d.estadoOM)]],{0:{cellWidth:22},2:{cellWidth:18},4:{cellWidth:18}});
  y=persPdf(doc,d,y);y=secPdf(doc,y,'ACTIVIDADES REALIZADAS',d.actividades,36);y=secPdf(doc,y,'PENDIENTES / OBSERVACIONES',d.pendientes,14);
  signRow(doc,y+4,[{t:'Reportado por',img:d.personal[0]?.firma,n:d.personal[0]?.nombre,r:P(d.personal[0]?.ficha)?.puesto||'Técnico'},{t:'V°B° supervisor',img:d.estado==='aprobado'?d.firmaSup:null,n:d.estado==='aprobado'?(d.supN||supName(d)):'',r:S.config.area,f:d.estado==='aprobado'?fstamp(d):''}]);
  if(d.fotos.some(f=>f.src))photosPdf(doc,d);return doc},
 reportes(d){const doc=newDoc_();let y=pdfHead(doc,'REPORTE DE MANTENIMIENTO · ORDEN CORRECTIVA',[['OM',d.om],['Permiso de trabajo',d.permiso||'—']],d.estado);
  y=hdrTable(doc,y,d);y=persPdf(doc,d,y,1);
  y=secPdf(doc,y,'ANTECEDENTES · SITUACIÓN ENCONTRADA',d.antecedentes,14);y=secPdf(doc,y,'ACTIVIDADES CORRECTIVAS EJECUTADAS',d.actividades,36);y=secPdf(doc,y,'RESULTADOS Y CONCLUSIONES',d.resultados,12);y=secPdf(doc,y,'RECOMENDACIONES',d.recomendaciones,12);
  const ap=P(d.supFirmo||d.sup),fi=ap?.ficha||d.supF;
  signRow(doc,y+4,[{t:'Aprobado por',img:d.firmaSup,n:ap?.nombre||d.supN||'',r:[fi&&'Ficha '+fi,S.config.area].filter(Boolean).join(' · '),f:fstamp(d)}],'Elaborado y ejecutado por:\npersonal técnico listado al inicio de este reporte.');
  if(d.fotos.some(f=>f.src))photosPdf(doc,d);return doc},
 alin(d){const doc=newDoc_();let y=pdfHead(doc,'REPORTE DE ALINEAMIENTO Y METROLOGÍA DE EJES',[['OM',d.om],['Tag',d.tag],['Permiso de trabajo',d.permiso||'—']],d.estado);y=hdrTable(doc,y,d);y=persPdf(doc,d,y);
  const tol=num(d.tol)??0.05;const a=(p,n,chk)=>Array.from({length:n},(_,i)=>{const v=getP(d,p+'.'+i)??'';const nv=num(v);return{content:String(v),styles:{halign:'center',fontStyle:'bold',textColor:chk&&nv!=null&&Math.abs(nv)>tol?[200,30,30]:INK}}});
  const sub=c=>{if(c.section==='head'&&c.row.index>0){c.cell.styles.fillColor=TINT;c.cell.styles.textColor=MUTE}};
  const ap=P(d.supFirmo),fi=ap?.ficha||d.supF,firma=(y,nota)=>signRow(doc,y,[{t:'Aprobado por',img:d.firmas.apr,n:d.firmas.aprN||ap?.nombre||P(d.sup)?.nombre||'',r:[(fi||P(d.sup)?.ficha)&&'Ficha '+(fi||P(d.sup).ficha),S.config.area].filter(Boolean).join(' · '),f:fstamp(d)}],nota);
  if(d.laser){y=secPdf(doc,y,'ALINEAMIENTO CON EQUIPO LÁSER','El alineamiento del presente equipo se realizó con un equipo de alineamiento láser. Se adjunta a este informe el reporte de alineamiento.',14);
   if((d.obs||'').trim())y=secPdf(doc,y,'OBSERVACIONES Y RECOMENDACIONES',d.obs,12);firma(y+6,'Elaborado y ejecutado por:\npersonal técnico listado en este reporte.');
   doc.hojasPropias=doc.getNumberOfPages();for(const f of d.fotos||[]){if(!f.src)continue;const p=doc.getImageProperties(f.src);doc.addPage('a4',p.width>p.height?'l':'p');fitImg(doc,f.src,0,0,PW(doc),PH(doc))}return doc}
  const W2=91;
  doc.autoTable({...tsH(),startY:y+3,head:[[{content:'LECTURA DE DESVIACIONES EJE – ACOPLAMIENTO (mm)',colSpan:9,styles:{halign:'left'}}],[{content:'Runout',rowSpan:2},{content:'Equipo motriz',colSpan:4},{content:'Equipo conducido',colSpan:4}],['0°','90°','180°','270°','0°','90°','180°','270°']],didParseCell:sub,body:[['Excentricidad del eje',...a('runout.m.ee',4,1),...a('runout.b.ee',4,1)],['Excentricidad del cubo',...a('runout.m.ec',4,1),...a('runout.b.ec',4,1)],['Perpendicularidad del cubo',...a('runout.m.pc',4,1),...a('runout.b.pc',4,1)]],columnStyles:{0:{cellWidth:44}}});
  y=lastY(doc);
  doc.autoTable({...tsH(),startY:y+3,tableWidth:W2,head:[['Juegos / salientes','Motriz','Conducido']],body:[['Radial',...a('juegos.r',2)],['Axial',...a('juegos.a',2)],['Saliente cubo / eje',...a('sal',2)],['Distancia entre cubos',{...V(d.dCubos,{halign:'center'}),colSpan:2}],['Equipo fijo',{...V(d.fijo,{halign:'center'}),colSpan:2}]]});const y1=lastY(doc);
  doc.autoTable({...tsH(),startY:y+3,margin:{left:12+W2+4,right:12},head:[[{content:'Esfuerzo de línea en eje de bomba',colSpan:3}],['','Succión','Descarga']],didParseCell:sub,body:[['Vertical (mm)',...[d.esf.vs,d.esf.vd].map(v=>({content:String(v??''),styles:{halign:'center',fontStyle:'bold',textColor:num(v)!=null&&Math.abs(num(v))>0.05?[200,30,30]:INK}}))],['Horizontal (mm)',...[d.esf.hs,d.esf.hd].map(v=>({content:String(v??''),styles:{halign:'center',fontStyle:'bold',textColor:num(v)!=null&&Math.abs(num(v))>0.05?[200,30,30]:INK}}))],[{content:'Máx. desviación en cualquier dirección: 0.05 mm (0.002")',colSpan:3,styles:{fontSize:6.8,textColor:MUTE}}]]});y=Math.max(y1,lastY(doc));
  const g=k=>{const v=(d.bridas[k]||[]).map(num).filter(x=>x!=null);return v.length?[Math.max(...v).toFixed(2),(Math.max(...v)-Math.min(...v)).toFixed(2)]:['','']};const[gsM,gsD]=g('gs'),[gdM,gdD]=g('gd');
  doc.autoTable({...tsH(),startY:y+3,head:[[{content:'ALINEAMIENTO DE BRIDAS DE SUCCIÓN Y DESCARGA (mm)',colSpan:11,styles:{halign:'left'}}]],body:[[L('Diám. succión (in)'),{...V(d.bridas.dS),colSpan:4},{...L('Clase succión'),colSpan:2},{...V(d.bridas.cS),colSpan:4}],[L('Diám. descarga (in)'),{...V(d.bridas.dD),colSpan:4},{...L('Clase descarga'),colSpan:2},{...V(d.bridas.cD),colSpan:4}],[L('Punto'),...[1,2,3,4,5,6,7,8].map(i=>({...L(String(i)),styles:{...L('').styles,halign:'center'}})),L('Máx gap'),L('Máx Δ gap'.replace('Δ','delta'))],['Gap succión',...a('bridas.gs',8),V(gsM,{halign:'center'}),V(gsD,{halign:'center'})],['Gap descarga',...a('bridas.gd',8),V(gdM,{halign:'center'}),V(gdD,{halign:'center'})],[{content:'¿Los pernos de la brida de succión pasan libremente?',colSpan:9},{...V(d.bridas.ps,{halign:'center'}),colSpan:2}],[{content:'¿Los pernos de la brida de descarga pasan libremente?',colSpan:9},{...V(d.bridas.pd,{halign:'center'}),colSpan:2}]],columnStyles:{0:{cellWidth:34},...Object.fromEntries([1,2,3,4,5,6,7,8].map(i=>[i,{cellWidth:12}])),9:{cellWidth:28},10:{cellWidth:28}}});y=lastY(doc);
  doc.autoTable({...tsH(),startY:y+3,tableWidth:W2,head:[['Alineamiento de ejes','Inicial (mm)','Final (mm)']],body:[['Radial horizontal',...a('al.rh',1),...a('al.rh',2,1).slice(1)],['Angular horizontal',...a('al.ah',1),...a('al.ah',2,1).slice(1)],['Radial vertical',...a('al.rv',1),...a('al.rv',2,1).slice(1)],['Angular vertical',...a('al.av',1),...a('al.av',2,1).slice(1)],[{content:'Tolerancia aplicada: '+tol+' mm · en rojo: fuera de tolerancia',colSpan:3,styles:{fontSize:6.8,textColor:MUTE}}]]});const y2=lastY(doc);
  doc.autoTable({...tsH(),startY:y+3,margin:{left:12+W2+4,right:12},head:[[{content:'Medición de pata coja (mm)',colSpan:5}],['N° pata','1','2','3','4']],didParseCell:sub,body:[['Sin lainas',...a('pata.sin',4)],['Con lainas',...a('pata.con',4)],['Lainas instaladas',...a('pata.lai',4)]]});y=Math.max(y2,lastY(doc));
  doc.setFontSize(6.8);doc.setFont('helvetica','normal');doc.setTextColor(...MUTE);doc.text('Nota: solo se requieren 4 lecturas, igualmente espaciadas, en bridas de 3" o menores.',12,y+4);doc.setTextColor(...INK);y+=2;
  y=secPdf(doc,y+3,'OBSERVACIONES Y RECOMENDACIONES',d.obs,18);
  firma(y+4,'Elaborado y ejecutado por:\npersonal técnico listado al inicio de este reporte.');return doc},
 pedidos(d){const doc=newDoc_();let y=pdfHead(doc,'PEDIDO DE MATERIALES',[['OM',d.om||'—'],['Fecha',fdate(d.fecha)],['Almacén',d.almacen||'']],d.estado);const s=P(d.solicitante),ap=P(d.supId||d.supFirmo),x=eq(d.tag);
  y=kv(doc,y,[[L('Título'),{...V(d.titulo||d.desc||''),colSpan:3}],[L('Orden (OM)'),V(d.om),L('Fecha'),V(fdate(d.fecha))],[L('Tag del equipo'),V(tagId(d.tag)),L('Unidad / ubicación'),V(x?.unidad||d.ubicacion||'')],[L('Centro'),V(S.config.centro),L('Equipo'),V(x?.denom||'')]],{0:{cellWidth:28},2:{cellWidth:30}});
  const rows=d.items.map((it,i)=>[i+1,it.codigo||'',it.desc||'',it.um||'',it.cant||'',it.obs||'']);while(rows.length<Math.max(8,d.items.length))rows.push([rows.length+1,'','','','','']);
  doc.autoTable({...tsH(),startY:y+4,head:[['Ítem','Código SAP','Descripción del material','Unidad','Cantidad','Observación']],body:rows,alternateRowStyles:{fillColor:[248,250,252]},bodyStyles:{minCellHeight:6.5},columnStyles:{0:{cellWidth:11,halign:'center',textColor:MUTE},1:{cellWidth:28,halign:'center',fontStyle:'bold'},3:{cellWidth:15,halign:'center'},4:{cellWidth:17,halign:'center',fontStyle:'bold'},5:{cellWidth:40}}});
  y=lastY(doc);doc.setFontSize(7.2);doc.setTextColor(...MUTE);doc.text(`${d.items.length} ítem(s)`,PW(doc)-12,y+4,{align:'right'});doc.setTextColor(...INK);
  if(d.obs)y=secPdf(doc,y+3,'OBSERVACIONES',d.obs,10);
  signRow(doc,y+7,[{t:'Solicitado por',img:d.firma,n:s?.nombre||'',r:s?.puesto||''},{t:'Aprobado por',img:d.firmaSup,n:ap?.nombre||'',r:ap?.puesto||S.config.area,f:fstamp(d)}]);return doc},
 tarjetas(d){const doc=newDoc_();pdfTheme();const W=PW(doc),x0=22,w=W-44;let y=14;
  doc.setDrawColor(...AC);doc.setLineWidth(1.4);doc.roundedRect(x0,y,w,196,5,5);doc.setFillColor(...AC);doc.roundedRect(x0,y,w,30,5,5,'F');doc.rect(x0,y+20,w,10,'F');
  doc.setFillColor(255,255,255);doc.circle(W/2,y+7,3.2,'F');doc.setDrawColor(255);doc.setLineWidth(.6);doc.circle(W/2,y+7,3.2);
  if(S.config.logo){doc.setFillColor(255,255,255);doc.roundedRect(x0+5,y+5,40,20,2,2,'F');fitImg(doc,S.config.logo,x0+7,y+6.5,36,17)}
  doc.setTextColor(255);doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text('TARJETA DE CONTROL',x0+w-6,y+14,{align:'right'});doc.setFontSize(9.5);doc.setFont('helvetica','normal');doc.text('Ingreso de equipo a taller',x0+w-6,y+21,{align:'right'});
  y+=36;doc.setTextColor(...MUTE);doc.setFontSize(7);doc.setFont('helvetica','bold');doc.text('EQUIPO',x0+8,y);doc.setTextColor(...INK);doc.setFontSize(24);doc.text(d.tag||'—',x0+8,y+10);{const ie=eq(d.tag)?.idEq;if(ie){doc.setFontSize(9);doc.setFont('helvetica','bold');doc.setTextColor(...AC);doc.text('ID '+ie,x0+w-8,y+10,{align:'right'});doc.setFontSize(24);doc.setTextColor(...INK)}}doc.setFontSize(8.5);doc.setFont('helvetica','normal');doc.setTextColor(...MUTE);doc.text(doc.splitTextToSize(eq(d.tag)?.denom||'',w-16)[0]||'',x0+8,y+15.5);
  y+=21;const box=(l,v,x,yy,bw,bh=13)=>{doc.setFillColor(...TINT);doc.roundedRect(x,yy,bw,bh,1.5,1.5,'F');doc.setFont('helvetica','bold');doc.setFontSize(6.6);doc.setTextColor(...MUTE);doc.text(l.toUpperCase(),x+3,yy+4.4);doc.setFontSize(10);doc.setTextColor(...INK);doc.text(doc.splitTextToSize(String(v||'—'),bw-6).slice(0,Math.max(1,Math.floor((bh-6)/4.4))),x+3,yy+9.6)};
  const cw=(w-16-8)/3;box('Orden (OM)',d.om,x0+8,y,cw);box('Fecha',fdate(d.fecha).replace(/\./g,'/'),x0+8+cw+4,y,cw);box('Planta',d.planta,x0+8+2*(cw+4),y,cw);y+=16;
  box('Dependencia solicitante',d.dep,x0+8,y,cw);box('N° L°',d.nl,x0+8+cw+4,y,cw);box('Rec. ingeniería',d.recIng,x0+8+2*(cw+4),y,cw);y+=16;
  box('Sistema',d.sistema,x0+8,y,(w-20)/2);box('Producto',d.producto,x0+8+(w-20)/2+4,y,(w-20)/2);y+=16;
  box('Síntoma de la avería',d.sintoma,x0+8,y,w-16,26);y+=29;box('Trabajo por efectuar',d.trabajo,x0+8,y,w-16,26);y+=31;
  const s=P(d.supId);doc.setDrawColor(...RULE);doc.setLineWidth(.25);doc.line(x0+8,y,x0+w-8,y);y+=5;doc.setFont('helvetica','bold');doc.setFontSize(6.8);doc.setTextColor(...MUTE);doc.text('SUPERVISOR DE ZONA',x0+8,y);doc.setFontSize(10.5);doc.setTextColor(...INK);doc.text(s?.nombre||'',x0+8,y+6);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(...MUTE);doc.text(s?.puesto||S.config.area||'',x0+8,y+11);
  fitImg(doc,s?.firma,x0+w-70,y-3,60,20);doc.setDrawColor(...MUTE);doc.line(x0+w-72,y+17,x0+w-10,y+17);doc.setFontSize(6.8);doc.text('FIRMA Y SELLO',x0+w-41,y+20.5,{align:'center'});
  doc.setFontSize(6.8);doc.setTextColor(...MUTE);doc.text(`${S.config.empresa||''} · ${S.config.centro||''}`,W/2,14+196+6,{align:'center'});doc.setTextColor(...INK);return doc},
 sobre(d){const doc=newDoc_('l');let y=pdfHead(doc,'AUTORIZACIÓN PARA TRABAJO EN SOBRETIEMPO',[['Fecha',fdate(d.fecha)],['OM',d.om||'—']]);
  y=kv(doc,y,[[L('Gerencia / departamento'),V(S.config.gerencia)]],{0:{cellWidth:44}});doc.setFontSize(8.4);doc.setFont('helvetica','normal');doc.text('Por medio de la presente se autoriza al personal que a continuación se indica:',12,y+5);
  const tot=d.filas.reduce((t,r)=>{const h=hrs(r.hi,r.hf);if(!h)return t;const[a,b]=h.split(':').map(Number);return t+a*60+b},0);
  doc.autoTable({...tsH(),startY:y+8,head:[['Ficha','Apellidos y nombres','Gerencia','Fecha','Inicio','Término','Horas','Motivo']],body:[...d.filas.map(r=>[r.ficha,r.nombre,S.config.gerCorta,r.fecha?r.fecha.split('-').reverse().join('/'):'',r.hi,r.hf,{content:hrs(r.hi,r.hf),styles:{fontStyle:'bold'}},r.motivo]),[{content:'TOTAL HORAS',colSpan:6,styles:{halign:'right',fontStyle:'bold',fillColor:TINT}},{content:pad2(Math.floor(tot/60))+':'+pad2(tot%60),styles:{fontStyle:'bold',halign:'center',fillColor:TINT}},{content:'',styles:{fillColor:TINT}}]],alternateRowStyles:{fillColor:[248,250,252]},columnStyles:{0:{cellWidth:16,halign:'center'},1:{cellWidth:56},2:{cellWidth:22,halign:'center'},3:{cellWidth:20,halign:'center'},4:{cellWidth:16,halign:'center'},5:{cellWidth:16,halign:'center'},6:{cellWidth:16,halign:'center'}}});
  signRow(doc,lastY(doc)+6,[{t:'Solicitado por',n:P(d.sup)?.nombre||me()?.nombre||'',r:S.config.area},{t:'Aprobado por',n:d.aprobador||'',r:'Firma y sello'}]);return doc}};

/* ===== Nube (Supabase): sesión, empresa y sincronización ===== */
const CFG=window.APP_CFG||{};
let SB=null;
const TB={ordenes:'ordenes',personal:'personal',activos:'activos',materiales:'materiales'};DOCS.forEach(c=>TB[c]='docs');
const PULL=['personal','activos','materiales','ordenes','docs'];
const stripLocal=r=>{const o={...r};delete o._d;delete o._del;return o};
const canon=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(q=>[q,x[q]])):x);
const clon=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
const igual=(a,b)=>canon(a)===canon(b);
let H={};const hsh=t=>{let h=0;for(let i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))|0;return h};
const rh=(col,r)=>hsh(canon(toRow(col,r)));
const sinSubir=(col,r)=>DOCS.includes(col)&&!r._del&&(r.fotos||[]).some(f=>f.src&&!f.path);
const isDirty=(col,r)=>!!r._d||sinSubir(col,r)||H[col+':'+r.id]!==rh(col,r);
const canW=col=>DOCS.includes(col)||col==='materiales'||isGestor(me());
const NODEL=['activos','materiales'];
function toRow(col,r){const del=!!r._del;
 if(col==='ordenes')return{id:r.id,om:r.om||'',tag:r.tag||'',tecnicos:(r.tecnicos||[]).map(t=>P(t)?.ficha||t).filter(Boolean),estado:r.estado||'Programada',data:stripLocal(r),eliminado:del};
 if(DOCS.includes(col)){const d=stripLocal(r);delete d._ts;if(d.fotos)d.fotos=d.fotos.filter(f=>f.path).map(f=>({path:f.path,cap:f.cap||''}));return{id:r.id,tipo:col,om:r.om||null,estado:r.estado||'borrador',data:d,eliminado:del}}
 if(col==='personal')return{id:r.id,ficha:r.ficha||null,nombre:r.nombre,puesto:r.puesto||null,area:r.area||null,especialidad:r.especialidad||null,rol:r.rol||'TEC',firma:r.firma||null,activo:!del};
 if(col==='activos')return{id:r.id,nivel:r.nivel,id_equipo:r.idEq||null,codigo:r.codigo,nombre:r.nombre||null,padre_id:r.padre_id||null,clase:r.clase||null,tipo:r.tipo||null,fabricante:r.fabricante||null,modelo:r.modelo||null,criticidad:r.criticidad||null,producto:r.producto||null,data:{sistema:r.sistema||''}};
 if(col==='materiales')return{id:r.id,codigo:r.codigo||null,descripcion:r.desc||'',um:r.um||null,categoria:r.cat||null}}
function fromRow(t,x,old){
 if(t==='ordenes')return{...x.data,id:x.id,om:x.om,tag:x.tag,tecnicos:x.tecnicos,estado:x.estado,_del:x.eliminado?1:0};
 if(t==='docs'){const d={...x.data,id:x.id,estado:x.estado,_del:x.eliminado?1:0};if(d.fotos)d.fotos=d.fotos.map(f=>({...f,src:old?.fotos?.find(o=>o.path&&o.path===f.path)?.src||null}));return d}
 if(t==='personal')return{id:x.id,ficha:x.ficha||'',nombre:x.nombre,puesto:x.puesto||'',area:x.area||'',especialidad:x.especialidad||'',rol:x.rol,firma:x.firma,_del:x.activo?0:1};
 if(t==='activos')return{id:x.id,nivel:x.nivel,idEq:x.id_equipo||'',codigo:x.codigo,nombre:x.nombre||'',padre_id:x.padre_id,clase:x.clase||'',tipo:x.tipo||'',fabricante:x.fabricante||'',modelo:x.modelo||'',criticidad:x.criticidad||'',producto:x.producto||'',sistema:x.data?.sistema||'',_ts:x.updated_at};
 if(t==='materiales')return{id:x.id,codigo:x.codigo||'',desc:x.descripcion,um:x.um||'',cat:x.categoria||''}}
/* --- Unión de ediciones (documentos) ---
   BASE guarda la última versión común con la nube. Si la nube cambió y aquí también, se une campo por campo.
   Los objetos se actualizan en su sitio para que el editor abierto nunca quede apuntando a una copia vieja. */
let BASE={};
const pk=(col,r)=>clon({...toRow(col,r).data,_del:r._del?1:0});
const RANGO={borrador:0,enviado:1,aprobado:2};
const esO=v=>v&&typeof v==='object'&&!Array.isArray(v);
const vacio=v=>v==null||v===''||(typeof v==='object'&&!vals(v).length);
function m3(b,l,s,k,nl){if(igual(l,s))return l;if(b!==undefined){if(igual(b,l))return s;if(igual(b,s))return l}
 if(k==='estado')return (RANGO[l]??0)>=(RANGO[s]??0)?l:s;if(k==='_del')return l||s?1:0;if(k==='actualizado')return Math.max(+l||0,+s||0);
 if(b===undefined){if(vacio(l))return s;if(vacio(s))return l}
 if(esO(l)&&esO(s)){const o={};for(const q of new Set([...Object.keys(s),...Object.keys(l)])){const v=m3(b===undefined?undefined:(b?.[q]??null),l[q]??null,s[q]??null,q,nl);if(v!==null||q in l||q in s)o[q]=v}return o}
 if(Array.isArray(l)&&Array.isArray(s)){const B=Array.isArray(b)?b:[];
  const key=k==='fotos'?x=>x.path:k==='personal'||k==='filas'?idp:null,u=a=>new Set(a.map(key)).size===a.length;
  if(k!=='fotos'&&l.length===s.length&&(b===undefined||B.length===l.length))return l.map((x,i)=>m3(b===undefined?undefined:(B[i]??null),x??null,s[i]??null,'',nl));
  if(key&&[l,s,B].every(a=>a.every(esO)&&u(a))){const f=(a,x)=>a.find(y=>key(y)===key(x)),o=[];
   for(const x of s){const y=f(l,x),z=f(B,x);if(y)o.push(m3(z,y,x,'',nl));else if(!z)o.push(x)}
   for(const x of l)if(!f(s,x)&&!f(B,x))o.push(x);return o}}
 return nl?l:s}
function into(t,s,k){if(Array.isArray(s)){
  if(k==='fotos'){const old=[...t];t.length=0;for(const f of s){const o=old.find(x=>x.path===f.path);if(o){o.cap=f.cap;t.push(o)}else t.push({...f,src:null})}for(const o of old)if(!o.path&&o.src)t.push(o);return t}
  s.forEach((v,i)=>t[i]=pon(t[i],v));t.length=s.length;return t}
 for(const q of Object.keys(t))if(!(q in s)&&q[0]!=='_'&&!(q==='fotos'&&t.fotos?.some(f=>!f.path)))delete t[q];
 for(const q in s)t[q]=pon(t[q],s[q],q);return t}
function pon(a,v,k){if(v&&typeof v==='object'){if(Array.isArray(v))return into(Array.isArray(a)?a:[],v,k);return into(esO(a)?a:{},v,k)}return v}
const TXT={actividades:'Actividades',pendientes:'Pendientes',antecedentes:'Antecedentes',resultados:'Resultados',recomendaciones:'Recomendaciones',obs:'Observaciones',sintoma:'Síntoma',trabajo:'Trabajo',titulo:'Título',desc:'Descripción'};
function copia(key,b,quedo,...otros){const it=[];for(const o of otros)for(const k in TXT){const v=o?.[k];if(typeof v==='string'&&v.trim()&&v!==b?.[k]&&!String(quedo[k]||'').includes(v.trim()))it.push({c:TXT[k],v})}
 if(it.length){COP=[{k:key,f:nowStamp(),it},...COP].slice(0,40);DB.set('copias',COP)}}
/* Aplica una versión de la nube. Devuelve true si algo cambió en este teléfono. */
function recibir(col,x){const key=col+':'+x.id,s=pk(col,fromRow('docs',x,null)),b=BASE[key];let r=S[col].find(q=>q.id===x.id);
 if(x.data?.arch){if(!r)return false;if(!r._del&&isDirty(col,r))rescata(col,r);S[col].splice(S[col].indexOf(r),1);delete H[key];delete BASE[key];if(EDIT?.id===r.id){EDIT=null;vList(col)}return true} // su OM fue archivada
 if(!r){r={id:x.id};into(r,s);r._ts=x.updated_at;S[col].push(r);BASE[key]=s;H[key]=rh(col,r);return true}
 const l=pk(col,r),sucio=isDirty(col,r);let m=s;if(sucio&&!igual(l,s)){m=s.estado==='aprobado'&&!isSup(me())?s:m3(b,l,s,'',(+l.actualizado||0)>=(+s.actualizado||0));copia(key,b,m,l,s)}
 const cambia=!igual(l,m);if(cambia)into(r,m);r._ts=x.updated_at;BASE[key]=s;
 if(igual(m,s)){r._d=0;H[key]=rh(col,r)}else r._d=1;
 if(cambia&&EDIT?.id===r.id)redraw(col,r);return cambia}
/* Paso único a la nueva huella: conserva qué estaba ya sincronizado, para no volver a subir versiones viejas */
async function migraHash(){const hv=await DB.get('hashv');if(hv!==3){if(S.config.sync)delete S.config.sync.docs;DB.set('config',S.config);DB.set('hashv',3)}if(hv>=2)return; // v10: vuelve a bajar todos los documentos una vez
 const viejo=(col,r)=>{const t=toRow(col,r);if(DOCS.includes(col)&&r.fotos)t.data.fotos=r.fotos.map(f=>({path:f.path||null,cap:f.cap||''}));return hsh(JSON.stringify(t))};
 for(const col of ['personal','activos','materiales','ordenes',...DOCS])for(const r of S[col]){const k=col+':'+r.id;if(!r._d&&H[k]===viejo(col,r)){H[k]=rh(col,r);if(DOCS.includes(col))BASE[k]=pk(col,r)}else delete H[k]}
 DB.set('hash',H);DB.set('base',BASE)}
/* No redibujar la pantalla si la persona está escribiendo o con una ventana abierta */
const ocupado=()=>!!EDIT||!!$('.modal')||$$('#app input,#app textarea').some(i=>i===document.activeElement||(!['checkbox','file','radio'].includes(i.type)&&i.value!==i.defaultValue));
const dataURLtoBlob=u=>fetch(u).then(r=>r.blob());
const blobToData=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
function setSync(t){const e=$('#sync');if(e)e.textContent=t}
/* Si la señal se cae a mitad de un envío, se corta y se reintenta; antes podía quedar esperando sin fin */
function conLimite(u,o={}){const c=new AbortController(),t=setTimeout(()=>c.abort(),/\/storage\//.test(String(u?.url||u))?90000:40000);o.signal?.addEventListener('abort',()=>c.abort());return fetch(u,{...o,signal:c.signal}).finally(()=>clearTimeout(t))}
const Cloud={busy:false,timer:null,
 on(){return !!SB&&!!PROFILE?.activo&&!!PROFILE?.empresa_id},
 soon(ms=2500){if(!this.on())return;if(this.busy){this.pend=1;return}clearTimeout(this.timer);this.timer=setTimeout(()=>this.sync(),ms)},
 async loadProfile(){const{data:{user}}=await SB.auth.getUser();if(!user){PROFILE=null;return null}
  const{data,error}=await SB.from('profiles').select('*').eq('id',user.id).maybeSingle();if(error)throw error;PROFILE=data?{...data,email:user.email}:null;
  if(PROFILE){localStorage.setItem('mantto_prof',JSON.stringify(PROFILE))}return PROFILE},
 async users(){const{data,error}=await SB.from('profiles').select('*').eq('empresa_id',PROFILE.empresa_id);if(error)throw error;return data},
 async updUser(id,patch){const{error}=await SB.from('profiles').update(patch).eq('id',id);if(error)throw error},
 async pushEmpresa(){const c=S.config;if(!c._d||PROFILE.rol!=='ADMIN')return;const conf=Object.fromEntries(TEXTOS.map(t=>[t[0],c[t[0]]]));
  const{error}=await SB.from('empresas').update({nombre:c.empresa||'Empresa',ruc:c.ruc||null,logo:c.logo||null,config:conf}).eq('id',PROFILE.empresa_id);if(!error){c._d=0;DB.set('config',c)}},
 async pullEmpresa(){const{data}=await SB.from('empresas').select('*').eq('id',PROFILE.empresa_id).maybeSingle();if(!data)return;const c=S.config;if(c._d&&PROFILE.rol==='ADMIN')return;
  Object.assign(c,{empresa:data.nombre,ruc:data.ruc||'',logo:data.logo,codigo:data.codigo},data.config||{});DB.set('config',c)},
 async upFotos(col,r){let er=null;for(const[i,f]of[...(r.fotos||[])].entries()){if(f.path||!f.src||!f.src.startsWith('data:'))continue;const path=`${PROFILE.empresa_id}/${r.id}_${i}_${uid()}.jpg`;
  const{error}=await SB.storage.from('fotos').upload(path,await dataURLtoBlob(f.src),{contentType:'image/jpeg',upsert:false});if(error)er=error;else f.path=path}if(er)throw er},
async pushDocs(col,dirty){let n=0;
  const sf=dirty.filter(r=>sinSubir(col,r)).slice(0,100);if(sf.length){const{data}=await SB.from('docs').select('*').in('id',sf.map(r=>r.id)).eq('eliminado',true);for(const x of data||[])if(x.data?.arch){if(recibir(col,x))this.rec++;dirty=dirty.filter(r=>r.id!==x.id)}} // no subir fotos de una OM archivada
  for(const r of dirty)if(!r._del){try{await this.upFotos(col,r)}catch(e){console.warn('foto',e);this.fail++;this.lastErr='foto: '+(e.message||e)}}
  for(let i=0;i<dirty.length;i+=50){const part=dirty.slice(i,i+50);
   const{data:srv,error:e0}=await SB.from('docs').select('*').in('id',part.map(r=>r.id));if(e0)throw e0;
   for(const r of part){const x=srv.find(q=>q.id===r.id);if(x&&recibir(col,x))this.rec++;if(x?.data?.arch)continue;const k=col+':'+r.id;
    const row=clon(toRow(col,r)),h=hsh(canon(row));if(!r._d&&H[k]===h)continue; // solo falta alguna foto o ya está igual
    const q=x?SB.from('docs').update(row).eq('id',r.id).eq('updated_at',x.updated_at):SB.from('docs').upsert([row],{onConflict:'id'});
    const{data,error}=await q.select('id,updated_at');
    if(error){console.warn(col,error);if(/row-level security|permission/i.test(error.message)){r._d=0;H[k]=h;toast('Sin permiso para guardar '+LABEL[col][0]+' en la nube. Quedó en este teléfono.')}else{this.fail++;this.lastErr=col+': '+error.message}continue}
    if(!data?.length){if(x)this.pend=1;continue} // alguien lo cambió en este instante: se une en la siguiente vuelta
    r._d=0;H[k]=h;BASE[k]={...row.data,_del:row.eliminado?1:0};r._ts=data[0].updated_at;n++}}
  DB.set(col,S[col]);DB.set('base',BASE);return n},
 dedupe(){// TAG repetido: uno pendiente (creado aquí) y otro ya en la nube con otro id. Gana el más reciente; el resto se descarta.
  const A=S.activos,clean={};for(const a of A)if(!a._del&&!isDirty('activos',a))clean[norm(a.codigo)]=a;let n=0;
  for(const d of A.filter(a=>!a._del&&isDirty('activos',a))){const t=clean[norm(d.codigo)];if(!t||t===d||t.id===d.id)continue;
   if((+d.actualizado||0)>Date.parse(t._ts||0)){const{id,_ts,...rest}=d;Object.assign(t,rest,{id:t.id,_ts:t._ts});t._d=1}
   A.forEach(r=>{if(r.padre_id===d.id)r.padre_id=t.id});d._dup=1;n++}
  if(n){S.activos=A.filter(a=>!a._dup);DB.set('activos',S.activos);buildEqIndex()}return n},
 async push(){let n=0;this.fail=0;this.dedupe();
  for(const col of ['personal','activos','materiales','ordenes',...DOCS]){if(!canW(col))continue;let dirty=S[col].filter(r=>isDirty(col,r));if(!dirty.length)continue;
   if(col==='activos')dirty.sort((a,b)=>(+a.nivel||0)-(+b.nivel||0)); // padres antes que hijos
   if(NODEL.includes(col)){const dl=dirty.filter(r=>r._del);if(dl.length){const{error}=await SB.from(col).delete().in('id',dl.map(r=>r.id));if(!error){S[col]=S[col].filter(r=>!dl.includes(r));dl.forEach(r=>delete H[col+':'+r.id])}}dirty=dirty.filter(r=>!r._del);if(!dirty.length){DB.set(col,S[col]);continue}}
   if(DOCS.includes(col)){n+=await this.pushDocs(col,dirty);continue}
   for(let i=0;i<dirty.length;i+=300){const part=dirty.slice(i,i+300);const rows=part.map(r=>clon(toRow(col,r))),hs=rows.map(x=>hsh(canon(x)));
    const{error}=await SB.from(TB[col]).upsert(rows,{onConflict:'id'});
    if(error&&col==='activos'&&error.code==='23503'){// padre aún no está en la nube: se sube sin padre y se completa en la siguiente vuelta
     const r2=await SB.from('activos').upsert(rows.map(x=>({...x,padre_id:null})),{onConflict:'id'});if(!r2.error){this.again=1;n+=part.length;continue}}
    if(error){console.warn(col,error);if(/row-level security|permission/i.test(error.message)){part.forEach((r,j)=>{r._d=0;H[col+':'+r.id]=hs[j]});toast('Sin permiso para guardar '+col+' en la nube')}else{this.fail+=part.length;this.lastErr=col+': '+error.message}continue}
    part.forEach((r,j)=>{r._d=0;H[col+':'+r.id]=hs[j]});n+=part.length}
   DB.set(col,S[col])}
  await this.pushEmpresa();DB.set('hash',H);return n},
 async pull(full){const since=S.config.sync||(S.config.sync={});let changed=0;const oms=new Set();
  for(const t of PULL){let from=full?'1970-01-01':since[t]||'1970-01-01';for(let page=0;page<20;page++){
    const{data,error}=await SB.from(t).select('*').gt('updated_at',from).order('updated_at').limit(1000);if(error)throw error;if(!data.length)break;
    for(const x of data){if(t==='docs'){if(!S[x.tipo])continue;if(recibir(x.tipo,x))changed++;if(x.tipo==='avances'&&x.om)oms.add(x.om);continue}const col=t;const arr=S[col];let i=arr.findIndex(r=>r.id===x.id),force=0;
     if(t==='ordenes'&&x.data?.ret){if(i>=0){delete H[col+':'+x.id];arr.splice(i,1);changed++}continue}
     if(i<0&&t==='activos'){const j=arr.findIndex(r=>!r._del&&norm(r.codigo)===norm(x.codigo));if(j>=0){// mismo TAG creado en otro equipo: se une con el de la nube
       const oid=arr[j].id;arr.forEach(r=>{if(r.padre_id===oid){r.padre_id=x.id}});const keep=isDirty(col,arr[j])&&(+arr[j].actualizado||0)>Date.parse(x.updated_at||0);arr[j].id=x.id;delete H[col+':'+oid];this.again=1;
       if(keep){arr[j]._d=1;changed++;continue}i=j;force=1}}const old=i>=0?arr[i]:null;if(old&&!force&&canW(col)&&isDirty(col,old)&&!(x.data?.arch&&!old.arch))continue;
     const nr=fromRow(t,x,old);if(old&&!force&&igual(toRow(col,nr),toRow(col,old))){old._d=0;if(nr._ts)old._ts=nr._ts;H[col+':'+nr.id]=rh(col,old);continue}if(i>=0)arr[i]=nr;else arr.push(nr);H[col+':'+nr.id]=rh(col,nr);changed++}
    from=data.at(-1).updated_at;since[t]=from;if(data.length<1000)break}}
  if(changed||this.rec){COLS.forEach(k=>DB.set(k,S[k]));buildEqIndex()}DB.set('hash',H);DB.set('base',BASE);DB.set('config',S.config);
  if(isGestor(me()))oms.forEach(om=>syncOM(om));
  this.fetchFotos();return changed},
 async fetchFotos(){if(this.ff)return;this.ff=1;try{for(const col of DOCS)for(const r of S[col]){if(r._del)continue;let n=0;for(const f of[...(r.fotos||[])])if(f.path&&!f.src){try{const{data}=await SB.storage.from('fotos').download(f.path);if(data){f.src=await blobToData(data);n++}}catch(_){}}if(n){DB.set(col,S[col]);if(!$('.modal'))redraw(col,r)}}}finally{this.ff=0}},
 async archListo(){const{data,error}=await SB.rpc('archivo_listo');if(error&&!/PGRST202|42883/.test(error.code||''))throw error;return data===1},
 async traeOM(om){const{data,error}=await SB.from('docs').select('*').eq('om',om).order('updated_at').limit(1000);if(error)throw error;for(const x of data)if(S[x.tipo])recibir(x.tipo,x);DOCS.forEach(c=>DB.set(c,S[c]));DB.set('hash',H);DB.set('base',BASE)},
 async fotosDe(ds){let mal=0;for(const d of ds)for(const f of d.fotos||[])if(!f.src&&f.path){try{const{data}=await SB.storage.from('fotos').download(f.path);if(data)f.src=await blobToData(data);else mal++}catch(_){mal++}}else if(!f.src)mal++;return mal},
 /* Devuelve las que no se pudieron borrar. Sin permiso, Supabase no da error: por eso se comprueba una por una */
 async borraFotos(ps){const q=[];for(let i=0;i<ps.length;i+=100){const part=ps.slice(i,i+100);let ok=[];try{const{data}=await SB.storage.from('fotos').remove(part);ok=(data||[]).map(x=>x.name)}catch(_){}
  for(const p of part){if(ok.includes(p))continue;const k=p.lastIndexOf('/');let sigue=true;try{const{data,error}=await SB.storage.from('fotos').list(p.slice(0,k),{search:p.slice(k+1)});sigue=!!error||(data||[]).some(x=>x.name===p.slice(k+1))}catch(_){}if(sigue)q.push(p)}}return q},
 sync(manual){if(this.cur){this.sig=this.sig||this.cur.then(()=>{this.sig=null;return this.sync(manual)});return this.sig}
  this.cur=this.sync1(manual).finally(()=>{this.cur=null});return this.cur},
 async sync1(manual){if(!this.on())return;if(!navigator.onLine){setSync('Sin conexión · guardado en el teléfono');return}this.busy=true;this.pend=0;this.rec=0;clearTimeout(this.timer);setSync('Sincronizando…');
  try{this.again=0;let up=await this.push();await this.pullEmpresa();const down=(await this.pull())+this.rec;if(this.again){this.again=0;up+=await this.push()}S.config.lastSync=new Date().toLocaleString('es-PE');DB.set('config',S.config);const hh=new Date().toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit'});setSync(this.fail?`⚠ ${this.fail} registros sin subir · ${hh}`:'Sincronizado '+hh);
   if(manual)toast(this.fail?`Atención: ${this.fail} registros no se pudieron subir (${this.lastErr})`:`Sincronizado: ${up} enviados, ${down} recibidos`);if(down&&!ocupado())route()}
  catch(e){console.warn(e);setSync('Error de sincronización · reintentará');if(manual)toast('No se pudo sincronizar: '+(e.message||e))}finally{this.busy=false;if(this.pend)this.soon()}},
 live(){if(this.ch)return;this.ch=SB.channel('cambios').on('postgres_changes',{event:'*',schema:'public',table:'docs'},()=>this.soon()).on('postgres_changes',{event:'*',schema:'public',table:'ordenes'},()=>this.soon()).subscribe()},
 async logout(){try{await SB.auth.signOut()}catch(_){}localStorage.removeItem('mantto_prof');PROFILE=null;
  const m=modal(`<p>Sesión cerrada. ¿Borrar también los datos guardados en este teléfono?</p><div class="row"><button data-a="n">Conservar</button><button class="p" data-a="y">Borrar datos del teléfono</button></div>`);
  m.onclick=e=>{const a=e.target.dataset.a;if(a==='y'){COLS.forEach(k=>{S[k]=DEF[k]();DB.set(k,S[k])});H={};BASE={};COP=[];RES=[];DB.set('rescate',RES);DB.set('hash',H);DB.set('base',BASE);DB.set('copias',COP)}if(a){m.remove();authScreen()}}}};

/* --- Pantallas de acceso --- */
function shell(on){$('header').style.display=on?'':'none';$('#nav').style.display=on?'':'none';document.body.style.paddingBottom=on?'':'0'}
function authScreen(mode='login',msg=''){shell(false);app().onclick=null;
 app().innerHTML=`<div style="max-width:440px;margin:6vh auto 0"><div class="hero"><div class="big" style="font-size:34px">Mantenimiento <span style="color:#fff">de campo</span></div><p class="mut">Órdenes, avances, reportes y pedidos de materiales desde el celular.</p></div>
 <div class="card"><div class="row" style="margin-bottom:10px"><button class="s${mode==='login'?' p':''}" data-m="login">Ingresar</button><button class="s${mode==='reg'?' p':''}" data-m="reg">Crear cuenta</button></div>
 <form id="af" class="grid">${mode==='reg'?'<label style="grid-column:1/-1">Apellidos y nombres<input name="nombre" required autocomplete="name"></label><label style="grid-column:1/-1">Ficha / DNI<input name="ficha" inputmode="numeric"></label>':''}
 <label style="grid-column:1/-1">Correo<input name="email" type="email" required autocomplete="email"></label><label style="grid-column:1/-1">Contraseña<input name="pass" type="password" required minlength="6" autocomplete="${mode==='reg'?'new-password':'current-password'}"></label>
 <p class="bad" style="grid-column:1/-1;margin:0">${esc(msg)}</p><button class="p" style="grid-column:1/-1">${mode==='reg'?'Crear cuenta':'Ingresar'}</button>${mode==='login'?'<button type="button" id="fp" style="grid-column:1/-1">Olvidé mi contraseña</button>':''}</form></div></div>`;
 $$('[data-m]').forEach(b=>b.onclick=()=>authScreen(b.dataset.m));
 const fp=$('#fp');if(fp)fp.onclick=async()=>{const em=$('#af').email.value;if(!em)return toast('Escriba su correo');const{error}=await SB.auth.resetPasswordForEmail(em,{redirectTo:location.href.split('#')[0]});toast(error?error.message:'Le enviamos un correo para cambiarla')};
 $('#af').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));const b=$('#af button.p');b.disabled=true;b.textContent='Un momento…';
  try{if(mode==='reg'){const{data,error}=await SB.auth.signUp({email:f.email,password:f.pass,options:{data:{nombre:f.nombre.trim().toUpperCase(),ficha:(f.ficha||'').trim()}}});if(error)throw error;if(!data.session)return authScreen('login','Cuenta creada. Revise su correo para confirmarla y luego ingrese.')}
   else{const{error}=await SB.auth.signInWithPassword({email:f.email,password:f.pass});if(error)throw error}
   await afterLogin()}catch(err){authScreen(mode,traducir(err.message))}}}
const traducir=m=>({'Invalid login credentials':'Correo o contraseña incorrectos','User already registered':'Ese correo ya tiene cuenta','Email not confirmed':'Debe confirmar su correo primero'}[m]||m);
function onboardScreen(){shell(false);app().innerHTML=`<div style="max-width:480px;margin:6vh auto 0"><h2>Hola, ${esc(PROFILE.nombre||'')}</h2>
 <div class="card"><h3 style="margin-top:0">Unirme a mi empresa</h3><p class="mut">Pida el código de 6 letras a su supervisor o administrador.</p><form id="jf" class="row"><input name="c" required placeholder="Código" style="flex:1;text-transform:uppercase;letter-spacing:2px"><button class="p">Unirme</button></form></div>
 <div class="card"><h3 style="margin-top:0">Registrar una empresa nueva</h3><p class="mut">Usted quedará como administrador y configurará logo, personal, activos y materiales.</p><form id="cf" class="row"><input name="n" required placeholder="Nombre de la empresa" style="flex:1"><button>Crear</button></form></div>
 <button id="lo2">Cerrar sesión</button></div>`;
 $('#jf').onsubmit=async e=>{e.preventDefault();const{error}=await SB.rpc('unirse_empresa',{p_codigo:e.target.c.value});if(error)return toast(error.message);await afterLogin()};
 $('#cf').onsubmit=async e=>{e.preventDefault();const{error}=await SB.rpc('crear_empresa',{p_nombre:e.target.n.value.trim()});if(error)return toast(error.message);S.config.empresa=e.target.n.value.trim();S.config._d=1;DB.set('config',S.config);await afterLogin();dTab='empresa';location.hash='datos'};
 $('#lo2').onclick=()=>Cloud.logout()}
function pendingScreen(){shell(false);app().innerHTML=`<div style="max-width:480px;margin:8vh auto 0" class="card"><h2>Cuenta pendiente</h2><p>Su cuenta <b>${esc(PROFILE.email||'')}</b> ya está registrada en la empresa. Un supervisor o administrador debe activarla y asignarle su ficha.</p><div class="row"><button class="p" id="rf">Ya me activaron</button><button id="lo3">Cerrar sesión</button></div></div>`;
 $('#rf').onclick=()=>afterLogin();$('#lo3').onclick=()=>Cloud.logout()}
async function afterLogin(){try{await Cloud.loadProfile()}catch(e){const c=localStorage.getItem('mantto_prof');if(c)PROFILE=JSON.parse(c)}
 if(!PROFILE)return authScreen();if(!PROFILE.empresa_id)return onboardScreen();if(!PROFILE.activo)return pendingScreen();
 if(S.config.empresaId!==PROFILE.empresa_id){const keep=!S.config.empresaId&&PROFILE.rol==='ADMIN';if(!keep){COLS.forEach(k=>{S[k]=DEF[k]();DB.set(k,S[k])})}H={};BASE={};DB.set('hash',H);DB.set('base',BASE);S.config.sync={}}S.config.empresaId=PROFILE.empresa_id;DB.set('config',S.config);
 shell(true);fillWho();Cloud.live();if(!afterLogin.iv){addEventListener('online',()=>Cloud.sync());addEventListener('focus',()=>Cloud.soon(300));document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')Cloud.soon(300);else flush().then(()=>{if(Cloud.on()&&[...DOCS,'ordenes'].some(c=>canW(c)&&S[c].some(r=>isDirty(c,r))))Cloud.sync()})})}if(!afterLogin.iv)afterLogin.iv=setInterval(()=>Cloud.sync(),60000);
 route();await Cloud.sync();if(!ocupado())route()}


/* ===== Arranque ===== */
function fillWho(){const w=$('#who');if(!w)return;
 if(PROFILE){w.outerHTML=`<button id="who" class="s" style="background:#26282c;color:#fff;border-color:#3a3d42">${esc((PROFILE.nombre||'').split(' ').slice(0,2).join(' '))} · ${esc(ROLES[PROFILE.rol]||PROFILE.rol)}</button>`;$('#who').onclick=()=>{dTab='respaldo';location.hash='datos';route()};return}
 w.innerHTML=optsP(live('personal'),S.config.me,'¿Quién es usted?');w.onchange=()=>{S.config.me=w.value;save('config');route()}}
function brand(){const h=$('header h1');if(h)h.innerHTML=S.config.empresa?`${esc(S.config.empresa)} <b>· Mantenimiento</b>`:'Mantenimiento <b>de campo</b>'}
function migrate(){let ch=false;
 for(const p of S.personal)if(p.cargo&&!p.rol){p.rol=p.cargo==='COOR'?'SUP':p.cargo;delete p.cargo;ch=true}
 for(const o of S.ordenes){if(o.estado==='Abierta'){o.estado='Programada';ch=true}if(o.tecnicos?.length){const t=o.tecnicos.map(x=>{const p=S.personal.find(y=>y.id===x);return p?.ficha||x});if(t.join()!==o.tecnicos.join()){o.tecnicos=t;ch=true}}}
 if(ch){DB.set('personal',S.personal);DB.set('ordenes',S.ordenes)}}
/* Busca versiones nuevas aunque la app quede abierta todo el día (típico en computadora) */
const VER='11';
function actualizador(){if(!('serviceWorker'in navigator)||window.top!==window.self||!(location.protocol==='https:'||location.hostname==='localhost'))return;const sw=navigator.serviceWorker,habia=!!sw.controller;let ya=0;
 const recarga=async()=>{await flush();location.reload()};
 sw.addEventListener('controllerchange',()=>{if(!habia||ya)return;ya=1;if(!ocupado())return recarga();
  const b=document.createElement('div');b.id='nuevaVer';b.className='card row';b.style.cssText='position:fixed;left:12px;right:12px;bottom:90px;z-index:25;max-width:520px;margin:0 auto;border-color:var(--acc)';b.innerHTML='<span style="flex:1"><b>Hay una versión nueva de la app.</b> Lo escrito ya está guardado.</span><button class="p">Actualizar</button>';$('button',b).onclick=recarga;document.body.append(b)});
 sw.register('sw.js',{updateViaCache:'none'}).then(r=>{actualizador.reg=r;const v=()=>r.update().catch(()=>{});setInterval(v,1800000);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')v()})}).catch(()=>{})}
async function boot(){await DB.open();for(const k of COLS){const v=await DB.get(k);S[k]=v??DEF[k]()}H=(await DB.get('hash'))||{};BASE=(await DB.get('base'))||{};COP=(await DB.get('copias'))||[];RES=(await DB.get('rescate'))||[];
 await migraHash();recuperaDiario();migrate();buildEqIndex();addEventListener('hashchange',route);
 actualizador();
 if(CFG.supabaseUrl&&CFG.supabaseKey&&!window.supabase)await new Promise(r=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';sc.onload=sc.onerror=r;document.head.append(sc)});
 if(CFG.supabaseUrl&&CFG.supabaseKey&&window.supabase){SB=window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true},global:{fetch:conLimite}});
  const{data:{session}}=await SB.auth.getSession().catch(()=>({data:{}}));
  if(session)return afterLogin();
  const c=localStorage.getItem('mantto_prof');if(c&&!navigator.onLine){PROFILE=JSON.parse(c);shell(true);brand();fillWho();return route()}
  return authScreen()}
 brand();fillWho();
 if(!S.config.empresa&&!location.hash){dTab='empresa';location.hash='datos';toast('Primero configure su empresa: nombre y logo');return}
 route()}
boot();

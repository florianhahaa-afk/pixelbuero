"use strict";

const $ = selector => document.querySelector(selector);
const ZUSTAND = { wartet_freigabe: "◆ Freigabe", fehler: "! Fehler", laeuft: "● Arbeitet", unbekannt: "? Unbestätigt", ok: "○ Ruht" };
const FORMATE = [["five_hour", "5 h"], ["seven_day", "Woche"]];
const REDUZIERT = matchMedia("(prefers-reduced-motion: reduce)");
const PRO_SEITE = 3;
const TABEN = ["graph", "kanban", "agenten", "buero"];
let aktiverTab = "agenten";
let letzterStatus = null;
let empfangen = 0;
let seite = 0;
let seiten = 1;
let wechsel = Date.now();
let nah = false;
let sseOffen = false;
let wiederverbinden = false;
let abruf = null;
let erneut = false;
let version = document.querySelector('meta[name="laborstation-version"]')?.content;

// ---------------- Daten der Ansichten Graph/Kanban ----------------
let graphDaten = null;
let kanbanDaten = null;
let syncDaten = null;
let graphKnoten = [];
let graphKanten = [];
const position = new Map();
let skala = 1, verschiebung = { x: 0, y: 0 };
let graphFilter = "", graphOrdner = "";
let getrennt = false;
let kanbanBoard = "";
let nurLaufend = false;
let boardSignatur = "";
const FARBEN = ["#8ae6df", "#ffda70", "#ffacb7", "#9fd6ff", "#c9a6ff", "#9be89b", "#ffb38a", "#8ad4ff"];
const ordnerFarben = new Map();

function el(tag, klasse, text) {
  const element = ["g", "circle", "text", "line", "title"].includes(tag)
    ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  if (klasse) element.setAttribute("class", klasse);
  if (text !== undefined) element.textContent = text;
  return element;
}

function kuerzen(tag, klasse, text) {
  const element = el(tag, `${klasse} kuerzen`, text);
  element.title = text;
  return element;
}

function dauer(sekunden) {
  if (sekunden < 60) return `${Math.floor(sekunden)} s`;
  if (sekunden < 3600) return `${Math.floor(sekunden / 60)} min`;
  return `${Math.floor(sekunden / 3600)} h`;
}

function countdown(ms) {
  const minuten = Math.ceil(ms / 60000);
  if (minuten < 60) return minuten + " min";
  const stunden = Math.floor(minuten / 60);
  return stunden + ":" + String(minuten % 60).padStart(2, "0") + " h";
}

function zeitText(wert) {
  if (!wert) return "–";
  const d = new Date(wert);
  return Number.isNaN(d.getTime()) ? "–" : d.toLocaleString("de-AT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

async function jsonBekommen(url) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

function alter(zeit) {
  if (typeof zeit !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(zeit)) return null;
  const ms = Date.now() - Date.parse(zeit);
  return Number.isFinite(ms) && ms >= 0 ? ms / 1000 : null;
}

function vor(zeit) {
  const wert = alter(zeit);
  return wert === null ? "Zeit unbekannt" : "vor " + dauer(wert);
}

function beschriften(selector, text) {
  const ziel = $(selector);
  if (ziel) ziel.title = ziel.textContent = text;
}

function anzeigen(name) {
  if (name !== aktiverTab) return;
  try {
    if (name === "buero") return zeichneBuero();
    if (name === "agenten") return zeichnen();
    const daten = name === "graph" ? graphDaten : kanbanDaten;
    const titel = name === "graph" ? "Graph" : "Kanban";
    const leer = $("#" + name + "-leer");
    const fehlt = !daten || typeof daten.fehler === "string";
    $("#tab-" + name)?.classList.toggle("ohne", fehlt);
    if (leer) {
      leer.hidden = !fehlt;
      if (fehlt) {
        const text = !daten ? titel + " wird geladen …" : daten.fehler === "fehlt"
          ? `Noch keine ${titel}-Daten vom PC – Sync läuft nicht` : titel + " konnte nicht geladen werden";
        leer.replaceChildren(el("p", "", text), el("small", "", daten ? "Letzter Versuch um " + daten.versuch : ""));
      }
    }
    if (!fehlt) (name === "graph" ? zeichneGraph : zeichneKanban)();
  } catch (fehler) {
    console.error(name, fehler);
  }
}

const laufend = new Set();
async function laden(name) {
  if (laufend.has(name)) return;
  laufend.add(name);
  let daten;
  try {
    daten = await jsonBekommen("/api/" + name);
    if (!daten || typeof daten !== "object") throw new Error();
  } catch {
    daten = { fehler: "Abruf fehlgeschlagen" };
  } finally {
    laufend.delete(name);
  }
  daten.versuch = new Date().toLocaleTimeString("de-AT");
  if (name === "graph") graphDaten = daten;
  if (name === "kanban") kanbanDaten = daten;
  if (name === "sync") {
    syncDaten = daten;
    aktualisiereSyncStatus();
  } else { anzeigen(name); verbindung(); }
}

function ladeDaten() {
  for (const name of ["graph", "kanban", "sync"]) laden(name);
}

function aktualisiereSyncStatus() {
  const s = syncDaten;
  if (!s) return;
  beschriften("#sync-status", typeof s.fehler === "string" ? "Sync · keine Verbindung"
    : "Sync " + vor(s.eingang || s.stand) + (s.fehler?.length ? " · " + s.fehler.length + " Fehler" : ""));
}

function tabSetzen(name, übernehmen = true) {
  if (!TABEN.includes(name)) name = "agenten";
  aktiverTab = name;
  document.body.dataset.tab = name;
  for (const b of document.querySelectorAll(".tab")) {
    const aktiv = b.dataset.tab === name;
    b.classList.toggle("aktiv", aktiv);
    b.setAttribute("aria-selected", String(aktiv));
  }
  for (const panel of document.querySelectorAll(".seite, #karten, #kontingente, #meldungen")) {
    panel.hidden = (panel.dataset.tab || "agenten") !== name;
  }
  beschriften("#z-warten", {graph: "Wissensatlas", kanban: "Kanban", agenten: "Agentenstatus", buero: "Büro"}[name]);
  $("#z-warten")?.classList.remove("sofort");
  if (übernehmen) history.replaceState(null, "", name === "buero" ? "#buero" : "#tab=" + name);
  verbindung();
  anzeigen(name);
}

function startTab() {
  const hash = location.hash.slice(1);
  tabSetzen(new URLSearchParams(hash).get("tab") || hash, false);
}

function ordnerFarbe(ordner) {
  if (!ordnerFarben.has(ordner)) {
    const liste = [...ordnerFarben.values()];
    ordnerFarben.set(ordner, FARBEN[liste.length % FARBEN.length]);
  }
  return ordnerFarben.get(ordner);
}

function anwendenTransform() {
  const welt = $("#graph-welt");
  if (welt) welt.setAttribute("transform", `translate(${verschiebung.x} ${verschiebung.y}) scale(${skala})`);
}

let sternId=null, sternKey='', lichtAn=true;
function lichtSchalter(){
  const an=lichtAn&&!REDUZIERT.matches;
  $('#graph-svg')?.classList.toggle('ruhig',!an);
  const btn=$('#lichtlauf');if(!btn)return;
  btn.disabled=REDUZIERT.matches;btn.setAttribute('aria-pressed',String(an));btn.textContent=an?'Licht: an':'Licht: aus';
}
$('#lichtlauf')?.addEventListener('click',()=>{lichtAn=!lichtAn;lichtSchalter();});
REDUZIERT.addEventListener('change',lichtSchalter);
lichtSchalter();
function himmel(w,h){
  const cn=$('#sternstaub');if(!cn||cn.width===w&&cn.height===h)return;
  cn.width=w;cn.height=h;const ctx=cn.getContext('2d');
  let seed=173;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  ctx.fillStyle='#040817';ctx.fillRect(0,0,w,h);
  ctx.globalCompositeOperation='lighter';
  function cloud(x,y,r,col){const bg=ctx.createRadialGradient(x,y,0,x,y,r);bg.addColorStop(0,col);bg.addColorStop(1,'#00000000');ctx.fillStyle=bg;ctx.fillRect(x-r,y-r,2*r,2*r);}
  for(let i=0;i<180;i++){
    const u=rand(),x=w*u,y=h*(.82-.65*u+.11*Math.sin(7*u)+(rand()+rand()-1)*.49);
    cloud(x,y,h*(.04+rand()*.32),u<.38?'#07426a0c':u<.68?'#4933810d':'#15508009');
  }
  for(let i=0;i<w*h/610;i++){
    const x=rand()*w,y=rand()*h,r=rand()**5*1.35+.3;
    ctx.fillStyle=`rgba(180,213,255,${.16+rand()*.5})`;ctx.fillRect(x,y,r,r);
    if(i%53===0){cloud(x,y,11,'#4060bf65');ctx.fillRect(x-3,y,7,.65);ctx.fillRect(x,y-3,.65,7);}
  }
}
function sternElement(tag,attrs={},text){
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
  if(text!==undefined)n.textContent=text;return n;
}
function zeichneGraph() {
  const svg = $("#graph-svg");
  if (!svg) return;
  const w = svg.clientWidth, h = svg.clientHeight;
  if (!w || !h) return;
  graphKnoten = graphDaten.knoten || [];
  graphKanten = graphDaten.kanten || [];
  const ordner = graphDaten.ordner || [...new Set(graphKnoten.map(k => k.ordner))];
  const auswahl = $("#graph-ordner");
  if (auswahl) {
    auswahl.replaceChildren(new Option("alle", ""), ...ordner.map(o => new Option(o, o)));
    auswahl.title = auswahl.value = graphOrdner = ordner.includes(graphOrdner) ? graphOrdner : "";
  }
  const stand=`${graphKnoten.length} Notizen · ${graphKanten.length} Links · ${zeitText(graphDaten.stand)}`;
  const key=JSON.stringify([w,h,graphKnoten,graphKanten,graphFilter,graphOrdner]);
  if(key===sternKey&&svg.querySelector('#graph-welt')){if(!sternId)beschriften('#graph-stand',stand);return;}
  himmel(w,h);svg.setAttribute('viewBox',`0 0 ${w} ${h}`);
  const index=new Map(graphKnoten.map(k=>[k.id,k]));
  const links=new Map(graphKnoten.map(k=>[k.id,new Set()]));
  for(const {von,nach} of graphKanten)if(index.has(von)&&index.has(nach)){links.get(von).add(nach);links.get(nach).add(von);}
  const degree=k=>links.get(k.id).size;
  const ranked=[...graphKnoten].sort((a,b)=>degree(b)-degree(a)||String(a.id).localeCompare(String(b.id)));
  const core=ranked.filter(degree),rim=ranked.filter(k=>!degree(k));
  const size=Math.min(w/1450,h/560,1.3),rx=w*.463,ry=h*.435;
  position.clear();
  // Deterministic ellipses: hubs inside, isolated notes on the outer orbit.
  for(const group of [core,rim])group.forEach((k,i)=>{
    const outer=group===rim, theta=outer?2*Math.PI*i/group.length-.45:i*2.39996+.63;
    const d=outer?(core.length?(.95+.065*Math.cos(i*2.8)):Math.sqrt((i+.5)/group.length)):Math.sqrt(i/Math.max(1,group.length-1))*(rim.length?.77:.92);
    const angle=outer&&!core.length?i*2.39996:theta;
    const r=Math.max(4,Math.min(25,(5+4.9*Math.sqrt(degree(k)))*size));
    const x=w/2+rx*d*Math.cos(angle),y=h/2+ry*d*Math.sin(angle);
    position.set(k.id,{x,y,r,k});
  });
  const all=[...position.values()];
  if(all.length<500)for(let pass=0;pass<14;pass++)for(let i=0;i<all.length;i++)for(let n=0;n<i;n++){
    const a=all[i],b=all[n],dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy)||1,min=a.r+b.r+24*size;
    if(d>=min)continue;
    for(const [p,f] of [[a,1],[b,-1]]){
      p.x=Math.max(26,Math.min(w-26,p.x+f*dx*(min-d)/d*.5));p.y=Math.max(26,Math.min(h-26,p.y+f*dy*(min-d)/d*.5));
    }
  }
  const make=sternElement,defs=make('defs'),welt=make('g',{id:'graph-welt'}),edges=make('g',{class:'graph-kanten'}),stars=make('g',{class:'graph-knoten'});
  const palette=new Map();
  for(const k of ranked){
    const col=ordnerFarbe(k.ordner);if(palette.has(col))continue;
    const id='stern'+palette.size;palette.set(col,id);
    for(const [suffix,stops] of [['glow',[[0,col,.84],[.28,col,.35],[1,col,0]]],['core',[[0,'white',1],[.45,col,1],[1,col,.56]]]]){
      const grad=make('radialGradient',{id:id+suffix,cx:'50%',cy:'50%',fx:'38%',fy:'32%'});
      for(const [offset,color,alpha] of stops)grad.append(make('stop',{offset,'stop-color':color,'stop-opacity':alpha}));defs.append(grad);
    }
  }
  const q=graphFilter.toLowerCase().trim(),filter=!!(q||graphOrdner);
  const visible=k=>(!graphOrdner||graphOrdner===k.ordner)&&(!q||`${k.titel} ${k.pfad} ${k.ordner}`.toLowerCase().includes(q));
  const lines=[],nodes=new Map();
  graphKanten.forEach(({von,nach},i)=>{
    const a=position.get(von),b=position.get(nach);if(!a||!b)return;
    const grad=make('linearGradient',{id:'bahn'+i,gradientUnits:'userSpaceOnUse',x1:a.x,y1:a.y,x2:b.x,y2:b.y});
    for(const [offset,p] of [[0,a],[1,b]])grad.append(make('stop',{offset,'stop-color':ordnerFarbe(p.k.ordner)}));defs.append(grad);
    const bend=(i%2?1:-1)*.135;
    const d=`M${a.x} ${a.y} Q${(a.x+b.x)/2+(b.y-a.y)*bend} ${(a.y+b.y)/2-(b.x-a.x)*bend} ${b.x} ${b.y}`;
    const line=make('path',{d,stroke:`url(#bahn${i})`});edges.append(line);
    const trail=i%Math.max(1,Math.ceil(graphKanten.length/14))===0?make('path',{d,pathLength:100,class:'photon'}):null;
    if(trail){trail.style.setProperty('--tempo',`${5+i%6}s`);trail.style.setProperty('--start',`${-i%7}s`);edges.append(trail);}
    lines.push({line,trail,von,nach});
  });
  const space=[],measure=document.createElement('canvas').getContext('2d');
  const count=ranked.filter(visible).length;
  function highlight(id){
    const near=links.get(id);
    for(const [key,g] of nodes){g.classList.toggle('zentrum',id===key);g.classList.toggle('verbunden',!!near?.has(key));g.classList.toggle('fern',near?key!==id&&!near.has(key):!visible(index.get(key)));}
    for(const {line,trail,von,nach} of lines){
      const hit=von===id||nach===id;
      line.classList.toggle('direkt',hit);
      const dim=near?!hit:!visible(index.get(von))&&!visible(index.get(nach));
      line.classList.toggle('fern',dim);if(trail)trail.style.display=dim?'none':'';
    }
    const k=index.get(id);beschriften('#graph-stand',k?`${degree(k)} Nachbarn · ${k.titel||k.id}`:filter?`${count} Treffer · ${stand}`:stand);
  }
  for(const k of ranked.sort((a,b)=>Number(visible(b))-Number(visible(a)))){
    const {x,y,r}=position.get(k.id),col=ordnerFarbe(k.ordner),id=palette.get(col),deg=degree(k),title=k.titel||k.id;
    const g=make('g',{class:'knoten',transform:`translate(${x} ${y})`,tabindex:0,role:'button','aria-label':title+' · '+deg+' Nachbarn','data-id':k.id});
    nodes.set(k.id,g);g.append(make('title',{},title+' · '+deg+' Nachbarn'));
    const halo=r*4.1;
    g.append(make('rect',{x:-halo,y:-halo,width:2*halo,height:2*halo,fill:`url(#${id}glow)`,'pointer-events':'none'}));
    if(deg>=5||['neu','geaendert'].includes(k.status)){
      const ring=make('ellipse',{rx:r+6,ry:r+6,stroke:col,fill:'none','stroke-dasharray':'3 4','pointer-events':'none'});g.append(ring);
      if(deg>=5){const pulse=make('ellipse',{rx:r+9,ry:r+9,stroke:col,fill:'none',class:'puls','pointer-events':'none'});pulse.style.setProperty('--start',`${-deg%5}s`);g.append(pulse);}
      if(k.status!=='unveraendert'&&k.status)g.classList.add('licht');
    }
    g.append(make('circle',{r,class:'kern',fill:`url(#${id}core)`}));
    const fs=Math.round(Math.max(13,Math.min(23,(15+Math.sqrt(deg)*2)*size)));
    measure.font=`600 ${fs}px system-ui`;let text=title;
    while(text.length>3&&measure.measureText(text).width>w*.15)text=text.slice(0,-2)+'…';
    const width=measure.measureText(text).width+14;
    if(visible(k)&&(deg||filter||ranked.length<=25||space.length<12))for(const [dx,dy] of [[0,r+fs*.8+6],[0,-r-fs*.8-6],[r+width/2+5,0],[-r-width/2-5,0]]){
      const cx=x+dx,cy=y+dy;
      if(cx<width/2||cx>w-width/2||cy<fs||cy>h-fs||space.some(l=>Math.abs(cx-l.x)<(width+l.width)/2&&Math.abs(cy-l.y)<fs+9)||all.some(p=>p.k!==k&&Math.abs(p.x-cx)<width/2+p.r&&Math.abs(p.y-cy)<fs*.6+p.r+4))continue;
      const label=make('text',{class:'knoten-label',x:dx,y:dy+fs*.34},text);label.style.fontSize=fs+'px';g.append(label);space.push({x:cx,y:cy,width});break;
    }
    for(const type of ['mouseenter','focus'])g.addEventListener(type,()=>highlight(k.id));
    for(const type of ['mouseleave','blur'])g.addEventListener(type,()=>highlight(sternId));
    g.onclick=ev=>{ev.stopPropagation();sternId=k.id;highlight(k.id);knotenDetail(k);};
    g.onkeydown=ev=>{if(['Enter',' '].includes(ev.key)){ev.preventDefault();g.dispatchEvent(new MouseEvent('click'));}};
    stars.append(g);
  }
  welt.append(edges,stars);svg.replaceChildren(defs,welt);anwendenTransform();zeichneLegend(ordner);
  if(!index.has(sternId)){sternId=null;const panel=$('#knoten-detail');if(panel)panel.hidden=true;}
  if(sternId)knotenDetail(index.get(sternId));
  highlight(sternId);sternKey=key;
  svg.onclick=()=>{sternId=null;highlight(null);const panel=$('#knoten-detail');if(panel)panel.hidden=true;};
}

function zeichneLegend(ordner) {
  const zeilen = [];
  for (const o of ordner) {
    const n = (graphDaten?.statistik?.ordner?.[o]) || 0;
    const zeile = el("span", "legendzeile");
    zeile.title = o;
    const fleck = el("span", "legendfleck");
    fleck.style.background = ordnerFarbe(o);
    zeile.append(fleck, document.createTextNode(`${o} (${n})`));
    zeilen.push(zeile);
  }
  const neu = el("span", "legendzeile");
  const fleck = el("span", "legendfleck licht");
  neu.append(fleck, document.createTextNode("neu / geändert"));
  zeilen.push(neu);
  $("#graph-legend")?.replaceChildren(...zeilen);
}

function knotenDetail(k) {
  const bast = $("#knoten-detail");
  if (!bast) return;
  bast.replaceChildren();
  const schliessen = el("button", "", "×");
  schliessen.setAttribute("aria-label", "Details schließen");
  schliessen.onclick = () => { bast.hidden=true; $("#graph-svg")?.onclick?.(); };
  bast.append(schliessen);
  bast.append(kuerzen("h2", "", k.titel || k.id));
  bast.append(pfad(k.pfad));
  const meta = el("div", "detail-meta");
  meta.append(el("span", "", k.ordner), el("span", "", k.status || "unveraendert"),
    el("span", "", `Größe ${k.groesse ?? "–"} B`));
  bast.append(meta);
  bast.append(el("p", "zeile", `Geändert: ${zeitText(k.mtime)}`));
  bast.append(el("p", "zeile", `Hash: ${k.sha256 || "–"}`));
  const liste = (t) => {
    if (!t || !t.length) return el("p", "zeile", "keine");
    const ul = el("ul", "kleine-liste");
    for (const x of t.slice(0, 40)) {
      const li=el('li'),b=kuerzen('button','',x);li.append(b);ul.append(li);
      b.onclick=()=>{const n=[...document.querySelectorAll('.knoten')].find(o=>o.dataset.id===x);n?.dispatchEvent(new MouseEvent('click'));};
    }
    if (t.length > 40) ul.append(el("li", "", `+ ${t.length - 40} weitere`));
    return ul;
  };
  bast.append(el("h3", "", "Eingehende Links"));
  bast.append(liste(k.links_in));
  bast.append(el("h3", "", "Ausgehende Links"));
  bast.append(liste(k.links_out));
  if (graphDaten?.unauffaellig?.some((u) => u.ziel === k.id || u.von === k.id)) {
    bast.append(el("p", "hinweis", "Mindestens ein Link war mehrdeutig/unauffindbar."));
  }

  bast.hidden = false;
}

// ---------------- Kanban ----------------
const STATUS_REIHENFOLGE = ["todo", "triage", "running", "blocked", "done"];
const STATUS_TEXTE = { archived: "Archiv", ready: "Bereit", review: "Prüfung", scheduled: "Geplant", todo: "To-do", triage: "Zurückstellen", running: "In Arbeit", blocked: "Blockiert", done: "Erledigt" };

function fülleBoards() {
  const select = $("#board-waehle");
  if (!select || !kanbanDaten) return;
  const boards = kanbanDaten.boards || [];
  const signatur = JSON.stringify(boards.map(b => [b.board, b.aufgaben?.filter(a => a.lauf).length]));
  if (signatur === boardSignatur) {
    if (!boards.some((b) => b.board === kanbanBoard)) kanbanBoard = boards[0]?.board || "";
    select.title = select.value = kanbanBoard;
    return;
  }
  boardSignatur = signatur;
  const vorher = kanbanBoard;
  select.replaceChildren(...boards.map((b) => {
    const laufend = (b.aufgaben || []).filter((a) => a.lauf).length;
    return new Option(`${b.board} · ${laufend} mit Lauf`, b.board);
  }));
  if (!vorher || !boards.some((b) => b.board === vorher)) kanbanBoard = boards[0]?.board || "";
  select.title = select.value = kanbanBoard;
}

function kartenFür(board) {
  const such = $("#kanban-suche")?.value.trim().toLowerCase() || "";
  return (board.aufgaben || []).filter((a) => {
    if (nurLaufend && !a.lauf) return false;
    if (!such) return true;
    return `${a.id} ${a.titel} ${a.bearbeiter || ""} ${a.status || ""}`.toLowerCase().includes(such);
  });
}

function zeichneKanban() {
  const bast = $("#kanban-bretter");
  if (!bast) return;
  fülleBoards();
  const board = (kanbanDaten.boards || []).find((b) => b.board === kanbanBoard) || (kanbanDaten.boards || [])[0];
  if (!board) {
    bast.replaceChildren(el("p", "leer", "Kein Board mit Daten."));
    beschriften("#kanban-stand", "");
    return;
  }
  const karten = kartenFür(board);
  const gruppen = new Map();
  for (const a of karten) {
    const s = a.status || "unbekannt";
    if (!gruppen.has(s)) gruppen.set(s, []);
    gruppen.get(s).push(a);
  }
  const status = new Set([...STATUS_REIHENFOLGE, ...gruppen.keys()]);
  const bretter = el("div", "kanban-spalten");
  for (const s of status) {
    const liste = (gruppen.get(s) || []).slice().sort((a, b) =>
      (b.lauf ? 1 : 0) - (a.lauf ? 1 : 0) || String(a.titel || "").localeCompare(String(b.titel || ""), "de"));

    const spalte = el("div", `kanban-spalte status-${s}`);
    const kopie = el("div", "kanban-spalte-kopf");
    kopie.append(kuerzen("h3", "", STATUS_TEXTE[s] || s), el("span", "anzahl", String(liste.length)));
    spalte.append(kopie);
    if (!liste.length) {
      spalte.append(el("p", "leer-karte", "–"));
    } else {
      for (const a of liste) spalte.append(karte(a));
    }
    bretter.append(spalte);
  }
  const alt = bast.querySelector(".kanban-spalten");
  const scroll = new Map(Array.from(alt?.children || [], sp => [sp.className, sp.scrollTop]));
  bast.replaceChildren(bretter);
  for (const sp of bretter.children) sp.scrollTop = scroll.get(sp.className) || 0;
  const laufend = (board.aufgaben || []).filter((a) => a.lauf).length;
  beschriften("#kanban-stand",
    `Stand ${zeitText(kanbanDaten.stand)} · Board ${board.board} · ${board.aufgaben?.length || 0} Aufgaben · ${laufend} mit Lauf` +
    (kanbanDaten.fehler?.length ? ` · ${kanbanDaten.fehler.length} Fehler` : ""));
}

function karte(a) {
  const artikel = el("article", "kanban-karte");
  artikel.tabIndex = 0;
  artikel.title = [a.id, a.titel, a.lauf?.schritt].filter(Boolean).join(" · ");
  artikel.append(kuerzen("h4", "", a.titel || "(ohne Titel)"),
    kuerzen("p", "", a.bearbeiter || a.lauf?.profil || "Nicht zugewiesen"),
    kuerzen("small", "", (a.lauf ? "▶ Lauf " : "Erstellt ") + vor(a.lauf?.seit || a.erstellt)));
  return artikel;
}

function pfad(text = "") {
  const p = kuerzen("p", "pfad", text || "");
  if (text?.length > 32) p.textContent = text.slice(0, 12) + "…" + text.slice(-19);
  return p;
}

function schritt(text = "") {
  if (/^Befehl/i.test(text)) return "Befehl ausgeführt";
  if (/^(lies|lesen|read|liest)/i.test(text)) return "Datei gelesen";
  if (/^(edit|schreib|änder|patch|bearbeit)/i.test(text)) return "Datei bearbeitet";
  if (/^plant/i.test(text)) return "Aufgaben geplant";
  if (/^startet Unteragent/i.test(text)) return "Unteragent gestartet";
  if (/^(such|durchsuch|grep|find)/i.test(text)) return "Suche ausgeführt";
  if (/^test/i.test(text)) return "Tests ausgeführt";
  return text ? "Schritt protokolliert" : "Noch kein Schritt";
}

function sitzung(e) {
  const d = e.details || {};
  const k = el("article", "sitzung " + e.art);
  const name = d.agent === "hermes-sitzung" ? "Hermes" : d.name || d.agent || "Agent";
  const projekt = d.projekt?.split(/[\\/]/).pop() || "Ohne Projekt";
  k.append(kuerzen("h2", "", name), kuerzen("strong", "", ZUSTAND[e.art]),
    kuerzen("p", "projekt", projekt), kuerzen("p", "alter", e.grund || vor(d.letzte_aktivitaet || e.stand)),
    kuerzen("p", "schritt", nah ? d.letzter_schritt || "Noch kein Schritt" : schritt(d.letzter_schritt)));
  if (nah) {
    k.append(pfad(d.projekt_pfad || d.cwd), kuerzen("p", "", [e.geraet, d.art, d.modell, d.weg].filter(Boolean).join(" · ")));
    for (const text of [d.absicht, d.hinweis, d.gestartet_von]) if (text) k.append(kuerzen("p", "", text));
    for (const s of (d.schritte || []).slice(-8).reverse()) k.append(kuerzen("p", "", [s.zeit, s.text].join(" ")));
  }
  return k;
}

function meldungen(alle, st) {
  const liste = [];
  for (const e of alle) {
    if (e.dienst.startsWith("konflikt:")) liste.push(["m-konflikt", e.fehler?.text || e.dienst]);
    if (e.dienst.startsWith("sperre:")) {
      const d = e.details || {};
      liste.push(d.verwaist || e.veraltet ? ["m-verwaist", "Systemeingriff · Sperre verwaist oder veraltet"] :
        ["m-sperre", "Systemeingriff wartet auf Freigabe" + (nah && d.zweck ? ` · ${d.zweck}` : "")]);
    }
  }
  for (const k of st.konflikte || []) liste.push(["m-konflikt", k.text]);
  const direkt = liste.find(([klasse]) => klasse === "m-sperre");
  const sichtbar = nah ? liste : direkt ? [direkt] : liste.length ? [["m-konflikt", "Hinweis · Details mit N"]] : [];
  $("#meldungen")?.replaceChildren(...sichtbar.map(([klasse, text]) => kuerzen("p", `meldung ${klasse}`, text)));
  return liste.length;
}

function kontingente(alle) {
  const bloecke = [["codex", "Codex"], ["claude", "Claude"]].map(([id, name]) => {
    const eintrag = alle.filter((e) => !e.veraltet && e.dienst === `kontingent:${id}`)
      .sort((a, b) => Number(b.geraet === "pc") - Number(a.geraet === "pc"))
      .find((e) => e.details?.fenster);
    const block = el("div", "kontingent");
    block.append(el("h2", "", name));
    const fenster = el("div", "kontingent-fenster");
    for (const [schluessel, label] of FORMATE) {
      const f = eintrag?.details.fenster[schluessel];
      const reset = Number.isFinite(f?.resets_at) ? new Date(f.resets_at * 1000) : null;
      const pct = Number.isFinite(f?.used_percent) && f.used_percent >= 0 && f.used_percent <= 100 &&
        (!reset || reset.getTime() > Date.now()) ? f.used_percent : null;
      const hoch = pct !== null && pct >= 80;
      const zelle = el("div", "fenster" + (hoch ? " warnung" : ""));
      if (pct === null) {
        zelle.append(el("p", "", label + " · keine Daten"));
      } else {
        const zeile = el("p");
        zeile.append(el("span", "", label), el("strong", "", (hoch ? "! " : "") + Math.floor(pct) + " %"));
        const balken = el("div", "balken");
        balken.setAttribute("role", "progressbar");
        balken.setAttribute("aria-label", name + " " + label);
        balken.setAttribute("aria-valuenow", pct);
        balken.setAttribute("aria-valuetext", pct + " % verbraucht");
        const fuellung = el("div");
        fuellung.style.width = pct + "%";
        balken.append(fuellung);
        zelle.append(zeile, balken);
        if (reset) zelle.append(el("small", "", "↻ in " + countdown(reset - Date.now()) + " · " +
          reset.toLocaleTimeString("de-AT", {hour:"2-digit", minute:"2-digit"})));
      }
      fenster.append(zelle);
    }
    block.append(fenster.querySelector(".balken") ? fenster : el("p", "", "keine Daten"));
    return block;
  });
  $("#kontingente")?.replaceChildren(...bloecke);
}

function zeichnen() {
  const st = letzterStatus || {};
  const plus = (Date.now() - empfangen) / 1000;
  const alle = (st.eintraege || []).filter(e => typeof e?.dienst === "string").map(e => ({
    ...e, veraltet: e.veraltet || (e.alter_s ?? 0) + plus > (st.frische_s || 120)
  }));
  const rang = Object.keys(ZUSTAND);
  const liste = alle.filter(e => e.dienst.startsWith("agent:") && e.zustand !== "inaktiv");
  for (const e of liste) {
    if(st.modus==='live') Object.assign(e,befund(e,st));
    else e.art=st.modus==='demo'&&!e.veraltet&&rang.includes(e.zustand)?e.zustand:'unbekannt';
  }
  liste.sort((a,b) => rang.indexOf(a.art) - rang.indexOf(b.art));
  const warten = liste.filter(e => e.art === "wartet_freigabe").length;
  const fehler = liste.filter(e => e.art === "fehler").length;
  const dringend = [warten === 1 ? "1 wartet auf dich" : warten && warten + " warten auf dich", fehler && fehler + " Fehler"].filter(Boolean);
  beschriften("#z-warten", dringend.join(" · ") || "Agentenstatus");
  $("#z-warten")?.classList.toggle("sofort", !!dringend.length);
  const hinweise = meldungen(alle, st);
  beschriften("#frische", hinweise ? hinweise + " Hinweise" : "");
  kontingente(alle);
  seiten = Math.max(1, Math.ceil(liste.length / PRO_SEITE));
  seite %= seiten;
  const auswahl = nah ? liste : liste.slice(seite * PRO_SEITE, (seite + 1) * PRO_SEITE);
  const leer = getrennt ? "Dienst getrennt" : !letzterStatus ? "Daten werden geladen …" :
    st.modus==='live' && (alter(st.zeit)===null || alter(st.zeit)>=30 || plus>=30) ? "Kein aktueller Status" : "Keine Sitzungen gemeldet";
  const karten = $("#karten");
  if (karten) {
    const scroll = karten.scrollTop;
    karten.replaceChildren(...(auswahl.length ? auswahl.map(sitzung) : [el("p", "leer", leer)]));
    if (nah) karten.scrollTop = scroll;
  }
  beschriften("#seite", !nah && seiten > 1 ? `←  ${seite + 1} / ${seiten}  →` : "");
  beschriften("#z-bereit", liste.length ? liste.filter(e => e.art === "laeuft").length + " aktiv" : "");
}

// Büro: Sitzplätze behalten ihre Reihenfolge über Status-Updates hinweg.
const TISCHE = 6;
let raum = 0, platzId = null, belegung = [], gesten = true;

function befund(e, st) {
  const seit = (Date.now() - empfangen) / 1000;
  const aktiv = e.details?.letzte_aktivitaet;
  const grenze = st.frische_s ?? 120;
  let grund = "";
  if (getrennt) grund = "Dienst getrennt";
  else if (alter(st.zeit) === null || Date.parse(st.zeit) > empfangen || seit < 0) grund = "Quellzeit ungültig";
  else if (alter(st.zeit) >= 30 || seit >= 30) grund = "Status veraltet";
  else if (!Number.isFinite(e.alter_s) || e.alter_s < 0 || !Number.isFinite(grenze) ||
           alter(e.stand) === null || Date.parse(e.stand) > empfangen) grund = "Eintragszeit ungültig";
  else if (e.veraltet || e.alter_s + seit >= grenze || alter(e.stand) >= grenze) grund = "Eintrag veraltet";
  else if (e.zustand === "laeuft") {
    if (Date.parse(aktiv) > empfangen) grund = "Aktivität liegt in der Zukunft";
    else if (alter(aktiv) === null) grund = "Keine gültige Aktivitätszeit";
    else if (alter(aktiv) >= 90) grund = "Seit 90 s unbestätigt";
  }
  const art = !grund && Object.hasOwn(ZUSTAND, e.zustand) ? e.zustand : "unbekannt";
  const zeit = Date.parse(aktiv) > empfangen ? "Zeit ungültig" : vor(aktiv);
  return {art, grund, zeit};
}

function blaettern(delta) {
  raum += delta;
  platzId = null;
  anzeigen("buero");
}

function bueroDetail(platz) {
  const ziel = $("#buero-detail");
  if (!platz) {
    ziel.replaceChildren(el("p", "", "Keine Sitzung ausgewählt"));
    return;
  }
  const {e, id, name, art, grund, zeit} = platz;
  const d = e.details || {};
  const scroll = ziel.dataset.id === id ? ziel.scrollTop : 0;
  ziel.dataset.id = id;
  ziel.replaceChildren(kuerzen("h2", "", name), el("p", "", [e.geraet, e.dienst].filter(Boolean).join(" · ")),
    el("strong", "signal " + art, ZUSTAND[art]), el("p", "", "Aktivität: " + zeit));
  if (grund) ziel.append(el("p", "warnung", grund));
  for (const [titel, text] of [["Projekt", d.projekt || d.projekt_pfad || d.cwd], ["Aktueller Auftrag", d.absicht],
                               ["Letzter Schritt", d.letzter_schritt]]) {
    ziel.append(el("h3", "", titel), el("p", "", text || "Nicht gemeldet"));
  }
  ziel.append(el("h3", "", "Verlauf · neueste zuerst"));
  const liste = Array.isArray(d.schritte) ? d.schritte : [];
  if (!liste.length) ziel.append(el("p", "", "Keine Schritte gemeldet"));
  for (const s of liste.slice().reverse()) {
    ziel.append(el("p", "eintrag", typeof s === "string" ? s : [s?.zeit, s?.text].filter(Boolean).join(" · ")));
  }
  ziel.scrollTop = scroll;
}

function bestand03(){
  const st=letzterStatus;
  const e=st?.modus==='live' && st.eintraege.find(x=>x.geraet==='pc'&&x.dienst==='agent-status');
  const d=e?.details?.bibliothek;
  if(!Array.isArray(d?.modelle)||befund(e,st).art!=='ok'||alter(e.stand)>=45)return null;
  const age=Date.now()/1000-d.job?.zeit;
  return {...d,job:age>=0&&age<30?d.job:null};
}
let katalogStand;
function katalog03(){
  const d=bestand03(),r=d?.test;
  $('#katalog').textContent='Bibliothek · '+(d?.anzahl??'–');
  if(!$('#buecher').open)return;
  const query=$('#modell-suche').value.trim().toLowerCase();
  const loaded=$('#nur-geladen').getAttribute('aria-pressed')==='true';
  const stand=JSON.stringify([d,query,loaded]);
  if(katalogStand===stand)return;
  katalogStand=stand;
  const rows=(d?.modelle||[]).filter(m=>(!loaded||m.geladen.length)&&[m.name,...m.ports].join(' ').toLowerCase().includes(query));
  $('#treffer').textContent=d?`${rows.length} von ${d.modelle.length}`:'Keine Daten';
  $('#lehrstand').textContent=!d?'Kein frischer PC-Status.':[
    'Lokal · '+d.anzahl+' Modelle'+(d.quellen?.lmstudio?` (Ollama ${d.quellen.ollama}, LM Studio ${d.quellen.lmstudio})`:'')+(d.fehlt.length?' · Ollama nicht erreichbar: '+d.fehlt.join(', '):''),
    d.job?'LoRA · Qwen 0.5B · CPU aktiv':'Kein aktiver Lernlauf gemeldet',
    r?`Letzter Test · ${r.model} · ${new Date(r.timestamp*1000).toLocaleString('de-DE',{timeZone:'Europe/Berlin'})}\nBeleg → CSV · synthetisch · vorher ${r.baseline}/${r.total} → LoRA ${r.adapted}/${r.total} · nur Labor`:'Noch kein Prüfergebnis'].join('\n');
  $('#regal').replaceChildren(...rows.map(m=>{
    const el=document.createElement('div'),detail=document.createElement('small');el.textContent=m.name;el.classList.toggle('geladen',!!m.geladen.length);
    detail.textContent=m.ports.map(p=>p+(m.geladen.includes(p)?' geladen':' installiert')).join(' · ');
    el.append(detail);return el;
  }));
}
$('#katalog').onclick=()=>{
  $('#modell-suche').value='';$('#nur-geladen').setAttribute('aria-pressed','false');
  $('#buecher').showModal();katalog03();$('#regal').scrollTop=0;
};
$('#modell-suche').oninput=katalog03;
$('#nur-geladen').onclick=function(){this.setAttribute('aria-pressed',String(this.getAttribute('aria-pressed')!=='true'));katalog03();};
$('#buecher').onclose=()=>$('#katalog').focus({preventScroll:true});
function zeichneBuero() {
  katalog03();
  const st = letzterStatus || {};
  const feld = $("#plaetze");
  const liste = (st.modus === "live" ? st.eintraege : [])
    .filter(e => typeof e?.dienst === "string" && e.dienst.startsWith("agent:") && e.zustand !== "inaktiv")
    .map(e => ({e, id: JSON.stringify([e.geraet, e.dienst]), ...befund(e, st),
      name: e.details?.name || (e.details?.agent === "hermes-sitzung" ? "Hermes" : e.details?.agent) || e.dienst}));
  const rang = Object.keys(ZUSTAND);
  const bisher = new Map(belegung.map((id, i) => [id, i]));
  const position = p => bisher.get(p.id) ?? belegung.length + rang.indexOf(p.art);
  liste.sort((a,b) => position(a) - position(b));
  belegung = liste.map(p => p.id);
  const anzahl = Math.max(1, Math.ceil(liste.length / TISCHE));
  const index = belegung.indexOf(platzId);
  raum = index >= 0 ? Math.floor(index / TISCHE) : Math.max(0, Math.min(raum, anzahl - 1));
  const sichtbar = liste.slice(raum * TISCHE, (raum + 1) * TISCHE);
  const auswahl = liste[index] || sichtbar[0];
  platzId = auswahl?.id;
  const dringend = liste.filter(p => ["fehler", "wartet_freigabe"].includes(p.art)).length;
  beschriften("#buero-stand", `${liste.length} ${liste.length === 1 ? "Sitzung" : "Sitzungen"} · ${liste.filter(p => p.art === "laeuft").length} aktiv` +
    (dringend ? ` · ${dringend} Freigabe/Fehler` : ""));
  beschriften("#buero-seite", `${raum + 1} / ${anzahl}`);
  $("#buero-zurueck").disabled = !raum;
  $("#buero-weiter").disabled = raum >= anzahl - 1;
  const bewegt = gesten && !REDUZIERT.matches;
  $("#gesten").disabled = REDUZIERT.matches;
  $("#gesten").setAttribute("aria-pressed", String(bewegt));
  beschriften("#gesten", "Bewegung: " + (bewegt ? "an" : "aus"));
  feld.classList.toggle("still", !bewegt);
  feld.classList.toggle("einreihig", sichtbar.length <= 3);
  if (!sichtbar.length) {
    const text = getrennt ? "Dienst getrennt" : !letzterStatus ? "Verbinde …" : st.modus !== "live" ? "Keine Live-Quelle" : "Keine Sitzungen gemeldet";
    feld.replaceChildren(el("p", "leer", text));
  }
  // Buttons weiterverwenden: Fokus und Gesten nicht bei jedem Tick neu starten.
  sichtbar.forEach(({e, id, name, art, zeit}, i) => {
    let knopf = feld.children[i];
    if (knopf?.dataset.id !== id) {
      knopf = $("#tisch").content.firstElementChild.cloneNode(true);
      knopf.dataset.id = id;
      knopf.addEventListener("click", () => { platzId = id; anzeigen("buero"); });
      const farbe = Array.from(id).reduce((n, ch) => (31 * n + ch.charCodeAt(0)) >>> 0, 0);
      knopf.style.color = FARBEN[farbe % FARBEN.length];
      if (feld.children[i]) feld.children[i].replaceWith(knopf);
      else feld.append(knopf);
    }
    knopf.setAttribute("aria-pressed", String(platzId === id));
    knopf.classList.toggle("arbeitet", art === "laeuft");
    knopf.querySelector(".signal").className = "signal " + art;
    knopf.querySelector('strong').textContent = name;
    knopf.querySelector('.signal').textContent = ZUSTAND[art];
    knopf.title = [name,e.details?.projekt,zeit].filter(Boolean).join(' · ');
  });
  while (feld.childElementCount > (sichtbar.length || 1)) feld.lastChild.remove();
  bueroDetail(auswahl);
  if(pixelMode) pixelOffice.update(sichtbar, bewegt);
  else campus.update(sichtbar, bewegt);
}

$("#gesten")?.addEventListener("click", () => { gesten = !gesten; anzeigen("buero"); });
$("#buero-zurueck")?.addEventListener("click", () => blaettern(-1));
$("#buero-weiter")?.addEventListener("click", () => blaettern(1));

function verbindung() {
  const st = letzterStatus;
  const quelle = aktiverTab === "graph" ? graphDaten : aktiverTab === "kanban" ? kanbanDaten : null;
  const zeit = ["graph", "kanban"].includes(aktiverTab) ? quelle?.stand : st?.zeit;
  const sek = Date.parse(st?.zeit) > empfangen ? null : alter(zeit);
  const live = !getrennt && st?.modus === "live" && sek !== null && sek < 30 && (alter(st?.zeit) ?? Infinity) < 30;
  const text = getrennt ? "× Dienst getrennt" : live ? "● Live" : !st ? "Verbinde …"
    : sek === null ? "○ zuletzt aktualisiert: unbekannt" : "○ zuletzt aktualisiert " + vor(zeit);
  beschriften("#verbindung", (st?.modus === "demo" ? "DEMO · " : "") + text);
  $("#verbindung")?.classList.toggle("live", live);
  anzeigen("buero");
}

function statusNeu(st) {
  if (!Array.isArray(st?.eintraege)) throw new Error("Status ungültig");
  if (!getrennt && alter(letzterStatus?.zeit) !== null && alter(st.zeit) !== null &&
      Date.parse(st.zeit) < Date.parse(letzterStatus.zeit)) return;
  if (getrennt) ladeDaten();
  getrennt = false;
  letzterStatus = st;
  empfangen = Date.now();
  verbindung();
  anzeigen("agenten");
}

function holen() {
  if (abruf) { erneut = true; return; }
  abruf = fetch("/api/status", { cache: "no-store", signal: AbortSignal.timeout(2400) })
    .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
    .then(statusNeu)
    .catch(() => { getrennt = true; verbindung(); anzeigen("agenten"); })
    .finally(() => {
      abruf = null;
      if (erneut) { erneut = false; holen(); }
    });
}

function sseVerbinden() {
  const es = new EventSource("/api/events");
  es.onopen = () => {
    if (wiederverbinden) ladeDaten();
    wiederverbinden = sseOffen = true;
  };
  es.addEventListener("status", m => {
    try { statusNeu(JSON.parse(m.data)); } catch { holen(); }
  });
  es.addEventListener("ereignis", (m) => {
    let e;
    try { e = JSON.parse(m.data); } catch { return; }
    if (e?.sitzung) {
      if (e.ereignis === "wartet") { seite = 0; wechsel = Date.now(); }
      holen();
    }
  });
  es.onerror = () => {
    sseOffen = false;
    getrennt = true;
    verbindung();
    holen();
    if (es.readyState === EventSource.CLOSED) setTimeout(sseVerbinden, 3000);
  };
}

async function gesundheit() {
  try {
    const r = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(2400) });
    if (!r.ok) throw new Error();
    const h = await r.json();
    if (h.version && version !== h.version) {
      if (version && version !== "__LABORSTATION_VERSION__") location.reload();
      version = h.version;
    }
  } catch { /* Der Statusabruf prüft die Verbindung unabhängig. */ }
}

function umschalten() {
  nah = !nah;
  document.body.classList.toggle("nah", nah);
  $("#ansicht")?.replaceChildren(el("kbd", "", "N"), document.createTextNode(nah ? " Fernmodus" : " Nahmodus"));
  wechseln(0);
}

function wechseln(n) {
  seite = (seite + n + seiten) % seiten;
  wechsel = Date.now();
  anzeigen("agenten");
}

// ---------------- Bedienung ----------------
for (const b of document.querySelectorAll(".tab[data-tab]")) {
  b.addEventListener("click", () => tabSetzen(b.dataset.tab));
}
$("#graph-suche")?.addEventListener("input", (ev) => { graphFilter = ev.target.value; sternId=null; anzeigen("graph"); });
$("#graph-ordner")?.addEventListener("change", (ev) => { graphOrdner = ev.target.value; sternId=null; anzeigen("graph"); });
$("#board-waehle")?.addEventListener("change", (ev) => { kanbanBoard = ev.target.value; anzeigen("kanban"); });
$("#nur-laufend")?.addEventListener("change", (ev) => { nurLaufend = ev.target.checked; anzeigen("kanban"); });
$("#kanban-suche")?.addEventListener("input", () => anzeigen("kanban"));
$("#graph-zuruecksetzen")?.addEventListener("click", () => {
  skala = 1; verschiebung = { x: 0, y: 0 }; anwendenTransform(); $("#graph-svg")?.onclick?.();
});

const svg = $("#graph-svg");
if (svg) {
  svg.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const r = svg.getBoundingClientRect();
    const mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const faktor = Math.exp(-ev.deltaY * 0.0012);
    const neu = Math.min(8, Math.max(0.25, skala * faktor));
    verschiebung.x = mx - (mx - verschiebung.x) * (neu / skala);
    verschiebung.y = my - (my - verschiebung.y) * (neu / skala);
    skala = neu;
    anwendenTransform();
  }, { passive: false });
  let ziehen = null;
  svg.addEventListener("pointerdown", (ev) => {
    if (ev.target.closest(".knoten")) return;
    ziehen = { x: ev.clientX, y: ev.clientY, vx: verschiebung.x, vy: verschiebung.y };
    svg.setPointerCapture(ev.pointerId);
  });
  svg.addEventListener("pointermove", (ev) => {
    if (!ziehen) return;
    verschiebung.x = ziehen.vx + (ev.clientX - ziehen.x);
    verschiebung.y = ziehen.vy + (ev.clientY - ziehen.y);
    anwendenTransform();
  });
  const beenden = () => { ziehen = null; };
  svg.addEventListener("pointerup", beenden);
  svg.addEventListener("pointercancel", beenden);
  new ResizeObserver(() => anzeigen("graph")).observe(svg.parentElement);
}

document.addEventListener("keydown", (ev) => {
  if ($('#buecher').open) return;
  if (ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey) return;
  if (ev.target.matches && ev.target.matches("input, select, textarea")) return;
  const t = ev.key.toLowerCase();
  if (t === "1") tabSetzen("graph");
  if (t === "2") tabSetzen("kanban");
  if (t === "3") tabSetzen("agenten");
  if (t === "4") tabSetzen("buero");
  if (t === "5") location.href = "herbert.html";
  if (aktiverTab === "buero" && t === "arrowright") blaettern(1);
  if (aktiverTab === "buero" && t === "arrowleft") blaettern(-1);
  if (t === "n" && aktiverTab !== "buero") umschalten();
  if (["ü", "u", "escape"].includes(t) || ev.key === "Escape") location.href = "index.html";
  if (aktiverTab === "agenten" && !nah && ev.key === "ArrowRight") wechseln(1);
  if (aktiverTab === "agenten" && !nah && ev.key === "ArrowLeft") wechseln(-1);
});

$("#ansicht")?.addEventListener("click", umschalten);
window.addEventListener("hashchange", startTab);
// Local orthographic 3D cutaway. No external renderer, assets or command channel.
const campus = (() => {
  const canvas = $('#welt'), ctx = canvas.getContext('2d');
  let angle=.21, tilt=.68, zoom=1, focus=false, drag=null, motion=false, people=[], hits=[], frame=0, dirty=true;
  const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
  const desks=[[0,-7],[-11,-7],[11,-7],[-11,7],[11,7],[0,7]];
  const rest=[[-12,0],[12,0],[-11,7],[11,7],[0,7],[0,-7]];
  const palette=['#107e86','#dc6143','#4772c6','#a85089','#7964b3','#378456'];
  const colors=new Map();
  function shade(c,f){
    const key=c+f;
    if(!colors.has(key)) colors.set(key,'rgb('+c.slice(1).match(/../g).map(a=>Math.round(parseInt(a,16)*f)).join(',')+')');
    return colors.get(key);
  }
  function draw(){
    frame=0;
    if(pixelMode||document.hidden || aktiverTab!=='buero') return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h) return;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const labels=[];
    const selected=people.find(p=>p.id===platzId), close=focus&&selected;
    const c=Math.cos(angle),s=Math.sin(angle),up=Math.cos(tilt),down=Math.sin(tilt);
    const scale=zoom*(close?Math.min(w/14,h/9):Math.min(w/(37*Math.abs(c)+25*Math.abs(s)),(h-50)/((36*Math.abs(s)+24*Math.abs(c))*down+4*up)));
    const ox=close?selected.x:0, oz=close?selected.z:0;
    const depth=(x,z)=>s*x+c*z;
    const project=(x,y,z)=>[w*.5+scale*((x-ox)*c-(z-oz)*s),h*.5-12+scale*(depth(x-ox,z-oz)*down-(y-1.6)*up)];
    function poly(points,color){ctx.fillStyle=color;ctx.beginPath();for(const p of points) ctx.lineTo(...p);ctx.closePath();ctx.fill();}
    const objects=[];
    function box(x,z,y,a,b,t,color,layer=0){
      const x1=x-a/2,x2=x+a/2,z1=z-b/2,z2=z+b/2;
      const p=[project(x1,y+t,z1),project(x2,y+t,z1),project(x2,y+t,z2),project(x1,y+t,z2)];
      const render=()=>{
        if(t){const side=(i,k,f)=>poly([p[i],p[k],[p[k][0],p[k][1]+scale*t*up],[p[i][0],p[i][1]+scale*t*up]],shade(color,f));
          if(c>=0)side(2,3,.84);else side(0,1,.69);
          if(s>=0)side(1,2,.66);else side(3,0,.91);}
        poly(p,color);
      };
      if(layer<0)render();else objects.push([depth(x,z)*up+(y+t*.5)*down+layer,render]);
    }
    const floor=(x,z,a,b,color)=>box(x,z,.01,a,b,0,color,-1);
    const white='#fffcf4',wood='#cb9462',dark='#293b48',green='#4a996a';
    const sky=ctx.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#87a79a');sky.addColorStop(1,'#c7d6b7');ctx.fillStyle=sky;ctx.fillRect(0,0,w,h);
    for(let i=-4;i<=4;i++)for(let k=-4;k<=4;k++)floor(i*8,k*8,7.94,7.94,(i+k)%2?'#b8c5bc':'#b4c2b9');
    floor(.45,.55,35.6,23.7,'#81918b');box(0,0,-.55,35,23,.55,'#deddd4',-1);
    for(let x=-17;x<18;x++)for(let z=-11;z<12;z++)floor(x,z,.988,.988,Math.abs(z)<5?'#ebe4d6':Math.abs(x)<6?'#ebddc8':'#e2e4df');
    floor(0,0,18,9,'#d7c7ae');floor(-2,0,12,7.6,white);floor(-2,0,11.4,7,'#166c83');
    for(let i=0;i<14;i++){floor(-2,i*.48-3.13,11.08,.49,i%2?'#38abc0':'#36a8bd');for(let k=0;k<4;k++)floor(-7+((i*37+k*13)%97)/10,i*.48-3.13,.46,.042,'#79d2dc');}
    floor(6.4,0,4.6,8.35,'#83b67b');
    function tree(x,z,t){
      floor(x+.24,z+.32,t*1.35,t*1.2,'#789979');box(x,z,0,.24,.24,t,'#865839');
      box(x,z,t*.62,t,t,t*.7,green);box(x-.1,z,t*1.23,t*.72,t*.73,t*.45,'#70b974');
    }
    for(let x of [-21,21])for(let z of [-14,-6,5,14])tree(x,z,2.4);
    for(let x of [-14,-5,6,16])for(let z of [-15,15])tree(x,z,1.9);
    function plant(x,z){box(x,z,0,.67,.67,.65,'#bf7856');box(x,z,.62,.92,.89,.76,green);box(x,z,1.32,.55,.57,.45,'#77c57c');}
    for(let z of [-3,0,3])tree(7.5,z,1.45);
    for(let z of [-2.4,0,2.4]){box(5.3,z,.05,1.8,.85,.23,wood);box(5.25,z,.28,1.7,.79,.12,white);box(5.93,z,.4,.32,.76,.14,'#f3d9b2');}
    function wall(x,z,n,along,height){
      for(let i=0;i<n;i++){
        const a=x+(along?i:0),b=z+(along?0:i);
        const ht=depth(a,b)>2?Math.min(.63,height):height;
        box(a,b,0,along?1.01:.27,along?.27:1.01,ht,white);
      }
    }
    for(const z of [-11,11]){
      wall(-17,z,35,true,3.1);
      for(let x of [-11,0,11]){
        if(depth(x,z)<0)for(let k=-3;k<=3;k++)box(x+k,z-Math.sign(z)*.18,1,.96,.08,1.52,'#8eb6bf',.22);
        plant(x-4.1,z-Math.sign(z)*1.3);
      }
      for(let x of [-5.5,5.5])wall(x,z<0?-10:5,6,false,2.1);
      for(let x of [-17,-6,5]){wall(x,Math.sign(z)*4.7,4,true,1.18);wall(x+7,Math.sign(z)*4.7,4,true,1.18);}
    }
    for(let x of [-17,17]){wall(x,-10,21,false,2.1);plant(x*.92,-3.6);plant(x*.92,3.6);}
    function seat(x,z,col){box(x,z,0,1.1,1,.53,col);box(x,z-.47,.5,1.08,.22,1,col);}
    for(const x of [-12,12]){
      floor(x,0,6.1,6.3,x<0?'#99b6ae':'#c6af98');
      for(let i=-1;i<=1;i++)seat(x+i*1.14,0,x<0?'#3e7e80':'#be6946');
      box(x,1.6,.02,2.1,1,.48,wood);box(x,1.6,.5,.5,.6,.08,white);
      for(const dx of [-1.6,1.6])seat(x+dx,-2.3,'#ecdbbc');
    }
    for(const [x,z] of desks){
      floor(x+.14,z+.87,5.6,2.2,'#c8beae');
      for(const dx of [-2,2])box(x+dx,z+1,0,.17,1.35,.96,dark);
      box(x,z+1,.92,4.6,1.48,.18,wood);
      box(x,z+1.35,1.1,.24,.2,.55,dark);box(x,z+1.36,1.48,1.6,.15,.94,dark);
      box(x,z+1.46,1.54,1.44,.04,.79,'#416177',.09);box(x,z+.6,1.13,1.1,.34,.06,'#e1e6e9');
      box(x+1.58,z+.9,1.1,.3,.3,.37,white);box(x-1.55,z+.9,1.1,.75,.9,.085,'#f3eee3');
      seat(x,z,'#45545e');
    }
    hits=[];
    people.forEach((p,i)=>{
      const {x,z,art,id}=p,active=art==='laeuft', bob=motion&&active?Math.sin(Date.now()/145)*.12:0;
      const shirt=palette[Array.from(id).reduce((n,k)=>(n*31+k.charCodeAt(0))>>>0,0)%palette.length];
      const skin=['#e9b08a','#c88861','#ffd1a4'][i%3];
      if(id===platzId) {floor(x,z,2.15,1.72,'#41e6bc');floor(x,z,1.94,1.51,'#437e75');}
      for(let side of [-1,1]){
        box(x+side*.24,z+.42,.18,.34,.64,.48,'#32445b');box(x+side*.24,z+.69,.03,.35,.38,.22,dark);
        box(x+side*.52,z+.28,1.1+bob*side,.22,.71,.24,shirt,.26);box(x+side*.52,z+.72,1.16+bob*side,.24,.24,.18,skin,.38);
      }
      box(x,z,.59,.9,.65,1.04,shirt);box(x,z,1.6+bob*.3,.81,.76,.83,skin);
      box(x,z-.045,2.26+bob*.3,.9,.86,.27,i%2?'#754836':'#292937');
      for(const side of [-1,1])box(x+.19*side,z+.4,1.97+bob*.3,.09,.04,.105,dark,.24);
      if(active)for(let l=0;l<3;l++)box(x-.27,z+1.5,1.71+l*.2,.68+bob,.05,.058,'#72ffce',.21);
      const [u,v]=project(x,2.8,z);hits.push([u,v+scale*1.4]);
      const btn=$('#plaetze').children[i];
      if(!btn)return;
      btn.hidden=!!close&&selected.id!==id;
      if(btn.hidden)return;
      const bw=btn.offsetWidth,bh=btn.offsetHeight;
      const x0=clamp(u,bw/2+4,w-bw/2-4);
      let y0=clamp(v,bh+5,h-65);
      for(let n=0;n<12;n++){
        const y1=y0+(n%2?1:-1)*Math.ceil(n/2)*(bh+5);
        if(y1>=bh+4 && y1<h-55 && !labels.some(l=>Math.abs(l.x-x0)<(bw+l.w)/2+5&&Math.abs(l.y-y1)<bh+4)){y0=y1;break;}
      }
      labels.push({x:x0,y:y0,w:bw});
      btn.style.left=x0+'px';btn.style.top=y0+'px';
      if(Math.abs(y0-v)>10||Math.abs(x0-u)>10)objects.push([999,()=>{ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(x0,y0-bh/2);ctx.strokeStyle='#163a4e';ctx.lineWidth=1.6;ctx.stroke();}]);
    });
    objects.sort((a,b)=>a[0]-b[0]);for(const [,paint] of objects)paint();
    canvas.dataset.people=people.length;
    canvas.dataset.camera=close?'nah':'gesamt';
    $('#folgen').disabled=!selected;
    $('#folgen').setAttribute('aria-pressed',String(!!close));$('#alles').setAttribute('aria-pressed',String(!close));
  }
  function queue(){if(!frame)frame=requestAnimationFrame(draw);}
  $('#alles').onclick=()=>{if(pixelMode)return pixelOffice.home();focus=false;angle=.21;tilt=.68;zoom=1;draw();};
  $('#campus').addEventListener('dblclick',e=>{if(e.target.closest('.platz')||e.target===canvas||e.target.id==='pixelwelt')$('#folgen').click();});
  $('#folgen').onclick=()=>{if(pixelMode)return pixelOffice.follow();focus=true;zoom=1;tilt=.48;draw();};
  $('#drehen').onclick=()=>{angle+=Math.PI/2;draw();};
  canvas.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.0015),.72,2.6);queue();};
  canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY,angle,tilt];canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(!drag)return;angle=drag[2]+(e.clientX-drag[0])*.008;tilt=clamp(drag[3]+(e.clientY-drag[1])*.005,.32,1.38);queue();};
  canvas.onpointercancel=()=>{drag=null;};
  canvas.onpointerup=e=>{if(drag&&Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<6){
    const i=hits.findIndex(([x,y])=>Math.hypot(e.offsetX-x,e.offsetY-y)<37);
    if(i>=0){platzId=people[i].id;anzeigen('buero');}
  }drag=null;};
  new ResizeObserver(queue).observe(canvas);
  setInterval(()=>{if(!pixelMode&&motion&&people.some(p=>p.art==='laeuft')&&aktiverTab==='buero'&&!document.hidden)queue();},160);
  let signature='';
  return {reset(){dirty=true;},update(list,move){
    const used=new Set();
    const next=list.map(p=>{
      const seats=p.art==='ok'?[...rest,...desks]:desks;
      const [x,z]=seats.find(pos=>!used.has(String(pos)));used.add(String([x,z]));
      return {id:p.id,art:p.art,x,z};
    });
    const key=JSON.stringify([next,move,platzId,list.map(p=>p.name)]);
    people=next;motion=move;
    if(key!==signature||dirty){signature=key;dirty=false;draw();}
  }};
})();

// Eigenständiges Pixelbüro. Weltkoordinaten bleiben unabhängig von der Kamera.
let pixelMode=true;
const pixelOffice=(()=>{
  const view=$('#pixelwelt'), g=view.getContext('2d');
  const base=document.createElement('canvas');base.width=640;base.height=340;
  const b=base.getContext('2d');
  const ink='#19273b',paper='#fff2ca',teal='#5ed8bd';
  const clamp=(a,l,h)=>Math.max(l,Math.min(h,a));
  const rect=(x,y,w,h,color)=>{b.fillStyle=color;b.fillRect(x,y,w,h);};
  const tile=(x,y,w,h,top,face)=>{rect(x,y,w,h,ink);rect(x+1,y+1,w-2,h-2,face);rect(x+1,y+1,w-2,h-5,top);};
  const sign=(x,y,text,color=paper)=>{b.fillStyle=color;b.font='bold 9px monospace';b.textAlign='center';b.fillText(text,x,y);};
  function plant(x,y){
    tile(x-6,y-8,12,10,'#ee9860','#a45142');
    for(const [dx,dy,col] of [[-8,-15,'#2c7d68'],[2,-17,'#3b9170'],[-4,-23,'#62b96f'],[-6,-14,'#90cb66']]){
      rect(x+dx,y+dy,7,9,col);rect(x+dx+2,y+dy-2,4,2,col);
    }
  }
  function lamp(x,y){rect(x-9,y,18,4,'#ffcb76');rect(x-7,y+1,14,2,'#fff9c7');}
  const chairs=[46,112,178,254,320,386];
  function bg(){
    rect(0,0,640,340,ink);
    for(let i=0;i<20;i++)for(let k=0;k<32;k++){
      const x=i*32-(k%2?16:0),y=k*11;
      rect(x,y,31,10,['#c69269','#d2a478','#d9aa7a','#cd9b72'][(i*7+k*3)%4]);
      rect(x+5,y+3,12,1,'#e1b583');rect(x+17,y+7,7,1,'#b98962');
    }
    rect(0,0,640,37,'#385372');rect(0,37,640,4,'#233348');
    for(let i=0;i<6;i++){
      const x=chairs[i];tile(x-30,4,60,29,'#80cde2','#e1e4dc');
      for(let d=-27;d<26;d+=6)rect(x+d,15+((d+28)%9),6,9,'#6896ba');
      rect(x-28,24,56,4,'#487799');rect(x-1,5,3,23,'#edf6ec');rect(x-28,14,56,2,'#edf6ec');
      if(i%3===0){rect(x-34,43,201,101,'#905e4d');rect(x-33,44,199,99,['#417b7a','#456497','#855675'][i/3]);rect(x-30,47,193,93,['#55958b','#587ca5','#a17186'][i/3]);}
      tile(x-31,62,62,27,'#f1bb7f','#98654f');rect(x-34,89,5,4,ink);rect(x+29,89,5,4,ink);
      tile(x-15,47,30,22,'#202d43','#5c6982');rect(x-12,50,24,14,'#316079');
      for(let z=0;z<3;z++)rect(x-9,52+z*4,8+z*3,2,z===1?'#83c1e3':teal);
      tile(x-11,72,22,9,'#e0e0cb','#6a7485');tile(x+20,66,8,10,paper,'#b1633e');
      tile(x-14,91,28,26,'#33415b','#243449');rect(x-9,94,18,16,'#566078');

    }
      {
        rect(426,0,201,143,'#503744');rect(430,39,193,101,'#205052');rect(434,44,185,93,'#32716a');
        for(let x=431;x<618;x+=48){
          tile(x,3,46,38,'#a86542','#563342');
          for(let row=0;row<2;row++){
            rect(x+3,6+row*16,40,14,'#392b3a');
            for(let k=0;k<8;k++){
              const h=7+(x+k*7+row)%7,bx=x+4+k*5,by=20+row*16-h;
              rect(bx,by,4,h,['#e59151','#61bda3','#ab5160','#658fbd','#e4bc6d'][(x+k+row)%5]);rect(bx,by+2,3,1,paper);
            }
          }
        }
        tile(440,44,174,16,'#192b3b','#996746');sign(527,55,'03  BIBLIOTHEK', '#ffe1a0');
        tile(438,94,178,28,'#d49156','#754539');
        for(let x of [468,527,586]){rect(x-11,98,22,10,ink);rect(x-10,98,20,8,paper);rect(x-1,98,2,9,'#b8a480');}

      }
    for(let i=0;i<2;i++){
      const x=112+208*i;tile(x-44,125,88,16,'#253950','#1f2c40');sign(x,136,['STUDIO 01','STUDIO 02'][i]);
      if(i<2){tile(x+102,34,6,109,'#f0d7b4','#805f54');plant(x+104,146);}
    }
    for(let x=6;x<635;x+=24){rect(x,160,14,2,'#f8d3a0');rect(x+6,163,3,2,'#e2a36e');}
    for(const [x,w,label,col] of [[5,254,'LOUNGE','#3a716f'],[263,174,'TEAMRAUM','#625573'],[441,194,'WISSEN  /  HERMES','#345570']]){
      rect(x,180,w,153,col);rect(x+3,183,w-6,147,'#192c40');rect(x+5,200,w-10,128,col);
      sign(x+w/2,195,label);lamp(x+19,189);lamp(x+w-19,189);
      for(let k=205;k<325;k+=10)rect(x+6,k,w-12,1,'#ffffff0d');
      rect(x+w/2-13,179,26,6,'#e7b985');
    }
    for(let row=0;row<2;row++){
      const y=243+row*62;
      for(let x of [51,132,213]){tile(x-28,y-13,56,29,'#b74e45','#713a43');tile(x-24,y-12,48,20,'#eb8b5d','#b95646');rect(x-19,y-8,38,3,'#ffab69');}
    }
    plant(21,224);plant(241,224);plant(282,223);plant(418,224);
    tile(294,248,112,37,'#d7985c','#965336');tile(299,252,102,25,'#edc389','#ad7248');
    for(const x of [310,350,390]){tile(x-10,229,20,16,'#8399ad','#385066');tile(x-10,290,20,16,'#8399ad','#385066');tile(x-6,257,13,13,paper,'#b9a78e');}
    tile(455,211,79,99,'#1a2e47','#192639');tile(542,211,80,99,'#fff2d2','#ab8b6d');
    sign(494,224,'OBSIDIAN');sign(582,224,'KANBAN',ink);
    sign(495,322,'GRAPH  >');sign(582,322,'BOARD  >');
    plant(450,330);plant(625,330);
  }
  bg();
  let roster=[],move=true,zoom=1,following=false,camX=320,camY=170,drag=null,projection=null;
  const actors=new Map(), slots=new Map();
  let visitor=null;
  const hue=['#4cb89c','#ec8458','#68a7fa','#efbe52','#b890fa','#de6b96'];
  function moveTo(p,x,y,animate){
    if(p.tx===x&&p.ty===y&&animate)return;
    p.tx=x;p.ty=y;p.path=[];
    if(!animate){p.x=x;p.y=y;return;}
    const gate=u=>u<260?132:350;
    if(p.y>180)p.path.push([p.x,214],[gate(p.x),214],[gate(p.x),162]);
    else p.path.push([p.x,162]);
    if(y>180)p.path.push([gate(x),162],[gate(x),214],[x,214]);
    else p.path.push([x,162]);
    p.path.push([x,y]);
  }
  function tick(p){
    const dest=p.path[0];if(!dest)return;
    const dx=dest[0]-p.x,dy=dest[1]-p.y,n=Math.hypot(dx,dy);
    if(n<7){[p.x,p.y]=p.path.shift();return;}
    p.x+=7*dx/n;p.y+=7*dy/n;
  }
  function avatar(p,time){
    const x=Math.round(p.x),y=Math.round(p.y),walking=p.path.length>0;
    const phase=move&&(walking||p.art==='laeuft')?Math.floor(time/190)%2:0;
    const q=(a,b,w,h,col)=>{g.fillStyle=col;g.fillRect(x+a,y+b,w,h);};
    const skin=['#ffc997','#d4916e','#e7b083'][p.hash%3],hair=['#392e41','#733c32','#343d53','#9d623e'][p.hash%4];
    q(-12,-2,24,4,'#16263e66');if(p.id===platzId){q(-14,1,28,2,teal);q(-16,-3,3,5,teal);q(13,-3,3,5,teal);}
    for(const side of [-1,1]){
      q(side*4-3,-7,6,7,ink);q(side*4-3,-3-(walking&&phase&&side===1?3:0),6,3,'#ece8d1');
      const lift=p.art==='laeuft'&&!walking?4+phase*3:phase*2;
      q(side*9-2,-15-lift,4,9,p.color);q(side*9-2,-9-lift,4,4,skin);
    }
    q(-8,-18,16,12,ink);q(-7,-17,14,10,p.color);q(-2,-17,4,6,paper);q(-1,-12,2,4,ink);
    q(-9,-32,18,15,ink);q(-8,-30,16,12,skin);q(-10,-31,20,6,hair);q(-7,-34,14,4,hair);q(-10,-26,4,5,hair);
    q(-5,-24,3,3,ink);q(3,-24,3,3,ink);q(-1,-20,3,1,'#9b5447');
    if(p.hash%2){q(-7,-26,14,1,ink);q(-7,-25,1,4,ink);q(6,-25,1,4,ink);}
    if(p.art==='laeuft'&&!walking){q(-10,-47,20,3,teal);q(-10,-42,phase?13:18,2,paper);}
  }
  function leser(now){
    const data=bestand03(),job=data?.job;
    const all=Array.isArray(data?.modelle)?data.modelle:[];
    const rank=m=>job?.modell===m.name?0:m.geladen.length?1:2;
    const rows=all.filter(m=>rank(m)<2);
    const rest=all.filter(m=>rank(m)===2), offset=move?Math.floor(now/9000)*Math.max(1,3-rows.length):0;
    rows.sort((a,b)=>rank(a)-rank(b));
    if(rest.length)rows.push(...rest.slice(offset%rest.length),...rest.slice(0,offset%rest.length));
    view.dataset.models=String(all.length);g.save();
    const text=(x,y,s,w)=>{g.fillStyle=paper;g.font='bold 9px monospace';g.textAlign='center';g.fillText(s,x,y,w);};
    rows.slice(0,3).forEach((m,i)=>{
      const x=468+i*59,hash=[...m.name].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,0);
      avatar({x,y:95,hash,color:hue[hash%6],path:[],id:'tag:'+m.name,art:rank(m)===0?'laeuft':'ok'},now);
      g.fillStyle=rank(m)===0?'#006058':ink;g.fillRect(x-28,108,56,12);
      text(x,117,m.name.replace(':latest','').slice(0,11),53);
    });
    text(526,135,!data||data.fehlt.length===2?'Bestand unbekannt':job?'LoRA · Qwen 0.5B':`${data.anzahl} Tags · Katalog öffnen`,179);
    g.restore();
  }
  function boards(){
    const nodes=graphDaten?.knoten||[], edges=graphDaten?.kanten||[];
    const points=new Map(nodes.map((n,i)=>[n.id,[494+Math.cos(i*2.4)*32*Math.sqrt(i/nodes.length),257+Math.sin(i*2.4)*25*Math.sqrt(i/nodes.length)]]));
    g.strokeStyle='#657b9b';g.lineWidth=.7;g.beginPath();
    for(const edge of edges){const a=points.get(edge.von),b=points.get(edge.nach);if(a&&b){g.moveTo(...a);g.lineTo(...b);}}g.stroke();
    let i=0;for(const [x,y] of points.values()){g.fillStyle=hue[i++%6];g.fillRect(Math.round(x),Math.round(y),3,3);}
    const boards=kanbanDaten?.boards||[],tasks=(boards.find(k=>k.board===kanbanBoard)||boards[0])?.aufgaben;
    for(const [i,status] of ['todo','running','blocked','done'].entries()){
      const count=tasks?.filter(a=>a.status===status).length||0;
      g.fillStyle=['#5f90bb','#4baf8c','#dc7056','#8662a2'][i];
      for(let k=0;k<Math.min(7,count);k++)g.fillRect(548+18*i,232+k*7,14,5);
    }
    g.textAlign='center';g.font='bold 9px monospace';
    for(const [x,data,label,col] of [[494,graphDaten,nodes.length+' Notizen',paper],[582,kanbanDaten,(tasks?.length||0)+' Karten',ink]]){
      g.fillStyle=col;g.fillText(!data||typeof data.fehler==='string'?'Fehlt':(alter(data.stand)??Infinity)>100?'Veraltet':label,x,298);
    }
  }
  function paint(){
    if(!pixelMode||aktiverTab!=='buero'||document.hidden)return;
    const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;
    if(view.width!==w||view.height!==h){view.width=w;view.height=h;}
    const selected=actors.get(platzId);if(!selected)following=false;
    if(following){camX=selected.x;camY=selected.y-18;}
    const z=Math.min(w/640,(h-50)/340)*zoom;
    const dx=(w-640*z)/2,dy=(h-50-340*z)/2;
    const left=dx>=0?dx:clamp(w/2-camX*z,2*dx,0),top=dy>=0?dy:clamp((h-50)/2-camY*z,2*dy,0);
    projection={left,top,z};g.setTransform(1,0,0,1,0,0);g.fillStyle='#132237';g.fillRect(0,0,w,h);
    g.save();g.beginPath();g.rect(0,0,w,h-48);g.clip();g.imageSmoothingEnabled=false;g.setTransform(z,0,0,z,left,top);g.drawImage(base,0,0);boards();leser(performance.now());
    const now=performance.now();let walking=0,bubbles=0;
    const labels=[];
    roster.forEach((v,i)=>{
      const p=actors.get(v.id);avatar(p,now);if(p.path.length)walking++;
      const btn=$('#plaetze').children[i],x=left+p.x*z,y=top+p.y*z;
      btn.hidden=x<0||x>w||y<0||y>h-44;
      const step=v.e.details?.letzter_schritt;
      if(v.art==='laeuft'&&typeof step==='string'&&step){
        btn.dataset.step=step.replace(/^(Befehl:|Shell:).*/i,'Terminalbefehl').slice(0,64);bubbles++;
      }else delete btn.dataset.step;
      if(btn.hidden)return;
      const bw=btn.offsetWidth,bh=btn.offsetHeight;
      const cx=clamp(x,bw/2+5,w-bw/2-5),min=bh+(btn.dataset.step?31:4);
      let cy=clamp(y-z*36,min,h-55);
      for(let k=0;k<13;k++){
        const candidate=cy+(k%2?1:-1)*Math.ceil(k/2)*(bh+8);
        if(candidate<min||candidate>h-54||labels.some(l=>Math.abs(l.x-cx)<(bw+l.w)/2+4&&Math.abs(l.y-candidate)<bh+5))continue;
        cy=candidate;break;
      }
      labels.push({x:cx,y:cy,w:bw});btn.style.left=cx+'px';btn.style.top=cy+'px';
    });
    if(visitor){
      avatar(visitor,now);g.fillStyle=ink;g.fillRect(visitor.x-12,visitor.y-48,24,12);
      g.fillStyle=paper;g.font='bold 9px monospace';g.textAlign='center';g.fillText('DU',visitor.x,visitor.y-39);
    }
    g.restore();Object.assign(view.dataset,{people:roster.length,active:roster.filter(p=>p.art==='laeuft').length,walking,bubbles,camera:following?'nah':'gesamt'});
    $('#folgen').disabled=!selected;$('#folgen').setAttribute('aria-pressed',String(following));$('#alles').setAttribute('aria-pressed',String(!following&&zoom===1));
  }
  function update(list,enabled){
    move=enabled;roster=list;
    for(const id of actors.keys())if(!list.some(p=>p.id===id)){actors.delete(id);slots.delete(id);}
    const teams=new Set();
    for(const a of list){const parent=a.e.details?.delegiert_von;
      const parents=list.filter(v=>v.id!==a.id&&v.e.geraet===a.e.geraet&&v.art==='laeuft'&&v.e.details?.sitzung===parent);
      const other=parents.length===1?parents[0]:null;
      if(a.art==='laeuft'&&typeof parent==='string'&&parent&&other){teams.add(a.id);teams.add(other.id);}}
    view.dataset.team=teams.size;
    let idle=0,team=0;
    for(const v of list){
      if(!slots.has(v.id)){
        const key=v.e.details?.agent||'',pref=key.startsWith('hermes')?0:key.startsWith('claude')?2:key.startsWith('codex')?4:1;
        slots.set(v.id,[pref,0,2,4,1,3,5].find(n=>![...slots.values()].includes(n)));
      }
      const n=slots.get(v.id),idx=teams.has(v.id)?team++:v.art==='ok'?idle++:n;
      const [x,y]=teams.has(v.id)?[310+40*(idx%3),243+60*Math.floor(idx/3)]:v.art==='ok'?[51+81*(idx%3),249+62*Math.floor(idx/3)]:[chairs[n],111];
      const hash=Array.from(v.id).reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,0);
      const p=actors.get(v.id)||{id:v.id,x,y,path:[],hash,color:hue[hash%6]};
      const animate=move&&!!p.art&&p.art!=='unbekannt'&&v.art!=='unbekannt'&&!getrennt;
      moveTo(p,x,y,animate);p.art=v.art;actors.set(v.id,p);
    }
    paint();
  }
  function home(){delete view.dataset.visitor;visitor=null;following=false;zoom=1;camX=320;camY=170;paint();}
  function follow(){delete view.dataset.visitor;visitor=null;following=true;zoom=2.15;paint();}
  function pan(x,y){following=false;zoom=Math.max(zoom,1.65);camX=clamp(camX+x,0,640);camY=clamp(camY+y,0,340);paint();}
  view.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.0015),1,3);if(zoom===1)home();else paint();};
  view.onpointerdown=e=>{drag=[e.offsetX,e.offsetY,camX,camY];view.setPointerCapture(e.pointerId);};
  view.onpointermove=e=>{if(!drag||!projection||Math.hypot(e.offsetX-drag[0],e.offsetY-drag[1])<5)return;
    camX=drag[2];camY=drag[3];pan((drag[0]-e.offsetX)/projection.z,(drag[1]-e.offsetY)/projection.z);};
  view.onpointercancel=()=>{drag=null;};
  view.onpointerup=e=>{const click=drag&&Math.hypot(e.offsetX-drag[0],e.offsetY-drag[1])<5;drag=null;if(!click||!projection)return;
    const x=(e.offsetX-projection.left)/projection.z,y=(e.offsetY-projection.top)/projection.z;
    if(x>=426&&x<=627&&y<144&&y>=0)return $('#katalog').click();
    if(x>445&&x<630&&y>195&&y<330)return tabSetzen(x<538?'graph':'kanban');
    for(const p of actors.values())if(Math.abs(x-p.x)<16&&Math.abs(y-p.y+16)<21){platzId=p.id;anzeigen('buero');break;}
  };
  document.addEventListener('keydown',e=>{
    if($('#buecher').open||!pixelMode||aktiverTab!=='buero'||e.altKey||e.ctrlKey||e.metaKey)return;
    const delta=({w:[0,-22],s:[0,22],a:[-22,0],d:[22,0]})[e.key.toLowerCase()];if(!delta)return;
    if(!visitor)visitor={id:'local-viewer',x:320,y:162,path:[],hash:2,color:'#ffcf69'};
    const dx=delta[0]*.4,dy=delta[1]*.4;
    const x=clamp(visitor.x+dx,18,620),y=clamp(visitor.y+dy,110,319);
    const door=[132,350,538].some(cx=>Math.abs(cx-x)<14);
    if(y>=177&&y<=206&&!door)return;
    if(y>206&&(Math.abs(x-260)<8||Math.abs(x-440)<8))return;
    if(y<148&&(Math.abs(x-214)<9||Math.abs(x-422)<9))return;
    if(y>221&&y<292&&((x>283&&x<418)||x>448))return;
    visitor.x=x;visitor.y=y;camX=x;camY=y;pan(0,0);
    view.dataset.visitor='local';
  });
  new ResizeObserver(paint).observe(view);
  setInterval(()=>{if(!move||!pixelMode||document.hidden||aktiverTab!=='buero')return;
    if(roster.some(v=>v.art==='laeuft'&&befund(v.e,letzterStatus).art!=='laeuft'))return zeichneBuero();
    if(!Array.from(actors.values()).some(p=>p.path.length||p.art==='laeuft'))return;
    for(const p of actors.values())tick(p);paint();
  },90);
  return {update,home,follow,refresh:paint};
})();
function modePixel(on){
  pixelMode=on;$('#campus').classList.toggle('pixel',on);$('#welt').hidden=on;$('#pixelwelt').hidden=!on;
  $('#pixelmodus').setAttribute('aria-pressed',String(on));$('#dreid').setAttribute('aria-pressed',String(!on));
  beschriften('#kameratipp',on?'WASD: erkunden · Rad: Zoom':'Ziehen: drehen · Rad: Zoom');
  beschriften('#folgen',on?'Folgen':'Nahansicht');
  for(const btn of $('#plaetze').children){btn.hidden=false;delete btn.dataset.step;}
  campus.reset();anzeigen('buero');
}
$('#pixelmodus').onclick=()=>modePixel(true);$('#dreid').onclick=()=>modePixel(false);
$('#pixelgraph').onclick=()=>tabSetzen('graph');$('#pixelboard').onclick=()=>tabSetzen('kanban');

startTab();
holen();
ladeDaten();
if (window.EventSource) sseVerbinden();
gesundheit();
setInterval(() => {
  gesundheit();
  if (!sseOffen || getrennt || Date.now() - empfangen >= 20000) holen();
  aktualisiereSyncStatus();
}, 5000);
setInterval(() => {
  verbindung();
  if (aktiverTab === "buero") {katalog03();pixelOffice.refresh();}
  if (aktiverTab !== "agenten") return;
  if (!nah && !REDUZIERT.matches && seiten > 1 && Date.now() - wechsel >= 12000) wechseln(1);
  else anzeigen("agenten");
}, 1000);
setInterval(ladeDaten, 15000);

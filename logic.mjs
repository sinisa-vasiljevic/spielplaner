// VfR Spielplaner: compatible with app.js and logic 2.0.1 data conventions.
export const VERSION = '3.0.1';
export const TEAM = Object.freeze({u19:'U19',u17:'U17',u16:'U16',u15:'U15',u14:'U14',u13:'U13',u12:'U12',u11:'U11',vh:'Herren',sgv:'SGV Herren'});
export const TEAMS = Object.values(TEAM);
export const DEFAULT = {summer:[['08:00','11:00'],['11:00','14:00'],['14:00','17:00'],['17:00','20:00']],winter:[['09:00','12:00'],['12:00','15:00'],['15:00','18:00']]};
export const mins = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t||'') ? Number(t.slice(0,2))*60+Number(t.slice(3)) : NaN;
export const minute = mins;
export const clock = m => Number.isFinite(m) && m>=0 && m<1440 ? `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}` : '';
export const time = clock;
export const intersects = (a,b,c,d) => a<d && c<b;
const lastSunday = (y,m) => { const d = new Date(Date.UTC(y,m,0)); return d.getUTCDate()-d.getUTCDay(); };
export function season(date) { const [y,m,d]=String(date).split('-').map(Number); return (m>3&&m<10)||(m===3&&d>=lastSunday(y,3))||(m===10&&d<lastSunday(y,10))?'summer':'winter'; }
export const summer = date => season(date)==='summer';
export function slots(date,settings={},day={}) { if(day.snapshot?.length)return day.snapshot; return settings[settings.overrides?.[date]||season(date)]||DEFAULT[season(date)]; }
export function duration(team) { const n=Number(String(team||'').match(/\d+/)?.[0]); return n>=19?105:n>=17?95:n>=15?85:n>=13?75:n>=11?65:105; }
export function normalize(s) { return String(s||'').trim().toLocaleLowerCase('de').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' '); }
const teamName = g => TEAM[g.teamId] || g.team || g.label || 'U15';
const isHome = o => o.locationType ? o.locationType==='home' : o.home!==false;
const isSgv = o => !!o.sgvHerren || (o.club==='sgv' && isHome(o));
const officialPlace = o => {
 const s=normalize([o.place,o.surface,o.pitch,o.venueDetail].filter(Boolean).join(' '));
 if(s.includes('kunstrasen'))return 'kunstrasen';
 if(s.includes('rasen'))return 'rasen';
 return '';
};
const kick = o => o.kickoff || o.time || '';
export function officialMatches(g,official=[]) {
 return official.filter(o=>o.date===g.date && (o.teamId===g.teamId || normalize(o.label)===normalize(teamName(g))) &&
 normalize(o.opponent)===normalize(g.opponent) && kick(o)===g.kickoff);
}
export function valid(g) {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(g.date||'') || !g.opponent?.trim() || !['kunstrasen','rasen','extern'].includes(g.place) || typeof g.referee!=='boolean' || !(g.teamId||g.team))throw Error('Pflichtangaben fehlen');
 if(g.place==='extern') {if(!g.venue?.trim()||!Number.isFinite(mins(g.kickoff)))throw Error('Extern: Sportgelände und Anstoßzeit erforderlich');}
 else if(!Number.isFinite(mins(g.start))||!Number.isFinite(mins(g.end))||mins(g.end)<=mins(g.start)||g.kickoff!==clock(mins(g.start)+60))throw Error('Ungültiger Zeitslot oder Anstoßzeit');
 return true;
}
export function conflicts(g,existing=[],official=[]) {
 const errors=[];const k=mins(g.kickoff), finish=k+duration(teamName(g));
 const slotStart=mins(g.start),slotEnd=mins(g.end);
 for(const o of official.filter(x=>x.date===g.date && isHome(x) && normalize(x.status)!=='abgesetzt')) {
  if(isSgv(o) && g.place!=='extern')errors.push('SGV-Herren: ganztägige Geländesperre');
  if(g.place==='extern'||isSgv(o))continue;
  const p=officialPlace(o);
  if(!p){errors.push('Ligaspiel ohne zugeordneten Platz');continue;}
  if(p!==g.place)continue;
  const start=mins(kick(o));
  if(!Number.isFinite(start)){errors.push('Ligaspiel ohne gültige Anstoßzeit');continue;}
  const end=start+duration(teamName(o));
  // Protect 60 min before kickoff and actual game time. Only a following slot may start up to 10 min before the game ends, if actual kickoffs do not overlap.
  if(intersects(k,finish,start,end) || (Number.isFinite(slotStart)&&Number.isFinite(slotEnd)&&intersects(slotStart,slotEnd,start-60,end) && !(slotStart>=end-10 && k>=end)))errors.push('Ligaspiel blockiert Platz');
 }
 for(const x of existing) {
  if(x.id===g.id||x.date!==g.date)continue;
  if(g.place==='extern'&&x.place==='extern'&&normalize(g.venue)===normalize(x.venue)&&intersects(k,finish,mins(x.kickoff),mins(x.kickoff)+duration(teamName(x))))errors.push('Externes Gelände bereits belegt');
  if(g.place!=='extern'&&g.place===x.place&&intersects(slotStart,slotEnd,mins(x.start),mins(x.end)))errors.push('Platz/Slot bereits reserviert');
 }
 return [...new Set(errors)];
}
export function validate(g,existing=[],official=[]) { valid(g);const errors=conflicts(g,existing,official);if(errors.length)throw Error(errors.join('; '));return g; }
export const ensure=validate;
export function occupied(date,place,slot,games,official) {const [start,end]=slot;return conflicts({date,place,start,end,kickoff:clock(mins(start)+60),teamId:'u15'},games,official).length>0;}

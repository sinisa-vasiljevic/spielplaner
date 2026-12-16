export const DURATION={vh:105,u19:105,u17:95,u16:95,u15:85,u14:85,u13:75,u12:75,u11:65,sgv:105};
export const DEFAULT_SLOTS={summer:[['09:00','12:00'],['12:00','15:00'],['15:00','18:00'],['18:00','21:00']],winter:[['09:00','12:00'],['12:00','15:00'],['15:00','18:00']]};
export function mins(t){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t||''))throw Error('Ungültige Uhrzeit');let [h,m]=t.split(':').map(Number);return h*60+m}
export function clock(n){if(!Number.isFinite(n)||n<0||n>=1440)throw Error('Uhrzeit außerhalb des Tages');return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`}
export function intersection(a,b,c,d){return Math.max(0,Math.min(b,d)-Math.max(a,c))}
export function isSummer(date){let y=+date.slice(0,4);function sunday(month){let d=new Date(y,month,0);return `${y}-${String(month).padStart(2,'0')}-${String(d.getDate()-d.getDay()).padStart(2,'0')}`}return date>=sunday(3)&&date<sunday(10)}
export function duration(team){return DURATION[team]||90}
export function normalize(s){return String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,' ').trim()}
export function opponentMatch(shortName,longName){const a=normalize(shortName),b=normalize(longName);if(a.length<6||b.length<6)return false;if(a===b||b.includes(a))return true;const words=a.split(' ').filter(w=>w.length>=4&&!['heilbronn','fussball'].includes(w));return (words.length>=2&&words.every(w=>b.split(' ').includes(w)))||(a.split(' ').length===2&&a.split(' ')[0]===b.split(' ')[0]&&a.split(' ')[1].length>=6&&b.split(' ').includes(a.split(' ')[1]))}
export function officialMatches(game,official){return official.filter(g=>g.club==='vfr'&&g.teamId===game.teamId&&g.date===game.date&&g.time===game.kickoff&&g.competitionType==='FS'&&g.gameNo&&g.locationType==='home'&&opponentMatch(game.opponent,g.opponent))}
export function pitchOf(g){let v=String(g.surface||g.pitch||'').toLowerCase();return v.includes('kunst')?'kunstrasen':v.includes('rasen')?'rasen':'unknown'}
export function localGame(g){return g.locationType==='home'&&normalize(g.venue||'Frankenstadion').includes('frankenstadion')&&g.status!=='abgesetzt'}
export function reasons({date,place,start,end,teamId,venue='',kickoff='',excludeId='',games=[],official=[]}){
 const out=[];const k=place==='extern'?mins(kickoff):mins(start)+60,gameEnd=k+duration(teamId);
 for(const g of official.filter(x=>x.date===date&&localGame(x))){const a=mins(g.time),b=a+duration(g.teamId),surface=pitchOf(g);
  if(g.club==='sgv'&&g.teamId==='sgv'){if(place!=='extern')out.push('SGV-Herren: Gelände ganztägig gesperrt');continue}
  if(place==='extern')continue;
  if(g.club==='vfr'&&g.teamId==='vh'&&intersection(k,gameEnd,a,b)>0)out.push('VfR-Herren: tatsächliche Spielzeit überschneidet sich');
  if(surface==='unknown'){out.push('Ligaspiel: Platz nicht eindeutig zugeordnet');continue}
  if(surface!==place)continue;
  if(intersection(mins(start),mins(end),a-60,a)>0)out.push('60 Minuten Ligaspiel-Vorbereitung müssen frei bleiben');
  if(intersection(k,gameEnd,a,b)>0)out.push('Tatsächliche Spielzeiten überschneiden sich');
  if(mins(start)<b&&b-mins(start)>10&&k>=b)out.push('Nachfolgender Slot beginnt mehr als 10 Minuten vor Ligaspielende');
 }
 for(const g of games.filter(x=>x.date===date&&x.id!==excludeId)){
  if(place==='extern'&&g.place==='extern'&&normalize(g.venue)===normalize(venue)&&intersection(k,gameEnd,mins(g.kickoff),mins(g.kickoff)+duration(g.teamId))>0)out.push('Externes Sportgelände bereits belegt');
  if(place!=='extern'&&g.place===place&&intersection(mins(start),mins(end),mins(g.start),mins(g.end))>0)out.push('Slot bereits reserviert');
  if(place!=='extern'&&g.teamId==='vh'&&g.place!=='extern'&&intersection(k,gameEnd,mins(g.kickoff),mins(g.kickoff)+105)>0)out.push('VfR-Herren-Testspiel läuft');
  if(place!=='extern'&&teamId==='vh'&&g.place!=='extern'&&intersection(k,gameEnd,mins(g.kickoff),mins(g.kickoff)+duration(g.teamId))>0)out.push('VfR-Herren-Spiel überschneidet sich');
 }
 return [...new Set(out)];
}
export function validateGame(g,{games=[],official=[]}={}){if(!/^\d{4}-\d{2}-\d{2}$/.test(g.date||'')||!g.teamId||!g.opponent?.trim()||!['kunstrasen','rasen','extern'].includes(g.place)||typeof g.referee!=='boolean')throw Error('Alle Pflichtfelder ausfüllen');if(g.place==='extern'){if(!g.venue?.trim()||!g.kickoff)throw Error('Externes Sportgelände und Anstoß fehlen');mins(g.kickoff)}else{if(!g.start||!g.end)throw Error('Slot fehlt');if(mins(g.end)<=mins(g.start)||mins(g.start)+60>=1440)throw Error('Slot ungültig');g.kickoff=clock(mins(g.start)+60)}const r=reasons({...g,games,official});if(r.length)throw Error(r.join('; '));return g}

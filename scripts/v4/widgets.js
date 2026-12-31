// Adapt the existing desklets without replacing their settings or network provider.
class GlassCards {
 constructor(){
  this.cards=[];this.offset=0;this.tries=0;
  this.theme=new Gio.Settings({schema_id:'org.cinnamon.theme'});
  this.themeID=this.theme.connect('changed::name',()=>this.queue());
  this.listID=global.settings.connect('changed::enabled-desklets',()=>{this.tries=0;this.queue();});
  this.queue();
 }
 queue(){
  if(this.timer||this.dead)return;
  this.timer=Loop.timeout_add(380,()=>{this.timer=0;try{this.render();}catch(e){global.logError(e);this.remove();}return false;});
 }
 label(parent,text,x,y,w,font,weight,color,align='left'){
  const l=new St.Label({text:String(text),style:'font-family:Inter; font-size:'+font+'px; font-weight:'+weight+'; color:'+color+'; text-align:'+align+';text-shadow:none;'});
  l.set_width(w);l.set_position(x,y);parent.add_child(l);return l;
 }
 button(parent,text,x,y,w,cb,color){
  const b=new St.Button({label:text,can_focus:true,style:'font-family:Inter; font-size:17px;font-weight:600; color:'+color+';padding:0px;'});
  b.set_position(x,y);b.set_size(w,25);b.connect('clicked',cb);parent.add_child(b);
 }
 base(weather){
  const dark=this.dark;
  const start=weather?(dark?'rgba(26,54,94,.96)':'rgba(46,114,188,.95)'):(dark?'rgba(48,55,72,.92)':'rgba(255,255,255,.94)');
  const end=weather?(dark?'rgba(56,102,150,.91)':'rgba(92,161,219,.93)'):(dark?'rgba(26,30,42,.90)':'rgba(230,237,248,.92)');
  const card=new St.Widget({layout_manager:new Clutter.FixedLayout(),reactive:false,style:'background-gradient-direction:vertical;background-gradient-start:'+start+';background-gradient-end:'+end+';border:1px solid rgba(255,255,255,.24);border-radius:24px;box-shadow:0 5px 13px rgba(0,0,0,.22);'});
  card.set_size(208,208);return card;
 }
 calendar(d){
  const card=this.base(false),now=new Date(),date=new Date(now.getFullYear(),now.getMonth()+this.offset,1,12);
  const m=date.getMonth(),year=date.getFullYear(),count=new Date(year,m+1,0).getDate();
  const names=['ЯНВАРЬ','ФЕВРАЛЬ','МАРТ','АПРЕЛЬ','МАЙ','ИЮНЬ','ИЮЛЬ','АВГУСТ','СЕНТЯБРЬ','ОКТЯБРЬ','НОЯБРЬ','ДЕКАБРЬ'];
  const fg=this.dark?'#f8f9ff':'#181b23',muted=this.dark?'#b0b7c8':'#686f7b';
  const accent=this.dark?'#ff6962':'#d52324';
  this.label(card,names[m]+(now.getFullYear()!==year?' '+year:''),15,14,137,13,700,accent);
  this.button(card,'‹',147,9,21,()=>{this.offset--;this.queue();},muted);
  this.button(card,'›',173,9,21,()=>{this.offset++;this.queue();},muted);
  const week=['П','В','С','Ч','П','С','В'],first=(date.getDay()+6)%7;
  for(let i=0;i<7;i++)this.label(card,week[i],13+26*i,39,24,10,600,muted,'center');
  const rows=Math.ceil((first+count)/7),dy=rows===6?23:27,top=rows===6?57:60;
  for(let n=1;n<=count;n++){
   const ix=first+n-1,c=ix%7,x=13+c*26,y=top+Math.floor(ix/7)*dy;
   const today=!this.offset&&now.getDate()===n;
   if(today){
    const dot=new St.Widget({style:'background-color:#ff453a;border-radius:12px;'});
    dot.set_position(x+1,y-2);dot.set_size(22,22);card.add_child(dot);
   }
   this.label(card,n,x,y+1,24,13,today?700:500,today?'white':c>=5?muted:fg,'center');
  }
  return card;
 }
 weather(d){
  const card=this.base(true),data=d.service?.data,cc=data?.cc||{},days=data?.days||[];
  const valid=data?.status?.cc===2&&cc.has_temp;
  const fmt=v=>v==null||v===''?'—':d._formatTemperature(v,true).replace(/[CF]$/,'');
  const main='white',sub='#e2efff',day={Sun:'Вс',Mon:'Пн',Tue:'Вт',Wed:'Ср',Thu:'Чт',Fri:'Пт',Sat:'Сб'};
  const cond=t=>{
   for(const [k,v] of [['overcast','Пасмурно'],['partly','Переменная облачность'],['cloud','Облачно'],['snow','Снег'],['drizzle','Морось'],['rain','Дождь'],['thunder','Гроза'],['fog','Туман'],['clear','Ясно']])if(t?.toLowerCase().includes(k))return v;
   return t||'';
  };
  const icon=(code,x,y,h)=>{
   if(!code)return;
   const i=d._getIconImage(code,h,h,false);i.set_position(x,y);card.add_child(i);
  };
  this.label(card,d.displaycity||d.cityname.text||'Погода',15,12,150,15,600,main);
  this.button(card,'↻',168,7,26,()=>{if(Date.now()-Number(d.currentTime)>60000){d._refreshweathers();this.queue();}},sub);
  this.label(card,valid?fmt(cc.temperature):'—',13,26,120,43,400,main);
  if(valid)icon(cc.icon,137,31,49);
  this.label(card,valid?cond(cc.weathertext):'Данные недоступны',15,79,180,13,600,main);
  if(days[0]&&data.status.forecast===2)this.label(card,'Макс. '+fmt(days[0].maximum_temperature)+'   Мин. '+fmt(days[0].minimum_temperature),15,97,180,11,500,sub);
  const line=new St.Widget({style:'background-color:rgba(255,255,255,.22);'});line.set_size(178,1);line.set_position(15,117);card.add_child(line);
  if(data?.status?.forecast===2)for(let i=0;i<4;i++){
   const v=days[i+1];if(!v?.day)continue;
   const x=14+46*i;
   this.label(card,day[v.day]||v.day,x,122,40,11,600,sub,'center');
   icon(v.icon,x+9,136,22);
   this.label(card,fmt(v.maximum_temperature),x,159,40,12,600,main,'center');
  }
  const time=d.currentTime;
  const stamp=time?String(time.getHours()).padStart(2,'0')+':'+String(time.getMinutes()).padStart(2,'0'):'';
  this.label(card,(d.service.linkText||'Погода')+'  ·  '+stamp,12,182,182,10,500,sub,'center');
  return card;
 }
 remove(){
  for(const entry of this.cards){
   if(entry.gone)continue;
   for(const [obj,id] of entry.signals)obj.disconnect(id);
   entry.d.content.show();entry.view.destroy();
  }
  this.cards=[];
 }
 render(){
  if(!ggPreferences.widgets){if(this.minute)Loop.source_remove(this.minute);this.minute=0;this.remove();return;}
  this.dark=this.theme.get_string('name').endsWith('Dark');
  this.remove();
  const desklets=global.settings.get_strv('enabled-desklets').map(entry=>entry.split(':'));
  for(const uuid of ['calendar@deeppradhan','bbcwx@oak-wood.co.uk']){
   const id=desklets.find(entry=>entry[0]===uuid)?.[1];
   if(id==null)continue;
   let d;try{d=imports.ui.deskletManager.get_object_for_instance(id);}catch(e){continue;}
   if(!d||d._uuid!==uuid)continue;
   const view=uuid==='calendar@deeppradhan'?this.calendar(d):this.weather(d);
   const item={d,view,signals:[],gone:false};
   this.cards.push(item);
   const connect=(o,s,f)=>{if(o)item.signals.push([o,o.connect(s,f)]);};
   connect(d.actor,'destroy',()=>{item.gone=true;this.tries=0;this.queue();});
   if(uuid==='calendar@deeppradhan')connect(d.actor,'button-release-event',(_,e)=>{if(e.get_button()===1&&this.offset&&!(e.get_source() instanceof St.Button)&&!(e.get_source().get_parent() instanceof St.Button)){this.offset=0;this.queue();}return Clutter.EVENT_PROPAGATE;});
   d.content.hide();d.actor.add_child(view);
  }
  if(this.cards.length<2&&this.tries++<12)this.queue();
  if(!this.minute)this.minute=Loop.timeout_add_seconds(60,()=>{
   if(this.dead)return false;
   const now=new Date(),w=this.cards.find(c=>!c.gone&&c.d._uuid==='bbcwx@oak-wood.co.uk')?.d;
   const stamp=now.toDateString()+'|'+w?.lastupdated+'|'+w?.service?.data?.cc?.temperature+'|'+w?.displaycity;
   if(this.stamp!==stamp){this.stamp=stamp;this.queue();}
   return true;
  });
 }
 destroy(){this.dead=true;if(this.timer)Loop.source_remove(this.timer);if(this.minute)Loop.source_remove(this.minute);this.theme.disconnect(this.themeID);global.settings.disconnect(this.listID);this.remove();}
}

const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../white-yard-club.user.js'),'utf8');
const C=vm.runInNewContext(source.slice(source.indexOf('(function reservationCore()'),source.lastIndexOf(');')));
const facility={NameEng:'Yoga Room',EstateID:9,FacilityID:1,Status:'A',IsAllowBooking:true,SessionUnit:'MINUTE'};
const time={FacilityID:1,FacilityTimeID:10,TimeFrom:'08:00',TimeTo:'22:00',SessionHour:55};
const base={FacilityID:1,EstateID:9,FacilityTimeID:10,EffectiveDate:'/Date(1462032000000)/',
  Day1:true,Day2:true,Day3:true,Day4:true,Day5:true,Day6:false,Day7:false,DayHoliday:false,
  AmountResident:80,IsPeakHour:false,TimeFrom:'',TimeTo:'',SessionHour:55};
const peak={...base,IsPeakHour:true,TimeFrom:'18:00',TimeTo:'22:00',AmountResident:120};
const holiday={...base,Day1:false,Day2:false,Day3:false,Day4:false,Day5:false,Day6:true,Day7:true,DayHoliday:true,AmountResident:120};
const rules=C.priceRules(facility,[base,peak,holiday],[time]);
const monday='2026-12-14';
test('resident prices switch at 18:00 and respect weekends and public holidays',()=>{
  assert.equal(C.slotPrice(rules,'yoga',monday,17*60,false),'$80');
  assert.equal(C.slotPrice(rules,'yoga',monday,18*60,false),'$120');
  assert.equal(C.slotPrice(rules,'yoga',monday,22*60,false),'');
  for(const date of ['2026-12-12','2026-12-13'])assert.equal(C.slotPrice(rules,'yoga',date,600,false),'$120');
  assert.equal(C.slotPrice(rules,'yoga','2026-12-25',600,true),'$120');
  assert.equal(C.slotPrice(rules,'yoga',monday,600,null),'');
  assert.equal(C.slotPrice(rules,'yoga',monday,1080,null),'$120');
});
test('both sports retain their own price and Game Room serves both venues',()=>{
  const forName=(NameEng,AmountResident)=>C.priceRules({...facility,NameEng},[{...base,AmountResident}],[time]);
  const ball=[...forName('Basketball Court',90),...forName('Badminton Court',70)];
  assert.equal(C.slotPrice(ball,'ball',monday,600,false),'羽$70  籃$90');
  for(const col of ['game1','game2'])assert.equal(C.slotPrice(forName('Game Room',0),col,monday,600,false),'$0');
});
test('BBQ uses only the linked three-hour session, quoted once at its start',()=>{
  const rows=[{...base,SessionHour:3,AmountResident:300},{...peak,SessionHour:3,FacilityTimeID:11,AmountResident:600,TimeTo:'21:00'}];
  const times=[{...time,TimeFrom:'10:00',TimeTo:'13:00',SessionHour:3},{...time,FacilityTimeID:11,TimeFrom:'18:00',TimeTo:'21:00',SessionHour:3}];
  const bbq=C.priceRules({...facility,NameEng:'Barbecue Area 1',SessionUnit:'SESSION'},rows,times);
  for(const [hour,value] of [[10,'$300'],[11,''],[14,''],[18,'$600']])assert.equal(C.slotPrice(bbq,'bbq1',monday,hour*60,false),value);
});
test('invalid, future, ambiguous and other-estate amounts cannot supply a price',()=>{
  const price=rows=>C.slotPrice(C.priceRules(facility,rows,[time]),'yoga',monday,600,false);
  const revised={...base,AmountResident:85,EffectiveDate:'2026-12-14'};
  assert.equal(price([base,revised]),'$85');
  assert.equal(price([base,{...revised,EffectiveDate:'2026-12-15'}]),'$80');
  assert.equal(price([base,{...base,AmountResident:123}]),'');
  for(const change of [{AmountResident:null},{EstateID:8},{FacilityTimeID:22},{FacilityID:2}])assert.equal(price([{...base,...change}]),'');
});
test('date changes reuse loaded CMS rules, with no price requests per cell',async()=>{
  const calls=[];
  const context=vm.createContext({C,root:{},scheduleReady:true,identity:()=>({estate:'9',user:'test'}),
    AbortController,setTimeout,clearTimeout,shownDate:monday,hkHolidayYears:new Set(['2026']),hkHolidays:new Map(),
    table:{querySelectorAll:()=>[]},invoke:async (method,payload)=>{
      calls.push(method);assert.equal(payload.strCurrentUser,'test');
      const rows={GetFacilityByCriteria:[facility],GetFacilityTime:[time],GetFacilityAllAmount:[base,peak,holiday]}[method];
      return {d:{tables:[{rows}]}};
    }});
  vm.runInContext(source.slice(source.indexOf('  let priceCache;'),source.indexOf('let hkHolidays ='))+
    '\nthis.count=()=>priceCache.rules.length;',context);
  context.updatePrices();context.updatePrices();
  await new Promise(resolve=>setImmediate(resolve));
  context.shownDate='2026-12-15';context.updatePrices();
  assert.equal(context.count(),3);
  assert.deepEqual(calls,['GetFacilityByCriteria','GetFacilityAllAmount','GetFacilityTime']);
});

test('a failed price query leaves only that facility blank and never uses another estate',async()=>{
  const requested=[];
  const context=vm.createContext({C,invoke:async(method,payload)=>{
    if (method==='GetFacilityByCriteria') return [facility,{...facility,FacilityID:2,NameEng:'Table Tennis'},
      {...facility,FacilityID:3,EstateID:12,NameEng:'Tennis Court'}];
    requested.push(payload.strFacilityID);
    if (payload.strFacilityID==='2') throw Error('Unavailable');
    return method==='GetFacilityTime'?[time]:[base,peak,holiday];
  }});
  vm.runInContext(source.slice(source.indexOf('  async function fetchPrices('),source.indexOf('  function paintPrices(')),context);
  const result=await context.fetchPrices({estate:'9',user:'test'},new AbortController().signal);
  assert.equal(result.incomplete,true);
  assert(!requested.includes('3'));
  assert.equal(C.slotPrice(result.rules,'yoga',monday,600,false),'$80');
  assert.equal(C.slotPrice(result.rules,'table',monday,600,false),'');
});

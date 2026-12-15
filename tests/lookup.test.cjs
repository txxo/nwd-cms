const {test} = require('node:test');
const assert = require('node:assert/strict');
const source = require('node:fs').readFileSync(require('node:path').join(__dirname,'../white-yard-club.user.js'),'utf8');
const C = require('node:vm').runInNewContext(source.slice(source.indexOf('(function reservationCore()'),source.lastIndexOf(');')));
const record = (id,fields={}) => ({
  FacilityBookingID:id,Date:'2026-12-14',TimeFrom:'10:00',Status:'PAID',
  BlockFloorFlat:'Tower 3 5/F Flat D',FacilityName:'Table Tennis',...fields
});
function ids(rows,filter) {
  return Array.from(C.lookupBookings(rows,filter,'2026-12-13','2026-12-14'),r=>r.FacilityBookingID);
}

test('unit search matches a complete address regardless of case or spacing',()=>{
  const rows=[record(1),record(2,{BlockFloorFlat:'Tower 3 15/F Flat D'}),
    record(3,{BlockFloorFlat:'',BlockName:'Tower 3',FloorName:'5/F',FlatName:'Flat D'}),
    record(4,{BlockFloorFlat:'',RefNo:'T3-5D'}),record(5,{BlockFloorFlat:'Block A Unit G1'})];
  assert.deepEqual(ids(rows,{unit:C.unitKey(' t3-5d ')}),[1,3]);
  assert.deepEqual(ids(rows,{unit:C.unitKey('a-g1')}),[5]);
});

test('shared court filters and individual venues remain distinct',()=>{
  const rows=['Badminton Court','Basketball Court','Game Room','Game Room'].map((FacilityName,i)=>
    record(i,{FacilityName,ItemVenue:i===2?'Room 1':'Room 2'}));
  for (const [facility,expected] of Object.entries({ball:[0,1],basketball:[1],badminton:[0],game1:[2],game2:[3]}))
    assert.deepEqual(ids(rows,{facility}),expected);
});

test('range includes both endpoints, merges cancelled duplicates, excludes blocks and sorts latest first',()=>{
  const rows=[record(1,{Date:'2026-12-13'}),record(2),record(2,{Status:'CAN'}),
    record(3,{Status:'EXPI',TimeFrom:'14:00'}),record(4,{Date:'2026-12-15'}),record(5,{_wyOutOfService:true})];
  assert.deepEqual(ids(rows,{facility:'table'}),[3,2,1]);
  assert.equal(C.lookupBookings(rows,{facility:'table'},'2026-12-14','2026-12-14')[1].Status,'CAN');
});

test('lookup defaults span 30 days each way and roll over at Hong Kong midnight',()=>{
  const range = iso => Array.from(C.lookupRange(new Date(iso)));
  assert.deepEqual(range('2026-12-14T15:59:59Z'),['2026-11-14','2027-01-13']);
  assert.deepEqual(range('2026-12-14T16:00:00Z'),['2026-11-15','2027-01-14']);
});

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../white-yard-club.user.js'), 'utf8');
const start = source.indexOf('  const staffNamePrefix');
const end = source.indexOf('/* Booking form enhancements', start);
const {appendBookingEntry, readBookingRemarks, formatBookingRemarks} = vm.runInNewContext(
  source.slice(start, end) + '\n({appendBookingEntry, readBookingRemarks, formatBookingRemarks})'
);

const fields = (staffName, receiptNo = '', rescheduleCode = '') => ({staffName, receiptNo, rescheduleCode});
const date = day => new Date(`2026-12-0${day}T13:00:00Z`);
const entry = (staffName, day) => appendBookingEntry('', fields(staffName), date(day));
const names = remarks => Array.from(readBookingRemarks(remarks).entries, item => item.staffName);

test('formats a save using Hong Kong time and includes the optional fields', () => {
  assert.equal(
    appendBookingEntry('', fields('陳小明', '00032', 'R-08'), date(4)),
    'Time: 21:00:00 4/12/2026\nStaff Name: 陳小明\nReceipt No: 00032\nReschedule Code: R-08'
  );
  assert.equal(
    appendBookingEntry('', fields('Alice'), new Date('2026-12-04T16:00:00Z')),
    'Time: 00:00:00 5/12/2026\nStaff Name: Alice\nReceipt No:\nReschedule Code:'
  );
});

test('keeps original notes and only the last two saved entries', () => {
  const note = '  原有備註\r\n\r\nTime: 門口交收\r\n';
  const older = [entry('Alice', 1), entry('Bob', 2), entry('Carol', 3)].join('\r\n\r\n');
  const remarks = note + '\r\n\r\n' + older;
  assert.deepEqual(names(remarks), ['Bob', 'Carol']);
  assert.equal(readBookingRemarks(remarks).note, note);
  assert.equal(formatBookingRemarks(readBookingRemarks(remarks)), [note, entry('Bob', 2), entry('Carol', 3)].join('\n\n'));

  const saved = appendBookingEntry(remarks, fields('Dan'), date(4));
  assert.deepEqual(names(saved), ['Carol', 'Dan']);
  assert.equal(readBookingRemarks(saved).note, note);
  assert.equal(saved.match(/^Time: \d/gm).length, 2);
});

test('rehydrates the latest staff, receipt, and reschedule details as text', () => {
  const older = appendBookingEntry('', fields('Alice', '00012', 'R-01'), date(4));
  const remarks = appendBookingEntry(older, fields('陳小明', '00032', 'R-08'), date(5));
  const latest = readBookingRemarks(remarks).entries.at(-1);
  assert.deepEqual([latest.staffName, latest.receiptNo, latest.rescheduleCode], ['陳小明', '00032', 'R-08']);

  const legacy = readBookingRemarks('Staff Name：Alice').entries[0];
  assert.deepEqual([legacy.staffName, legacy.receiptNo, legacy.rescheduleCode], ['Alice', '', '']);
});

test('counts an older Staff Name heading as one entry until two timestamped saves exist', () => {
  const original = 'Staff Name：陳\n原有備註';
  const first = appendBookingEntry(original, fields('Alice'), date(1));
  assert.deepEqual(names(first), ['陳', 'Alice']);
  assert.equal(readBookingRemarks(first).note, '原有備註');

  const second = appendBookingEntry(first, fields('Bob'), date(2));
  assert.deepEqual(names(second), ['Alice', 'Bob']);
  assert.equal(readBookingRemarks(second).note, '原有備註');
  assert.equal(second.includes('Staff Name：陳'), false);
});

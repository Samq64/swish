/**
 * Unit tests for the reports CSV export (src/lib/csv.js).
 *
 *   npm test
 *
 * Timestamps are built with the local-time Date constructor because the export
 * writes local dates/times, so the assertions hold in any timezone.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvField, entriesToCsv } from '../src/lib/csv.js';

const at = (h, m = 0) => new Date(2026, 2, 5, h, m).toISOString();
const lookups = {
  projectsById: new Map([['p1', { name: 'Client, Inc' }]]),
  tagsById: new Map([
    ['t1', { name: 'billable' }],
    ['t2', { name: 'meeting' }],
  ]),
};

test('csvField quotes commas, quotes and newlines', () => {
  assert.equal(csvField('plain'), 'plain');
  assert.equal(csvField('a,b'), '"a,b"');
  assert.equal(csvField('say "hi"'), '"say ""hi"""');
  assert.equal(csvField('line\nbreak'), '"line\nbreak"');
  assert.equal(csvField(1.5), '1.5');
  assert.equal(csvField(null), '');
});

test('csvField neutralises formula-like text', () => {
  assert.equal(csvField('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvField('-1'), "'-1");
  assert.equal(csvField('@x'), "'@x");
});

test('entriesToCsv writes one sorted row per completed entry', () => {
  const csv = entriesToCsv(
    [
      {
        id: 'b',
        projectId: null,
        tagIds: [],
        description: 'later',
        start: at(14),
        end: at(14, 20),
      },
      { id: 'r', projectId: null, tagIds: [], description: 'running', start: at(16), end: null },
      {
        id: 'a',
        projectId: 'p1',
        tagIds: ['t1', 't2', 'gone'],
        description: ' standup ',
        start: at(9),
        end: at(10, 30),
      },
    ],
    lookups,
  );
  assert.deepEqual(csv.split('\r\n'), [
    'Date,Start,End,Duration (h),Duration,Project,Tags,Description',
    '2026-03-05,09:00,10:30,1.5,1:30,"Client, Inc","billable, meeting",standup',
    '2026-03-05,14:00,14:20,0.33,0:20,,,later',
    '',
  ]);
});

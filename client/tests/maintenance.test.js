import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildMaintenancePayload } from '../src/utils/maintenance.js';

describe('buildMaintenancePayload', () => {
  it('omits client-supplied student_id and room_id and trims description', () => {
    const payload = buildMaintenancePayload({
      student_id: 999,
      room_id: 888,
      category: 'Cleaning',
      description: '  Clean the corridor  ',
      priority: 'High',
    });

    assert.deepEqual(payload, {
      category: 'Cleaning',
      description: 'Clean the corridor',
      priority: 'High',
    });
    assert.equal('student_id' in payload, false);
    assert.equal('room_id' in payload, false);
  });

  it('defaults priority to Medium and handles missing fields safely', () => {
    const payload = buildMaintenancePayload({});
    assert.deepEqual(payload, {
      category: '',
      description: '',
      priority: 'Medium',
    });
  });
});

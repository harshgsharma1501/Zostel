const { queryOne, run, transaction } = require('../db/helpers');
const { BadRequestError, NotFoundError } = require('../utils/errors');

function allocateRoom({ student_id, room_id, academic_year }) {
  return transaction(() => {
    const student = queryOne('SELECT id FROM students WHERE id = ?', [student_id]);
    if (!student) {
      throw new NotFoundError('Student not found');
    }

    const room = queryOne('SELECT * FROM rooms WHERE id = ?', [room_id]);
    if (!room) {
      throw new NotFoundError('Room not found');
    }

    const activeCount = queryOne(
      `SELECT COUNT(*) as cnt FROM room_allocations WHERE room_id = ? AND status = 'Active'`,
      [room_id]
    ).cnt;

    if (activeCount >= room.capacity) {
      throw new BadRequestError('Room is at full capacity');
    }

    run(
      `UPDATE room_allocations SET status = 'Transferred', vacate_date = date('now') WHERE student_id = ? AND status = 'Active'`,
      [student_id]
    );

    const alloc = run(
      'INSERT INTO room_allocations (student_id, room_id, academic_year) VALUES (?, ?, ?)',
      [student_id, room_id, academic_year || '2025-26']
    );

    const nextStatus = activeCount + 1 >= room.capacity ? 'Occupied' : 'Partial';
    run('UPDATE rooms SET status = ? WHERE id = ?', [nextStatus, room_id]);

    return { allocation_id: alloc.lastInsertRowid, room_status: nextStatus };
  });
}

module.exports = { allocateRoom };

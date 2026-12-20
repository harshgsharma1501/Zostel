const express = require('express');
const { queryAll, queryOne } = require('../db/helpers');

const router = express.Router();

/**
 * Public, read-only campus overview for the pre-login 3D campus experience.
 * Returns strictly non-PII, verified database aggregates and public broadcast notices.
 */
router.get('/campus', (req, res) => {
  const hostels = queryAll('SELECT id, name, type, address FROM hostels ORDER BY id');

  const hostelSummaries = hostels.map(h => {
    const stats = queryOne(
      `SELECT COUNT(*) as room_count,
              COALESCE(SUM(capacity), 0) as total_capacity,
              COUNT(DISTINCT floor) as floor_count,
              SUM(CASE WHEN status = 'Maintenance' THEN 1 ELSE 0 END) as rooms_under_maintenance
       FROM rooms WHERE hostel_id = ?`,
      [h.id]
    );
    const activeOccupants = queryOne(
      `SELECT COUNT(*) as cnt
       FROM room_allocations ra
       JOIN rooms r ON ra.room_id = r.id
       WHERE r.hostel_id = ? AND ra.status = 'Active'`,
      [h.id]
    ).cnt;

    const maintCounts = queryOne(
      `SELECT
         SUM(CASE WHEN mr.status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) as completed,
         SUM(CASE WHEN mr.status IN ('Submitted', 'In Progress') THEN 1 ELSE 0 END) as pending
       FROM maintenance_requests mr
       JOIN rooms r ON mr.room_id = r.id
       WHERE r.hostel_id = ?`,
      [h.id]
    );

    const recentMaintenance = queryAll(
      `SELECT mr.id, mr.category, mr.status, mr.priority, mr.submitted_at, mr.resolved_at
       FROM maintenance_requests mr
       JOIN rooms r ON mr.room_id = r.id
       WHERE r.hostel_id = ?
       ORDER BY mr.submitted_at DESC LIMIT 5`,
      [h.id]
    );

    return {
      id: h.id,
      name: h.name,
      type: h.type,
      address: h.address,
      room_count: stats?.room_count || 0,
      total_capacity: stats?.total_capacity || 0,
      floor_count: stats?.floor_count || 0,
      rooms_under_maintenance: stats?.rooms_under_maintenance || 0,
      active_occupants: activeOccupants || 0,
      maintenance_completed: maintCounts?.completed || 0,
      maintenance_pending: maintCounts?.pending || 0,
      recent_maintenance: recentMaintenance,
    };
  });

  const announcements = queryAll(
    `SELECT id, title, message, type, created_at
     FROM notifications
     WHERE user_id IS NULL
     ORDER BY created_at DESC LIMIT 5`
  );

  const cfgRows = queryAll(
    "SELECT key, value FROM admin_config WHERE key IN ('institution_name', 'hostel_contact', 'academic_year')"
  );
  const info = {};
  for (const r of cfgRows) info[r.key] = r.value;

  res.json({
    institution: info.institution_name || 'Veermata Jijabai Technological Institute (VJTI)',
    contact: info.hostel_contact || null,
    academic_year: info.academic_year || null,
    hostels: hostelSummaries,
    announcements,
  });
});

module.exports = router;

const express = require('express');
const { queryAll, queryOne } = require('../db/helpers');
const { authenticate, authorize } = require('../middleware/auth');
const { ROLE_GROUPS } = require('../utils/rbac');
const router = express.Router();
router.use(authenticate, authorize(ROLE_GROUPS.STAFF));

router.get('/', (req, res) => {
  const s = {
    total_students: queryOne('SELECT COUNT(*) as val FROM students').val,
    total_rooms: queryOne('SELECT COUNT(*) as val FROM rooms').val,
    active_allocations: queryOne(`SELECT COUNT(*) as val FROM room_allocations WHERE status='Active'`).val,
    fee_collected: queryOne(`SELECT COALESCE(SUM(amount),0) as val FROM fee_payments WHERE status='Paid'`).val,
    fee_pending: queryOne(`SELECT COALESCE(SUM(amount),0) as val FROM fee_payments WHERE status IN ('Pending','Overdue')`).val,
    pending_maintenance: queryOne(`SELECT COUNT(*) as val FROM maintenance_requests WHERE status IN ('Submitted','In Progress')`).val,
    disciplinary_open: queryOne(`SELECT COUNT(*) as val FROM disciplinary_records WHERE status IN ('Open','Under Review')`).val,
    fee_by_status: queryAll('SELECT status,COUNT(*) as count,COALESCE(SUM(amount),0) as total FROM fee_payments GROUP BY status'),
    maintenance_by_category: queryAll('SELECT category,COUNT(*) as count FROM maintenance_requests GROUP BY category'),
    maintenance_by_status: queryAll('SELECT status,COUNT(*) as count FROM maintenance_requests GROUP BY status'),
    students_by_dept: queryAll('SELECT department,COUNT(*) as count FROM students GROUP BY department'),
    students_by_year: queryAll('SELECT year,COUNT(*) as count FROM students GROUP BY year ORDER BY year'),
    recent_payments: queryAll(`SELECT fp.*,u.name as student_name,ft.name as fee_name FROM fee_payments fp JOIN students s ON fp.student_id=s.id JOIN users u ON s.user_id=u.id JOIN fee_types ft ON fp.fee_type_id=ft.id ORDER BY fp.created_at DESC LIMIT 5`),
    recent_maintenance: queryAll(`SELECT mr.*,u.name as student_name FROM maintenance_requests mr JOIN students s ON mr.student_id=s.id JOIN users u ON s.user_id=u.id ORDER BY mr.submitted_at DESC LIMIT 5`)
  };
  const totalCap = queryOne('SELECT COALESCE(SUM(capacity),0) as val FROM rooms').val;
  s.total_capacity = totalCap;
  s.occupancy_percent = totalCap ? Math.round((s.active_allocations/totalCap)*100) : 0;
  s.vacancy = totalCap - s.active_allocations;

  // Smart Roommate Matching: score distribution from latest committed run
  const latestRun = queryOne("SELECT id FROM match_runs WHERE status = 'committed' ORDER BY id DESC LIMIT 1");
  const buckets = [
    { label: '0-54 (Poor)', count: 0 },
    { label: '55-69 (Fair)', count: 0 },
    { label: '70-84 (Good)', count: 0 },
    { label: '85-100 (Great)', count: 0 },
  ];
  if (latestRun) {
    const scores = queryAll('SELECT room_score FROM match_results WHERE run_id = ? AND room_score IS NOT NULL', [latestRun.id]);
    for (const row of scores) {
      if (row.room_score < 55) buckets[0].count++;
      else if (row.room_score < 70) buckets[1].count++;
      else if (row.room_score < 85) buckets[2].count++;
      else buckets[3].count++;
    }
  }
  s.match_score_distribution = buckets;

  res.json(s);
});

module.exports = router;

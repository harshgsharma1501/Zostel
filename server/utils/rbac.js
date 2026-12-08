const ROLES = {
  STUDENT: 'student',
  WARDEN: 'warden',
  ACCOUNTS: 'accounts',
  ADMIN: 'admin',
  SYSADMIN: 'sysadmin',
};

const ROLE_GROUPS = {
  ADMIN: [ROLES.ADMIN, ROLES.SYSADMIN],
  STAFF: [ROLES.WARDEN, ROLES.ACCOUNTS, ROLES.ADMIN, ROLES.SYSADMIN],
  HOSTEL_STAFF: [ROLES.WARDEN, ROLES.ADMIN, ROLES.SYSADMIN],
  FINANCE_STAFF: [ROLES.ACCOUNTS, ROLES.ADMIN, ROLES.SYSADMIN],
};

function isStaffOrAdmin(role) {
  return ROLE_GROUPS.STAFF.includes(role);
}

function isAdmin(role) {
  return ROLE_GROUPS.ADMIN.includes(role);
}

module.exports = { ROLES, ROLE_GROUPS, isStaffOrAdmin, isAdmin };

/**
 * Validates that an email address belongs to vjti.ac.in or a legitimate subdomain
 * (e.g. student@vjti.ac.in, student@ce.vjti.ac.in, student@it.vjti.ac.in).
 * Rejects external domains and lookalikes (e.g. notvjti.ac.in, vjti.ac.in.evil.com).
 */
function isValidVjtiEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0 || atIdx !== trimmed.lastIndexOf('@')) return false;

  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);

  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
  if (domain === 'vjti.ac.in') return true;

  // Subdomains of vjti.ac.in: must have valid labels before .vjti.ac.in
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+vjti\.ac\.in$/.test(domain);
}

module.exports = { isValidVjtiEmail };

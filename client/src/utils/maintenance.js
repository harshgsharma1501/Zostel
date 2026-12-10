/**
 * Builds the maintenance request payload from form state.
 * Student identity and allocated room are derived on the backend from the
 * authenticated session/JWT rather than trusting client-supplied IDs.
 */
export function buildMaintenancePayload(form = {}) {
  return {
    category: form.category || '',
    description: typeof form.description === 'string' ? form.description.trim() : '',
    priority: form.priority || 'Medium',
  };
}

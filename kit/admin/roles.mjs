// Flow: Map roles to permissions before allowing an administrative action.
// Works with: the administrative dashboard and project state.
// harness/admin/roles.mjs - WHAT EACH ROLE MAY DO: the one table every Admin route asks. A route names the capability
// it needs (`security:read`), never the role it expects, so moving a capability between roles is one edit here. An
// unknown capability answers no. Never write `role === 'owner'` anywhere else.
//
// THE ROLES. `owner` is the one account made at setup and holds every capability. `admin`, `staff` and `viewer` are the
// staff roles the Accounts tile hands out (harness/admin/accounts.mjs). The Console and the Team board stay the
// owner's: the Console's runner keys and the board's go-ahead are the owner's alone (the owner is the middle man).
// A project's own tile may add capabilities of its own in admin.tiles.json; it can never add one the owner lacks or
// give a role a kit capability.
export const ROLES = ['owner', 'admin', 'staff', 'viewer'];

// Roles granted the full set of administrative capabilities.
const ALL = ['owner', 'admin'];
// Permissions granted to each administrative role.
export const CAPABILITIES = Object.freeze({
  'home:read': ['owner', 'admin', 'staff', 'viewer'],
  'console:read': ['owner'],
  'team:read': ['owner'],
  'team:write': ['owner'],
  'channels:read': ['owner'],
  'channels:write': ['owner'],
  'releases:read': ALL,
  'devices:read': ALL,
  'playtest:read': ALL,
  'logicmap:read': ALL,
  'agents:write': ['owner'],
  'security:read': ALL,
  'server:read': ALL,
  'errors:read': ['owner', 'admin', 'staff'],
  'accounts:read': ALL,
  'accounts:write': ['owner'],
  'access:read': ['owner', 'admin', 'staff'],
  'access:write': ALL,
  'contact:read': ['owner', 'admin', 'staff'],
  'contact:write': ['owner', 'admin', 'staff'],
  'helpdesk:read': ['owner', 'admin', 'staff'],
  'helpdesk:write': ['owner', 'admin', 'staff'],
  'feedback:read': ['owner', 'admin', 'staff'],
  'feedback:write': ALL,
  'codes:read': ALL,
  'codes:write': ALL,
  'kit:read': ALL,
  'ai:read': ALL,
  'amazing3d:read': ALL,
  'reactor:read': ALL,
});

// Syntax enforced for a capability identifier.
export const CAPABILITY_SHAPE = /^[a-z][a-z0-9-]{1,30}:(read|write)$/;

/**
 * The table with a project's own capabilities added: { 'orders:read': ['owner', 'admin'] }. A name already in the
 * kit's table, a bad name or an unknown role is refused; the owner always holds a project capability.
 */
export function withProjectCapabilities(extra) {
  const table = Object.assign({}, CAPABILITIES);
  const problems = [];
  for (const [cap, roles] of Object.entries(extra || {})) {
    if (!CAPABILITY_SHAPE.test(cap)) { problems.push('capability "' + cap + '" is not shaped like name:read or name:write'); continue; }
    if (CAPABILITIES[cap]) { problems.push('capability "' + cap + '" is the kit\'s own; pick another name'); continue; }
    if (!Array.isArray(roles) || roles.some((r) => !ROLES.includes(r))) { problems.push('capability "' + cap + '" names a role that is not one of ' + ROLES.join(', ')); continue; }
    table[cap] = Array.from(new Set(['owner'].concat(roles)));
  }
  return { table: Object.freeze(table), problems };
}

// Determine whether the role grants this capability.
export function can(table, role, capability) {
  const allowed = table[capability];
  return Array.isArray(allowed) && allowed.includes(role);
}

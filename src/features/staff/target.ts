import { isAdminRole, type Row } from '../../portal/lib/domain';

/** Administrators and the sales manager work without a target, and so does anyone whose target is 0. */
export const targetFor = (person: Row | undefined, target: unknown) => (isAdminRole(person?.role) ? 0 : Number(target) || 0);

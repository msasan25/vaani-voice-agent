import { ShieldCheck, Users, Wrench } from 'lucide-react';
import {
  USER_ROLES,
  getAccessibleDocuments,
  type UserRole,
} from '../data/knowledgeBase';

interface RoleSwitcherProps {
  activeRole: UserRole;
  onSelectRole: (role: UserRole) => void;
  disabled?: boolean;
}

const ROLE_ICONS: Record<UserRole, typeof Wrench> = {
  'Line Supervisor': Wrench,
  'Plant Manager': ShieldCheck,
  HR: Users,
};

export function RoleSwitcher({
  activeRole,
  onSelectRole,
  disabled = false,
}: RoleSwitcherProps) {
  return (
    <div
      role="tablist"
      aria-label="Factory role selector"
      className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#11151B] p-1.5 border border-white/8"
    >
      {USER_ROLES.map((role) => {
        const isActive = role === activeRole;
        const Icon = ROLE_ICONS[role];
        const accessibleCount = getAccessibleDocuments(role).length;

        return (
          <button
            key={role}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={disabled}
            onClick={() => onSelectRole(role)}
            className={`min-h-[48px] px-2.5 sm:px-4 py-2 rounded-lg flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 cursor-pointer ${
              isActive
                ? 'bg-amber-500 text-zinc-950 font-semibold shadow-sm'
                : 'text-zinc-300 hover:text-white hover:bg-white/5 font-medium'
            } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="text-xs sm:text-sm whitespace-nowrap shrink-0 truncate max-w-full">
              {role}
            </span>
            <span
              className={`hidden md:inline font-mono text-[11px] whitespace-nowrap shrink-0 ${
                isActive ? 'text-zinc-900/80' : 'text-zinc-500'
              }`}
            >
              {accessibleCount}/6
            </span>
          </button>
        );
      })}
    </div>
  );
}

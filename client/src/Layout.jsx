import { Link, useRouter } from './router.jsx';
import { BellIcon, BoardIcon, BookIcon, HomeIcon, LogoutIcon, ShieldIcon, UsersIcon } from './Icons.jsx';

export const NAV = [
  { to: '/', label: 'Dashboard', icon: HomeIcon },
  { to: '/leads', label: 'Leads', icon: UsersIcon },
  { to: '/follow-ups', label: 'Follow-ups', icon: BellIcon },
  { to: '/checks', label: 'Daily check', icon: ShieldIcon },
  { to: '/tasks', label: 'Tasks', icon: BoardIcon },
  { to: '/courses', label: 'Courses', icon: BookIcon },
];

const isActive = (to, path) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`));

export default function Layout({ user, onSignOut, children }) {
  const { path } = useRouter();
  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <div className="sidebar-brand">
          <div className="logo" aria-hidden="true"><span /><span /><span /></div>
          <span>ForgeMind CRM</span>
        </div>
        <ul className="nav-list">
          {NAV.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <Link to={to} className={`nav-item ${isActive(to, path) ? 'active' : ''}`} aria-current={isActive(to, path) ? 'page' : undefined} aria-label={label} title={label}>
                <Icon /> <span>{label}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="sidebar-user">
          <span className="sidebar-email" title={user.email}>{user.name || user.email}</span>
          <button className="nav-item signout" onClick={onSignOut} aria-label="Sign out" title="Sign out"><LogoutIcon /> <span>Sign out</span></button>
        </div>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}

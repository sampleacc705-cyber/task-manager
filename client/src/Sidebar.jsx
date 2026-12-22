import { BoardIcon, CalendarIcon, MailIcon, SettingsIcon, SheetIcon } from './Icons.jsx';

// Items with a path are pages of this app; items with a url open Google in a new tab.
const ITEMS = [
  { path: '/', label: 'Board', Icon: BoardIcon },
  { path: '/calendar', label: 'Calendar', Icon: CalendarIcon },
  { url: 'https://docs.google.com/spreadsheets/', label: 'Sheets', title: 'Google Sheets (opens in a new tab)', Icon: SheetIcon },
  { url: 'https://mail.google.com/', label: 'Mail', title: 'Gmail (opens in a new tab)', Icon: MailIcon },
  { path: '/settings', label: 'Settings', Icon: SettingsIcon },
];

export default function Sidebar({ current, navigate }) {
  return (
    <nav className="sidebar" aria-label="Main">
      <div className="logo" aria-hidden="true"><span /><span /><span /></div>
      {ITEMS.map(({ path, url, label, title, Icon }) => {
        const active = path !== undefined && path === current;
        const link = url
          ? { href: url, target: '_blank', rel: 'noreferrer' }
          : { href: path, onClick: (e) => { e.preventDefault(); navigate(path); } };
        return (
          <a key={label} className={`nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} title={title ?? label} {...link}>
            <span className="nav-icon"><Icon /></span>
            {label}
          </a>
        );
      })}
    </nav>
  );
}

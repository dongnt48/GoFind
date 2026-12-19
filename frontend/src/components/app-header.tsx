import { Activity, ClipboardList, Clock3, Database, MessageCircle } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { IdentitySelect } from './identity-select';

export function AppHeader({ chatPath = '/' }: { chatPath?: string }) {
  return (
    <header className="app-header">
      <Link className="brand flex items-center" to={chatPath} aria-label="GoFind AI">
        <img src="/mark.svg" alt="" />
        GoFind<span>AI</span>
      </Link>
      <nav className="page-nav" aria-label="Điều hướng ứng dụng">
        <NavLink to={chatPath} end>
          <MessageCircle size={18} />
          <span>Trợ lý AI</span>
        </NavLink>
        <NavLink to="/search-brief" end>
          <ClipboardList size={18} />
          <span>Search Brief</span>
        </NavLink>
        <NavLink to="/listings">
          <Database size={18} />
          <span>Data</span>
        </NavLink>
        <NavLink to="/evaluation/plans" end>
          <Activity size={18} />
          <span>Kế hoạch và model</span>
        </NavLink>
        <NavLink to="/evaluation/clock" end>
          <Clock3 size={18} />
          <span>Cấu hình thời gian</span>
        </NavLink>
      </nav>
      <IdentitySelect />
    </header>
  );
}

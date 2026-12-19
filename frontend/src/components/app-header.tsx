import { Activity, ClipboardList, Clock3, Database, KeyRound, MessageCircle } from 'lucide-react';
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
          <MessageCircle size={17} />
          <span>Trợ lý AI</span>
        </NavLink>
        <NavLink to="/search-brief" end>
          <ClipboardList size={17} />
          <span>Search Brief</span>
        </NavLink>
        <NavLink to="/listings">
          <Database size={17} />
          <span>Data</span>
        </NavLink>
        <NavLink to="/evaluation/plans" end>
          <Activity size={17} />
          <span>Nhật ký Log</span>
        </NavLink>
        <NavLink to="/evaluation/model" end>
          <KeyRound size={17} />
          <span>Cài đặt model</span>
        </NavLink>
        <NavLink to="/evaluation/clock" end>
          <Clock3 size={17} />
          <span>Thời gian</span>
        </NavLink>
      </nav>
      <IdentitySelect />
    </header>
  );
}

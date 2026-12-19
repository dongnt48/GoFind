import type { ReactNode } from 'react';
import { Database, MessageCircle } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';

export function AppHeader({ chatPath = '/', children }: { chatPath?: string; children?: ReactNode }) {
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
        <NavLink to="/evaluation/data">
          <Database size={18} />
          <span>Dữ liệu</span>
        </NavLink>
      </nav>
      <div className="header-actions flex items-center">{children}</div>
    </header>
  );
}

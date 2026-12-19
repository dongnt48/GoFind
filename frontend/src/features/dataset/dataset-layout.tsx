import { NavLink, Outlet } from 'react-router-dom';
import { Database, House, MapPin, Upload } from 'lucide-react';
import { AppHeader } from '../../components/app-header';
import './dataset.css';

export const datasetBase = '/evaluation/data';
export const recordPath = (kind: 'listings' | 'places', id?: string) =>
  datasetBase + '/' + kind + (id === undefined ? '' : '/record/' + encodeURIComponent(id));

export function DatasetLayout({ chatPath }: { chatPath: string }) {
  return (
    <div className="shell data-shell">
      <AppHeader chatPath={chatPath} />
      <main className="dataset-page">
        <div className="dataset-heading">
          <div className="dataset-context">
            <Database size={15} /> Công cụ giám khảo
          </div>
          <h1>Quản lý dữ liệu</h1>
        </div>
        <nav className="dataset-tabs" aria-label="Quản lý bản ghi">
          <NavLink to={recordPath('listings')}>
            <House size={17} /> Tin đăng
          </NavLink>
          <NavLink to={recordPath('places')}>
            <MapPin size={17} /> Địa điểm
          </NavLink>
          <NavLink to={datasetBase + '/import'}>
            <Upload size={17} /> Import
          </NavLink>
        </nav>
        <Outlet />
      </main>
    </div>
  );
}

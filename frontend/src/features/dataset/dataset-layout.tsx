import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Database, House, MapPin, Upload } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { currentIdentity, type ListingScope } from '../../api';
import './dataset.css';

const datasetBase = '/evaluation/data';
export const recordPath = (kind: 'listings' | 'places', id?: string, scope: ListingScope = 'evaluation') =>
  (scope === 'catalogue' ? (kind === 'listings' ? '/listings' : '/listings/places') : datasetBase + '/' + kind) + (id === undefined ? '' : '/record/' + encodeURIComponent(id));

export function DatasetLayout({ scope = 'evaluation' }: { scope?: ListingScope }) {
  const { data: viewer } = useQuery({ queryKey: ['evaluation-identity'], queryFn: currentIdentity, refetchOnMount: false });
  const evaluation = scope === 'evaluation';
  const location = useLocation();
  const listingsPath = recordPath('listings', undefined, scope);
  const placesPath = recordPath('places', undefined, scope);
  const importPath = (evaluation ? datasetBase : '/listings') + '/import';
  const placesActive = location.pathname === placesPath || location.pathname.startsWith(placesPath + '/');
  const importActive = location.pathname === importPath;
  const listingsActive = !placesActive && !importActive;
  const heading = evaluation ? 'Quản lý dữ liệu' : placesActive ? 'Địa điểm' : viewer?.role === 'owner' ? 'Tin đăng của tôi' : 'Tin đăng công khai';
  return (
    <div className="shell data-shell">
      <main className="dataset-page">
        {!importActive && <div className="dataset-heading">
          {(evaluation || placesActive) && <div className="dataset-context"><Database size={15} /> Công cụ giám khảo</div>}
          <h1>{heading}</h1>
        </div>}
        <nav className="dataset-tabs" aria-label="Quản lý bản ghi">
          <Link to={listingsPath} aria-current={listingsActive ? 'page' : undefined}>
            <House size={17} /> Tin đăng
          </Link>
          <NavLink to={placesPath}>
            <MapPin size={17} /> Địa điểm
          </NavLink>
          <NavLink to={importPath}>
            <Upload size={17} /> Import
          </NavLink>
        </nav>
        <Outlet />
      </main>
    </div>
  );
}

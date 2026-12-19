import { ArrowUpRight, BedDouble, CalendarDays, MapPin, PawPrint, Ruler } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { SearchResult } from '../../api';
import { money, petLabels } from '../dataset/dataset-records-page';
import './search-cards.css';

const slotLabel = (slot: string) => new Date(slot).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function SearchCards({ result }: { result: SearchResult }) {
  if (!result.listings.length) return null;
  return (
    <section className="search-cards" aria-label="Kết quả tìm nhà">
      <div className="search-cards-summary">
        <strong>{result.listings.length}/{result.total} căn phù hợp</strong>
        {result.duplicates_removed > 0 && <span>Đã gộp {result.duplicates_removed} tin trùng</span>}
      </div>
      {result.listings.map((listing, index) => (
        <div className="search-listing" key={listing.id}>
          <div className="search-listing-top">
            <div>
              <div className="search-listing-area"><MapPin size={14} /> {listing.area} · {listing.id}</div>
              <h3>{index + 1}. {listing.title}</h3>
            </div>
            <Link aria-label={'Xem chi tiết ' + listing.title} to={'/listings/record/' + encodeURIComponent(listing.id)}><ArrowUpRight size={19} /></Link>
          </div>
          <div className="search-listing-price">
            <strong>{money(listing.price_vnd)}<small>/tháng</small></strong>
            {listing.price_stale && <span className="stale-price">Giá cũ · cần xác minh</span>}
          </div>
          <div className="search-listing-specs">
            <span><BedDouble size={16} /> {listing.bedrooms ? `${listing.bedrooms} PN` : 'Studio'}</span>
            <span><Ruler size={16} /> {listing.size_m2} m²</span>
            <span><PawPrint size={16} /> {petLabels[listing.pet_policy]}</span>
          </div>
          {listing.distance_km !== null && <div className="search-listing-distance"><MapPin size={16} /> {listing.distance_km.toLocaleString('vi-VN')} km ước tính tới {result.criteria.destination?.name}</div>}
          {result.criteria.viewing_date && <div className="search-listing-slots"><CalendarDays size={16} /> {listing.viewing_slots.length ? listing.viewing_slots.map(slotLabel).join(' · ') : 'Chưa có lịch trống ngày yêu cầu'}</div>}
          <div className="search-listing-reasons">{listing.reasons.join(' · ')}</div>
        </div>
      ))}
      <div className="search-cards-asof">Kết quả lúc {new Date(result.as_of).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (giờ Việt Nam)</div>
    </section>
  );
}

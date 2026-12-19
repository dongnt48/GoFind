import { ClockCard } from './clock-card';
import './evaluation.css';

export function ClockPage() {
  return (
    <div className="shell evaluation-shell">
      <main className="evaluation-page">
        <div className="evaluation-heading">
          <h1>Cấu hình thời gian</h1>
        </div>
        <ClockCard />
      </main>
    </div>
  );
}

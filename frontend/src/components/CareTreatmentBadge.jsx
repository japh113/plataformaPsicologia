import { HeartPulse } from 'lucide-react';

export default function CareTreatmentBadge({ as = 'p', children = 'Tratamiento activo' }) {
  const Element = as;
  return <Element className="care-badge care-badge--success care-treatment-badge">
    <HeartPulse size={15} aria-hidden="true" />{children}
  </Element>;
}

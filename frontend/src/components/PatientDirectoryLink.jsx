import { Search } from 'lucide-react';
import { primary, secondary } from './professional/fields';

export default function PatientDirectoryLink({ prominent = false }) {
  return <a href="/directorio" className={prominent ? primary : secondary}>
    <Search size={17} aria-hidden="true" /> Buscar psicólogos
  </a>;
}

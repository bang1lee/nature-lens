import Studio from '@/components/Studio';
import Almanac from '@/components/almanac/Almanac';
export default function Home() {
  return process.env.NL_YEARBOOK === '1' ? <Almanac /> : <Studio />;
}
